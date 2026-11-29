# Warm redesign + map/list selection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle QuakeCast with a warm light "field journal" look and add two-way map/list selection.

**Architecture:** Pure helpers (place parsing, distance, relative time) move to `geo.js`, loaded before `app.js` and also `require`-able by Node for tests. `app.js` owns state, rendering and the new `state.selection`. `index.html`/`styles.css` are rewritten.

**Tech Stack:** HTML, CSS, vanilla JS, Leaflet 1.9.4 (unpkg), Google Fonts (Fraunces, Inter), Node's built-in `node:test` for helper tests.

**Spec:** `docs/superpowers/specs/2026-11-29-warm-redesign-map-selection-design.md`

## Global Constraints
- No framework, bundler or build step; no API key (USGS feeds are keyless).
- Palette: background `#FAF7F2`; magnitude ramp sage → amber → terracotta → deep red.
- Basemap: CARTO Voyager `https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png`.
- Click-empty-map radius: 100 km.
- Risk scoring math unchanged.

## Review Focus
- Quake with `place: null` or `""` → place key "Unknown region", still clickable, no crash.
- Place without comma ("Fiji region", "south of the Kermadec Islands") → key is whole string with distance prefix stripped.
- Clicking a dot must not also fire the empty-map click handler (Leaflet event propagation).
- Selection still active after the 60 s auto-refresh and after filter changes; list empties gracefully with a friendly message.
- Longitude wrap: distance between lon 179 and lon −179 is small (haversine handles it).

---

### Task 1: Pure helpers in `geo.js` with tests

**Files:**
- Create: `geo.js`, `tests/geo.test.js`

**Interfaces:**
- Produces (on `window.QuakeGeo` in browser, `module.exports` in Node):
  - `placeKey(place: string|null) -> string`
  - `distanceKm(lat1, lon1, lat2, lon2) -> number`
  - `relativeTime(ms: number, now?: number) -> string`

- [ ] **Step 1: Write tests**
```js
placeKey("12 km SW of Ridgecrest, CA") === "Ridgecrest, CA"
placeKey("Ridgecrest, CA") === "Ridgecrest, CA"
placeKey("5km N of Ridgecrest, CA") === "Ridgecrest, CA"
placeKey("Fiji region") === "Fiji region"
placeKey(null) === "Unknown region"; placeKey("") === "Unknown region"
Math.abs(distanceKm(0,0,0,1) - 111.2) < 0.5
distanceKm(0,179,0,-179) < 250
relativeTime(now - 30e3, now) === "just now"
relativeTime(now - 5*60e3, now) === "5 min ago"
relativeTime(now - 2*36e5, now) === "2 hours ago"
relativeTime(now - 3*864e5, now) === "3 days ago"
```
- [ ] **Step 2:** `node --test tests/` → FAIL (module missing)
- [ ] **Step 3:** Implement; `placeKey` strips `/^\s*[\d.]+\s*km\s+[NSEW]{1,3}\s+of\s+/i`.
- [ ] **Step 4:** `node --test tests/` → all pass
- [ ] **Step 5:** Commit `feat: add pure geo helpers with tests`

### Task 2: Rewrite `index.html` + `styles.css` (warm look)

**Files:** Modify `index.html`, `styles.css`; delete `server.err.log`, `server.out.log`.

- [ ] Header with title + friendly tagline + status/refresh; filter bar; map card; plain-language stats ("Earthquakes", "Strongest", "Near the surface", "Latest"); two panels: "Where the ground is busiest" and the events panel with heading `#listTitle` and a `#clearSelection` chip (hidden by default); "How we rank areas" explainer; footer crediting USGS.
- [ ] Load `geo.js` before `app.js`.
- [ ] Verify in browser pane: page renders, no console errors, mobile width (375) stacks to one column.
- [ ] Commit `style: warm field-journal redesign`

### Task 3: Selection behaviour in `app.js`

**Interfaces:** Consumes Task 1 helpers.
- `state.selection: null | {type:"place", key} | {type:"area", lat, lon, radiusKm:100}`
- `selectPlace(key)`, `selectArea(latlng)`, `clearSelection()`, `focusEvent(id)`
- `getVisibleEvents()` = filtered events ∩ selection.

- [ ] Dot click → `L.DomEvent.stopPropagation`, `selectPlace(placeKey(place))`, open popup.
- [ ] Map click → `selectArea`; draw 100 km `L.circle`; title uses most common `placeKey` inside, else "this spot".
- [ ] Event card click (and Enter key) → `focusEvent`: `map.flyTo([lat,lon], max(zoom,6))`, open popup, add pulse class to the marker.
- [ ] Non-selected markers get reduced opacity while a selection exists; Esc / chip clears.
- [ ] Stats and risk zones keep using all filtered events (selection only narrows list + highlights).
- [ ] Verify in browser: each Review Focus case; no console errors.
- [ ] Commit `feat: two-way map and list selection`

### Task 4: README update
- [ ] Document new interactions, note no API key needed; commit `docs: update README`.
