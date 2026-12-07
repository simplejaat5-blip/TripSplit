import React, { useMemo, useState } from "react";
import { Modal, Field, Segmented, Avatar } from "./ui";
import { CATEGORIES } from "../utils/analytics";
import { fromMinorUnits, formatMoney, toMinorUnits } from "../utils/money";
import { fromLocalInput, toLocalInput } from "../utils/dates";
import { buildShares } from "../utils/splitExpense";
import { checkExpense, eligibleMemberIds, ineligibleReason, isMemberEligible } from "../utils/tripRules";
import { useTrip } from "../context/TripContext";

/** Fast expense entry: title, amount, category, who paid, who shares. A few taps for the common case. */
export default function ExpenseModal() {
  const { trip, me, isAdmin, expenseDraft, closeExpense, saveExpense, busy } = useTrip();
  const editing = expenseDraft?.id ? expenseDraft : null;
  const members = trip.members.filter((m) => m.status !== "removed");

  const [title, setTitle] = useState(editing?.title || "");
  const [amount, setAmount] = useState(editing ? fromMinorUnits(editing.amountMinor) : "");
  const [category, setCategory] = useState(editing?.category || "food");
  const [when, setWhen] = useState(toLocalInput(editing?.date));
  const [paidBy, setPaidBy] = useState(editing?.paidBy || me?.id || members[0]?.id);
  const [splitType, setSplitType] = useState(editing?.splitType || "equal");
  const [isFixed, setIsFixed] = useState(!!editing?.isFixed);
  const [picked, setPicked] = useState(() =>
    new Set(editing ? editing.shares.map((s) => s.memberId) : eligibleMemberIds(members, new Date().toISOString())));
  const [touched, setTouched] = useState(!!editing);
  const [exact, setExact] = useState(() =>
    Object.fromEntries((editing?.shares || []).map((s) => [s.memberId, fromMinorUnits(s.amountMinor)])));
  const [error, setError] = useState("");

  const dateIso = fromLocalInput(when);
  const canOverride = isAdmin || isFixed; // who may charge people outside their join/leave window

  const onWhen = (v) => {
    setWhen(v);
    const iso = fromLocalInput(v);
    if (!iso) return;
    // Until the user hand-picks people, follow the late-joiner rule automatically.
    if (!touched) setPicked(new Set(eligibleMemberIds(members, iso)));
    else if (!(isAdmin || isFixed)) setPicked((p) => new Set([...p].filter((id) => isMemberEligible(members.find((m) => m.id === id), iso))));
  };
  const toggle = (id) => { setTouched(true); setPicked((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; }); };
  const setFixed = (v) => {
    setIsFixed(v);
    if (!v && !isAdmin && dateIso) setPicked((p) => new Set([...p].filter((id) => isMemberEligible(members.find((m) => m.id === id), dateIso))));
  };

  const totalMinor = useMemo(() => { try { return toMinorUnits(amount); } catch { return null; } }, [amount]);
  const ids = members.filter((m) => picked.has(m.id)).map((m) => m.id);

  // live preview of shares
  const preview = useMemo(() => {
    if (totalMinor == null || !ids.length) return null;
    try {
      const exactById = Object.fromEntries(ids.map((id) => [id, (() => { try { return toMinorUnits(exact[id] || "0"); } catch { return NaN; } })()]));
      if (splitType === "exact" && Object.values(exactById).some(Number.isNaN)) return null;
      return buildShares({ splitType, totalMinor, participantIds: ids, exactById });
    } catch { return null; }
  }, [splitType, totalMinor, ids.join(","), exact]); // eslint-disable-line react-hooks/exhaustive-deps

  const exactSum = splitType === "exact"
    ? ids.reduce((n, id) => { try { return n + toMinorUnits(exact[id] || "0"); } catch { return n; } }, 0) : 0;
  const remaining = totalMinor == null ? null : totalMinor - exactSum;

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    let amountMinor;
    try { amountMinor = toMinorUnits(amount); } catch (err) { return setError(err.message); }
    if (!dateIso) return setError("Pick a valid date and time.");
    let shares;
    try {
      const exactById = Object.fromEntries(ids.map((id) => [id, toMinorUnits(exact[id] || "0")]));
      shares = buildShares({ splitType, totalMinor: amountMinor, participantIds: ids, exactById });
    } catch (err) { return setError(err.message); }
    const expense = {
      id: editing?.id, title: title.trim(), amountMinor, category, date: dateIso, paidBy, splitType,
      isFixed, shares: shares.map((s) => ({ memberId: s.memberId, amountMinor: s.amountMinor }))
    };
    const problem = checkExpense({ members: trip.members, me, expense, tripClosed: false });
    if (problem) return setError(problem);
    const res = await saveExpense(expense);
    if (res.ok) closeExpense();
  };

  const shareOf = (id) => preview?.find((s) => s.memberId === id)?.amountMinor;

  return (
    <Modal title={editing ? "Edit expense" : "Add expense"} onClose={closeExpense} wide
      footer={
        <>
          <button type="button" className="btn ghost" onClick={closeExpense}>Cancel</button>
          <button type="submit" form="expense-form" className="btn primary" disabled={busy}>{busy ? "Saving…" : editing ? "Save changes" : "Add expense"}</button>
        </>
      }>
      <form id="expense-form" onSubmit={submit} className="form-grid" noValidate>
        <Field label="What was it for?">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Dinner, cab, tickets…" autoFocus maxLength={80} required />
        </Field>
        <Field label={`Amount (${trip.currency})`}>
          <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0.00" required />
        </Field>

        <div className="field full">
          <span className="field-label">Category</span>
          <div className="chips">
            {CATEGORIES.map((c) => (
              <button type="button" key={c.id} className={`chip ${category === c.id ? "on" : ""}`} onClick={() => setCategory(c.id)}>
                <span aria-hidden="true">{c.emoji}</span> {c.label}
              </button>
            ))}
          </div>
        </div>

        <Field label="When">
          <input type="datetime-local" value={when} onChange={(e) => onWhen(e.target.value)} required />
        </Field>
        <Field label="Paid by">
          <select value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
            {members.map((m) => <option key={m.id} value={m.id}>{m.name}{m.id === me?.id ? " (you)" : ""}</option>)}
          </select>
        </Field>

        <div className="field full">
          <span className="field-label">Split</span>
          <Segmented value={splitType} onChange={setSplitType} options={[{ value: "equal", label: "Equally" }, { value: "exact", label: "Exact amounts" }]} />
        </div>

        <label className="check full fixed-toggle">
          <input type="checkbox" checked={isFixed} onChange={(e) => setFixed(e.target.checked)} />
          <span><b>Pre-booked / fixed cost</b> (hotel, tickets, rental): choose exactly who pays, even people who join later.</span>
        </label>

        <div className="field full">
          <div className="between">
            <span className="field-label">Split among ({ids.length})</span>
            <button type="button" className="link-btn" onClick={() => { setTouched(true); setPicked(new Set(members.filter((m) => dateIso && (canOverride || isMemberEligible(m, dateIso))).map((m) => m.id))); }}>
              Select all{canOverride ? "" : " eligible"}
            </button>
          </div>
          <ul className="people-pick">
            {members.map((m) => {
              const reason = dateIso ? ineligibleReason(m, dateIso) : null;
              const blocked = !!reason && !canOverride;
              const on = picked.has(m.id);
              return (
                <li key={m.id} className={`${on ? "on" : ""} ${blocked ? "blocked" : ""}`}>
                  <label className="check">
                    <input type="checkbox" checked={on} disabled={blocked} onChange={() => toggle(m.id)} />
                    <Avatar name={m.name} id={m.id} size="sm" />
                    <span className="grow">
                      <b>{m.name}</b>
                      {reason === "joined-later" && <small className="warn-text"> joined later{canOverride ? " · included by choice" : " · not charged"}</small>}
                      {reason === "left-earlier" && <small className="warn-text"> left earlier{canOverride ? " · included by choice" : " · not charged"}</small>}
                    </span>
                  </label>
                  {on && splitType === "equal" && <span className="share">{shareOf(m.id) != null ? formatMoney(shareOf(m.id), trip.currency) : "—"}</span>}
                  {on && splitType === "exact" && (
                    <input className="share-input" inputMode="decimal" placeholder="0.00" value={exact[m.id] ?? ""}
                      onChange={(e) => setExact((x) => ({ ...x, [m.id]: e.target.value }))} aria-label={`${m.name} share`} />
                  )}
                </li>
              );
            })}
          </ul>
          {splitType === "exact" && remaining != null && (
            <small className={remaining === 0 ? "ok-text" : "warn-text"}>
              {remaining === 0 ? "✓ Shares add up to the total" : remaining > 0 ? `${formatMoney(remaining, trip.currency)} still to assign` : `${formatMoney(-remaining, trip.currency)} over the total`}
            </small>
          )}
          {!canOverride && <small className="muted">People who weren’t on the trip at that time aren’t charged. An admin can include them.</small>}
        </div>

        {error && <p className="form-error full" role="alert">{error}</p>}
      </form>
    </Modal>
  );
}
