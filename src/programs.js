// Points kept with other airlines. Balances are typed in; only the expiration dates are worked out.
// Rules checked December 2026. `months`: points go after this long without activity. `never`: they
// don't expire while the account is open.
import { daysUntil } from "./perkRules";

export const AIRLINES = {
  allegiant: { name: "Allegiant", program: "Allways Rewards", unit: "points", months: 24, active: "Last trip or booking with Allegiant", card: "I have the Allegiant credit card", cents: 1 },
  southwest: { name: "Southwest", program: "Rapid Rewards", unit: "points", never: true },
  delta: { name: "Delta", program: "SkyMiles", unit: "miles", never: true },
  united: { name: "United", program: "MileagePlus", unit: "miles", never: true },
};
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
