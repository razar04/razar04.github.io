/* The links out to Indeed and LinkedIn: right site, right job, right place, and nothing else in the address. */
const test = require('node:test'), assert = require('node:assert');
const { load } = require('./load');

const parse = link => { const u = new URL(link); return { site: u.protocol + '//' + u.host + u.pathname, ask: Object.fromEntries(u.searchParams) }; };

test('every field has its own search on both sites', () => {
  const { C } = load();
  const seen = new Set();
  for (const slug of C.SLUGS) {
    const { what, indeed, linkedin } = C.searchLinks(slug);
    assert.ok(what && !seen.has(what), `${slug}: ${what}`);
    seen.add(what);
    assert.deepStrictEqual(parse(indeed), { site: 'https://www.indeed.com/jobs', ask: { q: what, l: 'United States' } }, slug);
    assert.deepStrictEqual(parse(linkedin), { site: 'https://www.linkedin.com/jobs/search/', ask: { keywords: what, location: 'United States' } }, slug);
  }
});

test('the links follow the place chosen above the list', () => {
  const { C } = load();
  const places = (place, state) => { const x = C.searchLinks('data', place, state); return [x.where, parse(x.indeed).ask.l, parse(x.linkedin).ask.location, parse(x.linkedin).ask.f_WT]; };
  assert.deepStrictEqual(places('state', 'tx'), ['Texas', 'Texas', 'Texas, United States', undefined]);
  assert.deepStrictEqual(places('state', 'dc'), ['Washington, DC', 'Washington, DC', 'Washington, DC, United States', undefined]);
  assert.deepStrictEqual(places('remote', 'tx'), ['remote', 'Remote', 'United States', '2']);
  assert.deepStrictEqual(places('all', 'tx'), ['the US', 'United States', 'United States', undefined], 'a saved state must not narrow the US list');
  assert.deepStrictEqual(places('state', ''), ['the US', 'United States', 'United States', undefined]);
});
