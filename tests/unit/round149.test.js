// Round 149: the period report card compares the last games with the period
// before them, and the castling card reads how often you castle and how your
// games go when you do. The castling read is stored on the review from the
// move log, so an older review stays out instead of reading as "did not castle".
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
  '{ reportPeriod, reportCastling, gameReport, readReview, castleFromLog, gameReview }'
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

test('reportPeriod compares the last games with the period before them', () => {
  const older = [
    game(1000, 'loss', { myAcpl: 90, blunders: 2, review: { errors: 3, accuracy: 60 } }),
    game(2000, 'loss', { myAcpl: 90, blunders: 2, review: { errors: 3, accuracy: 60 } })
  ];
  const newer = [
    game(3000, 'win', { myAcpl: 50, blunders: 0, review: { errors: 1, accuracy: 80 } }),
    game(4000, 'draw', { myAcpl: 50, blunders: 0, review: { errors: 1, accuracy: 80 } })
  ];
  const better = report.reportPeriod([...older, ...newer]);
  assert.equal(better.games, 4);
  assert.equal(better.size, 2);
  assert.equal(better.label, 'last 2 vs 2 before');
  assert.deepEqual(better.current, { games: 2, wins: 1, draws: 1, losses: 0, score: 75, accuracy: 80, acpl: 50, blunders: 0, errors: 1 });
  assert.deepEqual(better.previous, { games: 2, wins: 0, draws: 0, losses: 2, score: 0, accuracy: 60, acpl: 90, blunders: 2, errors: 3 });
  assert.deepEqual(better.deltas, { score: 75, accuracy: 20, acpl: -40, blunders: -2, errors: -2 });
  assert.equal(better.verdict, 'better');
  assert.equal(better.detail, 'Last 2 games against the 2 before. Score 75% vs 0%, accuracy 80% vs 60%, loss per move 50 vs 90 cp, blunders per game 0 vs 2, errors per game 1 vs 3.');

  const worse = report.reportPeriod([...newer, ...older]);
  assert.equal(worse.verdict, 'worse');
  assert.equal(worse.deltas.score, -75);
  assert.equal(worse.deltas.acpl, 40);
  assert.equal(worse.deltas.blunders, 2);

  // One metric up and one down is even, not a verdict.
  const even = report.reportPeriod([
    game(1000, 'loss', { myAcpl: 60, blunders: 1, review: { errors: 2, accuracy: 80 } }),
    game(2000, 'loss', { myAcpl: 60, blunders: 1, review: { errors: 2, accuracy: 80 } }),
    game(3000, 'win', { myAcpl: 60, blunders: 1, review: { errors: 2, accuracy: 70 } }),
    game(4000, 'loss', { myAcpl: 60, blunders: 1, review: { errors: 2, accuracy: 70 } })
  ]);
  assert.equal(even.verdict, 'even');
  assert.equal(even.deltas.score, 50);
  assert.equal(even.deltas.accuracy, -10);

  // No change at all: no verdict word.
  const flat = report.reportPeriod([
    game(1000, 'win'), game(2000, 'win'), game(3000, 'win'), game(4000, 'win')
  ]);
  assert.equal(flat.verdict, '');
  assert.deepEqual(flat.deltas, { score: 0, accuracy: 0, acpl: 0, blunders: 0, errors: 0 });

  // Two games compare one against one; missing reviews leave the other rows out.
  const one = report.reportPeriod([
    { result: 'loss', at: 1000 },
    { result: 'win', at: 2000 }
  ]);
  assert.equal(one.size, 1);
  assert.equal(one.label, 'last 1 vs 1 before');
  assert.equal(one.detail, 'Last game against the one before. Score 100% vs 0%.');
  assert.deepEqual(one.deltas, { score: 100, accuracy: null, acpl: null, blunders: null, errors: null });
  assert.equal(one.verdict, 'better');

  // A reviewed game with no loss number keeps the accuracy row and drops acpl.
  const partial = report.reportPeriod([
    game(1000, 'loss', { myAcpl: null, blunders: null }),
    game(2000, 'win', { myAcpl: null, blunders: null })
  ]);
  assert.equal(partial.detail, 'Last game against the one before. Score 100% vs 0%, accuracy 70% vs 70%, errors per game 2 vs 2.');
  assert.equal(partial.deltas.acpl, null);
  assert.equal(partial.deltas.blunders, null);

  // Fewer than two games: an honest empty state, no invented period.
  for (const empty of [report.reportPeriod([]), report.reportPeriod(null), report.reportPeriod([game(1000, 'win')])]) {
    assert.equal(empty.size, 0);
    assert.equal(empty.current, null);
    assert.equal(empty.previous, null);
    assert.equal(empty.deltas, null);
    assert.equal(empty.verdict, '');
    assert.equal(empty.label, 'no period yet');
    assert.equal(empty.detail, 'Play two games to compare a period with the one before.');
  }
  assert.equal(report.reportPeriod([game(1000, 'win')]).games, 1);
  assert.equal(report.reportPeriod([null, {}, { result: 'x' }]).games, 0);

  // Twenty games split ten against ten; a smaller size wins; junk size falls back.
  const twenty = Array.from({ length: 20 }, (_, i) => game(1000 + i, i < 10 ? 'loss' : 'win', { myAcpl: i < 10 ? 90 : 50 }));
  const ten = report.reportPeriod(twenty);
  assert.equal(ten.size, 10);
  assert.equal(ten.label, 'last 10 vs 10 before');
  assert.equal(ten.current.games, 10);
  assert.equal(ten.previous.games, 10);
  assert.equal(ten.current.score, 100);
  assert.equal(ten.previous.score, 0);
  assert.equal(report.reportPeriod(twenty, 4).size, 4);
  assert.equal(report.reportPeriod(twenty, 3.9).size, 3);
  assert.equal(report.reportPeriod(twenty, 0).size, 10);
  assert.equal(report.reportPeriod(twenty, -3).size, 10);
  assert.equal(report.reportPeriod(twenty, 'junk').size, 10);
  assert.equal(report.reportPeriod(twenty, 99).size, 10);

  // Fifteen games: both halves are seven and the oldest game stays out.
  const fifteen = Array.from({ length: 15 }, (_, i) => game(1000 + i, 'win', { myAcpl: 50 }));
  const seven = report.reportPeriod(fifteen);
  assert.equal(seven.size, 7);
  assert.equal(seven.current.games, 7);
  assert.equal(seven.previous.games, 7);
  assert.equal(seven.games, 15);
});

