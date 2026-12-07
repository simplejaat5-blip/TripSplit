import { splitEqually, splitExactly } from "../utils/splitExpense";

/**
 * Builds the sample scenario from the problem statement through the normal backend API
 * (so it exercises the same validation as real use). Dates are relative to "today":
 * Day 1 = 4 days ago, Day 6 = tomorrow; Neha joins on Day 4.
 */
const pad = (n) => String(n).padStart(2, "0");
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export async function loadDemoTrip(backend, displayName = "Aman") {
  const base = new Date();
  base.setHours(0, 0, 0, 0);
  const day = (n, h = 12, m = 0) => {
    const d = new Date(base);
    d.setDate(d.getDate() + n - 1 - 4); // Day n
    d.setHours(h, m, 0, 0);
    return d.toISOString();
  };

  const tripId = await backend.createTrip(
    { name: "Rajasthan Road Trip", origin: "Delhi", destination: "Udaipur", startDate: keyOf(new Date(day(1))), endDate: keyOf(new Date(day(6))), currency: "INR" },
    displayName
  );
  await backend.addGuest(tripId, "Riya", day(1, 7));
  await backend.addGuest(tripId, "Karan", day(1, 7));
  await backend.addGuest(tripId, "Neha", day(4, 8)); // joins on Day 4

  // Route: Delhi -> Jaipur -> Ajmer -> Pushkar -> Udaipur (Ajmer is inserted mid-route later in the story)
  await backend.addStop(tripId, { name: "Pushkar", modeToNext: "bus", arrivalAt: day(4, 16), durationMinutes: 20 * 60, notes: "Brahma temple, lake and sunset" }, 1, "car/cab");
  await backend.addStop(tripId, { name: "Jaipur", modeToNext: "car/cab", arrivalAt: day(1, 15), durationMinutes: 48 * 60, notes: "Amber Fort, Hawa Mahal, old city bazaars" }, 1, "train");
  await backend.addStop(tripId, { name: "Ajmer", modeToNext: "car/cab", arrivalAt: day(3, 12), durationMinutes: 4 * 60, notes: "Ana Sagar lake, Adhai Din Ka Jhonpra" }, 2, "car/cab");

  const trip = await backend.getTrip(tripId);
  const byName = (n) => trip.members.find((m) => m.name === n).id;
  const [a, r, k, n] = ["Aman", "Riya", "Karan", "Neha"].map((x) => (x === "Aman" ? trip.members.find((m) => m.role === "admin").id : byName(x)));
  const delhi = trip.stops[0], udaipur = trip.stops[trip.stops.length - 1];
  await backend.updateStop(tripId, delhi.id, { arrivalAt: day(1, 6), durationMinutes: 120, departureAt: day(1, 8), notes: "Early train from New Delhi", modeToNext: "train" });
  await backend.updateStop(tripId, udaipur.id, { arrivalAt: day(5, 14), durationMinutes: 30 * 60, departureAt: day(6, 20), notes: "City Palace, Lake Pichola" });

  const eq = (ids, total) => ({ splitType: "equal", shares: splitEqually(total, ids) });
  const rows = [
    ["Train tickets Delhi to Jaipur", "transport", 450000, a, day(1, 8), true, eq([a, r, k], 450000)],
    ["Jaipur hotel (2 nights)", "stay", 900000, a, day(1, 18), true, eq([a, r, k], 900000)],
    ["Lunch and lassi", "food", 100000, k, day(2, 13, 15), false, eq([a, r, k], 100000)],
    ["Dinner at Chokhi Dhani", "food", 240000, r, day(2, 20, 30), false, eq([a, r, k], 240000)],
    ["Amber Fort tickets and guide", "activities", 180000, a, day(3, 10), false,
      { splitType: "exact", shares: splitExactly(180000, [{ memberId: a, amountMinor: 80000 }, { memberId: r, amountMinor: 50000 }, { memberId: k, amountMinor: 50000 }]) }],
    ["Cab Jaipur to Ajmer to Pushkar", "transport", 310000, r, day(3, 11, 30), false, eq([a, r, k], 310000)],
    ["Scooter rental", "transport", 120000, k, day(4, 10), false, eq([a, r, k, n], 120000)],
    ["Camel safari", "activities", 200000, n, day(4, 15), false, eq([a, r, k, n], 200000)],
    ["Rooftop dinner Pushkar", "food", 335000, a, day(4, 20, 45), false, eq([a, r, k, n], 335000)],
    ["Bus Pushkar to Udaipur", "transport", 160000, r, day(5, 9, 30), true, eq([a, r, k, n], 160000)],
    ["Udaipur hotel", "stay", 1200000, r, day(5, 14), true, eq([a, r, k, n], 1200000)]
  ];
  for (const [title, category, amountMinor, paidBy, date, isFixed, split] of rows) {
    await backend.saveExpense(tripId, { title, category, amountMinor, paidBy, date, isFixed, ...split });
  }
  return tripId;
}
