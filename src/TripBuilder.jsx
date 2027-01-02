import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, ChevronRight, ClipboardPaste, CreditCard, Plus, Repeat, Trash2, X } from "lucide-react";
import { FlightArc, Modal } from "./ui";
import { flightTimes, fmtLength, timesLine } from "./times";
import { airportDistance } from "./geo";
import { basePoints, CHOICE_START, routeId, routeMiles, TIERS } from "./atmosRules";
import { autoDescription, cityOf, searchAirports } from "./airports";
import { parseTripEmail } from "./tripEmail";

const TIER_BONUS = Object.fromEntries(TIERS.map((t) => [t.name, t.bonus]));
const MIN_FLIGHT_POINTS = 500; // through 2026

const signed = (n) => `${n >= 0 ? "+" : ""}${n.toLocaleString()}`;
const sameRoute = (t, a, b) =>
  (t.origin === a && t.destination === b) || (t.origin === b && t.destination === a);
const shortDate = (iso) =>
  new Date(iso + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });

// Works out what a flight will probably earn from the ones already logged. Flights in 2027 and
// later follow the way you chose to earn; `cost` is each flight's share of what the trip cost.
export function makeEstimator(transactions, tierName, method, cost, today, routes) {
  const flights = transactions
    .filter((t) => t.sign !== "redeem" && t.origin && t.destination && t.flightPoints > 0 && t.date)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  const flown = flights.filter((t) => !t.planned);
  const ratio = (t) => (t.statusPoints || 0) / t.flightPoints;

  // Premium fares add the same extra to bonus and status points, so taking that extra off
  // leaves the bonus that comes from status alone.
  const latest = flights[0];
  const fromLatest = latest
    ? Math.max(0, (latest.bonusPoints || 0) / latest.flightPoints - Math.max(0, ratio(latest) - 1))
    : 0;
  const tierBonus = tierName ? TIER_BONUS[tierName] : fromLatest;

  return ({ origin, destination, fareClass, distance, date }) => {
    // A distance you've saved for the route beats the one in the email, which can be a few miles off.
    const miles = routes[routeId(origin, destination)]?.miles || distance || routeMiles(origin, destination, routes);
    if ((date || today) >= CHOICE_START) {
      const base = basePoints(method, { miles, ...cost });
      return { fp: base, bp: Math.round(base * tierBonus), sp: base };
    }
    const last = flown.find((t) => t.date < CHOICE_START && sameRoute(t, origin, destination));
    const fp = last ? last.flightPoints : miles ? Math.max(MIN_FLIGHT_POINTS, miles) : 0;
    const sameFare = fareClass && flown.find((t) => t.fareClass === fareClass && t.statusPoints > 0);
    const statusRatio = sameFare ? Math.max(1, ratio(sameFare)) : 1;
    return {
      fp,
      bp: Math.round(fp * (tierBonus + statusRatio - 1)),
      sp: Math.round(fp * statusRatio),
    };
  };
}

