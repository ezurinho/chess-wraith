// ---------------------------------------------------------------------------
// Pace anchor taken from the account's own published games.
//
// The learned baseline only exists after this browser has made a few moves, so
// the first ten moves of every fresh profile are paced by defaults. chess.com
// publishes the clock annotation `%clk` on every move of a finished game, which
// is the account's real think time, not a guess about it: parse the last month,
// take the median of the same time class, and the script starts at the speed
// that player actually plays at.
//
// Chess.com's PGN writer puts a space inside the comment (`{[%clk 0:02:59]}`),
// so the clock is its own token after the move and the braces are glued to it.
// A three-move fragment that exercises the exact shape chess.com writes: the
// clock comment split into two tokens, the black move number carrying the dots.
const SELFTEST_PGN = '1. e4 {[%clk 0:05:00]} 1... e5 {[%clk 0:05:00]} 2. Nf3 {[%clk 0:04:50]} ' +
  '2... Nc6 {[%clk 0:04:50]} 3. Bb5 {[%clk 0:04:40]} 3... a6 {[%clk 0:04:40]} ' +
  '4. Ba4 {[%clk 0:04:30]} 4... Nf6 {[%clk 0:04:30]} 5. O-O {[%clk 0:04:20]}';

// Published pace is half a megabyte of PGN; six hours is plenty for data that
// only changes when the account finishes another game. The retry window is
// longer than the rating one: a throttled archive stays throttled.
const PACEPROFILE_TTL_MS = 6 * 60 * 60 * 1000;
const PACEPROFILE_RETRY_MS = 20 * 60 * 1000;

// A tab with no history yet has to start somewhere. Bullet and blitz are the
// medians measured on chess.com itself (328 games from the public archive);
// rapid is the Lichess cross-check, because the sample had no rapid games.
// Either beats the generic 700-1600 ms window: a rapid player who answers in a
// second is a much louder signal than one who takes five.
const PACE_CLASS_MS = { bullet: 700, blitz: 1600, rapid: 5500 };

function classMedianMs(cls) {
  return Object.prototype.hasOwnProperty.call(PACE_CLASS_MS, cls) ? PACE_CLASS_MS[cls] : null;
}

// The learned sample needs the same split as the published one, and for the
// same reason: a rhythm learned in 1-minute games must not pace a 10-minute
// one. The class is part of the storage key, so a bullet median simply does not
// exist when a rapid game looks for one.
const PACE_SAMPLES_KEY = 'chess-wraith-pace-v1';

function paceSamplesKey(account, cls) {
  return `${PACE_SAMPLES_KEY}:${account || 'anonymous'}:${cls || 'any'}`;
}

// Which number the delay is centred on, and where it came from. The source
// matters as much as the value: the three routes describe very different
// evidence, and the panel was showing - while the moves were paced by a class
// default it never mentioned.
function paceAnchorFor(opts) {
  const o = opts || {};
  const published = Number(o.publishedMs) || 0;
  if (published > 200) return { ms: published, classScoped: true, source: 'acct' };
  const learned = Number(o.learnedMs) || 0;
  if (learned > 200) return { ms: learned, classScoped: false, source: 'learned' };
  const fallback = classMedianMs(o.cls);
  if (fallback) return { ms: fallback, classScoped: true, source: 'class' };
  return { ms: null, classScoped: false, source: 'none' };
}

// A profile read in one time class says nothing about another: a blitz median
// of 1.6 s would pace a 1-minute game 2.3x too slow while the bullet archive is
// still loading. Only the profile whose class matches the clock on the board is
// allowed to anchor the delay or fill the panel.
function paceProfileFor(profile, cls) {
  if (!profile || !cls) return null;
  return profile.cls === cls ? profile : null;
}

// When the profile was measured, in words. The cache lives six hours, and a
// number read at boot looked exactly like one measured five hours ago.
function paceAgeText(at, now) {
  const stamp = Number(at);
  const current = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  if (!Number.isFinite(stamp) || stamp <= 0) return '';
  const minutes = Math.max(0, Math.floor((current - stamp) / 60000));
  let value = -minutes;
  let unit = 'minute';
  if (minutes >= 24 * 60) {
    value = -Math.floor(minutes / (24 * 60));
    unit = 'day';
  } else if (minutes >= 60) {
    value = -Math.floor(minutes / 60);
    unit = 'hour';
  }
  try {
    return new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(value, unit);
  } catch {
    return `${minutes} min ago`;
  }
}

