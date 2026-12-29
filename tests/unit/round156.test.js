// Round 156: accuracy by result compares wins, draws and losses, composure
// reads accuracy by rival strength with the same bands as the Rivals card,
// and move quality adds up the graded move bands of every review. The
// accuracy reads now share the same 0..100 bounds, so a junk percentage can
// never win a best mark or pull a mean.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragments } = require('./helpers');
const { bootSource } = require('./harness');
const { ALL_FRAGMENTS } = require('./fragments.js');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const KEY = 'chess-wraith-settings-v1:tester';

const report = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '55-pace.js', '60-analysis.js', '62-report.js'],
  '{ reportAccuracyByResult, reportComposure, reportMoveQuality, reportAccuracy, reportTimeControls, reportRecords, reportPeriod, QUALITY_BANDS }'
);

function boot(seed) {
  return bootSource(ALL_FRAGMENTS.map(read).join('\n'), seed ? { seed } : {});
}

const game = (at, result, over = {}) => ({
  result, color: 'white', opening: 'e4', at,
  myAcpl: 60, blunders: 1,
  review: { errors: 2, accuracy: 70 },
  ...over
});

test('reportAccuracyByResult averages wins, draws and losses and compares wins with losses', () => {
  const games = [
    game(1000, 'win', { review: { errors: 1, accuracy: 80 } }),
    game(2000, 'win', { review: { errors: 1, accuracy: 90 } }),
    game(3000, 'loss', { review: { errors: 2, accuracy: 70 } }),
    game(4000, 'loss', { review: { errors: 2, accuracy: 60 } }),
    game(5000, 'draw', { review: { errors: 0, accuracy: 85 } }),
    game(6000, 'win', { review: { errors: 1, accuracy: 120 } }),
    game(7000, 'win', { review: { errors: 1, accuracy: -5 } }),
    game(8000, 'win', { review: { errors: 1, accuracy: 'junk' } }),
    game(9000, 'win', { review: { errors: 1 } }),
    game(10000, 'win', { review: null })
  ];
  const out = report.reportAccuracyByResult(games);
  assert.equal(out.games, 5, 'only reviews with a real 0..100 accuracy are samples');
  assert.equal(out.mean, 77);
  assert.equal(out.win.games, 2);
  assert.equal(out.win.accuracy, 85);
  assert.equal(out.draw.games, 1);
  assert.equal(out.draw.accuracy, 85);
  assert.equal(out.loss.games, 2);
  assert.equal(out.loss.accuracy, 65);
  assert.equal(out.gap, 20);
  assert.deepEqual(out.best, { result: 'win', label: 'wins', games: 2, accuracy: 85 }, 'a tie goes to the band with more games');
  assert.equal(out.label, 'wins +20.0%');
  assert.equal(out.detail, 'Mean accuracy: 85% in wins (2 games), 85% in draws (1 game), 65% in losses (2 games). Accuracy in wins is 20 points higher than in losses.');

  const behind = report.reportAccuracyByResult([
    game(1000, 'win', { review: { accuracy: 60 } }),
    game(2000, 'loss', { review: { accuracy: 80 } })
  ]);
  assert.equal(behind.gap, -20);
  assert.equal(behind.label, 'wins -20.0%');
  assert.match(behind.detail, /Accuracy in wins is 20 points lower than in losses\.$/);

  const even = report.reportAccuracyByResult([
    game(1000, 'win', { review: { accuracy: 75 } }),
    game(2000, 'loss', { review: { accuracy: 75 } })
  ]);
  assert.equal(even.gap, 0);
  assert.equal(even.label, 'even');
  assert.match(even.detail, /Accuracy is the same in wins and losses\.$/);

  // Only one side of the gap: the card names the best band and asks for both.
  const winsOnly = report.reportAccuracyByResult([game(1000, 'win', { review: { accuracy: 80 } })]);
  assert.equal(winsOnly.gap, null);
  assert.equal(winsOnly.label, 'wins 80%');
  assert.equal(winsOnly.detail, 'Mean accuracy: 80% in wins (1 game), no draws, no losses. Play at least one win and one loss to compare them.');

  const zero = report.reportAccuracyByResult([game(1000, 'loss', { review: { accuracy: 0 } })]);
  assert.equal(zero.games, 1, 'zero accuracy is a real reading');
  assert.equal(zero.loss.accuracy, 0);
  assert.equal(zero.label, 'losses 0%');

  for (const empty of [
    report.reportAccuracyByResult([]),
    report.reportAccuracyByResult(null),
    report.reportAccuracyByResult([null, {}, { result: 'loss' }, { result: 'loss', review: { accuracy: 200 } }, { result: 'win', review: null }])
  ]) {
    assert.equal(empty.games, 0);
    assert.equal(empty.mean, null);
    assert.equal(empty.gap, null);
    assert.equal(empty.best, null);
    assert.equal(empty.label, 'no reviewed games');
    assert.equal(empty.detail, 'Finish a game with graded moves to compare accuracy in wins and losses.');
    for (const row of empty.rows) {
      assert.equal(row.games, 0);
      assert.equal(row.accuracy, null);
    }
  }
});

