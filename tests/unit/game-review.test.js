// Round 64: post-game review card, costliest pattern and review history.
// The review is computed from the graded move log before a new game clears it,
// stored with the game report and restored from storage with the same rules
// as every other report field (missing stays missing, zero stays zero).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragments } = require('./helpers');
const { bootSource } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const api = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '60-analysis.js', '62-report.js'],
  '{ gamePhaseFor, gamePieceFor, gameReview, gameReport, readReview, reportCostlyPattern, reportRecentReviews, reportOpeningLeaks, reportOpeningSuggestion, OPENING_LEAK_MIN_GAMES, reportTimePressure, reportWorstGames, reviewCsv, readReport, readReportHistory, reportKey, reportHistoryKey }'
);

const FRAGMENTS = [
  '10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '40-board.js',
  '45-overlay.js', '50-engine.js', '55-pace.js', '60-analysis.js', '62-report.js',
  '65-afk.js', '70-input.js', '80-panel.js', '90-boot.js'
];
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const END = '8/8/4k3/8/8/4K3/4P3/8 w - - 0 1';

function boot() {
  return bootSource(FRAGMENTS.map(read).join('\n'));
}

test('the phase uses material and move number, the piece uses SAN', () => {
  assert.equal(api.gamePhaseFor(START, 1), 'opening');
  assert.equal(api.gamePhaseFor(START, 16), 'opening');
  assert.equal(api.gamePhaseFor(START, 17), 'middle');
  assert.equal(api.gamePhaseFor(END, 40), 'endgame');
  assert.equal(api.gamePhaseFor('', 20), 'middle');
  assert.equal(api.gamePieceFor('e4'), 'pawn');
  assert.equal(api.gamePieceFor('exd5'), 'pawn');
  assert.equal(api.gamePieceFor('bxa8=Q+'), 'pawn');
  assert.equal(api.gamePieceFor('Nf3'), 'knight');
  assert.equal(api.gamePieceFor('Bxf7+'), 'bishop');
  assert.equal(api.gamePieceFor('Qh5'), 'queen');
  assert.equal(api.gamePieceFor('Rad1'), 'rook');
  assert.equal(api.gamePieceFor('O-O-O'), 'king');
  assert.equal(api.gamePieceFor('Kf1'), 'king');
});

test('the game review counts bands, errors, accuracy, worst move and pattern', () => {
  const log = [
    { ply: 1, side: 'w', san: 'e4', loss: 4, phase: 'opening', piece: 'pawn', accuracy: 99, clock: 300 },
    { ply: 19, side: 'w', san: 'Nf3', loss: 60, phase: 'middle', piece: 'knight', accuracy: 70, clock: 200 },
    { ply: 21, side: 'w', san: 'Qh5', loss: 220, phase: 'middle', piece: 'queen', accuracy: 20, clock: 20 },
    { ply: 23, side: 'w', san: 'Kh1', loss: 40, phase: 'middle', piece: 'king', accuracy: 80, clock: 180 },
    { ply: 31, side: 'w', san: 'exd5', loss: null, phase: 'endgame', piece: 'pawn' }
  ];
  const review = api.gameReview(log);
  assert.equal(review.moves, 5);
  assert.equal(review.scored, 4);
  assert.equal(review.unrated, 1);
  assert.deepEqual(
    [review.clean, review.good, review.inaccuracy, review.mistake, review.blunder],
    [1, 0, 1, 1, 1]
  );
  assert.equal(review.errors, 3);
  assert.equal(review.accuracy, 67.3, '(99 + 70 + 20 + 80) / 4');
  assert.deepEqual(review.worst, { ply: 21, side: 'w', san: 'Qh5', loss: 220, label: 'blunder' });
  assert.deepEqual(review.pattern, {
    key: 'phase:middle', label: 'middle game', lens: 'phase', lost: 320, errors: 3, moves: 3
  });
});

test('time pressure wins the pattern when the cost is spread across phases', () => {
  const review = api.gameReview([
    { ply: 3, side: 'w', san: 'Nf3', loss: 80, accuracy: 60, phase: 'opening', piece: 'knight', clock: 20 },
    { ply: 41, side: 'w', san: 'Qh5', loss: 90, accuracy: 50, phase: 'endgame', piece: 'queen', clock: 15 }
  ]);
  assert.deepEqual(review.pattern, {
    key: 'time:low', label: 'time pressure', lens: 'time', lost: 170, errors: 2, moves: 2
  });
  assert.equal(review.errors, 2);
  assert.equal(review.accuracy, 55);
});

