import React, { useState } from "react";
import { Check, Pencil, Plus } from "lucide-react";
import { byExpiry, daysUntil, isActive, isExpired, isInstant, left, splitPerk, usualExpiry } from "./perkRules";

const newId = () => Math.random().toString(36).slice(2, 10);

function expiryText(p, today, fmt) {
  if (!p.expires) return p.from ? "Tap Edit to add the date from alaskaair.com" : "No expiration date saved";
  const n = daysUntil(p.expires, today);
  if (n < 0) return `Expired ${fmt(p.expires)}`;
  return `Expires ${fmt(p.expires)}${n === 0 ? ", today" : n <= 30 ? `, in ${n} ${n === 1 ? "day" : "days"}` : ""}`;
}

function PerkForm({ perk, today, onSave, onDelete, onCancel }) {
  const [name, setName] = useState(perk?.name || "");
  const [count, setCount] = useState(String(perk?.count || 1));
  const [expires, setExpires] = useState(perk?.expires || "");
  return (
    <form
      className="perk-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onSave({ id: newId(), uses: [], ...perk, name: name.trim(), count: Math.min(99, Math.max(1, Math.round(Number(count)) || 1)), expires });
      }}
    >
      <label className="field">
        <span>Perk</span>
        <input
          value={name}
          placeholder="Upgrade certificate"
          onChange={(e) => setName(e.target.value)}
          onBlur={() => !expires && !perk && setExpires(usualExpiry(name, today))}
        />
      </label>
      <div className="field-row">
        <label className="field">
          <span>How many</span>
          <input type="number" inputMode="numeric" min="1" max="99" value={count} onChange={(e) => setCount(e.target.value)} />
        </label>
        <label className="field">
          <span>Expires</span>
          <input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />
        </label>
      </div>
      <div className="expanded-actions">
        <button className="btn btn-primary btn-sm expanded-btn" disabled={!name.trim()}>
          Save
        </button>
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

