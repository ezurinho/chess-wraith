// Round 143: the board marks a bad last move, the Lines card shows the
// win/draw/loss chances from the engine WDL table, and the clock plays book
// moves and recaptures faster and the first move out of the book slower.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { loadFragments } = require('./helpers');
const { bootSource } = require('./harness');
const { ALL_FRAGMENTS } = require('./fragments.js');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const KEY = 'chess-wraith-settings-v1:tester';
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const dom = new JSDOM('<!doctype html><html><body><div id="board"></div></body></html>');
const overlay = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '45-overlay.js'],
  '{ overlayBadgeBox, drawOverlayBadge, paintBoardOverlay }',
  { document: dom.window.document, getComputedStyle: dom.window.getComputedStyle.bind(dom.window) }
);
const board = dom.window.document.getElementById('board');

const analysis = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '60-analysis.js'],
  '{ movePacing, computeDelay, Chess }'
);

function boot(seed) {
  return bootSource(ALL_FRAGMENTS.map(read).join('\n'), seed ? { seed } : {});
}

function play(fen, ucis) {
  let state = analysis.Chess.parseFen(fen);
  for (const uci of ucis) {
    const move = analysis.Chess.generateLegalMoves(state).find((m) => analysis.Chess.moveToUci(m) === uci);
    if (!move) throw new Error(`illegal ${uci}`);
    state = move.nextState;
  }
  return state;
}

