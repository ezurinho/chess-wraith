// The rail was four buttons with no tab semantics: no role, no roving tabindex,
// no keyboard path and no memory. These tests boot the whole script and check
// the same contract Nitro's panel uses.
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
const KEY = 'chess-wraith-settings-v1:tester';

function boot(seed) {
  return bootSource(FRAGMENTS.map(read).join('\n'), { seed });
}

test('the panel restores the last tab and exposes a real tablist', () => {
  const { api, stop } = boot((store) => {
    store.setItem(KEY, JSON.stringify({ panelTab: 'tune', panelMode: 'advanced' }));
  });
  try {
    assert.equal(api.panel.panel.dataset.tab, 'tune');
    const rail = api.panel.el.rail;
    assert.equal(rail.getAttribute('role'), 'tablist');
    assert.equal(rail.getAttribute('aria-label'), 'Panel views');
    assert.deepEqual([...rail.querySelectorAll('[data-tab-btn]')].map((btn) => btn.textContent.trim()),
      ['Live', 'Tune', 'Info', 'Stats']);
    assert.equal(rail.querySelectorAll('svg').length, 0, 'the views use words, not generic icons');
    assert.equal(api.panel.el.stop.textContent, 'Stop');
    const tune = rail.querySelector('[data-tab-btn="tune"]');
    const live = rail.querySelector('[data-tab-btn="live"]');
    assert.equal(tune.getAttribute('role'), 'tab');
    assert.equal(tune.getAttribute('aria-selected'), 'true');
    assert.equal(tune.tabIndex, 0, 'only the active tab is in the tab order');
    assert.equal(live.getAttribute('aria-selected'), 'false');
    assert.equal(live.tabIndex, -1);
    assert.equal(tune.getAttribute('aria-controls'), 'cw-view-tune');
    const view = api.panel.panel.querySelector('#cw-view-tune');
    assert.equal(view.getAttribute('role'), 'tabpanel');
  } finally {
    stop();
  }
});

test('arrows, Home and End move the tablist and save the active view', () => {
  const { window, api, stop } = boot((store) => {
    store.setItem(KEY, JSON.stringify({ panelTab: 'live' }));
  });
  try {
    const rail = api.panel.el.rail;
    const fire = (el, key) => el.dispatchEvent(new window.KeyboardEvent('keydown', {
      key, bubbles: true, cancelable: true,
    }));
    const tab = (name) => rail.querySelector(`[data-tab-btn="${name}"]`);

    fire(tab('live'), 'ArrowDown');
    assert.equal(api.panel.panel.dataset.tab, 'tune');
    assert.equal(tab('tune').getAttribute('aria-selected'), 'true');
    assert.equal(tab('tune').tabIndex, 0);
    assert.equal(JSON.parse(window.localStorage.getItem(KEY)).panelTab, 'tune');

    fire(tab('tune'), 'End');
    assert.equal(api.panel.panel.dataset.tab, 'stats');
    fire(tab('stats'), 'Home');
    assert.equal(api.panel.panel.dataset.tab, 'live');
    assert.equal(JSON.parse(window.localStorage.getItem(KEY)).panelTab, 'live');
  } finally {
    stop();
  }
});

test('the dark skin is the default and every skin has a name', () => {
      const { api, stop } = boot();
  try {
    assert.equal(api.cfg.theme, 'carbon', 'a first visit is dark');
    assert.equal(api.panel.el.verdict.dataset.state, 'idle');
    assert.equal(api.panel.el.verdictSide.textContent, 'Waiting');
    assert.equal(api.panel.el.verdictCp.textContent, '–');
    assert.match(api.panel.el.verdictText.textContent, /open a game/i);
    assert.equal(api.panel.panel.dataset.theme, 'carbon');
    assert.equal(api.panel.el.themeName.textContent, 'Carbon');
    const buttons = [...api.panel.el.themes.querySelectorAll('[data-theme-btn]')];
    assert.equal(buttons.length, 7);
    assert.deepEqual(buttons.map((btn) => btn.getAttribute('aria-label')),
      ['Paper', 'Carbon', 'Aurora', 'Sunset', 'Ice', 'Violet', 'RGB']);
  } finally {
    stop();
  }
});

