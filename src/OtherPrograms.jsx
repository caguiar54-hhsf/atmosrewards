import { useEscape } from "./lib/useEscape";
import React, { useState } from "react";
import { Check, Pencil, Plus, X } from "lucide-react";
import { Modal } from "./ui";
import { AIRLINES, programExpiry, programProgress } from "./programs";
import { daysUntil } from "./perkRules";

const newId = () => Math.random().toString(36).slice(2, 10);

export function expiryLine(p, today, fmt) {
  const { never, date } = programExpiry(p);
  if (never) return p.card && !AIRLINES[p.airline]?.never ? "Won't expire while you have the card" : "These don't expire";
  if (!date) return AIRLINES[p.airline] ? "Add your last trip or booking to see when these expire" : "No expiration date saved";
  const n = daysUntil(date, today);
  if (n < 0) return `May have expired ${fmt(date)}`;
  return `Expires ${fmt(date)}${n === 0 ? ", today" : n <= 90 ? `, in ${n} ${n === 1 ? "day" : "days"}` : ""}`;
}

export function ProgramForm({ program, main, today, onSave, onDelete, onCancel }) {
  const [p, setP] = useState({ name: "", number: "", balance: "", status: "", expires: "", lastActive: "", card: false, ...program });
  const progress = programProgress(p, Number(today.slice(0, 4)));
  const [earned, setEarned] = useState(progress?.earned ? String(progress.earned) : "");
  const [flights, setFlights] = useState(progress?.flights ? String(progress.flights) : "");
  const [makeMain, setMakeMain] = useState(!!main);
  const [error, setError] = useState("");
  const rule = AIRLINES[p.airline];
  const set = (key) => (e) => {
    setError("");
    setP({ ...p, [key]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  };
  const save = (e) => {
    e.preventDefault();
    if (!rule && !p.name.trim()) return setError("Add the program's name.");
    const count = (v) => Math.max(0, Math.round(Number(String(v).replace(/,/g, "")))); // NaN when it isn't a number
    if (Number.isNaN(count(earned)) || Number.isNaN(count(flights))) return setError("Enter your status progress as a number.");
    const balance = Math.max(0, Math.round(Number(String(p.balance).replace(/,/g, ""))));
    if (Number.isNaN(balance)) return setError("Enter the balance as a number.");
    if (p.lastActive > today) return setError("That date hasn't happened yet.");
    return onSave({ ...p, id: p.id || newId(), name: rule ? rule.name : p.name.trim(), number: p.number.trim(), status: p.status.trim(), balance, ...(progress ? { earned: count(earned), flights: count(flights), earnedYear: progress.year } : {}), updated: !p.id || balance !== program.balance ? today : p.updated }, makeMain);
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
        <span>{progress ? "Status" : "Status (optional)"}</span>
        {progress ? (
          <select value={p.status} onChange={set("status")}>
            <option value="">None yet</option>
            {p.status && !progress.levels.some((l) => l.name === p.status) && <option>{p.status}</option>}
            {progress.levels.map((l) => (
              <option key={l.name}>{l.name}</option>
            ))}
          </select>
        ) : (
          <input value={p.status} placeholder="Leave blank if you don't have any" onChange={set("status")} />
        )}
      </label>
      {progress && (
        <label className="field">
          <span>
            {progress.metric[0].toUpperCase() + progress.metric.slice(1)} earned in {progress.year}
          </span>
          <input inputMode="numeric" value={earned} placeholder="0" onChange={(e) => setEarned(e.target.value)} />
        </label>
      )}
      {progress?.levels[0].flights && (
        <label className="field">
          <span>One-way flights in {progress.year}</span>
          <input inputMode="numeric" value={flights} placeholder="0" onChange={(e) => setFlights(e.target.value)} />
        </label>
      )}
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
      {!main && (
        <label className="toggle-row">
          <span>Make this my main program</span>
          <input type="checkbox" checked={makeMain} onChange={(e) => setMakeMain(e.target.checked)} />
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

function MainPick({ on, name, onPick }) {
  return on ? (
    <span className="program-main">
      <Check size={16} /> Main program
    </span>
  ) : (
    <button className="btn btn-ghost btn-sm" onClick={onPick} aria-label={`Make ${name} my main program`}>
      Make this my main program
    </button>
  );
}

// Every program in one place. The main one is what Home and Status show.
export default function OtherPrograms({ programs, main, atmos, today, fmt, onSave, onMain, onClose }) {
  const [editing, setEditing] = useState(null);
  const unused = Object.entries(AIRLINES).filter(([id]) => !programs.some((p) => p.airline === id));
  const save = (p, makeMain) => {
    onSave(editing.id ? programs.map((x) => (x.id === p.id ? p : x)) : [...programs, p]);
    if (makeMain && p.id !== main) onMain(p.id);
    setEditing(null);
  };
  const remove = () => {
    if (!window.confirm(`Remove ${editing.name}?`)) return;
    if (editing.id === main) onMain("atmos");
    onSave(programs.filter((x) => x.id !== editing.id));
    setEditing(null);
  };
  useEscape(onClose);
  return (
    <div className="sheet programs" role="dialog" aria-modal="true" aria-label="Your programs">
      <div className="sheet-body">
        <div className="screen-head">
          <h1>Your programs</h1>
          <button className="round-btn" onClick={onClose} aria-label="Close">
            <X size={20} strokeWidth={1.8} />
          </button>
        </div>
        <p className="hint">Your main program is the one on Home and Status. You can change it anytime, and nothing is lost.</p>
        <div className="group card-grid">
        <section className="card program">
          <div className="card-head">
            <div>
              <strong>Alaska and Hawaiian</strong>
              <span className="muted">{["Atmos Rewards", atmos.status].filter(Boolean).join(", ")}</span>
            </div>
          </div>
          <div className="program-balance">
            <span className="num">{atmos.balance.toLocaleString()}</span> points
          </div>
          <MainPick on={main === "atmos"} name="Atmos Rewards" onPick={() => onMain("atmos")} />
        </section>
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
              <MainPick on={main === p.id} name={p.name} onPick={() => onMain(p.id)} />
            </section>
          );
        })}
        </div>
        <div className="group-heading">Add another program</div>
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
        <p className="hint">Balances outside of Atmos don't update by themselves, so change them here after you earn or use points. Airlines can change their rules, so check with them before counting on a date.</p>
      </div>
      {editing && (
        <Modal title={editing.airline ? AIRLINES[editing.airline].name : editing.name || "Add a program"} onClose={() => setEditing(null)}>
          <ProgramForm
            program={editing}
            main={!!editing.id && editing.id === main}
            today={today}
            onSave={save}
            onDelete={editing.id && remove}
            onCancel={() => setEditing(null)}
          />
        </Modal>
      )}
    </div>
  );
}
