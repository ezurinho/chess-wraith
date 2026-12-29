// Round 157: worst moves reads the costliest move of your own side in every
// reviewed game, eval swings reads the biggest own-move drop and the deepest
// hole from the stored eval curve, and stamina reads accuracy by game length.
// The remaining accuracy reads now share the same 0..100 bounds rule.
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
  '{ reportWorstMoves, reportSwings, reportStamina, reportWorstGames, reportBestGames, reportSideRows, reportRecentReviews, reviewCsv, statsJson, WORST_MOVE_LIST, SWING_BIG_CP, SWING_CALM_CP }'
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

test('reportWorstMoves takes the costliest move of your side and falls back to flagged', () => {
  const games = [
    game(1000, 'win', { review: { errors: 1, accuracy: 80, worst: { ply: 9, side: 'w', san: 'Qh5', loss: 120, label: 'blunder' } } }),
    game(2000, 'loss', {
      color: 'black', opening: 'd4',
      review: {
        errors: 2, accuracy: 60,
        worst: { ply: 3, side: 'w', san: 'Bc4', loss: 400, label: 'blunder' },
        flagged: [{ ply: 8, side: 'b', san: 'Nf6', loss: 150, label: 'mistake' }]
      }
    }),
    game(3000, 'draw', { review: { errors: 0, accuracy: 90, worst: { ply: 7, side: 'w', san: 'd4', loss: 5, label: 'clean' } } }),
    game(4000, 'win', { opening: 'd4', review: { errors: 1, accuracy: 70, worst: { ply: 23, side: 'w', san: 'Nf3', loss: 90, label: 'mistake' } } }),
    game(5000, 'loss', { color: 'unknown', opening: 'c4', review: { errors: 1, accuracy: 50, worst: { ply: 4, side: 'w', san: 'c5', loss: 300, label: 'blunder' } } }),
    game(6000, 'win', { review: null }),
    game(7000, 'win', { color: 'black', review: { errors: 1, accuracy: 60 } }),
    game(8000, 'win', {
      color: 'black', opening: 'c5',
      review: {
        errors: 2, accuracy: 70,
        flagged: [
          { ply: 14, side: 'b', san: 'Bg5', loss: 150, label: 'blunder' },
          { ply: 12, side: 'b', san: 'Ne5', loss: 150, label: 'mistake' },
          { ply: 6, side: 'w', san: 'e4', loss: 500, label: 'blunder' }
        ]
      }
    })
  ];
  const out = report.reportWorstMoves(games);
  assert.equal(out.games, 5, 'a game needs a known colour and a worst move of your side');
  assert.equal(out.avgLoss, 103, 'mean of 120, 150, 5, 90 and 150');
  assert.equal(out.over100, 3);
  assert.equal(out.cleanWorst, 1, 'only the 5 cp worst move is clean or good');
  assert.deepEqual(out.top, { at: 8000, result: 'win', opening: 'c5', ply: 12, side: 'b', san: 'Ne5', loss: 150, label: 'mistake' },
    'the rival worst move falls back to the costliest flagged row of yours; a tie in loss goes to the newer game');
  assert.deepEqual(out.last, out.top, 'the newest reviewed game owns the last worst move');
  assert.deepEqual(out.rows.map((row) => [row.san, row.loss, row.at]), [
    ['Ne5', 150, 8000],
    ['Nf6', 150, 2000],
    ['Qh5', 120, 1000],
    ['Nf3', 90, 4000],
    ['d4', 5, 3000]
  ], 'costliest first, then newest, then earlier ply');
  assert.equal(out.label, 'avg -103 cp');
  assert.equal(out.detail, '5 reviewed games: the worst move of your side averages 103 cp, 3 over 100 cp and 1 still clean or good. Costliest: 6… Ne5 · -150 cp.');
  assert.equal(report.reportWorstMoves(games, 2).rows.length, 2);
  assert.equal(report.reportWorstMoves(games, 0).rows.length, 1, 'limit is at least one row');
  assert.equal(report.WORST_MOVE_LIST, 5);

  const one = report.reportWorstMoves([
    game(1000, 'win', { review: { errors: 0, accuracy: 90, worst: { ply: 1, side: 'w', san: 'e4', loss: 0, label: 'clean' } } })
  ]);
  assert.equal(one.games, 1);
  assert.equal(one.avgLoss, 0);
  assert.equal(one.cleanWorst, 1);
  assert.equal(one.label, 'avg 0 cp');
  assert.equal(one.detail, '1 reviewed game: the worst move of your side averages 0 cp, 0 over 100 cp and 1 still clean or good. Costliest: 1. e4 · 0 cp.');

  for (const empty of [
    report.reportWorstMoves([]),
    report.reportWorstMoves(null),
    report.reportWorstMoves([
      null, {}, { result: 'loss' }, { result: 'loss', review: {} },
      { result: 'loss', color: 'white', review: { worst: { ply: 1, side: 'w', san: 'e4', loss: 'junk', label: 'blunder' } } },
      { result: 'loss', color: 'white', review: { flagged: [{ ply: 2, side: 'w', san: 'e4', loss: -5, label: 'blunder' }] } }
    ])
  ]) {
    assert.equal(empty.games, 0);
    assert.equal(empty.avgLoss, null);
    assert.equal(empty.over100, 0);
    assert.equal(empty.cleanWorst, 0);
    assert.equal(empty.top, null);
    assert.equal(empty.last, null);
    assert.deepEqual(empty.rows, []);
    assert.equal(empty.label, 'no reviewed moves');
    assert.equal(empty.detail, 'Finish a reviewed game with a graded move to see your worst moves.');
  }
});

