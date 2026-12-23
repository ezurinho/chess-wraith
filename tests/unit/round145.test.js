// Round 145: your own flagged moves come back as retry puzzles. The position
// before the move sits on a small board, the answer stays hidden until you
// pick a move or press show answer, and the schedule is the drill queue's.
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
const RETRY_KEY = 'chess-wraith-settings-v1:retry:tester';
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const PAWN = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
const KINGS = '4k3/8/8/8/8/8/8/4K3 b - - 0 1';

const report = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '60-analysis.js', '62-report.js'],
  '{ gameReview, readReview, reportRetryPuzzles, reportRetryQueue, retryBoardCells, readRetryState, saveRetryState, drillMark }'
);

function boot(seed) {
  return bootSource(ALL_FRAGMENTS.map(read).join('\n'), seed ? { seed } : {});
}

const GAME_A = {
  result: 'loss', color: 'white', opening: 'e4', at: 1000,
  review: {
    errors: 1,
    flagged: [{
      ply: 5, side: 'w', san: 'e3', loss: 120, label: 'mistake', best: 'e4',
      why: 'leaves the pawn on e3 hanging', fen: PAWN, uci: 'e2e3', bestUci: 'e2e4'
    }]
  }
};
const GAME_B = {
  result: 'loss', color: 'black', opening: 'd4', at: 2000,
  review: {
    errors: 1,
    flagged: [{
      ply: 6, side: 'b', san: 'Kd7', loss: 200, label: 'blunder', best: 'Ke7',
      why: 'misses the pin on b5', fen: KINGS, uci: 'e8d7', bestUci: 'e8e7'
    }]
  }
};

