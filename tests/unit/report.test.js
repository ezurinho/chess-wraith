'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFragments } = require('./helpers');

const api = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '60-analysis.js', '62-report.js'],
  `{ gameReport, performanceFromAcpl, acplBand, pushReport, reportSummary, reportRatingPath, reportRatingPace, reportAcplSpread, reportLengthBuckets, reportCsv, pgnFromUci, pgnResultFor, reportStreak, reportBestWeekday, reportWorstWeekday, reportBestHour, reportWorstHour, filterReports, reportAfterLoss, reportWhenBehind, reportVsStronger, reportOppGap, reportOpeningRows, reportNextStudy, reportBestOpeningBySide, reportSideRows, reportFormLine, reportFormScore, readReport, reportKey, readReportHistory, reportHistoryKey, saveReportHistory, REPORT_MIN_SAMPLES, REPORT_HISTORY_LIMIT }`
);

test('when behind counts saves from a lost position and holds from a winning one', () => {
  const list = [
    { result: 'win', peakCp: -350 },   // saved from lost
    { result: 'draw', peakCp: -250 },  // half save
    { result: 'loss', peakCp: -400 },
    { result: 'win', peakCp: 320 },    // held from winning
    { result: 'loss', peakCp: 260 },   // slipped
    { result: 'draw', peakCp: 500 },   // half slip
    { result: 'win', peakCp: 0 },      // level: neither bucket
    { result: 'win' },                 // no engine score: left out
  ];
  const row = api.reportWhenBehind(list);
  assert.deepEqual(row.behind, { games: 3, wins: 1, draws: 1, losses: 1, saved: 1.5, score: 50 });
  assert.deepEqual(row.ahead, { games: 3, wins: 1, draws: 1, losses: 1, slipped: 1.5, hold: 50 });
  assert.equal(row.games, 6);
});

test('when behind stays empty on an empty or unscored history', () => {
  const row = api.reportWhenBehind([{ result: 'win' }, null, { result: 'loss', peakCp: 'x' }]);
  assert.deepEqual(row.behind, { games: 0, wins: 0, draws: 0, losses: 0, saved: 0, score: 0 });
  assert.deepEqual(row.ahead, { games: 0, wins: 0, draws: 0, losses: 0, slipped: 0, hold: 0 });
  assert.equal(row.games, 0);
  assert.equal(api.reportWhenBehind(null).games, 0);
});

test('the form score counts the same last-ten slice as the letters', () => {
  const games = [
    { result: 'win' }, { result: 'loss' }, { result: 'draw' },
    { result: 'win' }, { result: 'win' }
  ];
  assert.deepEqual(api.reportFormScore(games), { points: 3.5, games: 5 });
  assert.deepEqual(api.reportFormScore(games, 2), { points: 2, games: 2 });
  assert.equal(api.reportFormScore([]), null);
  assert.equal(api.reportFormScore([{ result: 'maybe' }, null]), null);
  const many = Array.from({ length: 14 }, (_, index) => ({ result: index % 2 ? 'loss' : 'win' }));
  assert.deepEqual(api.reportFormScore(many), { points: 5, games: 10 }, 'ten games, five wins');
});

test('the archive reports the current and best win streak', () => {
  const list = [
    { result: 'win' }, { result: 'win' }, { result: 'loss' },
    { result: 'win' }, { result: 'win' }, { result: 'win' }, { result: 'draw' }
  ];
  assert.deepEqual(api.reportStreak(list), { current: 0, best: 3, games: 7 });
  assert.deepEqual(api.reportStreak(list.slice(0, 2)), { current: 2, best: 2, games: 2 });
  assert.deepEqual(api.reportStreak([]), { current: 0, best: 0, games: 0 });
});

test('the score after a loss only counts the next game', () => {
  const list = [
    { result: 'win' }, { result: 'loss' }, { result: 'win' },
    { result: 'loss' }, { result: 'draw' }, { result: 'loss' }, { result: 'loss' }
  ];
  assert.deepEqual(api.reportAfterLoss(list), {
    games: 3, wins: 1, draws: 1, losses: 1, score: 50
  });
  assert.deepEqual(api.reportAfterLoss([{ result: 'loss' }]), {
    games: 0, wins: 0, draws: 0, losses: 0, score: 0
  });
  assert.deepEqual(api.reportAfterLoss(null), {
    games: 0, wins: 0, draws: 0, losses: 0, score: 0
  });
});

test('the archive finds the best local weekday and ignores empty days', () => {
  const monday = Date.UTC(2026, 0, 5, 12);
  const tuesday = Date.UTC(2026, 0, 6, 12);
  const list = [
    { result: 'win', at: monday },
    { result: 'draw', at: monday + 3600e3 },
    { result: 'win', at: tuesday },
    { result: 'loss', at: tuesday + 3600e3 },
    { result: 'win', at: NaN },
    { result: 'win', at: 0 }
  ];
  const best = api.reportBestWeekday(list);
  assert.ok(best);
  assert.equal(best.games, 2);
  assert.equal(best.score, 75);
  assert.equal(best.label, ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(monday).getDay()]);
  assert.equal(api.reportBestWeekday([]), null);
  assert.equal(api.reportBestWeekday(null), null);
  assert.equal(api.reportBestWeekday([
    null, {}, { result: 'win' }, { result: 'draw', at: NaN },
    { result: 'win', at: Infinity }, { result: 'loss', at: monday },
    { result: 'win', at: monday + 60e3 }, { result: 'draw', at: monday + 120e3 },
    { result: 'unknown', at: monday + 180e3 }
  ]).label, ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(monday).getDay()]);
});

