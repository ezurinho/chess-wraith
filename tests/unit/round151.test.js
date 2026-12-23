// Round 151: the opening tree walks the stored opening lines move by move and
// the mistake squares heatmap shows where the flagged moves of the reviewed
// games land. Older reports without a line or a flagged square stay out.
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
  '{ reportLine, reportOpeningTree, reportMistakeSquares, gameReport, readReport, readReportHistory, reportKey, reportHistoryKey, saveReportHistory }'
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

test('reportLine keeps a clean SAN line and stops at the first bad item', () => {
  assert.deepEqual(report.reportLine(['e4', 'e5', 'Nf3']), ['e4', 'e5', 'Nf3']);
  assert.deepEqual(report.reportLine([' e4 ', 'e5']), ['e4', 'e5'], 'spaces around a move are trimmed');
  assert.deepEqual(report.reportLine(['e4', 5, 'e5']), ['e4'], 'a non-string stops the line');
  assert.deepEqual(report.reportLine(['e4', '', 'e5']), ['e4'], 'an empty move stops the line');
  assert.deepEqual(report.reportLine(['e4', 'e5 e6']), ['e4'], 'a move with a space stops the line');
  assert.deepEqual(report.reportLine(['e4', 'abcdefghijk']), ['e4'], 'a long move stops the line');
  assert.deepEqual(report.reportLine(['e4', 'exd8=Q+']), ['e4', 'exd8=Q+'], 'a promotion with check fits');
  assert.equal(report.reportLine([]), null);
  assert.equal(report.reportLine(null), null);
  assert.equal(report.reportLine('e4'), null);
  assert.equal(report.reportLine([5]), null);
  const long = Array.from({ length: 20 }, (_, i) => `m${i}`);
  assert.equal(report.reportLine(long).length, 16, 'the line is capped at sixteen plies');
});

test('gameReport, readReport and readReportHistory keep the opening line', () => {
  const built = report.gameReport({ result: 'win', at: 1000, line: ['e4', 'e5', 'Nf3'] });
  assert.deepEqual(built.line, ['e4', 'e5', 'Nf3']);
  assert.equal(report.gameReport({ result: 'win' }).line, null, 'a report without a line has none');
  assert.equal(report.gameReport({ result: 'win', line: 'e4' }).line, null);
  assert.equal(report.gameReport({ result: 'win', line: ['e4', 5] }).line.length, 1);

  const store = new Map();
  const previous = global.localStorage;
  global.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key)
  };
  try {
    store.set(report.reportKey('someone'), JSON.stringify(built));
    assert.deepEqual(report.readReport('someone').line, ['e4', 'e5', 'Nf3']);
    store.set(report.reportKey('junk'), JSON.stringify({ result: 'win', line: ['e4', 5] }));
    assert.deepEqual(report.readReport('junk').line, ['e4'], 'a bad item stops the stored line');
    store.set(report.reportHistoryKey('someone'), JSON.stringify([
      { result: 'win', line: ['e4', 'e5'], at: 1 },
      { result: 'loss', line: 'e4', at: 2 },
      { result: 'draw', at: 3 }
    ]));
    const history = report.readReportHistory('someone');
    assert.deepEqual(history.map((item) => item.line), [['e4', 'e5'], null, null]);
    report.saveReportHistory('someone', history);
    assert.deepEqual(report.readReportHistory('someone').map((item) => item.line), [['e4', 'e5'], null, null]);
  } finally {
    global.localStorage = previous;
  }
});

