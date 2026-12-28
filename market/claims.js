/* What the page is allowed to say. Every sentence that states a direction or a comparison is built here,
   from figures worked out two ways: with every week, and with holiday weeks left out.
   A direction is only stated when both agree. There is no "rising" or "falling" threshold. */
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
  const end = a.length - 1;
  const work = skip => {
    const level = reading(a, end, skip), since = weeks => (level / reading(a, end - weeks, skip) - 1) * 100;
    return { level, q: since(13), yoy: since(52), y3: since(156) };
  };
  return { ...work(null), bare: work(kind === 'new' ? k => !!holidayOf(dates[k]) : null) };
}

/* ---------- what may be claimed ---------- */
const sign = v => Math.sign(Math.round(v));
/* judged on the rounded figure people see; 'unclear' when leaving holiday weeks out changes the answer */
const direction = (v, bare) => sign(v) !== sign(bare) ? 'unclear' : sign(v) > 0 ? 'up' : sign(v) < 0 ? 'down' : 'unchanged';
function against(v, all, bare, bareAll) {
  const a = Math.sign(Math.round(v) - Math.round(all)), b = Math.sign(Math.round(bare) - Math.round(bareAll));
  return a !== b ? 'unclear' : a > 0 ? 'ahead' : a < 0 ? 'behind' : 'level';
}

/* ---------- sentences ---------- */
const NOUN = {
  data: 'analytics', software: 'software', itsys: 'IT systems', itops: 'IT operations', pm: 'project management', mgmt: 'management',
  finance: 'banking and finance', accounting: 'accounting', insurance: 'insurance', hr: 'HR', admin: 'admin', marketing: 'marketing',
  media: 'media and communications', sales: 'sales', service: 'customer service', logistics: 'logistics',
  mecheng: 'mechanical engineering', eleceng: 'electrical engineering', indeng: 'industrial engineering', civeng: 'civil engineering',
};
const subject = (slug, kind) => `${kind === 'new' ? 'New' : 'All'} ${NOUN[slug] ? NOUN[slug] + ' ' : ''}job ads`;

function headline(slug, kind, m) {
  const y = direction(m.yoy, m.bare.yoy), q = direction(m.q, m.bare.q), who = subject(slug, kind);
  if (y === 'unclear' && q === 'unclear') return `${who}: the direction depends on holiday weeks`;
  if (y === 'unclear') return `${who}: ${q} over 3 months; over a year it depends on holiday weeks`;
  if (q === 'unclear') return `${who}: ${y} over a year; over 3 months it depends on holiday weeks`;
  return y === q ? `${who}: ${y} over a year and over 3 months` : `${who}: ${y} over a year, ${q} over 3 months`;
}
function versus(slug, m, all) {
  if (slug === 'all') return '';
  const at = `all jobs at ${pct(all.yoy)}`;
  const tail = { ahead: `ahead of ${at}`, behind: `behind ${at}`, level: `level with ${at}`, unclear: `${at}; which is ahead depends on holiday weeks` };
  return `Past year: ${pct(m.yoy)}, ${tail[against(m.yoy, all.yoy, m.bare.yoy, all.bare.yoy)]}.`;
}
function threeMonths(m) {
  return { up: 'Up over the past three months.', down: 'Down over the past three months.', unchanged: 'Unchanged over the past three months.',
    unclear: 'The three-month direction depends on holiday weeks.' }[direction(m.q, m.bare.q)];
}
function longer(slug, kind, m) {
  const size = v => Math.abs(Math.round(v)) + '%';
  const then = { down: `down ${size(m.y3)} from three years earlier`, up: `up ${size(m.y3)} from three years earlier`,
    unchanged: 'at the same level as three years earlier', unclear: 'near the level of three years earlier' }[direction(m.y3, m.bare.y3)];
  const gap = m.level - 100;
  const base = { down: `${size(gap)} below February 2020`, up: `${size(gap)} above February 2020`, unchanged: 'level with February 2020',
    unclear: 'close to February 2020' }[direction(gap, m.bare.level - 100)];
  return `${subject(slug, kind)} are ${then}, and ${base}.`;
}
function holidayNote(names, m) {
  if (!names.length) return '';
  const many = names.length > 1;
  return `Includes the week${many ? 's' : ''} after ${names.join(' and ')}, when new ads usually dip. Without ${many ? 'them' : 'it'}: 3 months ${pct(m.bare.q)}, 1 year ${pct(m.bare.yoy)}.`;
}
/* only when ads still online point the other way from new ones over a year */
function otherAds(m, total) {
  const a = direction(m.yoy, m.bare.yoy), b = direction(total.yoy, total.bare.yoy);
  return a === b || b === 'unclear' ? '' : `All ads still online, not just new ones: ${b === 'unchanged' ? 'unchanged' : `${b} ${Math.abs(Math.round(total.yoy))}%`} over the year.`;
}

return { NOUN, holidayOf, holidays, reading, figures, direction, against, subject, headline, versus, threeMonths, longer, holidayNote, otherAds };
})();