test('worst weekday is the lowest scoring day in the same filter', () => {
  const monday = Date.UTC(2026, 0, 5, 12);
  const tuesday = Date.UTC(2026, 0, 6, 12);
  const list = [
    { result: 'win', at: monday },
    { result: 'win', at: monday + 3600e3 },
    { result: 'loss', at: tuesday },
    { result: 'loss', at: tuesday + 3600e3 },
    { result: 'win', at: 0 }
  ];
  const worst = api.reportWorstWeekday(list);
  assert.ok(worst);
  assert.equal(worst.games, 2);
  assert.equal(worst.score, 0);
  assert.equal(worst.label, ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(tuesday).getDay()]);
  // One day only: the same day is both the best and the worst.
  const single = api.reportWorstWeekday([{ result: 'draw', at: monday }]);
  assert.equal(single.score, 50);
  assert.equal(single.label, api.reportBestWeekday([{ result: 'draw', at: monday }]).label);
});

test('worst weekday stays empty with no dated games', () => {
  assert.equal(api.reportWorstWeekday([]), null);
  assert.equal(api.reportWorstWeekday(null), null);
  assert.equal(api.reportWorstWeekday([{ result: 'win', at: 0 }, { result: 'loss', at: NaN }, null]), null);
});

test('a game without a timestamp has no weekday and no hour', () => {
  // Stored rows use 0 for "no timestamp". It used to count as Thursday 1970
  // at 00:00 and could win the best weekday or the best hour.
  assert.equal(api.reportBestWeekday([{ result: 'win', at: 0 }]), null);
  assert.equal(api.reportBestHour([
    { result: 'win', at: 0 }, { result: 'win', at: 0 }
  ]), null);
  assert.equal(api.reportWorstHour([
    { result: 'loss', at: 0 }, { result: 'loss', at: 0 }
  ]), null);
});

test('an hour needs two games before it is the best or the worst', () => {
  const at = (hour, day) => new Date(2026, 0, day, hour, 0).getTime();
  // One win says nothing about 03:00: the old row called it a perfect hour.
  assert.equal(api.reportBestHour([{ result: 'win', at: at(3, 1) }]), null);
  assert.equal(api.reportWorstHour([{ result: 'win', at: at(3, 1) }]), null);
  const list = [
    { result: 'win', at: at(3, 1) },
    { result: 'win', at: at(20, 2) },
    { result: 'draw', at: at(20, 3) }
  ];
  assert.equal(api.reportBestHour(list).hour, 20);
  assert.equal(api.reportWorstHour(list).hour, 20);
});

test('the worst hour is the lowest score of the hours with a sample', () => {
  const at = (hour, day) => new Date(2026, 0, day, hour, 0).getTime();
  const list = [
    { result: 'win', at: at(9, 1) }, { result: 'win', at: at(9, 2) },
    { result: 'loss', at: at(21, 3) }, { result: 'loss', at: at(21, 4) },
    { result: 'draw', at: at(21, 5) }
  ];
  const worst = api.reportWorstHour(list);
  assert.equal(worst.hour, 21);
  assert.equal(worst.score, 17, 'two losses and a draw are a third of a point');
  assert.equal(worst.games, 3);
  assert.equal(api.reportBestHour(list).hour, 9);
});

// A stored result is one of three words. Any other string counted as a game
// with no win, draw or loss: the win rate fell with a row that never happened.
test('a stored result that is not win, loss or draw is not a game', () => {
  const rows = [{ result: 'aborted' }, { result: 'Win' }, { result: 'win' }];
  assert.equal(api.filterReports(rows, 'all', 'all').length, 2);
  const summary = api.reportSummary(rows);
  assert.equal(summary.games, 2, 'the unknown row is not in the denominator');
  assert.equal(summary.winRate, 100);
  assert.equal(api.reportStreak(rows).games, 2);
  assert.equal(api.gameReport({ result: 'resigned' }).result, '');
  assert.equal(api.gameReport({ result: 'Draw' }).result, 'draw');
});

test('a better game is a higher performance, monotonically', () => {
  const scores = [2, 5, 10, 20, 40, 80, 160].map((acpl) => api.performanceFromAcpl(acpl));
  for (let i = 1; i < scores.length; i += 1) {
    assert.ok(scores[i] <= scores[i - 1], `acpl ${i} must not rank above the one before`);
    if (i > 2) assert.ok(scores[i] < scores[i - 1], `acpl ${i} must rank below the one before`);
  }
  assert.ok(scores[0] <= 2850 && scores[scores.length - 1] >= 100);
  assert.equal(api.performanceFromAcpl(-1), null);
  assert.equal(api.performanceFromAcpl('nonsense'), null);
});

test('the performance curve is the inverse of the strength model', () => {
  for (const elo of [133, 800, 1320, 1800, 2400]) {
    const acpl = api.acplBand(elo);
    const back = api.performanceFromAcpl(acpl);
    assert.ok(Math.abs(back - elo) <= 40, `acplBand(${elo}) = ${acpl} came back as ${back}`);
  }
  assert.equal(api.performanceFromAcpl(293), 135, '293 cp is the 133 account the band describes');
});

test('four assessed moves are not an average', () => {
  const thin = api.gameReport({ result: 'win', moves: 9, myLosses: [10, 10, 10, 10], oppLosses: [20, 20, 20, 20], rating: 133 });
  assert.equal(api.REPORT_MIN_SAMPLES, 5);
  assert.equal(thin.myAcpl, null);
  assert.equal(thin.myPerf, null);
  assert.equal(thin.oppAcpl, null);
  assert.equal(thin.delta, null);
  assert.equal(thin.result, 'win');
  assert.equal(thin.moves, 9);
  assert.equal(thin.samples, 4);
});

test('the form line shows the last results, oldest to newest', () => {
  const list = Array.from({ length: 12 }, () => ({ result: 'win' }));
  list.push({ result: 'loss' }, { result: 'draw' });
  assert.equal(api.reportFormLine(list), 'W W W W W W W W L D');
  assert.equal(api.reportFormLine(list, 2), 'L D');
  assert.equal(api.reportFormLine([{ result: 'win' }, { result: 'nope' }]), 'W');
  assert.equal(api.reportFormLine([]), '');
  assert.equal(api.reportFormLine(null), '');
});