// The cap that throws away a disconnect has to follow the class: 150 s is a
// stall in a 1-minute game and an ordinary think in a 10-minute one, so rapid
// lost its slow moves and the median came out faster than the player.
const PACE_STALL_CAP_S = { bullet: 20, blitz: 90, rapid: 240 };
const PACE_STALL_CAP_DEFAULT_S = 150;

// A game with an increment adds it back on every move, so the raw difference
// between two clocks is think time plus the increment: in a 3+10 game every
// single sample came out 10 s slow. `[TimeControl "180+10"]` says how much.
function incrementFromPgn(pgn) {
  const m = /\[TimeControl\s+"(\d+)(?:\+(\d+))?"/i.exec(pgn || '');
  if (!m) return 0;
  const inc = Number(m[2] || 0);
  return Number.isFinite(inc) && inc > 0 && inc <= 180 ? inc : 0;
}

function parseClockTimes(pgn, side, stallCapS = PACE_STALL_CAP_DEFAULT_S, incrementS = 0) {
  if (typeof pgn !== 'string' || pgn.indexOf('%clk') < 0) return [];
  const times = [];
  const last = { w: null, b: null };
  let turn = null;
  let moveNo = 0;
  // What happened since the last clock: `null` when there was none yet,
  // `'none'` when the clock did not follow a move and `'move'` when it did. A
  // clock with `'move'` belongs to the other side; with `'none'` it is the same
  // move repeated and changes nothing.
  let sinceClock = null;
  for (const token of pgn.replace(/(\[%clk)\s+/g, '$1_').split(/\s+/)) {
    // `1.e4` is the same move as `1. e4`: some writers, and every hand-copied
    // PGN, print the number against the move. Anchoring this at `$` meant the
    // turn was never set for that game, every clock was dropped and the whole
    // archive came back with no pace at all.
    // The number is followed by the move or by the end of the token: `0.3]}`
    // from an `[%eval]`, or `12.5` from any comment, is not a move.
    const num = /^(\d+)\.(\.\.)?(?=[A-Za-z]|$)/.exec(token);
    if (num) {
      moveNo = Number(num[1]);
      turn = num[2] ? 'b' : 'w';
      sinceClock = null;
      continue;
    }
    // `[%clk 0:03:00]` and `[%clk 3:00]`: the second form is minutes and
    // seconds, and it used to be dropped whole because the hour was required.
    const clk = /^\{?\[%clk_(\d+)(?::(\d+))?:(\d+(?:\.\d+)?)\]\}?$/.exec(token);
    if (!clk) {
      // A move starts with a piece or a file, or with castling written with
      // zeros. Comments, annotations and the result do not change the turn;
      // `0.3]}` from an `[%eval]` does not either.
      if (turn && sinceClock !== null && /^(?:[a-hKQRBNO]|0-0)/.test(token)) {
        sinceClock = 'move';
      }
      continue;
    }
    if (!turn) continue;
    // A clock with 60 or more seconds is malformed. Read as 8:75, it looked
    // like 9:15 and added a false think time to the player.
    if (Number(clk[3]) >= 60 || (clk[2] !== undefined && Number(clk[2]) >= 60)) continue;
    // `1. e4 {clk} e5 {clk}` prints one number per pair: the second clock
    // arrives with no new number and was counted as White's time, so the
    // player's average mixed in the opponent's thinking.
    if (sinceClock === 'none') continue;
    if (sinceClock === 'move') turn = turn === 'w' ? 'b' : 'w';
    sinceClock = 'none';
    const minutes = clk[2] === undefined ? clk[1] : clk[2];
    const hours = clk[2] === undefined ? 0 : clk[1];
    const seconds = Number(hours) * 3600 + Number(minutes) * 60 + Number(clk[3]);
    const previous = last[turn];
    last[turn] = seconds;
    // Book moves and the first two moves are not thinking; a premove spends no
    // time at all and would drag the median to zero; a disconnect spends
    // minutes and is not a move either.
    if (previous === null || moveNo <= 3) continue;
    if (side === 'w' || side === 'b') {
      if (turn !== side) continue;
    }
    const used = previous - seconds + incrementS;
    if (used > 0 && used <= stallCapS) times.push(Math.round(used * 1000));
  }
  return times;
}

// Which colour the account had. Without the headers the caller gets both sides,
// which is still a human pace, just half of it somebody else's.
function pgnPlayerSide(pgn, user) {
  const name = normalizeAccountName(user);
  if (!name || typeof pgn !== 'string') return null;
  const white = /\[White\s+"([^"]*)"\]/i.exec(pgn);
  const black = /\[Black\s+"([^"]*)"\]/i.exec(pgn);
  if (!white || !black) return null;
  if (normalizeAccountName(white[1]) === name) return 'w';
  if (normalizeAccountName(black[1]) === name) return 'b';
  return null;
}

