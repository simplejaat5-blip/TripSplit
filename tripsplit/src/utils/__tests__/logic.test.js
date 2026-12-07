import test from "node:test";
import assert from "node:assert/strict";
import { toMinorUnits, fromMinorUnits, formatMoney } from "../money.js";
import { splitEqually, splitExactly, buildShares } from "../splitExpense.js";
import { isMemberEligible, eligibleMemberIds } from "../tripRules.js";
import { calculateNetBalances, simplifyDebts, rawPairwiseTransfers, memberTotals } from "../settlement.js";
import { categoryBreakdown, dailyTrend, totalSpend } from "../analytics.js";
import { expensesToCsv } from "../csv.js";

const sum = (a) => a.reduce((n, x) => n + x.amountMinor, 0);

test("money parsing is exact", () => {
  assert.equal(toMinorUnits("19.99"), 1999);
  assert.equal(toMinorUnits("1,234.5"), 123450);
  assert.equal(toMinorUnits(0.1 + 0.2 > 0 ? "0.30" : "0"), 30);
  assert.equal(toMinorUnits("7"), 700);
  assert.throws(() => toMinorUnits("1.234"));
  assert.throws(() => toMinorUnits("-5"));
  assert.throws(() => toMinorUnits("abc"));
  assert.equal(fromMinorUnits(123450), "1234.50");
  assert.match(formatMoney(900000, "INR"), /9,000/);
});

test("Rs100 / 3 => 33.34, 33.33, 33.33 and totals match", () => {
  const s = splitEqually(10000, ["c", "a", "b"]);
  assert.deepEqual(s.map((x) => x.amountMinor), [3334, 3333, 3333]);
  assert.equal(s[0].memberId, "a");
  assert.equal(sum(s), 10000);
});

test("equal split ALWAYS sums to total (fuzz)", () => {
  for (let i = 0; i < 2000; i++) {
    const total = Math.floor(Math.random() * 1e7);
    const n = 1 + Math.floor(Math.random() * 13);
    const s = splitEqually(total, Array.from({ length: n }, (_, k) => `m${k}`));
    assert.equal(sum(s), total);
    const amts = s.map((x) => x.amountMinor);
    assert.ok(Math.max(...amts) - Math.min(...amts) <= 1);
  }
});

test("exact split validates totals, duplicates and integers", () => {
  assert.equal(sum(splitExactly(1000, [{ memberId: "a", amountMinor: 400 }, { memberId: "b", amountMinor: 600 }])), 1000);
  assert.throws(() => splitExactly(1000, [{ memberId: "a", amountMinor: 400 }, { memberId: "b", amountMinor: 500 }]));
  assert.throws(() => splitExactly(1000, [{ memberId: "a", amountMinor: 500 }, { memberId: "a", amountMinor: 500 }]));
  assert.throws(() => splitExactly(1000, [{ memberId: "a", amountMinor: 10.5 }]));
  assert.equal(sum(buildShares({ splitType: "exact", totalMinor: 900, participantIds: ["a", "b"], exactById: { a: 100, b: 800 } })), 900);
});

const D = (d) => `2026-03-${String(d).padStart(2, "0")}T12:00:00.000Z`;
const members = [
  { id: "aman", name: "Aman", joinedAt: D(1), status: "active" },
  { id: "riya", name: "Riya", joinedAt: D(1), status: "active" },
  { id: "karan", name: "Karan", joinedAt: D(1), status: "active", leftAt: D(5) },
  { id: "neha", name: "Neha", joinedAt: D(4), status: "active" }
];

test("late joiner is not charged for earlier expenses; early leaver not for later", () => {
  assert.deepEqual(eligibleMemberIds(members, D(2)).sort(), ["aman", "karan", "riya"]);
  assert.deepEqual(eligibleMemberIds(members, D(4)).sort(), ["aman", "karan", "neha", "riya"]);
  assert.deepEqual(eligibleMemberIds(members, D(6)).sort(), ["aman", "neha", "riya"]);
});
test("admin can explicitly include a late joiner; removed never eligible", () => {
  assert.equal(isMemberEligible(members[3], D(2), ["neha"]), true);
  assert.equal(isMemberEligible({ ...members[0], status: "removed" }, D(2)), false);
});

