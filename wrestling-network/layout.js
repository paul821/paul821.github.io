// Positions for the network screen. No DOM and no d3, so that node can run it:
//   node scripts/check_layout.js
//
// Across: one column for each division. A wrestler sits in the column of the division they work in during
//   the quarter, so they change column when they move between WWE, NXT, and AEW.
// Up: standing, a score from 0 to 5 that is built from the title tables and the feud files.
//   In one quarter a wrestler scores 3 for a world title, 2 for a secondary singles title, and 1 for a tag or
//   trios title (the best one counts), plus 1 for a feud, or 2 when someone in that feud holds a world title.
//   Standing is the average of the current quarter and the three before it.
// Inside a column, left and right carry no score. Every wrestler has one home place across the column for the
//   whole period. The home places come from one ordering of the roster in which wrestlers who were allies for
//   the longest stand next to each other. In a quarter, current allies are pulled together from there, and Raw
//   takes the left half and SmackDown the right half when the brand is entered. Each quarter starts from the
//   positions of the quarter before, so a wrestler moves only as far as their standing and their allies move them.
(function (root) {
  const Y0 = 2016, QUARTERS = 44, OPEN = 1e6;
  const W = 1000, H = 640, LEFT = 44, RIGHT = 10, TOP = 58, BOTTOM = 44;
  const TIER = { world: 3, secondary: 2, tag: 1 };
  const WEIGHTS = [1, 1, 1, 1];     // the current quarter and the three before it
  const MAX = 5;
  const GAP = 22;                 // least distance between two dots, in layout units
  const LABELS = { "wwe-men": "WWE men", "wwe-women": "WWE women", "nxt": "NXT", "aew-men": "AEW men", "aew-women": "AEW women" };

  const mi = m => (+m.slice(0, 4) - Y0) * 12 + (+m.slice(5, 7)) - 1;
  const overlaps = (s, e, q) => s <= 3 * q + 2 && e >= 3 * q;
  const yOf = standing => H - BOTTOM - (standing / MAX) * (H - BOTTOM - TOP);

  // A fixed number in [0, 1) for an id, so that a first position does not depend on chance.
  function hash(id) {
    let h = 2166136261;
    for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
    return ((h >>> 0) % 10007) / 10007;
  }

  function compute(net, reignData) {
    const horizon = mi(net.horizon);
    const divisions = net.divisions;
    const ws = net.wrestlers.map(w => ({
      id: w.id, sex: w.sex,
      stints: w.stints.map(s => ({ promo: s.promo, s: mi(s.start), e: s.end ? mi(s.end) : OPEN })),
      brands: (w.brands || []).map(b => ({ brand: b.brand, s: mi(b.start), e: b.end ? mi(b.end) : OPEN })),
    }));
    const index = new Map(ws.map((w, i) => [w.id, i]));

    // Where each wrestler works in each quarter. The last month of the quarter decides when two periods meet.
    const pick = (list, q) => list.find(x => x.s <= 3 * q + 2 && x.e >= 3 * q + 2) || list.find(x => overlaps(x.s, x.e, q));
    const place = ws.map(w => Array.from({ length: QUARTERS }, (_, q) => {
      const s = pick(w.stints, q);
      if (!s) return null;
      const b = s.promo === "WWE" ? pick(w.brands, q) : null;
      const brand = b ? b.brand : null;
      return { div: s.promo === "AEW" ? "aew-" + w.sex : brand === "NXT" ? "nxt" : "wwe-" + w.sex, brand };
    }));

    // Titles held in each quarter.
    const pad = n => String(n).padStart(2, "0");
    const champs = Array.from({ length: QUARTERS }, () => new Map());
    reignData.titles.forEach(t => t.reigns.forEach(r => {
      for (let q = 0; q < QUARTERS; q++) {
        const y = Y0 + Math.floor(q / 4), m = (q % 4) * 3;
        const from = `${y}-${pad(m + 1)}-01`, to = `${y}-${pad(m + 3)}-31`;
        if (r.start <= to && (!r.end || r.end >= from)) r.ids.forEach(id => {
          if (!champs[q].has(id)) champs[q].set(id, []);
          champs[q].get(id).push({ name: t.name, tier: t.tier });
        });
      }
    }));

    // The score of each quarter, and standing as its weighted average over a year.
    const feuds = net.feuds.map(f => ({ s: mi(f.start), e: mi(f.end), who: f.sides.flat() }));
    const raw = ws.map(() => new Array(QUARTERS).fill(0));
    const parts = ws.map(() => new Array(QUARTERS).fill(null));
    for (let q = 0; q < QUARTERS; q++) {
      const feudPts = new Map();
      if (3 * q <= horizon) feuds.forEach(f => {
        if (!overlaps(f.s, f.e, q)) return;
        const top = f.who.some(id => (champs[q].get(id) || []).some(c => c.tier === "world"));
        f.who.forEach(id => feudPts.set(id, Math.max(feudPts.get(id) || 0, top ? 2 : 1)));
      });
      ws.forEach((w, i) => {
        const title = Math.max(0, ...(champs[q].get(w.id) || []).map(c => TIER[c.tier] || 0));
        const feud = feudPts.get(w.id) || 0;
        raw[i][q] = title + feud;
        parts[i][q] = { title, feud };
      });
    }
    const standing = ws.map((w, i) => Array.from({ length: QUARTERS }, (_, q) => {
      let sum = 0, weight = 0;
      WEIGHTS.forEach((k, back) => { if (q - back >= 0) { sum += k * raw[i][q - back]; weight += k; } });
      return sum / weight;
    }));

    // Column widths follow the largest head count that each division reaches, and stay fixed over time.
    const peak = Object.fromEntries(divisions.map(d => [d, 0]));
    for (let q = 0; q < QUARTERS; q++) {
      const n = Object.fromEntries(divisions.map(d => [d, 0]));
      place.forEach(p => { if (p[q]) n[p[q].div]++; });
      divisions.forEach(d => { peak[d] = Math.max(peak[d], n[d]); });
    }
    const share = divisions.map(d => Math.max(peak[d], 8));
    const total = share.reduce((a, b) => a + b, 0);
    const bands = [];
    let x = LEFT;
    divisions.forEach((d, i) => {
      const w = (W - LEFT - RIGHT) * share[i] / total;
      bands.push({ id: d, label: LABELS[d] || d, x0: x, x1: x + w, peak: peak[d] });
      x += w;
    });
    const bandOf = Object.fromEntries(bands.map(b => [b.id, b]));

    // Home places. Pairs are taken from the longest shared alliance down, and each pair joins the two chains
    // that hold them, turned so that the two stand as close as the chains allow. The chains of one division are
    // then laid end to end, and a wrestler's home place is their rank in that line, from 0 to 1.
    const months = new Map();
    net.alliances.forEach(a => {
      const ms = a.members.map(m => ({ i: index.get(m.w), s: mi(m.start), e: m.end ? mi(m.end) : horizon }));
      for (let a1 = 0; a1 < ms.length; a1++) for (let a2 = a1 + 1; a2 < ms.length; a2++) {
        const m1 = ms[a1], m2 = ms[a2], n = Math.min(m1.e, m2.e) - Math.max(m1.s, m2.s) + 1;
        if (m1.i === m2.i || n <= 0) continue;
        const k = m1.i < m2.i ? m1.i + "|" + m2.i : m2.i + "|" + m1.i;
        months.set(k, (months.get(k) || 0) + n);
      }
    });
    const chainOf = ws.map((w, i) => [i]);
    [...months].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).forEach(([k]) => {
      const [a, b] = k.split("|").map(Number), ca = chainOf[a], cb = chainOf[b];
      if (ca === cb) return;
      if (ca.indexOf(a) < ca.length / 2 - 0.5) ca.reverse();     // a goes to the back half of its chain
      if (cb.indexOf(b) > cb.length / 2 - 0.5) cb.reverse();     // b goes to the front half of its chain
      cb.forEach(i => { ca.push(i); chainOf[i] = ca; });
    });
    const anchor = new Array(ws.length).fill(0.5);
    divisions.forEach(d => {
      const chains = [...new Set(chainOf)].map(c => c.filter(i => net.wrestlers[i].home === d)).filter(c => c.length);
      chains.sort((a, b) => hash(ws[a[0]].id) - hash(ws[b[0]].id));
      const line = chains.flat();
      line.forEach((i, r) => { anchor[i] = (r + 0.5) / line.length; });
    });
    const targetX = (b, brand, u) => b.x0 + 12 + (b.x1 - b.x0 - 24) * (brand === "Raw" ? u / 2 : brand === "SmackDown" ? 0.5 + u / 2 : u);

    // Allied pairs in each quarter.
    const allies = Array.from({ length: QUARTERS }, () => []);
    net.alliances.forEach(a => {
      const ms = a.members.map(m => ({ i: index.get(m.w), s: mi(m.start), e: m.end ? mi(m.end) : horizon }));
      for (let q = 0; q < QUARTERS; q++) {
        if (3 * q > horizon) continue;
        const on = [...new Set(ms.filter(m => overlaps(m.s, m.e, q)).map(m => m.i))];
        for (let a1 = 0; a1 < on.length; a1++) for (let a2 = a1 + 1; a2 < on.length; a2++) allies[q].push([on[a1], on[a2]]);
      }
    });

    // One relaxation for each quarter, started from the quarter before.
    const pos = ws.map(() => new Array(QUARTERS).fill(null));
    for (let q = 0; q < QUARTERS; q++) {
      const act = [];
      ws.forEach((w, i) => {
        const p = place[i][q];
        if (!p) return;
        const b = bandOf[p.div], prev = q > 0 ? pos[i][q - 1] : null;
        const ty = yOf(standing[i][q]), tx = targetX(b, p.brand, anchor[i]);
        const keep = prev && prev.div === p.div;
        act.push({ i, b, tx, ty,
          x: keep ? prev.x : tx,
          y: keep ? prev.y : ty, keep });
      });
      const at = new Map(act.map(n => [n.i, n]));
      const links = allies[q].map(([a, b]) => [at.get(a), at.get(b)]).filter(([a, b]) => a && b && a.b === b.b);
      const fresh = act.some(n => !n.keep);
      const steps = q === 0 ? 400 : fresh ? 160 : 110;
      for (let step = 0; step < steps; step++) {
        const alpha = 1 - step / steps;
        act.forEach(n => {
          n.x += (n.tx - n.x) * 0.03 * alpha;
          n.y += (n.ty - n.y) * 0.14;
        });
        links.forEach(([a, b]) => {
          const dx = b.x - a.x, pull = Math.abs(dx) > GAP ? 0.09 * alpha : 0;
          a.x += dx * pull; b.x -= dx * pull;
        });
        for (let a = 0; a < act.length; a++) for (let b = a + 1; b < act.length; b++) {
          const n = act[a], m = act[b];
          let dx = m.x - n.x, dy = m.y - n.y;
          if (Math.abs(dx) >= GAP || Math.abs(dy) >= GAP) continue;
          let d = Math.hypot(dx, dy);
          if (d >= GAP) continue;
          if (d < 0.01) { dx = hash(ws[n.i].id) < hash(ws[m.i].id) ? 1 : -1; dy = 0; d = 1; }
          const push = (GAP - d) / d / 2;
          // Dots give way sideways first, so that height keeps its meaning.
          n.x -= dx * push; m.x += dx * push;
          n.y -= dy * push * 0.6; m.y += dy * push * 0.6;
          if (Math.abs(dx) < 2) { const side = hash(ws[n.i].id) < hash(ws[m.i].id) ? 1 : -1; n.x -= side * 1.5; m.x += side * 1.5; }
        }
        act.forEach(n => {
          n.x = Math.max(n.b.x0 + 12, Math.min(n.b.x1 - 12, n.x));
          n.y = Math.max(TOP + 8, Math.min(H - 8, n.y));
        });
      }
      act.forEach(n => {
        const p = place[n.i][q];
        pos[n.i][q] = { x: n.x, y: n.y, u: (n.x - n.b.x0) / (n.b.x1 - n.b.x0), div: p.div, brand: p.brand,
                        standing: standing[n.i][q], title: parts[n.i][q].title, feud: parts[n.i][q].feud };
      });
    }

    return {
      W, H, LEFT, RIGHT, TOP, BOTTOM, MAX, QUARTERS, bands, champs, yOf,
      at: (id, q) => pos[index.get(id)][q],
    };
  }

  const api = { compute };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WNLayout = api;
})(typeof self !== "undefined" ? self : this);
