'use strict';

// The eval text is what the engine card shows, so it is tested on the shapes a
// real search returns: a mate, a missing score and a signed pawn score.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const Chess = require(path.resolve(__dirname, '..', '..', 'src', '30-chess.js'));

test('the eval text names a mate, a null score and a signed pawn score', () => {
  assert.equal(Chess.formatEvalText(null, 3), '+M3');
  assert.equal(Chess.formatEvalText(null, -2), '-M2');
  // No score yet is not 0.0: the panel draws its own dash for the empty text.
  assert.equal(Chess.formatEvalText(null, null), '');
  assert.equal(Chess.formatEvalText(120, null), '+1.20');
  assert.equal(Chess.formatEvalText(-35, null), '-0.35');
  assert.equal(Chess.formatEvalText(0, null), '0.00');
});