test('castleFromLog reads our castling move and needs ten moves for a none', () => {
  assert.deepEqual(report.castleFromLog([{ ply: 9, side: 'w', san: 'O-O' }], 'white'), { side: 'short', ply: 9 });
  assert.deepEqual(report.castleFromLog([{ ply: 10, side: 'b', san: 'O-O-O+' }], 'black'), { side: 'long', ply: 10 });
  assert.deepEqual(report.castleFromLog([{ ply: 9, side: 'w', san: 'O-O#' }], 'white'), { side: 'short', ply: 9 });
  assert.deepEqual(report.castleFromLog([{ ply: 9, side: 'w', san: 'O-O' }]), { side: 'short', ply: 9 }, 'no colour counts any side');
  assert.deepEqual(report.castleFromLog([{ side: 'w', san: 'O-O' }], 'white'), { side: 'short', ply: 0 }, 'a missing ply reads as zero');
  assert.equal(report.castleFromLog([{ ply: 9, side: 'w', san: 'O-O' }], 'black'), null, 'the other side castling is not ours');
  assert.equal(report.castleFromLog([{ ply: 5, side: 'x', san: 'O-O' }]), null, 'an unknown side is not a move');
  assert.deepEqual(
    report.castleFromLog([{ ply: 9, side: 'w', san: 'O-O' }, { ply: 11, side: 'w', san: 'O-O-O' }], 'white'),
    { side: 'short', ply: 9 },
    'the first castling move wins'
  );
  const ten = Array.from({ length: 10 }, (_, i) => ({ ply: i + 1, side: 'w', san: 'e4' }));
  assert.deepEqual(report.castleFromLog(ten, 'white'), { side: 'none', ply: 0 });
  assert.equal(report.castleFromLog(ten.slice(0, 9), 'white'), null, 'nine moves is too short to say none');
  assert.equal(report.castleFromLog(null, 'white'), null);
  assert.equal(report.castleFromLog([null, 5, { side: 'w', san: 7, ply: 'x' }, ...ten.slice(0, 9)], 'white').side, 'none');
  assert.equal(report.castleFromLog([null, 5, { side: 'w', san: 7, ply: 'x' }], 'white'), null);

  // gameReview stores the castling read; gameReport passes the colour.
  assert.deepEqual(report.gameReview([{ ply: 9, side: 'w', san: 'O-O', loss: 0 }], { color: 'white' }).castle, { side: 'short', ply: 9 });
  assert.equal(report.gameReview([{ ply: 9, side: 'w', san: 'O-O', loss: 0 }], { color: 'black' }).castle, null);
  assert.deepEqual(report.gameReview([{ ply: 9, side: 'w', san: 'O-O', loss: 0 }]).castle, { side: 'short', ply: 9 });
  assert.equal(report.gameReview([]).castle, null);
  assert.equal(report.gameReview(null).castle, null);
  const blackCastle = report.gameReport({
    result: 'win', color: 'black', at: 1000, myLosses: [10, 10, 10, 10, 10],
    moveLog: [{ ply: 10, side: 'b', san: 'O-O-O', loss: 0 }]
  });
  assert.deepEqual(blackCastle.review.castle, { side: 'long', ply: 10 });
  const whiteOnly = report.gameReport({
    result: 'win', color: 'white', at: 1000, myLosses: [10, 10, 10, 10, 10],
    moveLog: [{ ply: 10, side: 'b', san: 'O-O-O', loss: 0 }]
  });
  assert.equal(whiteOnly.review.castle, null, 'a rival castling move is not ours');

  // readReview keeps a valid castling read and drops junk.
  const base = { errors: 1, mistake: 1 };
  assert.deepEqual(report.readReview({ ...base, castle: { side: 'short', ply: 9 } }).castle, { side: 'short', ply: 9 });
  assert.deepEqual(report.readReview({ ...base, castle: { side: 'long', ply: 12 } }).castle, { side: 'long', ply: 12 });
  assert.deepEqual(report.readReview({ ...base, castle: { side: 'none', ply: 0 } }).castle, { side: 'none', ply: 0 });
  assert.deepEqual(report.readReview({ ...base, castle: { side: 'none', ply: 9 } }).castle, { side: 'none', ply: 0 });
  assert.deepEqual(report.readReview({ ...base, castle: { side: 'short', ply: '9' } }).castle, { side: 'short', ply: 9 });
  assert.equal(report.readReview({ ...base, castle: { side: 'short', ply: 0 } }).castle, null);
  assert.equal(report.readReview({ ...base, castle: { side: 'long', ply: -3 } }).castle, null);
  assert.equal(report.readReview({ ...base, castle: { side: 'weird', ply: 9 } }).castle, null);
  assert.equal(report.readReview({ ...base, castle: 'short' }).castle, null);
  assert.equal(report.readReview({ ...base, castle: [] }).castle, null);
  assert.equal(report.readReview(base).castle, null, 'an older review has no castling read');
});

