const test = require("node:test");
const assert = require("node:assert/strict");
const { placeKey, distanceKm, relativeTime } = require("../geo.js");

test("placeKey strips distance and direction prefix", () => {
  assert.equal(placeKey("12 km SW of Ridgecrest, CA"), "Ridgecrest, CA");
  assert.equal(placeKey("5km N of Ridgecrest, CA"), "Ridgecrest, CA");
  assert.equal(placeKey("3.4 km ENE of Pāhala, Hawaii"), "Pāhala, Hawaii");
});

test("placeKey keeps names without a prefix", () => {
  assert.equal(placeKey("Ridgecrest, CA"), "Ridgecrest, CA");
  assert.equal(placeKey("Fiji region"), "Fiji region");
  assert.equal(placeKey("  south of the Kermadec Islands "), "south of the Kermadec Islands");
});

test("placeKey handles missing places", () => {
  assert.equal(placeKey(null), "Unknown region");
  assert.equal(placeKey(undefined), "Unknown region");
  assert.equal(placeKey(""), "Unknown region");
});

test("distanceKm uses great-circle distance", () => {
  assert.ok(Math.abs(distanceKm(0, 0, 0, 1) - 111.2) < 0.5);
  assert.ok(distanceKm(0, 179, 0, -179) < 250);
  assert.equal(distanceKm(10, 10, 10, 10), 0);
});

test("relativeTime gives friendly wording", () => {
  const now = Date.UTC(2026, 10, 29, 12);
  assert.equal(relativeTime(now - 30e3, now), "just now");
  assert.equal(relativeTime(now - 5 * 60e3, now), "5 min ago");
  assert.equal(relativeTime(now - 36e5, now), "1 hour ago");
  assert.equal(relativeTime(now - 2 * 36e5, now), "2 hours ago");
  assert.equal(relativeTime(now - 864e5, now), "1 day ago");
  assert.equal(relativeTime(now - 3 * 864e5, now), "3 days ago");
});
