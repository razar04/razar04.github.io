/* What a search means and what its results add up to. No page code in here, so the tests run it in Node.
   scripts/words.py splits titles the same way as words() below; tests/search.cases.json checks that they agree. */
window.createSearch = options => {
'use strict';
const { meta, roles, today } = options;
const SHORT = { mgr: 'manager', swe: 'software engineer', bizops: 'business operations', revops: 'revenue operations', mktg: 'marketing',
  engr: 'engineer', dir: 'director', asst: 'assistant', coord: 'coordinator' };
const PLURAL = Object.fromEntries(['engineer', 'manager', 'analyst', 'developer', 'specialist', 'architect', 'consultant', 'coordinator',
  'designer', 'director', 'scientist', 'planner', 'recruiter', 'accountant', 'representative', 'solution', 'service'].map(w => [w + 's', w]));
const SKIP = new Set('a an and at for in of on or the to with i ii iii iv v vi senior junior remote hybrid onsite full time part us usa new &'.split(' '));
const SENIORITY = new Set('senior junior lead principal staff director head vp chief manager associate entry intern internship level mid i ii iii'.split(' '));

const cache = new Map();
function words(title) {
  let out = cache.get(title);
  if (out) return out;
  out = [];
  for (const word of roles.norm(title).trim().split(' ')) {
    for (let piece of (Object.hasOwn(SHORT, word) ? SHORT[word] : word).split(' ')) {
      piece = Object.hasOwn(PLURAL, piece) ? PLURAL[piece] : piece;
      if (piece.length > 1 && !/^\d+$/.test(piece) && !SKIP.has(piece) && !out.includes(piece)) out.push(piece);
    }
  }
  cache.set(title, out);
  return out;
}

const fileName = w => w.replace(/&/g, '_n_');
const hasFile = w => Object.hasOwn(meta.words, w);
const bucketed = w => meta.buckets.includes(fileName(w.slice(0, 2)));

/* What the typed title asks for.
   role: a known job role, matched by the reviewed title rules, plus any other words typed ("healthcare product manager").
   words: every word typed must be in the title. */
function parse(query) {
  const typed = String(query || '').trim();
  const all = words(typed), level = levelTyped(typed);
  const role = typed ? roles.clear(typed) : null;
  if (role && meta.roles[role.id]) {
    const own = new Set([role.name, ...role.titles].flatMap(words));
    const phrases = role.titles.map(t => roles.norm(t)).filter(t => roles.norm(typed).includes(t));
    const used = new Set(phrases.flatMap(t => words(t)));
    /* a role's own name ("Procurement & Buying") asks for the role, not for those words in every title */
    const named = roles.norm(typed) === roles.norm(role.name);
    const extra = named ? [] : all.filter(w => !(used.size ? used : own).has(w) && !SENIORITY.has(w));
    return { kind: 'role', query: typed, role, name: role.name, extra, words: all, level, choices: [] };
  }
  /* "PM" could be three jobs: ask, rather than list every title with those letters */
  const short = roles.norm(typed).trim();
  const choices = typed ? roles.find(typed).filter(x => x.exact || (x.role.short || []).includes(short)).map(x => x.role).filter(r => meta.roles[r.id]).slice(0, 3) : [];
  return { kind: 'words', query: typed, name: typed, words: all, extra: [], level, choices, ambiguous: choices.length > 1 && short.length <= 3 };
}
/* the level filter that fits what was typed, or null. "Manager" alone is usually the job itself, not a level. */
function levelTyped(typed) {
  const t = roles.norm(typed).replace(/ chief of staff | staff (accountant|assistant|nurse) /g, ' ');
  if (/ (intern|internship) /.test(t)) return 'intern';
  if (/ (director|head|vp|vice president) /.test(t)) return 'director';
  if (/ (senior|staff|principal|lead) /.test(t)) {
    return / manager /.test(t) && !/ (account|program|project|product|community|office|case) manager /.test(t) ? 'manager' : 'senior';
  }
  return / (junior|entry|associate) /.test(t) ? 'mid' : null;
}

/* which files hold the ads for a search. where: "all", "remote" or a state code. */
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
  if (where !== 'all') return { files: [`${dir}/${where}.json`, `${dir}/remote.json`], need, dropped, partial: false, summary };
  return { files: [summary], need, dropped, partial: true };
}

