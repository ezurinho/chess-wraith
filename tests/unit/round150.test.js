// Round 150: the endgame profile card reads the endgame type stored on each
// review, the punishing card reads how often the next move kept an opponent
// blunder, and the mates card counts missed mates and mates allowed from the
// stored reasons. Older reviews without the new reads stay out.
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
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const QUEEN_FEN = '4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1';
const ROOK_FEN = '4k3/8/8/8/8/8/4R3/4K3 w - - 0 1';
const BISHOP_FEN = '4k3/8/8/8/8/8/4B3/4K3 w - - 0 1';
const KNIGHT_FEN = '4k3/8/8/8/8/8/4N3/4K3 w - - 0 1';
const PAWN_FEN = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
const BARE_KINGS_FEN = '4k3/8/8/8/8/8/8/4K3 w - - 0 1';

const report = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '55-pace.js', '60-analysis.js', '62-report.js'],
  '{ reportEndgames, reportPunish, reportMates, mateCounts, gameReport, readReview, gameReview, endgameTypeFromFen, reviewCsv }'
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

test('endgameTypeFromFen names the endgame by the biggest piece left', () => {
  assert.equal(report.endgameTypeFromFen(QUEEN_FEN), 'queen');
  assert.equal(report.endgameTypeFromFen(ROOK_FEN), 'rook');
  assert.equal(report.endgameTypeFromFen(BISHOP_FEN), 'bishop');
  assert.equal(report.endgameTypeFromFen(KNIGHT_FEN), 'knight');
  assert.equal(report.endgameTypeFromFen(PAWN_FEN), 'pawn');
  // The biggest piece left names the ending.
  assert.equal(report.endgameTypeFromFen('4k3/8/8/8/8/8/4R3/4QK2 w - - 0 1'), 'queen');
  assert.equal(report.endgameTypeFromFen('4k3/8/8/8/8/8/4B3/4RK2 w - - 0 1'), 'rook');
  assert.equal(report.endgameTypeFromFen('4k3/8/8/8/8/8/4N3/4BK2 w - - 0 1'), 'bishop');
  assert.equal(report.endgameTypeFromFen('4k3/8/8/8/8/8/4P3/4NK2 w - - 0 1'), 'knight');
  // More than ten men is not an endgame yet; no men is not a type.
  assert.equal(report.endgameTypeFromFen(START_FEN), '');
  assert.equal(report.endgameTypeFromFen('4k3/8/8/8/8/8/PPPPPPPP/R3K3 w - - 0 1'), '');
  assert.equal(report.endgameTypeFromFen(BARE_KINGS_FEN), '');
  assert.equal(report.endgameTypeFromFen(''), '');
  assert.equal(report.endgameTypeFromFen(null), '');
  assert.equal(report.endgameTypeFromFen(42), '');
});

