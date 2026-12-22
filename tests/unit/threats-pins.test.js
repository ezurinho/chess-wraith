// Round 138: the Threats card now reads pins and exchanges. A pinned piece
// cannot defend or attack off its pin line, a king cannot take a defended
// piece, and the loss is the net material of the best capture sequence.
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
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '60-analysis.js'],
  '{ hangingPieces, pinnedPieces, threatPinSummary, threatSummary, threatPins, Chess }'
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

test('a pinned defender cannot hold a loose piece', () => {
  // Black rook e8 pins the white bishop e2 to the king. The bishop is the only
  // defender of the knight c4, so the black pawn b5 wins the whole knight.
  const fen = '4r2k/8/8/1p6/2N5/8/4B3/4K3 w - - 0 1';
  const loose = api.hangingPieces(fen, 'w');
  assert.deepEqual(loose, [{
    square: 'c4', piece: 'n', name: 'knight', value: 3, loss: 3,
    defended: false, attacker: 'pawn'
  }]);
  const pins = api.pinnedPieces(fen, 'w');
  assert.deepEqual(pins, [{
    square: 'e2', piece: 'b', name: 'bishop', by: 'rook', target: 'king', absolute: true
  }]);
  assert.equal(api.threatPinSummary(pins), 'bishop e2 (to king)');
});

test('a pinned attacker does not threaten a piece', () => {
  // White rook e1 pins the black bishop e7 to the king. The bishop lines up on
  // the white knight c5, but it cannot move off the pin line, so c5 is safe.
  const fen = '4k3/4b3/8/2N5/8/8/8/4R2K w - - 0 1';
  assert.deepEqual(api.hangingPieces(fen, 'w'), []);
  assert.deepEqual(api.pinnedPieces(fen, 'w'), []);
  assert.deepEqual(api.pinnedPieces(fen, 'b'), [{
    square: 'e7', piece: 'b', name: 'bishop', by: 'rook', target: 'king', absolute: true
  }]);
});

test('an absolute pin is named on the hanging piece', () => {
  // Black rook e8 pins the knight e2 to the king e1; the black pawn d3 takes it
  // and the king cannot recapture because e2 is defended by the rook.
  const fen = '4r2k/8/8/8/8/3p4/4N3/4K3 w - - 0 1';
  const loose = api.hangingPieces(fen, 'w');
  assert.equal(loose.length, 1);
  assert.equal(loose[0].square, 'e2');
  assert.equal(loose[0].loss, 3);
  assert.equal(loose[0].defended, false);
  assert.equal(loose[0].attacker, 'pawn');
  assert.equal(loose[0].pinned, 'king');
  assert.equal(api.threatSummary(loose), 'knight e2 (3)');
});

test('a relative pin to a queen is found and the exchange is counted', () => {
  // Black bishop b4 pins the knight c3 to the white queen d2. The pawn d4 takes
  // the knight and the bishop defends c3, so the queen cannot recapture: the
  // whole knight is lost, not the two points a simple defender count gave.
  const fen = '7k/8/8/8/1b1p4/2N5/3Q4/4K3 w - - 0 1';
  const pins = api.pinnedPieces(fen, 'w');
  assert.deepEqual(pins, [{
    square: 'c3', piece: 'n', name: 'knight', by: 'bishop', target: 'queen', absolute: false
  }]);
  const loose = api.hangingPieces(fen, 'w');
  assert.equal(loose.length, 1);
  assert.equal(loose[0].square, 'c3');
  assert.equal(loose[0].loss, 3);
  assert.equal(loose[0].defended, true);
  assert.equal(loose[0].pinned, 'queen');
  // A pin to a pawn is not a pin: the piece behind is worth less than the knight.
  assert.deepEqual(api.pinnedPieces('7k/8/8/8/1b6/2N5/3P4/4K3 w - - 0 1', 'w'), []);
});

