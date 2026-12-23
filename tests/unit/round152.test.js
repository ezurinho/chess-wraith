// Round 152: the book check turns the stored opening lines into move
// questions from the account's own games, and the move number card splits the
// flagged moves by the move they were played on. Older reports without a line
// or a ply stay out.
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
  '{ reportBookPuzzles, reportBookQueue, reportMoveBands, bookStateKey, readBookState, saveBookState, drillMark, Chess }'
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

const fenAfter = (moves) => report.Chess.buildFen(report.Chess.replaySanMoves(moves).state);
const startFen = () => report.Chess.buildFen(report.Chess.parseFen(report.Chess.START_FEN));

test('reportBookPuzzles builds one question per own opening move and fills options', () => {
  const games = [
    game(1000, 'win', { opening: 'e4', line: ['e4', 'e5', 'Nf3', 'Nc6'] }),
    game(2000, 'win', { opening: 'e4', line: ['e4', 'e5', 'Bc4', 'Nf6'] }),
    game(3000, 'draw', { opening: 'e4', line: ['e4', 'c5', 'Nf3', 'd6'] }),
    game(4000, 'loss', { opening: 'd4', line: ['d4', 'd5', 'c4'] }),
    game(5000, 'win', { color: 'black', opening: 'e4', line: ['e4', 'e5', 'Nf3', 'Nc6'] }),
    game(6000, 'win', { color: 'black', opening: 'e4', line: ['e4', 'e5', 'Qh5', 'Nc6', 'Qxf7+', 'Kxf7'] }),
    game(7000, 'win', { color: 'unknown', line: ['e4', 'e5'] }),
    game(8000, 'win', { opening: 'e4', line: ['e4', 'e5', 'Qh9'] }),
    game(9000, 'win'),
    game(10000, 'win', { line: [] }),
    game(11000, 'win', { line: 'e4' })
  ];
  const puzzles = report.reportBookPuzzles(games);
  assert.equal(puzzles.length, 7, 'one question per own opening move; forced moves and bad lines stay out');
  assert.deepEqual(puzzles.map((p) => [p.side, p.ply, p.answer, p.games, p.at]), [
    ['w', 1, 'e4', 5, 8000],
    ['b', 2, 'e5', 2, 6000],
    ['w', 3, 'Bc4', 2, 2000],
    ['b', 4, 'Nc6', 1, 6000],
    ['b', 4, 'Nc6', 1, 5000],
    ['w', 3, 'c4', 1, 4000],
    ['w', 3, 'Nf3', 1, 3000]
  ], 'more games first, then the newest game, then the id');
  assert.equal(new Set(puzzles.map((p) => p.id)).size, 7, 'every question has its own id');
  for (const p of puzzles) {
    assert.match(p.id, /^b\d+$/);
    assert.equal(p.options.length, 3);
    assert.equal(p.options.some((o) => o.san === p.answer && o.uci === p.answerUci), true, 'the answer is one of the options');
    assert.equal(new Set(p.options.map((o) => o.uci)).size, 3, 'no move is offered twice');
    assert.equal(p.options.every((o) => typeof o.san === 'string' && /^[a-h1-8]{4}[qrbn]?$/.test(o.uci)), true);
  }
  assert.equal(puzzles.some((p) => p.options[0].san !== p.answer), true, 'the options are shuffled away from the answer');
  assert.deepEqual(report.reportBookPuzzles(games), puzzles, 'the same archive gives the same questions and order');

  const start = puzzles.find((p) => p.fen === startFen());
  assert.equal(start.answer, 'e4', 'the most played move wins');
  assert.equal(start.answerUci, 'e2e4');
  assert.deepEqual(start.options.map((o) => o.san).sort(), ['a3', 'd4', 'e4'], 'archive answers come first, then a legal filler');
  assert.equal(start.opening, 'e4', 'the newest game names the position');
  assert.equal(start.games, 5);

  const e5 = puzzles.find((p) => p.fen === fenAfter(['e4']));
  assert.equal(e5.side, 'b');
  assert.equal(e5.answer, 'e5');
  assert.deepEqual(e5.options.map((o) => o.san).sort(), ['a5', 'a6', 'e5']);

  const afterE5 = puzzles.find((p) => p.fen === fenAfter(['e4', 'e5']));
  assert.equal(afterE5.answer, 'Bc4', 'a tie in games breaks by move name');
  assert.deepEqual(afterE5.options.map((o) => o.san).sort(), ['Bc4', 'Nf3', 'a3']);

  const d4 = puzzles.find((p) => p.fen === fenAfter(['d4', 'd5']));
  assert.equal(d4.answer, 'c4');
  assert.equal(d4.opening, 'd4');
  assert.deepEqual(d4.options.map((o) => o.san).sort(), ['a3', 'a4', 'c4']);

  const forced = fenAfter(['e4', 'e5', 'Qh5', 'Nc6', 'Qxf7+']);
  assert.equal(puzzles.some((p) => p.fen === forced), false, 'a position with one legal move is not a question');
  assert.equal(puzzles.some((p) => p.answer === 'Kxf7'), false);

  assert.equal(report.reportBookPuzzles(games, 2).length, 2, 'the limit caps the questions');
  assert.equal(report.reportBookPuzzles(games, 0).length, 1, 'a zero limit still keeps one question');
  assert.equal(report.reportBookPuzzles(games, 'junk').length, 7, 'a junk limit falls back to the default');
  for (const empty of [report.reportBookPuzzles([]), report.reportBookPuzzles(null), report.reportBookPuzzles([null, {}, { result: 'loss' }])]) {
    assert.deepEqual(empty, []);
  }
});

