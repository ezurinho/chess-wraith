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
  // The move the armed timer will play: { uci, san, fen, at }. Null when no
  // move is armed. The panel's Plan row reads it.
  armedMove: null,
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
// is enough history to mean something. The panel reads it on every paint, so
// the parsed list is kept by the raw text it came from.
let paceSamplesCache = { raw: null, list: [] };

function readPaceSamples() {
  try {
    const raw = localStorage.getItem(paceKey());
    if (raw === paceSamplesCache.raw) return paceSamplesCache.list;
    const parsed = JSON.parse(raw || '[]');
    const list = Array.isArray(parsed) ? parsed.filter((n) => Number.isFinite(n) && n > 0) : [];
    paceSamplesCache = { raw, list };
    return list;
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