test('reportSwings reads the biggest own-move drop and the deepest hole from the eval curve', () => {
  const games = [
    game(1000, 'win', {
      review: {
        errors: 1, accuracy: 80,
        curve: [
          { ply: 1, side: 'w', san: 'e4', before: 20, after: 30, loss: 10, label: 'clean' },
          { ply: 9, side: 'w', san: 'Qh5', before: 40, after: -80, loss: 120, label: 'blunder' },
          { ply: 10, side: 'b', san: 'g6', before: -80, after: 20, loss: 100, label: 'blunder' }
        ]
      }
    }),
    game(2000, 'loss', {
      color: 'black', opening: 'd4',
      review: {
        errors: 2, accuracy: 60,
        curve: [
          { ply: 2, side: 'b', san: 'e5', before: 20, after: 40, loss: 20, label: 'good' },
          { ply: 8, side: 'b', san: 'Nf6', before: 40, after: 440, loss: 150, label: 'mistake' },
          { ply: 12, side: 'w', san: 'Qh5', before: 440, after: 380, loss: 60, label: 'mistake' }
        ]
      }
    }),
    game(3000, 'draw', {
      review: {
        errors: 0, accuracy: 90,
        curve: [
          { ply: 1, side: 'w', san: 'e4', before: 20, after: 25, loss: 5, label: 'clean' },
          { ply: 7, side: 'w', san: 'd4', before: 25, after: 20, loss: 5, label: 'clean' }
        ]
      }
    }),
    game(4000, 'win', { review: { errors: 1, accuracy: 70 } }),
    game(5000, 'loss', { color: 'unknown', review: { errors: 1, accuracy: 50, curve: [{ ply: 1, side: 'w', san: 'e4', before: 0, after: -500, loss: 500 }] } }),
    game(6000, 'win', {
      color: 'black',
      review: { errors: 0, accuracy: 90, curve: [{ ply: 1, side: 'w', san: 'e4', before: 20, after: 20, loss: 0, label: 'clean' }] }
    }),
    game(7000, 'loss', {
      review: {
        errors: 1, accuracy: 50,
        curve: [
          null,
          { ply: 2, side: 'w', san: 'x', before: 'junk', after: 10, loss: 5 },
          { ply: 0, side: 'w', san: '', before: 0, after: -300, loss: null, label: 'blunder' }
        ]
      }
    })
  ];
  const out = report.reportSwings(games);
  assert.equal(out.games, 4, 'a game needs a known colour, a curve and one of your graded moves');
  assert.equal(out.avgSwing, 144, 'mean of 120, 150, 5 and 300 from before/after');
  assert.equal(out.over300, 1, 'the 300 cp drop counts as big');
  assert.equal(out.calm, 1, 'only the 5 cp game stays under 100 cp');
  assert.deepEqual(out.top, { at: 7000, result: 'loss', opening: 'e4', ply: 0, side: 'w', san: '', loss: 300 },
    'the biggest own-move drop, with the loss read from before and after when missing');
  assert.deepEqual(out.deepest, { at: 2000, result: 'loss', opening: 'd4', cp: -440, ply: 8, side: 'b', san: 'Nf6' },
    'black flips the sign: White +440 is a -4.4 hole for black');
  assert.equal(out.label, 'avg 144 cp swing');
  assert.equal(out.detail, '4 reviewed games with an eval curve: your biggest swing averages 144 cp, 1 at 300 cp or more, 1 calm under 100 cp. Deepest hole: -4.4 (loss).');
  assert.equal(report.SWING_BIG_CP, 300);
  assert.equal(report.SWING_CALM_CP, 100);

  // A tie in the biggest swing and in the deepest hole goes to the newer game.
  const tied = report.reportSwings([
    game(1000, 'win', { review: { accuracy: 80, curve: [{ ply: 3, side: 'w', san: 'Qh5', before: 0, after: -200, loss: 200, label: 'blunder' }] } }),
    game(2000, 'loss', { review: { accuracy: 60, curve: [{ ply: 5, side: 'w', san: 'Qg4', before: 0, after: -200, loss: 200, label: 'blunder' }] } })
  ]);
  assert.equal(tied.top.at, 2000);
  assert.equal(tied.top.san, 'Qg4');
  assert.equal(tied.deepest.at, 2000);
  assert.equal(tied.deepest.san, 'Qg4');
  assert.equal(tied.avgSwing, 200);

  for (const empty of [
    report.reportSwings([]),
    report.reportSwings(null),
    report.reportSwings([
      null, {}, { result: 'loss' }, { result: 'loss', review: { curve: [] } },
      { result: 'loss', color: 'white', review: { curve: [{ before: 'x', after: 1 }] } },
      { result: 'loss', color: 'white', review: { curve: [{ side: 'b', before: 0, after: 10, loss: 10 }] } }
    ])
  ]) {
    assert.equal(empty.games, 0);
    assert.equal(empty.avgSwing, null);
    assert.equal(empty.over300, 0);
    assert.equal(empty.calm, 0);
    assert.equal(empty.top, null);
    assert.equal(empty.deepest, null);
    assert.equal(empty.label, 'no eval curves');
    assert.equal(empty.detail, 'Finish a reviewed game with an eval curve to see your swings.');
  }
});

