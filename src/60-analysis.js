// Move selection and pacing. The engine is not asked to play its raw #1 every
// time: on a fixed style it may take a near-equal alternative, in adaptive mode
// it studies the opponent and sits slightly above them, and the weaker presets
// miss on purpose at a low rate instead of playing every move perfectly.

function sideScore(line) {
  if (!line) return 0;
  if (line.mateIn !== null && line.mateIn !== undefined) {
    return line.mateIn > 0 ? 30000 - Math.min(2000, line.mateIn * 50) : -30000 + Math.min(2000, Math.abs(line.mateIn) * 50);
  }
  return typeof line.scoreCp === 'number' ? line.scoreCp : 0;
}

// Stockfish's Skill Level is 0..20 and roughly one step per ~90 Elo at the
// bottom of the scale, flattening at the top. This is the only strength dial
// the bundled 2019 build honours, so the styles go through it.
// The rating this account is allowed to play at. The account's own published
// rating is the anchor: a 1400 account that suddenly scores like a 2000 is the
// pattern every fair-play system looks for first, so the ceiling is its own
// level plus a hair, and the floor is its own level minus a bad day.
function effectiveElo(cfg, opts = {}) {
  const account = Number(opts.accountElo) > 0 ? Number(opts.accountElo) : null;
  const manual = Number(cfg.targetElo) > 0 ? Number(cfg.targetElo) : null;
  const base = clampInt(account || manual || 1500, 1320, 3190, 1500);
  const opp = Number(opts.oppElo) > 0 ? Number(opts.oppElo) : null;
  const anchored = opp ? opp + 130 : base;
  const hi = Math.min(base + 25, 3190);
  const lo = Math.min(base - 75, hi);
  // Form only moves inside the account's envelope: a bad game is the account
  // minus a few points, never a different player.
  const form = account ? clampInt(opts.form, -60, 60, 0) : 0;
  return Math.round(clamp(Math.min(anchored, hi) + form, lo, hi));
}

// How many centipawns a human at this rating actually loses per move. Rough
// fit to the published ACPL-vs-rating curve: generous at the bottom, tight at
// the top, and clamped so neither end becomes absurd.
function acplBand(elo) {
  const e = clamp(Number(elo) || 1500, 100, 3200);
  // Two curves, joined at the engine floor: below 1320 the beginner end is
  // steep (a 133 account gives away a piece every few moves), above it the
  // published rating/ACPL fit is the one that holds.
  const low = 320 - e * 0.2;
  const high = 96 - e / 34;
  return Math.round(clamp(e < 1320 ? low : high, 8, 320));
}

// Stockfish cannot be asked to play under 1320, so below that the strength
// cannot follow the account. What can follow it is the loss rate: aim the
// chooser at ~acplBand(account) and the moves look like the account's, not like
// a 1320 wall. Off with `levelPlay: false`.
function levelPlayTarget(accountElo, cfg) {
  if (cfg && cfg.levelPlay === false) return 0;
  const account = Number(accountElo) || 0;
  if (!account || account >= ELO_FLOOR) return 0;
  return clampInt(acplBand(account), 60, 320, 60);
}

// The engine's tenth-best move is still a master's tenth-best move: below its
// floor, re-weighting its own list cannot reach the account's loss rate. The
// moves that are missing get improvised instead, at a rate that closes the gap
// between what the search offers and the target: an improvised move costs about
// 300 cp, so p = target / 300. The cap is 0.85, not a half: measured on 1.65.2,
// an improvised move cost 286 cp at a 133 account but only half the moves were
// improvised, so the game averaged 118 at a 293 band. A 133 misses most moves,
// not half of them.
function improvisationChance(target) {
  const t = Number(target) || 0;
  if (!(t > 0)) return 0;
  // p * 300 has to reach the band; the cap holds the weakest accounts at 85%.
  return clamp(t / 300, 0, 0.85);
}

// A uniform draw over the legal moves is not a beginner, it is a random number
// generator: it walks the king into the open and ignores a free queen. A
// beginner's move is bad in a specific way — it grabs material, gives a check,
// develops, and rarely touches the king. This is the weight that makes the
// improvised move look like that kind of bad instead of any kind of bad.
function beginnerWeight(cand) {
  if (!cand) return 0;
  const capture = Number(cand.capture) || 0;
  let weight = 1 + capture * 1.5;
  // Leaving a piece where it can be taken for free is the other half of the
  // beginner: a 133 grabs material and then hangs the queen recapturing.
  const hanging = Number(cand.hanging) || 0;
  if (hanging > 0) weight += hanging * 2.5;
  if (cand.check) weight += 1.5;
  if (cand.castle) weight += 1.2;
  if (cand.piece === 'K' && !cand.castle) weight *= 0.15;
  if (cand.piece === 'Q' && Number(cand.ply) < 12) weight *= 0.5;
  return weight;
}

function pickImprovised(pool, rnd) {
  const rollWith = typeof rnd === 'function' ? rnd : Math.random;
  let total = 0;
  for (const cand of pool) total += beginnerWeight(cand);
  if (!(total > 0)) return pool[0];
  let roll = rollWith() * total;
  for (const cand of pool) {
    roll -= beginnerWeight(cand);
    if (roll <= 0) return cand;
  }
  return pool[pool.length - 1];
}

// The throttle nothing else has: when the account is playing far above its own
// rating, hand it more slack until the numbers look human again. It only ever
// moves in small steps, and only after 15 moves of evidence.
function acplGuard(opts) {
  const o = opts || {};
  const band = acplBand(o.elo);
  const samples = Number(o.samples) || 0;
  const acpl = Number(o.acpl) || 0;
  const boost = clampInt(o.boost, 0, 160, 0);
  if (samples < 15 || acpl <= 0) return { band, boost, verdict: 'wait' };
  if (acpl < band * 0.45) return { band, boost: clampInt(boost + 12, 0, 160, 0), verdict: 'raise' };
  if (acpl > band * 2 && boost > 0) return { band, boost: clampInt(boost - 8, 0, 160, 0), verdict: 'lower' };
  return { band, boost, verdict: 'hold' };
}

function styleProfile(cfg, opts = {}) {
  const elo = effectiveElo(cfg, opts);
  const level = levelPlayTarget(opts.accountElo || elo, cfg);
  return {
    elo,
    // Under Stockfish's 1320 floor the engine cannot be asked to play weaker,
    // so the window of moves it may pick from widens instead; level play also
    // needs the window to contain the moves it is aiming at.
    slack: Math.min(720, Math.max(clampInt(cfg.humanSlackCp, 0, 300, LEGIT.slack), LEGIT.slack, level * 2) + floorSlack(opts.accountElo || elo)),
    miss: LEGIT.miss,
    label: level > 0 ? 'level' : LEGIT.label,
    level,
    // What the account actually loses per move. At and above the engine floor
    // `level` is 0 because the engine is assumed to be weak enough on its own,
    // and it is not: a 1320 account measured 4-6 cp/move against a 57 cp band.
    band: clampInt(acplBand(opts.accountElo || elo), 8, 320, 60)
  };
}

// The engine stops on `go depth N` before the clock is spent, which is fine when
// N is what the account can use and wrong when it is not: measured 2026-11-26 on
// an Italian middlegame with MultiPV 4, depth 14 finished in 121 ms of a 700 ms
// budget (and in 218 ms of 3000) and answered g8f6; the same budget with the cap
// at 22 reached depth 16 and answered f8c5. The default is right for a 1500
// account and caps a 2200 one seven plies under what its clock pays for, so the
// cap follows the anchor.
function depthForAccount(baseDepth, elo) {
  const base = clampInt(baseDepth, 4, 22, 14);
  const step = Math.max(0, Math.round((Number(elo) - 1500) / 100));
  return clampInt(base + step, base, 22, base);
}

// Material without the kings, counted from the FEN placement. Ten men or fewer
// is the endgame where one extra ply of conversion is worth more than a move of
// opening theory: the same threshold phaseTimeScale already uses for search
// time. Empty or malformed FENs are not endgames.
function endgameMen(fen) {
  const field = String(fen || '').split(' ')[0];
  const men = field.match(/[prnbqkPRNBQK]/g) || [];
  return men.filter((p) => p.toLowerCase() !== 'k').length;
}

function isEndgameFen(fen) {
  const n = endgameMen(fen);
  return n > 0 && n <= 10;
}

