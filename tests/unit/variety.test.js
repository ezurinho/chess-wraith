'use strict';

// The opening counter is a claim about repetition, so it is tested as one: the
// percentage has to name the move it belongs to, and a repertoire too small to
// read must say so instead of showing a confident 0%.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFragments } = require('./helpers');

const utils = loadFragments(['10-config.js', '20-utils.js'], '{ openingVariety }');

test('the opening row names the top first move and counts the lines', () => {
  const opening = { games: 10, white: { e4: 0.62, d4: 0.25, c4: 0.13 } };
  const result = utils.openingVariety(opening);
  assert.equal(result.top, 'e4');
  assert.equal(result.share, 0.62);
  assert.equal(result.distinct, 3);
  assert.equal(result.games, 10);
  assert.equal(result.label, 'e4 62% · 3 lines');
});

test('fewer than five games is none yet, not zero percent', () => {
  assert.equal(utils.openingVariety({ games: 4, white: { e4: 1 } }).label, 'none yet');
  assert.equal(utils.openingVariety(null).label, 'none yet');
  assert.equal(utils.openingVariety({ games: 12, white: {} }).label, 'none yet');
});

test('a black repertoire falls back to the reply table', () => {
  const opening = { games: 8, white: {}, black: { e5: 0.5, c5: 0.3, e6: 0.2 } };
  assert.equal(utils.openingVariety(opening).label, 'e5 50% · 3 lines');
  const tied = { games: 6, white: { d4: 0.5, e4: 0.5 } };
  assert.equal(utils.openingVariety(tied).top, 'd4', 'a tie is stable, alphabetical');
  assert.equal(utils.openingVariety({ games: 9, white: { e4: 0 } }).label, 'none yet');
});
