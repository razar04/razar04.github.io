/* Job identity, location, age, remote, level and link, checked together: nothing a filtered list shows
   may come from an ad that fails the filter. */
const test = require('node:test'), assert = require('node:assert');
const { load } = require('./load');

const DAY = 864e5;
const LEVEL = { any: () => true, early: l => l <= 1, mid: l => l === 2 || l === 3, lead: l => l >= 4 };
const keyOf = (company, title) => company + '|' + title.toLowerCase();

/* what the filter means, written out again here so the test doesn't lean on the code it checks */
const FROM_HOME = /work\s*-?\s*(at|from)\s*-?\s*home|home[\s-]*(based|teleworker)|telecommut|telework|\bvirtual\b/i;
function passes([, title, loc, states, remote, date, level], { days, place, state, level: wanted }, today) {
  const us = states.length || /united states|\busa?\b/i.test(loc);
  const atHome = us && (loc.split(/[|;\u2022]| \/ /).some(p => FROM_HOME.test(p) && !/hybrid/i.test(p)) || (/work(ing)?[\s-]*(at|from)[\s-]*home/i.test(title) && !/hybrid/i.test(title + loc)));
  const said = loc.replace(/remote[\s-]*friendly|hybrid[\s-]*remote|remote[\s-]*hybrid|hybrid\s*\([^)]*\)/gi, '');
  const hybrid = said !== loc || /hybrid/i.test(loc);
  const titled = /(^|[([|,\/\u2013\u2014-])\s*hybrid\s*($|[()\]|,\/\u2013\u2014-])/i.test(title) && !/\bremote\b/i.test(title);
  const homeAlone = loc.split(/[|;\u2022]| \/ /).some(p => FROM_HOME.test(p) && !/hybrid/i.test(p));
  const isRemote = !titled && (Boolean(atHome) || (remote === 1 && !(hybrid && !/\bremote\b/i.test(said) && !homeAlone)));
  const where = { all: true, state: states.includes(state) && states.length < 5, wide: states.includes(state) && states.length >= 5, remote: isRemote }[place];
  return Math.round((Date.parse(today) - Date.parse(date)) / DAY) <= days && LEVEL[wanted](level) && where;
}

function check(C, slug, raw, filter, today) {
  const wanted = raw.filter(r => passes(r, filter, today));
  const shown = C.openings(slug, filter);
  const byLink = new Map();
  for (const r of wanted) (byLink.get(r[7]) || byLink.set(r[7], []).get(r[7])).push(r);
  const places = new Map();
  for (const r of wanted) (places.get(keyOf(r[0], r[1])) || places.set(keyOf(r[0], r[1]), new Set()).get(keyOf(r[0], r[1]))).add(r[2]);
  const where = `${slug} ${JSON.stringify(filter)}`;

  assert.deepStrictEqual(new Set(shown.map(x => keyOf(x.company, x.title))), new Set(places.keys()), `roles differ: ${where}`);
  assert.strictEqual(shown.length, places.size, `a role is shown twice: ${where}`);
  for (const role of shown) {
    const key = keyOf(role.company, role.title);
    for (const ad of [role, ...role.others]) {
      const source = (byLink.get(ad.url) || []).find(r => keyOf(r[0], r[1]) === key && r[2] === ad.loc && r[5] === ad.date);
      assert.ok(source, `link shown for "${role.title}" at ${role.company} is not a matching ad: ${where}`);
    }
    assert.deepStrictEqual(new Set([role, ...role.others].map(a => a.loc)), places.get(key), `places differ for "${role.title}": ${where}`);
  }
  return shown.length;
}

test('real listings: every filter, field and state shows only matching ads', async () => {
  const { MK, C, read } = load(), today = MK.openings.fetched.slice(0, 10);
  let rolesChecked = 0;
  for (const slug of C.SLUGS) {
    await C.loadRoles(slug);
    const raw = read(`data/listings/${slug}.json`).rows;
    for (const days of [14, 30, 60]) for (const level of Object.keys(LEVEL)) {
      for (const place of ['all', 'remote']) rolesChecked += check(C, slug, raw, { days, place, state: '', level }, today);
      for (const state of Object.keys(MK.states)) for (const place of ['state', 'wide']) rolesChecked += check(C, slug, raw, { days, place, state, level }, today);
    }
  }
  assert.ok(rolesChecked > 1000, `only ${rolesChecked} roles checked, so the test proves nothing`);
});