// Sample scenario from the problem statement
const scenario = () => {
  const exps = [
    { id: "e1", amountMinor: 900000, paidBy: "aman", shares: splitEqually(900000, ["aman", "riya", "karan"]).map((s) => ({ memberId: s.memberId, amountMinor: s.amountMinor })) },
    { id: "e2", amountMinor: 240000, paidBy: "riya", shares: splitEqually(240000, ["aman", "riya", "karan"]) },
    { id: "e3", amountMinor: 120000, paidBy: "karan", shares: splitEqually(120000, ["aman", "riya", "karan", "neha"]) }
  ];
  return exps;
};
test("sample scenario balances: Neha owes only her scooter share; balances sum to zero", () => {
  const b = calculateNetBalances(members, scenario());
  const by = Object.fromEntries(b.map((x) => [x.memberId, x.balanceMinor]));
  assert.equal(by.neha, -30000);
  assert.equal(by.aman, 900000 - 300000 - 80000 - 30000);
  assert.equal(by.riya, 240000 - 300000 - 80000 - 30000);
  assert.equal(by.karan, 120000 - 300000 - 80000 - 30000);
  assert.equal(Object.values(by).reduce((n, v) => n + v, 0), 0);
});
test("payer who is in the split does not owe themselves", () => {
  const b = calculateNetBalances(members.slice(0, 2), [{ amountMinor: 1000, paidBy: "aman", shares: [{ memberId: "aman", amountMinor: 500 }, { memberId: "riya", amountMinor: 500 }] }]);
  assert.equal(b[0].balanceMinor, 500);
  assert.equal(b[1].balanceMinor, -500);
});
test("split among only some people leaves others untouched", () => {
  const b = calculateNetBalances(members, [{ amountMinor: 1000, paidBy: "aman", shares: [{ memberId: "aman", amountMinor: 500 }, { memberId: "riya", amountMinor: 500 }] }]);
  assert.equal(b.find((x) => x.memberId === "karan").balanceMinor, 0);
  assert.equal(b.find((x) => x.memberId === "neha").balanceMinor, 0);
});

const applyTransfers = (balances, transfers) => {
  const m = new Map(balances.map((b) => [b.memberId, b.balanceMinor]));
  for (const t of transfers) { m.set(t.from, m.get(t.from) + t.amountMinor); m.set(t.to, m.get(t.to) - t.amountMinor); }
  return [...m.values()];
};

test("circular debt A->B->C->A vanishes", () => {
  const ex = [
    { amountMinor: 1000, paidBy: "a", shares: [{ memberId: "b", amountMinor: 1000 }] },
    { amountMinor: 1000, paidBy: "b", shares: [{ memberId: "c", amountMinor: 1000 }] },
    { amountMinor: 1000, paidBy: "c", shares: [{ memberId: "a", amountMinor: 1000 }] }
  ];
  const ms = ["a", "b", "c"].map((id) => ({ id, name: id }));
  assert.equal(rawPairwiseTransfers(ex), 3);
  assert.deepEqual(simplifyDebts(calculateNetBalances(ms, ex)), []);
});

test("settlement zeroes everyone and is never worse than n-1", () => {
  for (let t = 0; t < 300; t++) {
    const n = 2 + Math.floor(Math.random() * 9);
    const bal = Array.from({ length: n }, (_, i) => ({ memberId: `m${String(i).padStart(2, "0")}`, name: `M${i}`, balanceMinor: Math.floor(Math.random() * 20000) - 10000 }));
    const drift = bal.reduce((x, b) => x + b.balanceMinor, 0);
    bal[0].balanceMinor -= drift;
    const tr = simplifyDebts(bal);
    assert.ok(applyTransfers(bal, tr).every((v) => v === 0));
    assert.ok(tr.length <= n - 1);
    assert.ok(tr.every((x) => x.amountMinor > 0 && x.from !== x.to));
  }
});

test("settlement is optimal: independent pairs settle separately", () => {
  // two zero-sum pairs + one trio => greedy-by-size could do 4; optimal is 1+1+2 = 4? pairs: 2 groups(1 each) + trio(2) = 4 ; 7 people - 3 groups
  const bal = [
    ["a", 500], ["b", -500],
    ["c", 300], ["d", -300],
    ["e", 700], ["f", -400], ["g", -300]
  ].map(([memberId, balanceMinor]) => ({ memberId, name: memberId, balanceMinor }));
  const tr = simplifyDebts(bal);
  assert.equal(tr.length, 4);
  assert.ok(applyTransfers(bal, tr).every((v) => v === 0));
  // naive biggest-first greedy would mix groups; ours must find the 3-group partition
  const bal2 = [["a", 10], ["b", 20], ["c", -15], ["d", -15]].map(([memberId, balanceMinor]) => ({ memberId, name: memberId, balanceMinor }));
  assert.equal(simplifyDebts(bal2).length, 3);
});

test("analytics: category, daily trend and totals", () => {
  const trip = { startDate: "2026-03-01", endDate: "2026-03-03" };
  const ex = [
    { amountMinor: 1000, category: "food", date: new Date(2026, 2, 1, 13).toISOString() },
    { amountMinor: 500, category: "food", date: new Date(2026, 2, 3, 13).toISOString() },
    { amountMinor: 2000, category: "stay", date: new Date(2026, 2, 3, 20).toISOString() }
  ];
  assert.equal(totalSpend(ex), 3500);
  assert.deepEqual(categoryBreakdown(ex).map((c) => [c.id, c.totalMinor]), [["stay", 2000], ["food", 1500]]);
  const d = dailyTrend(trip, ex);
  assert.deepEqual(d.map((r) => r.totalMinor), [1000, 0, 2500]);
  assert.equal(d[2].cumulativeMinor, 3500);
});

test("memberTotals + csv escaping", () => {
  const ex = scenario();
  const t = memberTotals(members, ex);
  assert.equal(t.find((x) => x.memberId === "aman").paidMinor, 900000);
  const csv = expensesToCsv({ members, expenses: [{ title: '=HYPERLINK("x")', category: "food", amountMinor: 100, paidBy: "aman", date: D(2), splitType: "equal", isFixed: false, shares: [{ memberId: "aman", amountMinor: 100 }] }] });
  assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`));
});
