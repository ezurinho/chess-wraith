// Round 61 panel pieces: the Tune Session card (rematch first, tilt guard and
// game cap controls) and the Stats Rivals card (score by opponent strength),
// plus the rival rating that travels into the PGN.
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
const KEY = 'chess-wraith-settings-v1:tester';
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function boot(seed) {
  return bootSource(FRAGMENTS.map(read).join('\n'), { seed });
}

test('the Tune Session card has no rematch or rematch-first switch', () => {
  const { window, api, stop } = boot((store) => store.setItem(KEY, JSON.stringify({
    preferRematch: true,
    autoRematch: true,
    stopAfterLosses: 4
  })));
  try {
    api.state.autoPlay = false;
    assert.equal(api.panel.panel.querySelector('[data-toggle="preferRematch"]'), null);
    assert.equal(api.panel.panel.querySelector('[data-toggle="autoRematch"]'), null);
    assert.equal(api.panel.panel.querySelector('[data-toggle="autoNext"]'), null);
    assert.equal(api.cfg.preferRematch, undefined, 'no rematch preference exists');
    assert.equal(api.cfg.autoRematch, undefined, 'no stored autoRematch revives');
    assert.equal(api.cfg.autoNext, true, 'auto next is fixed on');
    assert.equal(api.cfg.stopAfterLosses, 4, 'the other session settings still load');
    const stored = JSON.parse(window.localStorage.getItem(KEY));
    assert.equal('preferRematch' in stored, false, 'the old key is dropped on save');
    assert.equal('autoRematch' in stored, false, 'the old auto-rematch key is dropped on save');
    assert.match(api.panel.panel.textContent, /next game, never rematch/i);
  } finally {
    stop();
  }
});

test('the Live clock card shows the reserve, move budget and pressure state', () => {
  const { api, stop } = boot();
  try {
    api.state.autoPlay = false;
    api.state.clockSeconds = 20;
    api.cfg.moveTimeMs = 700;
    api.cfg.clockFloorSeconds = 12;
    api.panel.render(api.statusView());
    assert.equal(api.panel.el.clockCard.dataset.state, 'watch');
    assert.equal(api.panel.el.clockState.textContent, 'watch');
    assert.equal(api.panel.el.clockLeftCard.textContent, '20s');
    assert.equal(api.panel.el.clockBudget.textContent, '700 ms');
    assert.equal(api.panel.el.clockReserve.textContent, '7.0s kept');
    api.state.clockSeconds = 8;
    api.cfg.moveTimeMs = 900;
    api.panel.render(api.statusView());
    assert.equal(api.panel.el.clockCard.dataset.state, 'low');
    assert.equal(api.panel.el.clockState.textContent, 'low');
    assert.equal(api.panel.el.clockBudget.textContent, '650 ms');
    assert.equal(api.panel.el.clockReserve.textContent, '2.8s kept');
    api.state.clockSeconds = null;
    api.panel.render(api.statusView());
    assert.equal(api.panel.el.clockCard.dataset.state, 'none');
    assert.equal(api.panel.el.clockState.textContent, 'no clock');
    assert.equal(api.panel.el.clockLeftCard.textContent, '–');
  } finally {
    stop();
  }
});

