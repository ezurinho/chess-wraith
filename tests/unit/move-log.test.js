// The Moves card: every move of this game that landed is kept with its SAN and
// the centipawns it cost. A decided position is never priced, so it stays
// unrated instead of showing a clean it did not earn.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { bootSource } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const FRAGMENTS = [
  '10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '40-board.js',
  '45-overlay.js',
  '50-engine.js', '55-pace.js', '60-analysis.js', '62-report.js', '65-afk.js', '70-input.js',
  '80-panel.js', '90-boot.js'
];
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function boot() {
  return bootSource(FRAGMENTS.map(read).join('\n'));
}

test('a graded entry names the move in SAN and starts unrated', () => {
  const { api, stop } = boot();
  try {
    const snap = api.Chess.parseFen(START_FEN);
    snap.plyCount = 0;
    const e4 = api.gradedMoveEntry(snap, 'e2e4');
    assert.equal(e4.ply, 1);
    assert.equal(e4.side, 'w');
    assert.equal(e4.san, 'e4');
    assert.equal(e4.loss, null);
    const nf3 = api.gradedMoveEntry(snap, 'g1f3');
    assert.equal(nf3.san, 'Nf3');
    assert.equal(nf3.loss, null);
    assert.equal(api.gradedMoveEntry(snap, 'e2e4').loss, null, 'an unmeasured move is not zero');
  } finally {
    stop();
  }
});

test('a landed move with its price joins the log and a new game clears it', () => {
  const { api, stop } = boot();
  try {
    const snap = api.Chess.parseFen(START_FEN);
    snap.plyCount = 0;
    api.settleLandedMove(null, snap, { cpLoss: 35, beforeCp: null }, 'e2e4');
    const log = api.state.moveLog;
    assert.equal(log.length, 1);
    assert.equal(log[0].ply, 1);
    assert.equal(log[0].side, 'w');
    assert.equal(log[0].san, 'e4');
    assert.equal(log[0].loss, 35);
    assert.equal(api.state.myCpLosses[0], 35, 'the loss still feeds the ACPL');
    const view = api.statusView();
    assert.equal(view.moveLog.length, 1, 'the panel view carries the log');
    api.onNewGame();
    assert.equal(api.state.moveLog.length, 0, 'a new game starts with no graded moves');
    assert.equal(api.statusView().moveLog.length, 0);
  } finally {
    stop();
  }
});

test('the panel paints newest first, labels the side and shows the count', () => {
  const { api, stop } = boot();
  try {
    api.state.moveLog = [];
    for (let i = 1; i <= 45; i += 1) {
      api.pushMyLoss(10);
      api.state.moveLog.push({ ply: i, side: i % 2 ? 'w' : 'b', san: `M${i}`, loss: 10 });
    }
    // The panel paints newest first and labels the move number by side.
    api.panel.render({ ...api.statusView(), moveLog: api.state.moveLog.slice(-40) });
    const rows = api.panel.el.moveLog.querySelectorAll('.mlrow');
    assert.equal(rows.length, 40);
    assert.match(api.panel.el.moveLogCount.textContent, /40 this game/);
    const first = rows[0];
    assert.equal(first.querySelector('.msan').textContent, 'M45');
    assert.equal(first.querySelector('b').textContent, '23.');
    const second = rows[1];
    assert.equal(second.querySelector('b').textContent, '22…');
    assert.equal(first.querySelector('.mq').textContent, 'clean');
    assert.equal(first.querySelector('.mcp').textContent, '10 cp');
  } finally {
    stop();
  }
});

test('quality chips follow the centipawn scale and unrated stays plain', () => {
  const { api, stop } = boot();
  try {
    api.panel.render({
      ...api.statusView(),
      moveLog: [
        { ply: 1, side: 'w', san: 'e4', loss: 4 },
        { ply: 3, side: 'w', san: 'Nf3', loss: 20 },
        { ply: 5, side: 'w', san: 'Bc4', loss: 40 },
        { ply: 7, side: 'w', san: 'Ng5', loss: 80 },
        { ply: 9, side: 'w', san: 'Qh5', loss: 180 },
        { ply: 11, side: 'w', san: 'Qxf7', loss: null }
      ]
    });
    const rows = Array.from(api.panel.el.moveLog.querySelectorAll('.mlrow'));
    assert.equal(rows.length, 6);
    const newestFirst = rows.map((row) => row.querySelector('.msan').textContent);
    assert.deepEqual(newestFirst, ['Qxf7', 'Qh5', 'Ng5', 'Bc4', 'Nf3', 'e4']);
    const chips = rows.map((row) => `${row.querySelector('.mq').textContent}:${row.querySelector('.mq').className}`);
    assert.deepEqual(chips, [
      'unrated:mq',
      'blunder:mq bad',
      'mistake:mq bad',
      'inaccuracy:mq warn',
      'good:mq good',
      'clean:mq good'
    ]);
    assert.equal(rows[0].querySelector('.mcp').textContent, '–', 'a decided move is not priced');
    assert.equal(api.panel.el.moveLog.getAttribute('aria-label'), 'Your graded moves in this game, newest first: 6');
  } finally {
    stop();
  }
});

test('an empty log says so instead of looking like a played game', () => {
  const { api, stop } = boot();
  try {
    api.panel.render({ ...api.statusView(), moveLog: [] });
    assert.equal(api.panel.el.moveLog.querySelectorAll('.mlrow').length, 0);
    assert.equal(api.panel.el.moveLog.querySelector('.empty').textContent, 'no move played yet');
    assert.equal(api.panel.el.moveLogCount.textContent, 'graded live');
    api.panel.render({ ...api.statusView(), moveLog: undefined });
    assert.equal(api.panel.el.moveLog.querySelector('.empty').textContent, 'no move played yet');
  } finally {
    stop();
  }
});
