/* Searching by skills: what is typed, what the skill files give, and the roles and pairs counted from them. */
const test = require('node:test');
const assert = require('node:assert');
const { createSearch } = require('./load');

const skill = (id, name, n, also = []) => ({ id, name, group: 'x', also, n });
const META = { built: '2026-12-28', days: 30, roles: {}, words: {}, split: [], buckets: [], names: {}, shard: 2,
  skills: [skill('sql', 'SQL', 900), skill('tableau', 'Tableau', 40), skill('python', 'Python', 500), skill('nodejs', 'Node.js', 30),
    skill('salesforce', 'Salesforce', 300, ['sfdc']), skill('saas', 'Sales pipeline management', 5), skill('none', 'Nothing yet', 0)] };
const S = createSearch(META);
/* title, employer, states, remote, age, level, low, high, source, unit, skills, role */
const row = (title, e, skills, role, over = {}) => [title, e, over.states || 'ny', over.remote || 0, over.age || 1, over.level ?? 2, over.low || 100000, over.high || 120000, 1, '', skills, role];
const FILE = { b: '2026-12-28', c: ['Acme', 'Beta', 'Gamma'], r: [
  row('Data Analyst', 0, [0, 1], 'data-analyst'), row('Business Analyst', 1, [1, 0, 2], 'business-analyst'),
  row('Data Analyst', 2, [1], 'data-analyst'), row('Analyst, Growth', 0, [1, 0, 4], '', { age: 9 }), row('Data Analyst', 1, [0, 1, 2], 'data-analyst', { states: 'tx' })] };

test('skills in an address are the ones that exist, each once', () => {
  assert.deepStrictEqual(S.chosenSkills('sql,tableau,sql,nothing,none'), ['sql', 'tableau']);
  assert.deepStrictEqual(S.chosenSkills(''), []);
  assert.deepStrictEqual(S.chosenSkills(undefined), []);
});

test('typing finds skills by name, spelling and word, the exact one first', () => {
  const names = (text, without) => S.findSkills(text, without).map(x => x.id);
  assert.deepStrictEqual(names('sql'), ['sql']);
  assert.deepStrictEqual(names('s')[0], 'sql', 'the commonest of those that start with it');
  assert.deepStrictEqual(names('sales'), ['salesforce', 'saas']);
  assert.deepStrictEqual(names('sfdc'), ['salesforce']);
  assert.deepStrictEqual(names('node js'), ['nodejs']);
  assert.deepStrictEqual(names('pipeline'), ['saas']);
  assert.deepStrictEqual(names('tab', ['tableau']), []);
  assert.deepStrictEqual(names('nothing'), [], 'a skill no ad asks for is not offered');
  assert.strictEqual(S.exactSkill('Tableau'), 'tableau');
  assert.strictEqual(S.exactSkill('Tab'), null);
});

test('the rarest skill’s file is read, and only ads with every skill are kept', () => {
  assert.strictEqual(S.rarest(['sql', 'tableau', 'python']), 'tableau');
  const list = S.skillAds(FILE, ['tableau', 'sql']);
  assert.deepStrictEqual(list.map(a => a.title), ['Data Analyst', 'Business Analyst', 'Analyst, Growth', 'Data Analyst']);
  assert.deepStrictEqual([list[0].company, list[0].states, list[0].age, list[0].low, list[0].role], ['Acme', ['ny'], 1, 100000, 'data-analyst']);
  assert.strictEqual(new Set(list.map(a => a.print)).size, list.length, 'each ad has a print of its own');
  /* a day later the same ad is a day older and keeps its print */
  const later = createSearch(META, '2026-12-29').skillAds(FILE, ['tableau', 'sql']);
  assert.strictEqual(later[0].age, 2);
  assert.strictEqual(later[0].print, list[0].print);
});

test('links and places come from the files of a thousand, here of two', () => {
  const list = S.skillAds(FILE, ['sql']);
  assert.deepStrictEqual(S.linkFiles('tableau', [list[0], list.at(-1)]), ['s/tableau/0.json', 's/tableau/2.json']);
  const file = from => ({ b: META.built, r: [[`https://x/${from}`, `Town ${from}`], [`https://x/${from + 1}`, `Town ${from + 1}`]] });
  S.addLinks([list[0], list.at(-1)], [['s/tableau/0.json', file(0)], ['s/tableau/2.json', file(4)]]);
  assert.deepStrictEqual([list[0].url, list[0].place, list.at(-1).url], ['https://x/0', 'Town 0', 'https://x/4']);
});

test('roles are counted by job, most first, titles with none last; pairs count what adding one would leave', () => {
  const list = S.skillAds(FILE, ['tableau']), cards = S.group(list);
  const roles = S.byRole(cards, list);
  assert.deepStrictEqual(roles.map(r => [r.id, r.jobs]), [['data-analyst', 3], ['business-analyst', 1], ['', 1]]);
  assert.strictEqual(roles[0].pay, null, 'three employers are too few to call a figure typical');
  assert.deepStrictEqual(S.paired(cards, ['tableau']).map(x => [x.id, x.jobs]), [['sql', 4], ['python', 2], ['salesforce', 1]]);
  for (const x of S.paired(cards, ['tableau'])) assert.strictEqual(S.group(S.skillAds(FILE, ['tableau', x.id])).length, x.jobs, x.id);
});

