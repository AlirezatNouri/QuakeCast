# QuakeCast: warm redesign + map/list selection

Status: approved by owner, 2026-11-29

## Intent
Make QuakeCast look better and feel more human, and make the map and the event list
talk to each other in both directions.

## Goals
1. **Warm "field journal" look** (Claude's call, owner said "you pick"):
   light paper background `#FAF7F2`, white rounded cards with soft shadows, CARTO
   Voyager (light) basemap, Fraunces headings + Inter body (Google Fonts), plain-language
   copy, softer magnitude ramp (sage → amber → terracotta → deep red), relative times
   ("2 hours ago"), friendly empty states.
2. **Map → list (owner chose option C, "both")**
   - Click a quake dot → select its *place* (town name with "N km SW of" stripped).
     List shows only quakes with that place; matching dots highlighted, others faded.
   - Click empty map → select a ~100 km radius around the click. A soft circle is drawn;
     list shows quakes inside it, titled with the most common place inside (if any).
3. **List → map**: clicking an event card flies the map to it, pulses its dot and opens
   its popup.
4. A "Show all" chip (and Esc) clears the selection. Magnitude/feed filters still apply
   on top of a selection.

## Non-goals
- **No API key.** USGS earthquake GeoJSON feeds are public and keyless; there is nothing
  to configure. (Owner asked for one; finding explained to owner.)
- No framework, bundler or build step.
- No change to the risk-scoring math.

## Constraints
- Stays plain HTML + CSS + vanilla JS + Leaflet 1.9.4 from unpkg.
- Must keep working on mobile widths.
- Remove the empty committed `server.err.log` / `server.out.log`.

## Approaches
- **Rewrite in place on the existing vanilla stack (chosen).** Least setup, matches repo.
- React/Vite rewrite: rejected, adds tooling with no visible benefit for one page.
- Patch styles only and bolt features on: rejected, owner asked for a rewrite.

## Left to the builder
Exact spacing, copy wording, animation timing, and the precise place-name normalisation
rules (beyond stripping the leading distance/direction).
