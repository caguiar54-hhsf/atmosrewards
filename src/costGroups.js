// What a trip cost, kept apart by kind and by who paid. Flights are on the trip itself; the rest
// comes from the hotels, cars and other plans added to it.
export const COST_GROUPS = [
  { id: "flights", name: "Flights" },
  { id: "transport", name: "Ground transportation" },
  { id: "lodging", name: "Lodging" },
  { id: "other", name: "Events and other" },
];
const GROUP_OF = { hotel: "lodging", car: "transport", ride: "transport" };

const tripPaid = (trip) => (trip.paidWork && trip.paidPersonal ? "both" : trip.paidWork ? "work" : trip.paidPersonal ? "personal" : "");

// Every cost on a trip: { group, name, amount, paid }. `flights` replaces the cash paid, for when
// points should be counted too.
export function costItems(trip, flights = trip.costCash || 0) {
  const paid = tripPaid(trip);
  return [
    { group: "flights", name: "Flights", amount: flights, paid },
    ...(trip.plans || []).map((p) => ({ group: GROUP_OF[p.type] || "other", name: p.name, amount: p.cost || 0, paid: p.paid || paid })),
  ].filter((c) => c.amount > 0);
}
export const sumCosts = (items) => Math.round(items.reduce((s, c) => s + c.amount, 0) * 100) / 100;
export const byGroup = (items) =>
  COST_GROUPS.map((g) => {
    const mine = items.filter((c) => c.group === g.id);
    return { ...g, items: mine, amount: sumCosts(mine) };
  }).filter((g) => g.amount > 0);

// Split by who paid. Something marked both is shared evenly.
export function byPayer(items) {
  const out = { work: 0, personal: 0, unmarked: 0 };
  items.forEach(({ amount, paid }) => {
    if (paid === "both") {
      out.work += amount / 2;
      out.personal += amount / 2;
    } else out[paid || "unmarked"] += amount;
  });
  return [
    ["Work", out.work],
    ["Personal", out.personal],
    ["Not marked", out.unmarked],
  ].filter(([, v]) => v > 0);
}
