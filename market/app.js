/* The page. What a search means is in search.js; charts are in charts.js. */
(async () => {
'use strict';
const C = window.charts, esc = C.esc, MM = window.marketMath, T = window.pageTools;
const NAME = 'Bearings';
const app = document.getElementById('app');
const num = n => Math.round(n).toLocaleString('en-US');
const plural = (n, one, many = one + 's') => `${num(n)} ${n === 1 ? one : many}`;
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const day = text => new Date(text + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const k = v => (v >= 1000 ? `$${Math.round(v / 1000)}k` : `$${Math.round(v)}`);
const hour = v => `$${Math.round(v / 2080)}`;
/* when an ad was posted, in the words of its card */
const dateSaid = a => (!a.undated ? ago(a.posted) : a.posted < 0 ? 'No posting date' : `First seen ${ago(a.posted)}`);
/* the earlier date of an ad whose date was moved */
const earlierDate = a => { const at = new Date(Date.parse(today() + 'T12:00:00') - a.before * 864e5); return at.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(a.before > 300 ? { year: 'numeric' } : {}) }); };
const today = () => iso(new Date());
const ago = a => (a <= 0 ? 'today' : a === 1 ? 'yesterday' : `${a} days ago`);
const ACRONYMS = new Set('hr it ux ui qa fp&a sre pmo seo crm erp bi ai ml vp svp ehs rf sdr bdr cpa ehr gis pmm tpm csm grc s&op m&a r&d l&d'.split(' '));
const SMALL = new Set('a an and at for in of on or the to'.split(' '));
/* how the search spells names that carry punctuation, and how a person does */
const WRITTEN = { cplusplus: 'C++', csharp: 'C#', fsharp: 'F#', dotnet: '.NET' };
const titled = t => t.trim().replace(/\S+/g, (w, at) => (Object.hasOwn(WRITTEN, w) ? WRITTEN[w] : ACRONYMS.has(w.toLowerCase()) ? w.toUpperCase() : w === w.toLowerCase() && !(at && SMALL.has(w)) ? w[0].toUpperCase() + w.slice(1) : w));

/* ---------- loading ---------- */
async function json(url, options) {
  const reply = await fetch(url, options);
  if (!reply.ok) { const error = new Error(`${url}: ${reply.status}`); error.status = reply.status; throw error; }
  return reply.json();
}
/* the jobs are what the page is for: market and pay figures that fail to load leave them working */
let meta, rolesData, outlook, pay;
try {
  [meta, rolesData, outlook, pay] = await Promise.all([json('data/jobs/meta.json', { cache: 'no-cache' }), json('roles.json'),
    json('data/outlook.json', { cache: 'no-cache' }).catch(() => null), json('data/pay.json').catch(() => null)]);
} catch (error) {
  app.innerHTML = `<div class="notice"><h1>The data did not load</h1><p>Check your connection, then try again.</p><button type="button" class="primary" onclick="location.reload()">Try again</button></div>`;
  throw error;
}
const roles = window.createRoles(rolesData);
const S = window.createSearch({ meta, roles, today: iso(new Date()) });
const STATES = meta.names;
const NO_FIGURES = '<section class="panel"><h2>The market figures did not load</h2><p>Jobs still work. Reload the page to try again.</p></section>';
const files = new Map();
function jobFile(path) {
  if (!files.has(path)) {
    /* a search only asks for files the build wrote, so a missing one is a fault and never means "no jobs" */
    const found = json(`data/jobs/${path.split('/').map(encodeURIComponent).join('/')}?v=${meta.built}`).catch(error => { files.delete(path); throw error; });
    files.set(path, found);
  }
  return files.get(path);
}

/* ---------- what is kept on this device ---------- */
const KEY = 'bearings';
const kept = (() => {
  let data = {};
  try { data = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
  return { where: 'all', miles: 25, searches: [], firms: [], mine: {}, jobs: [], money: {}, hidden: [], hiddenJobs: [], noAgencies: false, noApplied: false, ...data };
})();
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch {} };

/* ---------- the address ---------- */
/* l: '' follows the level typed in the job title; any other value was picked from the list */
/* k: the skills searched for, "sql,tableau"; j: the one role picked among their jobs, "other" for titles with none */
/* m: jobs that say they manage people are hidden; i: one or more industries, "ai,tech,fin" */
/* a: more titles searched with q, "Business Analyst|Product Analyst"; s: skills an ad must ask for, beside a title or a company;
   c: one or more companies, "Ramp~Stripe"; f: the companies followed, whatever they are now; w and l: one or several */
/* o: the order of the list, '' best match, 'new', 'pay' or, once a resume was read here, 'fit' */
const DEFAULTS = { q: '', a: '', k: '', s: '', w: 'all', d: 30, p: 0, x: 0, l: '', c: '', f: 0, u: 0, r: 0, b: 0, m: 0, i: '', j: '', o: '', t: 'jobs' };
const MORE = { titles: 8, firms: 30 };        // the most of each in one search; any number of places
const LEVELS = S.LEVEL_GROUPS.slice(1).map(g => g.id);
/* a place is "remote", a state's letters, or a town, "nj:Jersey City", with the miles round it when they are not 25 */
const isTown = w => /^[a-z]{2}:[A-Za-z][A-Za-z .'’\-]{1,39}(?::\d{1,3})?$/.test(w) && Object.hasOwn(STATES, w.slice(0, 2));
const isPlace = w => w === 'remote' || Object.hasOwn(STATES, w) || isTown(w);
const townName = ({ name, state }) => `${name}, ${state.toUpperCase()}`;
const placeName = w => (w === 'remote' ? 'Remote' : isTown(w) ? townName(S.readTown(w)) : STATES[w]);
const asTown = (state, name, miles = 25) => `${state}:${name}${miles === 25 ? '' : `:${miles}`}`;
/* always in one order, so that the same places ticked in another order are the same search */
const tidyPlaces = w => {
  const seen = new Map();
  for (const x of w.split(',').filter(isPlace)) { const t = isTown(x) && S.readTown(x); seen.set(placeName(x).toLowerCase(), t ? asTown(t.state, t.name, t.miles) : x); }
  return [...seen.values()].sort((a, b) => (b === 'remote') - (a === 'remote') || isTown(a) - isTown(b) || placeName(a).localeCompare(placeName(b))).join(',') || 'all';
};
/* the towns and where they are: read only once a search or the Where box needs them */
let townsRead = null;
const townsReady = () => (townsRead ||= jobFile('cities.json').then(file => S.setTowns(file.c)).catch(error => { townsRead = null; throw error; }));
const readyFor = w => (w.includes(':') ? townsReady() : null);
/* an employer once listed under two names keeps one; a link or a follow made with the other still finds it */
const nameNow = name => (meta.renamed && Object.hasOwn(meta.renamed, name) ? meta.renamed[name] : name);
kept.firms = kept.firms.map(x => ({ ...x, name: nameNow(x.name) })).filter((x, i, all) => all.findIndex(y => y.name === x.name) === i);
function readAddress() {
  const ask = new URLSearchParams(location.search), out = { ...DEFAULTS };
  for (const key of Object.keys(DEFAULTS)) {
    if (!ask.has(key)) continue;
    out[key] = typeof DEFAULTS[key] === 'number' ? Number(ask.get(key)) || DEFAULTS[key] : ask.get(key);
  }
  out.q = out.q.slice(0, 80);
  out.k = S.chosenSkills(out.k).join(',');
  const typed = out.a.split('|').map(t => t.trim().slice(0, 80)).filter(Boolean).slice(0, MORE.titles - 1);
  if (!out.q) out.q = typed.shift() || '';
  out.a = typed.join('|');
  out.s = S.chosenSkills(out.s).join(',');
  if (out.f) { out.f = 1; out.c = ''; }
  out.c = [...new Set(out.c.split('~').filter(Boolean).map(nameNow))].slice(0, MORE.firms).join('~');
  if (!out.q && !out.c && !out.f && !out.k && out.s) out.k = out.s;      // skills alone are a search of their own
  if (out.k) { out.q = out.a = out.s = ''; out.f = 0; }
  if (out.j && out.j !== 'other' && !Object.hasOwn(roles.by, out.j)) out.j = '';
  out.i = S.industryList(out.i).map(x => x.id).join(',');
  out.w = tidyPlaces(out.w);
  if (![1, 3, 7, 14, 30].includes(out.d)) out.d = 30;
  if (!['', 'new', 'pay', ...(kept.resume ? ['fit'] : [])].includes(out.o)) out.o = '';
  if (out.l !== 'any') out.l = LEVELS.filter(l => out.l.split(',').includes(l)).join(',');
  if (!['jobs', 'who', 'trend', 'runway', 'saved', 'companies', 'resume'].includes(out.t)) out.t = 'jobs';
  return out.t === 'runway' ? { ...DEFAULTS, t: 'runway' } : out;          // once a tab of each search; old links to it still open it
}
function address(state) {
  const ask = new URLSearchParams();
  for (const [key, value] of Object.entries(state)) if (value !== DEFAULTS[key]) ask.set(key, value);
  const text = ask.toString();
  return text ? `?${text}` : location.pathname;
}
/* the parts of a search, for the page's own state or a saved one */
const titlesOf = s => [s.q, ...(s.a ? s.a.split('|') : [])].filter(Boolean);
const placesOf = s => (s.w === 'all' ? [] : s.w.split(','));
const mustOf = s => (s.s ? s.s.split(',') : []);
const firmsOf = s => (s.f ? kept.firms.map(x => x.name) : s.c ? s.c.split('~') : []);
const atFirms = s => !s.q && !s.k && !!(s.c || s.f);         // every job at some companies, with no title asked for
const firmsText = s => { const names = firmsOf(s); return s.f ? 'companies you follow' : names.length < 3 ? names.join(' or ') : `${names.length} companies`; };
const atText = () => { const firms = firmsOf(state); return firms.length ? ` at ${firmsText(state)}` : ''; };
/* what a search asks for. A short form that could be several jobs ("PM") is asked about alone, and read as the likeliest beside others. */
function understood(s) {
  if (atFirms(s)) return S.atFirms(firmsText(s));
  const read = titlesOf(s).map(t => S.parse(t));
  return read.length < 2 ? read[0] || S.parse('') : S.together(read.map(p => (p.ambiguous ? S.parse(p.choices[0].name) : p)));
}
let state = readAddress(), shown = 25, sectorChosen = '', corrected = null;     // {from, to}: a spelling slip put right
function go(change, { push = true, top = false, focus = '' } = {}) {
  const next = { ...state, ...change };
  if (['q', 'a', 'k', 's', 'w', 'd', 'p', 'x', 'l', 'c', 'f', 'u', 'r', 'b', 'm', 'i', 'j', 'o'].some(key => next[key] !== state[key])) shown = 25;
  if (next.q !== state.q) {
    sectorChosen = '';
    if (!('l' in change)) next.l = '';                 // a new title brings its own level
    for (const key of ['a', 's', 'c']) if (!(key in change)) next[key] = '';
    if (!('f' in change)) next.f = 0;
    if (!('b' in change)) next.b = 0;
    if (!('m' in change)) next.m = 0;
    if (!('i' in change)) next.i = '';
  }
  if (next.k !== state.k) { sectorChosen = ''; if (!('c' in change)) next.c = ''; if (!('m' in change)) next.m = 0; if (!('i' in change)) next.i = ''; }
  if (['q', 'a', 'k', 'w', 'c', 'f'].some(key => next[key] !== state[key])) onlyNew = filtersOpen = false;
  if (top) filtersOpen = false;
  more = false; if (next.q || next.k || next.c || next.f) waiting = [];
  state = next;
  keepMode();
  history[push ? 'pushState' : 'replaceState'](null, '', address(state));
  render({ top, focus });
}
addEventListener('popstate', () => {
  const next = readAddress();
  if (next.q !== state.q || next.k !== state.k) sectorChosen = '';   // a field picked for another search does not follow Back
  state = next; shown = 25; filtersOpen = more = false; keepMode(); render({ top: false });
});

/* a new title starts clean: the last search's filters would quietly hide its jobs */
const FRESH = { a: '', s: '', f: 0, d: 30, p: 0, x: 0, u: 0, r: 0, b: 0, m: 0, i: '', l: '', c: '', k: '', j: '', o: '' };

/* what the search box is searching by, and the skills put in it so far */
let mode = 'title', draft = [];
/* Several titles: before a search they gather here; once searched they are the address's. more: the box is open for one more. */
let waiting = [], more = false;
const searching = () => !!(state.q || state.k || atFirms(state));
const boxTitles = () => (searching() ? titlesOf(state) : waiting);
const gathering = () => mode === 'title' && (searching() ? titlesOf(state).length > 1 || (more && !!state.q) : waiting.length > 0);
const sameTitle = (a, b) => roles.norm(a) === roles.norm(b);
const chosen = () => (state.k ? state.k.split(',') : []);
function keepMode() {
  if (state.k) mode = 'skills';
  else if (state.q || state.c || state.f) mode = 'title';
  draft = chosen();
}
const skillsText = ids => ids.map(S.skillName).join(' + ');

const ALL_STATES = Object.keys(STATES).sort((a, b) => STATES[a].localeCompare(STATES[b]));
/* what the Where box says: a place by name, a few states by their letters, more by how many */
function placesText(w, short) {
  const places = w === 'all' ? [] : w.split(',').filter(isPlace);
  if (!places.length) return short ? 'All US' : 'All of the US';
  if (places.length === 1) {
    const t = isTown(places[0]) && S.readTown(places[0]);
    return !t ? placeName(places[0]) : short ? t.name : `${townName(t)}${t.miles ? ` + ${t.miles} miles` : ''}`;
  }
  return places.length > (short ? 3 : 6) || places.some(x => x.length !== 2) ? plural(places.length, 'place') : places.join(', ').toUpperCase();
}
const either = names => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} or ${names.at(-1)}`);
function where(w) {
  if (w === 'all') return 'across the US';
  const states = w.split(',').filter(x => x.length === 2), towns = w.split(',').filter(isTown).map(S.readTown), remote = w.split(',').includes('remote') ? 'open to remote work' : '';
  const names = towns.length > 3 ? `${towns.length} cities` : either(towns.map(townName));
  return either([states.length ? `in ${states.length > 8 ? `${states.length} states` : either(stateNames(states))}` : '', towns.length ? `${towns[0].miles ? `within ${towns[0].miles} miles of` : 'in'} ${names}` : '', remote].filter(Boolean));
}
const stateNames = states => states.map(x => (states.length > 2 ? x.toUpperCase() : STATES[x]));
const oneState = () => (state.w.length === 2 ? state.w : '');
/* totals worked out when the files were built do not age with the ads, so they carry that date once it has passed */
const countedOn = () => (S.behind() > 0 ? `counted ${day(meta.built)}` : '');

/* ---------- the search box, with suggestions ---------- */
let suggestions = null;
async function suggest(text) {
  if (!suggestions) {
    const titles = await json(`data/jobs/suggest.json?v=${meta.built}`).catch(() => []);
    const seen = new Set();
    suggestions = [...roles.list.map(r => [r.name, meta.roles[r.id] || 0]), ...titles]
      .filter(([name]) => { const key = roles.norm(name); return !seen.has(key) && seen.add(key); });
  }
  const typed = roles.norm(text).trim().split(' ').filter(Boolean);
  if (!typed.length) return [];
  return suggestions.filter(([name]) => { const words = roles.norm(name).trim().split(' '); return typed.every(t => words.some(w => w.startsWith(t))); })
    .sort((a, b) => (roles.norm(b[0]).startsWith(roles.norm(text).trimEnd()) - roles.norm(a[0]).startsWith(roles.norm(text).trimEnd())) || b[1] - a[1]).slice(0, 6);
}
/* what the next thing typed in the box is for: '' a new search, or one more 'title', 'skill' or 'company' beside this one */
let adding = '';
const ADD_HINT = { skill: 'Add a skill', company: 'Add a company' };
const titleHint = () => ADD_HINT[adding] || (gathering() ? (boxTitles().length < MORE.titles ? 'Add another title' : `${MORE.titles} titles is the most`) : atFirms(state) ? (state.f || state.c.length > 12 ? 'Any title here' : `Any title at ${state.c}`) : 'Job title or company');
async function firmHints(text, most) {
  const file = S.firmNames(text);
  return file ? S.findFirms(await jobFile(file).catch(() => []), text, most) : [];
}
const firmOption = (f, i) => `<li role="option" id="hint${i}" aria-selected="false" data-firm="${esc(f.name)}">${esc(f.name)} <small>company · ${plural(f.n, 'job')}</small></li>`;
/* Where: a button that opens a list of places to tick, any number at once. What is ticked is used when the list closes. */
const whereBox = (w, big) => `<span id="wherelabel" class="${big ? 'lbl' : 'sr'}">Where</span>
    <input type="hidden" id="w" name="w" value="${esc(w)}">
    <button type="button" id="where" class="whereopen" aria-expanded="false" aria-controls="places" aria-labelledby="wherelabel where"><span>${esc(placesText(w, !big))}</span></button>
    <div class="shade" hidden></div>
    <div class="places" id="places" role="group" aria-label="Where: tick one place or several" hidden></div>`;
const placeRow = (w, on, n) => `<label><input type="checkbox" value="${esc(w)}"${on ? ' checked' : ''}><span>${esc(w === 'all' ? 'All US' : placeName(w))}${n ? ` <small>${num(n)}</small>` : ''}</span></label>`;
/* the towns with most of the jobs on the page, for someone who has picked a state and wants to narrow it */
let seenTowns = { w: '', rows: [] };
function countTowns(cards) {
  const states = placesOf(state).filter(w => w.length === 2), around = S.townsNear(state.w), n = new Map();
  for (const card of cards) for (const id of card.towns || []) n.set(id, (n.get(id) || 0) + 1);
  seenTowns = { w: state.w, n, fits: t => (!states.length && !around) || states.includes(t.state) || (!!around && around.has(t.id)) };
}
function topTowns() {
  if (seenTowns.w !== state.w || !seenTowns.n || !searching() || !S.knowsTowns()) return [];
  const out = [];
  for (const [id, n] of [...seenTowns.n].sort((a, b) => b[1] - a[1] || a[0] - b[0])) { const t = S.town(id); if (seenTowns.fits(t)) out.push([asTown(t.state, t.name), n]); if (out.length >= 10) break; }
  return out.length > 1 ? out : [];
}
function setWhere(form, w) {
  form.w.value = w;
  form.querySelector('#where span').textContent = placesText(w, !form.classList.contains('big'));
}
const plainTown = w => (isTown(w) ? w.split(':').slice(0, 2).join(':') : w);          // without its miles
function wireWhere(form) {
  const open = form.querySelector('#where'), panel = form.querySelector('#places'), shade = form.querySelector('.shade');
  let picks = [], miles = 25;
  const at = name => panel.querySelector(name), boxes = () => [...panel.querySelectorAll('.placerows input')];
  /* the places picked come first each time the list is drawn; while someone ticks, nothing moves */
  const rows = () => {
    const text = at('#placefind').value.trim(), has = w => picks.includes(w);
    if (text) {
      const low = text.toLowerCase(), states = ALL_STATES.filter(x => STATES[x].toLowerCase().startsWith(low) || x === low);
      const found = [...states, ...('remote'.startsWith(low) ? ['remote'] : [])].map(w => placeRow(w, has(w))).concat(S.findTowns(text).map(t => placeRow(asTown(t.state, t.name), has(asTown(t.state, t.name)), t.ads)));
      return found.length ? `${found.join('')}<p class="rowhead">The number is all the jobs there, of every kind.</p>` : `<p class="rowhead">${text.length < 2 ? 'Keep typing…' : `No US city or state starts with “${esc(text)}”.`}</p>`;
    }
    const first = ['remote', ...picks.filter(w => w !== 'remote')], near = topTowns().filter(([w]) => !has(w)), rest = ALL_STATES.filter(w => !has(w));
    return `${placeRow('all', !picks.length)}${first.map(w => placeRow(w, has(w))).join('')}
      ${near.length ? `<p class="rowhead">Cities with the most of these jobs</p>${near.map(([w, n]) => placeRow(w, false, n)).join('')}` : ''}<p class="rowhead">States</p>${rest.map(w => placeRow(w, false)).join('')}`;
  };
  const sync = () => {
    for (const b of boxes()) b.checked = b.value === 'all' ? !picks.length : picks.includes(b.value);
    at('.placesnone').disabled = !picks.length;
    at('.placesdone').textContent = picks.length > 1 ? `Done · ${picks.length} picked` : 'Done';
    at('.placemiles').hidden = !picks.some(isTown);
  };
  const redraw = () => { at('.placerows').innerHTML = rows(); at('.placerows').scrollTop = 0; sync(); };
  const pick = (w, on) => {
    if (w === 'all') picks = [];
    else if (!on) picks = picks.filter(x => x !== w);
    else {
      /* a city inside a state already picked would change nothing, so the one picked last counts */
      picks = [...picks.filter(x => x !== w && !(isTown(w) ? x === w.slice(0, 2) : isTown(x) && x.startsWith(`${w}:`))), w];
    }
    if (at('#placefind').value) { at('#placefind').value = ''; redraw(); at('#placefind').focus({ preventScroll: true }); } else sync();
  };
  const show = () => {
    const now = form.w.value === 'all' ? [] : form.w.value.split(',').filter(isPlace);
    picks = now.map(plainTown); miles = now.some(isTown) ? S.readTown(now.find(isTown)).miles : kept.miles;
    panel.innerHTML = `<div class="placetop"><input type="search" id="placefind" placeholder="Type a city or state" aria-label="Type a city or state" autocomplete="off" autocapitalize="words" maxlength="40"></div>
      <div class="placerows"></div>
      <label class="placemiles" hidden>Distance <select>${S.MILES.map(m => `<option value="${m}"${m === miles ? ' selected' : ''}>${m ? `within ${m} miles` : 'that city only'}</option>`).join('')}</select></label>
      <div class="placefoot"><button type="button" class="ghost placesnone">Clear</button><button type="button" class="primary placesdone"></button></div>`;
    redraw();
    townsReady().then(() => { if (!panel.hidden && form.isConnected) { const typing = document.activeElement === at('#placefind'); if (typing || topTowns().length) redraw(); } }).catch(() => {});
    panel.hidden = shade.hidden = false; open.setAttribute('aria-expanded', 'true');
    /* as much of the screen as there is under the box, and never so little that the list cannot be read */
    const room = innerHeight - open.getBoundingClientRect().bottom - 16;
    panel.style.maxHeight = `${Math.min(500, Math.max(room, 340))}px`;
    if (room < 340) scrollBy({ top: 340 - room });
    (matchMedia('(pointer: fine)').matches ? at('#placefind') : boxes().find(b => b.checked) || boxes()[0]).focus({ preventScroll: true });
  };
  const close = use => {
    if (panel.hidden) return;
    const w = tidyPlaces(picks.map(x => (isTown(x) ? asTown(...x.split(':'), miles) : x)).join(',')), changed = use && w !== form.w.value;
    panel.hidden = shade.hidden = true; open.setAttribute('aria-expanded', 'false');
    if (changed) { kept.miles = miles; keep(); setWhere(form, w); form.w.dispatchEvent(new Event('change')); }
    if (form.isConnected && (!changed || document.activeElement === document.body)) open.focus({ preventScroll: true });
  };
  open.addEventListener('click', () => (panel.hidden ? show() : close(true)));
  open.addEventListener('keydown', event => { if (event.key === 'ArrowDown' && panel.hidden) { event.preventDefault(); show(); } });
  shade.addEventListener('click', () => close(true));
  panel.addEventListener('input', event => { if (event.target.id === 'placefind') redraw(); });
  panel.addEventListener('change', event => {
    event.stopPropagation();
    if (event.target.tagName === 'SELECT') miles = Number(event.target.value);
    else if (event.target.type === 'checkbox') pick(event.target.value, event.target.checked);
  });
  panel.addEventListener('click', event => {
    if (event.target.closest('.placesdone')) close(true);
    else if (event.target.closest('.placesnone')) { picks = []; at('#placefind').value = ''; redraw(); boxes()[0].focus(); }
  });
  panel.addEventListener('keydown', event => {
    const all = boxes(), on = all.indexOf(document.activeElement), typing = event.target.id === 'placefind';
    if (event.key === 'Escape') { event.preventDefault(); close(false); }
    else if (event.metaKey || event.ctrlKey || event.altKey || !(typing || on >= 0)) return;
    else if (event.key === 'Enter') {                                            // it would send the form
      event.preventDefault();
      if (typing && event.target.value.trim()) { if (all.length) pick(all[0].value, !all[0].checked); } else close(true);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!all.length) return;
      const next = on + (event.key === 'ArrowDown' ? 1 : -1);
      (next < 0 ? at('#placefind') : all[next % all.length]).focus();
    } else if (on >= 0 && /^[a-z]$/i.test(event.key)) at('#placefind').focus();    // the letter goes in the box
  });
  panel.addEventListener('focusout', event => { if (event.relatedTarget && !panel.contains(event.relatedTarget) && event.relatedTarget !== open) close(true); });
}
const searchForm = (big) => {
  const skills = mode === 'skills';
  const many = gathering(), titles = many ? boxTitles() : [];
  const hint = skills ? (draft.length ? 'Add another skill' : 'e.g. SQL, Excel, Salesforce') : big && !many ? 'e.g. Solutions Architect, or Fidelity' : titleHint();
  return `<form class="find${big ? ' big' : ''}${skills ? ' skills' : ''}" role="search">
  ${meta.skills ? `<div class="mode" role="group" aria-label="Search by">${[['title', 'Title'], ['skills', 'Skills']].map(([id, text]) => `<button type="button" data-mode="${id}" aria-pressed="${mode === id}">${text}</button>`).join('')}</div>` : ''}
  ${skills && draft.length ? `<ul class="picked" aria-label="Skills in this search">${draft.map(id => `<li><button type="button" class="chip on" data-unskill="${id}" aria-label="Remove ${esc(S.skillName(id))}">${esc(S.skillName(id))} <span aria-hidden="true">×</span></button></li>`).join('')}</ul>` : ''}
  ${many ? `<ul class="picked" aria-label="Job titles in this search">${titles.map((t, i) => `<li><button type="button" class="chip on" data-untitle="${i}" aria-label="Take out ${esc(titled(t))}">${esc(titled(t))} <span aria-hidden="true">×</span></button></li>`).join('')}${searching() && titles.length > 1 ? '<li><button type="button" class="link" data-home>Start over</button></li>' : ''}</ul>` : ''}
  <div class="field${skills || atFirms(state) ? '' : ' plus'}">
    <label for="q"${big ? '' : ' class="sr"'}>${skills ? (draft.length > 1 ? 'Skills (ads must mention all of them)' : 'A skill you have') : many ? 'Job titles' : 'Job title or company'}</label>
    <input id="q" name="q" type="search" value="${skills || many ? '' : esc(state.q)}" placeholder="${hint}" autocomplete="off" autocapitalize="${skills ? 'off' : 'words'}"
      role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="hints" enterkeyhint="search"${skills || many ? '' : ' required'} maxlength="80">${skills || atFirms(state) ? '' : `
    <button type="button" class="addtitle" aria-label="Add another job title"><span aria-hidden="true">+</span>${big ? ' Add another title' : ''}</button>`}
    <ul id="hints" class="hints" role="listbox" hidden></ul>
  </div>${big ? '' : '<p class="addnote" role="status"></p>'}
  <div class="field where">
    ${whereBox(state.q || state.k || atFirms(state) ? state.w : kept.where, big)}
  </div>
  <button type="submit" class="primary"${big ? '' : ' aria-label="Search"'}>${big ? (skills ? 'Show me roles and jobs' : 'Show me who’s hiring') : '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>'}</button>
</form>`;
};
/* the search box again, for a change of mode or of skills that does not change the page */
function drawForm(focus) {
  const form = app.querySelector('form.find');
  if (!form) return;
  const w = form.w.value;
  form.outerHTML = searchForm(form.classList.contains('big'));
  wireForm();
  setWhere(app.querySelector('form.find'), w);
  const row = app.querySelector('.examples');
  if (row) row.innerHTML = examples();
  if (focus) app.querySelector(focus)?.focus({ preventScroll: true });
}
/* run the search for the skills in the box. Another set keeps the filters; none at all goes back to the start. */
function runSkills(w, from) {
  if (w !== 'remote') { kept.where = w; keep(); }
  const k = draft.join(',');
  if (k === state.k && w === state.w) return;
  go({ ...(state.k ? {} : FRESH), k, q: '', w, t: 'jobs' }, { top: !state.k || !k, focus: from || '.answer h1' });
}
function wireForm() {
  const form = app.querySelector('form.find');
  if (!form) return;
  wireWhere(form);
  const input = form.q, list = form.querySelector('#hints'), skills = form.classList.contains('skills'), big = form.classList.contains('big');
  let active = -1, latest = 0;
  const close = () => { list.hidden = true; active = -1; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  const toFirm = name => {
    const w = form.w.value, more = adding === 'company';
    adding = ''; input.value = ''; close(); input.blur();
    if (more && state.f) { follow(name); return render({ top: true, focus: '.answer h1' }); }
    if (more) return go({ c: [...new Set([...firmsOf(state), name])].slice(0, MORE.firms).join('~') }, { top: true, focus: '.answer h1' });
    if (w !== 'remote') { kept.where = w; keep(); }
    go({ ...FRESH, q: '', c: name, w, t: 'jobs' }, { top: true, focus: 'h1' });
  };
  const mustHave = id => { adding = ''; input.value = ''; close(); input.blur(); go({ s: [...new Set([...mustOf(state), id])].slice(0, S.MOST).join(',') }, { top: true, focus: '.answer h1' }); };
  /* one more title beside the ones searched: the filters stay */
  const alsoTitle = text => {
    const have = boxTitles();
    adding = ''; input.value = ''; close();
    if (!searching()) {                          // before a search the box stays open for the next one
      if (text && have.length < MORE.titles && !have.some(t => sameTitle(t, text))) waiting = [...have, text.replace(/\|/g, ' ')];
      return drawForm('#q');
    }
    input.blur(); more = false;
    if (!text || have.length >= MORE.titles || have.some(t => sameTitle(t, text))) return render();
    const all = [...have, text.replace(/\|/g, ' ')].slice(0, MORE.titles);
    go({ q: all[0], a: all.slice(1).join('|'), s: state.s, c: state.c, f: state.f, l: state.l, m: state.m, i: state.i, t: 'jobs' }, { top: true, focus: 'h1' });
  };
  const run = async (q, sure = false) => {
    const w = form.w.value;
    if (gathering()) return alsoTitle(q.trim());
    close(); input.blur();
    /* a company typed as if it were a title. A suggestion tapped is a title for certain. */
    const file = !sure && q.trim() && roles.norm(q) !== roles.norm(state.q) && S.firmNames(q);
    const firm = file ? S.firmTyped(await jobFile(file).catch(() => []), q) : null;
    if (firm) return toFirm(firm);
    if (w !== 'remote') { kept.where = w; keep(); }
    if (atFirms(state)) return go(q.trim() ? { q: q.trim(), c: state.c, f: state.f, s: state.s, l: state.l, m: state.m, i: state.i, w, t: 'jobs' } : { w }, { top: true, focus: 'h1' });
    const text = q.trim(), another = roles.norm(text) !== roles.norm(state.q) || !!state.k;   // the same title elsewhere keeps its filters
    go({ ...(another ? FRESH : {}), q: text, k: '', w, t: 'jobs' }, { top: true, focus: 'h1' });
  };
  /* on the start page skills gather in the box; over results each addition searches at once */
  const add = ids => {
    const all = [...new Set([...draft, ...ids])];
    if (all.length > S.MOST) return say(tooMany(all.length));
    close();
    draft = all;
    if (big) drawForm('#q'); else runSkills(form.w.value);
  };
  const say = html => { list.innerHTML = html; list.hidden = !html; input.setAttribute('aria-expanded', String(!!html)); };
  const note = text => `<li class="none">${text}</li>`;
  const option = (i, ids, label) => `<li role="option" id="hint${i}" aria-selected="false" data-skill="${ids.join()}">${label}</li>`;
  const tooMany = n => note(`Up to ${S.MOST} skills in one search, and that makes ${n}. Take ${n - S.MOST} out.`);
  /* nothing is guessed: a part that is not a skill's name is asked about, and one that resembles none is named */
  const ask = ({ found, unknown }) => {
    const near = unknown.length === 1 ? S.findSkills(unknown[0], [...draft, ...found], 5) : [];
    if (!near.length) return note(`No skill by that name is tracked: ${esc(unknown.join(', '))}`);
    return note(`Which skill is “${esc(unknown[0])}”?`)
      + near.map((x, i) => option(i, [...found, x.id],       // a count is one skill's own, so none beside a pair
        `${esc([...found.map(S.skillName), x.name].join(' + '))}${found.length ? '' : ` <small>${num(x.n)} ads</small>`}`)).join('');
  };
  const choose = li => {
    if (li.dataset.firm) toFirm(li.dataset.firm);
    else if (adding === 'skill') mustHave(li.dataset.skill);
    else if (gathering()) alsoTitle(li.textContent);
    else if (skills) add(li.dataset.skill.split(','));
    else { input.value = li.textContent; run(input.value, true); }
  };
  const skillRow = (x, i) => `<li role="option" id="hint${i}" aria-selected="false" data-skill="${x.id}">${esc(x.name)} <small>${num(x.n)} ads</small></li>`;
  /* job titles first, then employers of that name */
  const titleRows = async text => {
    if (adding === 'skill') return S.findSkills(text, mustOf(state)).map(skillRow).join('') || (text.trim().length > 1 ? note(`No skill by that name is tracked: ${esc(text.trim())}`) : '');
    const [titles, firms] = await Promise.all([adding === 'company' ? [] : suggest(text), gathering() ? [] : firmHints(text, adding === 'company' ? 6 : 3)]);
    if (adding === 'company' && !firms.length && text.trim().length > 2) return note(`No employer by that name has an office job here right now: ${esc(text.trim())}`);
    const some = titles.slice(0, firms.length ? 4 : 6);
    return some.map((x, i) => `<li role="option" id="hint${i}" aria-selected="false">${esc(x[0])}</li>`).join('') + firms.map((f, i) => firmOption(f, some.length + i)).join('');
  };
  input.addEventListener('input', async () => {
    const mine = ++latest;
    let html = skills && !adding ? S.findSkills(input.value, draft).map(skillRow).join('') : await titleRows(input.value);
    if (mine !== latest || document.activeElement !== input) return;
    active = -1;
    if (skills && !adding && !html && input.value.trim().length > 1) {
      const read = S.readSkills(input.value);
      html = read.unknown.length ? ask(read) : read.found.length ? option(0, read.found, `Add ${esc(read.found.map(S.skillName).join(' + '))}`) : '';
    }
    say(html);
  });
  input.addEventListener('keydown', event => {
    const items = [...list.querySelectorAll('[role=option]')];
    if (event.key === 'Escape') { if (!list.hidden) event.preventDefault(); return close(); }      // a search box would clear itself
    if (list.hidden || !items.length || !['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) return;
    if (event.key === 'Enter') { if (active >= 0) { event.preventDefault(); choose(items[active]); } return; }
    event.preventDefault();
    active = (active + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items.forEach((li, i) => li.setAttribute('aria-selected', String(i === active)));
    input.setAttribute('aria-activedescendant', items[active].id);
  });
  list.addEventListener('pointerdown', event => { const li = event.target.closest('li[role=option]'); if (li) { event.preventDefault(); choose(li); } });
  /* on the start page the list pushes the button down, so it stays until a tap on something below has landed */
  form.querySelector('.primary').addEventListener('mousedown', event => event.preventDefault());
  input.addEventListener('blur', () => { if (big) setTimeout(() => { if (document.activeElement !== input) close(); }, 250); else close(); if (adding && !input.value.trim()) { adding = ''; form.classList.remove('adding'); if (!skills) { input.value = gathering() ? '' : state.q; input.placeholder = titleHint(); } else input.placeholder = 'Add another skill'; } });
  /* one more title: what is in the box is set aside, or added when it is not the one already searched */
  const plus = form.querySelector('.addtitle');
  if (plus) {
    plus.addEventListener('mousedown', event => event.preventDefault());
    plus.addEventListener('click', () => {
      const text = input.value.trim();
      if (!searching() || gathering()) return text ? alsoTitle(text) : input.focus();
      if (text && !sameTitle(text, state.q)) return alsoTitle(text);
      more = true; drawForm('#q');
    });
  }
  if (more) input.addEventListener('blur', () => setTimeout(() => { if (more && form.isConnected && !form.contains(document.activeElement) && !input.value.trim()) { more = false; drawForm(); } }, 250));
  form.addEventListener('submit', event => {
    event.preventDefault();
    const text = input.value.trim();
    if (adding === 'company' || adding === 'skill') {             // the first suggestion is the one meant
      const first = list.querySelector('[role=option]');
      return void (first ? choose(first) : titleRows(text).then(html => { say(html); const only = list.querySelector('[role=option]'); if (only) choose(only); }));
    }
    if (!skills && !searching() && waiting.length) {
      const all = [...waiting, text.replace(/\|/g, ' ')].filter((t, i, every) => t && every.findIndex(x => sameTitle(x, t)) === i).slice(0, MORE.titles), w = form.w.value;
      if (w !== 'remote') { kept.where = w; keep(); }
      close(); input.blur(); waiting = [];
      return void go({ ...FRESH, q: all[0], a: all.slice(1).join('|'), k: '', w, t: 'jobs' }, { top: true, focus: 'h1' });
    }
    if (!skills) return void (text && run(input.value));
    /* what is still in the box counts too, one skill or several; nothing runs while a part of it is not known
       or there are more than one search takes */
    const read = text ? S.readSkills(text) : { found: [], unknown: [] };
    const all = [...new Set([...draft, ...read.found])], asked = all.length + read.unknown.length;
    if (asked > S.MOST || read.unknown.length) { input.focus(); return say(asked > S.MOST ? tooMany(asked) : ask(read)); }
    draft = all;
    close(); input.blur();
    if (draft.length) runSkills(form.w.value); else input.focus();
  });
  if (!big) form.w.addEventListener('change', () => (gathering() && searching() ? go({ w: form.w.value, t: 'jobs' }, { top: true, focus: 'h1' }) : app.querySelector('.home') && (waiting.length || (!input.value.trim() && !draft.length)) ? void (form.w.value !== 'remote' && (kept.where = form.w.value, keep())) : skills ? draft.length && runSkills(form.w.value, '#where') : run(input.value || state.q)));
}

/* ---------- pieces shared by views ---------- */
function payText(a) {
  if (!a.low && !a.high) return '';
  const fmt = a.hourly ? hour : k, unit = a.hourly ? ' an hour' : ' a year';
  if (a.low && a.high) return (a.low === a.high ? fmt(a.low) : `${fmt(a.low)} – ${fmt(a.high)}`) + unit;
  return (a.low ? `From ${fmt(a.low)}` : `Up to ${fmt(a.high)}`) + unit;
}
const LISTED = 20;                       // how many more ads of one title a card opens to show
const ICONS = { ring: '<circle cx="12" cy="12" r="8"/>', done: '<path d="M4.5 12.5l5 5L19.5 7"/>', cross: '<path d="M6 6l12 12M18 6L6 18"/>',
  eye: '<path d="M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z"/><circle cx="12" cy="12" r="2.5"/>' };
/* on the start page, the places asked for are those kept with the companies followed */
function placeText(card, s = app.querySelector('.home') ? wanted() : state) {
  const around = S.townsNear(s.w), hit = around ? (card.towns || []).find(id => around.has(id)) : undefined;
  if (hit !== undefined) { const name = townName(S.town(hit)); return card.place.includes(name) ? card.place : `${name} · also ${card.place}`; }
  const codes = placesOf(s).filter(w => w.length === 2 && card.states.includes(w)), code = codes[0];
  if (!code || codes.some(w => card.place.includes(`, ${w.toUpperCase()}`) || card.place.includes(STATES[w]))) return card.place;
  return `${STATES[code]} · also ${card.place}`;
}
/* Saved, applied and hidden belong to one posting; search.js says which is which. */
const postings = card => [card.first || card, ...card.others];
const recordOf = a => kept.jobs.findIndex(j => S.sameAd(j, a));
const appliedAd = a => { const at = recordOf(a); return at >= 0 && kept.jobs[at].stage !== 'Saved'; };
let hiddenSet = null;
const hiddenAd = a => (hiddenSet ||= new Set(kept.hidden)).size > 0 && S.isHiddenAd(hiddenSet, a);
/* a card is hidden when every posting on it is */
const isHidden = card => postings(card).every(hiddenAd);
let showHidden = false;
const onScreen = new Map();   // the cards last drawn, for their buttons
/* A card as this browser shows it: hidden postings (and applied ones, when asked) taken out, one with a record in front,
   so a record never spreads to another posting of the same title. null when nothing of it is left. */
function view(card) {
  const all = postings(card), open = all.filter(a => !hiddenAd(a) && !(kept.noApplied && appliedAd(a)));
  if (!open.length) return null;
  const head = open.find(appliedAd) || open.find(a => recordOf(a) >= 0) || open[0];
  if (head === all[0] && open.length === all.length) return card;
  return { ...card, ...head, key: card.key, first: head, others: open.filter(a => a !== head), states: [...new Set(open.flatMap(a => a.states))], towns: [...new Set(open.flatMap(a => a.towns || []))], remote: open.some(a => a.remote) };
}
const offered = card => !!view(card);
/* The new postings of a card, as a card of their own, or null: "new only" must not open an older posting of the same
   title, however this browser has it on record. */
function newPart(card, isNew) {
  const all = postings(card), [first, ...others] = all.filter(isNew);
  if (!first) return null;
  if (others.length === all.length - 1) return card;
  return { ...card, ...first, key: card.key, first, others, states: [...new Set([first, ...others].flatMap(a => a.states))], towns: [...new Set([first, ...others].flatMap(a => a.towns || []))], remote: [first, ...others].some(a => a.remote) };
}
const shownCards = cards => cards.map(view).filter(Boolean);
/* asks: the skills to name on the card, in a skill search */
function jobCard(card, fresh, why = '', asks = null) {
  const fits = state.o === 'fit' && R ? R.jobFit(me(), card.first || card) : null;
  const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
  const way = S.workMode(card.first || card);              // of the posting the card opens
  const spot = way ? placeText(card).replace(/\bRemote · /, '').replace(/^Remote, US$/, 'US') : placeText(card);
  const money = payText(card), title = `${card.title} at ${card.company}`;
  const at = recordOf(card), stage = at >= 0 ? kept.jobs[at].stage : '', sent = stage && stage !== 'Saved', gone = isHidden(card);
  const total = postings(card).length, sentCount = sent ? postings(card).filter(appliedAd).length : 0;
  onScreen.set(card.key, card);
  /* an application on record is changed in the saved list, so a tap here can never lose it */
  const later = sent && stage !== 'Applied';
  const flag = later ? `<button type="button" class="tool" data-saved aria-pressed="true" aria-label="${esc(stage)}, open your saved jobs: ${esc(title)}">${icon('done')}${esc(stage)}</button>`
    : `<button type="button" class="tool" data-applied aria-pressed="${!!sent}" aria-label="${sent ? 'Undo applied' : 'Mark as applied'}: ${esc(title)}">${icon(sent ? 'done' : 'ring')}${sent && sentCount < total ? `Applied to ${sentCount} of ${total}` : 'Applied'}</button>`;
  const mark = sent ? `data-saved aria-pressed="true" aria-label="In your saved jobs as ${esc(stage)}, open the list: ${esc(title)}"`
    : `data-job="${esc(card.url)}" aria-pressed="${!!stage}" aria-label="${stage ? 'Remove from' : 'Add to'} your saved jobs: ${esc(title)}"`;
  const more = card.others.length - LISTED;
  const others = card.others.slice(0, LISTED).map(o => `<li><a href="${esc(o.url)}" target="_blank" rel="noopener">${esc(o.place)} <span>${dateSaid(o)}${o.before ? ` · earlier date: ${earlierDate(o)}` : ''}${payText(o) ? ` · ${esc(payText(o))}` : ''}</span></a></li>`).join('')
    + (more > 0 ? `<li class="fine">and ${plural(more, 'more ad')}</li>` : '');
  return `<li class="job${gone ? ' gone' : ''}" data-key="${esc(card.key)}">
    <a class="open" href="${esc(card.url)}" target="_blank" rel="noopener">
      <span class="who"><b>${esc(card.company)}</b><span>${fresh ? '<em class="new">New</em> ' : ''}${card.before ? '' : dateSaid(card)}</span></span>${card.before ? `
      <span class="redated">Posted ${ago(card.posted)} · earlier date: ${earlierDate(card)}</span>` : ''}
      ${why || card.team || S.isAgency(card.company) || (fits && fits.grade) ? `<span class="tags">${fits && fits.grade ? `<em class="fit">${fits.grade}</em>` : ''}${why ? `<em class="why">${esc(why)}</em>` : ''}${card.team ? `<em>${card.team === 1 ? 'Manages people' : 'No direct reports'}</em>` : ''}${S.isAgency(card.company) ? '<em class="agency">Staffing agency</em>' : ''}</span>` : ''}
      <span class="title">${esc(card.title)}</span>
      <span class="place">${way ? `<em class="way">${way}</em> ` : ''}${esc(spot)}${card.years ? ` · asks for ${card.years}+ ${card.years === 1 ? 'year' : 'years'}` : ''}</span>
      <span class="money${money ? '' : ' none'}">${money ? `${esc(money)} <small>stated in the ad</small>` : card.source === 3 ? 'Visa filing notice: see the ad for pay' : card.source === 4 ? 'See the ad for pay' : card.source === 5 ? (card.undated ? 'Pay not known: see the ad' : 'Pay not known yet') : 'Pay not listed'}</span>${fits ? fitLine(card.first || card, fits) : asks && asks.length ? `
      <span class="asks"><span class="sr">Skills in this ad: </span>${asks.map(x => (x.searched ? `<b>${esc(x.name)}</b>` : esc(x.name))).join(' · ')}</span>` : ''}
    </a>
    <div class="tools">
      <button type="button" class="tool details" data-details aria-expanded="false" aria-label="Details: ${esc(title)}">Details</button>
      <button type="button" class="tool" data-hide aria-label="${gone ? 'Show again' : 'Hide'}: ${esc(title)}">${icon(gone ? 'eye' : 'cross')}${gone ? 'Unhide' : 'Hide'}</button>
      ${flag}
      <button type="button" class="star" ${mark}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h12v17l-6-4-6 4z"/></svg></button>
    </div>
    ${others ? `<details><summary>${plural(card.others.length, 'more ad')} with this title at ${esc(card.company)}</summary><ul>${others}</ul></details>` : ''}
  </li>`;
}
/* ---------- jobs from a resume ---------- */
/* The file is read here, by resume.js, and never leaves this page. kept.resume holds only what the page shows of it: the titles to
   search, the skills by their ids, the years, and the place. */
let R = null, resumeRead = null;
const resumeReady = () => (resumeRead ||= Promise.all([new Promise((done, fail) => {
  const script = Object.assign(document.createElement('script'), { src: 'resume.js', onload: done, onerror: () => fail(new Error('no resume reader')) });
  document.head.append(script);
}), jobFile('fit.json'), jobFile('suggest.json')]).then(([, fit, suggest]) => { R = window.createResume({ S, roles, meta, fit, suggest }); }).catch(error => { resumeRead = null; throw error; }));
const mySkills = () => (kept.resume ? kept.resume.skills.map(S.skillNumber).filter(n => n !== undefined) : []);
const myTitles = () => (kept.resume ? kept.resume.titles.filter(t => t.on) : []);
/* someone's side of the comparison: a title counts as held when it is one of their past roles, or has the words of a past title */
function me() {
  const held = kept.resume.titles.filter(t => t.held).map((t, i) => ({ ...t, worth: Math.max(.6, 1 - .13 * i), words: S.words(t.title) }));      // latest first
  return { skills: mySkills(), years: kept.resume.years, held: title => { const have = S.words(title), like = held.find(t => (t.role ? roles.belongs(t.role, title) : t.words.every(w => have.includes(w)))); return like ? like.worth : 0; } };
}
const inOrder = cards => (state.o === 'fit' && R && kept.resume ? R.byFit(cards, me()) : S.arrange(cards, state.o));
const FIT_NOTE = '<p class="fine">Best fit goes by the skills an ad names, the years it asks for and the titles you have held. A program compares words: it does not read your resume the way a person does, so look past the first few.</p>';
function fitLine(ad, f) {
  const names = list => list.slice(0, 5).map(S.skillByNumber).map(esc).join(', ') + (list.length > 5 ? ` and ${list.length - 5} more` : '');
  const all = f.have.length + f.miss.length;
  const skills = !all ? (ad.source === 5 ? (ad.undated ? 'Skills not known: see the ad' : 'Skills not known yet') : 'The ad names no skill Bearings tracks')
    : `${all === 1 ? (f.have.length ? 'You have the 1 skill it names' : 'It names 1 skill') : `You have ${f.have.length} of ${all} skills it names`}${f.have.length ? `: <b>${names(f.have)}</b>` : ''}${f.miss.length ? ` · Not on your resume: ${names(f.miss)}` : ''}`;
  return `
      <span class="asks fits">${skills}${f.short ? ` · Asks for ${ad.years}+ years, you have ${kept.resume.years}` : ''}</span>`;
}
const resumeLink = () => `<p class="fromcv"><button type="button" class="ghost" data-resume>${kept.resume ? 'Jobs that fit your resume' : 'Or get jobs from your resume'}</button></p>`;
const resumePage = () => `<div class="solo"><section class="panel cv"><h1 tabindex="-1">Jobs from your resume</h1>
    <p>Add your resume. Bearings finds the titles to search and puts the jobs that fit you best first.</p>
    <p class="fine"><b>It stays on this device.</b> Your resume is read inside your browser and is not uploaded anywhere. Only what is listed below it is kept, in this browser.</p>
    <label class="drop"><input type="file" id="cvfile" class="sr" accept=".pdf,.docx,.txt,application/pdf,text/plain"><span class="primary">${kept.resume ? 'Choose another file' : 'Choose a file'}</span><span class="fine">PDF, Word or text${matchMedia('(pointer: fine)').matches ? ', or drop it here' : ''}</span></label>
    <details class="paste"><summary>Or paste the text</summary><textarea id="cvtext" rows="8" aria-label="The text of your resume"></textarea><button type="button" class="ghost" id="cvread">Read it</button></details>
    <p id="cvnote" role="status"></p></section>
  <div id="cvfound"></div></div>`;
function foundPanel() {
  const { titles, skills, years } = kept.resume, on = myTitles().length;
  const chip = (t, i) => `<button type="button" class="chip cvtitle${t.on ? ' on' : ''}" data-cvtitle="${i}" aria-pressed="${!!t.on}">${t.on ? '✓ ' : '+ '}${esc(t.title)}${t.jobs ? ` <small>${num(t.jobs)}</small>` : ''}</button>`;
  const held = titles.map((t, i) => [t, i]).filter(([t]) => t.held || t.added), also = titles.map((t, i) => [t, i]).filter(([t]) => !t.held && !t.added);
  return `<section class="panel cv"><h2>What it found</h2>
    <p class="lab">Titles to search <small>tap to add or take out</small></p>
    ${held.length ? `<div class="toggles">${held.map(([t, i]) => chip(t, i)).join('')}</div>` : '<p class="fine">No past title that Bearings has jobs for. Pick from the ones below, or add your own.</p>'}
    ${also.length ? `<p class="fine">Your skills also point to:</p><div class="toggles">${also.map(([t, i]) => chip(t, i)).join('')}</div>` : ''}
    <form class="cvadd" data-kind="title"><input type="text" maxlength="60" placeholder="Add a title" aria-label="Add a title" autocapitalize="words" autocomplete="off"><button type="submit" class="ghost">Add</button></form>
    <p class="lab">Your skills (${skills.length}) <small>tap to take out</small></p>
    <div class="toggles">${skills.map(id => `<button type="button" class="chip on cvskill" data-cvskill="${id}" aria-label="Take out ${esc(S.skillName(id))}">${esc(S.skillName(id))} <span aria-hidden="true">×</span></button>`).join('')}</div>
    <form class="cvadd" data-kind="skill"><input type="text" maxlength="60" list="cvskills" placeholder="Add a skill" aria-label="Add a skill" autocomplete="off"><button type="submit" class="ghost">Add</button></form>
    <datalist id="cvskills">${meta.skills.filter(x => !skills.includes(x.id)).map(x => `<option value="${esc(x.name)}">`).join('')}</datalist>
    <form class="find big cvgo"><label class="field cvyears"><span class="lbl">Years of experience</span><input type="number" id="cvyears" min="0" max="50" inputmode="numeric" value="${years ?? ''}" placeholder="e.g. 5"></label>
      <div class="field where">${whereBox(kept.resume.where || kept.where, true)}</div>
      <button type="submit" class="primary wide"${on ? '' : ' disabled'}>${on ? 'Show jobs that fit' : 'Pick a title first'}</button></form>
    <p class="fine"><button type="button" class="link" id="cvforget">Forget my resume</button></p></section>`;
}
/* what was read, as the page keeps it */
function foundIn(read) {
  const held = [], seen = new Set();
  for (const title of read.held) {
    const t = R.searchable(title), key = t && t.title.toLowerCase();
    if (t && !seen.has(key)) { seen.add(key); held.push({ ...t, held: true, on: held.length < 5 }); }
  }
  const also = R.alsoFits(read.skills, held.map(t => t.role).filter(Boolean)).map(t => ({ title: t.title, role: t.role, jobs: t.jobs, on: false }));
  for (const t of also.slice(0, Math.max(0, 2 - held.length))) t.on = true;          // little to go by in the past titles: the skills lead
  const [town] = read.place && S.knowsTowns() ? S.findTowns(`${read.place.name}, ${read.place.state}`) : [];
  const where = town && town.state === read.place.state && town.name.toLowerCase() === read.place.name.toLowerCase() ? asTown(town.state, town.name) : read.place ? read.place.state : '';
  return { titles: [...held.slice(0, 8), ...also], skills: read.skills.map(n => meta.skills[n].id), years: read.years, where, day: iso(new Date()) };
}
function wireResume() {
  const mine = token, note = app.querySelector('#cvnote'), found = app.querySelector('#cvfound'), drop = app.querySelector('.drop');
  const say = (text, bad = false) => { note.textContent = text; note.classList.toggle('bad', bad); };
  const draw = focus => {
    found.innerHTML = kept.resume ? foundPanel() : '';
    if (!kept.resume) return;
    const form = found.querySelector('.cvgo'), years = found.querySelector('#cvyears');
    wireWhere(form);
    form.w.addEventListener('change', () => { kept.resume.where = form.w.value; keep(); });
    years.addEventListener('input', () => { const n = parseInt(years.value, 10); kept.resume.years = n >= 0 && n <= 50 ? n : null; keep(); });
    form.addEventListener('submit', event => {
      event.preventDefault();
      const [first, ...rest] = myTitles().map(t => t.title).slice(0, MORE.titles), w = form.w.value;
      if (!first) return;
      if (w !== 'remote') kept.where = w;
      keep(); go({ ...FRESH, q: first, a: rest.join('|'), w, o: 'fit', t: 'jobs' }, { top: true, focus: 'h1' });
    });
    for (const add of found.querySelectorAll('.cvadd')) add.addEventListener('submit', event => {
      event.preventDefault();
      const input = add.querySelector('input'), text = input.value.trim().replace(/\|/g, ' '), kind = add.dataset.kind;
      if (!text) return;
      if (kind === 'title') {
        const was = kept.resume.titles.find(t => sameTitle(t.title, text)), known = R.searchable(text);
        if (was) was.on = true; else kept.resume.titles.unshift({ title: titled(text), role: '', jobs: known && sameTitle(known.title, text) ? known.jobs : 0, added: true, on: true });
      } else {
        const ids = S.readSkills(text).found.filter(id => !kept.resume.skills.includes(id));
        if (!ids.length) return void (input.value = '', input.placeholder = 'Not a skill Bearings tracks');
        kept.resume.skills.unshift(...ids);
      }
      keep(); draw(`.cvadd[data-kind="${kind}"] input`);
    });
    if (focus) found.querySelector(focus)?.focus({ preventScroll: true });
  };
  found.addEventListener('click', event => {
    const title = event.target.closest('.cvtitle'), skill = event.target.closest('.cvskill');
    if (title) {
      const t = kept.resume.titles[Number(title.dataset.cvtitle)];
      if (!t.on && myTitles().length >= MORE.titles) return;
      t.on = !t.on; keep(); draw(`[data-cvtitle="${title.dataset.cvtitle}"]`);
    } else if (skill) { kept.resume.skills = kept.resume.skills.filter(id => id !== skill.dataset.cvskill); keep(); draw('[data-cvskill]'); }
    else if (event.target.closest('#cvforget')) { delete kept.resume; keep(); render({ top: true, focus: 'h1' }); }
  });
  const use = async words => {
    say('Reading…');
    try {
      await Promise.all([resumeReady(), townsReady().catch(() => {})]);
      const text = await words();
      const read = R.parse(text);
      if (mine !== token) return;
      if (read.words < 40 && !read.skills.length && !read.held.length) return say('There was too little in that to go by. Try another file, or paste the text.', true);
      kept.resume = foundIn(read); keep(); draw();
      say(read.skills.length || kept.resume.titles.length ? 'Done. Check what it found, then show the jobs.' : 'It found no title or skill it knows. Add some yourself below.');
      found.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    } catch (error) { if (mine === token) say(/^(?:That|PDFs|Use)/.test(error.message) ? error.message : 'That could not be read just now. Try again, or paste the text.', true); }
  };
  const file = f => f && use(() => window.resumeText.fromFile(f, meta.pdf ? new URL('data/jobs/', document.baseURI).href : ''));
  const input = app.querySelector('#cvfile');
  input.addEventListener('change', () => { file(input.files[0]); input.value = ''; });
  for (const name of ['dragenter', 'dragover']) drop.addEventListener(name, event => { event.preventDefault(); drop.classList.add('over'); });
  for (const name of ['dragleave', 'drop']) drop.addEventListener(name, event => { event.preventDefault(); drop.classList.remove('over'); });
  drop.addEventListener('drop', event => file(event.dataTransfer.files[0]));
  app.querySelector('#cvread').addEventListener('click', () => { const text = app.querySelector('#cvtext').value; if (text.trim()) use(async () => text); });
  if (kept.resume) Promise.all([resumeReady(), townsReady().catch(() => {})]).then(() => { if (mine === token) draw(); }).catch(() => say('The resume reader did not load. Check your connection and try again.', true));
}
/* ---------- what the Details button opens ---------- */
const DEGREES = { h: 'High school diploma', a: 'Associate degree', b: 'Bachelor’s degree', m: 'Master’s degree', p: 'Doctorate', j: 'Law degree' };
const CLEARANCES = { t: 'Top secret', s: 'Secret', p: 'Public trust', c: 'Security clearance' };
const KINDS = { p: 'Part time', c: 'Contract', t: 'Temporary' };
/* what the ad says, as [name, words]. f: the codes written by scripts/facts.py */
function factRows(ad, f) {
  const spots = (ad.towns || []).length > 1 && S.knowsTowns() ? ad.towns.map(id => townName(S.town(id))) : [];
  return [['Type', KINDS[f.k]], ['Experience', ad.years && `${ad.years}+ ${ad.years === 1 ? 'year' : 'years'}`],
    ['Education', f.d && (DEGREES[f.d] && `${DEGREES[f.d]}${'ha'.includes(f.d) ? ', at the least' : ''}` || `${DEGREES[f.d.toLowerCase()]} preferred, not required`)],
    ['Skills named', ad.skills.length && ad.skills.map(S.skillByNumber).join(', ')], ['In the office', f.o && `${plural(f.o, 'day')} a week`], ['Travel', f.t && `Up to ${f.t}%`],
    ['Team', ad.team && (ad.team === 1 ? 'Manages people' : 'No direct reports')], ['Visa', f.v && (f.v === 'n' ? 'Will not sponsor' : 'Can sponsor')], ['Citizenship', f.u && 'US citizens only'],
    ['Industry', S.industriesOf(ad).filter(x => x.bit).map(x => x.label).join(', ')],
    ['Clearance', f.s && `${CLEARANCES[f.s[0]]}${f.s[1] ? ', or able to get it' : ''}`], ['Places', spots.length > 1 && (spots.length > 12 ? `${spots.slice(0, 12).join(' · ')} and ${spots.length - 12} more` : spots.join(' · '))]].filter(row => row[1]);
}
/* Some hiring systems let any page read a posting from them. The text comes from the employer when asked for; none is kept here. */
const TEXTS = [
  [/^https:\/\/(?:job-)?boards\.greenhouse\.io\/([^/?]+)\/jobs\/(\d+)/, m => `https://boards-api.greenhouse.io/v1/boards/${m[1]}/jobs/${m[2]}`, got => new DOMParser().parseFromString(got.content || '', 'text/html').body.textContent],
  [/^https:\/\/jobs\.lever\.co\/([^/?]+)\/([\w-]{36})/, m => `https://api.lever.co/v0/postings/${m[1]}/${m[2]}`, got => [got.description, ...(got.lists || []).map(l => `<h4>${esc(l.text || '')}</h4><ul>${l.content || ''}</ul>`), got.additional].join('')],
  [/^https:\/\/jobs\.smartrecruiters\.com\/([^/?]+)\/(\d+)/, m => `https://api.smartrecruiters.com/v1/companies/${m[1]}/postings/${m[2]}`,
    got => ['jobDescription', 'qualifications', 'additionalInformation', 'companyDescription'].map(key => got.jobAd.sections[key]).filter(x => x && x.text).map(x => `<h4>${esc(x.title || '')}</h4>${x.text}`).join('')],
  [/^https:\/\/jobs\.ashbyhq\.com\/([^/?]+)\/([\w-]{36})/, m => `https://api.ashbyhq.com/posting-api/job-board/${m[1]}`, (got, m) => (got.jobs.find(j => j.id === m[2]) || {}).descriptionHtml || ''],
];
const KEPT_TAGS = { P: 'p', DIV: 'p', UL: 'ul', OL: 'ol', LI: 'li', BR: 'br', B: 'b', STRONG: 'b', H1: 'h4', H2: 'h4', H3: 'h4', H4: 'h4', H5: 'h4', H6: 'h4' };
/* an employer's text as plain paragraphs and lists: only the words and these tags are carried over, never its own markup */
function cleaned(html) {
  const out = document.createDocumentFragment();
  const walk = (from, to) => {
    for (const node of from.childNodes) {
      if (node.nodeType === 3) to.append(node.textContent.replace(/\s+/g, ' '));
      else if (node.nodeType === 1 && !/^(?:SCRIPT|STYLE|IFRAME|OBJECT|SVG|IMG|FORM|TEMPLATE|NOSCRIPT)$/i.test(node.tagName)) {
        const tag = KEPT_TAGS[node.tagName], block = tag && tag !== 'b' && tag !== 'br' && tag !== 'li' && to.nodeName === 'P';
        if (!tag || block) walk(node, to);
        else { const made = document.createElement(tag); walk(node, made); if (tag === 'br' || made.textContent.trim()) to.append(made); }
      }
    }
  };
  walk(new DOMParser().parseFromString(html, 'text/html').body, out);
  return out;
}
async function fullText(url) {
  for (const [form, from, read] of TEXTS) {
    const m = url.match(form);
    if (m) return cleaned(read(await json(from(m)), m));
  }
  return null;
}
async function openDetails(item, button) {
  const card = onScreen.get(item.dataset.key), ad = card.first || card, old = item.querySelector('.adfacts');
  button.setAttribute('aria-expanded', String(!old));
  if (old) return void old.remove();
  const box = document.createElement('div'), link = `<a href="${esc(ad.url)}" target="_blank" rel="noopener">Open the ad</a>`, live = TEXTS.some(([form]) => form.test(ad.url));
  box.className = 'adfacts'; box.innerHTML = '<p class="fine">Reading…</p>';
  item.querySelector('.tools').after(box);
  const [shard] = await Promise.all([jobFile(`d/${parseInt(S.stamp(ad.url), 16) % meta.detail_files}.json`).catch(() => ({})), ad.towns && ad.towns.length > 1 ? townsReady().catch(() => {}) : null]);
  const facts = shard[`${S.stamp(ad.url)}${[...ad.url].length}`] || {}, rows = factRows(ad, facts);
  const late = facts.n ? live ? '' : ad.undated ? '' : '<p>Bearings has this ad’s title and place but not its text. That usually comes a few days later, so look in the ad for now.</p>' : '<p>The ad gives none of the facts looked for: degree, years, skills, office days, travel, visa or clearance.</p>';
  box.innerHTML = `${rows.length ? `<dl>${rows.map(([name, text]) => `<div><dt>${name}</dt><dd>${esc(text)}</dd></div>`).join('')}</dl>${facts.n ? '' : '<p class="fine">Picked out of the ad by a program. What it does not say is not shown, so check the ad.</p>'}` : ''}${facts.n || !rows.length ? late : ''}
    ${live ? '<div class="adtext"><p class="fine">Loading the full description…</p></div>' : `<p>${ad.undated && facts.n ? 'This employer’s system gives Bearings only the title and place, with no pay, text or posting date.' : 'This employer’s hiring system does not let other sites show the full description.'} ${link}</p>`}`;
  if (!live) return;
  const at = box.querySelector('.adtext');
  try {
    const text = await fullText(ad.url);
    if (!text || !text.textContent.trim()) throw new Error('no text');
    at.replaceChildren(text); at.classList.add('short');
    const all = document.createElement('button');
    all.type = 'button'; all.className = 'link'; all.textContent = 'Show the full description';
    all.addEventListener('click', () => { const short = at.classList.toggle('short'); all.textContent = short ? 'Show the full description' : 'Show less'; if (short) box.scrollIntoView({ block: 'nearest' }); });
    at.after(all);
  } catch { at.innerHTML = `<p>The full description did not load. The job may have been taken down. ${link}</p>`; }
}
const tone = pct => (Math.abs(pct) < 3 ? 'flat' : pct > 0 ? 'up' : 'down');
const change = pct => (pct == null ? '–' : `<span class="chg ${tone(pct)}">${pct > 0.5 ? '▲' : pct < -0.5 ? '▼' : '■'} ${Math.abs(pct) < 0.5 ? '' : pct > 0 ? '+' : '−'}${Math.abs(pct).toFixed(0)}%</span>`);

