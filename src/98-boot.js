// The AUTO chip and Alt+Shift+A can only resume. There is no path that turns the
// mode off: Stop is the one pause, and it lives on the header's square button.
function resumeAuto() {
  const wasStopped = !cfg.autoPlayOnLoad || cfg.sessionStopped;
  enforceAuto();
  cfg.sessionStopped = false;
  cfg.sessionStopReason = '';
  state.autoPlay = true;
  state.warn = '';
  resetRematchState();
  if (wasStopped) {
    // A stopped run is finished: the next one starts the clock again.
    clearSession();
    state.sessionStart = Date.now();
    state.gamesPlayed = 1;
    state.results = { win: 0, loss: 0, draw: 0 };
    state.lossStreak = 0;
    state.resultGame = 0;
    state.resultText = '';
    state.gameOverTries = 0;
    saveSession();
  }
  saveSettings(cfg);
  if (state.analysis && state.snapshot && state.analysis.fen === state.snapshot.fen) {
    scheduleAutoMove(state.analysis);
  }
  scheduleScan(0);
  refreshPanel();
}

// Settings that change the question we ask the engine: the running search is
// now wrong, so drop it and rescan.
function settingsChanged(next) {
  Object.assign(cfg, next);
  saveSettings(cfg);
  resolveElo();
  state.analyzedFen = null;
  engine.stop();
  scheduleScan(60);
  refreshPanel();
}

// Settings that only change how we present or pace the answer. The analysis
// already in flight is still valid; killing it on a theme click was a bug.
function settingsApplied(next) {
  Object.assign(cfg, next);
  // The Tune controls can drop every cap to zero. A stored stop belongs to the
  // cap that produced it, so with no cap armed the stop is cleared, the same
  // rule the next load applies.
  if (!(cfg.sessionMaxGames > 0) && !(cfg.sessionMaxMs > 0) && !(cfg.stopAfterLosses > 0)
    && cfg.sessionStopped) {
    cfg.sessionStopped = false;
    cfg.sessionStopReason = '';
  }
  saveSettings(cfg);
  resolveElo();
  refreshPanel();
}

const panel = new WraithPanel(cfg, {
  resumeAuto,
  toggleAuto: resumeAuto,
  stop: () => stopAuto(false),
  toggleAfk,
  step: () => playNow().catch(() => false),
  scan: () => {
    state.analyzedFen = null;
    runScan();
    analyze(state.snapshot, true);
  },
  checkUpdate: () => checkUpdate(true),
  openUpdate: () => {
    const latest = String(state.updateLatest || '');
    if (versionNewer(latest, VERSION) && state.updateVerified) {
      window.open(state.updateUrl || UPDATE_DOWNLOAD_URL, '_blank', 'noopener');
    } else {
      checkUpdate(true);
    }
  },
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
  copyAnnotated: copyAnnotatedPgn,
  exportPgn,
  copyArchive,
  hide: () => panel.toggleHidden(),
  refresh: () => refreshPanel(),
  settingsChanged,
  settingsApplied
});

engine.onReady = (mode) => {
  // A guard message is the reason the panel exists in that moment; the engine
  // coming up must not wipe the reason auto-play is off.
  // The engine can settle just after the user copies; that must not erase the
  // confirmation or the copy-blocked message that explains what to do next.
  const keep = /^(paused|another tab|report copied|day copied|backup copied|archive copied|restored |restore failed|clipboard is empty|no saved data to copy yet|no archived games yet|stats copied|review csv copied|drill plan copied|copy blocked|no games to copy yet|no finished games today to copy|no reviewed games to copy yet|no drills to copy yet|no move list to copy yet|no position to copy yet|FEN copied|PGN copied|annotated PGN copied)/;
  if (!state.passiveTab && !keep.test(state.warn)) state.warn = '';
  panel.render({ ...statusView(), engine: mode });
};

