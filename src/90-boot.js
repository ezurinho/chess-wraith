// Orchestrator: read the board, ask the engine, wait like a human, play, verify.

const OPENING_KEY = 'chess-wraith-openings-v1';
// The account's published rating and the slack it has earned so far are part of
// the same per-account fingerprint as its pace and its openings.
const RATING_KEY = 'chess-wraith-rating-v1';
const GUARD_KEY = 'chess-wraith-guard-v1';
const RATING_TTL_MS = 6 * 60 * 60 * 1000;
const RATING_RETRY_MS = 15 * 60 * 1000;

// One board per browser: the lease is renewed every few seconds, so a closed
// tab hands the wheel over instead of blocking it forever.
const TAB_KEY = 'chess-wraith-tab-v1';
const HISTORY_KEY = 'chess-wraith-history-v1';
const SESSION_KEY = 'chess-wraith-session-v1';
const TODAY_KEY = 'chess-wraith-today-v1';
const TAB_TTL_MS = 9000;
const TAB_ID = Math.random().toString(36).slice(2) + Date.now().toString(36);
// A move landing while a hand is on the board is the one case where the script
// must yield: playing over someone who just grabbed a piece looks exactly like
// what it is.
const TOUCH_GUARD_MS = 2000;

// The boot pass reads settings as early as it can, but the navbar can paint
// after that, and chess.com swaps accounts inside one tab. A late name must not
// leave the whole session on the anonymous settings set.
function adoptAccountSettings(user) {
  const name = normalizeAccountName(user || currentAccount());
  if (!name || name === 'anonymous' || name === state.settingsAccount) return false;
  const adopted = loadSettings(name);
  Object.assign(cfg, adopted);
  // A second account can carry an old "alwaysAuto: false"; AUTO still wins.
  enforceAuto();
  // A hard stop belongs to the account that hit it. Switching to a stopped
  // account must not inherit the running tab's AUTO.
  if (cfg.sessionStopped) {
    state.autoPlay = false;
    state.warn = cfg.sessionStopReason || 'stopped: session limit';
  }
  state.settingsAccount = name;
  // A name learned late also unlocks the published pace and the repertoire.
  if (state.clockPeak || state.clockSeconds) syncPaceProfile();
  syncRepertoire();
  // The history is per account too: another login must not inherit the night.
  state.events = readHistory();
  // The last game's card is per account as well: the numbers belong to a player.
  state.lastReport = readReport(name);
  state.reportHistory = readReportHistory(name);
  // The probe count belongs to the account it was counted for; the report would
  // otherwise add one login's probes to another's repertoire line.
  state.probes = 0;
  state.probeLine = null;
  state.probedKey = '';
  // A scout belongs to the account it was cached for; the next scan reads the
  // rival again under the new account's key.
  state.scout = null;
  state.scoutFor = '';
  state.scoutError = '';
  resumeSessionState();
  // The day record is per account as well: a different login starts its own.
  state.today = readToday();
  refreshPanel();
  return true;
}

function paceKey() {
  return paceSamplesKey(currentAccount(), timeClassFromSeconds(state.clockPeak || state.clockSeconds));
}

function ratingKey() {
  return `${RATING_KEY}:${currentAccount()}`;
}

function historyKey() {
  return `${HISTORY_KEY}:${state.settingsAccount || currentAccount()}`;
}

function readHistory() {
  try {
    const raw = localStorage.getItem(historyKey());
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.text === 'string' && item.text.trim())
      .slice(-5)
      .map((item) => ({ at: Number(item.at) || 0, text: item.text.slice(0, 120) }));
  } catch (error) {
    return [];
  }
}

function saveHistory() {
  try {
    if (!state.events.length) localStorage.removeItem(historyKey());
    else localStorage.setItem(historyKey(), JSON.stringify(state.events.slice(-5)));
  } catch (error) {
    /* storage full or blocked: the panel still shows this session */
  }
}

function sessionKey() {
  return `${SESSION_KEY}:${state.settingsAccount || currentAccount()}`;
}

function readSession() {
  try {
    const raw = localStorage.getItem(sessionKey());
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    return null;
  }
}

function saveSession() {
  try {
    localStorage.setItem(sessionKey(), JSON.stringify({
      startedAt: state.sessionStart,
      games: state.gamesPlayed,
      results: state.results,
      // A reload with the game still on screen must not score it again.
      resultGame: state.resultGame,
      resultText: state.resultText
    }));
  } catch (error) {
    /* storage blocked: the limit still holds for this tab */
  }
}

function todayKey() {
  return `${TODAY_KEY}:${state.settingsAccount || currentAccount()}`;
}

function readToday() {
  try {
    const raw = localStorage.getItem(todayKey());
    return normalizeDay(raw ? JSON.parse(raw) : null, Date.now());
  } catch (error) {
    return emptyDay(localDayKey(Date.now()));
  }
}

function saveToday() {
  try {
    localStorage.setItem(todayKey(), JSON.stringify(state.today));
  } catch (error) {
    /* storage blocked: the count still holds for this tab */
  }
}

// One call per finished game, next to the session tally it extends.
function bumpToday(result) {
  state.today = addDayResult(state.today, result, Date.now());
  saveToday();
  return state.today;
}

function clearSession() {
  try {
    localStorage.removeItem(sessionKey());
  } catch (error) {
    /* nothing to clear */
  }
}

// Called once, after a late account name has been adopted: the key is per
// account and must not be read before the name is known.
function resumeSessionState() {
  // A hard cap is a stop, not a reloadable run. Clear the half-run on disk so a
  // later reload cannot turn it back into a session.
  if (cfg.sessionStopped) {
    clearSession();
    return;
  }
  if (!cfg.autoPlayOnLoad && !cfg.alwaysAuto) {
    clearSession();
    return;
  }
  const stored = readSession();
  const next = resumeSession(stored, Date.now(), cfg.sessionMaxMs);
  state.sessionStart = next.startedAt;
  state.gamesPlayed = Math.max(state.gamesPlayed, next.games);
  // Adopting a late account name runs this a second time: a stored session that
  // is not resumed (or a fresh one) must not wipe a score already counted here.
  if (next.resumed) state.results = next.results;
  if (next.resumed) state.resultGame = Math.max(state.resultGame, Number(next.resultGame) || 0);
  if (next.resumed) state.resultText = String((stored && stored.resultText) || '');
  if (next.resumed) noteEvent(`resumed: ${next.games} games, ${Math.round((Date.now() - next.startedAt) / 60000)} min`);
  saveSession();
}

function guardKey() {
  return `${GUARD_KEY}:${currentAccount()}`;
}

const cfg = loadSettings(currentAccount());
// AUTO is an invariant, not a setting: no stored preference and no account switch
// may leave the script waiting for a click. AFK (hidden play and keep-alive) stays
// a separate preference, exactly like nitro-wraith's AFK switch.
function enforceAuto() {
  cfg.alwaysAuto = true;
  cfg.autoPlayOnLoad = true;
  cfg.autoNext = true;
  // Stop kills AFK for this tab, but the next load re-arms AUTO, so AFK comes
  // back with it. A chip press clears the marker first: that one is a choice.
  if (cfg.afkStopped) {
    cfg.afkKeepAlive = true;
    cfg.pauseWhenHidden = false;
    cfg.afkStopped = false;
  }
}
const autoPinned = cfg.alwaysAuto !== true || cfg.autoPlayOnLoad !== true || cfg.autoNext !== true;
enforceAuto();
if (settingsNeedsSave || autoPinned) saveSettings(cfg);
const engine = new WraithEngine();
const tracker = new Chess.ChessStateTracker();

