'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFragments } = require('./helpers');

// document and window are the only host objects these two functions touch, so a
// stub is enough: the real page logic is the selector list, not the DOM.
function harness({ domUser = null, siteUser = null } = {}) {
  const store = new Map();
  const document = {
    querySelector: (sel) => (domUser ? { textContent: domUser, selector: sel } : null)
  };
  const window = siteUser ? { chesscom: { user: { username: siteUser } } } : {};
  const api = loadFragments(['10-config.js', '20-utils.js'],
    '{ loadSettings, saveSettings, settingsKeyFor, currentAccount, normalizeAccountName, CONFIG, STORAGE_KEY }',
    {
      performance: { now: () => 0 },
      document,
      window,
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => { store.set(k, String(v)); },
        removeItem: (k) => { store.delete(k); }
      }
    });
  return { api, store };
}

test('the account name is sanitized and the storage key follows it', () => {
  const { api } = harness();
  assert.equal(api.normalizeAccountName('  Hikaru_99!! '), 'hikaru_99');
  assert.equal(api.normalizeAccountName('a'.repeat(60)).length, 32);
  assert.equal(api.settingsKeyFor('Anonymous'), api.STORAGE_KEY);
  assert.equal(api.settingsKeyFor(''), api.STORAGE_KEY);
  assert.equal(api.settingsKeyFor('Hikaru'), `${api.STORAGE_KEY}:hikaru`);
});

test('signed-in name comes from the navbar, and from chess.com state before it paints', () => {
  assert.equal(harness({ domUser: 'MagnusCarlsen' }).api.currentAccount(), 'magnuscarlsen');
  assert.equal(harness({ siteUser: 'Hikaru' }).api.currentAccount(), 'hikaru');
  assert.equal(harness().api.currentAccount(), 'anonymous');
});

test('two accounts on one browser do not share their settings', () => {
  const { api } = harness();
  const alice = { ...api.CONFIG, maxDepth: 12, theme: 'ice' };
  api.saveSettings(alice, 'alice');
  const bob = api.loadSettings('bob');
  assert.equal(bob.maxDepth, api.CONFIG.maxDepth, 'bob starts at the defaults');
  assert.equal(bob.theme, api.CONFIG.theme);
  const back = api.loadSettings('alice');
  assert.equal(back.maxDepth, 12);
  assert.equal(back.theme, 'ice');
});

test('an install from before full AFK drops the old caps once', () => {
  const { api, store } = harness();
  store.set(api.STORAGE_KEY, JSON.stringify({
    ...api.CONFIG,
    sessionMaxGames: 15,
    sessionMaxMs: 3 * 60 * 60 * 1000,
    pauseWhenHidden: true,
    afkKeepAlive: false
  }));
  const migrated = api.loadSettings('anonymous');
  assert.equal(migrated.sessionMaxGames, 0, 'the old 15-game cap is gone');
  assert.equal(migrated.sessionMaxMs, 0, 'and the 3-hour one');
  assert.equal(migrated.pauseWhenHidden, false, 'a hidden tab plays');
  assert.equal(migrated.afkKeepAlive, true, 'and the keep-alive is armed');
  assert.equal(migrated.fullAfkMigrated, true, 'and it does not run twice');
});

test('a cap the user set on purpose survives the migration', () => {
  const { api, store } = harness();
  store.set(api.STORAGE_KEY, JSON.stringify({
    ...api.CONFIG,
    sessionMaxGames: 40,
    sessionMaxMs: 2 * 60 * 60 * 1000
  }));
  const migrated = api.loadSettings('anonymous');
  assert.equal(migrated.sessionMaxGames, 40);
  assert.equal(migrated.sessionMaxMs, 2 * 60 * 60 * 1000);
});

test('an existing install keeps its tuning through the one-time migration', () => {
  const { api } = harness();
  api.saveSettings({ ...api.CONFIG, maxDepth: 11 }, 'anonymous');
  const migrated = api.loadSettings('alice');
  assert.equal(migrated.maxDepth, 11, 'the global settings become this account\'s first settings');
  api.saveSettings({ ...migrated, maxDepth: 15 }, 'alice');
  assert.equal(api.loadSettings('alice').maxDepth, 15);
  assert.equal(api.loadSettings('bob').maxDepth, 11, 'and the legacy value is untouched for the next account');
});

test('a blank or non-numeric saved corner is no corner', () => {
  const { api, store } = harness();
  const key = api.settingsKeyFor('alice');
  const saved = (panelX, panelY) => {
    store.set(key, JSON.stringify({ panelX, panelY, anchorMigrated: true, fullAfkMigrated: true }));
    return api.loadSettings('alice');
  };
  for (const blank of ['', '   ', true, false, [], {}]) {
    const cfg = saved(blank, blank);
    assert.equal(cfg.panelX, null, `${JSON.stringify(blank)} is not the top-left corner`);
    assert.equal(cfg.panelY, null, `${JSON.stringify(blank)} is not the top-left corner`);
  }
  const numeric = saved('120', 240);
  assert.equal(numeric.panelX, 120, 'a numeric string is still a position');
  assert.equal(numeric.panelY, 240);
  const topLeft = saved(0, 0);
  assert.equal(topLeft.panelX, 0, 'the real top-left corner is a position');
  assert.equal(topLeft.panelY, 0);
});

test('the tilt guard and the rematch retry keep sane stored values', () => {
  const { api } = harness();
  assert.equal(api.CONFIG.stopAfterLosses, 3, 'three losses in a row stop the session by default');
  assert.equal(api.CONFIG.rematchRetryMs, 12000, 'a pressed rematch waits 12 s before the next button');
  const read = (extra) => {
    const h = harness();
    h.store.set(h.api.settingsKeyFor('alice'),
      JSON.stringify({ anchorMigrated: true, fullAfkMigrated: true, ...extra }));
    return h.api.loadSettings('alice');
  };
  assert.equal(read({ stopAfterLosses: -5 }).stopAfterLosses, 0, 'a negative limit disables the guard');
  assert.equal(read({ stopAfterLosses: 999 }).stopAfterLosses, 50, 'the guard is capped');
  assert.equal(read({ stopAfterLosses: 'many' }).stopAfterLosses, 3, 'junk falls back to the default');
  assert.equal(read({ rematchRetryMs: 5 }).rematchRetryMs, 300, 'the retry floor is 300 ms');
  assert.equal(read({ rematchRetryMs: 1e9 }).rematchRetryMs, 60000, 'the retry ceiling is one minute');
  assert.equal(read({ stopAfterLosses: 0, sessionStopped: true, sessionStopReason: 'x' }).sessionStopped, false,
    'with no cap armed a stored stop is cleared');
  const tilt = read({ stopAfterLosses: 2, sessionStopped: true, sessionStopReason: 'tilt stop: 2 losses in a row' });
  assert.equal(tilt.sessionStopped, true, 'a tilt stop survives the reload');
  assert.match(tilt.sessionStopReason, /tilt stop/);
});
