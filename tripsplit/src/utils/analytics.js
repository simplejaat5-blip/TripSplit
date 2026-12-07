import { memberTotals } from "./settlement.js";
import { addDays, dayKey, daysBetween, formatDay } from "./dates.js";

export const CATEGORIES = [
  { id: "stay", label: "Stay", emoji: "🏨", color: "#6d5bd0" },
  { id: "food", label: "Food", emoji: "🍽️", color: "#ff8b35" },
  { id: "transport", label: "Transport", emoji: "🚕", color: "#18a999" },
  { id: "activities", label: "Activities", emoji: "🎟️", color: "#e5547d" },
  { id: "shopping", label: "Shopping", emoji: "🛍️", color: "#3b82f6" },
  { id: "other", label: "Other", emoji: "📦", color: "#8b8aa0" }
];
export const categoryMeta = (id) => CATEGORIES.find((c) => c.id === id) || CATEGORIES[5];

export function totalSpend(expenses) {
  return expenses.reduce((n, e) => n + e.amountMinor, 0);
}

export function categoryBreakdown(expenses) {
  const sums = new Map();
  for (const e of expenses) sums.set(e.category, (sums.get(e.category) || 0) + e.amountMinor);
  return CATEGORIES.map((c) => ({ ...c, totalMinor: sums.get(c.id) || 0 })).filter((c) => c.totalMinor > 0);
}

/** One row per calendar day from trip start to the later of trip end / last expense. */
export function dailyTrend(trip, expenses) {
  const keys = expenses.map((e) => dayKey(e.date)).sort();
  const first = keys.length && keys[0] < trip.startDate ? keys[0] : trip.startDate;
  let last = keys.length && keys[keys.length - 1] > trip.endDate ? keys[keys.length - 1] : trip.endDate;
  if (daysBetween(first, last) > 120) last = addDays(first, 120);
  const sums = new Map();
  for (const e of expenses) sums.set(dayKey(e.date), (sums.get(dayKey(e.date)) || 0) + e.amountMinor);
  const rows = [];
  let cumulative = 0;
  for (let k = first, i = 0; k <= last && i < 400; k = addDays(k, 1), i++) {
    const totalMinor = sums.get(k) || 0;
    cumulative += totalMinor;
    rows.push({
      key: k,
      label: formatDay(k),
      dayNo: daysBetween(trip.startDate, k) + 1,
      totalMinor,
      cumulativeMinor: cumulative
    });
  }
  return rows;
}

/** Paid vs consumed per person (end-of-trip report). */
export function paidVsConsumed(members, expenses) {
  return memberTotals(members, expenses);
}
