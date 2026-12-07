import React, { useState } from "react";
import { UserPlus } from "lucide-react";
import { useTrip } from "../context/TripContext";
import { Avatar, Field, Modal } from "../components/ui";
import InviteCard from "../components/InviteCard";
import { formatDateTime, fromLocalInput, toLocalInput } from "../utils/dates";

export default function People() {
  const { trip, me, isAdmin, isClosed, updateMember, addGuest, leaveTrip, updateTrip, busy } = useTrip();
  const [dialog, setDialog] = useState(null); // {type:'left'|'join'|'guest', member?}
  const [name, setName] = useState(trip.name);
  const [start, setStart] = useState(trip.startDate);
  const [end, setEnd] = useState(trip.endDate);

  const markLeft = (m) => setDialog({ type: "left", member: m });
  const rejoin = (m) => updateMember(m.id, { status: "active", leftAt: null }, `${m.name} is back on the trip`);
  const saveTrip = (e) => {
    e.preventDefault();
    if (!name.trim() || end < start) return;
    updateTrip({ name: name.trim(), startDate: start, endDate: end }, "Trip settings saved");
  };

  return (
    <div className="stack">
      <div className="page-heading"><div><h2>People</h2><p className="muted">Join times decide who is charged for what. Admins can mark people as left.</p></div>
        {isAdmin && !isClosed && <button className="btn primary" onClick={() => setDialog({ type: "guest" })}><UserPlus size={16} /> Add person</button>}</div>

      <div className="two-col">
        <section className="card">
          <h2>Members ({trip.members.length})</h2>
          <ul className="members">
            {trip.members.map((m) => {
              const gone = !!m.leftAt;
              const self = m.id === me?.id;
              return (
                <li key={m.id} className={gone ? "gone" : ""}>
                  <Avatar name={m.name} id={m.id} />
                  <div className="grow">
                    <b>{m.name}{self ? " (you)" : ""}</b>
                    <small className="muted block">Joined {formatDateTime(m.joinedAt)}{gone ? ` · Left ${formatDateTime(m.leftAt)}` : ""}{!m.userId ? " · added by admin" : ""}</small>
                  </div>
                  <span className={`pill ${m.role === "admin" ? "admin" : ""}`}>{m.role === "admin" ? "Admin" : "Member"}</span>
                  {gone && <span className="pill closed">Left</span>}
                  {isAdmin && !isClosed && (
                    <div className="row-wrap tight">
                      {gone ? <button className="btn subtle sm" onClick={() => rejoin(m)} disabled={busy}>Rejoin</button>
                        : <button className="btn subtle sm" onClick={() => markLeft(m)} disabled={busy}>Mark left</button>}
                      <button className="btn subtle sm" onClick={() => setDialog({ type: "join", member: m })}>Edit join time</button>
                      <button className="btn subtle sm" disabled={busy}
                        onClick={() => updateMember(m.id, { role: m.role === "admin" ? "member" : "admin" }, m.role === "admin" ? `${m.name} is now a member` : `${m.name} is now an admin`)}>
                        {m.role === "admin" ? "Make member" : "Make admin"}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {!isAdmin && me && !me.leftAt && !isClosed && (
            <button className="btn danger-soft" disabled={busy} onClick={() => window.confirm("Mark yourself as left? You won’t be charged for expenses after this moment.") && leaveTrip()}>I’m leaving the trip</button>
          )}
        </section>

        <div className="stack">
          <InviteCard />
          {isAdmin && (
            <form className="card form-grid" onSubmit={saveTrip}>
              <h2 className="full">Trip settings</h2>
              <div className="full"><Field label="Trip name"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} disabled={isClosed} /></Field></div>
              <Field label="Start"><input type="date" value={start} onChange={(e) => setStart(e.target.value)} disabled={isClosed} /></Field>
              <Field label="End"><input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} disabled={isClosed} /></Field>
              <div className="full"><small className="muted">Base currency ({trip.currency}) is fixed once a trip is created.</small></div>
              {!isClosed && <button className="btn secondary full" type="submit" disabled={busy || !name.trim() || end < start}>Save settings</button>}
            </form>
          )}
        </div>
      </div>

      {dialog && <PeopleDialog dialog={dialog} onClose={() => setDialog(null)} />}
    </div>
  );
}

function PeopleDialog({ dialog, onClose }) {
  const { updateMember, addGuest, busy } = useTrip();
  const m = dialog.member;
  const [name, setName] = useState("");
  const [when, setWhen] = useState(toLocalInput(dialog.type === "join" ? m.joinedAt : undefined));
  const [err, setErr] = useState("");
  const title = dialog.type === "left" ? `${m.name} left the trip` : dialog.type === "join" ? `Join time for ${m.name}` : "Add a person";
  const hint = dialog.type === "left" ? "They won’t be charged for expenses after this moment."
    : dialog.type === "join" ? "They are only charged for expenses dated on or after this time (admins can still include them explicitly)."
    : "For a friend without the app. They’re charged only from their join time.";

  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    const iso = fromLocalInput(when);
    if (!iso) return setErr("Pick a valid date and time.");
    let res;
    if (dialog.type === "left") {
      if (new Date(iso) < new Date(m.joinedAt)) return setErr("That is before they joined.");
      res = await updateMember(m.id, { status: "inactive", leftAt: iso }, `${m.name} marked as left`);
    } else if (dialog.type === "join") {
      if (m.leftAt && new Date(iso) > new Date(m.leftAt)) return setErr("Join time must be before the left time.");
      res = await updateMember(m.id, { joinedAt: iso }, "Join time updated");
    } else {
      if (!name.trim()) return setErr("Enter a name.");
      res = await addGuest(name, iso);
    }
    if (res.ok) onClose();
  };

  return (
    <Modal title={title} onClose={onClose}
      footer={<><button className="btn ghost" type="button" onClick={onClose}>Cancel</button><button className="btn primary" type="submit" form="people-form" disabled={busy}>Save</button></>}>
      <form id="people-form" onSubmit={submit} className="form-grid" noValidate>
        {dialog.type === "guest" && <div className="full"><Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={40} /></Field></div>}
        <div className="full"><Field label={dialog.type === "left" ? "Left at" : "Joined at"} hint={hint}>
          <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
        </Field></div>
        {err && <p className="form-error full" role="alert">{err}</p>}
      </form>
    </Modal>
  );
}