test('gameReview stores the endgame type and the punishing counts', () => {
  // The first endgame entry names the type; a later endgame position does not
  // replace it.
  const log = [
    { ply: 1, side: 'w', san: 'e4', loss: 5, phase: 'opening', fen: START_FEN },
    { ply: 31, side: 'w', san: 'Kf1', loss: 10, phase: 'endgame', fen: ROOK_FEN },
    { ply: 33, side: 'w', san: 'Kf2', loss: 10, phase: 'endgame', fen: QUEEN_FEN }
  ];
  assert.deepEqual(report.gameReview(log).endgame, { type: 'rook' });
  // The final board is used when the log has no endgame entry.
  assert.deepEqual(
    report.gameReview([{ ply: 1, side: 'w', san: 'e4', loss: 5, phase: 'opening', fen: START_FEN }], { finalFen: PAWN_FEN }).endgame,
    { type: 'pawn' }
  );
  assert.equal(report.gameReview([{ ply: 1, side: 'w', san: 'e4', loss: 5, phase: 'opening', fen: START_FEN }], { finalFen: START_FEN }).endgame, null);
  assert.equal(report.gameReview([{ ply: 1, side: 'w', san: 'e4', loss: 5, phase: 'opening', fen: START_FEN }], { finalFen: 'junk' }).endgame, null);
  assert.equal(report.gameReview([{ ply: 1, side: 'w', san: 'e4', loss: 5, phase: 'opening', fen: START_FEN }]).endgame, null);
  // An endgame entry without a usable FEN falls through to the final board.
  assert.deepEqual(
    report.gameReview([{ ply: 31, side: 'w', san: 'Kf1', loss: 10, phase: 'endgame', fen: 'junk' }], { finalFen: KNIGHT_FEN }).endgame,
    { type: 'knight' }
  );
  // A phase-less entry falls back to opening or middle, never endgame.
  assert.equal(report.gameReview([{ ply: 20, side: 'w', san: 'Kf1', loss: 10, fen: ROOK_FEN }]).endgame, null);
  // An entry without a ply still names the endgame when its phase says so.
  assert.deepEqual(
    report.gameReview([{ side: 'w', san: 'Kf1', loss: 10, phase: 'endgame', fen: BISHOP_FEN }]).endgame,
    { type: 'bishop' }
  );
  // A bare-kings board is not an endgame type.
  assert.equal(report.gameReview([{ ply: 31, side: 'w', san: 'Kf1', loss: 10, phase: 'endgame', fen: BARE_KINGS_FEN }]).endgame, null);
  assert.equal(report.gameReview([]).endgame, null);
  assert.equal(report.gameReview(null).endgame, null);

  const punishLog = [
    { ply: 1, side: 'w', san: 'e4', loss: 5, oppLoss: 150 },
    { ply: 3, side: 'w', san: 'Nf3', loss: 30, oppLoss: 200 },
    { ply: 5, side: 'w', san: 'Bc4', loss: 70, oppLoss: 120 },
    { ply: 7, side: 'w', san: 'Qh5', loss: 220, oppLoss: 300 },
    { ply: 9, side: 'w', san: 'Qxf7', loss: null, oppLoss: 110 },
    { ply: 11, side: 'w', san: 'a3', loss: 5, oppLoss: 99 },
    { ply: 13, side: 'w', san: 'a4', loss: 5, oppLoss: '150' },
    { ply: 15, side: 'w', san: 'a5', loss: 5, oppLoss: true },
    null,
    'x'
  ];
  const review = report.gameReview(punishLog);
  assert.deepEqual(review.punish, { chances: 5, punished: 2, gaveBack: 1 });
  assert.deepEqual(report.gameReview([]).punish, { chances: 0, punished: 0, gaveBack: 0 });
  assert.deepEqual(report.gameReview(null).punish, { chances: 0, punished: 0, gaveBack: 0 });
});

test('readReview keeps a valid endgame and punishing read and drops junk', () => {
  const base = { errors: 1, mistake: 1 };
  for (const type of ['queen', 'rook', 'bishop', 'knight', 'pawn']) {
    assert.deepEqual(report.readReview({ ...base, endgame: { type } }).endgame, { type });
  }
  assert.equal(report.readReview({ ...base, endgame: { type: 'weird' } }).endgame, null);
  assert.equal(report.readReview({ ...base, endgame: 'rook' }).endgame, null);
  assert.equal(report.readReview({ ...base, endgame: [] }).endgame, null);
  assert.equal(report.readReview(base).endgame, null, 'an older review has no endgame read');

  assert.deepEqual(report.readReview({ ...base, punish: { chances: 3, punished: 2, gaveBack: 1 } }).punish, { chances: 3, punished: 2, gaveBack: 1 });
  assert.deepEqual(report.readReview({ ...base, punish: { chances: 2 } }).punish, { chances: 2, punished: 0, gaveBack: 0 });
  assert.deepEqual(report.readReview({ ...base, punish: { punished: 1 } }).punish, { chances: 0, punished: 1, gaveBack: 0 });
  assert.deepEqual(report.readReview({ ...base, punish: { gaveBack: 1 } }).punish, { chances: 0, punished: 0, gaveBack: 1 });
  assert.equal(report.readReview({ ...base, punish: { chances: 'x' } }).punish, null);
  assert.equal(report.readReview({ ...base, punish: {} }).punish, null);
  assert.equal(report.readReview({ ...base, punish: 'x' }).punish, null);
  assert.equal(report.readReview({ ...base, punish: [] }).punish, null);
  assert.equal(report.readReview(base).punish, null, 'an older review has no punishing read');

  // gameReport passes the final board and the move log through to the review.
  const built = report.gameReport({
    result: 'win', at: 1000, myLosses: [10, 10, 10, 10, 10],
    moveLog: [{ ply: 1, side: 'w', san: 'e4', loss: 5, phase: 'opening', fen: START_FEN, oppLoss: 150 }],
    finalFen: PAWN_FEN
  });
  assert.deepEqual(built.review.endgame, { type: 'pawn' });
  assert.deepEqual(built.review.punish, { chances: 1, punished: 1, gaveBack: 0 });
});

