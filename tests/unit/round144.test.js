// Round 144: the review says why a move was bad in plain words, the board
// draws a dashed threat arrow from the attacker to your loose piece, and the
// Session card names the moves the offline book knows from this position.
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
const LOOSE = '4r2k/8/8/1p6/2N5/8/4B3/4K3 w - - 0 1';

const dom = new JSDOM('<!doctype html><html><body><div id="board"></div></body></html>');
const overlay = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '45-overlay.js'],
  '{ overlayThreatArrow, paintBoardOverlay }',
  { document: dom.window.document, getComputedStyle: dom.window.getComputedStyle.bind(dom.window) }
);
const board = dom.window.document.getElementById('board');

const analysis = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '60-analysis.js'],
  '{ openingBookNext, threatCapture, mistakeWhy }'
);
const report = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '60-analysis.js', '62-report.js'],
  '{ gameReview, readReview, reportMistakeFeed }'
);

function boot(seed) {
  return bootSource(ALL_FRAGMENTS.map(read).join('\n'), seed ? { seed } : {});
}

test('openingBookNext names the book moves from the position', () => {
  assert.deepEqual(analysis.openingBookNext([]), ['e4', 'd4', 'Nf3', 'c4'], 'the start position has four book moves');
  assert.deepEqual(analysis.openingBookNext(['e4']), ['e5', 'c5', 'e6', 'c6']);
  assert.deepEqual(analysis.openingBookNext(['e4', 'e5', 'Nf3', 'Nc6']), ['Bb5', 'Bc4', 'd4', 'Nc3']);
  assert.deepEqual(analysis.openingBookNext([], 2), ['e4', 'd4'], 'the limit holds');
  assert.deepEqual(analysis.openingBookNext(['a3']), [], 'a move outside the book has no continuation');
  assert.deepEqual(analysis.openingBookNext(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'Nf6']), [], 'a book leaf has no next move');
  assert.deepEqual(analysis.openingBookNext(null), ['e4', 'd4', 'Nf3', 'c4'], 'no list reads as the start position');
  assert.deepEqual(analysis.openingBookNext('junk'), ['e4', 'd4', 'Nf3', 'c4']);
  assert.deepEqual(analysis.openingBookNext([null, '']), ['e4', 'd4', 'Nf3', 'c4'], 'empty entries are dropped');
  assert.deepEqual(analysis.openingBookNext([5]), [], 'a junk move has no book continuation');
});

test('threatCapture finds the attacker square on your most valuable loose piece', () => {
  assert.deepEqual(analysis.threatCapture(LOOSE, 'w'), { from: 'b5', square: 'c4', name: 'knight', loss: 3 });
  assert.deepEqual(
    analysis.threatCapture('4k3/8/8/8/8/2n5/1P6/4K3 w - - 0 1', 'b'),
    { from: 'b2', square: 'c3', name: 'knight', loss: 3 },
    'the black side reads the white pawn as the attacker'
  );
  assert.equal(analysis.threatCapture(START, 'w'), null, 'a clean board has no threat');
  assert.equal(analysis.threatCapture('', 'w'), null);
  assert.equal(analysis.threatCapture(null, 'w'), null);
  assert.equal(analysis.threatCapture('not a fen', 'w'), null);
});