test('reportOpeningTree walks the stored lines and scores every branch', () => {
  const games = [
    game(1000, 'win', { line: ['e4', 'e5', 'Nf3', 'Nc6'] }),
    game(2000, 'win', { line: ['e4', 'e5', 'Nf3', 'Nc6'] }),
    game(3000, 'draw', { line: ['e4', 'e5', 'Nf3', 'Nf6'] }),
    game(4000, 'loss', { line: ['e4', 'c5', 'Nf3'] }),
    game(5000, 'win', { line: ['d4', 'd5', 'c4'] }),
    game(6000, 'loss', { line: ['e4', 'e5', 'Bc4'] }),
    game(7000, 'loss', { line: ['e4', 'c5'] }),
    game(8000, 'loss', { line: ['e4', 'c5'] }),
    game(9000, 'win'),
    game(10000, 'win', { line: [] }),
    game(11000, 'win', { line: 'e4' }),
    game(12000, 'win', { line: ['c4'] })
  ];
  const root = report.reportOpeningTree(games, []);
  assert.equal(root.games, 9, 'games without a stored line stay out');
  assert.equal(root.label, '9 games');
  assert.equal(root.detail, '9 games with a stored opening line.');
  assert.equal(root.line, '');
  assert.deepEqual(root.node, { games: 9, wins: 4, draws: 1, losses: 4, score: 50 });
  assert.deepEqual(root.children.map((row) => [row.san, row.games, row.score]), [['e4', 7, 36], ['c4', 1, 100], ['d4', 1, 100]], 'equal games sort by move name');

  const e4 = report.reportOpeningTree(games, ['e4']);
  assert.equal(e4.line, '1. e4');
  assert.deepEqual(e4.path, ['e4']);
  assert.deepEqual(e4.node, { games: 7, wins: 2, draws: 1, losses: 4, score: 36 });
  assert.deepEqual(e4.children.map((row) => [row.san, row.games, row.score]), [['e5', 4, 63], ['c5', 3, 0]]);

  const e5 = report.reportOpeningTree(games, ['e4', 'e5']);
  assert.equal(e5.line, '1. e4 e5');
  assert.deepEqual(e5.node, { games: 4, wins: 2, draws: 1, losses: 1, score: 63 });
  assert.deepEqual(e5.children.map((row) => [row.san, row.games, row.score]), [['Nf3', 3, 83], ['Bc4', 1, 0]]);

  const nf3 = report.reportOpeningTree(games, ['e4', 'e5', 'Nf3']);
  assert.equal(nf3.line, '1. e4 e5 2. Nf3');
  assert.deepEqual(nf3.node, { games: 3, wins: 2, draws: 1, losses: 0, score: 83 });
  assert.deepEqual(nf3.children.map((row) => [row.san, row.games, row.score]), [['Nc6', 2, 100], ['Nf6', 1, 50]]);

  const nc6 = report.reportOpeningTree(games, ['e4', 'e5', 'Nf3', 'Nc6']);
  assert.equal(nc6.line, '1. e4 e5 2. Nf3 Nc6');
  assert.deepEqual(nc6.node, { games: 2, wins: 2, draws: 0, losses: 0, score: 100 });
  assert.deepEqual(nc6.children, [], 'the stored line ends here');

  // A missing or non-string step stops at the last valid node.
  assert.deepEqual(report.reportOpeningTree(games, ['e4', 'e5', 'Nf3', 'Nc6', 'Qh5']).path, ['e4', 'e5', 'Nf3', 'Nc6']);
  assert.deepEqual(report.reportOpeningTree(games, ['e4', 5, 'e5']).path, ['e4']);
  assert.deepEqual(report.reportOpeningTree(games, 'e4').path, []);
  assert.deepEqual(report.reportOpeningTree(games, null).path, []);

  const d4 = report.reportOpeningTree(games, ['d4']);
  assert.equal(d4.line, '1. d4');
  assert.deepEqual(d4.node, { games: 1, wins: 1, draws: 0, losses: 0, score: 100 });
  assert.deepEqual(d4.children.map((row) => [row.san, row.games, row.score]), [['d5', 1, 100]]);

  const one = report.reportOpeningTree([games[0]], []);
  assert.equal(one.label, '1 game');
  assert.equal(one.detail, '1 game with a stored opening line.');
  assert.equal(one.node.score, 100);

  for (const empty of [report.reportOpeningTree([], []), report.reportOpeningTree(null, null), report.reportOpeningTree([null, {}, { result: 'loss' }], [])]) {
    assert.equal(empty.games, 0);
    assert.equal(empty.label, 'no lines yet');
    assert.equal(empty.detail, 'Finish a game to build the opening tree.');
    assert.equal(empty.line, '');
    assert.equal(empty.node.score, null);
    assert.deepEqual(empty.children, []);
  }
});

