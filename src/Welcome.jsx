import React, { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, ClipboardPaste, Copy } from "lucide-react";
import { searchAirports } from "./airports";
import { mailAddress, MAIL_DOMAIN } from "./mailbox";
import { TIERS } from "./atmosRules";
import { AIRLINES, programProgress } from "./programs";
import { BoardingPass } from "./ui";

const digits = (v) => v.replace(/\D/g, "").slice(0, 8);
const show = (v) => (v === "" ? "" : Number(v).toLocaleString());
const tierFor = (points) => TIERS.filter((t) => points >= t.threshold).length; // 0 is none

// Turns the answers into what the app keeps: a starting balance, starting lifetime miles, and
// entries for status points already earned.
export function startingData({ points, status, lifetime, tier, airline }, today) {
  if (airline !== "atmos") {
    const rule = AIRLINES[airline];
    const progress = programProgress({ airline }, Number(today.slice(0, 4)));
    return {
      opening: null,
      lifetime: null,
      entries: [],
      program: {
        id: airline, airline, name: rule.name, number: "", balance: Number(points) || 0, status: (tier > 0 && rule.levels?.[tier - 1].name) || "", expires: "", lastActive: "", card: false, updated: today,
        ...(progress ? { earned: Number(status) || 0, flights: 0, earnedYear: progress.year } : {}),
      },
    };
  }
  const year = Number(today.slice(0, 4));
  const entry = (date, description, statusPoints) => ({
    date, description, statusPoints, sign: "earn", flightPoints: 0, bonusPoints: 0, redeemPoints: 0, planned: false, notes: "", tripId: null,
  });
  const n = Number(status) || 0;
  return {
    opening: Number(points) ? { amount: Number(points), asOf: today, note: "When I joined Kōlea" } : null,
    lifetime: Number(lifetime) ? { amount: Number(lifetime), asOf: today, note: "When I joined Kōlea" } : null,
    entries: [
      // Status you already hold but haven't earned again yet comes from last year.
      ...(tier > tierFor(n) ? [entry(`${year - 1}-12-31`, `${TIERS[tier - 1].name} status earned in ${year - 1}`, TIERS[tier - 1].threshold)] : []),
      ...(n ? [entry(today, `Status points earned before joining, ${year}`, n)] : []),
    ],
  };
}

// Answers are kept as they're typed, so closing the app halfway doesn't lose them.
const DRAFT = "atmos-welcome";
const WEEK = 7 * 86400000;
export async function loadWelcome() {
  try {
    return JSON.parse((await window.storage.get(DRAFT))?.value || "null");
  } catch {
    return null;
  }
}
function useDraft(draft) {
  const timer = useRef(null);
  const saving = useRef(Promise.resolve());
  const latest = useRef(draft);
  const opened = useRef(JSON.stringify(draft));
  latest.current = draft;
  const text = JSON.stringify(draft);
  const save = () => {
    clearTimeout(timer.current);
    timer.current = null;
    const value = JSON.stringify({ ...latest.current, at: Date.now() });
    saving.current = saving.current.then(() => window.storage.set(DRAFT, value)).catch(() => {});
  };
  useEffect(() => {
    if (text === opened.current) return;
    opened.current = "";
    timer.current = setTimeout(save, 500);
    return () => clearTimeout(timer.current);
  }, [text]);
  useEffect(() => {
    const leaving = () => document.visibilityState === "hidden" && timer.current && save();
    document.addEventListener("visibilitychange", leaving);
    return () => document.removeEventListener("visibilitychange", leaving);
  }, []);
  // Waits for a save that's still on its way, so it can't come back afterwards.
  return () => {
    clearTimeout(timer.current);
    timer.current = null;
    saving.current.then(() => window.storage.delete(DRAFT)).catch(() => {});
  };
}

