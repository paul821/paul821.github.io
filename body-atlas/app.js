// Routing, cards, search, index, and sources. The figure itself lives in viewer.js.
import { createViewer } from './viewer.js';

const D = await (await fetch('data/atlas.json')).json();
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KIND = { m: ['muscles', 'Muscle'], p: ['pains', 'Pain pattern'], x: ['exercises', 'Exercise'], s: ['sports', 'Sport'], r: ['principles', 'Principle'] };
const get = (k, id) => (KIND[k] ? D[KIND[k][0]][id] : null);
const regionOf = Object.fromEntries(D.regions.map((r) => [r.id, r]));
const BACK_REGIONS = new Set(['upper-back', 'lower-back', 'hip']);

// ---------- small renderers ----------
const link = (k, id, cls = '') => {
  const o = get(k, id);
  return o ? `<a href="#c=${k}:${id}" data-hov="${k}:${id}"${cls ? ` class="${cls}"` : ''}>${esc(o.name)}</a>` : '';
};
const chips = (k, ids, cls = '') => `<div class="chips">${ids.map((i) => link(k, i, 'chip ' + cls)).join('')}</div>`;
const srcLabel = (s) => `${s.authors.split(/,| and /)[0].trim()} ${s.year}`;
const srcs = (keys, conv) => {
  if (conv) return `<div class="srcs"><a class="src conv" href="#c=r:rep-range" title="A common practice with no study behind this specific number">convention</a></div>`;
  return keys.length ? `<div class="srcs">${keys.map((k) => `<a class="src" href="#v=sources&s=${k}" title="${esc(D.sources[k].title)}">${esc(srcLabel(D.sources[k]))}</a>`).join('')}</div>` : '';
};
const sec = (title, body) => (body ? `<h3>${title}</h3>${body}` : '');
const me = (t) => (t ? `<p class="me"><b>Your note</b>${esc(t)}</p>` : '');
const paras = (list) => list.map((t) => `<p>${esc(t)}</p>`).join('');
const ul = (list, cls = '') => (list.length ? `<ul${cls ? ` class="${cls}"` : ''}>${list.map((t) => `<li>${t}</li>`).join('')}</ul>` : '');
const regionLinks = (ids) => ids.map((r) => `<a href="#c=g:${r}">${esc(regionOf[r].name)}</a>`).join(', ');

let attachOn = false;