test('the overlay draws the dashed threat arrow and keeps it with the arrows off', () => {
  const capture = { from: 'b5', square: 'c4' };
  const white = overlay.overlayThreatArrow({ capture }, false);
  assert.equal(white.from, 'b5');
  assert.equal(white.square, 'c4');
  assert.ok(white.arrow.x1 < white.arrow.x2 && white.arrow.y1 < white.arrow.y2, 'the arrow points from b5 to c4');
  const black = overlay.overlayThreatArrow({ capture }, true);
  assert.ok(black.arrow.x1 > black.arrow.x2 && black.arrow.y1 > black.arrow.y2, 'the flipped board points the other way');
  assert.equal(overlay.overlayThreatArrow({ capture }, false, false), null, 'the marks switch turns it off');
  assert.equal(overlay.overlayThreatArrow(null, false), null);
  assert.equal(overlay.overlayThreatArrow({ capture: { from: 'b5', square: 'b5' } }, false), null, 'a zero-length arrow is skipped');
  assert.equal(overlay.overlayThreatArrow({ capture: { from: 'z9', square: 'c4' } }, false), null);
  assert.equal(overlay.overlayThreatArrow({ capture: 'junk' }, false), null);

  const lines = [{ bestUci: 'e2e4', pv: ['e2e4', 'e7e5'], whiteCp: 20, whiteMate: null }];
  const threats = { you: [{ square: 'c4' }], them: [], pins: [], capture };
  overlay.paintBoardOverlay(board, lines, false, true, true, threats, true);
  const svg = board.querySelector('svg[data-cw-overlay]');
  const dashed = [...svg.querySelectorAll('[data-cw-arrow="shaft"]')].filter((el) => el.getAttribute('stroke-dasharray'));
  assert.equal(dashed.length, 1, 'one dashed threat arrow');
  assert.equal(dashed[0].getAttribute('stroke-dasharray'), '0.14 0.1');
  assert.equal(dashed[0].getAttribute('stroke'), '#ff6f6f');
  assert.match(svg.getAttribute('data-sig'), /\|t:b5>c4$/);
  assert.equal(svg.querySelectorAll('[data-cw-arrow]').length, 6, 'best, reply and the threat arrow');
  overlay.paintBoardOverlay(board, null, false, false, true, threats, true);
  assert.equal(svg.querySelectorAll('[data-cw-arrow]').length, 2, 'the threat arrow stays with the arrows off');
  assert.equal(svg.querySelectorAll('[data-cw-mark="you"]').length, 1, 'and the ring stays');
  overlay.paintBoardOverlay(board, null, false, false, true, threats, false);
  assert.equal(svg.querySelectorAll('[data-cw-arrow]').length, 0, 'the marks switch clears it');
  assert.equal(svg.getAttribute('data-sig'), null);
  overlay.paintBoardOverlay(board, lines, false, true, true, { ...threats, capture: { from: 'b5', square: 'e2' } }, true);
  assert.match(svg.getAttribute('data-sig'), /\|t:b5>e2$/, 'a new capture repaints');
});

test('mistakeWhy says why a move was bad in plain words', () => {
  assert.equal(
    analysis.mistakeWhy('4k3/8/3p4/8/6p1/5N2/8/4K3 w - - 0 1', 'f3e5', ''),
    'leaves the knight on e5 hanging'
  );
  assert.equal(
    analysis.mistakeWhy('4k3/8/2p5/3p4/8/2N5/8/4K3 w - - 0 1', 'c3d5', ''),
    'leaves the knight on d5 hanging',
    'a capture that loses the piece is still a hanging piece'
  );
  assert.equal(
    analysis.mistakeWhy('4k3/8/8/3q4/8/2N5/8/4K3 w - - 0 1', 'c3b1', 'c3d5'),
    'misses winning the queen on d5'
  );
  assert.equal(
    analysis.mistakeWhy('2r1k3/8/8/8/2N5/8/8/4K3 w - - 0 1', 'c4b2', 'c4d6'),
    'misses the fork on d6'
  );
  assert.equal(
    analysis.mistakeWhy('4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1', 'f1c4', 'f1b5'),
    'misses the pin on b5'
  );
  assert.equal(
    analysis.mistakeWhy('4k3/8/8/8/6p1/5N2/8/4K3 w - - 0 1', 'e1d1', 'f3d4'),
    'leaves the knight hanging',
    'the best move saved the knight and the played move did not'
  );
  assert.equal(
    analysis.mistakeWhy('4k3/8/1n6/8/2B5/8/8/3QK3 w - - 0 1', 'e1f1', 'd1c2'),
    'leaves the bishop on c4 hanging',
    'the best move defended the bishop and the played move did not'
  );
  assert.equal(
    analysis.mistakeWhy('rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2', 'g2g4', ''),
    'allows mate in 1'
  );
  assert.equal(analysis.mistakeWhy(START, 'a2a3', 'e2e4'), '', 'a quiet move with no tactic has no reason');
  assert.equal(analysis.mistakeWhy(START, 'e2e4', ''), '', 'no best move and no hanging piece is no reason');
  assert.equal(analysis.mistakeWhy('x', 'e2e4', ''), '');
  assert.equal(analysis.mistakeWhy(START, '', ''), '');
  assert.equal(analysis.mistakeWhy(null, null, null), '');
  assert.equal(analysis.mistakeWhy(START, 'e2e5', 'e2e4'), '', 'an illegal move has no reason');
});

