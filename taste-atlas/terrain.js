/* Taste atlas, terrain prototype.
   State lives in the URL hash: #h=smoke&v=flat&c=wine,coffee&i=negroni
   Map position: the first two principal components of the shared descriptors.
   Height: a Gaussian-weighted local average of one descriptor, or the local crowding of items. */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const $ = s => document.querySelector(s);
const esc = t => String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const cap = t => { t = String(t ?? ""); return t ? t[0].toUpperCase() + t.slice(1) : t; };
const list = a => a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1];
const num = v => typeof v === "number" && isFinite(v) ? v : null;
const fmt = v => String(Math.round(v * 100) / 100);

/* Category colors. Chosen by search over a 16-level sRGB grid: maximize the smallest CIEDE2000
   difference between any two of the four, and between each of them and the ink and accent colors,
   under normal vision and simulated protanopia, deuteranopia, and tritanopia, with every color at
   3:1 contrast or better against the paper. The smallest difference that came out is 20.5. */
const PALETTE = ["#8F2639", "#B26232", "#0D9298", "#6A368B"];
const PREFERRED = { wine: "#8F2639", coffee: "#B26232", cocktail: "#0D9298", perfume: "#6A368B" };
const BANDS = ["#FBFAF7", "#EFEDE6", "#E2DFD5", "#D3CFC2", "#C2BDAD"]; // ground tint, low to high
const LEVELS = [0.2, 0.4, 0.6, 0.8];                                   // contour lines, as a share of full height
const PAPER = "#F4F3EF", PANEL = "#FBFAF7", ACCENT = "#1A33E0";
const LAMBDA = 0.25;     // weight of an imaginary quarter-item with score zero at every spot
const RISE = 0.88;       // world height of a full-scale value
const STEM = 0.075, HEAD = 0.021;

main().catch(err => {
  console.error(err);
  const m = $("#msg"); m.hidden = false;
  m.textContent = "The terrain could not load. " + (err && err.message ? err.message : "");
});

