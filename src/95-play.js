const PIECE_WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

// What an improvised move needs to know about itself: what it takes, whether it
// checks, what it leaves hanging. The chooser owns the taste; the board owns the
// facts.
// The worst piece of `color` that the opponent attacks and nobody defends. A
// 133-rated move is usually this: the queen goes to a square a pawn covers.
function hangingAfter(grid, color) {
  const opp = color === 'w' ? 'b' : 'w';
  let worst = 0;
  for (let r = 0; r < 8; r += 1) {
    for (let f = 0; f < 8; f += 1) {
      const piece = grid[r][f];
      if (!piece || Chess.pieceColor(piece) !== color) continue;
      const kind = piece.toLowerCase();
      if (kind === 'k') continue;
      if (!Chess.isSquareAttacked(grid, f, r, opp)) continue;
      if (!Chess.isSquareAttacked(grid, f, r, color)) {
        worst = Math.max(worst, PIECE_WORTH[kind] || 0);
      }
    }
  }
  return worst;
}

function improvisedCandidates(legal, snap, ply) {
  return legal.map((m) => {
    const target = snap.grid[m.toRank] && snap.grid[m.toRank][m.toFile];
    const from = snap.grid[m.fromRank] && snap.grid[m.fromRank][m.fromFile];
    const piece = (from || '').toUpperCase();
    return {
      uci: Chess.moveToUci(m),
      capture: PIECE_WORTH[(target || '').toLowerCase()] || 0,
      check: Chess.isKingInCheck(m.nextState.grid, m.nextState.turn),
      piece,
      castle: piece === 'K' && Math.abs(m.toFile - m.fromFile) === 2,
      ply: Number(ply) || 0,
      hanging: hangingAfter(m.nextState.grid, snap.turn)
    };
  });
}

// Mate in one is the one loss the promise does not allow. A move that hands one
// over is replaced by the engine's own, which keeps the improvisation honest
// without pretending every legal move is safe.
function allowsMateInOne(legal, uci) {
  const chosen = legal.find((m) => Chess.moveToUci(m) === uci);
  if (!chosen) return true;
  for (const reply of Chess.generateLegalMoves(chosen.nextState)) {
    if (!Chess.isKingInCheck(reply.nextState.grid, reply.nextState.turn)) continue;
    if (Chess.generateLegalMoves(reply.nextState).length === 0) return true;
  }
  return false;
}

