import React, { useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { buildRouteMap, placeLabels, routeKey } from "./geo";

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
      <div className="map-fade" />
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

// A trip as a boarding pass. `solid` is the inverted, highlighted version.
export function BoardingPass({ title, dates, from, to, facts, codes, seats = [], solid, onClick, tag }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag className={`pass ${solid ? "pass-solid" : ""}`} onClick={onClick}>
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
            <FlightArc />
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
      {seats.some((s) => s.seat) && (
        <span className="pass-seats">
          <span className="pass-fact-label">{seats.length === 1 ? "Seat" : "Seats"}</span>
          <span className="pass-seat-list">
            {seats.map((s) => (
              <span className="pass-fact" key={s.key}>
                <span className="pass-fact-value">{s.seat || "\u2013"}</span>
                <span className="pass-fact-label">
                  {s.from}-{s.to}
                </span>
              </span>
            ))}
          </span>
        </span>
      )}
    </Tag>
  );
}

// Half-circle gauge running from zero to the top tier, with a mark at each tier.
export function TierGauge({ value, tiers, compact }) {
  const max = tiers[tiers.length - 1].threshold;
  const R = 135;
  const at = (v) => {
    const a = Math.PI * Math.min(1, Math.max(0, v / max));
    return [155 - R * Math.cos(a), 150 - R * Math.sin(a)];
  };
  const [x, y] = at(value);
  const pct = Math.min(100, (value / max) * 100);
  const reached = tiers.filter((t) => value >= t.threshold);
  const sw = compact ? 20 : 12;
  return (
    <svg
      className={compact ? "gauge gauge-compact" : "gauge"}
      viewBox="0 0 310 162"
      role="img"
      aria-label={`${value.toLocaleString()} status points. ${
        reached.length ? `${reached[reached.length - 1].name} reached.` : "No tier reached yet."
      }`}
    >
      <path className="gauge-track" d="M20 150a135 135 0 0 1 270 0" strokeWidth={sw} />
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
