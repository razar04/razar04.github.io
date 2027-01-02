/* What a search means (market/search.js), and the built job files where there are any. */
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const { MARKET, read, createSearch, math, PYTHON, ROLES } = require('./load');
const cases = require('./search.cases.json');

const META = { built: '2026-12-28', words: { manager: 80000, sales: 31000, engineer: 46000, architect: 3000, planner: 900 },
  split: ['engineer', 'manager', 'sales'], buckets: ['ho'], days: 30, roles: { 'product-manager': 3400 } };
const S = createSearch(META);

/* a row as scripts/build_jobs.py writes it */
const row = (title, employer, { place = 'Newark, NJ', states = 'nj', remote = 0, age = 1, level = 2, low = 0, high = 0, source = low || high ? 1 : 0, url } = {}) =>
  [title, employer, place, states, remote, age, url || `https://example.com/${encodeURIComponent(`${title}-${employer}-${place}-${age}`)}`, level, low, high, source, ''];
const file = (...rows) => {
  const c = [...new Set(rows.map(r => r[1]))];
  return { c, r: rows.map(r => [r[0], c.indexOf(r[1]), ...r.slice(2)]) };
};
const ads = (...rows) => S.ads([file(...rows)], []);

test('the page and the build split a title into the same words', () => {
  const titles = cases.map(c => c[0]);
  for (const [title, want] of cases) assert.deepStrictEqual(S.words(title), want, title);
  const script = 'import json,sys; sys.path.insert(0, sys.argv[1]); import words; print(json.dumps([words.words(t) for t in json.load(sys.stdin)]))';
  const out = JSON.parse(execFileSync(PYTHON, ['-B', '-c', script, path.join(__dirname, '..', 'scripts')], { input: JSON.stringify(titles), encoding: 'utf8' }));
  assert.deepStrictEqual(out, cases.map(c => c[1]));
});

test('any title has a plan: its role, its rarest word, or a bucket of rare words', () => {
  const plan = (q, w = 'all') => S.plan(S.parse(q), w);
  assert.deepStrictEqual(plan('Product Manager').files, ['r/product-manager.json']);
  assert.deepStrictEqual(plan('Healthcare Product Manager').need, ['healthcare'], 'an extra word narrows the role');
  assert.deepStrictEqual(plan('Planner Architect').files, ['w/planner.json'], 'the rarer word has the smaller file');
  assert.deepStrictEqual(plan('Horologist').files, ['w/_/ho.json']);
  assert.deepStrictEqual(plan('Zyzzyva').files, [], 'a word no ad has asks for no file');
  assert.deepStrictEqual(plan('Zyzzyva Manager'), { files: [], need: ['zyzzyva', 'manager'], dropped: ['zyzzyva'], partial: false }, 'and is never dropped from the search');
  for (const odd of ['constructor', 'toString', '__proto__ manager', 'hasOwnProperty']) assert.doesNotThrow(() => plan(odd), odd);
});

test('a level typed narrows to that level, and an abbreviation with several meanings asks which', () => {
  const level = q => S.parse(q).level;
  assert.strictEqual(level('Senior Manager of Business Operations'), 'manager');
  assert.strictEqual(level('Senior Product Manager'), 'senior');
  assert.strictEqual(level('Product Manager'), null);
  assert.strictEqual(level('Chief of Staff'), null);
  assert.strictEqual(level('Staff Accountant'), null);
  assert.strictEqual(level('Director of Marketing'), 'director');
  const pm = createSearch({ ...META, roles: { 'product-manager': 1, 'project-manager': 1, 'program-manager': 1 } }).parse('PM');
  assert.strictEqual(pm.ambiguous, true);
  assert.strictEqual(pm.choices.length, 3);
});

test('only an obvious spelling slip is corrected unasked', () => {
  const T = createSearch({ ...META, words: { project: 5000, manager: 80000, urologist: 600, hydrologist: 200 } });
  assert.strictEqual(T.respell('Project Mangaer'), 'project manager');
  assert.strictEqual(T.obvious('Project Mangaer', 'project manager'), true);
  assert.strictEqual(T.obvious('Horologist', T.respell('Horologist')), false, 'a rare job is not turned into another');
});

