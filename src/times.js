// Flight times. A flight stores only what the ticket shows: when it leaves and when it lands,
// each on the local clock of that airport ("08:29", "19:26"). Everything else is worked out here.
import { mapMiles } from "./atmosRules";

const ZONES = Object.fromEntries(
  Object.entries({
    "Pacific/Honolulu": "HNL OGG KOA ITO LIH MKK LNY JHM",
    "America/Anchorage": "ANC FAI JNU KTN SIT ADQ BET OTZ OME BRW CDV YAK PSG WRG",
    "America/Los_Angeles":
      "SEA PDX GEG BLI EUG RDM MFR SFO OAK SJC SAC SMF LAX SAN SNA BUR ONT FAT SBA LGB PSP LAS RNO",
    "America/Boise": "BOI",
    "America/Phoenix": "PHX TUS",
    "America/Denver": "SLC DEN ABQ",
    "America/Chicago": "MSP ORD MDW DFW DAL IAH AUS SAT MSY STL MCI MKE BNA MEM",
    "America/New_York":
      "DTW CLE CMH CVG PIT ATL MIA FLL MCO TPA JAX RSW CLT RDU BWI DCA IAD PHL JFK LGA EWR BOS PVD BDL",
    "America/Indiana/Indianapolis": "IND",
    "America/Vancouver": "YVR",
    "America/Edmonton": "YYC YEG",
    "America/Toronto": "YYZ YUL",
    "America/Cancun": "CUN",
    "America/Bahia_Banderas": "PVR",
    "America/Mazatlan": "SJD",
    "America/Mexico_City": "MEX GDL",
    "America/Costa_Rica": "LIR SJO",
    "America/Belize": "BZE",
    "Asia/Tokyo": "NRT HND CTS KIX",
    "Asia/Seoul": "ICN",
    "Asia/Taipei": "TPE",
    "Asia/Hong_Kong": "HKG",
    "Pacific/Tahiti": "PPT",
    "Europe/London": "LHR",
    "Europe/Paris": "CDG",
    "Asia/Dubai": "DXB",
    "Asia/Qatar": "DOH",
    "Australia/Sydney": "SYD",
    "Pacific/Auckland": "AKL",
    "Pacific/Guam": "GUM",
  }).flatMap(([zone, codes]) => codes.split(" ").map((c) => [c, zone]))
);

const MINUTE = 60000;
const formats = {};
// How far a zone's clock is ahead of UTC at that moment, in milliseconds.
function zoneOffset(zone, at) {
  formats[zone] ||= new Intl.DateTimeFormat("en-US", {
    timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric",
  });
  const p = Object.fromEntries(formats[zone].formatToParts(new Date(at)).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - at;
}
function moment(date, time, airport) {
  const zone = ZONES[airport];
  const wall = Date.parse(`${date}T${time}:00Z`);
  if (!zone || Number.isNaN(wall)) return null;
  const guess = wall - zoneOffset(zone, wall);
  return wall - zoneOffset(zone, guess); // second pass settles the hours around a clock change
}

// The day a flight lands isn't asked for: of the day before, the same day and the day after, it's
// the one that makes the flight closest to how long that distance takes. Null when the times or
// airports aren't known, or no day gives a sensible length.
export function flightTimes({ date, origin, destination, departs, arrives }) {
  if (!date || !departs || !arrives) return null;
  const leaves = moment(date, departs, origin);
  if (leaves === null) return null;
  const expected = 40 + mapMiles(origin, destination) / 8;
  const best = [0, 1, -1, 2]
    .map((days) => {
      const day = new Date(Date.parse(`${date}T00:00:00Z`) + days * 1440 * MINUTE).toISOString().slice(0, 10);
      const lands = moment(day, arrives, destination);
      return { leaves, lands, days, minutes: lands === null ? NaN : (lands - leaves) / MINUTE };
    })
    .filter((x) => x.minutes > 0)
    .sort((a, b) => Math.abs(a.minutes - expected) - Math.abs(b.minutes - expected))[0];
  return best && Math.abs(best.minutes - expected) <= Math.max(120, expected * 0.5) ? best : null;
}

export function fmtTime(time) {
  if (!/^\d{2}:\d{2}$/.test(time || "")) return "";
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")}\u00a0${h < 12 ? "am" : "pm"}`;
}
export function fmtLength(minutes) {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return [h && `${h}\u00a0hr`, m && `${m}\u00a0min`].filter(Boolean).join(" ") || "0\u00a0min";
}

// "11:49 am to 7:26 pm, 5 hr 37 min"
export function timesLine(flight) {
  const { departs, arrives } = flight;
  if (!departs && !arrives) return "";
  if (!arrives) return `Leaves ${fmtTime(departs)}`;
  if (!departs) return `Lands ${fmtTime(arrives)}`;
  const t = flightTimes(flight);
  const day = !t || t.days === 0 ? "" : t.days === 1 ? " the next day" : t.days === -1 ? " the day before" : ` ${t.days} days later`;
  return `${fmtTime(departs)} to ${fmtTime(arrives)}${day}${t ? `, ${fmtLength(t.minutes)}` : ""}`;
}

// Minutes on the ground between two flights when it's a connection: same airport, under a day.
export function layover(a, b) {
  if (!a || !b || a.destination !== b.origin) return null;
  const lands = flightTimes(a)?.lands;
  const leaves = b.departs && b.date ? moment(b.date, b.departs, b.origin) : null;
  if (!lands || !leaves) return null;
  const minutes = (leaves - lands) / MINUTE;
  return minutes > 0 && minutes < 1440 ? minutes : null;
}