const state = {
  boardEl: null,
  snapshot: null,
  prevSnapshot: null,
  analysis: null,
  autoPlay: Boolean(cfg.autoPlayOnLoad) && !cfg.sessionStopped,
  thinking: false,
  analyzedFen: null,
  autoMovedFen: null,
  autoTimer: null,
  top1Streak: 0,
  oppCpLosses: [],
  oppEloEstimate: null,
  lossRecordedFen: null,
  myCpLosses: [],
  myAcpl: 0,
  // Lichess-style accuracy samples for this game, one per measured move.
  // Missing pairs stay out: a move without a before/after eval is not a zero.
  myAccuracy: [],
  oppAccuracy: [],
  // Every move of this game that really landed, oldest first, with the SAN and
  // the centipawns it cost: the Moves card grades the whole game live.
  moveLog: [],
  // The best position this game reached on the account's own turn, in
  // centipawns from its side. Null until the engine scores one; the report
  // keeps it so a lead thrown away shows up in Stats as a blown win.
  peakLead: null,
  // An improvised move has no line to measure against; its loss is read from the
  // eval of the position after it, when that analysis arrives.
  improvisedPicks: 0,
  // The card after the last finished game; read back per account on boot.
  lastReport: null,
  // The last PGN written automatically: { name, at }. Null until one lands.
  pgnAuto: null,
  // The last twenty games, oldest first. The Stats tab reads this, not the card.
  reportHistory: [],
  effectiveElo: null,
  warn: cfg.sessionStopped ? (cfg.sessionStopReason || 'stopped: session limit') : '',
  clockSeconds: null,
  opponentRating: null,
  // The rival's username from the player row and the public games read for it.
  opponentName: null,
  scout: null,
  scoutFor: '',
  scoutPending: false,
  scoutError: '',
  boardRating: null,
  gameOverSeen: false,
  gameOverTries: 0,
  results: { win: 0, loss: 0, draw: 0 },
  // Consecutive losses, across games: a win or a draw clears it. The tilt
  // guard reads it when a game is scored.
  lossStreak: 0,
  resultGame: 0,
  // The dialog text that produced the scored result: a reload shows the same
  // dialog and must not count it twice, while a different dialog is a new game.
  resultText: '',
  rematchTried: false,
  rematchTimer: null,
  // Wall-clock moment the pending next-game timer fires (0 = no timer).
  nextGameAt: 0,
  rematchAttempts: 0,
  rematchTriedTexts: [],
  rematchMisses: 0,
  // Which rung of the cooldown ladder the current game is on.
  rematchRounds: 0,
  keepAlive: 'off',
  lastMyMoveAt: 0,
  lastDelayMs: 0,
  // Own move delays, newest last: the self-audit reads a shape, not one move.
  delayHistory: [],
  lastSearchMs: 0,
  searchStartAt: 0,
  tempoSamples: [],
  boardTouchAt: 0,
  defers: 0,
  sessionStart: Date.now(),
  gamesPlayed: 1,
  today: emptyDay(localDayKey(Date.now())),
  slackBoost: 0,
  events: readHistory(),
  // Which account the loaded settings belong to; see adoptAccountSettings().
  settingsAccount: '',
  paceProfile: null,
  pacePending: false,
  paceError: '',
  // The same archive, read for openings only: a bot game has no clock to key a
  // time class on, but it still deserves the account's repertoire.
  repertoire: null,
  repertoirePending: false,
  // One restricted search per position for the move the account plays when the
  // wider search never offered it.
  probedKey: '',
  probeLine: null,
  probeSpentMs: 0,
  // One deeper look per critical position: the fen that already had it, and how
  // many times this session the second search changed the plan.
  refinedKey: '',
  refines: 0,
  // How many times a restricted search has been asked this session: the only
  // Learned from this account's games, then carried across reloads.
  accountRatings: null,
  accountGames: null,
  ratingAt: 0,
  ratingGames: 0,
  formOffset: 0,
  ratingError: '',
  ratingPending: false,
  ratingClass: 'blitz',
  eloSource: 'target',
  clockPeak: 0,
  passiveTab: false,
  // A copy confirmation stays in the footer for a few seconds even when the
  // engine is offline and keeps re-announcing its retry countdown: the copy
  // is the direct result of the click and must not be replaced by noise.
  copyNotice: '',
  copyNoticeUntil: 0,
  throttled: false,
  lastScanAt: 0,
  lastTickAt: 0,
  autoMovedGrid: null,
  // A click that did not land, and a move that showed up on our turn without us:
  // both are counted before the session stops, because one bad scan is not a
  // reason to end the night.
  moveMisses: 0,
  foreignHits: 0,
  foreignFen: null,
  updateLatest: '',
  updateManifest: null,
  updateVerified: false,
  updateDigest: '',
  updateUrl: '',
  updateAt: 0,
  updateError: '',
  updateVerifyError: '',
  updateNotes: '',
  updateChecking: false
};

// Diagnostic FEN for the panel/debug API only; the real analysis path uses the
// tracker, which reconstructs turn, en passant and castling rights.
function buildSnapshotFen(scan) {
  const turn = scan.activeClockTurn || (scan.flipped ? 'b' : 'w');
  return `${Chess.gridToPlacement(scan.grid)} ${turn} - - 0 1`;
}

// Report the same FEN the button copies: the board read alone knows the
// placement, while the tracker also knows castling, ep and the counters.
function boardReport() {
  const scan = scanBoard(mySide(state.snapshot ? state.snapshot.flipped : false));
  if (!scan || !scan.valid) return { valid: false };
  const placement = Chess.gridToPlacement(scan.grid);
  const fen = state.snapshot && state.snapshot.placement === placement ? state.snapshot.fen : buildSnapshotFen(scan);
  return { valid: true, flipped: scan.flipped, placement, fen };
}

function mySide(flipped) {
  if (cfg.sideOverride === 'w' || cfg.sideOverride === 'b') return cfg.sideOverride;
  return flipped ? 'b' : 'w';
}

function plyOf(snap) {
  if (!snap) return 16;
  if (Number.isFinite(snap.plyCount)) return snap.plyCount;
  if (Number.isFinite(snap.fullmove)) return (snap.fullmove - 1) * 2 + (snap.turn === 'b' ? 1 : 0);
  return 16;
}

function accountRatingNow() {
  state.ratingClass = timeClassFromSeconds(state.clockPeak || state.clockSeconds);
  return pickRating(state.accountRatings, state.ratingClass);
}

// The number the engine is aimed at. A provisional rating is shrunk towards the
// prior, because twenty games is not the player and two games is not a rating.
function anchoredRating() {
  const raw = accountRatingNow();
  // No public profile rating for this time class (or the endpoint is cold):
  // your own player row states it on the page, and that number is exact for
  // the game being played, so it is a better anchor than a 1500 default.
  if (!raw) return state.boardRating || raw;
  const games = state.accountGames ? state.accountGames[state.ratingClass] : null;
  if (!games) return raw;
  return settledRating(raw, games, Number(cfg.targetElo) > 0 ? cfg.targetElo : RATING_PRIOR_ELO);
}