/* ---------- home ---------- */
const EXAMPLES = ['Data Analyst', 'Accountant', 'Recruiter'];
const SKILL_EXAMPLES = ['sql', 'excel', 'salesforce'];
const PRESETS = ['sql,tableau'];  // a common pair, searched in one tap
/* a watched search keeps every filter but the days: what it looks for is always what came since the last look */
const WATCHED = ['q', 'k', 'w', 'p', 'x', 'l', 'c', 'u', 'r', 'b', 'j', 'm', 'a', 's', 'i'];
/* searches saved before the pay figure meant where a range starts keep the meaning they were saved with. They also
   saved the level that was on screen; only one picked from the list is kept. */
for (const old of kept.searches) if (old.x === undefined) {
  old.x = old.p && !old.s ? 1 : 0;
  delete old.s;
  if (old.l === 'any' && !S.parse(old.q).level) old.l = '';
  keep();
}
/* "Early and mid" and "Senior and lead" were each one level: what was saved with them still takes in both */
if (kept.split !== 1) {
  for (const old of [...kept.searches, kept.mine]) if (old && old.l) old.l = old.l.split(',').flatMap(l => ({ mid: ['early', 'mid', 'unsaid'], senior: ['senior', 'lead'] })[l] || [l]).join(',');
  kept.split = 1; keep();
}
const complete = s => ({ ...DEFAULTS, ...Object.fromEntries([...WATCHED, 'f'].filter(key => s[key] !== undefined).map(key => [key, s[key]])) });
const savedKey = s => WATCHED.map(key => (key === 'w' ? tidyPlaces(complete(s).w) : complete(s)[key])).join('|').toLowerCase();
const watching = saved => { const s = complete(saved); return { where: s.w, days: s.d, pay: s.p, floor: !s.x, unlisted: !!s.u, level: S.levelOf(s.l, s.k ? null : understood(s)), companies: firmsOf(s), skills: mustOf(s).map(S.skillNumber), industries: s.i, withRemote: !!s.r, noAgencies: kept.noAgencies, noTeams: !!s.m }; };
const inRole = role => a => !role || (role === 'other' ? !a.role : a.role === role);
/* the ads a watched search counts: for skills, those of the role picked; for a title, the titles it asks for, or
   every title found when broader ones were asked for */
