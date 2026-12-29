// Round 155: the accuracy edge card compares your accuracy with the rival's
// accuracy in the same reviewed game, and the first mistake card reads when
// the first flagged error of each game lands. Older reviews without the paired
// accuracy or the flagged list stay out.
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
  '{ reportAccuracyEdge, reportFirstMistake, FIRST_MISTAKE_EARLY_MOVE }'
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

test('reportAccuracyEdge compares your accuracy with the rival accuracy', () => {
  const games = [
    game(1000, 'win', { opening: 'e4', review: { errors: 1, accuracy: 80, accuracyOpp: 70 } }),
    game(2000, 'loss', { opening: 'd4', review: { errors: 2, accuracy: 60, accuracyOpp: 75 } }),
    game(3000, 'draw', { opening: 'c4', review: { errors: 0, accuracy: 90, accuracyOpp: 90 } }),
    game(4000, 'win', { opening: 'e4', review: { errors: 1, accuracy: 70 } }),
    game(5000, 'win', { opening: 'e4', review: { errors: 1, accuracy: 'junk', accuracyOpp: 80 } }),
    game(6000, 'win', { opening: 'e4', review: { errors: 1, accuracy: 120, accuracyOpp: 80 } }),
    game(7000, 'win', { opening: 'e4', review: { errors: 1, accuracy: 80, accuracyOpp: -5 } }),
    game(8000, 'win', { opening: 'e4', review: null })
  ];
  const out = report.reportAccuracyEdge(games);
  assert.equal(out.games, 3, 'only reviews with both accuracies are samples');
  assert.equal(out.outplayed, 1);
  assert.equal(out.behind, 1);
  assert.equal(out.tied, 1);
  assert.equal(out.meanMine, 76.7);
  assert.equal(out.meanRival, 78.3);
  assert.equal(out.edge, -1.7);
  assert.deepEqual(out.best, { gap: 10, mine: 80, rival: 70, result: 'win', opening: 'e4' });
  assert.deepEqual(out.worst, { gap: -15, mine: 60, rival: 75, result: 'loss', opening: 'd4' });
  assert.equal(out.label, '-1.7% behind');
  assert.equal(out.detail, 'Your accuracy beat the rival in 1 of 3 reviewed games. Mean 76.7% vs 78.3%, edge -1.7%.');

  // A tie in edge goes to the newer game, for both the best and the worst.
  const tied = report.reportAccuracyEdge([
    game(1000, 'win', { review: { errors: 1, accuracy: 85, accuracyOpp: 75 } }),
    game(2000, 'loss', { review: { errors: 1, accuracy: 70, accuracyOpp: 60 } }),
    game(3000, 'draw', { review: { errors: 1, accuracy: 80, accuracyOpp: 80 } })
  ]);
  assert.equal(tied.best.gap, 10);
  assert.equal(tied.best.result, 'loss', 'the newer game names the tied best edge');
  assert.equal(tied.worst.gap, 0);
  assert.equal(tied.worst.result, 'draw');

  const plus = report.reportAccuracyEdge([game(1000, 'win', { review: { errors: 1, accuracy: 90, accuracyOpp: 80 } })]);
  assert.equal(plus.edge, 10);
  assert.equal(plus.label, '+10.0% edge');
  assert.equal(plus.detail, 'Your accuracy beat the rival in 1 of 1 reviewed game. Mean 90% vs 80%, edge +10.0%.');

  const even = report.reportAccuracyEdge([game(1000, 'draw', { review: { errors: 1, accuracy: 80, accuracyOpp: 80 } })]);
  assert.equal(even.edge, 0);
  assert.equal(even.label, 'even');

  for (const empty of [report.reportAccuracyEdge([]), report.reportAccuracyEdge(null), report.reportAccuracyEdge([null, {}, { result: 'loss' }])]) {
    assert.equal(empty.games, 0);
    assert.equal(empty.outplayed, 0);
    assert.equal(empty.behind, 0);
    assert.equal(empty.tied, 0);
    assert.equal(empty.meanMine, null);
    assert.equal(empty.meanRival, null);
    assert.equal(empty.edge, null);
    assert.equal(empty.best, null);
    assert.equal(empty.worst, null);
    assert.equal(empty.label, 'no paired reviews');
    assert.equal(empty.detail, 'Finish a reviewed game with both accuracies to compare you with the rival.');
  }
});