// The improvisation, measured. A static taste can only pick among the moves it
// can judge, and the ones that hang material are rare: the live sessions
// delivered 6-66 cp/move against a 293 band. This asks the engine what a dozen
// legal moves actually cost and takes the one nearest the band. One restricted
// search, low depth, and only for a move that was going to be improvised anyway.
async function improveImprovised(snap, result, legal, choice) {
  const target = Number(choice && choice.cpLoss) || 0;
  const best = result && result.lines && result.lines[0];
  if (!target || !best || !Number.isFinite(best.whiteCp) || !engine || !engine.ready) return null;
  // Half the candidates are chosen because they leave material loose, half at
  // random: a random list misses the move that actually costs 470 too often, and
  // the measured mean then swings between 6 and 186 cp/move.
  const all = legal
    .map((m) => ({ uci: Chess.moveToUci(m), hanging: hangingAfter(m.nextState.grid, snap.turn) }))
    .filter((c) => c.uci !== best.bestUci);
  // The engine's own move goes into the same restricted search. Comparing a
  // candidate priced at depth 10 with a best move priced at depth 14 is not a
  // loss, it is a depth difference: the script aimed 1.6x above the band to
  // compensate, and live it still delivered 100 cp/move against a 293 band.
  const pool = [best.bestUci];
  const loose = all.filter((c) => c.hanging > 0).sort((a, b) => b.hanging - a.hanging);
  while (pool.length < 4 && loose.length) pool.push(loose.shift().uci);
  const rest = all.map((c) => c.uci).filter((uci) => !pool.includes(uci));
  while (pool.length < 8 && rest.length) {
    pool.push(rest.splice(Math.floor(Math.random() * rest.length), 1)[0]);
  }
  if (pool.length < 4) return null;
  let lines = null;
  try {
    lines = await engine.analyze({
      fen: snap.fen,
      turn: snap.turn,
      flipped: snap.flipped,
      uciMoves: snap.uciMoves,
      multiPv: pool.length,
      searchmoves: pool.join(' '),
      // The price has to be measured at the depth the loss is measured at. At
      // depth 10 with 240 ms the same candidate was priced at 293 and realised
      // at 0: the search had not converged, and the script paid for the noise.
      depth: cfg.maxDepth,
      moveTimeMs: 900
    });
  } catch {
    return null;
  }
  if (!Array.isArray(lines) || !lines.length) return null;
  // The board may have moved while the engine was answering. The position the
  // move was priced for is the only one it may be played on.
  if (!state.snapshot || state.snapshot.fen !== snap.fen) return null;
  // Same-depth baseline: the best move judged by the same shallow search, so the
  // difference is the move and not the depth. The realised mean then depends on
  // the opponent, not on an invented 1.6 multiplier.
  const base = lines.find((line) => line && line.bestUci === best.bestUci)
    || lines.filter((line) => line && Number.isFinite(line.whiteCp)).sort((x, y) => y.whiteCp - x.whiteCp)[0];
  if (!base || !Number.isFinite(base.whiteCp)) return null;
  const aim = Math.min(600, Math.round(target));
  const floor = Math.round(target * 0.35);
  const ranked = [];
  for (const line of lines) {
    if (!line || !line.bestUci || line.mateIn != null) continue;
    if (line.bestUci === base.bestUci) continue;
    const loss = myLossFromWhiteCp(snap.turn, base.whiteCp, line.whiteCp);
    // A near-zero loss is the same lie in the other direction: the move must
    // cost something like the band, not be a good move that happens to be legal.
    if (loss == null || loss < floor) continue;
    if (allowsMateInOne(legal, line.bestUci)) continue;
    ranked.push({ line, loss });
  }
  ranked.sort((x, y) => Math.abs(x.loss - aim) - Math.abs(y.loss - aim));
  // The restricted search proposes; a plain full search of the position after the
  // move disposes. Measured against a same-level opponent, the restricted price
  // was off by hundreds: a move it called 293 realised at 0. The verified number
  // is the same subtraction the panel uses afterwards, so the promise and the
  // measurement share a method.
  let pick = null;
  // Six, not three: the restricted price is the proposal and it is noisy, so a
  // shortlist ordered by that price throws away the candidate that verifies best.
  // Live, three candidates left the pick at 600 cp too often (mean 343 at a 133).
  // Ten, and it stops as soon as one verifies near the band: at a 133 account the
  // verified loss hovered at 140 against a 293 band because the shortlist was cut
  // before anything expensive enough was tried. The proposal is the price, the
  // verification is the truth, and the truth runs lower than the price.
  for (const cand of ranked.slice(0, 10)) {
    const move = legal.find((m) => Chess.moveToUci(m) === cand.line.bestUci);
    if (!move || !move.nextState) continue;
    let after = null;
    try {
      after = await engine.analyze({
        fen: Chess.buildFen(move.nextState),
        turn: move.nextState.turn,
        flipped: snap.flipped,
        depth: cfg.maxDepth,
        moveTimeMs: 700
      });
    } catch {
      after = null;
    }
    const white = after && after[0] && after[0].whiteCp;
    if (!Number.isFinite(white)) continue;
    const real = myLossFromWhiteCp(snap.turn, best.whiteCp, white);
    if (real == null || real < floor) continue;
    const err = Math.abs(real - aim);
    if (!pick || err < pick.err) pick = { line: cand.line, loss: real, err, fen: Chess.buildFen(move.nextState) };
    if (Math.abs(pick.loss - aim) <= aim * 0.25) break;
  }
  if (!pick) return null;
  return {
    move: pick.line.bestUci,
    choice: {
      ...choice,
      line: { bestUci: pick.line.bestUci, bestSan: pick.line.bestSan },
      cpLoss: pick.loss,
      improvised: true,
      measured: true,
      // Where the loss was measured and from what: the panel re-measures this
      // position itself rather than trusting the search that chose the move.
      beforeCp: best.whiteCp,
      afterFen: pick.fen || null
    }
  };
}

