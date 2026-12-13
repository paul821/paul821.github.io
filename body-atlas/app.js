// Routing, cards, search, index, and sources. The figure itself lives in viewer.js.
import { createViewer } from './viewer.js';

const D = await (await fetch('data/atlas.json')).json();
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const A = (v) => (Array.isArray(v) ? v : []);
const O = (v) => (v && typeof v === 'object' ? v : {});
const cap = (s) => String(s || '').replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Every top-level key is read through these, so that a key the build has not written yet reads as empty.
for (const k of ['muscles', 'pains', 'exercises', 'sports', 'principles', 'sources', 'meshOwner']) D[k] = O(D[k]);
for (const k of ['regions', 'locations', 'domains', 'kinds', 'qualities', 'patterns', 'principleGroups']) D[k] = A(D[k]);

const KIND = { m: ['muscles', 'Muscle'], p: ['pains', 'Pain pattern'], x: ['exercises', 'Exercise'], s: ['sports', 'Sport'], r: ['principles', 'Principle'] };
const KLABEL = { g: 'Region', l: 'Where it hurts', q: 'Training quality', w: 'Finder' };
const get = (k, id) => (KIND[k] ? D[KIND[k][0]][id] || null : null);
const all = (k) => Object.values(D[KIND[k][0]]);
const regionOf = Object.fromEntries(D.regions.map((r) => [r.id, r]));
const locOf = Object.fromEntries(D.locations.map((l) => [l.id, l]));
const domainOf = Object.fromEntries(D.domains.map((d) => [d.id, d]));
const kindName = Object.fromEntries(D.kinds.map((k) => [k[0], k[1]]));
const groupOf = Object.fromEntries(D.principleGroups.map((g) => [g.id, g]));
const BACK_REGIONS = new Set(['upper-back', 'lower-back', 'hip']);
const meshOfMuscle = (i) => A(O(D.muscles[i]).mesh);

// ---------- places where it hurts ----------
// A place lists the pain cards whose "loc" line names it. The build writes that list; it is rebuilt here as well,
// so that the finder works on a data file written before the build added it.
const painsAt = (l) => {
  const ids = A(l.pains).filter((i) => D.pains[i]);
  for (const p of all('p')) if (A(p.loc).includes(l.id) && !ids.includes(p.id)) ids.push(p.id);
  return ids;
};
const areas = [];
for (const l of D.locations) {
  let a = areas.find((x) => x.name === l.area && x.domain === l.domain);
  if (!a) areas.push(a = { name: l.area || 'Other', domain: l.domain, places: [] });
  a.places.push(l);
}
const unplaced = all('p').filter((p) => !A(p.loc).some((i) => locOf[i]));

// ---------- training qualities ----------
// A topic is a training quality, a principle group, or both under one id ("power" is both).
const TOPIC_NAME = {
  strength: 'Strength', hypertrophy: 'Muscle growth', power: 'Power', mobility: 'Mobility', stability: 'Stability',
  endurance: 'Endurance', skill: 'Skill', functional: 'Functional training', conditioning: 'Conditioning',
  rehab: 'Rehabilitation', tissue: 'Tendon, bone, and connective tissue',
};
const FEATURED = ['power', 'functional', 'mobility'];
const COMPOUND = new Set(['squat', 'hinge', 'lunge', 'push', 'pull', 'carry', 'rotate', 'jump', 'throw', 'sprint', 'locomotion']);
const topicIds = [...new Set([...FEATURED, ...D.qualities, ...D.principleGroups.map((g) => g.id).filter((g) => g !== 'base')])];
const topicName = (id) => TOPIC_NAME[id] || O(groupOf[id]).name || kindName[id] || cap(id);
function topicExercises(id) {
  const ex = all('x');
  let list = ex.filter((e) => A(e.quality).includes(id));
  let basis = 'quality';
  if (!list.length) { list = ex.filter((e) => e.kind === id); basis = 'kind'; }
  if (!list.length && id === 'functional') { list = ex.filter((e) => A(e.pattern).some((p) => COMPOUND.has(p))); basis = 'pattern'; }
  return { list, basis };
}
const topicPrinciples = (id) => A(O(groupOf[id]).principles).filter((i) => D.principles[i]);
function resolve(k, id) {
  if (k === 'g') return regionOf[id] || null;
  if (k === 'l') return locOf[id] || null;
  if (k === 'q') return topicIds.includes(id) || kindName[id] ? { id, name: topicName(id) } : null;
  if (k === 'w') return id === 'all' || domainOf[id] ? { id, name: id === 'all' ? 'Where it hurts' : 'Where it hurts: ' + domainOf[id].name } : null;
  return get(k, id);
}

// ---------- small renderers ----------
const link = (k, id, cls = '') => {
  const o = resolve(k, id);
  return o ? `<a href="#c=${k}:${esc(id)}" data-hov="${k}:${esc(id)}"${cls ? ` class="${cls}"` : ''}>${esc(o.name)}</a>` : '';
};
const linked = (k, ids) => A(ids).filter((i) => resolve(k, i));
const chips = (k, ids, cls = '') => {
  const ok = linked(k, ids);
  return ok.length ? `<div class="chips">${ok.map((i) => link(k, i, 'chip ' + cls)).join('')}</div>` : '';
};
const srcLabel = (s) => `${String(s.authors || s.title || s.id).split(',')[0].trim()} ${s.year || ''}`.trim();
const MARK = {
  convention: ['convention', 'A common practice with no study behind this specific number or wording'],
  unverified: ['unverified', 'The writer could not confirm this statement on a fetched page'],
};
const markTag = (mark) => {
  const m = MARK[mark];
  if (!m) return '';
  return mark === 'convention' && D.principles['rep-range']
    ? `<a class="src conv" href="#c=r:rep-range" title="${m[1]}">${m[0]}</a>`
    : `<span class="src conv" title="${m[1]}">${m[0]}</span>`;
};
const srcTag = (k) => {
  const s = D.sources[k];
  return s
    ? `<a class="src" href="#v=sources&s=${encodeURIComponent(k)}" title="${esc(s.title)}">${esc(srcLabel(s))}</a>`
    : `<span class="src conv" title="This key is missing from the source list">${esc(k)}</span>`;
};
// Inline citations: small links that follow the sentence they support.
const cite = (keys, mark) => {
  const out = [...new Set(A(keys))].map(srcTag).join('') + markTag(mark);
  return out ? ` <span class="cites">${out}</span>` : '';
};
// Block citations under a paragraph or a row. "conv" is the older flag for a convention.
const srcs = (keys, conv, mark) => {
  const out = [...new Set(A(keys))].map(srcTag).join('') + markTag(mark || (conv ? 'convention' : ''));
  return out ? `<div class="srcs">${out}</div>` : '';
};
const fieldCite = (o, ...fields) => {
  const keys = fields.flatMap((f) => A(O(o.cite)[f]));
  const mark = fields.map((f) => O(o.marks)[f]).find(Boolean);
  return srcs(keys, false, mark);
};
const para = (t) => (t ? `<p>${esc(t)}</p>` : '');
const paras = (list) => A(list).map(para).join('');
const ul = (list, cls = '') => (A(list).length ? `<ul${cls ? ` class="${cls}"` : ''}>${list.map((t) => `<li>${t}</li>`).join('')}</ul>` : '');
const me = (t) => (t ? `<p class="me"><b>Your note</b>${esc(t)}</p>` : '');
const regionLinks = (ids) => A(ids).filter((r) => regionOf[r]).map((r) => `<a href="#c=g:${r}">${esc(regionOf[r].name)}</a>`).join(', ');
const kicker = (...parts) => `<div class="kicker">${parts.filter(Boolean).join(' · ')}</div>`;
const aka = (o) => (A(o.aka).length ? `<p class="aka">Also called ${esc(o.aka.join(', '))}</p>` : '');

