'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loadFragments } = require('./helpers');

const Chess = require(path.resolve(__dirname, '..', '..', 'src', '30-chess.js'));
const utils = loadFragments(
  ['10-config.js', '20-utils.js'],
  `{ nnueSkipActive, searchBudgetMs, NNUE_SKIP_TTL_MS, ENGINE_MIRROR }`
);

const midgame = () => Chess.replaySanMoves(['e4', 'e5', 'Nf3']);

test('a mid-game board with no move list and no clock never claims to be certain', () => {
  const { state } = midgame(); // black to move
  const snapshot = new Chess.ChessStateTracker().updateFromDomSnapshot(state.grid, {});
  assert.equal(snapshot.turn, 'w', 'the guess is still white, for display');
  assert.equal(snapshot.turnSource, 'assumed');
  assert.equal(snapshot.turnCertain, false, 'callers must not act on a guess');
});

test('the running clock is evidence and wins over the guess', () => {
  const { state } = midgame();
  const snapshot = new Chess.ChessStateTracker().updateFromDomSnapshot(state.grid, {
    activeClockTurn: 'b'
  });
  assert.equal(snapshot.turn, 'b');
  assert.equal(snapshot.turnSource, 'clock');
  assert.equal(snapshot.turnCertain, true);
});

// A saved game page shows the board without its move list. The king can walk
// out and come back, and the pieces then sit on their home squares again. That
// is not evidence of a castling right: the game took it away when the king
// moved. Reading the squares as a right gave the search a FEN with KQkq and
// offered e1g1, a move chess.com refuses. The board alone has no rights.
test('a saved game that lost the right to castle does not get it back from the board', () => {
  // 1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. Ke2 Ke7 5. Ke1 Ke8. Both kings moved and
  // both came back; the bishops and knights that moved left f1/g1 and f8/g8
  // empty, so the castle squares look ready.
  const saved = Chess.replaySanMoves(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'Ke2', 'Ke7', 'Ke1', 'Ke8']);
  const truth = Chess.buildFen(saved.state);
  assert.equal(truth.split(' ')[2], '-', 'the game itself has no castling right');

  // Only the board and the ply count: the saved game page has no move list.
  const snapshot = new Chess.ChessStateTracker().updateFromDomSnapshot(saved.state.grid, { plyCount: 10 });
  assert.deepEqual(snapshot.castling, { K: false, Q: false, k: false, q: false });
  assert.equal(snapshot.fen.split(' ')[2], '-', 'the FEN the engine reads claims no right');

  const castles = Chess.generateLegalMoves(snapshot)
    .map((move) => Chess.moveToUci(move))
    .filter((uci) => /^e[18][gc][18]$/.test(uci));
  assert.deepEqual(castles, [], 'the engine must not be offered a castle the game does not have');
});

// A rook can leave its corner and come back. The move list proves which right
// survived, even when the pieces sit on their home squares again. The FEN field
// must name only the rights that are left.
const ROOK_TRIP_CASES = [
  {
    name: 'white a1 rook out and back',
    moves: ['e4', 'e5', 'Nc3', 'Nc6', 'Bc4', 'Bc5', 'Nf3', 'h6', 'Rb1', 'h5', 'Ra1', 'Nf6'],
    castling: 'Kkq'
  },
  {
    name: 'black h8 rook out and back',
    moves: ['e4', 'h5', 'Nf3', 'Rh6', 'Bc4', 'Rh8', 'Nc3', 'Nf6'],
    castling: 'KQq'
  },
  {
    name: 'all four rooks out and back',
    moves: ['a4', 'h5', 'Ra3', 'Rh6', 'Ra1', 'Rh8', 'h4', 'a5', 'Rh3', 'Ra6', 'Rh1', 'Ra8'],
    castling: '-'
  }
];

for (const saved of ROOK_TRIP_CASES) {
  test(`a saved game with the ${saved.name} keeps only the rights the moves prove`, () => {
    const { state } = Chess.replaySanMoves(saved.moves);
    const snapshot = new Chess.ChessStateTracker().updateFromDomSnapshot(state.grid, {
      sanMoves: saved.moves,
      plyCount: saved.moves.length
    });
    assert.equal(snapshot.fen.split(' ')[2], saved.castling);
  });
}