test('a clean or empty log has no invented pattern', () => {
  const clean = api.gameReview([
    { ply: 1, side: 'w', san: 'e4', loss: 4, phase: 'opening', piece: 'pawn', accuracy: 98, clock: 300 },
    { ply: 2, side: 'b', san: 'e5', loss: 8, phase: 'opening', piece: 'pawn', accuracy: 95, clock: 300 }
  ]);
  assert.equal(clean.errors, 0);
  assert.equal(clean.pattern, null);
  assert.equal(clean.worst.san, 'e5');
  assert.equal(clean.worst.label, 'clean');
  const empty = api.gameReview([]);
  assert.equal(empty.moves, 0);
  assert.equal(empty.scored, 0);
  assert.equal(empty.errors, 0);
  assert.equal(empty.accuracy, null);
  assert.equal(empty.worst, null);
  assert.equal(empty.pattern, null);
  assert.equal(api.gameReview(null).errors, 0);
  assert.equal(api.gameReview([null, 'x', { loss: true }]).scored, 0);
});

test('the report stores the review and storage keeps or rejects it by the same rules', () => {
  const store = new Map();
  const previous = global.localStorage;
  global.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key)
  };
  try {
    const log = [
      { ply: 5, side: 'w', san: 'Bc4', loss: 60, phase: 'middle', piece: 'bishop', accuracy: 70, clock: 100 },
      { ply: 7, side: 'w', san: 'Qh5', loss: 220, phase: 'middle', piece: 'queen', accuracy: 20, clock: 100 }
    ];
    const report = api.gameReport({ result: 'loss', moves: 20, myLosses: [60, 220], moveLog: log, at: 1700000000000 });
    assert.equal(report.review.errors, 2);
    assert.equal(report.review.blunder, 1);
    assert.deepEqual(report.review.pattern, {
      key: 'phase:middle', label: 'middle game', lens: 'phase', lost: 280, errors: 2, moves: 2
    });
    assert.equal(api.gameReport({ result: 'win', myLosses: [60, 220] }).review, null,
      'a report without a move log does not invent a review');

    store.set(api.reportKey('tester'), JSON.stringify(report));
    const single = api.readReport('tester');
    assert.equal(single.review.errors, 2);
    assert.equal(single.review.accuracy, 45);
    assert.equal(single.review.worst.san, 'Qh5');
    assert.equal(single.review.pattern.label, 'middle game');

    store.set(api.reportHistoryKey('tester'), JSON.stringify([report, { result: 'win', at: 2 }]));
    const history = api.readReportHistory('tester');
    assert.equal(history.length, 2);
    assert.equal(history[0].review.pattern.key, 'phase:middle');
    assert.equal(history[1].review, null);

    store.set(api.reportKey('tester'), JSON.stringify({
      result: 'win', at: 1,
      review: { inaccuracy: 'bad', mistake: true, pattern: { key: '', label: '' }, worst: { loss: -3 } }
    }));
    assert.equal(api.readReport('tester').review, null, 'junk review reads as no review, not a clean game');

    store.set(api.reportKey('tester'), JSON.stringify({
      result: 'loss', at: 1,
      review: { inaccuracy: '1', mistake: 2, blunder: 0, accuracy: 120, worst: { ply: 3, side: 'w', san: 'Qh5', loss: 150, label: 'blunder' }, pattern: { key: 'time:low', label: 'time pressure', lens: 'time', lost: 150, errors: 1, moves: 2 } }
    }));
    const coerced = api.readReport('tester').review;
    assert.equal(coerced.errors, 3);
    assert.equal(coerced.accuracy, 100, 'accuracy is clamped to 100');
    assert.equal(coerced.blunder, 0, 'zero is preserved');
    assert.equal(coerced.pattern.lens, 'time');
  } finally {
    global.localStorage = previous;
  }
});

