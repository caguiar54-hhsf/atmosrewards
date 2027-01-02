import React, { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useEscape } from "./lib/useEscape";

export const CONTACT = "caguiar54@gmail.com";
export const LEGAL_DATE = "January 1, 2027";
const Mail = () => <a href={`mailto:${CONTACT}`}>{CONTACT}</a>;

const PAGES = {
  privacy: {
    title: "Privacy policy",
    lead: "Kōlea is a free trip and points tracker run by one person, Cory Aguiar, in Hilo, Hawaiʻi. This page says what it keeps about you, who can see it and how to have it deleted.",
    parts: [
      ["What Kōlea keeps", [
        "Your name and email address, a profile photo if you add one, and your password in a scrambled form that nobody can read.",
        "What you add: trips, flights, seats, confirmation and ticket numbers, hotels, cars, points, status, perks, credits and costs.",
        "Receipts you attach. Photos are saved again without the location your camera may have added.",
        "Trip emails you forward to your private Kōlea address, and any extra senders you allow. A waiting email is removed from Kōlea once you add or dismiss it.",
      ]],
      ["What it's used for", "Showing you your own trips, points, status and costs, and letting you sign in. Kōlea has no ads and no visitor tracking. Your information is never sold."],
      ["Who can see it", [
        "Other people using Kōlea can't see your account.",
        "If you share a trip, anyone with that link can see its name, your first name, the flights and, if you include them, your hotel, car and events. Costs, points, seats, confirmation codes and ticket numbers aren't in it.",
        "Cory runs the app, so he's able to reach what's stored. He only looks when it's needed to fix a problem, keep the app safe or answer something you asked.",
        "It would also be shared if the law required it.",
      ]],
      ["Companies that help run it", [
        "Supabase stores accounts, trips and receipts.",
        "Vercel runs the website. Like most web hosts, it can log basic details of each visit, such as an internet address.",
        "Resend receives the trip emails you forward, and may keep its own copy for a while.",
      ], "Each has its own privacy policy, and may store information outside Hawaiʻi."],
      ["On your device", "Kōlea saves your sign-in, your color choice and a copy of your trips in your browser so it opens without internet. The trip copy and sign-in are removed when you sign out. Kōlea doesn't follow you to other websites, so a browser's Do Not Track setting changes nothing here."],
      ["Your choices", [
        "You can change or delete anything you've added, and download your trips and activity under Export data. Receipt files aren't part of that download.",
        "To delete everything, open the menu, tap Delete my account and follow the steps. Your sign-in, trips, points and receipts are removed right away and can't be brought back.",
        <>Backups and logs kept by the companies above can take longer to clear. For those, or if you can't sign in, write to <Mail />.</>,
      ]],
      ["Keeping it safe", "Your information is sent over an encrypted connection, and each account is locked to its owner. No app can promise perfect security, so use a password you don't use anywhere else, and don't add passport, Social Security or full card numbers."],
      ["Age", "Kōlea is for adults 18 and older."],
      ["Changes and questions", <>If this policy changes, the date at the top changes too, and you'll be told about anything important. Questions? Write to <Mail />.</>],
    ],
  },
  terms: {
    title: "Terms of use",
    lead: "These are the ground rules for using Kōlea, a free app run by Cory Aguiar in Hilo, Hawaiʻi. By creating an account, you agree to them.",
    parts: [
      ["Kōlea isn't an airline app", "It's an independent project. It isn't connected to, approved by or sponsored by Alaska Airlines, Hawaiian Airlines, Atmos Rewards or any other airline or program. Their names belong to them."],
      ["Check the numbers that matter", [
        "Points, status, miles and costs in Kōlea are estimates, worked out from what you enter and from program rules that can change.",
        "The airline's own records are the ones that count. Check with the airline, hotel or card company before you book, cancel, spend points or count on a date.",
        "Kōlea doesn't book or change travel, and it isn't tax, accounting or financial advice.",
      ]],
      ["Keep your originals", "Kōlea could lose information or be unavailable. Keep your own confirmations, tickets and receipts, and use Export data now and then."],
      ["Your account", [
        "You need to be 18 or older.",
        "Use your own email address, keep your password private, and tell Cory if you think someone else got in.",
        "Only add information and receipts you have a right to use.",
      ]],
      ["Please don't", "Try to get into someone else's account, break or overload the app, or use it for anything illegal. An account that does can be closed."],
      ["What you add is yours", "You only give Kōlea permission to store it and show it back to you, so the app can work."],
      ["Free, and as is", "Kōlea comes as is, with no promise that it will always work, be correct or stay available. As far as the law allows, Cory isn't responsible for losses that come from using it, such as missed flights, lost points, denied reimbursements or lost information."],
      ["Ending things", "You can stop any time by deleting your account from the menu. Kōlea may change or shut down. If it's shutting down, you'll get notice when possible, so you can export your data first."],
      ["Changes and questions", <>If these terms change, the date at the top changes too, and you'll be told about anything important. Hawaiʻi law applies. Questions? Write to <Mail />.</>],
    ],
  },
};

const pageInAddress = () => (PAGES[window.location.hash.slice(1)] ? window.location.hash.slice(1) : null);
const open = new EventTarget();

// Opens over whatever is showing, so a half-filled form underneath is kept. Each page has its own
// address too (#privacy and #terms), for sharing.
export function LegalLink({ page, children }) {
  return (
    <a href={`#${page}`} className="legal-link">
      {children}
    </a>
  );
}

export function LegalPages() {
  const [page, setPage] = useState(pageInAddress);
  useEffect(() => {
    const change = () => setPage(pageInAddress());
    window.addEventListener("hashchange", change);
    open.addEventListener("closed", change);
    return () => {
      window.removeEventListener("hashchange", change);
      open.removeEventListener("closed", change);
    };
  }, []);
  return page ? <LegalPage key={page} page={page} /> : null;
}

function LegalPage({ page }) {
  const { title, lead, parts } = PAGES[page];
  const other = page === "privacy" ? "terms" : "privacy";
  const box = useRef(null);
  const close = () => {
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    open.dispatchEvent(new Event("closed"));
  };
  useEscape(close);
  useEffect(() => {
    const before = document.activeElement;
    box.current.focus();
    return () => before?.focus?.();
  }, []);
  return (
    <div className="legal" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={box}>
      <article>
        <header className="screen-head">
          <h1>{title}</h1>
          <button type="button" className="round-btn" onClick={close} aria-label="Close">
            <X size={20} />
          </button>
        </header>
        <p className="muted">Effective {LEGAL_DATE}</p>
        <p>{lead}</p>
        {parts.map(([heading, ...body]) => (
          <section key={heading}>
            <h2>{heading}</h2>
            {body.map((b, i) =>
              Array.isArray(b) ? (
                <ul key={i}>
                  {b.map((line, n) => (
                    <li key={n}>{line}</li>
                  ))}
                </ul>
              ) : (
                <p key={i}>{b}</p>
              )
            )}
          </section>
        ))}
        <p>
          <LegalLink page={other}>{PAGES[other].title}</LegalLink>
        </p>
      </article>
    </div>
  );
}
