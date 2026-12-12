/* Color lab: conversions between color spaces, contrast, and color-blindness simulation.
   No drawing here, so the same file runs in the browser and under Node (scripts/test_color.js).

   A color is [r, g, b] in sRGB, each from 0 to 1. */
(function (root) {
  "use strict";
  const clamp01 = (x) => Math.min(1, Math.max(0, x));
  const mod = (a, n) => ((a % n) + n) % n;

  // ---------- hex ----------
  function fromHex(s) {
    let h = String(s).trim().replace(/^#/, "");
    if (/^[0-9a-f]{3}$/i.test(h)) h = h.replace(/./g, "$&$&");
    if (!/^[0-9a-f]{6}$/i.test(h)) return null;
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  }
  const toHex = (c) => "#" + c.map((v) => Math.round(clamp01(v) * 255).toString(16).padStart(2, "0")).join("");

  // ---------- sRGB transfer function (IEC 61966-2-1) ----------
  const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  const toGamma = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

  // ---------- HSL (hue in degrees, saturation and lightness from 0 to 1) ----------
  function rgbToHsl([r, g, b]) {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    if (d === 0) return [0, 0, l];
    const s = d / (1 - Math.abs(2 * l - 1));
    const h = mx === r ? mod((g - b) / d, 6) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, s, l];
  }
  function hslToRgb([h, s, l]) {
    const c = (1 - Math.abs(2 * l - 1)) * s, hp = mod(h, 360) / 60, x = c * (1 - Math.abs((hp % 2) - 1)), m = l - c / 2;
    const [r, g, b] = hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
    return [r + m, g + m, b + m];
  }

  // ---------- OKLab and OKLCH (Ottosson 2020) ----------
  function rgbToOklab(c) {
    const [r, g, b] = c.map(toLinear);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
  }
  // Returns linear RGB, which may fall outside 0 to 1 when the color is not displayable.
  function oklabToLinear([L, a, b]) {
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
  }
  function rgbToOklch(c) {
    const [L, a, b] = rgbToOklab(c), C = Math.hypot(a, b);
    return [L, C, C < 1e-7 ? 0 : mod(Math.atan2(b, a) * 180 / Math.PI, 360)];
  }
  const oklchToLinear = ([L, C, h]) => oklabToLinear([L, C * Math.cos(h * Math.PI / 180), C * Math.sin(h * Math.PI / 180)]);
  const inGamut = (lin, eps = 1e-5) => lin.every((v) => v >= -eps && v <= 1 + eps);
  // The largest chroma a standard screen can show at this lightness and hue.
  function maxChroma(L, h) {
    let lo = 0, hi = 0.5;
    for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (inGamut(oklchToLinear([L, mid, h]))) lo = mid; else hi = mid; }
    return lo;
  }
  // OKLCH to sRGB. A color outside the screen's range keeps its lightness and hue and loses chroma
  // until it fits. `fitted` says whether that happened.
  function oklchToRgb([L, C, h]) {
    let lin = oklchToLinear([L, C, h]), fitted = false;
    if (!inGamut(lin)) { C = maxChroma(L, h); lin = oklchToLinear([L, C, h]); fitted = true; }
    const rgb = lin.map((v) => clamp01(toGamma(clamp01(v))));
    rgb.fitted = fitted; rgb.chroma = C;
    return rgb;
  }

  // ---------- painter's wheel ----------
  // The red-yellow-blue wheel describes pigment mixing and has no exact formula. This is a common
  // approximation: red, orange, yellow, green, blue, and violet sit at equal sixths of the wheel,
  // each sixth maps to the screen hue of that color, and hues in between are interpolated.
  const RYB = [[0, 0], [60, 30], [120, 60], [180, 120], [240, 240], [300, 270], [360, 360]];
  function interp(x, i, j) {
    x = mod(x, 360);
    for (let k = 1; k < RYB.length; k++) {
      if (x <= RYB[k][i]) {
        const a = RYB[k - 1], b = RYB[k];
        return a[j] + (b[j] - a[j]) * (x - a[i]) / (b[i] - a[i]);
      }
    }
    return 0;
  }
  const rybToHue = (a) => interp(a, 0, 1);
  const hueToRyb = (h) => interp(h, 1, 0);

  // ---------- contrast (WCAG 2.2) ----------
  const luminance = (c) => { const [r, g, b] = c.map(toLinear); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  function contrast(a, b) {
    const la = luminance(a), lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  // ---------- color-blindness simulation (Machado, Oliveira and Fernandes 2009, severity 1.0) ----------
  // Matrices act on linear RGB. Each row sums to 1, so greys stay grey.
  const CVD = {
    protan: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
    deutan: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.011820, 0.042940, 0.968881],
    tritan: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.303900],
  };
  function simulate(c, kind) {
    const m = CVD[kind];
    if (!m) return c.slice(0, 3);
    const [r, g, b] = c.map(toLinear);
    return [m[0] * r + m[1] * g + m[2] * b, m[3] * r + m[4] * g + m[5] * b, m[6] * r + m[7] * g + m[8] * b]
      .map((v) => toGamma(clamp01(v)));
  }

  // ---------- the three wheels ----------
  // A wheel places a color by angle (0 to 360), radius (0 to 1), and a lightness slider (0 to 1).
  const CMAX = 0.34;   // OKLCH chroma at the rim; the most chromatic screen colors reach about 0.32
  const WHEELS = {
    ryb: {
      name: "Painter's wheel",
      toRgb: (a, r, l) => hslToRgb([rybToHue(a), r, l]),
      fromRgb: (c) => { const [h, s, l] = rgbToHsl(c); return [hueToRyb(h), s, l]; },
    },
    hsl: {
      name: "Screen wheel",
      toRgb: (a, r, l) => hslToRgb([a, r, l]),
      fromRgb: (c) => rgbToHsl(c),
    },
    ok: {
      name: "OKLCH",
      toRgb: (a, r, l) => oklchToRgb([l, r * CMAX, a]),
      fromRgb: (c) => { const [L, C, h] = rgbToOklch(c); return [h, Math.min(1, C / CMAX), L]; },
    },
  };

  const HARMONIES = [
    { id: "complement", name: "Complement", offsets: [0, 180], note: "The color opposite on the wheel." },
    { id: "analogous", name: "Analogous", offsets: [-30, 0, 30], note: "The neighbours 30 degrees to each side." },
    { id: "triad", name: "Triad", offsets: [0, 120, 240], note: "Three colors a third of the wheel apart." },
    { id: "split", name: "Split complement", offsets: [0, 150, 210], note: "The two neighbours of the complement." },
  ];

  const api = { fromHex, toHex, toLinear, toGamma, rgbToHsl, hslToRgb, rgbToOklab, rgbToOklch, oklchToLinear, oklchToRgb,
    inGamut, maxChroma, rybToHue, hueToRyb, luminance, contrast, simulate, CVD, WHEELS, HARMONIES, CMAX, mod };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Color = api;
})(typeof window !== "undefined" ? window : globalThis);