function provisionalRating() {
  const games = state.accountGames ? state.accountGames[state.ratingClass] : null;
  return Boolean(games && games < 20);
}

function resolveElo() {
  const account = anchoredRating();
  // Form is per game, keyed by the account and the game number: the same night
  // asks for the same strength on the same game, and the next one differs.
  const form = account ? formOffset(`${currentAccount()}:${state.gamesPlayed}`, 30) : 0;
  const elo = effectiveElo(cfg, {
    accountElo: account,
    oppElo: state.opponentRating || state.oppEloEstimate,
    form
  });
  state.effectiveElo = elo;
  state.formOffset = form;
  state.eloSource = account
    ? (accountRatingNow() ? 'account' : 'board')
    : Number(cfg.targetElo) > 0
      ? 'target'
      : 'default';
  return elo;
}

// The public ratings endpoint is static data about a public profile; nothing
// about the game leaves the tab. Cached for six hours, per account. chess.com's
// own docs say serial requests are never rate limited but a blocked or throttled
// answer is possible (429), so a failure also stores a retry time: reloading the
// tab must not turn one bad minute into a request per page load.
async function syncAccountRatings(force) {
  const user = currentAccount();
  if (user !== 'anonymous') adoptAccountSettings(user);
  try {
    const cached = JSON.parse(localStorage.getItem(ratingKey()) || '{}');
    const fresh = cached && cached.ratings && Date.now() - Number(cached.at || 0) < RATING_TTL_MS;
    if (cached && cached.ratings && !fresh) {
      state.accountRatings = cached.ratings;
      state.accountGames = cached.games || null;
    }
    if (fresh) {
      state.accountRatings = cached.ratings;
      state.accountGames = cached.games || null;
      state.ratingAt = Number(cached.at) || 0;
      state.ratingError = '';
      resolveElo();
      refreshPanel();
      return state.accountRatings;
    }
    if (cached && cached.retryAt && Number(cached.retryAt) > Date.now() && !force) {
      state.ratingError = String(cached.error || 'throttled');
      resolveElo();
      refreshPanel();
      return state.accountRatings;
    }
  } catch {
    /* a broken cache is just a cache miss */
  }
  if (user === 'anonymous') return null;
  if (state.ratingPending) return state.accountRatings;
  state.ratingPending = true;
  try {
    const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined;
    const response = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(user)}/stats`, {
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal
    });
    if (!response || !response.ok) throw new Error(`HTTP ${response ? response.status : 0}`);
    const payload = await response.json();
    const ratings = normalizeRatings(payload);
    if (!ratings) throw new Error('no ratings');
    state.accountRatings = ratings;
    state.accountGames = normalizeGameCounts(payload);
    state.ratingAt = Date.now();
    state.ratingGames = state.gamesPlayed;
    state.ratingError = '';
    persistRating({ at: state.ratingAt, ratings, games: state.accountGames });
  } catch (error) {
    state.ratingError = String((error && error.message) || error).slice(0, 40);
    // Fifteen minutes is long enough to stop a reload loop and short enough
    // that a warm start the same evening still gets the real number.
    persistRating({ retryAt: Date.now() + RATING_RETRY_MS, error: state.ratingError });
  } finally {
    state.ratingPending = false;
  }
  resolveElo();
  refreshPanel();
  return state.accountRatings;
}

function persistRating(value) {
  try {
    localStorage.setItem(ratingKey(), JSON.stringify(value));
  } catch {
    /* private mode: the session keeps the value */
  }
}

function readGuard() {
  try {
    const raw = JSON.parse(localStorage.getItem(guardKey()) || '{}');
    return clampInt(raw.boost, 0, 160, 0);
  } catch {
    return 0;
  }
}

function saveGuard() {
  try {
    localStorage.setItem(guardKey(), JSON.stringify({ boost: state.slackBoost, at: Date.now() }));
  } catch {
    /* storage can be blocked; the guard still works in this tab */
  }
}

// --- opening variety -------------------------------------------------------
// Always the same first move is a pattern that has nothing to do with move
// choice, and it is the easiest one to spot across games.
function readOpenings() {
  try {
    const raw = JSON.parse(localStorage.getItem(`${OPENING_KEY}:${currentAccount()}`) || '[]');
    return Array.isArray(raw) ? raw.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function recordOpening(uci, ply) {
  if (!uci || ply > 2) return;
  const list = readOpenings();
  list.push(uci);
  while (list.length > 12) list.shift();
  try {
    localStorage.setItem(`${OPENING_KEY}:${currentAccount()}`, JSON.stringify(list));
  } catch {
    /* storage can be blocked; variety is a bonus, not a requirement */
  }
}

// This account's usual think time, learned from its own moves. Null until there
// is enough history to mean something.
function readPaceSamples() {
  try {
    const raw = JSON.parse(localStorage.getItem(paceKey()) || '[]');
    return Array.isArray(raw) ? raw.filter((n) => Number.isFinite(n) && n > 0) : [];
  } catch {
    return [];
  }
}

// The account's published median wins over the learned one: the learned sample
// starts empty on a new browser, and the first ten moves of a fresh profile are
// exactly where a bot-looking rhythm would show.
// `ply` lets a phase answer first: the account's own opening is faster than its
// middlegame, and one median for both is a rhythm nobody has.
function paceBaseline(ply) {
  const profile = paceProfileFor(state.paceProfile,
    timeClassFromSeconds(state.clockPeak || state.clockSeconds));
  const phases = profile && profile.phases;
  if (phases && Number.isFinite(ply)) {
    const own = Number(ply < 16 ? phases.opening : ply < 60 ? phases.middle : phases.end);
    if (Number.isFinite(own) && own > 200) return own;
  }
  const published = profile && Number(profile.medianMs);
  if (Number.isFinite(published) && published > 200) return published;
  const samples = readPaceSamples();
  return samples.length >= 6 ? median(samples) : null;
}

// What the delay should be centred on: the account's published median for this
// class, the median this browser has learned, or the class default for a profile
// that has neither. The first and third are already class-specific numbers.
function paceAnchor() {
  const cls = timeClassFromSeconds(state.clockPeak || state.clockSeconds);
  const profile = paceProfileFor(state.paceProfile, cls);
  return paceAnchorFor({
    publishedMs: Number(profile && profile.medianMs) || 0,
    learnedMs: paceBaseline(plyOf(state.snapshot)),
    cls
  });
}

function recordPace(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return;
  try {
    localStorage.setItem(paceKey(), JSON.stringify(pushBounded(readPaceSamples(), ms, 40)));
  } catch {
    /* storage can be blocked; the baseline is an optimization, not a rule */
  }
}

// The repertoire the pace archive already contains: the first-move shares for
// the side this account is playing. Nothing extra is fetched for it.
function openingFor() {
  const fromPace = state.paceProfile && state.paceProfile.opening;
  if (fromPace && Number(fromPace.games) >= 5) return fromPace;
  return state.repertoire && Number(state.repertoire.games) >= 5 ? state.repertoire : null;
}

// The moves already played, as SAN from the start position: the tree is keyed by
// what was played, and the tracker only has UCI. The review tracker reads more
// plies than the repertoire tree so it can name where a game left the book.
const OPENING_TRACK_PLIES = 24;
function openingPrefix(snap, limit = OPENING_PLIES) {
  const uci = snap && Array.isArray(snap.uciMoves) ? snap.uciMoves.slice(0, limit) : [];
  if (!uci.length || typeof Chess === 'undefined' || !Chess.pvToSan) return [];
  const start = Chess.START_FEN || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  return (Chess.pvToSan(start, uci) || []).map(sanKey);
}

// The opening right after the move that is about to be graded: the played
// moves plus this one, as SAN. Empty once the line is out of the book.
function openingAfter(snap, move) {
  if (!snap || typeof Chess === 'undefined' || !Chess.pvToSan) return '';
  const played = Array.isArray(snap.uciMoves) ? snap.uciMoves : [];
  const start = Chess.START_FEN || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const line = Chess.pvToSan(start, played.concat([move]));
  return openingAfterMove(line || []);
}

function openingShares() {
  const opening = openingFor();
  if (!opening) return null;
  const snap = state.snapshot;
  if (!snap) return null;
  const moves = Array.isArray(snap.uciMoves) ? snap.uciMoves : [];
  const played = moves.length;
  // Past the tree the engine has the position; an opening table would be wrong.
  if (played >= OPENING_PLIES) return null;
  return repertoireTableFor(opening, {
    turn: snap.turn,
    played,
    firstUci: moves[0] || null,
    prefix: openingPrefix(snap)
  });
}

// The two moves this account actually plays, for the report: a repertoire that
// cannot be read is a claim that cannot be checked.
function openingTop(table) {
  const rows = Object.entries(table || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([move, share]) => `${move} ${Math.round(share * 100)}%`);
  return rows.length ? rows.join(' · ') : 'none';
}

// UCI to the two characters a report can read: the first move is a pawn push or
// a knight, and the source square is always the home rank.
function firstMoveSan(uci) {
  const match = /^([a-h])([1-8])([a-h][1-8])$/.exec(uci || '');
  if (!match) return String(uci || '?');
  return match[2] === '1' ? `N${match[3]}` : match[3];
}

// Two answers, not one average: what the account does against each first move.
function openingByFirstTop(opening) {
  const rows = Object.entries((opening && opening.blackByFirst) || {})
    .map(([first, table]) => {
      const best = Object.entries(table || {}).sort((a, b) => b[1] - a[1])[0];
      return best ? `${firstMoveSan(first)} ${best[0]} ${Math.round(best[1] * 100)}%` : null;
    })
    .filter(Boolean)
    .slice(0, 3);
  return rows.length ? rows.join(' · ') : openingTop(opening && opening.black);
}

function repeatedOpening(uci, ply) {
  if (!uci || ply > 2) return null;
  const recent = readOpenings().slice(-6);
  const count = recent.filter((x) => x === uci).length;
  return count >= 2 ? uci : null;
}

// chess.com's own write-up lists "global scope audits" among the things they
// look for in cheat clients. A script that names itself on `window` for every
// visitor is a free fingerprint, so the debug API is opt-in.
function debugEnabled() {
  try {
    if (/[?&]cw=1(&|$)/.test(location.search)) return true;
    return localStorage.getItem('chess-wraith-debug') === '1';
  } catch {
    return false;
  }
}

// The release API answers with JSON. The tag it names is the live version; the
// body becomes the short changelog line. A body is never read as a version.
async function readRelease() {
  const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined;
  const response = await fetch(UPDATE_API_URL, {
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal
  });
  if (!response || !response.ok) throw new Error(`HTTP ${response ? response.status : 0}`);
  const text = await response.text();
  const version = parseReleaseTag(text);
  if (!version) throw new Error('release tag missing');
  let notes = '';
  let digest = '';
  try {
    const parsed = JSON.parse(text);
    notes = shortenReleaseNote(parsed.body);
    digest = releaseAssetDigest(parsed, 'chess-wraith.user.js');
  } catch {
    // A body that does not parse is no note; the tag already answered.
  }
  // The download link is the asset GitHub actually published for this release.
  // A release with no matching asset keeps url empty and the caller falls back
  // to the raw tag path.
  const url = releaseAssetUrl(text, UPDATE_REPO, 'chess-wraith.user.js');
  return { version, notes, url, digest };
}

// When the API is rate limited (60 requests an hour per IP without a token) the
// manifest still names the version, but the release body is gone. CHANGELOG.md
// at the release tag gives the same one-line note with no rate limit; main is
// the fallback for a tag that has no changelog file.
const UPDATE_CHANGELOG_URL = `https://raw.githubusercontent.com/${UPDATE_REPO}/main/CHANGELOG.md`;
async function readChangelogNote(version) {
  const urls = [
    `${UPDATE_RAW_TAG_URL}${version}/CHANGELOG.md`,
    `${UPDATE_CHANGELOG_URL}?t=${Date.now()}`
  ];
  for (const url of urls) {
    try {
      const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined;
      const response = await fetch(url, {
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal
      });
      if (!response || !response.ok) continue;
      const note = changelogNoteFor(await response.text(), version);
      if (note) return note;
    } catch {
      /* try the next source */
    }
  }
  return '';
}

// The manifest carries the artifact's size and SHA-256 as well as its version.
// Raw main updates with the release commit; the CDN alias is the fallback. A
// malformed or empty manifest is no proof at all, never "probably fine".
async function readManifestAt(url) {
  const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined;
  const response = await fetch(url, {
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal
  });
  if (!response || !response.ok) throw new Error(`HTTP ${response ? response.status : 0}`);
  const manifest = parseUpdateManifest(await response.text());
  if (!manifest) throw new Error('invalid manifest');
  return manifest;
}

// The manifest at the release tag is the proof for that exact tag. Main can be
// one commit ahead of the latest release, and a CDN alias can lag behind it;
// raw GitHub at the tag is immutable and sends CORS. A tag with no matching
// manifest is not a release, so the caller skips that version.
async function readTagManifest(version) {
  const raw = `${UPDATE_RAW_TAG_URL}${version}/update.json`;
  try {
    const manifest = await readManifestAt(`${raw}?t=${Date.now()}`);
    if (manifest.version === version) return manifest;
  } catch {
    /* try the CDN tag */
  }
  const manifest = await readManifestAt(`${UPDATE_CDN_TAG_URL}${version}/update.json`);
  if (manifest.version !== version) throw new Error('tag manifest mismatch');
  return manifest;
}

// SHA256SUMS.txt at the tag is a second copy of the hash. When it is present
// the download must match it too; a missing file leaves update.json and the
// GitHub digest as the proof.
async function readTagSums(version) {
  const urls = [
    `${UPDATE_RAW_TAG_URL}${version}/SHA256SUMS.txt`,
    `${UPDATE_CDN_TAG_URL}${version}/SHA256SUMS.txt`
  ];
  for (const url of urls) {
    try {
      const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined;
      const response = await fetch(url, {
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal
      });
      if (!response || !response.ok) continue;
      const hash = parseSha256Sums(await response.text(), 'chess-wraith.user.js');
      if (hash) return hash;
    } catch {
      /* try the next source */
    }
  }
  return '';
}

// One download of the release userscript. The caller hashes the bytes before
// it trusts them, so a 200 with the wrong body is still a failed update.
async function downloadUpdateBytes(url) {
  const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined;
  const response = await fetch(url, {
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal
  });
  if (!response || !response.ok) throw new Error(`HTTP ${response ? response.status : 0}`);
  const buffer = await response.arrayBuffer();
  return new Uint8Array(buffer);
}

// Try the tag files in order: raw GitHub at the tag, jsDelivr at the same tag,
// then the release asset GitHub published. The first copy that matches the
// manifest, the GitHub digest and its own @version header wins. Any other copy
// is discarded and the whole update fails closed.
async function downloadVerifiedUpdate(version, manifest, digest, assetUrl) {
  const sources = [
    `${UPDATE_RAW_TAG_URL}${version}/chess-wraith.user.js`,
    `${UPDATE_CDN_TAG_URL}${version}/chess-wraith.user.js`
  ];
  if (assetUrl && !sources.includes(assetUrl)) sources.push(assetUrl);
  const sums = await readTagSums(version);
  let lastError = 'download failed';
  for (const url of sources) {
    try {
      const bytes = await downloadUpdateBytes(url);
      const result = await verifyUpdateArtifact(bytes, manifest, { digest, sums });
      if (result.ok) return { ok: true, url, sha256: result.sha256, size: result.size };
      lastError = result.error || 'verify failed';
    } catch (error) {
      lastError = String((error && error.message) || error).slice(0, 60);
    }
  }
  return { ok: false, error: lastError };
}

const UPDATE_CACHE_KEY = 'chess-wraith-update-v1';

// The last known version, so a reload paints the button immediately instead of
// four seconds later.
function readUpdateCache() {
  try {
    const cached = JSON.parse(localStorage.getItem(UPDATE_CACHE_KEY) || 'null');
    return cached && versionParts(cached.latest) ? cached : null;
  } catch {
    return null;
  }
}

function writeUpdateCache(latest, manifest, notes, url, digest, verified) {
  try {
    localStorage.setItem(UPDATE_CACHE_KEY, JSON.stringify({
      latest,
      manifest: manifest || null,
      notes: notes || '',
      url: url || '',
      digest: digest || '',
      verified: verified === true,
      at: Date.now()
    }));
  } catch {
    /* private mode: the in-memory value is still correct */
  }
}

function restoreUpdateCache() {
  const cached = readUpdateCache();
  if (!cached) return;
  state.updateAt = Number(cached.at) || 0;
  state.updateNotes = typeof cached.notes === 'string' ? cached.notes : '';
  state.updateUrl = typeof cached.url === 'string' ? cached.url : '';
  state.updateDigest = typeof cached.digest === 'string' ? cached.digest : '';
  state.updateLatest = cached.latest;
  const manifest = parseUpdateManifest(cached.manifest);
  const verified = cached.verified === true && manifest && manifest.version === cached.latest;
  state.updateManifest = verified ? manifest : null;
  state.updateVerified = Boolean(verified);
}

async function checkUpdate(force) {
  if (state.updateChecking) return false;
  if (!force && !updateCheckDue(Date.now(), state.updateAt, UPDATE_RECHECK_MS)) return false;
  state.updateChecking = true;
  state.updateError = '';
  state.updateVerifyError = '';
  refreshPanel();
  try {
    const [release, mainManifest, cdnManifest] = await Promise.all([
      readRelease().catch(() => null),
      readManifestAt(`${UPDATE_MANIFEST_URL}?t=${Date.now()}`).catch(() => null),
      readManifestAt(UPDATE_MANIFEST_FALLBACK_URL).catch(() => null)
    ]);
    // Every source is a candidate. The highest version with a real tag manifest
    // wins: main can be one commit ahead of the latest release, and a CDN alias
    // can serve the previous tag for hours.
    const candidates = [];
    const addCandidate = (value) => {
      const version = String(value || '').trim().replace(/^v/i, '');
      if (versionParts(version) && !candidates.includes(version)) candidates.push(version);
    };
    if (release) addCandidate(release.version);
    if (mainManifest) addCandidate(mainManifest.version);
    if (cdnManifest) addCandidate(cdnManifest.version);
    if (!candidates.length) throw new Error('no version');
    candidates.sort((a, b) => (versionNewer(a, b) ? -1 : versionNewer(b, a) ? 1 : 0));
    let latest = '';
    let manifest = null;
    for (const candidate of candidates) {
      try {
        manifest = await readTagManifest(candidate);
        latest = candidate;
        break;
      } catch {
        manifest = null;
      }
    }
    if (!latest || !manifest) throw new Error('no release manifest');
    const newer = versionNewer(latest, VERSION);
    let verified = true;
    let digest = '';
    let url = '';
    let verifyError = '';
    if (newer) {
      const assetUrl = release && release.version === latest && release.url ? release.url : '';
      const expectedDigest = release && release.version === latest ? release.digest : '';
      const result = await downloadVerifiedUpdate(latest, manifest, expectedDigest, assetUrl);
      if (result.ok) {
        verified = true;
        digest = result.sha256;
        url = assetUrl || result.url;
      } else {
        verified = false;
        verifyError = result.error || 'verify failed';
      }
    }
    const notes = release && release.version === latest && release.notes
      ? release.notes
      : await readChangelogNote(latest).catch(() => '');
    state.updateLatest = latest;
    state.updateManifest = manifest;
    state.updateVerified = verified;
    state.updateDigest = digest;
    state.updateUrl = url;
    state.updateError = '';
    state.updateVerifyError = verifyError;
    state.updateNotes = notes || '';
    writeUpdateCache(latest, manifest, state.updateNotes, state.updateUrl, digest, verified);
  } catch (error) {
    // A failed check is not proof that no update exists: a newer version
    // already verified stays on the pill, and the Info card still says the
    // check failed. An unverified version is dropped, never kept.
    const kept = state.updateLatest && versionNewer(state.updateLatest, VERSION)
      ? (state.updateVerified ? state.updateLatest : '')
      : '';
    state.updateLatest = kept;
    state.updateManifest = kept ? state.updateManifest : null;
    state.updateVerified = Boolean(kept && state.updateVerified);
    state.updateDigest = kept ? state.updateDigest : '';
    state.updateUrl = kept ? state.updateUrl : '';
    state.updateNotes = kept ? state.updateNotes : '';
    state.updateVerifyError = '';
    state.updateError = String((error && error.message) || error).slice(0, 60);
  } finally {
    state.updateChecking = false;
    state.updateAt = Date.now();
    refreshPanel();
  }
  return !state.updateError && !state.updateVerifyError;
}

function startUpdateCheck() {
  restoreUpdateCache();
  refreshPanel();
  // Four seconds: the engine and the board matter more than a version number.
  setTimeout(() => {
    checkUpdate();
  }, 4000);
  setInterval(() => {
    checkUpdate();
  }, UPDATE_CHECK_MS);
  // A tab left open for a day is exactly when a release appears, and a frozen
  // background timer never fires. Coming back to the tab is the reliable moment,
  // and UPDATE_RECHECK_MS keeps the three events from becoming a burst. A
  // manual click on the row skips the throttle.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) checkUpdate();
    // A tab that comes back from hidden must not wait for the two-second tick
    // to find its move: a move dropped while hidden is re-armed at once.
    if (!document.hidden && state.autoPlay && state.snapshot && state.analysis
      && state.analysis.fen === state.snapshot.fen && !state.autoTimer) {
      scheduleAutoMove(state.analysis);
    }
  });
  window.addEventListener('focus', () => checkUpdate());
  window.addEventListener('online', () => checkUpdate());
}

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
  const delay = computeDelay(cfg, {
    plyCount: ply,
    spentMs,
    legalMoveCount: legal.length,
    isCapture,
    isCheck: /[+#]$/.test(bestSan),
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
  if (choice && choice.line && choice.line.bestSan) entry.best = String(choice.line.bestSan).slice(0, 12);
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
          rating: anchoredRating(),
          oppRating: state.opponentRating,
          peakCp: state.peakLead,
          color: mySide(snapshot.flipped) === 'b' ? 'black' : 'white',
          timeClass: Number(state.clockPeak) > 0 ? timeClassFromSeconds(Number(state.clockPeak)) : null,
          opening: openingPrefix(snapshot)[0] || 'unknown',
          openingLine: openingTrackLabel(openingPrefix(snapshot, OPENING_TRACK_PLIES)),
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
  }
}

// A bug report that fits in a chat: what version, what engine, what the board
// said, what the account anchored it to, and which settings were live. The
// panel's own text is not selectable, so a button beats asking people to retype.
function reportText() {
  const snap = state.snapshot;
  const cls = state.ratingClass;
  const ratings = state.accountRatings;
  const rating = ratings && cls && ratings[cls] ? `${ratings[cls]} ${cls}` : 'no account rating';
  // The anchor chain, not just its result: a report that says "effective 1374"
  // cannot be checked without knowing what it was anchored to.
  const rival = state.oppEloEstimate
    ? `~${state.oppEloEstimate}`
    : state.opponentRating
      ? String(state.opponentRating)
      : 'unknown';
  const form = state.formOffset > 0 ? `+${state.formOffset}` : String(state.formOffset || 0);
  const pace = paceProfileFor(state.paceProfile,
    timeClassFromSeconds(state.clockPeak || state.clockSeconds));
  const opening = openingFor();
  const lines = [
    `chess-wraith ${VERSION}`,
    `engine ${engine.ready ? 'ready' : 'not ready'} · ${engine.mode}`,
    snap
      ? `board ply ${plyOf(snap)} · ${snap.turn === 'w' ? 'white' : 'black'} to move${snap.turnCertain === false ? ' (guess)' : ''}`
      : 'board not readable',
    `rating ${rating} · rival ${rival} · form ${form} · effective ${state.effectiveElo || 'full'} (${state.eloSource})${strengthFloor(accountRatingNow() || 0).gap ? ` · ${strengthFloor(accountRatingNow() || 0).gap} under the engine floor` : ''}`,
    state.events.length
      ? `history ${state.events.map((item) => `${eventLabel(item.at, Date.now())} ${item.text}`).join(' | ')}`
      : 'history empty',
    `clock ${Number.isFinite(state.clockSeconds) ? Math.round(state.clockSeconds) + 's' : 'none'} · last delay ${Math.round(state.lastDelayMs || 0)}ms · search ${Math.round(state.lastSearchMs || 0)}ms · search budget ${searchBudgetMs({ moveTimeMs: cfg.moveTimeMs, clockSeconds: state.clockSeconds, clockFloorSeconds: cfg.clockFloorSeconds })}ms`,
    `pace ${paceBaseline() ? Math.round(paceBaseline() / 1000) + 's · ' + (pace && pace.medianMs ? 'acct' : 'learned') : 'default'}${pace && pace.session && pace.session.peakHour != null ? ` · usual hour ${pace.session.peakHour}` : ''}${pace && pace.at ? ` · read ${paceAgeText(pace.at, Date.now())}` : ''}${state.paceError ? ' · ' + state.paceError : ''}`,
    opening
      ? `repertoire w ${openingTop(opening.white)} · b vs ${openingByFirstTop(opening)} (${opening.games} ${opening.games === 1 ? 'game' : 'games'})${state.probes ? ` · probe ${state.probes}` : ''}`
      : '',
    state.opponentName
      ? `scout ${state.opponentName}: ${state.scout && state.scout.rival === state.opponentName ? scoutText(state.scout) : state.scoutError ? 'error ' + state.scoutError : 'pending'}`
      : '',
    `settings depth ${cfg.maxDepth}${depthForAccount(cfg.maxDepth, state.effectiveElo) > cfg.maxDepth ? `->${depthForAccount(cfg.maxDepth, state.effectiveElo)}` : ''} · ${cfg.moveTimeMs} ms · slack ${cfg.humanSlackCp}${state.slackBoost ? `+${state.slackBoost}` : ''} cp · auto ${state.autoPlay ? 'on' : 'paused'} · afk ${cfg.afkKeepAlive || !cfg.pauseWhenHidden ? 'on' : 'off'} · theme ${cfg.theme}`,
    state.lastReport
      ? `last game ${state.lastReport.result || '?'}${state.lastReport.moves ? ' · ' + state.lastReport.moves + (state.lastReport.moves === 1 ? ' move' : ' moves') : ''} · you ${state.lastReport.myAcpl ?? '–'} cp/move${state.lastReport.myPerf ? ' (like ' + state.lastReport.myPerf + ')' : ''} · rival ${state.lastReport.oppAcpl ?? '–'}${state.lastReport.oppPerf ? ' (like ' + state.lastReport.oppPerf + ')' : ''} · account ${state.lastReport.rating ?? '–'}${Number.isFinite(state.lastReport.delta) ? ' (' + (state.lastReport.delta >= 0 ? '+' : '') + state.lastReport.delta + ')' : ''}${Number.isFinite(state.lastReport.peakCp) ? ' · peak ' + leadText(state.lastReport.peakCp) : ''}`
      : '',
    state.lastReport && state.lastReport.review
      ? `review: ${state.lastReport.review.errors} error${state.lastReport.review.errors === 1 ? '' : 's'} (${state.lastReport.review.inaccuracy} inacc · ${state.lastReport.review.mistake} mistake · ${state.lastReport.review.blunder} blunder)${Number.isFinite(state.lastReport.review.accuracy) ? ` · accuracy ${state.lastReport.review.accuracy}%` : ''}${state.lastReport.review.pattern ? ` · costliest ${state.lastReport.review.pattern.label} (${state.lastReport.review.pattern.lost} cp)` : ''}${state.lastReport.review.worst ? ` · worst ${moveNumberLabel(state.lastReport.review.worst.ply, state.lastReport.review.worst.side)} ${state.lastReport.review.worst.san} ${state.lastReport.review.worst.loss} cp` : ''}`
      : '',
    state.throttled ? 'tab hidden: timers batched' : '',
    state.warn ? `warn ${state.warn}` : ''
  ];
  return lines.filter(Boolean).join('\n');
}

async function copyText(text, label) {
  let copied = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      copied = true;
    }
  } catch {
    /* the page can deny it; the textarea is the fallback */
  }
  if (!copied) {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.cssText = 'position:fixed;top:-200px;left:0;opacity:0';
    document.body.appendChild(area);
    area.select();
    try {
      copied = Boolean(document.execCommand && document.execCommand('copy'));
    } catch {
      copied = false;
    }
    area.remove();
  }
  // No console: the artifact is checked for console calls. A prompt prefilled
  // with the text is the only fallback every browser still selects for you.
  if (!copied && typeof prompt === 'function') prompt(label, text);
  return copied;
}

