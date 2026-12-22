// Round 129: next game countdown in the AFK line. While a next-game timer is
// armed the full auto line reads `next game in 12s` in whole seconds instead of
// the static `next game now` / `retry N`; it never invents a countdown when no
// timer is pending, and garbage waits read as no countdown.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragments } = require('./helpers');
const { BOOT_FRAGMENTS, readSource } = require('./fragments.js');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const api = loadFragments(['65-afk.js'], '{ nextInSeconds, fullAutoView }');

test('nextInSeconds rounds up to whole seconds and ignores garbage', () => {
  assert.equal(api.nextInSeconds(30000), 30);
  assert.equal(api.nextInSeconds(2500), 3);
  assert.equal(api.nextInSeconds(999), 1);
  assert.equal(api.nextInSeconds(1), 1);
  assert.equal(api.nextInSeconds(0), 0);
  assert.equal(api.nextInSeconds(-50), 0);
  assert.equal(api.nextInSeconds(NaN), 0);
  assert.equal(api.nextInSeconds(undefined), 0);
  assert.equal(api.nextInSeconds('x'), 0);
});

test('the AFK line counts down while a next-game timer is armed', () => {
  const base = { autoPlay: true, gameOverSeen: true, rematchRounds: 1, autoSavePgn: false };
  assert.deepEqual(api.fullAutoView({ ...base, nextInMs: 12000 }), { state: 'next', text: 'full auto · next game in 12s · PGN auto-save off' });
  assert.deepEqual(api.fullAutoView({ ...base, nextInMs: 999, games: 3 }), { state: 'next', text: 'full auto · game 3 · next game in 1s · PGN auto-save off' });
  // no timer pending: the plain ladder text stays
  assert.deepEqual(api.fullAutoView({ ...base, nextInMs: 0 }), { state: 'next', text: 'full auto · next game retry 1 · PGN auto-save off' });
  assert.deepEqual(api.fullAutoView({ autoPlay: true, gameOverSeen: true, rematchRounds: 0, autoSavePgn: false }), { state: 'next', text: 'full auto · next game now · PGN auto-save off' });
  // paused still wins over the countdown
  assert.equal(api.fullAutoView({ ...base, autoPlay: false, nextInMs: 9000 }).state, 'paused');
});

test('the boot wires the timer timestamp into the view and repaints on the tick', () => {
  const boot = readSource(BOOT_FRAGMENTS);
  assert.ok(boot.includes('nextGameAt: 0,'));
  assert.ok(boot.includes('nextInMs: state.nextGameAt ? state.nextGameAt - Date.now() : 0,'));
  assert.ok(boot.includes('state.nextGameAt = Date.now() + wait;'));
  assert.ok(boot.includes('state.nextGameAt = Date.now() + delay;'));
  assert.ok(boot.includes('state.nextGameAt = Date.now() + retryAt;'));
  assert.ok(boot.includes('if (state.nextGameAt && state.gameOverSeen) refreshPanel();'));
  // clearing the timer clears the countdown too
  const clear = boot.slice(boot.indexOf('function clearRematchTimer()'));
  assert.ok(clear.slice(0, 200).includes('state.nextGameAt = 0;'));
});
