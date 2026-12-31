import React, { useEffect, useState } from "react";
import { Download, Share2 } from "lucide-react";
import { buildRouteMap, placeLabels, routeKey } from "./geo";
import { regionCode } from "./regions";

const W = 1080;
const H = 1350;
const DISPLAY = '"Unbounded Variable", sans-serif';
const FIGURES = '"Antonio Variable", "Arial Narrow", sans-serif';
const BODY = '"Funnel Sans Variable", system-ui, sans-serif';

function fitText(ctx, text, font, size, width) {
  let s = size;
  do {
    ctx.font = font(s);
    s -= 2;
  } while (ctx.measureText(text).width > width && s > 20);
}

// Draws the year as one tall picture, in the colors the app is using now.
async function draw({ year, soFar, legs, miles, points, tier }) {
  const css = getComputedStyle(document.documentElement);
  const c = (name) => css.getPropertyValue(`--${name}`).trim();
  await Promise.all([document.fonts.load(`500 40px ${DISPLAY}`, "Kōlea"), document.fonts.load(`600 40px ${FIGURES}`, "Kōlea"), document.fonts.load(`400 40px ${BODY}`, "Kōlea")]).catch(() => {});
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, c("bg"));
  sky.addColorStop(1, c("raised") === "#ffffff" ? c("selected") : c("raised"));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // The map is laid out at phone size, then enlarged so its labels are readable.
  const scale = W / 390;
  const top = 170 / scale;
  const mapH = 640 / scale;
  const map = buildRouteMap(legs, 390, mapH, { top: 34, bottom: 40, left: 44, right: 52 });
  // The land goes on its own layer so its bottom edge can fade out.
  const layer = document.createElement("canvas");
  layer.width = W;
  layer.height = H;
  const land = layer.getContext("2d");
  land.scale(scale, scale);
  land.translate(0, top);
  land.fillStyle = c("land");
  land.fill(new Path2D(map.land || ""));
  land.setTransform(1, 0, 0, 1, 0, 0);
  land.globalCompositeOperation = "destination-out";
  const fade = land.createLinearGradient(0, 560, 0, 790);
  fade.addColorStop(0, "rgba(0, 0, 0, 0)");
  fade.addColorStop(1, "#000");
  land.fillStyle = fade;
  land.fillRect(0, 560, W, H);
  ctx.drawImage(layer, 0, 0);
  ctx.save();
  ctx.scale(scale, scale);
  ctx.translate(0, top);
  const flown = new Map();
  legs.forEach((l) => flown.set(routeKey(l.from, l.to), (flown.get(routeKey(l.from, l.to)) || 0) + 1));
  ctx.strokeStyle = c("accent");
  ctx.lineCap = "round";
  map.routes.forEach((r) => {
    ctx.lineWidth = Math.min(3.4, 1.3 + (flown.get(r.key) || 1) * 0.18);
    ctx.stroke(new Path2D(r.d || ""));
  });
  ctx.fillStyle = c("ink");
  map.airports.forEach((a) => {
    ctx.beginPath();
    ctx.arc(a.x, a.y, 3.2, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.font = `600 11px ${BODY}`;
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  ctx.strokeStyle = c("bg");
  placeLabels(map.airports, 390).forEach((l) => {
    ctx.strokeText(l.code, l.x, l.y);
    ctx.fillText(l.code, l.x, l.y);
  });
  ctx.restore();

  ctx.fillStyle = c("ink");
  ctx.font = `500 64px ${DISPLAY}`;
  ctx.fillText(`My ${year} in the air`, 72, 136);

  ctx.font = `600 230px ${FIGURES}`;
  const big = legs.length.toLocaleString();
  ctx.fillText(big, 66, 1020);
  const after = 66 + ctx.measureText(big).width + 28;
  ctx.font = `500 44px ${DISPLAY}`;
  ctx.fillText(legs.length === 1 ? "flight" : "flights", after, 960);
  ctx.fillStyle = c("muted");
  ctx.font = `400 36px ${BODY}`;
  ctx.fillText(soFar ? "so far this year" : `in ${year}`, after, 1012);

  const airports = new Set(legs.flatMap((l) => [l.from, l.to]));
  const places = new Set([...airports].map(regionCode).filter(Boolean));
  const facts = [
    ["Miles", miles.toLocaleString()],
    ["Airports", String(airports.size)],
    ["States and countries", String(places.size)],
    ...(tier ? [["Status", tier.name]] : [["Points earned", points.toLocaleString()]]),
  ];
  ctx.strokeStyle = c("line");
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(72, 1082);
  ctx.lineTo(W - 72, 1082);
  ctx.stroke();
  const widths = [246, 170, 306, 214];
  let x = 72;
  facts.forEach(([label, value], i) => {
    ctx.fillStyle = c("muted");
    ctx.font = `400 30px ${BODY}`;
    ctx.fillText(label, x, 1140);
    ctx.fillStyle = i === 0 ? c("accent-text") : c("ink");
    fitText(ctx, value, (s) => `600 ${s}px ${FIGURES}`, 76, widths[i] - 16);
    ctx.fillText(value, x, 1226);
    x += widths[i];
  });
  ctx.fillStyle = c("muted");
  ctx.font = `400 28px ${BODY}`;
  ctx.fillText("Kōlea", 72, 1296);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No picture"))), "image/png"));
}

export default function YearPicture(props) {
  const [picture, setPicture] = useState(null); // { url, file }
  const [error, setError] = useState("");
  const { year } = props;
  const name = `my-${year}-flights.png`;
  useEffect(() => {
    let url;
    let gone = false;
    draw(props)
      .then((blob) => {
        if (gone) return;
        url = URL.createObjectURL(blob);
        setPicture({ url, file: new File([blob], name, { type: "image/png" }) });
      })
      .catch(() => setError("Couldn't make the picture. Please try again."));
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, []);
  const canShare = picture && navigator.canShare?.({ files: [picture.file] });
  const share = async () => {
    try {
      await navigator.share({ files: [picture.file] });
    } catch (e) {
      if (e.name !== "AbortError") setError("Sharing didn't open. Save the picture instead.");
    }
  };
  return (
    <div className="year-picture">
      {picture ? <img src={picture.url} alt={`My ${year} in the air: a map of ${props.legs.length} flights`} /> : !error && <p className="empty">Making your picture&hellip;</p>}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {picture && (
        <div className="btn-row">
          {canShare && (
            <button className="btn btn-primary" onClick={share}>
              <Share2 size={16} /> Share
            </button>
          )}
          <a className={`btn ${canShare ? "btn-ghost" : "btn-primary"}`} href={picture.url} download={name}>
            <Download size={16} /> Save picture
          </a>
        </div>
      )}
      <p className="hint">Shows your flights, miles and status. Your balance, dates and booking codes aren't on it.</p>
    </div>
  );
}
