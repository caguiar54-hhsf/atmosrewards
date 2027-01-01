import React, { useState, useEffect, useMemo, useRef } from "react";
import { ArrowLeft, Scale, FileText, Image as ImageIcon, CloudOff, ReceiptText, Receipt, Layers, Gift, Palette, Mail, CalendarPlus, ChevronRight, Plus, Trash2, X, Award, Loader2, Sparkles, Upload, Check, Pencil, ChevronDown, Menu, LogOut, User, Camera, KeyRound, Plane, Search, Download, Star, MapPin, Briefcase, CreditCard, Sun, Moon, Route, Ruler } from "lucide-react";
import { BoardingPass, FlightArc, Modal, RouteMap, TierGauge, Trend } from "./ui";
import { AIRPORTS, autoDescription, cityOf, searchAirports } from "./airports";
import TripBuilder, { homeAirport as homeFrom, makeEstimator } from "./TripBuilder";
import { airportDistance } from "./geo";
import { flightTimes, fmtLength, fmtTime, layover, timesLine } from "./times";
import { learnRoutes, lifetimeMilesOf, METHODS, milestonesFor, repriceBooked, routeId, routeMiles, statusEnds, TIERS, validMethod } from "./atmosRules";
import { EarnMethod, Milestones, RouteList, TierBenefits } from "./Program";
import { matchImport } from "./importMatch";
import Perks from "./Perks";
import { addDays, byExpiry, emptyPerks, isActive, left, openPicks, perkReminder } from "./perkRules";
import { cachedPalette, cachePalette, paletteById, PALETTES } from "./palettes";
import Welcome from "./Welcome";
import QuickPoints from "./QuickPoints";
import { useWide } from "./lib/useWide";
import { LegalLink } from "./Legal";
import DeleteAccount from "./DeleteAccount";
import SideRail, { SHEET_PAGES } from "./SideRail";
import OtherPrograms, { ProgramForm } from "./OtherPrograms";
import { AtmosCard, ProgramHero, ProgramStatus, ProgramTierCard } from "./ProgramHome";
import { mainOf, programName, programReminder } from "./programs";
import Statement from "./Statement";
import { isOffline, staleKeys, staleSince } from "./lib/offline";
import { PlanEditor, PlanList } from "./Plans";
import TripCosts from "./TripCosts";
import { byGroup, byPayer, costItems, sumCosts } from "./costGroups";
import { allReceipts, needsReceipt, expensesOf, ReceiptStrip, ReceiptsWindow, ReceiptViewer } from "./Receipts";
import { deleteReceipts, uploadReceipt } from "./lib/receiptFiles";
import TripReport from "./TripReport";
import PointsOrCash from "./PointsOrCash";
import YearPicture from "./YearPicture";
import TripMail from "./TripMail";
import { loadInbox, MAIL_DOMAIN, mailTitle, removeMail } from "./mailbox";
import { mergePlan, planFromEmail, tripForPlan } from "./planEmail";
import { parseTripEmail } from "./tripEmail";
import PointsCheck from "./PointsCheck";
import { expected, fillShort, landedFlights, postFlight, shortFlights, startsJourney } from "./postedPoints";
import { defaultGoal, PlanBar, planProgress, StatusPlanner } from "./Planner";

// ---------- Atmos Rewards (the rules themselves are in atmosRules.js) ----------
const MILLION_MILER = 1000000;
// Rough valuation estimate — third-party points-tracking sites put Atmos points in the
// 1.2 to 1.5 cent range depending on redemption; 1.4 cents is a reasonable middle estimate.
const CENTS_PER_POINT = 1.4;

const uid = () => Math.random().toString(36).slice(2, 10);
// Local calendar date. (toISOString would give tomorrow's date every afternoon in Hawaii.)
const localDay = (ms) => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const isValidISODate = (iso) => typeof iso === "string" && /^\d{4}-\d{2}-\d{2}$/.test(iso) && !isNaN(new Date(iso + "T00:00:00").getTime());
const yearOf = (iso) => new Date(iso + "T00:00:00").getFullYear();
const fmtDate = (iso) =>
  isValidISODate(iso)
    ? new Date(iso + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    : "Unknown date";
const monthKey = (iso) => iso.slice(0, 7); // "2026-07"
const monthLabel = (iso) =>
  isValidISODate(iso) ? new Date(iso + "T00:00:00").toLocaleDateString("en-US", { month: "short", year: "numeric" }) : "?";
const monthLabelLong = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("en-US", { month: "long" });
const fmtMoney = (n) =>
  `$${n.toLocaleString(undefined, { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
const fmtSigned = (n) => `${n >= 0 ? "+" : ""}${n.toLocaleString()}`;
const fmtAxisDollar = (v) => (v === 0 ? "$0" : Math.abs(v) >= 1000 ? `$${Math.round(v / 1000)}K` : `$${Math.round(v)}`);

// Pulls a flight number like "AS1092" or "HA1082" out of a description string, so we can
// deep-link to FlightAware without needing any API or account.
function extractRoute(description) {
  const m = (description || "").match(/\b([A-Z]{3})-([A-Z]{3})\b/);
  return m ? { origin: m[1], dest: m[2] } : null;
}

// Prefer the real Origin/Destination/Flight number fields once an entry has them; fall back
// to regex-parsing the description for older or imported entries that don't yet.
function getRoute(t) {
  if (t.origin && t.destination) return { origin: t.origin, dest: t.destination };
  return extractRoute(t.description);
}
function getFlightIdent(t) {
  return t.flightNumber || extractFlightIdent(t.description);
}

// One-time-per-load backfill: any entry that already has a recognizable route/flight number
// in its description but no structured fields yet gets them filled in. Idempotent — only
// touches entries missing a field, so it's safe to run on every load.
function migrateFlightFields(transactions) {
  let changed = false;
  const migrated = transactions.map((t) => {
    if (t.origin && t.destination && t.flightNumber && t.fareClass) return t;
    const route = !t.origin || !t.destination ? extractRoute(t.description) : null;
    const ident = !t.flightNumber ? extractFlightIdent(t.description) : null;
    const fareClass = !t.fareClass ? extractFareClass(t.description) : null;
    if (!route && !ident && !fareClass) return t;
    changed = true;
    return {
      ...t,
      origin: t.origin || route?.origin || "",
      destination: t.destination || route?.dest || "",
      flightNumber: t.flightNumber || ident || "",
      fareClass: t.fareClass || fareClass || "",
    };
  });
  return { migrated, changed };
}

const fmtShortDate = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
const fmtTimestamp = (iso) =>
  iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "Never";

// Groups unassigned flight legs into suggested trips: a chain continues when the next leg
// either departs from where the last one landed, or returns to where the chain started, as
// long as it's within a reasonable window of the previous leg. Only chains of 2+ legs are
// suggested — a single flight isn't a "trip" worth grouping.
const TRIP_CHAIN_WINDOW_DAYS = 21;
function suggestTripChains(transactions) {
  const candidates = transactions
    .filter((t) => !t.planned && t.sign !== "redeem" && (t.flightPoints || 0) > 0 && !t.tripId && isValidISODate(t.date))
    .map((t) => {
      const route = getRoute(t);
      return route ? { ...t, ...route } : null;
    })
    .filter(Boolean)
    .sort((a, b) => (a.date < b.date ? -1 : 1));

  const chains = [];
  let current = null;
  for (const t of candidates) {
    if (current) {
      const last = current.items[current.items.length - 1];
      const daysSince = (new Date(t.date + "T00:00:00") - new Date(last.date + "T00:00:00")) / 86400000;
      const connects = t.origin === last.dest || t.dest === current.items[0].origin;
      if (daysSince <= TRIP_CHAIN_WINDOW_DAYS && daysSince >= 0 && connects) {
        current.items.push(t);
        continue;
      }
    }
    if (current && current.items.length > 1) chains.push(current);
    current = { items: [t] };
  }
  if (current && current.items.length > 1) chains.push(current);
  return chains;
}

function chainSignature(chain) {
  return chain.items
    .map((t) => t.id)
    .sort()
    .join(",");
}

function suggestedTripName(chain) {
  const first = chain.items[0];
  const last = chain.items[chain.items.length - 1];
  return `${first.origin} \u2194 ${last.dest === first.origin ? first.dest : last.dest}, ${fmtShortDate(first.date)}\u2013${fmtShortDate(last.date)}`;
}

function extractFlightIdent(description) {
  const m = (description || "").match(/\b([A-Z]{2}\d{2,4})\b/);
  return m ? m[1] : null;
}

// The fare/booking class code is the single letter that follows the flight number in Alaska's
// own exports (e.g. "AS1092 J"). Anchoring on the flight-number pattern first, rather than
// matching any lone capital letter, keeps this from false-matching unrelated text.
function extractFareClass(description) {
  const m = (description || "").match(/\b[A-Z]{2}\d{2,4}\s+([A-Z])\b/);
  return m ? m[1] : null;
}
function getFareClass(t) {
  return t.fareClass || extractFareClass(t.description);
}

function topRouteFromEntries(entries) {
  const counts = new Map();
  for (const t of entries) {
    const route = getRoute(t);
    if (!route) continue;
    const routeStr = `${route.origin}-${route.dest}`;
    counts.set(routeStr, (counts.get(routeStr) || 0) + 1);
  }
  let best = null;
  let bestCount = 0;
  for (const [route, count] of counts) {
    if (count > bestCount) {
      best = route;
      bestCount = count;
    }
  }
  return best ? { route: best, count: bestCount } : null;
}

// Flights go in with their real times, and each start of a journey also gets a check-in event 24
// hours ahead that sends an alert. It's an event of its own because some calendars drop alerts
// from imported flights.
function buildICS(flights, trip) {
  const now = Date.now();
  const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const text = (v) => v.replace(/[\\;,]/g, "\\$&").replace(/[\r\n]+/g, " ");
  const allDay = (ms) => new Date(ms).toISOString().slice(0, 10).replace(/-/g, "");
  const event = (id, when, title, details, extra = []) => [
    "BEGIN:VEVENT",
    `UID:${id}@atmostracker`,
    `DTSTAMP:${stamp(now)}`,
    `SEQUENCE:${Math.floor(now / 60000)}`,
    ...when,
    `SUMMARY:${text(title)}`,
    `DESCRIPTION:${text([...details, "From Kōlea"].filter(Boolean).join(". "))}`,
    ...extra,
    "END:VEVENT",
  ];
  const code = trip?.confirmationCode && `Confirmation ${trip.confirmationCode}`;
  const events = flights.flatMap((tx, i) => {
    const times = flightTimes(tx);
    const day = Date.parse(`${tx.date}T00:00:00Z`);
    const title =
      tx.origin && tx.destination
        ? `${tx.flightNumber ? `${tx.flightNumber} ` : ""}${tx.origin} to ${tx.destination}`
        : tx.description || "Flight";
    const opens = times && times.leaves - 86400000;
    return [
      ...event(
        tx.id,
        times
          ? [`DTSTART:${stamp(times.leaves)}`, `DTEND:${stamp(times.lands)}`]
          : [`DTSTART;VALUE=DATE:${allDay(day)}`, `DTEND;VALUE=DATE:${allDay(day + 86400000)}`],
        title,
        [times && `${fmtTime(tx.departs)} to ${fmtTime(tx.arrives)}, local times`, tx.seat && `Seat ${tx.seat}`, code]
      ),
      ...(opens > now && startsJourney(tx, flights[i - 1])
        ? event(
            `${tx.id}-checkin`,
            [`DTSTART:${stamp(opens)}`, `DTEND:${stamp(opens + 900000)}`],
            `Check in: ${title}`,
            ["Online check-in is open now", `Your flight leaves at ${fmtTime(tx.departs)} tomorrow`, code],
            ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${text(`Check in: ${title}`)}`, "TRIGGER:PT0S", "END:VALARM"]
          )
        : []),
    ];
  });
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Kolea//EN", ...events, "END:VCALENDAR"].join("\r\n");
}

function downloadTextFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function transactionsToCSV(transactions) {
  const header = "date,description,flightPoints,bonusPoints,statusPoints,redeemPoints,notes";
  const quoteField = (v) => {
    const s = (v || "").replace(/"/g, '""');
    return s.includes(",") ? `"${s}"` : s;
  };
  const rows = transactions.map((t) => {
    return [
      t.date || "",
      quoteField(t.description),
      t.sign === "redeem" ? 0 : t.flightPoints || 0,
      t.sign === "redeem" ? 0 : (t.bonusPoints || 0) + (t.nonStatusPoints || 0),
      t.statusPoints || 0,
      t.sign === "redeem" ? t.redeemPoints || 0 : 0,
      quoteField(t.notes),
    ].join(",");
  });
  return [header, ...rows].join("\n");
}

// Collapses a sorted (ascending) list of transactions into one point per calendar month,
// carrying the running total forward — used so multi-year charts show a trend instead of a
// dense point-per-transaction line.
// Short, all-caps month label for chart axes — "JAN", or "JAN 2026" when a chart spans
// multiple years (the "All time" view) and needs to disambiguate.
const chartMonthLabel = (key, withYear) => {
  const mon = new Date(key + "-01T00:00:00").toLocaleDateString("en-US", { month: "short" });
  return withYear ? `${mon} \u2019${key.slice(2, 4)}` : mon;
};

// Running total at the end of every month, quiet months included. The last point of the
// current year is always today, so it matches the balance at the top of Home: anything already
// counted but dated later (an award booked ahead) lands on that point.
function toMonthlySeries(items, deltaFn, { start = 0, from, year }) {
  const now = monthKey(todayISO());
  const byMonth = new Map();
  for (const t of items) {
    const k = monthKey(t.date) > now ? now : monthKey(t.date);
    byMonth.set(k, (byMonth.get(k) || 0) + deltaFn(t));
  }
  const first = [from, ...byMonth.keys()].filter(Boolean).sort()[0];
  if (!first) return [];
  const all = year === "all";
  const end = all || `${year}-12` > now ? now : `${year}-12`;
  const out = [];
  let running = start;
  let before = start;
  let [y, m] = first.split("-").map(Number);
  for (let k = first; k <= end; k = `${y}-${String(m).padStart(2, "0")}`) {
    if (out.length === 0) before = running;
    running += byMonth.get(k) || 0;
    if (all || y === Number(year)) out.push({ key: k, label: k === now ? "Now" : chartMonthLabel(k, all), value: running });
    if (++m > 12) (m = 1), y++;
  }
  // One month in (every January), start from where the last year ended so there is a line to draw.
  if (out.length === 1) out.unshift({ key: "start", label: "Start", value: before });
  return out;
}

const pointsDelta = (t) =>
  t.sign === "redeem"
    ? -(t.redeemPoints || 0)
    : (t.flightPoints || 0) + (t.bonusPoints || 0) + (t.nonStatusPoints || 0);
// Award bookings (sign "redeem") can also earn status points, and only status points.
// Status points on an upcoming (not yet taken) trip stay out until it is confirmed.
const statusDelta = (t) => (t.statusUnconfirmed || t.planned ? 0 : t.statusPoints || 0);

// Simple CSV parser: header row + comma-separated values. Handles quoted fields (for
// descriptions that might contain a comma) but assumes no embedded newlines in a field.
function parseCSV(text) {
  // Excel/Numbers often prefix CSV exports with a UTF-8 BOM, which otherwise corrupts the
  // first header cell (e.g. "date" silently becomes "\uFEFFdate" and never matches).
  const clean = text.replace(/^\uFEFF/, "");
  const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const splitLine = (line) => {
    const cells = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === "," && !inQuotes) {
        cells.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    cells.push(cur.trim());
    return cells;
  };
  const headers = splitLine(lines[0]).map((h) => h.toLowerCase());
  return lines.slice(1).map((line) => {
    const cells = splitLine(line);
    const row = {};
    headers.forEach((h, i) => (row[h] = cells[i] ?? ""));
    return row;
  });
}

// Accepts either ISO (2026-07-16) or US-style (7/16/2026 or 07/16/2026) dates — Excel and
// Numbers both default to the latter when exporting CSV.
function normalizeDateToISO(raw) {
  const s = (raw || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) {
    const [, mo, day, yr] = m;
    return `${yr}-${mo.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }
  return s;
}

function csvRowToTx(row) {
  // Strips thousands-separator commas (e.g. "1,000") before parsing — common when a CSV
  // has been opened and re-saved in Excel, which reformats plain numbers that way.
  const num = (v) => {
    const cleaned = String(v ?? "").replace(/,/g, "").trim();
    const n = Number(cleaned);
    return isNaN(n) ? 0 : n;
  };

  // Alaska's own website export uses different column names than our custom format
  // (Date, Activity, Points, Bonus Points, Total Points, Status Points) — detect and
  // support it directly so files can be uploaded straight from alaskaair.com with no
  // manual conversion.
  const isNativeFormat =
    row.activity !== undefined && row.points !== undefined && row["status points"] !== undefined;

  if (isNativeFormat) {
    const description = row.activity || "Imported activity";
    const route = extractRoute(description);
    const flightNumber = extractFlightIdent(description);
    const fareClass = extractFareClass(description);
    const isFlight = !!route;
    const rawPoints = num(row.points);
    const rawBonus = num(row["bonus points"]);
    const rawStatus = num(row["status points"]);
    const rawTotal = num(row["total points"]);

    // Alaska's export doesn't include a confirmed example of a redemption row — this
    // treats a clearly negative Points/Total as a redemption; everything else is earned.
    if (rawPoints < 0 || rawTotal < 0) {
      return {
        date: normalizeDateToISO(row.date),
        description,
        sign: "redeem",
        flightPoints: 0,
        bonusPoints: 0,
        statusPoints: rawStatus,
        redeemPoints: Math.abs(rawTotal || rawPoints),
      };
    }

    const flightPoints = isFlight ? rawPoints : 0;
    const bonusPoints = isFlight ? rawBonus : rawPoints + rawBonus;
    // Alaska's report has a known gap where flights often show Status Points = 0 — flag
    // these with a suggested value (equal to flight points) instead of trusting the 0.
    const needsReview = isFlight && rawStatus === 0;
    return {
      date: normalizeDateToISO(row.date),
      description,
      origin: route ? route.origin : "",
      destination: route ? route.dest : "",
      flightNumber: flightNumber || "",
      fareClass: fareClass || "",
      sign: "earn",
      flightPoints,
      bonusPoints,
      statusPoints: needsReview ? flightPoints : rawStatus,
      statusUnconfirmed: needsReview,
    };
  }

  // Our own custom import/export format (also what "Export data" produces).
  const redeemPoints = num(row.redeempoints);
  const sign = redeemPoints > 0 ? "redeem" : "earn";
  return {
    date: normalizeDateToISO(row.date),
    description: row.description || "Imported activity",
    sign,
    flightPoints: sign === "earn" ? num(row.flightpoints) : 0,
    bonusPoints: sign === "earn" ? num(row.bonuspoints) : 0,
    statusPoints: num(row.statuspoints),
    redeemPoints: sign === "redeem" ? redeemPoints : 0,
    notes: row.notes || "",
  };
}

function txDedupeKey(t) {
  return [t.date, t.description, t.flightPoints, t.bonusPoints, t.statusPoints, t.redeemPoints].join("|");
}

// Where a trip was headed: it starts at the first leg's origin, and the destination is the
// airport you stayed at longest (the farthest one breaks a tie). A round trip then reads
// ITO to CTS rather than ITO to ITO. `legs` must be in date order.
function tripEndpoints(legs) {
  if (legs.length === 0) return { from: null, to: null };
  const from = legs[0].from;
  let to = legs[0].to;
  let best = [-1, -1];
  legs.forEach((l, i) => {
    if (l.to === from) return;
    const next = legs[i + 1];
    const days =
      next && isValidISODate(l.date) && isValidISODate(next.date) ? (new Date(next.date) - new Date(l.date)) / 86400000 : 0;
    const score = [days, airportDistance(from, l.to)];
    if (score[0] > best[0] || (score[0] === best[0] && score[1] > best[1])) {
      best = score;
      to = l.to;
    }
  });
  return { from, to };
}

const legsOf = (items) =>
  items
    .map((t) => ({ t, r: getRoute(t) }))
    .filter(({ r }) => r)
    .map(({ t, r }) => ({ from: r.origin, to: r.dest, date: t.date, id: t.id, seat: t.seat, departs: t.departs, arrives: t.arrives, flight: t.flightNumber }));

// Legs flown on the same day may have been saved in any order, so put each one after the leg
// that landed where it takes off.
function chainLegs(legs) {
  const rest = [...legs];
  const out = [];
  while (rest.length) {
    const day = rest.filter((l) => l.date === rest[0].date);
    const at = out.length ? out[out.length - 1].to : null;
    const arrivals = new Set(day.map((l) => l.to));
    const next = day.find((l) => l.from === at) || day.find((l) => !arrivals.has(l.from)) || day[0];
    out.push(next);
    rest.splice(rest.indexOf(next), 1);
  }
  return out;
}

function fmtDateRange(start, end) {
  if (!start) return "";
  if (!end || start === end) return fmtShortDate(start);
  return monthKey(start) === monthKey(end)
    ? `${fmtShortDate(start)} to ${new Date(end + "T00:00:00").getDate()}`
    : `${fmtShortDate(start)} to ${fmtShortDate(end)}`;
}

function getTierInfo(statusPoints) {
  let current = null;
  for (const t of TIERS) {
    if (statusPoints >= t.threshold) {
      current = t;
    }
  }
  const idx = current ? TIERS.indexOf(current) : -1;
  const next = TIERS[idx + 1] || null;
  // Percent toward the next tier's threshold, measured from zero — not from the current
  // tier's own floor — so e.g. 56,451 of Platinum's 80,000 reads as 71%, not as 41% of the
  // remaining Gold-to-Platinum span.
  const pct = next ? Math.min(100, Math.round((statusPoints / next.threshold) * 100)) : 100;
  return { current, next, pct };
}

function AirportLookup() {
  const [query, setQuery] = useState("");
  const [fromCode, setFromCode] = useState("");
  const [toCode, setToCode] = useState("");
  const results = searchAirports(query);
  const gcmUrl =
    fromCode.trim().length === 3 && toCode.trim().length === 3
      ? `https://www.greatcirclemap.com/?routes=${fromCode.trim().toUpperCase()}-${toCode.trim().toUpperCase()}`
      : null;

  return (
    <div className="add-card compact">
      <div className="field-row">
        <label className="field">
          <span>From</span>
          <input
            value={fromCode}
            onChange={(e) => setFromCode(e.target.value.toUpperCase().slice(0, 3))}
            placeholder="SEA"
            maxLength={3}
          />
        </label>
        <label className="field">
          <span>To</span>
          <input
            value={toCode}
            onChange={(e) => setToCode(e.target.value.toUpperCase().slice(0, 3))}
            placeholder="HNL"
            maxLength={3}
          />
        </label>
      </div>
      {gcmUrl ? (
        <a className="btn btn-primary btn-sm" href={gcmUrl} target="_blank" rel="noopener noreferrer">
          <Plane size={14} /> View distance on Great Circle Map
        </a>
      ) : (
        <p className="hint" style={{ margin: 0 }}>
          Enter both 3-letter codes to check the distance on Great Circle Map.
        </p>
      )}

      <div className="search-row">
        <Search size={14} className="search-icon" />
        <input
          type="text"
          className="search-input"
          placeholder="Search airport code or city..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button className="icon-btn tiny" onClick={() => setQuery("")} aria-label="Clear search">
            <X size={14} />
          </button>
        )}
      </div>

      {query.trim() && (
        <div className="airport-results">
          {results.length === 0 ? (
            <p className="empty">No matches for "{query.trim()}".</p>
          ) : (
            results.map(([code, city]) => (
              <div className="airport-result" key={code}>
                <span className="airport-code">{code}</span>
                <span className="airport-city">{city}</span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function AvatarCircle({ user, size = 40 }) {
  const initial = (user?.fullName || user?.email || "?").trim().charAt(0).toUpperCase();
  return user?.avatarUrl ? (
    <img src={user.avatarUrl} alt="" className="avatar-img" style={{ width: size, height: size }} />
  ) : (
    <div className="avatar-fallback" style={{ width: size, height: size, fontSize: size * 0.42 }}>
      {initial}
    </div>
  );
}

// ---------- storage ----------
// Reads throw when the server can't be reached. Treating a failed read as "no data" would
// let the next save overwrite everything with an empty list.
async function readJSON(key, fallback) {
  const res = await window.storage.get(key, false);
  return res ? JSON.parse(res.value) : fallback;
}
const loadTx = () => readJSON("atmos-transactions", []);
async function saveTx(tx) {
  try {
    await window.storage.set("atmos-transactions", JSON.stringify(tx), false);
  } catch {
    /* best effort */
  }
}
async function loadGoals() {
  const goals = await readJSON("atmos-goals", null);
  if (goals) return goals;
  // Migrate a previously-saved single goal into the new list-based format, once.
  const single = await readJSON("atmos-goal", null);
  if (!single) return [];
  const migrated = [{ id: "migrated", ...single }];
  await saveGoals(migrated);
  return migrated;
}
async function saveGoals(goals) {
  try {
    await window.storage.set("atmos-goals", JSON.stringify(goals), false);
  } catch {
    /* best effort */
  }
}
const loadOpeningBalance = () => readJSON("atmos-opening-balance", null);
async function saveOpeningBalance(ob) {
  try {
    await window.storage.set("atmos-opening-balance", JSON.stringify(ob), false);
  } catch {
    /* best effort */
  }
}
const loadLifetimeStart = () => readJSON("atmos-lifetime-start", null);
async function saveLifetimeStart(ls) {
  try {
    await window.storage.set("atmos-lifetime-start", JSON.stringify(ls), false);
  } catch {
    /* best effort */
  }
}
const loadEarnMethod = async () => validMethod(await readJSON("atmos-earn-method", "distance"));
async function saveEarnMethod(m) {
  try {
    await window.storage.set("atmos-earn-method", JSON.stringify(m), false);
  } catch {
    /* best effort */
  }
}
const loadPerks = async () => ({ ...emptyPerks, ...(await readJSON("atmos-perks", emptyPerks)) });
async function savePerks(perks) {
  try {
    return await window.storage.set("atmos-perks", JSON.stringify(perks), false);
  } catch {
    return null;
  }
}
const loadPrograms = () => readJSON("atmos-programs", []);
const loadMain = () => readJSON("atmos-main-program", "atmos");
// Flights that earn with another program have no Atmos points to check, so they're flown once the
// day has passed.
const settle = (list) => {
  const today = todayISO();
  return list.some((t) => t.program && t.planned && t.date < today) ? list.map((t) => (t.program && t.planned && t.date < today ? { ...t, planned: false } : t)) : list;
};
const loadRoutes = () => readJSON("atmos-route-miles", {});
async function saveRoutes(routes) {
  try {
    await window.storage.set("atmos-route-miles", JSON.stringify(routes), false);
  } catch {
    /* best effort */
  }
}
const loadTrips = () => readJSON("atmos-trips", []);
async function saveTrips(trips) {
  try {
    await window.storage.set("atmos-trips", JSON.stringify(trips), false);
  } catch {
    /* best effort */
  }
}
const loadCredits = () => readJSON("atmos-credits", []);
async function saveCredits(credits) {
  try {
    await window.storage.set("atmos-credits", JSON.stringify(credits), false);
  } catch {
    /* best effort */
  }
}
const loadDismissedSuggestions = () => readJSON("atmos-dismissed-trip-suggestions", []);
async function saveDismissedSuggestions(list) {
  try {
    await window.storage.set("atmos-dismissed-trip-suggestions", JSON.stringify(list), false);
  } catch {
    /* best effort */
  }
}
async function loadTimestamp(key) {
  try {
    const res = await window.storage.get(key, false);
    return res ? res.value : null;
  } catch {
    return null;
  }
}
async function saveTimestamp(key, iso) {
  try {
    await window.storage.set(key, iso, false);
  } catch {
    /* best effort */
  }
}

const noop = async () => {
  // eslint-disable-next-line no-console
  console.warn("This action isn't available in this preview — it only works once deployed with Supabase auth.");
};

export default function AtmosTracker({
  user = { email: "you@example.com", fullName: "You", avatarUrl: null },
  onSignOut = noop,
  onDeleteAccount = noop,
  onUpdateProfile = noop,
  onChangePassword = noop,
  onUploadAvatar = noop,
}) {
  const [loaded, setLoaded] = useState(false);
  const [transactions, setTransactions] = useState([]);
  const [goals, setGoals] = useState([]);
  const [openingBalance, setOpeningBalance] = useState(null);
  const [lifetimeStart, setLifetimeStart] = useState(null);
  const [routes, setRoutes] = useState({}); // miles for every route flown, see learnRoutes
  const [earnMethod, setEarnMethod] = useState("distance"); // how flights earn from 2027 on
  const [trips, setTrips] = useState([]);
  const [credits, setCredits] = useState([]);
  const [programs, setPrograms] = useState([]);
  const persistPrograms = (next) => {
    setPrograms(next);
    window.storage.set("atmos-programs", JSON.stringify(next), false).catch(() => {});
  };
  const [mainId, setMainId] = useState("atmos");
  const main = mainOf(programs, mainId); // null means Atmos
  const persistMain = (id) => {
    setMainId(id);
    setPeekAtmos(false);
    window.storage.set("atmos-main-program", JSON.stringify(id), false).catch(() => {});
  };
  const [peekAtmos, setPeekAtmos] = useState(false); // looking at Atmos status while another program is the main one
  const [perks, setPerks] = useState(emptyPerks);
  const persistPerks = async (next) => {
    const before = perks;
    setPerks(next);
    if (!(await savePerks(next))) {
      setPerks(before);
      showToast("That didn't save. Check your connection and try again.");
    }
  };
  const [dismissedSuggestions, setDismissedSuggestions] = useState([]);
  const [lastImportAt, setLastImportAt] = useState(null);
  const [theme, setTheme] = useState("dark");
  const [, setDay] = useState(todayISO);
  const [palette, setPalette] = useState(cachedPalette);
  const [lastExportAt, setLastExportAt] = useState(null);
  const [activityView, setActivityView] = useState("trip"); // 'trip' | 'date'
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [groupingSuggestion, setGroupingSuggestion] = useState(null); // chain being named, or 'selection'
  const [lastDeleted, setLastDeleted] = useState(null); // { tx, timeoutId }
  const [adding, setAdding] = useState(false); // the single-entry form, for card points and bonuses
  const [welcome, setWelcome] = useState(false); // first-time setup, for an account with nothing in it
  const [home, setHome] = useState("");
  const [offlineSince, setOfflineSince] = useState(null); // when the copy on screen was saved, if it is one
  const [editingPlan, setEditingPlan] = useState(null); // a hotel, car or event: { tripId, plan, mail, notice }
  const [viewing, setViewing] = useState(null); // a receipt open full screen: { tripId, id }
  const [allCosts, setAllCosts] = useState(false);
  const [quick, setQuick] = useState(false); // the short form for points that aren't from a flight
  const [building, setBuilding] = useState(null); // the trip form: null, or { tripId, mail }
  const [inbox, setInbox] = useState([]); // forwarded trip emails waiting to be looked over
  const refreshInbox = async () => {
    const mails = MAIL_DOMAIN ? await loadInbox() : null;
    if (mails) setInbox(mails);
  };
  const dropMail = (mail) => {
    setInbox((prev) => prev.filter((m) => m.key !== mail.key));
    removeMail(mail.key);
  };
  const [editingTxId, setEditingTxId] = useState(null);
  const [expandedTxId, setExpandedTxId] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [dismissedReminders, setDismissedReminders] = useState(() => new Set());
  const [pullDisplay, setPullDisplay] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const pullDistance = useRef(0);
  const pullActive = useRef(false);
  const touchStartY = useRef(0);
  const [collapsedYears, setCollapsedYears] = useState(() => new Set());
  const [collapsedMonths, setCollapsedMonths] = useState(() => new Set());
  const [importResult, setImportResult] = useState(null);
  const [tab, setTab] = useState("home"); // 'home' | 'trips' | 'status'
  const [openTripId, setOpenTripId] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  const returnScroll = useRef(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeModal, setActiveModal] = useState(null); // 'profile' | 'password' | 'import' | 'opening' | 'goal' | null
  const fileInputRef = useRef(null);
  const hasSeededCollapse = useRef(false);

  const loadAll = async () => {
    setLoadError(false);
    try {
      const [tx, g, ob, ls, tr, ds, li, le, cr, th, em, rm, pk, pl, op, mp] = await Promise.all([
        loadTx(),
        loadGoals(),
        loadOpeningBalance(),
        loadLifetimeStart(),
        loadTrips(),
        loadDismissedSuggestions(),
        loadTimestamp("atmos-last-import"),
        loadTimestamp("atmos-last-export"),
        loadCredits(),
        loadTimestamp("atmos-theme"),
        loadEarnMethod(),
        loadRoutes(),
        loadPerks(),
        loadTimestamp("atmos-palette"),
        loadPrograms(),
        loadMain(),
      ]);
      const { migrated, changed } = migrateFlightFields(tx);
      setTransactions(settle(migrated));
      if (changed) saveTx(migrated);
      setGoals(g);
      setOpeningBalance(ob);
      setLifetimeStart(ls);
      setEarnMethod(em);
      setPerks(pk);
      setPrograms(op);
      setMainId(mp);
      const learned = learnRoutes(rm, migrated);
      setRoutes(learned);
      if (learned !== rm) saveRoutes(learned);
      setTrips(tr);
      setDismissedSuggestions(ds);
      setLastImportAt(li);
      setLastExportAt(le);
      if (th === "light" || th === "dark") setTheme(th);
      if (pl) {
        setPalette(paletteById(pl).id);
        cachePalette(paletteById(pl).id);
      }

      // One-time migration: any trip still carrying the old inline credit fields gets a real
      // Credit record instead, linked back to the trip that issued it. Safe to run every load
      // since it checks for an existing match first.
      let migratedCredits = cr;
      const newCredits = [];
      tr.forEach((trip) => {
        if (!trip.creditCertificate) return;
        const alreadyMigrated = cr.some(
          (c) => c.issuedFromTripId === trip.id && c.certificateNumber === trip.creditCertificate
        );
        if (!alreadyMigrated) {
          newCredits.push({
            id: uid(),
            issuedFromTripId: trip.id,
            certificateNumber: trip.creditCertificate,
            amount: trip.creditAmount || 0,
            expirationDate: trip.creditExpiration || "",
            used: false,
            usedDate: "",
            usedOnTripId: "",
          });
        }
      });
      if (newCredits.length > 0) {
        migratedCredits = [...cr, ...newCredits];
        saveCredits(migratedCredits);
      }
      setCredits(migratedCredits);

      const start = await readJSON("atmos-start", null);
      setHome(start?.home || "");
      setWelcome(!start && !tx.length && !tr.length && !ob && !ls);
      setLoaded(true);
    } catch {
      setLoadError(true);
    }
  };
  useEffect(() => {
    loadAll();
    refreshInbox();
    // Coming back from the email app is just when a forwarded trip is likely to be waiting.
    const onShow = () => {
      if (document.visibilityState !== "visible") return;
      setDay(todayISO()); // redraws when the date has changed since it was last open
      refreshInbox();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, []);

  // Without a connection the app shows the copy saved on this device. It looks for the account again
  // when the connection returns, when you come back to the app, and every half minute.
  const reconnect = useRef(null);
  reconnect.current = async () => {
    if (staleSince() === null || isOffline()) return;
    await loadAll();
    await Promise.all(staleKeys().map((k) => window.storage.get(k).catch(() => {})));
    refreshInbox();
  };
  const notSaved = useRef(null);
  notSaved.current = async () => {
    showToast(staleSince() !== null || isOffline() ? "You're offline, so that wasn't saved" : "That didn't save. Please try again");
    await doRefresh(); // back to what's really saved
  };
  useEffect(() => {
    const status = () => setOfflineSince(staleSince());
    const again = () => document.visibilityState === "visible" && reconnect.current();
    const failed = () => notSaved.current();
    status();
    window.addEventListener("atmos-connection", status);
    window.addEventListener("atmos-not-saved", failed);
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", again);
    const timer = setInterval(again, 30000);
    return () => {
      window.removeEventListener("atmos-connection", status);
      window.removeEventListener("atmos-not-saved", failed);
      window.removeEventListener("online", again);
      document.removeEventListener("visibilitychange", again);
      clearInterval(timer);
    };
  }, []);

  // The page behind the app follows the theme too, including the phone's status bar.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.palette = palette;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", paletteById(palette).bar[theme === "light" ? 1 : 0]);
  }, [theme, palette]);

  // Default to only the current year expanded — once, the first time data is available.
  useEffect(() => {
    if (loaded && !hasSeededCollapse.current) {
      hasSeededCollapse.current = true;
      const thisYear = new Date().getFullYear();
      setCollapsedYears((prev) => {
        const years = new Set(prev);
        transactions.forEach((t) => {
          if (isValidISODate(t.date)) {
            const y = yearOf(t.date);
            if (y !== thisYear) years.add(y);
          }
        });
        return years;
      });
    }
  }, [loaded, transactions]);

  const doRefresh = async () => {
    refreshInbox();
    let fresh;
    try {
      fresh = await Promise.all([
        loadTx(),
        loadGoals(),
        loadOpeningBalance(),
        loadLifetimeStart(),
        loadTrips(),
        loadDismissedSuggestions(),
        loadCredits(),
        loadEarnMethod(),
        loadRoutes(),
        loadPerks(),
        loadPrograms(),
        loadMain(),
      ]);
    } catch {
      showToast("Couldn't refresh. Check your connection.");
      return;
    }
    const [tx, g, ob, ls, tr, ds, cr, em, rm, pk, op, mp] = fresh;
    const { migrated: migratedTx } = migrateFlightFields(tx);
    setTransactions(settle(migratedTx));
    setGoals(g);
    setOpeningBalance(ob);
    setLifetimeStart(ls);
    setEarnMethod(em);
    setPerks(pk);
    setPrograms(op);
    setMainId(mp);
    setRoutes(learnRoutes(rm, migratedTx));
    setTrips(tr);
    setDismissedSuggestions(ds);
    setCredits(cr);
    if ("serviceWorker" in navigator) {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) await reg.update();
      } catch {
        /* no service worker in this context (e.g. Claude preview) — fine to ignore */
      }
    }
  };

  // Pull-to-refresh: only engages when already scrolled to the very top, so it never
  // fights with normal scrolling further down the page.
  useEffect(() => {
    const PULL_THRESHOLD = 64;
    const onTouchStart = (e) => {
      const inOverlay = e.target.closest?.(".sheet, .modal-backdrop, .menu-backdrop");
      if (window.scrollY <= 0 && !refreshing && !inOverlay && document.querySelector(".board-main")) {
        touchStartY.current = e.touches[0].clientY;
        pullActive.current = true;
      } else {
        pullActive.current = false;
      }
    };
    const onTouchMove = (e) => {
      if (!pullActive.current) return;
      const delta = e.touches[0].clientY - touchStartY.current;
      if (delta > 0 && window.scrollY <= 0) {
        const damped = Math.min(delta * 0.5, 90);
        pullDistance.current = damped;
        setPullDisplay(damped);
        if (delta > 10 && e.cancelable) e.preventDefault();
      } else {
        pullActive.current = false;
        pullDistance.current = 0;
        setPullDisplay(0);
      }
    };
    const onTouchEnd = async () => {
      if (!pullActive.current) return;
      pullActive.current = false;
      if (pullDistance.current > PULL_THRESHOLD) {
        setRefreshing(true);
        setPullDisplay(50);
        await doRefresh();
        setRefreshing(false);
      }
      pullDistance.current = 0;
      setPullDisplay(0);
    };
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("touchend", onTouchEnd);
    return () => {
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
    };
  }, [refreshing]);

  const showToast = (message) => {
    clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = setTimeout(() => setToast(null), 3000);
  };
  const goTab = (next) => {
    setTab(next);
    setPeekAtmos(false);
    setOpenTripId(null);
    exitSelectMode();
    window.scrollTo(0, 0);
  };
  const openTrip = (id) => {
    returnScroll.current = window.scrollY;
    setExpandedTxId(null);
    setOpenTripId(id);
    window.scrollTo(0, 0);
  };
  const closeTrip = () => {
    setOpenTripId(null);
    requestAnimationFrame(() => window.scrollTo(0, returnScroll.current));
  };

  const persistTx = (next) => {
    setTransactions(next);
    saveTx(next);
    persistRoutes(learnRoutes(routes, next));
  };
  const persistRoutes = (next) => {
    if (next === routes) return;
    setRoutes(next);
    saveRoutes(next);
  };
  const setRoute = (id, miles) => {
    const { [id]: _, ...rest } = routes;
    persistRoutes(miles ? { ...rest, [id]: { miles, from: "you" } } : learnRoutes(rest, transactions));
    showToast(miles ? "Miles saved" : "Back to your flights' miles");
  };
  const deleteTxWithUndo = (tx) => {
    if (lastDeleted?.timeoutId) clearTimeout(lastDeleted.timeoutId);
    persistTx(transactions.filter((x) => x.id !== tx.id));
    const timeoutId = setTimeout(() => setLastDeleted(null), 6000);
    setLastDeleted({ tx, timeoutId });
  };
  const undoDelete = () => {
    if (!lastDeleted) return;
    if (lastDeleted.timeoutId) clearTimeout(lastDeleted.timeoutId);
    persistTx([...transactions, lastDeleted.tx]);
    setLastDeleted(null);
  };
  const persistGoals = (next) => {
    setGoals(next);
    saveGoals(next);
  };
  const addGoal = (g) => persistGoals([...goals, { id: uid(), ...g }]);
  const updateGoal = (id, g) => persistGoals(goals.map((x) => (x.id === id ? { id, ...g } : x)));
  const deleteGoal = (id) => persistGoals(goals.filter((x) => x.id !== id));
  // Saves what someone new told us. `null` means they skipped it. Either way it isn't shown again.
  const finishWelcome = (start, next) => {
    if (start?.program) {
      persistPrograms([...programs, start.program]);
      persistMain(start.program.id);
    }
    window.storage.set("atmos-start", JSON.stringify({ home: start?.home || "", at: todayISO() }), false).catch(() => {});
    if (start) {
      setHome(start.home);
      if (start.opening) persistOpening(start.opening);
      if (start.lifetime) persistLifetimeStart(start.lifetime);
      if (start.entries.length) persistTx([...transactions, ...start.entries.map((t) => ({ id: uid(), ...t }))]);
    }
    setWelcome(false);
    if (next === "trip") setBuilding({ tripId: "new" });
  };
  const persistOpening = (next) => {
    setOpeningBalance(next);
    saveOpeningBalance(next);
  };
  const changeEarnMethod = (next) => {
    setEarnMethod(next);
    saveEarnMethod(next);
    persistTx(repriceBooked(next, earnMethod, transactions, trips, routes));
    setActiveModal(null);
    showToast(`Now estimating by ${METHODS[next].name.toLowerCase()}`);
  };
  const persistLifetimeStart = (next) => {
    setLifetimeStart(next);
    saveLifetimeStart(next);
  };
  // The latest trips, for work that finishes later, like a receipt uploading.
  const tripsNow = useRef(trips);
  tripsNow.current = trips;
  const persistTrips = (next) => {
    tripsNow.current = next;
    setTrips(next);
    saveTrips(next);
  };
  const persistDismissedSuggestions = (next) => {
    setDismissedSuggestions(next);
    saveDismissedSuggestions(next);
  };

  const assignTxToTrip = (txIds, tripId) => {
    const idSet = new Set(txIds);
    persistTx(transactions.map((t) => (idSet.has(t.id) ? { ...t, tripId } : t)));
  };

  const createTripAndAssign = (name, txIds) => {
    const trip = { id: uid(), name: name.trim() || "Untitled trip" };
    persistTrips([...trips, trip]);
    assignTxToTrip(txIds, trip.id);
  };

  // A forwarded email opens in the flight form, or in the hotel and car form if that's what it is.
  const openMail = (mail) => {
    const found = planFromEmail(mail, today, parseTripEmail(mail.text, today).legs.length > 0);
    if (!found) return setBuilding({ tripId: "new", mail });
    const again = mergePlan(found.plan, trips);
    const kind = found.plan.type === "car" ? "rental car" : "hotel";
    const missing = found.missing;
    let notice = `This looks like a ${kind}, but its dates couldn't be read. Fill in what you need.`;
    if (again) notice = `You already have this ${kind}. Check what changed, then save.`;
    else if (missing) notice = missing.length ? `Read from your email. It didn't show ${missing.join(" or ")}, so add that if you have it.` : "Read from your email. Check it, then save.";
    return setEditingPlan({ tripId: again?.tripId || tripForPlan(found.plan, tripViews), plan: again?.plan || found.plan, mail, notice });
  };

  const updateTrip = (id, patch) => {
    persistTrips(trips.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };

  // Changes the list of receipts on one expense: the flights, or a hotel, car or other plan.
  const changeReceipts = (tripId, expenseId, change) =>
    persistTrips(
      tripsNow.current.map((t) => {
        if (t.id !== tripId) return t;
        if (expenseId === "flights") return { ...t, receipts: change(t.receipts || []) };
        return { ...t, plans: (t.plans || []).map((p) => (p.id === expenseId ? { ...p, receipts: change(p.receipts || []) } : p)) };
      })
    );
  const addReceipts = async (tripId, expenseId, files) => {
    for (const file of files) {
      const receipt = await uploadReceipt(file);
      changeReceipts(tripId, expenseId, (list) => [...list, receipt]);
    }
    showToast(files.length === 1 ? "Receipt added" : `${files.length} receipts added`);
  };
  const replaceReceipt = async (tripId, expenseId, old, file) => {
    const receipt = await uploadReceipt(file);
    changeReceipts(tripId, expenseId, (list) => list.map((r) => (r.id === old.id ? receipt : r)));
    deleteReceipts([old]);
    return receipt;
  };
  const removeReceipt = (tripId, expenseId, receipt) => {
    changeReceipts(tripId, expenseId, (list) => list.filter((r) => r.id !== receipt.id));
    deleteReceipts([receipt]);
  };

  const deleteTrip = (id) => {
    const gone = trips.find((t) => t.id === id);
    if (gone) deleteReceipts(allReceipts(gone).map((x) => x.receipt));
    persistTrips(trips.filter((t) => t.id !== id));
    // Activities that belonged to this trip go back to being ungrouped, not deleted.
    persistTx(transactions.map((t) => (t.tripId === id ? { ...t, tripId: null } : t)));
  };

  const persistCredits = (next) => {
    setCredits(next);
    saveCredits(next);
  };
  const pickPalette = (id) => {
    setPalette(id);
    cachePalette(id);
    saveTimestamp("atmos-palette", id);
  };
  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    saveTimestamp("atmos-theme", next);
  };
  const addCredit = (data) => persistCredits([...credits, { id: uid(), ...data }]);
  const updateCredit = (id, patch) => persistCredits(credits.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  const deleteCredit = (id) => persistCredits(credits.filter((c) => c.id !== id));

  const creditsForTrip = (tripId) => credits.filter((c) => c.issuedFromTripId === tripId);
  const creditsUsedOnTrip = (tripId) => credits.filter((c) => c.used && c.usedOnTripId === tripId);

  const renderUsedCreditChip = (c) => {
    const issuingTrip = trips.find((t) => t.id === c.issuedFromTripId);
    return (
      <span className="trip-tag" key={c.id}>
        Paid via credit {c.certificateNumber}
        {c.amount ? ` ($${c.amount.toLocaleString()})` : ""}
        {issuingTrip ? ` from ${issuingTrip.name}` : ""}
      </span>
    );
  };


  const renderTripCreditChip = (c) => {
    const usedOnTrip = c.usedOnTripId ? trips.find((t) => t.id === c.usedOnTripId) : null;
    return (
      <span className="trip-tag" key={c.id}>
        Credit: {c.certificateNumber}
        {c.amount ? ` ($${c.amount.toLocaleString()})` : ""}
        {c.expirationDate && isValidISODate(c.expirationDate) ? ` \u2013 exp. ${fmtDate(c.expirationDate)}` : ""}
        {c.used
          ? ` \u2013 used${usedOnTrip ? ` on ${usedOnTrip.name}` : ""}${
              c.usedDate && isValidISODate(c.usedDate) ? ` (${fmtDate(c.usedDate)})` : ""
            }`
          : " \u2013 available"}
      </span>
    );
  };

  // The entry form can also name a new trip and record what the trip cost. Both belong to the
  // trip rather than the flight, so they're saved there and stripped off the entry.
  const resolveTripField = (tx) => {
    const { __newTripName, __tripPatch, ...entry } = tx;
    if (__newTripName) {
      const trip = { id: uid(), name: __newTripName, ...__tripPatch };
      persistTrips([...trips, trip]);
      return { ...entry, tripId: trip.id };
    }
    if (__tripPatch && entry.tripId) updateTrip(entry.tripId, __tripPatch);
    return entry;
  };

  const dismissSuggestion = (chain) => {
    persistDismissedSuggestions([...dismissedSuggestions, chainSignature(chain)]);
  };

  const toggleSelected = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedIds(new Set());
  };

  const toggleYear = (year) => {
    setCollapsedYears((prev) => {
      const next = new Set(prev);
      if (next.has(year)) next.delete(year);
      else next.add(year);
      return next;
    });
  };
  const toggleMonth = (key) => {
    setCollapsedMonths((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleImportFile = (file) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const rows = parseCSV(String(reader.result));
        if (rows.length === 0) {
          setImportResult({
            added: 0,
            skipped: 0,
            error: "No rows found — check the file has a header row plus at least one data row.",
          });
          return;
        }
        const existingKeys = new Set(transactions.map(txDedupeKey));
        let added = 0;
        let skipped = 0;
        let noDate = 0;
        let badDate = 0;
        let flagged = 0;
        const newTx = [];
        const rowsKeys = [];
        for (const row of rows) {
          if (row.date === undefined) {
            // The "date" column itself wasn't found — almost always a header-naming
            // mismatch (or a BOM that slipped through), not a per-row problem.
            noDate++;
            continue;
          }
          const tx = csvRowToTx(row);
          if (!tx.date) {
            noDate++;
            continue;
          }
          if (!isValidISODate(tx.date)) {
            badDate++;
            // Still imported — it'll show up under "Unknown date" so it can be fixed
            // in place rather than silently vanishing.
          }
          const key = txDedupeKey(tx);
          rowsKeys.push(key);
          if (existingKeys.has(key)) {
            skipped++;
            continue;
          }
          existingKeys.add(key);
          newTx.push({ id: uid(), ...tx });
        }
        // Flights already here from a trip email or typed in are matched up, not added again.
        const exact = new Set(newTx.length ? rowsKeys : []);
        const found = matchImport(
          newTx,
          transactions.filter((t) => !exact.has(txDedupeKey(t))),
          (t) => ({ origin: getRoute(t)?.origin, dest: getRoute(t)?.dest, ident: getFlightIdent(t) }),
          todayISO()
        );
        added = found.added.length;
        flagged = found.added.filter((t) => t.statusUnconfirmed).length;
        skipped += found.same;
        if (found.added.length || found.changed.length) {
          const changes = new Map(found.changed.map((t) => [t.id, t]));
          persistTx([...transactions.map((t) => changes.get(t.id) || t), ...found.added]);
        }
        setImportResult({ added, skipped, noDate, badDate, flagged, posted: found.posted, differ: found.differ, error: null });
        if (added + found.posted > 0) {
          const now = new Date().toISOString();
          setLastImportAt(now);
          saveTimestamp("atmos-last-import", now);
        }
      } catch (e) {
        setImportResult({ added: 0, skipped: 0, error: "Couldn't read that file as CSV." });
      }
    };
    reader.onerror = () => setImportResult({ added: 0, skipped: 0, error: "Couldn't read that file." });
    reader.readAsText(file);
  };

  // "Planned" entries are upcoming trips logged ahead of time — they never count toward
  // balance, lifetime miles, totals, status, or charts until confirmed as flown.
  // Exception: planned award bookings stay in, since their points left the account at booking; only their status points wait.
  const confirmedTransactions = useMemo(() => transactions.filter((t) => !t.planned || t.sign === "redeem"), [transactions]);
  const plannedTransactions = useMemo(() => transactions.filter((t) => t.planned), [transactions]);
  const reviewTransactions = useMemo(() => transactions.filter((t) => t.statusUnconfirmed && !t.planned), [transactions]);
  const upcomingTotals = useMemo(
    () => ({
      pts: plannedTransactions.reduce((s, t) => s + (t.sign === "redeem" ? 0 : pointsDelta(t)), 0),
      sp: plannedTransactions.reduce((s, t) => s + (t.statusPoints || 0), 0),
    }),
    [plannedTransactions]
  );

  const balance = useMemo(
    () => (openingBalance?.amount || 0) + confirmedTransactions.reduce((s, t) => s + pointsDelta(t), 0),
    [confirmedTransactions, openingBalance]
  );
  // Lifetime miles: see lifetimeMilesOf. Checked against Alaska's own count on December 30, 2026.
  const lifetimeMiles = useMemo(
    () =>
      (lifetimeStart?.amount || 0) +
      confirmedTransactions.reduce((s, t) => s + lifetimeMilesOf(t, earnMethod, routes), 0),
    [confirmedTransactions, lifetimeStart, earnMethod, routes]
  );
  const millionMilerPct = Math.min(100, Math.round((lifetimeMiles / MILLION_MILER) * 100));
  const millionMilerRemaining = Math.max(0, MILLION_MILER - lifetimeMiles);
  const millionMilerReached = lifetimeMiles >= MILLION_MILER;
  const yearNow = new Date().getFullYear();

  const availableYears = useMemo(() => {
    const years = new Set([yearNow]);
    confirmedTransactions.forEach((t) => {
      if (isValidISODate(t.date)) years.add(yearOf(t.date));
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [confirmedTransactions, yearNow]);

  const [viewYear, setViewYear] = useState(yearNow);
  // Status points from flights that are booked but not flown, which don't count yet.
  const bookedStatusIn = (year) =>
    plannedTransactions.filter((t) => !t.program && isValidISODate(t.date) && yearOf(t.date) === year).reduce((s, t) => s + (t.statusPoints || 0), 0);
  // Left open over New Year's: move on to the new year, unless an older one was being looked at.
  const shownYear = useRef(yearNow);
  useEffect(() => {
    const before = shownYear.current;
    shownYear.current = yearNow;
    if (before !== yearNow) setViewYear((v) => (v === before ? yearNow : v));
  }, [yearNow]);

  const statusForViewYear = useMemo(
    () =>
      viewYear === "all"
        ? confirmedTransactions.reduce((s, t) => s + statusDelta(t), 0)
        : confirmedTransactions
            .filter((t) => isValidISODate(t.date) && yearOf(t.date) === viewYear)
            .reduce((s, t) => s + statusDelta(t), 0),
    [confirmedTransactions, viewYear]
  );
  const tierInfo = getTierInfo(statusForViewYear);

  // Projections: based on your average points/status per flight, how many more flights
  // like that until you hit your goal or the next tier.
  const flightEntries = useMemo(
    () => confirmedTransactions.filter((t) => t.sign !== "redeem" && (t.flightPoints || 0) > 0),
    [confirmedTransactions]
  );
  const avgPointsPerFlight = flightEntries.length
    ? Math.round(
        flightEntries.reduce((s, t) => s + (t.flightPoints || 0) + (t.bonusPoints || 0) + (t.nonStatusPoints || 0), 0) /
          flightEntries.length
      )
    : 0;
  const yearFlightEntries = useMemo(
    () => flightEntries.filter((t) => isValidISODate(t.date) && yearOf(t.date) === yearNow),
    [flightEntries, yearNow]
  );
  const avgStatusPerFlightThisYear = yearFlightEntries.length
    ? Math.round(yearFlightEntries.reduce((s, t) => s + (t.statusPoints || 0), 0) / yearFlightEntries.length)
    : 0;

  const flightsToReachGoal = (goalAmount) => {
    const remaining = Math.max(0, goalAmount - balance);
    return remaining > 0 && avgPointsPerFlight > 0 ? Math.ceil(remaining / avgPointsPerFlight) : null;
  };

  const statusNeededForNextTier = tierInfo.next ? Math.max(0, tierInfo.next.threshold - statusForViewYear) : 0;
  const flightsToNextTier =
    viewYear === yearNow && tierInfo.next && statusNeededForNextTier > 0 && avgStatusPerFlightThisYear > 0
      ? Math.ceil(statusNeededForNextTier / avgStatusPerFlightThisYear)
      : null;

  // Reminders (shown regardless of which year is selected, and regardless of tab) — these
  // always look at the actual current calendar year, not whatever year the person happens
  // to be browsing.
  const statusThisYearAlways = useMemo(
    () =>
      confirmedTransactions
        .filter((t) => isValidISODate(t.date) && yearOf(t.date) === yearNow)
        .reduce((s, t) => s + statusDelta(t), 0),
    [confirmedTransactions, yearNow]
  );
  const tierInfoThisYear = getTierInfo(statusThisYearAlways);
  const remainingToNextTierThisYear = tierInfoThisYear.next ? tierInfoThisYear.next.threshold - statusThisYearAlways : 0;
  const closeToNextTier =
    tierInfoThisYear.next && remainingToNextTierThisYear > 0 && remainingToNextTierThisYear <= Math.round(tierInfoThisYear.next.threshold * 0.1);

  // Status lasts through January 31, two years after the year it was earned in. So last year's
  // tier still counts all of this year, and in January the one from the year before does too.
  const tierRank = (t) => (t ? TIERS.indexOf(t) : -1);
  const tierEarnedIn = (y) =>
    getTierInfo(
      confirmedTransactions
        .filter((t) => isValidISODate(t.date) && yearOf(t.date) === y)
        .reduce((s, t) => s + statusDelta(t), 0)
    ).current;
  const monthNow = new Date().getMonth();
  const lastTier = tierEarnedIn(yearNow - 1);
  const olderTier = monthNow === 0 ? tierEarnedIn(yearNow - 2) : null;
  const held = [
    { tier: tierInfoThisYear.current, year: yearNow },
    { tier: lastTier, year: yearNow - 1 },
    { tier: olderTier, year: yearNow - 2 },
  ].reduce((a, b) => (tierRank(b.tier) > tierRank(a.tier) ? b : a));
  const heldTier = held.tier;
  const heldFromBefore = !!heldTier && held.year < yearNow;
  // From December on, warn when a better tier is about to run out.
  const ending =
    monthNow === 11 && tierRank(lastTier) > tierRank(tierInfoThisYear.current)
      ? { tier: lastTier, year: yearNow - 1, after: tierInfoThisYear.current }
      : monthNow === 0 && heldFromBefore && held.year === yearNow - 2
      ? { tier: olderTier, year: yearNow - 2, after: tierRank(lastTier) > tierRank(tierInfoThisYear.current) ? lastTier : tierInfoThisYear.current }
      : null;

  const invalidCount = useMemo(
    () => confirmedTransactions.filter((t) => !isValidISODate(t.date)).length,
    [confirmedTransactions]
  );

  const sorted = [...confirmedTransactions].sort((a, b) => (a.date < b.date ? -1 : 1));
  const pointsChart = useMemo(() => {
    const valid = sorted.filter((t) => isValidISODate(t.date));
    const asOf = openingBalance?.amount && isValidISODate(openingBalance.asOf) ? openingBalance.asOf : null;
    const monthly = toMonthlySeries(valid, pointsDelta, {
      start: openingBalance?.amount || 0,
      from: asOf && monthKey(asOf),
      year: viewYear,
    });
    if (monthly[0]?.key !== "start" && openingBalance?.amount && (viewYear === "all" || (asOf && yearOf(asOf) === viewYear)))
      return [{ key: "start", label: "Start", value: openingBalance.amount }, ...monthly];
    return monthly;
  }, [sorted, openingBalance, viewYear]);

  const statusChart = useMemo(() => {
    const items = sorted.filter((t) => isValidISODate(t.date) && (viewYear === "all" || yearOf(t.date) === viewYear));
    if (items.length === 0) return [];
    return toMonthlySeries(items, statusDelta, { year: viewYear, from: viewYear === "all" ? undefined : `${viewYear}-01` });
  }, [sorted, viewYear]);

  const totals = useMemo(() => {
    const earned = confirmedTransactions.filter(
      (t) => t.sign !== "redeem" && (viewYear === "all" || (isValidISODate(t.date) && yearOf(t.date) === viewYear))
    );
    return {
      flight: earned.reduce((s, t) => s + (t.flightPoints || 0), 0),
      bonus: earned.reduce((s, t) => s + (t.bonusPoints || 0) + (t.nonStatusPoints || 0), 0),
      status: confirmedTransactions
        .filter((t) => viewYear === "all" || (isValidISODate(t.date) && yearOf(t.date) === viewYear))
        .reduce((s, t) => s + statusDelta(t), 0),
    };
  }, [confirmedTransactions, viewYear]);

  const yearSummary = useMemo(() => {
    if (viewYear === "all") return null;
    const entries = flightEntries.filter((t) => isValidISODate(t.date) && yearOf(t.date) === viewYear);
    const points = totals.flight + totals.bonus;
    return {
      flights: entries.length,
      points,
      status: totals.status,
      tier: tierInfo.current,
      topRoute: topRouteFromEntries(entries),
      flightPct: points > 0 ? Math.round((totals.flight / points) * 100) : 0,
      bonusPct: points > 0 ? Math.round((totals.bonus / points) * 100) : 0,
    };
  }, [viewYear, flightEntries, totals, tierInfo]);

  const prevYearSummary = useMemo(() => {
    if (viewYear === "all") return null;
    const prevYear = viewYear - 1;
    const prevEntries = flightEntries.filter((t) => isValidISODate(t.date) && yearOf(t.date) === prevYear);
    const prevAll = confirmedTransactions.filter((t) => isValidISODate(t.date) && yearOf(t.date) === prevYear);
    const prevFlight = prevAll.reduce((s, t) => s + (t.sign === "earn" ? t.flightPoints || 0 : 0), 0);
    const prevBonus = prevAll.reduce((s, t) => s + (t.sign === "earn" ? (t.bonusPoints || 0) + (t.nonStatusPoints || 0) : 0), 0);
    const prevStatus = prevAll.reduce((s, t) => s + statusDelta(t), 0);
    return {
      flights: prevEntries.length,
      points: prevFlight + prevBonus,
      status: prevStatus,
      tier: getTierInfo(prevStatus).current,
    };
  }, [viewYear, flightEntries, confirmedTransactions]);

  const yoyDelta = (current, prev) => {
    if (prev == null) return null;
    const diff = current - prev;
    if (diff === 0) return <span className="review-stat-delta">Same as {viewYear - 1}</span>;
    const up = diff > 0;
    return (
      <span className={`review-stat-delta ${up ? "delta-up" : "delta-down"}`}>
        {up ? "\u25b2" : "\u25bc"} {Math.abs(diff).toLocaleString()} vs {viewYear - 1}
      </span>
    );
  };

  const tierHistoryByYear = useMemo(() => {
    return availableYears
      .map((year) => {
        const statusSum = confirmedTransactions
          .filter((t) => isValidISODate(t.date) && yearOf(t.date) === year)
          .reduce((s, t) => s + statusDelta(t), 0);
        return { year, tier: getTierInfo(statusSum).current, status: statusSum };
      })
      .sort((a, b) => b.year - a.year);
  }, [availableYears, confirmedTransactions]);

  // Activity grouped by year, then by month, most recent first — each level carries a
  // points/status-points subtotal for its own entries.
function buildYearMonthGroups(source) {
  const byYear = new Map();
  for (const t of source) {
    if (!isValidISODate(t.date)) continue;
    const year = yearOf(t.date);
    const mKey = monthKey(t.date);
    if (!byYear.has(year)) byYear.set(year, new Map());
    const months = byYear.get(year);
    if (!months.has(mKey)) months.set(mKey, { label: monthLabelLong(t.date), items: [], pts: 0, sp: 0 });
    const bucket = months.get(mKey);
    bucket.items.push(t);
    bucket.pts += pointsDelta(t);
    bucket.sp += statusDelta(t);
  }
  const years = Array.from(byYear.keys()).sort((a, b) => b - a);
  return years.map((year) => {
    const months = byYear.get(year);
    const monthKeys = Array.from(months.keys()).sort((a, b) => (a < b ? 1 : -1));
    const monthGroups = monthKeys.map((mk) => {
      const g = months.get(mk);
      return { key: mk, label: g.label, items: g.items.slice().reverse(), pts: g.pts, sp: g.sp };
    });
    const pts = monthGroups.reduce((s, g) => s + g.pts, 0);
    const sp = monthGroups.reduce((s, g) => s + g.sp, 0);
    return { year, months: monthGroups, pts, sp };
  });
}

  const groupedActivity = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const source = q
      ? sorted.filter(
          (t) =>
            (t.description || "").toLowerCase().includes(q) || (t.notes || "").toLowerCase().includes(q)
        )
      : sorted;
    const yearGroups = buildYearMonthGroups(source);
    const invalidItems = q
      ? []
      : confirmedTransactions.filter((t) => !isValidISODate(t.date));
    return { years: yearGroups, invalidItems };
  }, [sorted, confirmedTransactions, searchQuery]);

  // "By trip" view: each trip's own activities, plus everything else grouped by year/month
  // exactly like the "By date" view.
  const tripGroupsData = useMemo(() => {
    return trips
      .map((trip) => {
        const items = sorted.filter((t) => t.tripId === trip.id);
        const pts = items.reduce((s, t) => s + pointsDelta(t), 0);
        const sp = items.reduce((s, t) => s + statusDelta(t), 0);
        const dates = items.filter((t) => isValidISODate(t.date)).map((t) => t.date);
        return {
          trip,
          items: items.slice().reverse(),
          pts,
          sp,
          startDate: dates.length ? dates.reduce((a, b) => (a < b ? a : b)) : null,
          endDate: dates.length ? dates.reduce((a, b) => (a > b ? a : b)) : null,
        };
      })
      .sort((a, b) => (b.startDate || "").localeCompare(a.startDate || ""));
  }, [trips, sorted]);

  // Same grouping, but for upcoming (planned) entries — a trip in progress can have some
  // legs already flown and others still upcoming, so this is intentionally separate from
  // tripGroupsData rather than merged into it.
  // Trip cost by month, split into Work / Personal / Unspecified. Points cost is converted
  // to an estimated dollar value (same rate as the points-valuation estimate) so it can sit
  // on the same axis as actual cash cost. Always month-by-month, same as the Balance and
  // Status charts — when "All time" is selected, the year gets appended to each month label
  // to disambiguate across years.
  const pointsUsedByTrip = useMemo(() => {
    const used = new Map();
    transactions.forEach((t) => {
      if (t.sign === "redeem" && t.tripId) used.set(t.tripId, (used.get(t.tripId) || 0) + (t.redeemPoints || 0));
    });
    return used;
  }, [transactions]);
  // Points a trip cost: the amount typed in on the trip if there is one, otherwise whatever
  // its bookings used. Never both, so the same points aren't counted twice.
  const tripPointsCost = (trip) => trip.costPoints || pointsUsedByTrip.get(trip.id) || 0;

  const plannedTripGroups = useMemo(() => {
    return trips
      .map((trip) => {
        const items = plannedTransactions.filter((t) => t.tripId === trip.id).sort((a, b) => (a.date < b.date ? -1 : 1));
        if (items.length === 0) return null;
        const pts = items.reduce((s, t) => s + pointsDelta(t), 0);
        const sp = items.reduce((s, t) => s + statusDelta(t), 0);
        const dates = items.filter((t) => isValidISODate(t.date)).map((t) => t.date);
        return {
          trip,
          items,
          pts,
          sp,
          startDate: dates.length ? dates.reduce((a, b) => (a < b ? a : b)) : null,
          endDate: dates.length ? dates.reduce((a, b) => (a > b ? a : b)) : null,
        };
      })
      .filter(Boolean)
      .sort((a, b) => (a.startDate || "").localeCompare(b.startDate || ""));
  }, [trips, plannedTransactions]);

  // What trips cost, by the year they start. A trip counts as booked until its first flight is
  // checked off.
  const costChartData = useMemo(() => {
    const map = new Map();
    const add = (tg, booked) => {
      if (!tg.startDate) return;
      const items = costItems(tg.trip, (tg.trip.costCash || 0) + (tripPointsCost(tg.trip) * CENTS_PER_POINT) / 100);
      if (!items.length) return;
      const year = yearOf(tg.startDate);
      if (!map.has(year)) map.set(year, { year, name: String(year), items: [], booked: 0 });
      const entry = map.get(year);
      if (booked) entry.booked += sumCosts(items);
      entry.items.push(...items.map((c) => ({ ...c, booked })));
    };
    // An award booking is in tripGroupsData as soon as its points are spent, before it's flown.
    const flown = tripGroupsData.filter((tg) => tg.items.some((t) => !t.planned));
    const taken = new Set(flown.map((tg) => tg.trip.id));
    flown.forEach((tg) => add(tg, false));
    plannedTripGroups.filter((tg) => !taken.has(tg.trip.id)).forEach((tg) => add(tg, true));
    return Array.from(map.values()).sort((a, b) => b.year - a.year);
  }, [tripGroupsData, plannedTripGroups, pointsUsedByTrip]);
  const recentCosts = costChartData.filter((row) => row.year >= yearNow - 1);
  // With nothing recent, show the older years rather than an empty card.
  const olderCosts = recentCosts.length ? costChartData.length - recentCosts.length : 0;

  const ungroupedPlanned = useMemo(
    () => plannedTransactions.filter((t) => !t.tripId).sort((a, b) => (a.date < b.date ? -1 : 1)),
    [plannedTransactions]
  );

  const ungroupedYearGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base = sorted.filter((t) => !t.tripId);
    const source = q
      ? base.filter(
          (t) => (t.description || "").toLowerCase().includes(q) || (t.notes || "").toLowerCase().includes(q)
        )
      : base;
    return buildYearMonthGroups(source);
  }, [sorted, searchQuery]);

  const tripSuggestions = useMemo(() => {
    const chains = suggestTripChains(confirmedTransactions);
    return chains.filter((c) => !dismissedSuggestions.includes(chainSignature(c)));
  }, [confirmedTransactions, dismissedSuggestions]);

  // Every trip as one card's worth of data: flown and upcoming legs together.
  const tripViews = useMemo(
    () =>
      trips.map((trip) => {
        const byDate = transactions
          .filter((t) => t.tripId === trip.id)
          .sort((a, b) => (a.date || "").localeCompare(b.date || ""));
        const legs = chainLegs(legsOf(byDate));
        const legOrder = new Map(legs.map((l, i) => [l.id, i]));
        const items = byDate
          .slice()
          .sort(
            (a, b) =>
              (a.date || "").localeCompare(b.date || "") || (legOrder.get(a.id) ?? 999) - (legOrder.get(b.id) ?? 999)
          );
        const dates = items.map((t) => t.date).filter(isValidISODate);
        return {
          trip,
          items,
          legs,
          ...tripEndpoints(legs),
          upcoming: items.some((t) => t.planned),
          startDate: dates[0] || null,
          endDate: dates[dates.length - 1] || null,
          pts: items.reduce((s, t) => s + pointsDelta(t), 0),
          sp: items.reduce((s, t) => s + (t.statusUnconfirmed ? 0 : t.statusPoints || 0), 0),
        };
      }),
    [trips, transactions]
  );
  const today = todayISO();
  const upcomingTrips = tripViews
    .filter((v) => v.upcoming)
    .sort((a, b) => (a.startDate || "").localeCompare(b.startDate || ""));
  const pastTrips = tripViews
    .filter((v) => !v.upcoming)
    .sort((a, b) => (b.startDate || "").localeCompare(a.startDate || ""));
  const nextTrip = upcomingTrips.find((v) => (v.endDate || "") >= today) || null;
  const featuredTrip = nextTrip || pastTrips.find((v) => v.startDate) || null;
  const now = Date.now();
  const landed = landedFlights(transactions, now);
  const perkPicks = openPicks(transactions, perks.done, today);
  const activePerks = perks.items.filter((p) => isActive(p, today)).sort(byExpiry);
  const programNudge = programReminder(programs, today);
  const perkNudge = perkReminder(perks, perkPicks, today);
  const landedIds = new Set(landed.map((t) => t.id));
  const short = shortFlights(transactions);
  const replaceTx = (changed) => {
    const byId = new Map(changed.map((t) => [t.id, t]));
    persistTx(transactions.map((t) => byId.get(t.id) || t));
  };
  // On a computer, Trips always has one open beside the list: the one picked, or else the next one.
  const wide = useWide();
  const pickedTrip = tripViews.find((v) => v.trip.id === openTripId) || null;
  const openTripView = pickedTrip || (wide && tab === "trips" ? featuredTrip || tripViews[0] || null : null);

  const yearLegs = useMemo(() => {
    const flown = confirmedTransactions.filter((t) => isValidISODate(t.date));
    const inYear = legsOf(flown.filter((t) => viewYear === "all" || yearOf(t.date) === viewYear));
    return inYear.length ? inYear : legsOf(flown);
  }, [confirmedTransactions, viewYear]);
  const flownIn = (year) => legsOf(transactions.filter((t) => !t.planned && isValidISODate(t.date) && yearOf(t.date) === year)).filter((l) => l.from !== l.to);
  const homeLegs = useMemo(
    () => (featuredTrip ? [...yearLegs, ...featuredTrip.legs] : yearLegs),
    [yearLegs, featuredTrip?.trip.id, transactions]
  );

  // The latest month with anything in it, for the "+9,796 in July" line under the balance.
  const latestMonth = useMemo(() => {
    const dated = confirmedTransactions.filter((t) => !t.program && isValidISODate(t.date) && t.date <= today);
    if (dated.length === 0) return null;
    const key = dated.map((t) => monthKey(t.date)).sort().pop();
    const pts = dated.filter((t) => monthKey(t.date) === key).reduce((s, t) => s + pointsDelta(t), 0);
    return { pts, label: monthLabelLong(`${key}-01`) };
  }, [confirmedTransactions, today]);

  // The latest year with a good run of flights to compare against: last year, early in a new one.
  const flownYear = yearFlightEntries.length >= 6 ? yearNow : yearNow - 1;

  const codesFor = (trip) => ({ confirmation: trip.confirmationCode, ticket: trip.ticketNumber });
  const seatsFor = (v) =>
    v.legs.map((l) => ({
      key: l.id,
      from: l.from,
      to: l.to,
      seat: l.seat,
      leaves: fmtTime(l.departs),
      lands: fmtTime(l.arrives),
      dayShift: flightTimes({ ...l, origin: l.from, destination: l.to })?.days || 0,
    }));
  // The trip hour by hour for the pass on Home and on the trip page. The Trips list keeps the short
  // version, and so does a trip with no times saved.
  const timelineFor = (v) => {
    if (!v.legs.some((l) => l.departs || l.arrives)) return null;
    const flights = v.legs.map((l) => ({ ...l, origin: l.from, destination: l.to, flightNumber: l.flight }));
    return flights.map((f, i) => {
      const times = flightTimes(f);
      const wait = layover(f, flights[i + 1]);
      return {
        key: f.id,
        day:
          isValidISODate(f.date) && f.date !== flights[i - 1]?.date
            ? new Date(f.date + "T00:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })
            : "",
        leaves: fmtTime(f.departs),
        lands: fmtTime(f.arrives),
        from: cityOf(f.origin) || f.origin,
        to: cityOf(f.destination) || f.destination,
        note: [f.flightNumber, times && fmtLength(times.minutes)].filter(Boolean).join(", "),
        dayShift: times?.days || 0,
        seat: f.seat,
        wait: wait ? fmtLength(wait) : "",
      };
    });
  };
  // "Next trip, leaves Jan 5 at 8:29 am". Once you're on the way, it moves on to the next flight.
  const nextTripTag = (v) => {
    const flight = v.items.find((t) => t.planned && t.departs && t.date >= today);
    return flight ? `Next flight ${fmtShortDate(flight.date)}, ${fmtTime(flight.departs)}` : "Next trip";
  };
  // A trip that earns with another program says so in place of its Atmos points.
  const passFacts = (v) => {
    const flights = v.items.filter((t) => t.origin && t.destination);
    const other = flights.length > 0 && flights.every((t) => t.program) && flights[0].program;
    return [
      ...(other
        ? [{ label: "Earns with", value: programName(programs, other) }]
        : [
            { label: v.upcoming ? "Est. points" : "Points", value: v.pts },
            { label: v.upcoming ? "Est. status" : "Status", value: v.sp },
          ]),
      { label: "Flights", value: String(v.legs.length) },
    ];
  };
  const passFor = (v, extra = {}) => (
    <BoardingPass
      key={v.trip.id}
      title={v.trip.name}
      dates={fmtDateRange(v.startDate, v.endDate)}
      from={v.from}
      to={v.to}
      facts={passFacts(v)}
      codes={codesFor(v.trip)}
      seats={seatsFor(v)}
      onClick={() => openTrip(v.trip.id)}
      picked={wide && v === openTripView}
      {...extra}
    />
  );

  const saveEntry = (tx) => {
    const editing = editingTxId && transactions.find((x) => x.id === editingTxId);
    const resolved = resolveTripField(tx);
    if (editing) {
      persistTx(transactions.map((x) => (x.id === editing.id ? { id: editing.id, ...(editing.program ? { program: editing.program } : {}), ...resolved } : x)));
    } else {
      persistTx([...transactions, { id: uid(), ...resolved }]);
    }
    setAdding(false);
    setEditingTxId(null);
    showToast(editing ? "Changes saved" : "Added");
  };

  // Saves everything from the trip form in one go: the trip itself, new flights, changes to
  // upcoming ones, and any upcoming ones that were removed.
  const saveTripForm = ({ tripId, tripPatch, entries, removedIds }) => {
    let id = tripId;
    if (tripId === "new") {
      id = uid();
      persistTrips([...trips, { id, ...tripPatch }]);
    } else if (tripId && Object.keys(tripPatch).length) {
      updateTrip(tripId, tripPatch);
    }
    const changes = new Map(entries.filter((e) => e.id).map((e) => [e.id, e]));
    const removed = new Set(removedIds);
    persistTx([
      ...transactions.filter((t) => !removed.has(t.id)).map((t) => (changes.has(t.id) ? { ...t, ...changes.get(t.id) } : t)),
      ...entries.filter((e) => !e.id).map((e) => ({ ...e, id: uid(), tripId: id || null })),
    ]);
    if (building?.mail) dropMail(building.mail);
    setBuilding(null);
    showToast(tripId === "new" ? "Trip added" : "Saved");
    if (id && id !== openTripId) openTrip(id);
  };

  const tripTags = (trip) => {
    const made = creditsForTrip(trip.id);
    const usedHere = creditsUsedOnTrip(trip.id);
    if (!made.length && !usedHere.length)
      return null;
    return (
      <div className="trip-meta-row">
        {usedHere.map((c) => renderUsedCreditChip(c))}
        {made.map((c) => renderTripCreditChip(c))}
      </div>
    );
  };

  const yearSelect = (
    <select
      className="year-select"
      aria-label="Year"
      value={viewYear}
      onChange={(e) => setViewYear(e.target.value === "all" ? "all" : Number(e.target.value))}
    >
      {availableYears.map((y) => (
        <option key={y} value={y}>
          {y}
        </option>
      ))}
      <option value="all">All time</option>
    </select>
  );
  const menuButton = (
    <button className="round-btn" onClick={() => setMenuOpen(true)} aria-label="Open menu">
      <Menu size={20} strokeWidth={1.8} />
    </button>
  );

  const renderReviewRow = (t) => {
    return (
      <div key={t.id} className="planned-card review-card">
        <div className="tx-date">{fmtDate(t.date)}</div>
        <div className="planned-desc">{rowTitle(t)}</div>
        <div className="planned-est">
          Alaska's export showed 0 status points for this flight. We suggest{" "}
          <strong className="pos">{t.statusPoints.toLocaleString()} status points</strong>, the same as its flight points.
        </div>
        <div className="expanded-actions">
          <button
            className="btn btn-ghost btn-sm expanded-btn"
            onClick={() => {
              setEditingTxId(t.id);
            }}
          >
            <Pencil size={14} /> Edit
          </button>
          <button
            className="btn btn-primary btn-sm expanded-btn"
            onClick={() =>
              persistTx(transactions.map((x) => (x.id === t.id ? { ...x, statusUnconfirmed: false } : x)))
            }
          >
            <Check size={16} /> Confirm
          </button>
        </div>
      </div>
    );
  };

  const renderPlannedRow = (t, before) => {
    const total = pointsDelta(t);
    const sp = t.statusPoints || 0;
    const wait = layover(before, t);
    return (
      <React.Fragment key={t.id}>
      {wait && (
        <p className="layover">
          {fmtLength(wait)} in {cityOf(t.origin)}
        </p>
      )}
      <div className="planned-card">
        <div className="planned-top">
        <div className="planned-main">
        <div className="tx-date">{fmtDate(t.date)}</div>
        <div className="planned-desc">{rowTitle(t, false)}</div>
        {timesLine(t) && <div className="planned-times">{timesLine(t)}</div>}
        {t.program ? (
          <div className="planned-est">Earns with {programName(programs, t.program)}</div>
        ) : (
        <div className="planned-est">
          Est.{" "}
          <strong className={total >= 0 ? "pos" : "neg"}>
            {total >= 0 ? "+" : ""}
            {total.toLocaleString()} points
          </strong>
          {sp ? `, +${sp.toLocaleString()} status` : null}
        </div>
        )}
        </div>
        {t.seat && (
          <div className="planned-seat">
            <span>Seat</span>
            <strong>{t.seat}</strong>
          </div>
        )}
        </div>
        {isValidISODate(t.date) && !landedIds.has(t.id) && !openTripView && (
          <button
            className="link-btn"
            onClick={() => downloadTextFile(`trip-${t.date}.ics`, buildICS([t], trips.find((x) => x.id === t.tripId)), "text/calendar")}
          >
            <Plus size={13} /> Add to calendar
          </button>
        )}
        <div className="expanded-actions">
          <button
            className="btn btn-ghost btn-sm expanded-btn"
            onClick={() => {
              setEditingTxId(t.id);
            }}
          >
            <Pencil size={14} /> Edit
          </button>
          <button
            className="btn btn-primary btn-sm expanded-btn"
            onClick={() =>
              landedIds.has(t.id)
                ? setActiveModal("pointsCheck")
                : persistTx(transactions.map((x) => (x.id === t.id ? { ...x, planned: false } : x)))
            }
          >
            <Check size={16} /> {landedIds.has(t.id) ? "Check points" : "I flew it"}
          </button>
          <button
            className="btn btn-ghost btn-sm expanded-btn danger-text"
            onClick={() => persistTx(transactions.filter((x) => x.id !== t.id))}
          >
            <Trash2 size={14} /> Delete
          </button>
        </div>
      </div>
      </React.Fragment>
    );
  };

  const renderYearGroups = (yearGroups, isSearching) => (
    <>
      {yearGroups.map((yg) => {
        const yearExpanded = isSearching || !collapsedYears.has(yg.year);
        return (
          <div className="year-group" key={yg.year}>
            <button
              className="group-heading year-heading"
              onClick={() => toggleYear(yg.year)}
              aria-expanded={yearExpanded}
            >
              <span className="group-heading-left">
                <ChevronDown size={14} className={`chevron ${yearExpanded ? "" : "collapsed"}`} />
                {yg.year}
              </span>
              <span className="group-subtotal">
                {fmtSigned(yg.pts)} pts, {fmtSigned(yg.sp)} status
              </span>
            </button>
            {yearExpanded &&
              yg.months.map((mg) => {
                const monthExpanded = isSearching || !collapsedMonths.has(mg.key);
                return (
                  <div className="month-group" key={mg.key}>
                    <button
                      className="group-heading month-heading"
                      onClick={() => toggleMonth(mg.key)}
                      aria-expanded={monthExpanded}
                    >
                      <span className="group-heading-left">
                        <ChevronDown size={12} className={`chevron ${monthExpanded ? "" : "collapsed"}`} />
                        {mg.label}
                      </span>
                      <span className="group-subtotal">
                        {fmtSigned(mg.pts)} pts, {fmtSigned(mg.sp)} status
                      </span>
                    </button>
                    {monthExpanded && <div className="log-list">{mg.items.map((t) => renderActivityRow(t))}</div>}
                  </div>
                );
              })}
          </div>
        );
      })}
    </>
  );

  const renderActivityRow = (t) => {
    return (
      <ActivityRow
        key={t.id}
        t={t}
        expanded={expandedTxId === t.id}
        onToggleExpand={() => setExpandedTxId(expandedTxId === t.id ? null : t.id)}
        onEdit={() => {
          setExpandedTxId(null);
          setEditingTxId(t.id);
        }}
        onDelete={() => {
          deleteTxWithUndo(t);
          setExpandedTxId(null);
        }}
        selectMode={selectMode}
        selected={selectedIds.has(t.id)}
        onToggleSelect={() => toggleSelected(t.id)}
      />
    );
  };

  const HOME_PAD = { top: 84, bottom: 86, left: 34, right: 40 };
  const homePad = useMemo(() => (wide ? { ...HOME_PAD, top: 44, right: 70, bottom: 44, left: 400 } : HOME_PAD), [wide]);
  const tripPad = useMemo(() => ({ top: 88, bottom: 92, left: 48, right: 48 }), []);
  const query = searchQuery.trim().toLowerCase();
  const matchesQuery = (v) =>
    !query ||
    v.trip.name.toLowerCase().includes(query) ||
    v.items.some((t) => `${t.description || ""} ${t.notes || ""}`.toLowerCase().includes(query));
  const pastByYear = [];
  pastTrips.filter(matchesQuery).forEach((v) => {
    const year = v.startDate ? yearOf(v.startDate) : "No date";
    const last = pastByYear[pastByYear.length - 1];
    if (last && last.year === year) last.trips.push(v);
    else pastByYear.push({ year, trips: [v] });
  });
  const editingTx = editingTxId ? transactions.find((t) => t.id === editingTxId) : null;

  const offlineNote = offlineSince !== null && (
    <div className="reminder-banner offline-note" role="status">
      <CloudOff size={20} />
      <span>
        <strong>You're offline</strong>
        <span className="muted">
          Showing what was saved {fmtShortDate(localDay(offlineSince))} at{" "}
          {new Date(offlineSince).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}. You can make changes once you're back online.
        </span>
      </span>
    </div>
  );
  const homeScreen = (
    <>
      <div className="hero">
        <RouteMap
          legs={homeLegs}
          highlight={featuredTrip ? featuredTrip.legs : undefined}
          height={wide ? 380 : 310}
          pad={homePad}
          label="Map of your flights"
        />
        <header className="hero-head">
          <span className="wordmark">Kōlea</span>
          {menuButton}
        </header>
        {main ? (
          <ProgramHero program={main} today={today} fmt={fmtShortDate} onEdit={() => setActiveModal("mainProgram")} />
        ) : (
        <div className="hero-points">
          <span className="label">Atmos points</span>
          <h1 className="big-number">{balance.toLocaleString()}</h1>
          <div className="hero-sub">
            <span>
              Worth about{" "}
              <strong>${((balance * CENTS_PER_POINT) / 100).toLocaleString(undefined, { maximumFractionDigits: 0 })}</strong>
            </span>
            {!!latestMonth?.pts && (
              <span>
                <em>{fmtSigned(latestMonth.pts)}</em> in {latestMonth.label}
              </span>
            )}
          </div>
        </div>
        )}
      </div>

      <div className={main ? "stack home-grid other-main" : "stack home-grid"}>
        <div className="group group-top">
        {offlineNote}
        {programNudge && !dismissedReminders.has(programNudge.id) && (
          <div className="reminder-banner mail-banner">
            <button onClick={() => setActiveModal("programs")}>
              <Layers size={20} />
              <span>
                <strong>Your {programNudge.program.name} points expire {fmtShortDate(programNudge.date)}</strong>
                <span className="muted">{programNudge.program.balance.toLocaleString()} points</span>
              </span>
            </button>
            <button className="icon-btn" onClick={() => setDismissedReminders((prev) => new Set(prev).add(programNudge.id))} aria-label="Dismiss reminder">
              <X size={16} />
            </button>
          </div>
        )}
        {perkNudge && !dismissedReminders.has(perkNudge.id) && (
          <div className="reminder-banner mail-banner">
            <button onClick={() => setActiveModal("perks")}>
              <Gift size={20} />
              <span>
                <strong>
                  {perkNudge.perk
                    ? `${left(perkNudge.perk)} ${perkNudge.perk.name} left, use by ${fmtShortDate(perkNudge.date)}`
                    : `Pick your ${perkNudge.pick.at.toLocaleString()} milestone perk${perkNudge.pick.pick > 1 ? "s" : ""}`}
                </strong>
                {perkNudge.pick && <span className="muted">By about {fmtShortDate(perkNudge.date)}, on alaskaair.com</span>}
              </span>
            </button>
            <button
              className="icon-btn"
              onClick={() => setDismissedReminders((prev) => new Set(prev).add(perkNudge.id))}
              aria-label="Dismiss"
            >
              <X size={16} />
            </button>
          </div>
        )}
        {!main && ending && !dismissedReminders.has("expiring") && (
          <div className="reminder-banner">
            <span>
              Your {ending.tier.name} benefits end {statusEnds(ending.year)}. After that you have{" "}
              {ending.after ? ending.after.name : "no tier yet"}.
            </span>
            <button
              className="icon-btn"
              onClick={() => setDismissedReminders((prev) => new Set(prev).add("expiring"))}
              aria-label="Dismiss"
            >
              <X size={16} />
            </button>
          </div>
        )}
        {!main && closeToNextTier && !dismissedReminders.has("close-tier") && (
          <div className="reminder-banner">
            <span>
              Just {remainingToNextTierThisYear.toLocaleString()} status points from{" "}
              <strong>{tierInfoThisYear.next.name}</strong> this year!
            </span>
            <button
              className="icon-btn"
              onClick={() => setDismissedReminders((prev) => new Set(prev).add("close-tier"))}
              aria-label="Dismiss"
            >
              <X size={16} />
            </button>
          </div>
        )}
        {inbox.map((m) => (
          <div className="reminder-banner mail-banner" key={m.key}>
            <button onClick={() => openMail(m)}>
              <Mail size={20} />
              <span>
                <strong>Trip email to look over</strong>
                <span className="muted">{mailTitle(m)}</span>
              </span>
            </button>
            <button
              className="icon-btn"
              onClick={() => window.confirm("Remove this email from the app without adding the trip?") && dropMail(m)}
              aria-label={`Remove ${mailTitle(m)}`}
            >
              <X size={16} />
            </button>
          </div>
        ))}
        {landed.length + short.length > 0 && (
          <button className="reminder-banner" onClick={() => setActiveModal("pointsCheck")}>
            <span>
              {landed.length > 0
                ? `Did your points post? ${landed.length === 1 ? "1 flight" : `${landed.length} flights`} to check.`
                : `${short.length === 1 ? "1 flight" : `${short.length} flights`} came up short on points.`}
            </span>
            <ChevronRight size={18} />
          </button>
        )}
        {reviewTransactions.length > 0 && (
          <button className="reminder-banner" onClick={() => goTab("trips")}>
            <span>
              {reviewTransactions.length === 1
                ? "1 flight needs its status points confirmed."
                : `${reviewTransactions.length} flights need their status points confirmed.`}
            </span>
            <ChevronRight size={18} />
          </button>
        )}

        </div>
        <div className="group group-side">
        {main ? (
          <ProgramTierCard program={main} yearNow={yearNow} today={today} fmt={fmtDate} onOpen={() => goTab("status")} />
        ) : (
        <button className="card tier-card" onClick={() => goTab("status")}>
          <TierGauge value={statusThisYearAlways} booked={bookedStatusIn(yearNow)} tiers={TIERS} compact />
          <span className="tier-card-text">
            <span className="display-md">{heldTier ? heldTier.name : "No tier yet"}</span>
            <span className="muted">
              {heldFromBefore ? (
                <>
                  <strong className="num">{(heldTier.threshold - statusThisYearAlways).toLocaleString()}</strong> to keep it for{" "}
                  {yearNow + 1}
                </>
              ) : tierInfoThisYear.next ? (
                <>
                  <strong className="num">{remainingToNextTierThisYear.toLocaleString()}</strong> to{" "}
                  {tierInfoThisYear.next.name}
                </>
              ) : (
                "Top tier reached"
              )}
            </span>
            {bookedStatusIn(yearNow) > 0 && <span className="muted tier-booked">{bookedStatusIn(yearNow).toLocaleString()} booked, not flown yet</span>}
          </span>
        </button>
        )}

        {featuredTrip ? (
          passFor(featuredTrip, { solid: true, timeline: timelineFor(featuredTrip), tag: nextTrip ? nextTripTag(featuredTrip) : null })
        ) : (
          <div className="card empty-card">
            <span className="display-sm">{transactions.length ? "No trips yet" : "Add your first trip"}</span>
            <p className="muted">
              {transactions.some((t) => t.origin)
                ? "Group your flights into a trip and it shows up here as a boarding pass."
                : `${wide ? "Use Add a trip" : "Tap the plus button"} to add your flights. A trip shows up here as a boarding pass.`}
            </p>
            {!transactions.length && !main && (
              <button className="btn btn-primary" onClick={() => setActiveModal("import")}>
                <Upload size={16} /> Import CSV
              </button>
            )}
          </div>
        )}

        </div>
        <div className="group group-main">
        {main && <AtmosCard balance={balance} status={heldTier?.name} onOpen={() => setActiveModal("programs")} />}
        {!main && (
          <>
        <div className="section-head">
          <h2>{viewYear === "all" ? "All time" : `Your ${viewYear}`}</h2>
          {yearSelect}
        </div>

        <div className="card">
          {pointsChart.length > 1 && (
            <Trend
              label="Points balance"
              data={pointsChart}
              action={
                viewYear !== "all" && (
                  <button className="link-btn" onClick={() => setActiveModal("yearReview")}>
                    Year in review
                  </button>
                )
              }
            />
          )}
          <div className={`stat-grid ${pointsChart.length > 1 ? "stat-grid-ruled" : ""}`}>
            <span className="stat">
              <span>Flight points</span>
              <strong>{totals.flight.toLocaleString()}</strong>
            </span>
            <span className="stat">
              <span>Bonus points</span>
              <strong>{totals.bonus.toLocaleString()}</strong>
            </span>
            <span className="stat">
              <span>Status points</span>
              <strong>{totals.status.toLocaleString()}</strong>
            </span>
            {openingBalance?.amount ? (
              <span className="stat">
                <span>Beginning balance</span>
                <strong>{openingBalance.amount.toLocaleString()}</strong>
              </span>
            ) : null}
          </div>
          <button className="link-btn statement-link" onClick={() => setActiveModal("statement")}>
            See your statement <ChevronRight size={16} />
          </button>
        </div>

        {goals.map((g) => {
          const pct = Math.max(0, Math.min(100, Math.round((balance / g.amount) * 100)));
          const remainingFlights = flightsToReachGoal(g.amount);
          return (
            <div className="card" key={g.id}>
              <div className="card-head">
                <span className="display-sm">{g.label || "Savings goal"}</span>
                <button className="link-btn" onClick={() => setActiveModal(`goal-edit-${g.id}`)}>
                  Edit
                </button>
              </div>
              <div className="figure-row">
                <strong className="num">{balance.toLocaleString()}</strong>
                <span className="muted">of {g.amount.toLocaleString()} points</span>
              </div>
              <div className="bar">
                <div style={{ width: `${pct}%` }} />
              </div>
              {remainingFlights ? (
                <p className="hint">
                  About {remainingFlights.toLocaleString()} more flight{remainingFlights === 1 ? "" : "s"} at your average of{" "}
                  {avgPointsPerFlight.toLocaleString()} points each.
                </p>
              ) : balance >= g.amount ? (
                <p className="hint">You have enough for this one.</p>
              ) : null}
            </div>
          );
        })}

        <button className="card" onClick={() => setActiveModal("lifetime")}>
          <span className="card-head">
            <span>Lifetime miles</span>
            <span className="muted">{millionMilerReached ? "Million Miler" : "Million Miler goal"}</span>
          </span>
          <span className="figure-row">
            <strong className="num">{lifetimeMiles.toLocaleString()}</strong>
            <span className="muted">{millionMilerReached ? "Reached" : `${millionMilerRemaining.toLocaleString()} to go`}</span>
          </span>
          <span className="bar">
            <span style={{ width: `${millionMilerPct}%` }} />
          </span>
        </button>
          </>
        )}

        </div>
        <div className="group group-more">
        {costChartData.length > 0 && (
          <div className="card">
            <div className="card-head">
              <span>Trip costs</span>
              <span className="muted">By year</span>
            </div>
            {(allCosts || !olderCosts ? costChartData : recentCosts).map((row) => {
                const groups = byGroup(row.items);
                const paid = [...byPayer(row.items.filter((c) => !c.booked)), ...(row.booked ? [["Booked", row.booked]] : [])];
                return (
                  <div className="cost-year" key={row.name}>
                    <div className="figure-row">
                      <span>{row.name}</span>
                      <strong className="num num-sm">${Math.round(sumCosts(row.items)).toLocaleString()}</strong>
                    </div>
                    <div className="split-bar">
                      {groups.map((g) => (
                        <div key={g.id} className={`cost-${g.id}`} style={{ flexGrow: g.amount }} />
                      ))}
                    </div>
                    <div className="cost-groups">
                      {groups.map((g) => (
                        <span key={g.id}>
                          <i className={`cost-${g.id}`} />
                          {g.name}
                          <b>${Math.round(g.amount).toLocaleString()}</b>
                        </span>
                      ))}
                    </div>
                    <p className="hint">{paid.map(([name, v]) => `${name} $${Math.round(v).toLocaleString()}`).join(", ")}</p>
                  </div>
                );
              })}
            <p className="hint">Points you spent are counted at about 1.4 cents each.</p>
            {olderCosts > 0 && (
              <button className="link-btn cost-more" onClick={() => setAllCosts(!allCosts)}>
                {allCosts ? "Show recent years" : "Show all years"}
              </button>
            )}
          </div>
        )}
        </div>
      </div>
    </>
  );

  const calendarFlights = openTripView
    ? openTripView.items.filter((t) => t.planned && isValidISODate(t.date) && t.date >= today && !landedIds.has(t.id))
    : [];
  const tripScreen = openTripView && (
    <>
      <div className={openTripView.legs.length ? "trip-hero" : "trip-hero trip-hero-plain"}>
        {openTripView.legs.length > 0 && (
          <RouteMap legs={openTripView.legs} height={300} pad={tripPad} label={`Map of ${openTripView.trip.name}`} />
        )}
        <header className="hero-head">
          <button className="round-btn" onClick={closeTrip} aria-label="Back">
            <ArrowLeft size={20} strokeWidth={1.8} />
          </button>
          {menuButton}
        </header>
      </div>
      <div className="stack">
        {offlineNote}
        <div className="trip-title">
          <h1>{openTripView.trip.name}</h1>
          <span className="muted">
            {openTripView.startDate
              ? `${fmtDateRange(openTripView.startDate, openTripView.endDate)}, ${yearOf(openTripView.endDate)}`
              : "No dates yet"}
          </span>
        </div>
        <BoardingPass
          solid
          codes={codesFor(openTripView.trip)}
          seats={seatsFor(openTripView)}
          timeline={timelineFor(openTripView)}
          from={openTripView.from}
          to={openTripView.to}
          facts={passFacts(openTripView)}
        />
        <TripCosts
          trip={openTripView.trip}
          points={tripPointsCost(openTripView.trip)}
          money={fmtMoney}
          onFlights={() => setActiveModal(`trip-edit-${openTripView.trip.id}`)}
          receipts={{ count: allReceipts(openTripView.trip).length, missing: expensesOf(openTripView.trip).filter(needsReceipt).length }}
          onReceipts={() => setActiveModal(`receipts-${openTripView.trip.id}`)}
        />
        <PlanList
          trip={openTripView.trip}
          money={fmtMoney}
          onAdd={() => setEditingPlan({ tripId: openTripView.trip.id })}
          onEdit={(plan) => setEditingPlan({ tripId: openTripView.trip.id, plan })}
          receipts={(plan) => (
            <ReceiptStrip
              expense={{ name: plan.name, receipts: plan.receipts || [] }}
              onAdd={(files) => addReceipts(openTripView.trip.id, plan.id, files)}
              onOpen={(r) => setViewing({ tripId: openTripView.trip.id, id: r.id })}
            />
          )}
        />
        {tripTags(openTripView.trip)}
        <div className="btn-row">
          <button className="btn btn-ghost" onClick={() => setActiveModal(`trip-edit-${openTripView.trip.id}`)}>
            <Pencil size={16} /> Edit
          </button>
          <button className="btn btn-ghost" onClick={() => setBuilding({ tripId: openTripView.trip.id })}>
            <Plus size={16} /> Flight
          </button>
          <button className="btn btn-ghost" onClick={() => setActiveModal(`credit-new-${openTripView.trip.id}`)}>
            <CreditCard size={16} /> Credit
          </button>
          {openTripView.legs.length > 0 && (
            <button className="btn btn-ghost" onClick={() => setActiveModal(`report-${openTripView.trip.id}`)}>
              <FileText size={16} /> Report
            </button>
          )}
        </div>
        {openTripView.upcoming && openTripView.items.some((t) => t.planned && !t.program) && <p className="hint">Upcoming flights count toward your totals once you check that the points posted.</p>}
        {calendarFlights.length > 0 && (
          <button
            className="btn btn-ghost"
            onClick={() => downloadTextFile("trip.ics", buildICS(calendarFlights, openTripView.trip), "text/calendar")}
          >
            <CalendarPlus size={16} /> Add trip to calendar
          </button>
        )}
        {openTripView.items.filter((t) => t.planned).map((t, i, list) => renderPlannedRow(t, list[i - 1]))}
        {openTripView.items.some((t) => !t.planned) && (
          <div className="log-list">{openTripView.items.filter((t) => !t.planned).map((t) => renderActivityRow(t))}</div>
        )}
        {openTripView.items.length === 0 && (
          <p className="empty">Nothing in this trip yet. Add a flight and choose this trip, or group flights from By date.</p>
        )}
      </div>
    </>
  );

  const tripsScreen = (
    <div className="stack stack-top">
      <div className="screen-head">
        <h1>Trips</h1>
        <div className="head-actions">
          {transactions.length > 0 && (
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => {
                if (selectMode) exitSelectMode();
                else {
                  setActivityView("date");
                  setSelectMode(true);
                }
              }}
            >
              {selectMode ? "Cancel" : "Select"}
            </button>
          )}
          {menuButton}
        </div>
      </div>
      {offlineNote}

      <div className="segmented">
        <button
          aria-pressed={activityView === "trip"}
          onClick={() => {
            exitSelectMode();
            setActivityView("trip");
          }}
        >
          By trip
        </button>
        <button aria-pressed={activityView === "date"} onClick={() => setActivityView("date")}>
          By date
        </button>
      </div>

      <div className="search-row">
        <Search size={18} className="search-icon" />
        <input
          type="text"
          className="search-input"
          aria-label="Search trips, flights or notes"
          placeholder="Search trips, flights or notes"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        {searchQuery && (
          <button className="icon-btn" onClick={() => setSearchQuery("")} aria-label="Clear search">
            <X size={18} />
          </button>
        )}
      </div>

      {selectMode && (
        <div className="selection-bar">
          {groupingSuggestion === "selection" ? (
            <TripGroupEditor
              trips={trips}
              itemCount={selectedIds.size}
              onAssignExisting={(tripId) => {
                assignTxToTrip(Array.from(selectedIds), tripId);
                setGroupingSuggestion(null);
                exitSelectMode();
              }}
              onCreateNew={(name) => {
                createTripAndAssign(name, Array.from(selectedIds));
                setGroupingSuggestion(null);
                exitSelectMode();
              }}
              onCancel={() => setGroupingSuggestion(null)}
            />
          ) : (
            <>
              <span>{selectedIds.size ? `${selectedIds.size.toLocaleString()} selected` : "Tap the flights to group"}</span>
              <button
                className="btn btn-primary btn-sm"
                disabled={selectedIds.size === 0}
                onClick={() => setGroupingSuggestion("selection")}
              >
                Group into trip
              </button>
            </>
          )}
        </div>
      )}

      {!query && !selectMode && reviewTransactions.length > 0 && (
        <>
          <div className="section-head">
            <h2>Needs review</h2>
            <span className="muted">Status not counted yet</span>
          </div>
          {reviewTransactions
            .slice()
            .sort((a, b) => (a.date < b.date ? -1 : 1))
            .map((t) => renderReviewRow(t))}
        </>
      )}

      {invalidCount > 0 && (
        <div className="reminder-banner">
          <span>
            {invalidCount.toLocaleString()} {invalidCount === 1 ? "entry has" : "entries have"} an unreadable date and won't
            show up in the charts.
          </span>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => persistTx(transactions.filter((t) => isValidISODate(t.date)))}
          >
            Remove {invalidCount === 1 ? "it" : "them"}
          </button>
        </div>
      )}

      {activityView === "trip" ? (
        <>
          {upcomingTrips.filter(matchesQuery).length + (query ? 0 : ungroupedPlanned.length) > 0 && (
            <div className="section-head">
              <h2>Upcoming</h2>
              <span className="muted">
                {fmtSigned(upcomingTotals.pts)} points, {fmtSigned(upcomingTotals.sp)} status
              </span>
            </div>
          )}
          {upcomingTrips
            .filter(matchesQuery)
            .map((v) =>
              passFor(v, {
                solid: v === nextTrip,
                tag: (v.endDate || "") < today ? "Confirm you flew" : null,
              })
            )}
          {!query && ungroupedPlanned.map((t) => renderPlannedRow(t))}
          {pastByYear.map((g) => (
            <React.Fragment key={g.year}>
              <div className="section-head">
                <h2>{g.year}</h2>
                <span className="muted">
                  {g.trips.length} {g.trips.length === 1 ? "trip" : "trips"}
                </span>
              </div>
              {g.trips.map((v) => passFor(v, { solid: !nextTrip && v === featuredTrip }))}
            </React.Fragment>
          ))}
          {!query && tripSuggestions.length > 0 && (
            <>
              <div className="section-head">
                <h2>Suggested trips</h2>
              </div>
              {tripSuggestions.map((chain) => (
                <div className="card" key={chainSignature(chain)}>
                  {groupingSuggestion === chainSignature(chain) ? (
                    <TripGroupEditor
                      trips={trips}
                      itemCount={chain.items.length}
                      onAssignExisting={(tripId) => {
                        assignTxToTrip(
                          chain.items.map((i) => i.id),
                          tripId
                        );
                        setGroupingSuggestion(null);
                      }}
                      onCreateNew={(name) => {
                        createTripAndAssign(
                          name,
                          chain.items.map((i) => i.id)
                        );
                        setGroupingSuggestion(null);
                      }}
                      onCancel={() => setGroupingSuggestion(null)}
                    />
                  ) : (
                    <>
                      <span>
                        <strong>{suggestedTripName(chain)}</strong>,{" "}
                        {chain.items.length.toLocaleString()} flights
                      </span>
                      <div className="btn-row">
                        <button
                          className="btn btn-primary btn-sm"
                          onClick={() => setGroupingSuggestion(chainSignature(chain))}
                        >
                          Group
                        </button>
                        <button className="btn btn-ghost btn-sm" onClick={() => dismissSuggestion(chain)}>
                          Dismiss
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </>
          )}
          {ungroupedYearGroups.length > 0 && (
            <>
              <div className="section-head">
                <h2>Not in a trip</h2>
              </div>
              <div className="activity-groups">{renderYearGroups(ungroupedYearGroups, !!query)}</div>
            </>
          )}
          {transactions.length === 0 && trips.length === 0 && (
            <p className="empty">No activity yet. {wide ? "Use Add a trip" : "Tap the plus button"} to log a flight, card bonus or points you used.</p>
          )}
          {query && tripViews.filter(matchesQuery).length === 0 && ungroupedYearGroups.length === 0 && (
            <p className="empty">Nothing matches "{searchQuery.trim()}".</p>
          )}
        </>
      ) : (
        <>
          {!query && !selectMode && plannedTransactions.length > 0 && (
            <div className="year-group">
              <button
                className="group-heading year-heading"
                onClick={() => toggleYear("upcoming")}
                aria-expanded={!collapsedYears.has("upcoming")}
              >
                <span className="group-heading-left">
                  <ChevronDown size={18} className={`chevron ${collapsedYears.has("upcoming") ? "collapsed" : ""}`} />
                  Upcoming
                </span>
                <span className="group-subtotal">
                  {fmtSigned(upcomingTotals.pts)} pts, {fmtSigned(upcomingTotals.sp)} status
                </span>
              </button>
              {!collapsedYears.has("upcoming") &&
                plannedTransactions
                  .slice()
                  .sort((a, b) => (a.date < b.date ? -1 : 1))
                  .map((t) => renderPlannedRow(t))}
            </div>
          )}
          {groupedActivity.invalidItems.length > 0 && (
            <div className="year-group">
              <button
                className="group-heading year-heading"
                onClick={() => toggleYear("invalid")}
                aria-expanded={!collapsedYears.has("invalid")}
              >
                <span className="group-heading-left">
                  <ChevronDown size={18} className={`chevron ${collapsedYears.has("invalid") ? "collapsed" : ""}`} />
                  Unknown date
                </span>
              </button>
              {!collapsedYears.has("invalid") && (
                <div className="log-list">{groupedActivity.invalidItems.map((t) => renderActivityRow(t))}</div>
              )}
            </div>
          )}
          <div className="activity-groups">{renderYearGroups(groupedActivity.years, !!query)}</div>
          {transactions.length === 0 && (
            <p className="empty">No activity yet. {wide ? "Use Add a trip" : "Tap the plus button"} to log a flight, card bonus or points you used.</p>
          )}
          {query && groupedActivity.years.length === 0 && <p className="empty">Nothing matches "{searchQuery.trim()}".</p>}
        </>
      )}
    </div>
  );

  const passTier = viewYear === yearNow ? heldTier : tierInfo.current;
  const passYear = viewYear === yearNow ? held.year : viewYear;
  const passEnded = viewYear !== "all" && `${passYear + 2}-01-31` < today;
  // In December the plan is already about next year, since this year's points are nearly done.
  const planYear = monthNow === 11 ? yearNow + 1 : yearNow;
  const plan = planProgress(planYear, transactions);
  const planGoal = defaultGoal(heldTier, plan.earned + plan.booked);
  const planLeft = Math.max(0, planGoal.threshold - plan.earned - plan.booked);
  const milestoneYear = viewYear === "all" ? yearNow : viewYear;
  const nextMilestone = milestonesFor(milestoneYear).find((m) => statusForViewYear < m.at);
  const statusScreen = (
    <div className="stack stack-top status-grid">
      <div className="group group-top">
      <div className="screen-head">
        <h1>{main && peekAtmos ? "Atmos status" : "Status"}</h1>
        <div className="head-actions">
          {(!main || peekAtmos) && yearSelect}
          {menuButton}
        </div>
      </div>
      {offlineNote}

      {main && !peekAtmos && (
        <ProgramStatus program={main} yearNow={yearNow} today={today} fmt={fmtDate} onEdit={() => setActiveModal("mainProgram")} onAtmos={() => { setPeekAtmos(true); window.scrollTo(0, 0); }} />
      )}
      {main && peekAtmos && (
        <button className="btn btn-ghost" onClick={() => setPeekAtmos(false)}>
          <ArrowLeft size={16} /> Back to {main.name}
        </button>
      )}
      </div>
      {(!main || peekAtmos) && (
        <>
      {viewYear === "all" ? (
        <div className="card">
          <span className="muted">Status points, all time</span>
          <strong className="num num-lg">{statusForViewYear.toLocaleString()}</strong>
          <p className="hint">Status points start over every January 1. Pick a year to see your progress through the tiers.</p>
        </div>
      ) : (
        <>
          <div className="group group-main">
          <div className="gauge-wrap">
            <TierGauge value={statusForViewYear} booked={bookedStatusIn(viewYear)} tiers={TIERS} />
            <div className="gauge-text">
              <span className="display-lg">{(viewYear === yearNow ? heldTier : tierInfo.current)?.name || "No tier yet"}</span>
              <strong className="num">{statusForViewYear.toLocaleString()}</strong>
              <span className="muted">status points in {viewYear}</span>
            </div>
          </div>
          {bookedStatusIn(viewYear) > 0 && (
            <p className="gauge-key">
              <i /> {bookedStatusIn(viewYear).toLocaleString()} booked, not flown yet
            </p>
          )}
          {viewYear === yearNow && heldFromBefore && (
            <p className="hint hint-center">
              You still have {heldTier.name} from your {held.year} points, through {statusEnds(held.year)}.
            </p>
          )}
          {flightsToNextTier && (
            <p className="hint hint-center">
              About {flightsToNextTier.toLocaleString()} more flight{flightsToNextTier === 1 ? "" : "s"} to{" "}
              {tierInfo.next.name} at your average of {avgStatusPerFlightThisYear.toLocaleString()} each.
            </p>
          )}
          {viewYear >= yearNow && (
            <button className="card" onClick={() => setActiveModal("planner")}>
              <span className="card-head">
                <span>
                  {heldTier?.name === planGoal.name ? "Keep" : "Reach"} {planGoal.name}
                </span>
                <span className="link-text">
                  Plan it <ChevronRight size={16} />
                </span>
              </span>
              <span className="figure-row">
                <strong className="num">{planLeft.toLocaleString()}</strong>
                <span className="muted">to go in {planYear}</span>
              </span>
              <PlanBar earned={plan.earned} booked={plan.booked} goal={planGoal.threshold} />
              {plan.booked > 0 && <span className="muted">{plan.booked.toLocaleString()} booked, not flown yet</span>}
            </button>
          )}
          </div>
          <div className="group group-side">
          <button className="card" onClick={() => setActiveModal("tierBenefits")}>
            <span className="card-head">
              <span>Your tiers</span>
              <span className="link-text">
                See benefits <ChevronRight size={16} />
              </span>
            </span>
            {TIERS.map((t) => {
              const reached = statusForViewYear >= t.threshold;
              return (
                <span className="tier-row" key={t.name}>
                  <i className={reached ? "tier-dot done" : "tier-dot"} />
                  <span>
                    {t.name} <small>{t.threshold.toLocaleString()}</small>
                  </span>
                  {reached ? (
                    <em>Reached</em>
                  ) : (
                    <strong className="num num-sm">{(t.threshold - statusForViewYear).toLocaleString()} to go</strong>
                  )}
                </span>
              );
            })}
          </button>
          {nextMilestone && (
            <button className="card" onClick={() => setActiveModal("milestones")}>
              <span className="card-head">
                <span>Next milestone</span>
                <span className="link-text">
                  See perks <ChevronRight size={16} />
                </span>
              </span>
              <span className="figure-row">
                <strong className="num">{nextMilestone.at.toLocaleString()}</strong>
                <span className="muted">{(nextMilestone.at - statusForViewYear).toLocaleString()} to go</span>
              </span>
            </button>
          )}
          {viewYear === yearNow && (
            <button className="card" onClick={() => setActiveModal("perks")}>
              <span className="card-head">
                <span>Your perks</span>
                <span className="link-text">
                  {activePerks.length ? "See all" : "Add"} <ChevronRight size={16} />
                </span>
              </span>
              {activePerks.slice(0, 3).map((p) => (
                <span className="tier-row perk-row" key={p.id}>
                  <span>
                    {p.name} {p.expires && <small>by {fmtDate(p.expires)}</small>}
                  </span>
                  <strong className="num num-sm">{left(p)} left</strong>
                </span>
              ))}
              {!activePerks.length && (
                <span className="muted">
                  {perkPicks.length
                    ? `You've reached ${perkPicks.length === 1 ? "a milestone" : `${perkPicks.length} milestones`}. Add what you picked.`
                    : "Keep track of upgrade certificates, lounge passes and when they expire."}
                </span>
              )}
            </button>
          )}
          {passTier && (
            <div className="pass pass-solid">
              <span className="pass-top pass-top-split">
                <span>
                  <span className="pass-fact-label">oneworld alliance</span>
                  <span className="display-md">{passTier.oneworld}</span>
                </span>
                <span className="pass-side">
                  comes with
                  <br />
                  {passTier.name} status
                </span>
              </span>
              <span className="pass-perf" aria-hidden="true" />
              <span className="pass-note">
                {passEnded ? "Lasted" : "Lasts"} through {statusEnds(passYear)}
              </span>
            </div>
          )}
          </div>
        </>
      )}

      {statusChart.length > 1 && (
        <div className="card group-more">
          <Trend
            label="Status points"
            data={statusChart}
            fromZero
            marks={
              viewYear === "all"
                ? []
                : TIERS.filter((t) => t.threshold <= (tierInfo.next?.threshold || Infinity)).map((t) => ({ label: t.name, value: t.threshold }))
            }
            action={<span className="muted">{viewYear === "all" ? "All time" : viewYear}</span>}
          />
        </div>
      )}
        </>
      )}
    </div>
  );

  return (
    <div className={wide ? "app-root wide" : "app-root"}>
      {(pullDisplay > 0 || refreshing) && (
        <div className="pull-indicator" style={{ height: refreshing ? 50 : pullDisplay }}>
          <Loader2
            size={18}
            className={refreshing || pullDisplay > 64 ? "spin" : ""}
            style={refreshing ? undefined : { transform: `rotate(${pullDisplay * 3}deg)` }}
          />
          <span>{refreshing ? "Refreshing\u2026" : pullDisplay > 64 ? "Release to refresh" : "Pull to refresh"}</span>
        </div>
      )}

      {!loaded ? (
        <div className="loading-screen">
          {loadError ? (
            <>
              <span className="display-sm">Couldn't load your points</span>
              <p className="muted">Your data is safe. Check your connection and try again.</p>
              <button className="btn btn-primary" onClick={loadAll}>
                Try again
              </button>
            </>
          ) : (
            <>
              <Loader2 size={22} className="spin" />
              <span className="muted">Loading your points&hellip;</span>
            </>
          )}
        </div>
      ) : (
        <>
          {wide && (
            <SideRail
              user={user}
              avatar={<AvatarCircle user={user} size={36} />}
              current={SHEET_PAGES.find((p) => activeModal?.startsWith(p)) || (activeModal?.startsWith("report-") || pickedTrip ? "trips" : tab)}
              onTab={(next) => {
                setActiveModal(null);
                goTab(next);
              }}
              onAdd={() => setBuilding({ tripId: "new" })}
              onOpen={(id) => setActiveModal(id === "receipts-" ? `receipts-${openTripView?.trip.id || ""}` : id)}
              onMore={() => setMenuOpen(true)}
            />
          )}
          <main className="board-main">
            {wide && (pickedTrip || tab === "trips") ? (
              <div className="trips-split">
                <div className="split-list">{tripsScreen}</div>
                <div className="split-open" key={openTripView?.trip.id}>
                  {tripScreen}
                </div>
              </div>
            ) : openTripView ? tripScreen : tab === "home" ? homeScreen : tab === "trips" ? tripsScreen : statusScreen}
          </main>
          <nav className="tab-bar" aria-label="Main">
            {[
              ["home", "Home"],
              ["trips", "Trips"],
              ["status", "Status"],
            ].map(([key, name]) => (
              <button key={key} aria-current={tab === key ? "page" : undefined} onClick={() => goTab(key)}>
                {name}
              </button>
            ))}
            <button className="add-btn" onClick={() => setBuilding({ tripId: "new" })} aria-label="Add a trip">
              <Plus size={24} strokeWidth={2.4} />
            </button>
          </nav>
        </>
      )}

      {loaded && welcome && <Welcome name={user?.fullName} today={today} onFinish={finishWelcome} />}

      {building && (
        <TripBuilder
          home={home}
          initialTripId={building.tripId}
          initialEmail={building.mail?.text}
          trips={trips}
          transactions={transactions}
          today={today}
          method={earnMethod}
          routes={routes}
          main={main ? main.id : "atmos"}
          programs={programs}
          onSave={saveTripForm}
          onClose={() => setBuilding(null)}
          onOther={() => {
            setBuilding(null);
            if (main) setActiveModal("mainProgram");
            else setQuick(true);
          }}
        />
      )}

      {quick && (
        <QuickPoints
          transactions={transactions}
          balance={balance}
          today={today}
          dateOf={fmtDate}
          onSave={(tx) => {
            setQuick(false);
            saveEntry(tx);
          }}
          onFlight={() => {
            setQuick(false);
            setAdding(true);
          }}
          onClose={() => setQuick(false)}
        />
      )}

      {(adding || editingTx) && (
        <ActivityEditor
          key={editingTx ? editingTx.id : "new"}
          initial={editingTx || undefined}
          trips={trips}
          existingTransactions={transactions}
          method={earnMethod}
          routes={routes}
          onSave={saveEntry}
          onCancel={() => {
            setAdding(false);
            setEditingTxId(null);
          }}
        />
      )}

      {(lastDeleted || toast) && (
        <div className="undo-toast" role="status">
          <span>{lastDeleted ? "Entry deleted" : toast}</span>
          {lastDeleted && (
            <button className="link-btn" onClick={undoDelete}>
              Undo
            </button>
          )}
        </div>
      )}

      {menuOpen && (
        <div className="menu-backdrop" onClick={() => setMenuOpen(false)}>
          <div className="menu-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="menu-user">
              <AvatarCircle user={user} size={44} />
              <div className="menu-user-info">
                <div className="menu-user-name">{user.fullName || "You"}</div>
                <div className="menu-user-email">{user.email}</div>
              </div>
            </div>
            <button
              className="menu-item"
              onClick={() => {
                setActiveModal("profile");
                setMenuOpen(false);
              }}
            >
              <User size={16} /> Profile
            </button>
            <button
              className="menu-item"
              onClick={() => {
                setActiveModal("password");
                setMenuOpen(false);
              }}
            >
              <KeyRound size={16} /> Reset password
            </button>
            <button
              className="menu-item"
              onClick={() => {
                setActiveModal("import");
                setMenuOpen(false);
              }}
            >
              <Upload size={16} /> Import CSV
            </button>
            <button
              className="menu-item"
              onClick={() => {
                setActiveModal("opening");
                setMenuOpen(false);
              }}
            >
              <Sparkles size={16} /> Beginning balance
            </button>
            <button
              className="menu-item"
              onClick={() => {
                setActiveModal("lifetime");
                setMenuOpen(false);
              }}
            >
              <Plane size={16} /> Lifetime miles
            </button>
            <button
              className="menu-item"
              onClick={() => {
                setActiveModal("tierBenefits");
                setMenuOpen(false);
              }}
            >
              <Star size={16} /> Tier benefits
            </button>
            {MAIL_DOMAIN && (
              <button
                className="menu-item"
                onClick={() => {
                  setActiveModal("tripMail");
                  setMenuOpen(false);
                }}
              >
                <Mail size={16} /> Email in a trip
              </button>
            )}
            <button
              className="menu-item"
              onClick={() => {
                setActiveModal("earnMethod");
                setMenuOpen(false);
              }}
            >
              <Route size={16} /> How you earn
            </button>
            <button
              className="menu-item"
              onClick={() => {
                setActiveModal("routes");
                setMenuOpen(false);
              }}
            >
              <Ruler size={16} /> Route miles
            </button>
            <button
              className="menu-item"
              onClick={() => {
                setActiveModal("airportLookup");
                setMenuOpen(false);
              }}
            >
              <MapPin size={16} /> Airport lookup
            </button>
            <button
              className="menu-item"
              onClick={() => {
                setActiveModal("tripHistory");
                setMenuOpen(false);
              }}
            >
              <Briefcase size={16} /> Trip history
            </button>
            <button
              className="menu-item"
              onClick={() => {
                setActiveModal("statement");
                setMenuOpen(false);
              }}
            >
              <ReceiptText size={16} /> Statement
            </button>
            <button
              className="menu-item"
              onClick={() => {
                setActiveModal(`receipts-${openTripId || ""}`);
                setMenuOpen(false);
              }}
            >
              <Receipt size={16} /> Receipts
            </button>
            <button
              className="menu-item"
              onClick={() => {
                setActiveModal("fare");
                setMenuOpen(false);
              }}
            >
              <Scale size={16} /> Points or cash
            </button>
            <button
              className="menu-item"
              onClick={() => {
                setActiveModal("perks");
                setMenuOpen(false);
              }}
            >
              <Gift size={16} /> Your perks
            </button>
            <button
              className="menu-item"
              onClick={() => {
                setActiveModal("programs");
                setMenuOpen(false);
              }}
            >
              <Layers size={16} /> Your programs
            </button>
            <button
              className="menu-item"
              onClick={() => {
                setActiveModal("creditsList");
                setMenuOpen(false);
              }}
            >
              <CreditCard size={16} /> Flight credits
            </button>
            <button
              className="menu-item"
              onClick={() => {
                setActiveModal("dataHealth");
                setMenuOpen(false);
              }}
            >
              <Check size={16} /> Data health
            </button>
            <button
              className="menu-item"
              onClick={() => {
                setActiveModal("goalsList");
                setMenuOpen(false);
              }}
            >
              <Award size={16} /> Redemption goals
            </button>
            <button
              className="menu-item"
              onClick={() => {
                setActiveModal("export");
                setMenuOpen(false);
              }}
            >
              <Download size={16} /> Export data
            </button>
            <button
              className="menu-item"
              onClick={() => {
                setActiveModal("colors");
                setMenuOpen(false);
              }}
            >
              <Palette size={16} /> Colors
            </button>
            <button
              className="menu-item"
              onClick={() => {
                toggleTheme();
                setMenuOpen(false);
              }}
            >
              {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
              {theme === "dark" ? "Light mode" : "Dark mode"}
            </button>
            <div className="menu-divider" />
            <button
              className="menu-item menu-item-danger"
              onClick={() => {
                setMenuOpen(false);
                if (isOffline()) showToast("Connect to the internet to sign out");
                else onSignOut();
              }}
            >
              <LogOut size={16} /> Sign out
            </button>
            <button
              className="menu-item"
              onClick={() => {
                setActiveModal("deleteAccount");
                setMenuOpen(false);
              }}
            >
              <Trash2 size={16} /> Delete my account
            </button>
            <p className="legal-note menu-legal">
              <LegalLink page="terms">Terms of use</LegalLink> and <LegalLink page="privacy">Privacy policy</LegalLink>
            </p>
          </div>
        </div>
      )}

      {activeModal === "profile" && (
        <Modal title="Profile" onClose={() => setActiveModal(null)}>
          <ProfileEditor
            user={user}
            onUploadAvatar={onUploadAvatar}
            onSave={async (p) => {
              await onUpdateProfile(p);
              setActiveModal(null);
            }}
            onCancel={() => setActiveModal(null)}
          />
        </Modal>
      )}

      {activeModal === "deleteAccount" && (
        <Modal title="Delete my account" onClose={() => setActiveModal(null)}>
          <DeleteAccount email={user.email} onDelete={onDeleteAccount} onExport={() => setActiveModal("export")} onCancel={() => setActiveModal(null)} />
        </Modal>
      )}

      {activeModal === "password" && (
        <Modal title="Reset password" onClose={() => setActiveModal(null)}>
          <PasswordEditor onSave={onChangePassword} onCancel={() => setActiveModal(null)} />
        </Modal>
      )}

      {activeModal === "import" && (
        <Modal
          title="Import CSV"
          onClose={() => {
            setActiveModal(null);
            setImportResult(null);
          }}
        >
          <div className="add-card compact">
            <p className="hint" style={{ margin: 0 }}>
              Upload a CSV exported straight from alaskaair.com (Date, Activity, Points, Bonus
              Points, Status Points), or one in this app's own format (
              <code>date, description, flightPoints, bonusPoints, statusPoints, redeemPoints, notes</code>
              ). Flights and activity you already have are matched up and not counted twice. Any new
              flight showing 0 status points gets flagged for you to confirm instead of trusted
              as-is.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleImportFile(file);
                e.target.value = "";
              }}
            />
            {importResult && (
              <div className={`import-result ${importResult.error ? "err" : ""}`}>
                {importResult.error ? (
                  importResult.error
                ) : (
                  <>
                    <Check size={13} /> Added {importResult.added.toLocaleString()} new
                    {importResult.skipped ? `, skipped ${importResult.skipped.toLocaleString()} already logged` : ""}
                    {importResult.posted
                      ? `, checked off ${importResult.posted.toLocaleString()} ${importResult.posted === 1 ? "flight" : "flights"} with the points that posted`
                      : ""}
                    {importResult.flagged
                      ? `, ${importResult.flagged.toLocaleString()} flagged for status-points review`
                      : ""}
                    {importResult.badDate
                      ? `, ${importResult.badDate.toLocaleString()} added with an unrecognized date (check "Unknown date" in Trips, By date)`
                      : ""}
                    {importResult.noDate
                      ? `, ${importResult.noDate.toLocaleString()} skipped with no date at all`
                      : ""}
                    .
                  </>
                )}
              </div>
            )}
            {importResult?.differ?.length > 0 && (
              <div className="import-differ">
                <p className="hint">Alaska's file has different amounts for these. Nothing was changed, so edit any that need it.</p>
                <ul>
                  {importResult.differ.map(({ t, points, status }) => (
                    <li key={t.id}>
                      <strong>{rowTitle(t, false)}</strong>
                      <span className="muted">
                        {fmtDate(t.date)}. Alaska: {points.toLocaleString()} points{status !== null && `, ${status.toLocaleString()} status`}. Yours:{" "}
                        {expected(t).points.toLocaleString()}, {expected(t).status.toLocaleString()}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </Modal>
      )}

      {activeModal === "opening" && (
        <Modal title="Beginning balance" onClose={() => setActiveModal(null)}>
          <OpeningBalanceEditor
            openingBalance={openingBalance}
            onSave={(ob) => {
              persistOpening(ob);
              setActiveModal(null);
            }}
            onCancel={() => setActiveModal(null)}
          />
        </Modal>
      )}

      {activeModal === "lifetime" && (
        <Modal title="Lifetime miles" onClose={() => setActiveModal(null)}>
          <LifetimeMilesEditor
            lifetimeStart={lifetimeStart}
            onSave={(ls) => {
              persistLifetimeStart(ls);
              setActiveModal(null);
            }}
            onCancel={() => setActiveModal(null)}
          />
        </Modal>
      )}

      {activeModal === "tierBenefits" && (
        <Modal title="Tier benefits" onClose={() => setActiveModal(null)}>
          <TierBenefits>
            {tierHistoryByYear.length > 0 && (
              <div className="tier-history">
                <p className="card-label" style={{ margin: "4px 0 0" }}>
                  Your tier history
                </p>
                {tierHistoryByYear.map((h) => (
                  <div className="tier-history-row" key={h.year}>
                    <span>{h.year}</span>
                    <span
                      className="tier-badge"
                    >
                      {h.tier ? h.tier.name : "No tier"}
                    </span>
                    <span className="tier-history-status">{h.status.toLocaleString()} sp</span>
                  </div>
                ))}
              </div>
            )}
          </TierBenefits>
        </Modal>
      )}

      {activeModal === "programs" && (
        <OtherPrograms
          programs={programs}
          main={main ? main.id : "atmos"}
          atmos={{ balance, status: heldTier?.name }}
          today={today}
          fmt={fmtDate}
          onSave={persistPrograms}
          onMain={persistMain}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === "mainProgram" && main && (
        <Modal title={main.name} onClose={() => setActiveModal(null)}>
          <ProgramForm
            program={main}
            main
            today={today}
            onSave={(p) => {
              persistPrograms(programs.map((x) => (x.id === p.id ? p : x)));
              setActiveModal(null);
              showToast("Updated");
            }}
            onCancel={() => setActiveModal(null)}
          />
        </Modal>
      )}

      {activeModal === "perks" && (
        <Modal title="Your perks" onClose={() => setActiveModal(null)}>
          <Perks
            perks={perks}
            picks={perkPicks}
            trips={[...upcomingTrips, ...pastTrips].map((v) => v.trip)}
            nextTripId={nextTrip?.trip.id}
            today={today}
            fmt={fmtDate}
            onSave={persistPerks}
          />
        </Modal>
      )}

      {editingPlan && (
        <Modal title={editingPlan.mail ? "From your email" : editingPlan.plan ? "Edit" : "Add to trip"} onClose={() => setEditingPlan(null)}>
          <PlanEditor
            plan={editingPlan.plan}
            notice={editingPlan.notice}
            initialTripId={editingPlan.tripId}
            tripChoices={
              editingPlan.mail &&
              [...tripViews]
                .sort((a, b) => (b.startDate || "").localeCompare(a.startDate || ""))
                .map((v) => ({ id: v.trip.id, label: `${v.trip.name}${v.startDate ? `, ${fmtDate(v.startDate)}` : ""}` }))
            }
            dates={(() => {
              const v = tripViews.find((x) => x.trip.id === editingPlan.tripId);
              return { start: v?.startDate || "", end: v?.endDate || "" };
            })()}
            onSave={(plan, tripId) => {
              const { mail, tripId: from } = editingPlan;
              const saved = plan.id ? plan : { ...plan, id: uid() };
              const next = trips.map((t) => {
                const plans = t.plans || [];
                if (t.id === tripId) return { ...t, plans: plans.some((x) => x.id === saved.id) ? plans.map((x) => (x.id === saved.id ? saved : x)) : [...plans, saved] };
                return t.id === from && plans.some((x) => x.id === saved.id) ? { ...t, plans: plans.filter((x) => x.id !== saved.id) } : t;
              });
              persistTrips(next);
              setEditingPlan(null);
              if (mail) dropMail(mail);
              showToast(mail ? `Saved to ${trips.find((t) => t.id === tripId)?.name || "your trip"}` : plan.id ? "Changes saved" : "Added");
            }}
            onDelete={
              editingPlan.plan?.id &&
              !editingPlan.mail &&
              (() => {
                const plans = trips.find((t) => t.id === editingPlan.tripId)?.plans || [];
                updateTrip(editingPlan.tripId, { plans: plans.filter((x) => x.id !== editingPlan.plan.id) });
                deleteReceipts(plans.find((x) => x.id === editingPlan.plan.id)?.receipts || []);
                setEditingPlan(null);
              })
            }
            onCancel={() => setEditingPlan(null)}
          />
        </Modal>
      )}

      {typeof activeModal === "string" && activeModal.startsWith("report-") && tripViews.some((v) => `report-${v.trip.id}` === activeModal) && (
        (() => {
          const v = tripViews.find((x) => `report-${x.trip.id}` === activeModal);
          return (
            <TripReport
              trip={v.trip}
              legs={v.legs}
              dates={v.startDate ? `${fmtDateRange(v.startDate, v.endDate)}, ${yearOf(v.endDate)}` : ""}
              name={user?.fullName}
              pointsUsed={tripPointsCost(v.trip)}
              onPurpose={(purpose) => updateTrip(v.trip.id, { purpose })}
              onClose={() => setActiveModal(null)}
            />
          );
        })()
      )}

      {typeof activeModal === "string" &&
        activeModal.startsWith("receipts-") &&
        (() => {
          const views = [...tripViews].sort((a, b) => (b.startDate || "").localeCompare(a.startDate || ""));
          // Opened from the menu: the trip under way or just finished, otherwise the next one.
          const picked =
            views.find((v) => `receipts-${v.trip.id}` === activeModal) ||
            views.find((v) => v.startDate && v.startDate <= today && v.endDate >= addDays(today, -14)) ||
            views.filter((v) => v.startDate > today).pop() ||
            views[0];
          return (
            <ReceiptsWindow
              trips={views.map((v) => ({ id: v.trip.id, label: `${v.trip.name}${v.startDate ? `, ${fmtDate(v.startDate)}` : ""}` }))}
              trip={picked?.trip}
              money={fmtMoney}
              onTrip={(id) => setActiveModal(`receipts-${id}`)}
              onAdd={(expenseId, files) => addReceipts(picked.trip.id, expenseId, files)}
              onOpen={(r) => setViewing({ tripId: picked.trip.id, id: r.id })}
              onClose={() => setActiveModal(null)}
            />
          );
        })()}

      {viewing && trips.some((t) => t.id === viewing.tripId) && (
        <ReceiptViewer
          trip={trips.find((t) => t.id === viewing.tripId)}
          startId={viewing.id}
          money={fmtMoney}
          onReplace={(expenseId, old, file) => replaceReceipt(viewing.tripId, expenseId, old, file)}
          onDelete={(expenseId, receipt) => removeReceipt(viewing.tripId, expenseId, receipt)}
          onClose={() => setViewing(null)}
        />
      )}

      {activeModal === "fare" && (
        <Modal title="Points or cash" onClose={() => setActiveModal(null)}>
          <PointsOrCash home={home || homeFrom(trips, transactions)} method={earnMethod} routes={routes} tier={heldTier} balance={balance} cents={CENTS_PER_POINT} money={fmtMoney} />
        </Modal>
      )}

      {activeModal === "yearPicture" && viewYear !== "all" && (
        <Modal title={`Your ${viewYear} picture`} onClose={() => setActiveModal(null)}>
          <YearPicture
            year={viewYear}
            soFar={viewYear === yearNow && today.slice(5) < "12-20"}
            legs={flownIn(viewYear)}
            miles={flownIn(viewYear).reduce((sum, l) => sum + (routeMiles(l.from, l.to, routes) || 0), 0)}
            points={totals.flight + totals.bonus}
            tier={tierInfo.current}
          />
        </Modal>
      )}

      {activeModal === "statement" && (
        <Statement
          counted={confirmedTransactions}
          opening={openingBalance}
          today={today}
          name={user?.fullName}
          titleOf={(t) => rowTitle(t, false)}
          dateOf={fmtDate}
          onDownload={(file, text) => downloadTextFile(file, text, "text/csv")}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === "colors" && (
        <Modal title="Colors" onClose={() => setActiveModal(null)}>
          <div className="palettes">
            {PALETTES.map((p) => (
              <button key={p.id} className="palette-option" aria-pressed={palette === p.id} onClick={() => pickPalette(p.id)}>
                <span className="palette-swatch" style={{ "--s1": p.swatch[0], "--s2": p.swatch[1], "--s3": p.swatch[2] }} aria-hidden="true">
                  <i />
                  <i />
                </span>
                <span>
                  <strong>{p.name}</strong>
                  <span className="muted">{p.note}</span>
                </span>
                {palette === p.id && <Check size={20} />}
              </button>
            ))}
          </div>
          <div className="segmented">
            {["dark", "light"].map((m) => (
              <button key={m} aria-pressed={theme === m} onClick={() => theme !== m && toggleTheme()}>
                {m === "dark" ? "Dark" : "Light"}
              </button>
            ))}
          </div>
        </Modal>
      )}

      {activeModal === "tripMail" && (
        <Modal title="Email in a trip" onClose={() => setActiveModal(null)}>
          <TripMail account={user?.email} />
        </Modal>
      )}

      {activeModal === "pointsCheck" && (
        <Modal title="Check your points" onClose={() => setActiveModal(null)}>
          <PointsCheck
            landed={landed}
            short={short}
            trips={trips}
            now={now}
            titleOf={(t) => rowTitle(t, false)}
            dateOf={fmtDate}
            onPost={(t, actual) => replaceTx([postFlight(t, actual)])}
            onPostAll={() => replaceTx(landed.map((t) => postFlight(t, expected(t))))}
            onFilled={(t) => replaceTx([fillShort(t)])}
            onAccept={({ short: _done, ...t }) => replaceTx([t])}
          />
        </Modal>
      )}

      {activeModal === "routes" && (
        <Modal title="Route miles" onClose={() => setActiveModal(null)}>
          <RouteList routes={routes} transactions={transactions} onSet={setRoute} />
        </Modal>
      )}

      {activeModal === "planner" && (
        <Modal title="Status planner" onClose={() => setActiveModal(null)}>
          <StatusPlanner
            year={planYear}
            today={today}
            heldTier={heldTier}
            method={earnMethod}
            transactions={transactions}
            trips={trips}
            routes={routes}
          />
        </Modal>
      )}

      {activeModal === "milestones" && (
        <Modal title="Milestone perks" onClose={() => setActiveModal(null)}>
          <Milestones year={milestoneYear} status={statusForViewYear} showNext={milestoneYear === yearNow && monthNow === 11} />
        </Modal>
      )}

      {activeModal === "earnMethod" && (
        <Modal title="How you earn" onClose={() => setActiveModal(null)}>
          <EarnMethod method={earnMethod} transactions={transactions} trips={trips} routes={routes} yearNow={flownYear} onSave={changeEarnMethod} />
        </Modal>
      )}

      {activeModal === "airportLookup" && (
        <Modal title="Airport lookup" onClose={() => setActiveModal(null)}>
          <AirportLookup />
        </Modal>
      )}

      {activeModal === "tripHistory" && (
        <Modal title="Trip history" onClose={() => setActiveModal(null)}>
          {tripGroupsData.length === 0 ? (
            <p className="empty">
              No trips yet &mdash; group activity into a trip from the Trips tab to see it here.
            </p>
          ) : (
            <div className="trip-history-list">
              {tripGroupsData.map((tg) => (
                <div className="trip-history-row" key={tg.trip.id}>
                  <div className="trip-history-main">
                    <span className="trip-history-name">{tg.trip.name}</span>
                    <span className="trip-history-dates">
                      {tg.startDate ? fmtDate(tg.startDate) : "No date"}
                      {tg.endDate && tg.endDate !== tg.startDate ? ` \u2013 ${fmtDate(tg.endDate)}` : ""}
                      {" \u00b7 "}
                      {tg.items.length.toLocaleString()} {tg.items.length === 1 ? "entry" : "entries"}
                    </span>
                    {tripPointsCost(tg.trip) + (tg.trip.costCash || 0) > 0 && (
                      <span className="trip-history-dates">
                        Cost:{" "}
                        {[
                          tripPointsCost(tg.trip) ? `${tripPointsCost(tg.trip).toLocaleString()} pts` : "",
                          tg.trip.costCash ? fmtMoney(tg.trip.costCash) : "",
                        ]
                          .filter(Boolean)
                          .join(" + ")}
                      </span>
                    )}
                    {(tg.trip.paidWork ||
                      tg.trip.paidPersonal ||
                      tg.trip.confirmationCode ||
                      tg.trip.ticketNumber ||
                      creditsForTrip(tg.trip.id).length > 0 ||
                      creditsUsedOnTrip(tg.trip.id).length > 0) && (
                      <div className="trip-meta-row">
                        {tg.trip.paidWork && <span className="trip-tag">Work</span>}
                        {tg.trip.paidPersonal && <span className="trip-tag">Personal</span>}
                        {tg.trip.confirmationCode && (
                          <span className="trip-tag">Conf: {tg.trip.confirmationCode}</span>
                        )}
                        {tg.trip.ticketNumber && (
                          <span className="trip-tag">Ticket: {tg.trip.ticketNumber}</span>
                        )}
                        {creditsUsedOnTrip(tg.trip.id).map((c) => renderUsedCreditChip(c))}
                        {creditsForTrip(tg.trip.id).map((c) => renderTripCreditChip(c))}
                      </div>
                    )}
                  </div>
                  <span className="trip-history-total">
                    {fmtSigned(tg.pts)} pts
                    <br />
                    {fmtSigned(tg.sp)} sp
                  </span>
                </div>
              ))}
            </div>
          )}
        </Modal>
      )}

      {activeModal === "creditsList" && (
        <Modal title="Flight credits" onClose={() => setActiveModal(null)}>
          <div className="goals-manage-list">
            {credits.length === 0 && <p className="empty">No flight credits logged yet.</p>}
            {credits
              .slice()
              .sort((a, b) => (a.used === b.used ? 0 : a.used ? 1 : -1))
              .map((c) => {
                const issuingTrip = trips.find((t) => t.id === c.issuedFromTripId);
                const usedOnTrip = c.usedOnTripId ? trips.find((t) => t.id === c.usedOnTripId) : null;
                return (
                  <div className="goal-manage-row" key={c.id} style={{ alignItems: "flex-start" }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      <span>
                        {c.certificateNumber}
                        {c.amount ? ` \u2013 $${c.amount.toLocaleString()}` : ""}
                      </span>
                      <span className="trip-history-dates">
                        {c.expirationDate && isValidISODate(c.expirationDate) ? `Expires ${fmtDate(c.expirationDate)} \u00b7 ` : ""}
                        From {issuingTrip ? issuingTrip.name : "unknown trip"}
                      </span>
                      <span className="trip-history-dates">
                        {c.used
                          ? `Used${usedOnTrip ? ` on ${usedOnTrip.name}` : ""}${
                              c.usedDate && isValidISODate(c.usedDate) ? ` (${fmtDate(c.usedDate)})` : ""
                            }`
                          : "Available"}
                      </span>
                    </div>
                    <div className="cta-row">
                      <button className="btn btn-ghost btn-sm" onClick={() => setActiveModal(`credit-edit-${c.id}`)}>
                        Edit
                      </button>
                      <button className="btn btn-ghost btn-sm danger-text" onClick={() => deleteCredit(c.id)}>
                        Delete
                      </button>
                    </div>
                  </div>
                );
              })}
            <button className="btn btn-primary btn-sm" onClick={() => setActiveModal("credit-new-")}>
              <Plus size={14} /> Add credit
            </button>
          </div>
        </Modal>
      )}

      {typeof activeModal === "string" && activeModal.startsWith("credit-new-") && (
        <Modal title="Add flight credit" onClose={() => setActiveModal(null)}>
          <CreditEditor
            credit={null}
            trips={trips}
            defaultTripId={activeModal.replace("credit-new-", "")}
            onSave={(data) => {
              addCredit(data);
              setActiveModal(null);
            }}
            onCancel={() => setActiveModal(null)}
          />
        </Modal>
      )}

      {typeof activeModal === "string" && activeModal.startsWith("credit-edit-") && (
        <Modal title="Edit flight credit" onClose={() => setActiveModal(null)}>
          <CreditEditor
            credit={credits.find((c) => c.id === activeModal.replace("credit-edit-", ""))}
            trips={trips}
            onSave={(data) => {
              updateCredit(activeModal.replace("credit-edit-", ""), data);
              setActiveModal(null);
            }}
            onDelete={() => {
              deleteCredit(activeModal.replace("credit-edit-", ""));
              setActiveModal(null);
            }}
            onCancel={() => setActiveModal(null)}
          />
        </Modal>
      )}

      {activeModal === "dataHealth" && (
        <Modal title="Data health" onClose={() => setActiveModal(null)}>
          <div className="data-health-list">
            <div className={`health-row ${reviewTransactions.length > 0 ? "health-warn" : ""}`}>
              <span>Needs review</span>
              <span className="health-value">{reviewTransactions.length.toLocaleString()}</span>
              {reviewTransactions.length > 0 && (
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setActiveModal(null);
                    goTab("trips");
                  }}
                >
                  Review
                </button>
              )}
            </div>
            <div className={`health-row ${invalidCount > 0 ? "health-warn" : ""}`}>
              <span>Unknown date entries</span>
              <span className="health-value">{invalidCount.toLocaleString()}</span>
              {invalidCount > 0 && (
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setActiveModal(null);
                    goTab("trips");
                  }}
                >
                  Review
                </button>
              )}
            </div>
            <div className={`health-row ${tripSuggestions.length > 0 ? "health-warn" : ""}`}>
              <span>Trip suggestions pending</span>
              <span className="health-value">{tripSuggestions.length.toLocaleString()}</span>
            </div>
            <div className="health-row">
              <span>Last CSV import</span>
              <span className="health-value">{fmtTimestamp(lastImportAt)}</span>
            </div>
            <div className="health-row">
              <span>Last data export</span>
              <span className="health-value">{fmtTimestamp(lastExportAt)}</span>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setActiveModal("export");
                }}
              >
                Export now
              </button>
            </div>
          </div>
        </Modal>
      )}

      {typeof activeModal === "string" && activeModal.startsWith("trip-edit-") && (
        <Modal title="Edit trip" onClose={() => setActiveModal(null)}>
          <TripEditor
            trip={trips.find((t) => t.id === activeModal.replace("trip-edit-", ""))}
            pointsUsed={pointsUsedByTrip.get(activeModal.replace("trip-edit-", "")) || 0}
            onSave={(patch) => {
              updateTrip(activeModal.replace("trip-edit-", ""), patch);
              setActiveModal(null);
            }}
            onDelete={() => {
              deleteTrip(activeModal.replace("trip-edit-", ""));
              setActiveModal(null);
            }}
            onCancel={() => setActiveModal(null)}
          />
        </Modal>
      )}

      {activeModal === "goalsList" && (
        <Modal title="Redemption goals" onClose={() => setActiveModal(null)}>
          <div className="goals-manage-list">
            {goals.length === 0 && <p className="empty">No goals yet.</p>}
            {goals.map((g) => (
              <div className="goal-manage-row" key={g.id}>
                <span>
                  {g.label || "Untitled"} &mdash; {g.amount.toLocaleString()} pts
                </span>
                <div className="cta-row">
                  <button className="btn btn-ghost btn-sm" onClick={() => setActiveModal(`goal-edit-${g.id}`)}>
                    Edit
                  </button>
                  <button className="btn btn-ghost btn-sm danger-text" onClick={() => deleteGoal(g.id)}>
                    Delete
                  </button>
                </div>
              </div>
            ))}
            <button className="btn btn-primary btn-sm" onClick={() => setActiveModal("goal-new")}>
              <Plus size={14} /> Add goal
            </button>
          </div>
        </Modal>
      )}

      {activeModal === "goal-new" && (
        <Modal title="New redemption goal" onClose={() => setActiveModal(null)}>
          <GoalEditor
            goal={null}
            onSave={(g) => {
              addGoal(g);
              setActiveModal(null);
            }}
            onCancel={() => setActiveModal(null)}
          />
        </Modal>
      )}

      {typeof activeModal === "string" && activeModal.startsWith("goal-edit-") && (
        <Modal title="Edit redemption goal" onClose={() => setActiveModal(null)}>
          <GoalEditor
            goal={goals.find((g) => g.id === activeModal.replace("goal-edit-", ""))}
            onSave={(g) => {
              updateGoal(activeModal.replace("goal-edit-", ""), g);
              setActiveModal(null);
            }}
            onCancel={() => setActiveModal(null)}
          />
        </Modal>
      )}

      {activeModal === "export" && (
        <Modal title="Export data" onClose={() => setActiveModal(null)}>
          <div className="add-card compact">
            <p className="hint" style={{ margin: 0 }}>
              Download everything you've logged &mdash; useful as a backup, or to move your
              data somewhere else.
            </p>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => {
                downloadTextFile(
                  `kolea-backup-${todayISO()}.json`,
                  JSON.stringify({ transactions, goals, openingBalance, lifetimeStart, trips, credits, perks, earnMethod, routes }, null, 2),
                  "application/json"
                );
                const now = new Date().toISOString();
                setLastExportAt(now);
                saveTimestamp("atmos-last-export", now);
              }}
            >
              <Download size={14} /> Download full backup (JSON)
            </button>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => {
                downloadTextFile(`kolea-activity-${todayISO()}.csv`, transactionsToCSV(transactions), "text/csv");
                const now = new Date().toISOString();
                setLastExportAt(now);
                saveTimestamp("atmos-last-export", now);
              }}
            >
              <Download size={14} /> Download activity only (CSV)
            </button>
            <p className="hint" style={{ margin: 0 }}>
              The CSV matches the Import CSV format, so it can be re-imported here or opened in
              a spreadsheet.
            </p>
          </div>
        </Modal>
      )}

      {activeModal === "yearReview" && yearSummary && (
        <Modal title={`${viewYear} in review`} onClose={() => setActiveModal(null)}>
          <div className="year-review">
            <div className="review-stat">
              <span className="review-stat-value">{yearSummary.flights.toLocaleString()}</span>
              <span className="review-stat-label">{yearSummary.flights === 1 ? "flight" : "flights"} logged</span>
              {prevYearSummary && yoyDelta(yearSummary.flights, prevYearSummary.flights)}
            </div>
            <div className="review-stat">
              <span className="review-stat-value">{yearSummary.points.toLocaleString()}</span>
              <span className="review-stat-label">points earned</span>
              {prevYearSummary && yoyDelta(yearSummary.points, prevYearSummary.points)}
            </div>
            <div className="review-stat">
              <span className="review-stat-value">{yearSummary.status.toLocaleString()}</span>
              <span className="review-stat-label">status points</span>
              {prevYearSummary && yoyDelta(yearSummary.status, prevYearSummary.status)}
            </div>
            <div className="review-stat">
              <span className="review-stat-value">
                {yearSummary.tier ? yearSummary.tier.name : "None"}
              </span>
              <span className="review-stat-label">tier reached</span>
              {prevYearSummary && (
                <span className="review-stat-delta">
                  {prevYearSummary.tier ? prevYearSummary.tier.name : "None"} in {viewYear - 1}
                </span>
              )}
            </div>
            {yearSummary.topRoute && (
              <div className="review-stat review-stat-wide">
                <span className="review-stat-value">{yearSummary.topRoute.route}</span>
                <span className="review-stat-label">
                  most-flown route &middot; {yearSummary.topRoute.count}{" "}
                  {yearSummary.topRoute.count === 1 ? "time" : "times"}
                </span>
              </div>
            )}
            {yearSummary.points > 0 && (
              <div className="review-stat review-stat-wide">
                <span className="review-stat-label" style={{ marginBottom: 4 }}>
                  Where your points came from
                </span>
                <div className="source-bar">
                  <div className="source-bar-flight" style={{ width: `${yearSummary.flightPct}%` }} />
                  <div className="source-bar-bonus" style={{ width: `${yearSummary.bonusPct}%` }} />
                </div>
                <span className="review-stat-label">
                  {yearSummary.flightPct}% flying &middot; {yearSummary.bonusPct}% bonuses &amp; card spend
                </span>
              </div>
            )}
          </div>
          {yearSummary.flights > 0 && (
            <button className="btn btn-primary share-year" onClick={() => setActiveModal("yearPicture")}>
              <ImageIcon size={16} /> Make a picture to share
            </button>
          )}
        </Modal>
      )}
    </div>
  );
}

function ProfileEditor({ user, onSave, onUploadAvatar, onCancel }) {
  const [fullName, setFullName] = useState(user?.fullName || "");
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl || null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef(null);

  const handleFile = async (file) => {
    if (!file) return;
    setUploading(true);
    setError("");
    try {
      const url = await onUploadAvatar(file);
      if (url) setAvatarUrl(url);
    } catch (e) {
      setError("Couldn't upload that image.");
    }
    setUploading(false);
  };

  return (
    <div className="add-card compact">
      <div className="avatar-row">
        <AvatarCircle user={{ fullName, avatarUrl }} size={56} />
        <button className="btn btn-ghost btn-sm" onClick={() => fileRef.current?.click()} disabled={uploading}>
          <Camera size={13} /> {uploading ? "Uploading..." : "Change photo"}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          style={{ display: "none" }}
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
      </div>
      {error && <p className="hint" style={{ color: "var(--danger)" }}>{error}</p>}
      <label className="field">
        <span>Display name</span>
        <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Your name" />
      </label>
      <div className="cta-row">
        <button className="btn btn-primary btn-sm" onClick={() => onSave({ fullName, avatarUrl })}>
          Save
        </button>
        <button className="btn btn-ghost btn-sm" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function PasswordEditor({ onSave, onCancel }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [status, setStatus] = useState(null); // null | 'saving' | 'done' | 'error'
  const [error, setError] = useState("");

  const submit = async () => {
    if (password.length < 6) {
      setStatus("error");
      setError("Password needs to be at least 6 characters.");
      return;
    }
    if (password !== confirm) {
      setStatus("error");
      setError("Passwords don't match.");
      return;
    }
    setStatus("saving");
    try {
      await onSave(password);
      setStatus("done");
    } catch (e) {
      setStatus("error");
      setError("Couldn't update your password.");
    }
  };

  return (
    <div className="add-card compact">
      {status === "done" ? (
        <p className="hint">
          <Check size={13} /> Password updated.
        </p>
      ) : (
        <>
          <label className="field">
            <span>New password</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 6 characters" />
          </label>
          <label className="field">
            <span>Confirm password</span>
            <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </label>
          {status === "error" && <p className="hint" style={{ color: "var(--danger)" }}>{error}</p>}
          <div className="cta-row">
            <button className="btn btn-primary btn-sm" onClick={submit} disabled={status === "saving"}>
              {status === "saving" ? "Saving..." : "Update password"}
            </button>
            <button className="btn btn-ghost btn-sm" onClick={onCancel}>
              Cancel
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function CreditEditor({ credit, trips, defaultTripId, onSave, onDelete, onCancel }) {
  const [certificateNumber, setCertificateNumber] = useState(credit?.certificateNumber || "");
  const [amount, setAmount] = useState(credit?.amount || "");
  const [expirationDate, setExpirationDate] = useState(credit?.expirationDate || "");
  const [issuedFromTripId, setIssuedFromTripId] = useState(credit?.issuedFromTripId || defaultTripId || "");
  const [used, setUsed] = useState(credit?.used || false);
  const [usedDate, setUsedDate] = useState(credit?.usedDate || "");
  const [usedOnTripId, setUsedOnTripId] = useState(credit?.usedOnTripId || "");

  return (
    <div className="add-card compact">
      <label className="field">
        <span>Certificate number</span>
        <input
          value={certificateNumber}
          onChange={(e) => setCertificateNumber(e.target.value.toUpperCase())}
          placeholder="1234567890"
        />
      </label>
      <div className="field-row">
        <label className="field">
          <span>Amount ($)</span>
          <input type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="300" />
        </label>
        <label className="field">
          <span>Expires (optional)</span>
          <input type="date" value={expirationDate} onChange={(e) => setExpirationDate(e.target.value)} />
        </label>
      </div>
      <label className="field">
        <span>Issued from trip</span>
        <select value={issuedFromTripId} onChange={(e) => setIssuedFromTripId(e.target.value)}>
          <option value="">Select the trip that generated this credit</option>
          {trips.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>

      <label className="field-inline">
        <input type="checkbox" checked={used} onChange={(e) => setUsed(e.target.checked)} /> Used
      </label>

      {used && (
        <div className="field-row">
          <label className="field">
            <span>Date used</span>
            <input type="date" value={usedDate} onChange={(e) => setUsedDate(e.target.value)} />
          </label>
          <label className="field">
            <span>Applied to trip</span>
            <select value={usedOnTripId} onChange={(e) => setUsedOnTripId(e.target.value)}>
              <option value="">Select trip</option>
              {trips.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      <div className="cta-row">
        <button
          className="btn btn-primary btn-sm"
          onClick={() =>
            certificateNumber.trim() &&
            issuedFromTripId &&
            onSave({
              certificateNumber: certificateNumber.trim(),
              amount: Number(amount) || 0,
              expirationDate,
              issuedFromTripId,
              used,
              usedDate: used ? usedDate : "",
              usedOnTripId: used ? usedOnTripId : "",
            })
          }
        >
          Save
        </button>
        <button className="btn btn-ghost btn-sm" onClick={onCancel}>
          Cancel
        </button>
        {onDelete && (
          <button className="btn btn-ghost btn-sm danger-text" onClick={onDelete}>
            Delete credit
          </button>
        )}
      </div>
    </div>
  );
}

function TripEditor({ trip, pointsUsed = 0, onSave, onDelete, onCancel }) {
  const [name, setName] = useState(trip?.name || "");
  const [costPoints, setCostPoints] = useState(trip?.costPoints || "");
  const [costCash, setCostCash] = useState(trip?.costCash || "");
  const [paidWork, setPaidWork] = useState(trip?.paidWork || false);
  const [paidPersonal, setPaidPersonal] = useState(trip?.paidPersonal || false);
  const [confirmationCode, setConfirmationCode] = useState(trip?.confirmationCode || "");
  const [ticketNumber, setTicketNumber] = useState(trip?.ticketNumber || "");
  return (
    <div className="add-card compact">
      <label className="field">
        <span>Trip name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Hilo family visit" />
      </label>

      <div className="field-row">
        <label className="field">
          <span>Confirmation code (optional)</span>
          <input
            value={confirmationCode}
            onChange={(e) => setConfirmationCode(e.target.value.toUpperCase())}
            placeholder="ABC123"
          />
        </label>
        <label className="field">
          <span>Ticket number (optional)</span>
          <input value={ticketNumber} onChange={(e) => setTicketNumber(e.target.value)} placeholder="0272151793823" />
        </label>
      </div>

      <div className="field-row">
        <label className="field-inline">
          <input type="checkbox" checked={paidWork} onChange={(e) => setPaidWork(e.target.checked)} /> Work
        </label>
        <label className="field-inline">
          <input type="checkbox" checked={paidPersonal} onChange={(e) => setPaidPersonal(e.target.checked)} /> Personal
        </label>
      </div>

      <p className="hint" style={{ margin: 0 }}>
        {pointsUsed
          ? `Your bookings on this trip used ${pointsUsed.toLocaleString()} points, and that's counted for you. Only type a points amount if you want to use a different one.`
          : "What this trip cost you. This doesn't change your points balance."}
      </p>
      <div className="field-row">
        <label className="field">
          <span>Cost in points</span>
          <input type="number" min="0" value={costPoints} onChange={(e) => setCostPoints(e.target.value)} placeholder={pointsUsed ? pointsUsed.toLocaleString() : "0"} />
        </label>
        <label className="field">
          <span>Cost in cash ($)</span>
          <input type="number" min="0" value={costCash} onChange={(e) => setCostCash(e.target.value)} placeholder="0" />
        </label>
      </div>
      <div className="cta-row">
        <button
          className="btn btn-primary btn-sm"
          onClick={() =>
            name.trim() &&
            onSave({
              name: name.trim(),
              costPoints: Number(costPoints) || 0,
              costCash: Number(costCash) || 0,
              paidWork,
              paidPersonal,
              confirmationCode: confirmationCode.trim(),
              ticketNumber: ticketNumber.trim(),
            })
          }
        >
          Save
        </button>
        <button className="btn btn-ghost btn-sm" onClick={onCancel}>
          Cancel
        </button>
        {onDelete && (
          <button className="btn btn-ghost btn-sm danger-text" onClick={onDelete}>
            Delete trip
          </button>
        )}
      </div>
    </div>
  );
}

function TripGroupEditor({ trips, itemCount, onAssignExisting, onCreateNew, onCancel }) {
  const [newName, setNewName] = useState("");
  return (
    <div className="add-card compact">
      <p className="hint" style={{ margin: 0 }}>
        Group {itemCount.toLocaleString()} {itemCount === 1 ? "entry" : "entries"} into a trip.
      </p>
      {trips.length > 0 && (
        <div className="trip-pick-list">
          {trips.map((trip) => (
            <button key={trip.id} className="btn btn-ghost btn-sm" onClick={() => onAssignExisting(trip.id)}>
              Add to "{trip.name}"
            </button>
          ))}
        </div>
      )}
      <label className="field">
        <span>Or create a new trip</span>
        <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Hilo family visit" />
      </label>
      <div className="cta-row">
        <button className="btn btn-primary btn-sm" onClick={() => newName.trim() && onCreateNew(newName)}>
          Create &amp; group
        </button>
        <button className="btn btn-ghost btn-sm" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function GoalEditor({ goal, onSave, onCancel }) {
  const [label, setLabel] = useState(goal?.label || "");
  const [amount, setAmount] = useState(goal?.amount || "");
  return (
    <div className="add-card compact">
      <label className="field">
        <span>What are you saving for?</span>
        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Round trip to Tokyo" />
      </label>
      <label className="field">
        <span>Target points</span>
        <input type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="60000" />
      </label>
      <div className="cta-row">
        <button
          className="btn btn-primary btn-sm"
          onClick={() => {
            const n = Number(amount);
            if (n && label.trim()) onSave({ label: label.trim(), amount: n });
          }}
        >
          Save goal
        </button>
        <button className="btn btn-ghost btn-sm" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function OpeningBalanceEditor({ openingBalance, onSave, onCancel }) {
  const [amount, setAmount] = useState(openingBalance?.amount || "");
  const [asOf, setAsOf] = useState(openingBalance?.asOf || "");
  const [note, setNote] = useState(openingBalance?.note || "");
  return (
    <div className="add-card compact">
      <p className="hint" style={{ margin: 0 }}>
        A lump-sum balance for activity from before your itemized history &mdash; added straight to your total, and
        shown as the starting point on the balance chart.
      </p>
      <label className="field">
        <span>Balance</span>
        <input type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="45000" />
      </label>
      <label className="field">
        <span>As of</span>
        <input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} />
      </label>
      <label className="field">
        <span>Note (optional)</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Balance before 2025 activity" />
      </label>
      <div className="cta-row">
        <button
          className="btn btn-primary btn-sm"
          onClick={() => {
            const n = Number(amount);
            onSave(n ? { amount: n, asOf, note } : null);
          }}
        >
          Save
        </button>
        <button className="btn btn-ghost btn-sm" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function LifetimeMilesEditor({ lifetimeStart, onSave, onCancel }) {
  const [amount, setAmount] = useState(lifetimeStart?.amount || "");
  const [asOf, setAsOf] = useState(lifetimeStart?.asOf || "");
  const [note, setNote] = useState(lifetimeStart?.note || "");
  return (
    <div className="add-card compact">
      <p className="hint" style={{ margin: 0 }}>
        Your existing lifetime miles before this tracker &mdash; flight miles only. Going
        forward, flight points from logged activity are added automatically; bonus and status
        points never count toward this number, and redemptions never reduce it.
      </p>
      <label className="field">
        <span>Starting lifetime miles</span>
        <input type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="250000" />
      </label>
      <label className="field">
        <span>As of (optional)</span>
        <input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} />
      </label>
      <label className="field">
        <span>Note (optional)</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Balance before this tracker" />
      </label>
      <div className="cta-row">
        <button
          className="btn btn-primary btn-sm"
          onClick={() => {
            const n = Number(amount);
            onSave(n ? { amount: n, asOf, note } : null);
          }}
        >
          Save
        </button>
        <button className="btn btn-ghost btn-sm" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

// A single activity entry, collapsed by default. Tapping it reveals full detail plus
// clearly separated Edit/Delete actions — avoids cramped side-by-side icons that are easy
// to mis-tap, and deleting requires a second confirming tap.
function rowTitle(t, showSeat = true) {
  const route = getRoute(t);
  if (!route) return t.description;
  return (
    <>
      {route.origin} to {route.dest} <span className="tx-ident">{[getFlightIdent(t), showSeat && t.seat && `seat ${t.seat}`].filter(Boolean).join(", ")}</span>
    </>
  );
}

function ActivityRow({ t, expanded, onToggleExpand, onEdit, onDelete, selectMode, selected, onToggleSelect }) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const total = pointsDelta(t);
  const sp = statusDelta(t);
  const flightIdent = t.sign !== "redeem" ? getFlightIdent(t) : null;

  if (selectMode) {
    return (
      <button className={`log-row-collapsed ${selected ? "row-selected" : ""}`} onClick={onToggleSelect}>
        <input type="checkbox" checked={selected} readOnly className="row-checkbox" />
        <div className="tx-main">
          <span className="tx-date">{fmtDate(t.date)}</span>
          <span className="tx-desc">{rowTitle(t)}</span>
        </div>
        <span className={total >= 0 ? "tx-amt pos" : "tx-amt neg"}>
          {total >= 0 ? "+" : ""}
          {total.toLocaleString()}
        </span>
      </button>
    );
  }

  if (!expanded) {
    return (
      <button className="log-row-collapsed" onClick={onToggleExpand}>
        <div className="tx-main">
          <span className="tx-date">{fmtDate(t.date)}</span>
          <span className="tx-desc">{rowTitle(t)}</span>
        </div>
        <span className={total >= 0 ? "tx-amt pos" : "tx-amt neg"}>
          {t.program ? "" : `${total >= 0 ? "+" : ""}${total.toLocaleString()}`}
        </span>
        <span className="tx-status">{t.program ? "Not Atmos" : sp ? `+${sp.toLocaleString()} status` : ""}</span>
      </button>
    );
  }

  return (
    <div className="log-row-expanded">
      <button className="expanded-head" onClick={onToggleExpand}>
        <span className="tx-date">{fmtDate(t.date)}</span>
        <ChevronDown size={14} className="row-chevron collapsed" />
      </button>
      <div className="expanded-desc">{t.description}</div>
      {getFareClass(t) && <div className="expanded-notes">Fare class: {getFareClass(t)}</div>}
      {timesLine(t) && <div className="expanded-notes">{timesLine(t)}</div>}
      {t.seat && <div className="expanded-notes">Seat: {t.seat}</div>}
      {t.notes && <div className="expanded-notes">{t.notes}</div>}
      <div className="expanded-breakdown">
        {t.sign === "redeem" ? (
          <>
            <span className="expanded-pill">Redeemed {Math.abs(total).toLocaleString()} pts</span>
            {!!t.statusPoints && <span className="expanded-pill">Status: {t.statusPoints.toLocaleString()} sp</span>}
          </>
        ) : (
          <>
            {!!t.flightPoints && <span className="expanded-pill">Flight: {t.flightPoints.toLocaleString()} pts</span>}
            {!!(t.bonusPoints || t.nonStatusPoints) && (
              <span className="expanded-pill">
                Bonus: {((t.bonusPoints || 0) + (t.nonStatusPoints || 0)).toLocaleString()} pts
              </span>
            )}
            {!!t.statusPoints && <span className="expanded-pill">Status: {t.statusPoints.toLocaleString()} sp</span>}
          </>
        )}
      </div>
      <div className="expanded-total">
        Total:{" "}
        <strong className={total >= 0 ? "pos" : "neg"}>
          {total >= 0 ? "+" : ""}
          {total.toLocaleString()} pts
        </strong>
      </div>

      {flightIdent && (
        <>
          <a
            className="flightaware-link"
            href={`https://www.flightaware.com/live/flight/${flightIdent}/history`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Plane size={13} /> View {flightIdent} on FlightAware
          </a>
          <p className="flightaware-hint">
            Opens a history list for {flightIdent} &mdash; look for {isValidISODate(t.date) ? fmtDate(t.date) : "this date"} in the table.
          </p>
        </>
      )}

      {confirmingDelete ? (
        <div className="expanded-actions confirm-row">
          <span className="confirm-text">Delete this entry?</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setConfirmingDelete(false)}>
            Cancel
          </button>
          <button className="btn btn-danger btn-sm" onClick={onDelete}>
            Confirm delete
          </button>
        </div>
      ) : (
        <div className="expanded-actions">
          <button className="btn btn-ghost btn-sm expanded-btn" onClick={onEdit}>
            <Pencil size={14} /> Edit
          </button>
          <button className="btn btn-ghost btn-sm expanded-btn danger-text" onClick={() => setConfirmingDelete(true)}>
            <Trash2 size={14} /> Delete
          </button>
        </div>
      )}
    </div>
  );
}

function ActivityEditor({ onSave, onCancel, initial, trips = [], existingTransactions = [], method, routes }) {
  const [date, setDate] = useState(initial?.date || todayISO());
  const [description, setDescription] = useState(initial?.description || "");
  const [origin, setOrigin] = useState(initial?.origin || "");
  const [destination, setDestination] = useState(initial?.destination || "");
  const [flightNumber, setFlightNumber] = useState(initial?.flightNumber || "");
  const [fareClass, setFareClass] = useState(initial?.fareClass || "");
  const [seat, setSeat] = useState(initial?.seat || "");
  const [departs, setDeparts] = useState(initial?.departs || "");
  const [arrives, setArrives] = useState(initial?.arrives || "");
  const [sign, setSign] = useState(initial?.sign || "earn");
  // null means untouched on a new entry: show what the route usually earns.
  const [flightPoints, setFlightPoints] = useState(initial ? initial.flightPoints || "" : null);
  const [bonusPoints, setBonusPoints] = useState(initial ? (initial.bonusPoints || 0) + (initial.nonStatusPoints || 0) || "" : null);
  const [statusPoints, setStatusPoints] = useState(initial ? initial.statusPoints || "" : null);
  const [redeemPoints, setRedeemPoints] = useState(initial?.redeemPoints || "");
  const [planned, setPlanned] = useState(initial?.planned || false);
  const [notes, setNotes] = useState(initial?.notes || "");
  const [tripChoice, setTripChoice] = useState(initial?.tripId || "none");
  const [newTripName, setNewTripName] = useState("");
  // null means untouched: show whatever the chosen trip already has.
  const [tripPaid, setTripPaid] = useState(null);
  const [tripPaidBy, setTripPaidBy] = useState(null);
  const [tripConfirmation, setTripConfirmation] = useState(null);
  const [tripTicket, setTripTicket] = useState(null);
  const chosenTrip = trips.find((t) => t.id === tripChoice);
  const savedPaidBy = `${chosenTrip?.paidWork ? "work" : ""}${chosenTrip?.paidPersonal ? "personal" : ""}`;
  const chooseTrip = (id) => {
    setTripChoice(id);
    setTripPaid(null);
    setTripPaidBy(null);
    setTripConfirmation(null);
    setTripTicket(null);
  };
  const [dupWarning, setDupWarning] = useState(false);
  const [needsInfo, setNeedsInfo] = useState(false);

  const rp = Number(redeemPoints) || 0;
  const isRoute = origin.length === 3 && destination.length === 3 && origin !== destination;
  const miles = isRoute ? routeMiles(origin, destination, routes) : 0;
  const guess = isRoute && miles
    ? makeEstimator(
        existingTransactions,
        null,
        method,
        { award: sign === "redeem", dollars: Number(tripPaid ?? chosenTrip?.costCash ?? 0) || 0, pointsUsed: rp },
        todayISO(),
        routes
      )({ origin, destination, fareClass, date })
    : { fp: 0, bp: 0, sp: 0 };
  // Typing your own flight points carries through to status points, and to the bonus in step.
  const ownFp = flightPoints === null ? null : Number(flightPoints) || 0;
  const scale = ownFp !== null && guess.fp ? ownFp / guess.fp : 1;
  const shownFp = flightPoints ?? (guess.fp || "");
  const shownBp = bonusPoints ?? (Math.round(guess.bp * scale) || "");
  const shownSp = statusPoints ?? (Math.round(guess.sp * scale) || "");
  const fp = Number(shownFp) || 0;
  const bp = Number(shownBp) || 0;
  const sp = Number(shownSp) || 0;
  const totalPreview = sign === "earn" ? fp + bp : -rp;

  const length = flightTimes({ date, origin, destination, departs, arrives });
  const auto = autoDescription({ origin, destination, flightNumber, fareClass });
  const buildTx = () => ({
    date,
    description: description.trim() || auto,
    origin,
    destination,
    flightNumber,
    fareClass,
    seat,
    departs,
    arrives,
    sign,
    flightPoints: sign === "earn" ? fp : 0,
    bonusPoints: sign === "earn" ? bp : 0,
    statusPoints: sp,
    redeemPoints: sign === "redeem" ? rp : 0,
    planned,
    ...(initial?.miles && initial.origin === origin && initial.destination === destination ? { miles: initial.miles } : {}),
    notes: notes.trim(),
    tripId: tripChoice === "none" || tripChoice === "new" ? null : tripChoice,
    ...(tripChoice === "new" ? { __newTripName: newTripName.trim() || "Untitled trip" } : {}),
    ...(tripChoice !== "none" && [tripPaid, tripPaidBy, tripConfirmation, tripTicket].some((v) => v !== null)
      ? {
          __tripPatch: {
            ...(tripPaid !== null ? { costCash: Math.max(0, Number(tripPaid) || 0) } : {}),
            ...(tripConfirmation !== null ? { confirmationCode: tripConfirmation.trim() } : {}),
            ...(tripTicket !== null ? { ticketNumber: tripTicket.trim() } : {}),
            ...(tripPaidBy !== null
              ? { paidWork: tripPaidBy.includes("work"), paidPersonal: tripPaidBy.includes("personal") }
              : {}),
          },
        }
      : {}),
  });

  const submit = () => {
    const tx = buildTx();
    if (!tx.description) {
      setNeedsInfo(true);
      return;
    }
    if (!dupWarning) {
      const key = txDedupeKey(tx);
      const isDup = existingTransactions.some((t) => t.id !== initial?.id && txDedupeKey(t) === key);
      if (isDup) {
        setDupWarning(true);
        return;
      }
    }
    onSave(tx);
  };

  const numberField = (label, value, onChange) => (
    <label className="points-field">
      <span>{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min="0"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="0"
      />
    </label>
  );

  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label={initial ? "Edit entry" : "Add points"}>
      <div className="sheet-body">
        <div className="screen-head">
          <h1>{initial ? "Edit entry" : "Add points"}</h1>
          <button className="round-btn" onClick={onCancel} aria-label="Close">
            <X size={20} strokeWidth={1.8} />
          </button>
        </div>

        <div className="segmented">
          <button aria-pressed={sign === "earn"} onClick={() => setSign("earn")}>
            Earned points
          </button>
          <button aria-pressed={sign === "redeem"} onClick={() => setSign("redeem")}>
            Used points
          </button>
        </div>

        <div className="pass pass-solid pass-form">
          <div className="pass-top">
            <div className="pass-route">
              <label className="code-field">
                <span>From</span>
                <input
                  value={origin}
                  onChange={(e) => setOrigin(e.target.value.toUpperCase().trim())}
                  placeholder="HNL"
                  list="airport-datalist"
                  maxLength={3}
                  autoCapitalize="characters"
                  autoCorrect="off"
                />
              </label>
              <FlightArc />
              <label className="code-field code-field-end">
                <span>To</span>
                <input
                  value={destination}
                  onChange={(e) => setDestination(e.target.value.toUpperCase().trim())}
                  placeholder="ITO"
                  list="airport-datalist"
                  maxLength={3}
                  autoCapitalize="characters"
                  autoCorrect="off"
                />
              </label>
            </div>
          </div>
          <div className="pass-perf" aria-hidden="true" />
          <div className="pass-fields">
            <label>
              <span>Date</span>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
            <label>
              <span>Flight</span>
              <input
                value={flightNumber}
                onChange={(e) => setFlightNumber(e.target.value.toUpperCase().replace(/\s+/g, ""))}
                placeholder="AS1092"
                autoCapitalize="characters"
                autoCorrect="off"
              />
            </label>
            <label>
              <span>Fare</span>
              <input
                value={fareClass}
                onChange={(e) => setFareClass(e.target.value.toUpperCase().replace(/\s+/g, "").slice(0, 2))}
                placeholder="J"
                autoCapitalize="characters"
              />
            </label>
            <label>
              <span>Seat</span>
              <input
                value={seat}
                onChange={(e) => setSeat(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3))}
                placeholder="12A"
                autoCapitalize="characters"
                autoCorrect="off"
              />
            </label>
          </div>
          <div className="time-fields">
            <label>
              <span>Leaves</span>
              <input type="time" value={departs} onChange={(e) => setDeparts(e.target.value)} />
            </label>
            <label>
              <span>Lands</span>
              <input type="time" value={arrives} onChange={(e) => setArrives(e.target.value)} />
            </label>
            {length && <span className="time-length">{fmtLength(length.minutes)}</span>}
          </div>
          <datalist id="airport-datalist">
            {AIRPORTS.map(([code, city]) => (
              <option key={code} value={code}>
                {city}
              </option>
            ))}
          </datalist>
        </div>

        {miles > 0 && (
          <p className="hint">
            {origin} to {destination} is {miles.toLocaleString()} miles
            {routes[routeId(origin, destination)] ? ", from your saved routes." : ", measured on a map."}
            {!initial && [flightPoints, bonusPoints, statusPoints].includes(null) && " Points are filled in for you. Type over any that differ."}
          </p>
        )}
        {sign === "earn" ? (
          <div className="points-fields">
            {numberField("Flight points", shownFp, setFlightPoints)}
            {numberField("Bonus points", shownBp, setBonusPoints)}
            {numberField("Status points", shownSp, setStatusPoints)}
          </div>
        ) : (
          <>
            <div className="points-fields points-fields-two">
              {numberField("Points used", redeemPoints, setRedeemPoints)}
              {numberField("Status points", shownSp, setStatusPoints)}
            </div>
            <p className="hint">Flights booked with points earn status points only. The points you use are added to the trip's cost for you.</p>
          </>
        )}

        <div className="form-list">
          <label>
            <span>Trip</span>
            <select value={tripChoice} onChange={(e) => chooseTrip(e.target.value)}>
              <option value="none">No trip</option>
              {trips.map((trip) => (
                <option key={trip.id} value={trip.id}>
                  {trip.name}
                </option>
              ))}
              <option value="new">New trip&hellip;</option>
            </select>
          </label>
          {tripChoice === "new" && (
            <label>
              <span>Trip name</span>
              <input value={newTripName} onChange={(e) => setNewTripName(e.target.value)} placeholder="Hilo family visit" />
            </label>
          )}
          {tripChoice === "none" ? (
            <div className="form-note">
              <span>Cost and booking numbers</span>
              <span className="muted">Choose a trip</span>
            </div>
          ) : (
            <>
              <label>
                <span>Total paid for trip ($)</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={tripPaid ?? (chosenTrip?.costCash || "")}
                  onChange={(e) => setTripPaid(e.target.value)}
                  placeholder="0"
                />
              </label>
              <label>
                <span>Paid by</span>
                <select value={tripPaidBy ?? savedPaidBy} onChange={(e) => setTripPaidBy(e.target.value)}>
                  <option value="">Not marked</option>
                  <option value="personal">Personal</option>
                  <option value="work">Work</option>
                  <option value="workpersonal">Both</option>
                </select>
              </label>
              <label>
                <span>Confirmation code</span>
                <input
                  value={tripConfirmation ?? (chosenTrip?.confirmationCode || "")}
                  onChange={(e) => setTripConfirmation(e.target.value.toUpperCase())}
                  placeholder="Optional"
                  autoCapitalize="characters"
                  autoCorrect="off"
                />
              </label>
              <label>
                <span>Ticket number</span>
                <input
                  value={tripTicket ?? (chosenTrip?.ticketNumber || "")}
                  onChange={(e) => setTripTicket(e.target.value)}
                  placeholder="Optional"
                />
              </label>
            </>
          )}
          <label>
            <span>Not flown yet</span>
            <input type="checkbox" checked={planned} onChange={(e) => setPlanned(e.target.checked)} />
          </label>
          <label>
            <span>Description</span>
            <input
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                setNeedsInfo(false);
              }}
              placeholder={auto || "Card bonus, for example"}
            />
          </label>
          <label>
            <span>Notes</span>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" />
          </label>
        </div>

        {planned && (
          <p className="hint">
            {sign === "redeem"
              ? "Points come off your balance now. Status points count once you confirm you flew."
              : "This won't count toward your totals until you confirm you flew."}
          </p>
        )}
        {needsInfo && !buildTx().description && (
          <p className="form-error" role="alert">
            Add a description, like the card or partner these points came from.
          </p>
        )}
        {dupWarning && (
          <p className="form-error" role="alert">
            This looks like an entry you've already logged, with the same date, description and points. Save again to add
            it anyway.
          </p>
        )}
      </div>
      <div className="sheet-foot">
        <button className="save-btn" onClick={submit}>
          {dupWarning ? "Save anyway" : initial ? "Save changes" : `Save${totalPreview ? `, ${fmtSigned(totalPreview)} points` : ""}`}
        </button>
      </div>
    </div>
  );
}
