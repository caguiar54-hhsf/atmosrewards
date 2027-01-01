import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, FileText, Loader2, Plus, RefreshCw, Share, Trash2, X } from "lucide-react";
import { receiptFile, receiptPictures } from "./lib/receiptFiles";
import { plansOf } from "./Plans";
import { useEscape } from "./lib/useEscape";
import { useWide } from "./lib/useWide";

// Everything on a trip that can have a receipt. The flights' receipts sit on the trip itself.
export const expensesOf = (trip) => [
  { id: "flights", name: "Flights", amount: trip.costCash || 0, paid: trip.paidPersonal && !trip.paidWork ? "personal" : "", receipts: trip.receipts || [] },
  ...plansOf(trip).map((p) => ({
    id: p.id,
    name: p.name,
    amount: p.cost || 0,
    paid: p.paid || (trip.paidPersonal && !trip.paidWork ? "personal" : ""),
    receipts: p.receipts || [],
  })),
];
export const allReceipts = (trip) => expensesOf(trip).flatMap((e) => e.receipts.map((receipt) => ({ receipt, expense: e })));
export const needsReceipt = (e) => e.amount > 0 && e.paid !== "personal" && e.receipts.length === 0;

function usePictures(receipt) {
  const [state, setState] = useState({ urls: [], more: 0, status: "loading" });
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let here = true;
    setState({ urls: [], more: 0, status: "loading" });
    receiptPictures(receipt).then(
      (p) => here && setState({ ...p, status: "ready" }),
      () => here && setState({ urls: [], more: 0, status: "failed" })
    );
    return () => {
      here = false;
    };
  }, [receipt.path, tries]);
  return [state, () => setTries((n) => n + 1)];
}

function Thumb({ receipt, label, onOpen }) {
  const [{ urls, status }] = usePictures(receipt);
  return (
    <button type="button" className="receipt-thumb" onClick={onOpen} aria-label={label}>
      {urls[0] ? <img src={urls[0]} alt="" draggable={false} /> : status === "loading" ? <Loader2 size={20} className="spin" /> : <FileText size={22} />}
    </button>
  );
}

