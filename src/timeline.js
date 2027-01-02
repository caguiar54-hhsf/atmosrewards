import { cityOf } from "./airports";
import { flightTimes, fmtLength, fmtTime, layover } from "./times";

// The trip hour by hour for the pass on Home and on the trip page. The Trips list keeps the short
// version, and so does a trip with no times saved.
export const timelineFor = (v) => {
  if (!v.legs.some((l) => l.departs || l.arrives)) return null;
  const flights = v.legs.map((l) => ({ ...l, origin: l.from, destination: l.to, flightNumber: l.flight }));
  return flights.map((f, i) => {
    const times = flightTimes(f);
    const wait = layover(f, flights[i + 1]);
    return {
      key: f.id,
      day:
        f.date && f.date !== flights[i - 1]?.date
          ? new Date(f.date + "T00:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })
          : "",
      leaves: fmtTime(f.departs),
      lands: fmtTime(f.arrives),
      from: cityOf(f.origin) || f.origin,
      to: cityOf(f.destination) || f.destination,
      note: [f.flightNumber, times && fmtLength(times.minutes)].filter(Boolean).join(", "),
      dayShift: times?.days || 0,
      seat: f.seat,
      wait: wait ? fmtLength(wait) : "",
    };
  });
};