// One owner for the three copy buttons: copy, say what happened, repaint. They
// differ only in the text, the clipboard label, the success message and (for
// stats/FEN) what to say when there is nothing to copy.
async function copyConfirmed(text, options = {}) {
  const { label, done, empty } = options;
  if (empty && !text) {
    state.warn = empty;
    refreshPanel();
    return;
  }
  const copied = await copyText(text, label);
  state.warn = copied ? done : 'copy blocked; select the box and copy';
  state.copyNotice = state.warn;
  state.copyNoticeUntil = Date.now() + 4000;
  refreshPanel();
}

async function copyReport() {
  await copyConfirmed(reportText(), { label: 'chess-wraith report', done: 'report copied' });
}

// Today's finished games on this account as one line: plain text so it can go
// into a chat or a note. Nothing to copy says so instead of copying an empty
// string.
async function copyDay() {
  const text = dayCopyText(state.today);
  await copyConfirmed(text, {
    label: 'chess-wraith day',
    done: 'day copied',
    empty: 'no finished games today to copy',
  });
}

// The Info card reads its line from storage on every paint; blocked storage
// reads as empty instead of throwing inside the paint.
function backupNow() {
  try {
    return backupOverview(localStorage);
  } catch {
    return { keys: 0, bytes: 0, text: 'no saved data yet' };
  }
}

