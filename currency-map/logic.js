/* Currency map: pure logic for the scenario table and the anchor network.
   No DOM and no D3 here, so node can test every rule: node scripts/test_logic.js
   Every rule below is fixed from the class definitions in the "Classification" sheet of
   raw/ERA_Classification_Monthly_1940-2025.xlsx (Ilzetzki, Reinhart and Rogoff). */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CMLogic = api;
})(typeof self !== "undefined" ? self : this, function () {
  const START = 1946, END = 2025;
  const COARSE_OF_FINE = { 1: 1, 2: 1, 3: 1, 4: 1, 5: 2, 6: 2, 7: 2, 8: 2, 9: 3, 10: 3, 11: 3, 12: 3, 13: 4, 14: 5, 15: 6 };

  /* ---------- what each fine class implies when the anchor moves ----------
     one    the class is a peg with no band: the currency moves one for one with the anchor
     band   the class states a band of w either side: the currency moves with the anchor inside it
     crawl  de facto crawling peg: the currency moves with the anchor, and the class states no band width
     open   the class states only a minimum band width, so it sets no outer limit
     none   the class sets no link (floats, free fall, missing data), or joins a band with managed floating */
  const FINE_RULE = {
    // No separate legal tender or currency union. A country that uses the anchor itself moves with it by identity.
    // For a currency union the definition states no rule. The page treats the shared currency as fixed to the anchor
    // that the anchor file names, and labels that as a convention of the page.
    1: { kind: "one" },
    2: { kind: "one" },            // Pre announced peg or currency board arrangement
    3: { kind: "band", w: 0.02 },  // Pre announced horizontal band narrower than or equal to +/-2%
    4: { kind: "one" },            // De facto peg
    5: { kind: "band", w: 0.01 },  // Pre announced crawling peg; de facto moving band narrower than or equal to +/-1%
    6: { kind: "band", w: 0.02 },  // Pre announced crawling band, or de facto horizontal band, narrower than or equal to +/-2%
    7: { kind: "crawl" },          // De facto crawling peg
    8: { kind: "band", w: 0.02 },  // De facto crawling band narrower than or equal to +/-2%
    9: { kind: "open" },           // Pre announced crawling band wider than or equal to +/-2%
    10: { kind: "band", w: 0.05 }, // De facto crawling band narrower than or equal to +/-5%
    11: { kind: "band", w: 0.02 }, // Moving band narrower than or equal to +/-2%
    12: { kind: "none" },          // De facto moving band +/-5% / Managed floating: the class does not separate the two
    13: { kind: "none" },          // Freely floating
    14: { kind: "none" },          // Freely falling
    15: { kind: "none" },          // Dual market in which parallel market data is missing
  };
  const TIED = { one: 1, band: 1, crawl: 1 };

  // "USD-EUR" and "0.2EUR+0.5RUB+0.3USD" name baskets. Returns the currency codes inside an anchor label.
  function anchorParts(a) {
    if (a == null || a === "Freely_falling") return [];
    return String(a).split(/[-+]/).map((p) => p.replace(/^[0-9.]+/, "")).filter(Boolean);
  }
  const isBasket = (a) => a === "SDR" || anchorParts(a).length > 1;

  /* Implication of a move of the chosen anchor for one country.
     get(iso) -> { fine, anchor } for the year. issuer: anchor code -> issuing country (the euro has none).
     Returns { cat, lo, hi, w, crawl, via }:
       cat  self | one | band | crawl | basket | ref | other | nodata
       lo, hi  the currency's value against the anchor stays within [lo, hi] times its starting value
       via  currencies the link runs through when the country pegs to a currency that itself follows the anchor */
  function implication(iso, chosen, get, issuer) {
    const first = get(iso);
    // The issuer is the anchor itself, unless the classification records that it has no separate legal tender in
    // this year and uses another currency (class 1 with a different anchor, as Germany does under the euro).
    if (issuer[chosen] === iso && !(first && first.fine === 1 && first.anchor != null && first.anchor !== chosen)) return { cat: "self" };
    if (!first || first.fine == null) return { cat: "nodata" };
    let lo = 1, hi = 1, crawl = false, banded = false;
    const via = [], seen = new Set([iso]);
    let cur = first;
    for (let depth = 0; depth < 6; depth++) {
      const rule = FINE_RULE[cur.fine];
      const a = cur.anchor;
      if (!rule || a == null || a === "Freely_falling") return { cat: "other", anchor: first.anchor };
      if (isBasket(a)) {
        if (depth === 0 && anchorParts(a).includes(chosen)) return { cat: TIED[rule.kind] ? "basket" : "ref", rule: rule.kind };
        return { cat: "other", anchor: first.anchor };
      }
      if (!TIED[rule.kind]) {
        // A float or an open band. It counts as a reference to the chosen anchor only when it names that anchor directly.
        return depth === 0 && a === chosen ? { cat: "ref", rule: rule.kind } : { cat: "other", anchor: first.anchor };
      }
      if (rule.kind === "band") { lo *= 1 - rule.w; hi *= 1 + rule.w; banded = true; }
      if (rule.kind === "crawl") crawl = true;
      if (a === chosen) {
        const cat = banded ? "band" : crawl ? "crawl" : "one";
        return { cat, lo, hi, w: banded ? (hi - lo) / 2 : 0, crawl, via };
      }
      // The country follows another currency. Follow that currency's issuer, if it has one and it is a different country.
      const next = issuer[a];
      if (!next || seen.has(next)) return { cat: "other", anchor: first.anchor };
      const nx = get(next);
      if (!nx || nx.fine == null) return { cat: "other", anchor: first.anchor };
      via.push(a); seen.add(next); cur = nx;
    }
    return { cat: "other", anchor: first.anchor };
  }

  // Range of the currency's move against the rest of the world when the anchor moves by m (a fraction, -0.1 for a 10% fall).
  function impliedRange(imp, m) {
    if (!imp || !(imp.cat === "one" || imp.cat === "band" || imp.cat === "crawl")) return null;
    return { lo: (1 + m) * imp.lo - 1, hi: (1 + m) * imp.hi - 1, mid: m };
  }

  /* ---------- the record, from the Bank for International Settlements rates ---------- */
  // rates[iso] = { start: "YYYY-MM", v: [units of local currency per US dollar, month end] }
  function decValue(rates, iso, year) {
    const s = rates[iso];
    if (!s) return null;
    const sy = +s.start.slice(0, 4), sm = +s.start.slice(5, 7);
    const i = (year - sy) * 12 + (12 - sm);
    const v = i >= 0 && i < s.v.length ? s.v[i] : null;
    return v > 0 ? v : null;
  }
  // Natural log of (local units per dollar this December / the December before). Positive: the currency lost value against the dollar.
  function logLoss(rates, iso, year) {
    const a = decValue(rates, iso, year - 1), b = decValue(rates, iso, year);
    return a && b ? Math.log(b / a) : null;
  }
  function median(xs) {
    const s = xs.filter((x) => x != null && isFinite(x)).sort((p, q) => p - q);
    if (!s.length) return null;
    const h = s.length >> 1;
    return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
  }
  /* Convention of this page: a currency that more than doubles in value against the dollar between two Decembers
     is read as a change of units in the rates file (a new currency replacing an old one), so the page shows
     "series break" in place of a figure. The threshold is fixed here and applies to every country and year. */
  const BREAK_LOG = -Math.log(2);
  // Which country's series carries each anchor currency in the rates file.
  function rateIsoOf(anchor, issuer) { return anchor === "EUR" ? "EMU" : issuer[anchor] || null; }

  /* Build every table row for one year, one anchor.
     opts: { isos, get(iso, year), issuer, rates, year, chosen }
     The "outside" group fixes the neutral base: one vote per currency that the rule does not tie to the anchor.
     Out of the vote: the anchor, currencies tied to it (one, band, crawl, basket), countries with no currency of
     their own (class 1), currencies in free fall (class 14) and dual markets (class 15). The euro votes once. */
  function scenarioRows(opts) {
    const { isos, get, issuer, rates, year, chosen } = opts;
    const g = (iso) => get(iso, year);
    const aIso = rateIsoOf(chosen, issuer);
    // The rates are units per US dollar, so the dollar's own change is zero by definition in every year.
    const lossOf = (iso) => (iso === issuer.USD ? 0 : logLoss(rates, iso, year));
    // The anchor is live when at least one country in the classification names it in this year, alone or in a basket.
    // In other years the rates file has no separate currency to measure against (the German mark after the euro).
    const live = isos.some((iso) => { const c = g(iso); return !!c && anchorParts(c.anchor).includes(chosen); });
    const aRaw = aIso && live ? lossOf(aIso) : null;
    const aLoss = aRaw != null && aRaw < BREAK_LOG ? null : aRaw;
    const rows = [], votes = [];
    let euroUsers = 0;
    for (const iso of isos) {
      const cur = g(iso) || { fine: null, anchor: null };
      const imp = implication(iso, chosen, g, issuer);
      let loss = lossOf(iso);
      const brk = loss != null && loss < BREAK_LOG;
      if (brk) loss = null;
      rows.push({ iso, fine: cur.fine, anchor: cur.anchor, imp, loss, brk });
      if (cur.fine === 1 && cur.anchor === "EUR") euroUsers++;
      const outside = imp.cat === "ref" || imp.cat === "other";
      if (outside && cur.fine !== 1 && cur.fine !== 14 && cur.fine !== 15 && loss != null) votes.push(loss);
    }
    if (euroUsers && chosen !== "EUR") { const e = logLoss(rates, "EMU", year); if (e != null && e >= BREAK_LOG) votes.push(e); }
    const med = median(votes);
    const pct = (logRel) => (logRel == null ? null : Math.exp(-logRel) - 1);
    for (const r of rows) {
      r.vsAnchor = r.imp.cat === "self" || r.loss == null || aLoss == null ? null : pct(r.loss - aLoss);
      r.vsOutside = r.loss == null || med == null ? null : pct(r.loss - med);
    }
    return { rows, live, voters: votes.length, anchorVsOutside: aLoss == null || med == null ? null : pct(aLoss - med) };
  }

  function scenarioCounts(rows) {
    const c = { self: 0, one: 0, band: 0, crawl: 0, basket: 0, ref: 0, other: 0, nodata: 0, via: 0, shared: 0 };
    for (const r of rows) {
      c[r.imp.cat]++;
      if (r.imp.via && r.imp.via.length) c.via++;
      if (r.imp.cat === "one" && r.fine === 1) c.shared++;   // no currency of its own
    }
    c.carried = c.one + c.band + c.crawl;
    c.untouched = c.ref + c.other;
    return c;
  }

  /* ---------- network layout ----------
     Each anchor currency is a hub with a fixed home. A country sits on a ring around its hub, and the ring says
     how tight the regime is: 0 peg, 1 crawling peg or narrow band, 2 managed float or wide band,
     3 reference only (free float) or tightness unknown (free fall, dual market).
     Ring radii are fixed per hub from the largest membership in any year, so a ring never moves. Around a ring a
     country aims for a fixed angle of its own; the layout only pushes neighbours apart when they would overlap. */
  const NET = { W: 980, H: 700, nodeR: 4.6, pitch: 11.6, ringGap: 11.4, tierGap: 5, hubGap: 13, fill: 0.9 };
  const tierOf = (fine) => { const c = COARSE_OF_FINE[fine] || 0; return c >= 1 && c <= 3 ? c - 1 : 3; };
  const hubIdOf = (a) => (isBasket(a) ? "BASKET" : a);
  const hubR = (id, big) => (big ? 17 : 9);
  const BIG = { USD: 1, EUR: 1, GBP: 1, FRF: 1, DEM: 1, RUB: 1 };
  const APART = ["FALL", "NONE", "OWN"];

  // Membership of every hub in one year. A country that issues a hub currency is the hub and is not drawn twice.
  function netGroups(year, isos, get, issuer) {
    const hubs = {}, apart = { FALL: [], NONE: [], OWN: [] }, out = { nodata: [] };
    const cur = {};
    for (const iso of isos) cur[iso] = get(iso, year) || { fine: null, anchor: null };
    for (const iso of isos) {
      const a = cur[iso].anchor;
      if (a != null && a !== "Freely_falling") { const h = hubIdOf(a); hubs[h] = hubs[h] || { id: h, members: [], issuer: null, parent: null }; }
    }
    for (const h of Object.keys(hubs)) {
      const I = issuer[h];
      if (h !== "EUR" && h !== "BASKET" && I && cur[I]) hubs[h].issuer = I;
    }
    const isHub = {};
    for (const h of Object.keys(hubs)) if (hubs[h].issuer) isHub[hubs[h].issuer] = h;
    for (const iso of isos) {
      const { fine, anchor } = cur[iso];
      if (isHub[iso]) {
        const hub = hubs[isHub[iso]];
        hub.fine = fine; hub.anchor = anchor;
        if (anchor != null && anchor !== "Freely_falling" && hubIdOf(anchor) !== hub.id) { hub.parent = hubIdOf(anchor); hub.tier = tierOf(fine); }
        continue;
      }
      if (anchor == null && fine == null) { out.nodata.push(iso); continue; }
      if (anchor === "Freely_falling" || (anchor == null && fine === 14)) { apart.FALL.push(iso); continue; }
      if (anchor == null) { apart.NONE.push(iso); continue; }
      hubs[hubIdOf(anchor)].members.push({ iso, tier: tierOf(fine), fine, anchor });
    }
    // A country whose reference is its own currency, and that no other country follows, is not a hub. It sits apart.
    for (const h of Object.values(hubs)) {
      if (h.issuer && !h.members.length && !h.parent) { apart.OWN.push(h.issuer); delete hubs[h.id]; }
    }
    return { hubs, apart, nodata: out.nodata };
  }

  // Fixed design, computed once from all years: ring radii for each hub and tier, and the room each apart group needs.
  function netDesign(isos, get, issuer) {
    const max = {}, apartMax = { FALL: 0, NONE: 0, OWN: 0 };
    for (let y = START; y <= END; y++) {
      const g = netGroups(y, isos, get, issuer);
      for (const h of Object.values(g.hubs)) {
        const m = (max[h.id] = max[h.id] || [0, 0, 0, 0]);
        const n = [0, 0, 0, 0];
        for (const mem of h.members) n[mem.tier]++;
        for (let t = 0; t < 4; t++) m[t] = Math.max(m[t], n[t]);
      }
      for (const k of APART) apartMax[k] = Math.max(apartMax[k], g.apart[k].length);
    }
    const design = {};
    for (const [id, m] of Object.entries(max)) {
      let r = hubR(id, BIG[id]) + NET.hubGap, outer = hubR(id, BIG[id]);
      const tiers = [];
      for (let t = 0; t < 4; t++) {
        const rings = [];
        let left = m[t];
        while (left > 0) {
          const cap = Math.max(1, Math.floor((2 * Math.PI * r) / NET.pitch * NET.fill));
          rings.push({ r, cap }); left -= cap; outer = r; r += NET.ringGap;
        }
        // A tier that this hub never uses still keeps its step, so that a looser regime always sits farther out.
        if (!rings.length) r += NET.ringGap; else r += NET.tierGap;
        tiers.push(rings);
      }
      design[id] = { tiers, max: m, radius: outer + NET.nodeR + 2, total: m[0] + m[1] + m[2] + m[3] };
    }
    return { hubs: design, apartMax };
  }

  /* Fixed homes. The six large hubs and the basket group are placed by hand so that their largest extents never
     touch; the small hubs take fixed slots. The euro takes the home of the franc or the mark, whichever had more
     followers in December 1998, so that the fewest countries move when the euro starts in 1999. */
  const HOME = {
    USD: [272, 300], GBP: [566, 150], FRF: [806, 190], DEM: [650, 400], RUB: [885, 425], BASKET: [462, 470],
    INR: [80, 470], AUD: [70, 615], BEF: [212, 618], PTE: [358, 624], ZAR: [488, 648], CNY: [590, 630],
  };
  // Two rows of four slots. The third number is 1 when the hub's label goes below the hub. Neighbours in a row
  // alternate, because a currency name is wider than the space between two slots.
  const SLOTS = [[696, 560, 0], [778, 560, 1], [860, 560, 0], [942, 560, 1], [778, 652, 1], [696, 652, 0], [860, 652, 0], [942, 652, 1]];
  const APART_BOX = { FALL: { x: 30, y: 52, cols: 12 }, NONE: { x: 212, y: 52, cols: 7 }, OWN: { x: 376, y: 52, cols: 4 } };
  function netHomes(design, isos, get, issuer) {
    const home = {};
    for (const [id, p] of Object.entries(HOME)) home[id] = { x: p[0], y: p[1] };
    const g = netGroups(1998, isos, get, issuer).hubs;
    const n = (id) => (g[id] ? g[id].members.length : 0);
    home.EUR = n("FRF") > n("DEM") ? home.FRF : home.DEM;
    let k = 0;
    for (const id of Object.keys(design.hubs).sort()) if (!home[id]) { const p = SLOTS[k++ % SLOTS.length]; home[id] = { x: p[0], y: p[1], below: !!p[2] }; }
    return home;
  }

  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  // Spread angles so that neighbours on a ring keep at least `sep` apart and each moves as little as possible
  // (least squares, by pooling adjacent violators). The ring is cut at its widest gap first.
  function spread(items, sep) {
    const n = items.length;
    if (n < 2) return;
    const TAU = 2 * Math.PI;
    items.sort((p, q) => p.a - q.a);
    if (n * sep >= TAU) { items.forEach((d, i) => { d.a = (i / n) * TAU; }); return; }
    let cut = 0, widest = -1;
    for (let i = 0; i < n; i++) {
      const gap = i === n - 1 ? items[0].a + TAU - items[i].a : items[i + 1].a - items[i].a;
      if (gap > widest) { widest = gap; cut = (i + 1) % n; }
    }
    const order = [];
    for (let i = 0; i < n; i++) { const d = items[(cut + i) % n]; order.push({ d, a: d.a + (cut + i >= n ? TAU : 0) }); }
    const blocks = [];
    order.forEach((o, i) => {
      blocks.push({ sum: o.a - i * sep, n: 1 });
      while (blocks.length > 1 && blocks[blocks.length - 2].sum / blocks[blocks.length - 2].n > blocks[blocks.length - 1].sum / blocks[blocks.length - 1].n) {
        const b = blocks.pop(); blocks[blocks.length - 1].sum += b.sum; blocks[blocks.length - 1].n += b.n;
      }
    });
    let i = 0;
    for (const b of blocks) for (let k = 0; k < b.n; k++, i++) order[i].x = b.sum / b.n + i * sep;
    // If the packed run now wraps into itself, the ring is close to full: space it evenly.
    if (order[n - 1].x - order[0].x > TAU - sep) { const a0 = order[0].x; order.forEach((o, k) => { o.x = a0 + (k / n) * TAU; }); }
    order.forEach((o) => { o.d.a = o.x; });
  }

  // Fixed seats. A ring has `cap` seats at even angles. Each country takes the seat nearest its own angle, or the
  // nearest free seat on either side when another country already holds it. Two seats never overlap, and a
  // country changes seat only when a neighbour with an earlier place in the fixed order arrives or leaves.
  function seat(items, cap) {
    const TAU = 2 * Math.PI, taken = new Array(cap).fill(false);
    for (const it of items) {
      const p = Math.round((it.a / TAU) * cap) % cap;
      for (let s = 0; s < cap; s++) {
        const off = s === 0 ? 0 : s % 2 ? (s + 1) / 2 : -s / 2;
        const k = (((p + off) % cap) + cap) % cap;
        if (!taken[k]) { taken[k] = true; it.a = (k / cap) * TAU; break; }
      }
    }
  }

  /* Positions for one year. home: hub id -> {x, y}. angleOf(iso) -> the country's own angle in radians.
     apartBox: { FALL: {x, y, cols}, NONE: {x, y, cols} } */
  function netLayout(year, ctx) {
    const { isos, get, issuer, design, home, angleOf, apartBox } = ctx;
    const g = netGroups(year, isos, get, issuer);
    const nodes = [], links = [], hubs = [];
    for (const h of Object.values(g.hubs)) {
      const c = home[h.id];
      const d = design.hubs[h.id];
      hubs.push({ id: h.id, x: c.x, y: c.y, below: !!c.below, r: hubR(h.id, BIG[h.id]), issuer: h.issuer, parent: h.parent, tier: h.tier, fine: h.fine, anchor: h.anchor, n: h.members.length });
      if (h.parent && home[h.parent]) links.push({ id: "hub-" + h.id, hub: h.parent, from: h.id, tier: h.tier, x1: c.x, y1: c.y, x2: home[h.parent].x, y2: home[h.parent].y, hubLink: true });
      for (let t = 0; t < 4; t++) {
        const mem = h.members.filter((m) => m.tier === t);
        if (!mem.length) continue;
        const rings = d.tiers[t];
        // Every country has one ring of its own within the tier, fixed by a hash and weighted by ring capacity, so
        // that its ring does not depend on how many other countries share the tier this year. It spills to the
        // next ring only when its own ring is full.
        const need = rings.length;
        const room = rings.reduce((sum, ring) => sum + ring.cap, 0);
        const bins = rings.map(() => []);
        mem.slice().sort((p, q) => hash(p.iso) - hash(q.iso)).forEach((m) => {
          let u = ((hash(m.iso + "r") % 9973) / 9973) * room, k = 0;
          while (k < need - 1 && u >= rings[k].cap) { u -= rings[k].cap; k++; }
          for (let s = 0; s < need && bins[k].length >= rings[k].cap; s++) k = (k + 1) % need;
          bins[k].push({ m, a: angleOf(m.iso) });
        });
        bins.forEach((bin, k) => {
          const r = rings[k].r;
          seat(bin, rings[k].cap);
          for (const it of bin) {
            const x = c.x + r * Math.sin(it.a), y = c.y - r * Math.cos(it.a);
            nodes.push({ iso: it.m.iso, x, y, hub: h.id, tier: t, fine: it.m.fine, anchor: it.m.anchor });
            links.push({ id: it.m.iso, hub: h.id, from: it.m.iso, tier: t, x1: x, y1: y, x2: c.x, y2: c.y });
          }
        });
      }
    }
    for (const k of APART) {
      const box = apartBox[k];
      // A fixed grid of cells with room for the largest year and 40% to spare. Each country has a cell of its own, fixed by a hash,
      // and takes the next free cell when another country already holds it.
      const cells = box.cols * Math.ceil((Math.max(1, design.apartMax[k]) * 1.4) / box.cols), taken = new Array(cells).fill(false);
      const list = g.apart[k].slice().sort((p, q) => hash(p) - hash(q) || (p < q ? -1 : 1));
      list.forEach((iso) => {
        const cur = get(iso, year);
        let i = hash(iso + "g") % cells;
        while (taken[i]) i = (i + 1) % cells;
        taken[i] = true;
        nodes.push({ iso, x: box.x + (i % box.cols) * NET.pitch * 1.15, y: box.y + Math.floor(i / box.cols) * NET.pitch * 1.15, hub: k, tier: 3, fine: cur.fine, anchor: cur.anchor });
      });
    }
    return { nodes, links, hubs, nodata: g.nodata, counts: { FALL: g.apart.FALL.length, NONE: g.apart.NONE.length, OWN: g.apart.OWN.length } };
  }

  return { START, END, COARSE_OF_FINE, FINE_RULE, anchorParts, isBasket, implication, impliedRange, decValue, logLoss, median,
    rateIsoOf, scenarioRows, scenarioCounts, NET, tierOf, hubIdOf, netGroups, netDesign, netLayout, netHomes, APART_BOX, APART, spread, seat, hash, BIG };
});
