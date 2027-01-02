const VERSION = '1.165.0';
const STORAGE_KEY = 'chess-wraith-settings-v1';

// Project profile: the one place with the public project values. Nothing here
// belongs to a private account, a local folder or a personal login. A player
// only installs the script and opens a game; the signed-in chess.com account
// is detected from the page and its settings stay in this browser.
const PROFILE = {
  name: 'CHESS WRAITH',
  repo: 'ezurinho/chess-wraith',
  credit: 'made by players'
};

// The panel checks this on boot and every six hours; both answers are public
// static files, so the request carries nothing about the account.
const UPDATE_REPO = PROFILE.repo;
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
  // Active one-click preset from PRESETS. 'custom' means the player edited a
  // setting by hand after the last preset.
  preset: 'balanced',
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

// There is one way to play and it is the honest one: every preset stays inside
// the human band, with the blunder shield on and no "full engine" switch. The
// engine is capped to a rating a human at this table could plausibly hold, and
// nothing here ever asks it to play its raw best.
const LEGIT = { elo: null, skill: 20, slack: 40, miss: 0, label: 'Legit' };

// The real feature list the presets are built from. Each entry names a feature
// the panel really has and the setting behind it. A preset may only set keys
// from this list, and every key here must exist in CONFIG; tests and the repo
// agent check both rules, so a new feature either joins this list or cannot be
// used by a preset. `setting` maps a friendly feature key to its real CONFIG
// key; `invert` flips a boolean that the panel shows as the opposite switch.
const PRESET_FEATURES = [
  { key: 'targetElo', label: 'target Elo', group: 'engine', kind: 'int', min: 0, max: 3190 },
  { key: 'maxDepth', label: 'depth', group: 'engine', kind: 'int', min: 4, max: 20 },
  { key: 'moveTimeMs', label: 'search ms', group: 'engine', kind: 'int', min: 150, max: 5000 },
  { key: 'multiPv', label: 'lines searched', group: 'engine', kind: 'int', min: 1, max: 10 },
  { key: 'humanSlackCp', label: 'slack cp', group: 'engine', kind: 'int', min: 0, max: 300 },
  { key: 'blunderShield', label: 'blunder shield', group: 'engine', kind: 'bool' },
  { key: 'levelPlay', label: 'level play', group: 'engine', kind: 'bool' },
  { key: 'minThinkMs', label: 'min delay', group: 'pacing', kind: 'int', min: 250, max: 6000 },
  { key: 'maxThinkMs', label: 'max delay', group: 'pacing', kind: 'int', min: 400, max: 15000 },
  { key: 'clockFloorSeconds', label: 'clock floor', group: 'pacing', kind: 'int', min: 3, max: 120 },
  { key: 'showLines', label: 'lines shown', group: 'board', kind: 'int', min: 1, max: 4 },
  { key: 'arrows', label: 'board arrows', group: 'board', kind: 'bool' },
  { key: 'replyArrow', label: 'reply arrow', group: 'board', kind: 'bool' },
  { key: 'candidateArrows', label: 'candidate arrows', group: 'board', kind: 'bool' },
  { key: 'arrowScores', label: 'arrow scores', group: 'board', kind: 'bool' },
  { key: 'moveBadge', label: 'move badge', group: 'board', kind: 'bool' },
  { key: 'threatMarks', label: 'threat marks', group: 'board', kind: 'bool' },
  { key: 'afkKeepAlive', label: 'keep-alive', group: 'afk', kind: 'bool' },
  { key: 'playHidden', label: 'play while hidden', group: 'afk', kind: 'bool', setting: 'pauseWhenHidden', invert: true },
  { key: 'autoSavePgn', label: 'auto-save PGN', group: 'afk', kind: 'bool' },
  { key: 'stopAfterLosses', label: 'tilt guard', group: 'session', kind: 'int', min: 0, max: 50 },
  { key: 'sessionMaxGames', label: 'game cap', group: 'session', kind: 'int', min: 0, max: 200 }
];

