/* Color lab: conversions between color spaces, contrast, color-blindness simulation, the wardrobe
   colors, and the comparisons behind the outfit builder.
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
      name: "Perceptual wheel",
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

  // ---------- differences between two colors, for styling an outfit ----------
  // All differences are taken in OKLCH: lightness L (0 black to 1 white), chroma C (distance from
  // grey), and hue h (an angle). Every threshold below was fixed from these definitions before any
  // outfit was run through it.
  //
  // JND: one just-noticeable difference in OKLCH, as given in CSS Color Module Level 4,
  // section 14.2 ("For the OkLCh color space, one JND is an OkLCh difference of 0.02").
  const JND = 0.02;
  // One rule sizes a lightness or chroma difference: under a tenth of the full range is small, and
  // three tenths or more is large. Lightness has a range of 1. Chroma has the range of the wheel, CMAX.
  const SMALL = 0.1, LARGE = 0.3;
  const level = (d, range) => (d < SMALL * range ? "small" : d < LARGE * range ? "medium" : "large");
  // A color closer to grey than a tenth of the chroma range counts as near grey: its hue is too weak to compare.
  const NEAR_GREY = SMALL * CMAX;
  const deltaE = (a, b) => { const x = rgbToOklab(a), y = rgbToOklab(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
  const hueGap = (h1, h2) => { const d = mod(h1 - h2, 360); return d > 180 ? 360 - d : d; };
  // Hue gaps are named after the harmonies above. Their members sit 0, 30, 120, 150, and 180 degrees
  // from the selected color. The closest two of those angles are 30 degrees apart, so each name
  // covers its angle plus or minus half of that, 15 degrees. A gap from 45 to 105 has no harmony name.
  const HUE_TOL = 15;
  const HUE_BINS = [[HUE_TOL, "same"], [30 + HUE_TOL, "neighbour"], [120 - HUE_TOL, "apart"], [120 + HUE_TOL, "triad"], [150 + HUE_TOL, "split"], [180, "opposite"]];
  const hueRelation = (gap) => HUE_BINS.find(([top], i) => gap < top || i === HUE_BINS.length - 1)[1];
  function relate(a, b) {
    const [L1, C1, h1] = rgbToOklch(a), [L2, C2, h2] = rgbToOklch(b);
    const dL = Math.abs(L1 - L2), dC = Math.abs(C1 - C2);
    const dH = C1 < NEAR_GREY || C2 < NEAR_GREY ? null : hueGap(h1, h2);
    return { dL, dC, dH, dE: deltaE(a, b), lightness: level(dL, 1), chroma: level(dC, CMAX), hue: dH === null ? "grey" : hueRelation(dH) };
  }
  // A whole outfit: every pair, the widest hue gap among the pieces that have a hue, the lightness
  // range, and the chroma range.
  function outfitSummary(colors) {
    const lch = colors.map(rgbToOklch), pairs = [];
    let wide = null;
    for (let i = 0; i < colors.length; i++) for (let j = i + 1; j < colors.length; j++) {
      const r = relate(colors[i], colors[j]);
      pairs.push({ i, j, ...r });
      if (r.dH !== null && (!wide || r.dH > wide.dH)) wide = { i, j, dH: r.dH, hue: r.hue };
    }
    const order = (k) => lch.map((v, i) => [v[k], i]).sort((x, y) => x[0] - y[0]);
    const Ls = order(0), Cs = order(1), last = colors.length - 1;
    const hued = lch.map((v, i) => (v[1] >= NEAR_GREY ? i : -1)).filter((i) => i >= 0);
    return { pairs, wide, hued,
      light: { range: Ls[last][0] - Ls[0][0], level: level(Ls[last][0] - Ls[0][0], 1), darkest: Ls[0][1], lightest: Ls[last][1] },
      chroma: { range: Cs[last][0] - Cs[0][0], level: level(Cs[last][0] - Cs[0][0], CMAX), dullest: Cs[0][1], strongest: Cs[last][1],
        min: Cs[0][0], max: Cs[last][0] } };
  }
  // Colors for an empty slot, drawn from a pool of named colors ({ name, hex }). The anchor is the
  // piece with the most chroma, because its hue is the strongest in the outfit. Each kind of
  // suggestion fixes a hue relation to the anchor. Among the pool colors that satisfy it, the pick is
  // the one whose lightness differs most from the piece it sits closest to in lightness, because
  // lightness contrast is the property Schloss and Palmer (2011) found raises preference for a pair.
  function suggest(colors, pool) {
    if (!colors.length) return { anchor: -1, list: [] };   // no piece to compare with, so nothing to suggest
    const lch = colors.map(rgbToOklch);
    let anchor = -1;
    lch.forEach((v, i) => { if (v[1] >= NEAR_GREY && (anchor < 0 || v[1] > lch[anchor][1])) anchor = i; });
    const cands = pool.map((item) => {
      const c = fromHex(item.hex), [L, C, h] = rgbToOklch(c);
      return { item, c, C, minDL: Math.min(...lch.map((v) => Math.abs(v[0] - L))),
        gap: anchor < 0 || C < NEAR_GREY ? null : hueGap(h, lch[anchor][2]) };
    }).filter((x) => colors.every((c) => deltaE(c, x.c) >= JND));
    const best = (keep) => cands.filter(keep).sort((x, y) => y.minDL - x.minDL)[0];
    const out = [], add = (kind, x) => { if (x) out.push({ kind, item: x.item, minDL: x.minDL, gap: x.gap }); };
    add("grey", best((x) => x.C < NEAR_GREY));
    if (anchor >= 0) {
      add("same", best((x) => x.gap !== null && hueRelation(x.gap) === "same"));
      add("neighbour", best((x) => x.gap !== null && hueRelation(x.gap) === "neighbour"));
      add("opposite", best((x) => x.gap !== null && hueRelation(x.gap) === "opposite") || best((x) => x.gap !== null && hueRelation(x.gap) === "split"));
    }
    return { anchor, list: out };
  }

  // ---------- wardrobe ----------
  // Colors people wear, by the name a shop would use. Each value is the one Wikipedia lists for the
  // color name on the page given in `src` (fetched 2026-12-12). Fabric sold under the same name varies.
  const wp = (title) => "https://en.wikipedia.org/wiki/" + title;
  const WARDROBE = [
    { id: "neutral", name: "Neutrals", items: [
      ["Black", "#000000", "Shades_of_black"], ["Charcoal", "#36454F", "Charcoal_(color)"], ["Mid grey", "#808080", "Shades_of_gray"],
      ["Light grey", "#C0C0C0", "Shades_of_gray"], ["White", "#FFFFFF", "Shades_of_white"], ["Ivory", "#FFFFF0", "Shades_of_white"],
      ["Cream", "#FFFDD0", "Cream_(colour)"], ["Beige", "#F5F5DC", "Beige"], ["Khaki", "#C3B091", "Khaki"], ["Tan", "#D2B48C", "Tan_(color)"],
      ["Camel", "#C19A6B", "Camel_(color)"], ["Brown", "#964B00", "Shades_of_brown"], ["Dark brown", "#5C4033", "Shades_of_brown"],
      ["Taupe", "#483C32", "Taupe"], ["Navy", "#000080", "Navy_blue"]] },
    { id: "denim", name: "Denim washes", items: [] },
    { id: "earth", name: "Earth tones", items: [
      ["Olive", "#808000", "Olive_(color)"], ["Moss green", "#8A9A5B", "Shades_of_green"], ["Sage", "#BCB88A", "Sage_(color)"],
      ["Hunter green", "#355E3B", "Shades_of_green"], ["Forest green", "#228B22", "Forest_green"], ["Mustard", "#FFDB58", "Mustard_(color)"],
      ["Ochre", "#CC7722", "Shades_of_brown"], ["Rust", "#B7410E", "Rust_(color)"], ["Russet", "#80461B", "Shades_of_brown"],
      ["Chocolate", "#7B3F00", "Shades_of_brown"], ["Maroon", "#800000", "Maroon"], ["Burgundy", "#800020", "Burgundy_(color)"]] },
    { id: "bright", name: "Brights", items: [
      ["Red", "#FF0000", "Shades_of_red"], ["Crimson", "#DC143C", "Shades_of_red"], ["Coral", "#FF7F50", "Coral_(color)"],
      ["Orange", "#FF8000", "Shades_of_orange"], ["Gold", "#FFD700", "Shades_of_yellow"], ["Kelly green", "#4CBB17", "Shades_of_green"],
      ["Teal", "#008080", "Teal"], ["Royal blue", "#4169E1", "Shades_of_blue"], ["Purple", "#800080", "Shades_of_purple"]] },
    { id: "pastel", name: "Pastels", items: [
      ["Baby blue", "#89CFF0", "Baby_blue"], ["Sky blue", "#87CEEB", "Shades_of_blue"], ["Powder blue", "#B0E0E6", "Shades_of_blue"],
      ["Mint green", "#98FB98", "Shades_of_green"], ["Light yellow", "#FFFFE0", "Shades_of_yellow"], ["Peach", "#FFE5B4", "Shades_of_orange"],
      ["Salmon", "#FA8072", "Shades_of_red"], ["Pink", "#FFC0CB", "Shades_of_pink"], ["Baby pink", "#F4C2C2", "Shades_of_pink"],
      ["Lavender", "#E6E6FA", "Lavender_(color)"]] },
  ].map((g) => ({ ...g, items: g.items.map(([name, hex, page]) => ({ name, hex: hex.toLowerCase(), src: wp(page) })) }));
  // Denim has no published color values that this project could fetch, so the four washes are this
  // lab's own convention. Wikipedia's Denim page says the usual denim is dyed with indigo and shows
  // mostly dyed threads on its face, so each wash takes the hue of Wikipedia's value for indigo dye
  // (#091F92, Navy_blue page). The lightness steps and the chroma are chosen, not measured: four
  // even lightness steps, and a chroma of three just-noticeable differences so the blue stays muted.
  const INDIGO_DYE = "#091f92", DENIM_CHROMA = 3 * JND;
  WARDROBE[1].items = [["Raw denim", 0.3], ["Dark wash", 0.45], ["Mid wash", 0.6], ["Light wash", 0.75]].map(([name, L]) =>
    ({ name, hex: toHex(oklchToRgb([L, DENIM_CHROMA, rgbToOklch(fromHex(INDIGO_DYE))[2]])), src: null }));
  const WARDROBE_ALL = WARDROBE.flatMap((g) => g.items);
  // The wardrobe color nearest to c, by distance in OKLab.
  function nearestNamed(c) {
    let hit = null;
    for (const item of WARDROBE_ALL) { const dE = deltaE(c, fromHex(item.hex)); if (!hit || dE < hit.dE) hit = { item, dE }; }
    return hit;
  }

  const api = { fromHex, toHex, toLinear, toGamma, rgbToHsl, hslToRgb, rgbToOklab, rgbToOklch, oklchToLinear, oklchToRgb,
    inGamut, maxChroma, rybToHue, hueToRyb, luminance, contrast, simulate, CVD, WHEELS, HARMONIES, CMAX, mod,
    JND, SMALL, LARGE, NEAR_GREY, HUE_TOL, level, deltaE, hueGap, hueRelation, relate, outfitSummary, suggest,
    WARDROBE, WARDROBE_ALL, INDIGO_DYE, DENIM_CHROMA, nearestNamed };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Color = api;
})(typeof window !== "undefined" ? window : globalThis);
