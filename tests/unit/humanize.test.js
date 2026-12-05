'use strict';

// The near-equal pick and the delay model are what make the bot play like a
// person: the weighted draw, the mate guard and the clock clamps are tested as
// the behavior a game depends on, not as an implementation detail.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const Chess = require(path.resolve(__dirname, '..', '..', 'src', '30-chess.js'));

const line = (uci, scoreCp, mateIn = null) => ({ bestUci: uci, scoreCp, mateIn });

test('the eval text names a mate, a null score and a signed pawn score', () => {
  assert.equal(Chess.formatEvalText(null, 3), '+M3');
  assert.equal(Chess.formatEvalText(null, -2), '-M2');
  assert.equal(Chess.formatEvalText(null, null), '0.0');
  assert.equal(Chess.formatEvalText(120, null), '+1.20');
  assert.equal(Chess.formatEvalText(-35, null), '-0.35');
  assert.equal(Chess.formatEvalText(0, null), '0.00');
});

test('the win percent stays inside the bar, not on the pixel', () => {
  assert.equal(Chess.evalToWhitePercent(null, 2), 100);
  assert.equal(Chess.evalToWhitePercent(null, -2), 0);
  assert.equal(Chess.evalToWhitePercent(null, null), 50);
  assert.equal(Chess.evalToWhitePercent(0, null), 50);
  assert.equal(Chess.evalToWhitePercent(10000, null), 96);
  assert.equal(Chess.evalToWhitePercent(-10000, null), 4);
  assert.ok(Chess.evalToWhitePercent(300, null) > 50);
  assert.ok(Chess.evalToWhitePercent(-300, null) < 50);
});

test('an empty list is no move, not a zero move', () => {
  assert.equal(Chess.pickHumanizedMove([], 'club'), null);
  assert.equal(Chess.pickHumanizedMove(null, 'club'), null);
  assert.equal(Chess.pickHumanizedMove('e4', 'club'), null);
});

test('one line is the engine move, with no draw to make', () => {
  const only = Chess.pickHumanizedMove([line('e2e4', 20)], 'casual');
  assert.deepEqual({ index: only.index, cpLoss: only.cpLoss, mode: only.mode },
    { index: 0, cpLoss: 0, mode: 'engine' });
});

test('a mate for the best move is taken instead of drawn', () => {
  const best = line('d1h5', null, 2);
  const pick = Chess.pickHumanizedMove([best, line('a2a3', 20)], 'casual');
  assert.equal(pick.mode, 'casual');
  assert.equal(pick.index, 0);
  assert.equal(pick.line, best);
  assert.equal(pick.cpLoss, 0);
});

test('a candidate that walks into a mate is never drawn', () => {
  const lines = [line('e2e4', 20), line('a2a3', 20, -3), line('d2d4', 18)];
  const last = Chess.pickHumanizedMove(lines, 'casual', () => 0.999);
  assert.equal(last.index, 2, 'the third line is the last eligible one');
  assert.equal(last.cpLoss, 2);
});

test('the draw keeps the first line with a low roll and the last with a high one', () => {
  const lines = [line('e2e4', 20), line('d2d4', 15)];
  assert.equal(Chess.pickHumanizedMove(lines, 'casual', () => 0).index, 0);
  const high = Chess.pickHumanizedMove(lines, 'casual', () => 0.999);
  assert.equal(high.index, 1);
  assert.equal(high.cpLoss, 5);
  assert.equal(high.mode, 'casual');
});

// A roll sequence, so a test can cross the spike chance the delay has.
function sequence(values) {
  let index = 0;
  return () => (index < values.length ? values[index++] : 0.5);
}

test('the weighting flips the draw at the profile scale, not at the middle', () => {
  // casual: a 5 cp drop weighs exp(-5/155), so the flip sits near 0.508. A
  // uniform draw flips at 0.5 and a broken temperature far later: both fail
  // here. club: the 10 cp drop weighs exp(-10/80) and flips near 0.531.
  const casual = [line('e2e4', 20), line('d2d4', 15)];
  assert.equal(Chess.pickHumanizedMove(casual, 'casual', sequence([0.505])).index, 0);
  assert.equal(Chess.pickHumanizedMove(casual, 'casual', sequence([0.6])).index, 1);
  const club = [line('e2e4', 20), line('d2d4', 10)];
  assert.equal(Chess.pickHumanizedMove(club, 'club', sequence([0.52])).index, 0);
  assert.equal(Chess.pickHumanizedMove(club, 'club', sequence([0.55])).index, 1);
});

test('a lost mate is never drawn, even where the cap alone would allow it', () => {
  // The cap covers the common case; when the engine's own score is below a
  // lost mate, only the mate rule keeps it out.
  const losing = [line('e2e4', -29900), line('a2a3', null, -3)];
  for (const roll of [0, 0.5, 0.999]) {
    assert.equal(Chess.pickHumanizedMove(losing, 'casual', () => roll).index, 0);
  }
});

test('a spike makes the move slower than the plain model', () => {
  // skew 0.5, spike branch taken, spike 1.45 + 0.5 * 0.55 = 1.725.
  const spike = sequence([0.5, 0.5, 0.5, 0.1, 0.5]);
  assert.equal(Chess.computeHumanDelayMs({ rng: spike }), 1294);
});

test('a drop over the profile cap is never drawn', () => {
  const lines = [line('e2e4', 20), line('a2a3', -400)];
  for (const roll of [0, 0.5, 0.999]) {
    assert.equal(Chess.pickHumanizedMove(lines, 'casual', () => roll).index, 0);
  }
});

test('an unknown playstyle plays the engine move', () => {
  const lines = [line('e2e4', 20), line('d2d4', 15)];
  assert.equal(Chess.pickHumanizedMove(lines, 'unknown', () => 0.999).mode, 'engine');
});

test('the delay is bounded and follows the clock', () => {
  const rng = () => 0.5;
  assert.equal(Chess.computeHumanDelayMs({ rng }), 788);
  assert.equal(Chess.computeHumanDelayMs({ baseDelayMs: 10, rng }), 158);
  assert.equal(Chess.computeHumanDelayMs({ baseDelayMs: 10000, rng }), 4500);
  assert.equal(Chess.computeHumanDelayMs({ legalMoveCount: 2, rng }), 299);
  assert.equal(Chess.computeHumanDelayMs({ plyCount: 3, rng }), 433);
  assert.equal(Chess.computeHumanDelayMs({ isCapture: true, rng }), 567);
});

test('a low clock is answered fast, and the clock is opt-out', () => {
  const rng = () => 0.5;
  assert.equal(Chess.computeHumanDelayMs({ clockSeconds: 5, rng }), 155);
  assert.equal(Chess.computeHumanDelayMs({ clockSeconds: 12, rng }), 280);
  assert.equal(Chess.computeHumanDelayMs({ clockSeconds: 20, rng }), 512);
  assert.equal(Chess.computeHumanDelayMs({ clockSeconds: 5, clockAware: false, rng }), 788);
  assert.equal(Chess.computeHumanDelayMs({ clockSeconds: null, rng }), 788);
});