test('reportCastling counts castled and not castled games', () => {
  const games = [
    game(1000, 'win', { review: { errors: 1, accuracy: 80, castle: { side: 'short', ply: 9 } } }),
    game(2000, 'draw', { review: { errors: 1, accuracy: 80, castle: { side: 'long', ply: 14 } } }),
    game(3000, 'loss', { review: { errors: 1, accuracy: 70, castle: { side: 'short', ply: 11 } } }),
    game(4000, 'win', { review: { errors: 1, accuracy: 70, castle: { side: 'none', ply: 0 } } }),
    game(5000, 'loss', { review: { errors: 1, accuracy: 70, castle: { side: 'none', ply: 0 } } }),
    game(6000, 'draw', { review: { errors: 1, accuracy: 70, castle: { side: 'short', ply: 0 } } }),
    game(7000, 'win', { review: { errors: 1 } }),
    game(8000, 'win', { review: null }),
    game(9000, 'win', { review: { castle: 'short' } }),
    game(10000, 'win', { review: { castle: { side: 'weird', ply: 9 } } }),
    game(11000, 'draw', { review: { errors: 1, accuracy: 70, castle: { side: 'none', ply: 0 } } })
  ];
  const all = report.reportCastling(games);
  assert.equal(all.total, 7, 'reviews without a castling read stay out');
  assert.equal(all.castled, 4);
  assert.equal(all.short, 3);
  assert.equal(all.long, 1);
  assert.equal(all.none, 3);
  assert.equal(all.share, 57);
  assert.equal(all.castledScore, 50);
  assert.equal(all.noneScore, 50);
  assert.equal(all.avgMove, 4.8);
  assert.equal(all.label, '57% castled');
  assert.equal(all.detail, '4 of 7 reviewed games castled (3 short, 1 long). Score 50% when castled vs 50% when not.');

  // One castled game: singular wording, no not-castled score.
  const one = report.reportCastling([games[0]]);
  assert.equal(one.total, 1);
  assert.equal(one.castled, 1);
  assert.equal(one.none, 0);
  assert.equal(one.castledScore, 100);
  assert.equal(one.noneScore, null);
  assert.equal(one.share, 100);
  assert.equal(one.avgMove, 5);
  assert.equal(one.label, '100% castled');
  assert.equal(one.detail, '1 of 1 reviewed game castled (1 short, 0 long). Score 100% when castled vs – when not.');

  // One game without castling: no castled score and no average move.
  const none = report.reportCastling([games[3]]);
  assert.equal(none.total, 1);
  assert.equal(none.castled, 0);
  assert.equal(none.none, 1);
  assert.equal(none.castledScore, null);
  assert.equal(none.noneScore, 100);
  assert.equal(none.share, 0);
  assert.equal(none.avgMove, null);
  assert.equal(none.label, '0% castled');
  assert.equal(none.detail, '0 of 1 reviewed game castled (0 short, 0 long). Score – when castled vs 100% when not.');

  // Empty and junk input: honest empty state.
  for (const empty of [report.reportCastling([]), report.reportCastling(null), report.reportCastling([null, {}, { result: 'loss' }, { result: 'loss', review: { castle: null } }])]) {
    assert.equal(empty.total, 0);
    assert.equal(empty.share, null);
    assert.equal(empty.castledScore, null);
    assert.equal(empty.noneScore, null);
    assert.equal(empty.avgMove, null);
    assert.equal(empty.label, 'no castling data yet');
    assert.equal(empty.detail, 'Finish a reviewed game to see your castling.');
  }
});

