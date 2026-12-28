/* The full set of jobs: how the page reads it, and the script that builds it. */
const test = require('node:test'), assert = require('node:assert'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const { load } = require('./load');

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

test('the builder keeps the right jobs and refuses a broken download', () => {
  const python = process.platform === 'win32' ? 'python' : 'python3';
  assert.match(execFileSync(python, ['-B', path.join(__dirname, 'open_jobs_check.py')], { encoding: 'utf8' }), /ok/);
});
