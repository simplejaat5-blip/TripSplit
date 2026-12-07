import { checkExpense } from "../utils/tripRules";

/**
 * Local demo adapter: same API as supabaseBackend, but data lives in localStorage.
 * - Data is shared between tabs (BroadcastChannel + storage events), so two tabs act like two devices.
 * - "Who am I" is per TAB (sessionStorage) so you can open two tabs and act as different people.
 * Used automatically when no Supabase env vars are present.
 */
const DB_KEY = "tripsplit.local.v1";
const USER_KEY = "tripsplit.localUser";
const NAME_KEY = "tripsplit.name";
const bc = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("tripsplit-local") : null;

const uid = () =>
  (globalThis.crypto?.randomUUID?.() ?? `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
const code = () => Array.from({ length: 8 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");
const nowIso = () => new Date().toISOString();

const load = () => {
  try { return JSON.parse(localStorage.getItem(DB_KEY)) || { trips: {} }; } catch { return { trips: {} }; }
};
const save = (db, tripId) => {
  localStorage.setItem(DB_KEY, JSON.stringify(db));
  bc?.postMessage({ tripId });
};
const currentUser = () => {
  let u = null;
  try { u = JSON.parse(sessionStorage.getItem(USER_KEY)); } catch { /* ignore */ }
  if (!u) { u = { id: uid() }; sessionStorage.setItem(USER_KEY, JSON.stringify(u)); }
  return u;
};
const clone = (x) => JSON.parse(JSON.stringify(x));
const meOf = (trip) => trip.members.find((m) => m.userId === currentUser().id && m.status !== "removed") || null;

/** Run a mutation against the latest DB snapshot atomically (synchronous read-modify-write). */
function mutate(tripId, fn) {
  const db = load();
  const trip = db.trips[tripId];
  if (!trip) throw new Error("Trip not found.");
  const me = meOf(trip);
  if (!me) throw new Error("You are not a member of this trip.");
  const result = fn(trip, me);
  trip.updatedAt = nowIso();
  save(db, tripId);
  return result;
}
const assertOpen = (trip) => { if (trip.status === "closed") throw new Error("This trip is closed."); };
const assertAdmin = (me) => { if (me.role !== "admin") throw new Error("Only a trip admin can do that."); };
const activeAdmins = (trip, exceptId) =>
  trip.members.filter((m) => m.id !== exceptId && m.role === "admin" && m.status === "active" && !m.leftAt);

export const localBackend = {
  kind: "local",

  async init() {
    return { userId: currentUser().id, name: localStorage.getItem(NAME_KEY) || "" };
  },
  setName(name) { localStorage.setItem(NAME_KEY, name.trim()); },

  /** Demo helper: act as another member of a trip (claims that member for this tab). */
  identities(tripId) {
    const t = load().trips[tripId];
    return t ? t.members.filter((m) => m.status !== "removed").map((m) => ({ memberId: m.id, name: m.name, role: m.role })) : [];
  },
  actAs(tripId, memberId) {
    const db = load();
    const m = db.trips[tripId]?.members.find((x) => x.id === memberId);
    if (!m) return;
    m.userId = m.userId || uid();
    save(db, tripId);
    sessionStorage.setItem(USER_KEY, JSON.stringify({ id: m.userId }));
  },

  async listTrips() {
    const db = load();
    const me = currentUser().id;
    return Object.values(db.trips)
      .map((t) => ({ t, m: t.members.find((x) => x.userId === me && x.status !== "removed") }))
      .filter((x) => x.m)
      .map(({ t, m }) => ({
        id: t.id, name: t.name, origin: t.origin, destination: t.destination, startDate: t.startDate,
        endDate: t.endDate, currency: t.currency, status: t.status, inviteCode: t.inviteCode, myRole: m.role
      }))
      .sort((a, b) => (a.startDate < b.startDate ? 1 : -1));
  },

  async getTrip(id) {
    const t = load().trips[id];
    if (!t) throw new Error("Trip not found, or you are not a member of it.");
    const trip = clone(t);
    trip.me = meOf(trip);
    if (!trip.me) throw new Error("Trip not found, or you are not a member of it.");
    return trip;
  },

  async previewTrip(c) {
    const t = Object.values(load().trips).find((x) => x.inviteCode === c.trim().toUpperCase());
    if (!t) return null;
    return {
      id: t.id, name: t.name, origin: t.origin, destination: t.destination, startDate: t.startDate,
      endDate: t.endDate, status: t.status, memberCount: t.members.filter((m) => m.status === "active").length
    };
  },

  async createTrip(input, displayName) {
    if (!input.name?.trim() || !input.origin?.trim() || !input.destination?.trim()) throw new Error("Name, origin and destination are required.");
    if (input.endDate < input.startDate) throw new Error("End date is before the start date.");
    const db = load();
    const id = uid();
    const start = new Date(`${input.startDate}T00:00:00`);
    const joined = new Date(Math.min(Date.now(), start.getTime())).toISOString();
    db.trips[id] = {
      id, name: input.name.trim(), origin: input.origin.trim(), destination: input.destination.trim(),
      startDate: input.startDate, endDate: input.endDate, currency: input.currency || "INR", status: "active",
      inviteCode: code(),
      members: [{ id: uid(), userId: currentUser().id, name: displayName?.trim() || "Traveller", role: "admin", status: "active", joinedAt: joined, leftAt: null }],
      stops: [
        { id: uid(), name: input.origin.trim(), arrivalAt: null, departureAt: null, durationMinutes: null, notes: "", modeToNext: "car/cab" },
        { id: uid(), name: input.destination.trim(), arrivalAt: null, departureAt: null, durationMinutes: null, notes: "", modeToNext: "car/cab" }
      ],
      expenses: []
    };
    save(db, id);
    return id;
  },

  async joinTrip(c, displayName) {
    const db = load();
    const t = Object.values(db.trips).find((x) => x.inviteCode === c.trim().toUpperCase());
    if (!t) throw new Error("That join code does not exist.");
    const me = currentUser().id;
    if (t.members.some((m) => m.userId === me)) return t.id;
    if (t.status === "closed") throw new Error("This trip is closed.");
    t.members.push({ id: uid(), userId: me, name: displayName?.trim() || "Traveller", role: "member", status: "active", joinedAt: nowIso(), leftAt: null });
    save(db, t.id);
    return t.id;
  },

  async updateTrip(id, patch) {
    mutate(id, (t, me) => {
      assertAdmin(me);
      for (const k of ["name", "startDate", "endDate", "status"]) if (patch[k] !== undefined) t[k] = patch[k];
    });
  },

  async addGuest(tripId, name, joinedAt) {
    mutate(tripId, (t, me) => {
      assertAdmin(me);
      t.members.push({ id: uid(), userId: null, name: name.trim(), role: "member", status: "active", joinedAt: joinedAt || nowIso(), leftAt: null });
    });
  },
  async updateMember(tripId, memberId, patch) {
    mutate(tripId, (t, me) => {
      assertAdmin(me);
      const m = t.members.find((x) => x.id === memberId);
      if (!m) throw new Error("Member not found.");
      const next = { ...m, ...patch };
      if (m.role === "admin" && m.status === "active" && (next.role !== "admin" || next.status !== "active" || next.leftAt) && !activeAdmins(t, m.id).length) {
        throw new Error("A trip needs at least one active admin. Make someone else admin first.");
      }
      if (next.leftAt && next.joinedAt && new Date(next.leftAt) < new Date(next.joinedAt)) throw new Error("Left time is before the join time.");
      Object.assign(m, patch);
    });
  },
  async leaveTrip(tripId, when) {
    mutate(tripId, (t, me) => {
      if (me.role === "admin" && !activeAdmins(t, me.id).length) throw new Error("A trip needs at least one active admin. Make someone else admin first.");
      me.status = "inactive";
      me.leftAt = when && new Date(when) > new Date(me.joinedAt) ? when : nowIso();
    });
  },

  async addStop(tripId, stop, index, prevMode) {
    return mutate(tripId, (t) => {
      assertOpen(t);
      if (!stop.name?.trim()) throw new Error("Stop name is required.");
      const i = Math.max(0, Math.min(index ?? t.stops.length, t.stops.length));
      const s = {
        id: uid(), name: stop.name.trim(), arrivalAt: stop.arrivalAt || null, durationMinutes: stop.durationMinutes ?? null,
        departureAt: stop.arrivalAt && stop.durationMinutes != null ? new Date(new Date(stop.arrivalAt).getTime() + stop.durationMinutes * 60000).toISOString() : null,
        notes: stop.notes || "", modeToNext: stop.modeToNext || "car/cab"
      };
      t.stops.splice(i, 0, s);
      if (prevMode && i > 0) t.stops[i - 1].modeToNext = prevMode;
      return s.id;
    });
  },
  async updateStop(tripId, stopId, patch) {
    mutate(tripId, (t) => {
      assertOpen(t);
      const s = t.stops.find((x) => x.id === stopId);
      if (!s) throw new Error("That stop no longer exists.");
      Object.assign(s, patch);
    });
  },
  async removeStop(tripId, stopId) {
    mutate(tripId, (t) => {
      assertOpen(t);
      if (t.stops.length <= 2) throw new Error("A route needs at least an origin and a destination.");
      t.stops = t.stops.filter((s) => s.id !== stopId);
    });
  },
  async reorderStops(tripId, orderedIds) {
    mutate(tripId, (t) => {
      assertOpen(t);
      const same = orderedIds.length === t.stops.length && t.stops.every((s) => orderedIds.includes(s.id));
      if (!same) throw new Error("The route was changed by someone else. Refreshing...");
      t.stops = orderedIds.map((id) => t.stops.find((s) => s.id === id));
    });
  },

  async saveExpense(tripId, e) {
    return mutate(tripId, (t, me) => {
      const err = checkExpense({ members: t.members, me, expense: e, tripClosed: t.status === "closed" });
      if (err) throw new Error(err);
      const shares = e.shares.map((s) => {
        const m = t.members.find((x) => x.id === s.memberId);
        const when = new Date(e.date).getTime();
        const inWindow = when >= new Date(m.joinedAt).getTime() && (!m.leftAt || when <= new Date(m.leftAt).getTime());
        return { memberId: s.memberId, amountMinor: s.amountMinor, explicit: !inWindow };
      });
      const row = {
        id: e.id || uid(), title: e.title.trim(), amountMinor: e.amountMinor, category: e.category, date: e.date,
        paidBy: e.paidBy, splitType: e.splitType, isFixed: !!e.isFixed, createdBy: e.id ? undefined : currentUser().id, shares
      };
      const i = t.expenses.findIndex((x) => x.id === row.id);
      if (i >= 0) t.expenses[i] = { ...t.expenses[i], ...row, createdBy: t.expenses[i].createdBy };
      else t.expenses.push({ ...row, createdBy: currentUser().id });
      return row.id;
    });
  },
  async deleteExpense(tripId, expenseId) {
    mutate(tripId, (t, me) => {
      assertOpen(t);
      const e = t.expenses.find((x) => x.id === expenseId);
      if (!e) return;
      if (e.createdBy !== currentUser().id && me.role !== "admin") throw new Error("Only the person who added it, or an admin, can delete an expense.");
      t.expenses = t.expenses.filter((x) => x.id !== expenseId);
    });
  },

  subscribe(tripId, onChange, onStatus = () => {}) {
    const onMsg = (ev) => { if (!ev.data?.tripId || ev.data.tripId === tripId) onChange(); };
    const onStorage = (ev) => { if (ev.key === DB_KEY) onChange(); };
    bc?.addEventListener("message", onMsg);
    window.addEventListener("storage", onStorage);
    onStatus("live");
    return () => { bc?.removeEventListener("message", onMsg); window.removeEventListener("storage", onStorage); };
  }
};
