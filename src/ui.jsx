import { useEscape } from "./lib/useEscape";
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { buildRouteMap, placeLabels, routeKey } from "./geo";
import { regionsFor } from "./regions";
import REGIONS from "./regions.json";

const fmtSigned = (n) => `${n >= 0 ? "+" : ""}${n.toLocaleString()}`;

// Flights drawn on a map. `legs` sets what the map covers; `highlight` is the subset drawn
// in the accent color.
export function RouteMap({ legs, highlight = legs, height, pad, label }) {
  const ref = useRef(null);
  const [width, setWidth] = useState(390);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width) || 390));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const map = useMemo(() => buildRouteMap(legs, width, height, pad), [legs, width, height, pad]);
  const hot = useMemo(() => new Set(highlight.map((l) => routeKey(l.from, l.to))), [highlight]);
  const hotCodes = useMemo(() => new Set(highlight.flatMap((l) => [l.from, l.to])), [highlight]);
  const airports = useMemo(
    () => [...map.airports].sort((a, b) => Number(hotCodes.has(b.code)) - Number(hotCodes.has(a.code))),
    [map, hotCodes]
  );
  const labels = useMemo(() => placeLabels(airports, width), [airports, width]);
  return (
    <div className="route-map" ref={ref} style={{ height }}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
        <path className="map-land" d={map.land || ""} />
        {map.routes
          .slice()
          .sort((a, b) => Number(hot.has(a.key)) - Number(hot.has(b.key)))
          .map((r) => (
            <path key={r.key} className={hot.has(r.key) ? "map-route hot" : "map-route"} d={r.d || ""} />
          ))}
        {airports.map((a) => (
          <circle key={a.code} className="map-dot" cx={a.x} cy={a.y} r={hotCodes.has(a.code) ? 5 : 3.5} />
        ))}
        {labels.map((l) => (
          <text key={l.code} className="map-label" x={l.x} y={l.y}>
            {l.code}
          </text>
        ))}
      </svg>
    </div>
  );
}

export function FlightArc() {
  return (
    <svg className="flight-arc" viewBox="0 0 130 42" aria-hidden="true">
      <path className="arc-rest" d="M6 36Q65-14 124 36" />
      <path className="arc-done" d="M6 36Q35 11 65 11" />
      <circle className="arc-a" cx="6" cy="36" r="4" />
      <circle className="arc-b" cx="124" cy="36" r="4" />
      <path className="arc-plane" d="M75 11 59 4.500 63 11 59 17.500z" />
    </svg>
  );
}

// Even rows of seats: six flights are one row of six on a wide screen and two rows of three on a phone.
// Four flights go two by two on a phone, where a landing time wouldn't fit in a quarter.
const seatColumns = (n) => ({ "--cols": n === 4 ? 2 : Math.min(n, 3), "--cols-wide": n <= 6 ? n : Math.min(6, Math.ceil(n / 2)) });

// A time as "8:29" in the tall figures with a small "am".
function Clock({ time }) {
  const [figures, half] = time.split("\u00a0");
  return (
    <span className="tl-time">
      {time ? (
        <>
          <strong>{figures}</strong> {half}
        </>
      ) : (
        <span className="tl-blank">No time</span>
      )}
    </span>
  );
}

// Every flight from top to bottom: leave, land, and the time to connect in between.
function Timeline({ flights }) {
  return (
    <span className="tl">
      {flights.map((f) => (
        <span className="tl-flight" key={f.key}>
          {f.day && <span className="tl-day">{f.day}</span>}
          <span className="tl-stop tl-leave">
            <Clock time={f.leaves} />
            <span className="tl-place">Leave {f.from}</span>
            {f.seat && (
              <span className="tl-seat">
                <small>Seat</small> <strong>{f.seat}</strong>
              </span>
            )}
          </span>
          <span className="tl-between">
            <span className="tl-note">{f.note}</span>
          </span>
          <span className="tl-stop tl-land">
            <Clock time={f.lands} />
            <span className="tl-place">Land in {f.to}</span>
            {f.dayShift !== 0 && <span className="tl-note tl-shift">{f.dayShift > 0 ? "next day" : "day before"}</span>}
          </span>
          {f.wait && (
            <span className="tl-between tl-wait">
              <span className="tl-note">{f.wait} to connect</span>
            </span>
          )}
        </span>
      ))}
    </span>
  );
}

// A trip as a boarding pass. `solid` is the inverted, highlighted version.
// The outline of a state, country or island, drawn as large as the space beside the code allows.
function Outline({ region, className }) {
  const { w, h, d } = REGIONS[region];
  return (
    <svg className={`outline ${className}`} viewBox={`0 0 ${w} ${h}`} style={{ "--w": w / 100, "--h": h / 100 }}>
      <path d={d} />
    </svg>
  );
}