test('reportBookQueue schedules book cards and book storage keeps state per account', () => {
  const puzzles = report.reportBookPuzzles([
    game(1000, 'win', { opening: 'e4', line: ['e4', 'e5', 'Nf3'] }),
    game(2000, 'win', { opening: 'e4', line: ['e4', 'e5', 'Bc4'] })
  ]);
  assert.equal(puzzles.length, 2);
  const now = 1000000000;
  const first = puzzles[0];
  const state = report.drillMark({}, first.id, 'done', now);
  const q = report.reportBookQueue(puzzles, state, now);
  assert.equal(q.total, 2);
  assert.equal(q.due, 1);
  assert.equal(q.scheduled, 1);
  assert.equal(q.label, '1 due · 1 scheduled');
  assert.equal(q.detail, '2 opening moves from your own lines. Answer one to advance 1, 3, 7, 14 and 30 days; show answer resets it to due now.');
  const card = q.cards.find((row) => row.id === first.id);
  assert.equal(card.status, 'scheduled');
  assert.equal(card.dueLabel, 'in 1d');
  assert.equal(card.box, 1);
  assert.equal(card.reps, 1);
  assert.equal(card.lapses, 0);
  assert.equal(q.cards[0].status, 'due', 'due cards come before scheduled cards');
  const flipped = report.reportBookQueue([puzzles[1], puzzles[0]], state, now);
  assert.equal(flipped.cards[0].id, puzzles[1].id, 'a due card sorts before a scheduled card');
  const bothDue = report.reportBookQueue(puzzles, {}, now);
  assert.equal(bothDue.due, 2);
  assert.equal(bothDue.cards.length, 2);

  const allDone = puzzles.reduce((acc, p) => report.drillMark(acc, p.id, 'done', now), {});
  const later = report.reportBookQueue(puzzles, allDone, now);
  assert.equal(later.due, 0);
  assert.equal(later.scheduled, 2);
  assert.equal(later.label, '0 due · 2 scheduled');
  assert.equal(later.cards[0].dueLabel, 'in 1d');

  const one = report.reportBookQueue([puzzles[0]], {}, now);
  assert.equal(one.label, '1 due · 0 scheduled');
  assert.equal(one.detail, '1 opening move from your own lines. Answer one to advance 1, 3, 7, 14 and 30 days; show answer resets it to due now.');
  const empty = report.reportBookQueue([], {}, now);
  assert.equal(empty.total, 0);
  assert.equal(empty.label, 'no questions yet');
  assert.equal(empty.detail, 'Finish a game with a stored opening line to build book checks.');
  assert.deepEqual(empty.cards, []);
  assert.equal(report.reportBookQueue(null, null, 'junk').total, 0);

  const store = new Map();
  const previous = global.localStorage;
  global.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key)
  };
  try {
    assert.equal(report.bookStateKey('Tester'), 'chess-wraith-settings-v1:book:tester');
    assert.equal(report.bookStateKey(''), 'chess-wraith-settings-v1:book:anonymous');
    assert.deepEqual(report.readBookState('tester'), {});
    report.saveBookState('tester', state);
    assert.deepEqual(report.readBookState('tester'), state);
    report.saveBookState('tester', {});
    assert.equal(store.has(report.bookStateKey('tester')), false, 'an empty state clears the stored key');
  } finally {
    global.localStorage = previous;
  }
});