test('reportFirstMistake reads when the first error and first blunder land', () => {
  const games = [
    game(1000, 'win', { opening: 'e4', review: { errors: 1, flagged: [{ ply: 7, san: 'Qh5', label: 'blunder', loss: 180 }] } }),
    game(2000, 'loss', { opening: 'd4', review: { errors: 2, flagged: [{ ply: 21, san: 'Nf3', label: 'mistake', loss: 80 }, { ply: 5, san: 'e4', label: 'inaccuracy', loss: 30 }] } }),
    game(3000, 'draw', { opening: 'c4', review: { errors: 1, flagged: [{ ply: 25, san: 'Bb5', label: 'mistake', loss: 60 }] } }),
    game(4000, 'win', { opening: 'e4', review: { errors: 0, flagged: [] } }),
    game(5000, 'win', { opening: 'e4', review: { errors: 1 } }),
    game(6000, 'win', { opening: 'e4', review: { errors: 1, flagged: [{ san: 'e4', label: 'blunder', loss: 200 }, null] } }),
    game(7000, 'win', { opening: 'e4', review: null })
  ];
  const out = report.reportFirstMistake(games);
  assert.equal(out.games, 3, 'only reviews with a flagged move that has a ply are samples');
  assert.equal(out.avgMove, 6.7);
  assert.equal(out.blunderGames, 1);
  assert.equal(out.avgBlunder, 4);
  assert.deepEqual(out.early, { games: 2, wins: 1, draws: 0, losses: 1, score: 50 });
  assert.deepEqual(out.late, { games: 1, wins: 0, draws: 1, losses: 0, score: 50 });
  assert.deepEqual(out.latest, {
    move: 13, ply: 25, san: 'Bb5', label: 'mistake', loss: 60, result: 'draw', opening: 'c4'
  });
  assert.equal(out.label, '3 games · avg move 6.7');
  assert.equal(out.detail, 'First error lands on move 6.7 on average over 3 reviewed games. Early (move 10 or sooner): 2 games (50% score). Late: 1 game (50% score). First blunder: avg move 4 over 1 game.');

  // Two first errors on the same move: the newer game is the latest one.
  const tied = report.reportFirstMistake([
    game(1000, 'win', { review: { errors: 1, flagged: [{ ply: 25, san: 'Bb5', label: 'mistake', loss: 60 }] } }),
    game(2000, 'loss', { review: { errors: 1, flagged: [{ ply: 26, san: 'Nf6', label: 'blunder', loss: 150 }] } })
  ]);
  assert.equal(tied.avgMove, 13);
  assert.equal(tied.latest.move, 13);
  assert.equal(tied.latest.san, 'Nf6', 'the newer game names the tied latest first error');
  assert.equal(tied.latest.result, 'loss');
  assert.equal(tied.avgBlunder, 13);

  const one = report.reportFirstMistake([
    game(1000, 'win', { review: { errors: 1, flagged: [{ ply: 3, san: 'Nf3', label: 'inaccuracy', loss: 30 }] } })
  ]);
  assert.equal(one.label, '1 game · avg move 2');
  assert.equal(one.detail, 'First error lands on move 2 on average over 1 reviewed game. Early (move 10 or sooner): 1 game (100% score). Late: 0 games (0% score). No blunder yet.');

  // A row with no label is an error, and the earlier of two blunders is the first.
  const unlabeled = report.reportFirstMistake([
    game(1000, 'win', { review: { errors: 1, flagged: [{ ply: 9, san: 'Nf3', loss: 40 }] } })
  ]);
  assert.equal(unlabeled.latest.label, 'error');
  const twoBlunders = report.reportFirstMistake([
    game(1000, 'loss', { review: { errors: 2, flagged: [{ ply: 11, san: 'Qh5', label: 'blunder', loss: 200 }, { ply: 5, san: 'Nf3', label: 'blunder', loss: 150 }] } })
  ]);
  assert.equal(twoBlunders.avgBlunder, 3, 'the earlier blunder is the first blunder');

  for (const empty of [report.reportFirstMistake([]), report.reportFirstMistake(null), report.reportFirstMistake([null, {}, { result: 'loss' }])]) {
    assert.equal(empty.games, 0);
    assert.equal(empty.avgMove, null);
    assert.equal(empty.blunderGames, 0);
    assert.equal(empty.avgBlunder, null);
    assert.equal(empty.latest, null);
    assert.deepEqual(empty.early, { games: 0, wins: 0, draws: 0, losses: 0, score: 0 });
    assert.deepEqual(empty.late, { games: 0, wins: 0, draws: 0, losses: 0, score: 0 });
    assert.equal(empty.label, 'from your reviews');
    assert.equal(empty.detail, 'Finish a reviewed game with a flagged move to see when the first mistake lands.');
  }
  assert.equal(report.FIRST_MISTAKE_EARLY_MOVE, 10);
});

