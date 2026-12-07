/** Travel modes (ids match the database CHECK constraint) and rough estimators. */
export const TRAVEL_MODES = [
  { id: "car/cab", label: "Car / Cab", emoji: "🚕", speedKmh: 50, circuity: 1.3, overheadMin: 0 },
  { id: "bus", label: "Bus", emoji: "🚌", speedKmh: 42, circuity: 1.3, overheadMin: 15 },
  { id: "train", label: "Train", emoji: "🚆", speedKmh: 55, circuity: 1.25, overheadMin: 30 },
  { id: "flight", label: "Flight", emoji: "✈️", speedKmh: 700, circuity: 1.05, overheadMin: 150 },
  { id: "bike/two-wheeler", label: "Bike", emoji: "🏍️", speedKmh: 40, circuity: 1.3, overheadMin: 0 },
  { id: "walking", label: "Walking", emoji: "🚶", speedKmh: 5, circuity: 1.2, overheadMin: 0 }
];
export const modeMeta = (id) => TRAVEL_MODES.find((m) => m.id === id) || TRAVEL_MODES[0];

export function haversineKm(a, b) {
  const R = 6371, rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Rough door-to-door estimate from straight-line distance. Always labelled "approx." in the UI. */
export function estimateTravel(a, b, modeId) {
  const mode = modeMeta(modeId);
  const km = haversineKm(a, b) * mode.circuity;
  return { km: Math.round(km), minutes: Math.round((km / mode.speedKmh) * 60 + mode.overheadMin) };
}

/** Google Maps directions link for the whole route (no API key needed). */
export function mapsRouteUrl(stops) {
  if (stops.length < 2) return null;
  const params = new URLSearchParams({ api: "1", origin: stops[0].name, destination: stops[stops.length - 1].name });
  const mid = stops.slice(1, -1).map((s) => s.name);
  if (mid.length) params.set("waypoints", mid.join("|"));
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}
