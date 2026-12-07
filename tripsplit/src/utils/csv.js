import { fromMinorUnits } from "./money.js";
import { formatDateTime } from "./dates.js";

const esc = (v) => {
  const s = String(v ?? "");
  // Guard against spreadsheet formula injection as well as quoting.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function expensesToCsv(trip) {
  const name = (id) => trip.members.find((m) => m.id === id)?.name || "Unknown";
  const head = ["Date", "Title", "Category", "Amount", "Paid by", "Split", "Pre-booked", ...trip.members.map((m) => `${m.name} share`)];
  const rows = trip.expenses
    .slice()
    .sort((a, b) => new Date(a.date) - new Date(b.date))
    .map((e) => [
      formatDateTime(e.date), e.title, e.category, fromMinorUnits(e.amountMinor), name(e.paidBy),
      e.splitType, e.isFixed ? "yes" : "no",
      ...trip.members.map((m) => {
        const s = e.shares.find((x) => x.memberId === m.id);
        return s ? fromMinorUnits(s.amountMinor) : "";
      })
    ]);
  return [head, ...rows].map((r) => r.map(esc).join(",")).join("\n");
}