const CARD = {
  m(m) {
    const extra = m.exercises.filter((e) => !m.train.some((t) => t.ex === e));
    return `
      <div class="kicker">Muscle · ${regionLinks(m.regions)}</div>
      <h2>${esc(m.name)}</h2>
      ${m.aka.length ? `<p class="aka">Also called ${esc(m.aka.join(', '))}</p>` : ''}
      ${me(m.me)}
      ${sec('What it does', ul(m.act.map(esc)))}
      ${sec('Where it attaches', `<dl class="att">
        <dt><i style="background:#0E1F8F"></i>Starts</dt><dd>${esc(m.origin)}</dd>
        <dt><i style="background:#E3A008"></i>Ends</dt><dd>${esc(m.insertion)}</dd>
        <dt>Nerve</dt><dd>${esc(m.nerve)}</dd></dl>
        <button class="toggle" id="attach" aria-pressed="${attachOn}">Show the attachment areas on the bone</button>`)}
      ${sec('How to train it', `<ul class="rows">${m.train.map((t) => `<li>
        <div class="hd">${link('x', t.ex)}<span class="reps">${esc(t.reps)}</span></div>
        <p>${esc(t.why)}</p>${srcs(t.src, t.conv)}</li>`).join('')}</ul>${m.note ? `<p style="margin-top:10px">${esc(m.note)}</p>` : ''}`)}
      ${sec('Other exercises that train it', extra.length ? chips('x', extra) : '')}
      ${sec('When it hurts', m.pains.length ? ul(m.pains.map((p) => link('p', p)), 'plainlist one') : '')}
      ${sec('Where it matters', m.sports.length ? `<ul class="rows">${m.sports.map((s) => `<li><div class="hd">${link('s', s.id)}<span class="reps">rank ${s.rank}</span></div><p>${esc(s.role)}</p></li>`).join('')}</ul>` : '')}
      ${sec('Works with', m.with.length ? chips('m', m.with) : '')}
      ${sec('Works against', m.against.length ? chips('m', m.against) : '')}`;
  },
  p(p) {
    return `
      <div class="kicker">Pain pattern · ${regionLinks(p.regions)}</div>
      <h2>${esc(p.name)}</h2>
      ${p.aka.length ? `<p class="aka">Also called ${esc(p.aka.join(', '))}</p>` : ''}
      <p class="warn">General information for planning training. A clinician makes the diagnosis.</p>
      ${me(p.me)}
      ${sec('Where and when', `<p>${esc(p.where)}</p>`)}
      ${sec('What it usually is', `<p>${esc(p.usual)}</p>`)}
      ${sec('What else it could be', ul(p.alts.map((a) => `<b>${esc(a.label)}.</b> ${esc(a.text)}`), 'alts'))}
      ${sec('This week', `<p>${esc(p.now)}</p>`)}
      ${sec('Over the following weeks', `<p>${esc(p.build)}</p>`)}
      ${sec('See a clinician if', ul(p.flags.map(esc), 'flags'))}
      ${sec('Exercises to keep', p.keep.length ? chips('x', p.keep) : '')}
      ${sec('Exercises to pause', p.pause.length ? chips('x', p.pause, 'pause') : '')}
      ${sec('Muscles involved', chips('m', p.muscles))}
      ${sec('Common in', p.sports.length ? chips('s', p.sports) : '')}
      ${sec('Sources', srcs(p.src))}`;
  },
  x(e) {
    return `
      <div class="kicker">Exercise · ${esc(e.kind)}${e.equip ? ' · ' + esc(e.equip) : ''}</div>
      <h2>${esc(e.name)}</h2>
      ${sec('Prime movers', chips('m', e.prime, 'prime'))}
      ${sec('Helpers and stabilizers', e.stab.length ? chips('m', e.stab) : '')}
      ${sec('How to do it', `<ol>${e.how.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>`)}
      ${sec('Dose', `<p>${esc(e.dose)}</p>${srcs(e.src, e.conv)}`)}
      ${sec('Why it is chosen', e.why.length ? `<ul class="rows">${e.why.map((w) => `<li><div class="hd">${link('m', w.muscle)}<span class="reps">${esc(w.reps)}</span></div><p>${esc(w.why)}</p>${srcs(w.src, !w.src.length)}</li>`).join('')}</ul>` : '')}
      ${sec('Substitutes', e.sub.length ? chips('x', e.sub) : '')}
      ${sec('Kept during', e.keptIn.length ? chips('p', e.keptIn) : '')}
      ${sec('Paused during', e.pausedIn.length ? chips('p', e.pausedIn, 'pause') : '')}`;
  },
  s(s) {
    return `
      <div class="kicker">Sport or practice</div>
      <h2>${esc(s.name)}</h2>
      <p class="lead">${esc(s.intro)}</p>
      ${me(s.me)}
      ${sec('Muscles, most important first', `<ol class="rank">${s.muscles.map((x) => `<li><div>${link('m', x.id)}<span>${esc(x.role)}</span></div></li>`).join('')}</ol>`)}
      ${sec('Pain patterns, most common first', `<ol class="rank">${s.pains.map((x) => `<li><div>${link('p', x.id)}<span>${esc(x.why)}</span></div></li>`).join('')}</ol>`)}
      ${sec('What studies show', `<p>${esc(s.evidence)}</p>${srcs(s.src)}`)}`;
  },
  r(r) {
    return `
      <div class="kicker">Principle</div>
      <h2>${esc(r.name)}</h2>
      <p class="lead">${esc(r.claim)}</p>
      ${sec('Why', paras(r.why))}
      ${sec('What to do', ul(r.apply.map(esc)))}
      ${sec('Sources', srcs(r.src))}`;
  },
  g(g) {
    return `
      <div class="kicker">Region</div>
      <h2>${esc(g.name)}</h2>
      ${sec('Muscles', ul(g.muscles.map((i) => link('m', i)), 'plainlist'))}
      ${sec('Pain patterns', g.pains.length ? ul(g.pains.map((i) => link('p', i)), 'plainlist one') : '<p>None written yet.</p>')}`;
  },
  home() {
    const mine = [];
    for (const k of ['p', 'm', 's']) for (const o of Object.values(D[KIND[k][0]])) if (o.me) mine.push(link(k, o.id));
    return `
      <div class="kicker">Start anywhere</div>
      <h2>Click a muscle</h2>
      <p class="lead">Drag to turn the figure and scroll to zoom. A click on a muscle opens its card, and every name on a card opens the next one.</p>
      <p>The anatomy and pain text is a draft from textbook knowledge that no clinician has reviewed. Use it to learn the terms, and see a clinician for a diagnosis.</p>
      ${mine.length ? sec('Cards with a note about you', ul(mine, 'plainlist')) : ''}
      ${sec('Sports and practices', chips('s', Object.keys(D.sports)))}
      ${sec('Principles', ul(Object.keys(D.principles).map((i) => link('r', i)), 'plainlist one'))}
      ${sec('Reading the figure', `<p>Red-brown is muscle belly, ivory is tendon and bone, and pale blue-grey is ligament and cartilage. "Peel a layer" hides every muscle visible from the current angle, so that the deeper ones show.</p>`)}`;
  },
};

// ---------- figure ----------
const meshesOf = (k, id) => {
  const o = get(k, id);
  if (!o) return [];
  if (k === 'm') return o.mesh;
  if (k === 'x') return o.prime.flatMap((i) => D.muscles[i].mesh);
  if (k === 'p') return o.struct;
  return [];
};
function focusFor(k, id) {
  const o = get(k, id), roles = new Map();
  if (k === 'm') { o.mesh.forEach((b) => roles.set(b, 0)); return { roles, frame: o.mesh, see: o.mesh }; }
  if (k === 'x') {
    o.stab.forEach((i) => D.muscles[i].mesh.forEach((b) => roles.set(b, 2)));
    o.prime.forEach((i) => D.muscles[i].mesh.forEach((b) => roles.set(b, 0)));
    return { roles, frame: meshesOf('x', id) };
  }
  if (k === 'p') {
    o.muscles.forEach((i) => D.muscles[i].mesh.forEach((b) => roles.set(b, 'n')));
    o.struct.forEach((b) => roles.set(b, 'pain'));
    return { roles, frame: o.struct };
  }
  if (k === 's') {
    o.muscles.forEach((x, n) => D.muscles[x.id].mesh.forEach((b) => roles.set(b, Math.min(3, Math.floor((n / o.muscles.length) * 4)))));
    return { roles };
  }
  return {};
}
const dot = (c, t) => `<span>${esc(t)}<i style="background:${c}"></i></span>`;
function legendFor(k) {
  if (k === 'm') return dot('#1A33E0', 'This muscle') + (attachOn ? dot('#0E1F8F', 'Where it starts') + dot('#E3A008', 'Where it ends') : dot('#DFE3FB', 'Its tendon'));
  if (k === 'x') return dot('#1A33E0', 'Prime mover') + dot('#8592F0', 'Helper or stabilizer');
  if (k === 'p') return dot('#D9480F', 'Structure under load') + dot('#B2574B', 'Muscles involved');
  if (k === 's') return `<span>Most important<i class="ramp"></i>less</span>`;
  return dot('#B2574B', 'Muscle') + dot('#ECE5D3', 'Tendon and bone') + dot('#C6CFD8', 'Ligament and cartilage');
}
const cleanBase = (b) => b.replace(/[()]/g, '');
const KNAME = { m: 'Muscle with no card yet', t: 'Fascia or tendon', b: 'Bone', l: 'Ligament or cartilage' };

const tip = $('tip');
const viewer = createViewer($('canvas'), {
  owner: D.meshOwner,
  onProgress: (f) => { $('loading-bar').style.transform = `scaleX(${f})`; },
  onPick(p) {
    if (p && p.card) location.hash = `c=m:${p.card}`;
  },
  onHover(p) {
    if (!p) { tip.hidden = true; return; }
    const m = p.card && D.muscles[p.card];
    const side = p.side === 'C' ? '' : p.side === 'R' ? ', right' : ', left';
    tip.innerHTML = m
      ? `${esc(m.name)}<small>${m.mesh.length > 1 ? esc(cleanBase(p.base)) + side : 'Click to open' }</small>`
      : `${esc(cleanBase(p.base))}<small>${KNAME[p.k]}${side}</small>`;
    tip.hidden = false;
    const w = tip.offsetWidth;
    tip.style.left = Math.min(p.x + 14, window.innerWidth - w - 8) + 'px';
    tip.style.top = p.y + 16 + 'px';
  },
});
viewer.ready.then(() => { $('loading').hidden = true; shown = null; trail.length = 0; route(); }, (e) => { $('loading-text').textContent = 'The figure did not load: ' + (e.message || e); });
window.__viewer = viewer;

$('regions').innerHTML = '<b>Regions</b>' + D.regions.map((r) => `<a href="#c=g:${r.id}" data-r="${r.id}">${esc(r.name)}</a>`).join('');
$('t-peel').onclick = () => { $('t-restore').disabled = viewer.peel() === 0; };
$('t-restore').onclick = () => { $('t-restore').disabled = viewer.restore() === 0; };
$('t-muscles').onclick = (e) => {
  const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
  e.currentTarget.setAttribute('aria-pressed', on);
  viewer.setMuscles(on);
};
$('t-home').onclick = () => { if (state().c) location.hash = ''; else viewer.home(); };

// ---------- routing ----------
function state() {
  const q = new URLSearchParams(location.hash.slice(1));
  return { v: q.get('v') || 'body', c: q.get('c'), s: q.get('s') };
}
const trail = [];
let shown = null;
function route() {
  const st = state();
  document.body.classList.toggle('fixed', st.v === 'body');
  for (const v of ['body', 'index', 'sources']) $('view-' + v).hidden = v !== st.v;
  document.querySelectorAll('#views button').forEach((b) => b.classList.toggle('on', b.dataset.v === st.v));
  if (st.v === 'index') return renderIndex();
  if (st.v === 'sources') return renderSources(st.s);
  const [k, id] = (st.c || '').split(':');
  const o = k === 'g' ? regionOf[id] : get(k, id);
  const keyNow = o ? st.c : '';
  if (keyNow === shown) return;
  if (trail[trail.length - 2] === keyNow) trail.pop(); else trail.push(keyNow);
  shown = keyNow;
  const card = $('card');
  card.innerHTML = `<div class="nav">${trail.length > 1 ? '<button class="back" id="back">Back</button>' : '<span></span>'}${o ? '<a class="back" href="#">Close</a>' : ''}</div>` + (o ? CARD[k](o) : CARD.home());
  card.scrollTop = 0;
  document.querySelectorAll('#regions a').forEach((a) => a.classList.toggle('on', k === 'g' && a.dataset.r === id));
  $('legend').innerHTML = legendFor(o ? k : '');
  document.title = (o ? o.name + ' · ' : '') + 'Body atlas';
  if (!o) { viewer.setFocus({}); if (trail.length > 1) viewer.home(); return; }
  if (k === 'g') { viewer.setFocus({}); viewer.frameRegion(o.lo, o.hi, BACK_REGIONS.has(id)); return; }
  const f = focusFor(k, id);
  viewer.setFocus(f);
  if (k === 's' || k === 'r') viewer.home();
}
window.addEventListener('hashchange', route);

$('card').addEventListener('click', (e) => {
  if (e.target.id === 'back') history.back();
  if (e.target.id === 'attach') {
    attachOn = !attachOn;
    e.target.setAttribute('aria-pressed', attachOn);
    viewer.setAttach(attachOn);
    $('legend').innerHTML = legendFor('m');
  }
});
let hov = null;
document.addEventListener('mouseover', (e) => {
  const a = e.target.closest && e.target.closest('[data-hov]');
  const key = a && a.closest('#card') ? a.dataset.hov : null;
  if (key === hov) return;
  hov = key;
  viewer.emphasize(key ? meshesOf(...key.split(':')) : null);
});
document.querySelectorAll('#views button').forEach((b) => {
  b.onclick = () => { location.hash = b.dataset.v === 'body' ? (shown ? 'c=' + shown : '') : 'v=' + b.dataset.v; };
});

// ---------- search ----------
const entries = [];
for (const k of Object.keys(KIND)) for (const o of Object.values(D[KIND[k][0]])) {
  entries.push({ k, id: o.id, name: o.name, text: [o.name, ...(o.aka || []), o.kind || '', o.equip || ''].join(' | ').toLowerCase() });
}
D.regions.forEach((r) => entries.push({ k: 'g', id: r.id, name: r.name, text: r.name.toLowerCase() }));
const input = $('search'), results = $('results');
let found = [], cur = 0;
function search() {
  const q = input.value.trim().toLowerCase();
  if (!q) { results.hidden = true; return; }
  const words = q.split(/\s+/);
  found = entries.map((e) => {
    if (!words.every((w) => e.text.includes(w))) return null;
    const n = e.name.toLowerCase();
    return { e, score: (n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : 3) + ('mpxsrg'.indexOf(e.k)) / 10 };
  }).filter(Boolean).sort((a, b) => a.score - b.score).slice(0, 12).map((x) => x.e);
  cur = 0;
  results.innerHTML = found.length
    ? found.map((e, i) => `<li data-i="${i}" class="${i === 0 ? 'on' : ''}"><span>${esc(e.name)}</span><small>${e.k === 'g' ? 'Region' : KIND[e.k][1]}</small></li>`).join('')
    : '<li class="none">Nothing matches. Try a plain name such as "calf" or "shin splints".</li>';
  results.hidden = false;
}
function go(i) {
  const e = found[i];
  if (!e) return;
  input.value = '';
  results.hidden = true;
  input.blur();
  location.hash = `c=${e.k}:${e.id}`;
}
input.addEventListener('input', search);
input.addEventListener('focus', search);
input.addEventListener('keydown', (ev) => {
  if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
    ev.preventDefault();
    if (!found.length) return;
    cur = (cur + (ev.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length;
    [...results.children].forEach((li, i) => li.classList.toggle('on', i === cur));
    results.children[cur].scrollIntoView({ block: 'nearest' });
  } else if (ev.key === 'Enter') go(cur);
  else if (ev.key === 'Escape') { results.hidden = true; input.blur(); }
});
results.addEventListener('mousedown', (ev) => { const li = ev.target.closest('li[data-i]'); if (li) go(+li.dataset.i); });
document.addEventListener('mousedown', (ev) => { if (!ev.target.closest('.search')) results.hidden = true; });
document.addEventListener('keydown', (ev) => {
  if (ev.key === '/' && document.activeElement !== input) { ev.preventDefault(); input.focus(); }
});

// ---------- index ----------
function renderIndex() {
  const el = $('view-index');
  if (el.dataset.done) return;
  el.dataset.done = 1;
  const col = (title, items) => `<div><h3>${esc(title)}</h3><ul>${items.map((t) => `<li>${t}</li>`).join('')}</ul></div>`;
  const kinds = [['strength', 'Strength'], ['rehab', 'Rehabilitation'], ['mobility', 'Mobility'], ['pilates', 'Pilates'], ['yoga', 'Yoga']];
  const n = (k) => Object.keys(D[k]).length;
  el.innerHTML = `
    <h2>Muscles</h2><p class="intro">${n('muscles')} cards, grouped by the region each muscle sits in.</p>
    <div class="cols">${D.regions.map((r) => col(r.name, Object.values(D.muscles).filter((m) => m.region === r.id).map((m) => link('m', m.id)))).join('')}</div>
    <h2>Pain patterns</h2><p class="intro">${n('pains')} cards. Each one lists the usual cause, the alternatives, a plan, and the signs that need a clinician.</p>
    <div class="cols">${D.regions.map((r) => [r, Object.values(D.pains).filter((p) => p.region === r.id)]).filter((x) => x[1].length).map(([r, ps]) => col(r.name, ps.map((p) => link('p', p.id)))).join('')}</div>
    <h2>Exercises</h2><p class="intro">${n('exercises')} cards, from barbell lifts to rehabilitation drills, Pilates exercises, and yoga poses.</p>
    <div class="cols">${kinds.map(([k, t]) => col(t, Object.values(D.exercises).filter((e) => e.kind === k).map((e) => link('x', e.id)))).join('')}</div>
    <h2>Sports and practices</h2>
    <div class="cols">${col('Ranked muscles and pain patterns', Object.keys(D.sports).map((i) => link('s', i)))}${col('Principles', Object.keys(D.principles).map((i) => link('r', i)))}</div>`;
}

// ---------- sources ----------
function renderSources(sel) {
  const el = $('view-sources');
  if (!el.dataset.done) {
    el.dataset.done = 1;
    const list = Object.values(D.sources).sort((a, b) => a.authors.localeCompare(b.authors));
    const tally = { a: 0, p: 0, n: 0 };
    list.forEach((s) => { tally[s.check]++; });
    const CHECK = { a: 'Finding stated in the abstract', p: 'Main claim in the abstract, one detail recalled from the full text', n: 'Unchecked: the abstract reports no results' };
    const used = (s) => s.used.map(([k, id]) => link(k, id, 'chip')).join('');
    el.innerHTML = `
      <h2>What this atlas rests on</h2>
      <ul class="limits">
        <li>The figure is the Z-Anatomy model (Gauthier Kervyn and Marcin Zielinski, CC BY-SA 4.0), which builds on BodyParts3D, © The Database Center for Life Science (CC BY 4.0). The meshes were simplified for the web, and the left side mirrors the right.</li>
        <li>Every paper below was matched to its PubMed record by title, first author, year, and journal on 7 December 2026. One paper is not in PubMed and carries a DOI.</li>
        <li>Claude compared the one-line finding under each paper with the paper's PubMed abstract on the same day and corrected it. Full texts were not read. Each paper carries the result: ${tally.a} findings are stated in the abstract, ${tally.p} have one detail recalled from the full text, and ${tally.n} are unchecked because the abstract reports no results (guidelines and commentaries) or does not exist.</li>
        <li>Anatomy text (actions, attachments, nerves), exercise cues, and the pain cards are textbook-level content written from memory and not reviewed by a clinician. The pain cards are for planning training. A clinician makes a diagnosis.</li>
        <li>A repetition range marked "convention" has no study behind that specific number.</li>
      </ul>
      <h2>Papers</h2><p class="intro">${list.length} papers, alphabetical by first author. The chips under each paper are the cards that cite it.</p>
      <ul class="srclist">${list.map((s) => `<li id="src-${s.id}">
        <div class="t">${esc(s.authors)} (${s.year}). ${esc(s.title)}.</div>
        <div class="r">${esc(s.ref)} · ${s.pmid ? `<a href="https://pubmed.ncbi.nlm.nih.gov/${s.pmid}/" target="_blank" rel="noopener">PubMed ${s.pmid}</a>` : `<a href="https://doi.org/${esc(s.doi)}" target="_blank" rel="noopener">doi ${esc(s.doi)}</a>`}</div>
        <p class="f">${esc(s.finding)}</p><p class="ck ck-${s.check}">${CHECK[s.check]}</p><div class="chips">${used(s)}</div></li>`).join('')}</ul>`;
  }
  el.querySelectorAll('.srclist li.on').forEach((li) => li.classList.remove('on'));
  const li = sel && $('src-' + sel);
  if (li) { li.classList.add('on'); li.scrollIntoView({ block: 'center' }); } else window.scrollTo(0, 0);
}

route();