test('reportComposure reads accuracy by rival strength and compares stronger with the rest', () => {
  const games = [
    game(1000, 'win', { rating: 1500, oppRating: 1600, review: { errors: 1, accuracy: 60 } }),
    game(2000, 'loss', { rating: 1500, oppRating: 1700, review: { errors: 2, accuracy: 70 } }),
    game(3000, 'draw', { rating: 1500, oppRating: 1500, review: { errors: 0, accuracy: 80 } }),
    game(4000, 'win', { rating: 1500, oppRating: 1401, review: { errors: 1, accuracy: 90 } }),
    game(5000, 'loss', { rating: 1500, oppRating: 1599, review: { errors: 1, accuracy: 70 } }),
    game(6000, 'win', { rating: 1500, oppRating: 1400, review: { errors: 1, accuracy: 90 } }),
    game(7000, 'win', { rating: 1500, oppRating: 1200, review: { errors: 1, accuracy: 80 } }),
    game(8000, 'win', { review: { errors: 1, accuracy: 99 } }),
    game(9000, 'win', { rating: 1500, review: { errors: 1, accuracy: 99 } }),
    game(10000, 'win', { rating: 0, oppRating: 1600, review: { errors: 1, accuracy: 99 } }),
    game(11000, 'win', { rating: 1500, oppRating: 1700, review: { errors: 1, accuracy: 120 } }),
    game(12000, 'win', { rating: 1500, oppRating: 1700, review: { errors: 1, accuracy: 'junk' } }),
    game(13000, 'win', { rating: 1500, oppRating: 1700, review: null })
  ];
  const out = report.reportComposure(games);
  assert.equal(out.games, 7, 'a game needs both ratings and a real accuracy');
  assert.deepEqual(out.rows.map((row) => [row.key, row.games, row.accuracy]), [
    ['stronger', 2, 65],
    ['even', 3, 80],
    ['weaker', 2, 85]
  ]);
  assert.equal(out.restAccuracy, 82);
  assert.equal(out.gap, -17);
  assert.deepEqual(out.best, { key: 'weaker', label: 'weaker', games: 2, accuracy: 85 });
  assert.equal(out.label, '-17.0% vs stronger');
  assert.equal(out.detail, 'Mean accuracy: 65% vs stronger (2 games), 80% vs even (3 games), 85% vs weaker (2 games). Against the rest: 82%, so accuracy is 17 points lower against stronger rivals.');

  // A positive gap, an even gap and the band limits (+100 stronger, +99 even).
  const higher = report.reportComposure([
    game(1000, 'win', { rating: 1500, oppRating: 1600, review: { accuracy: 90 } }),
    game(2000, 'loss', { rating: 1500, oppRating: 1400, review: { accuracy: 70 } })
  ]);
  assert.equal(higher.gap, 20);
  assert.equal(higher.label, '+20.0% vs stronger');
  assert.match(higher.detail, /Against the rest: 70%, so accuracy is 20 points higher against stronger rivals\.$/);

  const evenGap = report.reportComposure([
    game(1000, 'win', { rating: 1500, oppRating: 1600, review: { accuracy: 80 } }),
    game(2000, 'loss', { rating: 1500, oppRating: 1500, review: { accuracy: 80 } })
  ]);
  assert.equal(evenGap.gap, 0);
  assert.equal(evenGap.label, '0.0% vs stronger');
  assert.match(evenGap.detail, /Accuracy is the same against stronger rivals as against the rest\.$/);

  const evenOnly = report.reportComposure([
    game(1000, 'win', { rating: 1500, oppRating: 1599, review: { accuracy: 80 } }),
    game(2000, 'loss', { rating: 1500, oppRating: 1401, review: { accuracy: 60 } })
  ]);
  assert.equal(evenOnly.gap, null);
  assert.equal(evenOnly.label, 'even 70%');
  assert.match(evenOnly.detail, /Play both a stronger rival and another rated rival to compare\.$/);

  const strongerOnly = report.reportComposure([
    game(1000, 'win', { rating: 1500, oppRating: 1600, review: { accuracy: 70 } })
  ]);
  assert.equal(strongerOnly.gap, null);
  assert.equal(strongerOnly.label, 'stronger 70%');
  assert.match(strongerOnly.detail, /Play both a stronger rival and another rated rival to compare\.$/);

  for (const empty of [
    report.reportComposure([]),
    report.reportComposure(null),
    report.reportComposure([null, {}, { result: 'loss' }, { result: 'loss', rating: 1500, review: { accuracy: 80 } }])
  ]) {
    assert.equal(empty.games, 0);
    assert.equal(empty.gap, null);
    assert.equal(empty.restAccuracy, null);
    assert.equal(empty.best, null);
    assert.equal(empty.label, 'no rated reviews');
    assert.equal(empty.detail, 'Finish a reviewed game with both ratings to see accuracy by rival strength.');
    for (const row of empty.rows) {
      assert.equal(row.games, 0);
      assert.equal(row.accuracy, null);
    }
  }
});

