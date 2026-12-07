import { supabase } from "../lib/supabase";

/** Supabase adapter. All shapes returned are the app's camelCase models (see localBackend for the same API). */
let userId = null;
const NAME_KEY = "tripsplit.name";

const fail = (error, fallback = "Something went wrong") => {
  const msg = error?.message || fallback;
  if (/Failed to fetch|NetworkError|network/i.test(msg)) throw new Error("Network problem. Check your connection and try again.");
  throw new Error(msg);
};
const unwrap = ({ data, error }) => (error ? fail(error) : data);

const mapMember = (m) => ({
  id: m.id, userId: m.user_id, name: m.display_name, role: m.role, status: m.status,
  joinedAt: m.joined_at, leftAt: m.left_at
});
const mapStop = (s) => ({
  id: s.id, name: s.name, arrivalAt: s.arrival_at, departureAt: s.departure_at,
  durationMinutes: s.duration_minutes, notes: s.notes || "", modeToNext: s.mode_to_next
});
const mapExpense = (e) => ({
  id: e.id, title: e.title, amountMinor: Number(e.amount_minor), category: e.category, date: e.expense_at,
  paidBy: e.paid_by_member_id, splitType: e.split_type, isFixed: e.is_fixed, createdBy: e.created_by,
  shares: (e.expense_shares || []).map((s) => ({
    memberId: s.member_id, amountMinor: Number(s.amount_minor), explicit: s.explicitly_included
  }))
});
const mapTripRow = (t) => ({
  id: t.id, name: t.name, origin: t.origin, destination: t.destination,
  startDate: t.start_date, endDate: t.end_date, currency: t.base_currency.trim(),
  status: t.status, inviteCode: t.invite_code
});

async function ensureSession() {
  const { data } = await supabase.auth.getSession();
  if (data?.session?.user) return data.session.user;
  const res = await supabase.auth.signInAnonymously();
  if (res.error) {
    if (/anonymous/i.test(res.error.message)) {
      throw new Error("Anonymous sign-ins are disabled. In Supabase go to Authentication → Providers (or Sign In / Providers) and enable “Allow anonymous sign-ins”.");
    }
    fail(res.error);
  }
  return res.data.user;
}

const updateOne = async (table, id, patch) => {
  const rows = unwrap(await supabase.from(table).update(patch).eq("id", id).select("id"));
  if (!rows?.length) throw new Error("You are not allowed to change that (or it no longer exists).");
};

