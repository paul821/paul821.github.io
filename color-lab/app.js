/* Color lab: the wheel, the swatches, and the readouts. The conversions are in color.js. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const K = Color, W = K.WHEELS;
  const FIXED = [["White", "#ffffff"], ["Paper", "#f4f3ef"], ["Ink", "#14120e"], ["Black", "#000000"]];
  const STORE = "color-lab-palette";

  // The selected color is a point on the active wheel: angle, radius, and lightness.
  const st = { wheel: "ok", a: 0, r: 0, l: 0.5, vision: "none", fg: "sel", bg: "#f4f3ef", hot: null, palette: [],
    mode: "outfit", outfit: ["#000080", "#ffffff", "#c3b091", null], slot: 3 };
  const GARMENTS = ["Jacket", "Shirt", "Trousers", "Shoes"];
  // The stored palette may be missing, unreadable, or malformed. Keep only strings that parse as a color.
  try {
    const kept = JSON.parse(localStorage.getItem(STORE));
    if (Array.isArray(kept)) st.palette = [...new Set(kept.filter((h) => typeof h === "string" && K.fromHex(h)).map((h) => K.toHex(K.fromHex(h))))];
  } catch (e) { /* no storage */ }

  const rgbNow = () => W[st.wheel].toRgb(st.a, st.r, st.l);
  const seen = (c) => K.simulate(c, st.vision);            // the color as drawn under the chosen vision
  const css = (c) => K.toHex(seen(c));
  const onDark = (c) => K.contrast(seen(c), [1, 1, 1]) >= K.contrast(seen(c), K.fromHex("#14120e"));

  function setFromRgb(c) {
    const [a, r, l] = W[st.wheel].fromRgb(c);
    if (r > 1e-4) st.a = a;            // a grey has no hue, so keep the last one
    st.r = r; st.l = l;
  }

  // ---------- address bar ----------
  function readHash() {
    const q = new URLSearchParams(location.hash.slice(1));
    if (W[q.get("w")]) st.wheel = q.get("w");
    if (q.get("v") === "none" || K.CVD[q.get("v")]) st.vision = q.get("v");
    setFromRgb(K.fromHex(q.get("c") || "") || K.fromHex("#1a33e0"));
    if (q.get("m") === "outfit" || q.get("m") === "screen") st.mode = q.get("m");
    if (q.has("o")) {
      const parts = q.get("o").split(".");
      st.outfit = GARMENTS.map((g, i) => { const c = K.fromHex(parts[i] || ""); return c ? K.toHex(c) : null; });
    }
    if (q.has("s")) st.slot = /^[0-3]$/.test(q.get("s")) ? +q.get("s") : null;
  }
  function writeHash() {
    history.replaceState(null, "", `#c=${K.toHex(rgbNow()).slice(1)}&w=${st.wheel}&v=${st.vision}&m=${st.mode}`
      + `&o=${st.outfit.map((x) => (x ? x.slice(1) : "")).join(".")}&s=${st.slot === null ? "" : st.slot}`);
  }

  // ---------- wheel ----------
  const canvas = $("canvas"), ctx = canvas.getContext("2d"), N = canvas.width, RAD = N / 2 - 14;
  let disc = null, discKey = "";
  function paintDisc() {
    const key = [st.wheel, st.vision, st.l.toFixed(3)].join("|");
    if (key === discKey) return;
    discKey = key;
    const img = ctx.createImageData(N, N), d = img.data, ok = st.wheel === "ok", w = W[st.wheel];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = x + 0.5 - N / 2, dy = y + 0.5 - N / 2, r = Math.hypot(dx, dy) / RAD;
      if (r > 1) continue;
      const a = K.mod(Math.atan2(dx, -dy) * 180 / Math.PI, 360);
      let c;
      if (ok) {
        const lin = K.oklchToLinear([st.l, r * K.CMAX, a]);
        if (!K.inGamut(lin, 1e-4)) continue;
        c = lin.map((v) => K.toGamma(Math.min(1, Math.max(0, v))));
      } else c = w.toRgb(a, r, st.l);
      if (st.vision !== "none") c = K.simulate(c, st.vision);
      const i = 4 * (y * N + x);
      d[i] = Math.round(c[0] * 255); d[i + 1] = Math.round(c[1] * 255); d[i + 2] = Math.round(c[2] * 255);
      d[i + 3] = r > 0.992 ? Math.round(255 * (1 - r) / 0.008) : 255;
    }
    disc = img;
  }
  const xy = (a, r) => [N / 2 + RAD * r * Math.sin(a * Math.PI / 180), N / 2 - RAD * r * Math.cos(a * Math.PI / 180)];

  function drawWheel() {
    paintDisc();
    ctx.clearRect(0, 0, N, N);
    ctx.putImageData(disc, 0, 0);
    ctx.beginPath(); ctx.arc(N / 2, N / 2, RAD + 1, 0, 2 * Math.PI); ctx.lineWidth = 1; ctx.strokeStyle = "rgba(20,18,14,0.25)"; ctx.stroke();
    const offsets = new Set();
    K.HARMONIES.forEach((h) => h.offsets.forEach((o) => o && offsets.add(K.mod(o, 360))));
    const hot = st.hot ? K.HARMONIES.find((h) => h.id === st.hot).offsets.map((o) => K.mod(o, 360)) : [];
    for (const o of hot) {
      const [x, y] = xy(st.a + o, memberRadius(o));
      ctx.beginPath(); ctx.moveTo(N / 2, N / 2); ctx.lineTo(x, y); ctx.lineWidth = 1.5; ctx.strokeStyle = "rgba(20,18,14,0.7)"; ctx.stroke();
    }
    for (const o of offsets) {
      const [x, y] = xy(st.a + o, memberRadius(o)), on = hot.includes(o);
      ctx.beginPath(); ctx.arc(x, y, on ? 8 : 5.5, 0, 2 * Math.PI);
      ctx.fillStyle = "#fff"; ctx.fill(); ctx.lineWidth = on ? 2.5 : 1.5; ctx.strokeStyle = "#14120e"; ctx.stroke();
    }
    const [x, y] = xy(st.a, st.r);
    ctx.beginPath(); ctx.arc(x, y, 12, 0, 2 * Math.PI); ctx.fillStyle = css(rgbNow()); ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = "#fff"; ctx.stroke();
    ctx.lineWidth = 1.5; ctx.strokeStyle = "#14120e"; ctx.beginPath(); ctx.arc(x, y, 14, 0, 2 * Math.PI); ctx.stroke();
  }
  // Where a harmony member sits. On the OKLCH wheel a member can lose chroma to fit the screen.
  function memberRadius(off) {
    if (st.wheel !== "ok") return st.r;
    return W.ok.toRgb(st.a + off, st.r, st.l).chroma / K.CMAX;
  }

  function pick(ev) {
    const b = canvas.getBoundingClientRect(), s = N / b.width;
    const dx = (ev.clientX - b.left) * s - N / 2, dy = (ev.clientY - b.top) * s - N / 2;
    st.a = K.mod(Math.atan2(dx, -dy) * 180 / Math.PI, 360);
    st.r = Math.min(1, Math.hypot(dx, dy) / RAD);
    snap(); render();
  }
  // On the OKLCH wheel the point cannot leave the part a screen can show.
  function snap() { if (st.wheel === "ok") st.r = Math.min(st.r, K.maxChroma(st.l, st.a) / K.CMAX); }
  let dragging = false;
  canvas.addEventListener("pointerdown", (ev) => { dragging = true; canvas.setPointerCapture(ev.pointerId); pick(ev); });
  canvas.addEventListener("pointermove", (ev) => { if (dragging) pick(ev); });
  canvas.addEventListener("pointerup", () => { dragging = false; });
  canvas.addEventListener("keydown", (ev) => {
    const step = ev.shiftKey ? 10 : 1;
    if (ev.key === "ArrowLeft") st.a = K.mod(st.a - step, 360);
    else if (ev.key === "ArrowRight") st.a = K.mod(st.a + step, 360);
    else if (ev.key === "ArrowUp") st.r = Math.min(1, st.r + 0.01 * step);
    else if (ev.key === "ArrowDown") st.r = Math.max(0, st.r - 0.01 * step);
    else return;
    ev.preventDefault(); snap(); render();
  });

  // ---------- swatches ----------
  function swatch(c, label, extra) {
    const hex = K.toHex(c);
    return `<div class="sw"><button type="button" class="fill" data-copy="${hex}" title="Copy ${hex}"
      style="background:${css(c)};color:${onDark(c) ? "#fff" : "#14120e"}">${label ? `<small>${label}</small>` : ""}${hex}${c.fitted ? " †" : ""}</button>${extra || `<button type="button" class="mini" data-add="${hex}" title="Add ${hex} to the palette" aria-label="Add ${hex} to the palette">+</button>`}</div>`;
  }
  const num = (x, d) => (+x).toFixed(d).replace(/\.?0+$/, "") || "0";

  function render() {
    const w = W[st.wheel], c = rgbNow(), hex = K.toHex(c);
    drawWheel();

    document.querySelectorAll("#wheel button").forEach((b) => b.classList.toggle("on", b.dataset.v === st.wheel));
    $("vision").value = st.vision;
    $("l").value = st.l; $("o-l").textContent = Math.round(st.l * 100) + "%";
    $("chip").style.background = css(c);
    if (document.activeElement !== $("hex")) $("hex").value = hex;
    $("wheel-note").textContent = {
      ryb: "The painter's wheel spaces red, yellow, and blue evenly, so green sits opposite red. The angle sets the hue and the distance from the center sets the saturation.",
      hsl: "The screen wheel spaces red, green, and blue evenly, so cyan sits opposite red. The angle sets the hue and the distance from the center sets the saturation.",
      ok: "The perceptual wheel uses OKLCH, a way to describe a color that was designed to predict how light, how vivid, and what hue the color looks. Every color on the disc has about the same perceived lightness. The angle sets the hue and the distance from the center sets the vividness. The blank area holds colors that a standard screen cannot show.",
    }[st.wheel];

    const [h, s, l] = K.rgbToHsl(c), [L, C, H] = K.rgbToOklch(c);
    const vals = [["RGB", `rgb(${c.map((v) => Math.round(v * 255)).join(" ")})`],
      ["HSL", `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`],
      ["OKLCH", `oklch(${num(L, 3)} ${num(C, 3)} ${num(H, 1)})`]];
    $("values").innerHTML = vals.map(([k, v]) => `<dt>${k}</dt><dd><button type="button" data-copy="${v}" title="Copy">${v}</button></dd>`).join("");

    let fitted = false;
    $("harmonies").innerHTML = K.HARMONIES.map((hm) => {
      const cells = hm.offsets.map((o) => { const m = w.toRgb(st.a + o, st.r, st.l); if (m.fitted) fitted = true; return swatch(m, o === 0 ? "selected" : ""); });
      const t = HARM_TEXT[hm.id];
      return `<div class="harm" data-h="${hm.id}"><div class="harm-head"><b>${hm.name}</b><span>${hm.note}</span></div><div class="swatches">${cells.join("")}</div>`
        + `<p><i>What it looks like.</i> ${t.look}</p><p><i>When to use it.</i> ${t.use}</p><p><i>What supports it.</i> ${t.basis}</p></div>`;
    }).join("");
    $("harm-note").textContent = (st.wheel === "ok"
      ? "Every color in a row has the same perceived lightness and, where the screen allows, the same vividness."
      : "Every color in a row has the same saturation and the same lightness value. Their perceived lightness differs: a yellow looks lighter than a blue at the same value.")
      + (fitted ? " A color marked † was too vivid for a standard screen, so the lab shows the most vivid version that fits." : "");

    $("complements").innerHTML = ["ryb", "hsl", "ok"].map((k) => {
      const [a, r, li] = W[k].fromRgb(c);
      return swatch(W[k].toRgb(a + 180, r, li), W[k].name);
    }).join("");

    // contrast
    const opts = [["sel", `Selected color ${hex}`]].concat(FIXED.map(([n, x]) => [x, `${n} ${x}`]), st.palette.map((x, i) => [x, `Palette ${i + 1} ${x}`]));
    for (const id of ["fg", "bg"]) {
      if (!opts.some(([v]) => v === st[id])) st[id] = id === "fg" ? "sel" : "#f4f3ef";
      $(id).innerHTML = opts.map(([v, t]) => `<option value="${v}"${v === st[id] ? " selected" : ""}>${t}</option>`).join("");
    }
    const col = (v) => (v === "sel" ? c : K.fromHex(v)), fg = col(st.fg), bg = col(st.bg), ratio = K.contrast(fg, bg);
    $("sample").style.color = css(fg); $("sample").style.background = css(bg);
    const line = (need, what, rule) => `<li><span class="${ratio >= need ? "yes" : "no"}">${ratio >= need ? "Passes" : "Fails"}</span><span>${what}, which needs ${need} to 1 (${rule})</span></li>`;
    const words = ratio >= 7 ? "This pair meets the standard for text of any size, at the usual level and at the stricter one."
      : ratio >= 4.5 ? "This pair meets the usual level of the standard for text of any size. At the stricter level it passes for large text only."
      : ratio >= 3 ? "This pair meets the usual level of the standard for large text only. Body text needs a wider gap in brightness."
      : "This pair fails the standard for text of any size. The two colors are too close in brightness.";
    $("verdict").innerHTML = `<p class="words">${words}</p><p class="ratio">Contrast ratio: <b>${ratio.toFixed(2)} to 1</b></p><ul>`
      + line(3, "Large text, at least 18 point (24 pixels) or 14 point bold (about 19 pixels)", "criterion 1.4.3, level AA")
      + line(3, "Icons, the parts of a chart a reader needs, and the outlines of buttons and form fields", "criterion 1.4.11, level AA")
      + line(4.5, "Body text", "criterion 1.4.3, level AA")
      + line(4.5, "Large text at the stricter level", "criterion 1.4.6, level AAA")
      + line(7, "Body text at the stricter level", "criterion 1.4.6, level AAA") + "</ul>"
      + `<p class="note">The standard has three levels, A, AA, and AAA, from lowest to highest. The standard states text sizes in points. The pixel sizes are this lab's conversion at 96 pixels to the inch, the nominal resolution of a CSS pixel.</p>`
      + (st.vision !== "none" ? `<p class="note">The lab computes the ratio from the true colors. The sample shows them as seen with the chosen vision.</p>` : "");

    // palette
    $("palette").innerHTML = st.palette.length
      ? st.palette.map((x, i) => swatch(K.fromHex(x), `${i + 1}`, `<button type="button" class="mini" data-del="${i}" title="Remove" aria-label="Remove ${x}">×</button>`)).join("")
      : `<p class="empty">No colors saved yet. The palette is kept in this browser.</p>`;
    $("css").textContent = cssText();
    $("css").hidden = !st.palette.length;

    document.querySelectorAll("#mode button").forEach((b) => { const on = b.dataset.v === st.mode; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
    document.querySelectorAll("[data-part]").forEach((el) => (el.hidden = el.dataset.part !== st.mode));
    const nn = K.nearestNamed(c);
    $("near").textContent = nn.dE === 0 ? `This is the wardrobe value for ${nn.item.name.toLowerCase()}.`
      : nn.dE < K.JND ? `The closest wardrobe color is ${nn.item.name.toLowerCase()}. The two differ by less than one just-noticeable step.`
      : `The closest wardrobe color is ${nn.item.name.toLowerCase()}, at a distance of ${nn.dE.toFixed(2)}, on a scale where black to white is 1 and ${K.JND} is one just-noticeable step.`;
    renderOutfit(hex);
    writeHash();
  }

  // ---------- what each harmony does ----------
  // Findings are from Schloss and Palmer (2011) and Chevreul (1839), cited in the page footer.
  // Anything else is marked as a convention, with the Wikipedia page that reports it.
  const HARM_TEXT = {
    complement: {
      look: "Two hues from opposite sides of the wheel. Side by side, each should make the other look stronger.",
      use: "Use it when one piece should stand out against the rest. Wikipedia's Color scheme page describes the opposite hue used as an accent color against a group of similar colors. That use is a convention, and no source here tested it on clothes.",
      basis: "Chevreul named the cause simultaneous contrast in 1839. He defined it as the tendency of a color to appear to shift toward the opposite of its neighbour. This lab infers the next step: when the neighbour is the opposite, the shift pushes each color further toward itself. Wikipedia's page on complementary colors agrees and states that two highly chromatic opposites create a strong contrast. Stronger and better liked are separate things. Schloss and Palmer found that pairs with strongly contrasting hues were rated as neither preferred nor harmonious on average, and that a single color was liked more as its hue contrast with the background rose.",
    },
    analogous: {
      look: "Three hues that sit side by side on the wheel. The hue changes little from piece to piece.",
      use: "Use it when the pieces should look as if they belong together. Give the pieces different lightness, because the same study found that people preferred pairs with more lightness contrast.",
      basis: "Schloss and Palmer found that ratings of preference and of harmony were highest for pairs of the same hue and fell as the hue difference grew. They defined harmony as how strongly two colors seem to belong together. Preference for a pair also rose with its lightness contrast.",
    },
    triad: {
      look: "Three hues spaced evenly around the wheel. Each differs strongly from the other two, and no two are opposites.",
      use: "Wikipedia's Color scheme page says that artists use the triad for sharp contrast that stays balanced, and Wikipedia marks that sentence as lacking a citation. Treat the advice as a convention.",
      basis: "Schloss and Palmer tested pairs, and in pairs the harmony rating fell as the hue difference grew, so each pair inside a triad falls where that rating was low. For sets of three they report only preliminary results, which suggest that preference for the pairs inside a set predicts much of the preference for the whole set.",
    },
    split: {
      look: "The selected color with the two neighbours of its opposite. The two far hues sit 60 degrees apart, and each sits 150 degrees from the selected color.",
      use: "Wikipedia's Harmony (color) page describes it as the complement with one side split into two nearby hues, which keeps the tension of the complement and adds variety. Treat the advice as a convention.",
      basis: "No source here tested it. The reasoning from simultaneous contrast applies less exactly than for the complement, because neither far hue is the exact opposite of the selected color.",
    },
  };

  // ---------- wardrobe and outfit ----------
  const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
  const exact = (hex) => K.WARDROBE_ALL.find((x) => x.hex === hex);
  // "navy" for a wardrobe value, "#123456 (near navy)" for anything else.
  function colorName(hex) {
    const hit = exact(hex);
    return hit ? hit.name.toLowerCase() : `${hex} (near ${K.nearestNamed(K.fromHex(hex)).item.name.toLowerCase()})`;
  }
  const piece = (i) => `the ${GARMENTS[i].toLowerCase()} in ${colorName(st.outfit[i])}`;
  const firstEmpty = () => { const i = st.outfit.findIndex((x) => !x); return i < 0 ? null : i; };
  const deg = (x) => Math.round(x) + " degrees";
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  const HUE_WORDS = {
    same: "They share a hue",
    neighbour: "They are neighbours on the wheel, which the list of combinations below calls analogous",
    apart: "Their hues are clearly different, and the gap has no name among the combinations below",
    triad: "They are about a third of the wheel apart, as in a triad",
    split: "They are close to opposite, as in a split complement",
    opposite: "They are opposite, which the list of combinations below calls the complement",
  };
  const MUTED = "Wikipedia's page on complementary colors states the strong contrast for highly chromatic colors, so expect less of it from muted pieces. The lab measures opposite on the perceptual wheel, and Chevreul's diagram follows the painter's wheel, where the opposites differ.";
  const HUE_EFFECT = {
    same: "The pieces differ in lightness or vividness only. Schloss and Palmer found the highest ratings of preference and harmony for pairs of the same hue.",
    neighbour: "In Schloss and Palmer's study, ratings of harmony, meaning how strongly two colors seem to belong together, were highest for the same hue and fell as the hue difference grew, so near hues rated high.",
    apart: "In Schloss and Palmer's study, ratings of harmony, meaning how strongly two colors seem to belong together, fell as the hue difference grew.",
    triad: "In Schloss and Palmer's study, ratings of harmony, meaning how strongly two colors seem to belong together, fell as the hue difference grew, so a gap this wide rated low.",
    split: "Chevreul defined simultaneous contrast as the tendency of a color to appear to shift toward the opposite of its neighbour. These hues are near opposites, so this lab infers that each pushes the other roughly toward itself and both look stronger. Schloss and Palmer found that pairs with strongly contrasting hues were rated as neither preferred nor harmonious on average. " + MUTED,
    opposite: "Chevreul defined simultaneous contrast as the tendency of a color to appear to shift toward the opposite of its neighbour. These hues are opposites, so this lab infers that each pushes the other toward itself and both look stronger. Schloss and Palmer found that pairs with strongly contrasting hues were rated as neither preferred nor harmonious on average, so wear this pairing for emphasis and judge it by your own taste. " + MUTED,
  };
  const GREY_CUT = `vividness under ${K.NEAR_GREY.toFixed(3)} on the lab's scale`;

  function relationsHtml() {
    const idx = st.outfit.map((x, i) => (x ? i : -1)).filter((i) => i >= 0);
    if (idx.length < 2) return `<p class="empty">Give two garments a color to see how they relate.</p>`;
    const s = K.outfitSummary(idx.map((i) => K.fromHex(st.outfit[i]))), P = (k) => piece(idx[k]);
    let hue;
    if (s.hued.length === 0) hue = `Every piece is near grey (${GREY_CUT}), so no piece has a hue to compare. The pieces differ in lightness alone.`;
    else if (s.hued.length === 1) hue = `Only ${P(s.hued[0])} has a hue. Every other piece is near grey (${GREY_CUT}), so no two hues meet in this outfit. Wikipedia's Color scheme page calls colors without strong chromatic content near neutral.`;
    else hue = `The widest hue gap is ${deg(s.wide.dH)} around the wheel, out of a possible 180, between ${P(s.wide.i)} and ${P(s.wide.j)}. ${HUE_WORDS[s.wide.hue]}. ${HUE_EFFECT[s.wide.hue]}`
      + (s.hued.length < idx.length ? ` The lab leaves near-grey pieces (${GREY_CUT}) out of this comparison, because their hue is too weak to compare.` : "");
    const L = s.light, light = `The lightness gap is ${L.level} (${L.range.toFixed(2)} of the range from black to white), from ${P(L.darkest)} to ${P(L.lightest)}. `
      + { small: "The pieces are about equally light, so lightness does little to separate them. Schloss and Palmer found that preference for a pair rose with its lightness contrast, which this outfit lacks.",
        medium: "The pieces differ moderately in lightness. Schloss and Palmer found that preference for a pair rose with its lightness contrast.",
        large: "One piece is much darker than another. Schloss and Palmer found that preference for a pair rose with its lightness contrast." }[L.level];
    const Ch = s.chroma, chroma = `The vividness gap is ${Ch.level} (${Ch.range.toFixed(3)} on a scale where grey is 0 and the rim of the wheel is ${K.CMAX}), from ${P(Ch.dullest)} to ${P(Ch.strongest)}. `
      + (Ch.max < K.NEAR_GREY ? "Every piece is near grey, so no piece is more vivid than the rest by a visible margin."
        : { small: "The pieces are about equally vivid.",
          medium: `${cap(P(Ch.strongest))} is somewhat more vivid than ${P(Ch.dullest)}.`,
          large: `${cap(P(Ch.strongest))} is far more vivid than ${P(Ch.dullest)}.` }[Ch.level]);
    const rows = s.pairs.map((p) => `<tr><th>${GARMENTS[idx[p.i]]} and ${GARMENTS[idx[p.j]].toLowerCase()}</th>`
      + `<td>${p.dH === null ? "no hue to compare" : deg(p.dH)}</td><td>${p.dL.toFixed(2)}, ${p.lightness}</td><td>${p.dC.toFixed(3)}, ${p.chroma}</td></tr>`).join("");
    return `<dl class="rel"><dt>Hue</dt><dd>${hue}</dd><dt>Lightness</dt><dd>${light}</dd><dt>Vividness</dt><dd>${chroma}</dd></dl>`
      + `<table class="pairs"><thead><tr><th>Pair</th><th>Hue gap</th><th>Lightness gap</th><th>Vividness gap</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  function suggestHtml() {
    const idx = st.outfit.map((x, i) => (x ? i : -1)).filter((i) => i >= 0);
    const target = st.slot !== null && !st.outfit[st.slot] ? st.slot : firstEmpty();
    if (!idx.length) return `<p class="empty">Give one garment a color first.</p>`;
    if (target === null) return `<p class="empty">Every garment has a color. Remove one to get a suggestion for it.</p>`;
    const s = K.suggest(idx.map((i) => K.fromHex(st.outfit[i])), K.WARDROBE_ALL);
    const anchor = s.anchor >= 0 ? piece(idx[s.anchor]) : "";
    const step = (x) => `Its lightness differs by ${x.minDL.toFixed(2)}, on the scale from 0 for black to 1 for white, from the piece closest to it in lightness. No other wardrobe color of this kind has a wider step.`;
    const why = (x) => {
      if (x.kind === "grey") return `A near-grey color. It adds no hue, so the outfit keeps the hues it has. ${step(x)}`;
      const rel = K.hueRelation(x.gap);
      if (x.kind === "same") return `It shares the hue of ${anchor}, the most vivid piece (${deg(x.gap)} away). Schloss and Palmer found the highest ratings for pairs of the same hue. ${step(x)}`;
      if (x.kind === "neighbour") return `Its hue is a neighbour of ${anchor}, the most vivid piece (${deg(x.gap)} away). In Schloss and Palmer's study, ratings fell as the hue difference grew, so a near hue rated high. ${step(x)}`;
      return `Its hue is ${rel === "opposite" ? "opposite" : "close to opposite"} ${anchor}, the most vivid piece (${deg(x.gap)} away). By Chevreul's rule each should make the other look stronger, and Schloss and Palmer found that such pairs were rated as neither preferred nor harmonious on average. ${step(x)}`;
    };
    const head = { grey: "A neutral", same: "The same hue", neighbour: "A neighbouring hue", opposite: "An opposite hue" };
    return `<p class="note">For the ${GARMENTS[target].toLowerCase()}. Click a suggestion to put it on. The list shows options and the evidence for each. It does not rank them.</p><ul class="sugg">`
      + s.list.map((x) => { const c = K.fromHex(x.item.hex);
        return `<li><button type="button" class="sg" data-put="${x.item.hex}" style="background:${css(c)};color:${onDark(c) ? "#fff" : "#14120e"}">${esc(x.item.name)}</button>`
          + `<div><b>${head[x.kind]}, ${esc(x.item.name.toLowerCase())}.</b> ${why(x)}</div></li>`; }).join("") + "</ul>"
      + `<p class="note">The rule behind the list is fixed. The lab takes the most vivid piece as the reference and sorts the wardrobe colors into four groups, which are those near grey, those that share the hue of the reference, those that neighbour it, and those that oppose it. From each group it keeps the color with the widest lightness step from the pieces already chosen. It prefers a wide lightness step because Schloss and Palmer found that preference for a pair rose with lightness contrast. Their study used 32 colors with a hue and no greys, on a screen, so applying the finding to neutrals and to cloth is this lab's assumption.</p>`;
  }

  function renderOutfit(hex) {
    $("wardrobe").innerHTML = K.WARDROBE.map((g) => `<div class="wgroup"><h3>${g.name}</h3><div class="wgrid">`
      + g.items.map((x) => `<button type="button" class="wsw${x.hex === hex ? " on" : ""}" data-wear="${x.hex}" title="${esc(x.name)} ${x.hex}${x.src ? ", value from " + x.src.split("/wiki/")[1].replace(/_/g, " ") + " on Wikipedia" : ", this lab's estimate"}">`
        + `<i style="background:${css(K.fromHex(x.hex))}"></i><span>${esc(x.name)}</span></button>`).join("") + "</div></div>").join("");

    const bg = (i) => (st.outfit[i] ? `background:${css(K.fromHex(st.outfit[i]))}` : "");
    const cls = (i) => (st.outfit[i] ? "" : " none") + (st.slot === i ? " act" : "");
    const torso = st.outfit[0] ? 0 : 1;   // with no jacket the shirt covers the torso
    const jacketWaits = st.slot === 0 && !st.outfit[0] ? " act" : "";   // outline the torso for an empty, outlined jacket
    $("fig").innerHTML = `<div class="torso${cls(torso)}${jacketWaits}" style="${bg(torso)}">${st.outfit[0] ? `<div class="strip${cls(1)}" style="${bg(1)}"></div>` : ""}</div>`
      + `<div class="legs"><i class="${cls(2)}" style="${bg(2)}"></i><i class="${cls(2)}" style="${bg(2)}"></i></div>`
      + `<div class="feet"><i class="${cls(3)}" style="${bg(3)}"></i><i class="${cls(3)}" style="${bg(3)}"></i></div>`;

    $("slots").innerHTML = GARMENTS.map((g, i) => `<div class="slot${st.slot === i ? " act" : ""}">`
      + `<button type="button" class="slot-b" data-slot="${i}" aria-pressed="${st.slot === i}"><i class="${st.outfit[i] ? "" : "none"}" style="${bg(i)}"></i>`
      + `<span><b>${g}</b><small>${st.outfit[i] ? esc(colorName(st.outfit[i])) : "no color yet"}</small></span></button>`
      + (st.outfit[i] ? `<button type="button" class="mini2" data-drop="${i}" title="Remove the color" aria-label="Remove the color from the ${g.toLowerCase()}">×</button>` : "") + "</div>").join("");
    $("vision-note").hidden = st.vision === "none";
    $("relations").innerHTML = relationsHtml();
    $("suggest").innerHTML = suggestHtml();
  }

  function cssText() {
    return ":root {\n" + st.palette.map((x, i) => {
      const [L, C, H] = K.rgbToOklch(K.fromHex(x));
      return `  --color-${i + 1}: ${x}; /* oklch(${num(L, 3)} ${num(C, 3)} ${num(H, 1)}) */`;
    }).join("\n") + "\n}";
  }
  function save() { try { localStorage.setItem(STORE, JSON.stringify(st.palette)); } catch (e) { /* no storage */ } }

  let toastTimer;
  function toast(msg) { const t = $("toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 1400); }
  function copy(text) {
    const done = () => toast("Copied " + (text.length > 40 ? "the CSS" : text));
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => toast("Copying is blocked here: " + text));
    else toast(text);
  }

  // ---------- events ----------
  document.addEventListener("click", (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.copy) copy(b.dataset.copy);
    else if (b.dataset.add) { if (!st.palette.includes(b.dataset.add)) st.palette.push(b.dataset.add); save(); render(); toast("Added " + b.dataset.add); }
    else if (b.dataset.del) { st.palette.splice(+b.dataset.del, 1); save(); render(); }
    else if (b.dataset.wear) { setFromRgb(K.fromHex(b.dataset.wear)); if (st.slot !== null) st.outfit[st.slot] = b.dataset.wear; render(); }
    else if (b.dataset.slot) { st.slot = st.slot === +b.dataset.slot ? null : +b.dataset.slot; render(); }
    else if (b.dataset.drop) { st.outfit[+b.dataset.drop] = null; st.slot = +b.dataset.drop; render(); }
    else if (b.dataset.put) {
      const i = st.slot !== null && !st.outfit[st.slot] ? st.slot : firstEmpty();
      if (i !== null) { st.outfit[i] = b.dataset.put; setFromRgb(K.fromHex(b.dataset.put)); st.slot = firstEmpty(); render(); }
    }
  });
  $("harmonies").addEventListener("mouseover", (ev) => { const r = ev.target.closest(".harm"); const id = r ? r.dataset.h : null; if (id !== st.hot) { st.hot = id; drawWheel(); } });
  $("harmonies").addEventListener("mouseleave", () => { st.hot = null; drawWheel(); });
  document.querySelectorAll("#wheel button").forEach((b) => (b.onclick = () => { const c = rgbNow(); st.wheel = b.dataset.v; setFromRgb(c); render(); }));
  $("vision").onchange = () => { st.vision = $("vision").value; render(); };
  let raf = 0;
  $("l").oninput = () => { st.l = +$("l").value; snap(); if (!raf) raf = requestAnimationFrame(() => { raf = 0; render(); }); };
  $("hex").oninput = () => { const c = K.fromHex($("hex").value); if (c) { setFromRgb(c); render(); } };
  $("hex").onblur = () => { $("hex").value = K.toHex(rgbNow()); };
  $("fg").onchange = () => { st.fg = $("fg").value; render(); };
  $("bg").onchange = () => { st.bg = $("bg").value; render(); };
  $("add").onclick = () => { const x = K.toHex(rgbNow()); if (!st.palette.includes(x)) st.palette.push(x); save(); render(); };
  $("clear").onclick = () => { st.palette = []; save(); render(); };
  $("copycss").onclick = () => (st.palette.length ? copy(cssText()) : toast("The palette is empty."));
  document.querySelectorAll("#mode button").forEach((b) => (b.onclick = () => { st.mode = b.dataset.v; render(); }));
  $("usewheel").onclick = () => {
    const i = st.slot !== null ? st.slot : firstEmpty();
    if (i === null) return toast("Click a garment first.");
    st.outfit[i] = K.toHex(rgbNow()); render();
  };
  $("clearoutfit").onclick = () => { st.outfit = GARMENTS.map(() => null); st.slot = 0; render(); };
  window.addEventListener("hashchange", () => { readHash(); render(); });

  $("src-list").innerHTML = [...new Set(K.WARDROBE_ALL.filter((x) => x.src).map((x) => x.src))]
    .map((u) => `<a href="${u}">${u.split("/wiki/")[1].replace(/_/g, " ")}</a>`).join(", ");
  readHash(); render();
})();