test('the tilt guard and game cap inputs start on the saved numbers and clamp', () => {
  const { window, api, stop } = boot();
  try {
    api.state.autoPlay = false;
    const tilt = api.panel.el.stopLosses;
    const cap = api.panel.el.sessionGames;
    assert.ok(tilt && cap, 'the Session card has the two number inputs');
    assert.equal(tilt.value, '3', 'the tilt guard defaults to three losses');
    assert.equal(cap.value, '0', 'the game cap is opt-in');
    tilt.value = '5';
    tilt.dispatchEvent(new window.Event('change', { bubbles: true }));
    assert.equal(api.cfg.stopAfterLosses, 5);
    assert.equal(JSON.parse(window.localStorage.getItem(KEY)).stopAfterLosses, 5);
    cap.value = '25';
    cap.dispatchEvent(new window.Event('change', { bubbles: true }));
    assert.equal(api.cfg.sessionMaxGames, 25);
    assert.equal(JSON.parse(window.localStorage.getItem(KEY)).sessionMaxGames, 25);
    cap.value = '999';
    cap.dispatchEvent(new window.Event('change', { bubbles: true }));
    assert.equal(api.cfg.sessionMaxGames, 200, 'the cap clamps to its own maximum');
    assert.equal(cap.value, '200');
    tilt.value = '-4';
    tilt.dispatchEvent(new window.Event('change', { bubbles: true }));
    assert.equal(api.cfg.stopAfterLosses, 0, 'zero disables the tilt guard');
    assert.equal(tilt.value, '0');
  } finally {
    stop();
  }
  const second = boot((store) => store.setItem(KEY, JSON.stringify({ stopAfterLosses: 7, sessionMaxGames: 12 })));
  try {
    second.api.state.autoPlay = false;
    assert.equal(second.api.panel.el.stopLosses.value, '7');
    assert.equal(second.api.panel.el.sessionGames.value, '12');
  } finally {
    second.stop();
  }
});

test('dropping every cap to zero clears a stored stop from Tune', () => {
  const { window, api, stop } = boot();
  try {
    api.state.autoPlay = false;
    api.cfg.sessionStopped = true;
    api.cfg.sessionStopReason = 'tilt stop: 3 losses in a row';
    api.cfg.stopAfterLosses = 0;
    api.cfg.sessionMaxGames = 0;
    api.cfg.sessionMaxMs = 0;
    const sw = api.panel.panel.querySelector('[data-toggle="arrows"]');
    sw.dispatchEvent(new window.Event('click', { bubbles: true }));
    assert.equal(api.cfg.arrays, undefined);
    assert.equal(api.cfg.sessionStopped, false, 'no cap armed means nothing can be stopped by it');
    assert.equal(api.cfg.sessionStopReason, '');
    const saved = JSON.parse(window.localStorage.getItem(KEY));
    assert.equal(saved.sessionStopped, false);
    // An armed tilt guard keeps a stored stop: the next load must honour it.
    api.cfg.stopAfterLosses = 4;
    api.cfg.sessionStopped = true;
    api.cfg.sessionStopReason = 'tilt stop: 4 losses in a row';
    sw.dispatchEvent(new window.Event('click', { bubbles: true }));
    assert.equal(api.cfg.sessionStopped, true);
    assert.equal(api.cfg.sessionStopReason, 'tilt stop: 4 losses in a row');
  } finally {
    stop();
  }
});

test('the Rivals card splits the archive by opponent strength', () => {
  const { api, stop } = boot();
  try {
    api.state.autoPlay = false;
    const archive = [
      { result: 'win', moves: 40, rating: 1200, oppRating: 1350, at: 1 },
      { result: 'loss', moves: 40, rating: 1200, oppRating: 1310, at: 2 },
      { result: 'draw', moves: 40, rating: 1200, oppRating: 1250, at: 3 },
      { result: 'win', moves: 40, rating: 1200, oppRating: 1050, at: 4 },
      { result: 'win', moves: 40, rating: 1200, at: 5 }
    ];
    api.panel.render(Object.assign(api.statusView(), { reportHistory: archive }));
    assert.equal(api.panel.el.rivalSummary.textContent, 'rivals average +40 · 4 games');
    const cells = [...api.panel.el.rivalChart.children];
    assert.equal(cells.length, 3);
    assert.deepEqual(cells.map((cell) => cell.querySelector('b').textContent), ['50%', '50%', '100%']);
    assert.match(cells[0].title, /stronger · 50% in 2 games \(1W 0D 1L\)/);
    assert.match(api.panel.el.rivalChart.getAttribute('aria-label'),
      /Score by opponent strength over 4 games\. 2 stronger · 1 even · 1 weaker\. Rivals average \+40 rating points\./);
    assert.equal(api.panel.el.rivalSamples.textContent, '4 games');
    // The same archive does not rebuild the bars, and an empty archive is a dash.
    const same = cells[0];
    api.panel.render(Object.assign(api.statusView(), { reportHistory: archive }));
    assert.equal(api.panel.el.rivalChart.children[0], same, 'an unchanged archive keeps its nodes');
    api.panel.render(Object.assign(api.statusView(), { reportHistory: [] }));
    assert.equal(api.panel.el.rivalSummary.textContent, 'stronger or weaker');
    assert.equal(api.panel.el.rivalSamples.textContent, 'opponent - account');
    assert.match(api.panel.el.rivalChart.getAttribute('aria-label'), /No rated rivals yet/);
    assert.deepEqual([...api.panel.el.rivalChart.children].map((cell) => cell.querySelector('b').textContent),
      ['–', '–', '–']);
  } finally {
    stop();
  }
});

