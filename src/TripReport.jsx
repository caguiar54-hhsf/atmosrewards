import React, { useEffect, useState } from "react";
import { Check, Copy, Printer, X } from "lucide-react";
import { cityOf } from "./airports";
import { fmtTime } from "./times";
import { PLAN_TYPES, planDay, plansOf, planWhen } from "./Plans";

const money = (n) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

// One page for getting paid back: who, where, when, the flights and what it all cost.
export default function TripReport({ trip, legs, dates, name, pointsUsed, onPurpose, onClose }) {
  const [purpose, setPurpose] = useState(trip.purpose || "");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const plans = plansOf(trip);
  const costs = [
    ...(trip.costCash ? [["Flights", trip.costCash]] : []),
    ...plans.filter((p) => p.cost).map((p) => [`${PLAN_TYPES[p.type]?.name || "Other"}: ${p.name}`, p.cost]),
  ];
  const total = costs.reduce((s, [, v]) => s + v, 0);
  const numbers = [
    ["Traveler", name],
    ["Dates", dates],
    ["Confirmation", trip.confirmationCode],
    ["Ticket number", trip.ticketNumber],
  ].filter(([, v]) => v);
  const missing = [!trip.costCash && !pointsUsed && "what the flights cost", !trip.ticketNumber && "a ticket number"].filter(Boolean);
  const flightLine = (l) => [l.flight, `${cityOf(l.from)} (${l.from}) to ${cityOf(l.to)} (${l.to})`].filter(Boolean).join(", ");
  const flightTime = (l) => [fmtTime(l.departs), fmtTime(l.arrives)].filter(Boolean).join(" to ");

  useEffect(() => {
    const before = document.title;
    document.title = `${trip.name} trip report`; // what a saved PDF gets called
    return () => {
      document.title = before;
    };
  }, [trip.name]);

  const text = () =>
    [
      `Trip report: ${trip.name}`,
      ...numbers.map(([k, v]) => `${k}: ${v}`),
      ...(purpose.trim() ? [`Purpose: ${purpose.trim()}`] : []),
      "",
      "Flights",
      ...legs.map((l) => `${l.date ? `${planDay(l.date)}: ` : ""}${flightLine(l)}${flightTime(l) ? `, ${flightTime(l)}` : ""}`),
      ...(plans.length ? ["", "Hotel, car and events", ...plans.map((p) => [p.name, planWhen(p, "start"), planWhen(p, "end") && `to ${planWhen(p, "end")}`, p.confirmation && `confirmation ${p.confirmation}`].filter(Boolean).join(", "))] : []),
      "",
      "Costs",
      ...costs.map(([k, v]) => `${k}: ${money(v)}`),
      ...(pointsUsed ? [`Points used: ${pointsUsed.toLocaleString()}`] : []),
      `Total: ${money(total)}`,
    ]
      .join("\n")
      .replace(/\u00a0/g, " ");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text());
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError("Your browser didn't allow copying. Use Print or PDF instead.");
    }
  };

  return (
    <div className="sheet statement report" role="dialog" aria-modal="true" aria-label="Trip report">
      <div className="sheet-body">
        <div className="screen-head">
          <h1>Trip report</h1>
          <button className="round-btn no-print" onClick={onClose} aria-label="Close">
            <X size={20} strokeWidth={1.8} />
          </button>
        </div>
        <h2 className="report-name">{trip.name}</h2>
        <div className="card report-block">
          {numbers.map(([k, v]) => (
            <div key={k}>
              <span className="muted">{k}</span>
              <strong>{v}</strong>
            </div>
          ))}
          <label className={purpose.trim() ? "" : "no-print"}>
            <span className="muted">Purpose</span>
            <textarea rows={1} value={purpose} placeholder="Conference, meeting, training" onChange={(e) => setPurpose(e.target.value)} onBlur={() => purpose.trim() !== (trip.purpose || "") && onPurpose(purpose.trim())} />
          </label>
        </div>
        {legs.length > 0 && (
          <section className="card report-list">
            <h3>Flights</h3>
            {legs.map((l) => (
              <div key={l.id}>
                <strong>{flightLine(l)}</strong>
                <span className="muted">{[l.date && planDay(l.date), flightTime(l)].filter(Boolean).join(", ")}</span>
              </div>
            ))}
          </section>
        )}
        {plans.length > 0 && (
          <section className="card report-list">
            <h3>Hotel, car and events</h3>
            {plans.map((p) => (
              <div key={p.id}>
                <strong>{p.name}</strong>
                <span className="muted">
                  {[planWhen(p, "start"), planWhen(p, "end") && `to ${planWhen(p, "end")}`].filter(Boolean).join(" ")}
                  {p.confirmation ? `${p.start || p.end ? ". " : ""}Confirmation ${p.confirmation}` : ""}
                </span>
              </div>
            ))}
          </section>
        )}
        <section className="card report-block">
          <h3>Costs</h3>
          {costs.map(([k, v], i) => (
            <div key={i}>
              <span>{k}</span>
              <strong>{money(v)}</strong>
            </div>
          ))}
          {pointsUsed > 0 && (
            <div>
              <span>Points used</span>
              <strong>{pointsUsed.toLocaleString()}</strong>
            </div>
          )}
          <div className="report-total">
            <strong>Total</strong>
            <strong className="num">{money(total)}</strong>
          </div>
        </section>
        {missing.length > 0 && <p className="hint no-print">This trip doesn't have {missing.join(" or ")} yet. You can add it under Edit on the trip.</p>}
        {error && (
          <p className="form-error no-print" role="alert">
            {error}
          </p>
        )}
        <div className="btn-row no-print">
          <button className="btn btn-ghost" onClick={() => window.print()}>
            <Printer size={16} /> Print or PDF
          </button>
          <button className="btn btn-ghost" onClick={copy}>
            {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? "Copied" : "Copy as text"}
          </button>
        </div>
        <p className="hint no-print">Most places also want the receipts, so attach those separately.</p>
      </div>
    </div>
  );
}
