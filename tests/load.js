/* Loads the page's own scripts in Node, reading data from disk, so tests exercise the real code. */
const fs = require('node:fs'), path = require('node:path');

const MARKET = path.join(__dirname, '..', 'market');
const read = file => JSON.parse(fs.readFileSync(path.join(MARKET, file), 'utf8'));

/* listings: optional stand-in for data/listings/<field>.json. full: optional {path: contents} for data/all/.
   today: fixes the date so results don't drift. */
function load({ listings, today, full } = {}) {
  global.window = global.window || {};
  global.fetch = async url => (url.startsWith('data/all/') && !(full && url in full) ? { ok: false, status: 404 }
    : { ok: true, json: async () => (url.startsWith('data/all/') ? full[url] : listings ? listings(url) : read(url)) });
  require(path.join(MARKET, 'claims.js'));
  require(path.join(MARKET, 'match.js'));
  require(path.join(MARKET, 'roles.js'));
  require(path.join(MARKET, 'core.js'));
  const MK = read('data/app.json');
  const roles = read('roles.json');
  return { MK, read, ROLES: window.createRoles(roles), C: window.createCore(MK, { today: today || MK.openings.fetched.slice(0, 10), roles }) };
}

module.exports = { load, MARKET };