test('the panel boots with the period report and castling cards', () => {
  const { api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    api.state.autoPlay = false;
    api.state.thinking = true;
    api.panel.setTab('stats', false);
    const el = api.panel.el;

    // No games: honest empty states on both cards.
    api.refreshPanel();
    assert.equal(el.periodSamples.textContent, 'two periods');
    assert.equal(el.periodVerdict.textContent, '–');
    assert.equal(el.periodVerdict.className, '');
    assert.equal(el.periodScore.textContent, '–');
    assert.equal(el.periodAccuracy.textContent, '–');
    assert.equal(el.periodAcpl.textContent, '–');
    assert.equal(el.periodBlunders.textContent, '–');
    assert.equal(el.periodErrors.textContent, '–');
    assert.equal(el.castleSamples.textContent, 'reviewed games');
    assert.equal(el.castleSummary.textContent, '–');
    assert.equal(el.castleCastled.textContent, '–');
    assert.equal(el.castleScore.textContent, '–');
    assert.equal(el.castleNoneScore.textContent, '–');
    assert.equal(el.castleSides.textContent, '–');
    assert.equal(el.castleMove.textContent, '–');

    const older = [
      game(1000, 'loss', { myAcpl: 90, blunders: 2, review: { errors: 3, accuracy: 60, castle: { side: 'none', ply: 0 } } }),
      game(2000, 'loss', { myAcpl: 90, blunders: 2, review: { errors: 3, accuracy: 60, castle: { side: 'none', ply: 0 } } })
    ];
    const newer = [
      game(3000, 'win', { myAcpl: 50, blunders: 0, review: { errors: 1, accuracy: 80, castle: { side: 'short', ply: 9 } } }),
      game(4000, 'draw', { myAcpl: 50, blunders: 0, review: { errors: 1, accuracy: 80, castle: { side: 'long', ply: 14 } } })
    ];
    api.state.reportHistory = [...older, ...newer];
    api.refreshPanel();
    assert.equal(el.periodSamples.textContent, 'last 2 vs 2 before');
    assert.equal(el.periodVerdict.textContent, 'better');
    assert.equal(el.periodVerdict.className, 'good');
    assert.equal(el.periodVerdict.title, 'Last 2 games against the 2 before. Score 75% vs 0%, accuracy 80% vs 60%, loss per move 50 vs 90 cp, blunders per game 0 vs 2, errors per game 1 vs 3.');
    assert.equal(el.periodScore.textContent, '75% vs 0% · +75%');
    assert.equal(el.periodScore.className, 'good');
    assert.equal(el.periodAccuracy.textContent, '80% vs 60% · +20%');
    assert.equal(el.periodAccuracy.className, 'good');
    assert.equal(el.periodAcpl.textContent, '50 cp vs 90 cp · -40 cp');
    assert.equal(el.periodAcpl.className, 'good');
    assert.equal(el.periodBlunders.textContent, '0 vs 2 · -2');
    assert.equal(el.periodBlunders.className, 'good');
    assert.equal(el.periodErrors.textContent, '1 vs 3 · -2');
    assert.equal(el.periodErrors.className, 'good');
    assert.equal(el.castleSamples.textContent, '4 reviewed');
    assert.equal(el.castleSummary.textContent, '50% castled');
    assert.equal(el.castleSummary.title, '2 of 4 reviewed games castled (1 short, 1 long). Score 75% when castled vs 0% when not.');
    assert.equal(el.castleCastled.textContent, '2 of 4');
    assert.equal(el.castleScore.textContent, '75%');
    assert.equal(el.castleScore.className, 'good');
    assert.equal(el.castleNoneScore.textContent, '0%');
    assert.equal(el.castleNoneScore.className, 'bad');
    assert.equal(el.castleSides.textContent, '1 / 1');
    assert.equal(el.castleMove.textContent, 'move 6');

    // The Stats memo keeps both reports for the same archive and filter.
    const first = api.panel.statsMemo;
    assert.ok(first && first.values.has('period'), 'the memo keeps the period report');
    assert.ok(first.values.has('castling'), 'the memo keeps the castling read');
    api.refreshPanel();
    assert.equal(api.panel.statsMemo, first, 'a repaint on the same archive reuses the memo');

    // A worse period: the rows and the verdict turn bad.
    api.state.reportHistory = [newer[0], older[0]];
    api.refreshPanel();
    assert.equal(el.periodSamples.textContent, 'last 1 vs 1 before');
    assert.equal(el.periodVerdict.textContent, 'worse');
    assert.equal(el.periodVerdict.className, 'bad');
    assert.equal(el.periodScore.textContent, '0% vs 100% · -100%');
    assert.equal(el.periodScore.className, 'bad');
    assert.equal(el.periodAccuracy.textContent, '60% vs 80% · -20%');
    assert.equal(el.periodAccuracy.className, 'bad');
    assert.equal(el.periodAcpl.textContent, '90 cp vs 50 cp · +40 cp');
    assert.equal(el.periodAcpl.className, 'bad');
    assert.equal(el.periodBlunders.textContent, '2 vs 0 · +2');
    assert.equal(el.periodBlunders.className, 'bad');
    assert.equal(el.periodErrors.textContent, '3 vs 1 · +2');
    assert.equal(el.periodErrors.className, 'bad');
    assert.equal(el.periodVerdict.title, 'Last game against the one before. Score 0% vs 100%, accuracy 60% vs 80%, loss per move 90 vs 50 cp, blunders per game 2 vs 0, errors per game 3 vs 1.');
    assert.equal(el.castleSamples.textContent, '2 reviewed');
    assert.equal(el.castleSummary.textContent, '50% castled');
    assert.equal(el.castleScore.textContent, '100%');
    assert.equal(el.castleScore.className, 'good');
    assert.equal(el.castleNoneScore.textContent, '0%');
    assert.equal(el.castleNoneScore.className, 'bad');
    assert.equal(el.castleSides.textContent, '1 / 0');
    assert.equal(el.castleMove.textContent, 'move 5');

    // An even period: one metric up, one down.
    api.state.reportHistory = [
      game(1000, 'loss', { myAcpl: 60, blunders: 1, review: { errors: 2, accuracy: 80 } }),
      game(2000, 'win', { myAcpl: 60, blunders: 1, review: { errors: 2, accuracy: 70 } })
    ];
    api.refreshPanel();
    assert.equal(el.periodVerdict.textContent, 'even');
    assert.equal(el.periodVerdict.className, 'even');
    assert.equal(el.periodScore.className, 'good');
    assert.equal(el.periodAccuracy.className, 'bad');
    assert.equal(el.periodAcpl.textContent, '60 cp vs 60 cp · 0 cp');
    assert.equal(el.periodAcpl.className, '');
    assert.equal(el.castleSamples.textContent, 'reviewed games', 'games without a castling read show the empty state');
    assert.equal(el.castleSummary.textContent, '–');

    // One game: no period yet, and the castling card reads the single game.
    api.state.reportHistory = [newer[0]];
    api.refreshPanel();
    assert.equal(el.periodSamples.textContent, 'two periods');
    assert.equal(el.periodVerdict.textContent, '–');
    assert.equal(el.periodScore.textContent, '–');
    assert.equal(el.castleSamples.textContent, '1 reviewed');
    assert.equal(el.castleSummary.textContent, '100% castled');
    assert.equal(el.castleCastled.textContent, '1 of 1');
    assert.equal(el.castleScore.textContent, '100%');
    assert.equal(el.castleNoneScore.textContent, '–');
    assert.equal(el.castleNoneScore.className, '');
    assert.equal(el.castleSides.textContent, '1 / 0');
    assert.equal(el.castleMove.textContent, 'move 5');

    // A side filter with no games clears both cards.
    api.state.reportHistory = [...older, ...newer];
    el.statsColor.value = 'black';
    api.refreshPanel();
    assert.equal(el.periodSamples.textContent, 'two periods');
    assert.equal(el.periodScore.textContent, '–');
    assert.equal(el.castleSamples.textContent, 'reviewed games');
    assert.equal(el.castleSummary.textContent, '–');
    el.statsColor.value = 'all';
    api.refreshPanel();
    assert.equal(el.periodSamples.textContent, 'last 2 vs 2 before');
    assert.equal(el.castleSummary.textContent, '50% castled');
  } finally {
    stop();
  }
});

