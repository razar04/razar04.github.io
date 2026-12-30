/* The page. What a search means is in search.js; charts are in charts.js. */
(async () => {
'use strict';
const C = window.charts, esc = C.esc, MM = window.marketMath;
const NAME = 'Bearings';
const app = document.getElementById('app');
const num = n => Math.round(n).toLocaleString('en-US');
const plural = (n, one, many = one + 's') => `${num(n)} ${n === 1 ? one : many}`;
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const day = text => new Date(text + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const k = v => (v >= 1000 ? `$${Math.round(v / 1000)}k` : `$${Math.round(v)}`);
const hour = v => `$${Math.round(v / 2080)}`;
const ago = a => (a <= 0 ? 'today' : a === 1 ? 'yesterday' : `${a} days ago`);
const ACRONYMS = new Set('hr it ux ui qa fp&a sre pmo seo crm erp bi ai ml vp svp ehs rf sdr bdr cpa ehr gis'.split(' '));
const titled = t => t.trim().replace(/\S+/g, w => (ACRONYMS.has(w.toLowerCase()) ? w.toUpperCase() : w === w.toLowerCase() ? w[0].toUpperCase() + w.slice(1) : w));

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
  return { where: 'all', searches: [], jobs: [], money: {}, ...data };
})();
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch {} };
const hash = text => { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };

/* ---------- the address ---------- */
/* l: '' follows the level typed in the job title; any other value was picked from the list */
const DEFAULTS = { q: '', w: 'all', d: 30, p: 0, s: 0, l: '', c: '', u: 0, r: 0, t: 'jobs' };
function readAddress() {
  const ask = new URLSearchParams(location.search), out = { ...DEFAULTS };
  for (const key of Object.keys(DEFAULTS)) {
    if (!ask.has(key)) continue;
    out[key] = typeof DEFAULTS[key] === 'number' ? Number(ask.get(key)) || DEFAULTS[key] : ask.get(key);
  }
  out.q = out.q.slice(0, 80);
  if (out.w !== 'all' && out.w !== 'remote' && !Object.hasOwn(STATES, out.w)) out.w = 'all';
  if (![1, 3, 7, 14, 30].includes(out.d)) out.d = 30;
  if (!['', 'any', 'mid', 'senior', 'manager', 'director', 'intern'].includes(out.l)) out.l = '';
  if (!['jobs', 'who', 'trend', 'runway', 'saved'].includes(out.t)) out.t = 'jobs';
  return out;
}
function address(state) {
  const ask = new URLSearchParams();
  for (const [key, value] of Object.entries(state)) if (value !== DEFAULTS[key]) ask.set(key, value);
  const text = ask.toString();
  return text ? `?${text}` : location.pathname;
}
let state = readAddress(), shown = 25, sectorChosen = '', corrected = null;     // {from, to}: a spelling slip put right
function go(change, { push = true, top = false, focus = '' } = {}) {
  const next = { ...state, ...change };
  if (['q', 'w', 'd', 'p', 's', 'l', 'c', 'u', 'r'].some(key => next[key] !== state[key])) shown = 25;
  if (next.q !== state.q) {
    sectorChosen = '';
    if (!('l' in change)) next.l = '';                 // a new title brings its own level
    if (!('c' in change)) next.c = '';
  }
  if (next.q !== state.q || next.w !== state.w) onlyNew = false;
  state = next;
  history[push ? 'pushState' : 'replaceState'](null, '', address(state));
  render({ top, focus });
}
addEventListener('popstate', () => {
  const next = readAddress();
  if (next.q !== state.q) sectorChosen = '';       // a field picked for another job does not follow Back
  state = next; shown = 25; render({ top: false });
});

/* a new title starts clean: the last search's filters would quietly hide its jobs */
const FRESH = { d: 30, p: 0, s: 0, u: 0, r: 0, l: '', c: '' };

const stateOptions = (chosen, short) => [['all', short ? 'All US' : 'All of the US'], ['remote', short ? 'Remote' : 'Remote only'], ...Object.entries(STATES).sort((a, b) => a[1].localeCompare(b[1]))]
  .map(([code, name]) => `<option value="${code}"${code === chosen ? ' selected' : ''}>${esc(name)}</option>`).join('');
