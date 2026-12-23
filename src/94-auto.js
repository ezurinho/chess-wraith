// The opponent's centipawn loss is only knowable once the position after their
// move has been evaluated, so it is measured here and not when the move lands.
function recordOpponentLoss(result) {
  const snap = state.snapshot;
  const prev = state.prevSnapshot;
  if (!snap || !prev || !result || !result.lines || result.lines.length === 0) return;
  if (state.lossRecordedFen === snap.fen) return;

  const side = mySide(snap.flipped);
  const opp = side === 'w' ? 'b' : 'w';
  if (prev.turn !== opp) return;

  const before = typeof snap.evalWhiteCp === 'number' ? snap.evalWhiteCp : null;
  if (before === null) return;
  const after = result.lines[0].whiteCp;
  if (typeof after !== 'number') return;

  state.lossRecordedFen = snap.fen;
  const raw = opp === 'w' ? before - after : after - before;
  const loss = clamp(Math.round(raw), 0, 450);
  state.oppCpLosses.push(loss);
  if (state.oppCpLosses.length > 24) state.oppCpLosses.shift();
  const acc = moveAccuracy(opp, before, after);
  if (acc !== null) {
    state.oppAccuracy.push(acc);
    if (state.oppAccuracy.length > 40) state.oppAccuracy.shift();
  }
  const avg = state.oppCpLosses.reduce((a, b) => a + b, 0) / state.oppCpLosses.length;
  state.oppEloEstimate = performanceFromAcpl(avg);
  state.effectiveElo = resolveElo();
}

function pushMyLoss(cp, accuracy = null) {
  if (typeof cp !== 'number' || !Number.isFinite(cp)) return;
  state.myCpLosses.push(clamp(Math.round(cp), 0, 600));
  if (state.myCpLosses.length > 20) state.myCpLosses.shift();
  if (typeof accuracy === 'number' && Number.isFinite(accuracy)) {
    state.myAccuracy.push(clamp(accuracy, 0, 100));
    if (state.myAccuracy.length > 40) state.myAccuracy.shift();
  }
  state.myAcpl = state.myCpLosses.reduce((a, b) => a + b, 0) / state.myCpLosses.length;
  applyAcplGuard();
  refreshPanel();
}

// The loss of a move is measured where the literature measures it: the eval of
// the position my move creates, against the eval of the position it came from.
// Measuring after the opponent's reply refunded my mistake whenever they erred,
// which is how a 293 band reported 82 against a weak opponent.
async function measureLanded(info) {
  // Both sides of the subtraction at full strength: `elo: 0` turns the strength
  // limit off for the search. With the limited engine on both sides the panel was
  // watching the engine agree with itself - a 1320 account measured 2 cp/move and
  // that number could not tell a strong move from a lucky one.
  const opts = { depth: cfg.maxDepth, moveTimeMs: 700, elo: 0 };
  let before = null;
  let after = null;
  try {
    if (info.fenBefore) {
      const pre = await engine.analyze({ fen: info.fenBefore, turn: info.turn, flipped: info.flipped, ...opts });
      before = pre && pre[0] ? pre[0].whiteCp : null;
    }
    const post = await engine.analyze({
      fen: info.fen,
      turn: info.turn === 'w' ? 'b' : 'w',
      flipped: info.flipped,
      ...opts
    });
    after = post && post[0] ? post[0].whiteCp : null;
  } catch {
    return;
  }
  const start = Number.isFinite(before) ? before : info.before;
  if (!Number.isFinite(start) || !Number.isFinite(after)) return;
  // A decided position prices every move at zero: at +5 any legal move keeps the
  // evaluation, so the loss says nothing about the move and drags the average
  // towards a number nobody earned. Measured 2026-11-30: four improvised moves in
  // a won game, every one of them 0 cp. Only near-balanced positions are scored.
  // The curve keeps the eval on both sides of every graded move, even in a
  // decided position, so the graph still shows who was winning at the end.
  if (info.entry) {
    info.entry.beforeCp = Math.max(-1000, Math.min(1000, Math.round(start)));
    info.entry.afterCp = Math.max(-1000, Math.min(1000, Math.round(after)));
  }
  if (Math.abs(start) >= 400) return;
  const loss = myLossFromWhiteCp(info.turn, start, after);
  if (loss !== null) {
    const acc = moveAccuracy(info.turn, start, after);
    if (info.entry && info.entry.loss === null) info.entry.loss = loss;
    if (info.entry && info.entry.accuracy === undefined && acc !== null) info.entry.accuracy = Math.round(acc * 10) / 10;
    pushMyLoss(loss, acc);
  }
  // The counter used to rise on intent: a move was labelled improvised and the
  // number went up whether or not the weak move reached the board. It has to be
  // delivery - a move that cost something - or the panel reports a plan.
  if (info.improvised && loss !== null && loss >= 20) state.improvisedPicks += 1;
}

