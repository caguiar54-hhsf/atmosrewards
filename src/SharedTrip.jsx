import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Plus, Share, X } from "lucide-react";
import { BoardingPass, Modal, RouteMap } from "./ui";
import { PLAN_TYPES, planDay, plansOf, planWhen } from "./Plans";
import { timelineFor } from "./timeline";
import { holdTrip, readShared, sharedPlans, shareLink } from "./shareTrip";
import { supabase } from "./lib/supabaseClient";
import { useEscape } from "./lib/useEscape";

const PAD = { top: 84, bottom: 40, left: 56, right: 56 };
const range = (days) => {
  if (!days.length) return "";
  const [a, b] = [days[0], days[days.length - 1]];
  const year = b.slice(0, 4);
  return a === b ? `${planDay(a)}, ${year}` : `${planDay(a)} to ${planDay(b)}, ${year}`;
};
const daysOf = (legs, plans) => [...legs.map((l) => l.date), ...plans.flatMap((p) => [p.start, p.end])].filter(Boolean).sort();

function TripFlights({ legs }) {
  if (!legs.length) return null;
  // Home again at the end: the far point is the place to show.
  const first = legs[0].from;
  const far = legs[legs.length - 1].to === first ? legs[Math.ceil(legs.length / 2) - 1].to : legs[legs.length - 1].to;
  const timeline = timelineFor({ legs });
  return (
    <>
    <BoardingPass
      solid
      from={first}
      to={far}
      facts={[
        { label: "Leaves", value: planDay(legs[0].date).replace(/^\w+, /, "") },
        { label: "Flights", value: String(legs.length) },
      ]}
      timeline={timeline}
    />
      {!timeline && (
        <ul className="card shared-flights">
          {legs.map((l) => (
            <li key={l.id}>
              <span className="muted">{planDay(l.date)}</span>
              <strong>
                {l.from} to {l.to}
              </strong>
              <span className="muted">{l.flight}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function TripPlans({ plans }) {
  if (!plans.length) return null;
  return (
    <div className="card plans">
      {plans.map((p, i) => {
        const { Icon, name, start, end } = PLAN_TYPES[p.type];
        return (
          <div className="plan" key={i}>
            <Icon size={20} className="plan-icon" aria-label={name} />
            <div className="plan-main">
              <strong>{p.name}</strong>
              {p.start && (
                <span>
                  <span className="muted">{start}</span> {planWhen(p, "start")}
                </span>
              )}
              {p.end && (
                <span>
                  <span className="muted">{end}</span> {planWhen(p, "end")}
                </span>
              )}
              {p.address && (
                <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.address)}`} target="_blank" rel="noreferrer">
                  {p.address}
                </a>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const codeInAddress = () => /^#trip=([\w-]+)$/.exec(window.location.hash)?.[1] || null;

// What someone sees when they open a shared link, signed in or not.
export function SharedTripPage() {
  const [code, setCode] = useState(codeInAddress);
  useEffect(() => {
    const change = () => setCode(codeInAddress());
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  if (!code) return null;
  const close = () => {
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    setCode(null);
  };
  return <SharedPage key={code} code={code} onClose={close} />;
}

function SharedPage({ code, onClose }) {
  const trip = useMemo(() => readShared(code), [code]);
  const [signedIn, setSignedIn] = useState(true);
  const box = useRef(null);
  useEscape(onClose);
  useEffect(() => {
    box.current.focus();
    supabase.auth.getSession().then(({ data }) => setSignedIn(!!data.session)).catch(() => {});
  }, []);
  const plans = trip ? plansOf(trip) : [];
  return (
    <div className="shared-page" role="dialog" aria-modal="true" aria-label="Shared trip" tabIndex={-1} ref={box}>
      <div className="app-root">
        <div className={trip?.legs.length ? "trip-hero" : "trip-hero trip-hero-plain"}>
          {trip?.legs.length > 0 && <RouteMap legs={trip.legs} height={300} pad={PAD} label={`Map of ${trip.name}`} />}
          <header className="hero-head">
            <span className="wordmark">Kōlea</span>
            <button className="round-btn" onClick={onClose} aria-label="Close">
              <X size={20} strokeWidth={1.8} />
            </button>
          </header>
        </div>
        <div className="stack">
          {trip ? (
            <>
              <div className="trip-title">
                <span className="muted">{trip.from ? `${trip.from} shared a trip` : "A trip shared with you"}</span>
                <h1>{trip.name}</h1>
                <span className="muted">{range(daysOf(trip.legs, plans))}</span>
              </div>
              <TripFlights legs={trip.legs} />
              <TripPlans plans={plans} />
            </>
          ) : (
            <div className="trip-title">
              <h1>This link didn&rsquo;t open</h1>
              <span className="muted">Part of it may be missing. Ask for it to be sent again.</span>
            </div>
          )}
        </div>
        {trip && (
          <div className="shared-foot">
            <button
              className="save-btn"
              onClick={() => {
                holdTrip(code);
                onClose();
              }}
            >
              <Plus size={18} /> {signedIn ? "Add to my trips" : "Sign in to add it"}
            </button>
            {!signedIn && <p className="hint">You&rsquo;ll need a Kōlea account to save it.</p>}
          </div>
        )}
      </div>
    </div>
  );
}

// Shows what's about to be sent, before it goes.
export function ShareTrip({ trip, legs, from, onClose }) {
  const plans = plansOf({ plans: sharedPlans(trip) });
  const [withPlans, setWithPlans] = useState(true);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const link = shareLink({ from, trip, legs, withPlans });
  const canShare = typeof navigator.share === "function";
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setError("");
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError("Your browser didn't allow copying.");
    }
  };
  const send = async () => {
    try {
      await navigator.share({ title: trip.name, text: `${trip.name}, ${range(daysOf(legs, []))}`.replace(/, $/, ""), url: link });
      onClose();
    } catch (e) {
      if (e.name !== "AbortError") copy();
    }
  };
  return (
    <Modal title="Share trip" onClose={onClose}>
      <div className="share-trip">
        <div className="share-list">
          <div>
            <strong>They&rsquo;ll see</strong>
            <ul>
              <li>{trip.name}, and your first name</li>
              {legs.length > 0 && <li>{legs.length === 1 ? "1 flight" : `${legs.length} flights`}, with dates{legs.some((l) => l.departs || l.arrives) ? " and times" : ""}</li>}
              {withPlans && plans.map((p, i) => <li key={i}>{p.name}{p.address ? ", with its address" : ""}</li>)}
            </ul>
          </div>
          <div>
            <strong>Never sent</strong>
            <p>Costs, points, seats, receipts, notes, confirmation codes and ticket numbers.</p>
          </div>
        </div>
        {plans.length > 0 && legs.length > 0 && (
          <label className="share-plans">
            <input type="checkbox" checked={withPlans} onChange={(e) => setWithPlans(e.target.checked)} />
            <span>Include hotel, car and events</span>
          </label>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="btn-row">
          {canShare && (
            <button className="btn btn-primary" onClick={send}>
              <Share size={17} /> Send link
            </button>
          )}
          <button className={canShare ? "btn btn-ghost" : "btn btn-primary"} onClick={copy}>
            {copied ? <Check size={17} /> : <Copy size={17} />} {copied ? "Copied" : "Copy link"}
          </button>
        </div>
        <p className="hint">Anyone with the link can open it. If your plans change, send a new one.</p>
      </div>
    </Modal>
  );
}
