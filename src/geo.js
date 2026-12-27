import { geoNaturalEarth1, geoPath, geoDistance } from "d3-geo";
import LAND from "./land.json";

// [longitude, latitude] for every airport the app knows about. Used for the route maps and
// for working out the farthest point of a trip. An airport missing here is simply left off
// the map; nothing else depends on it.
export const COORDS = {
  ANC: [-150.0, 61.17], FAI: [-147.86, 64.82], JNU: [-134.58, 58.35], KTN: [-131.71, 55.36], SIT: [-135.36, 57.05],
  ADQ: [-152.49, 57.75], BET: [-161.84, 60.78], OTZ: [-162.6, 66.88], OME: [-165.45, 64.51], BRW: [-156.77, 71.29],
  CDV: [-145.48, 60.49], YAK: [-139.66, 59.5], PSG: [-132.95, 56.8], WRG: [-132.37, 56.48], SEA: [-122.31, 47.45],
  PDX: [-122.6, 45.59], GEG: [-117.53, 47.62], BLI: [-122.54, 48.79], EUG: [-123.21, 44.12], RDM: [-121.15, 44.25],
  MFR: [-122.87, 42.37], BOI: [-116.22, 43.56], SFO: [-122.38, 37.62], OAK: [-122.22, 37.72], SJC: [-121.93, 37.36],
  SAC: [-121.59, 38.7], SMF: [-121.59, 38.7], LAX: [-118.41, 33.94], SAN: [-117.19, 32.73], SNA: [-117.87, 33.68],
  BUR: [-118.36, 34.2], ONT: [-117.6, 34.06], FAT: [-119.72, 36.78], SBA: [-119.84, 34.43], LGB: [-118.15, 33.82],
  PSP: [-116.51, 33.83], LAS: [-115.15, 36.08], RNO: [-119.77, 39.5], PHX: [-112.01, 33.43], TUS: [-110.94, 32.12],
  SLC: [-111.98, 40.79], DEN: [-104.67, 39.86], ABQ: [-106.61, 35.04], MSP: [-93.22, 44.88], ORD: [-87.9, 41.98],
  MDW: [-87.75, 41.79], DFW: [-97.04, 32.9], DAL: [-96.85, 32.85], IAH: [-95.34, 29.98], AUS: [-97.67, 30.19],
  SAT: [-98.47, 29.53], MSY: [-90.26, 29.99], STL: [-90.37, 38.75], MCI: [-94.71, 39.3], MKE: [-87.9, 42.95],
  DTW: [-83.35, 42.21], CLE: [-81.85, 41.41], CMH: [-82.89, 40.0], CVG: [-84.66, 39.05], PIT: [-80.23, 40.49],
  ATL: [-84.43, 33.64], MIA: [-80.29, 25.79], FLL: [-80.15, 26.07], MCO: [-81.31, 28.43], TPA: [-82.53, 27.98],
  JAX: [-81.69, 30.49], RSW: [-81.76, 26.54], CLT: [-80.94, 35.21], RDU: [-78.79, 35.88], BNA: [-86.68, 36.12],
  MEM: [-89.98, 35.04], IND: [-86.29, 39.72], BWI: [-76.67, 39.18], DCA: [-77.04, 38.85], IAD: [-77.46, 38.94],
  PHL: [-75.24, 39.87], JFK: [-73.78, 40.64], LGA: [-73.87, 40.78], EWR: [-74.17, 40.69], BOS: [-71.01, 42.36],
  PVD: [-71.43, 41.73], BDL: [-72.68, 41.94], HNL: [-157.92, 21.32], OGG: [-156.43, 20.9], KOA: [-156.05, 19.74],
  ITO: [-155.05, 19.72], LIH: [-159.34, 21.98], MKK: [-157.1, 21.15], LNY: [-156.95, 20.79], JHM: [-156.67, 20.96],
  YVR: [-123.18, 49.19], YYC: [-114.02, 51.12], YEG: [-113.58, 53.31], YYZ: [-79.63, 43.68], YUL: [-73.74, 45.47],
  CUN: [-86.87, 21.04], PVR: [-105.25, 20.68], SJD: [-109.72, 23.15], MEX: [-99.07, 19.44], GDL: [-103.31, 20.52],
  LIR: [-85.54, 10.59], SJO: [-84.21, 9.99], BZE: [-88.31, 17.54], NRT: [140.39, 35.77], HND: [139.78, 35.55],
  CTS: [141.69, 42.78], KIX: [135.24, 34.43], ICN: [126.45, 37.46], TPE: [121.23, 25.08], HKG: [113.92, 22.31],
  PPT: [-149.61, -17.55], LHR: [-0.45, 51.47], CDG: [2.55, 49.01], DXB: [55.36, 25.25], DOH: [51.61, 25.27],
  SYD: [151.18, -33.95], AKL: [174.79, -37.01], GUM: [144.8, 13.48],
};

