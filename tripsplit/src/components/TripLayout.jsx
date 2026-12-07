import React, { useState } from "react";
import { Link, NavLink, Outlet, useParams } from "react-router-dom";
import { Home, Route as RouteIcon, Receipt, Wallet, BarChart3, Users, Plus, Copy } from "lucide-react";
import { TripProvider, useTrip } from "../context/TripContext";
import { useSession } from "../context/SessionContext";
import { useToast } from "../context/ToastContext";
import { Avatar, Spinner, ErrorState } from "./ui";
import ExpenseModal from "./ExpenseModal";

const NAV = [
  { to: ".", end: true, label: "Overview", icon: Home },
  { to: "route", label: "Route", icon: RouteIcon },
  { to: "expenses", label: "Expenses", icon: Receipt },
  { to: "balances", label: "Balances", icon: Wallet },
  { to: "summary", label: "Summary", icon: BarChart3 },
  { to: "people", label: "People", icon: Users }
];

export default function TripLayout() {
  const { tripId } = useParams();
  return <TripProvider tripId={tripId}><Frame /></TripProvider>;
}

function Frame() {
  const { trip, loading, error, refresh, live, me, isClosed, expenseDraft, openExpense } = useTrip();
  const { backend } = useSession();
  const toast = useToast();
  const [, force] = useState(0);

  if (loading && !trip) return <div className="boot"><Spinner label="Loading trip…" /></div>;
  if (!trip) return <div className="boot"><ErrorState title="Can't open this trip" message={error || "Trip not found."} onRetry={refresh} /><p className="center"><Link to="/" className="link-btn">← All trips</Link></p></div>;

  const copyCode = async () => {
    try { await navigator.clipboard.writeText(trip.inviteCode); toast("Join code copied"); } catch { toast(`Join code: ${trip.inviteCode}`); }
  };
  const identities = backend.kind === "local" ? backend.identities(trip.id) : [];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link to="/" className="brand"><span className="brand-mark">✈</span> Trip<span className="orange">Split</span></Link>
        <p className="side-label">THIS TRIP</p>
        <nav>
          {NAV.map(({ to, end, label, icon: Icon }) => (
            <NavLink key={label} to={to} end={end} className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}><Icon size={18} /> {label}</NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <Avatar name={me?.name} id={me?.id} />
          <div><b>{me?.name}</b><small>{me?.role === "admin" ? "Trip admin" : "Member"}</small></div>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="top-title">
            <Link to="/" className="crumb">All trips</Link>
            <h1>{trip.name}</h1>
          </div>
          <div className="top-actions">
            <span className={`pill ${isClosed ? "closed" : "active"}`}>{isClosed ? "Closed" : "Active"}</span>
            <span className="live" title={live === "live" ? "Synced live" : "Reconnecting…"}><i className={`live-dot ${live}`} /> <span className="hide-sm">{live === "live" ? "Live" : "Syncing"}</span></span>
            <button className="code-chip" onClick={copyCode} title="Copy join code"><Copy size={13} /> {trip.inviteCode}</button>
          </div>
        </header>

        {backend.kind === "local" && identities.length > 0 && (
          <div className="demo-banner">
            <span>Demo mode (this browser only). View as:</span>
            <select value={me?.id} onChange={(e) => { backend.actAs(trip.id, e.target.value); force((n) => n + 1); refresh(); }} aria-label="View as member">
              {identities.map((i) => <option key={i.memberId} value={i.memberId}>{i.name}{i.role === "admin" ? " (admin)" : ""}</option>)}
            </select>
            <span className="muted small">Open this page in a second tab and pick someone else to see changes sync.</span>
          </div>
        )}
        {isClosed && <div className="demo-banner closed">🔒 This trip is closed. Expenses and route are locked and the final settlement is on the Summary tab.</div>}

        <main className="page-content"><Outlet /></main>
      </div>

      {!isClosed && (
        <button className="fab" onClick={() => openExpense({})} aria-label="Add expense"><Plus size={22} /><span>Add expense</span></button>
      )}
      <nav className="mobile-nav" aria-label="Trip sections">
        {NAV.map(({ to, end, label, icon: Icon }) => (
          <NavLink key={label} to={to} end={end} className={({ isActive }) => (isActive ? "active" : "")}><Icon size={20} /><span>{label}</span></NavLink>
        ))}
      </nav>
      {expenseDraft && <ExpenseModal key={expenseDraft.id || "new"} />}
    </div>
  );
}