test('reportEndgames counts games and scores by endgame type', () => {
  const games = [
    game(1000, 'win', { review: { errors: 1, accuracy: 80, endgame: { type: 'rook' } } }),
    game(2000, 'draw', { review: { errors: 1, accuracy: 80, endgame: { type: 'rook' } } }),
    game(3000, 'loss', { review: { errors: 1, accuracy: 70, endgame: { type: 'rook' } } }),
    game(4000, 'win', { review: { errors: 1, accuracy: 80, endgame: { type: 'pawn' } } }),
    game(5000, 'win', { review: { errors: 1, accuracy: 80, endgame: { type: 'pawn' } } }),
    game(6000, 'loss', { review: { errors: 1, accuracy: 70, endgame: { type: 'queen' } } }),
    game(7000, 'win', { review: { errors: 1, endgame: { type: 'weird' } } }),
    game(8000, 'win', { review: { errors: 1, endgame: null } }),
    game(9000, 'win', { review: { errors: 1, endgame: 'rook' } }),
    game(10000, 'win', { review: null }),
    game(11000, 'win', { review: { errors: 1 } })
  ];
  const all = report.reportEndgames(games);
  assert.equal(all.games, 6, 'reviews without a valid endgame read stay out');
  assert.equal(all.score, 58);
  assert.equal(all.label, '6 endgames · 58% score');
  assert.deepEqual(all.rows.map((row) => [row.key, row.games, row.score]), [
    ['queen', 1, 0], ['rook', 3, 50], ['bishop', 0, null], ['knight', 0, null], ['pawn', 2, 100]
  ]);
  assert.equal(all.best.key, 'pawn');
  assert.equal(all.best.score, 100);
  assert.equal(all.worst.key, 'rook');
  assert.equal(all.worst.score, 50);
  assert.equal(all.detail, 'You reached 6 endgames: 1 queen, 3 rook, 2 pawn. Best: Pawn 100% (2 games).');

  // One game: singular wording and no best or worst (two games are needed).
  const one = report.reportEndgames([games[0]]);
  assert.equal(one.games, 1);
  assert.equal(one.score, 100);
  assert.equal(one.label, '1 endgame · 100% score');
  assert.equal(one.best, null);
  assert.equal(one.worst, null);
  assert.equal(one.detail, 'You reached 1 endgame: 1 rook.');

  // Two types with one game each: no best or worst yet.
  const pair = report.reportEndgames([games[0], games[3]]);
  assert.equal(pair.best, null);
  assert.equal(pair.worst, null);

  // Equal scores: the type order breaks the tie, and the paint keeps both plain.
  const tied = report.reportEndgames([
    game(1000, 'win', { review: { endgame: { type: 'rook' } } }),
    game(2000, 'loss', { review: { endgame: { type: 'rook' } } }),
    game(3000, 'win', { review: { endgame: { type: 'pawn' } } }),
    game(4000, 'loss', { review: { endgame: { type: 'pawn' } } })
  ]);
  assert.equal(tied.best.key, 'rook');
  assert.equal(tied.worst.key, 'pawn');
  assert.equal(tied.best.score, 50);
  assert.equal(tied.worst.score, 50);

  for (const empty of [report.reportEndgames([]), report.reportEndgames(null), report.reportEndgames([null, {}, { result: 'loss' }])]) {
    assert.equal(empty.games, 0);
    assert.equal(empty.score, null);
    assert.equal(empty.best, null);
    assert.equal(empty.worst, null);
    assert.equal(empty.label, 'no endgames yet');
    assert.equal(empty.detail, 'Finish a reviewed game that reaches an endgame to see your endgame profile.');
    assert.equal(empty.rows.length, 5);
    assert.ok(empty.rows.every((row) => row.games === 0 && row.score === null));
  }
});

