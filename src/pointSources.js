// Places points come from besides flying. `match` finds past ones in the log, and `status` says
// whether they usually count toward status: the same amount, on their own, or not at all.
export const SOURCES = [
  { id: "bankoh", name: "BANKOH debit card", description: "BANKOH Visa Debit Card activity", match: /bankoh/i, status: "none", local: true },
  { id: "huakai", name: "Huaka\u02bbi Destination", description: "Huaka\u02bbi Destination bonus", match: /huaka.?i/i, status: "same", local: true },
  { id: "business", name: "Atmos for Business", description: "Atmos for Business bonus", match: /atmos for business/i, status: "only" },
  { id: "perk", name: "Milestone perk", description: "Milestone perk bonus points", match: /\bperks?\b/i, status: "none" },
];
export const OTHER = { id: "other", name: "Something else", description: "", status: "none" };

const pointsOf = (t) => (t.flightPoints || 0) + (t.bonusPoints || 0) + (t.nonStatusPoints || 0);

// Each source with the last time it posted, the most recent first. Ones never used go last, and the
// local ones only show for people who have had points from them.
export function sourcesFor(transactions) {
  const log = transactions.filter((t) => t.sign !== "redeem" && !t.planned && !t.origin && t.date).sort((a, b) => b.date.localeCompare(a.date));
  return SOURCES.map((s) => {
    const hit = log.find((t) => s.match.test(t.description || ""));
    return { ...s, last: hit ? { date: hit.date, points: pointsOf(hit), status: hit.statusPoints || 0 } : null };
  }).filter((s) => s.last || !s.local).sort((a, b) => (b.last?.date || "").localeCompare(a.last?.date || ""));
}