test('the costliest pattern and the recent reviews come from stored games only', () => {
  const list = [
    { result: 'win', at: 1, review: { errors: 0, accuracy: 95, pattern: null } },
    { result: 'loss', at: 2, review: { errors: 2, accuracy: 60, pattern: { key: 'phase:middle', label: 'middle game', lens: 'phase', lost: 200, errors: 2, moves: 4 } } },
    { result: 'loss', at: 3, review: { errors: 1, accuracy: 55, pattern: { key: 'phase:middle', label: 'middle game', lens: 'phase', lost: 250, errors: 1, moves: 3 } } },
    { result: 'draw', at: 4, review: { errors: 1, accuracy: 70, pattern: { key: 'piece:knight', label: 'knight moves', lens: 'piece', lost: 100, errors: 1, moves: 2 } } },
    { result: 'win', at: 5 }
  ];
  const costly = api.reportCostlyPattern(list);
  assert.deepEqual(costly, {
    key: 'phase:middle', label: 'middle game', lens: 'phase', games: 2, lost: 450, errors: 3
  });
  assert.equal(api.reportCostlyPattern([{ result: 'win' }]), null);
  assert.equal(api.reportCostlyPattern([]), null);
  const recent = api.reportRecentReviews(list, 3);
  assert.equal(recent.length, 3);
  assert.deepEqual(recent.map((row) => row.errors), [2, 1, 1]);
  assert.equal(recent[0].result, 'loss');
  assert.equal(recent[2].pattern.key, 'piece:knight');
  assert.deepEqual(api.reportRecentReviews(list).map((row) => row.errors), [0, 2, 1, 1]);
});

test('opening leaks rank the lines where the archive loses most, with one short tip', () => {
  const list = [
    { result: 'loss', color: 'white', opening: 'e4', myAcpl: 90, at: 1 },
    { result: 'loss', color: 'white', opening: 'e4', myAcpl: 80, at: 2 },
    { result: 'win', color: 'white', opening: 'e4', myAcpl: 30, at: 3 },
    { result: 'loss', color: 'black', opening: 'd4', myAcpl: 120, at: 4 },
    { result: 'win', color: 'black', opening: 'd4', myAcpl: 40, at: 5 },
    { result: 'win', color: 'white', opening: 'c4', myAcpl: 20, at: 6 },
    { result: 'win', color: 'white', opening: 'c4', myAcpl: 25, at: 7 },
    { result: 'loss', color: 'white', opening: 'b4', myAcpl: 200, at: 8 },
    { result: 'loss', color: 'white', opening: 'unknown', at: 9 },
    null
  ];
  assert.equal(api.OPENING_LEAK_MIN_GAMES, 2);
  const leaks = api.reportOpeningLeaks(list);
  assert.deepEqual(leaks.map((row) => row.opening), ['e4', 'd4'], 'one-game b4, clean c4 and unknown stay out');
  assert.equal(leaks[0].lossRate, 67);
  assert.equal(leaks[0].score, 33);
  assert.equal(leaks[0].advice, 'Review the first 8 moves of e4: 2 of 3 games lost.');
  assert.equal(leaks[1].lossRate, 50);
  assert.equal(leaks[1].acpl, 80);
  assert.equal(leaks[1].advice, 'Drill d4: 80 cp lost per move.');
  assert.deepEqual(api.reportOpeningLeaks([]), []);
  assert.deepEqual(api.reportOpeningLeaks(null), []);

  const e4 = api.reportOpeningSuggestion({ opening: 'e4' }, list);
  assert.equal(e4.advice, leaks[0].advice);
  assert.equal(e4.leak.opening, 'e4');
  assert.deepEqual(api.reportOpeningSuggestion({ opening: 'b4' }, list), {
    opening: 'b4', advice: 'Play two games in b4 to get a pattern.', leak: null
  });
  assert.deepEqual(api.reportOpeningSuggestion({ opening: 'c4' }, list), {
    opening: 'c4', advice: 'No losing pattern in c4 yet; keep it.', leak: null
  });
  assert.deepEqual(api.reportOpeningSuggestion({ opening: 'unknown' }, list), {
    opening: 'unknown', advice: 'Play two games in one opening to get a pattern.', leak: null
  });
  assert.deepEqual(api.reportOpeningSuggestion(null, list), {
    opening: 'unknown', advice: 'Play two games in one opening to get a pattern.', leak: null
  });
});

