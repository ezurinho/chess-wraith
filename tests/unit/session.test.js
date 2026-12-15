// Every other test loads a slice of the script. This one loads the whole thing
// into a DOM and lets boot run: board reader, engine protocol, panel mount and
// the scan loop in one page, because a crash there is what actually ends a
// session and no unit test had ever started the script.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { bootSource, PAGE, START, FakeWorker } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, 'src', rel), 'utf8');
const FRAGMENTS = [
  '10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '40-board.js',
  '45-overlay.js',
  '50-engine.js', '55-pace.js', '60-analysis.js', '62-report.js', '65-afk.js', '70-input.js',
  '80-panel.js', '90-boot.js'
];

function boot(html = PAGE, seed = null, options = {}, editSource = null) {
  let source = FRAGMENTS.map(read).join('\n');
  if (editSource) source = editSource(source);
  return bootSource(source, { html, seed, ...options });
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// A scored game never ends on the starting position, so the fixture after a
// game over is a position two plies in: 1. e4 d5.
const RATED = PAGE.replace(
  '<wc-chess-board',
  '<div class="board-layout-top"><div class="player-top"><div class="user-tagline-rating">(1000)</div></div></div><wc-chess-board'
);

const MIDGAME = PAGE
  .replace('<div class="piece wp square-12"></div>', '<div class="piece wp square-14"></div>')
  .replace('<div class="piece bp square-27"></div>', '<div class="piece bp square-25"></div>');


async function until(check, budgetMs = 9000, stepMs = 100) {
  const deadline = Date.now() + budgetMs;
  while (Date.now() < deadline) {
    if (check()) return true;
    await wait(stepMs);
  }
  return false;
}

test('the whole script boots on a real board without throwing', async () => {
  const { window, api, stop } = boot();
  try {
    await wait(1600);
    assert.ok(api.state.snapshot, 'the board was read');
    assert.equal(api.state.snapshot.placement, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR', 'start position');
    assert.equal(api.state.snapshot.turn, 'w', 'white to move');
    assert.ok(api.state.boardEl, 'the board element was found');
    assert.equal(api.engine.mode, 'Stockfish 19 NNUE', 'the engine came up');
    assert.ok(window.document.body.children.length > 0, 'the panel has a host');
    // The arrows were wired to `snapshot.boardEl`, which does not exist, so the
    // module tested and the feature never drew. The wiring is what this checks.
    assert.ok(await until(() => api.state.analysis && api.state.analysis.lines.length, 8000), 'the engine answered');
    const svg = window.document.querySelector('svg[data-cw-overlay]');
    assert.ok(svg, 'the arrow overlay is on the board, not just in the module');
    assert.ok(svg.querySelectorAll('[data-cw-arrow]').length >= 2, 'and it draws the shaft and the head');
  } finally {
    stop();
  }
});

test('a finished game with AFK on presses the button a person would press', async () => {
  const { window, api, stop } = boot(MIDGAME +
    // The markup from a real finished game page, class for class.
    '<div class="board-modal-container-container" style="position:fixed">' +
    '<div class="board-modal-component"><div class="game-over-modal-shell-container">' +
    '<div class="game-over-modal-header-component"><div class="game-over-modal-title-component">tester won</div>' +
    '<div class="game-over-modal-subtitle-component">by checkmate</div></div>' +
    '<button class="cc-button-component">Rematch</button>' +
    '<button class="cc-button-component">New 5 min</button></div></div></div>');
  try {
    api.cfg.autoRematch = true;
    // The first scan may already have seen the dialog while AFK was off; make
    // the next one a fresh transition, which is what queues the next game.
    api.state.gameOverSeen = false;
    const pressed = [];
    const buttons = window.document.querySelectorAll('.game-over-modal-shell-container .cc-button-component');
    buttons.forEach((el) => el.addEventListener('click', () => pressed.push(el.textContent.trim())));
    assert.equal(api.isGameOverDom(), true, 'the dialog is found');
    assert.equal(api.scanBoard('w').gameOver, true, 'the scan sees a finished game');
    // The human delay is 1.7–4.2 s and the scan runs every 2 s; the budget has
    // to cover the worst case, not the average one.
    const ok = await until(() => pressed.length > 0, 15000);
    assert.ok(ok, `no rematch; afk=${api.cfg.autoRematch} warn=${api.state.warn} seen=${api.state.gameOverSeen} tried=${api.state.rematchTried}` +
      ` scanning=${Boolean(api.state.analysis)} thinking=${api.state.thinking} lastScanAt=${api.state.lastScanAt} modal=${window.document.querySelectorAll('.game-over-modal-title-component').length}`);
    assert.deepEqual(pressed, ['New 5 min'], 'auto next picks the new game, never the rematch');
    // `gameOverSeen` and the rematch counters are deliberately not asserted: a
    // rematch starts the next game, and whichever pass notices it first resets
    // them. The observable outcome is the single press (above), the score and
    // the history, not a flag that two timers race to clear.
    assert.equal(api.state.results.win, 1, 'the dialog said "tester won" and the account is tester');
    assert.equal(api.state.results.loss, 0);
    const stored = JSON.parse(window.localStorage.getItem('chess-wraith-session-v1:tester'));
    assert.deepEqual({ ...stored.results }, { win: 1, loss: 0, draw: 0 }, 'and the score is in the session, not just in memory');
    const last = api.state.events[api.state.events.length - 1];
    assert.match(last.text, /new 5 min/i, 'the press landed in the history');
    assert.ok(api.state.events.length <= 5, 'and the history stays short');
  } finally {
    stop();
  }
});

test('a reload after Stop re-arms AUTO and AFK together', async () => {
  const { api, stop } = boot(PAGE, (store) => {
    store.setItem('chess-wraith-settings-v1:tester', JSON.stringify({
      fullAfkMigrated: true,
      autoPlayOnLoad: false,
      autoRematch: false,
      afkKeepAlive: false,
      pauseWhenHidden: true,
      afkStopped: true
    }));
  });
  try {
    await wait(500);
    assert.equal(api.state.autoPlay, true, 'AUTO is pinned on again');
    assert.equal(api.cfg.afkKeepAlive, true, 'and AFK comes back with it');
    assert.equal(api.cfg.pauseWhenHidden, false, 'a hidden tab plays');
    assert.equal(api.cfg.afkStopped, false, 'the marker is spent');
  } finally {
    stop();
  }
});

test('a reload keeps the game the score already counted', () => {
  // Pure half of the reload path: the stored session carries the number of the
  // game it scored. The boot test below proves the dialog is not counted again.
  const { resumeSession } = require('./helpers').loadFragments(
    ['20-utils.js'],
    '{ resumeSession }'
  );
  const now = Date.now();
  const resumed = resumeSession({
    startedAt: now - 60000,
    games: 7,
    results: { win: 4, loss: 3, draw: 0 },
    resultGame: 7
  }, now, 3 * 3600 * 1000);
  assert.equal(resumed.resultGame, 7, 'the scored game survives the reload');
  assert.equal(resumeSession(null, now, 3 * 3600 * 1000).resultGame, 0, 'a new session scored nothing yet');
});

test('a corrupt stored score cannot silence a game with that number', () => {
  const { resumeSession } = require('./helpers').loadFragments(
    ['20-utils.js'],
    '{ resumeSession }'
  );
  const now = Date.now();
  const clamped = resumeSession({
    startedAt: now - 60000,
    games: 3,
    results: { win: 1, loss: 0, draw: 0 },
    resultGame: 99
  }, now, 3 * 3600 * 1000);
  assert.equal(clamped.resultGame, 1, 'one stored result, not the 99th game');
  const consistent = resumeSession({
    startedAt: now - 60000,
    games: 7,
    results: { win: 4, loss: 3, draw: 0 },
    resultGame: 7
  }, now, 3 * 3600 * 1000);
  assert.equal(consistent.resultGame, 7, 'a real record keeps its game');
});

test('a run resumed after a stop starts a clean score', () => {
  const { api, stop } = boot(PAGE);
  try {
    api.state.gamesPlayed = 7;
    api.state.resultGame = 7;
    api.state.results = { win: 4, loss: 3, draw: 0 };
    api.cfg.sessionStopped = true;
    api.cfg.autoPlayOnLoad = false;
    api.resumeAuto();
    assert.equal(api.state.resultGame, 0, 'the new run has scored nothing');
    assert.deepEqual({ ...api.state.results }, { win: 0, loss: 0, draw: 0 }, 'and its score starts at zero');
    assert.equal(api.state.gamesPlayed, 1, 'game one, not the old number');
  } finally {
    stop();
  }
});

test('a reload on the game over dialog does not count that game twice', async () => {
  const startedAt = Date.now() - 10 * 60 * 1000;
  const html = MIDGAME +
    '<div class="board-modal-container-container" style="position:fixed">' +
    '<div class="board-modal-component"><div class="game-over-modal-shell-container">' +
    '<div class="game-over-modal-header-component"><div class="game-over-modal-title-component">tester won</div>' +
    '<div class="game-over-modal-subtitle-component">by checkmate</div></div></div></div></div>';
  const { api, stop } = boot(html, (store) => {
    store.setItem('chess-wraith-settings-v1:tester', JSON.stringify({ fullAfkMigrated: true }));
    store.setItem('chess-wraith-session-v1:tester', JSON.stringify({
      startedAt, games: 7, results: { win: 4, loss: 3, draw: 0 }, resultGame: 7
    }));
  });
  try {
    api.cfg.autoRematch = false;
    assert.equal(await until(() => api.state.snapshot && api.state.gameOverSeen, 9000), true, 'the dialog is seen');
    await wait(400);
    assert.equal(api.state.gamesPlayed, 7, 'the session came back unchanged');
    assert.equal(api.state.results.win, 4, 'and the win was not scored a second time');
    assert.equal(api.state.results.loss, 3);
  } finally {
    stop();
  }
});

test('a game over with no button waits instead of ending the night', async () => {
  const html = MIDGAME +
    '<div class="board-modal-container-container" style="position:fixed">' +
    '<div class="board-modal-component"><div class="game-over-modal-shell-container">' +
    '<div class="game-over-modal-header-component"><div class="game-over-modal-title-component">tester won</div>' +
    '<div class="game-over-modal-subtitle-component">by checkmate</div></div></div></div></div>';
  const { api, stop } = boot(html);
  try {
    assert.equal(await until(() => api.state.events.some((item) => /no next game button/.test(item.text)), 15000), true,
      'the missing button is reported');
    assert.equal(api.state.autoPlay, true, 'AUTO stays on with nothing to press');
    assert.equal(api.cfg.sessionStopped, false, 'and nothing is recorded as a stop');
    assert.ok(api.state.rematchRounds >= 1, 'the retry ladder is armed, not left to the scan');
  } finally {
    stop();
  }
});

test('a dialog dismissed without a board change keeps the ladder going', async () => {
  const html = MIDGAME +
    '<div class="board-modal-container-container" style="position:fixed">' +
    '<div class="board-modal-component"><div class="game-over-modal-shell-container">' +
    '<div class="game-over-modal-header-component"><div class="game-over-modal-title-component">tester won</div>' +
    '<div class="game-over-modal-subtitle-component">by checkmate</div></div></div></div></div>';
  // The production rungs are 30 s apart; the mechanism is what this checks, so
  // the ladder is shortened in the loaded source, not in the shipped constant.
  const { window, api, stop } = boot(html, null, {}, (source) =>
    source.replace(
      'const REMATCH_COOLDOWNS = [30000, 60000, 120000, 300000];',
      'const REMATCH_COOLDOWNS = [200, 240, 280, 320];'
    )
  );
  try {
    api.cfg.newGameDelayMs = [20, 30];
    api.cfg.newGameLongChance = 0;
    api.cfg.newGameLongMs = [20, 30];
    assert.equal(await until(() => api.state.events.some((item) => /no next game button/.test(item.text)), 15000), true,
      'the dialog with no usable button was reached');
    // A person closes the dialog without starting a game: the board is unchanged,
    // so no scan enters the game-over branch ever again.
    window.document.querySelectorAll('.board-modal-container-container').forEach((node) => node.remove());
    await wait(700);
    const before = api.state.rematchRounds;
    assert.equal(await until(() => api.state.rematchRounds > before, 25000), true,
      'another rung was scheduled with no dialog on the page');
    assert.equal(api.state.autoPlay, true, 'AUTO never went off');
    assert.equal(api.cfg.sessionStopped, false, 'and nothing was recorded as a stop');
  } finally {
    stop();
  }
});

test('a dialog dismissed right after the press still gets later rungs', async () => {
  const html = MIDGAME +
    '<div class="board-modal-container-container" style="position:fixed">' +
    '<div class="board-modal-component"><div class="game-over-modal-shell-container">' +
    '<div class="game-over-modal-header-component"><div class="game-over-modal-title-component">tester won</div>' +
    '<div class="game-over-modal-subtitle-component">by checkmate</div></div>' +
    '<button class="cc-button-component">Rematch</button>' +
    '<button class="cc-button-component">New 5 min</button></div></div></div>';
  const { window, api, stop } = boot(html, null, {}, (source) =>
    source
      .replace('const REMATCH_RETRY_MS = 12000;', 'const REMATCH_RETRY_MS = 300;')
      .replace(
        'const REMATCH_COOLDOWNS = [30000, 60000, 120000, 300000];',
        'const REMATCH_COOLDOWNS = [200, 240, 280, 320];'
      )
  );
  try {
    api.cfg.newGameDelayMs = [20, 30];
    api.cfg.newGameLongChance = 0;
    api.cfg.newGameLongMs = [20, 30];
    const pressed = [];
    const buttons = window.document.querySelectorAll('.game-over-modal-shell-container .cc-button-component');
    buttons.forEach((el) => el.addEventListener('click', () => pressed.push(el.textContent.trim())));
    assert.equal(await until(() => pressed.length > 0, 15000), true, 'the site button was pressed');
    assert.deepEqual(pressed, ['New 5 min'], 'and it was the new game, not the rematch');
    // The page closes the dialog between the press and the next game starting:
    // the window where the old code marked the game tried and stopped for good.
    window.document.querySelectorAll('.board-modal-container-container').forEach((node) => node.remove());
    assert.equal(await until(() => api.state.rematchRounds >= 1, 20000), true,
      'a later rung was scheduled after the press');
    assert.equal(api.state.autoPlay, true, 'AUTO never went off');
    assert.equal(api.cfg.sessionStopped, false, 'and nothing was recorded as a stop');
  } finally {
    stop();
  }
});

test('a reload keeps the session limit instead of resetting it', async () => {
  const startedAt = Date.now() - 40 * 60 * 1000;
  const { api, stop } = boot(PAGE, (store) => {
    store.setItem('chess-wraith-settings-v1:tester', JSON.stringify({ autoPlayOnLoad: true }));
    store.setItem('chess-wraith-session-v1:tester', JSON.stringify({ startedAt, games: 6 }));
  });
  try {
    assert.ok(await until(() => api.state.gamesPlayed === 6, 5000), 'six games came back');
    assert.equal(api.state.sessionStart, startedAt, 'the clock did not restart');
    assert.equal(api.state.autoPlay, true, 'auto play restored with it');
    assert.ok(api.state.events.some((item) => /resumed/i.test(item.text)), 'and the history says so');
  } finally {
    stop();
  }
});

test('a hard session stop survives a reload until AUTO is resumed', async () => {
  const startedAt = Date.now() - 40 * 60 * 1000;
  const { window, api, stop } = boot(PAGE, (store) => {
    store.setItem('chess-wraith-settings-v1:tester', JSON.stringify({
      sessionMaxGames: 15,
      fullAfkMigrated: true,
      sessionStopped: true,
      sessionStopReason: 'session limit: 15 games'
    }));
    store.setItem('chess-wraith-session-v1:tester', JSON.stringify({ startedAt, games: 15 }));
  });
  try {
    await wait(500);
    assert.equal(api.state.autoPlay, false, 'the cap is not re-armed by the reload');
    assert.equal(api.cfg.sessionStopped, true);
    assert.equal(api.cfg.sessionStopReason, 'session limit: 15 games');
    assert.equal(window.localStorage.getItem('chess-wraith-session-v1:tester'), null, 'the half-run is gone');
    assert.equal(api.state.gamesPlayed, 1, 'a new run starts at one game');

    api.resumeAuto();
    assert.equal(api.state.autoPlay, true);
    assert.equal(api.cfg.sessionStopped, false);
    assert.equal(api.cfg.sessionStopReason, '');
    const stored = JSON.parse(window.localStorage.getItem('chess-wraith-session-v1:tester'));
    assert.equal(stored.games, 1, 'the explicit resume starts a new session');
  } finally {
    stop();
  }
});

test('a passive tab taking the lease back does not rearm a stopped session', async () => {
  const { window, api, stop } = boot(PAGE, (store) => {
    store.setItem('chess-wraith-settings-v1:tester', JSON.stringify({
      sessionMaxGames: 15,
      fullAfkMigrated: true,
      sessionStopped: true,
      sessionStopReason: 'session limit: 15 games'
    }));
    store.setItem('chess-wraith-tab-v1', JSON.stringify({ id: 'other', at: Date.now() }));
  });
  try {
    await wait(300);
    assert.equal(api.state.passiveTab, true, 'the other tab owns the board');
    assert.equal(api.state.autoPlay, false);

    window.localStorage.removeItem('chess-wraith-tab-v1');
    api.heartbeatTab();
    assert.equal(api.state.passiveTab, false, 'this tab owns the board again');
    assert.equal(api.state.autoPlay, false, 'the stopped account stays stopped');
    assert.match(api.state.warn, /session limit: 15 games/);
  } finally {
    stop();
  }
});

test('the history is per account, so a second login does not inherit the night', async () => {
  const { window, api, stop } = boot();
  try {
    window.localStorage.setItem('chess-wraith-history-v1:other', JSON.stringify([
      { at: Date.now(), text: 'session limit: 3h' }
    ]));
    api.adoptAccountSettings('other');
    assert.equal(api.state.events.length, 1, 'the stored line came back');
    assert.equal(api.state.events[0].text, 'session limit: 3h');
    assert.equal(api.state.settingsAccount, 'other');
  } finally {
    stop();
  }
});

test('boot reaches the engine and asks it for a move', async () => {
  const { api, stop } = boot();
  try {
    await wait(1400);
    assert.ok(api.state.analysis, 'an analysis exists');
    assert.ok(Array.isArray(api.state.analysis.lines) && api.state.analysis.lines.length > 0, 'with lines');
    assert.equal(api.state.analysis.lines[0].bestUci.slice(0, 4), 'e2e4', 'the engine answer reached the panel');
  } finally {
    stop();
  }
});

test('a stored off switch cannot turn AUTO off', async () => {
  const { api, stop } = boot(PAGE, (store) => {
    store.setItem('chess-wraith-settings-v1:tester', JSON.stringify({
      autoPlayOnLoad: false,
      autoRematch: false,
      alwaysAuto: false
    }));
  });
  try {
    assert.equal(api.state.autoPlay, true, 'the page boots with AUTO on');
    assert.equal(api.cfg.autoPlayOnLoad, true, 'the stored false was pinned');
    assert.equal(api.cfg.autoRematch, true, 'a finished game still queues the next one');
    assert.equal(api.cfg.alwaysAuto, true);
  } finally {
    stop();
  }
});

test('Alt+Shift+A resumes AUTO and can never turn it off', () => {
  const { window, api, stop } = boot();
  try {
    api.state.autoPlay = false;
    api.cfg.autoPlayOnLoad = false;
    const press = () => window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'a', altKey: true, shiftKey: true }));
    press();
    assert.equal(api.state.autoPlay, true, 'the first press resumes');
    press();
    assert.equal(api.state.autoPlay, true, 'the second press is not an off switch');
    assert.equal(api.cfg.autoPlayOnLoad, true);
  } finally {
    stop();
  }
});