function armAutoMove(move, targetFen, choice, delay, result) {
  // The panel names the move AUTO is about to play, not only the engine's best
  // move: the chooser can pick another move inside the human band. The SAN is
  // read from the board the move belongs to, so a late repaint cannot rename it.
  let san = '';
  try {
    const snap = state.snapshot;
    if (snap && snap.fen === targetFen && typeof Chess !== 'undefined' && Chess.pvToSan) {
      san = (Chess.pvToSan(snap.fen, [move]) || [])[0] || '';
    }
  } catch {
    /* the row falls back to the raw move */
  }
  if (!san) san = (choice && choice.line && choice.line.bestSan) || String(move || '');
  state.armedMove = {
    uci: String(move || ''),
    san: String(san).slice(0, 12),
    fen: targetFen,
    at: Date.now() + Math.max(0, Number(delay) || 0)
  };
  state.autoTimer = setTimeout(async () => {
    state.autoTimer = null;
    if (!state.autoPlay || !state.snapshot || state.snapshot.fen !== targetFen) return;
    if (mySide(state.snapshot.flipped) !== state.snapshot.turn) return;
    if (cfg.pauseWhenHidden && document.hidden) return;

    // Somebody is holding the board. Give them a couple of seconds, twice; if
    // they are still there, staying out of the way is the whole point.
    if (Date.now() - state.boardTouchAt < TOUCH_GUARD_MS) {
      state.defers += 1;
      if (state.defers > 2) {
        state.warn = 'paused: your hand is on the board';
        refreshPanel();
        return;
      }
      armAutoMove(move, targetFen, choice, Math.round(rand(1500, 2600)), result);
      return;
    }
    state.defers = 0;
    // The move was improvised: price it now, on the position it will be played
    // on, and play the priced one if the board has not moved.
    let finalMove = move;
    let finalChoice = choice;
    if (choice && choice.improvised && state.snapshot) {
      const measured = await improveImprovised(state.snapshot, result, Chess.generateLegalMoves(state.snapshot), choice);
      if (measured) {
        finalMove = measured.move;
        finalChoice = measured.choice;
      }
    }
    if (!state.snapshot || state.snapshot.fen !== targetFen) return;
    // A rejected promise here used to leave auto-play on with no timer and no
    // message: the panel said "playing" while nothing was playing.
    playMove(finalMove, targetFen, finalChoice)
      .then((played) => {
        if (played) state.moveMisses = 0;
        else armMoveRetry();
      })
      .catch((error) => {
        state.warn = `move failed: ${String((error && error.message) || error).slice(0, 40)}`;
        refreshPanel();
        armMoveRetry();
      });
  }, delay);
}

function applyAcplGuard() {
  const verdict = acplGuard({
    acpl: state.myAcpl,
    samples: state.myCpLosses.length,
    elo: state.effectiveElo || cfg.targetElo,
    boost: state.slackBoost
  });
  if (verdict.verdict === 'raise' || verdict.verdict === 'lower') {
    state.slackBoost = verdict.boost;
    saveGuard();
  }
}

// Everything that happens once a move really landed, in one place, so a move the
// board only took on the fallback input mode is measured like any other. It was
// not: the retry path returned true without setting pendingMyLoss, so the panel's
// loss/move silently skipped every move that needed a second try.
// One row of the Moves card: the ply, the side that moved, the SAN the board
// would show, and a null loss until the measurement arrives. A decided position
// is never priced later, so null stays "unrated" instead of reading as clean.
function gradedMoveEntry(snap, move) {
  const entry = { ply: snap ? plyOf(snap) + 1 : 0, side: snap ? snap.turn : 'w', san: String(move || ''), loss: null, best: '' };
  // The position before the move and the move itself, so the review can say
  // why a flagged move was bad in plain words.
  if (snap && typeof snap.fen === 'string' && snap.fen) entry.fen = snap.fen;
  if (typeof move === 'string' && move.length >= 4) entry.uci = move.slice(0, 5);
  try {
    if (snap) {
      const legal = Chess.generateLegalMoves(snap);
      const target = legal.find((m) => Chess.moveToUci(m) === move);
      if (target) entry.san = Chess.formatMoveSan(snap, legal, target);
    }
  } catch {
    /* keep the UCI text: a row with a raw move is better than no row */
  }
  entry.phase = snap && snap.fen ? gamePhaseFor(snap.fen, entry.ply) : (entry.ply > 0 && entry.ply <= 16 ? 'opening' : 'middle');
  entry.piece = gamePieceFor(entry.san);
  try {
    const opening = openingAfter(snap, move);
    if (opening) entry.opening = opening;
  } catch {
    /* the row keeps its grade: a missing opening name is not a move error */
  }
  if (Number.isFinite(state.clockSeconds) && state.clockSeconds > 0) entry.clock = Math.round(state.clockSeconds);
  // The opponent's last move was a blunder: keep its loss on this move so the
  // review can say whether we punished it. A stale FEN is not this move's chance.
  if (snap && snap.fen && state.lossRecordedFen === snap.fen && state.oppCpLosses.length) {
    const oppLoss = Number(state.oppCpLosses[state.oppCpLosses.length - 1]);
    if (Number.isFinite(oppLoss) && oppLoss >= 100) entry.oppLoss = Math.round(oppLoss);
  }
  return entry;
}

