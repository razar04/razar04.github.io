const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { read, PYTHON } = require('./load');

const pay = read('data/pay.json'), states = read('data/outlook.json').states;

test('every government pay figure is complete and in order', () => {
  for (const [code, row] of Object.entries(pay.occupations)) {
    assert.ok(row.name && row.p25 <= row.median && row.median <= row.p75 && row.jobs > 0, `${code}: figures out of order`);
  }
});

test('each state has its own figures, complete and ordered, for the same year', () => {
  for (const code of Object.keys(states)) {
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

test('the BLS reader keeps good replies and refuses incomplete ones', () => {
  execFileSync(PYTHON, ['-I', '-B', path.join(__dirname, 'pay_check.py')], { stdio: 'pipe' });
});
