/* Taste atlas, glyph map. State lives in the URL hash: #i=negroni&c=wine,coffee */

/* ---------- pure helpers (no DOM, no d3) ---------- */
const TA = {
  /* Leading k principal components of centerd rows X, by power iteration with deflation. */
  pca(X, k) {
    const n = X.length, p = n ? X[0].length : 0;
    const C = Array.from({ length: p }, () => new Array(p).fill(0));
    for (const r of X) for (let a = 0; a < p; a++) for (let b = a; b < p; b++) C[a][b] += r[a] * r[b];
    let total = 0;
    for (let a = 0; a < p; a++) {
      for (let b = a; b < p; b++) { C[a][b] /= Math.max(1, n - 1); C[b][a] = C[a][b]; }
      total += C[a][a];
    }
    const vecs = [], vals = [];
    for (let c = 0; c < k; c++) {
      let v = Array.from({ length: p }, (_, i) => 1 + ((i * 7 + c * 3) % p) / p), val = 0;
      for (let it = 0; it < 800; it++) {
        const w = C.map(row => row.reduce((s, x, j) => s + x * v[j], 0));
        const norm = Math.hypot(...w);
        if (norm < 1e-12) { val = 0; break; }
        v = w.map(x => x / norm); val = norm;
      }
      const len = Math.hypot(...v) || 1;
      v = v.map(x => x / len);
      let big = 0;
      for (let i = 1; i < p; i++) if (Math.abs(v[i]) > Math.abs(v[big])) big = i;
      if (v[big] < 0) v = v.map(x => -x);
      vecs.push(v); vals.push(val);
      for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) C[a][b] -= val * v[a] * v[b];
    }
    return { vecs, vals, total };
  },

  /* One closed petal per scored descriptor. Descriptor i points at clock angle 2*pi*i/n from the top.
     Petal length is R * score / top, so a top score reaches radius R. A missing or zero score draws nothing. */
  rosePath(scores, R, top) {
    const n = scores.length, w = 0.8 * Math.PI / n, f = v => v.toFixed(2);
    let d = "";
    for (let i = 0; i < n; i++) {
      const s = scores[i];
      if (s == null || s <= 0) continue;
      const len = R * Math.min(1, s / top), a = 2 * Math.PI * i / n;
      const pol = (r, t) => f(r * Math.sin(t)) + "," + f(-r * Math.cos(t));
      d += `M0,0L${pol(0.72 * len, a - w)}Q${pol(len * (2 - 0.72 * Math.cos(w)), a)} ${pol(0.72 * len, a + w)}Z`;
    }
    return d;
  },

  /* Root-mean-square difference over the descriptors both items have. */
  rms(a, b) {
    let sum = 0, m = 0;
    for (let i = 0; i < a.length; i++) if (a[i] != null && b[i] != null) { sum += (a[i] - b[i]) ** 2; m++; }
    return m ? Math.sqrt(sum / m) : Infinity;
  },

  /* Descriptors where both items reach the threshold, strongest first. */
  strongInBoth(a, b, names, threshold) {
    const out = [];
    for (let i = 0; i < names.length; i++)
      if (a[i] != null && b[i] != null && Math.min(a[i], b[i]) >= threshold) out.push([Math.min(a[i], b[i]), names[i]]);
    return out.sort((p, q) => q[0] - p[0]).map(p => p[1]);
  },

  boxHitsCircle(bx, by, bw, bh, cx, cy, r) {
    const dx = cx - Math.max(bx, Math.min(cx, bx + bw)), dy = cy - Math.max(by, Math.min(cy, by + bh));
    return dx * dx + dy * dy < r * r;
  },

  list(a) {
    return a.length < 2 ? a.join("") : a.length === 2 ? a.join(" and ") : a.slice(0, -1).join(", ") + ", and " + a[a.length - 1];
  },
};
if (typeof module !== "undefined") module.exports = TA;