test('the review stores the reason on a flagged move and keeps old rows clean', () => {
  const withWhy = report.gameReview([
    {
      ply: 3, side: 'w', san: 'Nxe5', loss: 180, label: 'blunder', best: 'Nf3', bestUci: 'g1f3',
      fen: '4k3/8/3p4/8/6p1/5N2/8/4K3 w - - 0 1', uci: 'f3e5'
    }
  ]);
  assert.equal(withWhy.flagged[0].why, 'leaves the knight on e5 hanging');
  const old = report.gameReview([{ ply: 4, side: 'b', san: 'Nf6', loss: 68, best: 'Nc6' }]);
  assert.equal('why' in old.flagged[0], false, 'a row without a position keeps its old shape');
  const quiet = report.gameReview([
    { ply: 3, side: 'w', san: 'a3', loss: 60, label: 'mistake', best: 'e4', bestUci: 'e2e4', fen: START, uci: 'a2a3' }
  ]);
  assert.equal('why' in quiet.flagged[0], false, 'no reason means no key');

  const read = report.readReview({
    errors: 2, inaccuracy: 1, mistake: 1,
    flagged: [
      { ply: 3, side: 'w', san: 'Bc4', loss: 30, label: 'inaccuracy', best: 'Bb5', why: 'misses the pin on b5' },
      { ply: 4, side: 'b', san: 'Nf6', loss: 68, label: 'mistake', best: 'Nc6' }
    ]
  });
  assert.equal(read.flagged[0].why, 'misses the pin on b5');
  assert.equal('why' in read.flagged[1], false, 'a stored row without a reason stays clean');
  const junkWhy = report.readReview({ errors: 1, inaccuracy: 1, flagged: [{ ply: 3, side: 'w', san: 'Bc4', loss: 30, label: 'inaccuracy', why: 5 }] });
  assert.equal('why' in junkWhy.flagged[0], false, 'a non-text reason is dropped');

  const feed = report.reportMistakeFeed([
    {
      result: 'loss', color: 'white', opening: 'e4', at: 1000,
      review: { flagged: [{ ply: 3, side: 'w', san: 'Bc4', loss: 30, label: 'inaccuracy', best: 'Bb5', why: 'misses the pin on b5' }] }
    }
  ]);
  assert.equal(feed[0].why, 'misses the pin on b5');
  const plain = report.reportMistakeFeed([
    { result: 'loss', color: 'white', opening: 'e4', at: 1000, review: { flagged: [{ ply: 3, side: 'w', san: 'Bc4', loss: 30, label: 'inaccuracy', best: 'Bb5' }] } }
  ]);
  assert.equal(plain[0].why, '');
});