function paceFromGames(games, timeClass, user) {
  const list = Array.isArray(games) ? games : [];
  const times = [];
  const buckets = { opening: [], middle: [], end: [] };
  let used = 0;
  // The archive is oldest-first, so the newest games are at the end: the pace
  // that matters is the one the account has now, not a year of drift.
  for (let i = list.length - 1; i >= 0 && used < 40; i--) {
    const game = list[i];
    if (!game || game.rules !== 'chess' || game.time_class !== timeClass || !game.pgn) continue;
    const side = pgnPlayerSide(game.pgn, user);
    const stallCap = PACE_STALL_CAP_S[timeClass] || PACE_STALL_CAP_DEFAULT_S;
    const increment = incrementFromPgn(game.pgn);
    let parsed = parseClockTimes(game.pgn, side, stallCap, increment);
    // No headers, or a PGN from before this account had the name: both sides.
    if (!parsed.length && side) parsed = parseClockTimes(game.pgn, null, stallCap, increment);
    if (!parsed.length) continue;
    parsed.forEach((ms, idx) => {
      times.push(ms);
      // Their own move index, not the ply: the opening is short for both sides.
      (idx < 8 ? buckets.opening : idx < 30 ? buckets.middle : buckets.end).push(ms);
    });
    used += 1;
  }
  // Thirty moves is the floor: below that one quick game moves the median.
  // A phase needs fewer samples than the whole profile: it only refines the
  // baseline, it cannot invent one.
  const phase = (arr) => (arr.length >= 12 ? median(arr) : null);
  // When this account actually plays: the hour histogram and the busiest hour are
  // free from the same read, and a 3 a.m. streak is the loudest pattern left.
  const hours = new Array(24).fill(0);
  for (const game of list) {
    const ts = Number(game && game.end_time);
    if (!Number.isFinite(ts) || ts <= 0) continue;
    if (game.time_class !== timeClass) continue;
    hours[new Date(ts * 1000).getHours()] += 1;
  }
  const peakHour = hours.indexOf(Math.max(...hours));
  return {
    medianMs: times.length >= 30 ? median(times) : null,
    phases: { opening: phase(buckets.opening), middle: phase(buckets.middle), end: phase(buckets.end) },
    samples: times.length,
    games: used,
    session: { hours, peakHour: Math.max(...hours) >= 3 ? peakHour : null }
  };
}

// The first move a player makes is a habit, not a die roll: the same archive
// that carries the clocks carries the PGNs, so the account's repertoire can be
// counted for free. Four first moves at 25% each is not a player; a 1400
// account plays its main first move in most of its games.
// The movetext without headers, comments or variations. A comment can mention
// `1...` or a FEN string, so every rule that looks at the text must look here,
// not at the raw PGN.
function pgnBody(pgn) {
  return pgn
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/;[^\n]*/g, ' ');
}