test('very common words are cut by state, and two of them have a file of their own', () => {
  const plan = (q, w) => S.plan(S.parse(q), w);
  assert.deepStrictEqual(plan('Manager', 'all'), { files: ['w/manager/summary.json'], need: ['manager'], dropped: [], partial: true });
  assert.deepStrictEqual(plan('Manager', 'ny').files, ['w/manager/ny.json', 'w/manager/remote.json']);
  assert.strictEqual(plan('Manager', 'ny').summary, 'w/manager/summary.json', 'the map counts every state');
  for (const where of ['all', 'ny', 'remote']) {
    const got = plan('Sales Manager', where);
    assert.deepStrictEqual(got.files, ['w/manager/and_sales.json'], where);
    assert.strictEqual(got.partial, false, 'never a sample of one word passed off as both');
  }
});

test('one employer and title is one card, listing every state it names', () => {
  const list = ads(row('Product Manager', 'Acme', { states: 'il', place: 'Chicago, IL', age: 0 }), row('Product Manager', 'Acme', { states: 'ny', place: 'New York, NY', age: 3, remote: 1 }),
    row('Product Manager', 'Bolt', { age: 2 }));
  const cards = S.group(list);
  assert.strictEqual(cards.length, 2);
  assert.deepStrictEqual(cards[0].states.sort(), ['il', 'ny']);
  assert.strictEqual(cards[0].remote, true);
  assert.strictEqual(cards[0].others.length, 1);
  assert.deepStrictEqual(S.byState(cards), { il: 1, ny: 1, nj: 1 });
  assert.strictEqual(list[0].states.length, 1, 'the ads themselves are left as they were');
});

test('no employer fills a day, and dates stay in order', () => {
  const rows = Array.from({ length: 6 }, (_, i) => row(`Analyst ${i}x`, 'Flood', { age: 0 }));
  const cards = S.spread(S.group(ads(...rows, row('Analyst', 'Other', { age: 0 }), row('Analyst', 'Older', { age: 1 }))));
  assert.deepStrictEqual(cards.map(c => c.company), ['Flood', 'Flood', 'Flood', 'Other', 'Flood', 'Flood', 'Flood', 'Older']);
});

test('filters: state, age, pay, level and remote', () => {
  const list = ads(row('Analyst', 'A', { low: 150000, high: 180000 }), row('Analyst', 'B', { age: 9 }), row('Analyst', 'C', { low: 90000, high: 120000 }),
    row('Analyst Intern', 'D', { level: 0 }), row('Analyst', 'E', { states: '', remote: 1, place: 'Remote, US' }), row('Analyst', 'F', { states: 'tx' }));
  const names = f => S.filter(list, { where: 'all', days: 30, level: 'any', ...f }).map(a => a.company).sort().join('');
  assert.strictEqual(names({}), 'ABCEF', 'internships are left out unless asked for');
  assert.strictEqual(names({ level: 'intern' }), 'D');
  assert.strictEqual(names({ days: 7 }), 'ACEF');
  assert.strictEqual(names({ pay: 140000 }), 'A', 'an ad with no pay listed is not assumed to pay enough');
  assert.strictEqual(names({ pay: 140000, unlisted: true }), 'ABEF');
  assert.strictEqual(names({ where: 'nj' }), 'ABC');
  assert.strictEqual(names({ where: 'nj', withRemote: true }), 'ABCE');
  assert.strictEqual(names({ where: 'remote' }), 'E');
  assert.strictEqual(names({ pay: 100000 }), 'AC', 'a range that reaches the figure');
  assert.strictEqual(names({ pay: 100000, floor: true }), 'A', 'or one that starts there');
});

