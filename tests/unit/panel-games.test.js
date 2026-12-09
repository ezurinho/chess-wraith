// A fresh session has played no game. The row used to say 1, because
// `Number(v.games) || 1` turns a real zero into the fallback.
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

test('a fresh session says zero games, not one', () => {
  const { api, stop } = bootSource(FRAGMENTS.map(read).join('\n'));
  try {
    api.panel.render({ games: 0 });
    assert.equal(api.panel.el.games.textContent, '0');
    // The session state uses a one-based current game number. The panel shows
    // completed games, so the first game must still read zero.
    api.panel.render({ games: 1 });
    assert.equal(api.panel.el.games.textContent, '0');
    api.panel.render({ games: 2 });
    assert.equal(api.panel.el.games.textContent, '1');
  } finally {
    stop();
  }
});

test('a fresh session with no time cap does not say limit reached', () => {
  const { api, stop } = bootSource(FRAGMENTS.map(read).join('\n'));
  try {
    api.panel.render({ games: 0, restMs: 0, sessionMaxMs: 0 });
    assert.equal(api.panel.el.rest.textContent, 'no limit');
    api.panel.render({ restMs: 0, sessionMaxMs: 60_000 });
    assert.equal(api.panel.el.rest.textContent, 'limit reached');
  } finally {
    stop();
  }
});

test('a rating checked hours ago says hours, not 125m', () => {
  const { api, stop } = bootSource(FRAGMENTS.map(read).join('\n'));
  try {
    api.panel.render({
      accountRating: 1200,
      ratingAt: Date.now() - 125 * 60_000
    });
    assert.match(api.panel.el.rating.title, /checked 2h ago/);
    assert.doesNotMatch(api.panel.el.rating.title, /\d{3,}m ago/);
  } finally {
    stop();
  }
});
