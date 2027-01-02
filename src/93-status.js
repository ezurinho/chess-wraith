// statusView() runs on every engine info line, so the reads that cost real work
// are kept by the input that produced them: the same FEN does not need the
// threat search again, and the same move list does not need the book walk.
const statusMemo = {
  threatsKey: '',
  threats: null,
  openingKey: '',
  openingBook: '',
  bookKey: '',
  bookMoves: '',
  // Undefined, not null: openingFor() returns null when there is no repertoire,
  // and the first call must still fill the cache.
  openingSrc: undefined,
  opening: null,
  explainKey: '',
  explain: ''
};

// The move line runs the tactic read (pins, exchange search, hanging pieces),
// so it is kept by the position and the move it explains, not recomputed on
// every engine info line.
function statusExplain(snap, line) {
  if (!snap || !line || typeof line.bestUci !== 'string' || !line.bestUci) return '';
  const fen = String(snap.fen || '');
  const mateIn = line.mateIn === null || line.mateIn === undefined ? '' : String(line.mateIn);
  const key = `${fen}|${line.bestUci}|${mateIn}`;
  if (key !== statusMemo.explainKey) {
    statusMemo.explainKey = key;
    statusMemo.explain = explainBestMove(fen, line.bestUci, { mateIn: line.mateIn });
  }
  return statusMemo.explain;
}

function statusThreats(snap, side) {
  const fen = snap && snap.fen ? String(snap.fen) : '';
  if (!fen) return null;
  const key = `${fen}|${side}`;
  if (key !== statusMemo.threatsKey) {
    statusMemo.threatsKey = key;
    statusMemo.threats = {
      you: hangingPieces(fen, side),
      them: hangingPieces(fen, side === 'w' ? 'b' : 'w'),
      pins: pinnedPieces(fen, side),
      capture: threatCapture(fen, side)
    };
  }
  return statusMemo.threats;
}

// The moves the offline book knows from this position, for the Session card:
// `e4, d4, Nf3, c4` at the start, `out of book` past the book, `end of book`
// at a line the book has no continuation for. Kept by the move list.
function statusBookMoves(snap) {
  if (!snap) return '';
  if (!Array.isArray(snap.uciMoves)) return '–';
  const moves = snap.uciMoves.join(' ');
  const key = `${snap.fen || ''}|${moves}`;
  if (key !== statusMemo.bookKey) {
    statusMemo.bookKey = key;
    const prefix = openingPrefix(snap, OPENING_TRACK_PLIES);
    const next = openingBookNext(prefix, 4);
    statusMemo.bookMoves = next.length
      ? next.join(', ')
      : (openingBook(prefix).book ? 'end of book' : (prefix.length ? 'out of book' : '–'));
  }
  return statusMemo.bookMoves;
}

function statusOpeningBook(snap) {
  if (!snap) return '';
  const moves = Array.isArray(snap.uciMoves) ? snap.uciMoves.join(' ') : '';
  const key = `${snap.fen || ''}|${moves}`;
  if (key !== statusMemo.openingKey) {
    statusMemo.openingKey = key;
    statusMemo.openingBook = openingTrackLabel(openingPrefix(snap, OPENING_TRACK_PLIES));
  }
  return statusMemo.openingBook;
}

function statusOpeningVariety() {
  const src = openingFor();
  if (src !== statusMemo.openingSrc) {
    statusMemo.openingSrc = src;
    statusMemo.opening = openingVariety(src);
  }
  return statusMemo.opening;
}

function statusView() {
  const snap = state.snapshot;
  const side = mySide(snap ? snap.flipped : false);
  const paceProfile = paceProfileFor(state.paceProfile,
    timeClassFromSeconds(state.clockPeak || state.clockSeconds));
  const pace = paceAnchor();
  // The move AUTO is about to play, while its timer is armed for this board.
  // The arrow shows the engine's best move; the chooser can pick another move
  // inside the human band, so this is the one place that names the real move.
  const plan = state.autoTimer && state.armedMove && snap && state.armedMove.fen === snap.fen
    ? { san: state.armedMove.san, inMs: Math.max(0, state.armedMove.at - Date.now()) }
    : null;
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
    clockPeak: state.clockPeak,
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
      ? statusExplain(snap, state.analysis.lines[0])
      : '',
    // How much better the best move is than the second line, under the lines.
    confidence: state.analysis && snap && state.analysis.fen === snap.fen
      && state.analysis.lines
      ? moveConfidence(state.analysis.lines)
      : null,
    // Win, draw and loss chances for the best line, from the engine WDL table.
    wdl: state.analysis && snap && state.analysis.fen === snap.fen
      && state.analysis.lines && state.analysis.lines[0]
      && state.analysis.lines[0].wdl
      ? state.analysis.lines[0].wdl
      : null,
    // The grade of the last move, for the badge on its square: our own move
    // from the move log, the rival's from the measured loss for this position.
    moveBadge: (() => {
      if (!snap) return null;
      const moves = Array.isArray(snap.uciMoves) ? snap.uciMoves : [];
      const last = moves.length ? String(moves[moves.length - 1] || '') : '';
      if (last.length < 4) return null;
      const side = mySide(snap.flipped);
      const mine = snap.turn !== side;
      let loss = null;
      if (mine) {
        const entry = state.moveLog.length ? state.moveLog[state.moveLog.length - 1] : null;
        if (entry && Number.isFinite(entry.loss)) loss = entry.loss;
      } else if (state.lossRecordedFen === snap.fen && state.oppCpLosses.length) {
        loss = state.oppCpLosses[state.oppCpLosses.length - 1];
      }
      if (loss === null) return null;
      const quality = moveQuality(loss);
      if (!quality || quality.tone === 'good') return null;
      return { square: last.slice(2, 4), label: quality.label, tone: quality.tone, loss: Math.round(loss), mine };
    })(),
    fen: snap ? String(snap.fen || '') : '',
    openingBook: statusOpeningBook(snap),
    bookMoves: statusBookMoves(snap),
    // Hanging pieces on the current board: ours first (what the opponent can
    // take), then theirs (loose material we can take) and our pinned pieces.
    // Null when there is no readable board, so the panel says no board instead
    // of none loose.
    threats: statusThreats(snap, side),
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
    plan,
    turnSource: snap ? snap.turnSource : '',
    moves: snap && Array.isArray(snap.uciMoves) ? snap.uciMoves.length : null,
    styleLabel: LEGIT.label,
    keepAlive: cfg.afkKeepAlive ? keepAliveStatus() : 'off',
    opening: statusOpeningVariety().label,
    fairPlay: fairPlayReport(state.delayHistory).label,
    account: currentAccount(),
    storage: storageProbe(),
    pace: pace.ms,
    paceSamples: paceProfile ? paceProfile.samples || 0 : readPaceSamples().length,
    paceSource: pace.source,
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
  const view = statusView();
  panel.render(view);
  // The board overlay follows the same state as the panel, including the
  // toggles, so one place keeps it from going stale after a setting change.
  if (state.snapshot) {
    // boardEl lives on `state`, not on the snapshot: the first version of this
    // line read `snapshot.boardEl`, always undefined, and the arrows never drew
    // on a real page. `refreshPanel` is the only place that paints them.
    paintBoardOverlay(
      state.boardEl,
      state.analysis && state.analysis.lines,
      state.snapshot.flipped,
      cfg.arrows,
      cfg.replyArrow !== false,
      view.threats,
      cfg.threatMarks !== false,
      cfg.candidateArrows !== false,
      cfg.arrowScores !== false,
      cfg.moveBadge !== false ? view.moveBadge : null
    );
  }
}