test('a replayed game exports as PGN with numbered SAN and a dated header', () => {
  const pgn = api.pgnFromUci(['e2e4', 'e7e5', 'g1f3'], {
    white: 'ezurinho', black: 'rival', at: Date.UTC(2026, 11, 13, 12, 0, 0)
  });
  assert.match(pgn, /^\[Event "Chess Wraith"\]\n/);
  assert.match(pgn, /\[Date "2026\.12\.13"\]/);
  assert.match(pgn, /\[White "ezurinho"\]/);
  assert.match(pgn, /\[Black "rival"\]/);
  assert.match(pgn, /\[Result "\*"\]\n\n1\. e4 e5 2\. Nf3 \*\n$/);
  // A mid-game board has no move list, and an illegal move is not a game.
  assert.equal(api.pgnFromUci([]), '');
  assert.equal(api.pgnFromUci(null), '');
  assert.equal(api.pgnFromUci(['e2e4', 'zzzz']), '');
});

test('only the finished game on the board labels the PGN result', () => {
  const now = 1_800_000_000_000;
  const report = { result: 'win', moves: 30, color: 'white', at: now - 60_000, rating: 1334 };
  const opts = { gameOver: true, moves: 30, color: 'white', now };
  assert.equal(api.pgnResultFor(report, opts), '1-0');
  assert.equal(api.pgnResultFor(report, { ...opts, gameOver: false }), '*', 'a live game has no verdict yet');
  assert.equal(api.pgnResultFor(null, opts), '*');
  assert.equal(api.pgnResultFor(report, { ...opts, moves: 28 }), '*', 'another game length is a stale card');
  assert.equal(api.pgnResultFor(report, { ...opts, color: 'black' }), '*', 'the stored side has to agree');
  assert.equal(api.pgnResultFor(report, { ...opts, now: now + 31 * 60 * 1000 }), '*', 'an old card is not this game');
  assert.equal(api.pgnResultFor({ ...report, result: 'WIN' }, opts), '1-0', 'stored case is normalized');
  assert.equal(api.pgnResultFor({ ...report, result: 'loss', color: 'black' }, { ...opts, color: 'black' }), '1-0', 'a black loss is a white win');
  assert.equal(api.pgnResultFor({ ...report, result: 'win', color: 'black' }, { ...opts, color: 'black' }), '0-1');
  assert.equal(api.pgnResultFor({ ...report, result: 'loss', color: 'white' }, opts), '0-1');
  assert.equal(api.pgnResultFor({ ...report, result: 'draw' }, opts), '1/2-1/2');
  assert.equal(api.pgnResultFor({ ...report, result: 'maybe' }, opts), '*');
});