function PerkCard({ perk, today, trips, nextTripId, fmt, onChange, onDelete }) {
  const [mode, setMode] = useState("");
  const [tripId, setTripId] = useState(nextTripId || "");
  const uses = perk.uses || [];
  const active = isActive(perk, today);
  const soon = active && perk.expires && daysUntil(perk.expires, today) <= 30;
  if (mode === "edit")
    return (
      <div className="tier-benefit-card">
        <PerkForm
          perk={perk}
          today={today}
          onCancel={() => setMode("")}
          onSave={(p) => {
            onChange(p);
            setMode("");
          }}
          onDelete={() => window.confirm(`Delete ${perk.name}?`) && onDelete(perk)}
        />
      </div>
    );
  return (
    <div className="tier-benefit-card">
      <div className="perk-top">
        <span>
          <strong>{perk.name}</strong>
          <span className={soon ? "perk-soon" : "muted"}>{expiryText(perk, today, fmt)}</span>
        </span>
        <span className="perk-left">
          <strong className="num">{left(perk)}</strong>
          <span className="muted">{perk.count > 1 ? `of ${perk.count} left` : "left"}</span>
        </span>
      </div>
      {uses.map((u, i) => (
        <div className="perk-use" key={i}>
          <span className="muted">
            Used {fmt(u.date)}
            {trips.find((t) => t.id === u.tripId) ? `, ${trips.find((t) => t.id === u.tripId).name}` : ""}
          </span>
          <button className="link-btn" onClick={() => onChange({ ...perk, uses: uses.filter((_, j) => j !== i) })}>
            Undo
          </button>
        </div>
      ))}
      {mode === "use" ? (
        <div className="perk-form">
          <label className="field">
            <span>Used on</span>
            <select value={tripId} onChange={(e) => setTripId(e.target.value)}>
              <option value="">No trip</option>
              {trips.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <div className="expanded-actions">
            <button
              className="btn btn-primary btn-sm expanded-btn"
              onClick={() => {
                onChange({ ...perk, uses: [...uses, { date: today, tripId }] });
                setMode("");
              }}
            >
              Save
            </button>
            <button className="btn btn-ghost btn-sm expanded-btn" onClick={() => setMode("")}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="expanded-actions">
          <button className="btn btn-ghost btn-sm expanded-btn" onClick={() => setMode("edit")}>
            <Pencil size={14} /> Edit
          </button>
          {active && (
            <button className="btn btn-primary btn-sm expanded-btn" onClick={() => setMode("use")}>
              <Check size={16} /> {perk.count > 1 ? "Use one" : "Used it"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function PickCard({ pick, today, fmt, onPicked }) {
  const [chosen, setChosen] = useState([]);
  const [open, setOpen] = useState(false);
  const toggle = (p) => setChosen((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : prev.length < pick.pick ? [...prev, p] : pick.pick === 1 ? [p] : prev));
  return (
    <div className="tier-benefit-card">
      <div className="tier-benefit-head">
        <span>{pick.at.toLocaleString()}</span>
        <span className="milestone-done">Pick {pick.pick}</span>
      </div>
      <p className="hint">
        Reached {fmt(pick.reached)}. Alaska usually gives you 120 days, {pick.by >= today ? `so choose by about ${fmt(pick.by)}` : `which ran to about ${fmt(pick.by)}`}.
      </p>
      {open && (
        <div className="perk-options">
          {pick.perks.map((p) => (
            <button key={p} aria-pressed={chosen.includes(p)} disabled={!chosen.includes(p) && pick.pick > 1 && chosen.length >= pick.pick} onClick={() => toggle(p)}>
              <span>{p}</span>
              {chosen.includes(p) && <Check size={16} />}
            </button>
          ))}
        </div>
      )}
      <div className="expanded-actions">
        <button className="btn btn-ghost btn-sm expanded-btn" onClick={() => (open ? setOpen(false) : onPicked(pick, []))}>
          {open ? "Cancel" : "Hide this"}
        </button>
        <button className="btn btn-primary btn-sm expanded-btn" disabled={open && !chosen.length} onClick={() => (open ? onPicked(pick, chosen) : setOpen(true))}>
          {open ? "Save" : "Add what I picked"}
        </button>
      </div>
    </div>
  );
}

export default function Perks({ perks, picks, trips, nextTripId, today, fmt, onSave }) {
  const [adding, setAdding] = useState(false);
  const active = perks.items.filter((p) => isActive(p, today)).sort(byExpiry);
  const past = perks.items.filter((p) => !isActive(p, today)).sort((a, b) => byExpiry(b, a));
  const change = (p) => onSave({ ...perks, items: perks.items.map((x) => (x.id === p.id ? p : x)) });
  const remove = (p) => onSave({ ...perks, items: perks.items.filter((x) => x.id !== p.id) });
  // A perk picked just now runs from today. For one picked a while ago the date has to come from Alaska.
  const picked = (pick, names) =>
    onSave({
      items: [...perks.items, ...names.filter((n) => !isInstant(n)).map((n) => ({ id: newId(), ...splitPerk(n), uses: [], expires: pick.by >= today ? usualExpiry(n, today) : "", from: pick.key }))],
      done: { ...perks.done, [pick.key]: names },
    });
  const card = (p) => <PerkCard key={p.id} perk={p} today={today} trips={trips} nextTripId={nextTripId} fmt={fmt} onChange={change} onDelete={remove} />;
  return (
    <div className="tier-benefits perks">
      {active.length === 0 && !adding && <p className="hint">Upgrade certificates, lounge passes and anything else you've picked go here, so you can use them before they expire.</p>}
      {active.map(card)}
      {active.some((p) => p.from) && <p className="hint">Check the dates against your perks on alaskaair.com. The app only knows what's usual, and you can edit them.</p>}
      {adding ? (
        <div className="tier-benefit-card">
          <PerkForm
            today={today}
            onCancel={() => setAdding(false)}
            onSave={(p) => {
              onSave({ ...perks, items: [...perks.items, p] });
              setAdding(false);
            }}
          />
        </div>
      ) : (
        <button className="btn btn-ghost" onClick={() => setAdding(true)}>
          <Plus size={16} /> Add a perk
        </button>
      )}
      {picks.length > 0 && <h4>Milestones you've reached</h4>}
      {picks.map((m) => (
        <PickCard key={m.key} pick={m} today={today} fmt={fmt} onPicked={picked} />
      ))}
      {past.length > 0 && (
        <details>
          <summary>Used or expired ({past.length})</summary>
          <div className="tier-benefits">{past.map(card)}</div>
        </details>
      )}
    </div>
  );
}