test('reportRetryPuzzles gathers flagged moves that carry a position and a best move', () => {
  const puzzles = report.reportRetryPuzzles([GAME_A, GAME_B]);
  assert.equal(puzzles.length, 2);
  assert.equal(puzzles[0].id, '2000:6:Kd7:200', 'the costliest puzzle comes first');
  assert.equal(puzzles[0].side, 'b');
  assert.equal(puzzles[0].fen, KINGS);
  assert.equal(puzzles[0].uci, 'e8d7');
  assert.equal(puzzles[0].bestUci, 'e8e7');
  assert.equal(puzzles[0].best, 'Ke7');
  assert.equal(puzzles[0].why, 'misses the pin on b5');
  assert.equal(puzzles[0].opening, 'd4');
  assert.equal(puzzles[1].id, '1000:5:e3:120');
  assert.equal(puzzles[1].label, 'mistake');

  const old = report.reportRetryPuzzles([
    { result: 'loss', color: 'white', at: 10, review: { flagged: [{ ply: 3, side: 'w', san: 'Nf6', loss: 68, label: 'mistake', best: 'Nc6' }] } }
  ]);
  assert.deepEqual(old, [], 'a row without a position cannot be replayed');

  const same = report.reportRetryPuzzles([
    { result: 'loss', color: 'white', at: 10, review: { flagged: [{ ply: 3, side: 'w', san: 'e4', loss: 68, label: 'mistake', fen: PAWN, uci: 'e2e4', bestUci: 'e2e4' }] } }
  ]);
  assert.deepEqual(same, [], 'a move that is already the best move is not a puzzle');

  const junk = report.reportRetryPuzzles([
    { result: 'loss', color: 'white', at: 10, review: { flagged: [{ ply: 3, side: 'w', san: 'e4', loss: 68, fen: 'junk', uci: 'e2e4', bestUci: 'e2e3' }] } },
    { result: 'loss', color: 'white', at: 11, review: { flagged: [{ ply: 3, side: 'w', san: 'e4', loss: 68, fen: PAWN, uci: 'zz', bestUci: 'e2e3' }] } }
  ]);
  assert.deepEqual(junk, [], 'a bad position or move is dropped');

  const rival = report.reportRetryPuzzles([
    { result: 'loss', color: 'white', at: 10, review: { flagged: [{ ply: 4, side: 'b', san: 'Kd7', loss: 200, fen: KINGS, uci: 'e8d7', bestUci: 'e8e7' }] } }
  ]);
  assert.deepEqual(rival, [], 'a rival move is not your puzzle');

  const noColor = report.reportRetryPuzzles([
    { result: 'loss', at: 10, review: { flagged: [{ ply: 5, side: 'w', san: 'e3', loss: 120, fen: PAWN, uci: 'e2e3', bestUci: 'e2e4' }] } }
  ]);
  assert.deepEqual(noColor, [], 'a game without a stored colour stays out');

  const dup = report.reportRetryPuzzles([GAME_A, GAME_A]);
  assert.equal(dup.length, 1, 'the same flagged move is one puzzle');

  const capped = report.reportRetryPuzzles([GAME_A, GAME_B], 1);
  assert.equal(capped.length, 1);
  assert.equal(capped[0].id, '2000:6:Kd7:200');
  assert.deepEqual(report.reportRetryPuzzles(null), []);
  assert.deepEqual(report.reportRetryPuzzles('junk'), []);

  const noReview = report.reportRetryPuzzles([
    { result: 'loss', color: 'white', at: 10 },
    { result: 'loss', color: 'white', at: 11, review: { flagged: 'junk' } },
    { result: 'loss', color: 'white', at: 12, review: { flagged: [null, { ply: 3, side: 'w', san: 'e4', loss: 'junk', fen: PAWN, uci: 'e2e4', bestUci: 'e2e3' }] } }
  ]);
  assert.deepEqual(noReview, [], 'a game without a flagged list or a row without a loss stays out');

  const oddLabel = report.reportRetryPuzzles([
    { result: 'loss', color: 'white', at: 10, review: { flagged: [{ ply: 3, side: 'w', san: 'e4', loss: 68, label: 'weird', fen: PAWN, uci: 'e2e4', bestUci: 'e2e3' }] } }
  ]);
  assert.equal(oddLabel[0].label, 'error', 'an unknown label reads as error');

  const fallbackLimit = report.reportRetryPuzzles([GAME_A, GAME_B], 'junk');
  assert.equal(fallbackLimit.length, 2, 'a junk limit falls back to the default cap');

  const ties = report.reportRetryPuzzles([
    { result: 'loss', color: 'white', at: 100, review: { flagged: [
      { ply: 5, side: 'w', san: 'Nf3', loss: 100, fen: PAWN, uci: 'e2e3', bestUci: 'e2e4' },
      { ply: 5, side: 'w', san: 'Nc3', loss: 100, fen: PAWN, uci: 'e2e3', bestUci: 'e2e4' }
    ] } },
    { result: 'loss', color: 'white', at: 100, review: { flagged: [
      { ply: 3, side: 'w', san: 'd4', loss: 100, fen: PAWN, uci: 'e2e3', bestUci: 'e2e4' }
    ] } },
    { result: 'loss', color: 'white', at: 200, review: { flagged: [
      { ply: 5, side: 'w', san: 'c4', loss: 100, fen: PAWN, uci: 'e2e3', bestUci: 'e2e4' }
    ] } }
  ]);
  assert.deepEqual(ties.map((p) => p.id), ['200:5:c4:100', '100:3:d4:100', '100:5:Nc3:100', '100:5:Nf3:100'], 'ties sort by newest, then ply, then san');
});

