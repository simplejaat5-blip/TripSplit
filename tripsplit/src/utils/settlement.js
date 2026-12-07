/**
 * Balances and debt simplification. Pure, deterministic code (no LLM involved).
 * balance = paid - consumed. Positive: should receive. Negative: owes.
 */

export function calculateNetBalances(members, expenses) {
  const balances = new Map(members.map((m) => [m.id, 0]));
  for (const e of expenses) {
    balances.set(e.paidBy, (balances.get(e.paidBy) || 0) + e.amountMinor);
    for (const s of e.shares || []) {
      balances.set(s.memberId, (balances.get(s.memberId) || 0) - s.amountMinor);
    }
  }
  return members.map((m) => ({ memberId: m.id, name: m.name, balanceMinor: balances.get(m.id) || 0 }));
}

/** Paid / consumed / net for each member. */
export function memberTotals(members, expenses) {
  const paid = new Map();
  const consumed = new Map();
  for (const e of expenses) {
    paid.set(e.paidBy, (paid.get(e.paidBy) || 0) + e.amountMinor);
    for (const s of e.shares || []) consumed.set(s.memberId, (consumed.get(s.memberId) || 0) + s.amountMinor);
  }
  return members.map((m) => {
    const paidMinor = paid.get(m.id) || 0;
    const consumedMinor = consumed.get(m.id) || 0;
    return { memberId: m.id, name: m.name, paidMinor, consumedMinor, balanceMinor: paidMinor - consumedMinor };
  });
}

const MAX_EXACT = 18; // 2^18 subsets is instant; above this we fall back to greedy

function greedy(items) {
  const creditors = items.filter((x) => x.balanceMinor > 0).map((x) => ({ ...x }));
  const debtors = items.filter((x) => x.balanceMinor < 0).map((x) => ({ ...x, balanceMinor: -x.balanceMinor }));
  const order = (a, b) => b.balanceMinor - a.balanceMinor || a.memberId.localeCompare(b.memberId);
  creditors.sort(order);
  debtors.sort(order);
  const out = [];
  let i = 0, j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amountMinor = Math.min(debtors[i].balanceMinor, creditors[j].balanceMinor);
    if (amountMinor > 0) {
      out.push({
        from: debtors[i].memberId, fromName: debtors[i].name,
        to: creditors[j].memberId, toName: creditors[j].name, amountMinor
      });
    }
    debtors[i].balanceMinor -= amountMinor;
    creditors[j].balanceMinor -= amountMinor;
    if (debtors[i].balanceMinor === 0) i++;
    if (creditors[j].balanceMinor === 0) j++;
  }
  return out;
}

/**
 * Split the non-zero balances into the MAXIMUM number of independent groups
 * whose balances sum to zero (subset-sum DP over bitmasks). A group of k people
 * needs exactly k-1 payments, so maximising the number of groups minimises the
 * total number of payments: transfers = people - groups.
 */
function zeroSumGroups(items) {
  const n = items.length;
  const size = 1 << n;
  const sums = new Float64Array(size); // exact for integers up to 2^53
  for (let m = 1; m < size; m++) {
    const low = m & -m;
    sums[m] = sums[m ^ low] + items[31 - Math.clz32(low)].balanceMinor;
  }
  const dp = new Int16Array(size);
  const pick = new Int8Array(size);
  for (let m = 1; m < size; m++) {
    let best = -1, bi = 0;
    for (let i = 0; i < n; i++) {
      if (m & (1 << i)) {
        const v = dp[m ^ (1 << i)];
        if (v > best) { best = v; bi = i; }
      }
    }
    dp[m] = best + (sums[m] === 0 ? 1 : 0);
    pick[m] = bi;
  }
  // Rebuild: the removal order reversed is an insertion order; cut where the running sum is 0.
  const removal = [];
  let mask = size - 1;
  while (mask) { removal.push(pick[mask]); mask ^= 1 << pick[mask]; }
  const insertion = removal.reverse();
  const groups = [];
  let cur = [], running = 0;
  for (const idx of insertion) {
    cur.push(items[idx]);
    running += items[idx].balanceMinor;
    if (running === 0) { groups.push(cur); cur = []; }
  }
  if (cur.length) groups.push(cur);
  return groups;
}

/**
 * Minimal-transaction settlement from net balances.
 * Circular debts (A->B->C->A) vanish automatically because only NET balances matter.
 */
export function simplifyDebts(balances) {
  const items = balances
    .filter((b) => b.balanceMinor !== 0)
    .map((b) => ({ ...b }))
    .sort((a, b) => a.memberId.localeCompare(b.memberId));
  if (!items.length) return [];
  const groups = items.length <= MAX_EXACT ? zeroSumGroups(items) : [items];
  return groups.flatMap(greedy);
}

/**
 * What the group would have to do WITHOUT simplification: every person pays
 * every person they directly owe (pairwise-netted). Used to show "N -> M payments".
 */
export function rawPairwiseTransfers(expenses) {
  const owed = new Map(); // "debtor|creditor" -> minor
  for (const e of expenses) {
    for (const s of e.shares || []) {
      if (s.memberId === e.paidBy || s.amountMinor === 0) continue;
      const k = `${s.memberId}|${e.paidBy}`;
      owed.set(k, (owed.get(k) || 0) + s.amountMinor);
    }
  }
  let count = 0;
  for (const [k, v] of owed) {
    const [a, b] = k.split("|");
    const back = owed.get(`${b}|${a}`) || 0;
    if (v > back) count++;
  }
  return count;
}