// Every saved key as one JSON object on the clipboard. Restore takes a backup
// back from the clipboard (a prompt when the page denies the read), writes its
// keys and never deletes what is already stored.
async function copyBackup() {
  let payload = null;
  try {
    payload = backupPayload(localStorage, Date.now(), currentAccount());
  } catch {
    payload = null;
  }
  const text = payload ? backupText(payload) : '';
  const count = payload ? Object.keys(payload.keys).length : 0;
  await copyConfirmed(text, {
    label: 'chess-wraith backup',
    done: `backup copied (${count} key${count === 1 ? '' : 's'})`,
    empty: 'no saved data to copy yet',
  });
}

function backupNotice(text) {
  state.warn = text;
  state.copyNotice = text;
  state.copyNoticeUntil = Date.now() + 4000;
  refreshPanel();
}

async function readBackupClipboard() {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
      const text = await navigator.clipboard.readText();
      if (typeof text === 'string' && text.trim()) return text;
    }
  } catch {
    /* permission denied falls through to the prompt */
  }
  if (typeof prompt === 'function') {
    const pasted = prompt('Paste the chess-wraith backup JSON', '');
    return pasted == null ? '' : String(pasted);
  }
  return '';
}

async function restoreBackup() {
  const text = await readBackupClipboard();
  if (!text) {
    backupNotice('clipboard is empty or blocked');
    return;
  }
  let result = null;
  try {
    result = applyBackup(localStorage, text);
  } catch {
    result = null;
  }
  if (!result || !result.ok) {
    backupNotice(`restore failed: ${(result && result.error) || 'storage blocked'}`);
    return;
  }
  backupNotice(`restored ${result.restored} key${result.restored === 1 ? '' : 's'}; reload the page to apply`);
}