// A hidden file picker behind a button. On a phone it offers the camera, photos and files.
function PickFile({ className, label, children, multiple, onFiles }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pick = async (e) => {
    const files = [...e.target.files];
    e.target.value = "";
    if (!files.length) return;
    setError("");
    setBusy(true);
    try {
      await onFiles(files);
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };
  return (
    <>
      <button type="button" className={className} disabled={busy} aria-label={label} onClick={() => input.current.click()}>
        {busy ? (
          <>
            <Loader2 size={16} className="spin" /> Saving
          </>
        ) : (
          children
        )}
      </button>
      <input ref={input} type="file" hidden accept="image/*,application/pdf" multiple={multiple} onChange={pick} />
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes("Files");

// A file dropped just beside an expense would otherwise replace the whole app with that file.
function keepPage(e) {
  if (!hasFiles(e) || e.defaultPrevented) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = "none";
}

// Takes files dragged from the computer onto the card this strip sits in.
function useDrop(ref, onFiles) {
  const [state, setState] = useState({ over: false, busy: false, error: "" });
  const latest = useRef(onFiles);
  latest.current = onFiles;
  useEffect(() => {
    const spot = ref.current.closest("[data-drop]") || ref.current;
    let depth = 0;
    let busy = false;
    let here = true;
    const set = (next) => here && setState((s) => ({ ...s, ...next }));
    const enter = (e) => {
      if (!hasFiles(e)) return;
      depth += 1;
      set({ over: true });
    };
    const leave = (e) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) set({ over: false });
    };
    const over = (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = busy ? "none" : "copy";
    };
    const drop = async (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      const files = [...e.dataTransfer.files];
      if (busy || !files.length) return set({ over: false });
      busy = true;
      set({ over: false, busy: true, error: "" });
      let error = "";
      try {
        await latest.current(files);
      } catch (err) {
        error = err.message;
      }
      busy = false;
      set({ busy: false, error });
    };
    const on = [[spot, "dragenter", enter], [spot, "dragleave", leave], [spot, "dragover", over], [spot, "drop", drop], [window, "dragover", keepPage], [window, "drop", keepPage]];
    on.forEach(([to, name, fn]) => to.addEventListener(name, fn));
    return () => {
      here = false;
      on.forEach(([to, name, fn]) => to.removeEventListener(name, fn));
    };
  }, []);
  return state;
}

export function ReceiptStrip({ expense, onAdd, onOpen }) {
  const strip = useRef(null);
  const { over, busy, error } = useDrop(strip, onAdd);
  return (
    <div className="receipt-strip" ref={strip}>
      {expense.receipts.map((r, i) => (
        <Thumb key={r.id} receipt={r} label={`Open receipt ${i + 1} for ${expense.name}`} onOpen={() => onOpen(r)} />
      ))}
      <PickFile className="receipt-add" label={`Add receipt for ${expense.name}`} multiple onFiles={onAdd}>
        <Plus size={16} /> Add receipt
      </PickFile>
      {(over || busy) && (
        <div className="drop-note" role="status">
          {busy ? <Loader2 size={18} className="spin" /> : <Plus size={18} />}
          {busy ? "Saving" : `Drop it on ${expense.name}`}
        </div>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

// Every receipt on a trip in one place, by expense.
export function ReceiptsWindow({ trips, trip, money, onTrip, onAdd, onOpen, onClose }) {
  useEscape(onClose);
  const wide = useWide();
  const expenses = trip ? expensesOf(trip) : [];
  const missing = expenses.filter(needsReceipt).length;
  const count = expenses.reduce((s, e) => s + e.receipts.length, 0);
  return (
    <div className="sheet receipts" role="dialog" aria-modal="true" aria-label="Receipts">
      <div className="sheet-body">
        <div className="screen-head">
          <h1>Receipts</h1>
          <button className="round-btn" onClick={onClose} aria-label="Close">
            <X size={20} strokeWidth={1.8} />
          </button>
        </div>
        {trips.length > 0 && (
          <label className="field">
            <span>Trip</span>
            <select value={trip?.id || ""} onChange={(e) => onTrip(e.target.value)}>
              {trips.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {!trip && <p className="empty">Add a trip first, then you can keep its receipts here.</p>}
        {trip && (
          <p className="hint">
            {count === 0 ? "No receipts yet." : `${count} ${count === 1 ? "receipt" : "receipts"}.`}
            {missing > 0 && ` ${missing} ${missing === 1 ? "expense still needs" : "expenses still need"} one.`}
          </p>
        )}
        {wide && trip && <p className="hint">Drag a photo or PDF from your computer onto an expense, or use Add receipt.</p>}
        <div className="group card-grid">
        {expenses.map((e) => (
          <section className="card receipt-group" data-drop key={e.id}>
            <div className="card-head">
              <strong>{e.name}</strong>
              {e.amount > 0 && <span className="num num-sm">{money(e.amount)}</span>}
            </div>
            <ReceiptStrip expense={e} onAdd={(files) => onAdd(e.id, files)} onOpen={onOpen} />
          </section>
        ))}
        </div>
        {trip && <p className="hint">Only you can open these. Keep the originals until you've been paid back.</p>}
      </div>
    </div>
  );
}

// One receipt, full screen. Tap a picture to zoom in and out.
export function ReceiptViewer({ trip, startId, money, onReplace, onDelete, onClose }) {
  const list = allReceipts(trip);
  const [id, setId] = useState(startId);
  const at = Math.max(0, list.findIndex((x) => x.receipt.id === id));
  const item = list[at];
  useEffect(() => {
    if (!item) onClose();
  }, [!item]);
  useEffect(() => {
    const keys = (e) => {
      if (e.key === "ArrowRight" && list[at + 1]) setId(list[at + 1].receipt.id);
      if (e.key === "ArrowLeft" && at > 0) setId(list[at - 1].receipt.id);
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });
  useEscape(onClose);
  if (!item) return null;
  const { receipt, expense } = item;
  return (
    <div className="receipt-viewer" role="dialog" aria-modal="true" aria-label={`Receipt for ${expense.name}`}>
      <header>
        <div>
          <strong>{expense.name}</strong>
          <span>{[expense.amount > 0 && money(expense.amount), list.length > 1 && `${at + 1} of ${list.length}`].filter(Boolean).join(", ")}</span>
        </div>
        <button onClick={onClose} aria-label="Close" autoFocus>
          <X size={22} strokeWidth={1.8} />
        </button>
      </header>
      <ViewerPages key={receipt.id} receipt={receipt} name={expense.name} />
      <footer>
        <button disabled={at === 0} onClick={() => setId(list[at - 1].receipt.id)} aria-label="Previous receipt">
          <ChevronLeft size={22} />
        </button>
        <ShareFile receipt={receipt} name={expense.name} />
        <PickFile
          label="Replace this receipt"
          onFiles={async ([file]) => {
            const next = await onReplace(expense.id, receipt, file);
            setId(next.id);
          }}
        >
          <RefreshCw size={18} /> Replace
        </PickFile>
        <button
          onClick={() => {
            if (!window.confirm("Delete this receipt? You can't get it back.")) return;
            setId((list[at + 1] || list[at - 1])?.receipt.id);
            onDelete(expense.id, receipt);
          }}
        >
          <Trash2 size={18} /> Delete
        </button>
        <button disabled={at === list.length - 1} onClick={() => setId(list[at + 1].receipt.id)} aria-label="Next receipt">
          <ChevronRight size={22} />
        </button>
      </footer>
    </div>
  );
}

function ViewerPages({ receipt, name }) {
  const [{ urls, more, status }, retry] = usePictures(receipt);
  const [zoom, setZoom] = useState(false);
  const area = useRef(null);
  // Zoom toward the spot that was tapped.
  const toggle = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const spot = [(e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height];
    const picture = e.currentTarget;
    const pane = area.current;
    setZoom(!zoom);
    if (!zoom)
      requestAnimationFrame(() => {
        pane.scrollLeft = picture.offsetLeft + picture.offsetWidth * spot[0] - pane.clientWidth / 2;
        pane.scrollTop = picture.offsetTop + picture.offsetHeight * spot[1] - pane.clientHeight / 2;
      });
  };
  return (
    <div className={`viewer-pages${zoom ? " zoomed" : ""}${urls.length === 1 ? " single" : ""}`} ref={area}>
      {status === "loading" && <Loader2 size={28} className="spin" aria-label="Loading" />}
      {status === "failed" && (
        <div className="viewer-note">
          <p>This receipt couldn't be opened. Check your connection.</p>
          <button onClick={retry}>Try again</button>
        </div>
      )}
      {urls.map((url, i) => (
        <button key={url} className="viewer-page" onClick={toggle} aria-label={zoom ? "Zoom out" : "Zoom in"}>
          <img src={url} alt={`${name} receipt${urls.length > 1 ? `, page ${i + 1}` : ""}`} />
        </button>
      ))}
      {more > 0 && <p className="viewer-note">{more} more {more === 1 ? "page" : "pages"}. Use Share to see the whole file.</p>}
    </div>
  );
}

function ShareFile({ receipt, name }) {
  const share = async () => {
    let blob;
    try {
      blob = await receiptFile(receipt);
    } catch {
      return; // the viewer already says it couldn't be opened
    }
    const title = `${name.replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "Trip"} receipt.${receipt.type === "pdf" ? "pdf" : "jpg"}`;
    const file = new File([blob], title, { type: blob.type || (receipt.type === "pdf" ? "application/pdf" : "image/jpeg") });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return;
      } catch (e) {
        if (e.name === "AbortError") return;
      }
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = title;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  };
  return (
    <button onClick={share}>
      <Share size={18} /> Share
    </button>
  );
}

// The receipts at the end of a trip report, one after another, each labeled. `onReady` says when
// every picture has arrived, so printing doesn't leave blanks.
export function ReceiptPages({ trip, money, onReady }) {
  const list = allReceipts(trip);
  const [pages, setPages] = useState(null);
  useEffect(() => {
    let here = true;
    Promise.all(
      list.map(({ receipt }) =>
        receiptPictures(receipt)
          .then(async (p) => {
            await Promise.all(p.urls.map((src) => Object.assign(new Image(), { src }).decode().catch(() => {})));
            return p;
          })
          .catch(() => null)
      )
    ).then((found) => {
      if (!here) return;
      setPages(found);
      onReady(found.filter((p) => !p).length);
    });
    return () => {
      here = false;
    };
  }, []);
  if (!list.length) return null;
  return (
    <section className="report-receipts">
      <h3>Receipts</h3>
      {!pages && (
        <p className="hint">
          <Loader2 size={16} className="spin" /> Loading receipts
        </p>
      )}
      {pages &&
        list.flatMap(({ receipt, expense }, i) =>
          (pages[i]?.urls || []).map((url, n, all) => (
            <figure key={url}>
              <figcaption>
                <strong>{expense.name}</strong>
                <span>{[expense.amount > 0 && money(expense.amount), all.length > 1 && `page ${n + 1}`].filter(Boolean).join(", ")}</span>
              </figcaption>
              <img src={url} alt={`${expense.name} receipt`} />
            </figure>
          ))
        )}
      {pages?.some((p) => p?.more) && <p className="hint">Only the first 10 pages of a long PDF are shown.</p>}
    </section>
  );
}
