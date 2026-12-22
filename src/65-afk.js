// AFK: keep the session going without a human. Three pieces, all of them
// deliberately small: find the button chess.com offers after a game, pick the
// one a person would press, and keep the tab from being frozen while you are
// not looking. Nothing here guesses at account data.

// Auto-next only: the script asks the site for the next game (a new opponent)
// and never presses Rematch. There is no switch to bring auto-rematch back.
const NEXT_GAME_PRIORITY = [
  'next game',
  'new 5 min',
  'new 3 min',
  'new 10 min',
  'new game',
  'play again',
  'new 1 min',
  'new 30 min'
];

// Pure: given the visible candidates, which next game would a person press?
// The shortest new game only; Rematch is not in the ladder and never chosen.
// Disabled candidates are ignored, and the list order is only a tie-breaker.
// `skipTexts` is how a declined button moves on to the next one the site offers.
function pickRematchButton(candidates, skipTexts) {
  if (!Array.isArray(candidates) || candidates.length === 0) return -1;
  const skip = new Set(
    (Array.isArray(skipTexts) ? skipTexts : [])
      .map((text) => String(text || '').trim().toLowerCase().replace(/\s+/g, ' '))
      .filter(Boolean)
  );
  const usable = candidates
    .map((item, index) => ({
      index,
      text: String((item && item.text) || '').trim().toLowerCase().replace(/\s+/g, ' '),
      disabled: Boolean(item && item.disabled)
    }))
    .filter((item) => item.text && !item.disabled && !skip.has(item.text));
  if (usable.length === 0) return -1;

  for (const wanted of NEXT_GAME_PRIORITY) {
    const exact = usable.find((item) => item.text === wanted);
    if (exact) return exact.index;
    const partial = usable.find((item) => item.text.includes(wanted));
    if (partial) return partial.index;
  }
  return -1;
}

// Time before pressing, in the shape nitro-wraith uses: a short human pause
// most of the time, a longer one now and then.
// A pair from stored settings can be any two values; only two finite,
// non-negative numbers are a delay window. `['x', 'y']` used to survive the
// length check and make the whole delay NaN, and setTimeout(NaN) fires at once.
const MIN_GAME_DELAY_MS = 250;
const MAX_GAME_DELAY_MS = 10 * 60 * 1000;

function delayRange(value, fallback) {
  if (!Array.isArray(value) || value.length !== 2) return fallback;
  const read = (n) => {
    if (typeof n === 'number') return Number.isFinite(n) && n >= 0 ? n : null;
    if (typeof n !== 'string' || n.trim() === '') return null;
    const number = Number(n);
    return Number.isFinite(number) && number >= 0 ? number : null;
  };
  const pair = value.map(read);
  // Number('') is 0 and Number(true) is 1: both made a corrupt pair look finite
  // and let setTimeout fire almost at once.
  if (pair.some((n) => n === null)) return fallback;
  // A stored 0 is a click loop and a stored 1e12 is a stalled session; keep
  // the pause inside a range a person could have chosen.
  const clamp = (ms) => Math.min(MAX_GAME_DELAY_MS, Math.max(MIN_GAME_DELAY_MS, ms));
  return [clamp(Math.min(pair[0], pair[1])), clamp(Math.max(pair[0], pair[1]))];
}

function nextGameDelay(cfg, random = Math.random) {
  const conf = cfg && typeof cfg === 'object' ? cfg : {};
  const range = delayRange(conf.newGameDelayMs, [1700, 4200]);
  const longRange = delayRange(conf.newGameLongMs, [5000, 9500]);
  const chance = Number.isFinite(conf.newGameLongChance)
    ? Math.min(0.5, Math.max(0, conf.newGameLongChance))
    : 0.12;
  const pick = random() < chance ? longRange : range;
  return Math.round(pick[0] + random() * (pick[1] - pick[0]));
}

// Pure: is this session over? Games and wall-clock, whichever comes first. Zero
// or a missing value disables that half.
function sessionLimit({ startedAt, games, now, maxGames, maxMs }) {
  const played = Number.isFinite(games) ? games : 0;
  const hasStart = Number.isFinite(startedAt);
  const start = hasStart ? startedAt : 0;
  const t = Number.isFinite(now) ? now : 0;
  // A cap is a stop, not a rollover. AUTO is an invariant for starting, not a
  // licence to keep playing after the safety valve tripped.
  const verdict = (reason) => ({ stop: true, rollover: false, reason });
  if (Number.isFinite(maxGames) && maxGames > 0 && played >= maxGames) {
    return verdict(`session limit: ${maxGames} games`);
  }
  if (hasStart && Number.isFinite(maxMs) && maxMs > 0 && t >= start + maxMs) {
    const hours = Math.round((maxMs / 3600000) * 10) / 10;
    return verdict(`session limit: ${hours}h`);
  }
  return { stop: false, rollover: false, reason: '' };
}