const dayNumber = iso => Math.floor(Date.parse(iso + 'T00:00:00Z') / 864e5);
const behind = () => Math.max(0, dayNumber(today) - dayNumber(meta.built));   // days since the files were built

/* rows from the files of a plan, as ads; an ad in two files is read once */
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
      out.push({ title: r[0], company: file.c[r[1]], place: r[2], states: r[3] ? r[3].split(',') : [], remote: !!r[4], age: r[5] + late,
        url: r[6], level: r[7], low: r[8], high: r[9], source: r[10], hourly: r[11] === 'h' });
    }
  }
  return out.sort((a, b) => a.age - b.age);
}

const LEVEL_GROUPS = [
  { id: 'any', label: 'All levels', levels: null },
  { id: 'mid', label: 'Early and mid', levels: [1, 2] },
  { id: 'senior', label: 'Senior and lead', levels: [3, 5] },
  { id: 'manager', label: 'Manager', levels: [4] },
  { id: 'director', label: 'Director and up', levels: [6] },
  { id: 'intern', label: 'Internships', levels: [0] },
];
const top = a => a.high || a.low;

/* How close a job title is to the one typed: 0 has its words and the rank typed with them ("senior"), 1 has the
   words without that rank, 2 is another title the role takes in (a data scientist under "product analyst"). */
const RANKS = [['senior', / senior /], ['junior', / junior /], ['lead', / lead /], ['principal', / principal /], ['staff', / staff /],
  ['director', / director /], ['vp', / (vp|vice president) /], ['head', / head /], ['manager', / manager /]];
const NOT_CORE = new Set('lead principal staff director vp vice president head chief associate entry level mid intern internship'.split(' '));
function closeness(parsed) {
  const typed = roles.norm(parsed.query), whole = typed.includes(' chief of staff ');    // there the rank words are the job
  const role = parsed.role ? [...words(parsed.role.name), ...parsed.extra] : [];
  const ranks = RANKS.filter(([w, re]) => re.test(typed) && !(whole && w === 'staff') && !(w === 'manager' && (!parsed.role || role.includes(w))));
  /* the words of the job itself, as typed; a short form such as "PM" stands for the role's name */
  const short = parsed.role && (parsed.role.short || []).includes(typed.trim());
  const own = short ? role : words(parsed.query).filter(w => whole || (!NOT_CORE.has(w) && !ranks.some(([rank]) => rank === w)));
  return title => {
    const have = words(title);
    if (!own.every(w => have.includes(w))) return 2;
    const text = roles.norm(title);
    return ranks.every(([, re]) => re.test(text)) ? 0 : 1;
  };
}

/* a level word in a title ("Senior Manager ...") narrows the list only when that still leaves this many jobs.
   Internships are the exception: they are in no other list, so asking for them always shows them. */
const ENOUGH = 10;
const levelFor = (typed, there) => (typed === 'intern' || (typed && there >= ENOUGH) ? typed : 'any');

/* filters: {where, days, pay, floor, unlisted, level, company, withRemote}. pay: an ad passes when its range reaches
   that figure, or with floor when the whole range starts there. */
function filter(list, f) {
  const group = LEVEL_GROUPS.find(g => g.id === f.level) || LEVEL_GROUPS[0];
  return list.filter(a => {
    if (f.where === 'remote') { if (!a.remote) return false; }
    else if (f.where !== 'all' && !(a.states.includes(f.where) || (f.withRemote && a.remote && !a.states.length))) return false;
    if (a.age > f.days) return false;
    if (group.levels ? !group.levels.includes(a.level) : a.level === 0) return false;    // internships only when asked for
    if (f.company && a.company !== f.company) return false;
    if (f.pay && !((f.floor ? a.low : top(a)) >= f.pay || (f.unlisted && !a.source))) return false;
    return true;
  });
}

