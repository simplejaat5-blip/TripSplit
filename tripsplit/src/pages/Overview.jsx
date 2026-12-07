import React from "react";
import { Link } from "react-router-dom";
import { useTrip } from "../context/TripContext";
import { StatCard, Avatar } from "../components/ui";
import { formatMoney } from "../utils/money";
import { formatDate, formatDateTime, dayNumber, daysBetween } from "../utils/dates";
import { totalSpend, categoryMeta } from "../utils/analytics";
import { modeMeta } from "../utils/travel";
import { useSettlement } from "../components/SettlementPlan";
import InviteCard from "../components/InviteCard";

export default function Overview() {
  const { trip, me, isAdmin, isClosed, openExpense } = useTrip();
  const settlement = useSettlement(trip);
  const mine = settlement.balances.find((b) => b.memberId === me?.id)?.balanceMinor || 0;
  const total = totalSpend(trip.expenses);
  const length = daysBetween(trip.startDate, trip.endDate) + 1;
  const dayNo = Math.min(Math.max(dayNumber(trip, new Date().toISOString()), 0), length + 1);
  const recent = trip.expenses.slice().sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 5);
  const active = trip.members.filter((m) => m.status === "active" && !m.leftAt);
  const first = trip.stops[0], last = trip.stops[trip.stops.length - 1];

  return (
    <div className="stack">
      <section className="hero-trip">
        <p className="eyebrow">{isClosed ? "TRIP CLOSED" : dayNo < 1 ? "UPCOMING TRIP" : dayNo > length ? "TRIP ENDED" : `DAY ${dayNo} OF ${length}`}</p>
        <h2>{first?.name} → {last?.name}</h2>
        <p>{formatDate(trip.startDate)} – {formatDate(trip.endDate)} · {trip.stops.length} stops · {active.length} travelling</p>
        <div className="route-strip" aria-label="Route">
          {trip.stops.map((s, i) => (
            <React.Fragment key={s.id}>
              <span className="route-node">{s.name}</span>
              {i < trip.stops.length - 1 && <span className="route-leg" title={modeMeta(s.modeToNext).label}>{modeMeta(s.modeToNext).emoji}</span>}
            </React.Fragment>
          ))}
        </div>
      </section>

      <div className="stat-grid">
        <StatCard label="Total spend" value={formatMoney(total, trip.currency)} hint={`${trip.expenses.length} expense${trip.expenses.length === 1 ? "" : "s"}`} />
        <StatCard label="Your balance" tone={mine > 0 ? "pos" : mine < 0 ? "neg" : ""} value={formatMoney(Math.abs(mine), trip.currency)} hint={mine > 0 ? "you are owed" : mine < 0 ? "you owe" : "all square"} />
        <StatCard label="Payments to settle" value={settlement.transfers.length} hint={settlement.transfers.length ? "after simplification" : "nothing pending"} />
        <StatCard label="People" value={trip.members.length} hint={`${active.length} active`} />
      </div>

      <div className="two-col">
        <section className="card">
          <header className="card-head"><h2>Recent expenses</h2><Link to={`/trip/${trip.id}/expenses`} className="link-btn">See all</Link></header>
          {recent.length === 0 ? (
            <p className="muted">No expenses yet.{!isClosed && <> <button className="link-btn" onClick={() => openExpense({})}>Add the first one</button></>}</p>
          ) : (
            <ul className="list">
              {recent.map((e) => (
                <li key={e.id}>
                  <span className="emoji">{categoryMeta(e.category).emoji}</span>
                  <div className="grow"><b>{e.title}</b><small className="muted">{trip.members.find((m) => m.id === e.paidBy)?.name} paid · {formatDateTime(e.date)}</small></div>
                  <strong>{formatMoney(e.amountMinor, trip.currency)}</strong>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="stack">
          <InviteCard />
          <section className="card">
            <header className="card-head"><h2>Travellers</h2><Link to={`/trip/${trip.id}/people`} className="link-btn">Manage</Link></header>
            <ul className="list compact">
              {trip.members.map((m) => (
                <li key={m.id}>
                  <Avatar name={m.name} id={m.id} size="sm" />
                  <div className="grow"><b>{m.name}</b>{m.id === me?.id && <small className="muted"> (you)</small>}
                    <small className="muted block">{m.leftAt ? `Left ${formatDateTime(m.leftAt)}` : `Joined ${formatDateTime(m.joinedAt)}`}</small></div>
                  {m.role === "admin" && <span className="pill admin">Admin</span>}
                  {m.leftAt && <span className="pill closed">Left</span>}
                </li>
              ))}
            </ul>
          </section>
          {isAdmin && !isClosed && (
            <section className="card cta">
              <h2>Wrapping up?</h2>
              <p className="muted">Close the trip to lock expenses and generate the final analysis and settlement.</p>
              <Link to={`/trip/${trip.id}/summary`} className="btn secondary">Go to summary</Link>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
