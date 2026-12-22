'use strict';

// Paper is the default skin. Its small labels must keep 4.5:1 on the warm
// surface, and the button text must stay readable on the green accent.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '..', '..', 'src', '80-panel-css.js'), 'utf8');
const block = /\.panel\[data-theme="paper"\]\{([\s\S]*?)\n\}/.exec(css);
if (!block) throw new Error('paper theme block not found');

function token(name) {
  const match = new RegExp('--' + name + ':\\s*(#[0-9a-f]{6})', 'i').exec(block[1]);
  if (!match) throw new Error('paper token not found: ' + name);
  return match[1];
}

function rgb(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255);
}

function channel(value) {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function contrast(a, b) {
  const la = rgb(a).map(channel).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const lb = rgb(b).map(channel).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

test('the paper surface keeps text and the green button at 4.5:1', () => {
  const bg = token('bg-lo');
  const card = token('card');
  for (const ink of ['ink', 'ink-2', 'dim', 'dim-2']) {
    assert.ok(contrast(token(ink), card) >= 4.5, `${ink} on card ${contrast(token(ink), card).toFixed(2)}`);
    assert.ok(contrast(token(ink), bg) >= 4.5, `${ink} on page ${contrast(token(ink), bg).toFixed(2)}`);
  }
  assert.ok(contrast(token('acc'), bg) >= 4.5, 'accent on page');
  assert.ok(contrast(token('ink-on-acc'), token('acc')) >= 4.5, 'button text on accent');
  assert.ok(contrast(token('verdict-white'), token('verdict-black')) >= 3, 'the eval bar');
});
