// Round 71: Study plan from the player's own leaks, blunder-free streak and
// best reviewed games cards, and a Stats JSON export for the active filter.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFragments } = require('./helpers');

const api = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '60-analysis.js', '62-report.js'],
  '{ reportBestGames, reportStudyPlan, statsJson }'
);

test('the clean streak skips unreviewed games and the best rows sort by accuracy then blunders', () => {
  const archive = [
    { result: 'win', color: 'white', opening: 'e4', at: 1, review: { errors: 0, blunder: 0, accuracy: 90 } },
    { result: 'loss', color: 'white', opening: 'd4', at: 2, review: { errors: 3, blunder: 1, accuracy: 60 } },
    { result: 'win', color: 'white', opening: 'e4', at: 3, review: { errors: 1, blunder: 0, accuracy: 80 } },
    { result: 'win', color: 'black', opening: 'c5', at: 4, review: { errors: 0, blunder: 0, accuracy: 95 } },
    { result: 'win', color: 'white', opening: 'e4', at: 5, review: null },
    { result: 'draw', color: 'black', opening: 'd4', at: 6, review: { errors: 0, blunder: 0, accuracy: null } }
  ];
  const best = api.reportBestGames(archive, 3);
  assert.equal(best.games, 5, 'only reviewed games are samples');
  assert.equal(best.current, 3, 'three clean reviewed games in a row at the newest end');
  assert.equal(best.best, 3);
  assert.equal(best.lastClean.opening, 'd4');
  assert.equal(best.lastClean.result, 'draw');
  assert.equal(best.lastClean.accuracy, null);
  assert.equal(best.label, 'clean run 3 · best 3');
  assert.deepEqual(best.rows.map((row) => row.accuracy), [95, 90, 80]);
  assert.equal(best.rows[2].opening, 'e4');
  assert.equal(best.rows[2].blunders, 0);
  const empty = api.reportBestGames(null);
  assert.equal(empty.games, 0);
  assert.equal(empty.label, 'no reviewed games yet');
  assert.deepEqual(empty.rows, []);
});

test('the study plan needs repeated evidence and ranks real leaks', () => {
  const archive = [
    { result: 'loss', color: 'white', opening: 'e4', myAcpl: 120, at: 1, review: {
      errors: 3, blunder: 2, accuracy: 55,
      pattern: { key: 'phase:middle', label: 'middle game', lens: 'phase', lost: 300, errors: 3, moves: 3 },
      phases: { opening: { lost: 20, errors: 0, moves: 4 }, middle: { lost: 300, errors: 3, moves: 3 }, endgame: { lost: 0, errors: 0, moves: 0 } },
      timePressure: { timed: 4, under30: { moves: 3, errors: 2, blunders: 1, lost: 200, accuracy: 50, accuracyMoves: 3 }, under15: { moves: 1, errors: 1, blunders: 1, lost: 100, accuracy: 20, accuracyMoves: 1 } }
    } },
    { result: 'loss', color: 'white', opening: 'e4', myAcpl: 110, at: 2, review: {
      errors: 2, blunder: 1, accuracy: 62,
      pattern: { key: 'phase:middle', label: 'middle game', lens: 'phase', lost: 200, errors: 2, moves: 2 },
      phases: { opening: { lost: 10, errors: 0, moves: 3 }, middle: { lost: 200, errors: 2, moves: 2 }, endgame: { lost: 0, errors: 0, moves: 0 } },
      timePressure: { timed: 4, under30: { moves: 1, errors: 0, blunders: 0, lost: 0, accuracy: 80, accuracyMoves: 1 }, under15: { moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: null, accuracyMoves: 0 } }
    } },
    { result: 'win', color: 'white', opening: 'd4', myAcpl: 50, at: 3, review: {
      errors: 0, blunder: 0, accuracy: 92,
      phases: { opening: { lost: 0, errors: 0, moves: 3 }, middle: { lost: 0, errors: 0, moves: 3 }, endgame: { lost: 0, errors: 0, moves: 0 } },
      timePressure: { timed: 3, under30: { moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: null, accuracyMoves: 0 }, under15: { moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: null, accuracyMoves: 0 } }
    } }
  ];
  const plan = api.reportStudyPlan(archive, 3);
  assert.equal(plan.games, 3);
  assert.equal(plan.reviewed, 3);
  assert.equal(plan.items.length, 3);
  assert.equal(plan.items[0].key, 'opening:e4', 'a two-game opening leak leads the plan');
  assert.equal(plan.items[0].opening, 'e4');
  assert.match(plan.items[0].detail, /2 losses in 2 games \(100%\)/);
  assert.ok(plan.items.some((item) => item.key === 'phase:middle' && /steady the middle game/.test(item.title)));
  const one = api.reportStudyPlan([
    { result: 'loss', color: 'white', opening: 'e4', at: 1, review: { errors: 1, blunder: 1, accuracy: 50, timePressure: { timed: 1, under30: { moves: 1, errors: 1, blunders: 1, lost: 90, accuracy: 30, accuracyMoves: 1 } } } }
  ]);
  assert.equal(one.items.length, 0, 'one loss and one timed move are not a plan');
  assert.equal(one.label, 'no repeated leak yet');
  const empty = api.reportStudyPlan([]);
  assert.equal(empty.label, 'no reviewed games yet');
  assert.match(empty.detail, /graded moves/);
});

test('the stats JSON export carries the filter, summary, plan and safe rows', () => {
  const archive = [
    { result: 'win', color: 'white', opening: 'e4', at: 10, moves: 30, myAcpl: 40, rating: 1200, peakCp: 350, review: { errors: 0, blunder: 0, accuracy: 88 } },
    { result: 'loss', color: 'black', opening: 'd4', at: 20, moves: 40, myAcpl: 90, rating: 1190, review: null }
  ];
  const parsed = JSON.parse(api.statsJson(archive, { color: 'black', opening: 'd4' }));
  assert.equal(parsed.schema, 'chess-wraith-stats');
  assert.equal(parsed.version, 1);
  assert.equal(parsed.filter.color, 'black');
  assert.equal(parsed.filter.opening, 'd4');
  assert.equal(parsed.games, 2);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0].my_acpl, 40);
  assert.equal(parsed.rows[0].accuracy, 88);
  assert.equal(parsed.rows[0].review_blunders, 0);
  assert.equal(parsed.rows[1].accuracy, null, 'an unreviewed game keeps its accuracy null');
  assert.equal(parsed.rows[1].errors, null);
  assert.equal(parsed.clean_streak.current, 1);
  assert.equal(parsed.study_plan.items.length, 0);
  assert.equal(parsed.summary.games, 2);
  const fallback = JSON.parse(api.statsJson(archive, { color: 'junk', opening: '' }));
  assert.equal(fallback.filter.color, 'all');
  assert.equal(fallback.filter.opening, 'all');
  assert.ok(Date.parse(fallback.generated_at) > 0);
});
