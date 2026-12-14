// The panel ships dark first: the owner does not want a light board on the
// first visit. The rail still picks an accent, and one button next to it
// switches light and dark. The choice is saved with the rest of the settings,
// so a reload keeps it.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { bootSource } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const FRAGMENTS = [
  '10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '40-board.js',
  '45-overlay.js',
  '50-engine.js', '55-pace.js', '60-analysis.js', '62-report.js', '65-afk.js', '70-input.js',
  '80-panel.js', '90-boot.js'
];
const KEY = 'chess-wraith-settings-v1:tester';

function boot(seed) {
  return bootSource(FRAGMENTS.map(read).join('\n'), seed ? { seed } : {});
}

test('a first visit starts in the dark theme', () => {
  const { api, stop } = boot();
  try {
    assert.equal(api.cfg.theme, 'carbon', 'the default is the dark skin');
    assert.equal(api.panel.panel.dataset.theme, 'carbon', 'the panel paints dark');
    assert.equal(api.panel.el.themeToggle.textContent, 'light theme',
      'the toggle names the theme it switches to');
    assert.equal(api.panel.el.themeToggle.getAttribute('aria-pressed'), 'false');
  } finally {
    stop();
  }
});

test('one toggle moves to light, saves it and comes back', () => {
  const { window, api, stop } = boot();
  try {
    api.panel.el.themeToggle.click();
    assert.equal(api.cfg.theme, 'paper');
    assert.equal(api.panel.panel.dataset.theme, 'paper');
    assert.equal(api.panel.el.themeToggle.textContent, 'dark theme');
    assert.equal(api.panel.el.themeToggle.getAttribute('aria-pressed'), 'true',
      'the pressed state follows the light theme');
    const saved = JSON.parse(window.localStorage.getItem(KEY));
    assert.equal(saved.theme, 'paper', 'the light choice survives the reload');

    api.panel.el.themeToggle.click();
    assert.equal(api.cfg.theme, 'carbon', 'the second press returns to dark');
    assert.equal(JSON.parse(window.localStorage.getItem(KEY)).theme, 'carbon');
  } finally {
    stop();
  }
});

test('a stored light choice wins over the dark default', () => {
  const { api, stop } = boot((store) => store.setItem(KEY, JSON.stringify({ theme: 'paper' })));
  try {
    assert.equal(api.cfg.theme, 'paper');
    assert.equal(api.panel.panel.dataset.theme, 'paper');
  } finally {
    stop();
  }
});

test('every label is lowercase and the motion is cheap', () => {
  const css = read('80-panel.js');
  assert.equal(/text-transform:\s*uppercase/i.test(css), false, 'no uppercase label rule');
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /transition:[^;}]*transform/);
});