test('reportMoveQuality adds up the graded move bands and names the top error', () => {
  const games = [
    game(1000, 'win', { review: { clean: 10, good: 2, inaccuracy: 1, mistake: 1, blunder: 0 } }),
    game(2000, 'loss', { review: { clean: 20, good: 3, inaccuracy: 2, mistake: 1, blunder: 2 } }),
    game(3000, 'draw', { review: { clean: 5, good: 1, inaccuracy: 0, mistake: 0, blunder: 0 } }),
    game(4000, 'win', { review: { errors: 1, accuracy: 80 } }),
    game(5000, 'win', { review: { clean: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 } }),
    game(6000, 'win', { review: null }),
    game(7000, 'win', { review: { clean: 'junk', good: 2, inaccuracy: 1, mistake: 0, blunder: 0 } })
  ];
  const out = report.reportMoveQuality(games);
  assert.equal(out.games, 4, 'a review with no graded move is not a sample');
  assert.equal(out.moves, 51);
  assert.deepEqual(out.rows, [
    { key: 'clean', label: 'Clean', moves: 35, share: 69 },
    { key: 'good', label: 'Good', moves: 8, share: 16 },
    { key: 'inaccuracy', label: 'Inaccuracy', moves: 4, share: 8 },
    { key: 'mistake', label: 'Mistake', moves: 2, share: 4 },
    { key: 'blunder', label: 'Blunder', moves: 2, share: 4 }
  ]);
  assert.equal(out.errors, 8);
  assert.equal(out.errorShare, 16);
  assert.deepEqual(out.top, { key: 'inaccuracy', label: 'Inaccuracy', moves: 4, share: 8 });
  assert.equal(out.label, '69% clean');
  assert.equal(out.detail, '51 graded moves over 4 reviewed games: 69% clean, 16% errors (4 inaccuracies, 2 mistakes, 2 blunders).');

  // A tie for the top error keeps the fixed band order: mistake before blunder.
  const tied = report.reportMoveQuality([
    game(1000, 'win', { review: { clean: 1, good: 1, inaccuracy: 0, mistake: 2, blunder: 2 } })
  ]);
  assert.equal(tied.top.key, 'mistake');
  assert.equal(tied.label, '17% clean');
  assert.equal(tied.errorShare, 67);
  assert.equal(tied.detail, '6 graded moves over 1 reviewed game: 17% clean, 67% errors (0 inaccuracies, 2 mistakes, 2 blunders).');

  // A clean game names no top error.
  const clean = report.reportMoveQuality([
    game(1000, 'win', { review: { clean: 12, good: 3, inaccuracy: 0, mistake: 0, blunder: 0 } })
  ]);
  assert.equal(clean.top, null);
  assert.equal(clean.label, '80% clean');
  assert.equal(clean.errorShare, 0);

  // One game with one of each error keeps every count singular.
  const one = report.reportMoveQuality([
    game(1000, 'win', { review: { clean: 0, good: 0, inaccuracy: 1, mistake: 1, blunder: 1 } })
  ]);
  assert.equal(one.games, 1);
  assert.equal(one.moves, 3);
  assert.equal(one.top.key, 'inaccuracy');
  assert.equal(one.detail, '3 graded moves over 1 reviewed game: 0% clean, 100% errors (1 inaccuracy, 1 mistake, 1 blunder).');

  for (const empty of [
    report.reportMoveQuality([]),
    report.reportMoveQuality(null),
    report.reportMoveQuality([null, {}, { result: 'loss' }, { result: 'loss', review: {} }, { result: 'loss', review: { clean: 0 } }])
  ]) {
    assert.equal(empty.games, 0);
    assert.equal(empty.moves, 0);
    assert.equal(empty.errors, 0);
    assert.equal(empty.errorShare, 0);
    assert.equal(empty.top, null);
    assert.equal(empty.label, 'no graded moves');
    assert.equal(empty.detail, 'Finish a reviewed game with graded moves to see your move quality.');
    for (const row of empty.rows) {
      assert.equal(row.moves, 0);
      assert.equal(row.share, 0);
    }
  }
  assert.equal(report.QUALITY_BANDS.length, 5);
});

