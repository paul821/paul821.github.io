// The anatomical figure: loading, materials, picking, highlight states, depth peeling, camera moves.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const PAPER = 0xf4f3ef;
const std = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.55, metalness: 0, ...o });
const ghostOpts = { transparent: true, opacity: 0.07, depthWrite: false, roughness: 1 };

const MAT = {
  belly: std(0xb2574b, { roughness: 0.48, clearcoat: 0.25, clearcoatRoughness: 0.45, sheen: 0.4, sheenColor: new THREE.Color(0xffc9b8), sheenRoughness: 0.5 }),
  tendon: std(0xece5d3, { roughness: 0.42, clearcoat: 0.15, clearcoatRoughness: 0.5 }),
  bone: std(0xe9e2d0, { roughness: 0.72 }),
  cartilage: std(0xcfd9dd, { roughness: 0.5 }),
  ligament: std(0xc6cfd8, { roughness: 0.5 }),
  ghost: std(0xbfb9ab, ghostOpts),
  hot: std(0x4a63ff, { roughness: 0.4, emissive: 0x1a33e0, emissiveIntensity: 0.25 }),
  hotTendon: std(0xc9d1ff, { roughness: 0.4 }),
  a: [0x1a33e0, 0x4f63ea, 0x8592f0, 0xb5bdf5].map((c) => std(c, { roughness: 0.42, clearcoat: 0.3, clearcoatRoughness: 0.4 })),
  aTendon: std(0xdfe3fb, { roughness: 0.42 }),
  see: std(0x1a33e0, { transparent: true, opacity: 0.36, depthWrite: false, roughness: 0.6 }),
  pain: std(0xd9480f, { roughness: 0.45, emissive: 0xd9480f, emissiveIntensity: 0.12 }),
  painSoft: std(0xe8875c, { roughness: 0.5 }),
  painBone: std(0xee9a72, { roughness: 0.65 }),
  origin: std(0x0e1f8f, { roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
  end: std(0xe3a008, { roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
};

export function createViewer(host, { owner, onPick, onHover, onProgress }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  // the backdrop passes through the same tone curve as the figure, so solve for the input that comes out as the page colour
  scene.background = (() => {
    const t = new THREE.Color(PAPER).toArray(), e = renderer.toneMappingExposure / 0.6;
    const I = [[0.59719, 0.35458, 0.04823], [0.076, 0.90834, 0.01566], [0.0284, 0.13383, 0.83777]];
    const O = [[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]];
    const mul = (M, v) => M.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
    const f = (c) => mul(O, mul(I, c.map((x) => x * e)).map((x) => (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081)));
    let x = t.slice();
    for (let i = 0; i < 4000; i++) { const y = f(x); x = x.map((v, j) => Math.max(0, v + (t[j] - y[j]) * 4)); }
    return new THREE.Color().setRGB(x[0], x[1], x[2]);
  })();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 0.62;
  const key = new THREE.DirectionalLight(0xfff1e0, 1.5);
  key.position.set(-1.6, 2.6, 2.4);
  const rim = new THREE.DirectionalLight(0xdfe6ff, 0.9);
  rim.position.set(1.8, 1.6, -2.4);
  scene.add(key, rim);

  // soft contact shadow under the feet
  const sc = document.createElement('canvas');
  sc.width = sc.height = 256;
  const g = sc.getContext('2d');
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, 'rgba(40,34,24,.26)');
  grad.addColorStop(0.55, 'rgba(40,34,24,.08)');
  grad.addColorStop(1, 'rgba(40,34,24,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false, toneMapped: false }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.004;
  scene.add(ground);

  const camera = new THREE.PerspectiveCamera(26, 1, 0.02, 40);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.09;
  controls.minDistance = 0.14;
  controls.maxDistance = 9;
  controls.zoomToCursor = true;

  const size = new THREE.Vector2();
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const gtao = new GTAOPass(scene, camera, 4, 4);
  gtao.updateGtaoMaterial({ radius: 0.035, distanceExponent: 1.2, thickness: 1.2, scale: 1.25, samples: 16 });
  gtao.blendIntensity = 0.95;
  // ghosted and attachment meshes must not darken what is behind them
  const cache = new Map();
  gtao.overrideVisibility = function () {
    scene.traverse((o) => {
      cache.set(o, o.visible);
      if (o.isPoints || o.isLine || o === ground || (o.isMesh && o.material && o.material.transparent)) o.visible = false;
    });
  };
  gtao.restoreVisibility = function () {
    scene.traverse((o) => { if (cache.has(o)) o.visible = cache.get(o); });
    cache.clear();
  };
  composer.addPass(gtao);
  composer.addPass(new OutputPass());

  let dirty = true;
  const invalidate = () => { dirty = true; };
  controls.addEventListener('change', invalidate);

  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    invalidate();
  }
  new ResizeObserver(resize).observe(host);

  // ---------- model ----------
  const parts = [];          // one entry per drawable mesh
  const byBase = new Map();  // base name -> parts (both sides)
  const attach = [];         // attachment patches
  let attachLoaded = false, attachWanted = false;
  const root = new THREE.Group();
  scene.add(root);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const HOME = { pos: new THREE.Vector3(-0.55, 1.05, 4.25), tgt: new THREE.Vector3(0, 0.86, 0) };

  function register(node, list) {
    node.traverse((o) => {
      if (!o.isMesh) return;
      let n = o;
      while (n && !n.userData.k) n = n.parent;
      if (!n) return;
      const u = n.userData;
      const mn = o.material && o.material.name || '';
      const p = { mesh: o, k: u.k, base: u.base, side: u.side, tendon: u.k === 't' || mn === 'Tendon', mat: mn, card: owner[u.base] || null, key: u.base + '|' + u.side };
      o.userData.part = p;
      list.push(p);
      if (list === parts) {
        if (!byBase.has(p.base)) byBase.set(p.base, []);
        byBase.get(p.base).push(p);
      }
    });
  }

  function addMirrored(gltfScene, list) {
    const nodes = gltfScene.children.slice();
    const left = new THREE.Group();
    left.scale.x = -1;
    for (const n of nodes) {
      root.add(n);
      if (n.userData.side === 'R') {
        const c = n.clone(true);
        c.traverse((o) => { o.userData = { ...o.userData }; });
        c.userData.side = 'L';
        left.add(c);
      }
    }
    root.add(left);
    root.updateMatrixWorld(true);
    for (const n of [...nodes, ...left.children]) register(n, list);
  }

  const ready = new Promise((resolve, reject) => {
    loader.load('models/body.glb', (gltf) => {
      addMirrored(gltf.scene, parts);
      parts.forEach((p, i) => { p.id = i + 1; });
      apply();
      camera.position.copy(HOME.pos);
      controls.target.copy(HOME.tgt);
      controls.update();
      resize();
      resolve();
    }, (e) => onProgress && e.total && onProgress(e.loaded / e.total), reject);
  });

  function loadAttach() {
    if (attachLoaded) return;
    attachLoaded = true;
    loader.load('models/attach.glb', (gltf) => {
      addMirrored(gltf.scene, attach);
      apply();
    });
  }

  // ---------- state ----------
  let roles = new Map();     // base -> 0..3 (accent ramp) | 'pain' | 'n'
  let seeBases = new Set();  // focused muscle bases, for the attachment view
  let hoverCard = null, hoverBases = null;
  let showMuscles = true;
  const peeled = [];         // stack of Sets of part keys
  const isPeeled = (key) => peeled.some((s) => s.has(key));

  function baseMat(p) {
    if (p.k === 'b') return p.mat === 'Cartilage' ? MAT.cartilage : MAT.bone;
    if (p.k === 'l') return p.mat === 'Cartilage' ? MAT.cartilage : MAT.ligament;
    return p.tendon ? MAT.tendon : MAT.belly;
  }

  function apply() {
    const focus = roles.size > 0;
    for (const p of parts) {
      const soft = p.k === 'm' || p.k === 't';
      const role = roles.get(p.base);
      let vis = true, mat;
      if (soft && !showMuscles && role === undefined) vis = false;
      if (soft && isPeeled(p.key) && role === undefined) vis = false;
      const hot = (hoverCard && p.card === hoverCard) || (hoverBases && hoverBases.has(p.base));
      if (role === 'pain') mat = p.k === 'b' ? MAT.painBone : (p.tendon || p.k === 'l' ? MAT.pain : MAT.painSoft);
      else if (role === 'n') mat = baseMat(p);
      else if (role !== undefined) mat = attachWanted && seeBases.has(p.base) ? MAT.see : (p.tendon && p.k === 'm' ? MAT.aTendon : MAT.a[role]);
      else if (focus && soft) mat = MAT.ghost;
      else mat = baseMat(p);
      if (hot && soft && mat !== MAT.see) mat = p.tendon && p.k === 'm' ? MAT.hotTendon : MAT.hot;
      p.ghost = mat === MAT.ghost || mat === MAT.see;
      p.mesh.visible = vis;
      p.mesh.material = mat;
      p.mesh.renderOrder = p.ghost ? 2 : 0;
    }
    for (const p of attach) {
      p.mesh.visible = attachWanted && seeBases.has(p.base);
      p.mesh.material = p.k === 'o' ? MAT.origin : MAT.end;
      p.mesh.renderOrder = 1;
    }
    invalidate();
  }

  // ---------- camera ----------
  let tween = null;
  function fly(pos, tgt, ms = 750) {
    tween = { p0: camera.position.clone(), t0: controls.target.clone(), p1: pos, t1: tgt, start: performance.now(), ms };
    invalidate();
  }
  function boxOf(bases, sides) {
    const box = new THREE.Box3(), b = new THREE.Box3();
    for (const base of bases) for (const p of byBase.get(base) || []) {
      if (!sides.includes(p.side)) continue;
      if (!p.mesh.geometry.boundingBox) p.mesh.geometry.computeBoundingBox();
      b.copy(p.mesh.geometry.boundingBox).applyMatrix4(p.mesh.matrixWorld);
      box.union(b);
    }
    return box;
  }
  function frameBox(box, dir) {
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3());
    const s = box.getSize(new THREE.Vector3());
    const r = Math.max(0.5 * Math.hypot(s.x, s.y, s.z), 0.15);
    const half = THREE.MathUtils.degToRad(camera.fov / 2);
    const fit = Math.min(half, Math.atan(Math.tan(half) * camera.aspect));
    const d = (r / Math.sin(fit)) * 1.4;
    fly(c.clone().addScaledVector(dir.normalize(), d), c);
  }
  function frameBases(bases) {
    const box = boxOf(bases, ['R', 'C']);
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3());
    const front = c.z >= -0.02;
    const side = Math.abs(c.x) < 0.035 ? 0 : -0.55;
    frameBox(box, new THREE.Vector3(side, 0.16, front ? 1 : -1));
  }
  function frameRegion(lo, hi, back) {
    const box = new THREE.Box3(new THREE.Vector3(lo[0], lo[1], lo[2]), new THREE.Vector3(-lo[0], hi[1], hi[2]));
    box.expandByPoint(new THREE.Vector3(hi[0], hi[1], hi[2]));
    box.expandByScalar(0.05);
    frameBox(box, new THREE.Vector3(-0.35, 0.12, back ? -1 : 1));
  }

  // ---------- picking ----------
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function hit(ev) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const list = [];
    for (const p of parts) if (p.mesh.visible) list.push(p.mesh);
    const hits = ray.intersectObjects(list, false);
    const solid = hits.find((h) => !h.object.userData.part.ghost);
    const ghost = hits.find((h) => h.object.userData.part.ghost && h.object.userData.part.card);
    // a highlighted or ordinary muscle wins; a ghost is picked only where nothing with a card is solid
    const pick = solid && solid.object.userData.part.card ? solid : ghost || solid;
    return pick ? pick.object.userData.part : null;
  }
  let down = null, pending = null;
  const el = renderer.domElement;
  el.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  el.addEventListener('pointermove', (e) => {
    if (e.buttons) { onHover(null); return; }
    pending = e;
  });
  el.addEventListener('pointerleave', () => { pending = null; setHover(null); onHover(null); });
  el.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
    const p = hit(e);
    onPick(p ? { card: p.card, base: p.base, k: p.k } : null);
  });
  function setHover(card) {
    if (card === hoverCard) return;
    hoverCard = card;
    apply();
  }

  // ---------- depth peel: hide every muscle visible from the current camera ----------
  const idTarget = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const black = new THREE.MeshBasicMaterial({ color: 0x000000 });
  function peel() {
    const w = 640, h = Math.max(64, Math.round(640 / camera.aspect));
    idTarget.setSize(w, h);
    const saved = [];
    for (const p of [...parts, ...attach]) {
      saved.push([p.mesh, p.mesh.material, p.mesh.visible]);
      const soft = p.k === 'm' || p.k === 't';
      if (!p.mesh.visible) continue;
      if (p.ghost || p.k === 'o' || p.k === 'e') { p.mesh.visible = false; continue; }
      if (soft && roles.get(p.base) === undefined) {
        if (!p.idMat) {
          p.idMat = new THREE.MeshBasicMaterial();
          p.idMat.color.setRGB((p.id & 255) / 255, ((p.id >> 8) & 255) / 255, ((p.id >> 16) & 255) / 255, THREE.LinearSRGBColorSpace);
        }
        p.mesh.material = p.idMat;
      } else p.mesh.material = black;
    }
    const bg = scene.background;
    scene.background = null;
    ground.visible = false;
    renderer.setRenderTarget(idTarget);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.render(scene, camera);
    const px = new Uint8Array(w * h * 4);
    renderer.readRenderTargetPixels(idTarget, 0, 0, w, h, px);
    renderer.setRenderTarget(null);
    scene.background = bg;
    ground.visible = true;
    for (const [m, mat, vis] of saved) { m.material = mat; m.visible = vis; }
    const count = new Map();
    for (let i = 0; i < px.length; i += 4) {
      const id = px[i] | (px[i + 1] << 8) | (px[i + 2] << 16);
      if (id) count.set(id, (count.get(id) || 0) + 1);
    }
    const layer = new Set();
    for (const [id, n] of count) if (n >= 14 && parts[id - 1]) layer.add(parts[id - 1].key);
    if (layer.size) peeled.push(layer);
    apply();
    return peeled.length;
  }

  // ---------- loop ----------
  function tick(now) {
    requestAnimationFrame(tick);
    if (pending) {
      const e = pending;
      pending = null;
      const p = hit(e);
      setHover(p && p.card ? p.card : null);
      el.style.cursor = p && p.card ? 'pointer' : '';
      onHover(p ? { card: p.card, base: p.base, k: p.k, side: p.side, x: e.clientX, y: e.clientY } : null);
    }
    if (tween) {
      const t = Math.min(1, (now - tween.start) / tween.ms);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      camera.position.lerpVectors(tween.p0, tween.p1, e);
      controls.target.lerpVectors(tween.t0, tween.t1, e);
      if (t === 1) tween = null;
      dirty = true;
    }
    if (controls.update()) dirty = true;
    if (dirty) {
      dirty = false;
      renderer.getSize(size);
      if (size.x > 0) composer.render();
    }
  }
  requestAnimationFrame(tick);
  controls.addEventListener('start', () => { tween = null; });

  return {
    ready,
    has: (base) => byBase.has(base),
    setFocus({ roles: r = new Map(), frame = null, see = [] } = {}) {
      roles = r;
      seeBases = new Set(see);
      hoverCard = null;
      apply();
      if (frame && frame.length) frameBases(frame);
    },
    frameRegion,
    home() { fly(HOME.pos.clone(), HOME.tgt.clone()); },
    emphasize(bases) { hoverBases = bases && bases.length ? new Set(bases) : null; apply(); },
    peel,
    restore() { peeled.pop(); apply(); return peeled.length; },
    restoreAll() { peeled.length = 0; apply(); },
    setMuscles(on) { showMuscles = on; apply(); },
    setAttach(on) { attachWanted = on; if (on) loadAttach(); apply(); },
    debug: () => ({ pos: camera.position.toArray(), tgt: controls.target.toArray(), bg: scene.background.toArray() }),
    stats: () => ({ parts: parts.length, attach: attach.length, peeled: peeled.length, tris: renderer.info.render.triangles, calls: renderer.info.render.calls }),
  };
}
