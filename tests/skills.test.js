const test = require('node:test');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { PYTHON } = require('./load');

test('skills are tagged only where the ad’s words show them', () => {
  execFileSync(PYTHON, ['-B', path.join(__dirname, 'skills_check.py')], { stdio: 'pipe' });
});