test('reportMoveBands splits flagged moves into move number bands', () => {
  const games = [
    game(1000, 'win', { review: { flagged: [{ ply: 1, loss: 100 }, { ply: 20, loss: 50 }, { ply: 21, loss: 70 }] } }),
    game(2000, 'win', { review: { flagged: [{ ply: 61, loss: 40 }, { ply: 81, loss: 30 }, { ply: 82, loss: 20 }] } }),
    game(3000, 'win', { review: { flagged: [{ ply: 0, loss: 999 }, { loss: 100 }, null, 'x', { ply: 5, loss: 'junk' }] } }),
    game(4000, 'win', { review: { flagged: 'junk' } }),
    game(5000, 'win', { review: null }),
    game(6000, 'win', { review: { flagged: [{ ply: 3, loss: 100 }] } })
  ];
  const all = report.reportMoveBands(games);
  assert.equal(all.games, 5, 'only reviewed games count');
  assert.equal(all.moves, 8);
  assert.equal(all.totalLoss, 410);
  assert.equal(all.label, '8 flagged moves');
  assert.equal(all.detail, 'Most loss in moves 1-10: 4 errors, -250 cp.');
  assert.deepEqual(all.rows.map((row) => [row.band, row.moves, row.loss, row.share]), [
    ['1-10', 4, 250, 50],
    ['11-20', 1, 70, 13],
    ['31-40', 1, 40, 13],
    ['41+', 2, 50, 25]
  ]);
  assert.equal(all.worst.band, '1-10');

  const one = report.reportMoveBands([game(1000, 'win', { review: { flagged: [{ ply: 3, loss: 120 }] } })]);
  assert.equal(one.moves, 1);
  assert.equal(one.label, '1 flagged move');
  assert.equal(one.detail, 'Most loss in moves 1-10: 1 error, -120 cp.');

  const tied = report.reportMoveBands([game(1000, 'win', { review: { flagged: [{ ply: 21, loss: 50 }, { ply: 41, loss: 50 }] } })]);
  assert.deepEqual(tied.rows.map((row) => row.band), ['11-20', '21-30']);
  assert.equal(tied.worst.band, '11-20', 'equal loss and moves break the tie by band name');
  const more = report.reportMoveBands([game(1000, 'win', { review: { flagged: [{ ply: 21, loss: 50 }, { ply: 41, loss: 50 }, { ply: 43, loss: 0 }] } })]);
  assert.equal(more.worst.band, '21-30', 'equal loss breaks by more errors');

  for (const empty of [report.reportMoveBands([]), report.reportMoveBands(null), report.reportMoveBands([null, {}, { result: 'loss' }])]) {
    assert.equal(empty.games, 0);
    assert.equal(empty.moves, 0);
    assert.equal(empty.totalLoss, 0);
    assert.equal(empty.worst, null);
    assert.equal(empty.label, 'from your reviews');
    assert.equal(empty.detail, 'No flagged move with a move number yet.');
    assert.deepEqual(empty.rows, []);
  }
  const noFlagged = report.reportMoveBands([game(1000, 'win', { review: { flagged: [] } })]);
  assert.equal(noFlagged.games, 1);
  assert.equal(noFlagged.moves, 0);
});

