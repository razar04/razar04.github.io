/* Job roles: which titles belong to each, and which role someone means by what they type. The roles are in
   roles.json. scripts/roles.py applies the same rules when the job lists are built; tests/roles.cases.json
   checks that the two agree. */
window.createRoles = data => {
'use strict';
const list = (data && data.roles) || [], by = Object.fromEntries(list.map(r => [r.id, r])), never = (data && data.notAny) || [];

/* one spelling per title: lower case, punctuation out, common short forms written in full */
const SPELLED = [[/ and /g, ' & '], [/ fp & a(?= )/g, ' fp&a'], [/ l & d(?= )/g, ' l&d'], [/ biz ops(?= )/g, ' bizops'], [/ rev ops(?= )/g, ' revops'],
  [/ dev ops(?= )/g, ' devops'], [/ ops(?= )/g, ' operations'], [/ sr(?= )/g, ' senior'], [/ jr(?= )/g, ' junior'], [/ fullstack(?= )/g, ' full stack'],
  [/ helpdesk(?= )/g, ' help desk'], [/ back end(?= )/g, ' backend'], [/ front end(?= )/g, ' frontend'], [/ cyber security(?= )/g, ' cybersecurity']];
function norm(title) {
  const plain = String(title).toLowerCase().replace(/[^a-z0-9&]+/g, ' ').replace(/&/g, ' & ').replace(/\s+/g, ' ').trim();
  return SPELLED.reduce((t, [from, to]) => t.replace(from, to), ` ${plain} `);
}
const within = (text, phrase) => text.includes(` ${phrase} `);
/* "Manager, Product" is a product manager; in "Program Manager, Product Security" the manager is a program
   manager and the product is what the program is about. So a turned-round phrase counts only at the start of
   a title or after a word that only says how senior or how wide. */
const TURNED = /^(manager|analyst|coordinator|director(?! of)) /;
const RANK_WORDS = new Set('senior junior associate assistant group principal lead staff global regional national area district deputy interim executive managing general technical vp avp i ii iii intern trainee'.split(' '));
/* "Director of Product Engineering" leads engineering: after "director of product" these words name other work */
const HEADS = /^(director|director of|head of|vp|vp of) product$/;
const OTHER_WORK = new Set('engineering development analytics analysis science design quality safety security support operations marketing finance counsel legal compliance sales communications partnerships aligned'.split(' '));
function holds(text, phrase) {
  const turned = TURNED.test(phrase), head = HEADS.test(phrase);
  if (!turned && !head) return within(text, phrase);
  for (let at = text.indexOf(` ${phrase} `); at >= 0; at = text.indexOf(` ${phrase} `, at + 1)) {
    const before = text.slice(0, at).split(' ').pop(), after = text.slice(at + phrase.length + 2).split(' ')[0];
    if ((!turned || !before || RANK_WORDS.has(before)) && (!head || !OTHER_WORK.has(after))) return true;
  }
  return false;
}
/* the longest of the role's phrases found in the title; '' when none is, or when a phrase rules the title out */
function phraseIn(role, text) {
  if ((role.not || []).some(x => within(text, x)) || never.some(x => within(text, x))) return '';
  return role.titles.reduce((best, p) => (p.length > best.length && holds(text, p) ? p : best), '');
}
const belongs = (id, title) => !!by[id] && !!phraseIn(by[id], norm(title));

/* the roles someone may mean, best first. exact: their words hold one of the role's titles. */
function find(query) {
  const text = norm(query), typed = text.trim(), found = [];
  if (!typed) return [];
  const words = typed.split(' ');
  list.forEach((role, i) => {
    const phrase = phraseIn(role, text);
    if (typed === norm(role.name).trim()) return found.push({ role, phrase, exact: true, score: 3000, i });   /* a role's own name */
    if (phrase) return found.push({ role, phrase, exact: true, score: (role.generic ? 1000 : 2000) + phrase.length, i });
    if ((role.short || []).includes(typed)) return found.push({ role, phrase: '', exact: false, score: 500, i });
    /* still typing: every word starts a word of the role's name or of one of its titles */
    if (typed.length < 3) return null;
    const starts = [role.name, ...role.titles].some(t => { const parts = norm(t).trim().split(' '); return words.every(w => parts.some(p => p.startsWith(w))); });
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
  [4, /\b(manager)\b/], [3, /\b(senior|iii)\b/], [1, /\b(junior|entry|associate)\b/]];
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
