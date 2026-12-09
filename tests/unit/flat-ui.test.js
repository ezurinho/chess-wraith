// The panel is a flat surface: no gradients, no glow and no animated hue. The
// theme swatches are one colour each, so the six themes differ by hue, not by
// effects. This guards both the source and the file users install.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const FORBIDDEN = [
  'linear-gradient',
  'radial-gradient',
  'repeating-linear-gradient',
  'drop-shadow',
  'text-shadow',
  'nt-glow',
  'nt-hue'
];

test('the panel and the built userscript carry no gradient or glow', () => {
  for (const rel of ['src/80-panel.js', 'chess-wraith.user.js']) {
    const source = read(rel);
    for (const token of FORBIDDEN) {
      assert.equal(source.includes(token), false, `${rel} still carries ${token}`);
    }
  }
});
