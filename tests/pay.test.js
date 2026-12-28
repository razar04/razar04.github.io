const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { load } = require('./load');

const { MK, read, C } = load();
const pay = read('data/pay.json');

test('every field has job titles with complete, ordered pay figures', () => {
  for (const { slug } of MK.fields) {
    assert.ok(pay.fields[slug] && pay.fields[slug].length, `${slug} has no job titles`);
    for (const code of pay.fields[slug]) {
      const row = pay.occupations[code];
      assert.ok(row, `${slug}: ${code} has no figures`);
      assert.ok(row.p25 <= row.median && row.median <= row.p75 && row.jobs > 0, `${row.name}: figures out of order`);
    }
  }
  assert.deepStrictEqual(Object.keys(pay.fields).sort(), MK.fields.map(f => f.slug).sort());
  const used = new Set(Object.values(pay.fields).flat());
  assert.deepStrictEqual(Object.keys(pay.occupations).filter(code => !used.has(code)), [], 'figures no field shows');
});

test('a field lists its most common job title first, beside all US jobs', async () => {
  assert.strictEqual(C.payFor('itops'), null, 'nothing before the file arrives');
  assert.strictEqual(await C.loadPay(), true);
  assert.strictEqual(C.payState(), 'ready');
  const d = C.payFor('itops');
  assert.deepStrictEqual(d.rows.map(r => r.jobs), d.rows.map(r => r.jobs).sort((a, b) => b - a));
  assert.strictEqual(d.all.name, 'All jobs');
  assert.strictEqual(d.year, pay.year);
  assert.strictEqual(C.payFor('nothing'), null);
});

test('typing a job title shown under a field leads to a field that shows it', () => {
  const lost = [];
  for (const [code, row] of Object.entries(pay.occupations)) {
    const homes = Object.keys(pay.fields).filter(slug => pay.fields[slug].includes(code));
    const found = C.searchFields(row.name).items.map(x => x.f.slug);
    if (!homes.includes(found[0])) lost.push(`${row.name}: ${found[0] || 'nothing'}, listed under ${homes.join(', ')}`);
  }
  assert.deepStrictEqual(lost, []);
});

test('each state has its own figures, complete and ordered, for the same year', () => {
  for (const code of Object.keys(MK.states)) {
    const state = read(`data/pay/${code}.json`);
    assert.strictEqual(state.state, code);
    assert.strictEqual(state.year, pay.year, `${code}: a different year from the national figures`);
    assert.match(state.retrieved, /^\d{4}-\d\d-\d\d$/);
    assert.ok(state.all && Object.keys(state.occupations).length >= 0.8 * Object.keys(pay.occupations).length, `${code}: too few job titles`);
    for (const [key, row] of Object.entries(state.occupations)) {
      assert.ok(pay.occupations[key], `${code}: ${key} is not a title the page shows`);
      assert.ok(row.p25 <= row.median && row.median <= row.p75, `${code} ${key}: figures out of order`);
    }
  }
});

test('a chosen state adds its figures beside the US ones, and leaves gaps as gaps', async () => {
  assert.strictEqual(C.payFor('itops', 'wy').place, '', 'US only until the state file arrives');
  assert.strictEqual(await C.loadStatePay('wy'), true);
  const d = C.payFor('itops', 'wy'), file = read('data/pay/wy.json');
  assert.strictEqual(d.place, 'Wyoming');
  assert.strictEqual(d.all.local.median, file.all.median);
  const gaps = Object.keys(pay.fields).flatMap(slug => C.payFor(slug, 'wy').rows).filter(r => r.local === null);
  assert.ok(gaps.length > 0 && gaps.every(r => r.median > 0), 'a title Wyoming lacks still has its US figure');
  assert.strictEqual(await C.loadStatePay('../app'), false, 'only real state codes are fetched');
  assert.strictEqual(C.payFor('itops', '').place, '');
});

test('pay reads to the nearest thousand, and says when BLS only gives a floor', () => {
  assert.strictEqual(C.money({ median: 135980 }, 'median'), '$136k');
  assert.strictEqual(C.money({ p75: 239200, capped: ['p75'] }, 'p75'), '$239k+');
  assert.strictEqual(C.headcount(1687890), '1.7 million');
  assert.strictEqual(C.headcount(262440), '262,000');
  assert.strictEqual(C.headcount(1510), '1,510');
  assert.strictEqual(C.headcount(90), '90');
});

test('the BLS reader keeps good replies and refuses incomplete ones', () => {
  const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  execFileSync(python, ['-I', '-B', path.join(__dirname, 'pay_check.py')], { stdio: 'pipe' });
});