engine.onError = (message) => {
  // The footer is one line. A CDN URL in the raw error clipped it, so the
  // panel keeps the state and the retry delay; the full error stays in the
  // browser console for diagnosis.
  const text = String(message || '');
  const retry = /retrying in (\d+)s/i.exec(text);
  if (/offline|boot failed/i.test(text)) {
    if (state.copyNotice && Date.now() < state.copyNoticeUntil) {
      state.warn = state.copyNotice;
    } else {
      state.copyNotice = '';
      state.warn = `engine offline${retry ? `; retrying in ${retry[1]}s` : ''}`;
    }
    console.warn('[ChessWraith] engine:', text);
  } else {
    state.warn = text;
  }
  refreshPanel();
};

// The engine sends an info line many times a second while it searches. The
// state follows every line, but repainting the whole panel on each one is
// wasted work: one paint per 150 ms looks the same and costs a fraction.
const PROGRESS_PAINT_MS = 150;
let progressPaintAt = 0;
let progressPaintTimer = null;

function paintProgress() {
  progressPaintTimer = null;
  progressPaintAt = Date.now();
  refreshPanel();
}

engine.onProgress = (result) => {
  if (!state.snapshot || result.fen !== state.snapshot.fen) return;
  state.analysis = result;
  notePeakLead(result);
  const wait = PROGRESS_PAINT_MS - (Date.now() - progressPaintAt);
  if (wait <= 0) {
    if (progressPaintTimer) {
      clearTimeout(progressPaintTimer);
      progressPaintTimer = null;
    }
    paintProgress();
    return;
  }
  if (!progressPaintTimer) progressPaintTimer = setTimeout(paintProgress, wait);
};

engine.onFinal = (result) => {
  if (progressPaintTimer) {
    clearTimeout(progressPaintTimer);
    progressPaintTimer = null;
  }
  progressPaintAt = Date.now();
  onFinal(result);
};

function heartbeatTab() {
  let entry = null;
  try {
    entry = JSON.parse(localStorage.getItem(TAB_KEY) || 'null');
  } catch {
    entry = null;
  }
  const decision = tabLeaseDecision(entry, Date.now(), TAB_TTL_MS, TAB_ID);
  if (decision === 'passive') {
    if (!state.passiveTab) {
      state.passiveTab = true;
      state.autoPlay = false;
      state.warn = 'another tab is playing';
      refreshPanel();
    }
    return;
  }
  const wasPassive = state.passiveTab;
  state.passiveTab = false;
  // Handing the lease back must restore AUTO, unless the account hit the hard
  // cap: a passive tab coming back must not rearm a stopped session.
  if (wasPassive) {
    if (cfg.sessionStopped) {
      state.warn = cfg.sessionStopReason || 'stopped: session limit';
    } else if (cfg.autoPlayOnLoad) {
      state.autoPlay = true;
      if (/another tab/.test(state.warn)) state.warn = '';
    }
  }
  try {
    localStorage.setItem(TAB_KEY, JSON.stringify({ id: TAB_ID, at: Date.now() }));
  } catch {
    /* storage blocked: no lock, no crash */
  }
}

function releaseTab() {
  try {
    const entry = JSON.parse(localStorage.getItem(TAB_KEY) || 'null');
    if (entry && entry.id === TAB_ID) localStorage.removeItem(TAB_KEY);
  } catch {
    /* nothing to clean */
  }
}

