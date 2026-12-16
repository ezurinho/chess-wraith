// Round 71: the Live Threats card (loose pieces on the board) and the Stats
// Pieces card (which moving piece keeps costing centipawns). The threat reader
// uses the same board grid as the move generator; the piece rows ride on the
// review already stored with every finished game.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragments } = require('./helpers');
const { bootSource } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const api = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '60-analysis.js', '62-report.js'],
  '{ hangingPieces, threatSummary, gameReview, readReview, reportPieces, PIECE_KEYS }'
);
const FRAGMENTS = [
  '10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '40-board.js',
  '45-overlay.js', '50-engine.js', '55-pace.js', '60-analysis.js', '62-report.js',
  '65-afk.js', '70-input.js', '80-panel.js', '90-boot.js'
];
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function boot() {
  return bootSource(FRAGMENTS.map(read).join('\n'));
}

test('hanging pieces name the material and the attacker', () => {
  // Black pawn b4 attacks the white knight on c3 and nothing defends it.
  const loose = api.hangingPieces('8/8/8/8/1p6/2N5/8/K6k w - - 0 1', 'w');
  assert.deepEqual(loose, [{
    square: 'c3', piece: 'n', name: 'knight', value: 3, loss: 3,
    defended: false, attacker: 'pawn'
  }]);
  // A pawn on b2 defends the knight: the knight is still lost for a pawn.
  const held = api.hangingPieces('8/8/8/8/1p6/2N5/1P6/K6k w - - 0 1', 'w');
  assert.equal(held[0].defended, true);
  assert.equal(held[0].loss, 2);
  // The same knight with no pawn near it is not a threat at all.
  assert.deepEqual(api.hangingPieces('8/8/8/8/8/2N5/1P6/K6k w - - 0 1', 'w'), []);
  // A defended queen attacked by a queen is a fair trade, not a hanging piece.
  assert.deepEqual(api.hangingPieces('3q4/8/8/8/8/8/8/3QK2k w - - 0 1', 'w'), []);
  // The other side of the same board: the black knight is loose for white.
  const theirs = api.hangingPieces('8/8/2n5/1P6/8/8/8/K6k w - - 0 1', 'b');
  assert.equal(theirs[0].square, 'c6');
  assert.equal(theirs[0].name, 'knight');
  assert.equal(theirs[0].attacker, 'pawn');
});

test('hanging pieces stay bounded and survive junk input', () => {
  assert.deepEqual(api.hangingPieces(START, 'w'), []);
  assert.deepEqual(api.hangingPieces(START, 'b'), []);
  assert.deepEqual(api.hangingPieces('', 'w'), []);
  assert.deepEqual(api.hangingPieces(null, 'w'), []);
  assert.deepEqual(api.hangingPieces('not a fen', 'w'), []);
  // Four loose knights on a board: the limit slices the list, the sort keeps
  // the biggest loss first and the square breaks the tie.
  const many = '4k3/8/8/8/1p1p1p1p/2N1N1N1/8/4K3 w - - 0 1';
  const all = api.hangingPieces(many, 'w', 10);
  assert.ok(all.length >= 3, 'the position has several loose knights');
  assert.deepEqual(all.map((row) => row.square), ['c3', 'e3', 'g3'], 'equal losses sort by square');
  assert.equal(api.hangingPieces(many, 'w', 2).length, 2);
  assert.equal(api.hangingPieces(many, 'w', 0).length, 1, 'a limit stays at least one');
  assert.equal(api.threatSummary([]), 'none');
  assert.equal(api.threatSummary(all.slice(0, 1)), 'knight c3 (3)');
  assert.equal(api.threatSummary(all), 'knight c3 (3), knight e3 (3) +1');
});