export function airportDistance(a, b) {
  return COORDS[a] && COORDS[b] ? geoDistance(COORDS[a], COORDS[b]) : 0;
}

// Longitude in the middle of the widest gap-free span of these airports, so a Hawaii-Japan
// trip is drawn across the Pacific instead of the long way around the globe.
function centerLongitude(codes) {
  const lons = codes.map((c) => (COORDS[c][0] + 360) % 360).sort((a, b) => a - b);
  let gapStart = lons.length - 1;
  let gap = lons[0] + 360 - lons[lons.length - 1];
  for (let i = 0; i < lons.length - 1; i++) {
    if (lons[i + 1] - lons[i] > gap) {
      gap = lons[i + 1] - lons[i];
      gapStart = i;
    }
  }
  const start = lons[(gapStart + 1) % lons.length];
  return start + (360 - gap) / 2;
}

// Projects a set of flights onto a width x height box. `legs` is [{ from, to }].
// `pad` keeps the airports clear of the header and anything overlapping the map's edges.
export function buildRouteMap(legs, width, height, pad) {
  const known = legs.filter((l) => COORDS[l.from] && COORDS[l.to] && l.from !== l.to);
  const codes = Array.from(new Set(known.flatMap((l) => [l.from, l.to])));
  const fit = codes.length ? codes : ["HNL", "SEA", "SAN", "HND"];
  const projection = geoNaturalEarth1().rotate([-centerLongitude(fit), 0]);
  const box = [
    [pad.left, pad.top],
    [width - pad.right, height - pad.bottom],
  ];
  projection.fitExtent(box, { type: "MultiPoint", coordinates: fit.map((c) => COORDS[c]) });
  // Don't zoom in past the point where the coastline data stops looking like islands.
  const MAX_SCALE = width * 7;
  if (!Number.isFinite(projection.scale()) || projection.scale() > MAX_SCALE) {
    projection.scale(MAX_SCALE).translate([0, 0]);
    const pts = fit.map((c) => projection(COORDS[c]));
    const mid = (i) => (Math.min(...pts.map((p) => p[i])) + Math.max(...pts.map((p) => p[i]))) / 2;
    projection.translate([(box[0][0] + box[1][0]) / 2 - mid(0), (box[0][1] + box[1][1]) / 2 - mid(1)]);
  }
  projection.clipExtent([
    [-20, -20],
    [width + 20, height + 20],
  ]);
  const path = geoPath(projection).digits(1);
  const seen = new Map();
  known.forEach((l) => {
    const key = [l.from, l.to].sort().join("-");
    seen.set(key, { key, d: path({ type: "LineString", coordinates: [COORDS[l.from], COORDS[l.to]] }) });
  });
  return {
    land: path(LAND),
    routes: Array.from(seen.values()),
    airports: codes.map((code) => {
      const [x, y] = projection(COORDS[code]);
      return { code, x, y };
    }),
  };
}

export const routeKey = (a, b) => [a, b].sort().join("-");

// Picks which airport codes can be labelled without running into each other, trying a few
// positions around each dot. Airports listed first win.
export function placeLabels(airports, width) {
  const W = 30;
  const H = 14;
  const boxes = airports.map((a) => ({ x0: a.x - 5, x1: a.x + 5, y0: a.y - 5, y1: a.y + 5, code: a.code }));
  const placed = [];
  const spots = [
    [9, -7],
    [-9 - W, -7],
    [-W / 2, 9],
    [-W / 2, -9 - H],
    [8, 6],
    [-8 - W, 6],
  ];
  airports.forEach((a) => {
    for (const [dx, dy] of spots) {
      const b = { x0: a.x + dx, x1: a.x + dx + W, y0: a.y + dy, y1: a.y + dy + H, code: a.code };
      if (b.x0 < 4 || b.x1 > width - 4 || b.y0 < 2) continue;
      const hit = [...boxes, ...placed].some(
        (o) => o.code !== a.code && b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0
      );
      if (!hit) {
        placed.push({ ...b, x: b.x0, y: b.y0 + H - 3 });
        return;
      }
    }
  });
  return placed;
}