test('typical pay counts each employer once and needs five of them', () => {
  const copies = Array.from({ length: 8 }, (_, i) => row(`Analyst ${i}`, 'Spam', { low: 70000, high: 200000 }));
  const others = [['B', 100000], ['C', 110000], ['D', 120000], ['E', 130000]].map(([c, v]) => row('Analyst', c, { low: v, high: v }));
  const got = S.payStats(ads(...copies, ...others));
  assert.strictEqual(got.employers, 5);
  assert.strictEqual(got.median, 120000);
  assert.strictEqual(S.payStats(ads(...copies, ...others.slice(0, 3))), null);
  assert.strictEqual(S.payStats(ads(...copies, ...others.slice(0, 3), row('Analyst', 'F', { low: 90000 }))), null, '"from $90k" is not a salary');
});

test('an ad read from two files counts once, and ages as the files get older', () => {
  const one = file(row('Analyst', 'A', { age: 2 }));
  const late = createSearch(META, '2026-12-31').ads([one, one], []);
  assert.strictEqual(late.length, 1);
  assert.strictEqual(late[0].age, 5);
});

test('each kind of title reads its market figures from a sensible field', () => {
  const sector = q => S.sectorFor(S.parse(q));
  assert.deepStrictEqual(sector('Solutions Architect'), { slug: 'itsys', close: true });
  assert.deepStrictEqual(sector('Business Operations Manager'), { slug: 'pm', close: false, also: 'mgmt' });
  assert.deepStrictEqual(sector('Product Manager'), { slug: 'pm', close: false, also: 'software' });
  assert.strictEqual(sector('Supply Chain Planner').slug, 'logistics');
  assert.strictEqual(sector('Product Analyst').slug, 'data');
  assert.strictEqual(sector('Sales Manager').slug, 'sales');
  assert.strictEqual(sector('Horologist'), null, 'no field is better than a wrong one');
});

test('an ad with no posting date is never new, and its order and its print hold from one day to the next', () => {
  const undated = (title, employer, age) => { const r = row(title, employer, { age, url: `https://example.com/${title}` }); r.push([], 0, -1); return r; };
  const rows = [row('Data Analyst', 'Acme', { age: 3 }), row('Data Analyst II', 'Beta', { age: 20 }), undated('Data Analyst', 'Google', -1), undated('Senior Data Analyst', 'Google', 2)];
  const list = ads(...rows), of = (who, title) => list.find(a => a.company === who && a.title === title);
  const unknown = of('Google', 'Data Analyst'), seen = of('Google', 'Senior Data Analyst');
  assert.deepStrictEqual([unknown.undated, unknown.posted, unknown.before, unknown.age], [true, -1, 0, 30]);
  assert.deepStrictEqual([seen.undated, seen.posted, seen.age], [true, 2, 2], 'one first seen two days ago is counted from then');
  assert.ok(!of('Acme', 'Data Analyst').undated);
  const filters = days => ({ where: 'all', days, pay: 0, level: 'any' });
  assert.strictEqual(S.filter(list, filters(30)).length, 4);
  assert.deepStrictEqual(S.filter(list, filters(7)).map(a => a.company).sort(), ['Acme', 'Google'], 'fewer days leave out an ad whose age is not known');
  assert.ok(!S.postedSince('2026-12-20')(unknown) && S.postedSince('2026-12-20')(seen));
  const best = S.bestOrder(S.group(list), S.parse('Data Analyst')).map(c => `${c.company} ${c.posted}`);
  assert.deepStrictEqual(best, ['Google 2', 'Acme 3', 'Google -1', 'Beta 20'], 'after two weeks of dated ads and before the older ones');
  const late = createSearch({ ...META, days: 30 }, '2026-12-31').ads([file(...rows)], []).find(a => a.title === 'Data Analyst' && a.company === 'Google');
  assert.deepStrictEqual([late.posted, late.age, late.print], [-1, 30, unknown.print], 'the same when the files are some days old');
});

test('changes since earlier dates', () => {
  const flat = Array(200).fill(100), rise = [...Array(196).fill(100), 120, 120, 120, 120];
  assert.strictEqual(math.since(flat, 52), 0);
  assert.ok(Math.abs(math.since(rise, 52) - 20) < 1e-9);
  assert.strictEqual(math.since([1, 2, 3], 52), null, 'the series is not that long');
  assert.strictEqual(math.changes(flat).length, 6);
  assert.strictEqual(math.phrase(2), 'about the same as');
  assert.strictEqual(math.phrase(-12.4), 'down 12% from');
});

