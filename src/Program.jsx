import React, { useMemo, useState } from "react";
import { Check, ExternalLink } from "lucide-react";
import { cityOf } from "./airports";
import { bookedFlights, CHOICE_URL, compareMethods, mapMiles, METHODS, milestonesFor, routeId, RULES_URL, TIER_PERKS, TIERS } from "./atmosRules";

export function EarnMethod({ method, transactions, trips, routes, yearNow, onSave }) {
  const [pick, setPick] = useState(method);
  const booked = useMemo(() => bookedFlights(transactions), [transactions]);
  const lastYear = useMemo(() => {
    const y = String(yearNow);
    return transactions.filter((t) => t.origin && t.destination && !t.planned && t.date?.startsWith(y));
  }, [transactions, yearNow]);
  const ahead = useMemo(() => compareMethods(booked, transactions, trips, routes), [booked]);
  const past = useMemo(() => compareMethods(lastYear, transactions, trips, routes), [lastYear]);
  const basis = booked.length ? ahead : past;
  const best = booked.length || lastYear.length ? Object.keys(METHODS).reduce((a, b) => (basis[b] > basis[a] ? b : a)) : null;

  return (
    <div className="program">
      <p className="hint">
        Starting January 1, 2027, Alaska lets you choose how flights earn. If you've never chosen, you earn by distance. The
        numbers below are status points for your own flights.
      </p>
      <div className="method-list" role="radiogroup" aria-label="How you earn">
        {Object.entries(METHODS).map(([key, m]) => (
          <button key={key} role="radio" aria-checked={pick === key} className={`method ${pick === key ? "on" : ""}`} onClick={() => setPick(key)}>
            <span className="method-head">
              <span className="display-sm">{m.name}</span>
              {best === key && <em>Most for you</em>}
              <i>{pick === key && <Check size={14} strokeWidth={3} />}</i>
            </span>
            <span className="muted">{m.rule}</span>
            {(booked.length > 0 || lastYear.length > 0) && (
              <span className="method-numbers">
                {booked.length > 0 && (
                  <span>
                    <small>
                      Your {booked.length} booked flight{booked.length === 1 ? "" : "s"}
                    </small>
                    <strong className="num num-sm">{ahead[key].toLocaleString()}</strong>
                  </span>
                )}
                {lastYear.length > 0 && (
                  <span>
                    <small>Your {yearNow} flights</small>
                    <strong className="num num-sm">{past[key].toLocaleString()}</strong>
                  </span>
                )}
              </span>
            )}
          </button>
        ))}
      </div>
      <p className="hint">
        Price paid is a high guess. It uses what you logged for each trip, and taxes and fees don't earn. Award flights earn status
        points only: {METHODS[pick].award.charAt(0).toLowerCase() + METHODS[pick].award.slice(1)}. Saver fares earn nothing.
      </p>
      {pick !== method ? (
        <button className="btn btn-primary" onClick={() => onSave(pick)}>
          Use {METHODS[pick].name.toLowerCase()}
          {booked.length > 0 && ` and update ${booked.length} booked flight${booked.length === 1 ? "" : "s"}`}
        </button>
      ) : (
        <p className="method-current">
          <Check size={16} /> This app is set to {METHODS[method].name.toLowerCase()}.
        </p>
      )}
      <p className="hint">
        This sets how the app estimates your points. To change what you really earn, choose on Alaska's site too. You can switch once
        a year.
      </p>
      <a className="btn btn-ghost" href={CHOICE_URL} target="_blank" rel="noreferrer">
        Open Alaska's page <ExternalLink size={16} />
      </a>
    </div>
  );
}

