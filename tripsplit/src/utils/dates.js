/** Date helpers. Everything is stored as ISO strings; shown in the viewer's local time. */
const pad = (n) => String(n).padStart(2, "0");

/** ISO -> value for <input type="datetime-local"> */
export function toLocalInput(iso) {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
/** datetime-local value -> ISO (or null) */
export function fromLocalInput(v) {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
/** Local calendar-day key "YYYY-MM-DD" for an ISO timestamp or Date. */
export function dayKey(v) {
  const d = new Date(v);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function addDays(key, n) {
  const [y, m, d] = key.split("-").map(Number);
  return dayKey(new Date(y, m - 1, d + n));
}
export function daysBetween(aKey, bKey) {
  const [ay, am, ad] = aKey.split("-").map(Number);
  const [by, bm, bd] = bKey.split("-").map(Number);
  return Math.round((new Date(by, bm - 1, bd) - new Date(ay, am - 1, ad)) / 86400000);
}
export function formatDay(key, opts = { day: "numeric", month: "short" }) {
  const [y, m, d] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", opts).format(new Date(y, m - 1, d));
}
export function formatDate(v) {
  if (!v) return "—";
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(new Date(v));
}
export function formatDateTime(v) {
  if (!v) return "—";
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(v));
}
export function formatDuration(minutes) {
  const m = Math.round(Number(minutes) || 0);
  if (!m) return "";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60), r = m % 60;
  if (h >= 48) { const d = Math.round(h / 24); return `${d} days`; }
  return r ? `${h}h ${r}m` : `${h}h`;
}
/** "Day N" of the trip for a timestamp (1-based, may be <1 or > length). */
export function dayNumber(trip, v) {
  return daysBetween(trip.startDate, dayKey(v)) + 1;
}