// The arrow on a boarding pass, flying between the two places. Falls back to the plain arrow
// when either airport isn't one the app has an outline for.
function RegionArc({ from, to }) {
  const [a, b] = regionsFor(from, to);
  if (!REGIONS[a] || !REGIONS[b]) return <FlightArc />;
  return (
    <span className="region-arc" aria-hidden="true">
      <Outline region={a} className="outline-from" />
      <svg className="region-flight" viewBox="0 0 68 30">
        <path className="arc-rest" d="M4 26Q34 -6 64 26" />
        <path className="arc-done" d="M4 26Q19 10 34 10" />
        <path className="arc-plane" d="M44 10 28 3.5 32 10 28 16.5z" />
      </svg>
      <Outline region={b} className="outline-to" />
    </span>
  );
}

export function BoardingPass({ title, dates, from, to, facts, codes, seats = [], timeline, solid, onClick, tag, picked }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag className={`pass ${solid ? "pass-solid" : ""}${picked ? " picked" : ""}`} onClick={onClick}>
      <span className="pass-top">
        {title && (
          <span className="pass-title-row">
            <span className="pass-title">{title}</span>
            {dates && <span className="pass-dates">{dates}</span>}
          </span>
        )}
        {tag && <span className="pass-tag">{tag}</span>}
        {from && to && (
          <span className="pass-route">
            <span>{from}</span>
            <RegionArc from={from} to={to} />
            <span>{to}</span>
          </span>
        )}
      </span>
      <span className="pass-perf" aria-hidden="true" />
      <span className="pass-facts">
        {facts.map((f) => (
          <span className="pass-fact" key={f.label}>
            <span className="pass-fact-label">{f.label}</span>
            <span className="pass-fact-value">{typeof f.value === "number" ? fmtSigned(f.value) : f.value}</span>
          </span>
        ))}
      </span>
      {(codes?.confirmation || codes?.ticket) && (
        <span className="pass-codes">
          {codes.confirmation && (
            <span className="pass-fact">
              <span className="pass-fact-label">Confirmation</span>
              <span className="pass-fact-value">{codes.confirmation}</span>
            </span>
          )}
          {codes.ticket && (
            <span className="pass-fact">
              <span className="pass-fact-label">Ticket number</span>
              <span className="pass-fact-value">{codes.ticket}</span>
            </span>
          )}
        </span>
      )}
      {timeline && <Timeline flights={timeline} />}
      {!timeline && seats.some((s) => s.seat || s.leaves || s.lands) && (
        <span className="pass-seats">
          <span className="pass-fact-label">{seats.some((s) => s.seat) ? (seats.length === 1 ? "Seat" : "Seats") : seats.length === 1 ? "Flight" : "Flights"}</span>
          <span className="pass-seat-list" style={seatColumns(seats.length)}>
            {seats.map((s) => (
              <span className="pass-fact" key={s.key}>
                {seats.some((x) => x.seat) && <span className="pass-fact-value">{s.seat || "\u2013"}</span>}
                <span className="pass-fact-label">
                  {s.from}-{s.to}
                </span>
                {s.leaves && <span className="pass-time">{s.leaves}</span>}
                {s.lands && (
                  <span className="pass-lands">
                    <i>{s.leaves ? "to" : "Lands"}</i> {s.lands}
                    {s.dayShift ? (
                      <sup aria-label={s.dayShift > 0 ? "the next day" : "the day before"}>
                        {s.dayShift > 0 ? "+" : "\u2212"}
                        {Math.abs(s.dayShift)}
                      </sup>
                    ) : null}
                  </span>
                )}
              </span>
            ))}
          </span>
        </span>
      )}
    </Tag>
  );
}

