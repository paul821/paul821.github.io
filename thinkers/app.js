(async function () {
  const [QS, TH, POS, EDGES] = await Promise.all(
    ["questions", "thinkers", "positions", "edges"].map(n => fetch(`data/${n}.json`).then(r => r.json())));
  const thinkers = TH.thinkers;
  const schoolLabel = new Map(TH.schools.map(s => [s.id, s.label]));
  const byId = new Map(thinkers.map(t => [t.id, t]));
  const qById = new Map(QS.map(q => [q.id, q]));
  const pos = new Map(thinkers.map(t => [t.id, new Map()]));
  POS.forEach(p => pos.get(p.t).set(p.q, p));
  const answerLabel = (q, a) => qById.get(q).answers.find(x => x.id === a).label;
  const FIELD = { phil: "philosophy", psych: "psychology", both: "philosophy and psychology" };
  const STOP_AT = 5;   // the tree stops asking when this many thinkers remain
  const SKIP = "-";

  // ---------- state, kept in the address bar ----------
  const state = { view: "network", path: [], thinker: null, more: false, mark: false };

  function readHash() {
    const h = new URLSearchParams(location.hash.slice(1));
    state.view = h.get("v") === "tree" ? "tree" : "network";
    state.path = (h.get("p") || "").split(",").filter(Boolean).map(s => {
      const [q, a] = s.split(".");
      return { q, a };
    }).filter(s => qById.has(s.q) && (s.a === SKIP || qById.get(s.q).answers.some(x => x.id === s.a)));
    state.thinker = byId.has(h.get("t")) ? h.get("t") : null;
    state.more = h.get("m") === "1";
    state.mark = h.get("k") === "1";
  }
  function writeHash() {
    const h = new URLSearchParams();
    if (state.view === "tree") h.set("v", "tree");
    if (state.path.length) h.set("p", state.path.map(s => `${s.q}.${s.a}`).join(","));
    if (state.thinker) h.set("t", state.thinker);
    if (state.more) h.set("m", "1");
    if (state.mark) h.set("k", "1");
    const next = "#" + h.toString().replace(/%2C/g, ",");
    if (next !== location.hash) history.replaceState(null, "", next === "#" ? location.pathname : next);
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

  // ---------- network layout (a fixed function of the data) ----------
  const W = 1000, GUTTER = 150, RIGHT = 62, TOP = 26, LANE = 17, PAD = 9;
  const frac = [0, 0.13, 0.15, 0.19, 0.21, 0.44, 1];
  const x = d3.scaleLinear()
    .domain([-600, 450, 1200, 1300, 1560, 1800, 1950])
    .range(frac.map(f => GUTTER + 12 + f * (W - GUTTER - 12 - RIGHT)));
  const TICKS = [[-500, "500 BCE"], [1, "1 CE"], [1250, "1250"], [1600, "1600"], [1700, "1700"],
                 [1800, "1800"], [1850, "1850"], [1900, "1900"], [1950, "1950"]];
  const labelWidth = t => 10 + t.short.length * 6.3;

  const rows = [];
  let yCursor = TOP;
  for (const s of TH.schools) {
    const members = thinkers.filter(t => t.school === s.id).sort((a, b) => a.born - b.born);
    const laneEnd = [];
    for (const t of members) {
      t.x = x(t.born);
      let lane = laneEnd.findIndex(end => end + 6 <= t.x - 6);
      if (lane < 0) lane = laneEnd.length;
      laneEnd[lane] = t.x + labelWidth(t);
      t.lane = lane;
    }
    const height = Math.max(1, laneEnd.length) * LANE + 2 * PAD;
    members.forEach(t => { t.y = yCursor + PAD + t.lane * LANE + LANE / 2; });
    rows.push({ id: s.id, label: s.label, y: yCursor, height });
    yCursor += height;
  }
  const H = yCursor + 6;

  const neighbors = new Map(thinkers.map(t => [t.id, new Set([t.id])]));
  EDGES.forEach(e => { neighbors.get(e.s).add(e.t); neighbors.get(e.t).add(e.s); });

  const svg = d3.select("#net").attr("viewBox", `0 0 ${W} ${H}`);
  const gTicks = svg.append("g");
  gTicks.selectAll("g").data(TICKS).join("g").attr("class", "tick").each(function (d) {
    const g = d3.select(this), px = x(d[0]);
    g.append("line").attr("x1", px).attr("x2", px).attr("y1", TOP).attr("y2", H - 6);
    g.append("text").attr("x", px).attr("y", TOP - 9).text(d[1]);
  });
  const gRows = svg.append("g");
  rows.forEach(r => {
    gRows.append("line").attr("class", "rowline").attr("x1", 0).attr("x2", W).attr("y1", r.y).attr("y2", r.y);
    const words = r.label.split(" ");
    let lines = [r.label];
    if (r.label.length > 24) {
      let cut = 1, bestGap = Infinity;
      for (let i = 1; i < words.length; i++) {
        const gap = Math.abs(words.slice(0, i).join(" ").length - r.label.length / 2);
        if (gap < bestGap) { bestGap = gap; cut = i; }
      }
      lines = [words.slice(0, cut).join(" "), words.slice(cut).join(" ")];
    }
    const text = gRows.append("text").attr("class", "rowlabel").attr("x", 0)
      .attr("y", r.y + r.height / 2 - (lines.length - 1) * 6.5 + 4);
    lines.forEach((l, i) => text.append("tspan").attr("x", 0).attr("dy", i ? 13 : 0).text(l));
  });
  gRows.append("line").attr("class", "rowline").attr("x1", 0).attr("x2", W).attr("y1", H - 6).attr("y2", H - 6);

  const edgeSel = svg.append("g").selectAll("path").data(EDGES).join("path")
    .attr("class", d => `edge ${d.rel}`)
    .attr("d", d => {
      const a = byId.get(d.s), b = byId.get(d.t);
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
      const bend = Math.min(40, len * 0.16);
      const cx = (a.x + b.x) / 2 - (dy / len) * bend, cy = (a.y + b.y) / 2 + (dx / len) * bend;
      return `M${a.x},${a.y}Q${cx},${cy} ${b.x},${b.y}`;
    });

  let hover = null;
  const nodeSel = svg.append("g").selectAll("g").data(thinkers).join("g")
    .attr("class", d => `node ${d.field}`)
    .attr("transform", d => `translate(${d.x},${d.y})`)
    .attr("tabindex", 0).attr("role", "button")
    .attr("aria-label", d => `${d.name}, ${years(d)}`)
    .on("click", (ev, d) => set({ thinker: d.id }))
    .on("keydown", (ev, d) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); set({ thinker: d.id }); } })
    .on("mouseenter", (ev, d) => { hover = d.id; paintNetwork(); })
    .on("mouseleave", () => { hover = null; paintNetwork(); });
  nodeSel.append("circle").attr("r", 4.5);
  nodeSel.append("text").attr("x", 8).attr("y", 4).text(d => d.short);
  nodeSel.append("title").text(d => `${d.name}, ${years(d)}`);

  function paintNetwork() {
    const focus = hover || state.thinker;
    const near = focus ? neighbors.get(focus) : null;
    const marked = state.mark && answered().length ? new Set(survivors().map(t => t.id)) : null;
    nodeSel
      .classed("sel", d => d.id === state.thinker)
      .classed("mark", d => !!marked && marked.has(d.id))
      .classed("off", d => near ? !near.has(d.id) : (marked ? !marked.has(d.id) : false));
    edgeSel
      .classed("on", d => !!focus && (d.s === focus || d.t === focus))
      .classed("off", d => focus ? !(d.s === focus || d.t === focus) : !!marked);
    const note = document.getElementById("mark-note");
    note.hidden = !marked;
    if (marked) {
      note.innerHTML = `Highlighted: the ${marked.size} thinkers whose recorded positions are consistent with your ` +
        `${answered().length} answers. <button type="button" class="plain" id="unmark">Clear</button>`;
      document.getElementById("unmark").onclick = () => set({ mark: false });
    }
  }

  document.getElementById("legend").innerHTML = `
    <span><svg width="12" height="12"><circle cx="6" cy="6" r="4.5" fill="var(--ink)"/></svg>Philosopher</span>
    <span><svg width="12" height="12"><circle cx="6" cy="6" r="4.5" fill="var(--accent)"/></svg>Psychologist</span>
    <span><svg width="12" height="12"><circle cx="6" cy="6" r="4" fill="var(--accent)" stroke="var(--ink)" stroke-width="1.5"/></svg>Both</span>
    <span><svg width="30" height="10"><line x1="0" x2="30" y1="5" y2="5" stroke="var(--ink)" stroke-width="2"/></svg>Taught</span>
    <span><svg width="30" height="10"><line x1="0" x2="30" y1="5" y2="5" stroke="var(--ink)" stroke-width="0.9"/></svg>Influenced</span>
    <span><svg width="30" height="10"><line x1="0" x2="30" y1="5" y2="5" stroke="var(--ink)" stroke-width="1.1" stroke-dasharray="3 3"/></svg>Argued against</span>`;

  // ---------- text helpers ----------
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function years(t) {
    const one = y => (y < 0 ? `${-y} BCE` : y < 1000 ? `${y} CE` : `${y}`);
    const c = t.approx ? "c. " : "";
    if (t.died === null) return `born ${t.born}`;
    if (t.born < 0 && t.died < 0) return `${c}${-t.born} to ${-t.died} BCE`;
    if (t.born >= 1000) return `${c}${t.born} to ${t.died}`;
    return `${c}${one(t.born)} to ${one(t.died)}`;
  }
  const link = t => `<a data-t="${t.id}">${esc(t.name)}</a>`;
  function wire(root) {
    root.querySelectorAll("a[data-t]").forEach(a => {
      a.tabIndex = 0;
      a.onclick = () => set({ thinker: a.dataset.t });
      a.onkeydown = ev => { if (ev.key === "Enter") set({ thinker: a.dataset.t }); };
    });
  }

  // ---------- card ----------
  const REL_GROUPS = [
    ["Taught by", e => e.rel === "taught", "t", "s"],
    ["Taught", e => e.rel === "taught", "s", "t"],
    ["Influenced by", e => e.rel === "influenced", "t", "s"],
    ["Influenced", e => e.rel === "influenced", "s", "t"],
    ["Argued against", e => e.rel === "argued", "s", "t"],
    ["Criticized by", e => e.rel === "argued", "t", "s"],
  ];
  function paintCard() {
    const card = document.getElementById("card");
    const t = byId.get(state.thinker);
    if (!t) {
      card.innerHTML = `<div class="empty"><p>Click a thinker to see what they held, who shaped them, and where to start reading.</p></div>`;
      return;
    }
    const mine = new Map(answered().map(s => [s.q, s.a]));
    const p = pos.get(t.id);
    const tl = tally(t);
    const compared = tl.agree.length + tl.differ.length;

    const positions = QS.filter(q => p.has(q.id)).map(q => {
      const c = p.get(q.id);
      let you = "";
      if (mine.has(q.id)) {
        you = mine.get(q.id) === c.a
          ? `<p class="you same">Same as your answer</p>`
          : `<p class="you">You answered: ${esc(answerLabel(q.id, mine.get(q.id)))}</p>`;
      }
      return `<div class="pos"><p class="q">${esc(q.text)}</p><p class="a">${esc(answerLabel(q.id, c.a))}</p>
        <p class="r">${esc(c.reason)}</p><p class="s">${esc(c.source)}</p>${you}</div>`;
    }).join("");
    const blank = QS.length - p.size;

    const links = REL_GROUPS.map(([label, test, self, other]) => {
      const es = EDGES.filter(e => test(e) && e[self] === t.id);
      return es.map(e => `<p class="rel"><span class="kind">${label}</span> ${link(byId.get(e[other]))}
        <span class="basis">${esc(e.basis)}</span></p>`).join("");
    }).join("");

    card.innerHTML = `
      <button type="button" class="close" aria-label="Close card">Close</button>
      <h2>${esc(t.name)}</h2>
      <p class="meta">${years(t)}. ${esc(schoolLabel.get(t.school))}, ${FIELD[t.field]}.</p>
      <p>${esc(t.summary)}</p>
      ${compared ? `<p class="small">Agrees with you on ${tl.agree.length} of the ${compared} answered questions where a position is recorded.</p>` : ""}
      <h3>Positions</h3>
      ${positions}
      <p class="small" style="margin-top:8px">${blank ? `No clear position is recorded on the other ${blank} questions.` : ""}</p>
      <h3>Links</h3>
      ${links || `<p class="small">No link to another thinker in this set is recorded.</p>`}
      <h3>Reading</h3>
      <ul class="works">${t.works.map(w => `<li>${esc(w.title)}${w.entry ? `<span class="start">start here</span>` : ""}</li>`).join("")}</ul>`;
    card.querySelector(".close").onclick = () => set({ thinker: null });
    wire(card);
    card.scrollTop = 0;
  }

  // ---------- decision tree ----------
  function paintTree() {
    const { left, q, canContinue } = treeStatus();
    const list = document.getElementById("path-list");
    const ask = document.getElementById("ask");

    list.innerHTML = state.path.map((s, i) => `<li>${esc(qById.get(s.q).text)}
      <button type="button" data-i="${i}" title="Return to this question">${s.a === SKIP ? "No view" : esc(answerLabel(s.q, s.a))}</button></li>`).join("");
    list.insertAdjacentHTML("beforebegin", "");
    const none = document.querySelector(".path .none");
    if (none) none.remove();
    if (!state.path.length) list.insertAdjacentHTML("afterend", `<p class="none">Your answers will be listed here. Click one to return to that question.</p>`);
    list.querySelectorAll("button").forEach(b => {
      b.onclick = () => set({ path: state.path.slice(0, +b.dataset.i), more: false, mark: false });
    });
    document.getElementById("restart").hidden = !state.path.length;

    const names = arr => arr.slice(0, 8).map(link).join(", ") + (arr.length > 8 ? `, and ${arr.length - 8} more` : "");
    const ranked = ranking();

    if (q) {
      const order = new Map(ranked.map((r, i) => [r.t.id, i]));
      const shown = [...left].sort((a, b) => order.get(a.id) - order.get(b.id));
      ask.innerHTML = `
        <p class="step">Question ${state.path.length + 1}</p>
        <h2>${esc(q.text)}</h2>
        <p class="why">${esc(q.note)}</p>
        <div class="answers">
          ${q.answers.map(a => `<button type="button" data-a="${a.id}"><b>${esc(a.label)}</b><span>${esc(a.desc)}</span></button>`).join("")}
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
      const top = ranked.filter(r => r.agree.length > 0).slice(0, 8);
      const item = r => {
        const compared = r.agree.length + r.differ.length;
        const diff = r.differ.map(d =>
          `${esc(qById.get(d.q).text)} ${esc(answerLabel(d.q, d.theirs))} (you: ${esc(answerLabel(d.q, d.yours))})`).join("; ");
        return `<li><span class="who">${link(r.t)}</span>${stillIn.has(r.t.id) ? `<span class="tag">no disagreement</span>` : ""}
          <p class="tally">Agrees on ${r.agree.length} of ${compared} ${compared === 1 ? "question" : "questions"} where a position is recorded. ${esc(schoolLabel.get(r.t.school))}.</p>
          ${diff ? `<p class="diff">Differs on: ${diff}</p>` : ""}</li>`;
      };
      ask.innerHTML = `
        <p class="step">${n} ${n === 1 ? "question" : "questions"} answered</p>
        <h2>${top.length ? "Closest to your answers" : "No answers yet"}</h2>
        <p class="why">${top.length
          ? `The list ranks every thinker by agreements minus disagreements, so a thinker who differs from you once can still rank high.
             ${left.length} ${left.length === 1 ? "thinker has" : "thinkers have"} no recorded disagreement with you: ${names(left)}.`
          : "Every question was passed over, so there is nothing to compare."}</p>
        <ol class="result">${top.map(item).join("")}</ol>
        <div class="actions">
          ${canContinue ? `<button type="button" class="plain primary" id="more">Answer the remaining questions</button>` : ""}
          ${n ? `<button type="button" class="plain" id="show">Show the consistent thinkers in the network</button>` : ""}
        </div>`;
      const more = document.getElementById("more");
      if (more) more.onclick = () => set({ more: true });
      const show = document.getElementById("show");
      if (show) show.onclick = () => set({ view: "network", mark: true });
    }
    wire(ask);
  }

  // ---------- controls ----------
  document.querySelectorAll(".seg button").forEach(b => { b.onclick = () => set({ view: b.dataset.view }); });
  document.getElementById("restart").onclick = () => set({ path: [], more: false, mark: false });
  const search = document.getElementById("search");
  document.getElementById("thinker-list").innerHTML =
    [...thinkers].sort((a, b) => a.name.localeCompare(b.name)).map(t => `<option value="${esc(t.name)}">`).join("");
  search.addEventListener("change", () => {
    const v = search.value.trim().toLowerCase();
    const hit = thinkers.find(t => t.name.toLowerCase() === v) || thinkers.find(t => t.name.toLowerCase().includes(v));
    if (v && hit) { search.value = ""; set({ thinker: hit.id }); }
  });

  function render() {
    document.querySelectorAll(".seg button").forEach(b => b.classList.toggle("on", b.dataset.view === state.view));
    document.getElementById("network").hidden = state.view !== "network";
    document.getElementById("tree").hidden = state.view !== "tree";
    paintNetwork();
    if (state.view === "tree") paintTree();
    paintCard();
  }

  window.addEventListener("hashchange", () => { readHash(); render(); });
  readHash();
  render();
})();
