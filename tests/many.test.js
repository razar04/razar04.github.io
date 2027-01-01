/* Searches with several titles, places, levels, companies and needed skills, and finding a company by name. Names are made up
   except in the last test, which reads the built files. */
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { createSearch, read } = require('./load');

const META = { built: '2026-12-28', words: { fidelity: 12, manager: 9000, analyst: 9000, marketing: 900 }, split: ['manager'], buckets: [], roles: { 'product-manager': 1, 'data-analyst': 1, 'business-analyst': 1 },
  skills: ['sql', 'python', 'excel'].map(id => ({ id, name: id.toUpperCase(), group: 'x', also: [], n: 5 })), firm_files: 1024, firms: ['fi', 'jp', 'ra'] };
const S = createSearch(META);
const ad = (title, company, states, { remote = 0, level = 2, skills = [], low = 0, high = 0 } = {}) => S.ads([{ c: [company], r: [[title, 0, 'Somewhere', states, remote, 1, `https://example.com/${title}${company}${states}`, level, low, high, low ? 2 : 0, '', skills]] }], [])[0];
const list = [ad('Data Analyst', 'Acme', 'ny', { skills: [0] }), ad('Business Analyst', 'Beta', 'nj', { skills: [0, 1], level: 3 }), ad('Product Manager', 'Acme', 'ca', { level: 4 }),
  ad('Senior Data Analyst', 'Cargo', '', { remote: 1, level: 3, skills: [0, 1, 2] }), ad('Data Director', 'Beta', 'ny,nj', { level: 6 })];
const base = { where: 'all', days: 30, pay: 0, level: 'any' };
const titles = f => S.filter(list, { ...base, ...f }).map(a => a.title);

test('several places are any of them, with remote as one of the choices', () => {
  assert.deepStrictEqual(titles({ where: 'ny' }), ['Data Analyst', 'Data Director']);
  assert.deepStrictEqual(titles({ where: 'ny,nj' }), ['Data Analyst', 'Business Analyst', 'Data Director']);
  assert.deepStrictEqual(titles({ where: 'nj,remote' }), ['Business Analyst', 'Senior Data Analyst', 'Data Director']);
  assert.deepStrictEqual(titles({ where: 'ny,nj', withRemote: true }), ['Data Analyst', 'Business Analyst', 'Senior Data Analyst', 'Data Director']);
  const broad = S.plan({ kind: 'words', words: ['manager'] }, 'ny,nj,remote').files;
  assert.deepStrictEqual(broad, ['w/manager/ny.json', 'w/manager/nj.json', 'w/manager/remote.json'], 'a very broad word reads each place once');
});

test('several levels are any of them, and every needed skill has to be there', () => {
  assert.deepStrictEqual(titles({ level: 'senior,director' }), ['Business Analyst', 'Senior Data Analyst', 'Data Director']);
  assert.deepStrictEqual(titles({ level: 'manager' }), ['Product Manager']);
  assert.deepStrictEqual(titles({ skills: [0] }), ['Data Analyst', 'Business Analyst', 'Senior Data Analyst']);
  assert.deepStrictEqual(titles({ skills: [0, 1] }), ['Business Analyst', 'Senior Data Analyst'], 'SQL and Python, not either');
  assert.deepStrictEqual(titles({ skills: [0, 1, 2] }), ['Senior Data Analyst']);
});

test('several companies are any of them, and none picked means all', () => {
  assert.deepStrictEqual(titles({ companies: ['Acme', 'Cargo'] }), ['Data Analyst', 'Product Manager', 'Senior Data Analyst']);
  assert.strictEqual(titles({ companies: [] }).length, 5);
});

test('several titles count an ad that any one of them takes, and keep a rank typed in only one', () => {
  const two = S.together([S.parse('Data Analyst'), S.parse('Business Analyst')]), takes = S.counts(two, false);
  assert.deepStrictEqual(list.filter(a => takes(a.title)).map(a => a.title), ['Data Analyst', 'Business Analyst', 'Senior Data Analyst']);
  const mixed = S.together([S.parse('Senior Data Analyst'), S.parse('Business Analyst')]), some = S.counts(mixed, false);
  assert.strictEqual(mixed.level, null);
  assert.deepStrictEqual(list.filter(a => some(a.title)).map(a => a.title), ['Business Analyst', 'Senior Data Analyst'], 'plain Data Analyst was not asked for');
  assert.strictEqual(S.together([S.parse('Senior Data Analyst'), S.parse('Senior Business Analyst')]).level, 'senior');
  const one = S.parse('Data Analyst');
  assert.strictEqual(S.together([one]), one);
});

test('a company is found by its name, a near one is offered, and a job title stays a job title', () => {
  const rows = [['Fidelity', 311], ['Fidelity National Financial', 78], ['First Fidelity Bank', 9], ['JPMorgan Chase', 1700], ['JP Roofing', 4], ['Marketing', 3]];
  assert.strictEqual(S.firmNames('Fidelity'), 'c/fi.json');
  assert.strictEqual(S.firmNames('The Zebra'), null, 'no employer starts that way');
  assert.deepStrictEqual(S.findFirms(rows, 'fid').map(f => f.name), ['Fidelity', 'Fidelity National Financial', 'First Fidelity Bank']);
  assert.strictEqual(S.findFirms(rows, 'JP Morgan')[0].name, 'JPMorgan Chase');
  assert.strictEqual(S.firmTyped(rows, 'fidelity'), 'Fidelity');
  assert.strictEqual(S.firmTyped(rows, 'Marketing'), null, 'more ads are titled Marketing than that firm has');
  assert.strictEqual(S.firmTyped(rows, 'Fidelity Investments'), null);
  assert.deepStrictEqual(S.nearFirms(rows, 'Fidelity Investments').map(f => f.name), ['Fidelity', 'Fidelity National Financial']);
  assert.strictEqual(S.nearFirms(rows, 'JP Morgan')[0].name, 'JPMorgan Chase');
});

test('pay at a company needs three figures, and is the middle half of its own', () => {
  const cards = [50, 60, 70, 80, 90].map(v => ({ low: v * 1000, high: v * 1000 }));
  assert.deepStrictEqual(S.firmPay([...cards, { low: 90000, high: 0 }]), { n: 5, of: 6, p25: 60000, median: 70000, p75: 80000 });
  assert.strictEqual(S.firmPay(cards.slice(0, 2)), null);
});

const built = fs.existsSync(path.join(__dirname, '..', 'market', 'data', 'jobs', 'firms.json'));
test('every company listed opens to as many jobs as the list says', { skip: !built && 'market/data/jobs is not built' }, () => {
  const meta = read('data/jobs/meta.json'), real = createSearch(meta);
  const rows = meta.firms.filter((_, i) => i % 29 === 0).flatMap(start => read(`data/jobs/c/${start}.json`).filter((_, i) => i % 40 === 0));
  assert.ok(rows.length > 50);
  for (const [name, n] of [...read('data/jobs/firms.json').top.slice(0, 5), ...rows]) {
    const all = real.ads([read(`data/jobs/${real.firmFile(name)}`)], []);
    assert.strictEqual(real.group(real.filter(all, { ...base, companies: [name] })).length, n, name);
  }
});
