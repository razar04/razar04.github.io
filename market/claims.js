/* What the page is allowed to say. Every sentence that states a direction or a comparison is built here,
   from figures worked out three ways: with every week; with the latest holiday week taken out ("without");
   and with holiday weeks taken out of both ends of the comparison ("matched").
   A direction is only stated when all three agree. There is no "rising" or "falling" threshold. */
window.claims = (() => {
'use strict';
const WIN = 8, DAY = 864e5, MINUS = '\u2212';

const pct = v => { const r = Math.round(v); return (r > 0 ? '+' : r < 0 ? MINUS : '') + Math.abs(r) + '%'; };

/* ---------- holiday weeks ---------- */
/* Weekly readings of new ads that came in below the four weeks before them in every year from 2021 to 2025.
   from/to: how many days after the holiday the reading falls. Ads still online show no such dip. */
const nthWeekday = (year, month, weekday, n) => Date.UTC(year, month, 1 + (weekday - new Date(Date.UTC(year, month, 1)).getUTCDay() + 7) % 7 + 7 * (n - 1));
const HOLIDAYS = [
  { name: 'Thanksgiving', day: y => nthWeekday(y, 10, 4, 4), from: 8, to: 14 },
  { name: 'Christmas', day: y => Date.UTC(y, 11, 25), from: 8, to: 14 },
  { name: 'Labor Day', day: y => nthWeekday(y, 8, 1, 1), from: 1, to: 7 },
];
function holidayOf(iso) {
  const t = Date.parse(iso), year = +iso.slice(0, 4);
  for (const y of [year - 1, year]) for (const h of HOLIDAYS) {
    const after = Math.round((t - h.day(y)) / DAY);
    if (after >= h.from && after <= h.to) return h.name;
  }
  return '';
}
/* holiday readings inside the latest 8 weeks */
const holidays = (dates, kind) => kind === 'new' ? [...new Set(dates.slice(-WIN).map(holidayOf).filter(Boolean))] : [];

/* ---------- figures ---------- */
/* 8-week mean ending at i, leaving out the readings skip() picks */
function reading(a, i, skip) {
  let sum = 0, n = 0;
  for (let k = Math.max(0, i - WIN + 1); k <= i; k++) if (!skip || !skip(k)) { sum += a[k]; n++; }
  return sum / n;
}
function figures(a, dates, kind) {
  const end = a.length - 1, skip = kind === 'new' ? k => !!holidayOf(dates[k]) : null;
  const work = (now, then) => {
    const level = reading(a, end, now), since = weeks => (level / reading(a, end - weeks, then) - 1) * 100;
    return { level, q: since(13), yoy: since(52), y3: since(156) };
  };
  return { ...work(null, null), without: work(skip, null), matched: work(skip, skip) };
}

/* ---------- what may be claimed ---------- */
const sign = v => Math.sign(Math.round(v));
/* judged on the rounded figures people see; 'unclear' when any two ways of counting disagree */
const direction = (v, ...others) => others.some(o => sign(o) !== sign(v)) ? 'unclear' : sign(v) > 0 ? 'up' : sign(v) < 0 ? 'down' : 'level';
const trend = (m, pick) => direction(pick(m), pick(m.without), pick(m.matched));
function against(m, all) {
  const gaps = [[m, all], [m.without, all.without], [m.matched, all.matched]].map(([a, b]) => Math.sign(Math.round(a.yoy) - Math.round(b.yoy)));
  return gaps.some(g => g !== gaps[0]) ? 'unclear' : gaps[0] > 0 ? 'ahead' : gaps[0] < 0 ? 'behind' : 'level';
}
const WORD = { up: 'up', down: 'down', level: 'about level' };

/* ---------- sentences ---------- */
const NOUN = {
  data: 'analytics', software: 'software', itsys: 'IT systems', itops: 'IT operations', pm: 'project management', mgmt: 'management',
  finance: 'banking and finance', accounting: 'accounting', insurance: 'insurance', hr: 'HR', admin: 'admin', marketing: 'marketing',
  media: 'media and communications', sales: 'sales', service: 'customer service', logistics: 'logistics',
  mecheng: 'mechanical engineering', eleceng: 'electrical engineering', indeng: 'industrial engineering', civeng: 'civil engineering',
};
const subject = (slug, kind) => `${kind === 'new' ? 'New' : 'All'} ${NOUN[slug] ? NOUN[slug] + ' ' : ''}job ads`;

function headline(slug, kind, m) {
  const y = trend(m, x => x.yoy), q = trend(m, x => x.q), who = subject(slug, kind);
  if (y === 'unclear' && q === 'unclear') return `${who}: the direction depends on holiday weeks`;
  if (y === 'unclear') return `${who}: ${WORD[q]} over 3 months; over a year it depends on holiday weeks`;
  if (q === 'unclear') return `${who}: ${WORD[y]} over a year; over 3 months it depends on holiday weeks`;
  return y === q ? `${who}: ${WORD[y]} over a year and over 3 months` : `${who}: ${WORD[y]} over a year, ${WORD[q]} over 3 months`;
}
function versus(slug, m, all) {
  if (slug === 'all') return '';
  const at = `all jobs at ${pct(all.yoy)}`;
  const tail = { ahead: `ahead of ${at}`, behind: `behind ${at}`, level: `level with ${at}`, unclear: `${at}; which is ahead depends on holiday weeks` };
  return `Past year: ${pct(m.yoy)}, ${tail[against(m, all)]}.`;
}
function threeMonths(m) {
  return { up: 'Up over the past three months.', down: 'Down over the past three months.', level: 'About level over the past three months.',
    unclear: 'The three-month direction depends on holiday weeks.' }[trend(m, x => x.q)];
}
function longer(slug, kind, m) {
  const size = v => Math.abs(Math.round(v)) + '%';
  const then = { down: `down ${size(m.y3)} from three years earlier`, up: `up ${size(m.y3)} from three years earlier`,
    level: 'about level with three years earlier', unclear: 'near the level of three years earlier' }[trend(m, x => x.y3)];
  const gap = m.level - 100;
  const base = { down: `${size(gap)} below February 2020`, up: `${size(gap)} above February 2020`, level: 'about level with February 2020',
    unclear: 'close to February 2020' }[trend(m, x => x.level - 100)];
  return `${subject(slug, kind)} are ${then}, and ${base}.`;
}
function holidayNote(names, m) {
  if (!names.length) return '';
  const many = names.length > 1;
  return `Includes the week${many ? 's' : ''} after ${names.join(' and ')}, when new ads usually dip. Without ${many ? 'them' : 'it'}: 3 months ${pct(m.without.q)}, 1 year ${pct(m.without.yoy)}.`;
}
/* only when ads still online point the other way from new ones over a year */
function otherAds(m, total) {
  const a = trend(m, x => x.yoy), b = trend(total, x => x.yoy);
  return a === b || b === 'unclear' ? '' : `All ads still online, not just new ones: ${b === 'level' ? 'about level' : `${b} ${Math.abs(Math.round(total.yoy))}%`} over the year.`;
}

return { NOUN, holidayOf, holidays, reading, figures, direction, against, subject, headline, versus, threeMonths, longer, holidayNote, otherAds };
})();
