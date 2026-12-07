/**
 * Late-joiner / early-leaver rules.
 * A member is charged for an expense by default only if the expense timestamp
 * falls within [joinedAt, leftAt]. Admins (or "pre-booked" fixed costs) can
 * explicitly include members outside that window.
 */
const ts = (v, fallback) => (v ? new Date(v).getTime() : fallback);

export function isMemberEligible(member, expenseDate, explicitlyIncluded = []) {
  if (!member || member.status === "removed") return false;
  if (explicitlyIncluded.includes(member.id)) return true;
  const when = ts(expenseDate, NaN);
  if (Number.isNaN(when)) return false;
  return when >= ts(member.joinedAt, -Infinity) && when <= ts(member.leftAt, Infinity);
}

export function eligibleMemberIds(members, expenseDate, explicitlyIncluded = []) {
  return members.filter((m) => isMemberEligible(m, expenseDate, explicitlyIncluded)).map((m) => m.id);
}

/** Why someone is not eligible: "joined-later" | "left-earlier" | null */
export function ineligibleReason(member, expenseDate) {
  const when = ts(expenseDate, NaN);
  if (Number.isNaN(when)) return null;
  if (when < ts(member.joinedAt, -Infinity)) return "joined-later";
  if (when > ts(member.leftAt, Infinity)) return "left-earlier";
  return null;
}

/**
 * Client + local-backend validation (the SQL function save_expense mirrors this).
 * Returns an error message or null.
 */
export function checkExpense({ members, me, expense, tripClosed }) {
  if (tripClosed) return "This trip is closed, so expenses are locked.";
  if (!String(expense.title || "").trim()) return "Give the expense a title.";
  if (!Number.isInteger(expense.amountMinor) || expense.amountMinor <= 0) return "Enter an amount greater than zero.";
  const byId = new Map(members.map((m) => [m.id, m]));
  if (!byId.has(expense.paidBy)) return "Choose who paid.";
  if (!expense.shares?.length) return "Choose at least one person to split with.";
  const seen = new Set();
  let sum = 0;
  for (const s of expense.shares) {
    if (seen.has(s.memberId)) return "A person appears twice in the split.";
    seen.add(s.memberId);
    sum += s.amountMinor;
    const m = byId.get(s.memberId);
    if (!m) return "The split includes someone who is not on this trip.";
    if (!isMemberEligible(m, expense.date) && !(expense.isFixed || me?.role === "admin")) {
      return `${m.name} wasn't on the trip at that time. Only an admin can include them.`;
    }
  }
  if (sum !== expense.amountMinor) return "The shares do not add up to the total.";
  return null;
}