test('the review keeps the position, the move and the best move and drops junk', () => {
  const review = report.gameReview([
    { ply: 5, side: 'w', san: 'e3', loss: 120, label: 'mistake', best: 'e4', bestUci: 'e2e4', fen: PAWN, uci: 'e2e3' }
  ]);
  assert.equal(review.flagged[0].fen, PAWN);
  assert.equal(review.flagged[0].uci, 'e2e3');
  assert.equal(review.flagged[0].bestUci, 'e2e4');
  const old = report.gameReview([{ ply: 4, side: 'b', san: 'Nf6', loss: 68, best: 'Nc6' }]);
  assert.equal('fen' in old.flagged[0], false, 'a row without a position keeps its old shape');
  assert.equal('uci' in old.flagged[0], false);
  assert.equal('bestUci' in old.flagged[0], false);
  const bad = report.gameReview([
    { ply: 5, side: 'w', san: 'e3', loss: 120, label: 'mistake', fen: 'junk', uci: 'zz', bestUci: 'e2e4' }
  ]);
  assert.equal('fen' in bad.flagged[0], false, 'a bad position is dropped');
  assert.equal('uci' in bad.flagged[0], false, 'a bad move is dropped');
  const badPiece = report.gameReview([
    { ply: 5, side: 'w', san: 'e3', loss: 120, label: 'mistake', fen: '4k3/8/8/8/8/8/8/4X3 w - - 0 1', uci: 'e2e3', bestUci: 'e2e4' }
  ]);
  assert.equal('fen' in badPiece.flagged[0], false, 'a position with a bad piece letter is dropped');
  const shortRanks = report.gameReview([
    { ply: 5, side: 'w', san: 'e3', loss: 120, label: 'mistake', fen: '8/8/8/8/8/8/8 w - - 0 1', uci: 'e2e3', bestUci: 'e2e4' }
  ]);
  assert.equal('fen' in shortRanks.flagged[0], false, 'a position with seven ranks is dropped');

  const stored = report.readReview({
    errors: 1, mistake: 1,
    flagged: [
      { ply: 5, side: 'w', san: 'e3', loss: 120, label: 'mistake', best: 'e4', why: 'leaves the pawn on e3 hanging', fen: PAWN, uci: 'e2e3', bestUci: 'e2e4' },
      { ply: 4, side: 'b', san: 'Nf6', loss: 68, label: 'mistake', best: 'Nc6' }
    ]
  });
  assert.equal(stored.flagged[0].fen, PAWN);
  assert.equal(stored.flagged[0].uci, 'e2e3');
  assert.equal(stored.flagged[0].bestUci, 'e2e4');
  assert.equal('fen' in stored.flagged[1], false, 'an old stored row stays clean');
  const junk = report.readReview({
    errors: 1, mistake: 1,
    flagged: [{ ply: 5, side: 'w', san: 'e3', loss: 120, label: 'mistake', fen: 5, uci: 'zz', bestUci: 'e2e4' }]
  });
  assert.equal('fen' in junk.flagged[0], false, 'a non-text position is dropped');
  assert.equal('uci' in junk.flagged[0], false, 'an illegal move is dropped');
  assert.equal(junk.flagged[0].bestUci, 'e2e4');
  const many = report.readReview({
    errors: 13, mistake: 13,
    flagged: Array.from({ length: 13 }, (_, i) => ({ ply: i + 1, side: 'w', san: 'e3', loss: 120, label: 'mistake', fen: PAWN, uci: 'e2e3', bestUci: 'e2e4' }))
  });
  assert.equal(many.flagged.length, 12, 'a stored review keeps at most twelve flagged rows');
});