test('reportMistakeSquares counts where flagged moves land', () => {
  const games = [
    game(1000, 'win', { review: { errors: 2, flagged: [{ uci: 'e2e4', loss: 120 }, { uci: 'g1f3', loss: 60 }] } }),
    game(2000, 'win', { review: { errors: 2, flagged: [{ uci: 'e2e4', loss: 200 }, { uci: 'd2d4', loss: 80 }] } }),
    game(3000, 'draw', { review: { errors: 3, flagged: [{ uci: 'e2e4', loss: 50 }, { uci: 'b1c3', loss: 70 }, { uci: 'a2a3', loss: 30 }] } }),
    game(4000, 'loss', { review: { errors: 2, flagged: [{ uci: 'e2e4', loss: 100 }, { uci: 'd2d4', loss: 40 }] } }),
    game(5000, 'loss', { review: { errors: 2, flagged: [{ uci: 'e2e4', loss: 150 }, { uci: 'd2d4', loss: 50 }] } }),
    game(6000, 'loss', { review: { errors: 2, flagged: [{ uci: 'e2e4', loss: 90 }, { uci: 'd2d4', loss: 60 }] } }),
    game(7000, 'win', { review: { errors: 1 } }),
    game(8000, 'win', { review: null }),
    game(9000, 'win', { review: { errors: 1, flagged: 'junk' } }),
    game(10000, 'win', { review: { errors: 1, flagged: [null, 'x', { uci: 'bad', loss: 100 }, { uci: '', loss: 100 }, { uci: 'e7e8q', loss: 'junk' }] } })
  ];
  const all = report.reportMistakeSquares(games);
  assert.equal(all.games, 9, 'only reviewed games count');
  assert.equal(all.moves, 14);
  assert.equal(all.squares, 6);
  assert.equal(all.totalLoss, 1100);
  assert.equal(all.max, 6);
  assert.equal(all.label, '14 moves · 6 squares');
  assert.equal(all.detail, 'Most mistakes land on e4: 6 moves, -710 cp.');
  assert.deepEqual(all.rows.map((row) => [row.square, row.moves, row.loss]), [
    ['e4', 6, 710], ['d4', 4, 230], ['c3', 1, 70], ['f3', 1, 60], ['a3', 1, 30], ['e8', 1, 0]
  ]);
  assert.equal(all.top.square, 'e4');

  const one = report.reportMistakeSquares([game(1000, 'win', { review: { errors: 1, flagged: [{ uci: 'e2e4', loss: 120 }] } })]);
  assert.equal(one.moves, 1);
  assert.equal(one.squares, 1);
  assert.equal(one.label, '1 move · 1 square');
  assert.equal(one.detail, 'Most mistakes land on e4: 1 move, -120 cp.');

  // Equal moves and equal loss break the tie by square name.
  const tied = report.reportMistakeSquares([game(1000, 'win', { review: { errors: 2, flagged: [{ uci: 'e2e4', loss: 60 }, { uci: 'd2d4', loss: 60 }] } })]);
  assert.deepEqual(tied.rows.map((row) => row.square), ['d4', 'e4']);

  for (const empty of [report.reportMistakeSquares([]), report.reportMistakeSquares(null), report.reportMistakeSquares([null, {}, { result: 'loss' }, { result: 'loss', review: { flagged: [] } }])]) {
    assert.equal(empty.moves, 0);
    assert.equal(empty.squares, 0);
    assert.equal(empty.totalLoss, 0);
    assert.equal(empty.max, 0);
    assert.equal(empty.top, null);
    assert.equal(empty.label, 'from your reviews');
    assert.equal(empty.detail, 'No flagged move with a square yet.');
    assert.deepEqual(empty.rows, []);
  }
});