test('the setup check lists a Rivals row beside the Level check row', () => {
  const { window, api, stop } = boot();
  try {
    api.state.autoPlay = false;
    api.panel.render(Object.assign(api.statusView(), {
      reportHistory: [
        { result: 'win', moves: 40, rating: 1200, oppRating: 1320, at: 1 },
        { result: 'loss', moves: 40, rating: 1200, oppRating: 1300, at: 2 }
      ]
    }));
    api.panel.el.doctorBtn.dispatchEvent(new window.Event('click', { bubbles: true }));
    const labels = [...api.panel.el.doctorRows.querySelectorAll('.row span')].map((node) => node.textContent);
    assert.ok(labels.includes('Rivals'));
    const row = [...api.panel.el.doctorRows.querySelectorAll('.row')]
      .find((node) => node.querySelector('span').textContent === 'Rivals');
    assert.equal(row.querySelector('b').textContent, 'rivals average +110 · 2 games');
    assert.equal(row.querySelector('b').className, 'ok');
  } finally {
    stop();
  }
});

test('a finished game PGN carries the rival rating on the other side', async () => {
  const { window, api, stop } = boot();
  try {
    let copied = '';
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text) => { copied = text; } },
    });
    api.state.autoPlay = false;
    api.state.snapshot = { fen: START, turn: 'w', turnCertain: true, flipped: false, ply: 2, uciMoves: ['e2e4', 'e7e5'] };
    api.state.gameOverSeen = true;
    api.state.lastReport = {
      result: 'win', moves: 2, color: 'white', rating: 1334, oppRating: 1275, at: Date.now()
    };
    // The copy runs through an async clipboard call; poll instead of assuming
    // one macrotask is enough. Under a loaded CI runner a single setTimeout(0)
    // can fire before the write lands, and the second click then reads the
    // first game's PGN.
    const waitFor = async (done, ms = 3000) => {
      const start = Date.now();
      while (!done() && Date.now() - start < ms) await new Promise((resolve) => setTimeout(resolve, 5));
      return done();
    };
    api.panel.el.copyPgn.dispatchEvent(new window.Event('click', { bubbles: true }));
    assert.ok(await waitFor(() => /\[BlackElo "1275"\]/.test(copied)), 'the first copy reached the clipboard');
    assert.match(copied, /\[WhiteElo "1334"\]/);
    assert.match(copied, /\[BlackElo "1275"\]/);
    assert.match(copied, /1\. e4 e5 1-0\n$/);
    // An unknown rival rating leaves its tag off instead of inventing one.
    api.state.lastReport = { result: 'win', moves: 2, color: 'white', rating: 1334, oppRating: null, at: Date.now() };
    api.panel.el.copyPgn.dispatchEvent(new window.Event('click', { bubbles: true }));
    assert.ok(await waitFor(() => /\[WhiteElo "1334"\]/.test(copied) && !/\[BlackElo/.test(copied)), 'the second copy replaced the clipboard');
    assert.match(copied, /\[WhiteElo "1334"\]/);
    assert.doesNotMatch(copied, /\[BlackElo/);
  } finally {
    stop();
  }
});
