import React, { useMemo, useState } from "react";
import { airportDistance } from "./geo";
import { cityOf } from "./airports";
import { basePoints, flightValue, METHODS, routeMiles, statusEnds, TIERS } from "./atmosRules";

const money = (n) => `$${Math.round(n).toLocaleString()}`;
const perPoint = (n) => (n >= 1 ? `$${n.toFixed(2)}` : `${(n * 100).toFixed(n < 0.1 ? 1 : 0)}\u00a2`);
const yearIn = (t) => Number((t.date || "").slice(0, 4));

// Where the year stands: status points already earned, and the ones your booked flights will add.
export function planProgress(year, transactions) {
  const inYear = transactions.filter((t) => yearIn(t) === year);
  const sum = (list) => list.reduce((s, t) => s + (t.statusPoints || 0), 0);
  const bookedList = inYear.filter((t) => t.planned);
  return {
    earned: sum(inYear.filter((t) => !t.planned && !t.statusUnconfirmed)),
    booked: sum(bookedList),
    flights: bookedList.filter((t) => t.origin && t.destination).length,
  };
}

// The tier worth aiming for: the one you hold now, or the next one up once the year has covered it.
export function defaultGoal(heldTier, total) {
  return (heldTier && total < heldTier.threshold ? heldTier : TIERS.find((t) => total < t.threshold)) || TIERS[TIERS.length - 1];
}

// Paid trips from the last two years, averaged by the farthest place each one went, and valued
// under the current earning rules.
function pastDestinations(year, method, transactions, trips, routes) {
  const groups = new Map();
  for (const trip of trips) {
    const legs = transactions
      .filter((t) => t.tripId === trip.id && t.origin && t.destination && t.date)
      .sort((a, b) => (a.date < b.date ? -1 : 1));
    if (!(trip.costCash > 0) || !legs.length || legs.some((t) => t.sign === "redeem") || yearIn(legs[0]) < year - 2) continue;
    const home = legs[0].origin;
    const far = legs.map((t) => t.destination).reduce((a, b) => (airportDistance(home, b) > airportDistance(home, a) ? b : a));
    const g = groups.get(far) || { code: far, trips: 0, cost: 0, status: 0 };
    g.trips++;
    g.cost += trip.costCash;
    g.status += legs.reduce((s, t) => s + flightValue(method, t, transactions, trips, routes), 0);
    groups.set(far, g);
  }
  return [...groups.values()]
    .filter((g) => g.status > 0)
    .map((g) => ({ ...g, cost: g.cost / g.trips, status: Math.round(g.status / g.trips), rate: g.cost / g.status }))
    .sort((a, b) => a.rate - b.rate);
}

export function PlanBar({ earned, booked, goal }) {
  const pct = (n) => `${Math.min(100, (n / goal) * 100)}%`;
  return (
    <span className="plan-bar" aria-hidden="true">
      <i className="plan-booked" style={{ width: pct(earned + booked) }} />
      <i className="plan-earned" style={{ width: pct(earned) }} />
    </span>
  );
}