test('reportPunish and reportMates count blunders and mate reasons', () => {
  const punishGames = [
    game(1000, 'win', { review: { errors: 1, punish: { chances: 2, punished: 1, gaveBack: 1 } } }),
    game(2000, 'win', { review: { errors: 1, punish: { chances: 1, punished: 1, gaveBack: 0 } } }),
    game(3000, 'loss', { review: { errors: 1, punish: { chances: 0, punished: 0, gaveBack: 0 } } }),
    game(4000, 'win', { review: { errors: 1 } }),
    game(5000, 'win', { review: { errors: 1, punish: null } }),
    game(6000, 'win', { review: { errors: 1, punish: 'x' } }),
    game(7000, 'win', { review: { errors: 1, punish: { chances: 'x' } } }),
    game(8000, 'win', { review: null })
  ];
  const punish = report.reportPunish(punishGames);
  assert.equal(punish.games, 3);
  assert.equal(punish.chances, 3);
  assert.equal(punish.punished, 2);
  assert.equal(punish.gaveBack, 1);
  assert.equal(punish.share, 67);
  assert.equal(punish.label, '67% punished · 3 chances');
  assert.equal(punish.detail, 'You punished 2 of 3 opponent blunders and gave back 1.');

  const oneChance = report.reportPunish([game(1000, 'win', { review: { punish: { chances: 1, punished: 1, gaveBack: 0 } } })]);
  assert.equal(oneChance.share, 100);
  assert.equal(oneChance.label, '100% punished · 1 chance');
  assert.equal(oneChance.detail, 'You punished 1 of 1 opponent blunder.');

  const noChance = report.reportPunish([game(1000, 'win', { review: { punish: { chances: 0, punished: 0, gaveBack: 0 } } })]);
  assert.equal(noChance.games, 1);
  assert.equal(noChance.chances, 0);
  assert.equal(noChance.share, null);
  assert.equal(noChance.label, 'no opponent blunders yet');
  assert.equal(noChance.detail, 'When the opponent blunders, your next move is checked here.');

  // A partial stored read keeps the counts it has and reads the rest as zero.
  const partial = report.reportPunish([
    game(1000, 'win', { review: { punish: { chances: 2 } } }),
    game(2000, 'win', { review: { punish: { punished: 1 } } }),
    game(3000, 'win', { review: { punish: { gaveBack: 1 } } })
  ]);
  assert.equal(partial.games, 3);
  assert.equal(partial.chances, 2);
  assert.equal(partial.punished, 1);
  assert.equal(partial.gaveBack, 1);
  assert.equal(partial.share, 50);

  for (const empty of [report.reportPunish([]), report.reportPunish(null), report.reportPunish([null, {}, { result: 'loss' }, { result: 'loss', review: { punish: null } }, { result: 'loss', review: { punish: 'x' } }, { result: 'loss', review: { punish: { chances: 'x' } } }])]) {
    assert.equal(empty.games, 0);
    assert.equal(empty.chances, 0);
    assert.equal(empty.share, null);
    assert.equal(empty.label, 'no opponent blunders yet');
  }

  assert.deepEqual(report.mateCounts(null), { missed: 0, allowed: 0, mateInOne: 0 });
  assert.deepEqual(report.mateCounts('x'), { missed: 0, allowed: 0, mateInOne: 0 });
  assert.deepEqual(report.mateCounts([null, 'x', { why: 5 }, { why: '' }, { why: 'misses mate in 2' }]), { missed: 1, allowed: 0, mateInOne: 0 });

  const mateGames = [
    game(1000, 'win', { review: { errors: 2, flagged: [{ why: 'misses mate' }, { why: 'allows mate in 1' }] } }),
    game(2000, 'draw', { review: { errors: 1, flagged: [{ why: 'misses mate in 3' }] } }),
    game(3000, 'loss', { review: { errors: 1, flagged: [{ why: 'misses mate in 1' }] } }),
    game(4000, 'loss', { review: { errors: 1, flagged: [{ why: 'leaves the knight on f6 hanging' }] } }),
    game(5000, 'loss', { review: { errors: 1, flagged: [{ why: '' }, null, 'x'] } }),
    game(6000, 'loss', { review: { errors: 1, flagged: null } }),
    game(7000, 'loss', { review: { errors: 1 } }),
    game(8000, 'loss', { review: null })
  ];
  const mates = report.reportMates(mateGames);
  assert.equal(mates.games, 3);
  assert.equal(mates.missed, 3);
  assert.equal(mates.allowed, 1);
  assert.equal(mates.mateInOne, 2);
  assert.equal(mates.total, 4);
  assert.equal(mates.label, '3 missed · 1 allowed');
  assert.equal(mates.detail, 'From stored reasons: you missed 3 mates and allowed 1 mate in 1 in 3 reviewed games.');

  const oneAllowed = report.reportMates([game(1000, 'loss', { review: { flagged: [{ why: 'allows mate in 1' }] } })]);
  assert.equal(oneAllowed.games, 1);
  assert.equal(oneAllowed.missed, 0);
  assert.equal(oneAllowed.allowed, 1);
  assert.equal(oneAllowed.mateInOne, 0);
  assert.equal(oneAllowed.label, '0 missed · 1 allowed');
  assert.equal(oneAllowed.detail, 'From stored reasons: you missed 0 mates and allowed 1 mate in 1 in 1 reviewed game.');

  const oneMissed = report.reportMates([game(1000, 'win', { review: { flagged: [{ why: 'misses mate' }] } })]);
  assert.equal(oneMissed.games, 1);
  assert.equal(oneMissed.missed, 1);
  assert.equal(oneMissed.allowed, 0);
  assert.equal(oneMissed.mateInOne, 1);
  assert.equal(oneMissed.label, '1 missed · 0 allowed');
  assert.equal(oneMissed.detail, 'From stored reasons: you missed 1 mate and allowed 0 mates in 1 in 1 reviewed game.');

  for (const empty of [report.reportMates([]), report.reportMates(null), report.reportMates([null, {}, { result: 'loss' }, { result: 'loss', review: { flagged: [] } }])]) {
    assert.equal(empty.games, 0);
    assert.equal(empty.total, 0);
    assert.equal(empty.label, 'no mate chances yet');
    assert.equal(empty.detail, 'A flagged move with a mate reason shows up here.');
  }

  // The review CSV carries the new reads at the end of each row.
  const csv = report.reviewCsv([
    game(1000, 'win', { review: {
      errors: 2, accuracy: 80, endgame: { type: 'rook' }, punish: { chances: 2, punished: 1, gaveBack: 1 },
      flagged: [{ why: 'misses mate' }, { why: 'allows mate in 1' }]
    } }),
    game(2000, 'loss', { review: { errors: 1, accuracy: 60 } }),
    game(3000, 'draw', { review: { errors: 1, accuracy: 70, endgame: {}, punish: {} } })
  ]);
  const lines = csv.split('\r\n');
  assert.match(lines[0], /,endgame,punish_chances,punish_punished,punish_gave_back,mates_missed,mates_allowed$/);
  const first = lines[1].split(',');
  assert.deepEqual(first.slice(-6), ['rook', '2', '1', '1', '1', '1']);
  const second = lines[2].split(',');
  assert.deepEqual(second.slice(-6), ['', '', '', '', '0', '0']);
  const third = lines[3].split(',');
  assert.deepEqual(third.slice(-6), ['', '', '', '', '0', '0']);
});