test('reportStamina averages accuracy by game length and compares long with short', () => {
  const games = [
    game(1000, 'win', { moves: 30, review: { accuracy: 80 } }),
    game(2000, 'loss', { moves: 80, review: { accuracy: 60 } }),
    game(3000, 'draw', { moves: 60, review: { accuracy: 90 } }),
    game(4000, 'win', { moves: 70, review: { accuracy: 70 } }),
    game(5000, 'win', { moves: 40, review: { accuracy: 120 } }),
    game(6000, 'win', { moves: 0, review: { accuracy: 90 } }),
    game(7000, 'win', { moves: 'junk', review: { accuracy: 90 } }),
    game(8000, 'win', { moves: 50, review: null }),
    game(9000, 'win', { moves: 38, review: { accuracy: 70 } }),
    game(10000, 'win', { moves: 78, review: { accuracy: 80 } })
  ];
  const out = report.reportStamina(games);
  assert.equal(out.games, 6, 'a game needs a positive move count and a real 0..100 accuracy');
  assert.deepEqual(out.rows, [
    { key: 'short', label: 'under 20', games: 2, accuracy: 75 },
    { key: 'mid', label: '20–39', games: 3, accuracy: 80 },
    { key: 'long', label: '40+', games: 1, accuracy: 60 }
  ], '19 full moves is short, 20 and 39 are mid, 40 is long');
  assert.equal(out.short.accuracy, 75);
  assert.equal(out.mid.accuracy, 80);
  assert.equal(out.long.accuracy, 60);
  assert.equal(out.gap, -15);
  assert.deepEqual(out.best, { key: 'mid', label: '20–39', games: 3, accuracy: 80 });
  assert.equal(out.label, 'long -15.0% vs short');
  assert.equal(out.detail, 'Mean accuracy: 75% in under 20 moves (2 games), 80% in 20–39 moves (3 games), 60% in 40+ moves (1 game). Accuracy in long games is 15 points lower than in short games.');

  const higher = report.reportStamina([
    game(1000, 'win', { moves: 20, review: { accuracy: 70 } }),
    game(2000, 'win', { moves: 100, review: { accuracy: 85 } })
  ]);
  assert.equal(higher.gap, 15);
  assert.equal(higher.label, 'long +15.0% vs short');
  assert.equal(higher.mid.accuracy, null);
  assert.deepEqual(higher.best, { key: 'long', label: '40+', games: 1, accuracy: 85 });
  assert.equal(higher.detail, 'Mean accuracy: 70% in under 20 moves (1 game), no 20–39 games, 85% in 40+ moves (1 game). Accuracy in long games is 15 points higher than in short games.');

  const even = report.reportStamina([
    game(1000, 'win', { moves: 20, review: { accuracy: 75 } }),
    game(2000, 'win', { moves: 100, review: { accuracy: 75 } })
  ]);
  assert.equal(even.gap, 0);
  assert.equal(even.label, 'long 0.0% vs short');
  assert.match(even.detail, /Accuracy is the same in long games as in short games\.$/);
  assert.deepEqual(even.best, { key: 'short', label: 'under 20', games: 1, accuracy: 75 }, 'a tie keeps the fixed band order');

  const shortOnly = report.reportStamina([game(1000, 'win', { moves: 20, review: { accuracy: 70 } })]);
  assert.equal(shortOnly.gap, null);
  assert.equal(shortOnly.label, 'under 20 70%');
  assert.equal(shortOnly.detail, 'Mean accuracy: 70% in under 20 moves (1 game), no 20–39 games, no 40+ games. Play both a short game and a long game to compare.');

  for (const empty of [
    report.reportStamina([]),
    report.reportStamina(null),
    report.reportStamina([null, {}, { result: 'loss' }, { result: 'loss', moves: 30 }, { result: 'loss', moves: 30, review: { accuracy: 120 } }, { result: 'loss', moves: -4, review: { accuracy: 80 } }])
  ]) {
    assert.equal(empty.games, 0);
    assert.equal(empty.gap, null);
    assert.equal(empty.best, null);
    assert.equal(empty.label, 'no reviewed games');
    assert.equal(empty.detail, 'Finish a reviewed game with a move count and an accuracy to compare short and long games.');
    for (const row of empty.rows) {
      assert.equal(row.games, 0);
      assert.equal(row.accuracy, null);
    }
  }
});

