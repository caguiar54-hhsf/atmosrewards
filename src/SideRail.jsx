import React from "react";
import { Award, Gift, Home, Layers, MoreHorizontal, Plane, Plus, Receipt, ReceiptText, Scale } from "lucide-react";

const SCREENS = [
  ["home", "Home", Home],
  ["trips", "Trips", Plane],
  ["status", "Status", Award],
];
const TOOLS = [
  ["statement", "Statement", ReceiptText],
  ["receipts-", "Receipts", Receipt],
  ["programs", "Your programs", Layers],
  ["perks", "Your perks", Gift],
  ["fare", "Points or cash", Scale],
];

// These fill the screen beside the menu. The rest open as a window on top.
export const SHEET_PAGES = ["statement", "receipts-", "programs"];

// The desktop menu. Everything else is under More, which opens the same menu the phone has.
export default function SideRail({ user, avatar, current, onTab, onAdd, onOpen, onMore }) {
  return (
    <aside className="rail">
      <div className="wordmark">Kōlea</div>
      <button className="btn btn-primary rail-add" onClick={onAdd}>
        <Plus size={18} /> Add a trip
      </button>
      <nav aria-label="Main">
        {SCREENS.map(([id, name, Icon]) => (
          <button key={id} className="rail-item" aria-current={current === id ? "page" : undefined} onClick={() => onTab(id)}>
            <Icon size={19} /> {name}
          </button>
        ))}
      </nav>
      <div className="rail-tools">
        {TOOLS.map(([id, name, Icon]) => (
          <button key={id} className="rail-item" aria-current={current === id ? "page" : undefined} onClick={() => onOpen(id)}>
            <Icon size={19} /> {name}
          </button>
        ))}
      </div>
      <button className="rail-item rail-user" onClick={onMore}>
        {avatar}
        <span>{user.fullName || "You"}</span>
        <MoreHorizontal size={19} />
      </button>
    </aside>
  );
}