test('the filters work on skill ads as on any other', () => {
  const list = S.skillAds(FILE, ['tableau']);
  const titles = f => S.filter(list, { where: 'all', days: 30, level: 'any', ...f }).length;
  assert.strictEqual(titles({ where: 'ny' }), 4);
  assert.strictEqual(titles({ where: 'ny', days: 7 }), 3);
  assert.strictEqual(titles({ pay: 110000, floor: true }), 0);
  assert.strictEqual(titles({ pay: 110000 }), 5);
});

/* Against the real files. Skipped where they have not been built with skills. */
const fs = require('node:fs'), path = require('node:path');
const { MARKET, read } = require('./load');
const built = fs.existsSync(path.join(MARKET, 'data', 'jobs', 'meta.json')) && !!read('data/jobs/meta.json').skills;
test('skill searches against the built files give several roles, pairs and working links', { skip: !built && 'market/data/jobs has no skills' }, () => {
  const meta = read('data/jobs/meta.json'), real = createSearch(meta), load = f => read(`data/jobs/${f}`);
  /* every tracked skill can be typed by its own name, alone or beside another */
  for (const s of meta.skills.filter(x => x.n)) for (const text of [s.name, `SQL + ${s.name}`, `${s.name}, Excel`, `${s.name} and SQL`]) {
    const { found, unknown } = real.readSkills(text);
    assert.deepStrictEqual(unknown, [], text);
    assert.ok(found.includes(s.id), `${text}: ${found}`);
  }
  for (const [skills, where] of [[['sql'], 'all'], [['sql'], 'ny'], [['sql', 'tableau'], 'all'], [['sql', 'tableau'], 'ny'], [['salesforce', 'excel'], 'all']]) {
    const name = `${skills.join('+')} ${where}`, rare = real.rarest(skills), list = real.skillAds(load(`s/${rare}.json`), skills);
    const shown = real.filter(list, { where, days: 30, level: 'any' }), cards = real.group(shown);
    const roles = real.byRole(cards, shown).filter(r => r.id);
    assert.ok(roles.length >= 3, `${name}: ${roles.length} roles`);
    assert.ok(roles.some(r => r.pay && r.pay.median > 30000), `${name}: no role has typical pay`);
    assert.strictEqual(real.paired(cards, skills).length, 5, name);
    const first = real.spread(cards).slice(0, 25).flatMap(c => [c, ...c.others.slice(0, 20)]);
    real.addLinks(first, real.linkFiles(rare, first).map(f => [f, load(f)]));
    for (const a of first) assert.ok(/^https?:\/\//.test(a.url) && a.place && a.title && a.company, `${name}: ${a.title} ${a.url}`);
    for (let i = 1; i < list.length; i++) assert.ok(list[i - 1].age <= list[i].age, `${name}: out of date order`);
  }
});

test('several skills typed as one are each read, and an unknown one is named', () => {
  const meta = { ...META, skills: [...META.skills, skill('cpp', 'C++', 20), skill('agile', 'Agile & Scrum', 25, ['scrum'])] }, s = createSearch(meta);
  const found = text => s.readSkills(text).found;
  for (const text of ['SQL + Tableau', 'sql, tableau', 'SQL and Tableau', 'sql & tableau', 'sql+tableau', 'sql tableau', 'SQL; Tableau']) assert.deepStrictEqual(found(text), ['sql', 'tableau'], text);
  assert.deepStrictEqual(found('C++'), ['cpp']);
  assert.deepStrictEqual(found('C++ + SQL'), ['cpp', 'sql']);
  assert.deepStrictEqual(found('Agile & Scrum'), ['agile']);
  assert.deepStrictEqual(found('SQL + Agile & Scrum + Tableau'), ['sql', 'agile', 'tableau']);
  assert.deepStrictEqual(found('Agile and Scrum and SQL'), ['agile', 'sql']);
  assert.deepStrictEqual(found('sql, sql'), ['sql']);
  assert.deepStrictEqual(s.readSkills('sql + basketweaving'), { found: ['sql'], unknown: ['basketweaving'] });
  /* a part that only resembles a skill is asked about, never swapped for it */
  assert.deepStrictEqual(s.readSkills('SQL + C'), { found: ['sql'], unknown: ['C'] });
  assert.deepStrictEqual(s.readSkills('tabl'), { found: [], unknown: ['tabl'] });
  assert.deepStrictEqual(found('SQL +'), ['sql']);
  assert.deepStrictEqual(s.readSkills('zzzz'), { found: [], unknown: ['zzzz'] });
});
