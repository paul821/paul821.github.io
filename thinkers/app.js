(async function () {
  "use strict";

  // ---------- load, and tolerate anything that is absent ----------
  const arr = v => (Array.isArray(v) ? v : []);
  const str = v => (v === null || v === undefined ? "" : String(v));
  const obj = v => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
  const num = v => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const $ = id => document.getElementById(id);
  const load = n => fetch(`data/${n}.json`).then(r => (r && r.ok ? r.json() : null)).catch(() => null);

  const [QS0, TH0, POS0, EDGES0, CHECKS0] = await Promise.all(["questions", "thinkers", "positions", "edges", "checks"].map(load));
  const TH = obj(TH0);
  const FIELD = { phil: "philosophy", psych: "psychology", both: "philosophy and psychology" };

  const QS = arr(QS0).filter(q => q && q.id).map(q => ({
    id: str(q.id), text: str(q.text) || str(q.id), note: str(q.note),
    answers: arr(q.answers).filter(a => a && a.id).map(a => ({ id: str(a.id), label: str(a.label) || str(a.id), desc: str(a.desc) })),
  }));
  const thinkers = arr(TH.thinkers).filter(t => t && t.id).map(t => {
    const name = str(t.name) || str(t.id);
    return {
      id: str(t.id), name, short: str(t.short) || name.split(" ").pop(),
      born: num(t.born), died: num(t.died), approx: !!t.approx,
      school: str(t.school), field: FIELD[t.field] ? t.field : "phil", tradition: str(t.tradition) || "other",
      summary: str(t.summary), works: arr(t.works).filter(w => w && w.title), dates: obj(t.dates),
      idea: t.idea && str(obj(t.idea).text) ? t.idea : null, terms: arr(t.terms).filter(k => k && k.term),
      first: str(t.first), quotes: arr(t.quotes).filter(q => q && q.text),
    };
  });
  if (!thinkers.length) {
    $("card").innerHTML = `<div class="empty"><p>The data files did not load, so there is nothing to show. Open the page through a web server and check that the folder <code>data/</code> sits next to it.</p></div>`;
    return;
  }

  const schoolLabel = new Map(arr(TH.schools).filter(s => s && s.id).map(s => [str(s.id), str(s.label) || str(s.id)]));
  const school = t => schoolLabel.get(t.school) || t.school || "No school recorded";
  const byId = new Map(thinkers.map(t => [t.id, t]));
  const qById = new Map(QS.map(q => [q.id, q]));
  const POS = arr(POS0).filter(p => p && byId.has(p.t) && qById.has(p.q) && p.a);
  const pos = new Map(thinkers.map(t => [t.id, new Map()]));
  POS.forEach(p => pos.get(p.t).set(p.q, p));
  const RELS = [["taught", "Taught"], ["influenced", "Influenced"], ["argued", "Argued against"]];
  const relIds = RELS.map(r => r[0]);
  const EDGES = arr(EDGES0).filter(e => e && byId.has(e.s) && byId.has(e.t) && e.s !== e.t && relIds.includes(e.rel));
  const answerLabel = (q, a) => {
    const hit = qById.has(q) ? qById.get(q).answers.find(x => x.id === a) : null;
    return hit ? hit.label : str(a);
  };

  const TRAD_LABEL = {
    ancient: "Greek and Roman", asian: "Asian traditions", medieval: "Medieval", "early-modern": "Early modern",
    nineteenth: "Nineteenth century", analytic: "Analytic and pragmatist", continental: "Continental",
    psychology: "Psychology", other: "Other",
  };
  const traditions = [...new Set([...arr(TH.traditions).map(str), ...thinkers.map(t => t.tradition)])]
    .filter(id => thinkers.some(t => t.tradition === id));
  const tradLabel = id => TRAD_LABEL[id] || (id.charAt(0).toUpperCase() + id.slice(1).replace(/-/g, " "));

  const STOP_AT = 5;   // the tree stops asking when this many thinkers remain
  const SKIP = "-";
  const VIEWS = ["network", "tree", "sources"];

  // ---------- sources and check labels ----------
  const okUrl = u => /^https?:\/\/[^\s"'<>]+$/i.test(str(u));
  const isSourced = x => !!x && x.check === "sourced" && okUrl(x.url);
  const SITES = [
    [/(^|\.)plato\.stanford\.edu$/, "Stanford Encyclopedia of Philosophy", "SEP"],
    [/(^|\.)iep\.utm\.edu$/, "Internet Encyclopedia of Philosophy", "IEP"],
    [/(^|\.)gutenberg\.org$/, "Project Gutenberg", "Gutenberg"],
    [/(^|\.)wikisource\.org$/, "Wikisource", "Wikisource"],
    [/(^|\.)perseus\.tufts\.edu$/, "Perseus Digital Library", "Perseus"],
    [/(^|\.)wikipedia\.org$/, "Wikipedia", "Wikipedia"],
    [/(^|\.)apa\.org$/, "American Psychological Association", "APA"],
  ];
  function site(url) {
    let host = "";
    try { host = new URL(url).hostname.replace(/^www\./, ""); } catch (e) { host = ""; }
    const hit = SITES.find(s => s[0].test(host));
    return hit ? { host, name: hit[1], short: hit[2] } : { host, name: host || "Unknown site", short: host || "source" };
  }
  function pagePath(url) {
    try {
      const u = new URL(url);
      let path = u.pathname + u.search;
      try { path = decodeURIComponent(path); } catch (e) { /* keep the raw path */ }
      return path.length > 1 ? path : u.hostname;
    } catch (e) { return str(url); }
  }
  const UNV = `<span class="unv" title="Nobody has checked this line against a fetched page">unverified</span>`;
  // The small source link of a line, or the unverified label.
  function src(x) {
    if (!isSourced(x)) return UNV;
    const s = site(x.url), loc = str(x.loc);
    return `<a class="src" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer" title="${esc(s.name)}${loc ? ", " + esc(loc) : ""}">${esc(s.short)}${loc ? ", " + esc(loc) : ""}</a>`;
  }
  function quoteHtml(q) {
    if (!q || !str(q.text)) return "";
    const tr = str(q.translation);
    const by = !tr ? "" : /^original/i.test(tr) ? `${esc(tr.charAt(0).toUpperCase() + tr.slice(1))}.` : `Translation: ${esc(tr)}.`;
    const link = okUrl(q.url) ? src({ check: "sourced", url: q.url, loc: q.loc }) : UNV;
    return `<blockquote class="quote"><p>&ldquo;${esc(q.text)}&rdquo;</p>
      <footer>${esc(q.work)}${q.work ? ". " : ""}${by} ${link}</footer></blockquote>`;
  }

  // Every line that carries a check label, with the thinkers it belongs to.
  const KIND_WORD = {
    dates: ["date line", "date lines"], works: ["work", "works"], positions: ["position", "positions"],
    links: ["link", "links"], ideas: ["core idea", "core ideas"], terms: ["key term", "key terms"],
    quotations: ["quotation", "quotations"],
  };
  const LINES = [];
  const addLine = (kind, x, who) => LINES.push({ kind, ok: isSourced(x), url: isSourced(x) ? str(x.url) : "", who });
  const addQuote = (q, who) => { if (q && str(q.text)) addLine("quotations", { check: "sourced", url: q.url }, who); };
  thinkers.forEach(t => {
    addLine("dates", t.dates, [t.id]);
    if (t.idea) addLine("ideas", t.idea, [t.id]);
    t.terms.forEach(k => addLine("terms", k, [t.id]));
    t.works.forEach(w => addLine("works", w, [t.id]));
    t.quotes.forEach(q => addQuote(q, [t.id]));
  });
  POS.forEach(p => { addLine("positions", p, [p.t]); addQuote(p.quote, [p.t]); });
  EDGES.forEach(e => { addLine("links", e, [e.s, e.t]); addQuote(e.quote, [e.s, e.t]); });
  const countKind = (kind, ok) => LINES.filter(l => (!kind || l.kind === kind) && (ok === undefined || l.ok === ok)).length;
  const plural = (n, kind) => `${n} ${KIND_WORD[kind][n === 1 ? 0 : 1]}`;

  // How many of a thinker's positions are sourced.
  function sourcedOf(t) {
    const ps = [...pos.get(t.id).values()];
    return { n: ps.length, s: ps.filter(isSourced).length };
  }
  const sourcedText = t => {
    const c = sourcedOf(t);
    if (!c.n) return "No position is recorded.";
    return c.s === c.n ? `${c.n === 1 ? "The one recorded position is" : `All ${c.n} recorded positions are`} sourced.`
      : `${c.s} of ${c.n} recorded ${c.n === 1 ? "position is" : "positions are"} sourced.`;
  };

  // ---------- state, kept in the address bar ----------
  const state = {
    view: "network", path: [], thinker: null, more: false, mark: false,
    trads: null,   // null means every tradition, otherwise a Set of the ones shown
    rels: null,    // null means every kind of link
    zoom: { k: 1, fx: 0.5, fy: 0.5 },
    sf: "",        // the filter of the Sources view
  };
  const subset = (raw, all) => {
    const on = str(raw).split(",").filter(v => all.includes(v));
    return on.length && on.length < all.length ? new Set(on) : null;
  };

  function readHash() {
    const h = new URLSearchParams(location.hash.slice(1));
    state.view = VIEWS.includes(h.get("v")) ? h.get("v") : "network";
    state.path = str(h.get("p")).split(",").filter(Boolean).map(s => {
      const [q, a] = s.split(".");
      return { q, a };
    }).filter(s => qById.has(s.q) && (s.a === SKIP || qById.get(s.q).answers.some(x => x.id === s.a)));
    state.thinker = byId.has(h.get("t")) ? h.get("t") : null;
    state.more = h.get("m") === "1";
    state.mark = h.get("k") === "1";
    state.trads = subset(h.get("tr"), traditions);
    state.rels = subset(h.get("rel"), relIds);
    const z = str(h.get("z")).split("_").map(Number);
    const in01 = v => Number.isFinite(v) && v >= 0 && v <= 1;
    state.zoom = z.length === 3 && Number.isFinite(z[0]) && z[0] > 1 && in01(z[1]) && in01(z[2])
      ? { k: Math.min(MAX_K, z[0]), fx: z[1], fy: z[2] } : { k: 1, fx: 0.5, fy: 0.5 };
    state.sf = str(h.get("sf"));
  }
  function writeHash() {
    const h = new URLSearchParams();
    if (state.view !== "network") h.set("v", state.view);
    if (state.path.length) h.set("p", state.path.map(s => `${s.q}.${s.a}`).join(","));
    if (state.thinker) h.set("t", state.thinker);
    if (state.more) h.set("m", "1");
    if (state.mark) h.set("k", "1");
    if (state.trads) h.set("tr", traditions.filter(id => state.trads.has(id)).join(","));
    if (state.rels) h.set("rel", relIds.filter(id => state.rels.has(id)).join(","));
    if (state.zoom.k > 1.005) h.set("z", [state.zoom.k.toFixed(2), state.zoom.fx.toFixed(3), state.zoom.fy.toFixed(3)].join("_"));
    if (state.sf) h.set("sf", state.sf);
    const next = "#" + h.toString().replace(/%2C/g, ",");
    if (next !== location.hash) history.replaceState(null, "", next === "#" ? location.pathname + location.search : next);
  }
  function set(patch) { Object.assign(state, patch); writeHash(); render(); }

  // ---------- the tree ----------
  const answered = () => state.path.filter(s => s.a !== SKIP);

  // A thinker survives when no recorded position contradicts an answer.
  function survivors() {
    const given = answered();
    return thinkers.filter(t => given.every(s => {
      const p = pos.get(t.id).get(s.q);
      return !p || p.a === s.a;
    }));
  }

  // Expected number of thinkers left after asking q, taking each answer as likely as the
  // share of positioned thinkers who give it. Thinkers without a position stay in every branch.
  function nextQuestion(cands, asked) {
    let best = null;
    for (const q of QS) {
      if (asked.has(q.id)) continue;
      const counts = new Map();
      let withPos = 0;
      for (const t of cands) {
        const p = pos.get(t.id).get(q.id);
        if (p) { counts.set(p.a, (counts.get(p.a) || 0) + 1); withPos++; }
      }
      if (counts.size < 2) continue;
      const none = cands.length - withPos;
      let expected = 0;
      for (const c of counts.values()) expected += (c / withPos) * (c + none);
      if (!best || expected < best.expected - 1e-9 ||
          (Math.abs(expected - best.expected) < 1e-9 && withPos > best.withPos)) {
        best = { q, expected, withPos };
      }
    }
    return best ? best.q : null;
  }

  function treeStatus() {
    const left = survivors();
    const asked = new Set(state.path.map(s => s.q));
    const forSurvivors = nextQuestion(left, asked);
    const forAll = nextQuestion(thinkers, asked);
    let q = null;
    if (state.more) q = forSurvivors || forAll;
    else if (left.length > STOP_AT) q = forSurvivors;
    return { left, q, canContinue: !q && !!(forSurvivors || forAll) };
  }

  // Agreement over every question answered so far, for one thinker.
  function tally(t) {
    const agree = [], differ = [];
    for (const s of answered()) {
      const p = pos.get(t.id).get(s.q);
      if (!p) continue;
      (p.a === s.a ? agree : differ).push({ q: s.q, theirs: p.a, yours: s.a });
    }
    return { t, agree, differ, net: agree.length - differ.length };
  }
  function ranking() {
    return thinkers.map(tally).sort((a, b) =>
      b.net - a.net || a.differ.length - b.differ.length || b.agree.length - a.agree.length ||
      a.t.name.localeCompare(b.t.name));
  }

  // ---------- the time axis ----------
  // The axis is cut at fixed years. Each stretch gets width in proportion to the number of
  // thinkers born in it plus a small floor, so a crowded century spreads out and an empty one
  // shrinks. The rule is a function of the roster alone.
  const placed = thinkers.filter(t => t.born !== null);
  const CUTS = [-800, -600, -400, -200, 1, 200, 400, 600, 800, 1000, 1200, 1400, 1500, 1600, 1700,
                1750, 1800, 1850, 1900, 1950, 2000, 2050];
  const FLOOR = 1.5;   // the width of an empty stretch, in thinkers
  const bornMin = placed.length ? Math.min(...placed.map(t => t.born)) : 1800;
  const bornMax = placed.length ? Math.max(...placed.map(t => t.born)) : 1900;
  const cuts = CUTS.slice();
  while (cuts[0] > bornMin) cuts.unshift(cuts[0] - 200);
  while (cuts[cuts.length - 1] <= bornMax) cuts.push(cuts[cuts.length - 1] + 50);
  while (cuts.length > 2 && cuts[1] <= bornMin) cuts.shift();
  while (cuts.length > 2 && cuts[cuts.length - 2] > bornMax) cuts.pop();
  const segs = cuts.slice(0, -1).map((a, i) => {
    const b = cuts[i + 1];
    return { a, b, n: placed.filter(t => t.born >= a && t.born < b).length };
  });
  const weightSum = segs.reduce((s, g) => s + g.n + FLOOR, 0);
  let acc = 0;
  segs.forEach(g => { g.f0 = acc / weightSum; acc += g.n + FLOOR; g.f1 = acc / weightSum; });
  // The fraction of the axis, from 0 to 1, at which a year falls.
  function yearFrac(y) {
    const g = segs.find(s => y < s.b) || segs[segs.length - 1];
    const f = (y - g.a) / (g.b - g.a);
    return g.f0 + Math.max(0, Math.min(1, f)) * (g.f1 - g.f0);
  }
  const yearLabel = y => (y < 0 ? `${-y} BCE` : y < 1000 ? `${y} CE` : `${y}`);
  function scaleNote() {
    const perYear = g => (g.f1 - g.f0) / (g.b - g.a);
    const wide = segs.reduce((a, b) => (perYear(b) > perYear(a) ? b : a));
    const thin = segs.reduce((a, b) => (perYear(b) < perYear(a) ? b : a));
    const ratio = perYear(wide) / perYear(thin);
    const span = g => `${yearLabel(g.a)} and ${yearLabel(g.b)}`;
    const many = ratio >= 10 ? Math.round(ratio) : Math.round(ratio * 10) / 10;
    return `Birth year runs left to right, and each band holds one tradition. The time scale changes at every tick. ` +
      `Each stretch between two ticks gets width in proportion to the number of thinkers born in it, so that crowded ` +
      `periods have room` + (ratio > 1.05
        ? `: a year between ${span(wide)} is ${many} times as wide as a year between ${span(thin)}.` : `.`);
  }

  // ---------- network layout (a fixed function of the data and the width) ----------
  const MAX_K = 16, TOP = 30, BOTTOM = 8, RIGHT = 14, LANE = 16, PAD = 11, DOT_GAP = 13;
  const priority = new Map(thinkers.map(t => [t.id, pos.get(t.id).size]));
  EDGES.forEach(e => { priority.set(e.s, priority.get(e.s) + 2); priority.set(e.t, priority.get(e.t) + 2); });
  const byPriority = [...placed].sort((a, b) => priority.get(b.id) - priority.get(a.id) || a.name.localeCompare(b.name));
  const labelWidth = t => 4 + t.short.length * 6.2;

  let W = 1000, H = 400, X0 = 132, X1 = 986, Y0 = TOP, Y1 = 392, bands = [];
  let T = { k: 1, x: 0, y: 0 };   // the zoom transform: screen = T.k * world + (T.x, T.y)
  const sx = v => T.k * v + T.x, sy = v => T.k * v + T.y;

  function layout(width) {
    W = Math.max(320, Math.round(width));
    X0 = W < 640 ? 86 : 132;
    X1 = W - RIGHT;
    placed.forEach(t => { t.x = X0 + 8 + yearFrac(t.born) * (X1 - X0 - 16); });
    bands = [];
    let y = TOP;
    for (const id of traditions) {
      const members = placed.filter(t => t.tradition === id).sort((a, b) => a.born - b.born || a.name.localeCompare(b.name));
      const laneEnd = [];
      for (const t of members) {
        let lane = laneEnd.findIndex(end => end + DOT_GAP <= t.x);
        if (lane < 0) lane = laneEnd.length;
        laneEnd[lane] = t.x;
        t.lane = lane;
      }
      const height = Math.max(40, Math.max(1, laneEnd.length) * LANE + 2 * PAD);
      const lanesHeight = Math.max(1, laneEnd.length) * LANE;
      members.forEach(t => { t.y = y + (height - lanesHeight) / 2 + t.lane * LANE + LANE / 2; });
      bands.push({ id, label: tradLabel(id), n: thinkers.filter(t => t.tradition === id).length, y, height });
      y += height;
    }
    Y0 = TOP; Y1 = y; H = y + BOTTOM;
  }

  // Keep the plot covered: no zoom below 1, no pan past an edge.
  function clamp(k, x, y) {
    k = Math.max(1, Math.min(MAX_K, k));
    return { k, x: Math.min(X0 * (1 - k), Math.max(X1 * (1 - k), x)), y: Math.min(Y0 * (1 - k), Math.max(Y1 * (1 - k), y)) };
  }
  const centerX = () => (X0 + X1) / 2, centerY = () => (Y0 + Y1) / 2;
  // The transform that puts the world point (wx, wy) at the middle of the plot at scale k.
  const centered = (k, wx, wy) => clamp(k, centerX() - Math.max(1, Math.min(MAX_K, k)) * wx, centerY() - Math.max(1, Math.min(MAX_K, k)) * wy);
  const fromState = () => centered(state.zoom.k, X0 + state.zoom.fx * (X1 - X0), Y0 + state.zoom.fy * (Y1 - Y0));
  function toState() {
    if (T.k <= 1.005) { state.zoom = { k: 1, fx: 0.5, fy: 0.5 }; return; }
    const in01 = v => Math.max(0, Math.min(1, v));
    state.zoom = {
      k: T.k,
      fx: in01(((centerX() - T.x) / T.k - X0) / (X1 - X0)),
      fy: in01(((centerY() - T.y) / T.k - Y0) / (Y1 - Y0)),
    };
  }

  const svg = d3.select("#net");
  const svgNode = $("net");
  const defs = svg.append("defs");
  const clipPlot = defs.append("clipPath").attr("id", "clip-plot").append("rect");
  const clipRows = defs.append("clipPath").attr("id", "clip-rows").append("rect");
  const clipTicks = defs.append("clipPath").attr("id", "clip-ticks").append("rect");
  const gBands = svg.append("g").attr("clip-path", "url(#clip-rows)");
  const gTicks = svg.append("g").attr("clip-path", "url(#clip-ticks)");
  const gPlot = svg.append("g").attr("clip-path", "url(#clip-plot)");
  const gEdges = gPlot.append("g"), gNodes = gPlot.append("g");
  let bandSel = gBands.selectAll("g"), tickSel = gTicks.selectAll("g");
  let hover = null;

  const edgeSel = gEdges.selectAll("path").data(EDGES.filter(e => byId.get(e.s).born !== null && byId.get(e.t).born !== null))
    .join("path").attr("class", d => `edge ${d.rel}`);
  const nodeSel = gNodes.selectAll("g").data(placed).join("g")
    .attr("class", d => `node ${d.field}`)
    .attr("tabindex", 0).attr("role", "button")
    .attr("aria-label", d => `${d.name}, ${years(d)}`)
    .on("click", (ev, d) => set({ thinker: d.id }))
    .on("keydown", (ev, d) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); set({ thinker: d.id }); } })
    .on("mouseenter", (ev, d) => { hover = d.id; paintNetwork(); })
    .on("mouseleave", () => { hover = null; paintNetwork(); });
  nodeSel.append("circle").attr("r", 4.5);
  nodeSel.append("text").attr("y", 4).text(d => d.short);
  nodeSel.append("title").text(d => `${d.name}, ${years(d)}`);

  const zoom = d3.zoom().scaleExtent([1, MAX_K])
    .filter(ev => (ev.type === "wheel" ? ev.ctrlKey || ev.metaKey : !ev.button))
    .on("zoom", ev => {
      const t = obj(ev && ev.transform);
      if (num(t.k) === null || num(t.x) === null || num(t.y) === null) return;
      T = { k: t.k, x: t.x, y: t.y };
      position();
    })
    .on("end", () => { toState(); writeHash(); });
  svg.call(zoom).on("dblclick.zoom", null);

  // Move the view to a transform, through d3 so that its own record stays in step.
  function applyTransform(t, animate) {
    const target = d3.zoomIdentity.translate(t.x, t.y).scale(t.k);
    (animate ? svg.transition().duration(650) : svg).call(zoom.transform, target);
  }
  function zoomBy(factor) {
    const k = Math.max(1, Math.min(MAX_K, T.k * factor));
    applyTransform(centered(k, (centerX() - T.x) / T.k, (centerY() - T.y) / T.k), true);
  }
  function flyTo(id) {
    const t = byId.get(id);
    if (!t || t.born === null) return;
    applyTransform(centered(Math.max(T.k, 4), t.x, t.y), true);
  }
  const onScreen = t => sx(t.x) > X0 + 10 && sx(t.x) < X1 - 10 && sy(t.y) > Y0 + 6 && sy(t.y) < Y1 - 6;

  // Rebuild everything that depends on the width.
  let laidOutFor = 0;
  function buildNetwork(width) {
    layout(width);
    laidOutFor = W;
    svg.attr("viewBox", `0 0 ${W} ${H}`).attr("width", W).attr("height", H);
    clipPlot.attr("x", X0).attr("y", Y0).attr("width", X1 - X0).attr("height", Y1 - Y0);
    clipRows.attr("x", 0).attr("y", Y0).attr("width", W).attr("height", Y1 - Y0 + 1);
    clipTicks.attr("x", X0 - 20).attr("y", 0).attr("width", X1 - X0 + 20 + RIGHT).attr("height", H);
    zoom.extent([[X0, Y0], [X1, Y1]]).translateExtent([[X0, Y0], [X1, Y1]]);

    bandSel = gBands.selectAll("g").data(bands, d => d.id).join(enter => {
      const g = enter.append("g").attr("class", "band");
      g.append("rect").attr("class", "bandfill");
      g.append("line").attr("class", "rowline");
      g.append("text").attr("class", "rowlabel");
      g.append("text").attr("class", "rowcount");
      return g;
    });
    bandSel.classed("alt", (d, i) => i % 2 === 1);
    bandSel.select(".rowlabel").text(d => (W < 640 && d.label.length > 13 ? d.label.split(" ")[0] : d.label));
    bandSel.select(".rowcount").text(d => `${d.n} ${d.n === 1 ? "thinker" : "thinkers"}`);

    const xOf = y => X0 + 8 + yearFrac(y) * (X1 - X0 - 16);
    tickSel = gTicks.selectAll("g").data(cuts.map(y => ({ y, x: xOf(y) })), d => d.y).join(enter => {
      const g = enter.append("g").attr("class", "tick");
      g.append("line");
      g.append("text");
      return g;
    });
    tickSel.select("text").text(d => yearLabel(d.y)).attr("y", TOP - 10);
    tickSel.select("line").attr("y1", TOP - 5).attr("y2", Y1);

    T = fromState();
    applyTransform(T, false);
    position();
  }

  function shownThinker(t) { return !state.trads || state.trads.has(t.tradition); }
  function shownEdge(e) {
    return (!state.rels || state.rels.has(e.rel)) && shownThinker(byId.get(e.s)) && shownThinker(byId.get(e.t));
  }
  // The thinker in focus and the thinkers one visible link away.
  function focusSet() {
    const focus = hover || state.thinker;
    const f = focus ? byId.get(focus) : null;
    if (!f || f.born === null || !shownThinker(f)) return { focus: null, near: null };
    const near = new Set([focus]);
    EDGES.forEach(e => { if (shownEdge(e) && (e.s === focus || e.t === focus)) { near.add(e.s); near.add(e.t); } });
    return { focus, near };
  }
  const markedSet = () => (state.mark && answered().length ? new Set(survivors().map(t => t.id)) : null);

  // Place everything for the current transform, then decide which names fit.
  function position() {
    nodeSel.attr("transform", d => `translate(${sx(d.x).toFixed(1)},${sy(d.y).toFixed(1)})`);
    edgeSel.attr("d", d => {
      const a = byId.get(d.s), b = byId.get(d.t);
      const ax = sx(a.x), ay = sy(a.y), bx = sx(b.x), by = sy(b.y);
      const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
      const bend = Math.min(40, len * 0.16);
      const cx = (ax + bx) / 2 - (dy / len) * bend, cy = (ay + by) / 2 + (dx / len) * bend;
      return `M${ax.toFixed(1)},${ay.toFixed(1)}Q${cx.toFixed(1)},${cy.toFixed(1)} ${bx.toFixed(1)},${by.toFixed(1)}`;
    });
    bandSel.each(function (d) {
      const g = d3.select(this), top = sy(d.y), h = T.k * d.height;
      const mid = Math.max(Y0 + 14, Math.min(Y1 - 14, Math.max(top + 14, Math.min(top + h - 14, centerY()))));
      g.select(".bandfill").attr("x", 0).attr("y", top).attr("width", W).attr("height", h);
      g.select(".rowline").attr("x1", 0).attr("x2", W).attr("y1", top).attr("y2", top);
      g.select(".rowlabel").attr("x", 0).attr("y", (T.k > 1.01 ? mid : top + h / 2) - 2);
      g.select(".rowcount").attr("x", 0).attr("y", (T.k > 1.01 ? mid : top + h / 2) + 11);
    });
    let lastTick = -Infinity;
    tickSel.each(function (d) {
      const g = d3.select(this), px = sx(d.x);
      g.attr("transform", `translate(${px.toFixed(1)},0)`);
      const show = px >= X0 - 1 && px <= X1 + 1 && px - lastTick >= 46;
      if (show) lastTick = px;
      g.select("text").attr("display", show ? null : "none");
      g.classed("minor", !show);
    });
    svgNode.classList.toggle("zoomed", T.k > 1.01);
    thinLabels();
  }

  // Names by rank. A name appears when it overlaps no dot and no name already placed.
  // The thinker in focus and their links always keep their names.
  function thinLabels() {
    const { near } = focusSet();
    const marked = markedSet();
    const visible = placed.filter(t => shownThinker(t) && sx(t.x) > X0 - 40 && sx(t.x) < X1 + 40 && sy(t.y) > Y0 - 10 && sy(t.y) < Y1 + 10);
    const boxes = visible.map(t => ({ id: t.id, x0: sx(t.x) - 5.5, x1: sx(t.x) + 5.5, y0: sy(t.y) - 5.5, y1: sy(t.y) + 5.5 }));
    const hits = (b, own) => boxes.some(o => o.id !== own && b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0);
    const rank = t => (near && near.has(t.id) ? 2 : marked && marked.has(t.id) ? 1 : 0);
    const order = byPriority.filter(t => visible.includes(t)).sort((a, b) => rank(b) - rank(a));
    const labelled = new Map();
    for (const t of order) {
      const px = sx(t.x), py = sy(t.y), w = labelWidth(t);
      const right = { x0: px + 6, x1: px + 8 + w, y0: py - 7, y1: py + 7 };
      const left = { x0: px - 8 - w, x1: px - 6, y0: py - 7, y1: py + 7 };
      const fits = b => b.x1 <= X1 && b.x0 >= X0 && !hits(b, t.id);
      const forced = rank(t) === 2;
      let side = fits(right) ? "right" : fits(left) ? "left" : null;
      if (!side && forced) side = right.x1 <= X1 ? "right" : "left";
      if (!side) continue;
      labelled.set(t.id, side);
      boxes.push({ id: t.id, ...(side === "right" ? right : left) });
    }
    nodeSel.select("text")
      .attr("display", d => (labelled.has(d.id) ? null : "none"))
      .attr("x", d => (labelled.get(d.id) === "left" ? -8 : 8))
      .attr("text-anchor", d => (labelled.get(d.id) === "left" ? "end" : "start"));
  }

  function paintNetwork() {
    const { focus, near } = focusSet();
    const marked = markedSet();
    nodeSel
      .attr("display", d => (shownThinker(d) ? null : "none"))
      .classed("sel", d => d.id === state.thinker)
      .classed("mark", d => !!marked && marked.has(d.id))
      .classed("off", d => (near ? !near.has(d.id) : marked ? !marked.has(d.id) : false));
    edgeSel
      .attr("display", d => (shownEdge(d) ? null : "none"))
      .classed("on", d => !!focus && (d.s === focus || d.t === focus))
      .classed("off", d => (focus ? !(d.s === focus || d.t === focus) : !!marked));
    bandSel.classed("out", d => !!state.trads && !state.trads.has(d.id));
    thinLabels();

    $("trad-chips").querySelectorAll("button").forEach(b => {
      const on = b.dataset.id === "*" ? !state.trads : !state.trads || state.trads.has(b.dataset.id);
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    $("rel-chips").querySelectorAll("button").forEach(b => {
      const on = !state.rels || state.rels.has(b.dataset.id);
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });

    const note = $("mark-note");
    note.hidden = !marked;
    if (marked) {
      note.innerHTML = `Highlighted: the ${marked.size} thinkers whose recorded positions are consistent with your ` +
        `${answered().length} ${answered().length === 1 ? "answer" : "answers"}. <button type="button" class="plain" id="unmark">Clear</button>`;
      const un = $("unmark");
      if (un) un.onclick = () => set({ mark: false });
    }
  }

  // Filters. Clicking a chip while everything shows keeps that one alone, and clicking again adds or removes.
  function toggle(current, all, id) {
    const next = current ? new Set(current) : new Set([id]);
    if (current) { if (next.has(id)) next.delete(id); else next.add(id); }
    return next.size && next.size < all.length ? next : null;
  }
  $("trad-chips").innerHTML = `<span class="chiplabel">Traditions</span><button type="button" data-id="*">All</button>` +
    traditions.map(id => `<button type="button" data-id="${esc(id)}">${esc(tradLabel(id))}</button>`).join("");
  $("trad-chips").querySelectorAll("button").forEach(b => {
    b.onclick = () => set({ trads: b.dataset.id === "*" ? null : toggle(state.trads, traditions, b.dataset.id) });
  });
  $("rel-chips").innerHTML = `<span class="chiplabel">Links</span>` +
    RELS.map(([id, label]) => `<button type="button" data-id="${id}">${label}</button>`).join("");
  $("rel-chips").querySelectorAll("button").forEach(b => {
    b.onclick = () => set({ rels: toggle(state.rels, relIds, b.dataset.id) });
  });
  $("zoom-in").onclick = () => zoomBy(1.6);
  $("zoom-out").onclick = () => zoomBy(1 / 1.6);
  $("zoom-reset").onclick = () => applyTransform({ k: 1, x: 0, y: 0 }, true);

  $("legend").innerHTML = `
    <span><svg width="12" height="12"><circle cx="6" cy="6" r="4.5" fill="var(--ink)"/></svg>Philosopher</span>
    <span><svg width="12" height="12"><circle cx="6" cy="6" r="4.5" fill="var(--accent)"/></svg>Psychologist</span>
    <span><svg width="12" height="12"><circle cx="6" cy="6" r="4" fill="var(--accent)" stroke="var(--ink)" stroke-width="1.5"/></svg>Both</span>
    <span><svg width="30" height="10"><line x1="0" x2="30" y1="5" y2="5" stroke="var(--ink)" stroke-width="2"/></svg>Taught</span>
    <span><svg width="30" height="10"><line x1="0" x2="30" y1="5" y2="5" stroke="var(--ink)" stroke-width="0.9"/></svg>Influenced</span>
    <span><svg width="30" height="10"><line x1="0" x2="30" y1="5" y2="5" stroke="var(--ink)" stroke-width="1.1" stroke-dasharray="3 3"/></svg>Argued against</span>`;
  $("scale-note").textContent = scaleNote() +
    (placed.length < thinkers.length ? ` ${thinkers.length - placed.length} thinkers have no birth year on record and appear only in the search and the lists.` : "");

  // ---------- text helpers ----------
  function years(t) {
    const one = y => (y < 0 ? `${-y} BCE` : y < 1000 ? `${y} CE` : `${y}`);
    const c = t.approx ? "c. " : "";
    if (t.born === null) return "dates not recorded";
    if (t.died === null) return `born ${c}${one(t.born)}`;
    if (t.born < 0 && t.died < 0) return `${c}${-t.born} to ${-t.died} BCE`;
    if (t.born >= 1000) return `${c}${t.born} to ${t.died}`;
    return `${c}${one(t.born)} to ${one(t.died)}`;
  }
  const link = t => (t ? `<a data-t="${esc(t.id)}">${esc(t.name)}</a>` : "");
  function wire(root) {
    root.querySelectorAll("a[data-t]").forEach(a => {
      a.tabIndex = 0;
      a.setAttribute("role", "button");
      const go = () => { if (state.view === "network") pendingFly = { id: a.dataset.t, onlyIfHidden: true }; set({ thinker: a.dataset.t }); };
      a.onclick = go;
      a.onkeydown = ev => { if (ev.key === "Enter") go(); };
    });
  }

  // ---------- card ----------
  const REL_GROUPS = [
    ["Taught by", "taught", "t", "s"],
    ["Taught", "taught", "s", "t"],
    ["Influenced by", "influenced", "t", "s"],
    ["Influenced", "influenced", "s", "t"],
    ["Argued against", "argued", "s", "t"],
    ["Criticized by", "argued", "t", "s"],
  ];
  const noteHtml = x => (x && str(x.note) ? `<p class="dispute"><span>Disputed reading</span> ${esc(x.note)}</p>` : "");

  function paintCard() {
    const card = $("card");
    const t = byId.get(state.thinker);
    if (!t) {
      card.innerHTML = `<div class="empty"><p>Click a thinker to see what they held, who shaped them, and where to start reading.</p></div>`;
      return;
    }
    const mine = new Map(answered().map(s => [s.q, s.a]));
    const p = pos.get(t.id);
    const tl = tally(t);
    const compared = tl.agree.length + tl.differ.length;

    const idea = t.idea ? `<h3>Core idea</h3><p>${esc(t.idea.text)} ${src(t.idea)}</p>` : "";
    const terms = t.terms.length ? `<h3>Key terms</h3><dl class="terms">${t.terms.map(k =>
      `<dt>${esc(k.term)}</dt><dd>${esc(k.meaning)} ${src(k)}</dd>`).join("")}</dl>` : "";
    const quotes = t.quotes.length ? `<h3>In their words</h3>${t.quotes.map(quoteHtml).join("")}` : "";

    const positions = QS.filter(q => p.has(q.id)).map(q => {
      const c = p.get(q.id);
      let you = "";
      if (mine.has(q.id)) {
        you = mine.get(q.id) === c.a
          ? `<p class="you same">Same as your answer</p>`
          : `<p class="you">You answered: ${esc(answerLabel(q.id, mine.get(q.id)))}</p>`;
      }
      return `<div class="pos"><p class="q">${esc(q.text)}</p><p class="a">${esc(answerLabel(q.id, c.a))}</p>
        <p class="r">${esc(c.reason)}</p><p class="s">${esc(c.source)} ${src(c)}</p>${noteHtml(c)}${quoteHtml(c.quote)}${you}</div>`;
    }).join("");
    const blank = QS.length - p.size;

    const links = REL_GROUPS.map(([label, rel, self, other]) =>
      EDGES.filter(e => e.rel === rel && e[self] === t.id).map(e => `<div class="rel"><p><span class="kind">${label}</span> ${link(byId.get(e[other]))}</p>
        <p class="basis">${esc(e.basis)} ${src(e)}</p>${noteHtml(e)}${quoteHtml(e.quote)}</div>`).join("")).join("");

    const works = t.works.map(w => `<li>${esc(w.title)}${w.entry ? `<span class="start">read first</span>` : ""} ${src(w)}${noteHtml(w)}</li>`).join("");

    card.innerHTML = `
      <button type="button" class="close" aria-label="Close card">Close</button>
      <h2>${esc(t.name)}</h2>
      <p class="meta">${esc(years(t))} ${src(t.dates)}<br>${esc(school(t))}, ${FIELD[t.field]}. ${esc(tradLabel(t.tradition))}.</p>
      ${noteHtml(t.dates)}
      <p>${esc(t.summary)}</p>
      ${compared ? `<p class="small">Agrees with you on ${tl.agree.length} of the ${compared} answered questions where a position is recorded.</p>` : ""}
      ${idea}${terms}${quotes}
      <h3>Positions</h3>
      <p class="small">${sourcedText(t)}</p>
      ${positions}
      ${blank && p.size ? `<p class="small" style="margin-top:8px">No clear position is recorded on the other ${blank} ${blank === 1 ? "question" : "questions"}.</p>` : ""}
      <h3>Links</h3>
      ${links || `<p class="small">No link to another thinker in this set is recorded.</p>`}
      <h3>Reading</h3>
      ${t.first ? `<p>${esc(t.first)}</p>` : ""}
      ${works ? `<ul class="works">${works}</ul>` : `<p class="small">No work is recorded.</p>`}`;
    const close = card.querySelector(".close");
    if (close) close.onclick = () => set({ thinker: null });
    wire(card);
    card.scrollTop = 0;
  }

  // ---------- decision tree ----------
  function paintTree() {
    const { left, q, canContinue } = treeStatus();
    const list = $("path-list");
    const ask = $("ask");

    list.innerHTML = state.path.map((s, i) => `<li>${esc(qById.get(s.q).text)}
      <button type="button" data-i="${i}" title="Return to this question">${s.a === SKIP ? "No view" : esc(answerLabel(s.q, s.a))}</button></li>`).join("");
    const none = document.querySelector(".path .none");
    if (none) none.remove();
    if (!state.path.length) list.insertAdjacentHTML("afterend", `<p class="none">Your answers will be listed here. Click one to return to that question.</p>`);
    list.querySelectorAll("button").forEach(b => {
      b.onclick = () => set({ path: state.path.slice(0, +b.dataset.i), more: false, mark: false });
    });
    $("restart").hidden = !state.path.length;

    const names = list => list.slice(0, 8).map(link).join(", ") + (list.length > 8 ? `, and ${list.length - 8} more` : "");
    const ranked = ranking();

    if (q) {
      const order = new Map(ranked.map((r, i) => [r.t.id, i]));
      const shown = [...left].sort((a, b) => order.get(a.id) - order.get(b.id));
      ask.innerHTML = `
        <p class="step">Question ${state.path.length + 1}</p>
        <h2>${esc(q.text)}</h2>
        <p class="why">${esc(q.note)}</p>
        <div class="answers">
          ${q.answers.map(a => `<button type="button" data-a="${esc(a.id)}"><b>${esc(a.label)}</b><span>${esc(a.desc)}</span></button>`).join("")}
          <button type="button" class="skip" data-a="${SKIP}">No view on this question</button>
        </div>
        <p class="remain"><b>${left.length} of ${thinkers.length}</b> thinkers are consistent with your answers so far${
          state.path.length ? `: ${names(shown)}.` : "."}</p>`;
      ask.querySelectorAll(".answers button").forEach(b => {
        b.onclick = () => set({ path: [...state.path, { q: q.id, a: b.dataset.a }] });
      });
    } else {
      const n = answered().length;
      const stillIn = new Set(left.map(t => t.id));
      // A thinker with nothing to compare is neither for nor against the reader.
      const agreeing = ranked.filter(r => r.agree.length && !r.differ.length).map(r => r.t);
      const silent = ranked.filter(r => !r.agree.length && !r.differ.length).length;
      const top = ranked.filter(r => r.agree.length > 0).slice(0, 8);
      const item = r => {
        const compared = r.agree.length + r.differ.length;
        const diff = r.differ.map(d =>
          `${esc(qById.get(d.q).text)} ${esc(answerLabel(d.q, d.theirs))} (you: ${esc(answerLabel(d.q, d.yours))})`).join("; ");
        const c = sourcedOf(r.t);
        return `<li><span class="who">${link(r.t)}</span>${stillIn.has(r.t.id) ? `<span class="tag">no disagreement</span>` : ""}
          <p class="tally">Agrees on ${r.agree.length} of ${compared} ${compared === 1 ? "question" : "questions"} where a position is recorded. ${esc(school(r.t))}.</p>
          <p class="tally${c.s < c.n ? " partly" : ""}">${sourcedText(r.t)}</p>
          ${diff ? `<p class="diff">Differs on: ${diff}</p>` : ""}</li>`;
      };
      ask.innerHTML = `
        <p class="step">${n} ${n === 1 ? "question" : "questions"} answered</p>
        <h2>${top.length ? "Closest to your answers" : "No answers yet"}</h2>
        <p class="why">${top.length
          ? `The list ranks every thinker by agreements minus disagreements, so a thinker who differs from you once can still rank high.
             ${agreeing.length} ${agreeing.length === 1 ? "thinker agrees" : "thinkers agree"} with you on every question where a position is recorded${agreeing.length ? `: ${names(agreeing)}` : ""}.
             ${silent ? `${silent} ${silent === 1 ? "thinker has" : "thinkers have"} no recorded position on the questions you answered.` : ""}
             Each entry states how many of the thinker's positions rest on a checked source.`
          : "Every question was passed over, so there is nothing to compare."}</p>
        <ol class="result">${top.map(item).join("")}</ol>
        <div class="actions">
          ${canContinue ? `<button type="button" class="plain primary" id="more">Answer the remaining questions</button>` : ""}
          ${n ? `<button type="button" class="plain" id="show">Show the consistent thinkers in the network</button>` : ""}
        </div>`;
      const more = $("more");
      if (more) more.onclick = () => set({ more: true });
      const show = $("show");
      if (show) show.onclick = () => set({ view: "network", mark: true });
    }
    wire(ask);
  }

  // ---------- sources ----------
  // One entry per fetched page, with the lines that cite it and the thinkers they belong to.
  const pages = new Map();
  LINES.filter(l => l.ok).forEach(l => {
    if (!pages.has(l.url)) pages.set(l.url, { url: l.url, site: site(l.url), n: 0, kinds: {}, who: new Set() });
    const pg = pages.get(l.url);
    pg.n++;
    pg.kinds[l.kind] = (pg.kinds[l.kind] || 0) + 1;
    l.who.forEach(id => pg.who.add(id));
  });
  const unverifiedBy = new Map();
  LINES.filter(l => !l.ok).forEach(l => l.who.slice(0, 1).forEach(id => unverifiedBy.set(id, (unverifiedBy.get(id) || 0) + 1)));
  const byName = (a, b) => a.name.localeCompare(b.name);
  const whoOf = pg => [...pg.who].map(id => byId.get(id)).filter(Boolean).sort(byName);

  function paintSources() {
    const total = LINES.length, ok = countKind(null, true);
    const siteCount = new Set([...pages.values()].map(pg => pg.site.name)).size;
    $("sources-summary").textContent = pages.size
      ? `${ok} of the ${total} lines on this page cite a page that was fetched and checked. They cite ${pages.size} ` +
        `${pages.size === 1 ? "page" : "pages"} on ${siteCount} ${siteCount === 1 ? "site" : "sites"}. Each entry below lists the thinkers whose lines cite it. ` +
        `The other ${total - ok} lines are unverified and cite nothing.`
      : `No line cites a fetched page yet. All ${total} lines are unverified.`;

    const f = state.sf.trim().toLowerCase();
    const match = pg => !f || pg.url.toLowerCase().includes(f) || pg.site.name.toLowerCase().includes(f) ||
      whoOf(pg).some(t => t.name.toLowerCase().includes(f));
    const groups = new Map();
    [...pages.values()].filter(match).forEach(pg => {
      if (!groups.has(pg.site.name)) groups.set(pg.site.name, []);
      groups.get(pg.site.name).push(pg);
    });
    const sum = list => list.reduce((s, pg) => s + pg.n, 0);
    const ordered = [...groups.entries()].sort((a, b) => sum(b[1]) - sum(a[1]) || a[0].localeCompare(b[0]));
    const kindsText = pg => Object.keys(KIND_WORD).filter(k => pg.kinds[k]).map(k => plural(pg.kinds[k], k)).join(", ");

    let html = ordered.map(([name, list]) => `
      <h3>${esc(name)} <span class="count">${list.length} ${list.length === 1 ? "page" : "pages"}, ${sum(list)} ${sum(list) === 1 ? "line" : "lines"}</span></h3>
      <ul class="pages">${list.sort((a, b) => b.n - a.n || a.url.localeCompare(b.url)).map(pg => `
        <li><a class="page" href="${esc(pg.url)}" target="_blank" rel="noopener noreferrer">${esc(pagePath(pg.url))}</a>
          <span class="count">${esc(kindsText(pg))}</span>
          <p class="cited">${whoOf(pg).map(link).join(", ")}</p></li>`).join("")}</ul>`).join("");
    if (!ordered.length && pages.size) html = `<p class="small">No source matches the filter.</p>`;

    const open = thinkers.filter(t => unverifiedBy.get(t.id) && (!f || t.name.toLowerCase().includes(f))).sort(byName);
    if (open.length) {
      html += `<h3>Thinkers with unverified lines <span class="count">${open.length} of ${thinkers.length}</span></h3>
        <p class="cited">${open.map(t => `${link(t)} <span class="count">${unverifiedBy.get(t.id)}</span>`).join(", ")}</p>
        <p class="small">A link between two thinkers counts under the thinker it starts from.</p>`;
    }
    const list = $("sources-list");
    list.innerHTML = html;
    wire(list);
  }

  // The footer states the counts that the build wrote to data/checks.json.
  (function paintFooter() {
    const c = obj(obj(CHECKS0).total), kinds = Object.keys(KIND_WORD).filter(k => c[k]);
    const base = "Each position is one reading of the thinker and names the work it rests on. ";
    const stay = "A thinker with no recorded position on a question stays in every branch of it.";
    if (!kinds.length) { $("foot-note").textContent = base + stay; return; }
    const sum = key => kinds.reduce((n, k) => n + (num(c[k][key]) || 0), 0);
    const ok = sum("sourced"), un = sum("unverified");
    const part = k => `${c[k].sourced} of ${plural(c[k].sourced + c[k].unverified, k)}`;
    const named = ["positions", "links", "works", "dates"].filter(k => c[k]).map(part);
    $("foot-note").textContent = base + `The page holds ${ok + un} lines (dates, works, positions, links, core ideas, key terms, and quotations). ` +
      `${ok} of them are sourced, which means that they cite a fetched page (${named.join(", ")}), ` +
      (un ? `and ${un} are unverified and carry that label. An unverified line was written from memory, so treat it as a prompt to open the work. `
          : `and no line is unverified. `) + stay;
  })();

  // ---------- controls ----------
  let pendingFly = null;
  document.querySelectorAll(".seg button").forEach(b => { b.onclick = () => set({ view: b.dataset.view }); });
  $("restart").onclick = () => set({ path: [], more: false, mark: false });
  const search = $("search");
  $("thinker-list").innerHTML = [...thinkers].sort(byName).map(t => `<option value="${esc(t.name)}">`).join("");
  const plain = s => str(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  function find() {
    const v = plain(search.value).trim();
    if (!v) return;
    const hit = thinkers.find(t => plain(t.name) === v) || thinkers.find(t => plain(t.short) === v || t.id === v) ||
      thinkers.find(t => plain(t.name).startsWith(v)) || thinkers.find(t => plain(t.name).includes(v));
    if (!hit) return;
    search.value = "";
    pendingFly = { id: hit.id };
    const patch = { thinker: hit.id, view: "network" };
    if (state.trads && !state.trads.has(hit.tradition)) patch.trads = null;
    set(patch);
  }
  search.addEventListener("change", find);
  search.addEventListener("keydown", ev => { if (ev.key === "Enter") find(); });
  const sourceFilter = $("source-filter");
  sourceFilter.addEventListener("input", () => { state.sf = str(sourceFilter.value); writeHash(); paintSources(); });

  function measure() {
    const w = Number(svgNode.clientWidth) || Number(obj(svgNode.parentNode).clientWidth) - 48;
    return w > 0 ? w : 0;
  }
  function render() {
    document.querySelectorAll(".seg button").forEach(b => b.classList.toggle("on", b.dataset.view === state.view));
    VIEWS.forEach(v => { $(v).hidden = state.view !== v; });
    if (state.view === "network") {
      const w = measure();
      if (!laidOutFor || (w && Math.abs(w - laidOutFor) > 1)) buildNetwork(w || 1000);
      else {
        const want = fromState();
        if (Math.abs(want.k - T.k) > 0.006 || Math.abs(want.x - T.x) > 2 || Math.abs(want.y - T.y) > 2) applyTransform(want, false);
      }
      paintNetwork();
      if (pendingFly) {
        const t = byId.get(pendingFly.id);
        if (t && !(pendingFly.onlyIfHidden && onScreen(t))) flyTo(pendingFly.id);
      }
    }
    pendingFly = null;
    if (state.view === "tree") paintTree();
    if (state.view === "sources") {
      if (sourceFilter.value !== state.sf) sourceFilter.value = state.sf;
      paintSources();
    }
    paintCard();
  }

  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (state.view !== "network") return;
      const w = measure();
      if (w && Math.abs(w - laidOutFor) > 1) { buildNetwork(w); paintNetwork(); }
    }, 120);
  });
  window.addEventListener("hashchange", () => { readHash(); render(); });
  readHash();
  render();
})();