/* the same title at the same employer is one card, however many places or ads it has */
function group(list) {
  const cards = new Map();
  for (const a of list) {
    const key = a.company.toLowerCase() + '|' + roles.norm(a.title);
    const card = cards.get(key);
    if (!card) { cards.set(key, { ...a, key, others: [] }); continue; }
    card.others.push(a);
    card.states = [...new Set([...card.states, ...a.states])];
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

const middle = (sorted, q) => {
  const at = (sorted.length - 1) * q, lo = Math.floor(at), hi = Math.ceil(at);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (at - lo);
};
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
  return { employers: by.size, ads: used, p25: middle(each, 0.25), median: middle(each, 0.5), p75: middle(each, 0.75) };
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
  [/business (operations|strategy)|chief of staff|strategy (&|and) operations|operations strategy|corporate strategy/, 'pm', false],
  [/product (manager|management|owner|operations|lead)|manager,? product|head of product|director of product/, 'pm', false],
  [/solution(s)? architect|cloud architect|enterprise architect|technical architect|systems? (analyst|architect)|salesforce|\berp\b|\bsap\b|workday|business analyst|security|cybersecurity|\bit (manager|director|analyst|business)/, 'itsys', true],
  [/devops|\bsre\b|site reliability|network|help desk|\bit support|system(s)? administrator|infrastructure|cloud engineer|data center/, 'itops', true],
  [/supply chain|logistics|procurement|\bbuyer\b|material|inventory|demand planner|supply planner|sourcing/, 'logistics', true],
  [/sales|account (executive|manager|director)|business development|revenue operations|solutions? (engineer|consultant)/, 'sales', true],
  [/product marketing|marketing|brand|\bseo\b|growth/, 'marketing', true],
  [/data|analytics|business intelligence|statistic|machine learning|product analyst/, 'data', true],
  [/software|developer|programmer|full ?stack|front ?end|back ?end|\bqa\b|\bux\b|designer/, 'software', true],
  [/communications|content|writer|editor|social media|public relations/, 'media', true],
  [/customer (success|support|service|experience)|client (success|service)/, 'service', true],
  [/recruit|talent|human resources|\bhr\b|people (partner|operations)|compensation|benefits|learning (&|and) development/, 'hr', true],
  [/accountant|accounting|controller|payroll|\btax\b|audit|bookkeep/, 'accounting', true],
  [/insurance|underwrit|claims|actuar/, 'insurance', true],
  [/financ|fp ?& ?a|investment|\brisk\b|credit|treasury|banker|banking/, 'finance', true],
  [/legal|counsel|attorney|paralegal|compliance/, 'legal', true],
  [/executive assistant|administrative|office manager|receptionist|secretary/, 'admin', true],
  [/program|project|scrum|\bpmo\b/, 'pm', true],
  [/mechanical/, 'mecheng', true], [/electrical|hardware/, 'eleceng', true], [/civil|structural/, 'civeng', true],
  [/manufacturing|production/, 'production', true], [/industrial|process engineer|quality engineer|systems engineer/, 'indeng', true],
  [/scientist|research|laboratory/, 'science', true], [/architect/, 'architecture', true],
  [/operations|general manager/, 'mgmt', true],
];
function sectorFor(parsed) {
  const text = roles.norm(parsed.role ? `${parsed.name} ${parsed.extra.join(' ')}` : parsed.query).trim();
  const hit = SECTORS.find(([re]) => re.test(text));
  if (hit) return { slug: hit[1], close: hit[2] };
  return parsed.role && parsed.role.field ? { slug: parsed.role.field, close: true } : null;
}

return { words, parse, plan, ads, filter, group, spread, closeness, payStats, companies, byState, respell, obvious, sectorFor, LEVEL_GROUPS, levelFor, behind };
};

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
  /* Months that cash lasts when a weekly benefit is paid for a number of weeks and then stops. Capped at ten years. */
  const runway = ({ savings = 0, severance = 0, spend, health = 0, benefit = 0, weeks = 0, taxed = false }) => {
    const cash = (savings || 0) + (severance || 0), monthly = (benefit || 0) * (52 / 12) * (taxed ? 1 - TAX : 1), span = (weeks || 0) * (12 / 52);
    spend += health || 0;
    const short = spend - monthly;                       // what savings must cover each month while the benefit lasts
    const months = short > 0 && cash < short * span ? cash / short : span + (cash - short * span) / spend;
    return Math.min(120, months);
  };
  return { smooth, since, sincePreCovid, changes, phrase, runway };
})();