test('the panel paints the opening tip and the Opening leaks card', () => {
  const { api: booted, stop } = boot();
  try {
    booted.state.autoPlay = false;
    const archive = [
      { result: 'loss', color: 'white', opening: 'e4', at: 1000, myAcpl: 90 },
      { result: 'loss', color: 'white', opening: 'e4', at: 2000, myAcpl: 80 },
      { result: 'win', color: 'white', opening: 'e4', at: 3000, myAcpl: 30 },
      { result: 'loss', color: 'black', opening: 'd4', at: 4000, myAcpl: 120 },
      { result: 'win', color: 'black', opening: 'd4', at: 5000, myAcpl: 40 }
    ];
    booted.panel.render({
      ...booted.statusView(),
      report: { result: 'loss', at: 3000, opening: 'e4', review: null },
      reportHistory: archive
    });
    const el = booted.panel.el;
    assert.equal(el.reviewTip.hidden, false);
    assert.equal(el.reviewTip.textContent, 'Review the first 8 moves of e4: 2 of 3 games lost.');
    assert.match(el.reviewTip.title, /e4/);
    const rows = [...el.openingLeaks.querySelectorAll('.opening-leak')];
    assert.deepEqual(rows.map((row) => row.dataset.opening), ['e4', 'd4']);
    assert.match(rows[0].textContent, /2L \/ 3 · 67% lost/);
    assert.match(rows[0].textContent, /Review the first 8 moves of e4/);
    assert.equal(rows[0].getAttribute('aria-current'), null, 'no filter is active yet');
    assert.match(el.openingLeaks.getAttribute('aria-label'), /e4 2L of 3, d4 1L of 2/);
    assert.equal(el.reviewCard.scrollWidth <= el.reviewCard.clientWidth + 1, true);
    rows[0].click();
    booted.panel.render({ ...booted.statusView(), report: { result: 'loss', at: 3000, opening: 'e4', review: null }, reportHistory: archive });
    assert.equal(el.statsOpening.value, 'e4', 'clicking a leak filters Stats by that opening');
    assert.equal(el.openingLeaks.querySelector('.opening-leak').getAttribute('aria-current'), 'true');
    el.openingLeaks.querySelectorAll('.opening-leak')[1].click();
    booted.panel.render({ ...booted.statusView(), report: null, reportHistory: archive });
    assert.equal(el.statsOpening.value, 'd4');
    assert.equal(el.reviewTip.hidden, true, 'no current game hides the tip');

    booted.panel.render({ ...booted.statusView(), report: { result: 'win', at: 9000, opening: 'f4' }, reportHistory: [] });
    assert.equal(el.reviewTip.textContent, 'Play two games in f4 to get a pattern.');
    assert.equal(el.openingLeaks.querySelector('.empty').textContent, 'play two games in one opening to see leaks');
  } finally {
    stop();
  }
});

test('the panel paints the review card, history strip and costly pattern row', () => {
  const { api: booted, stop } = boot();
  try {
    booted.state.autoPlay = false;
    const review = {
      errors: 3, inaccuracy: 1, mistake: 1, blunder: 1, accuracy: 67.3,
      worst: { ply: 21, side: 'w', san: 'Qh5', loss: 220, label: 'blunder' },
      pattern: { key: 'phase:middle', label: 'middle game', lens: 'phase', lost: 320, errors: 3, moves: 3 }
    };
    const archive = [
      { result: 'win', color: 'white', opening: 'e4', at: 1000, review: { errors: 0, inaccuracy: 0, mistake: 0, blunder: 0, accuracy: 95, pattern: null } },
      { result: 'loss', color: 'white', opening: 'e4', at: 2000, review }
    ];
    booted.panel.render({
      ...booted.statusView(),
      report: { result: 'loss', at: 2000, review },
      reportHistory: archive
    });
    assert.match(booted.panel.el.reviewGame.textContent, /^loss/);
    assert.equal(booted.panel.el.reviewErrors.textContent, '3 · 1/1/1');
    assert.equal(booted.panel.el.reviewErrors.className, 'bad');
    assert.match(booted.panel.el.reviewErrors.title, /1 inaccuracy, 1 mistake, 1 blunder/);
    assert.equal(booted.panel.el.reviewAccuracy.textContent, '67.3%');
    assert.equal(booted.panel.el.reviewPattern.textContent, 'middle game · 320 cp');
    assert.equal(booted.panel.el.reviewPattern.className, 'warn');
    assert.equal(booted.panel.el.reviewWorst.textContent, '11. Qh5 · 220 cp');
    const bars = booted.panel.el.reviewHistory.querySelectorAll('.review-bar');
    assert.equal(bars.length, 2);
    assert.equal(bars[0].className, 'review-bar clean');
    assert.equal(bars[1].className, 'review-bar bad');
    assert.match(booted.panel.el.reviewHistory.getAttribute('aria-label'), /0, 3/);
    assert.equal(booted.panel.el.statsPattern.textContent, 'middle game · 1 game · 320 cp');
    assert.match(booted.panel.el.statsPattern.title, /Costliest pattern across reviewed games/);

    booted.panel.render({
      ...booted.statusView(),
      report: { result: 'win', at: 3000, review: null },
      reportHistory: []
    });
    assert.match(booted.panel.el.reviewGame.textContent, /^win/);
    assert.equal(booted.panel.el.reviewErrors.textContent, '–');
    assert.equal(booted.panel.el.reviewPattern.textContent, '–');
    assert.equal(booted.panel.el.reviewHistory.querySelector('.review-empty').textContent, 'no reviewed games yet');
    assert.equal(booted.panel.el.statsPattern.textContent, '–');
  } finally {
    stop();
  }
});