function analyze(snapshot, force) {
  if (!snapshot || !snapshot.fen) return;
  const legal = Chess.generateLegalMoves(snapshot);
  if (legal.length === 0) {
    state.thinking = false;
    clearAutoTimer();
    refreshPanel();
    return;
  }
  if (!force && snapshot.fen === state.analyzedFen && state.analysis) {
    refreshPanel();
    return;
  }

  // A guessed turn means the eval and the move belong to somebody else.
  if (snapshot.turnCertain === false) {
    state.thinking = false;
    state.analysis = null;
    state.analyzedFen = null;
    clearAutoTimer();
    refreshPanel();
    return;
  }

  clearAutoTimer();
  state.analyzedFen = snapshot.fen;
  state.thinking = true;
  state.searchStartAt = Date.now();
  refreshPanel();

  const anchor = resolveElo();
  const levelTarget = levelPlayTarget(accountRatingNow() || state.boardRating || 0, cfg);
  const request = {
    fen: snapshot.fen,
    uciMoves: snapshot.uciMoves,
    turn: snapshot.turn,
    flipped: snapshot.flipped,
    depth: depthForAccount(cfg.maxDepth, anchor),
    clockSeconds: state.clockSeconds,
    clockFloorSeconds: cfg.clockFloorSeconds,
    moveTimeMs: clockBoundMoveTime(phaseMoveTime(cfg.moveTimeMs, snapshot.fen, plyOf(snapshot)), state.clockSeconds, cfg.clockFloorSeconds),
    // Below the engine floor the move this account would play is not in the top
    // four at all: the four best lines are all good, which is why the panel used
    // to promise a 293 cp/move account and deliver ~60. Ten lines reach the size
    // of move the account actually makes.
    multiPv: Math.max(1, levelTarget > 0 ? Math.max(cfg.multiPv, 10) : cfg.multiPv),
    elo: anchor,
    skill: 20
  };
  engine
    .analyze(request)
    .catch(() => [])
    .then(() => {
      state.thinking = false;
      refreshPanel();
    });
}

function onFinal(result) {
  if (result.fen !== (state.snapshot && state.snapshot.fen)) return;
  state.analysis = result;
  state.thinking = false;
  notePeakLead(result);
  recordOpponentLoss(result);
  refreshPanel();
  if (state.autoPlay) scheduleAutoMove(result);
}

// Keep the best lead the account reached on its own turn. The evaluation of the
// position before its move is the honest measure of what it had in hand; a
// stale result for another position is not this game's lead.
function notePeakLead(result) {
  const snap = state.snapshot;
  if (!snap || !result || !Array.isArray(result.lines) || !result.lines.length) return;
  if (result.fen && snap.fen && result.fen !== snap.fen) return;
  const lead = leadForSide(result.lines[0], mySide(snap.flipped));
  if (lead === null) return;
  state.peakLead = peakLeadUpdate(state.peakLead, lead);
}

// The guard raises slack for this session only; the user's saved setting is
// never rewritten behind their back.
function slackCfg() {
  if (!state.slackBoost) return cfg;
  return {
    ...cfg,
    humanSlackCp: clampInt(cfg.humanSlackCp + state.slackBoost, 0, 300, cfg.humanSlackCp)
  };
}

// A SAN move the account plays, as UCI on this board. The tracker already knows
// how to match one; a table entry that does not match is not played.
// One budget for the restricted search, whoever asks for it: a hand on the button
// has no more right to think than the timer has.
// The request shape, too, exists once: it is what drifted in 1.52.0.
function probeRequest(fen, uciMoves, uci) {
  return {
    fen,
    uciMoves: Array.isArray(uciMoves) ? uciMoves : [],
    multiPv: 1,
    searchmoves: uci,
    depth: Math.min(cfg.maxDepth, 12),
    moveTimeMs: probeBudgetMs()
  };
}

function probeBudgetMs() {
  const paced = Math.round(searchBudgetMs({ moveTimeMs: cfg.moveTimeMs, clockSeconds: state.clockSeconds, clockFloorSeconds: cfg.clockFloorSeconds }) * 0.6);
  return Math.max(80, Math.min(400, cfg.moveTimeMs, Math.max(180, paced)));
}

function openingUci(snap, san) {
  try {
    const move = Chess.matchSanMove(snap, san);
    return move ? Chess.moveToUci(move) : null;
  } catch {
    return null;
  }
}

