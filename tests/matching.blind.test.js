/* Cases written by a separate Codex session that never saw the website code, frozen before the matcher existed.
   A case with a fitting field passes if one is in the first three. A "none" case passes only if nothing is suggested. */
const test = require('node:test'), assert = require('node:assert');
const { load } = require('./load');
const cases = require('./matching.cases.json');

test('blind cases: at least 80% handled, with confident wrong answers counted separately', t => {
  const { C } = load();
  const rows = cases.map(c => {
    const r = C.searchFields(c.title, c.duties || '');
    const top = r.items.slice(0, 3).map(i => i.f.slug), first = r.items[0];
    const pass = c.kind === 'none' ? r.fit === 'none' && !r.items.some(i => i.suggested) : top.some(s => c.acceptable.includes(s));
    const serious = Boolean(first && first.strong && !c.acceptable.includes(first.f.slug));
    return { c, top, pass, serious, clear: Boolean(first && first.strong) };
  });
  const count = (kind, f) => rows.filter(x => (!kind || x.c.kind === kind) && f(x)).length;
  for (const kind of ['clear', 'ambiguous', 'none']) t.diagnostic(`${kind}: ${count(kind, x => x.pass)} of ${count(kind, () => true)}`);
  t.diagnostic(`all: ${count(null, x => x.pass)} of ${rows.length}; confident wrong: ${count(null, x => x.serious)}`);
  for (const x of rows.filter(x => !x.pass || x.serious)) {
    t.diagnostic(`${x.serious ? 'CONFIDENT WRONG' : 'miss'} [${x.c.id} ${x.c.kind}] "${x.c.title}" ${x.c.duties ? `(${x.c.duties}) ` : ''}got ${x.top.join(',') || 'nothing'}${x.clear ? ' (clear)' : ''}; wanted ${x.c.acceptable.join(',') || 'none'}`);
  }
  assert.ok(count(null, x => x.pass) >= 0.8 * rows.length, `only ${count(null, x => x.pass)} of ${rows.length}`);
  assert.strictEqual(count(null, x => x.serious), 0, 'a confident wrong answer came back');
});
