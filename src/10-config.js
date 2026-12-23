const VERSION = '1.151.0';
const STORAGE_KEY = 'chess-wraith-settings-v1';

// The panel checks this on boot and every six hours; both answers are public
// static files, so the request carries nothing about the account.
const UPDATE_REPO = 'ezurinho/chess-wraith';
// Version, size and SHA-256 of the release artifact. Raw main is the first
// source: the release commit lands there at once, raw GitHub sends CORS and its
// five minute cache is shorter than the CDN alias. jsDelivr @latest is the
// fallback; it can serve the previous tag for up to twelve hours.
const UPDATE_MANIFEST_URL = `https://raw.githubusercontent.com/${UPDATE_REPO}/main/update.json`;
const UPDATE_MANIFEST_FALLBACK_URL = `https://cdn.jsdelivr.net/gh/${UPDATE_REPO}@latest/update.json`;
const UPDATE_API_URL = `https://api.github.com/repos/${UPDATE_REPO}/releases/latest`;
const UPDATE_DOWNLOAD_URL = `https://github.com/${UPDATE_REPO}/releases/latest/download/chess-wraith.user.js`;
const UPDATE_PAGE_URL = `https://github.com/${UPDATE_REPO}/releases/latest`;
// A release tag never changes. Raw GitHub at the tag sends CORS, so the page
// can download the exact release files and hash them before an install link is
// shown. jsDelivr at the same tag is the fallback when raw GitHub is blocked.
const UPDATE_RAW_TAG_URL = `https://raw.githubusercontent.com/${UPDATE_REPO}/v`;
const UPDATE_CDN_TAG_URL = `https://cdn.jsdelivr.net/gh/${UPDATE_REPO}@v`;
const UPDATE_CHECK_MS = 6 * 60 * 60 * 1000;
// The six hour timer is what browsers freeze in a background tab; the shortest
// gap between two opportunistic checks (focus, visibility, reconnect) is this.
const UPDATE_RECHECK_MS = 5 * 60 * 1000;
// A next-game button the site never answers leaves the same dialog on screen.
// Twelve seconds is long enough for chess.com to answer, short enough not to idle.
const REMATCH_RETRY_MS = 12000;
// Full AFK: a declined next game or a dialog with no usable button is a wait, not
// the end of the night. It is retried on a ladder: often enough to catch a late
// opponent, rare enough not to hammer an empty table for hours.
const REMATCH_COOLDOWNS = [30000, 60000, 120000, 300000];

