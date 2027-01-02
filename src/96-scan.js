let scanTimer = null;
let scanQueued = false;

function scheduleScan(delayMs = 90) {
  if (scanQueued) return;
  scanQueued = true;
  setTimeout(() => {
    scanQueued = false;
    runScan();
  }, delayMs);
}

function runScan() {
  state.lastScanAt = Date.now();
  const side = mySide(state.snapshot ? state.snapshot.flipped : false);
  const scanned = scanBoard(side);
  if (!scanned) {
    if (state.boardEl) {
      state.boardEl = null;
      state.snapshot = null;
      state.analysis = null;
      refreshPanel();
    }
    return;
  }

  if (scanned.boardEl !== state.boardEl) attachBoard(scanned.boardEl);

  if (!scanned.valid) {
    refreshPanel();
    return;
  }

  state.clockSeconds = scanned.clockSeconds;
  if (Number(scanned.clockSeconds) > state.clockPeak) {
    state.clockPeak = Number(scanned.clockSeconds);
    // The clock names the time class, and the time class picks which published
    // rating anchors the game: a bullet game against the rapid anchor would be
    // three hundred Elo of drift nobody asked for.
    const cls = timeClassFromSeconds(state.clockPeak);
    if (state.accountRatings && cls !== state.ratingClass) resolveElo();
    // The clock also names which published pace to anchor to.
    if (state.accountRatings && (!state.paceProfile || state.paceProfile.cls !== cls)) syncPaceProfile();
  }
  // The opponent's published rating is part of the anchor, and it is read from
  // the page, not from the account: learning it after boot used to wait for the
  // next game, so game one was played as if he were unrated.
  if (scanned.opponentRating !== state.opponentRating) {
    state.opponentRating = scanned.opponentRating;
    if (scanned.opponentRating) resolveElo();
  }
  // The rival's public games: one read per rival, cached for six hours. A new
  // name clears the old card before the new read starts.
  const rival = scanned.opponentName || null;
  if (rival !== state.opponentName) {
    state.opponentName = rival;
    state.scout = null;
    state.scoutFor = '';
    state.scoutError = '';
  }
  if (rival && rival !== currentAccount() && state.scoutFor !== rival) {
    state.scoutFor = rival;
    syncScout(rival).catch(() => {});
  }
  // Same for the signed-in player: the panel used to say "anonymous" while the
  // row under the board said (133), and the engine anchored to 1500.
  if (scanned.myRating !== state.boardRating) {
    state.boardRating = scanned.myRating;
    if (scanned.myRating) resolveElo();
  }

  const prev = state.snapshot;
  const tracked = tracker.updateFromDomSnapshot(scanned.grid, {
    flipped: scanned.flipped,
    plyCount: scanned.plyCount,
    sanMoves: scanned.sanMoves,
    lastHighlightSquares: scanned.lastHighlightSquares,
    activeClockTurn: scanned.activeClockTurn
  });
  if (!tracked) return;
  // The tracker returns the position, not the view: it parses `flipped` and
  // `plyCount` but does not hand them back. Everything downstream asks the
  // snapshot which side we are on (`mySide(snapshot.flipped)`), so without this
  // the answer was always "white" — wrong clock, wrong turn gate and, since
  // 1.36.0, a wrong result for every game played as black.
  const snapshot = { ...tracked, flipped: scanned.flipped, plyCount: scanned.plyCount };

  // A resignation or a flag fall leaves the position untouched, so this cannot
  // live inside `changed` like it used to: a game that ended on time sat on the
  // last board forever, and a session with rematch armed never asked for one.
  if (scanned.gameOver) {
    state.snapshot = snapshot;
    if (!state.gameOverSeen) {
      // The dialog can paint before its verdict. One read and "seen" lost the
      // game; a few scans let the text arrive without parking AUTO forever on
      // a dialog that never names a side.
      const text = readGameResultText();
      const result = text ? parseGameResult(text, currentAccount(), mySide(snapshot.flipped)) : null;
      // The same game number and the same dialog text is the dialog that was
      // already scored; a different text is a new game on the same number.
      const alreadyScored = Number(state.gamesPlayed) > 0
        && Number(state.resultGame) === Number(state.gamesPlayed)
        && (!state.resultText || text === state.resultText);
      const decision = resultReadDecision(result, state.gameOverTries, alreadyScored);
      if (decision.retry) {
        state.gameOverTries += 1;
        state.warn = 'game over · reading the result';
        refreshPanel();
        return;
      }
      state.gameOverSeen = true;
      // One result per game: a lingering dialog that is scanned twice must not
      // count twice, so the game number that produced a result is remembered.
      // A different dialog on the same game number is a new game, so the
      // "already scored" guard must not block it; the text check above is what
      // keeps a reload from counting the same dialog twice.
      if (decision.score && resultCounts({ result, ply: snapshot.plyCount, placement: snapshot.placement, gamesPlayed: state.gamesPlayed, resultGame: alreadyScored ? state.resultGame : 0 })) {
        state.resultGame = state.gamesPlayed;
        state.resultText = text;
        state.results[result] += 1;
        bumpToday(result);
        if (result === 'loss') state.lossStreak = (Number(state.lossStreak) || 0) + 1;
        else state.lossStreak = 0;
        saveSession();
        // The card is built while the losses of this game are still in memory:
        // `onNewGame` clears them, so a report made a second later would be empty.
        state.lastReport = gameReport({
          result,
          moves: snapshot.plyCount,
          myLosses: state.myCpLosses,
          oppLosses: state.oppCpLosses,
          moveLog: state.moveLog.slice(),
          finalFen: snapshot.fen,
          rating: anchoredRating(),
          oppRating: state.opponentRating,
          peakCp: state.peakLead,
          color: mySide(snapshot.flipped) === 'b' ? 'black' : 'white',
          timeClass: Number(state.clockPeak) > 0 ? timeClassFromSeconds(Number(state.clockPeak)) : null,
          opening: openingPrefix(snapshot)[0] || 'unknown',
          openingLine: openingTrackLabel(openingPrefix(snapshot, OPENING_TRACK_PLIES)),
          line: openingPrefix(snapshot, 16),
          oppAccuracy: state.oppAccuracy.slice(),
          at: Date.now()
        });
        state.reportHistory = pushReport(state.reportHistory, state.lastReport);
        saveReport(state.settingsAccount || currentAccount(), state.lastReport);
        saveReportHistory(state.settingsAccount || currentAccount(), state.reportHistory);
        // Full auto: the finished game goes to the remembered PGN folder with no
        // click. It never opens a picker and never falls back to Downloads.
        autoSavePgn();
        if (state.lastReport.myAcpl != null) noteEvent(`report: ${result} · ${state.lastReport.myAcpl} cp`);
        if (state.lastReport.review && state.lastReport.review.errors > 0) {
          noteEvent(`review: ${state.lastReport.review.errors} error${state.lastReport.review.errors === 1 ? '' : 's'}${state.lastReport.review.pattern ? ` · ${state.lastReport.review.pattern.label}` : ''}`);
        }
      }
      state.warn = state.autoPlay ? 'game over · next in a moment' : 'game over · AUTO paused';
      clearAutoTimer();
      clearMoveRetry();
      state.moveMisses = 0;
      // Tilt guard: a losing streak is a reason to stop, not to keep feeding
      // games. The stop is a real stop: a reload does not rearm AUTO.
      const tiltLimit = Number(cfg.stopAfterLosses) || 0;
      if (tiltLimit > 0 && state.lossStreak >= tiltLimit) {
        stopForSessionLimit({ reason: `tilt stop: ${state.lossStreak} losses in a row` });
        return;
      }
      if (state.autoPlay) queueRematch();
    } else if (state.autoPlay) {
      // A dialog that outlives its rematch (declined, no button, a game that
      // never comes) must not park the session: the cooldown in queueRematch
      // is what turns it back into a try.
      queueRematch();
    }
    refreshPanel();
    return;
  }

  const changed = !prev || prev.fen !== snapshot.fen;
  if (changed) {
    // Carry the evaluation of the position we just left onto the new snapshot:
    // the opponent's loss is measured from it once this position is evaluated.
    snapshot.evalWhiteCp =
      prev && state.analysis && state.analysis.lines && state.analysis.lines[0]
        ? state.analysis.lines[0].whiteCp
        : null;
    state.prevSnapshot = prev;
    state.snapshot = snapshot;
    state.analysis = null;
    if (state.autoPlay && prev) {
      const foreign = foreignMoveSeen({
        prevCertain: prev.turnCertain !== false,
        nextCertain: snapshot.turnCertain !== false,
        prevMine: prev.turn === mySide(prev.flipped),
        nextMine: snapshot.turn === mySide(snapshot.flipped),
        hasClock: Number.isFinite(state.clockSeconds) && state.clockSeconds > 0,
        plyAdvanced: plyOf(snapshot) === plyOf(prev) + 1,
        matchedOurGrid: Boolean(state.autoMovedGrid && Chess.gridsEqual(state.autoMovedGrid, scanned.grid))
      });
      if (foreign) {
        // One scan can catch the board mid-paint. The second one, same position,
        // is a person moving, and then stopping is the right answer.
        const samePosition = state.foreignFen === snapshot.fen;
        state.foreignFen = snapshot.fen;
        state.foreignHits = samePosition ? state.foreignHits + 1 : 1;
        clearAutoTimer();
        // Three scans, not two, and never right after my own move: the page
        // repaints the board on every ply, and a scan landing inside that repaint
        // is paint, not a hand. That false positive switched auto-play off in the
        // middle of games, which is the one thing AUTO is not allowed to do.
        const justMoved = Date.now() - (state.lastMyMoveAt || 0) < 2500;
        if (state.foreignHits >= 3 && !justMoved) {
          // Full AFK: nobody is at the board, so a move we did not click is a
          // repaint we misread until proven otherwise. Say it, keep the run.
          state.warn = 'kept playing after a move that was not mine';
          noteEvent('move that was not mine; kept playing');
          state.foreignHits = 0;
        } else {
          state.warn = 'checking a move that was not mine';
          scheduleScan(700);
        }
      } else {
        state.foreignHits = 0;
        state.foreignFen = null;
      }
    }
    state.autoMovedFen = null;
    state.autoMovedGrid = null;
    if (state.gameOverSeen) onNewGame();
    analyze(snapshot, false);
  } else {
    state.snapshot = snapshot;
    refreshPanel();
  }
}