// An item is { t, src, mark, label }.
const item = (it) => `${it.label ? `<b>${esc(it.label)}.</b> ` : ''}${esc(it.t)}${cite(it.src, it.mark)}`;
const items = (list, cls = 'items') => ul(A(list).filter((it) => it && it.t).map(item), cls);
// A row is an object with named parts: a title, a body, and an optional closing part with its own label.
const rows = (list, head, body, tail, tailLabel, ordered) => {
  const ok = A(list).filter((r) => r && (r[head] || r[body]));
  if (!ok.length) return '';
  return `<${ordered ? 'ol' : 'ul'} class="rows${ordered ? ' steps' : ''}">${ok.map((r) => `<li>
    <div class="hd"><b>${esc(r[head])}</b></div>
    ${r[body] ? `<p>${esc(r[body])}</p>` : ''}
    ${r[tail] ? `<p class="tail"><i>${tailLabel}</i> ${esc(r[tail])}</p>` : ''}
    ${srcs(r.src, false, r.mark)}</li>`).join('')}</${ordered ? 'ol' : 'ul'}>`;
};

// ---------- sections that open and close ----------
// The reader's choice is kept per section kind ("p.tests"), so that it holds from one card to the next.
const OPEN = (() => { try { return JSON.parse(localStorage.getItem('body-atlas-open')) || {}; } catch (e) { return {}; } })();
const fold = (key, title, body, open = true, n = 0) => {
  if (!body) return '';
  const isOpen = key in OPEN ? OPEN[key] : open;
  return `<details class="fold" data-fold="${key}"${isOpen ? ' open' : ''}><summary><span>${title}</span>${n ? `<small>${n}</small>` : ''}</summary><div class="fold-b">${body}</div></details>`;
};
document.addEventListener('toggle', (e) => {
  const d = e.target;
  if (!d || !d.dataset || !d.dataset.fold) return;
  OPEN[d.dataset.fold] = d.open;
  try { localStorage.setItem('body-atlas-open', JSON.stringify(OPEN)); } catch (err) { /* private mode: the choice lasts for this visit */ }
}, true);
const len = (v) => A(v).length;

let attachOn = false;

const exRows = (list) => `<ul class="rows">${list.map((t) => `<li>
  <div class="hd">${link('x', t.ex)}<span class="reps">${esc(t.reps)}</span></div>
  ${para(t.why)}${srcs(t.src, t.conv, t.mark)}</li>`).join('')}</ul>`;
const tags = (e) => {
  const q = A(e.quality).map((x) => `<a class="chip tag" href="#c=q:${esc(x)}">${esc(topicName(x))}</a>`);
  const p = A(e.pattern).map((x) => `<a class="chip tag" href="#v=index&pt=${esc(x)}" title="Every exercise with this movement pattern">${esc(cap(x))}</a>`);
  return q.length || p.length ? `<div class="chips tags">${q.join('')}${p.join('')}</div>` : '';
};
const painRows = (ids) => `<ul class="rows">${ids.map((i) => {
  const p = D.pains[i];
  return `<li><div class="hd">${link('p', i)}<span class="reps">${esc(A(p.regions).filter((r) => regionOf[r]).map((r) => regionOf[r].name).join(', '))}</span></div>${para(p.where)}</li>`;
}).join('')}</ul>`;
const placeList = (places) => ul(places.map((l) => `${link('l', l.id)} <small class="n">${painsAt(l).length}</small>`), 'plainlist one');