async function copyStats() {
  const list = Array.isArray(state.reportHistory) ? state.reportHistory : [];
  const count = `${list.length} ${list.length === 1 ? 'game' : 'games'}`;
  // An empty history is not an empty CSV: reportCsv always writes its header, and
  // that must not be copied just because there are no rows.
  const csv = list.length ? reportCsv(list) : '';
  await copyConfirmed(csv, {
    label: 'chess-wraith stats',
    done: `stats copied (${count})`,
    empty: 'no games to copy yet',
  });
}

// The drill queue as a plain-text checklist: the same filtered queue the Stats
// card paints, due first, one line per drill.
async function copyDrills() {
  const list = Array.isArray(state.reportHistory) ? state.reportHistory : [];
  const filter = panel && panel.filter ? panel.filter : { color: 'all', opening: 'all' };
  const filtered = filterReports(list, filter.color, filter.opening);
  const queue = list.length ? reportDrillQueue(filtered, readDrillState(currentAccount()), Date.now()) : null;
  const text = queue ? drillQueueText(queue) : '';
  if (!text) {
    state.warn = 'no drills to copy yet';
    refreshPanel();
    return;
  }
  const count = queue.cards.length;
  await copyConfirmed(text, {
    label: 'chess-wraith drill plan',
    done: `drill plan copied (${count} drill${count === 1 ? '' : 's'})`,
    empty: 'no drills to copy yet',
  });
}

