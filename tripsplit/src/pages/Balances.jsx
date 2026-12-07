import React from "react";
import { useTrip } from "../context/TripContext";
import { Avatar } from "../components/ui";
import SettlementPlan, { useSettlement } from "../components/SettlementPlan";
import { memberTotals } from "../utils/settlement";
import { formatMoney } from "../utils/money";

export default function Balances() {
  const { trip, me } = useTrip();
  const settlement = useSettlement(trip);
  const totals = memberTotals(trip.members, trip.expenses).sort((a, b) => b.balanceMinor - a.balanceMinor);
  const maxAbs = Math.max(1, ...totals.map((t) => Math.abs(t.balanceMinor)));

  return (
    <div className="stack">
      <div className="page-heading"><div><h2>Live balances</h2><p className="muted">Paid minus own share. Updates as expenses are added.</p></div></div>

      <section className="card">
        <ul className="balances">
          {totals.map((t) => {
            const pos = t.balanceMinor > 0, neg = t.balanceMinor < 0;
            return (
              <li key={t.memberId} className={t.memberId === me?.id ? "mine" : ""}>
                <div className="bal-top">
                  <span className="who"><Avatar name={t.name} id={t.memberId} /><b>{t.name}{t.memberId === me?.id ? " (you)" : ""}</b></span>
                  <strong className={pos ? "pos" : neg ? "neg" : "muted"}>{pos ? "gets back " : neg ? "owes " : "settled "}{(pos || neg) && formatMoney(Math.abs(t.balanceMinor), trip.currency)}</strong>
                </div>
                <div className="bal-bar" aria-hidden="true">
                  <span className={pos ? "pos" : "neg"} style={{ width: `${(Math.abs(t.balanceMinor) / maxAbs) * 100}%` }} />
                </div>
                <small className="muted">Paid {formatMoney(t.paidMinor, trip.currency)} · Share of costs {formatMoney(t.consumedMinor, trip.currency)}</small>
              </li>
            );
          })}
        </ul>
      </section>

      <SettlementPlan trip={trip} settlement={settlement} title="Settlement plan (if you closed today)" />
    </div>
  );
}
