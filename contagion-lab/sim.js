/* Contagion lab: networks and spreading rules. No drawing here, so that the same file runs
   in the browser and under Node (scripts/test_sim.js).

   Every random choice comes from the seed, so one seed always gives one network and one run. */
(function (root) {
  "use strict";

  // mulberry32: a small seeded generator, used where draws happen in a fixed order (network building).
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // A uniform number in [0, 1) that depends only on its four arguments. The disease rule draws one
  // number per (infected node, steps since its infection, neighbour). The seed therefore fixes, for
  // every node, how long it would stay infected and when it would pass the infection along each
  // link. A run with actions and a run without actions share those draws, so the actions are the
  // only difference between them, and on the same seed they can never enlarge an outbreak.
  function u01(a, b, c, d) {
    let h = 0x9E3779B9 ^ a;
    h = Math.imul(h ^ (h >>> 16), 0x85EBCA6B);
    h = Math.imul((h ^ b) ^ (h >>> 13), 0xC2B2AE35);
    h = Math.imul((h ^ c) ^ (h >>> 16), 0x27D4EB2F);
    h = Math.imul((h ^ d) ^ (h >>> 15), 0x165667B1);
    h ^= h >>> 16;
    h = Math.imul(h, 0x9E3779B1);
    h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
  }

  // ---------- networks ----------
  // Each builder returns { n, adj, type }. adj[i] is the list of i's neighbours.

  function empty(n) { return Array.from({ length: n }, () => []); }
  function link(adj, a, b) { adj[a].push(b); adj[b].push(a); }

  // Random network (Erdos and Renyi 1959; Gilbert 1959): every pair is linked with the same
  // probability, k / (n - 1), which gives k links per node on average.
  function randomNet(n, k, seed) {
    const r = rng(seed), adj = empty(n), p = Math.min(1, k / (n - 1));
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (r() < p) link(adj, i, j);
    return adj;
  }

  // Small world (Watts and Strogatz 1998): a ring in which each node links to its k/2 nearest
  // neighbours on each side; each link is then moved, with probability p, to a random node.
  function smallWorld(n, k, p, seed) {
    const r = rng(seed), half = Math.max(1, Math.round(k / 2));
    const sets = Array.from({ length: n }, () => new Set());
    for (let i = 0; i < n; i++) for (let j = 1; j <= half; j++) {
      const b = (i + j) % n;
      if (b !== i) { sets[i].add(b); sets[b].add(i); }
    }
    for (let j = 1; j <= half; j++) for (let i = 0; i < n; i++) {
      const b = (i + j) % n;
      if (!sets[i].has(b) || r() >= p) continue;
      if (sets[i].size >= n - 1) continue;
      let c;
      do { c = Math.floor(r() * n); } while (c === i || sets[i].has(c));
      sets[i].delete(b); sets[b].delete(i);
      sets[i].add(c); sets[c].add(i);
    }
    return sets.map((s) => Array.from(s));
  }

  // Scale-free (Barabasi and Albert 1999): nodes arrive one at a time and attach m = k/2 links to
  // existing nodes, choosing each with probability proportional to its number of links.
  function scaleFree(n, k, seed) {
    const r = rng(seed), m = Math.max(1, Math.round(k / 2)), adj = empty(n);
    const m0 = Math.min(n, m + 1), ends = [];
    for (let i = 0; i < m0; i++) for (let j = i + 1; j < m0; j++) { link(adj, i, j); ends.push(i, j); }
    for (let v = m0; v < n; v++) {
      const chosen = new Set();
      while (chosen.size < m) chosen.add(ends[Math.floor(r() * ends.length)]);
      chosen.forEach((u) => { link(adj, v, u); ends.push(v, u); });
    }
    return adj;
  }

  // Grid: a square lattice with flat edges. Each node links to its 4 nearest neighbours, or to all
  // 8 around it when k is 8 or more.
  function grid(n, k) {
    const side = Math.max(2, Math.round(Math.sqrt(n))), adj = empty(side * side), eight = k >= 8;
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      const i = y * side + x;
      if (x + 1 < side) link(adj, i, i + 1);
      if (y + 1 < side) link(adj, i, i + side);
      if (eight && x + 1 < side && y + 1 < side) link(adj, i, i + side + 1);
      if (eight && x > 0 && y + 1 < side) link(adj, i, i + side - 1);
    }
    return adj;
  }

  function makeNetwork(o) {
    const adj = o.type === "ws" ? smallWorld(o.n, o.k, o.p, o.seed)
      : o.type === "ba" ? scaleFree(o.n, o.k, o.seed)
      : o.type === "grid" ? grid(o.n, o.k)
      : randomNet(o.n, o.k, o.seed);
    const n = adj.length;
    let s1 = 0, s2 = 0;
    for (const a of adj) { s1 += a.length; s2 += a.length * a.length; }
    return { type: o.type, n, adj, links: s1 / 2, meanK: s1 / n, meanK2: s2 / n,
      side: o.type === "grid" ? Math.round(Math.sqrt(n)) : 0 };
  }

  // ---------- spreading rules ----------
  const S = 0, I = 1, R = 2, OUT = 3;   // OUT: removed from the spread by an action

  /* A run. Options:
       model   "sir" or "thr"
       net     from makeNetwork
       beta    sir: probability that an infected node infects one susceptible neighbour in one step
       gamma   sir: probability that an infected node recovers at the end of a step
       phi     thr: a node adopts when at least this share of its neighbours have adopted
       starts  node ids that begin infected or adopted
       seed    integer
       actions [{ node, step }]: the node leaves the spread once `step` steps have run (0 = before the
               run). An action on a node that is already infected, recovered, or adopted does nothing.

     Disease rule (Kermack and McKendrick 1927, placed on a network in discrete steps, as in the
     Reed-Frost chain binomial): in each step every infected node tries each susceptible neighbour
     once, and then recovers with probability gamma. Nodes infected in a step begin to infect in the
     next one.

     Behaviour rule (Granovetter 1978; Watts 2002): in each step every node that has not adopted
     checks the share of its neighbours that have, and adopts when the share is at least phi. Adoption
     is permanent. The rule only ever adds adopters, so the final set does not depend on the order of
     updating. A removed neighbour still counts as a neighbour who has not adopted. */
  function createRun(o) {
    const n = o.net.n, adj = o.net.adj, state = new Uint8Array(n);
    const byStep = new Map();
    for (const a of o.actions || []) {
      if (!byStep.has(a.step)) byStep.set(a.step, []);
      byStep.get(a.step).push(a.node);
    }
    const run = { state, t: 0, done: false, series: [], reached: 0, peak: 0 };
    const since = new Int32Array(n);   // the step at which each node was infected
    let infected = [];

    function applyActions() {
      for (const v of byStep.get(run.t) || []) if (state[v] === S) state[v] = OUT;
    }
    function record() {
      const c = [0, 0, 0, 0];
      for (let i = 0; i < n; i++) c[state[i]]++;
      run.series.push(c);
      run.reached = c[I] + c[R];
      run.peak = Math.max(run.peak, c[I]);
    }

    applyActions();
    for (const v of o.starts) if (state[v] === S) { state[v] = I; infected.push(v); }
    record();
    if (!infected.length) run.done = true;

    run.step = function () {
      if (run.done) return false;
      const t = run.t + 1, fresh = [];
      if (o.model === "sir") {
        for (const u of infected) for (const v of adj[u]) {
          if (state[v] === S && u01(o.seed, t - since[u], u, v) < o.beta) { state[v] = 4; fresh.push(v); }
        }
        const still = [];
        for (const u of infected) {
          if (u01(o.seed ^ 0x5BD1E995, t - since[u], u, -1) < o.gamma) state[u] = R; else still.push(u);
        }
        for (const v of fresh) { state[v] = I; since[v] = t; }
        infected = still.concat(fresh);
        run.done = infected.length === 0;
      } else {
        for (let v = 0; v < n; v++) {
          if (state[v] !== S || !adj[v].length) continue;
          let c = 0;
          for (const w of adj[v]) if (state[w] === I) c++;
          if (c > 0 && c >= o.phi * adj[v].length - 1e-9) fresh.push(v);
        }
        for (const v of fresh) state[v] = I;
        run.done = fresh.length === 0;
      }
      run.t = t;
      applyActions();
      record();
      if (run.t >= (o.maxSteps || 5000)) run.done = true;
      return true;
    };
    return run;
  }

  function simulate(o) {
    const run = createRun(o);
    while (run.step()) { /* to the end */ }
    return run;
  }

  // The start node and, when asked, its neighbours.
  function startSet(net, node, withNeighbours) {
    return withNeighbours ? [node].concat(net.adj[node]) : [node];
  }

  /* What the definitions imply before any run.
     sir: T is the probability that an infected node ever infects a given neighbour. The node tries
          once per step and stays infected for a geometric number of steps, which sums to
          T = beta / (beta + gamma - beta * gamma). On a network with no short loops, each early case
          infects T * (<k^2>/<k> - 1) others on average (Newman 2002), and a large outbreak needs that
          number to exceed 1.
     thr: a node with k links adopts after a single adopting neighbour when 1/k >= phi. Watts (2002)
          calls these nodes vulnerable. */
  function theory(o, net) {
    if (o.model === "sir") {
      const T = o.beta + o.gamma > 0 ? o.beta / (o.beta + o.gamma - o.beta * o.gamma) : 0;
      const branch = net.meanK > 0 ? net.meanK2 / net.meanK - 1 : 0;
      return { T, secondary: T * branch };
    }
    let v = 0;
    for (const a of net.adj) if (a.length && 1 / a.length >= o.phi - 1e-9) v++;
    return { vulnerable: v / net.n };
  }

  const api = { rng, u01, makeNetwork, createRun, simulate, startSet, theory, S, I, R, OUT };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Sim = api;
})(typeof window !== "undefined" ? window : globalThis);
