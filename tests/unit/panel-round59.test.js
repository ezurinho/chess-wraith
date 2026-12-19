// Round 59 panel pieces: reply arrow switch, move line under the verdict,
// accuracy for both sides and the live opening name.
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
  '45-overlay.js', '50-engine.js', '55-pace.js', '60-analysis.js', '62-report.js',
  '65-afk.js', '70-input.js', '80-panel.js', '90-boot.js'
];
const KEY = 'chess-wraith-settings-v1:tester';
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function boot(seed) {
  return bootSource(FRAGMENTS.map(read).join('\n'), { seed });
}

test('the reply arrow switch is on by default, saves and survives a reload', () => {
  const { window, api, stop } = boot();
  try {
    api.state.autoPlay = false;
    const sw = api.panel.panel.querySelector('[data-toggle="replyArrow"]');
    assert.ok(sw, 'the Tune board card has a reply arrow switch');
    assert.equal(sw.getAttribute('aria-checked'), 'true');
    assert.equal(api.cfg.replyArrow, true);
    sw.dispatchEvent(new window.Event('click', { bubbles: true }));
    assert.equal(api.cfg.replyArrow, false);
    assert.equal(sw.getAttribute('aria-checked'), 'false');
    assert.equal(JSON.parse(window.localStorage.getItem(KEY)).replyArrow, false);
    sw.dispatchEvent(new window.Event('click', { bubbles: true }));
    assert.equal(api.cfg.replyArrow, true);
    assert.equal(JSON.parse(window.localStorage.getItem(KEY)).replyArrow, true);
  } finally {
    stop();
  }
  const second = boot((store) => store.setItem(KEY, JSON.stringify({ replyArrow: false })));
  try {
    second.api.state.autoPlay = false;
    assert.equal(second.api.cfg.replyArrow, false, 'a saved false is read back');
    const sw = second.api.panel.panel.querySelector('[data-toggle="replyArrow"]');
    assert.equal(sw.getAttribute('aria-checked'), 'false', 'and the switch shows it');
    second.api.panel.render(second.api.statusView());
    assert.equal(sw.getAttribute('aria-checked'), 'false', 'render keeps the saved value');
  } finally {
    second.stop();
  }
});

test('the blunder shield switch is on by default, saves and survives a reload', () => {
  const { window, api, stop } = boot();
  try {
    api.state.autoPlay = false;
    const sw = api.panel.panel.querySelector('[data-toggle="blunderShield"]');
    assert.ok(sw, 'the Tune board card has a blunder shield switch');
    assert.equal(sw.getAttribute('aria-checked'), 'true');
    assert.equal(api.cfg.blunderShield, true);
    sw.dispatchEvent(new window.Event('click', { bubbles: true }));
    assert.equal(api.cfg.blunderShield, false);
    assert.equal(sw.getAttribute('aria-checked'), 'false');
    assert.equal(JSON.parse(window.localStorage.getItem(KEY)).blunderShield, false);
    sw.dispatchEvent(new window.Event('click', { bubbles: true }));
    assert.equal(api.cfg.blunderShield, true);
  } finally {
    stop();
  }
  const second = boot((store) => store.setItem(KEY, JSON.stringify({ blunderShield: false })));
  try {
    second.api.state.autoPlay = false;
    assert.equal(second.api.cfg.blunderShield, false, 'a saved false is read back');
    const sw = second.api.panel.panel.querySelector('[data-toggle="blunderShield"]');
    assert.equal(sw.getAttribute('aria-checked'), 'false', 'and the switch shows it');
  } finally {
    second.stop();
  }
});

test('the line under the verdict explains the best move in words', () => {
  const { api, stop } = boot();
  try {
    api.state.autoPlay = false;
    api.state.snapshot = { fen: START, turn: 'w', turnCertain: true, flipped: false, ply: 0, uciMoves: [] };
    api.state.analysis = {
      fen: START,
      lines: [{ bestUci: 'g1f3', bestSan: 'Nf3', evalText: '+0.20', whiteCp: 20, mateIn: null, depth: 12, sanLine: 'Nf3 d5', pv: ['g1f3', 'd7d5'] }]
    };
    const view = api.statusView();
    assert.equal(view.explain, 'develops the knight to f3');
    api.panel.render(view);
    assert.equal(api.panel.el.explain.textContent, 'develops the knight to f3');
    // No analysis for this board: the line waits instead of explaining a stale move.
    api.state.analysis = { fen: '8/8/8/8/8/8/8/8 w - - 0 1', lines: [] };
    api.panel.render(api.statusView());
    assert.equal(api.panel.el.explain.textContent, 'waiting for the engine score');
    api.state.snapshot = null;
    api.panel.render(api.statusView());
    assert.equal(api.panel.el.explain.textContent, 'open a game to read the move');
  } finally {
    stop();
  }
});

test('accuracy shows for both sides and a missing sample stays a dash', () => {
  const { api, stop } = boot();
  try {
    api.state.autoPlay = false;
    api.state.myAccuracy = [100, 81];
    api.state.oppAccuracy = [60];
    const view = api.statusView();
    assert.equal(view.accuracy.you, 90.5);
    assert.equal(view.accuracy.opp, 60);
    assert.equal(view.accuracy.youSamples, 2);
    assert.equal(view.accuracy.oppSamples, 1);
    api.panel.render(view);
    assert.equal(api.panel.el.accYou.textContent, '90.5%');
    assert.equal(api.panel.el.accOpp.textContent, '60.0%');
    assert.match(api.panel.el.moveAcc.getAttribute('aria-label'), /You 90\.5%\. Rival 60\.0%/);
    api.panel.render(Object.assign({}, view, { accuracy: { you: null, opp: null, youSamples: 0, oppSamples: 0 } }));
    assert.equal(api.panel.el.accYou.textContent, '–');
    assert.equal(api.panel.el.accOpp.textContent, '–');
    assert.match(api.panel.el.moveAcc.getAttribute('aria-label'), /waiting for measured moves/);
  } finally {
    stop();
  }
});

test('the live card names the opening and says book or out of book', () => {
  const { api, stop } = boot();
  try {
    api.state.autoPlay = false;
    const snap = { fen: START, turn: 'b', turnCertain: true, flipped: false, ply: 5, uciMoves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5'] };
    api.state.snapshot = snap;
    const view = api.statusView();
    assert.equal(view.openingBook, 'Ruy Lopez · book');
    api.panel.render(view);
    assert.equal(api.panel.el.openingBook.textContent, 'Ruy Lopez · book');
    // Round 83: past the book the row names the ply where the game left it.
    snap.uciMoves = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5a4', 'g8f6', 'e1g1'];
    api.state.snapshot = snap;
    api.panel.render(api.statusView());
    assert.equal(api.panel.el.openingBook.textContent, 'Ruy Lopez, Morphy Defense · left book at ply 8');
    api.state.snapshot = null;
    api.panel.render(api.statusView());
    assert.equal(api.panel.el.openingBook.textContent, '–');
  } finally {
    stop();
  }
});
