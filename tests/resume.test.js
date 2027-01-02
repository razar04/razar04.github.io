/* Jobs from a resume: what is read from it, and how a job is set beside it. The people are made up. */
const test = require('node:test'), assert = require('node:assert'), path = require('node:path');
const { execFileSync } = require('node:child_process'), { createSearch, MARKET, ROLES, PYTHON } = require('./load');
require(path.join(MARKET, 'resume.js'));

const skills = JSON.parse(execFileSync(PYTHON, ['-B', '-c', 'import json,sys; sys.path.insert(0, sys.argv[1]); import skills; print(json.dumps(skills.listing({n: 50 for n in range(len(skills.IDS))})))', path.join(__dirname, '..', 'scripts')], { encoding: 'utf8' }));
const meta = { built: '2027-01-01', words: {}, split: [], buckets: [], names: { nj: 'New Jersey', il: 'Illinois', va: 'Virginia', ny: 'New York' }, skills,
  roles: { 'data-analyst': 600, 'analytics-engineering': 300, 'revenue-operations': 200, 'product-manager': 3000, 'software-engineer': 6000, accountant: 3000, controller: 800, 'account-executive': 900 } };
const S = createSearch(meta), at = id => S.skillNumber(id), named = list => list.map(n => skills[n].id);
const table = o => Object.fromEntries(Object.entries(o).map(([id, share]) => [at(id), share]));
const fit = { all: table({ sql: 100, python: 90, excel: 200, tableau: 40, 'power-bi': 40, salesforce: 60, crm: 120, gaap: 30, 'month-end-close': 25, netsuite: 10, 'accounts-payable': 20, 'financial-modeling': 20 }),
  roles: { 'data-analyst': table({ sql: 720, tableau: 420, python: 490, excel: 470 }), controller: table({ gaap: 800, 'month-end-close': 700, netsuite: 300, excel: 300 }), 'account-executive': table({ crm: 600, salesforce: 500 }) } };
const R = window.createResume({ S, roles: ROLES, meta, fit, suggest: [['Systems Engineer', 170], ['Systems Engineer II', 23], ['Executive Assistant', 300]] });
const read = text => R.parse(text, new Date('2027-01-01T12:00:00'));

const OPS = `Maya Okafor
Edison, NJ | maya@example.com | 555-010-2200
PROFESSIONAL EXPERIENCE
Northlake Software\tNew York, NY
GTM Ops Associate\tAug 2023 – Aug 2026
- Built a pipeline forecasting model in SQL and Python
Bell Ridge Telecom\tBasking Ridge, NJ
Senior BI Analyst\tMar 2019 – Jul 2023
- Managed a team that shipped dashboards in Tableau
EDUCATION
State University, BA Mathematics\t2013 – 2017
SKILLS
SQL, Python, R, Tableau, Excel, Salesforce`;

test('titles, years, skills and place come from the right parts of a resume', () => {
  const got = read(OPS);
  assert.deepStrictEqual(got.held, ['GTM Ops Associate', 'Senior BI Analyst']);
  assert.strictEqual(got.years, 7, 'the years at school are not work');
  assert.deepStrictEqual(got.place, { name: 'Edison', state: 'nj' });
  for (const id of ['sql', 'python', 'r', 'tableau', 'excel', 'salesforce', 'forecasting']) assert.ok(named(got.skills).includes(id), id);
  assert.strictEqual(R.searchable('GTM Ops Associate').role, 'revenue-operations');
});