// The board can come back to a placement this tracker already holds after a
// rook trip that no poll saw. The old shortcut kept the rights from the first
// read, so the search could offer a castle the game had already taken away.
// Without a move list the board proves nothing, so no right survives.
test('a placement seen again after unseen plies drops every right', () => {
  const before = Chess.replaySanMoves(['e4', 'e5', 'Nc3', 'Nc6', 'Bc4', 'Bc5']);
  const after = Chess.replaySanMoves([
    'e4', 'e5', 'Nc3', 'Nc6', 'Bc4', 'Bc5', 'Rb1', 'Rb8', 'Ra1', 'Ra8'
  ]);
  assert.equal(before.state.placement, after.state.placement, 'the board looks the same');
  assert.equal(Chess.buildFen(after.state).split(' ')[2], 'Kk', 'the moves kept the kingside rights');

  const tracker = new Chess.ChessStateTracker();
  const first = tracker.updateFromDomSnapshot(before.state.grid, {
    sanMoves: ['e4', 'e5', 'Nc3', 'Nc6', 'Bc4', 'Bc5'],
    plyCount: 6
  });
  assert.equal(first.fen.split(' ')[2], 'KQkq');

  const next = tracker.updateFromDomSnapshot(after.state.grid, { plyCount: 10 });
  assert.deepEqual(next.castling, { K: false, Q: false, k: false, q: false });
  assert.equal(next.fen.split(' ')[2], '-');
  const castles = Chess.generateLegalMoves(next)
    .map((move) => Chess.moveToUci(move))
    .filter((uci) => /^e[18][gc][18]$/.test(uci));
  assert.deepEqual(castles, []);
});

test('a move list gives an exact turn and a full uci history', () => {
  const { state } = midgame();
  const snapshot = new Chess.ChessStateTracker().updateFromDomSnapshot(state.grid, {
    plyCount: 5,
    sanMoves: ['e4', 'e5', 'Nf3']
  });
  assert.equal(snapshot.turn, 'b');
  assert.equal(snapshot.turnSource, 'moves');
  assert.deepEqual(snapshot.uciMoves, ['e2e4', 'e7e5', 'g1f3']);
});

test('a tracked game stays certain after its own move', () => {
  const tracker = new Chess.ChessStateTracker();
  const start = tracker.updateFromDomSnapshot(Chess.parseFen(Chess.START_FEN).grid, {});
  assert.equal(start.turnSource, 'start');
  assert.equal(start.turnCertain, true);
  const afterE4 = Chess.replaySanMoves(['e4']);
  const next = tracker.updateFromDomSnapshot(afterE4.state.grid, {});
  assert.equal(next.turn, 'b');
  assert.equal(next.turnCertain, true);
  assert.deepEqual(next.uciMoves, ['e2e4']);
});

test('the search budget outlives the request but stays bounded', () => {
  assert.equal(utils.searchBudgetMs({ moveTimeMs: 700 }), 10200);
  assert.equal(utils.searchBudgetMs({ moveTimeMs: 150 }), 6900);
  assert.equal(utils.searchBudgetMs({ moveTimeMs: 6000 }), 42000);
  assert.ok(utils.searchBudgetMs({}) >= 6000);
});

test('the NNUE verdict is scoped to the pinned mirror and expires', () => {
  const now = 1_700_000_000_000;
  const fresh = JSON.stringify({ mirror: utils.ENGINE_MIRROR, at: now - 1000 });
  assert.equal(utils.nnueSkipActive(fresh, utils.ENGINE_MIRROR, now), true);
  assert.equal(utils.nnueSkipActive(fresh, 'https://example.test/vendor', now), false);
  const stale = JSON.stringify({ mirror: utils.ENGINE_MIRROR, at: now - utils.NNUE_SKIP_TTL_MS - 1 });
  assert.equal(utils.nnueSkipActive(stale, utils.ENGINE_MIRROR, now), false);
  assert.equal(utils.nnueSkipActive('not json', utils.ENGINE_MIRROR, now), false);
  assert.equal(utils.nnueSkipActive('', utils.ENGINE_MIRROR, now), false);
});

test('the engine mirror is pinned to a tag, never to a branch', () => {
  assert.match(utils.ENGINE_MIRROR, /@v\d+\.\d+\.\d+\//);
  assert.ok(!utils.ENGINE_MIRROR.includes('@main'));
});