// The reviewed games only, as CSV. Building the export from the same helper the
// unit tests cover keeps the clipboard text and the archive copy identical.
async function copyReviews() {
  const list = Array.isArray(state.reportHistory) ? state.reportHistory : [];
  const reviewed = list.filter((item) => item && item.review);
  if (!reviewed.length) {
    state.warn = 'no reviewed games to copy yet';
    refreshPanel();
    return;
  }
  const csv = reviewCsv(reviewed);
  await copyConfirmed(csv, {
    label: 'chess-wraith reviews',
    done: `review csv copied (${reviewed.length})`,
    empty: 'no reviewed games to copy yet',
  });
}

// The Stats view for the current filter as one JSON document: the same summary,
// cards and study plan the panel paints, never a second calculation.
async function copyStatsJson() {
  const list = Array.isArray(state.reportHistory) ? state.reportHistory : [];
  if (!list.length) {
    state.warn = 'no games to copy yet';
    refreshPanel();
    return;
  }
  const filter = panel && panel.filter ? panel.filter : { color: 'all', opening: 'all' };
  const filtered = filterReports(list, filter.color, filter.opening);
  if (!filtered.length) {
    state.warn = 'no games match this filter';
    refreshPanel();
    return;
  }
  const json = statsJson(filtered, filter);
  await copyConfirmed(json, {
    label: 'chess-wraith stats json',
    done: `stats json copied (${filtered.length})`,
    empty: 'no games match this filter',
  });
}

// The position is what another engine or a Lichess analysis board needs: the
// panel reads it off the board, so the FEN it shows is the FEN it copies.
async function copyFen() {
  // The panel already says the turn is a guess; the clipboard must not disagree.
  const assumed = state.snapshot && state.snapshot.turnCertain === false;
  await copyConfirmed((state.snapshot && state.snapshot.fen) || '', {
    label: 'chess-wraith FEN',
    done: assumed ? 'FEN copied (turn assumed)' : 'FEN copied',
    empty: 'no position to copy yet',
  });
}

