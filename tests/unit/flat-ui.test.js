// The panel is a flat surface: no gradients, no glow, and no filter tricks. The
// six fixed themes are one colour each; the RGB skin is the only one that moves
// its hue, and it does it by animating one registered number (`--nt-hue`) so the
// accent and the frame follow the same clock. Reduced motion turns it off.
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
  'nt-glow'
];

test('the panel and the built userscript carry no gradient or glow', () => {
  for (const rel of ['src/80-panel-css.js', 'chess-wraith.user.js']) {
    const source = read(rel);
    for (const token of FORBIDDEN) {
      assert.equal(source.includes(token), false, `${rel} still carries ${token}`);
    }
  }
});

test('the RGB skin animates one registered hue and stops under reduced motion', () => {
  for (const rel of ['src/80-panel-css.js', 'chess-wraith.user.js']) {
    const source = read(rel);
    assert.match(source, /@property --nt-hue\{syntax:'<number>';inherits:true;initial-value:0\}/,
      `${rel} registers the hue as a number it can animate`);
    assert.match(source, /@keyframes nt-rgb-hue\{from\{--nt-hue:0\}to\{--nt-hue:360\}\}/,
      `${rel} carries the hue keyframes`);
    assert.match(source, /\.panel\[data-theme="rgb"\]\{[^}]*--acc:hsl\(var\(--nt-hue\)/,
      `${rel} paints the RGB accent from the hue`);
    assert.match(source, /\.panel\[data-theme="rgb"\]::after\{[^}]*border:1px solid hsl\(var\(--nt-hue\)/,
      `${rel} paints the RGB frame from the same hue`);
    assert.match(source, /\.panel\[data-theme="rgb"\] \.title\{color:hsl\(var\(--nt-hue\) 92% 72%\)\}/,
      `${rel} paints the RGB title from the same hue`);
    assert.match(source, /\.th-rgb i\{background:hsl\(var\(--nt-hue,0\)/,
      `${rel} makes the RGB swatch follow the hue`);
    assert.match(source, /prefers-reduced-motion: reduce\)\{[\s\S]*?\n  \.panel\[data-theme="rgb"\],\.panel\[data-theme="rgb"\]::after\{animation:none !important\}/,
      `${rel} turns the RGB animation off when motion is reduced`);
  }
});
