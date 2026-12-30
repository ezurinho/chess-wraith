function registerButler() {
  if (!debugEnabled()) return;
  const api = {
    version: VERSION,
    state,
    config: cfg,
    engine,
    panel,
    openingShares: () => openingShares(),
      chooseMove: (lines, opts) => chooseMove(lines, cfg, { top1Streak: state.top1Streak, oppElo: state.oppEloEstimate, ...(opts || {}) }),
    computeDelay: (opts) => computeDelay(cfg, opts),
    refineDecision: (lines, opts) => refineDecision(lines, opts),
    phaseTime: (fen, ply) => phaseMoveTime(cfg.moveTimeMs, fen, ply),
    // "Why did it not rematch?" answered without reading the source: what the
    // picker would press right now, and what it would press after a decline.
    rematchButton: (skip) => {
      const el = findRematchButton(skip);
      return el ? (el.textContent || '').trim() : null;
    },
    scan: () => runScan(),
    // The play path is the one thing unit tests cannot reach: these two let the
    // debug build be driven on a real board, which is how the click geometry is
    // checked against chess.com instead of against a fixture.
    snapshot: () => state.snapshot,
    playMove: (uci, fen) => playMove(uci, fen || (state.snapshot && state.snapshot.fen), null),
    analyze: (force) => state.snapshot && analyze(state.snapshot, force !== false),
    report: () => reportText(),
    board: boardReport,
    ready: () => engine.ready,
    // Every legal move in the position, UCI. Calibration needs an opponent that
    // is not the engine, and the rules module is deleted from the page globals
    // after boot; this is the only way back to it from a debug session.
    legalMoves: () => (state.snapshot ? Chess.generateLegalMoves(state.snapshot).map((m) => Chess.moveToUci(m)) : []),
    retryEngine: () => engine.retryNnue(),
    checkUpdate: () => checkUpdate(true),
    refreshRating: () => syncAccountRatings(true),
    // One call that answers "is this install actually working", so a report is
    // a list of facts instead of a screenshot and a guess.
    selftest: async () => {
      const checks = [];
      const add = (name, ok, detail) => checks.push({ name, ok: Boolean(ok), detail: detail == null ? '' : String(detail) });
      add('version', /^\d+\.\d+\.\d+$/.test(VERSION), VERSION);
      const scan = scanBoard(mySide(state.snapshot ? state.snapshot.flipped : false));
      add('board', scan && scan.valid, scan && scan.valid ? `${scan.plyCount || 0} ply` : 'no board on this page');
      add('tracker', Boolean(state.snapshot) && state.snapshot.turnCertain !== false, state.snapshot ? `${state.snapshot.fen.split(' ')[1]} to move` : 'no snapshot');
      add('engine', engine.ready, state.engineMode || (engine.ready ? 'ready' : 'booting'));
      // The panel lives in a shadow root: a plain querySelectorAll would count
      // zero and call a working panel broken. `panel.host` is the mount point,
      // so the tree is found from one of the elements the panel bound.
      const root = panel.el.rating ? panel.el.rating.getRootNode() : panel.host;
      const names = root && root.querySelectorAll ? Array.from(root.querySelectorAll('[data-el]')).map((node) => node.getAttribute('data-el')) : [];
      const bound = Object.keys(panel.el || {}).length;
      add('panel', names.length > 0 && new Set(names).size === names.length && bound >= new Set(names).size, `${new Set(names).size} bindings, ${bound} resolved`);
      const storage = storageProbe();
      add('storage', storage === 'writable', storage);
      add('rating', state.eloSource !== 'default' || !state.accountRatings, state.accountRatings ? `${accountRatingNow() || '?'} ${state.ratingClass}` : state.ratingError || 'no account');
      add('update', !state.updateLatest || !versionNewer(state.updateLatest, VERSION) || state.updateVerified, state.updateLatest || 'not checked');
      // The pace and the pace parser are the part of the script that cannot be
      // checked by looking at the page: if the parser breaks on a chess.com
      // format change, the delay silently falls back to a fixed window.
      const paced = parseClockTimes(SELFTEST_PGN, 'w');
      add('pace parser', paced.length >= 2 && paced.every((ms) => ms === 10000), paced.length ? `${paced.length} moves, ${paced[0]} ms` : 'no samples');
      const probe = computeDelay(cfg, { plyCount: 24, gapCp: 40, clockSeconds: 180, budgetSeconds: 180, oppTempoMs: 1400 });
      add('delay', Number.isFinite(probe) && probe >= 250 && probe <= 9000, `${Math.round(probe)} ms`);
      add('settings key', settingsKeyFor('Someone') === `${STORAGE_KEY}:someone` && settingsKeyFor('') === STORAGE_KEY, settingsKeyFor(currentAccount() || ''));
      return { ok: checks.every((check) => check.ok), checks };
    },
    analyzeNow: () => analyze(state.snapshot, true),
    playNow,
    copyReport,
    copyDay,
    copyBackup,
    restoreBackup,
    copyStats,
    copyReviews,
    copyDrills,
    copyStatsJson,
    copyFen,
    copyPgn,
    copyAnnotatedPgn,
    exportPgn,
    autoSavePgn,
    copyArchive,
    refresh: () => refreshPanel(),
    agent: ChessWraithAgent,
    resumeAuto,
    unload() {
      clearAutoTimer();
      clearRematchTimer();
      stopKeepAlive();
      stopPageTicker();
      engine.destroy();
      panel.unmount();
      if (boardObserver) boardObserver.disconnect();
      if (docObserver) docObserver.disconnect();
      window.removeEventListener('keydown', onKeyDown, true);
      if (scanTimer) clearInterval(scanTimer);
      if (keepAliveUnlock) {
        window.removeEventListener('pointerdown', keepAliveUnlock, true);
        window.removeEventListener('keydown', keepAliveUnlock, true);
        keepAliveUnlock = null;
      }
      delete globalThis.ChessWraith;
    }
  };
  globalThis.ChessWraith = api;
}

