{
const $ = i => document.getElementById(i), NS = 'http://www.w3.org/2000/svg';
const el = (t, a = {}, ...kids) => { const e = document.createElement(t); for (const k in a) k === 'text' ? e.textContent = a[k] : e.setAttribute(k, a[k]); e.append(...kids); return e; };
const sv = (t, a = {}, text) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (text != null) e.textContent = text; return e; };
const num = v => Math.round(v).toLocaleString('en-US'), sign = (v, d = 0) => (v > 0 ? '+' : '') + v.toFixed(d) + '%';
let Y = '';
const K = v => v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e4 ? Math.round(v / 1e3) + 'K' : num(v);
const date = (d, o = { month: 'long', day: 'numeric', year: 'numeric' }) => new Date(d + 'T12:00').toLocaleDateString('en-US', o);
const month = d => date(d, { month: 'long', year: 'numeric' });
const STATES = { al:'Alabama',ak:'Alaska',az:'Arizona',ar:'Arkansas',ca:'California',co:'Colorado',ct:'Connecticut',de:'Delaware',dc:'the District of Columbia',fl:'Florida',ga:'Georgia',hi:'Hawaii',id:'Idaho',il:'Illinois',in:'Indiana',ia:'Iowa',ks:'Kansas',ky:'Kentucky',la:'Louisiana',me:'Maine',md:'Maryland',ma:'Massachusetts',mi:'Michigan',mn:'Minnesota',ms:'Mississippi',mo:'Missouri',mt:'Montana',ne:'Nebraska',nv:'Nevada',nh:'New Hampshire',nj:'New Jersey',nm:'New Mexico',ny:'New York',nc:'North Carolina',nd:'North Dakota',oh:'Ohio',ok:'Oklahoma',or:'Oregon',pa:'Pennsylvania',ri:'Rhode Island',sc:'South Carolina',sd:'South Dakota',tn:'Tennessee',tx:'Texas',ut:'Utah',vt:'Vermont',va:'Virginia',wa:'Washington state',wv:'West Virginia',wi:'Wisconsin',wy:'Wyoming' };
const POS = { ak:[1,1],me:[1,12],vt:[2,11],nh:[2,12],wa:[3,2],id:[3,3],mt:[3,4],nd:[3,5],mn:[3,6],il:[3,7],wi:[3,8],mi:[3,9],ny:[3,10],ri:[3,11],ma:[3,12],or:[4,2],nv:[4,3],wy:[4,4],sd:[4,5],ia:[4,6],in:[4,7],oh:[4,8],pa:[4,9],nj:[4,10],ct:[4,11],ca:[5,2],ut:[5,3],co:[5,4],ne:[5,5],mo:[5,6],ky:[5,7],wv:[5,8],va:[5,9],md:[5,10],de:[5,11],az:[6,3],nm:[6,4],ks:[6,5],ar:[6,6],tn:[6,7],nc:[6,8],sc:[6,9],dc:[6,10],ok:[7,5],la:[7,6],ms:[7,7],al:[7,8],ga:[7,9],hi:[8,1],tx:[8,5],fl:[8,10] };
const GROUPS = [
  ['Software Development','IT Systems & Solutions','IT Infrastructure, Operations & Support','Data & Analytics','Project Management','Scientific Research & Development'],
  ['Data & Analytics','Accounting','Banking & Finance','Insurance','Project Management','Management','Social Science'],
  ['Marketing','Media & Communications','Arts & Entertainment','Sales','Project Management'],
  ['Sales','Customer Service','Retail','Insurance','Banking & Finance','Management'],
  ['Human Resources','Administrative Assistance','Legal','Management','Project Management','Accounting'],
  ['Mechanical Engineering','Electrical Engineering','Civil Engineering','Industrial Engineering','Architecture','Aviation','Production & Manufacturing'],
  ['Construction','Installation & Maintenance','Production & Manufacturing','Loading & Stocking','Logistic Support','Driving','Cleaning & Sanitation'],
  ['Physicians & Surgeons','Nursing','Therapy','Medical Technician','Medical Information','Pharmacy','Dental','Personal Care & Home Health'],
  ['Education & Instruction','Childcare','Community & Social Service','Social Science','Personal Care & Home Health'],
  ['Food Preparation & Service','Hospitality & Tourism','Retail','Cleaning & Sanitation','Customer Service','Security & Public Safety'],
];
const METROS = ['New York','Los Angeles','Chicago','Dallas','Houston','Washington-','Philadelphia','Miami','Atlanta','Boston','Phoenix','San Francisco','Seattle','Minneapolis','Denver','Austin'];