test('the PGN carries the known result and the account rating', () => {
  const pgn = api.pgnFromUci(['e2e4', 'e7e5'], {
    white: 'ezurinho', black: 'rival', result: '1-0', whiteElo: '1334', blackElo: 0
  });
  assert.match(pgn, /\[Result "1-0"\]/);
  assert.match(pgn, /\[WhiteElo "1334"\]/);
  assert.doesNotMatch(pgn, /\[BlackElo/);
  assert.match(pgn, /1\. e4 e5 1-0\n$/);
  assert.equal(api.pgnFromUci(['e2e4'], { whiteElo: 'x' }).includes('WhiteElo'), false);
});

test('the stats CSV keeps one row per game and leaves missing samples empty', () => {
  // A corrupt timestamp must not make the whole export throw.

  const csv = api.reportCsv([
    { result: 'win', color: 'black', opening: 'Sicilian', moves: 32, myAcpl: 12, oppAcpl: 30, myPerf: 1800, oppPerf: 1200, rating: 133, oppRating: 1240, delta: 1667, samples: 10, at: 1700000000000 },
    { result: 'loss', moves: null, myAcpl: null, oppAcpl: 40, myPerf: null, oppPerf: null, rating: null, delta: null, samples: 0, at: 0 },
    { result: '' }
  ]);
  const lines = csv.split('\r\n');
  assert.equal(lines[0], 'at,result,color,opening,moves,my_acpl,opp_acpl,my_perf,opp_perf,rating,delta,samples,opp_rating,blunders,accuracy,peak_cp,time_class');
  assert.equal(lines.length, 3);
  assert.equal(lines[1], '2023-11-14T22:13:20.000Z,win,black,Sicilian,32,12,30,1800,1200,133,1667,10,1240,,,,');
  assert.deepEqual(lines[2].split(','), ['', 'loss', '', '', '', '', '40', '', '', '', '', '0', '', '', '', '', '']);
  assert.equal(api.reportCsv([]), lines[0]);
  assert.equal(api.reportCsv([{ result: 'win', at: 1e20 }]).split('\r\n')[1].startsWith(',win,'), true);
  assert.equal(api.reportCsv([{ result: 'win', at: Infinity }]).split('\r\n')[1].startsWith(',win,'), true);
});

test('the report averages both sides and measures the gap to the account', () => {
  const report = api.gameReport({
    result: 'draw',
    moves: 48,
    myLosses: [4, 8, 12, 16, 20],
    oppLosses: [30, 30, 30, 30, 30, 30],
    rating: 133,
    at: 1700000000000
  });
  assert.equal(report.myAcpl, 12);
  assert.equal(report.oppAcpl, 30);
  assert.ok(report.myPerf > report.oppPerf);
  assert.equal(report.delta, report.myPerf - 133);
  assert.equal(report.rating, 133);
  assert.equal(report.at, 1700000000000);
});

test('losses are clamped, junk is dropped and a missing rating means no delta', () => {
  const report = api.gameReport({
    result: 'loss',
    moves: 30,
    myLosses: [0, -5, 5000, '12', NaN, null, 8, 30],
    oppLosses: 'not a list',
    rating: 0
  });
  assert.equal(report.samples, 5, 'a null, a negative and a NaN are not samples');
  assert.equal(report.myAcpl, 130, 'and a 5000 cp loss is clamped to the 600 ceiling: (0+600+12+8+30)/5');
  assert.equal(report.oppAcpl, null);
  assert.equal(report.rating, null);
  assert.equal(report.delta, null);
});

test('an empty report is still a valid shape', () => {
  const report = api.gameReport();
  assert.equal(report.result, '');
  assert.equal(report.moves, null);
  assert.equal(report.myAcpl, null);
  assert.equal(report.samples, 0);
  assert.ok(report.at > 0);

  // The writer follows the same rule as the reader: a boolean or a list is not
  // a count, and a clock that is not a number falls back to now.
  const junk = api.gameReport({ moves: true, rating: [], at: true });
  assert.equal(junk.moves, null);
  assert.equal(junk.rating, null);
  assert.ok(junk.at > 0);
});

test('the history keeps twenty games and does not double a result', () => {
  let list = [];
  for (let i = 0; i < 25; i += 1) list = api.pushReport(list, { result: 'win', at: 1000 + i, moves: 30 });
  assert.equal(api.REPORT_HISTORY_LIMIT, 20);
  assert.equal(list.length, 20);
  assert.equal(list[0].at, 1005, 'the oldest five fell off');
  const again = api.pushReport(list, list[list.length - 1]);
  assert.equal(again.length, 20, 'the same game scanned twice is still one game');
  assert.equal(api.pushReport(list, null).length, 20);
  assert.equal(api.pushReport(list, { result: '' }).length, 20);
});

test('the summary averages only the games that have a number', () => {
  const list = [
    { result: 'win', myAcpl: 10, oppAcpl: 20, myPerf: 2400, at: 1 },
    { result: 'loss', myAcpl: 30, oppAcpl: null, myPerf: null, at: 2 },
    { result: 'win', myAcpl: null, oppAcpl: 40, myPerf: null, at: 3 },
    { result: 'draw', myAcpl: 20, oppAcpl: 30, myPerf: 2000, at: 4 }
  ];
  const sum = api.reportSummary(list);
  assert.equal(sum.games, 4);
  assert.equal(sum.wins, 2);
  assert.equal(sum.losses, 1);
  assert.equal(sum.draws, 1);
  assert.equal(sum.winRate, 50);
  assert.equal(sum.acpl, 20, '(10+30+20)/3, the missing sample is not a zero');
  assert.equal(sum.oppAcpl, 30, '(20+40+30)/3');
  assert.equal(sum.perf, 2200, '(2400+2000)/2');
  assert.equal(sum.best, 10);
  assert.equal(sum.avgMoves, null, 'no game recorded a move count');
  assert.equal(sum.form.length, 4);
  const empty = api.reportSummary([]);
  assert.equal(empty.games, 0);
  assert.equal(empty.winRate, null);
  assert.equal(empty.acpl, null);
  assert.equal(empty.perf, null);
  assert.equal(empty.best, null);
  assert.equal(empty.avgMoves, null);
  assert.equal(empty.form.length, 0);
  assert.equal(sum.score, 63, 'a draw is half a point: (2 + 0.5) / 4');
  assert.equal(empty.score, null);
});

test('the spread puts games in fixed loss bands and keeps the middle half', () => {
  const spread = api.reportAcplSpread([
    { result: 'win', myAcpl: 10 },
    { result: 'loss', myAcpl: 30 },
    { result: 'draw', myAcpl: 50 },
    { result: 'win', myAcpl: 70 },
    { result: 'loss', myAcpl: 90 },
    { result: 'win', myAcpl: 130 }
  ]);
  assert.equal(spread.games, 6);
  assert.deepEqual(spread.bins.map((bin) => bin.label), ['0–19', '20–39', '40–59', '60–79', '80–99', '100+']);
  assert.deepEqual(spread.bins.map((bin) => bin.count), [1, 1, 1, 1, 1, 1]);
  assert.equal(spread.median, 60);
  assert.equal(spread.p25, 30);
  assert.equal(spread.p75, 70);
  assert.equal(spread.peak.label, '0–19');
  assert.equal(spread.max, 1);
});

test('the spread drops a missing loss and does not invent a median', () => {
  const spread = api.reportAcplSpread([
    { result: 'win', myAcpl: 20 },
    { result: 'loss', myAcpl: null },
    { result: 'draw', myAcpl: '80' },
    { result: 'win' },
    { result: 'loss', myAcpl: -4 }
  ]);
  assert.equal(spread.games, 1, 'a null, a string and a negative are not samples');
  assert.equal(spread.median, 20);
  assert.equal(spread.peak.label, '20–39');
  const empty = api.reportAcplSpread([]);
  assert.equal(empty.games, 0);
  assert.equal(empty.median, null);
  assert.equal(empty.peak, null);
  assert.equal(empty.bins.every((bin) => bin.count === 0), true);
  const top = api.reportAcplSpread([
    { result: 'loss', myAcpl: 100 },
    { result: 'loss', myAcpl: 250 },
    { result: 'loss', myAcpl: 120 }
  ]);
  assert.equal(top.bins[5].count, 3, '100 and worse share the open band');
});

test('the rating path keeps valid games and reports start, peak and change', () => {
  const path = api.reportRatingPath([
    { result: 'win', rating: 1200 },
    { result: 'loss', rating: 1195 },
    { result: 'win', rating: '1210' },
    { result: 'draw', rating: 0 },
    { result: 'win', rating: -2 },
    { result: 'loss', rating: null },
    { result: 'win', rating: 1225 },
    { result: 'draw', rating: 1220 }
  ]);
  assert.equal(path.games, 5);
  assert.equal(path.start, 1200);
  assert.equal(path.end, 1220);
  assert.equal(path.change, 20);
  assert.equal(path.peak, 1225);
  assert.equal(path.peakIndex, 3);
  assert.deepEqual(api.reportRatingPath([]), {
    points: [], games: 0, start: null, end: null, change: null, peak: null, peakIndex: -1
  });
  assert.equal(api.reportRatingPath(null).games, 0);
});

test('the rating pace reads the newest rated games and the next 25 point mark', () => {
  const pace = api.reportRatingPace([
    { result: 'loss', rating: 1140 },
    { result: 'loss', rating: 1195 },
    { result: 'win', rating: 1200 },
    { result: 'win', rating: 1210 },
    { result: 'draw', rating: 1215 },
    { result: 'win', rating: 1225 }
  ]);
  assert.equal(pace.games, 6);
  assert.equal(pace.samples, 5, 'the pace reads the newest five, not the whole archive');
  assert.equal(pace.from, 1195);
  assert.equal(pace.to, 1225);
  assert.equal(pace.slope, 7.5);
  assert.equal(pace.direction, 'up');
  assert.equal(pace.target, 1250, 'a rating on the mark looks at the next mark');
  assert.equal(pace.toTarget, 25);
  assert.equal(pace.gamesToTarget, 4, '25 points at 7.5 a game is four more games');
  assert.equal(api.reportRatingPace([{ result: 'win', rating: 1200 }, { result: 'win', rating: 1210 }]).slope, null);
  const flat = api.reportRatingPace([
    { result: 'win', rating: 1200 }, { result: 'draw', rating: 1200 }, { result: 'loss', rating: 1200 }
  ]);
  assert.equal(flat.direction, 'flat');
  assert.equal(flat.gamesToTarget, null);
  const down = api.reportRatingPace([
    { result: 'win', rating: 1225 }, { result: 'loss', rating: 1215 }, { result: 'loss', rating: 1210 }, { result: 'loss', rating: 1200 }
  ]);
  assert.equal(down.direction, 'down');
  assert.equal(down.slope, -8.3);
  assert.equal(down.target, 1225);
  assert.equal(down.gamesToTarget, null);
});

test('the report shows whether the recent games lose fewer centipawns', () => {
  const list = [
    { result: 'loss', myAcpl: 90 }, { result: 'loss', myAcpl: 80 },
    { result: 'win', myAcpl: 40 }, { result: 'draw', myAcpl: 30 }
  ];
  assert.equal(api.reportSummary(list).trend, 50);
  assert.equal(api.reportSummary(list.slice(0, 2)).trend, null);
});

// `Number('')` is 0, and a stored empty string would have been read as a
// perfect game (0 ACPL, like 2850). The file's own rule is that a missing
// sample stays missing; this checks the read path follows it too.
test('a blank stored sample stays missing instead of becoming zero', () => {
  const store = new Map();
  const previous = global.localStorage;
  global.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key)
  };
  try {
    store.set(api.reportKey('someone'), JSON.stringify({
      result: 'win', moves: 31, myAcpl: '', oppAcpl: '   ', myPerf: '',
      oppPerf: null, rating: 133, delta: '', samples: 0, at: 1700000000000
    }));
    const report = api.readReport('someone');
    assert.ok(report, 'the report is still readable');
    assert.equal(report.myAcpl, null);
    assert.equal(report.oppAcpl, null);
    assert.equal(report.myPerf, null);
    assert.equal(report.oppPerf, null);
    assert.equal(report.delta, null);
    assert.equal(report.rating, 133);
    assert.equal(report.moves, 31);
  } finally {
    global.localStorage = previous;
  }
});