test('a graded move entry records phase, piece and clock for the review', () => {
  const { api: booted, stop } = boot();
  try {
    const snap = booted.Chess.parseFen(START);
    snap.plyCount = 0;
    booted.state.clockSeconds = 25;
    const entry = booted.gradedMoveEntry(snap, 'e2e4');
    assert.equal(entry.ply, 1);
    assert.equal(entry.san, 'e4');
    assert.equal(entry.phase, 'opening');
    assert.equal(entry.piece, 'pawn');
    assert.equal(entry.clock, 25);
    booted.settleLandedMove(null, snap, { cpLoss: 180, beforeCp: null }, 'e2e4');
    const saved = booted.state.moveLog[0];
    assert.equal(saved.loss, 180);
    assert.equal(saved.phase, 'opening');
    assert.equal(saved.piece, 'pawn');
    assert.equal(saved.clock, 25);
  } finally {
    stop();
  }
});


test('the review keeps time trouble under 30 and 15 seconds', () => {
  const review = api.gameReview([
    { ply: 1, side: 'w', san: 'e4', loss: 4, accuracy: 99, clock: 300 },
    { ply: 2, side: 'w', san: 'Nf3', loss: 60, accuracy: 70, clock: 25 },
    { ply: 3, side: 'w', san: 'Qh5', loss: 220, accuracy: 20, clock: 12 },
    { ply: 4, side: 'w', san: 'Bb5', loss: 90, accuracy: 50, clock: 10 },
    { ply: 5, side: 'w', san: 'd4', loss: 30, accuracy: 85, clock: null },
    { ply: 6, side: 'w', san: 'h3', loss: null, accuracy: 90, clock: 5 }
  ]);
  assert.equal(review.timePressure.timed, 4, 'only graded moves with a clock count');
  assert.deepEqual(review.timePressure.under30, {
    moves: 3, errors: 3, blunders: 1, lost: 370, accuracy: 46.7, accuracyMoves: 3
  });
  assert.deepEqual(review.timePressure.under15, {
    moves: 2, errors: 2, blunders: 1, lost: 310, accuracy: 35, accuracyMoves: 2
  });
  const empty = api.gameReview([]);
  assert.deepEqual(empty.timePressure, {
    timed: 0,
    under30: { moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: null, accuracyMoves: 0 },
    under15: { moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: null, accuracyMoves: 0 }
  });
});

test('time trouble survives storage and junk reads as missing', () => {
  const store = new Map();
  const previous = global.localStorage;
  global.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key)
  };
  try {
    const log = [
      { ply: 2, side: 'w', san: 'Nf3', loss: 60, phase: 'opening', piece: 'knight', accuracy: 70, clock: 25 },
      { ply: 3, side: 'w', san: 'Qh5', loss: 220, phase: 'opening', piece: 'queen', accuracy: 20, clock: 12 }
    ];
    const report = api.gameReport({ result: 'loss', moves: 20, myLosses: [60, 220], moveLog: log, at: 1700000000000 });
    store.set(api.reportKey('tester'), JSON.stringify(report));
    const single = api.readReport('tester');
    assert.equal(single.review.timePressure.timed, 2);
    assert.equal(single.review.timePressure.under30.accuracy, 45);
    assert.equal(single.review.timePressure.under15.moves, 1);

    store.set(api.reportKey('tester'), JSON.stringify({
      result: 'loss', at: 1,
      review: { inaccuracy: 0, mistake: 0, blunder: 0, accuracy: 50, timePressure: { timed: 3, under30: { moves: 2, errors: '1', blunders: 0, lost: 120, accuracy: 150, accuracyMoves: 2 }, under15: 'junk' } }
    }));
    const coerced = api.readReport('tester').review;
    assert.deepEqual(coerced.timePressure, {
      timed: 3,
      under30: { moves: 2, errors: 1, blunders: 0, lost: 120, accuracy: 100, accuracyMoves: 2 },
      under15: { moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: null, accuracyMoves: 0 }
    }, 'accuracy is clamped and counts are coerced');

    store.set(api.reportKey('tester'), JSON.stringify({
      result: 'loss', at: 1,
      review: { inaccuracy: 0, mistake: 0, blunder: 0, timePressure: { timed: 'soon', under30: {}, under15: [] } }
    }));
    assert.equal(api.readReport('tester').review.timePressure, null, 'an empty time pressure object is no sample');
  } finally {
    global.localStorage = previous;
  }
});