test('the panel boots with the book moves, the threat arrow and the why line', () => {
  const { window, api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    api.state.autoPlay = false;
    api.state.thinking = true;
    api.state.snapshot = { fen: START, turn: 'w', turnCertain: true, flipped: false, ply: 0, uciMoves: [] };
    api.refreshPanel();
    assert.equal(api.statusView().bookMoves, 'e4, d4, Nf3, c4');
    assert.equal(api.panel.el.bookMoves.textContent, 'e4, d4, Nf3, c4');

    api.state.snapshot = {
      fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
      turn: 'w', turnCertain: true, flipped: false, ply: 2, uciMoves: ['e2e4', 'e7e5']
    };
    api.refreshPanel();
    assert.equal(api.panel.el.bookMoves.textContent, 'Nf3, f4, Nc3, Bc4');

    api.state.snapshot = {
      fen: 'rnbqkbnr/1ppppppp/p7/8/8/P7/1PPPPPPP/RNBQKBNR w KQkq - 0 2',
      turn: 'w', turnCertain: true, flipped: false, ply: 2, uciMoves: ['a2a3', 'a7a6']
    };
    api.refreshPanel();
    assert.equal(api.panel.el.bookMoves.textContent, 'out of book');

    api.state.snapshot = { fen: LOOSE, turn: 'w', turnCertain: true, flipped: false, ply: 4, uciMoves: null };
    api.refreshPanel();
    assert.equal(api.panel.el.bookMoves.textContent, '–', 'a board with no move list has no book read');

    api.state.snapshot = {
      fen: 'r1bqkb1r/pppp1ppp/2n2n2/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
      turn: 'w', turnCertain: true, flipped: false, ply: 6, uciMoves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'g8f6']
    };
    api.refreshPanel();
    assert.equal(api.panel.el.bookMoves.textContent, 'end of book', 'a book leaf says so');

    api.state.snapshot = { fen: LOOSE, turn: 'w', turnCertain: true, flipped: false, ply: 4, uciMoves: ['e2e4', 'e7e5'] };
    api.refreshPanel();
    const capture = api.statusView().threats.capture;
    assert.deepEqual(
      { from: capture.from, square: capture.square, name: capture.name, loss: capture.loss },
      { from: 'b5', square: 'c4', name: 'knight', loss: 3 }
    );
    const svg = api.state.boardEl.querySelector('svg[data-cw-overlay]');
    const dashed = [...svg.querySelectorAll('[data-cw-arrow="shaft"]')].filter((el) => el.getAttribute('stroke-dasharray'));
    assert.equal(dashed.length, 1, 'the threat arrow paints on the board');
    assert.match(svg.getAttribute('data-sig'), /\|t:b5>c4/);
    const sw = api.panel.panel.querySelector('[data-toggle="threatMarks"]');
    sw.dispatchEvent(new window.Event('click', { bubbles: true }));
    assert.equal(api.state.boardEl.querySelectorAll('[data-cw-arrow="shaft"][stroke-dasharray]').length, 0, 'the marks switch clears the threat arrow');
    sw.dispatchEvent(new window.Event('click', { bubbles: true }));
    assert.equal(api.state.boardEl.querySelectorAll('[data-cw-arrow="shaft"][stroke-dasharray]').length, 1, 'and brings it back');

    api.state.lastReport = {
      result: 'loss', at: Date.now(),
      review: {
        errors: 1,
        flagged: [{ ply: 3, side: 'w', san: 'Nf6', loss: 68, label: 'mistake', best: 'Nc6', why: 'leaves the knight on f6 hanging' }]
      }
    };
    api.refreshPanel();
    const why = api.panel.el.reviewFlags.querySelector('.rfw');
    assert.ok(why, 'the review row carries the reason');
    assert.equal(why.textContent, 'leaves the knight on f6 hanging');
    assert.match(api.panel.el.reviewFlags.querySelector('.rfrow').title, /leaves the knight on f6 hanging/);

    api.state.reportHistory = [{
      result: 'loss', color: 'white', opening: 'e4', at: Date.now(),
      review: {
        errors: 1,
        flagged: [{ ply: 3, side: 'w', san: 'Nf6', loss: 68, label: 'mistake', best: 'Nc6', why: 'leaves the knight on f6 hanging' }]
      }
    }];
    api.refreshPanel();
    assert.match(api.panel.el.mistakeFeed.textContent, /leaves the knight on f6 hanging/);
  } finally {
    stop();
  }
});

test('the source, bundle and stylesheet carry the round 144 pieces', () => {
  const bundle = fs.readFileSync(path.join(ROOT, 'chess-wraith.user.js'), 'utf8');
  const css = read('80-panel-css.js');
  const markup = read('81-panel-html.js');
  const panel = read('82-panel.js');
  const play = read('95-play.js');
  const overlaySrc = read('45-overlay.js');
  const analysisSrc = read('60-analysis.js');
  for (const piece of ['data-el="bookMoves"']) {
    assert.ok(markup.includes(piece), `markup missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of [
    '.rfrow{display:flex;flex-wrap:wrap;',
    '.rfrow .rfw{flex-basis:100%;padding-left:30px;',
    '.rfrow .rfw{font-size:11px}'
  ]) {
    assert.ok(css.includes(piece), `css missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle css missing ${piece}`);
  }
  for (const piece of ['function mistakeWhy(', 'function threatCapture(', 'function openingBookNext(']) {
    assert.ok(analysisSrc.includes(piece), `analysis missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  assert.ok(overlaySrc.includes('function overlayThreatArrow('), 'the overlay carries the threat arrow');
  assert.ok(bundle.includes('function overlayThreatArrow('));
  assert.ok(overlaySrc.includes("'0.14 0.1'"), 'the threat arrow is dashed');
  assert.ok(panel.includes("why.className = 'rfw'"), 'the review row paints the reason');
  assert.ok(panel.includes('row.why ? ` · ${row.why}` : \'\''), 'the mistake feed paints the reason');
  assert.ok(play.includes('entry.fen = snap.fen'), 'the move log keeps the position before the move');
  assert.ok(play.includes('entry.uci = move.slice(0, 5)'), 'and the move itself');
  assert.ok(play.includes('entry.bestUci = choice.line.bestUci.slice(0, 5)'), 'and the best move');
});
