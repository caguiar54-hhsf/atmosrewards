// Which flights are ready to be checked against the points Alaska posted.
import { flightTimes, layover } from "./times";

export const CREDIT_PAGE = "https://www.alaskaair.com/atmosrewards/content/earn-points/request-credit";
const DAY = 86400000;
const dayStart = (iso) => new Date(`${iso}T00:00:00`).getTime();

export const expected = (t) => ({
  points: t.sign === "redeem" ? 0 : (t.flightPoints || 0) + (t.bonusPoints || 0),
  status: t.statusPoints || 0,
});

// With no times saved, a flight counts as landed once its date has passed.
const landedAt = (t) => flightTimes(t)?.lands ?? dayStart(t.date) + DAY;

// Alaska asks you to wait 7 days after an Alaska or Hawaiian flight, 14 after a partner's,
// before requesting missing points (alaskaair.com, checked December 2026).
const airline = (t) => (/^\s*([A-Z]{2})\s*\d/.exec(t.flightNumber || "") || /\b([A-Z]{2})\d{1,4}\b/.exec(t.description || "") || [])[1];
export const waitDays = (t) => (["AS", "HA", undefined].includes(airline(t)) ? 7 : 14);
export const isOverdue = (t, now) => now > landedAt(t) + waitDays(t) * DAY;

const isBooked = (t) => t.planned && !t.program && /^\d{4}-\d{2}-\d{2}$/.test(t.date || "");

// Landed flights still waiting for their points. A connection waits until the last flight of that
// day's travel is done, so nothing is asked at a layover.
export function landedFlights(transactions, now) {
  const booked = transactions.filter(isBooked);
  const ahead = booked.filter((t) => landedAt(t) > now);
  return booked
    .filter((t) => landedAt(t) <= now)
    .filter((t) => !ahead.some((a) => t.tripId && a.tripId === t.tripId && (flightTimes(a)?.leaves ?? dayStart(a.date)) - landedAt(t) < DAY))
    .sort((a, b) => landedAt(a) - landedAt(b));
}

export const shortFlights = (transactions) => transactions.filter((t) => t.short && !t.planned);

// Marks a flight as flown with what actually posted. If that's less than expected, the expected
// amounts are kept so the difference can be claimed.
export function postFlight(t, actual) {
  const want = expected(t);
  const { short: _old, ...rest } = t;
  const flight = Math.min(t.flightPoints || 0, actual.points);
  return {
    ...rest,
    planned: false,
    ...(t.sign === "redeem" ? {} : { flightPoints: flight, bonusPoints: actual.points - flight }),
    statusPoints: actual.status,
    ...(actual.points < want.points || actual.status < want.status
      ? { short: { points: want.points, status: want.status, flightPoints: t.flightPoints || 0 } }
      : {}),
  };
}
// The missing points arrived after all.
export function fillShort({ short, ...t }) {
  return {
    ...t,
    ...(t.sign === "redeem"
      ? {}
      : { flightPoints: Math.max(short.flightPoints, t.flightPoints), bonusPoints: Math.max(short.points, expected(t).points) - Math.max(short.flightPoints, t.flightPoints) }),
    statusPoints: Math.max(short.status, t.statusPoints || 0),
  };
}

// The flights a traveler checks in for: the first of each run of connections.
export const startsJourney = (t, before) =>
  !before || !(layover(before, t) || (before.date === t.date && before.destination === t.origin && !(before.arrives && t.departs)));
