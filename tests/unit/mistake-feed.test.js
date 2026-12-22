// Round 84: the Stats tab gets a Mistakes to review card that gathers the
// marked errors of your own moves across the reviewed games in the filter
// (newest game first, costliest move first), and the Game review card adds a
// Time trouble row from the same time-pressure buckets the Stats card uses.
// A rival blunder is not your leak; a game with no stored colour or a review
// from before the flagged list existed contributes nothing instead of zeroes.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragments } = require('./helpers');
const { PANEL_FRAGMENTS, readSource } = require('./fragments.js');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const api = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '60-analysis.js', '62-report.js'],
  '{ reportMistakeFeed, reportWorstGames, reportTimePressure }'
);

test('the mistake feed lists only your own flagged moves, newest game first', () => {
  const list = [
    {
      result: 'loss', color: 'white', opening: 'e4', at: 1000,
      review: {
        errors: 2,
        flagged: [
          { ply: 10, side: 'w', san: 'Qh5', loss: 300, label: 'blunder', best: 'Nf3' },
          { ply: 11, side: 'b', san: 'Nxe5', loss: 120, label: 'mistake', best: 'd6' },
          { ply: 12, side: 'w', san: 'Qxf7', loss: 40, label: 'inaccuracy', best: 'O-O' }
        ]
      }
    },
    {
      result: 'win', color: 'black', opening: 'd4', at: 2000,
      review: {
        errors: 1,
        flagged: [
          { ply: 6, side: 'w', san: 'e4', loss: 90, label: 'mistake', best: 'c4' },
          { ply: 8, side: 'b', san: 'Qxd4', loss: 150, label: 'blunder', best: 'Nf6' }
        ]
      }
    }
  ];
  const rows = api.reportMistakeFeed(list);
  assert.equal(rows.length, 3, 'three of your moves, the rival blunder stays out');
  assert.deepEqual(rows.map((r) => `${r.side}${r.ply}${r.san}`), ['b8Qxd4', 'w10Qh5', 'w12Qxf7']);
  assert.equal(rows[0].opening, 'd4');
  assert.equal(rows[0].result, 'win');
  assert.equal(rows[0].at, 2000);
  assert.equal(rows[0].label, 'blunder');
  assert.equal(rows[0].best, 'Nf6');
  assert.equal(rows[1].label, 'blunder');
  assert.equal(rows[1].best, 'Nf3');
  assert.equal(rows[2].label, 'inaccuracy');
  assert.equal(rows[2].best, 'O-O');
});

test('the costliest moves of one game come first and an unknown colour stays out', () => {
  const list = [
    {
      result: 'loss', color: 'white', opening: 'c4', at: 500,
      review: {
        flagged: [
          { ply: 4, side: 'w', san: 'd5', loss: 60, label: 'mistake', best: 'Nf3' },
          { ply: 9, side: 'w', san: 'Qa4', loss: 210, label: 'blunder', best: 'Nc3' },
          { ply: 14, side: 'w', san: 'Bb4', loss: 210, label: 'blunder', best: 'e3' }
        ]
      }
    },
    {
      result: 'loss', color: 'unknown', opening: 'e4', at: 900,
      review: { flagged: [{ ply: 3, side: 'w', san: 'Bc4', loss: 400, label: 'blunder', best: 'Nf3' }] }
    }
  ];
  const rows = api.reportMistakeFeed(list);
  assert.equal(rows.length, 3, 'the unknown-colour game is not attributed to you');
  assert.deepEqual(rows.map((r) => `${r.san}:${r.loss}`), ['Qa4:210', 'Bb4:210', 'd5:60']);
  assert.equal(rows[0].ply, 9, 'equal cost keeps the earlier ply first');
});

test('the mistake feed is empty without data and respects its cap', () => {
  assert.deepEqual(api.reportMistakeFeed([]), []);
  assert.deepEqual(api.reportMistakeFeed(null), []);
  assert.deepEqual(api.reportMistakeFeed([
    { result: 'win', color: 'white', opening: 'e4', at: 1, review: { flagged: null } },
    { result: 'loss', color: 'white', opening: 'e4', at: 2, review: {} },
    { result: 'draw', color: 'white', opening: 'e4', at: 3, review: null },
    { result: 'win' },
    { color: 'black', opening: 'd4', review: { flagged: [{ ply: 1, side: 'b', loss: 80, label: 'mistake' }] } },
    null,
    { result: 'loss', color: 'black', opening: 'd4', at: 4, review: { flagged: [{ ply: 2, side: 'b', san: 'e5', label: 'blunder' }] } }
  ]), [], 'no flagged list, no result, no colour or no loss is not a row');
  const many = Array.from({ length: 9 }, (_, i) => ({
    result: 'loss', color: 'white', opening: 'e4', at: i + 1,
    review: { flagged: [{ ply: i + 1, side: 'w', san: `m${i}`, loss: 50 + i, label: 'mistake', best: 'x' }] }
  }));
  assert.equal(api.reportMistakeFeed(many).length, 6, 'six rows by default');
  assert.equal(api.reportMistakeFeed(many, 2).length, 2, 'and the cap holds');
  assert.equal(api.reportMistakeFeed(many, 0).length, 1, 'a zero cap still shows one row');
});

test('the panel paints the Time trouble row and the Mistakes to review card', () => {
  const panel = readSource(PANEL_FRAGMENTS);
  assert.match(panel, /<span>Time trouble<\/span><b data-el="reviewTimeTrouble">–<\/b>/, 'the review card carries the Time trouble row');
  assert.match(panel, /<span class="card-t">Mistakes to review<\/span><span class="card-s">your moves<\/span>/, 'Stats carries the Mistakes to review card');
  assert.match(panel, /data-el="mistakeFeed" aria-label="No marked mistakes yet"/);
  assert.match(panel, /this\.paintMistakeFeed\(history \? reportMistakeFeed\(filtered\) : \[\], opening\)/, 'the card paints from the filtered archive');
  assert.match(panel, /'none under 30 s'/, 'the review row has an honest calm state');
  assert.match(panel, /no marked mistakes yet/, 'the feed has an honest empty state');
  // The report side still counts time pressure from the same buckets.
  const tp = api.reportTimePressure([
    { result: 'loss', color: 'white', at: 1, review: { timePressure: { timed: 2, under30: { moves: 1, errors: 1, blunders: 0, lost: 40, accuracy: 50, accuracyMoves: 1 } } } }
  ]);
  assert.equal(tp.under30.moves, 1);
});