let boardObserver = null;
let docObserver = null;

// A hidden tab is not allowed to run its timers on time, and chess.com keeps the
// clock running anyway: the 2 s scan returns a minute late and the flag falls in
// between. A worker runs its intervals on a different budget, so this one pings
// the page while the tab is out of sight. If the browser batches it too, the
// panel says so and the user knows it is the tab, not the board.
let pageTicker = null;
// The gesture that lets the keep-alive audio start is one listener pair for the
// life of the page, so unload has to know about it.
let keepAliveUnlock = null;

function startPageTicker() {
  if (pageTicker) return;
  try {
    const source = [
      'let t = null;',
      'self.onmessage = (e) => {',
      '  if (e.data === "start" && t === null) t = setInterval(() => self.postMessage(1), 1000);',
      '  if (e.data === "stop") { clearInterval(t); t = null; }',
      '};'
    ].join('\n');
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    const worker = new Worker(url);
    URL.revokeObjectURL(url);
    worker.onmessage = () => {
      if (document.visibilityState !== 'hidden' || !state.autoPlay || state.thinking) return;
      if (Date.now() - state.lastScanAt < 3000) return;
      scheduleScan(0);
    };
    worker.postMessage('start');
    pageTicker = worker;
  } catch {
    pageTicker = null;
  }
}