const CARD = {
  m(m) {
    const train = A(m.train).filter((t) => D.exercises[t.ex]);
    const extra = linked('x', m.exercises).filter((e) => !train.some((t) => t.ex === e));
    const act = A(m.act);
    const sports = A(m.sports).filter((s) => D.sports[s.id]);
    const att = [
      m.origin && `<dt><i style="background:#0E1F8F"></i>Starts</dt><dd>${esc(m.origin)}</dd>`,
      m.insertion && `<dt><i style="background:#E3A008"></i>Ends</dt><dd>${esc(m.insertion)}</dd>`,
      m.nerve && `<dt>Nerve</dt><dd>${esc(m.nerve)}</dd>`,
      len(m.roots) && `<dt>Roots</dt><dd>${A(m.roots).map(item).join('<br>')}</dd>`,
      len(m.blood) && `<dt>Blood</dt><dd>${A(m.blood).map(item).join('<br>')}</dd>`,
    ].filter(Boolean).join('');
    return `
      ${kicker('Muscle', regionLinks(m.regions))}
      <h2>${esc(m.name)}</h2>
      ${aka(m)}
      ${act.length ? `<p class="lead">${esc(act[0])}</p>` : ''}
      ${me(m.me)}
      ${fold('m.act', 'What it does', ul(act.map(esc)) + fieldCite(m, 'act'))}
      ${fold('m.att', 'Attachments, nerve, and blood supply', `${att ? `<dl class="att">${att}</dl>` : ''}${fieldCite(m, 'att', 'nerve')}
        <button class="toggle" id="attach" aria-pressed="${attachOn}">Show the attachment areas on the bone</button>`)}
      ${fold('m.train', 'How to train it', train.length || m.note ? `${train.length ? exRows(train) : ''}${m.note ? `<p class="note">${esc(m.note)}</p>${fieldCite(m, 'note')}` : ''}` : '', true, train.length)}
      ${fold('m.mech', 'Biomechanics', items(m.mech), false, len(m.mech))}
      ${fold('m.arch', 'Architecture and fibre type', items(m.arch), false, len(m.arch))}
      ${fold('m.palpate', 'How to find it by touch', items(m.palpate), false)}
      ${fold('m.tests', 'How clinicians test it', rows(m.tests, 'name', 'how', 'shows', 'What it shows.'), false, len(m.tests))}
      ${fold('m.injury', 'Typical injuries', items(m.injury), false, len(m.injury))}
      ${fold('m.variant', 'Anatomical variations', items(m.variant), false, len(m.variant))}
      ${fold('m.extra', 'Other exercises that train it', chips('x', extra), true, extra.length)}
      ${fold('m.helps', 'Exercises where it assists', chips('x', linked('x', m.helps)), false, len(m.helps))}
      ${fold('m.pains', 'When it hurts', linked('p', m.pains).length ? ul(linked('p', m.pains).map((p) => link('p', p)), 'plainlist one') : '')}
      ${fold('m.sports', 'Where it matters', sports.length ? `<ul class="rows">${sports.map((s) => `<li><div class="hd">${link('s', s.id)}<span class="reps">rank ${esc(s.rank)}</span></div>${para(s.role)}</li>`).join('')}</ul>` : '', true, sports.length)}
      ${fold('m.with', 'Works with', chips('m', m.with))}
      ${fold('m.against', 'Works against', chips('m', m.against))}`;
  },
  p(p) {
    const places = linked('l', p.loc);
    const alts = A(p.alts).filter((a) => a && (a.label || a.text));
    return `
      ${kicker('Pain pattern', regionLinks(p.regions))}
      <h2>${esc(p.name)}</h2>
      ${aka(p)}
      <p class="warn">General reference text for planning training. No clinician has reviewed it, and a clinician makes the diagnosis.</p>
      ${p.where ? `<p class="lead">${esc(p.where)}</p>${fieldCite(p, 'where')}` : ''}
      ${places.length ? `<div class="chips places">${places.map((i) => link('l', i, 'chip')).join('')}</div>` : ''}
      ${me(p.me)}
      ${len(p.flags) ? `<div class="urgent"><h3>See a clinician if</h3>${ul(p.flags.map(esc), 'flags')}${fieldCite(p, 'flags')}</div>` : ''}
      ${fold('p.usual', 'What it usually is', para(p.usual) + (p.usual ? fieldCite(p, 'usual') : ''))}
      ${fold('p.alts', 'What else it could be', ul(alts.map((a) => `<b>${esc(a.label)}.</b> ${esc(a.text)}${cite(a.src, a.mark)}`), 'items'), true, alts.length)}
      ${fold('p.mech', 'Mechanism', items(p.mech), false, len(p.mech))}
      ${fold('p.tissue', 'Structures involved', items(p.tissue), false, len(p.tissue))}
      ${fold('p.who', 'Who gets it', items(p.who), false, len(p.who))}
      ${fold('p.tests', 'Clinical tests', rows(p.tests, 'name', 'how', 'accuracy', 'Reported accuracy.'), false, len(p.tests))}
      ${fold('p.imaging', 'Imaging and other tests', items(p.imaging), false, len(p.imaging))}
      ${fold('p.now', 'This week', para(p.now) + (p.now ? fieldCite(p, 'now') : ''))}
      ${fold('p.build', 'Over the following weeks', para(p.build) + (p.build ? fieldCite(p, 'build') : ''))}
      ${fold('p.stages', 'Staged plan', rows(p.stages, 'name', 'do', 'next', 'Move on when.', true), false, len(p.stages))}
      ${fold('p.rts', 'Return to sport', items(p.rts), false, len(p.rts))}
      ${fold('p.prog', 'Outlook', items(p.prog), false, len(p.prog))}
      ${fold('p.care', 'What a clinician may add', items(p.care), false, len(p.care))}
      ${fold('p.keep', 'Exercises to keep', chips('x', p.keep))}
      ${fold('p.pause', 'Exercises to pause', chips('x', p.pause, 'pause'))}
      ${fold('p.muscles', 'Muscles involved', chips('m', p.muscles))}
      ${fold('p.sports', 'Common in', chips('s', p.sports))}
      ${fold('p.src', 'Sources for the card as a whole', srcs(p.src))}`;
  },
  x(e) {
    const why = A(e.why).filter((w) => D.muscles[w.muscle]);
    const plans = A(e.plans).filter((r) => r && r.t);
    const step = chips('x', e.progress) || chips('x', e.regress)
      ? `<dl class="att steps2">${chips('x', e.progress) ? `<dt>Next step up</dt><dd>${chips('x', e.progress)}</dd>` : ''}${chips('x', e.regress) ? `<dt>Step down</dt><dd>${chips('x', e.regress)}</dd>` : ''}</dl>` : '';
    return `
      ${kicker('Exercise', esc(kindName[e.kind] || cap(e.kind)), esc(e.equip))}
      <h2>${esc(e.name)}</h2>
      ${tags(e)}
      ${e.dose ? `<p class="lead">${esc(e.dose)}</p>${srcs(e.src, e.conv, e.mark)}` : ''}
      ${fold('x.prime', 'Prime movers', chips('m', e.prime, 'prime'))}
      ${fold('x.stab', 'Helpers and stabilizers', chips('m', e.stab))}
      ${fold('x.how', 'How to do it', len(e.how) ? `<ol>${e.how.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>${fieldCite(e, 'how')}` : '')}
      ${fold('x.plans', 'Dose by training goal', plans.length ? `<ul class="rows">${plans.map((r) => `<li><div class="hd"><b>${esc(topicName(r.quality))}</b></div>${para(r.t)}${srcs(r.src, false, r.mark)}</li>`).join('')}</ul>` : '', true, plans.length)}
      ${fold('x.errors', 'Common errors', items(e.errors), false, len(e.errors))}
      ${fold('x.scale', 'Make it harder or easier', items(e.scale) + step, false)}
      ${fold('x.mech', 'What studies measured', items(e.mech), false, len(e.mech))}
      ${fold('x.caution', 'Who should change or skip it', items(e.caution), false, len(e.caution))}
      ${fold('x.why', 'Why it is chosen', why.length ? `<ul class="rows">${why.map((w) => `<li><div class="hd">${link('m', w.muscle)}<span class="reps">${esc(w.reps)}</span></div>${para(w.why)}${srcs(w.src, w.conv !== undefined ? w.conv : !len(w.src), w.mark)}</li>`).join('')}</ul>` : '', true, why.length)}
      ${fold('x.sub', 'Substitutes', chips('x', e.sub))}
      ${fold('x.sports', 'Prepares for', chips('s', e.sports))}
      ${fold('x.kept', 'Kept during', chips('p', e.keptIn))}
      ${fold('x.paused', 'Paused during', chips('p', e.pausedIn, 'pause'))}`;
  },
  s(s) {
    const mus = A(s.muscles).filter((x) => D.muscles[x.id]);
    const pains = A(s.pains).filter((x) => D.pains[x.id]);
    const exs = A(s.exercises).filter((x) => D.exercises[x.id]);
    const rank = (k, list, text) => `<ol class="rank">${list.map((x) => `<li><div>${link(k, x.id)}<span>${esc(x[text])}${cite(x.src, x.mark)}</span></div></li>`).join('')}</ol>`;
    return `
      ${kicker('Sport or practice')}
      <h2>${esc(s.name)}</h2>
      ${aka(s)}
      ${s.intro ? `<p class="lead">${esc(s.intro)}</p>${fieldCite(s, 'intro')}` : ''}
      ${me(s.me)}
      ${fold('s.demand', 'What it demands, as measured', items(s.demand), true, len(s.demand))}
      ${fold('s.muscles', 'Muscles, most important first', mus.length ? rank('m', mus, 'role') : '', true, mus.length)}
      ${fold('s.prep', 'Preparation priorities', items(s.prep), true, len(s.prep))}
      ${fold('s.exercises', 'Exercises that prepare for it', exs.length ? rank('x', exs, 'why') : '', true, exs.length)}
      ${fold('s.injury', 'Injury rates and sites', items(s.injury), true, len(s.injury))}
      ${fold('s.pains', 'Pain patterns, most common first', pains.length ? rank('p', pains, 'why') : '', true, pains.length)}
      ${fold('s.evidence', 'What studies show', s.evidence ? para(s.evidence) + srcs(s.src) : '')}`;
  },
  r(r) {
    const g = groupOf[r.group];
    return `
      ${kicker('Principle', g && r.group !== 'base' ? `<a href="#c=q:${esc(r.group)}">${esc(topicName(r.group))}</a>` : '')}
      <h2>${esc(r.name)}</h2>
      ${r.claim ? `<p class="lead">${esc(r.claim)}</p>${fieldCite(r, 'claim')}` : ''}
      ${fold('r.why', 'Why', paras(r.why) + (len(r.why) ? fieldCite(r, 'why') : ''))}
      ${fold('r.apply', 'What to do', ul(A(r.apply).map(esc)) + (len(r.apply) ? fieldCite(r, 'apply') : ''))}
      ${fold('r.detail', 'The numbers behind it', items(r.detail), false, len(r.detail))}
      ${fold('r.limits', 'What the evidence does not show', items(r.limits), false, len(r.limits))}
      ${fold('r.src', 'Sources for the card as a whole', srcs(r.src))}`;
  },
  g(g) {
    const ms = linked('m', g.muscles), ps = linked('p', g.pains);
    const places = D.locations.filter((l) => A(O(domainOf[l.domain]).regions).includes(g.id) && painsAt(l).length);
    return `
      ${kicker('Region')}
      <h2>${esc(g.name)}</h2>
      ${fold('g.muscles', 'Muscles', ul(ms.map((i) => link('m', i)), 'plainlist'), true, ms.length)}
      ${fold('g.pains', 'Pain patterns', ps.length ? ul(ps.map((i) => link('p', i)), 'plainlist one') : '<p>None written yet.</p>', true, ps.length)}
      ${fold('g.places', 'Where it hurts, by exact place', places.length ? placeList(places) : '', true)}`;
  },
  // One place: the pain cards that name it.
  l(l) {
    const ids = painsAt(l);
    const dom = O(domainOf[l.domain]);
    const near = D.locations.filter((x) => x.area === l.area && x.domain === l.domain && x.id !== l.id && painsAt(x).length);
    const sameRegion = ids.length ? [] : all('p').filter((p) => A(dom.regions).includes(p.region)).map((p) => p.id);
    return `
      ${kicker(`<a href="#c=w:all">Where it hurts</a>`, dom.id ? `<a href="#c=w:${esc(dom.id)}">${esc(l.area || dom.name)}</a>` : esc(l.area))}
      <h2>${esc(l.name)}</h2>
      ${len(l.find) ? `<p class="aka">Also described as ${esc(l.find.join(', '))}</p>` : ''}
      <p class="warn">A place can hurt for several reasons. These cards are general reference text that no clinician has reviewed. Each one names the signs that need a clinician, and a clinician makes the diagnosis.</p>
      ${ids.length
        ? fold('l.pains', 'Pain patterns felt here', painRows(ids), true, ids.length)
        : `<p>No pain card names this exact place yet.</p>${fold('l.region', 'Pain cards for the same part of the body', sameRegion.length ? painRows(sameRegion) : '', true, sameRegion.length)}`}
      ${fold('l.near', 'Places nearby', near.length ? placeList(near) : '')}`;
  },
  // The finder: every place, grouped by area, from head to foot.
  w(w) {
    const list = areas.filter((a) => w.id === 'all' || a.domain === w.id)
      .map((a) => [a, a.places.filter((l) => painsAt(l).length)]).filter((x) => x[1].length);
    const loose = unplaced.filter((p) => w.id === 'all' || A(O(domainOf[w.id]).regions).includes(p.region));
    const byRegion = D.regions.map((r) => [r, loose.filter((p) => p.region === r.id)]).filter((x) => x[1].length);
    return `
      ${kicker('Finder')}
      <h2>${w.id === 'all' ? 'Where it hurts' : esc(domainOf[w.id].name)}</h2>
      <p class="lead">Pick the place that hurts. Each place lists the pain patterns that are felt there, including pain that another structure refers to it.</p>
      <p class="warn">General reference text that no clinician has reviewed. A clinician makes the diagnosis.</p>
      ${D.domains.length ? `<div class="chips filter"><a class="chip${w.id === 'all' ? ' on' : ''}" href="#c=w:all">Whole body</a>${D.domains.map((d) => `<a class="chip${w.id === d.id ? ' on' : ''}" href="#c=w:${esc(d.id)}">${esc(d.name)}</a>`).join('')}</div>` : ''}
      ${list.map(([a, places]) => `<h3>${esc(a.name)}</h3>${placeList(places)}`).join('')}
      ${byRegion.length ? `<h3>Pain cards listed by region only</h3>${byRegion.map(([r, ps]) => `<p class="sub2">${esc(r.name)}</p>${ul(ps.map((p) => link('p', p.id)), 'plainlist one')}`).join('')}` : ''}
      ${!list.length && !byRegion.length ? '<p>No pain card is written for this part of the body yet.</p>' : ''}`;
  },
  // One training quality: its principles and its exercises, grouped by movement pattern.
  q(q) {
    const pr = topicPrinciples(q.id);
    const { list, basis } = topicExercises(q.id);
    const main = basis === 'quality' ? list.filter((e) => A(e.quality)[0] === q.id) : list;
    const also = list.filter((e) => !main.includes(e));
    const groups = [...D.patterns.map((p) => [cap(p), main.filter((e) => A(e.pattern)[0] === p)]),
      ['No pattern given', main.filter((e) => !D.patterns.includes(A(e.pattern)[0]))]].filter((g) => g[1].length);
    const sports = all('s').filter((s) => A(s.exercises).some((x) => main.some((e) => e.id === x.id)));
    const how = basis === 'quality' ? `Exercises that serve ${topicName(q.id).toLowerCase()} first`
      : basis === 'kind' ? `${topicName(q.id)} exercises` : 'Multi-joint exercises, by movement pattern';
    const filter = basis === 'quality' ? `#v=index&q=${esc(q.id)}` : '#v=index';
    return `
      ${kicker('Training quality')}
      <h2>${esc(q.name)}</h2>
      <div class="chips filter">${topicIds.map((t) => `<a class="chip${t === q.id ? ' on' : ''}" href="#c=q:${esc(t)}">${esc(topicName(t))}</a>`).join('')}</div>
      ${!pr.length && !list.length ? '<p>Nothing is written for this quality yet.</p>' : ''}
      ${fold('q.principles', 'Principles', pr.length ? `<ul class="rows">${pr.map((i) => `<li><div class="hd">${link('r', i)}</div>${para(D.principles[i].claim)}</li>`).join('')}</ul>` : '', true, pr.length)}
      ${fold('q.exercises', how, groups.length ? `${groups.map(([name, ex]) => `<p class="sub2">${esc(name)}</p>${chips('x', ex.map((e) => e.id))}`).join('')}
        <p class="more"><a href="${filter}">Filter these in the index</a></p>` : '', true, main.length)}
      ${fold('q.also', 'Exercises that serve it second', chips('x', also.map((e) => e.id)), false, also.length)}
      ${fold('q.sports', 'Sports whose preparation uses these exercises', chips('s', sports.map((s) => s.id)), true)}`;
  },
  home() {
    const mine = [];
    for (const k of ['p', 'm', 's']) for (const o of all(k)) if (o.me) mine.push(link(k, o.id));
    const placed = D.locations.filter((l) => painsAt(l).length).length;
    const topicRow = (t) => {
      const np = topicPrinciples(t).length, nx = topicExercises(t).list.length;
      return `<li><div class="hd">${link('q', t)}<span class="reps">${count(np, 'principle', 'principles')}, ${count(nx, 'exercise', 'exercises')}</span></div></li>`;
    };
    const rest = topicIds.filter((t) => !FEATURED.includes(t) && (topicPrinciples(t).length || topicExercises(t).list.length));
    const groups = D.principleGroups.filter((g) => linked('r', g.principles).length);
    const grouped = new Set(groups.flatMap((g) => g.principles));
    const loose = Object.keys(D.principles).filter((i) => !grouped.has(i));
    return `
      ${kicker('Start anywhere')}
      <h2>Click a muscle</h2>
      <p class="lead">Drag to turn the figure and scroll to zoom. A click on a muscle opens its card, and every name on a card opens the next one.</p>
      <p>No clinician has reviewed the text. A statement followed by a source link rests on that source, and a statement without one is a draft from textbook knowledge. Use the atlas to learn the terms, and see a clinician for a diagnosis.</p>
      <div class="entry">
        <a href="#c=w:all"><b>Where it hurts</b><span>${placed ? `Pick a place, from the temple to the heel, and see the pain patterns felt there. ${count(placed, 'place', 'places')}, ${count(Object.keys(D.pains).length, 'pain card', 'pain cards')}.` : `Pain patterns by part of the body. ${count(Object.keys(D.pains).length, 'pain card', 'pain cards')}.`}</span></a>
      </div>
      ${fold('home.train', 'Train a quality', `<ul class="rows">${FEATURED.map(topicRow).join('')}</ul>${rest.length ? `<div class="chips more">${rest.map((t) => link('q', t, 'chip')).join('')}</div>` : ''}
        <p class="more"><a href="#v=index&at=exercises">Filter every exercise by quality and movement pattern</a></p>`)}
      ${fold('home.mine', 'Cards with a note about you', mine.length ? ul(mine, 'plainlist') : '')}
      ${fold('home.sports', 'Sports and practices', chips('s', Object.keys(D.sports)), true, Object.keys(D.sports).length)}
      ${fold('home.principles', 'Principles', groups.map((g) => `${groups.length > 1 || loose.length ? `<p class="sub2">${esc(g.name)}</p>` : ''}${ul(linked('r', g.principles).map((i) => link('r', i)), 'plainlist one')}`).join('')
        + (loose.length ? ul(loose.map((i) => link('r', i)), 'plainlist one') : ''), true, Object.keys(D.principles).length)}
      ${fold('home.figure', 'Reading the figure', `<p>Red-brown is muscle belly, ivory is tendon and bone, and pale blue-grey is ligament and cartilage. "Peel a layer" hides every muscle visible from the current angle, so that the deeper ones show.</p>`)}`;
  },
};

// ---------- figure ----------
const structsAt = (l) => [...new Set(painsAt(l).flatMap((i) => A(D.pains[i].struct)))];
const meshesOf = (k, id) => {
  const o = resolve(k, id);
  if (!o) return [];
  if (k === 'm') return A(o.mesh);
  if (k === 'x') return A(o.prime).flatMap(meshOfMuscle);
  if (k === 'p') return A(o.struct);
  if (k === 'l') return structsAt(o);
  return [];
};
function focusFor(k, id) {
  const o = resolve(k, id), roles = new Map();
  if (!o) return {};
  if (k === 'm') { A(o.mesh).forEach((b) => roles.set(b, 0)); return { roles, frame: A(o.mesh), see: A(o.mesh) }; }
  if (k === 'x') {
    A(o.stab).forEach((i) => meshOfMuscle(i).forEach((b) => roles.set(b, 2)));
    A(o.prime).forEach((i) => meshOfMuscle(i).forEach((b) => roles.set(b, 0)));
    return { roles, frame: meshesOf('x', id) };
  }
  if (k === 'p') {
    A(o.muscles).forEach((i) => meshOfMuscle(i).forEach((b) => roles.set(b, 'n')));
    A(o.struct).forEach((b) => roles.set(b, 'pain'));
    return { roles, frame: A(o.struct).length ? A(o.struct) : A(o.muscles).flatMap(meshOfMuscle) };
  }
  if (k === 'l') {
    const st = structsAt(o);
    st.forEach((b) => roles.set(b, 'pain'));
    return { roles, frame: st };
  }
  if (k === 's') {
    const mus = A(o.muscles);
    mus.forEach((x, n) => meshOfMuscle(x.id).forEach((b) => { if (!roles.has(b)) roles.set(b, Math.min(3, Math.floor((n / mus.length) * 4))); }));
    return { roles };
  }
  return {};
}
const dot = (c, t) => `<span>${esc(t)}<i style="background:${c}"></i></span>`;
function legendFor(k) {
  if (k === 'm') return dot('#1A33E0', 'This muscle') + (attachOn ? dot('#0E1F8F', 'Where it starts') + dot('#E3A008', 'Where it ends') : dot('#DFE3FB', 'Its tendon'));
  if (k === 'x') return dot('#1A33E0', 'Prime mover') + dot('#8592F0', 'Helper or stabilizer');
  if (k === 'p') return dot('#D9480F', 'Structure under load') + dot('#B2574B', 'Muscles involved');
  if (k === 'l') return dot('#D9480F', 'Structures the pain cards for this place name');
  if (k === 's') return `<span>Most important<i class="ramp"></i>less</span>`;
  return dot('#B2574B', 'Muscle') + dot('#ECE5D3', 'Tendon and bone') + dot('#C6CFD8', 'Ligament and cartilage');
}
const cleanBase = (b) => String(b).replace(/[()]/g, '');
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
      ? `${esc(m.name)}<small>${A(m.mesh).length > 1 ? esc(cleanBase(p.base)) + side : 'Click to open' }</small>`
      : `${esc(cleanBase(p.base))}<small>${KNAME[p.k] || ''}${side}</small>`;
    tip.hidden = false;
    const w = tip.offsetWidth;
    tip.style.left = Math.min(p.x + 14, window.innerWidth - w - 8) + 'px';
    tip.style.top = p.y + 16 + 'px';
  },
});
viewer.ready.then(() => { $('loading').hidden = true; shown = null; trail.length = 0; route(); }, (e) => { $('loading-text').textContent = 'The figure did not load: ' + (e.message || e); });
window.__viewer = viewer;

