import React from "react";
import { modeMeta } from "../utils/travel";

const COLORS = { "car/cab": "#ff8b35", bus: "#e5547d", train: "#6d5bd0", flight: "#3b82f6", "bike/two-wheeler": "#18a999", walking: "#8b8aa0" };

/** Schematic route map from geocoded coordinates (no map tiles, no API key). */
export default function RouteSketch({ stops, coords }) {
  const pts = stops.map((s) => ({ s, c: coords[s.name.trim().toLowerCase()] })).filter((p) => p.c);
  if (pts.length < 2) return null;
  const W = 640, H = 260, pad = 44;
  const lats = pts.map((p) => p.c.lat), lons = pts.map((p) => p.c.lon);
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const kx = Math.cos((midLat * Math.PI) / 180); // equirectangular correction
  const xs = lons.map((l) => l * kx), minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...lats), maxY = Math.max(...lats);
  const spanX = Math.max(maxX - minX, 1e-6), spanY = Math.max(maxY - minY, 1e-6);
  const scale = Math.min((W - pad * 2) / spanX, (H - pad * 2) / spanY);
  const ox = (W - spanX * scale) / 2, oy = (H - spanY * scale) / 2;
  const P = pts.map((p, i) => ({ ...p, x: ox + (xs[i] - minX) * scale, y: H - (oy + (p.c.lat - minY) * scale) }));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="route-sketch" role="img" aria-label="Route overview">
      <rect width={W} height={H} rx="14" fill="var(--sketch-bg)" />
      {P.slice(0, -1).map((p, i) => {
        const q = P[i + 1];
        return (
          <g key={`l${i}`}>
            <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke={COLORS[p.s.modeToNext] || "#999"} strokeWidth="3.5" strokeLinecap="round"
              strokeDasharray={p.s.modeToNext === "flight" ? "2 7" : p.s.modeToNext === "walking" ? "1 6" : undefined} />
            <text x={(p.x + q.x) / 2} y={(p.y + q.y) / 2 - 7} textAnchor="middle" fontSize="15">{modeMeta(p.s.modeToNext).emoji}</text>
          </g>
        );
      })}
      {P.map((p, i) => (
        <g key={p.s.id}>
          <circle cx={p.x} cy={p.y} r="11" fill={i === 0 ? "#18a999" : i === P.length - 1 ? "#e5484d" : "var(--ink)"} stroke="#fff" strokeWidth="2.5" />
          <text x={p.x} y={p.y + 4} textAnchor="middle" fontSize="11" fontWeight="700" fill="#fff">{i + 1}</text>
          <text x={p.x} y={p.y + 27} textAnchor="middle" fontSize="12" fontWeight="600" fill="var(--text)">{p.s.name}</text>
        </g>
      ))}
    </svg>
  );
}
