/* Which titles belong to which role, and which role someone means by what they type. */
const test = require('node:test'), assert = require('node:assert'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const { load } = require('./load');
const cases = require('./roles.cases.json');

const { ROLES, read } = load();

test('the role list points only at roles, fields and pay codes that exist', () => {
  const data = read('roles.json').roles, ids = data.map(r => r.id), fields = read('data/app.json').fields.map(f => f.slug), pay = read('data/pay.json').occupations;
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
  const python = process.platform === 'win32' ? 'python' : 'python3';
  const script = 'import json,sys; sys.path.insert(0, sys.argv[1]); import roles; print(json.dumps([sorted(roles.matches(t)) for t, _ in json.load(sys.stdin)["titles"]]))';
  const out = JSON.parse(execFileSync(python, ['-B', '-c', script, path.join(__dirname, '..', 'scripts')], { input: JSON.stringify(cases), encoding: 'utf8' }));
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

/* how the page reads a role list */
const ad = (company, title, states, date, level, low = 0, high = 0, remote = 0) => [company, title, states.join(', ').toUpperCase(), states, remote, date, level, `https://example.com/${encodeURIComponent(company + title)}`, low, high];
const roleRows = [ad('A', 'Product Manager', ['nj'], '2026-12-27', 2, 100000, 140000), ad('B', 'Senior Product Manager', ['nj'], '2026-12-26', 3),
  ad('C', 'Product Manager', ['nj'], '2026-12-25', 4, 150000, 170000), ad('D', 'Director of Product', ['ny'], '2026-12-24', 6, 200000, 200000)];
const index = { built: '2026-12-28', jobs: 1, employers: 1, own_employers: 0, fields: { pm: 2 }, roles: { 'product-manager': 4 }, role_counts: { 'product-manager': { all: 4, nj: 3, ny: 1 } } };
const full = { 'data/all/index.json': index, 'data/all/roles/product-manager.json': { rows: roleRows } };

test('a role has its own job list, with the pay each ad states', async () => {
  const { C } = load({ full, today: '2026-12-28' });
  assert.ok(await C.loadRoles('role:product-manager'));
  const list = C.openings('role:product-manager', { place: 'state', state: 'nj' });
  assert.deepStrictEqual(list.map(r => r.company), ['A', 'B', 'C']);
  assert.deepStrictEqual(list[0].pay, [100000, 140000]);
  assert.strictEqual(list[1].pay, null);
  assert.deepStrictEqual(C.nearLevel(list, 4).map(r => r.company), ['C', 'B', 'A'], 'the level typed comes first, then the nearest');
  assert.strictEqual(C.nearLevel(list, null), list);
});

test('without role lists, a role takes the titles that belong from its field', async () => {
  const old = { 'data/all/index.json': { ...index, roles: undefined, role_counts: undefined }, 'data/all/pm.json': { rows: [ad('E', 'Program Manager', ['nj'], '2026-12-27', 2).slice(0, 8), ad('F', 'Product Manager', ['nj'], '2026-12-27', 2).slice(0, 8)] } };
  const { C } = load({ full: old, today: '2026-12-28' });
  assert.ok(await C.loadRoles('role:product-manager'));
  assert.deepStrictEqual(C.openings('role:product-manager').map(r => [r.company, r.pay]), [['F', null]]);
});

test('a typical posted pay needs five ads that state one', () => {
  const { C } = load();
  const list = pays => pays.map(p => ({ pay: p ? [p, p] : null }));
  assert.deepStrictEqual(C.postedPay(list([100000, 0, 120000])), { n: 2, of: 3, converted: false });
  const got = C.postedPay(list([100000, 110000, 120000, 130000, 140000, 0]));
  assert.deepStrictEqual(got, { n: 5, of: 6, converted: false, p25: 110000, median: 120000, p75: 130000 });
  assert.strictEqual(C.postedPay([{ pay: [100000, 0] }, { pay: [0, 90000] }]).n, 0, 'one end is not a figure to average');
  assert.strictEqual(C.postedPay([{ pay: [104000, 124800], unit: 'h' }]).converted, true);
  assert.strictEqual(C.payRange([100400, 140000]), '$100k\u2013$140k');
  assert.strictEqual(C.payRange([90000, 90000]), '$90k');
});

test('links, government pay and the checklist speak of the role searched, and no field is written in', async () => {
  const { C } = load({ full, today: '2026-12-28' });
  const q = (link, key) => new URL(link).searchParams.get(key);
  assert.strictEqual(q(C.searchLinks('role:product-manager').indeed, 'q'), 'Product Manager');
  assert.strictEqual(q(C.searchLinks('role:fpa').indeed, 'q'), 'FP&A');
  assert.strictEqual(q(C.searchLinks('role:business-operations', 'state', 'nj', 'Senior Manager, Business Operations').linkedin, 'keywords'), 'Senior Manager, Business Operations');
  assert.strictEqual(C.searchLinks('data').what, 'data analytics', 'the field, not one job in it');
  assert.ok(C.SLUGS.every(x => C.searchLinks(x).what));
  await C.loadPay();
  assert.deepStrictEqual(C.payFor('role:product-manager').rows.map(r => r.name).sort(), ['Marketing managers', 'Project management specialists']);
  assert.strictEqual(C.payFor('role:product-manager').note, '');
  await C.loadRoles('role:product-manager');
  const steps = C.actions('pm', { role: 'product-manager', state: 'nj' });
  assert.deepStrictEqual(steps.find(a => a.id === 'titles').go[0], { label: 'Product Analyst', want: { view: 'product-analyst' } });
  assert.match(steps.find(a => a.id === 'referral').copy, /exploring Product Manager roles/);
});

test('each ad\u2019s pay is shown in the unit it used, and one end stays one end', () => {
  const { C } = load();
  const says = (pay, unit) => C.statedPay({ pay, unit });
  assert.strictEqual(says([100000, 140000], ''), '$100k\u2013$140k a year, as posted');
  assert.strictEqual(says([100000, 0], ''), 'From $100k a year, as posted');
  assert.strictEqual(says([0, 90000], ''), 'Up to $90k a year, as posted');
  assert.strictEqual(says([62400, 72800], 'h'), '$30\u2013$35 an hour, as posted');
  assert.strictEqual(says([38480, 38480], 'h'), '$18.50 an hour, as posted');
  assert.strictEqual(says([60000, 72000], 'm'), '$5,000\u2013$6,000 a month, as posted');
  assert.strictEqual(says(null, ''), '');
});

test('a role is picked by typing its own name', () => {
  const { ROLES } = load();
  for (const r of ROLES.list) assert.strictEqual((ROLES.clear(r.name) || {}).id, r.id, r.name);
});

test('the page knows when a role list is only made do from a field', async () => {
  const { C } = load({ full, today: '2026-12-28' });
  assert.strictEqual(C.wholeList('data'), true);
  await C.loadRoles('role:product-manager');
  assert.strictEqual(C.wholeList('role:product-manager'), true);
  assert.strictEqual(load().C.wholeList('role:product-manager'), false);
});