test('every accuracy read drops a stored value outside 0..100', () => {
  const accuracy = report.reportAccuracy([
    { result: 'win', at: 1, review: { accuracy: 80 } },
    { result: 'loss', at: 2, review: { accuracy: 60 } },
    { result: 'win', at: 3, review: { accuracy: 120 } },
    { result: 'loss', at: 4, review: { accuracy: -5 } },
    { result: 'draw', at: 5, review: { accuracy: 'junk' } }
  ]);
  assert.equal(accuracy.games, 2);
  assert.equal(accuracy.mean, 70);
  assert.deepEqual(accuracy.best, { accuracy: 80, result: 'win' });
  assert.deepEqual(accuracy.worst, { accuracy: 60, result: 'loss' });

  const controls = report.reportTimeControls([
    { result: 'win', timeClass: 'blitz', review: { accuracy: 80 } },
    { result: 'loss', timeClass: 'blitz', review: { accuracy: 120 } },
    { result: 'draw', timeClass: 'blitz', review: { accuracy: -5 } }
  ]);
  assert.equal(controls.rows[1].games, 3);
  assert.equal(controls.rows[1].accuracy, 80);

  const records = report.reportRecords([
    { result: 'win', opening: 'e4', review: { accuracy: 80 } },
    { result: 'win', opening: 'd4', review: { accuracy: 120 } }
  ]);
  assert.deepEqual(records.bestAccuracy, { accuracy: 80, opening: 'e4', result: 'win' });

  const period = report.reportPeriod([
    { result: 'win', myAcpl: 50, review: { accuracy: 80 } },
    { result: 'loss', myAcpl: 60, review: { accuracy: 70 } },
    { result: 'win', myAcpl: 40, review: { accuracy: 120 } },
    { result: 'loss', myAcpl: 70, review: { accuracy: -5 } }
  ]);
  assert.equal(period.previous.accuracy, 75);
  assert.equal(period.current.accuracy, null, 'a junk reading is not a sample in the current period');
  assert.equal(period.deltas.accuracy, null);
});

