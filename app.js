const FEEDS = {
  day: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson",
  week: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_week.geojson",
  month: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_month.geojson",
};

const state = {
  events: [],
  markers: L.layerGroup(),
  riskLayer: L.layerGroup(),
};

const map = L.map("map", {
  zoomControl: false,
  worldCopyJump: true,
}).setView([18, 8], 2);

L.control.zoom({ position: "bottomright" }).addTo(map);
L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
  maxZoom: 8,
  subdomains: "abcd",
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a> | USGS data',
}).addTo(map);
state.markers.addTo(map);
state.riskLayer.addTo(map);

const elements = {
  feedStatus: document.querySelector("#feedStatus"),
  refreshButton: document.querySelector("#refreshButton"),
  feedWindow: document.querySelector("#feedWindow"),
  minMagnitude: document.querySelector("#minMagnitude"),
  minMagnitudeValue: document.querySelector("#minMagnitudeValue"),
  regionSearch: document.querySelector("#regionSearch"),
  eventCount: document.querySelector("#eventCount"),
  strongestEvent: document.querySelector("#strongestEvent"),
  shallowCount: document.querySelector("#shallowCount"),
  lastUpdated: document.querySelector("#lastUpdated"),
  riskZones: document.querySelector("#riskZones"),
  eventList: document.querySelector("#eventList"),
};

function magnitudeColor(mag) {
  if (mag >= 6) return "#ff5a5f";
  if (mag >= 4.5) return "#ffd166";
  if (mag >= 3) return "#69d2e7";
  return "#54d18a";
}

function formatTime(time) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(time));
}

function getFilteredEvents() {
  const minMag = Number(elements.minMagnitude.value);
  const query = elements.regionSearch.value.trim().toLowerCase();
  return state.events.filter((event) => {
    const mag = event.properties.mag ?? 0;
    const place = event.properties.place?.toLowerCase() ?? "";
    return mag >= minMag && (!query || place.includes(query));
  });
}

async function loadEarthquakes() {
  const selectedFeed = elements.feedWindow.value;
  elements.feedStatus.textContent = "Loading live data";
  elements.refreshButton.disabled = true;

  try {
    const response = await fetch(FEEDS[selectedFeed], { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`USGS feed returned ${response.status}`);
    }

    const data = await response.json();
    state.events = data.features
      .filter((feature) => feature.geometry?.coordinates?.length >= 2)
      .sort((a, b) => b.properties.time - a.properties.time);

    elements.feedStatus.textContent = `${data.metadata.title}`;
    render();
  } catch (error) {
    elements.feedStatus.textContent = "Live feed unavailable";
    elements.eventList.innerHTML = `<article class="event-card"><p class="place">Unable to load USGS data.</p><p class="meta">${error.message}</p></article>`;
  } finally {
    elements.refreshButton.disabled = false;
  }
}

function render() {
  const events = getFilteredEvents();
  renderStats(events);
  renderMap(events);
  renderRiskZones(events);
  renderEvents(events);
}

function renderStats(events) {
  const strongest = events.reduce((top, event) => {
    return (event.properties.mag ?? 0) > (top?.properties.mag ?? -1) ? event : top;
  }, null);
  const shallow = events.filter((event) => event.geometry.coordinates[2] <= 70).length;

  elements.eventCount.textContent = events.length.toLocaleString();
  elements.strongestEvent.textContent = strongest ? `M${strongest.properties.mag?.toFixed(1)}` : "--";
  elements.shallowCount.textContent = shallow.toLocaleString();
  elements.lastUpdated.textContent = events[0] ? formatTime(events[0].properties.time) : "--";
}

function renderMap(events) {
  state.markers.clearLayers();

  events.slice(0, 900).forEach((event) => {
    const [lon, lat, depth = 0] = event.geometry.coordinates;
    const mag = event.properties.mag ?? 0;
    const radius = Math.max(5, Math.min(28, mag * 4.2));

    L.circleMarker([lat, lon], {
      radius,
      color: magnitudeColor(mag),
      fillColor: magnitudeColor(mag),
      fillOpacity: 0.42,
      opacity: 0.9,
      weight: 1.5,
    })
      .bindPopup(`
        <strong>M${mag.toFixed(1)} ${event.properties.place ?? "Unknown location"}</strong><br>
        ${formatTime(event.properties.time)}<br>
        Depth: ${depth.toFixed(1)} km
      `)
      .addTo(state.markers);
  });
}

