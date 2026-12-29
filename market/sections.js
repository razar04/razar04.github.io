/* The supporting sections, each opened on request. createSections(core) returns them in menu order. */
window.createSections = C => {
'use strict';
const { MK, h, s, num, pct, date, monthYear, ordinal, plural, MONTHS, stateName, metrics, change, meanAt, season, seasonYears, againstAverage, bars, columns, src, spark } = C;

const fixed = v => v.toFixed(1) + '%';
const lead = text => h('p', { class: 'd-lead', text });
const title = text => h('h3', { text });
const table = (cls, head, body) => h('div', { class: 'd-scroll' }, h('table', { class: 'ch-table ' + cls },
  h('thead', {}, h('tr', {}, head.map(text => h('th', { text })))), h('tbody', {}, body)));
const details = (summary, content) => h('details', { class: 'tbl' }, h('summary', { text: summary }), content);

/* one series over time, with a readout that follows the pointer or the arrow keys */
function trend(points, fmt, label) {
  const W = 520, H = 156, left = 38, right = 14, top = 10, bottom = 22, n = points.length;
  const values = points.map(p => p[1]), step = Math.max(...values) > 5 ? 10 : .5, hi = Math.ceil(Math.max(...values) / step) * step;
  const X = i => left + i / (n - 1) * (W - left - right), Y = v => top + (1 - v / hi) * (H - top - bottom);
  const read = h('p', { class: 'trend-read', 'aria-live': 'polite' });
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'd-trend', tabindex: '0', role: 'img', 'aria-label': `${label}: ${fmt(values[n - 1])} in ${monthYear(points[n - 1][0])}. Use arrow keys to read earlier values.` });
  for (const v of [0, hi / 2, hi]) svg.append(s('line', { x1: left, x2: W - right, y1: Y(v), y2: Y(v), class: 'ch-grid' }), s('text', { x: left - 6, y: Y(v) + 4, 'text-anchor': 'end', class: 'ch-axis' }, hi > 5 ? Math.round(v) + '%' : v.toFixed(1)));
  points.forEach(([d], i) => { if (d.slice(5, 7) === '01' && +d.slice(0, 4) % 5 === 0) svg.append(s('text', { x: X(i), y: H - 5, 'text-anchor': 'middle', class: 'ch-axis' }, d.slice(0, 4))); });
  const dot = s('circle', { r: 4.5, class: 'ch-end', style: 'fill:var(--accent)' });
  svg.append(s('path', { d: 'M' + values.map((v, i) => `${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('L'), class: 'ch-line', style: 'stroke:var(--accent);stroke-width:2' }), dot);
  let at = n - 1;
  const show = i => {
    at = Math.max(0, Math.min(n - 1, i));
    dot.setAttribute('cx', X(at)); dot.setAttribute('cy', Y(values[at]));
    read.textContent = `${fmt(values[at])} in the year to ${monthYear(points[at][0])}`;
  };
  const move = e => { const box = svg.getBoundingClientRect(); show(Math.round(((e.clientX - box.left) * (W / box.width) - left) / (W - left - right) * (n - 1))); };
  svg.addEventListener('pointermove', move); svg.addEventListener('pointerdown', move); svg.addEventListener('pointerleave', () => show(n - 1));
  svg.addEventListener('keydown', e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); show(at + (e.key === 'ArrowLeft' ? -1 : 1)); } });
  show(n - 1);
  /* the same history as numbers: the latest month, each year back */
  const sameMonth = points.filter(p => p[0].slice(5, 7) === points[n - 1][0].slice(5, 7)).reverse();
  return h('div', {}, svg, read, details('See the numbers', table('', ['Year to', 'Value'], sameMonth.map(([d, v]) => h('tr', {}, h('td', { text: monthYear(d) }), h('td', { text: fmt(v) }))))));
}

/* this year beside last year, month by month */
function yearPairs(now, before, year) {
  const W = 560, H = 190, left = 40, top = 8, bottom = 22, hi = Math.ceil(Math.max(...now, ...before) / 100000) * 100000, slot = (W - left) / 12;
  const Y = v => top + (1 - v / hi) * (H - top - bottom);
  const bar = (x, v, cls) => { const ht = Y(0) - Y(v), r = Math.min(3, ht); return s('path', { class: cls, d: `M${x} ${Y(0)}v${-(ht - r)}q0 ${-r} ${r} ${-r}h${13 - 2 * r}q${r} 0 ${r} ${r}v${ht - r}z` }); };
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'd-pairs', role: 'img', 'aria-label': `Announced job cuts by month, ${year} beside ${year - 1}. The table below lists each value.` });
  for (const v of [0, hi / 2, hi]) svg.append(s('line', { x1: left, x2: W, y1: Y(v), y2: Y(v), class: 'ch-grid' }), s('text', { x: left - 6, y: Y(v) + 4, 'text-anchor': 'end', class: 'ch-axis' }, v ? v / 1000 + 'K' : '0'));
  MONTHS.forEach((name, i) => {
    const x = left + i * slot + slot / 2;
    svg.append(s('g', {}, s('title', {}, `${name}: ${year - 1} ${num(before[i])}, ${year} ${now[i] ? num(now[i]) : 'not out yet'}`),
      s('rect', { x: left + i * slot, y: top, width: slot, height: H - top - bottom, fill: 'transparent' }),
      before[i] ? bar(x - 14, before[i], 'was') : null, now[i] ? bar(x + 1, now[i], 'now') : null,
      s('text', { x, y: H - 5, 'text-anchor': 'middle', class: 'ch-axis' }, name[0])));
  });
  return svg;
}

const wider = { id: 'wider', title: 'The wider job market', short: 'Wider market', render() {
  const F = MK.fred, millions = v => (v / 1000).toFixed(1) + 'M';
  const tiles = [['Job openings', 'openings', millions], ['Workers hired in a month', 'hires_rate', fixed], ['Workers laid off in a month', 'layoff_rate', fixed],
    ['Unemployment rate', 'unemployment', fixed], ['Typical weeks out of work', 'weeks_out', v => v.toFixed(1)]];
  return [lead(`In ${date(F.hires_rate.month, { month: 'long' })}, employers hired ${fixed(F.hires_rate.now)} of workers and laid off ${fixed(F.layoff_rate.now)}. A year earlier it was ${fixed(F.hires_rate.year_ago)} and ${fixed(F.layoff_rate.year_ago)}.`),
    h('ul', { class: 'd-tiles' }, tiles.map(([label, key, fmt]) => {
      const x = F[key], values = x.trend.map(p => p[1]), line = spark(values, 'var(--accent)', 150, 34);
      return h('li', {}, h('span', { text: label }), h('b', { text: fmt(x.now) }), h('small', { text: `${monthYear(x.month)}. A year earlier: ${fmt(x.year_ago)}` }), line);
    })),
    h('p', { text: `${fixed(F.long_term_share.now)} of unemployed people have been looking for more than six months, against ${fixed(F.long_term_share.year_ago)} a year earlier. Small charts run from January 2022.` }),
    src('Bureau of Labor Statistics, via FRED', 'https://fred.stlouisfed.org')];
} };

const employers = { id: 'employers', title: 'Who\u2019s hiring right now', short: 'Employers', render() {
  const all = MK.companies, total = all.reduce((a, c) => a + c.open, 0), recent = all.reduce((a, c) => a + (c.new30 || 0), 0);
  let everyone = false;
  const pick = h('select', { 'aria-label': 'Type of role' }, h('option', { value: '', text: 'All roles' }), MK.functions.map(f => h('option', { value: f, text: f })));
  const find = h('input', { type: 'search', placeholder: 'Company name', 'aria-label': 'Find a company', autocomplete: 'off' });
  const body = h('tbody', {}), more = h('button', { type: 'button', class: 'more' });
  function draw() {
    const fn = pick.value, q = find.value.trim().toLowerCase();
    const list = all.map(c => ({ ...c, n: fn ? c.mix[fn] || 0 : c.open, k: (fn ? c.fresh[fn] : c.new30) || 0 })).filter(c => c.n && c.name.toLowerCase().includes(q)).sort((a, b) => b.n - a.n);
    body.replaceChildren(...list.slice(0, everyone || q ? list.length : 12).map(c => h('tr', {}, h('td', {}, h('a', { href: c.url, target: '_blank', rel: 'noopener', text: c.name })), h('td', { text: num(c.n) }), h('td', { text: `${num(c.k)} (${Math.round(c.k / c.n * 100)}%)` }))));
    if (!list.length) body.append(h('tr', {}, h('td', { colspan: '3', text: 'No company on this list matches.' })));
    more.hidden = !!q || list.length <= 12;
    more.textContent = everyone ? 'Show fewer' : `Show all ${list.length} companies`;
  }
  pick.addEventListener('change', draw); find.addEventListener('input', draw); more.addEventListener('click', () => { everyone = !everyone; draw(); });
  draw();
  return [lead(`${all.length} company job boards list ${num(total)} open roles worldwide. ${Math.round(recent / total * 100)}% were posted in the last 30 days.`),
    h('div', { class: 'd-filters' }, pick, find),
    h('div', { class: 'd-scroll' }, h('table', { class: 'ch-table co' }, h('thead', {}, h('tr', {}, h('th', { text: 'Company' }), h('th', { text: 'Open roles' }), h('th', { text: 'Posted in last 30 days' }))), body)),
    more,
    h('p', { text: 'A high share of new posts is a better sign than a big number: old ads may not mean active hiring. These are mostly tech employers, not the whole market.' }),
    src(`Public Greenhouse, Ashby and Lever job boards, counted ${date(MK.openings.fetched.slice(0, 10))}.`)];
} };

const timing = { id: 'timing', title: 'When hiring picks up', short: 'Timing', render() {
  const se = season(), letters = MONTHS.map(m => m[0]), T = MK.timing, A = MK.reports.applications;
  const o = i => T.openings[i].avg, hi = i => T.hires[i].avg, way = v => againstAverage(v);
  const plan = [
    [[10, 11], 'November and December', 'Prepare', `New hires run ${way(hi(10))} in November and ${way(hi(11))} in December. Learn a skill, finish a project, fix your resume and catch up with people who could refer you.`],
    [[0, 1, 2], 'January to March', 'Apply early and interview', `Openings ${o(0) > 0 ? `rebound to ${way(o(0))}` : 'start to recover'} in January. So does the crowd: employers saw ${Math.round(A.january)} applications per hire in January, against ${Math.round(A.august)} in August.`],
    [[3, 4, 5, 6], 'April to July', 'Start work', `Hires run ${way((hi(3) + hi(4) + hi(5) + hi(6)) / 4)}. Filling a job takes about ${Math.round(A.days_to_fill)} days, so many of these people applied in winter.`],
    [[7, 8, 9], 'August to October', 'Take the second window', `Openings reach ${way(o(9))} in October. Apply in September and October, before hiring slows for the holidays.`]];
  return [lead(se.mood === 'slow' ? `${se.nowName} is usually a thin month for new ads. They tend to be busiest again by ${se.bestName}.`
      : se.mood === 'busy' ? `${se.nowName} is usually a busy month for new ads.` : `${se.nowName} is usually a typical month for new ads.`),
    title('New job ads vs an average month, all jobs'), columns(se.pct, { labels: letters, highlight: se.now, fmt: v => pct(v), tip: MONTHS }),
    title('People actually hired vs an average month, three office-heavy sectors'), columns(T.hires.map(x => x.avg), { labels: letters, highlight: se.now, fmt: v => pct(v), tip: MONTHS }),
    title('Job openings vs an average month, same sectors'), columns(T.openings.map(x => x.avg), { labels: letters, highlight: se.now, fmt: v => pct(v), tip: MONTHS }),
    title('A year of job hunting'),
    h('ul', { class: 'd-plan' }, plan.map(([months, when, what, text]) => h('li', { class: months.includes(se.now) ? 'on' : '' }, h('span', { text: when + (months.includes(se.now) ? ' (now)' : '') }), h('b', { text: what }), h('p', { text })))),
    h('p', { text: 'Hires lag ads: filling a job takes about two months, so many spring starters applied in winter.' }),
    src(`Ads: Indeed Hiring Lab, unadjusted vs adjusted, ${seasonYears()}. Hires and openings: BLS JOLTS since 2009, pandemic excluded, through ${monthYear(T.through)}. Applications per hire: ${A.source.split(',')[0]}.`)];
} };

const competition = { id: 'applications', title: 'Competition and how to get in', short: 'Competition', render() {
  const A = MK.reports.applications, N = A.per_1000, T = MK.timing, SP = T.seekers_per_opening, DS = T.degree_share;
  const spNow = SP[SP.length - 1][1], spLow = SP.filter(x => x[0] >= '2021').reduce((a, b) => b[1] < a[1] ? b : a);
  const dsNow = DS[DS.length - 1][1], dsHigh = DS.reduce((a, b) => b[1] > a[1] ? b : a);
  return [lead(`Of 1,000 applications, about ${N.interviewed} reach an interview and ${N.hired} become a hire.`),
    bars([['Applied', 1000], ['Passed the resume screen', N.screened], ['First interview', N.interviewed], ['Hired', N.hired]].map(([label, value]) => ({ label, value, display: num(value) }))),
    h('p', { text: `The biggest cut is the resume screen. The average wait for a first interview is ${A.wait_days} days.` }),
    title('Applications behind each hire, by route in'),
    bars(Object.entries(A.per_hire).map(([label, value]) => ({ label, value, display: num(value) }))),
    title('By where the job is done'),
    bars([['On-site', A.onsite], ['Hybrid', A.hybrid], ['Remote', A.remote]].map(([label, value]) => ({ label, value, display: num(value) }))),
    h('p', { text: 'These are averages across many employers and jobs. They are not your odds.' }),
    title('Unemployed people for every corporate opening'), trend(SP, v => v.toFixed(2), 'Unemployed people per corporate opening'),
    h('p', { text: `${spNow.toFixed(2)} over the past year, against ${spLow[1].toFixed(2)} at the low in ${monthYear(spLow[0])}. ${spNow < 1 ? 'That is still fewer unemployed people than openings, but you also compete with people who already have jobs.' : 'That is more people than openings, before counting applicants who already have jobs.'}` }),
    title('Share of unemployed people who have a degree'), trend(DS, fixed, 'Share of unemployed people with a degree'),
    h('p', { text: `${dsNow >= dsHigh[1] - .5 ? 'At or near the highest since 2000' : `Down from a high of ${fixed(dsHigh[1])} in ${monthYear(dsHigh[0])}`}. Part of the long rise is simply that more Americans have degrees now.` }),
    src(`Applications: ${A.source}, ${num(A.employers)} US employers, ${A.period}`, A.url),
    src('Job seekers and degrees: Bureau of Labor Statistics, 12-month averages. Degree figures cover people 25 and older.')];
} };

const places = { id: 'places', title: 'Where the jobs are', short: 'Places', render({ state }) {
  const list = Object.entries(MK.state_series).map(([k, a]) => ({ k, level: meanAt(a, a.length - 1) - 100, q: change(a, 13), yoy: change(a, 52) }));
  const byYear = [...list].sort((x, y) => y.yoy - x.yoy), mine = list.find(r => r.k === state), us = metrics('all', 'total');
  const fmt = r => `${MK.states[r.k]} ${pct(r.yoy)}`;
  const metros = [...MK.metros].sort((a, b) => b.now - a.now);
  return [lead(mine ? `${stateName(state)}: job ads in all occupations are ${pct(mine.yoy)} over a year, against ${pct(us.yoy)} nationally.` : `Across all occupations, job ads are ${pct(us.yoy)} nationally over a year.`),
    h('p', { class: 'small', text: 'These count every ad still listed, not only new ones, so they differ from the new-ad figures on the main page.' }),
    h('div', { class: 'd-warn', text: 'State and metro figures cover every occupation together. No public series shows your field in your state.' }),
    title('Fastest-growing states, past year'), h('p', { text: byYear.slice(0, 5).map(fmt).join(' \u00B7 ') }),
    title('Weakest states, past year'), h('p', { text: byYear.slice(-5).reverse().map(fmt).join(' \u00B7 ') }),
    mine ? [title(`${stateName(state)} rank`), h('p', { text: `${ordinal(byYear.indexOf(mine) + 1)} of ${list.length} for one-year growth. ${pct(mine.q)} over 3 months.` })] : null,
    details('All states', table('places', ['State', 'vs Feb 2020', '1 year', '3 months'],
      [...list].sort((a, b) => b.level - a.level).map(r => h('tr', { class: r.k === state ? 'on' : '' }, h('td', { text: MK.states[r.k] }), h('td', { text: pct(r.level) }), h('td', { text: pct(r.yoy) }), h('td', { text: pct(r.q) }))))),
    title('Big metro areas, where 100 is February 2020'),
    bars(metros.map(m => ({ label: m.name.split(/[-,]/)[0], value: m.now, display: String(Math.round(m.now)) }))),
    src('Indeed Hiring Lab, total job ads (new-ad figures are not published by place). State figures are 8-week averages. Metro figures are the latest week.')];
} };

const REASONS = { 'Market/Economic Conditions': 'Economy', 'Artificial Intelligence': 'AI', Closing: 'Closing a site', 'Voluntary Severance/Buyouts': 'Buyouts' };
const layoffs = { id: 'layoffs', title: 'Layoffs', short: 'Layoffs', render() {
  const L = MK.layoffs, year = +L.report.slice(-4), ch = (L.ytd / L.prev_ytd - 1) * 100;
  const industries = L.industries.slice(0, 8), reasons = L.reasons.slice(0, 7), widest = Math.max(...industries.map(x => x.ytd)) * 1.05;
  const offChart = industries.filter(x => x.prev > widest);
  return [lead(`Announced job cuts are ${ch < 0 ? 'down' : 'up'} ${Math.abs(Math.round(ch))}% this year, ${L.ai_ytd > L.ai_prev_ytd ? 'but cuts blamed on AI rose' : 'and cuts blamed on AI fell'} from ${num(L.ai_prev_ytd)} to ${num(L.ai_ytd)}.`),
    h('p', { text: `${num(L.ytd)} cuts announced through ${L.through} ${year}, against ${num(L.prev_ytd)} at the same point in ${year - 1}.` }),
    title(`Industries announcing the most cuts, ${year}`),
    bars(industries.map(x => ({ label: x.name.replace('/', ' / '), value: x.ytd, display: num(x.ytd), mark: x.prev, note: `, against ${num(x.prev)} at the same point in ${year - 1}` })), { max: widest }),
    h('p', { class: 'small', text: `The upright mark is the same point in ${year - 1}.${offChart.length ? ` ${offChart.map(x => `${x.name} had ${num(x.prev)}`).join(', ')}, which runs off the chart.` : ''}` }),
    title('Reasons employers gave'),
    bars(reasons.map(x => ({ label: REASONS[x.name] || x.name, value: x.ytd, display: num(x.ytd) }))),
    title('Announced cuts by month'),
    h('div', { class: 'd-key' }, h('span', {}, h('i', { class: 'now' }), String(year)), h('span', {}, h('i', { class: 'was' }), String(year - 1))),
    yearPairs(L.monthly, L.monthly_prev, year),
    details('See the numbers', table('', ['Month', String(year - 1), String(year)], MONTHS.map((m, i) => h('tr', {}, h('td', { text: m }), h('td', { text: num(L.monthly_prev[i]) }), h('td', { text: L.monthly[i] ? num(L.monthly[i]) : 'not out yet' }))))),
    h('p', { text: `Employers also announced plans to hire ${num(L.hiring_ytd)} people, ${Math.round(L.hiring_seasonal / L.hiring_ytd * 100)}% of them seasonal. Tech companies let go of ${num(MK.reports.tech_layoffs.people)} people in ${MK.reports.tech_layoffs.year} (${MK.reports.tech_layoffs.source}).` }),
    h('p', { text: 'These are plans and announcements, grouped by industry, not by your profession. Some never happen, and many smaller cuts are never announced.' }),
    src(`Challenger, Gray & Christmas, ${L.report} report, published ${date(L.published)}`, L.url)];
} };

const unemployment = { id: 'unemployment', title: 'Unemployment, three ways', short: 'Unemployment', render() {
  const F = MK.fred, T = MK.reports.true_unemployment;
  /* compare the official figures for the same month as the published "true" rate */
  const at = key => (F[key].trend.find(p => p[0] === T.month) || [0, F[key].now])[1];
  const rows = list => bars(list.map(([label, value]) => ({ label, value, display: fixed(value) })));
  return [lead(`Official unemployment was ${fixed(at('unemployment'))} in ${monthYear(T.month)}. The "true" rate was ${fixed(T.all)}.`),
    rows([['Official rate', at('unemployment')], ['Adds part-time and discouraged', at('underemployment')], ['"True" rate (LISEP)', T.all]]),
    h('p', { text: `The "true" rate also counts people earning under $${num(T.pay_floor)} a year as not fully employed. It does not mean that share of people are jobless.` }),
    title('The same gap for people with degrees'),
    rows([["Bachelor's or higher, official", at('degree_unemployment')], ["Bachelor's degree, true rate", T.bachelors], ['Advanced degree, true rate', T.advanced]]),
    h('p', { text: `The typical person out of work has been looking for ${F.weeks_out.now.toFixed(1)} weeks, ${F.weeks_out.now >= F.weeks_out.year_ago ? 'up' : 'down'} from ${F.weeks_out.year_ago.toFixed(1)} a year ago.` }),
    src(`BLS via FRED; ${T.source}`, T.url)];
} };

const ai = { id: 'ai', title: 'AI and remote work', short: 'AI', render() {
  const A = MK.ai_share, R = MK.remote_share;
  return [lead(`${fixed(A.now)} of job ads now mention AI, ${A.now >= A.year_ago ? 'up' : 'down'} from ${fixed(A.year_ago)} a year earlier.`),
    bars([['A year earlier', A.year_ago], ['Latest', A.now]].map(([label, value]) => ({ label, value, display: fixed(value) }))),
    h('p', { text: `Remote or hybrid wording appears in ${fixed(R.now)} of ads, against ${fixed(R.year_ago)} a year earlier. A mention of AI is not evidence that AI replaced or created a job.` }),
    src(`Indeed Hiring Lab AI and remote trackers, through ${date(A.date)}`, 'https://github.com/hiring-lab')];
} };

const method = { id: 'method', title: 'About the data', short: 'About the data', render() {
  const o = MK.openings, full = C.full(), now = season(), items = (cls, list) => h('ul', { class: 'd-list ' + cls }, list.map(text => h('li', { text })));
  const link = (text, url) => h('li', {}, h('a', { href: url, target: '_blank', rel: 'noopener', text }));
  return [title('The job list'), items('', [
      full ? `${num(full.employers)} employers, list built ${date(full.built)}: ${full.own_employers} read from their own job boards, the rest from Stapply\u2019s open dataset of company hiring sites.`
        : `${o.answered} mostly tech employers, read ${date(o.fetched.slice(0, 10))}. We sorted ${num(o.us_roles - o.unmatched)} of ${num(o.us_roles)} US roles into the 20 fields.`,
      'A sample of the market, not all of it. Search local employers and the big job sites too.',
      `A job role, such as a product or business operations title, is found by the words in the job title${full && full.roles ? ', from every title in the data, not only the 20 fields' : ''}. The market trend shown with it is its nearest broad category, not the role itself.`,
      'Pay shown on a role\u2019s jobs comes from the dataset\u2019s pay fields, in the unit the ad used. We don\u2019t read the ad\u2019s text, so an ad can give pay we don\u2019t show. A typical figure needs 5 ads with a fixed salary or full range: each counts at its middle, and hourly, daily, weekly or monthly pay as a full-time year. Most ads give none, and those that do are not a sample of all jobs.',
      'The number beside a job title, in the search box and on the related-title buttons, is from the last daily build, so it can differ a little from the list.',
      `Fields and levels are read from the job title, so some ads are missed or misfiled.${full ? ' In sales, service, operations and logistics, titles that usually mean store, restaurant or driving work are left out, so a few office jobs with those words are missing too.' : ''}`,
      'A state list holds ads that name the state among fewer than 5 states. Ads naming 5 or more are listed apart, since most are national or cover many offices.',
      'Remote means the listing says remote or work from home. A job titled hybrid is not counted. A hybrid or \u201cremote-friendly\u201d location counts only if it also offers remote. This is read from short text, so check the ad.',
      'Ads with the same title at the same employer are shown as one role. A reposted job can still look new, and links aren\u2019t checked one by one.',
    ]),
    h('p', {}, h('a', { href: '#employers', text: 'See the employers we read directly' })),
    title('The trend figures'), items('', [
      'New ads are those posted in the past 7 days. All ads includes older ones still listed.',
      'Every field figure is an 8-week average, which softens, but does not remove, the effect of one unusual week.',
      'Up or down is the sign of the rounded figure. A headline states it only when it holds with and without holiday weeks. No threshold sorts changes into rising or falling.',
      'Indeed adjusts for the usual seasonal pattern, but holidays can still move a reading. New ads dipped in the weeks after Thanksgiving, Christmas and Labor Day in every year from 2021 to 2025.',
      `Before that adjustment, new ads across all jobs usually run ${againstAverage(now.pct[now.now])} in ${now.nowName}.`,
      'Indeed revises past values, so a figure can shift a little from one update to the next.',
      'In the comparison list, higher means faster growth in ads, not more ads. It does not mean a better move for you.',
    ]),
    title('Pay'), items('', [
      'From the Bureau of Labor Statistics\u2019 yearly survey of employers, matched to each field by the closest government job titles. City pay can differ from the state\u2019s.',
      'It covers people in work at every level of experience: not starting pay, and not pay offered in ads.',
      '\u201cTypical\u201d is the middle earner: half earn more and half earn less.',
      'Many office jobs have no government title of their own, so the closest titles are shown. A title with no published figure for your state is left out of the table.',
    ]),
    title('What changed from the earlier dashboard'),
    h('p', { text: 'The earlier dashboard compared all job ads in the latest week with the same week a year before. This page counts new ads, which show what employers are posting now, and averages 8 weeks. So a field\u2019s figure can differ from what you saw before, and some change direction. The \u201cAll ads\u201d switch on the comparison list is closest to the old measure.' }),
    title('What this cannot tell you'), items('', [
      'Job ads are not hires, and not every ad is a real vacancy.',
      'No figure here is your personal chance of getting a job.',
      'The 20 fields cover office work only. Medical, legal, teaching, trades, retail and similar jobs are mostly left out. National, state and layoff totals still include every kind of job.',
      'National field trends are not your local field trend.',
      'The suggestions are general, not career advice for your situation.',
    ]),
    title('Your choices'), h('p', { text: 'Your field, state and ticks are saved only on this device.' }),
    title('Sources'), h('ul', { class: 'd-list' }, link('Indeed Hiring Lab (CC BY 4.0)', 'https://github.com/hiring-lab/job_postings_tracker'), link('FRED: Bureau of Labor Statistics and Department of Labor data', 'https://fred.stlouisfed.org'),
      link('Bureau of Labor Statistics: pay by job title', 'https://www.bls.gov/oes/'),
      link('Challenger, Gray & Christmas', MK.layoffs.url), link(MK.reports.true_unemployment.source, MK.reports.true_unemployment.url), link(MK.reports.applications.source, MK.reports.applications.url), link(MK.reports.tech_layoffs.source, MK.reports.tech_layoffs.url)),
    title('Freshness'), h('p', { text: `Indeed\u2019s trend figures run to ${date(MK.meta.through, { month: 'long', day: 'numeric', year: 'numeric' })}; Indeed publishes them some days or weeks behind. The page data was built ${date(MK.meta.built.slice(0, 10))}${full ? ` and the job list ${date(full.built)}${full.built > MK.meta.through ? ', so the jobs are newer than the trend' : ''}` : ''}. Unemployment reports and layoffs are updated by hand, so check their dates.` }),
    title('Checks passed on this build'), items('ok', MK.checks),
    h('p', {}, h('a', { href: 'https://github.com/razar04/razar04.github.io/blob/main/scripts/update_data.py', target: '_blank', rel: 'noopener', text: 'Read the code' }), '. Built with Claude.')];
} };

return [wider, employers, timing, competition, places, layoffs, unemployment, ai, method];
};
