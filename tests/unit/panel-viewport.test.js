// A saved corner belongs to the window it was chosen in. A zoom, a rotated
// screen or a smaller window reclamps the panel so it stays visible, but that
// clamp is temporary: when the window grows back the chosen corner must return.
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

function setViewport(window, width, height) {
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: height, configurable: true });
  window.dispatchEvent(new window.Event('resize'));
}

test('a temporary window shrink does not overwrite the saved corner', () => {
  const { window, api, stop } = boot((store) => {
    store.setItem(KEY, JSON.stringify({ panelX: 500, panelY: 90 }));
  });
  try {
    assert.equal(api.panel.panel.style.left, '500px');
    assert.equal(api.panel.panel.style.top, '90px');

    // 700 px wide leaves 700 - 360 - 8 = 332 px for the panel.
    setViewport(window, 700, 800);
    assert.equal(api.panel.panel.style.left, '332px', 'the panel stays on screen');

    setViewport(window, 1024, 800);
    assert.equal(api.panel.panel.style.left, '500px', 'the chosen corner comes back');
    assert.equal(api.cfg.panelX, 500, 'and the setting was never rewritten');
    assert.equal(JSON.parse(window.localStorage.getItem(KEY)).panelX, 500);
  } finally {
    stop();
  }
});
