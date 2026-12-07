import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "./SessionContext";
import { useToast } from "./ToastContext";

const TripContext = createContext(null);
export const useTrip = () => useContext(TripContext);

/**
 * Loads ONE trip, keeps it in sync (realtime + polling fallback) and exposes write actions.
 * Every write: run -> toast on error -> refetch, so the UI always shows the server's truth
 * (this is what keeps two simultaneous editors consistent).
 */
export function TripProvider({ tripId, children }) {
  const { backend } = useSession();
  const toast = useToast();
  const [trip, setTrip] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [live, setLive] = useState("connecting");
  const [busy, setBusy] = useState(false);
  const [expenseDraft, setExpenseDraft] = useState(null); // null = closed, {} = new, {...} = edit
  const seq = useRef(0);

  const refresh = useCallback(async () => {
    const n = ++seq.current;
    try {
      const t = await backend.getTrip(tripId);
      if (n === seq.current) { setTrip(t); setError(""); }
    } catch (e) {
      if (n === seq.current) setTrip((cur) => { if (!cur) setError(e.message); return cur; });
    } finally {
      if (n === seq.current) setLoading(false);
    }
  }, [backend, tripId]);

  useEffect(() => {
    setTrip(null); setError(""); setLoading(true); setLive("connecting");
    refresh();
    const unsub = backend.subscribe(tripId, refresh, setLive);
    return unsub;
  }, [backend, tripId, refresh]);

  const act = useCallback(async (fn, okMessage) => {
    setBusy(true);
    try {
      const value = await fn();
      if (okMessage) toast(okMessage);
      await refresh();
      return { ok: true, value };
    } catch (e) {
      toast(e.message || "Something went wrong", "error");
      await refresh();
      return { ok: false, error: e.message };
    } finally {
      setBusy(false);
    }
  }, [refresh, toast]);

  const actions = useMemo(() => ({
    addStop: (stop, index, prevMode) => act(() => backend.addStop(tripId, stop, index, prevMode), "Stop added"),
    updateStop: (stopId, patch, msg = "Stop saved") => act(() => backend.updateStop(tripId, stopId, patch), msg),
    removeStop: (stopId) => act(() => backend.removeStop(tripId, stopId), "Stop removed"),
    reorderStops: (ids) => act(() => backend.reorderStops(tripId, ids)),
    saveExpense: (e) => act(() => backend.saveExpense(tripId, e), e.id ? "Expense updated" : "Expense added"),
    deleteExpense: (id) => act(() => backend.deleteExpense(tripId, id), "Expense deleted"),
    addGuest: (name, joinedAt) => act(() => backend.addGuest(tripId, name, joinedAt), "Member added"),
    updateMember: (id, patch, msg = "Member updated") => act(() => backend.updateMember(tripId, id, patch), msg),
    leaveTrip: (when) => act(() => backend.leaveTrip(tripId, when), "You left the trip"),
    updateTrip: (patch, msg = "Trip updated") => act(() => backend.updateTrip(tripId, patch), msg)
  }), [act, backend, tripId]);

  const value = useMemo(() => {
    const members = trip?.members || [];
    const me = trip?.me || null;
    return {
      trip, loading, error, live, busy, refresh, ...actions,
      me, members,
      isAdmin: me?.role === "admin",
      isClosed: trip?.status === "closed",
      nameOf: (id) => members.find((m) => m.id === id)?.name || "Unknown",
      expenseDraft,
      openExpense: (draft = {}) => setExpenseDraft(draft),
      closeExpense: () => setExpenseDraft(null)
    };
  }, [trip, loading, error, live, busy, refresh, actions, expenseDraft]);

  return <TripContext.Provider value={value}>{children}</TripContext.Provider>;
}
