// The color schemes in the menu. The colors themselves are in atmos.css; `swatch` is what the picker
// shows, and `bar` is the phone's status bar in dark and light mode.
export const PALETTES = [
  { id: "midnight", name: "Midnight", note: "Navy and orange", swatch: ["#0a1830", "#ff8a4c", "#7391b5"], bar: ["#08142a", "#bcd6ee"] },
  { id: "hawaiian", name: "Hawaiian", note: "Purple and pink", swatch: ["#2a1758", "#ff66b5", "#a58cd0"], bar: ["#120927", "#d5bfe9"] },
  { id: "alaska", name: "Alaska", note: "Deep blue and green", swatch: ["#013355", "#b3d57d", "#48a9c5"], bar: ["#011628", "#a9d6e6"] },
  { id: "southwest", name: "Southwest", note: "Bold blue and yellow", swatch: ["#304cb2", "#ffbf27", "#d5152e"], bar: ["#0a1136", "#b3c6f2"] },
  { id: "united", name: "United", note: "Blue and purple", swatch: ["#0a2259", "#69b3e7", "#6244bb"], bar: ["#040c22", "#adc9f0"] },
  { id: "delta", name: "Delta", note: "Navy and red", swatch: ["#003366", "#e3132c", "#7d97bd"], bar: ["#06142a", "#bacde4"] },
];
export const paletteById = (id) => PALETTES.find((p) => p.id === id) || PALETTES[0];

// Remembered on this device too, so the right colors are there before your data loads.
const KEY = "atmos-palette";
export const cachedPalette = () => {
  try {
    return paletteById(localStorage.getItem(KEY)).id;
  } catch {
    return PALETTES[0].id;
  }
};
export const cachePalette = (id) => {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    // private browsing: it still loads from the account
  }
};
