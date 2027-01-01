import { useEscape } from "./lib/useEscape";
import React, { useEffect, useMemo, useState } from "react";
import { ChevronDown, Download, Printer, X } from "lucide-react";
import { buildStatement, statementCSV } from "./statementMath";

const n = (v) => v.toLocaleString();
const signed = (v) => (v > 0 ? `+${n(v)}` : v < 0 ? `\u2212${n(-v)}` : "0");
const monthName = (key, year) =>
  key ? new Date(`${key}-01T00:00:00`).toLocaleDateString("en-US", { month: "long", ...(year ? { year: "numeric" } : {}) }) : "No date";

export default function Statement({ counted, opening, today, name, titleOf, dateOf, onDownload, onClose }) {
  const years = useMemo(() => [...new Set([today.slice(0, 4), ...counted.map((t) => (t.date || "").slice(0, 4)).filter((y) => /^\d{4}$/.test(y) && y <= today.slice(0, 4))])].sort().reverse(), [counted, today]);
  const [year, setYear] = useState(today.slice(0, 4));
  const [month, setMonth] = useState("");
  const [open, setOpen] = useState(null); // which months are unfolded; null means just the latest
  const [printing, setPrinting] = useState(false);
  const period = year === "all" ? "all" : month ? `${year}-${month}` : year;
  const s = useMemo(() => buildStatement(counted, opening, period, today), [counted, opening, period, today]);
  const title = period === "all" ? "All activity" : month ? monthName(period, true) : year;
  const isOpen = (key, i) => printing || !!month || (open ? open.has(key) : i === 0);
  const toggle = (key) => {
    const next = new Set(open || (s.months[0] ? [s.months[0].key] : []));
    if (!next.delete(key)) next.add(key);
    setOpen(next);
  };
  const lastMonth = year === today.slice(0, 4) ? Number(today.slice(5, 7)) : 12;

  // Unfold every month before the print window opens, then fold them back.
  useEffect(() => {
    if (!printing) return undefined;
    const done = () => setPrinting(false);
    window.addEventListener("afterprint", done);
    const go = setTimeout(() => window.print(), 100);
    return () => {
      clearTimeout(go);
      window.removeEventListener("afterprint", done);
    };
  }, [printing]);

  useEscape(onClose);
  return (
    <div className="sheet statement" role="dialog" aria-modal="true" aria-label="Points statement">
      <div className="sheet-body">
        <div className="screen-head">
          <h1>Statement</h1>
          <button className="round-btn no-print" onClick={onClose} aria-label="Close">
            <X size={20} strokeWidth={1.8} />
          </button>
        </div>
        <div className="statement-period no-print">
          <select
            className="year-select"
            aria-label="Year"
            value={year}
            onChange={(e) => {
              setYear(e.target.value);
              setMonth("");
              setOpen(null);
            }}
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
            <option value="all">All time</option>
          </select>
          {year !== "all" && (
            <select className="year-select" aria-label="Month" value={month} onChange={(e) => setMonth(e.target.value)}>
              <option value="">Whole year</option>
              {Array.from({ length: lastMonth }, (_, i) => String(i + 1).padStart(2, "0")).map((m) => (
                <option key={m} value={m}>
                  {monthName(`${year}-${m}`)}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="group statement-side">
        <div className="pass pass-solid">
          <span className="pass-top statement-top">
            <span className="pass-title-row">
              <span className="pass-title">{title}</span>
              <span className="pass-dates">{name}</span>
            </span>
            <span className="pass-fact-label">Points earned</span>
            <strong className="num statement-earned">{n(s.base + s.bonus)}</strong>
          </span>
          <span className="pass-perf" aria-hidden="true" />
          <span className="pass-facts">
            {[
              ["Base", s.base],
              ["Bonus", s.bonus],
              ["Status", s.status],
            ].map(([label, v]) => (
              <span className="pass-fact" key={label}>
                <span className="pass-fact-label">{label}</span>
                <span className="pass-fact-value">{n(v)}</span>
              </span>
            ))}
          </span>
        </div>

        <div className="card statement-sums">
          <div>
            <span>Starting balance</span>
            <strong className="num num-sm">{n(s.start)}</strong>
          </div>
          <div>
            <span>Flying, base points</span>
            <strong className="num num-sm">{signed(s.flightBase)}</strong>
          </div>
          <div>
            <span>Flying, bonus points</span>
            <strong className="num num-sm">{signed(s.flightBonus)}</strong>
          </div>
          <div>
            <span>Cards, partners and perks</span>
            <strong className="num num-sm">{signed(s.other)}</strong>
          </div>
          <div>
            <span>Points used</span>
            <strong className="num num-sm">{signed(-s.used)}</strong>
          </div>
          <div className="statement-end">
            <span>Ending balance</span>
            <strong className="num">{n(s.end)}</strong>
          </div>
        </div>
        <p className="hint">Status points count toward your tier. They're separate from the points you can spend.</p>
        </div>

        <div className="group statement-months">
        {s.months.length === 0 && <p className="empty">No activity in this period.</p>}
        {s.months.map((m, i) => (
          <section className="statement-month" key={m.key || "none"}>
            <button className="group-heading" onClick={() => toggle(m.key)} aria-expanded={isOpen(m.key, i)} disabled={!!month}>
              <span className="group-heading-left">
                {!month && <ChevronDown size={14} className={`chevron no-print ${isOpen(m.key, i) ? "" : "collapsed"}`} />}
                <strong>{monthName(m.key, year === "all")}</strong>
              </span>
              <span className="muted">{signed(m.total)} points</span>
            </button>
            {isOpen(m.key, i) && (
              <table>
                <thead>
                  <tr>
                    <th scope="col">Base</th>
                    <th scope="col">Bonus</th>
                    <th scope="col">Total</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                {m.lines.map((l) => (
                  <tbody key={l.t.id}>
                    <tr>
                      <th colSpan={4} scope="rowgroup">
                        <span>{titleOf(l.t)}</span>
                        <small>
                          {dateOf(l.t.date)}
                          {l.used ? ", points used" : ""}
                        </small>
                      </th>
                    </tr>
                    <tr>
                      <td>{n(l.base)}</td>
                      <td>{n(l.bonus)}</td>
                      <td>{signed(l.total)}</td>
                      <td>{n(l.status)}</td>
                    </tr>
                  </tbody>
                ))}
                <tfoot>
                  <tr>
                    <th colSpan={4} scope="rowgroup">
                      {monthName(m.key)} total
                    </th>
                  </tr>
                  <tr>
                    <td>{n(m.base)}</td>
                    <td>{n(m.bonus)}</td>
                    <td>{signed(m.total)}</td>
                    <td>{n(m.status)}</td>
                  </tr>
                </tfoot>
              </table>
            )}
          </section>
        ))}
        </div>
        <div className="group statement-more">
        <div className="btn-row no-print">
          <button className="btn btn-ghost" onClick={() => setPrinting(true)}>
            <Printer size={16} /> Print or PDF
          </button>
          <button className="btn btn-ghost" onClick={() => onDownload(`atmos-statement-${period}.csv`, statementCSV(s))}>
            <Download size={16} /> Spreadsheet
          </button>
        </div>
        <p className="hint">From what you've logged in Kōlea. It isn't an official Alaska Airlines statement.</p>
        </div>
      </div>
    </div>
  );
}