test('time pressure adds up across reviewed games only', () => {
  const list = [
    { result: 'win', at: 1, review: { errors: 0, timePressure: { timed: 4, under30: { moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: null, accuracyMoves: 0 }, under15: { moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: null, accuracyMoves: 0 } } } },
    { result: 'loss', at: 2, review: { errors: 3, timePressure: { timed: 5, under30: { moves: 3, errors: 2, blunders: 1, lost: 320, accuracy: 55.3, accuracyMoves: 3 }, under15: { moves: 1, errors: 1, blunders: 1, lost: 180, accuracy: 20, accuracyMoves: 1 } } } },
    { result: 'loss', at: 3, review: { errors: 1, timePressure: { timed: 2, under30: { moves: 1, errors: 1, blunders: 0, lost: 90, accuracy: 50, accuracyMoves: 1 }, under15: { moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: null, accuracyMoves: 0 } } } },
    { result: 'draw', at: 4, review: null },
    { result: 'loss', at: 5, review: { errors: 1, timePressure: null } }
  ];
  const all = api.reportTimePressure(list);
  assert.equal(all.games, 3);
  assert.equal(all.timed, 11);
  assert.deepEqual(all.under30, { moves: 4, errors: 3, blunders: 1, lost: 410, accuracy: 54 });
  assert.deepEqual(all.under15, { moves: 1, errors: 1, blunders: 1, lost: 180, accuracy: 20 });
  assert.equal(all.label, '54% under 30 s · 3 err');
  const empty = api.reportTimePressure([]);
  assert.equal(empty.games, 0);
  assert.equal(empty.label, 'no timed moves yet');
  assert.equal(empty.under30.moves, 0);
  assert.equal(api.reportTimePressure(null).games, 0);
});

test('worst games sort by errors then accuracy and keep the newest on a tie', () => {
  const list = [
    { result: 'win', color: 'white', opening: 'e4', at: 1000, review: { errors: 0, accuracy: 95 } },
    { result: 'loss', color: 'white', opening: 'e4', at: 2000, review: { errors: 3, accuracy: 60, pattern: { label: 'middle game' } } },
    { result: 'loss', color: 'black', opening: 'd4', at: 3000, review: { errors: 1, accuracy: 52, pattern: { label: 'opening' } } },
    { result: 'draw', color: 'black', opening: 'd4', at: 4000, review: null },
    { result: 'loss', color: 'white', opening: 'c4', at: 5000, review: { errors: 1, accuracy: 52 } }
  ];
  const rows = api.reportWorstGames(list, 3);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((row) => [row.opening, row.errors, row.accuracy]),
    [['e4', 3, 60], ['c4', 1, 52], ['d4', 1, 52]], 'ties keep the newest game first');
  assert.equal(rows[0].pattern, 'middle game');
  assert.equal(api.reportWorstGames([]).length, 0);
  assert.equal(api.reportWorstGames(list, 0).length, 1, 'limit is at least one row');
  assert.equal(api.reportWorstGames(null).length, 0);
});