test('the panel boots with the accuracy edge and first mistake cards', () => {
  const { api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    api.state.autoPlay = false;
    api.state.thinking = true;
    api.panel.setTab('stats', false);
    const el = api.panel.el;

    // No games: honest empty states on both cards.
    api.refreshPanel();
    assert.equal(el.edgeSamples.textContent, 'reviewed games');
    assert.equal(el.edgeSummary.textContent, '–');
    assert.equal(el.edgeMine.textContent, '–');
    assert.equal(el.edgeRival.textContent, '–');
    assert.equal(el.edgeWon.textContent, '–');
    assert.equal(el.edgeBest.textContent, '–');
    assert.equal(el.edgeWorst.textContent, '–');
    assert.equal(el.edgeSummary.title, 'Finish a reviewed game with both accuracies to compare you with the rival.');
    assert.equal(el.firstSamples.textContent, 'from your reviews');
    assert.equal(el.firstSummary.textContent, '–');
    assert.equal(el.firstAvg.textContent, '–');
    assert.equal(el.firstBlunder.textContent, '–');
    assert.equal(el.firstEarly.textContent, '–');
    assert.equal(el.firstLate.textContent, '–');
    assert.equal(el.firstLatest.textContent, '–');
    assert.equal(el.firstSummary.title, 'Finish a reviewed game with a flagged move to see when the first mistake lands.');

    const games = [
      game(1000, 'win', { opening: 'e4', review: { errors: 1, accuracy: 80, accuracyOpp: 70, flagged: [{ ply: 7, san: 'Qh5', label: 'blunder', loss: 180 }] } }),
      game(2000, 'loss', { opening: 'd4', review: { errors: 2, accuracy: 60, accuracyOpp: 75, flagged: [{ ply: 5, san: 'e4', label: 'inaccuracy', loss: 30 }, { ply: 21, san: 'Nf3', label: 'mistake', loss: 80 }] } }),
      game(3000, 'draw', { opening: 'c4', review: { errors: 1, accuracy: 90, accuracyOpp: 90, flagged: [{ ply: 25, san: 'Bb5', label: 'mistake', loss: 60 }] } })
    ];
    api.state.reportHistory = games;
    api.refreshPanel();

    assert.equal(el.edgeSamples.textContent, '3 reviewed');
    assert.equal(el.edgeSummary.textContent, '-1.7% behind');
    assert.equal(el.edgeSummary.className, 'bad');
    assert.equal(el.edgeSummary.title, 'Your accuracy beat the rival in 1 of 3 reviewed games. Mean 76.7% vs 78.3%, edge -1.7%.');
    assert.equal(el.edgeMine.textContent, '76.7%');
    assert.equal(el.edgeRival.textContent, '78.3%');
    assert.equal(el.edgeWon.textContent, '1 of 3');
    assert.equal(el.edgeWon.title, 'Your accuracy beat the rival in 1 of 3 reviewed games; the rival beat you in 1 and 1 were even.');
    assert.equal(el.edgeBest.textContent, '+10.0% · win');
    assert.equal(el.edgeBest.title, 'Best accuracy edge: +10.0% (80% vs 70%) in e4, win.');
    assert.equal(el.edgeWorst.textContent, '-15.0% · loss');
    assert.equal(el.edgeWorst.title, 'Worst accuracy edge: -15.0% (60% vs 75%) in d4, loss.');

    assert.equal(el.firstSamples.textContent, '3 reviewed');
    assert.equal(el.firstSummary.textContent, '3 games · avg move 6.7');
    assert.equal(el.firstSummary.title, 'First error lands on move 6.7 on average over 3 reviewed games. Early (move 10 or sooner): 2 games (50% score). Late: 1 game (50% score). First blunder: avg move 4 over 1 game.');
    assert.equal(el.firstAvg.textContent, 'move 6.7');
    assert.equal(el.firstBlunder.textContent, 'move 4');
    assert.equal(el.firstEarly.textContent, '2 games · 50%');
    assert.equal(el.firstLate.textContent, '1 game · 50%');
    assert.equal(el.firstLatest.textContent, 'move 13 · Bb5');
    assert.equal(el.firstLatest.title, 'Latest first error: move 13 (Bb5, mistake, -60 cp) in c4, draw.');

    // A positive edge and an even edge keep the right word and color.
    api.state.reportHistory = [
      game(1000, 'win', { review: { errors: 1, accuracy: 90, accuracyOpp: 80, flagged: [{ ply: 3, san: 'e4', loss: 30 }] } })
    ];
    api.refreshPanel();
    assert.equal(el.edgeSummary.textContent, '+10.0% edge');
    assert.equal(el.edgeSummary.className, '');
    api.state.reportHistory = [
      game(1000, 'draw', { review: { errors: 1, accuracy: 80, accuracyOpp: 80, flagged: [{ ply: 3, san: 'e4', loss: 30 }] } })
    ];
    api.refreshPanel();
    assert.equal(el.edgeSummary.textContent, 'even');
    assert.equal(el.edgeSummary.className, 'even');
    api.state.reportHistory = games;
    api.refreshPanel();

    // A side filter with no games clears both cards.
    el.statsColor.value = 'black';
    api.refreshPanel();
    assert.equal(el.edgeSamples.textContent, 'reviewed games');
    assert.equal(el.edgeSummary.textContent, '–');
    assert.equal(el.edgeSummary.className, '');
    assert.equal(el.edgeMine.textContent, '–');
    assert.equal(el.edgeBest.textContent, '–');
    assert.equal(el.firstSamples.textContent, 'from your reviews');
    assert.equal(el.firstSummary.textContent, '–');
    assert.equal(el.firstAvg.textContent, '–');
    assert.equal(el.firstLatest.textContent, '–');
    el.statsColor.value = 'all';
    api.refreshPanel();
    assert.equal(el.edgeSummary.textContent, '-1.7% behind');
    assert.equal(el.firstSummary.textContent, '3 games · avg move 6.7');
  } finally {
    stop();
  }
});

