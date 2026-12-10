'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
// 30-chess.js is a closed module and exports its own api, so the test requires
// it directly. The fragments harness cannot reach names inside that wrapper.
const chess = require('../../src/30-chess.js');

// The reader trusts the DOM, so a misread square becomes a piece that cannot
// exist. One bad snapshot makes the engine search a position nobody is in.

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';

function grid(placement) {
  return chess.placementToGrid(placement);
}

test('accepts the start position and a normal middle game', () => {
  assert.equal(chess.isValidBoardSnapshot(grid(START)), true);
  assert.equal(
    chess.isValidBoardSnapshot(grid('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R')),
    true
  );
});

test('rejects a pawn on the first or last rank', () => {
  assert.equal(chess.isValidBoardSnapshot(grid('Pnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR')), false);
  assert.equal(chess.isValidBoardSnapshot(grid('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNP')), false);
});

test('rejects more than eight pawns for one side', () => {
  assert.equal(
    chess.isValidBoardSnapshot(grid('rnbqkbnr/pppppppp/8/8/8/P7/PPPPPPPP/RNBQKBNR')),
    false
  );
});

test('rejects two pieces on a square the reader cannot hold', () => {
  // A row with nine entries is what a duplicated square looks like.
  const wide = grid(START);
  wide[3].push('Q');
  assert.equal(chess.isValidBoardSnapshot(wide), false);
});

test('rejects a square that holds an unknown letter and a board that is not 8 by 8', () => {
  const bad = grid(START);
  bad[4][4] = 'X';
  assert.equal(chess.isValidBoardSnapshot(bad), false);
  assert.equal(chess.isValidBoardSnapshot(grid(START).slice(0, 7)), false);
});

test('still needs two kings', () => {
  assert.equal(chess.isValidBoardSnapshot(grid('8/8/8/8/8/8/8/K7')), false);
  assert.equal(chess.isValidBoardSnapshot(grid('4k3/8/8/8/8/8/8/K7')), true);
});
