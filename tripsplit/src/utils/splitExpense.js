/**
 * Deterministic splitting in integer minor units. The returned shares ALWAYS
 * add up to the total exactly.
 */

/** Equal split. Leftover minor units go one-by-one to members in stable id order. */
export function splitEqually(totalMinor, memberIds) {
  const ids = [...new Set(memberIds)].sort();
  if (!Number.isInteger(totalMinor) || totalMinor < 0) throw new Error("Invalid total.");
  if (!ids.length) throw new Error("Choose at least one participant.");
  const base = Math.floor(totalMinor / ids.length);
  let remainder = totalMinor - base * ids.length;
  return ids.map((memberId) => ({
    memberId,
    amountMinor: base + (remainder-- > 0 ? 1 : 0)
  }));
}

/** Exact split. Validates integer shares, uniqueness and exact total. */
export function splitExactly(totalMinor, shares) {
  if (!Array.isArray(shares) || !shares.length) throw new Error("Add at least one share.");
  const normalized = shares.map((s) => ({ memberId: s.memberId, amountMinor: Number(s.amountMinor) }));
  if (normalized.some((s) => !s.memberId || !Number.isInteger(s.amountMinor) || s.amountMinor < 0)) {
    throw new Error("Exact shares must be non-negative whole minor units.");
  }
  if (new Set(normalized.map((s) => s.memberId)).size !== normalized.length) {
    throw new Error("A member can only appear once in the split.");
  }
  const sum = normalized.reduce((n, s) => n + s.amountMinor, 0);
  if (sum !== totalMinor) throw new Error(`Shares total ${sum}; expected ${totalMinor}.`);
  return normalized.sort((a, b) => a.memberId.localeCompare(b.memberId));
}

/** Single entry point used by the expense form. */
export function buildShares({ splitType, totalMinor, participantIds, exactById }) {
  if (splitType === "exact") {
    return splitExactly(
      totalMinor,
      participantIds.map((id) => ({ memberId: id, amountMinor: exactById?.[id] ?? 0 }))
    );
  }
  return splitEqually(totalMinor, participantIds);
}