// The rest of the read rule: a field that is not there, a field that is not a
// number, and a numeric string that should still count.
test('a stored sample is read only when it is a number', () => {
  const store = new Map();
  const previous = global.localStorage;
  global.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key)
  };
  const read = (value) => {
    store.set(api.reportKey('probe'), value);
    return api.readReport('probe');
  };
  try {
    const missing = read(JSON.stringify({ result: 'win', moves: 20, samples: 1 }));
    assert.equal(missing.myAcpl, null, 'a field that was never stored is not zero');
    assert.equal(missing.oppAcpl, null);
    assert.equal(missing.rating, null);
    assert.equal(missing.delta, null);

    const junk = read(JSON.stringify({
      result: 'loss', moves: 20, myAcpl: 'nonsense', oppAcpl: {}, myPerf: true, oppPerf: [], rating: 'x', samples: 1
    }));
    assert.equal(junk.myAcpl, null, 'a word is not an ACPL');
    assert.equal(junk.oppAcpl, null, 'an object is not an ACPL');
    assert.equal(junk.myPerf, null, 'a boolean is not a performance');
    assert.equal(junk.oppPerf, null, 'a list is not a performance');
    assert.equal(junk.rating, null);

    const numbers = read(JSON.stringify({
      result: 'draw', moves: '40', myAcpl: '18.4', oppAcpl: 22, myPerf: 1750, oppPerf: '1600', rating: '133', delta: -40, samples: '3'
    }));
    assert.equal(numbers.myAcpl, 18, 'a numeric string rounds like a number');
    assert.equal(numbers.oppAcpl, 22);
    assert.equal(numbers.oppPerf, 1600);
    assert.equal(numbers.rating, 133);
    assert.equal(numbers.delta, -40, 'a negative delta survives');
    assert.equal(numbers.moves, 40);
    assert.equal(numbers.samples, 3);

    store.set(api.reportKey('probe'), JSON.stringify({ result: 'aborted', moves: 20 }));
    assert.equal(api.readReport('probe'), null, 'an unknown result is not a report');

    const counters = read(JSON.stringify({
      result: 'win', moves: true, rating: [], samples: true, at: {}, myAcpl: 10
    }));
    assert.equal(counters.moves, null, 'a boolean is not a move count');
    assert.equal(counters.rating, null, 'a list is not a rating');
    assert.equal(counters.samples, 0, 'a boolean does not add samples');
    assert.equal(counters.at, 0, 'an object is not a timestamp');
  } finally {
    global.localStorage = previous;
  }
});

