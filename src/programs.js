// Points kept with other airlines. Balances are typed in; only the expiration dates are worked out.
// Rules checked December 2026. `months`: points go after this long without activity. `never`: they
// don't expire while the account is open.
import { daysUntil } from "./perkRules";

export const AIRLINES = {
  allegiant: { name: "Allegiant", program: "Allways Rewards", unit: "points", months: 24, active: "Last trip or booking with Allegiant", card: "I have the Allegiant credit card", cents: 1 },
  southwest: {
    name: "Southwest", program: "Rapid Rewards", unit: "points", never: true, metric: "tier qualifying points", year: 2027,
    levels: [{ name: "Silver", threshold: 35000, flights: 25 }, { name: "Gold", threshold: 65000, flights: 50 }, { name: "Platinum", threshold: 140000, flights: 100 }],
  },
  delta: {
    name: "Delta", program: "SkyMiles", unit: "miles", never: true, metric: "MQDs", year: 2027,
    levels: [{ name: "Silver", threshold: 5000 }, { name: "Gold", threshold: 10000 }, { name: "Platinum", threshold: 15000 }, { name: "Diamond", threshold: 28000 }],
    note: "Delta counts dollars, about 1 MQD for each $1 of the fare before taxes.",
  },
  united: {
    name: "United", program: "MileagePlus", unit: "miles", never: true, metric: "PQPs", year: 2027,
    levels: [{ name: "Silver", threshold: 6000 }, { name: "Gold", threshold: 12000 }, { name: "Platinum", threshold: 18000 }, { name: "1K", threshold: 32000 }],
    note: "United also wants at least four flights on United each year.",
  },
};
// The program Home and Status follow. "atmos" unless another one was picked and is still saved.
export const mainOf = (programs, id) => programs.find((p) => p.id === id) || null;
export const programName = (programs, id) => (id === "atmos" ? "Atmos" : programs.find((p) => p.id === id)?.name || "another program");

// Progress typed in for one year doesn't carry into the next.
export function programProgress(p, yearNow) {
  const rule = AIRLINES[p.airline];
  if (!rule?.levels) return null;
  const year = Math.max(rule.year, yearNow);
  const current = p.earnedYear === year;
  const earned = current ? p.earned || 0 : 0;
  const flights = current ? p.flights || 0 : 0;
  const reached = (l) => earned >= l.threshold || (!!l.flights && flights >= l.flights);
  const next = rule.levels.find((l) => !reached(l)) || null;
  return { year, earned, flights, levels: rule.levels.map((l) => ({ ...l, reached: reached(l) })), next, metric: rule.metric, note: rule.note, top: rule.levels.filter(reached).pop() || null, keep: rule.levels.find((l) => l.name === p.status && !reached(l)) || null };
}
const NOTICE_DAYS = 90;

// The same day some months later, or the month's last day when there's no such day.
function addMonths(iso, n) {
  const [y, m, d] = iso.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}

// { never } or { date }, or { ask } when the app needs a date first.
export function programExpiry(p) {
  const rule = AIRLINES[p.airline];
  if (!rule) return p.expires ? { date: p.expires } : { ask: true };
  if (rule.never || (rule.card && p.card)) return { never: true };
  return p.lastActive ? { date: addMonths(p.lastActive, rule.months) } : { ask: true };
}
export function programReminder(programs, today) {
  return (
    programs
      .filter((p) => p.balance > 0)
      .map((program) => ({ program, date: programExpiry(program).date }))
      .filter(({ date }) => date && daysUntil(date, today) >= 0 && daysUntil(date, today) <= NOTICE_DAYS)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((x) => ({ ...x, id: `program-${x.program.id}-${x.date}` }))[0] || null
  );
}