test('the game review stores one row per piece moved', () => {
  const review = api.gameReview([
    { ply: 1, side: 'w', san: 'e4', loss: 4, phase: 'opening', piece: 'pawn', accuracy: 99 },
    { ply: 19, side: 'w', san: 'Nf3', loss: 60, phase: 'middle', piece: 'knight', accuracy: 70 },
    { ply: 21, side: 'w', san: 'Qh5', loss: 220, phase: 'middle', piece: 'queen', accuracy: 20 }
  ]);
  assert.deepEqual(review.pieces, {
    pawn: { lost: 4, errors: 0, moves: 1 },
    knight: { lost: 60, errors: 1, moves: 1 },
    bishop: { lost: 0, errors: 0, moves: 0 },
    rook: { lost: 0, errors: 0, moves: 0 },
    queen: { lost: 220, errors: 1, moves: 1 },
    king: { lost: 0, errors: 0, moves: 0 }
  });
});

test('stored piece rows are read back with the same rules as phases', () => {
  const stored = api.readReview({
    errors: 2, blunder: 1,
    pieces: {
      pawn: { lost: 12, errors: 0, moves: 3 },
      knight: { lost: '80', errors: '1', moves: '2' },
      bishop: 'junk',
      rook: { lost: -5, errors: null, moves: true }
    }
  });
  assert.deepEqual(stored.pieces.pawn, { lost: 12, errors: 0, moves: 3 });
  assert.deepEqual(stored.pieces.knight, { lost: 80, errors: 1, moves: 2 });
  assert.deepEqual(stored.pieces.bishop, { lost: 0, errors: 0, moves: 0 });
  assert.deepEqual(stored.pieces.rook, { lost: 0, errors: 0, moves: 0 });
  // A review saved before the piece rows existed has none, never zeroes.
  assert.equal(api.readReview({ blunder: 1, pieces: null }).pieces, null);
  assert.equal(api.readReview({ blunder: 1 }).pieces, null);
  assert.equal(api.readReview({ blunder: 1, pieces: 'junk' }).pieces, null);
  assert.equal(api.readReview({ blunder: 1, pieces: {} }).pieces, null);
});

test('the Pieces aggregation sums reviewed games and names the costliest piece', () => {
  const list = [
    { result: 'loss', color: 'white', opening: 'e4', review: { pieces: {
      pawn: { lost: 20, errors: 0, moves: 4 },
      knight: { lost: 260, errors: 2, moves: 3 },
      queen: { lost: 40, errors: 1, moves: 1 }
    } } },
    { result: 'win', color: 'white', opening: 'e4', review: { pieces: {
      pawn: { lost: 10, errors: 0, moves: 5 },
      knight: { lost: 60, errors: 1, moves: 2 }
    } } },
    { result: 'draw', color: 'black', opening: 'd4', review: null },
    { result: 'loss', color: 'black', opening: 'd4', review: { errors: 1 } },
    { result: 'bogus', review: { pieces: { pawn: { lost: 999, errors: 9, moves: 9 } } } }
  ];
  const data = api.reportPieces(list);
  assert.equal(data.games, 2, 'only games with piece rows count');
  assert.equal(data.totalLost, 390);
  assert.equal(data.worst.key, 'knight');
  assert.equal(data.worst.lost, 320);
  assert.equal(data.worst.errors, 3);
  assert.equal(data.worst.share, 82);
  assert.equal(data.label, 'knight moves · 82% of the loss');
  assert.match(data.detail, /Most loss came from knight moves: 320 centipawns over 5 graded moves, 3 errors \(82% of the total\)\./);
  assert.equal(data.rows.length, 6, 'one row for every piece');
  assert.equal(data.rows[4].key, 'queen');
  assert.equal(data.rows[4].moves, 1);
  assert.equal(data.rows[5].lost, 0, 'a piece with no move keeps its zero');

  assert.equal(api.reportPieces([]).games, 0);
  assert.equal(api.reportPieces([]).label, 'no reviewed games');
  assert.equal(api.reportPieces([]).worst, null);
  const clean = api.reportPieces([{ result: 'win', review: { pieces: { pawn: { lost: 0, errors: 0, moves: 3 } } } }]);
  assert.equal(clean.label, 'clean games');
  assert.equal(clean.worst, null);
  assert.equal(clean.detail, 'No centipawns lost with any piece in the reviewed games.');
  assert.equal(api.reportPieces(null).games, 0);
});

