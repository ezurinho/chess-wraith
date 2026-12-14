'use strict';

// Sessions answer one question: how did the night go? Games less than 30
// minutes apart stay in one session; a longer pause starts a new one.

const test = require('node:test');
const assert = require('node:assert/strict');

const { loadFragments } = require('./helpers');

const api = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '60-analysis.js', '62-report.js'],
  '{ reportSessions, doctorRows }'
);

const minute = 60 * 1000;
const game = (result, at) => ({ result, moves: 40, myAcpl: 50, at });

test('a 30 minute gap starts a new session', () => {
  const data = api.reportSessions([
    game('win', 0), game('win', 10 * minute), game('loss', 60 * minute)
  ]);
  assert.equal(data.count, 2);
  assert.equal(data.sessions.length, 2);
  assert.equal(data.sessions[0].games, 2);
  assert.equal(data.sessions[0].score, 100);
  assert.equal(data.sessions[1].score, 0);
  assert.equal(data.last.games, 1);
});

test('a draw is half a point and a missing result or time is not a game', () => {
  const data = api.reportSessions([
    game('win', 0), game('draw', minute), game('draw', 2 * minute), game('loss', 3 * minute),
    { result: 'win' }, { result: 'win', at: 'x' }, null
  ]);
  assert.equal(data.games, 4);
  assert.equal(data.sessions[0].score, 50);
  assert.equal(data.sessions[0].games, 4);
});

test('the card draws the last six sessions and keeps the full count', () => {
  const list = Array.from({ length: 8 }, (_, index) => game('win', index * 60 * minute));
  const data = api.reportSessions(list);
  assert.equal(data.count, 8);
  assert.equal(data.sessions.length, 6);
  assert.equal(data.games, 8);
  assert.equal(data.best.score, 100);
});

test('an empty archive has no sessions and no headline', () => {
  const data = api.reportSessions([]);
  assert.equal(data.count, 0);
  assert.equal(data.sessions.length, 0);
  assert.equal(data.last, null);
  assert.equal(data.best, null);
});

test('the setup check names the session count and the last score', () => {
  const data = api.reportSessions([game('win', 0), game('loss', 60 * minute)]);
  const rows = api.doctorRows({ version: '1.101.87', sessions: data });
  const row = rows.find((item) => item.label === 'Sessions');
  assert.equal(row.value, '2 sessions · last 0%');
  assert.equal(row.state, 'ok');
  const empty = api.doctorRows({ version: '1.101.87', sessions: api.reportSessions([]) }).find((item) => item.label === 'Sessions');
  assert.equal(empty.value, 'No sessions yet');
  assert.equal(empty.state, 'warn');
});