export function StatusPlanner({ year, today, heldTier, method, transactions, trips, routes }) {
  const { earned, booked, flights } = useMemo(() => planProgress(year, transactions), [year, transactions]);
  const total = earned + booked;
  const [goalName, setGoalName] = useState(() => defaultGoal(heldTier, total).name);
  const goal = TIERS.find((t) => t.name === goalName);
  const left = Math.max(0, goal.threshold - total);
  const [route, setRoute] = useState("");
  const [back, setBack] = useState(true);
  const [price, setPrice] = useState("");
  const [showAll, setShowAll] = useState(false);
  const past = useMemo(() => pastDestinations(year, method, transactions, trips, routes), [year, method, transactions, trips, routes]);

  const month = today.startsWith(String(year)) ? Number(today.slice(5, 7)) : 1;
  const monthly = Math.ceil(left / (13 - month));

  const typed = route.toUpperCase().split(/[^A-Z]+/).filter(Boolean);
  const codes = typed.filter((c) => c.length === 3);
  const stops = back ? [...codes, ...codes.slice(0, -1).reverse()] : codes;
  const legs = stops.slice(1).map((to, i) => ({ from: stops[i], to, miles: routeMiles(stops[i], to, routes) }));
  const cost = Math.max(0, Number(price) || 0);
  const unknown = method === "distance" ? legs.find((l) => !l.miles) : null;
  const ready = typed.length > 1 && typed.length === codes.length && !unknown;
  const worth = ready
    ? legs.reduce((s, l) => s + basePoints(method, { miles: l.miles, dollars: cost / legs.length }), 0)
    : 0;

  return (
    <div className="program">
      <div className="segmented" role="group" aria-label="Tier to aim for">
        {TIERS.map((t) => (
          <button key={t.name} aria-pressed={t.name === goalName} onClick={() => setGoalName(t.name)}>
            {t.name}
          </button>
        ))}
      </div>

      <div className="card">
        <span className="muted">{left ? `To go for ${goal.name} in ${year}` : `${goal.name} is covered for ${year}`}</span>
        <strong className="trend-figure">{left.toLocaleString()}</strong>
        <PlanBar earned={earned} booked={booked} goal={goal.threshold} />
        <div className="plan-facts">
          <span>
            <small>Earned</small>
            <strong className="num num-sm">{earned.toLocaleString()}</strong>
          </span>
          <span>
            <small>{flights === 1 ? "1 booked flight" : `${flights} booked flights`}</small>
            <strong className="num num-sm">{booked.toLocaleString()}</strong>
          </span>
          <span>
            <small>You need</small>
            <strong className="num num-sm">{goal.threshold.toLocaleString()}</strong>
          </span>
        </div>
        <p className="hint">
          {left > 0 && `That's about ${monthly.toLocaleString()} a month through December. `}
          {goal.name} earned in {year} lasts through {statusEnds(year)}.
        </p>
      </div>

      <h4 className="plan-title">Check a trip before you book</h4>
      <div className="form-list">
        <label>
          <span>Airports</span>
          <input
            type="text"
            value={route}
            onChange={(e) => setRoute(e.target.value)}
            placeholder="ITO HNL LAS"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck="false"
          />
        </label>
        <label>
          <span>And back the same way</span>
          <input type="checkbox" checked={back} onChange={(e) => setBack(e.target.checked)} />
        </label>
        <label>
          <span>Price ($)</span>
          <input type="number" inputMode="decimal" min="0" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0" />
        </label>
      </div>
      {unknown && <p className="form-error">I don't know the distance from {unknown.from} to {unknown.to}. Check the airport codes.</p>}
      {!unknown && !ready && typed.length > 1 && <p className="hint">Use 3-letter airport codes, in the order you'd fly them.</p>}
      {ready && (
        <div className="card plan-result" aria-live="polite">
          <div className="plan-facts">
            <span>
              <small>Status points</small>
              <strong className="num num-sm">{worth.toLocaleString()}</strong>
            </span>
            <span>
              <small>Cost per point</small>
              <strong className="num num-sm">{cost > 0 && worth > 0 ? perPoint(cost / worth) : "\u2013"}</strong>
            </span>
            <span>
              <small>Left after</small>
              <strong className="num num-sm">{Math.max(0, left - worth).toLocaleString()}</strong>
            </span>
          </div>
        </div>
      )}

      {past.length > 0 && (
        <>
          <h4 className="plan-title">What past trips cost per point</h4>
          <div className="form-list pick-list plan-list">
            {(showAll ? past : past.slice(0, 5)).map((g) => (
              <div className="plan-row" key={g.code}>
                <span>
                  {cityOf(g.code) || g.code}
                  <small>
                    {g.trips > 1 ? `${g.trips} trips, about ${money(g.cost)} each` : `1 trip, ${money(g.cost)}`}
                  </small>
                </span>
                <span>
                  <strong>{perPoint(g.rate)}</strong>
                  <small>{g.status.toLocaleString()} status</small>
                </span>
              </div>
            ))}
          </div>
          {past.length > 5 && (
            <button className="btn btn-ghost" onClick={() => setShowAll(!showAll)}>
              {showAll ? "Show fewer" : `Show all ${past.length}`}
            </button>
          )}
          <p className="hint">
            What you paid per status point, using the prices you logged and the {year} rules for earning by{" "}
            {METHODS[method].name.toLowerCase()}. Award trips are left out. Saver fares earn nothing, so check the fare first.
          </p>
        </>
      )}
    </div>
  );
}