// A second, deeper look only where it can change the move: a near-even fight
// between the top two lines, no forced mate in sight, out of the book, and
// enough clock to pay for it. Three cases earn the extra look: close positions
// (within 45 cp), a tactical best move (a capture or a check, 80 cp window),
// and the endgame (90 cp window and up to +5 for the mover, where technique
// converts or saves the game). The extra search stays inside the same think
// time: the visible pause is still computed from the person's delay, so the
// stronger move does not come with a robot clock.
function refineDecision(lines, opts = {}) {
  const skip = { refine: false, extraMs: 0, extraDepth: 0 };
  if (!Array.isArray(lines) || lines.length < 2) return skip;
  const top = lines[0];
  const second = lines[1];
  if (!top || !top.bestUci || !second || !second.bestUci) return skip;
  if (top.mateIn !== null && top.mateIn !== undefined) return skip;
  if (second.mateIn !== null && second.mateIn !== undefined) return skip;
  const ply = Number.isFinite(Number(opts.ply)) ? Number(opts.ply) : 0;
  // An opening book move is the account's habit, not a calculation.
  if (ply < 8) return skip;
  const clock = Number(opts.clockSeconds);
  if (Number.isFinite(clock) && clock > 0 && clock < 20) return skip;
  const topScore = sideScore(top);
  const endgame = opts.endgame === true;
  const tactical = /[x+#]/.test(String(top.bestSan || ''));
  // A decided position is already played at the best move; a hopeless one is
  // not saved by two more plies. In the endgame a +-5 score still needs exact
  // technique, so the ceiling moves up there.
  if (Math.abs(topScore) > (endgame ? 500 : 220)) return skip;
  const gap = topScore - sideScore(second);
  const gapLimit = endgame ? 90 : tactical ? 80 : 45;
  if (gap > gapLimit) return skip;
  const base = clampInt(opts.baseMs, 120, 6000, 700);
  const cap = endgame ? 3200 : 2600;
  let extraMs = clampInt(Math.round(base * 1.6), 900, cap, 1200);
  if (Number.isFinite(clock) && clock > 0) {
    // Keep a reserve for the rest of the game: never more than 9% of the
    // remaining clock on the second look.
    extraMs = Math.max(250, Math.min(extraMs, Math.round(clock * 90)));
  }
  return { refine: true, extraMs, extraDepth: endgame ? 3 : 2 };
}

// The deeper list leads and the shallow list fills the moves it did not name.
// Kept in score order, because the chooser assumes the first line is the best.
function mergeRefinedLines(baseLines, refinedLines) {
  const base = Array.isArray(baseLines) ? baseLines.filter((line) => line && line.bestUci) : [];
  const refined = Array.isArray(refinedLines) ? refinedLines.filter((line) => line && line.bestUci) : [];
  if (!refined.length) return base;
  const seen = new Set();
  const merged = [];
  for (const line of refined.concat(base)) {
    if (!line || !line.bestUci || seen.has(line.bestUci)) continue;
    seen.add(line.bestUci);
    merged.push(line);
  }
  return merged.sort((a, b) => sideScore(b) - sideScore(a));
}

function weightedPick(items) {
  const total = items.reduce((acc, item) => acc + item.weight, 0);
  if (!(total > 0)) return items[0] || null;
  let roll = Math.random() * total;
  for (const item of items) {
    roll -= item.weight;
    if (roll <= 0) return item;
  }
  return items[items.length - 1];
}

// The account's own move, when the search never put it on the table: the one
// case a repertoire table cannot win on its own.
function openingProbeTarget(shares, lines) {
  if (!shares) return null;
  const known = new Set((lines || []).map((line) => sanKey(line && line.bestSan)));
  const rows = Object.entries(shares)
    .filter(([san, share]) => Number(share) >= 0.6 && !known.has(sanKey(san)))
    .sort((a, b) => b[1] - a[1]);
  if (!rows.length) return null;
  return { san: sanKey(rows[0][0]), share: Number(rows[0][1]) };
}

// The real loss of a move, measured after the fact: the eval of the position
// before it, minus the eval after it, both in white's centipawns. Improvised
// moves have no search line of their own, so claiming a number for them (the
// old `cpLoss: target`) reported the target as if it had been measured.
function myLossFromWhiteCp(side, before, after) {
  if (typeof before !== 'number' || typeof after !== 'number') return null;
  if (!Number.isFinite(before) || !Number.isFinite(after)) return null;
  const raw = side === 'w' ? before - after : after - before;
  return clamp(Math.round(raw), 0, 600);
}

// A move is a blunder here when it gives up at least 25 cp: the same line the
// chooser model (tools/winrate.js) uses for its blunder rate; the panel's own
// move badge puts >100 cp in its top band. The shield still lets the chooser spend
// its human slack on near-equal moves (0-24 cp), which is the variety that
// keeps the play human, but never on a move the panel would grade as a blunder.
const BLUNDER_LOSS_CP = 25;

function isBlunderMove(cpLoss) {
  return Number(cpLoss) >= BLUNDER_LOSS_CP;
}

function chooseMove(lines, cfg, opts = {}) {
  if (!Array.isArray(lines) || lines.length === 0) return null;
  const best = lines[0];
  if (!best || !best.bestUci) return null;

  if (best.mateIn !== null && best.mateIn > 0 && best.mateIn <= 3) {
    return { line: best, cpLoss: 0, reason: 'mate' };
  }
  const profile = styleProfile(cfg, opts);
  if (profile.slack <= 0 || lines.length === 1) {
    return { line: best, cpLoss: 0, reason: 'best' };
  }

  const bestScore = sideScore(best);
  const legal = [];
  for (let i = 0; i < lines.length; i++) {
    const cand = lines[i];
    if (!cand || !cand.bestUci) continue;
    if (cand.mateIn !== null && cand.mateIn < 0 && (best.mateIn === null || best.mateIn >= 0)) continue;
    const drop = Math.max(0, bestScore - sideScore(cand));
    legal.push({ line: cand, cpLoss: drop, index: i });
  }
  if (legal.length === 0) return { line: best, cpLoss: 0, reason: 'best' };

  const target = profile.level || 0;
  // A decided position is not the place for a human-looking drift: a 30 cp
  // "plausible" move in a +4 position is how a won game turns into a draw, and
  // a 30 cp drift in a -4 position is the difference between fighting and
  // resigning. When the score is clear the chooser plays the best move, and the
  // only variation left is between moves that cost nothing.
  // A clear edge (about +85 cp for the mover) is not thrown back with a loose
  // move: the normal slack turns into a tight 12 cp window, while balanced
  // positions keep the full variety. Human players also tighten up once they
  // are winning, so this is the stronger move without a robotic look.
  const decisive = Math.abs(bestScore) >= 85;
  // Blunder shield: once the chooser has found a safe position, it does not
  // hand the game back for the sake of variety. A weak-account model keeps
  // its deliberate misses; every real account gets the guard by default.
  const shield = cfg.blunderShield !== false && target === 0;
  // A move the search never saw, because it is not good enough to be in the top
  // N. This is what a beginner's move actually is.
  // `length > 5` was a proxy for "there is something to choose from", and it
  // silently disabled improvising wherever the search only offered a short list:
  // at a 1320 account the list is four moves, so the gate never opened and a
  // 0.20 rate produced zero improvised moves in twelve.
  // Improvising is how a band the engine cannot reach gets paid, so the rate has
  // to know how far the engine's own list falls short: the spread of the lines it
  // returned is the slack that can be spent without leaving the search. Above the
  // 1320 floor `target` is 0 and this is the only signal left, which is what a
  // 1320 account needed - its band is 57 and its list spread is a fraction of it.
  const spread = legal.reduce((max, cand) => Math.max(max, cand.cpLoss), 0);
  // Below the floor the formula owns the rate: it is fitted to the rungs that were
  // measured (133 and 600) and it keeps them where they are. At and above the
  // floor there is no formula, so the rate is what pays the band after the moves
  // the list already offers: an improvised move costs ~300, the list costs about
  // half its own spread, and p * 300 + (1 - p) * spread/2 has to reach the band.
  const band = target || profile.band || 0;
  // `p * 300` has to reach the band, so the denominator is the cost of an
  // improvised move (about 300 cp), not the band itself. Dividing by the band
  // asked a 1320 account for a 95% rate from a narrow list and it played like
  // a random mover.
  const chance = target > 0
    ? improvisationChance(target)
    : clamp((band - spread / 2) / 300, 0, 0.95);
  // In time trouble the human variety is the first thing that goes: no
  // deliberate miss, no improvised move, and a narrow slack window close to
  // the first line, even for a level-play account whose band is wide.
  // Winning on the flag is not a strength edge.
  const clock = Number(opts.clockSeconds);
  const floor = Math.max(3, Number(cfg.clockFloorSeconds) || 12);
  const pressure = Number.isFinite(clock) && clock > 0 && clock <= floor;
  if (chance > 0 && !pressure && !decisive && Array.isArray(opts.improvise) && opts.improvise.length > 1) {
    const rnd = typeof opts.rng === 'function' ? opts.rng : Math.random;
    if (rnd() < chance) {
      const pool = opts.improvise.filter((c) => c && c.uci && c.uci !== best.bestUci);
      if (pool.length) {
        // If the position offers a move that leaves material on a covered
        // square, that is the move this account plays. Weighting it against the
        // captures was not enough: taking a free pawn is a good move, and the
        // measured loss stayed at 6 cp against a 293 band.
        const loose = pool.filter((c) => Number(c.hanging) > 0);
        const pick = pickImprovised(loose.length ? loose : pool, rnd);
        return {
          line: { bestUci: pick.uci, bestSan: pick.san || '' },
          cpLoss: target,
          reason: 'level',
          improvised: true
        };
      }
    }
  }

  // A deliberate miss. Only the weaker presets carry a rate, it is capped at
  // 2.5x the normal slack so it stays plausible for the level, and it never
  // throws away a forced mate.
  if (profile.miss > 0 && !pressure && Math.random() < profile.miss) {
    const misses = legal.filter((c) => c.cpLoss > profile.slack && c.cpLoss <= profile.slack * 2.5);
    if (misses.length > 0) {
      const picked = weightedPick(misses.map((c) => ({ ...c, weight: 1 / (1 + c.cpLoss / 60) })));
      if (picked) return { line: picked.line, cpLoss: picked.cpLoss, reason: 'miss' };
    }
  }

  const pickSlack = pressure ? Math.min(profile.slack, 12) : profile.slack;
  const pressureGuard = pressure && cfg.blunderShield !== false;

  const eligible = [];
  for (const cand of legal) {
    // A probed line carries the move this account actually plays, which the
    // search never offered: the slack is the wrong ruler for it, and a bounded
    // allowance is what makes the repertoire playable instead of decorative.
    const allowance = cand.line.opening && opts.openingShares ? 70 : 0;
    const bookMove = Boolean(cand.line.opening && opts.openingShares);
    if (cand.cpLoss > pickSlack + allowance) continue;
    // Decided position: the best move, or a tie that costs nothing. The
    // account's own opening habit keeps its usual allowance.
    if (decisive && cand.cpLoss > 0 && !bookMove) continue;
    // The shield vetoes a loose move that changes the result, not one that
    // only changes the number: a 30 cp drift in a quiet game can stay, a 30 cp
    // drift that drops ten points of winning chances cannot.
    if ((shield || pressureGuard) && !bookMove && isBlunderMove(cand.cpLoss)) continue;
    // In the opening the account's own move is the evidence, not the eval spread:
    // a pet line that costs 80 cp is still the line this player plays every game.
    const spread = cand.line.opening && opts.openingShares ? Math.max(120, profile.slack * 3) : Math.max(18, profile.slack / 2);
    let weight;
    if (target > 0) {
      // Centred on the account's loss rate, not on zero: a 133 account does
      // not play the fourth-best move every time, it plays moves of that size.
      const sigma = Math.max(60, target * 0.55);
      weight = 0.01 + Math.exp(-Math.pow(cand.cpLoss - target, 2) / (2 * sigma * sigma));
      // Handing over a forced mate is not beginner play, it is broken play.
      if (cand.cpLoss > target * 2 + 80) weight = 0.005;
    } else {
      weight = Math.exp(-cand.cpLoss / spread);
    }
    // Repeatedly taking #1 is the one pattern that reads as a machine. Once the
    // streak reaches three, a near-equal alternative gets a nudge, not a mandate.
    if ((opts.top1Streak || 0) >= 3 && cand.index === 0 && cand.cpLoss === 0) weight *= 0.35;
    // The nudge toward a different move only reaches moves that cost almost
    // nothing: a 30 cp "variety" pick is a blunder with a nicer name.
    if (cand.index > 0 && cand.cpLoss >= 8) weight *= decisive ? 0.2 : 1.1;
    // The account's own opening habits, counted from its published games. A
    // repertoire is the most stable thing about a player's games, and four first
    // moves at 25% each is the opposite of a repertoire.
    const share = opts.openingShares ? Number(opts.openingShares[sanKey(cand.line.bestSan)]) || 0 : 0;
    // The shares are the truth, so the weight is nearly the share itself: an
    // account that played 1.e4 in 60 of 60 games should not open 1.d4 one game in
    // five.
    if (opts.openingShares) weight *= 0.02 + share;
    // The same first move every game is its own tell, separate from move choice
    // — unless it is the move this account actually plays that often.
    if (opts.repeatUci && cand.line.bestUci === opts.repeatUci && share < 0.3) weight *= 0.28;
    eligible.push({ line: cand.line, cpLoss: cand.cpLoss, weight });
  }

  if (eligible.length === 0) return { line: best, cpLoss: 0, reason: 'best' };
  const picked = weightedPick(eligible);
  return { line: picked.line, cpLoss: picked.cpLoss, reason: profile.label };
}

// A session has a shape: the first half hour is the sharpest, and after three
// hours the same player takes about 6% longer per move. Real time-on-task data
// shows the interval creeping up ~2% an hour (de Jong et al. 2020), and the
// typing model nitro-wraith ships uses the same drift.
function fatigueFactor(sessionMs) {
  const hours = Number(sessionMs) > 0 ? Number(sessionMs) / 3600000 : 0;
  return 1 + clamp(hours * 0.02, 0, 0.06);
}

// How long a person would spend here. Two draws averaged instead of one: the
// distribution is triangular, mostly near the middle, which is what real think
// times look like. The dials below are the ones a fixed timer cannot fake.
function computeDelay(cfg, opts = {}) {
  const lo = Math.max(250, cfg.minThinkMs);
  const hi = Math.max(lo + 100, cfg.maxThinkMs);
  const skew = (Math.random() + Math.random() + Math.random()) / 3;
  let ms = lo + (hi - lo) * skew;

  // A restricted search already spent part of this move's thinking.
  ms -= clamp(Number(opts.spentMs) || 0, 0, 4000);
  const ply = Number.isFinite(opts.plyCount) ? opts.plyCount : 16;
  if (ply < 6) ms *= 0.72;
  else if (ply > 60) ms *= 0.86;

  // Uncertainty: a position with one obvious move is played faster than one
  // where two lines are 100cp apart.
  const gap = Number.isFinite(opts.gapCp) ? Math.abs(opts.gapCp) : null;
  if (gap !== null) {
    if (gap <= 12) ms *= 0.82;
    else if (gap >= 90) ms *= 1.28;
  }

  // The account's own rhythm. Once there is a baseline, a move that is wildly
  // faster or slower than this account usually plays is the loudest signal on
  // the page, so the delay stays inside a band around it.
  const baseline = Number.isFinite(opts.baselineMs) && opts.baselineMs > 0 ? opts.baselineMs : null;
  // Centred on the account, not clamped into its band: clamping a uniform draw
  // piles mass on both edges and makes the median of every game drift with it.
  // A symmetric draw never produces the long think that a human produces once in a
  // while: the shape below is right-skewed, mostly near the median with a real tail.
  if (baseline) {
    const shape = [0.55, 0.7, 0.85, 0.95, 1, 1.05, 1.15, 1.3, 1.55, 1.95];
    const amp = shape[Math.min(shape.length - 1, Math.floor(Math.random() * shape.length))] * (0.95 + 0.1 * skew);
    ms = clamp(baseline * amp, baseline * 0.65, baseline * 1.5);
  }

  // A long think usually buys a plan: the next move comes quicker. Real
  // think times carry over from one move to the next; independent draws have
  // no such shape and read as a metronome.
  const prevDelay = Number.isFinite(opts.prevDelayMs) && opts.prevDelayMs > 0 ? opts.prevDelayMs : null;
  const centre = baseline || (lo + hi) / 2;
  if (prevDelay && prevDelay > centre * 1.25) ms *= 0.86;

  // Never answer much faster than the person across the board: a wall of
  // instant replies against someone taking ten seconds a move is a pattern.
  const tempo = Number.isFinite(opts.oppTempoMs) && opts.oppTempoMs > 300 ? opts.oppTempoMs : null;
  if (tempo) ms = Math.max(ms, Math.min(tempo * 0.35, 3200));

  if (opts.legalMoveCount === 1) ms *= 0.45;
  else if (opts.legalMoveCount && opts.legalMoveCount <= 3) ms *= 0.8;
  ms *= fatigueFactor(opts.sessionMs);
  if (opts.isCheck) ms *= 1.12;
  if (opts.isCapture) ms *= 0.92;
  // A book move is a move the player knows, a recapture is a reflex, and the
  // first move out of the book is the one that needs a real think.
  if (opts.isBook) ms *= 0.82;
  if (opts.isRecapture) ms *= 0.72;
  if (opts.leftBook) ms *= 1.12;

  // Time control sets the scale. A 1-minute game is not played with the same
  // deliberation as a 15+10, and a fixed window is the tell that says so.
  // Except when the baseline itself was measured for this time class: the
  // published median already is the bullet or rapid number, and scaling it
  // again played a 1-minute game at half the account's own rhythm.
  const budget = Number(opts.budgetSeconds);
  if (!(baseline && opts.baselineClassScoped) && Number.isFinite(budget) && budget > 0) {
    if (budget < 120) ms *= 0.5;
    else if (budget < 300) ms *= 0.78;
    else if (budget >= 600) ms *= 1.15;
  }

  // Rare second thought, outside the normal window. The pattern-breaker a
  // bounded uniform delay does not have.
  if (opts.allowRethink && Math.random() < 0.035) ms *= rand(1.45, 1.95);

  // Time trouble always shortens the move; it is never a reason to skip one,
  // because not moving loses on the flag.
  if (Number.isFinite(opts.clockSeconds)) {
    if (opts.clockSeconds <= 8) ms = Math.min(ms, 420);
    else if (opts.clockSeconds <= cfg.clockFloorSeconds) ms = Math.min(ms, 900);
  }
  // Never spend more than a eighteenth of what is left on one move. The published
  // baseline is honest - it is what the account does - but with forty seconds on
  // the clock a six second median is how a person flags, and people do not flag
  // by playing their usual rhythm: they start moving in a second.
  if (Number.isFinite(opts.clockSeconds) && opts.clockSeconds > 0) {
    ms = Math.min(ms, Math.max(280, (opts.clockSeconds * 1000) / 18));
  }
  return Math.round(clamp(ms, 250, 9000));
}

// Does the piece on (fromFile, fromRank) attack (toFile, toRank)? Sliders walk
// the ray and stop at the first piece; the target square itself may hold the
// piece being attacked.
function explainAttacks(grid, fromFile, fromRank, piece, toFile, toRank) {
  if (!grid || !piece) return false;
  if (toFile < 0 || toFile > 7 || toRank < 0 || toRank > 7) return false;
  const df = toFile - fromFile;
  const dr = toRank - fromRank;
  if (!df && !dr) return false;
  const kind = piece.toLowerCase();
  const color = threatColor(piece);
  if (kind === 'p') return dr === (color === 'w' ? 1 : -1) && Math.abs(df) === 1;
  if (kind === 'n') return (Math.abs(df) === 1 && Math.abs(dr) === 2) || (Math.abs(df) === 2 && Math.abs(dr) === 1);
  if (kind === 'k') return Math.max(Math.abs(df), Math.abs(dr)) === 1;
  const diagonal = Math.abs(df) === Math.abs(dr);
  const straight = df === 0 || dr === 0;
  if (kind === 'b' && !diagonal) return false;
  if (kind === 'r' && !straight) return false;
  if (kind === 'q' && !diagonal && !straight) return false;
  const stepF = Math.sign(df);
  const stepR = Math.sign(dr);
  let f = fromFile + stepF;
  let r = fromRank + stepR;
  while (f !== toFile || r !== toRank) {
    if (grid[r][f]) return false;
    f += stepF;
    r += stepR;
  }
  return true;
}

// Enemy pieces the moved piece attacks from its new square, worth the most
// first. The king counts as the biggest target: a check is half of a fork.
function explainTargets(grid, file, rank, piece) {
  if (!grid || !piece) return [];
  const color = threatColor(piece);
  const out = [];
  for (let r = 0; r < 8; r += 1) {
    for (let f = 0; f < 8; f += 1) {
      const target = grid[r][f];
      if (!target || threatColor(target) === color) continue;
      if (!explainAttacks(grid, file, rank, piece, f, r)) continue;
      const kind = target.toLowerCase();
      out.push({
        file: f,
        rank: r,
        kind,
        name: THREAT_NAME[kind],
        value: kind === 'k' ? 100 : THREAT_VALUE[kind],
        square: threatSquare(f, r)
      });
    }
  }
  return out.sort((a, b) => b.value - a.value || a.file - b.file || a.rank - b.rank);
}

function explainPlural(name) {
  return name === 'bishop' ? 'bishops' : `${name}s`;
}

// A move, said in words: the verdict box gives a number, and a number does not
// tell a player what the arrow means. Pure over FEN + UCI, no engine call. The
// tactic reads stay quiet when they cannot be sure: a fork only counts when
// the forking piece is not lost, a capture only says "wins" when the material
// stays won, and a defence only names a piece that was really hanging before.
function explainBestMove(fen, uci, opts = {}) {
  if (typeof Chess === 'undefined' || typeof uci !== 'string' || uci.length < 4) return '';
  let state = null;
  let legal = [];
  try {
    state = Chess.parseFen(fen);
    if (!state) return '';
    legal = Chess.generateLegalMoves(state);
  } catch {
    return '';
  }
  const move = legal.find((m) => Chess.moveToUci(m) === uci);
  if (!move) return '';
  const names = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
  const kind = move.piece.toLowerCase();
  const next = move.nextState;
  const toSq = uci.slice(2, 4);
  const fromSq = uci.slice(0, 2);
  let replies = [];
  let check = false;
  try {
    replies = Chess.generateLegalMoves(next);
    check = Chess.isKingInCheck(next.grid, next.turn);
  } catch {
    return '';
  }
  if (next.isCastling) return move.toFile === 6 ? 'castles kingside' : 'castles queenside';
  if (check && replies.length === 0) return 'checkmate';
  const capturedKind = next.capturedPiece ? String(next.capturedPiece).toLowerCase() : '';
  const captured = capturedKind ? names[capturedKind] : '';
  const promo = move.promotion ? names[move.promotion] : '';
  const toParsed = Chess.parseSquare(toSq);
  const mover = toParsed ? next.grid[toParsed.rank][toParsed.file] : null;
  const moverKind = mover ? mover.toLowerCase() : kind;
  const opp = mover ? (threatColor(mover) === 'w' ? 'b' : 'w') : (next.turn === 'w' ? 'b' : 'w');
  const pinsAfter = toParsed ? threatPins(next.grid) : [];
  const captureBalance = toParsed
    ? threatExchange(next.grid, toParsed.file, toParsed.rank, moverKind, opp, pinsAfter, 8).balance
    : 0;
  const safe = captureBalance <= 0;
  let text = '';
  let mentionsKing = false;
  if (captured) {
    const won = !promo && THREAT_VALUE[capturedKind] >= 3 && THREAT_VALUE[capturedKind] - captureBalance > 0;
    if (kind === 'p') text = won ? `pawn wins the ${captured} on ${toSq}` : `pawn takes the ${captured} on ${toSq}`;
    else text = won ? `wins the ${captured} on ${toSq}` : `takes the ${captured} on ${toSq}`;
    if (promo) text += ` and promotes to a ${promo}`;
  } else if (promo) {
    text = `promotes a pawn to a ${promo}`;
  } else if (Number.isFinite(opts.mateIn) && opts.mateIn > 0) {
    text = `forces mate in ${opts.mateIn}`;
  } else if (toParsed && mover) {
    const targets = explainTargets(next.grid, toParsed.file, toParsed.rank, mover);
    const forkTargets = targets.filter((t) => t.kind === 'k' || t.value >= 3);
    const pin = pinsAfter
      .filter((p) => p.pinner.file === toParsed.file && p.pinner.rank === toParsed.rank)
      .sort((a, b) => Number(b.absolute) - Number(a.absolute))[0];
    if (forkTargets.length >= 2 && safe) {
      const a = forkTargets[0];
      const b = forkTargets[1];
      mentionsKing = a.kind === 'k' || b.kind === 'k';
      if (a.kind === 'k') text = `forks the king and the ${b.name}`;
      else if (a.name === b.name) text = `forks the two ${explainPlural(a.name)}`;
      else text = `forks the ${a.name} and the ${b.name}`;
    } else if (pin) {
      const pinnedPiece = next.grid[pin.pinned.rank][pin.pinned.file];
      const behind = next.grid[pin.target.rank][pin.target.file];
      const pinnedName = THREAT_NAME[String(pinnedPiece || '').toLowerCase()] || 'piece';
      const behindName = pin.absolute ? 'king' : (THREAT_NAME[String(behind || '').toLowerCase()] || 'piece');
      text = `pins the ${pinnedName} to the ${behindName}`;
    } else {
      const side = threatColor(move.piece);
      const before = hangingPieces(fen, side);
      const wasHanging = before.some((row) => row.square === fromSq);
      if (wasHanging && safe) {
        text = `saves the ${names[kind]}`;
      } else {
        const defended = before.find((row) => {
          if (row.square === fromSq) return false;
          const sq = Chess.parseSquare(row.square);
          if (!sq) return false;
          const target = next.grid[sq.rank][sq.file];
          if (!target || threatColor(target) !== side) return false;
          if (!explainAttacks(next.grid, toParsed.file, toParsed.rank, mover, sq.file, sq.rank)) return false;
          const afterBalance = threatExchange(next.grid, sq.file, sq.rank, target.toLowerCase(), opp, pinsAfter, 8).balance;
          return afterBalance <= 0;
        });
        if (defended) text = `defends the ${defended.name} on ${defended.square}`;
      }
    }
  }
  if (!text) {
    if (kind === 'p') text = `advances the pawn to ${toSq}`;
    else if (kind === 'k') text = `moves the king to ${toSq}`;
    else if (kind === 'n' || kind === 'b') text = `develops the ${names[kind]} to ${toSq}`;
    else text = `moves the ${names[kind]} to ${toSq}`;
  }
  if (check && replies.length > 0 && !mentionsKing) text += ' with check';
  return text;
}

// Why a move was bad, in plain words, for the review list: the mate it
// allowed, the piece it left hanging, or the tactic the best move had. Pure
// over the position before the move, the move played and the best move; empty
// when it cannot prove a reason, never a guess.
function mistakeWhy(fen, uci, bestUci) {
  if (typeof Chess === 'undefined' || !Chess.parseFen || typeof uci !== 'string' || uci.length < 4) return '';
  let state = null;
  let legal = [];
  try {
    state = Chess.parseFen(fen);
    if (!state) return '';
    legal = Chess.generateLegalMoves(state);
  } catch {
    return '';
  }
  const move = legal.find((m) => Chess.moveToUci(m) === uci);
  if (!move) return '';
  const next = move.nextState;
  const side = threatColor(move.piece);
  const toSq = uci.slice(2, 4);
  let afterFen = '';
  try {
    afterFen = Chess.buildFen(next);
  } catch {
    return '';
  }
  try {
    const replies = Chess.generateLegalMoves(next);
    for (const reply of replies) {
      const after = reply.nextState;
      if (!Chess.isKingInCheck(after.grid, after.turn)) continue;
      if (Chess.generateLegalMoves(after).length === 0) return 'allows mate in 1';
    }
  } catch {
    /* no mate read: fall through to the material reasons */
  }
  try {
    const before = hangingPieces(fen, side);
    const after = hangingPieces(afterFen, side);
    const fresh = after.find((row) => row.square === toSq || !before.some((old) => old.square === row.square));
    if (fresh) return `leaves the ${fresh.name} on ${fresh.square} hanging`;
  } catch {
    /* no board read: try the best move */
  }
  if (typeof bestUci !== 'string' || bestUci.length < 4) return '';
  const best = explainBestMove(fen, bestUci);
  if (!best) return '';
  if (best.includes('wins the ')) return `misses winning the ${best.split('wins the ')[1]}`;
  if (best.startsWith('forks ')) return `misses the fork on ${bestUci.slice(2, 4)}`;
  if (best.startsWith('pins ')) return `misses the pin on ${bestUci.slice(2, 4)}`;
  if (best.startsWith('saves the ')) return `leaves the ${best.slice('saves the '.length)} hanging`;
  if (best.startsWith('defends the ')) return `leaves the ${best.slice('defends the '.length)} hanging`;
  if (best === 'checkmate') return 'misses mate';
  if (best.startsWith('forces mate')) return `misses ${best.replace('forces ', '')}`;
  if (best.startsWith('promotes a pawn to a ')) return 'misses the promotion';
  return '';
}

// The plain reasons from mistakeWhy fall into a few named themes. The Stats
// card groups the flagged moves by theme so a repeated habit stands out.
function mistakeTheme(why) {
  if (typeof why !== 'string') return null;
  const text = why.trim();
  if (!text) return null;
  if (text === 'allows mate in 1') return { key: 'allow-mate', label: 'allows mate in 1' };
  if (text === 'misses mate' || /^misses mate in \d+$/.test(text)) return { key: 'miss-mate', label: 'misses mate' };
  if (text === 'misses the promotion') return { key: 'miss-promo', label: 'misses the promotion' };
  if (text.startsWith('misses winning the ')) return { key: 'miss-win', label: 'misses a win' };
  if (text.startsWith('misses the fork on ')) return { key: 'miss-fork', label: 'misses a fork' };
  if (text.startsWith('misses the pin on ')) return { key: 'miss-pin', label: 'misses a pin' };
  if (text.startsWith('leaves the ') && text.endsWith(' hanging')) return { key: 'hang', label: 'leaves a piece hanging' };
  return null;
}

// How much better the best move is than the second line, in words. The gap is
// read from the mover's side, the same way the chooser reads it. A forced mate
// for us is its own answer; a forced mate against us has no confidence to show.
function moveConfidence(lines) {
  if (!Array.isArray(lines) || lines.length < 2) return null;
  const top = lines[0];
  const second = lines[1];
  if (!top || !second || !top.bestUci || !second.bestUci) return null;
  const topMate = top.mateIn !== null && top.mateIn !== undefined ? Number(top.mateIn) : null;
  const secondMate = second.mateIn !== null && second.mateIn !== undefined ? Number(second.mateIn) : null;
  if (topMate !== null && Number.isFinite(topMate)) {
    return topMate > 0 ? { label: 'forced mate', gap: null, text: `forced mate in ${topMate}` } : null;
  }
  if (secondMate !== null && Number.isFinite(secondMate)) {
    return secondMate < 0 ? { label: 'clear', gap: null, text: 'clear · avoids mate' } : null;
  }
  const gap = sideScore(top) - sideScore(second);
  if (!Number.isFinite(gap)) return null;
  const pawns = Math.max(0, gap) / 100;
  const label = gap >= 100 ? 'clear' : gap >= 40 ? 'small edge' : 'close call';
  return { label, gap, text: `${label} · +${pawns.toFixed(1)} over the second line` };
}

// What kind of move this is for the clock: a book move is played faster, a
// recapture is played faster, and the first move out of the book takes a
// little longer. Pure over the snapshot and the move.
function movePacing(snap, move, bestSan) {
  const out = { isBook: false, leftBook: false, isRecapture: false };
  if (!snap || typeof move !== 'string' || move.length < 4) return out;
  const moves = Array.isArray(snap.uciMoves) ? snap.uciMoves : [];
  const last = moves.length ? String(moves[moves.length - 1] || '') : '';
  const to = move.slice(2, 4);
  if (last.length >= 4 && last.slice(2, 4) === to) {
    const toRank = to.charCodeAt(1) - 49;
    const toFile = to.charCodeAt(0) - 97;
    const grid = snap.grid;
    if (grid && grid[toRank] && grid[toRank][toFile]) out.isRecapture = true;
  }
  try {
    if (typeof Chess !== 'undefined' && Chess.pvToSan) {
      const start = Chess.START_FEN || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
      const before = (Chess.pvToSan(start, moves) || []).map(sanKey);
      const bookBefore = openingBook(before).book;
      const after = bestSan ? before.concat(sanKey(bestSan)) : before;
      const bookAfter = bestSan ? openingBook(after).book : bookBefore;
      out.isBook = Boolean(bestSan && bookAfter);
      out.leftBook = Boolean(bookBefore && bestSan && !bookAfter);
    }
  } catch {
    /* a board without a move list has no book read */
  }
  return out;
}

// Lichess accuracy: the win% curve of the eval before and after the move, the
// drop priced by the published curve. The panel only stores the loss in cp, so
// both positions' white cp are passed in where they are known; a move without
// the pair stays out of the average instead of counting as zero.
const ACC_CP_CLAMP = 1000;
function winPercentWhite(cp) {
  const value = clamp(Number(cp) || 0, -ACC_CP_CLAMP, ACC_CP_CLAMP);
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * value)) - 1);
}