function clearAutoTimer() {
  if (state.autoTimer) {
    clearTimeout(state.autoTimer);
    state.autoTimer = null;
  }
  // A cleared timer is no plan: the row must not keep naming a move that will
  // not be played.
  state.armedMove = null;
}

let moveRetryTimer = null;

function clearMoveRetry() {
  if (moveRetryTimer) {
    clearTimeout(moveRetryTimer);
    moveRetryTimer = null;
  }
}

// A swallowed click is not a stopped session: retry the same analysis a few times
// with growing pauses, then stop and say so.
function armMoveRetry() {
  const plan = moveRetryPlan(state.moveMisses + 1);
  if (!plan.retry) {
    // Full AFK: a board that swallowed three gestures is a reason to wait and
    // look again, not to end the night. Nothing else would re-arm it.
    state.warn = 'the board is not taking moves; retrying';
    noteEvent('board not taking moves; retry');
    state.moveMisses = 0;
    state.autoMovedFen = null;
    clearMoveRetry();
    refreshPanel();
    scheduleScan(4000);
    return;
  }
  state.moveMisses = Math.max(1, state.moveMisses + 1);
  state.warn = `move not taken, retrying (${state.moveMisses}/3)`;
  refreshPanel();
  clearMoveRetry();
  moveRetryTimer = setTimeout(() => {
    moveRetryTimer = null;
    if (!state.autoPlay || !state.snapshot || !state.analysis) return;
    if (state.gameOverSeen) return;
    // The game moved on while we waited; the next scan has fresh work to do.
    if (state.analysis.fen !== state.snapshot.fen) return;
    if (mySide(state.snapshot.flipped) !== state.snapshot.turn) return;
    playNow()
      .then((played) => {
        if (played) {
          state.moveMisses = 0;
          if (/^move not taken/.test(state.warn)) state.warn = '';
          refreshPanel();
        } else armMoveRetry();
      })
      .catch(() => armMoveRetry());
  }, plan.delayMs);
}

function clearRematchTimer() {
  if (state.rematchTimer) {
    clearTimeout(state.rematchTimer);
    state.rematchTimer = null;
  }
  state.nextGameAt = 0;
}