export const supabaseBackend = {
  kind: "supabase",

  async init() {
    const user = await ensureSession();
    userId = user.id;
    return { userId, name: localStorage.getItem(NAME_KEY) || "" };
  },
  setName(name) { localStorage.setItem(NAME_KEY, name.trim()); },

  async listTrips() {
    const rows = unwrap(
      await supabase.from("trip_members").select("role, status, trips(*)").eq("user_id", userId).neq("status", "removed")
    );
    return rows.filter((r) => r.trips).map((r) => ({ ...mapTripRow(r.trips), myRole: r.role }))
      .sort((a, b) => (a.startDate < b.startDate ? 1 : -1));
  },

  async getTrip(id) {
    const [t, m, s, e] = await Promise.all([
      supabase.from("trips").select("*").eq("id", id).maybeSingle(),
      supabase.from("trip_members").select("*").eq("trip_id", id).order("joined_at"),
      supabase.from("trip_stops").select("*").eq("trip_id", id).order("position"),
      supabase.from("expenses").select("*, expense_shares(*)").eq("trip_id", id).order("expense_at")
    ]);
    const trip = unwrap(t);
    if (!trip) throw new Error("Trip not found, or you are not a member of it.");
    const members = unwrap(m).map(mapMember);
    const me = members.find((x) => x.userId === userId && x.status !== "removed") || null;
    return { ...mapTripRow(trip), members, stops: unwrap(s).map(mapStop), expenses: unwrap(e).map(mapExpense), me };
  },

  async previewTrip(code) {
    return unwrap(await supabase.rpc("preview_trip", { p_code: code.trim() }));
  },

  async createTrip(input, displayName) {
    return unwrap(await supabase.rpc("create_trip", {
      p_name: input.name, p_origin: input.origin, p_destination: input.destination,
      p_start: input.startDate, p_end: input.endDate, p_currency: input.currency, p_display_name: displayName
    }));
  },
  async joinTrip(code, displayName) {
    return unwrap(await supabase.rpc("join_trip", { p_code: code.trim(), p_display_name: displayName }));
  },

  async updateTrip(id, patch) {
    const row = {};
    if (patch.name !== undefined) row.name = patch.name;
    if (patch.startDate !== undefined) row.start_date = patch.startDate;
    if (patch.endDate !== undefined) row.end_date = patch.endDate;
    if (patch.status !== undefined) row.status = patch.status;
    await updateOne("trips", id, row);
  },

  async addGuest(tripId, name, joinedAt) {
    unwrap(await supabase.from("trip_members").insert({
      trip_id: tripId, display_name: name.trim(), joined_at: joinedAt || new Date().toISOString()
    }));
  },
  async updateMember(tripId, memberId, patch) {
    const row = {};
    if (patch.name !== undefined) row.display_name = patch.name;
    if (patch.role !== undefined) row.role = patch.role;
    if (patch.status !== undefined) row.status = patch.status;
    if (patch.joinedAt !== undefined) row.joined_at = patch.joinedAt;
    if (patch.leftAt !== undefined) row.left_at = patch.leftAt;
    await updateOne("trip_members", memberId, row);
  },
  async leaveTrip(tripId, when) {
    unwrap(await supabase.rpc("leave_trip", { p_trip: tripId, p_when: when || new Date().toISOString() }));
  },

  async addStop(tripId, stop, index, prevMode) {
    return unwrap(await supabase.rpc("add_stop", {
      p_trip: tripId, p_index: index, p_name: stop.name, p_arrival: stop.arrivalAt || null,
      p_duration: stop.durationMinutes ?? null, p_notes: stop.notes || null,
      p_mode: stop.modeToNext || "car/cab", p_prev_mode: prevMode || null
    }));
  },
  async updateStop(tripId, stopId, patch) {
    const row = {};
    if (patch.name !== undefined) row.name = patch.name;
    if (patch.arrivalAt !== undefined) row.arrival_at = patch.arrivalAt;
    if (patch.departureAt !== undefined) row.departure_at = patch.departureAt;
    if (patch.durationMinutes !== undefined) row.duration_minutes = patch.durationMinutes;
    if (patch.notes !== undefined) row.notes = patch.notes;
    if (patch.modeToNext !== undefined) row.mode_to_next = patch.modeToNext;
    await updateOne("trip_stops", stopId, row);
  },
  async removeStop(tripId, stopId) { unwrap(await supabase.rpc("remove_stop", { p_stop: stopId })); },
  async reorderStops(tripId, orderedIds) { unwrap(await supabase.rpc("reorder_stops", { p_trip: tripId, p_ids: orderedIds })); },

  async saveExpense(tripId, e) {
    return unwrap(await supabase.rpc("save_expense", {
      p_trip: tripId, p_expense: e.id || null, p_title: e.title, p_amount: e.amountMinor, p_category: e.category,
      p_at: e.date, p_paid_by: e.paidBy, p_split: e.splitType, p_fixed: !!e.isFixed,
      p_shares: e.shares.map((s) => ({ member_id: s.memberId, amount_minor: s.amountMinor }))
    }));
  },
  async deleteExpense(tripId, expenseId) { unwrap(await supabase.rpc("delete_expense", { p_expense: expenseId })); },

  /** Realtime (Postgres changes) with a polling safety net. Returns an unsubscribe function. */
  subscribe(tripId, onChange, onStatus = () => {}) {
    let timer = null;
    const ping = () => { clearTimeout(timer); timer = setTimeout(onChange, 250); };
    const channel = supabase.channel(`trip-${tripId}-${Math.random().toString(36).slice(2, 8)}`);
    const watch = (table, filter) =>
      channel.on("postgres_changes", { event: "*", schema: "public", table, ...(filter ? { filter } : {}) }, ping);
    watch("trips", `id=eq.${tripId}`);
    watch("trip_members", `trip_id=eq.${tripId}`);
    watch("trip_stops", `trip_id=eq.${tripId}`);
    watch("expenses", `trip_id=eq.${tripId}`);
    watch("expense_shares");
    channel.subscribe((status) => onStatus(status === "SUBSCRIBED" ? "live" : status === "CLOSED" ? "offline" : "connecting"));
    const poll = setInterval(onChange, 20000);
    return () => { clearTimeout(timer); clearInterval(poll); supabase.removeChannel(channel); };
  }
};
