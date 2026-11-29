const { placeKey, distanceKm, relativeTime } = window.QuakeGeo;

// USGS feeds are public and need no API key.
const FEEDS = {
  day: { url: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson", label: "the past day" },
  week: { url: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_week.geojson", label: "the past week" },
  month: { url: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_month.geojson", label: "the past month" },
};

const AREA_RADIUS_KM = 100;
const MAX_MARKERS = 900;
const MAX_LIST = 30;
const MAX_LIST_SELECTED = 100;
const REFRESH_MS = 60_000;

const MAG_COLORS = ["#7fa77a", "#e0a43a", "#d2693c", "#a8322d"];
const LEVEL_TEXT = { high: "Very active", elevated: "Active", watch: "Worth watching" };
const LEVEL_COLOR = { high: MAG_COLORS[3], elevated: MAG_COLORS[2], watch: MAG_COLORS[0] };

const state = {
  events: [],
  byId: new Map(),
  markers: new Map(),
  selection: null, // null | {type:"place", key} | {type:"area", lat, lon, radiusKm}
  focusedId: null,
  lastLoaded: null,
};

/* ---------- Map setup ---------- */
const map = L.map("map", { zoomControl: false, worldCopyJump: true }).setView([20, 10], 2);
L.control.zoom({ position: "bottomright" }).addTo(map);
// CARTO tiles need a key (see config.js); without one, fall back to OpenStreetMap.
const OSM_CREDIT = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const cartoKey = (window.QUAKECAST_CONFIG?.CARTO_API_KEY ?? "").trim();
const basemap = cartoKey
  ? L.tileLayer(`https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(cartoKey)}`, {
      maxZoom: 12,
      subdomains: "abcd",
      attribution: `${OSM_CREDIT} &copy; <a href="https://carto.com/attributions">CARTO</a> | USGS`,
    })
  : L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 12,
      attribution: `${OSM_CREDIT} | USGS`,
    });
basemap.addTo(map);

const riskLayer = L.layerGroup().addTo(map);
const markerLayer = L.layerGroup().addTo(map);
const selectionLayer = L.layerGroup().addTo(map);

const $ = (id) => document.getElementById(id);
const el = {
  status: document.querySelector(".status"),
  feedStatus: $("feedStatus"),
  refreshButton: $("refreshButton"),
  feedWindow: $("feedWindow"),
  minMagnitude: $("minMagnitude"),
  minMagnitudeValue: $("minMagnitudeValue"),
  regionSearch: $("regionSearch"),
  eventCount: $("eventCount"),
  strongestEvent: $("strongestEvent"),
  strongestPlace: $("strongestPlace"),
  shallowCount: $("shallowCount"),
  lastUpdated: $("lastUpdated"),
  riskZones: $("riskZones"),
  eventList: $("eventList"),
  listTitle: $("listTitle"),
  listSubtitle: $("listSubtitle"),
  clearSelection: $("clearSelection"),
};

/* ---------- Helpers ---------- */
function escapeHtml(text) {
  return String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function magColor(mag) {
  if (mag >= 6) return MAG_COLORS[3];
  if (mag >= 4.5) return MAG_COLORS[2];
  if (mag >= 3) return MAG_COLORS[1];
  return MAG_COLORS[0];
}

function formatTime(time) {
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(time));
}

function coords(event) {
  const [lon, lat, depth = 0] = event.geometry.coordinates;
  return { lat, lon, depth: depth ?? 0 };
}

function magOf(event) {
  return event.properties.mag ?? 0;
}

/* ---------- Filtering & selection ---------- */
function getFilteredEvents() {
  const minMag = Number(el.minMagnitude.value);
  const query = el.regionSearch.value.trim().toLowerCase();
  return state.events.filter((event) => {
    const place = (event.properties.place ?? "").toLowerCase();
    return magOf(event) >= minMag && (!query || place.includes(query));
  });
}

function matchesSelection(event, selection = state.selection) {
  if (!selection) return true;
  if (selection.type === "place") return placeKey(event.properties.place) === selection.key;
  const { lat, lon } = coords(event);
  return distanceKm(selection.lat, selection.lon, lat, lon) <= selection.radiusKm;
}

function selectPlace(key) {
  state.selection = { type: "place", key };
  render();
}

function selectArea(latlng) {
  const wrapped = latlng.wrap();
  state.selection = { type: "area", lat: wrapped.lat, lon: wrapped.lng, radiusKm: AREA_RADIUS_KM };
  state.focusedId = null;
  map.closePopup();
  render();
  // Zoom in so the 100 km circle is actually visible.
  map.flyToBounds(wrapped.toBounds(AREA_RADIUS_KM * 2000 * 1.6), { duration: 0.9, maxZoom: 8 });
}

function clearSelection() {
  if (!state.selection && !state.focusedId) return;
  state.selection = null;
  state.focusedId = null;
  map.closePopup();
  render();
}

function mostCommonPlace(events) {
  const counts = new Map();
  events.forEach((event) => {
    const key = placeKey(event.properties.place);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/* ---------- Loading ---------- */
async function loadEarthquakes() {
  const feed = FEEDS[el.feedWindow.value];
  // Only the newest request may update the page (a slow older one is ignored).
  const requestId = (state.requestId = (state.requestId ?? 0) + 1);
  const isStale = () => requestId !== state.requestId;
  setStatus("loading", "Listening for the latest quakes…");
  el.refreshButton.disabled = true;

  try {
    const response = await fetch(feed.url, { cache: "no-store" });
    if (!response.ok) throw new Error(`USGS replied with status ${response.status}`);
    const data = await response.json();
    if (isStale()) return;

    state.events = data.features
      .filter((f) => Array.isArray(f.geometry?.coordinates) && f.geometry.coordinates.length >= 2)
      .sort((a, b) => b.properties.time - a.properties.time);
    state.byId = new Map(state.events.map((e) => [e.id, e]));
    if (state.focusedId && !state.byId.has(state.focusedId)) state.focusedId = null;
    state.lastLoaded = Date.now();

    setStatus("ok", `Live from USGS · ${feed.label}`);
    render();
  } catch (error) {
    if (isStale()) return;
    setStatus("error", "Couldn't reach USGS right now");
    el.eventList.innerHTML = emptyState("We couldn't load the earthquake feed.", `${escapeHtml(error.message)}. We'll try again in a minute, or press Refresh.`);
  } finally {
    if (!isStale()) el.refreshButton.disabled = false;
  }
}

function setStatus(kind, text) {
  el.status.classList.toggle("is-loading", kind === "loading");
  el.status.classList.toggle("is-error", kind === "error");
  el.feedStatus.textContent = text;
}

/* ---------- Rendering ---------- */
function render() {
  const filtered = getFilteredEvents();
  const visible = state.selection ? filtered.filter((e) => matchesSelection(e)) : filtered;
  if (state.focusedId && !filtered.some((e) => e.id === state.focusedId)) state.focusedId = null;

  renderStats(filtered);
  renderRiskZones(filtered);
  renderMap(filtered);
  renderSelectionShape(visible);
  renderList(visible);
}

function renderStats(events) {
  const strongest = events.reduce((top, e) => (magOf(e) > (top ? magOf(top) : -1) ? e : top), null);
  el.eventCount.textContent = events.length.toLocaleString();
  el.strongestEvent.textContent = strongest ? `M${magOf(strongest).toFixed(1)}` : "–";
  el.strongestPlace.textContent = strongest ? placeKey(strongest.properties.place) : " ";
  el.shallowCount.textContent = events.filter((e) => coords(e).depth <= 70).length.toLocaleString();
  el.lastUpdated.textContent = events[0] ? relativeTime(events[0].properties.time) : "–";
  el.lastUpdated.title = events[0] ? formatTime(events[0].properties.time) : "";
}

function popupHtml(event) {
  const { depth } = coords(event);
  return `
    <div class="popup-title">M${magOf(event).toFixed(1)} · ${escapeHtml(event.properties.place ?? "Unknown location")}</div>
    <div class="popup-meta">${relativeTime(event.properties.time)} (${formatTime(event.properties.time)})<br>${depth.toFixed(1)} km deep</div>
  `;
}

function renderMap(events) {
  // Rebuilding markers closes their popups, so remember which one was open.
  const openId = [...state.markers].find(([, m]) => m.isPopupOpen())?.[0] ?? null;
  markerLayer.clearLayers();
  state.markers.clear();

  const drawn = events.slice(0, MAX_MARKERS);
  // Always draw selected or focused quakes, even past the marker cap.
  events.slice(MAX_MARKERS).forEach((e) => {
    if ((state.selection && matchesSelection(e)) || e.id === state.focusedId) drawn.push(e);
  });

  // Draw smaller quakes first so big ones sit on top.
  [...drawn].sort((a, b) => magOf(a) - magOf(b)).forEach((event) => {
    const { lat, lon } = coords(event);
    const mag = magOf(event);
    const inSelection = matchesSelection(event);
    const color = magColor(mag);
    const marker = L.circleMarker([lat, lon], {
      radius: Math.max(4, Math.min(24, mag * 3.6)),
      color: inSelection && state.selection ? "#2b2620" : color,
      weight: inSelection && state.selection ? 1.5 : 1,
      opacity: inSelection ? 0.9 : 0.25,
      fillColor: color,
      fillOpacity: inSelection ? 0.6 : 0.12,
      bubblingMouseEvents: false,
    })
      .bindPopup(popupHtml(event), { autoPan: true })
      .on("click", (e) => {
        L.DomEvent.stopPropagation(e);
        state.focusedId = event.id;
        selectPlace(placeKey(event.properties.place));
        state.markers.get(event.id)?.openPopup();
      })
      .addTo(markerLayer);
    state.markers.set(event.id, marker);
  });

  const reopen = openId && state.markers.get(openId);
  if (reopen) {
    reopen.getPopup().options.autoPan = false; // don't yank the map on a refresh
    reopen.openPopup();
    reopen.getPopup().options.autoPan = true;
  }
}

function renderSelectionShape(visible) {
  selectionLayer.clearLayers();
  if (state.selection?.type !== "area") return;
  const { lat, lon, radiusKm } = state.selection;
  L.circle([lat, lon], {
    radius: radiusKm * 1000,
    color: "#c8643b",
    weight: 1.5,
    dashArray: "6 6",
    fillColor: "#c8643b",
    fillOpacity: 0.08,
    interactive: false,
  }).addTo(selectionLayer);
  state.selection.label = mostCommonPlace(visible);
}

function renderRiskZones(events) {
  const zones = scoreRiskZones(events).slice(0, 6);
  riskLayer.clearLayers();

  el.riskZones.innerHTML = zones.length
    ? zones.map(zoneTemplate).join("")
    : emptyState("Nothing stands out right now.", "Try lowering the magnitude or clearing the search.");

  zones.forEach((zone) => {
    L.circle([zone.lat, zone.lon], {
      radius: zone.radiusKm * 1000,
      color: LEVEL_COLOR[zone.level],
      fillColor: LEVEL_COLOR[zone.level],
      fillOpacity: 0.06,
      opacity: 0.4,
      weight: 1,
      interactive: false,
    }).addTo(riskLayer);
  });
}

// Heuristic scoring — unchanged from the original model.
function scoreRiskZones(events) {
  const now = Date.now();
  const cells = new Map();

  events.forEach((event) => {
    const { lat, lon, depth } = coords(event);
    const mag = Math.max(0, magOf(event));
    const ageHours = Math.max(0.1, (now - event.properties.time) / 36e5);
    const cellLat = Math.round(lat / 5) * 5;
    const cellLon = Math.round(lon / 5) * 5;
    const key = `${cellLat},${cellLon}`;
    const recency = Math.exp(-ageHours / 96);
    const energy = Math.pow(10, 1.5 * mag) / Math.pow(10, 7.5);
    const shallowBoost = depth <= 70 ? 1.25 : depth <= 150 ? 1 : 0.72;
    const aftershockBoost = mag >= 5 ? 2.1 * Math.exp(-ageHours / 72) : 0;
    const contribution = (mag + energy) * recency * shallowBoost + aftershockBoost;

    if (!cells.has(key)) {
      cells.set(key, { lat: cellLat, lon: cellLon, events: 0, score: 0, maxMag: 0, newest: 0, places: new Map() });
    }
    const cell = cells.get(key);
    cell.events += 1;
    cell.score += contribution;
    cell.maxMag = Math.max(cell.maxMag, mag);
    cell.newest = Math.max(cell.newest, event.properties.time);
    const place = regionName(event.properties.place);
    cell.places.set(place, (cell.places.get(place) ?? 0) + 1);
  });

  const rawZones = [...cells.values()].filter((cell) => cell.events >= 2 || cell.maxMag >= 4.5);
  const maxScore = Math.max(...rawZones.map((zone) => zone.score), 1);

  return rawZones
    .map((zone) => {
      const normalized = Math.round((zone.score / maxScore) * 100);
      const level = normalized >= 66 ? "high" : normalized >= 38 ? "elevated" : "watch";
      const label = [...zone.places.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "Offshore area";
      return { ...zone, label, normalized, level, radiusKm: Math.min(720, 180 + zone.events * 22 + zone.maxMag * 28) };
    })
    .sort((a, b) => b.normalized - a.normalized);
}

// Broad region ("CA", "Japan") used to label risk zones.
function regionName(place = "") {
  const chunks = String(place ?? "").split(",");
  return chunks[chunks.length - 1]?.trim() || placeKey(place);
}

function zoneTemplate(zone) {
  return `
    <article class="zone ${zone.level}">
      <div class="zone-score" title="Score out of 100">${zone.normalized}</div>
      <div>
        <p class="place">${escapeHtml(zone.label)}<span class="zone-tag">${LEVEL_TEXT[zone.level]}</span></p>
        <p class="meta">${zone.events} quake${zone.events === 1 ? "" : "s"} · strongest M${zone.maxMag.toFixed(1)} · latest ${relativeTime(zone.newest)}</p>
      </div>
    </article>
  `;
}

function emptyState(title, body) {
  return `<div class="empty"><strong>${title}</strong>${body}</div>`;
}

function renderList(events) {
  const sel = state.selection;
  const count = events.length;
  const plural = count === 1 ? "quake" : "quakes";

  if (!sel) {
    el.listTitle.textContent = "Latest earthquakes";
    el.listSubtitle.textContent = "Click one to find it on the map.";
  } else if (sel.type === "place") {
    el.listTitle.textContent = `Near ${sel.key}`;
    el.listSubtitle.textContent = `${count} ${plural} here · click one to find it on the map.`;
  } else {
    el.listTitle.textContent = sel.label ? `Within ${sel.radiusKm} km of ${sel.label}` : `Within ${sel.radiusKm} km of this spot`;
    el.listSubtitle.textContent = `${count} ${plural} in the circle · click one to find it on the map.`;
  }
  el.clearSelection.hidden = !sel;

  if (!count) {
    if (sel) el.listSubtitle.textContent = "Nothing has shaken here lately.";
    el.eventList.innerHTML = sel
      ? emptyState("All quiet here.", "No quakes match in this area. Try a lower magnitude, a longer time window, or Show all.")
      : emptyState("No quakes match your filters.", "Try lowering the magnitude or clearing the search.");
    return;
  }

  // Re-rendering replaces the buttons, so keep keyboard focus on the same quake.
  const focusedCardId = el.eventList.contains(document.activeElement) ? document.activeElement.dataset.id : null;

  const limit = sel ? MAX_LIST_SELECTED : MAX_LIST;
  el.eventList.innerHTML = events.slice(0, limit).map(eventTemplate).join("") +
    (count > limit ? `<p class="empty">Showing the ${limit} most recent of ${count.toLocaleString()}.</p>` : "");

  if (focusedCardId) {
    el.eventList.querySelector(`.event[data-id="${CSS.escape(focusedCardId)}"]`)?.focus({ preventScroll: true });
  }
}

function eventTemplate(event) {
  const mag = magOf(event);
  const { depth } = coords(event);
  const active = event.id === state.focusedId ? " is-active" : "";
  return `
    <button class="event${active}" type="button" data-id="${escapeHtml(event.id)}" title="${formatTime(event.properties.time)}">
      <span class="mag" style="--c: ${magColor(mag)}">${mag.toFixed(1)}</span>
      <span>
        <span class="place">${escapeHtml(event.properties.place ?? "Unknown location")}</span>
        <span class="meta">${relativeTime(event.properties.time)}${event.properties.felt ? ` · felt by ${event.properties.felt.toLocaleString()} people` : ""}</span>
      </span>
      <span class="depth">${depth.toFixed(0)} km deep</span>
    </button>
  `;
}

/* ---------- List → map ---------- */
function focusEvent(id) {
  const event = state.byId.get(id);
  if (!event) return;
  state.focusedId = id;
  render();

  if (!state.markers.has(id)) return;
  const { lat, lon } = coords(event);
  const target = L.latLng(lat, lon);

  const finish = () => {
    // Look the marker up again: a refresh during the flight rebuilds markers.
    const marker = state.markers.get(id);
    if (!marker || state.focusedId !== id) return;
    marker.bringToFront();
    marker.openPopup();
    const path = marker.getElement();
    if (path) {
      path.classList.remove("pulse-ring");
      void path.getBoundingClientRect();
      path.classList.add("pulse-ring");
    }
  };

  map.once("moveend", finish);
  map.flyTo(target, Math.max(map.getZoom(), 6), { duration: 1.1 });

  // Bring the map back into view if the user has scrolled away from it.
  const mapBox = document.getElementById("map").getBoundingClientRect();
  if (mapBox.top < -mapBox.height / 3 || mapBox.bottom > window.innerHeight + mapBox.height / 3) {
    document.querySelector(".map-wrap").scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

/* ---------- Events ---------- */
map.on("click", (e) => selectArea(e.latlng));

el.eventList.addEventListener("click", (e) => {
  const card = e.target.closest(".event");
  if (card) focusEvent(card.dataset.id);
});

el.clearSelection.addEventListener("click", clearSelection);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") clearSelection();
});

el.refreshButton.addEventListener("click", loadEarthquakes);
el.feedWindow.addEventListener("change", loadEarthquakes);
el.minMagnitude.addEventListener("input", () => {
  el.minMagnitudeValue.textContent = `${Number(el.minMagnitude.value).toFixed(1)}+`;
  render();
});
el.regionSearch.addEventListener("input", render);

loadEarthquakes();
setInterval(loadEarthquakes, REFRESH_MS);
