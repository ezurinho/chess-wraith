// Round 73: Time controls table from the saved clock class and the Records
// card (win/unbeaten streaks, cleanest ACPL, best accuracy, best local day).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFragments } = require('./helpers');

const api = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '60-analysis.js', '62-report.js'],
  '{ reportTimeClass, reportTimeControls, reportRecords, gameReport, readReport, reportCsv, statsJson }'
);

test('the clock class is stored and junk reads as null', () => {
  assert.equal(api.reportTimeClass(' Bullet '), 'bullet');
  assert.equal(api.reportTimeClass('BLITZ'), 'blitz');
  assert.equal(api.reportTimeClass('rapid'), 'rapid');
  assert.equal(api.reportTimeClass('daily'), 'daily');
  assert.equal(api.reportTimeClass('classical'), null);
  assert.equal(api.reportTimeClass(''), null);
  assert.equal(api.reportTimeClass(null), null);
  assert.equal(api.reportTimeClass(3), null);
  const made = api.gameReport({ result: 'win', timeClass: 'blitz', myLosses: [10, 20, 30, 40, 50], at: 10 });
  assert.equal(made.timeClass, 'blitz');
  assert.equal(api.gameReport({ result: 'win', timeClass: 'junk' }).timeClass, null);
});

test('time controls add only games that stored a class and name the best score', () => {
  const archive = [
    { result: 'win', timeClass: 'blitz', myAcpl: 40, review: { accuracy: 80, errors: 0 }, at: 1 },
    { result: 'loss', timeClass: 'blitz', myAcpl: 100, review: { accuracy: 60, errors: 2 }, at: 2 },
    { result: 'draw', timeClass: 'rapid', myAcpl: 55, review: { accuracy: 70, errors: 1 }, at: 3 },
    { result: 'win', timeClass: 'rapid', myAcpl: 65, review: null, at: 4 },
    { result: 'win', timeClass: 'bullet', at: 5 },
    { result: 'win', at: 6, myAcpl: 5 },
    { result: 'win', timeClass: 'classical', at: 7 }
  ];
  const table = api.reportTimeControls(archive);
  assert.equal(table.games, 5, 'two old games without a class and one junk class stay out');
  const byKey = Object.fromEntries(table.rows.map((row) => [row.key, row]));
  assert.equal(byKey.blitz.games, 2);
  assert.equal(byKey.blitz.score, 50);
  assert.equal(byKey.blitz.accuracy, 70);
  assert.equal(byKey.blitz.acpl, 70);
  assert.equal(byKey.rapid.score, 75, 'a draw is half a point');
  assert.equal(byKey.rapid.accuracy, 70, 'a game without a review is skipped from accuracy');
  assert.equal(byKey.rapid.acpl, 60);
  assert.equal(byKey.bullet.score, 100);
  assert.equal(byKey.bullet.accuracy, null);
  assert.equal(byKey.daily.games, 0);
  assert.equal(byKey.daily.score, 0);
  assert.equal(table.best.key, 'bullet', 'highest score wins even with no accuracy');
  const tie = api.reportTimeControls([
    { result: 'win', timeClass: 'blitz', at: 1 },
    { result: 'win', timeClass: 'rapid', at: 2 }
  ]);
  assert.equal(tie.best.key, 'blitz', 'a tie keeps the fixed bullet-blitz-rapid-daily order');
  const empty = api.reportTimeControls([]);
  assert.equal(empty.games, 0);
  assert.equal(empty.best, null);
  assert.equal(empty.label, 'no time class saved');
  assert.match(empty.detail, /Old games stay out/);
});

test('records count streaks and single-game marks without inventing missing values', () => {
  const day = new Date(2026, 11, 16, 12, 0, 0).getTime();
  const archive = [
    { result: 'win', opening: 'e4', myAcpl: 70, review: { accuracy: 72 }, at: day },
    { result: 'win', opening: 'd4', myAcpl: 45, review: { accuracy: 90 }, at: day + 3600000 },
    { result: 'draw', opening: 'c4', myAcpl: 60, review: { accuracy: 85 }, at: day + 7200000 },
    { result: 'win', opening: 'e4', myAcpl: 30, review: { accuracy: 95 }, at: day + 86400000 },
    { result: 'loss', opening: 'e4', myAcpl: 120, review: { accuracy: 50 }, at: day + 2 * 86400000 },
    { result: 'win', opening: 'd4', myAcpl: null, review: null, at: day + 3 * 86400000 }
  ];
  const rec = api.reportRecords(archive);
  assert.equal(rec.games, 6);
  assert.equal(rec.winStreak, 2, 'the longest run of wins, not the current one');
  assert.equal(rec.unbeatenStreak, 4, 'W W D W is four unbeaten');
  assert.deepEqual(rec.bestAcpl, { acpl: 30, opening: 'e4', result: 'win' });
  assert.deepEqual(rec.bestAccuracy, { accuracy: 95, opening: 'e4', result: 'win' });
  assert.equal(rec.bestDay.wins, 2, 'the first local day has two wins');
  assert.equal(rec.bestDay.games, 3);
  assert.match(rec.label, /win streak 2 · unbeaten 4/);
  const missing = api.reportRecords([
    { result: 'draw', at: 0 },
    { result: 'loss', myAcpl: 'junk', review: { accuracy: 'x' } }
  ]);
  assert.equal(missing.bestAcpl, null);
  assert.equal(missing.bestAccuracy, null);
  assert.equal(missing.bestDay, null, 'a game with no timestamp is not a day');
  const empty = api.reportRecords([]);
  assert.equal(empty.games, 0);
  assert.equal(empty.label, 'no games yet');
  assert.equal(empty.upset, null);
});

