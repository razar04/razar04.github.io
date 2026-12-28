/* What the page says must mean what the figures show, with and without holiday weeks. */
const test = require('node:test'), assert = require('node:assert');
const fs = require('node:fs'), path = require('node:path');
const { load, MARKET } = require('./load');

/* holiday calendar written out by hand, so it checks the page's own date arithmetic */
const THANKSGIVING = ['2021-11-25', '2022-11-24', '2023-11-23', '2024-11-28', '2025-11-27', '2026-11-26', '2027-11-25', '2028-11-23'];
const LABOR_DAY = ['2021-09-06', '2022-09-05', '2023-09-04', '2024-09-02', '2025-09-01', '2026-09-07', '2027-09-06', '2028-09-04'];
const CHRISTMAS = [2020, 2021, 2022, 2023, 2024, 2025, 2026, 2027, 2028].map(y => `${y}-12-25`);
const after = (date, day) => Math.round((Date.parse(date) - Date.parse(day)) / 864e5);
const isHoliday = date => [[THANKSGIVING, 8, 14], [CHRISTMAS, 8, 14], [LABOR_DAY, 1, 7]]
  .some(([days, from, to]) => days.some(day => after(date, day) >= from && after(date, day) <= to));

/* 8-week means, worked out here from the raw series. Three ways: every week; the latest holiday week taken
   out of the latest reading only ("without"); holiday weeks taken out of both ends ("matched"). */
function expected(series, dates, adjust) {
  const mean = (end, skip) => {
    const picked = [];
    for (let i = end - 7; i <= end; i++) if (!skip || !isHoliday(dates[i])) picked.push(series[i]);
    return picked.reduce((a, b) => a + b, 0) / picked.length;
  };
  const end = series.length - 1;
  const work = (now, then) => {
    const level = mean(end, now), since = weeks => (level / mean(end - weeks, then) - 1) * 100;
    return { level, q: since(13), yoy: since(52), y3: since(156) };
  };
  return { ...work(false, false), without: work(adjust, false), matched: work(adjust, adjust) };
}
const ways = x => [x, x.without, x.matched];
const sign = v => Math.sign(Math.round(v)) + 0;   /* + 0 turns -0 into 0 */
const same = list => list.every(v => v === list[0]);
const word = s => (s > 0 ? 'up' : s < 0 ? 'down' : 'about level');
const signed = v => { const r = Math.round(v); return (r > 0 ? '+' : r < 0 ? '\u2212' : '') + Math.abs(r) + '%'; };
const close = (a, b) => Math.abs(a - b) < 1e-9;

test('holiday readings are picked by their distance from the holiday', () => {
  load();
  const { holidayOf } = window.claims;
  assert.strictEqual(holidayOf('2026-12-04'), 'Thanksgiving');
  assert.strictEqual(holidayOf('2025-12-05'), 'Thanksgiving');
  assert.strictEqual(holidayOf('2026-11-27'), '');
  assert.strictEqual(holidayOf('2026-12-11'), '');
  assert.strictEqual(holidayOf('2027-01-08'), 'Christmas');
  assert.strictEqual(holidayOf('2026-01-02'), 'Christmas');
  assert.strictEqual(holidayOf('2026-09-11'), 'Labor Day');
  assert.strictEqual(holidayOf('2026-10-16'), '');
  for (let d = Date.parse('2021-01-01'); d < Date.parse('2028-12-31'); d += 864e5) {
    const date = new Date(d).toISOString().slice(0, 10);
    assert.strictEqual(holidayOf(date) !== '', isHoliday(date), date);
  }
});

test('the holiday rule still matches the data: new ads dipped every year from 2021 to 2025', () => {
  const { MK } = load(), a = MK.series.all.new;
  for (const [days, from] of [[THANKSGIVING, 8], [CHRISTMAS, 8], [LABOR_DAY, 1]]) {
    for (const day of days.filter(d => d >= '2021' && d < '2026')) {
      const first = MK.dates.findIndex(d => d > day);
      const hit = MK.dates.findIndex(d => after(d, day) >= from && after(d, day) <= from + 6);
      const before = a.slice(first - 4, first).reduce((x, y) => x + y, 0) / 4;
      assert.ok(a[hit] < before, `no dip after ${day}: ${a[hit]} against ${before}`);
    }
  }
});

