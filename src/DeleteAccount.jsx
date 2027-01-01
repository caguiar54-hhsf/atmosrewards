import React, { useState } from "react";
import { Download, Loader2, Trash2 } from "lucide-react";

// Nothing is deleted until the word is typed, because none of it can be brought back.
export default function DeleteAccount({ email, onDelete, onExport, onCancel }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ready = typed.trim().toUpperCase() === "DELETE";
  const submit = async (e) => {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError("");
    try {
      await onDelete();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <form className="delete-account" onSubmit={submit}>
      <p>
        This deletes the account for <strong>{email}</strong>, with every trip, receipt, point and perk in it. It can&rsquo;t be undone. The export doesn&rsquo;t include receipt files, so save any you need first.
      </p>
      <button type="button" className="btn btn-ghost" onClick={onExport} disabled={busy}>
        <Download size={17} /> Export my data first
      </button>
      <label className="field">
        <span>Type DELETE to confirm</span>
        <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} disabled={busy} />
      </label>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="btn-row">
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
          Keep my account
        </button>
        <button type="submit" className="btn btn-danger" disabled={!ready || busy}>
          {busy ? <Loader2 size={17} className="spin" /> : <Trash2 size={17} />} {busy ? "Deleting" : "Delete it all"}
        </button>
      </div>
    </form>
  );
}
