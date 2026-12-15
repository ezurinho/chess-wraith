'use strict';

// Accuracy from the lichess win% curve, the plain-English move line and the
// offline opening book. All pure helpers: no engine, no DOM.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFragments } = require('./helpers');

const api = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '60-analysis.js'],
  '{ winPercentWhite, moveAccuracy, meanAccuracy, explainBestMove, openingBook, openingBookLabel }'
);
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

test('the win% curve is 50 at level and monotonic', () => {
  assert.equal(api.winPercentWhite(0), 50);
  assert.ok(api.winPercentWhite(300) > 70);
  assert.ok(api.winPercentWhite(-300) < 30);
  assert.equal(api.winPercentWhite(5000), api.winPercentWhite(1000), 'cp is clamped at +-1000');
});

test('a perfect move tops out near 100 and a big drop costs accuracy', () => {
  const best = api.moveAccuracy('w', 0, 0);
  assert.ok(best > 99.9 && best <= 100);
  assert.equal(api.moveAccuracy('w', 0, 40), best, 'a move that gains eval is not over 100');
  const bad = api.moveAccuracy('w', 0, -300);
  const blunder = api.moveAccuracy('w', 0, -900);
  assert.ok(bad < 50 && bad > 15, `300 cp drop: ${bad}`);
  assert.ok(blunder < bad && blunder >= 0, 'a bigger drop scores lower');
  assert.ok(api.moveAccuracy('w', -900, 0) === best, 'a winning move never exceeds the cap');
});

test('black moves mirror white moves and missing pairs stay missing', () => {
  assert.equal(api.moveAccuracy('b', 0, 300), api.moveAccuracy('w', 0, -300));
  assert.equal(api.moveAccuracy('b', -300, 0), api.moveAccuracy('w', 300, 0));
  assert.equal(api.moveAccuracy('w', null, 20), null);
  assert.equal(api.moveAccuracy('w', 20, undefined), null);
  assert.equal(api.moveAccuracy('w', NaN, 20), null);
});

test('the mean accuracy only counts real samples', () => {
  assert.equal(api.meanAccuracy([100, 80]), 90);
  assert.equal(api.meanAccuracy([100, 81]), 90.5);
  assert.equal(api.meanAccuracy([]), null);
  assert.equal(api.meanAccuracy([null, '90', 150, -5]), null);
  assert.equal(api.meanAccuracy([100, null, 150]), 100);
});

test('the move line says what the arrow does', () => {
  assert.equal(api.explainBestMove(START, 'e2e4'), 'advances the pawn to e4');
  assert.equal(api.explainBestMove(START, 'g1f3'), 'develops the knight to f3');
  assert.equal(api.explainBestMove(START, 'g1f3', { mateIn: 3 }), 'forces mate in 3');
  const capture = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
  assert.equal(api.explainBestMove(capture, 'e4d5'), 'pawn takes the pawn on d5');
  const knight = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
  assert.equal(api.explainBestMove(knight, 'f3e5'), 'takes the pawn on e5');
  const castle = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
  assert.equal(api.explainBestMove(castle, 'e1g1'), 'castles kingside');
  assert.equal(api.explainBestMove(castle, 'e1c1'), 'castles queenside');
  const mate = '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1';
  assert.equal(api.explainBestMove(mate, 'a1a8'), 'checkmate');
  const check = '4k3/8/8/8/8/8/8/4K2R w K - 0 1';
  assert.equal(api.explainBestMove(check, 'h1h8'), 'moves the rook to h8 with check');
  const promo = '8/P7/8/7k/8/8/8/4K3 w - - 0 1';
  assert.equal(api.explainBestMove(promo, 'a7a8q'), 'promotes a pawn to a queen');
  assert.equal(api.explainBestMove(START, 'e2e5'), '', 'illegal move is not explained');
  assert.equal(api.explainBestMove('not a fen', 'e2e4'), '');
  assert.equal(api.explainBestMove(START, ''), '');
});

test('the opening book names the line and says when it is out of book', () => {
  assert.deepEqual(api.openingBook([]), { name: '', book: false, plies: 0 });
  const ruy = api.openingBook(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']);
  assert.deepEqual(ruy, { name: 'Ruy Lopez', book: true, plies: 5 });
  assert.equal(api.openingBookLabel(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5+', 'a6']), 'Ruy Lopez, Morphy Defense · book');
  const long = ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O'];
  assert.equal(api.openingBook(long).book, false);
  assert.equal(api.openingBookLabel(long), 'Ruy Lopez, Morphy Defense · out of book');
  assert.deepEqual(api.openingBook(['a3']), { name: 'unknown', book: false, plies: 1 });
  assert.equal(api.openingBookLabel(['a3']), 'unknown · out of book');
  assert.equal(api.openingBookLabel([]), '–');
  assert.equal(api.openingBookLabel(['e4', 'c5', 'Nf3', 'Nc6']), 'Sicilian, Open · book');
  assert.equal(api.openingBookLabel(['d4', 'd5', 'c4', 'e6']), "Queen's Gambit Declined · book");
});