/* ---------- page ---------- */
if (typeof document !== "undefined") (async function () {
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const num = v => (typeof v === "number" && isFinite(v) ? v : null);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const cap = s => String(s).charAt(0).toUpperCase() + String(s).slice(1);
  const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
  const word = n => WORDS[n] ?? String(n);

  let data;
  try {
    const res = await fetch("data/atlas.json");
    if (!res.ok) throw new Error(res.status);
    data = await res.json();
  } catch (err) {
    document.querySelector("main").innerHTML = `<p class="error">The data file did not load (${esc(err.message)}). Serve the folder over HTTP and reload.</p>`;
    return;
  }

  /* ---------- data, read defensively ---------- */
  const DESC = Array.isArray(data.descriptors) ? data.descriptors.map(String) : [];
  const nodes = (Array.isArray(data.items) ? data.items : [])
    .filter(it => it && it.id != null && Array.isArray(it.scores))
    .map(it => ({ it, id: String(it.id), cat: String(it.cat ?? "other"), name: String(it.name ?? it.id),
      group: it.group != null ? String(it.group) : "", s: DESC.map((_, i) => num(it.scores[i])) }));
  const byId = new Map(nodes.map(n => [n.id, n]));
  if (DESC.length < 2 || nodes.length < 3) {
    document.querySelector("main").innerHTML = `<p class="error">The data file holds too few descriptors or items to draw a map.</p>`;
    return;
  }
  const CATS = [...new Set([...(Array.isArray(data.categories) ? data.categories.map(String) : []), ...nodes.map(n => n.cat)])]
    .filter(c => nodes.some(n => n.cat === c));
  const TOP = Math.max(5, ...nodes.flatMap(n => n.s.filter(v => v != null)));   // top of the score scale
  const STRONG = 3;                 // both items at or above this share a descriptor (same rule as scripts/build_data.py)
  const REGION = 0.8 * TOP;         // an item at or above this belongs to a descriptor's region (4 on a 0 to 5 scale)
  const NEIGHBOURS = 3;

  const COLOR = { wine: "#8F2639", coffee: "#B26232", cocktail: "#0D9298", perfume: "#6A368B" };
  const color = c => COLOR[c] ?? "#5E5A52";
  const CAT_MANY = { wine: "Wine", coffee: "Coffee", cocktail: "Cocktails", perfume: "Perfume" };
  const many = c => CAT_MANY[c] ?? cap(c);
  const GROUP_WORD = { wine: "style", coffee: "region", cocktail: "family", perfume: "house" };

  /* ---------- nearest items: use the file's list when it resolves, else the same rule computed here ---------- */
  const nearCache = new Map();
  function nearOf(n, c) {
    const key = n.id + "|" + c;
    if (nearCache.has(key)) return nearCache.get(key);
    const given = n.it.near && Array.isArray(n.it.near[c])
      ? n.it.near[c].filter(m => m && byId.has(String(m.id)) && byId.get(String(m.id)).cat === c) : [];
    let out;
    if (given.length) {
      out = given.map(m => { const o = byId.get(String(m.id));
        return { id: o.id, d: num(m.d) ?? TA.rms(n.s, o.s), shared: Array.isArray(m.shared) ? m.shared.map(String) : TA.strongInBoth(n.s, o.s, DESC, STRONG) }; });
    } else {
      out = nodes.filter(o => o.cat === c && o.id !== n.id).map(o => ({ o, d: TA.rms(n.s, o.s) }))
        .filter(p => isFinite(p.d)).sort((p, q) => p.d - q.d || (p.o.id < q.o.id ? -1 : 1)).slice(0, NEIGHBOURS)
        .map(p => ({ id: p.o.id, d: p.d, shared: TA.strongInBoth(n.s, p.o.s, DESC, STRONG) }));
    }
    nearCache.set(key, out);
    return out;
  }

  /* ---------- projection: two principal components of the descriptors every category has ---------- */
  let projIdx = Array.isArray(data.shared) ? data.shared.map(d => DESC.indexOf(String(d))).filter(i => i >= 0) : [];
  if (projIdx.length < 2) projIdx = DESC.map((_, i) => i).filter(i => nodes.every(n => n.s[i] != null));
  if (projIdx.length < 2) projIdx = DESC.map((_, i) => i);
  const colMean = projIdx.map(i => { const v = nodes.map(n => n.s[i]).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; });
  const X = nodes.map(n => projIdx.map((i, j) => (n.s[i] == null ? 0 : n.s[i] - colMean[j])));  // a missing score sits at the mean
  const pc = TA.pca(X, 2);
  nodes.forEach((n, r) => { n.pc = pc.vecs.map(v => v.reduce((s, x, j) => s + x * X[r][j], 0)); });
  const kept = pc.total > 0 ? (pc.vals[0] + pc.vals[1]) / pc.total : 0;
  function ends(k) {
    const l = pc.vecs[k].map((x, j) => [x, DESC[projIdx[j]]]).sort((a, b) => b[0] - a[0]);
    const hi = l.filter(p => p[0] > 0.25).slice(0, 3).map(p => p[1]), lo = l.filter(p => p[0] < -0.25).reverse().slice(0, 3).map(p => p[1]);
    return { hi: hi.length ? hi : [l[0][1]], lo: lo.length ? lo : ["less " + l[0][1]] };
  }

  /* ---------- state ---------- */
  const state = { i: null, c: new Set(CATS) };
  let hover = null, hd = null;            // hovered item id, hovered descriptor index
  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    const c = p.has("c") ? p.get("c").split(",").filter(k => CATS.includes(k)) : CATS;
    state.c = new Set(c);
    state.i = byId.has(p.get("i")) ? p.get("i") : null;
    if (state.i) state.c.add(byId.get(state.i).cat);
  }
  function writeHash() {
    const p = new URLSearchParams();
    if (state.i) p.set("i", state.i);
    if (state.c.size !== CATS.length) p.set("c", CATS.filter(c => state.c.has(c)).join(","));
    const h = p.toString().replace(/%2C/g, ",");
    if (h !== location.hash.slice(1)) history.replaceState(null, "", h ? "#" + h : location.pathname + location.search);
  }
  function set(patch) {
    Object.assign(state, patch);
    if (state.i && byId.has(state.i)) state.c.add(byId.get(state.i).cat);
    writeHash(); render();
  }

  /* ---------- svg scaffold ---------- */
  const svg = d3.select("#map");
  const grad = svg.append("defs").append("radialGradient").attr("id", "region-fill");
  grad.append("stop").attr("offset", "0%").attr("stop-color", "#14120E").attr("stop-opacity", 0.085);
  grad.append("stop").attr("offset", "100%").attr("stop-color", "#14120E").attr("stop-opacity", 0);
  const gRegion = svg.append("g"), gLink = svg.append("g"), gGlyph = svg.append("g"),
    gRegionName = svg.append("g"), gLab = svg.append("g");

  const tip = d3.select("#tip");
  function showTip(e, n) {
    tip.attr("hidden", null).html(`${esc(n.name)}<span>${esc(n.cat)}${n.group ? ", " + esc(n.group) : ""}</span>`)
      .style("left", Math.min(e.clientX + 14, innerWidth - 270) + "px").style("top", e.clientY + 16 + "px");
  }
  const hideTip = () => tip.attr("hidden", true);

  const gl = gGlyph.selectAll("g").data(nodes, n => n.id).join("g")
    .attr("tabindex", 0).attr("role", "button").attr("aria-label", n => `${n.name}, ${n.cat}`)
    .on("click", (e, n) => { e.stopPropagation(); set({ i: n.id }); })
    .on("keydown", (e, n) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); set({ i: n.id }); } })
    .on("pointerenter", (e, n) => { if (e.pointerType === "mouse") { hover = n.id; showTip(e, n); draw(); } })
    .on("pointermove", (e, n) => { if (e.pointerType === "mouse") showTip(e, n); })
    .on("pointerleave", (e, n) => { if (hover === n.id) { hover = null; hideTip(); draw(); } })
    .on("focus", (e, n) => { hover = n.id; draw(); })
    .on("blur", (e, n) => { if (hover === n.id) { hover = null; draw(); } });
  gl.append("circle").attr("class", "coin").attr("stroke", n => color(n.cat));
  gl.append("path").attr("fill", n => color(n.cat));
  gl.append("circle").attr("class", "hub").attr("fill", n => color(n.cat));

  /* ---------- zoom ---------- */
  let T = d3.zoomIdentity, W = 0, H = 0, R = 12, portrait = false, regions = [];
  const zoom = d3.zoom().scaleExtent([1, 10]).on("zoom", e => { T = e.transform; draw(); });
  svg.call(zoom).on("dblclick.zoom", null);
  svg.on("click", e => { if (e.defaultPrevented) return; hover = null; hd = null; if (state.i) set({ i: null }); else draw(); });
  d3.select("#zin").on("click", () => svg.transition().duration(220).call(zoom.scaleBy, 1.7));
  d3.select("#zout").on("click", () => svg.transition().duration(220).call(zoom.scaleBy, 1 / 1.7));
  d3.select("#zreset").on("click", () => svg.transition().duration(220).call(zoom.transform, d3.zoomIdentity));
  function centerOn(n) { svg.transition().duration(320).call(zoom.translateTo, n.x, n.y); }

  /* ---------- layout: project, then nudge the marks apart until none overlap ---------- */
  function layout() {
    const box = svg.node().getBoundingClientRect();
    W = Math.max(240, box.width); H = Math.max(240, box.height);
    R = clamp(0.5 * Math.sqrt(0.3 * W * H / nodes.length), 7, 14);
    portrait = H > W * 1.15;
    const ax = portrait ? 1 : 0, ay = portrait ? 0 : 1;        // on a tall screen the wider component runs down the page
    const padX = R + 8, padT = R + 8, padB = R + 20;
    const ex = d3.extent(nodes, n => n.pc[ax]), ey = d3.extent(nodes, n => n.pc[ay]);
    const s = Math.min((W - 2 * padX) / Math.max(1e-9, ex[1] - ex[0]), (H - padT - padB) / Math.max(1e-9, ey[1] - ey[0]));
    const mx = (ex[0] + ex[1]) / 2, my = (ey[0] + ey[1]) / 2, cx = W / 2, cy = (padT + H - padB) / 2;
    for (const n of nodes) {
      n.tx = cx + (n.pc[ax] - mx) * s; n.ty = cy - (n.pc[ay] - my) * s;
      n.x = n.tx; n.y = n.ty; n.vx = 0; n.vy = 0;
    }
    const sim = d3.forceSimulation(nodes)
      .force("x", d3.forceX(n => n.tx).strength(0.12))
      .force("y", d3.forceY(n => n.ty).strength(0.12))
      .force("apart", d3.forceCollide(R + 1.5).iterations(4))
      .stop();
    for (let i = 0; i < 320; i++) {
      sim.tick();
      for (const n of nodes) { n.x = clamp(n.x, padX, W - padX); n.y = clamp(n.y, padT, H - padB); }
    }

    regions = [];
    DESC.forEach((name, i) => {
      const m = nodes.filter(n => n.s[i] != null && n.s[i] >= REGION);
      if (m.length < 3) return;
      const mxx = d3.mean(m, n => n.x), myy = d3.mean(m, n => n.y);
      regions.push({ i, name, n: m.length, cx: mxx, cy: myy,
        rx: Math.max(1.7 * (d3.deviation(m, n => n.x) || 0), 2.5 * R), ry: Math.max(1.7 * (d3.deviation(m, n => n.y) || 0), 2.5 * R) });
    });

    gl.select(".coin").attr("r", R);
    gl.select("path").attr("d", n => TA.rosePath(n.s, R - 1.5, TOP));
    gl.select(".hub").attr("r", Math.max(1, R * 0.09));
    zoom.extent([[0, 0], [W, H]]).translateExtent([[0, 0], [W, H]]);
    T = d3.zoomIdentity;
    svg.call(zoom.transform, d3.zoomIdentity);
    draw();
    writeNote();
  }

  /* ---------- draw: positions, highlight, links, names ---------- */
  const short = t => (t.length > 22 ? t.slice(0, 21) + "…" : t);
  const boxes = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  function draw() {
    const k = T.k, gs = Math.sqrt(k), rs = R * gs;
    const sel = state.i && byId.has(state.i) ? byId.get(state.i) : null;
    const hov = hover && byId.has(hover) && state.c.has(byId.get(hover).cat) ? byId.get(hover) : null;
    const focus = hov ?? (hd == null ? sel : null);
    const lit = new Set(), links = [];
    if (focus) {
      lit.add(focus.id);
      for (const c of CATS) if (c !== focus.cat && state.c.has(c))
        for (const m of nearOf(focus, c)) { lit.add(m.id); links.push({ a: focus, b: byId.get(m.id) }); }
    }
    const inRegion = n => hd != null && n.s[hd] != null && n.s[hd] >= REGION;
    const dimmed = n => (focus ? !lit.has(n.id) : hd != null ? !inRegion(n) : false) && !(sel && sel.id === n.id);

    for (const n of nodes) { n.sx = T.applyX(n.x); n.sy = T.applyY(n.y); n.on = state.c.has(n.cat); }
    gl.attr("transform", n => `translate(${n.sx.toFixed(1)},${n.sy.toFixed(1)}) scale(${gs.toFixed(3)})`)
      .attr("class", n => "gl" + (n.on ? "" : " off") + (sel && sel.id === n.id ? " sel" : "")
        + (dimmed(n) ? " dim" : focus || hd != null ? " hi" : ""));

    gLink.selectAll("line").data(links).join("line").attr("class", "link")
      .attr("x1", l => l.a.sx).attr("y1", l => l.a.sy).attr("x2", l => l.b.sx).attr("y2", l => l.b.sy)
      .attr("stroke", l => color(l.b.cat));

    /* regions: a soft ellipse behind the marks and a word above them */
    gRegion.selectAll("ellipse").data(regions, r => r.i).join("ellipse").attr("fill", "url(#region-fill)")
      .attr("cx", r => T.applyX(r.cx)).attr("cy", r => T.applyY(r.cy)).attr("rx", r => r.rx * k).attr("ry", r => r.ry * k)
      .attr("opacity", r => (hd == null || hd === r.i ? 1 : 0.3));
    const placedR = [];
    const spots = regions.map(r => ({ r, x: T.applyX(r.cx), y: T.applyY(r.cy), w: r.name.length * 8.6 + 8 })).sort((a, b) => a.y - b.y);
    for (const sp of spots) {
      const b = { x: sp.x - sp.w / 2, y: sp.y - 10, w: sp.w, h: 14 };
      for (let t = 0; t < 12 && placedR.some(p => boxes(p, b)); t++) b.y += 14;
      sp.y = b.y + 10; placedR.push(b);
    }
    gRegionName.attr("opacity", focus ? 0.3 : 1);
    gRegionName.selectAll("g").data(spots, sp => sp.r.i).join(enter => {
      const g = enter.append("g");
      g.append("text")
        .on("pointerenter", (e, sp) => { if (e.pointerType === "mouse") { hd = sp.r.i; draw(); } })
        .on("pointerleave", (e, sp) => { if (e.pointerType === "mouse" && hd === sp.r.i) { hd = null; draw(); } })
        .on("click", (e, sp) => { e.stopPropagation(); if (e.pointerType === "mouse") return; hd = hd === sp.r.i ? null : sp.r.i; draw(); });
      g.append("title");
      return g;
    }).attr("class", sp => "region" + (hd === sp.r.i ? " on" : ""))
      .each(function (sp) {
        const g = d3.select(this);
        g.select("text").attr("x", sp.x).attr("y", sp.y).text(sp.r.name);
        g.select("title").text(`${sp.r.n} items score ${REGION} or more on ${sp.r.name}`);
      });

    /* names: always for the focus and its matches; for the rest, only where a name fits without touching a mark or another name */
    const vis = nodes.filter(n => n.on && n.sx > -rs && n.sx < W + rs && n.sy > -rs && n.sy < H + rs);
    const order = [];
    if (focus) order.push(focus, ...[...lit].map(id => byId.get(id)));
    if (sel) order.push(sel);
    order.push(...vis);
    const seen = new Set(), placed = [];
    for (const n of nodes) n.lab = null;
    for (const n of order) {
      if (seen.has(n.id) || !n.on) continue;
      seen.add(n.id);
      const forced = lit.has(n.id) || (sel && sel.id === n.id);
      if (!forced && dimmed(n)) continue;
      const text = short(n.name), w = text.length * 5.9 + 6, h = 13;
      const x = clamp(n.sx - w / 2, 2, Math.max(2, W - w - 2));
      const below = { x, y: n.sy + rs + 2, w, h }, above = { x, y: n.sy - rs - h - 2, w, h };
      const free = b => b.y >= 0 && b.y + b.h <= H && !placed.some(p => boxes(p, b));
      let b = null;
      if (forced) b = free(below) ? below : free(above) ? above : below;
      else if (free(below) && !vis.some(m => m !== n && TA.boxHitsCircle(below.x, below.y, w, h, m.sx, m.sy, rs + 1))) b = below;
      if (!b) continue;
      placed.push(b);
      n.lab = { x: b.x + w / 2, y: b.y + 10, text, strong: forced };
    }
    gLab.selectAll("text").data(nodes.filter(n => n.lab), n => n.id).join("text")
      .attr("class", n => "lab" + (n.lab.strong ? " strong" : ""))
      .attr("x", n => n.lab.x).attr("y", n => n.lab.y).text(n => n.lab.text);

    d3.select("#zreset").attr("hidden", k > 1.001 ? null : true);
    const peek = d3.select("#peek");
    peek.attr("hidden", sel ? null : true);
    if (sel) peek.select("span").text(sel.name);
  }

  /* ---------- card ---------- */
  function miniRose(n, size) {
    const r = size / 2 - 1;
    return `<svg viewBox="${-size / 2} ${-size / 2} ${size} ${size}" aria-hidden="true"><circle r="${r}" fill="#FBFAF7" stroke="${color(n.cat)}" stroke-opacity="0.5"/><path d="${TA.rosePath(n.s, r - 1.5, TOP)}" fill="${color(n.cat)}"/></svg>`;
  }
  function bigRose(scores, fill, label) {
    const cx = 170, cy = 146, RR = 86, n = DESC.length;
    let s = `<svg class="big" viewBox="0 0 340 292" role="img" aria-label="${esc(label)}">`;
    for (let j = 1; j <= TOP; j++) s += `<circle class="ring" cx="${cx}" cy="${cy}" r="${(RR * j / TOP).toFixed(1)}"/>`;
    DESC.forEach((d, i) => {
      const a = 2 * Math.PI * i / n, sx = Math.sin(a), sy = -Math.cos(a), v = scores ? scores[i] : null;
      const anchor = Math.abs(sx) < 0.2 ? "middle" : sx > 0 ? "start" : "end";
      const cls = !scores ? "" : v == null ? "none" : v >= REGION ? "hi" : "";
      const txt = !scores ? d : v == null ? `${d} (none)` : `${d} ${v}`;
      s += `<line class="spoke" x1="${cx}" y1="${cy}" x2="${(cx + sx * RR).toFixed(1)}" y2="${(cy + sy * RR).toFixed(1)}"/>`;
      s += `<text class="${cls}" x="${(cx + sx * (RR + 11)).toFixed(1)}" y="${(cy + sy * (RR + 11) + 4).toFixed(1)}" text-anchor="${anchor}">${esc(txt)}</text>`;
    });
    const path = TA.rosePath(scores ?? DESC.map(() => TOP), RR, TOP);
    s += `<g transform="translate(${cx},${cy})"><path ${fill ? `fill="${fill}"` : `class="keyp"`} d="${path}"/></g>`;
    return s + "</svg>";
  }
  function why(m) {
    return m.shared.length ? `Both score ${STRONG} or more on ${TA.list(m.shared)}.`
      : `No descriptor reaches ${STRONG} in both. They sit close because both score low on most.`;
  }
  function detailRows(it) {
    const d = it.details;
    const rows = Array.isArray(d) ? d.filter(r => Array.isArray(r) && r.length >= 2) : d && typeof d === "object" ? Object.entries(d) : [];
    const val = v => { const t = Array.isArray(v) ? v.join(", ") : String(v);
      return /^https?:\/\/\S+$/.test(t) ? `<a href="${esc(t)}" target="_blank" rel="noopener">${esc(t.replace(/^https?:\/\/(www\.)?/, "").split("/")[0])}</a>` : esc(t); };
    return rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${val(v)}</dd>`).join("");
  }
  function sourceLinks(it) {
    const raw = it.sources ?? it.source ?? null;
    const arr = (Array.isArray(raw) ? raw : raw ? [raw] : []).map(x => (x && typeof x === "object" ? x.url ?? x.href : x))
      .filter(u => typeof u === "string" && /^https?:\/\//.test(u));
    return arr.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(u.replace(/^https?:\/\/(www\.)?/, "").split("/")[0])}</a>`).join(", ");
  }
  function drawCard() {
    const card = d3.select("#card"), n = state.i && byId.has(state.i) ? byId.get(state.i) : null;
    if (!n) {
      card.html(`<h2>How to read a mark</h2>
        <p class="small" style="margin-top:6px">Each petal points at one descriptor, in the clock positions below. A petal grows with the score and reaches the ring at ${TOP}. A descriptor with a score of 0, or with no score, has no petal.</p>
        ${bigRose(null, null, "Key: the clock position of each descriptor")}
        <h3>Categories</h3>
        <ul class="keylist">${CATS.map(c => `<li><span class="sw" style="background:${color(c)}"></span>${esc(many(c))} <span class="small">${nodes.filter(m => m.cat === c).length} items</span></li>`).join("")}</ul>
        <h3>Using the map</h3>
        <p class="small">Point at a mark to draw lines to its ${word(NEIGHBOURS)} nearest items in each other category. Click it to open its card. Type a name in the box at the top to jump to an item.</p>`);
      return;
    }
    const it = n.it, missing = DESC.filter((d, i) => n.s[i] == null);
    let h = `<button class="close" aria-label="Close card">Close</button><h2>${esc(n.name)}</h2>
      <p class="meta"><span class="sw" style="background:${color(n.cat)}"></span>${esc(cap(n.cat))}${n.group ? " · " + esc(n.group) : ""}</p>`;
    if (it.summary) h += `<p>${esc(it.summary)}</p>`;
    h += bigRose(n.s, color(n.cat), DESC.map((d, i) => `${d} ${n.s[i] ?? "none"}`).join(", "));
    if (missing.length) h += `<p class="small">This item has no score for ${TA.list(missing)}, so nearness uses the other ${word(DESC.length - missing.length)} descriptors.</p>`;
    h += `<h3>Nearest in each other category</h3>`;
    for (const c of CATS) {
      if (c === n.cat) continue;
      const ms = nearOf(n, c);
      if (!ms.length) continue;
      h += `<p class="catline"><span class="sw" style="background:${color(c)}"></span>${esc(many(c))}</p>`;
      for (const m of ms) {
        const o = byId.get(m.id);
        h += `<div class="item">${miniRose(o, 40)}<div><p class="head"><a data-go="${esc(o.id)}">${esc(o.name)}</a> <span>distance ${m.d.toFixed(2)}</span></p><p class="body">${esc(why(m))}</p></div></div>`;
      }
    }
    const rows = detailRows(it);
    if (rows) h += `<h3>Details</h3><dl>${rows}</dl>`;
    const src = sourceLinks(it);
    if (src || it.check) h += `<h3>Sources</h3>${it.check ? `<p class="small">Check label: ${esc(it.check)}.</p>` : ""}${src ? `<p class="small">${src}</p>` : ""}`;
    const related = n.group ? nodes.filter(o => o.cat === n.cat && o.group === n.group && o.id !== n.id) : [];
    if (related.length) h += `<h3>Same ${esc(GROUP_WORD[n.cat] ?? "group")}</h3><p>${related.map(o => `<a data-go="${esc(o.id)}">${esc(o.name)}</a>`).join(", ")}</p>`;
    card.html(h);
    card.select(".close").on("click", () => set({ i: null }));
    card.selectAll("a[data-go]").attr("tabindex", 0).attr("role", "link")
      .on("click", function () { go(this.dataset.go); })
      .on("keydown", function (e) { if (e.key === "Enter") go(this.dataset.go); });
    card.node().scrollTop = 0;
  }
  function go(id) { if (!byId.has(id)) return; set({ i: id }); centerOn(byId.get(id)); }

  /* ---------- controls and text ---------- */
  const chips = d3.select("#cats").selectAll("button").data(CATS).join("button")
    .html(c => `<span class="sw" style="background:${color(c)}"></span>${esc(many(c))} <span class="n">${nodes.filter(n => n.cat === c).length}</span>`)
    .on("click", (e, c) => { const s = new Set(state.c); s.has(c) ? s.delete(c) : s.add(c);
      set({ c: s, i: state.i && byId.get(state.i).cat === c && !s.has(c) ? null : state.i }); });
  d3.select("#names").selectAll("option").data(nodes).join("option").attr("value", n => n.name);
  function find() {
    const box = document.getElementById("search"), q = box.value.trim().toLowerCase();
    if (!q) return;
    const hit = nodes.find(n => n.name.toLowerCase() === q) || nodes.find(n => n.name.toLowerCase().startsWith(q))
      || nodes.find(n => n.name.toLowerCase().includes(q));
    if (hit) { box.value = ""; go(hit.id); }
  }
  d3.select("#search").on("change", find).on("keydown", e => { if (e.key === "Enter") find(); });
  addEventListener("keydown", e => { if (e.key === "Escape" && state.i) set({ i: null }); });

  d3.select("#mapwrap").append("p").attr("id", "peek").attr("class", "peek").attr("hidden", true)
    .html(`<span></span> · <a href="#card">card below</a>`)
    .select("a").on("click", e => { e.preventDefault(); document.getElementById("card").scrollIntoView({ behavior: "smooth" }); });

  const missingAny = DESC.filter((d, i) => nodes.some(n => n.s[i] == null));
  d3.select("#sub").text(`${nodes.length} items in ${word(CATS.length)} categories, each drawn as the shape of its taste.`);
  d3.select("#how").text(`Each mark is one item. Its petals are its scores on ${word(DESC.length)} descriptors, each from 0 to ${TOP}, and a descriptor always sits at the same clock position, so two marks with the same outline taste alike. Color names the category, and position puts items with similar scores near each other.`);
  function writeNote() {
    const across = ends(portrait ? 1 : 0), up = ends(portrait ? 0 : 1);
    d3.select("#note").text(
      `Left to right, the map runs from ${TA.list(across.lo)} to ${TA.list(across.hi)}. Bottom to top, it runs from ${TA.list(up.lo)} to ${TA.list(up.hi)}. `
      + `These two directions keep ${Math.round(kept * 100)}% of the spread in the ${word(projIdx.length)} descriptors that every category has, and the marks are then nudged apart until none overlap, so read position as a neighborhood. `
      + `A grey word sits at the center of the items that score ${REGION} or more on that descriptor. Point at the word to light those items up. Scroll, pinch, or use the buttons to zoom, and names appear as room opens.`);
  }
  d3.select("#method").html(
    `Nearness is the root-mean-square difference over the descriptors two items both have. Two items share a descriptor when both score ${STRONG} or more on it. `
    + `The page computes the map position itself, as the first two principal components of the ${word(projIdx.length)} descriptors scored in every category`
    + (missingAny.length ? ` (${esc(TA.list(missingAny))} ${missingAny.length > 1 ? "are" : "is"} missing for some items and stay out of the projection)` : "") + `. `
    + `The four category colors were picked by computation. Across all six pairs, the smallest OKLab difference is 15.0 with full color vision, 14.2 under simulated protanopia, 14.0 under deuteranopia, and 13.5 under tritanopia, on a scale where 100 separates black from white. Each color has a contrast of at least 3.39 to 1 against the paper. The simulation uses the full-severity matrices of <a href="https://www.inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation/CVD_Simulation.html" target="_blank" rel="noopener">Machado, Oliveira, and Fernandes (2009)</a>.`);

  /* ---------- render ---------- */
  function render() {
    chips.attr("aria-pressed", c => (state.c.has(c) ? "true" : "false"));
    draw(); drawCard();
  }
  addEventListener("hashchange", () => { readHash(); render(); });
  readHash();
  layout();
  drawCard();
  chips.attr("aria-pressed", c => (state.c.has(c) ? "true" : "false"));
  if (state.i) centerOn(byId.get(state.i));

  /* Lay out again when the map box changes size; ignore small height changes such as a phone's address bar. */
  let pending = 0;
  new ResizeObserver(() => {
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(() => {
      const box = svg.node().getBoundingClientRect();
      if (Math.abs(box.width - W) > 2 || Math.abs(box.height - H) > 40) layout();
    });
  }).observe(svg.node());
})();