test('every figure and every direction word agrees with the series, counted all three ways', () => {
  const { MK, C } = load();
  global.location = { origin: 'https://example.com', pathname: '/market/' };
  for (const kind of ['new', 'total']) {
    const own = Object.fromEntries([...C.SLUGS, 'all'].map(s => [s, expected(MK.series[s][kind], MK.dates, kind === 'new')]));
    for (const slug of [...C.SLUGS, 'all']) {
      const v = C.verdict(slug, kind), where = `${slug} ${kind}`, mine = own[slug];
      for (const k of ['level', 'q', 'yoy', 'y3']) {
        assert.ok(close(v.m[k], mine[k]), `${k}: ${where}`);
        assert.ok(close(v.m.without[k], mine.without[k]), `${k} without the latest holiday week: ${where}`);
        assert.ok(close(v.m.matched[k], mine.matched[k]), `${k} matched: ${where}`);
      }
      assert.ok(v.headline.startsWith(kind === 'new' ? 'New ' : 'All '), v.headline);

      for (const [k, phrase] of [['yoy', 'over a year'], ['q', 'over 3 months']]) {
        const signs = ways(mine).map(x => sign(x[k]));
        const said = v.headline.match(new RegExp(`(up|down|about level) ${phrase}`));
        const both = v.headline.match(/(up|down|about level) over a year and over 3 months/);
        if (!same(signs)) {
          assert.ok(!said && !both, `states a direction that one way of counting reverses: ${where} ${v.headline}`);
          assert.match(v.headline, /depends on holiday weeks/, where);
        } else {
          assert.ok(said || both, `${where} ${v.headline}`);
          assert.strictEqual((said || both)[1], word(signs[0]), `${where} ${v.headline}`);
        }
      }

      if (slug !== 'all') {
        const gaps = ways(mine).map((x, i) => Math.sign(Math.round(x.yoy) - Math.round(ways(own.all)[i].yoy)) + 0);
        const said = v.versus.includes('depends on holiday') ? 'unclear' : v.versus.match(/(ahead of|behind|level with) all jobs/)[1];
        assert.strictEqual(said, same(gaps) ? { 1: 'ahead of', '-1': 'behind', 0: 'level with' }[gaps[0]] : 'unclear', `${where} ${v.versus}`);
        assert.ok(v.versus.includes(`Past year: ${signed(mine.yoy)},`) && v.versus.includes(`all jobs at ${signed(own.all.yoy)}`), `${where} ${v.versus}`);
      }

      const longer = v.longer.match(/are (?:(down|up) (\d+)% from|about level with|near the level of) three years earlier, and (?:(\d+)% (below|above)|about level with|close to) February 2020\.$/);
      assert.ok(longer, `${where} ${v.longer}`);
      const three = ways(mine).map(x => sign(x.y3)), gap = ways(mine).map(x => sign(x.level - 100));
      assert.strictEqual(longer[1], same(three) && three[0] ? word(three[0]) : undefined, `${where} ${v.longer}`);
      if (longer[1]) assert.strictEqual(+longer[2], Math.abs(Math.round(mine.y3)), where);
      assert.strictEqual(longer[4], same(gap) && gap[0] ? (gap[0] < 0 ? 'below' : 'above') : undefined, `${where} ${v.longer}`);
      if (longer[4]) assert.strictEqual(+longer[3], Math.abs(Math.round(mine.level - 100)), where);

      if (kind === 'new' && MK.dates.slice(-8).some(isHoliday)) {
        assert.ok(v.holiday.endsWith(`: 3 months ${signed(mine.without.q)}, 1 year ${signed(mine.without.yoy)}.`), `${where} ${v.holiday}`);
      } else assert.strictEqual(v.holiday, '', where);
    }
  }
  for (const slug of [...C.SLUGS, 'all']) {
    const text = C.summaryText(slug), m = expected(MK.series[slug].new, MK.dates, true), all = expected(MK.series.all.new, MK.dates, true);
    assert.ok(text.includes(`Past year ${signed(m.yoy)} (all jobs ${signed(all.yoy)}), past 3 months ${signed(m.q)}.`), text);
  }
});

test('a direction that any one way of counting reverses is not claimed', () => {
  load();
  const CL = window.claims, weeks = 200, end = Date.parse('2026-12-04');
  const dates = Array.from({ length: weeks }, (_, i) => new Date(end - (weeks - 1 - i) * 7 * 864e5).toISOString().slice(0, 10));
  const flat = Array(weeks).fill(100), last = weeks - 1;
  /* seven ordinary weeks slightly up, then one deep holiday dip */
  const dip = flat.map((v, i) => (i === last ? 60 : i >= weeks - 8 ? 103 : v));
  const m = CL.figures(dip, dates, 'new');
  assert.ok(Math.round(m.q) < 0 && Math.round(m.without.q) > 0, 'the made-up series should disagree with itself');
  assert.match(CL.headline('data', 'new', m), /depends on holiday weeks/);
  assert.match(CL.threeMonths(m), /depends on holiday weeks/);
  /* the same dip a year ago: like-for-like says down, but taking out just this year's week says up */
  const twice = flat.map((v, i) => (i === last || i === last - 52 ? 60 : i > last - 8 ? 101 : i > last - 60 && i < last - 52 ? 102 : v));
  const t = CL.figures(twice, dates, 'new');
  assert.deepStrictEqual([t.yoy, t.without.yoy, t.matched.yoy].map(v => Math.sign(Math.round(v))), [-1, 1, -1]);
  assert.match(CL.headline('data', 'new', t), /over a year it depends on holiday weeks|the direction depends on holiday weeks/);
  /* all ads show no holiday dip, so nothing is left out for them */
  const total = CL.figures(dip, dates, 'total');
  assert.deepStrictEqual([total.without.q, total.matched.q], [total.q, total.q]);
  assert.strictEqual(CL.direction(0.4, -0.4), 'level');
  assert.strictEqual(CL.direction(1, 0), 'unclear');
  assert.strictEqual(CL.direction(-1, -2, 1), 'unclear');
});

test('predictions, personal diagnoses and rising or falling labels are gone', () => {
  const banned = /isn.t just you|where (it.s|it is) heading|where it\\u2019s heading|normal wobble|already removed|\brising\b|\bfalling\b|headwind|picking up|\bsliding\b|\bcooling\b|holding (up|steady)|doing worse|pre-pandemic|market got harder/i;
  for (const file of ['index.html', 'claims.js', 'core.js', 'market.js', 'sections.js']) {
    const text = fs.readFileSync(path.join(MARKET, file), 'utf8').replace(/There is no "rising" or "falling" threshold\./, '').replace(/No threshold sorts changes into rising or falling\./, '');
    const hit = text.match(banned);
    assert.ok(!hit, `${file} still says "${hit && hit[0]}"`);
  }
});
