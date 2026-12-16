// Round 62: one line of game review. The Moves card counts the quality bands of
// the moves it already graded and names the move that cost the most; the game
// report keeps the blunder count so the archive can say how many blunders a
// game had instead of hiding them inside one average.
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
  '{ moveLogSummary, moveNumberLabel, moveQuality, gameReport, reportSummary, reportCsv, readReport, readReportHistory, reportKey, reportHistoryKey }'
);

const FRAGMENTS = [
  '10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '40-board.js',
  '45-overlay.js', '50-engine.js', '55-pace.js', '60-analysis.js', '62-report.js',
  '65-afk.js', '70-input.js', '80-panel.js', '90-boot.js'
];

function boot() {
  return bootSource(FRAGMENTS.map(read).join('\n'));
}

test('the moves summary counts each quality band and names the worst move', () => {
  const log = [
    { ply: 1, side: 'w', san: 'e4', loss: 4 },
    { ply: 2, side: 'b', san: 'e5', loss: 20 },
    { ply: 3, side: 'w', san: 'Nf3', loss: 40 },
    { ply: 4, side: 'b', san: 'Nc6', loss: 80 },
    { ply: 5, side: 'w', san: 'Ng5', loss: 180 },
    { ply: 6, side: 'b', san: 'Nf6', loss: null }
  ];
  const summary = api.moveLogSummary(log);
  assert.equal(summary.moves, 6);
  assert.equal(summary.scored, 5, 'the unpriced move is not a clean move');
  assert.equal(summary.unrated, 1);
  assert.deepEqual(
    [summary.clean, summary.good, summary.inaccuracy, summary.mistake, summary.blunder],
    [1, 1, 1, 1, 1]
  );
  assert.equal(summary.worst.loss, 180);
  assert.equal(summary.worst.san, 'Ng5');
  assert.equal(summary.worst.side, 'w');
  assert.equal(summary.worst.ply, 5);
  assert.equal(summary.worst.label, 'blunder');
  // A summary with no scored move names nobody as the worst.
  const empty = api.moveLogSummary([{ ply: 1, side: 'w', san: 'e4', loss: null }]);
  assert.equal(empty.scored, 0);
  assert.equal(empty.worst, null);
  assert.equal(api.moveLogSummary([]).worst, null);
  assert.equal(api.moveLogSummary(null).scored, 0, 'a missing log is an empty summary');
  assert.equal(api.moveLogSummary([null, 'e4', {}, { loss: true }]).scored, 0,
    'a string, a null and a boolean are not priced moves');
});

test('a tied worst move names the earlier one, not the repeat', () => {
  const summary = api.moveLogSummary([
    { ply: 9, side: 'w', san: 'Qh5', loss: 220 },
    { ply: 5, side: 'b', san: 'Ng5', loss: 220 },
    { ply: 7, side: 'w', san: 'Bb5', loss: 30 }
  ]);
  assert.equal(summary.worst.ply, 5, 'the move that started the slide is the one named');
  assert.equal(summary.worst.san, 'Ng5');
  assert.equal(summary.blunder, 2);
  // A smaller loss never replaces the worst one, whichever order it arrives in.
  const clean = api.moveLogSummary([
    { ply: 1, side: 'w', san: 'e4', loss: 9 },
    { ply: 3, side: 'w', san: 'Nf3', loss: 2 }
  ]);
  assert.equal(clean.worst.san, 'e4');
  assert.equal(clean.worst.loss, 9);
  assert.equal(clean.blunder, 0);
});

test('a move number carries the side, not the ply parity', () => {
  assert.equal(api.moveNumberLabel(1, 'w'), '1.');
  assert.equal(api.moveNumberLabel(2, 'b'), '1…');
  assert.equal(api.moveNumberLabel(3, 'w'), '2.');
  assert.equal(api.moveNumberLabel(12, 'b'), '6…');
  assert.equal(api.moveNumberLabel(0, 'b'), '1…', 'a missing ply is move one, not zero');
  assert.equal(api.moveNumberLabel('x', 'w'), '1.');
  assert.equal(api.moveNumberLabel(5, undefined), '3.', 'an unknown side prints the white form');
});

test('a game report counts the blunders over the loss list', () => {
  // 100 cp is still a mistake; over 100 is a blunder, the same cut the chip uses.
  const report = api.gameReport({
    result: 'win',
    moves: 60,
    myLosses: [5, 100, 101, 250, 60],
    oppLosses: [10, 10, 10, 10, 130]
  });
  assert.equal(report.blunders, 2);
  assert.equal(report.myAcpl, 103, '(5+100+101+250+60)/5 rounds to 103');
  // Zero is a real answer when the losses were assessed, and a missing sample
  // is null when none were: one clean game is not a perfect game.
  assert.equal(api.gameReport({ result: 'win', myLosses: [3, 4, 5, 6, 7] }).blunders, 0);
  assert.equal(api.gameReport({ result: 'win', myLosses: [] }).blunders, null);
  assert.equal(api.gameReport({ result: 'win' }).blunders, null);
  assert.equal(api.gameReport({ result: 'win', myLosses: [true, true, true, true, true] }).blunders, null,
    'a boolean is not a loss sample, so it is not a blunder count either');
  assert.equal(api.gameReport({ result: 'win', myLosses: [900, 900, 900, 900, 900] }).blunders, 5,
    'a capped 600 cp loss is still a blunder');
});

