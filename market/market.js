/* Loads the data, then draws the page: a plain answer first, then the comparison board and the detail panel.
   The opening says where you stand; the board says compared with what; the panel says what has changed and what to do. */
(() => {
'use strict';
const byId = id => document.getElementById(id);
const bootBox = byId('boot');

function fail(error) {
  console.error(error);
  for (const id of ['open', 'app', 'foot', 'search']) byId(id).hidden = true;
  const say = (tag, text) => { const e = document.createElement(tag); e.textContent = text; return e; };
  const again = say('button', 'Try again');
  again.type = 'button'; again.className = 'retry'; again.addEventListener('click', () => location.reload());
  bootBox.replaceChildren(say('h1', 'US job market'), say('p', 'The figures didn\u2019t load. Check your connection and try again.'), again);
  bootBox.setAttribute('role', 'alert');
  bootBox.hidden = false;
}

const load = url => fetch(url).then(r => { if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.json(); });
Promise.all([load('data/app.json'), load('roles.json')])
  .then(([MK, roles]) => start(MK, roles))
  .catch(fail);

function start(MK, roles) {
const C = window.createCore(MK, { roles });
const SECTIONS = window.createSections(C);
const { h, s, pct, date, fullDate, ordinal, plural, has, FIELD, SLUGS, ROLES } = C;
const CL = window.claims;
const st = C.store();

/* one choice of time span drives the headline count, the ranks, the board and the chart */
const LENSES = {
  q: { label: '3 months', over: 'over the past 3 months', bench: '3 months ago', then: 'three months ago', range: '3M' },
  yoy: { label: '1 year', over: 'over the past year', bench: 'A year ago', then: 'a year ago', range: '1Y' },
  y3: { label: '3 years', over: 'over 3 years', bench: '3 years ago', then: 'three years ago', range: '3Y' },
  level: { label: 'Since 2020', over: 'against February 2020', bench: 'February 2020', then: 'in February 2020', range: 'All' },
};
const KEYS = Object.keys(LENSES);
const RANGES = { '3M': 13, '6M': 26, '1Y': 52, '2Y': 104, '3Y': 156, '5Y': 260, All: MK.dates.length - C.WIN };
const state = () => st.get().state || '';
const daysBetween = (from, to) => Math.round((new Date(to.slice(0, 10) + 'T12:00:00') - new Date(from.slice(0, 10) + 'T12:00:00')) / 864e5);
/* set when Back returns to the start view of a first visit: the field chosen since stays saved for next time */
let startView = false;
const mine = () => startView ? '' : st.get().field || '';
const extras = () => st.get().compare || [];
/* The role searched for, if any. It sits on top of your field: the field draws the market figures, the role
   decides the jobs, their pay, the links and the words. */
const myRole = () => { const f = mine(), r = f ? ROLES.by[st.get().role] : null; return r && r.field === f ? r : null; };
/* the role whose ads a field's panel lists: yours, or a related one you tapped */
const listed = slug => { const r = myRole(); return r && slug === mine() ? ROLES.by[ui.view] || r : null; };
const listKey = slug => (listed(slug) ? `role:${listed(slug).id}` : slug);
const myKey = () => (myRole() ? `role:${myRole().id}` : mine());
const broad = slug => `Market trend shown for broader category: ${FIELD[slug].name}`;

/* a shared link (#f=data&s=nj) becomes "your field" only if you don't have one yet */
const linked = key => new URLSearchParams(key.includes('=') ? key : '');
const fromLink = linked(location.hash.slice(1));
let linkField = SLUGS.includes(fromLink.get('f')) ? fromLink.get('f') : '';
if (linkField) {
  if (has(MK.states, fromLink.get('s')) && !state()) st.set({ state: fromLink.get('s') });
  if (!mine()) st.set({ field: linkField });
}
/* what this person saw on an earlier day, if they have been here before */
const prior = C.visit(st);

/* the job list as it opens: your state if you chose one, any level, the last 30 days, nothing typed */
const UNFILTERED = { place: 'all', level: 'any', days: 30, more: 0, find: '', title: '', view: '' };
const home = () => (state() ? 'state' : 'all');
const ui = { sel: mine() || 'all', lens: 'yoy', kind: 'new', range: '1Y', mode: 'change', from: null, to: null, showAll: true, figures: false, ...UNFILTERED, place: home() };
const about = () => h('a', { href: '#method', 'data-f': 'about', text: 'About the data' });
const THEME = { brand: 'Raza Ali \u00B7 US job market', bg: '#ffffff', fg: '#101225', muted: '#666a84', accent: '#4f46e5', head: 'Archivo, system-ui', body: 'Archivo, system-ui', headWeight: 700 };
const val = (slug, key) => { const m = C.metrics(slug, ui.kind); return key === 'level' ? m.level - 100 : m[key]; };
const rankOf = (slug, key) => C.rank(slug, ui.kind, key);
const sheetMode = () => matchMedia('(max-width:1060px)').matches;
const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
const glide = () => calm() ? 'auto' : 'smooth';
const side = byId('side'), scrim = byId('scrim'), view = byId('view'), openBox = byId('open');
const clearHash = () => history.replaceState(history.state, '', location.pathname + location.search);
/* redraws part of the page and leaves keyboard focus on the same control, or failing that on a neighbour */
function keepFocus(box, draw) {
  const a = document.activeElement, key = a && box.contains(a) ? a.dataset.f : undefined;
  draw();
  if (key === undefined || box.contains(document.activeElement)) return;
  const all = [...box.querySelectorAll('[data-f]')];
  const next = all.find(x => x.dataset.f === key) || (key.startsWith('roles-') && all.find(x => x.dataset.f === 'roles-title')) || all[all.length - 1];
  next && next.focus({ preventScroll: true });
}
/* somewhere to land after choosing or jumping: a heading takes focus without joining the tab order */
const land = el => { if (!el) return; el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }); };

/* draws a part that lists open roles, and draws it again once that field's list has arrived */
function withRoles(slugs, el, draw) {
  draw();
  const missing = slugs.filter(x => C.rolesState(x) === 'loading');
  if (missing.length) Promise.all(missing.map(C.loadRoles)).then(() => el.isConnected && draw());
}

/* ---------- choosing ---------- */
function choose(slug, stateCode, typed = '', role = '') {
  const remote = slug === mine() && ui.place === 'remote' && (st.get().role || '') === role;   /* only the state changed: stay on remote roles */
  st.set({ field: slug, role, title: typed.slice(0, 80), ...(stateCode === undefined ? {} : { state: stateCode }), compare: extras().filter(x => x !== slug) });
  st.set({ last: { ...st.get().last, field: slug } });
  startView = false;
  showField(remote ? 'remote' : undefined);
  track();
}
/* draws the page again, from the top, for the field you are now on */
function showField(place) {
  ui.sel = mine() || 'all'; Object.assign(ui, UNFILTERED, { place: place || home() });
  render(); window.scrollTo({ top: 0, behavior: 'instant' }); side.scrollTop = 0;
  land(openBox.querySelector('h1'));
}
const chooseRole = (id, typed, stateCode) => choose(ROLES.by[id].field, stateCode, typed, id);
const example = () => st.get().title || (myRole() ? myRole().name : '');
const pick = () => C.picker({ state: state(), title: 'What kind of work do you do?', example: example(), onPick: choose, onRole: chooseRole });
function select(slug, open = true) {
  ui.sel = slug; Object.assign(ui, UNFILTERED, { place: home() });
  markRows(); drawFour(); drawSide(); side.scrollTop = 0;
  if (open && sheetMode()) openSheet();
  else if (open) C.announce(`${FIELD[slug].name} is shown in the detail panel`);
  track();
}
function setLens(k) {
  ui.lens = k; ui.range = LENSES[k].range; ui.mode = k === 'level' ? 'level' : 'change';
  headline && headline.draw(); drawBoard(true); drawFour(); drawSide();
}
let opener = null;
/* while the panel covers a small screen, nothing behind it can be tabbed to or read out */
function behind(off) {
  for (const el of [document.querySelector('.top'), openBox, view, byId('foot'), byId('stale'), document.querySelector('.skip')]) el.inert = off;
  if (off) { side.setAttribute('role', 'dialog'); side.setAttribute('aria-modal', 'true'); } else { side.removeAttribute('role'); side.removeAttribute('aria-modal'); }
}
function openSheet() {
  if (!side.classList.contains('open')) opener = document.activeElement;
  side.classList.add('open'); scrim.hidden = false; document.body.classList.add('locked'); behind(true);
  setTimeout(() => { const c = side.querySelector('.close'); c && c.focus({ preventScroll: true }); }, 40);
}
function closeSheet() {
  if (!side.classList.contains('open')) return;
  side.classList.remove('open'); scrim.hidden = true; document.body.classList.remove('locked'); behind(false);
  opener && opener.isConnected && opener.focus && opener.focus({ preventScroll: true });
}
scrim.addEventListener('click', closeSheet);
addEventListener('keydown', e => { if (e.key === 'Escape' && !document.querySelector('.ov')) closeSheet(); });
matchMedia('(max-width:1060px)').addEventListener('change', e => { if (!e.matches) closeSheet(); });

/* ---------- the Back button ---------- */
/* History records how far you are from the view you arrived on: one step for a different field, one for the panel
   (the sheet on a small screen, another field's detail on a wide one) and one for each popup over it. Back undoes
   the top step, so it returns to the start before it leaves the page; closing something by hand drops its step. */
const arrived = mine(), arrivedRole = st.get().role || '', arrivedTitle = st.get().title || '', arrivedKey = myKey();
const ownView = () => mine() || 'all';
const panelMoved = () => side.classList.contains('open') || (!sheetMode() && ui.sel !== ownView());
const depth = () => (myKey() === arrivedKey ? 0 : 1) + (panelMoved() ? 1 : 0) + document.querySelectorAll('.ov').length;
const stepped = () => (history.state && history.state.depth) || 0;
let rewinding = false, undoing = false;
function track() {
  if (rewinding || undoing) return;
  const want = depth(), have = stepped();
  for (let d = have + 1; d <= want; d++) history.pushState({ depth: d }, '', location.pathname + location.search);
  if (want < have) { rewinding = true; history.go(want - have); }
}
/* takes things off the top, one at a time, until the screen is no further out than `to` */
function goBack(to) {
  undoing = true;
  for (let i = 0; i < 4 && depth() > to; i++) {
    const popup = [...document.querySelectorAll('.ov-x')].pop();
    if (popup) popup.click();
    else if (side.classList.contains('open')) closeSheet();
    else if (panelMoved()) select(ownView(), false);
    else {
      if (arrived) st.set({ field: arrived, role: arrivedRole, title: arrivedTitle, last: { ...st.get().last, field: arrived } });
      else startView = true;
      showField();
    }
  }
  undoing = false;
}
addEventListener('popstate', () => {
  if (rewinding) rewinding = false;
  else if (location.hash) return;   /* a typed or pasted #link, which follow() handles */
  else if (depth() > stepped()) goBack(stepped());
  track();   /* also sends Forward straight back: there is nothing to redo */
});

/* ---------- supporting sections ---------- */
let closeSection = null;
function openSection(id) {
  const d = SECTIONS.find(x => x.id === id);
  if (!d) return;
  closeSection && closeSection();
  closeSection = C.overlay('ov-deep', d.title, (box, close) => {
    box.append(h('div', { class: 'pk-head' }, h('h2', { text: d.title }), h('button', { type: 'button', class: 'ov-x', 'aria-label': 'Close', text: '\u00D7', onclick: close })),
      h('div', { class: 'd-body' }, d.render({ state: state() })));
  }, () => { closeSection = null; });
}
/* links from the earlier page, such as /market/#cuts, still land in the right place */
const LINKS = { wider: 'wider', employers: 'employers', hiring: 'employers', timing: 'timing', applications: 'applications', competition: 'applications', odds: 'applications',
  places: 'places', where: 'places', layoffs: 'layoffs', cuts: 'layoffs', unemployment: 'unemployment', true: 'unemployment', ai: 'ai', method: 'method' };
function follow() {
  const key = location.hash.slice(1);
  if (key) clearHash();   /* no history entry keeps a fragment, or Back would act on it again */
  if (has(LINKS, key)) return openSection(LINKS[key]);
  closeSection && closeSection();
  if (key === 'map' || key === 'compare') byId('compare').scrollIntoView();
  else if (key === 'field') window.scrollTo({ top: 0, behavior: 'instant' });
  else if (SLUGS.includes(linked(key).get('f'))) {
    const slug = linked(key).get('f');
    if (!mine()) choose(slug);
    else { select(slug); if (!sheetMode()) byId('app').scrollIntoView(); }
  }
}

/* from the top of the page to the detail behind it; `want` filters the job list on the way */
function jump(where, want) {
  if (where === 'stand') { const card = byId('rank'); card.scrollIntoView({ behavior: glide() }); return land(card.querySelector('h2')); }
  select(mine(), false);
  if (want) { Object.assign(ui, want); drawSide(); }
  const go = () => scrollPanel(where);
  if (sheetMode()) { openSheet(); setTimeout(go, 340); }
  else { byId('app').scrollIntoView({ behavior: glide() }); go(); }
}
function scrollPanel(where) {
  const t = side.querySelector({ next: '#todo', jobs: '#roles', recent: '#recent' }[where]);
  /* the section right under the panel's name keeps the name and the close button in view */
  const first = !t || (t.previousElementSibling && t.previousElementSibling.classList.contains('sec-head'));
  side.scrollTo({ top: first ? 0 : t.offsetTop - 8, behavior: glide() });
  land((t && t.querySelector('h3, h2')) || side.querySelector('h2'));
}
/* a checklist step opens the list already filtered */
function showJobs(want) {
  const role = want.view ? ROLES.by[want.view] : null;
  C.loadRoles(role ? `role:${role.id}` : ui.sel).then(() => {
    Object.assign(ui, UNFILTERED, { place: home() }, want);
    /* a title the state has no ad for is shown across the US, not as an empty list */
    if (ui.title && ui.place === 'state' && !C.openings(ui.sel, { place: 'state', state: state() }).some(r => C.titled(r, ui.title))) ui.place = 'all';
    drawSide();
    scrollPanel('jobs');
  });
}

/* ---------- the opening ---------- */
let headline = null;
function unit(slug) {
  const say = h('p', { class: 'say', 'aria-live': 'polite' }), mkt = h('p', { class: 'mkt' });
  /* the time span is chosen with the buttons above the list of fields; this sentence follows them */
  function draw() {
    const count = x => { const m = C.metrics(x, 'new'); return Math.round(ui.lens === 'level' ? m.level : 100 + m[ui.lens]); };
    say.replaceChildren(`For every 100 new ${CL.NOUN[slug] ? CL.NOUN[slug] + ' ' : ''}job ads ${LENSES[ui.lens].then}, the latest 8 weeks had `, h('em', { text: count(slug) }), '.');
    mkt.textContent = slug === 'all' ? 'Indeed adjusts for the usual seasonal pattern. Holidays can still move a reading.' : `Across all US jobs the same count is ${count('all')}.`;
  }
  const el = h('div', { class: 'unit' }, say, mkt);
  draw();
  return { el, draw };
}
function sinceStrip() {
  const f = mine();
  if (!f || !prior || prior.field !== f) return null;
  const el = h('section', { class: 'since', 'aria-label': 'Since your last visit' });
  const key = myKey();
  withRoles([key], el, () => {
    const x = C.since(f, prior, state(), key);
    el.replaceChildren(
      h('h2', { text: `Welcome back. Since ${date(x.last)}:` }),
      x.ready ? h('span', {}, h('b', { text: plural(x.roles, 'new listing') }), x.roles ? ` from ${plural(x.employers, 'tracked employer')}` : ' from tracked employers', x.capped ? ' in the last 60 days' : '')
        : h('span', { text: C.rolesState(key) === 'failed' ? 'New listings didn\u2019t load' : 'Checking for new listings\u2026' }));
  });
  return el;
}
function answer(label, big, note, where) {
  return h('li', {}, h('button', { type: 'button', onclick: () => jump(where) }, h('span', { class: 'k', text: label }), h('span', {}, h('b', { text: big }), h('small', { text: note })), h('i', { 'aria-hidden': 'true', text: '\u203A' })));
}
function answersList() {
  const f = mine(), el = h('ul', { class: 'answers', id: 'answers' }), r = myRole();
  withRoles([myKey()], el, () => {
    const first = C.actions(f, { state: state(), stage: st.get().stage || 'looking', role: r ? r.id : '' })[0];
    el.replaceChildren(answer('What to do first', first.title, 'See the short list', 'next'));
  });
  return el;
}
/* the way into the job list from the first screen; it opens on the chosen state when that has any */
function jobsButton() {
  const f = myKey(), el = h('div', { class: 'jobs-go' });
  withRoles([f], el, () => {
    const sc = state(), ready = C.rolesState(f) === 'ready';
    const here = ready && sc ? C.openings(f, { place: 'state', state: sc }).length : 0, total = ready ? C.openings(f).length : 0;
    const apart = ready && sc && !here ? C.openings(f, { place: 'wide', state: sc }).length : 0;
    el.replaceChildren(...[
      h('button', { type: 'button', class: 'wide', text: here ? `See ${C.plural(here, 'job')} in ${C.stateName(sc)}` : total ? `See ${C.plural(total, 'job')}` : 'See open jobs', onclick: () => jump('jobs', { view: '', ...(here ? { place: 'state' } : total ? { place: 'all' } : {}) }) }),   /* the list the button counted */
      !sc ? h('button', { type: 'button', class: 'more', text: 'Add your state to see jobs near you', onclick: pick })
        : ready && !here ? h('p', { class: 'small', text: apart ? `None names ${C.stateName(sc)} among fewer than 5 states this month.` : `None in ${C.stateName(sc)} from tracked employers this month.` }) : null,
      apart ? h('button', { type: 'button', class: 'more', text: `See ${C.plural(apart, 'job')} listing it among 5 or more states`, onclick: () => jump('jobs', { view: '', place: 'wide' }) }) : null].filter(Boolean));
  });
  return el;
}
/* everything behind the one figure on the first screen, one tap away */
function moreFigures(f, v) {
  const m = C.metrics(f), all = C.metrics('all');
  const place = C.rank(f, 'new', 'yoy'), without = C.rank(f, 'new', 'yoy', true), names = CL.holidays(MK.dates, 'new');
  const holiday = `${names.join(' and ')} week${names.length > 1 ? 's' : ''}`;
  const x = prior && prior.field === f ? C.since(f, prior, state()) : null, b = x && x.before;
  return h('details', { class: 'figs', open: ui.figures, ontoggle: e => { ui.figures = e.currentTarget.open; } },
    h('summary', { text: 'More figures' }),
    h('p', { class: 'you' }, v.longer, h('small', { text: [v.holiday, v.other, 'These are job ads, not your own chances.'].filter(Boolean).join(' ') })),
    h('ul', { class: 'answers' },
      answer('Where you stand', `${ordinal(place)} of 20 office fields`, `for the change in new job ads over the past year${without === place ? '' : `; ${ordinal(without)} without the ${holiday}`}`, 'stand'),
      answer('Past 3 months', `${pct(m.q)} new ads`, `all jobs ${pct(all.q)}${Math.round(m.without.q) === Math.round(m.q) ? '' : `; your field without the ${holiday}: ${pct(m.without.q)}`}`, 'recent')),
    b ? h('p', { class: 'small', text: `Since your visit on ${date(x.last)}: 3-month change ${pct(b.q)} \u2192 ${pct(x.now.q)}; rank for the year ${b.rankYoy === x.now.rankYoy ? `still ${ordinal(x.now.rankYoy)}` : `${ordinal(b.rankYoy)} \u2192 ${ordinal(x.now.rankYoy)}`}.` }) : null,
    headline.el,
    h('p', { class: 'small' }, about()));
}
function drawOpening() {
  const f = mine(), through = date(MK.meta.through, { month: 'short', day: 'numeric' });
  headline = unit(f || 'all');
  /* Indeed usually runs a week or so behind; say so when the gap is much wider than that */
  const late = daysBetween(MK.meta.through, MK.meta.built) > 10 ? date(MK.meta.built, { month: 'short', day: 'numeric' }) : '';
  let text, beside = headline.el;
  if (!f) {
    text = h('div', {},
      h('p', { class: 'kicker', text: `US office job market, 8 weeks to ${through}${late ? ` (Indeed\u2019s latest, checked ${late})` : ''}` }),
      h('h1', { text: 'Is your job market getting better or worse?' }),
      h('p', { class: 'sub', text: 'Find your kind of work and see where it stands, what has changed and what to do this week. No sign-up.' }),
      h('button', { type: 'button', class: 'ask', onclick: pick }, h('span', { text: 'Your job title\u2026' }), h('b', { text: 'See where I stand' })));
  } else {
    const v = C.verdict(f), r = myRole(), dated = `Indeed\u2019s figures, 8 weeks to ${through}${late ? ` (its latest, checked ${late})` : ''}`;
    text = h('div', {},
      h('p', { class: 'kicker', text: r ? `${r.name}, US` : `${FIELD[f].name}, US. ${dated}` }),
      h('h1', { text: v.headline + '.' }),
      r ? h('p', { class: 'broad', text: `${broad(f)}. ${dated}.` }) : null,
      h('p', { class: 'sub', text: v.versus }),
      jobsButton());
    beside = h('div', {}, answersList(), moreFigures(f, v));
  }
  openBox.replaceChildren(...[sinceStrip(), h('div', { class: f ? 'open-in' : 'open-in first' }, text, beside)].filter(Boolean));
}

/* ---------- one field, four answers ---------- */
let fourBox = null;
function drawFour() {
  if (!fourBox || !mine()) return;
  const ranks = KEYS.map(k => rankOf(mine(), k)), lo = Math.min(...ranks), hi = Math.max(...ranks);
  const [title, sub, row] = fourBox.parts, ads = ui.kind === 'new' ? 'new job ads' : 'all job ads';
  title.textContent = myRole() ? `${FIELD[mine()].short}: rank by time span` : 'Your rank by time span';
  sub.textContent = `${lo === hi ? `${ordinal(lo)} of 20 office fields for change in ${ads}, on every time span.` : `From ${ordinal(lo)} to ${ordinal(hi)} of 20 office fields for change in ${ads}, depending on how far back you look.`} 1st is strongest.`;
  row.replaceChildren(...KEYS.map((k, i) => h('li', {}, h('b', { text: ordinal(ranks[i]) }), LENSES[k].label)));
}
function fourSection() {
  const parts = [h('h2', {}), h('p', {}), h('ul', { class: 'heads' })];
  const el = h('section', { class: 'four', id: 'rank' }, parts);
  el.parts = parts; fourBox = el;
  return el;
}

/* ---------- the board ---------- */
let rows = new Map(), list = null, boardNote = null, lensSeg = null;
function makeRow(slug) {
  const parts = { rk: h('span', { class: 'rk' }), nm: h('span', { class: 'nm' }), zero: h('span', { class: 'zero' }), fill: h('span', { class: 'fill' }), val: h('span', { class: 'val' }), mv: h('span', { class: 'mv' }) };
  const btn = h('button', { type: 'button', class: 'row' + (slug === 'all' ? ' allrow' : ''), onclick: () => select(slug) },
    parts.rk, parts.nm, h('span', { class: 'bar', 'aria-hidden': 'true' }, parts.zero, parts.fill), parts.val, parts.mv);
  return { li: h('li', {}, btn), btn, ...parts };
}
function drawBoard(animate) {
  const key = ui.lens, keys = [...SLUGS, 'all'];
  const v = Object.fromEntries(keys.map(x => [x, val(x, key)]));
  const sorted = [...keys].sort((a, b) => v[b] - v[a]);
  const lo = Math.min(0, ...Object.values(v)) * 1.03 - 1, hi = Math.max(0, ...Object.values(v)) * 1.03 + 1, at = q => (q - lo) / (hi - lo) * 100;
  /* places moved since the last visit, when there has been new data since */
  const moved = !!prior && prior.through < MK.meta.through;
  const before = new Map([...rows].map(([k, r]) => [k, r.li.getBoundingClientRect().top]));
  let n = 0;
  sorted.forEach(x => {
    const r = rows.get(x), q = v[x], d = C.dir(q);
    r.rk.textContent = x === 'all' ? '' : ++n;
    r.nm.replaceChildren(...[x === 'all' ? 'All US jobs' : FIELD[x].name, x === mine() ? h('em', { text: 'You' }) : null].filter(Boolean));
    r.zero.style.left = at(0) + '%';
    r.fill.className = `fill ${d} ${q >= 0 ? 'pos' : 'neg'}`;
    r.fill.style.left = at(Math.min(0, q)) + '%';
    r.fill.style.width = Math.abs(at(q) - at(0)) + '%';
    r.val.className = 'val ' + d; r.val.textContent = pct(q);
    const was = moved && x !== 'all' && prior.v[ui.kind][x] ? C.rankThen(prior.v[ui.kind], x, KEYS.indexOf(key)) : 0;
    const move = was ? was - rankOf(x, key) : 0;
    r.mv.textContent = move > 0 ? `\u25B2${move}` : move < 0 ? `\u25BC${-move}` : '';
    r.btn.setAttribute('aria-label', `${x === 'all' ? 'All US jobs' : `${n}. ${FIELD[x].name}`}${x === mine() ? ', your field' : ''}: ${pct(q)} ${LENSES[key].over}${move ? `, ${move > 0 ? 'up' : 'down'} ${Math.abs(move)} places since your last visit` : ''}. Open detail.`);
  });
  list.style.setProperty('--mv', moved ? '28px' : '0px');
  list.append(...sorted.map(x => rows.get(x).li));
  /* slide each row from where it was to where it is now */
  if (animate && !calm()) rows.forEach((r, k) => { const d = before.get(k) - r.li.getBoundingClientRect().top; if (d) r.li.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.3,.7,.2,1)' }); });
  const kind = ui.kind === 'new' ? 'new job ads' : 'all job ads';
  const holidays = CL.holidays(MK.dates, ui.kind);
  boardNote.textContent = (key === 'level' ? `Where ${kind} sit against February 2020.` : `Change in ${kind} ${LENSES[key].over}.`)
    + (holidays.length ? ` Includes the week after ${holidays.join(' and ')}, when new ads usually dip.` : '');
  [...lensSeg.children].forEach((b, i) => b.setAttribute('aria-pressed', String(KEYS[i] === key)));
  markRows();
}
function markRows() { rows.forEach((r, x) => { r.btn.classList.toggle('mine', x === mine()); r.btn.classList.toggle('picked', x === ui.sel && (x !== 'all' || !!mine())); r.btn.setAttribute('aria-current', x === ui.sel ? 'true' : 'false'); }); }
function boardSection() {
  rows = new Map([...SLUGS, 'all'].map(x => [x, makeRow(x)]));
  list = h('ul', { class: 'rows' });
  boardNote = h('p', {});
  lensSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Time span' }, KEYS.map(k => h('button', { type: 'button', text: LENSES[k].label, onclick: () => setLens(k) })));
  const kind = h('div', { class: 'seg', role: 'group', 'aria-label': 'Which ads' }, [['new', 'New ads'], ['total', 'All ads']].map(([k, label]) => h('button', { type: 'button', text: label, 'aria-pressed': String(ui.kind === k), onclick: e => { ui.kind = k; [...kind.children].forEach(c => c.setAttribute('aria-pressed', String(c === e.target))); drawBoard(true); drawFour(); drawSide(); } })));
  return h('section', { class: 'board', id: 'compare' },
    h('div', { class: 'board-head' }, h('div', {}, h('h2', { text: myRole() ? 'How the broader category compares' : mine() ? 'How your field compares' : 'Or find your field here' }), boardNote)),
    h('div', { class: 'lensbar' }, lensSeg, kind), list,
    h('p', { class: 'foot' }, `US, seasonally adjusted, 8-week average to ${date(MK.meta.through, { month: 'long', day: 'numeric', year: 'numeric' })}. Source: Indeed Hiring Lab (CC BY 4.0). `, about()));
}
function deepSection() {
  return h('section', { class: 'deep' }, h('h2', { text: 'Go deeper' }), h('div', {}, SECTIONS.map(d => h('button', { type: 'button', text: d.short, onclick: () => openSection(d.id) }))));
}

/* ---------- detail panel ---------- */
let chart = null;
function series() {
  const sel = ui.sel, f = mine(), mineColor = 'var(--accent)';
  const out = [{ slug: sel, label: FIELD[sel].short, short: '', color: !f || sel === f ? mineColor : 'var(--c-sel)', width: 2.75, primary: true }];
  if (f && sel !== f) out.push({ slug: f, label: `${FIELD[f].short} (yours)`, short: 'yours', color: mineColor, width: 2 });
  extras().filter(x => !out.some(o => o.slug === x) && x !== 'all').slice(0, 2).forEach((x, i) => out.push({ slug: x, label: FIELD[x].short, short: '', color: i ? 'var(--c3)' : 'var(--c2)', width: 1.75 }));
  if (ui.showAll && sel !== 'all') out.push({ slug: 'all', label: 'All jobs', short: 'all', color: 'var(--c-all)', width: 1.5 });
  return out;
}
const SPOKEN = { '3M': '3M, 3 months', '6M': '6M, 6 months', '1Y': '1Y, 1 year', '2Y': '2Y, 2 years', '3Y': '3Y, 3 years', '5Y': '5Y, 5 years', All: 'All, since 2020' };
const windowOf = () => ui.range === 'Custom' && ui.from != null ? { from: ui.from, to: ui.to } : { weeks: RANGES[ui.range] || 52, from: null, to: null };
const chartTitle = () => `${ui.kind === 'new' ? 'New' : 'All'} job ads, ${ui.mode === 'level' ? 'where 100 is February 2020' : 'change over time'}`;
function chartSection() {
  const el = h('div'), tableBox = h('div'), chips = h('div', { class: 'chips' }), ranges = h('div', { class: 'ranges', role: 'group', 'aria-label': 'Period' }), title = h('h3', { text: chartTitle() });
  const redraw = () => { title.textContent = chartTitle(); chart.update({ series: series(), kind: ui.kind, mode: ui.mode, ...windowOf() }); legend(); tableBox.replaceChildren(chart.table()); };
  function legend() {
    keepFocus(chips, () => chips.replaceChildren(...series().filter(x => x.slug !== 'all').map(x => extras().includes(x.slug) && x.slug !== ui.sel && x.slug !== mine()
      ? h('button', { type: 'button', class: 'chip', 'data-f': `x-${x.slug}`, 'aria-label': `Remove ${x.label}`, onclick: () => { st.set({ compare: extras().filter(y => y !== x.slug) }); redraw(); } }, h('i', { style: `background:${x.color}` }), x.label, ' \u00D7')
      : h('span', { class: 'chip' }, h('i', { style: `background:${x.color}` }), x.label)),
    ...[ui.sel !== 'all' ? h('button', { type: 'button', class: 'chip', 'data-f': 'all-jobs', 'aria-pressed': String(ui.showAll), onclick: () => { ui.showAll = !ui.showAll; redraw(); } }, h('i', { style: 'background:var(--c-all)' }), 'All jobs') : null,
      extras().length < 2 ? h('button', { type: 'button', class: 'chip add', 'data-f': 'add', text: '+ Compare', onclick: () => C.picker({ askState: false, title: 'Compare with which field?', onPick: slug => { if (slug !== ui.sel && slug !== mine() && !extras().includes(slug)) { st.set({ compare: [...extras(), slug] }); redraw(); } } }) }) : null].filter(Boolean)));
  }
  const from = h('input', { type: 'month', min: '2020-03', max: MK.meta.through.slice(0, 7), value: ui.fromMonth || '2023-01', 'aria-label': 'From month' });
  const to = h('input', { type: 'month', min: '2020-03', max: MK.meta.through.slice(0, 7), value: ui.toMonth || MK.meta.through.slice(0, 7), 'aria-label': 'To month' });
  const custom = h('div', { class: 'custom', hidden: ui.range !== 'Custom' }, 'From', from, 'to', to);
  const apply = () => { if (!from.value || !to.value) return; const a = C.indexOfMonth(from.value, false), b = C.indexOfMonth(to.value, true); if (b - a >= 4) { ui.from = a; ui.to = b; ui.fromMonth = from.value; ui.toMonth = to.value; redraw(); } };
  from.onchange = to.onchange = apply;
  ranges.append(...['3M', '6M', '1Y', '2Y', '3Y', '5Y', 'All', 'Custom'].map(k => h('button', { type: 'button', text: k, 'data-f': `range-${k}`, 'aria-label': SPOKEN[k], 'aria-pressed': String(ui.range === k), onclick: e => { ui.range = k; ui.mode = 'change'; [...ranges.children].forEach(c => c.setAttribute('aria-pressed', String(c === e.target))); custom.hidden = k !== 'Custom'; k === 'Custom' ? apply() : redraw(); } })));
  /* the trend stays on your search's category, also while a related role from another one is listed */
  const other = listed(ui.sel);
  const note = !other ? null : other.field === ui.sel ? broad(ui.sel) : `This market trend is for your search\u2019s broader category, ${FIELD[ui.sel].name}. ${other.name} falls under ${FIELD[other.field].name}.`;
  const sec = h('section', { class: 'sec' }, note ? h('p', { class: 'broad', text: note }) : null, title, ranges, custom, el, chips,
    h('details', { class: 'tbl' }, h('summary', { text: 'See the numbers' }), tableBox),
    h('p', { class: 'small' }, 'Line: 8-week average.', h('span', { class: 'dots-key', text: ' Dots: single weeks.' })));
  chart = C.chart(el, { series: series(), kind: ui.kind, mode: ui.mode, height: 230, endLabels: true, ...windowOf() });
  legend(); tableBox.replaceChildren(chart.table());
  return sec;
}
function headToHead(a, b) {
  const box = h('div');
  withRoles([a, b], box, () => {
    /* null = still loading, NaN = the list didn't load */
    const listed = x => ({ ready: () => C.openings(x).length, failed: () => NaN, loading: () => null })[C.rolesState(x)]();
    const cell = (v, other, fmt) => h('td', { class: v > other && other != null ? 'best' : '', text: v == null ? '\u2026' : Number.isNaN(v) ? '\u2013' : fmt(v) });
    const data = [...KEYS.map(k => [LENSES[k].label, val(a, k), val(b, k), pct]), ['Roles, 30 days*', listed(a), listed(b), C.num]];
    box.replaceChildren(h('table', { class: 'h2h' },
      h('thead', {}, h('tr', {}, h('th', {}), h('th', {}, h('i', { style: 'background:var(--c-sel)' }), FIELD[a].short), h('th', {}, h('i', { style: 'background:var(--accent)' }), myRole() ? 'Your category' : 'Yours'))),
      h('tbody', {}, data.map(([label, x, y, fmt]) => h('tr', {}, h('td', { text: label }), cell(x, y, fmt), cell(y, x, fmt))))),
      h('p', { class: 'small', text: `*From ${C.full() ? `${C.num(C.full().employers)} employers across all 20 fields` : `${MK.openings.answered} mostly tech employers`}. This compares demand only. We have no data on whether your skills carry across.` }));
  });
  return box;
}
/* the pay the listed ads give; where too few give a range, what the same search gives across the US */
function payNote(found, us) {
  const p = C.postedPay(found);
  const band = x => `${C.payRange([x.p25, x.p75])} a year for the middle half, typically ${C.payRange([x.median, x.median])} (${C.num(x.n)} of ${C.num(x.of)} jobs list a fixed salary or full range).${x.converted ? ' Hourly and other rates count as a full-time year.' : ''}`;
  if (p.p25) return `Posted pay here: ${band(p)}`;
  const here = !p.of ? '' : p.n ? `Only ${C.num(p.n)} of these ${C.num(p.of)} jobs ${p.n === 1 ? 'lists' : 'list'} a fixed salary or full range, too few for a typical figure.`
    : p.of === 1 ? 'This job lists no fixed salary or full range in our data.' : `None of these ${C.num(p.of)} jobs lists a fixed salary or full range in our data.`;
  const w = us ? C.postedPay(us) : { of: 0 };
  const wider = w.p25 ? `Across the US: ${band(w)}` : w.of ? `Across the US, ${C.num(w.n)} of ${C.num(w.of)} jobs ${w.n === 1 ? 'lists' : 'list'} a fixed salary or full range, too few for a typical figure.` : '';
  return [here, wider].filter(Boolean).join(' ');
}
function rolesSection(slug) {
  const role = listed(slug), own = slug === mine() ? myRole() : null, key = listKey(slug);
  const sec = h('section', { class: 'sec', id: 'roles' });
  const heading = () => h('h3', { text: role ? `${role.name} jobs` : 'Jobs', 'data-f': 'roles-title', tabindex: '-1' });
  /* the links search what you typed, while you are on that role; else the name of what is listed */
  const words = !role ? (slug === mine() ? st.get().title || '' : '') : role === own ? st.get().title || '' : '';
  /* follows the place chosen above the list */
  const wider = place => {
    const x = C.searchLinks(key, place, state(), words);
    const to = (site, href) => h('a', { href, target: '_blank', rel: 'noopener noreferrer', text: site, 'data-f': `roles-${site.toLowerCase()}`, 'aria-label': `Search ${site} for ${x.what} jobs, ${x.where} (opens in a new tab)` });
    return h('p', { class: 'wider' }, `Search \u201c${x.what}\u201d jobs:`, h('span', {}, to('Indeed', x.indeed), to('LinkedIn', x.linkedin)));
  };
  const draw = () => keepFocus(sec, fill);
  const filters = () => ({ state: state(), level: ui.level, days: ui.days });
  const titledOnly = list => ui.title ? list.filter(r => C.titled(r, ui.title)) : list;
  const count = place => titledOnly(C.search(C.openings(key, { place, ...filters() }), ui.find)).length;
  const spoken = () => C.announce(`${C.plural(count(ui.place), 'job')} listed`);
  let tabs = [];
  const choice = (key, label, options) => {
    const el = h('select', { 'data-f': `roles-${key}`, 'aria-label': label, onchange: () => { ui[key] = key === 'days' ? +el.value : el.value; ui.more = 0; draw(); spoken(); } }, options.map(([value, text]) => h('option', { value, text })));
    el.value = String(ui[key]);
    return el;
  };
  /* the list redraws on its own, so typing in the search box never rebuilds the box */
  const listBox = h('div');
  let typing = 0;
  const find = h('input', { type: 'search', class: 'find', 'data-f': 'roles-find', value: ui.find, placeholder: role ? 'Employer, city or words in the title' : 'Job title, employer or city', 'aria-label': 'Search these roles', autocomplete: 'off',
    oninput: () => { clearTimeout(typing); typing = setTimeout(() => { if (!find.isConnected) return; ui.find = find.value.trim(); ui.more = 0; keepFocus(listBox, drawList); }, 200); } });   /* not for a list since replaced */
  /* shortcuts: made once, so a tapped one keeps keyboard focus while the list redraws. With a role, they are it
     and the roles it goes by elsewhere, one tap apart; without one, the field's common titles */
  const chips = own ? [] : C.TITLES[slug].map(words => [words, h('button', { type: 'button', class: 'chip', 'data-f': `roles-pick-${words}`, onclick: e => { const button = e.currentTarget; ui.title = ui.title === words ? '' : words; ui.more = 0; drawList(); if (button.hidden) find.focus({ preventScroll: true }); spoken(); } }, `${words} `, h('b', {}))]);
  const roleChips = !own ? [] : [own.id, ...own.related].map(id => [id, h('button', { type: 'button', class: 'chip', 'data-f': `roles-role-${id}`, 'aria-pressed': String(id === role.id),
    onclick: () => { if (id === role.id) return; C.loadRoles(`role:${id}`).then(() => { if (!sec.isConnected) return; ui.view = id === own.id ? '' : id; ui.more = 0; drawSide(); C.announce(`${ROLES.by[id].name}: ${C.plural(C.search(C.openings(`role:${id}`, { place: ui.place, ...filters() }), ui.find).length, 'job')} listed`); }); } }, `${ROLES.by[id].name} `, h('b', {}))]);
  const picks = h('div', { class: 'chips picks', role: 'group', 'aria-label': own ? 'Related roles' : 'Job titles' }, (own ? roleChips : chips).map(c => c[1]));
  const item = r => {
    const how = { state: ui.place === 'state' || ui.place === 'wide' ? state() : '', find: ui.find };
    const text = [h('b', { text: r.title }), h('span', { text: `${r.company}, ${C.placeText(r.loc, how)}, ${C.ago(r.date)}` }),
      r.pay ? h('span', { class: 'stated', text: C.statedPay(r) }) : null];
    const elsewhere = C.placesFirst(r, ui.find);
    const also = o => { const at = C.placeText(o.loc, how); return h('a', { href: o.url, target: '_blank', rel: 'noopener', text: at, 'aria-label': `${r.title}, ${r.company}, ${at}, ${C.ago(o.date)}` }); };
    return h('li', {}, r.url ? h('a', { href: r.url, target: '_blank', rel: 'noopener' }, text) : h('div', {}, text),
      elsewhere.length ? h('div', { class: 'also' }, h('span', { text: 'Also in' }), elsewhere.slice(0, 2).map(also),
        elsewhere.length > 2 ? h('details', { ontoggle: e => { const d = e.currentTarget; if (d.open && d.childElementCount === 1) d.append(...elsewhere.slice(2).map(also)); } },
          h('summary', { text: `${C.num(elsewhere.length - 2)} more` })) : null) : null);   /* the links are made when opened: some roles have hundreds */
  };
  function drawList() {
    const sc = state(), every = C.openings(key, { place: ui.place, ...filters() }), searched = C.search(every, ui.find);
    const level = own && st.get().title ? ROLES.rankOf(st.get().title, own.id) : null;
    const found = C.spread(C.nearLevel(titledOnly(searched), level));
    /* a related role's count comes with the index, so its file is only fetched when tapped */
    const counts = C.full() && C.full().role_counts, plain = ui.days === 30 && ui.level === 'any' && !ui.find && (ui.place === 'all' || ui.place === 'state');
    roleChips.forEach(([id, button]) => { button.lastChild.textContent = id === role.id ? C.num(found.length) : plain && counts && counts[id] ? C.num(counts[id][ui.place === 'state' ? sc : 'all'] || 0) : ''; });
    chips.forEach(([words, button]) => {
      const n = searched.filter(r => C.titled(r, words)).length;
      button.lastChild.textContent = C.num(n);
      button.setAttribute('aria-pressed', String(ui.title === words));
      button.hidden = !n && ui.title !== words;
    });
    const shown = ui.more || 3, step = shown < 30 ? 30 : shown + 30;
    const narrowed = ui.level !== 'any' || ui.days !== 30;
    const wide = ui.place === 'state' ? count('wide') : 0;
    /* a search or title with nothing in your state may well have matches elsewhere */
    const acrossUS = (ui.find || ui.title || role) && ui.place === 'state' && found.length < (role ? 3 : 1) ? count('all') : 0;
    const go = (place, text) => h('button', { type: 'button', class: 'more', 'data-f': `roles-to-${place}`, text, onclick: () => { ui.place = place; ui.more = 0; draw(); land(sec.querySelector('[data-f=roles-title]')); spoken(); } });
    /* the newly shown rows come next for the keyboard, not after them */
    const reveal = () => {
      ui.more = step; drawList();
      const row = listBox.querySelectorAll('ul.roles > li')[shown], link = row && row.querySelector('a');
      if (link) link.focus({ preventScroll: true });
      C.announce(`${C.num(Math.min(step, found.length))} of ${C.num(found.length)} shown`);
    };
    tabs.forEach(([place, label, button]) => { button.textContent = `${label} ${C.num(count(place))}`; });
    const whole = C.wholeList(key);
    const pay = role && whole ? payNote(found, ui.place === 'all' ? null : C.search(C.openings(key, { place: 'all', ...filters() }), ui.find)) : '';
    const none = wide && (ui.title || ui.find) ? `None that matches names ${C.stateName(sc)} among fewer than 5 states. The button below shows those that list it among 5 or more.`
      : acrossUS && (ui.title || ui.find) ? `Nothing in ${C.stateName(sc)} matches.` : ui.title ? `No \u201c${ui.title}\u201d titles here. Tap the title again to clear it.` : ui.find ? 'Nothing matches. Try fewer or shorter words.' : narrowed ? 'None with these filters. Try any level or the past 30 days.'
      : wide ? `None names ${C.stateName(sc)} among fewer than 5 states this month. The button below shows those that list it among 5 or more.`
      : ui.place === 'state' ? `None of the tracked employers posted one in ${C.stateName(sc)} this month. That is not your whole local market, so search ${C.stateName(sc)} employers directly too.` : 'None from tracked employers this month.';
    const few = role && ui.place === 'state' && found.length > 0 && found.length < 3;
    listBox.replaceChildren(...[
      whole ? null : h('p', { class: 'small', text: `Full job lists by role aren\u2019t available right now, so this shows only the matching titles from the ${FIELD[role.field].name} list, without pay.` }),
      pay ? h('p', { class: 'posted', text: pay }) : null,
      level != null && found.length > 1 ? h('p', { class: 'small', text: `${MK.openings.levels[level]} titles are listed first.` }) : null,
      few ? h('p', { class: 'small', text: `Only ${C.plural(found.length, 'job')} in ${C.stateName(sc)} from tracked employers ${ui.days === 30 ? 'this month' : 'in these 2 weeks'}.` }) : null,
      ui.place === 'wide' ? h('p', { class: 'small' }, `Listed in 5 or more states, ${C.stateName(sc)} among them.`) : null,
      ui.place === 'wide' ? go('state', `Back to the ${C.stateName(sc)} list`) : null,
      ui.find || ui.title ? h('p', { class: 'small', role: 'status', text: `${C.plural(found.length, 'role')} of ${C.num(every.length)} match.` }) : null,
      found.length ? h('ul', { class: 'roles' }, found.slice(0, shown).map(item)) : h('p', { class: 'empty', text: none }),
      found.length > shown ? h('button', { type: 'button', class: 'more', 'data-f': 'roles-more', text: `Show more (${C.num(found.length - shown)} left)`, onclick: reveal }) : null,
      shown > 3 ? h('button', { type: 'button', class: 'more', 'data-f': 'roles-less', text: 'Show fewer', onclick: () => { ui.more = 0; drawList(); land(sec.querySelector('[data-f=roles-title]')); } }) : null,
      wide ? go('wide', `Also ${C.plural(wide, 'job')} listed in 5 or more states, ${C.stateName(sc)} included`) : null,
      acrossUS ? go('all', `See ${C.num(acrossUS)} across the US`) : null].filter(Boolean));
  }
  function fill() {
    const sc = state(), status = C.rolesState(key);
    if (status !== 'ready') {
      const retry = () => { C.loadRoles(key).then(() => { drawOpening(); drawSide(); }); draw(); };
      return sec.replaceChildren(heading(), status === 'failed'
        ? h('p', { class: 'empty', role: 'alert' }, 'The list of roles didn\u2019t load. ', h('button', { type: 'button', class: 'more', 'data-f': 'roles-retry', text: 'Try again', onclick: retry }))
        : h('p', { class: 'empty', role: 'status', text: 'Loading roles\u2026' }), wider('all'));
    }
    const places = [['all', 'US'], ...(sc ? [['state', sc.toUpperCase()]] : []), ['remote', 'Remote']], all = C.full();
    const chosen = h('select', { 'data-f': 'roles-state', 'aria-label': 'Your state', onchange: () => { ui.more = 0; setState(chosen.value, chosen.value ? 'state' : 'all'); spoken(); } }, stateOptions(sc ? 'No state' : 'Add your state'));
    chosen.value = has(MK.states, sc) ? sc : '';
    tabs = places.map(([p, label]) => [p, label, h('button', { type: 'button', 'data-f': `roles-place-${p}`, 'aria-pressed': String(ui.place === p), onclick: () => { ui.place = p; ui.more = 0; draw(); spoken(); } })]);
    drawList();
    sec.replaceChildren(h('div', { class: 'pick-head' }, heading(), chosen),
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Where' }, tabs.map(t => t[2])),
      h('div', { class: 'filters' },
        choice('level', 'Level', [['any', 'Any level'], ['early', 'Intern or entry'], ['mid', 'Mid or senior'], ['lead', 'Lead and above']]),
        choice('days', 'Posted', [['30', 'Past 30 days'], ['14', 'Past 2 weeks']])),
      ...(own ? [picks, find] : [find, picks]), listBox, wider(ui.place),
      h('p', { class: 'small' }, `${role ? `Jobs whose title belongs to ${role.name}, from ${all ? 'company hiring sites' : 'the employers we read'}` : `From ${all ? `${C.num(all.employers)} employers across all 20 fields` : `${MK.openings.answered} mostly tech employers`}`}, not your whole local market. ${role && role.frontLine ? 'Titles that usually mean store, restaurant or driving work, such as retail, shift, part-time or customer service associate, are left out. ' : ''}`, about()));
  }
  withRoles([key], sec, draw);
  return sec;
}
function todoSection(slug) {
  const holder = h('ul', { class: 'todo' });
  function draw() {
    const stage = st.get().stage || 'looking', done = st.get().done || {};
    const r = slug === mine() ? myRole() : null;
    holder.replaceChildren(...C.actions(slug, { state: state(), stage, role: r ? r.id : '' }).slice(0, 4).map(a => {
      const key = slug + ':' + a.id, li = h('li', { class: done[key] ? 'is-done' : '' });
      const box = h('input', { type: 'checkbox', id: 'do-' + a.id, checked: done[key] ? true : null, onchange: () => { st.set({ done: { ...(st.get().done || {}), [key]: box.checked } }); li.classList.toggle('is-done', box.checked); } });
      const copy = a.copy ? h('button', { type: 'button', class: 'link', text: a.cta, onclick: () => C.copyText(a.copy, copy) }) : null;
      const go = (a.go || []).map((g, i) => h('button', { type: 'button', class: 'link', 'data-f': `go-${a.id}-${i}`, text: g.label, onclick: g.board
        ? () => { closeSheet(); byId('compare').scrollIntoView(); land(byId('compare').querySelector('h2')); }
        : () => showJobs(g.want) }));
      li.append(box, h('div', {}, h('label', { for: 'do-' + a.id }, h('b', { text: a.title })), h('p', { text: a.why }), a.note ? h('small', { text: a.note }) : '', copy || '', go.length ? h('div', { class: 'acts' }, go) : ''));
      return li;
    }));
  }
  /* the "what to do first" answer at the top follows the situation chosen here */
  const sel = h('select', { class: 'stage', 'data-f': 'stage', 'aria-label': 'Your situation', onchange: () => { st.set({ stage: sel.value }); draw(); const old = byId('answers'); old && slug === mine() && old.replaceWith(answersList()); } }, C.STAGES.map(([k, label]) => h('option', { value: k, text: label })));
  sel.value = st.get().stage || 'looking';
  withRoles([slug === mine() ? myKey() : slug], holder, draw);
  return h('section', { class: 'sec', id: 'todo' }, h('h3', { text: 'What to do next' }), sel, holder);
}
/* advertised pay is published for only a few fields */
function payLine(slug) {
  const wage = FIELD[slug].wage;
  if (wage == null) return null;
  const [mon, yy] = MK.wage_month.split('-');
  const when = new Date(`${mon} 1, 20${yy}`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  return h('p', { class: 'pay' }, `Pay advertised in ${listed(slug) ? `${FIELD[slug].name} job ads, the broader category` : 'job ads'}: `, h('b', { text: pct(wage, 1) }), ` over a year, to ${when}.`);
}
const stateOptions = first => [h('option', { value: '', text: first }), ...Object.entries(MK.states).sort((a, b) => a[1].localeCompare(b[1])).map(([value, text]) => h('option', { value, text }))];
/* what people in this kind of work earn now; BLS counts people in work, not offers in ads */
function paySection(slug) {
  const role = listed(slug), key = listKey(slug);
  const sec = h('section', { class: 'sec', id: 'pay' }), code = has(MK.states, state()) ? state() : '';
  const where = h('select', { 'data-f': 'pay-state', 'aria-label': 'Show pay for', onchange: () => setState(where.value) }, stateOptions('All US'));
  where.value = code;
  /* in a state view each figure is that state's, with the US typical under it */
  const row = (r, name, cls, place) => {
    const x = place ? r.local : r;
    return h('tr', { class: cls },
      h('th', { scope: 'row' }, name, x && x.jobs ? h('small', { text: `${C.headcount(x.jobs)} employed` }) : null),
      h('td', {}, x ? C.money(x, 'median') : '\u2013', place ? h('small', { text: `US ${C.money(r, 'median')}` }) : null),
      h('td', { text: x ? `${C.money(x, 'p25')}\u2013${C.money(x, 'p75')}` : '\u2013' }));
  };
  const caption = d => {
    const name = C.stateName(code);
    return [`Yearly pay, ${d.place || 'US'}, ${d.month} ${d.year}.`,
      d.place && d.rows.some(r => !r.local) ? `No ${d.place} figure for ${d.rows.filter(r => !r.local).map(r => r.name).join(' or ')}.` : '',
      code && !d.place ? (C.statePayState(code) === 'loading' ? `Loading ${name} figures\u2026` : `${name} figures aren\u2019t available.`) : '',
      role ? `The closest government job titles to ${role.name}, which may not match it well. Not starting or advertised pay.` : 'Closest government job titles, not starting or advertised pay.',
      d.note].filter(Boolean).join(' ');
  };
  const draw = () => {
    const d = C.payFor(key, code);
    const body = !d ? [h('p', { class: 'small', text: C.payState() === 'failed' ? 'Pay figures didn\u2019t load.' : 'Loading pay figures\u2026' })] : [
      h('table', { class: 'paytable' },
        h('thead', {}, h('tr', {}, ['Job title', 'Typical', 'Middle half'].map(text => h('th', { scope: 'col', text })))),
        h('tbody', {}, d.rows.filter(r => !d.place || r.local).map(r => row(r, r.name, null, d.place)), row(d.all, d.place ? `All ${d.place} jobs` : 'All US jobs', 'all', d.place))),
      h('p', { class: 'small' }, `${caption(d)} `, about()),
      h('p', { class: 'small' }, h('a', { href: 'https://www.bls.gov/oes/', target: '_blank', rel: 'noopener', 'data-f': 'pay-source', text: 'Bureau of Labor Statistics' }),
        d.place && d.placeRetrieved !== d.retrieved ? `, US figures retrieved ${fullDate(d.retrieved)} and ${d.place} figures ${fullDate(d.placeRetrieved)}` : `, retrieved ${fullDate(d.retrieved)}`,
        `. BLS.gov cannot vouch for the data or analyses derived from these data after the data have been retrieved from BLS.gov.`)];
    keepFocus(sec, () => sec.replaceChildren(...[h('div', { class: 'pick-head' }, h('h3', { text: role ? 'Government pay, closest titles' : 'Pay for similar titles' }), where), body, payLine(slug)].flat().filter(Boolean)));
  };
  draw();
  const waiting = [C.payState() === 'ready' ? null : C.loadPay(), !code || C.statePayState(code) === 'ready' ? null : C.loadStatePay(code)].filter(Boolean);
  if (waiting.length) Promise.all(waiting).then(() => sec.isConnected && draw());
  return sec;
}
/* the chosen state feeds the header, the opening, the suggestions and the pay table. They are redrawn in
   place, so an open panel stays open. */
function setState(code, place) {
  st.set({ state: code });
  /* the list follows the state chosen anywhere on the page, unless you are looking at remote roles */
  if (place) ui.place = place;
  else if (ui.place !== 'remote') ui.place = home();
  chrome(); drawOpening(); drawFour(); drawSide();
}
function drawSide() {
  const sel = ui.sel, f = mine(), v = C.verdict(sel, ui.kind), m = v.m, isAll = sel === 'all', own = !!f && sel === f;
  const stat = (x, label) => h('div', {}, h('b', { class: C.dir(x), text: pct(x) }), h('span', { text: label }));
  const stats = h('div', { class: 'stats' }, stat(m.q, '3 months'), stat(m.yoy, '1 year'), stat(m.y3, '3 years'));
  const holiday = v.holiday ? h('p', { class: 'small', text: v.holiday }) : null;
  /* your own field: the opening already says where you stand, so the panel starts with what has changed lately */
  const head = own
    ? [h('p', { class: 'q', text: 'Past 3 months' }),
      h('h2', { class: 'long', text: v.three }),
      h('p', { class: 'versus', text: `${CL.subject(sel, ui.kind)} are ${pct(m.q)} over three months; all jobs are ${pct(v.all.q)}.` })]
    : [h('h2', { text: v.headline + '.' }), v.versus ? h('p', { class: 'versus', text: v.versus }) : null, f && !isAll ? headToHead(sel, f) : stats, holiday,
      isAll ? null : h('button', { type: 'button', class: 'more', 'data-f': 'side-jobs', text: 'See the jobs', onclick: () => scrollPanel('jobs') })];
  const role = own ? myRole() : null, name = role ? role.name : FIELD[sel].name;
  side.setAttribute('aria-label', `${name}: detail`);
  const top = h('div', { class: 'd-head' }, h('b', { text: name }), h('div', {},
    isAll ? null : own ? h('span', { class: 'tag', text: role ? 'Your search' : 'Your field' }) : h('button', { type: 'button', class: 'make', text: f ? 'Switch to this' : 'This is my field', onclick: () => choose(sel) }),
    h('button', { type: 'button', class: 'close', 'aria-label': 'Close', text: '\u00D7', onclick: closeSheet })));
  keepFocus(side, () => {
    const jobs = isAll ? null : rolesSection(sel);
    const recent = h('section', { class: 'sec', id: 'recent' }, own ? null : top, head.filter(Boolean));
    side.replaceChildren(...[
      /* your field opens on its jobs; another field opens on how it compares */
      ...(own ? [h('div', { class: 'sec-head' }, top), jobs, recent] : [recent]),
      chartSection(),
      isAll ? null : paySection(sel),
      !isAll && (own || !f) ? todoSection(sel) : null,
      own ? null : jobs,
      isAll && !f ? h('section', { class: 'sec' }, h('button', { type: 'button', class: 'wide', style: 'margin-top:0', text: 'Find my field', onclick: pick })) : null].filter(Boolean));
  });
}

/* ---------- page ---------- */
function chrome() {
  const f = mine(), search = byId('search'), r = myRole(), name = f ? (r ? r.name : FIELD[f].name) : '';
  search.replaceChildren(...[s('svg', { width: 17, height: 17, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'aria-hidden': 'true', style: 'flex:none' }, s('circle', { cx: 11, cy: 11, r: 7 }), s('path', { d: 'M20 20l-4-4' })),
    f ? h('b', { text: name }) : h('span', { text: 'Find your field or job title' }), f ? h('em', { text: state() ? C.stateName(state()) : 'Add your state' }) : null].filter(Boolean));
  search.setAttribute('aria-label', f ? `${name}, ${state() ? C.stateName(state()) : 'add your state'}. Change job, field or state` : 'Find your field or job title');
  search.onclick = pick;
  search.hidden = !f;   /* before a field is chosen, the box under the headline does this job */
  byId('topRight').replaceChildren(...(f ? [h('button', { type: 'button', class: 'tbtn', 'aria-label': 'Share', onclick: () => C.shareSheet(f, THEME) }, s('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }, s('path', { d: 'M12 15V4M8 8l4-4 4 4M5 12v7h14v-7' })), h('span', { text: 'Share' }))] : []));
}
function render() {
  closeSheet(); chrome(); fourBox = null;
  drawOpening();
  view.replaceChildren(...[mine() ? fourSection() : null, boardSection(), deepSection()].filter(Boolean));
  drawBoard(false); drawFour(); drawSide();
}

/* say so when the figures are older than they should be: the refresh runs twice a week */
function staleNotice() {
  const days = iso => daysBetween(iso, C.today());
  if (days(MK.meta.built) <= 8 && days(MK.meta.through) <= 45) return;
  const el = byId('stale');
  el.textContent = `These figures haven\u2019t updated as expected. They were last refreshed ${fullDate(MK.meta.built)}, and the job-ad data runs to ${fullDate(MK.meta.through)}.`;
  el.hidden = false;
}
function footer() {
  byId('built').textContent = `Last updated ${fullDate(MK.meta.built)}`;
  const forget = byId('forget');
  let asked = false;
  forget.addEventListener('click', () => {
    if (!asked) { asked = true; forget.textContent = 'Click again to clear your field, state and ticks'; return; }
    st.clear(); location.href = location.pathname;
  });
}

/* in-page links are followed by hand: left to the browser, each would add a history entry of its own */
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  const key = a.getAttribute('href').slice(1);
  if (has(LINKS, key)) return openSection(LINKS[key]);
  const el = byId(key);
  if (el) { el.scrollIntoView(); land(el); }
});

history.scrollRestoration = 'manual';
if (stepped()) history.replaceState(null, '');   /* reloaded part-way in: count from here */
bootBox.hidden = true;
for (const id of ['open', 'app', 'foot']) byId(id).hidden = false;
staleNotice();
footer();
render();
if (linkField) {
  clearHash();   /* before anything adds a history entry on top of this one */
  if (linkField !== mine()) { select(linkField); if (!sheetMode()) byId('app').scrollIntoView(); }
  linkField = '';
} else follow();
addEventListener('hashchange', follow);
/* sheets are added to the page and the small-screen panel changes class, however they are opened or closed */
new MutationObserver(track).observe(document.body, { childList: true });
new MutationObserver(track).observe(side, { attributes: true, attributeFilter: ['class'] });
track();
}
})();
