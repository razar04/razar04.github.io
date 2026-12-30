/* Job roles: which titles belong to each, and which role someone means by what they type. The roles are in
   roles.json. scripts/roles.py applies the same rules when the job lists are built; tests/roles.cases.json
   checks that the two agree. */
window.createRoles = data => {
'use strict';
const list = (data && data.roles) || [], by = Object.fromEntries(list.map(r => [r.id, r])), never = (data && data.notAny) || [];
/* families group the jobs of a skill search whose title is in no role: they have a name and a field, but no title search */
for (const f of (data && data.families) || []) if (!by[f.id]) by[f.id] = { ...f, titles: [], pay: [] };

/* one spelling per title: lower case, punctuation out, common short forms written in full */
const SPELLED = [[/ and /g, ' & '], [/ fp & a(?= )/g, ' fp&a'], [/ l & d(?= )/g, ' l&d'], [/ biz ops(?= )/g, ' bizops'], [/ rev ops(?= )/g, ' revops'],
  [/ dev ops(?= )/g, ' devops'], [/ ops(?= )/g, ' operations'], [/ sr(?= )/g, ' senior'], [/ jr(?= )/g, ' junior'], [/ fullstack(?= )/g, ' full stack'],
  [/ helpdesk(?= )/g, ' help desk'], [/ back end(?= )/g, ' backend'], [/ front end(?= )/g, ' frontend'], [/ cyber security(?= )/g, ' cybersecurity'],
  [/ m & a(?= )/g, ' m&a'], [/ r & d(?= )/g, ' r&d'], [/ s & op(?= )/g, ' s&op']];
/* names whose punctuation is part of them, spelled out before punctuation is dropped */
/* "PC# 145" is no C#. "Title IV" is a federal programme, so its numeral says nothing about rank */
const TECH = [[/\bc\+\+/g, ' cplusplus '], [/\bc#/g, ' csharp '], [/\bf#/g, ' fsharp '], [/(?:\bdot ?|\.)net\b/g, ' dotnet '],
  [/\btitle[\s-]+(iii|ii|iv|ix|vii|vi|i)\b/g, ' title$1 ']];
function norm(title) {
  const plain = TECH.reduce((t, [from, to]) => t.replace(from, to), String(title).toLowerCase()).replace(/[^a-z0-9&]+/g, ' ').replace(/&/g, ' & ').replace(/\s+/g, ' ').trim();
  return SPELLED.reduce((t, [from, to]) => t.replace(from, to), ` ${plain} `);
}
const within = (text, phrase) => text.includes(` ${phrase} `);
/* "Manager, Product" is a product manager; in "Program Manager, Product Security" the manager is a program
   manager and the product is what the program is about. So a turned-round phrase counts only at the start of
   a title or after a word that only says how senior or how wide. */
const TURNED = /^(manager|analyst|coordinator|director(?! of)) /;
const RANK_WORDS = new Set('senior junior associate assistant group principal lead staff global regional national area district deputy interim executive managing general technical vp avp i ii iii intern trainee'.split(' '));
/* "Director of Product Software Engineering" leads engineering, and so does "Manager, Product Software Engineering":
   after a director phrase or "manager" with product, marketing or operations, the next two words can name other work. They count only within the same part of the title,
   so "Director of Product - Partnerships" stays. After "&", "Product & Design" is a joint remit and stays, while
   "Product & Process Engineering" is another job; marketing and operations keep any "&", being one of the two.
   "Product Development & Management" is product management. */
const HEADS = /^(?:director|director of|head of|vp|vp of|manager) (product|marketing|operations)$/;
const words = text => new Set(text.split(' '));
const OTHER_WORK = {
  product: words('engineering development analytics analysis science design quality safety security support operations marketing finance accounting costing counsel legal compliance sales communications partnerships aligned fp&a'),
  marketing: words('operations analytics analysis science technology engineering finance accounting fp&a'),
  operations: words('strategy analytics science engineering finance accounting fp&a'),
};
const SEPARATOR = /[,;:()\[\]|\u2013\u2014]| -|- /;
/* the title with a comma wherever its punctuation starts a new part */
const marked = title => ` ${String(title).toLowerCase().replace(/(product|marketing|operations)-/g, '$1, ').split(SEPARATOR).map(part => norm(part).trim()).filter(Boolean).join(' , ')} `;
function otherWork(tail, of) {
  if (of === 'product' && tail.slice(0, 3).join(' ') === 'development & management') return false;
  if (tail[0] !== '&') return tail.slice(0, 2).some(w => OTHER_WORK[of].has(w));
  return of === 'product' && tail.slice(2, 5).some(w => OTHER_WORK[of].has(w));
}
function holds(text, phrase, parts) {
  const turned = TURNED.test(phrase), head = HEADS.exec(phrase);
  if (!within(text, phrase)) return false;
  if (!turned && !head) return true;
  const hay = head ? parts : text;
  for (const found of hay.matchAll(new RegExp(` ${phrase.split(' ').join('(?: ,)? ')}(?= )`, 'g'))) {
    const before = hay.slice(0, found.index).split(' ').filter(w => w && w !== ',').pop();
    if (turned && before && !RANK_WORDS.has(before)) continue;
    if (!head || !otherWork(hay.slice(found.index + found[0].length).split(' , ')[0].trim().split(' '), head[1])) return true;
  }
  return false;
}
/* the longest of the role's phrases found in the title; '' when none is, or when a phrase rules the title out */
/* a phrase in a role's managersOnly list counts for a job only when the title says someone leads */
const LEADS = / (manager|director|head|chief|president|vp|svp|evp|avp|lead(?! gen)) /;
function phraseIn(role, text, parts, isJob) {
  if ((role.not || []).some(x => within(text, x)) || never.some(x => within(text, x))) return '';
  if (isJob && (role.notJob || []).some(x => within(text, x))) return '';
  return role.titles.reduce((best, p) => (p.length > best.length && holds(text, p, parts)
    && !(isJob && (role.managersOnly || []).includes(p) && !LEADS.test(text)) ? p : best), '');
}
const belongs = (id, title) => !!by[id] && !!phraseIn(by[id], norm(title), marked(title), true);

/* the roles someone may mean, best first. exact: their words hold one of the role's titles. */
function find(query) {
  const text = norm(query), parts = marked(query), typed = text.trim(), found = [];
  if (!typed) return [];
  const begun = typed.split(' ');
  list.forEach((role, i) => {
    const phrase = phraseIn(role, text, parts);
    if (typed === norm(role.name).trim()) return found.push({ role, phrase, exact: true, score: 3000, i });   /* a role's own name */
    if (phrase) return found.push({ role, phrase, exact: true, score: (role.generic ? 1000 : 2000) + phrase.length, i });
    if ((role.short || []).includes(typed)) return found.push({ role, phrase: '', exact: false, score: 500, i });
    /* still typing: every word starts a word of the role's name or of one of its titles */
    if (typed.length < 3) return null;
    const starts = [role.name, ...role.titles].some(t => { const inName = norm(t).trim().split(' '); return begun.every(w => inName.some(p => p.startsWith(w))); });
    return starts ? found.push({ role, phrase: '', exact: false, score: 100, i }) : null;
  });
  return found.sort((a, b) => b.score - a.score || a.i - b.i);
}
/* the one role their words clearly name, or null */
function clear(query) {
  const [first, second] = find(query).filter(x => x.exact);
  return first && (!second || first.score > second.score) ? first.role : null;
}
/* the seniority typed around the role's own words, as a position in the job list's levels; null when none */
const RANKS = [[0, /\b(intern|internship|new grad|apprentice)\b/], [6, /\b(director|head|vp|vice president|chief)\b/], [5, /\b(staff|principal|lead)\b/],
  [4, /\b(manager)\b/], [3, /\b(senior|iii|iv)\b/], [1, /\b(junior|entry|associate)\b/]];
function rankOf(query, id) {
  /* the role's own words come out first, so the "manager" in "product manager" is not taken for seniority;
     "director of product" and the like do say how senior, so they stay */
  const own = ((by[id] || {}).titles || []).filter(p => !/\b(director|head|vp|lead)\b/.test(p)).sort((a, b) => b.length - a.length);
  const rest = own.reduce((t, p) => t.replace(` ${p} `, ' '), norm(query));
  const hit = RANKS.find(([, re]) => re.test(rest));
  return hit ? hit[0] : null;
}
return { list, by, norm, belongs, find, clear, rankOf };
};