test('the remaining accuracy reads drop a stored value outside 0..100', () => {
  const worst = report.reportWorstGames([
    { result: 'loss', at: 1, opening: 'e4', review: { errors: 1, accuracy: 120 } },
    { result: 'loss', at: 2, opening: 'd4', review: { errors: 1, accuracy: 60 } }
  ], 2);
  assert.equal(worst[0].accuracy, 60, 'a junk 120 is not a real accuracy');
  assert.equal(worst[1].accuracy, null);

  const best = report.reportBestGames([
    { result: 'win', at: 1, opening: 'e4', review: { errors: 0, blunder: 0, accuracy: 120 } },
    { result: 'win', at: 2, opening: 'd4', review: { errors: 0, blunder: 0, accuracy: 70 } }
  ]);
  assert.equal(best.rows[0].accuracy, 70);
  assert.equal(best.rows[1].accuracy, null);
  assert.equal(best.lastClean.accuracy, 70);

  const sides = report.reportSideRows([
    { result: 'win', color: 'white', review: { accuracy: 80 } },
    { result: 'loss', color: 'white', review: { accuracy: 120 } },
    { result: 'draw', color: 'white', review: { accuracy: -5 } }
  ]);
  assert.equal(sides[0].accuracy, 80);

  const recent = report.reportRecentReviews([
    { result: 'win', at: 1, review: { errors: 0, accuracy: 120 } },
    { result: 'loss', at: 2, review: { errors: 1, accuracy: 65 } }
  ]);
  assert.deepEqual(recent.map((row) => row.accuracy), [null, 65]);

  const csv = report.reviewCsv([
    { result: 'win', at: 1, opening: 'e4', review: { errors: 0, accuracy: 120 } },
    { result: 'loss', at: 2, opening: 'e4', review: { errors: 0, accuracy: 65 } }
  ]).split('\r\n');
  assert.equal(csv[1].split(',')[4], '', 'junk accuracy exports an empty cell');
  assert.equal(csv[2].split(',')[4], '65');

  const json = JSON.parse(report.statsJson([
    { result: 'win', at: 1, opening: 'e4', review: { errors: 0, accuracy: 120 } },
    { result: 'loss', at: 2, opening: 'e4', review: { errors: 0, accuracy: 65 } }
  ]));
  assert.equal(json.rows[0].accuracy, null);
  assert.equal(json.rows[1].accuracy, 65);
});

test('the stats JSON export carries the worst moves, swings and stamina reads', () => {
  const archive = [
    game(1000, 'win', {
      opening: 'e4', moves: 30,
      review: {
        errors: 1, accuracy: 80,
        worst: { ply: 9, side: 'w', san: 'Qh5', loss: 120, label: 'blunder' },
        curve: [{ ply: 9, side: 'w', san: 'Qh5', before: 40, after: -80, loss: 120, label: 'blunder' }]
      }
    }),
    game(2000, 'loss', {
      color: 'black', opening: 'd4', moves: 80,
      review: {
        errors: 1, accuracy: 60,
        worst: { ply: 8, side: 'b', san: 'Nf6', loss: 150, label: 'mistake' },
        curve: [{ ply: 8, side: 'b', san: 'Nf6', before: 40, after: 440, loss: 150, label: 'mistake' }]
      }
    })
  ];
  const parsed = JSON.parse(report.statsJson(archive));
  assert.equal(parsed.schema, 'chess-wraith-stats');
  assert.equal(parsed.worst_moves.games, 2);
  assert.equal(parsed.worst_moves.top.san, 'Nf6');
  assert.equal(parsed.swings.games, 2);
  assert.equal(parsed.swings.top.san, 'Nf6');
  assert.equal(parsed.stamina.games, 2);
  assert.equal(parsed.stamina.gap, -20);
  assert.equal(parsed.accuracy_by_result.games, 2);
  assert.equal(parsed.composure.games, 0, 'no ratings means no composure samples');
  assert.equal(parsed.move_quality.moves, 0, 'no graded move bands means no move quality samples');
  assert.equal(parsed.first_mistake.games, 0);
  assert.equal(parsed.tricky.games, 0);
  assert.equal(parsed.book_exit.games, 0);
  assert.equal(parsed.move_bands.moves, 0);
  assert.equal(parsed.mistake_squares.moves, 0);
});