// Three short steps for someone new. Every answer can be skipped.
export default function Welcome({ name, today, draft, onFinish }) {
  // After a week the numbers may have changed, so go back to them with the answers filled in.
  const [step, setStep] = useState(draft ? (Date.now() - draft.at > WEEK ? Math.min(draft.step, 1) : draft.step) : 0);
  const [a, setA] = useState({ points: "", status: "", lifetime: "", tier: 0, home: "", airline: "atmos", ...draft?.a });
  const [airport, setAirport] = useState(draft?.airport || "");
  const [address, setAddress] = useState("");
  const [copied, setCopied] = useState(false);
  const rule = AIRLINES[a.airline]; // none for Atmos
  const levels = rule ? rule.levels || [] : TIERS;
  const year = rule?.year ? Math.max(rule.year, Number(today.slice(0, 4))) : today.slice(0, 4);
  const set = (patch) => setA((prev) => ({ ...prev, ...patch }));
  const found = airport && !a.home ? searchAirports(airport).slice(0, 4) : [];
  const clearDraft = useDraft({ step, a, airport });
  const finish = (next) => {
    clearDraft();
    onFinish({ ...startingData(a, today), home: a.home }, next);
  };

  useEffect(() => {
    if (step === 3 && MAIL_DOMAIN) mailAddress().then(setAddress).catch(() => {});
  }, [step]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // the address can still be pressed and held
    }
  };

  const field = (label, key) => (
    <label className="welcome-field">
      <span>{label}</span>
      <input inputMode="numeric" placeholder="0" value={show(a[key])} onChange={(e) => set({ [key]: digits(e.target.value) })} />
    </label>
  );
  const first = (name || "").trim().split(/\s+/)[0];

  return (
    <div className="sheet welcome" role="dialog" aria-modal="true" aria-label="Welcome">
      <div className="sheet-body">
        {step > 0 && (
          <div className="welcome-steps" role="img" aria-label={`Step ${step} of 3`}>
            {[1, 2, 3].map((i) => (
              <i key={i} className={i <= step ? "done" : ""} />
            ))}
          </div>
        )}
        {step === 0 && (
          <>
            <h1 className="welcome-title">{first ? `Aloha, ${first}` : "Aloha"}</h1>
            <p className="welcome-lead">Your points, status and trips, all in one place.</p>
            <div className="source-list" role="group" aria-label="Your main rewards program">
              <span className="welcome-ask">Which program do you use most?</span>
              {[["atmos", "Atmos (Alaska, Hawaiian)"], ...Object.entries(AIRLINES).map(([id, x]) => [id, x.name])].map(([id, label]) => (
                <button key={id} aria-pressed={a.airline === id} onClick={() => set({ airline: id, tier: 0, status: "", lifetime: "" })}>
                  {label}
                  {a.airline === id && <Check size={16} />}
                </button>
              ))}
            </div>
            <BoardingPass
              solid
              title="Your next trip"
              from="ITO"
              to="LAS"
              facts={[
                { label: "Points", value: "+4,250" },
                { label: "Status", value: "+2,816" },
                { label: "Flights", value: "2" },
              ]}
            />
            <p className="hint">
              Setting up takes about two minutes. Have your {rule ? rule.name : "Alaska"} account open so you can copy a few numbers. You can change programs later.
            </p>
          </>
        )}
        {step === 1 && (
          <>
            <h1 className="welcome-title">Where you are today</h1>
            <p className="welcome-lead">Copy these from your {rule ? `${rule.name} ${rule.program}` : "Atmos Rewards"} account.</p>
            <div className="welcome-fields">
              {field(`${rule?.unit === "miles" ? "Miles" : "Points"} you can spend`, "points")}
              {(!rule || rule.levels) && field(`${rule ? rule.metric[0].toUpperCase() + rule.metric.slice(1) : "Status points"} in ${year}`, "status")}
              {!rule && field("Lifetime miles", "lifetime")}
            </div>
            <p className="hint">Leave any blank if you're not sure. You can add them later.</p>
          </>
        )}
        {step === 2 && (
          <>
            <h1 className="welcome-title">{levels.length ? "Your status and home airport" : "Your home airport"}</h1>
            {levels.length > 0 && <p className="welcome-lead">What does your {rule ? rule.name : "Atmos"} card say?</p>}
            {levels.length > 0 && <div className="source-list" role="group" aria-label="Your status">
              {["No status yet", ...levels.map((t) => t.name)].map((t, i) => (
                <button key={t} aria-pressed={a.tier === i} onClick={() => set({ tier: i })}>
                  {t}
                  {a.tier === i && <Check size={16} />}
                </button>
              ))}
            </div>}
            <label className="welcome-field">
              <span>Home airport</span>
              <input
                className="welcome-airport"
                value={airport}
                placeholder="City or code"
                autoCorrect="off"
                onChange={(e) => {
                  setAirport(e.target.value);
                  set({ home: "" });
                }}
              />
            </label>
            {found.length > 0 && (
              <div className="welcome-matches">
                {found.map(([code, city]) => (
                  <button
                    key={code}
                    onClick={() => {
                      set({ home: code });
                      setAirport(city);
                    }}
                  >
                    <span>{city}</span>
                    <strong className="num num-sm">{code}</strong>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
        {step === 3 && (
          <>
            <h1 className="welcome-title">Add your next trip</h1>
            {rule ? (
              <p className="welcome-lead">Add your flights by picking the airports and dates. It takes about a minute.</p>
            ) : (
              <>
            <p className="welcome-lead">The easy way: email your Alaska or Hawaiian receipt to your own private address.</p>
            {address && (
              <div className="card welcome-mail">
                <strong>{address}</strong>
                <button className="btn btn-ghost" onClick={copy}>
                  {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? "Copied" : "Copy address"}
                </button>
              </div>
            )}
            <ul className="welcome-list">
              <li>Forward it from the email you signed in with, or send it straight from Alaska's site.</li>
              <li>The trip shows up on Home, and nothing is added until you say so.</li>
              <li>Find this address anytime in the menu, under Email in a trip.</li>
            </ul>
              </>
            )}
            <button className="btn btn-ghost" onClick={() => finish("trip")}>
              {!rule && <ClipboardPaste size={16} />} {rule ? "Add my next trip" : "Paste an email or type it in"}
            </button>
          </>
        )}
      </div>
      <div className="sheet-foot">
        <button className="save-btn" onClick={() => (step === 3 ? finish() : setStep(step + 1))}>
          {["Get started", "Next", "Next", "Go to my points"][step]} {step < 3 && <ArrowRight size={18} />}
        </button>
        <div className="welcome-back">
          {step === 0 ? (
            <button className="link-btn" onClick={() => {
                clearDraft();
                onFinish(null);
              }}>
              Skip for now
            </button>
          ) : (
            <button className="link-btn" onClick={() => setStep(step - 1)}>
              Back
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
