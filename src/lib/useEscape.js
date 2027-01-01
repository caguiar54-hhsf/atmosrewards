import { useEffect, useRef } from "react";

// The Escape key closes whatever is on top, one window at a time.
const open = [];
let listening = false;
const onKey = (e) => {
  if (e.key === "Escape" && !e.isComposing && open.length) open[open.length - 1].current();
};
export function useEscape(onClose) {
  const latest = useRef(onClose);
  latest.current = onClose;
  useEffect(() => {
    if (!listening) window.addEventListener("keydown", onKey);
    listening = true;
    open.push(latest);
    return () => {
      open.splice(open.indexOf(latest), 1);
    };
  }, []);
}