function stopPageTicker() {
  if (!pageTicker) return;
  try {
    pageTicker.terminate();
  } catch {
    /* already gone */
  }
  pageTicker = null;
}

function attachBoard(boardEl) {
  if (boardObserver) boardObserver.disconnect();
  state.boardEl = boardEl;
  boardObserver = new MutationObserver(() => scheduleScan(70 + Math.floor(Math.random() * 60)));
  boardObserver.observe(boardEl, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'flipped']
  });
  const list = document.querySelector(MOVE_LIST_SELECTOR);
  if (list) {
    boardObserver.observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  }
}

// Stop is the only way out of AUTO, and it is deliberately temporary: it pauses
// this tab, and the next page load pins AUTO on again. `hide` is the panic key.
function stopAuto(hide) {
  state.autoPlay = false;
  cfg.autoPlayOnLoad = false;
  cfg.autoNext = false;
  // Stop is also the AFK kill switch: no hidden play, no keep-alive audio.
  cfg.afkKeepAlive = false;
  cfg.pauseWhenHidden = true;
  cfg.afkStopped = true;
  syncKeepAlive();
  saveSettings(cfg);
  clearAutoTimer();
  clearMoveRetry();
  clearRematchTimer();
  engine.stop();
  state.thinking = false;
  state.warn = 'stopped · AUTO paused';
  noteEvent(hide ? 'panic stop · AUTO paused' : 'stopped · AUTO paused');
  if (hide && !panel.hidden) panel.toggleHidden();
  refreshPanel();
}