function syncKeepAlive() {
  if (cfg.afkKeepAlive) state.keepAlive = startKeepAlive();
  else state.keepAlive = stopKeepAlive();
  return state.keepAlive;
}

// One owner for everything the next game has to forget. The cooldown keeps the
// round count on purpose: that is what makes the ladder back off.
function resetRematchState(keepRounds = false) {
  clearRematchTimer();
  state.rematchTried = false;
  state.rematchAttempts = 0;
  state.rematchTriedTexts = [];
  state.rematchMisses = 0;
  if (!keepRounds) state.rematchRounds = 0;
}

function scheduleRematchRetry() {
  const wait = rematchCooldownMs(state.rematchRounds);
  state.rematchRounds += 1;
  state.nextGameAt = Date.now() + wait;
  state.rematchTimer = setTimeout(() => {
    state.rematchTimer = null;
    state.nextGameAt = 0;
    if (!state.autoPlay || !state.gameOverSeen) return;
    resetRematchState(true);
    queueRematch();
  }, wait);
}

function stopRematch(reason) {
  state.rematchTried = true;
  clearRematchTimer();
  noteEvent(reason);
  state.warn = reason;
  refreshPanel();
  // The ladder is armed here, not by the scan: a dialog the page closes on its
  // own would never reach the game-over branch again, and the run would park.
  scheduleRematchRetry();
}