test('the panel boots with the opening tree and mistake squares cards', () => {
  const { api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    api.state.autoPlay = false;
    api.state.thinking = true;
    api.panel.setTab('stats', false);
    const el = api.panel.el;

    // No games: honest empty states on both cards.
    api.refreshPanel();
    assert.equal(el.treeSamples.textContent, 'no lines yet');
    assert.equal(el.treeLine.textContent, 'start of the tree');
    assert.equal(el.treeSummary.textContent, '–');
    assert.equal(el.treeBack.disabled, true);
    assert.equal(el.treeStart.disabled, true);
    assert.equal(el.treeMoves.querySelector('.empty').textContent, 'no opening lines yet');
    assert.equal(el.squareSamples.textContent, 'from your reviews');
    assert.equal(el.squareSummary.textContent, '–');
    assert.equal(el.squareHeat.children.length, 64);
    assert.equal(el.squareHeat.querySelectorAll('.heat-cell').length, 64);
    assert.equal(el.squareHeat.querySelectorAll('[class*="h1"],[class*="h2"],[class*="h3"]').length, 0);
    assert.equal(el.squareRows.querySelector('.empty').textContent, 'no flagged moves yet');

    const games = [
      game(1000, 'win', { line: ['e4', 'e5', 'Nf3', 'Nc6'], review: { errors: 2, flagged: [{ uci: 'e2e4', loss: 120 }, { uci: 'g1f3', loss: 60 }] } }),
      game(2000, 'win', { line: ['e4', 'e5', 'Nf3', 'Nc6'], review: { errors: 2, flagged: [{ uci: 'e2e4', loss: 200 }, { uci: 'd2d4', loss: 80 }] } }),
      game(3000, 'draw', { line: ['e4', 'e5', 'Nf3', 'Nf6'], review: { errors: 3, flagged: [{ uci: 'e2e4', loss: 50 }, { uci: 'b1c3', loss: 70 }, { uci: 'a2a3', loss: 30 }] } }),
      game(4000, 'loss', { line: ['e4', 'c5', 'Nf3'], review: { errors: 2, flagged: [{ uci: 'e2e4', loss: 100 }, { uci: 'd2d4', loss: 40 }] } }),
      game(5000, 'win', { line: ['d4', 'd5', 'c4'], review: { errors: 1 } }),
      game(6000, 'loss', { line: ['e4', 'e5', 'Bc4'], review: { errors: 1 } }),
      game(7000, 'loss', { line: ['e4', 'c5'], review: { errors: 2, flagged: [{ uci: 'e2e4', loss: 150 }, { uci: 'd2d4', loss: 50 }] } }),
      game(8000, 'loss', { line: ['e4', 'c5'], review: { errors: 2, flagged: [{ uci: 'e2e4', loss: 90 }, { uci: 'd2d4', loss: 60 }] } })
    ];
    api.state.reportHistory = games;
    api.refreshPanel();
    assert.equal(el.treeSamples.textContent, '8 games');
    assert.equal(el.treeLine.textContent, 'start of the tree');
    assert.equal(el.treeSummary.textContent, '8 games · 3W 1D 4L · 44% score');
    assert.equal(el.treeBack.disabled, true);
    const rootMoves = [...el.treeMoves.querySelectorAll('.tree-move')];
    assert.deepEqual(rootMoves.map((node) => node.dataset.san), ['e4', 'd4']);
    assert.equal(rootMoves[0].querySelector('b').textContent, '36%');
    assert.equal(rootMoves[0].querySelector('b').className, 'bad');
    assert.equal(rootMoves[0].querySelector('i').textContent, '7 games');
    assert.equal(rootMoves[1].querySelector('b').textContent, '100%');
    assert.equal(rootMoves[1].querySelector('b').className, '', 'one game is not enough to color a branch');

    // Walk e4 -> e5 -> Nf3 -> Nc6 and back with the buttons.
    rootMoves[0].click();
    assert.equal(el.treeLine.textContent, '1. e4');
    assert.equal(el.treeSummary.textContent, '7 games · 2W 1D 4L · 36% score');
    assert.equal(el.treeBack.disabled, false);
    assert.equal(el.treeStart.disabled, false);
    const e4Moves = [...el.treeMoves.querySelectorAll('.tree-move')];
    assert.deepEqual(e4Moves.map((node) => node.dataset.san), ['e5', 'c5']);
    assert.equal(e4Moves[0].querySelector('b').textContent, '63%');
    assert.equal(e4Moves[0].querySelector('b').className, 'good');
    assert.equal(e4Moves[1].querySelector('b').textContent, '0%');
    assert.equal(e4Moves[1].querySelector('b').className, 'bad');
    e4Moves[0].click();
    assert.equal(el.treeLine.textContent, '1. e4 e5');
    assert.equal(el.treeSummary.textContent, '4 games · 2W 1D 1L · 63% score');
    [...el.treeMoves.querySelectorAll('.tree-move')][0].click();
    assert.equal(el.treeLine.textContent, '1. e4 e5 2. Nf3');
    assert.equal(el.treeSummary.textContent, '3 games · 2W 1D 0L · 83% score');
    [...el.treeMoves.querySelectorAll('.tree-move')][0].click();
    assert.equal(el.treeLine.textContent, '1. e4 e5 2. Nf3 Nc6');
    assert.equal(el.treeSummary.textContent, '2 games · 2W 0D 0L · 100% score');
    assert.equal(el.treeMoves.querySelector('.empty').textContent, 'end of line');
    el.treeBack.click();
    assert.equal(el.treeLine.textContent, '1. e4 e5 2. Nf3');
    assert.equal(el.treeSummary.textContent, '3 games · 2W 1D 0L · 83% score');
    el.treeStart.click();
    assert.equal(el.treeLine.textContent, 'start of the tree');
    assert.equal(el.treeSummary.textContent, '8 games · 3W 1D 4L · 44% score');
    assert.equal(el.treeBack.disabled, true);

    // Mistake squares: 64 cells, hot squares colored and counted, top rows.
    assert.equal(el.squareSamples.textContent, '13 moves · 5 squares');
    assert.equal(el.squareSummary.textContent, 'e4 · 6 moves');
    assert.equal(el.squareSummary.title, 'Most mistakes land on e4: 6 moves, -710 cp.');
    const cells = [...el.squareHeat.querySelectorAll('.heat-cell')];
    assert.equal(cells.length, 64);
    const cell = (sq) => cells.find((node) => node.getAttribute('aria-label') && node.getAttribute('aria-label').startsWith(`${sq}:`));
    assert.equal(cell('e4').textContent, '6');
    assert.equal(cell('e4').classList.contains('h3'), true);
    assert.equal(cell('e4').classList.contains('light'), true);
    assert.equal(cell('d4').textContent, '4');
    assert.equal(cell('d4').classList.contains('h2'), true);
    assert.equal(cell('d4').classList.contains('dark'), true);
    assert.equal(cell('c3').textContent, '1');
    assert.equal(cell('c3').classList.contains('h1'), true);
    assert.equal(cell('a8'), undefined, 'a quiet square has no label');
    const heatRows = [...el.squareRows.querySelectorAll('.heat-row')];
    assert.equal(heatRows.length, 4);
    assert.deepEqual(heatRows.map((row) => [...row.children].map((node) => node.textContent)), [
      ['e4', '6 moves', '-710 cp'],
      ['d4', '4 moves', '-230 cp'],
      ['c3', '1 move', '-70 cp'],
      ['f3', '1 move', '-60 cp']
    ]);

    // The Stats memo keeps both reports for the same archive and filter.
    const first = api.panel.statsMemo;
    assert.ok(first && first.values.has('openingTree:'), 'the memo keeps the opening tree');
    assert.ok(first.values.has('mistakeSquares'), 'the memo keeps the mistake squares');
    api.refreshPanel();
    assert.equal(api.panel.statsMemo, first, 'a repaint on the same archive reuses the memo');

    // A side filter with no games clears both cards and resets the walk.
    el.statsColor.value = 'black';
    api.refreshPanel();
    assert.equal(el.treeSamples.textContent, 'no lines yet');
    assert.equal(el.treeLine.textContent, 'start of the tree');
    assert.equal(el.treeSummary.textContent, '–');
    assert.equal(el.treeMoves.querySelector('.empty').textContent, 'no opening lines yet');
    assert.equal(el.squareSamples.textContent, 'from your reviews');
    assert.equal(el.squareSummary.textContent, '–');
    assert.equal(el.squareRows.querySelector('.empty').textContent, 'no flagged moves yet');
    el.statsColor.value = 'all';
    api.refreshPanel();
    assert.equal(el.treeSummary.textContent, '8 games · 3W 1D 4L · 44% score');
    assert.equal(el.squareSummary.textContent, 'e4 · 6 moves');
  } finally {
    stop();
  }
});

