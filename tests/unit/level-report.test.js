'use strict';

// Level check answers one question: did the play sit above or below the
// account rating? It uses the saved delta, so a game without both numbers is
// not a band.

const test = require('node:test');
const assert = require('node:assert/strict');

const { loadFragments } = require('./helpers');

const api = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '60-analysis.js', '62-report.js'],
  '{ reportLevel, doctorRows }'
);

const game = (delta) => ({ result: 'win', moves: 40, myAcpl: 50, rating: 1200, delta });

test('an empty archive asks for rated games', () => {
  const data = api.reportLevel([]);
  assert.equal(data.games, 0);
  assert.equal(data.median, null);
  assert.equal(data.label, 'no rated games');
  assert.equal(data.rows.length, 5);
  assert.ok(data.rows.every((row) => row.count === 0));
});

test('the five bands keep their edges', () => {
  const data = api.reportLevel([120, 100, 99, 25, 24, 0, -24, -25, -99, -100, -140].map(game));
  assert.deepEqual(data.rows.map((row) => row.count), [2, 2, 3, 2, 2]);
  assert.equal(data.median, 0);
  assert.equal(data.above, 4);
  assert.equal(data.below, 4);
  assert.match(data.label, /median 0 · 11 games/);
});

test('an even sample uses the middle pair', () => {
  const data = api.reportLevel([30, 40].map(game));
  assert.equal(data.median, 35);
  assert.equal(data.above, 2);
  assert.equal(data.below, 0);
});

test('a missing or non-numeric delta is not a game', () => {
  const data = api.reportLevel([
    game(30), game(null), game(undefined), { result: 'win' }, { result: 'win', delta: 'x' }, null
  ]);
  assert.equal(data.games, 1);
  assert.equal(data.rows[1].count, 1);
  assert.equal(data.rows.reduce((sum, row) => sum + row.count, 0), 1);
});

test('the doctor reads the level row only when the archive is present', () => {
  const level = api.reportLevel([30, 0, -40].map(game));
  const rows = api.doctorRows({ version: '1.101.88', ply: 1, level });
  const row = rows.find((item) => item.label === 'Level check');
  assert.ok(row);
  assert.equal(row.value, 'median 0 · 3 games');
  assert.equal(row.state, 'ok');
  const without = api.doctorRows({ version: '1.101.88', ply: 1 });
  assert.equal(without.find((item) => item.label === 'Level check'), undefined);
  const empty = api.doctorRows({ version: '1.101.88', ply: 1, level: api.reportLevel([]) });
  assert.equal(empty.find((item) => item.label === 'Level check').state, 'warn');
});