// One restricted search for that move. Its eval is merged into the main result
// as a normal candidate, flagged so only the opening slack treats it specially.
function probeOpeningMove(probe, result) {
  state.probedKey = probe.key;
  state.probeLine = null;
  const started = Date.now();
  // A fixed 400 ms is a rapid budget: on 1+0 the probe would spend most of the
  // move's search on a move the account plays without thinking.
  const request = probeRequest(probe.fen, probe.uciMoves, probe.uci);
  let probedLine = null;
  return engine
    .analyze(request)
    .then((lines) => {
      const line = lines && lines[0];
      if (!line || line.bestUci !== probe.uci) return;
      if (state.probedKey !== probe.key) return;
      probedLine = { ...line, opening: true, fen: probe.fen };
      state.probeLine = probedLine;
    })
    .catch(() => [])
    .finally(() => {
      // A newer probe or another account owns the decision now. This answer
      // is old: do not count it, merge it, or overwrite its spent time.
      if (state.probedKey !== probe.key) return;
      state.probeSpentMs = Date.now() - started;
      const probed = probedLine;
      const known = (result.lines || []).some((line) => line.bestUci === (probed && probed.bestUci));
      // Only a probe that reaches the decision counts: one whose position moved on,
      // or whose move the search had already found, judged nothing.
      const used = Boolean(probed) && probed.fen === probe.fen && probed.fen === result.fen && !known;
      if (used) state.probes += 1;
      const merged = used ? { ...result, lines: [...result.lines, probed] } : result;
      scheduleAutoMove(merged);
    });
}

// The critical extension: two extra plies and a longer budget on the positions
// where the top moves are close. Bounded by the clock and skipped when the
// position moved on. Returns the merged result, or null when the look could
// not run (the caller falls back to the shallow list).
async function refineSearch(snap, result, plan) {
  if (!state.autoPlay || state.gameOverSeen || !engine || !engine.ready) return null;
  const anchor = resolveElo();
  const levelTarget = levelPlayTarget(accountRatingNow() || state.boardRating || 0, cfg);
  const baseDepth = depthForAccount(cfg.maxDepth, anchor);
  const request = {
    fen: snap.fen,
    uciMoves: snap.uciMoves,
    turn: snap.turn,
    flipped: snap.flipped,
    depth: Math.min(22, baseDepth + plan.extraDepth),
    clockSeconds: state.clockSeconds,
    moveTimeMs: plan.extraMs,
    multiPv: Math.max(1, levelTarget > 0 ? Math.max(cfg.multiPv, 10) : cfg.multiPv),
    elo: anchor,
    skill: 20
  };
  let deep = null;
  try {
    deep = await engine.analyze(request);
  } catch {
    deep = null;
  }
  if (!Array.isArray(deep) || !deep.some((line) => line && line.bestUci)) return null;
  if (!state.snapshot || state.snapshot.fen !== snap.fen) return null;
  if (!state.autoPlay || state.gameOverSeen) return null;
  const refined = {
    ...result,
    lines: mergeRefinedLines(result.lines, deep),
    refined: true,
    depth: request.depth
  };
  state.refines += 1;
  if (state.analysis && state.analysis.fen === snap.fen) state.analysis = refined;
  notePeakLead(refined);
  noteEvent(`refined: depth ${request.depth} · ${request.moveTimeMs} ms`);
  refreshPanel();
  return refined;
}

