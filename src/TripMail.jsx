import React, { useEffect, useState } from "react";
import { Check, Copy, Plus, X } from "lucide-react";
import { loadSenders, mailAddress, saveSenders } from "./mailbox";

export default function TripMail({ account }) {
  const [address, setAddress] = useState("");
  const [senders, setSenders] = useState([]);
  const [draft, setDraft] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    Promise.all([mailAddress(), loadSenders()])
      .then(([a, s]) => {
        setAddress(a);
        setSenders(s);
      })
      .catch(() => setError("Couldn't load your address. Check your connection and open this again."));
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError("Your browser didn't allow that. Press and hold the address to copy it.");
    }
  };
  const change = async (list) => {
    setError("");
    if (await saveSenders(list)) {
      setSenders(list);
      setDraft("");
    } else setError("That didn't save. Check your connection and try again.");
  };
  const add = (e) => {
    e.preventDefault();
    const email = draft.trim().toLowerCase();
    if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) setError("That doesn't look like an email address.");
    else change(Array.from(new Set([...senders, email])));
  };

  return (
    <div className="trip-mail">
      <p className="hint">
        Forward your Alaska or Hawaiian confirmation to this address, or send it here from Alaska's site. The trip shows up on Home for you to check before it's added.
        Forward a new one if your flights change.
      </p>
      <p className="hint">Hotel and rental car confirmations work too. Forward them from your own email.</p>
      {address && <p className="mail-address">{address}</p>}
      <button className="btn btn-primary" disabled={!address} onClick={copy}>
        {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? "Copied" : "Copy address"}
      </button>
      <p className="hint">Save it as a contact so it's easy to find. Keep it to yourself.</p>
      <h4>Accepts email from</h4>
      <ul className="mail-senders">
        <li>
          {account} <span className="muted">Your account</span>
        </li>
        <li>Alaska and Hawaiian Airlines</li>
        {senders.map((s) => (
          <li key={s}>
            {s}
            <button className="icon-btn" aria-label={`Remove ${s}`} onClick={() => change(senders.filter((x) => x !== s))}>
              <X size={16} />
            </button>
          </li>
        ))}
      </ul>
      <form className="mail-add" onSubmit={add}>
        <input type="email" aria-label="Another email address you use" placeholder="Another address you use" value={draft} onChange={(e) => setDraft(e.target.value)} />
        <button className="btn btn-ghost" disabled={!address}>
          <Plus size={16} /> Add
        </button>
      </form>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