// The history is a second reader of the same shape, and it kept the old
// `Number(value)` rule after `readReport` was fixed: a blank ACPL came back as
// 0, so a stored night averaged as a string of perfect games.
test('a stored history follows the same numeric rule as a report', () => {
  const store = new Map();
  const previous = global.localStorage;
  global.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key)
  };
  try {
    store.set(api.reportHistoryKey('someone'), JSON.stringify([
      { result: 'win', moves: 30, myAcpl: '', oppAcpl: '   ', myPerf: true, oppPerf: [], rating: 133, delta: '', samples: true, at: 1700000000000 },
      { result: 'loss', moves: '40', myAcpl: '18.4', oppAcpl: 22, myPerf: 1750, rating: '133', samples: '3', at: '1700000000000' },
      { result: 'aborted', moves: 12, at: 1700000000000 }
    ]));
    const list = api.readReportHistory('someone');
    assert.equal(list.length, 2, 'an unknown result is not a stored game');
    assert.equal(list[0].myAcpl, null, 'a blank stored sample is not a perfect game');
    assert.equal(list[0].oppAcpl, null);
    assert.equal(list[0].myPerf, null, 'a boolean is not a performance');
    assert.equal(list[0].oppPerf, null, 'a list is not a performance');
    assert.equal(list[0].delta, null);
    assert.equal(list[0].samples, 0, 'a boolean does not add samples');
    assert.equal(list[0].moves, 30);
    assert.equal(list[0].rating, 133);
    assert.equal(list[1].myAcpl, 18, 'a numeric string rounds like a number');
    assert.equal(list[1].moves, 40);
    assert.equal(list[1].rating, 133);
    assert.equal(list[1].samples, 3);
    const summary = api.reportSummary(list);
    assert.equal(summary.acpl, 18, 'only the numeric sample is averaged');
    assert.equal(summary.perf, 1750);
    assert.match(api.reportHistoryKey(null), /:anonymous$/, 'a missing account has one key');
    store.set(api.reportHistoryKey('someone'), '{"games":[]}');
    assert.deepEqual(api.readReportHistory('someone'), [], 'an object is not a history');
    store.set(api.reportHistoryKey('someone'), 'not json');
    assert.deepEqual(api.readReportHistory('someone'), [], 'broken JSON is an empty history');
    api.saveReportHistory('someone', []);
    assert.equal(store.has(api.reportHistoryKey('someone')), false, 'an empty list clears the key');
  } finally {
    global.localStorage = previous;
  }
});

test('a boolean or a list is not a loss sample', () => {
  // `Number(true)` is 1 and `Number([])` is 0: accepting them turns a garbage
  // list into a perfect game, the same trap the stored-report reader avoids.
  assert.equal(api.performanceFromAcpl(true), null);
  assert.equal(api.performanceFromAcpl([]), null);
  const report = api.gameReport({
    result: 'win',
    moves: 30,
    myLosses: [true, true, true, true, true],
    oppLosses: [[], [], [], [], []]
  });
  assert.equal(report.myAcpl, null, 'a boolean is not a centipawn loss');
  assert.equal(report.myPerf, null);
  assert.equal(report.oppAcpl, null);
  assert.equal(report.oppPerf, null);
});

test('a stored result that looks like a formula is exported as text', () => {
  // The export is made to be opened in a spreadsheet, where a leading `=` is a
  // formula. The reader accepts any short result string, so the writer must
  // neutralise it. A normal result is unchanged.
  const csv = api.reportCsv([
    { result: '=1+1', at: 1_700_000_000_000 },
    { result: '+cmd', at: 1_700_000_001_000 },
    { result: '-cmd', at: 1_700_000_002_000 },
    { result: '@SUM(A1)', at: 1_700_000_003_000 },
    { result: '\t=1+1', at: 1_700_000_004_000 },
    { result: 'loss', at: 1_700_000_005_000 }
  ]);
  const rows = csv.split('\r\n');
  assert.equal(rows[1].split(',')[1], "'=1+1");
  assert.equal(rows[2].split(',')[1], "'+cmd");
  assert.equal(rows[3].split(',')[1], "'-cmd");
  assert.equal(rows[4].split(',')[1], "'@SUM(A1)");
  assert.equal(rows[5].split(',')[1], "'\t=1+1");
  assert.equal(rows[6].split(',')[1], 'loss');
  const blank = api.reportCsv([{ result: 'draw' }]).split('\r\n')[1].split(',');
  assert.equal(blank[0], '', 'a missing timestamp is empty, not 1970');
  assert.equal(blank[2], '', 'a missing color is empty');
  assert.equal(blank[3], '', 'a missing opening is empty');
  assert.equal(blank[4], '', 'a missing count is empty, not zero');
  assert.match(api.reportCsv(null), /^at,result,color,opening,moves,my_acpl/, 'a missing list still exports the header');
});

test('the opening leaks list puts the largest loss per move first', () => {
  const rows = api.reportOpeningRows([
    { result: 'win', opening: 'c4', myAcpl: 18 },
    { result: 'loss', opening: 'e4', myAcpl: 96 },
    { result: 'draw', opening: 'd4', myAcpl: null },
    { result: 'loss', opening: 'e4', myAcpl: 84 }
  ]);
  assert.deepEqual(rows.map((row) => row.opening), ['e4', 'c4', 'd4']);
  assert.equal(rows[0].acpl, 90);
  assert.equal(rows[2].acpl, null, 'a missing sample stays last, not at zero');
});

