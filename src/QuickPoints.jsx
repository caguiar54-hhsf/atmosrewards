import React, { useMemo, useState } from "react";
import { Check, X } from "lucide-react";
import { OTHER, sourcesFor } from "./pointSources";

const digits = (v) => v.replace(/\D/g, "").slice(0, 7);
const show = (v) => (v === "" ? "" : Number(v).toLocaleString());

// Points that didn't come from a flight: pick where they're from, type the amount, save.
export default function QuickPoints({ transactions, balance, today, dateOf, onSave, onFlight, onClose }) {
  const sources = useMemo(() => [...sourcesFor(transactions), OTHER], [transactions]);
  const [picked, setPicked] = useState(sources[0].id);
  const [points, setPoints] = useState("");
  const [status, setStatus] = useState(null); // null follows the source's usual rule
  const [date, setDate] = useState(today);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [again, setAgain] = useState(false);
  const source = sources.find((s) => s.id === picked);
  const shownStatus = status ?? (source.status === "same" ? points : "");
  const p = Number(points) || 0;
  const s = Number(shownStatus) || 0;

  const clear = () => {
    setError("");
    setAgain(false);
  };
  const pick = (id) => {
    setPicked(id);
    setPoints("");
    setStatus(null);
    clear();
  };
  const save = () => {
    const description = source.id === "other" ? name.trim() : source.description;
    if (!description) return setError("Add where these points came from.");
    if (!p && !s) return setError("Enter the points that posted.");
    if (!date) return setError("Add the date they posted.");
    const dup = transactions.some(
      (t) => !t.origin && t.date === date && (source.match ? source.match.test(t.description || "") : t.description === description) &&
        (t.flightPoints || 0) + (t.bonusPoints || 0) === p && (t.statusPoints || 0) === s
    );
    if (dup && !again) {
      setAgain(true);
      return setError("You've already logged this one, with the same date and points. Save again if it's another one.");
    }
    return onSave({ date, description, sign: "earn", flightPoints: 0, bonusPoints: p, statusPoints: s, redeemPoints: 0, planned: false, notes: "", tripId: null });
  };

  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label="Add points">
      <div className="sheet-body">
        <div className="screen-head">
          <h1>Add points</h1>
          <button className="round-btn" onClick={onClose} aria-label="Close">
            <X size={20} strokeWidth={1.8} />
          </button>
        </div>
        <div className="source-list" role="group" aria-label="Where the points came from">
          {sources.map((x) => (
            <button key={x.id} aria-pressed={x.id === picked} onClick={() => pick(x.id)}>
              {x.name}
              {x.id === picked && <Check size={16} />}
            </button>
          ))}
        </div>
        {source.id === "other" && (
          <label className="source-name">
            <span>Where from</span>
            <input
              value={name}
              placeholder="Hotel, car rental, restaurant"
              onChange={(e) => {
                setName(e.target.value);
                clear();
              }}
            />
          </label>
        )}
        <div className="pass pass-solid pass-form quick-pass">
          <div className="quick-fields">
            <label>
              <span>Points</span>
              <input
                inputMode="numeric"
                value={show(points)}
                placeholder="0"
                onChange={(e) => {
                  setPoints(digits(e.target.value));
                  clear();
                }}
              />
            </label>
            <label>
              <span>Status points</span>
              <input
                inputMode="numeric"
                value={show(shownStatus)}
                placeholder="0"
                onChange={(e) => {
                  setStatus(digits(e.target.value));
                  clear();
                }}
              />
            </label>
          </div>
          <div className="pass-perf" aria-hidden="true" />
          <div className="quick-date">
            <label>
              <span>Date posted</span>
              <input
                type="date"
                value={date}
                max={today}
                onChange={(e) => {
                  setDate(e.target.value);
                  clear();
                }}
              />
            </label>
            <span className="quick-balance">
              <span>New balance</span>
              <strong>{(balance + p).toLocaleString()}</strong>
            </span>
          </div>
        </div>
        {source.last && (
          <button
            className="last-time"
            onClick={() => {
              setPoints(source.last.points ? String(source.last.points) : "");
              setStatus(source.last.status ? String(source.last.status) : "");
              clear();
            }}
          >
            <span>
              Last time, {dateOf(source.last.date)}
              <strong>
                {[source.last.points && `${source.last.points.toLocaleString()} points`, source.last.status && `${source.last.status.toLocaleString()} status`].filter(Boolean).join(", ")}
              </strong>
            </span>
            <span className="link-text">Use this</span>
          </button>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button className="link-btn" onClick={onFlight}>
          Log a single flight or points you used
        </button>
      </div>
      <div className="sheet-foot">
        <button className="save-btn" onClick={save}>
          {again ? "Save anyway" : p ? `Save, +${p.toLocaleString()} points` : s ? `Save, +${s.toLocaleString()} status` : "Save"}
        </button>
      </div>
    </div>
  );
}