test('no wrapper carries an attribute the page treats as a button', () => {
  /* one click listener takes the nearest of these; on a wrapper it redrew the page on every tap, taking the cursor out of any box */
  const app = fs.readFileSync(path.join(MARKET, 'app.js'), 'utf8');
  const acted = [...app.match(/closest\('(\[data-[^']+)'\)/)[1].matchAll(/data-([a-z]+)/g)].map(m => m[1]);
  assert.ok(acted.includes('tab') && acted.includes('set'));
  for (const name of acted) assert.doesNotMatch(app, new RegExp(`\\.dataset\\.${name}\\s*=[^=]`), `a script sets data-${name}`);
});

test('a title close to the typed one ranks above the other titles a role takes in', () => {
  const rank = (query, title) => S.closeness({ query, extra: [], role: ROLES.clear(query) })(title);
  assert.strictEqual(rank('Product Analyst', 'Senior Product Analyst'), 0);
  assert.strictEqual(rank('Product Analyst', 'Data Scientist, Product'), 2);
  assert.strictEqual(rank('Senior Manager, Business Operations', 'Sr. Manager, Business Operations'), 0);
  assert.strictEqual(rank('Senior Manager, Business Operations', 'Business Operations Manager'), 1);
  assert.strictEqual(rank('Product Owner', 'Product Owner'), 0);
  assert.strictEqual(rank('Product Owner', 'Product Manager'), 2);                     // same role, not what was typed
  assert.strictEqual(rank('Senior Product Owner', 'Product Owner'), 1);
  assert.strictEqual(rank('Senior Product Owner', 'Senior Product Manager'), 2);
  assert.strictEqual(rank('Chief of Staff', 'Chief of Staff, Sales'), 0);
});

test('a role’s own name asks for the role and no extra words', () => {
  const all = createSearch({ ...META, roles: Object.fromEntries(ROLES.list.map(r => [r.id, 100])) });
  for (const r of ROLES.list) {
    const got = all.parse(r.name);
    if (got.kind === 'role') assert.deepStrictEqual([got.role.id, got.extra], [r.id, []], r.name);
  }
});

test('the headline counts the titles that say what was typed; broader ones are separate', () => {
  const all = createSearch({ ...META, roles: Object.fromEntries(ROLES.list.map(r => [r.id, 100])) });
  const counted = (query, title, picked = false) => all.counts(all.parse(query), picked)(title);
  assert.ok(counted('Scrum Master', 'Senior Scrum Master'));
  assert.ok(!counted('Scrum Master', 'Project Manager'), 'the same role is not the same title');
  assert.ok(counted('Technical Writer', 'Sr. Technical Writer') && !counted('Technical Writer', 'Copywriter'));
  assert.ok(counted('Product Analyst', 'Analyst, Product Analytics') && !counted('Product Analyst', 'Data Scientist, Product'));
  assert.ok(counted('Senior Product Manager', 'Sr. Product Manager') && !counted('Senior Product Manager', 'Product Manager'));
  assert.ok(counted('Senior Product Manager', 'Product Manager', true), 'a level picked from the list stands in for the word');
  assert.ok(!counted('Associate Product Manager', 'Product Manager'), '"associate" is part of what was asked for');
  assert.ok(counted('FP&A', 'Financial Planning & Analysis Lead') && counted('HR Business Partner', 'Senior HRBP'));
  assert.ok(counted('Recruiter', 'Talent Acquisition Partner') && counted('Software Engineer', 'Software Developer II'));
  assert.ok(counted('Writing & Content', 'Copywriter'), 'a role’s own name asks for the whole role');
  assert.ok(counted('Business Operations', 'BizOps Associate') && !counted('Operations Manager', 'Director of Operations'));
});

test('a range that only reaches the figure is left out until asked for, and no figure is no pay', () => {
  const list = ads(row('Analyst', 'A', { low: 121000, high: 145000 }), row('Analyst', 'B', { low: 150000, high: 160000 }), row('Analyst', 'C', { source: 3 }));
  const names = f => S.filter(list, { where: 'all', days: 30, level: 'any', pay: 140000, ...f }).map(a => a.company).sort().join('');
  assert.strictEqual(names({ floor: true }), 'B');
  assert.strictEqual(names({ floor: false }), 'AB');
  assert.strictEqual(names({ floor: true, unlisted: true }), 'BC', 'a visa notice gives no pay to compare');
});

test('the runway spends the benefit while it lasts, then savings alone', () => {
  const close = (got, want) => assert.ok(Math.abs(got - want) < 0.01, `${got} is not ${want}`);
  close(math.runway({ spend: 2000, benefit: 500, weeks: 2 }), 0.5);                      // two weeks of benefit, no savings
  close(math.runway({ savings: 30000, severance: 12000, spend: 4500, benefit: 450, weeks: 26 }), 11.93);
  close(math.runway({ savings: 3000, spend: 3000 }), 1);
  close(math.runway({ spend: 3000, benefit: 300, weeks: 26 }), 0);                        // the benefit does not cover it
  close(math.runway({ savings: 30000, severance: 12000, spend: 4500, health: 700, benefit: 450, weeks: 26 }), 10.33);
  close(math.runway({ savings: 30000, severance: 12000, spend: 4500, benefit: 450, weeks: 26, taxed: true }), 11.62);
  close(math.runway({ savings: 1e9, spend: 1 }), 120);
});

test('the runway holds in the hard cases, and says when the money runs out', () => {
  const near = (got, want) => assert.ok(Math.abs(got - want) < 0.05, `${got} is not ${want}`);
  const ui = { benefit: 450, weeks: 26, taxed: true };
  near(math.runway({ savings: 3000, spend: 4500, ...ui }), 1.08);       // benefit not yet paid is not money in hand
  near(math.runway({ savings: 30000, severance: 12000, spend: 4500, health: 700, ...ui }), 10.06);
  assert.strictEqual(math.runway({ spend: 4500, ...ui }), 0);
  near(math.runway({ savings: 10000, spend: 1500, ...ui }), 13.53);     // the benefit covers everything while it lasts
  assert.strictEqual(math.runway({ savings: 5000 }), null, 'no spending, no figure');
  assert.strictEqual(math.runway({ savings: 5000, spend: 0 }), null);
  assert.strictEqual(math.runsOut(10.1, '2026-12-30'), '2027-11');
});

/* Five kinds of worker against the real files. Skipped where the files have not been built. */
const built = fs.existsSync(path.join(MARKET, 'data', 'jobs', 'meta.json'));
test('five searches against the built files give whole, ordered results', { skip: !built && 'market/data/jobs is not built' }, () => {
  const meta = read('data/jobs/meta.json'), real = createSearch(meta), outlook = read('data/outlook.json');
  const load = f => read(`data/jobs/${f}`);                    // a file the plan asks for and is not there is a failure
  for (const [query, where] of [['Product Manager', 'ny'], ['Senior Manager Business Operations', 'tx'], ['Product Analyst', 'ca'], ['Solutions Architect', 'wa'],
    ['Supply Chain Planner', 'oh'], ['Implementation Consultant', 'all'], ['Sales Manager', 'all']]) {
    const parsed = real.parse(query), plan = real.plan(parsed, where), list = real.ads(plan.files.map(load), plan.need);
    assert.ok(list.length, `${query}: nothing at all`);
    assert.ok(!plan.partial, query);
    for (const [i, a] of list.entries()) {
      assert.ok(/^https?:\/\//.test(a.url), `${query}: ${a.url}`);
      assert.ok(a.title && a.company && a.place, `${query}: blank field`);
      assert.ok(!/\d{3}|\||\(/.test(a.place.replace(/ \+\d+ more$/, '')), `${query}: raw location "${a.place}"`);
      assert.ok(a.states.every(s => s in outlook.states), `${query}: state ${a.states}`);
      assert.ok(a.age >= 0 && a.age <= meta.days + 1 && (!i || list[i - 1].age <= a.age), `${query}: out of date order`);
    }
    const rich = real.filter(list, { where, days: 30, level: 'any', pay: 140000 });
    assert.ok(rich.every(a => (a.high || a.low) >= 140000), `${query}: pay filter`);
    assert.ok(real.filter(list, { where, days: 30, level: 'any' }).every(a => a.level !== 0), `${query}: internships`);
  }
});

test('short forms and long forms of a job find each other', () => {
  const T = createSearch({ ...META, words: { analyst: 9000 }, split: [], roles: { 'business-development': 1, 'product-marketing': 1, 'program-manager': 1, 'risk-compliance': 1 } });
  const counted = q => { const takes = T.counts(T.parse(q), false); return title => takes(title); };
  for (const title of ['SDR', 'BDR, Mid-Market', 'Sales Development Representative', 'Business Development Representative (BDR/SDR)']) {
    assert.ok(counted('SDR')(title), title);
    assert.ok(counted('BDR')(title), title);
    assert.ok(counted('Sales Development Representative')(title), title);
  }
  assert.ok(!counted('SDR')('Director, Business Development'));
  assert.ok(counted('Business Development')('Business Development Representative'), 'the longer words still say it');
  assert.ok(counted('PMM')('Product Marketing Manager, Growth'));
  assert.ok(counted('TPM')('Senior Technical Program Manager'));
  assert.ok(counted('GRC Analyst')('Governance, Risk and Compliance Analyst'));
  assert.deepStrictEqual(T.parse('Mergers and Acquisitions Analyst').words, ['m&a', 'analyst']);
  assert.ok(counted('M&A Analyst')('Mergers & Acquisitions Analyst'));
});

test('a developer and an engineer of the same language are one job', () => {
  for (const typed of ['C++ Developer', 'C++ Engineer']) {
    const says = S.counts(S.parse(typed), false);
    for (const title of ['Senior C++ Software Engineer', 'C++ Developer', 'Software Engineer 2 (C/C++)']) assert.ok(says(title), `${typed}: ${title}`);
    assert.ok(!says('Java Developer'), typed);
  }
});

test('a remote job open to many states is offered only in those, and counted in none', () => {
  const [wide] = S.ads([{ c: ['Acme'], r: [['Analyst', 0, 'Remote · 9 states', 'az,ca,co,ct,de,fl,ga,hi,ia', 2, 1, 'https://x.test/1', 2, 0, 0, 0, '']] }], []);
  assert.deepStrictEqual([wide.states, wide.remote], [[], true]);
  const seen = (where, withRemote) => S.filter([wide], { where, days: 30, pay: 0, floor: true, level: 'any', company: '', withRemote }).length;
  assert.deepStrictEqual([seen('ca', true), seen('ca', false), seen('tx', true), seen('all', false), seen('remote', false)], [1, 0, 0, 1, 1]);
});

test('look-alikes: a course number is not C#, a federal Title IV is no rank, a sales rep is an SDR', () => {
  assert.ok(!S.words('Case Coordinator PC# 145').includes('csharp'));
  assert.ok(S.words('Senior C# Developer').includes('csharp'));
  assert.strictEqual(S.parse('Title IV Specialist').level, null);
  assert.ok(!S.counts(S.parse('Title IV Specialist'), false)('Title Specialist'));
  assert.deepStrictEqual(S.parse('Sales Development Rep').extra, []);
});

test('rank words that name the job stay in it, and a numeral sets the level', () => {
  const got = q => { const p = S.parse(q); return [p.level, p.core]; };
  assert.deepStrictEqual(got('Principal Engineer'), [null, 'Principal Engineer']);
  assert.deepStrictEqual(got('Senior Principal Engineer'), ['senior', 'Principal Engineer']);
  assert.strictEqual(S.parse('Product Analyst II').level, 'mid');
  assert.strictEqual(S.parse('Accountant I').level, 'early');
  assert.strictEqual(S.parse('Solutions Architect III').level, 'senior');
  assert.strictEqual(S.parse('Product Manager IV').level, 'senior');
  assert.ok(!S.counts(S.parse('Lead Generation Manager'), false)('US Market Lead, Demand Generation Manager'), 'the two words apart are another job');
  assert.ok(S.counts(S.parse('Lead Generation Manager'), false)('Lead Gen Manager'));
});
