import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useSession } from "../context/SessionContext";
import { Field, Spinner, ErrorState } from "../components/ui";
import { formatDate } from "../utils/dates";

export default function Join() {
  const { code } = useParams();
  const { backend, name, setName } = useSession();
  const nav = useNavigate();
  const [preview, setPreview] = useState(undefined); // undefined = loading, null = not found
  const [error, setError] = useState("");
  const [nameDraft, setNameDraft] = useState(name);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    backend.previewTrip(code).then((p) => live && setPreview(p)).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [backend, code]);

  const join = async (e) => {
    e.preventDefault();
    if (!nameDraft.trim()) return setError("Please enter your name.");
    setBusy(true); setError("");
    try {
      setName(nameDraft);
      nav(`/trip/${await backend.joinTrip(code, nameDraft)}`, { replace: true });
    } catch (er) { setError(er.message); } finally { setBusy(false); }
  };

  return (
    <div className="home narrow">
      <header className="home-top"><Link to="/" className="brand"><span className="brand-mark">✈</span> Trip<span className="orange">Split</span></Link></header>
      {preview === undefined && error ? <ErrorState message={error} /> :
        preview === undefined ? <Spinner label="Looking up your trip…" /> :
        preview === null ? <ErrorState title="Join code not found" message={`We couldn't find a trip for “${code}”. Check the code with whoever invited you.`} /> :
        <form className="card join-card" onSubmit={join}>
          {preview && (
            <>
              <p className="eyebrow">YOU’RE INVITED</p>
              <h1>{preview.name}</h1>
              <p className="muted">{preview.origin} → {preview.destination} · {formatDate(preview.startDate)} – {formatDate(preview.endDate)}</p>
              <p className="muted small">{preview.memberCount} {preview.memberCount === 1 ? "person" : "people"} on this trip. Your join time is recorded, and you won’t be charged for expenses from before you joined.</p>
            </>
          )}
          <Field label="Your name"><input value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} placeholder="Your name" maxLength={40} autoFocus /></Field>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="btn primary lg" type="submit" disabled={busy || preview?.status === "closed"}>{preview?.status === "closed" ? "Trip is closed" : busy ? "Joining…" : "Join trip"}</button>
        </form>}
    </div>
  );
}
