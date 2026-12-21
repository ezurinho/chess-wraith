// Round 130: average time per finished game in the Session row. The session
// clock divided by the games that ended reads `avg 4:01` (or `avg 1h 05m`), so
// a night of long games and a night of quick ones are told apart. No finished
// game, a zero clock or garbage adds nothing and never shows `avg 0:00`.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragments } = require('./helpers');
const { bootSource } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const api = loadFragments(['65-afk.js'], '{ avgGameText }');
const FRAGMENTS = [
  '10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '40-board.js',
  '45-overlay.js', '50-engine.js', '55-pace.js', '60-analysis.js', '62-report.js',
  '65-afk.js', '70-input.js', '80-panel.js', '90-boot.js'
];

test('avgGameText divides the session clock by the finished games', () => {
  assert.equal(api.avgGameText(241_000, 1), 'avg 4:01');
  assert.equal(api.avgGameText(724_000, 3), 'avg 4:01');
  assert.equal(api.avgGameText(3_900_000, 1), 'avg 1h 05m');
  assert.equal(api.avgGameText(7_500_000, 2), 'avg 1h 02m');
  // a very short game still reads one second, never 0:00
  assert.equal(api.avgGameText(200, 1), 'avg 0:01');
});

test('no finished game or a bad clock gives no average', () => {
  assert.equal(api.avgGameText(241_000, 0), '');
  assert.equal(api.avgGameText(241_000, -2), '');
  assert.equal(api.avgGameText(0, 3), '');
  assert.equal(api.avgGameText(-5, 3), '');
  assert.equal(api.avgGameText(NaN, 3), '');
  assert.equal(api.avgGameText(241_000, NaN), '');
  assert.equal(api.avgGameText('x', 3), '');
  assert.equal(api.avgGameText(241_000, 'x'), '');
  assert.equal(api.avgGameText(undefined, undefined), '');
});

test('the Session row appends the average once a game has ended', () => {
  const { api: booted, stop } = bootSource(FRAGMENTS.map(read).join('\n'));
  try {
    booted.panel.render({ results: { win: 3, loss: 1, draw: 0 }, sessionMs: 964_000 });
    assert.equal(booted.panel.el.sessionScore.textContent, '3-1-0 · 75% · avg 4:01');
    assert.match(booted.panel.el.sessionScore.title, /3W 1L 0D \(75% won\), avg 4:01 per finished game/);
    // no clock yet: the plain tally stays exactly as before
    booted.panel.render({ results: { win: 1, loss: 1, draw: 2 }, sessionMs: 0 });
    assert.equal(booted.panel.el.sessionScore.textContent, '1-1-2 · 25%');
    assert.equal(booted.panel.el.sessionScore.title, 'Session: 1W 1L 2D (25% won)');
    // no finished game: no score and no average
    booted.panel.render({ results: { win: 0, loss: 0, draw: 0 }, sessionMs: 600_000, games: 1 });
    assert.equal(booted.panel.el.sessionScore.textContent, '');
    assert.equal(booted.panel.el.sessionScore.title, '');
  } finally {
    stop();
  }
});
