/* What a search means and what its results add up to. No page code in here, so the tests run it in Node.
   scripts/words.py splits titles the same way as words() below; tests/search.cases.json checks that they agree. */
window.createSearch = options => {
'use strict';
const { meta, roles, today } = options;
const SHORT = { mgr: 'manager', swe: 'software engineer', bizops: 'business operations', revops: 'revenue operations', mktg: 'marketing',
  engr: 'engineer', dir: 'director', asst: 'assistant', coord: 'coordinator',
  vp: 'vice president', svp: 'senior vice president', evp: 'executive vice president', avp: 'assistant vice president' };
const PLURAL = Object.fromEntries(['engineer', 'manager', 'analyst', 'developer', 'specialist', 'architect', 'consultant', 'coordinator',
  'designer', 'director', 'scientist', 'planner', 'recruiter', 'accountant', 'representative', 'solution', 'service'].map(w => [w + 's', w]));
const SKIP = new Set('a an and at for in of on or the to with i ii iii iv v vi senior junior remote hybrid onsite full time part us usa new &'.split(' '));
/* a long form is also found by its short one */
const ALSO = [[' mergers & acquisitions ', 'm&a'], [' research & development ', 'r&d'], [' lead gen ', 'generation'], [' tpm ', 'technical']];
const SENIORITY = new Set('senior junior lead principal staff director head vp chief manager associate entry intern internship level mid i ii iii'.split(' '));

const cache = new Map();
function words(title) {
  let out = cache.get(title);
  if (out) return out;
  out = [];
  const text = roles.norm(title);
  for (const word of text.trim().split(' ')) {
    for (let piece of (Object.hasOwn(SHORT, word) ? SHORT[word] : word).split(' ')) {
      piece = Object.hasOwn(PLURAL, piece) ? PLURAL[piece] : piece;
      if (piece.length > 1 && !/^\d+$/.test(piece) && !SKIP.has(piece) && !out.includes(piece)) out.push(piece);
    }
  }
  for (const [long, short] of ALSO) if (text.includes(long) && !out.includes(short)) out.push(short);
  cache.set(title, out);
  return out;
}

const fileName = w => w.replace(/&/g, '_n_');
const hasFile = w => Object.hasOwn(meta.words, w);
const bucketed = w => meta.buckets.includes(fileName(w.slice(0, 2)));

/* Words that look like a rank and are part of the job's name: a staff attorney is not a senior attorney. */
const JOB_WORDS = /\b(?:chief of staff|staff (?:accountant|attorney|auditor|assistant|counsel|nurse|writer|augmentation)|lead gen(?:eration)?|senior (?:living|care|center|services|housing)|head teller|principal (?:software )?(?:engineer|architect|scientist|investigator))\b/g;
const inJobWords = title => new Set((roles.norm(title).match(JOB_WORDS) || []).flatMap(part => part.split(' ')));
/* Seniority written in front of a title says how senior, not which job: "Senior Manager, Treasury" is Treasury. */
const LEAD_IN = /^(?:(?:senior(?!\s+(?:living|care|center|services|housing)\b)|sr\.?|junior|jr\.?|lead(?!\s+gen)|principal(?!\s+(?:software\s+)?(?:engineer|architect|scientist|investigator)\b)|staff(?!\s+(?:accountant|attorney|auditor|assistant|counsel|nurse|writer|augmentation)\b)|associate|entry[- ]level|mid[- ]level|intermediate|deputy|executive(?=\s+(?:director|vice)\b)|(?:senior\s+)?vice president(?:\s+of)?|[sea]?vp(?:\s+of)?|director(?:\s+of)?|head(?!\s+teller\b)(?:\s+of)?)(?=[\s,:\-\u2013])[\s,:\-\u2013]*)+/i;
/* the title without the rank typed in front of it; the title as typed when that would leave no job */
function coreTitle(typed) {
  let rest = typed.replace(LEAD_IN, '').trim();
  /* in "Senior Manager, X" the manager is the rank too, when what is left still says the job */
  if (levelTyped(typed) === 'manager') {
    const after = rest.replace(/^manager\b(?:\s+of\b|\s*[,:\-\u2013])\s*/i, ''), loose = rest.replace(/^manager\s+/i, '');
    if (after !== rest && words(after).length) rest = after;
    else if (loose !== rest && roles.clear(loose)) rest = loose;
  }
  return words(rest).length ? rest : typed;
}

/* What the typed title asks for.
   role: a known job role, matched by the reviewed title rules, plus any other words typed ("healthcare product manager").
   words: every word typed must be in the title. level: the seniority typed, which sets the Level filter; core is the
   title without it. */
const REP = ['sales', 'business', 'development', 'representative', 'rep'];
/* "C++ developer" and "C++ engineer" are one job, so beside a language of this kind neither word is asked for */
const LANGUAGES = ['cplusplus', 'csharp', 'fsharp', 'dotnet'];
const ofLanguage = list => (list.some(w => LANGUAGES.includes(w)) ? list.filter(w => !['developer', 'engineer', 'software'].includes(w)) : list);
/* long forms shortened in what is typed, so that either form finds both */
const SHORTEN = [[/\bmergers (?:and|&) acquisitions\b/i, 'M&A'], [/\bresearch (?:and|&) development\b/i, 'R&D']];
function parse(query) {
  const typed = SHORTEN.reduce((t, [from, to]) => t.replace(from, to), String(query || '').trim());
  const level = levelTyped(typed), core = level && level !== 'intern' ? coreTitle(typed) : typed;
  const all = words(core), job = core !== typed ? core : / (?:[sea]?vp|vice president) /.test(roles.norm(typed)) ? coreTitle(typed) : typed;
  const role = typed ? roles.clear(typed) || (job !== typed ? roles.clear(job) : null) : null;
  /* a role's job titles never hold its notJob words, so a search that types one is a search by words */
  if (role && meta.roles[role.id] && !(role.notJob || []).some(w => roles.norm(typed).includes(` ${w} `))) {
    const own = new Set([role.name, ...role.titles].flatMap(words));
    const phrases = role.titles.map(t => roles.norm(t)).filter(t => roles.norm(typed).includes(t));
    const used = new Set(phrases.flatMap(t => words(t)));
    /* a role's own name ("Procurement & Buying") asks for the role, not for those words in every title */
    const named = roles.norm(core) === roles.norm(role.name);
    /* "SDR", "BDR" and either written in full are one job, so the longer words add nothing to it */
    const rep = spelled(typed).includes(' sdr ') ? new Set(REP) : new Set();
    const extra = named ? [] : all.filter(w => !(used.size ? used : own).has(w) && !SENIORITY.has(w) && !rep.has(w));
    return { kind: 'role', query: typed, core, role, name: role.name, extra, words: all, level, choices: [] };
  }
  /* "PM" could be three jobs: ask, rather than list every title with those letters */
  const short = roles.norm(core).trim();
  const choices = typed ? roles.find(core).filter(x => x.exact || (x.role.short || []).includes(short)).map(x => x.role).filter(r => meta.roles[r.id]).slice(0, 3) : [];
  return { kind: 'words', query: typed, core, name: typed, words: ofLanguage(all), extra: [], level, choices, ambiguous: choices.length > 1 && short.length <= 3 };
}
/* Several titles searched at once: an ad counts when any one of them takes it. A rank typed in every title is the level;
   typed in some, it stays part of those titles. */
function together(list) {
  if (list.length < 2) return list[0];
  const level = list.every(p => p.level === list[0].level) ? list[0].level : null, said = list.map(p => p.core);
  return { kind: 'many', multi: list, query: list.map(p => p.query).join(' or '), core: said.join(' or '), name: list.map(p => p.name).join(' or '), role: null, extra: [], words: [], level, choices: [] };
}
/* every job at one or more employers, whatever the title */
const atFirms = name => ({ kind: 'firm', query: '', core: '', name, role: null, extra: [], words: [], level: null, choices: [] });
/* the level the list is filtered to: one picked from the list, else the one typed, else all */
const levelOf = (picked, parsed) => picked || (parsed && parsed.level) || 'any';
/* the level filter that fits what was typed, or null. "Manager" alone is usually the job itself, not a level. */
function levelTyped(typed) {
  const t = roles.norm(typed).replace(JOB_WORDS, ' ');
  if (/ (intern|internship) /.test(t)) return 'intern';
  /* a vice president is a director's boss at one firm and a mid-career banker at another, so typing it picks no level */
  if (/ (?:[sea]?vp|vice president) /.test(t)) return null;
  if (/ (director|head) /.test(t)) return 'director';
  const lead = / (staff|stf|principal|lead) /.test(t);
  if (lead || / senior /.test(t)) {
    return / manager /.test(t) && !/ (account|program|project|product|community|office|case) manager /.test(t) ? 'manager' : lead ? 'lead' : 'senior';
  }
  if (/ (junior|entry|associate) /.test(t)) return 'early';
  if (/ (mid|midlevel|intermediate) /.test(t)) return 'mid';
  /* a numeral after the job: I is early, II is mid, III and up senior */
  if (/ (iii|iv) | v $/.test(t)) return 'senior';
  return / ii /.test(t) ? 'mid' : / i $/.test(t) ? 'early' : null;
}

/* ---------- towns ---------- */
/* cities.json: [name, state, latitude, longitude, ads], most ads first. An ad names its towns by their place in this list.
   In a search a town is written "nj:Jersey City", with the miles around it when they are not 25: "nj:Jersey City:10", 0 for the town alone. */
let towns = [], townAt = new Map();
const MILES = [0, 10, 25, 50, 100];
const townKey = (name, state) => `${state}:${name.toLowerCase().replace(/['’]/g, '').replace(/[^a-z]+/g, ' ').trim().replace(/(.) (?:township|twp|borough)$/, '$1').replace(/\bsaint\b/g, 'st').replace(/\bfort\b/g, 'ft').replace(/\bmount\b/g, 'mt')}`;
function setTowns(list) { towns = list; townAt = new Map(list.map((t, i) => [townKey(t[0], t[1]), i]).reverse()); near.clear(); }
const readTown = w => { const [state, name, miles] = w.split(':'); return { state, name, miles: MILES.includes(Number(miles)) && miles !== undefined ? Number(miles) : 25 }; };
const town = id => ({ id, name: towns[id][0], state: towns[id][1], ads: towns[id][4] });
const milesApart = (a, b) => Math.hypot((a[2] - b[2]) * 69, (a[3] - b[3]) * 69.17 * Math.cos((a[2] + b[2]) * Math.PI / 360));
/* the towns a search takes in, as a set of places in the list; null when it names none */
const near = new Map();
function townsNear(where) {
  if (!where.includes(':')) return null;
  if (near.has(where)) return near.get(where);
  const found = new Set();
  for (const w of where.split(',').filter(x => x.includes(':'))) {
    const { state, name, miles } = readTown(w), id = townAt.get(townKey(name, state));
    if (id === undefined) continue;
    found.add(id);
    const from = towns[id];
    if (miles && from[2] !== null) towns.forEach((t, i) => { if (t[4] && t[2] !== null && milesApart(from, t) <= miles) found.add(i); });
  }
  near.set(where, found);
  return found;
}
/* the states whose files a search needs: those named, and those its towns are in */
const statesFor = where => [...new Set(where.split(',').filter(w => w !== 'remote').map(w => w.slice(0, 2)).concat([...(townsNear(where) || [])].map(id => towns[id][1])))];
/* towns to offer for what has been typed: names that start with it first, then those with a word that does; the most ads first */
function findTowns(text, most = 10) {
  const [said, after] = text.toLowerCase().split(','), typed = townKey(said, '').slice(1), state = (after || '').trim();
  if (typed.length < 2) return [];
  const first = [], later = [];
  for (let id = 0; id < towns.length && first.length < most; id++) {
    if (state && !towns[id][1].startsWith(state.slice(0, 2))) continue;
    const name = townKey(towns[id][0], '').slice(1);
    if (name.startsWith(typed)) first.push(id); else if (later.length < most && name.includes(` ${typed}`)) later.push(id);
  }
  return [...first, ...later].slice(0, most).map(town);
}

/* which files hold the ads for a search. where: "all", or "remote", state codes and towns, one or several: "ny,nj:Newark,remote". */
function plan(parsed, where) {
  if (parsed.ambiguous) return { files: [], need: [], dropped: [], partial: false };
  if (parsed.kind === 'role') return { files: [`r/${parsed.role.id}.json`], need: parsed.extra, dropped: [], partial: false };
  const known = parsed.words.filter(w => hasFile(w) || bucketed(w)), dropped = parsed.words.filter(w => !known.includes(w));
  /* a word with neither is in no ad at all, so nothing matches: it is never quietly left out of the search */
  if (dropped.length || !known.length) return { files: [], need: parsed.words, dropped, partial: false };
  /* the rarest word has the smallest file; a word without its own file is rarer than any with one */
  const size = w => (hasFile(w) ? meta.words[w] : 0);
  const key = known.reduce((best, w) => (size(w) < size(best) ? w : best));
  const need = known;
  if (!hasFile(key)) return { files: [`w/_/${fileName(key.slice(0, 2))}.json`], need, dropped, partial: false };
  if (!meta.split.includes(key)) return { files: [`w/${fileName(key)}.json`], need, dropped, partial: false };
  /* the key is the rarest word, so any other word here is very common too: the pair has a file of its own */
  const other = known.find(w => w !== key);
  if (other) {
    const [a, b] = [key, other].map(fileName).sort();
    return { files: [`w/${a}/and_${b}.json`], need, dropped, partial: false };
  }
  const dir = `w/${fileName(key)}`, summary = `${dir}/summary.json`;
  if (where === 'remote') return { files: [`${dir}/remote.json`], need, dropped, partial: false, summary };
  if (where !== 'all') return { files: [...statesFor(where).map(w => `${dir}/${w}.json`), `${dir}/remote.json`], need, dropped, partial: false, summary };
  return { files: [summary], need, dropped, partial: true };
}

/* a short code for a posting's link, the same as scripts/build_jobs.py writes */
const stamp = url => { let h = 2166136261; for (let i = 0; i < url.length; i++) h = Math.imul(h ^ url.charCodeAt(i), 16777619); return (h >>> 0).toString(16); };
/* Which posting is which, for what is saved, applied to and hidden. Its link says. Before a skill search has read the
   link, it has what the posting looks like (print) and, where another looks the same, its code. A short code alone can
   belong to two unrelated postings, so it is only ever read together with the print. */
const codeKey = (code, a) => `c:${code}:${a.print}`;
const hideKeys = a => [...new Set([a.url, a.url && codeKey(stamp(a.url), a), a.code && codeKey(a.code, a), `p:${a.print}`].filter(Boolean))];
const isHiddenAd = (keys, a) => (a.url ? keys.has(a.url) || keys.has(codeKey(stamp(a.url), a)) : keys.has(a.code ? codeKey(a.code, a) : `p:${a.print}`));
/* The records of hidden jobs after one card is hidden (added: its record) or shown again (no added); ids are the card's
   marks and hidden the marks that are left. Two postings that only look alike share one mark, so a record goes only
   when the card takes in all of its marks, or none of them is left: otherwise its job could not be shown again. */
const hiddenAfter = (records, ids, hidden, added) => {
  const still = new Set(hidden);
  return [...(added ? [added] : []), ...records.filter(r => !r.ids.every(id => ids.includes(id)) && r.ids.some(id => still.has(id)))];
};
const sameAd = (entry, a) => {
  if (a.url && entry.url) return a.url === entry.url;
  if (a.code) return !!entry.url && stamp(entry.url) === a.code && (entry.print ? entry.print === a.print : entry.title === a.title && entry.company === a.company);
  return !!entry.print && entry.print === a.print;
};
const dayNumber = iso => Math.floor(Date.parse(iso + 'T00:00:00Z') / 864e5);
const behind = () => Math.max(0, dayNumber(today) - dayNumber(meta.built));   // days since the files were built

const NONE = [];
/* An ad whose date the employer moved carries its earlier one too, as before: how old the ad is by it. posted is the age by
   the date it shows now. age, which everything is counted and sorted by, goes by the earlier date, so a fresh date on an
   old ad is never "new"; it stops at the longest window, since the ad is still up. */
/* -1 as the earlier date: the ad gives no posting date (scripts/undated.py). shown is then how long ago it was first seen, or -1 when it
   was there from the first day, which says nothing of its age: it goes after every ad with a known one and is never "new". */
function ages(shown, earlier, late) {
  if (earlier === -1) return shown < 0 ? { posted: -1, before: 0, age: meta.days, undated: true } : { posted: shown + late, before: 0, age: shown + late, undated: true };
  const posted = shown + late, before = earlier ? earlier + late : 0;
  return { posted, before, age: before ? Math.max(posted, Math.min(before, meta.days)) : posted };
}
/* the day an ad was posted, for its print: the same in every day's files, so for one with no known day it is a word */
const printed = shown => (shown < 0 ? 'undated' : dayNumber(meta.built) - shown);
/* rows from the files of a plan, as ads; an ad in two files is read once */
/* 2 in the remote column: a remote job open to these states only, too many of them to be counted in each */
function reach(codes, remote) {
  const list = codes ? codes.split(',') : [];
  return remote === 2 ? { states: [], only: list, remote: true } : { states: list, remote: !!remote };
}
function ads(files, need) {
  const seen = new Set(), out = [], late = behind();
  for (const file of files) {
    for (const r of file.r) {
      if (seen.has(r[6])) continue;
      seen.add(r[6]);
      if (need.length) {
        const have = words(r[0]);
        if (!need.every(w => have.includes(w))) continue;
      }
      out.push({ print: `${file.c[r[1]]}|${r[0]}|${r[3]}|${printed(r[5])}`, title: r[0], company: file.c[r[1]], place: r[2], ...reach(r[3], r[4]), ...ages(r[5], r[14], late),
        url: r[6], level: r[7], low: r[8], high: r[9], source: r[10], hourly: r[11] === 'h', skills: r[12] || NONE, team: r[13] || 0, years: r[15] || 0, towns: r[16] || NONE, trade: file.i ? file.i[r[1]] : 0 });
    }
  }
  return out.sort((a, b) => a.age - b.age);
}

const LEVEL_GROUPS = [
  { id: 'any', label: 'All levels', levels: null },
  { id: 'early', label: 'Early career', levels: [1] },
  { id: 'mid', label: 'Mid level', levels: [2] },
  { id: 'senior', label: 'Senior', levels: [3] },
  { id: 'lead', label: 'Lead / staff', levels: [5] },
  { id: 'manager', label: 'Manager', levels: [4] },
  { id: 'director', label: 'Director and up', levels: [6] },
  { id: 'intern', label: 'Internships', levels: [0] },
  { id: 'unsaid', label: 'Level not stated', levels: [7] },       // neither the title nor the years asked for say (scripts/listings.py)
];
const top = a => a.high || a.low;

/* The industries an employer can be in, in the order of scripts/industries.py, which works them out. An ad carries its employer's
   as one number, a bit for each; 0 when none is known. */
const INDUSTRIES = [['ai', 'AI'], ['tech', 'Tech'], ['tel', 'Telecom'], ['fin', 'Finance'], ['ins', 'Insurance'], ['health', 'Healthcare'], ['bio', 'Pharma and medical devices'],
  ['def', 'Aerospace and defense'], ['gov', 'Government'], ['edu', 'Education'], ['npo', 'Nonprofit'], ['energy', 'Energy and utilities'], ['mfg', 'Manufacturing'], ['auto', 'Automotive'],
  ['build', 'Construction and engineering'], ['real', 'Real estate'], ['retail', 'Retail and consumer goods'], ['travel', 'Hotels, food and travel'], ['media', 'Media and marketing'],
  ['prof', 'Consulting, legal, accounting'], ['trans', 'Transport and logistics'], ['serv', 'Business and home services'], ['staff', 'Staffing'], ['unsaid', 'Industry not known']]
  .map(([id, label], n) => ({ id, label, bit: id === 'unsaid' ? 0 : 1 << n }));
const STAFFING = INDUSTRIES.find(x => x.id === 'staff').bit;
/* a staffing firm's ads are for its clients, whose industry the ad seldom says */
const tradeOf = a => (isAgency(a.company) ? STAFFING : a.trade || 0);
const industryList = ids => INDUSTRIES.filter(x => String(ids || '').split(',').includes(x.id));
const industriesOf = a => { const trade = tradeOf(a); return INDUSTRIES.filter(x => (x.bit ? trade & x.bit : !trade)); };
function industryTest(ids) {
  const picked = industryList(ids), bits = picked.reduce((all, x) => all | x.bit, 0), unsaid = picked.some(x => !x.bit);
  return !picked.length ? () => true : a => { const trade = tradeOf(a); return trade ? (trade & bits) !== 0 : unsaid; };
}
/* how many of these jobs are in each industry, most first; the unknown ones last. A job can count in two. */
function industryTally(cards) {
  const count = new Map();
  for (const c of cards) for (const x of industriesOf(c)) count.set(x, (count.get(x) || 0) + 1);
  return [...count].map(([x, jobs]) => ({ ...x, jobs })).sort((a, b) => !a.bit - !b.bit || b.jobs - a.jobs || a.label.localeCompare(b.label));
}

/* one level or several, "senior,manager", as the numbers the ads carry; null for all */
const levelsIn = id => { const picked = LEVEL_GROUPS.filter(g => g.levels && String(id).split(',').includes(g.id)); return picked.length ? picked.flatMap(g => g.levels) : null; };

/* spellings of one title, so "FP&A" also counts "Financial Planning & Analysis" */
const SAME = [[/ financial planning (?:& )?(?:analysis|analytics) /g, ' fp&a '],
  [/ (?:hrbp|human resources? business partner|people business partner|people partner) /g, ' hr business partner '],
  [/ human resources? /g, ' hr '], [/ talent acquisition /g, ' recruiter '], [/ software developer /g, ' software engineer '],
  [/ tech writer /g, ' technical writer '], [/ user experience /g, ' ux '], [/ quality assurance /g, ' qa '], [/ sre /g, ' site reliability engineer '],
  [/ mergers & acquisitions /g, ' m&a '], [/ research & development /g, ' r&d '], [/ sales & operations planning /g, ' s&op '],
  [/ governance risk (?:& )?compliance /g, ' grc '], [/ learning & development /g, ' l&d '], [/ lead ?gen /g, ' lead generation '],
  [/ pmm /g, ' product marketing manager '], [/ tpm /g, ' technical program manager '], [/ csm /g, ' customer success manager '],
  [/ client success /g, ' customer success '],
  /* a sales or business development rep goes by SDR or BDR */
  [/ (?:sdr|bdr)(?: (?:sdr|bdr))? /g, ' sdr '], [/ (?:sales|business) development (?:representative|rep) /g, '$& sdr ']];
const spellings = new Map();
function spelled(title) {
  let out = spellings.get(title);
  if (out === undefined) spellings.set(title, out = SAME.reduce((t, [from, to]) => t.replace(from, to), roles.norm(title)));
  return out;
}

/* How close a job title is to the one typed: 0 has its words and the rank typed with them ("senior"), 1 has the
   words without that rank, 2 is another title the role takes in (a data scientist under "product analyst"). */
const RANKS = [['senior', / senior /], ['junior', / junior /], ['associate', / associate /], ['entry', / entry /], ['lead', / lead /], ['principal', / principal /], ['staff', / staff /],
  ['director', / director /], ['vp', / (?:[sea]?vp|vice president) /], ['svp', / (?:svp|senior vice president) /], ['avp', / (?:avp|assistant vice president) /], ['head', / head /], ['manager', / manager /]];
const NOT_CORE = new Set('lead principal staff director vp vice president head chief associate entry level mid intern internship'.split(' '));
/* a role's own name that is not one of its titles ("Writing & Content") asks for the whole role */
const wholeRole = parsed => !!parsed.role && roles.norm(parsed.query) === roles.norm(parsed.role.name)
  && !parsed.role.titles.some(t => roles.norm(t) === roles.norm(parsed.role.name));
const HELPER = / (?:executive|administrative|admin|personal) (?:assistant|secretary) /;
function closeness(parsed) {
  if (parsed.kind === 'firm') return () => 0;
  if (parsed.multi) { const each = parsed.multi.map(closeness); return title => Math.min(...each.map(close => close(title))); }
  if (wholeRole(parsed)) return () => 0;
  const typed = spelled(parsed.query), job = inJobWords(typed);    // in "staff attorney" the rank word is the job
  const role = parsed.role ? [...words(parsed.role.name), ...parsed.extra] : [];
  const ranks = RANKS.filter(([w, re]) => re.test(typed) && !job.has(w) && !(w === 'manager' && (!parsed.role || role.includes(w))));
  /* the words of the job itself, as typed; a short form such as "PM" stands for the role's name */
  const short = parsed.role && (parsed.role.short || []).includes(spelled(parsed.core || parsed.query).trim());
  const long = typed.includes(' sdr ') ? REP : [];
  const own = short ? role : (parsed.role ? x => x : ofLanguage)(words(typed)).filter(w => !long.includes(w) && (job.has(w) || (!NOT_CORE.has(w) && !ranks.some(([rank]) => rank === w))));
  /* an assistant to a vice president is not one */
  const rules = ranks.some(([w]) => ['director', 'vp', 'head', 'manager'].includes(w)) && !/ (assistant|secretary) /.test(typed);
  const together = / lead generation /.test(typed);        // one job, not "market lead, demand generation"
  return title => {
    const text = spelled(title), have = words(text);
    if (!own.every(w => have.includes(w)) || (together && !/ lead generation /.test(text)) || (rules && HELPER.test(text))) return 2;
    return ranks.every(([, re]) => re.test(text)) ? 0 : 1;
  };
}
/* The jobs a search counts: titles that say what was typed, rank and all. The rest it found is broader and is
   listed only when asked for. picked: a level was chosen from the list, which then stands in for the rank typed. */
function counts(parsed, picked) {
  const close = closeness(parsed), most = picked ? 1 : 0;
  return title => close(title) <= most;
}

/* Staffing and recruiting firms post for other companies. Known by a word in the name, or by name. The list was made
   from the employers in the ads, so it misses some: add to it as they turn up. */
const AGENCY_WORDS = /\b(staffing|recruiting|recruitment|recruiters?|talent (solutions|search|partners)|executive search|search (group|partners|associates)|personnel services|placement (services?|group|consultants?|partners|agency)|white glove placement|(hiring|hire) solutions|partners personnel|(accurate|frontline|career) personnel)\b|\bsearch( llc| inc)?\.?$/i;
const AGENCIES = new Set(['24 seven', 'actalent', 'addison group', 'adecco', 'aditi consulting', 'aerotek', 'akkodis', 'allegis global solutions', 'allegis group',
  'amerit consulting', 'anderson frank', 'apex systems', 'appleone', 'aquent', 'arise carestaff', 'artech', 'ascendo resources', 'aston carter',
  'atlas search', 'atrium', 'austin fraser', 'bartech', 'best employment solutions', 'beacon hill', 'beacon hill staffing group', 'beacon resources', 'better talent', 'bloom talent',
  'blueprint hires', 'boyden', 'brooksource', 'cella', 'cinter career', 'cloud talent', 'collabera', 'compunnel', 'cowen partners', 'cpg talent management',
  'creative circle', 'cybercoders', 'daversa partners', 'dawar consulting', 'design hire', 'designworks talent', 'dexian', 'dhr global', 'direct counsel',
  'diversified search group', 'dsj global', 'egon zehnder', 'eight eleven group', 'eliassen group', 'employbridge', 'epm scientific', 'ewake talent', 'essential employment services', 'experis',
  'experthiring', 'express employment professionals', 'fm talent', 'focus employment solutions', 'forrest solutions', 'g a rogers & associates', 'ga rogers', 'genesis10', 'glocap', 'glocomms',
  'green key', 'green key resources', 'harnham', 'harrison consulting solutions', 'hays', 'heidrick & struggles', 'hirequest', 'hirewell', 'hoa talent',
  'horizontal talent', 'huxley', 'iconma', 'ignite human capital', 'innova solutions', 'insight global', 'isaacson miller', 'iworkforce solutions',
  'jefferson frank', 'jefferson wells', 'jm search', 'job mobz', 'jobot', 'jobspring partners', 'judge group', 'kelly', 'kelly services', 'kforce',
  'kimmel & associates', 'kingsley gate', 'korn ferry', 'korn ferry international', 'la fosse', 'lancesoft', 'larson maddox', 'lasalle network', 'ledgent', 'lhh',
  'lucas group', 'lvi associates', 'manpower', 'manpowergroup', 'mason frank', 'mastech digital', 'medix', 'michael page', 'mindlance', 'mitchell martin', 'modis',
  'mondo', 'morgan mckinley', 'net2source', 'nicoll curtin', 'nigel frank', 'odgers berndtson', 'officeteam', 'oliver james', 'onward search',
  'oxford global resources', 'pagegroup', 'parker & lynch', 'parker + lynch', 'peopleready', 'phaidon international', 'procom', 'prolink', 'pyramid consulting',
  'randstad', 'randstad north america', 'randstad usa', 'riviera partners', 'robert half', 'robert walters', 'rose international', 'roth staffing',
  'russell reynolds', 'russell reynolds associates', 'russell tobin', 'selby jennings', 'signature consultants', 'slone partners', 'sni companies', 'solomon page',
  'sparks group', 'spencer stuart', 'stanley reid', 'stanton chase', 'sthree', 'sustainable talent', 'system one', 'talentburst', 'talentpluto', 'tandym group',
  'teksystems', 'tenth revolution group', 'the judge group', 'the panther group', 'true search', 'trueblue', 'us tech solutions', 'vaco', 'vaco by highspring',
  'volarify', 'washington frank', 'waypoint human capital', 'weekday ai', 'winston resources', 'wittkieffer', 'workbridge associates', 'yoh', 'zachary piper',
  'zachary piper solutions', 'zipstaff', 'zrg partners',
  /* found on 30 December 2026 by their own ads, most of which are for "our client" */
  '512financial', 'ac lion', 'accel talent group', 'amicus talent group', 'atomic hr', 'avomind', 'axiom path', 'axiom talent platform', 'be group',
  'beacon talent', 'benaiah consulting group', 'bizfirst', 'blackridgetalentgroup com', 'blend360', 'brains workgroup', 'bright path professionals',
  'calliere', 'career pathways consulting', 'career strategies', 'cni consulting', 'confisa international group', 'decision associates',
  'djs resources', 'elitebrain', 'emergent software', 'engenious', 'eql tech', 'flourishesconsulting', 'focuskpi', 'ford agency', 'g a rogers',
  'galaxy technology hires', 'hdj & associates', 'hhm talent', 'high bridge consulting', 'hire right', 'hireventure', 'hospitality confidential',
  'huzzle', 'impact performance team', 'implement4', 'iworkforce solutions lp', 'j l nick & associates', 'kandor group', 'kenney and associates',
  'latamcent', 'lavendo', 'limitless agency', 'mbr partners', 'meadows urquhart', 'medmatch', 'mirkin solutions your people operations people',
  'mj3 partners', 'mthree', 'northhill technology', 'omg technology', 'onhires', 'optimize partners', 'outsource consulting services', 'paired',
  'pavago', 'people culture talent', 'people solutions center', 'peoplelift', 'phillytech co', 'pragmatike', 'purple squirrel enterprises',
  'rad hires', 'raydar', 'red envelope consulting', 'red frog solutions', 'res consultant group', 'samson rose', 'sandbox',
  'select source solutions', 'signal and strand', 'sikat group', 'simon acres', 'sistema technologies', 'snipebridge', 'soho dragon', 'sole hire',
  'sole solutions', 'soul equity solutions', 'sperton global as', 'stratum networks', 'symbiotic services', 'talentremedy', 'talentuch', 'tcwglobal',
  'teckpert', 'the french agency', 'the rec hub', 'the worksphere', 'theater outsource', 'thestaffed', 'tomorrow hire', 'triquest', 'upward on',
  'vds consulting group', 'weassist io', 'whitecollars', 'workana', 'zipdev']);
const plainName = name => String(name).toLowerCase().replace(/[^a-z0-9&]+/g, ' ').trim().replace(/(?: (?:inc|incorporated|corp|corporation|llc|ltd|limited|plc|us|usa))+$/, '');
const agencies = new Map();
function isAgency(company) {
  let out = agencies.get(company);
  if (out === undefined) {
    const name = String(company).replace(/\([^)]*\)/g, ' ');          // "(Nursing Recruiting)" is a hospital's own team
    agencies.set(company, out = AGENCIES.has(plainName(name)) || (AGENCY_WORDS.test(name) && !/campus recruit|superintendent search/i.test(name)));
  }
  return out;
}