// Pure: how long to wait before asking for a rematch again. The first round is
// the base delay; a dialog nobody answers backs off to five minutes and stays
// there. A round past the ladder is the last rung, not an error.
function rematchCooldownMs(round) {
  const index = Math.min(
    Math.max(0, Math.round(Number(round) || 0)),
    REMATCH_COOLDOWNS.length - 1
  );
  return REMATCH_COOLDOWNS[index];
}

function isElementVisible(el) {
  if (!el || !el.isConnected) return false;
  if (el.disabled) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width < 4 || rect.height < 4) return false;
  const style = getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) < 0.05) return false;
  if (el.closest('[hidden], [aria-hidden="true"], [inert]')) return false;
  return true;
}

// The rematch search used to run over the whole document, where "new game" also
// matches the site navigation. Scope it to the dialog that ends the game and
// fall back to the document only when no such dialog is on screen.
const GAME_OVER_SELECTORS = [
  '.game-over-modal-shell-container',
  '.board-modal-component',
  '.game-over-modal-header-component',
  '.game-over-modal',
  '.game-review-buttons',
  '.board-modal',
  '[data-cy="game-over-modal"]',
  '.modal-content'
];

function gameOverRoot() {
  for (const sel of GAME_OVER_SELECTORS) {
    for (const node of document.querySelectorAll(sel)) {
      if (isElementVisible(node)) return node;
    }
  }
  return null;
}

function visibleButtons() {
  const out = [];
  const scope = gameOverRoot() || document;
  for (const el of scope.querySelectorAll('button, a[role="button"], [role="button"], .cc-button-component')) {
    if (!isElementVisible(el)) continue;
    out.push(el);
  }
  return out;
}

// The element to click, or null. Kept separate from pickRematchButton so the
// decision itself stays testable without a DOM.
function findRematchButton(skipTexts) {
  const nodes = visibleButtons();
  const candidates = nodes.map((el) => ({
    text: (el.textContent || '').trim(),
    disabled: Boolean(el.disabled) || el.getAttribute('aria-disabled') === 'true'
  }));
  const index = pickRematchButton(candidates, skipTexts);
  return index >= 0 ? nodes[index] : null;
}

