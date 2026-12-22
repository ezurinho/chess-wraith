function statusView() {
  const snap = state.snapshot;
  const side = mySide(snap ? snap.flipped : false);
  const paceProfile = paceProfileFor(state.paceProfile,
    timeClassFromSeconds(state.clockPeak || state.clockSeconds));
  return {
    engine: engine.mode,
    engineReady: Boolean(engine.ready),
    analysis: state.analysis,
    autoPlay: state.autoPlay,
    turn: snap ? snap.turn : null,
    myTurn: Boolean(snap && snap.turn === side),
    turnCertain: snap ? snap.turnCertain !== false : null,
    status: state.thinking ? 'thinking' : '',
    warn: (cfg.sessionStopped ? (cfg.sessionStopReason || 'stopped: session limit') : '')
      || state.warn
      || (snap && snap.turnCertain === false ? 'turn not readable; not playing' : ''),
    events: state.events,
    clock: state.clockSeconds,
    clockPlan: clockPlan(state.clockSeconds, cfg),
    opponent: state.opponentRating,
    boardRating: state.boardRating,
    estimate: state.oppEloEstimate,
    acpl: state.myAcpl,
    // Zero samples and a perfect average both read as 0: the panel needs the
    // count to tell "no measurement" from "0 cp/move".
    acplSamples: state.myCpLosses.length,
    lastLoss: state.myCpLosses.length ? state.myCpLosses[state.myCpLosses.length - 1] : null,
    accuracy: {
      you: meanAccuracy(state.myAccuracy),
      opp: meanAccuracy(state.oppAccuracy),
      youSamples: state.myAccuracy.length,
      oppSamples: state.oppAccuracy.length
    },
    // What the best arrow does, in words; empty until an analysis for this
    // exact board exists. The panel falls back to its idle copy on empty.
    explain: state.analysis && snap && state.analysis.fen === snap.fen
      && state.analysis.lines && state.analysis.lines[0]
      ? explainBestMove(snap.fen, state.analysis.lines[0].bestUci,
        { mateIn: state.analysis.lines[0].mateIn })
      : '',
    openingBook: snap ? openingTrackLabel(openingPrefix(snap, OPENING_TRACK_PLIES)) : '',
    // Hanging pieces on the current board: ours first (what the opponent can
    // take), then theirs (loose material we can take) and our pinned pieces.
    // Null when there is no readable board, so the panel says no board instead
    // of none loose.
    threats: snap && snap.fen
      ? {
        you: hangingPieces(snap.fen, side),
        them: hangingPieces(snap.fen, side === 'w' ? 'b' : 'w'),
        pins: pinnedPieces(snap.fen, side)
      }
      : null,
    // The rival's public games for the Scout card. A read for another name is
    // not shown under this one.
    scout: state.opponentName
      ? {
        rival: state.opponentName,
        pending: Boolean(state.scoutPending),
        error: state.scoutError || '',
        data: state.scout && state.scout.rival === state.opponentName ? state.scout : null
      }
      : null,
    moveLog: state.moveLog.slice(),
    elo: state.effectiveElo,
    eloSource: state.eloSource,
    accountRating: accountRatingNow(),
    provisional: provisionalRating(),
    eloGap: strengthFloor(accountRatingNow() || state.boardRating || 0).gap,
    levelTarget: levelPlayTarget(accountRatingNow() || state.boardRating || 0, cfg),
    ratingClass: state.ratingClass,
    ratingAt: state.ratingAt,
    ratingError: state.ratingError,
    ply: snap ? plyOf(snap) : 0,
    lastMove: snap && Array.isArray(snap.uciMoves) && snap.uciMoves.length
      ? snap.uciMoves[snap.uciMoves.length - 1]
      : '',
    turnSource: snap ? snap.turnSource : '',
    moves: snap && Array.isArray(snap.uciMoves) ? snap.uciMoves.length : null,
    styleLabel: LEGIT.label,
    keepAlive: cfg.afkKeepAlive ? keepAliveStatus() : 'off',
    opening: openingVariety(openingFor()).label,
    fairPlay: fairPlayReport(state.delayHistory).label,
    account: currentAccount(),
    storage: storageProbe(),
    pace: paceAnchor().ms,
    paceSamples: paceProfile ? paceProfile.samples || 0 : readPaceSamples().length,
    paceSource: paceAnchor().source,
    paceAge: paceAgeText(paceProfile && paceProfile.at, Date.now()),
    paceError: state.paceError,
    tempo: median(state.tempoSamples),
    avgMoveMs: state.delayHistory.length
      ? Math.round(state.delayHistory.reduce((sum, ms) => sum + ms, 0) / state.delayHistory.length)
      : null,
    band: acplBand(state.effectiveElo || cfg.targetElo),
    slackBoost: state.slackBoost,
    passiveTab: state.passiveTab,
    updateLatest: state.updateLatest,
    updateManifest: state.updateManifest,
    updateVerified: state.updateVerified,
    updateDigest: state.updateDigest,
    updateUrl: state.updateUrl,
    updateAt: state.updateAt,
    updateError: state.updateError,
    updateVerifyError: state.updateVerifyError,
    updateNotes: state.updateNotes,
    updateChecking: state.updateChecking,
    throttled: state.throttled,
    results: state.results,
    today: todayLine(state.today),
    backup: backupNow(),
    report: state.lastReport,
    reportHistory: state.reportHistory,
    liveEval: state.analysis && state.snapshot && state.analysis.fen === state.snapshot.fen
      && state.analysis.lines && state.analysis.lines[0] && Number.isFinite(state.analysis.lines[0].whiteCp)
      ? state.analysis.lines[0].whiteCp : null,
    reportSummary: reportSummary(state.reportHistory),
    sessionMs: Date.now() - state.sessionStart,
    sessionMaxMs: cfg.sessionMaxMs,
    restMs: Math.max(0, cfg.sessionMaxMs - (Date.now() - state.sessionStart)),
    games: state.gamesPlayed,
    pgnAuto: pgnAutoStatus(state.pgnAuto),
    pgnArchive: pgnArchiveNow(),
    fullAuto: fullAutoView({
      autoPlay: state.autoPlay,
      gameOverSeen: state.gameOverSeen,
      rematchRounds: state.rematchRounds,
      nextInMs: state.nextGameAt ? state.nextGameAt - Date.now() : 0,
      autoSavePgn: cfg.autoSavePgn,
      pgnStatus: pgnAutoStatus(state.pgnAuto),
      games: state.gamesPlayed
    }),
    version: VERSION
  };
}

function refreshPanel() {
  panel.render(statusView());
  // The board overlay follows the same state as the panel, including the
  // toggle, so one place keeps it from going stale after a setting change.
  if (state.snapshot) {
    // boardEl lives on `state`, not on the snapshot: the first version of this
    // line read `snapshot.boardEl`, always undefined, and the arrows never drew
    // on a real page. `refreshPanel` is the only place that paints them.
    paintBoardOverlay(state.boardEl, state.analysis && state.analysis.lines, state.snapshot.flipped, cfg.arrows, cfg.replyArrow !== false);
  }
}
