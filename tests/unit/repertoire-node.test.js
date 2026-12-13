'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFragments } = require('./helpers');

const api = loadFragments(
  ['10-config.js', '20-utils.js', '55-pace.js'],
  '{ repertoireTableFor }'
);

// The shape `repertoireFromGames` writes: keys are the whole prefix, so White's
// nodes have an even number of moves and Black's an odd one.
const opening = {
  white: { e4: 0.6, d4: 0.4 },
  black: { e5: 0.7, c5: 0.3 },
  blackByFirst: { e2e4: { e5: 0.75, c5: 0.25 }, d2d4: { d5: 1 } },
  tree: {
    '': { e4: 0.6, d4: 0.4 },
    'e4 e5': { Nf3: 0.7, Bc4: 0.3 },
    'e4 e5 Nf3 Nc6': { Bb5: 0.8, d4: 0.2 },
  },
  games: 12,
};

test('the first move of each side uses the side table', () => {
  assert.deepEqual(
    api.repertoireTableFor(opening, { turn: 'w', played: 0, prefix: [] }),
    opening.white
  );
  assert.deepEqual(
    api.repertoireTableFor(opening, { turn: 'b', played: 1, prefix: ['e4'], firstUci: 'e2e4' }),
    opening.blackByFirst.e2e4
  );
});

test('the second move uses its own node, not the first-move table', () => {
  assert.deepEqual(
    api.repertoireTableFor(opening, { turn: 'w', played: 2, prefix: ['e4', 'e5'] }),
    opening.tree['e4 e5']
  );
  // The old walk went back to the empty prefix and handed White e4 again.
  assert.equal(
    api.repertoireTableFor(opening, { turn: 'w', played: 2, prefix: ['e4', 'c5'] }),
    null
  );
});

test('a later move never falls back to an earlier turn of the same player', () => {
  // Ply 3 is Black's second move: the 'e4' table holds Black's first reply.
  assert.equal(
    api.repertoireTableFor(opening, { turn: 'b', played: 3, prefix: ['e4', 'e5', 'Nf3'] }),
    null
  );
  assert.deepEqual(
    api.repertoireTableFor(opening, { turn: 'w', played: 4, prefix: ['e4', 'e5', 'Nf3', 'Nc6'] }),
    opening.tree['e4 e5 Nf3 Nc6']
  );
});

test('a first move without a side table is no table, not a guess', () => {
  assert.equal(api.repertoireTableFor({ white: {}, black: {} }, { turn: 'w', played: 0 }), null);
  assert.equal(api.repertoireTableFor(null, { turn: 'w', played: 0 }), null);
});