$('regions').innerHTML = '<b>Regions</b>' + D.regions.map((r) => `<a href="#c=g:${r.id}" data-r="${r.id}">${esc(r.name)}</a>`).join('')
  + '<a class="hurts" href="#c=w:all" data-r="w">Where it hurts</a>';
$('t-peel').onclick = () => { $('t-restore').disabled = viewer.peel() === 0; };
$('t-restore').onclick = () => { $('t-restore').disabled = viewer.restore() === 0; };
$('t-muscles').onclick = (e) => {
  const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
  e.currentTarget.setAttribute('aria-pressed', on);
  viewer.setMuscles(on);
};
$('t-home').onclick = () => { if (state().c) location.hash = ''; else viewer.home(); };

// ---------- routing ----------
// The hash holds the screen (v), the card (c), the selected source (s), the source kind (k),
// and the index filters: training quality (q), movement pattern (pt), and the section to scroll to (at).
function state() {
  const q = new URLSearchParams(location.hash.slice(1));
  const v = q.get('v');
  return { v: v === 'index' || v === 'sources' ? v : 'body', c: q.get('c'), s: q.get('s'), k: q.get('k'), q: q.get('q'), pt: q.get('pt'), at: q.get('at') };
}
const trail = [];
let shown = null, lastView = null;
function route() {
  const st = state();
  const came = lastView;
  lastView = st.v;
  document.body.classList.toggle('fixed', st.v === 'body');
  for (const v of ['body', 'index', 'sources']) $('view-' + v).hidden = v !== st.v;
  document.querySelectorAll('#views button').forEach((b) => b.classList.toggle('on', b.dataset.v === st.v));
  if (st.v === 'index') return renderIndex(st, came !== 'index');
  if (st.v === 'sources') return renderSources(st, came !== 'sources');
  const cut = (st.c || '').indexOf(':');
  const k = cut > 0 ? st.c.slice(0, cut) : '', id = cut > 0 ? st.c.slice(cut + 1) : '';
  const o = CARD[k] && k !== 'home' ? resolve(k, id) : null;
  const keyNow = o ? st.c : '';
  if (keyNow === shown) return;
  if (trail[trail.length - 2] === keyNow) trail.pop(); else trail.push(keyNow);
  shown = keyNow;
  const card = $('card');
  const body = o ? CARD[k](o) : CARD.home();
  const folds = (body.match(/<details class="fold"/g) || []).length;
  card.innerHTML = `<div class="nav">${trail.length > 1 ? '<button class="back" id="back">Back</button>' : '<span></span>'}<span class="navr">${o && folds > 3 ? '<button class="back" id="openall">Open all</button><button class="back" id="closeall">Close all</button>' : ''}${o ? '<a class="back" href="#">Close</a>' : ''}</span></div>` + body;
  card.scrollTop = 0;
  document.querySelectorAll('#regions a').forEach((a) => a.classList.toggle('on', (k === 'g' && a.dataset.r === id) || ((k === 'w' || k === 'l') && a.dataset.r === 'w')));
  $('legend').innerHTML = legendFor(o ? k : '');
  document.title = (o ? o.name + ' · ' : '') + 'Body atlas';
  if (!o) { viewer.setFocus({}); if (trail.length > 1) viewer.home(); return; }
  if (k === 'g') { viewer.setFocus({}); if (o.lo && o.hi) viewer.frameRegion(o.lo, o.hi, BACK_REGIONS.has(id)); return; }
  const f = focusFor(k, id);
  viewer.setFocus(f);
  if (!A(f.frame).length) viewer.home();
}
window.addEventListener('hashchange', route);

