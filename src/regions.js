import { AIRPORTS } from "./airports.js";

const ISLANDS = {
  ITO: "Hawaii Island", KOA: "Hawaii Island", OGG: "Maui", JHM: "Maui",
  HNL: "Oahu", LIH: "Kauai", MKK: "Molokai", LNY: "Lanai",
};

// "Las Vegas, NV" -> "NV"; "Washington, DC (Reagan)" -> "DC"; "Tokyo (Haneda), Japan" -> "Japan".
export function regionCode(airport) {
  const hit = AIRPORTS.find(([c]) => c === airport);
  return hit
    ? hit[1]
        .split(",")
        .pop()
        .replace(/\(.*\)/, "")
        .trim()
    : null;
}

// Which two outlines in regions.json to draw for a trip: states or countries, or the islands
// themselves when the whole trip is within Hawaii. Null for an airport the app doesn't know.
export function regionsFor(from, to) {
  if (ISLANDS[from] && ISLANDS[to]) return [ISLANDS[from], ISLANDS[to]];
  return [regionCode(from), regionCode(to)];
}
