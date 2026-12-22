'use strict';

// The full auto-play cycle in one page: the boot scan reads the board, the
// engine answers, the move is armed, the click is swallowed, the retry ladder
// runs three times and gives up, and the next tick arms the same position
// again. The audit found this cycle could hang forever on autoMovedFen; this
// test drives the real scan, timers and retry path instead of calling playNow
// by hand.

const test = require('node:test');
const assert = require('node:assert/strict');
const { bootSource } = require('./harness');
const { ALL_FRAGMENTS, readSource } = require('./fragments.js');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(check, budgetMs = 9000, stepMs = 20) {
  const deadline = Date.now() + budgetMs;
  while (Date.now() < deadline) {
    if (check()) return true;
    await wait(stepMs);
  }
  return false;
}

test('scan -> auto-move -> retry -> re-arm runs end to end', async () => {
  const source = readSource(ALL_FRAGMENTS)
    .replace('return { retry: true, delayMs: 900 * n };', 'return { retry: true, delayMs: 10 * n };')
    .replace('scheduleScan(4000);', 'scheduleScan(40);')
    .replace('function paceAnchor() {', "function paceAnchor() {\n  return { ms: 300, classScoped: true, source: 'acct' };")
    .replace(
      'async function playMove(move, targetFen, choice) {',
      'async function playMove(move, targetFen, choice) {\n  state.playCalls = (state.playCalls || 0) + 1;'
    );
  const { window, api, stop } = bootSource(source, {
    seed: (store) => {
      store.setItem('chess-wraith-settings-v1:tester', JSON.stringify({
        minThinkMs: 250,
        maxThinkMs: 400,
        moveTimeMs: 50,
        verifyMoveMs: 5,
        retryMoveOnce: false,
        pauseWhenHidden: false
      }));
    }
  });
  try {
    window.document.elementFromPoint = () => null;
    api.state.playCalls = 0;

    // The boot scan reads the start position and the fake engine answers e2e4.
    const armed = await until(() => api.state.playCalls >= 1, 6000);
    assert.equal(armed, true, `the scan armed a move; warn=${api.state.warn} thinking=${api.state.thinking}`);
    assert.ok(api.state.analysis && api.state.analysis.bestmove === 'e2e4', 'the engine answer reached the state');

    // The board swallows the click: the first try plus three retries, then the
    // ladder gives up with an honest message and clears the position.
    const gaveUp = await until(() => /board is not taking moves/.test(api.state.warn || ''), 6000);
    assert.equal(gaveUp, true, `the retry ladder finished; warn=${api.state.warn} calls=${api.state.playCalls}`);
    assert.ok(api.state.playCalls >= 4, `the first try and three retries ran (${api.state.playCalls})`);
    assert.equal(api.state.autoMovedFen, null, 'the position is not marked as already moved');
    assert.equal(api.state.moveMisses, 0, 'the miss counter reset for the next round');

    // The next tick sees our turn, a fresh analysis and nothing armed, and
    // arms the same position again. Without this the session parked forever.
    const callsAtGiveUp = api.state.playCalls;
    const rearmed = await until(() => api.state.playCalls > callsAtGiveUp, 5000);
    assert.equal(rearmed, true, `auto-play re-armed the same position; warn=${api.state.warn} calls=${api.state.playCalls}`);
  } finally {
    stop();
  }
});
