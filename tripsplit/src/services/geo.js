/**
 * Optional extras: geocoding + weather from Open-Meteo (free, no API key).
 * Every function resolves to null on any failure/timeout, so the core app never depends on it.
 */
const CACHE_KEY = "tripsplit.geo.v1";
const read = () => { try { return JSON.parse(localStorage.getItem(CACHE_KEY)) || {}; } catch { return {}; } };
const write = (c) => { try { localStorage.setItem(CACHE_KEY, JSON.stringify(c)); } catch { /* quota */ } };

async function getJson(url, ms = 6000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctl.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; } finally { clearTimeout(t); }
}

export async function geocode(name) {
  const key = `g:${name.trim().toLowerCase()}`;
  const cache = read();
  if (cache[key] !== undefined) return cache[key];
  const data = await getJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1&language=en&format=json`);
  const hit = data?.results?.[0];
  const value = hit ? { lat: hit.latitude, lon: hit.longitude, region: [hit.admin1, hit.country].filter(Boolean).join(", ") } : null;
  if (value || data) { cache[key] = value; write(cache); }
  return value;
}

const WMO = (c) => (c === 0 ? ["Clear", "☀️"] : c <= 3 ? ["Partly cloudy", "⛅"] : c <= 48 ? ["Fog", "🌫️"] : c <= 67 ? ["Rain", "🌧️"] : c <= 77 ? ["Snow", "🌨️"] : c <= 82 ? ["Showers", "🌦️"] : ["Storm", "⛈️"]);

/** Forecast for a date (YYYY-MM-DD) if within the next ~14 days, else today's. */
export async function weatherFor(point, dateKey) {
  const data = await getJson(
    `https://api.open-meteo.com/v1/forecast?latitude=${point.lat}&longitude=${point.lon}&daily=weathercode,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=14`
  );
  const d = data?.daily;
  if (!d?.time?.length) return null;
  let i = dateKey ? d.time.indexOf(dateKey) : -1;
  if (i < 0) i = 0;
  const [label, icon] = WMO(d.weathercode[i]);
  return { date: d.time[i], label, icon, max: Math.round(d.temperature_2m_max[i]), min: Math.round(d.temperature_2m_min[i]) };
}
