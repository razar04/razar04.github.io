const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { PYTHON } = require('./load');

test('ads read on several processors come out as on one', () => {
  execFileSync(PYTHON, ['-B', path.join(__dirname, 'reading_check.py')], { stdio: 'pipe' });
});
