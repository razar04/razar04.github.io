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

test('share image: text stays on the card and never overlaps, for every field', async () => {
  const { C } = load();
  for (const slug of C.SLUGS) {
    const drawn = [];
    global.document = { fonts: { ready: Promise.resolve() }, createElement: () => fakeCanvas(drawn), createTextNode: t => t };
    await C.shareCard(slug, THEME);
    assert.ok(drawn.some(d => d.text.startsWith('Includes the week')), `${slug}: holiday note drawn`);
    for (const [i, a] of drawn.entries()) {
      assert.ok(a.left >= 0 && a.right <= 1200 && a.top >= 0 && a.bottom <= 630, `${slug}: "${a.text}" runs off the card`);
      for (const b of drawn.slice(i + 1)) {
        assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, `${slug}: "${a.text}" sits on "${b.text}"`);
      }
    }
  }
  delete global.document;
});
