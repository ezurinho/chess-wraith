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

test('the session score adds the win share once a game has ended', () => {
  const { api, stop } = bootSource(FRAGMENTS.map(read).join('\n'));
  try {
    api.panel.render({ results: { win: 3, loss: 1, draw: 0 } });
    assert.equal(api.panel.el.sessionScore.textContent, '3-1-0 · 75%');
    assert.match(api.panel.el.sessionScore.title, /3W 1L 0D \(75% won\)/);
    api.panel.render({ results: { win: 1, loss: 1, draw: 2 } });
    assert.equal(api.panel.el.sessionScore.textContent, '1-1-2 · 25%', 'draws count as games played');
    api.panel.render({ results: { win: 0, loss: 0, draw: 0 }, games: 1 });
    assert.equal(api.panel.el.sessionScore.textContent, '', 'no game yet, no score');
    assert.equal(api.panel.el.sessionScore.title, '');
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

test('the post-game panel shows the recent ACPL trend or a dash', () => {
  const { api, stop } = bootSource(FRAGMENTS.map(read).join('\n'));
  try {
    api.panel.render({
      reportSummary: {
        games: 4, wins: 2, losses: 1, draws: 1, winRate: 50,
        acpl: 20, oppAcpl: 30, perf: 2200, best: 10, trend: 50,
        form: [
          { result: 'loss', acpl: 90 }, { result: 'loss', acpl: 80 },
          { result: 'win', acpl: 40 }, { result: 'draw', acpl: 30 }
        ]
      }
    });
    assert.equal(api.panel.el.statsTrend.textContent, '50 cp better');
    api.panel.render({
      reportSummary: {
        games: 3, wins: 1, losses: 2, draws: 0, winRate: 33,
        acpl: 60, oppAcpl: 50, perf: null, best: 40, trend: null,
        form: [{ result: 'loss', acpl: 70 }]
      }
    });
    assert.equal(api.panel.el.statsTrend.textContent, '–');
  } finally {
    stop();
  }
});

test('a measured zero loss per move is a number, not a missing sample', () => {
  const { api, stop } = bootSource(FRAGMENTS.map(read).join('\n'));
  try {
    api.panel.render({ acpl: 0, acplSamples: 4, band: 100 });
    assert.equal(api.panel.el.acpl2.textContent, '0 cp');
    api.panel.render({ acpl: 0, acplSamples: 0, band: 100 });
    assert.equal(api.panel.el.acpl2.textContent, '–', 'no sample is still a dash');
  } finally {
    stop();
  }
});

test('the leaks table dates the newest game in each opening', () => {
  const { api, stop } = bootSource(FRAGMENTS.map(read).join('\n'));
  try {
    api.panel.render({
      reportHistory: [
        { result: 'loss', opening: 'e4', myAcpl: 20, at: Date.now() - 3 * 86400000 }
      ]
    });
    assert.match(api.panel.el.statsOpenings.textContent, /1 game · 20 cp · last 3d ago/);
  } finally {
    stop();
  }
});