test('the exchange counts a second attacker and a defended king', () => {
  // Two black pawns attack the knight c3 and the white pawn b2 defends it. The
  // second pawn recaptures, so the loss is the whole knight, not two points.
  const loose = api.hangingPieces('7k/8/8/8/1p1p4/2N5/1P6/7K w - - 0 1', 'w');
  assert.equal(loose.length, 1);
  assert.equal(loose[0].square, 'c3');
  assert.equal(loose[0].loss, 3);
  assert.equal(loose[0].defended, true);
  assert.equal(loose[0].attacker, 'pawn');
  // The black king e5 attacks the white pawn e4, but the pawn d3 defends it, so
  // the king cannot take it. The old count called this a hanging pawn.
  assert.deepEqual(api.hangingPieces('8/8/8/4k3/4P3/3P4/8/7K w - - 0 1', 'w'), []);
  // A king can take a truly undefended pawn.
  const free = api.hangingPieces('8/8/8/4k3/4P3/8/8/7K w - - 0 1', 'w');
  assert.equal(free.length, 1);
  assert.equal(free[0].square, 'e4');
  assert.equal(free[0].attacker, 'king');
  assert.equal(free[0].loss, 1);
});

test('pins and summaries stay bounded and survive junk input', () => {
  assert.deepEqual(api.pinnedPieces(START, 'w'), []);
  assert.deepEqual(api.pinnedPieces('', 'w'), []);
  assert.deepEqual(api.pinnedPieces(null, 'w'), []);
  assert.deepEqual(api.pinnedPieces('not a fen', 'w'), []);
  assert.deepEqual(api.threatPins(null), []);
  assert.equal(api.threatPinSummary([]), 'none');
  assert.equal(api.threatPinSummary(null), 'none');
  assert.equal(api.threatPinSummary([
    { name: 'knight', square: 'c3', target: 'king' },
    { name: 'bishop', square: 'e2', target: 'queen' },
    { name: 'rook', square: 'a1', target: 'king' }
  ]), 'knight c3 (to king), bishop e2 (to queen) +1');
  // Two pins on the board: the absolute pin comes first, and the limit holds.
  const two = '4r2k/8/8/8/8/3p4/4N3/4K3 w - - 0 1';
  assert.equal(api.pinnedPieces(two, 'w', 1).length, 1);
  assert.equal(api.pinnedPieces(two, 'w', 0).length, 1, 'a limit stays at least one');
  // The pin reader returns only the real pins, once each.
  const pins = api.threatPins(api.Chess.parseFen(two).grid);
  assert.equal(pins.length, 1);
  assert.deepEqual(pins[0].pinned, { file: 4, rank: 1 });
  assert.deepEqual(pins[0].pinner, { file: 4, rank: 7 });
  assert.deepEqual(pins[0].target, { file: 4, rank: 0 });
  assert.equal(pins[0].absolute, true);
  assert.deepEqual(api.threatPins(api.Chess.parseFen(START).grid), []);
});

test('the Live Threats card paints the pinned row', () => {
  const { api: booted, stop } = boot();
  try {
    booted.state.autoPlay = false;
    booted.state.snapshot = { fen: '4r2k/8/8/8/8/3p4/4N3/4K3 w - - 0 1', flipped: false, turn: 'w', turnCertain: true };
    booted.panel.render(booted.statusView());
    const el = booted.panel.el;
    assert.equal(el.threatState.textContent, '1 hanging');
    assert.equal(el.threatMine.textContent, 'knight e2 (3)');
    assert.equal(el.threatMine.className, 'warn');
    assert.match(el.threatMine.title, /pinned to the king/);
    assert.equal(el.threatPins.textContent, 'knight e2 (to king)');
    assert.equal(el.threatPins.className, 'warn');
    assert.match(el.threatPins.title, /knight e2 to the king \(rook\)/);
    // A quiet board has no pin and says so.
    booted.state.snapshot = { fen: START, flipped: false, turn: 'w', turnCertain: true };
    booted.panel.render(booted.statusView());
    assert.equal(el.threatPins.textContent, 'none');
    assert.equal(el.threatPins.className, 'good');
    // No board is its own state.
    booted.state.snapshot = null;
    booted.panel.render(booted.statusView());
    assert.equal(el.threatPins.textContent, '–');
    assert.equal(el.threatPins.title, 'Open a game to read the threats.');
  } finally {
    stop();
  }
});