test('a stored blunder count keeps its zero and the summary divides by the games that have one', () => {
  const store = new Map();
  const previous = global.localStorage;
  global.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key)
  };
  try {
    store.set(api.reportHistoryKey('someone'), JSON.stringify([
      { result: 'win', blunders: 0, at: 1 },
      { result: 'loss', blunders: 2, at: 2 },
      { result: 'win', blunders: '3', at: 3 },
      { result: 'win', at: 4 },
      { result: 'draw', blunders: -1, at: 5 },
      { result: 'win', blunders: true, at: 6 }
    ]));
    const list = api.readReportHistory('someone');
    assert.deepEqual(list.map((item) => item.blunders), [0, 2, 3, null, null, null]);
    store.set(api.reportKey('someone'), JSON.stringify({ result: 'win', blunders: 0, at: 1 }));
    assert.equal(api.readReport('someone').blunders, 0, 'a stored zero reads back as zero');
    store.set(api.reportKey('someone'), JSON.stringify({ result: 'win', at: 1 }));
    assert.equal(api.readReport('someone').blunders, null, 'a missing count is not a zero');
    const csv = api.reportCsv([
      { result: 'win', blunders: 0, at: 1700000000000 },
      { result: 'loss', at: 1700000001000 }
    ]);
    const rows = csv.split('\r\n');
    const head = rows[0].split(',');
    const col = head.indexOf('blunders');
    assert.ok(col >= 0, 'the export carries a blunders column');
    assert.equal(rows[1].split(',')[col], '0', 'a zero blunder count exports as zero');
    assert.equal(rows[2].split(',')[col], '', 'a missing count is an empty cell');
    const summary = api.reportSummary([
      { result: 'win', blunders: 0 },
      { result: 'loss', blunders: 2 },
      { result: 'win', blunders: 3 },
      { result: 'win' }
    ]);
    assert.equal(summary.blunders, 5, 'the game without the field is not in the sum');
    assert.equal(summary.blundersPerGame, 1.7, '5 over the 3 games that recorded a count');
    const none = api.reportSummary([{ result: 'win', myAcpl: 12 }]);
    assert.equal(none.blunders, null);
    assert.equal(none.blundersPerGame, null);
    assert.equal(api.reportSummary([]).blunders, null);
  } finally {
    global.localStorage = previous;
  }
});

test('the Moves card prints the quality line above the list', () => {
  const { api: booted, stop } = boot();
  try {
    booted.state.autoPlay = false;
    booted.panel.render({
      ...booted.statusView(),
      moveLog: [
        { ply: 1, side: 'w', san: 'e4', loss: 4 },
        { ply: 2, side: 'b', san: 'e5', loss: 20 },
        { ply: 3, side: 'w', san: 'Nf3', loss: 40 },
        { ply: 4, side: 'b', san: 'Nc6', loss: 80 },
        { ply: 5, side: 'w', san: 'Ng5', loss: 180 },
        { ply: 6, side: 'b', san: 'Nf6', loss: null }
      ]
    });
    const line = booted.panel.el.moveLogSummary;
    assert.equal(line.textContent, '1 clean · 1 good · 1 inaccuracy · 1 mistake · 1 blunder · worst 3. Ng5 · 180 cp');
    assert.equal(line.dataset.state, 'rated');
    assert.equal(line.getAttribute('role'), 'status');
    assert.equal(line.getAttribute('aria-label'),
      'Game quality: 1 clean, 1 good, 1 inaccuracy, 1 mistake, 1 blunder. Worst move 3. Ng5 lost 180 centipawns.');
    // The list itself is unchanged: the summary is a line, not a replacement.
    assert.equal(booted.panel.el.moveLog.querySelectorAll('.mlrow').length, 6);
    // A clean game still names its worst move; an empty log is a waiting state.
    booted.panel.render({
      ...booted.statusView(),
      moveLog: [
        { ply: 3, side: 'w', san: 'Nf3', loss: 2 },
        { ply: 5, side: 'w', san: 'Bc4', loss: 9 }
      ]
    });
    assert.equal(line.textContent, '2 clean · worst 3. Bc4 · 9 cp');
    booted.panel.render({ ...booted.statusView(), moveLog: [] });
    assert.equal(line.textContent, 'no graded move yet');
    assert.equal(line.dataset.state, 'empty');
    assert.equal(line.getAttribute('aria-label'), 'Game quality: no graded move yet');
  } finally {
    stop();
  }
});

test('the Stats form card shows the blunder total and the per-game rate', () => {
  const { api: booted, stop } = boot();
  try {
    booted.state.autoPlay = false;
    booted.panel.render(Object.assign(booted.statusView(), {
      reportHistory: [
        { result: 'win', moves: 40, blunders: 0, at: 1 },
        { result: 'loss', moves: 40, blunders: 3, at: 2 },
        { result: 'draw', moves: 40, blunders: 1, at: 3 },
        { result: 'win', moves: 40, at: 4 }
      ]
    }));
    assert.equal(booted.panel.el.statsBlunders.textContent, '4 · 1.3/game');
    assert.match(booted.panel.el.statsBlunders.title, /more than 100 centipawns/);
    // No game recorded a count: a dash, not zero blunders.
    booted.panel.render(Object.assign(booted.statusView(), {
      reportHistory: [{ result: 'win', moves: 40, at: 1 }]
    }));
    assert.equal(booted.panel.el.statsBlunders.textContent, '–');
    booted.panel.render(Object.assign(booted.statusView(), { reportHistory: [] }));
    assert.equal(booted.panel.el.statsBlunders.textContent, '–');
  } finally {
    stop();
  }
});