// The moves, not the position: a PGN replays the game in another engine or a
// review board. A board read from the middle has no move list, so the copy says
// so instead of exporting a fragment that starts as if it were the game.
// Annotated adds the graded move log as PGN comments and marks, and the game
// accuracy tag when the finished game was measured.
function pgnClipboardText(annotated) {
  const snap = state.snapshot;
  const mine = snap ? mySide(snap.flipped) : 'w';
  const user = currentAccount() === 'anonymous' ? '' : currentAccount();
  const color = mine === 'b' ? 'black' : 'white';
  const moves = snap && Array.isArray(snap.uciMoves) ? snap.uciMoves.length : 0;
  const result = pgnResultFor(state.lastReport, {
    gameOver: state.gameOverSeen, moves, color, now: Date.now()
  });
  // A known result also proves the stored card belongs to this game, so its
  // end time and rating travel with it; a live game keeps today's copy time.
  const known = result !== '*' && state.lastReport ? state.lastReport : null;
  const elo = known && Number.isFinite(known.rating) ? known.rating : null;
  const rival = known && Number.isFinite(known.oppRating) ? known.oppRating : null;
  const accuracy = annotated && known && known.review && Number.isFinite(known.review.accuracy)
    ? known.review.accuracy : null;
  return pgnFromUci(snap && snap.uciMoves, {
    white: mine === 'w' ? user : '',
    black: mine === 'b' ? user : '',
    at: known && known.at ? known.at : Date.now(),
    result,
    whiteElo: mine === 'w' ? elo : rival,
    blackElo: mine === 'b' ? elo : rival,
    marks: annotated ? state.moveLog : null,
    accuracy
  });
}

async function copyPgn() {
  const text = pgnClipboardText(false);
  await copyConfirmed(text, {
    label: 'chess-wraith PGN',
    done: 'PGN copied',
    empty: 'no move list to copy yet',
  });
}

async function copyAnnotatedPgn() {
  const text = pgnClipboardText(true);
  await copyConfirmed(text, {
    label: 'chess-wraith annotated PGN',
    done: 'annotated PGN copied',
    empty: 'no move list to copy yet',
  });
}

// Export the current or finished game as a .pgn file. The browser download
// folder is never used: the script asks once for a PGN folder (pick
// %LOCALAPPDATA%\chess-wraith\pgn), remembers the handle in IndexedDB and
// writes every later PGN straight there. When no folder picker is available or
// the picker is declined, the PGN goes to the clipboard and to local storage,
// never to Downloads.
const PGN_DIR_KEY = 'pgnDir';
const PGN_LAST_KEY = 'chess-wraith-pgn-last';
function pgnFileName(stamp) { return `chess-wraith-${VERSION}-${stamp}.pgn`; }
function pgnStoredDir(db) {
  return new Promise((resolve) => {
    try {
      const req = db.transaction('handles').objectStore('handles').get(PGN_DIR_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch (error) { resolve(null); }
  });
}
function pgnDirLoad() {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open('chess-wraith-fs', 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains('handles')) req.result.createObjectStore('handles'); };
      req.onsuccess = () => resolve(pgnStoredDir(req.result));
      req.onerror = () => resolve(null);
    } catch (error) { resolve(null); }
  });
}
function pgnDirSave(handle) {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open('chess-wraith-fs', 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains('handles')) req.result.createObjectStore('handles'); };
      req.onsuccess = () => {
        try {
          const tx = req.result.transaction('handles', 'readwrite');
          tx.objectStore('handles').put(handle, PGN_DIR_KEY);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch (error) { resolve(false); }
      };
      req.onerror = () => resolve(false);
    } catch (error) { resolve(false); }
  });
}
async function pgnDirHandle() {
  let handle = await pgnDirLoad();
  if (handle) {
    try { if ((await handle.queryPermission({ mode: 'readwrite' })) === 'granted') return handle; } catch (error) { /* stale handle */ }
  }
  if (typeof window.showDirectoryPicker !== 'function') return null;
  handle = await window.showDirectoryPicker({ id: 'chess-wraith-pgn', mode: 'readwrite', startIn: 'documents' });
  await pgnDirSave(handle);
  return handle;
}
async function exportPgn() {
  const text = pgnClipboardText(true);
  if (!text) {
    state.warn = 'no move list to export yet';
    refreshPanel();
    return;
  }
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  const name = pgnFileName(stamp);
  try {
    const dir = await pgnDirHandle();
    if (dir) {
      const file = await dir.getFileHandle(name, { create: true });
      const writable = await file.createWritable();
      await writable.write(text);
      await writable.close();
      state.warn = 'PGN saved to your chess-wraith PGN folder';
      refreshPanel();
      return;
    }
  } catch (error) { /* picker declined or no permission: clipboard path below */ }
  try { localStorage.setItem(PGN_LAST_KEY, JSON.stringify({ name, at: Date.now(), text })); } catch (error) { /* private mode */ }
  await copyConfirmed(text, {
    label: 'chess-wraith annotated PGN',
    done: 'PGN copied · pick a PGN folder to save files',
    empty: 'no move list to copy yet',
  });
}

// Full auto PGN: every finished game goes into the browser archive keyed by
// account, with no click, no picker and no permission prompt. When a PGN folder
// was already granted with export PGN the same text is also written there; with
// no folder the archive alone is a complete save, never a silent skip.
function readPgnArchive() {
  try {
    return parsePgnArchive(localStorage.getItem(pgnArchiveKey(currentAccount())));
  } catch (error) {
    return [];
  }
}
function writePgnArchive(entries) {
  try {
    localStorage.setItem(pgnArchiveKey(currentAccount()), JSON.stringify(capPgnArchive(entries)));
    return true;
  } catch (error) {
    return false;
  }
}
function pgnArchiveNow() {
  return pgnArchiveSummary(readPgnArchive());
}
async function copyArchive() {
  const entries = readPgnArchive();
  const count = entries.length;
  await copyConfirmed(pgnArchiveText(entries), {
    label: 'chess-wraith PGN archive',
    done: `archive copied (${count} game${count === 1 ? '' : 's'})`,
    empty: 'no archived games yet',
  });
}
async function pgnStoredHandle() {
  const handle = await pgnDirLoad();
  if (!handle) return null;
  try {
    if ((await handle.queryPermission({ mode: 'readwrite' })) === 'granted') return handle;
  } catch (error) { /* stale handle */ }
  return null;
}
function pgnAutoStatus(last) {
  if (last && last.name) return `auto-saved ${last.name}`;
  return 'PGN auto-save on · saved in browser';
}
async function autoSavePgn() {
  if (cfg.autoSavePgn === false) return false;
  const text = pgnClipboardText(true);
  if (!text) return false;
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  const entries = readPgnArchive();
  // A repeated save of the same game text keeps the name it already has, so
  // the archive never renames a game the folder already received.
  const known = entries.find((old) => old.text === text);
  const name = known ? known.name : uniquePgnName(pgnFileName(stamp), entries);
  const at = Date.now();
  const archived = writePgnArchive(addPgnArchive(entries, {
    name,
    at,
    result: (state.lastReport && state.lastReport.result) || '',
    text
  }));
  let savedFile = false;
  try {
    const dir = await pgnStoredHandle();
    if (dir) {
      const file = await dir.getFileHandle(name, { create: true });
      const writable = await file.createWritable();
      await writable.write(text);
      await writable.close();
      savedFile = true;
    }
  } catch (error) { /* folder is optional; the archive already holds the game */ }
  if (!archived && !savedFile) return false;
  state.pgnAuto = { name, at, archived, savedFile };
  noteEvent(`pgn: ${savedFile ? 'auto-saved' : 'archived'} ${name}`);
  return true;
}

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

engine.onProgress = (result) => {
  if (!state.snapshot || result.fen !== state.snapshot.fen) return;
  state.analysis = result;
  notePeakLead(result);
  refreshPanel();
};

engine.onFinal = onFinal;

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
}

boot();
