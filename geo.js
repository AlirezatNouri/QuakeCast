// Small pure helpers shared by the app and the Node tests.
(function (root) {
  const PREFIX = /^\s*[\d.]+\s*km\s+[NSEW]{1,3}\s+of\s+/i;

  // "12 km SW of Ridgecrest, CA" -> "Ridgecrest, CA"
  function placeKey(place) {
    const cleaned = String(place ?? "").replace(PREFIX, "").trim();
    return cleaned || "Unknown region";
  }

  // Great-circle distance in kilometres (haversine).
  function distanceKm(lat1, lon1, lat2, lon2) {
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  function relativeTime(ms, now = Date.now()) {
    const minutes = Math.floor((now - ms) / 60e3);
    if (minutes < 1) return "just now";
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
    const days = Math.floor(hours / 24);
    return `${days} day${days === 1 ? "" : "s"} ago`;
  }

  const api = { placeKey, distanceKm, relativeTime };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.QuakeGeo = api;
})(typeof window !== "undefined" ? window : globalThis);