test('the source, bundle and markup carry the round 155 pieces', () => {
  const bundle = fs.readFileSync(path.join(ROOT, 'chess-wraith.user.js'), 'utf8');
  const markup = read('81-panel-html.js');
  const panel = read('82-panel.js');
  const reportSrc = read('62-report.js');
  for (const piece of [
    'data-el="edgeSamples"', 'data-el="edgeSummary"', 'data-el="edgeMine"', 'data-el="edgeRival"',
    'data-el="edgeWon"', 'data-el="edgeBest"', 'data-el="edgeWorst"', 'Accuracy edge',
    'data-el="firstSamples"', 'data-el="firstSummary"', 'data-el="firstAvg"', 'data-el="firstBlunder"',
    'data-el="firstEarly"', 'data-el="firstLate"', 'data-el="firstLatest"', 'First mistake'
  ]) {
    assert.ok(markup.includes(piece), `markup missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['function accuracyValue(', 'function reportAccuracyEdge(', 'function reportFirstMistake(', 'FIRST_MISTAKE_EARLY_MOVE']) {
    assert.ok(reportSrc.includes(piece), `report missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['paintAccuracyEdge(data)', 'paintFirstMistake(data)', 'reportAccuracyEdge(filtered)', 'reportFirstMistake(filtered)', "read('accuracyEdge'", "read('firstMistake'"]) {
    assert.ok(panel.includes(piece), `panel missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
});