function settleLandedMove(grid, snap, choice, move) {
  state.autoMovedGrid = grid;
  state.moveMisses = 0;
  if (choice && choice.cpLoss === 0) state.top1Streak += 1;
  else state.top1Streak = 0;
  const entry = gradedMoveEntry(snap, move);
  // The move the chooser would have played, when it knew one: the review list
  // shows it as "best" next to a flagged move, and the annotated PGN stays
  // unchanged. A move made outside the chooser keeps an empty best.
  if (choice && choice.line && choice.line.bestSan) {
    entry.best = String(choice.line.bestSan).slice(0, 12);
    if (typeof choice.line.bestUci === 'string' && choice.line.bestUci.length >= 4) entry.bestUci = choice.line.bestUci.slice(0, 5);
  }
  state.moveLog.push(entry);
  // A long game can run past 60 of our own moves; 120 of our moves covers the
  // longest rated game and stays bounded.
  if (state.moveLog.length > 120) state.moveLog.shift();
  if (choice) {
    // Every move is measured the same way now, improvised or not: the eval of the
    // position it came from against the eval of the position it creates. The
    // engine's own slack was the measurement for non-improvised moves, which is
    // the model marking its own homework - at a 1320 account it reported 0 cp for
    // thirteen moves in a row.
    const next = snap ? Chess.generateLegalMoves(snap).find((m) => Chess.moveToUci(m) === move) : null;
    const afterFen = choice.afterFen || (next ? Chess.buildFen(next.nextState) : null);
    const beforeCp = Number.isFinite(choice.beforeCp)
      ? choice.beforeCp
      : (state.analysis && state.analysis.fen === (snap && snap.fen) && state.analysis.lines && state.analysis.lines[0]
        ? state.analysis.lines[0].whiteCp
        : null);
    if (afterFen && Number.isFinite(beforeCp)) {
      measureLanded({ fen: afterFen, fenBefore: snap.fen, before: beforeCp, turn: snap.turn, flipped: snap.flipped, improvised: Boolean(choice.improvised), entry });
    } else {
      if (Number.isFinite(choice.cpLoss)) entry.loss = choice.cpLoss;
      pushMyLoss(choice.cpLoss);
    }

  }
  recordOpening(move, plyOf(snap));
  recordPace(state.lastDelayMs);
  state.lastMyMoveAt = Date.now();
  scheduleScan(120);
}

