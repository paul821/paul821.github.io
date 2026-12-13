(async function () {
  const [NET, REIGNS] = await Promise.all(["network", "reigns"].map(n => fetch(`data/${n}.json`).then(r => r.json())));
  const wrestlers = NET.wrestlers, alliances = NET.alliances, feuds = NET.feuds, betrayals = NET.betrayals;
  const titles = REIGNS.titles;
  const byId = new Map(wrestlers.map(w => [w.id, w]));
  const allianceById = new Map(alliances.map(a => [a.id, a]));
  const feudById = new Map(feuds.map(f => [f.id, f]));

  // ---------- time ----------
  const Y0 = 2016, QUARTERS = 44;                       // 2016 Q1 to 2026 Q4
  const mi = m => (+m.slice(0, 4) - Y0) * 12 + (+m.slice(5, 7)) - 1;   // "2021-03" or "2021-03-14" to a month index
  const HORIZON = mi(NET.horizon);
  const OPEN = 1e6;
  const qOfMonth = m => Math.max(0, Math.min(QUARTERS - 1, Math.floor(m / 3)));
  const qLabel = q => `${Y0 + Math.floor(q / 4)} Q${q % 4 + 1}`;
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const monthText = m => `${MONTHS[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;
  const dayText = d => `${+d.slice(8, 10)} ${MONTHS[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
  const span = (s, e) => `${monthText(s)} to ${e ? monthText(e) : "now"}`;
  const inQuarter = (s, e, q) => s <= 3 * q + 2 && e >= 3 * q;
  const duration = months => {
    const y = Math.floor(months / 12), m = months % 12;
    return [y ? `${y} yr` : "", m ? `${m} mo` : ""].filter(Boolean).join(" ") || "under a month";
  };

  // ---------- state, kept in the address bar ----------
  const state = { view: "network", q: qOfMonth(mi("2023-04")), promo: "both", d: "all", w: null, edge: null, pair: null, sort: "months" };
  function readHash() {
    const h = new URLSearchParams(location.hash.slice(1));
    state.view = ["betrayals", "titles"].includes(h.get("v")) ? h.get("v") : "network";
    if (h.has("q") && /^\d{4}-[1-4]$/.test(h.get("q"))) {
      const [y, n] = h.get("q").split("-").map(Number);
      state.q = Math.max(0, Math.min(QUARTERS - 1, (y - Y0) * 4 + n - 1));
    }
    state.promo = ["WWE", "AEW"].includes(h.get("p")) ? h.get("p") : "both";
    state.d = NET.divisions.includes(h.get("d")) ? h.get("d") : "all";
    if (state.d !== "all") state.promo = "both";
    state.w = byId.has(h.get("w")) ? h.get("w") : null;
    const e = h.get("e");
    state.edge = e && (allianceById.has(e) || feudById.has(e)) ? e : null;
    const x = (h.get("x") || "").split(",");
    state.pair = x.length === 2 && x.every(id => byId.has(id)) ? x : null;
  }
  function writeHash() {
    const h = new URLSearchParams();
    if (state.view !== "network") h.set("v", state.view);
    h.set("q", `${Y0 + Math.floor(state.q / 4)}-${state.q % 4 + 1}`);
    if (state.promo !== "both") h.set("p", state.promo);
    if (state.d !== "all") h.set("d", state.d);
    if (state.w) h.set("w", state.w);
    if (state.edge) h.set("e", state.edge);
    if (state.pair) h.set("x", state.pair.join(","));
    history.replaceState(null, "", "#" + h.toString().replace(/%2C/g, ","));
  }
  function set(patch) { Object.assign(state, patch); writeHash(); render(); }

  // ---------- facts about a wrestler at a date ----------
  wrestlers.forEach(w => {
    w.stints.forEach(s => { s.s = mi(s.start); s.e = s.end ? mi(s.end) : OPEN; });
    w.turns.forEach(t => { t.m = mi(t.date); });
  });
  alliances.forEach(a => a.members.forEach(m => { m.s = mi(m.start); m.e = m.end ? mi(m.end) : HORIZON; }));
  feuds.forEach(f => { f.s = mi(f.start); f.e = mi(f.end); });

  const stintAt = (w, q) => w.stints.filter(s => inQuarter(s.s, s.e, q)).pop();
  function alignAt(w, month) {
    const s = [...w.stints].reverse().find(x => x.s <= month) || w.stints[0];
    let a = s.align;
    w.turns.forEach(t => { if (t.m >= s.s && t.m <= Math.min(month, s.e)) a = t.to; });
    return a;
  }
  const quarterDates = q => {
    const y = Y0 + Math.floor(q / 4), m = (q % 4) * 3;
    const pad = n => String(n).padStart(2, "0");
    return [`${y}-${pad(m + 1)}-01`, `${y}-${pad(m + 3)}-31`];
  };
  function championsAt(q) {
    const [from, to] = quarterDates(q), out = new Map();
    titles.forEach(t => t.reigns.forEach(r => {
      if (r.start <= to && (!r.end || r.end >= from)) r.ids.forEach(id => { if (!out.has(id)) out.set(id, []); out.get(id).push(t.name); });
    }));
    return out;
  }

  // ---------- network layout ----------
  // layout.js gives every wrestler a place in every quarter: a column for the division, a height for standing.
  const L = WNLayout.compute(NET, REIGNS);
  const W = L.W, H = L.H, DUR = 600;
  const bandById = new Map(L.bands.map(b => [b.id, b]));
  const promoOfDiv = d => d.startsWith("aew") ? "AEW" : "WWE";
  const bandShown = b => (state.promo === "both" || promoOfDiv(b.id) === state.promo) && (state.d === "all" || b.id === state.d);
  // The columns on the page. When a filter hides some, the rest spread over the full width.
  function columns() {
    const vis = L.bands.filter(bandShown), total = d3.sum(vis, b => b.x1 - b.x0), out = new Map();
    let x = L.LEFT;
    vis.forEach(b => { const w = (W - L.LEFT - L.RIGHT) * (b.x1 - b.x0) / total; out.set(b.id, { id: b.id, label: b.label, x0: x, x1: x + w }); x += w; });
    return out;
  }
  function placeAt(w, q, cols) {
    const p = L.at(w.id, q), c = p && cols.get(p.div);
    return c ? { x: c.x0 + p.u * (c.x1 - c.x0), y: p.y } : null;
  }
  const pairKey = (a, b) => a < b ? `${a}|${b}` : `${b}|${a}`;
  const reduced = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  const svg = d3.select("#net").attr("viewBox", `0 0 ${W} ${H}`);
  const gView = svg.append("g");
  const gGrid = gView.append("g"), gHull = gView.append("g"), gEdge = gView.append("g"), gNode = gView.append("g");
  const gAxis = svg.append("g").attr("class", "axis-over");
  gAxis.append("rect").attr("class", "strip-bg").attr("x", 0).attr("y", 0).attr("width", W).attr("height", 38);
  gAxis.append("rect").attr("class", "strip-bg").attr("x", 0).attr("y", 0).attr("width", L.LEFT - 10).attr("height", H);
  gAxis.append("text").attr("class", "axis-title").attr("transform", `translate(11,${H / 2}) rotate(-90)`).attr("text-anchor", "middle").text("Standing over the last year");
  const gTicks = gAxis.append("g"), gHeads = gAxis.append("g");
  gGrid.selectAll("line.level").data(d3.range(0, L.MAX + 1)).join("line").attr("class", "level")
    .attr("x1", L.LEFT).attr("x2", W - L.RIGHT).attr("y1", L.yOf).attr("y2", L.yOf);

  let T = d3.zoomIdentity, hover = null, lit = null;
  let cols = new Map(), active = [], edges = [], champs = new Map(), cur = new Map();
  let nSel = gNode.selectAll("g"), eSel = gEdge.selectAll("g"), hSel = gHull.selectAll("path");
  let anim = null, lastKey = null;

  const zoom = d3.zoom().scaleExtent([1, 8]).translateExtent([[0, 0], [W, H]])
    // The wheel zooms only with Ctrl or a pinch, so that the page still scrolls. One finger pans only when zoomed in.
    .filter(ev => !ev.button && (ev.type !== "wheel" || ev.ctrlKey || ev.metaKey) && !(ev.type === "touchstart" && ev.touches.length < 2 && T.k === 1))
    .on("zoom", ev => { T = ev.transform; applyZoom(); });
  svg.call(zoom).on("dblclick.zoom", null);
  const clampT = (k, x, y) => d3.zoomIdentity
    .translate(Math.max(W - k * W, Math.min(0, W / 2 - k * x)), Math.max(H - k * H, Math.min(0, H / 2 - k * y))).scale(k);
  function flyTo(id) {
    const p = placeAt(byId.get(id), state.q, columns());
    if (p) svg.transition().duration(reduced ? 0 : 700).call(zoom.transform, clampT(Math.max(T.k, 3), p.x, p.y));
  }
  document.getElementById("zoom-in").onclick = () => svg.transition().duration(250).call(zoom.scaleBy, 1.6);
  document.getElementById("zoom-out").onclick = () => svg.transition().duration(250).call(zoom.scaleBy, 1 / 1.6);
  document.getElementById("zoom-reset").onclick = () => svg.transition().duration(250).call(zoom.transform, d3.zoomIdentity);

  function applyZoom() {
    gView.attr("transform", T);
    drawPositions();
    paintAxis();
    thinLabels();
  }

  function paintAxis() {
    gTicks.selectAll("text").data(d3.range(0, L.MAX + 1)).join("text").attr("class", "tick")
      .attr("x", L.LEFT - 16).attr("text-anchor", "end").attr("y", d => T.applyY(L.yOf(d)) + 3.5)
      .attr("display", d => { const y = T.applyY(L.yOf(d)); return y > 44 && y < H - 4 ? null : "none"; }).text(d => d);
    const count = new Map();
    active.forEach(w => { const d = L.at(w.id, state.q).div; count.set(d, (count.get(d) || 0) + 1); });
    const heads = gHeads.selectAll("g").data([...cols.values()], d => d.id).join(enter => {
      const g = enter.append("g");
      g.append("text").attr("class", "side").attr("text-anchor", "middle").attr("y", 15);
      g.append("text").attr("class", "side-n").attr("text-anchor", "middle").attr("y", 29);
      return g;
    });
    heads.attr("transform", d => `translate(${T.applyX((d.x0 + d.x1) / 2)},0)`)
      .attr("display", d => { const x = T.applyX((d.x0 + d.x1) / 2); return x > L.LEFT && x < W ? null : "none"; });
    heads.select(".side").text(d => d.label);
    heads.select(".side-n").text(d => count.get(d.id) || 0);
  }

  // Where every dot, line, and hull is drawn right now. Called on every frame of a move.
  function drawPositions() {
    const k = 1 / T.k;
    nSel.attr("transform", d => { const c = cur.get(d.id); return `translate(${c.x},${c.y}) scale(${k})`; });
    eSel.each(function (d) {
      const a = cur.get(d.a), b = cur.get(d.b);
      d3.select(this).selectAll("line").attr("x1", a.x).attr("y1", a.y).attr("x2", b.x).attr("y2", b.y);
    });
    hSel.attr("d", d => {
      const pts = d.ids.map(id => [cur.get(id).x, cur.get(id).y]);
      return "M" + (d3.polygonHull(pts) || pts).map(p => p.join(",")).join("L") + "Z";
    });
  }

  function moveTo(targets, animate) {
    if (anim) { anim.stop(); anim = null; }
    const from = new Map([...targets].map(([id, t]) => [id, { ...(cur.get(id) || t) }]));
    cur = new Map([...from].map(([id, f]) => [id, { ...f }]));
    const step = e => {
      targets.forEach((t, id) => { const f = from.get(id), c = cur.get(id); c.x = f.x + (t.x - f.x) * e; c.y = f.y + (t.y - f.y) * e; });
      drawPositions();
    };
    if (!animate) { step(1); thinLabels(); return; }
    anim = d3.timer(elapsed => {
      const u = Math.min(1, elapsed / DUR);
      step(d3.easeCubicInOut(u));
      if (u >= 1) { anim.stop(); anim = null; thinLabels(); }
    });
  }

  function visibleEdges(q, shown) {
    if (3 * q > HORIZON) return [];
    const out = new Map();
    alliances.forEach(a => {
      const act = a.members.filter(m => inQuarter(m.s, m.e, q) && shown.has(m.w));
      for (let i = 0; i < act.length; i++) for (let j = i + 1; j < act.length; j++) {
        if (act[i].w === act[j].w) continue;
        const k = "a" + pairKey(act[i].w, act[j].w);
        if (!out.has(k)) out.set(k, { key: k, kind: "ally", id: a.id, a: act[i].w, b: act[j].w });
      }
    });
    feuds.forEach(f => {
      if (!inQuarter(f.s, f.e, q)) return;
      f.sides.forEach((side, i) => f.sides.slice(i + 1).forEach(other => side.forEach(a => other.forEach(b => {
        if (a === b || !shown.has(a) || !shown.has(b)) return;
        const k = "f" + pairKey(a, b);
        if (!out.has(k)) out.set(k, { key: k, kind: "feud", id: f.id, a, b });
      }))));
    });
    return [...out.values()];
  }

  function paintNetwork() {
    const q = state.q, month = 3 * q + 2;
    cols = columns();
    const targets = new Map();
    wrestlers.forEach(w => { const p = placeAt(w, q, cols); if (p) targets.set(w.id, p); });
    active = wrestlers.filter(w => targets.has(w.id));
    const shown = new Set(targets.keys());
    champs = championsAt(q);
    edges = visibleEdges(q, shown);

    gGrid.selectAll("line.col").data([...cols.values()].slice(1), d => d.id).join("line").attr("class", "col")
      .attr("x1", d => d.x0).attr("x2", d => d.x0).attr("y1", 38).attr("y2", H);

    const hulls = 3 * q > HORIZON ? [] : alliances.filter(a => a.type === "stable")
      .map(a => ({ id: a.id, ids: [...new Set(a.members.filter(m => inQuarter(m.s, m.e, q) && shown.has(m.w)).map(m => m.w))] }))
      .filter(h => h.ids.length >= 3);
    hSel = gHull.selectAll("path").data(hulls, d => d.id).join("path").attr("class", "hull");

    eSel = gEdge.selectAll("g").data(edges, d => d.key).join(enter => {
      const g = enter.append("g");
      g.append("line").attr("class", "show");
      g.append("line").attr("class", "hit");
      g.append("title");
      return g;
    });
    eSel.on("click", (ev, d) => set({ edge: d.id, w: null, pair: null }));
    eSel.select("title").text(d => d.kind === "ally" ? allianceById.get(d.id).name
      : `Feud: ${feudById.get(d.id).sides.map(s => s.map(id => byId.get(id).name).join(", ")).join(" against ")}`);

    nSel = gNode.selectAll("g").data(active, d => d.id).join(enter => {
      const g = enter.append("g").attr("tabindex", 0).attr("role", "button");
      g.append("circle").attr("class", "belt").attr("r", 8.5);
      g.append("circle").attr("class", "dot").attr("r", 5);
      g.append("text").attr("y", 3.5);
      g.append("title");
      return g;
    });
    nSel.attr("aria-label", d => d.name)
      .on("click", (ev, d) => set({ w: d.id, edge: null, pair: null }))
      .on("keydown", (ev, d) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); set({ w: d.id, edge: null, pair: null }); } })
      .on("mouseenter", (ev, d) => { hover = d.id; paintFocus(); thinLabels(); })
      .on("mouseleave", () => { hover = null; paintFocus(); thinLabels(); });
    nSel.select("text").text(d => nameAt(d, q));
    nSel.select(".belt").attr("display", d => champs.has(d.id) ? null : "none");
    nSel.select("title").text(d => {
      const p = L.at(d.id, q);
      return `${nameAt(d, q)} (${alignAt(d, month)}). ${bandById.get(p.div).label}${p.brand && p.div !== "nxt" ? ", " + p.brand : ""}. Standing ${p.standing.toFixed(1)} of ${L.MAX}`
        + `${champs.has(d.id) ? ". Champion: " + champs.get(d.id).join(", ") : ""}`;
    });

    paintFocus();
    const key = `${q}|${state.promo}|${state.d}`;
    moveTo(targets, lastKey !== null && lastKey !== key && state.view === "network" && !reduced);
    lastKey = key;
    paintAxis();

    document.getElementById("quarter").value = q;
    document.getElementById("quarter-out").textContent = qLabel(q);
    const allies = edges.filter(e => e.kind === "ally").length, fs = edges.filter(e => e.kind === "feud").length;
    document.getElementById("net-note").textContent = 3 * q > HORIZON
      ? `${active.length} wrestlers on the page. Alliances, feuds, and turns are entered only through ${monthText(NET.horizon)}, so no lines are drawn after that and standing counts titles only. The rings for champions come from the title tables and are current.`
      : `${active.length} wrestlers, ${allies} alliance lines, and ${fs} feud lines in this quarter. Names are thinned where dots crowd; zoom in to read them all.`;
  }

  // Which dots and lines are lit. This changes on hover and on selection, and moves nothing.
  function paintFocus() {
    const month = 3 * state.q + 2, focus = hover || state.w;
    lit = null;
    if (state.pair) lit = new Set(state.pair);
    else if (state.edge) {
      lit = new Set();
      edges.filter(e => e.id === state.edge).forEach(e => { lit.add(e.a); lit.add(e.b); });
      if (!lit.size) lit = null;
    } else if (focus) {
      lit = new Set([focus]);
      edges.forEach(e => { if (e.a === focus) lit.add(e.b); if (e.b === focus) lit.add(e.a); });
    }
    const edgeLit = e => state.pair ? state.pair.includes(e.a) && state.pair.includes(e.b)
      : state.edge ? e.id === state.edge : focus ? (e.a === focus || e.b === focus) : false;
    eSel.attr("class", d => `edge ${d.kind}`)
      .classed("on", d => !!lit && edgeLit(d))
      .classed("off", d => !!lit && !edgeLit(d))
      .classed("sel", d => d.id === state.edge);
    nSel.attr("class", d => `node ${alignAt(d, month)}`)
      .classed("sel", d => d.id === state.w || (!!state.pair && state.pair.includes(d.id)))
      .classed("off", d => !!lit && !lit.has(d.id));
  }

  // Names are drawn in order of standing, and a name is left out when it would cover another name or a dot.
  // The selected wrestler and the one under the pointer always keep their names.
  function thinLabels() {
    const q = state.q;
    const force = new Set([hover, state.w, ...(state.pair || [])].filter(Boolean));
    const items = active.filter(w => cur.has(w.id)).map(w => {
      const c = cur.get(w.id), id = w.id;
      const rank = (force.has(id) ? 1000 : 0) + (lit && lit.has(id) ? 100 : 0) + (champs.has(id) ? 10 : 0) + L.at(id, q).standing;
      return { id, sx: T.applyX(c.x), sy: T.applyY(c.y), len: nameAt(w, q).length * 5.5 + 4, rank };
    }).filter(it => it.sx > L.LEFT - 12 && it.sx < W + 10 && it.sy > 38 && it.sy < H + 6);
    items.sort((a, b) => b.rank - a.rank || (a.id < b.id ? -1 : 1));
    const placed = [], side = new Map();
    const blocked = (b, self) => placed.some(p => b[0] < p[2] && b[2] > p[0] && b[1] < p[3] && b[3] > p[1])
      || items.some(o => o !== self && o.sx + 5 > b[0] && o.sx - 5 < b[2] && o.sy + 5 > b[1] && o.sy - 5 < b[3]);
    items.forEach(it => {
      const right = ["r", [it.sx + 8, it.sy - 6, it.sx + 8 + it.len, it.sy + 6]];
      const left = ["l", [it.sx - 8 - it.len, it.sy - 6, it.sx - 8, it.sy + 6]];
      const fits = [right, left].filter(([, b]) => b[0] >= L.LEFT - 12 && b[2] <= W);
      const pick = fits.find(([, b]) => !blocked(b, it)) || (force.has(it.id) ? fits[0] || right : null);
      if (pick) { placed.push(pick[1]); side.set(it.id, pick[0]); }
    });
    nSel.select("text").attr("display", d => side.has(d.id) ? null : "none")
      .attr("x", d => side.get(d.id) === "l" ? -9 : 9)
      .attr("text-anchor", d => side.get(d.id) === "l" ? "end" : "start");
  }

  // A wrestler who changed name between promotions is labeled with the name used at that time.
  const RING = { moxley: ["Dean Ambrose", "WWE"], danielson: ["Daniel Bryan", "WWE"], cope: ["Edge", "WWE"], mercedes: ["Sasha Banks", "WWE"],
                 claudio: ["Cesaro", "WWE"], miro: ["Rusev", "WWE"], harper: ["Luke Harper", "WWE"], murphy: ["Murphy", "WWE"],
                 black: ["Aleister Black", "WWE"], saraya: ["Paige", "WWE"], ftr: ["The Revival", "WWE"] };
  function nameAt(w, q) {
    const r = RING[w.id], s = stintAt(w, q);
    if (r && s && s.promo === r[1] && !(w.id === "miro" && s.s > mi("2025-01")) && !(w.id === "black" && s.s > mi("2025-01"))) return r[0];
    return w.name;
  }

  document.getElementById("legend").innerHTML = `
    <span><svg width="12" height="12"><circle cx="6" cy="6" r="5" fill="var(--face)"/></svg>Face</span>
    <span><svg width="12" height="12"><circle cx="6" cy="6" r="5" fill="var(--heel)"/></svg>Heel</span>
    <span><svg width="20" height="20"><circle cx="10" cy="10" r="8.5" fill="none" stroke="var(--ink)"/><circle cx="10" cy="10" r="5" fill="var(--ink-3)"/></svg>Holds a title</span>
    <span><svg width="30" height="10"><line x1="0" x2="30" y1="5" y2="5" stroke="var(--ink)" stroke-width="1.4"/></svg>Alliance</span>
    <span><svg width="30" height="10"><line x1="0" x2="30" y1="5" y2="5" stroke="var(--ink)" stroke-width="1.1" stroke-dasharray="4 3"/></svg>Feud</span>
    <span><svg width="26" height="14"><rect x="1" y="1" width="24" height="12" rx="6" fill="var(--ink)" opacity="0.12"/></svg>Stable of three or more</span>`;

  // ---------- helpers ----------
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const link = id => `<a data-w="${id}">${esc(byId.get(id).name)}</a>`;
  const list = ids => ids.map(link).join(", ");
  function wire(root) {
    root.querySelectorAll("a[data-w]").forEach(a => {
      a.tabIndex = 0;
      const go = () => set({ w: a.dataset.w, edge: null, pair: null });
      a.onclick = go;
      a.onkeydown = ev => { if (ev.key === "Enter") go(); };
    });
    root.querySelectorAll("a[data-q]").forEach(a => {
      a.tabIndex = 0;
      const go = () => set({ q: +a.dataset.q, view: "network" });
      a.onclick = go;
      a.onkeydown = ev => { if (ev.key === "Enter") go(); };
    });
  }
  const jump = (m, text) => `<a data-q="${qOfMonth(mi(m))}">${text}</a>`;
  // The check label of a dated line: links to its sources, or the word unverified.
  const mark = x => x.check === "sourced" && x.src.length
    ? x.src.map((u, i) => ` <a class="src" href="${esc(u)}" target="_blank" rel="noopener">source${x.src.length > 1 ? " " + (i + 1) : ""}</a>`).join("")
    : ` <span class="chk">unverified</span>`;

  // ---------- card ----------
  function alignmentStrip(w) {
    const SW = 352, x = d3.scaleLinear().domain([0, QUARTERS * 3]).range([0, SW]);
    let segs = "";
    w.stints.forEach(s => {
      const end = Math.min(s.e, QUARTERS * 3 - 1);
      const cuts = [s.s, ...w.turns.filter(t => t.m > s.s && t.m <= end).map(t => t.m), end + 1];
      for (let i = 0; i < cuts.length - 1; i++) {
        const a = alignAt(w, cuts[i]);
        segs += `<rect x="${x(cuts[i])}" y="0" width="${Math.max(1, x(cuts[i + 1]) - x(cuts[i]))}" height="16" fill="var(--${a})"><title>${a}, ${s.promo}</title></rect>`;
      }
      segs += `<text x="${x(s.s)}" y="-4">${s.promo}</text>`;
    });
    const ticks = [2016, 2018, 2020, 2022, 2024, 2026].map(y =>
      `<text x="${x((y - Y0) * 12)}" y="30">${y}</text>`).join("");
    const now = x(3 * state.q + 1.5);
    return `<svg class="strip" viewBox="-2 -14 ${SW + 4} 48" role="img" aria-label="Face and heel periods">
      <rect x="0" y="0" width="${SW}" height="16" fill="var(--rule)" opacity="0.5"/>${segs}
      <line x1="${now}" x2="${now}" y1="-3" y2="19" stroke="var(--paper)" stroke-width="3"/>
      <line x1="${now}" x2="${now}" y1="-3" y2="19" stroke="var(--ink)" stroke-width="1"/>${ticks}</svg>`;
  }

  function wrestlerCard(w) {
    const stints = w.stints.map(s => `${s.promo}, ${span(s.start, s.end)}${mark(s)}`).join("; ");
    const brands = (w.brands || []).map(b => `${b.brand}, ${span(b.start, b.end)}${mark(b)}`).join("; ");
    const p = L.at(w.id, state.q);
    const where = p
      ? `In ${qLabel(state.q)}: the ${bandById.get(p.div).label} column${p.brand && p.div !== "nxt" ? ` (${p.brand})` : ""}, standing ${p.standing.toFixed(1)} of ${L.MAX}. This quarter scores ${p.title} for titles and ${p.feud} for feuds.`
      : `On no roster in ${qLabel(state.q)}.`;
    const turns = w.turns.map(t => `<div class="item"><p class="when">${jump(t.date, monthText(t.date))}${mark(t)}</p>
      <p class="head">Turns ${t.to}</p><p class="body">${esc(t.note)}</p></div>`).join("");
    const al = alliances.filter(a => a.members.some(m => m.w === w.id)).map(a => {
      const mine = a.members.filter(m => m.w === w.id);
      const others = [...new Set(a.members.filter(m => m.w !== w.id).map(m => m.w))];
      return { s: mine[0].s, html: `<div class="item"><p class="when">${mine.map(m => jump(m.start, span(m.start, m.end)) + mark(m)).join("; ")}</p>
        <p class="head">${esc(a.name)}</p><p class="body">With ${list(others)}.${a.note ? " " + esc(a.note) : ""}</p></div>` };
    }).sort((a, b) => a.s - b.s).map(x => x.html).join("");
    const fe = feuds.filter(f => f.sides.some(s => s.includes(w.id))).sort((a, b) => a.s - b.s).map(f => {
      const mySide = f.sides.find(s => s.includes(w.id));
      const partners = mySide.filter(id => id !== w.id);
      const against = f.sides.filter(s => s !== mySide).map(list).join(" and against ");
      return `<div class="item"><p class="when">${jump(f.start, span(f.start, f.end))}${mark(f)}</p>
        <p class="head">Against ${against}${partners.length ? `, with ${list(partners)}` : ""}</p>
        <p class="body">${esc(f.summary)} Closed at: ${esc(f.closing)}.</p></div>`;
    }).join("");
    const rg = titles.flatMap(t => t.reigns.filter(r => r.ids.includes(w.id)).map(r => ({ t, r })))
      .sort((a, b) => a.r.start.localeCompare(b.r.start)).map(({ t, r }) =>
        `<div class="item"><p class="when">${jump(r.start < "2016-01" ? "2016-01" : r.start.slice(0, 7), `${dayText(r.start)} to ${r.end ? dayText(r.end) : "now"}`)}</p>
        <p class="head">${esc(t.name)}</p><p class="body">${r.days.toLocaleString("en-US")} days${r.event ? `. Won at ${esc(r.event)}` : ""}${r.holder !== w.name ? `. Listed as ${esc(r.holder)}` : ""}.</p></div>`).join("");
    return `<h2>${esc(w.name)}</h2>
      <p class="meta">${w.alts.length ? `Also ${esc(w.alts.join(", "))}. ` : ""}${stints}.${brands ? ` Brands: ${brands}.` : ""}</p>
      <p class="small">${where}</p>
      ${alignmentStrip(w)}
      ${turns ? `<h3>Turns</h3>${turns}` : ""}
      <h3>Alliances</h3>${al || `<p class="small">None entered.</p>`}
      <h3>Feuds</h3>${fe || `<p class="small">None entered.</p>`}
      <h3>Titles since 2016</h3>${rg || `<p class="small">None of the ${titles.length} titles that the site tracks.</p>`}`;
  }

  function edgeCard(id) {
    if (allianceById.has(id)) {
      const a = allianceById.get(id);
      const rows = a.members.map(m => `<div class="item"><p class="when">${jump(m.start, span(m.start, m.end))}${mark(m)}</p><p class="head">${link(m.w)}</p></div>`).join("");
      return `<h2>${esc(a.name)}</h2><p class="meta">${a.type === "stable" ? "Stable" : "Tag team"}, ${a.promo}.</p>
        ${a.note ? `<p>${esc(a.note)}</p>` : ""}<h3>Members</h3>${rows}`;
    }
    const f = feudById.get(id);
    return `<h2>${f.sides.map(s => s.map(x => esc(byId.get(x).name)).join(", ")).join(" against ")}</h2>
      <p class="meta">Feud, ${jump(f.start, span(f.start, f.end))}.${mark(f)}</p>
      <p>${esc(f.summary)}</p><p class="small">Closed at: ${esc(f.closing)}.</p>
      <h3>Wrestlers</h3><p>${list(f.sides.flat())}</p>`;
  }

  function paintCard() {
    const card = document.getElementById("card");
    const body = state.w ? wrestlerCard(byId.get(state.w)) : state.edge ? edgeCard(state.edge) : null;
    if (!body) {
      card.innerHTML = `<div class="empty"><p>Click a wrestler for their turns, alliances, feuds, and titles. Click a line for the story behind it.</p></div>`;
      return;
    }
    const key = state.w || state.edge;
    card.innerHTML = `<button type="button" class="close">Close</button>${body}`;
    card.querySelector(".close").onclick = () => set({ w: null, edge: null, pair: null });
    wire(card);
    if (card.dataset.key !== key) card.scrollTop = 0;
    card.dataset.key = key;
  }

  // ---------- betrayals ----------
  function paintBetrayals() {
    const rows = betrayals.filter(b => {
      if (state.promo === "both") return true;
      return allianceById.get(b.allianceId).promo === state.promo;
    }).sort((x, y) => state.sort === "date" ? x.date.localeCompare(y.date) : y.months - x.months || x.date.localeCompare(y.date));
    const who = b => `${byId.get(b.a).name} and ${byId.get(b.b).name}`;
    document.getElementById("betrayal-table").innerHTML = `<table>
      <thead><tr><th></th><th><button type="button" data-sort="date" class="${state.sort === "date" ? "on" : ""}">Date</button></th>
      <th>Who</th><th><button type="button" data-sort="months" class="${state.sort === "months" ? "on" : ""}">Allies for</button></th>
      <th>Alliance</th><th>What happened</th></tr></thead>
      <tbody>${rows.map((b, i) => `<tr tabindex="0" data-i="${i}"><td class="num">${i + 1}</td><td class="num">${monthText(b.date)}</td>
        <td class="who">${esc(who(b))}</td><td class="num">${b.fromStart ? "at least " : ""}${duration(b.months)}</td>
        <td>${esc(b.alliance)}</td><td class="what">${esc(b.event)}</td></tr>`).join("")}</tbody></table>`;
    const root = document.getElementById("betrayal-table");
    root.querySelectorAll("th button").forEach(b => { b.onclick = () => set({ sort: b.dataset.sort }); });
    root.querySelectorAll("tbody tr").forEach(tr => {
      const b = rows[+tr.dataset.i];
      const go = () => set({ view: "network", q: qOfMonth(mi(b.date)), pair: [b.a, b.b], w: null, edge: b.feud });
      tr.onclick = go;
      tr.onkeydown = ev => { if (ev.key === "Enter") go(); };
    });
  }

  // ---------- titles ----------
  function paintTitles() {
    const TW = 1000, RH = 24;
    const t0 = new Date("2016-01-01").getTime(), t1 = new Date("2027-01-01").getTime();
    const x = d => (Math.max(t0, Math.min(t1, new Date(d).getTime())) - t0) / (t1 - t0) * TW;
    const years = d3.range(2016, 2028);
    const axis = `<div class="axis"><span></span><svg viewBox="0 0 ${TW} 14">${years.slice(0, -1).map(y =>
      `<text x="${x(`${y}-07-01`)}" y="11">${y}</text>`).join("")}</svg></div>`;
    const row = t => {
      const bars = t.reigns.map((r, i) => {
        const a = x(r.start), b = x(r.end || REIGNS.built), w = Math.max(1.5, b - a);
        const label = r.ids.length === 1 && byId.get(r.ids[0]).name.length < r.holder.length ? r.holder : r.holder;
        const short = label.replace(/\s*\(.*\)$/, "");
        const fits = short.length * 5.1 + 6 < w;
        return `<g class="reign ${r.ids.length ? "known" : ""}" tabindex="0" data-t="${t.slug}" data-i="${i}">
          <rect x="${a}" y="3" width="${w}" height="${RH - 6}"/>
          ${fits ? `<text x="${a + 3}" y="${RH / 2 + 3.5}">${esc(short)}</text>` : ""}
          <title>${esc(r.holder)}: ${dayText(r.start)} to ${r.end ? dayText(r.end) : "now"}, ${r.days} days${r.event ? ". Won at " + esc(r.event) : ""}</title></g>`;
      }).join("");
      const lines = years.map(y => `<line class="yearline" x1="${x(`${y}-01-01`)}" x2="${x(`${y}-01-01`)}" y1="0" y2="${RH}"/>`).join("");
      return `<div class="title-row"><span class="name">${esc(t.name)}${t.was ? `<span class="was">${esc(t.was)}</span>` : ""}</span>
        <svg viewBox="0 0 ${TW} ${RH}">${lines}${bars}</svg></div>`;
    };
    const promos = state.promo === "both" ? ["WWE", "NXT", "AEW"] : state.promo === "WWE" ? ["WWE", "NXT"] : ["AEW"];
    const root = document.getElementById("title-rows");
    root.innerHTML = promos.map(p => `<h3 class="promo-head">${p}</h3>${axis}${titles.filter(t => t.group === p).map(row).join("")}`).join("");
    root.querySelectorAll(".reign").forEach(g => {
      const r = titles.find(t => t.slug === g.dataset.t).reigns[+g.dataset.i];
      const go = () => set({ view: "network", q: qOfMonth(mi(r.start < "2016-01" ? "2016-01" : r.start)), w: r.ids[0] || null, edge: null,
                             pair: r.ids.length === 2 ? r.ids : null });
      g.onclick = go;
      g.onkeydown = ev => { if (ev.key === "Enter") go(); };
    });
  }

  // ---------- controls ----------
  document.querySelectorAll("#views button").forEach(b => { b.onclick = () => set({ view: b.dataset.view }); });
  const home = () => svg.call(zoom.transform, d3.zoomIdentity);
  document.querySelectorAll("#promos button").forEach(b => { b.onclick = () => { home(); set({ promo: b.dataset.promo, d: "all" }); }; });
  document.getElementById("divisions").innerHTML = `<button type="button" data-div="all">All</button>`
    + L.bands.map(b => `<button type="button" data-div="${b.id}">${esc(b.label)}</button>`).join("");
  document.querySelectorAll("#divisions button").forEach(b => { b.onclick = () => { home(); set({ d: b.dataset.div, promo: "both" }); }; });
  const slider = document.getElementById("quarter");
  slider.max = QUARTERS - 1;
  slider.addEventListener("input", () => set({ q: +slider.value, pair: null }));
  let timer = null;
  const play = document.getElementById("play");
  function stop() { if (timer) { timer.stop(); timer = null; } play.textContent = "Play"; }
  play.onclick = () => {
    if (timer) return stop();
    if (state.q >= QUARTERS - 1) set({ q: 0, pair: null });
    play.textContent = "Pause";
    timer = d3.interval(() => {
      if (state.q >= QUARTERS - 1) return stop();
      set({ q: state.q + 1, pair: null });
    }, 900);
  };
  const search = document.getElementById("search");
  const names = new Map();
  wrestlers.forEach(w => [w.name, ...w.alts].forEach(n => names.set(n.toLowerCase(), w.id)));
  document.getElementById("wrestler-list").innerHTML = [...names.keys()].sort().map(n =>
    `<option value="${esc([...wrestlers.flatMap(w => [w.name, ...w.alts])].find(x => x.toLowerCase() === n))}">`).join("");
  search.addEventListener("change", () => {
    const v = search.value.trim().toLowerCase();
    const id = names.get(v) || [...names].find(([n]) => n.includes(v))?.[1];
    if (!v || !id) return;
    search.value = "";
    const w = byId.get(id);
    const patch = { w: id, edge: null, pair: null };
    let q = state.q;
    if (!L.at(id, q)) {                              // move to the wrestler's nearest quarter on the roster
      const on = d3.range(QUARTERS).filter(x => L.at(id, x));
      if (!on.length) return;
      q = patch.q = on.reduce((a, b) => Math.abs(b - state.q) < Math.abs(a - state.q) ? b : a);
    }
    if (!bandShown(bandById.get(L.at(id, q).div))) { patch.promo = "both"; patch.d = "all"; }   // a filter hides their column
    patch.view = "network";
    set(patch);
    flyTo(id);
  });

  function render() {
    document.querySelectorAll("#views button").forEach(b => b.classList.toggle("on", b.dataset.view === state.view));
    document.querySelectorAll("#promos button").forEach(b => b.classList.toggle("on", b.dataset.promo === state.promo));
    document.querySelectorAll("#divisions button").forEach(b => b.classList.toggle("on", b.dataset.div === state.d));
    ["network", "betrayals", "titles"].forEach(v => { document.getElementById(v).hidden = state.view !== v; });
    paintNetwork();
    if (state.view === "betrayals") paintBetrayals();
    if (state.view === "titles") paintTitles();
    paintCard();
  }

  const dated = [...wrestlers.flatMap(w => [...w.stints, ...(w.brands || []), ...w.turns]), ...alliances.flatMap(a => a.members), ...feuds];
  const sourced = dated.filter(x => x.check === "sourced").length;
  document.getElementById("tally").textContent = `Today ${sourced.toLocaleString("en-US")} dated lines are sourced and ${(dated.length - sourced).toLocaleString("en-US")} are unverified.`;

  window.addEventListener("hashchange", () => { readHash(); render(); });
  readHash();
  render();
})();