test('same title in two places: each filter gets its own ad, date and link', async () => {
  const rows = [
    ['Acme', 'Data Analyst', 'New York, NY', ['ny'], 0, '2026-12-27', 2, 'https://example.com/ny'],
    ['Acme', 'Data Analyst', 'Remote, California', ['ca'], 1, '2026-12-01', 2, 'https://example.com/ca'],
    ['Acme', 'Data Analyst', 'Austin, TX', ['tx'], 0, '2026-10-01', 2, 'https://example.com/old-tx'],
  ];
  const { C } = load({ listings: () => ({ rows }), today: '2026-12-28' });
  await C.loadRoles('data');
  const only = filter => C.openings('data', filter);
  const all = only({})[0];
  assert.strictEqual(all.url, 'https://example.com/ny');
  assert.deepStrictEqual(all.others.map(o => o.url), ['https://example.com/ca']);
  assert.strictEqual(only({ place: 'state', state: 'ca' })[0].url, 'https://example.com/ca');
  assert.strictEqual(only({ place: 'state', state: 'ca' })[0].date, '2026-12-01');
  assert.strictEqual(only({ place: 'remote' })[0].url, 'https://example.com/ca');
  assert.deepStrictEqual(only({ place: 'state', state: 'ny' })[0].others, []);
  assert.deepStrictEqual(only({ place: 'state', state: 'tx' }), [], 'an ad older than the window must not count');
  assert.deepStrictEqual(only({ days: 14, place: 'state', state: 'ca' }), []);
});

const ad = (title, loc, states, remote = 0, date = '2026-12-27', level = 2) => ['Acme', title, loc, states, remote, date, level, `https://example.com/${encodeURIComponent(title)}`];

test('a state list leaves out ads naming many states, which stay reachable on their own', async () => {
  const rows = [ad('Local', 'Newark, NJ', ['nj']), ad('Four', 'NJ, NY, PA, DE', ['de', 'nj', 'ny', 'pa']), ad('Five', 'NJ, NY, PA, DE, CT', ['ct', 'de', 'nj', 'ny', 'pa'])];
  const { C } = load({ listings: () => ({ rows }), today: '2026-12-28' });
  await C.loadRoles('data');
  const titles = place => C.openings('data', { place, state: 'nj' }).map(r => r.title).sort();
  assert.deepStrictEqual(titles('state'), ['Four', 'Local']);
  assert.deepStrictEqual(titles('wide'), ['Five']);
  assert.deepStrictEqual(titles('remote'), [], 'many offices is not remote');
  assert.strictEqual(C.openings('data').length, 3);
});

test('work-from-home wording counts as remote; a head office, hybrid or an unnamed country does not', async () => {
  const yes = ['Work\u00a0at Home, Kansas, United States', 'Work At Home-New Jersey', 'New Jersey - Home Teleworkers', 'US Telecommuter', 'Home-based - Houston (US)', 'Virtual, Virginia, United States of America', 'WI Work From Home | Mequon, WI'];
  const no = ['Home Office, Lone Tree, CO, United States', '(USA) Bentonville Home Office', 'Hybrid Work From Home, Austin, TX', 'Virtual Reality Lab, Austin, TX', 'Work From Home'];
  const rows = [...yes, ...no].map(loc => ad(loc, loc, loc === 'Work From Home' || loc === 'US Telecommuter' ? [] : ['tx']));
  const { C } = load({ listings: () => ({ rows }), today: '2026-12-28' });
  await C.loadRoles('data');
  assert.deepStrictEqual(C.openings('data', { place: 'remote' }).map(r => r.title).sort(), [...yes].sort());
});

