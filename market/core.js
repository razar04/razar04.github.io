/* Figures and shared parts for the job market page. Every number on screen is computed here or in sections.js.
   Rules, in one place:
     - Source series are Indeed's seasonally adjusted, 7-day-average indexes (Feb 1, 2020 = 100), sampled weekly.
     - A "reading" is the average of the last 8 weekly values, which softens, but doesn't remove, one odd week.
     - Changes compare one 8-week reading with another (3 months = 13 weeks back, 1 year = 52, 3 years = 156).
     - A direction is stated only when it holds with and without holiday weeks. The wording lives in claims.js. */
window.createCore = (MK, opts) => {   /* opts.today fixes the date, for tests */
'use strict';
const WIN = 8, DAY = 864e5, CL = window.claims, MT = window.matcher, ROLES = window.createRoles(opts && opts.roles);

/* ---------- DOM ---------- */
function add(el, kids) {
  for (const k of kids) {
    if (k == null || k === false) continue;
    if (Array.isArray(k)) add(el, k);
    else el.append(k.nodeType ? k : document.createTextNode(k));
  }
  return el;
}
function make(el, props) {
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.setAttribute('class', v);
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  return el;
}
const h = (tag, props, ...kids) => add(make(document.createElement(tag), props), kids);
const s = (tag, props, ...kids) => add(make(document.createElementNS('http://www.w3.org/2000/svg', tag), props), kids);
const $ = (q, r = document) => r.querySelector(q);

/* says something to screen readers without moving focus; the region sits inside whatever dialog is open */
let speaker = null;
function announce(text) {
  const home = [...document.querySelectorAll('.ov-box')].pop() || document.querySelector('.side.open') || document.body;
  if (!speaker || speaker.parentNode !== home) { speaker && speaker.remove(); speaker = h('div', { class: 'sr', role: 'status' }); home.append(speaker); }
  const region = speaker;
  region.textContent = '';
  setTimeout(() => { region.textContent = text; }, 60);
}

/* ---------- formatting ---------- */
const MINUS = '\u2212';
const num = v => Math.round(v).toLocaleString('en-US');
const pct = (v, d = 0) => { const r = Number(v.toFixed(d)); return (r > 0 ? '+' : r < 0 ? MINUS : '') + Math.abs(r).toFixed(d) + '%'; };
const date = (iso, o = { month: 'short', day: 'numeric' }) => new Date(iso.slice(0, 10) + 'T12:00:00').toLocaleDateString('en-US', o);
const monthYear = iso => date(iso, { month: 'short', year: 'numeric' });
const fullDate = iso => date(iso, { month: 'short', day: 'numeric', year: 'numeric' });
const today = () => (opts && opts.today) || new Date().toLocaleDateString('en-CA');   /* the visitor's own day, as YYYY-MM-DD */
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const ordinal = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const plural = (n, one, many = one + 's') => `${num(n)} ${n === 1 ? one : many}`;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/* ---------- fields ---------- */
const FIELD = Object.fromEntries(MK.fields.map(f => [f.slug, f]));
FIELD.all = { slug: 'all', name: 'All US jobs', short: 'All jobs', words: '' };
const SLUGS = MK.fields.map(f => f.slug);
const stateName = c => has(MK.states, c) ? MK.states[c] : '';

/* ---------- analytics ---------- */
const meanAt = (a, i) => CL.reading(a, i);
const roll = a => a.map((_, i) => meanAt(a, i));
const change = (a, weeks) => (meanAt(a, a.length - 1) / meanAt(a, a.length - 1 - weeks) - 1) * 100;
const cache = new Map();
/* level, q, yoy and y3 use every week; .without and .matched leave holiday weeks out (see claims.js) */
function metrics(slug, kind = 'new') {
  const key = `${slug}|${kind}`;
  if (!cache.has(key)) cache.set(key, CL.figures(MK.series[slug][kind], MK.dates, kind));
  return cache.get(key);
}
const order = (kind, key, without) => { const v = x => (without ? metrics(x, kind).without : metrics(x, kind))[key]; return [...SLUGS].sort((a, b) => v(b) - v(a)); };
const rank = (slug, kind, key, without) => order(kind, key, without).indexOf(slug) + 1;
/* colour only: up, down or unchanged, from the rounded figure on screen */
const dir = v => Math.round(v) > 0 ? 'up' : Math.round(v) < 0 ? 'down' : 'flat';

/* the words for one field; all of them come from claims.js */
function verdict(slug, kind = 'new') {
  const m = metrics(slug, kind), all = metrics('all', kind);
  return {
    m, all, headline: CL.headline(slug, kind, m), versus: CL.versus(slug, m, all), three: CL.threeMonths(m), longer: CL.longer(slug, kind, m),
    holiday: CL.holidayNote(CL.holidays(MK.dates, kind), m), other: kind === 'new' ? CL.otherAds(m, metrics(slug, 'total')) : '',
  };
}

/* ---------- time of year (all US jobs; field series are already adjusted for it) ---------- */
function season() {
  const v = MK.season.new.map(x => x.pct), now = new Date().getMonth();
  let best = (now + 1) % 12;
  for (let i = 2; i <= 6; i++) { const m = (now + i) % 12; if (v[m] > v[best]) best = m; }
  const mood = v[now] <= -2 ? 'slow' : v[now] >= 2 ? 'busy' : 'typical';
  return { pct: v, now, best, mood, nowName: MONTHS[now], bestName: MONTHS[best] };
}
const seasonYears = () => { const y = +MK.meta.through.slice(0, 4); return `${y - 5}\u2013${y - 1}`; };
const againstAverage = v => `${Math.abs(Math.round(v))}% ${v < 0 ? 'below' : 'above'} average`;

/* ---------- open roles, fetched one list at a time ----------
   A list is a field ('data') or a job role ('role:product-manager'). From the employers we read ourselves.
   Where scripts/open_jobs.py has built data/all/, every job it holds (ours included) is used instead. */
const rows = {}, pending = {}, failed = new Set(), parsed = new Map(), cached = new Map();
let full = null, asked = null;
const whichData = () => asked || (asked = fetch('data/all/index.json')
  .then(r => (r.ok ? r.json() : null))
  .then(d => { full = d && d.fields && d.jobs ? d : null; })
  .catch(() => {}));
const roleOf = key => (key.startsWith('role:') ? ROLES.by[key.slice(5)] || null : null);
const read = url => fetch(url).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
function fetchList(key) {
  const role = roleOf(key);
  if (!role) return read(full && has(full.fields, key) ? `data/all/${key}.json` : `data/listings/${key}.json`).then(d => d.rows);
  if (full && full.roles && has(full.roles, role.id)) return read(`data/all/roles/${role.id}.json`).then(d => d.rows);
  /* a set built before there were role lists: the titles that belong, from the role's own field */
  return loadRoles(role.field).then(ok => { if (!ok) throw new Error('field'); return rows[role.field].filter(r => ROLES.belongs(role.id, r[1])); });
}
function loadRoles(slug) {
  if (rows[slug]) return Promise.resolve(true);
  failed.delete(slug);
  if (!pending[slug]) pending[slug] = whichData()
    .then(() => fetchList(slug))
    .then(list => { rows[slug] = list; return true; })
    .catch(() => { failed.add(slug); return false; })
    .finally(() => { delete pending[slug]; });
  return pending[slug];
}
const rolesState = slug => rows[slug] ? 'ready' : failed.has(slug) ? 'failed' : 'loading';
/* pay by job title, from the Bureau of Labor Statistics; fetched when a field is first opened */
let payData = null, payPending = null, payFailed = false;
function loadPay() {
  if (payData) return Promise.resolve(true);
  payFailed = false;
  if (!payPending) payPending = fetch('data/pay.json')
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(d => { payData = d; return true; })
    .catch(() => { payFailed = true; return false; })
    .finally(() => { payPending = null; });
  return payPending;
}
const payState = () => payData ? 'ready' : payFailed ? 'failed' : 'loading';
/* one small file per state, fetched when that state is chosen */
const statePay = {}, statePending = {}, stateFailed = new Set();
function loadStatePay(code) {
  if (!has(MK.states, code)) return Promise.resolve(false);
  if (statePay[code]) return Promise.resolve(true);
  stateFailed.delete(code);
  if (!statePending[code]) statePending[code] = fetch(`data/pay/${code}.json`)
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(d => { statePay[code] = d; return true; })
    .catch(() => { stateFailed.add(code); return false; })
    .finally(() => { delete statePending[code]; });
  return statePending[code];
}
const statePayState = code => statePay[code] ? 'ready' : stateFailed.has(code) ? 'failed' : 'loading';
/* the government job titles closest to a field, the one most people hold first. With a state whose file has
   arrived, each also carries that state's figures, or null where BLS publishes none. */
function payFor(slug, code) {
  const role = roleOf(slug);
  if (!payData || !(role || has(payData.fields, slug))) return null;
  const { fields, occupations, all, notes, year, month, retrieved } = payData;
  const here = code && statePay[code] && statePay[code].year === year ? statePay[code] : null;
  const rows = (role ? role.pay.filter(c => has(occupations, c)) : fields[slug]).map(c => ({ ...occupations[c], local: here ? here.occupations[c] || null : null })).sort((a, b) => b.jobs - a.jobs);
  return { rows, all: { ...all, local: here ? here.all : null }, place: here ? stateName(code) : '', placeRetrieved: here ? here.retrieved : '', note: role ? '' : (notes || {})[slug] || '', year, month, retrieved };
}
/* ---------- pay the ads themselves state ---------- */
const PAY_FLOOR = 5;    /* fewer ads than this and there is no "typical" */
/* from the ads that give a range or one fixed figure, each counted at its middle. converted: some of them give
   it by the hour, day, week or month, counted here as a full-time year. */
function postedPay(list) {
  const ranged = list.filter(r => r.pay && r.pay[0] && r.pay[1]);
  const mids = ranged.map(r => (r.pay[0] + r.pay[1]) / 2).sort((a, b) => a - b);
  const at = q => { const x = (mids.length - 1) * q, i = Math.floor(x); return mids[i] + (mids[Math.min(i + 1, mids.length - 1)] - mids[i]) * (x - i); };
  return { n: mids.length, of: list.length, converted: ranged.some(r => r.unit), ...(mids.length >= PAY_FLOOR ? { p25: at(.25), median: at(.5), p75: at(.75) } : {}) };
}
const thousands = v => `$${Math.round(v / 1000)}k`;
const payRange = ([low, high]) => (thousands(low) === thousands(high) ? thousands(low) : `${thousands(low)}\u2013${thousands(high)}`);
/* one ad's pay, in the unit the ad used */
const UNITS = { h: [2080, 'an hour'], d: [260, 'a day'], w: [52, 'a week'], m: [12, 'a month'] };
function statedPay({ pay, unit }) {
  if (!pay) return '';
  const [times, per] = UNITS[unit] || [1, 'a year'];
  const one = v => {
    if (times === 1) return thousands(v);
    const x = Math.round((v / times) * 100) / 100;
    return `$${x.toLocaleString('en-US', Number.isInteger(x) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };
  const [low, high] = pay;
  const amount = !low ? `Up to ${one(high)}` : !high ? `From ${one(low)}` : one(low) === one(high) ? one(low) : `${one(low)}\u2013${one(high)}`;
  return `${amount} ${per}, as posted`;
}
/* false for a role list made do from a field, because no lists by role were built: it has some of the titles
   and no pay */
const wholeList = key => { const role = roleOf(key); return !role || !!(full && full.roles && has(full.roles, role.id)); };
/* a yearly wage to the nearest thousand; "+" where BLS only says "at least this much" */
const money = (row, key) => `$${Math.round(row[key] / 1000)}k${(row.capped || []).includes(key) ? '+' : ''}`;
/* small state counts keep BLS's own rounding (to the nearest 10) */
const headcount = v => v >= 1e6 ? `${(v / 1e6).toFixed(1)} million` : num(v >= 1e4 ? Math.round(v / 1000) * 1000 : v);
/* a listing's age is counted from the visitor's day, so an old page never calls old roles new */
const ages = new Map();     /* a field can hold tens of thousands of ads but only some sixty different dates */
const age = iso => {
  const now = today(), key = now + iso;
  if (!ages.has(key)) ages.set(key, Math.max(0, Math.round((new Date(now + 'T12:00:00') - new Date(iso + 'T12:00:00')) / DAY)));
  return ages.get(key);
};
const ago = iso => { const d = age(iso); return d === 0 ? 'today' : d === 1 ? '1 day ago' : `${d} days ago`; };
/* Remote means fully remote: what the collector marked, or work-from-home wording on a US ad. A title that says
   hybrid settles it; "remote-friendly" and a hybrid location don't count unless remote is offered too. "Home
   Office" is a head office, not work from home. */
const AT_HOME = /work[\s-]*(?:at|from)[\s-]*home|\bhome[\s-]*(?:based|tele\w+)|telecommut|\btele[\s-]*work|\bvirtual\b(?![\s-]*reality)/i;
const HOME_TITLE = /work(?:ing)?[\s-]*(?:at|from)[\s-]*home/i;   /* in a title only the whole phrase: "virtual" or "home-based" can name the work */
const HYBRID_TITLE = /(?:^|[(\[|,\/\u2013\u2014-])\s*hybrid\s*(?:$|[()\]|,\/\u2013\u2014-])/i;   /* "(Hybrid)", not "Hybrid Cloud Engineer" */
/* the place names work from home without calling that same arrangement hybrid */
const homeAlone = loc => loc.split(PLACE_BREAK).some(p => AT_HOME.test(p) && !/hybrid/i.test(p));
function remoteness(title, loc, states, flag) {
  if (HYBRID_TITLE.test(title) && !/\bremote\b/i.test(title)) return flag === 1 ? 0 : flag;
  const us = states.length > 0 || /\b(?:us|usa|united states)\b/i.test(loc);
  if (us && (homeAlone(loc) || (HOME_TITLE.test(title) && !/hybrid/i.test(`${title} ${loc}`)))) return 1;
  if (flag !== 1) return flag;
  const said = loc.replace(/remote[\s-]*friendly|hybrid[\s-]*remote|remote[\s-]*hybrid|hybrid\s*\([^)]*\)/gi, '');   /* "Hybrid Remote" is one ATS's word for hybrid */
  const hybrid = said !== loc || /hybrid/i.test(loc);
  return hybrid && !/\bremote\b/i.test(said) && !homeAlone(loc) ? 0 : flag;
}
/* pay: [low, high] as a year's figures, 0 for an end the ad does not give; unit: how the ad gave it */
const listedPay = (low, high) => ((low > 0 || high > 0) && !(low > 0 && high > 0 && high < low) ? [low > 0 ? low : 0, high > 0 ? high : 0] : null);
const toRole = ([company, title, loc, states, remote, posted, lv, url, low, high, unit]) => ({ company, title, loc, states, remote: remoteness(title, loc, states, remote), date: posted, lv, level: MK.openings.levels[lv], url: /^https?:\/\//.test(url) ? url : null, pay: listedPay(low, high), unit: unit || '' });
const LEVELS = { any: () => true, early: l => l <= 1, mid: l => l === 2 || l === 3, lead: l => l >= 4 };
/* A state list holds ads that name the state among a few. One naming WIDE states or more is a national or
   many-office ad, so it is listed apart ('wide') and doesn't pass for a local one. */
const WIDE = 5;
const PLACES = { all: () => true, state: (r, st) => r.states.includes(st) && r.states.length < WIDE, wide: (r, st) => r.states.includes(st) && r.states.length >= WIDE, remote: r => r.remote === 1 };
/* One row is one ad. Filters look at single ads; only afterwards are ads with the same title at the same
   employer shown as one role. So a place, date, level or remote filter can't lead to an ad that fails it. */
function ads(slug) {
  if (!rows[slug]) return [];
  if (!parsed.has(slug)) parsed.set(slug, rows[slug].map(toRole).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)));
  return parsed.get(slug);
}
/* the newest ad stands for the role; each other place keeps a link of its own */
function group(list) {
  const by = new Map();
  for (const ad of list) {
    const key = ad.company + '|' + ad.title.toLowerCase(), was = by.get(key);
    if (!was) { by.set(key, { ...ad, others: [] }); continue; }
    was.states = [...new Set([...was.states, ...ad.states])];
    if (ad.loc !== was.loc && !was.others.some(o => o.loc === ad.loc)) was.others.push(ad);
  }
  return [...by.values()];
}
/* one screen asks for the same list several times over, so each answer is kept */
function openings(slug, { days = 30, place = 'all', state = '', level = 'any', after = '' } = {}) {
  if (!rows[slug]) return [];
  const key = [slug, days, place, state, level, after, today()].join('|');
  if (!cached.has(key)) cached.set(key, group(ads(slug).filter(r => age(r.date) <= days && r.date > after && LEVELS[level](r.lv) && PLACES[place](r, state))));
  return cached.get(key);
}
/* the other places of a role, with any the search names first, so its link isn't buried */
function placesFirst(role, text) {
  const own = `${role.title} ${role.company}`.toLowerCase();
  const words = text.toLowerCase().split(/\s+/).filter(w => w && !own.includes(w));
  const named = o => words.length > 0 && words.every(w => o.loc.toLowerCase().includes(w));
  return role.others.filter(o => o.url).sort((a, b) => named(b) - named(a));
}
/* Places are saved whole; a long list is shortened here. Whatever put the ad on screen (the state chosen,
   the words searched) comes first, so a row doesn't look as if it shouldn't be there. */
const SHOWN = 90, PLACE_BREAK = /\s*(?:[|;\u2022]| \/ )\s*/;   /* not 'or': 'within Canada or United States' is one thought */
/* one state's name inside another's, or a city's */
const NOT_THIS = { va: /west virginia/gi, wa: /washington,?\s*(district of columbia|d\.?\s?c\b\.?)/gi, ks: /kansas city/gi };
function placeText(loc, { state = '', find = '' } = {}) {
  if (loc.length <= SHOWN) return loc;
  const name = state ? new RegExp(`\\b${stateName(state)}\\b`, 'i') : null, code = new RegExp(`\\b${state.toUpperCase()}\\b`);   /* whole words: Arkansas is not Kansas */
  const inState = p => { if (!state) return false; const t = p.replace(NOT_THIS[state] || '', ''); return name.test(t) || code.test(t); };
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const rank = p => 2 * words.filter(w => p.toLowerCase().includes(w)).length + inState(p);
  const parts = loc.split(PLACE_BREAK).filter(Boolean);
  const ordered = [...parts].sort((a, b) => rank(b) - rank(a));
  const local = ordered.findIndex(inState);   /* a searched place leads; the state chosen stays next to it */
  if (local > 1) ordered.splice(1, 0, ...ordered.splice(local, 1));
  const shown = ordered.slice(0, 1);
  for (const p of ordered.slice(1)) { if ([...shown, p].join(' / ').length > SHOWN) break; shown.push(p); }
  let text = shown.join(' / ');
  if (text.length > SHOWN) text = text.slice(0, SHOWN).replace(/\s+\S*$/, '').replace(/[ ,\/-]+$/, '') + '\u2026';
  const left = parts.length - shown.length, named = inState(text);
  if (left) text += ` + ${left} more place${left > 1 ? 's' : ''}`;
  return state && !named ? `${text} (full list includes ${state === 'dc' ? 'Washington, DC' : stateName(state)})` : text;
}
/* every word must appear in the title, the employer or one of the places */
function search(list, text) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  return list.filter(r => {
    const where = `${r.title} ${r.company} ${r.loc} ${r.others.map(o => o.loc).join(' ')}`.toLowerCase();
    return words.every(w => where.includes(w));
  });
}
/* The tracked employers are a small slice, so each list also links to the big job sites' own search.
   Only the job words and the place go in the address. The words are the visitor's own where they gave
   some, else the role's name, else the field's. */
const SEARCH = {
  data: 'data analytics', software: 'software development', itsys: 'IT systems', itops: 'IT support', pm: 'project management',
  mgmt: 'management', finance: 'finance', accounting: 'accounting', insurance: 'insurance', hr: 'human resources',
  admin: 'administrative', marketing: 'marketing', media: 'communications', sales: 'sales', service: 'customer service',
  logistics: 'supply chain', mecheng: 'mechanical engineering', eleceng: 'electrical engineering', indeng: 'industrial engineering', civeng: 'civil engineering',
};
function searchLinks(slug, place = 'all', state = '', words = '') {
  const role = roleOf(slug), what = words || (role ? role.search || role.name : SEARCH[slug]), remote = place === 'remote';
  const named = place === 'state' || place === 'wide' ? (state === 'dc' ? 'Washington, DC' : stateName(state)) : '';
  const at = (base, params) => `${base}?${new URLSearchParams(params)}`;
  return {
    what, where: remote ? 'remote' : named || 'the US',
    indeed: at('https://www.indeed.com/jobs', { q: what, l: remote ? 'Remote' : named || 'United States' }),
    linkedin: at('https://www.linkedin.com/jobs/search/', { keywords: what, location: named ? `${named}, United States` : 'United States', ...(remote ? { f_WT: '2' } : {}) }),
  };
}
/* job-title shortcuts above each field's list. Each matches words in the job title only, never the employer or city. */
const TITLES = {
  data: ['data analyst', 'data scientist', 'data engineer', 'analytics engineer'],
  software: ['software engineer', 'full stack', 'machine learning', 'backend'],
  itsys: ['security engineer', 'security analyst', 'systems analyst', 'business systems'],
  itops: ['network engineer', 'devops', 'system administrator', 'help desk'],
  pm: ['project manager', 'program manager', 'project coordinator', 'program coordinator'],
  mgmt: ['general manager', 'operations manager', 'business operations', 'chief of staff'],
  finance: ['financial advisor', 'risk', 'credit', 'fp&a'],
  accounting: ['accountant', 'financial analyst', 'payroll', 'controller'],
  insurance: ['underwriter', 'claims', 'adjuster', 'insurance agent'],
  hr: ['recruiter', 'talent acquisition', 'human resources', 'benefits'],
  admin: ['administrative assistant', 'executive assistant', 'office manager', 'receptionist'],
  marketing: ['marketing manager', 'product marketing', 'marketing specialist', 'marketing coordinator'],
  media: ['communications', 'writer', 'social media', 'editor'],
  sales: ['account executive', 'account manager', 'sales representative', 'business development'],
  service: ['customer service', 'customer success', 'support specialist', 'client service'],
  logistics: ['supply chain', 'procurement', 'buyer', 'logistics'],
  mecheng: ['mechanical engineer', 'mechanical design', 'thermal', 'propulsion'],
  eleceng: ['electrical engineer', 'controls engineer', 'hardware engineer', 'fpga'],
  indeng: ['manufacturing engineer', 'quality engineer', 'process engineer', 'systems engineer'],
  civeng: ['civil engineer', 'structural engineer', 'safety', 'environmental health'],
};
/* one spelling per title: punctuation and hyphens become spaces, and the common variants are joined up */
const spellings = new Map();
function spelled(title) {
  let t = spellings.get(title);
  if (t === undefined) {
    t = ` ${title.toLowerCase().replace(/[^a-z0-9&]+/g, ' ')}`
      .replace(/ fullstack/g, ' full stack').replace(/ helpdesk/g, ' help desk').replace(/ back end/g, ' backend')
      .replace(/ systems administrat/g, ' system administrat').replace(/ adviser/g, ' advisor').replace(/ adjustor/g, ' adjuster');
    spellings.set(title, t);
  }
  return t;
}
/* the shortcut has to start a word: "marketing manager" is not "remarketing manager" */
const titled = (role, words) => spelled(role.title).includes(` ${words}`);
/* "Senior Manager, Business Operations": the ads at that level come first, the rest keep their order */
function nearLevel(list, want) {
  if (want == null) return list;
  const off = r => Math.min(2, Math.abs(r.lv - want));
  return [...list].sort((a, b) => off(a) - off(b));
}
/* newest first, but no single employer fills the screen */
function spread(list, max = 2) {
  const seen = {}, first = [], rest = [];
  for (const r of list) ((seen[r.company] = (seen[r.company] || 0) + 1) <= max ? first : rest).push(r);
  return first.concat(rest);
}

/* ---------- what to do next ---------- */
function actions(slug, { state = '', stage = 'looking', role = '' } = {}) {
  const f = FIELD[slug], A = MK.reports.applications, st = stateName(state), se = season();
  const mine = ROLES.by[role] || null, key = mine ? 'role:' + mine.id : slug;
  const ready = rolesState(key) === 'ready', waiting = rolesState(key) === 'failed' ? 'The list of open roles didn\u2019t load.' : 'Open roles are loading.';
  /* a step counts in the chosen state, and offers the US list when the state has none */
  const here = state ? { place: 'state' } : {}, inSt = state ? ` in ${st}` : '';
  const tally = filter => ({ n: openings(key, { ...filter, ...here, state }).length, wide: state ? openings(key, { ...filter, place: 'wide', state }).length : 0, us: openings(key, filter).length });
  const early = tally({ level: 'early' });
  const apart = (n, filter) => n ? [{ label: `See ${num(n)} listed in 5 or more states`, want: { ...filter, place: 'wide' } }] : [];
  const see = (t, filter) => !ready ? [] : t.n ? [{ label: 'See them', want: { ...filter, ...here } }]
    : [...apart(t.wide, filter), ...(t.us ? [{ label: `See ${num(t.us)} across the US`, want: filter }] : [])];
  /* "none here" must not hide the ads that name the state among many */
  const none = (t, what, plain) => t.wide ? `No ${what} names ${st} among fewer than 5 states. ${plural(t.wide, 'role')} ${t.wide === 1 ? 'lists' : 'list'} it among 5 or more.` : plain;
  /* other names for the same work: related roles, or the field's common titles */
  const others = mine ? mine.related.map(id => ({ label: ROLES.by[id].name, want: { view: id } }))
    : ready ? TITLES[slug].filter(t => openings(slug).some(r => titled(r, t))).map(t => ({ label: t, want: { ...here, title: t } })) : [];
  const by = A.source.split(',')[0];
  const L = MK.layoffs, year = L.report.slice(-4), cuts = Math.round((L.ytd / L.prev_ytd - 1) * 100);
  const gov = L.industries.find(x => x.name === 'Government'), mostlyGov = gov && cuts < 0 && gov.prev - gov.ytd > (L.prev_ytd - L.ytd) / 2;
  const list = {
    referral: { id: 'referral', verb: 'Ask', title: 'Ask two people for a referral', why: 'Start with people who work, or have worked, where you want to apply.', cta: 'Copy a message', copy: `Hi [name], I'm exploring ${mine ? mine.name : f.name} roles and saw [company] is hiring a [job title]. Would you be open to referring me, or telling me a bit about the team? I can send a short summary of my background so it's easy to forward. Thank you!` },
    titles: { id: 'titles', verb: 'Search', title: 'Search more than one job title', why: others.length ? 'The same work is advertised under different titles. Tap one to see those jobs.' : 'The same work is advertised under different titles.', go: others },
    remote: { id: 'remote', verb: 'Balance', title: "Don't rely on remote roles alone", why: `One hire took about ${Math.round(A.remote)} applications for remote jobs, ${Math.round(A.hybrid)} for hybrid and ${Math.round(A.onsite)} for on-site.`, note: `All roles at employers using ${by}, ${A.period}.` },
    season: { id: 'season', verb: 'Prepare',
      title: se.mood === 'slow' ? `Keep applying, and get ready for ${se.bestName}` : se.mood === 'busy' ? `Apply now: ${se.nowName} is usually busy` : 'Keep a steady pace',
      why: se.mood === 'slow' ? `New ads across all jobs usually run ${againstAverage(se.pct[se.now])} in ${se.nowName}, and ${againstAverage(se.pct[se.best])} by ${se.bestName}.`
        : se.mood === 'busy' ? `New ads across all jobs usually run ${againstAverage(se.pct[se.now])} in ${se.nowName}.` : `${se.nowName} is usually a typical month for new ads.`,
      note: `${se.mood === 'slow' ? 'A quiet month is no reason to hold back a good application. ' : ''}Based on ${seasonYears()}; this year may differ.` },
    early: { id: 'early', verb: 'Apply', title: !ready ? 'Target early-career roles' : early.n ? `Target the ${plural(early.n, 'early-career role')}` : 'Early-career roles are scarce here', why: !ready ? waiting : early.n ? `Intern, new-grad and junior titles posted${inSt} in the last 30 days by tracked employers.` : none(early, 'intern or junior role from the last 30 days', `Tracked employers posted no intern or junior titles${inSt} in the last 30 days. Look at smaller and local employers.`), go: see(early, { level: 'early' }) },
    ready: { id: 'ready', verb: 'Prepare', title: 'Refresh your resume and references now', why: `US employers announced ${num(L.ytd)} job cuts so far in ${year}, ${Math.abs(cuts)}% ${cuts < 0 ? 'fewer' : 'more'} than a year earlier.${mostlyGov ? ' Most of the drop is government.' : ''}`, note: 'Announced plans across all industries. Your field is not broken out. Source: Challenger, Gray & Christmas.' },
    compare: { id: 'compare', verb: 'Compare', title: 'Check two other fields before you move', why: 'See whether demand is actually better where you are thinking of going.', go: [{ label: 'Compare fields', board: true }], note: 'Demand is only half of it. We have no data on whether your skills transfer.' },
  };
  const plans = { looking: ['referral', 'titles', ...(state ? [] : ['remote']), 'season'], employed: ['compare', 'referral', 'season', 'titles'], worried: ['ready', 'referral', 'compare', 'season'], grad: ['early', 'referral', 'titles', 'season'] };
  return plans[stage].map(k => list[k]);
}
const STAGES = [['looking', 'Job searching'], ['employed', 'Exploring'], ['worried', 'Worried about layoffs'], ['grad', 'New grad']];

/* ---------- saved choices and return visits (this browser only) ---------- */
function store() {
  const KEY = 'jm-market-v1';
  let data = {};
  try { const saved = JSON.parse(localStorage.getItem(KEY)); if (saved && typeof saved === 'object') data = saved; } catch { /* private mode, or unreadable */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* private mode */ } };
  /* drop anything that no longer matches the data */
  if (!SLUGS.includes(data.field)) delete data.field;
  if (!ROLES.by[data.role] || ROLES.by[data.role].field !== data.field) delete data.role;
  if (typeof data.title !== 'string' || data.title.length > 80) delete data.title;
  if (!has(MK.states, data.state)) delete data.state;
  if (!STAGES.some(x => x[0] === data.stage)) delete data.stage;
  data.compare = Array.isArray(data.compare) ? data.compare.filter(x => SLUGS.includes(x)).slice(0, 2) : [];
  if (!data.done || typeof data.done !== 'object') data.done = {};
  return { get: () => data, set(patch) { Object.assign(data, patch); save(); }, clear() { data = {}; try { localStorage.removeItem(KEY); } catch { /* private mode */ } } };
}
/* the figures this page shows today, so a later visit can compare with what was really seen */
function snapshot(field) {
  const v = Object.fromEntries(['new', 'total'].map(kind => [kind, Object.fromEntries(SLUGS.map(x => {
    const m = metrics(x, kind); return [x, [m.q, m.yoy, m.y3, m.level].map(n => +n.toFixed(4))];
  }))]));
  return { day: today(), through: MK.meta.through, field: field || '', v };
}
const usable = x => !!x && typeof x.day === 'string' && typeof x.through === 'string' && !!x.v && !!x.v.new && !!x.v.total;
/* records today's visit and returns the last one made on an earlier day, if any */
function visit(st) {
  const { last, prior, field } = st.get(), now = snapshot(field);
  const before = usable(last) && last.day < now.day ? last : usable(prior) ? prior : null;
  st.set({ last: now, prior: before });
  return before;
}
/* rank among the fields in a saved snapshot; column 0 to 3 = 3 months, 1 year, 3 years, since 2020 */
const rankThen = (table, slug, i) => SLUGS.filter(x => table[x]).sort((a, b) => table[b][i] - table[a][i]).indexOf(slug) + 1;
function since(slug, prior, state, key = slug) {
  const newer = openings(key, { days: 60, after: prior.day });
  const was = prior.through < MK.meta.through ? prior.v.new[slug] : null;
  return {
    last: prior.day, capped: age(prior.day) > 60, ready: rolesState(key) === 'ready',
    roles: newer.length, inState: state ? newer.filter(r => r.states.includes(state)).length : 0, employers: new Set(newer.map(r => r.company)).size,
    before: was ? { q: was[0], yoy: was[1], rankYoy: rankThen(prior.v.new, slug, 1) } : null,
    now: { ...metrics(slug, 'new'), rankYoy: rank(slug, 'new', 'yoy') },
  };
}

/* ---------- overlays ---------- */
function overlay(cls, label, build, onClose) {
  const last = document.activeElement;
  const onTop = () => [...document.querySelectorAll('.ov')].pop() === wrap;
  const close = () => {
    if (!wrap.isConnected) return;
    wrap.remove(); document.removeEventListener('keydown', onKey);
    if (!document.querySelector('.ov, .side.open')) document.body.classList.remove('locked');
    last && last.isConnected && last.focus && last.focus({ preventScroll: true });
    onClose && onClose();
  };
  const onKey = e => {
    if (!onTop()) return;
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    if (e.key === 'Tab') {
      const f = [...box.querySelectorAll('button,a[href],input,select,textarea,summary,[tabindex="0"]')].filter(x => x.offsetParent);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  };
  const box = h('div', { class: 'ov-box', role: 'dialog', 'aria-modal': 'true', 'aria-label': label });
  const wrap = h('div', { class: 'ov ' + cls, onclick: e => { if (e.target === wrap) close(); } }, box);
  build(box, close);
  document.body.append(wrap);
  document.body.classList.add('locked');
  document.addEventListener('keydown', onKey);
  /* with a mouse or trackpad, start in the search box; on touch, don't throw the keyboard up unasked */
  const first = (matchMedia('(pointer:fine)').matches && box.querySelector('input[type=search]')) || box.querySelector('button,a[href],input');
  first && first.focus({ preventScroll: true });
  return close;
}

/* what the box shows: the matcher's suggestions, then any field whose own name matches what was typed */
function searchFields(title, duties = '') {
  if (!title.trim() && !duties.trim()) return { fit: 'empty', items: [...MK.fields].sort((a, b) => a.name.localeCompare(b.name)).map(f => ({ f })) };
  const found = MT.match(title, duties);
  const items = found.results.map(r => ({ f: FIELD[r.slug], why: r.why, note: r.note, strong: r.strong, suggested: true }));
  const typed = MT.words(title);
  const byName = typed.length ? MK.fields.filter(f => { const name = MT.words(f.name); return typed.every(t => name.some(n => n.startsWith(t))); }) : [];
  for (const f of byName) if (!items.some(i => i.f === f)) items.push({ f, why: 'Field name' });
  return { fit: found.fit === 'none' && byName.length ? 'name' : found.fit, items };
}
const FIT = { loose: 'No clear match. These are the nearest.', none: 'None of the 20 office fields fits that well. They come from Indeed\u2019s categories, so many jobs have none of their own.' };

/* onRole: offer job roles too. example: what they searched last, shown in the empty box. */
function picker({ state = '', title = 'What kind of work do you do?', askState = true, example = '', onPick, onRole }) {
  overlay('ov-picker', title, (box, close) => {
    const sel = h('select', { id: 'pk-state' }, h('option', { value: '', text: 'Skip for now' }),
      Object.entries(MK.states).sort((a, b) => a[1].localeCompare(b[1])).map(([k, v]) => h('option', { value: k, text: v })));
    sel.value = state;
    const results = h('ul', { class: 'pk-list' }), message = h('p', { class: 'pk-msg' });
    const choose = slug => { close(); onPick(slug, sel.value, input.value.trim()); };
    const chooseRole = id => { const typed = input.value.trim(); close(); onRole(id, typed, sel.value); };
    const search = () => searchFields(input.value, about.value);
    const rolesFound = () => (onRole ? ROLES.find(input.value).slice(0, 5) : []);
    const refresh = () => { const found = draw(), n = rolesFound().length; announce(n ? plural(n, 'matching job title') : found.fit === 'none' ? FIT.none : plural(found.items.length, 'matching field')); };
    /* Enter only picks a clear match; a loose one has to be chosen on purpose */
    const enter = e => {
      if (e.key !== 'Enter') return;
      const role = onRole && ROLES.clear(input.value);
      if (role) return chooseRole(role.id);
      const { items } = search();
      if (!rolesFound().length && items[0] && (items[0].strong || (items.length === 1 && !items[0].suggested))) choose(items[0].f.slug);
    };
    const input = h('input', { type: 'search', class: 'pk-input', placeholder: example ? `Your job title, e.g. "${example}"` : 'Your job title', 'aria-label': 'Your job title, or a field name', autocomplete: 'off', oninput: refresh, onkeydown: enter });
    const about = h('textarea', { class: 'pk-about', rows: 2, 'aria-label': 'What you do, in a few words', placeholder: 'Tasks, tools, or who you support', oninput: refresh });
    function roleRow({ role }) {
      const counts = full && full.role_counts && full.role_counts[role.id], n = counts ? counts[sel.value || 'all'] || 0 : null;
      return h('li', {}, h('button', { type: 'button', 'data-f': `pk-role-${role.id}`, onclick: () => chooseRole(role.id) },
        h('span', { class: 'pk-name' }, role.name, h('small', { text: `Market trend: ${FIELD[role.field].name}` })),
        n == null ? null : h('span', { class: 'pk-chg' }, h('b', { text: num(n) }), h('small', { text: `jobs, ${sel.value ? sel.value.toUpperCase() : 'US'}` }))));
    }
    const label = text => h('li', { class: 'pk-label' }, text);
    function row({ f, why, note, strong, suggested }) {
      const m = metrics(f.slug), d = dir(m.yoy);
      return h('li', {}, h('button', { type: 'button', onclick: () => choose(f.slug) },
        h('span', { class: 'pk-name' }, f.name,
          why ? h('small', { text: suggested ? `${strong ? 'Clear match' : 'Loose fit'}. ${why}.` : why }) : null,
          suggested ? h('small', { text: f.examples ? `Indeed\u2019s examples: ${f.examples}` : 'Indeed gives no examples for this field.' }) : null,
          note ? h('small', { text: note }) : null),
        h('span', { class: 'pk-chg ' + d }, h('b', { text: pct(m.yoy) }), h('small', { text: 'new ads, 1 yr' }))));
    }
    function draw() {
      const found = search(), roles = rolesFound();
      /* with a job title found, the broad fields are only a fall-back: keep the best two */
      message.textContent = roles.length ? '' : FIT[found.fit] || '';
      message.hidden = !message.textContent;
      const fields = roles.length ? (found.fit === 'none' ? [] : found.items.slice(0, 2)) : found.items;
      results.replaceChildren(...(roles.length ? [label('Job titles'), ...roles.map(roleRow), ...(fields.length ? [label('Or a broad field')] : [])] : []), ...fields.map(row));
      if (!roles.length && found.fit === 'none') results.append(h('li', {}, h('button', { type: 'button', class: 'pk-all', text: 'See all 20 fields', onclick: () => { input.value = ''; about.value = ''; draw(); input.focus(); } })));
      return found;
    }
    sel.addEventListener('change', () => draw());
    add(box, [
      h('div', { class: 'pk-head' }, h('h2', { text: title }), h('button', { type: 'button', class: 'ov-x', 'aria-label': 'Close', onclick: close, text: '\u00D7' })),
      input,
      h('details', { class: 'pk-more' }, h('summary', { text: 'Add what you do, for a better match' }), about, h('small', { text: 'Used only to match, in your browser. Not saved or sent.' })),
      message, results,
      askState ? h('label', { class: 'pk-state', for: 'pk-state' }, h('span', {}, 'Your state ', h('small', { text: '(optional, saved on this device only)' })), sel) : null,
    ]);
    draw();
    if (onRole && !full) whichData().then(() => box.isConnected && draw());   /* the counts arrive with the index */
  });
}

function copyText(text, btn) {
  const done = () => { announce('Copied'); if (!btn) return; const was = btn.textContent; btn.textContent = 'Copied'; setTimeout(() => { btn.textContent = was; }, 1600); };
  const fallback = () => { const t = h('textarea', { style: 'position:fixed;opacity:0' }); t.value = text; document.body.append(t); t.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { /* not allowed */ } t.remove(); ok ? done() : announce('Copying failed. Select the text instead.'); };
  navigator.clipboard ? navigator.clipboard.writeText(text).then(done, fallback) : fallback();
}

/* ---------- sharing ---------- */
function summaryText(slug) {
  const v = verdict(slug);
  return [`${v.headline}.`, `Past year ${pct(v.m.yoy)} (all jobs ${pct(v.all.yoy)}), past 3 months ${pct(v.m.q)}.`,
    `US, seasonally adjusted, 8 weeks to ${fullDate(MK.meta.through)}.`, v.holiday, `Data: Indeed Hiring Lab. ${location.origin}${location.pathname}#f=${slug}`].filter(Boolean).join(' ');
}
function wrapText(ctx, text, x, y, width, lh) {
  let line = '';
  for (const w of text.split(' ')) {
    if (line && ctx.measureText(line + ' ' + w).width > width) { ctx.fillText(line, x, y); line = w; y += lh; } else line = line ? line + ' ' + w : w;
  }
  ctx.fillText(line, x, y);
  return y;
}
async function shareCard(slug, t) {
  try { await document.fonts.ready; } catch { /* system fonts */ }
  const c = h('canvas', { width: 1200, height: 630 }), x = c.getContext('2d'), v = verdict(slug), f = FIELD[slug];
  x.fillStyle = t.bg; x.fillRect(0, 0, 1200, 630);
  x.fillStyle = t.fg; x.font = `700 30px ${t.body}`; x.fillText(t.brand, 64, 76);
  x.fillStyle = t.muted; x.font = `400 24px ${t.body}`; x.textAlign = 'right'; x.fillText(`US, 8 weeks to ${date(MK.meta.through, { month: 'short', day: 'numeric', year: 'numeric' })}`, 1136, 76); x.textAlign = 'left';
  x.fillStyle = t.accent; x.font = `600 30px ${t.body}`; x.fillText(f.name, 64, 160);
  /* fixed bands so nothing can collide: headline down to 358 (four lines), numbers 440 to 474, holiday note from 526, footer 594 */
  x.fillStyle = t.fg; x.font = `${t.headWeight || 600} 40px ${t.head}`;
  wrapText(x, v.headline, 64, 214, 660, 48);
  [[pct(v.m.yoy), 'new ads, past year'], [pct(v.m.q), 'past 3 months'], [pct(v.all.yoy), 'all jobs, past year']].forEach(([a, b], i) => {
    const px = 64 + i * 222;
    x.fillStyle = t.fg; x.font = `600 52px ${t.head}`; x.fillText(a, px, 440);
    x.fillStyle = t.muted; x.font = `400 21px ${t.body}`; x.fillText(b, px, 474);
  });
  const lines = [[roll(MK.series.all.new).slice(-105), t.muted, 3], [roll(MK.series[slug].new).slice(-105), t.accent, 5]];
  const vals = lines.flatMap(([a]) => a.map(q => q / a[0])), lo = Math.min(...vals), hi = Math.max(...vals);
  for (const [a, col, w] of lines) {
    x.strokeStyle = col; x.lineWidth = w; x.lineJoin = 'round'; x.beginPath();
    a.forEach((q, i) => { const px = 760 + i / (a.length - 1) * 376, py = 440 - (q / a[0] - lo) / (hi - lo || 1) * 240; i ? x.lineTo(px, py) : x.moveTo(px, py); });
    x.stroke();
  }
  x.fillStyle = t.muted; x.font = `400 20px ${t.body}`; x.fillText('Last 2 years. Colour: this field. Grey: all jobs.', 760, 480);
  if (v.holiday) wrapText(x, v.holiday, 64, 526, 1072, 26);
  x.fillText('Job ads are not hires. Data: Indeed Hiring Lab (CC BY 4.0), seasonally adjusted.', 64, 594);
  return c;
}
function shareSheet(slug, theme) {
  overlay('ov-share', 'Share this', (box, close) => {
    const holder = h('div', { class: 'sh-card' }, h('p', { text: 'Drawing your card\u2026' }));
    const text = summaryText(slug);
    let canvas;
    const save = h('button', { type: 'button', class: 'btn-main', onclick: () => { if (canvas) h('a', { href: canvas.toDataURL('image/png'), download: `${slug}-job-market.png` }).click(); }, text: 'Download image' });
    const copy = h('button', { type: 'button', class: 'btn-alt', text: 'Copy summary', onclick: () => copyText(text, copy) });
    const native = navigator.share ? h('button', { type: 'button', class: 'btn-alt', text: 'Share\u2026', onclick: () => navigator.share({ text }).catch(() => {}) }) : null;
    add(box, [h('div', { class: 'pk-head' }, h('h2', { text: 'Share this view' }), h('button', { type: 'button', class: 'ov-x', 'aria-label': 'Close', onclick: close, text: '\u00D7' })),
      holder, h('p', { class: 'sh-text', text }), h('div', { class: 'sh-btns' }, save, copy, native)]);
    shareCard(slug, theme).then(c => { canvas = c; c.setAttribute('role', 'img'); c.setAttribute('aria-label', text); holder.replaceChildren(c); });
  });
}

/* ---------- the trend chart ---------- */
function niceStep(span, n) { const raw = span / n, p = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 2.5, 5, 10].map(k => k * p).find(k => k >= raw); }
/* opts: series [{slug,label,color,width,primary}], kind, weeks | from/to (indexes), mode 'change'|'level', height, dots, area, onScrub */
function chart(el, initial) {
  let o = initial, at = null, geo = null;
  const tip = h('div', { class: 'tt', role: 'status', hidden: true });
  const root = s('svg', { class: 'ch', tabindex: '0', role: 'img' });
  el.replaceChildren(root, tip);
  el.style.position = 'relative';
  const range = () => { const n = MK.dates.length - 1; return o.from != null ? [o.from, o.to] : [Math.max(WIN - 1, n - o.weeks), n]; };
  function compute() {
    const [a, b] = range();
    return o.series.map(x => {
      const raw = MK.series[x.slug][o.kind], r = roll(raw), base = r[a];
      const f = o.mode === 'change' ? q => (q / base - 1) * 100 : q => q;
      return { ...x, vals: r.slice(a, b + 1).map(f), raw: raw.slice(a, b + 1).map(f) };
    });
  }
  function draw() {
    const W = Math.max(280, el.clientWidth), H = o.height || 300, [a, b] = range(), n = b - a, data = compute();
    const narrow = W < 560, left = 40, right = o.endLabels === false ? 10 : narrow ? 52 : 92, top = 14, bottom = 26;
    const showDots = o.dots !== false && n <= 110 && !matchMedia('(max-width:640px)').matches;   /* on a phone they read as noise */
    const all = data.flatMap(d => d.vals);
    let lo = Math.min(...all), hi = Math.max(...all);
    /* make room for single weeks, but never let one odd week flatten the trend */
    if (showDots) {
      const raw = data.filter(d => d.primary).flatMap(d => d.raw), room = Math.max((hi - lo) * .45, o.mode === 'change' ? 6 : 4);
      lo = Math.max(Math.min(lo, ...raw), lo - room); hi = Math.min(Math.max(hi, ...raw), hi + room);
    }
    if (o.mode === 'change') { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    const step = niceStep(Math.max(hi - lo, 8), H < 240 ? 3 : 4);
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
    const X = i => left + i / n * (W - left - right), Y = v => top + (hi - v) / (hi - lo) * (H - top - bottom);
    geo = { W, H, left, right, top, bottom, n, a, X, Y, data };
    root.setAttribute('viewBox', `0 0 ${W} ${H}`); root.setAttribute('width', W); root.setAttribute('height', H);
    root.replaceChildren();
    for (let v = lo; v <= hi + 1e-9; v += step) {
      root.append(s('line', { x1: left, x2: W - right, y1: Y(v), y2: Y(v), class: o.mode === 'change' && Math.abs(v) < 1e-9 ? 'ch-zero' : 'ch-grid' }),
        s('text', { x: left - 7, y: Y(v) + 4, 'text-anchor': 'end', class: 'ch-axis' }, o.mode === 'change' ? pct(v) : String(Math.round(v))));
    }
    if (o.mode === 'level' && lo < 100 && hi > 100) root.append(s('line', { x1: left, x2: W - right, y1: Y(100), y2: Y(100), class: 'ch-ref' }), s('text', { x: left + 4, y: Y(100) - 6, class: 'ch-axis' }, 'Feb 2020 = 100'));
    let lastKey = '', lastX = -99;
    for (let i = 0; i <= n; i++) {
      const d = MK.dates[a + i], m = +d.slice(5, 7), y = d.slice(0, 4);
      const key = n <= 30 ? y + m : n <= 110 ? y + Math.floor((m - 1) / (narrow ? 4 : 3)) : y;
      if (key !== lastKey && i > 0) {
        const x = X(i);
        if (x - lastX > (narrow ? 46 : 58) && x < W - right - 12) {
          root.append(s('text', { x, y: H - 6, 'text-anchor': 'middle', class: 'ch-axis' }, n <= 30 ? date(d, { month: 'short' }) : n <= 110 ? date(d, { month: 'short' }) + " '" + y.slice(2) : y));
          lastX = x;
        }
      }
      lastKey = key;
    }
    if (showDots) data.filter(d => d.primary).forEach(d => d.raw.forEach((v, i) => v >= lo && v <= hi && root.append(s('circle', { cx: X(i), cy: Y(v), r: narrow ? 1.6 : 2, class: 'ch-raw', style: `fill:${d.color}` }))));
    const path = v => 'M' + v.map((q, i) => `${X(i).toFixed(1)} ${Y(q).toFixed(1)}`).join('L');
    if (o.area) data.filter(d => d.primary).forEach(d => {
      const id = 'g' + d.slug, base = Y(o.mode === 'change' ? 0 : lo);
      root.append(s('defs', {}, s('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 }, s('stop', { offset: '0', style: `stop-color:${d.color};stop-opacity:.20` }), s('stop', { offset: '1', style: `stop-color:${d.color};stop-opacity:0` }))),
        s('path', { d: `${path(d.vals)}L${X(n)} ${base}L${X(0)} ${base}Z`, fill: `url(#${id})` }));
    });
    const drawOrder = [...data].sort((p, q) => (p.primary ? 1 : 0) - (q.primary ? 1 : 0));
    drawOrder.forEach(d => root.append(s('path', { d: path(d.vals), class: 'ch-line' + (d.primary && o.animate ? ' draw' : ''), pathLength: '1', style: `stroke:${d.color};stroke-width:${d.width || 2}px` })));
    const ends = data.map(d => ({ d, y: Y(d.vals[n]), ly: Y(d.vals[n]) })).sort((p, q) => p.y - q.y);
    for (let i = 1; i < ends.length; i++) ends[i].ly = Math.max(ends[i].ly, ends[i - 1].ly + 15);
    ends.forEach(({ d, y, ly }) => {
      root.append(s('circle', { cx: X(n), cy: y, r: d.primary ? 5 : 4, class: 'ch-end', style: `fill:${d.color}` }));
      if (o.endLabels !== false) {
        const val = o.mode === 'change' ? pct(d.vals[n]) : String(Math.round(d.vals[n]));
        root.append(s('text', { x: X(n) + 9, y: ly + 4, class: d.primary ? 'ch-label strong' : 'ch-label' }, narrow ? val : `${val} ${d.short || ''}`.trim()));
      }
    });
    root.setAttribute('aria-label', `${o.kind === 'new' ? 'New' : 'All'} job ads, ${monthYear(MK.dates[a])} to ${monthYear(MK.dates[b])}. ` + data.map(d => `${d.label}: ${o.mode === 'change' ? pct(d.vals[n]) : Math.round(d.vals[n])}`).join('. ') + '. Use arrow keys to read values.');
    root.append(s('line', { class: 'ch-cross', y1: top, y2: H - bottom, hidden: true, style: 'display:none' }), s('g', { class: 'ch-marks' }), s('rect', { x: left, y: 0, width: W - left - right, height: H, fill: 'transparent' }));
    if (at != null) show(Math.min(at, n));
  }
  function show(i) {
    const { X, Y, data, a, n, W } = geo;
    at = i;
    const cross = root.querySelector('.ch-cross'), marks = root.querySelector('.ch-marks');
    cross.style.display = ''; cross.setAttribute('x1', X(i)); cross.setAttribute('x2', X(i));
    marks.replaceChildren(...data.map(d => s('circle', { cx: X(i), cy: Y(d.vals[i]), r: 4.5, class: 'ch-end', style: `fill:${d.color}` })));
    tip.replaceChildren(h('b', { text: `8 weeks to ${date(MK.dates[a + i], { month: 'short', day: 'numeric', year: 'numeric' })}` }),
      ...data.map(d => h('span', {}, h('i', { style: `background:${d.color}` }), h('em', { text: o.mode === 'change' ? pct(d.vals[i]) : String(Math.round(d.vals[i])) }), ' ' + d.label)));
    tip.hidden = false;
    const left = X(i) + 14 + tip.offsetWidth > W ? X(i) - 14 - tip.offsetWidth : X(i) + 14;
    tip.style.left = Math.max(0, left) + 'px';
    o.onScrub && o.onScrub({ i, n, date: MK.dates[a + i], from: MK.dates[a], values: data.map(d => d.vals[i]) });
  }
  function hide() {
    at = null; tip.hidden = true;
    const c = root.querySelector('.ch-cross'); if (c) c.style.display = 'none';
    const m = root.querySelector('.ch-marks'); if (m) m.replaceChildren();
    o.onScrub && o.onScrub(null);
  }
  const point = e => { const r = root.getBoundingClientRect(), { left, right, W, n } = geo; return Math.max(0, Math.min(n, Math.round(((e.clientX - r.left) * (W / r.width) - left) / (W - left - right) * n))); };
  root.addEventListener('pointermove', e => show(point(e)));
  root.addEventListener('pointerdown', e => show(point(e)));
  root.addEventListener('pointerleave', hide);
  root.addEventListener('blur', hide);
  root.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); show(Math.max(0, Math.min(geo.n, (at == null ? geo.n : at) + (e.key === 'ArrowLeft' ? -1 : 1)))); }
    if (e.key === 'Escape' && !tip.hidden) { e.stopPropagation(); hide(); }   /* the first Escape closes the readout, not the panel */
  });
  let w = 0;
  new ResizeObserver(() => requestAnimationFrame(() => { if (Math.abs(el.clientWidth - w) > 1) { w = el.clientWidth; w && draw(); } })).observe(el);
  w = el.clientWidth; if (w) draw();
  return {
    update(patch) { o = { ...o, ...patch }; at = null; tip.hidden = true; if (el.clientWidth) draw(); o.onScrub && o.onScrub(null); },
    /* the same numbers as a table, one row per month */
    table() {
      const [a, b] = range(), data = compute(), rows = [];
      for (let i = b - a; i >= 0; i--) { const d = MK.dates[a + i], nx = MK.dates[a + i + 1]; if (i === b - a || !nx || nx.slice(0, 7) !== d.slice(0, 7)) rows.push([d, data.map(x => x.vals[i])]); }
      return h('table', { class: 'ch-table' }, h('thead', {}, h('tr', {}, h('th', { text: 'Month' }), data.map(x => h('th', { text: x.label })))),
        h('tbody', {}, rows.map(([d, v]) => h('tr', {}, h('td', { text: monthYear(d) }), v.map(q => h('td', { text: o.mode === 'change' ? pct(q) : String(Math.round(q)) }))))));
    },
    bounds: () => range().map(i => MK.dates[i]),
  };
}
/* weekly index for a YYYY-MM date input */
const indexOfMonth = (ym, end) => { let best = WIN - 1; MK.dates.forEach((d, i) => { if (end ? d.slice(0, 7) <= ym : d.slice(0, 7) < ym) best = Math.max(best, i); }); return best; };