test('gradedMoveEntry keeps the opponent blunder loss for the punishing read', () => {
  const { api, stop } = boot();
  try {
    const snap = api.Chess.parseFen(START_FEN);
    snap.fen = START_FEN;
    snap.plyCount = 0;
    api.state.lossRecordedFen = snap.fen;
    api.state.oppCpLosses = [150];
    assert.equal(api.gradedMoveEntry(snap, 'e2e4').oppLoss, 150);
    api.state.oppCpLosses = [150, 220];
    assert.equal(api.gradedMoveEntry(snap, 'e2e4').oppLoss, 220, 'the newest opponent loss is the one that counts');
    api.state.oppCpLosses = [99];
    assert.equal(api.gradedMoveEntry(snap, 'e2e4').oppLoss, undefined, 'a small loss is not a blunder');
    api.state.oppCpLosses = [150];
    api.state.lossRecordedFen = 'other';
    assert.equal(api.gradedMoveEntry(snap, 'e2e4').oppLoss, undefined, 'a stale FEN is not this move chance');
    api.state.lossRecordedFen = snap.fen;
    api.state.oppCpLosses = [];
    assert.equal(api.gradedMoveEntry(snap, 'e2e4').oppLoss, undefined);
    api.state.oppCpLosses = ['x'];
    assert.equal(api.gradedMoveEntry(snap, 'e2e4').oppLoss, undefined, 'a junk loss is not a blunder');
    assert.equal(api.gradedMoveEntry(null, 'e2e4').oppLoss, undefined);
    assert.equal(api.gradedMoveEntry({}, 'e2e4').oppLoss, undefined, 'a snapshot without a FEN has no chance');

    // A landed move keeps the chance on the log row.
    api.state.oppCpLosses = [180];
    api.state.lossRecordedFen = snap.fen;
    api.settleLandedMove(null, snap, { cpLoss: 10, beforeCp: null }, 'e2e4');
    assert.equal(api.state.moveLog[0].oppLoss, 180);
  } finally {
    stop();
  }
});

