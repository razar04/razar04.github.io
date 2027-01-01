const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { PYTHON } = require('./load');

test('an old ad given a new date is recognised, and nothing else is', () => {
  execFileSync(PYTHON, ['-B', path.join(__dirname, 'redated_check.py')], { stdio: 'pipe' });
});
