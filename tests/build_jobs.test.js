const test = require('node:test');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { PYTHON } = require('./load');

test('the job builder keeps office work, reads places and pay, and writes whole files', () => {
  execFileSync(PYTHON, ['-B', path.join(__dirname, 'build_jobs_check.py')], { stdio: 'pipe' });
});
