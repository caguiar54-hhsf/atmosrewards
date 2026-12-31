// Perks you've picked at milestones, and how many are left.
import { milestonesFor } from "./atmosRules";

const DAY = 86400000;
export const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const daysUntil = (iso, today) => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY);

// Members report these; Alaska's site shows the real date beside each perk (December 2026).
export const PICK_DAYS = 120;
const usualDays = (name) => (/upgrade certificate/i.test(name) ? 365 : /lounge pass|wi-fi pass/i.test(name) ? 120 : 0);
export const usualExpiry = (name, today) => (usualDays(name) ? addDays(today, usualDays(name)) : "");

// Points, donations and gifts are done as soon as they're picked. The rest get used later.
export const isInstant = (name) => /bonus points$|sustainable fuel$|head start|^Give someone/i.test(name);
export function splitPerk(name) {
  const m = /^(\d) (.+)$/.exec(name);
  if (!m) return { name, count: 1 };
  const text = m[2].replace(/(certificate|pass)(e?s)$/i, "$1");
  return { name: text[0].toUpperCase() + text.slice(1), count: Number(m[1]) };
}

export const emptyPerks = { items: [], done: {} };
export const left = (p) => Math.max(0, p.count - (p.uses || []).length);
export const isExpired = (p, today) => !!p.expires && p.expires < today;
export const isActive = (p, today) => left(p) > 0 && !isExpired(p, today);
export const byExpiry = (a, b) => (a.expires || "9999").localeCompare(b.expires || "9999");

// Milestones reached whose picks haven't been written down. Last year's stay only while there's
// still time to choose. `done` maps "2026-55000" to what was picked, or [] when set aside.
export function openPicks(transactions, done, today) {
  const year = Number(today.slice(0, 4));
  return [year, year - 1].flatMap((y) => {
    let sum = 0;
    const reached = {};
    transactions
      .filter((t) => !t.planned && !t.statusUnconfirmed && (t.date || "").startsWith(`${y}-`))
      .sort((a, b) => a.date.localeCompare(b.date))
      .forEach((t) => {
        sum += t.statusPoints || 0;
        milestonesFor(y).forEach((m) => {
          if (sum >= m.at && !reached[m.at]) reached[m.at] = t.date;
        });
      });
    // Bonus points you chose show up in your activity: "SPECIAL SERVICES PERKS BONUS POINTS 10K 750 POINTS".
    const posted = (at) =>
      transactions.filter((t) => (t.date || "").startsWith(`${y}-`) && new RegExp(`\\bPERKS\\b.*\\b${at / 1000}K\\b`, "i").test(t.description || "")).length;
    return milestonesFor(y)
      .filter((m) => reached[m.at] && !done[`${y}-${m.at}`] && posted(m.at) < m.pick)
      .map((m) => ({ key: `${y}-${m.at}`, year: y, ...m, reached: reached[m.at], by: addDays(reached[m.at], PICK_DAYS) }))
      .filter((m) => y === year || m.by >= today);
  });
}

// The one thing worth a nudge on Home: whatever runs out within 30 days, soonest first.
export function perkReminder(perks, picks, today) {
  const soon = (d) => d && d >= today && daysUntil(d, today) <= 30;
  const list = [
    ...perks.items.filter((p) => isActive(p, today) && soon(p.expires)).map((p) => ({ id: `${p.id}-${p.expires}`, date: p.expires, perk: p })),
    ...picks.filter((m) => soon(m.by)).map((m) => ({ id: m.key, date: m.by, pick: m })),
  ];
  return list.sort((a, b) => a.date.localeCompare(b.date))[0] || null;
}