// One-click presets. The values are the real settings, chosen for a chess
// evening: study a game, play a balanced human game, slow down at club pace,
// sharpen the search, or pick the pace of a bullet, blitz, rapid or classical
// game; `afk` leaves the session running all night. The `balanced` preset
// matches the CONFIG defaults.
const PRESETS = [
  {
    id: 'balanced',
    name: 'balanced',
    blurb: 'the default human-paced play',
    settings: {
      targetElo: 0, maxDepth: 18, moveTimeMs: 1200, multiPv: 8, humanSlackCp: 40,
      blunderShield: true, levelPlay: true, minThinkMs: 700, maxThinkMs: 4200,
      clockFloorSeconds: 12, showLines: 3, arrows: true, replyArrow: true,
      candidateArrows: true, arrowScores: true, moveBadge: true, threatMarks: true,
      afkKeepAlive: true, playHidden: true, autoSavePgn: true, stopAfterLosses: 3,
      sessionMaxGames: 0
    }
  },
  {
    id: 'study',
    name: 'study',
    blurb: 'more lines and arrows for review',
    settings: {
      targetElo: 0, maxDepth: 18, moveTimeMs: 1500, multiPv: 8, humanSlackCp: 25,
      blunderShield: true, levelPlay: true, minThinkMs: 1200, maxThinkMs: 4200,
      clockFloorSeconds: 12, showLines: 4, arrows: true, replyArrow: true,
      candidateArrows: true, arrowScores: true, moveBadge: true, threatMarks: true,
      afkKeepAlive: true, playHidden: true, autoSavePgn: true, stopAfterLosses: 3,
      sessionMaxGames: 0
    }
  },
  {
    id: 'club',
    name: 'club',
    blurb: 'slower, looser moves like a club player',
    settings: {
      targetElo: 0, maxDepth: 16, moveTimeMs: 1000, multiPv: 6, humanSlackCp: 60,
      blunderShield: true, levelPlay: true, minThinkMs: 900, maxThinkMs: 5200,
      clockFloorSeconds: 15, showLines: 2, arrows: true, replyArrow: true,
      candidateArrows: false, arrowScores: false, moveBadge: true, threatMarks: true,
      afkKeepAlive: true, playHidden: true, autoSavePgn: true, stopAfterLosses: 3,
      sessionMaxGames: 0
    }
  },
  {
    id: 'sharp',
    name: 'sharp',
    blurb: 'deeper search and tighter moves',
    settings: {
      targetElo: 0, maxDepth: 20, moveTimeMs: 2000, multiPv: 8, humanSlackCp: 15,
      blunderShield: true, levelPlay: false, minThinkMs: 500, maxThinkMs: 2800,
      clockFloorSeconds: 10, showLines: 4, arrows: true, replyArrow: true,
      candidateArrows: true, arrowScores: true, moveBadge: true, threatMarks: true,
      afkKeepAlive: true, playHidden: true, autoSavePgn: true, stopAfterLosses: 3,
      sessionMaxGames: 0
    }
  },
  {
    id: 'bullet',
    name: 'bullet',
    blurb: 'the fastest search and delays for bullet',
    settings: {
      targetElo: 0, maxDepth: 10, moveTimeMs: 250, multiPv: 3, humanSlackCp: 70,
      blunderShield: true, levelPlay: true, minThinkMs: 250, maxThinkMs: 600,
      clockFloorSeconds: 4, showLines: 2, arrows: true, replyArrow: true,
      candidateArrows: false, arrowScores: false, moveBadge: true, threatMarks: true,
      afkKeepAlive: true, playHidden: true, autoSavePgn: true, stopAfterLosses: 3,
      sessionMaxGames: 0
    }
  },
  {
    id: 'blitz',
    name: 'blitz',
    blurb: 'fast search and short delays for blitz',
    settings: {
      targetElo: 0, maxDepth: 12, moveTimeMs: 350, multiPv: 4, humanSlackCp: 60,
      blunderShield: true, levelPlay: true, minThinkMs: 250, maxThinkMs: 900,
      clockFloorSeconds: 6, showLines: 2, arrows: true, replyArrow: true,
      candidateArrows: false, arrowScores: false, moveBadge: true, threatMarks: true,
      afkKeepAlive: true, playHidden: true, autoSavePgn: true, stopAfterLosses: 3,
      sessionMaxGames: 0
    }
  },
  {
    id: 'rapid',
    name: 'rapid',
    blurb: 'a steady search and normal delays for rapid',
    settings: {
      targetElo: 0, maxDepth: 16, moveTimeMs: 1500, multiPv: 6, humanSlackCp: 35,
      blunderShield: true, levelPlay: true, minThinkMs: 900, maxThinkMs: 4500,
      clockFloorSeconds: 15, showLines: 3, arrows: true, replyArrow: true,
      candidateArrows: true, arrowScores: true, moveBadge: true, threatMarks: true,
      afkKeepAlive: true, playHidden: true, autoSavePgn: true, stopAfterLosses: 3,
      sessionMaxGames: 0
    }
  },
  {
    id: 'classical',
    name: 'classical',
    blurb: 'deep search and long delays for classical games',
    settings: {
      targetElo: 0, maxDepth: 20, moveTimeMs: 2500, multiPv: 8, humanSlackCp: 20,
      blunderShield: true, levelPlay: true, minThinkMs: 1500, maxThinkMs: 6000,
      clockFloorSeconds: 20, showLines: 4, arrows: true, replyArrow: true,
      candidateArrows: true, arrowScores: true, moveBadge: true, threatMarks: true,
      afkKeepAlive: true, playHidden: true, autoSavePgn: true, stopAfterLosses: 3,
      sessionMaxGames: 0
    }
  },
  {
    id: 'afk',
    name: 'afk',
    blurb: 'unattended night session with no stop caps',
    settings: {
      targetElo: 0, maxDepth: 18, moveTimeMs: 1200, multiPv: 8, humanSlackCp: 40,
      blunderShield: true, levelPlay: true, minThinkMs: 900, maxThinkMs: 5200,
      clockFloorSeconds: 12, showLines: 3, arrows: true, replyArrow: true,
      candidateArrows: true, arrowScores: true, moveBadge: true, threatMarks: true,
      afkKeepAlive: true, playHidden: true, autoSavePgn: true, stopAfterLosses: 0,
      sessionMaxGames: 0
    }
  }
];

// Pinned to the release tag, not @main: this file is executed inside chess.com,
// so the bytes behind it must not change without a tag and a version bump.
const ENGINE_MIRROR = `https://cdn.jsdelivr.net/gh/${PROFILE.repo}@v1.165.0/vendor`;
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

