/* The full set of jobs: how the page reads it, and the script that builds it. */
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const { load, MARKET } = require('./load');

const ad = (company, title, place, states, date = '2026-12-27', remote = 0) => [company, title, place, states, remote, date, 2, `https://example.com/${company}/${title}/${place}`];
const rows = [ad('Acme', 'Accountant', 'Austin, TX', ['tx']), ad('Acme', 'Accountant', 'Dallas, TX', ['tx'], '2026-12-20'), ad('Zenith', 'Tax Analyst', 'Newark, NJ', ['nj'], '2026-12-26', 1)];
const full = { 'data/all/index.json': { built: '2026-12-28', jobs: 3, employers: 2, own_employers: 0, fields: { accounting: 3 } }, 'data/all/accounting.json': { rows } };

test('with the full set present the page reads it, and search matches title, employer or place', async () => {
  const { C } = load({ full, today: '2026-12-28' });
  await C.loadRoles('accounting');
  assert.strictEqual(C.full().employers, 2);
  const all = C.openings('accounting');
  assert.strictEqual(all.length, 2, 'the same title at one employer is one role');
  assert.strictEqual(C.openings('accounting'), all, 'kept, not worked out again');
  assert.strictEqual(C.openings('accounting', { place: 'state', state: 'nj' }).length, 1);
  const found = text => C.search(all, text).map(r => r.company);
  assert.deepStrictEqual(found('accountant dallas'), ['Acme'], 'another place of the same role counts');
  assert.deepStrictEqual(found('  TAX zenith '), ['Zenith']);
  assert.deepStrictEqual(found('nurse'), []);
  assert.strictEqual(found('').length, 2);
  const acme = { title: 'Accountant', company: 'Acme', others: [{ loc: 'Austin, TX', url: 'a' }, { loc: 'Reno, NV', url: 'b' }, { loc: 'Hoboken, NJ', url: 'c' }] };
  assert.strictEqual(C.placesFirst(acme, 'accountant hoboken')[0].loc, 'Hoboken, NJ');
  assert.strictEqual(C.placesFirst(acme, '')[0].loc, 'Austin, TX');
});

test('without it the page reads the employers we read ourselves', async () => {
  const { C } = load({ listings: () => ({ rows: [rows[0]] }), today: '2026-12-28' });
  await C.loadRoles('accounting');
  assert.strictEqual(C.full(), null);
  assert.strictEqual(C.openings('accounting').length, 1);
});

/* the other tests leave a locally built set alone; this one checks it, and the daily run won't publish without it */
test('the built set of jobs, where there is one, is whole', t => {
  const file = name => path.join(MARKET, 'data', name), readJson = name => JSON.parse(fs.readFileSync(file(name), 'utf8'));
  if (!fs.existsSync(file('all/index.json'))) return t.skip('not built here');
  const index = readJson('all/index.json'), states = readJson('app.json').states;
  const day = n => new Date(Date.parse(index.built) + n * 864e5).toISOString().slice(0, 10), oldest = day(-61), newest = day(1);
  const listed = fs.readdirSync(file('listings')).map(f => f.replace('.json', '')).sort();
  assert.deepStrictEqual(Object.keys(index.fields).sort(), listed, 'every field');
  let total = 0;
  for (const [slug, count] of Object.entries(index.fields)) {
    const { rows } = readJson(`all/${slug}.json`);
    assert.strictEqual(rows.length, count, `${slug}: not the number the index gives`);
    const bad = rows.find(r => !(r.length === 8 && r[1] && /^https?:\/\//.test(r[7]) && r[3].every(s => s in states) && r[5] >= oldest && r[5] <= newest));
    assert.ok(!bad, `${slug}: ${JSON.stringify(bad)}`);
    total += count;
  }
  assert.strictEqual(total, index.jobs);
});

/* a set built before there were roles has none; the page then makes do with the fields */
test('the built role lists, where there are any, are whole and match their counts', t => {
  const file = name => path.join(MARKET, 'data', name), readJson = name => JSON.parse(fs.readFileSync(file(name), 'utf8'));
  const index = fs.existsSync(file('all/index.json')) ? readJson('all/index.json') : null;
  if (!index || !index.roles) return t.skip('not built here');
  const states = readJson('app.json').states, roles = JSON.parse(fs.readFileSync(path.join(MARKET, 'roles.json'), 'utf8')).roles;
  const day = n => new Date(Date.parse(index.built) + n * 864e5).toISOString().slice(0, 10), oldest = day(-61), newest = day(0);
  assert.deepStrictEqual(Object.keys(index.roles).sort(), roles.map(r => r.id).sort(), 'every role');
  for (const [id, count] of Object.entries(index.roles)) {
    const { rows } = readJson(`all/roles/${id}.json`);
    assert.strictEqual(rows.length, count, `${id}: not the number the index gives`);
    const pay = ([low, high, unit]) => [low, high].every(v => v === 0 || (v >= 20000 && v <= 1000000)) && (!low || !high || high >= low)
      && ['', 'h', 'd', 'w', 'm'].includes(unit) && (low || high || unit === '');
    const bad = rows.find(r => !(r.length === 11 && r[1] && /^https?:\/\//.test(r[7]) && r[3].every(s => s in states) && r[5] >= oldest && r[5] <= newest
      && pay(r.slice(8))));
    assert.ok(!bad, `${id}: ${JSON.stringify(bad)}`);
    const nj = new Set(rows.filter(r => r[5] >= day(-30) && r[3].includes('nj') && r[3].length < 5).map(r => `${r[0]}|${r[1].toLowerCase()}`)).size;
    assert.strictEqual(index.role_counts[id].nj || 0, nj, `${id}: the New Jersey count`);
  }
});

test('the builder keeps the right jobs and refuses a broken download', () => {
  const python = process.platform === 'win32' ? 'python' : 'python3';
  assert.match(execFileSync(python, ['-B', path.join(__dirname, 'open_jobs_check.py')], { encoding: 'utf8' }), /ok/);
});