/* filters: {where, days, pay, floor, unlisted, level, companies, skills, industries, withRemote, noAgencies, noTeams}. where, level and
   industries: one or several. companies: names, any of them. skills: numbers, all of them. pay: an ad passes when its range
   reaches that figure, or with floor when the whole range starts there. */
function placeTest(where, withRemote) {
  if (where === 'all') return () => true;
  const places = where.split(','), remoteToo = places.includes('remote'), states = places.filter(w => w.length === 2), around = townsNear(where);
  /* a remote ad open to some states only is for people who live in them */
  const home = withRemote ? [...new Set(places.filter(w => w !== 'remote').map(w => w.slice(0, 2)))] : NONE;
  return a => (remoteToo && a.remote) || states.some(w => a.states.includes(w)) || (!!around && (a.towns || NONE).some(id => around.has(id)))
    || (withRemote && a.remote && !a.states.length && (!a.only || home.some(w => a.only.includes(w))));
}
function filter(list, f) {
  const levels = levelsIn(f.level), firms = f.companies && f.companies.length ? new Set(f.companies) : null, skills = f.skills || NONE;
  const inPlace = placeTest(f.where, f.withRemote), inTrade = f.industries ? industryTest(f.industries) : null;
  return list.filter(a => {
    if (!inPlace(a)) return false;
    if (a.age > f.days) return false;
    if (levels ? !levels.includes(a.level) : a.level === 0) return false;    // internships only when asked for
    if (firms && !firms.has(a.company)) return false;
    if (inTrade && !inTrade(a)) return false;
    if (skills.length && !skills.every(n => a.skills.includes(n))) return false;
    if (f.noAgencies && isAgency(a.company)) return false;
    if (f.noTeams && a.team === 1) return false;         // 1: the ad says the job manages people, 2: that it does not (scripts/people.py)
    if (f.pay && !((f.floor ? a.low : top(a)) >= f.pay || (f.unlisted && !top(a)))) return false;
    return true;
  });
}

