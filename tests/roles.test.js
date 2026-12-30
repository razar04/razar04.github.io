/* Which titles belong to which role, and which role someone means by what they type. */
const test = require('node:test'), assert = require('node:assert'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const { ROLES, read, PYTHON } = require('./load');
const cases = require('./roles.cases.json');

test('the role list points only at roles, fields and pay codes that exist', () => {
  const data = read('roles.json').roles, ids = data.map(r => r.id), fields = Object.keys(read('data/outlook.json').sectors), pay = read('data/pay.json').occupations;
  assert.strictEqual(new Set(ids).size, ids.length, 'no id twice');
  for (const r of data) {
    assert.ok(fields.includes(r.field), `${r.id}: field`);
    assert.ok(r.pay.length && r.pay.every(c => c in pay), `${r.id}: pay`);
    assert.ok(r.related.every(x => ids.includes(x) && x !== r.id), `${r.id}: related`);
    assert.ok(r.titles.every(t => t === ROLES.norm(t).trim()), `${r.id}: a title phrase that is not in the normal spelling could never match`);
    assert.ok((r.not || []).every(t => t === ROLES.norm(t).trim()), `${r.id}: an exclusion in the wrong spelling`);
  }
  /* the roles the owner named */
  for (const id of ['product-manager', 'product-analyst', 'business-operations', 'program-manager', 'chief-of-staff', 'strategy-operations', 'revenue-operations', 'sales-operations', 'marketing-operations', 'fpa', 'customer-success', 'hr-business-partner', 'legal-operations']) assert.ok(ids.includes(id), id);
  for (const id of ['program-manager', 'chief-of-staff', 'strategy-operations', 'operations-manager']) assert.ok(ROLES.by['business-operations'].related.includes(id), `business operations offers ${id}`);
});

test('a job title goes to the right roles, the same in the page and in the build', () => {
  const ids = title => ROLES.list.filter(r => ROLES.belongs(r.id, title)).map(r => r.id);
  for (const [title, want] of cases.titles) assert.deepStrictEqual(ids(title).sort(), [...want].sort(), title);
  const script = 'import json,sys; sys.path.insert(0, sys.argv[1]); import roles; print(json.dumps([sorted(roles.matches(t)) for t, _ in json.load(sys.stdin)["titles"]]))';
  const out = JSON.parse(execFileSync(PYTHON, ['-B', '-c', script, path.join(__dirname, '..', 'scripts')], { input: JSON.stringify(cases), encoding: 'utf8' }));
  cases.titles.forEach(([title, want], i) => assert.deepStrictEqual(out[i], [...want].sort(), `build: ${title}`));
});

test('what someone types finds their role, with the seniority they gave', () => {
  for (const [query, id, rank] of cases.queries) {
    const got = ROLES.clear(query);
    assert.strictEqual(got && got.id, id, query);
    if (id) assert.strictEqual(ROLES.rankOf(query, id), rank, `${query}: seniority`);
  }
  const first = q => ROLES.find(q).map(x => x.role.id);
  assert.deepStrictEqual(first('pm').sort(), ['product-manager', 'program-manager', 'project-manager'], 'too vague to choose for them');
  assert.ok(first('prod').includes('product-manager') && first('prod').includes('product-analyst'), 'suggests while still typing');
  assert.deepStrictEqual(first(''), []);
});
