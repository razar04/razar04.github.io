/* Loads the page's own scripts in Node, so tests exercise the real code. */
const fs = require('node:fs'), path = require('node:path');

const MARKET = path.join(__dirname, '..', 'market');
const read = file => JSON.parse(fs.readFileSync(path.join(MARKET, file), 'utf8'));

global.window = global.window || {};
require(path.join(MARKET, 'roles.js'));
require(path.join(MARKET, 'search.js'));
const ROLES = window.createRoles(read('roles.json'));
/* today defaults to the day the files were built, so results don't drift */
const createSearch = (meta, today) => window.createSearch({ meta, roles: ROLES, today: today || meta.built });
const PYTHON = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');

module.exports = { MARKET, read, ROLES, createSearch, math: window.marketMath, PYTHON };