test('the review CSV exports reviewed games with time trouble and safe cells', () => {
  const list = [
    { result: 'win', at: 1, opening: 'e4', review: null },
    {
      result: 'loss', color: 'white', opening: '=cmd', at: 1700000000000,
      review: {
        accuracy: 60, errors: 2, inaccuracy: 1, mistake: 0, blunder: 1,
        worst: { ply: 21, side: 'w', san: 'Qh5', loss: 220, label: 'blunder' },
        pattern: { key: 'phase:middle', label: 'middle game', lens: 'phase', lost: 280, errors: 2, moves: 3 },
        timePressure: {
          timed: 5,
          under30: { moves: 2, errors: 1, blunders: 1, lost: 280, accuracy: 40, accuracyMoves: 2 },
          under15: { moves: 1, errors: 1, blunders: 1, lost: 220, accuracy: 20, accuracyMoves: 1 }
        }
      }
    }
  ];
  const csv = api.reviewCsv(list);
  const lines = csv.split('\r\n');
  assert.equal(lines.length, 2, 'header plus reviewed games only');
  assert.match(lines[0], /^at,result,color,opening,accuracy,errors,inaccuracy,mistake,blunder,worst_move,worst_loss,pattern,pattern_lost,under30_moves/);
  const cells = lines[1].split(',');
  assert.equal(cells[0], '2023-11-14T22:13:20.000Z');
  assert.equal(cells[1], 'loss');
  assert.equal(cells[2], 'white');
  assert.equal(cells[3], "'=cmd", 'a formula-like opening is prefixed');
  assert.equal(cells[4], '60');
  assert.equal(cells[5], '2');
  assert.equal(cells[9], '21 Qh5');
  assert.equal(cells[10], '220');
  assert.equal(cells[11], 'middle game');
  assert.equal(cells[12], '280');
  assert.deepEqual(cells.slice(13, 18), ['2', '1', '1', '40', '280']);
  assert.deepEqual(cells.slice(18, 23), ['1', '1', '1', '20', '220']);
  assert.equal(api.reviewCsv([]).split('\r\n').length, 1, 'empty archive writes the header only');
  assert.equal(api.reviewCsv(null).split('\r\n').length, 1);
});

test('time trouble and review CSV handle sparse, old and malformed rows without inventing data', () => {
  const untimed = api.reportTimePressure([
    { result: 'win', at: 1, review: { errors: 0, timePressure: { timed: 0, under30: { moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: 10, accuracyMoves: 0 }, under15: null } } }
  ]);
  assert.equal(untimed.games, 1);
  assert.equal(untimed.timed, 0);
  assert.equal(untimed.label, 'no timed moves');
  assert.equal(untimed.detail, 'The reviewed games have no clock samples.');
  assert.equal(untimed.under30.accuracy, null, 'zero accuracy samples is not a percentage');

  const quiet = api.reportTimePressure([
    { result: 'loss', at: 1, review: { errors: 0, timePressure: { timed: 1, under30: { moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: null, accuracyMoves: 0 }, under15: { moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: null, accuracyMoves: 0 } } } }
  ]);
  assert.equal(quiet.label, 'no moves under 30 s');

  const one = api.reportTimePressure([
    { result: 'loss', at: 1, review: { errors: 1, timePressure: { timed: 1, under30: { moves: 1, errors: 1, blunders: 1, lost: 50, accuracy: 40, accuracyMoves: 1 }, under15: { moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: null, accuracyMoves: 0 } } } }
  ]);
  assert.match(one.detail, /1 graded move under 30 s \(1 error, 1 blunder\), 0 under 15 s\./);
  assert.deepEqual(api.reportTimePressure([{ result: 'win', review: { timePressure: { timed: 1 } } }]).under30.moves, 0);

  const rows = api.reportWorstGames([
    { result: 'win', at: 0, color: 'other', opening: '', review: { errors: 1 } },
    { result: 'loss', at: 10, color: 'black', opening: 'd4', review: { errors: 1, accuracy: null, pattern: null } }
  ], Infinity);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].color, 'black');
  assert.equal(rows[0].accuracy, null);
  assert.equal(rows[1].color, 'unknown');
  assert.equal(rows[1].opening, 'unknown');
  assert.equal(rows[0].pattern, '');

  const csv = api.reviewCsv([
    { result: 'win', at: 0, opening: 'a,b', review: { errors: 0 } },
    { result: 'win', at: -5, opening: 'say "hi"', review: { errors: 0, accuracy: 90, worst: null, pattern: null, timePressure: 'junk' } }
  ]);
  const lines = csv.split('\r\n');
  assert.equal(lines.length, 3);
  assert.match(lines[1], /^,win,,"a,b",,0,/, 'zero timestamp is empty and a comma is quoted');
  assert.match(lines[2], /^,win,,"say ""hi""",90,0,/, 'negative timestamp is empty and quotes are doubled');
  assert.equal(api.reviewCsv([{ result: 'win', review: 5 }]).split('\r\n').length, 1);
});