async function main() {
  const res = await fetch("data/atlas.json");
  if (!res.ok) throw new Error("data/atlas.json answered " + res.status + ".");
  const raw = await res.json();

  /* ---------- data, read defensively ---------- */
  const DESC = Array.isArray(raw.descriptors) ? raw.descriptors.map(String) : [];
  const items = (Array.isArray(raw.items) ? raw.items : [])
    .filter(d => d && d.id != null && d.name && d.cat)
    .map(d => ({
      ...d, id: String(d.id),
      scores: DESC.map((k, i) => num(Array.isArray(d.scores) ? d.scores[i] : d.scores ? d.scores[k] : null)),
      sources: Array.isArray(d.sources) ? d.sources.filter(u => /^https?:\/\//.test(u)) : [], check: d.check ? String(d.check) : "",
      details: Array.isArray(d.details) ? d.details.filter(p => Array.isArray(p) && p.length >= 2) : [],
    }));
  if (!items.length || !DESC.length) throw new Error("The data file holds no items or no descriptors.");
  const N = items.length, byId = new Map(items.map((d, i) => [d.id, i]));
  const present = new Set(items.map(d => d.cat));
  const CATS = [...(Array.isArray(raw.categories) ? raw.categories.filter(c => present.has(c)) : [])];
  for (const c of present) if (!CATS.includes(c)) CATS.push(c);
  const COLOR = {};
  { const free = PALETTE.filter(p => !CATS.some(c => PREFERRED[c] === p)); let k = 0;
    for (const c of CATS) COLOR[c] = PREFERRED[c] || free[k++] || "#5E5A52"; }
  const MAXS = Math.max(1, ...items.flatMap(d => d.scores.filter(v => v != null)));
  // Descriptors that every item has a score for. Distances and the fallback map use these.
  const fullIdx = DESC.map((_, i) => i).filter(i => items.every(d => d.scores[i] != null));

  /* ---------- map coordinates ---------- */
  let comps, mapSource;
  if (items.every(d => num(d.pc1) != null && num(d.pc2) != null)) {
    items.forEach(d => { d.u = d.pc1; d.v = d.pc2; });
    const c = Array.isArray(raw.components) ? raw.components : [];
    comps = [0, 1].map(k => ({ share: num(c[k]?.share), high: Array.isArray(c[k]?.high) ? c[k].high : [], low: Array.isArray(c[k]?.low) ? c[k].low : [] }));
    mapSource = "stored";
  } else {
    if (fullIdx.length < 2) throw new Error("Too few shared descriptors to lay out a map.");
    comps = pca(items, fullIdx, DESC);
    mapSource = "computed";
  }
  // One scale for both directions, so distance on the map means the same thing everywhere.
  const ext = k => { const a = items.map(d => d[k]); return [Math.min(...a), Math.max(...a)]; };
  const [u0, u1] = ext("u"), [v0, v1] = ext("v");
  const S = 2 / Math.max(u1 - u0, v1 - v0, 1e-9), PAD = 0.24;
  items.forEach(d => { d.x = (d.u - (u0 + u1) / 2) * S; d.z = -(d.v - (v0 + v1) / 2) * S; });
  const HX = (u1 - u0) * S / 2 + PAD, HZ = (v1 - v0) * S / 2 + PAD;
  // Kernel width from Scott's rule, n^(-1/(d+4)) with d = 2, times the average spread of the two map directions.
  const sd = k => { const m = items.reduce((s, d) => s + d[k], 0) / N; return Math.sqrt(items.reduce((s, d) => s + (d[k] - m) ** 2, 0) / Math.max(1, N - 1)); };
  const BW = Math.max(0.04, Math.pow(N, -1 / 6) * Math.sqrt((sd("x") ** 2 + sd("z") ** 2) / 2));
  const INV = 1 / (2 * BW * BW);

  /* ---------- nearest matches (from the file, or computed the same way for every item) ---------- */
  function nearOf(it) {
    const out = {};
    for (const c of CATS) {
      if (c === it.cat) continue;
      const given = it.near && Array.isArray(it.near[c]) ? it.near[c].filter(n => n && byId.has(String(n.id))) : null;
      if (given && given.length) { out[c] = given.map(n => ({ id: String(n.id), d: num(n.d), shared: Array.isArray(n.shared) ? n.shared : [] })); continue; }
      out[c] = items.filter(o => o.cat === c).map(o => {
        let s = 0, k = 0; const shared = [];
        DESC.forEach((name, i) => { const a = it.scores[i], b = o.scores[i]; if (a == null || b == null) return; s += (a - b) ** 2; k++; if (a >= 3 && b >= 3) shared.push(name); });
        return { id: o.id, d: k ? Math.sqrt(s / k) : null, shared };
      }).filter(n => n.d != null).sort((a, b) => a.d - b.d).slice(0, 3);
    }
    return out;
  }

  /* ---------- state ---------- */
  const HKEYS = ["density", ...DESC];
  const state = { h: "density", v: "3d", c: new Set(CATS), i: null };
  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    state.h = HKEYS.includes(p.get("h")) ? p.get("h") : "density";
    state.v = p.get("v") === "flat" ? "flat" : "3d";
    state.c = new Set((p.get("c") ?? CATS.join(",")).split(",").filter(k => CATS.includes(k)));
    state.i = byId.has(p.get("i")) ? p.get("i") : null;
  }
  function writeHash() {
    const p = new URLSearchParams();
    if (state.h !== "density") p.set("h", state.h);
    if (state.v !== "3d") p.set("v", state.v);
    if (state.c.size !== CATS.length) p.set("c", [...state.c].join(","));
    if (state.i) p.set("i", state.i);
    const h = p.toString().replace(/%2C/g, ",");
    if (h !== location.hash.slice(1)) history.replaceState(null, "", h ? "#" + h : location.pathname + location.search);
  }
  function set(patch) {
    const viewChanged = "v" in patch && patch.v !== state.v;
    Object.assign(state, patch); writeHash(); apply(viewChanged);
  }

  /* ---------- scene ---------- */
  const wrap = $("#view"), canvas = $("#gl"), labelBox = $("#labels");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 100);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = false; controls.maxPolarAngle = 1.45; controls.minDistance = 0.8; controls.maxDistance = 16;
  let dirty = true, moved = false;
  controls.addEventListener("change", () => { dirty = true; });
  controls.addEventListener("start", () => { moved = true; });

  // Ground grid. Row j runs along z, column i along x.
  const CELL = 0.025, NX = Math.round(2 * HX / CELL) + 1, NZ = Math.round(2 * HZ / CELL) + 1;
  const gx = i => -HX + 2 * HX * i / (NX - 1), gz = j => -HZ + 2 * HZ * j / (NZ - 1);
  const field = new Float32Array(NX * NZ);
  const pos = new Float32Array(NX * NZ * 3), col = new Float32Array(NX * NZ * 3);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const p = (j * NX + i) * 3; pos[p] = gx(i); pos[p + 2] = gz(j); }
  const idx = [];
  for (let j = 0; j < NZ - 1; j++) for (let i = 0; i < NX - 1; i++) { const a = j * NX + i, b = a + 1, c = a + NX, d = c + 1; idx.push(a, c, b, b, c, d); }
  const groundGeo = new THREE.BufferGeometry();
  groundGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  groundGeo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  groundGeo.setIndex(idx);
  const ground = new THREE.Mesh(groundGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
  ground.frustumCulled = false; scene.add(ground);
  const bandLin = BANDS.map(h => new THREE.Color(h));       // THREE.Color holds linear values, which vertex colors expect

  const lineMat = o => new THREE.LineBasicMaterial({ transparent: true, ...o });
  const contours = new THREE.LineSegments(new THREE.BufferGeometry(), lineMat({ color: 0x14120E, opacity: 0.3 }));
  const frame = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(
    [[-HX, -HZ], [HX, -HZ], [HX, HZ], [-HX, HZ]].map(([x, z]) => new THREE.Vector3(x, 0, z))), lineMat({ color: 0x8C877D, opacity: 0.7 }));
  const stems = new THREE.LineSegments(new THREE.BufferGeometry(), lineMat({ vertexColors: true, opacity: 0.85 }));
  const links = new THREE.LineSegments(new THREE.BufferGeometry(), lineMat({ color: ACCENT, opacity: 0.9 }));
  for (const o of [contours, frame, stems, links]) { o.frustumCulled = false; scene.add(o); }

  const ball = new THREE.SphereGeometry(1, 18, 12);
  const halos = new THREE.InstancedMesh(ball, new THREE.MeshBasicMaterial({ side: THREE.BackSide }), N);
  const heads = new THREE.InstancedMesh(ball, new THREE.MeshBasicMaterial(), N);
  for (const o of [halos, heads]) { o.frustumCulled = false; scene.add(o); }
  const catLin = Object.fromEntries(CATS.map(c => [c, new THREE.Color(COLOR[c])]));
  const paperLin = new THREE.Color("#DAD6CB"), panelLin = new THREE.Color(PANEL), accentLin = new THREE.Color(ACCENT);
  const headAt = items.map(() => new THREE.Vector3()), shown = new Array(N).fill(true);

  /* ---------- the height field ---------- */
  let act = [], isDensity = true, norm = 1;
  function rawAt(x, z) {
    let sw = 0, sv = 0;
    for (let k = 0; k < act.length; k += 3) {
      const dx = x - act[k], dz = z - act[k + 1], w = Math.exp(-(dx * dx + dz * dz) * INV);
      sw += w; sv += w * act[k + 2];
    }
    return isDensity ? sw : sv / (sw + LAMBDA);
  }
  const valueAt = (x, z) => Math.min(1, rawAt(x, z) / norm);
  function buildField() {
    isDensity = state.h === "density";
    const di = DESC.indexOf(state.h); act = [];
    for (const d of items) {
      if (!state.c.has(d.cat)) continue;
      if (isDensity) act.push(d.x, d.z, 1);
      else if (d.scores[di] != null) act.push(d.x, d.z, d.scores[di] / MAXS);
    }
    norm = 1; let top = 0;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const v = rawAt(gx(i), gz(j)); field[j * NX + i] = v; if (v > top) top = v; }
    if (isDensity) { norm = top > 0 ? top : 1; for (let k = 0; k < field.length; k++) field[k] /= norm; }
  }
  function buildGround() {
    const rise = state.v === "flat" ? 0 : RISE;
    const L = new THREE.Vector3(-0.5, 0.75, -0.45).normalize();
    const at = (i, j) => field[Math.min(NZ - 1, Math.max(0, j)) * NX + Math.min(NX - 1, Math.max(0, i))];
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const k = j * NX + i, v = field[k], p = k * 3;
      pos[p + 1] = v * rise;
      // Hillshade from the true slope, so relief still reads in the flat map.
      const sx = (at(i + 1, j) - at(i - 1, j)) / (2 * CELL) * RISE, sz = (at(i, j + 1) - at(i, j - 1)) / (2 * CELL) * RISE;
      const inv = 1 / Math.hypot(sx, 1, sz), dot = (-sx * L.x + L.y - sz * L.z) * inv;
      const shade = Math.min(1.05, Math.max(0.6, 1 + 0.55 * (dot - L.y)));
      const b = bandLin[Math.min(BANDS.length - 1, Math.floor(v * BANDS.length))];
      col[p] = Math.min(1, b.r * shade); col[p + 1] = Math.min(1, b.g * shade); col[p + 2] = Math.min(1, b.b * shade);
    }
    groundGeo.attributes.position.needsUpdate = true; groundGeo.attributes.color.needsUpdate = true;

    // Contour lines: in each grid cell, join the points where the level crosses the cell's edges.
    const seg = [];
    for (const lv of LEVELS) {
      const y = lv * rise + 0.004;
      for (let j = 0; j < NZ - 1; j++) for (let i = 0; i < NX - 1; i++) {
        const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], pts = [];
        for (let e = 0; e < 4; e++) {
          const [ai, aj] = c[e], [bi, bj] = c[(e + 1) % 4], va = field[aj * NX + ai], vb = field[bj * NX + bi];
          if ((va >= lv) === (vb >= lv)) continue;
          const t = (lv - va) / (vb - va);
          pts.push(gx(ai) + (gx(bi) - gx(ai)) * t, y, gz(aj) + (gz(bj) - gz(aj)) * t);
        }
        if (pts.length >= 6) seg.push(...pts.slice(0, 6));
        if (pts.length === 12) seg.push(...pts.slice(6, 12));
      }
    }
    contours.geometry.dispose(); contours.geometry = new THREE.BufferGeometry();
    contours.geometry.setAttribute("position", new THREE.Float32BufferAttribute(seg, 3));
  }

  /* ---------- pins ---------- */
  let sel = -1, nearSet = new Set(), nearMap = {};
  function buildPins() {
    const rise = state.v === "flat" ? 0 : RISE, stem = state.v === "flat" ? 0.012 : STEM;
    sel = state.i ? byId.get(state.i) : -1;
    nearMap = sel >= 0 ? nearOf(items[sel]) : {};
    nearSet = new Set(Object.values(nearMap).flat().map(n => byId.get(n.id)));
    const m = new THREE.Object3D(), c = new THREE.Color(), sp = [], sc = [], lk = [];
    items.forEach((d, i) => {
      shown[i] = state.c.has(d.cat);
      const base = valueAt(d.x, d.z) * rise;
      headAt[i].set(d.x, base + stem, d.z);
      const dim = sel >= 0 && i !== sel && !nearSet.has(i);
      const r = !shown[i] ? 0 : i === sel ? HEAD * 1.55 : dim ? HEAD * 0.72 : HEAD;
      m.position.copy(headAt[i]); m.scale.setScalar(r); m.updateMatrix(); heads.setMatrixAt(i, m.matrix);
      m.scale.setScalar(r * (i === sel ? 1.5 : 1.32)); m.updateMatrix(); halos.setMatrixAt(i, m.matrix);
      c.copy(catLin[d.cat]); if (dim) c.lerp(paperLin, 0.68);
      heads.setColorAt(i, c); halos.setColorAt(i, i === sel ? accentLin : panelLin);
      if (shown[i]) { sp.push(d.x, base + 0.003, d.z, d.x, base + stem, d.z); sc.push(c.r, c.g, c.b, c.r, c.g, c.b); }
    });
    for (const o of [heads, halos]) { o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true; }
    if (sel >= 0 && shown[sel]) for (const j of nearSet) if (shown[j]) lk.push(...headAt[sel].toArray(), ...headAt[j].toArray());
    const fresh = (obj, p, colors) => {
      obj.geometry.dispose(); obj.geometry = new THREE.BufferGeometry();
      obj.geometry.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
      if (colors) obj.geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    };
    fresh(stems, sp, sc); fresh(links, lk);
  }

  /* ---------- camera ---------- */
  function fitCamera() {
    const flat = state.v === "flat", asp = camera.aspect;
    const tv = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), th = tv * asp;
    if (flat) {
      // Straight down. The tiny z offset keeps screen-up pointing along the second component.
      controls.target.set(0, 0, 0);
      camera.position.set(0, Math.max(HZ / tv, HX / th) * 1.14, 0.0001);
    } else {
      // Fit the ground's width and its foreshortened depth, with room for pins and edge names.
      const d = Math.max(HX * 1.1 / th, HZ * 0.85 / tv) + HZ * 0.5;
      controls.target.set(0, 0.08, 0);
      camera.position.copy(new THREE.Vector3(0.36, 0.7, 1).normalize().multiplyScalar(d)).add(controls.target);
    }
    controls.enableRotate = !flat;
    controls.mouseButtons.LEFT = flat ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    controls.touches.ONE = flat ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
    controls.update(); moved = false; dirty = true;
  }
  function resize() {
    const w = Math.max(1, wrap.clientWidth), h = Math.max(1, wrap.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    if (!moved) fitCamera();
    dirty = true;
  }

  /* ---------- labels that face the reader: HTML placed over the canvas ---------- */
  const mk = cls => { const e = document.createElement("div"); e.className = cls; e.style.display = "none"; labelBox.appendChild(e); return e; };
  const labEls = items.map(d => { const e = mk("lab"); e.textContent = d.name; return e; });
  const ends = [
    { p: new THREE.Vector3(HX + 0.05, 0, 0), t: comps[0].high }, { p: new THREE.Vector3(-HX - 0.05, 0, 0), t: comps[0].low },
    { p: new THREE.Vector3(0, 0, -HZ - 0.05), t: comps[1].high }, { p: new THREE.Vector3(0, 0, HZ + 0.05), t: comps[1].low },
  ].filter(e => e.t.length).map(e => { const el = mk("lab edge"); el.textContent = "more " + e.t.join(", "); return { ...e, el, w: (5 + e.t.join(", ").length) * 7.4 + 8 }; });
  // Fixed order for the unselected labels: the items farthest from the middle of the map come first,
  // because they name the edges of the terrain.
  const order = items.map((_, i) => i).sort((a, b) => Math.hypot(items[b].x, items[b].z) - Math.hypot(items[a].x, items[a].z));
  const tmp = new THREE.Vector3(), scr = items.map(() => [0, 0, false]);
  let hover = -1;
  function project(v, out) {
    tmp.copy(v).project(camera);
    out[0] = (tmp.x * 0.5 + 0.5) * wrap.clientWidth; out[1] = (-tmp.y * 0.5 + 0.5) * wrap.clientHeight;
    out[2] = tmp.z > -1 && tmp.z < 1; return out;
  }
  function placeLabels() {
    const W = wrap.clientWidth, H = wrap.clientHeight, placed = [], o = [0, 0, false];
    const put = (el, x, y, w) => { el.style.display = "block"; el.style.transform = `translate(${Math.round(x)}px,${Math.round(y - 7)}px)`; placed.push([x, y - 8, w, 16]); };
    const free = (x, y, w) => !placed.some(p => x < p[0] + p[2] && p[0] < x + w && y - 8 < p[1] + p[3] && p[1] < y + 8);
    for (const e of ends) {
      project(e.p, o);
      if (!o[2]) { e.el.style.display = "none"; continue; }
      put(e.el, Math.min(W - e.w - 4, Math.max(4, o[0] - e.w / 2)), Math.min(H - 10, Math.max(10, o[1])), e.w);
    }
    for (let i = 0; i < N; i++) project(headAt[i], scr[i]);
    const first = sel >= 0 ? [sel, ...nearSet] : [];
    const rest = sel >= 0 ? [] : order;
    const budget = W < 560 ? 10 : 20; let used = 0;
    const done = new Set();
    const tryPut = (i, force) => {
      if (done.has(i)) return; done.add(i);
      const el = labEls[i], [x, y, ok] = scr[i];
      if (!shown[i] || !ok || x < 0 || x > W || y < 0 || y > H) return;
      const big = i === sel, w = items[i].name.length * (big ? 7 : 6.3) + 6;
      const sides = x + 11 + w < W - 2 ? [x + 11, x - 11 - w] : [x - 11 - w, x + 11];
      for (const lx of sides) {
        if (lx < 2 || lx + w > W - 2) continue;
        for (const dy of force ? [0, -15, 15, -30, 30] : [0]) {
          if (!free(lx, y + dy, w)) continue;
          el.className = "lab" + (big ? " sel" : nearSet.has(i) ? " near" : "");
          put(el, lx, y + dy, w); return true;
        }
      }
    };
    labEls.forEach(e => { e.style.display = "none"; });
    for (const i of first) tryPut(i, true);
    for (const i of rest) { if (used >= budget) break; if (tryPut(i, false)) used++; }
  }

  /* ---------- pointer: hover, click to select ---------- */
  const tip = $("#tip");
  function pick(e, radius) {
    const r = canvas.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
    let best = -1, bd = radius * radius;
    for (let i = 0; i < N; i++) {
      if (!shown[i] || !scr[i][2]) continue;
      const d = (scr[i][0] - px) ** 2 + (scr[i][1] - py) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  let down = null;
  canvas.addEventListener("pointerdown", e => { down = [e.clientX, e.clientY]; tip.hidden = true; });
  canvas.addEventListener("pointerup", e => {
    if (!down) return;
    const still = Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6; down = null;
    if (!still) return;
    const i = pick(e, e.pointerType === "touch" ? 26 : 16);
    if (i >= 0) set({ i: items[i].id });
  });
  canvas.addEventListener("pointermove", e => {
    if (e.pointerType === "touch" || e.buttons) return;
    const i = pick(e, 14);
    canvas.classList.toggle("hit", i >= 0);
    if (i === hover && i < 0) return;
    hover = i;
    if (i < 0) { tip.hidden = true; return; }
    const d = items[i], di = DESC.indexOf(state.h);
    const extra = di >= 0 ? `, ${esc(state.h)} ${d.scores[di] == null ? "has no score" : d.scores[di]}` : "";
    tip.hidden = false;
    tip.innerHTML = `${esc(d.name)}<span>${esc(d.cat)}${d.group ? ", " + esc(d.group) : ""}${extra}</span>`;
    tip.style.left = Math.min(e.clientX + 14, innerWidth - 270) + "px"; tip.style.top = e.clientY + 14 + "px";
  });
  canvas.addEventListener("pointerleave", () => { tip.hidden = true; hover = -1; });

  /* ---------- controls ---------- */
  const dot = c => `<i class="dot" style="background:${COLOR[c]}"></i>`;
  const catBox = $("#cats");
  catBox.innerHTML = CATS.map(c => `<button data-c="${esc(c)}">${dot(c)}${esc(cap(c))}</button>`).join("");
  catBox.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    const s = new Set(state.c); s.has(b.dataset.c) ? s.delete(b.dataset.c) : s.add(b.dataset.c); set({ c: s });
  });
  const hSel = $("#height");
  hSel.innerHTML = `<option value="density">How crowded the map is</option><optgroup label="Strength of one descriptor">${DESC.map(d => `<option value="${esc(d)}">${esc(cap(d))}</option>`).join("")}</optgroup>`;
  hSel.addEventListener("change", () => set({ h: hSel.value }));
  $("#views").addEventListener("click", e => { const b = e.target.closest("button"); if (b) set({ v: b.dataset.v }); });
  $("#reset").addEventListener("click", fitCamera);
  $("#names").innerHTML = items.map(d => `<option value="${esc(d.name)}"></option>`).join("");
  $("#search").addEventListener("change", function () {
    const q = this.value.trim().toLowerCase(); if (!q) return;
    const hit = items.find(d => d.name.toLowerCase() === q) || items.find(d => d.name.toLowerCase().startsWith(q)) || items.find(d => d.name.toLowerCase().includes(q));
    if (hit) { const c = new Set(state.c); c.add(hit.cat); set({ i: hit.id, c }); this.value = ""; }
  });

  /* ---------- words: legend, note, card, footer ---------- */
  const axisWords = k => comps[k].high.length && comps[k].low.length ? `from ${list(comps[k].low)} to ${list(comps[k].high)}` : "along component " + (k + 1);
  const pct = k => comps[k].share != null ? ` (${Math.round(comps[k].share * 100)}% of the spread)` : "";
  function drawWords() {
    const di = DESC.indexOf(state.h), flat = state.v === "flat";
    const ramp = `<span class="ramp">${BANDS.map(b => `<i style="background:${b}"></i>`).join("")}</span>`;
    const scale = isDensity ? `<span>few items nearby</span>${ramp}<span>many</span>`
      : `<span>${esc(state.h)} 0</span>${ramp}<span>${fmt(MAXS)}</span>`;
    $("#legend").innerHTML =
      `<span class="grp">${CATS.map(c => `<span class="key">${dot(c)}${esc(cap(c))}</span>`).join("")}</span>` +
      `<span class="grp">${scale}</span>` +
      `<span class="grp"><i class="ring"></i><span>selected, with lines to its nearest matches</span></span>`;
    const missing = di >= 0 ? CATS.filter(c => state.c.has(c) && items.some(d => d.cat === c && d.scores[di] == null)) : [];
    $("#note").textContent = [
      `Each pin is one item, colored by category. Left to right the map runs ${axisWords(0)}${pct(0)}; ${flat ? "bottom to top" : "front to back"} it runs ${axisWords(1)}${pct(1)}.`,
      isDensity ? "The ground rises where many of the shown items crowd together, and each contour line marks another fifth of the way to the most crowded spot."
        : `The ground rises where the shown items around a spot score high on ${state.h}, and each contour line marks ${fmt(MAXS / 5)} more on the 0 to ${fmt(MAXS)} scale.`,
      missing.length ? `${list(missing.map(cap))} ${missing.length > 1 ? "have" : "has"} no ${state.h} score, so ${missing.length > 1 ? "their" : "its"} pins stand on ground that the other categories shaped.` : "",
      state.c.size < CATS.length ? "The ground counts only the categories switched on." : "",
      flat ? "Drag to slide the map and scroll to zoom." : "Drag to turn the terrain, scroll to zoom, and right-drag to slide it.",
    ].filter(Boolean).join(" ");
  }
  function drawCard() {
    const card = $("#card"), it = sel >= 0 ? items[sel] : null;
    if (!it) {
      card.innerHTML = `<h3 style="margin-top:0">How to read it</h3>
        <p class="empty">Position shows taste: two items that stand close together have similar scores. Color shows the category. Height shows whatever the Height menu names.</p>
        <p class="empty">Click a pin, or type a name in the search box, to see its scores and its nearest matches in the other categories.</p>
        <h3>Categories</h3>${CATS.map(c => `<p class="small" style="display:flex;align-items:center;gap:7px">${dot(c)} ${esc(cap(c))}, ${items.filter(d => d.cat === c).length} items</p>`).join("")}`;
      return;
    }
    const related = it.group ? items.filter(d => d.cat === it.cat && d.group === it.group && d.id !== it.id) : [];
    let h = `<button class="close" aria-label="Close card">Close</button><h2>${esc(it.name)}</h2>
      <p class="meta">${dot(it.cat)}<span>${esc(cap(it.cat))}${it.group ? " · " + esc(it.group) : ""}</span></p>${it.summary ? `<p>${esc(it.summary)}</p>` : ""}
      <div class="scores">${DESC.map((d, i) => { const v = it.scores[i], on = d === state.h ? " on" : "";
        return v == null ? `<span class="k${on}">${esc(d)}</span><span class="none">no score</span><span></span>`
          : `<span class="k${on}">${esc(d)}</span><span class="track"><i class="fill" style="width:${Math.max(0, Math.min(100, v / MAXS * 100))}%;background:${COLOR[it.cat]}"></i></span><span class="v">${fmt(v)}</span>`; }).join("")}</div>`;
    h += `<h3>Nearest in the other categories</h3>`;
    for (const c of CATS) for (const n of nearMap[c] || []) {
      const o = items[byId.get(n.id)];
      const why = n.shared.length ? `Both score high on ${esc(list(n.shared))}.` : "No descriptor is strong in both. They are close because both score low on most.";
      h += `<div class="item"><p class="head">${dot(c)}<a data-go="${esc(o.id)}">${esc(o.name)}</a><span class="d">${esc(c)}${n.d != null ? " · distance " + n.d.toFixed(2) : ""}</span></p><p class="body">${why}</p></div>`;
    }
    if (it.details.length) h += `<h3>Details</h3><dl>${it.details.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>`;
    if (it.sources.length || it.check) h += `<h3>Sources</h3>${it.check ? `<p class="small">Check label: ${esc(it.check)}.</p>` : ""}<p class="small">${it.sources.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(new URL(u).hostname.replace(/^www\./, ""))}</a>`).join(", ")}</p>`;
    if (related.length) h += `<h3>Same group</h3><p>${related.map(o => `<a data-go="${esc(o.id)}">${esc(o.name)}</a>`).join(", ")}</p>`;
    card.innerHTML = h; card.scrollTop = 0;
    card.querySelector(".close").addEventListener("click", () => set({ i: null }));
    card.querySelectorAll("a[data-go]").forEach(a => {
      a.tabIndex = 0; a.setAttribute("role", "link");
      const go = () => { const c = new Set(state.c); c.add(items[byId.get(a.dataset.go)].cat); set({ i: a.dataset.go, c }); };
      a.addEventListener("click", go); a.addEventListener("keydown", e => { if (e.key === "Enter") go(); });
    });
  }
  $("#sub").textContent = `${N} items from ${list(CATS)} on one terrain. Items that taste alike stand close together.`;
  const link = (u, t) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`;
  $("#foot").innerHTML = `
    <p>Method. The map uses the first two principal components of the descriptors every category shares, ${mapSource === "stored" ? "as stored in the data file" : "computed in the page from the raw scores"}, drawn at one scale in both directions. Height is a weighted average of the shown items around each spot, where an item's weight falls off with distance as a bell curve. The curve's width follows Scott's rule (${link("https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.gaussian_kde.html", "SciPy documentation")}) and stays the same for every setting. An imaginary quarter of an item with score zero sits at every spot, so the ground sinks to zero where the map is empty. A pin's own score can differ from the ground under it, because the ground averages its neighbors.</p>`;

  /* ---------- apply state ---------- */
  function apply(refit) {
    buildField(); buildGround(); buildPins();
    document.querySelectorAll("#views button").forEach(b => b.classList.toggle("on", b.dataset.v === state.v));
    catBox.querySelectorAll("button").forEach(b => { const on = state.c.has(b.dataset.c); b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
    hSel.value = state.h;
    drawWords(); drawCard();
    if (refit) fitCamera();
    dirty = true;
  }
  addEventListener("hashchange", () => { const was = state.v; readHash(); apply(was !== state.v); });
  new ResizeObserver(resize).observe(wrap);
  readHash(); resize(); apply(true);
  (function tick() {
    if (dirty) { dirty = false; renderer.render(scene, camera); placeLabels(); }
    requestAnimationFrame(tick);
  })();
}

/* Fallback map when the file carries no coordinates: principal components of the raw scores
   (covariance, no rescaling) on the descriptors every item has, found by power iteration. */
function pca(items, cols, names) {
  const n = items.length, m = cols.length;
  const mean = cols.map(c => items.reduce((s, d) => s + d.scores[c], 0) / n);
  const X = items.map(d => cols.map((c, k) => d.scores[c] - mean[k]));
  let C = Array.from({ length: m }, (_, a) => Array.from({ length: m }, (_, b) => X.reduce((s, r) => s + r[a] * r[b], 0) / Math.max(1, n - 1)));
  const total = C.reduce((s, r, a) => s + r[a], 0) || 1, out = [];
  for (let k = 0; k < 2; k++) {
    let v = Array.from({ length: m }, (_, a) => 1 + a * 0.01), lam = 0;
    for (let it = 0; it < 300; it++) {
      const w = C.map(r => r.reduce((s, x, b) => s + x * v[b], 0)), len = Math.hypot(...w) || 1;
      v = w.map(x => x / len); lam = len;
    }
    items.forEach((d, i) => { d[k ? "v" : "u"] = X[i].reduce((s, x, a) => s + x * v[a], 0); });
    const by = v.map((x, a) => [names[cols[a]], x]);
    out.push({ share: lam / total,
      high: by.filter(p => p[1] >= 0.3).sort((a, b) => b[1] - a[1]).slice(0, 3).map(p => p[0]),
      low: by.filter(p => p[1] <= -0.3).sort((a, b) => a[1] - b[1]).slice(0, 3).map(p => p[0]) });
    C = C.map((r, a) => r.map((x, b) => x - lam * v[a] * v[b]));
  }
  return out;
}