test('the stats export button copies the report CSV and reports the count', async () => {
  const { window, api, stop } = boot();
  try {
    let copied = '';
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text) => { copied = text; } },
    });
    // The copy note is the subject of this test. Stop AUTO so a later move
    // warning cannot take the same warn slot.
    api.state.autoPlay = false;
    api.state.reportHistory = [
      { result: 'win', moves: 32, myAcpl: 12, oppAcpl: 30, myPerf: 1800, oppPerf: 1200, rating: 133, oppRating: 1240, delta: 1667, samples: 10, at: 1700000000000 },
    ];
    assert.match(api.panel.el.copyStats.textContent, /copy stats/);
    assert.equal(api.panel.el.copyStats.title, 'Copy the last 20 games as CSV');
    api.panel.el.copyStats.dispatchEvent(new window.Event('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.match(copied, /^at,result,color,opening,moves,my_acpl,opp_acpl,my_perf,opp_perf,rating,delta,samples,opp_rating,blunders,accuracy,peak_cp,time_class\r\n/);
    assert.match(copied, /,win,,,32,12,30,1800,1200,133,1667,10,1240,,,,$/m);
    assert.match(api.state.warn, /stats copied \(1 game\)/);
    // The engine handshake may land after the click; it must not erase the note.
    api.engine.onReady('ready');
    assert.match(api.state.warn, /stats copied \(1 game\)/);
    window.navigator.clipboard.writeText = async () => { throw new Error('denied'); };
    api.panel.el.copyStats.dispatchEvent(new window.Event('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.match(api.state.warn, /copy blocked; select the box and copy/);
    api.state.reportHistory = [];
    api.panel.el.copyStats.dispatchEvent(new window.Event('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.match(api.state.warn, /no games to copy yet/);
  } finally {
    stop();
  }
});

test('the copy FEN button copies the position and says what happened', async () => {
  const { window, api, stop } = boot();
  try {
    let copied = '';
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text) => { copied = text; } },
    });
    const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    // The debug board and the button must not give two answers for one position.
    const report = api.boardReport();
    assert.equal(report.valid, true);
    assert.equal(report.fen, api.state.snapshot.fen);
    assert.match(report.fen, /^[rnbqkpRNBQKP1-8/]+ [wb] /);
    assert.equal(api.panel.el.copyFen.textContent, 'copy FEN');
    assert.equal(api.panel.el.copyFen.title, 'Copy the position as FEN; a move list adds castling and en passant');
    api.state.snapshot = null;
    api.panel.el.copyFen.dispatchEvent(new window.Event('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.match(api.state.warn, /no position to copy yet/);
    api.state.snapshot = { fen, turn: 'w', turnCertain: true, flipped: false, ply: 0 };
    api.panel.el.copyFen.dispatchEvent(new window.Event('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(copied, fen);
    assert.match(api.state.warn, /FEN copied/);
    // A guessed side to move is named in the confirmation, not hidden.
    api.state.snapshot = { fen, turn: 'w', turnCertain: false, flipped: false, ply: 0 };
    api.panel.el.copyFen.dispatchEvent(new window.Event('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.match(api.state.warn, /FEN copied \(turn assumed\)/);
    // An engine handshake must not wipe the confirmation, exactly like copy stats.
    api.engine.onReady('ready');
    assert.match(api.state.warn, /FEN copied/);
  } finally {
    stop();
  }
});

test('the copy PGN button exports the played moves, not a bare board', async () => {
  const { window, api, stop } = boot();
  try {
    let copied = '';
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text) => { copied = text; } },
    });
    const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    api.state.snapshot = { fen, turn: 'w', turnCertain: true, flipped: false, ply: 0, uciMoves: null };
    api.panel.el.copyPgn.dispatchEvent(new window.Event('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.match(api.state.warn, /no move list to copy yet/);
    assert.equal(copied, '');
    api.state.snapshot.uciMoves = ['e2e4', 'e7e5'];
    api.panel.el.copyPgn.dispatchEvent(new window.Event('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.match(copied, /^\[Event "Chess Wraith"\]/);
    assert.match(copied, /\n\n1\. e4 e5 \*\n$/);
    assert.match(api.state.warn, /PGN copied/);
    // The engine handshake keeps the confirmation, like the other copy actions.
    api.engine.onReady('ready');
    assert.match(api.state.warn, /PGN copied/);
  } finally {
    stop();
  }
});

test('the live card shows the last move quality from the measured loss', () => {
  const { api, stop } = boot();
  try {
    api.state.myCpLosses = [8, 33];
    assert.equal(api.statusView().lastLoss, 33, 'the newest loss reaches the view');
    api.panel.render({ lastLoss: 33 });
    assert.equal(api.panel.el.lastQuality.textContent, 'inaccuracy · 33 cp');
    assert.equal(api.panel.el.lastQuality.className, 'warn');
    assert.match(api.panel.el.lastQuality.getAttribute('aria-label'), /inaccuracy, 33 centipawns/);

    api.panel.render({ lastLoss: 80 });
    assert.equal(api.panel.el.lastQuality.textContent, 'mistake · 80 cp');
    assert.equal(api.panel.el.lastQuality.className, 'bad');

    api.panel.render({ lastLoss: null });
    assert.equal(api.panel.el.lastQuality.textContent, '–');
    assert.equal(api.panel.el.lastQuality.className, '');
    assert.equal(api.panel.el.lastQuality.hasAttribute('aria-label'), false);
  } finally {
    stop();
  }
});

test('Alt+Shift+T cycles the theme without opening Tune', () => {
  const { window, api, stop } = boot((store) => {
    store.setItem(KEY, JSON.stringify({ panelTab: 'live' }));
  });
  try {
    assert.equal(api.cfg.theme, 'carbon', 'a first visit starts dark');
    assert.equal(api.panel.panel.dataset.tab, 'live');
    window.dispatchEvent(new window.KeyboardEvent('keydown', {
      key: 't', altKey: true, shiftKey: true, bubbles: true, cancelable: true,
    }));
    assert.equal(api.cfg.theme, 'aurora', 'the hotkey moves to the next skin');
    assert.equal(api.panel.panel.dataset.theme, 'aurora');
    assert.equal(api.panel.panel.dataset.tab, 'live', 'the hotkey does not change the view');
    assert.equal(JSON.parse(window.localStorage.getItem(KEY)).theme, 'aurora');
  } finally {
    stop();
  }
});
