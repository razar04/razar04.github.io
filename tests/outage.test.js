/* Companies with no jobs here because their hiring sites went down with iCIMS (scripts/outage.py). */
const test = require('node:test'), assert = require('node:assert'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createSearch, PYTHON } = require('./load');

const S = createSearch({ built: '2027-01-02', words: {}, split: [], buckets: [], roles: {}, skills: [], firm_files: 1024, firms: [] });
const down = { since: '2026-12-17', large: [['Charles Schwab', 'Charles Schwab Corporation'], ['PepsiCo', 'PepsiCo'], ['State Farm', 'State Farm'], ['Ulta Beauty', 'Ulta Beauty']], other: ['Costco Wholesale', 'Kimley-Horn', 'EXPRESS'] };
const name = (typed, found) => (S.downFirm(down, typed, found) || {}).name;

test('a company whose hiring site is down is known by its name', () => {
  assert.deepStrictEqual(S.downFirm(down, 'charles schwab'), { name: 'Charles Schwab', as: 'Charles Schwab Corporation', plain: 'charles schwab' });
  assert.strictEqual(name('pepsico'), 'PepsiCo');
  assert.strictEqual(name('kimley horn'), 'Kimley-Horn');
  assert.strictEqual(name('Schwab'), undefined, 'the whole name, where a company is being named');
  assert.strictEqual(name('Dell'), undefined);
});

test('beside a search by title, a part of the name will do when little was found', () => {
  assert.strictEqual(name('State Farm', 400), 'State Farm', 'a large one by its whole name, always');
  assert.strictEqual(name('Express', 90), undefined, 'a common word in titles is not taken for a company');
  assert.strictEqual(name('Express', 3), 'EXPRESS');
  assert.strictEqual(name('Ulta', 1), 'Ulta Beauty');
  assert.strictEqual(name('Costco', 45), 'Costco Wholesale');
  assert.strictEqual(name('Farm', 20), undefined, 'the middle of a name only when nothing was found');
  assert.strictEqual(name('Schwab', 0), 'Charles Schwab');
  assert.strictEqual(name('pepsi', 0), 'PepsiCo');
  assert.strictEqual(name('kiml', 0), undefined, 'for a smaller one, whole words only');
  assert.strictEqual(name('ult', 0), undefined, 'three letters say too little');
  assert.strictEqual(name('data analyst', 0), undefined);
});

test('once it is over the page says nothing of it', () => {
  assert.strictEqual(S.downFirm(undefined, 'PepsiCo', 0), null);
});

test('the list of companies is right, and empties by itself', () => {
  execFileSync(PYTHON, ['-B', path.join(__dirname, 'outage_check.py')], { stdio: 'pipe' });
});
