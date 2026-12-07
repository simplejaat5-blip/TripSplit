import React from "react";
import { Copy, Share2 } from "lucide-react";
import { useTrip } from "../context/TripContext";
import { useToast } from "../context/ToastContext";

export const inviteLink = (code) => `${window.location.origin}${window.location.pathname}#/join/${code}`;

export default function InviteCard() {
  const { trip } = useTrip();
  const toast = useToast();
  const link = inviteLink(trip.inviteCode);
  const copy = async (text, msg) => {
    try { await navigator.clipboard.writeText(text); toast(msg); } catch { toast("Couldn't copy automatically. Select and copy it.", "error"); }
  };
  const wa = `https://wa.me/?text=${encodeURIComponent(`Join our trip "${trip.name}" on TripSplit: ${link}  (code: ${trip.inviteCode})`)}`;
  return (
    <section className="card invite">
      <h2>Invite friends</h2>
      <p className="muted small">Anyone with the link or code can join. Their join time is recorded.</p>
      <div className="code-big" aria-label="Join code">{trip.inviteCode}</div>
      <div className="row-wrap">
        <button className="btn subtle" onClick={() => copy(link, "Invite link copied")}><Copy size={15} /> Copy link</button>
        <button className="btn subtle" onClick={() => copy(trip.inviteCode, "Join code copied")}><Copy size={15} /> Copy code</button>
        <a className="btn subtle" href={wa} target="_blank" rel="noreferrer"><Share2 size={15} /> WhatsApp</a>
      </div>
    </section>
  );
}