// Tags can share a line, and a comment must not fake one: remove brace and
// semicolon comments first, then look for the FEN tag in the header text.
function pgnHasFen(pgn) {
  const withoutComments = pgn.replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
  return /\[FEN\s+"/i.test(withoutComments);
}

// One reader for PGN movetext. Headers, comments and variations carry no move;
// a move number is not a move; `e.p.` is a note even when it is glued to the
// capture; and a castle is the same move in three spellings. Both the first-move
// reader and the tree reader consume this, so they cannot disagree about which
// token is a move or where a ply starts.
function pgnMoves(pgn) {
  if (typeof pgn !== 'string') return [];
  return pgnBody(pgn)
    .replace(/e\.p\.?/gi, ' ')
    .replace(/\d+\.(\.\.)?/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => token.replace(/[+#!?]+$/, ''))
    .map((token) => (/^[0Oo]-[0Oo](?:-[0Oo])?$/.test(token)
      ? token.toUpperCase().replace(/0/g, 'O')
      : token))
    .filter((token) => /^[a-hRNBQKO]/.test(token));
}

function firstMoveOf(pgn, side) {
  if (typeof pgn !== 'string') return null;
  const blackStarts = /^\s*1\.\.\./.test(pgnBody(pgn).trim());
  const tokens = pgnMoves(pgn);
  if (tokens.length === 0) return null;
  const index = side === 'b' ? (blackStarts ? 0 : 1) : blackStarts ? 1 : 0;
  return tokens[index] || null;
}

// A reply is not a preference, it is an answer: the same player answers 1.e4
// with e5 93% of the time and 1.d4 with d5 89%, and an average of the two would
// recommend the move he never plays. So the black table is keyed by the white
// move it answers, in UCI because that is what the tracker reads off the board.
function firstMoveUci(san) {
  if (typeof san !== 'string') return null;
  const knight = { Nf3: 'g1f3', Nc3: 'b1c3', Na3: 'b1a3', Nh3: 'g1h3' };
  if (knight[san]) return knight[san];
  const pawn = /^([a-h])([2-4])$/.exec(san);
  return pawn ? `${pawn[1]}2${pawn[1]}${pawn[2]}` : null;
}

// The first move was only the start of it: a repertoire is a tree. The same
// PGNs give what the account plays at every opening ply, keyed by the moves that
// lead there, and the picker follows the deepest node the account has.
const OPENING_PLIES = 8;
const OPENING_MIN_GAMES = 2;

function openingMoves(pgn) {
  return pgnMoves(pgn).map((move) => sanKey(move));
}

// Shares, not counts: the picker compares a candidate's SAN against them.
function repertoireFromGames(games, user) {
  const list = Array.isArray(games) ? games : [];
  const counts = { w: new Map(), b: new Map(), byFirst: new Map(), tree: new Map() };
  let used = 0;
  for (let i = list.length - 1; i >= 0 && used < 60; i--) {
    const game = list[i];
    if (!game || game.rules !== 'chess' || !game.pgn) continue;
    const side = pgnPlayerSide(game.pgn, user);
    if (!side) continue;
    const move = firstMoveOf(game.pgn, side);
    if (!move) continue;
    counts[side].set(move, (counts[side].get(move) || 0) + 1);
    if (side === 'b') {
      const answer = firstMoveUci(firstMoveOf(game.pgn, 'w'));
      if (answer) {
        if (!counts.byFirst.has(answer)) counts.byFirst.set(answer, new Map());
        const bucket = counts.byFirst.get(answer);
        bucket.set(move, (bucket.get(move) || 0) + 1);
      }
    }
    // A game that starts from a FEN has no opening to key on. Both sides of the
    // prefix are kept: the account's move is what to play at the end of it.
    // The FEN header is the only reliable mark: a custom position where White
    // moves first has no `1...` in its movetext, and checking only that form
    // stored the game's third move as a first move under the empty prefix.
    // The header is the real mark; the fallback is the first token of the
    // movetext, never the raw PGN: a comment may mention `1...` or a FEN tag.
    const fromFen = pgnHasFen(game.pgn)
      || /^\s*1\s*\.\s*\.\s*\./.test(pgnBody(game.pgn).trim());
    if (!fromFen) {
      const moves = openingMoves(game.pgn);
      const offset = side === 'w' ? 0 : 1;
      for (let ply = offset; ply < moves.length && ply < OPENING_PLIES; ply += 2) {
        const key = moves.slice(0, ply).join(' ');
        if (!counts.tree.has(key)) counts.tree.set(key, new Map());
        const bucket = counts.tree.get(key);
        bucket.set(moves[ply], (bucket.get(moves[ply]) || 0) + 1);
      }
    }
    used += 1;
  }
  const shares = (bucket) => {
    let total = 0;
    for (const n of bucket.values()) total += n;
    const out = {};
    if (!total) return { shares: {}, games: 0 };
    for (const [move, n] of bucket) out[move] = n / total;
    return { shares: out, games: total };
  };
  const white = shares(counts.w);
  const black = shares(counts.b);
  const blackByFirst = {};
  for (const [first, bucket] of counts.byFirst) {
    // Two games against 1.b3 say nothing about how the account answers 1.b3.
    const parsed = shares(bucket);
    if (parsed.games >= 2) blackByFirst[first] = parsed.shares;
  }
  const tree = {};
  for (const [key, bucket] of counts.tree) {
    const parsed = shares(bucket);
    // One game is an anecdote; two games on the same prefix is a habit.
    if (parsed.games >= OPENING_MIN_GAMES) tree[key] = parsed.shares;
  }
  // Both colours: a repertoire is two habits, and five games is the floor either way.
  return { white: white.shares, black: black.shares, blackByFirst, tree, games: white.games + black.games };
}

// The repertoire node that answers for this exact position. A tree key is the
// whole prefix, so only the exact key describes this move: a shallower key is an
// earlier turn of the same player, and its moves already happened. Walking back
// one ply at a time also crossed to the opponent's keys and, on White's second
// move, to the first-move table, so the book offered SAN that this position
// cannot play and the chooser lost its weights after ply 1. Only the first move
// of each side has a shorter table, and `blackByFirst` supplies Black's reply.
function repertoireTableFor(opening, opts) {
  if (!opening) return null;
  const o = opts || {};
  const prefix = Array.isArray(o.prefix) ? o.prefix : [];
  const played = Number.isFinite(Number(o.played)) ? Number(o.played) : prefix.length;
  const turn = o.turn === 'b' ? 'b' : 'w';
  const usable = (table) => table && typeof table === 'object' && Object.keys(table).length > 0;
  const tree = opening.tree && typeof opening.tree === 'object' ? opening.tree : null;
  // White's first move is the only table that does not depend on the position.
  if (played <= 0) return turn === 'w' && usable(opening.white) ? opening.white : null;
  // Black's reply is keyed by the move it answers. The average over every White
  // first move recommends replies the account never plays against this one.
  if (played === 1) {
    if (turn !== 'b') return null;
    const first = typeof o.firstUci === 'string' ? o.firstUci : '';
    const byFirst = first && opening.blackByFirst ? opening.blackByFirst[first] : null;
    if (usable(byFirst) && Object.keys(byFirst).length >= 2) return byFirst;
    const node = tree ? tree[prefix.slice(0, 1).join(' ')] : null;
    return usable(node) ? node : null;
  }
  // Every later move needs its own node: a prefix of another length is a move
  // that already happened, and its SAN cannot be played from this position.
  const node = tree ? tree[prefix.slice(0, played).join(' ')] : null;
  return usable(node) ? node : null;
}

// One entry per account and time class: a player who alternates bullet and
// blitz would otherwise re-download half a megabyte of PGN on every switch.
function paceProfileKey(timeClass) {
  return `chess-wraith-acct-pace-v1:${currentAccount()}:${timeClass || 'blitz'}`;
}

function readPaceProfile(timeClass) {
  try {
    const cached = JSON.parse(localStorage.getItem(paceProfileKey(timeClass)) || 'null');
    if (!cached || cached.cls !== timeClass) return null;
    const now = Date.now();
    // A failed fetch is written without `at` and must not be mistaken for an
    // empty entry, or the 20 minute backoff never happens and every scan that
    // wants a pace hits the archive again.
    if (Number(cached.retryAt) > 0) return cached.retryAt > now ? { error: cached.error } : null;
    if (!(Number(cached.at) > 0)) return null;
    if (now - Number(cached.at) > PACEPROFILE_TTL_MS) return null;
    return cached;
  } catch {
    return null;
  }
}

function persistPaceProfile(value) {
  try {
    localStorage.setItem(paceProfileKey(value && value.cls), JSON.stringify(value));
  } catch {
    /* private mode: the session keeps the value */
  }
}

function monthPath(offset) {
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1));
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${d.getUTCFullYear()}/${month}`;
}

// One extra request to a public archive, per account and time class, cached for
// six hours. It never runs for an anonymous tab: there is no pace to anchor to.
// The pace profile and the repertoire are two models of one archive. Reading it
// twice is two requests per month for one answer, and the second of those is what
// chess.com answers with a 429. The promise is cached per month, so both models
// await the same read; a failed read is dropped so the next scan can retry.
const archiveReads = new Map();
// A long session must not keep opening moves from the hour it booted: the cache
// lives one pacing refresh, then the archive is read again.
const ARCHIVE_TTL_MS = 15 * 60 * 1000;
function archiveGames(user, offset, force) {
  const key = `${String(user).toLowerCase()}|${monthPath(offset)}`;
  const hit = archiveReads.get(key);
  if (hit && !force && Date.now() - hit.at < ARCHIVE_TTL_MS) return hit.promise;
  const pending = (async () => {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 10000) : null;
    try {
      const response = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(user)}/games/${monthPath(offset)}`, {
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: controller ? controller.signal : undefined
      });
      if (!response || !response.ok) throw new Error(`HTTP ${response ? response.status : 0}`);
      const body = await response.json();
      return body && Array.isArray(body.games) ? body.games : [];
    } finally {
      if (timer) clearTimeout(timer);
    }
  })();
  archiveReads.set(key, { promise: pending, at: Date.now() });
  pending.catch(() => {
    const cur = archiveReads.get(key);
    if (cur && cur.promise === pending) archiveReads.delete(key);
  });
  return pending;
}

