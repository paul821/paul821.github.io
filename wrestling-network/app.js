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
  const state = { view: "network", q: qOfMonth(mi("2023-04")), promo: "both", w: null, edge: null, pair: null, sort: "months" };
  function readHash() {
    const h = new URLSearchParams(location.hash.slice(1));
    state.view = ["betrayals", "titles"].includes(h.get("v")) ? h.get("v") : "network";
    if (h.has("q") && /^\d{4}-[1-4]$/.test(h.get("q"))) {
      const [y, n] = h.get("q").split("-").map(Number);
      state.q = Math.max(0, Math.min(QUARTERS - 1, (y - Y0) * 4 + n - 1));
    }
    state.promo = ["WWE", "AEW"].includes(h.get("p")) ? h.get("p") : "both";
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
    const aew = d3.sum(w.stints.filter(s => s.promo === "AEW"), s => Math.min(s.e, QUARTERS * 3) - s.s + 1);
    const all = d3.sum(w.stints, s => Math.min(s.e, QUARTERS * 3) - s.s + 1);
    w.aewShare = aew / all;
  });
  alliances.forEach(a => a.members.forEach(m => { m.s = mi(m.start); m.e = m.end ? mi(m.end) : HORIZON; }));
  feuds.forEach(f => { f.s = mi(f.start); f.e = mi(f.end); });

  const stintAt = (w, q) => w.stints.find(s => inQuarter(s.s, s.e, q) && (state.promo === "both" || s.promo === state.promo));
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

  // ---------- network layout: computed once, for the whole period ----------
  const W = 1000, H = 640;
  const pairKey = (a, b) => a < b ? `${a}|${b}` : `${b}|${a}`;
  const weight = new Map();
  alliances.forEach(a => {
    for (let i = 0; i < a.members.length; i++) for (let j = i + 1; j < a.members.length; j++) {
      const m1 = a.members[i], m2 = a.members[j];
      if (m1.w === m2.w) continue;
      const months = Math.min(m1.e, m2.e) - Math.max(m1.s, m2.s) + 1;
      if (months > 0) weight.set(pairKey(m1.w, m2.w), (weight.get(pairKey(m1.w, m2.w)) || 0) + months);
    }
  });
  const simLinks = [...weight].map(([k, months]) => {
    const [a, b] = k.split("|");
    return { source: a, target: b, strength: Math.min(0.9, 0.25 + months / 60), distance: 44 };
  });
  feuds.forEach(f => f.sides.forEach((side, i) => f.sides.slice(i + 1).forEach(other =>
    side.forEach(a => other.forEach(b => simLinks.push({ source: a, target: b, strength: 0.04, distance: 95 }))))));
  const sim = d3.forceSimulation(wrestlers)
    .force("link", d3.forceLink(simLinks).id(d => d.id).strength(d => d.strength).distance(d => d.distance))
    .force("charge", d3.forceManyBody().strength(-190))
    .force("x", d3.forceX(d => 250 + d.aewShare * 500).strength(0.16))
    .force("y", d3.forceY(H / 2).strength(0.07))
    .force("collide", d3.forceCollide(25))
    .stop();
  for (let i = 0; i < 500; i++) sim.tick();
  const xs = d3.scaleLinear().domain(d3.extent(wrestlers, d => d.x)).range([46, W - 92]);
  const ys = d3.scaleLinear().domain(d3.extent(wrestlers, d => d.y)).range([34, H - 22]);
  wrestlers.forEach(d => { d.px = xs(d.x); d.py = ys(d.y); });

  const svg = d3.select("#net").attr("viewBox", `0 0 ${W} ${H}`);
  svg.append("text").attr("class", "side").attr("x", 8).attr("y", 16).text("WWE");
  svg.append("text").attr("class", "side").attr("x", W - 8).attr("y", 16).attr("text-anchor", "end").text("AEW");
  const gHull = svg.append("g"), gEdge = svg.append("g"), gNode = svg.append("g");
  let hover = null;

  function visibleEdges(q, shown) {
    if (3 * q > HORIZON) return [];
    const out = new Map();
    alliances.forEach(a => {
      if (state.promo !== "both" && a.promo !== state.promo) return;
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
    const active = wrestlers.filter(w => stintAt(w, q));
    const shown = new Set(active.map(w => w.id));
    const champs = championsAt(q);
    const edges = visibleEdges(q, shown);

    const focus = hover || state.w;
    let lit = null;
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

    const hulls = 3 * q > HORIZON ? [] : alliances.filter(a => a.type === "stable" && (state.promo === "both" || a.promo === state.promo))
      .map(a => ({ id: a.id, pts: [...new Set(a.members.filter(m => inQuarter(m.s, m.e, q) && shown.has(m.w)).map(m => m.w))]
        .map(id => [byId.get(id).px, byId.get(id).py]) }))
      .filter(h => h.pts.length >= 3);
    gHull.selectAll("path").data(hulls, d => d.id).join("path").attr("class", "hull")
      .attr("d", d => "M" + (d3.polygonHull(d.pts) || d.pts).map(p => p.join(",")).join("L") + "Z");

    const eSel = gEdge.selectAll("g").data(edges, d => d.key).join(enter => {
      const g = enter.append("g");
      g.append("line").attr("class", "show");
      g.append("line").attr("class", "hit");
      g.append("title");
      return g;
    });
    eSel.attr("class", d => `edge ${d.kind}`)
      .classed("on", d => !!lit && edgeLit(d))
      .classed("off", d => !!lit && !edgeLit(d))
      .classed("sel", d => d.id === state.edge)
      .on("click", (ev, d) => set({ edge: d.id, w: null, pair: null }));
    eSel.selectAll("line").each(function () {
      const d = d3.select(this.parentNode).datum(), a = byId.get(d.a), b = byId.get(d.b);
      d3.select(this).attr("x1", a.px).attr("y1", a.py).attr("x2", b.px).attr("y2", b.py);
    });
    eSel.select("title").text(d => d.kind === "ally" ? allianceById.get(d.id).name
      : `Feud: ${feudById.get(d.id).sides.map(s => s.map(id => byId.get(id).name).join(", ")).join(" against ")}`);

    const nSel = gNode.selectAll("g").data(active, d => d.id).join(enter => {
      const g = enter.append("g").attr("tabindex", 0).attr("role", "button");
      g.append("circle").attr("class", "belt").attr("r", 8.5);
      g.append("circle").attr("class", "dot").attr("r", 5);
      g.append("text").attr("x", 9).attr("y", 3.5);
      g.append("title");
      return g;
    });
    nSel.attr("transform", d => `translate(${d.px},${d.py})`)
      .attr("class", d => `node ${alignAt(d, month)}`)
      .classed("sel", d => d.id === state.w || (!!state.pair && state.pair.includes(d.id)))
      .classed("off", d => !!lit && !lit.has(d.id))
      .attr("aria-label", d => d.name)
      .on("click", (ev, d) => set({ w: d.id, edge: null, pair: null }))
      .on("keydown", (ev, d) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); set({ w: d.id, edge: null, pair: null }); } })
      .on("mouseenter", (ev, d) => { hover = d.id; paintNetwork(); })
      .on("mouseleave", () => { hover = null; paintNetwork(); });
    nSel.select("text").text(d => nameAt(d, q));
    nSel.select(".belt").attr("display", d => champs.has(d.id) ? null : "none");
    nSel.select("title").text(d => `${nameAt(d, q)} (${alignAt(d, month)})${champs.has(d.id) ? ". Champion: " + champs.get(d.id).join(", ") : ""}`);

    document.getElementById("quarter").value = q;
    document.getElementById("quarter-out").textContent = qLabel(q);
    const allies = edges.filter(e => e.kind === "ally").length, fs = edges.filter(e => e.kind === "feud").length;
    document.getElementById("net-note").textContent = 3 * q > HORIZON
      ? `${active.length} wrestlers on the roster. Alliances, feuds, and turns are entered only through ${monthText(NET.horizon)}, so no lines are drawn after that. The rings for champions come from the title tables and are current.`
      : `${active.length} wrestlers, ${allies} alliance lines, and ${fs} feud lines in this quarter. Each wrestler keeps one position for the whole period. WWE sits on the left and AEW on the right, and wrestlers who worked for both sit between.`;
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
    const stints = w.stints.map(s => `${s.promo}, ${span(s.start, s.end)}`).join("; ");
    const turns = w.turns.map(t => `<div class="item"><p class="when">${jump(t.date, monthText(t.date))}</p>
      <p class="head">Turns ${t.to}</p><p class="body">${esc(t.note)}</p></div>`).join("");
    const al = alliances.filter(a => a.members.some(m => m.w === w.id)).map(a => {
      const mine = a.members.filter(m => m.w === w.id);
      const others = [...new Set(a.members.filter(m => m.w !== w.id).map(m => m.w))];
      return { s: mine[0].s, html: `<div class="item"><p class="when">${mine.map(m => jump(m.start, span(m.start, m.end))).join("; ")}</p>
        <p class="head">${esc(a.name)}</p><p class="body">With ${list(others)}.${a.note ? " " + esc(a.note) : ""}</p></div>` };
    }).sort((a, b) => a.s - b.s).map(x => x.html).join("");
    const fe = feuds.filter(f => f.sides.some(s => s.includes(w.id))).sort((a, b) => a.s - b.s).map(f => {
      const mySide = f.sides.find(s => s.includes(w.id));
      const partners = mySide.filter(id => id !== w.id);
      const against = f.sides.filter(s => s !== mySide).map(list).join(" and against ");
      return `<div class="item"><p class="when">${jump(f.start, span(f.start, f.end))}</p>
        <p class="head">Against ${against}${partners.length ? `, with ${list(partners)}` : ""}</p>
        <p class="body">${esc(f.summary)} Closed at: ${esc(f.closing)}.</p></div>`;
    }).join("");
    const rg = titles.flatMap(t => t.reigns.filter(r => r.ids.includes(w.id)).map(r => ({ t, r })))
      .sort((a, b) => a.r.start.localeCompare(b.r.start)).map(({ t, r }) =>
        `<div class="item"><p class="when">${jump(r.start < "2016-01" ? "2016-01" : r.start.slice(0, 7), `${dayText(r.start)} to ${r.end ? dayText(r.end) : "now"}`)}</p>
        <p class="head">${esc(t.name)}</p><p class="body">${r.days.toLocaleString("en-US")} days${r.event ? `. Won at ${esc(r.event)}` : ""}${r.holder !== w.name ? `. Listed as ${esc(r.holder)}` : ""}.</p></div>`).join("");
    return `<h2>${esc(w.name)}</h2>
      <p class="meta">${w.alts.length ? `Also ${esc(w.alts.join(", "))}. ` : ""}${stints}.</p>
      ${alignmentStrip(w)}
      ${turns ? `<h3>Turns</h3>${turns}` : ""}
      <h3>Alliances</h3>${al || `<p class="small">None entered.</p>`}
      <h3>Feuds</h3>${fe || `<p class="small">None entered.</p>`}
      <h3>Titles since 2016</h3>${rg || `<p class="small">None of the 18 titles that the site tracks.</p>`}`;
  }

  function edgeCard(id) {
    if (allianceById.has(id)) {
      const a = allianceById.get(id);
      const rows = a.members.map(m => `<div class="item"><p class="when">${jump(m.start, span(m.start, m.end))}</p><p class="head">${link(m.w)}</p></div>`).join("");
      return `<h2>${esc(a.name)}</h2><p class="meta">${a.type === "stable" ? "Stable" : "Tag team"}, ${a.promo}.</p>
        ${a.note ? `<p>${esc(a.note)}</p>` : ""}<h3>Members</h3>${rows}`;
    }
    const f = feudById.get(id);
    return `<h2>${f.sides.map(s => s.map(x => esc(byId.get(x).name)).join(", ")).join(" against ")}</h2>
      <p class="meta">Feud, ${jump(f.start, span(f.start, f.end))}.</p>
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
    const promos = state.promo === "both" ? ["WWE", "AEW"] : [state.promo];
    const root = document.getElementById("title-rows");
    root.innerHTML = promos.map(p => `<h3 class="promo-head">${p}</h3>${axis}${titles.filter(t => t.promo === p).map(row).join("")}`).join("");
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
  document.querySelectorAll("#promos button").forEach(b => { b.onclick = () => set({ promo: b.dataset.promo }); });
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
    if (!stintAt(w, state.q)) {                      // move to the wrestler's nearest quarter on the roster
      const s = w.stints.find(x => state.promo === "both" || x.promo === state.promo) || w.stints[0];
      if (state.promo !== "both" && s.promo !== state.promo) patch.promo = "both";
      patch.q = qOfMonth(state.q * 3 < s.s ? s.s : Math.min(s.e, QUARTERS * 3 - 1));
    }
    set(patch);
  });

  function render() {
    document.querySelectorAll("#views button").forEach(b => b.classList.toggle("on", b.dataset.view === state.view));
    document.querySelectorAll("#promos button").forEach(b => b.classList.toggle("on", b.dataset.promo === state.promo));
    ["network", "betrayals", "titles"].forEach(v => { document.getElementById(v).hidden = state.view !== v; });
    paintNetwork();
    if (state.view === "betrayals") paintBetrayals();
    if (state.view === "titles") paintTitles();
    paintCard();
  }

  window.addEventListener("hashchange", () => { readHash(); render(); });
  readHash();
  render();
})();
