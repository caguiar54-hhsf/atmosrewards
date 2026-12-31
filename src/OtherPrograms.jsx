import React, { useState } from "react";
import { Pencil, Plus, X } from "lucide-react";
import { Modal } from "./ui";
import { AIRLINES, programExpiry } from "./programs";
import { daysUntil } from "./perkRules";

const newId = () => Math.random().toString(36).slice(2, 10);

function expiryLine(p, today, fmt) {
  const { never, date } = programExpiry(p);
  if (never) return p.card && !AIRLINES[p.airline]?.never ? "Won't expire while you have the card" : "These don't expire";
  if (!date) return AIRLINES[p.airline] ? "Add your last trip or booking to see when these expire" : "No expiration date saved";
  const n = daysUntil(date, today);
  if (n < 0) return `May have expired ${fmt(date)}`;
  return `Expires ${fmt(date)}${n === 0 ? ", today" : n <= 90 ? `, in ${n} ${n === 1 ? "day" : "days"}` : ""}`;
}

function ProgramForm({ program, today, onSave, onDelete, onCancel }) {
  const [p, setP] = useState({ name: "", number: "", balance: "", status: "", expires: "", lastActive: "", card: false, ...program });
  const [error, setError] = useState("");
  const rule = AIRLINES[p.airline];
  const set = (key) => (e) => {
    setError("");
    setP({ ...p, [key]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  };
  const save = (e) => {
    e.preventDefault();
    if (!rule && !p.name.trim()) return setError("Add the program's name.");
    const balance = Math.max(0, Math.round(Number(String(p.balance).replace(/,/g, ""))));
    if (Number.isNaN(balance)) return setError("Enter the balance as a number.");
    if (p.lastActive > today) return setError("That date hasn't happened yet.");
    return onSave({ ...p, id: p.id || newId(), name: rule ? rule.name : p.name.trim(), number: p.number.trim(), status: p.status.trim(), balance, updated: !p.id || balance !== program.balance ? today : p.updated });
  };
  return (
    <form className="perk-form" onSubmit={save}>
      {!rule && (
        <label className="field">
          <span>Program</span>
          <input value={p.name} placeholder="Airline, hotel or car rental" onChange={set("name")} />
        </label>
      )}
      <label className="field">
        <span>{rule?.unit === "miles" ? "Miles" : "Points"} balance</span>
        <input inputMode="numeric" value={p.balance} placeholder="0" onChange={set("balance")} />
      </label>
      <label className="field">
        <span>Member number (optional)</span>
        <input value={p.number} autoComplete="off" onChange={set("number")} />
      </label>
      <label className="field">
        <span>Status (optional)</span>
        <input value={p.status} placeholder="Leave blank if you don't have any" onChange={set("status")} />
      </label>
      {rule?.months && !p.card && (
        <label className="field">
          <span>{rule.active}</span>
          <input type="date" max={today} value={p.lastActive} onChange={set("lastActive")} />
        </label>
      )}
      {rule?.card && (
        <label className="toggle-row">
          <span>{rule.card}</span>
          <input type="checkbox" checked={p.card} onChange={set("card")} />
        </label>
      )}
      {!rule && (
        <label className="field">
          <span>Points expire on (optional)</span>
          <input type="date" value={p.expires} onChange={set("expires")} />
        </label>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="expanded-actions">
        <button className="btn btn-primary btn-sm expanded-btn">Save</button>
        <button type="button" className="btn btn-ghost btn-sm expanded-btn" onClick={onCancel}>
          Cancel
        </button>
        {onDelete && (
          <button type="button" className="btn btn-ghost btn-sm expanded-btn danger-text" onClick={onDelete}>
            Delete
          </button>
        )}
      </div>
    </form>
  );
}

export default function OtherPrograms({ programs, today, fmt, onSave, onClose }) {
  const [editing, setEditing] = useState(null);
  const unused = Object.entries(AIRLINES).filter(([id]) => !programs.some((p) => p.airline === id));
  const done = (next) => {
    onSave(next);
    setEditing(null);
  };
  return (
    <div className="sheet programs" role="dialog" aria-modal="true" aria-label="Other programs">
      <div className="sheet-body">
        <div className="screen-head">
          <h1>Other programs</h1>
          <button className="round-btn" onClick={onClose} aria-label="Close">
            <X size={20} strokeWidth={1.8} />
          </button>
        </div>
        <p className="hint">Points you have outside of Atmos. These stay separate from your Atmos balance and status.</p>
        {programs.map((p) => {
          const rule = AIRLINES[p.airline];
          const { date } = programExpiry(p);
          const soon = date && daysUntil(date, today) <= 90;
          return (
            <section className="card program" key={p.id}>
              <div className="card-head">
                <div>
                  <strong>{p.name}</strong>
                  {(rule || p.status) && <span className="muted">{[rule?.program, p.status].filter(Boolean).join(", ")}</span>}
                </div>
                <button className="icon-btn" onClick={() => setEditing(p)} aria-label={`Edit ${p.name}`}>
                  <Pencil size={18} />
                </button>
              </div>
              <div className="program-balance">
                <span className="num">{p.balance.toLocaleString()}</span> {rule?.unit || "points"}
              </div>
              {rule?.cents && p.balance > 0 && <span className="muted">Worth ${((p.balance * rule.cents) / 100).toFixed(2)} toward {rule.name} travel</span>}
              <span className={soon ? "program-soon" : "muted"}>{expiryLine(p, today, fmt)}</span>
              {p.number && (
                <span className="muted">
                  Member number <b>{p.number}</b>
                </span>
              )}
              <span className="muted">Balance updated {fmt(p.updated)}</span>
            </section>
          );
        })}
        <div className="group-heading">{programs.length ? "Add another" : "Which ones do you have?"}</div>
        <div className="source-list">
          {unused.map(([id, a]) => (
            <button key={id} onClick={() => setEditing({ airline: id })}>
              <Plus size={16} /> {a.name}
            </button>
          ))}
          <button onClick={() => setEditing({})}>
            <Plus size={16} /> Something else
          </button>
        </div>
        <p className="hint">Balances don't update by themselves, so change them here after you earn or use points. Airlines can change their rules, so check with them before counting on a date.</p>
      </div>
      {editing && (
        <Modal title={editing.airline ? AIRLINES[editing.airline].name : editing.name || "Add a program"} onClose={() => setEditing(null)}>
          <ProgramForm
            program={editing}
            today={today}
            onSave={(p) => done(editing.id ? programs.map((x) => (x.id === p.id ? p : x)) : [...programs, p])}
            onDelete={editing.id && (() => window.confirm(`Remove ${editing.name}?`) && done(programs.filter((x) => x.id !== editing.id)))}
            onCancel={() => setEditing(null)}
          />
        </Modal>
      )}
    </div>
  );
}
