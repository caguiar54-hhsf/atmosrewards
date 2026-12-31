// The Atmos Rewards rules this app relies on, checked against Alaska's own pages on
// December 27, 2026. When Alaska changes something, this is the file to update.
//   Tiers and milestones: alaskaair.com/atmosrewards/content/benefits
//   2027 changes:         alaskaair.com/atmosrewards/content/benefits/2027-updates
//   Ways to earn:         alaskaair.com/content/earn-points/choose-how-you-earn
import { airportDistance } from "./geo";

const EARTH_MILES = 3959;
export const CHOICE_START = "2027-01-01";
export const CHOICE_URL = "https://www.alaskaair.com/atmosrewards/accrual-choice";
export const RULES_URL = "https://www.alaskaair.com/atmosrewards/content/benefits/2027-updates";

export const TIERS = [
  { name: "Silver", threshold: 20000, bonus: 0.25, oneworld: "Ruby" },
  { name: "Gold", threshold: 40000, bonus: 0.5, oneworld: "Sapphire" },
  { name: "Platinum", threshold: 80000, bonus: 1, oneworld: "Emerald" },
  { name: "Titanium", threshold: 135000, bonus: 1.5, oneworld: "Emerald" },
];

export const TIER_PERKS = {
  Silver: [
    "25% bonus points on every flight",
    "1 free checked bag for you and everyone on your booking",
    "First Class upgrades when available, with a companion",
    "Premium Class upgrades when available. From February 2027 they start 48 hours before departure, not at booking",
    "Priority check-in and security, boarding in Group B",
  ],
  Gold: [
    "50% bonus points on every flight",
    "2 free checked bags for you and everyone on your booking",
    "Free same-day flight changes",
    "Free premium drink on flights over 250 miles, with more to choose from starting February 2027",
    "oneworld business class lounges, with a guest, on international trips",
    "Boarding in Group A and priority bags",
  ],
  Platinum: [
    "100% bonus points on every flight",
    "3 free checked bags for you and everyone on your booking",
    "Premium Class at booking, free for children under 18 on your booking too",
    "oneworld first class lounges, with a guest, on international trips",
    "Fast track security with oneworld partners",
    "Free chocolate in any cabin, starting February 2027",
  ],
  Titanium: [
    "150% bonus points on every flight",
    "3 free checked bags for you and everyone on your booking",
    "Business class upgrades worldwide when available, with a companion",
    "Free meal on Alaska and Hawaiian",
    "First in line for upgrades, and boarding ahead of Group A",
  ],
};

const TOP_PERKS = [
  "15,000 bonus points",
  "25,000 points off Atmos Rewards Unlocked",
  "2 Alaska Lounge passes",
  "2 upgrade certificates",
  "10,000 status point head start next year",
  "$150 toward sustainable fuel",
];
const BIG_PERKS = [
  "50,000 bonus points",
  "75,000 points off Atmos Rewards Unlocked",
  "Alaska Lounge+ membership for a year",
  "4 upgrade certificates",
  "Give someone Gold status",
];
export const milestonesFor = (year) => {
  const from2027 = year >= 2027;
  const wifi = (perk) => (from2027 ? [] : [perk]);
  return [
    {
      at: 10000,
      pick: 1,
      perks: [
        from2027 ? "500 bonus points" : "750 bonus points",
        "Free pre-order food item",
        "Try Silver for a trip",
        ...wifi("1 Wi-Fi pass"),
        "Double points with non-air partners",
        "Avis or Budget car upgrade",
        "$10 toward sustainable fuel",
      ],
    },
    {
      at: 30000,
      pick: 1,
      perks: [
        from2027 ? "2,000 bonus points" : "2,500 bonus points",
        from2027 ? "$50 flight discount" : "$25 flight discount",
        ...wifi("4 Wi-Fi passes"),
        "Try Gold for a trip",
        "$100 off an Alaska Lounge membership",
        "$25 toward sustainable fuel",
      ],
    },
    {
      at: 55000,
      pick: 2,
      perks: [
        "5,000 bonus points",
        "10,000 points off Atmos Rewards Unlocked",
        "Give someone Silver for a trip",
        "1 Alaska Lounge pass",
        "2 upgrade certificates",
        "$50 toward sustainable fuel",
      ],
    },
    { at: 95000, pick: 2, perks: [...TOP_PERKS.slice(0, 4), "Give someone Gold for a trip", "Give someone Silver status", ...TOP_PERKS.slice(4)] },
    // Alaska swaps these two in 2027.
    from2027 ? { at: 125000, pick: 2, perks: TOP_PERKS } : { at: 125000, pick: 1, perks: [...BIG_PERKS, "Unlimited Wi-Fi for a year"] },
    from2027 ? { at: 150000, pick: 1, perks: BIG_PERKS } : { at: 150000, pick: 2, perks: TOP_PERKS },
    { at: 200000, pick: 2, perks: TOP_PERKS },
    { at: 250000, pick: 2, perks: TOP_PERKS },
  ];
};

// Status earned in a year lasts the rest of that year, all of the next, and through January 31
// of the one after.
export const statusEnds = (yearEarned) => `Jan\u00a031, ${yearEarned + 2}`;

