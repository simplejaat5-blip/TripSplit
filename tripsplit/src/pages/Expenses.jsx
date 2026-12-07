import React, { useMemo, useState } from "react";
import { Download, Pencil, Plus, Trash2 } from "lucide-react";
import { useTrip } from "../context/TripContext";
import { EmptyState } from "../components/ui";
import { CATEGORIES, categoryMeta } from "../utils/analytics";
import { formatMoney } from "../utils/money";
import { dayKey, dayNumber, formatDay, formatDateTime } from "../utils/dates";
import { expensesToCsv } from "../utils/csv";

export default function Expenses() {
  const { trip, me, isAdmin, isClosed, openExpense, deleteExpense, nameOf, busy } = useTrip();
  const [cat, setCat] = useState("all");
  const [q, setQ] = useState("");

  const groups = useMemo(() => {
    const list = trip.expenses
      .filter((e) => (cat === "all" || e.category === cat) && (!q.trim() || e.title.toLowerCase().includes(q.trim().toLowerCase())))
      .sort((a, b) => new Date(b.date) - new Date(a.date));
    const map = new Map();
    for (const e of list) {
      const k = dayKey(e.date);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(e);
    }
    return [...map.entries()];
  }, [trip.expenses, cat, q]);

  const exportCsv = () => {
    const blob = new Blob([expensesToCsv(trip)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${trip.name.replace(/[^\w-]+/g, "_")}_expenses.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const del = (e) => { if (window.confirm(`Delete “${e.title}”? This changes everyone’s balances.`)) deleteExpense(e.id); };

  return (
    <div className="stack">
      <div className="page-heading">
        <div><h2>Expenses</h2><p className="muted">{trip.expenses.length} total · amounts in {trip.currency}</p></div>
        <div className="row-wrap">
          <button className="btn subtle" onClick={exportCsv} disabled={!trip.expenses.length}><Download size={15} /> CSV</button>
          {!isClosed && <button className="btn primary" onClick={() => openExpense({})}><Plus size={16} /> Add expense</button>}
        </div>
      </div>

      <div className="filters">
        <input className="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search expenses" aria-label="Search expenses" />
        <div className="chips scroll">
          <button className={`chip ${cat === "all" ? "on" : ""}`} onClick={() => setCat("all")}>All</button>
          {CATEGORIES.map((c) => <button key={c.id} className={`chip ${cat === c.id ? "on" : ""}`} onClick={() => setCat(c.id)}>{c.emoji} {c.label}</button>)}
        </div>
      </div>

      {trip.expenses.length === 0 ? (
        <EmptyState icon="🧾" title="No expenses yet" action={!isClosed && <button className="btn primary" onClick={() => openExpense({})}>Add the first expense</button>}>
          Add what you pay for as you go. Balances update instantly for everyone.
        </EmptyState>
      ) : groups.length === 0 ? (
        <EmptyState icon="🔎" title="Nothing matches">Try a different category or search.</EmptyState>
      ) : groups.map(([key, list]) => (
        <section key={key} className="card day-group">
          <header className="day-head">
            <h3>Day {dayNumber(trip, list[0].date)} <span className="muted">· {formatDay(key, { weekday: "short", day: "numeric", month: "short" })}</span></h3>
            <strong>{formatMoney(list.reduce((n, e) => n + e.amountMinor, 0), trip.currency)}</strong>
          </header>
          <ul className="list">
            {list.map((e) => {
              const canEdit = !isClosed;
              const canDelete = canEdit && (isAdmin || e.createdBy === me?.userId || e.createdBy === me?.id);
              const explicit = e.shares.some((s) => s.explicit);
              return (
                <li key={e.id} className="exp-row">
                  <details>
                    <summary>
                      <span className="emoji">{categoryMeta(e.category).emoji}</span>
                      <div className="grow">
                        <b>{e.title}</b>
                        <small className="muted block">{nameOf(e.paidBy)} paid · split {e.splitType === "exact" ? "by amounts" : "equally"} among {e.shares.length}</small>
                        <span className="tags">
                          {e.isFixed && <span className="tag">Pre-booked</span>}
                          {explicit && <span className="tag warn">Includes someone outside their stay</span>}
                        </span>
                      </div>
                      <strong>{formatMoney(e.amountMinor, trip.currency)}</strong>
                    </summary>
                    <div className="exp-detail">
                      <p className="muted small">{formatDateTime(e.date)}</p>
                      <ul className="share-list">
                        {e.shares.slice().sort((a, b) => nameOf(a.memberId).localeCompare(nameOf(b.memberId))).map((s) => (
                          <li key={s.memberId}><span>{nameOf(s.memberId)}{s.memberId === e.paidBy ? " (paid)" : ""}</span><span>{formatMoney(s.amountMinor, trip.currency)}</span></li>
                        ))}
                      </ul>
                      {canEdit && (
                        <div className="row-wrap">
                          <button className="btn subtle" onClick={() => openExpense(e)}><Pencil size={14} /> Edit</button>
                          {canDelete && <button className="btn danger-soft" onClick={() => del(e)} disabled={busy}><Trash2 size={14} /> Delete</button>}
                        </div>
                      )}
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
