/* The search box: the two agreed test profiles, honest "no fit" answers, and what Enter is allowed to pick. */
const test = require('node:test'), assert = require('node:assert');
const { load } = require('./load');

const { C } = load();
const look = (title, duties) => {
  const r = C.searchFields(title, duties);
  return { fit: r.fit, items: r.items, slugs: r.items.slice(0, 3).map(i => i.f.slug), clear: r.items[0] && r.items[0].strong ? r.items[0].f.slug : null };
};

test('profile A: an operations manager in a chief of staff team gets several honest options', () => {
  const r = look('Senior Manager, Business Operations', 'Supports a Chief of Staff organization; corporate events, internship programs, executive support, cross-functional coordination, strategic initiatives.');
  assert.strictEqual(r.slugs[0], 'pm', r.slugs.join());
  assert.ok(r.slugs.includes('mgmt') && r.slugs.includes('admin'), r.slugs.join());
  assert.strictEqual(r.clear, null, 'no single field clearly describes this job');
  assert.ok(r.items.slice(0, 3).every(i => i.why), 'every suggestion says why');
  assert.match(r.items[0].why, /Your title says .business operations.; you mentioned /, 'the reason quotes the title and the description in their own words');
  assert.ok(look('Senior Manager, Business Operations').slugs.length >= 2, 'the title alone gives options too');
});

test('profile B: a senior data analyst is a clear match', () => {
  const r = look('Senior Data Analyst');
  assert.strictEqual(r.clear, 'data');
  assert.strictEqual(r.fit, 'good');
});

test('work outside the 20 fields gets no suggestion', () => {
  for (const title of ['Registered Nurse', 'High School Teacher', 'Truck Driver', 'Line Cook', 'zzzz']) {
    const r = look(title);
    assert.strictEqual(r.fit, 'none', title);
    assert.strictEqual(r.items.length, 0, `${title}: ${r.slugs}`);
  }
});

test('words that only point towards a field are never called a clear match', () => {
  for (const title of ['Product Manager', 'Business Analyst', 'Systems Engineer', 'Marketing Analyst', 'Consultant', 'Coordinator', 'Operations Manager', 'Manager']) {
    const r = look(title);
    assert.strictEqual(r.clear, null, `${title}: ${r.clear}`);
    assert.ok(r.items.length, title);
  }
});

test('duties settle a title that two kinds of work share', () => {
  const r = look('Systems Engineer', 'I patch Windows servers and troubleshoot network outages.');
  assert.strictEqual(r.slugs[0], 'itops', r.slugs.join());
  assert.strictEqual(look('Business Developer').slugs[0], 'sales');
});

test('a familiar word inside a different job is not a clear match', () => {
  /* found by the independent review of the first version */
  for (const title of ['Real Estate Developer', 'Curriculum Developer', 'Document Controller', 'Physical Security Analyst', 'Training Content Developer',
    'CNC Programmer', 'Air Traffic Controller', 'Inventory Controller', 'Video Game Producer',
    'Retail Front End Manager', 'Retail Front End Supervisor', 'Retail Front End Associate', 'Retail Front End Clerk',
    'Developer, Real Estate', 'Developer, Curriculum', 'Training Developer', 'Front End Clerk',
    'Application Engineer, Industrial Pumps', 'Application Engineer, HVAC']) {
    assert.strictEqual(look(title).clear, null, title);
  }
  assert.strictEqual(look('Real Estate Developer').items.length, 0);
  assert.strictEqual(look('Physical Security Analyst').items.length, 0);
  assert.strictEqual(look('Document Controller').slugs[0], 'admin');
});

test('who a job supports does not become the job', () => {
  for (const title of ['Executive Assistant to VP of Sales', 'Executive Assistant to the Director of Marketing']) assert.strictEqual(look(title).slugs[0], 'admin', title);
});

test('ordinary titles with team names or level words are still clear', () => {
  for (const [title, slug] of [['Software Engineer, Payments', 'software'], ['Senior Product Marketing Manager', 'marketing'], ['Lead Data Analyst (Growth)', 'data'],
    ['Corporate Recruiter', 'hr'], ['Staff Accountant II', 'accounting'], ['Regional Sales Manager', 'sales'], ['Front End Developer', 'software'],
    ['Senior Recruiter - Remote (US)', 'hr'], ['Tax Accountant', 'accounting'], ['Content Writer', 'media']]) assert.strictEqual(look(title).clear, slug, title);
});

test('the words about the work outrank words like manager or coordinator', () => {
  for (const [title, slug] of [['Marketing Operations Manager', 'marketing'], ['Social Media Coordinator', 'marketing'], ['Sales Operations Coordinator', 'sales'],
    ['Service Desk Analyst', 'itops'], ['Investor Relations Manager', 'finance'], ['Loan Processor', 'finance']]) assert.strictEqual(look(title).slugs[0], slug, title);
});

test('field names, part of a name and an empty box all still work', () => {
  assert.strictEqual(look('').items.length, 20);
  for (const f of C.MK.fields) assert.ok(C.searchFields(f.name).items.some(i => i.f.slug === f.slug), f.name);
  assert.ok(look('civ').slugs.includes('civeng'));
  assert.ok(look('proj').slugs.includes('pm'));
  assert.ok(look('accounta').slugs.includes('accounting'), 'a half-typed word still finds its field');
  assert.strictEqual(look('accounta').clear, null, 'but half a word is not a clear match');
});