test('the opening table groups games, wins and loss per move', () => {
  const rows = api.reportOpeningRows([
    { result: 'win', opening: 'e4', myAcpl: 40 },
    { result: 'loss', opening: 'e4', myAcpl: 80 },
    { result: 'draw', opening: 'd4', myAcpl: null },
    { result: 'win', opening: 'unknown', myAcpl: 20 }
  ]);
  assert.deepEqual(rows, [
    { opening: 'e4', games: 2, wins: 1, draws: 0, losses: 1, winRate: 50, score: 50, acpl: 60, accuracy: null, accuracyGames: 0, lastAt: 0 },
    { opening: 'd4', games: 1, wins: 0, draws: 1, losses: 0, winRate: 0, score: 50, acpl: null, accuracy: null, accuracyGames: 0, lastAt: 0 }
  ]);
  assert.deepEqual(api.reportOpeningRows([]), []);
});

test('an opening row averages review accuracy and skips games without one', () => {
  const rows = api.reportOpeningRows([
    { result: 'win', opening: 'e4', review: { accuracy: 92 } },
    { result: 'loss', opening: 'e4', review: { accuracy: 58 } },
    { result: 'win', opening: 'e4', review: null },
    { result: 'win', opening: 'd4', review: { accuracy: 80 } },
    { result: 'draw', opening: 'd4', review: { accuracy: 85 } },
    { result: 'win', opening: 'c4', review: { accuracy: 120 } },
    { result: 'win', opening: 'c4', review: { accuracy: -5 } }
  ]);
  const by = Object.fromEntries(rows.map((row) => [row.opening, row]));
  assert.equal(by.e4.accuracy, 75, 'mean of 92 and 58; the game with no review stays out');
  assert.equal(by.e4.accuracyGames, 2);
  assert.equal(by.d4.accuracy, 82.5, 'one decimal on the mean');
  assert.equal(by.d4.accuracyGames, 2);
  assert.equal(by.c4.accuracy, null, 'out-of-range accuracy is not a sample');
  assert.equal(by.c4.accuracyGames, 0);
});

test('an opening row dates its newest game and ignores a missing time', () => {
  const rows = api.reportOpeningRows([
    { result: 'win', opening: 'e4', at: 1_700_000_000_000 },
    { result: 'loss', opening: 'e4', at: 1_700_000_900_000 },
    { result: 'win', opening: 'c4', at: NaN },
    { result: 'loss', opening: 'd4', at: 0 }
  ]);
  assert.equal(rows.find((row) => row.opening === 'e4').lastAt, 1_700_000_900_000);
  assert.equal(rows.find((row) => row.opening === 'c4').lastAt, 0, 'NaN is not a time');
  assert.equal(rows.find((row) => row.opening === 'd4').lastAt, 0, 'zero is the stored missing time');
});
test('the next study target is the worst opening with two games', () => {
  const list = [
    { result: 'loss', opening: 'e4', myAcpl: 90 },
    { result: 'loss', opening: 'e4', myAcpl: 70 },
    { result: 'win', opening: 'd4', myAcpl: 20 },
    { result: 'loss', opening: 'd4', myAcpl: 30 },
    { result: 'loss', opening: 'c4', myAcpl: 200 }
  ];
  const next = api.reportNextStudy(list);
  assert.equal(next.opening, 'e4', 'one c4 game is not a pattern');
  assert.equal(next.acpl, 80);
  assert.equal(next.games, 2);
  assert.equal(api.reportNextStudy([...list, { result: 'loss', opening: 'c4', myAcpl: 150 }]).opening, 'c4');
  assert.equal(api.reportNextStudy([{ result: 'loss', opening: 'e4', myAcpl: 99 }]), null);
  assert.equal(api.reportNextStudy([{ result: 'loss', opening: 'unknown', myAcpl: 99 }]), null);
  assert.equal(api.reportNextStudy([]), null);
});

test('the best opening is chosen inside each colour', () => {
  const best = api.reportBestOpeningBySide([
    { result: 'win', color: 'white', opening: 'e4' },
    { result: 'loss', color: 'white', opening: 'e4' },
    { result: 'win', color: 'white', opening: 'd4' },
    { result: 'win', color: 'black', opening: 'c5' },
    { result: 'loss', color: 'black', opening: 'e5' }
  ]);
  assert.equal(best.white.opening, 'd4', 'white keeps the line with the best score');
  assert.equal(best.white.score, 100);
  assert.equal(best.black.opening, 'c5');
  assert.equal(best.black.score, 100);
  assert.deepEqual(api.reportBestOpeningBySide([]), { white: null, black: null });
  assert.deepEqual(
    api.reportBestOpeningBySide([{ result: 'win', color: 'white', opening: 'unknown' }]),
    { white: null, black: null },
    'an unknown label is not an opening'
  );
});

test('the side table counts a draw as half a point on each side', () => {
  const rows = api.reportSideRows([
    { result: 'win', color: 'white' },
    { result: 'loss', color: 'white' },
    { result: 'draw', color: 'black' },
    { result: 'win', color: 'black' },
    { result: 'win', color: 'unknown' }
  ]);
  assert.deepEqual(rows, [
    { color: 'white', games: 2, wins: 1, draws: 0, losses: 1, score: 50, acpl: null, accuracy: null },
    { color: 'black', games: 2, wins: 1, draws: 1, losses: 0, score: 75, acpl: null, accuracy: null }
  ]);
  const sides = api.reportSideRows([
    { result: 'win', color: 'white', myAcpl: 30, review: { accuracy: 88.2 } },
    { result: 'loss', color: 'white', myAcpl: 50, review: { accuracy: 71.4 } },
    { result: 'win', color: 'black' }
  ]);
  assert.equal(sides[0].acpl, 40, 'white mean loss per move');
  assert.equal(sides[0].accuracy, 79.8, 'white mean review accuracy');
  assert.equal(sides[1].acpl, null, 'a side without engine scores keeps null');
  assert.equal(sides[1].accuracy, null, 'a side without reviews keeps null');
  assert.deepEqual(api.reportSideRows([]), [], 'an empty archive has no side rows');
  assert.deepEqual(api.reportSideRows([{ result: 'draw', color: 'white' }]), [
    { color: 'white', games: 1, wins: 0, draws: 1, losses: 0, score: 50, acpl: null, accuracy: null }
  ], 'a side with no games is not a row');
});