function spark(values, color, w = 96, hgt = 28) {
  const lo = Math.min(...values), hi = Math.max(...values), X = i => 2 + i / (values.length - 1) * (w - 6), Y = v => 3 + (hi - v) / (hi - lo || 1) * (hgt - 6);
  return s('svg', { width: w, height: hgt, viewBox: `0 0 ${w} ${hgt}`, 'aria-hidden': 'true' },
    s('path', { d: 'M' + values.map((v, i) => `${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('L'), fill: 'none', style: `stroke:${color};stroke-width:1.75px;stroke-linejoin:round;stroke-linecap:round` }),
    s('circle', { cx: X(values.length - 1), cy: Y(values[values.length - 1]), r: 2.5, style: `fill:${color}` }));
}

/* ---------- bars and columns, used by the supporting sections ---------- */
function bars(list, { max } = {}) {
  const top = max || Math.max(...list.map(r => r.value));
  return h('ul', { class: 'd-bars' }, list.map(r => h('li', { class: r.on ? 'on' : '' }, h('span', { text: r.label }),
    h('div', { class: 'd-track' }, h('i', { style: `width:${Math.min(100, Math.max(1.5, r.value / top * 100))}%` }), r.mark == null ? null : h('u', { style: `left:min(${r.mark / top * 100}%, calc(100% - 3px))` })),
    h('em', {}, r.display, r.note ? h('span', { class: 'sr', text: r.note }) : null))));
}
function columns(values, { labels, highlight, fmt, tip }) {
  const W = 560, H = 206, top = 22, bottom = 38, w = W / values.length, hi = Math.max(0, ...values), lo = Math.min(0, ...values), Y = v => top + (hi - v) / (hi - lo || 1) * (H - top - bottom);
  return s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'd-cols', role: 'img', 'aria-label': values.map((v, i) => `${tip[i]} ${fmt(v)}`).join(', ') },
    s('line', { x1: 0, x2: W, y1: Y(0), y2: Y(0), class: 'ch-zero' }),
    values.map((v, i) => {
      const x = i * w + w / 2 - 12, y = Math.min(Y(v), Y(0)), ht = Math.max(1.5, Math.abs(Y(v) - Y(0))), r = Math.min(4, ht);
      const d = v >= 0 ? `M${x} ${Y(0)}v${-(ht - r)}q0 ${-r} ${r} ${-r}h${24 - 2 * r}q${r} 0 ${r} ${r}v${ht - r}z` : `M${x} ${Y(0)}v${ht - r}q0 ${r} ${r} ${r}h${24 - 2 * r}q${r} 0 ${r} ${-r}v${-(ht - r)}z`;
      return s('g', {}, s('title', {}, `${tip[i]}: ${fmt(v)}`), s('path', { d, class: i === highlight ? 'on' : '' }),
        s('text', { x: x + 12, y: v >= 0 ? y - 5 : y + ht + 13, 'text-anchor': 'middle', class: i === highlight ? 'ch-label strong' : 'ch-axis' }, i === highlight || v === hi || v === lo ? fmt(v) : ''),
        s('text', { x: x + 12, y: H - 4, 'text-anchor': 'middle', class: 'ch-axis' }, labels[i]));
    }));
}
const src = (text, url) => h('p', { class: 'd-src' }, url ? h('a', { href: url, target: '_blank', rel: 'noopener', text }) : text);

return { announce, MK, h, s, $, num, pct, date, monthYear, fullDate, today, has, ordinal, plural, MONTHS, FIELD, SLUGS, stateName, metrics, order, rank, dir, verdict, season, seasonYears, againstAverage, loadRoles, rolesState, openings, search, placesFirst, placeText, full: () => full, whichData, wholeList, ROLES, postedPay, payRange, statedPay, nearLevel, searchLinks, TITLES, titled, loadPay, payState, loadStatePay, statePayState, payFor, money, headcount, spread, ago, age, actions, STAGES, store, visit, rankThen, since, overlay, picker, searchFields, copyText, shareSheet, shareCard, summaryText, chart, indexOfMonth, spark, roll, change, meanAt, bars, columns, src, WIN };
};
