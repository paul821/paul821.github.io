/* Color lab: the wheel, the swatches, and the readouts. The conversions are in color.js. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const K = Color, W = K.WHEELS;
  const FIXED = [["White", "#ffffff"], ["Paper", "#f4f3ef"], ["Ink", "#14120e"], ["Black", "#000000"]];
  const STORE = "color-lab-palette";

  // The selected color is a point on the active wheel: angle, radius, and lightness.
  const st = { wheel: "ok", a: 0, r: 0, l: 0.5, vision: "none", fg: "sel", bg: "#f4f3ef", hot: null, palette: [] };
  try { st.palette = (JSON.parse(localStorage.getItem(STORE)) || []).filter((h) => K.fromHex(h)); } catch (e) { /* no storage */ }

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
  }
  function writeHash() {
    history.replaceState(null, "", `#c=${K.toHex(rgbNow()).slice(1)}&w=${st.wheel}&v=${st.vision}`);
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
      ok: "On the OKLCH wheel, equal distances look about equally different, and every color on the disc has the same perceived lightness. The blank area is outside what a standard screen can show.",
    }[st.wheel];

    const [h, s, l] = K.rgbToHsl(c), [L, C, H] = K.rgbToOklch(c);
    const vals = [["RGB", `rgb(${c.map((v) => Math.round(v * 255)).join(" ")})`],
      ["HSL", `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`],
      ["OKLCH", `oklch(${num(L, 3)} ${num(C, 3)} ${num(H, 1)})`]];
    $("values").innerHTML = vals.map(([k, v]) => `<dt>${k}</dt><dd><button type="button" data-copy="${v}" title="Copy">${v}</button></dd>`).join("");

    let fitted = false;
    $("harmonies").innerHTML = K.HARMONIES.map((hm) => {
      const cells = hm.offsets.map((o) => { const m = w.toRgb(st.a + o, st.r, st.l); if (m.fitted) fitted = true; return swatch(m, o === 0 ? "selected" : ""); });
      return `<div class="harm" data-h="${hm.id}"><div><b>${hm.name}</b><span>${hm.note}</span></div><div class="swatches">${cells.join("")}</div></div>`;
    }).join("");
    $("harm-note").textContent = (st.wheel === "ok"
      ? "Every color in a row has the same perceived lightness and, where the screen allows, the same chroma."
      : "Every color in a row has the same saturation and the same lightness value. Their perceived lightness differs: a yellow looks lighter than a blue at the same value.")
      + (fitted ? " A color marked † lost chroma to fit the screen." : "");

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
    const line = (need, what) => `<li><span class="${ratio >= need ? "yes" : "no"}">${ratio >= need ? "Passes" : "Fails"}</span><span>${what} (needs ${need} to 1)</span></li>`;
    $("verdict").innerHTML = `<div class="ratio">${ratio.toFixed(2)} to 1</div><ul>`
      + line(3, "Large text, 24 pixels or 19 pixels bold") + line(4.5, "Body text")
      + line(7, "Body text at the stricter level") + "</ul>"
      + (st.vision !== "none" ? `<p class="note">The ratio is computed from the true colors. The sample shows them as seen with the chosen vision.</p>` : "");

    // palette
    $("palette").innerHTML = st.palette.length
      ? st.palette.map((x, i) => swatch(K.fromHex(x), `${i + 1}`, `<button type="button" class="mini" data-del="${i}" title="Remove" aria-label="Remove ${x}">×</button>`)).join("")
      : `<p class="empty">No colors saved yet. The palette is kept in this browser.</p>`;
    $("css").textContent = cssText();
    $("css").hidden = !st.palette.length;
    writeHash();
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
  window.addEventListener("hashchange", () => { readHash(); render(); });

  readHash(); render();
})();
