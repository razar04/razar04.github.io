const test = require('node:test');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

test('collector keeps every ad it can show and counts repeats once', () => {
  const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  execFileSync(python, ['-I', '-B', path.join(__dirname, 'pipeline_check.py')], { stdio: 'pipe' });
});