// Press one button and, if the dialog is still there later, the next one. A
// rematch the opponent never accepts otherwise leaves the session parked on a
// dead dialog with no way back.
function pressRematch() {
  const button = findRematchButton(state.rematchTriedTexts);
  if (!button) {
    stopRematch('no next game button; retrying shortly');
    return;
  }
  const text = (button.textContent || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (text) state.rematchTriedTexts.push(text);
  state.rematchAttempts += 1;
  button.click();
  noteEvent(`pressed ${text || 'the game button'}`);
  state.warn = '';
  scheduleScan(900);
  if (state.rematchAttempts >= 3) {
    stopRematch('next game declined; retrying shortly');
    return;
  }
  const retryAt = clampInt(cfg.rematchRetryMs, 300, 60000, REMATCH_RETRY_MS);
  state.nextGameAt = Date.now() + retryAt;
  state.rematchTimer = setTimeout(() => {
    state.rematchTimer = null;
    state.nextGameAt = 0;
    if (!state.autoPlay) return;
    // A new game clears this timer in onNewGame, so an unseen one here is a
    // dialog that left between the press and the board changing.
    if (!state.gameOverSeen) return;
    if (!hasGameOverModal()) {
      // Waiting for the scan would park the run: a page without the dialog never
      // enters the game-over branch. Arm the ladder and keep looking for it.
      state.warn = 'next game dialog closed; retrying shortly';
      refreshPanel();
      scheduleRematchRetry();
      return;
    }
    pressRematch();
  }, retryAt);
  refreshPanel();
}

// A cap the user armed is the one stop AUTO still takes. It is persisted, so a
// reload cannot turn it into a fresh run; only an explicit resume starts one.
function stopForSessionLimit(limit) {
  state.autoPlay = false;
  state.warn = limit.reason;
  cfg.sessionStopped = true;
  cfg.sessionStopReason = limit.reason;
  saveSettings(cfg);
  noteEvent(limit.reason);
  clearSession();
  state.sessionStart = Date.now();
  state.gamesPlayed = 1;
  state.results = { win: 0, loss: 0, draw: 0 };
  state.lossStreak = 0;
  // The game number is part of the score, not of the clock: a new run starts at
  // game 1, and a stale number would skip the result of game N once this run
  // reached it.
  state.resultGame = 0;
  state.resultText = '';
  refreshPanel();
}

// AFK, in the same shape as nitro-wraith: wait like a person, press the button
// the site offers, and keep asking instead of pretending to work.
function queueRematch() {
  if (!state.autoPlay || !state.gameOverSeen || state.rematchTimer) return;
  if (state.rematchTried) {
    // One failed round is not the end: wait out the current rung and ask again.
    // The scan calls this on every pass while the game is over.
    scheduleRematchRetry();
    return;
  }
  const limit = sessionLimit({
    startedAt: state.sessionStart,
    games: state.gamesPlayed,
    now: Date.now(),
    maxGames: cfg.sessionMaxGames,
    maxMs: cfg.sessionMaxMs
  });
  if (limit.stop) {
    stopForSessionLimit(limit);
    return;
  }
  const delay = nextGameDelay(cfg);
  state.nextGameAt = Date.now() + delay;
  state.rematchTimer = setTimeout(() => {
    state.rematchTimer = null;
    state.nextGameAt = 0;
    if (!state.autoPlay) return;
    if (!hasGameOverModal()) {
      // The dialog can paint late. Look once more before calling it a miss.
      state.rematchMisses += 1;
      if (state.rematchMisses < 3) {
        state.nextGameAt = Date.now() + 4000;
        state.rematchTimer = setTimeout(() => {
          state.rematchTimer = null;
          state.nextGameAt = 0;
          queueRematch();
        }, 4000);
        refreshPanel();
        return;
      }
      // Three looks and no dialog: wait a rung and look again. Setting
      // `rematchTried` here is what used to park the night for good.
      scheduleRematchRetry();
      return;
    }
    pressRematch();
  }, delay);
  refreshPanel();
}

function onNewGame() {
  // A retry armed for the old game must not fire into the new one and mark the
  // rematch as already tried, which would silently end the session later.
  resetRematchState();
  clearMoveRetry();
  state.armedMove = null;
  state.moveMisses = 0;
  state.foreignHits = 0;
  state.foreignFen = null;
  state.gamesPlayed += 1;
  state.resultGame = 0;
  state.resultText = '';
  // The account's rating is the anchor, so a long session has to follow it:
  // three games and twenty minutes is often enough to have moved, and rare
  // enough to keep the public endpoint quiet.
  if (ratingRefreshDue(Date.now(), state.ratingAt, state.gamesPlayed, state.ratingGames)) {
    syncAccountRatings(true);
  }
  resolveElo();
  saveSession();
  state.gameOverSeen = false;
  state.gameOverTries = 0;
  state.myCpLosses = [];
  state.myAcpl = 0;
  state.myAccuracy = [];
  state.oppCpLosses = [];
  state.oppAccuracy = [];
  state.moveLog = [];
  state.improvisedPicks = 0;
  state.lossRecordedFen = null;
  state.top1Streak = 0;
  state.refinedKey = '';
  // The fair-play profile is this game's, not the session's: an earlier
  // opponent's fixed delays must not keep this game looking varied.
  resetFairPlay(state.delayHistory);
  // A new game is a new clock and a new opponent. Carrying the previous peak
  // would rate a 1-minute game as rapid and pace it like a 10-minute one.
  state.clockPeak = 0;
  state.tempoSamples = [];
  state.peakLead = null;
  // The old game's arrow is not this game's plan.
  paintBoardOverlay(state.boardEl, null, false, true);
  // A new game re-arms AUTO unless the tab was explicitly stopped: autoPlayOnLoad
  // is the one flag Stop clears and the next boot restores.
  if (cfg.autoPlayOnLoad && !cfg.sessionStopped) state.autoPlay = true;
}

// AFK is only the hidden half now: the rematch is part of AUTO and can no longer
// be turned off. The chip toggles keep-alive and play-while-hidden together, the
// way nitro-wraith's AFK switch does.
function toggleAfk(next) {
  cfg.afkStopped = false;
  if (!(next && typeof next === 'object')) {
    cfg.afkKeepAlive = !cfg.afkKeepAlive;
    cfg.pauseWhenHidden = !cfg.afkKeepAlive;
  }
  syncKeepAlive();
  saveSettings(cfg);
  refreshPanel();
}

// Every meaningful transition is written here, not just the current warn: the
// user comes back hours later and the last line is what explains the night.
function noteEvent(text) {
  const next = pushEvent(state.events, text, Date.now());
  if (next.length === state.events.length && state.events.length > 0) return;
  state.events = next;
  saveHistory();
  refreshPanel();
}