test('the panel boots with the book check and move number cards', () => {
  const { window, api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    api.state.autoPlay = false;
    api.state.thinking = true;
    api.panel.setTab('stats', false);
    const el = api.panel.el;

    // No games: honest empty states on both cards.
    api.refreshPanel();
    assert.equal(el.bookSamples.textContent, 'your openings');
    assert.equal(el.bookSummary.textContent, '–');
    assert.equal(el.bookPrompt.textContent, 'no questions yet');
    assert.equal(el.bookMsg.textContent, 'finish a game with a stored opening line to build book checks');
    assert.equal(el.bookBoard.hidden, true);
    assert.equal(el.bookOptions.hidden, true);
    assert.equal(el.bookOptions.children.length, 0);
    assert.equal(el.bookShow.disabled, true);
    assert.equal(el.bookNext.disabled, true);
    assert.equal(el.bandSamples.textContent, 'from your reviews');
    assert.equal(el.bandSummary.textContent, '–');
    assert.equal(el.bandRows.querySelector('.empty').textContent, 'no flagged moves yet');

    const games = [
      game(1000, 'win', { opening: 'e4', line: ['e4', 'e5', 'Nf3', 'Nc6'], review: { errors: 2, flagged: [{ ply: 1, loss: 120 }, { ply: 3, loss: 60 }] } }),
      game(2000, 'win', { opening: 'e4', line: ['e4', 'e5', 'Bc4', 'Nf6'], review: { errors: 1, flagged: [{ ply: 21, loss: 200 }] } }),
      game(3000, 'draw', { opening: 'e4', line: ['e4', 'c5', 'Nf3', 'd6'], review: { errors: 1, flagged: [{ ply: 41, loss: 50 }] } }),
      game(4000, 'loss', { opening: 'd4', line: ['d4', 'd5', 'c4'], review: { errors: 1, flagged: [{ ply: 11, loss: 80 }] } })
    ];
    api.state.reportHistory = games;
    api.refreshPanel();

    // Move number card: three bands, worst band named in the summary.
    assert.equal(el.bandSamples.textContent, '5 flagged moves');
    assert.equal(el.bandSummary.textContent, 'moves 1-10');
    assert.equal(el.bandSummary.title, 'Most loss in moves 1-10: 3 errors, -260 cp.');
    const bandRows = [...el.bandRows.querySelectorAll('.heat-row')];
    assert.deepEqual(bandRows.map((row) => [...row.children].map((node) => node.textContent)), [
      ['Moves 1-10', '3 err · -260 cp', '60%'],
      ['Moves 11-20', '1 err · -200 cp', '20%'],
      ['Moves 21-30', '1 err · -50 cp', '20%']
    ]);

    // Book check: 4 questions from the stored lines, first due card on screen.
    assert.equal(el.bookSamples.textContent, '4 due · 0 scheduled');
    assert.equal(el.bookSummary.textContent, '4 due now');
    assert.equal(el.bookBoard.hidden, false);
    assert.equal(el.bookOptions.hidden, false);
    const first = api.panel.bookCurrent;
    assert.ok(first);
    const moveLabel = (p) => `${Math.max(1, Math.ceil(p.ply / 2))}${p.side === 'b' ? '…' : '.'}`;
    assert.equal(el.bookOptions.querySelectorAll('.book-option').length, 3);
    assert.deepEqual([...el.bookOptions.querySelectorAll('.book-option')].map((b) => b.dataset.san), Array.from(first.options, (o) => o.san));
    assert.equal(el.bookPrompt.textContent, `your move · ${moveLabel(first)}`);
    assert.equal(el.bookMsg.textContent, 'pick your move');
    assert.equal(el.bookShow.disabled, false);
    assert.equal(el.bookNext.disabled, false);
    assert.equal(el.bookBoard.querySelectorAll('.retry-cell').length, 64);
    assert.equal(el.bookBoard.querySelectorAll('.good,.bad').length, 0);

    // A wrong pick stays on the question and marks the move red.
    const wrong = first.options.find((o) => o.san !== first.answer);
    el.bookOptions.querySelector(`.book-option[data-san="${wrong.san}"]`).click();
    assert.equal(el.bookPrompt.textContent, `your move · ${moveLabel(first)}`);
    assert.equal(el.bookMsg.textContent, 'wrong · try again (1 wrong)');
    assert.equal(el.bookMsg.className, 'retry-msg bad');
    assert.equal(el.bookShow.disabled, false);
    assert.deepEqual([...el.bookBoard.querySelectorAll('.retry-cell.bad')].map((c) => c.dataset.sq).sort(), [wrong.uci.slice(0, 2), wrong.uci.slice(2, 4)].sort());
    assert.equal(el.bookBoard.querySelectorAll('.retry-cell.good').length, 0);
    assert.equal(el.bookOptions.querySelector(`.book-option[data-san="${wrong.san}"]`).classList.contains('bad'), true);

    // The right pick solves the card and moves it to tomorrow.
    el.bookOptions.querySelector(`.book-option[data-san="${first.answer}"]`).click();
    assert.equal(el.bookPrompt.textContent, `right! ${first.answer}`);
    assert.equal(el.bookMsg.textContent, `solved · ${first.opening} · ${first.games} game${first.games === 1 ? '' : 's'}`);
    assert.equal(el.bookMsg.className, 'retry-msg good');
    assert.equal(el.bookShow.disabled, true);
    assert.equal(el.bookNext.disabled, false);
    assert.deepEqual([...el.bookBoard.querySelectorAll('.retry-cell.good')].map((c) => c.dataset.sq).sort(), [first.answerUci.slice(0, 2), first.answerUci.slice(2, 4)].sort());
    assert.equal(el.bookBoard.querySelectorAll('.retry-cell.bad').length, 0);
    assert.equal(el.bookOptions.querySelector(`.book-option[data-san="${first.answer}"]`).classList.contains('good'), true);
    assert.equal([...el.bookOptions.querySelectorAll('.book-option')].every((b) => b.disabled), true);
    assert.equal(el.bookSamples.textContent, '3 due · 1 scheduled');
    assert.equal(el.bookSummary.textContent, '3 due now');

    // Next moves to another due question; show answer reveals it and marks it due again.
    el.bookNext.click();
    const second = api.panel.bookCurrent;
    assert.notEqual(second.id, first.id);
    assert.equal(el.bookPrompt.textContent, `your move · ${moveLabel(second)}`);
    assert.equal(el.bookMsg.textContent, 'pick your move');
    el.bookShow.click();
    assert.equal(el.bookPrompt.textContent, `your move was ${second.answer}`);
    assert.equal(el.bookMsg.textContent, `answer shown · ${second.opening} · ${second.games} game${second.games === 1 ? '' : 's'}`);
    assert.equal(el.bookMsg.className, 'retry-msg bad');
    assert.equal(el.bookShow.disabled, true);
    assert.deepEqual([...el.bookBoard.querySelectorAll('.retry-cell.good')].map((c) => c.dataset.sq).sort(), [second.answerUci.slice(0, 2), second.answerUci.slice(2, 4)].sort());
    assert.equal(el.bookBoard.querySelectorAll('.retry-cell.bad').length, 0);
    assert.equal(el.bookSamples.textContent, '3 due · 1 scheduled');
    el.bookShow.click();
    assert.equal(el.bookPrompt.textContent, `your move was ${second.answer}`, 'show answer twice changes nothing');

    // A single question disables next once the answer is shown.
    window.localStorage.removeItem('chess-wraith-settings-v1:book:tester');
    api.state.reportHistory = [game(1000, 'win', { opening: 'e4', line: ['e4'] })];
    api.refreshPanel();
    assert.equal(el.bookSamples.textContent, '1 due · 0 scheduled');
    const only = api.panel.bookCurrent;
    assert.equal(only.answer, 'e4');
    el.bookOptions.querySelector(`.book-option[data-san="${only.answer}"]`).click();
    assert.equal(el.bookPrompt.textContent, 'right! e4');
    assert.equal(el.bookNext.disabled, true);
    assert.equal(el.bookSummary.textContent, 'next in 1d');
    assert.equal(el.bookSamples.textContent, '0 due · 1 scheduled');

    // A side filter with no games clears both cards.
    window.localStorage.removeItem('chess-wraith-settings-v1:book:tester');
    api.state.reportHistory = games;
    el.statsColor.value = 'black';
    api.refreshPanel();
    assert.equal(el.bookSamples.textContent, 'your openings');
    assert.equal(el.bookPrompt.textContent, 'no questions yet');
    assert.equal(el.bookBoard.hidden, true);
    assert.equal(el.bookOptions.hidden, true);
    assert.equal(el.bandSamples.textContent, 'from your reviews');
    assert.equal(el.bandRows.querySelector('.empty').textContent, 'no flagged moves yet');
    el.statsColor.value = 'all';
    api.refreshPanel();
    assert.equal(el.bookSamples.textContent, '4 due · 0 scheduled');
    assert.equal(el.bandSummary.textContent, 'moves 1-10');
  } finally {
    stop();
  }
});

