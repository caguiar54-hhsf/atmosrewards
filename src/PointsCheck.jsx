import React, { useState } from "react";
import { Check } from "lucide-react";
import { CREDIT_PAGE, expected, isOverdue, waitDays } from "./postedPoints";

const amounts = (a, award) =>
  award ? `${a.status.toLocaleString()} status points` : `${a.points.toLocaleString()} points and ${a.status.toLocaleString()} status`;

const number = (v) => Math.max(0, Math.round(Number(String(v).replace(/,/g, "")) || 0));

function AskAlaska({ t, trip }) {
  const details = [trip?.confirmationCode && `Confirmation ${trip.confirmationCode}`, trip?.ticketNumber && `Ticket ${trip.ticketNumber}`].filter(Boolean);
  return (
    <div className="ask-alaska">
      {details.length > 0 && <span className="muted">{details.join(", ")}</span>}
      <a className="link-btn" href={CREDIT_PAGE} target="_blank" rel="noreferrer">
        Ask Alaska for the points
      </a>
    </div>
  );
}

function LandedFlight({ t, trip, title, date, now, onPost }) {
  const [editing, setEditing] = useState(false);
  const [points, setPoints] = useState("");
  const [status, setStatus] = useState("");
  const want = expected(t);
  const award = t.sign === "redeem";
  const ready = status.trim() !== "" && (award || points.trim() !== "");
  return (
    <div className="check-flight">
      <div className="tx-date">{date}</div>
      <div className="planned-desc">{title}</div>
      <div className="planned-est">
        Expected <strong>{amounts(want, award)}</strong>
      </div>
      {editing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (ready) onPost(t, { points: award ? 0 : number(points), status: number(status) });
          }}
        >
          <div className="check-inputs">
            {!award && (
              <label className="points-field">
                <span>Points posted</span>
                <input inputMode="numeric" value={points} placeholder="0" autoFocus onChange={(e) => setPoints(e.target.value.replace(/[^\d,]/g, ""))} />
              </label>
            )}
            <label className="points-field">
              <span>Status posted</span>
              <input inputMode="numeric" value={status} placeholder="0" onChange={(e) => setStatus(e.target.value.replace(/[^\d,]/g, ""))} />
            </label>
          </div>
          <div className="expanded-actions">
            <button type="button" className="btn btn-ghost btn-sm expanded-btn" onClick={() => setEditing(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-sm expanded-btn" disabled={!ready}>
              Save
            </button>
          </div>
        </form>
      ) : (
        <div className="expanded-actions">
          <button className="btn btn-ghost btn-sm expanded-btn" onClick={() => setEditing(true)}>
            Different
          </button>
          <button className="btn btn-primary btn-sm expanded-btn" onClick={() => onPost(t, want)}>
            <Check size={16} /> It matches
          </button>
        </div>
      )}
      {isOverdue(t, now) && !editing && (
        <>
          <p className="hint">Still not there? It has been more than {waitDays(t)} days, so you can ask for it.</p>
          <AskAlaska t={t} trip={trip} />
        </>
      )}
    </div>
  );
}

export default function PointsCheck({ landed, short, trips, now, titleOf, dateOf, onPost, onPostAll, onFilled, onAccept }) {
  const tripOf = (t) => trips.find((x) => x.id === t.tripId);
  if (!landed.length && !short.length) return <p className="empty">All checked. Your totals are up to date.</p>;
  return (
    <div className="points-check">
      {landed.length > 0 && (
        <>
          <p className="hint">
            Compare these with your activity on alaskaair.com. If a flight isn't there yet, leave it and come back. Alaska and Hawaiian
            flights can take 7 days, partner airlines 14.
          </p>
          {landed.length > 1 && (
            <button className="btn btn-ghost" onClick={onPostAll}>
              All {landed.length} match
            </button>
          )}
          {landed.map((t) => (
            <LandedFlight key={t.id} t={t} trip={tripOf(t)} title={titleOf(t)} date={dateOf(t.date)} now={now} onPost={onPost} />
          ))}
        </>
      )}
      {short.length > 0 && <h4>Came up short</h4>}
      {short.map((t) => (
        <div className="check-flight" key={t.id}>
          <div className="tx-date">{dateOf(t.date)}</div>
          <div className="planned-desc">{titleOf(t)}</div>
          <div className="planned-est">
            Got <strong>{amounts(expected(t), t.sign === "redeem")}</strong>, expected {amounts(t.short, t.sign === "redeem")}
          </div>
          <AskAlaska t={t} trip={tripOf(t)} />
          <div className="expanded-actions">
            <button className="btn btn-ghost btn-sm expanded-btn" onClick={() => onAccept(t)}>
              Keep as is
            </button>
            <button className="btn btn-primary btn-sm expanded-btn" onClick={() => onFilled(t)}>
              <Check size={16} /> They came in
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
