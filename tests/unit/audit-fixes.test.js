// Audit HOME-3 fixes: auto-play retries after swallowed clicks instead of
// hanging on autoMovedFen, statusView hands the panel a defensive moveLog copy,
// and probeOpeningMove never reuses a stale probe line for the same position.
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
  '45-overlay.js', '50-engine.js', '55-pace.js', '60-analysis.js', '62-report.js',
  '65-afk.js', '70-input.js', '80-panel.js', '90-boot.js'
];

function boot(editSource = null) {
  let source = FRAGMENTS.map(read).join('\n');
  if (editSource) source = editSource(source);
  return bootSource(source);
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(check, budgetMs = 8000, stepMs = 20) {
  const deadline = Date.now() + budgetMs;
  while (Date.now() < deadline) {
    if (check()) return true;
    await wait(stepMs);
  }
  return false;
}

test('statusView hands the panel a copy of moveLog, not the live array', () => {
  const { api, stop } = boot();
  try {
    api.state.moveLog = [{ ply: 1, side: 'w', san: 'e4', loss: 3 }];
    const view = api.statusView();
    assert.notEqual(view.moveLog, api.state.moveLog, 'the panel gets its own array');
    assert.deepEqual(view.moveLog, api.state.moveLog);
    view.moveLog.push({ ply: 2, side: 'b', san: 'e5', loss: 0 });
    assert.equal(api.state.moveLog.length, 1, 'mutating the view does not touch the game log');
    const bootSourceText = read('90-boot.js');
    const statusStart = bootSourceText.indexOf('function statusView()');
    const statusEnd = bootSourceText.indexOf('\nfunction refreshPanel()', statusStart);
    const body = bootSourceText.slice(statusStart, statusEnd);
    assert.equal((body.match(/^\s*moveLog:/gm) || []).length, 1, 'statusView defines moveLog once');
  } finally {
    stop();
  }
});

test('a failed probe does not reuse the previous probe line for the same position', async () => {
  const { api, stop } = boot();
  try {
    const snap = api.state.snapshot;
    assert.ok(snap && snap.fen, 'boot read the board');
    api.state.autoPlay = true;
    api.state.autoMovedFen = snap.fen;
    api.state.probes = 0;
    api.state.probedKey = '';
    api.state.probeLine = null;
    const result = { fen: snap.fen, lines: [], bestmove: 'd2d4', uciMoves: snap.uciMoves || [] };
    const probe = (uci, key) => ({ key, uci, fen: snap.fen, uciMoves: snap.uciMoves || [] });

    api.engine.analyze = async () => [{ bestUci: 'e2e4', bestSan: 'e4', whiteCp: 20 }];
    await api.probeOpeningMove(probe('e2e4', `${snap.fen}|e4`), result);
    assert.equal(api.state.probes, 1, 'the matching probe counts');
    assert.equal(api.state.probeLine.bestUci, 'e2e4');

    api.engine.analyze = async () => [{ bestUci: 'g1f3', bestSan: 'Nf3', whiteCp: 5 }];
    await api.probeOpeningMove(probe('d2d4', `${snap.fen}|d4`), result);
    assert.equal(api.state.probes, 1, 'the failed probe did not merge the old line');
    assert.equal(api.state.probeLine, null, 'the stale line was cleared at the start');

    api.engine.analyze = async () => { throw new Error('engine stopped'); };
    await api.probeOpeningMove(probe('c2c4', `${snap.fen}|c4`), result);
    assert.equal(api.state.probes, 1);
    assert.equal(api.state.probeLine, null);

    api.engine.analyze = async () => [{ bestUci: 'e2e4', bestSan: 'e4', whiteCp: 20 }];
    await api.probeOpeningMove(
      { key: 'other-fen', uci: 'e2e4', fen: '8/8/8/8/8/8/8/K6k w - - 0 1', uciMoves: [] },
      result
    );
    assert.equal(api.state.probes, 1, 'a line for another position is not merged');
  } finally {
    stop();
  }
});

test('a slower probe does not overwrite the current probe or its spent time', async () => {
  const { api, stop } = boot();
  try {
    const snap = api.state.snapshot;
    assert.ok(snap && snap.fen, 'boot read the board');
    api.state.autoPlay = true;
    api.state.autoMovedFen = snap.fen;
    api.state.probes = 0;
    api.state.probedKey = '';
    api.state.probeLine = null;
    api.state.probeSpentMs = 0;
    const result = { fen: snap.fen, lines: [], bestmove: 'd2d4', uciMoves: snap.uciMoves || [] };
    let releaseFirst;
    const firstGate = new Promise((resolve) => { releaseFirst = resolve; });
    let calls = 0;
    api.engine.analyze = async () => {
      calls += 1;
      if (calls === 1) {
        await firstGate;
        return [{ bestUci: 'e2e4', bestSan: 'e4', whiteCp: 20 }];
      }
      return [{ bestUci: 'd2d4', bestSan: 'd4', whiteCp: 10 }];
    };
    const first = api.probeOpeningMove(
      { key: `${snap.fen}|e4`, uci: 'e2e4', fen: snap.fen, uciMoves: snap.uciMoves || [] },
      result
    );
    const second = api.probeOpeningMove(
      { key: `${snap.fen}|d4`, uci: 'd2d4', fen: snap.fen, uciMoves: snap.uciMoves || [] },
      result
    );
    await second;
    const spent = api.state.probeSpentMs;
    assert.equal(api.state.probes, 1, 'the current probe counted');
    releaseFirst();
    await first;
    assert.equal(api.state.probes, 1, 'the superseded probe did not count');
    assert.equal(api.state.probeSpentMs, spent, 'the superseded probe did not overwrite spent time');
    assert.equal(api.state.probeLine.bestUci, 'd2d4', 'the current probe line stays');
  } finally {
    stop();
  }
});

test('a landed move settles into the log instead of being treated as a miss', async () => {
  const { window, api, stop } = boot();
  try {
    window.document.elementFromPoint = () => null;
    const snap = api.state.snapshot;
    assert.ok(snap && snap.fen && snap.grid, 'boot read the board');
    snap.plyCount = 20;
    api.state.snapshot = snap;
    api.state.autoPlay = true;
    api.state.gameOverSeen = false;
    api.state.moveMisses = 0;
    api.state.autoMovedFen = null;
    api.state.analysis = {
      fen: snap.fen,
      bestmove: 'e2e4',
      uciMoves: snap.uciMoves || [],
      lines: [{ bestUci: 'e2e4', bestSan: 'e4', whiteCp: 20 }]
    };
    api.cfg.verifyMoveMs = 5;
    api.cfg.retryMoveOnce = false;
    api.cfg.pauseWhenHidden = false;
    const board = api.state.boardEl;
    const pawn = board.querySelector('.piece.wp.square-52');
    assert.ok(pawn, 'the e2 pawn is on the board');
    board.addEventListener('mouseup', () => {
      pawn.classList.remove('square-52');
      pawn.classList.add('square-54');
    }, { once: true });
    const played = await api.playNow();
    assert.equal(played, true, 'the move landed');
    assert.equal(api.state.moveLog.length, 1, 'the landed move joined the log');
    assert.equal(api.state.moveLog[0].san, 'e4');
    assert.equal(api.state.warn, '', 'a landed move clears the warning');
    assert.ok(api.state.autoMovedGrid, 'the landed grid is remembered for the takeover guard');
    api.clearAutoTimer();
    api.clearMoveRetry();
  } finally {
    stop();
  }
});

test('auto-play retries after three swallowed clicks instead of hanging on autoMovedFen', async () => {
  const { window, api, stop } = boot((source) => source
    .replace('return { retry: true, delayMs: 900 * n };', 'return { retry: true, delayMs: 10 * n };')
    .replace(
      'async function playMove(move, targetFen, choice) {',
      'async function playMove(move, targetFen, choice) {\n  state.playCalls = (state.playCalls || 0) + 1;'
    )
  );
  try {
    window.document.elementFromPoint = () => null;
    const snap = api.state.snapshot;
    assert.ok(snap && snap.fen && snap.grid, 'boot read the board');
    snap.plyCount = 20;
    api.state.snapshot = snap;
    api.state.autoPlay = true;
    api.state.gameOverSeen = false;
    api.state.moveMisses = 0;
    api.state.autoMovedFen = null;
    api.state.playCalls = 0;
    api.state.analysis = {
      fen: snap.fen,
      bestmove: 'e2e4',
      uciMoves: snap.uciMoves || [],
      lines: [{ bestUci: 'e2e4', bestSan: 'e4', whiteCp: 20 }]
    };
    api.cfg.verifyMoveMs = 5;
    api.cfg.retryMoveOnce = false;
    api.cfg.pauseWhenHidden = false;

    const played = await api.playNow();
    assert.equal(played, false, 'the board swallowed the click');
    assert.equal(api.state.autoMovedFen, null, 'a failed click does not mark the position as moved');
    api.armMoveRetry();

    const finished = await until(() => /board is not taking moves/.test(api.state.warn || ''));
    assert.equal(finished, true, `retry ladder finished; warn=${api.state.warn} calls=${api.state.playCalls}`);
    assert.ok(api.state.playCalls >= 4, `playMove ran the first try and three retries (${api.state.playCalls})`);
    assert.equal(api.state.autoMovedFen, null, 'the position is not stuck as already moved');
    assert.equal(api.state.moveMisses, 0, 'the ladder reset for the next round');

    api.scheduleAutoMove(api.state.analysis);
    assert.ok(api.state.autoTimer, 'auto-play re-arms the same position after the ladder gives up');
    api.clearAutoTimer();
  } finally {
    stop();
  }
});