test('the panel boots with the endgame, punishing and mates cards', () => {
  const { api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    api.state.autoPlay = false;
    api.state.thinking = true;
    api.panel.setTab('stats', false);
    const el = api.panel.el;

    // No games: honest empty states on all three cards.
    api.refreshPanel();
    assert.equal(el.endgameSamples.textContent, 'reviewed games');
    assert.equal(el.endgameSummary.textContent, '–');
    for (const node of [el.endgameQueen, el.endgameRook, el.endgameBishop, el.endgameKnight, el.endgamePawn]) {
      assert.equal(node.textContent, '–');
      assert.equal(node.className, '');
    }
    assert.equal(el.punishSamples.textContent, 'opponent blunders');
    assert.equal(el.punishSummary.textContent, '–');
    assert.equal(el.punishSummary.className, '');
    assert.equal(el.punishChances.textContent, '–');
    assert.equal(el.punishDone.textContent, '–');
    assert.equal(el.punishBack.textContent, '–');
    assert.equal(el.mateSamples.textContent, 'from your reviews');
    assert.equal(el.mateSummary.textContent, '–');
    assert.equal(el.mateSummary.className, '');
    assert.equal(el.mateMissed.textContent, '–');
    assert.equal(el.mateAllowed.textContent, '–');
    assert.equal(el.mateOne.textContent, '–');

    const games = [
      game(1000, 'win', { review: { errors: 1, accuracy: 80, endgame: { type: 'rook' }, punish: { chances: 2, punished: 1, gaveBack: 1 }, flagged: [{ why: 'misses mate' }, { why: 'allows mate in 1' }] } }),
      game(2000, 'draw', { review: { errors: 1, accuracy: 70, endgame: { type: 'rook' }, punish: { chances: 1, punished: 1, gaveBack: 0 }, flagged: [{ why: 'misses mate in 3' }] } }),
      game(3000, 'loss', { review: { errors: 2, accuracy: 60, endgame: { type: 'pawn' }, punish: { chances: 0, punished: 0, gaveBack: 0 }, flagged: [{ why: 'leaves the knight on f6 hanging' }] } }),
      game(4000, 'win', { review: { errors: 1, accuracy: 80, endgame: { type: 'pawn' }, punish: { chances: 1, punished: 0, gaveBack: 0 }, flagged: [] } }),
      game(5000, 'win', { review: { errors: 1, accuracy: 80 } }),
      game(6000, 'loss', { review: { errors: 1, accuracy: 60, endgame: { type: 'queen' } } }),
      game(7000, 'draw', { review: { errors: 1, accuracy: 70, endgame: { type: 'bishop' } } }),
      game(8000, 'win', { review: { errors: 1, accuracy: 80, endgame: { type: 'knight' } } })
    ];
    api.state.reportHistory = games;
    api.refreshPanel();
    assert.equal(el.endgameSamples.textContent, '7 reviewed');
    assert.equal(el.endgameSummary.textContent, '57% score');
    assert.equal(el.endgameSummary.title, 'You reached 7 endgames: 1 queen, 2 rook, 1 bishop, 1 knight, 2 pawn. Best: Rook 75% (2 games).');
    assert.equal(el.endgameQueen.textContent, '1 · 0%');
    assert.equal(el.endgameQueen.className, '');
    assert.equal(el.endgameRook.textContent, '2 · 75%');
    assert.equal(el.endgameRook.className, 'good');
    assert.equal(el.endgameBishop.textContent, '1 · 50%');
    assert.equal(el.endgameKnight.textContent, '1 · 100%');
    assert.equal(el.endgamePawn.textContent, '2 · 50%');
    assert.equal(el.endgamePawn.className, 'bad');
    assert.equal(el.punishSamples.textContent, '4 reviewed');
    assert.equal(el.punishSummary.textContent, '50% punished');
    assert.equal(el.punishSummary.className, '');
    assert.equal(el.punishSummary.title, 'You punished 2 of 4 opponent blunders and gave back 1.');
    assert.equal(el.punishChances.textContent, '4');
    assert.equal(el.punishDone.textContent, '2 of 4');
    assert.equal(el.punishBack.textContent, '1');
    assert.equal(el.mateSamples.textContent, '2 reviewed');
    assert.equal(el.mateSummary.textContent, '2 missed · 1 allowed');
    assert.equal(el.mateSummary.className, 'bad');
    assert.equal(el.mateSummary.title, 'From stored reasons: you missed 2 mates and allowed 1 mate in 1 in 2 reviewed games.');
    assert.equal(el.mateMissed.textContent, '2');
    assert.equal(el.mateAllowed.textContent, '1');
    assert.equal(el.mateOne.textContent, '1');

    // The Stats memo keeps all three reports for the same archive and filter.
    const first = api.panel.statsMemo;
    assert.ok(first && first.values.has('endgames'), 'the memo keeps the endgame profile');
    assert.ok(first.values.has('punish'), 'the memo keeps the punishing read');
    assert.ok(first.values.has('mates'), 'the memo keeps the mate counts');
    api.refreshPanel();
    assert.equal(api.panel.statsMemo, first, 'a repaint on the same archive reuses the memo');

    // A high punishing share is good; a low one is bad.
    api.state.reportHistory = [games[1]];
    api.refreshPanel();
    assert.equal(el.punishSummary.textContent, '100% punished');
    assert.equal(el.punishSummary.className, 'good');
    assert.equal(el.endgameSummary.textContent, '50% score');
    assert.equal(el.endgameRook.className, '', 'one game is not enough to color a type');
    api.state.reportHistory = [games[3]];
    api.refreshPanel();
    assert.equal(el.punishSummary.textContent, '0% punished');
    assert.equal(el.punishSummary.className, 'bad');
    assert.equal(el.mateSummary.textContent, '–');
    assert.equal(el.mateSummary.className, '');

    // Equal scores in two types: no good or bad color.
    api.state.reportHistory = [
      game(1000, 'win', { review: { endgame: { type: 'rook' } } }),
      game(2000, 'loss', { review: { endgame: { type: 'rook' } } }),
      game(3000, 'win', { review: { endgame: { type: 'pawn' } } }),
      game(4000, 'loss', { review: { endgame: { type: 'pawn' } } })
    ];
    api.refreshPanel();
    assert.equal(el.endgameRook.textContent, '2 · 50%');
    assert.equal(el.endgameRook.className, '');
    assert.equal(el.endgamePawn.textContent, '2 · 50%');
    assert.equal(el.endgamePawn.className, '');

    // A side filter with no games clears all three cards.
    api.state.reportHistory = games;
    el.statsColor.value = 'black';
    api.refreshPanel();
    assert.equal(el.endgameSamples.textContent, 'reviewed games');
    assert.equal(el.endgameSummary.textContent, '–');
    assert.equal(el.punishSamples.textContent, 'opponent blunders');
    assert.equal(el.punishSummary.textContent, '–');
    assert.equal(el.mateSamples.textContent, 'from your reviews');
    assert.equal(el.mateSummary.textContent, '–');
    el.statsColor.value = 'all';
    api.refreshPanel();
    assert.equal(el.endgameSummary.textContent, '57% score');
    assert.equal(el.punishSummary.textContent, '50% punished');
    assert.equal(el.mateSummary.textContent, '2 missed · 1 allowed');
  } finally {
    stop();
  }
});

