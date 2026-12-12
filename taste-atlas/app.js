/* Taste atlas. State lives in the URL hash: #v=space&x=weight&y=warm&c=wine,coffee&i=negroni */
(async function () {
  const data = await fetch("data/atlas.json").then(r => r.json());
  const DESC = data.descriptors, SHARED = new Set(data.shared), CATS = data.categories;
  const items = data.items, byId = new Map(items.map(d => [d.id, d]));
  const CAT_NAME = { wine: "Wine", coffee: "Coffee", cocktail: "Cocktails", perfume: "Perfume" };
  const CAT_ONE = { wine: "wine", coffee: "coffee", cocktail: "cocktail", perfume: "perfume" };
  const GROUP_WORD = { wine: "style", coffee: "region", cocktail: "family", perfume: "house" };
  const SHAPE = { wine: d3.symbolCircle, coffee: d3.symbolSquare, cocktail: d3.symbolTriangle, perfume: d3.symbolDiamond };
  const glyph = (cat, size) => d3.symbol(SHAPE[cat], size)();

  /* ---------- axes ---------- */
  const list = a => a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1];
  const AXES = {};
  DESC.forEach((d, i) => {
    AXES[d] = { label: d === "weight" ? "Weight (light to heavy)" : d[0].toUpperCase() + d.slice(1), low: d === "weight" ? "light" : "none",
      high: d === "weight" ? "heavy" : "strong", get: it => it.scores[i], domain: [-0.5, 5.5], whole: true, perfume: SHARED.has(d) };
  });
  AXES.warm = { label: "Fresh to warm", low: "fresh (citrus, floral, herbal)", high: "warm (spice, wood, smoke)",
    get: it => it.warm, perfume: true };
  data.components.forEach((c, k) => {
    AXES["pc" + (k + 1)] = { label: `Component ${k + 1} (${Math.round(c.share * 100)}% of the spread)`,
      low: list(c.low), high: list(c.high), get: it => it["pc" + (k + 1)], perfume: true };
  });
  for (const a of Object.values(AXES)) if (!a.domain) a.domain = d3.extent(items, a.get).map((v, i) => v + (i ? 0.3 : -0.3));

  /* ---------- state ---------- */
  const state = { v: "space", x: "weight", y: "warm", c: new Set(CATS), i: null };
  let zoom = null;
  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    state.v = p.get("v") === "tree" ? "tree" : "space";
    state.x = AXES[p.get("x")] ? p.get("x") : "weight";
    state.y = AXES[p.get("y")] ? p.get("y") : "warm";
    const c = (p.get("c") ?? CATS.join(",")).split(",").filter(k => CATS.includes(k));
    state.c = new Set(c);
    state.i = byId.has(p.get("i")) ? p.get("i") : null;
  }
  function writeHash() {
    const p = new URLSearchParams();
    if (state.v !== "space") p.set("v", state.v);
    if (state.x !== "weight") p.set("x", state.x);
    if (state.y !== "warm") p.set("y", state.y);
    if (state.c.size !== CATS.length) p.set("c", [...state.c].join(","));
    if (state.i) p.set("i", state.i);
    const h = p.toString().replace(/%2C/g, ",");
    if (h !== location.hash.slice(1)) history.replaceState(null, "", h ? "#" + h : location.pathname);
  }
  function set(patch) {
    if ("x" in patch || "y" in patch) zoom = null;
    Object.assign(state, patch); writeHash(); render();
  }

  /* ---------- controls ---------- */
  d3.select("#views").selectAll("button").on("click", function () { set({ v: this.dataset.v }); });
  const catButtons = d3.select("#cats").selectAll("button").data(CATS).join("button")
    .attr("aria-pressed", "true")
    .html(c => `<svg width="14" height="14" viewBox="-7 -7 14 14" aria-hidden="true"><path d="${glyph(c, 70)}"/></svg>${CAT_NAME[c]}`)
    .on("click", (e, c) => { const s = new Set(state.c); s.has(c) ? s.delete(c) : s.add(c); set({ c: s }); });
  for (const id of ["x-axis", "y-axis"]) {
    const sel = d3.select("#" + id);
    const groups = [["Scales", ["weight", "warm", "pc1", "pc2"]], ["Descriptors", DESC.filter(d => d !== "weight")]];
    sel.selectAll("optgroup").data(groups).join("optgroup").attr("label", g => g[0])
      .selectAll("option").data(g => g[1]).join("option").attr("value", k => k).text(k => AXES[k].label);
    sel.on("change", function () { set({ [id[0]]: this.value }); });
  }
  d3.select("#names").selectAll("option").data(items).join("option").attr("value", d => d.name);
  d3.select("#search").on("change", function () {
    const q = this.value.trim().toLowerCase(); if (!q) return;
    const hit = items.find(d => d.name.toLowerCase() === q) || items.find(d => d.name.toLowerCase().includes(q));
    if (hit) { const c = new Set(state.c); c.add(hit.cat); set({ i: hit.id, c }); this.value = ""; }
  });
  d3.select("#reset").on("click", () => { zoom = null; render(); });

  /* ---------- tooltip ---------- */
  const tip = d3.select("#tip");
  function showTip(e, d) {
    tip.attr("hidden", null).html(`${d.name}<span>${CAT_ONE[d.cat]}, ${d.group}</span>`)
      .style("left", Math.min(e.clientX + 14, innerWidth - 270) + "px").style("top", e.clientY + 14 + "px");
  }
  const hideTip = () => tip.attr("hidden", true);

  /* ---------- scatter ---------- */
  const W = 900, H = 620, M = { t: 16, r: 22, b: 58, l: 62 };
  const svg = d3.select("#plot");
  svg.append("clipPath").attr("id", "clip").append("rect").attr("x", M.l).attr("y", M.t).attr("width", W - M.l - M.r).attr("height", H - M.t - M.b);
  const gGrid = svg.append("g").attr("class", "grid");
  const gAxis = svg.append("g");
  const gBrush = svg.append("g").attr("class", "brush");
  const gLinks = svg.append("g").attr("clip-path", "url(#clip)");
  const gPts = svg.append("g").attr("clip-path", "url(#clip)");
  const gLabels = svg.append("g");
  const brush = d3.brush().extent([[M.l, M.t], [W - M.r, H - M.b]]).on("end", brushed);
  gBrush.call(brush);
  let sx, sy;
  function brushed(e) {
    if (!e.selection || !e.sourceEvent) return;
    const [[x0, y0], [x1, y1]] = e.selection;
    gBrush.call(brush.move, null);
    if (x1 - x0 < 8 || y1 - y0 < 8) return;
    zoom = { x: [sx.invert(x0), sx.invert(x1)], y: [sy.invert(y1), sy.invert(y0)] };
    render();
  }
  // Whole-number scores pile up, so each item gets a fixed offset from its name.
  function jitter(id, salt) {
    let h = 2166136261;
    for (const ch of salt + id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    return ((h >>> 0) / 4294967295 - 0.5) * 0.56;
  }
  function drawSpace() {
    const ax = AXES[state.x], ay = AXES[state.y];
    const shown = items.filter(d => state.c.has(d.cat) && ax.get(d) != null && ay.get(d) != null);
    sx = d3.scaleLinear(zoom ? zoom.x : ax.domain, [M.l, W - M.r]);
    sy = d3.scaleLinear(zoom ? zoom.y : ay.domain, [H - M.b, M.t]);
    const px = d => sx(ax.get(d) + (ax.whole ? jitter(d.id, "x") : 0));
    const py = d => sy(ay.get(d) + (ay.whole ? jitter(d.id, "y") : 0));
    const ticks = (s, a) => a.whole && !zoom ? d3.range(0, 6) : s.ticks(6);

    gGrid.selectAll("line.gx").data(ticks(sx, ax)).join("line").attr("class", "gx")
      .attr("x1", sx).attr("x2", sx).attr("y1", M.t).attr("y2", H - M.b);
    gGrid.selectAll("line.gy").data(ticks(sy, ay)).join("line").attr("class", "gy")
      .attr("y1", sy).attr("y2", sy).attr("x1", M.l).attr("x2", W - M.r);
    gAxis.selectAll("*").remove();
    gAxis.selectAll("text.tx").data(ticks(sx, ax)).join("text").attr("class", "tick tx").attr("text-anchor", "middle")
      .attr("x", sx).attr("y", H - M.b + 16).text(d => d);
    gAxis.selectAll("text.ty").data(ticks(sy, ay)).join("text").attr("class", "tick ty").attr("text-anchor", "end")
      .attr("x", M.l - 8).attr("y", d => sy(d) + 4).text(d => d);
    gAxis.append("text").attr("class", "axis-name").attr("text-anchor", "middle").attr("x", (M.l + W - M.r) / 2).attr("y", H - 10).text(ax.label);
    gAxis.append("text").attr("class", "end").attr("x", M.l).attr("y", H - 22).text(ax.low);
    gAxis.append("text").attr("class", "end").attr("text-anchor", "end").attr("x", W - M.r).attr("y", H - 22).text(ax.high);
    gAxis.append("text").attr("class", "axis-name").attr("text-anchor", "middle")
      .attr("transform", `translate(16,${(M.t + H - M.b) / 2}) rotate(-90)`).text(ay.label);
    gAxis.append("text").attr("class", "end").attr("transform", `translate(34,${H - M.b}) rotate(-90)`).text(ay.low);
    gAxis.append("text").attr("class", "end").attr("text-anchor", "end").attr("transform", `translate(34,${M.t}) rotate(-90)`).text(ay.high);

    const sel = state.i ? byId.get(state.i) : null;
    const near = new Set(sel ? Object.values(sel.near).flat().map(n => n.id) : []);
    const vis = new Set(shown.map(d => d.id));
    gLinks.selectAll("line").data(sel && vis.has(sel.id) ? [...near].filter(id => vis.has(id)).map(id => byId.get(id)) : [], d => d.id)
      .join("line").attr("class", "link").attr("x1", px(sel || shown[0] || items[0])).attr("y1", py(sel || shown[0] || items[0]))
      .attr("x2", px).attr("y2", py);

    gPts.selectAll("g.pt").data(shown, d => d.id).join(enter => {
      const g = enter.append("g").attr("class", "pt").attr("tabindex", 0).attr("role", "button");
      g.append("path");
      return g;
    })
      .attr("aria-label", d => `${d.name}, ${CAT_ONE[d.cat]}`)
      .attr("class", d => "pt" + (sel ? (d.id === sel.id ? " sel" : near.has(d.id) ? " near" : " dim") : ""))
      .attr("transform", d => `translate(${px(d)},${py(d)})`)
      .on("click", (e, d) => set({ i: d.id }))
      .on("keydown", (e, d) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); set({ i: d.id }); } })
      .on("mousemove", showTip).on("mouseleave", hideTip)
      .select("path").attr("d", d => glyph(d.cat, sel && d.id === sel.id ? 170 : 95));
    gPts.selectAll("g.sel").raise();

    // Names for the selection and its neighbours, kept inside the plot and off each other.
    const inside = d => px(d) >= M.l && px(d) <= W - M.r && py(d) >= M.t && py(d) <= H - M.b;
    const named = sel ? [sel, ...[...near].map(id => byId.get(id))].filter(d => vis.has(d.id) && inside(d)) : [];
    const placed = [];
    const spots = named.map(d => {
      const w = d.name.length * 6 + 6, right = px(d) + 10 + w < W - M.r;
      let x = right ? px(d) + 10 : px(d) - 10 - w, y = py(d) + 4;
      for (let n = 0; n < 12 && placed.some(p => Math.abs(p.y - y) < 13 && x < p.x + p.w && p.x < x + w); n++) y += 13;
      placed.push({ x, y, w });
      return { d, x, y };
    });
    gLabels.selectAll("g").data(spots, s => s.d.id).join(enter => { const g = enter.append("g"); g.append("text"); return g; })
      .attr("class", s => "pt" + (s.d.id === sel.id ? " sel" : "")).style("pointer-events", "none")
      .select("text").attr("x", s => s.x).attr("y", s => s.y).text(s => s.d.name);

    d3.select("#reset").attr("hidden", zoom ? null : true);
    const hiddenPerfume = state.c.has("perfume") && (!ax.perfume || !ay.perfume);
    const offScreen = sel && !vis.has(sel.id);
    d3.select("#plot-note").text([
      "Drag a box to zoom. Click a point to open its card and draw lines to its three nearest items in each other category.",
      ax.whole || ay.whole ? "Scores are whole numbers, so points on a descriptor axis are spread slightly to keep them apart." : "",
      hiddenPerfume ? "Perfume is hidden here because it has no sweet, bitter, or acid score." : "",
      offScreen ? `${sel.name} is not drawn with the current categories or axes.` : "",
    ].filter(Boolean).join(" "));
  }

  /* ---------- cocktail tree ---------- */
  function drawTree() {
    const svgT = d3.select("#tree"); svgT.selectAll("*").remove();
    const root = d3.hierarchy({ name: "Cocktails", children: data.families.map(f => ({ ...f, name: f.id,
      children: items.filter(d => d.cat === "cocktail" && d.group === f.id) })) });
    d3.tree().size([720, 520]).separation((a, b) => a.parent === b.parent ? 1 : 1.6)(root);
    const X = d => d.depth === 0 ? 20 : d.depth === 1 ? 190 : 560, Y = d => d.x + 20;
    svgT.append("g").selectAll("path").data(root.links()).join("path").attr("class", "branch")
      .attr("d", l => { const x0 = X(l.source) + (l.source.depth ? 215 : 82), x1 = X(l.target) - 10, m = (x0 + x1) / 2;
        return `M${x0},${Y(l.source)}C${m},${Y(l.source)} ${m},${Y(l.target)} ${x1},${Y(l.target)}`; });
    svgT.append("g").attr("class", "root").append("text").attr("x", X(root)).attr("y", Y(root) + 5).text("Cocktails");
    const fam = svgT.append("g").selectAll("g").data(root.children).join("g").attr("class", "fam")
      .attr("transform", d => `translate(${X(d)},${Y(d)})`);
    fam.append("text").attr("class", "name").attr("y", -2).text(d => d.data.id[0].toUpperCase() + d.data.id.slice(1));
    fam.append("text").attr("class", "tpl").attr("y", 14).text(d => d.data.template);
    fam.append("title").text(d => d.data.note);
    const leaf = svgT.append("g").selectAll("g").data(root.leaves()).join("g")
      .attr("class", d => "leaf" + (d.data.id === state.i ? " sel" : "")).attr("tabindex", 0).attr("role", "button")
      .attr("transform", d => `translate(${X(d)},${Y(d)})`)
      .on("click", (e, d) => set({ i: d.data.id }))
      .on("keydown", (e, d) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); set({ i: d.data.id }); } });
    leaf.append("path").attr("d", glyph("cocktail", 45));
    leaf.append("text").attr("x", 11).attr("y", 4.5).text(d => d.data.name);
    leaf.append("title").text(d => d.data.summary);
  }

  /* ---------- card ---------- */
  function radar(it) {
    const keys = DESC.filter((d, i) => it.scores[i] != null), n = keys.length, R = 92, cx = 176, cy = 132;
    const pt = (k, v) => { const a = -Math.PI / 2 + 2 * Math.PI * k / n; return [cx + Math.cos(a) * R * v / 5, cy + Math.sin(a) * R * v / 5]; };
    const val = k => it.scores[DESC.indexOf(keys[k])];
    let s = `<svg class="radar" viewBox="0 0 352 264" role="img" aria-label="${keys.map((d, k) => d + " " + val(k)).join(", ")}">`;
    for (let r = 1; r <= 5; r++) s += `<polygon class="ring" points="${keys.map((_, k) => pt(k, r).join(",")).join(" ")}"/>`;
    keys.forEach((d, k) => {
      const [x, y] = pt(k, 5), [lx, ly] = pt(k, 6.1);
      const anchor = Math.abs(lx - cx) < 8 ? "middle" : lx > cx ? "start" : "end";
      s += `<line class="spoke" x1="${cx}" y1="${cy}" x2="${x}" y2="${y}"/>`;
      s += `<text class="${val(k) >= 4 ? "hi" : ""}" x="${lx}" y="${ly + 4}" text-anchor="${anchor}">${d} ${val(k)}</text>`;
    });
    s += `<polygon class="shape" points="${keys.map((_, k) => pt(k, val(k)).join(",")).join(" ")}"/>`;
    keys.forEach((_, k) => { const [x, y] = pt(k, val(k)); s += `<circle class="dot" cx="${x}" cy="${y}" r="2.4"/>`; });
    return s + "</svg>";
  }
  const esc = t => t.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function why(n) {
    return n.shared.length ? `Both score 3 or more on ${list(n.shared)}.`
      : "No descriptor is strong in both. They are close because both score low on most.";
  }
  function drawCard() {
    const card = d3.select("#card"), it = state.i ? byId.get(state.i) : null;
    if (!it) {
      card.html(`<p class="empty">Click a point, or type a name in the box above, to see its twelve scores and the nearest wine, coffee, cocktail, and perfume.</p>
        <h3>Shapes</h3>${CATS.map(c => `<p class="small"><svg width="14" height="14" viewBox="-7 -7 14 14" style="display:inline;width:14px;vertical-align:-2px"><path d="${glyph(c, 70)}"/></svg> ${CAT_NAME[c]}</p>`).join("")}`);
      return;
    }
    const related = items.filter(d => d.cat === it.cat && d.group === it.group && d.id !== it.id);
    let h = `<button class="close" aria-label="Close card">Close</button><h2>${esc(it.name)}</h2>
      <p class="meta">${CAT_ONE[it.cat][0].toUpperCase() + CAT_ONE[it.cat].slice(1)} · ${esc(it.group)}</p><p>${esc(it.summary)}</p>${radar(it)}`;
    if (it.cat === "perfume") h += `<p class="small">Perfume has no sweet, bitter, or acid score.</p>`;
    h += `<h3>Nearest in the other categories</h3>`;
    for (const c of CATS) {
      if (c === it.cat) continue;
      for (const n of it.near[c]) {
        const o = byId.get(n.id);
        h += `<div class="item"><p class="head"><a data-go="${o.id}">${esc(o.name)}</a> <span>${CAT_ONE[c]} · distance ${n.d.toFixed(2)}</span></p><p class="body">${why(n)}</p></div>`;
      }
    }
    h += `<h3>Details</h3><dl>${it.details.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>`;
    if (related.length) h += `<h3>Same ${GROUP_WORD[it.cat]}</h3><p>${related.map(o => `<a data-go="${o.id}">${esc(o.name)}</a>`).join(", ")}</p>`;
    card.html(h);
    card.select(".close").on("click", () => set({ i: null }));
    card.selectAll("a[data-go]").attr("tabindex", 0).attr("role", "link")
      .on("click", function () { go(this.dataset.go); })
      .on("keydown", function (e) { if (e.key === "Enter") go(this.dataset.go); });
    card.node().scrollTop = 0;
  }
  function go(id) { const c = new Set(state.c); c.add(byId.get(id).cat); set({ i: id, c }); }

  /* ---------- render ---------- */
  function render() {
    d3.select("#views").selectAll("button").classed("on", function () { return this.dataset.v === state.v; });
    catButtons.classed("on", c => state.c.has(c)).attr("aria-pressed", c => state.c.has(c));
    d3.select("#x-axis").property("value", state.x); d3.select("#y-axis").property("value", state.y);
    d3.select("#view-space").attr("hidden", state.v === "space" ? null : true);
    d3.select("#view-tree").attr("hidden", state.v === "tree" ? null : true);
    if (state.v === "space") drawSpace(); else drawTree();
    drawCard();
  }
  addEventListener("hashchange", () => { readHash(); render(); });
  readHash(); render();
})();
