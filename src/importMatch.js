// Lines up rows from an Alaska activity file with what's already logged, so a flight that came in
// from a trip email or by hand isn't counted a second time.
import { expected, fillShort, postFlight } from "./postedPoints";

const DAY = 86400000;
const days = (a, b) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / DAY;
const number = (ident) => (/^([A-Z]{2})\s*0*(\d+)$/.exec(String(ident || "").toUpperCase().trim()) || []).slice(1).join("");
const words = (s) => new Set(String(s || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3));
const overlap = (a, b) => [...words(a)].some((w) => words(b).has(w));
const total = (t) => (t.sign === "redeem" ? -(t.redeemPoints || 0) : (t.flightPoints || 0) + (t.bonusPoints || 0));

// `look(t)` gives { origin, dest, ident } for any entry, or a null route when it isn't a flight.
// Returns the entries to change, the rows that are new, and what happened to the rest.
export function matchImport(rows, transactions, look, today) {
  const file = rows.map((row) => ({ row, ...look(row) }));
  const logged = transactions.map((t) => ({ t, ...look(t) }));
  // An award flight can have two rows, the points it cost and the status it earned, so each kind
  // of row looks for its own match.
  const free = { earn: new Set(logged), redeem: new Set(logged.filter((l) => l.t.sign === "redeem")) };
  const pairs = new Map();
  const pass = (test) =>
    file.forEach((f) => {
      if (pairs.has(f)) return;
      const pool = free[f.row.sign === "redeem" ? "redeem" : "earn"];
      const hit = [...pool].filter((l) => test(f, l)).sort((a, b) => days(f.row.date, a.t.date) - days(f.row.date, b.t.date))[0];
      if (!hit) return;
      pairs.set(f, hit);
      pool.delete(hit);
    });
  const dated = (f, l) => /^\d{4}-\d{2}-\d{2}$/.test(f.row.date || "") && /^\d{4}-\d{2}-\d{2}$/.test(l.t.date || "");
  const flights = (f, l) => dated(f, l) && f.origin && l.origin;
  const sameWay = (f, l) => f.origin === l.origin && f.dest === l.dest;
  const sameNumber = (f, l) => number(f.ident) && number(f.ident) === number(l.ident);
  // Closest first. A flight can post a day off from when it left.
  pass((f, l) => flights(f, l) && f.row.date === l.t.date && sameNumber(f, l) && sameWay(f, l));
  pass((f, l) => flights(f, l) && f.row.date === l.t.date && sameNumber(f, l));
  pass((f, l) => flights(f, l) && f.row.date === l.t.date && sameWay(f, l));
  pass((f, l) => flights(f, l) && days(f.row.date, l.t.date) <= 1 && sameWay(f, l) && (sameNumber(f, l) || !number(f.ident) || !number(l.ident)));
  // Everything else: the same day and amounts, and a word in common ("Bankoh Visa...").
  pass(
    (f, l) =>
      !f.origin && !l.origin && dated(f, l) && f.row.date === l.t.date && total(f.row) === total(l.t) &&
      (f.row.statusPoints || 0) === (l.t.statusPoints || 0) && overlap(f.row.description, l.t.description)
  );
  // Points spent show up on the day of booking, but are logged on the flight.
  pass((f, l) => f.row.sign === "redeem" && dated(f, l) && f.row.redeemPoints > 0 && f.row.redeemPoints === l.t.redeemPoints && l.t.date >= f.row.date && days(f.row.date, l.t.date) <= 365);

  const changed = [];
  const differ = [];
  let posted = 0;
  let same = 0;
  pairs.forEach(({ t }, { row }) => {
    const award = t.sign === "redeem";
    // Alaska's file often shows 0 status for a flight that did earn it, so a 0 proves nothing.
    const status = row.statusUnconfirmed ? expected(t).status : row.statusPoints || 0;
    const got = { points: award || row.sign === "redeem" ? 0 : total(row), status };
    if (t.planned && t.date <= today) {
      // A redemption row is the booking itself, not proof that the flight's status points came in.
      if (row.sign === "redeem") same++;
      else {
        changed.push(postFlight(t, got));
        posted++;
      }
      return;
    }
    if (t.short && row.sign !== "redeem" && got.points >= t.short.points && got.status >= t.short.status) {
      changed.push(fillShort(t));
      posted++;
      return;
    }
    same++;
    if (!t.planned && !award && row.sign !== "redeem" && (total(row) !== total(t) || (!row.statusUnconfirmed && status !== (t.statusPoints || 0))))
      differ.push({ t, points: total(row), status: row.statusUnconfirmed ? null : status });
  });
  return { changed, added: file.filter((f) => !pairs.has(f)).map((f) => f.row), posted, same, differ };
}