function forgetArchive(user) {
  const prefix = `${String(user).toLowerCase()}|`;
  for (const key of Array.from(archiveReads.keys())) if (key.startsWith(prefix)) archiveReads.delete(key);
}
async function syncPaceProfile(force) {
  const user = currentAccount();
  if (!user || user === 'anonymous') return null;
  if (!state.clockPeak && !state.clockSeconds) return null;
  const timeClass = timeClassFromSeconds(state.clockPeak || state.clockSeconds);
  if (!timeClass) return null;
  // A second click while the first request is in flight would download the same
  // archive twice; the caller waits for the panel repaint instead.
  if (state.pacePending) return state.paceProfile || null;
  const cached = readPaceProfile(timeClass);
  if (cached && !force && !cached.error) {
    state.paceProfile = cached;
    return cached;
  }
  if (cached && cached.error && !force) {
    state.paceError = String(cached.error);
    return null;
  }
  state.pacePending = true;
  state.paceError = '';
  try {
    let profile = null;
    let rawGames = [];
    if (force) forgetArchive(user);
    for (const offset of [0, 1]) {
      const games = await archiveGames(user, offset, force);
      // The current month is the freshest repertoire; a previous one only fills in
      // when this month has no finished class games yet.
      if (rawGames.length === 0) rawGames = games;
      const parsed = paceFromGames(games, timeClass, user);
      if (parsed.medianMs) { profile = parsed; break; }
    }
    if (!profile) throw new Error('no games');
    profile.cls = timeClass;
    profile.opening = repertoireFromGames(rawGames, user);
    profile.at = Date.now();
    state.paceProfile = profile;
    persistPaceProfile(profile);
  } catch (error) {
    state.paceError = String((error && error.message) || error).slice(0, 40);
    persistPaceProfile({ cls: timeClass, retryAt: Date.now() + PACEPROFILE_RETRY_MS, error: state.paceError });
  } finally {
    state.pacePending = false;
  }
  refreshPanel();
  return state.paceProfile || null;
}
// Bot games and the analysis board have no clock, so there is no time class to
// key a pace on — but a repertoire needs none. The same archive, read for the
// first moves only, once per account and six hours, so the openings work where
// the clocks do not.
function repertoireKey() {
  return `chess-wraith-repertoire-v1:${currentAccount()}`;
}