test('the source, bundle and stylesheet carry the round 151 pieces', () => {
  const bundle = fs.readFileSync(path.join(ROOT, 'chess-wraith.user.js'), 'utf8');
  const markup = read('81-panel-html.js');
  const panel = read('82-panel.js');
  const reportSrc = read('62-report.js');
  const scanSrc = read('96-scan.js');
  const css = read('80-panel-css.js');
  for (const piece of ['data-el="treeSamples"', 'data-el="treeLine"', 'data-el="treeSummary"', 'data-el="treeBack"', 'data-el="treeStart"', 'data-el="treeMoves"', 'data-el="squareSamples"', 'data-el="squareSummary"', 'data-el="squareHeat"', 'data-el="squareRows"', 'Opening tree', 'Mistake squares']) {
    assert.ok(markup.includes(piece), `markup missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['function reportLine(', 'function reportOpeningTree(', 'function reportMistakeSquares(', 'line: reportLine(o.line)', 'line: reportLine(parsed.line)', 'line: reportLine(item.line)', 'REPORT_LINE_PLIES']) {
    assert.ok(reportSrc.includes(piece), `report missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['line: openingPrefix(snapshot, 16)']) {
    assert.ok(scanSrc.includes(piece), `scan missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['paintOpeningTree(data)', 'paintMistakeSquares(data)', 'reportOpeningTree(filtered', 'reportMistakeSquares(filtered)', "read('mistakeSquares'", 'openingTree:', 'treeBack', 'treeStart']) {
    assert.ok(panel.includes(piece), `panel missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['.tree-move{', '.tree-line{', '.tree-bar{', '.heat-grid{', '.heat-cell{', '.heat-cell.h1.light{', '.heat-cell.h2.dark{', '.heat-cell.h3.light{', '.heat-row{']) {
    assert.ok(css.includes(piece), `css missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  const block = css.slice(css.indexOf('/* 1.151:'), css.indexOf('/* A 390-440 px window'));
  assert.ok(block.length > 0, 'the round 151 CSS block is there');
  assert.ok(!/gradient|drop-shadow|text-shadow|nt-glow/.test(block), 'the new CSS stays flat');
});
