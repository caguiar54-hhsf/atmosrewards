import React, { useState } from "react";
import { METHODS, routeMiles } from "./atmosRules";
import { compareFare } from "./fareChoice";

const digits = (v) => v.replace(/\D/g, "").slice(0, 7);
const dollars = (v) => v.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1").replace(/(\.\d{2}).*/, "$1").slice(0, 9);
const show = (v) => (v === "" ? "" : Number(v).toLocaleString());

export default function PointsOrCash({ home, method, routes, tier, balance, cents, money }) {
  const [f, setF] = useState({ cash: "", points: "", fees: "", from: home || "", to: "", stops: 0 });
  const [round, setRound] = useState(true);
  const [saver, setSaver] = useState(false);
  const set = (patch) => setF((prev) => ({ ...prev, ...patch }));
  const code = (key) => (e) => set({ [key]: e.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3) });
  const ways = round ? 2 : 1;
  const route = f.from.length === 3 && f.to.length === 3 && f.from !== f.to;
  const miles = route ? (routeMiles(f.from, f.to, routes) || 0) * ways : 0;
  const cash = Number(f.cash) || 0;
  const points = Number(f.points) || 0;
  const ready = cash > 0 && points > 0;
  const knows = method !== "distance" || miles > 0; // whether what it earns can be worked out
  const r = ready && knows && compareFare({ cash, points, fees: Number(f.fees) || 0, miles, flights: (1 + f.stops) * ways, method, bonus: tier?.bonus || 0, saver, cents });
  const whole = (v) => money(Math.round(v));

  return (
    <div className="fare">
      <p className="hint">Look up the same flight both ways on alaskaair.com, then type in the two prices for one person.</p>
      <div className="points-fields points-fields-two">
        <label className="points-field">
          <span>Price in cash ($)</span>
          <input inputMode="decimal" placeholder="0" value={f.cash} onChange={(e) => set({ cash: dollars(e.target.value) })} />
        </label>
        <label className="points-field">
          <span>Price in points</span>
          <input inputMode="numeric" placeholder="0" value={show(f.points)} onChange={(e) => set({ points: digits(e.target.value) })} />
        </label>
      </div>
      <div className="form-list">
        <label>
          <span>Taxes with points ($)</span>
          <input inputMode="decimal" placeholder="5.60" value={f.fees} onChange={(e) => set({ fees: dollars(e.target.value) })} />
        </label>
        <div className="form-note">
          <span>Route</span>
          <span className="fare-route">
            <input aria-label="From" placeholder="ITO" value={f.from} onChange={code("from")} autoCorrect="off" autoCapitalize="characters" /> to{" "}
            <input aria-label="To" placeholder="LAS" value={f.to} onChange={code("to")} autoCorrect="off" autoCapitalize="characters" />
          </span>
        </div>
        <label>
          <span>Round trip</span>
          <input type="checkbox" checked={round} onChange={(e) => setRound(e.target.checked)} />
        </label>
        {method === "segments" && (
          <label>
            <span>Stops each way</span>
            <select value={f.stops} onChange={(e) => set({ stops: Number(e.target.value) })}>
              {[0, 1, 2, 3].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          <span>Cash price is a Saver fare</span>
          <input type="checkbox" checked={saver} onChange={(e) => setSaver(e.target.checked)} />
        </label>
      </div>
      {ready && !knows && (
        <p className="form-notice" role="status">
          {route ? "The app doesn't know one of those airports. Check the codes." : "Add the route, so the points you'd earn can be counted."}
        </p>
      )}
      {r && (
        <div className="pass pass-solid fare-answer" role="status">
          <span className="pass-top">
            <span className="display-md">{{ points: "Use points", cash: "Pay cash", same: "About the same" }[r.pick]}</span>
            <span className="fare-why">
              {r.pick === "same" ? "Go with whichever you'd rather keep." : `You'd come out about ${whole(r.ahead)} ahead.`}
            </span>
          </span>
          <span className="pass-perf" aria-hidden="true" />
          <span className="fare-rows">
            <span>
              <span />
              <b>Cash</b>
              <b>Points</b>
            </span>
            <span>
              <span>Price</span>
              <span>{whole(cash)}</span>
              <span>{points.toLocaleString()}</span>
            </span>
            <span>
              <span>Points you'd earn</span>
              <span>{r.earned.toLocaleString()}</span>
              <span>0</span>
            </span>
            <span>
              <span>Status points</span>
              <span>{r.statusCash.toLocaleString()}</span>
              <span>{r.statusPoints.toLocaleString()}</span>
            </span>
            <span className="fare-real">
              <span>What it really costs</span>
              <strong>{whole(r.cashCost)}</strong>
              <strong>{whole(r.pointsCost)}</strong>
            </span>
          </span>
        </div>
      )}
      {r && (
        <p className="hint">
          Your points would be worth {r.perPoint.toFixed(1)}&cent; each here{r.earned ? ", counting the ones you'd miss out on" : ""}. About {cents}&cent; is typical.
          {points > balance && ` You have ${balance.toLocaleString()} points, so you'd need ${(points - balance).toLocaleString()} more.`}
          {` Based on earning by ${METHODS[method].name.toLowerCase()}${tier ? ` with ${tier.name}` : ""}.`}
        </p>
      )}
    </div>
  );
}