test('hybrid and remote-friendly ads are not remote unless remote is offered too; a title can say work from home', async () => {
  const flagged = (title, loc) => ['Acme', title, loc, ['co'], 1, '2026-12-27', 2, `https://example.com/${encodeURIComponent(title + loc)}`];
  const rows = [
    flagged('A', 'Hybrid - Denver'), flagged('A2', 'Hybrid Remote , Denver, CO'), flagged('A3', 'Work from Home - Hybrid - Ohio'), flagged('A4', 'Hybrid (Office/Remote), Houston, TX'), flagged('B', 'Denver, CO (Hybrid)'), flagged('C', 'Remote-Friendly, Denver, CO'), flagged('D (Hybrid)', 'Denver, CO'),
    flagged('E', 'Hybrid - Denver | Remote - US'), flagged('F', 'Hybrid/Remote, CO'), flagged('G Hybrid Cloud Engineer', 'Denver, CO'), flagged('H - Hybrid', 'Remote - CO'), flagged('I (Hybrid or Remote)', 'Remote - CO'),
    ad('Work From Home Sales', 'Denver, CO', ['co']), ad('Work From Home - Hybrid', 'Denver, CO', ['co']), ad('Virtual Assistant', 'Denver, CO', ['co']),
  ];
  const { C } = load({ listings: () => ({ rows }), today: '2026-12-28' });
  await C.loadRoles('data');
  assert.deepStrictEqual(C.openings('data', { place: 'remote' }).map(r => r.title).sort(), ['E', 'F', 'G Hybrid Cloud Engineer', 'I (Hybrid or Remote)', 'Work From Home Sales']);
});

test('"none in your state" never hides an ad that lists the state among many', async () => {
  const rows = [ad('Junior Analyst', 'DE, NJ, NY, PA, MD', ['de', 'md', 'nj', 'ny', 'pa'], 0, '2026-12-27', 1)];
  const { C } = load({ listings: () => ({ rows }), today: '2026-12-28' });
  await C.loadRoles('data');
  const early = C.actions('data', { state: 'de', stage: 'grad' }).find(a => a.id === 'early');
  assert.match(early.why, /1 role lists it among 5 or more/);
  assert.strictEqual(early.go.filter(g => g.want.place === 'wide').length, 1);
});

test('every checklist step that opens the job list states the number that opens', async () => {
  const { MK, C } = load();
  let steps = 0;
  for (const slug of C.SLUGS) {
    await C.loadRoles(slug);
    for (const state of ['', ...Object.keys(MK.states)]) for (const [stage] of C.STAGES) for (const a of C.actions(slug, { state, stage })) {
      for (const { label, want, board } of a.go || []) {
        if (board) continue;
        const found = filter => C.openings(slug, { ...filter, state }).filter(r => !want.title || C.titled(r, want.title)).length;
        const opens = found(want) || (want.title && want.place === 'state' ? found({ ...want, place: 'all' }) : 0);   /* as the page does */
        const where = `${slug} ${state || 'US'} ${a.id} "${label}"`;
        assert.ok(opens > 0, `${where} opens an empty list`);
        const said = a.title.match(/[\d,]+(?= (newest|early-career) role| role)/);
        if (said && label === 'See them') assert.strictEqual(+said[0].replace(/,/g, ''), opens, where);
        steps++;
      }
    }
  }
  assert.ok(steps > 1000, `only ${steps} steps checked`);
});

test('title shortcuts match the job title only, and every field has some', async () => {
  const rows = [ad('Senior Data Analyst', 'Newark, NJ', ['nj']), ['Data Analyst Co', 'Office Lead', 'Data Analyst Park, NJ', ['nj'], 0, '2026-12-27', 2, 'https://example.com/co']];
  const { C } = load({ listings: () => ({ rows }), today: '2026-12-28' });
  await C.loadRoles('data');
  assert.deepStrictEqual(C.openings('data').filter(r => C.titled(r, 'data analyst')).map(r => r.title), ['Senior Data Analyst']);
  const hit = (title, words) => C.titled({ title }, words);
  for (const [title, words] of [['Sr. Full-Stack Developer', 'full stack'], ['Fullstack Engineer', 'full stack'], ['Helpdesk Technician', 'help desk'], ['Back-End Engineer', 'backend'],
    ['Systems Administrator II', 'system administrator'], ['Claims Adjustor', 'adjuster'], ['Financial Adviser', 'financial advisor'], ['Associate (Data Analyst)', 'data analyst'], ['FP&A Manager', 'fp&a']])
    assert.ok(hit(title, words), `"${words}" misses "${title}"`);
  for (const [title, words] of [['Remarketing Manager', 'marketing manager'], ['Senior Underwriter', 'writer'], ['Creditor Rights Associate', 'editor']])
    assert.ok(!hit(title, words), `"${words}" matches "${title}"`);
  for (const slug of C.SLUGS) {
    const words = C.TITLES[slug];
    assert.ok(words && words.length >= 4, `${slug} has too few shortcuts`);
    for (const w of words) assert.strictEqual(w, w.toLowerCase().trim(), `${slug}: "${w}" would never match`);
    assert.strictEqual(new Set(words).size, words.length, `${slug} repeats a shortcut`);
  }
});

