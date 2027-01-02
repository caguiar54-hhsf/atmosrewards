// A trip as a link. Everything it says is inside the link itself, after the #, so nothing is stored
// anywhere and nobody gets into your account. Costs, points, seats, confirmation codes, ticket
// numbers, notes and receipts are never put in.
const KINDS = ["hotel", "car", "event", "other"];
const PENDING = "atmos-shared-trip";
const DAY = 86400000;

const pack = (value) => {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const unpack = (text) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))));

export const sharedPlans = (trip) => (trip.plans || []).filter((p) => KINDS.includes(p.type));

export function shareLink({ from, trip, legs, withPlans }) {
  const plans = withPlans ? sharedPlans(trip) : [];
  const data = [
    1,
    from,
    trip.name,
    legs.map((l) => [l.date, l.from, l.to, l.flight || "", l.departs || "", l.arrives || ""]),
    plans.map((p) => [p.type, p.name || "", p.start || "", p.startTime || "", p.end || "", p.endTime || "", p.address || ""]),
  ];
  return `${window.location.origin}/#trip=${pack(data)}`;
}

// A link can be changed by anyone, so only what looks like a trip gets through.
const text = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
const day = (v) => (/^20\d{2}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v) ? v : "");
const clock = (v) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : "");
const list = (v, max) => (Array.isArray(v) ? v.slice(0, max).filter(Array.isArray) : []);
export function readShared(code) {
  try {
    const [version, from, name, legs, plans] = unpack(code);
    if (version !== 1) return null;
    const trip = {
      from: text(from, 40),
      name: text(name, 80) || "Trip",
      legs: list(legs, 30)
        .filter((l) => day(l[0]) && /^[A-Z]{3}$/.test(l[1]) && /^[A-Z]{3}$/.test(l[2]))
        .map((l, i) => ({ id: `s${i}`, date: l[0], from: l[1], to: l[2], flight: /^[A-Z0-9]{2} ?\d{1,4}$/.test(l[3]) ? l[3] : "", departs: clock(l[4]), arrives: clock(l[5]) })),
      plans: list(plans, 20)
        .filter((p) => KINDS.includes(p[0]) && text(p[1], 80))
        .map((p) => ({ type: p[0], name: text(p[1], 80), start: day(p[2]), startTime: clock(p[3]), end: day(p[4]), endTime: clock(p[5]), address: text(p[6], 160) })),
    };
    return trip.legs.length || trip.plans.length ? trip : null;
  } catch {
    return null;
  }
}

// The trip being added, kept while someone signs in.
export function holdTrip(code) {
  try {
    localStorage.setItem(PENDING, JSON.stringify({ code, at: Date.now() }));
  } catch {
    // private browsing: they can open the link again once they're in
  }
  window.dispatchEvent(new Event(PENDING));
}
export function heldTrip() {
  try {
    const held = JSON.parse(localStorage.getItem(PENDING));
    return held && Date.now() - held.at < 2 * DAY ? readShared(held.code) : null;
  } catch {
    return null;
  }
}
export function dropHeldTrip() {
  try {
    localStorage.removeItem(PENDING);
  } catch {
    // nothing was kept
  }
}
export const onHeldTrip = (fn) => {
  window.addEventListener(PENDING, fn);
  return () => window.removeEventListener(PENDING, fn);
};