// The dialog names the winner rather than the result: "tester won",
// "tester won by resignation", or just "Draw". The account's own name is the
// only thing that says which side of that sentence is us, so an unknown name
// returns null instead of guessing a win.
function parseGameResult(text, account, myColor) {
  // textContent glues sibling blocks together without a space: "tester won"
  // followed by a Rematch button reads "tester wonRematch". A space at the case
  // boundary is what the page actually looks like.
  const line = String(text || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (!line) return null;
  if (/\byou resigned\b|\byou lost\b|\byou were checkmated\b|\byou abandoned\b|\byou timed out\b|\byou disconnected\b/.test(line)) return 'loss';
  if (/\byou won\b|\byou win\b/.test(line)) return 'win';
  if (/\bdraw\b|\bstalemate\b|\binsufficient material\b|\bthreefold\b|\bfifty-move\b/i.test(line)) return 'draw';
  // A game can end without a "won/lost" verb: the dialog names the side that
  // resigned, abandoned, disconnected or ran out of time. That is a verdict
  // too, and returning null for it left the game unscored while the rematch
  // moved on. The same name and colour rules as won/lost apply.
  const left = /([a-z0-9_-]{2,})\s+(resigned|abandoned|disconnected|left the game|timed out|forfeited)\b/.exec(line);
  if (left) {
    const leaver = left[1];
    if (myColor === 'w' || myColor === 'b') {
      const colour = leaver === 'white' ? 'w' : leaver === 'black' ? 'b' : null;
      if (colour) return colour === myColor ? 'loss' : 'win';
    }
    const me = normalizeAccountName(account);
    if (!me || me === 'anonymous' || me === 'guest') return null;
    return leaver === me ? 'loss' : 'win';
  }
  // The dialog shows both players, so "the account name is somewhere in the
  // text" is not a test: the winner is the word attached to the verb.
  const near = /([a-z0-9_-]{2,})\s+(won|lost)\b/.exec(line);
  if (!near) return null;
  const loser = near[2] === 'lost';
  const who = near[1];
  // A finished game page names the colour, not the player: "Black Won". That
  // path needs no account, which is the only way a signed-out tab can score.
  // Only the literal word: a player named "bob" is not Black.
  if (myColor === 'w' || myColor === 'b') {
    const colour = who === 'white' ? 'w' : who === 'black' ? 'b' : null;
    if (colour) return colour === myColor ? (loser ? 'loss' : 'win') : (loser ? 'win' : 'loss');
  }
  const me = normalizeAccountName(account);
  // currentAccount() says 'anonymous' when nobody is signed in, and a guest is
  // not a player either: no name is no verdict, the same as an empty one.
  if (!me || me === 'anonymous' || me === 'guest') return null;
  if (who === me) return loser ? 'loss' : 'win';
  return loser ? 'win' : 'loss';
}

// Bounded on purpose: the dialog is small, but a page-level fallback can be the
// whole document and regular expressions over a megabyte of markup are not.
// textContent has no separators: the real dialog reads "tester wonby checkmate".
// innerText has the line breaks the reader sees, so it is preferred; jsdom and
// older engines get a traversal that joins every leaf with a space instead.
function dialogText(root) {
  if (root && typeof root.innerText === 'string' && root.innerText.trim()) return root.innerText;
  const parts = [];
  const walk = (node) => {
    for (const child of node.childNodes) {
      if (child.nodeType === 3) parts.push(child.nodeValue || '');
      else if (child.nodeType === 1) {
        if (child.children.length === 0) parts.push(child.textContent || '');
        else walk(child);
        parts.push(' ');
      }
    }
  };
  if (root) walk(root);
  return parts.join(' ');
}

function readGameResultText() {
  const root = gameOverRoot();
  return root ? dialogText(root).slice(0, 2000) : '';
}

// A rematch paints a fresh board under the old dialog for a second, so the same
// modal can be scanned twice: once for the game it belongs to and once for the
// one that just started. Two things tell them apart, and the first one does not
// need a move list: a scored game never ends on the starting position (chess.com
// aborts those), and a game with fewer than two plies is too young to be scored.
function resultCounts(job) {
  const { result, ply, placement, gamesPlayed, resultGame } = job || {};
  if (!result) return false;
  if (!(Number(gamesPlayed) > 0)) return false;
  if (Number(resultGame) === Number(gamesPlayed)) return false;
  if (Chess && placement === Chess.START_PLACEMENT) return false;
  if (ply !== null && ply !== undefined && Number(ply) < 2) return false;
  return true;
}

function hasGameOverModal() {
  return isGameOverDom();
}

// The result dialog can paint a beat before its verdict. One read and "seen"
// lost that game; waiting forever parks AUTO on a page that never names a side.
// A few scans is a couple of seconds, then the run moves on without a score.
const RESULT_READ_TRIES = 5;

function resultReadDecision(result, tries, alreadyScored, limit = RESULT_READ_TRIES) {
  const attempts = Math.max(0, Math.round(Number(tries) || 0));
  const cap = Math.max(1, Math.round(Number(limit) || RESULT_READ_TRIES));
  if (result) return { seen: true, score: alreadyScored !== true, retry: false };
  if (alreadyScored === true) return { seen: true, score: false, retry: false };
  if (attempts >= cap) return { seen: true, score: false, retry: false };
  return { seen: false, score: false, retry: true };
}

// Near-silent audio: Chrome treats a tab that is playing audio as active, so the
// timers behind the auto-play loop are not clamped to once per minute. It is not
// a guarantee — a muted tab or a blocked AudioContext stops working — and the
// panel says which of the three states it is in.
let keepAliveCtx = null;
let keepAliveOsc = null;
let keepAliveState = 'off';

function startKeepAlive() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) {
      keepAliveState = 'unsupported';
      return keepAliveState;
    }
    if (!keepAliveCtx) {
      keepAliveCtx = new Ctx();
      const gain = keepAliveCtx.createGain();
      gain.gain.value = 0.0009;
      keepAliveOsc = keepAliveCtx.createOscillator();
      keepAliveOsc.frequency.value = 110;
      keepAliveOsc.connect(gain);
      gain.connect(keepAliveCtx.destination);
      keepAliveOsc.start();
    }
    if (keepAliveCtx.state === 'suspended') {
      keepAliveCtx.resume().catch(() => {});
      keepAliveState = keepAliveCtx.state === 'running' ? 'on' : 'blocked';
      return keepAliveState;
    }
    keepAliveState = 'on';
    return keepAliveState;
  } catch {
    keepAliveState = 'blocked';
    return keepAliveState;
  }
}

function stopKeepAlive() {
  try {
    if (keepAliveOsc) keepAliveOsc.stop();
    if (keepAliveCtx) keepAliveCtx.close();
  } catch {
    /* closing the tab is enough */
  }
  keepAliveOsc = null;
  keepAliveCtx = null;
  keepAliveState = 'off';
  return keepAliveState;
}

