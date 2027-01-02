const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { PYTHON } = require('./load');

test('ads with no posting date come from large employers only, and their age is not made up', () => {
  execFileSync(PYTHON, ['-B', path.join(__dirname, 'undated_check.py')], { stdio: 'pipe' });
});