/* the same title at the same employer is one card, however many places or ads it has */
function group(list) {
  const cards = new Map();
  for (const a of list) {
    const key = a.company.toLowerCase() + '|' + (a.normed ??= roles.norm(a.title));
    const card = cards.get(key);
    if (!card) { cards.set(key, { ...a, key, others: [], first: a }); continue; }
    card.others.push(a);
    card.states = [...new Set([...card.states, ...a.states])];
    if (a.towns && a.towns.length) card.towns = [...new Set([...(card.towns || NONE), ...a.towns])];
    card.remote = card.remote || a.remote;
  }
  return [...cards.values()];
}
/* newest first, and among one day's ads no employer fills a screen: its fourth waits for everyone's third.
   Cards never move between days, so dates stay in order all the way down. */
function spread(cards) {
  const count = new Map();
  return cards.map((card, i) => {
    const key = `${card.age}|${card.company}`, n = count.get(key) || 0;
    count.set(key, n + 1);
    return { card, round: Math.floor(n / 3), i };
  }).sort((a, b) => a.card.age - b.card.age || a.round - b.round || a.i - b.i).map(x => x.card);
}

/* 'pay': highest first by the middle of the listed range (or the one end given), ads with no pay listed last.
   'new': newest first, no employer filling a screen. */