test('reportRetryQueue schedules puzzles like the drill queue', () => {
  const puzzles = report.reportRetryPuzzles([GAME_A, GAME_B]);
  const now = 10 * 86400000;
  const fresh = report.reportRetryQueue(puzzles, {}, now);
  assert.equal(fresh.total, 2);
  assert.equal(fresh.due, 2);
  assert.equal(fresh.scheduled, 0);
  assert.equal(fresh.label, '2 due · 0 scheduled');
  assert.equal(fresh.cards[0].id, '2000:6:Kd7:200', 'due cards sort by loss');
  assert.equal(fresh.cards[0].status, 'due');
  assert.equal(fresh.cards[0].dueLabel, 'due now');
  assert.equal(fresh.cards[0].box, 0);

  const done = report.drillMark({}, '2000:6:Kd7:200', 'done', now);
  assert.equal(done['2000:6:Kd7:200'].box, 1);
  assert.equal(done['2000:6:Kd7:200'].due, now + 86400000, 'done advances one day');
  const again = report.drillMark(done, '2000:6:Kd7:200', 'again', now + 1000);
  assert.equal(again['2000:6:Kd7:200'].box, 0);
  assert.equal(again['2000:6:Kd7:200'].due, now + 1000, 'again resets to now');
  assert.equal(again['2000:6:Kd7:200'].lapses, 1);

  const scheduled = report.reportRetryQueue(puzzles, done, now + 1000);
  assert.equal(scheduled.due, 1);
  assert.equal(scheduled.scheduled, 1);
  assert.equal(scheduled.label, '1 due · 1 scheduled');
  assert.equal(scheduled.cards[0].id, '1000:5:e3:120', 'the due puzzle comes first');
  assert.equal(scheduled.cards[1].status, 'scheduled');
  assert.equal(scheduled.cards[1].dueLabel, 'in 1d');

  const empty = report.reportRetryQueue([], {}, now);
  assert.equal(empty.total, 0);
  assert.equal(empty.label, 'no puzzles yet');
  assert.deepEqual(empty.cards, []);
  assert.match(report.reportRetryQueue(null, null, now).detail, /Finish a reviewed game/);

  const one = report.reportRetryQueue([puzzles[0]], {}, now);
  assert.match(one.detail, /^1 puzzle from your own flagged moves/, 'one puzzle reads singular');
  const noNow = report.reportRetryQueue(puzzles, {}, 0);
  assert.equal(noNow.due, 2, 'a missing clock falls back to now');
  assert.ok(noNow.cards[0].due > 0);

  // Tie rules: due cards sort by loss, then newest, then ply; scheduled cards
  // sort by due date, then loss.
  const tie = (id, loss, at, ply) => ({ id, loss, at, ply, san: 'e4' });
  const dueTie = report.reportRetryQueue([
    tie('a', 100, 500, 5), tie('b', 100, 400, 5), tie('c', 100, 500, 3)
  ], {}, now);
  assert.deepEqual(dueTie.cards.map((c) => c.id), ['c', 'a', 'b'], 'equal loss sorts by newest, then ply');
  const doneA = report.drillMark({}, 'a', 'done', now);
  const doneB = report.drillMark(doneA, 'b', 'done', now);
  const doneC = report.drillMark(doneB, 'c', 'done', now);
  const schedTie = report.reportRetryQueue([
    tie('a', 100, 500, 5), tie('b', 200, 400, 5), tie('c', 300, 300, 5)
  ], doneC, now);
  assert.deepEqual(schedTie.cards.map((c) => c.id), ['c', 'b', 'a'], 'equal due dates sort by loss');
  const mixed = report.reportRetryQueue([
    tie('a', 300, 500, 5), tie('b', 200, 400, 5), tie('c', 100, 300, 5)
  ], report.drillMark({}, 'b', 'done', now), now);
  assert.deepEqual(mixed.cards.map((c) => c.id), ['a', 'c', 'b'], 'due cards come before scheduled ones');

  // The storage round trip keeps the schedule per account and drops junk.
  const store = new Map();
  global.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  };
  report.saveRetryState('tester', done);
  assert.equal(store.has(RETRY_KEY), true);
  assert.equal(report.readRetryState('tester')['2000:6:Kd7:200'].box, 1);
  store.set(RETRY_KEY, '{junk');
  assert.deepEqual(report.readRetryState('tester'), {}, 'junk storage reads as empty');
  report.saveRetryState('tester', {});
  assert.equal(store.has(RETRY_KEY), false, 'an empty state removes the key');
  assert.deepEqual(report.readRetryState('nobody'), {}, 'a missing key reads as empty');
  report.saveRetryState('', done);
  assert.equal(store.has('chess-wraith-settings-v1:retry:anonymous'), true, 'a missing account name saves under anonymous');
  report.saveRetryState('', {});
  global.localStorage = {
    getItem: () => null,
    setItem: () => { throw new Error('blocked'); },
    removeItem: () => { throw new Error('blocked'); }
  };
  report.saveRetryState('tester', done);
  assert.deepEqual(report.readRetryState('tester'), {}, 'blocked storage reads as empty');
  delete global.localStorage;
});

test('retryBoardCells reads the FEN into 64 cells and flips for black', () => {
  const cells = report.retryBoardCells(START);
  assert.equal(cells.length, 64);
  assert.equal(cells[0].square, 'a8');
  assert.equal(cells[0].piece, 'r');
  assert.equal(cells[0].light, true, 'a8 is a light square');
  assert.equal(cells[63].square, 'h1');
  assert.equal(cells[63].piece, 'R');
  assert.equal(cells[63].light, true, 'h1 is a light square');
  const a1 = cells.find((c) => c.square === 'a1');
  assert.equal(a1.piece, 'R');
  assert.equal(a1.light, false, 'a1 is a dark square');
  const e4 = cells.find((c) => c.square === 'e4');
  assert.equal(e4.piece, '', 'a free square has no piece');
  const flipped = report.retryBoardCells(START, true);
  assert.equal(flipped[0].square, 'h1', 'flipped puts black at the bottom');
  assert.equal(flipped[63].square, 'a8');
  assert.deepEqual(report.retryBoardCells('junk'), []);
  assert.deepEqual(report.retryBoardCells(''), []);
  assert.deepEqual(report.retryBoardCells(null), []);
  assert.deepEqual(report.retryBoardCells('8/8/8/8/8/8/8/9 w - - 0 1'), []);
  assert.deepEqual(report.retryBoardCells('7/8/8/8/8/8/8/8 w - - 0 1'), [], 'a rank with seven squares is dropped');
});