test('the panel boots with the accuracy by result, composure and move quality cards', () => {
  const { api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    api.state.autoPlay = false;
    api.state.thinking = true;
    api.panel.setTab('stats', false);
    const el = api.panel.el;

    // No games: honest empty states on all three cards.
    api.refreshPanel();
    assert.equal(el.resultSamples.textContent, 'reviewed games');
    assert.equal(el.resultSummary.textContent, '–');
    assert.equal(el.resultWins.textContent, '–');
    assert.equal(el.resultDraws.textContent, '–');
    assert.equal(el.resultLosses.textContent, '–');
    assert.equal(el.resultGap.textContent, '–');
    assert.equal(el.resultBest.textContent, '–');
    assert.equal(el.resultSummary.title, 'Finish a game with graded moves to compare accuracy in wins and losses.');
    assert.equal(el.compSamples.textContent, 'rated reviews');
    assert.equal(el.compSummary.textContent, '–');
    assert.equal(el.compStronger.textContent, '–');
    assert.equal(el.compEven.textContent, '–');
    assert.equal(el.compWeaker.textContent, '–');
    assert.equal(el.compGap.textContent, '–');
    assert.equal(el.compBest.textContent, '–');
    assert.equal(el.compSummary.title, 'Finish a reviewed game with both ratings to see accuracy by rival strength.');
    assert.equal(el.qualitySamples.textContent, 'graded moves');
    assert.equal(el.qualitySummary.textContent, '–');
    assert.equal(el.qualityClean.textContent, '–');
    assert.equal(el.qualityGood.textContent, '–');
    assert.equal(el.qualityInaccuracy.textContent, '–');
    assert.equal(el.qualityMistake.textContent, '–');
    assert.equal(el.qualityBlunder.textContent, '–');
    assert.equal(el.qualityTop.textContent, '–');
    assert.equal(el.qualitySummary.title, 'Finish a reviewed game with graded moves to see your move quality.');

    const games = [
      game(1000, 'win', { opening: 'e4', rating: 1500, oppRating: 1600, review: { errors: 1, accuracy: 60, clean: 10, good: 2, inaccuracy: 1, mistake: 1, blunder: 0 } }),
      game(2000, 'loss', { opening: 'e4', rating: 1500, oppRating: 1400, review: { errors: 2, accuracy: 60, clean: 20, good: 3, inaccuracy: 2, mistake: 1, blunder: 2 } }),
      game(3000, 'draw', { opening: 'd4', rating: 1500, oppRating: 1500, review: { errors: 0, accuracy: 90, clean: 5, good: 1, inaccuracy: 0, mistake: 0, blunder: 0 } }),
      game(4000, 'win', { opening: 'd4', rating: 1500, oppRating: 1700, review: { errors: 1, accuracy: 70, clean: 7, good: 1, inaccuracy: 1, mistake: 0, blunder: 0 } })
    ];
    api.state.reportHistory = games;
    api.refreshPanel();

    assert.equal(el.resultSamples.textContent, '4 reviewed');
    assert.equal(el.resultSummary.textContent, 'wins +5.0%');
    assert.equal(el.resultSummary.className, '');
    assert.equal(el.resultSummary.title, 'Mean accuracy: 65% in wins (2 games), 90% in draws (1 game), 60% in losses (1 game). Accuracy in wins is 5 points higher than in losses.');
    assert.equal(el.resultWins.textContent, '65% · 2 games');
    assert.equal(el.resultWins.title, 'Mean accuracy in wins: 65% over 2 games.');
    assert.equal(el.resultDraws.textContent, '90% · 1 game');
    assert.equal(el.resultLosses.textContent, '60% · 1 game');
    assert.equal(el.resultGap.textContent, '+5.0%');
    assert.equal(el.resultGap.className, 'good');
    assert.equal(el.resultGap.title, 'Accuracy in wins is 5 points higher than in losses.');
    assert.equal(el.resultBest.textContent, 'draws · 90%');
    assert.equal(el.resultBest.title, 'Most accurate result: draws at 90% over 1 game.');

    assert.equal(el.compSamples.textContent, '4 rated');
    assert.equal(el.compSummary.textContent, '-10.0% vs stronger');
    assert.equal(el.compSummary.className, 'bad');
    assert.equal(el.compSummary.title, 'Mean accuracy: 65% vs stronger (2 games), 90% vs even (1 game), 60% vs weaker (1 game). Against the rest: 75%, so accuracy is 10 points lower against stronger rivals.');
    assert.equal(el.compStronger.textContent, '65% · 2 games');
    assert.equal(el.compStronger.title, 'Stronger rivals (100 or more above your rating): 65% mean accuracy over 2 games.');
    assert.equal(el.compEven.textContent, '90% · 1 game');
    assert.equal(el.compEven.title, 'Even rivals (within 99 points of your rating): 90% mean accuracy over 1 game.');
    assert.equal(el.compWeaker.textContent, '60% · 1 game');
    assert.equal(el.compWeaker.title, 'Weaker rivals (100 or more below your rating): 60% mean accuracy over 1 game.');
    assert.equal(el.compGap.textContent, '-10.0%');
    assert.equal(el.compGap.className, 'bad');
    assert.equal(el.compGap.title, 'Accuracy against stronger rivals is 10 points lower than against the rest.');
    assert.equal(el.compBest.textContent, 'even · 90%');
    assert.equal(el.compBest.title, 'Best band: even rivals at 90% over 1 game.');

    assert.equal(el.qualitySamples.textContent, '57 moves');
    assert.equal(el.qualitySummary.textContent, '74% clean');
    assert.equal(el.qualitySummary.title, '57 graded moves over 4 reviewed games: 74% clean, 14% errors (4 inaccuracies, 2 mistakes, 2 blunders).');
    assert.equal(el.qualityClean.textContent, '42 · 74%');
    assert.equal(el.qualityClean.title, 'Clean: 42 of 57 graded moves (74%).');
    assert.equal(el.qualityGood.textContent, '7 · 12%');
    assert.equal(el.qualityInaccuracy.textContent, '4 · 7%');
    assert.equal(el.qualityMistake.textContent, '2 · 4%');
    assert.equal(el.qualityBlunder.textContent, '2 · 4%');
    assert.equal(el.qualityTop.textContent, 'inaccuracy · 4');
    assert.equal(el.qualityTop.title, 'Most common error: 4 inaccuracies (7% of graded moves).');

    // A losing accuracy edge and a negative win gap turn red; an even one stays quiet.
    api.state.reportHistory = [
      game(1000, 'win', { rating: 1500, oppRating: 1400, review: { accuracy: 60, clean: 1, good: 1, inaccuracy: 0, mistake: 0, blunder: 0 } }),
      game(2000, 'loss', { rating: 1500, oppRating: 1600, review: { accuracy: 80, clean: 2, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 } })
    ];
    api.refreshPanel();
    assert.equal(el.resultSummary.textContent, 'wins -20.0%');
    assert.equal(el.resultSummary.className, 'bad');
    assert.equal(el.resultGap.className, 'bad');
    assert.equal(el.compSummary.textContent, '+20.0% vs stronger');
    assert.equal(el.compSummary.className, '');
    assert.equal(el.compGap.className, 'good');
    assert.equal(el.qualitySummary.textContent, '75% clean');
    assert.equal(el.qualityTop.textContent, '–');

    api.state.reportHistory = [
      game(1000, 'win', { review: { accuracy: 70, clean: 0, good: 0, inaccuracy: 1, mistake: 0, blunder: 0 } })
    ];
    api.refreshPanel();
    assert.equal(el.qualityTop.textContent, 'inaccuracy · 1');
    assert.equal(el.qualityTop.title, 'Most common error: 1 inaccuracy (100% of graded moves).');
    assert.equal(el.resultSummary.textContent, 'wins 70%');
    assert.equal(el.compSummary.textContent, '–');

    api.state.reportHistory = [
      game(1000, 'win', { rating: 1500, oppRating: 1600, review: { accuracy: 80, clean: 1, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 } }),
      game(2000, 'loss', { rating: 1500, oppRating: 1500, review: { accuracy: 80, clean: 1, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 } })
    ];
    api.refreshPanel();
    assert.equal(el.resultSummary.textContent, 'even');
    assert.equal(el.resultSummary.className, 'even');
    assert.equal(el.resultGap.className, 'even');
    assert.equal(el.resultGap.title, 'Accuracy is the same in wins and losses.');
    assert.equal(el.compGap.title, 'Accuracy is the same against stronger rivals as against the rest.');
    assert.equal(el.compGap.className, 'even');
    api.state.reportHistory = games;
    api.refreshPanel();

    // A side filter with no games clears all three cards.
    el.statsColor.value = 'black';
    api.refreshPanel();
    assert.equal(el.resultSamples.textContent, 'reviewed games');
    assert.equal(el.resultSummary.textContent, '–');
    assert.equal(el.resultSummary.className, '');
    assert.equal(el.resultWins.textContent, '–');
    assert.equal(el.resultBest.textContent, '–');
    assert.equal(el.compSamples.textContent, 'rated reviews');
    assert.equal(el.compSummary.textContent, '–');
    assert.equal(el.compGap.textContent, '–');
    assert.equal(el.compBest.textContent, '–');
    assert.equal(el.qualitySamples.textContent, 'graded moves');
    assert.equal(el.qualitySummary.textContent, '–');
    assert.equal(el.qualityClean.textContent, '–');
    assert.equal(el.qualityTop.textContent, '–');
    el.statsColor.value = 'all';
    api.refreshPanel();
    assert.equal(el.resultSummary.textContent, 'wins +5.0%');
    assert.equal(el.compSummary.textContent, '-10.0% vs stronger');
    assert.equal(el.qualitySummary.textContent, '74% clean');
  } finally {
    stop();
  }
});

