/* Contagion lab: controls, drawing, and charts. The rules themselves are in sim.js. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const C = { paper: css("--paper"), ink: css("--ink"), ink2: css("--ink-2"), ink3: css("--ink-3"),
    rule: css("--rule"), accent: css("--accent"), hot: css("--hot"), idle: "#C7C2B6" };
  const { S, I, R, OUT } = Sim;
  const RUNS = 200;

  const DEFAULTS = { m: "sir", net: "ba", n: 300, k: 4, p: 0.05, b: 0.3, g: 0.3, f: 0.3, sm: "1", s: 1, st: null, B: 10, a: [] };
  let cfg, net, pos, run, timer = null, cmp = null, hist = null, histJob = 0, clickMode = "start", hover = -1;

  // ---------- address bar ----------
  function readHash() {
    const q = new URLSearchParams(location.hash.slice(1)), c = { ...DEFAULTS, a: [] };
    const num = (k, lo, hi) => { if (q.has(k) && isFinite(+q.get(k))) c[k] = Math.min(hi, Math.max(lo, +q.get(k))); };
    if (["sir", "thr"].includes(q.get("m"))) c.m = q.get("m");
    if (["er", "ws", "ba", "grid"].includes(q.get("net"))) c.net = q.get("net");
    if (["1", "nb"].includes(q.get("sm"))) c.sm = q.get("sm");
    num("n", 50, 1000); num("k", 2, 12); num("p", 0, 1); num("b", 0, 1); num("g", 0.05, 1); num("f", 0.05, 1);
    num("s", 0, 999999); num("B", 0, 200);
    c.n = Math.round(c.n / 50) * 50; c.k = Math.round(c.k / 2) * 2; c.s = Math.round(c.s); c.B = Math.round(c.B);
    if (q.has("st") && /^\d+$/.test(q.get("st"))) c.st = +q.get("st");
    if (q.get("a")) c.a = q.get("a").split(",").map((x) => x.split(".").map(Number))
      .filter((x) => x.length === 2 && x.every(Number.isInteger)).map(([node, step]) => ({ node, step }));
    return c;
  }
  function writeHash() {
    const q = new URLSearchParams();
    q.set("m", cfg.m); q.set("net", cfg.net); q.set("n", cfg.n); q.set("k", cfg.k);
    if (cfg.net === "ws") q.set("p", cfg.p);
    if (cfg.m === "sir") { q.set("b", cfg.b); q.set("g", cfg.g); } else q.set("f", cfg.f);
    q.set("sm", cfg.sm); q.set("s", cfg.s);
    if (cfg.st !== null) q.set("st", cfg.st);
    q.set("B", cfg.B);
    if (cfg.a.length) q.set("a", cfg.a.map((x) => x.node + "." + x.step).join(","));
    history.replaceState(null, "", "#" + q.toString().replace(/%2C/g, ","));
  }

  // ---------- network and layout ----------
  function buildNetwork() {
    net = Sim.makeNetwork({ type: cfg.net, n: cfg.n, k: cfg.k, p: cfg.p, seed: cfg.s });
    const n = net.n;
    pos = new Float32Array(n * 2);
    if (net.type === "ws") {
      for (let i = 0; i < n; i++) { const a = (i / n) * 2 * Math.PI - Math.PI / 2; pos[2 * i] = 0.5 + 0.47 * Math.cos(a); pos[2 * i + 1] = 0.5 + 0.47 * Math.sin(a); }
    } else if (net.type === "grid") {
      const s = net.side;
      for (let i = 0; i < n; i++) { pos[2 * i] = 0.03 + 0.94 * (i % s) / (s - 1); pos[2 * i + 1] = 0.03 + 0.94 * Math.floor(i / s) / (s - 1); }
    } else {
      const nodes = d3.range(n).map((i) => ({ index: i })), links = [];
      net.adj.forEach((a, i) => a.forEach((j) => { if (i < j) links.push({ source: i, target: j }); }));
      d3.forceSimulation(nodes)
        .force("link", d3.forceLink(links).distance(18).strength(0.5))
        .force("charge", d3.forceManyBody().strength(-22).distanceMax(220))
        .force("x", d3.forceX().strength(0.07)).force("y", d3.forceY().strength(0.07))
        .stop().tick(n > 500 ? 140 : 260);
      let m = 1;
      for (const d of nodes) m = Math.max(m, Math.abs(d.x), Math.abs(d.y));
      nodes.forEach((d, i) => { pos[2 * i] = 0.5 + 0.47 * d.x / m; pos[2 * i + 1] = 0.5 + 0.47 * d.y / m; });
    }
    if (cfg.st !== null && cfg.st >= n) cfg.st = null;
    cfg.a = cfg.a.filter((x) => x.node < n);
  }

  const startNode = (seed, fixed) => (fixed !== null ? fixed : Math.floor(Sim.rng(seed + 101)() * net.n));
  function options(seed, actions, fixedStart) {
    return { model: cfg.m, net, beta: cfg.b, gamma: cfg.g, phi: cfg.f, seed, actions,
      starts: Sim.startSet(net, startNode(seed, fixedStart), cfg.sm === "nb") };
  }
  // Build the run again and replay it to step t. Replaying is exact, because the seed fixes every draw.
  function rebuild(t) {
    run = Sim.createRun(options(cfg.s, cfg.a, cfg.st));
    while (run.t < (t || 0) && run.step()) { /* replay */ }
  }

  // ---------- drawing the network ----------
  const canvas = $("canvas"), ctx = canvas.getContext("2d");
  let W = 0, H = 0, radius = 3;
  function resize() {
    const r = $("wrap").getBoundingClientRect(), d = window.devicePixelRatio || 1;
    W = r.width; H = r.height;
    canvas.width = Math.round(W * d); canvas.height = Math.round(H * d);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    draw();
  }
  const px = (i) => (W - Math.min(W, H)) / 2 + pos[2 * i] * Math.min(W, H);
  const py = (i) => (H - Math.min(W, H)) / 2 + pos[2 * i + 1] * Math.min(W, H);
  const active = () => (cfg.m === "sir" ? C.hot : C.accent);

  function draw() {
    if (!net || !W) return;
    const n = net.n, st = run.state;
    radius = Math.max(2, Math.min(7, 0.11 * Math.min(W, H) / Math.sqrt(n)));
    ctx.clearRect(0, 0, W, H);
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(20,18,14,0.10)";
    ctx.beginPath();
    for (let i = 0; i < n; i++) for (const j of net.adj[i]) if (i < j) { ctx.moveTo(px(i), py(i)); ctx.lineTo(px(j), py(j)); }
    ctx.stroke();
    // links that carry the spread right now
    ctx.strokeStyle = active(); ctx.globalAlpha = 0.45; ctx.beginPath();
    for (let i = 0; i < n; i++) if (st[i] === I) for (const j of net.adj[i]) if (st[j] === I && i < j) { ctx.moveTo(px(i), py(i)); ctx.lineTo(px(j), py(j)); }
    ctx.stroke(); ctx.globalAlpha = 1;

    for (const pass of [S, R, I, OUT]) for (let i = 0; i < n; i++) {
      if (st[i] !== pass) continue;
      const x = px(i), y = py(i);
      ctx.beginPath(); ctx.arc(x, y, radius, 0, 2 * Math.PI);
      if (pass === OUT) {
        ctx.fillStyle = C.paper; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = C.ink; ctx.stroke();
        const d = radius * 0.55; ctx.beginPath(); ctx.moveTo(x - d, y - d); ctx.lineTo(x + d, y + d); ctx.moveTo(x + d, y - d); ctx.lineTo(x - d, y + d); ctx.stroke();
      } else {
        ctx.fillStyle = pass === S ? C.idle : pass === R ? C.ink2 : active(); ctx.fill();
        ctx.lineWidth = 1; ctx.strokeStyle = C.paper; ctx.stroke();
      }
    }
    const s0 = startNode(cfg.s, cfg.st);
    ctx.beginPath(); ctx.arc(px(s0), py(s0), radius + 4, 0, 2 * Math.PI); ctx.lineWidth = 1.5; ctx.strokeStyle = C.ink; ctx.stroke();
    if (hover >= 0) { ctx.beginPath(); ctx.arc(px(hover), py(hover), radius + 2.5, 0, 2 * Math.PI); ctx.lineWidth = 2; ctx.strokeStyle = C.accent; ctx.stroke(); }
  }

  function nodeAt(ev) {
    const r = canvas.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
    let best = -1, bd = Math.max(12, radius + 6) ** 2;
    for (let i = 0; i < net.n; i++) { const d = (px(i) - x) ** 2 + (py(i) - y) ** 2; if (d < bd) { bd = d; best = i; } }
    return best;
  }
  const stateName = (v) => v === OUT ? "removed by an action" : cfg.m === "sir"
    ? ["susceptible", "infected", "recovered"][v] : ["has not adopted", "adopted"][v];

  canvas.addEventListener("mousemove", (ev) => {
    const i = nodeAt(ev), tip = $("tip");
    if (i !== hover) { hover = i; draw(); }
    if (i < 0) { tip.hidden = true; return; }
    const k = net.adj[i].length;
    tip.textContent = `Node ${i}: ${k} ${k === 1 ? "link" : "links"}, ${stateName(run.state[i])}`;
    tip.style.left = px(i) + "px"; tip.style.top = py(i) + "px"; tip.hidden = false;
  });
  canvas.addEventListener("mouseleave", () => { hover = -1; $("tip").hidden = true; draw(); });
  canvas.addEventListener("click", (ev) => {
    const i = nodeAt(ev);
    if (i < 0) return;
    if (clickMode === "start") { cfg.st = i; cfg.a = cfg.a.filter((x) => x.node !== i); changed("run"); return; }
    const at = cfg.a.findIndex((x) => x.node === i);
    if (at >= 0) cfg.a.splice(at, 1);
    else if (cfg.a.length >= cfg.B) return flash("The budget is spent. Raise it, or click a removed node to take its action back.");
    else if (run.state[i] !== S) return flash("An action only works on a node the spread has not reached.");
    else cfg.a.push({ node: i, step: run.t });
    changed("actions");
  });
  function flash(msg) { $("cmp").innerHTML = msg; }

  // ---------- preset strategies ----------
  function fill(kind) {
    const r = Sim.rng(cfg.s + 202), open = [];
    for (let i = 0; i < net.n; i++) if (run.state[i] === S) open.push(i);
    const kept = cfg.a.filter((x) => x.step < run.t), room = Math.max(0, cfg.B - kept.length);
    let pick = [];
    if (kind === "hubs") {
      pick = open.slice().sort((a, b) => net.adj[b].length - net.adj[a].length || a - b).slice(0, room);
    } else if (kind === "random") {
      for (let i = open.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [open[i], open[j]] = [open[j], open[i]]; }
      pick = open.slice(0, room);
    } else {
      // Pick a random node, then one of its neighbours at random. A well-connected node is the
      // neighbour of many nodes, so this finds hubs without knowing anyone's number of links.
      const got = new Set();
      for (let tries = 0; got.size < room && tries < 200 * (room + 1); tries++) {
        const a = net.adj[Math.floor(r() * net.n)];
        if (!a.length) continue;
        const v = a[Math.floor(r() * a.length)];
        if (run.state[v] === S) got.add(v);
      }
      pick = Array.from(got);
    }
    cfg.a = kept.concat(pick.map((node) => ({ node, step: run.t })));
    changed("actions");
  }

  // ---------- charts ----------
  const fmt = (x, d) => (+x).toFixed(d === undefined ? 2 : d);
  const pct = (x) => Math.round(100 * x) + "%";

  function seriesDefs() {
    return cfg.m === "sir"
      ? [{ name: "Susceptible", color: C.ink3, at: (c) => c[S] }, { name: "Infected", color: C.hot, at: (c) => c[I] }, { name: "Recovered", color: C.ink2, at: (c) => c[R] }]
      : [{ name: "Not adopted", color: C.ink3, at: (c) => c[S] }, { name: "Adopted", color: C.accent, at: (c) => c[I] }];
  }

  function drawChart() {
    const svg = d3.select("#chart"), Wc = 320, Hc = 220, m = { t: 22, r: 112, b: 36, l: 34 };
    svg.attr("viewBox", `0 0 ${Wc} ${Hc}`).selectAll("*").remove();
    let lines;
    if (cmp) {
      const reach = (c) => c[I] + c[R];
      lines = [{ name: "No actions", color: C.ink3, dash: "4 3", data: cmp.without.series.map(reach) },
        { name: "With actions", color: active(), data: cmp.with.series.map(reach) }];
    } else {
      lines = seriesDefs().map((s) => ({ name: s.name, color: s.color, data: run.series.map(s.at) }));
    }
    const steps = Math.max(10, ...lines.map((l) => l.data.length - 1));
    const x = d3.scaleLinear([0, steps], [m.l, Wc - m.r]), y = d3.scaleLinear([0, net.n], [Hc - m.b, m.t]);
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${Hc - m.b})`).call(d3.axisBottom(x).ticks(5).tickSizeOuter(0));
    svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4).tickSizeOuter(0));
    svg.append("text").attr("x", Wc - m.r).attr("y", Hc - 2).attr("text-anchor", "end").text("step");
    svg.append("text").attr("x", m.l).attr("y", 11).text(cmp ? "nodes reached so far" : "nodes");
    const line = d3.line().x((d, i) => x(i)).y((d) => y(d));
    const labels = [];
    for (const l of lines) {
      svg.append("path").attr("class", "ser").attr("d", line(l.data)).attr("stroke", l.color).attr("stroke-dasharray", l.dash || null);
      const last = l.data[l.data.length - 1];
      svg.append("circle").attr("cx", x(l.data.length - 1)).attr("cy", y(last)).attr("r", 3).attr("fill", l.color).attr("stroke", C.paper || "#fff");
      labels.push({ y: y(last), text: `${l.name} ${last}` });
    }
    labels.sort((a, b) => a.y - b.y);
    for (let i = 1; i < labels.length; i++) labels[i].y = Math.max(labels[i].y, labels[i - 1].y + 14);
    for (let i = labels.length - 2; i >= 0; i--) if (labels[i + 1].y > Hc - m.b) { labels[i + 1].y = Hc - m.b; labels[i].y = Math.min(labels[i].y, labels[i + 1].y - 14); }
    for (const l of labels) svg.append("text").attr("class", "endlabel").attr("x", Wc - m.r + 8).attr("y", l.y + 4).text(l.text);

    // hover: a line at the step under the pointer and the counts at that step
    const cross = svg.append("line").attr("class", "cross").attr("y1", m.t).attr("y2", Hc - m.b).attr("visibility", "hidden");
    const read = svg.append("text").attr("x", Wc - 4).attr("y", 11).attr("text-anchor", "end");
    svg.append("rect").attr("x", m.l).attr("y", m.t).attr("width", Wc - m.r - m.l).attr("height", Hc - m.b - m.t).attr("fill", "transparent")
      .on("mousemove", (ev) => {
        const t = Math.max(0, Math.min(steps, Math.round(x.invert(d3.pointer(ev, svg.node())[0]))));
        cross.attr("x1", x(t)).attr("x2", x(t)).attr("visibility", "visible");
        read.text(`Step ${t}: ` + lines.map((l) => `${l.data[Math.min(t, l.data.length - 1)]} ${l.name.toLowerCase()}`).join(", "));
      })
      .on("mouseleave", () => { cross.attr("visibility", "hidden"); read.text(""); });
  }

  function drawHist() {
    const svg = d3.select("#hist"), Wc = 320, Hc = 182, m = { t: 20, r: 12, b: 38, l: 34 }, BINS = 20;
    svg.attr("viewBox", `0 0 ${Wc} ${Hc}`).selectAll("*").remove();
    const x = d3.scaleLinear([0, 1], [m.l, Wc - m.r]);
    const bin = (arr) => { const b = new Array(BINS).fill(0); for (const v of arr) b[Math.min(BINS - 1, Math.floor(BINS * v / net.n))]++; return b; };
    const sets = hist ? [{ b: bin(hist.without), color: C.ink3, name: "No actions" }].concat(hist.with ? [{ b: bin(hist.with), color: active(), name: "With actions" }] : []) : [];
    const top = Math.max(10, ...sets.flatMap((s) => s.b));
    const y = d3.scaleLinear([0, top], [Hc - m.b, m.t]);
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${Hc - m.b})`).call(d3.axisBottom(x).ticks(5).tickFormat(d3.format(".0%")).tickSizeOuter(0));
    svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4).tickSizeOuter(0));
    svg.append("text").attr("x", Wc - m.r).attr("y", Hc - 2).attr("text-anchor", "end").text("share of nodes reached");
    svg.append("text").attr("x", m.l).attr("y", 11).text("runs");
    const bw = (Wc - m.r - m.l) / BINS, w = (bw - 2) / Math.max(1, sets.length);
    sets.forEach((s, k) => {
      s.b.forEach((c, i) => {
        if (!c) return;
        svg.append("rect").attr("x", m.l + i * bw + 1 + k * w).attr("y", y(c)).attr("width", Math.max(1, w - (sets.length > 1 ? 1 : 0))).attr("height", Hc - m.b - y(c)).attr("fill", s.color)
          .append("title").text(`${s.name}: ${c} of ${RUNS} runs reached ${i * 5}% to ${i * 5 + 5}% of nodes`);
      });
      svg.append("rect").attr("x", Wc - m.r - 190 + k * 96).attr("y", 3).attr("width", 9).attr("height", 9).attr("fill", s.color);
      svg.append("text").attr("x", Wc - m.r - 177 + k * 96).attr("y", 11).text(s.name);
    });
  }

  function repeat() {
    const job = ++histJob, out = { without: [], with: cfg.a.length ? [] : null };
    let i = 0;
    (function chunk() {
      if (job !== histJob) return;
      for (let c = 0; c < 20 && i < RUNS; c++, i++) {
        const seed = cfg.s + 1 + i;
        out.without.push(Sim.simulate(options(seed, [], cfg.st)).reached);
        if (out.with) out.with.push(Sim.simulate(options(seed, cfg.a, cfg.st)).reached);
      }
      hist = out; drawHist();
      if (i < RUNS) { $("hist-note").textContent = `Running: ${i} of ${RUNS}.`; setTimeout(chunk, 0); return; }
      const mean = (a) => d3.mean(a), big = (a) => a.filter((v) => v >= 0.1 * net.n).length;
      let t = `Without actions the spread reached <b>${fmt(mean(out.without), 1)}</b> of ${net.n} nodes on average, and <b>${big(out.without)}</b> of ${RUNS} runs reached a tenth of the network or more.`;
      if (out.with) t += ` With your ${cfg.a.length} ${cfg.a.length === 1 ? "action" : "actions"} the average was <b>${fmt(mean(out.with), 1)}</b>, and <b>${big(out.with)}</b> runs reached a tenth or more.`;
      t += cfg.st === null ? " Each run used a new seed and a new starting node on the same network."
        : cfg.m === "thr" ? " Every run is identical: the behaviour rule involves no chance once the network and the start are fixed. Let the seed choose the start to see the spread of outcomes."
        : " Each run used a new seed, on the same network and from the same starting node.";
      $("hist-note").innerHTML = t;
    })();
  }

  // ---------- text ----------
  function text() {
    const c = run.series[run.series.length - 1], n = net.n, sir = cfg.m === "sir";
    let s;
    if (!run.done) {
      s = sir ? `<b>Step ${run.t}.</b> ${c[I]} infected, ${c[R]} recovered, ${c[S]} not yet reached.`
        : `<b>Step ${run.t}.</b> ${c[I]} adopted, ${c[S]} have not.`;
    } else if (c[I] + c[R] === 0) {
      s = "<b>Nothing spread.</b> An action removed the starting node.";
    } else {
      s = `<b>The spread ended after ${run.t} ${run.t === 1 ? "step" : "steps"}.</b> It reached ${run.reached} of ${n} nodes (${pct(run.reached / n)})`
        + (sir ? `, and at most ${run.peak} were infected at once.` : ".");
    }
    $("status").innerHTML = s;

    $("rule").textContent = sir
      ? "In each step an infected node infects each susceptible neighbour with probability β, and then recovers with probability γ."
      : "In each step a node adopts if at least a share φ of its neighbours have adopted. Adoption is permanent.";
    const th = Sim.theory({ model: cfg.m, beta: cfg.b, gamma: cfg.g, phi: cfg.f }, net);
    $("theory").innerHTML = sir
      ? `<p>Before it recovers, an infected node passes the disease to a given neighbour with probability <i>T</i> = β / (β + γ − βγ) = <b>${fmt(th.T)}</b>.</p>
         <p>On a network with no short loops, each early case infects <i>T</i>(⟨<i>k</i>²⟩/⟨<i>k</i>⟩ − 1) = <b>${fmt(th.secondary)}</b> others on average (Newman 2002), and a large outbreak needs that number to exceed 1. Rings and grids are full of short loops, so the number overstates how far a disease travels on them.</p>`
      : `<p>A node with <i>k</i> links adopts after a single adopting neighbour when 1/<i>k</i> ≥ φ. Watts (2002) calls such a node vulnerable. <b>${pct(th.vulnerable)}</b> of the nodes here are vulnerable.</p>
         <p>Every other node needs two or more adopting neighbours at once. A shortcut brings one new neighbour, which is enough to carry a disease and too little to carry this behaviour.</p>`;

    const maxK = Math.max(...net.adj.map((a) => a.length));
    $("net-stats").textContent = `${net.n} nodes and ${net.links} links: ${fmt(net.meanK)} links per node on average, and ${maxK} at the most-connected node.`;
    $("net-hint").textContent = { er: "Every pair of nodes is linked with the same probability.",
      ws: "A ring in which each node links to its nearest neighbours. A share p of the links is moved to random nodes, and each moved link is a shortcut across the ring. Real networks are rarely rings. Theorists use the ring because it shows exactly what each shortcut does.",
      ba: "Nodes joined one at a time and preferred to link to nodes that already had many links, which produces a few hubs. Contact and friendship networks share this feature: a few people have many more links than most.",
      grid: "A square lattice. Each node links to the 4 nodes beside it, or to all 8 around it when k is 8 or more." }[cfg.net];
    $("start-hint").innerHTML = cfg.st === null
      ? `The seed chose node ${startNode(cfg.s, null)}, marked with a ring. Click a node to choose another.`
      : `You chose node ${cfg.st}, marked with a ring. <a href="#" id="unstart">Let the seed choose</a>`;
    const un = $("unstart");
    if (un) un.onclick = (e) => { e.preventDefault(); cfg.st = null; changed("run"); };
    const left = cfg.B - cfg.a.length;
    $("left").textContent = `${left} of ${cfg.B} left.`;

    const leg = [[C.idle, sir ? "Susceptible" : "Has not adopted"], [active(), sir ? "Infected" : "Adopted"]]
      .concat(sir ? [[C.ink2, "Recovered"]] : []);
    $("legend").innerHTML = leg.map(([c, t]) => `<span><svg width="12" height="12"><circle cx="6" cy="6" r="5" fill="${c}"/></svg>${t}</span>`).join("")
      + `<span><svg width="12" height="12"><circle cx="6" cy="6" r="4.5" fill="${C.paper}" stroke="${C.ink}" stroke-width="1.5"/><path d="M3.6 3.6l4.8 4.8M8.4 3.6l-4.8 4.8" stroke="${C.ink}" stroke-width="1.2"/></svg>Removed by an action</span>`
      + `<span><svg width="16" height="16"><circle cx="8" cy="8" r="6.5" fill="none" stroke="${C.ink}" stroke-width="1.5"/><circle cx="8" cy="8" r="3" fill="${C.idle}"/></svg>Start</span>`;
    $("run").textContent = timer ? "Pause" : run.done ? "Run again" : run.t ? "Continue" : "Run";
    $("step").disabled = run.done;
  }

  function controls() {
    for (const k of ["b", "g", "f", "n", "k", "p", "s", "B"]) $(k).value = cfg[k];
    $("net").value = cfg.net;
    $("o-b").textContent = fmt(cfg.b); $("o-g").textContent = fmt(cfg.g); $("o-f").textContent = fmt(cfg.f);
    $("o-n").textContent = cfg.n; $("o-k").textContent = cfg.k; $("o-p").textContent = fmt(cfg.p);
    $("p-sir").hidden = cfg.m !== "sir"; $("p-thr").hidden = cfg.m !== "thr"; $("row-p").hidden = cfg.net !== "ws";
    const seg = (id, v) => $(id).querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === v));
    seg("model", cfg.m); seg("sm", cfg.sm); seg("click", clickMode);
  }

  // ---------- flow ----------
  function stop() { if (timer) { clearInterval(timer); timer = null; } }
  function refresh() { controls(); text(); draw(); drawChart(); drawHist(); }

  // what: "net" (new network), "run" (same network, new run), "actions" (same run, replayed)
  function changed(what) {
    const t = what === "actions" ? run.t : 0;
    if (what !== "actions") stop();
    if (what === "net") { cfg.st = null; cfg.a = []; buildNetwork(); }
    if (what === "run") cfg.a = cfg.a.filter((x) => x.step === 0);
    rebuild(t);
    cmp = null; hist = null; histJob++;
    $("cmp").textContent = "";
    $("hist-note").textContent = '"Repeat 200 times" runs the same network with 200 different seeds and counts how far the spread reached each time.';
    writeHash(); refresh();
  }

  function tick() {
    if (!run.step()) stop();
    if (run.done) stop();
    text(); draw(); drawChart();
  }
  $("run").onclick = () => {
    if (timer) { stop(); text(); return; }
    if (run.done) { cmp = null; rebuild(0); }
    cmp = null;
    timer = setInterval(tick, +$("speed").value);
    text();
  };
  $("speed").onchange = () => { if (timer) { stop(); timer = setInterval(tick, +$("speed").value); } };
  $("step").onclick = () => { stop(); cmp = null; tick(); };
  $("reset").onclick = () => { stop(); cmp = null; rebuild(0); $("cmp").textContent = ""; refresh(); };
  $("compare").onclick = () => {
    if (!cfg.a.length) return flash("Place at least one action first. Compare runs the same seed with and without your actions.");
    stop();
    cmp = { with: Sim.simulate(options(cfg.s, cfg.a, cfg.st)), without: Sim.simulate(options(cfg.s, [], cfg.st)) };
    run = cmp.with;
    const a = cmp.without.reached, b = cmp.with.reached, k = cfg.a.length;
    refresh();
    $("cmp").innerHTML = `On this seed the spread reached <b>${a}</b> of ${net.n} nodes without actions and <b>${b}</b> with your ${k} ${k === 1 ? "action" : "actions"}. `
      + (a > b ? `The actions kept <b>${a - b}</b> ${a - b === 1 ? "node" : "nodes"} out of it, ${fmt((a - b) / k, 1)} for each action.` : "The actions changed nothing on this seed.")
      + " The network shows the run with actions.";
  };
  $("repeat").onclick = repeat;
  $("clear").onclick = () => { cfg.a = []; changed("actions"); };
  $("reseed").onclick = () => { cfg.s = Math.floor(Math.random() * 100000); changed("net"); };
  document.querySelectorAll("[data-fill]").forEach((b) => (b.onclick = () => fill(b.dataset.fill)));

  const segClick = (id, fn) => $(id).querySelectorAll("button").forEach((b) => (b.onclick = () => fn(b.dataset.v)));
  segClick("model", (v) => { cfg.m = v; changed("run"); });
  segClick("sm", (v) => { cfg.sm = v; changed("run"); });
  segClick("click", (v) => { clickMode = v; controls(); });

  for (const [k, what] of [["b", "run"], ["g", "run"], ["f", "run"], ["n", "net"], ["k", "net"], ["p", "net"]]) {
    $(k).oninput = () => { $("o-" + k).textContent = k === "n" || k === "k" ? $(k).value : fmt($(k).value); };
    $(k).onchange = () => { cfg[k] = +$(k).value; changed(what); };
  }
  $("net").onchange = () => { cfg.net = $("net").value; changed("net"); };
  $("s").onchange = () => { cfg.s = Math.max(0, Math.min(999999, Math.round(+$("s").value || 0))); changed("net"); };
  $("B").onchange = () => { cfg.B = Math.max(0, Math.min(200, Math.round(+$("B").value || 0))); cfg.a = cfg.a.slice(0, cfg.B); changed("actions"); };

  function load() {
    stop();
    cfg = readHash();
    buildNetwork();
    const t = Math.max(0, ...cfg.a.map((x) => x.step));
    rebuild(t);
    cmp = null; hist = null; histJob++;
    $("cmp").textContent = "";
    writeHash(); refresh();
  }
  window.addEventListener("hashchange", load);
  new ResizeObserver(resize).observe($("wrap"));
  load();
})();