function moveAccuracy(turn, beforeWhiteCp, afterWhiteCp) {
  if (typeof beforeWhiteCp !== 'number' || typeof afterWhiteCp !== 'number') return null;
  if (!Number.isFinite(beforeWhiteCp) || !Number.isFinite(afterWhiteCp)) return null;
  const before = winPercentWhite(beforeWhiteCp);
  const after = winPercentWhite(afterWhiteCp);
  const drop = turn === 'b' ? after - before : before - after;
  if (!Number.isFinite(drop)) return null;
  const score = 103.1668 * Math.exp(-0.04354 * Math.max(0, drop)) - 3.1669;
  return clamp(score, 0, 100);
}

function meanAccuracy(list) {
  const values = (Array.isArray(list) ? list : [])
    .filter((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100);
  if (!values.length) return null;
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  return Math.round(mean * 10) / 10;
}

// A small offline opening book: the names a player expects to see under the
// board, matched by the longest SAN prefix. Inside a named line it says book;
// past the last known prefix it is out of book. Unknown stays unknown.
const OPENING_BOOK = [
  { moves: ['e4'], name: "King's Pawn" },
  { moves: ['e4', 'e5'], name: 'Open Game' },
  { moves: ['e4', 'e5', 'Nf3'], name: 'King\'s Knight' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6'], name: 'Open Game' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'], name: 'Ruy Lopez' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'], name: 'Ruy Lopez, Morphy Defense' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'Nf6'], name: 'Ruy Lopez, Berlin Defense' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'], name: 'Italian Game' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'], name: 'Italian Game, Giuoco Piano' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6'], name: 'Italian Game, Two Knights Defense' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'd4'], name: 'Scotch Game' },
  { moves: ['e4', 'e5', 'Nf3', 'Nf6'], name: 'Petrov\'s Defense' },
  { moves: ['e4', 'e5', 'Nf3', 'd6'], name: 'Philidor Defense' },
  { moves: ['e4', 'e5', 'f4'], name: 'King\'s Gambit' },
  { moves: ['e4', 'c5'], name: 'Sicilian Defense' },
  { moves: ['e4', 'c5', 'Nf3'], name: 'Sicilian Defense' },
  { moves: ['e4', 'c5', 'Nf3', 'Nc6'], name: 'Sicilian, Open' },
  { moves: ['e4', 'c5', 'Nf3', 'd6'], name: 'Sicilian Defense' },
  { moves: ['e4', 'c5', 'Nf3', 'e6'], name: 'Sicilian Defense' },
  { moves: ['e4', 'c5', 'Nc3'], name: 'Sicilian Defense, Closed' },
  { moves: ['e4', 'e6'], name: 'French Defense' },
  { moves: ['e4', 'c6'], name: 'Caro-Kann Defense' },
  { moves: ['e4', 'd6'], name: 'Pirc Defense' },
  { moves: ['e4', 'd5'], name: 'Scandinavian Defense' },
  { moves: ['e4', 'Nf6'], name: 'Alekhine\'s Defense' },
  { moves: ['e4', 'g6'], name: 'Modern Defense' },
  { moves: ['d4'], name: "Queen's Pawn" },
  { moves: ['d4', 'd5'], name: 'Closed Game' },
  { moves: ['d4', 'd5', 'c4'], name: 'Queen\'s Gambit' },
  { moves: ['d4', 'd5', 'c4', 'e6'], name: 'Queen\'s Gambit Declined' },
  { moves: ['d4', 'd5', 'c4', 'c6'], name: 'Slav Defense' },
  { moves: ['d4', 'd5', 'c4', 'dxc4'], name: 'Queen\'s Gambit Accepted' },
  { moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6'], name: 'Queen\'s Gambit Declined' },
  { moves: ['d4', 'Nf6'], name: 'Indian Game' },
  { moves: ['d4', 'Nf6', 'c4'], name: 'Indian Game' },
  { moves: ['d4', 'Nf6', 'c4', 'e6'], name: 'Indian Defense' },
  { moves: ['d4', 'Nf6', 'c4', 'e6', 'Nf3', 'b6'], name: 'Queen\'s Indian Defense' },
  { moves: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4'], name: 'Nimzo-Indian Defense' },
  { moves: ['d4', 'Nf6', 'c4', 'g6'], name: 'King\'s Indian Defense' },
  { moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6'], name: 'King\'s Indian Defense' },
  { moves: ['d4', 'f5'], name: 'Dutch Defense' },
  { moves: ['d4', 'e6'], name: 'Queen\'s Pawn Game' },
  { moves: ['d4', 'd5', 'Nf3'], name: 'Queen\'s Pawn Game' },
  { moves: ['Nf3'], name: 'Reti Opening' },
  { moves: ['Nf3', 'd5', 'c4'], name: 'Reti Opening' },
  { moves: ['c4'], name: 'English Opening' },
  { moves: ['c4', 'e5'], name: 'English Opening, Reversed Sicilian' },
  { moves: ['c4', 'c5'], name: 'English Opening, Symmetrical' },
  // Round 83: the common lines a club player meets, so the book still has a
  // name after move 2 and every graded move can carry the opening it belongs
  // to. Names follow the ECO list (Wikipedia / 365chess / chess.lc, checked
  // 2026-12-19). Lines that would rename an existing entry are kept deeper.
  { moves: ['e4', 'e5', 'Nc3'], name: 'Vienna Game' },
  { moves: ['e4', 'e5', 'Nc3', 'Nf6'], name: 'Vienna Game' },
  { moves: ['e4', 'e5', 'Nc3', 'Nc6'], name: 'Vienna Game' },
  { moves: ['e4', 'e5', 'Nc3', 'Bc5'], name: 'Vienna Game' },
  { moves: ['e4', 'e5', 'Bc4'], name: "Bishop's Opening" },
  { moves: ['e4', 'e5', 'Bc4', 'Nf6'], name: "Bishop's Opening" },
  { moves: ['e4', 'e5', 'f4', 'exf4'], name: "King's Gambit Accepted" },
  { moves: ['e4', 'e5', 'd4'], name: 'Center Game' },
  { moves: ['e4', 'e5', 'd4', 'exd4'], name: 'Center Game' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4'], name: 'Ruy Lopez, Morphy Defense' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Bxc6'], name: 'Ruy Lopez, Exchange Variation' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'd6'], name: 'Ruy Lopez, Steinitz Defense' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'Nd4'], name: "Ruy Lopez, Bird's Defense" },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'f5'], name: 'Ruy Lopez, Schliemann Defense' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'Bc5'], name: 'Ruy Lopez, Cordel Defense' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'Nge7'], name: 'Ruy Lopez, Cozio Defense' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nd4'], name: 'Blackburne Shilling Gambit' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5'], name: 'Two Knights Defense' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4'], name: 'Scotch Game' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Nxd4'], name: 'Scotch Game' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Nc3'], name: 'Three Knights Opening' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Nc3', 'Nf6'], name: 'Four Knights Game' },
  { moves: ['e4', 'e5', 'Nf3', 'Nf6', 'Nxe5'], name: "Petrov's Defense" },
  { moves: ['e4', 'e5', 'Nf3', 'd6', 'd4'], name: 'Philidor Defense' },
  { moves: ['e4', 'e5', 'Nf3', 'f5'], name: 'Latvian Gambit' },
  { moves: ['e4', 'c5', 'c3'], name: 'Sicilian Defense, Alapin Variation' },
  { moves: ['e4', 'c5', 'c3', 'Nf6'], name: 'Sicilian Defense, Alapin Variation' },
  { moves: ['e4', 'c5', 'c3', 'd5'], name: 'Sicilian Defense, Alapin Variation' },
  { moves: ['e4', 'c5', 'd4', 'cxd4'], name: 'Sicilian, Open' },
  { moves: ['e4', 'c5', 'd4', 'cxd4', 'c3'], name: 'Sicilian, Smith-Morra Gambit' },
  { moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4'], name: 'Sicilian, Open' },
  { moves: ['e4', 'c5', 'Nf3', 'Nc6', 'd4', 'cxd4', 'Nxd4'], name: 'Sicilian, Open' },
  { moves: ['e4', 'c5', 'Nf3', 'e6', 'd4', 'cxd4', 'Nxd4'], name: 'Sicilian, Open' },
  { moves: ['e4', 'c5', 'Nf3', 'Nc6', 'Bb5'], name: 'Sicilian, Rossolimo Variation' },
  { moves: ['e4', 'c5', 'Nf3', 'd6', 'Bb5'], name: 'Sicilian, Moscow Variation' },
  { moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'], name: 'Sicilian, Najdorf Variation' },
  { moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'g6'], name: 'Sicilian, Dragon Variation' },
  { moves: ['e4', 'c5', 'Nf3', 'Nc6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'e5'], name: 'Sicilian, Sveshnikov Variation' },
  { moves: ['e4', 'c5', 'Nc3', 'Nc6'], name: 'Sicilian, Closed' },
  { moves: ['e4', 'e6', 'd4'], name: 'French Defense' },
  { moves: ['e4', 'e6', 'd4', 'd5'], name: 'French Defense' },
  { moves: ['e4', 'e6', 'd4', 'd5', 'exd5'], name: 'French Defense, Exchange Variation' },
  { moves: ['e4', 'e6', 'd4', 'd5', 'e5'], name: 'French Defense, Advance Variation' },
  { moves: ['e4', 'e6', 'd4', 'd5', 'Nd2'], name: 'French Defense, Tarrasch Variation' },
  { moves: ['e4', 'e6', 'd4', 'd5', 'Nc3', 'Bb4'], name: 'French Defense, Winawer Variation' },
  { moves: ['e4', 'e6', 'd4', 'd5', 'Nc3', 'Nf6'], name: 'French Defense, Classical Variation' },
  { moves: ['e4', 'c6', 'd4'], name: 'Caro-Kann Defense' },
  { moves: ['e4', 'c6', 'd4', 'd5'], name: 'Caro-Kann Defense' },
  { moves: ['e4', 'c6', 'd4', 'd5', 'e5'], name: 'Caro-Kann Defense, Advance Variation' },
  { moves: ['e4', 'c6', 'd4', 'd5', 'exd5'], name: 'Caro-Kann Defense, Exchange Variation' },
  { moves: ['e4', 'd5', 'exd5'], name: 'Scandinavian Defense' },
  { moves: ['e4', 'd5', 'exd5', 'Qxd5'], name: 'Scandinavian Defense' },
  { moves: ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3'], name: 'Scandinavian Defense' },
  { moves: ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6'], name: 'Pirc Defense' },
  { moves: ['e4', 'Nf6', 'e5'], name: "Alekhine's Defense" },
  { moves: ['e4', 'Nc6'], name: 'Nimzowitsch Defense' },
  { moves: ['d4', 'd5', 'c4', 'e6', 'Nf3'], name: "Queen's Gambit Declined" },
  { moves: ['d4', 'd5', 'c4', 'e6', 'Nc3'], name: "Queen's Gambit Declined" },
  { moves: ['d4', 'd5', 'c4', 'e6', 'Nf3', 'Nf6'], name: "Queen's Gambit Declined" },
  { moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6'], name: "Queen's Gambit Declined" },
  { moves: ['d4', 'd5', 'c4', 'c6', 'Nf3'], name: 'Slav Defense' },
  { moves: ['d4', 'd5', 'c4', 'c6', 'Nc3'], name: 'Slav Defense' },
  { moves: ['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6'], name: 'Slav Defense' },
  { moves: ['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3', 'e6'], name: 'Semi-Slav Defense' },
  { moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'c6'], name: 'Semi-Slav Defense' },
  { moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Nf3', 'c6'], name: 'Semi-Slav Defense' },
  { moves: ['d4', 'd5', 'c4', 'Nc6'], name: 'Chigorin Defense' },
  { moves: ['d4', 'd5', 'c4', 'Nf6'], name: 'Marshall Defense' },
  { moves: ['d4', 'd5', 'c4', 'dxc4', 'Nf3'], name: "Queen's Gambit Accepted" },
  { moves: ['d4', 'd5', 'Bf4'], name: 'London System' },
  { moves: ['d4', 'd5', 'Nf3', 'Nf6', 'Bf4'], name: 'London System' },
  { moves: ['d4', 'd5', 'Nf3', 'Nf6', 'e3'], name: 'Colle System' },
  { moves: ['d4', 'Nf6', 'Bg5'], name: 'Trompowsky Attack' },
  { moves: ['d4', 'Nf6', 'Bf4'], name: 'London System' },
  { moves: ['d4', 'Nf6', 'Nf3', 'g6', 'Bf4'], name: 'London System' },
  { moves: ['d4', 'Nf6', 'c4', 'e6', 'g3'], name: 'Catalan Opening' },
  { moves: ['d4', 'Nf6', 'c4', 'e6', 'Nf3'], name: 'Indian Defense' },
  { moves: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4', 'e3'], name: 'Nimzo-Indian Defense, Rubinstein Variation' },
  { moves: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4', 'Qc2'], name: 'Nimzo-Indian Defense, Classical Variation' },
  { moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5'], name: 'Grünfeld Defense' },
  { moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5', 'cxd5', 'Nxd5'], name: 'Grünfeld Defense' },
  { moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6', 'Nf3'], name: "King's Indian Defense" },
  { moves: ['d4', 'Nf6', 'c4', 'c5'], name: 'Benoni Defense' },
  { moves: ['d4', 'Nf6', 'c4', 'c5', 'd5', 'e6'], name: 'Modern Benoni' },
  { moves: ['d4', 'Nf6', 'c4', 'c5', 'd5', 'b5'], name: 'Benko Gambit' },
  { moves: ['d4', 'Nf6', 'c4', 'e5'], name: 'Budapest Gambit' },
  { moves: ['d4', 'c5'], name: 'Benoni Defense' },
  { moves: ['d4', 'c5', 'd5'], name: 'Benoni Defense' },
  { moves: ['Nf3', 'Nf6'], name: 'Reti Opening' },
  { moves: ['Nf3', 'd5', 'g3'], name: "King's Indian Attack" },
  { moves: ['g3'], name: "King's Indian Attack" },
  { moves: ['g3', 'd5'], name: "King's Indian Attack" },
  { moves: ['b3'], name: 'Nimzo-Larsen Attack' },
  { moves: ['b3', 'd5'], name: 'Nimzo-Larsen Attack' },
  { moves: ['b3', 'Nf6'], name: 'Nimzo-Larsen Attack' },
  { moves: ['f4'], name: "Bird's Opening" },
  { moves: ['f4', 'd5'], name: "Bird's Opening" },
  { moves: ['c4', 'Nf6'], name: 'English Opening' },
  { moves: ['c4', 'e6'], name: 'English Opening' },
  { moves: ['c4', 'Nf6', 'Nc3'], name: 'English Opening' },
  { moves: ['c4', 'Nf6', 'Nf3'], name: 'English Opening' },
  { moves: ['c4', 'Nf6', 'Nc3', 'e6'], name: 'English Opening' },
  { moves: ['c4', 'e5', 'Nc3'], name: 'English Opening, Reversed Sicilian' },
  { moves: ['c4', 'c5', 'Nc3'], name: 'English Opening, Symmetrical' }
];

function openingBook(sanMoves) {
  const list = (Array.isArray(sanMoves) ? sanMoves : []).map(sanKey).filter(Boolean);
  if (!list.length) return { name: '', book: false, plies: 0 };
  let best = null;
  for (const entry of OPENING_BOOK) {
    if (entry.moves.length > list.length) continue;
    if (!entry.moves.every((move, index) => list[index] === move)) continue;
    if (!best || entry.moves.length >= best.moves.length) best = entry;
  }
  if (!best) return { name: 'unknown', book: false, plies: list.length };
  return { name: best.name, book: list.length <= best.moves.length, plies: list.length };
}

function openingBookLabel(sanMoves) {
  const info = openingBook(sanMoves);
  if (!info.name) return '–';
  return info.book ? `${info.name} · book` : `${info.name} · out of book`;
}

// The moves the offline book knows from this position: every line that starts
// with the moves played and has one more move, in book order. Empty when the
// line is out of the book or the book has no continuation.
function openingBookNext(sanMoves, limit = 4) {
  const list = (Array.isArray(sanMoves) ? sanMoves : []).map(sanKey).filter(Boolean);
  const cap = Number.isFinite(limit) ? Math.max(1, Math.round(limit)) : 4;
  const out = [];
  for (const entry of OPENING_BOOK) {
    if (entry.moves.length <= list.length) continue;
    let fits = true;
    for (let i = 0; i < list.length; i += 1) {
      if (entry.moves[i] !== list[i]) { fits = false; break; }
    }
    if (!fits) continue;
    const move = entry.moves[list.length];
    if (move && !out.includes(move)) out.push(move);
    if (out.length >= cap) break;
  }
  return out;
}

// Round 83: the opening as it changes move by move. `openingTrack` walks the
// played SAN list one ply at a time and keeps the longest name that still has
// a line going forward, so the Moves card can label every graded move with
// the opening it belongs to and the review can say on which ply the game
// left the book. A first move no line knows stays `unknown`; nothing is
// guessed.
function openingTrack(sanMoves) {
  const list = (Array.isArray(sanMoves) ? sanMoves : []).map(sanKey).filter(Boolean);
  if (!list.length) return { name: '', book: false, plies: 0, atPly: 0, leftAt: 0 };
  let name = '';
  let atPly = 0;
  let leftAt = 0;
  let book = false;
  for (let i = 1; i <= list.length; i += 1) {
    const prefix = list.slice(0, i);
    // The name at this ply is the longest line the moves played so far match
    // completely: a longer entry that only shares the first move is not this
    // opening yet.
    const info = openingBook(prefix);
    let inBook = false;
    for (const entry of OPENING_BOOK) {
      if (entry.moves.length < i) continue;
      let fits = true;
      for (let j = 0; j < i; j += 1) {
        if (entry.moves[j] !== prefix[j]) { fits = false; break; }
      }
      if (fits) { inBook = true; break; }
    }
    if (!inBook) { leftAt = i; book = false; break; }
    if (info.name && info.name !== 'unknown') { name = info.name; atPly = i; }
    book = true;
  }
  return { name: name || 'unknown', book, plies: list.length, atPly, leftAt };
}

// One short line for the review card: the line name while it is still in the
// book, and the ply where it left otherwise. `–` on no move, `unknown` when
// the very first move is outside every known line.
function openingTrackLabel(sanMoves) {
  const track = openingTrack(sanMoves);
  if (!track.plies) return '–';
  if (track.name === 'unknown') return 'unknown';
  if (track.book) return openingBookLabel(sanMoves);
  return `${track.name} · left book at ply ${track.leftAt}`;
}

// Opening name right after one more move: what the Moves card shows next to
// the grade of that move. Only while the line is still inside the book, an
// empty string past it so old rows do not carry a stale name.
function openingAfterMove(sanMoves) {
  const track = openingTrack(sanMoves);
  if (!track.plies || !track.book || track.name === 'unknown') return '';
  return String(track.name).slice(0, 40);
}

// Hanging pieces are the single most common way a won game turns: a piece left
// where it can be taken for nothing or for less than it is worth. Attackers are
// read straight from the board grid the rules engine already parsed. Pins and
// exchanges are part of the read: a pinned piece cannot defend or attack off its
// pin line, a king cannot take a defended piece, and the loss is the net
// material of the best capture sequence, so x-ray attackers and defenders are
// counted. The line names the material at stake, not the engine's verdict.
const THREAT_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
// A pin is about what stands behind the piece, so the king is worth more than
// any other piece here, not zero.
const PIN_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const THREAT_NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const THREAT_FILES = 'abcdefgh';
const KNIGHT_DELTAS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const SLIDE_RAYS = [
  [1, 0, 'r'], [-1, 0, 'r'], [0, 1, 'r'], [0, -1, 'r'],
  [1, 1, 'b'], [1, -1, 'b'], [-1, 1, 'b'], [-1, -1, 'b']
];

function threatColor(piece) {
  return piece === piece.toUpperCase() ? 'w' : 'b';
}

function threatSquare(file, rank) {
  return `${THREAT_FILES[file]}${rank + 1}`;
}

// Every piece of `byColor` that attacks the target square, with its square.
// No pin or king filter here: this is the raw geometry the other helpers use.
function threatRawAttackers(grid, toFile, toRank, byColor) {
  if (!grid || toFile < 0 || toFile > 7 || toRank < 0 || toRank > 7) return [];
  const at = (file, rank) => (file >= 0 && file < 8 && rank >= 0 && rank < 8 ? grid[rank][file] : null);
  const found = [];
  const add = (file, rank, kind) => {
    found.push({ file, rank, kind, value: THREAT_VALUE[kind], piece: grid[rank][file] });
  };
  // A white pawn sits one rank below the square it attacks; a black pawn one above.
  const pawnRank = toRank + (byColor === 'w' ? -1 : 1);
  for (const file of [toFile - 1, toFile + 1]) {
    const piece = at(file, pawnRank);
    if (piece && threatColor(piece) === byColor && piece.toLowerCase() === 'p') add(file, pawnRank, 'p');
  }
  for (const [df, dr] of KNIGHT_DELTAS) {
    const file = toFile + df;
    const rank = toRank + dr;
    const piece = at(file, rank);
    if (piece && threatColor(piece) === byColor && piece.toLowerCase() === 'n') { add(file, rank, 'n'); break; }
  }
  for (const [df, dr] of SLIDE_RAYS) {
    const diagonal = df !== 0 && dr !== 0;
    let file = toFile + df;
    let rank = toRank + dr;
    while (file >= 0 && file < 8 && rank >= 0 && rank < 8) {
      const piece = grid[rank][file];
      if (piece) {
        const kind = piece.toLowerCase();
        if (threatColor(piece) === byColor && (kind === (diagonal ? 'b' : 'r') || kind === 'q')) add(file, rank, kind);
        break;
      }
      file += df;
      rank += dr;
    }
  }
  let king = false;
  for (let df = -1; df <= 1 && !king; df++) {
    for (let dr = -1; dr <= 1; dr++) {
      if (!df && !dr) continue;
      const file = toFile + df;
      const rank = toRank + dr;
      const piece = at(file, rank);
      if (piece && threatColor(piece) === byColor && piece.toLowerCase() === 'k') { add(file, rank, 'k'); king = true; break; }
    }
  }
  return found.sort((a, b) => a.value - b.value || a.file - b.file || a.rank - b.rank);
}

// Is (file, rank) strictly between a and b on a rank, file or diagonal?
function threatBetween(a, b, file, rank) {
  const df = Math.sign(b.file - a.file);
  const dr = Math.sign(b.rank - a.rank);
  if (!df && !dr) return false;
  const dx = file - a.file;
  const dy = rank - a.rank;
  if (df === 0) return dx === 0 && dy * dr > 0 && Math.abs(dy) < Math.abs(b.rank - a.rank);
  if (dr === 0) return dy === 0 && dx * df > 0 && Math.abs(dx) < Math.abs(b.file - a.file);
  return Math.abs(dx) === Math.abs(dy) && dx * df > 0 && dy * dr > 0 && Math.abs(dx) < Math.abs(b.file - a.file);
}

// Pins on the grid: absolute pins to the king and relative pins to a piece worth
// more than the pinned one. A pinned piece cannot move off the pin line, so it
// cannot defend or attack there. One pin per pinned square; an absolute pin wins.
function threatPins(grid) {
  const pins = new Map();
  if (!grid) return [];
  for (let rank = 0; rank < 8; rank++) {
    for (let file = 0; file < 8; file++) {
      const piece = grid[rank][file];
      if (!piece) continue;
      const kind = piece.toLowerCase();
      if (kind !== 'b' && kind !== 'r' && kind !== 'q') continue;
      const color = threatColor(piece);
      for (const [df, dr, rayKind] of SLIDE_RAYS) {
        if (kind !== 'q' && kind !== rayKind) continue;
        let f = file + df;
        let r = rank + dr;
        while (f >= 0 && f < 8 && r >= 0 && r < 8 && !grid[r][f]) { f += df; r += dr; }
        if (f < 0 || f > 7 || r < 0 || r > 7) continue;
        const front = grid[r][f];
        if (threatColor(front) === color) continue;
        let f2 = f + df;
        let r2 = r + dr;
        while (f2 >= 0 && f2 < 8 && r2 >= 0 && r2 < 8 && !grid[r2][f2]) { f2 += df; r2 += dr; }
        if (f2 < 0 || f2 > 7 || r2 < 0 || r2 > 7) continue;
        const back = grid[r2][f2];
        if (threatColor(back) === color) continue;
        const backKind = back.toLowerCase();
        const absolute = backKind === 'k';
        if (!absolute) {
          const frontKind = front.toLowerCase();
          const defended = threatRawAttackers(grid, f2, r2, threatColor(back)).length > 0;
          if (!(PIN_VALUE[backKind] > PIN_VALUE[frontKind] && (!defended || PIN_VALUE[backKind] > PIN_VALUE[kind]))) continue;
        }
        const key = `${f},${r}`;
        const prev = pins.get(key);
        if (!prev || (absolute && !prev.absolute)) {
          pins.set(key, {
            pinned: { file: f, rank: r },
            pinner: { file, rank },
            target: { file: f2, rank: r2 },
            absolute
          });
        }
      }
    }
  }
  return [...pins.values()];
}

// Attackers that can really take on the target square: a pinned piece only along
// its pin line, and a king only when the square is not defended.
function threatAttackers(grid, toFile, toRank, byColor, pins) {
  const pinMap = new Map();
  for (const pin of pins || []) pinMap.set(`${pin.pinned.file},${pin.pinned.rank}`, pin);
  const out = [];
  for (const attacker of threatRawAttackers(grid, toFile, toRank, byColor)) {
    const pin = pinMap.get(`${attacker.file},${attacker.rank}`);
    if (pin) {
      const onPinner = attacker.file === pin.pinner.file && attacker.rank === pin.pinner.rank;
      if (!onPinner && !threatBetween(pin.pinner, pin.target, toFile, toRank)) continue;
    }
    if (attacker.kind === 'k') {
      const defenders = threatRawAttackers(grid, toFile, toRank, byColor === 'w' ? 'b' : 'w');
      if (defenders.length) continue;
    }
    out.push(attacker);
  }
  return out;
}

// The best net material the side to move can win on this square, by trying each
// capture and the best answer to it. The board gets smaller every ply, so the
// search ends by itself; the depth cap is only a guard.
function threatExchange(grid, toFile, toRank, targetKind, byColor, pins, depth) {
  if (depth <= 0) return { balance: 0, first: null };
  const attackers = threatAttackers(grid, toFile, toRank, byColor, pins);
  if (!attackers.length) return { balance: 0, first: null };
  let best = { balance: 0, first: null };
  for (const attacker of attackers) {
    const next = grid.map((row) => row.slice());
    next[toRank][toFile] = attacker.piece;
    next[attacker.rank][attacker.file] = null;
    const recapture = threatExchange(next, toFile, toRank, attacker.kind, byColor === 'w' ? 'b' : 'w', threatPins(next), depth - 1);
    const balance = THREAT_VALUE[targetKind] - recapture.balance;
    if (balance > best.balance) best = { balance, first: attacker };
  }
  return best;
}

function hangingPieces(fen, side, limit = 6) {
  const state = typeof Chess === 'undefined' || !Chess.parseFen ? null : Chess.parseFen(String(fen || ''));
  if (!state || !state.grid) return [];
  const mine = side === 'b' ? 'b' : 'w';
  const theirs = mine === 'w' ? 'b' : 'w';
  const pins = threatPins(state.grid);
  const pinMap = new Map(pins.map((pin) => [`${pin.pinned.file},${pin.pinned.rank}`, pin]));
  const rows = [];
  for (let rank = 0; rank < 8; rank++) {
    for (let file = 0; file < 8; file++) {
      const piece = state.grid[rank][file];
      if (!piece) continue;
      if (threatColor(piece) !== mine) continue;
      const kind = piece.toLowerCase();
      if (kind === 'k') continue;
      const attackers = threatAttackers(state.grid, file, rank, theirs, pins);
      if (!attackers.length) continue;
      const exchange = threatExchange(state.grid, file, rank, kind, theirs, pins, 8);
      if (exchange.balance <= 0) continue;
      const defenders = threatAttackers(state.grid, file, rank, mine, pins);
      const row = {
        square: threatSquare(file, rank),
        piece: kind,
        name: THREAT_NAME[kind],
        value: THREAT_VALUE[kind],
        loss: exchange.balance,
        defended: defenders.length > 0,
        attacker: THREAT_NAME[(exchange.first || attackers[0]).kind]
      };
      const pin = pinMap.get(`${file},${rank}`);
      if (pin) row.pinned = pin.absolute ? 'king' : THREAT_NAME[state.grid[pin.target.rank][pin.target.file].toLowerCase()];
      rows.push(row);
    }
  }
  rows.sort((a, b) => b.loss - a.loss || b.value - a.value || a.square.localeCompare(b.square));
  const cap = Number.isFinite(limit) ? Math.max(1, Math.round(limit)) : 6;
  return rows.slice(0, cap);
}

// The opponent's best capture on your side of the board: the attacker square
// and the loose piece square, for the dashed threat arrow. Null when nothing
// on your side is loose.
function threatCapture(fen, side) {
  const top = hangingPieces(fen, side, 1)[0];
  if (!top) return null;
  const state = typeof Chess === 'undefined' || !Chess.parseFen ? null : Chess.parseFen(String(fen || ''));
  const sq = state && Chess.parseSquare ? Chess.parseSquare(top.square) : null;
  if (!state || !sq) return null;
  const mine = side === 'b' ? 'b' : 'w';
  const theirs = mine === 'w' ? 'b' : 'w';
  const pins = threatPins(state.grid);
  const exchange = threatExchange(state.grid, sq.file, sq.rank, top.piece, theirs, pins, 8);
  if (!exchange.first) return null;
  return {
    from: threatSquare(exchange.first.file, exchange.first.rank),
    square: top.square,
    name: top.name,
    loss: top.loss
  };
}

// What the opponent threatens in this position, for the threat check card:
// mate in one when they have it, else their best capture on your side of the
// board. `none` when nothing is hanging, `check` when you are in check (not a
// last-look position), null when the FEN cannot be read.
function threatCheck(fen, side) {
  if (typeof Chess === 'undefined') return null;
  const text = String(fen || '').trim();
  if (!text) return null;
  const state = Chess.parseFen(text);
  if (!state) return null;
  const mine = side === 'b' ? 'b' : 'w';
  const theirs = mine === 'w' ? 'b' : 'w';
  if (Chess.isKingInCheck(state.grid, state.turn)) return { kind: 'check' };
  const opp = { ...state, turn: theirs, ep: '-' };
  const replies = Chess.generateLegalMoves(opp);
  for (const reply of replies) {
    const after = reply.nextState;
    if (!Chess.isKingInCheck(after.grid, after.turn)) continue;
    if (Chess.generateLegalMoves(after).length === 0) {
      return {
        kind: 'mate',
        from: Chess.squareName(reply.fromFile, reply.fromRank),
        to: Chess.squareName(reply.toFile, reply.toRank),
        piece: THREAT_NAME[String(reply.piece).toLowerCase()],
        target: 'king',
        loss: 0
      };
    }
  }
  const cap = threatCapture(fen, mine);
  if (!cap) return { kind: 'none' };
  const sq = Chess.parseSquare(cap.from);
  const attacker = state.grid[sq.rank][sq.file];
  return {
    kind: 'capture',
    from: cap.from,
    to: cap.square,
    piece: THREAT_NAME[String(attacker).toLowerCase()],
    target: cap.name,
    loss: cap.loss
  };
}

// Your pieces that are pinned: they cannot move off the line without losing the
// piece behind them. Absolute pins (to the king) come first.
function pinnedPieces(fen, side, limit = 3) {
  const state = typeof Chess === 'undefined' || !Chess.parseFen ? null : Chess.parseFen(String(fen || ''));
  if (!state || !state.grid) return [];
  const mine = side === 'b' ? 'b' : 'w';
  const rows = [];
  for (const pin of threatPins(state.grid)) {
    const piece = state.grid[pin.pinned.rank][pin.pinned.file];
    if (!piece || threatColor(piece) !== mine) continue;
    const kind = piece.toLowerCase();
    const pinner = state.grid[pin.pinner.rank][pin.pinner.file];
    const target = state.grid[pin.target.rank][pin.target.file];
    rows.push({
      square: threatSquare(pin.pinned.file, pin.pinned.rank),
      piece: kind,
      name: THREAT_NAME[kind],
      by: THREAT_NAME[pinner.toLowerCase()],
      target: THREAT_NAME[target.toLowerCase()],
      absolute: pin.absolute
    });
  }
  rows.sort((a, b) => Number(b.absolute) - Number(a.absolute) || THREAT_VALUE[b.piece] - THREAT_VALUE[a.piece] || a.square.localeCompare(b.square));
  const cap = Number.isFinite(limit) ? Math.max(1, Math.round(limit)) : 3;
  return rows.slice(0, cap);
}

function threatSummary(rows) {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) return 'none';
  const shown = list.slice(0, 2).map((row) => `${row.name} ${row.square} (${row.loss})`);
  return list.length > 2 ? `${shown.join(', ')} +${list.length - 2}` : shown.join(', ');
}

function threatPinSummary(rows) {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) return 'none';
  const shown = list.slice(0, 2).map((row) => `${row.name} ${row.square} (to ${row.target})`);
  return list.length > 2 ? `${shown.join(', ')} +${list.length - 2}` : shown.join(', ');
}
