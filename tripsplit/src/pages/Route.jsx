import React, { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Pencil, Plus, Trash2 } from "lucide-react";
import { useTrip } from "../context/TripContext";
import { EmptyState, Field, Modal } from "../components/ui";
import RouteSketch from "../components/RouteSketch";
import { TRAVEL_MODES, estimateTravel, mapsRouteUrl, modeMeta } from "../utils/travel";
import { formatDateTime, formatDuration, fromLocalInput, toLocalInput, dayKey } from "../utils/dates";
import { geocode, weatherFor } from "../services/geo";

const keyOf = (s) => s.name.trim().toLowerCase();

export default function RoutePage() {
  const { trip, isClosed, updateStop, removeStop, reorderStops, busy } = useTrip();
  const [editor, setEditor] = useState(null); // {mode:'add', index} | {mode:'edit', stop}
  const [coords, setCoords] = useState({});
  const [weather, setWeather] = useState({});
  const stops = trip.stops;
  const names = stops.map(keyOf).join("|");

  // Optional extras (free Open-Meteo): never block the page, silently skipped on failure.
  useEffect(() => {
    let live = true;
    (async () => {
      for (const s of stops) {
        const k = keyOf(s);
        if (coords[k] !== undefined) continue;
        const c = await geocode(s.name);
        if (!live) return;
        setCoords((x) => ({ ...x, [k]: c }));
        if (c) {
          const w = await weatherFor(c, s.arrivalAt ? dayKey(s.arrivalAt) : undefined);
          if (live && w) setWeather((x) => ({ ...x, [k]: w }));
        }
      }
    })();
    return () => { live = false; };
  }, [names]); // eslint-disable-line react-hooks/exhaustive-deps

  const move = (i, dir) => {
    const ids = stops.map((s) => s.id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    reorderStops(ids);
  };
  const remove = (s) => {
    if (window.confirm(`Remove “${s.name}” from the route?`)) removeStop(s.id);
  };
  const mapsUrl = mapsRouteUrl(stops);

  return (
    <div className="stack">
      <div className="page-heading">
        <div>
          <h2>Route</h2>
          <p className="muted">{stops.length} stops · everyone sees changes instantly.</p>
        </div>
        <div className="row-wrap">
          {mapsUrl && <a className="btn subtle" href={mapsUrl} target="_blank" rel="noreferrer">Open in Google Maps</a>}
          {!isClosed && <button className="btn primary" onClick={() => setEditor({ mode: "add", index: Math.max(1, stops.length - 1) })}><Plus size={16} /> Add stop</button>}
        </div>
      </div>

      <RouteSketch stops={stops} coords={coords} />

      {stops.length === 0 ? <EmptyState title="No stops yet">Add your first stop.</EmptyState> : (
        <ol className="timeline">
          {stops.map((s, i) => {
            const next = stops[i + 1];
            const a = coords[keyOf(s)], b = next && coords[keyOf(next)];
            const est = a && b ? estimateTravel(a, b, s.modeToNext) : null;
            const w = weather[keyOf(s)];
            return (
              <li key={s.id}>
                <article className="stop">
                  <div className="stop-badge" data-end={i === 0 ? "start" : i === stops.length - 1 ? "end" : "mid"}>{i + 1}</div>
                  <div className="stop-main">
                    <div className="between">
                      <div>
                        <span className="tag">{i === 0 ? "Origin" : i === stops.length - 1 ? "Destination" : "Stop"}</span>
                        <h3>{s.name}</h3>
                      </div>
                      {!isClosed && (
                        <div className="icon-row">
                          <button className="icon-btn" aria-label={`Move ${s.name} up`} disabled={i === 0 || busy} onClick={() => move(i, -1)}><ChevronUp size={18} /></button>
                          <button className="icon-btn" aria-label={`Move ${s.name} down`} disabled={i === stops.length - 1 || busy} onClick={() => move(i, 1)}><ChevronDown size={18} /></button>
                          <button className="icon-btn" aria-label={`Edit ${s.name}`} onClick={() => setEditor({ mode: "edit", stop: s })}><Pencil size={16} /></button>
                          <button className="icon-btn danger" aria-label={`Remove ${s.name}`} disabled={stops.length <= 2 || busy} onClick={() => remove(s)}><Trash2 size={16} /></button>
                        </div>
                      )}
                    </div>
                    <div className="stop-meta">
                      {s.arrivalAt && <span>🕒 Arrive {formatDateTime(s.arrivalAt)}</span>}
                      {s.durationMinutes ? <span>🛏 Stay {formatDuration(s.durationMinutes)}</span> : null}
                      {s.departureAt && <span>➜ Depart {formatDateTime(s.departureAt)}</span>}
                      {w && <span title="Forecast from Open-Meteo">{w.icon} {w.min}–{w.max}°C {w.label}</span>}
                    </div>
                    {s.notes && <p className="stop-notes">{s.notes}</p>}
                  </div>
                </article>

                {next && (
                  <div className="leg">
                    <span className="leg-line" aria-hidden="true" />
                    <div className="leg-body">
                      <span className="leg-emoji" aria-hidden="true">{modeMeta(s.modeToNext).emoji}</span>
                      <label className="sr-only" htmlFor={`mode-${s.id}`}>Travel mode from {s.name} to {next.name}</label>
                      <select id={`mode-${s.id}`} value={s.modeToNext} disabled={isClosed || busy}
                        onChange={(e) => updateStop(s.id, { modeToNext: e.target.value }, "Travel mode saved")}>
                        {TRAVEL_MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                      </select>
                      <span className="muted small">to {next.name}</span>
                      {est && <span className="est" title="Straight-line estimate">≈ {formatDuration(est.minutes)} · {est.km} km</span>}
                      {!isClosed && <button className="link-btn small" onClick={() => setEditor({ mode: "add", index: i + 1 })}>+ Add stop here</button>}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <p className="muted small">Travel times are rough straight-line estimates from free geocoding data. Plan with your own tickets and timings.</p>

      {editor && <StopModal editor={editor} onClose={() => setEditor(null)} />}
    </div>
  );
}

function StopModal({ editor, onClose }) {
  const { trip, addStop, updateStop, busy } = useTrip();
  const stops = trip.stops;
  const editing = editor.mode === "edit" ? editor.stop : null;
  const [index, setIndex] = useState(editor.index ?? 1); // where the new stop goes
  const [name, setName] = useState(editing?.name || "");
  const [arrival, setArrival] = useState(editing?.arrivalAt ? toLocalInput(editing.arrivalAt) : "");
  const [stay, setStay] = useState(editing?.durationMinutes ? String(Math.round((editing.durationMinutes / 60) * 100) / 100) : "");
  const [notes, setNotes] = useState(editing?.notes || "");
  const prev = stops[index - 1];
  const [prevMode, setPrevMode] = useState(prev?.modeToNext || "car/cab");
  const [err, setErr] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    if (!name.trim()) return setErr("Give the stop a name.");
    const hours = stay === "" ? null : Number(stay);
    if (hours !== null && (!Number.isFinite(hours) || hours < 0)) return setErr("Stay must be a number of hours.");
    const durationMinutes = hours === null ? null : Math.round(hours * 60);
    const arrivalAt = arrival ? fromLocalInput(arrival) : null;
    const departureAt = arrivalAt && durationMinutes != null ? new Date(new Date(arrivalAt).getTime() + durationMinutes * 60000).toISOString() : null;
    const res = editing
      ? await updateStop(editing.id, { name: name.trim(), arrivalAt, durationMinutes, departureAt, notes: notes.trim() })
      // new stop keeps the journey mode that previously left the stop before it, so the onward leg is unchanged
      : await addStop({ name: name.trim(), arrivalAt, durationMinutes, notes: notes.trim(), modeToNext: prev?.modeToNext || "car/cab" }, index, prev ? prevMode : null);
    if (res.ok) onClose();
  };

  return (
    <Modal title={editing ? `Edit ${editing.name}` : "Add a stop"} onClose={onClose}
      footer={<><button className="btn ghost" type="button" onClick={onClose}>Cancel</button><button className="btn primary" type="submit" form="stop-form" disabled={busy}>{busy ? "Saving…" : editing ? "Save" : "Add stop"}</button></>}>
      <form id="stop-form" onSubmit={submit} className="form-grid" noValidate>
        <div className="full"><Field label="Place"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ajmer" autoFocus maxLength={60} /></Field></div>
        {!editing && (
          <>
            <div className="full"><Field label="Insert after" hint="Add a stop anywhere, including between two planned stops.">
              <select value={index} onChange={(e) => { const i = Number(e.target.value); setIndex(i); setPrevMode(stops[i - 1]?.modeToNext || "car/cab"); }}>
                {stops.map((s, i) => <option key={s.id} value={i + 1}>{s.name}{i === stops.length - 1 ? " (makes this the new destination)" : ""}</option>)}
                <option value={0}>At the very start (new origin)</option>
              </select>
            </Field></div>
            {prev && <div className="full"><Field label={`Travel mode: ${prev.name} → ${name.trim() || "new stop"}`}>
              <select value={prevMode} onChange={(e) => setPrevMode(e.target.value)}>{TRAVEL_MODES.map((m) => <option key={m.id} value={m.id}>{m.emoji} {m.label}</option>)}</select>
            </Field></div>}
          </>
        )}
        <Field label="Planned arrival (optional)"><input type="datetime-local" value={arrival} onChange={(e) => setArrival(e.target.value)} /></Field>
        <Field label="Stay (hours)"><input inputMode="decimal" value={stay} onChange={(e) => setStay(e.target.value)} placeholder="e.g. 24" /></Field>
        <div className="full"><Field label="Notes"><textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Places to see, bookings, reminders…" maxLength={300} /></Field></div>
        {err && <p className="form-error full" role="alert">{err}</p>}
      </form>
    </Modal>
  );
}