function withSeed(seed, fn) {
  const original = Math.random;
  let value = seed >>> 0;
  Math.random = () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

test('the move badge maps an inaccuracy, mistake and blunder to ?!, ? and ??', () => {
  const blunder = overlay.overlayBadgeBox({ square: 'd5', label: 'blunder' }, false);
  assert.deepEqual(
    { x: blunder.x, y: blunder.y, w: blunder.w, h: blunder.h, text: blunder.text, color: blunder.color, label: blunder.label, square: blunder.square },
    { x: 3.06, y: 3.06, w: 0.55, h: 0.36, text: '??', color: '#ff6f6f', label: 'blunder', square: 'd5' }
  );
  const flipped = overlay.overlayBadgeBox({ square: 'd5', label: 'blunder' }, true);
  assert.equal(flipped.x, 4.06);
  assert.equal(flipped.y, 4.06);
  const inacc = overlay.overlayBadgeBox({ square: 'a1', label: 'inaccuracy' }, false);
  assert.equal(inacc.text, '?!');
  assert.equal(inacc.color, '#ffd166');
  const mistake = overlay.overlayBadgeBox({ square: 'h8', label: 'mistake' }, false);
  assert.equal(mistake.text, '?');
  assert.equal(mistake.color, '#ff9a5c');
  assert.ok(mistake.x >= 0 && mistake.y >= 0 && mistake.x + mistake.w <= 8 && mistake.y + mistake.h <= 8, 'the badge stays on the board');
  assert.equal(overlay.overlayBadgeBox({ square: 'd5', label: 'clean' }, false), null);
  assert.equal(overlay.overlayBadgeBox({ square: 'd5', label: 'good' }, false), null);
  assert.equal(overlay.overlayBadgeBox({ square: 'z9', label: 'blunder' }, false), null);
  assert.equal(overlay.overlayBadgeBox(null, false), null);
  assert.equal(overlay.overlayBadgeBox('blunder', false), null, 'a badge that is not an object is ignored');
  assert.equal(overlay.overlayBadgeBox({ square: 'd5' }, false), null, 'a badge without a label is ignored');
  assert.equal(overlay.drawOverlayBadge(null, null), undefined, 'drawing with no svg or box does nothing');
  assert.equal(overlay.drawOverlayBadge(dom.window.document.createElementNS('http://www.w3.org/2000/svg', 'svg'), null), undefined);
});

test('the overlay paints the badge on the square and keeps it with the arrows off', () => {
  const lines = [{ bestUci: 'e2e4', pv: ['e2e4', 'e7e5'], whiteCp: 20, whiteMate: null }];
  overlay.paintBoardOverlay(board, lines, false, true, true, null, true, true, true, { square: 'd5', label: 'blunder' });
  const svg = board.querySelector('svg[data-cw-overlay]');
  const badge = svg.querySelector('[data-cw-badge]');
  assert.ok(badge, 'the badge is mounted');
  assert.equal(badge.getAttribute('data-cw-badge'), 'blunder');
  assert.equal(badge.getAttribute('data-square'), 'd5');
  assert.equal(badge.querySelector('text').textContent, '??');
  assert.equal(svg.querySelectorAll('[data-cw-arrow]').length, 4, 'the best arrow and the reply are still there');
  const sig = svg.getAttribute('data-sig');
  assert.match(sig, /\|b:d5:blunder$/);
  overlay.paintBoardOverlay(board, lines, false, true, true, null, true, true, true, { square: 'd5', label: 'blunder' });
  assert.equal(svg.getAttribute('data-sig'), sig, 'the same badge repaints nothing');
  overlay.paintBoardOverlay(board, lines, false, true, true, null, true, true, true, { square: 'd5', label: 'mistake' });
  assert.equal(svg.querySelector('[data-cw-badge]').getAttribute('data-cw-badge'), 'mistake');
  assert.equal(svg.querySelector('[data-cw-badge] text').textContent, '?');
  assert.notEqual(svg.getAttribute('data-sig'), sig, 'a new grade repaints');
  overlay.paintBoardOverlay(board, null, false, false, true, null, false, false, false, { square: 'f3', label: 'inaccuracy' });
  assert.equal(svg.querySelectorAll('[data-cw-arrow]').length, 0, 'arrows off');
  assert.equal(svg.querySelectorAll('[data-cw-badge]').length, 1, 'the badge stays');
  assert.equal(svg.querySelector('[data-cw-badge]').getAttribute('data-square'), 'f3');
  overlay.paintBoardOverlay(board, null, false, false, true, null, false, false, false, null);
  assert.equal(svg.querySelectorAll('[data-cw-badge]').length, 0, 'no badge clears the overlay');
  assert.equal(svg.getAttribute('data-sig'), null);
});

test('movePacing spots a book move, a recapture and the first move out of the book', () => {
  const start = analysis.Chess.parseFen(START);
  const book = analysis.movePacing({ uciMoves: [], grid: start.grid }, 'e2e4', 'e4');
  assert.deepEqual(book, { isBook: true, leftBook: false, isRecapture: false });
  const afterE4D5 = play(START, ['e2e4', 'd7d5']);
  const recap = analysis.movePacing({ uciMoves: ['e2e4', 'd7d5'], grid: afterE4D5.grid }, 'e4d5', 'exd5');
  assert.equal(recap.isRecapture, true, 'a capture on the square of the last move is a recapture');
  assert.equal(recap.isBook, true, 'the Scandinavian is still in the book');
  const afterRuy = play(START, ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5']);
  const left = analysis.movePacing({ uciMoves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5'], grid: afterRuy.grid }, 'b5c4', 'Bc4');
  assert.equal(left.leftBook, true, 'Bc4 after Bb5 leaves the book');
  assert.equal(left.isBook, false);
  const afterA3 = play(START, ['a2a3']);
  const quiet = analysis.movePacing({ uciMoves: ['a2a3'], grid: afterA3.grid }, 'a7a6', 'a6');
  assert.deepEqual(quiet, { isBook: false, leftBook: false, isRecapture: false });
  assert.deepEqual(analysis.movePacing(null, 'e2e4', 'e4'), { isBook: false, leftBook: false, isRecapture: false });
  assert.deepEqual(analysis.movePacing({ uciMoves: [], grid: start.grid }, '', ''), { isBook: false, leftBook: false, isRecapture: false });
});

test('movePacing stays safe with a missing grid, a missing best move and a broken move list', () => {
  const start = analysis.Chess.parseFen(START);
  const afterE4D5 = play(START, ['e2e4', 'd7d5']);
  const noList = analysis.movePacing({ uciMoves: 'nope', grid: start.grid }, 'e2e4', 'e4');
  assert.deepEqual(noList, { isBook: true, leftBook: false, isRecapture: false }, 'a move list that is not an array reads as empty');
  const noGrid = analysis.movePacing({ uciMoves: ['e2e4', 'd7d5'], grid: null }, 'e4d5', 'exd5');
  assert.equal(noGrid.isRecapture, false, 'no grid means no recapture read');
  assert.equal(noGrid.isBook, true);
  const noSan = analysis.movePacing({ uciMoves: ['e2e4', 'd7d5'], grid: afterE4D5.grid }, 'e4d5', '');
  assert.deepEqual(noSan, { isBook: false, leftBook: false, isRecapture: true }, 'no best move means no book read');
  const originalPv = analysis.Chess.pvToSan;
  const originalStart = analysis.Chess.START_FEN;
  try {
    analysis.Chess.pvToSan = () => null;
    const noSans = analysis.movePacing({ uciMoves: ['e2e4'], grid: start.grid }, 'd2d4', 'd4');
    assert.equal(noSans.isBook, true, 'a missing san list reads as the start position');
    analysis.Chess.pvToSan = originalPv;
    analysis.Chess.START_FEN = '';
    const noStart = analysis.movePacing({ uciMoves: [], grid: start.grid }, 'e2e4', 'e4');
    assert.equal(noStart.isBook, true, 'a missing start fen falls back to the start position');
    analysis.Chess.START_FEN = originalStart;
    analysis.Chess.pvToSan = () => { throw new Error('boom'); };
    const broken = analysis.movePacing({ uciMoves: ['e2e4'], grid: start.grid }, 'e7e5', 'e5');
    assert.deepEqual(broken, { isBook: false, leftBook: false, isRecapture: false }, 'a broken move list never throws');
  } finally {
    analysis.Chess.pvToSan = originalPv;
    analysis.Chess.START_FEN = originalStart;
  }
});

test('book moves and recaptures are played faster and leaving the book slower', () => {
  const cfg = { minThinkMs: 1000, maxThinkMs: 2000, clockFloorSeconds: 12 };
  const avg = (extra) => withSeed(0x1234, () => {
    let total = 0;
    for (let i = 0; i < 300; i += 1) {
      total += analysis.computeDelay(cfg, { plyCount: 24, legalMoveCount: 30, clockSeconds: 180, ...extra });
    }
    return total / 300;
  });
  const plain = avg({});
  const book = avg({ isBook: true });
  const recap = avg({ isRecapture: true });
  const left = avg({ leftBook: true });
  assert.ok(book < plain * 0.9, `book move did not speed up: ${book} vs ${plain}`);
  assert.ok(recap < plain * 0.8, `recapture did not speed up: ${recap} vs ${plain}`);
  assert.ok(left > plain * 1.05, `leaving the book did not slow down: ${left} vs ${plain}`);
});

test('the panel boots with the move badge on, paints it and clears it with the switch', () => {
  const { window, api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    assert.equal(api.cfg.moveBadge, true);
    const sw = api.panel.panel.querySelector('[data-toggle="moveBadge"]');
    assert.ok(sw, 'Tune has the move badge switch');
    assert.equal(sw.getAttribute('aria-checked'), 'true');
    assert.equal(api.panel.el.wdl.textContent, 'chances · waiting for the engine');

    api.state.autoPlay = false;
    api.state.thinking = true;
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    api.state.snapshot = { fen, turn: 'w', turnCertain: true, flipped: false, ply: 2, uciMoves: ['e2e4', 'e7e5'] };
    api.state.lossRecordedFen = fen;
    api.state.oppCpLosses = [150];
    api.state.analysis = {
      fen,
      lines: [{ bestUci: 'g1f3', bestSan: 'Nf3', pv: ['g1f3', 'b8c6'], whiteCp: 30, whiteMate: null, scoreCp: 30, evalText: '+0.30', depth: 14, wdl: { white: 62, draw: 28, black: 10 } }]
    };
    api.refreshPanel();
    const svg = api.state.boardEl.querySelector('svg[data-cw-overlay]');
    const badge = svg.querySelector('[data-cw-badge]');
    assert.ok(badge, 'the rival blunder gets a badge');
    assert.equal(badge.getAttribute('data-cw-badge'), 'blunder');
    assert.equal(badge.getAttribute('data-square'), 'e5');
    assert.equal(badge.querySelector('text').textContent, '??');
    assert.equal(api.panel.el.wdl.textContent, 'chances · white 62% · draw 28% · black 10%');
    assert.equal(api.panel.el.wdl.dataset.state, 'ready');
    assert.match(api.panel.el.wdl.title, /WDL table/);

    sw.dispatchEvent(new window.Event('click', { bubbles: true }));
    assert.equal(api.cfg.moveBadge, false);
    assert.equal(api.state.boardEl.querySelectorAll('[data-cw-badge]').length, 0, 'the switch clears the badge');
    assert.equal(JSON.parse(window.localStorage.getItem(KEY)).moveBadge, false);
    sw.dispatchEvent(new window.Event('click', { bubbles: true }));

    api.state.oppCpLosses = [5];
    api.refreshPanel();
    assert.equal(api.state.boardEl.querySelectorAll('[data-cw-badge]').length, 0, 'a clean move gets no badge');

    api.state.snapshot = { fen, turn: 'b', turnCertain: true, flipped: false, ply: 3, uciMoves: ['e2e4', 'e7e5', 'g1f3'] };
    api.state.moveLog = [{ ply: 3, side: 'w', san: 'Nf3', loss: 60 }];
    api.state.analysis = { fen, lines: [{ bestUci: 'b8c6', bestSan: 'Nc6', pv: ['b8c6'], whiteCp: 20, whiteMate: null, scoreCp: 20, evalText: '+0.20', depth: 14 }] };
    api.refreshPanel();
    const mine = api.state.boardEl.querySelector('[data-cw-badge]');
    assert.ok(mine, 'our mistake gets a badge');
    assert.equal(mine.getAttribute('data-cw-badge'), 'mistake');
    assert.equal(mine.getAttribute('data-square'), 'f3');
    assert.equal(api.panel.el.wdl.textContent, 'chances · no wdl from this engine');
  } finally {
    stop();
  }
});

test('a saved off move badge comes back off', () => {
  const { api, stop } = boot((store) => store.setItem(KEY, JSON.stringify({ moveBadge: false })));
  try {
    assert.equal(api.cfg.moveBadge, false);
    assert.equal(api.panel.panel.querySelector('[data-toggle="moveBadge"]').getAttribute('aria-checked'), 'false');
  } finally {
    stop();
  }
});

test('the source, bundle and stylesheet carry the round 143 pieces', () => {
  const bundle = fs.readFileSync(path.join(ROOT, 'chess-wraith.user.js'), 'utf8');
  const css = read('80-panel-css.js');
  const markup = read('81-panel-html.js');
  const config = read('10-config.js');
  const auto = read('94-auto.js');
  for (const piece of ['data-toggle="moveBadge"', 'data-el="wdl"']) {
    assert.ok(markup.includes(piece), `markup missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  assert.ok(config.includes('moveBadge: true'), 'config carries the default');
  assert.ok(bundle.includes('moveBadge: true'), 'bundle carries the default');
  for (const piece of [
    '.wdl{margin:4px 0 0;font:600 10.5px/1.45 var(--font-ui)',
    '.wdl[data-state="ready"]{color:var(--ink-2)}',
    '.panel[data-theme="paper"] .wdl{color:var(--dim)}'
  ]) {
    assert.ok(css.includes(piece), `css missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle css missing ${piece}`);
  }
  assert.ok(read('45-overlay.js').includes('OVERLAY_BADGE'), 'the overlay carries the badge map');
  assert.ok(read('45-overlay.js').includes('data-cw-badge'), 'the overlay draws the badge');
  assert.ok(auto.includes('movePacing(snap, move, bestSan)'), 'the auto flow reads the pacing hints');
  assert.ok(auto.includes('isBook: pacing.isBook'), 'and passes the book flag to the clock');
  assert.ok(auto.includes('isRecapture: pacing.isRecapture'), 'and the recapture flag');
  assert.ok(auto.includes('leftBook: pacing.leftBook'), 'and the book-exit flag');
});