test('the panic key stops the session instead of only hiding the panel', () => {
  const { window, api, stop } = boot();
  try {
    api.state.autoPlay = true;
    api.cfg.autoRematch = true;
    api.cfg.autoPlayOnLoad = true;
    api.cfg.afkKeepAlive = true;
    api.cfg.pauseWhenHidden = false;
    window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 's', altKey: true, shiftKey: true }));
    assert.equal(api.state.autoPlay, false, 'auto play is off');
    assert.equal(api.cfg.autoRematch, false, 'the rematch is disarmed while stopped');
    assert.equal(api.cfg.autoPlayOnLoad, false, 'and it will not re-arm on the next load');
    assert.equal(api.cfg.afkKeepAlive, false, 'keep-alive audio is off');
    assert.equal(api.cfg.pauseWhenHidden, true, 'hidden play is off');
    assert.equal(api.cfg.afkStopped, true, 'and the next load knows to bring AFK back');
    assert.equal(api.panel.hidden, true, 'the panel is gone');
    assert.match(api.state.events[0].text, /panic stop/, 'and the history says why');
  } finally {
    stop();
  }
});
test('a game played as black scores from the colour on screen, not a default', async () => {
  // The board is flipped because we are Black. The dialog says White won, so
  // this is a loss. Before the snapshot carried `flipped`, everything downstream
  // answered "white" and this counted as a win.
  const html = MIDGAME.replace('class="board"', 'class="board flipped"') +
    '<div class="board-modal-container-container" style="position:fixed">' +
    '<div class="board-modal-component"><div class="game-over-modal-shell-container">' +
    '<div class="game-over-modal-header-component"><div class="game-over-modal-title-component">White Won</div>' +
    '<div class="game-over-modal-subtitle-component">by checkmate</div></div></div></div></div>';
  const { api, stop } = boot(html);
  try {
    api.cfg.autoRematch = false;
    assert.equal(await until(() => api.state.gameOverSeen && api.state.snapshot), true, 'the dialog is seen');
    assert.equal(api.state.snapshot.flipped, true, 'the snapshot knows the board is flipped');
    assert.equal(api.state.results.loss, 1, 'White won and we are Black');
    assert.equal(api.state.results.win, 0);
  } finally {
    stop();
  }
});
test('the strength asked of the engine is the account\'s own rating', async () => {
  // The harness profile is 1480 rapid with 80 games, so the rating is settled.
  const { api, stop } = boot();
  try {
    assert.equal(await until(() => api.state.eloSource === 'account', 9000), true, 'the profile rating is adopted');
    assert.ok(api.state.formOffset >= -30 && api.state.formOffset <= 30, 'form stays a bad day or a good one');
    assert.ok(api.state.effectiveElo >= 1405 && api.state.effectiveElo <= 1505,
      `effectiveElo ${api.state.effectiveElo} outside the account envelope`);
    assert.ok(api.state.effectiveElo <= 1480 + 25, 'never asked to play above the account plus a hair');
  } finally {
    stop();
  }
});
test('a signed-out tab plays at the documented default, not the engine floor', async () => {
  // No navbar name and a 404 from the stats endpoint: the fallback chain is
  // manual target, then 1500. It used to be null, which the engine clamps to 1320.
  const { api, stop } = boot(PAGE, null, { signedOut: true });
  try {
    assert.equal(await until(() => api.state.eloSource !== 'target', 6000), true, 'the source is decided');
    assert.equal(api.state.eloSource, 'default');
    assert.equal(api.state.effectiveElo, 1500, 'the documented default, not the floor');
  } finally {
    stop();
  }
});
test('learning the opponent\'s rating re-anchors the strength in the same game', async () => {
  // No account, so there is no async profile fetch to race: base is the
  // documented 1500 and form is 0. Opponent 1000 wants 1130, the envelope floor
  // is 1425, so the answer is exactly 1425 — the boot value was 1500.
  const { api, stop } = boot(RATED, null, { signedOut: true });
  try {
    assert.equal(await until(() => api.state.opponentRating === 1000, 9000), true, 'the rating is read');
    assert.equal(api.state.effectiveElo, 1425, 'the envelope floor, in the same game');
    // A second scan of the same page must not move it again.
    await new Promise((resolve) => setTimeout(resolve, 2400));
    assert.equal(api.state.effectiveElo, 1425, 'stable across scans');
  } finally {
    stop();
  }
});
test('the report carries the whole anchor chain, not only its result', async () => {
  const { api, stop } = boot(RATED);
  try {
    assert.equal(
      await until(() => api.state.opponentRating === 1000 && api.state.eloSource === 'account', 9000),
      true,
      'the rival and the account are both known'
    );
    const report = api.report();
    assert.match(report, /rival 1000/);
    assert.match(report, /rating 1480 rapid/);
    assert.match(report, new RegExp('form ' + (api.state.formOffset > 0 ? '\\+' : '') + api.state.formOffset));
    assert.match(report, new RegExp('effective ' + api.state.effectiveElo + ' \\(account\\)'));
  } finally {
    stop();
  }
});
test('the repertoire is read for the side that is on move, and only when it exists', async () => {
  const { api, stop } = boot(PAGE, null, { signedOut: true });
  try {
    assert.equal(await until(() => api.state.snapshot && api.state.snapshot.turn, 9000), true, 'the board is read');
    assert.equal(api.openingShares(), null, 'no pace profile, no repertoire');
    api.state.paceProfile = { cls: 'blitz', medianMs: 1600, opening: { white: { e4: 1 }, black: { c5: 1 }, games: 3 } };
    assert.equal(api.openingShares(), null, 'three games is not a repertoire');
    const opening = {
      white: { e4: 0.75, d4: 0.25 },
      black: { c5: 0.5, e5: 0.5 },
      blackByFirst: { e2e4: { c5: 0.85, e5: 0.15 }, d2d4: { d5: 0.9, Nf6: 0.1 } },
      games: 9
    };
    api.state.paceProfile = { cls: 'blitz', medianMs: 1600, opening };
    api.state.snapshot = { ...api.state.snapshot, turn: 'w' };
    assert.deepEqual({ ...api.openingShares() }, { e4: 0.75, d4: 0.25 });
    // As black the table is the one for the move that was actually played.
    api.state.snapshot = { ...api.state.snapshot, turn: 'b', uciMoves: ['e2e4'] };
    assert.deepEqual({ ...api.openingShares() }, { c5: 0.85, e5: 0.15 });
    api.state.snapshot = { ...api.state.snapshot, uciMoves: ['d2d4'] };
    assert.deepEqual({ ...api.openingShares() }, { d5: 0.9, Nf6: 0.1 });
    // A first move the account never faced falls back to the engine, not to an
    // average that would recommend a reply it never plays.
    api.state.snapshot = { ...api.state.snapshot, uciMoves: ['c2c4'] };
    assert.equal(api.openingShares(), null);
    // A bot game has no pace profile: the clockless repertoire answers instead.
    api.state.paceProfile = null;
    api.state.repertoire = { white: { e4: 1 }, black: { c5: 1 }, blackByFirst: { e2e4: { c5: 1 } }, games: 6 };
    api.state.snapshot = { ...api.state.snapshot, turn: 'w', uciMoves: [] };
    assert.deepEqual({ ...api.openingShares() }, { e4: 1 });
    // The tree: the third move is conditioned on the first two, and the deepest
    // node the account has wins.
    api.state.repertoire = {
      white: { e4: 1 },
      black: {},
      blackByFirst: {},
      games: 9,
      tree: { '': { e4: 1 }, e4: { e5: 1 }, 'e4 e5': { Nf3: 0.9, Bc4: 0.1 }, 'e4 c5': { Nf3: 1 } }
    };
    api.state.snapshot = { ...api.state.snapshot, turn: 'b', uciMoves: ['e2e4'] };
    assert.deepEqual({ ...api.openingShares() }, { e5: 1 }, 'after 1.e4 the tree answers e5');
    api.state.snapshot = { ...api.state.snapshot, turn: 'w', uciMoves: ['e2e4', 'e7e5'] };
    assert.deepEqual({ ...api.openingShares() }, { Nf3: 0.9, Bc4: 0.1 }, 'after 1.e4 e5, 2.Nf3');
    // A node the tree has never seen is no table: a shallower node belongs to
    // a move already played, so its SAN is not legal in this position.
    api.state.snapshot = { ...api.state.snapshot, uciMoves: ['e2e4', 'e7e5', 'g1f3'] };
    assert.equal(api.openingShares(), null);
    api.state.snapshot = { ...api.state.snapshot, uciMoves: ['e2e4', 'c7c5'] };
    assert.deepEqual({ ...api.openingShares() }, { Nf3: 1 });
    // Past the opening the engine has the position, not an opening table.
    api.state.snapshot = { ...api.state.snapshot, uciMoves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5a4', 'g8f6'] };
    assert.equal(api.openingShares(), null);
  } finally {
    stop();
  }
});
test('a one-move game is not "1 moves" in the copied report', () => {
  const { api, stop } = boot(RATED);
  try {
    api.state.lastReport = { result: 'win', moves: 1 };
    const text = api.report();
    assert.match(text, /1 move\b/);
    assert.doesNotMatch(text, /1 moves/);
  } finally {
    stop();
  }
});