test('the panel boots with the retry card, solves a puzzle and shows the answer', () => {
  const { window, api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    api.state.autoPlay = false;
    api.state.thinking = true;
    api.panel.setTab('stats', false);
    const el = api.panel.el;

    // No reviewed games: an honest empty state, no board and no buttons.
    api.refreshPanel();
    assert.equal(el.retrySummary.textContent, '–');
    assert.equal(el.retryPrompt.textContent, 'no puzzles yet');
    assert.equal(el.retryBoard.hidden, true);
    assert.equal(el.retryShow.disabled, true);
    assert.equal(el.retryNext.disabled, true);

    api.state.reportHistory = [GAME_A, GAME_B];
    api.refreshPanel();
    assert.equal(el.retrySamples.textContent, '2 due · 0 scheduled');
    assert.equal(el.retrySummary.textContent, '2 due now');
    assert.equal(el.retryBoard.hidden, false);
    assert.equal(el.retryBoard.querySelectorAll('.retry-cell').length, 64);
    assert.equal(el.retryPrompt.textContent, 'find a better move · 3… · blunder · -200 cp');
    assert.equal(el.retryMsg.textContent, 'click a piece, then its target square');
    assert.equal(el.retryShow.disabled, false);
    assert.equal(el.retryNext.disabled, false);
    assert.equal(el.retryBoard.querySelector('.retry-cell[data-sq="e8"] .retry-piece').textContent, '♚');
    assert.equal(el.retryBoard.querySelector('.retry-cell[data-sq="e8"] .retry-piece').className, 'retry-piece b');
    assert.equal(el.retryBoard.querySelector('.retry-cell[data-sq="e1"] .retry-piece').className, 'retry-piece w');
    assert.equal(el.retryBoard.querySelector('.retry-cell[data-sq="e8"]').getAttribute('aria-label'), 'e8 black king');
    assert.equal(el.retryBoard.querySelector('.retry-cell[data-sq="d7"]').getAttribute('aria-label'), 'd7 empty');

    // Black to move: the board is flipped, so h1 is the first cell.
    assert.equal(el.retryBoard.querySelectorAll('.retry-cell')[0].dataset.sq, 'h1');

    // A wrong move: the king goes to d7 instead of e7.
    el.retryBoard.querySelector('.retry-cell[data-sq="e8"]').click();
    assert.equal(el.retryBoard.querySelector('.retry-cell[data-sq="e8"]').classList.contains('sel'), true, 'the piece is selected');
    assert.equal(el.retryBoard.querySelector('.retry-cell[data-sq="d7"]').classList.contains('target'), true, 'a legal target is marked');
    assert.equal(el.retryBoard.querySelector('.retry-cell[data-sq="e7"]').classList.contains('target'), true);
    el.retryBoard.querySelector('.retry-cell[data-sq="d7"]').click();
    assert.equal(el.retryMsg.textContent, 'not the best · try again (1 wrong)');
    assert.equal(el.retryMsg.className, 'retry-msg bad');
    assert.equal(el.retryPrompt.textContent, 'find a better move · 3… · blunder · -200 cp', 'the answer stays hidden');
    assert.equal(window.localStorage.getItem(RETRY_KEY), null, 'a wrong try is not saved');

    // The best move: the puzzle is solved and the schedule advances one day.
    el.retryBoard.querySelector('.retry-cell[data-sq="e8"]').click();
    el.retryBoard.querySelector('.retry-cell[data-sq="e7"]').click();
    assert.equal(el.retryPrompt.textContent, 'right! Ke7 is the best move · you played Kd7');
    assert.equal(el.retryMsg.textContent, 'solved · misses the pin on b5');
    assert.equal(el.retryMsg.className, 'retry-msg good');
    assert.equal(el.retryBoard.querySelector('.retry-cell[data-sq="e8"]').classList.contains('good'), true, 'the best move squares are marked');
    assert.equal(el.retryBoard.querySelector('.retry-cell[data-sq="e7"]').classList.contains('good'), true);
    assert.equal(el.retryBoard.querySelector('.retry-cell[data-sq="d7"]').classList.contains('bad'), true, 'the played move squares are marked');
    assert.equal(el.retryShow.disabled, true, 'the answer is already shown');
    assert.equal(el.retrySamples.textContent, '1 due · 1 scheduled');
    assert.equal(el.retrySummary.textContent, '1 due now');
    const saved = JSON.parse(window.localStorage.getItem(RETRY_KEY));
    assert.equal(saved['2000:6:Kd7:200'].box, 1);
    assert.ok(saved['2000:6:Kd7:200'].due > Date.now() + 23 * 3600000, 'due in one day');

    // Next moves to the other due puzzle.
    el.retryNext.click();
    assert.equal(el.retryPrompt.textContent, 'find a better move · 3. · mistake · -120 cp');
    assert.equal(el.retryMsg.textContent, 'click a piece, then its target square');
    assert.equal(el.retryBoard.querySelectorAll('.retry-cell')[0].dataset.sq, 'a8', 'white to move is not flipped');
    assert.equal(el.retryBoard.querySelector('.retry-cell[data-sq="e2"] .retry-piece').textContent, '♟');

    // Show answer reveals the best move and the reason, and resets the puzzle to due now.
    el.retryShow.click();
    assert.equal(el.retryPrompt.textContent, 'best e4 · you played e3');
    assert.equal(el.retryMsg.textContent, 'answer shown · leaves the pawn on e3 hanging');
    assert.equal(el.retryMsg.className, 'retry-msg bad');
    assert.equal(el.retryBoard.querySelector('.retry-cell[data-sq="e2"]').classList.contains('good'), true);
    assert.equal(el.retryBoard.querySelector('.retry-cell[data-sq="e4"]').classList.contains('good'), true);
    assert.equal(el.retryBoard.querySelector('.retry-cell[data-sq="e3"]').classList.contains('bad'), true);
    const afterShow = JSON.parse(window.localStorage.getItem(RETRY_KEY));
    assert.equal(afterShow['1000:5:e3:120'].box, 0);
    assert.equal(afterShow['1000:5:e3:120'].lapses, 1);
    assert.equal(el.retrySamples.textContent, '1 due · 1 scheduled');
    assert.equal(el.retrySummary.textContent, '1 due now');

    // The review row offers a retry button that opens the same puzzle in Stats.
    api.state.lastReport = {
      result: 'loss', at: 1000,
      review: { errors: 1, flagged: [GAME_A.review.flagged[0]] }
    };
    api.panel.setTab('info', false);
    api.refreshPanel();
    const retryBtn = el.reviewFlags.querySelector('.rfretry');
    assert.ok(retryBtn, 'the flagged row has a retry button');
    assert.equal(retryBtn.textContent, 'retry');
    retryBtn.click();
    assert.equal(api.panel.panel.dataset.tab, 'stats', 'the button opens Stats');
    assert.equal(el.retryPrompt.textContent, 'find a better move · 3. · mistake · -120 cp');
  } finally {
    stop();
  }
});