function renderRiskZones(events) {
  const zones = scoreRiskZones(events).slice(0, 6);
  state.riskLayer.clearLayers();

  elements.riskZones.innerHTML = zones.length
    ? zones.map((zone) => riskTemplate(zone)).join("")
    : `<article class="risk-card"><div class="score">--</div><div><p class="place">No matching risk zones</p><p class="risk-meta">Try lowering the magnitude filter or clearing the region search.</p></div></article>`;

  zones.forEach((zone) => {
    L.circle([zone.lat, zone.lon], {
      radius: zone.radiusKm * 1000,
      color: zone.level === "high" ? "#ff5a5f" : zone.level === "elevated" ? "#ffd166" : "#54d18a",
      fillColor: zone.level === "high" ? "#ff5a5f" : zone.level === "elevated" ? "#ffd166" : "#54d18a",
      fillOpacity: 0.08,
      opacity: 0.48,
      weight: 1,
    }).addTo(state.riskLayer);
  });
}

function scoreRiskZones(events) {
  const now = Date.now();
  const cells = new Map();

  events.forEach((event) => {
    const [lon, lat, depth = 0] = event.geometry.coordinates;
    const mag = Math.max(0, event.properties.mag ?? 0);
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
      cells.set(key, {
        lat: cellLat,
        lon: cellLon,
        events: 0,
        score: 0,
        maxMag: 0,
        newest: 0,
        places: new Map(),
      });
    }

    const cell = cells.get(key);
    cell.events += 1;
    cell.score += contribution;
    cell.maxMag = Math.max(cell.maxMag, mag);
    cell.newest = Math.max(cell.newest, event.properties.time);

    const place = normalizePlace(event.properties.place);
    cell.places.set(place, (cell.places.get(place) ?? 0) + 1);
  });

  const rawZones = [...cells.values()].filter((cell) => cell.events >= 2 || cell.maxMag >= 4.5);
  const maxScore = Math.max(...rawZones.map((zone) => zone.score), 1);

  return rawZones
    .map((zone) => {
      const normalized = Math.round((zone.score / maxScore) * 100);
      const level = normalized >= 66 ? "high" : normalized >= 38 ? "elevated" : "watch";
      const label = [...zone.places.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "Offshore seismic zone";
      return {
        ...zone,
        label,
        normalized,
        level,
        radiusKm: Math.min(720, 180 + zone.events * 22 + zone.maxMag * 28),
      };
    })
    .sort((a, b) => b.normalized - a.normalized);
}

function normalizePlace(place = "") {
  const chunks = place.split(",");
  return chunks[chunks.length - 1]?.trim() || place.replace(/^\d+\s+km\s+[A-Z]+\s+of\s+/i, "").trim() || "Unknown region";
}

function riskTemplate(zone) {
  return `
    <article class="risk-card ${zone.level}">
      <div class="score">${zone.normalized}</div>
      <div>
        <p class="place">${zone.label}</p>
        <p class="risk-meta">${zone.level.toUpperCase()} watch | ${zone.events} recent events | strongest M${zone.maxMag.toFixed(1)} | newest ${formatTime(zone.newest)}</p>
      </div>
    </article>
  `;
}

function renderEvents(events) {
  elements.eventList.innerHTML = events.slice(0, 18).map((event) => {
    const mag = event.properties.mag ?? 0;
    const depth = event.geometry.coordinates[2] ?? 0;
    return `
      <article class="event-card">
        <div class="mag ${mag >= 5 ? "strong" : ""}">${mag.toFixed(1)}</div>
        <div>
          <p class="place">${event.properties.place ?? "Unknown location"}</p>
          <p class="meta">${formatTime(event.properties.time)} | ${event.properties.status ?? "reviewed"}</p>
        </div>
        <div class="depth">${depth.toFixed(1)} km</div>
      </article>
    `;
  }).join("") || `<article class="event-card"><p class="place">No events match the current filters.</p></article>`;
}

elements.refreshButton.addEventListener("click", loadEarthquakes);
elements.feedWindow.addEventListener("change", loadEarthquakes);
elements.minMagnitude.addEventListener("input", () => {
  elements.minMagnitudeValue.textContent = `${Number(elements.minMagnitude.value).toFixed(1)}+`;
  render();
});
elements.regionSearch.addEventListener("input", render);

loadEarthquakes();
setInterval(loadEarthquakes, 60_000);