function scheduleAutoMove(result) {
  clearAutoTimer();
  // A retry owns the move. A late engine result or a focus event must not
  // arm a second click while the retry is pending.
  if (moveRetryTimer) return;
  const snap = state.snapshot;
  if (!snap || !state.boardEl || !result || !result.lines || result.lines.length === 0) return;
  if (snap.gameOver) return;
  if (snap.turnCertain === false) return;
  // The probe re-enters this function a fraction of a second later, and the board
  // can have moved on in between: a move computed for one position must never be
  // armed for another.
  if (result.fen !== snap.fen) return;
  if (state.autoMovedFen === result.fen) return;
  // onlyMyTurn keeps the script on its own side; off, it plays both seats.
  if (cfg.onlyMyTurn && mySide(snap.flipped) !== snap.turn) return;
  if (cfg.pauseWhenHidden && document.hidden) return;
  if (isPromotionWindowOpen() || hasPremove(state.boardEl)) return;

  const ply = plyOf(snap);
  // Close top lines and a healthy clock: one deeper, longer look before the
  // move is chosen. The pace is unchanged: the pause comes from computeDelay.
  const refine = refineDecision(result.lines, {
    ply,
    clockSeconds: state.clockSeconds,
    baseMs: cfg.moveTimeMs,
    depth: depthForAccount(cfg.maxDepth, resolveElo()),
    endgame: isEndgameFen(snap.fen)
  });
  const refineKey = `${snap.fen}|refine`;
  if (refine.refine && state.refinedKey !== refineKey && !result.refined) {
    state.refinedKey = refineKey;
    refineSearch(snap, result, refine).then((next) => {
      scheduleAutoMove(next || { ...result, refined: true });
    });
    return;
  }
  const shares = ply < OPENING_PLIES ? openingShares() : null;
  // The account's move when the search never offered it: one extra search so the
  // repertoire can be played, not only reordered.
  const target = openingProbeTarget(shares, result.lines);
  const probeKey = target ? `${snap.fen}|${target.san}` : '';
  if (target && state.probedKey !== probeKey) {
    const uci = openingUci(snap, target.san);
    if (uci) {
      probeOpeningMove({ key: probeKey, uci, fen: snap.fen, uciMoves: snap.uciMoves }, result);
      return;
    }
  }
  const legal = Chess.generateLegalMoves(snap);
  const choice = chooseMove(result.lines, slackCfg(), {
    // The account's own rating is what level play is aimed at. Without it the
    // chooser falls back to the target setting and a 133 account plays at the
    // engine's floor: the whole beginner path was unreachable in the real script.
    accountElo: accountRatingNow() || state.boardRating || 0,
    top1Streak: state.top1Streak,
    oppElo: state.opponentRating || state.oppEloEstimate,
    repeatUci: repeatedOpening(result.bestmove, ply),
    openingShares: shares,
    improvise: improvisedCandidates(legal, snap, ply)
  });
  let move = (choice && choice.line && choice.line.bestUci) || result.bestmove;
  if (!move) return;
  // An improvised move is allowed to be bad, not to hand over mate in one.
  if (choice && choice.improvised && allowsMateInOne(legal, move)) {
    move = result.bestmove;
    choice.improvised = false;
    choice.cpLoss = 0;
    choice.line = result.lines[0];
  }
  const toRank = move.charCodeAt(3) - 49;
  const toFile = move.charCodeAt(2) - 97;
  const isCapture = Boolean(snap.grid[toRank] && snap.grid[toRank][toFile]);
  const gapCp = result.lines.length > 1 ? Math.abs(sideScore(result.lines[0]) - sideScore(result.lines[1])) : null;
  const bestSan =
    (choice && choice.line && choice.line.bestSan) ||
    (choice && choice.improvised ? Chess.pvToSan(snap.fen, [move])[0] || '' : '');

  // The opponent just moved while we were on their time: that gap is their
  // think time, and it is the only tempo signal on the page.
  if (state.lastMyMoveAt) {
    const tempo = Date.now() - state.lastMyMoveAt;
    if (tempo > 400 && tempo < 240000) state.tempoSamples = pushBounded(state.tempoSamples, tempo, 9);
    state.lastMyMoveAt = 0;
  }

  const anchor = paceAnchor();
  // The probe already spent part of this move's thinking; counting it again would
  // make the account take longer in the opening than it ever does.
  const spentMs = state.probeSpentMs;
  state.probeSpentMs = 0;
  const pacing = movePacing(snap, move, bestSan);
  const delay = computeDelay(cfg, {
    plyCount: ply,
    spentMs,
    legalMoveCount: legal.length,
    isCapture,
    isCheck: /[+#]$/.test(bestSan),
    isBook: pacing.isBook,
    isRecapture: pacing.isRecapture,
    leftBook: pacing.leftBook,
    gapCp,
    allowRethink: true,
    clockSeconds: state.clockSeconds,
    oppTempoMs: median(state.tempoSamples),
    baselineMs: anchor.ms,
    prevDelayMs: state.delayHistory[state.delayHistory.length - 1],
    budgetSeconds: state.clockPeak,
    // The published median and the class default are per class already; the
    // learned one is not, and still scales with the clock.
    baselineClassScoped: anchor.classScoped,
    sessionMs: Date.now() - state.sessionStart
  });

  const targetFen = result.fen;
  // What the engine already spent is part of the interval, not extra to it.
  const spent = state.searchStartAt ? Math.min(15000, Math.max(0, Date.now() - state.searchStartAt)) : 0;
  state.searchStartAt = 0;
  state.lastSearchMs = spent;
  state.lastDelayMs = delay;
  state.delayHistory.push(delay);
  if (state.delayHistory.length > 40) state.delayHistory.splice(0, state.delayHistory.length - 40);
  armAutoMove(move, targetFen, choice, visibleDelayMs(delay, spent), result);

  refreshPanel();
}
