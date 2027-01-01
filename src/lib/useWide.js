import { useEffect, useState } from "react";

// A computer-sized window gets the desktop layout. Phones and narrow windows keep the one column.
const QUERY = "(min-width: 1080px)";
export function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia(QUERY).matches);
  useEffect(() => {
    const list = window.matchMedia(QUERY);
    const change = () => setWide(list.matches);
    list.addEventListener("change", change);
    return () => list.removeEventListener("change", change);
  }, []);
  return wide;
}
