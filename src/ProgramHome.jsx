import React from "react";
import { ChevronRight, Pencil } from "lucide-react";
import { TierGauge } from "./ui";
import { expiryLine } from "./OtherPrograms";
import { AIRLINES, programProgress } from "./programs";

// What's left to keep the status already held, or else to reach the next one.
const toGo = (progress) => {
  const { keep, earned, flights } = progress;
  const next = keep || progress.next;
  return `${(next.threshold - earned).toLocaleString()} ${progress.metric}${next.flights ? ` or ${next.flights - flights} flights` : ""} to ${keep ? "keep" : "reach"} ${next.name}`;
};

// The big number at the top of Home, for a main program other than Atmos.
export function ProgramHero({ program, today, fmt, onEdit }) {
  const unit = AIRLINES[program.airline]?.unit || "points";
  return (
    <div className="hero-points">
      <span className="label">
        {program.name} {unit}
      </span>
      <h1 className="big-number">{program.balance.toLocaleString()}</h1>
      <div className="hero-sub">
        <span>{program.updated === today ? "Updated today" : `Updated ${fmt(program.updated)}`}</span>
        <button className="link-text" onClick={onEdit}>
          <Pencil size={14} /> Update
        </button>
      </div>
    </div>
  );
}

export function ProgramTierCard({ program, yearNow, today, fmt, onOpen }) {
  const progress = programProgress(program, yearNow);
  const held = program.status || progress?.top?.name;
  return (
    <button className="card tier-card" onClick={onOpen}>
      {progress && <TierGauge value={progress.earned} tiers={progress.levels} unit={progress.metric} compact />}
      <span className="tier-card-text">
        <span className="display-md">{held || (progress ? "No status yet" : program.name)}</span>
        <span className="muted">
          {!progress ? expiryLine(program, today, fmt) : progress.next ? toGo(progress) : "Top status reached"}
        </span>
      </span>
    </button>
  );
}

export function AtmosCard({ balance, status, onOpen }) {
  return (
    <button className="card" onClick={onOpen}>
      <span className="card-head">
        <span>Atmos points</span>
        <span className="link-text">
          Your programs <ChevronRight size={16} />
        </span>
      </span>
      <span className="figure-row">
        <strong className="num">{balance.toLocaleString()}</strong>
        <span className="muted">{status || "No tier yet"}</span>
      </span>
    </button>
  );
}

// The Status screen for a main program other than Atmos.
export function ProgramStatus({ program, yearNow, today, fmt, onEdit, onAtmos }) {
  const progress = programProgress(program, yearNow);
  return (
    <>
      {progress ? (
        <>
          <div className="gauge-wrap">
            <TierGauge value={progress.earned} tiers={progress.levels} unit={progress.metric} />
            <div className="gauge-text">
              <span className="display-lg">{program.status || progress.top?.name || "No status yet"}</span>
              <strong className="num">{progress.earned.toLocaleString()}</strong>
              <span className="muted">
                {progress.metric} in {progress.year}
              </span>
            </div>
          </div>
          <button className="btn btn-primary" onClick={onEdit}>
            <Pencil size={16} /> Update my progress
          </button>
          <div className="card">
            <span className="card-head">
              <span>
                {program.name} status in {progress.year}
              </span>
            </span>
            {progress.levels.map((l) => (
              <span className="tier-row" key={l.name}>
                <i className={l.reached ? "tier-dot done" : "tier-dot"} />
                <span>
                  {l.name} <small>{l.threshold.toLocaleString()}</small>
                  {l.flights && <small className="tier-or">or {l.flights} flights</small>}
                </span>
                {l.reached ? <em>Reached</em> : <strong className="num num-sm">{(l.threshold - progress.earned).toLocaleString()} to go</strong>}
              </span>
            ))}
          </div>
          <p className="hint">
            {progress.note && `${progress.note} `}Progress starts over every January 1. The app can't work it out from your flights, so copy it from your {program.name} account.
          </p>
        </>
      ) : (
        <div className="card">
          <strong>{program.name}</strong>
          <span className="figure-row">
            <strong className="num">{program.balance.toLocaleString()}</strong>
            <span className="muted">{AIRLINES[program.airline]?.unit || "points"}</span>
          </span>
          {program.status && <span>{program.status}</span>}
          <span className="muted">{expiryLine(program, today, fmt)}</span>
          {program.airline && <p className="hint">{program.name} doesn't have status levels.</p>}
          <button className="btn btn-ghost" onClick={onEdit}>
            <Pencil size={16} /> Update
          </button>
        </div>
      )}
      <button className="card" onClick={onAtmos}>
        <span className="card-head">
          <span>Your Atmos status</span>
          <span className="link-text">
            See it <ChevronRight size={16} />
          </span>
        </span>
      </button>
    </>
  );
}
