// A points statement for a month, a year or everything: where the balance started, what came in and
// went out, and where it ended.
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "");
const isFlight = (t) => !!(t.origin && t.destination);

export function lineOf(t, today) {
  const used = t.sign === "redeem" ? t.redeemPoints || 0 : 0;
  const base = t.sign === "redeem" ? 0 : t.flightPoints || 0;
  const bonus = t.sign === "redeem" ? 0 : (t.bonusPoints || 0) + (t.nonStatusPoints || 0);
  return {
    t,
    // Points spent on a trip that's still ahead have already left the balance, so they count today.
    on: isDate(t.date) && t.date > today ? today : t.date,
    base,
    bonus,
    used,
    total: base + bonus - used,
    status: t.planned || t.statusUnconfirmed ? 0 : t.statusPoints || 0,
  };
}

const sum = (list, key) => list.reduce((s, l) => s + l[key], 0);
export const totals = (lines) => {
  const flights = lines.filter((l) => isFlight(l.t));
  const other = lines.filter((l) => !isFlight(l.t));
  return {
    base: sum(lines, "base"), bonus: sum(lines, "bonus"), used: sum(lines, "used"), total: sum(lines, "total"), status: sum(lines, "status"),
    flightBase: sum(flights, "base"),
    flightBonus: sum(flights, "bonus"),
    other: sum(other, "base") + sum(other, "bonus"),
    flights: flights.length,
  };
};

// `period` is "2026", "2026-07" or "all". `counted` is everything that's in the balance.
export function buildStatement(counted, opening, period, today) {
  const lines = counted.map((t) => lineOf(t, today));
  const dated = lines.filter((l) => isDate(l.on)).sort((a, b) => a.on.localeCompare(b.on));
  const undated = lines.filter((l) => !isDate(l.on));
  const inside = period === "all" ? [...undated, ...dated] : dated.filter((l) => l.on.startsWith(`${period}-`));
  const before = period === "all" ? [] : [...undated, ...dated.filter((l) => l.on < period && !l.on.startsWith(`${period}-`))];
  const start = (opening?.amount || 0) + sum(before, "total");
  const months = new Map();
  inside.forEach((l) => {
    const key = isDate(l.on) ? l.on.slice(0, 7) : "";
    if (!months.has(key)) months.set(key, []);
    months.get(key).push(l);
  });
  const all = totals(inside);
  return {
    start,
    end: start + all.total,
    ...all,
    lines: inside,
    months: [...months].map(([key, list]) => ({ key, lines: list, ...totals(list) })).sort((a, b) => b.key.localeCompare(a.key)),
  };
}

const cell = (v) => {
  const s = String(v ?? "");
  // A leading = + - @ would run as a formula when opened in a spreadsheet.
  const safe = typeof v === "string" && /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
export function statementCSV(s) {
  const rows = [
    ["Date", "Activity", "Base points", "Bonus points", "Points used", "Total points", "Status points"],
    ["", "Starting balance", "", "", "", s.start, ""],
    ...s.lines.map((l) => [l.t.date || "", l.t.description || "", l.base, l.bonus, l.used, l.total, l.status]),
    ["", "Period total", s.base, s.bonus, s.used, s.total, s.status],
    ["", "Ending balance", "", "", "", s.end, ""],
  ];
  return rows.map((r) => r.map(cell).join(",")).join("\r\n");
}