test('the source, bundle and stylesheet carry the round 152 pieces', () => {
  const bundle = fs.readFileSync(path.join(ROOT, 'chess-wraith.user.js'), 'utf8');
  const markup = read('81-panel-html.js');
  const panel = read('82-panel.js');
  const reportSrc = read('62-report.js');
  const css = read('80-panel-css.js');
  for (const piece of ['data-el="bookSamples"', 'data-el="bookPrompt"', 'data-el="bookBoard"', 'data-el="bookMsg"', 'data-el="bookOptions"', 'data-el="bookShow"', 'data-el="bookNext"', 'data-el="bandSamples"', 'data-el="bandSummary"', 'data-el="bandRows"', 'Book check', 'Move number']) {
    assert.ok(markup.includes(piece), `markup missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['function reportBookPuzzles(', 'function reportBookQueue(', 'function reportMoveBands(', 'function bookStateKey(', 'function readBookState(', 'function saveBookState(', 'BOOK_PUZZLE_PLIES']) {
    assert.ok(reportSrc.includes(piece), `report missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['paintBook(data, account)', 'paintMoveBands(data)', 'reportBookPuzzles(filtered)', 'reportMoveBands(filtered)', "read('bookPuzzles'", "read('moveBands'", '#bookPick(', '#bookShowAnswer(', '#bookNextQuestion(', 'bookShow', 'bookNext', 'bookOptions']) {
    assert.ok(panel.includes(piece), `panel missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['.book-options{', '.book-option{', '.book-option.good{', '.book-option.bad{', '.book-options[hidden]{']) {
    assert.ok(css.includes(piece), `css missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  const block = css.slice(css.indexOf('/* 1.152:'), css.indexOf('/* A 390-440 px window'));
  assert.ok(block.length > 0, 'the round 152 CSS block is there');
  assert.ok(!/gradient|drop-shadow|text-shadow|nt-glow/.test(block), 'the new CSS stays flat');
});
