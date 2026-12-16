'use strict';

// Rivals answers one question: how does the record look against stronger,
// even and weaker opponents? It needs both ratings; a game missing either is
// an unrated rival, not a band.

const test = require('node:test');
const assert = require('node:assert/strict');

const { loadFragments } = require('./helpers');

const api = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '60-analysis.js', '62-report.js'],
  '{ reportRivals, gameReport, reportCsv, readReportHistory, reportHistoryKey, doctorRows }'
);

const game = (oppRating, result, rating = 1200) => ({ result, moves: 40, rating, oppRating });

test('an empty archive asks for rated rivals', () => {
  const data = api.reportRivals([]);
  assert.equal(data.games, 0);
  assert.equal(data.unknown, 0);
  assert.equal(data.average, null);
  assert.equal(data.label, 'no rated rivals');
  assert.equal(data.rows.length, 3);
  assert.deepEqual(data.rows.map((row) => row.key), ['stronger', 'even', 'weaker']);
  assert.ok(data.rows.every((row) => row.games === 0 && row.score === 0));
});

test('the three bands keep their edges and a draw is half a point', () => {
  const data = api.reportRivals([
    game(1300, 'win'),   // +100 stronger
    game(1299, 'draw'),  // +99 even
    game(1200, 'win'),   // 0 even
    game(1101, 'loss'),  // -99 even
    game(1100, 'loss')   // -100 weaker
  ]);
  assert.deepEqual(data.rows.map((row) => row.games), [1, 3, 1]);
  assert.equal(data.rows[0].score, 100);
  assert.equal(data.rows[1].score, 50, '(0.5 + 1 + 0) / 3 is 50%');
  assert.equal(data.rows[2].score, 0);
  assert.equal(data.rows[1].wins, 1);
  assert.equal(data.rows[1].draws, 1);
  assert.equal(data.rows[1].losses, 1);
  assert.equal(data.games, 5);
  assert.equal(data.average, 0);
  assert.equal(data.max, 3);
  assert.match(data.label, /^rivals average 0 · 5 games$/);
  assert.equal(data.detail, '1 stronger · 3 even · 1 weaker.');
});

test('the average names the direction and a missing rating is not a band', () => {
  const data = api.reportRivals([
    game(1500, 'win'),
    game(1450, 'loss'),
    { result: 'win', rating: 1200 },          // no rival rating
    { result: 'win', oppRating: 1200 },       // no account rating
    { result: 'win', rating: null, oppRating: 1200 },
    { result: 'aborted', rating: 1200, oppRating: 1200 }
  ]);
  assert.equal(data.games, 2);
  assert.equal(data.unknown, 3, 'three played games had no pair of ratings');
  assert.equal(data.average, 275, 'the unknown rows do not drag the average');
  assert.match(data.label, /rivals average \+275 · 2 games/);
  assert.equal(data.rows[0].score, 50);
});

test('a stored rival rating follows the same rule as the other numbers', () => {
  const store = new Map();
  const previous = global.localStorage;
  global.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key)
  };
  try {
    store.set(api.reportHistoryKey('someone'), JSON.stringify([
      { result: 'win', rating: 1200, oppRating: 1310, at: 1 },
      { result: 'loss', rating: 1200, oppRating: '', at: 2 },
      { result: 'win', rating: 1200, oppRating: true, at: 3 },
      { result: 'draw', rating: 1200, oppRating: '-40', at: 4 }
    ]));
    const list = api.readReportHistory('someone');
    assert.equal(list[0].oppRating, 1310);
    assert.equal(list[1].oppRating, null, 'a blank is a missing rating, not a zero');
    assert.equal(list[2].oppRating, null, 'a boolean is not a rating');
    assert.equal(list[3].oppRating, null, 'a negative rating is not a rating');
  } finally {
    global.localStorage = previous;
  }
});

test('the per-game report carries the rival rating and never a made-up one', () => {
  const report = api.gameReport({
    result: 'win', moves: 40, rating: 1200, oppRating: '1310',
    myLosses: [10, 10, 10, 10, 10]
  });
  assert.equal(report.oppRating, 1310);
  assert.equal(api.gameReport({ result: 'win', oppRating: 0 }).oppRating, null);
  assert.equal(api.gameReport({ result: 'win', oppRating: -5 }).oppRating, null);
  assert.equal(api.gameReport({ result: 'win', oppRating: [] }).oppRating, null);
  assert.equal(api.gameReport({ result: 'win' }).oppRating, null);
});

test('the CSV export carries the rival rating column', () => {
  const csv = api.reportCsv([
    { result: 'win', at: 1700000000000, rating: 1200, oppRating: 1310 },
    { result: 'loss', at: 1700000001000, rating: 1200 }
  ]);
  const rows = csv.split('\r\n');
  const head = rows[0].split(',');
  assert.ok(head.indexOf('opp_rating') >= 0, 'the export carries an opp_rating column');
  assert.equal(rows[1].split(',')[head.indexOf('opp_rating')], '1310');
  assert.equal(rows[2].split(',')[head.indexOf('opp_rating')], '', 'a missing rival rating is an empty cell');
});

test('the setup check names rivals only when the archive was handed over', () => {
  const rivals = api.reportRivals([game(1310, 'win'), game(1250, 'loss')]);
  const withRow = api.doctorRows({ rivals });
  const row = withRow.find((item) => item.label === 'Rivals');
  assert.ok(row, 'a rivals row is present when the archive exists');
  assert.equal(row.state, 'ok');
  assert.match(row.value, /rivals average/);
  const empty = api.doctorRows({ rivals: api.reportRivals([]) });
  assert.equal(empty.find((item) => item.label === 'Rivals').state, 'warn');
  assert.equal(empty.find((item) => item.label === 'Rivals').value, 'no rated rivals');
  assert.equal(api.doctorRows({}).some((item) => item.label === 'Rivals'), false,
    'no archive means no rivals row');
});