test('the source, bundle and stylesheet carry the round 149 pieces', () => {
  const bundle = fs.readFileSync(path.join(ROOT, 'chess-wraith.user.js'), 'utf8');
  const markup = read('81-panel-html.js');
  const panel = read('82-panel.js');
  const reportSrc = read('62-report.js');
  const utils = read('20-utils.js');
  const css = read('80-panel-css.js');
  for (const piece of ['data-el="periodSamples"', 'data-el="periodVerdict"', 'data-el="periodScore"', 'data-el="periodAccuracy"', 'data-el="periodAcpl"', 'data-el="periodBlunders"', 'data-el="periodErrors"', 'data-el="castleSamples"', 'data-el="castleSummary"', 'data-el="castleCastled"', 'data-el="castleScore"', 'data-el="castleNoneScore"', 'data-el="castleSides"', 'data-el="castleMove"', 'Period report', 'Castling']) {
    assert.ok(markup.includes(piece), `markup missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['function reportPeriod(', 'function periodStats(', 'function reportCastling(', 'const PERIOD_SIZE = 10', 'color: o.color', 'castle']) {
    assert.ok(reportSrc.includes(piece), `report missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['function castleFromLog(', 'const CASTLE_MIN_MOVES = 10', 'castleFromLog(entries, extra.color)']) {
    assert.ok(utils.includes(piece), `utils missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['paintPeriod(data)', 'paintCastling(data)', "read('period'", "read('castling'", 'reportPeriod(filtered)', 'reportCastling(filtered)']) {
    assert.ok(panel.includes(piece), `panel missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['.spread-cap b.bad{color:var(--ink-bad)}', '.spread-cap b.even{color:var(--dim)}']) {
    assert.ok(css.includes(piece), `stylesheet missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
});
