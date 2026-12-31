// Reads an Alaska / Hawaiian confirmation email as plain text, pasted in or forwarded.
// Runs entirely on the device.
//
// It looks for the pieces themselves (airport codes next to dates, a flight number just
// before them) rather than for exact lines, because phones and computers copy the same
// email with different line breaks.

const AIRLINE_CODES = {
  alaska: "AS",
  hawaiian: "HA",
  american: "AA",
  "japan airlines": "JL",
  "british airways": "BA",
  "cathay pacific": "CX",
  finnair: "AY",
  iberia: "IB",
  qantas: "QF",
  "qatar airways": "QR",
};
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

const iso = (y, m, d) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

// These emails give "Tue, Jan 5" with no year. The weekday settles it: of the years nearby,
// pick the one where that date falls on that day, closest to today.
export function resolveDate(weekday, month, day, year, today) {
  const m = MONTHS.indexOf(month.slice(0, 3).toLowerCase());
  const d = Number(day);
  if (m < 0 || !d) return "";
  if (year) return iso(Number(year), m, d);
  const now = new Date(today + "T00:00:00");
  const candidates = [-1, 0, 1, 2].map((n) => new Date(now.getFullYear() + n, m, d));
  const wd = weekday ? DAYS.indexOf(weekday.slice(0, 3).toLowerCase()) : -1;
  const onDay = candidates.filter((c) => c.getMonth() === m && (wd < 0 || c.getDay() === wd));
  const pool = wd >= 0 && onDay.length ? onDay : candidates.filter((c) => c >= now);
  const best = pool.sort((a, b) => Math.abs(a - now) - Math.abs(b - now))[0];
  return best ? iso(best.getFullYear(), m, d) : "";
}

const clock = (h, m, half) =>
  h ? `${String((Number(h) % 12) + (half.toLowerCase() === "p" ? 12 : 0)).padStart(2, "0")}:${m}` : "";
const money = (s) => Number(s.replace(/,/g, ""));
const unique = (list) => Array.from(new Set(list));

export function parseTripEmail(raw, today) {
  // Forwarded copies add quote marks, bold stars and the address behind every link, in <> or [].
  const plain = (raw || "").replace(/^[ \t]*>[> \t]*/gm, "").replace(/<(?:https?|mailto):[^>]*>/gi, " ").replace(/\[(?:https?|javascript|mailto):[^\]]*\]/gi, " ").replace(/\*+/g, " ");
  const text = plain.replace(/[\u00a0\u200b\u200c\ufeff]/g, " ").replace(/\s+/g, " ");

  // Airport, date, and the time under it when there is one: "Hilo (ITO) Tue, Jan 5 8:29 am"
  const stopRe =
    /\(([A-Z]{3})\)\W*(?:(Sun|Mon|Tue|Wed|Thu|Fri|Sat)[a-z]*\W+)?(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? (\d{1,2})\b(?:,? (20\d{2})\b)?(?:\W{1,4}(\d{1,2}):(\d{2}) ?([apAP])\.?[mM]\b)?/g;
  const stops = Array.from(text.matchAll(stopRe));
  const flightRe = new RegExp(`\\b(${Object.keys(AIRLINE_CODES).join("|")})(?: airlines)?(?: flight)? #?(\\d{1,4})\\b`, "gi");

  const legs = [];
  let from = 0;
  for (let i = 0; i + 1 < stops.length; i += 2) {
    const [a, b] = [stops[i], stops[i + 1]];
    const before = text.slice(from, a.index);
    const flight = Array.from(before.matchAll(flightRe)).pop();
    const fare = Array.from(before.matchAll(/\(([A-Z])\)/g)).pop();
    const distance = Array.from(before.matchAll(/Distance ?:? ([\d,]+)/gi)).pop();
    legs.push({
      origin: a[1],
      destination: b[1],
      date: resolveDate(a[2], a[3], a[4], a[5], today),
      flightNumber: flight ? `${AIRLINE_CODES[flight[1].toLowerCase()]}${Number(flight[2])}` : "",
      fareClass: fare ? fare[1] : "",
      departs: clock(a[6], a[7], a[8]),
      arrives: clock(b[6], b[7], b[8]),
      distance: distance ? money(distance[1]) : 0,
    });
    from = b.index + b[0].length;
  }

  // Seats are one list per traveler, in flight order: "4B, 17J, 16C, 6D". Only trust it when
  // there's a single list with exactly one seat per flight, so no seat lands on the wrong one.
  const ticketAt = text.search(/ticket(?: number)?s?\W{0,4}\d{3}-?\d{10}/i);
  const seatArea = ticketAt >= 0 && stops[0] ? text.slice(ticketAt, stops[0].index).split(/confirmation/i)[0] : "";
  const seatLists = Array.from(seatArea.matchAll(/(?:^|[^\w-])(\d{1,2}[A-L](?: ?, ?\d{1,2}[A-L])*)(?![\w-])/g)).map((m) =>
    m[1].split(",").map((s) => s.trim())
  );
  const seats = seatLists.length === 1 && seatLists[0].length === legs.length ? seatLists[0] : null;
  legs.forEach((l, i) => {
    l.seat = seats ? seats[i] : "";
  });

  const confirmations = unique(
    Array.from(text.matchAll(/[Cc]onfirmation (?:[Cc]ode|[Nn]umber)s?\W{0,3}([A-Z0-9]{6})\b/g)).map((m) => m[1])
  );
  const tickets = unique(
    Array.from(text.matchAll(/ticket(?: number)?s?\W{0,4}(\d{3}-?\d{10})\b/gi)).map((m) => m[1])
  );
  const price =
    text.match(/Flight Total for \d+ passengers?\W{0,3}\$ ?([\d,]+(?:\.\d{2})?)/i) ||
    text.match(/Total per passenger\W{0,3}\$ ?([\d,]+(?:\.\d{2})?)/i) ||
    text.match(/\bTotal(?: paid| charged| price)?\W{0,3}(?:USD )?\$ ?([\d,]+(?:\.\d{2})?)/i);
  const summary = text.slice(Math.max(0, text.search(/price summary/i)));
  const points = /price summary/i.test(text) ? summary.match(/\b(\d{1,3}(?:,\d{3})+) (?:Atmos )?(?:Rewards )?points\b/i) : null;
  const name = text.match(/following message: (.{1,60}?) (?=\[?(?:Alaska|Hawaiian) Airlines|Traveler Information|https?:)/i);
  const tier = text.match(/Atmos (Silver|Gold|Platinum|Titanium)\b/);

  return {
    legs,
    name: name ? name[1].trim() : "",
    confirmation: confirmations.join(", "),
    ticket: tickets.join(", "),
    price: price ? money(price[1]) : null,
    points: points ? money(points[1]) : null,
    tier: tier ? tier[1] : null,
    hasSeats: !!seats,
    hasTimes: legs.every((l) => l.departs && l.arrives),
  };
}