const tip = $('tip');
function hint(node, make) {
  const show = e => {
    const [a, b] = make(e); tip.replaceChildren(el('b', { text: a }), b || ''); tip.style.opacity = 1;
    const box = node.getBoundingClientRect(), x = e.clientX ?? box.left + box.width / 2, y = e.clientY ?? box.top;
    tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, x + 14)) + 'px';
    tip.style.top = Math.max(8, y - tip.offsetHeight - 12) + 'px';
  };
  node.addEventListener('pointermove', show); node.addEventListener('focus', show);
  for (const x of ['pointerleave', 'blur']) node.addEventListener(x, () => { tip.style.opacity = 0; });
}

fetch('data/market.json').then(r => { if (!r.ok) throw 0; return r.json(); }).then(run).catch(e => { console.error(e); $('bad').style.display = 'block'; });

function run(d) {
  const p = d.postings, F = d.fred, C = d.challenger, B = d.boards, fields = p.fields;
  Y = C.report.slice(-4); const PY = +Y - 1;
  const last = k => F[k].at(-1)[1], when = k => F[k].at(-1)[0];
  const ago = k => { const t = new Date(when(k) + 'T12:00'); t.setFullYear(t.getFullYear() - 1); const s = t.toISOString().slice(0, 10); return F[k].filter(x => x[0] <= s).at(-1)[1]; };
  const avg = (k, y) => { const v = F[k].filter(x => x[0].startsWith(y)).map(x => x[1]); return v.reduce((a, b) => a + b, 0) / v.length; };
  const since = (k, better) => { const now = last(k), old = F[k].slice(0, -1).filter(x => better(x[1], now)).at(-1); return old ? month(old[0]) : 'at least 2019'; };
  const field = n => fields.find(f => f.name === n);

  /* ---------- headline ---------- */
  const lowFire = last('layoff_rate') <= avg('layoff_rate', '2019'), lowHire = last('hires_rate') < avg('hires_rate', '2019'), longer = last('weeks_out') > ago('weeks_out');
  $('h1').textContent = lowFire && lowHire ? 'Layoffs are low. So is hiring.' : lowFire ? 'Layoffs are low and hiring is strong.' : lowHire ? 'Layoffs are up and hiring is slow.' : 'More layoffs, but plenty of hiring.';
  $('lead').textContent = `Unemployment is ${last('unemployment').toFixed(1)}%, which sounds ${last('unemployment') < 4.5 ? 'fine' : 'rough'}. But the typical person out of work has been looking for ${last('weeks_out').toFixed(1)} weeks, ${longer ? 'up' : 'down'} from ${ago('weeks_out').toFixed(1)} a year ago.`;
  const kpis = [
    ['Unemployment rate', 'unemployment', v => v.toFixed(1) + '%'], ['Job openings', 'openings', v => (v / 1e3).toFixed(1) + 'M'],
    ['Workers hired in a month', 'hires_rate', v => v.toFixed(1) + '%'], ['Workers laid off in a month', 'layoff_rate', v => v.toFixed(1) + '%'],
    ['Typical weeks out of work', 'weeks_out', v => v.toFixed(1)]];
  $('kpi').replaceChildren(...kpis.map(([t, k, f]) => {
    const pts = F[k].filter(x => x[0] >= '2022'), v = pts.map(x => x[1]), a = Math.min(...v), b = Math.max(...v), W = 200;
    const xy = pts.map((q, i) => [i / (pts.length - 1) * W, 30 - (q[1] - a) / (b - a || 1) * 26]);
    const s = sv('svg', { viewBox: `0 0 ${W} 34`, preserveAspectRatio: 'none', role: 'img', 'aria-label': `${t} since 2022` });
    s.append(sv('path', { d: 'M' + xy.map(q => q.map(n => n.toFixed(1)).join(' ')).join('L'), fill: 'none', stroke: '#8fa8d2', 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke' }));
    hint(s, e => { const r = s.getBoundingClientRect(), i = Math.max(0, Math.min(pts.length - 1, Math.round(((e.clientX ?? r.right) - r.left) / r.width * (pts.length - 1)))); return [f(pts[i][1]), month(pts[i][0])]; });
    return el('li', {}, el('span', { text: t }), el('b', { text: f(last(k)) }), el('small', { text: `${month(when(k))}. A year earlier: ${f(ago(k))}` }), s);
  }));

  /* ---------- takeaways: each one only appears while the numbers still support it ---------- */
  const names = l => l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' + l.at(-1) : l[0], low = fields.slice(-5).reverse(), top = fields.slice(0, 5);
  const soft = field('Software Development'), hands = fields.filter(f => f.now < 100).length, L = [];
  if (lowFire && lowHire) L.push(['If you have a job, it looks safer than the headlines suggest.', `About ${last('layoff_rate').toFixed(1)}% of workers are laid off in a month, compared with ${avg('layoff_rate', '2019').toFixed(1)}% in 2019. New jobless claims were ${num(last('claims'))} in the week ending ${date(when('claims'), { month: 'long', day: 'numeric' })}.`]);
  if (longer) L.push(["If you don't have a job, expect a longer search.", `The typical time spent looking is the longest since ${since('weeks_out', (a, b) => a >= b)}, and ${last('long_term_share').toFixed(0)}% of unemployed people have been looking for more than six months. Plan your savings around that.`]);
  L.push([`${low[0].name} has the biggest hole to climb out of.`, `Of the ${fields.length} corporate fields here, the five furthest below February 2020 are ${names(low.map(f => f.name))}. The five furthest above are ${names(top.map(f => f.name))}.`]);
  if (soft.yoy > p.us.yoy + 3) L.push(['Tech hiring is coming back, from a low base.', `Software postings are up ${soft.yoy.toFixed(0)}% in a year, against ${p.us.yoy.toFixed(0)}% for all US jobs. They're still ${Math.abs(soft.now - 100).toFixed(0)}% ${soft.now < 100 ? 'below' : 'above'} where they were in February 2020.`]);
  L.push(['AI is showing up in both layoffs and job ads.', `Employers named AI for ${num(C.ai_ytd)} announced cuts in ${Y}, ${(C.ai_ytd / C.ytd * 100).toFixed(0)}% of the total. Meanwhile ${p.ai_share.now.toFixed(1)}% of job ads mention AI, ${p.ai_share.now > p.ai_share.year_ago ? 'up' : 'down'} from ${p.ai_share.year_ago.toFixed(1)}% a year earlier.`]);
  L.push(['Big hiring announcements are mostly holiday jobs.', `Employers announced plans to hire ${num(C.hiring_ytd)} people in ${Y}, but ${(C.hiring_seasonal / C.hiring_ytd * 100).toFixed(0)}% of those are seasonal.`]);
  $('learn').replaceChildren(...L.map(([a, b]) => el('li', {}, el('h3', { text: a }), el('p', { text: b }))));

  /* ---------- your field ---------- */
  const fs = $('f'), ss = $('s');
  fs.append(...[...fields].sort((a, b) => a.name.localeCompare(b.name)).map(f => el('option', { value: f.name, text: f.name })));
  ss.append(el('option', { value: '', text: 'All of the US' }), ...p.states.map(s => [s.name, STATES[s.name]]).sort((a, b) => a[1].localeCompare(b[1])).map(([k, n]) => el('option', { value: k, text: n })));
  fs.value = field('Data & Analytics') ? 'Data & Analytics' : fields[0].name;

  function lineChart() {
    const f = field(fs.value), s = $('line'), W = s.clientWidth, H = 320, l = 38, r = 46, t = 14, b = 28;
    s.setAttribute('viewBox', `0 0 ${W} ${H}`); s.replaceChildren();
    const all = [...f.series, ...p.us.series], hi = Math.ceil(Math.max(...all) / 50) * 50, lo = Math.floor(Math.min(...all) / 50) * 50, n = p.dates.length;
    const X = i => l + i / (n - 1) * (W - l - r), Y = v => t + (hi - v) / (hi - lo) * (H - t - b);
    for (let v = lo; v <= hi; v += 50) { s.append(sv('path', { d: `M${l} ${Y(v)}H${W - r}`, stroke: v === 100 ? '#6f7d91' : '#1f2a3d', 'stroke-dasharray': v === 100 ? '6 4' : 'none' }), sv('text', { x: l - 8, y: Y(v) + 4, 'text-anchor': 'end' }, v)); }
    p.dates.forEach((q, i) => { if (i && q.slice(0, 4) !== p.dates[i - 1].slice(0, 4) && (W > 520 || q.slice(0, 4) % 2 === 0)) s.append(sv('text', { x: X(i), y: H - 6, 'text-anchor': 'middle' }, q.slice(0, 4))); });
    const path = a => 'M' + a.map((v, i) => `${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('L');
    s.append(sv('path', { d: path(p.us.series), fill: 'none', stroke: '#aeb8c5', 'stroke-width': 2, 'stroke-linejoin': 'round' }), sv('path', { d: path(f.series), fill: 'none', stroke: '#4c8dff', 'stroke-width': 3, 'stroke-linejoin': 'round' }));
    const close = Math.abs(Y(f.now) - Y(p.us.now)) < 17, off = close ? (f.now >= p.us.now ? -8 : 8) : 0;
    s.append(sv('circle', { cx: X(n - 1), cy: Y(f.series.at(-1)), r: 5, fill: '#4c8dff', stroke: '#071022', 'stroke-width': 2 }), sv('text', { x: X(n - 1) + 9, y: Y(f.series.at(-1)) + 5 + off, class: 's' }, Math.round(f.now)), sv('text', { x: X(n - 1) + 9, y: Y(p.us.series.at(-1)) + 5 - off }, Math.round(p.us.now)));
    const cross = sv('path', { stroke: '#fff', opacity: 0 }), hit = sv('rect', { x: l, y: 0, width: W - l - r, height: H, fill: 'transparent' }); s.append(cross, hit);
    hint(hit, e => { const q = s.getBoundingClientRect(), i = Math.max(0, Math.min(n - 1, Math.round(((e.clientX ?? q.right) - q.left - l) / (W - l - r) * (n - 1)))); cross.setAttribute('d', `M${X(i)} ${t}V${H - b}`); cross.setAttribute('opacity', .5); return [date(p.dates[i]), `${f.name}: ${Math.round(f.series[i])}. All US jobs: ${Math.round(p.us.series[i])}.`]; });
    hit.addEventListener('pointerleave', () => cross.setAttribute('opacity', 0));
  }

  function reading() {
    const f = field(fs.value), high = f.now >= 100, fast = f.yoy >= p.us.yoy, rank = fields.indexOf(f) + 1, st = p.states.find(s => s.name === ss.value);
    const gap = `${Math.abs(Math.round(f.now - 100))}% ${high ? 'more' : 'fewer'} job postings than in February 2020`, pace = `${f.yoy >= 0 ? 'grew' : 'fell'} ${Math.abs(f.yoy).toFixed(0)}% over the past year, against ${p.us.yoy.toFixed(0)}% for all US jobs`;
    const [title, advice] = high && fast ? ['In demand, and still speeding up.', 'You likely have some bargaining power. Compare more than one offer and ask about pay early.']
      : high ? ['Plenty of jobs, but growth has cooled.', "Openings are still above normal, so this is a fair time to move. Waiting for it to get even better isn't a safe bet."]
      : fast ? ['Below normal, but recovering.', 'The direction is good. There are still fewer openings than in 2020, so referrals and proof of your work matter more than sending more applications.']
      : ["Still in a hole, and not climbing fast.", 'Expect a slow search. Widen it: look at nearby fields that use the same skills, and at companies outside your usual industry.'];
    const near = [...new Set(GROUPS.filter(g => g.includes(f.name)).flat())].map(field).filter(x => x && x !== f && x.now > f.now + 5).sort((a, b) => b.now - a.now).slice(0, 4);
    const dl = el('dl'), add = (a, b) => dl.append(el('div', {}, el('dt', { text: a }), el('dd', { text: b })));
    add('Rank among corporate fields', `${rank} of ${fields.length}`); add('Past 3 months', sign(f.q, 1)); add('Past year', sign(f.yoy, 1));
    if (f.wage != null) add('Advertised pay, past year', sign(f.wage, 1));
    if (st) add(`${STATES[st.name]}, all jobs`, `${Math.round(st.now)} (${sign(st.yoy, 0)} past year)`);
    const out = [el('h3', { text: title }), el('p', { text: `${f.name} has ${gap}. Postings ${pace}.` }), el('p', { text: advice }), dl];
    if (near.length) { const box = el('div', { class: 'near' }); near.forEach(x => { const b = el('button', { class: 'chip', type: 'button', text: `${x.name} ${Math.round(x.now)}` }); b.onclick = () => choose(x.name); box.append(b); }); out.push(el('p', { text: 'Nearby fields holding up better:' }), box); }
    $('read').replaceChildren(...out); $('lt').textContent = `${f.name}: job postings since 2020`; $('k1').textContent = f.name;
  }
  function choose(n) { fs.value = n; reading(); lineChart(); quad(); }
  fs.onchange = () => choose(fs.value); ss.onchange = () => { reading(); tiles(); };
  $('s1').textContent = `Indeed Hiring Lab, seasonally adjusted, through ${date(p.date)}. State figures cover all jobs, not just your field.`;

  /* ---------- all fields ---------- */
  function quad() {
    const s = $('quad'), W = s.clientWidth, H = W < 600 ? 460 : 560, l = 44, r = 16, t = 26, b = 44; s.setAttribute('height', H); s.setAttribute('viewBox', `0 0 ${W} ${H}`); s.replaceChildren();
    const xs = fields.map(f => f.now), ys = fields.map(f => f.yoy), x0 = Math.floor(Math.min(...xs) / 20) * 20 - 10, x1 = Math.ceil(Math.max(...xs) / 20) * 20 + 10, y0 = Math.floor(Math.min(...ys) / 10) * 10, y1 = Math.ceil(Math.max(...ys) / 10) * 10;
    const X = v => l + (v - x0) / (x1 - x0) * (W - l - r), Y = v => t + (y1 - v) / (y1 - y0) * (H - t - b);
    s.append(sv('rect', { x: X(100), y: t, width: W - r - X(100), height: Y(p.us.yoy) - t, fill: '#4c8dff', opacity: .09 }));
    for (let v = y0; v <= y1; v += 10) s.append(sv('path', { d: `M${l} ${Y(v)}H${W - r}`, stroke: '#1c2636' }), sv('text', { x: l - 8, y: Y(v) + 4, 'text-anchor': 'end' }, sign(v)));
    for (let v = Math.ceil(x0 / 20) * 20; v <= x1; v += W < 600 ? 40 : 20) s.append(sv('text', { x: X(v), y: H - 22, 'text-anchor': 'middle' }, sign(v - 100)));
    s.append(sv('path', { d: `M${X(100)} ${t}V${H - b}`, stroke: '#8b95a4', 'stroke-dasharray': '6 4', 'stroke-width': 1.5 }), sv('path', { d: `M${l} ${Y(p.us.yoy)}H${W - r}`, stroke: '#8b95a4', 'stroke-dasharray': '6 4', 'stroke-width': 1.5 }));
    s.append(sv('text', { x: W - r, y: H - 3, 'text-anchor': 'end' }, 'Job postings compared with February 2020'), sv('text', { x: l, y: 13 }, 'Growth over the past year'), sv('text', { x: W - r - 4, y: t + 18, 'text-anchor': 'end' }, W < 600 ? 'High and growing' : 'More jobs than 2020, growing faster than average'), sv('text', { x: l + 4, y: Y(p.us.yoy) - 7 }, `All US jobs ${sign(p.us.yoy)}`));
    const boxes = [[l, Y(p.us.yoy) - 22, 120]], want = [...fields].sort((a, b) => (b.name === fs.value) - (a.name === fs.value) || Math.hypot((b.now - 100) / 50, (b.yoy - p.us.yoy) / 15) - Math.hypot((a.now - 100) / 50, (a.yoy - p.us.yoy) / 15));
    const dots = fields.map(f => [X(f.now), Y(f.yoy)]), labels = [];
    want.slice(0, W < 600 ? 7 : 18).forEach((f, k) => {
      const on = f.name === fs.value, name = f.name.replace('IT Infrastructure, Operations & Support', 'IT support').replace('Scientific Research & Development', 'Scientific research').replace('IT Systems & Solutions', 'IT systems').replace('Personal Care & Home Health', 'Home health'), w = name.length * 7.1, x = X(f.now), y = Y(f.yoy);
      for (const [bx, by, a] of [[x + 11, y - 9, 'start'], [x - 11 - w, y - 9, 'end'], [x - w / 2, y - 28, 'middle'], [x - w / 2, y + 10, 'middle']]) {
        if (bx < l || bx + w > W - 2 || by < t) continue;
        if (boxes.some(q => bx < q[0] + q[2] && bx + w > q[0] && by < q[1] + 18 && by + 18 > q[1]) || dots.some(([dx, dy]) => (dx !== x || dy !== y) && dx > bx - 6 && dx < bx + w + 6 && dy > by - 5 && dy < by + 22)) continue;
        boxes.push([bx, by, w]); labels.push(sv('text', { x: a === 'start' ? bx : a === 'end' ? bx + w : bx + w / 2, y: by + 14, 'text-anchor': a, class: on ? 's' : '' }, name)); break;
      }
    });
    fields.forEach(f => {
      const on = f.name === fs.value, g = sv('g', { class: 'dot', tabindex: 0, role: 'button', 'aria-label': `${f.name}: ${sign(f.now - 100)} versus February 2020, ${sign(f.yoy)} over the past year` });
      g.append(sv('circle', { cx: X(f.now), cy: Y(f.yoy), r: 14, fill: 'transparent' }), sv('circle', { cx: X(f.now), cy: Y(f.yoy), r: on ? 8 : 5.5, fill: on ? '#4c8dff' : '#aeb8c5', stroke: on ? '#fff' : '#0a0f18', 'stroke-width': 2 }));
      hint(g, () => [f.name, `${sign(f.now - 100)} vs February 2020, ${sign(f.yoy)} past year`]);
      const go = () => { choose(f.name); $('field').scrollIntoView(); }; g.addEventListener('click', go); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      s.append(g);
    });
    labels.forEach(x => { x.style.pointerEvents = 'none'; s.append(x); });
  }
  $('ft').tBodies[0].append(...fields.map(f => el('tr', {}, el('td', { text: f.name }), el('td', { text: sign(f.now - 100, 0) }), el('td', { text: sign(f.yoy, 1) }), el('td', { text: sign(f.q, 1) }))));

  /* ---------- layoffs ---------- */
  const ch = (C.ytd / C.prev_ytd - 1) * 100, bar = (n, w, v, prev, over) => { const t = el('div', { class: 't' }, el('i', { style: `width:${w}%` })); if (prev != null) t.append(el('u', { style: `left:min(${prev}%,calc(100% - 3px))` })); return el('li', {}, el('span', { text: n }), t, el('em', { text: v })); };
  $('ch').textContent = `Announced layoffs are ${ch < 0 ? 'down' : 'up'} ${Math.abs(ch).toFixed(0)}% in ${Y}`;
  const inds = [...C.industries].sort((a, b) => b.ytd - a.ytd).slice(0, 13), mx = inds[0].ytd * 1.02, gov = C.industries.find(x => x.name === 'Government');
  $('cs').textContent = `US employers announced ${num(C.ytd)} cuts through ${C.through}, against ${num(C.prev_ytd)} at the same point in ${PY}.${gov.prev - gov.ytd > (C.prev_ytd - C.ytd) / 2 ? ` Most of that drop is government: ${num(gov.prev)} cuts in ${PY}, ${num(gov.ytd)} in ${Y}.` : ''} ${inds[0].name} leads all industries, with ${(inds[0].ytd / C.ytd * 100).toFixed(0)}% of all cuts.`;
  $('ind').replaceChildren(...inds.map(x => { const li = bar(x.name.replace('/', ' / '), x.ytd / mx * 100, K(x.ytd), Math.min(100, x.prev / mx * 100)); li.tabIndex = 0; hint(li, () => [x.name, `${num(x.ytd)} in ${Y}, ${num(x.prev)} at this point in ${PY}${x.prev > mx ? ' (runs off the chart)' : ''}`]); return li; }));
  const reas = [...C.reasons].sort((a, b) => b.ytd - a.ytd).slice(0, 7);
  $('rea').replaceChildren(...reas.map(x => { const li = bar(x.name.replace('Market/Economic Conditions', 'Economy').replace('Artificial Intelligence', 'AI').replace('Closing', 'Closing a site').replace('Voluntary Severance/Buyouts', 'Buyouts'), x.ytd / reas[0].ytd * 100, K(x.ytd)); li.tabIndex = 0; hint(li, () => [x.name, `${num(x.ytd)} cuts, ${(x.ytd / C.ytd * 100).toFixed(0)}% of the ${Y} total`]); return li; }));
  function months() {
    const s = $('mon'), W = s.clientWidth, H = 220, l = 42, b = 24, t = 10, m = 'JFMAMJJASOND', hi = 300000, w = (W - l) / 12, Y = v => t + (1 - v / hi) * (H - t - b); s.setAttribute('viewBox', `0 0 ${W} ${H}`); s.replaceChildren();
    for (const v of [0, 100000, 200000, 300000]) s.append(sv('path', { d: `M${l} ${Y(v)}H${W}`, stroke: '#1c2636' }), sv('text', { x: l - 7, y: Y(v) + 4, 'text-anchor': 'end' }, v ? v / 1000 + 'K' : 0));
    [...m].forEach((c, i) => {
      const x = l + i * w, k = Math.min(13, w * .36), g = sv('g', { tabindex: 0 }), A = C.monthly_prev[i], Z = C.monthly[i];
      g.append(sv('rect', { x, y: t, width: w, height: H - t - b, fill: 'transparent' }));
      [[A, '#7d8898', 0], [Z, '#4c8dff', 1]].forEach(([v, c2, j]) => { if (v) g.append(sv('path', { d: `M${x + w / 2 - k - 1 + j * (k + 2)} ${Y(0)}V${Y(v) + 3}q0-3 3-3h${k - 6}q3 0 3 3V${Y(0)}z`, fill: c2 })); });
      hint(g, () => [new Date(+Y, i).toLocaleDateString('en-US', { month: 'long' }), `${Y}: ${Z ? num(Z) : 'not out yet'}. ${PY}: ${num(A)}.`]);
      s.append(g, sv('text', { x: x + w / 2, y: H - 5, 'text-anchor': 'middle' }, c));
    });
  }
  $('s2').textContent = `Challenger, Gray & Christmas, ${C.report} report, published ${date(C.published)}. Counts plans employers announced, not people already let go. Government's ${PY} mark runs off the chart.`; $('cg').href = C.url;

  /* ---------- companies ---------- */
  const total = B.companies.reduce((a, c) => a + c.open, 0), fresh = B.companies.reduce((a, c) => a + (c.new30 || 0), 0); let all = false;
  $('hs').textContent = `I count open roles on ${B.companies.length} company job boards, worldwide. Right now that's ${num(total)} roles, and ${(fresh / total * 100).toFixed(0)}% were posted in the last 30 days. A high share of new posts is a better sign than a big number: old ads may not mean active hiring.`;
  $('fn').append(el('option', { value: '', text: 'All roles' }), ...B.functions.map(f => el('option', { value: f, text: f })));
  function companies() {
    const fn = $('fn').value, q = $('q').value.trim().toLowerCase();
    const list = B.companies.map(c => ({ ...c, n: fn ? c.mix[fn] || 0 : c.open, k: fn ? c.fresh[fn] || 0 : c.new30 })).filter(c => c.n && c.name.toLowerCase().includes(q)).sort((a, b) => b.n - a.n);
    $('ct').tBodies[0].replaceChildren(...list.slice(0, all || q ? 999 : 15).map(c => { const s = Math.round(c.k / c.n * 100); return el('tr', {}, el('td', {}, el('a', { href: c.url, target: '_blank', rel: 'noopener', text: c.name })), el('td', { text: num(c.n) }), el('td', {}, `${num(c.k)} (${s}%)`, el('span', { class: 'm' }, el('i', { style: `width:${s}%` })))); }));
    if (!list.length) $('ct').tBodies[0].append(el('tr', {}, el('td', { colspan: 3, text: 'No matching company on this list.' })));
    $('more').style.display = !q && list.length > 15 ? '' : 'none'; $('more').textContent = all ? 'Show fewer' : `Show all ${list.length} companies`;
  }
  $('fn').onchange = $('q').oninput = companies; $('more').onclick = () => { all = !all; companies(); }; companies();
  $('s3').textContent = `Counted ${date(d.built.slice(0, 10))} from public Greenhouse, Ashby and Lever job boards.`;

  /* ---------- places ---------- */
  const sv0 = Math.min(...p.states.map(s => s.now)), sv1 = Math.max(...p.states.map(s => s.now)), stops = [[38, 48, 62], [40, 73, 127], [76, 141, 255], [195, 216, 255]];
  const shade = v => { const t = (v - sv0) / (sv1 - sv0) * 3, i = Math.min(2, Math.floor(t)), k = t - i; return stops[i].map((c, j) => Math.round(c + (stops[i + 1][j] - c) * k)); };
  function tiles() {
    $('tiles').replaceChildren(...p.states.map(s => { const [r, c] = POS[s.name], k = shade(s.now), b = el('button', { type: 'button', 'aria-pressed': ss.value === s.name, 'aria-label': `${STATES[s.name]}: ${Math.round(s.now)}`, style: `grid-area:${r}/${c};background:rgb(${k});color:${k[0] * .3 + k[1] * .59 + k[2] * .11 > 128 ? '#07090d' : '#fff'}` }, s.name.toUpperCase(), el('small', { text: Math.round(s.now) }));
      hint(b, () => [STATES[s.name], `${Math.round(s.now)}, ${sign(s.yoy, 1)} over the past year`]); b.onclick = () => { ss.value = s.name; reading(); tiles(); }; return b; }));
  }
  $('lo').textContent = Math.round(sv0); $('hi').textContent = Math.round(sv1);
  const nm = l => names(l.map(s => STATES[s.name]));
  $('ws').textContent = `${nm(p.states.slice(0, 3))} are furthest above their pre-pandemic level. The furthest below are ${nm(p.states.slice(-3).reverse())}. This compares each place with its own past, so a high number doesn't mean the most jobs.`;
  const mets = METROS.map(m => p.metros.find(x => x.name.startsWith(m))).filter(Boolean).sort((a, b) => b.now - a.now), mm = Math.max(...mets.map(m => m.now));
  $('metro').replaceChildren(...mets.map(m => { const li = bar(m.name.split(/[-,]/)[0], m.now / mm * 100, Math.round(m.now), 100 / mm * 100); li.tabIndex = 0; hint(li, () => [m.name, `${Math.round(m.now)}, ${sign(m.yoy, 1)} over the past year. The marker is February 2020.`]); return li; }));

  $('checks').replaceChildren(...d.checks.map(c => el('li', { class: c.ok ? 'ok' : '', text: c.name })));
  document.querySelectorAll('[data-y]').forEach(e => { e.textContent = e.dataset.y === '0' ? Y : PY; });
  $('built').textContent = `Last updated ${date(d.built.slice(0, 10))}`;
  choose(fs.value); tiles(); months();
  let w = innerWidth; const resized = () => { if (innerWidth !== w) { w = innerWidth; lineChart(); quad(); months(); } }; addEventListener('resize', resized);
  document.fonts?.ready.then(() => { lineChart(); quad(); months(); });
}
const nav = document.querySelector('.nav'), on = () => nav.classList.toggle('on', scrollY > 20); on(); addEventListener('scroll', on, { passive: true });
}