test('the source, bundle and stylesheet carry the round 150 pieces', () => {
  const bundle = fs.readFileSync(path.join(ROOT, 'chess-wraith.user.js'), 'utf8');
  const markup = read('81-panel-html.js');
  const panel = read('82-panel.js');
  const reportSrc = read('62-report.js');
  const utils = read('20-utils.js');
  const playSrc = read('95-play.js');
  const scanSrc = read('96-scan.js');
  for (const piece of ['data-el="endgameSamples"', 'data-el="endgameSummary"', 'data-el="endgameQueen"', 'data-el="endgameRook"', 'data-el="endgameBishop"', 'data-el="endgameKnight"', 'data-el="endgamePawn"', 'data-el="punishSamples"', 'data-el="punishSummary"', 'data-el="punishChances"', 'data-el="punishDone"', 'data-el="punishBack"', 'data-el="mateSamples"', 'data-el="mateSummary"', 'data-el="mateMissed"', 'data-el="mateAllowed"', 'data-el="mateOne"', 'Punishing', 'Endgames', 'Mates']) {
    assert.ok(markup.includes(piece), `markup missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['function reportEndgames(', 'function reportPunish(', 'function reportMates(', 'function mateCounts(', 'finalFen: o.finalFen', 'endgame', 'punish']) {
    assert.ok(reportSrc.includes(piece), `report missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['function endgameTypeFromFen(', 'const ENDGAME_TYPES', 'const ENDGAME_LABELS', 'endgameTypeFromFen(endgameFen)', 'oppLoss']) {
    assert.ok(utils.includes(piece), `utils missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['entry.oppLoss']) {
    assert.ok(playSrc.includes(piece), `play missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['finalFen: snapshot.fen']) {
    assert.ok(scanSrc.includes(piece), `scan missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['paintEndgames(data)', 'paintPunish(data)', 'paintMates(data)', "read('endgames'", "read('punish'", "read('mates'", 'reportEndgames(filtered)', 'reportPunish(filtered)', 'reportMates(filtered)']) {
    assert.ok(panel.includes(piece), `panel missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
});