test('biggest upset is the win over the highest-rated opponent minus own rating', () => {
  const rec = api.reportRecords([
    { result: 'win', rating: 1200, oppRating: 1350, opening: 'e4' },
    { result: 'win', rating: 1200, oppRating: 1500, opening: 'd4' },
    { result: 'loss', rating: 1200, oppRating: 1900, opening: 'c4' },
    { result: 'win', rating: 1200, oppRating: 1100, opening: 'e4' },
    { result: 'win', rating: 1200, opening: 'e4' },
    { result: 'win', oppRating: 1600 }
  ]);
  assert.deepEqual(rec.upset, { diff: 300, opp: 1500, mine: 1200, opening: 'd4' });
  // Equal gaps keep the earlier win; a rated win against a lower-rated rival
  // stays the upset, with a negative gap instead of an empty cell.
  const tie = api.reportRecords([
    { result: 'win', rating: 1200, oppRating: 1320, opening: 'e4' },
    { result: 'win', rating: 1200, oppRating: 1320, opening: 'd4' }
  ]);
  assert.equal(tie.upset.opening, 'e4');
  assert.equal(tie.upset.diff, 120);
  const lower = api.reportRecords([{ result: 'win', rating: 1300, oppRating: 1250 }]);
  assert.equal(lower.upset.diff, -50);
  assert.equal(lower.upset.opening, 'unknown');
  // No rated win: draws and losses do not count, missing ratings are not zero.
  assert.equal(api.reportRecords([
    { result: 'draw', rating: 1200, oppRating: 1700 },
    { result: 'loss', rating: 1200, oppRating: 1700 },
    { result: 'win', rating: 0, oppRating: 1700 }
  ]).upset, null);
});

test('win rate by side counts only games with a known color', () => {
  const rec = api.reportRecords([
    { result: 'win', color: 'white' },
    { result: 'loss', color: 'white' },
    { result: 'draw', color: 'white' },
    { result: 'win', color: 'black' }
  ]);
  assert.equal(rec.byColor.white.games, 3);
  assert.equal(rec.byColor.white.wins, 1);
  assert.equal(rec.byColor.white.percent, 33);
  assert.equal(rec.byColor.black.games, 1);
  assert.equal(rec.byColor.black.percent, 100);
  // No game for a side leaves it null, never 0%.
  const onlyWhite = api.reportRecords([{ result: 'win', color: 'white' }, { result: 'win', color: 'unknown' }]);
  assert.equal(onlyWhite.byColor.white.percent, 100);
  assert.equal(onlyWhite.byColor.black.games, 0);
  assert.equal(onlyWhite.byColor.black.percent, null);
  const empty = api.reportRecords([]);
  assert.equal(empty.byColor.white.percent, null);
  assert.equal(empty.byColor.black.percent, null);
});

test('bySide splits the score by opponent rating and skips missing or equal ratings', () => {
  const rec = api.reportRecords([
    { result: 'win', rating: 1200, oppRating: 1400 },
    { result: 'loss', rating: 1200, oppRating: 1500 },
    { result: 'draw', rating: 1200, oppRating: 1100 },
    { result: 'win', rating: 1200, oppRating: 1000 },
    { result: 'win', rating: 1200, oppRating: 1200 },
    { result: 'win', rating: 1200 },
    { result: 'win', oppRating: 1500 },
    { result: 'loss', rating: 0, oppRating: 1500 }
  ]);
  assert.deepEqual(rec.bySide.stronger, { games: 2, wins: 1, draws: 0, losses: 1, score: 50 });
  assert.deepEqual(rec.bySide.weaker, { games: 2, wins: 1, draws: 1, losses: 0, score: 75 });
  const empty = api.reportRecords([{ result: 'win', rating: 1200, oppRating: 1200 }]);
  assert.equal(empty.bySide.stronger.games, 0);
  assert.equal(empty.bySide.stronger.score, null, 'no sample is null, never 0%');
  assert.equal(empty.bySide.weaker.score, null);
  assert.equal(api.statsJson([{ result: 'win', rating: 1200, oppRating: 1300, at: 1 }]).includes('bySide'), true);
});

test('the CSV copy adds time_class and stats JSON carries the two cards', () => {
  const csv = api.reportCsv([
    { result: 'win', at: 1, timeClass: 'rapid', peakCp: 200 },
    { result: 'loss', at: 2, timeClass: 'weird' }
  ]);
  const rows = csv.split('\r\n');
  const head = rows[0].split(',');
  assert.equal(head.at(-1), 'time_class');
  assert.equal(rows[1].split(',').at(-1), 'rapid');
  assert.equal(rows[2].split(',').at(-1), '', 'an invalid class exports an empty cell');
  const archive = [
    { result: 'win', opening: 'e4', timeClass: 'blitz', at: 1, myAcpl: 40, review: { accuracy: 88, errors: 0 } },
    { result: 'win', opening: 'e4', timeClass: 'rapid', at: 2, myAcpl: 70, review: { accuracy: 70, errors: 1 } }
  ];
  const parsed = JSON.parse(api.statsJson(archive));
  assert.equal(parsed.time_controls.games, 2);
  assert.equal(parsed.time_controls.best.key, 'blitz', 'an equal score keeps the fixed order');
  assert.equal(parsed.records.winStreak, 2);
  assert.equal(parsed.rows[0].time_class, 'blitz');
  assert.equal(parsed.rows[1].time_class, 'rapid');
});