const payOf = a => (a.low && a.high ? (a.low + a.high) / 2 : a.low || a.high);
const arrange = (cards, by) => (by === 'pay' ? [...cards].sort((a, b) => payOf(b) - payOf(a) || b.high - a.high || a.age - b.age) : spread(cards));
/* "New" goes by posting date, the same rule as "in the last 7 days": posted on the day of the last look or after it.
   since: that day, or nothing when there was no earlier look. */
const postedSince = since => { const days = since ? dayNumber(today) - dayNumber(since) : -1; return a => a.age <= days; };

/* How the ad says the work is done. "Remote" is the collector's flag. "Hybrid" is only in titles, where the word often
   means something else ("Hybrid Cloud", "Hybrid Account Manager"), so it counts only where it is plainly about where.
   An ad can carry the flag and say hybrid in its title: then both are said, for the reader to check. */
const HYBRID = /(?:\(|\bremote\s*(?:or\b|\/|&)\s*)\s*hybrid\b|\bhybrid\b(?=\s*(?:$|[)\]|,:;\/(\[]|-|\u2013|\u2014|(?:in|or|remote|role|position|work|schedule|model|on-?site)\b))/i;
const HYBRID_PLACE = /[-\u2013\u2014|,]\s*(?:Hybrid|HYBRID)\s+[A-Z][a-z]+(?:\s[A-Z][a-z]+)?,\s*[A-Z]{2}\b/;      // "- Hybrid Columbus, OH"
const NOT_WHERE = /\bhybrid[\s\/-]+(?:cloud|electric|multi)/i;
const workMode = a => ((HYBRID.test(a.title) || HYBRID_PLACE.test(a.title)) && !NOT_WHERE.test(a.title) ? (a.remote ? 'Remote or hybrid' : 'Hybrid') : a.remote ? 'Remote' : '');

const middle = (sorted, q) => {
  const at = (sorted.length - 1) * q, lo = Math.floor(at), hi = Math.ceil(at);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (at - lo);
};
/* A short list is not a dead end: the nearest other jobs follow it. In order: titles with the job's words that the rank
   typed left out, the role's other titles, then neighbouring roles. filters is the list's own, so date, place, pay and
   level still hold. Only when that still leaves too few, and the level came from the typed words (anyLevel), are other
   levels added, each marked other.
   own: every ad of the same search; neighbours: [{name, ads}] of related roles. Returns [{card, why}]. */
const FEW = 10;
function related(parsed, have, own, neighbours, filters, anyLevel, most = 30) {
  const seen = new Set(have.map(c => c.key)), out = [], close = closeness(parsed), typed = words(parsed.core || parsed.query);
  const shares = title => { const theirs = words(title); return typed.filter(w => theirs.includes(w)).length; };
  const take = (ads, level, why, keep) => {
    group(filter(ads, { ...filters, level }))
      .filter(c => !seen.has(c.key) && (!keep || keep(c.title)))
      .sort((a, b) => shares(b.title) - shares(a.title) || a.age - b.age)
      .forEach(card => { seen.add(card.key); out.push({ card, why }); });
  };
  take(own, filters.level, 'Close title', t => close(t) <= 1);
  take(own, filters.level, 'Same role');
  for (const n of neighbours) take(n.ads, filters.level, n.name);
  if (anyLevel && filters.level !== 'any' && have.length + out.length < FEW) {
    const within = out.length;
    take(own, 'any', 'Other level');
    for (const n of neighbours) take(n.ads, 'any', `${n.name} · other level`);
    for (const x of out.slice(within)) x.other = true;
  }
  return out.slice(0, most);
}

/* one figure per employer, so an employer posting forty copies counts once. Only ads that give both ends of a
   range: "from $90k" is not a salary. */
function payStats(list) {
  const by = new Map();
  let used = 0;
  for (const a of list) {
    if (!a.source || !a.low || !a.high) continue;
    used++;
    if (!by.has(a.company)) by.set(a.company, []);
    by.get(a.company).push((a.low + a.high) / 2);
  }
  if (by.size < 5) return null;
  const each = [...by.values()].map(v => middle(v.sort((x, y) => x - y), 0.5)).sort((x, y) => x - y);
  /* of: every employer in the list, whether or not its ads give pay */
  return { employers: by.size, of: new Set(list.map(a => a.company)).size, ads: used, p25: middle(each, 0.25), median: middle(each, 0.5), p75: middle(each, 0.75) };
}

/* what the picked employers' own ads list: the middle half of their ranges' middles, one figure per job */
function firmPay(cards) {
  const mids = cards.filter(c => c.low && c.high).map(c => (c.low + c.high) / 2).sort((a, b) => a - b);
  return mids.length < 3 ? null : { n: mids.length, of: cards.length, p25: middle(mids, .25), median: middle(mids, .5), p75: middle(mids, .75) };
}

function companies(cards, limit = 15) {
  const by = new Map();
  for (const c of cards) {
    const e = by.get(c.company) || { company: c.company, jobs: 0, remote: 0, newest: c.age };
    e.jobs++; if (c.remote) e.remote++; e.newest = Math.min(e.newest, c.age);
    by.set(c.company, e);
  }
  return [...by.values()].sort((a, b) => b.jobs - a.jobs || a.newest - b.newest).slice(0, limit);
}
function byState(cards) {
  const out = {};
  for (const c of cards) for (const s of c.states) out[s] = (out[s] || 0) + 1;
  return out;
}

/* edits between two words, counting two letters swapped as one */
function distance(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const d = [Array.from({ length: b.length + 1 }, (_, i) => i)];
  for (let i = 1; i <= a.length; i++) {
    d[i] = [i];
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}
/* a spelling slip sure enough to correct unasked: one edit from a common word, in each word changed */
function obvious(query, better) {
  const was = words(query), now = better.split(' ');
  return was.length === now.length && was.join(' ') !== better
    && was.every((w, i) => w === now[i] || (w.length > 3 && distance(w, now[i]) === 1 && meta.words[now[i]] >= 500));
}
function respell(query) {
  const known = Object.keys(meta.words);
  return words(query).map(w => {
    if (hasFile(w)) return w;
    const close = known.filter(k => k[0] === w[0] && distance(w, k) <= (w.length > 6 ? 2 : 1));
    return close.sort((a, b) => distance(w, a) - distance(w, b) || meta.words[b] - meta.words[a])[0] || w;
  }).join(' ');
}

/* Which of Indeed's sectors a title's market figures come from. The first rule that fits wins.
   close: false where the sector is only the nearest one Indeed has. */
const SECTORS = [
  /* no field matches these: two neighbours are shown, as rough guides */
  [/business (operations|strategy)|chief of staff|strategy (&|and) operations|operations strategy|corporate strategy/, 'pm', false, 'mgmt'],
  [/product (manager|management|owner|operations|lead)|manager,? product|head of product|director of product/, 'pm', false, 'software'],
  [/solution(s)? architect|cloud architect|enterprise architect|technical architect|systems? (analyst|architect)|salesforce|\berp\b|\bsap\b|workday|business analyst|security|cybersecurity|\bit (manager|director|analyst|business)/, 'itsys', true],
  [/devops|\bsre\b|site reliability|network|help desk|\bit support|system(s)? administrator|infrastructure|cloud engineer|data center/, 'itops', true],
  [/supply chain|logistics|procurement|\bbuyer\b|material|inventory|demand planner|supply planner|sourcing|s&op|sales & operations planning/, 'logistics', true],
  [/sales|account (executive|manager|director)|business development|revenue operations|solutions? (engineer|consultant)/, 'sales', true],
  [/product marketing|marketing|brand|\bseo\b|growth|demand gen|lead gen/, 'marketing', true],
  [/data|analytics|business intelligence|statistic|machine learning|product analyst/, 'data', true],
  [/software|developer|programmer|full ?stack|front ?end|back ?end|\bqa\b|\bux\b|designer/, 'software', true],
  [/communications|content|writer|editor|social media|public relations/, 'media', true],
  [/customer (success|support|service|experience)|client (success|service)/, 'service', true],
  [/recruit|talent|human resources|\bhr\b|people (partner|operations)|compensation|benefits|learning (&|and) development/, 'hr', true],
  [/accountant|accounting|controller|payroll|\btax\b|audit|bookkeep/, 'accounting', true],
  [/insurance|underwrit|claims|actuar/, 'insurance', true],
  [/financ|fp ?& ?a|investment|\brisk\b|credit|treasury|banker|banking|m&a|mergers/, 'finance', true],
  [/legal|counsel|attorney|paralegal|compliance|\bgrc\b/, 'legal', true],
  [/executive assistant|administrative|office manager|receptionist|secretary/, 'admin', true],
  [/program|project|scrum|\bpmo\b/, 'pm', true],
  [/mechanical/, 'mecheng', true], [/electrical|hardware/, 'eleceng', true], [/civil|structural/, 'civeng', true],
  [/manufacturing|production/, 'production', true], [/industrial|process engineer|quality engineer|systems engineer/, 'indeng', true],
  [/scientist|research|laboratory|r&d/, 'science', true], [/architect/, 'architecture', true],
  [/operations|general manager/, 'mgmt', true],
];
function sectorFor(parsed) {
  const text = roles.norm(parsed.role ? `${parsed.name} ${parsed.extra.join(' ')}` : parsed.query).trim();
  const hit = SECTORS.find(([re]) => re.test(text));
  if (hit) return { slug: hit[1], close: hit[2], ...(hit[3] ? { also: hit[3] } : {}) };
  return parsed.role && parsed.role.field ? { slug: parsed.role.field, close: true } : null;
}

/* ---------- search by skills ---------- */
/* The build tags each ad with the skills its words show, and writes one lean file per skill: enough to count, filter
   and rank. A search for several skills reads the rarest one's file and keeps the ads that have them all. */
const SKILLS = meta.skills || [];
const NUMBER = new Map(SKILLS.map((s, n) => [s.id, n]));
const MOST = 6;                                         // skills in one search
const known = id => NUMBER.has(id) && SKILLS[NUMBER.get(id)].n > 0;
/* "sql,tableau" from an address or a saved search, as the ids that exist, each once */
const chosenSkills = text => [...new Set(String(text || '').split(','))].filter(known).slice(0, MOST);
const skillName = id => SKILLS[NUMBER.get(id)].name;
const skillCount = id => SKILLS[NUMBER.get(id)].n;
const rarest = ids => ids.reduce((best, id) => (skillCount(id) < skillCount(best) ? id : best));

/* what someone types, and the skill's spellings, in one form: "Node.js" and "node js", "CI/CD" and "ci cd" */
const flat = text => String(text || '').toLowerCase().replace(/[^a-z0-9+#&]+/g, ' ').replace(/ and /g, ' & ').trim();
/* every way to type a skill exactly: its name, either half of "Name (SHORT)", its id and its other names */
const SPELT = SKILLS.map(s => [s.name, ...(s.name.match(/^(.*?)\s*\((.*)\)$/) || []).slice(1), s.id.replace(/-/g, ' '), ...s.also].map(flat));
/* skills the text could mean, the exact one first and then the commonest; "without" are those already chosen */
function findSkills(text, without = [], limit = 7) {
  const typed = flat(text), found = [];
  if (!typed) return found;
  SKILLS.forEach((s, n) => {
    if (!s.n || without.includes(s.id)) return;
    const spelt = SPELT[n];
    const score = spelt.includes(typed) ? 0 : spelt.some(x => x.startsWith(typed)) ? 1
      : typed.length > 1 && spelt.some(x => x.split(' ').some(w => w.startsWith(typed))) ? 2 : null;
    if (score !== null) found.push({ id: s.id, name: s.name, n: s.n, score });
  });
  return found.sort((a, b) => a.score - b.score || b.n - a.n).slice(0, limit);
}
const exactSkill = text => { const [first] = findSkills(text); return first && !first.score ? first.id : null; };
/* "SQL + Tableau" or "sql, excel": each part is a skill of its own, and only an exact name counts. A part that
   is not one is handed back to be asked about, never swapped for a lookalike. A name that holds a sign, such as
   C++ or Agile & Scrum, is kept whole wherever it stands: the longest run that is a name wins. */
function readSkills(text) {
  const found = [], unknown = [];
  const read = part => { const id = exactSkill(part); if (id) found.push(id); else if (part) unknown.push(part); };
  for (const piece of String(text).split(/\s*[,;]\s*/).map(p => p.replace(/\s+(?:\+|&|and)$/i, '').trim()).filter(Boolean)) {
    const bits = piece.split(/(\s+(?:\+|&|and)\s+|\+(?=\s*[a-z]))/i);      // names at even places, what joins them between
    for (let i = 0; i < bits.length; i += 2) {
      let end = bits.length - 1;
      while (end > i && !exactSkill(bits.slice(i, end + 1).join(''))) end -= 2;
      const part = bits.slice(i, end + 1).join('').trim(), words = part.split(/\s+/);
      if (!exactSkill(part) && words.every(exactSkill)) words.forEach(read);      // "sql excel"
      else read(part);
      i = end;
    }
  }
  return { found: [...new Set(found)], unknown };
}

/* the ads of a skill file that have every chosen skill. Links and places come later, for those on screen. */
function skillAds(file, ids) {
  const wanted = ids.map(id => NUMBER.get(id)), late = behind(), out = [];
  file.r.forEach((r, at) => {
    if (!wanted.every(n => r[10].includes(n))) return;
    const company = file.c[r[1]];
    out.push({ title: r[0], company, ...reach(r[2], r[3]), ...ages(r[4], r[14], late), level: r[5], low: r[6], high: r[7],
      source: r[8], hourly: r[9] === 'h', skills: r[10], role: r[11], at, url: '', place: '',
      /* print is the same from one day's files to the next, and what a title search gives the ad too, so hiding and
         saving hold; code is there when another posting has the same print, and tells them apart */
      code: r[12] || '', team: r[13] || 0, years: r[15] || 0, towns: r[16] || NONE, trade: file.i ? file.i[r[1]] : 0, print: `${company}|${r[0]}|${r[2]}|${printed(r[4])}` });
  });
  return out;
}
/* the files of links and places these ads need, and the two put in place */
const linkFiles = (id, list) => [...new Set(list.map(a => Math.floor(a.at / meta.shard)))].map(n => `s/${id}/${n}.json`);
function addLinks(list, files) {
  const by = new Map(files.map(([path, file]) => [path.split('/').pop(), file]));
  for (const a of list) {
    const file = by.get(`${Math.floor(a.at / meta.shard)}.json`);
    [a.url, a.place] = file.r[a.at % meta.shard];
  }
}

/* the jobs by the role their title names: most jobs first, "" for titles that name none, and each role's typical
   pay where enough employers give one */
function byRole(cards, list) {
  const by = new Map(), theirs = new Map();
  for (const c of cards) by.set(c.role, (by.get(c.role) || 0) + 1);
  for (const a of list) { if (!theirs.has(a.role)) theirs.set(a.role, []); theirs.get(a.role).push(a); }
  return [...by].map(([id, jobs]) => ({ id, jobs, pay: payStats(theirs.get(id) || []) }))
    .sort((a, b) => !a.id - !b.id || b.jobs - a.jobs || a.id.localeCompare(b.id));
}
/* a broad tag says nothing new beside a tool that is one kind of it: "Data visualization" beside Tableau */
const COVERED_BY = {
  'data-visualization': ['tableau', 'power-bi', 'looker', 'qlik', 'business-intelligence'],
  'business-intelligence': ['tableau', 'power-bi', 'looker', 'qlik', 'data-visualization'],
  crm: ['salesforce', 'hubspot'], erp: ['sap', 'netsuite', 'oracle'], 'data-warehousing': ['snowflake', 'redshift', 'bigquery'],
  'project-management': ['pmp'], 'process-improvement': ['lean', 'six-sigma'], cicd: ['jenkins'], hris: ['workday', 'adp', 'ukg'], siem: ['splunk'],
  javascript: ['typescript', 'react', 'angular', 'vue', 'nodejs'], java: ['spring'], csharp: ['dotnet'],
};
/* The order of a skill search. Newest first, in stretches of days. Within one stretch, a job comes ahead when its
   role is one of the search's biggest role groups (core) or its title names a searched skill, and behind when only
   the ad's wording names them. No field's words are written here: the groups come from the search itself. */
const STRETCH = [2, 7, 14];
/* an ad of no known age comes after those of up to two weeks and ahead of the older ones, rather than behind them all */
const stretch = ad => { const at = STRETCH.findIndex(days => ad.age <= days); return at >= 0 ? at : STRETCH.length - (ad.posted < 0 ? .5 : 0); };
function skillOrder(cards, ids, core) {
  /* a form of one or two letters is too often another word in a title ("Go-to-Market", "TS/SCI") */
  const forms = ids.flatMap(id => SPELT[NUMBER.get(id)] || []).filter(form => form.length > 2);
  const names = title => { const text = ` ${flat(title)} `; return forms.some(form => text.includes(` ${form} `)); };
  return spread(cards).map((card, i) => ({ card, i, when: stretch(card), behind: core.has(card.role) || names(card.title) ? 0 : 1 }))
    .sort((a, b) => a.when - b.when || a.behind - b.behind || a.i - b.i).map(x => x.card);
}
/* The best match order of a title search, within one tier of closeness. The same stretches of days as above. Within
   one, an employer's own ad comes before a staffing firm's, then a title holding the typed words as typed before one
   that only has them all. */
function bestOrder(cards, parsed) {
  const typed = (parsed.multi || [parsed]).map(p => spelled(p.core || p.query).trim());
  const behind = c => (isAgency(c.company) ? 2 : 0) + (typed.some(t => !t || spelled(c.title).includes(` ${t} `)) ? 0 : 1);
  return spread(cards).map((card, i) => ({ card, i, when: stretch(card), behind: behind(card) }))
    .sort((a, b) => a.when - b.when || a.behind - b.behind || a.i - b.i).map(x => x.card);
}
/* The skills a card names in a skill search: those searched for, then up to two more that this ad asks for, the ones
   most of the results also ask for first. Four at most. A broad tag is left out beside a tool that is one kind of it.
   often: skillTally of the results. */
const skillTally = cards => { const by = new Map(); for (const c of cards) for (const n of c.skills) by.set(n, (by.get(n) || 0) + 1); return by; };
function preview(card, ids, often) {
  const room = ids.length ? 2 : 4;                       // with nothing searched for, the card has room for four
  const has = new Set([...ids, ...card.skills.map(n => SKILLS[n].id)]);
  const more = card.skills.filter(n => !ids.includes(SKILLS[n].id) && !(COVERED_BY[SKILLS[n].id] || []).some(x => has.has(x)))
    .sort((a, b) => (often.get(b) || 0) - (often.get(a) || 0) || a - b).slice(0, room);
  return [...ids, ...more.map(n => SKILLS[n].id)].slice(0, 4).map(id => ({ name: skillName(id), searched: ids.includes(id) }));
}
/* the other skills these jobs ask for, commonest first: each count is what adding it would leave */
function paired(cards, ids, limit = 5) {
  const covered = Object.keys(COVERED_BY).filter(id => COVERED_BY[id].some(x => ids.includes(x)));
  const mine = new Set([...ids, ...covered].map(id => NUMBER.get(id))), by = new Map();
  for (const c of cards) {
    for (const n of new Set([c, ...(c.others || [])].flatMap(a => a.skills))) if (!mine.has(n)) by.set(n, (by.get(n) || 0) + 1);
  }
  return [...by].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, limit).map(([n, jobs]) => ({ id: SKILLS[n].id, name: SKILLS[n].name, jobs }));
}

/* ---------- employers ---------- */
const FILLER = new Set(['the', 'of', 'and', 'for', 'group', 'company', 'co']);
/* the file with an employer's ads, the same as scripts/build_jobs.py works out */
const firmFile = name => `e/${parseInt(stamp(name), 16) % meta.firm_files}.json`;
/* the file of names that may hold the one typed, by its first telling word; null when no employer starts that way */
function firmNames(typed) {
  const word = plainName(typed).split(' ').find(w => w.length > 1 && !FILLER.has(w));
  const start = word && fileName(word.slice(0, 2));
  return start && (meta.firms || []).includes(start) ? `c/${start}.json` : null;
}
/* "JP Morgan" and "JPMorgan Chase": the same start once the spaces are gone */
const joined = (plain, want) => { const a = plain.replace(/ /g, ''), b = want.replace(/ /g, ''); return b.length > 3 && want.trim().includes(' ') && a.startsWith(b); };
/* rows: [[name, jobs]]. Those with every word typed, the ones that start with it first, then the largest. */
function findFirms(rows, typed, limit = 6) {
  const want = plainName(typed), parts = want.split(' ').filter(Boolean);
  if (!parts.length) return [];
  return rows.map(([name, n]) => ({ name, n, plain: plainName(name) })).filter(f => { const own = f.plain.split(' '); return parts.every(p => own.some(w => w.startsWith(p))) || joined(f.plain, want); })
    .sort((a, b) => (b.plain === want) - (a.plain === want) || b.plain.startsWith(want) - a.plain.startsWith(want) || b.n - a.n).slice(0, limit);
}
/* The employer that was typed as if it were a job title ("Fidelity"), or null: its whole name, and no more job titles
   with those words than it has jobs, so a title that is also somebody's firm stays a title. */
function firmTyped(rows, typed) {
  const want = plainName(typed), hit = rows.find(([name]) => plainName(name) === want);
  if (!hit || parse(typed).kind !== 'words') return null;
  return Math.min(...words(typed).map(w => (hasFile(w) ? meta.words[w] : 0)), Infinity) < hit[1] ? hit[0] : null;
}
/* near misses: "Fidelity Investments" when the ads say "Fidelity" */
function nearFirms(rows, typed, limit = 5) {
  const want = ` ${plainName(typed)} `, first = want.trim().split(' ').find(w => w.length > 1 && !FILLER.has(w));
  return rows.map(([name, n]) => ({ name, n, plain: ` ${plainName(name)} ` })).filter(f => first && (want.startsWith(f.plain) || f.plain.startsWith(` ${first} `) || joined(f.plain, want)))
    .sort((a, b) => joined(b.plain, want) - joined(a.plain, want) || want.startsWith(b.plain) - want.startsWith(a.plain) || b.n - a.n).slice(0, limit);
}

/* A company whose hiring site went down with iCIMS (scripts/outage.py), as {name, as: the spelling its ads use}, or null.
   Without found, by its whole name. With found, how many jobs the same words found as a title: a company named like a
   common title word is passed over, and when little or nothing was found a part of the name will do ("Ulta", "Schwab"). */
function downFirm(down, typed, found = null) {
  const want = plainName(typed);
  if (!down || !want) return null;
  const firm = (name, as = name) => ({ name, as, plain: plainName(name) });
  const large = down.large.map(([name, as]) => firm(name, as)), same = large.find(f => f.plain === want || plainName(f.as) === want);
  if (same || found >= 50) return same || null;
  const other = down.other.map(name => firm(name)), all = [...large, ...other];
  const exact = other.find(f => f.plain === want);
  if (exact || found === null || want.length < 4) return exact || null;
  return all.find(f => f.plain.startsWith(`${want} `)) || (found ? null : large.find(f => f.plain.startsWith(want)) || large.find(f => ` ${f.plain} `.includes(` ${want} `))) || null;
}

const hasJobWords = title => inJobWords(title).size > 0;

return { setTowns, knowsTowns: () => towns.length > 0, town, readTown, townsNear, findTowns, placeTest, MILES, together, atFirms, levelsIn, firmPay, firmFile, firmNames, findFirms, firmTyped, nearFirms, downFirm, plainName, skillNumber: id => NUMBER.get(id), skillByNumber: n => SKILLS[n].name, stamp, hideKeys, isHiddenAd, hiddenAfter, sameAd, words, parse, levelOf, hasJobWords, plan, ads, filter, group, spread, closeness, counts, wholeRole, payStats, companies, byState, COVERED_BY, INDUSTRIES, industryList, industriesOf, industryTally, respell, obvious, sectorFor, LEVEL_GROUPS, behind,
  isAgency, arrange, postedSince, workMode, skillTally, preview, related, FEW, chosenSkills, skillName, skillCount, rarest, findSkills, exactSkill, readSkills, skillAds, linkFiles, addLinks, byRole, paired, skillOrder, bestOrder, MOST };
};

/* Things the page works out about someone's own figures and reminders. Nothing is sent anywhere. */
window.pageTools = (() => {
  /* "30,000", "$30000" and "30k" are one figure; anything else is left empty */
  const readMoney = text => {
    const hit = /^\$?\s*(\d[\d,]*(?:\.\d+)?|\.\d+)\s*(k)?$/i.exec(String(text).trim());
    return hit ? Number(hit[1].replace(/,/g, '')) * (hit[2] ? 1000 : 1) : '';
  };
  const commas = n => (n === '' || n == null ? '' : Number(n).toLocaleString('en-US'));
  /* A weekly calendar reminder holding a search's address. The first is a week from now, at nine in the morning local
     time. Text is escaped and long lines folded as the calendar format (RFC 5545) asks. */
  const reminder = ({ title, url, now = new Date() }) => {
    const two = n => String(n).padStart(2, '0');
    const local = d => `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}T090000`;
    const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const text = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
    const fold = line => {
      const out = [];
      let part = '', size = 0;
      for (const ch of line) {
        const bytes = new TextEncoder().encode(ch).length;
        if (size + bytes > 73) { out.push(part); part = ''; size = 0; }
        part += ch; size += bytes;
      }
      return [...out, part].join('\r\n ');
    };
    const first = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7);
    let mark = 0;
    for (const ch of url) mark = (Math.imul(mark, 31) + ch.charCodeAt(0)) >>> 0;
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Bearings//Weekly search//EN', 'BEGIN:VEVENT', `UID:bearings-${mark.toString(36)}-${stamp}`, `DTSTAMP:${stamp}`,
      `DTSTART:${local(first)}`, 'DURATION:PT15M', 'RRULE:FREQ=WEEKLY', `SUMMARY:${text(`Check new jobs: ${title}`)}`,
      `DESCRIPTION:${text(`Open your search to see what is new:\n${url}`)}`, `URL:${url}`, 'END:VEVENT', 'END:VCALENDAR', ''].map(fold).join('\r\n');
  };
  return { readMoney, commas, reminder };
})();