test('other layouts: dates on their own line, employer first, slashes, short years, seasons', () => {
  const pm = read('DANIEL REYES\nArlington, VA 22201 • (555) 010-7788\nWORK HISTORY\nProduct Manager, Ridgeway Defense Systems, Arlington, VA\n03/2021 - Present\n• Own the roadmap\nSystems Engineer II, Ridgeway Defense Systems, Manassas, VA\n06/2017 - 02/2021\n• Wrote Python tests');
  assert.deepStrictEqual([pm.held, pm.years, pm.place.name], [['Product Manager', 'Systems Engineer II'], 9, 'Arlington']);
  assert.deepStrictEqual(R.searchable('Systems Engineer II'), { title: 'Systems Engineer', role: '', jobs: 170 }, 'the commoner form of a title');
  const hr = read("Tom Brandt\nHR Generalist\nCAREER HISTORY\nBuckeye Health Plan — HR Generalist (Contract)\nOct '18 – Present\nKroll Logistics Inc.\nHuman Resources Coordinator\nMay '15 – Sep '18");
  assert.deepStrictEqual([hr.held, hr.years], [['HR Generalist', 'Human Resources Coordinator'], 11]);
  const both = read('Experience\nData Analyst, Jan 2020 - Dec 2021\nProduct Manager, Jan 2020 - Dec 2021');
  assert.strictEqual(both.years, 2, 'two jobs at once are counted once');
  const grad = read('EDUCATION\nB.A. Marketing   Sept 2022 - May 2026\nINTERNSHIPS & EXPERIENCE\nAccounting Intern   Summer 2025 - Fall 2025');
  assert.deepStrictEqual([grad.held, grad.years], [['Accounting'], null], 'an internship is not a year of work');
  assert.strictEqual(read('I have 5 years of experience in support.\nCustomer Success Manager at Plainview').years, 5);
});

test('words that are also names of skills are not taken for them', () => {
  const ids = text => named(R.skillsIn(text));
  for (const text of ['I excel at teamwork and go the extra mile', 'Plan R&D spend', 'Led a swift response', 'Medical, dental and other benefits', 'Spring 2019', 'Used AI to help'])
    assert.deepStrictEqual(ids(text).filter(id => ['excel', 'go', 'r', 'swift', 'benefits-admin', 'spring', 'gen-ai'].includes(id)), [], text);
  assert.deepStrictEqual(ids('Go, R, Excel').sort(), ['excel', 'go', 'r']);
  assert.ok(ids('Javascript').includes('javascript') && !ids('Javascript').includes('java'));
});

test('the skills point to roles that use most of them, not to ones that share a few', () => {
  const have = ['sql', 'python', 'tableau', 'excel', 'crm', 'salesforce'].map(at), also = held => R.alsoFits(have, held).map(x => x.role);
  assert.strictEqual(also([])[0], 'data-analyst');
  assert.ok(!also([]).includes('controller') && !also(['data-analyst']).includes('data-analyst'));
  assert.deepStrictEqual(R.alsoFits(have.slice(0, 3), []), [], 'three skills say too little');
});

test('a job fits by its skills, its years and the titles held, and says what is missing', () => {
  const me = { skills: ['sql', 'python', 'tableau', 'excel'].map(at), years: 5, held: title => (/data analyst/i.test(title) ? 1 : 0) };
  const ad = (over = {}) => ({ title: 'Data Analyst', skills: ['sql', 'python', 'tableau'].map(at), years: 4, level: 2, age: 3, ...over });
  const good = R.jobFit(me, ad());
  assert.deepStrictEqual([good.grade, good.have.length, good.miss.length, good.short], ['Strong fit', 3, 0, 0]);
  const senior = R.jobFit(me, ad({ years: 9 }));
  assert.deepStrictEqual([senior.grade, senior.short], ['', 4]);
  const other = R.jobFit(me, ad({ skills: ['gaap', 'netsuite', 'sql'].map(at) }));
  assert.deepStrictEqual([other.grade, named(other.miss)], ['', ['gaap', 'netsuite']]);
  assert.ok(good.score > other.score && good.score > senior.score);
  assert.ok(R.jobFit(me, ad({ skills: [] })).score > other.score, 'an ad that names no skills is not held against it');
  assert.ok(named(R.jobFit(me, ad({ skills: [at('data-visualization')] })).have).includes('data-visualization'), 'Tableau is data visualization');
  const order = R.byFit([ad({ skills: ['gaap'].map(at), age: 0 }), ad({ age: 9 }), ad({ age: 2 })], me).map(a => a.age);
  assert.deepStrictEqual(order, [2, 9, 0], 'best first, and newest first among equals');
});

test('the pieces of a PDF go back into lines', () => {
  const piece = (str, x, y, width, hasEOL = false) => ({ str, transform: [10, 0, 0, 10, x, y], width, hasEOL });
  assert.strictEqual(window.resumeText.joinPieces([piece('Data', 50, 700, 20), piece('Analyst', 73, 700, 35), piece('2019 – 2021', 400, 700, 50), piece('Built', 50, 685, 25)]), 'Data Analyst\t2019 – 2021\nBuilt');
});