test('the Live Threats card names loose pieces and reports no board honestly', () => {
  const { api: booted, stop } = boot();
  try {
    booted.state.autoPlay = false;
    booted.state.snapshot = { fen: '8/8/8/8/1p6/2N5/8/K6k w - - 0 1', flipped: false, turn: 'w', turnCertain: true };
    booted.panel.render(booted.statusView());
    const el = booted.panel.el;
    assert.equal(el.threatState.textContent, '1 hanging');
    assert.equal(el.threatMine.textContent, 'knight c3 (3)');
    assert.equal(el.threatMine.className, 'warn');
    assert.equal(el.threatTheirs.textContent, 'none');
    assert.equal(el.threatCard.dataset.state, 'watch');
    assert.match(el.threatMine.title, /knight c3 \(3 for a pawn, undefended\)/);
    // The black knight is loose when the board says white is defending: put a
    // black knight where the white pawn can take it.
    booted.state.snapshot = { fen: '8/8/2n5/1P6/8/8/8/K6k w - - 0 1', flipped: false, turn: 'w', turnCertain: true };
    booted.panel.render(booted.statusView());
    assert.equal(el.threatState.textContent, 'none hanging');
    assert.equal(el.threatTheirs.textContent, 'knight c6 (3)');
    assert.equal(el.threatTheirs.className, 'good');
    assert.equal(el.threatCard.dataset.state, 'ok');
    // A quiet board reads as none hanging, never as a missing read.
    booted.state.snapshot = { fen: START, flipped: false, turn: 'w', turnCertain: true };
    booted.panel.render(booted.statusView());
    assert.equal(el.threatState.textContent, 'none hanging');
    assert.equal(el.threatMine.textContent, 'none');
    // No board at all is its own state.
    booted.state.snapshot = null;
    booted.panel.render(booted.statusView());
    assert.equal(el.threatState.textContent, 'no board');
    assert.equal(el.threatMine.textContent, '–');
    assert.equal(el.threatTheirs.textContent, '–');
    assert.equal(el.threatCard.dataset.state, 'none');
  } finally {
    stop();
  }
});

test('the Stats Pieces card paints loss, errors and share for every piece', () => {
  const { api: booted, stop } = boot();
  try {
    booted.state.autoPlay = false;
    booted.state.reportHistory = [
      { result: 'loss', color: 'white', opening: 'e4', at: 1000, review: {
        errors: 2, inaccuracy: 1, mistake: 0, blunder: 1, accuracy: 70,
        pieces: {
          pawn: { lost: 20, errors: 0, moves: 4 },
          knight: { lost: 260, errors: 2, moves: 3 }
        }
      } },
      { result: 'win', color: 'white', opening: 'e4', at: 2000, review: {
        errors: 0, accuracy: 92,
        pieces: {
          pawn: { lost: 10, errors: 0, moves: 5 },
          knight: { lost: 60, errors: 1, moves: 2 }
        }
      } }
    ];
    booted.panel.render(booted.statusView());
    const el = booted.panel.el;
    assert.equal(el.pieceSamples.textContent, '2 reviewed');
    assert.equal(el.pieceSummary.textContent, 'knight moves · 91% of the loss');
    assert.equal(el.piecePawn.textContent, '30 cp · 0 err · 9%');
    assert.equal(el.pieceKnight.textContent, '320 cp · 3 err · 91%');
    assert.equal(el.pieceQueen.textContent, 'no moves');
    assert.match(el.pieceKnight.title, /320 centipawns lost over 5 graded moves, 3 errors, 91%/);
    // A game archive saved before the piece rows existed is not a sample.
    booted.state.reportHistory = [{ result: 'win', color: 'white', opening: 'e4', at: 3000, review: { errors: 0, accuracy: 90 } }];
    booted.panel.render(booted.statusView());
    assert.equal(el.pieceSamples.textContent, 'loss by piece moved');
    assert.equal(el.pieceSummary.textContent, '–');
    assert.equal(el.piecePawn.textContent, '–');
    // No history at all keeps the card empty, not zeroed.
    booted.state.reportHistory = [];
    booted.panel.render(booted.statusView());
    assert.equal(el.pieceKnight.textContent, '–');
    assert.equal(el.pieceSummary.textContent, '–');
  } finally {
    stop();
  }
});