test('the panel boots with the worst moves, eval swings and stamina cards', () => {
  const { api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    api.state.autoPlay = false;
    api.state.thinking = true;
    api.panel.setTab('stats', false);
    const el = api.panel.el;

    // No games: honest empty states on all three cards.
    api.refreshPanel();
    assert.equal(el.worstMoveSamples.textContent, 'from your reviews');
    assert.equal(el.worstMoveSummary.textContent, '–');
    assert.equal(el.worstMoveTop.textContent, '–');
    assert.equal(el.worstMoveAvg.textContent, '–');
    assert.equal(el.worstMoveOver.textContent, '–');
    assert.equal(el.worstMoveClean.textContent, '–');
    assert.equal(el.worstMoveLast.textContent, '–');
    assert.equal(el.worstMoveSummary.title, 'Finish a reviewed game with a graded move to see your worst moves.');
    assert.equal(el.worstMoveList.querySelector('.empty').textContent, 'no reviewed moves yet');
    assert.equal(el.swingSamples.textContent, 'eval curves');
    assert.equal(el.swingSummary.textContent, '–');
    assert.equal(el.swingTop.textContent, '–');
    assert.equal(el.swingAvg.textContent, '–');
    assert.equal(el.swingOver.textContent, '–');
    assert.equal(el.swingCalm.textContent, '–');
    assert.equal(el.swingDeep.textContent, '–');
    assert.equal(el.swingSummary.title, 'Finish a reviewed game with an eval curve to see your swings.');
    assert.equal(el.staminaSamples.textContent, 'reviewed games');
    assert.equal(el.staminaSummary.textContent, '–');
    assert.equal(el.staminaShort.textContent, '–');
    assert.equal(el.staminaMid.textContent, '–');
    assert.equal(el.staminaLong.textContent, '–');
    assert.equal(el.staminaGap.textContent, '–');
    assert.equal(el.staminaBest.textContent, '–');
    assert.equal(el.staminaSummary.title, 'Finish a reviewed game with a move count and an accuracy to compare short and long games.');

    const games = [
      game(1000, 'win', {
        opening: 'e4', moves: 30, rating: 1500, oppRating: 1600,
        review: {
          errors: 1, accuracy: 80, clean: 8, good: 1, inaccuracy: 0, mistake: 0, blunder: 1,
          worst: { ply: 9, side: 'w', san: 'Qh5', loss: 120, label: 'blunder' },
          curve: [
            { ply: 1, side: 'w', san: 'e4', before: 20, after: 30, loss: 10, label: 'clean' },
            { ply: 9, side: 'w', san: 'Qh5', before: 40, after: -80, loss: 120, label: 'blunder' },
            { ply: 10, side: 'b', san: 'g6', before: -80, after: 20, loss: 100, label: 'blunder' }
          ]
        }
      }),
      game(2000, 'loss', {
        color: 'black', opening: 'd4', moves: 80, rating: 1500, oppRating: 1500,
        review: {
          errors: 2, accuracy: 60, clean: 10, good: 1, inaccuracy: 0, mistake: 1, blunder: 0,
          worst: { ply: 3, side: 'w', san: 'Bc4', loss: 400, label: 'blunder' },
          flagged: [{ ply: 8, side: 'b', san: 'Nf6', loss: 150, label: 'mistake' }],
          curve: [
            { ply: 2, side: 'b', san: 'e5', before: 20, after: 40, loss: 20, label: 'good' },
            { ply: 8, side: 'b', san: 'Nf6', before: 40, after: 440, loss: 150, label: 'mistake' },
            { ply: 12, side: 'w', san: 'Qh5', before: 440, after: 380, loss: 60, label: 'mistake' }
          ]
        }
      }),
      game(3000, 'draw', {
        opening: 'e4', moves: 60, rating: 1500, oppRating: 1400,
        review: {
          errors: 0, accuracy: 90, clean: 12, good: 2, inaccuracy: 0, mistake: 0, blunder: 0,
          worst: { ply: 7, side: 'w', san: 'd4', loss: 5, label: 'clean' },
          curve: [
            { ply: 1, side: 'w', san: 'e4', before: 20, after: 25, loss: 5, label: 'clean' },
            { ply: 7, side: 'w', san: 'd4', before: 25, after: 20, loss: 5, label: 'clean' }
          ]
        }
      }),
      game(4000, 'win', {
        opening: 'd4', moves: 70, rating: 1500, oppRating: 1700,
        review: {
          errors: 1, accuracy: 70, clean: 9, good: 1, inaccuracy: 0, mistake: 1, blunder: 0,
          worst: { ply: 23, side: 'w', san: 'Nf3', loss: 90, label: 'mistake' }
        }
      }),
      { result: 'loss', color: 'unknown', opening: 'c4', at: 5000, moves: 40, review: null }
    ];
    api.state.reportHistory = games;
    api.refreshPanel();

    assert.equal(el.worstMoveSamples.textContent, '4 reviewed');
    assert.equal(el.worstMoveSummary.textContent, 'avg -91 cp');
    assert.equal(el.worstMoveSummary.title, '4 reviewed games: the worst move of your side averages 91 cp, 2 over 100 cp and 1 still clean or good. Costliest: 4… Nf6 · -150 cp.');
    assert.equal(el.worstMoveTop.textContent, '4… Nf6 · -150 cp');
    assert.equal(el.worstMoveTop.title, 'Costliest worst move: 4… Nf6 lost 150 centipawns (mistake) in d4, loss.');
    assert.equal(el.worstMoveAvg.textContent, '-91 cp');
    assert.equal(el.worstMoveAvg.title, 'Mean loss of the worst move of your side over 4 reviewed games: 91 centipawns.');
    assert.equal(el.worstMoveOver.textContent, '2 of 4');
    assert.equal(el.worstMoveOver.title, '2 of 4 reviewed games had a worst move over 100 centipawns (a blunder).');
    assert.equal(el.worstMoveClean.textContent, '1 of 4');
    assert.equal(el.worstMoveClean.title, '1 of 4 reviewed games had a worst move of 25 centipawns or less (clean or good).');
    assert.equal(el.worstMoveLast.textContent, '12. Nf3 · -90 cp');
    assert.equal(el.worstMoveLast.title, 'Worst move of your side in the newest reviewed game: 12. Nf3 lost 90 centipawns in d4, win.');
    const moveRows = [...el.worstMoveList.querySelectorAll('.worst-row')];
    assert.deepEqual(moveRows.map((row) => [
      row.querySelector('.wr-head b').textContent,
      row.querySelector('.wr-head span').textContent,
      row.querySelector('i').textContent,
      row.querySelector('.wr-meta').textContent
    ]), [
      ['4… Nf6', 'd4 · loss', 'mistake', '-150 cp'],
      ['5. Qh5', 'e4 · win', 'blunder', '-120 cp'],
      ['12. Nf3', 'd4 · win', 'mistake', '-90 cp'],
      ['4. d4', 'e4 · draw', 'clean', '-5 cp']
    ]);
    assert.equal(el.worstMoveList.getAttribute('aria-label'), 'Costliest worst moves: 4… Nf6 150 centipawns, 5. Qh5 120 centipawns, 12. Nf3 90 centipawns');

    assert.equal(el.swingSamples.textContent, '3 curves');
    assert.equal(el.swingSummary.textContent, 'avg 92 cp swing');
    assert.equal(el.swingSummary.title, '3 reviewed games with an eval curve: your biggest swing averages 92 cp, 0 at 300 cp or more, 1 calm under 100 cp. Deepest hole: -4.4 (loss).');
    assert.equal(el.swingTop.textContent, '4… Nf6 · 150 cp');
    assert.equal(el.swingTop.title, 'Biggest own-move swing: 4… Nf6 lost 150 centipawns in d4, loss.');
    assert.equal(el.swingAvg.textContent, '92 cp');
    assert.equal(el.swingAvg.title, 'Mean of the biggest own-move swing per reviewed game: 92 centipawns.');
    assert.equal(el.swingOver.textContent, '0 of 3');
    assert.equal(el.swingOver.title, '0 of 3 reviewed games had an own-move swing of 300 centipawns or more.');
    assert.equal(el.swingCalm.textContent, '1 of 3');
    assert.equal(el.swingCalm.title, '1 of 3 reviewed games stayed calm: biggest own-move swing under 100 centipawns.');
    assert.equal(el.swingDeep.textContent, '-4.4 · 4… Nf6');
    assert.equal(el.swingDeep.title, 'Deepest hole: -4.4 after 4… Nf6 in d4, loss.');

    assert.equal(el.staminaSamples.textContent, '4 reviewed');
    assert.equal(el.staminaSummary.textContent, 'long -20.0% vs short');
    assert.equal(el.staminaSummary.className, 'bad');
    assert.equal(el.staminaSummary.title, 'Mean accuracy: 80% in under 20 moves (1 game), 80% in 20–39 moves (2 games), 60% in 40+ moves (1 game). Accuracy in long games is 20 points lower than in short games.');
    assert.equal(el.staminaShort.textContent, '80% · 1 game');
    assert.equal(el.staminaShort.title, 'Mean accuracy in games of under 20 moves: 80% over 1 game.');
    assert.equal(el.staminaMid.textContent, '80% · 2 games');
    assert.equal(el.staminaLong.textContent, '60% · 1 game');
    assert.equal(el.staminaGap.textContent, '-20.0%');
    assert.equal(el.staminaGap.className, 'bad');
    assert.equal(el.staminaGap.title, 'Accuracy in long games (40+ moves) is 20 points lower than in short games (under 20 moves).');
    assert.equal(el.staminaBest.textContent, '20–39 · 80%');
    assert.equal(el.staminaBest.title, 'Best length band: 20–39 moves at 80% over 2 games.');

    // Clicking the first worst move row (d4) filters Stats by that opening.
    moveRows[0].click();
    assert.equal(el.statsOpening.value, 'd4');
    assert.equal(el.filterLine.hidden, false);
    assert.equal(el.filterName.textContent, 'd4');
    assert.equal(el.worstMoveSamples.textContent, '2 reviewed');
    assert.equal(el.worstMoveSummary.textContent, 'avg -120 cp');
    assert.equal(el.worstMoveTop.textContent, '4… Nf6 · -150 cp');
    assert.equal(el.staminaSamples.textContent, '2 reviewed');
    assert.equal(el.staminaSummary.textContent, '20–39 70%', 'the filtered games are one long and one mid game, so there is no gap');
    el.statsOpening.value = 'all';
    api.refreshPanel();

    // A positive gap is good, an even gap stays quiet, and a zero worst move stays 0 cp.
    api.state.reportHistory = [
      game(1000, 'win', { moves: 20, review: { errors: 0, accuracy: 70, worst: { ply: 1, side: 'w', san: 'e4', loss: 0, label: 'clean' } } }),
      game(2000, 'win', { moves: 100, review: { errors: 0, accuracy: 85, worst: { ply: 2, side: 'w', san: 'd4', loss: 20, label: 'good' } } })
    ];
    api.refreshPanel();
    assert.equal(el.staminaSummary.textContent, 'long +15.0% vs short');
    assert.equal(el.staminaSummary.className, '');
    assert.equal(el.staminaGap.className, 'good');
    assert.equal(el.staminaGap.title, 'Accuracy in long games (40+ moves) is 15 points higher than in short games (under 20 moves).');
    assert.equal(el.worstMoveAvg.textContent, '-10 cp');
    assert.equal(el.worstMoveClean.textContent, '2 of 2');
    assert.equal(el.worstMoveTop.textContent, '1. d4 · -20 cp');
    assert.equal(el.swingSamples.textContent, 'eval curves', 'no curve means the card is empty');
    assert.equal(el.swingSummary.textContent, '–');

    api.state.reportHistory = [
      game(1000, 'win', { moves: 20, review: { errors: 0, accuracy: 75, worst: { ply: 1, side: 'w', san: 'e4', loss: 0, label: 'clean' } } }),
      game(2000, 'win', { moves: 100, review: { errors: 0, accuracy: 75, worst: { ply: 2, side: 'w', san: 'd4', loss: 0, label: 'clean' } } })
    ];
    api.refreshPanel();
    assert.equal(el.staminaSummary.textContent, 'long 0.0% vs short');
    assert.equal(el.staminaSummary.className, 'even');
    assert.equal(el.staminaGap.className, 'even');
    assert.equal(el.staminaGap.title, 'Accuracy is the same in long games as in short games.');
    assert.equal(el.worstMoveSummary.textContent, 'avg 0 cp');
    assert.equal(el.worstMoveAvg.textContent, '0 cp');
    assert.equal(el.worstMoveTop.textContent, '1. d4 · 0 cp', 'a tie in loss goes to the newer game');

    // A side filter keeps only that side's games on all three cards.
    api.state.reportHistory = games;
    api.refreshPanel();
    el.statsColor.value = 'black';
    api.refreshPanel();
    assert.equal(el.worstMoveSamples.textContent, '1 reviewed');
    assert.equal(el.worstMoveSummary.textContent, 'avg -150 cp');
    assert.equal(el.worstMoveTop.textContent, '4… Nf6 · -150 cp');
    assert.equal(el.worstMoveOver.textContent, '1 of 1');
    assert.equal(el.worstMoveClean.textContent, '0 of 1');
    assert.equal(el.worstMoveLast.textContent, '4… Nf6 · -150 cp');
    assert.equal(el.swingSamples.textContent, '1 curve');
    assert.equal(el.swingSummary.textContent, 'avg 150 cp swing');
    assert.equal(el.swingTop.textContent, '4… Nf6 · 150 cp');
    assert.equal(el.swingCalm.textContent, '0 of 1');
    assert.equal(el.swingDeep.textContent, '-4.4 · 4… Nf6');
    assert.equal(el.staminaSamples.textContent, '1 reviewed');
    assert.equal(el.staminaSummary.textContent, '40+ 60%');
    assert.equal(el.staminaShort.textContent, '–');
    assert.equal(el.staminaMid.textContent, '–');
    assert.equal(el.staminaLong.textContent, '60% · 1 game');
    assert.equal(el.staminaGap.textContent, '–');
    assert.equal(el.staminaBest.textContent, '40+ · 60%');

    // A filter with no games clears all three cards.
    el.statsOpening.value = 'e4';
    api.refreshPanel();
    assert.equal(el.worstMoveSamples.textContent, 'from your reviews');
    assert.equal(el.worstMoveSummary.textContent, '–');
    assert.equal(el.worstMoveTop.textContent, '–');
    assert.equal(el.worstMoveList.querySelector('.empty').textContent, 'no reviewed moves yet');
    assert.equal(el.swingSamples.textContent, 'eval curves');
    assert.equal(el.swingSummary.textContent, '–');
    assert.equal(el.swingDeep.textContent, '–');
    assert.equal(el.staminaSamples.textContent, 'reviewed games');
    assert.equal(el.staminaSummary.textContent, '–');
    assert.equal(el.staminaShort.textContent, '–');
    assert.equal(el.staminaGap.textContent, '–');
    assert.equal(el.staminaBest.textContent, '–');
    el.statsColor.value = 'all';
    el.statsOpening.value = 'all';
    api.refreshPanel();
    assert.equal(el.worstMoveSummary.textContent, 'avg -91 cp');
    assert.equal(el.swingSummary.textContent, 'avg 92 cp swing');
    assert.equal(el.staminaSummary.textContent, 'long -20.0% vs short');
  } finally {
    stop();
  }
});