export function TierBenefits({ children }) {
  return (
    <div className="tier-benefits">
      {TIERS.map((tier) => (
        <div className="tier-benefit-card" key={tier.name}>
          <div className="tier-benefit-head">
            <span>
              {tier.name} <span className="oneworld-badge">oneworld {tier.oneworld}</span>
            </span>
            <span className="tier-benefit-threshold">{tier.threshold.toLocaleString()} pts</span>
          </div>
          <ul className="tier-benefit-list">
            {TIER_PERKS[tier.name].map((perk) => (
              <li key={perk}>{perk}</li>
            ))}
          </ul>
        </div>
      ))}
      <p className="hint">
        Million Miler: 1,000,000 lifetime miles gives you Gold for life, 2,000,000 gives you Platinum and 3,000,000 gives you
        Titanium. From the first million, you also start each year with 20,000 status points.
      </p>
      <p className="hint">
        Checked against Alaska's site on December 27, 2026.{" "}
        <a href={RULES_URL} target="_blank" rel="noreferrer">
          See what's new for 2027
        </a>
      </p>
      {children}
    </div>
  );
}

export function Milestones({ year: thisYear, status: thisStatus, showNext }) {
  const [year, setYear] = useState(thisYear);
  const status = year === thisYear ? thisStatus : 0;
  const list = milestonesFor(year);
  const next = list.find((m) => status < m.at);
  return (
    <div className="tier-benefits">
      <p className="hint">
        Along the way, Alaska lets you pick a perk. These are the choices for {year}, and you make them on Alaska's site.
      </p>
      {showNext && (
        <div className="segmented">
          {[thisYear, thisYear + 1].map((y) => (
            <button key={y} aria-pressed={year === y} onClick={() => setYear(y)}>
              {y}
            </button>
          ))}
        </div>
      )}
      {list.map((m) => (
        <div className="tier-benefit-card" key={m.at}>
          <div className="tier-benefit-head">
            <span>{m.at.toLocaleString()}</span>
            <span className={status >= m.at ? "milestone-done" : "muted"}>
              {status >= m.at ? "Reached" : m === next ? `${(m.at - status).toLocaleString()} to go` : `Pick ${m.pick}`}
            </span>
          </div>
          {(status >= m.at || m === next) && <p className="milestone-pick">Pick {m.pick}</p>}
          <ul className="tier-benefit-list">
            {m.perks.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

const SOURCE = { you: "You set this", flown: "From your flights", booked: "From a booked flight" };

export function RouteList({ routes, transactions, onSet }) {
  const [draft, setDraft] = useState({});
  const list = useMemo(() => {
    const flights = {};
    for (const t of transactions) {
      if (!t.origin || !t.destination || t.origin === t.destination) continue;
      const id = routeId(t.origin, t.destination);
      flights[id] = (flights[id] || 0) + 1;
    }
    return [...new Set([...Object.keys(flights), ...Object.keys(routes)])]
      .map((id) => {
        const [a, b] = id.split("-");
        return { id, a, b, count: flights[id] || 0, map: mapMiles(a, b) };
      })
      .sort((x, y) => y.count - x.count || (x.id < y.id ? -1 : 1));
  }, [transactions, routes]);

  // Clearing the box goes back to what the flights show.
  const commit = (id, shown) => {
    if (!(id in draft)) return;
    const typed = Math.round(Number(draft[id]) || 0);
    setDraft(({ [id]: _, ...rest }) => rest);
    if (typed !== shown) onSet(id, typed > 0 ? typed : null);
  };

  return (
    <div className="program">
      <p className="hint">
        The miles Alaska counts for each route, the same in both directions. New flights fill these in for you, and the list
        updates itself as you log more.
      </p>
      {list.length === 0 && <p className="empty">Your routes show up here once you log a flight.</p>}
      {list.length > 0 && (
        <div className="form-list route-miles">
          {list.map(({ id, a, b, count, map }) => {
            const saved = routes[id];
            const shown = saved?.miles || map;
            return (
              <label key={id}>
                <span>
                  {cityOf(a)} and {cityOf(b)}
                  <small>
                    {a}-{b}, {count === 1 ? "1 flight" : `${count} flights`}. {saved ? SOURCE[saved.from] : "Measured on a map"}
                  </small>
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  aria-label={`Miles, ${a} to ${b}`}
                  value={draft[id] ?? (shown || "")}
                  onChange={(e) => setDraft({ ...draft, [id]: e.target.value })}
                  onBlur={() => commit(id, shown)}
                  onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                  placeholder="Miles"
                />
              </label>
            );
          })}
        </div>
      )}
      <p className="hint">To correct one, type over it. Clear it to go back to the number from your flights.</p>
    </div>
  );
}
