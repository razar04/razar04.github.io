/* The share image: with a long headline and a holiday note, no line of text may sit on another. */
const test = require('node:test'), assert = require('node:assert');
const { load } = require('./load');

const THEME = { brand: 'US job market', bg: '#fff', fg: '#000', muted: '#666', accent: '#44e', head: 'sans-serif', body: 'sans-serif', headWeight: 700 };

/* a stand-in canvas that only notes where text lands; widths are estimated a little generously */
function fakeCanvas(drawn) {
  const ctx = {
    font: '', textAlign: 'left',
    /* per-character widths measured in a browser with the page font: bold about 0.50 of the size, regular 0.40 to 0.45 */
    measureText(text) { const [weight, size] = this.font.split(' '); return { width: text.length * parseInt(size, 10) * (+weight >= 600 ? 0.52 : 0.44) }; },
    fillText(text, x, y) {
      const size = parseInt(this.font.split(' ')[1], 10), width = this.measureText(text).width;
      const left = this.textAlign === 'right' ? x - width : x;
      drawn.push({ text, left, right: left + width, top: y - size * 0.75, bottom: y + size * 0.22 });
    },
    fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
  };
  return { setAttribute() {}, append() {}, getContext: () => ctx };
}

/* the same series, re-dated so it ends on a chosen day: the test then covers both kinds of week all year round */
function coreEnding(day) {
  const { MK } = load(), shift = Date.parse(day) - Date.parse(MK.dates[MK.dates.length - 1]);
  const dates = MK.dates.map(d => new Date(Date.parse(d) + shift).toISOString().slice(0, 10));
  return window.createCore({ ...MK, dates, meta: { ...MK.meta, through: day } }, { today: day });
}

for (const [week, day, noted] of [['the week after Thanksgiving', '2026-12-04', true], ['an ordinary week', '2026-07-31', false]]) {
  test(`share image in ${week}: text stays on the card and never overlaps, for every field`, async () => {
    const C = coreEnding(day);
    for (const slug of C.SLUGS) {
      const drawn = [];
      global.document = { fonts: { ready: Promise.resolve() }, createElement: () => fakeCanvas(drawn), createTextNode: t => t };
      await C.shareCard(slug, THEME);
      assert.strictEqual(drawn.some(d => d.text.startsWith('Includes the week')), noted, `${slug}: holiday note`);
      for (const [i, a] of drawn.entries()) {
        assert.ok(a.left >= 0 && a.right <= 1200 && a.top >= 0 && a.bottom <= 630, `${slug}: "${a.text}" runs off the card`);
        for (const b of drawn.slice(i + 1)) {
          assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, `${slug}: "${a.text}" sits on "${b.text}"`);
        }
      }
    }
    delete global.document;
  });
}
