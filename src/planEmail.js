// Reads a hotel or rental car confirmation. Every company writes these differently, so it looks for
// the words around each piece (pick-up, check-out, confirmation number) and fills in what it can.
// Whatever it misses is left blank for you to add. Runs entirely on the device.
import { fmtTime } from "./times";
import { resolveDate } from "./tripEmail";

const CAR = ["Alamo", "Avis", "Budget", "Enterprise", "National", "Hertz", "Dollar", "Thrifty", "Sixt", "Fox Rent A Car", "Payless", "Turo", "Zipcar", "Advantage"];
const HOTEL_WORDS = /\b(hotel|resort|inn|suites?|casino|lodge|motel|hostel|villas?|marriott|hilton|hyatt|sheraton|westin|hampton|doubletree|embassy|courtyard|fairfield|residence|holiday|crowne|best western|la quinta|wyndham|ramada|radisson|ritz-carlton|four seasons|prince|outrigger|aqua|caesars|bellagio|venetian|palazzo|luxor|excalibur|flamingo|aria|vdara|cosmopolitan)\b/i;

const MONTH = "(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\.?";
const DAY = "(?:(Sun|Mon|Tue|Wed|Thu|Fri|Sat)[a-z]*\\.?,? *)?";
const DATES = [
  { re: new RegExp(`${DAY}\\b${MONTH}[ -](\\d{1,2})(?:st|nd|rd|th)?\\b(?:(?:,? *|-)(20\\d{2}))?`, "i"), get: (m) => [m[1], m[2], m[3], m[4]] },
  { re: new RegExp(`${DAY}\\b(\\d{1,2})(?:st|nd|rd|th)?[ -]${MONTH}(?:(?:,? *|-)(20\\d{2}))?`, "i"), get: (m) => [m[1], m[3], m[2], m[4]] },
];
const NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const TIME = /\b(\d{1,2})(?::(\d{2}))? ?([ap])\.?m\b\.?|\b([01]?\d|2[0-3]):([0-5]\d)\b/i;

function findDate(text, today) {
  const hits = [];
  DATES.forEach(({ re, get }) => {
    const m = re.exec(text);
    if (m) hits.push({ at: m.index, end: m.index + m[0].length, date: resolveDate(...get(m), today) });
  });
  const slash = /\b(\d{1,2})\/(\d{1,2})\/(20\d{2}|\d{2})\b/.exec(text);
  if (slash) hits.push({ at: slash.index, end: slash.index + slash[0].length, date: resolveDate("", NAMES[slash[1] - 1] || "x", slash[2], slash[3].padStart(4, "20"), today) });
  const iso = /\b(20\d{2})-(\d{2})-(\d{2})\b/.exec(text);
  if (iso) hits.push({ at: iso.index, end: iso.index + iso[0].length, date: iso[0] });
  return hits.filter((h) => h.date).sort((a, b) => a.at - b.at)[0] || null;
}
function findTime(text) {
  const m = TIME.exec(text);
  if (!m) return "";
  if (m[4] !== undefined) return `${m[4].padStart(2, "0")}:${m[5]}`;
  const h = Number(m[1]);
  if (h < 1 || h > 12) return "";
  return `${String((h % 12) + (m[3].toLowerCase() === "p" ? 12 : 0)).padStart(2, "0")}:${m[2] || "00"}`;
}

