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

/* 8-week means, worked out here from the raw series */
function expected(series, dates, skipHolidays) {
  const mean = end => {
    const picked = [];
    for (let i = end - 7; i <= end; i++) if (!skipHolidays || !isHoliday(dates[i])) picked.push(series[i]);
    return picked.reduce((a, b) => a + b, 0) / picked.length;
  };
  const end = series.length - 1, level = mean(end), since = weeks => (level / mean(end - weeks) - 1) * 100;
  return { level, q: since(13), yoy: since(52), y3: since(156) };
}
const sign = v => Math.sign(Math.round(v)) + 0;   /* + 0 turns -0 into 0 */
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

test('every figure and every direction word agrees with the series, with and without holiday weeks', () => {
  const { MK, C } = load();
  global.location = { origin: 'https://example.com', pathname: '/market/' };
  for (const kind of ['new', 'total']) {
    const plain = {}, bare = {};
    for (const slug of [...C.SLUGS, 'all']) {
      plain[slug] = expected(MK.series[slug][kind], MK.dates, false);
      bare[slug] = expected(MK.series[slug][kind], MK.dates, kind === 'new');
    }
    for (const slug of [...C.SLUGS, 'all']) {
      const v = C.verdict(slug, kind), where = `${slug} ${kind}`;
      for (const k of ['level', 'q', 'yoy', 'y3']) {
        assert.ok(close(v.m[k], plain[slug][k]), `${k}: ${where}`);
        assert.ok(close(v.m.bare[k], bare[slug][k]), `${k} without holidays: ${where}`);
      }
      assert.ok(v.headline.startsWith(kind === 'new' ? 'New ' : 'All '), v.headline);

      for (const [k, phrase] of [['yoy', 'over a year'], ['q', 'over 3 months']]) {
        const a = sign(plain[slug][k]), b = sign(bare[slug][k]);
        const said = v.headline.match(new RegExp(`(up|down|unchanged) ${phrase}`));
        if (said) {
          assert.strictEqual(a, b, `states a direction that flips without holiday weeks: ${where} ${v.headline}`);
          assert.strictEqual(said[1], a > 0 ? 'up' : a < 0 ? 'down' : 'unchanged', `${where} ${v.headline}`);
        } else if (a === b) {
          /* "up over a year and over 3 months" states both at once */
          assert.match(v.headline, new RegExp(`${a > 0 ? 'up' : a < 0 ? 'down' : 'unchanged'} over a year and over 3 months`), where);
        } else assert.match(v.headline, /depends on holiday weeks/, where);
      }

      if (slug !== 'all') {
        const gap = x => Math.sign(Math.round(x[slug].yoy) - Math.round(x.all.yoy)) + 0;
        const word = v.versus.includes('depends on holiday') ? 'unclear' : v.versus.match(/(ahead of|behind|level with) all jobs/)[1];
        assert.strictEqual(word, gap(plain) !== gap(bare) ? 'unclear' : { 1: 'ahead of', '-1': 'behind', 0: 'level with' }[gap(plain)], `${where} ${v.versus}`);
      }
      const three = plain[slug].y3, figure = v.longer.match(/(down|up) (\d+)% from three years earlier/);
      if (figure) {
        assert.strictEqual(+figure[2], Math.abs(Math.round(three)), where);
        assert.strictEqual(figure[1], three < 0 ? 'down' : 'up', where);
      }
      assert.strictEqual(Boolean(v.holiday), kind === 'new' && MK.dates.slice(-8).some(isHoliday), `holiday note: ${where}`);
      if (v.holiday) assert.ok(v.holiday.includes(`3 months ${window.claims.holidayNote(['x'], v.m).match(/3 months (\S+),/)[1]}`), where);
    }
  }
  const text = C.summaryText('data'), m = C.metrics('data');
  for (const value of [m.yoy, m.q]) assert.ok(text.includes(`${Math.abs(Math.round(value))}%`), text);
});

test('a direction that only one of the two calculations supports is not claimed', () => {
  load();
  const CL = window.claims, weeks = 200, end = Date.parse('2026-12-04');
  const dates = Array.from({ length: weeks }, (_, i) => new Date(end - (weeks - 1 - i) * 7 * 864e5).toISOString().slice(0, 10));
  const flat = Array(weeks).fill(100);
  /* seven ordinary weeks slightly up, then one deep holiday dip */
  const dip = flat.map((v, i) => (i === weeks - 1 ? 60 : i >= weeks - 8 ? 103 : v));
  const m = CL.figures(dip, dates, 'new');
  assert.ok(Math.round(m.q) < 0 && Math.round(m.bare.q) > 0, 'the made-up series should disagree with itself');
  assert.strictEqual(CL.direction(m.q, m.bare.q), 'unclear');
  assert.match(CL.headline('data', 'new', m), /depends on holiday weeks/);
  assert.match(CL.threeMonths(m), /depends on holiday weeks/);
  /* all ads show no holiday dip, so nothing is left out for them */
  assert.deepStrictEqual(CL.figures(dip, dates, 'total').bare.q, CL.figures(dip, dates, 'total').q);
  assert.strictEqual(CL.direction(0.4, -0.4), 'unchanged');
  assert.strictEqual(CL.direction(1, 0), 'unclear');
  assert.strictEqual(CL.against(-3, -7, -2, -7), 'ahead');
  assert.strictEqual(CL.against(-7, -7, -2, -7), 'unclear');
});

test('predictions, personal diagnoses and rising or falling labels are gone', () => {
  const banned = /isn.t just you|where (it.s|it is) heading|where it\\u2019s heading|normal wobble|already removed|\brising\b|\bfalling\b|headwind|picking up|\bsliding\b|\bcooling\b|holding (up|steady)|doing worse|pre-pandemic|market got harder/i;
  for (const file of ['index.html', 'claims.js', 'core.js', 'market.js', 'sections.js']) {
    const text = fs.readFileSync(path.join(MARKET, file), 'utf8').replace(/There is no "rising" or "falling" threshold\./, '').replace(/No threshold sorts changes into rising or falling\./, '');
    const hit = text.match(banned);
    assert.ok(!hit, `${file} still says "${hit && hit[0]}"`);
  }
});