function panicStop() {
  stopAuto(true);
}

const THEME_ORDER = ['paper', 'carbon', 'aurora', 'sunset', 'ice', 'violet', 'rgb'];

// Alt+1..7 picks one skin by its place in the TUNE theme row. The digit keys
// are read from `key` first and `code` second because Alt+digit reports the
// digit as the key on Windows and as the code on some layouts. Anything else
// returns null, so the shortcut is ignored instead of guessed.
function themeForShortcut(key) {
  const text = String(key == null ? '' : key);
  let place = 0;
  if (/^[1-7]$/.test(text)) place = Number(text);
  else if (/^Digit[1-7]$/.test(text)) place = Number(text.slice(5));
  return place ? THEME_ORDER[place - 1] : null;
}

// One path for every skin change a shortcut makes: through the panel so the
// swatches and the name stay in sync, and through settingsApplied so the
// choice survives the reload.
function applyThemeShortcut(theme) {
  cfg.theme = theme;
  panel.setTheme(cfg.theme);
  settingsApplied(cfg);
  noteEvent(`theme · ${cfg.theme}`);
}

// Alt+Shift+T cycles the seven skins without opening Tune, the same gesture
// Nitro uses for Alt+T.
function cycleTheme() {
  const index = THEME_ORDER.indexOf(cfg.theme);
  applyThemeShortcut(THEME_ORDER[(index + 1) % THEME_ORDER.length]);
}

// Alt+Shift+P cycles the presets in the Tune order, so a new time control is
// one chord away without opening Tune.
function cyclePreset() {
  const ids = PRESETS.map((preset) => preset.id);
  const index = ids.indexOf(cfg.preset);
  const next = ids[(index + 1) % ids.length];
  if (panel.applyPreset(next)) noteEvent(`preset · ${next}`);
}

function onKeyDown(event) {
  if (!event.altKey || event.ctrlKey || event.metaKey) return;
  if (!event.shiftKey) {
    const pick = themeForShortcut(event.key) || themeForShortcut(event.code);
    if (pick) {
      event.preventDefault();
      applyThemeShortcut(pick);
    }
    return;
  }
  const key = event.key.toLowerCase();
  if (key === 'a') {
    event.preventDefault();
    resumeAuto();
  } else if (key === 'm') {
    event.preventDefault();
    playNow().catch(() => {});
  } else if (key === 'h') {
    event.preventDefault();
    panel.toggleHidden();
  } else if (key === 'f') {
    event.preventDefault();
    toggleAfk();
  } else if (key === 's') {
    event.preventDefault();
    panicStop();
  } else if (key === 't') {
    event.preventDefault();
    cycleTheme();
  } else if (key === 'p') {
    event.preventDefault();
    cyclePreset();
  }
}