async function playMove(move, targetFen, choice) {
  const snap = state.snapshot;
  if (!snap || !state.boardEl) return false;
  state.autoMovedFen = targetFen;
  let landed = false;
  try {
    const firstMode = Math.random() < 0.65 ? 'drag' : 'click';
    const ok = await executeMoveOnBoard(state.boardEl, move, snap.flipped, snap.turn, {
      inputMode: firstMode,
      clockSeconds: state.clockSeconds
    });
    if (!ok) return false;

    // The click can be swallowed by an ad overlay, a promotion dialog or a slow
    // board. Look at the board before assuming the move landed, and look twice:
    // a board that paints 400 ms late is a landed move, not a failed one.
    let after = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      await sleep(attempt === 0 ? cfg.verifyMoveMs : Math.max(160, Math.round(cfg.verifyMoveMs * 0.7)));
      after = scanBoard(mySide(state.snapshot ? state.snapshot.flipped : false));
      if (after && after.valid && after.grid && !Chess.gridsEqual(snap.grid, after.grid)) break;
    }
    // "The board changed" is not "the move I asked for landed": a click that
    // selects the wrong piece moves that piece and the grid still changes. The
    // expected position is computed from the rules, not from the eye.
    let expected = null;
    try {
      const wanted = Chess.generateLegalMoves(snap).find((m) => Chess.moveToUci(m) === move);
      expected = wanted ? wanted.nextState.grid : null;
    } catch {
      expected = null;
    }
    const verdict = Chess.moveLanded(snap.grid, after && after.valid ? after.grid : null, expected);
    if (verdict === 'wrong') {
      state.warn = 'the board played a different move';
      state.moveMisses = (state.moveMisses || 0) + 1;
      refreshPanel();
    }
    if (verdict === 'landed') {
      state.warn = '';
      settleLandedMove(after.grid, snap, choice, move);
      landed = true;
      return true;
    }

    if (cfg.retryMoveOnce) {
      const fallback = retryInputMode(firstMode);
      state.warn = `move not registered, retrying with ${fallback}`;
      refreshPanel();
      await sleep(450);
      await executeMoveOnBoard(state.boardEl, move, snap.flipped, snap.turn, { inputMode: fallback, clockSeconds: state.clockSeconds });
      await sleep(cfg.verifyMoveMs);
      const second = scanBoard(mySide(snap.flipped));
      // The same rule as the first attempt: the fallback input mode is allowed to
      // land the move, not to change the position into something else.
      const again = Chess.moveLanded(snap.grid, second && second.valid ? second.grid : null, expected);
      if (again === 'landed') {
        state.warn = '';
        settleLandedMove(second.grid, snap, choice, move);
        landed = true;
        return true;
      }
      if (again === 'wrong') {
        state.warn = 'the board played a different move';
        state.moveMisses = (state.moveMisses || 0) + 1;
        refreshPanel();
        return false;
      }
    }
    // Not a pause: the caller re-arms from here, and only three misses in a row
    // stop the session. A board that painted late is the common case, not a bug.
    state.warn = 'chess.com did not register the move';
    refreshPanel();
    return false;
  } finally {
    // A failed click did not move anything. Keeping the FEN marked as played
    // stopped scheduleAutoMove from arming this position again.
    if (!landed) state.autoMovedFen = null;
  }
}

async function playNow() {
  const snap = state.snapshot;
  let result = state.analysis;
  if (!snap || !state.boardEl || !result) return false;
  // A finished game keeps the last position and sometimes the last turn on the
  // board; nothing should be played into it.
  if (state.gameOverSeen) return false;
  if (snap.turnCertain === false) return false;
  if (result.fen !== snap.fen) return false;
  const ply = plyOf(snap);
  // The button asks the same question the timer asks: is this move the account's?
  // The probe runs here too, and the position is re-checked afterwards because the
  // board can move while the engine thinks.
  const shares = ply < OPENING_PLIES ? openingShares() : null;
  const target = shares ? openingProbeTarget(shares, result.lines) : null;
  const probe = target ? openingUci(snap, target.san) : null;
  const probeKey = probe ? `${snap.fen}|${target.san}` : '';
  if (probe && probeKey !== state.probedKey) {
    state.probedKey = probeKey;
    const started = Date.now();
    // Same shape and budget the timer uses: a hand on the button thinks what the clock allows.
    const lines = await engine.analyze(probeRequest(snap.fen, result.uciMoves, probe));
    if (state.probedKey === probeKey) state.probeSpentMs = Date.now() - started;
    if (!state.snapshot || state.snapshot.fen !== snap.fen) return false;
    const probed = lines && lines[0];
    if (probed && probed.bestUci === probe) {
      state.probes += 1;
      result = { ...result, lines: [...result.lines, { ...probed, opening: true, fen: snap.fen }] };
    }
  }
  const legal = Chess.generateLegalMoves(snap);
  let choice = chooseMove(result.lines, slackCfg(), {
    accountElo: accountRatingNow() || state.boardRating || 0,
    top1Streak: state.top1Streak,
    oppElo: state.opponentRating || state.oppEloEstimate,
    repeatUci: repeatedOpening(result.bestmove, ply),
    openingShares: ply < OPENING_PLIES ? openingShares() : null,
    improvise: improvisedCandidates(legal, snap, ply)
  });
  // An improvised move is priced by the engine before it is played, so the
  // band is what the move costs instead of what the model wished it cost.
  const measured = choice && choice.improvised ? await improveImprovised(snap, result, legal, choice) : null;
  if (measured) choice = measured.choice;
  let move = (choice && choice.line && choice.line.bestUci) || result.bestmove;
  if (!move) return false;
  if (choice && choice.improvised && allowsMateInOne(legal, move)) {
    move = result.bestmove;
    choice.improvised = false;
    choice.cpLoss = 0;
    choice.line = result.lines[0];
  }
  return playMove(move, snap.fen, choice);
}
