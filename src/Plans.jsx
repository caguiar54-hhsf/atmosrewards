import React, { useState } from "react";
import { BedDouble, CalendarDays, Car, CarTaxiFront, Check, MapPin, Pencil, Plus } from "lucide-react";
import { fmtTime } from "./times";

export const PLAN_TYPES = {
  hotel: { name: "Hotel", Icon: BedDouble, start: "Check in", end: "Check out" },
  car: { name: "Rental car", Icon: Car, start: "Pick up", end: "Return" },
  ride: { name: "Ride, gas, parking", Icon: CarTaxiFront, start: "Date", end: "Until" },
  event: { name: "Event", Icon: CalendarDays, start: "Starts", end: "Ends" },
  other: { name: "Other", Icon: MapPin, start: "Starts", end: "Ends" },
};
export const plansOf = (trip) =>
  [...(trip?.plans || [])].sort((a, b) => `${a.start || "9999"}${a.startTime || ""}`.localeCompare(`${b.start || "9999"}${b.startTime || ""}`));
export const planDay = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
export const planWhen = (p, side) => (p[side] ? [planDay(p[side]), fmtTime(p[`${side}Time`])].filter(Boolean).join(", ") : "");

function PlanCard({ plan, onEdit, money, receipts }) {
  const { Icon, name, start, end } = PLAN_TYPES[plan.type] || PLAN_TYPES.other;
  return (
    <div className="plan" data-drop>
      <Icon size={20} className="plan-icon" aria-label={name} />
      <div className="plan-main">
        <strong>{plan.name}</strong>
        {plan.start && (
          <span>
            <span className="muted">{start}</span> {planWhen(plan, "start")}
          </span>
        )}
        {plan.end && (
          <span>
            <span className="muted">{end}</span> {planWhen(plan, "end")}
          </span>
        )}
        {plan.address && (
          <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(plan.address)}`} target="_blank" rel="noreferrer">
            {plan.address}
          </a>
        )}
        {plan.confirmation && (
          <span>
            <span className="muted">Confirmation</span> <b>{plan.confirmation}</b>
          </span>
        )}
        {plan.cost ? (
          <span>
            <span className="muted">Cost</span> {money(plan.cost)}
          </span>
        ) : null}
        {plan.notes && <span className="plan-notes">{plan.notes}</span>}
        {receipts?.(plan)}
      </div>
      <button className="icon-btn" aria-label={`Edit ${plan.name}`} onClick={() => onEdit(plan)}>
        <Pencil size={16} />
      </button>
    </div>
  );
}

export function PlanList({ trip, onAdd, onEdit, money, receipts }) {
  const plans = plansOf(trip);
  if (!plans.length)
    return (
      <button className="card cost-row" onClick={onAdd}>
        <span>Hotel, car and events</span>
        <span className="link-text">
          <Plus size={16} /> Add
        </span>
      </button>
    );
  return (
    <div className="card plans">
      <div className="card-head">
        <span>Hotel, car and events</span>
        <button className="link-btn" onClick={onAdd}>
          <Plus size={16} /> Add
        </button>
      </div>
      {plans.map((p) => (
        <PlanCard key={p.id} plan={p} onEdit={onEdit} money={money} receipts={receipts} />
      ))}
    </div>
  );
}

export function PlanEditor({ plan, dates, notice, tripChoices, initialTripId, onSave, onDelete, onCancel }) {
  const [tripId, setTripId] = useState(initialTripId || "");
  const [p, setP] = useState({ type: "hotel", name: "", start: dates?.start || "", startTime: "", end: dates?.end || "", endTime: "", address: "", confirmation: "", cost: "", paid: "", notes: "", ...plan });
  const [error, setError] = useState("");
  const set = (key) => (e) => {
    setError("");
    setP((prev) => ({ ...prev, [key]: e.target.value }));
  };
  // A hotel or car usually lasts the whole trip. An event usually doesn't.
  const pickType = (id) => {
    const long = id === "hotel" || id === "car";
    setP((prev) => ({ ...prev, type: id, ...(plan ? {} : { end: long ? prev.end || dates?.end || "" : prev.end === dates?.end ? "" : prev.end }) }));
  };
  const type = PLAN_TYPES[p.type] || PLAN_TYPES.other;
  const save = (e) => {
    e.preventDefault();
    if (!p.name.trim()) return setError(`Add a name for this ${type.name.toLowerCase() === "other" ? "plan" : type.name.toLowerCase()}.`);
    if (p.start && p.end && p.end < p.start) return setError("The end date is before the start date.");
    if (tripChoices && !tripId) return setError("Choose which trip this belongs to.");
    return onSave({ ...p, name: p.name.trim(), address: p.address.trim(), confirmation: p.confirmation.trim(), notes: p.notes.trim(), cost: Math.max(0, Number(p.cost) || 0) }, tripId);
  };
  return (
    <form className="add-card compact" onSubmit={save}>
      {notice && (
        <p className="form-notice" role="status">
          {notice}
        </p>
      )}
      {tripChoices && (
        <label className="field">
          <span>Trip</span>
          <select
            value={tripId}
            onChange={(e) => {
              setError("");
              setTripId(e.target.value);
            }}
          >
            <option value="">Choose a trip</option>
            {tripChoices.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="source-list" role="group" aria-label="Type">
        {Object.entries(PLAN_TYPES).map(([id, t]) => (
          <button type="button" key={id} aria-pressed={p.type === id} onClick={() => pickType(id)}>
            {t.name}
            {p.type === id && <Check size={16} />}
          </button>
        ))}
      </div>
      <label className="field">
        <span>Name</span>
        <input value={p.name} onChange={set("name")} placeholder={{ hotel: "Hotel name", car: "Rental company", ride: "Uber, taxi or airport parking", event: "Conference or dinner" }[p.type] || "What is it?"} />
      </label>
      {["start", "end"].map((side) => (
        <div className="field-row plan-when" key={side}>
          <label className="field">
            <span>{type[side]}</span>
            <input type="date" value={p[side]} onChange={set(side)} />
          </label>
          <label className="field">
            <span>Time (optional)</span>
            <input type="time" value={p[`${side}Time`]} onChange={set(`${side}Time`)} />
          </label>
        </div>
      ))}
      <label className="field">
        <span>Address (optional)</span>
        <input value={p.address} onChange={set("address")} autoComplete="off" />
      </label>
      <div className="field-row">
        <label className="field">
          <span>Confirmation</span>
          <input value={p.confirmation} onChange={set("confirmation")} autoCorrect="off" placeholder="Optional" />
        </label>
        <label className="field">
          <span>Cost ($)</span>
          <input type="number" inputMode="decimal" min="0" step="0.01" value={p.cost} onChange={set("cost")} placeholder="Optional" />
        </label>
      </div>
      <label className="field">
        <span>Paid by</span>
        <select value={p.paid} onChange={set("paid")}>
          <option value="">Same as the trip</option>
          <option value="work">Work</option>
          <option value="personal">Personal</option>
          <option value="both">Split between both</option>
        </select>
      </label>
      <label className="field">
        <span>Notes (optional)</span>
        <input value={p.notes} onChange={set("notes")} />
      </label>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="cta-row">
        <button className="btn btn-primary btn-sm">Save</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
          Cancel
        </button>
        {onDelete && (
          <button type="button" className="btn btn-ghost btn-sm danger-text" onClick={() => window.confirm(`Delete ${p.name}?`) && onDelete()}>
            Delete
          </button>
        )}
      </div>
    </form>
  );
}