function watchedAds(saved, list) {
  const s = complete(saved), all = S.filter(list, watching(saved));
  if (s.k) return all.filter(inRole(s.j));
  if (s.b) return all;
  const parsed = understood(s), counts = S.counts(parsed, !!(s.l || parsed.level));
  return all.filter(a => counts(a.title));
}
const shortDay = text => new Date(text + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const sinceText = since => (since ? `since ${shortDay(since)}` : 'since your last visit');
/* The day of the last look before today. What is new is counted from it, all of today: a second look the same day
   finds the same jobs new. */
const sinceOf = saved => (saved.day === iso(new Date()) ? saved.since : saved.day);
function newIn(saved, list) {
  const since = sinceOf(saved);
  return { ads: watchedAds(saved, list).filter(S.postedSince(since)), since };
}
const loadSaved = async s => (await readyFor(complete(s).w), s.k ? loadSkills(S.chosenSkills(s.k)) : load(understood(complete(s)), s.w, firmsOf(s)));
async function newSince(saved) {
  const { plan, list } = await loadSaved(saved);
  const { ads, since } = newIn(saved, list);
  return { n: S.group(ads).length, since, more: plan.partial };
}
const levelName = id => either(id.split(',').map(one => S.LEVEL_GROUPS.find(g => g.id === one).label.toLowerCase()));
const industryText = ids => either(S.industryList(ids).map(x => x.label));
const levelAs = id => (id === 'intern' ? 'internship' : levelName(id));     // as in "internship ads"
const postedIn = d => (d === 1 ? 'posted today or yesterday' : `past ${d} days`);
const roleName = id => (id === 'other' ? 'other titles' : roles.by[id].name);
const shortPlace = w => (w === 'all' ? 'All US' : w.split(',').map(x => (x.length === 2 ? x.toUpperCase() : isTown(x) ? placesText(x) : 'Remote')).join(', '));
const label = s => { const v = complete(s); return `${v.k ? `${skillsText(S.chosenSkills(v.k))}${v.j ? `, ${roleName(v.j)}` : ''}` : titlesOf(v).map(titled).join(' or ') || 'Any job'}${v.c ? ` at ${firmsText(v)}` : ''} · ${shortPlace(v.w)}${v.s ? `, mentions ${skillsText(mustOf(v))}` : ''}${v.i ? `, ${industryText(v.i)}` : ''}${v.p ? `, ${k(v.p)}+` : ''}${v.l && v.l !== 'any' ? `, ${levelName(v.l)}` : v.l && !v.k && understood(v).level ? ', all levels' : ''}${v.r ? ', with remote' : ''}${v.b ? ', with related titles' : ''}${kept.noAgencies ? ', staffing hidden' : ''}`; };
function savedSearches() {
  if (!kept.searches.length) return '';
  return `<section class="panel digest"><h2>Your watched searches</h2><ul class="watch">${kept.searches.map((s, i) => `<li>
    <a href="${esc(address(complete(s)))}" data-go="${i}"><span class="what"><b>${esc(label(s))}</b><span data-new="${i}">Checking…</span></span><span class="chev" aria-hidden="true">›</span></a>
    <div class="acts"><button type="button" data-remind="${i}" aria-label="Weekly reminder for ${esc(label(s))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6h14v14H5zM5 10h14M9 3v4M15 3v4"/></svg>Weekly reminder</button>
    <button type="button" data-drop="${i}" aria-label="Remove ${esc(label(s))} from your watched searches">Remove</button></div></li>`).join('')}</ul></section>`;
}
const STAGES = ['Saved', 'Applied', 'Interviewing', 'Offer', 'Closed'];
const STARTED = [['bookmarked', 'Bookmarked'], ['applied', 'Applied'], ['hidden', 'Hidden']];
let savedTab = '';                                  // '' opens the first tab that holds anything
function savedJobs() {
  const rows = kept.jobs.map((j, i) => [j, i]);
  const held = { bookmarked: rows.filter(([j]) => j.stage === 'Saved'), applied: rows.filter(([j]) => j.stage !== 'Saved'), hidden: kept.hiddenJobs };
  /* jobs hidden before their details were kept are still hidden, and can only be brought back all together */
  const unnamed = kept.hidden.filter(id => !kept.hiddenJobs.some(j => j.ids.includes(id))).length;
  if (!kept.jobs.length && !kept.hiddenJobs.length && !unnamed) return '';
  const tab = held[savedTab] ? savedTab : (STARTED.find(([id]) => held[id].length) || ['hidden'])[0];
  const line = j => `<a href="${esc(j.url)}" target="_blank" rel="noopener"><b>${esc(j.title)}</b><span>${esc(j.company)} · ${esc(j.place)}${j.money ? ` · ${esc(j.money)}` : ''}</span></a>`;
  const items = tab === 'hidden'
    ? held.hidden.map((j, i) => `<li>${line(j)}<button type="button" class="link" data-unhide="${i}" aria-label="Show ${esc(j.title)} again">Show again</button></li>`).join('')
    : held[tab].map(([j, i]) => `<li>${line(j)}
    <select data-stage="${i}" aria-label="Where you are with ${esc(j.title)}">${STAGES.map(s => `<option${s === j.stage ? ' selected' : ''}>${s}</option>`).join('')}</select>
    <button type="button" class="drop" data-unsave="${i}" aria-label="Remove ${esc(j.title)}">×</button></li>`).join('');
  const none = { bookmarked: 'Nothing bookmarked. Tap the bookmark on a job to keep it here.', applied: 'Nothing marked applied yet.', hidden: unnamed ? '' : 'Nothing hidden.' };
  return `<section class="panel" id="myjobs"><h2>Your saved jobs</h2>
    <div class="seg" role="group" aria-label="Saved jobs">${STARTED.map(([id, text]) => `<button type="button" data-savedtab="${id}" aria-pressed="${id === tab}">${text}${held[id].length ? ` (${num(held[id].length)})` : ''}</button>`).join('')}</div>
    ${items ? `<ul class="tracker">${items}</ul>` : none[tab] ? `<p class="fine">${none[tab]}</p>` : ''}
    ${tab === 'hidden' && unnamed ? `<p class="fine">Some jobs hidden earlier were kept without their details. <button type="button" class="link" data-unhideall>Show all hidden jobs again</button></p>` : ''}
    <p class="fine">Kept only in this browser.</p></section>`;
}
/* ---------- companies someone follows ---------- */
const FITS = ['q', 'a', 's', 'w', 'd', 'l', 'p', 'x', 'u', 'r', 'm', 'i', 'b'];      // the filters kept with them
/* What is new is counted from the last day they were looked at, the same rule as a watched search. */
const sinceMine = () => (kept.mineLook && kept.mineLook.day === iso(new Date()) ? kept.mineLook.since : kept.mineLook && kept.mineLook.day);
function seenMine() {
  const today = iso(new Date());
  if (!kept.mineLook || kept.mineLook.day !== today) { kept.mineLook = { since: kept.mineLook && kept.mineLook.day, day: today }; keep(); }
}
const wanted = () => ({ ...DEFAULTS, ...kept.mine, f: 1 });
const wantedText = s => [titlesOf(s).map(titled).join(' or '), s.l && s.l !== 'any' ? levelName(s.l) : '', s.s && `mentions ${skillsText(mustOf(s))}`, s.i && industryText(s.i), s.w !== 'all' && where(s.w), s.r && 'with US remote', s.p && `${k(s.p)}+`, s.d < 30 && postedIn(s.d)].filter(Boolean).join(' · ');
const followForm = big => `<form class="follow" autocomplete="off"><div class="field"><label for="firmq"${big ? '' : ' class="sr"'}>Follow a company</label>
  <input id="firmq" type="search" placeholder="e.g. Ramp" maxlength="80" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="firmhints" enterkeyhint="done"><ul id="firmhints" class="hints" role="listbox" hidden></ul></div>
  <button type="submit" class="ghost">＋ Follow</button></form>`;
let firmsOpen = false;                              // stays open while names are being added or taken out
/* open: the list of names is shown, not folded under the jobs */
function firmsPanel(open = false) {
  if (!kept.firms.length) return `<section class="panel mine"><h2>Follow companies you like</h2>
    <p>Add the ones you want to work for. Each time you open Bearings, their newest jobs that fit you are right here.</p>${followForm()}<p class="fine" id="follownote" role="status">No account. Kept only in this browser.</p></section>`;
  const s = wanted(), fits = wantedText(s);
  return `<section class="panel mine"><h2>At companies you follow</h2>
    <p class="fine">${fits ? `Looking for: <b>${esc(fits)}</b>` : 'Showing every job. Pick the titles, levels and skills you want once, and only those show here.'} <button type="button" class="link" data-mine>${fits ? 'Change' : 'Set what you want'}</button></p>
    <div id="mine" aria-live="polite"><p class="fine">Checking…</p></div>
    <details class="firmlist"${open || firmsOpen ? ' open' : ''}><summary>${plural(kept.firms.length, 'company', 'companies')}: ${esc(kept.firms.slice(0, 3).map(x => x.name).join(', '))}${kept.firms.length > 3 ? ` and ${kept.firms.length - 3} more` : ''} · edit</summary>
      <ul class="tracker">${kept.firms.map(x => `<li><a href="${esc(address({ ...DEFAULTS, c: x.name }))}" data-firmgo="${esc(x.name)}"><b>${esc(x.name)}</b><span data-firmn="${esc(x.name)}">…</span></a><button type="button" class="drop" data-follow="${esc(x.name)}" aria-label="Stop following ${esc(x.name)}">×</button></li>`).join('')}</ul>
      ${followForm(true)}<p class="fine" id="follownote" role="status">Kept only in this browser. The jobs are updated once a day.</p></details></section>`;
}
async function wireMine() {
  wireFollow();
  const at = app.querySelector('#mine');
  if (!at) return;
  const mine = token, s = wanted(), names = firmsOf(s), parsed = understood(s);
  try {
    const [all, found] = await Promise.all([firmAds(names), load(parsed, s.w, names)]);
    if (mine !== token) return;
    const args = watching(s), takes = S.counts(parsed, !!(s.l || parsed.level)), since = sinceMine(), isNew = S.postedSince(since);
    const cards = shownCards(S.group(S.filter(found.list, args)).filter(c => s.b || takes(c.title)));
    const fresh = cards.map(c => newPart(c, isNew)).filter(Boolean), rest = cards.filter(c => !fresh.some(f => f.key === c.key));
    const first = [...S.arrange(fresh, 'new'), ...S.arrange(rest, 'new')].slice(0, 4), fits = wantedText(s);
    const often = S.skillTally(cards);
    at.innerHTML = cards.length ? `<p class="sub">${fresh.length ? `<b class="hot">${num(fresh.length)} new ${sinceText(since)}</b> · ` : ''}<b>${num(cards.length)}</b> ${fits ? (cards.length === 1 ? 'job fits' : 'jobs fit') : cards.length === 1 ? 'job' : 'jobs'}</p>
      <ul class="jobs">${first.map(card => jobCard(card, isNew(card), '', S.preview(card, mustOf(s), often))).join('')}</ul>
      ${cards.length > first.length ? `<button type="button" class="primary wide" data-mine>See all ${num(cards.length)}</button>` : ''}`
      : `<p>${fits ? 'Nothing at these companies fits right now. New jobs are checked for every day.' : 'None of these companies has an office job here right now. They are checked every day.'}</p>`;
    const open = S.group(S.filter(all, { where: 'all', days: 30, pay: 0, level: 'any' })), by = new Map(S.companies(open, Infinity).map(e => [e.company, e.jobs]));
    const gaps = names.some(name => !by.has(name)) ? (await jobFile('firms.json').catch(() => null)) : null;
    app.querySelectorAll('[data-firmn]').forEach(el => { const n = by.get(el.dataset.firmn); el.textContent = n ? plural(n, 'job') : whyNone(el.dataset.firmn, gaps); });
    seenMine();
  } catch { if (mine === token) at.innerHTML = '<p>Those jobs did not load. Check your connection and open the page again.</p>'; }
}
/* why a company shows nothing: its ads carry no date, or it is not in the source at all */
const inGroup = (gaps, group, name) => !!gaps && gaps.majors[group].some(x => S.plainName(x) === S.plainName(name));
const downSince = gaps => new Date(`${gaps.down.since}T12:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
/* its hiring site went down with iCIMS. True to say after it is back too, until its jobs arrive and the daily build drops it */
const downSaid = gaps => `Its hiring site went down on ${downSince(gaps)}. It runs on iCIMS, a hiring system many companies use, which went offline that day after a security incident. Its jobs should return here once its site is back.`;
const whyNone = (name, gaps) => (gaps && S.downFirm(gaps.down, name) ? `Its hiring site went down on ${downSince(gaps)}` : inGroup(gaps, 'undated', name) ? 'In the data, but with no office job here right now' : 'No office job here right now');
function wireFollow() {
  const form = app.querySelector('form.follow');
  if (!form) return;
  const input = form.querySelector('input'), list = form.querySelector('.hints'), note = app.querySelector('#follownote');
  let latest = 0;
  const show = html => { list.innerHTML = html; list.hidden = !html; input.setAttribute('aria-expanded', String(!!html)); };
  const add = name => { follow(name); firmsOpen = true; render(); };
  input.addEventListener('input', async () => {
    const turn = ++latest, found = await firmHints(input.value, 6);
    if (turn === latest && document.activeElement === input) show(found.map((f, i) => firmOption(f, `f${i}`)).join(''));
  });
  list.addEventListener('pointerdown', event => { const li = event.target.closest('li[data-firm]'); if (li) { event.preventDefault(); add(li.dataset.firm); } });
  input.addEventListener('blur', () => show(''));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text) return input.focus();
    const [found, gaps] = await Promise.all([firmHints(text, 5), jobFile('firms.json').catch(() => null)]);
    if (found[0] && found[0].plain === S.plainName(text)) return add(found[0].name);
    const down = gaps && S.downFirm(gaps.down, text), known = down || inGroup(gaps, 'undated', text) || inGroup(gaps, 'missing', text);
    /* several could be meant, or none of them: "Google" is not "Google Operations Center" */
    if (found.length && !known) { input.focus(); return show(found.map((f, i) => firmOption(f, `f${i}`)).join('') + `<li role="option" aria-selected="false" data-firm="${esc(text)}">None of these: follow “${esc(text)}”</li>`); }
    /* not here today: kept under the name typed, and it shows up by itself if its jobs ever arrive */
    follow(down ? down.as : text); firmsOpen = true; render();
    const say = app.querySelector('#follownote');
    if (say) say.innerHTML = down ? `<b>${esc(down.name)} has no jobs here right now.</b> ${downSaid(gaps)} You are following it, so you will see them.` : `<b>${esc(text)} ${inGroup(gaps, 'undated', text) ? 'has no office job here right now' : 'is not in the data right now'}.</b> You are following it, and its jobs will show here if they arrive.`;
  });
}
/* which companies are in the data, the large ones that are not, and the whole list to download */
const companiesPage = () => `<div class="solo"><section class="panel"><h1 tabindex="-1">Companies in Bearings</h1>
    <p><b>${num(meta.employers)}</b> employers have an office job here. The list is made again every day.</p>
    <div class="field"><label for="firmfind">Is a company here?</label><input id="firmfind" type="search" placeholder="e.g. Fidelity" maxlength="80" autocomplete="off"></div>
    <div id="firmfound" role="status"></div>
    <p><a class="more" href="data/jobs/companies.csv?v=${meta.built}" download="bearings-companies.csv">Download the full list (opens in Excel)</a></p></section>
  <div id="firmreport"><section class="panel"><p class="fine">Loading…</p></section></div></div>`;
async function wireCompanies() {
  const mine = token, input = app.querySelector('#firmfind'), found = app.querySelector('#firmfound');
  const row = (name, n) => `<li><a href="${esc(address({ ...DEFAULTS, c: name }))}" data-firmgo="${esc(name)}"><b>${esc(name)}</b><span>${plural(n, 'job')}</span></a>${followButton(name)}</li>`;
  const data = jobFile('firms.json');
  let latest = 0;
  input.addEventListener('input', async () => {
    const turn = ++latest, text = input.value.trim();
    if (text.length < 2) return void (found.innerHTML = '');
    const [hits, gaps] = await Promise.all([firmHints(text, 8), data.catch(() => null)]);
    if (turn !== latest) return;
    const near = g => (gaps ? gaps.majors[g].filter(x => S.plainName(x).startsWith(S.plainName(text))) : []), undated = near('undated'), down = gaps && !hits.some(f => f.plain === S.plainName(text)) ? S.downFirm(gaps.down, text, 0) : null, missing = near('missing').filter(x => !gaps || !S.downFirm(gaps.down, x));
    found.innerHTML = `${down ? `<p><b>${esc(down.name)}</b> has no jobs here right now. ${downSaid(gaps)} ${followButton(down.as)}</p>` : ''}${hits.length ? `<ul class="tracker firms">${hits.map(f => row(f.name, f.n)).join('')}</ul>` : ''}
      ${undated.length ? `<p><b>${esc(undated.join(', '))}</b>: in the data, but no office job fits here today.</p>` : ''}${missing.length ? `<p><b>${esc(missing.join(', '))}</b>: not in the data today.</p>` : ''}
      ${hits.length || down || undated.length || missing.length || text.length < 3 ? '' : `<p>No match for “${esc(text)}”. It may have no office job from the last ${meta.days} days, post under another name, or use a hiring system the data does not read.</p>`}`;
  });
  try {
    const { top, majors, down } = await data, offline = down ? down.large.map(([name]) => name) : [], unread = majors.missing.filter(name => !offline.includes(name));
    if (mine !== token) return;
    const all = majors.included.length + majors.undated.length + majors.missing.length;
    const names = list => `<p class="names">${list.map(esc).join(' · ')}</p>`;
    app.querySelector('#firmreport').innerHTML = `<section class="panel"><h2>Large companies, checked every day</h2>
        <p>Of ${num(all)} large and well-known employers looked for, the Fortune 1000 among them, <b>${num(majors.included.length)}</b> are here today (${Math.round(majors.included.length / all * 100)}%).</p>
        ${offline.length ? `<details><summary>Hiring site down since ${downSince({ down })}: ${num(offline.length)}</summary>${names(offline)}<p class="fine">Their sites run on iCIMS, a hiring system that went offline that day after a security incident (<a href="https://icimsstatuspage.statuspage.io/" target="_blank" rel="noopener">its updates</a>). So do about ${num(Math.round(down.other.length / 100) * 100)} smaller employers’. Their jobs should return here as the sites come back.</p></details>` : ''}
        <details><summary>Not in the data: ${num(unread.length)}</summary>${names(unread)}<p class="fine">They may be hiring: their hiring systems are not read yet, or they post under a name this check does not know.</p></details>
        ${majors.undated.length ? `<details><summary>In the data, no office job today: ${num(majors.undated.length)}</summary>${names(majors.undated)}<p class="fine">What they list today is store, trade or other work Bearings leaves out, or is under a name that may not be theirs.</p></details>` : ''}
        <details><summary>Here today: ${num(majors.included.length)}</summary>${names(majors.included.map(([name, as]) => (S.plainName(name) === S.plainName(as) ? name : `${name} (${as})`)))}</details></section>
      <section class="panel"><h2>Most office jobs right now</h2><ul class="tracker firms">${top.filter(([name]) => !S.isAgency(name)).slice(0, 25).map(([name, n]) => row(name, n)).join('')}</ul></section>`;
  } catch { const at = app.querySelector('#firmreport'); if (at && mine === token) at.innerHTML = '<section class="panel"><p>The list did not load. Check your connection and reload.</p></section>'; }
}
/* the titles or skills to start from, whichever the box is set to */
const preset = pair => { const ids = S.chosenSkills(pair); return ids.length < 2 ? '' : `<button type="button" class="chip" data-preset="${pair}">${ids.map(id => esc(S.skillName(id))).join(' + ')}</button>`; };
const examples = () => (mode === 'skills'
  ? (draft.length ? '' : PRESETS.map(preset).join('')) + (draft.length >= S.MOST ? '' : S.chosenSkills(SKILL_EXAMPLES.join(',')).filter(id => !draft.includes(id)).map(id => `<button type="button" class="chip" data-pick="${id}">＋ ${esc(S.skillName(id))}</button>`).join(''))
  : EXAMPLES.map(e => `<button type="button" class="chip" data-example="${e}">${e}</button>`).join(''));
function home() {
  const counts = `${num(meta.jobs)} ads from <a href="?t=companies" data-tab="companies">${num(meta.employers)} employers</a>, last ${meta.days} days to ${day(meta.built)}. Free, no sign-up.`;
  /* the search always comes first; for someone returning it is one line, with what is new right under it */
  if (kept.searches.length || kept.firms.length) return `<div class="home back">
    <h1 class="sr" tabindex="-1">Search office jobs</h1>
    <div class="bar">${searchForm(false)}</div>
    ${resumeLink()}
    ${savedSearches()}${firmsPanel()}${kept.jobs.length ? savedJobs() : ''}
    <p class="fine counts">${counts}</p>
  </div>`;
  return `<div class="home">
    <section class="hero">
      <h1 tabindex="-1">Who’s really hiring for your job?</h1>
      <p>Office jobs from employers’ own hiring sites. ${meta.redated ? 'Old ads with a new date are marked, and so are staffing agencies.' : 'Staffing agencies are marked, and every ad shows when it was posted.'}</p>
      ${searchForm(true)}
      ${resumeLink()}
      <div class="chips examples" aria-label="Examples">${examples()}</div>
      <p class="fine">${counts}</p>
    </section>
    ${firmsPanel()}${kept.jobs.length ? savedJobs() : ''}
  </div>`;
}
async function wireHome() {
  for (const [i, saved] of kept.searches.entries()) {
    newSince(saved).then(({ n, since, more }) => {
      const at = app.querySelector(`[data-new="${i}"]`);
      if (at) { at.textContent = n ? `${num(n)}${more ? '+' : ''} new ${sinceText(since)}` : `Nothing new ${since ? sinceText(since) : 'yet'}${more ? ' among the newest ads' : ''}`; at.classList.toggle('hot', n > 0); }
    }).catch(() => { const at = app.querySelector(`[data-new="${i}"]`); if (at) at.textContent = 'Could not check just now'; });
  }
}

/* ---------- results ---------- */
let token = 0, level = 'any';                       // level: the one the list is showing
let onlyNew = false;                                // a watched search narrowed to what is new
let openFresh = '';                                 // the watched search just opened from the list: narrow it, if anything is new
/* every ad of some employers; need: words the title must have */
async function firmAds(names, need = []) {
  const from = await Promise.all([...new Set(names.map(S.firmFile))].map(jobFile)), wanted = new Set(names);
  return S.ads(from, need).filter(a => wanted.has(a.company));
}
async function load(parsed, w, firms = []) {
  if (parsed.kind === 'firm') { const list = await firmAds(firms); return { plan: { files: [], partial: false }, data: [], summary: null, list, sample: list }; }
  if (parsed.multi) {
    /* each title's own ads, one copy of an ad that two of them find */
    const parts = await Promise.all(parsed.multi.map(p => load(p, w, firms)));
    const join = lists => { const seen = new Set(); return lists.flat().filter(a => !seen.has(a.url) && seen.add(a.url)).sort((a, b) => a.age - b.age); };
    return { plan: { files: [], partial: parts.some(p => p.plan.partial) }, data: [], summary: null, list: join(parts.map(p => p.list)), sample: join(parts.map(p => p.sample)), parts };
  }
  await readyFor(w);
  const plan = S.plan(parsed, w);
  if (!plan.files.length) return { plan, data: [], summary: null, list: [], sample: [] };
  const [data, summary] = await Promise.all([Promise.all(plan.files.map(jobFile)), plan.summary ? jobFile(plan.summary) : null]);
  const out = { plan, data, summary: plan.partial ? data[0] : summary, list: S.ads(data, plan.need) };
  out.sample = out.list;
  /* a very broad word holds only its newest ads, but every employer has a file with all of theirs */
  if (plan.partial && firms.length) {
    out.list = await firmAds(firms, plan.need);
    out.plan = { ...plan, partial: false, employer: true };
  }
  return out;
}
/* every ad that has all the skills: read from the rarest one's file */
let lastSkills = {};        // a common skill has tens of thousands of ads: a changed filter must not rebuild them
async function loadSkills(ids) {
  if (!ids.length) throw new Error('no skill of this search is tracked any more');
  const rare = S.rarest(ids), file = await jobFile(`s/${rare}.json`), key = ids.join();
  if (file.b !== meta.built) throw Object.assign(new Error('the jobs were just rebuilt'), { stale: true });
  if (lastSkills.key !== key) lastSkills = { key, list: S.skillAds(file, ids) };
  return { plan: { files: [], partial: false }, rare, list: lastSkills.list };
}
/* links and places for the cards about to be drawn */
async function addLinks(rare, cards) {
  const marked = c => postings(c).some(a => hiddenAd(a) || recordOf(a) >= 0);
  const ads = cards.flatMap(c => [c, c.first || c, ...(marked(c) ? c.others : c.others.slice(0, LISTED))]).filter(a => !a.url);
  if (!ads.length) return;
  const files = await Promise.all(S.linkFiles(rare, ads).map(async path => [path, await jobFile(path)]));
  if (files.some(([, file]) => file.b !== meta.built)) throw Object.assign(new Error('the jobs were just rebuilt'), { stale: true });
  S.addLinks(ads, files);
}
const filters = (over = {}) => ({ where: state.w, days: state.d, pay: state.p, floor: !state.x, unlisted: !!state.u, level, companies: firmsOf(state), skills: mustOf(state).map(S.skillNumber), industries: state.i, withRemote: !!state.r, noAgencies: kept.noAgencies, noTeams: !!state.m, ...over });

/* how the field's open ads moved in a year, with what that figure is and is not, beside it */
function proxyLine(s) {
  const yoy = MM.since(s.values, 52), pre = MM.sincePreCovid(s.values);
  const [, move, joint] = MM.phrase(yoy).match(/^(.*) (as|from)$/);
  return `<div class="proxy"><p class="eyebrow">${esc(s.name)}, whole US</p>
    <p class="lead">Open ${esc(s.name)} ads across the US are ${move} ${joint} a year ago, and ${Math.abs(pre) < 3 ? 'about level with' : `${Math.abs(Math.round(pre))}% ${pre > 0 ? 'above' : 'below'}`} before COVID.</p>
    <p class="fine">This counts every ad still online. It can rise in a slow market, when jobs stay open longer, so it does not say work is easier to find.</p>
    <button type="button" class="link" data-jump="market">See the whole market below ↓</button></div>`;
}
/* where no field is the job, two neighbours side by side and no verdict colour: neither is a reading of this title */
function roughLine(pair) {
  const year = s => { const pct = MM.since(s.values, 52); return `${esc(s.name)} <b>${Math.abs(pct) < 3 ? 'about level' : `${pct > 0 ? '+' : '−'}${Math.abs(Math.round(pct))}%`}</b>`; };
  return `<div class="proxy"><p class="eyebrow">Whole US, low confidence: no Indeed field matches this title</p>
    <p class="lead">Open ads in two neighbouring fields, against a year ago: ${pair.map(year).join(' · ')}.</p>
    <p class="fine">Neither is this job, so treat both as background. A count of open ads can also rise in a slow market.</p>
    <button type="button" class="link" data-jump="market">See the whole market below ↓</button></div>`;
}
/* typical pay, in a few words for the line under the headline. It counts the ads of the title, place, days and level
   searched, and says from how many employers; only the company and pay filters do not change it. */
function payLine(list, partial) {
  const own = list.filter(a => !S.isAgency(a.company)), stats = S.payStats(own);      // an agency's rate is not what the employer pays
  if (!stats) {
    const all = new Set(own.map(a => a.company)).size, give = new Set(own.filter(a => a.low || a.high).map(a => a.company)).size;
    return !all ? '' : give ? `${num(give)} of ${plural(all, 'employer')} ${give === 1 ? 'lists' : 'list'} pay` : 'no employer here lists pay';
  }
  /* where fewer than one employer in four gives pay, say how few the figure rests on; a middle half needs ten of them */
  const from = `from ${num(stats.employers)}${stats.employers < stats.of / 4 ? ` of ${num(stats.of)}` : ''} employers${partial ? ', newest ads only' : ''}`;
  return `typical pay <b>${stats.employers < 10 ? `about ${k(stats.median)}` : `${k(stats.p25)} – ${k(stats.p75)}`}</b> ${from}`;
}

/* pay at the companies picked, from the ads listed and nobody else's */
function firmPayLine(cards) {
  if (!cards.length) return '';
  const p = S.firmPay(cards);
  if (!p) return 'too few of these ads list pay for a typical figure';
  return `listed pay <b>${p.n < 10 ? `about ${k(p.median)}` : `${k(p.p25)} – ${k(p.p75)}`}</b> ${p.n >= p.of ? `on all ${plural(p.of, 'job')}` : `on ${num(p.n)} of ${plural(p.of, 'job')}`}`;
}

/* ways out of an empty list, each with what it would show. counted says which titles the list takes. */
function offers(list, partial, counted) {
  const tries = [];
  const offer = (text, changes, n) => { if (n) tries.push(`<button type="button" class="chip" data-set='${esc(JSON.stringify(changes))}'>${esc(text)} (${num(n)}${partial ? '+' : ''})</button>`); };
  const count = (over, picked) => { const takes = counted(picked); return S.group(S.filter(list, filters(over))).filter(c => takes(c)).length; };
  if (firmsOf(state).length && !atFirms(state)) offer('All employers', { c: '', f: 0 }, count({ companies: [] }));
  if (state.s) offer(`Without ${skillsText(mustOf(state))}`, { s: '' }, count({ skills: [] }));
  if (state.i) offer('Any industry', { i: '' }, count({ industries: '' }));
  if (state.p && !state.x) offer('Ranges that reach it', { x: 1 }, count({ floor: false }));
  if (state.p) offer('Any pay', { p: 0, x: 0 }, count({ pay: 0 }));
  if (state.p && !state.u) offer('Include ads with no pay listed', { u: 1 }, count({ unlisted: true }));
  if (state.d < 30) offer('Past 30 days', { d: 30 }, count({ days: 30 }));
  if (level !== 'any') offer('All levels', { l: 'any' }, count({ level: 'any' }, true));
  if (state.w !== 'all') offer('All of the US', { w: 'all' }, count({ where: 'all' }));
  if (!placesOf(state).includes('remote') && state.w !== 'all') offer('Remote jobs', { w: 'remote' }, count({ where: 'remote' }));
  return tries;
}
/* jobs people will look for that this page leaves out on purpose (NOT_OFFICE in scripts/build_jobs.py) */
const LEFT_OUT = /\b(nurses?|nursing|rn|lpn|cna|doctors?|physicians?|surgeons?|dentists?|hygienists?|pharmacists?|paramedics?|emt|therapists?|caregivers?|teachers?|tutors?|drivers?|couriers?|cooks?|chefs?|waiters?|waitress(?:es)?|bartenders?|baristas?|cashiers?|electricians?|plumbers?|carpenters?|welders?|mechanics?|janitors?|cleaners?|barbers?|hair ?stylists?)\b/i;
/* only when the title ends in one ("registered nurse", "nurse"): a nurse recruiter is an office job that may just have none today */
const uncovered = () => !state.k && !state.a && !!state.q && new RegExp(`${LEFT_OUT.source}(?: (?:practitioners?|assistants?|aides?|i{1,3}|iv))?\\s*$`, 'i').test(state.q);
function empty(parsed, list, partial = false, counted = () => () => true) {
  if (uncovered()) return `<div class="empty"><h2>Bearings does not cover ${esc(titled(state.q))} jobs</h2><p>It lists office and professional jobs. Store, restaurant, driving, trade, clinical and teaching jobs are left out. Indeed and LinkedIn have them.</p></div>`;
  const tries = offers(list, partial, counted);
  if (parsed.ambiguous) return `<div class="empty"><h2>“${esc(parsed.name)}” could mean a few jobs</h2><p>Which one is yours?</p>
    <div class="chips">${parsed.choices.map(r => `<button type="button" class="chip" data-set='${esc(JSON.stringify({ q: r.name }))}'>${esc(r.name)}</button>`).join('')}</div></div>`;
  const better = S.respell(state.q);
  if (!parsed.multi && state.q && better !== S.words(state.q).join(' ')) tries.push(`<button type="button" class="chip" data-set='${esc(JSON.stringify({ q: titled(better) }))}'>Did you mean ${esc(titled(better))}?</button>`);
  const related = (parsed.role && parsed.role.related || []).map(id => roles.by[id]).filter(r => r && meta.roles[r.id]);
  for (const r of related) tries.push(`<button type="button" class="chip" data-set='${esc(JSON.stringify({ q: r.name }))}'>${esc(r.name)}</button>`);
  return `<div class="empty">${partial ? `<h2>No match among the newest ${esc(parsed.name)} ads</h2><p>There are too many to search nationwide at once. Choose your state above to search every one.</p>`
      : `<h2>No ${esc(parsed.name)} jobs match ${state.w === 'all' && !state.p ? 'those words' : 'these filters'}</h2>`}
    ${tries.length ? `<p>Try one of these:</p><div class="chips">${tries.join('')}</div>` : ''}<div id="near" class="chips"></div>
    ${LEFT_OUT.test(state.q) ? '<p>Bearings covers office and professional jobs. Clinical, teaching, driving, trade, store and restaurant jobs are left out.</p>' : parsed.words.length > 1 || parsed.multi || parsed.kind === 'firm' ? '' : '<p>Try a shorter or more common title.</p>'}</div>`;
}
/* when nothing matches, offer the same search with one word left out */
async function nearby(parsed, mine) {
  if (parsed.words.length < 2) return;
  const out = [];
  for (const drop of parsed.words.slice(0, 4)) {
    const text = parsed.words.filter(w => w !== drop).join(' '), asked = S.parse(text), takes = S.counts(asked, !!state.l);
    const { plan, summary, list } = await load(asked, state.w).catch(() => ({ plan: {}, list: [] }));
    /* a very broad word holds only its newest ads: give its own total, or say the figure is a floor */
    const whole = plan.partial && !state.p && state.d === 30 && level === 'any' && !asked.level && !kept.noAgencies && !state.m && !state.i;
    const n = whole ? summary.n : S.group(S.filter(list, filters({ companies: [] }))).filter(c => takes(c.title)).length;
    if (n) out.push([text, n, plan.partial && !whole ? '+' : whole && countedOn() ? `, ${countedOn()}` : '']);
  }
  const at = document.getElementById('near');
  if (at && mine === token) at.innerHTML = out.sort((a, b) => b[1] - a[1]).map(([text, n, plus]) => `<button type="button" class="chip" data-set='${esc(JSON.stringify({ q: titled(text) }))}'>${esc(titled(text))} (${num(n)}${plus})</button>`).join('');
}

/* a short list offers the neighbouring titles, counted as they would open: here, 30 days, no filters */
async function alsoSearch(parsed, mine) {
  const related = (parsed.role && parsed.role.related || []).map(id => roles.by[id]).filter(r => r && meta.roles[r.id]).map(r => r.name);
  const shorter = parsed.words.length > 1 ? parsed.words.map(drop => titled(parsed.words.filter(w => w !== drop).join(' '))) : [];
  const counted = await Promise.all((related.length ? related : shorter).slice(0, 5).map(async name => {
    const asked = S.parse(name), takes = S.counts(asked, false);
    const { plan, list } = await load(asked, state.w).catch(() => ({ plan: {}, list: [] }));
    return [name, plan.partial ? 0 : S.group(S.filter(list, { where: state.w, days: 30, level: S.levelOf('', asked), noAgencies: kept.noAgencies })).filter(c => takes(c.title)).length];
  }));
  const at = document.getElementById('also'), some = counted.filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
  if (!at || mine !== token || !some.length) return;
  at.innerHTML = `<span>Similar roles</span>${some.map(([name, n]) => `<button type="button" class="chip" data-set='${esc(JSON.stringify({ ...FRESH, q: name }))}'>${esc(name)} <small>${num(n)}</small></button>`).join('')}`;
  at.hidden = false;
}

/* what is narrowing the list besides the search itself, so a filter left on is never a surprise */
function narrowing(parsed) {
  const typed = parsed && parsed.level && !state.l;
  return [state.p && `${state.x ? 'pay reaching' : 'pay from'} ${k(state.p)}${state.u ? ', or not listed' : ''}`, level !== 'any' && `${levelName(level)}${typed ? ', from your title' : ''}`,
    kept.noAgencies && 'no staffing agencies', state.m && 'no jobs that say they manage people', kept.noApplied && 'applied jobs hidden'].filter(Boolean);
}
let filtersOpen = false;
/* the parts of the search that can be taken out: companies, and skills an ad must mention. Titles and places are in the search box. */
function parts() {
  const titles = titlesOf(state), firms = firmsOf(state), must = mustOf(state), chips = [];
  const drop = (text, what, change) => chips.push(`<button type="button" class="chip on" data-set='${esc(JSON.stringify(change))}' aria-label="Take out ${esc(what)}">${esc(text)} <span aria-hidden="true">×</span></button>`);
  const same = { s: state.s, c: state.c, f: state.f, l: state.l, m: state.m, i: state.i };
  if (titles.length === 1 && firms.length) titles.forEach((t, i) => { const rest = titles.filter((_, n) => n !== i); drop(titled(t), titled(t), { q: rest[0] || '', a: rest.slice(1).join('|'), ...same }); });
  if (state.f) { if (state.q) drop('Companies you follow', 'the companies you follow', { f: 0 }); }
  else if (firms.length > 1 || (firms.length && (state.q || state.k))) firms.forEach(name => drop(name, name, { c: firms.filter(x => x !== name).join('~') }));
  S.industryList(state.i).forEach((x, _, all) => drop(x.label, x.label, { i: all.filter(y => y !== x).map(y => y.id).join(',') }));
  must.forEach(id => drop(`Mentions ${S.skillName(id)}`, S.skillName(id), { s: must.filter(x => x !== id).join(',') }));
  return chips.length ? `<div class="parts" role="group" aria-label="In this search, tap to take out">${chips.join('')}</div>` : '';
}
/* and the parts one more of which can be added */
function adders() {
  const chips = [], add = (kind, text) => chips.push(`<button type="button" class="chip add" data-add="${kind}">+ ${text}</button>`);
  if (!state.k && mustOf(state).length < S.MOST) add('skill', 'Skill');
  if (firmsOf(state).length < MORE.firms) add('company', 'Company');
  return chips.join('');
}
/* the industries these jobs are in, most jobs first, each with what picking it would show */
let allIndustries = false;
const SHOWN = 9;
function industryPicks(jobs, short) {
  /* a short list also shows related jobs, which are not among those counted: then every industry is offered, with no figures */
  const picked = S.industryList(state.i).map(x => x.id), tally = short ? S.INDUSTRIES : S.industryTally(jobs({ industries: '' }, true)), known = tally.filter(x => x.bit);
  const rows = [...tally, ...S.industryList(state.i).filter(x => !tally.some(y => y.id === x.id)).map(x => ({ ...x, jobs: 0 }))];
  if (!known.length && !picked.length) return '';
  const first = allIndustries || rows.length <= SHOWN + 2 ? rows : rows.filter((x, n) => n < SHOWN || picked.includes(x.id)), left = rows.length - first.length;
  const none = tally.find(x => !x.bit), out = !short && none && picked.length && !picked.includes('unsaid') ? none.jobs : 0;
  return `<p class="lab" id="labtrade">Industry <small>pick one or more</small></p>
      <div class="toggles" role="group" aria-labelledby="labtrade">${first.map(x => `<button type="button" class="chip${picked.includes(x.id) ? ' on' : ''}" data-trade="${x.id}" aria-pressed="${picked.includes(x.id)}">${picked.includes(x.id) ? '✓ ' : ''}${x.label}${short ? '' : ` <small>${num(x.jobs)}</small>`}</button>`).join('')}
        ${left ? `<button type="button" class="link" data-trades>${num(left)} more</button>` : ''}</div>
      <p class="fine">Worked out by company, mostly by a program, so a few are wrong${out ? `. ${num(out)} ${out === 1 ? 'job is' : 'jobs are'} left out because the industry is not known` : ''}. ${picked.includes('ai') ? 'AI means companies whose business is AI. For AI work at any company, add a skill.' : ''}</p>`;
}
/* One row over the jobs: the days, the two switches used most, and a button for everything else, so the jobs come first.
   jobs(over): how many the list would hold with those filters changed. */
function filterControls(f, jobs, extra = '') {
  const { cards, fresh } = f, now = jobs({});
  const levels = level === 'any' ? [] : level.split(',');
  const hidden = state.p && !state.u ? jobs({ unlisted: true }) - now : 0;
  /* what turning it on would really add */
  const inState = state.w !== 'all' && !placesOf(state).includes('remote');
  const remote = inState ? jobs({ withRemote: true }) - jobs({ withRemote: false }) : 0;
  const reaching = state.p && !state.x ? jobs({ floor: false }) - now : 0;
  /* a short list also shows related jobs, which the switches have to reach; the counts above are its exact matches */
  const listed = f.near ? [...f.near.exact, ...f.near.related.map(x => x.card)] : null;
  const agencies = listed ? listed.filter(c => S.isAgency(c.company)).length : jobs({ noAgencies: false }) - jobs({ noAgencies: true });
  const sent = (listed || cards).filter(c => postings(c).some(appliedAd)).length;
  const select = (id, text, options, value) => `<select data-filter="${id}" aria-label="${text}">${options.map(([v, t]) => `<option value="${v}"${String(v) === String(value) ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  /* plus: turning it on adds jobs; the others take jobs away */
  const teams = listed ? listed.filter(c => c.team === 1).length : jobs({ noTeams: false }) - jobs({ noTeams: true });
  const toggle = (id, on, text, plus) => `<button type="button" class="chip${on ? ' on' : ''}" data-toggle="${id}" aria-pressed="${!!on}">${on ? '✓ ' : plus ? '+ ' : ''}${text}</button>`;
  const quick = [
    fresh.length ? `<button type="button" class="chip${onlyNew ? ' on' : ''}" data-newonly aria-pressed="${onlyNew}">${onlyNew ? '✓ ' : ''}New only ${num(fresh.length)}</button>` : '',
    /* a short list keeps the switch with no exact match to gain: its related roles can still gain some */
    remote > 0 || state.r || (f.near && inState) ? toggle('r', state.r, `Remote${remote > 0 ? ` ${num(remote)}` : ''}`, true) : '',
    agencies > 0 || kept.noAgencies ? toggle('agencies', kept.noAgencies, 'Hide staffing') : '',
  ].join('');
  const more = [
    teams > 0 || state.m ? toggle('m', state.m, `Hide people managers${teams && !listed ? ` (${num(teams)})` : ''}`) : '',
    (f.broader && !f.near) || state.b ? toggle('b', state.b, `Include looser title matches${f.broader ? ` (${num(f.broader)}${f.plan.partial ? '+' : ''})` : ''}`, true) : '',
    sent || kept.noApplied ? toggle('applied', kept.noApplied, `Hide applied (${num(sent)})`) : '',
    state.p ? toggle('x', state.x, `Pay reaching ${k(state.p)}${reaching > 0 ? `: ${num(reaching)}` : ''}`, true) : '',
    state.p ? toggle('u', state.u, `No pay listed${hidden > 0 ? `: ${num(hidden)}` : ''}`, true) : '',
  ].join('');
  /* ads that give no clue to their level are left out once one is picked, and said to be */
  const silent = levels.length && !levels.includes('unsaid') ? jobs({ level: `${level},unsaid` }) - now : 0;
  const typed = !state.k && !state.l && understood(state).level, on = [state.p, state.i, state.l && state.l !== 'any', state.o, state.m, state.b, kept.noApplied].filter(Boolean).length;
  return `<div class="filters">
    <div class="quick">
      ${select('d', 'Posted within', [[1, '1 day'], [3, '3 days'], [7, '7 days'], [14, '14 days'], [30, '30 days']], state.d)}
      <button type="button" class="chip more-filters${on ? ' on' : ''}" data-filters aria-expanded="${filtersOpen}" aria-controls="filters">Filters${on ? ` · ${on}` : ''}</button>
      ${quick}
    </div>
    ${filtersOpen ? `<div class="sheet" id="filters" role="group" aria-label="Filters">
      <div class="picks">
        <label class="pick"><span>Pay</span>${select('p', 'Pay at least', [[0, 'Any pay'], ...[60, 80, 100, 120, 140, 160, 180, 200, 250].map(v => [v * 1000, `$${v}k+`])], state.p)}</label>
        <label class="pick"><span>Order</span>${select('o', 'Sort by', [['', 'Best match'], ...(kept.resume ? [['fit', 'Fit with your resume']] : []), ['new', 'Newest'], ['pay', 'Highest pay']], state.o)}</label>
      </div>
      ${state.p ? `<p class="fine">${state.x ? `Every ad whose listed pay reaches ${k(state.p)}, “up to” ones included.` : `Ads whose listed pay starts at ${k(state.p)} or higher.`}</p>` : ''}
      ${industryPicks(jobs, !!f.near)}
      <p class="lab" id="lablevel">Level${typed ? ` <small>set by your title</small>` : ''}</p>
      <div class="toggles" role="group" aria-labelledby="lablevel">${S.LEVEL_GROUPS.slice(1).map(g => `<button type="button" class="chip${levels.includes(g.id) ? ' on' : ''}" data-level="${g.id}" aria-pressed="${levels.includes(g.id)}">${levels.includes(g.id) ? '✓ ' : ''}${g.label}${g.id === 'unsaid' && silent > 0 ? ` (${num(silent)})` : ''}</button>`).join('')}</div>
      <p class="fine">Read from the title. Where it names no level, from the years of experience the ad asks for: up to 2 is early, 3 to 5 is mid, 6 or more is senior.</p>
      ${more ? `<p class="lab">Show or hide</p><div class="toggles">${more}</div>` : ''}
      ${state.m ? '<p class="fine">Only ads that say the job manages people are hidden. Most ads do not say, so some left here may still come with a team.</p>' : ''}
      <p class="lab">Add to this search</p><div class="toggles">${adders()}</div>
      <button type="button" class="primary wide" data-filters>Show ${cards.length || !f.near ? plural(now, 'job') : 'the jobs'}</button>
    </div>` : ''}
    ${extra}
  </div>`;
}
/* under a list: the jobs hidden from it, which can always be brought back */
function hiddenList(cards, isNew, asksOf = () => null) {
  const gone = cards.filter(isHidden);
  if (!gone.length) return '';
  return `<p class="hiddenrow"><button type="button" class="ghost" data-showhidden aria-expanded="${showHidden}">${showHidden ? 'Close' : 'Show'} hidden (${num(gone.length)})</button></p>
    ${showHidden ? `<ul class="jobs">${gone.map(card => jobCard(card, isNew(card), '', asksOf(card))).join('')}</ul>` : ''}`;
}
const shareButton = () => '<p class="hiddenrow"><button type="button" class="ghost" data-share>Share this search</button></p>';
const elsewhere = what => {
  const w = placesOf(state)[0] || 'all';        // neither site takes several places in a link
  const links = new URLSearchParams({ q: what, l: w === 'all' ? 'United States' : placeName(w), ...(isTown(w) ? { radius: S.readTown(w).miles } : {}) });
  const linked = new URLSearchParams({ keywords: what, location: w === 'all' || w === 'remote' ? 'United States' : `${placeName(w)}, United States`, ...(w === 'remote' ? { f_WT: '2' } : {}), ...(isTown(w) ? { distance: S.readTown(w).miles } : {}) });
  return `<p class="fine elsewhere">Also search <a href="https://www.indeed.com/jobs?${links}" target="_blank" rel="noopener">Indeed</a> and <a href="https://www.linkedin.com/jobs/search/?${linked}" target="_blank" rel="noopener">LinkedIn</a>: they carry ads this page does not.</p>${shareButton()}`;
};
const moreButton = left => (left > 0 ? `<button type="button" class="primary wide" data-more>Show ${left > 25 ? `25 more <small>${num(left)} left</small>` : `${num(left)} more`}</button>` : '');

const RELATED = 60;                  // the most related jobs a short list takes in
/* related jobs, each with why it is there, in the order picked */
const arranged = items => {
  const by = new Map(items.map(x => [x.card, x]));
  return inOrder(items.map(x => x.card)).map(card => by.get(card));
};
function jobsTab(parsed, f) {
  const { list, cards, plan, fresh, isNew, inTitle, near } = f;
  const showing = onlyNew && fresh.length ? fresh : cards;
  /* on a short list, only what would be an exact match, so a switch promises no more than that part gains */
  const close = S.closeness(parsed), takes = c => (state.b || inTitle(c.title)) && (!near || close(c.title) === 0);
  const jobs = (over, themselves) => { const found = S.group(S.filter(list, filters(over))).filter(takes); return themselves ? found : found.length; };
  const controls = filterControls(f, jobs, `${parsed.choices.length ? `<div class="chips"><span class="fine">Did you mean</span>${parsed.choices.map(r => `<button type="button" class="chip" data-set='${esc(JSON.stringify({ q: r.name }))}'>${esc(r.name)}</button>`).join('')}</div>` : ''}
    ${plan.partial ? `<p class="note">${f.summary ? `“${esc(parsed.name)}” is very broad: ${num(f.summary.n)} jobs${countedOn() ? `, ${countedOn()}` : ''}.` : 'One of these titles is very broad.'} Only the newest ads are searched here. Pick a state, or add a word, to search all of them.</p>` : ''}`);
  if (!cards.length && !near) {
    return (uncovered() ? '' : controls) + empty(parsed, list, plan.partial, picked => { const test = S.counts(parsed, picked || !!state.l || !!parsed.level); return c => state.b || test(c.title); }) + (state.f && !state.q ? '' : elsewhere(soughtName(parsed)));
  }
  let rows, total;
  const short = near && !(onlyNew && fresh.length);
  /* each card names a few of the skills its ad asks for, so a click into a slow hiring site is not a blind one */
  const often = S.skillTally(showing), asksOf = card => S.preview(card, mustOf(state), often);
  if (short) {
    /* too few say what was typed: those first, then the nearest others, each saying why it is there */
    const exact = shownCards(near.exact), open = near.related.map(x => ({ ...x, card: view(x.card) })).filter(x => x.card);
    /* a chosen order applies inside each part, so what is exact and what is related stays said */
    const ordered = items => (state.o ? arranged(items) : items);
    const within = ordered(open.filter(x => !x.other)), outside = ordered(open.filter(x => x.other)), others = [...within, ...outside];
    const heading = (text, n) => `<li class="group"><h2>${text} <span>${n}</span></h2></li>`;
    rows = `${inOrder(exact).map(card => jobCard(card, isNew(card), '', asksOf(card))).join('')}
      ${others.slice(0, Math.max(0, shown - exact.length)).map(({ card, why, other }, at) => `${!at && !other ? heading('Closest related roles', `${within.length}${near.more}`) : ''}${other && (!at || !others[at - 1].other) ? heading('Other levels, outside your filter', `${outside.length}`) : ''}${jobCard(card, isNew(card), why, asksOf(card))}`).join('')}`;
    total = exact.length + others.length;
  } else if (state.o) {
    const listed = inOrder(shownCards(showing));
    rows = listed.slice(0, shown).map(card => jobCard(card, isNew(card), '', asksOf(card))).join('');
    total = listed.length;
  } else {
    /* best match: titles closest to the typed one come first; dates run newest first within each group */
    const close = S.closeness(parsed), tiers = [[], [], []];
    for (const c of shownCards(showing)) tiers[close(c.title)].push(c);
    const sections = tiers[1].length || tiers[2].length ? ['Closest to your title', parsed.level ? 'Same job, other wording' : 'Same work, other titles', 'Related titles'] : null;
    const ordered = tiers.flatMap((t, i) => S.bestOrder(t, parsed).map(card => ({ card, i })));
    rows = ordered.slice(0, shown).map(({ card, i }, at) => `${sections && (!at || ordered[at - 1].i !== i) ? `<li class="group"><h2>${sections[i]} <span>${num(tiers[i].length)}</span></h2></li>` : ''}${jobCard(card, isNew(card), '', asksOf(card))}`).join('');
    total = ordered.length;
  }
  return `${controls}
    <ul class="jobs">${rows}</ul>
    ${moreButton(total - shown)}
    ${cards.length < 25 && !plan.partial && !parsed.multi && !firmsOf(state).length ? '<div class="also" id="also" hidden></div>' : ''}
    ${hiddenList(short ? [...near.exact, ...near.related.map(x => x.card)] : showing, isNew, asksOf)}
    ${state.o === 'fit' ? FIT_NOTE : state.o || short ? '' : '<p class="fine">Best match goes by how recently each job was posted (2 days, a week, two weeks, no date, older). Within each, employers’ own ads and titles with your words come first.</p>'}
    ${state.f && !state.q ? '' : elsewhere(soughtName(parsed))}`;
}
/* one title or company, for a link to a site that takes one */
const soughtName = parsed => (parsed.multi ? parsed.multi[0].name || titlesOf(state)[0] : parsed.kind === 'firm' ? firmsOf(state)[0] : parsed.name);

/* ---------- jobs asking for skills ---------- */
const ROLE_PILLS = 10;               // roles whose share of the jobs is said aloud
function rolePills(roles_, total) {
  if (!roles_.length) return '';
  /* a broad group mixes early jobs with senior ones: where its pay is spread wide, one middle figure would mislead */
  const typical = r => (String(r.id).startsWith('f-') && r.pay.p75 - r.pay.p25 > r.pay.median / 4 ? `${k(r.pay.p25)}–${k(r.pay.p75)}` : k(r.pay.median));
  const pill = r => `<button type="button" class="chip role${state.j === (r.id || 'other') ? ' on' : ''}" data-role="${r.id || 'other'}" aria-pressed="${state.j === (r.id || 'other')}">${esc(r.id ? roles.by[r.id].pill || roleName(r.id) : 'Other titles')} <b>${num(r.jobs)}</b>${r.pay ? ` <small>${typical(r)}</small>` : ''}</button>`;
  const named = roles_.filter(r => r.id), other = roles_.find(r => !r.id);
  /* one swipeable strip, so the jobs stay near the top of a phone screen */
  return `<section class="pivot"><h2>Roles mentioning ${esc(skillsText(chosen()))}</h2>
    <div class="strip2">${[...named, ...(other ? [other] : [])].map(pill).join('')}</div>
    ${named.length > ROLE_PILLS ? '<button type="button" class="link" data-allroles aria-expanded="false">All roles ▾</button>' : ''}</section>`;
}
function pairedSkills(list_) {
  if (!list_.length || chosen().length >= S.MOST) return '';
  /* one folded line: the skills are a tap away and the first job stays near the top */
  return `<details class="pair"><summary><span class="shut">＋ Pair a skill: ${esc(list_.slice(0, 3).map(x => x.name).join(', '))}</span><span class="opened">Pair a skill</span></summary>
    <p class="fine">Often asked for in the same ads. Tap one to add it.</p>
    <div class="strip1">${list_.map(x => `<button type="button" class="chip" data-addskill="${x.id}" aria-label="Add ${esc(x.name)}: ${num(x.jobs)} of these jobs mention it">＋ ${esc(x.name)} <small>${num(x.jobs)}</small></button>`).join('')}</div></details>`;
}
/* the jobs of a skill search, in the order they are listed: the one picked, else best match (see skillOrder) */
const skillFeed = (cards, groups) => (state.o ? inOrder(cards) : S.skillOrder(cards, chosen(), new Set(groups.filter(r => r.id).slice(0, ROLE_PILLS).map(r => r.id))));
function skillJobsTab(parsed, f) {
  const { list, cards, fresh, isNew } = f;
  const showing = onlyNew && fresh.length ? fresh : cards;
  const jobs = (over, themselves) => { const found = S.group(S.filter(list, filters(over))); return themselves ? found : found.length; };
  const controls = filterControls(f, jobs);
  const pivot = rolePills(f.roles, f.total), paired = pairedSkills(f.paired);
  if (!cards.length) {
    const tries = offers(list, false, () => () => true);
    if (state.j) tries.unshift(`<button type="button" class="chip" data-role="${state.j}">All roles</button>`);
    return `${controls}${pivot}${paired}<div class="empty"><h2>No ${state.j ? `${esc(roleName(state.j))} ` : ''}jobs mention ${esc(skillsText(chosen()))} with these filters</h2>
      ${tries.length || chosen().length > 1 ? `<p>Try one of these:</p><div class="chips">${tries.join('')}${chosen().length > 1 ? chosen().map(id => `<button type="button" class="chip" data-unskill="${id}">Without ${esc(S.skillName(id))}</button>`).join('') : ''}</div>` : ''}</div>${elsewhere(chosen().map(S.skillName).join(' '))}`;
  }
  const listed = skillFeed(shownCards(showing), f.roles);
  const often = S.skillTally(cards), asksOf = card => S.preview(card, chosen(), often);
  const rows = listed.slice(0, shown).map(card => jobCard(card, isNew(card), '', asksOf(card)));
  return `${controls}${pivot}
    <ul class="jobs">${rows.join('')}</ul>
    ${moreButton(listed.length - shown)}
    ${paired}
    ${hiddenList(showing, isNew, asksOf)}
    ${state.o === 'fit' ? FIT_NOTE : ''}<p class="fine">${state.o === 'fit' ? '' : state.o === 'pay' ? 'Highest listed pay first, by the middle of each range; ads with no pay listed come last.' : state.o === 'new' ? 'Newest first; jobs with no posting date come last.' : 'Best match groups jobs by how recently each was posted: up to 2 days ago, up to a week, up to two weeks, those with no date, then older. In each group, jobs in the roles that most often ask for these skills, or naming one in the title, come first.'} A skill counts when the ad’s title or wording names it. Ads that ask for it in other words are missed. A role’s pay is the typical listed midpoint, shown where five or more employers give one; a broad group with widely spread pay shows its middle half.</p>
    ${elsewhere(parsed.name === skillsText(chosen()) ? chosen().map(S.skillName).join(' ') : `${parsed.name} ${chosen().map(S.skillName).join(' ')}`)}`;
}

function whoTab(parsed, f) {
  const { summary } = f, list = f.sample;      // every employer, even while the list shows one
  const plan = f.plan.employer ? { ...f.plan, partial: true } : f.plan;
  const inPlace = S.group(S.filter(list, filters({ companies: [] })));
  const unfiltered = state.d === 30 && !state.p && level === 'any' && !kept.noAgencies && !state.m && !state.i && !state.s;
  const whole = summary && plan.partial && state.w === 'all' && unfiltered;      // the summary counted every ad
  /* the ranking is of employers hiring for themselves */
  const own = inPlace.filter(c => !S.isAgency(c.company));
  const top = whole ? summary.companies.map(([company, jobs]) => ({ company, jobs })).filter(e => !S.isAgency(e.company)) : S.companies(own);
  const staffed = whole ? 0 : inPlace.length - own.length;
  /* the same count the "+ Remote" button adds to the list */
  const adds = !oneState() ? 0
    : S.group(S.filter(list, filters({ companies: [], withRemote: true }))).length - S.group(S.filter(list, filters({ companies: [], withRemote: false }))).length;
  const everywhere = summary ? null : S.group(S.filter(list, filters({ where: 'all', companies: [] })));
  const counts = summary ? summary.states : S.byState(everywhere);
  const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const place = !oneState() ? null : counts[state.w] ? 1 + ranked.filter(([, n]) => n > counts[state.w]).length : 0;
  const level_ = place ? ranked.filter(([, n]) => n === counts[state.w]).length : 0;
  const remoteCount = everywhere ? everywhere.filter(c => c.remote).length : unfiltered ? summary.remote : null;
  const most = top[0] ? top[0].jobs : 1, flat = top.filter(e => e.jobs === 1).length > top.length / 2;      // bars say nothing when most have one job
  /* by the postings listed for this state, as the cards show them, not the same title's postings elsewhere */
  const spanning = place > 0 && everywhere ? inPlace.filter(c => c.states.length > 1).length : 0;
  return `<section class="panel"><h2>Who’s hiring most ${esc(whereSaid())}</h2>
      ${plan.partial && !whole ? '<p class="fine">Counted among the newest ads only. Pick a state to count them all.</p>' : ''}
      ${top.length ? `<p class="fine">Tap an employer to see its jobs.${staffed ? ` Known staffing agencies are left out: ${plural(staffed, 'job')}.` : ' Known staffing agencies are left out.'}</p>
        <ol class="employers">${top.map(e => `<li><button type="button" data-set='${esc(JSON.stringify({ c: e.company, f: 0, t: 'jobs' }))}'>
        <span class="name">${esc(e.company)}</span><span class="n">${plural(e.jobs, 'job')} <span aria-hidden="true">›</span></span>${flat ? '' : `<i style="width:${Math.max(3, (e.jobs / most) * 100)}%"></i>`}</button></li>`).join('')}</ol>` : `<p>${plan.partial && !whole ? 'None among the newest ads. Pick a state to search every one.' : 'No jobs match these filters.'}</p>`}
    </section>
    <section class="panel"><h2>Where the jobs are</h2>
      ${summary && !unfiltered ? `<p class="fine">The map counts all ads from the past 30 days, before your filters${countedOn() ? `, ${countedOn()}` : ''}.</p>` : summary && countedOn() ? `<p class="fine">Totals ${countedOn()}.</p>` : ''}
      ${place > 0 ? `<p>${esc(STATES[state.w])} has <b>${num(counts[state.w])}</b>${place === 1 ? (level_ > 1 ? `, tied with ${level_ === 2 ? 'one other state' : `${level_ - 1} others`} for the most.` : ', the most of any state.') : `, ${level_ > 1 ? 'tied for' : 'ranking'} number ${place}. ${esc(STATES[ranked[0][0]])} leads with ${num(ranked[0][1])}.`}${spanning ? ` ${num(spanning)} of the ${num(inPlace.length)} listed ${spanning === 1 ? 'is' : 'are'} also open in another state.` : ''}</p>`
        : ranked.length ? `<p>Most are in ${ranked.slice(0, 3).map(([code, n]) => `<b>${esc(STATES[code])}</b> (${num(n)})`).join(', ')}.</p>` : ''}
      ${remoteCount != null ? `<p><button type="button" class="chip" data-set='{"w":"remote","t":"jobs"}'>${num(remoteCount)} ${place === null ? '' : 'across the US '}are open to remote work</button></p>${adds ? `<p class="fine">Of those, ${num(adds)} are not tied to a state and are not in the ${esc(STATES[state.w])} count: the “+ Remote” button on Jobs adds them. The rest are tied to particular states or already counted.</p>` : ''}` : ''}
      ${C.map({ counts, names: STATES, chosen: state.w })}
      <p class="fine">Tap a state to see its jobs. An ad open in several states counts in each.</p>
    </section>`;
}

function govPay(parsed) {
  const codes = (pay && parsed.role && parsed.role.pay) || [];
  const rows = codes.map(code => [code, pay.occupations[code]]).filter(([, v]) => v);
  if (!rows.length) return '';
  const mine = parsed.role ? S.words(parsed.role.name) : [];
  const same = rows.some(([, v]) => { const theirs = S.words(v.name); return mine.every(w => theirs.includes(w)); });
  return `<section class="panel"><h2>What the government says this work pays</h2>
    ${same ? '' : `<p class="fine">The government has no “${esc(parsed.role.name)}” occupation. ${rows.length > 1 ? 'These are its closest; none is the same job.' : 'This is its closest, not the same job.'}</p>`}
    <table class="compare"><thead><tr><th scope="col">Occupation</th><th scope="col">Middle half</th><th scope="col">Typical</th></tr></thead><tbody>
    ${rows.map(([code, v]) => `<tr><th scope="row">${esc(v.name)}${state.w.length === 2 ? ' <small>US</small>' : ''}</th><td>${k(v.p25)} – ${k(v.p75)}</td><td><b>${k(v.median)}</b></td></tr><tr data-statepay="${code}" hidden></tr>`).join('')}
    </tbody></table><p class="fine">Bureau of Labor Statistics, ${esc(pay.month)} ${esc(pay.year)}, retrieved ${day(pay.retrieved)}: all workers in the occupation, not only new hires. ${VOUCH}</p></section>`;
}
async function wireGovPay() {
  const code = state.w, mine = token;
  if (code.length !== 2 || !app.querySelector('[data-statepay]')) return;
  const local = await json(`data/pay/${code}.json`).catch(() => null);
  if (!local || mine !== token || code !== state.w) return;      // another search was made while this loaded
  app.querySelectorAll('[data-statepay]').forEach(row => {
    const v = local.occupations[row.dataset.statepay];
    if (!v || !v.median) return;
    row.innerHTML = `<th scope="row" class="sub">${esc(STATES[code])}</th><td>${k(v.p25)} – ${k(v.p75)}</td><td><b>${k(v.median)}</b></td>`;
    row.hidden = false;
  });
}

const VOUCH = 'BLS.gov cannot vouch for the data or analyses derived from these data after the data have been retrieved from BLS.gov.';
const extreme = (values, pick) => values.indexOf(pick(...values));
function seasonPanel() {
  if (!outlook) return '';
  const fresh = outlook.season.new.map(m => m.pct), hires = outlook.jolts.hires.map(m => m.avg), now = new Date().getMonth();
  const best = extreme(fresh, Math.max), worst = extreme(fresh, Math.min);
  const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const against = v => (Math.abs(v) < 1 ? 'level' : `${Math.abs(Math.round(v))}% ${v > 0 ? 'above' : 'below'}`);
  const next = [1, 2, 3].map(i => (now + i) % 12);
  return `<section class="panel"><h2>When companies hire</h2>
    <p>New job ads usually peak in <b>${FULL[best]}</b> and are fewest in <b>${FULL[worst]}</b>. It is ${FULL[now]} now, usually <b>${against(fresh[now])}</b> a normal month. Next: ${next.map(m => `${FULL[m]} ${against(fresh[m])}`).join(', ')}.</p>
    <h3>New job ads by month <small>% from a normal month, all US jobs, last five years</small></h3>
    ${C.months({ values: fresh, now, label: `New job ads by month: highest in ${FULL[best]}, lowest in ${FULL[worst]}` })}
    <h3>Actual hires by month <small>office industries, % from a normal month</small></h3>
    ${C.months({ values: hires, now, label: `Hires by month in office industries: highest in ${FULL[extreme(hires, Math.max)]}` })}
    <p class="fine">Hires: Bureau of Labor Statistics, information, finance and professional services, ${outlook.jolts.hires[0].years} years, counted per day so that February is not low just for being short. Hires trail ads by a month or more. Season patterns by job title are not published.</p></section>`;
}
function trendTab(parsed, f, payFor = parsed, note = '') {
  if (!outlook) return NO_FIGURES;
  const sector = S.sectorFor(parsed), slug = sectorChosen || (sector ? sector.slug : ''), s = slug ? outlook.sectors[slug] : null;
  const second = !sectorChosen && sector && sector.also ? outlook.sectors[sector.also] : null, fields = [s, second].filter(Boolean);
  /* the lines are four-week averages, so their ends are the figures in the table above them */
  const drawn = (name, values, color) => ({ name, values: MM.smooth(values), color, latest: change(MM.sincePreCovid(values)) });
  const series = [...fields.map((v, i) => drawn(v.name, v.values, `--series-${i + 1}`)), drawn('All US jobs', outlook.all, s ? '--series-muted' : '--series-1')];
  const mine = fields.map(v => MM.changes(v.values)), all = MM.changes(outlook.all);
  const stateValues = outlook.state_series[state.w];
  const choose = `<label class="pick"><span>Field</span><select data-sector>${s ? '' : '<option value="">All US jobs</option>'}${Object.entries(outlook.sectors).sort((a, b) => a[1].name.localeCompare(b[1].name))
    .map(([id, v]) => `<option value="${id}"${id === slug ? ' selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>`;
  return `<section class="panel"><h2>Your field, whole US</h2>
      <p class="fine">Every job ad in the field, not only this title. Cities and states are not split by field.</p>
      ${choose}
      ${second ? roughLine(fields) : s ? proxyLine(s) : ''}
      ${note && !sectorChosen ? `<p class="fine">${note}${sector ? ' Change the field above if another fits better.' : ''}</p>` : sector && !sector.close && !sectorChosen ? '<p class="fine">Change the field above if another fits better.</p>' : ''}
      <table class="compare"><thead><tr><th scope="col">${day(outlook.through)} compared with</th>${fields.map(v => `<th scope="col">${esc(v.name)}</th>`).join('')}<th scope="col">All jobs</th></tr></thead>
      <tbody>${all.map((row, i) => `<tr><th scope="row">${row.label}</th>${mine.map(m => `<td>${change(m[i].pct)}</td>`).join('')}<td>${change(row.pct)}</td></tr>`).join('')}</tbody></table>
      <h3>Job ads since February 2020 <small>100 = the level before COVID · four-week averages · now against then:</small></h3>
      ${C.line({ dates: outlook.dates, series, base: 100, label: `Job ads since 2020 for ${fields.length ? fields.map(v => v.name).join(' and ') : 'all jobs'}` })}
      <p class="fine">Indeed Hiring Lab, all ads online, seasonal swings mostly removed, to ${day(outlook.through)}. Each comparison averages four weeks. These are whole fields, not one job title.</p>
    </section>
    ${stateValues ? `<section class="panel"><h2>${esc(STATES[state.w])}, every kind of job</h2>
      <table class="compare"><thead><tr><th scope="col">${day(outlook.through)} compared with</th><th scope="col">${esc(STATES[state.w])}</th><th scope="col">US</th></tr></thead>
      <tbody>${MM.changes(stateValues).map((row, i) => `<tr><th scope="row">${row.label}</th><td>${change(row.pct)}</td><td>${change(all[i].pct)}</td></tr>`).join('')}</tbody></table>
      <p class="fine">Indeed Hiring Lab, every kind of job advertised in the state.</p></section>` : ''}
    ${seasonPanel()}
    ${govPay(payFor)}
    ${marketPanels()}`;
}

function resultsShell(what) {
  return `<div class="results">
    <div class="bar">${searchForm(false)}</div>
    <section class="answer" aria-live="polite"><h1 tabindex="-1">Looking for ${esc(what)}…</h1><div class="skeleton"></div><div class="skeleton short"></div></section>
    <div class="content"></div></div>`;
}
/* the skeleton on a new page; otherwise the search box redrawn when the mode or the skills have changed */
function frame(what, options) {
  const signature = `${mode}|${state.k}|${gathering() ? titlesOf(state).join('|') : ''}`;
  if (!app.querySelector('.results') || options.top) { app.innerHTML = resultsShell(what); wireForm(); }
  else if (app.querySelector('.bar').getAttribute('data-shows') !== signature) { app.querySelector('.bar').innerHTML = searchForm(false); wireForm(); }
  app.querySelector('.bar').setAttribute('data-shows', signature);
}
function tabsBar() {
  return `<nav class="tabs" aria-label="Views">${[['jobs', 'Jobs'], ['who', 'Who’s hiring'], ['trend', 'Trend']].map(([id, text]) => `<a href="${esc(address({ ...state, t: id }))}" data-tab="${id}"${state.t === id ? ' aria-current="page"' : ''}>${text}</a>`).join('')}</nav>`;
}
const watched = () => (state.f ? -1 : kept.searches.findIndex(s => savedKey(s) === savedKey(state)));
const following = name => kept.firms.some(x => x.name === name);
function follow(name) {
  if (!following(name)) {
    /* the first company followed from a search at it brings along what was being looked for */
    if (!kept.firms.length && state.c && !wantedText(wanted())) kept.mine = Object.fromEntries(['q', 'a', 's', 'w', 'l'].map(key => [key, state[key]]));
    kept.firms = [...kept.firms, { name }].slice(-MORE.firms);
  }
  keep();
}
const followButton = name => `<button type="button" class="ghost" data-follow="${esc(name)}" aria-pressed="${following(name)}" aria-label="${following(name) ? 'Stop following' : 'Follow'} ${esc(name)}">${following(name) ? '✓ Following' : '＋ Follow'}</button>`;
const actions = () => `<div class="actions">${firmsOf(state).length === 1 && !state.f ? followButton(state.c) : ''}${state.f || (atFirms(state) && !state.c.includes('~')) ? '' : `
    <button type="button" class="ghost" data-watch aria-pressed="${watched() >= 0}" aria-label="${watched() >= 0 ? 'Stop watching this search' : 'Watch this search'}">${watched() >= 0 ? '✓ Watching' : '＋ Watch'}</button>${watched() >= 0 ? `
    <button type="button" class="link" data-remind="">Remind me weekly</button>` : ''}`}
  </div>`;
const within = () => (state.d === 1 ? 'Posted today or yesterday' : `Last ${state.d} days`);
/* the line under the headline: the days counted, and, when something else is narrowing the list, a badge and a way out */
const countedBy = parsed => {
  const on = narrowing(parsed);
  return `${within()}${on.length ? ` · <span class="active">Filtered: ${esc(on.join(' · '))}</span>` : ''}${on.length || state.d < 30 ? ' <button type="button" class="link" data-clear>Clear</button>' : ''}`;
};
/* the parts of that line that have something to say */
const line = (...parts) => `<p class="sub">${parts.filter(Boolean).join(' · ')}</p>`;
/* With US remote added to a place, the two are never one figure: "9 jobs in New Jersey" must not be nine remote ones. */
const withRemote = () => !!state.r && state.w !== 'all' && !placesOf(state).includes('remote');
function places_(cards) {
  if (!withRemote()) return where(state.w);
  const states = placesOf(state), test = S.placeTest(state.w), here = cards.filter(c => postings(c).some(test)).length;
  return `${whereSaid()} <small>${num(here)} ${states.some(isTown) ? 'there' : states.length > 1 ? 'in those states' : `in ${esc(STATES[states[0]])}`}, ${num(cards.length - here)} US remote</small>`;
}
const whereSaid = () => (withRemote() && placesOf(state).some(isTown) ? `${where(state.w)}, or US remote` : withRemote() ? `${either([...(placesOf(state).length > 8 ? [`in ${placesOf(state).length} states`] : [`in ${stateNames(placesOf(state)).join(', ')}`]), 'US remote'])}` : where(state.w));
/* jobs the headline counts and the list leaves out */
/* how many of these jobs have no known age: they are open today, and "last 30 days" cannot be said of them */
const undatedIn = cards => { const n = cards.filter(c => c.posted < 0).length; return n && `${num(n)} with no posting date`; };
const leftOut = cards => {
  const hidden = cards.filter(isHidden).length, sent = kept.noApplied ? cards.filter(c => !isHidden(c) && !offered(c)).length : 0;
  return [hidden && `${num(hidden)} hidden`, sent && `${num(sent)} applied, not listed`].filter(Boolean).join(' · ');
};
/* What is new in this search since it was last looked at, when it is a watched one. The first look of a day is noted,
   and the day before it is kept as the one to count from. */
function freshIn() {
  const at = watched();
  if (at < 0) return { isNew: () => false, since: undefined };
  const saved = kept.searches[at], since = sinceOf(saved), today = iso(new Date());
  if (saved.day !== today) {
    Object.assign(saved, { since, day: today });
    delete saved.seen; delete saved.fresh; delete saved.upto;       // lists of ads seen, kept by an earlier version
    keep();
  }
  return { isNew: S.postedSince(since), since };
}
const failed = () => '<h1 tabindex="-1">Those jobs did not load</h1><p>Check your connection.</p><button type="button" class="primary" data-retry>Try again</button>';
const rebuilt = () => '<h1 tabindex="-1">The jobs were just updated</h1><p>Reload to search the new list.</p><button type="button" class="primary" data-reload>Reload</button>';

/* the name over the results: what was typed, or the role's own name when that is what was typed. A level picked
   from the list takes the place of the rank in the words. */
function headName(parsed) {
  if (parsed.kind === 'firm') return parsed.name;
  if (parsed.multi) return either(parsed.multi.map(p => p.name = p.level && !parsed.level ? titled(p.query) : headName(p)));
  if (parsed.role && (S.wholeRole(parsed) || (parsed.role.short || []).includes(roles.norm(parsed.core).trim()))) return parsed.role.name;
  /* the rank typed is in the Level filter, so the name is the job without it */
  const said = state.l && state.l !== 'intern' && !S.hasJobWords(parsed.core) ? parsed.core.replace(/\b(senior|sr\.?|junior|jr\.?|lead|principal|staff|associate|entry[- ]level|interns?|internship)\b/gi, ' ').replace(/\s+/g, ' ').trim() : parsed.core;
  return titled(said || parsed.query);
}
function draw(header, body, options) {
  app.querySelector('.answer').innerHTML = header;
  app.querySelector('.content').innerHTML = body;
  const input = document.getElementById('q');
  adding = ''; app.querySelector('form.find')?.classList.remove('adding');
  if (input && document.activeElement !== input && mode === 'title') { input.value = gathering() ? '' : state.q; input.placeholder = titleHint(); }
  const form = app.querySelector('form.find');
  if (form && form.querySelector('#places').hidden) setWhere(form, state.w);      // not under the hand of someone picking
  if (state.t === 'trend') wireGovPay();
  if (options.focus) app.querySelector(options.focus)?.focus({ preventScroll: true });
  if (options.job !== undefined) app.querySelectorAll('.jobs a.open')[options.job]?.focus({ preventScroll: true });
}

async function results(options) {
  if (state.f && !kept.firms.length) return void go({ ...DEFAULTS }, { push: false });        // nothing followed yet
  if (atFirms(state) && state.t !== 'jobs') return void go({ t: 'jobs' }, { push: false });
  const mine = ++token, parsed = understood(state), firms = firmsOf(state);
  level = S.levelOf(state.l, parsed);
  parsed.name = headName(parsed);
  const crowd = parsed.multi && parsed.multi.length > 2 ? ` across ${parsed.multi.length} titles` : '';       // too many to name in a headline
  frame(parsed.kind === 'firm' ? `jobs at ${parsed.name}` : crowd ? `jobs${crowd}` : `${parsed.name} jobs`, options);
  let loaded;
  if (state.f) { kept.mine = Object.fromEntries(FITS.map(key => [key, state[key]])); keep(); }       // the filters picked for these companies stay theirs
  try { loaded = await load(parsed, state.w, firms); }
  catch { if (mine === token) app.querySelector('.answer').innerHTML = failed(); return; }
  if (mine !== token) return;
  const { plan, data, list } = loaded;
  if (!list.length && !parsed.ambiguous && parsed.kind === 'words') {
    const better = S.respell(state.q);
    if (S.obvious(state.q, better)) {
      corrected = { from: state.q, to: titled(better) };
      return void go({ q: corrected.to }, { push: false });
    }
  }
  if (parsed.multi) {
    /* a slip in any one of the titles is put right too, or it would quietly add nothing */
    const fixed = parsed.multi.map((p, i) => { const better = S.respell(p.query); return !loaded.parts[i].list.length && p.kind === 'words' && !firms.length && S.obvious(p.query, better) ? titled(better) : titlesOf(state)[i]; });
    if (fixed.some((t, i) => t !== titlesOf(state)[i])) return void go({ q: fixed[0], a: fixed.slice(1).join('|'), s: state.s, c: state.c, f: state.f, l: state.l, m: state.m, i: state.i }, { push: false });
  }
  /* the headline and pay count the titles that have the job's words; the rest are shown only when asked for, or when
     there are too few to stop there. A level typed or picked is the filter, so the rank need not be in the title. */
  const says = S.counts(parsed, !!(state.l || parsed.level)), inTitle = title => says(title);
  const every = S.group(S.filter(list, filters()));
  const exact = every.filter(c => inTitle(c.title));
  const broader = every.length - exact.length;
  const cards = state.b ? every : exact;
  if (plan.partial) seenTowns = { w: '' }; else countTowns(cards);
  let near = null;
  if (!parsed.ambiguous && !parsed.multi && !state.b && !firms.length && !plan.partial && cards.length < S.FEW) {
    /* neighbouring roles are only fetched for a short list */
    const ids = ((parsed.role && parsed.role.related) || []).filter(id => meta.roles[id]);
    const files_ = await Promise.all(ids.map(id => jobFile(`r/${id}.json`).catch(() => null)));
    if (mine !== token) return;
    const neighbours = ids.map((id, i) => ({ name: roles.by[id].name, ads: files_[i] ? S.ads([files_[i]], []) : [] }));
    const close = S.closeness(parsed), first = cards.filter(c => close(c.title) === 0);
    const found = S.related(parsed, first, parsed.extra.length && parsed.kind === 'role' ? S.ads(data, []) : list, neighbours, filters(), !state.l, Infinity);
    const others = state.o ? [...arranged(found.filter(x => !x.other)), ...arranged(found.filter(x => x.other))] : found;
    if (others.length) near = { exact: first, related: others.slice(0, RELATED), more: others.length > RELATED ? '+' : '' };
  }
  /* the same titles the list takes, so this figure and "new since" a week ago agree */
  const month = S.group(S.filter(list, filters({ days: 30 }))).filter(c => state.b || inTitle(c.title));
  const week = month.filter(c => c.age <= 7).length, noDate = undatedIn(cards);

  const { isNew, since } = freshIn();
  const fresh = cards.map(c => newPart(c, isNew)).filter(Boolean);
  if (openFresh) { if (openFresh === savedKey(state)) onlyNew = fresh.length > 0; openFresh = ''; }

  const inPlace = S.filter(loaded.sample, filters({ pay: 0, companies: [] })).filter(a => state.b || inTitle(a.title));
  const sample = state.b ? loaded.sample : loaded.sample.filter(a => inTitle(a.title));
  const f = { plan, data, summary: loaded.summary, list, sample, cards, fresh, isNew, since, broader, inTitle, near };
  const counted = loaded.summary && plan.partial && state.w === 'all' && !state.p && state.d === 30 && level === 'any' && !firms.length && !state.s && !parsed.level && !kept.noAgencies && !state.m && !state.i;
  const count = counted ? loaded.summary.n : near ? near.exact.length : cards.length, atLeast = plan.partial && !counted && count ? '+' : '';
  const unsearched = atLeast === '' && plan.partial && !counted && !count;      // none in the sample says nothing about the rest
  const asSkill = state.q && !state.a ? S.exactSkill(state.q) : null;
  /* a short list is named by what was typed, since that is what its exact matches say */
  const named = near ? titled(state.q) : parsed.name;
  const none = !count && !near && !unsearched && uncovered();          // nothing to watch, chart or filter
  if (none && state.t !== 'jobs') return void go({ t: 'jobs' }, { push: false });
  /* pay goes by the ads on the page: the same days, place and level */
  const pay = firms.length ? firmPayLine(S.group(S.filter(list, filters({ pay: 0 })).filter(a => state.b || inTitle(a.title)))) : loaded.sample.length ? payLine(near ? inPlace.filter(a => S.closeness(parsed)(a.title) === 0) : inPlace, plan.partial || plan.employer) : '';
  const header = none ? `<h1 tabindex="-1">No ${esc(titled(state.q))} jobs here</h1>` : parsed.ambiguous ? `<h1 tabindex="-1">Which ${esc(parsed.name)} job?</h1>` : unsearched
    ? `<div class="headrow"><h1 tabindex="-1">${esc(parsed.name)} jobs: pick your state</h1>${actions()}</div>${line(countedBy(parsed), 'no match among the newest ads, and the rest have not been searched')}`
    : `<div class="headrow"><h1 tabindex="-1">${near && !count ? `No exact ${esc(named)} jobs${esc(atText())} ${whereSaid()}` : `<span class="big">${num(count)}${atLeast}</span> ${parsed.kind === 'firm' ? `${count === 1 ? 'job' : 'jobs'} at ${esc(named)}` : `${crowd ? '' : `${esc(named)}${state.b ? ' and similar' : ''} `}${count === 1 ? 'job' : 'jobs'}${crowd}${esc(atText())}`} ${places_(near ? near.exact : cards)}`}</h1>${actions()}</div>
    ${line(countedBy(parsed), atLeast && (parsed.multi ? 'only the newest ads of a very broad title are counted' : 'counted among the newest 1,500 ads'), counted && countedOn(),
      state.d > 7 && week && !plan.partial && !near && watched() < 0 && `<b>${num(week)}</b> in the last 7`, noDate, fresh.length && `<b class="hot">${num(fresh.length)} new ${sinceText(since)}</b>`, leftOut(near ? near.exact : cards), pay)}
    ${corrected && corrected.to === state.q ? `<p class="sub">You typed “${esc(corrected.from)}”.</p>` : ''}
    ${asSkill ? `<p class="broader"><button type="button" class="chip" data-addskill="${asSkill}">Search ads that mention ${esc(S.skillName(asSkill))}</button></p>` : ''}
    ${state.o === 'fit' ? '<p class="fine cvbar">Best fit for your resume first. <button type="button" class="link" data-resume>Change your resume</button></p>' : ''}
    ${state.f ? '<p class="fine">What you set here is kept, and used each time you open Bearings.</p>' : ''}
    <p class="broader" id="firm" hidden></p>${parts()}`;
  const first = parsed.multi && parsed.multi[0];
  const body = parsed.ambiguous ? '' : state.t === 'who' ? whoTab(parsed, f) : state.t === 'trend' ? (first ? trendTab(first, f, first, `This is the field of ${esc(first.name)}, the first title in your search.`) : trendTab(parsed, f)) : jobsTab(parsed, f);
  draw(header, parsed.ambiguous ? empty(parsed, list) : (none || atFirms(state) ? '' : tabsBar()) + `<div class="tab" data-view="${state.t}">${body}</div>`, options);
  document.title = `${parsed.kind === 'firm' ? `Jobs at ${parsed.name}` : `${crowd ? `Jobs${crowd}` : `${parsed.name} jobs`}${atText()}`} ${whereSaid()} · ${NAME}`;
  if (parsed.kind === 'words' && !firms.length) offerFirms(exact.length, mine);
  if (firms.length === 1 && !state.f && !month.length) {
    const gaps = await jobFile('firms.json').catch(() => null), down = gaps && S.downFirm(gaps.down, firms[0]);
    if (mine !== token) return;
    if (down) sayDown(down, gaps, 0);
  }
  if (state.f) { seenMine(); }
  if (state.t === 'jobs' && !cards.length && !near && !parsed.ambiguous) nearby(parsed, mine);
  if (app.querySelector('#also')) alsoSearch(parsed, mine);          // only a short list has the row, and pays for its files
}

/* A company typed as a title still finds the titles that name it. Its own jobs are one tap away, and with no title found so
   are the companies with a name like the one typed. */
async function offerFirms(found, mine) {
  const file = S.firmNames(state.q), rows = file ? await jobFile(file).catch(() => []) : [];
  if (mine !== token) return;
  const hit = S.firmTyped(rows, state.q), at = app.querySelector('#firm');
  const chip = (name, n) => `<button type="button" class="chip" data-set='${esc(JSON.stringify({ ...FRESH, q: '', c: name, t: 'jobs' }))}'>${esc(name)} <small>${plural(n, 'job')}</small></button>`;
  if (hit && at) { at.innerHTML = `<button type="button" class="chip" data-set='${esc(JSON.stringify({ ...FRESH, q: '', c: hit, t: 'jobs' }))}'>See every job at ${esc(hit)}</button>`; at.hidden = false; }
  if (hit || !at) return;
  const gaps = await jobFile('firms.json').catch(() => null), down = gaps && S.downFirm(gaps.down, state.q, found), why = inGroup(gaps, 'undated', state.q) ? 'it has no office job here right now' : inGroup(gaps, 'missing', state.q) ? 'its jobs are not in the data right now' : '';
  if (mine !== token) return;
  if (down) return sayDown(down, gaps, found, S.nearFirms(rows, state.q).map(f => chip(f.name, f.n)));
  if (why) { at.innerHTML = `<b>${esc(titled(state.q))}</b>: ${why}. <a href="?t=companies" data-tab="companies">Which companies are here?</a>`; at.hidden = false; return; }
  const near = found ? [] : S.nearFirms(rows, state.q);
  if (near.length) { at.innerHTML = `<span class="fine">Looking for a company?</span> ${near.map(f => chip(f.name, f.n)).join(' ')}`; at.hidden = false; }
}

/* why there is nothing from a company whose hiring site is down: in place of "no match" when the list is empty, else above it */
function sayDown(firm, gaps, found, near = []) {
  const box = found ? null : app.querySelector('.tab .empty'), at = app.querySelector('#firm');
  const also = near.length ? `<span class="fine">Looking for another company?</span> ${near.join(' ')}` : '';
  if (box) box.innerHTML = `<h2>No ${esc(firm.name)} jobs here right now</h2><p>${downSaid(gaps)}</p><p>${followButton(firm.as)}</p>`;
  if (at) { at.innerHTML = box ? also : `<b>${esc(firm.name)}</b> has no ads of its own here right now. ${downSaid(gaps)}`; at.hidden = !at.innerHTML; }
}

/* a role as the market figures and government pay read it */
const roleSearch = id => ({ kind: 'role', query: roles.by[id].name, core: roles.by[id].name, role: roles.by[id], name: roles.by[id].name, extra: [], words: S.words(roles.by[id].name), level: null, choices: [] });

async function skillResults(options) {
  const mine = ++token, ids = chosen(), what = skillsText(ids);
  level = state.l || 'any';
  frame(`${what} jobs`, options);
  let loaded;
  try { [loaded] = await Promise.all([loadSkills(ids), readyFor(state.w)]); }
  catch (error) { if (mine === token) app.querySelector('.answer').innerHTML = error.stale ? rebuilt() : failed(); return; }
  if (mine !== token) return;
  const { list, rare } = loaded;
  const takes = inRole(state.j), own = list.filter(takes);
  const cards = S.group(S.filter(own, filters()));
  countTowns(cards);
  const week = (state.d === 30 ? cards : S.group(S.filter(own, filters({ days: 30 })))).filter(c => c.age <= 7).length;
  /* the roles are counted before one is picked, so the others stay on offer */
  const roles_ = S.byRole(state.j ? S.group(S.filter(list, filters())) : cards, S.filter(list, filters({ pay: 0, companies: [], days: 30 })));
  const also = S.paired(cards, ids);
  const { isNew, since } = freshIn();
  const fresh = cards.map(c => newPart(c, isNew)).filter(Boolean);
  if (openFresh) { if (openFresh === savedKey(state)) onlyNew = fresh.length > 0; openFresh = ''; }
  const inPlace = S.filter(own, filters({ pay: 0, companies: [] }));
  /* "Other titles" are outside every role, so no role's field speaks for them */
  const top = state.j === 'other' ? undefined : state.j || (roles_.find(r => r.id) || {}).id;
  const parsed = state.j && state.j !== 'other' ? roleSearch(state.j) : { kind: 'skills', core: what, query: what, role: null, name: what, extra: [], words: [], level: null, choices: [] };
  const field = top ? roleSearch(top) : { ...parsed, query: '' };
  const fieldNote = !top ? 'No trend is published by skill. Choose the field closest to yours.'
    : state.j ? '' : `No trend is published by skill. This is the field of ${esc(roles.by[top].name)}, the most common role here.`;
  const f = { plan: { files: [], partial: false }, summary: null, list: own, sample: own, cards, fresh, isNew, since, roles: roles_, total: roles_.reduce((t, r) => t + r.jobs, 0), paired: also };
  const named = state.j && state.j !== 'other' ? `${roles.by[state.j].name} ` : '';
  const header = `<div class="headrow"><h1 tabindex="-1"><span class="big">${num(cards.length)}</span> ${esc(named)}${cards.length === 1 ? 'job mentions' : 'jobs mention'} ${esc(what)}${esc(atText())} ${places_(cards)}</h1>${actions()}</div>
    ${line(countedBy(null), state.j === 'other' && 'titles outside the listed roles', state.d > 7 && week && watched() < 0 && `<b>${num(week)}</b> in the last 7`, undatedIn(cards), fresh.length && `<b class="hot">${num(fresh.length)} new ${sinceText(since)}</b>`, leftOut(cards),
      !list.length ? '' : firmsOf(state).length ? firmPayLine(S.group(S.filter(own, filters({ pay: 0 })))) : payLine(inPlace, false))}${parts()}`;
  if (state.t === 'jobs') {
    const listed = onlyNew && fresh.length ? fresh : cards;
    try { await addLinks(rare, [...skillFeed(shownCards(listed), roles_).slice(0, shown), ...(showHidden ? listed.filter(isHidden) : [])]); }
    catch (error) { if (mine === token) app.querySelector('.answer').innerHTML = error.stale ? rebuilt() : failed(); return; }
    if (mine !== token) return;
  }
  const body = state.t === 'who' ? whoTab(parsed, f) : state.t === 'trend' ? trendTab(field, f, parsed, fieldNote) : skillJobsTab(parsed, f);
  draw(header, tabsBar() + `<div class="tab" data-view="${state.t}">${body}</div>`, options);
  document.title = `${what} jobs${atText()} ${whereSaid()} · ${NAME}`;
}

/* ---------- the whole market (under Trend), and your own money (a page of its own) ---------- */
function monthly(a, b, fn) {
  const other = new Map(b);
  return a.filter(([m]) => other.has(m)).map(([m, v]) => [m, fn(v, other.get(m))]);
}
const ratios = () => monthly(outlook.runway.openings, outlook.runway.unemployed, (o, u) => o / u);
function ratioNow() { return ratios().at(-1)[1]; }
const before = series => { const v = series.filter(([m]) => m.startsWith('2019')).map(x => x[1]); return v.reduce((a, b) => a + b, 0) / v.length; };
function runway() {
  if (!outlook) return NO_FIGURES;
  return `<section class="panel" id="money"><h1 tabindex="-1">How long your money lasts</h1>
      <form class="money-form">
        ${[['savings', 'Savings you can use', '$'], ['severance', 'Severance, after tax', '$'], ['spend', 'Essential spending a month', '$'], ['health', 'Health insurance a month (COBRA or other), if not in spending', '$'], ['benefit', 'Unemployment benefit a week', '$'], ['weeks', 'Weeks the benefit lasts', '']].map(([id, text, mark]) => `<label><span>${text}</span><span class="input">${mark}<input type="text" inputmode="numeric" autocomplete="off" name="${id}" value="${esc(mark ? T.commas(kept.money[id]) : kept.money[id] ?? '')}"${id === 'health' ? ' placeholder="Optional"' : ''}></span></label>`).join('')}
        <label class="check"><input type="checkbox" name="taxed"${kept.money.taxed === false ? '' : ' checked'}> Take 12% off the benefit for tax (a planning guess: yours depends on income and state)</label>
      </form>
      <p id="runwayResult" class="lead" aria-live="polite"></p>
      <p class="fine">Your figures stay in this browser. In some states severance delays or lowers unemployment benefits. Benefit amounts and length differ by state: check yours at <a href="https://www.careeronestop.org/LocalHelp/UnemploymentBenefits/unemployment-benefits.aspx" target="_blank" rel="noopener">CareerOneStop</a>. For health coverage, check your COBRA notice or <a href="https://www.healthcare.gov/unemployed/" target="_blank" rel="noopener">HealthCare.gov</a>.</p>
    </section>`;
}
/* level: the heading's rank, 2 under a search's Trend tab and 1 where it is the whole page */
function marketPanels(level = 2) {
  if (!outlook) return NO_FIGURES;
  const r = outlook.runway, last = s => s.at(-1)[1];
  /* null when that month was never published, rather than some other month's figure */
  const yearAgo = s => { const [month] = s.at(-1); const hit = s.find(([m]) => m === `${Number(month.slice(0, 4)) - 1}${month.slice(4)}`); return hit ? hit[1] : null; };
  const ratio = ratios(), now = last(ratio), then = before(ratio), weeks = last(r.median_weeks), weeksThen = before(r.median_weeks), layoffs = last(r.layoff_rate), layoffsThen = before(r.layoff_rate);
  const harder = [now < then * 0.95, weeks > weeksThen * 1.05, layoffs > layoffsThen * 1.05];
  const worse = ['fewer openings for each unemployed person', 'longer spells of unemployment', 'more layoffs'].filter((_, i) => harder[i]);
  const listed = worse.length > 1 ? `${worse.slice(0, -1).join(', ')} and ${worse.at(-1)}` : worse[0];
  const verdict = harder[0] && harder[1] ? `Yes, it is harder than in 2019: ${listed}.${harder[2] ? '' : ' Layoffs are not unusually high.'}`
    : worse.length ? `It is mixed: compared with 2019 there are ${listed}, but not every measure is worse.` : 'Not by these measures: openings, time unemployed and layoffs are about as good as in 2019, or better.';
  const when = series => `<small>${C.monthYear(series.at(-1)[0])}</small>`;
  const u = r.unemployed, parts = [['Under 5 weeks', last(r.under5)], ['5 to 14 weeks', last(r.weeks5_14)], ['15 to 26 weeks', last(r.weeks15_26)], ['Over 6 months', last(r.weeks27)]];
  const sum = parts.reduce((t, p) => t + p[1], 0);
  const months = r.u3.map(x => x[0]), at = series => { const m = new Map(series); return months.map(x => (m.has(x) ? m.get(x) : null)); };
  const tru = outlook.true_rate.series;
  const rate = (title, series, explain) => `<div class="stat"><b>${last(series).toFixed(1)}%</b><span>${title}</span><small>${explain}${yearAgo(series) == null ? '' : ` A year earlier: ${yearAgo(series).toFixed(1)}%.`}</small></div>`;
  const apps = outlook.applications;
  const off = outlook.layoffs;
  return `<h${level} class="part" id="market" tabindex="-1">Whole job market</h${level}>
    <section class="panel"><h2>Is it bad for everyone?</h2>
      <p class="lead">${verdict}</p>
      <table class="compare"><thead><tr><th scope="col"></th><th scope="col">Latest</th><th scope="col">2019</th></tr></thead><tbody>
        <tr><th scope="row">Openings for every 100 unemployed people ${when(ratio)}</th><td><b>${Math.round(now * 100)}</b></td><td>${Math.round(then * 100)}</td></tr>
        <tr><th scope="row">Typical spell (median), weeks ${when(r.median_weeks)}</th><td><b>${weeks.toFixed(1)}</b></td><td>${weeksThen.toFixed(1)}</td></tr>
        <tr><th scope="row">Layoffs in a month, % of all jobs ${when(r.layoff_rate)}</th><td><b>${layoffs.toFixed(1)}%</b></td><td>${layoffsThen.toFixed(1)}%</td></tr>
        <tr><th scope="row">Unemployment, management and professional work ${when(r.professional)}</th><td><b>${last(r.professional).toFixed(1)}%</b></td><td>${before(r.professional).toFixed(1)}%</td></tr>
      </tbody></table>
      <p class="fine">Bureau of Labor Statistics, through FRED: the latest month published for each. 2019 is that year’s average.</p>
    </section>
    <section class="panel"><h2>Three ways to count the unemployed</h2>
      <div class="tiles rates">
        ${rate('Official rate (U-3)', r.u3, 'No job and looked in the past 4 weeks.')}
        ${rate('Broad rate (U-6)', r.u6, 'Adds those who gave up, and part-timers who want full time.')}
        ${rate('“True” rate (LISEP)', tru, `No full-time job, or earning under ${k(outlook.true_rate.pay_floor)}.`)}
      </div>
      ${C.line({ dates: months, series: [{ name: 'Official', values: at(r.u3), color: '--series-1' }, { name: 'Broad', values: at(r.u6), color: '--series-2' }, { name: 'True', values: at(tru), color: '--series-3' }], unit: '%', digits: 1, label: 'Unemployment since 2019, counted three ways' })}
      <p class="fine">Bureau of Labor Statistics and the <a href="${esc(outlook.true_rate.url)}" target="_blank" rel="noopener">Ludwig Institute for Shared Economic Prosperity</a>, to ${C.monthYear(r.u3.at(-1)[0])}.</p>
    </section>
    <section class="panel"><h2>How long people have been looking</h2>
      <p>Of the <b>${(last(u) / 1000).toFixed(1)} million</b> unemployed, <b>${Math.round((last(r.weeks27) / sum) * 100)}%</b> have been looking for more than six months.</p>
      <div class="split" role="img" aria-label="${parts.map(([n, v]) => `${n}: ${Math.round((v / sum) * 100)}%`).join(', ')}">${parts.map(([, v], i) => `<i class="d${i}" style="flex:${v}"></i>`).join('')}</div>
      <ul class="key">${parts.map(([n, v], i) => `<li><i class="d${i}"></i>${n}<b>${Math.round((v / sum) * 100)}%</b></li>`).join('')}</ul>
      <p class="fine">These are searches still going on, so finished searches can run longer.</p>
    </section>
    <section class="panel"><h2>Your competition</h2>
      <p>Some ways in are far less crowded than others.</p>
      <table class="compare"><thead><tr><th scope="col">How the person hired got in</th><th scope="col">Applications per hire</th></tr></thead><tbody>${Object.entries(apps.per_hire).sort((a, b) => a[1] - b[1]).map(([how, n]) => `<tr><th scope="row">${esc(how)}</th><td><b>${Math.round(n)}</b></td></tr>`).join('')}</tbody></table>
      <p><b>A referral is the shortest road.</b> Use “Who’s hiring” to pick the employers worth asking people about.</p>
      <p class="fine"><a href="${esc(apps.url)}" target="_blank" rel="noopener">${esc(apps.source)}</a>: ${num(apps.employers)} employers, ${esc(apps.period)}. Only employers who hire through Greenhouse, which lean toward tech and corporate work and are mostly larger ones.</p>
      <h3>Openings for every 100 unemployed people</h3>
      ${C.line({ dates: ratio.map(x => x[0]), series: [{ name: 'Openings per 100 unemployed', values: ratio.map(x => x[1] * 100), color: '--series-1' }], label: 'Job openings for every 100 unemployed people since 2019' })}
      <p>Announced job cuts so far this year: <b>${num(off.ytd)}</b>, against ${num(off.prev_ytd)} a year earlier. <a href="${esc(off.url)}" target="_blank" rel="noopener">Challenger, ${esc(off.report)}</a></p>
    </section>`;
}
function wireRunway() {
  const form = app.querySelector('.money-form');
  if (!form) return;
  const show = () => {
    const v = Object.fromEntries([...new FormData(form)].map(([key, text]) => [key, T.readMoney(text)]));
    v.taxed = form.taxed.checked;
    kept.money = v; keep();
    const out = app.querySelector('#runwayResult');
    if (!v.spend) { out.textContent = 'Fill in your monthly spending to see.'; return; }
    const months = MM.runway(v), longShare = outlook.runway.long_share.at(-1)[1];
    const lasts = months >= 120 ? 'Ten years or more' : months < 0.05 ? '0.0 months' : months < 0.5 ? 'Less than half a month' : `About ${months < 24 ? months.toFixed(1) : Math.round(months)} months`;
    const to = months >= 0.5 && months < 120 ? ` (to ${C.monthYear(`${MM.runsOut(months, iso(new Date()))}-01`)})` : '';
    out.innerHTML = `<b>${lasts}${to}</b> · $${num(Math.round(v.spend + (v.health || 0)))}/mo out. That takes your savings to $0. ${Math.round(longShare)}% of all unemployed people have been looking for more than 6 months.${v.health ? '' : ' <small>Nothing is counted for health insurance.</small>'}`;
  };
  form.addEventListener('input', show);
  form.addEventListener('submit', e => e.preventDefault());
  /* thousands get their commas once a figure is typed, so 30,000 is not read as 300,000 */
  form.addEventListener('focusout', event => {
    const input = event.target;
    if (input.type !== 'text' || input.name === 'weeks') return;
    const value = T.readMoney(input.value);
    if (value !== '') input.value = T.commas(value);
  });
  show();
}

/* ---------- drawing ---------- */
const method = () => `<div class="method"><h1 tabindex="-1">About the data</h1>
  <h2>Jobs</h2><p>Ads from the last ${meta.days} days on employers’ own hiring systems, gathered daily by the open <a href="https://github.com/stapply-ai/ats-scrapers" target="_blank" rel="noopener">ats-scrapers</a> dataset. This is a large part of the market, not all of it: many employers use systems it does not read, and Indeed and LinkedIn carry ads it does not. <a href="?t=companies" data-tab="companies">See which companies are here</a>.</p>
  ${meta.down ? `<p><b>Hiring sites that are down.</b> iCIMS, a hiring system many companies use, went offline on December 17, 2026 after a security incident (<a href="https://icimsstatuspage.statuspage.io/" target="_blank" rel="noopener">its updates</a>). ${num(meta.down[0])} large companies and about ${num(Math.round(meta.down[1] / 100) * 100)} smaller ones have no jobs here because of it. Their old ads are not shown, since the links do not open. Their jobs return by themselves as the sites come back.</p>` : ''}
  <p><b>No posting date.</b> Google, Meta, Tesla and many other large employers use systems that give none. Their jobs are open today, so they are here, and each says “No posting date”${meta.undated ? ` (${num(meta.undated)} today)` : ''}. Their age is not known, so they come after the jobs of the last two weeks, never count as new, and are left out when you pick fewer than ${meta.days} days. Bearings writes down the day it first sees each one. Ads that turn up after that say “First seen 3 days ago” and are treated like any other. Smaller employers that give no date are left out.</p>
  <p><b>Old ads with a new date.</b> Some employers put today’s date on an ad that has been up for weeks. Bearings has kept the dates of every ad since ${day(meta.dates_since)}. When an ad’s date has jumped by a week or more, its card says so, like “Posted 2 days ago · earlier date: Oct 1”, and it does not count as new${meta.redated ? ` (${num(meta.redated)} ads today)` : ''}. That is not proof of a fake job: a role can reopen, and some hiring systems change dates by themselves. An ad taken down and posted again under a new link is not caught.</p>
  <p>Office and professional titles only. Store, restaurant, driving, trade, clinical and teaching jobs are left out. One employer’s same title in the same place counts once. A job may already be filled even though its ad is still up. Staffing and recruiting firms are labeled and left out of the employer ranking; they are known by name, so some will be missed.</p>
  <p><b>Levels.</b> A level in the title comes first: “Senior”, “Staff”, “Engineer II”. When the title names none, the years of experience the ad asks for decide: up to 2 is early career, 3 to 5 is mid level, 6 or more is senior. A program reads those years from the ad’s wording and can get one wrong. Ads that give neither are under “Level not stated”.</p>
  <p><b>Cities and distance.</b> Distance is a straight line between towns, not a drive. An ad that names only a state is not in a city search. Town positions are from <a href="https://www.geonames.org" target="_blank" rel="noopener">GeoNames</a> (CC BY 4.0).</p>
  <p><b>Details.</b> The degree, years, skills, office days, travel, visa and clearance facts are picked out of each ad by a program. Only what an ad says outright is shown, so a missing one means “not said”. Most ads reach Bearings a few days before their text does${meta.textless ? ` (${num(meta.textless)} are waiting for it today)` : ''}. Until then the card says “Pay not known yet” and its level comes from the title alone. The full description is shown where the employer’s hiring system lets any site read it (Greenhouse, Lever, SmartRecruiters and Ashby). It is loaded from them when you ask, and no copy is kept here.</p>
  <p><b>Industry.</b> The ads do not say it, so it is worked out by company: about half of the jobs are at large or well-known companies, the Fortune 1000 among them, sorted by hand and checked against the sector Fortune gives each. The rest are sorted by a program that reads the company’s name and ads. In two samples of about 100 of those, about 19 in 20 looked right. ${meta.placed ? `${num(meta.jobs - meta.placed)} jobs are at companies it could not place, under “Industry not known”. ` : ''}A company can be in two. AI means a company whose own business is AI.</p>
  <p><b>Jobs from your resume.</b> Your browser reads the file. It is not uploaded, and no AI is used. Bearings looks for job titles, ${num(meta.skills.length)} skills, dates and a place, and keeps only those, in this browser. “Your skills also point to” compares them with what each role’s ads ask for. A strong fit has at least three of the skills the ad names and the years it asks for. It is a comparison of words, not a judgement of you.</p>
  <p>“Manages people” and “No direct reports” are shown only when the ad’s own words say so. Most ads do not say, so a job with neither label may still come with a team.</p>
  <h2>Pay</h2><p>${num(meta.paid)} of ${num(meta.jobs)} ads give pay. For ${num(meta.paid_text)} it comes from the figures stated in the ad’s wording, read by a program that can get one wrong: check the ad. For the other ${num(meta.paid - meta.paid_text)} it comes from the pay fields of the employer’s hiring system. “From $65k” means the ad gives only where pay starts, and “See the ad for pay” that it mentions pay in a way the program could not read, or, for Meta and TikTok, lists it in a part of the page Bearings is not given. A figure from a visa filing notice is left out. Nothing is estimated. “Typical” pay takes the middle of each range, one figure per employer, then the middle half of those, so single ads can sit well outside it. With under 10 employers only one middle figure is shown. Staffing agencies and ads giving only one end of a range are left out of it.</p>
  ${meta.skills ? `<h2>Skills</h2><p>${num(meta.skills.filter(s => s.n).length)} skills are tracked. An ad is tagged with one only when its title or wording names it, with extra care for words that also mean something else. An employer’s ads are not tagged with its own product unless the title names it. Ads that ask for a skill in other words are missed, and an ad that only mentions it in passing can be counted.</p>` : ''}
  <h2>Market figures</h2><p>Job-ad trends: <a href="https://github.com/hiring-lab/job_postings_tracker" target="_blank" rel="noopener">Indeed Hiring Lab</a> (CC BY 4.0). Unemployment, openings, hires and layoffs: Bureau of Labor Statistics through FRED. True rate: LISEP. Government pay: BLS Occupational Employment and Wage Statistics. Announced cuts: Challenger, Gray &amp; Christmas.</p>
  <p>${VOUCH}</p>
  <h2>Privacy</h2><p>No account, no tracking. Saved searches, companies you follow, saved, hidden and applied jobs, what was found in your resume, and your runway figures stay in this browser. Opening Details on some jobs reads the ad from the employer’s hiring system, which sees a visit as it would if you opened the ad.</p>
  <p><button type="button" class="ghost" data-forget>Forget everything saved on this device</button></p></div>`;

function render(options = {}) {
  const badge = document.getElementById('savedCount');
  badge.textContent = kept.jobs.length || '';
  badge.hidden = !kept.jobs.length;
  if (state.o === 'fit' && !R) return void resumeReady().then(() => render(options)).catch(() => go({ o: '' }, { push: false }));
  if (location.hash === '#about') { token++; app.innerHTML = method(); }
  else if (state.k) return void skillResults(options);
  else if (state.q || state.c || state.f) return void results(options);
  else {
    token++;
    if (state.t === 'runway') { app.innerHTML = `<div class="solo">${runway()}</div>`; wireRunway(); }
    else if (state.t === 'trend') app.innerHTML = `<div class="solo">${marketPanels(1)}</div>`;
    else if (state.t === 'saved') app.innerHTML = `<div class="solo">${savedJobs() || '<div class="notice"><h1 tabindex="-1">No saved jobs yet</h1><p>Tap the bookmark on any job to keep it here and track where you are with it.</p></div>'}${savedSearches()}${firmsPanel(true)}</div>`;
    else if (state.t === 'companies') { app.innerHTML = companiesPage(); wireCompanies(); }
    else if (state.t === 'resume') { app.innerHTML = resumePage(); wireResume(); }
    else { app.innerHTML = home(); wireForm(); }
    if (state.t === 'saved' || state.t === 'jobs') { wireHome(); wireMine(); }
    document.title = state.t === 'companies' ? `Companies · ${NAME}` : state.t === 'resume' ? `Jobs from your resume · ${NAME}` : state.t === 'runway' ? `Runway · ${NAME}` : state.t === 'trend' ? `Job market · ${NAME}` : `${NAME} · Who’s hiring for your job, and how tough is it?`;
  }
  if (options.top) scrollTo(0, 0);
  if (options.focus) app.querySelector(options.focus)?.focus({ preventScroll: true });
}

/* a card as it is kept in the saved list */
const entry = card => ({ url: card.url, print: card.print, title: card.title, company: card.company, place: placeText(card), money: payText(card), added: iso(new Date()) });
/* one listener for every button and in-page link */
document.addEventListener('click', event => {
  const hit = event.target.closest('[data-tab],[data-set],[data-filters],[data-more],[data-job],[data-hide],[data-applied],[data-showhidden],[data-clear],[data-remind],[data-example],[data-details],[data-untitle],[data-watch],[data-share],[data-state],[data-drop],[data-unsave],[data-go],[data-retry],[data-forget],[data-home],[data-saved],[data-newonly],[data-mode],[data-unskill],[data-addskill],[data-role],[data-allroles],[data-toggle],[data-reload],[data-pick],[data-jump],[data-savedtab],[data-unhide],[data-unhideall],[data-preset],[data-level],[data-add],[data-follow],[data-mine],[data-firmgo],[data-trade],[data-trades],[data-resume]');
  if (!hit || event.metaKey || event.ctrlKey || event.shiftKey) return;
  const d = hit.dataset;
  if (hit.tagName === 'A') event.preventDefault();
  if (d.tab === 'companies' || d.tab === 'runway' || d.market !== undefined) go({ ...DEFAULTS, t: d.tab }, { top: true, focus: 'h1' });
  else if (d.resume !== undefined) go({ ...DEFAULTS, t: 'resume' }, { top: true, focus: 'h1' });
  else if (d.filters !== undefined) { filtersOpen = !filtersOpen; render({ focus: '[data-filters]' }); }
  else if (d.level !== undefined) {
    const now = level === 'any' ? [] : level.split(','), next = LEVELS.filter(l => (l === d.level ? !now.includes(l) : now.includes(l)));
    go({ l: next.join(',') || (!state.k && understood(state).level ? 'any' : '') }, { push: false, focus: `[data-level="${d.level}"]` });
  } else if (d.add !== undefined) {
    const input = document.getElementById('q');
    adding = d.add; input.value = ''; input.placeholder = ADD_HINT[adding];
    input.form.classList.add('adding'); input.form.querySelector('.addnote').textContent = `${ADD_HINT[adding]} to this search:`;
    input.focus(); input.scrollIntoView({ block: 'center' });
  } else if (d.follow !== undefined) {
    if (following(d.follow)) { kept.firms = kept.firms.filter(x => x.name !== d.follow); keep(); } else follow(d.follow);
    firmsOpen = !!hit.closest('.firmlist');
    render({ focus: `[data-follow="${CSS.escape(d.follow)}"]` });
  } else if (d.mine !== undefined) go({ ...DEFAULTS, ...kept.mine, f: 1 }, { top: true, focus: 'h1' });
  else if (d.firmgo !== undefined) go({ ...FRESH, q: '', c: d.firmgo, w: 'all', t: 'jobs' }, { top: true, focus: 'h1' });
  else if (d.tab !== undefined) {
    const searching = state.q || state.k;
    go({ t: d.tab }, { top: !searching });
    if (searching) requestAnimationFrame(() => { const tabs = app.querySelector('.tabs'); if (tabs && tabs.getBoundingClientRect().top < 0) tabs.scrollIntoView(); });
  } else if (d.jump !== undefined) {
    const to = document.getElementById(d.jump);
    if (to) { to.focus({ preventScroll: true }); to.scrollIntoView(); }
  } else if (d.pick !== undefined) {
    if (!draft.includes(d.pick) && draft.length < S.MOST) draft = [...draft, d.pick];
    drawForm('#q');
  } else if (d.preset !== undefined) {
    draft = S.chosenSkills(d.preset);
    runSkills(document.getElementById('w').value);
  } else if (d.mode !== undefined) {
    if (mode !== d.mode) { mode = d.mode; drawForm(`[data-mode="${d.mode}"]`); }
  } else if (d.unskill !== undefined) {
    if (hit.closest('form.big')) { draft = draft.filter(id => id !== d.unskill); drawForm('#q'); }
    else { draft = chosen().filter(id => id !== d.unskill); runSkills(state.w); }
  } else if (d.addskill !== undefined) {
    draft = [...new Set([...chosen(), d.addskill])].slice(0, S.MOST);
    mode = 'skills';
    runSkills(state.w);
  } else if (d.allroles !== undefined) {
    const open = hit.closest('.pivot').querySelector('.strip2').classList.toggle('all');
    hit.setAttribute('aria-expanded', String(open));
    hit.textContent = hit.textContent.replace(open ? '▾' : '▴', open ? '▴' : '▾');
  } else if (d.role !== undefined) go({ j: state.j === d.role ? '' : d.role, c: '' }, { push: false, focus: `[data-role="${d.role}"]` });
  else if (d.toggle !== undefined) {
    const id = d.toggle, focus = `[data-toggle="${id}"]`;
    const key = { agencies: 'noAgencies', applied: 'noApplied' }[id];
    if (key) { kept[key] = !kept[key]; keep(); render({ focus }); }
    else go({ [id]: state[id] ? 0 : 1 }, { push: false, focus });
  }
  else if (d.trade !== undefined) {
    const now = S.industryList(state.i).map(x => x.id), next = now.includes(d.trade) ? now.filter(x => x !== d.trade) : [...now, d.trade];
    go({ i: S.industryList(next.join(',')).map(x => x.id).join(',') }, { push: false, focus: `[data-trade="${d.trade}"]` });
  } else if (d.trades !== undefined) { allIndustries = true; render({ focus: '[data-trade]' }); }
  else if (d.reload !== undefined) location.reload();
  else if (d.set !== undefined) {
    const change = JSON.parse(d.set);
    go(change, { top: !!change.c || 'q' in change, focus: 'q' in change || change.c || change.s !== undefined || change.w ? '.answer h1' : '[data-filters]' });
  }
  else if (d.clear !== undefined) {
    /* every filter off, the level typed in the title among them */
    kept.noAgencies = kept.noApplied = false; keep(); onlyNew = false;
    const typed = !state.k && understood(state).level, firms = atFirms(state) ? {} : { c: '', f: 0 };      // at a company, the company is the search
    if (state.d === 30 && !state.p && !state.s && (atFirms(state) || !firmsOf(state).length) && state.l === (typed ? 'any' : '') && !state.r && !state.m && !state.i) render({ focus: '[data-filter="d"]' });
    else go({ d: 30, p: 0, x: 0, u: 0, r: 0, m: 0, i: '', s: '', ...firms, l: typed ? 'any' : '' }, { push: false, focus: '[data-filter="d"]' });
  } else if (d.showhidden !== undefined) { showHidden = !showHidden; render({ focus: '[data-showhidden]' }); }
  else if (d.hide !== undefined) {
    const card = onScreen.get(hit.closest('.job').dataset.key), ids = postings(card).flatMap(a => S.hideKeys(a));
    const rest = kept.hidden.filter(id => !ids.includes(id)), hiding = !isHidden(card);
    kept.hidden = hiding ? [...ids, ...rest].slice(0, 9000) : rest;
    kept.hiddenJobs = S.hiddenAfter(kept.hiddenJobs, ids, kept.hidden, hiding && { ...entry(card), ids });
    hiddenSet = null; keep(); render({ focus: '[data-showhidden]' });
  } else if (d.applied !== undefined) {
    const key = hit.closest('.job').dataset.key, card = onScreen.get(key), at = recordOf(card);
    if (at < 0) kept.jobs.unshift({ ...entry(card), stage: 'Applied', marked: true });
    else if (kept.jobs[at].stage === 'Saved') kept.jobs[at].stage = 'Applied';
    else if (kept.jobs[at].marked) kept.jobs.splice(at, 1);          // made by this button: the tap takes it back
    else kept.jobs[at].stage = 'Saved';                               // bookmarked first: it stays bookmarked
    keep(); render({ focus: `.job[data-key="${CSS.escape(key)}"] [data-applied]` });
  } else if (d.remind !== undefined) {
    const search = d.remind === '' ? state : kept.searches[Number(d.remind)];
    const url = new URL(address(complete(search)), location.href).href;
    const file = URL.createObjectURL(new Blob([T.reminder({ title: label(search), url })], { type: 'text/calendar;charset=utf-8' }));
    const link = Object.assign(document.createElement('a'), { href: file, download: 'bearings-weekly.ics' });
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(file), 10_000);
  }
  else if (d.more !== undefined) { const first = shown; shown += 25; render({ job: first }); }
  else if (d.details !== undefined) openDetails(hit.closest('.job'), hit);
  else if (d.untitle !== undefined) {
    const left = boxTitles().filter((_, i) => i !== Number(d.untitle));
    if (!searching()) { waiting = left; drawForm('#q'); }
    else if (left.length) go({ q: left[0], a: left.slice(1).join('|'), s: state.s, c: state.c, f: state.f, l: state.l, m: state.m, i: state.i }, { focus: '.answer h1' });
    else { more = false; drawForm('#q'); }
  }
  else if (d.example !== undefined && waiting.length) { if (!waiting.some(t => sameTitle(t, d.example)) && waiting.length < MORE.titles) waiting = [...waiting, d.example]; drawForm('#q'); }
  else if (d.example !== undefined) { const w = document.getElementById('w').value; go({ ...FRESH, q: d.example, w, t: 'jobs' }, { top: true, focus: 'h1' }); }
  else if (d.state !== undefined) go({ w: d.state, t: 'jobs', c: '' }, { top: true, focus: 'h1' });
  else if (d.job !== undefined) {
    const card = onScreen.get(hit.closest('.job').dataset.key), at = recordOf(card);
    if (at >= 0) kept.jobs.splice(at, 1);
    else kept.jobs.unshift({ ...entry(card), stage: 'Saved' });
    keep();
    hit.setAttribute('aria-pressed', String(at < 0));
    hit.setAttribute('aria-label', hit.getAttribute('aria-label').replace(/^(Add to|Remove from)/, at < 0 ? 'Remove from' : 'Add to'));
    const badge = document.getElementById('savedCount');
    badge.textContent = kept.jobs.length || ''; badge.hidden = !kept.jobs.length;
  } else if (d.watch !== undefined) {
    const at = watched();
    if (at >= 0) kept.searches.splice(at, 1);
    else {
      kept.searches.unshift({ ...Object.fromEntries(WATCHED.map(key => [key, state[key]])), day: iso(new Date()) });
      kept.searches.length = Math.min(kept.searches.length, 6);
      onlyNew = false;
    }
    keep(); render({ focus: '[data-watch]' });
  } else if (d.share !== undefined) {
    const data = { title: document.title, url: location.href };
    if (navigator.share) navigator.share(data).catch(() => {});
    else navigator.clipboard?.writeText(location.href).then(() => { hit.textContent = 'Link copied'; });
  } else if (d.drop !== undefined) { kept.searches.splice(Number(d.drop), 1); keep(); render(); }
  else if (d.unsave !== undefined) { kept.jobs.splice(Number(d.unsave), 1); keep(); render(); }
  else if (d.savedtab !== undefined) { savedTab = d.savedtab; render({ focus: `[data-savedtab="${savedTab}"]` }); }
  else if (d.unhide !== undefined) {
    const [gone] = kept.hiddenJobs.splice(Number(d.unhide), 1);
    kept.hidden = kept.hidden.filter(id => !gone.ids.includes(id));
    hiddenSet = null; keep(); render({ focus: '[data-savedtab="hidden"]' });
  } else if (d.unhideall !== undefined) { kept.hidden = []; kept.hiddenJobs = []; hiddenSet = null; keep(); render(); }
  else if (d.go !== undefined) { const s = kept.searches[Number(d.go)]; openFresh = savedKey(complete(s)); go(complete(s), { top: true, focus: 'h1' }); }
  else if (d.retry !== undefined) render();
  else if (d.newonly !== undefined) { onlyNew = !onlyNew; shown = 25; render({ focus: '[data-newonly]' }); }
  else if (d.forget !== undefined) { try { localStorage.removeItem(KEY); } catch {} location.assign(location.pathname); }
  else if (d.home !== undefined) { history.pushState(null, '', location.pathname); state = readAddress(); draft = []; waiting = []; more = false; render({ top: true, focus: 'h1' }); }
  else if (d.saved !== undefined) go({ ...DEFAULTS, t: 'saved' }, { top: true, focus: 'h1' });
});
document.addEventListener('change', event => {
  const t = event.target;
  const back = { push: false, focus: `[data-filter="${t.dataset.filter}"]` };
  if (t.dataset.filter === 'p') go(Number(t.value) ? { p: Number(t.value) } : { p: 0, x: 0 }, back);
  else if (t.dataset.filter === 'o') go({ o: t.value }, back);
  else if (t.dataset.filter === 'd') go({ d: Number(t.value) }, back);
  else if (t.dataset.sector !== undefined) { sectorChosen = t.value; render({ focus: '[data-sector]' }); }
  else if (t.dataset.stage !== undefined) {
    const job = kept.jobs[Number(t.dataset.stage)];
    job.stage = t.value; delete job.marked; keep();
    render({ focus: `[data-stage="${t.dataset.stage}"]` });          // it may have moved to the other tab
  }
});
addEventListener('hashchange', () => render({ top: true, focus: 'h1' }));
C.listen(document.body);
document.getElementById('updated').textContent = `Jobs updated ${day(meta.built)}`;
keepMode();
render();
})();