$('card').addEventListener('click', (e) => {
  if (e.target.id === 'back') history.back();
  if (e.target.id === 'openall' || e.target.id === 'closeall') {
    $('card').querySelectorAll('details.fold').forEach((d) => { d.open = e.target.id === 'openall'; });
  }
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
  const cut = key ? key.indexOf(':') : -1;
  viewer.emphasize(key ? meshesOf(key.slice(0, cut), key.slice(cut + 1)) : null);
});
document.querySelectorAll('#views button').forEach((b) => {
  b.onclick = () => { location.hash = b.dataset.v === 'body' ? (shown ? 'c=' + shown : '') : 'v=' + b.dataset.v; };
});

// ---------- search ----------
// Each entry carries the lay words a reader might type. A pain card also carries the names and search words
// of the places it names, so that "temple" or "shoulder blade" finds both the place and its cards.
const entries = [];
const placeWords = (l) => [l.name, l.area, ...A(l.find)];
for (const k of Object.keys(KIND)) for (const o of all(k)) {
  const words = [o.name, ...A(o.aka), kindName[o.kind] || o.kind || '', o.equip || '', ...A(o.quality).map(topicName), ...A(o.pattern)];
  if (k === 'p') words.push(...A(o.loc).filter((i) => locOf[i]).flatMap((i) => placeWords(locOf[i])), ...A(o.regions).map((r) => O(regionOf[r]).name || ''));
  entries.push({ k, id: o.id, name: o.name, text: words.join(' | ').toLowerCase() });
}
D.regions.forEach((r) => entries.push({ k: 'g', id: r.id, name: r.name, text: r.name.toLowerCase() }));
D.locations.forEach((l) => entries.push({ k: 'l', id: l.id, name: l.name, text: [...placeWords(l), 'pain', 'hurts', 'ache', 'sore'].join(' | ').toLowerCase() }));
topicIds.forEach((t) => entries.push({ k: 'q', id: t, name: topicName(t), text: [topicName(t), t, 'training'].join(' | ').toLowerCase() }));
const ORDER = 'lpmxsrqg';
const input = $('search'), results = $('results');
let found = [], cur = 0;
function search() {
  const q = input.value.trim().toLowerCase();
  if (!q) { results.hidden = true; return; }
  const words = q.split(/\s+/);
  found = entries.map((e) => {
    if (!words.every((w) => e.text.includes(w))) return null;
    const n = e.name.toLowerCase();
    return { e, score: (n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : 3) + ORDER.indexOf(e.k) / 10 };
  }).filter(Boolean).sort((a, b) => a.score - b.score).slice(0, 14).map((x) => x.e);
  cur = 0;
  results.innerHTML = found.length
    ? found.map((e, i) => `<li data-i="${i}" class="${i === 0 ? 'on' : ''}"><span>${esc(e.name)}</span><small>${KLABEL[e.k] || KIND[e.k][1]}</small></li>`).join('')
    : '<li class="none">Nothing matches. Try a plain name such as "calf", "temple", or "shoulder blade".</li>';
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
const col = (title, list) => `<div><h3>${esc(title)}</h3><ul>${list.map((t) => `<li>${t}</li>`).join('')}</ul></div>`;
const n = (k) => Object.keys(D[k]).length;
function exerciseIndex(st) {
  const ex = all('x');
  const q = D.qualities.includes(st.q) ? st.q : '', pt = D.patterns.includes(st.pt) ? st.pt : '';
  const href = (q2, pt2) => '#v=index' + (q2 ? '&q=' + q2 : '') + (pt2 ? '&pt=' + pt2 : '');
  const row = (label, values, on, name, to) => {
    const used = values.filter((v) => ex.some((e) => A(e[label]).includes(v)));
    return used.length ? `<div class="frow"><b>${name}</b><div class="chips filter"><a class="chip${on ? '' : ' on'}" href="${to('')}">All</a>${used.map((v) => `<a class="chip${on === v ? ' on' : ''}" href="${to(v)}">${esc(label === 'quality' ? topicName(v) : cap(v))}</a>`).join('')}</div></div>` : '';
  };
  const hit = ex.filter((e) => (!q || A(e.quality).includes(q)) && (!pt || A(e.pattern).includes(pt)));
  const kinds = D.kinds.length ? D.kinds : [...new Set(ex.map((e) => e.kind))].map((k) => [k, cap(k)]);
  const known = new Set(kinds.map((k) => k[0]));
  const groups = [...kinds.map(([k, t]) => [t, hit.filter((e) => e.kind === k)]), ['Other', hit.filter((e) => !known.has(e.kind))]].filter((g) => g[1].length);
  const untagged = ex.filter((e) => !len(e.quality) && !len(e.pattern)).length;
  return `
    <p class="intro">${ex.length} cards, from barbell lifts, jumps, throws, and sprints to rehabilitation drills, Pilates exercises, and yoga poses. Pick a training quality, a movement pattern, or both.</p>
    ${row('quality', D.qualities, q, 'Training quality', (v) => href(v, pt))}
    ${row('pattern', D.patterns, pt, 'Movement pattern', (v) => href(q, v))}
    ${q || pt ? `<p class="intro shown">${count(hit.length, 'exercise', 'exercises')} ${[q && `for ${topicName(q).toLowerCase()}`, pt && `with the ${cap(pt).toLowerCase()} pattern`].filter(Boolean).join(' ')}. <a href="#v=index">Clear the filters</a>${q && resolve('q', q) ? ` · <a href="#c=q:${q}">Open the ${esc(topicName(q).toLowerCase())} card</a>` : ''}${untagged ? `<br>${count(untagged, 'exercise carries', 'exercises carry')} no quality or pattern yet, so a filter leaves ${untagged === 1 ? 'it' : 'them'} out.` : ''}</p>` : ''}
    ${groups.length ? `<div class="cols">${groups.map(([t, list]) => col(`${t} (${list.length})`, list.map((e) => link('x', e.id)))).join('')}</div>` : '<p>No exercise matches both filters.</p>'}`;
}
function renderIndex(st, arrived) {
  const el = $('view-index');
  if (!el.dataset.done) {
    el.dataset.done = 1;
    const placedAreas = areas.map((a) => [a, a.places.filter((l) => painsAt(l).length)]).filter((x) => x[1].length);
    const groups = D.principleGroups.filter((g) => linked('r', g.principles).length);
    const grouped = new Set(groups.flatMap((g) => g.principles));
    const loose = Object.keys(D.principles).filter((i) => !grouped.has(i));
    const topics = topicIds.filter((t) => topicPrinciples(t).length || topicExercises(t).list.length);
    el.innerHTML = `
      <h2 id="ix-hurts">Where it hurts</h2><p class="intro">${placedAreas.length ? 'Places from head to foot. The number after a place counts the pain patterns felt there.' : 'Pain patterns by part of the body.'} General reference text that no clinician has reviewed. A clinician makes the diagnosis.</p>
      <div class="cols">${placedAreas.map(([a, places]) => col(a.name, places.map((l) => `${link('l', l.id)} <small class="n">${painsAt(l).length}</small>`))).join('')}</div>
      ${unplaced.length ? `<h2 id="ix-pains">Pain patterns by region</h2><p class="intro">${placedAreas.length ? 'These cards name a region and no exact place yet.' : `${n('pains')} cards. Each one lists the usual cause, the alternatives, a plan, and the signs that need a clinician.`}</p>
      <div class="cols">${D.regions.map((r) => [r, unplaced.filter((p) => p.region === r.id)]).filter((x) => x[1].length).map(([r, ps]) => col(r.name, ps.map((p) => link('p', p.id)))).join('')}</div>` : ''}
      <h2 id="ix-allpains">Every pain pattern</h2><p class="intro">${n('pains')} cards, by the region each one starts in. Each card lists the usual cause, the alternatives, a plan, and the signs that need a clinician.</p>
      <div class="cols">${D.regions.map((r) => [r, all('p').filter((p) => p.region === r.id)]).filter((x) => x[1].length).map(([r, ps]) => col(r.name, ps.map((p) => link('p', p.id)))).join('')}</div>
      <h2 id="ix-muscles">Muscles</h2><p class="intro">${n('muscles')} cards, grouped by the region each muscle sits in.</p>
      <div class="cols">${D.regions.map((r) => [r, all('m').filter((m) => m.region === r.id)]).filter((x) => x[1].length).map(([r, ms]) => col(r.name, ms.map((m) => link('m', m.id)))).join('')}</div>
      <h2 id="ix-exercises">Exercises</h2><div id="ix-ex"></div>
      <h2 id="ix-train">Training qualities and principles</h2><p class="intro">${n('principles')} principle cards. A training quality card collects the principles and the exercises for one goal.</p>
      <div class="cols">${topics.length ? col('Training qualities', topics.map((t) => link('q', t))) : ''}${groups.map((g) => col(g.name, linked('r', g.principles).map((i) => link('r', i)))).join('')}${loose.length ? col('Principles', loose.map((i) => link('r', i))) : ''}</div>
      <h2 id="ix-sports">Sports and practices</h2><p class="intro">${n('sports')} cards. Each one ranks the muscles and the pain patterns for that activity.</p>
      <div class="cols">${col('Sports and practices', Object.keys(D.sports).map((i) => link('s', i)))}</div>`;
    if (!unplaced.length || !placedAreas.length) { const h = $('ix-allpains'); if (unplaced.length && !placedAreas.length) { h.nextElementSibling.nextElementSibling.remove(); h.nextElementSibling.remove(); h.remove(); } }
  }
  $('ix-ex').innerHTML = exerciseIndex(st);
  const target = st.at === 'exercises' || st.q || st.pt ? $('ix-exercises') : st.at ? $('ix-' + st.at) : null;
  if (!arrived) return;
  if (target) target.scrollIntoView({ block: 'start' }); else window.scrollTo(0, 0);
}

// ---------- sources ----------
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const day = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? `${+m[3]} ${MONTHS[+m[2] - 1] || ''} ${m[1]}` : ''; };
const httpUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '');
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return 'web page'; } };
const isTextbook = (s) => /openstax/i.test((s.url || '') + ' ' + (s.ref || ''));
// The group a source is listed under: the kind the build gives it, with open textbooks split from other web pages.
const sourceGroup = (s) => {
  const k = s.kind || (s.pmid ? 'pubmed' : s.nbk ? 'bookshelf' : s.pmc ? 'pmc' : s.url ? 'web' : 'doi');
  return k === 'web' && isTextbook(s) ? 'textbook' : k;
};
const GROUPS = [
  ['pubmed', 'PubMed', 'PubMed record', 'PubMed records'],
  ['bookshelf', 'Bookshelf', 'NCBI Bookshelf chapter', 'NCBI Bookshelf chapters'],
  ['pmc', 'PubMed Central', 'full text on PubMed Central', 'full texts on PubMed Central'],
  ['web', 'Guidelines', 'guideline, consensus statement, or other web page', 'guidelines, consensus statements, and other web pages'],
  ['textbook', 'Textbooks', 'open textbook page', 'open textbook pages'],
  ['doi', 'DOI only', 'paper outside PubMed that carries a DOI', 'papers outside PubMed that carry a DOI'],
];
const CHECK = {
  a: 'Checked: the fetched abstract or page states the finding',
  p: 'Partly checked: the fetched abstract or page states the main claim, and one detail is not on the fetched page',
  n: 'Unchecked: the fetched record reports no results, or the text could not be fetched',
};
const a = (href, text) => `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(text)}</a>`;
// Every identifier a source carries becomes a link of its own kind. The first one is the address the build chose.
function sourceLinks(s) {
  const out = [];
  if (s.pmid) out.push(a(`https://pubmed.ncbi.nlm.nih.gov/${encodeURIComponent(s.pmid)}/`, `PubMed ${s.pmid}`));
  if (s.nbk) out.push(a(`https://www.ncbi.nlm.nih.gov/books/${encodeURIComponent(s.nbk)}/`, `NCBI Bookshelf ${s.nbk}`));
  if (s.pmc) out.push(a(`https://pmc.ncbi.nlm.nih.gov/articles/${encodeURIComponent(s.pmc)}/`, `Full text, ${s.pmc}`));
  if (httpUrl(s.url)) out.push(a(s.url, `${isTextbook(s) ? 'Textbook page' : 'Page'} at ${host(s.url)}`));
  if (s.doi) out.push(a(`https://doi.org/${String(s.doi).replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')}`, `doi ${s.doi}`));
  if (!out.length && httpUrl(s.link)) out.push(a(s.link, host(s.link)));
  return out.join(' · ');
}
const andList = (parts) => (parts.length < 2 ? parts.join('') : parts.length === 2 ? parts.join(' and ') : parts.slice(0, -1).join(', ') + ', and ' + parts[parts.length - 1]);
function renderSources(st, arrived) {
  const el = $('view-sources');
  const list = Object.values(D.sources).sort((x, y) => String(x.authors).localeCompare(String(y.authors)) || String(x.year).localeCompare(String(y.year)));
  if (!el.dataset.done) {
    el.dataset.done = 1;
    const tally = { a: 0, p: 0, n: 0 }, kinds = {};
    list.forEach((s) => { if (s.check in tally) tally[s.check]++; const g = sourceGroup(s); kinds[g] = (kinds[g] || 0) + 1; });
    const other = list.length - tally.a - tally.p - tally.n;
    const dates = list.map((s) => s.retrieved).filter((d) => day(d)).sort();
    const fetched = !dates.length ? '' : dates[0] === dates[dates.length - 1] ? ` The writers fetched every source on ${day(dates[0])}.` : ` The writers fetched the sources between ${day(dates[0])} and ${day(dates[dates.length - 1])}, and each entry carries its own date.`;
    const kindParts = GROUPS.filter((g) => kinds[g[0]]).map((g) => count(kinds[g[0]], g[2], g[3]));
    const cited = (s) => {
      const used = A(s.used).filter((u) => resolve(u[0], u[1]));
      if (!used.length) return '<p class="ck">No card cites this source.</p>';
      const body = `<div class="chips">${used.map(([k, id]) => link(k, id, 'chip')).join('')}</div>`;
      return used.length > 8 ? `<details class="cited"><summary>Cited by ${used.length} cards</summary>${body}</details>` : `<div class="cited"><span>Cited by</span>${body}</div>`;
    };
    el.innerHTML = `
      <h2>What this atlas rests on</h2>
      <ul class="limits">
        <li>The figure is the Z-Anatomy model (Gauthier Kervyn and Marcin Zielinski, CC BY-SA 4.0), which builds on BodyParts3D, © The Database Center for Life Science (CC BY 4.0). The meshes were simplified for the web, and the left side mirrors the right.</li>
        <li>The list holds ${count(list.length, 'source', 'sources')}: ${andList(kindParts)}. Each PubMed and Bookshelf identifier was matched to its record by title, first author, and year.${fetched}</li>
        <li>Claude wrote the one-line finding under each source in its own words and compared it with the fetched abstract or page. For a PubMed record the fetched page is the abstract. Each entry carries the result: ${count(tally.a, 'finding is', 'findings are')} stated on the fetched page, ${count(tally.p, 'has', 'have')} one detail that is not on the fetched page, and ${count(tally.n, 'is', 'are')} unchecked because the record reports no results (a guideline or a commentary without an abstract) or the text could not be fetched.${other ? ` ${count(other, 'entry carries', 'entries carry')} no check label.` : ''}</li>
        <li>No clinician has reviewed any card. A statement followed by a source link rests on that source. A statement without one is textbook-level content that was not checked against a fetched page. The pain cards are for planning training, and a clinician makes a diagnosis.</li>
        <li>A statement marked "convention" is a common practice with no study behind that specific number or wording. A statement marked "unverified" could not be confirmed on a fetched page.</li>
      </ul>
      <h2>Sources</h2><p class="intro">${count(list.length, 'source', 'sources')}, alphabetical by first author. The chips under each source are the cards that cite it.</p>
      <div class="chips filter" id="src-filter"><a class="chip" data-k="" href="#v=sources">All (${list.length})</a>${GROUPS.filter((g) => kinds[g[0]]).map((g) => `<a class="chip" data-k="${g[0]}" href="#v=sources&k=${g[0]}">${g[1]} (${kinds[g[0]]})</a>`).join('')}</div>
      <ul class="srclist">${list.map((s) => `<li id="src-${esc(s.id)}" data-k="${sourceGroup(s)}">
        <div class="t">${esc(s.authors)}${s.year ? ` (${esc(s.year)})` : ''}. ${esc(s.title)}.</div>
        <div class="r">${[esc(s.ref), sourceLinks(s), day(s.retrieved) ? `fetched ${day(s.retrieved)}` : ''].filter(Boolean).join(' · ')}</div>
        ${s.finding ? `<p class="f">${esc(s.finding)}</p>` : ''}${CHECK[s.check] ? `<p class="ck ck-${s.check}">${CHECK[s.check]}</p>` : ''}${cited(s)}</li>`).join('')}</ul>`;
  }
  const sel = st.s && D.sources[st.s] ? st.s : '';
  const kind = sel ? '' : GROUPS.some((g) => g[0] === st.k) ? st.k : '';
  el.querySelectorAll('#src-filter a').forEach((x) => x.classList.toggle('on', x.dataset.k === kind));
  el.querySelectorAll('.srclist > li').forEach((li) => { li.hidden = !!kind && li.dataset.k !== kind; li.classList.remove('on'); });
  const li = sel && $('src-' + sel);
  if (li) { li.classList.add('on'); li.scrollIntoView({ block: 'center' }); } else if (arrived) window.scrollTo(0, 0);
}

route();
