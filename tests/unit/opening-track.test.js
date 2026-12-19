// Round 83: the opening name move by move, the rival accuracy stored with the
// review and the opening line the game followed. The bundled book now covers
// the common lines a club player meets; openingTrack names the line at every
// ply, says on which ply the game left the book, and openingAfterMove labels
// each graded move with the opening it belongs to while the game is in book.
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
  '{ openingBook, openingBookLabel, openingTrack, openingTrackLabel, openingAfterMove, gameReview, gameReport, readReview }'
);
const FRAGMENTS = [
  '10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '40-board.js',
  '45-overlay.js', '50-engine.js', '55-pace.js', '60-analysis.js', '62-report.js',
  '65-afk.js', '70-input.js', '80-panel.js', '90-boot.js'
];
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

test('the opening track names the line at every ply and says where the book ends', () => {
  const ruy = ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'];
  const at = (n) => api.openingTrack(ruy.slice(0, n));
  assert.equal(at(1).name, "King's Pawn");
  assert.equal(at(2).name, 'Open Game');
  assert.equal(at(3).name, "King's Knight");
  assert.equal(at(4).name, 'Open Game');
  assert.equal(at(5).name, 'Ruy Lopez');
  assert.deepEqual(at(6), { name: 'Ruy Lopez, Morphy Defense', book: true, plies: 6, atPly: 6, leftAt: 0 });
  assert.equal(api.openingTrackLabel(ruy), 'Ruy Lopez, Morphy Defense · book');
  // Seven plies are still a named line; eight plies leave the bundled book.
  const seven = ruy.concat('Ba4');
  assert.equal(api.openingTrack(seven).book, true);
  const eight = seven.concat('Nf6');
  assert.deepEqual(api.openingTrack(eight), {
    name: 'Ruy Lopez, Morphy Defense', book: false, plies: 8, atPly: 7, leftAt: 8
  });
  assert.equal(api.openingTrackLabel(eight), 'Ruy Lopez, Morphy Defense · left book at ply 8');
  // The old one-word label keeps its meaning.
  assert.equal(api.openingBookLabel(eight), 'Ruy Lopez, Morphy Defense · out of book');
});

