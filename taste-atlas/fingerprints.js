/* Taste atlas, fingerprint matrix. State lives in the URL hash: #i=<item id>&s=<sort key>
   Sort keys: near, warm, group, name, or d:<descriptor>. An empty key means "near" when an item is picked, else the default. */
(async function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const esc = t => String(t).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = v => (typeof v === "number" && isFinite(v) ? v : null);
  const cap = t => (t ? t[0].toUpperCase() + t.slice(1) : t);
  const listOf = a => (a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]);

  /* Four category colors, chosen by the search described in the page footer. */
  const COLORS = { wine: "#8F2639", coffee: "#B26232", cocktail: "#0D9298", perfume: "#6A368B" };
  const SPARE = ["#8F2639", "#B26232", "#0D9298", "#6A368B"];
  const PLURAL = { cocktail: "Cocktails" };
  const GROUP_WORD = { wine: "style", coffee: "region", cocktail: "family", perfume: "house" };
  const STRONG = 3;   // a descriptor counts as shared when both items score at least this
  const NEAR_N = 3;   // matches listed per category

  /* ---------- data, read defensively ---------- */
  let data;
  try {
    data = await fetch("data/atlas.json").then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
  } catch (e) {
    $("matrix").innerHTML = `<p class="note">The data file did not load (${esc(e && e.message || e)}). Serve the taste-atlas folder over HTTP and open this page from there.</p>`;
    return;
  }
  const raw = (Array.isArray(data.items) ? data.items : []).filter(d => d && d.id != null && Array.isArray(d.scores));
  const width = raw.reduce((m, d) => Math.max(m, d.scores.length), 0);
  const DESC = Array.isArray(data.descriptors) && data.descriptors.length
    ? data.descriptors.map(String)
    : Array.from({ length: width }, (_, i) => "descriptor " + (i + 1));
  const items = raw.map(d => ({
    id: String(d.id),
    name: String(d.name == null ? d.id : d.name),
    cat: String(d.cat == null ? "other" : d.cat),
    group: d.group == null ? "" : String(d.group),
    summary: d.summary == null ? "" : String(d.summary),
    sources: Array.isArray(d.sources) ? d.sources.filter(u => /^https?:\/\//.test(u)) : [],
    check: d.check ? String(d.check) : "",
    details: Array.isArray(d.details) ? d.details.filter(p => Array.isArray(p) && p.length >= 2)
      : d.details && typeof d.details === "object" ? Object.entries(d.details) : [],
    warm: num(d.warm),
    s: DESC.map((_, i) => num(d.scores[i])),
  }));
  const byId = new Map(items.map(d => [d.id, d]));
  const present = new Set(items.map(d => d.cat));
  const CATS = (Array.isArray(data.categories) ? data.categories.map(String) : []).filter(c => present.has(c));
  for (const c of present) if (!CATS.includes(c)) CATS.push(c);
  const byCat = new Map(CATS.map(c => [c, items.filter(d => d.cat === c)]));
  const MAX = Math.max(5, ...items.flatMap(d => d.s.filter(v => v != null)));
  const color = c => COLORS[c] || SPARE[CATS.indexOf(c) % SPARE.length];
  const label = c => PLURAL[c] || cap(c);
  const hasWarm = items.length > 0 && items.every(d => d.warm != null);
  const DEFAULT_SORT = hasWarm ? "warm" : "name";

  /* Mean score per descriptor in each category, over the items that have a score. */
  const MEAN = new Map(CATS.map(c => [c, DESC.map((_, i) => {
    const v = byCat.get(c).map(d => d.s[i]).filter(x => x != null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  })]));

  /* ---------- nearness ---------- */
  function rms(a, b) {
    let n = 0, sum = 0;
    for (let i = 0; i < DESC.length; i++) {
      if (a.s[i] == null || b.s[i] == null) continue;
      sum += (a.s[i] - b.s[i]) ** 2; n++;
    }
    return n ? Math.sqrt(sum / n) : null;
  }
  const sharedIdx = (a, b) => DESC.map((_, i) => i).filter(i => a.s[i] != null && b.s[i] != null && a.s[i] >= STRONG && b.s[i] >= STRONG);
  function widestGap(a, b) {
    let best = -1, gap = 0;
    for (let i = 0; i < DESC.length; i++) {
      if (a.s[i] == null || b.s[i] == null) continue;
      const g = Math.abs(a.s[i] - b.s[i]);
      if (g > gap) { gap = g; best = i; }
    }
    return best;
  }
  const byDist = dist => (a, b) => {
    const x = dist.get(a.id), y = dist.get(b.id);
    if (x == null || y == null) return x == null ? (y == null ? a.name.localeCompare(b.name) : 1) : -1;
    return x - y || a.name.localeCompare(b.name);
  };
  /* For a picked item: distance to every item, and the nearest few in each category (the pick itself left out). */
  function neighbours(sel) {
    const dist = new Map(items.map(o => [o.id, rms(sel, o)]));
    const top = new Map(CATS.map(c => [c, byCat.get(c).filter(o => o.id !== sel.id && dist.get(o.id) != null).sort(byDist(dist)).slice(0, NEAR_N)]));
    const rank = new Map();
    for (const l of top.values()) l.forEach((o, k) => rank.set(o.id, k + 1));
    return { dist, top, rank };
  }

  /* ---------- state ---------- */
  const state = { i: null, s: "" };
  const validSort = s => s === "near" || s === "group" || s === "name" || (s === "warm" && hasWarm) || (s.startsWith("d:") && DESC.includes(s.slice(2)));
  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    state.i = byId.has(p.get("i")) ? p.get("i") : null;
    const s = p.get("s") || "";
    state.s = validSort(s) ? s : "";
  }
  function writeHash() {
    const p = new URLSearchParams();
    if (state.i) p.set("i", state.i);
    if (state.s) p.set("s", state.s);
    const h = p.toString().replace(/%3A/g, ":");
    if (h !== location.hash.slice(1)) history.replaceState(null, "", h ? "#" + h : location.pathname + location.search);
  }
  const cur = () => (state.i ? byId.get(state.i) : null);
  function sortKey() {
    if (state.s === "near" || state.s === "") return cur() ? "near" : DEFAULT_SORT;
    return state.s;
  }
  let refocus = null;
  function set(patch) { Object.assign(state, patch); writeHash(); render(); }
  const narrow = () => window.innerWidth <= 980;
  function pick(id, fromUser) {
    set({ i: id });
    if (fromUser && id && narrow()) $("card").scrollIntoView({ block: "start" });
  }

  /* ---------- cells ---------- */
  function cell(v, extra) {
    if (v == null) return `<i class="c na${extra}"></i>`;
    if (v <= 0) return `<i class="c z${extra}"></i>`;
    return `<i class="c${extra}" style="--v:${Math.min(1, v / MAX).toFixed(3)}"></i>`;
  }
  const fmt = v => (Number.isInteger(v) ? String(v) : v.toFixed(1));
  const scoreLine = o => DESC.map((d, i) => `${d} ${o.s[i] == null ? "none" : fmt(o.s[i])}`).join(", ");

  /* ---------- matrix ---------- */
  function comparator(key, nb) {
    const name = (a, b) => a.name.localeCompare(b.name);
    if (key === "near" && nb) return byDist(nb.dist);
    if (key === "warm") return (a, b) => a.warm - b.warm || name(a, b);
    if (key === "group") return (a, b) => a.group.localeCompare(b.group) || name(a, b);
    if (key.startsWith("d:")) {
      const i = DESC.indexOf(key.slice(2));
      return (a, b) => {
        const x = a.s[i], y = b.s[i];
        if (x == null || y == null) return x == null ? (y == null ? name(a, b) : 1) : -1;
        return y - x || name(a, b);
      };
    }
    return name;
  }
  function drawMatrix(nb) {
    const sel = cur(), key = sortKey(), cmp = comparator(key, nb);
    const sortedBy = key.startsWith("d:") ? DESC.indexOf(key.slice(2)) : -1;
    const strong = DESC.map((_, i) => !!sel && sel.s[i] != null && sel.s[i] >= STRONG);
    const on = i => (strong[i] ? " on" : "");
    const m = $("matrix");
    m.classList.toggle("has-sel", !!sel);
    m.style.setProperty("--n", DESC.length);
    m.style.setProperty("--k", Math.max(1, CATS.length));
    m.innerHTML = CATS.map(c => {
      const list = byCat.get(c).slice().sort(cmp);
      const mean = MEAN.get(c);
      let h = `<section class="col" style="--col:${color(c)}" aria-label="${esc(label(c))}">`;
      h += `<h2><span class="sw"></span>${esc(label(c))} <span class="n">${list.length}</span></h2>`;
      h += `<div class="r lab"><span class="nm"></span>${DESC.map((d, i) =>
        `<span class="dl${i === sortedBy ? " by" : ""}${on(i)}" role="button" tabindex="0" data-sort="${esc(d)}" title="Order rows by ${esc(d)}">${esc(d)}</span>`).join("")}${sel ? `<span class="d">dist.</span>` : ""}</div>`;
      if (sel) {
        h += `<div class="r ref" title="${esc(sel.name + ". " + scoreLine(sel))}"><span class="nm">${esc(sel.name)}</span>${sel.s.map(v => cell(v, "")).join("")}<span class="d">pick</span></div>`;
      }
      h += `<div class="r avg" title="${esc("Average over this column. " + DESC.map((d, i) => `${d} ${mean[i] == null ? "none" : mean[i].toFixed(1)}`).join(", "))}"><span class="nm">average</span>${mean.map((v, i) => cell(v, on(i))).join("")}${sel ? `<span class="d"></span>` : ""}</div>`;
      for (const o of list) {
        const isSel = !!sel && o.id === sel.id, rk = nb ? nb.rank.get(o.id) : 0;
        const sh = rk ? new Set(sharedIdx(sel, o)) : null;
        const d = nb ? nb.dist.get(o.id) : null;
        h += `<div class="r it${isSel ? " sel" : ""}${rk ? " top" : ""}" role="button" tabindex="0" data-id="${esc(o.id)}" title="${esc(o.name + (o.group ? " (" + o.group + "). " : ". ") + scoreLine(o))}">`
          + `<span class="nm">${rk ? `<b class="rk">${rk}</b>` : ""}${esc(o.name)}</span>`
          + o.s.map((v, i) => cell(v, on(i) + (sh && sh.has(i) ? " sh" : ""))).join("")
          + (sel ? `<span class="d">${isSel ? "" : d == null ? "" : d.toFixed(2)}</span>` : "")
          + `</div>`;
      }
      return h + `</section>`;
    }).join("");
    if (refocus) {
      for (const el of m.querySelectorAll(refocus.sel)) {
        if (el.dataset[refocus.key] === refocus.value) { el.focus({ preventScroll: true }); break; }
      }
      refocus = null;
    }
  }

  /* ---------- legend ---------- */
  function drawLegend() {
    const steps = Array.from({ length: 6 }, (_, k) => k);
    $("legend").innerHTML =
      `<div class="lg">${CATS.map(c => `<span class="key" style="--col:${color(c)}"><span class="sw"></span>${esc(label(c))}</span>`).join("")}</div>`
      + `<div class="lg scale" style="--col:var(--ink)"><span class="cap">Score</span>${steps.map(k =>
        `<span class="step">${cell(k * MAX / 5, "")}<em>${fmt(k * MAX / 5)}</em></span>`).join("")}<span class="step">${cell(null, "")}<em>no score</em></span></div>`
      + `<div class="lg"><span class="key"><i class="c sh demo" style="--v:.8;--col:var(--ink-2)"></i>strong in both</span>`
      + `<span class="key"><i class="c on demo" style="--v:.8;--col:var(--ink-2)"></i>strong in your pick</span>`
      + `<span class="key"><b class="rk">1</b>closest in its column</span></div>`;
  }

  /* ---------- card ---------- */
  function scoreBars(it) {
    const mean = MEAN.get(it.cat);
    return `<div class="bars" style="--col:${color(it.cat)}">${DESC.map((d, i) => {
      const v = it.s[i];
      const tick = mean[i] == null ? "" : `<span class="tick" style="left:${(Math.min(1, mean[i] / MAX) * 100).toFixed(1)}%"></span>`;
      return `<div class="bar${v != null && v >= STRONG ? " hi" : ""}"><span class="bn">${esc(d)}</span>`
        + (v == null ? `<span class="none">no score</span><span class="bv"></span>`
          : `<span class="track"><span class="fill" style="width:${(Math.min(1, v / MAX) * 100).toFixed(1)}%"></span>${tick}</span><span class="bv">${fmt(v)}</span>`)
        + `</div>`;
    }).join("")}</div>`;
  }
  function why(a, b) {
    const sh = sharedIdx(a, b).map(i => DESC[i]);
    const g = widestGap(a, b);
    const first = sh.length ? `Both score ${STRONG} or more on ${listOf(sh)}.`
      : `They share no strong descriptor, and they sit close because both score low on most.`;
    const second = g < 0 ? ` They match on every descriptor they share.`
      : ` They differ most on ${DESC[g]} (${fmt(a.s[g])} against ${fmt(b.s[g])}).`;
    return first + second;
  }
  function drawCard(nb) {
    const card = $("card"), it = cur();
    if (!it) {
      card.innerHTML = `<h2 class="quiet">Pick an item</h2>
        <p>Click any row, or type a name in the box above. This panel then shows the scores of your pick, the closest ${NEAR_N} items in every category, and the descriptors that explain each match.</p>
        <p class="small">The matrix holds ${items.length} items in ${CATS.length} categories, scored from 0 to ${fmt(MAX)} on ${DESC.length} descriptors (${esc(listOf(DESC))}). Click a descriptor name above any column to rank every column by that descriptor.</p>`;
      return;
    }
    const pair = (o, c) => `<div class="item" style="--col:${color(c)}"><p class="head"><span class="sw"></span><button type="button" class="go" data-id="${esc(o.id)}">${esc(o.name)}</button> <span class="dd">distance ${nb.dist.get(o.id).toFixed(2)}</span></p><p class="body">${esc(why(it, o))}</p></div>`;
    let h = `<button type="button" class="close" data-close="1">Close</button>
      <h2>${esc(it.name)}</h2>
      <p class="meta" style="--col:${color(it.cat)}"><span class="sw"></span>${esc(cap(it.cat))}${it.group ? " · " + esc(it.group) : ""}</p>`;
    if (it.summary) h += `<p>${esc(it.summary)}</p>`;
    h += `<button type="button" class="jump" data-jump="1">See the reordered matrix</button>`;
    h += `<h3>Scores</h3>${scoreBars(it)}<p class="small">The tick on each bar marks the average ${esc(it.cat)}.</p>`;
    for (const c of CATS) {
      if (c === it.cat) continue;
      const l = nb.top.get(c);
      h += `<h3>Closest ${esc(label(c).toLowerCase())}</h3>` + (l.length ? l.map(o => pair(o, c)).join("") : `<p class="small">Nothing to compare.</p>`);
    }
    const own = nb.top.get(it.cat) || [];
    if (own.length) h += `<h3>Closest in the same category</h3>` + own.map(o => pair(o, it.cat)).join("");
    if (it.details.length) h += `<h3>Details</h3><dl>${it.details.map(p => `<dt>${esc(p[0])}</dt><dd>${esc(p[1])}</dd>`).join("")}</dl>`;
    if (it.sources.length || it.check) h += `<h3>Sources</h3>${it.check ? `<p class="small">Check label: ${esc(it.check)}.</p>` : ""}<p class="small">${it.sources.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(new URL(u).hostname.replace(/^www\./, ""))}</a>`).join(", ")}</p>`;
    const related = it.group ? byCat.get(it.cat).filter(o => o.group === it.group && o.id !== it.id) : [];
    if (related.length) {
      h += `<h3>Same ${esc(GROUP_WORD[it.cat] || "group")}</h3><p>${related.map(o => `<button type="button" class="go" data-id="${esc(o.id)}">${esc(o.name)}</button>`).join(", ")}</p>`;
    }
    card.innerHTML = h;
    card.scrollTop = 0;
  }

  /* ---------- controls ---------- */
  const sortSel = $("sort");
  sortSel.innerHTML = `<option value="near">Closeness to your pick</option>`
    + (hasWarm ? `<option value="warm">Fresh to warm</option>` : "")
    + `<option value="group">Group</option><option value="name">Name</option>`
    + `<optgroup label="Strongest first">${DESC.map(d => `<option value="d:${esc(d)}">${esc(cap(d))}</option>`).join("")}</optgroup>`;
  sortSel.addEventListener("change", () => set({ s: sortSel.value }));
  $("names").innerHTML = items.map(d => `<option value="${esc(d.name)}"></option>`).join("");
  const search = $("search");
  function runSearch() {
    const q = search.value.trim().toLowerCase();
    if (!q) return;
    const hit = items.find(d => d.name.toLowerCase() === q) || items.find(d => d.name.toLowerCase().startsWith(q))
      || items.find(d => d.name.toLowerCase().includes(q));
    if (hit) { search.value = ""; pick(hit.id, true); }
  }
  search.addEventListener("change", runSearch);
  search.addEventListener("keydown", e => { if (e.key === "Enter") runSearch(); });

  function act(target, viaKey) {
    const row = target.closest("[data-id]");
    if (row) {
      if (viaKey && row.classList.contains("it")) refocus = { sel: ".it", key: "id", value: row.dataset.id };
      pick(row.dataset.id, true);
      return true;
    }
    const lab = target.closest("[data-sort]");
    if (lab) {
      const s = "d:" + lab.dataset.sort;
      if (viaKey) refocus = { sel: ".dl", key: "sort", value: lab.dataset.sort };
      set({ s: state.s === s ? "" : s });
      return true;
    }
    if (target.closest("[data-close]")) { pick(null, false); return true; }
    if (target.closest("[data-jump]")) { $("matrix").scrollIntoView({ block: "start" }); return true; }
    return false;
  }
  for (const id of ["matrix", "card"]) {
    $(id).addEventListener("click", e => { act(e.target, false); });
    $(id).addEventListener("keydown", e => {
      if (e.key !== "Enter" && e.key !== " ") return;
      if (e.target.tagName === "BUTTON") return;            // a real button fires its own click
      if (act(e.target, true)) e.preventDefault();
    });
  }

  /* ---------- fit: pick a row height that keeps every column on one screen when the window allows it ---------- */
  function fit() {
    const m = $("matrix"), w = window.innerWidth;
    let rh = 15, cs = w <= 520 ? 7 : 9;
    if (w > 980) {
      const top = m.getBoundingClientRect().top + window.scrollY;
      const rows = Math.max(1, ...CATS.map(c => byCat.get(c).length)) + 2;   // plus the pick and the average
      rh = Math.max(11, Math.min(16, Math.floor((window.innerHeight - top - 12 - 84) / rows)));
      cs = Math.min(9, rh - 3);
    }
    m.style.setProperty("--rh", rh + "px");
    m.style.setProperty("--cs", cs + "px");
    m.style.setProperty("--fs", Math.max(10, Math.min(12, rh - 3)) + "px");
  }

  /* ---------- render ---------- */
  function render() {
    const sel = cur(), nb = sel ? neighbours(sel) : null;
    $("layout").classList.toggle("picked", !!sel);
    sortSel.options[0].disabled = !sel;
    sortSel.value = sortKey();
    drawMatrix(nb);
    drawCard(nb);
  }
  $("sub").textContent = `${items.length} items in ${CATS.length} categories, each as a row of ${DESC.length} descriptor scores.`;
  drawLegend();
  fit();
  let raf = 0;
  window.addEventListener("resize", () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(fit); });
  window.addEventListener("hashchange", () => { readHash(); render(); });
  readHash();
  render();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
})();
