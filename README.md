# QuakeCast

QuakeCast is a client-side earthquake monitoring dashboard that visualizes live USGS seismic activity on an interactive world map and ranks near-term risk zones using a lightweight heuristic scoring model.

## Features

- Live earthquake feed from USGS GeoJSON summaries
- Interactive Leaflet map with magnitude-scaled markers
- Feed window filters for the past 24 hours, 7 days, or 30 days
- Minimum magnitude slider and region text search
- Live summary cards for event count, strongest event, shallow events, and latest update
- Risk zone scoring based on recency, magnitude energy, depth, clustering, and aftershock weighting
- Responsive layout for desktop and mobile

## Tech Stack

- HTML
- CSS
- Vanilla JavaScript
- [Leaflet](https://leafletjs.com/)
- USGS Earthquake Hazards Program feeds
- CARTO dark basemap tiles

## Project Structure

```text
.
|-- index.html   # App layout and UI structure
|-- styles.css   # Visual design, layout, and Leaflet fallback styles
|-- app.js       # Feed loading, filtering, rendering, and risk scoring
```

## How It Works

The app loads one of three USGS earthquake feeds:

- `all_day`
- `all_week`
- `all_month`

After loading the selected feed, the client:

1. Sorts events by time.
2. Applies the active magnitude and region filters.
3. Renders earthquake markers on the map.
4. Computes summary statistics.
5. Groups events into 5-degree geographic cells.
6. Produces a normalized seismic risk score for each cell.

The risk score combines:

- recency weighting
- magnitude-derived energy
- shallow-depth emphasis
- extra short-term weight for recent `M5+` events

This is a heuristic visualization model, not a real earthquake prediction system.

## Running Locally

This is a static frontend app, so you can run it with any simple local server.

### Option 1: VS Code Live Server

Open the repo and serve `index.html` with Live Server.

### Option 2: Python

```bash
python -m http.server 8000
```

Then open `http://localhost:8000`.

### Option 3: Node

```bash
npx serve .
```

## Data Sources

- USGS earthquake GeoJSON feeds: `https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php`
- CARTO basemap tiles
- OpenStreetMap attribution data

## Notes

- The app fetches live data directly in the browser.
- It refreshes automatically every 60 seconds.
- The map displays up to 900 filtered events at a time for performance.
- Leaflet CDN assets are used directly from `unpkg`.
- `styles.css` includes fallback layout rules so the map remains usable if Leaflet CSS does not load correctly.

## Disclaimer

QuakeCast does not predict earthquakes. It surfaces recent seismic patterns to help users explore where activity is elevated based on the latest public feed data.