// The airport trips usually start from.
export function homeAirport(trips, transactions) {
  const counts = new Map();
  const bump = (code) => counts.set(code, (counts.get(code) || 0) + 1);
  trips.forEach((trip) => {
    const first = transactions
      .filter((t) => t.tripId === trip.id && t.origin)
      .sort((a, b) => (a.date < b.date ? -1 : 1));
    // Same-day flights may be stored in any order; the true start isn't a landing that day.
    const day = first.filter((t) => t.date === first[0].date);
    const start = day.find((t) => !day.some((o) => o.destination === t.origin)) || day[0];
    if (start) bump(start.origin);
  });
  return Array.from(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || "";
}

let nextKey = 1;
const makeLeg = (leg) => ({ key: nextKey++, date: "", flightNumber: "", fareClass: "", seat: "", departs: "", arrives: "", distance: 0, points: null, ...leg });

export default function TripBuilder({ home: savedHome = "", initialTripId, initialEmail, shared, trips, transactions, today, method, routes, main = "atmos", programs = [], onSave, onClose, onOther }) {
  const [tripId, setTripId] = useState(initialTripId); // "new", "" for none, or a trip's id
  const [name, setName] = useState(shared?.name || "");
  const [legs, setLegs] = useState(() => (shared?.legs || []).map((l) => makeLeg({ origin: l.from, destination: l.to, date: l.date, flightNumber: l.flight, departs: l.departs, arrives: l.arrives })));
  const [removedIds, setRemovedIds] = useState([]);
  // null means untouched, so an existing trip keeps what it has
  const [paid, setPaid] = useState(null);
  const [paidBy, setPaidBy] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const [ticket, setTicket] = useState(null);
  // Which program these flights earn with. Only Atmos flights get points here.
  const [earnsWith, setEarnsWith] = useState(() => {
    const booked = transactions.find((t) => initialTripId && t.tripId === initialTripId && t.origin && t.planned);
    return booked ? booked.program || "atmos" : main;
  });
  const elsewhere = earnsWith !== "atmos";
  const [paidWithPoints, setByPoints] = useState(false);
  const byPoints = paidWithPoints && !elsewhere;
  const [pointsUsed, setPointsUsed] = useState("");
  const [tier, setTier] = useState(null);

  const trip = trips.find((t) => t.id === tripId) || null;
  const home = useMemo(() => homeAirport(trips, transactions) || savedHome, []);
  const startFrom = useMemo(() => {
    const last = transactions
      .filter((t) => t.tripId === initialTripId && t.destination)
      .sort((a, b) => (a.date < b.date ? 1 : -1))[0];
    return last ? last.destination : home;
  }, []);
  const [draft, setDraft] = useState(shared?.legs.length ? null : { from: startFrom, to: "" }); // the flight being picked, or null
  const [field, setField] = useState("to");
  const [openLeg, setOpenLeg] = useState(null);
  const [pasting, setPasting] = useState(false);
  const [emailText, setEmailText] = useState("");
  const [emailError, setEmailError] = useState("");
  const [notice, setNotice] = useState(shared ? `From ${shared.from || "a friend"}. Check the flights, add your own seats and fare, then save.${shared.plans.length ? ` ${shared.plans.map((p) => p.name).join(" and ")} will be added too.` : ""}` : "");
  const [error, setError] = useState("");
  const [confirmDupes, setConfirmDupes] = useState(false);
  const toRef = useRef(null);

  const estimate = useMemo(() => {
    const already = transactions.filter((t) => tripId && t.tripId === tripId && t.origin && !legs.some((l) => l.id === t.id)).length;
    const share = 1 / Math.max(1, legs.length + already);
    return makeEstimator(
      transactions,
      tier,
      method,
      { award: byPoints, dollars: Number(paid ?? trip?.costCash ?? 0) * share || 0, pointsUsed: Number(pointsUsed) * share || 0 },
      today,
      routes
    );
  }, [transactions, tier, method, routes, byPoints, paid, pointsUsed, legs.length, tripId, trip]);
  const pointsOf = (leg) => {
    if (elsewhere) return { fp: 0, bp: 0, sp: 0 };
    const was = leg.id && transactions.find((t) => t.id === leg.id)?.program; // moved back to Atmos: work its points out
    return (!was && leg.points) || estimate(leg);
  };

  const patchLeg = (key, patch) => {
    setError("");
    setLegs((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  };
  // Later flights that shared the old date move with it, so the trip home needs one date.
  const setLegDate = (key, date) => {
    setError("");
    setLegs((prev) => {
      const i = prev.findIndex((l) => l.key === key);
      const old = prev[i].date;
      let following = true;
      return prev.map((l, j) => {
        if (j < i) return l;
        if (j > i && l.date !== old) following = false;
        return following ? { ...l, date } : l;
      });
    });
  };
  const removeLeg = (leg) => {
    if (leg.id) setRemovedIds((prev) => [...prev, leg.id]);
    const rest = legs.filter((l) => l.key !== leg.key);
    setLegs(rest);
    setOpenLeg(null);
    if (rest.length === 0) setDraft({ from: startFrom, to: "" });
  };

  const addLeg = (from, to) => {
    const last = legs[legs.length - 1];
    setLegs([
      ...legs,
      makeLeg({ origin: from, destination: to, date: last ? last.date : today, fareClass: last ? last.fareClass : "" }),
    ]);
    setDraft(null);
    setError("");
  };
  const startNextLeg = () => {
    setDraft({ from: legs[legs.length - 1].destination, to: "" });
    setField("to");
    setTimeout(() => toRef.current?.focus(), 50);
  };
  const canReturn = legs.length > 0 && legs[0].origin !== legs[legs.length - 1].destination;
  const addReturn = () => {
    setLegs([
      ...legs,
      ...legs
        .slice()
        .reverse()
        .map((l) => makeLeg({ origin: l.destination, destination: l.origin, fareClass: l.fareClass, distance: l.distance })),
    ]);
    setDraft(null);
  };

  // What to offer under the From / To boxes: matches for what's typed, or the usual flights.
  const typed = draft ? draft[field].trim() : "";
  const matches = useMemo(() => {
    if (!draft) return [];
    if (!typed) return [];
    const code = typed.toUpperCase();
    const found = searchAirports(typed)
      .sort((a, b) => Number(b[0].startsWith(code)) - Number(a[0].startsWith(code)))
      .slice(0, 5);
    if (/^[A-Z]{3}$/.test(code) && !found.some(([c]) => c === code)) found.unshift([code, "Use this code"]);
    return found;
  }, [draft, field, typed]);
  const usual = useMemo(() => {
    if (!draft || draft.from.length !== 3) return [];
    const counts = new Map();
    transactions.forEach((t) => {
      if (t.origin === draft.from && t.destination) counts.set(t.destination, (counts.get(t.destination) || 0) + 1);
    });
    return Array.from(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([to]) => to);
  }, [draft?.from, transactions]);
  const fromReady = draft && /^[A-Z]{3}$/.test(draft.from);

  const pick = (code) => {
    if (field === "from") {
      setDraft({ ...draft, from: code });
      setField("to");
      setTimeout(() => toRef.current?.focus(), 50);
    } else if (fromReady) {
      addLeg(draft.from, code);
    }
  };

  const readEmail = (text) => {
    const found = parseTripEmail(text, today);
    if (found.legs.length === 0) {
      setEmailError(
        "No flights found in that text. Copy the whole email, including the part that lists each flight, and paste it again."
      );
      return;
    }
    setEarnsWith("atmos"); // the emails it reads are Alaska's and Hawaiian's
    const codes = found.confirmation.split(", ").filter(Boolean);
    const known = trips.find((t) => codes.some((c) => (t.confirmationCode || "").toUpperCase().includes(c)));
    const mine = known ? transactions.filter((t) => t.tripId === known.id && t.origin) : [];

    // Pair each flight in the email with the one already saved for it, closest match first.
    const pairs = new Map();
    const taken = new Set();
    const tests = [
      (l, t) => t.date === l.date && t.origin === l.origin && t.destination === l.destination,
      (l, t) => t.date === l.date && t.flightNumber === l.flightNumber,
      (l, t) => t.date === l.date && t.origin === l.origin,
      (l, t) => t.date === l.date && t.destination === l.destination,
      (l, t) => t.origin === l.origin && t.destination === l.destination,
    ];
    tests.forEach((test) =>
      found.legs.forEach((l) => {
        if (pairs.has(l)) return;
        const hit = mine.find((t) => !taken.has(t.id) && test(l, t));
        if (hit) {
          pairs.set(l, hit);
          taken.add(hit.id);
        }
      })
    );

    let changed = 0;
    let seatsAdded = false;
    let timesAdded = false;
    const next = [];
    found.legs.forEach((l) => {
      const saved = pairs.get(l);
      if (saved && !saved.planned) return; // already flown: leave it alone
      if (!saved) {
        next.push(makeLeg({ ...l, tag: known ? "New" : "" }));
        if (known) changed++;
        return;
      }
      const moved = saved.origin !== l.origin || saved.destination !== l.destination;
      const differs = moved || saved.date !== l.date || (l.flightNumber && saved.flightNumber !== l.flightNumber);
      const seatMoved = !!l.seat && !!saved.seat && saved.seat !== l.seat;
      const timeMoved =
        (!!l.departs && !!saved.departs && saved.departs !== l.departs) || (!!l.arrives && !!saved.arrives && saved.arrives !== l.arrives);
      if ((l.departs && !saved.departs) || (l.arrives && !saved.arrives)) timesAdded = true;
      if (differs || seatMoved || timeMoved) changed++;
      if (l.seat && !saved.seat) seatsAdded = true;
      next.push(
        makeLeg({
          ...l,
          id: saved.id,
          fareClass: l.fareClass || saved.fareClass || "",
          seat: l.seat || saved.seat || "",
          departs: l.departs || saved.departs || "",
          arrives: l.arrives || saved.arrives || "",
          tag: differs ? `Was ${saved.origin} to ${saved.destination}${saved.date !== l.date ? `, ${shortDate(saved.date)}` : ""}` : [timeMoved && `Was ${timesLine(saved)}`, seatMoved && `Seat was ${saved.seat}`].filter(Boolean).join(". "),
          points: moved
            ? null
            : { fp: saved.flightPoints || 0, bp: (saved.bonusPoints || 0) + (saved.nonStatusPoints || 0), sp: saved.statusPoints || 0 },
        })
      );
    });
    mine
      .filter((t) => t.planned && !taken.has(t.id))
      .forEach((t) =>
        next.push(
          makeLeg({
            id: t.id,
            origin: t.origin,
            destination: t.destination,
            date: t.date,
            flightNumber: t.flightNumber || "",
            fareClass: t.fareClass || "",
            seat: t.seat || "",
            departs: t.departs || "",
            arrives: t.arrives || "",
            tag: "Not in this email",
            points: { fp: t.flightPoints || 0, bp: (t.bonusPoints || 0) + (t.nonStatusPoints || 0), sp: t.statusPoints || 0 },
          })
        )
      );
    if (next.length === 0) {
      setEmailError(`You've already logged every flight in this email, under "${known.name}".`);
      return;
    }

    setTripId(known ? known.id : "new");
    if (!known) setName(found.name);
    setLegs(next);
    setRemovedIds([]);
    setDraft(null);
    setTier(found.tier);
    setConfirmation(found.confirmation || null);
    setTicket(found.ticket || null);
    setPaid(found.price !== null ? String(found.price) : null);
    const redeemed = known ? mine.some((t) => t.sign === "redeem") : found.points !== null;
    setByPoints(redeemed);
    setPointsUsed(!known && found.points ? String(found.points) : "");
    const missing = [
      !found.confirmation && "a confirmation code",
      !found.ticket && "a ticket number",
      found.price === null && "a price",
      !found.hasSeats && "a seat for each flight",
      !found.hasTimes && "times for each flight",
    ].filter(Boolean);
    setNotice(
      (known
        ? changed
          ? `You already have this trip. Saving updates it, and ${changed === 1 ? "1 flight is" : `${changed} flights are`} different from what you had.`
          : `You already have this trip, and its flights match.${
              seatsAdded || timesAdded
                ? ` Saving adds your ${[seatsAdded && "seats", timesAdded && "flight times"].filter(Boolean).join(" and ")}.`
                : ""
            }`
        : `Found ${next.length} ${next.length === 1 ? "flight" : "flights"}. Give it a quick check before you save.`) +
        (missing.length ? ` The email didn't show ${missing.join(" or ")}.` : "")
    );
    setEmailError("");
    setEmailText("");
    setPasting(false);
    setError("");
  };
  // A forwarded email: read it straight away. If no flights turn up, show its text and say so.
  useEffect(() => {
    if (initialEmail === undefined) return;
    setEmailText(initialEmail);
    setPasting(true);
    readEmail(initialEmail);
  }, []);
  const pasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        setEmailText(text);
        readEmail(text);
        return;
      }
      setEmailError("Nothing's been copied yet. Open the email, select all and copy, then come back.");
    } catch {
      setEmailError("Your browser didn't allow that. Press and hold in the box below and choose Paste.");
    }
  };

  const autoName = legs.length
    ? cityOf(
        legs
          .map((l) => l.destination)
          .sort((a, b) => airportDistance(legs[0].origin, b) - airportDistance(legs[0].origin, a))[0]
      )
    : "Trip name";
  const usedTotal = Math.max(0, Number(pointsUsed) || 0);
  const updating = legs.some((l) => l.id); // changing flights already saved
  const total = byPoints ? -usedTotal : legs.reduce((s, l) => s + pointsOf(l).fp + pointsOf(l).bp, 0);
  const dates = legs.map((l) => l.date).filter(Boolean).sort();

  const isLogged = (l) =>
    transactions.some(
      (t) =>
        t.id !== l.id && !removedIds.includes(t.id) && t.date === l.date && t.origin === l.origin && t.destination === l.destination
    );

  const save = () => {
    const undated = legs.find((l) => !l.date);
    if (undated) {
      setError(`Add a date for ${undated.origin} to ${undated.destination}.`);
      return;
    }
    const dupes = legs.filter(isLogged);
    if (dupes.length && !confirmDupes) {
      setConfirmDupes(true);
      setError(
        `You've already logged ${dupes.map((l) => `${l.origin} to ${l.destination}`).join(", ")} on ${
          dupes.length === 1 ? "that day" : "those days"
        }. Save again if you want both.`
      );
      return;
    }
    const entries = legs.map((l, i) => {
      const p = pointsOf(l);
      const saved = l.id ? transactions.find((t) => t.id === l.id) : null;
      const redeem = byPoints || saved?.sign === "redeem";
      const base = {
        date: l.date,
        origin: l.origin,
        destination: l.destination,
        flightNumber: l.flightNumber,
        fareClass: l.fareClass,
        seat: l.seat,
        departs: l.departs,
        arrives: l.arrives,
        description: autoDescription(l),
        sign: redeem ? "redeem" : "earn",
        flightPoints: redeem ? 0 : p.fp,
        bonusPoints: redeem ? 0 : p.bp,
        nonStatusPoints: 0,
        statusPoints: p.sp,
        redeemPoints: redeem ? (saved ? saved.redeemPoints || 0 : i === 0 ? usedTotal : 0) : 0,
        planned: l.date > today,
        program: elsewhere ? earnsWith : undefined,
      };
      return l.id ? { ...base, id: l.id, planned: saved?.planned ?? base.planned } : { ...base, notes: "" };
    });
    const tripPatch = tripId
      ? {
          ...(tripId === "new" ? { name: name.trim() || autoName } : {}),
          ...(paid !== null ? { costCash: Math.max(0, Number(paid) || 0) } : {}),
          ...(paidBy !== null ? { paidWork: paidBy.includes("work"), paidPersonal: paidBy.includes("personal") } : {}),
          ...(confirmation !== null ? { confirmationCode: confirmation.trim() } : {}),
          ...(ticket !== null ? { ticketNumber: ticket.trim() } : {}),
        }
      : {};
    onSave({ tripId, tripPatch, entries, removedIds });
  };

  const close = () => {
    if (legs.length === 0 || window.confirm("Leave without saving this trip?")) onClose();
  };
  const active = openLeg !== null ? legs.find((l) => l.key === openLeg) : null;
  const setPoint = (k, v) => patchLeg(active.key, { points: { ...pointsOf(active), [k]: Math.max(0, Number(v) || 0) } });
  const title = updating ? "Update trip" : trip ? "Add to trip" : "Add a trip";

  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
      <div className="sheet-body">
        <div className="screen-head">
          <h1>{title}</h1>
          <button className="round-btn" onClick={close} aria-label="Close">
            <X size={20} strokeWidth={1.8} />
          </button>
        </div>

        {legs.length === 0 && (
          <div className="trip-starts">
            <button className="btn btn-ghost" onClick={() => setPasting(true)}>
              <ClipboardPaste size={18} /> Paste a confirmation email
            </button>
            {onOther && (
              <button className="btn btn-ghost" onClick={onOther}>
                <CreditCard size={18} /> Add card points or a bonus
              </button>
            )}
          </div>
        )}
        {notice && (
          <p className="form-notice" role="status">
            {notice}
          </p>
        )}

        <div className="group trip-left">
        <div className="pass pass-solid pass-form trip-form">
          <div className="trip-form-head">
            {tripId === "new" ? (
              <input
                aria-label="Trip name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={autoName}
              />
            ) : (
              <span className="pass-title">{trip ? trip.name : "Not in a trip"}</span>
            )}
            {dates.length > 0 && (
              <span className="pass-dates">
                {shortDate(dates[0])}
                {dates[dates.length - 1] !== dates[0] ? ` to ${shortDate(dates[dates.length - 1])}` : ""}
              </span>
            )}
          </div>
          <div className="pass-perf" aria-hidden="true" />
          {legs.map((l) => {
            const p = pointsOf(l);
            return (
              <div className="leg" key={l.key}>
                <button
                  className="leg-top"
                  onClick={() => setOpenLeg(l.key)}
                  aria-label={`Change ${l.origin} to ${l.destination}`}
                >
                  <span className="leg-route">
                    {l.origin}
                    <ArrowRight size={20} strokeWidth={2.4} />
                    {l.destination}
                  </span>
                  <span className="leg-points">
                    {elsewhere ? "" : byPoints ? `${signed(p.sp)} status` : signed(p.fp + p.bp)}
                    <ChevronRight size={16} />
                  </span>
                </button>
                {l.tag && <span className="pass-tag">{l.tag}</span>}
                <div className="leg-fields">
                  <label>
                    <span>Date</span>
                    <input type="date" value={l.date} onChange={(e) => setLegDate(l.key, e.target.value)} />
                  </label>
                  <label>
                    <span>Flight</span>
                    <input
                      value={l.flightNumber}
                      onChange={(e) => patchLeg(l.key, { flightNumber: e.target.value.toUpperCase().replace(/\s+/g, "") })}
                      placeholder="AS123"
                      autoCapitalize="characters"
                      autoCorrect="off"
                    />
                  </label>
                  <label>
                    <span>Fare</span>
                    <input
                      value={l.fareClass}
                      onChange={(e) => patchLeg(l.key, { fareClass: e.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2) })}
                      placeholder="Q"
                      autoCapitalize="characters"
                    />
                  </label>
                  <label>
                    <span>Seat</span>
                    <input
                      value={l.seat}
                      onChange={(e) => patchLeg(l.key, { seat: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3) })}
                      placeholder="12A"
                      autoCapitalize="characters"
                      autoCorrect="off"
                    />
                  </label>
                </div>
                <div className="time-fields">
                  <label>
                    <span>Leaves</span>
                    <input type="time" value={l.departs} onChange={(e) => patchLeg(l.key, { departs: e.target.value })} />
                  </label>
                  <label>
                    <span>Lands</span>
                    <input type="time" value={l.arrives} onChange={(e) => patchLeg(l.key, { arrives: e.target.value })} />
                  </label>
                  {flightTimes(l) && <span className="time-length">{fmtLength(flightTimes(l).minutes)}</span>}
                </div>
              </div>
            );
          })}
          {draft && (
            <div className="leg-draft">
              <label className="code-field">
                <span>From</span>
                <input
                  className={draft.from.length > 3 ? "long" : ""}
                  value={draft.from}
                  onFocus={() => setField("from")}
                  onChange={(e) => setDraft({ ...draft, from: e.target.value.toUpperCase() })}
                  placeholder="ITO"
                  autoCorrect="off"
                  autoComplete="off"
                />
              </label>
              <FlightArc />
              <label className="code-field code-field-end">
                <span>To</span>
                <input
                  ref={toRef}
                  className={draft.to.length > 3 ? "long" : ""}
                  value={draft.to}
                  onFocus={() => setField("to")}
                  onChange={(e) => setDraft({ ...draft, to: e.target.value.toUpperCase() })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && matches[0]) pick(matches[0][0]);
                  }}
                  placeholder="HNL"
                  autoCorrect="off"
                  autoComplete="off"
                />
              </label>
            </div>
          )}
        </div>

        {draft && (
          <>
            <div className="form-list pick-list">
              <div className="pick-head">
                {typed && !(field === "from" && fromReady && matches.length === 1)
                  ? "Choose an airport"
                  : usual.length
                  ? `Your usual flights from ${cityOf(draft.from)}`
                  : "Type a city or airport code"}
              </div>
              {typed
                ? matches.map(([code, city]) => (
                    <button key={code} onClick={() => pick(code)}>
                      <span>{city}</span>
                      <strong>{code}</strong>
                    </button>
                  ))
                : usual.map((to) => {
                    const p = estimate({ origin: draft.from, destination: to });
                    return (
                      <button key={to} onClick={() => addLeg(draft.from, to)}>
                        <span>
                          {cityOf(to)} <small>{to}</small>
                        </span>
                        {!elsewhere && <strong>{signed(p.fp + p.bp)}</strong>}
                      </button>
                    );
                  })}
              {typed && matches.length === 0 && <div className="pick-head muted">No airport matches that.</div>}
            </div>
            {legs.length > 0 && (
              <button className="link-btn" onClick={() => setDraft(null)}>
                Cancel this flight
              </button>
            )}
          </>
        )}

        {legs.length > 0 && !draft && (
          <>
            <div className="btn-row">
              <button className="btn btn-ghost" onClick={startNextLeg}>
                <Plus size={18} /> Next flight
              </button>
              {canReturn && (
                <button className="btn btn-ghost" onClick={addReturn}>
                  <Repeat size={18} /> Add return
                </button>
              )}
            </div>
            <p className="hint">
              {elsewhere
                ? `These flights won't add Atmos points. After you fly, update your balance under Your programs.`
                : <>{method !== "distance" && legs.some((l) => l.date >= CHOICE_START)
                ? method === "price"
                  ? "2027 flights are estimated at 5 points per $1 of the total paid. Taxes don't earn, so expect a bit less."
                  : "2027 flights are estimated at 500 points each."
                : legs.some((l) => l.date >= CHOICE_START)
                ? "2027 flights are estimated at 1 point per mile, with no 500 point minimum."
                : "Points are estimated from your past flights."}{" "}
              They count once you've flown. Tap a flight to change them.</>}
            </p>
          </>
        )}
        </div>
        {legs.length > 0 && !draft && (
          <>
            <div className="form-list">
              {(programs.length > 0 || elsewhere) && (
                <label>
                  <span>Earns with</span>
                  <select value={earnsWith} onChange={(e) => setEarnsWith(e.target.value)}>
                    <option value="atmos">Atmos</option>
                    {elsewhere && !programs.some((p) => p.id === earnsWith) && <option value={earnsWith}>Another program</option>}
                    {programs.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                <span>Trip</span>
                <select value={tripId} onChange={(e) => setTripId(e.target.value)} disabled={legs.some((l) => l.id)}>
                  <option value="new">New trip</option>
                  <option value="">Not in a trip</option>
                  {trips.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
              {tripId !== "" && (
                <>
                  <label>
                    <span>Total paid ($)</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      value={paid ?? (trip?.costCash || "")}
                      onChange={(e) => setPaid(e.target.value)}
                      placeholder="0"
                    />
                  </label>
                  <label>
                    <span>Paid by</span>
                    <select
                      value={paidBy ?? `${trip?.paidWork ? "work" : ""}${trip?.paidPersonal ? "personal" : ""}`}
                      onChange={(e) => setPaidBy(e.target.value)}
                    >
                      <option value="">Not marked</option>
                      <option value="personal">Personal</option>
                      <option value="work">Work</option>
                      <option value="workpersonal">Both</option>
                    </select>
                  </label>
                  <label>
                    <span>Confirmation code</span>
                    <input
                      value={confirmation ?? (trip?.confirmationCode || "")}
                      onChange={(e) => setConfirmation(e.target.value.toUpperCase())}
                      placeholder="Optional"
                      autoCapitalize="characters"
                      autoCorrect="off"
                    />
                  </label>
                  <label>
                    <span>Ticket number</span>
                    <input
                      value={ticket ?? (trip?.ticketNumber || "")}
                      onChange={(e) => setTicket(e.target.value)}
                      placeholder="Optional"
                    />
                  </label>
                </>
              )}
              {!updating && !elsewhere && (
                <label>
                  <span>Booked with points</span>
                  <input type="checkbox" checked={byPoints} onChange={(e) => setByPoints(e.target.checked)} />
                </label>
              )}
              {byPoints && !updating && (
                <label>
                  <span>Points used</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    value={pointsUsed}
                    onChange={(e) => setPointsUsed(e.target.value)}
                    placeholder="0"
                  />
                </label>
              )}
            </div>
          </>
        )}

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </div>

      {legs.length > 0 && !draft && (
        <div className="sheet-foot">
          <button className="save-btn" onClick={save}>
            {confirmDupes && error
              ? "Save anyway"
              : `Save ${legs.length} ${legs.length === 1 ? "flight" : "flights"}${total && !(byPoints && updating) ? `, ${signed(total)}` : ""}`}
          </button>
        </div>
      )}

      {active && (
        <Modal title={`${active.origin} to ${active.destination}`} onClose={() => setOpenLeg(null)}>
          <div className="add-card">
            <div className="field-row">
              {[
                ["From", "origin"],
                ["To", "destination"],
              ].map(([label, k]) => (
                <label className="field" key={k}>
                  <span>{label}</span>
                  <input
                    value={active[k]}
                    maxLength={3}
                    autoCapitalize="characters"
                    onChange={(e) => patchLeg(active.key, { [k]: e.target.value.toUpperCase().trim(), points: null, distance: 0 })}
                  />
                </label>
              ))}
            </div>
            {!elsewhere && <div className={`points-fields ${byPoints ? "points-fields-one" : ""}`}>
              {[
                ["Flight points", "fp"],
                ["Bonus points", "bp"],
                ["Status points", "sp"],
              ]
                .filter(([, k]) => !byPoints || k === "sp")
                .map(([label, k]) => (
                  <label className="points-field" key={k}>
                    <span>{label}</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      value={pointsOf(active)[k] || ""}
                      onChange={(e) => setPoint(k, e.target.value)}
                      placeholder="0"
                    />
                  </label>
                ))}
            </div>}
            {active.points && !elsewhere && (
              <button className="link-btn" onClick={() => patchLeg(active.key, { points: null })}>
                Use the usual points for this route
              </button>
            )}
            <button className="btn btn-ghost danger-text" onClick={() => removeLeg(active)}>
              <Trash2 size={16} /> Remove this flight
            </button>
            <button className="btn btn-primary" onClick={() => setOpenLeg(null)}>
              Done
            </button>
          </div>
        </Modal>
      )}

      {pasting && (
        <Modal title={initialEmail === undefined ? "Paste your email" : "Your forwarded email"} onClose={() => setPasting(false)}>
          <div className="add-card">
            <p className="hint">
              Open your Alaska or Hawaiian confirmation email, select all and copy, then come back here. The text is read on
              your device and isn't saved.
            </p>
            <button className="btn btn-primary" onClick={pasteFromClipboard}>
              <ClipboardPaste size={18} /> Paste what I copied
            </button>
            <textarea
              className="email-box"
              aria-label="Email text"
              value={emailText}
              onChange={(e) => {
                setEmailText(e.target.value);
                setEmailError("");
              }}
              placeholder="Or press and hold here to paste"
            />
            {emailError && (
              <p className="form-error" role="alert">
                {emailError}
              </p>
            )}
            {emailText.trim() && (
              <button className="btn btn-ghost" onClick={() => readEmail(emailText)}>
                Find my flights
              </button>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