test('the opening score counts a draw as half a point and sorts the best first', () => {
  const rows = api.reportOpeningRows([
    { result: 'loss', opening: 'e4', myAcpl: 40 },
    { result: 'loss', opening: 'e4', myAcpl: 50 },
    { result: 'win', opening: 'd4', myAcpl: 70 },
    { result: 'draw', opening: 'd4', myAcpl: 60 },
    { result: 'win', opening: 'c4', myAcpl: 80 }
  ], 'score');
  assert.deepEqual(rows.map((row) => [row.opening, row.score]), [['c4', 100], ['d4', 75], ['e4', 0]]);
  assert.deepEqual(
    { wins: rows[1].wins, draws: rows[1].draws, losses: rows[1].losses },
    { wins: 1, draws: 1, losses: 0 }
  );
});

test('the length card groups full moves and counts a draw as half a point', () => {
  const data = api.reportLengthBuckets([
    { result: 'win', moves: 38 },
    { result: 'loss', moves: 39 },
    { result: 'draw', moves: 40 },
    { result: 'win', moves: 120 },
    { result: 'win', moves: 0 },
    { result: 'win' },
    { result: 'win', moves: 'x' }
  ]);
  assert.equal(data.games, 4, 'a game without a move count is not a sample');
  assert.deepEqual(data.rows.map((row) => [row.label, row.games, row.score]), [
    ['under 20', 1, 100],
    ['20–39', 2, 25],
    ['40+', 1, 100]
  ]);
  assert.equal(data.best.label, 'under 20');
  assert.equal(data.max, 2);
  const empty = api.reportLengthBuckets(null);
  assert.equal(empty.games, 0);
  assert.equal(empty.best, null);
  assert.equal(empty.max, 0);
  assert.deepEqual(empty.rows.map((row) => row.games), [0, 0, 0]);
});

test('the pace reuses the rating path that was already built', () => {
  const list = [
    { result: 'win', rating: 1200 },
    { result: 'loss', rating: 1210 },
    { result: 'win', rating: 1225 },
    { result: 'draw', rating: 1230 }
  ];
  const path = api.reportRatingPath(list);
  assert.deepEqual(api.reportRatingPace(list, 5, path), api.reportRatingPace(list));
  assert.equal(api.reportRatingPace(list, 5, path).slope, 10);
});

test('vs stronger splits the record by opponent rating and skips missing ratings', () => {
  const list = [
    { result: 'win', rating: 1200, oppRating: 1300 },   // stronger: win
    { result: 'loss', rating: 1200, oppRating: 1250 },  // stronger: loss
    { result: 'draw', rating: 1200, oppRating: 1400 },  // stronger: half
    { result: 'win', rating: 1200, oppRating: 1100 },   // weaker: win
    { result: 'win', rating: 1200, oppRating: 1200 },   // equal: neither
    { result: 'win', rating: 1200 },                    // no opponent rating: out
    { result: 'loss', oppRating: 1300 },                // no own rating: out
  ];
  const row = api.reportVsStronger(list);
  assert.deepEqual(row.stronger, { games: 3, wins: 1, draws: 1, losses: 1, score: 50 });
  assert.deepEqual(row.weaker, { games: 1, wins: 1, draws: 0, losses: 0, score: 100 });
  assert.equal(row.games, 4);
});

test('vs stronger stays empty with no rated games', () => {
  const row = api.reportVsStronger([{ result: 'win' }, null, { result: 'loss', rating: 'x', oppRating: 'y' }]);
  assert.deepEqual(row.stronger, { games: 0, wins: 0, draws: 0, losses: 0, score: 0 });
  assert.deepEqual(row.weaker, { games: 0, wins: 0, draws: 0, losses: 0, score: 0 });
  assert.equal(row.games, 0);
  assert.equal(api.reportVsStronger(null).games, 0);
});

test('rated gap averages opponent rating minus own rating over rated games', () => {
  const list = [
    { result: 'win', rating: 1200, oppRating: 1300 },   // +100
    { result: 'loss', rating: 1200, oppRating: 1250 },  // +50
    { result: 'draw', rating: 1200, oppRating: 1400 },  // +200
    { result: 'win', rating: 1200, oppRating: 1100 },   // -100
    { result: 'win', rating: 1200, oppRating: 1200 },   // even
    { result: 'win', rating: 1200 },                    // no opponent rating: out
    { result: 'loss', oppRating: 1300 },                // no own rating: out
  ];
  const row = api.reportOppGap(list);
  assert.equal(row.games, 5);
  assert.equal(row.average, 50);
  assert.equal(row.stronger, 3);
  assert.equal(row.weaker, 1);
  assert.equal(row.even, 1);
  assert.equal(row.label, '+50 avg · 5 games');
  assert.match(row.detail, /3 stronger · 1 even · 1 weaker opponent\./);
});

test('rated gap stays empty with no rated games', () => {
  const row = api.reportOppGap([{ result: 'win' }, null, { result: 'loss', rating: 'x', oppRating: 'y' }]);
  assert.equal(row.games, 0);
  assert.equal(row.average, null);
  assert.equal(row.label, 'no rated games');
  assert.equal(api.reportOppGap(null).games, 0);
  const even = api.reportOppGap([{ result: 'win', rating: 1200, oppRating: 1200 }]);
  assert.equal(even.average, 0);
  assert.equal(even.label, '0 avg · 1 game');
});
