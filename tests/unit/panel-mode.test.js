// Simple is the default view: the eval, the best move, the lines and the
// on/off chips. Advanced opens the other tabs and every card. The choice is
// saved with the rest of the settings and a simple view never sits on a hidden
// tab. These tests boot the whole script and drive the chip the way a click does.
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
  return bootSource(FRAGMENTS.map(read).join('\n'), { seed });
}

test('a first visit opens in simple mode with the chip visible', () => {
  const { api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    assert.equal(api.cfg.panelMode, 'simple', 'simple is the default');
    assert.equal(api.panel.panel.dataset.mode, 'simple');
    assert.equal(api.panel.el.modeTxt.textContent, 'SIMPLE');
    assert.equal(api.panel.el.mode.getAttribute('aria-pressed'), 'false');
    assert.match(api.panel.el.mode.title, /Simple shows the eval, best move, lines and on\/off/);
  } finally {
    stop();
  }
});

test('clicking the chip opens advanced, saves it and comes back to simple on live', () => {
  const { window, api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    api.panel.el.mode.dispatchEvent(new window.Event('click', { bubbles: true }));
    assert.equal(api.panel.panel.dataset.mode, 'advanced');
    assert.equal(api.panel.el.modeTxt.textContent, 'ADVANCED');
    assert.equal(api.panel.el.mode.getAttribute('aria-pressed'), 'true');
    assert.equal(JSON.parse(window.localStorage.getItem(KEY)).panelMode, 'advanced', 'the choice is saved');

    api.panel.setTab('stats');
    assert.equal(api.panel.panel.dataset.tab, 'stats');
    api.panel.el.mode.dispatchEvent(new window.Event('click', { bubbles: true }));
    assert.equal(api.panel.panel.dataset.mode, 'simple');
    assert.equal(api.panel.panel.dataset.tab, 'live', 'simple never sits on a hidden tab');
    assert.equal(JSON.parse(window.localStorage.getItem(KEY)).panelMode, 'simple');
  } finally {
    stop();
  }
});

test('a stored advanced choice wins on boot and junk falls back to simple', () => {
  const advanced = boot((store) => store.setItem(KEY, JSON.stringify({ panelMode: 'advanced' })));
  try {
    assert.equal(advanced.api.panel.panel.dataset.mode, 'advanced');
    assert.equal(advanced.api.panel.el.modeTxt.textContent, 'ADVANCED');
  } finally {
    advanced.stop();
  }
  const junk = boot((store) => store.setItem(KEY, JSON.stringify({ panelMode: 'wide' })));
  try {
    assert.equal(junk.api.panel.panel.dataset.mode, 'simple', 'an unknown value is not a mode');
  } finally {
    junk.stop();
  }
});

test('simple hides the other tabs and the advanced cards in the stylesheet', () => {
  const source = read('80-panel.js');
  assert.match(source, /\.panel\[data-mode="simple"\] \.tab\[data-tab-btn="tune"\],/);
  assert.match(source, /\.panel\[data-mode="simple"\] \.tab\[data-tab-btn="stats"\]\{display:none\}/);
  assert.match(source, /\.panel\[data-mode="simple"\] \.adv-card\{display:none\}/);
  assert.match(source, /\.panel\.mode-swap \.views\{animation:cw-mode-in \.18s/);
  assert.match(source, /@keyframes cw-mode-in\{from\{opacity:0;transform:translateY\(4px\)\}/);
  // The cards the simple view keeps are the verdict, the hero and the Lines card.
  assert.doesNotMatch(source, /class="verdict adv-card"/);
  assert.doesNotMatch(source, /class="card adv-card">\s*<div class="card-h"><span class="card-t">Lines/);
});