test('the source, bundle and stylesheet carry the round 145 pieces', () => {
  const bundle = fs.readFileSync(path.join(ROOT, 'chess-wraith.user.js'), 'utf8');
  const css = read('80-panel-css.js');
  const markup = read('81-panel-html.js');
  const panel = read('82-panel.js');
  const reportSrc = read('62-report.js');
  const utils = read('20-utils.js');
  for (const piece of ['data-el="retryBoard"', 'data-el="retryPrompt"', 'data-el="retryMsg"', 'data-el="retryShow"', 'data-el="retryNext"', 'data-el="retrySummary"']) {
    assert.ok(markup.includes(piece), `markup missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of [
    '.retry-board{display:grid;grid-template-columns:repeat(8,1fr);',
    '.retry-cell.light{background:#e9e2d0}',
    '.retry-cell.dark{background:#6f8f5f}',
    '.retry-piece.w{color:#fffdf8;-webkit-text-stroke:1px #1b211d}',
    '.retry-msg.good{color:var(--acc)}',
    '.rfretry{'
  ]) {
    assert.ok(css.includes(piece), `css missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle css missing ${piece}`);
  }
  for (const piece of ['function reportRetryPuzzles(', 'function reportRetryQueue(', 'function retryBoardCells(', 'function readRetryState(', 'function saveRetryState(', 'function retryStateKey(']) {
    assert.ok(reportSrc.includes(piece), `report missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['function uciMoveText(', 'function fenText(']) {
    assert.ok(utils.includes(piece), `utils missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['paintRetry(data, account)', '#retryClick(sq)', '#retryShowAnswer()', '#retryNextPuzzle()', "retry.className = 'rfretry'", 'reportRetryPuzzles(filtered)']) {
    assert.ok(panel.includes(piece), `panel missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
});