const where = w => (w === 'all' ? 'across the US' : w === 'remote' ? 'open to remote work' : `in ${STATES[w]}`);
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
const searchForm = (big) => `<form class="find${big ? ' big' : ''}" role="search">
  <div class="field">
    <label for="q"${big ? '' : ' class="sr"'}>Your job title</label>
    <input id="q" name="q" type="search" value="${esc(state.q)}" placeholder="e.g. Solutions Architect" autocomplete="off" autocapitalize="words"
      role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="hints" enterkeyhint="search" required maxlength="80">
    <ul id="hints" class="hints" role="listbox" hidden></ul>
  </div>
  <div class="field where">
    <label for="w"${big ? '' : ' class="sr"'}>Where</label>
    <select id="w" name="w">${stateOptions(state.q ? state.w : kept.where, !big)}</select>
  </div>
  <button type="submit" class="primary"${big ? '' : ' aria-label="Search"'}>${big ? 'Show me who’s hiring' : '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>'}</button>
</form>`;
function wireForm() {
  const form = app.querySelector('form.find');
  if (!form) return;
  const input = form.q, list = form.querySelector('#hints');
  let active = -1, latest = 0;
  const close = () => { list.hidden = true; active = -1; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  const run = q => {
    const w = form.w.value;
    close(); input.blur();
    if (w !== 'remote') { kept.where = w; keep(); }
    const text = q.trim(), another = roles.norm(text) !== roles.norm(state.q);      // the same title elsewhere keeps its filters
    go({ ...(another ? FRESH : {}), q: text, w, t: 'jobs' }, { top: true, focus: 'h1' });
  };
  input.addEventListener('input', async () => {
    const mine = ++latest, found = await suggest(input.value);
    if (mine !== latest || document.activeElement !== input) return;
    active = -1;
    list.innerHTML = found.map(([name], i) => `<li role="option" id="hint${i}" aria-selected="false">${esc(name)}</li>`).join('');
    list.hidden = !found.length;
    input.setAttribute('aria-expanded', String(!list.hidden));
  });
  input.addEventListener('keydown', event => {
    const items = [...list.children];
    if (event.key === 'Escape') return close();
    if (list.hidden || !['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) return;
    if (event.key === 'Enter') { if (active >= 0) { event.preventDefault(); input.value = items[active].textContent; run(input.value); } return; }
    event.preventDefault();
    active = (active + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items.forEach((li, i) => li.setAttribute('aria-selected', String(i === active)));
    input.setAttribute('aria-activedescendant', items[active].id);
  });
  list.addEventListener('pointerdown', event => { const li = event.target.closest('li'); if (li) { event.preventDefault(); input.value = li.textContent; run(input.value); } });
  input.addEventListener('blur', close);
  form.addEventListener('submit', event => { event.preventDefault(); if (input.value.trim()) run(input.value); });
  if (!form.classList.contains('big')) form.w.addEventListener('change', () => run(input.value || state.q));
}

/* ---------- pieces shared by views ---------- */
function payText(a) {
  if (!a.source) return '';
  const fmt = a.hourly ? hour : k, unit = a.hourly ? ' an hour' : ' a year';
  if (a.low && a.high) return (a.low === a.high ? fmt(a.low) : `${fmt(a.low)} – ${fmt(a.high)}`) + unit;
  return (a.low ? `From ${fmt(a.low)}` : `Up to ${fmt(a.high)}`) + unit;
}
const jobKept = url => kept.jobs.some(j => j.url === url);
function placeText(card) {
  const code = state.w.length === 2 ? state.w : '';
  if (!code || !card.states.includes(code) || card.place.includes(`, ${code.toUpperCase()}`) || card.place.includes(STATES[code])) return card.place;
  return `${STATES[code]} · also ${card.place}`;
}
function jobCard(card, fresh) {
  const money = payText(card);
  const others = card.others.map(o => `<li><a href="${esc(o.url)}" target="_blank" rel="noopener">${esc(o.place)} <span>${ago(o.age)}${o.source ? ` · ${esc(payText(o))}` : ''}</span></a></li>`).join('');
  return `<li class="job">
    <a class="open" href="${esc(card.url)}" target="_blank" rel="noopener">
      <span class="who"><b>${esc(card.company)}</b><span>${fresh ? '<em class="new">New</em> ' : ''}${ago(card.age)}</span></span>
      <span class="title">${esc(card.title)}</span>
      <span class="place">${esc(placeText(card))}</span>
      <span class="money${money ? '' : ' none'}">${money ? esc(money) : 'Pay not listed'}${card.source === 2 ? ' <small>stated in the ad</small>' : ''}</span>
    </a>
    <button type="button" class="star" data-job="${esc(card.url)}" aria-pressed="${jobKept(card.url)}" aria-label="${jobKept(card.url) ? 'Remove from' : 'Add to'} your saved jobs: ${esc(card.title)} at ${esc(card.company)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h12v17l-6-4-6 4z"/></svg></button>
    ${others ? `<details><summary>${plural(card.others.length, 'more ad')} with this title at ${esc(card.company)}</summary><ul>${others}</ul></details>` : ''}
  </li>`;
}
const tone = pct => (Math.abs(pct) < 3 ? 'flat' : pct > 0 ? 'up' : 'down');
const change = pct => (pct == null ? '–' : `<span class="chg ${tone(pct)}">${pct > 0.5 ? '▲' : pct < -0.5 ? '▼' : '■'} ${pct > 0 ? '+' : pct < 0 ? '−' : ''}${Math.abs(pct).toFixed(0)}%</span>`);

/* ---------- home ---------- */
const EXAMPLES = ['Product Manager', 'Solutions Architect', 'Supply Chain Planner', 'Business Operations', 'Data Analyst', 'Marketing Manager'];
/* a watched search keeps every filter but the date: "new since you looked" is its own date */
const WATCHED = ['q', 'w', 'p', 's', 'l', 'c', 'u', 'r'];
const complete = s => ({ ...DEFAULTS, ...Object.fromEntries(WATCHED.filter(key => s[key] !== undefined).map(key => [key, s[key]])) });
const savedKey = s => WATCHED.map(key => complete(s)[key]).join('|').toLowerCase();
const watching = saved => { const s = complete(saved); return { where: s.w, days: 30, pay: s.p, floor: !!s.s, unlisted: !!s.u, level: s.l, company: s.c, withRemote: !!s.r }; };
const shortDay = text => new Date(text + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const sinceText = since => (since ? `since ${shortDay(since)}` : 'since your last visit');
/* What is new in a watched search: ads not seen at the last look. What was new on a look earlier today stays
   new for the rest of the day, counted from the day before it. */
function newIn(saved, list) {
  const again = saved.day === iso(new Date()), seen = new Set(saved.seen), held = new Set(again ? saved.fresh : []);
  const all = S.filter(list, watching(saved));
  return { all, ads: all.filter(a => held.has(hash(a.url)) || !seen.has(hash(a.url))), since: again ? saved.since : saved.day };
}
async function newSince(saved) {
  const { plan, list } = await load(S.parse(saved.q), saved.w, saved.c || '');
  const { ads, since } = newIn(saved, list);
  return { n: S.group(ads).length, since, more: plan.partial };
}
const levelName = id => S.LEVEL_GROUPS.find(g => g.id === id).label.toLowerCase();
const levelAs = id => (id === 'intern' ? 'internship' : levelName(id));     // as in "internship ads"
const label = s => { const v = complete(s); return `${titled(v.q)} ${where(v.w)}${v.c ? `, at ${v.c}` : ''}${v.p ? `, ${k(v.p)}+` : ''}${v.l && v.l !== 'any' ? `, ${levelName(v.l)}` : ''}${v.r ? ', with remote' : ''}`; };
function savedSearches() {
  if (!kept.searches.length) return '';
  return `<section class="panel"><h2>Your watched searches</h2><ul class="watch">${kept.searches.map((s, i) => `<li>
    <a href="${esc(address(complete(s)))}" data-go="${i}"><b>${esc(label(s))}</b><span data-new="${i}">Checking…</span></a>
    <button type="button" class="drop" data-drop="${i}" aria-label="Stop watching ${esc(label(s))}">×</button></li>`).join('')}</ul></section>`;
}
const STAGES = ['Saved', 'Applied', 'Interviewing', 'Offer', 'Closed'];
function savedJobs() {
  if (!kept.jobs.length) return '';
  return `<section class="panel" id="myjobs"><h2>Your saved jobs <span class="count">${kept.jobs.length}</span></h2><ul class="tracker">${kept.jobs.map((j, i) => `<li>
    <a href="${esc(j.url)}" target="_blank" rel="noopener"><b>${esc(j.title)}</b><span>${esc(j.company)} · ${esc(j.place)}${j.money ? ` · ${esc(j.money)}` : ''}</span></a>
    <select data-stage="${i}" aria-label="Where you are with ${esc(j.title)}">${STAGES.map(s => `<option${s === j.stage ? ' selected' : ''}>${s}</option>`).join('')}</select>
    <button type="button" class="drop" data-unsave="${i}" aria-label="Remove ${esc(j.title)}">×</button></li>`).join('')}</ul>
    <p class="fine">Kept only in this browser.</p></section>`;
}
function marketStrip() {
  if (!outlook) return '';
  const r = outlook.runway, last = v => v.at(-1)[1];
  return `<section class="panel strip"><h2>The whole job market, ${esc(C.monthYear(r.u3.at(-1)[0]))}</h2>
    <div class="tiles">
      <div class="stat"><b>${last(r.u3).toFixed(1)}%</b><span>official unemployment</span></div>
      <div class="stat"><b>${Math.round(ratioNow() * 100)}</b><span>openings per 100 job seekers${ratios().at(-1)[0] === r.u3.at(-1)[0] ? '' : `, ${esc(C.monthYear(ratios().at(-1)[0]))}`}</span></div>
      <div class="stat"><b>${Math.round(last(r.median_weeks))} wks</b><span>typical time unemployed so far</span></div>
    </div>
    <a class="more" href="?t=runway" data-tab="runway">Is it bad for everyone? Plan your runway →</a></section>`;
}
function home() {
  const back = kept.searches.length;            // someone returning sees what is new before anything else
  return `<div class="home${back ? ' back' : ''}">
    ${savedSearches()}
    <section class="hero">
      ${back ? '<h1 tabindex="-1">Search another title</h1>' : `<h1 tabindex="-1">Who’s hiring for your job, and how tough is it really?</h1>
      <p>Any office job title, any state. Every result links to the employer’s own posting.</p>`}
      ${searchForm(true)}
      <div class="chips" aria-label="Examples">${EXAMPLES.map(e => `<button type="button" class="chip" data-example="${e}">${e}</button>`).join('')}</div>
      <p class="fine">${num(meta.jobs)} office job ads from ${num(meta.employers)} employers, posted in the ${meta.days} days to ${day(meta.built)}. Free, no sign-up.</p>
    </section>
    ${savedJobs()}${marketStrip()}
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
let found = null, token = 0, level = 'any';         // level: the one the list is showing
let onlyNew = false;                                // a watched search narrowed to what is new
async function load(parsed, w, company = '') {
  const plan = S.plan(parsed, w);
  if (!plan.files.length) return { plan, data: [], summary: null, list: [], sample: [] };
  const [data, summary] = await Promise.all([Promise.all(plan.files.map(jobFile)), plan.summary ? jobFile(plan.summary) : null]);
  const out = { plan, data, summary: plan.partial ? data[0] : summary, list: S.ads(data, plan.need) };
  out.sample = out.list;
  /* a very broad word holds only its newest ads, but a listed employer has a file with all of theirs */
  const at = plan.partial && company ? out.summary.companies.findIndex(([name]) => name === company) : -1;
  if (at >= 0) {
    out.list = S.ads([await jobFile(plan.files[0].replace('summary.json', `at_${at}.json`))], plan.need);
    out.plan = { ...plan, partial: false, employer: true };
  }
  return out;
}
const filters = (over = {}) => ({ where: state.w, days: state.d, pay: state.p, floor: !!state.s, unlisted: !!state.u, level, company: state.c, withRemote: !!state.r, ...over });

function marketLine(parsed) {
  const sector = outlook && S.sectorFor(parsed);
  if (!sector) return '';
  const s = outlook.sectors[sectorChosen || sector.slug], yoy = MM.since(s.values, 52), pre = MM.sincePreCovid(s.values);
  const [, move, joint] = MM.phrase(yoy).match(/^(.*) (as|from)$/);
  return `<p class="pulse ${tone(yoy)}"><button type="button" data-tab="trend">Job ads in <b>${esc(s.name)}</b> are <b>${move}</b> ${joint} a year ago, and ${
    Math.abs(pre) < 3 ? 'about level with' : `${Math.abs(Math.round(pre))}% ${pre > 0 ? 'above' : 'below'}`} before COVID. <span>See the trend →</span></button>
    ${sector.close || sectorChosen ? '' : `<small>Indeed, the source, does not track this job by name. This is its nearest field.</small>`}</p>`;
}
/* the going rate for the job and place, so it says whose ads it counts: not the date, employer or pay filters */
function payLine(list, partial) {
  const stats = S.payStats(list);
  if (!stats) return `<p class="paid none">Too few employers here list a pay range to say what is typical.</p>`;
  return `<p class="paid">Typical listed pay <b>${k(stats.p25)} – ${k(stats.p75)}</b> <small>Middle half across ${num(stats.employers)} employers${level === 'any' ? '' : `’ ${levelAs(level)} ads`}${state.w === 'all' ? '' : ' here'}, past 30 days${partial ? ', newest ads only' : ''}</small></p>`;
}

function empty(parsed, list, partial = false) {
  const tries = [];
  const offer = (text, changes, n) => { if (n) tries.push(`<button type="button" class="chip" data-set='${esc(JSON.stringify(changes))}'>${esc(text)} (${num(n)}${partial ? '+' : ''})</button>`); };
  const count = over => S.group(S.filter(list, filters(over))).length;
  if (state.c) offer('All employers', { c: '' }, count({ company: '' }));
  if (state.p && state.s) offer('Ranges that reach it', { s: 0 }, count({ floor: false }));
  if (state.p) offer('Any pay', { p: 0, s: 0 }, count({ pay: 0 }));
  if (state.p && !state.u) offer('Include ads with no pay listed', { u: 1 }, count({ unlisted: true }));
  if (state.d < 30) offer('Past 30 days', { d: 30 }, count({ days: 30 }));
  if (level !== 'any') offer('All levels', { l: 'any' }, count({ level: 'any' }));
  if (state.w !== 'all') offer('All of the US', { w: 'all' }, count({ where: 'all' }));
  if (state.w !== 'remote' && state.w !== 'all') offer('Remote jobs', { w: 'remote' }, count({ where: 'remote' }));
  if (parsed.ambiguous) return `<div class="empty"><h2>“${esc(parsed.name)}” could mean a few jobs</h2><p>Which one is yours?</p>
    <div class="chips">${parsed.choices.map(r => `<button type="button" class="chip" data-set='${esc(JSON.stringify({ q: r.name }))}'>${esc(r.name)}</button>`).join('')}</div></div>`;
  const better = S.respell(state.q);
  if (better !== S.words(state.q).join(' ')) tries.push(`<button type="button" class="chip" data-set='${esc(JSON.stringify({ q: titled(better) }))}'>Did you mean ${esc(titled(better))}?</button>`);
  const related = (parsed.role && parsed.role.related || []).map(id => roles.by[id]).filter(r => r && meta.roles[r.id]);
  for (const r of related) tries.push(`<button type="button" class="chip" data-set='${esc(JSON.stringify({ q: r.name }))}'>${esc(r.name)}</button>`);
  return `<div class="empty">${partial ? `<h2>No match among the newest ${esc(parsed.name)} ads</h2><p>There are too many to search nationwide at once. Choose your state above to search every one.</p>`
      : `<h2>No ${esc(parsed.name)} jobs match ${state.w === 'all' && !state.p ? 'those words' : 'these filters'}</h2>`}
    ${tries.length ? `<p>Try one of these:</p><div class="chips">${tries.join('')}</div>` : ''}<div id="near" class="chips"></div>
    ${parsed.words.length > 1 ? '' : '<p>Try a shorter or more common title.</p>'}</div>`;
}
/* when nothing matches, offer the same search with one word left out */
async function nearby(parsed, mine) {
  if (parsed.words.length < 2) return;
  const out = [];
  for (const drop of parsed.words.slice(0, 4)) {
    const text = parsed.words.filter(w => w !== drop).join(' ');
    const { plan, summary, list } = await load(S.parse(text), state.w).catch(() => ({ plan: {}, list: [] }));
    /* a very broad word holds only its newest ads: give its own total, or say the figure is a floor */
    const whole = plan.partial && !state.p && state.d === 30 && level === 'any';
    const n = whole ? summary.n : S.group(S.filter(list, filters({ company: '' }))).length;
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
    const asked = S.parse(name);
    const { plan, list } = await load(asked, state.w).catch(() => ({ plan: {}, list: [] }));
    const count = level => S.group(S.filter(list, { where: state.w, days: 30, level })).length;
    /* a rank inside the title narrows it on opening, by the same rule as a typed one */
    return [name, plan.partial ? 0 : count(S.levelFor(asked.level, asked.level ? count(asked.level) : 0))];
  }));
  const at = document.getElementById('also'), some = counted.filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
  if (!at || mine !== token || !some.length) return;
  at.innerHTML = `<span>Also search</span>${some.map(([name, n]) => `<button type="button" class="chip" data-set='${esc(JSON.stringify({ ...FRESH, q: name }))}'>${esc(name)} <small>${num(n)}</small></button>`).join('')}`;
  at.hidden = false;
}

/* says what was done with a level typed in the title: followed, or set aside because it left too little */
function levelNote(parsed, typed) {
  if (!parsed.level) return '';
  if (level === parsed.level) return `<p class="note">Showing ${levelAs(level)} titles, as you typed. <button type="button" class="link" data-set='{"l":"any"}'>Show all levels</button></p>`;
  if (state.l) return '';
  return `<p class="note">${typed ? `Only ${num(typed)} ${levelAs(parsed.level)} ${typed === 1 ? 'title' : 'titles'}` : `No ${levelAs(parsed.level)} titles`} here in the past 30 days, so all levels are shown.${
    typed ? ` <button type="button" class="link" data-set='{"l":"${parsed.level}"}'>Show ${typed === 1 ? 'only that one' : 'only those'}</button>` : ''}</p>`;
}

function jobsTab(parsed, f) {
  const { list, cards, plan, fresh, isNew } = f;
  const showing = onlyNew && fresh.length ? fresh : cards;
  const hidden = state.p && !state.u ? S.group(S.filter(list, filters({ unlisted: true }))).length - cards.length : 0;
  /* what ticking the box would really add */
  const jobsWith = withRemote => S.group(S.filter(list, filters({ withRemote }))).length;
  const remote = ['all', 'remote'].includes(state.w) ? 0 : jobsWith(true) - jobsWith(false);
  const starting = state.p ? S.group(S.filter(list, filters({ floor: true, unlisted: false }))).length : 0;
  const select = (id, text, options, value) => `<label class="pick"><span>${text}</span><select data-filter="${id}">${options.map(([v, t]) => `<option value="${v}"${String(v) === String(value) ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
  const controls = `<div class="filters">
    <div class="seg" role="group" aria-label="Posted within">${[[1, '1 day'], [3, '3 days'], [7, '7 days'], [14, '14 days'], [30, '30 days']].map(([d, t]) => `<button type="button" data-days="${d}" aria-pressed="${state.d === d}">${t}</button>`).join('')}</div>
    <div class="picks">
      ${select('p', 'Top of pay range', [[0, 'Any'], ...[60, 80, 100, 120, 140, 160, 180, 200, 250].map(v => [v * 1000, `$${v}k+`])], state.p)}
      ${select('l', 'Level', S.LEVEL_GROUPS.map(g => [g.id, g.label]), level)}
    </div>
    ${state.p ? `<p class="fine">Shows ads whose range goes up to ${k(state.p)} or higher.</p>` : ''}
    ${state.p ? `<label class="check"><input type="checkbox" data-filter="s"${state.s ? ' checked' : ''}> Only ranges that start at ${k(state.p)} or more${state.s ? '' : ` (${num(starting)})`}</label>` : ''}
    ${remote > 0 || state.r ? `<label class="check"><input type="checkbox" data-filter="r"${state.r ? ' checked' : ''}> Also show ${num(remote)} remote jobs not tied to a state</label>` : ''}
    ${state.p ? `<label class="check"><input type="checkbox" data-filter="u"${state.u ? ' checked' : ''}> Include ads with no pay listed${hidden ? ` (${num(hidden)} more)` : ''}</label>` : ''}
    ${state.c ? `<button type="button" class="chip on" data-set='{"c":""}' aria-label="Stop showing only ${esc(state.c)}">Only ${esc(state.c)} ×</button>` : ''}
    ${fresh.length ? `<button type="button" class="chip${onlyNew ? ' on' : ''}" data-newonly aria-pressed="${onlyNew}">${num(fresh.length)} new ${sinceText(f.since)}: ${onlyNew ? 'show all' : 'show only these'}</button>` : ''}
    ${levelNote(parsed, f.typed)}
    ${parsed.choices.length ? `<div class="chips"><span class="fine">Did you mean</span>${parsed.choices.map(r => `<button type="button" class="chip" data-set='${esc(JSON.stringify({ q: r.name }))}'>${esc(r.name)}</button>`).join('')}</div>` : ''}
    ${plan.partial ? `<p class="note">“${esc(parsed.name)}” is very broad: ${num(f.summary.n)} jobs${countedOn() ? `, ${countedOn()}` : ''}. Only the newest ads are searched here. Pick a state, or add a word, to search all of them.</p>` : ''}
  </div>`;
  if (!cards.length) return controls + empty(parsed, list, plan.partial);
  /* titles closest to the typed one come first; dates run newest first within each group */
  const close = S.closeness(parsed), tiers = [[], [], []];
  for (const c of showing) tiers[close(c.title)].push(c);
  const sections = tiers.filter(t => t.length).length > 1 ? ['Closest to your title', 'Same work, other titles', 'Related titles'] : null;
  const ordered = tiers.flatMap((t, i) => S.spread(t).map(card => ({ card, i })));
  const links = new URLSearchParams({ q: parsed.name, l: state.w === 'all' ? 'United States' : state.w === 'remote' ? 'Remote' : STATES[state.w] });
  return `${controls}
    ${cards.length < 25 && !plan.partial ? '<div class="also" id="also" hidden></div>' : ''}
    <ul class="jobs">${ordered.slice(0, shown).map(({ card, i }, at) => `${sections && (!at || ordered[at - 1].i !== i) ? `<li class="group"><h2>${sections[i]} <span>${num(tiers[i].length)}</span></h2></li>` : ''}${jobCard(card, isNew(card))}`).join('')}</ul>
    ${ordered.length > shown ? `<button type="button" class="primary wide" data-more>Show 25 more <small>${num(ordered.length - shown)} left</small></button>` : ''}
    <p class="fine elsewhere">Also search <a href="https://www.indeed.com/jobs?${links}" target="_blank" rel="noopener">Indeed</a> and <a href="https://www.linkedin.com/jobs/search/?${new URLSearchParams({ keywords: parsed.name, location: state.w === 'all' || state.w === 'remote' ? 'United States' : `${STATES[state.w]}, United States`, ...(state.w === 'remote' ? { f_WT: '2' } : {}) })}" target="_blank" rel="noopener">LinkedIn</a>: they carry ads this page does not.</p>`;
}

function whoTab(parsed, f) {
  const { summary } = f, list = f.sample;      // every employer, even while the list shows one
  const plan = f.plan.employer ? { ...f.plan, partial: true } : f.plan;
  const inPlace = S.group(S.filter(list, filters({ company: '' })));
  const unfiltered = state.d === 30 && !state.p && level === 'any';
  const whole = plan.partial && state.w === 'all' && unfiltered;      // the summary counted every ad
  const top = whole ? summary.companies.map(([company, jobs]) => ({ company, jobs })) : S.companies(inPlace);
  const everywhere = summary ? null : S.group(S.filter(list, filters({ where: 'all', company: '' })));
  const counts = summary ? summary.states : S.byState(everywhere);
  const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const place = ['all', 'remote'].includes(state.w) ? null : ranked.findIndex(([code]) => code === state.w) + 1;
  const remoteCount = everywhere ? everywhere.filter(c => c.remote).length : unfiltered ? summary.remote : null;
  const most = top[0] ? top[0].jobs : 1;
  const inState = place > 0 && everywhere ? everywhere.filter(c => c.states.includes(state.w)) : [];
  const spanning = inState.filter(c => c.states.length > 1).length;
  return `<section class="panel"><h2>Who’s hiring most ${esc(where(state.w))}</h2>
      ${plan.partial && !whole ? '<p class="fine">Counted among the newest ads only. Pick a state to count them all.</p>' : ''}
      ${top.length ? `<ol class="employers">${top.map(e => `<li><button type="button" data-set='${esc(JSON.stringify({ c: e.company, t: 'jobs' }))}'>
        <span class="name">${esc(e.company)}</span><span class="n">${plural(e.jobs, 'job')}</span><i style="width:${Math.max(3, (e.jobs / most) * 100)}%"></i></button></li>`).join('')}</ol>
        <p class="fine">Tap an employer to see its jobs.</p>` : `<p>${plan.partial && !whole ? 'None among the newest ads. Pick a state to search every one.' : 'No jobs match these filters.'}</p>`}
    </section>
    <section class="panel"><h2>Where the jobs are</h2>
      ${summary && !unfiltered ? `<p class="fine">The map counts all ads from the past 30 days, before your filters${countedOn() ? `, ${countedOn()}` : ''}.</p>` : summary && countedOn() ? `<p class="fine">Totals ${countedOn()}.</p>` : ''}
      ${place > 0 ? `<p>${esc(STATES[state.w])} has <b>${num(counts[state.w])}</b>${ranked[0][0] === state.w ? ', the most of any state.' : `, ranking number ${place}. ${esc(STATES[ranked[0][0]])} leads with ${num(ranked[0][1])}.`}${spanning ? ` Of ${esc(STATES[state.w])}’s ${num(inState.length)}, ${num(inState.length - spanning)} are only there and ${num(spanning)} are also open elsewhere.` : ''}</p>`
        : ranked.length ? `<p>Most are in ${ranked.slice(0, 3).map(([code, n]) => `<b>${esc(STATES[code])}</b> (${num(n)})`).join(', ')}.</p>` : ''}
      ${remoteCount != null ? `<p><button type="button" class="chip" data-set='{"w":"remote","t":"jobs"}'>${num(remoteCount)} are open to remote work</button></p>` : ''}
      ${C.map({ counts, names: STATES, chosen: state.w })}
      <p class="fine">Tap a state to see its jobs. An ad open in several states counts in each.</p>
    </section>`;
}

function govPay(parsed, folded) {
  const codes = (pay && parsed.role && parsed.role.pay) || [];
  const rows = codes.map(code => [code, pay.occupations[code]]).filter(([, v]) => v);
  if (!rows.length) return '';
  const mine = parsed.role ? S.words(parsed.role.name) : [];
  const same = rows.some(([, v]) => { const theirs = S.words(v.name); return mine.every(w => theirs.includes(w)); });
  const open = folded ? '<details class="panel fold"><summary><h2>What the government says this work pays</h2></summary>' : '<section class="panel"><h2>What the government says this work pays</h2>';
  return `${open}
    ${same ? '' : `<p class="fine">The government has no “${esc(parsed.role.name)}” occupation. ${rows.length > 1 ? 'These are its closest; none is the same job.' : 'This is its closest, not the same job.'}</p>`}
    <table class="compare"><thead><tr><th scope="col">Occupation</th><th scope="col">Middle half</th><th scope="col">Typical</th></tr></thead><tbody>
    ${rows.map(([code, v]) => `<tr><th scope="row">${esc(v.name)}${state.w.length === 2 ? ' <small>US</small>' : ''}</th><td>${k(v.p25)} – ${k(v.p75)}</td><td><b>${k(v.median)}</b></td></tr><tr data-statepay="${code}" hidden></tr>`).join('')}
    </tbody></table><p class="fine">Bureau of Labor Statistics, ${esc(pay.month)} ${esc(pay.year)}, retrieved ${day(pay.retrieved)}: all workers in the occupation, not only new hires. ${VOUCH}</p>${folded ? '</details>' : '</section>'}`;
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
    <p class="fine">Hires: Bureau of Labor Statistics, information, finance and professional services, ${outlook.jolts.hires[0].years} years. Hires trail ads by a month or more. Season patterns by job title are not published.</p></section>`;
}
function trendTab(parsed, f) {
  if (!outlook) return NO_FIGURES;
  const sector = S.sectorFor(parsed), slug = sectorChosen || (sector ? sector.slug : ''), s = slug ? outlook.sectors[slug] : null;
  /* the lines are four-week averages, so their ends are the figures in the table above them */
  const drawn = (name, values, color) => ({ name, values: MM.smooth(values), color, latest: change(MM.sincePreCovid(values)) });
  const series = [...(s ? [drawn(s.name, s.values, '--series-1')] : []), drawn('All US jobs', outlook.all, s ? '--series-muted' : '--series-1')];
  const mine = s ? MM.changes(s.values) : null, all = MM.changes(outlook.all);
  const stateValues = outlook.state_series[state.w];
  const choose = `<label class="pick"><span>Field</span><select data-sector>${s ? '' : '<option value="">All US jobs</option>'}${Object.entries(outlook.sectors).sort((a, b) => a[1].name.localeCompare(b[1].name))
    .map(([id, v]) => `<option value="${id}"${id === slug ? ' selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>`;
  return `<section class="panel"><h2>Job ads for your field, then and now</h2>
      ${choose}
      ${sector && !sector.close && !sectorChosen ? '<p class="fine">Indeed does not track this job by name; this is its nearest field. Change it above if another fits better.</p>' : ''}
      <table class="compare"><thead><tr><th scope="col">Today compared with</th>${s ? `<th scope="col">${esc(s.name)}</th>` : ''}<th scope="col">All jobs</th></tr></thead>
      <tbody>${all.map((row, i) => `<tr><th scope="row">${row.label}</th>${mine ? `<td>${change(mine[i].pct)}</td>` : ''}<td>${change(row.pct)}</td></tr>`).join('')}</tbody></table>
      <p class="note">These count every ad still online. That can grow in a slow market, when jobs stay open longer, so it can rise while <button type="button" class="link" data-tab="runway">Runway</button> says finding work is harder.</p>
      <h3>Job ads since February 2020 <small>100 = the level before COVID · four-week averages · now against then:</small></h3>
      ${C.line({ dates: outlook.dates, series, base: 100, label: `Job ads since 2020 for ${s ? s.name : 'all jobs'}` })}
      <p class="fine">Indeed Hiring Lab, all ads online, seasonal swings mostly removed, to ${day(outlook.through)}. Each comparison averages four weeks. These are whole fields, not one job title.</p>
    </section>
    ${stateValues ? `<section class="panel"><h2>${esc(STATES[state.w])}: all job ads</h2>
      <table class="compare"><thead><tr><th scope="col">Today compared with</th><th scope="col">${esc(STATES[state.w])}</th><th scope="col">US</th></tr></thead>
      <tbody>${MM.changes(stateValues).map((row, i) => `<tr><th scope="row">${row.label}</th><td>${change(row.pct)}</td><td>${change(all[i].pct)}</td></tr>`).join('')}</tbody></table>
      <p class="fine">Indeed Hiring Lab, every kind of job advertised in the state.</p></section>` : ''}
    ${seasonPanel()}
    ${govPay(parsed, !!f.stats)}`;
}

function resultsShell(parsed) {
  return `<div class="results">
    <div class="bar">${searchForm(false)}</div>
    <section class="answer" aria-live="polite"><h1 tabindex="-1">Looking for ${esc(parsed.name)} jobs…</h1><div class="skeleton"></div><div class="skeleton short"></div></section>
    <div class="content"></div></div>`;
}
function tabsBar() {
  return `<nav class="tabs" aria-label="Views">${[['jobs', 'Jobs'], ['who', 'Who’s hiring'], ['trend', 'Trend'], ['runway', 'Runway']].map(([id, text]) => `<a href="${esc(address({ ...state, t: id }))}" data-tab="${id}"${state.t === id ? ' aria-current="page"' : ''}>${text}</a>`).join('')}</nav>`;
}
const watched = () => kept.searches.findIndex(s => savedKey(s) === savedKey({ ...state, l: level }));

async function results(options) {
  const mine = ++token, parsed = S.parse(state.q);
  /* the role's own name, unless other words narrowed it: then what was typed, less the level */
  parsed.name = !parsed.role ? titled(parsed.query)
    : parsed.extra.length ? titled(parsed.query.replace(/\b(senior|sr\.?|junior|jr\.?|lead|principal|staff)\b/gi, ' ').replace(/\s+/g, ' ')) : parsed.role.name;
  if (!app.querySelector('.results') || options.top) { app.innerHTML = resultsShell(parsed); wireForm(); }
  let loaded;
  try { loaded = await load(parsed, state.w, state.c); }
  catch { if (mine === token) app.querySelector('.answer').innerHTML = '<h1 tabindex="-1">Those jobs did not load</h1><p>Check your connection.</p><button type="button" class="primary" data-retry>Try again</button>'; return; }
  if (mine !== token) return;
  const { plan, data, list } = loaded;
  if (!list.length && !parsed.ambiguous && parsed.kind === 'words') {
    const better = S.respell(state.q);
    if (S.obvious(state.q, better)) {
      corrected = { from: state.q, to: titled(better) };
      return void go({ q: corrected.to }, { push: false });
    }
  }
  /* a level picked from the list always applies; one typed in the title, only if it leaves enough */
  const typed = parsed.level ? S.group(S.filter(loaded.sample, filters({ level: parsed.level, days: 30, pay: 0, floor: false, unlisted: false, company: '', withRemote: false }))).length : 0;
  level = state.l || S.levelFor(parsed.level, typed);
  const cards = S.group(S.filter(list, filters()));
  const month = S.group(S.filter(list, filters({ days: 30 })));
  const week = month.filter(c => c.age <= 7).length;

  const at = watched();
  let freshUrls = new Set(), since;
  if (at >= 0) {
    const saved = kept.searches[at];
    if (!found || found.key !== savedKey(saved)) {
      const news = newIn(saved, list);
      found = { key: savedKey(saved), fresh: new Set(news.ads.map(a => a.url)), since: news.since };
      Object.assign(saved, { seen: news.all.map(a => hash(a.url)), fresh: news.ads.map(a => hash(a.url)), since: news.since, day: iso(new Date()) });
      keep();
    }
    ({ fresh: freshUrls, since } = found);
  }
  const isNew = c => freshUrls.has(c.url) || c.others.some(o => freshUrls.has(o.url));
  const fresh = cards.filter(isNew);

  const inPlace = S.filter(loaded.sample, filters({ pay: 0, company: '', days: 30 }));
  const f = { plan, data, summary: loaded.summary, list, sample: loaded.sample, cards, fresh, isNew, since, typed, stats: S.payStats(inPlace) };
  const counted = plan.partial && state.w === 'all' && !state.p && state.d === 30 && level === 'any' && !state.c;
  const count = counted ? loaded.summary.n : cards.length, atLeast = plan.partial && !counted && count ? '+' : '';
  const narrowed = [state.d === 1 ? 'posted today or yesterday' : `posted in the last ${state.d} days`,
    state.p ? `${state.s ? 'pay starting at' : 'pay reaching'} ${k(state.p)} or more${state.u ? ' (and ads with no pay listed)' : ''}` : '', level !== 'any' ? `${levelAs(level)} titles` : '', state.c ? `at ${state.c}` : ''].filter(Boolean).join(', ');
  const unsearched = atLeast === '' && plan.partial && !counted && !count;      // none in the sample says nothing about the rest
  const actions = `<div class="actions">
      <button type="button" class="ghost" data-watch aria-pressed="${at >= 0}">${at >= 0 ? '✓ Watching this search' : '＋ Watch this search'}</button>
      <button type="button" class="ghost" data-share>Share</button>
    </div>`;
  const header = parsed.ambiguous ? `<h1 tabindex="-1">Which ${esc(parsed.name)} job?</h1>` : unsearched
    ? `<h1 tabindex="-1">${esc(parsed.name)} jobs: pick your state</h1><p class="sub">${esc(narrowed)}. No match among the newest ads, and the rest have not been searched.</p>${marketLine(parsed)}${payLine(inPlace, true)}${actions}` : `<p class="eyebrow">${state.p || level !== 'any' || state.c ? 'Matching your filters' : plan.partial ? 'Ads' : 'Recently posted'}</p>
    <h1 tabindex="-1"><span class="big">${num(count)}${atLeast}</span> ${esc(parsed.name)} ${count === 1 ? 'job' : 'jobs'} ${esc(where(state.w))}</h1>
    <p class="sub">${esc(narrowed)}${atLeast ? ' · counted among the newest 1,500 ads' : ''}${counted && countedOn() ? ` · ${countedOn()}` : ''}${state.d > 7 && week && !plan.partial ? ` · <b>${num(week)}</b> in the last 7 days` : ''}${fresh.length ? ` · <b class="hot">${num(fresh.length)} new ${sinceText(since)}</b>` : ''}</p>
    ${corrected && corrected.to === state.q ? `<p class="sub">You typed “${esc(corrected.from)}”.</p>` : ''}
    ${marketLine(parsed)}
    ${loaded.sample.length ? payLine(inPlace, plan.partial || plan.employer) : ''}
    ${actions}`;
  app.querySelector('.answer').innerHTML = header;
  const body = parsed.ambiguous ? '' : state.t === 'who' ? whoTab(parsed, f) : state.t === 'trend' ? trendTab(parsed, f) : state.t === 'runway' ? runway() : jobsTab(parsed, f);
  app.querySelector('.content').innerHTML = parsed.ambiguous ? empty(parsed, list) : tabsBar() + `<div class="tab" data-view="${state.t}">${body}</div>`;
  const input = document.getElementById('q');
  if (input && document.activeElement !== input) input.value = state.q;
  const select = document.getElementById('w');
  if (select) select.value = state.w;
  document.title = `${parsed.name} jobs ${where(state.w)} · ${NAME}`;
  if (state.t === 'trend') wireGovPay();
  if (state.t === 'runway') wireRunway();
  if (state.t === 'jobs' && !cards.length && !parsed.ambiguous) nearby(parsed, mine);
  if (app.querySelector('#also')) alsoSearch(parsed, mine);          // only a short list has the row, and pays for its files
  if (options.focus) app.querySelector(options.focus)?.focus({ preventScroll: true });
  if (options.job !== undefined) app.querySelectorAll('.jobs a.open')[options.job]?.focus({ preventScroll: true });
}

/* ---------- runway: the whole market, and your own money ---------- */
function monthly(a, b, fn) {
  const other = new Map(b);
  return a.filter(([m]) => other.has(m)).map(([m, v]) => [m, fn(v, other.get(m))]);
}
const ratios = () => monthly(outlook.runway.openings, outlook.runway.unemployed, (o, u) => o / u);
function ratioNow() { return ratios().at(-1)[1]; }
const before = series => { const v = series.filter(([m]) => m.startsWith('2019')).map(x => x[1]); return v.reduce((a, b) => a + b, 0) / v.length; };
function runway() {
  if (!outlook) return NO_FIGURES;
  const r = outlook.runway, last = s => s.at(-1)[1];
  /* null when that month was never published, rather than some other month's figure */
  const yearAgo = s => { const [month] = s.at(-1); const hit = s.find(([m]) => m === `${Number(month.slice(0, 4)) - 1}${month.slice(4)}`); return hit ? hit[1] : null; };
  const ratio = ratios(), now = last(ratio), then = before(ratio), weeks = last(r.median_weeks), weeksThen = before(r.median_weeks), layoffs = last(r.layoff_rate), layoffsThen = before(r.layoff_rate);
  const harder = [now < then * 0.95, weeks > weeksThen * 1.05, layoffs > layoffsThen * 1.05];
  const worse = ['fewer openings for each job seeker', 'longer spells of unemployment', 'more layoffs'].filter((_, i) => harder[i]);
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
  return `<section class="panel"><h2>Is it bad for everyone?</h2>
      <p class="lead">${verdict}</p>
      <table class="compare"><thead><tr><th scope="col"></th><th scope="col">Latest</th><th scope="col">2019</th></tr></thead><tbody>
        <tr><th scope="row">Openings for every 100 people looking ${when(ratio)}</th><td><b>${Math.round(now * 100)}</b></td><td>${Math.round(then * 100)}</td></tr>
        <tr><th scope="row">Weeks unemployed, the middle person ${when(r.median_weeks)}</th><td><b>${weeks.toFixed(1)}</b></td><td>${weeksThen.toFixed(1)}</td></tr>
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
    <section class="panel" id="money"><h2>How long your money lasts</h2>
      <form class="money-form">
        ${[['savings', 'Savings you can use', '$'], ['severance', 'Severance, after tax', '$'], ['spend', 'Essential spending a month', '$'], ['health', 'Health insurance a month (COBRA or other), if not in spending', '$'], ['benefit', 'Unemployment benefit a week', '$'], ['weeks', 'Weeks the benefit lasts', '']].map(([id, text, mark]) => `<label><span>${text}</span><span class="input">${mark}<input type="number" inputmode="numeric" min="0" step="1" name="${id}" value="${esc(kept.money[id] ?? '')}"${id === 'health' ? ' placeholder="Optional"' : ''}></span></label>`).join('')}
        <label class="check"><input type="checkbox" name="taxed"${kept.money.taxed === false ? '' : ' checked'}> Take 12% off the benefit for tax (a planning guess: yours depends on income and state)</label>
      </form>
      <p id="runwayResult" class="lead" aria-live="polite"></p>
      <p class="fine">Your figures stay in this browser. Benefit amounts and length differ by state: check yours at <a href="https://www.careeronestop.org/LocalHelp/UnemploymentBenefits/unemployment-benefits.aspx" target="_blank" rel="noopener">CareerOneStop</a>. For health cover, check your COBRA notice or <a href="https://www.healthcare.gov/unemployed/" target="_blank" rel="noopener">HealthCare.gov</a>.</p>
    </section>
    <section class="panel"><h2>Your competition</h2>
      <p>Some ways in are far less crowded than others.</p>
      <table class="compare"><thead><tr><th scope="col">How the person hired got in</th><th scope="col">Applications per hire</th></tr></thead><tbody>${Object.entries(apps.per_hire).sort((a, b) => a[1] - b[1]).map(([how, n]) => `<tr><th scope="row">${esc(how)}</th><td><b>${Math.round(n)}</b></td></tr>`).join('')}</tbody></table>
      <p><b>A referral is the shortest road.</b> Use “Who’s hiring” to pick the employers worth asking people about.</p>
      <p class="fine"><a href="${esc(apps.url)}" target="_blank" rel="noopener">${esc(apps.source)}</a>: ${num(apps.employers)} employers, ${esc(apps.period)}. Only employers who hire through Greenhouse, which lean toward tech and corporate work and are mostly larger ones.</p>
      <h3>Openings for every 100 people looking</h3>
      ${C.line({ dates: ratio.map(x => x[0]), series: [{ name: 'Openings per 100 looking', values: ratio.map(x => x[1] * 100), color: '--series-1' }], label: 'Job openings for every 100 unemployed people since 2019' })}
      <p>Announced job cuts so far this year: <b>${num(off.ytd)}</b>, against ${num(off.prev_ytd)} a year earlier. <a href="${esc(off.url)}" target="_blank" rel="noopener">Challenger, ${esc(off.report)}</a></p>
    </section>`;
}
function wireRunway() {
  const form = app.querySelector('.money-form');
  if (!form) return;
  const show = () => {
    const v = Object.fromEntries([...new FormData(form)].map(([key, text]) => [key, text === '' ? '' : Math.max(0, Number(text))]));
    v.taxed = form.taxed.checked;
    kept.money = v; keep();
    const out = app.querySelector('#runwayResult');
    if (!v.spend) { out.textContent = 'Fill in your monthly spending to see.'; return; }
    const months = MM.runway(v), longShare = outlook.runway.long_share.at(-1)[1];
    out.innerHTML = `<b>${months >= 120 ? 'Ten years or more' : months < 0.5 ? 'Less than half a month' : `About ${months < 24 ? months.toFixed(1) : Math.round(months)} months`}.</b> ${Math.round(longShare)}% of unemployed people have been looking for more than 6 months${months < 6 ? ', so plan for that too' : '. Your money covers at least that long'}.`;
  };
  form.addEventListener('input', show);
  form.addEventListener('submit', e => e.preventDefault());
  show();
}

/* ---------- drawing ---------- */
const method = () => `<div class="method"><h1 tabindex="-1">About the data</h1>
  <h2>Jobs</h2><p>Ads posted in the last ${meta.days} days on employers’ own hiring systems, gathered daily by the open <a href="https://github.com/stapply-ai/ats-scrapers" target="_blank" rel="noopener">ats-scrapers</a> dataset. This is a large part of the market, not all of it: many employers use systems it does not read, and Indeed and LinkedIn carry ads it does not.</p>
  <p>Office and professional titles only. Store, restaurant, driving, trade, clinical and teaching jobs are left out. One employer’s same title in the same place counts once. A job may already be filled even though its ad is still up.</p>
  <h2>Pay</h2><p>${num(meta.paid)} of ${num(meta.jobs)} ads give pay. For ${num(meta.paid_text)} it comes from a range stated in the ad’s wording, read by a program that can get one wrong: check the ad. Nothing is estimated. “Typical” pay takes one figure per employer, then the middle half.</p>
  <h2>Market figures</h2><p>Job-ad trends: <a href="https://github.com/hiring-lab/job_postings_tracker" target="_blank" rel="noopener">Indeed Hiring Lab</a> (CC BY 4.0). Unemployment, openings, hires and layoffs: Bureau of Labor Statistics through FRED. True rate: LISEP. Government pay: BLS Occupational Employment and Wage Statistics. Announced cuts: Challenger, Gray &amp; Christmas.</p>
  <p>${VOUCH}</p>
  <h2>Privacy</h2><p>No account, no tracking. Saved searches, saved jobs and your runway figures stay in this browser.</p>
  <p><button type="button" class="ghost" data-forget>Forget everything saved on this device</button></p></div>`;

function render(options = {}) {
  const badge = document.getElementById('savedCount');
  badge.textContent = kept.jobs.length || '';
  badge.hidden = !kept.jobs.length;
  if (location.hash === '#about') { token++; app.innerHTML = method(); }
  else if (state.q) return void results(options);
  else {
    token++;
    if (state.t === 'runway') { app.innerHTML = `<div class="solo">${runway()}</div>`; wireRunway(); }
    else if (state.t === 'saved') app.innerHTML = `<div class="solo">${savedJobs() || '<div class="notice"><h1 tabindex="-1">No saved jobs yet</h1><p>Tap the bookmark on any job to keep it here and track where you are with it.</p></div>'}${savedSearches()}</div>`;
    else { app.innerHTML = home(); wireForm(); }
    if (state.t === 'saved' || state.t === 'jobs') wireHome();
    document.title = `${NAME} · Who’s hiring for your job, and how tough is it?`;
  }
  if (options.top) scrollTo(0, 0);
  if (options.focus) app.querySelector(options.focus)?.focus({ preventScroll: true });
}

/* one listener for every button and in-page link */
document.addEventListener('click', event => {
  const hit = event.target.closest('[data-tab],[data-set],[data-days],[data-more],[data-job],[data-example],[data-watch],[data-share],[data-state],[data-drop],[data-unsave],[data-go],[data-retry],[data-forget],[data-home],[data-saved],[data-newonly]');
  if (!hit || event.metaKey || event.ctrlKey || event.shiftKey) return;
  const d = hit.dataset;
  if (hit.tagName === 'A') event.preventDefault();
  if (d.tab !== undefined) {
    go({ t: d.tab }, { top: !state.q });
    if (state.q) requestAnimationFrame(() => { const tabs = app.querySelector('.tabs'); if (tabs && tabs.getBoundingClientRect().top < 0) tabs.scrollIntoView(); });
  } else if (d.set !== undefined) {
    const change = JSON.parse(d.set);
    go(change, { top: !!change.c || 'q' in change, focus: 'q' in change || change.c ? '.answer h1' : '[data-filter="l"]' });
  }
  else if (d.days !== undefined) go({ d: Number(d.days) }, { push: false, focus: `[data-days="${Number(d.days)}"]` });
  else if (d.more !== undefined) { const first = shown; shown += 25; render({ job: first }); }
  else if (d.example !== undefined) { const w = document.getElementById('w').value; go({ ...FRESH, q: d.example, w, t: 'jobs' }, { top: true, focus: 'h1' }); }
  else if (d.state !== undefined) go({ w: d.state, t: 'jobs', c: '' }, { top: true, focus: 'h1' });
  else if (d.job !== undefined) {
    const at = kept.jobs.findIndex(j => j.url === d.job), card = hit.closest('.job');
    if (at >= 0) kept.jobs.splice(at, 1);
    else kept.jobs.unshift({ url: d.job, title: card.querySelector('.title').textContent, company: card.querySelector('.who b').textContent, place: card.querySelector('.place').textContent,
      money: card.querySelector('.money').classList.contains('none') ? '' : card.querySelector('.money').firstChild.textContent.trim(), stage: 'Saved', added: iso(new Date()) });
    keep();
    hit.setAttribute('aria-pressed', String(at < 0));
    hit.setAttribute('aria-label', hit.getAttribute('aria-label').replace(/^(Add to|Remove from)/, at < 0 ? 'Remove from' : 'Add to'));
    const badge = document.getElementById('savedCount');
    badge.textContent = kept.jobs.length || ''; badge.hidden = !kept.jobs.length;
  } else if (d.watch !== undefined) {
    const at = watched();
    if (at >= 0) kept.searches.splice(at, 1);
    else {
      const search = { ...Object.fromEntries(WATCHED.map(key => [key, state[key]])), l: level, seen: [], fresh: [], day: iso(new Date()) };    // the level on screen
      load(S.parse(state.q), state.w, state.c).then(({ list }) => { search.seen = S.filter(list, watching(search)).map(a => hash(a.url)); keep(); });
      kept.searches.unshift(search);
      kept.searches.length = Math.min(kept.searches.length, 6);
      found = { key: savedKey(search), fresh: new Set() };
      onlyNew = false;
    }
    keep(); render({ focus: '[data-watch]' });
  } else if (d.share !== undefined) {
    const data = { title: document.title, url: location.href };
    if (navigator.share) navigator.share(data).catch(() => {});
    else navigator.clipboard?.writeText(location.href).then(() => { hit.textContent = 'Link copied'; });
  } else if (d.drop !== undefined) { kept.searches.splice(Number(d.drop), 1); keep(); render(); }
  else if (d.unsave !== undefined) { kept.jobs.splice(Number(d.unsave), 1); keep(); render(); }
  else if (d.go !== undefined) { const s = kept.searches[Number(d.go)]; found = null; go(complete(s), { top: true, focus: 'h1' }); }
  else if (d.retry !== undefined) render();
  else if (d.newonly !== undefined) { onlyNew = !onlyNew; shown = 25; render({ focus: '[data-newonly]' }); }
  else if (d.forget !== undefined) { try { localStorage.removeItem(KEY); } catch {} location.assign(location.pathname); }
  else if (d.home !== undefined) { history.pushState(null, '', location.pathname); state = readAddress(); render({ top: true, focus: 'h1' }); }
  else if (d.saved !== undefined) go({ ...DEFAULTS, t: 'saved' }, { top: true, focus: 'h1' });
});
document.addEventListener('change', event => {
  const t = event.target;
  const back = { push: false, focus: `[data-filter="${t.dataset.filter}"]` };
  if (t.dataset.filter === 'p') go(Number(t.value) ? { p: Number(t.value) } : { p: 0, s: 0 }, back);
  else if (t.dataset.filter === 'l') go({ l: t.value }, back);
  else if (['r', 's', 'u'].includes(t.dataset.filter)) go({ [t.dataset.filter]: t.checked ? 1 : 0 }, back);
  else if (t.dataset.sector !== undefined) { sectorChosen = t.value; render({ focus: '[data-sector]' }); }
  else if (t.dataset.stage !== undefined) { kept.jobs[Number(t.dataset.stage)].stage = t.value; keep(); }
});
addEventListener('hashchange', () => render({ top: true, focus: 'h1' }));
C.listen(document.body);
document.getElementById('updated').textContent = `Jobs updated ${day(meta.built)}`;
render();
})();