function keepAliveStatus() {
  if (keepAliveState !== 'off' && keepAliveCtx) {
    if (keepAliveCtx.state === 'running') keepAliveState = 'on';
    else if (keepAliveCtx.state === 'suspended') keepAliveState = 'blocked';
  }
  return keepAliveState;
}

// Next game countdown: whole seconds left until the next-game timer fires.
// Zero or garbage reads as 0 (no countdown, the line falls back to the plain
// ladder text); a positive wait under one second still reads 1s, never 0s.
function nextInSeconds(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.max(1, Math.ceil(n / 1000));
}

// Average time per finished game in the session: the session clock divided
// by the games that ended. No finished game or a bad clock gives '', so the
// Session row keeps its plain tally; a very short game still reads 0:01.
function avgGameText(sessionMs, played) {
  const games = Math.floor(Number(played));
  const ms = Number(sessionMs);
  if (!Number.isFinite(games) || games <= 0 || !Number.isFinite(ms) || ms <= 0) return '';
  const total = Math.max(1, Math.round(ms / games / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const text = h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}:${String(total % 60).padStart(2, '0')}`;
  return `avg ${text}`;
}

// Full auto in one line: the three gears of an unattended session are auto
// play, the next-game ladder and the PGN auto-save. This reads them from the
// live state and never claims a step that is off: a paused run says paused
// first, a finished game says which retry the ladder is on, and a save that is
// switched off or has no folder yet is named as such instead of promised.
function fullAutoView(v) {
  const view = v && typeof v === 'object' ? v : {};
  const pgn = view.autoSavePgn === false
    ? 'PGN auto-save off'
    : String(view.pgnStatus || 'PGN auto-save on');
  const games = Number.isFinite(view.games) && view.games > 0 ? `game ${view.games} · ` : '';
  if (!view.autoPlay) {
    return { state: 'paused', text: `full auto paused · press AUTO to resume · ${pgn}` };
  }
  if (view.gameOverSeen) {
    const left = nextInSeconds(view.nextInMs);
    if (left > 0) {
      return { state: 'next', text: `full auto · ${games}next game in ${left}s · ${pgn}` };
    }
    const rounds = Number.isFinite(view.rematchRounds) && view.rematchRounds > 0 ? `retry ${view.rematchRounds}` : 'now';
    return { state: 'next', text: `full auto · ${games}next game ${rounds} · ${pgn}` };
  }
  return { state: 'playing', text: `full auto · ${games}playing · next game armed · ${pgn}` };
}

// PGN archive in browser storage: every finished game lands here with no click
// and no folder pick. Keeping the last games in localStorage is what makes the
// full auto loop hands-off; the folder export stays an optional extra. Entries
// are capped by games and by characters so the archive never crowds out the
// history, reports or drills that share the same origin storage.
const PGN_ARCHIVE_PREFIX = 'chess-wraith-pgn-archive-v1';
const PGN_ARCHIVE_MAX_GAMES = 40;
const PGN_ARCHIVE_MAX_CHARS = 600000;

function pgnArchiveKey(account) {
  const name = String(account == null ? '' : account).trim();
  return `${PGN_ARCHIVE_PREFIX}:${name || 'guest'}`;
}

function pgnArchiveSizeText(chars) {
  const n = Math.max(0, Math.round(Number(chars) || 0));
  if (n < 1024) return `${n} B`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

// Newest first, first item that does not fit ends the tail: a corrupt or
// oversized entry never pushes the rest of the archive out.
function capPgnArchive(list) {
  const out = [];
  let chars = 0;
  for (const item of Array.isArray(list) ? list : []) {
    if (!item || typeof item !== 'object' || typeof item.text !== 'string' || !item.text.trim()) continue;
    if (out.length >= PGN_ARCHIVE_MAX_GAMES) break;
    if (chars + item.text.length > PGN_ARCHIVE_MAX_CHARS && out.length > 0) break;
    out.push(item);
    chars += item.text.length;
  }
  return out;
}

function parsePgnArchive(raw) {
  let list = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const text = typeof item.text === 'string' ? item.text : '';
    if (!text.trim()) continue;
    const at = Number(item.at);
    out.push({
      name: String(item.name || 'game.pgn').slice(0, 120),
      at: Number.isFinite(at) && at > 0 ? at : 0,
      result: String(item.result || '').slice(0, 12),
      text: text.slice(0, PGN_ARCHIVE_MAX_CHARS)
    });
  }
  return capPgnArchive(out);
}

// A second save of the exact same game text replaces the old copy instead of
// stacking a duplicate. The new game is always first.
function addPgnArchive(list, item) {
  const prev = capPgnArchive(list);
  if (!item || typeof item !== 'object' || typeof item.text !== 'string' || !item.text.trim()) return prev;
  const at = Number(item.at);
  const entry = {
    name: String(item.name || 'game.pgn').slice(0, 120),
    at: Number.isFinite(at) && at > 0 ? at : 0,
    result: String(item.result || '').slice(0, 12),
    text: item.text.slice(0, PGN_ARCHIVE_MAX_CHARS)
  };
  return capPgnArchive([entry, ...prev.filter((old) => old.text !== entry.text)]);
}

// Two games finished inside the same minute would share the 12-digit stamp and
// the second file would overwrite the first. The archive check makes the name
// unique before either the archive or the folder sees it.
function uniquePgnName(name, list) {
  const base = String(name || 'game.pgn');
  const taken = new Set((Array.isArray(list) ? list : []).map((item) => String((item && item.name) || '')));
  if (!taken.has(base)) return base;
  const stem = base.replace(/\.pgn$/, '');
  for (let n = 2; n < 100; n += 1) {
    const candidate = `${stem}-${n}.pgn`;
    if (!taken.has(candidate)) return candidate;
  }
  return base;
}

function pgnArchiveSummary(list) {
  const entries = Array.isArray(list) ? list : [];
  const count = entries.length;
  const bytes = entries.reduce((sum, item) => sum + (item && typeof item.text === 'string' ? item.text.length : 0), 0);
  const text = count === 0
    ? 'no games saved yet'
    : `${count} game${count === 1 ? '' : 's'} · ${pgnArchiveSizeText(bytes)}`;
  return { count, bytes, text };
}

function pgnArchiveText(list) {
  return (Array.isArray(list) ? list : [])
    .map((item) => (item && typeof item.text === 'string' ? item.text.trim() : ''))
    .filter(Boolean)
    .join('\n\n');
}

// Finished games today, per account: the session counter starts again on every
// reload and on every new run, so "how much did I play today?" had no answer.
// One record per account keyed by the local date: it rolls over by itself when
// the day changes, ignores anything that is not a finished game and never
// counts the same game twice because the caller scores one result per game.
function localDayKey(now) {
  const d = new Date(Number.isFinite(now) ? now : Date.now());
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

function todayCount(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function emptyDay(date) {
  return { date: String(date || ''), games: 0, win: 0, loss: 0, draw: 0 };
}

function normalizeDay(stored, now) {
  const date = localDayKey(now);
  const v = stored && typeof stored === 'object' ? stored : null;
  if (!v || v.date !== date) return emptyDay(date);
  const win = todayCount(v.win);
  const loss = todayCount(v.loss);
  const draw = todayCount(v.draw);
  return { date, games: Math.max(todayCount(v.games), win + loss + draw), win, loss, draw };
}

function addDayResult(day, result, now) {
  const next = normalizeDay(day, now);
  if (result !== 'win' && result !== 'loss' && result !== 'draw') return next;
  next[result] += 1;
  next.games += 1;
  return next;
}

function todayLine(day) {
  const d = day && typeof day === 'object' ? day : {};
  const win = todayCount(d.win);
  const loss = todayCount(d.loss);
  const draw = todayCount(d.draw);
  const played = win + loss + draw;
  const games = Math.max(todayCount(d.games), played);
  if (games <= 0) return 'today · no finished games yet';
  const pct = played > 0 ? Math.round((win * 100) / played) : 0;
  const score = played > 0 ? ` · ${win}W ${loss}L ${draw}D · ${pct}% won` : '';
  return `today · ${games} game${games === 1 ? '' : 's'}${score}`;
}

// One copyable line for the Today record: the local day, the finished games
// and the short score. No game yet returns nothing, so the button never puts
// an empty sentence on the clipboard. A stored date that is not a plain
// YYYY-MM-DD is dropped instead of copied.
function dayCopyText(day) {
  const d = day && typeof day === 'object' ? day : {};
  const win = todayCount(d.win);
  const loss = todayCount(d.loss);
  const draw = todayCount(d.draw);
  const played = win + loss + draw;
  const games = Math.max(todayCount(d.games), played);
  if (games <= 0) return '';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(d.date || '')) ? String(d.date) : '';
  const pct = played > 0 ? ` · ${win}W ${loss}L ${draw}D · ${Math.round((win * 100) / played)}% won` : '';
  return `chess-wraith day${date ? ` ${date}` : ''} · ${games} game${games === 1 ? '' : 's'}${pct}`;
}
