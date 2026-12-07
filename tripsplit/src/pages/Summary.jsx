import React from "react";
import { Lock, Unlock, Download } from "lucide-react";
import { useTrip } from "../context/TripContext";
import { StatCard } from "../components/ui";
import { Donut, Columns, PairBars } from "../components/charts";
import SettlementPlan, { useSettlement } from "../components/SettlementPlan";
import { categoryBreakdown, dailyTrend, paidVsConsumed, totalSpend } from "../utils/analytics";
import { formatMoney } from "../utils/money";
import { dayKey } from "../utils/dates";

export default function Summary() {
  const { trip, isAdmin, isClosed, updateTrip, busy } = useTrip();
  const settlement = useSettlement(trip);
  const total = totalSpend(trip.expenses);
  const cats = categoryBreakdown(trip.expenses);
  const daily = dailyTrend(trip, trip.expenses);
  const rows = paidVsConsumed(trip.members, trip.expenses);
  const fmt = (v) => formatMoney(v, trip.currency);
  const compact = (v) => (v >= 100000 ? `${Math.round(v / 10000) / 10}k` : fmt(v).replace(/\.00$/, ""));
  const todayKey = dayKey(new Date());
  const peak = daily.reduce((b, d) => (d.totalMinor > (b?.totalMinor || 0) ? d : b), null);
  const perPersonAvg = trip.members.length ? Math.round(total / trip.members.length) : 0;

  const close = () => {
    if (window.confirm("Close this trip? Expenses and the route will be locked. You can reopen it later.")) updateTrip({ status: "closed" }, "Trip closed. Final settlement ready.");
  };
  const reopen = () => updateTrip({ status: "active" }, "Trip reopened");

  return (
    <div className="stack print-area">
      <div className="page-heading">
        <div>
          <h2>{isClosed ? "Final trip report" : "Trip summary"}</h2>
          <p className="muted">{isClosed ? "The trip is closed. These numbers are final." : "A live preview. Close the trip to lock it in."}</p>
        </div>
        <div className="row-wrap no-print">
          <button className="btn subtle" onClick={() => window.print()}><Download size={15} /> Print / PDF</button>
          {isAdmin && (isClosed
            ? <button className="btn subtle" onClick={reopen} disabled={busy}><Unlock size={15} /> Reopen</button>
            : <button className="btn secondary" onClick={close} disabled={busy}><Lock size={15} /> Close trip</button>)}
        </div>
      </div>

      {!isClosed && !isAdmin && <div className="note">Only the trip admin can close the trip. Until then this is a live preview.</div>}

      <div className="stat-grid">
        <StatCard label="Total trip cost" value={fmt(total)} hint={`${trip.expenses.length} expenses`} />
        <StatCard label="Average per person" value={fmt(perPersonAvg)} hint={`${trip.members.length} people`} />
        <StatCard label="Biggest day" value={peak ? fmt(peak.totalMinor) : "—"} hint={peak ? `Day ${peak.dayNo} · ${peak.label}` : "no spend yet"} />
        <StatCard label="Payments to settle" value={settlement.transfers.length} hint="minimised" />
      </div>

      <div className="two-col even">
        <section className="card">
          <h2>Spend by category</h2>
          {cats.length === 0 ? <p className="muted">No expenses yet.</p> : (
            <div className="donut-wrap">
              <Donut data={cats.map((c) => ({ key: c.id, value: c.totalMinor, color: c.color }))} total={total} centerValue={compact(total)} centerLabel="total" />
              <ul className="legend-list">
                {cats.map((c) => (
                  <li key={c.id}><i className="dot" style={{ background: c.color }} /><span className="grow">{c.emoji} {c.label}</span><b>{fmt(c.totalMinor)}</b><small className="muted">{Math.round((c.totalMinor / total) * 100)}%</small></li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="card">
          <h2>Per-person spend</h2>
          <p className="muted small">What each person actually consumed (their share of every expense).</p>
          <ul className="list compact">
            {rows.slice().sort((a, b) => b.consumedMinor - a.consumedMinor).map((r) => (
              <li key={r.memberId}>
                <div className="grow"><b>{r.name}</b>
                  <div className="meter"><span style={{ width: `${total ? (r.consumedMinor / Math.max(1, ...rows.map((x) => x.consumedMinor))) * 100 : 0}%` }} /></div></div>
                <strong>{fmt(r.consumedMinor)}</strong>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="card">
        <h2>Day-wise spending</h2>
        <Columns rows={daily.map((d) => ({ key: d.key, label: `Day ${d.dayNo}`, sub: d.label, value: d.totalMinor, highlight: d.key === todayKey }))} format={compact} />
      </section>

      <section className="card">
        <h2>Who paid vs. who consumed</h2>
        <PairBars rows={rows.map((r) => ({ key: r.memberId, name: r.name, paid: r.paidMinor, consumed: r.consumedMinor }))} format={fmt} />
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Person</th><th className="num">Paid</th><th className="num">Consumed</th><th className="num">Net</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.memberId}>
                  <td>{r.name}</td><td className="num">{fmt(r.paidMinor)}</td><td className="num">{fmt(r.consumedMinor)}</td>
                  <td className={`num ${r.balanceMinor > 0 ? "pos" : r.balanceMinor < 0 ? "neg" : ""}`}>{r.balanceMinor > 0 ? "+" : r.balanceMinor < 0 ? "−" : ""}{fmt(Math.abs(r.balanceMinor))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <SettlementPlan trip={trip} settlement={settlement} title={isClosed ? "Final settlement" : "Settlement plan (preview)"} />
    </div>
  );
}
