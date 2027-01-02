/* Seniority read out of a title, short lists filled with related jobs, broad skill tags, staffing firms, job families,
   typed money and the weekly reminder. Employer names here are made up. */
const test = require('node:test'), assert = require('node:assert'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const { ROLES, createSearch, read, PYTHON } = require('./load');

const META = { built: '2026-12-28', words: { marketing: 9000, treasury: 300 }, split: [], buckets: [],
  roles: { 'business-operations': 1, 'product-manager': 1, 'product-analyst': 1, 'program-manager': 1, accountant: 1, 'chief-of-staff': 1 } };
const S = createSearch(META);
const row = (title, employer, level, age = 1) => [title, employer, 'Newark, NJ', 'nj', 0, age, `https://example.com/${encodeURIComponent(title + employer)}`, level, 0, 0, 0, ''];
const ads = (...rows) => {
  const c = [...new Set(rows.map(r => r[1]))];
  return S.ads([{ c, r: rows.map(r => [r[0], c.indexOf(r[1]), ...r.slice(2)]) }], []);
};

test('the rank typed in front of a title sets the level, and the job is searched without it', () => {
  const got = q => { const p = S.parse(q); return [p.level, p.core, p.role ? p.role.id : p.words.join(' ')]; };
  assert.deepStrictEqual(got('Senior Manager, Business Operations'), ['manager', 'Business Operations', 'business-operations']);
  assert.deepStrictEqual(got('Senior Manager Business Operations'), ['manager', 'Business Operations', 'business-operations']);
  assert.deepStrictEqual(got('Sr. Product Analyst'), ['senior', 'Product Analyst', 'product-analyst']);
  assert.deepStrictEqual(got('Director of Product'), ['director', 'Product', 'product-manager']);
  assert.deepStrictEqual(got('VP Marketing'), [null, 'VP Marketing', 'vice president marketing'], 'a vice president is no one level');
  assert.deepStrictEqual(got('Vice President'), [null, 'Vice President', 'vice president']);
  assert.deepStrictEqual(got('Senior Manager of Treasury'), ['manager', 'Treasury', 'treasury']);
  assert.deepStrictEqual(got('Associate Director, Marketing'), ['director', 'Marketing', 'marketing']);
  /* here the word is part of the job's name */
  assert.deepStrictEqual(got('Chief of Staff'), [null, 'Chief of Staff', 'chief-of-staff']);
  assert.deepStrictEqual(got('Staff Accountant'), [null, 'Staff Accountant', 'accountant']);
  assert.deepStrictEqual(got('Product Manager'), [null, 'Product Manager', 'product-manager']);
  assert.strictEqual(S.levelOf('', S.parse('Sr. Product Analyst')), 'senior');
  assert.strictEqual(S.levelOf('any', S.parse('Sr. Product Analyst')), 'any', 'a level picked from the list wins');
  assert.strictEqual(S.levelOf('', S.parse('Product Manager')), 'any');
});

test('a short list takes the nearest other jobs, each saying why, and keeps the other filters', () => {
  const parsed = S.parse('Senior Manager, Business Operations');
  const own = ads(row('Senior Manager, Business Operations', 'Acme', 4), row('Manager, Business Operations', 'Beta', 4),
    row('Director, Business Operations', 'Gamma', 6), row('Business Operations Analyst', 'Delta', 2, 40));
  const near = [{ name: 'Program Manager', ads: ads(row('Program Manager, Operations', 'Echo', 4), row('Senior Program Manager', 'Foxtrot', 3)) }];
  const filters = { where: 'nj', days: 30, level: 'manager' };
  const have = S.group(S.filter(own, filters)).filter(c => S.closeness(parsed)(c.title) === 0);
  assert.deepStrictEqual(have.map(c => c.company), ['Acme']);
  const out = S.related(parsed, have, own, near, filters, true);
  /* the manager level holds first; other levels follow, marked apart, only because that leaves too few */
  assert.deepStrictEqual(out.map(x => [x.card.company, x.why, !!x.other]), [['Beta', 'Close title', false], ['Echo', 'Program Manager', false],
    ['Gamma', 'Other level', true], ['Foxtrot', 'Program Manager · other level', true]]);
  const held = S.related(parsed, have, own, near, filters, false);
  assert.deepStrictEqual(held.map(x => x.card.company), ['Beta', 'Echo'], 'a level picked from the list holds');
  const many = [{ name: 'Program Manager', ads: ads(...Array.from({ length: 12 }, (_, i) => row(`Program Manager ${i}`, `Co ${i}`, 4)), row('Senior Program Manager', 'Foxtrot', 3)) }];
  assert.ok(!S.related(parsed, have, own, many, filters, true).some(x => x.other), 'enough at the level: no other levels');
});

test('a broad tag is not suggested beside a tool that is one kind of it', () => {
  const skill = id => ({ id, name: id, group: 'x', also: [], n: 9 });
  const T = createSearch({ ...META, skills: ['sql', 'tableau', 'data-visualization', 'business-intelligence', 'python', 'crm', 'salesforce'].map(skill) });
  const cards = [{ skills: [0, 1, 2, 3, 4, 5, 6], others: [] }];
  assert.deepStrictEqual(T.paired(cards, ['sql', 'tableau'], 9).map(x => x.id), ['python', 'crm', 'salesforce']);
  assert.deepStrictEqual(T.paired(cards, ['sql'], 9).map(x => x.id), ['tableau', 'data-visualization', 'business-intelligence', 'python', 'crm', 'salesforce']);
  assert.ok(!T.paired(cards, ['salesforce'], 9).some(x => x.id === 'crm'));
});

test('a rank word that is part of the job stays with the job', () => {
  const got = q => { const p = S.parse(q); return [p.level, p.core]; };
  assert.deepStrictEqual(got('Staff Attorney'), [null, 'Staff Attorney']);
  assert.deepStrictEqual(got('Senior Staff Accountant'), ['senior', 'Staff Accountant']);
  assert.deepStrictEqual(got('Lead Generation Specialist'), [null, 'Lead Generation Specialist']);
  assert.deepStrictEqual(got('Senior Living Advisor'), [null, 'Senior Living Advisor']);
  assert.deepStrictEqual(got('Senior Staff Engineer'), ['lead', 'Engineer']);
  const counted = (q, title) => S.counts(S.parse(q), true)(title);
  assert.strictEqual(counted('Senior Staff Accountant', 'Staff Accountant II'), true);
  assert.strictEqual(counted('Senior Staff Accountant', 'Senior Revenue Accountant'), false);
  assert.strictEqual(counted('Staff Attorney', 'Associate Attorney'), false);
});

const python = (script, input) => JSON.parse(execFileSync(PYTHON, ['-B', '-X', 'utf8', '-c', `import json,sys; sys.path.insert(0, sys.argv[1]); ${script}`,
  path.join(__dirname, '..', 'scripts')], { input: JSON.stringify(input), encoding: 'utf8' }));

test('a skill ad is matched to its title ad, and postings that look alike carry a code from their link', () => {
  const T = createSearch({ ...META, skills: [{ id: 'sql', name: 'SQL', group: 'x', also: [], n: 1 }] });
  const title = T.ads([{ c: ['Acme'], r: [['Data Analyst', 0, 'New York, NY', 'ny', 0, 4, 'https://example.com/a', 2, 0, 0, 0, '']] }], [])[0];
  const [plain, coded] = T.skillAds({ c: ['Acme'], r: [['Data Analyst', 0, 'ny', 0, 4, 2, 0, 0, 0, '', [0], 'data-analyst'],
    ['Data Analyst', 0, 'ca', 0, 4, 2, 0, 0, 0, '', [0], 'data-analyst', 'abc']] }, ['sql']);
  assert.deepStrictEqual([plain.print, plain.code, coded.code], [title.print, '', 'abc']);
  const links = ['https://example.com/jobs/1', 'https://example.com/jobs/2', 'https://example.com/é-🙂?x=1'];
  assert.deepStrictEqual(python('import build_jobs; print(json.dumps([build_jobs.stamp(u) for u in json.load(sys.stdin)]))', links), links.map(T.stamp));
  /* two postings alike in employer, title, states and day: both rows carry a code; a third, alone, does not */
  const rows = python(`import build_jobs, datetime, types
ads = [types.SimpleNamespace(title='Data Analyst', company='Acme', states=(s,), remote=False, age=4, level=2, low=0, high=0, source=0, unit='', only=(), skills=(0,), team=0, first=0, years=0, towns=(), url='https://example.com/' + n, place=p)
       for n, s, p in json.load(sys.stdin)]
files = {}; build_jobs.skill_files(ads, datetime.date(2026, 12, 28), {'Data Analyst': []}, files)
print(json.dumps(next(v['r'] for k, v in files.items() if k.count('/') == 1)))`, [['1', 'ca', 'Santa Rosa'], ['2', 'ca', 'Remote'], ['3', 'ny', 'Albany']]);
  assert.deepStrictEqual(rows.map(r => r.slice(12)), [[T.stamp('https://example.com/1')], [T.stamp('https://example.com/2')], []]);
});

test('two postings whose links give the same short code stay two postings', () => {
  const [u, v] = ['https://example.com/jobs/919849', 'https://example.com/jobs/1050824'];
  assert.strictEqual(S.stamp(u), S.stamp(v));
  const one = { url: u, code: S.stamp(u), print: 'Acme|Ecommerce Developer|wa|10', title: 'Ecommerce Developer', company: 'Acme' };
  const two = { url: v, code: S.stamp(v), print: 'Beta|Principal Engineer|co|12', title: 'Principal Engineer', company: 'Beta' };
  const unread = a => ({ ...a, url: undefined });            // a skill search before it has read the link
  const hidden = new Set(S.hideKeys(one));
  assert.ok([one, unread(one)].every(a => S.isHiddenAd(hidden, a)));
  assert.ok([two, unread(two)].every(a => !S.isHiddenAd(hidden, a)));
  assert.ok(S.sameAd(one, one) && S.sameAd(one, unread(one)));
  assert.ok(!S.sameAd(one, two) && !S.sameAd(one, unread(two)));
  assert.ok(!S.sameAd({ ...one, print: undefined }, unread(two)));      // a record kept before prints were
  /* hidden from a skill search before its link was read, and met again with it */
  assert.ok(S.isHiddenAd(new Set(S.hideKeys(unread(one))), one));
  assert.ok(!S.isHiddenAd(new Set(S.hideKeys(unread(one))), two));
  /* hiding the second of two look-alikes keeps the first one's record, so each can be shown again on its own */
  const twins = ['1', '2'].map(n => ({ url: `https://example.com/${n}`, print: 'Acme|Senior Staff Accountant|fl|9' }));
  const [first, second] = twins.map(a => ({ url: a.url, ids: S.hideKeys(a) }));
  assert.ok(first.ids.some(id => second.ids.includes(id)));          // they do share a mark
  const both = [...second.ids, ...first.ids.filter(id => !second.ids.includes(id))];
  const records = S.hiddenAfter([first], second.ids, both, second);
  assert.deepStrictEqual(records, [second, first]);
  const left = both.filter(id => !second.ids.includes(id));
  assert.deepStrictEqual(S.hiddenAfter(records, second.ids, left), [first]);
  assert.ok(S.isHiddenAd(new Set(left), twins[0]) && !S.isHiddenAd(new Set(left), twins[1]));
  /* a card that has taken in a posting hidden before replaces that posting's record */
  assert.deepStrictEqual(S.hiddenAfter([first], both, both, { ids: both }), [{ ids: both }]);
});

test('a rank word that is part of the job does not set the level in the collector either', () => {
  const titles = ['Staff Accountant', 'Junior Staff Accountant', 'Senior Staff Accountant', 'Staff Attorney', 'Lead Generation Specialist', 'Senior Living Advisor', 'Staff Software Engineer', 'Chief of Staff'];
  assert.deepStrictEqual(python('import listings; print(json.dumps([listings.level(t) for t in json.load(sys.stdin)]))', titles), [7, 1, 3, 7, 7, 7, 5, 6]);       // 7: the title does not say
});

test('staffing and recruiting firms are known by a word in the name, or by name', () => {
  for (const name of ['Acme Staffing', 'Acme Talent Solutions Partners', 'Acme Recruiting LLC', 'Acme Executive Search', 'Robert Half', 'Aerotek']) assert.strictEqual(S.isAgency(name), true, name);
  for (const name of ['Acme', 'Acme Health Network (Nursing Recruiting)', 'Acme Campus Recruiting', 'Acme Employment Solutions', 'Hays Electrical Services', 'Acme Talent']) assert.strictEqual(S.isAgency(name), false, name);
  const list = ads(row('Product Manager', 'Acme Staffing', 2), row('Product Manager', 'Beta', 2));
  assert.deepStrictEqual(S.filter(list, { where: 'all', days: 30, level: 'any', noAgencies: true }).map(a => a.company), ['Beta']);
});

test('a title in no role is put in a family by its words, the same in the page and the build', () => {
  const data = read('roles.json'), fields = Object.keys(read('data/outlook.json').sectors);
  for (const f of data.families) {
    const role = data.roles.find(r => r.id === f.id);
    assert.ok(role || (f.name && fields.includes(f.field) && f.id.startsWith('f-')), f.id);
    assert.ok(ROLES.by[f.id], `${f.id}: the page can name it`);
  }
  assert.ok(!ROLES.list.some(r => r.id.startsWith('f-')), 'a family is never what a title search finds');
  const titles = [['Senior Analyst, Advanced Analytics', 'f-analytics'], ['Associate Director, Market Risk', 'risk-compliance'], ['Senior Analyst, Pricing', 'f-finance'],
    ['Data Analyst', 'data-analyst'], ['Manager, Decision Science', 'data-scientist'], ['Wizard', ''], ['Data Entry Clerk', ''],
    ['Contract Administrator', 'f-legal'], ['Benefits Administrator', 'f-people'], ['Data Center Technician', ''], ['Software Sales Specialist', 'f-sales']];
  const script = 'import json,sys; sys.path.insert(0, sys.argv[1]); import roles; print(json.dumps([roles.primary(t) for t in json.load(sys.stdin)]))';
  const out = JSON.parse(execFileSync(PYTHON, ['-B', '-c', script, path.join(__dirname, '..', 'scripts')], { input: JSON.stringify(titles.map(t => t[0])), encoding: 'utf8' }));
  assert.deepStrictEqual(out, titles.map(t => t[1]));
});

test('typed money keeps its meaning with or without commas', () => {
  const T = window.pageTools;
  for (const [text, want] of [['30000', 30000], ['30,000', 30000], ['$30,000', 30000], ['30k', 30000], ['1.5k', 1500], ['0', 0], ['', ''], ['abc', ''], ['-5', '']]) assert.strictEqual(T.readMoney(text), want, text);
  assert.strictEqual(T.commas(30000), '30,000');
  assert.strictEqual(T.commas(''), '');
});

test('the weekly reminder is a calendar file holding the search’s address', () => {
  const url = 'https://example.com/market/?q=product+manager&w=ny&d=7&p=120000&l=senior';
  const out = window.pageTools.reminder({ title: 'Product Manager · NY, past 7 days', url, now: new Date(2026, 11, 30, 15, 0) });
  const lines = out.split('\r\n');
  assert.strictEqual(lines[0], 'BEGIN:VCALENDAR');
  assert.strictEqual(lines.at(-2), 'END:VCALENDAR');
  assert.ok(lines.every(l => Buffer.byteLength(l) <= 75), 'long lines are folded');
  const whole = out.replace(/\r\n /g, '');
  assert.ok(whole.includes('DTSTART:20270106T090000\r\n'), 'a week on, at nine');
  assert.ok(whole.includes('RRULE:FREQ=WEEKLY\r\n'));
  assert.ok(whole.includes(`URL:${url}\r\n`));
  assert.ok(whole.includes('SUMMARY:Check new jobs: Product Manager · NY\\, past 7 days\r\n'), 'commas are escaped');
});

test('audit and compliance titles are not program management, and a search that types the word still looks for them', () => {
  const s = createSearch({ ...META, words: { compliance: 500, program: 900, manager: 9000, audit: 200 } });
  assert.strictEqual(s.parse('Program Manager').role.id, 'program-manager');
  for (const typed of ['Compliance Program Manager', 'Audit Program Manager', 'Senior Manager, Program Audit']) {
    const parsed = s.parse(typed);
    assert.strictEqual(parsed.kind, 'words', typed);
    assert.ok(parsed.words.includes(typed.includes('Audit') ? 'audit' : 'compliance'), typed);
  }
});

test('business operations offers strategy and operations roles before program managers', () => {
  const order = ROLES.by['business-operations'].related;
  for (const id of ['strategy-operations', 'operations-manager']) assert.ok(order.indexOf(id) < order.indexOf('program-manager'), id);
});

test('a skill search puts its biggest role groups and titles naming a skill first among jobs of the same stretch', () => {
  const skill = (id, name) => ({ id, name, group: 'x', also: [], n: 10 });
  const s = createSearch({ ...META, skills: [skill('sql', 'SQL'), skill('typescript', 'TypeScript'), skill('go', 'Go')] });
  const card = (title, age, role = '', company = title) => ({ title, age, role, company });
  const order = (cards, ids = ['sql']) => s.skillOrder(cards, ids, new Set(['data-analyst'])).map(c => c.title);
  /* the same stretch: the core role and the title naming the skill pass a newer job that only mentions it */
  assert.deepStrictEqual(order([card('Liquidity Manager', 0), card('Data Analyst', 2, 'data-analyst'), card('SQL Developer', 1, 'software-engineer'), card('Royalty Accountant', 1, 'accountant')]),
    ['SQL Developer', 'Data Analyst', 'Liquidity Manager', 'Royalty Accountant']);
  /* an older stretch never passes a newer one */
  assert.deepStrictEqual(order([card('Liquidity Manager', 1), card('Data Analyst', 5, 'data-analyst')]), ['Liquidity Manager', 'Data Analyst']);
  /* one or two letters are too often something else */
  assert.deepStrictEqual(order([card('Office Lead', 0), card('Engineer (TS/SCI)', 1), card('Go-to-Market Lead', 1)], ['typescript', 'go']), ['Office Lead', 'Engineer (TS/SCI)', 'Go-to-Market Lead']);
});

test('highest pay goes by the middle of the range with unpriced ads last, and newest goes by date', () => {
  const card = (name, age, low, high) => ({ company: name, age, low, high });
  const list = [card('none', 0, 0, 0), card('low', 1, 90000, 110000), card('wide', 2, 100000, 200000), card('top', 3, 160000, 180000), card('from', 4, 120000, 0)];
  assert.deepStrictEqual(S.arrange(list, 'pay').map(c => c.company), ['top', 'wide', 'from', 'low', 'none']);
  assert.deepStrictEqual(S.arrange([...list].reverse(), 'new').map(c => c.age), [0, 1, 2, 3, 4]);
});

test('jobs new since a week ago are the jobs of the last 7 days', () => {
  const list = ads(...[0, 1, 6, 7, 8, 20].map((age, i) => row(`Product Manager ${i}`, `Co ${i}`, 2, age)));
  const since = '2026-12-21';                                   // seven days before the day the files were built
  assert.deepStrictEqual(list.filter(S.postedSince(since)).map(a => a.age), S.filter(list, { where: 'all', days: 7, level: 'any' }).map(a => a.age));
  assert.deepStrictEqual(list.filter(S.postedSince(since)).map(a => a.age), [0, 1, 6, 7]);
  assert.deepStrictEqual(list.filter(S.postedSince(META.built)).map(a => a.age), [0], 'the day of the last look counts');
  assert.deepStrictEqual(list.filter(S.postedSince(undefined)), [], 'a search never looked at before has nothing new');
});

test('a title says hybrid only where the word is plainly about where the work is done', () => {
  const way = (title, remote = false) => S.workMode({ title, remote });
  for (const title of ['Project Architect (Hybrid)', 'Senior Underwriter - Hybrid', 'Senior Underwriter - Hybrid in Hunt Valley, MD', 'Business Analyst - Hybrid Columbus, OH',
    'Claims Examiner (Remote or Hybrid)', 'Engineer III (Hybrid, Sunnyvale)', 'Auto Claims Adjuster Hybrid - Plano']) assert.strictEqual(way(title), 'Hybrid', title);
  for (const title of ['Hybrid Cloud Engineer', 'Platform Lead (Hybrid Cloud)', 'Pharmaceutical Hybrid Account Manager', 'Product Manager, Cloud & Hybrid Offerings', 'Hybrid Multi-Cloud Architect',
    'Hybrid Electric Vehicle Engineer']) assert.strictEqual(way(title), '', title);
  assert.strictEqual(way('Product Manager', true), 'Remote');
  assert.strictEqual(way('Product Manager - Hybrid', true), 'Remote or hybrid', 'the flag and the title disagree: both are said');
});

test('a skill card names the searched skills first, then up to two more, four at most', () => {
  const skill = id => ({ id, name: id, group: 'x', also: [], n: 9 });
  const T = createSearch({ ...META, skills: ['sql', 'tableau', 'data-visualization', 'python', 'excel', 'r'].map(skill) });
  const cards = [{ skills: [0, 1, 2, 3, 4, 5] }, { skills: [0, 4] }, { skills: [0, 4] }, { skills: [0, 3] }];
  const often = T.skillTally(cards), names = (card, ids) => T.preview(card, ids, often).map(x => x.name);
  assert.deepStrictEqual(names(cards[0], ['sql', 'tableau']), ['sql', 'tableau', 'excel', 'python'], 'commonest among the results first, no broad tag beside its tool');
  assert.deepStrictEqual(names(cards[1], ['sql']), ['sql', 'excel']);
  assert.deepStrictEqual(names(cards[0], ['sql', 'tableau', 'python', 'r']), ['sql', 'tableau', 'python', 'r']);
  assert.deepStrictEqual(T.preview(cards[1], ['sql'], often).map(x => x.searched), [true, false]);
});

/* The publish step runs the tests on the files it is about to publish: if a failed rebuild brought back older files,
   this stops the publish and leaves the site as it is. */
const built = require('node:path').join(__dirname, '..', 'market', 'data', 'jobs', 'meta.json');
test('the built role files hold no title that the role now keeps out', { skip: !require('node:fs').existsSync(built) }, () => {
  for (const role of ROLES.list.filter(r => r.notJob)) {
    const held = read(`data/jobs/r/${role.id}.json`).r.map(r => r[0]).filter(title => role.notJob.some(word => ROLES.norm(title).includes(` ${word} `)));
    assert.deepStrictEqual(held.slice(0, 5), [], `${held.length} in ${role.id}`);
  }
});

test('a vice president at a big bank is a middle rank, and everywhere else is still a director or above', () => {
  const cases = [['Java Engineer, Vice President', 'JPMorgan Chase', 3], ['Data Lead, Vice President', 'MUFG', 5], ['Group Manager - Vice President', 'Citi', 4],
    ['Assistant Vice President, Credit Risk', 'State Street', 3], ['Product Manager, VP', 'Barclays', 3], ['Vice President, Audit', 'Morgan Stanley (Private)', 3],
    ['Senior Vice President, Risk', 'Citi', 6], ['Vice President, Head of Sales', 'BlackRock', 6], ['Executive Director', 'JPMorgan Chase', 6], ['Chief Investment Office Controller, Vice President', 'JPMorgan Chase', 3],
    ['Vice President, Marketing', 'Humana', 6], ['Vice President, Lending', 'Citizens Bank', 6], ['Data Analyst', 'Citi', 7],
    ['Assistant Vice President, Underwriting', 'Acme Insurance', 3], ['Assistant Vice President, Advancement', 'State University', 6], ['Senior Vice President, Product Manager', 'Citi', 3], ['Senior Vice President, Director of Engineering', 'Citi', 6],
    ['Vice President, Software Engineer', 'TD', 3], ['Vice President, Sales', 'TD Synnex', 6],
    ['Executive Assistant, Office of the Assistant Vice President for Development', 'State University', 7], ['Vice President, Office of the Chief Risk Officer', 'Humana', 6], ['Assistant Vice President, Casualty', 'Arch Capital Group Ltd', 3]];
  const got = python('import listings; print(json.dumps([listings.level(t, c) for t, c, _ in json.load(sys.stdin)]))', cases);
  assert.deepStrictEqual(got, cases.map(c => c[2]));
});

test('typing "Vice President" finds every one, at any level, and never their assistants', () => {
  const list = ads(row('Vice President, Marketing', 'Citi', 3), row('VP Marketing', 'Humana', 6), row('AVP, Marketing Operations', 'State Street', 2), row('Senior Marketing Analyst', 'Citi', 3),
    row('Executive Assistant to the Vice President, Marketing', 'Humana', 2), row('Director of Marketing', 'Acme', 6));
  const found = (q, level) => { const p = S.parse(q), takes = S.counts(p, !!level); return S.filter(list, { where: 'all', days: 30, pay: 0, level: level || S.levelOf('', p) }).filter(a => takes(a.title)).map(a => a.title); };
  assert.deepStrictEqual(found('Vice President'), ['Vice President, Marketing', 'VP Marketing', 'AVP, Marketing Operations']);
  assert.deepStrictEqual(found('VP Marketing'), ['Vice President, Marketing', 'VP Marketing', 'AVP, Marketing Operations']);
  assert.deepStrictEqual(found('AVP Marketing'), ['AVP, Marketing Operations']);
  assert.deepStrictEqual(S.words('VP, Sales'), S.words('Vice President, Sales'));
  assert.deepStrictEqual(found('VP Marketing', 'director'), ['VP Marketing', 'Director of Marketing'], 'a level picked from the list stands in for the rank');
  assert.ok(found('Director of Marketing').every(t => !/Assistant/.test(t)));
  assert.strictEqual(S.closeness(S.parse('Executive Assistant to the Vice President'))('Executive Assistant to the Vice President, Marketing'), 0, 'unless an assistant was asked for');
});

test('an ad manages people, or has no direct reports, only when its own words say so', () => {
  const cases = [['You will lead a team of 5 engineers.', 1], ['Lead, coach, and develop a team of accounting staff.', 1], ['Hire, train and coach staff.', 1], ['This role will have direct reports.', 1],
    ['Supervisory Responsibilities: This position supervises up to 25 employees.', 1], ['Conducts annual performance reviews.', 1],
    ['This is an individual contributor role.', 2], ['The role has no direct reports.', 2], ['SUPERVISORY RESPONSIBILITIES: None', 2], ['This job has no supervisory responsibilities.', 2],
    ['5+ years of experience managing a team of analysts.', 0], ['Lead a cross-functional team of partners.', 0], ['We hire and develop great people.', 0], ['We are building a team of kind people.', 0],
    ['May supervise junior staff.', 0], ["If you're ready to grow, lead and make a difference, come join our team.", 0], ['Acme recruits, hires, trains and promotes all personnel without regard to race.', 0], ['Works in a group or as an individual contributor.', 0], ['Supervisory responsibility: 0-5 Direct Reports', 1], ['You will work with a great team.', 0], ['Hold regular meetings with direct reports of the CEO.', 0], ['Experience in a leadership role with or without direct reports.', 0], ['', 0]];
  const got = python('import people; print(json.dumps([people.read(t) for t, _ in json.load(sys.stdin)]))', cases);
  assert.deepStrictEqual(cases.map((c, i) => [c[0], got[i]]), cases);
});

test('hiding people-manager jobs drops only the ads that say so, and both kinds of file carry the answer', () => {
  const base = row('Marketing Manager', 'Acme', 4), more = (name, ...rest) => [name, ...base.slice(1, 6), `https://example.com/${name}`, ...base.slice(7), ...rest];
  const list = ads(more('Marketing Manager', [], 1), more('Brand Manager', [], 2), more('Growth Manager', [3]), more('Email Manager'));
  assert.deepStrictEqual(list.map(a => a.team), [1, 2, 0, 0]);
  assert.deepStrictEqual(S.filter(list, { where: 'all', days: 30, pay: 0, noTeams: true }).map(a => a.title), ['Brand Manager', 'Growth Manager', 'Email Manager']);
  assert.strictEqual(S.filter(list, { where: 'all', days: 30, pay: 0 }).length, 4);
  const T = createSearch({ ...META, skills: [{ id: 'sql', name: 'SQL', group: 'x', also: [], n: 1 }] });
  const lean = (...end) => ['Data Lead', 0, 'ny', 0, 4, 5, 0, 0, 0, '', [0], '', ...end];
  assert.deepStrictEqual(T.skillAds({ c: ['Acme'], r: [lean(), lean('abc'), lean('', 1), lean('abc', 2)] }, ['sql']).map(a => [a.code, a.team]), [['', 0], ['abc', 0], ['', 1], ['abc', 2]]);
});

test('recruiters who write "our client" are labelled, and firms that hire their own staff are not', () => {
  for (const name of ['Rad Hires', 'RES Consultant Group', 'People Solutions Center', 'Axiom Path', 'Career Strategies']) assert.ok(S.isAgency(name), name);
  for (const name of ['AgileEngine', 'RSM', 'Axiom Space', 'SandboxAQ', 'Submittable', 'Comscore']) assert.ok(!S.isAgency(name), name);
});

test('a care job written with an underscore is still left out', () => {
  const got = python('import build_jobs; print(json.dumps([build_jobs.office(t) for t in json.load(sys.stdin)]))', ['Clinical Nurse_Care Coordinator', 'Data Analyst_Marketing']);
  assert.deepStrictEqual(got.map(Boolean), [false, true]);
});

test('an old ad with a new date is listed, shows both dates, and never counts as new', () => {
  const meta = { ...META, days: 30 }, on = createSearch(meta), next = createSearch(meta, '2026-12-29');
  const file = { c: ['Acme'], r: [['Data Analyst', 0, 'Newark, NJ', 'nj', 0, 2, 'https://example.com/old', 2, 0, 0, 0, '', [], 0, 88], ['Data Engineer', 0, 'Newark, NJ', 'nj', 0, 5, 'https://example.com/new', 2, 0, 0, 0, ''],
    ['Data Architect', 0, 'Newark, NJ', 'nj', 0, 3, 'https://example.com/mid', 2, 0, 0, 0, '', [], 0, 12]] };
  const list = on.ads([file], []), by = Object.fromEntries(list.map(a => [a.title, a])), old = by['Data Analyst'];
  assert.deepStrictEqual([old.posted, old.before, old.age], [2, 88, 30], 'the date it shows, the earlier one, and the age it is counted by');
  assert.deepStrictEqual([by['Data Engineer'].posted, by['Data Engineer'].before, by['Data Engineer'].age], [5, 0, 5]);
  const within = days => on.filter(list, { where: 'nj', days, level: 'any' }).map(a => a.title).sort();
  assert.deepStrictEqual(within(30), ['Data Analyst', 'Data Architect', 'Data Engineer'], 'it is still up, so it is listed');
  assert.deepStrictEqual(within(7), ['Data Engineer']);
  assert.deepStrictEqual(within(14), ['Data Architect', 'Data Engineer']);
  assert.ok(!on.postedSince('2026-12-26')(old) && on.postedSince('2026-12-22')(by['Data Engineer']));
  assert.strictEqual(on.arrange(on.group(list), 'new')[0].title, 'Data Engineer', 'newest first goes by the earlier date');
  /* the day after the files were built it is still inside the month, and hiding or saving it still finds it */
  const later = next.ads([file], []).find(a => a.title === 'Data Analyst');
  assert.strictEqual(on.group(list).filter(c => c.before).length, 2, 'a card knows it too, and only where it is so');
  assert.deepStrictEqual([later.posted, later.before, later.age], [3, 89, 30]);
  assert.strictEqual(later.print, old.print);
});
