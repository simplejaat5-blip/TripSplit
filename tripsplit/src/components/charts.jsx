import React from "react";

/** Dependency-free SVG/CSS charts: they size themselves and never render blank. */

export function Donut({ data, total, centerLabel, centerValue }) {
  const r = 52, c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <svg viewBox="0 0 140 140" className="donut" role="img" aria-label="Spending by category">
      <circle cx="70" cy="70" r={r} fill="none" stroke="var(--line)" strokeWidth="18" />
      {data.map((d) => {
        const len = total ? (d.value / total) * c : 0;
        const el = (
          <circle key={d.key} cx="70" cy="70" r={r} fill="none" stroke={d.color} strokeWidth="18"
            strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-offset} transform="rotate(-90 70 70)" />
        );
        offset += len;
        return el;
      })}
      <text x="70" y="66" textAnchor="middle" className="donut-value">{centerValue}</text>
      <text x="70" y="82" textAnchor="middle" className="donut-label">{centerLabel}</text>
    </svg>
  );
}

/** Vertical bars with value labels. rows: [{key,label,sub,value,highlight}] */
export function Columns({ rows, format }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="columns" role="img" aria-label="Day-wise spending">
      {rows.map((r) => (
        <div className="col" key={r.key}>
          <span className="col-val">{r.value ? format(r.value) : ""}</span>
          <div className="col-track">
            <div className={`col-bar ${r.highlight ? "hi" : ""}`} style={{ height: `${Math.max(r.value ? 4 : 0, (r.value / max) * 100)}%` }} />
          </div>
          <span className="col-label">{r.label}</span>
          {r.sub && <span className="col-sub">{r.sub}</span>}
        </div>
      ))}
    </div>
  );
}

/** Horizontal paired bars: paid vs consumed. rows: [{key,name,paid,consumed}] */
export function PairBars({ rows, format }) {
  const max = Math.max(1, ...rows.flatMap((r) => [r.paid, r.consumed]));
  return (
    <div className="pairbars">
      {rows.map((r) => (
        <div className="pair" key={r.key}>
          <div className="pair-name">{r.name}</div>
          <div className="pair-lines">
            <div className="pair-line"><span className="bar paid" style={{ width: `${(r.paid / max) * 100}%` }} /><em>{format(r.paid)}</em></div>
            <div className="pair-line"><span className="bar used" style={{ width: `${(r.consumed / max) * 100}%` }} /><em>{format(r.consumed)}</em></div>
          </div>
        </div>
      ))}
      <div className="legend"><span><i className="dot paid" />Paid</span><span><i className="dot used" />Consumed (their share)</span></div>
    </div>
  );
}
