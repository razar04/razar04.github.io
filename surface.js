/* Draws US job postings as terrain: one ridge per field, time running left to right. */
function startSurface(canvas, postings, label) {
  const ctx = canvas.getContext('2d'), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fields = postings.fields, step = 2;                       // every second week is plenty of detail
  const rows = fields.map(f => ({ name: f.name, now: f.now, v: f.series.filter((_, i) => (f.series.length - 1 - i) % step === 0) }));
  const n = rows.length, cols = rows[0].v.length;
  const tour = ['Software Development', 'Mechanical Engineering', 'Data & Analytics', 'Banking & Finance', 'Sales', 'Marketing', 'Human Resources']
    .map(t => rows.findIndex(r => r.name === t)).filter(i => i >= 0);
  let W, H, hot = tour[0] ?? 0, grow = still ? 1 : 0, pointer = false, turn = 0, raf = 0, visible = true;

  const pt = (r, c) => {
    const t = r / (n - 1), narrow = W < 700;
    const y0 = H * (narrow ? .64 : .58) + H * (narrow ? .29 : .35) * Math.pow(t, 1.25);
    const half = W * (.40 + .32 * t), x = W * .5 + (c / (cols - 1) * 2 - 1) * half;
    const amp = H * (.13 + .10 * t) * grow;
    return [x, y0 - (rows[r].v[c] - 70) / 100 * amp];
  };
  const trace = r => { ctx.beginPath(); for (let c = 0; c < cols; c++) { const p = pt(r, c); c ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); } };

  function draw() {
    ctx.clearRect(0, 0, W, H);
    for (let r = 0; r < n; r++) {
      const t = r / (n - 1), a = pt(r, 0), b = pt(r, cols - 1);
      trace(r);
      ctx.lineTo(b[0], H + 4); ctx.lineTo(a[0], H + 4); ctx.closePath();
      const g = ctx.createLinearGradient(a[0], 0, b[0], 0);
      g.addColorStop(0, '#06080d'); g.addColorStop(.6, '#070d19'); g.addColorStop(1, '#0b1a38');
      ctx.fillStyle = g; ctx.fill();
      trace(r);
      const s = ctx.createLinearGradient(a[0], 0, b[0], 0), k = .22 + .5 * t;
      s.addColorStop(0, `rgba(201,208,218,${k * .35})`); s.addColorStop(.55, `rgba(214,220,229,${k})`); s.addColorStop(1, `rgba(76,141,255,${Math.min(1, k + .25)})`);
      ctx.strokeStyle = s; ctx.lineWidth = 1.1; ctx.lineJoin = 'round'; ctx.stroke();
    }
    trace(hot);                                                     // the chosen field sits on top, never hidden
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.6; ctx.shadowColor = '#4c8dff'; ctx.shadowBlur = 18; ctx.stroke(); ctx.shadowBlur = 0;
    const v = rows[hot].now - 100;
    label.innerHTML = '<b></b> '; label.firstChild.textContent = rows[hot].name;
    label.append(` ${v >= 0 ? '+' : ''}${Math.round(v)}% vs February 2020`);
  }
  const ask = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); };
  function size() {
    const d = Math.min(devicePixelRatio || 1, 2); W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = W * d; canvas.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0); draw();
  }
  size();
  const watchSize = new ResizeObserver(size); watchSize.observe(canvas);
  if (!still) {
    const t0 = performance.now();
    (function up(t) { const k = Math.min(1, Math.max(0, t - t0) / 1800); grow = 1 - Math.pow(1 - k, 3); draw(); if (k < 1) requestAnimationFrame(up); })(t0);
    const seen = new IntersectionObserver(e => { visible = e[0].isIntersecting; }); seen.observe(canvas);
    setInterval(() => { if (visible && !pointer && !document.hidden && tour.length) { hot = tour[turn = (turn + 1) % tour.length]; ask(); } }, 2800);
  }
  const host = canvas.parentElement;
  host.addEventListener('pointermove', e => {
    const b = canvas.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
    if (y < H * .42) { pointer = false; return; }
    let best = 1e9, at = hot;
    for (let r = 0; r < n; r++) {
      const l = pt(r, 0)[0], rr = pt(r, cols - 1)[0], c = Math.round((x - l) / (rr - l) * (cols - 1));
      if (c < 0 || c >= cols) continue;
      const d = Math.abs(pt(r, c)[1] - y); if (d < best) { best = d; at = r; }
    }
    pointer = true; if (at !== hot) { hot = at; ask(); }
  });
  host.addEventListener('pointerleave', () => { pointer = false; });
}
