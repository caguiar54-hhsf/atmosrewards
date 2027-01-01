import { useEscape } from "./lib/useEscape";
import React, { useEffect, useState } from "react";
import { Check, Copy, Printer, X } from "lucide-react";
import { cityOf } from "./airports";
import { fmtTime } from "./times";
import { planDay, plansOf, planWhen } from "./Plans";
import { allReceipts, expensesOf, needsReceipt, ReceiptPages } from "./Receipts";
import { byGroup, byPayer, costItems, sumCosts } from "./costGroups";

const money = (n) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

// One page for getting paid back: who, where, when, the flights and what it all cost.
export default function TripReport({ trip, legs, dates, name, pointsUsed, onPurpose, onClose }) {
  const [purpose, setPurpose] = useState(trip.purpose || "");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const count = allReceipts(trip).length;
  const [failed, setFailed] = useState(count ? null : 0); // null until the receipts have loaded
  const lacking = expensesOf(trip).filter(needsReceipt).map((e) => e.name);
  const plans = plansOf(trip);
  const items = costItems(trip);
  const groups = byGroup(items);
  const total = sumCosts(items);
  const paid = byPayer(items);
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
      ...groups.flatMap((g) => [`${g.name}: ${money(g.amount)}`, ...(g.id === "flights" ? [] : g.items.map((c) => `  ${c.name}: ${money(c.amount)}`))]),
      ...(pointsUsed ? [`Points used: ${pointsUsed.toLocaleString()}`] : []),
      `Total: ${money(total)}`,
      ...(paid.length > 1 ? paid.map(([k, v]) => `${k}: ${money(v)}`) : []),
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

  useEscape(onClose);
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
          {groups.map((g) => (
            <React.Fragment key={g.id}>
              <div>
                <span>{g.name}</span>
                <strong>{money(g.amount)}</strong>
              </div>
              {g.id !== "flights" &&
                g.items.map((c, i) => (
                  <div className="report-item" key={i}>
                    <span>{c.name}</span>
                    <span>{money(c.amount)}</span>
                  </div>
                ))}
            </React.Fragment>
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
          {paid.length > 1 &&
            paid.map(([k, v]) => (
              <div className="report-item" key={k}>
                <span>{k}</span>
                <span>{money(v)}</span>
              </div>
            ))}
        </section>
        <ReceiptPages trip={trip} money={money} onReady={setFailed} />
        {lacking.length > 0 && <p className="hint no-print">No receipt yet for {lacking.join(", ")}.</p>}
        {failed > 0 && (
          <p className="form-error no-print" role="alert">
            {failed === 1 ? "1 receipt" : `${failed} receipts`} couldn't be loaded, so this report is missing {failed === 1 ? "it" : "them"}. Check your connection and open it again.
          </p>
        )}
        {missing.length > 0 && <p className="hint no-print">This trip doesn't have {missing.join(" or ")} yet. You can add it under Edit on the trip.</p>}
        {error && (
          <p className="form-error no-print" role="alert">
            {error}
          </p>
        )}
        <div className="btn-row no-print">
          <button className="btn btn-ghost" disabled={failed === null} onClick={() => window.print()}>
            <Printer size={16} /> Print or PDF
          </button>
          <button className="btn btn-ghost" onClick={copy}>
            {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? "Copied" : "Copy as text"}
          </button>
        </div>
        {count > 0 && <p className="hint no-print">Print or PDF includes the receipts. Copy as text doesn't.</p>}
      </div>
    </div>
  );
}