function boot() {
  panel.mount();
  // The guard this account already earned, and its published rating: both are
  // what makes the script behave like this player and not like a generic bot.
  state.slackBoost = readGuard();
  heartbeatTab();
  setInterval(heartbeatTab, 3000);
  startUpdateCheck();
  syncAccountRatings();
  syncPaceProfile();
  syncRepertoire();
  // Clicking the rating asks again instead of waiting out the six-hour cache.
  if (panel.el && panel.el.rating) {
    panel.el.rating.style.cursor = 'pointer';
    panel.el.rating.addEventListener('click', () => syncAccountRatings(true));
  }
  // Same idea for the pace: clicking it re-reads the account's public games
  // instead of waiting out the six-hour cache.
  if (panel.el && panel.el.pace) {
    panel.el.pace.style.cursor = 'pointer';
    panel.el.pace.addEventListener('click', () => syncPaceProfile(true));
  }
  window.addEventListener('pagehide', releaseTab);
  panel.render(statusView());
  refreshPanel();
  syncKeepAlive();
  // Autoplay policies keep a new AudioContext suspended until a gesture. AFK is
  // on by default, so the first click or key press is when keep-alive can start.
  keepAliveUnlock = () => {
    if (cfg.afkKeepAlive && keepAliveStatus() !== 'on') syncKeepAlive();
    if (keepAliveStatus() === 'on') {
      window.removeEventListener('pointerdown', keepAliveUnlock, true);
      window.removeEventListener('keydown', keepAliveUnlock, true);
      keepAliveUnlock = null;
    }
  };
  window.addEventListener('pointerdown', keepAliveUnlock, true);
  window.addEventListener('keydown', keepAliveUnlock, true);
  engine.boot();
  // The strength must exist before the first search, not after the first rating
  // fetch: a signed-out tab or a blocked profile request used to leave it null
  // and the engine fell back to its own 1320 floor.
  resolveElo();
  window.addEventListener('keydown', onKeyDown, true);
  // Clicks on the panel itself are not "a hand on the board".
  window.addEventListener(
    'pointerdown',
    (event) => {
      if (panel.host && event.target === panel.host) return;
      state.boardTouchAt = Date.now();
    },
    true
  );

  docObserver = new MutationObserver(() => {
    if (!state.boardEl || !state.boardEl.isConnected) scheduleScan(140);
  });
  docObserver.observe(document.body || document.documentElement, { childList: true, subtree: true });

  runScan();
  startPageTicker();
  scanTimer = setInterval(() => {
    const tickAt = Date.now();
    if (state.lastTickAt) {
      const throttled = throttleDecision({
        hidden: document.visibilityState === 'hidden',
        lagMs: tickAt - state.lastTickAt,
        expectedMs: 2000
      });
      if (throttled !== state.throttled) {
        state.throttled = throttled;
        if (throttled && !state.warn) state.warn = 'tab hidden · timers batched by the browser';
        if (!throttled && /timers batched/.test(state.warn || '')) state.warn = '';
        refreshPanel();
      }
    }
    state.lastTickAt = tickAt;
    // The next-game countdown in the AFK line ticks in whole seconds: repaint
    // while a next-game timer is armed so the number moves without a scan.
    if (state.nextGameAt && state.gameOverSeen) refreshPanel();
    // The Plan row countdown ticks in whole seconds the same way.
    else if (state.armedMove) refreshPanel();
    if (!state.boardEl || !state.boardEl.isConnected) {
      scheduleScan(0);
      return;
    }
    if (!state.analysis && !state.thinking) {
      runScan();
      return;
    }
    // Self-heal. Our turn, a fresh analysis, and nothing armed: every other path
    // that arms a move lives inside a callback that already ran or was skipped.
    // This tick is the only thing left that can notice, and without it the panel
    // says "playing" while nothing plays.
    if (!state.snapshot) return;
    if (!autoArmDecision({
      autoPlay: state.autoPlay,
      thinking: state.thinking,
      autoTimer: state.autoTimer,
      retryTimer: moveRetryTimer,
      gameOver: state.gameOverSeen,
      analysisFen: state.analysis ? state.analysis.fen : '',
      snapshotFen: state.snapshot.fen,
      ourTurn: mySide(state.snapshot.flipped) === state.snapshot.turn
    })) return;
    if (!state.analysis || !state.snapshot) return;
    if (state.analysis.fen !== state.snapshot.fen) return;
    if (mySide(state.snapshot.flipped) !== state.snapshot.turn) return;
    scheduleAutoMove(state.analysis);
  }, 2000);

  registerButler();
  if (typeof agentBootBrowser === 'function') agentBootBrowser();
}

boot();
