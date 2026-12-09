// The two delay bounds are one range: a minimum above the maximum is not a
// setting a user can mean, and the panel used to keep the pair inconsistent
// until the next reload. A change to either bound must move the other one.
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

function boot() {
  return bootSource(FRAGMENTS.map(read).join('\n'), {
    seed: (store) => store.setItem(KEY, JSON.stringify({ minThinkMs: 700, maxThinkMs: 4200 }))
  });
}

test('a minimum delay above the maximum raises the maximum and saves both', () => {
  const { window, api, stop } = boot();
  try {
    const mint = api.panel.el.mint;
    const maxt = api.panel.el.maxt;
    assert.equal(mint.value, '700');
    assert.equal(maxt.value, '4200');

    mint.value = '5000';
    mint.dispatchEvent(new window.Event('change', { bubbles: true }));

    assert.equal(api.cfg.minThinkMs, 5000);
    assert.equal(api.cfg.maxThinkMs, 5000, 'the maximum follows the minimum');
    assert.equal(maxt.value, '5000', 'and the other input shows it');
    const saved = JSON.parse(window.localStorage.getItem(KEY));
    assert.equal(saved.minThinkMs, 5000);
    assert.equal(saved.maxThinkMs, 5000, 'the saved pair is valid');
  } finally {
    stop();
  }
});