// The date after a label like "Pick-up", and the time next to it. A label can appear more than
// once, so one that comes with a time wins. `stop` keeps it from running into the next label.
function moment(text, label, stop, today) {
  let best = null;
  let loose = "";
  for (const m of text.matchAll(new RegExp(label, "gi"))) {
    // Some put the day on the line above: "Mar 10", then "Check In: 3:00 PM".
    const above = text.slice(0, m.index).split("\n").slice(-2, -1)[0] || "";
    const startsLine = m.index === 0 || text[m.index - 1] === "\n";
    const dayAbove = startsLine && above.length < 30 && findDate(above, today);
    const timeBeside = dayAbove && /^ ?:? ?\d{1,2}(?::\d{2})? ?[ap]\.?m/i.test(text.slice(m.index + m[0].length)) && findTime(text.slice(m.index + m[0].length, m.index + m[0].length + 14));
    if (timeBeside) return { date: dayAbove.date, time: timeBeside };
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 160);
    const cut = after.search(new RegExp(stop, "i"));
    const near = cut >= 0 ? after.slice(0, cut) : after;
    const day = findDate(near.slice(0, 90), today);
    if (!day) {
      loose = loose || findTime(near.slice(0, 40));
      continue;
    }
    const time = findTime(near.slice(day.end, day.end + 40)) || findTime(near.slice(0, day.at));
    if (!best || (!best.time && time)) best = { date: day.date, time };
    if (best.time) break;
  }
  return best && { ...best, time: best.time || loose };
}