function readRepertoire() {
  try {
    const cached = JSON.parse(localStorage.getItem(repertoireKey()) || 'null');
    if (!cached) return null;
    const now = Date.now();
    if (Number(cached.retryAt) > 0) return cached.retryAt > now ? cached : null;
    if (!(Number(cached.at) > 0)) return null;
    if (now - Number(cached.at) > PACEPROFILE_TTL_MS) return null;
    return cached;
  } catch {
    return null;
  }
}

async function syncRepertoire(force) {
  const user = currentAccount();
  if (!user || user === 'anonymous') return null;
  if (state.repertoirePending) return state.repertoire || null;
  const cached = readRepertoire();
  if (cached && !force) {
    if (cached.retryAt) return null;
    if (cached.opening) {
      state.repertoire = cached.opening;
      return cached.opening;
    }
    return null;
  }
  state.repertoirePending = true;
  try {
    let opening = null;
    if (force) forgetArchive(user);
    for (const offset of [0, 1]) {
      const parsed = repertoireFromGames(await archiveGames(user, offset, force), user);
      if (parsed.games >= 5) { opening = parsed; break; }
    }
    if (!opening) throw new Error('no games');
    state.repertoire = opening;
    try {
      localStorage.setItem(repertoireKey(), JSON.stringify({ opening, at: Date.now() }));
    } catch {
      /* private mode: the session keeps the value */
    }
  } catch (error) {
    try {
      localStorage.setItem(repertoireKey(), JSON.stringify({ retryAt: Date.now() + PACEPROFILE_RETRY_MS, error: String((error && error.message) || error).slice(0, 40) }));
    } catch {
      /* private mode */
    }
  } finally {
    state.repertoirePending = false;
  }
  refreshPanel();
  return state.repertoire || null;
}