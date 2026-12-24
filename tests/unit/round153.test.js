// Round 153: the book exit card reads where the stored opening lines leave
// the offline book and what leaving costs, and the tricky moves card counts
// the good moves the opponent answered with a blunder. Older reports without
// a line or a tricky read stay out.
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
  '{ reportBookExit, reportTricky, trickyMoves, moveLogSummary, gameReview, gameReport, readReview, openingTrack, openingBookNext, BOOK_EXIT_PLIES, BOOK_EXIT_ROWS }'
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

test('reportBookExit reads where stored lines leave the offline book', () => {
  const games = [
    game(1000, 'win', { line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'] }),
    game(2000, 'loss', { line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6'] }),
    game(3000, 'draw', { line: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6', 'Be3'] }),
    game(4000, 'win', { line: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5'] }),
    game(5000, 'loss', { opening: 'a3', line: ['a3', 'e5'] }),
    game(6000, 'win', { line: ['e4', 'e5'] }),
    game(7000, 'win', { line: [] }),
    game(8000, 'win'),
    game(9000, 'win', { line: ['e4', 'e5', 'Qh9'] })
  ];
  const out = report.reportBookExit(games);
  assert.equal(out.games, 7, 'only games with a stored line count');
  assert.equal(out.avgInBook, 4.6, '32 plies in book over 7 games');
  assert.equal(out.leftGames, 5);
  assert.equal(out.avgExit, 6, '29 exit plies over 5 games rounds to 6');
  assert.deepEqual(out.deep, { games: 4, score: 63 }, 'six or more plies in book: 2W 1D 1L');
  assert.deepEqual(out.early, { games: 2, score: 50 }, 'left before six plies in book: 1W 1L');
  assert.deepEqual(out.earliest, { opening: 'a3', ply: 1, san: 'a3' });
  assert.deepEqual(out.last, { opening: 'Open Game', ply: 3, san: 'Qh9', book: ['Nf3', 'f4', 'Nc3', 'Bc4'] });
  assert.equal(out.label, '7 games · avg 4.6 plies in book');
  assert.equal(out.detail, 'Stayed 6+ plies in book: 4 games (63% score). Left early: 2 games (50% score). Earliest exit: a3 at ply 1.');
  assert.deepEqual(out.rows, [
    { opening: 'a3', left: 1, avgExit: 1, score: 0 },
    { opening: 'Open Game', left: 1, avgExit: 3, score: 100 },
    { opening: 'Italian Game, Giuoco Piano', left: 1, avgExit: 7, score: 0 },
    { opening: "Queen's Gambit Declined", left: 1, avgExit: 7, score: 100 },
    { opening: 'Sicilian, Najdorf Variation', left: 1, avgExit: 11, score: 50 }
  ], 'more exits first, then the earlier exit, then the opening name');

  // A game that stayed in book but ended before six plies is a short game,
  // not an early exit: it stays out of both buckets.
  const short = report.reportBookExit([game(1000, 'win', { line: ['e4', 'e5'] })]);
  assert.equal(short.games, 1);
  assert.equal(short.leftGames, 0);
  assert.equal(short.avgExit, null);
  assert.deepEqual(short.deep, { games: 0, score: null });
  assert.deepEqual(short.early, { games: 0, score: null });
  assert.equal(short.earliest, null);
  assert.equal(short.last, null);
  assert.deepEqual(short.rows, []);
  assert.equal(short.label, '1 game · avg 2 plies in book');
  assert.equal(short.detail, 'Stayed 6+ plies in book: 0 games. Left early: 0 games.');

  // The exit rows are capped, and a tie in exits and exit ply breaks by name.
  const many = [
    game(1000, 'win', { line: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6', 'Be3'] }),
    game(2000, 'win', { line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3'] }),
    game(3000, 'win', { line: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5'] }),
    game(4000, 'win', { line: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6', 'Nf3', 'O-O'] }),
    game(5000, 'win', { line: ['c4', 'e5', 'Nc3', 'Nf6', 'g3'] }),
    game(6000, 'win', { line: ['f4', 'd5', 'Nf3', 'Nf6', 'e3'] })
  ];
  const capped = report.reportBookExit(many);
  assert.equal(capped.rows.length, report.BOOK_EXIT_ROWS);
  assert.equal(capped.rows.length, 5);
  assert.deepEqual(capped.rows.map((row) => row.opening), [
    "Bird's Opening",
    'English Opening, Reversed Sicilian',
    'Italian Game, Giuoco Piano',
    "Queen's Gambit Declined",
    "King's Indian Defense"
  ], 'earlier exits first; the Najdorf at ply 11 falls off the five-row list');
  assert.equal(capped.earliest.opening, "Bird's Opening");
  assert.equal(capped.earliest.ply, 3);

  // Two exits at the same ply: the newer game is the last exit.
  const tied = report.reportBookExit([
    game(1000, 'win', { line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3'] }),
    game(2000, 'loss', { line: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5'] })
  ]);
  assert.equal(tied.earliest.opening, 'Italian Game, Giuoco Piano', 'the earlier game keeps the earliest exit');
  assert.equal(tied.last.opening, "Queen's Gambit Declined", 'the newer game is the last exit');
  assert.equal(tied.avgExit, 7);

  for (const empty of [report.reportBookExit([]), report.reportBookExit(null), report.reportBookExit([null, {}, { result: 'loss' }])]) {
    assert.equal(empty.games, 0);
    assert.equal(empty.avgInBook, null);
    assert.equal(empty.leftGames, 0);
    assert.equal(empty.avgExit, null);
    assert.deepEqual(empty.deep, { games: 0, score: null });
    assert.deepEqual(empty.early, { games: 0, score: null });
    assert.equal(empty.earliest, null);
    assert.equal(empty.last, null);
    assert.deepEqual(empty.rows, []);
    assert.equal(empty.label, 'no opening lines yet');
    assert.equal(empty.detail, 'Finish a game with a stored opening line to see where you leave the book.');
  }
  assert.equal(report.BOOK_EXIT_PLIES, 6);
});

test('trickyMoves counts good moves the opponent answered with a blunder', () => {
  const log = [
    { ply: 1, side: 'w', san: 'e4', loss: 4 },
    { ply: 3, side: 'w', san: 'Nf3', loss: 20, oppLoss: 150 },
    { ply: 5, side: 'w', san: 'Bc4', loss: 40, oppLoss: 90 },
    { ply: 7, side: 'w', san: 'Ng5', loss: 180, oppLoss: 200 },
    { ply: 9, side: 'w', san: 'Qh5', loss: 40, oppLoss: 320 },
    { ply: 11, side: 'w', san: 'd3', loss: 0, oppLoss: 320 },
    { ply: 13, side: 'w', san: 'O-O', loss: 0, oppLoss: 120 }
  ];
  const tricky = report.trickyMoves(log);
  assert.equal(tricky.count, 4, 'e4, Bc4, Qh5 and d3 tricked the opponent; the blunder and the small reply stay out');
  assert.deepEqual(tricky.best, { ply: 9, side: 'w', san: 'Qh5', oppLoss: 320 });
  assert.equal(report.moveLogSummary(log).tricky, 4);
  assert.deepEqual(report.gameReview(log).tricky, tricky, 'the review keeps the same read as the live summary');

  // A tie in opponent loss goes to the earlier ply.
  const tied = report.trickyMoves([
    { ply: 5, side: 'w', san: 'Bc4', loss: 0 },
    { ply: 7, side: 'w', san: 'Nf3', loss: 0, oppLoss: 200 },
    { ply: 9, side: 'w', san: 'Qh5', loss: 0 },
    { ply: 11, side: 'w', san: 'd3', loss: 0, oppLoss: 200 }
  ]);
  assert.equal(tied.count, 2);
  assert.deepEqual(tied.best, { ply: 5, side: 'w', san: 'Bc4', oppLoss: 200 });

  // A reply that lost exactly 100 cp is a blunder; 99 is not. A missing or
  // junk next entry, a last move and a junk log stay out.
  const edge = report.trickyMoves([
    { ply: 1, side: 'w', san: 'e4', loss: 0 },
    { ply: 3, side: 'w', san: 'Nf3', loss: 0, oppLoss: 100 },
    { ply: 5, side: 'w', san: 'Bc4', loss: 0 },
    { ply: 7, side: 'w', san: 'd3', loss: 0, oppLoss: 99 },
    { ply: 9, side: 'w', san: 'O-O', loss: 0 },
    null,
    { ply: 11, side: 'w', san: 'Re1', loss: 0, oppLoss: 'junk' }
  ]);
  assert.equal(edge.count, 1);
  assert.deepEqual(edge.best, { ply: 1, side: 'w', san: 'e4', oppLoss: 100 });
  for (const empty of [report.trickyMoves([]), report.trickyMoves(null), report.trickyMoves([null, 'e4', {}, { loss: true }])]) {
    assert.deepEqual(empty, { count: 0, best: null });
  }
  assert.equal(report.moveLogSummary([{ ply: 1, side: 'w', san: 'e4', loss: 4 }]).tricky, 0);
  assert.deepEqual(report.gameReview([]).tricky, { count: 0, best: null });
});

test('reportTricky adds up the tricky reads and readReview keeps them', () => {
  const games = [
    game(1000, 'win', { review: { tricky: { count: 2, best: { ply: 7, side: 'w', san: 'Qh5', oppLoss: 320 } } } }),
    game(2000, 'loss', { review: { tricky: { count: 1, best: { ply: 3, side: 'w', san: 'Nf3', oppLoss: 150 } } } }),
    game(3000, 'win', { review: { tricky: { count: 0, best: null } } }),
    game(4000, 'win', { review: { tricky: 'junk' } }),
    game(5000, 'win', { review: null })
  ];
  const out = report.reportTricky(games);
  assert.equal(out.games, 3, 'only reviews with a tricky count are samples');
  assert.equal(out.withTrap, 2);
  assert.equal(out.moves, 3);
  assert.deepEqual(out.best, { ply: 7, side: 'w', san: 'Qh5', oppLoss: 320, opening: 'e4' });
  assert.equal(out.label, '3 tricky · 2 games');
  assert.equal(out.detail, 'You tricked the opponent 3 times in 2 of 3 reviewed games.');

  // Equal opponent loss: the newer game names the best trap.
  const tied = report.reportTricky([
    game(1000, 'win', { review: { tricky: { count: 1, best: { ply: 3, side: 'w', san: 'Nf3', oppLoss: 200 } } } }),
    game(2000, 'win', { review: { tricky: { count: 1, best: { ply: 7, side: 'w', san: 'Qh5', oppLoss: 200 } } } })
  ]);
  assert.equal(tied.best.san, 'Qh5');

  const one = report.reportTricky([game(1000, 'win', { review: { tricky: { count: 1, best: { ply: 3, side: 'b', san: 'Nf6', oppLoss: 150 } } } })]);
  assert.equal(one.label, '1 tricky · 1 game');
  assert.equal(one.detail, 'You tricked the opponent 1 time in 1 of 1 reviewed game.');
  assert.equal(one.best.side, 'b');

  const none = report.reportTricky([game(1000, 'win', { review: { tricky: { count: 0, best: null } } })]);
  assert.equal(none.games, 1);
  assert.equal(none.moves, 0);
  assert.equal(none.best, null);
  assert.equal(none.label, 'no tricky move yet');
  assert.equal(none.detail, 'No good move was answered with a blunder yet.');

  for (const empty of [report.reportTricky([]), report.reportTricky(null), report.reportTricky([null, {}, { result: 'loss' }])]) {
    assert.equal(empty.games, 0);
    assert.equal(empty.withTrap, 0);
    assert.equal(empty.moves, 0);
    assert.equal(empty.best, null);
    assert.equal(empty.label, 'no tricky move yet');
    assert.equal(empty.detail, 'Finish a reviewed game to see moves that tricked the opponent.');
  }

  // Storage keeps a valid tricky read and drops junk.
  assert.deepEqual(report.readReview({ blunder: 0, tricky: { count: 2, best: { ply: 7, side: 'w', san: 'Qh5', oppLoss: 320 } } }).tricky, {
    count: 2,
    best: { ply: 7, side: 'w', san: 'Qh5', oppLoss: 320 }
  });
  assert.deepEqual(report.readReview({ blunder: 0, tricky: { count: 0, best: null } }).tricky, { count: 0, best: null });
  assert.deepEqual(report.readReview({ blunder: 0, tricky: { count: 1, best: { ply: 3, side: 'b', san: 'Nf6', oppLoss: 150 } } }).tricky.best, {
    ply: 3, side: 'b', san: 'Nf6', oppLoss: 150
  });
  assert.deepEqual(report.readReview({ blunder: 0, tricky: { count: 1, best: { ply: 3, san: '', oppLoss: 150 } } }).tricky, { count: 1, best: null });
  assert.equal(report.readReview({ blunder: 0, tricky: { count: 'junk' } }).tricky, null);
  assert.equal(report.readReview({ blunder: 0, tricky: 'junk' }).tricky, null);
  assert.equal(report.readReview({ blunder: 1 }).tricky, null);
  assert.equal(report.readReview({}), null, 'a review with nothing usable is still no review');

  // The game report built from a move log carries the tricky read.
  const built = report.gameReport({
    result: 'win',
    moves: 12,
    myLosses: [4, 20, 0],
    moveLog: [
      { ply: 1, side: 'w', san: 'e4', loss: 4 },
      { ply: 3, side: 'w', san: 'Nf3', loss: 20, oppLoss: 150 },
      { ply: 5, side: 'w', san: 'Bc4', loss: 0 }
    ]
  });
  assert.deepEqual(built.review.tricky, { count: 1, best: { ply: 1, side: 'w', san: 'e4', oppLoss: 150 } });
});

test('the panel boots with the tricky moves and book exit cards', () => {
  const { window, api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    api.state.autoPlay = false;
    api.state.thinking = true;
    api.panel.setTab('stats', false);
    const el = api.panel.el;

    // No games: honest empty states on both cards.
    api.refreshPanel();
    assert.equal(el.trickySamples.textContent, 'from your reviews');
    assert.equal(el.trickySummary.textContent, '–');
    assert.equal(el.trickyMoves.textContent, '–');
    assert.equal(el.trickyGames.textContent, '–');
    assert.equal(el.trickyBest.textContent, '–');
    assert.equal(el.trickyBest.title, 'No tricky move yet.');
    assert.equal(el.exitSamples.textContent, 'no lines yet');
    assert.equal(el.exitSummary.textContent, '–');
    assert.equal(el.exitDeep.textContent, '–');
    assert.equal(el.exitEarly.textContent, '–');
    assert.equal(el.exitAvg.textContent, '–');
    assert.equal(el.exitLast.textContent, '–');
    assert.equal(el.exitLast.title, 'No game left the book yet.');
    assert.equal(el.exitRows.querySelector('.empty').textContent, 'no book exits yet');

    const games = [
      game(1000, 'win', { line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'], review: { errors: 1, accuracy: 80, tricky: { count: 2, best: { ply: 7, side: 'w', san: 'Qh5', oppLoss: 320 } } } }),
      game(2000, 'loss', { line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6'], review: { errors: 1, accuracy: 70, tricky: { count: 1, best: { ply: 3, side: 'w', san: 'Nf3', oppLoss: 150 } } } }),
      game(3000, 'draw', { line: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6', 'Be3'], review: { errors: 1, accuracy: 70, tricky: { count: 0, best: null } } })
    ];
    api.state.reportHistory = games;
    api.refreshPanel();

    // Tricky moves: three traps over two games, best trap named with its move.
    assert.equal(el.trickySamples.textContent, '3 reviewed');
    assert.equal(el.trickySummary.textContent, '3 tricky · 2 games');
    assert.equal(el.trickySummary.title, 'You tricked the opponent 3 times in 2 of 3 reviewed games.');
    assert.equal(el.trickyMoves.textContent, '3');
    assert.equal(el.trickyGames.textContent, '2 of 3');
    assert.equal(el.trickyBest.textContent, '4. Qh5 · -320 cp');
    assert.equal(el.trickyBest.title, 'Best trap: 4. Qh5 in e4, the opponent lost 320 centipawns.');

    // Book exit: three games, all deep, two exits, the last one named.
    assert.equal(el.exitSamples.textContent, '3 games');
    assert.equal(el.exitSummary.textContent, 'avg 7.3 plies in book');
    assert.equal(el.exitSummary.title, 'Stayed 6+ plies in book: 3 games (50% score). Left early: 0 games. Earliest exit: Italian Game, Giuoco Piano at ply 7.');
    assert.equal(el.exitDeep.textContent, '3 games · 50%');
    assert.equal(el.exitEarly.textContent, '0 games');
    assert.equal(el.exitAvg.textContent, 'ply 9');
    assert.equal(el.exitAvg.title, 'Average ply where the line left the book across 2 games.');
    assert.equal(el.exitLast.textContent, 'Sicilian, Najdorf Variation · 6. Be3');
    assert.equal(el.exitLast.title, 'Last exit: left the book at ply 11 with Be3. No book move here.');
    const exitRows = [...el.exitRows.querySelectorAll('.exit-row')];
    assert.deepEqual(exitRows.map((row) => [...row.children].map((node) => node.textContent)), [
      ['Italian Game, Giuoco Piano', '1 left · ply 7', '0%'],
      ['Sicilian, Najdorf Variation', '1 left · ply 11', '50%']
    ]);
    assert.equal(el.exitRows.getAttribute('aria-label'), 'Book exits by opening: Italian Game, Giuoco Piano left 1 time at ply 7; Sicilian, Najdorf Variation left 1 time at ply 11.');

    // The Moves card summary names the tricky moves of the live game.
    api.panel.render({
      ...api.statusView(),
      moveLog: [
        { ply: 1, side: 'w', san: 'e4', loss: 4 },
        { ply: 3, side: 'w', san: 'Nf3', loss: 20, oppLoss: 150 },
        { ply: 5, side: 'w', san: 'Ng5', loss: 180 }
      ]
    });
    assert.equal(el.moveLogSummary.textContent, '1 clean · 1 good · 1 blunder · 1 tricky · worst 3. Ng5 · 180 cp');
    assert.equal(el.moveLogSummary.getAttribute('aria-label'), 'Game quality: 1 clean, 1 good, 1 blunder, 1 tricky. Worst move 3. Ng5 lost 180 centipawns.');

    // A side filter with no games clears both cards.
    el.statsColor.value = 'black';
    api.refreshPanel();
    assert.equal(el.trickySamples.textContent, 'from your reviews');
    assert.equal(el.trickySummary.textContent, '–');
    assert.equal(el.trickyBest.textContent, '–');
    assert.equal(el.exitSamples.textContent, 'no lines yet');
    assert.equal(el.exitSummary.textContent, '–');
    assert.equal(el.exitRows.querySelector('.empty').textContent, 'no book exits yet');
    el.statsColor.value = 'all';
    api.refreshPanel();
    assert.equal(el.trickySummary.textContent, '3 tricky · 2 games');
    assert.equal(el.exitSummary.textContent, 'avg 7.3 plies in book');
  } finally {
    stop();
  }
});

test('the source, bundle and stylesheet carry the round 153 pieces', () => {
  const bundle = fs.readFileSync(path.join(ROOT, 'chess-wraith.user.js'), 'utf8');
  const markup = read('81-panel-html.js');
  const panel = read('82-panel.js');
  const reportSrc = read('62-report.js');
  const utils = read('20-utils.js');
  const css = read('80-panel-css.js');
  for (const piece of ['data-el="trickySamples"', 'data-el="trickySummary"', 'data-el="trickyMoves"', 'data-el="trickyGames"', 'data-el="trickyBest"', 'data-el="exitSamples"', 'data-el="exitSummary"', 'data-el="exitDeep"', 'data-el="exitEarly"', 'data-el="exitAvg"', 'data-el="exitLast"', 'data-el="exitRows"', 'Tricky moves', 'Book exit']) {
    assert.ok(markup.includes(piece), `markup missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['function reportBookExit(', 'function reportTricky(', 'BOOK_EXIT_PLIES', 'BOOK_EXIT_ROWS']) {
    assert.ok(reportSrc.includes(piece), `report missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['function trickyMoves(', 'tricky: trickyMoves(entries)', 'tricky: trickyMoves(entries).count']) {
    assert.ok(utils.includes(piece), `utils missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['paintTricky(data)', 'paintBookExit(data)', 'reportTricky(filtered)', 'reportBookExit(filtered)', "read('tricky'", "read('bookExit'", 'exitRowsKey', 'exit-row']) {
    assert.ok(panel.includes(piece), `panel missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['.exit-row span{']) {
    assert.ok(css.includes(piece), `css missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  const block = css.slice(css.indexOf('/* 1.153:'), css.indexOf('/* A 390-440 px window'));
  assert.ok(block.length > 0, 'the round 153 CSS block is there');
  assert.ok(!/gradient|drop-shadow|text-shadow|nt-glow/.test(block), 'the new CSS stays flat');
});