test('the checklist has no step that only reopens the list, and no referral ratio', async () => {
  const { MK, C } = load();
  const ratio = String(Math.round(MK.reports.applications.per_hire.Referral));
  for (const slug of C.SLUGS) {
    await C.loadRoles(slug);
    for (const state of ['', 'nj']) for (const [stage] of C.STAGES) {
      const steps = C.actions(slug, { state, stage });
      assert.ok(steps.length >= 3 && steps.every(Boolean), `${slug} ${stage}: ${steps.length} steps`);
      assert.ok(!steps.some(a => a.id === 'fresh' || a.id === 'near'), `${slug} ${stage}`);
      const referral = steps.find(a => a.id === 'referral');
      if (referral) assert.ok(!referral.why.includes(ratio) && !referral.note, referral.why);
      const titles = steps.find(a => a.id === 'titles');
      if (titles) assert.ok(!titles.note, titles.note);
    }
  }
});

test('a long list of places is shortened on screen, with what matched shown first', () => {
  const { C } = load();
  const towns = Array.from({ length: 12 }, (_, i) => `Town ${i}, TX, US`);
  const long = [...towns, 'Newark, NJ, US'].join(' | ');
  assert.strictEqual(C.placeText('Newark, NJ / Austin, TX', { state: 'nj' }), 'Newark, NJ / Austin, TX', 'short lists are untouched');
  assert.match(C.placeText(long), /^Town 0, TX, US \/ .* \+ \d+ more places$/);
  assert.ok(C.placeText(long, { state: 'nj' }).startsWith('Newark, NJ, US / Town 0'), 'the state chosen comes first');
  assert.ok(C.placeText(long, { find: 'newark' }).startsWith('Newark, NJ, US / '), 'the city searched comes first');
  const shown = C.placeText(long), left = +shown.match(/\+ (\d+) more/)[1];
  assert.strictEqual(shown.split(' + ')[0].split(' / ').length + left, 13, 'the count is right');
  assert.ok(C.placeText(long, { state: 'ca' }).endsWith('(full list includes California)'), 'matched by something not shown by name');
  assert.ok(C.placeText([...towns, 'Washington, DC'].join('; '), { state: 'wa' }).endsWith('(full list includes Washington)'), 'DC is not the state');
  const plains = [...Array.from({ length: 6 }, (_, i) => `Town ${i}, Arkansas`), 'Wichita, KS', 'Boston, MA'].join(' | ');
  assert.ok(C.placeText(plains, { state: 'ks' }).startsWith('Wichita, KS'), 'Arkansas is not Kansas');
  assert.ok(C.placeText(plains, { state: 'ar', find: 'wichita' }).startsWith('Wichita, KS / Town 0, Arkansas'), 'searched place and chosen state both show');
  assert.ok(C.placeText(plains, { find: 'town boston' }).includes('Town 0'), 'several words');
  const either = 'Remote within Canada or United States';
  assert.ok(C.placeText([...towns, either].join(' | '), { find: 'canada' }).startsWith(either), '"or" phrases stay whole');
  assert.ok(C.placeText('word '.repeat(40), { state: 'nj' }).endsWith('word\u2026 (full list includes New Jersey)'), 'one very long place');
});

test('saved listings: DC is not Washington state, and "remote ... United States" counts as remote', () => {
  const { MK, read } = load();
  let dc = 0, remote = 0;
  for (const { slug } of MK.fields) {
    for (const [company, title, place, states, isRemote] of read(`data/listings/${slug}.json`).rows) {
      const rest = place.replace(/washington,?\s*(district of columbia|d\.?\s?c\b\.?)/gi, '');
      if (place.length < 90 && rest !== place && !/washington|\bWA\b|seattle|bellevue|redmond/i.test(rest)) {   /* rows saved before places were kept whole stop at 90 */
        dc++;
        assert.ok(!states.includes('wa'), `${company}: ${title} at ${place}`);
      }
      if (/remote within [a-z ]*or united states/i.test(place)) {
        remote++;
        assert.strictEqual(isRemote, 1, `${company}: ${title} at ${place}`);
      }
    }
  }
  console.log(`# checked ${dc} DC-only ads and ${remote} "remote within ... United States" ads`);
});