export function parsePlanEmail(raw, subject, today) {
  const text = (raw || "")
    .replace(/[\u00a0\u034f\u00ad\u200b-\u200f\u2007\u2060\ufeff]/g, " ")
    .replace(/\r/g, "")
    .replace(/^[ \t]*>[> \t]*/gm, "")
    .replace(/\[(?:image|cid)[^\]]*\]/gi, " ")
    .replace(/<(?:https?:|mailto:|tel:|\()[^>]*>/gi, " ")
    .replace(/\[(?:https?|mailto|tel):[^\]]*\]/gi, " ")
    .replace(/\bhttps?:\/\/\S+/gi, " ")
    .replace(/\*+/g, "")
    .replace(/^(?:from|to|cc|sent|date|subject|reply-to): .*$/gim, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .slice(0, 15000);

  const pick = "pick[- ]?up";
  const drop = "drop[- ]?off|\\breturn(?:ing)?\\b";
  const arrive = "check(?:ing)?[- ]?in|\\barriv(?:al|e|ing)\\b";
  const leave = "check(?:ing)?[- ]?out|\\bdepart(?:ure|ing)?\\b";
  const car = { start: moment(text, pick, drop, today), end: moment(text, drop, pick, today) };
  const stay = { start: moment(text, arrive, leave, today), end: moment(text, leave, arrive, today) };
  const company = CAR.find((c) => new RegExp(`\\b${c}\\b`, "i").test(`${subject}\n${text}`) && new RegExp(`\\b(?:rental|rent|vehicle|driver)\\b`, "i").test(text));
  const isCar = !!(car.start && car.end) && (!!company || !(stay.start && stay.end));
  const when = isCar ? car : stay;
  if (!when.start || !when.end || when.end.date < when.start.date) return null;
  // A hotel stay is at least one night. Same-day "arrive" and "depart" is a flight.
  if (!isCar && when.end.date === when.start.date) return null;

  // Bookings through another site carry two numbers. The company's own is the one to give at the desk.
  const numbers = [];
  for (const m of text.matchAll(/([^\n:#]{0,40}?)\b(?:confirmation|reservation|booking|itinerary)(?: (?:number|code|id|no\.?|#))?s?(?: is)?[ \n]?[:#]?[ \n]?#? ?((?=[A-Z.-]*\d)[A-Z0-9][A-Z0-9.-]{4,19})\b/gi)) {
    const code = m[2];
    if (!/^(?:19|20)\d{2}$/.test(code) && code === code.toUpperCase() && !numbers.some((n) => n.code === code)) numbers.push({ from: m[1].replace(/\b(?:your|the)\b/gi, "").trim(), code });
  }
  const own = numbers.find((n) => company && new RegExp(company, "i").test(n.from)) || numbers[0];

  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  let name = isCar ? company || "" : "";
  // A hotel's name with its address on the next line, which works for any country.
  const isName = (l) => l.length < 60 && HOTEL_WORDS.test(l) && /^[A-Z0-9]/.test(l) && !/[:?!$]|\b(?:tax|total|room|rate|your|our|you|we|this|please|terms|policy|fee|view|book|confirmed)\b/i.test(l);
  const isAddress = (l) => !!l && l.length < 120 && /\d/.test(l) && (l.match(/,/g) || []).length >= 2 && !/[$?!:@]|\b(?:20\d{2}|your|you|nights?|guests?)\b/i.test(l);
  const top = isCar ? -1 : lines.slice(0, 80).findIndex((l, i) => isName(l) && isAddress(lines[i + 1]));
  if (!isCar) {
    const at = /(?:reservation|booking|stay|confirmation|confirmed)\b[^\n]{0,20}? (?:at|with) (?:the )?([A-Z][^\n,!.|]{2,60})/.exec(`${subject}\n${text.slice(0, 3000)}`);
    const thanks = /thank(?:s| you) for (?:choosing|booking(?: with)?|staying (?:at|with)) (?:the )?([A-Z][^\n,!.]{3,60})/i.exec(text);
    const titled = /^(?:\s*(?:fwd?|re)\s*:)*\s*(.{4,60}?) ?(?:[-\u2013|:]) ?(?:your )?(?:reservation|booking|confirm)/i.exec(subject);
    const said = [thanks, titled].map((m) => m?.[1].trim()).find((n) => n && HOTEL_WORDS.test(n) && !/\b(?:your|our|us)\b/i.test(n));
    const line = lines.slice(0, 80).find(isName);
    name = (lines[top] || said || (at && HOTEL_WORDS.test(at[1]) && at[1]) || line || (at && at[1]) || "").replace(/\s+(?:is|has|on|for)\b.*$/i, "").trim();
  }

  // The hotel's address, never yours: billing details carry a home address.
  const shown = text.replace(/\b(?:billing|guest|card(?:holder)?|home|mailing) (?:details|address|information|info)\b[\s\S]{0,600}?[a-z],? \d{5}\b/gi, "\n");
  const street = String.raw`(\d{1,6} [^\n\u2022|]{3,60}?)(?:,? ?\n|, | ?[\u2022|] ?)((?:[^\n,]{2,30}, ?)?[A-Z][A-Za-z .'-]+,? (?:[A-Z]{2}|[A-Z][a-z]+(?: [A-Z][a-z]+)?),? \d{5})\b`;
  const place =
    new RegExp(String.raw`(?:^|\n|address:? )(?:([^\n]*\bAirport\b[^\n]*)\n)?${street}`, "i").exec(shown) ||
    (name && new RegExp(`(?:^|\\n) ?${name.replace(/[^\w ]/g, "\\$&")}()[,:]? ${street}`, "i").exec(shown));
  const address = top >= 0 ? lines[top + 1] : place ? [place[1], place[2], place[3]].filter(Boolean).join(", ") : "";
  // "Total" and "Total Room Price" can both be there, and only one has the taxes in it. The largest does.
  const totals = [...text.matchAll(/\b(?:estimated |grand |order )?total\b(?! (?:does|points|nights|savings|saved))[^\d$\n]{0,45}\n?[^\d$\n]{0,20}(?:USD ?)?\$ ?([\d,]+(?:\.\d{2})?)/gi)].map((m) => Number(m[1].replace(/,/g, "")));
  // A total in another currency goes in the notes, because costs here are in dollars.
  const abroad = !totals.length && [...text.matchAll(/\btotal\b(?! (?:taxes|points|nights|savings|saved))[^\d\n]{0,45}\n?(?:([A-Z]{3}) ?)?([\d,]+(?:\.\d{2})?)(?: ?([A-Z]{3})\b)?/gi)]
    .map((m) => ({ unit: [m[1], m[3]].find((u) => /^(?:JPY|EUR|GBP|CAD|AUD|NZD|KRW|MXN|CHF|CNY|HKD|SGD|THB|TWD|PHP)$/.test(u)), n: Number(m[2].replace(/,/g, "")) }))
    .filter((t) => t.unit && t.n)
    .sort((a, b) => b.n - a.n)[0];
  const cancel = !isCar && /\bcancel\w*[^\n]{0,30}\n?[^\n]{0,30}\b(after|before|by|until)\b/i.exec(text);
  const cancelText = cancel && text.slice(cancel.index + cancel[0].length, cancel.index + cancel[0].length + 60).replace(/\n/g, " ");
  const cancelDay = cancelText && findDate(cancelText, today);
  const cancelTime = cancelDay && fmtTime(findTime(cancelText.slice(cancelDay.end)) || findTime(cancelText.slice(0, cancelDay.at)));
  const vehicle = company && new RegExp(`\\b${company}\\b ?[-\u2013] ?([A-Z][^\\n]{2,40})`, "i").exec(text);
  const notes = [
    cancelDay && cancelDay.at < 25 && cancelDay.date <= when.start.date && `Cancel by ${NAMES[Number(cancelDay.date.slice(5, 7)) - 1]} ${Number(cancelDay.date.slice(8))}${cancelTime ? `, ${cancelTime}` : ""}`,
    abroad && `Total ${abroad.n.toLocaleString("en-US")} ${abroad.unit}`,
    vehicle && vehicle[1].trim(),
    isCar && /present their Costco membership card/i.test(text) && "Bring your Costco card",
    ...numbers.filter((n) => n !== own).slice(0, 1).map((n) => `${n.from || "Booking"} number ${n.code}`),
  ].filter(Boolean);

  const plan = {
    type: isCar ? "car" : "hotel",
    name,
    start: when.start.date,
    startTime: when.start.time,
    end: when.end.date,
    endTime: when.end.time,
    address,
    confirmation: own?.code || "",
    cost: totals.length ? Math.max(...totals) : "",
    notes: notes.join(". "),
  };
  const missing = [!plan.name && "a name", !plan.confirmation && "a confirmation number", !plan.address && "an address", plan.cost === "" && (abroad ? "a cost in dollars" : "a cost")].filter(Boolean);
  return { plan, missing };
}

// Looks like a hotel or car booking even though the dates couldn't be read: worth a form to fill in.
const looksLikeBooking = (text) =>
  /\b(?:reservation|booking|confirmation)\b/i.test(text) && /\b(?:check[- ]?in|check[- ]?out|pick[- ]?up|drop[- ]?off|rental car|car rental)\b/i.test(text);

// What to do with a forwarded email: null means it holds flights, or nothing this can use.
export function planFromEmail(mail, today, hasFlights) {
  if (hasFlights) return null;
  const found = parsePlanEmail(mail.text, mail.subject || "", today);
  if (found) return found;
  if (!looksLikeBooking(mail.text || "")) return null;
  const car = !/\bcheck[- ]?(?:in|out)\b/i.test(mail.text) && /\b(?:rental car|car rental|pick[- ]?up|drop[- ]?off)\b/i.test(mail.text);
  return { plan: { type: car ? "car" : "hotel", start: "", end: "" }, missing: null };
}

// The trip these dates belong to: the one they overlap most, give or take a day for overnight flights.
export function tripForPlan(plan, views) {
  if (!plan.start) return null;
  const day = (iso) => Date.parse(iso) / 86400000;
  const fits = views
    .filter((v) => v.startDate)
    .map((v) => ({ v, days: Math.min(day(plan.end || plan.start), day(v.endDate) + 1) - Math.max(day(plan.start), day(v.startDate) - 1) }))
    .filter((x) => x.days >= 0)
    .sort((a, b) => b.days - a.days);
  return fits[0]?.v.trip.id || null;
}

// A changed booking sent again updates the one already saved. Anything the new email didn't say stays.
export function mergePlan(plan, trips) {
  if (!plan.confirmation) return null;
  for (const trip of trips) {
    const old = (trip.plans || []).find((p) => p.type === plan.type && (p.confirmation || "").toUpperCase() === plan.confirmation.toUpperCase());
    if (old) return { tripId: trip.id, plan: { ...old, ...Object.fromEntries(Object.entries(plan).filter(([k, v]) => v !== "" && !(k === "notes" && old.notes))) } };
  }
  return null;
}