test('the source, bundle and markup carry the round 156 pieces', () => {
  const bundle = fs.readFileSync(path.join(ROOT, 'chess-wraith.user.js'), 'utf8');
  const markup = read('81-panel-html.js');
  const panel = read('82-panel.js');
  const reportSrc = read('62-report.js');
  for (const piece of [
    'data-el="resultSamples"', 'data-el="resultSummary"', 'data-el="resultWins"', 'data-el="resultDraws"',
    'data-el="resultLosses"', 'data-el="resultGap"', 'data-el="resultBest"', 'Accuracy by result',
    'data-el="compSamples"', 'data-el="compSummary"', 'data-el="compStronger"', 'data-el="compEven"',
    'data-el="compWeaker"', 'data-el="compGap"', 'data-el="compBest"', 'Composure',
    'data-el="qualitySamples"', 'data-el="qualitySummary"', 'data-el="qualityClean"', 'data-el="qualityGood"',
    'data-el="qualityInaccuracy"', 'data-el="qualityMistake"', 'data-el="qualityBlunder"', 'data-el="qualityTop"',
    'Move quality'
  ]) {
    assert.ok(markup.includes(piece), `markup missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of [
    'function accuracyValue(', 'function reportAccuracyByResult(', 'function reportComposure(',
    'function reportMoveQuality(', 'QUALITY_BANDS'
  ]) {
    assert.ok(reportSrc.includes(piece), `report missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of [
    'paintAccuracyByResult(data)', 'paintComposure(data)', 'paintMoveQuality(data)',
    'reportAccuracyByResult(filtered)', 'reportComposure(filtered)', 'reportMoveQuality(filtered)',
    "read('accuracyByResult'", "read('composure'", "read('moveQuality'"
  ]) {
    assert.ok(panel.includes(piece), `panel missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
});
