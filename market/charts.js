/* Charts drawn as SVG and plain elements. Colours come from app.css, so they follow light and dark. */
window.charts = (() => {
'use strict';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthYear = iso => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

/* drawn at roughly the size it is shown, so text stays the same size on a phone and a desktop */
const wide = () => window.innerWidth >= 960;
function step(span) {
  const raw = span / 4, size = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map(n => n * size).find(n => n >= raw);
}

/* series: [{name, values, color}], all on the dates given. unit: printed after a value. base: a reference line. */
function line({ dates, series, unit = '', base = null, label, digits = 0 }) {
  const W = wide() ? 640 : 360, H = wide() ? 260 : 210, L = 34, R = 8, T = 10, B = 22;
  const every = series.flatMap(s => s.values).filter(v => v != null);
  let lo = Math.min(...every, base ?? Infinity), hi = Math.max(...every, base ?? -Infinity);
  const gap = step(hi - lo || 1);
  lo = Math.floor(lo / gap) * gap; hi = Math.ceil(hi / gap) * gap;
  const x = i => L + (i / (dates.length - 1)) * (W - L - R), y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const grid = [];
  for (let v = lo; v <= hi + gap / 2; v += gap) {
    grid.push(`<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="tick" x="${L - 5}" y="${y(v) + 3}" text-anchor="end">${+v.toFixed(1)}</text>`);
  }
  const years = dates.map((d, i) => [d.slice(0, 4), i]).filter(([yr, i]) => i && yr !== dates[i - 1].slice(0, 4));
  const ticks = years.map(([yr, i]) => `<text class="tick" x="${x(i)}" y="${H - 6}" text-anchor="middle">${yr}</text>`);
  const paths = series.map(s => {
    const d = s.values.map((v, i) => (v == null ? '' : `${i && s.values[i - 1] != null ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`)).join('');
    const last = s.values.findLastIndex(v => v != null);      // a source can lag: the dot sits on its last real month
    return `<path class="line" style="stroke:var(${s.color})" d="${d}"/><circle cx="${x(last)}" cy="${y(s.values[last])}" r="4" style="fill:var(${s.color})" class="dot"/>`;
  });
  const data = esc(JSON.stringify({ dates, unit, digits, series: series.map(s => ({ name: s.name, color: s.color, values: s.values })), L, R, W }));
  const legend = series.length > 1 ? `<div class="legend">${series.map(s => `<span><i style="background:var(${s.color})"></i>${esc(s.name)} <b>${s.latest ?? s.values.findLast(v => v != null).toFixed(digits) + unit}</b></span>`).join('')}</div>` : '';
  return `${legend}<figure class="plot" data-line="${data}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${grid.join('')}${ticks.join('')}
    ${base != null ? `<line class="base" x1="${L}" x2="${W - R}" y1="${y(base)}" y2="${y(base)}"/>` : ''}${paths.join('')}<line class="cross" y1="${T}" y2="${H - B}" x1="0" x2="0"/></svg><div class="tip" hidden></div></figure>`;
}

/* hover or touch: a rule at the nearest date and every series' value there */
function listen(root) {
  const at = event => {
    const figure = event.target.closest && event.target.closest('figure.plot[data-line]');     // the month bars have nothing to show on hover
    root.querySelectorAll('figure.plot[data-line]').forEach(f => { if (f !== figure) { f.querySelector('.tip').hidden = true; f.classList.remove('on'); } });
    if (!figure) return;
    const data = figure.data || (figure.data = JSON.parse(figure.dataset.line));
    const box = figure.querySelector('svg').getBoundingClientRect(), px = ((event.clientX - box.left) / box.width) * data.W;
    const i = Math.max(0, Math.min(data.dates.length - 1, Math.round(((px - data.L) / (data.W - data.L - data.R)) * (data.dates.length - 1))));
    const xAt = data.L + (i / (data.dates.length - 1)) * (data.W - data.L - data.R);
    const cross = figure.querySelector('.cross');
    cross.setAttribute('x1', xAt); cross.setAttribute('x2', xAt);
    const tip = figure.querySelector('.tip');
    tip.innerHTML = `<span>${monthYear(data.dates[i])}</span>${data.series.map(s => `<span><i style="background:var(${s.color})"></i>${esc(s.name)} <b>${s.values[i] == null ? '–' : s.values[i].toFixed(data.digits) + data.unit}</b></span>`).join('')}`;
    tip.hidden = false;
    tip.style.left = `${Math.max(0, Math.min(box.width - tip.offsetWidth, (xAt / data.W) * box.width - tip.offsetWidth / 2))}px`;
    figure.classList.add('on');
  };
  root.addEventListener('pointermove', at);
  root.addEventListener('pointerdown', at);
}

/* twelve months as bars above or below the usual level; `now` marks the current month */
function months({ values, now, label }) {
  const W = wide() ? 640 : 360, H = 168, T = 16, B = 34, mid = T + (H - T - B) / 2;          // room under the lowest bar for its figure
  const most = Math.max(...values.map(Math.abs), 1), each = W / 12, scale = (H - T - B) / 2 / most;
  const bars = values.map((v, i) => {
    const h = Math.max(1, Math.abs(v) * scale), y = v >= 0 ? mid - h : mid, x = i * each + 4, w = each - 8;
    return `<rect class="${v >= 0 ? 'up' : 'down'}${i === now ? ' now' : ''}" x="${x}" y="${y}" width="${w}" height="${h}" rx="3"/>
      <text class="val" x="${x + w / 2}" y="${v >= 0 ? y - 4 : y + h + 10}" text-anchor="middle">${v > 0 ? '+' : ''}${Math.round(v)}</text>
      <text class="tick${i === now ? ' strong' : ''}" x="${x + w / 2}" y="${H - 4}" text-anchor="middle">${wide() ? MONTHS[i] : MONTHS[i][0]}</text>`;
  });
  return `<figure class="plot bars"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}"><line class="base" x1="0" x2="${W}" y1="${mid}" y2="${mid}"/>${bars.join('')}</svg></figure>`;
}

/* column, row of each state on a grid that keeps neighbours roughly together */
const TILES = { ak: [0, 0], me: [10, 0], vt: [9, 1], nh: [10, 1], wa: [0, 2], id: [1, 2], mt: [2, 2], nd: [3, 2], mn: [4, 2], il: [5, 2], wi: [6, 2], mi: [7, 2], ny: [8, 2], ri: [9, 2], ma: [10, 2],
  or: [0, 3], nv: [1, 3], wy: [2, 3], sd: [3, 3], ia: [4, 3], in: [5, 3], oh: [6, 3], pa: [7, 3], nj: [8, 3], ct: [9, 3],
  ca: [0, 4], ut: [1, 4], co: [2, 4], ne: [3, 4], mo: [4, 4], ky: [5, 4], wv: [6, 4], va: [7, 4], md: [8, 4], de: [9, 4],
  az: [1, 5], nm: [2, 5], ks: [3, 5], ar: [4, 5], tn: [5, 5], nc: [6, 5], sc: [7, 5], dc: [8, 5],
  ok: [3, 6], la: [4, 6], ms: [5, 6], al: [6, 6], ga: [7, 6], hi: [0, 7], tx: [3, 7], fl: [8, 7] };
/* counts: {state: jobs}. Five shades by share of the largest; the number is printed, so colour is never alone. */
function map({ counts, names, chosen }) {
  const most = Math.max(1, ...Object.values(counts));
  const shade = n => (!n ? 0 : Math.max(1, Math.ceil(Math.sqrt(n / most) * 5)));
  const short = n => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n));
  return `<div class="map">${Object.entries(TILES).map(([code, [c, r]]) => `<button type="button" class="tile s${shade(counts[code])}${code === chosen ? ' chosen' : ''}" style="grid-column:${c + 1};grid-row:${r + 1}"
    data-state="${code}" aria-pressed="${code === chosen}" aria-label="${esc(names[code])}: ${counts[code] || 0} ${counts[code] === 1 ? 'job' : 'jobs'}"><b>${code.toUpperCase()}</b><span>${short(counts[code] || 0)}</span></button>`).join('')}</div>`;
}

return { line, months, map, listen, esc, monthYear, MONTHS };
})();