/* Figures read off a weekly series. Each is a mean of four weeks, which evens out single odd weeks. */
window.marketMath = (() => {
  const mean = (v, end) => { const part = v.slice(Math.max(0, end - 3), end + 1); return part.reduce((a, b) => a + b, 0) / part.length; };
  /* percent change from n weeks ago; null when the series is not that long */
  const smooth = v => v.map((_, i) => Math.round(mean(v, i) * 10) / 10);   // the same four weeks at every point of a chart
  const since = (v, weeks) => (v.length - 1 - weeks < 3 ? null : (mean(v, v.length - 1) / mean(v, v.length - 1 - weeks) - 1) * 100);
  const sincePreCovid = v => smooth(v).at(-1) - 100;                    // the index is 100 at February 2020
  const PERIODS = [['1 month ago', 4], ['3 months ago', 13], ['1 year ago', 52], ['2 years ago', 104], ['3 years ago', 156]];
  const changes = v => [...PERIODS.map(([label, weeks]) => ({ label, pct: since(v, weeks) })), { label: 'Before COVID (Feb 2020)', pct: sincePreCovid(v) }];
  /* within 3% either way is called level: smaller moves than that reverse from month to month */
  const phrase = pct => (Math.abs(pct) < 3 ? 'about the same as' : `${pct > 0 ? 'up' : 'down'} ${Math.abs(Math.round(pct))}% from`);
  const TAX = 0.12;                                      // unemployment pay is taxable; a round figure between 10% and 15%
  /* Months that cash lasts when a weekly benefit is paid for a number of weeks and then stops: what the benefit does
     not cover comes out of savings while it lasts, then all spending does. Capped at ten years; null when nothing is
     spent, as there is then nothing to run out. */
  const runway = ({ savings = 0, severance = 0, spend = 0, health = 0, benefit = 0, weeks = 0, taxed = false }) => {
    const cash = (savings || 0) + (severance || 0), monthly = (benefit || 0) * (52 / 12) * (taxed ? 1 - TAX : 1), span = (weeks || 0) * (12 / 52);
    spend = (spend || 0) + (health || 0);
    if (!(spend > 0)) return null;
    const short = spend - monthly;                       // what savings must cover each month while the benefit lasts
    const months = short > 0 && cash < short * span ? cash / short : span + (cash - short * span) / spend;
    return Math.min(120, months);
  };
  /* the calendar month the money runs out in, counting from a day: "2027-11" */
  const runsOut = (months, today) => new Date(Date.parse(`${today}T12:00:00Z`) + months * (365.25 / 12) * 864e5).toISOString().slice(0, 7);
  return { smooth, since, sincePreCovid, changes, phrase, runway, runsOut };
})();