test('the book covers the common club lines with verified names', () => {
  const name = (moves) => api.openingBook(moves).name;
  assert.equal(name(['e4', 'e5', 'Nc3']), 'Vienna Game');
  assert.equal(name(['e4', 'e5', 'Bc4']), "Bishop's Opening");
  assert.equal(name(['e4', 'e5', 'f4', 'exf4']), "King's Gambit Accepted");
  assert.equal(name(['e4', 'e5', 'Nf3', 'Nc6', 'Nc3', 'Nf6']), 'Four Knights Game');
  assert.equal(name(['e4', 'e5', 'Nf3', 'Nf6', 'Nxe5']), "Petrov's Defense");
  assert.equal(name(['e4', 'c5', 'c3']), 'Sicilian Defense, Alapin Variation');
  assert.equal(name(['e4', 'c5', 'Nf3', 'Nc6', 'Bb5']), 'Sicilian, Rossolimo Variation');
  assert.equal(name(['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6']), 'Sicilian, Najdorf Variation');
  assert.equal(name(['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'g6']), 'Sicilian, Dragon Variation');
  assert.equal(name(['e4', 'e6', 'd4', 'd5', 'Nc3', 'Bb4']), 'French Defense, Winawer Variation');
  assert.equal(name(['e4', 'c6', 'd4', 'd5', 'e5']), 'Caro-Kann Defense, Advance Variation');
  assert.equal(name(['e4', 'd5', 'exd5', 'Qxd5', 'Nc3']), 'Scandinavian Defense');
  assert.equal(name(['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3', 'e6']), 'Semi-Slav Defense');
  assert.equal(name(['d4', 'd5', 'Bf4']), 'London System');
  assert.equal(name(['d4', 'Nf6', 'Bg5']), 'Trompowsky Attack');
  assert.equal(name(['d4', 'Nf6', 'c4', 'e6', 'g3']), 'Catalan Opening');
  assert.equal(name(['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5']), 'Grünfeld Defense');
  assert.equal(name(['d4', 'Nf6', 'c4', 'c5', 'd5', 'e6']), 'Modern Benoni');
  assert.equal(name(['d4', 'Nf6', 'c4', 'e5']), 'Budapest Gambit');
  assert.equal(name(['Nf3', 'd5', 'g3']), "King's Indian Attack");
  assert.equal(name(['b3']), 'Nimzo-Larsen Attack');
  assert.equal(name(['f4']), "Bird's Opening");
  assert.equal(name(['c4', 'Nf6']), 'English Opening');
  // The lines the older tests pin are untouched.
  assert.equal(name(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']), 'Ruy Lopez');
  assert.equal(name(['e4', 'c5', 'Nf3', 'Nc6']), 'Sicilian, Open');
  assert.equal(name(['d4', 'd5', 'c4', 'e6']), "Queen's Gambit Declined");
});

test('openingAfterMove labels a graded move only while the line is in the book', () => {
  assert.equal(api.openingAfterMove(['e4']), "King's Pawn");
  assert.equal(api.openingAfterMove(['e4', 'c5', 'c3']), 'Sicilian Defense, Alapin Variation');
  assert.equal(api.openingAfterMove(['e4', 'c5', 'Nf3', 'Nc6', 'Bb5']), 'Sicilian, Rossolimo Variation');
  assert.equal(api.openingAfterMove(['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5']), 'Grünfeld Defense');
  // Out of book and unknown first moves get an empty label, never a stale name.
  assert.equal(api.openingAfterMove(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6']), '');
  assert.equal(api.openingAfterMove(['a3']), '');
  assert.equal(api.openingAfterMove([]), '');
  assert.equal(api.openingAfterMove(null), '');
});

test('the opening track treats unknown and empty input as missing, not as a line', () => {
  assert.deepEqual(api.openingTrack([]), { name: '', book: false, plies: 0, atPly: 0, leftAt: 0 });
  assert.equal(api.openingTrackLabel([]), '–');
  assert.deepEqual(api.openingTrack(['a3']), { name: 'unknown', book: false, plies: 1, atPly: 0, leftAt: 1 });
  assert.equal(api.openingTrackLabel(['a3']), 'unknown');
  assert.deepEqual(api.openingTrack(null), { name: '', book: false, plies: 0, atPly: 0, leftAt: 0 });
  assert.equal(api.openingTrackLabel(null), '–');
  // A check mark is not a different move: Bb5+ is Bb5.
  assert.equal(api.openingTrack(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5+', 'a6']).name, 'Ruy Lopez, Morphy Defense');
  assert.deepEqual(api.openingTrack(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5+', 'a6']).leftAt, 0);
});

test('gameReview keeps rival accuracy and the opening line, and storage refuses junk', () => {
  const log = [
    { ply: 1, side: 'w', san: 'e4', loss: 4, accuracy: 98, beforeCp: 20, afterCp: 25 },
    { ply: 3, side: 'w', san: 'Qh5', loss: 180, accuracy: 30, beforeCp: 18, afterCp: -140 }
  ];
  const review = api.gameReview(log, { oppAccuracy: [80, 90.4], opening: 'Ruy Lopez, Morphy Defense · book' });
  assert.equal(review.accuracy, 64);
  assert.equal(review.accuracyOpp, 85.2);
  assert.equal(review.opening, 'Ruy Lopez, Morphy Defense · book');
  // No samples or no options never invent a number or a line.
  const bare = api.gameReview(log);
  assert.equal(bare.accuracyOpp, null);
  assert.equal(bare.opening, '');
  const junk = api.gameReview(log, { oppAccuracy: ['x', null, 140, -5, 80, 55], opening: 42 });
  assert.equal(junk.accuracyOpp, 67.5, 'only real 0..100 samples count: junk and out-of-range rows are dropped');
  assert.equal(junk.opening, '');
  assert.equal(api.gameReview(log, null).accuracyOpp, null);

  const report = api.gameReport({
    result: 'win', moves: 30, myLosses: [4, 180], oppLosses: [10, 30, 20, 40, 60], moveLog: log,
    oppAccuracy: [70, 80], openingLine: 'Sicilian, Open · left book at ply 7', at: 1700000000000
  });
  assert.equal(report.review.accuracyOpp, 75);
  assert.equal(report.review.opening, 'Sicilian, Open · left book at ply 7');
  const stored = api.readReview(JSON.parse(JSON.stringify(report.review)));
  assert.equal(stored.accuracyOpp, 75);
  assert.equal(stored.opening, 'Sicilian, Open · left book at ply 7');
  // An older review without the new fields reads as missing; junk is refused.
  const old = api.readReview({ errors: 0, inaccuracy: 0, mistake: 0, blunder: 0, accuracy: 95 });
  assert.equal(old.accuracyOpp, null);
  assert.equal(old.opening, '');
  const bad = api.readReview({ errors: 0, inaccuracy: 0, mistake: 0, blunder: 0, accuracyOpp: 'x', opening: 7 });
  assert.equal(bad.accuracyOpp, null);
  assert.equal(bad.opening, '');
  const clamped = api.readReview({ errors: 0, inaccuracy: 0, mistake: 0, blunder: 0, accuracyOpp: 150.55, opening: '  King\'s Pawn · book  ' });
  assert.equal(clamped.accuracyOpp, 100);
  assert.equal(clamped.opening, "King's Pawn · book");
});

test('the panel paints the rival accuracy, the opening line and the opening per move', () => {
  const { api: booted, stop } = bootSource(FRAGMENTS.map(read).join('\n'));
  try {
    booted.state.autoPlay = false;
    const review = {
      errors: 1, inaccuracy: 0, mistake: 0, blunder: 1, accuracy: 64, accuracyOpp: 85.2,
      opening: 'Ruy Lopez, Morphy Defense · book',
      worst: { ply: 3, side: 'w', san: 'Qh5', loss: 180, label: 'blunder' },
      pattern: { key: 'phase:opening', label: 'opening', lens: 'phase', lost: 180, errors: 1, moves: 2 }
    };
    booted.panel.render({
      ...booted.statusView(),
      report: { result: 'loss', at: 2000, review },
      reportHistory: [{ result: 'loss', at: 2000, review }]
    });
    const el = booted.panel.el;
    assert.equal(el.reviewAccuracy.textContent, '64%');
    assert.equal(el.reviewAccuracyOpp.textContent, '85.2%');
    assert.match(el.reviewAccuracyOpp.title, /rival/);
    assert.equal(el.reviewOpening.textContent, 'Ruy Lopez, Morphy Defense · book');
    assert.match(el.reviewOpening.title, /Ruy Lopez, Morphy Defense/);

    // Older review without the fields: dashes, never a fake zero.
    booted.panel.render({
      ...booted.statusView(),
      report: { result: 'win', at: 3000, review: { errors: 0, inaccuracy: 0, mistake: 0, blunder: 0, accuracy: 95 } },
      reportHistory: []
    });
    assert.equal(el.reviewAccuracyOpp.textContent, '–');
    assert.equal(el.reviewOpening.textContent, '–');

    // Moves card: every graded move carries the opening it belongs to while in book.
    booted.panel.render({
      ...booted.statusView(),
      moveLog: [
        { ply: 1, side: 'w', san: 'e4', loss: 4, opening: "King's Pawn" },
        { ply: 2, side: 'b', san: 'c5', loss: null },
        { ply: 3, side: 'w', san: 'Nf3', loss: 12, opening: 'Sicilian Defense' }
      ]
    });
    const rows = [...el.moveLog.querySelectorAll('.mlrow')];
    assert.equal(rows.length, 3);
    assert.deepEqual(rows.map((row) => row.querySelector('.mop').textContent), ['Sicilian Defense', '', "King's Pawn"]);
    assert.match(rows[0].title, /Sicilian Defense/);
    assert.equal(rows[1].title, '', 'a row without an opening has no tooltip');
  } finally {
    stop();
  }
});

test('gradedMoveEntry stores the opening after the move and drops it out of book', () => {
  const { api: booted, stop } = bootSource(FRAGMENTS.map(read).join('\n'));
  try {
    const start = booted.Chess.parseFen(START);
    start.plyCount = 0;
    const first = booted.gradedMoveEntry(start, 'e2e4');
    assert.equal(first.san, 'e4');
    assert.equal(first.opening, "King's Pawn");
    // 1.e4 e5 2.Nf3 Nc6 3.Bb5 a6 4.Ba4 Nf6: after this black move the line is out of book.
    const played = booted.Chess.replaySanMoves(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6']);
    const ruy = { ...played.state, uciMoves: played.uciMoves, plyCount: 8 };
    const out = booted.gradedMoveEntry(ruy, 'e1g1');
    assert.equal(out.san, 'O-O');
    assert.equal('opening' in out, false, 'no stale opening name once the game left the book');
    // 1.d4 Nf6 2.c4 g6 3.Nc3 d5 is the Grünfeld.
    const reached = booted.Chess.replaySanMoves(['d4', 'Nf6', 'c4', 'g6', 'Nc3']);
    const grunfeld = { ...reached.state, uciMoves: reached.uciMoves, plyCount: 5 };
    assert.equal(booted.gradedMoveEntry(grunfeld, 'd7d5').opening, 'Grünfeld Defense');
  } finally {
    stop();
  }
});