export const METHODS = {
  distance: { name: "Distance", rule: "1 point for every mile", award: "1 status point for every mile" },
  price: { name: "Price paid", rule: "5 points for every $1, before taxes and fees", award: "1 status point for every 20 points you use" },
  segments: { name: "Segments", rule: "500 points for every flight", award: "500 status points for every flight" },
};
export const validMethod = (m) => (METHODS[m] ? m : "distance");

// ---------- route miles ----------
// The saved list of how far Alaska says each route is: { "HNL-ITO": { miles, from } }, the same
// both ways. `from` is "you" for a number typed into the list, "flown" or "booked" for one read
// off a logged flight. A typed number always wins, then the latest flown flight.
export const routeId = (a, b) => [a, b].sort().join("-");
export const mapMiles = (a, b) => Math.round(airportDistance(a, b) * EARTH_MILES);

// The miles a logged flight shows, or 0 when its points were something else (the old 500
// minimum, a fare bonus, another way of earning).
function loggedMiles(t) {
  const n = t.miles || (t.sign === "redeem" ? t.statusPoints : t.flightPoints) || 0;
  const map = mapMiles(t.origin, t.destination);
  if (!map) return n === 500 || t.sign === "redeem" ? 0 : n;
  return Math.abs(n - map) <= Math.max(6, map * 0.03) ? n : 0;
}

// Adds what the logged flights show to the saved list. Returns the same object when nothing is
// new. A route stays in the list even after its flights are deleted.
export function learnRoutes(saved, transactions) {
  const best = {};
  for (const t of transactions) {
    if (!t.origin || !t.destination || t.origin === t.destination || !t.date) continue;
    const miles = loggedMiles(t);
    if (!miles) continue;
    const id = routeId(t.origin, t.destination);
    const rank = `${t.planned ? 0 : 1}${t.date}`;
    if (!best[id] || rank > best[id].rank) best[id] = { rank, miles, from: t.planned ? "booked" : "flown" };
  }
  let next = saved;
  for (const [id, { miles, from }] of Object.entries(best)) {
    const had = saved[id];
    if (had && (had.from === "you" || (had.miles === miles && had.from === from))) continue;
    if (next === saved) next = { ...saved };
    next[id] = { miles, from };
  }
  return next;
}

export const routeMiles = (origin, destination, routes) =>
  routes[routeId(origin, destination)]?.miles || mapMiles(origin, destination);

// Base points for one flight on or after January 1, 2027. Status points are the same number,
// and an award flight earns only those.
export function basePoints(method, { miles, dollars = 0, award = false, pointsUsed = 0 }) {
  if (method === "segments") return 500;
  if (method === "price") return Math.round(award ? pointsUsed / 20 : dollars * 5);
  return miles;
}

const datedFlights = (transactions) => transactions.filter((t) => t.origin && t.destination && t.date);

// What each flight is worth under a method, sharing a trip's cost evenly over its flights.
export function flightValue(method, t, transactions, trips, routes) {
  const legs = t.tripId ? datedFlights(transactions).filter((x) => x.tripId === t.tripId && x.sign === t.sign) : [t];
  const award = t.sign === "redeem";
  const trip = trips.find((x) => x.id === t.tripId);
  const used = award ? legs.reduce((s, x) => s + (x.redeemPoints || 0), 0) : 0;
  return basePoints(method, {
    miles: t.miles || routeMiles(t.origin, t.destination, routes),
    dollars: (trip?.costCash || 0) / legs.length,
    award,
    pointsUsed: used / legs.length,
  });
}

export const compareMethods = (flights, transactions, trips, routes) =>
  Object.fromEntries(
    Object.keys(METHODS).map((m) => [m, flights.reduce((s, t) => s + flightValue(m, t, transactions, trips, routes), 0)])
  );

// Booked flights the choice applies to, with their points worked out again.
export const bookedFlights = (transactions) => datedFlights(transactions).filter((t) => t.planned && t.date >= CHOICE_START);
export function repriceBooked(method, from, transactions, trips, routes) {
  const booked = new Set(bookedFlights(transactions).map((t) => t.id));
  return transactions.map((t) => {
    if (!booked.has(t.id) || t.program) return t;
    const base = flightValue(method, t, transactions, trips, routes);
    if (t.sign === "redeem") return { ...t, statusPoints: base };
    const bonus = t.flightPoints > 0 ? ((t.bonusPoints || 0) - Math.max(0, (t.statusPoints || 0) - t.flightPoints)) / t.flightPoints : 0;
    // Keep the exact miles, so switching back to distance gives the same points as before.
    const miles = from === "distance" ? t.flightPoints : t.miles;
    return { ...t, ...(miles ? { miles } : {}), flightPoints: base, bonusPoints: Math.round(base * Math.max(0, bonus)), statusPoints: base };
  });
}

// What a flown flight adds toward Million Miler: its miles, whether it was paid for or booked with
// points. Bonuses, cards and promotions never count, even when they post as base points. An award
// flight has no base points, so its miles are its status points.
const SAVER_START = "2026-08-01"; // Saver (X) earns nothing, but its miles count from here on
export function lifetimeMilesOf(t, method, routes) {
  if (t.planned || t.program || !t.origin || !t.destination) return 0;
  const miles = () => t.miles || routeMiles(t.origin, t.destination, routes) || 0;
  if (t.date >= CHOICE_START && method !== "distance") return miles();
  const earned = (t.sign === "redeem" ? t.statusPoints : t.flightPoints) || 0;
  return !earned && t.fareClass === "X" && t.date >= SAVER_START ? miles() : earned;
}