const CONFIG = {
  // Engine
  targetElo: 0, // 0 = follow the signed-in account's own rating
  // Deeper and longer than the old 14/700: the chooser spends the extra time
  // on the moves that decide the game, and the clock still caps the search.
  maxDepth: 18,
  moveTimeMs: 1200,
  // Four lines were not enough to price a 60 cp band at a 1320 account: the
  // engine's fourth-best move was still within a few centipawns of its best, so
  // the slack model had nothing worth picking and delivered 5 cp/move.
  multiPv: 8,
  hashMb: 32,

  // Pacing: the whole point of this script is that it does not look like a bot.
  // AUTO is the only mode. It starts with the page, re-arms after every game and
  // has no off switch; the chip resumes a stopped tab and Stop is the escape hatch.
  autoPlayOnLoad: true,
  // Kept as a field because the session cap and the panel read it. The boot pass
  // pins it to true so no stale per-account setting can turn AUTO off.
  alwaysAuto: true,
  minThinkMs: 700,
  maxThinkMs: 4200,
  humanSlackCp: 40,
  // Never spend the human slack on a move that throws away ten points of
  // winning chances or more. Off keeps the looser human model.
  blunderShield: true,
  clockFloorSeconds: 12,
  verifyMoveMs: 1400,
  retryMoveOnce: true,

  // Full AFK: a hidden tab still plays unless the user turns it off. The AFK
  // chip is the switch, not a requirement.
  pauseWhenHidden: false,
  sideOverride: 'auto', // 'auto' | 'w' | 'b'
  onlyMyTurn: true,

  // Full AFK: a session runs until Stop. Both caps stay as opt-in safety valves
  // — set a number to arm one, leave it at 0 to disable that half. When armed,
  // the cap is a hard stop: AUTO does not roll it over, and only an explicit
  // resume starts the next run.
  sessionMaxGames: 0,
  sessionMaxMs: 0,
  // Tilt guard: stop the session after this many losses in a row. A win or a
  // draw clears the streak. Zero disables it.
  stopAfterLosses: 3,
  // How long a pressed next-game button waits before trying the next one the
  // site offers (a declined next game). Clamped by normalizeConfig.
  rematchRetryMs: 12000,
  // Written by the cap and read on the next boot. A reload must not rearm AUTO.
  sessionStopped: false,
  sessionStopReason: '',

  // Next game is part of AUTO, not a separate switch: a finished game always
  // asks for the next one. Auto-rematch is gone: the ladder never presses the
  // Rematch button, and an old stored switch for it is dropped on load.
  autoNext: true,
  // Full AFK out of the box: the keep-alive starts as soon as the browser lets
  // the audio context run, and a hidden tab keeps playing.
  afkKeepAlive: true,
  // Every scored game is written to the remembered PGN folder (the one picked
  // once with export PGN), with no click and no dialog. Off keeps it manual.
  autoSavePgn: true,
  // Written by Stop: AFK dies with the tab, and the next load brings it back
  // with AUTO. A chip press clears it, because that is a choice, not a panic.
  afkStopped: false,
  newGameDelayMs: [1700, 4200],
  newGameLongChance: 0.12,
  newGameLongMs: [5000, 9500],

  // Panel
  theme: 'carbon', // dark first; 'paper' | 'carbon' | 'aurora' | 'sunset' | 'ice' | 'violet' | 'rgb'
  rgbSpeed: 'normal', // RGB skin cycle speed: 'normal' (6 s) | 'fast' (3 s) | 'slow' (12 s)
  motion: 'standard', // 'calm' | 'standard' | 'full'

  panelCollapsed: false,
  // The rail remembers the view: `live`, `tune`, `info` or `stats`.
  panelTab: 'live',
  // Simple is the default view: the eval, the best move, the lines and the
  // on/off chips. `advanced` opens the other tabs and every card.
  panelMode: 'simple',
  // Where the panel was left, in CSS pixels; null means the default corner.
  // Saved with the rest of the settings, so a reload keeps the panel where it
  // was instead of sending it back to the top-right.
  panelX: null,
  panelY: null,
  // Saved panel size, in CSS pixels; null means the CSS auto size. It is fit
  // to the screen on boot and when the window changes, like a window.
  panelW: null,
  panelH: null,
  showLines: 3,
  // Paint the engine's move on the board, not only in the panel.
  arrows: true,
  // Draw the opponent's best answer too, in red and thinner than our move.
  replyArrow: true,
  // Draw the second and third engine lines too, thinner and with their score.
  candidateArrows: true,
  // Put the score of each arrow in a small pill on the board.
  arrowScores: true,
  // Mark an inaccuracy, mistake or blunder on the square of the last move.
  moveBadge: true,
  // Ring the loose and pinned pieces on the board: red for your loose piece,
  // gold for theirs and a dashed blue ring for your pinned piece.
  threatMarks: true,
  // Below the engine floor, aim the chooser at the account's own loss rate.
  levelPlay: true
};

// There is one way to play and it is the honest one: no GM/rage presets, no
// "full engine" switch. The engine is capped to a rating a human at this table
// could plausibly hold, and nothing here ever asks it to play its raw best.
const LEGIT = { elo: null, skill: 20, slack: 40, miss: 0, label: 'Legit' };

// Pinned to the release tag, not @main: this file is executed inside chess.com,
// so the bytes behind it must not change without a tag and a version bump.
const ENGINE_MIRROR = 'https://cdn.jsdelivr.net/gh/ezurinho/chess-wraith@v1.151.0/vendor';
const ENGINE_FILES = {
  nnueJs: `${ENGINE_MIRROR}/stockfish-19-lite-single.js`,
  nnueWasm: `${ENGINE_MIRROR}/stockfish-19-lite-single.wasm`,
  fallbackJs: `${ENGINE_MIRROR}/stockfish.js`
};
// The bytes are pinned, not just the URL: a tag can be moved and an edge can
// serve a partial body, and neither may reach a Worker before SHA-256 matches.
// Size is checked first so a truncated download fails before hashing.
const ENGINE_BYTES = Object.freeze({
  nnueJs: 28230,
  nnueWasm: 1845971,
  fallbackJs: 1579948
});
const ENGINE_SHA256 = Object.freeze({
  nnueJs: 'ccb130d7ff29408531c47d859a49f91d59d4f482d05a53eb1a3231a4f624c91a',
  nnueWasm: 'ee4f115bdb2d32cadf96cada104a05b5ec257d7ad6f57582190b49bc71f096de',
  fallbackJs: '723fda70117bfa8d5053a7bc4ae50cdc96dc9e3fd41b57627e4dfa0a0025957a'
});