// Half-circle gauge running from zero to the top tier, with a mark at each tier.
export function TierGauge({ value, booked = 0, tiers, compact, unit = "status points" }) {
  const max = tiers[tiers.length - 1].threshold;
  const R = 135;
  const at = (v) => {
    const a = Math.PI * Math.min(1, Math.max(0, v / max));
    return [155 - R * Math.cos(a), 150 - R * Math.sin(a)];
  };
  const [x, y] = at(value);
  const pct = Math.min(100, (value / max) * 100);
  // Booked but not flown: a lighter stretch that starts where the flown part ends.
  const ahead = Math.min(100, ((value + booked) / max) * 100) - pct;
  const reached = tiers.filter((t) => value >= t.threshold);
  const sw = compact ? 20 : 12;
  return (
    <svg
      className={compact ? "gauge gauge-compact" : "gauge"}
      viewBox="0 0 310 162"
      role="img"
      aria-label={`${value.toLocaleString()} ${unit}. ${
        reached.length ? `${reached[reached.length - 1].name} reached.` : "No tier reached yet."
      }${booked > 0 ? ` ${booked.toLocaleString()} more booked, not flown yet.` : ""}`}
    >
      <path className="gauge-track" d="M20 150a135 135 0 0 1 270 0" strokeWidth={sw} />
      {ahead > 0 && (
        <path
          className="gauge-booked"
          d="M20 150a135 135 0 0 1 270 0"
          pathLength="100"
          strokeWidth={sw}
          strokeDasharray={`${ahead} 200`}
          strokeDashoffset={-pct}
        />
      )}
      {pct > 0 && (
        <path
          className="gauge-fill"
          d="M20 150a135 135 0 0 1 270 0"
          pathLength="100"
          strokeWidth={sw}
          strokeDasharray={`${pct} 200`}
        />
      )}
      {!compact &&
        tiers.map((t) => {
          const [tx, ty] = at(t.threshold);
          return (
            <circle key={t.name} className={value >= t.threshold ? "gauge-tick done" : "gauge-tick"} cx={tx} cy={ty} r="3" />
          );
        })}
      <circle className="gauge-knob" cx={x} cy={y} r={compact ? 17 : 11} />
      <circle className="gauge-knob-dot" cx={x} cy={y} r={compact ? 7 : 5} />
    </svg>
  );
}

export function Modal({ title, onClose, children }) {
  useEscape(onClose);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// A balance over time: one soft line that ends in a ringed marker for today. Press or hover
// anywhere on it to read an earlier month.
export function Trend({ label, data, action, marks = [], fromZero = false }) {
  const id = useId();
  const [picked, setPicked] = useState(null);
  const last = data.length - 1;
  const at = picked === null || picked > last ? last : picked;
  const values = data.map((d) => d.value);
  const max = Math.max(...values, ...marks.map((m) => m.value));
  const min = fromZero ? 0 : Math.min(...values);
  // Percent of the plot. The line stops at 93% so the marker has room.
  const px = (i) => (i * 93) / last;
  const py = (v) => (max === min ? 50 : 88 - ((v - min) / (max - min)) * 74);
  const line = data
    .map((d, i) => {
      if (i === 0) return `M0 ${py(d.value)}`;
      const mid = (px(i - 1) + px(i)) / 2;
      return `C${mid} ${py(data[i - 1].value)} ${mid} ${py(d.value)} ${px(i)} ${py(d.value)}`;
    })
    .join(" ");
  const step = Math.ceil(data.length / 6);
  const pick = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.round((((e.clientX - box.left) / box.width) * 100 * last) / 93);
    setPicked(Math.max(0, Math.min(last, i)));
  };
  const release = () => setPicked(null);

  return (
    <div className="trend">
      <div className="card-head">
        <span className="muted">{at === last ? label : `${label}, ${data[at].label}`}</span>
        {action}
      </div>
      <strong className="trend-figure">{data[at].value.toLocaleString()}</strong>
      <div
        className="trend-plot"
        role="img"
        aria-label={`${label}: ${data.map((d) => `${d.label} ${d.value.toLocaleString()}`).join(", ")}`}
        onPointerDown={pick}
        onPointerMove={pick}
        onPointerUp={(e) => e.pointerType !== "mouse" && release()}
        onPointerLeave={release}
        onPointerCancel={release}
      >
        {marks.map((m) => (
          <span className="trend-mark" key={m.label} style={{ top: `${py(m.value)}%` }}>
            {m.label}
          </span>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--accent)" stopOpacity="0.32" />
              <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
            </linearGradient>
            <linearGradient id={`${id}-edge`}>
              <stop offset="0.7" stopColor="#fff" />
              <stop offset="0.93" stopColor="#000" />
            </linearGradient>
            <mask id={`${id}-fade`} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
              <rect width="100" height="100" fill={`url(#${id}-edge)`} />
            </mask>
          </defs>
          <path d={`${line} L93 100 L0 100 Z`} fill={`url(#${id}-fill)`} mask={`url(#${id}-fade)`} />
          <path className="trend-line" d={line} vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="trend-dot" style={{ left: `${px(at)}%`, top: `${py(data[at].value)}%` }} />
      </div>
      <div className="trend-axis" aria-hidden="true">
        {data.map((d, i) =>
          i > 0 && (last - i) % step === 0 ? (
            <span key={d.key} className={i === at ? "on" : ""} style={{ left: `${px(i)}%` }}>
              {d.label}
            </span>
          ) : null
        )}
      </div>
    </div>
  );
}
