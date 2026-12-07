import React, { useMemo } from "react";
import { Copy, ArrowRight } from "lucide-react";
import { calculateNetBalances, rawPairwiseTransfers, simplifyDebts } from "../utils/settlement";
import { formatMoney } from "../utils/money";
import { Avatar } from "./ui";
import { useToast } from "../context/ToastContext";

export function useSettlement(trip) {
  return useMemo(() => {
    const balances = calculateNetBalances(trip.members, trip.expenses);
    const transfers = simplifyDebts(balances);
    return { balances, transfers, rawCount: rawPairwiseTransfers(trip.expenses) };
  }, [trip.members, trip.expenses]);
}

export function settlementText(trip, transfers) {
  const lines = transfers.map((t) => `• ${t.fromName} pays ${t.toName} ${formatMoney(t.amountMinor, trip.currency)}`);
  return `TripSplit settlement for "${trip.name}":\n${lines.join("\n") || "All settled!"}`;
}

export default function SettlementPlan({ trip, settlement, title = "Who pays whom" }) {
  const toast = useToast();
  const { transfers, rawCount } = settlement;
  const mine = trip.me?.id;
  const copy = async () => {
    try { await navigator.clipboard.writeText(settlementText(trip, transfers)); toast("Settlement copied"); }
    catch { toast("Couldn't copy. Select the text manually.", "error"); }
  };
  return (
    <section className="card" aria-labelledby="plan-h">
      <header className="card-head">
        <div>
          <h2 id="plan-h">{title}</h2>
          <p className="muted small">
            {transfers.length
              ? rawCount > transfers.length
                ? `Minimised to ${transfers.length} payment${transfers.length > 1 ? "s" : ""} (from ${rawCount} if everyone paid back directly).`
                : `${transfers.length} payment${transfers.length > 1 ? "s" : ""} settle everything.`
              : "Nobody owes anything."}
          </p>
        </div>
        {transfers.length > 0 && <button className="btn subtle" onClick={copy}><Copy size={15} /> Copy</button>}
      </header>
      {transfers.length === 0 ? (
        <p className="all-settled">✅ All settled. No payments needed.</p>
      ) : (
        <ul className="transfers">
          {transfers.map((t) => (
            <li key={`${t.from}-${t.to}`} className={t.from === mine || t.to === mine ? "mine" : ""}>
              <span className="who"><Avatar name={t.fromName} id={t.from} size="sm" /><b>{t.fromName}</b></span>
              <span className="pays"><ArrowRight size={16} /></span>
              <span className="who"><Avatar name={t.toName} id={t.to} size="sm" /><b>{t.toName}</b></span>
              <strong className="amt">{formatMoney(t.amountMinor, trip.currency)}</strong>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