test('the source, bundle and markup carry the round 157 pieces', () => {
  const bundle = fs.readFileSync(path.join(ROOT, 'chess-wraith.user.js'), 'utf8');
  const markup = read('81-panel-html.js');
  const panel = read('82-panel.js');
  const reportSrc = read('62-report.js');
  for (const piece of [
    'data-el="worstMoveSamples"', 'data-el="worstMoveSummary"', 'data-el="worstMoveTop"', 'data-el="worstMoveAvg"',
    'data-el="worstMoveOver"', 'data-el="worstMoveClean"', 'data-el="worstMoveLast"', 'data-el="worstMoveList"', 'Worst moves',
    'data-el="swingSamples"', 'data-el="swingSummary"', 'data-el="swingTop"', 'data-el="swingAvg"',
    'data-el="swingOver"', 'data-el="swingCalm"', 'data-el="swingDeep"', 'Eval swings',
    'data-el="staminaSamples"', 'data-el="staminaSummary"', 'data-el="staminaShort"', 'data-el="staminaMid"',
    'data-el="staminaLong"', 'data-el="staminaGap"', 'data-el="staminaBest"', 'Stamina'
  ]) {
    assert.ok(markup.includes(piece), `markup missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of [
    'function reportWorstMoves(', 'function reportSwings(', 'function reportStamina(',
    'WORST_MOVE_LIST', 'SWING_BIG_CP', 'SWING_CALM_CP'
  ]) {
    assert.ok(reportSrc.includes(piece), `report missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of [
    'paintWorstMoves(data, opening)', 'paintSwings(data)', 'paintStamina(data)',
    'reportWorstMoves(filtered)', 'reportSwings(filtered)', 'reportStamina(filtered)',
    "read('worstMoves'", "read('swings'", "read('stamina'"
  ]) {
    assert.ok(panel.includes(piece), `panel missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
});
