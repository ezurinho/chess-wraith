// ==UserScript==
// @name         CHESS WRAITH
// @namespace    chess.wraith
// @version      1.151.0
// @updateURL    https://github.com/ezurinho/chess-wraith/releases/latest/download/chess-wraith.meta.js
// @downloadURL  https://github.com/ezurinho/chess-wraith/releases/latest/download/chess-wraith.user.js
// @description  Human-paced Chess.com assistant: local Stockfish 19 NNUE, evaluation, candidate lines and auto-play that waits like a person and keeps playing, AFK, until you press Stop. One account, no passwords, no telemetry.
// @homepageURL  https://github.com/ezurinho/chess-wraith
// @supportURL   https://github.com/ezurinho/chess-wraith/issues
// @author       CHESS WRAITH
// @match        https://www.chess.com/*
// @icon         https://raw.githubusercontent.com/ezurinho/chess-wraith/main/assets/logo.svg
// @license      MIT
// @grant        none
// @run-at       document-idle
// @noframes
// ==/UserScript==

/*
===================================================================================
QUICK CONFIGURATION
===================================================================================

Everything adjustable lives in CONFIG, in src/10-config.js, and at runtime in the
panel's gear menu. Nothing is hidden:

  CONFIG.autoPlayOnLoad -> true: AUTO starts with the page and has no off switch;
                           the square Stop button pauses this tab.
  CONFIG.targetElo      -> strength requested from Stockfish (UCI_Elo); 0 follows
                           the signed-in account's own rating.
  CONFIG.maxDepth       -> search depth ceiling per position.
  CONFIG.moveTimeMs     -> search time ceiling per position.
  CONFIG.humanSlackCp   -> centipawns of slack used to pick a human-looking
                           move instead of always move #1.
  CONFIG.sessionMaxGames / sessionMaxMs -> 0 by default: the run continues until
                           Stop. Set a number to arm a cap.

AUTO and AFK are ON on first run and stay on across restarts; Stop (the square
button or Alt+Shift+S) is the only pause. Nothing is sent anywhere: the engine,
the board reader and the panel all run in this tab.
*/

(function () {
'use strict';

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


// Bump the engine pin and the NNUE verdict is re-earned: a new build may fix
// what the shim cannot do today. Keys are scoped to the mirror URL.
const NNUE_SKIP_KEY = 'chess-wraith-nnue-skip-v1';
const NNUE_SKIP_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function nnueSkipActive(raw, mirror, nowMs) {
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.mirror !== mirror) return false;
    const age = nowMs - Number(parsed.at || 0);
    return Number.isFinite(age) && age >= 0 && age < NNUE_SKIP_TTL_MS;
  } catch {
    return false;
  }
}

function readNnueSkip() {
  try {
    return nnueSkipActive(localStorage.getItem(NNUE_SKIP_KEY), ENGINE_MIRROR, Date.now());
  } catch {
    return false;
  }
}

function rememberNnueSkip() {
  try {
    localStorage.setItem(NNUE_SKIP_KEY, JSON.stringify({ mirror: ENGINE_MIRROR, at: Date.now() }));
  } catch {
    /* storage can be blocked; the four seconds are the whole cost */
  }
}

function forgetNnueSkip() {
  try {
    localStorage.removeItem(NNUE_SKIP_KEY);
  } catch {
    /* nothing to forget */
  }
}

// Median of a small sample. Used for an account's own pace and for the
// opponent's tempo: both are "what usually happens", not "what happened once".
function median(values) {
  if (!Array.isArray(values) || values.length === 0) return null;
  const sorted = values.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

// The Live panel reads the engine score as a position verdict. No score is a
// waiting state, not 0.00; a mate is a side and a count. The bar is White's
// share of the position, from 0 to 100, and never a gradient.
function evalRead(text) {
  const raw = String(text == null ? '' : text).trim();
  if (!raw || raw === '–' || raw === '-') {
    return { state: 'idle', side: 'Waiting', phrase: 'Open a game to read the position.', share: 50, score: '' };
  }
  const mate = /^([+-])M(\d+)$/.exec(raw);
  if (mate) {
    const white = mate[1] === '+';
    return { state: 'ready', side: white ? 'White' : 'Black', phrase: `mates in ${Number(mate[2])}`, share: white ? 100 : 0, score: raw };
  }
  const score = /^([+-]?)(\d+)(?:\.(\d{1,3}))?$/.exec(raw);
  if (!score) {
    return { state: 'ready', side: 'Score', phrase: 'score ready', share: 50, score: raw };
  }
  const sign = score[1] === '-' ? -1 : 1;
  const cp = sign * (Number(score[2]) * 100 + Number(((score[3] || '') + '00').slice(0, 2)));
  const abs = Math.abs(cp);
  const side = abs < 25 ? 'Level' : cp > 0 ? 'White' : 'Black';
  const phrase = abs < 25 ? 'level position' : abs < 100 ? 'a little better' : abs < 250 ? 'clearly better' : 'winning';
  const share = Math.max(0, Math.min(100, Math.round(50 + cp / 8)));
  return { state: 'ready', side, phrase, share, score: raw };
}

function pushBounded(list, value, cap) {
  const next = Array.isArray(list) ? list.slice() : [];
  if (Number.isFinite(value) && value > 0) next.push(Math.round(value));
  while (next.length > cap) next.shift();
  return next;
}
function versionParts(value) {
  const core = String(value == null ? '' : value).trim().replace(/^v/i, '').split(/[+-]/)[0];
  // Every part is digits only. `parseInt('2beta')` is 2 and `parseInt('')` is
  // NaN, so the old parser could read a version out of a label that is not one.
  if (!/^\d+(?:\.\d+)*$/.test(core)) return null;
  const parts = core.split('.').map((part) => Number(part));
  if (!parts.length || parts.some((n) => !Number.isSafeInteger(n) || n < 0)) return null;
  return parts;
}

// The GitHub release answer is JSON. Read the tag the API names; do not scan
// the body, because release notes can quote an older @version line and the
// panel would then report the wrong latest release.
function parseReleaseTag(value) {
  let data = value;
  if (typeof value === 'string') {
    try {
      data = JSON.parse(value);
    } catch {
      return '';
    }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return '';
  const raw = data.tag_name != null ? data.tag_name : data.version;
  const version = String(raw == null ? '' : raw).trim().replace(/^v/i, '');
  return versionParts(version) ? version : '';
}


// A check is due when there is no usable timestamp yet or the last one is old
// enough. Kept pure so the throttle can be tested without a clock.
function updateCheckDue(now, lastAt, minMs) {
  const current = Number(now);
  const last = Number(lastAt);
  if (!Number.isFinite(last) || last <= 0) return true;
  if (!Number.isFinite(current)) return false;
  return current - last >= (Number(minMs) > 0 ? Number(minMs) : 0);
}

// Strictly newer, or it is not an update: a meta file that cannot be parsed
// must never make the panel nag.
function versionNewer(next, current) {
  const a = versionParts(next);
  const b = versionParts(current);
  if (!a || !b) return false;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] || 0;
    const y = b[i] || 0;
    if (x !== y) return x > y;
  }
  return false;
}

// A manifest is the only update answer that carries proof of the bytes. Bad
// JSON, a missing hash or a size of zero is not "unverified but installable";
// it is no manifest at all, so the panel says unverified and never claims more.
function parseUpdateManifest(value) {
  let data = value;
  if (typeof value === 'string') {
    try {
      data = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const version = String(data.version == null ? '' : data.version).trim().replace(/^v/i, '');
  if (!versionParts(version)) return null;
  const size = Number(data.size);
  const sha256 = String(data.sha256 == null ? '' : data.sha256).trim().toLowerCase();
  const file = data.file == null ? 'chess-wraith.user.js' : String(data.file);
  if (!Number.isSafeInteger(size) || size <= 0) return null;
  if (!/^[a-f0-9]{64}$/.test(sha256)) return null;
  if (file !== 'chess-wraith.user.js') return null;
  return { version, size, sha256, file };
}

// The release body is written for a changelog, not for a 300 px card. Keep
// the first line that is not a heading, strip markdown links and emphasis,
// and cut at 120 characters so the panel never grows a wall of text.
function shortenReleaseNote(body) {
  const lines = String(body == null ? '' : body).split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !/^#{1,6}(\s|$)/.test(line));
  if (!lines.length) return '';
  return lines[0]
    .replace(/^[-*]\s+/, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[`*_]/g, '')
    .slice(0, 120);
}

// The update download URL comes from the release itself: the asset GitHub
// publishes for this file, not a guessed name. Only github.com release URLs
// for this repo are accepted, so a malformed API answer cannot send the
// browser somewhere else. A missing asset list reads as no URL (the caller
// falls back to the latest/download path, which GitHub redirects to the tag).
function releaseAssetUrl(payload, repo, assetName) {
  let data = payload;
  if (typeof payload === 'string') {
    try { data = JSON.parse(payload); } catch { return ''; }
  }
  const assets = data && Array.isArray(data.assets) ? data.assets : [];
  const wanted = String(assetName || '');
  const hit = assets.find((a) => a && typeof a === 'object' && a.name === wanted)
    || assets.find((a) => a && typeof a === 'object' && typeof a.name === 'string' && a.name.endsWith('.user.js'));
  const url = hit && typeof hit.browser_download_url === 'string' ? hit.browser_download_url.trim() : '';
  const prefix = `https://github.com/${repo}/releases/download/`;
  return url.startsWith(prefix) ? url : '';
}

// GitHub computes a SHA-256 digest for every release asset at upload time and
// returns it as "sha256:<hex>". Only that exact shape counts as proof.
function parseAssetDigest(value) {
  const raw = String(value == null ? '' : value).trim().toLowerCase();
  const match = /^sha256:([a-f0-9]{64})$/.exec(raw);
  return match ? match[1] : '';
}

// The digest of the userscript asset in a release API answer. A missing or
// malformed digest is empty, never a guess.
function releaseAssetDigest(payload, assetName) {
  let data = payload;
  if (typeof payload === 'string') {
    try { data = JSON.parse(payload); } catch { return ''; }
  }
  const assets = data && Array.isArray(data.assets) ? data.assets : [];
  const wanted = String(assetName || '');
  const hit = assets.find((a) => a && typeof a === 'object' && a.name === wanted)
    || assets.find((a) => a && typeof a === 'object' && typeof a.name === 'string' && a.name.endsWith('.user.js'));
  return hit ? parseAssetDigest(hit.digest) : '';
}

// One SHA256SUMS line for a file name: "<64 hex>  name" or "<64 hex> *name".
function parseSha256Sums(text, name) {
  const wanted = String(name || '');
  for (const line of String(text == null ? '' : text).split(/\r?\n/)) {
    const match = /^([a-f0-9]{64})\s+\*?(.+?)\s*$/i.exec(line.trim());
    if (match && match[2] === wanted) return match[1].toLowerCase();
  }
  return '';
}

// The first bytes of a userscript as text, enough for the @name and @version
// header lines.
function decodeHead(bytes, max) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  const slice = data.slice(0, Math.min(data.length, max || 1024));
  if (typeof TextDecoder === 'function') return new TextDecoder('utf-8').decode(slice);
  let out = '';
  for (let i = 0; i < slice.length; i += 1) out += String.fromCharCode(slice[i]);
  return out;
}

// SHA-256 as lowercase hex. WebCrypto is the only implementation: a browser
// without it gets an empty string and the update is refused (fail closed).
async function sha256Hex(bytes) {
  if (typeof crypto === 'undefined' || !crypto.subtle || typeof crypto.subtle.digest !== 'function') return '';
  try {
    const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return '';
  }
}

// Proof of the bytes before anything is installed: size, SHA-256 from the
// release manifest, the GitHub asset digest when the API gave one, and the
// @name / @version header inside the file. Any failed check returns ok:false
// and the caller must not offer or open the install link.
async function verifyUpdateArtifact(bytes, manifest, options) {
  const opts = options || {};
  const expected = parseUpdateManifest(manifest);
  if (!expected) return { ok: false, error: 'bad manifest' };
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  if (!data.length) return { ok: false, error: 'empty file' };
  if (data.length !== expected.size) return { ok: false, error: 'size mismatch' };
  const head = decodeHead(data, 1024);
  const name = /^\/\/\s*@name\s+(.+?)\s*$/m.exec(head);
  if (!name || name[1] !== 'CHESS WRAITH') return { ok: false, error: 'bad name' };
  const version = /^\/\/\s*@version\s+([0-9]+\.[0-9]+\.[0-9]+)\s*$/m.exec(head);
  if (!version || version[1] !== expected.version) return { ok: false, error: 'version mismatch' };
  const actual = await sha256Hex(data);
  if (!actual) return { ok: false, error: 'no sha256' };
  if (actual !== expected.sha256) return { ok: false, error: 'sha256 mismatch' };
  if (opts.digest) {
    const raw = String(opts.digest).trim().toLowerCase();
    const digest = parseAssetDigest(raw) || (/^[a-f0-9]{64}$/.test(raw) ? raw : '');
    if (!digest) return { ok: false, error: 'bad digest' };
    if (digest !== actual) return { ok: false, error: 'digest mismatch' };
  }
  if (opts.sums) {
    const raw = String(opts.sums).trim();
    const sums = /^[a-f0-9]{64}$/i.test(raw) ? raw.toLowerCase() : parseSha256Sums(raw, 'chess-wraith.user.js');
    if (!sums) return { ok: false, error: 'bad sums' };
    if (sums !== actual) return { ok: false, error: 'sums mismatch' };
  }
  return { ok: true, sha256: actual, size: data.length, version: expected.version };
}

// A short changelog line for the announced version, read from CHANGELOG.md on
// raw GitHub when the release API is rate limited and has no body for us.
// Only the section that names this exact version counts; an unknown version
// returns empty instead of borrowing the previous release's note.
function changelogNoteFor(markdown, version) {
  const wanted = String(version || '').replace(/^v/i, '');
  if (!wanted) return '';
  const lines = String(markdown || '').replace(/\r\n?/g, '\n').split('\n');
  let inside = false;
  for (const line of lines) {
    const heading = /^##\s+v?([\d.]+)/.exec(line);
    if (heading) {
      if (inside) break;
      inside = heading[1] === wanted;
      continue;
    }
    if (!inside) continue;
    const bullet = /^\s*[-*]\s+(.+)$/.exec(line);
    if (bullet) return shortenReleaseNote(bullet[1]);
  }
  return '';
}

// Two tabs of the same browser must not drive the same board. The lease is a
// heartbeat; whoever holds a fresh one keeps the wheel, a closed tab expires.
function tabLeaseDecision(entry, now, ttlMs, myId) {
  if (!entry || typeof entry !== 'object') return 'claim';
  const at = Number(entry.at);
  if (typeof entry.id !== 'string' || !entry.id || !Number.isFinite(at)) return 'claim';
  if (!(now - at <= ttlMs)) return 'claim';
  return entry.id === myId ? 'renew' : 'passive';
}

// A swallowed click is not a stopped session. Three growing attempts cover the ad
// overlay, the promotion dialog that painted late and the board that was still
// animating; after that the click is the problem and saying so is honest.
function moveRetryPlan(attempt) {
  const n = Math.max(1, Math.floor(Number(attempt) || 1));
  if (n > 3) return { retry: false, delayMs: 0 };
  return { retry: true, delayMs: 900 * n };
}

// A hidden tab gets its timers batched: the 2 s scan can come back a minute late.
// That is the browser, not the board, and knowing it is the difference between
// "the script stalled" and "keep the tab visible".
function throttleDecision(opts) {
  const o = opts || {};
  if (!o.hidden) return false;
  const lag = Number(o.lagMs);
  const expected = Number(o.expectedMs);
  if (!Number.isFinite(lag) || !Number.isFinite(expected) || expected <= 0) return false;
  return lag > Math.max(2500, expected * 1.8);
}

// Should the idle tick arm a move right now? A finished game is the trap: the
// board does not change when the clock runs out, so the last analysis still
// matches the last position and the turn still looks ours.
function autoArmDecision(opts) {
  const o = opts || {};
  if (!o.autoPlay || o.thinking || o.autoTimer || o.retryTimer) return false;
  if (o.gameOver) return false;
  if (!o.analysisFen || !o.snapshotFen || o.analysisFen !== o.snapshotFen) return false;
  return Boolean(o.ourTurn);
}

// A move landed on our own turn that we did not click: a human took over, or
// another tab played. A guessed turn never fires this, only a certain one.
function foreignMoveSeen(opts) {
  const o = opts || {};
  if (!o.prevCertain || !o.nextCertain) return false;
  if (!o.prevMine || o.nextMine) return false;
  // A board with no clocks is an analysis board: the turn is a guess there, so
  // never accuse the user of moving on it.
  if (!o.hasClock) return false;
  if (!o.plyAdvanced) return false;
  return !o.matchedOurGrid;
}

// The last move is labelled from the centipawns it lost. The names follow the
// Chess.com game review words, but the measure is the engine loss this script
// already records: 0-10 clean, 11-25 good, 26-50 inaccuracy, 51-100 mistake.
// Above 100 is a blunder. It says "clean", not "best": the script did not
// compare the move with the engine's top choice here.
function moveQuality(loss) {
  if (loss === null || loss === undefined || typeof loss === 'boolean') return null;
  if (typeof loss === 'string' && loss.trim() === '') return null;
  const cp = Number(loss);
  if (!Number.isFinite(cp) || cp < 0) return null;
  if (cp <= 10) return { label: 'clean', tone: 'good' };
  if (cp <= 25) return { label: 'good', tone: 'good' };
  if (cp <= 50) return { label: 'inaccuracy', tone: 'warn' };
  if (cp <= 100) return { label: 'mistake', tone: 'bad' };
  return { label: 'blunder', tone: 'bad' };
}

// The move number as the Moves card prints it: white `12.`, black `12…`.
// Ply 1 is move 1 for white, ply 2 is move 1 for black: the side is the last
// word, never the ply parity, because a log can start from a later position.
function moveNumberLabel(ply, side) {
  const n = Math.max(1, Math.ceil((Number(ply) || 1) / 2));
  return side === 'b' ? `${n}…` : `${n}.`;
}

// One line of game review over the graded moves: how many landed in each
// quality band and which move cost the most. A move with no loss is a missing
// sample, not a clean move, so it stays out of every band and is counted as
// unrated. The worst move is the largest loss; a tie goes to the earlier ply,
// so the move that started the slide is the one named, not its repeat.
function moveLogSummary(log) {
  const bands = { clean: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 };
  const entries = Array.isArray(log) ? log : [];
  let scored = 0;
  let worst = null;
  for (const item of entries) {
    if (!item || typeof item !== 'object') continue;
    const quality = moveQuality(item.loss);
    if (!quality) continue;
    const loss = Math.round(Number(item.loss));
    const ply = Math.max(0, Math.round(Number(item.ply) || 0));
    scored += 1;
    bands[quality.label] += 1;
    if (!worst || loss > worst.loss || (loss === worst.loss && ply < worst.ply)) {
      worst = {
        ply,
        side: item.side === 'b' ? 'b' : 'w',
        san: typeof item.san === 'string' ? item.san : '',
        loss,
        label: quality.label
      };
    }
  }
  return { moves: entries.length, scored, unrated: entries.length - scored, ...bands, worst };
}

// The phase a move belongs to, from material first and the move number second.
// Ten men or fewer is an endgame; the first 16 plies are the opening; the rest
// is the middle game. The same material cut phaseTimeScale already uses.
function gamePhaseFor(fen, ply) {
  const field = String(fen || '').split(' ')[0];
  const men = (field.match(/[prnbqkPRNBQK]/g) || []).length;
  if (men > 0 && men <= 10) return 'endgame';
  const n = Math.max(0, Number(ply) || 0);
  if (n > 0 && n <= 16) return 'opening';
  return 'middle';
}

// Endgame types from the material on the board: the biggest piece left names
// the ending. A position with more than ten men is not an endgame yet, and a
// board with no men is not a type.
const ENDGAME_TYPES = ['queen', 'rook', 'bishop', 'knight', 'pawn'];
const ENDGAME_LABELS = { queen: 'Queen', rook: 'Rook', bishop: 'Bishop', knight: 'Knight', pawn: 'Pawn' };
function endgameTypeFromFen(fen) {
  const field = String(fen || '').split(' ')[0];
  const men = field.match(/[prnbqkPRNBQK]/g) || [];
  if (!men.length || men.length > 10) return '';
  const text = men.join('').toLowerCase();
  if (text.includes('q')) return 'queen';
  if (text.includes('r')) return 'rook';
  if (text.includes('b')) return 'bishop';
  if (text.includes('n')) return 'knight';
  if (text.includes('p')) return 'pawn';
  return '';
}

// Which piece moved, from the SAN the Moves card already prints. Castling
// starts with O and moves the king; pawn moves carry no leading piece letter.
function gamePieceFor(san) {
  const text = String(san || '').trim();
  if (/^[O0]/.test(text)) return 'king';
  const first = text.charAt(0);
  if (first === 'K') return 'king';
  if (first === 'Q') return 'queen';
  if (first === 'R') return 'rook';
  if (first === 'B') return 'bishop';
  if (first === 'N') return 'knight';
  return 'pawn';
}

const REVIEW_PHASE_NAMES = { opening: 'opening', middle: 'middle game', endgame: 'endgame' };
const REVIEW_PIECE_NAMES = {
  pawn: 'pawn moves', knight: 'knight moves', bishop: 'bishop moves',
  rook: 'rook moves', queen: 'queen moves', king: 'king moves'
};

// A UCI move from the move log or from storage: four squares and an optional
// promotion piece. Anything else is not a move and is dropped.
function uciMoveText(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  return /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(text) ? text : '';
}

// A FEN from the move log or from storage: eight ranks, the side to move and
// the rest of the fields. A position that cannot be replayed is dropped.
function fenText(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text || text.length > 100) return '';
  const parts = text.split(/\s+/);
  if (parts.length < 6 || parts[0].split('/').length !== 8) return '';
  return /^[rnbqkpRNBQKP1-8\/]+ [wb] [KQkq-]+ [a-h1-8-]+ \d+ \d+$/.test(text) ? text : '';
}

// How many graded moves of our own a game needs before "did not castle" is a
// real answer: a game that ended on move 4 never had the chance to castle.
const CASTLE_MIN_MOVES = 10;

// Did our side castle in this game? The move log holds our own graded moves
// with the SAN the board would show, so a castling move reads O-O or O-O-O
// (with a check or mate suffix when it gives one). A game with no castling
// move and fewer than ten of our moves is not a sample and returns null.
function castleFromLog(entries, color) {
  const list = Array.isArray(entries) ? entries : [];
  const mine = color === 'black' ? 'b' : color === 'white' ? 'w' : '';
  let moves = 0;
  let found = null;
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    if (mine && item.side !== mine) continue;
    if (!mine && item.side !== 'w' && item.side !== 'b') continue;
    moves += 1;
    if (found) continue;
    const san = typeof item.san === 'string' ? item.san.trim() : '';
    const clean = san.replace(/[+#]+$/, '');
    if (clean === 'O-O' || clean === 'O-O-O') {
      found = { side: clean === 'O-O' ? 'short' : 'long', ply: Math.max(0, Math.round(Number(item.ply) || 0)) };
    }
  }
  if (found) return found;
  return moves >= CASTLE_MIN_MOVES ? { side: 'none', ply: 0 } : null;
}

// One game in a glance: counts per quality band, accuracy from the per-move
// numbers already stored, the worst move, and the single costliest pattern
// among three lenses: phase, piece and time pressure (30 seconds or less).
// Only inaccuracies, mistakes and blunders count as errors; a clean game has
// no pattern instead of an invented one.
function gameReview(log, opts = {}) {
  const entries = Array.isArray(log) ? log : [];
  const extra = opts && typeof opts === 'object' ? opts : {};
  const bands = { clean: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 };
  const groups = new Map();
  const group = (key, label, lens) => {
    if (!groups.has(key)) groups.set(key, { key, label, lens, lost: 0, moves: 0, errors: 0 });
    return groups.get(key);
  };
  const add = (g, loss, error) => {
    g.lost += loss;
    g.moves += 1;
    if (error) g.errors += 1;
  };
  let scored = 0;
  let worst = null;
  let accuracySum = 0;
  let accuracyCount = 0;
  // Every inaccuracy, mistake and blunder in order of play, with the move that
  // was played, what it cost and (when the chooser knew it) the better move.
  // This is the marked error list a post-game review reads; good moves stay out.
  const flagged = [];
  // Evaluation curve: every graded move keeps the eval before and after it
  // (White's centipawns), so the review card can draw who was winning move by
  // move without re-running the engine.
  const curve = [];
  const timeBucket = () => ({ moves: 0, errors: 0, blunders: 0, lost: 0, accuracySum: 0, accuracyMoves: 0 });
  const timePressure = { timed: 0, under30: timeBucket(), under15: timeBucket() };
  // Endgame type from the first endgame position in the log, or from the final
  // board when the game ended in an endgame. Punishing counts the opponent
  // blunders we had a move to answer and what that move did.
  let endgameFen = '';
  const punish = { chances: 0, punished: 0, gaveBack: 0 };
  for (const item of entries) {
    if (!item || typeof item !== 'object') continue;
    const ply = Math.max(0, Math.round(Number(item.ply) || 0));
    const phase = Object.prototype.hasOwnProperty.call(REVIEW_PHASE_NAMES, item.phase)
      ? item.phase
      : (ply > 0 && ply <= 16 ? 'opening' : 'middle');
    if (!endgameFen && phase === 'endgame') {
      const fen = fenText(item.fen);
      if (fen) endgameFen = fen;
    }
    const oppLoss = typeof item.oppLoss === 'number' && Number.isFinite(item.oppLoss) ? item.oppLoss : null;
    if (oppLoss !== null && oppLoss >= 100) {
      punish.chances += 1;
      const answer = moveQuality(item.loss);
      if (answer && (answer.label === 'clean' || answer.label === 'good' || answer.label === 'inaccuracy')) punish.punished += 1;
      else if (answer && answer.label === 'blunder') punish.gaveBack += 1;
    }
  }
  if (!endgameFen) {
    const finalFen = fenText(extra.finalFen);
    if (finalFen && gamePhaseFor(finalFen, 0) === 'endgame') endgameFen = finalFen;
  }
  const endgameType = endgameFen ? endgameTypeFromFen(endgameFen) : '';
  const endgame = endgameType ? { type: endgameType } : null;
  for (const item of entries) {
    if (!item || typeof item !== 'object') continue;
    const quality = moveQuality(item.loss);
    if (!quality) continue;
    const loss = Math.round(Number(item.loss));
    const ply = Math.max(0, Math.round(Number(item.ply) || 0));
    const error = quality.label === 'inaccuracy' || quality.label === 'mistake' || quality.label === 'blunder';
    const accuracyValue = typeof item.accuracy === 'number' && Number.isFinite(item.accuracy) && item.accuracy >= 0 && item.accuracy <= 100
      ? item.accuracy
      : null;
    scored += 1;
    bands[quality.label] += 1;
    if (accuracyValue !== null) {
      accuracySum += accuracyValue;
      accuracyCount += 1;
    }
    if (!worst || loss > worst.loss || (loss === worst.loss && ply < worst.ply)) {
      worst = {
        ply,
        side: item.side === 'b' ? 'b' : 'w',
        san: typeof item.san === 'string' ? item.san : '',
        loss,
        label: quality.label
      };
    }
    if (curve.length < 120 && Number.isFinite(item.beforeCp) && Number.isFinite(item.afterCp)) {
      curve.push({
        ply,
        side: item.side === 'b' ? 'b' : 'w',
        san: typeof item.san === 'string' ? item.san.slice(0, 12) : '',
        before: evalClampCp(item.beforeCp),
        after: evalClampCp(item.afterCp),
        loss,
        label: quality.label
      });
    }
    if (error) {
      const row = {
        ply,
        side: item.side === 'b' ? 'b' : 'w',
        san: typeof item.san === 'string' ? item.san.slice(0, 12) : '',
        loss,
        label: quality.label,
        best: typeof item.best === 'string' ? item.best.slice(0, 12) : ''
      };
      // The position before the move, the move and the best move, when the log
      // kept them: the retry card replays the position and the why line reads
      // it. A row without them keeps its old shape instead of empty keys.
      const fen = fenText(item.fen);
      const uci = uciMoveText(item.uci);
      const bestUci = uciMoveText(item.bestUci);
      if (fen) row.fen = fen;
      if (uci) row.uci = uci;
      if (bestUci) row.bestUci = bestUci;
      // Why the move was bad, when the position before it was kept: a row
      // without a reason keeps its old shape instead of carrying an empty key.
      const why = typeof mistakeWhy === 'function' && fen && uci
        ? mistakeWhy(fen, uci, bestUci)
        : '';
      if (why) row.why = why;
      flagged.push(row);
    }
    const phase = Object.prototype.hasOwnProperty.call(REVIEW_PHASE_NAMES, item.phase)
      ? item.phase
      : (ply > 0 && ply <= 16 ? 'opening' : 'middle');
    const piece = Object.prototype.hasOwnProperty.call(REVIEW_PIECE_NAMES, item.piece)
      ? item.piece
      : gamePieceFor(item.san);
    add(group('phase:' + phase, REVIEW_PHASE_NAMES[phase], 'phase'), loss, error);
    add(group('piece:' + piece, REVIEW_PIECE_NAMES[piece], 'piece'), loss, error);
    const rawClock = item.clock;
    const clock = rawClock !== null && rawClock !== undefined && rawClock !== '' && Number.isFinite(Number(rawClock))
      ? Number(rawClock)
      : null;
    const low = clock !== null && clock <= 30;
    add(group(low ? 'time:low' : 'time:normal', low ? 'time pressure' : 'normal clock', 'time'), loss, error);
    if (clock !== null) {
      timePressure.timed += 1;
      for (const [bucket, limit] of [['under30', 30], ['under15', 15]]) {
        if (clock > limit) continue;
        const row = timePressure[bucket];
        row.moves += 1;
        row.lost += loss;
        if (error) row.errors += 1;
        if (quality.label === 'blunder') row.blunders += 1;
        if (accuracyValue !== null) {
          row.accuracySum += accuracyValue;
          row.accuracyMoves += 1;
        }
      }
    }
  }
  const packTimeBucket = (row) => ({
    moves: row.moves,
    errors: row.errors,
    blunders: row.blunders,
    lost: row.lost,
    accuracy: row.accuracyMoves
      ? Math.round((row.accuracySum / row.accuracyMoves) * 10) / 10
      : null,
    accuracyMoves: row.accuracyMoves
  });
  const lensOrder = { phase: 0, piece: 1, time: 2 };
  const pattern = [...groups.values()]
    .filter((g) => g.errors > 0)
    .sort((a, b) => b.lost - a.lost
      || b.errors - a.errors
      || b.moves - a.moves
      || lensOrder[a.lens] - lensOrder[b.lens]
      || a.key.localeCompare(b.key))[0] || null;
  // The same phase groups the pattern competes over, one row per phase. A
  // phase with no graded move keeps its zero: an untouched endgame is not a
  // missing sample, it is a game that ended before the endgame.
  const phases = {};
  for (const key of ['opening', 'middle', 'endgame']) {
    const g = groups.get('phase:' + key);
    phases[key] = g
      ? { lost: g.lost, errors: g.errors, moves: g.moves }
      : { lost: 0, errors: 0, moves: 0 };
  }
  // The same rows for the piece that moved. A piece with no graded move keeps
  // its zero; the archive adds these up across games to name the piece that
  // keeps costing material.
  const pieces = {};
  for (const key of ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king']) {
    const g = groups.get('piece:' + key);
    pieces[key] = g
      ? { lost: g.lost, errors: g.errors, moves: g.moves }
      : { lost: 0, errors: 0, moves: 0 };
  }
  const castle = castleFromLog(entries, extra.color);
  return {
    moves: entries.length,
    scored,
    unrated: entries.length - scored,
    ...bands,
    errors: bands.inaccuracy + bands.mistake + bands.blunder,
    accuracy: accuracyCount ? Math.round((accuracySum / accuracyCount) * 10) / 10 : null,
    // Round 83: the rival's accuracy from the same lichess curve (null when
    // no rival move was measured) and the opening line the game followed, so
    // the review card can show both without re-reading the engine.
    accuracyOpp: (typeof meanAccuracy === 'function' ? meanAccuracy(extra.oppAccuracy) : null),
    opening: typeof extra.opening === 'string' ? extra.opening.slice(0, 48) : '',
    worst,
    curve,
    flagged: flagged.sort((a, b) => a.ply - b.ply || a.loss - b.loss).slice(0, 12),
    phases,
    pieces,
    timePressure: {
      timed: timePressure.timed,
      under30: packTimeBucket(timePressure.under30),
      under15: packTimeBucket(timePressure.under15)
    },
    pattern: pattern
      ? { key: pattern.key, label: pattern.label, lens: pattern.lens, lost: pattern.lost, errors: pattern.errors, moves: pattern.moves }
      : null,
    castle,
    endgame,
    punish
  };
}

// An eval point is clamped to +/-1000 cp so one mate score cannot flatten the
// rest of the curve into a straight line.
function evalClampCp(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(Math.max(-1000, Math.min(1000, n)));
}

// Points for the evaluation graph, in White's centipawns: before and after
// every graded move, ordered by ply, with the errors marked so the chart can
// dot them. `liveCp` adds the engine read of the position on the board now.
function evalCurvePoints(entries, opts = {}) {
  const rows = Array.isArray(entries) ? entries.slice() : [];
  rows.sort((a, b) => (Number(a && a.ply) || 0) - (Number(b && b.ply) || 0));
  const points = [];
  const marks = [];
  let lastPly = -1;
  for (const item of rows) {
    if (!item || typeof item !== 'object') continue;
    const before = item.beforeCp !== undefined ? Number(item.beforeCp) : Number(item.before);
    const after = item.afterCp !== undefined ? Number(item.afterCp) : Number(item.after);
    if (!Number.isFinite(before) && !Number.isFinite(after)) continue;
    let ply = Math.round(Number(item.ply) || 0);
    if (ply <= lastPly) ply = lastPly + 1;
    const start = Number.isFinite(before) ? before : after;
    const end = Number.isFinite(after) ? after : before;
    if (!points.length) points.push({ ply: Math.max(0, ply - 1), cp: evalClampCp(start) });
    points.push({ ply, cp: evalClampCp(end) });
    // A live graded log carries the loss, not the label: the review stores
    // the label later, so the live graph has to classify the same way.
    const q = item.label ? null : moveQuality(item.loss);
    const label = item.label || (q ? q.label : '');
    if (label === 'inaccuracy' || label === 'mistake' || label === 'blunder') {
      marks.push({ ply, cp: evalClampCp(end), label, san: typeof item.san === 'string' ? item.san : '' });
    }
    lastPly = ply;
  }
  const live = opts.liveCp === null || opts.liveCp === undefined ? NaN : Number(opts.liveCp);
  if (Number.isFinite(live)) points.push({ ply: lastPly >= 0 ? lastPly + 1 : 0, cp: evalClampCp(live), live: true });
  return { points, marks };
}

// Material is the honest phase signal: the piece count is what the position is
// made of, while the move number lies the moment a piece is traded.
function phaseTimeScale(fen, ply) {
  const field = String(fen || '').split(' ')[0];
  const men = (field.match(/[prnbqkPRNBQK]/g) || []).length;
  if (!men) return 1;
  if (men <= 10) return 1.35;
  if (men <= 16) return 1.15;
  if (Number(ply) > 0 && Number(ply) <= 16) return 0.85;
  return 1;
}

// A conversion is where a lost half-pawn decides the game, and an opening book
// move does not need 700 ms of search. The ceiling stays where the engine's
// watchdog expects it.
function phaseMoveTime(baseMs, fen, ply) {
  const base = clampInt(baseMs, 120, 6000, 700);
  return clampInt(Math.round(base * phaseTimeScale(fen, ply)), 150, 5000, base);
}

// "checked 3h ago" reads better than "checked 187m ago".
function formatAge(ms) {
  const delta = Number(ms);
  if (!Number.isFinite(delta) || delta < 0) return 'never';
  if (delta < 60000) return 'just now';
  const minutes = Math.round(delta / 60000);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

// The promotion dialog appears after the drop, and how late depends on the
// machine, so it is polled. But a promotion with two seconds left cannot spend
// most of that poll waiting: the budget scales with the clock, same as the
// search does.
function promotionPollPlan(clockSeconds) {
  const clock = Number(clockSeconds);
  if (!Number.isFinite(clock) || clock <= 0 || clock > 8) return { attempts: 8, pauseMs: 120 };
  const pauseMs = clock < 4 ? 40 : 80;
  const budget = Math.max(150, Math.round(clock * 350));
  return { attempts: Math.max(2, Math.min(8, Math.round(budget / pauseMs))), pauseMs };
}

// A tab you left at midnight should be able to tell you what happened while
// you were away. Five entries, newest last, consecutive repeats collapsed so a
// retry loop cannot flush the history it is supposed to explain.
function pushEvent(events, text, at, limit = 5) {
  const list = Array.isArray(events) ? events.slice() : [];
  const label = String(text == null ? '' : text).trim();
  if (!label) return list;
  const cap = Math.max(1, Math.round(Number(limit) || 5));
  const last = list[list.length - 1];
  if (last && last.text === label) return list;
  list.push({ at: Number(at) || 0, text: label });
  while (list.length > cap) list.shift();
  return list;
}

// 24-hour `HH:MM` for the history line, in the page's own timezone.
function eventClock(at) {
  const when = new Date(Number(at) || 0);
  const hh = String(when.getHours()).padStart(2, '0');
  const mm = String(when.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

// A persisted history outlives midnight, so today's line reads `14:03` and an
// older one keeps its date: an AFK night is exactly when that distinction
// matters.
function eventLabel(at, now) {
  const when = new Date(Number(at) || 0);
  const today = new Date(Number(now) || 0);
  const sameDay = when.getFullYear() === today.getFullYear() &&
    when.getMonth() === today.getMonth() &&
    when.getDate() === today.getDate();
  if (sameDay) return eventClock(at);
  const dd = String(when.getDate()).padStart(2, '0');
  const mm = String(when.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm} ${eventClock(at)}`;
}

// A session's score is a claim about games that were played, so a stored value
// is rounded and clamped; anything else is zeros.
function normalizeResults(raw) {
  const pick = (value) => Math.min(999, Math.max(0, Math.round(Number(value) || 0)));
  return raw && typeof raw === 'object'
    ? { win: pick(raw.win), loss: pick(raw.loss), draw: pick(raw.draw) }
    : { win: 0, loss: 0, draw: 0 };
}

// The session limit is a safety valve, and a reload used to reset it: arrive
// next morning and "3 h / 10 games" had quietly become a fresh start, so a
// Tampermonkey update at 03:00 could keep the account playing until dawn.
// Resumed only while the run is still plausibly the same one — a tab opened
// the next day is a new session, not a 19-hour one.
function resumeSession(stored, now, maxMs) {
  const at = Number(now) || 0;
  const ttl = Math.max(0, Number(maxMs) || 0) || 12 * 3600 * 1000;
  const startedAt = Number(stored && stored.startedAt) || 0;
  const games = Math.max(1, Math.round(Number(stored && stored.games) || 1));
  // The last game the score already counted. Without it a reload with the
  // game-over dialog still on screen counted that game a second time.
  const storedResults = normalizeResults(stored && stored.results);
  const scoredTotal = storedResults.win + storedResults.loss + storedResults.draw;
  // A corrupt or half-written record cannot name a game that the stored score
  // does not contain: the old number survived a stopped run and made the next
  // game with that number silent. Cap it to the games and results it proves.
  const scored = Math.min(games, scoredTotal,
    Math.max(0, Math.round(Number(stored && stored.resultGame) || 0)));
  if (!startedAt || startedAt > at + 60000 || at - startedAt > ttl) {
    return { startedAt: at, games: 1, resumed: false, results: normalizeResults(null), resultGame: 0 };
  }
  return { startedAt, games, resumed: true, results: storedResults, resultGame: scored };
}

// A store that is blocked or full loses the settings and the night card on the
// next load. One probe answers which of the three states it is in, and the
// answer is kept for a minute: the Info view paints on every scan.
let storageCheck = { at: 0, text: '' };
function storageProbe(now = Date.now()) {
  const clock = Number(now) || 0;
  if (storageCheck.text && clock - storageCheck.at < 60000) return storageCheck.text;
  let text = 'writable';
  try {
    localStorage.setItem('chess-wraith-probe', '1');
    localStorage.removeItem('chess-wraith-probe');
  } catch (error) {
    text = error && error.name === 'QuotaExceededError' ? 'full' : 'blocked';
  }
  storageCheck = { at: clock, text };
  return text;
}

// A search that never answers must not wedge the panel forever. The budget is
// generous relative to the request so a slow-but-working search still finishes.
function searchBudgetMs(job) {
  const movetime = clampInt(job && job.moveTimeMs, 120, 6000, 700);
  const base = movetime * 6 + 6000;
  const clock = Number(job && job.clockSeconds);
  // Half the clock is already lost. Waiting longer than that for an engine that
  // may be dead costs the game, not the move. The floor reserve is kept out of
  // the watchdog budget too, so a slow search cannot spend the safety margin.
  if (!Number.isFinite(clock) || clock <= 0) return base;
  const floor = clampInt(job && job.clockFloorSeconds, 0, 120, 0);
  const reserve = Math.min(floor, clock * 0.35);
  const spendable = Math.max(0, clock - reserve);
  return Math.min(base, Math.max(900, Math.round(spendable * 600)));
}

// How long this move is allowed to search. The published budget assumes a full
// clock; with four seconds left, a 900 ms search plus the click is a flag.
// `floorSeconds` keeps a time reserve untouched: the search may spend at most
// an eighth of what is left after the reserve, so the click and the visible
// pause still fit.
function clockBoundMoveTime(moveTimeMs, clockSeconds, floorSeconds = 0) {
  const move = clampInt(moveTimeMs, 120, 6000, 700);
  const clock = Number(clockSeconds);
  if (!Number.isFinite(clock) || clock <= 0) return move;
  const floor = clampInt(floorSeconds, 0, 120, 0);
  const reserve = Math.min(floor, clock * 0.35);
  const spendable = Math.max(0, clock - reserve);
  return Math.max(150, Math.min(move, Math.round(spendable * 125)));
}

// One place that turns the clock on the page into a plan the panel and the
// chooser can read: reserved time, spendable time, the search budget and a
// three-level state. No clock returns an inactive plan with null fields.
function clockPlan(clockSeconds, cfg = {}) {
  const clock = Number(clockSeconds);
  if (!Number.isFinite(clock) || clock <= 0) {
    return { active: false, clock: null, floor: 0, reserve: 0, spendable: 0, moveMs: null, state: 'none' };
  }
  const floor = clampInt(cfg.clockFloorSeconds, 3, 120, 12);
  const reserve = Math.min(floor, clock * 0.35);
  const spendable = Math.max(0, clock - reserve);
  const moveMs = clockBoundMoveTime(cfg.moveTimeMs, clock, floor);
  const state = clock <= floor ? 'low' : clock <= floor * 3 ? 'watch' : 'ok';
  return { active: true, clock, floor, reserve, spendable, moveMs, state };
}

// The delay is the gap a person leaves between the opponent's move and their
// own, and the search already lives inside that gap: waiting the whole delay
// after the engine answers doubles the interval the account is supposed to keep
// (700 ms search against a 700 ms bullet median is a 2x tell and 28 s of clock
// in a 40-move game). The visible part is what is left of the target.
function visibleDelayMs(targetMs, spentMs) {
  const target = Math.max(0, Number(targetMs) || 0);
  const spent = Math.max(0, Number(spentMs) || 0);
  return Math.max(120, Math.round(target - spent));
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const clampInt = (v, lo, hi, fallback) => {
  const n = Number.parseInt(v, 10);
  return Number.isNaN(n) ? fallback : clamp(n, lo, hi);
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const rand = (lo, hi) => lo + Math.random() * (hi - lo);
const gaussian = () => (Math.random() + Math.random() + Math.random()) / 3 - 0.5;

// Skill Level 0..20 is all the bundled 2019 engine honours; map the target Elo
// onto it so a "Club" preset is actually weaker, not just more random.
function eloToSkill(elo) {
  const value = Number(elo);
  if (!Number.isFinite(value) || value <= 0) return 20;
  const clamped = clamp(value, 1320, 3190);
  return Math.round(((clamped - 1320) / (3190 - 1320)) * 20);
}

// Stockfish's UCI_Elo stops at 1320: a 900-rated account cannot be asked for.
// The engine plays at the floor and nothing said so, so the panel does now, and
// the move chooser compensates with slack instead of pretending the number took.
const ELO_FLOOR = 1320;

// A night is not one strength. Two accounts at the same rating do not play the
// same moves, and nobody plays their rating exactly on every game: form drifts
// by a few dozen points and comes back. This is a stable pseudo-random offset
// keyed by the account and the game number, so every game differs and the same
// game always asks for the same strength.
function formOffset(key, span) {
  const text = String(key || '');
  const width = clampInt(span, 0, 60, 30);
  if (!text || !width) return 0;
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (Math.abs(hash) % (width * 2 + 1)) - width;
}

// The profile rating is cached for six hours, which is right for page loads and
// wrong for a session: an account that climbs during the night would be played
// at the strength it had at boot. Refreshed at game boundaries, no more often
// than every twenty minutes, and only after a few games have gone by.
const RATING_REFRESH_MS = 20 * 60 * 1000;

function ratingRefreshDue(now, lastAt, gamesPlayed, gamesAtFetch) {
  const games = Math.max(0, Math.round(Number(gamesPlayed) || 0));
  const atFetch = Math.max(0, Math.round(Number(gamesAtFetch) || 0));
  if (games - atFetch < 3) return false;
  const last = Number(lastAt) || 0;
  return !(last > 0) || now - last >= RATING_REFRESH_MS;
}

function strengthFloor(elo) {
  const e = Number(elo);
  if (!Number.isFinite(e) || e <= 0) return { requested: 1500, floor: 1500, gap: 0 };
  const floor = Math.round(clamp(e, ELO_FLOOR, 3190));
  return { requested: Math.round(e), floor, gap: Math.max(0, Math.round(ELO_FLOOR - e)) };
}

// A rating 400 under the floor is not playable by strength at all, so it is
// played by looseness: a wider window of acceptable moves, capped like the rest.
function floorSlack(elo) {
  return clampInt(Math.round(strengthFloor(elo).gap / 5), 0, 120, 0);
}

function pickEnum(value, allowed, fallback) {
  return allowed.includes(value) ? value : fallback;
}

// chess.com publishes one rating per time class. Which one the board is asking
// for is decided by the clock, not by a setting, so the same account plays at
// 1800 in blitz and 1600 in bullet instead of a single invented number.
const RATING_CLASSES = { bullet: 'chess_bullet', blitz: 'chess_blitz', rapid: 'chess_rapid', daily: 'chess_daily' };

function timeClassFromSeconds(seconds) {
  const s = Number(seconds);
  if (!Number.isFinite(s) || s <= 0) return 'blitz';
  if (s < 180) return 'bullet';
  if (s < 600) return 'blitz';
  // Chess.com rates every live game of ten minutes or more as rapid: there is
  // no classical bucket, and a 30|0 or 45|0 game is not correspondence. Daily
  // is days per move, so only a clock of a full day or more belongs there.
  if (s < 86_400) return 'rapid';
  return 'daily';
}

// Glicko-2 starts a new rating at RD 350 and settles by about 1/sqrt(n) while the
// opponents are close and the results even. A 2100 with two games behind it is not
// a 2100, so the strength anchor weights the rating against a 1200 prior by how
// much of that uncertainty is actually gone. Derived from the rating system, not
// from chess.com's private data: it is a prior, not a measurement.
const RATING_PRIOR_ELO = 1200;
const RATING_RD0 = 350;

function ratingWeight(games) {
  const n = Number(games);
  if (!Number.isFinite(n) || n <= 0) return 0;
  const q = Math.log(10) / 400;
  const d2 = 4 / (q * q);
  const rd = Math.sqrt(1 / (1 / (RATING_RD0 * RATING_RD0) + n / d2));
  return clamp(1 - rd / RATING_RD0, 0.05, 0.9);
}

function settledRating(rating, games, prior) {
  const r = Number(rating);
  if (!Number.isFinite(r) || r <= 0) return null;
  const base = Number(prior) > 0 ? Number(prior) : RATING_PRIOR_ELO;
  const elo = Math.round(ratingWeight(games) * r + (1 - ratingWeight(games)) * base);
  return clamp(elo, 400, 3500);
}

// Games behind each rating class, from the record the stats endpoint already
// returns. Null means "no idea", and the anchor then trusts the number as is.
function normalizeGameCounts(stats) {
  const out = {};
  for (const [cls, key] of Object.entries(RATING_CLASSES)) {
    const rec = stats && stats[key] && stats[key].record;
    if (!rec) continue;
    const n = (Number(rec.win) || 0) + (Number(rec.loss) || 0) + (Number(rec.draw) || 0);
    if (n > 0) out[cls] = n;
  }
  return Object.keys(out).length ? out : null;
}

// Keeps only the classes the account actually has, as a flat map.
function normalizeRatings(stats) {
  const out = {};
  for (const [cls, key] of Object.entries(RATING_CLASSES)) {
    const node = stats && stats[key];
    const rating = node && node.last && Number(node.last.rating);
    if (Number.isFinite(rating) && rating > 0) out[cls] = Math.round(rating);
  }
  return Object.keys(out).length ? out : null;
}

function pickRating(ratings, timeClass) {
  if (!ratings) return null;
  return ratings[timeClass] || ratings.blitz || ratings.rapid || ratings.bullet || ratings.daily || null;
}

// Who is signed in. The navbar is the reliable place, but chess.com also puts the
// session on window.chesscom, and a page that has not painted its navbar yet used
// to be treated as anonymous: wrong rating, wrong pace, and now wrong settings.
function normalizeAccountName(value) {
  const name = String(value || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  return name.slice(0, 32);
}

function currentAccount() {
  const doc = typeof document !== 'undefined' ? document : null;
  if (doc) {
    for (const sel of ['#user-username-component', '.user-username', '.profile-username']) {
      let el = null;
      try {
        el = doc.querySelector(sel);
      } catch {
        el = null;
      }
      const fromDom = el ? normalizeAccountName(el.textContent) : '';
      if (fromDom) return fromDom;
    }
  }
  const win = typeof window !== 'undefined' ? window : null;
  const site = win && win.chesscom;
  const candidates = [
    site && site.user && site.user.username,
    site && site.userNavigationConfig && site.userNavigationConfig.username
  ];
  for (const candidate of candidates) {
    const name = normalizeAccountName(candidate);
    // A logged-out page can still carry a placeholder name; it is not a player.
    if (name && name !== 'guest' && name !== 'anonymous') return name;
  }
  return 'anonymous';
}

// Settings belong to the account, not to the browser: a second account on the
// same machine used to inherit the first one's depth and theme, which is how a
// 900-rated profile ends up calibrated like a 2400 one. Anonymous keeps the
// legacy global key so a logged-out tab still has somewhere to write.
function settingsKeyFor(user) {
  const name = normalizeAccountName(user === undefined ? currentAccount() : user);
  return name && name !== 'anonymous' ? `${STORAGE_KEY}:${name}` : STORAGE_KEY;
}

// Set when the stored settings were rewritten in memory and should be flushed.
let settingsNeedsSave = false;

function loadSettings(user) {
  try {
    const key = settingsKeyFor(user);
    let stored = localStorage.getItem(key);
    // One-time migration from the single global key: an existing install keeps
    // the tuning it had, then diverges per account.
    if (!stored && key !== STORAGE_KEY) {
      const legacy = localStorage.getItem(STORAGE_KEY);
      if (legacy) {
        stored = legacy;
        try {
          localStorage.setItem(key, legacy);
        } catch {
          /* storage can be full; the value is still used below */
        }
      }
    }
    const raw = JSON.parse(stored || '{}');
    const merged = { ...CONFIG, ...raw };
    // 1650 was this script's own default, not a choice. The first load after
    // 1.6.0 treats it as "no opinion" and lets the account's rating take over.
    if (!raw.anchorMigrated) {
      if (raw.targetElo === undefined || raw.targetElo === 1650) merged.targetElo = 0;
      settingsNeedsSave = true;
    }
    merged.anchorMigrated = true;
    // 1.100.0 made the session caps opt-in and AFK the default, but an install
    // from before that stored the old defaults as if they were choices. Clear
    // exactly those values once; any number the user set on purpose stays.
    if (!raw.fullAfkMigrated) {
      if (raw.sessionMaxGames === 15) merged.sessionMaxGames = 0;
      if (raw.sessionMaxMs === 3 * 60 * 60 * 1000) merged.sessionMaxMs = 0;
      merged.pauseWhenHidden = false;
      merged.afkKeepAlive = true;
      merged.fullAfkMigrated = true;
      settingsNeedsSave = true;
    }
    merged.sideOverride = pickEnum(merged.sideOverride, ['auto', 'w', 'b'], 'auto');
    // 0 means "the account's own rating"; anything else is a manual ceiling.
    merged.targetElo = clampInt(merged.targetElo, 0, 3190, CONFIG.targetElo);
    merged.maxDepth = clampInt(merged.maxDepth, 4, 20, CONFIG.maxDepth);
    merged.moveTimeMs = clampInt(merged.moveTimeMs, 150, 5000, CONFIG.moveTimeMs);
    merged.multiPv = clampInt(merged.multiPv, 1, 10, CONFIG.multiPv);
    merged.minThinkMs = clampInt(merged.minThinkMs, 250, 6000, CONFIG.minThinkMs);
    merged.maxThinkMs = clampInt(merged.maxThinkMs, 400, 15000, CONFIG.maxThinkMs);
    merged.humanSlackCp = clampInt(merged.humanSlackCp, 0, 300, CONFIG.humanSlackCp);
    merged.blunderShield = merged.blunderShield !== false;
    merged.clockFloorSeconds = clampInt(merged.clockFloorSeconds, 3, 120, CONFIG.clockFloorSeconds);
    merged.autoPlayOnLoad = Boolean(merged.autoPlayOnLoad);
    merged.alwaysAuto = Boolean(merged.alwaysAuto);
    // A hard stop is state, not a preference: a corrupt value must not rearm it.
    merged.sessionStopped = merged.sessionStopped === true;
    merged.sessionStopReason = typeof merged.sessionStopReason === 'string'
      ? merged.sessionStopReason.slice(0, 120) : '';
    merged.pauseWhenHidden = Boolean(merged.pauseWhenHidden);
    // Caps are opt-in: a stored number arms one, zero (or junk) disables it.
    merged.sessionMaxGames = clampInt(merged.sessionMaxGames, 0, 200, CONFIG.sessionMaxGames);
    merged.sessionMaxMs = clampInt(merged.sessionMaxMs, 0, 24 * 60 * 60 * 1000, CONFIG.sessionMaxMs);
    merged.stopAfterLosses = clampInt(merged.stopAfterLosses, 0, 50, CONFIG.stopAfterLosses);
    merged.rematchRetryMs = clampInt(merged.rematchRetryMs, 300, 60000, CONFIG.rematchRetryMs);
    // A stop belongs to the cap that produced it: with no cap armed there is
    // nothing to be stopped by, so a stored stop must not keep AUTO off.
    if (!(merged.sessionMaxGames > 0) && !(merged.sessionMaxMs > 0) && !(merged.stopAfterLosses > 0)) {
      merged.sessionStopped = false;
      merged.sessionStopReason = '';
    }
    merged.onlyMyTurn = Boolean(merged.onlyMyTurn);
    merged.panelCollapsed = Boolean(merged.panelCollapsed);
    merged.panelTab = pickEnum(merged.panelTab, ['live', 'tune', 'info', 'stats'], CONFIG.panelTab);
    merged.panelMode = pickEnum(merged.panelMode, ['simple', 'advanced'], CONFIG.panelMode);
    // A saved corner is two finite numbers or nothing; a blank string, a
    // boolean or a list is not a position. `Number('')` is 0, which used to
    // park the panel in the top-left corner instead of the default one.
    const readCorner = (value) => {
      if (typeof value === 'number') return Number.isFinite(value) ? clamp(value, 0, 20000) : null;
      if (typeof value !== 'string' || value.trim() === '') return null;
      const number = Number(value);
      return Number.isFinite(number) ? clamp(number, 0, 20000) : null;
    };
    merged.panelX = readCorner(merged.panelX);
    merged.panelY = readCorner(merged.panelY);
    merged.showLines = clampInt(merged.showLines, 1, 4, CONFIG.showLines);
    merged.arrows = merged.arrows !== false;
    merged.replyArrow = merged.replyArrow !== false;
    merged.candidateArrows = merged.candidateArrows !== false;
    merged.arrowScores = merged.arrowScores !== false;
    merged.moveBadge = merged.moveBadge !== false;
    merged.threatMarks = merged.threatMarks !== false;
    merged.theme = pickEnum(merged.theme, ['paper', 'carbon', 'aurora', 'sunset', 'ice', 'violet', 'rgb'], CONFIG.theme);
    // Auto-next is always on; auto-rematch is gone. Old stored switches are
    // dropped on load, never read back.
    merged.autoNext = true;
    if ('preferRematch' in merged || 'autoRematch' in merged) {
      delete merged.preferRematch;
      delete merged.autoRematch;
      settingsNeedsSave = true;
    }
    merged.afkKeepAlive = Boolean(merged.afkKeepAlive);
    // On by default: only an explicit false turns the automatic PGN save off.
    merged.autoSavePgn = merged.autoSavePgn !== false;
    merged.afkStopped = merged.afkStopped === true;
    merged.newGameLongChance = Number.isFinite(merged.newGameLongChance)
      ? clamp(merged.newGameLongChance, 0, 0.5)
      : CONFIG.newGameLongChance;
    if (merged.maxThinkMs < merged.minThinkMs) merged.maxThinkMs = merged.minThinkMs;
    return merged;
  } catch {
    return { ...CONFIG };
  }
}

// How often the account's first move repeats: the top share is what the panel
// reports. Fewer than five games is "none yet", never 0%: a repertoire that
// cannot be read is a claim that cannot be checked.
function openingVariety(opening) {
  const games = Number(opening && opening.games) || 0;
  const none = { top: '', share: 0, distinct: 0, games, label: 'none yet' };
  if (!opening || games < 5) return none;
  const asWhite = Boolean(opening.white && Object.keys(opening.white).length);
  const table = asWhite ? opening.white
    : opening.black && Object.keys(opening.black).length ? opening.black
      : null;
  if (!table) return none;
  const rows = Object.entries(table)
    .map(([move, share]) => [move, Number(share) || 0])
    .filter(([move, share]) => move && share > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (!rows.length) return none;
  const [top, share] = rows[0];
  const percent = Math.round(share * 100);
  const distinct = rows.length;
  return {
    top,
    share,
    distinct,
    games,
    label: `${top} ${percent}% | ${distinct} ${distinct === 1 ? 'line' : 'lines'}`
  };
}

// A long think on every move is as loud a tell as a short one: fair play is
// judged by the shape of the delays, not by one of them. This is a local,
// human-readable report over the player's own moves; it never changes a move.
const FAIR_PLAY_MIN_MOVES = 8;

// A new game is a new opponent, so the self-audit starts from nothing: an
// earlier game's delays never leak into this one.
function resetFairPlay(history) {
  if (Array.isArray(history)) history.length = 0;
  return history;
}

function fairPlayReport(delays) {
  const list = (Array.isArray(delays) ? delays : [])
    .map((ms) => Number(ms))
    .filter((ms) => Number.isFinite(ms) && ms > 0);
  if (!list.length) return { moves: 0, avgMs: 0, sdMs: 0, underSecond: 0, fixed: false, label: 'none yet' };
  const avg = list.reduce((sum, ms) => sum + ms, 0) / list.length;
  const variance = list.reduce((sum, ms) => sum + (ms - avg) ** 2, 0) / list.length;
  const sd = Math.sqrt(variance);
  const underSecond = list.filter((ms) => ms < 1000).length / list.length;
  const fixed = list.length >= FAIR_PLAY_MIN_MOVES && avg > 300 && sd / avg < 0.05;
  const avgText = avg >= 1000 ? `${Math.round(avg / 1000)}s` : `${Math.round(avg)}ms`;
  const sdText = sd >= 1000 ? `${Math.round(sd / 1000)}s` : `${Math.round(sd)}ms`;
  return {
    moves: list.length,
    avgMs: Math.round(avg),
    sdMs: Math.round(sd),
    underSecond,
    fixed,
    label: `avg ${avgText} | sd ${sdText} | <1s ${Math.round(underSecond * 100)}% | ${fixed ? 'fixed delays' : 'varied'}`
  };
}

// The suffix is where two sources disagree (a PGN says 'Nf3+', the engine says
// 'Nf3+'); the move is not. Two different moves never differ only by a suffix.
function sanKey(san) {
  return String(san || '').replace(/[+#]+$/, '');
}

// The panel resizes like a window: a drag on the corner changes the size, with
// a usable minimum and the screen edge as the maximum. The arithmetic lives
// here, without a DOM, so unit tests pin the limits and a reload only has to
// ask for them again.
const PANEL_MIN_W = 260;
const PANEL_MIN_H = 180;
const PANEL_MARGINS = 32; // 16 px on each side of the window
const PANEL_KEY_STEP = 8; // arrow alone
const PANEL_KEY_STEP_BIG = 24; // arrow with Shift

function panelSizeFor(width, height, viewportWidth, viewportHeight) {
  const vw = Math.max(0, Math.floor(Number(viewportWidth) || 0));
  const vh = Math.max(0, Math.floor(Number(viewportHeight) || 0));
  const maxWidth = Math.max(PANEL_MIN_W, vw - PANEL_MARGINS);
  const maxHeight = Math.max(PANEL_MIN_H, vh - PANEL_MARGINS);
  const round = (value) => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
  };
  const rawWidth = round(width);
  const rawHeight = round(height);
  return {
    width: rawWidth === null ? null : Math.min(maxWidth, Math.max(PANEL_MIN_W, rawWidth)),
    height: rawHeight === null ? null : Math.min(maxHeight, Math.max(PANEL_MIN_H, rawHeight)),
    minWidth: PANEL_MIN_W,
    minHeight: PANEL_MIN_H,
    maxWidth,
    maxHeight
  };
}

// The corner shows its size while it is stretched, like a window: the label is
// ASCII and lives here so it can be tested without opening Chrome.
function panelSizeLabel(width, height) {
  const round = (value) => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
  };
  const w = round(width);
  const h = round(height);
  return w === null || h === null ? '' : `${w} x ${h}`;
}

function saveSettings(cfg, user) {
  try {
    localStorage.setItem(settingsKeyFor(user), JSON.stringify(cfg));
  } catch {
    /* storage can be blocked; the panel keeps the in-memory value */
  }
}

// The corner also moves with the keyboard: arrows 8 px, Shift 24 and Home
// returns to the automatic size. The arithmetic lives here so it can be tested
// without opening Chrome; the screen edge is respected as it is when dragging.
function panelSizeKey(width, height, key, shiftKey, viewportWidth, viewportHeight) {
  if (key === 'Home') return { reset: true, width: null, height: null };
  const step = shiftKey ? PANEL_KEY_STEP_BIG : PANEL_KEY_STEP;
  const dx = key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0;
  const dy = key === 'ArrowUp' ? -step : key === 'ArrowDown' ? step : 0;
  if (!dx && !dy) return null;
  const base = panelSizeFor(width, height, viewportWidth, viewportHeight);
  const size = panelSizeFor((base.width || PANEL_MIN_W) + dx,
    (base.height || PANEL_MIN_H) + dy, viewportWidth, viewportHeight);
  return { reset: false, width: size.width, height: size.height };
}

// RGB skin cycle speed. The RGB theme rotates its hue once every 6 s; the
// `rgb speed` button in the Theme card cycles normal -> fast (3 s) -> slow
// (12 s). rgbSpeedNext clamps junk back to normal so a broken stored value
// never leaves the button in a dead state, and rgbPeriod returns the CSS
// duration used by the rgb block.
const RGB_SPEEDS = ['normal', 'fast', 'slow'];
function rgbSpeedNext(value) {
  const at = RGB_SPEEDS.indexOf(value);
  if (at < 0) return 'normal';
  return RGB_SPEEDS[(at + 1) % RGB_SPEEDS.length];
}
function rgbPeriod(value) {
  if (value === 'fast') return '3s';
  if (value === 'slow') return '12s';
  return '6s';
}

// Backup of the saved chess-wraith keys. `copy backup` puts settings, history,
// reports and drills on the clipboard as one JSON object; `restore backup`
// reads a valid backup back and writes only chess-wraith keys, never deleting
// what is already stored. The schema and the prefix keep foreign keys out of
// both directions, and the caps keep a huge archive from building a clipboard
// string the browser refuses.
const BACKUP_SCHEMA = 'chess-wraith-backup-v1';
const BACKUP_PREFIX = 'chess-wraith-';
const BACKUP_MAX_KEYS = 200;
const BACKUP_MAX_CHARS = 2_000_000;

function backupBytes(text) {
  const value = String(text == null ? '' : text);
  if (typeof TextEncoder === 'function') {
    try { return new TextEncoder().encode(value).length; } catch { /* count chars instead */ }
  }
  return value.length;
}

function backupSizeText(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function backupStorageKeys(storage) {
  const keys = [];
  if (!storage || typeof storage.length !== 'number' || typeof storage.key !== 'function') return keys;
  let total = 0;
  try { total = storage.length; } catch { return keys; }
  for (let i = 0; i < total; i += 1) {
    let key = null;
    try { key = storage.key(i); } catch { key = null; }
    if (typeof key === 'string' && key.startsWith(BACKUP_PREFIX) && key !== 'chess-wraith-probe') keys.push(key);
  }
  return keys.sort();
}

// Cheap summary for the Info card: key count and stored size, no payload built.
function backupOverview(storage) {
  const keys = backupStorageKeys(storage);
  let bytes = 0;
  if (keys.length) {
    const wanted = new Set(keys);
    try {
      for (let i = 0; i < storage.length; i += 1) {
        const key = storage.key(i);
        if (!wanted.has(key)) continue;
        const value = storage.getItem(key);
        if (typeof value === 'string') bytes += backupBytes(key) + backupBytes(value);
      }
    } catch { /* blocked reads count as empty */ }
  }
  if (!keys.length) return { keys: 0, bytes: 0, text: 'no saved data yet' };
  return {
    keys: keys.length,
    bytes,
    text: `${keys.length} key${keys.length === 1 ? '' : 's'} · ${backupSizeText(bytes)}`
  };
}

function backupPayload(storage, now = Date.now(), account = '') {
  const keys = {};
  let chars = 0;
  let skipped = 0;
  for (const key of backupStorageKeys(storage)) {
    if (Object.keys(keys).length >= BACKUP_MAX_KEYS || chars > BACKUP_MAX_CHARS) { skipped += 1; continue; }
    let value = null;
    try { value = storage.getItem(key); } catch { value = null; }
    if (typeof value !== 'string' || chars + value.length > BACKUP_MAX_CHARS) { skipped += 1; continue; }
    keys[key] = value;
    chars += value.length;
  }
  return {
    schema: BACKUP_SCHEMA,
    at: Number.isFinite(now) ? new Date(now).toISOString() : '',
    account: String(account == null ? '' : account).trim().slice(0, 40),
    keys,
    skipped
  };
}

function backupText(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return '';
  return JSON.stringify(payload);
}

function parseBackup(text) {
  if (typeof text !== 'string' || !text.trim()) return { ok: false, error: 'empty backup' };
  let data = null;
  try { data = JSON.parse(text); } catch { return { ok: false, error: 'not valid JSON' }; }
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.schema !== BACKUP_SCHEMA) {
    return { ok: false, error: 'not a chess-wraith backup' };
  }
  const source = data.keys;
  if (!source || typeof source !== 'object' || Array.isArray(source)) return { ok: false, error: 'backup has no keys' };
  const keys = {};
  let chars = 0;
  let ignored = 0;
  for (const key of Object.keys(source).sort()) {
    const value = source[key];
    if (!key.startsWith(BACKUP_PREFIX) || key === 'chess-wraith-probe' || typeof value !== 'string') {
      ignored += 1;
      continue;
    }
    if (Object.keys(keys).length >= BACKUP_MAX_KEYS || chars + value.length > BACKUP_MAX_CHARS) {
      ignored += 1;
      continue;
    }
    keys[key] = value;
    chars += value.length;
  }
  const count = Object.keys(keys).length;
  if (!count) return { ok: false, error: 'backup has no chess-wraith keys' };
  return {
    ok: true,
    keys,
    count,
    ignored,
    at: typeof data.at === 'string' ? data.at : '',
    account: typeof data.account === 'string' ? data.account.slice(0, 40) : ''
  };
}

function applyBackup(storage, text) {
  const parsed = parseBackup(text);
  if (!parsed.ok) return { ok: false, restored: 0, failed: 0, error: parsed.error };
  let restored = 0;
  let failed = 0;
  for (const key of Object.keys(parsed.keys)) {
    try {
      storage.setItem(key, parsed.keys[key]);
      restored += 1;
    } catch {
      failed += 1;
    }
  }
  return {
    ok: restored > 0,
    restored,
    failed,
    error: restored > 0 ? '' : 'storage blocked'
  };
}

(function initChessBenchLogic(root) {
  'use strict';

  const FILES = 'abcdefgh';
  const START_PLACEMENT = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
  const START_FEN = `${START_PLACEMENT} w KQkq - 0 1`;

  function createEmptyGrid() {
    return Array.from({ length: 8 }, () => Array(8).fill(null));
  }

  function cloneGrid(grid) {
    return grid.map((row) => row.slice());
  }

  // After a click the question is not "did the board change" but "did the board
  // play the move that was asked for". 'wrong' is the case that used to pass: a
  // click that selected another piece changes the grid too.
  function moveLanded(before, after, expected) {
    if (!before || !after) return 'none';
    if (gridsEqual(before, after)) return 'none';
    if (!expected) return 'landed';
    return gridsEqual(after, expected) ? 'landed' : 'wrong';
  }

  function gridsEqual(a, b) {
    if (!a || !b) return false;
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        if (a[r][f] !== b[r][f]) return false;
      }
    }
    return true;
  }

  function squareName(file, rank) {
    return `${FILES[file]}${rank + 1}`;
  }

  function parseSquare(sq) {
    if (!sq || typeof sq !== 'string' || sq.length < 2) return null;
    const file = FILES.indexOf(sq[0].toLowerCase());
    const rank = Number.parseInt(sq[1], 10) - 1;
    if (file < 0 || file > 7 || rank < 0 || rank > 7 || Number.isNaN(rank)) return null;
    return { file, rank };
  }

  function chessComClassToSquare(fileNum, rankNum) {
    const f = Number.parseInt(fileNum, 10) - 1;
    const r = Number.parseInt(rankNum, 10) - 1;
    if (f < 0 || f > 7 || r < 0 || r > 7 || Number.isNaN(f) || Number.isNaN(r)) return null;
    return squareName(f, r);
  }

  function pieceColor(ch) {
    if (!ch) return null;
    return ch === ch.toUpperCase() ? 'w' : 'b';
  }

  function chessComCodeToFenChar(code) {
    if (!code || code.length !== 2) return null;
    const color = code[0];
    const kind = code[1].toLowerCase();
    if ((color !== 'w' && color !== 'b') || !'prnbqk'.includes(kind)) return null;
    return color === 'w' ? kind.toUpperCase() : kind;
  }

  function gridToPlacement(grid) {
    const ranks = [];
    for (let r = 7; r >= 0; r--) {
      let row = '';
      let empty = 0;
      for (let f = 0; f < 8; f++) {
        const piece = grid[r][f];
        if (!piece) {
          empty++;
        } else {
          if (empty > 0) {
            row += String(empty);
            empty = 0;
          }
          row += piece;
        }
      }
      if (empty > 0) row += String(empty);
      ranks.push(row);
    }
    return ranks.join('/');
  }

  function placementToGrid(placement) {
    const grid = createEmptyGrid();
    const parts = String(placement || '').trim().split('/');
    if (parts.length !== 8) return null;
    for (let i = 0; i < 8; i++) {
      const rank = 7 - i;
      let file = 0;
      for (const ch of parts[i]) {
        if (ch >= '1' && ch <= '8') {
          file += Number.parseInt(ch, 10);
        } else if ('PNBRQKpnbrqk'.includes(ch)) {
          if (file > 7) return null;
          grid[rank][file] = ch;
          file++;
        } else {
          return null;
        }
      }
      if (file !== 8) return null;
    }
    return grid;
  }

  function formatCastling(c) {
    let out = '';
    if (c.K) out += 'K';
    if (c.Q) out += 'Q';
    if (c.k) out += 'k';
    if (c.q) out += 'q';
    return out || '-';
  }

  function parseCastling(str) {
    const s = str || '-';
    return {
      K: s.includes('K'),
      Q: s.includes('Q'),
      k: s.includes('k'),
      q: s.includes('q')
    };
  }

  function parseFen(fen) {
    const parts = String(fen || START_FEN).trim().split(/\s+/);
    const grid = placementToGrid(parts[0]);
    if (!grid) return null;
    return {
      grid,
      placement: parts[0],
      turn: parts[1] === 'b' ? 'b' : 'w',
      castling: parseCastling(parts[2] || '-'),
      ep: parts[3] && parts[3] !== '-' ? parts[3] : '-',
      halfmove: Number.parseInt(parts[4] || '0', 10) || 0,
      fullmove: Number.parseInt(parts[5] || '1', 10) || 1
    };
  }

  function buildFen(state) {
    const placement = state.placement || gridToPlacement(state.grid);
    const castlingStr = typeof state.castling === 'string' ? state.castling : formatCastling(state.castling || {});
    return `${placement} ${state.turn === 'b' ? 'b' : 'w'} ${castlingStr || '-'} ${state.ep || '-'} ${state.halfmove ?? 0} ${state.fullmove ?? 1}`;
  }

  // A misread square adds a piece that cannot exist. Two kings were the only
  // rule here, so a snapshot with a pawn on the back rank or ten white pawns
  // passed as a real board and the engine searched it. Count what a position
  // cannot hold.
  function isValidBoardSnapshot(grid) {
    if (!Array.isArray(grid) || grid.length !== 8) return false;
    let wk = 0;
    let bk = 0;
    let total = 0;
    const pawns = { w: 0, b: 0 };
    const pieces = { w: 0, b: 0 };
    for (let r = 0; r < 8; r++) {
      const row = grid[r];
      if (!Array.isArray(row) || row.length !== 8) return false;
      for (let f = 0; f < 8; f++) {
        const p = row[f];
        if (!p) continue;
        if (typeof p !== 'string' || p.length !== 1 || !'pnbrqkPNBRQK'.includes(p)) return false;
        total++;
        const color = pieceColor(p);
        pieces[color]++;
        if (p.toLowerCase() === 'p') {
          if (r === 0 || r === 7) return false;
          pawns[color]++;
          if (pawns[color] > 8) return false;
        }
        if (p === 'K') wk++;
        if (p === 'k') bk++;
      }
    }
    return wk === 1 && bk === 1 && total >= 2 && total <= 32 && pieces.w <= 16 && pieces.b <= 16;
  }

  function findKing(grid, color) {
    const target = color === 'w' ? 'K' : 'k';
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        if (grid[r][f] === target) return { file: f, rank: r };
      }
    }
    return null;
  }

  function isSquareAttacked(grid, file, rank, byColor) {
    const pawnDir = byColor === 'w' ? -1 : 1;
    const enemyPawn = byColor === 'w' ? 'P' : 'p';
    for (const df of [-1, 1]) {
      const pf = file + df;
      const pr = rank + pawnDir;
      if (pf >= 0 && pf < 8 && pr >= 0 && pr < 8 && grid[pr][pf] === enemyPawn) {
        return true;
      }
    }

    const enemyKnight = byColor === 'w' ? 'N' : 'n';
    const knightDeltas = [
      [1, 2], [2, 1], [2, -1], [1, -2],
      [-1, -2], [-2, -1], [-2, 1], [-1, 2]
    ];
    for (const [df, dr] of knightDeltas) {
      const nf = file + df;
      const nr = rank + dr;
      if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8 && grid[nr][nf] === enemyKnight) {
        return true;
      }
    }

    const enemyKing = byColor === 'w' ? 'K' : 'k';
    for (let df = -1; df <= 1; df++) {
      for (let dr = -1; dr <= 1; dr++) {
        if (df === 0 && dr === 0) continue;
        const kf = file + df;
        const kr = rank + dr;
        if (kf >= 0 && kf < 8 && kr >= 0 && kr < 8 && grid[kr][kf] === enemyKing) {
          return true;
        }
      }
    }

    const enemyBishop = byColor === 'w' ? 'B' : 'b';
    const enemyRook = byColor === 'w' ? 'R' : 'r';
    const enemyQueen = byColor === 'w' ? 'Q' : 'q';

    const ortho = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [df, dr] of ortho) {
      let cf = file + df;
      let cr = rank + dr;
      while (cf >= 0 && cf < 8 && cr >= 0 && cr < 8) {
        const p = grid[cr][cf];
        if (p) {
          if (p === enemyRook || p === enemyQueen) return true;
          break;
        }
        cf += df;
        cr += dr;
      }
    }

    const diag = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
    for (const [df, dr] of diag) {
      let cf = file + df;
      let cr = rank + dr;
      while (cf >= 0 && cf < 8 && cr >= 0 && cr < 8) {
        const p = grid[cr][cf];
        if (p) {
          if (p === enemyBishop || p === enemyQueen) return true;
          break;
        }
        cf += df;
        cr += dr;
      }
    }

    return false;
  }

  function isKingInCheck(grid, color) {
    const king = findKing(grid, color);
    if (!king) return false;
    return isSquareAttacked(grid, king.file, king.rank, color === 'w' ? 'b' : 'w');
  }

  function applyMoveToState(state, move) {
    const nextGrid = cloneGrid(state.grid);
    const { fromFile, fromRank, toFile, toRank, promotion } = move;
    const moving = nextGrid[fromRank][fromFile];
    const color = pieceColor(moving);
    const kind = moving.toLowerCase();
    const target = nextGrid[toRank][toFile];
    const castling = { ...state.castling };
    let nextEp = '-';
    let isCapture = Boolean(target);

    nextGrid[fromRank][fromFile] = null;

    // En passant capture
    if (kind === 'p' && state.ep && state.ep !== '-') {
      const epSq = parseSquare(state.ep);
      if (epSq && epSq.file === toFile && epSq.rank === toRank && !target) {
        nextGrid[fromRank][toFile] = null;
        isCapture = true;
      }
    }

    // Double pawn push sets ep square
    if (kind === 'p' && Math.abs(toRank - fromRank) === 2) {
      nextEp = squareName(fromFile, (fromRank + toRank) / 2);
    }

    // Castling rook shift
    if (kind === 'k' && Math.abs(toFile - fromFile) === 2) {
      if (toFile === 6) {
        nextGrid[fromRank][5] = nextGrid[fromRank][7];
        nextGrid[fromRank][7] = null;
      } else if (toFile === 2) {
        nextGrid[fromRank][3] = nextGrid[fromRank][0];
        nextGrid[fromRank][0] = null;
      }
    }

    // Update castling rights
    if (moving === 'K') {
      castling.K = false;
      castling.Q = false;
    } else if (moving === 'k') {
      castling.k = false;
      castling.q = false;
    }
    if ((fromFile === 0 && fromRank === 0) || (toFile === 0 && toRank === 0)) castling.Q = false;
    if ((fromFile === 7 && fromRank === 0) || (toFile === 7 && toRank === 0)) castling.K = false;
    if ((fromFile === 0 && fromRank === 7) || (toFile === 0 && toRank === 7)) castling.q = false;
    if ((fromFile === 7 && fromRank === 7) || (toFile === 7 && toRank === 7)) castling.k = false;

    let placed = moving;
    if (kind === 'p' && (toRank === 7 || toRank === 0)) {
      const promoChar = (promotion || 'q').toLowerCase();
      placed = color === 'w' ? promoChar.toUpperCase() : promoChar;
    }
    nextGrid[toRank][toFile] = placed;

    const nextTurn = color === 'w' ? 'b' : 'w';
    const halfmove = kind === 'p' || isCapture ? 0 : (state.halfmove || 0) + 1;
    const fullmove = color === 'b' ? (state.fullmove || 1) + 1 : (state.fullmove || 1);
    const placement = gridToPlacement(nextGrid);

    return {
      grid: nextGrid,
      placement,
      turn: nextTurn,
      castling,
      ep: nextEp,
      halfmove,
      fullmove,
      capturedPiece: isCapture ? (target || (color === 'w' ? 'p' : 'P')) : null,
      isCastling: kind === 'k' && Math.abs(toFile - fromFile) === 2,
      isEnPassant: kind === 'p' && !target && fromFile !== toFile
    };
  }

  function generatePseudoMoves(state) {
    const moves = [];
    const { grid, turn, castling, ep } = state;
    const enemy = turn === 'w' ? 'b' : 'w';
    const epSq = ep && ep !== '-' ? parseSquare(ep) : null;

    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const piece = grid[r][f];
        if (!piece || pieceColor(piece) !== turn) continue;
        const kind = piece.toLowerCase();

        if (kind === 'p') {
          const dir = turn === 'w' ? 1 : -1;
          const startRank = turn === 'w' ? 1 : 6;
          const promoRank = turn === 'w' ? 7 : 0;
          const r1 = r + dir;
          if (r1 >= 0 && r1 < 8 && !grid[r1][f]) {
            if (r1 === promoRank) {
              for (const promo of ['q', 'r', 'b', 'n']) {
                moves.push({ fromFile: f, fromRank: r, toFile: f, toRank: r1, promotion: promo, piece });
              }
            } else {
              moves.push({ fromFile: f, fromRank: r, toFile: f, toRank: r1, piece });
              const r2 = r + dir * 2;
              if (r === startRank && !grid[r2][f]) {
                moves.push({ fromFile: f, fromRank: r, toFile: f, toRank: r2, piece });
              }
            }
          }
          for (const df of [-1, 1]) {
            const cf = f + df;
            if (cf < 0 || cf > 7 || r1 < 0 || r1 > 7) continue;
            const target = grid[r1][cf];
            const isEp = epSq && epSq.file === cf && epSq.rank === r1 && !target;
            if ((target && pieceColor(target) === enemy) || isEp) {
              if (r1 === promoRank) {
                for (const promo of ['q', 'r', 'b', 'n']) {
                  moves.push({ fromFile: f, fromRank: r, toFile: cf, toRank: r1, promotion: promo, piece });
                }
              } else {
                moves.push({ fromFile: f, fromRank: r, toFile: cf, toRank: r1, piece });
              }
            }
          }
        } else if (kind === 'n') {
          const deltas = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
          for (const [df, dr] of deltas) {
            const nf = f + df;
            const nr = r + dr;
            if (nf < 0 || nf > 7 || nr < 0 || nr > 7) continue;
            if (!grid[nr][nf] || pieceColor(grid[nr][nf]) === enemy) {
              moves.push({ fromFile: f, fromRank: r, toFile: nf, toRank: nr, piece });
            }
          }
        } else if (kind === 'b' || kind === 'r' || kind === 'q') {
          const dirs = [];
          if (kind === 'b' || kind === 'q') dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
          if (kind === 'r' || kind === 'q') dirs.push([1, 0], [-1, 0], [0, 1], [0, -1]);
          for (const [df, dr] of dirs) {
            let cf = f + df;
            let cr = r + dr;
            while (cf >= 0 && cf < 8 && cr >= 0 && cr < 8) {
              const target = grid[cr][cf];
              if (!target) {
                moves.push({ fromFile: f, fromRank: r, toFile: cf, toRank: cr, piece });
              } else {
                if (pieceColor(target) === enemy) {
                  moves.push({ fromFile: f, fromRank: r, toFile: cf, toRank: cr, piece });
                }
                break;
              }
              cf += df;
              cr += dr;
            }
          }
        } else if (kind === 'k') {
          for (let df = -1; df <= 1; df++) {
            for (let dr = -1; dr <= 1; dr++) {
              if (df === 0 && dr === 0) continue;
              const nf = f + df;
              const nr = r + dr;
              if (nf < 0 || nf > 7 || nr < 0 || nr > 7) continue;
              if (!grid[nr][nf] || pieceColor(grid[nr][nf]) === enemy) {
                moves.push({ fromFile: f, fromRank: r, toFile: nf, toRank: nr, piece });
              }
            }
          }
          const homeRank = turn === 'w' ? 0 : 7;
          if (f === 4 && r === homeRank && !isSquareAttacked(grid, 4, homeRank, enemy)) {
            const ks = turn === 'w' ? castling.K : castling.k;
            const qs = turn === 'w' ? castling.Q : castling.q;
            const rookChar = turn === 'w' ? 'R' : 'r';
            if (ks && grid[homeRank][7] === rookChar && !grid[homeRank][5] && !grid[homeRank][6] &&
                !isSquareAttacked(grid, 5, homeRank, enemy) && !isSquareAttacked(grid, 6, homeRank, enemy)) {
              moves.push({ fromFile: 4, fromRank: homeRank, toFile: 6, toRank: homeRank, piece });
            }
            if (qs && grid[homeRank][0] === rookChar && !grid[homeRank][3] && !grid[homeRank][2] && !grid[homeRank][1] &&
                !isSquareAttacked(grid, 3, homeRank, enemy) && !isSquareAttacked(grid, 2, homeRank, enemy)) {
              moves.push({ fromFile: 4, fromRank: homeRank, toFile: 2, toRank: homeRank, piece });
            }
          }
        }
      }
    }

    return moves;
  }

  function generateLegalMoves(state) {
    const pseudo = generatePseudoMoves(state);
    const legal = [];
    for (const move of pseudo) {
      const next = applyMoveToState(state, move);
      // A captured king is not a move. The generator only offers one when the
      // tracker reads a board on the wrong turn or from a broken position, and
      // following that move would send chess.com a square it must refuse.
      if (!findKing(next.grid, state.turn) || !findKing(next.grid, next.turn)) continue;
      if (!isKingInCheck(next.grid, state.turn)) {
        legal.push({ ...move, nextState: next });
      }
    }
    return legal;
  }

  function moveToUci(move) {
    return `${squareName(move.fromFile, move.fromRank)}${squareName(move.toFile, move.toRank)}${move.promotion || ''}`;
  }

  function formatMoveSan(state, legalMoves, targetMove) {
    const piece = targetMove.piece;
    const kind = piece.toLowerCase();
    const toSq = squareName(targetMove.toFile, targetMove.toRank);
    const next = targetMove.nextState || applyMoveToState(state, targetMove);
    const inCheck = isKingInCheck(next.grid, next.turn);
    let suffix = '';
    if (inCheck) {
      const replies = generateLegalMoves(next);
      suffix = replies.length === 0 ? '#' : '+';
    }

    if (kind === 'k' && Math.abs(targetMove.toFile - targetMove.fromFile) === 2) {
      return (targetMove.toFile === 6 ? 'O-O' : 'O-O-O') + suffix;
    }

    const isCapture = Boolean(state.grid[targetMove.toRank][targetMove.toFile]) ||
      (kind === 'p' && targetMove.fromFile !== targetMove.toFile);

    if (kind === 'p') {
      const prefix = isCapture ? `${FILES[targetMove.fromFile]}x` : '';
      const promo = targetMove.promotion ? `=${targetMove.promotion.toUpperCase()}` : '';
      return `${prefix}${toSq}${promo}${suffix}`;
    }

    const siblings = legalMoves.filter(
      (m) =>
        m.piece === piece &&
        m.toFile === targetMove.toFile &&
        m.toRank === targetMove.toRank &&
        (m.fromFile !== targetMove.fromFile || m.fromRank !== targetMove.fromRank)
    );

    let disambig = '';
    if (siblings.length > 0) {
      const sameFile = siblings.some((m) => m.fromFile === targetMove.fromFile);
      const sameRank = siblings.some((m) => m.fromRank === targetMove.fromRank);
      if (!sameFile) {
        disambig = FILES[targetMove.fromFile];
      } else if (!sameRank) {
        disambig = String(targetMove.fromRank + 1);
      } else {
        disambig = `${FILES[targetMove.fromFile]}${targetMove.fromRank + 1}`;
      }
    }

    return `${kind.toUpperCase()}${disambig}${isCapture ? 'x' : ''}${toSq}${suffix}`;
  }

  function pvToSan(fen, uciMoves) {
    let state = parseFen(fen);
    if (!state || !Array.isArray(uciMoves)) return [];
    const out = [];
    for (const uci of uciMoves) {
      if (!uci || uci.length < 4) break;
      const legal = generateLegalMoves(state);
      const match = legal.find((m) => moveToUci(m) === uci.slice(0, 5));
      if (!match) {
        out.push(uci);
        break;
      }
      out.push(formatMoveSan(state, legal, match));
      state = match.nextState;
    }
    return out;
  }

  const FIGURINE_MAP = {
    '\u2654': 'K', '\u265A': 'K',
    '\u2655': 'Q', '\u265B': 'Q',
    '\u2656': 'R', '\u265C': 'R',
    '\u2657': 'B', '\u265D': 'B',
    '\u2658': 'N', '\u265E': 'N'
  };

  function normalizeSanToken(raw) {
    if (!raw || typeof raw !== 'string') return '';
    let s = raw.trim();
    for (const [glyph, letter] of Object.entries(FIGURINE_MAP)) {
      if (s.includes(glyph)) s = s.replaceAll(glyph, letter);
    }
    s = s.replace(/[+#!?]+$/g, '').replace(/\s+/g, '');
    if (s === '0-0' || s === '0-0-0') s = s.replaceAll('0', 'O');
    return s;
  }

  function matchSanMove(state, rawSan) {
    const clean = normalizeSanToken(rawSan);
    if (!clean) return null;
    const legal = generateLegalMoves(state);

    if (clean === 'O-O' || clean === 'O-O-O') {
      const targetFile = clean === 'O-O' ? 6 : 2;
      return legal.find((m) => m.piece.toLowerCase() === 'k' && Math.abs(m.toFile - m.fromFile) === 2 && m.toFile === targetFile) || null;
    }

    const promoMatch = /=([QRBN])$/i.exec(clean);
    const promo = promoMatch ? promoMatch[1].toLowerCase() : null;
    const body = promo ? clean.slice(0, -2) : clean;

    const match = /^([KQRBN])?([a-h])?([1-8])?x?([a-h][1-8])$/.exec(body);
    if (!match) return null;

    const pieceKind = (match[1] || 'P').toLowerCase();
    const fromFileHint = match[2] ? FILES.indexOf(match[2]) : null;
    const fromRankHint = match[3] ? Number.parseInt(match[3], 10) - 1 : null;
    const dest = parseSquare(match[4]);
    if (!dest) return null;

    const candidates = legal.filter((m) => {
      if (m.piece.toLowerCase() !== pieceKind) return false;
      if (m.toFile !== dest.file || m.toRank !== dest.rank) return false;
      if (fromFileHint !== null && m.fromFile !== fromFileHint) return false;
      if (fromRankHint !== null && m.fromRank !== fromRankHint) return false;
      if (promo && m.promotion !== promo) return false;
      if (!promo && m.promotion && m.promotion !== 'q') return false;
      return true;
    });

    // A canonical SAN disambiguates with a file or a rank. If two legal moves
    // fit, the input is not that SAN: choosing the first would play a move
    // nobody asked for, so it is rejected.
    return candidates.length === 1 ? candidates[0] : null;
  }

  function replaySanMoves(sanList) {
    if (!Array.isArray(sanList) || sanList.length === 0) return null;
    let state = parseFen(START_FEN);
    const uciMoves = [];
    for (const raw of sanList) {
      const move = matchSanMove(state, raw);
      if (!move) return null;
      uciMoves.push(moveToUci(move));
      state = move.nextState;
    }
    return { state, uciMoves };
  }

  function formatPvWithNumbers(fen, uciMoves, maxPlies) {
    const parsed = parseFen(fen);
    if (!parsed) return (uciMoves || []).join(' ');
    const sans = pvToSan(fen, (uciMoves || []).slice(0, maxPlies || 8));
    const tokens = [];
    let moveNum = parsed.fullmove;
    let turn = parsed.turn;
    for (let i = 0; i < sans.length; i++) {
      if (turn === 'w') {
        tokens.push(`${moveNum}. ${sans[i]}`);
        turn = 'b';
      } else {
        if (i === 0) tokens.push(`${moveNum}... ${sans[i]}`);
        else tokens.push(sans[i]);
        turn = 'w';
        moveNum++;
      }
    }
    return tokens.join(' ');
  }

  function inferMidgameState(grid, hints = {}) {
    const placement = gridToPlacement(grid);
    let turn = 'w';
    let ep = '-';
    // Where the turn came from. Anything but 'assumed' is evidence; 'assumed'
    // is the fallback and the caller must not play on it.
    let turnSource = 'assumed';

    if (hints.turnOverride === 'w' || hints.turnOverride === 'b') {
      turn = hints.turnOverride;
      turnSource = 'override';
    } else if (typeof hints.plyCount === 'number' && hints.plyCount >= 0) {
      turn = hints.plyCount % 2 === 0 ? 'w' : 'b';
      turnSource = 'ply';
    } else if (Array.isArray(hints.lastHighlightSquares) && hints.lastHighlightSquares.length === 2) {
      const sqA = parseSquare(hints.lastHighlightSquares[0]);
      const sqB = parseSquare(hints.lastHighlightSquares[1]);
      if (sqA && sqB) {
        const pieceA = grid[sqA.rank][sqA.file];
        const pieceB = grid[sqB.rank][sqB.file];
        let dest = null;
        let orig = null;
        if (pieceA && !pieceB) {
          dest = { ...sqA, piece: pieceA };
          orig = sqB;
        } else if (pieceB && !pieceA) {
          dest = { ...sqB, piece: pieceB };
          orig = sqA;
        }
        if (dest) {
          const movedColor = pieceColor(dest.piece);
          turn = movedColor === 'w' ? 'b' : 'w';
          turnSource = 'highlight';
          if (dest.piece.toLowerCase() === 'p' && orig.file === dest.file && Math.abs(dest.rank - orig.rank) === 2) {
            ep = squareName(dest.file, (orig.rank + dest.rank) / 2);
          }
        }
      }
    } else if (hints.activeClockTurn === 'w' || hints.activeClockTurn === 'b') {
      turn = hints.activeClockTurn;
      turnSource = 'clock';
    }

    // A bare board cannot say whether a king or a rook has moved. The pieces
    // can be back on their home squares after a king walk, and the right is
    // gone. Reading the squares as a right gave the search a FEN with KQkq and
    // offered e1g1 in a saved game that could not castle: chess.com refuses
    // that move, so the guess cost the turn. Only a move list proves a right.
    const castling = { K: false, Q: false, k: false, q: false };

    const fullmove = typeof hints.plyCount === 'number' && hints.plyCount >= 0
      ? Math.floor(hints.plyCount / 2) + 1
      : 1;

    return {
      grid: cloneGrid(grid),
      placement,
      turn,
      castling,
      ep,
      halfmove: 0,
      fullmove,
      turnSource
    };
  }

  class ChessStateTracker {
    constructor() {
      this.reset();
    }

    reset() {
      this.currentState = null;
      this.uciMoves = null; // null when attached mid-game without full history from startpos
      this.turnSource = 'assumed';
      this.history = [];
    }

    recordHistory(state, plyCount, uciMoves) {
      this.history.push({
        placement: state.placement,
        turn: state.turn,
        castling: { ...state.castling },
        ep: state.ep,
        halfmove: state.halfmove,
        fullmove: state.fullmove,
        plyCount: typeof plyCount === 'number' ? plyCount : null,
        turnSource: this.turnSource,
        uciMoves: Array.isArray(uciMoves) ? uciMoves.slice() : null
      });
      if (this.history.length > 250) {
        this.history.shift();
      }
    }

    flipTurn() {
      if (!this.currentState) return null;
      this.currentState = {
        ...this.currentState,
        turn: this.currentState.turn === 'w' ? 'b' : 'w',
        ep: '-'
      };
      this.uciMoves = null;
      this.turnSource = 'override';
      return this.getSnapshot(false, null);
    }

    getSnapshot(changed, lastMoveUci) {
      return {
        ...this.currentState,
        fen: buildFen(this.currentState),
        uciMoves: Array.isArray(this.uciMoves) ? this.uciMoves.slice() : null,
        turnSource: this.turnSource,
        // A guess is not evidence: display it, never act on it.
        turnCertain: this.turnSource !== 'assumed',
        changed,
        lastMoveUci
      };
    }

    updateFromDomSnapshot(grid, hints = {}) {
      if (!isValidBoardSnapshot(grid)) return null;
      const placement = gridToPlacement(grid);

      // Standard start position always resets cleanly
      if (placement === START_PLACEMENT && (!hints.plyCount || hints.plyCount === 0)) {
        const prevFen = this.currentState ? buildFen(this.currentState) : null;
        const start = parseFen(START_FEN);
        if (hints.turnOverride === 'w' || hints.turnOverride === 'b') {
          start.turn = hints.turnOverride;
        }
        const changed = prevFen !== buildFen(start);
        this.currentState = start;
        this.uciMoves = [];
        this.turnSource = hints.turnOverride === 'w' || hints.turnOverride === 'b' ? 'override' : 'start';
        if (changed) {
          this.history = [];
          this.recordHistory(start, 0, []);
        }
        return this.getSnapshot(changed, null);
      }

      // Highest accuracy path: exact SAN replay from move 1 when Chess.com move list matches the board
      if (Array.isArray(hints.sanMoves) && hints.sanMoves.length > 0 && hints.turnOverride !== 'w' && hints.turnOverride !== 'b') {
        const targetPlies = typeof hints.plyCount === 'number' && hints.plyCount > 0 && hints.plyCount <= hints.sanMoves.length
          ? hints.sanMoves.slice(0, hints.plyCount)
          : hints.sanMoves;
        const replayed = replaySanMoves(targetPlies);
        if (replayed && replayed.state.placement === placement) {
          const prevFen = this.currentState ? buildFen(this.currentState) : null;
          const prevMovesLen = Array.isArray(this.uciMoves) ? this.uciMoves.length : -1;
          this.currentState = replayed.state;
          this.uciMoves = replayed.uciMoves;
          this.turnSource = 'moves';
          const nextFen = buildFen(this.currentState);
          const changed = prevFen !== nextFen || prevMovesLen !== replayed.uciMoves.length;
          if (changed) {
            this.recordHistory(this.currentState, replayed.uciMoves.length, replayed.uciMoves);
          }
          return this.getSnapshot(changed, replayed.uciMoves[replayed.uciMoves.length - 1] || null);
        }
      }

      // Same board placement as current
      if (this.currentState && this.currentState.placement === placement) {
        let changed = false;
        const seenPlies = Array.isArray(this.uciMoves) ? this.uciMoves.length : null;
        // A rook can leave its corner and come back between two board reads.
        // The placement then looks the same while the right is gone. The board
        // alone cannot prove a right, so an unseen or undone ply drops them
        // all. Keep them only when the move count matches what this tracker saw.
        const staled = seenPlies !== null
          && typeof hints.plyCount === 'number'
          && hints.plyCount !== seenPlies;
        if (staled && this.currentState.castling) {
          this.currentState = {
            ...this.currentState,
            castling: { K: false, Q: false, k: false, q: false }
          };
          this.uciMoves = null;
          this.turnSource = 'ply';
          changed = true;
        }
        if ((hints.turnOverride === 'w' || hints.turnOverride === 'b') && this.currentState.turn !== hints.turnOverride) {
          this.currentState = { ...this.currentState, turn: hints.turnOverride };
          this.uciMoves = null;
          this.turnSource = 'override';
          changed = true;
        }
        return this.getSnapshot(changed, null);
      }

      // Try 1-ply legal move match from currentState
      if (this.currentState) {
        const legal = generateLegalMoves(this.currentState);
        const matched = legal.find((m) => m.nextState.placement === placement);
        if (matched) {
          const uci = moveToUci(matched);
          this.currentState = matched.nextState;
          if (hints.turnOverride === 'w' || hints.turnOverride === 'b') {
            this.currentState.turn = hints.turnOverride;
            this.uciMoves = null;
            this.turnSource = 'override';
          } else if (Array.isArray(this.uciMoves)) {
            this.uciMoves = [...this.uciMoves, uci];
          }
          this.recordHistory(this.currentState, hints.plyCount, this.uciMoves);
          return this.getSnapshot(true, uci);
        }

        // Check history stack for takeback / analysis scrubbing
        for (let i = this.history.length - 1; i >= 0; i--) {
          const entry = this.history[i];
          if (entry.placement !== placement) continue;
          if (typeof hints.plyCount === 'number' && entry.plyCount !== null && entry.plyCount !== hints.plyCount) {
            continue;
          }
          this.currentState = {
            grid: cloneGrid(grid),
            placement: entry.placement,
            turn: hints.turnOverride === 'w' || hints.turnOverride === 'b' ? hints.turnOverride : entry.turn,
            castling: { ...entry.castling },
            ep: entry.ep,
            halfmove: entry.halfmove,
            fullmove: entry.fullmove
          };
          this.uciMoves = Array.isArray(entry.uciMoves) ? entry.uciMoves.slice() : null;
          this.turnSource = hints.turnOverride === 'w' || hints.turnOverride === 'b'
            ? 'override'
            : (entry.turnSource || 'history');
          return this.getSnapshot(true, null);
        }
      }

      // Mid-game attach or board jump fallback
      this.currentState = inferMidgameState(grid, hints);
      this.uciMoves = null;
      this.turnSource = this.currentState.turnSource || 'assumed';
      this.recordHistory(this.currentState, hints.plyCount, null);
      return this.getSnapshot(true, null);
    }
  }

  function parseUciInfoLine(line) {
    if (!line || !line.startsWith('info ')) return null;
    // A line that ends in a bare "pv" still carries a depth and a score, and
    // the old test dropped it because it asked for a trailing space.
    if (!/ (?:pv|score|wdl)(?: |$)/.test(line)) return null;
    const tokens = line.trim().split(/\s+/);
    const result = {
      depth: 0,
      seldepth: 0,
      multipv: 1,
      scoreCp: null,
      mateIn: null,
      wdl: null,
      bound: null,
      nodes: 0,
      nps: 0,
      pv: []
    };

    for (let i = 1; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok === 'depth' && tokens[i + 1]) {
        result.depth = Number.parseInt(tokens[++i], 10) || 0;
      } else if (tok === 'seldepth' && tokens[i + 1]) {
        result.seldepth = Number.parseInt(tokens[++i], 10) || 0;
      } else if (tok === 'multipv' && tokens[i + 1]) {
        result.multipv = Number.parseInt(tokens[++i], 10) || 1;
      } else if (tok === 'nodes' && tokens[i + 1]) {
        result.nodes = Number.parseInt(tokens[++i], 10) || 0;
      } else if (tok === 'nps' && tokens[i + 1]) {
        result.nps = Number.parseInt(tokens[++i], 10) || 0;
      } else if (tok === 'wdl' && tokens[i + 3]) {
        const w = Number.parseInt(tokens[++i], 10);
        const d = Number.parseInt(tokens[++i], 10);
        const l = Number.parseInt(tokens[++i], 10);
        if (!Number.isNaN(w) && !Number.isNaN(d) && !Number.isNaN(l)) {
          result.wdl = [w, d, l];
        }
      } else if (tok === 'score' && tokens[i + 1]) {
        const kind = tokens[++i];
        const val = Number.parseInt(tokens[++i], 10);
        if (!Number.isNaN(val)) {
          if (kind === 'cp') result.scoreCp = val;
          else if (kind === 'mate') result.mateIn = val;
        }
        if (tokens[i + 1] === 'lowerbound' || tokens[i + 1] === 'upperbound') {
          result.bound = tokens[++i];
        }
      } else if (tok === 'pv') {
        result.pv = tokens.slice(i + 1);
        break;
      }
    }

    // A Win-Draw-Loss line carries a result even when the engine sent no score
    // and no moves yet. Dropping it hid the first evaluation of a position.
    if (result.pv.length === 0 && result.scoreCp === null && result.mateIn === null
        && result.wdl === null) return null;
    return result;
  }

  function normalizeWdlForWhite(wdl, turn) {
    if (!Array.isArray(wdl) || wdl.length !== 3) return null;
    const total = wdl[0] + wdl[1] + wdl[2];
    if (total <= 0) return null;
    const sideWin = (wdl[0] / total) * 100;
    const draw = (wdl[1] / total) * 100;
    const sideLoss = (wdl[2] / total) * 100;
    if (turn === 'b') {
      return {
        white: Math.round(sideLoss),
        draw: Math.round(draw),
        black: Math.max(0, 100 - Math.round(sideLoss) - Math.round(draw))
      };
    }
    return {
      white: Math.round(sideWin),
      draw: Math.round(draw),
      black: Math.max(0, 100 - Math.round(sideWin) - Math.round(draw))
    };
  }

  function buildArrowGeometry(fromSq, toSq, flipped, opts = {}) {
    const from = parseSquare(fromSq);
    const to = parseSquare(toSq);
    if (!from || !to) return null;

    const fx = ((flipped ? 7 - from.file : from.file) + 0.5) * 100;
    const fy = ((flipped ? from.rank : 7 - from.rank) + 0.5) * 100;
    const tx = ((flipped ? 7 - to.file : to.file) + 0.5) * 100;
    const ty = ((flipped ? to.rank : 7 - to.rank) + 0.5) * 100;

    const df = Math.abs(to.file - from.file);
    const dr = Math.abs(to.rank - from.rank);
    const isKnight = (df === 1 && dr === 2) || (df === 2 && dr === 1);

    const shaftW = opts.shaftWidth || 16;
    const headW = opts.headWidth || 38;
    const headLen = opts.headLength || 36;
    const tailTrim = opts.tailTrim || 20;
    const tipTrim = opts.tipTrim || 14;

    if (isKnight) {
      // L-shaped bent knight path: travel 2 squares on long leg, then 1 square perpendicular
      const dx = tx - fx;
      const dy = ty - fy;
      const bendX = Math.abs(dx) > Math.abs(dy) ? tx : fx;
      const bendY = Math.abs(dx) > Math.abs(dy) ? fy : ty;

      const u1x = Math.sign(bendX - fx);
      const u1y = Math.sign(bendY - fy);
      const u2x = Math.sign(tx - bendX);
      const u2y = Math.sign(ty - bendY);

      const sx = fx + u1x * tailTrim;
      const sy = fy + u1y * tailTrim;
      const tipX = tx - u2x * tipTrim;
      const tipY = ty - u2y * tipTrim;
      const baseX = tipX - u2x * headLen;
      const baseY = tipY - u2y * headLen;

      const p2x = -u2y;
      const p2y = u2x;
      const hw = headW / 2;

      return {
        kind: 'knight',
        shaftPath: `M ${sx} ${sy} L ${bendX} ${bendY} L ${baseX} ${baseY}`,
        headPath: `M ${tipX} ${tipY} L ${baseX + p2x * hw} ${baseY + p2y * hw} L ${baseX - p2x * hw} ${baseY - p2y * hw} Z`,
        shaftWidth: shaftW
      };
    }

    const dx = tx - fx;
    const dy = ty - fy;
    const len = Math.hypot(dx, dy);
    if (len < 1) return null;
    const ux = dx / len;
    const uy = dy / len;
    const px = -uy;
    const py = ux;

    const sx = fx + ux * tailTrim;
    const sy = fy + uy * tailTrim;
    const tipX = tx - ux * tipTrim;
    const tipY = ty - uy * tipTrim;
    const baseX = tipX - ux * headLen;
    const baseY = tipY - uy * headLen;

    const sw = shaftW / 2;
    const hw = headW / 2;

    const polygon = [
      `M ${sx + px * sw} ${sy + py * sw}`,
      `L ${baseX + px * sw} ${baseY + py * sw}`,
      `L ${baseX + px * hw} ${baseY + py * hw}`,
      `L ${tipX} ${tipY}`,
      `L ${baseX - px * hw} ${baseY - py * hw}`,
      `L ${baseX - px * sw} ${baseY - py * sw}`,
      `L ${sx - px * sw} ${sy - py * sw}`,
      'Z'
    ].join(' ');

    return {
      kind: 'straight',
      polygonPath: polygon,
      shaftWidth: shaftW
    };
  }

  function normalizeScoreForWhite(scoreCp, mateIn, turn) {
    const sign = turn === 'b' ? -1 : 1;
    return {
      whiteCp: scoreCp === null || scoreCp === undefined ? null : scoreCp * sign,
      whiteMate: mateIn === null || mateIn === undefined ? null : mateIn * sign
    };
  }

  function formatEvalText(whiteCp, whiteMate) {
    if (whiteMate !== null && whiteMate !== undefined) {
      return whiteMate > 0 ? `+M${whiteMate}` : `-M${Math.abs(whiteMate)}`;
    }
    // No score is not a score of zero. The panel shows its own dash when this
    // is empty; "0.0" claimed an equal position the engine never gave.
    if (whiteCp === null || whiteCp === undefined) return '';
    const pawns = whiteCp / 100;
    const sign = pawns > 0 ? '+' : '';
    return `${sign}${pawns.toFixed(2)}`;
  }

  const api = {
    FILES,
    START_PLACEMENT,
    START_FEN,
    createEmptyGrid,
    cloneGrid,
    gridsEqual,
    moveLanded,
    squareName,
    parseSquare,
    chessComClassToSquare,
    pieceColor,
    chessComCodeToFenChar,
    gridToPlacement,
    placementToGrid,
    parseFen,
    buildFen,
    isValidBoardSnapshot,
    isKingInCheck,
    isSquareAttacked,
    generateLegalMoves,
    moveToUci,
    formatMoveSan,
    pvToSan,
    matchSanMove,
    replaySanMoves,
    formatPvWithNumbers,
    inferMidgameState,
    ChessStateTracker,
    parseUciInfoLine,
    normalizeScoreForWhite,
    normalizeWdlForWhite,
    formatEvalText,
    buildArrowGeometry
  };

  root.ChessBenchLogic = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);

// 30-chess.js is the rules engine taken from the verified ChessBench build:
// perft(1..3) = 20/400/8902, Kiwipete 48/2039, SAN replay of long games exact.
// It registers itself on globalThis; take a local reference and leave the page
// globals clean.
const Chess = globalThis.ChessBenchLogic;
if (!Chess) throw new Error('CHESS WRAITH: rules module missing');
try {
  delete globalThis.ChessBenchLogic;
} catch {
  globalThis.ChessBenchLogic = undefined;
}

// Board reader for chess.com. Verified against the live analysis board: the
// grid, orientation, ply list, SAN list, last-move highlights, clock and
// opponent rating all come from the same DOM shapes the extension used.

const BOARD_SELECTORS = ['wc-chess-board', 'chess-board', '#board-single', '.board'];
const MOVE_LIST_SELECTOR = 'wc-simple-move-list, wc-vertical-move-list, wc-move-list, .vertical-move-list, vertical-move-list, .move-list, .move-list-component';

function findBoardElement() {
  for (const sel of BOARD_SELECTORS) {
    for (const node of document.querySelectorAll(sel)) {
      const rect = node.getBoundingClientRect();
      if (rect.width >= 150 && rect.height >= 150 && node.querySelector('.piece')) return node;
    }
  }
  return null;
}

function isBoardFlipped(boardEl) {
  if (!boardEl) return false;
  if (boardEl.classList.contains('flipped')) return true;
  const attr = boardEl.getAttribute('flipped');
  if (attr === 'true' || attr === '') return true;
  for (const txt of boardEl.querySelectorAll('svg.coordinates text')) {
    if (txt.textContent && txt.textContent.trim() === '1') {
      const y = Number.parseFloat(txt.getAttribute('y') || '50');
      if (!Number.isNaN(y) && y < 40) return true;
    }
  }
  return false;
}

function readGridFromBoard(boardEl, flipped) {
  const grid = Chess.createEmptyGrid();
  const boardRect = boardEl.getBoundingClientRect();
  if (boardRect.width < 100 || boardRect.height < 100) return null;

  let hasDragging = false;
  for (const pieceEl of boardEl.querySelectorAll('.piece')) {
    if (
      pieceEl.closest('.promotion-window') ||
      pieceEl.closest('.board-modal') ||
      pieceEl.closest('.spare-pieces') ||
      pieceEl.classList.contains('ghost') ||
      pieceEl.classList.contains('capture-hint')
    ) {
      continue;
    }
    if (pieceEl.classList.contains('dragging')) hasDragging = true;

    let fenChar = null;
    let sqName = null;
    for (const cls of pieceEl.classList) {
      if (!fenChar && /^[wb][prnbqk]$/.test(cls)) fenChar = Chess.chessComCodeToFenChar(cls);
      const m = /^square-([1-8])([1-8])$/.exec(cls);
      if (m) sqName = Chess.chessComClassToSquare(m[1], m[2]);
    }
    if (!fenChar) continue;

    if (!sqName && pieceEl.dataset && pieceEl.dataset.square) {
      const ds = pieceEl.dataset.square;
      if (/^[a-h][1-8]$/.test(ds)) sqName = ds;
      else if (/^[1-8][1-8]$/.test(ds)) sqName = Chess.chessComClassToSquare(ds[0], ds[1]);
    }

    if (!sqName) {
      const pRect = pieceEl.getBoundingClientRect();
      if (pRect.width > 0 && pRect.height > 0) {
        const rx = (pRect.left + pRect.width / 2 - boardRect.left) / boardRect.width;
        const ry = (pRect.top + pRect.height / 2 - boardRect.top) / boardRect.height;
        if (rx >= 0 && rx <= 1 && ry >= 0 && ry <= 1) {
          const col = clamp(Math.floor(rx * 8), 0, 7);
          const row = clamp(Math.floor(ry * 8), 0, 7);
          const file = flipped ? 7 - col : col;
          const rank = flipped ? row : 7 - row;
          grid[rank][file] = fenChar;
          continue;
        }
      }
    }

    const parsed = Chess.parseSquare(sqName);
    if (parsed) grid[parsed.rank][parsed.file] = fenChar;
  }

  if (hasDragging) return { grid, isDragging: true, valid: false };
  return { grid, isDragging: false, valid: Chess.isValidBoardSnapshot(grid) };
}

function readLastHighlightSquares(boardEl) {
  const squares = new Set();
  for (const el of boardEl.querySelectorAll('.highlight')) {
    const bg = el.style && el.style.backgroundColor;
    if (bg && !bg.includes('255, 255, 51') && !bg.includes('246, 246, 105')) continue;
    for (const cls of el.classList) {
      const m = /^square-([1-8])([1-8])$/.exec(cls);
      if (m) {
        const sq = Chess.chessComClassToSquare(m[1], m[2]);
        if (sq) squares.add(sq);
      }
    }
  }
  return squares.size === 2 ? Array.from(squares) : [];
}

function extractSanFromNode(node) {
  if (!node) return '';
  let figurine = '';
  const figEl = node.querySelector('[data-figurine]');
  if (figEl) figurine = figEl.getAttribute('data-figurine') || '';
  else {
    const iconEl = node.querySelector('.icon-font-chess');
    if (iconEl) {
      const cls = iconEl.className || '';
      if (cls.includes('knight')) figurine = 'N';
      else if (cls.includes('bishop')) figurine = 'B';
      else if (cls.includes('rook')) figurine = 'R';
      else if (cls.includes('queen')) figurine = 'Q';
      else if (cls.includes('king')) figurine = 'K';
    }
  }
  return sanFromNodeText(node.textContent, figurine);
}

// Pure: a move node's text can carry a leading move number ("1.e4"), a whole
// pair ("1. e4 e5") or the clock after the move ("e4 0:02:59"), and the piece
// can live in an icon instead of the text. Only the first token is the SAN:
// gluing the rest on produced "e4e5" and "e40:02:59", which no replay accepts.
const NOT_A_MOVE = /^(?:1-0|0-1|1\/2-1\/2|\*|\d+:\d{2}(?::\d{2})?)$/;
const FIGURINE_LETTER = {
  '\u2654': 'K', '\u2655': 'Q', '\u2656': 'R', '\u2657': 'B', '\u2658': 'N',
  '\u265A': 'K', '\u265B': 'Q', '\u265C': 'R', '\u265D': 'B', '\u265E': 'N'
};

function sanFromNodeText(text, figurine) {
  const raw = String(text || '').trim().replace(/\s+/g, ' ');
  if (!raw) return '';
  // Analysis boards annotate moves ("e4!", "e5?!"); the glyph is not SAN.
  let clean = raw.replace(/^\d+\.+\s*/, '').split(' ')[0].replace(/[!?]+$/, '');
  if (!clean) return '';
  // A result marker or a lone clock is not a move. A move list can hold one
  // after the last move; returning it made the replay reject the whole game.
  if (NOT_A_MOVE.test(clean)) return '';
  // A pawn figurine has no PGN letter: drop the glyph and keep "e4". The
  // other figurines map to their piece letter.
  if (clean[0] === '\u2659' || clean[0] === '\u265F') clean = clean.slice(1);
  if (FIGURINE_LETTER[clean[0]]) clean = FIGURINE_LETTER[clean[0]] + clean.slice(1);
  if (!/^[KQRBNOa-h0]/.test(clean)) return '';
  // A pawn "figurine" is just a pawn: prefixing it would turn exd5 into Pexd5.
  const piece = FIGURINE_LETTER[figurine] || String(figurine || '').toUpperCase();
  if (/^[KQRBN]$/.test(piece) && !/^[KQRBNO0]/.test(clean)) return `${piece}${clean}`;
  return clean;
}

// Move lists show up in two shapes: nodes tagged with data-ply (analysis boards
// and older layouts) and plain .node rows inside a move-list component. The
// second shape carries no reliable ply attribute, so DOM order is the ply.
// Both are read here once per scan; callers pass the result to the helpers.
function readMoveNodes() {
  // A live page carries data-ply on other widgets too (review steps, promo
  // hints). Reading every match made one stray high ply look like a hole and
  // the whole history was refused. Only nodes inside the move list count.
  const tagged = Array.from(document.querySelectorAll('[data-ply]'))
    .filter((node) => node.closest(MOVE_LIST_SELECTOR));
  if (tagged.length > 0) {
    return tagged.map((node) => {
      const ply = Number.parseInt(node.getAttribute('data-ply'), 10);
      return {
        node,
        ply: Number.isNaN(ply) ? null : ply,
        selected: node.matches('.selected') || Boolean(node.querySelector('.selected'))
      };
    });
  }
  const rows = [];
  for (const list of document.querySelectorAll(MOVE_LIST_SELECTOR)) {
    for (const node of list.querySelectorAll('.node')) rows.push(node);
  }
  if (rows.length === 0) return [];
  return rows.map((node, index) => ({
    node,
    ply: index + 1,
    selected: node.classList.contains('selected') || node.classList.contains('current')
  }));
}

function readSanMoveList(entries = readMoveNodes()) {
  return sanListFromEntries(
    entries.map((entry) => ({
      ply: entry.ply,
      san: extractSanFromNode(entry.node),
      selected: entry.selected
    }))
  );
}

// Pure: a list with a hole cannot be trusted as a move history, so it becomes
// an empty list instead of a wrong one.
function sanListFromEntries(entries) {
  const moves = (entries || []).filter((entry) => entry && entry.ply > 0 && entry.san);
  if (moves.length === 0) return [];
  const byPly = new Map();
  let maxPly = 0;
  for (const entry of moves) {
    if (!byPly.has(entry.ply)) byPly.set(entry.ply, entry.san);
    if (entry.ply > maxPly) maxPly = entry.ply;
  }
  if (maxPly === 0 || byPly.size < maxPly) return [];
  const list = [];
  for (let i = 1; i <= maxPly; i++) list.push(byPly.get(i));
  return list;
}

function readPlyCount(entries = readMoveNodes()) {
  return plyFromEntries(entries);
}

// Pure: the highlighted node is the current ply; otherwise the last one is.
function plyFromEntries(entries) {
  if (!Array.isArray(entries) || entries.length === 0) return null;
  const selected = entries.find((entry) => entry && entry.selected && entry.ply);
  if (selected) return selected.ply;
  let maxPly = 0;
  for (const entry of entries) {
    if (entry && entry.ply && entry.ply > maxPly) maxPly = entry.ply;
  }
  return maxPly || null;
}

function readActiveClockTurn(flipped) {
  const activeClock = document.querySelector('.clock-player-turn');
  if (!activeClock) return null;
  if (activeClock.closest('.board-layout-bottom, .player-bottom, #board-layout-player-bottom')) {
    return flipped ? 'b' : 'w';
  }
  if (activeClock.closest('.board-layout-top, .player-top, #board-layout-player-top')) {
    return flipped ? 'w' : 'b';
  }
  return null;
}

function parseClockTextSeconds(raw) {
  if (!raw) return null;
  const text = String(raw).replace(/\s+/g, '').trim();
  if (!text) return null;
  const parts = text.split(':');
  const whole = (value) => /^\d+$/.test(value);
  const seconds = (value) => /^\d+(?:\.\d+)?$/.test(value);
  if (parts.length === 1) {
    if (!seconds(parts[0])) return null;
    return Number(parts[0]);
  }
  if (parts.length === 2) {
    if (!whole(parts[0]) || !seconds(parts[1])) return null;
    const mins = Number(parts[0]);
    const secs = Number(parts[1]);
    if (mins > 59 || secs >= 60) return null;
    return mins * 60 + secs;
  }
  if (parts.length === 3) {
    if (!whole(parts[0]) || !whole(parts[1]) || !seconds(parts[2])) return null;
    const hrs = Number(parts[0]);
    const mins = Number(parts[1]);
    const secs = Number(parts[2]);
    if (mins > 59 || secs >= 60) return null;
    return hrs * 3600 + mins * 60 + secs;
  }
  return null;
}

function readClockSeconds(mySide, flipped) {
  const bottomColor = flipped ? 'b' : 'w';
  const isBottom = !mySide || mySide === bottomColor;
  const sel = isBottom
    ? '.board-layout-bottom .clock-component, .player-bottom .clock-component, #board-layout-player-bottom .clock-component, .clock-bottom'
    : '.board-layout-top .clock-component, .player-top .clock-component, #board-layout-player-top .clock-component, .clock-top';
  let clockEl = document.querySelector(sel);
  if (!clockEl) {
    // The active clock is a fallback only while it belongs to our side: on the
    // opponent's turn it is their clock, and reading it set the time manager
    // to the wrong number.
    const active = document.querySelector('.clock-player-turn');
    if (!active) return null;
    const turn = readActiveClockTurn(flipped);
    if (mySide && turn && turn !== mySide) return null;
    clockEl = active;
  }
  return parseClockTextSeconds(clockEl.textContent);
}

// Measured 2026-11-26: the live layout puts the players in `.board-layout-top` /
// `.player-top`, and the rating survives under three different names depending
// on the page (`user-tagline-rating`, `[data-cy]`, and the vs-computer
// `[data-user-block-part="rating"]` holding `(1234)`). Signed out, the game
// page shows no rating at all, so this returns null there — the caller treats
// that as "unknown opponent", not as 1500.
function ratingNumber(text) {
  if (!text) return null;
  const m = /(\d{3,4})/.exec(String(text).replace(/\s+/g, ' '));
  if (!m) return null;
  const rating = Number.parseInt(m[1], 10);
  // 100 is the floor of the rating pool, not of the bot market: the account in
  // front of the script was 133 and the opponent 113, and the old 250 minimum
  // threw both away — leaving the estimate to invent a 2000 for a 113 player.
  return rating >= 100 && rating <= 3500 ? rating : null;
}

// Both player rows carry a rating; which row is the opponent depends on the
// side we play. The lookup used to require one of four container classes, so a
// layout the list did not know (or the computer page) returned null — and the
// panel filled that gap with the ACPL estimate, showing a 113 opponent as ~2000.
// Read the two numbers wherever they live, then assign them to top and bottom.
const RATING_NODE_SELECTOR = [
  '.user-tagline-rating',
  '[data-cy="user-tagline-rating"]',
  '[data-user-block-part="rating"]',
  '[class*="user-rating"]',
  '[class*="tagline-rating"]',
  '[data-test-element="rating"]'
].join(',');

const PLAYER_BLOCK_SELECTOR = [
  '.player-component',
  '.player-row-component',
  '.board-layout-top',
  '.board-layout-bottom',
  '.player-top',
  '.player-bottom',
  '[class*="player-component"]'
].join(',');

// The row a rating belongs to, from the nearest ancestor whose class names it.
// No layout is required, so this also answers on a detached or hidden row.
function ratingBand(el) {
  let node = el;
  for (let depth = 0; node && depth < 14; depth += 1, node = node.parentElement) {
    const cls = String(node.className || '');
    if (/(^|[-_ ])top($|[-_ ])/.test(cls)) return 'top';
    if (/(^|[-_ ])bottom($|[-_ ])/.test(cls)) return 'bottom';
  }
  return '';
}

// Every short `(1234)` leaf on the page, deduped. The tagline selector is
// enough on the layouts measured so far; the leaf sweep under a player block is
// the fallback for a renamed class, because the shape of the number is stable.
function ratingNodes() {
  const out = [];
  const seen = new Set();
  const add = (el) => {
    if (seen.has(el)) return;
    seen.add(el);
    const text = (el.textContent || '').trim();
    if (text.length > 7 || !/^\(?\d{3,4}\)?$/.test(text)) return;
    const rating = ratingNumber(text);
    if (rating) out.push({ el, rating, band: ratingBand(el) });
  };
  for (const el of document.querySelectorAll(RATING_NODE_SELECTOR)) add(el);
  for (const root of document.querySelectorAll(PLAYER_BLOCK_SELECTOR)) {
    for (const leaf of root.querySelectorAll('*')) {
      if (leaf.children.length) continue;
      add(leaf);
    }
  }
  return out;
}

function readBoardRatings() {
  const found = ratingNodes();
  if (!found.length) return { top: null, bottom: null };
  const ordered = found.slice().sort((a, b) => (a.el.compareDocumentPosition(b.el) & 4 ? -1 : 1));
  let top = ordered.find((n) => n.band === 'top') || null;
  let bottom = ordered.find((n) => n.band === 'bottom') || null;
  if (!top && !bottom && ordered.length >= 2) {
    // No row class at all: document order is the only signal, and it is right
    // on chess.com, where the opponent row is painted first.
    top = ordered[0];
    bottom = ordered[ordered.length - 1];
  } else if (!top) {
    top = ordered.find((n) => n !== bottom) || null;
  } else if (!bottom) {
    bottom = ordered.find((n) => n !== top) || null;
  }
  // A single rating: the board's own geometry says which row it is on. jsdom and
  // a hidden page report zeros, so the answer stays unknown there instead of
  // guessing a side.
  if (ordered.length === 1) {
    const only = top || bottom;
    const board = findBoardElement();
    const rect = board && board.getBoundingClientRect();
    const r = only && only.el.getBoundingClientRect();
    if (only && r && r.height > 0 && rect && rect.height > 0) {
      const isTop = r.top + r.height / 2 < rect.top + rect.height / 2;
      return isTop ? { top: only.rating, bottom: null } : { top: null, bottom: only.rating };
    }
    // No row class and no layout: the side is unknown. The fallback above set
    // `top` only so the geometry could use it, and returning it when the
    // geometry cannot decide attributed the only rating to the opponent.
    if (!only || !only.band) return { top: null, bottom: null };
  }
  return { top: top ? top.rating : null, bottom: bottom ? bottom.rating : null };
}

function opponentRatingFrom(ratings, mySide, flipped) {
  const bottomColor = flipped ? 'b' : 'w';
  const oppIsTop = !mySide || mySide === bottomColor;
  return (oppIsTop ? ratings.top : ratings.bottom) || null;
}

function myRatingFrom(ratings, mySide, flipped) {
  const bottomColor = flipped ? 'b' : 'w';
  const oppIsTop = !mySide || mySide === bottomColor;
  return (oppIsTop ? ratings.bottom : ratings.top) || null;
}

function readOpponentRating(mySide, flipped) {
  return opponentRatingFrom(readBoardRatings(), mySide, flipped);
}

function readMyRating(mySide, flipped) {
  return myRatingFrom(readBoardRatings(), mySide, flipped);
}

// The rival's username in the player row. Chess.com has used three node shapes
// for the name (`cc-user-username-component`, `user-username-component`, the
// compact tagline) plus a plain member link, so the reader tries all of them
// inside the row its own band class names. No name, a placeholder or the
// signed-in account's own name is null, never a guess.
const USERNAME_SELECTOR = [
  '.cc-user-username-component',
  '.user-username-component',
  '.user-tagline-compact-username',
  '[data-test-element="user-tagline-username"]',
  '[data-username]',
  'a[href*="/member/"]'
].join(',');

function usernameFromNode(node) {
  if (!node) return '';
  const attr = typeof node.getAttribute === 'function' ? node.getAttribute('data-username') : '';
  if (attr) return normalizeAccountName(attr);
  const href = typeof node.getAttribute === 'function' ? node.getAttribute('href') : '';
  if (href) {
    const match = /\/member\/([^/?#]+)/i.exec(href);
    if (match) {
      try {
        return normalizeAccountName(decodeURIComponent(match[1]));
      } catch {
        return normalizeAccountName(match[1]);
      }
    }
  }
  const text = typeof node.textContent === 'string' ? node.textContent.trim().split(/\s+/)[0] : '';
  return normalizeAccountName(text);
}

function readOpponentName(mySide, flipped) {
  const doc = typeof document !== 'undefined' ? document : null;
  if (!doc || typeof doc.querySelectorAll !== 'function') return null;
  const own = typeof currentAccount === 'function' ? currentAccount() : 'anonymous';
  const rows = { top: [], bottom: [], other: [] };
  const seen = new Set();
  for (const node of doc.querySelectorAll(USERNAME_SELECTOR)) {
    if (seen.has(node)) continue;
    seen.add(node);
    const name = usernameFromNode(node);
    if (!name || name === 'anonymous' || name === 'guest' || name === 'opponent' || name === 'you') continue;
    const band = ratingBand(node);
    if (band === 'top' || band === 'bottom') rows[band].push(name);
    else if (typeof node.closest === 'function' && node.closest(PLAYER_BLOCK_SELECTOR)) rows.other.push(name);
  }
  const pick = (list) => list.find((name) => name && name !== own) || '';
  let top = pick(rows.top);
  let bottom = pick(rows.bottom);
  if (!top && !bottom && rows.other.length) {
    // No row class at all: chess.com paints the opponent row first.
    const names = [...new Set(rows.other)];
    if (names.length === 2) {
      top = names[0];
      bottom = names[1];
    }
  }
  const bottomColor = flipped ? 'b' : 'w';
  const oppIsTop = !mySide || mySide === bottomColor;
  const name = oppIsTop ? top : bottom;
  if (!name || name === own) return null;
  return name;
}

// Measured on a real finished game page (chess.com, August 2026): the dialog is
// `.game-over-modal-shell-container` > `.board-modal-component` >
// `.game-over-modal-header-component`, whose title names the winner ("Black
// Won"). The older `.game-over-modal` / `.game-review-buttons` markup is kept as
// a fallback because it is what this file used to look for.
function isGameOverDom() {
  for (const sel of [
    '.game-over-modal-header-component',
    '.game-over-modal-title-component',
    '.game-over-modal-shell-container',
    '.board-modal-component',
    '.game-over-modal-content',
    '.game-over-header-component',
    '.game-over-modal',
    '.modal-game-over-component'
  ]) {
    const el = document.querySelector(sel);
    if (el && domShown(el)) return true;
  }
  return false;
}

// An element is on screen when it, or something above it, is laid out. The real
// dialog sits inside a fixed board overlay and is itself `position: relative`,
// so asking only about the element's own offsetParent answers "hidden" for a
// modal that fills the board.
function domShown(el) {
  let node = el;
  for (let depth = 0; node && depth < 8; depth += 1) {
    const style = getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    if (node.offsetParent !== null || style.position === 'fixed') return true;
    node = node.parentElement;
  }
  return false;
}

function isPromotionWindowOpen() {
  return Boolean(document.querySelector('.promotion-window'));
}

function hasPremove(boardEl) {
  try {
    return Boolean(
      document.querySelector('.premove-square, .premove') ||
        (boardEl && boardEl.querySelector('.premove'))
    );
  } catch {
    return false;
  }
}

function scanBoard(mySide) {
  const boardEl = findBoardElement();
  if (!boardEl) return null;

  const flipped = isBoardFlipped(boardEl);
  const read = readGridFromBoard(boardEl, flipped);
  if (!read || read.isDragging || !read.valid) {
    return { boardEl, flipped, valid: false, isDragging: Boolean(read && read.isDragging) };
  }

  const moveNodes = readMoveNodes();
  return {
    boardEl,
    rect: boardEl.getBoundingClientRect(),
    flipped,
    valid: true,
    grid: read.grid,
    plyCount: readPlyCount(moveNodes),
    sanMoves: readSanMoveList(moveNodes),
    lastHighlightSquares: readLastHighlightSquares(boardEl),
    activeClockTurn: readActiveClockTurn(flipped),
    clockSeconds: readClockSeconds(mySide, flipped),
    opponentRating: readOpponentRating(mySide, flipped),
    myRating: readMyRating(mySide, flipped),
    opponentName: readOpponentName(mySide, flipped),
    gameOver: isGameOverDom()
  };
}

// The panel can say 'Nf3', but a player reads an arrow faster than a SAN line.
// This paints the engine's choice on the board itself: one SVG, no innerHTML,
// no pointer events, and the same eight-by-eight grid the reader already uses.
const OVERLAY_ATTR = 'data-cw-overlay';
const OVERLAY_OURS = '#5cf2a0';
const OVERLAY_THREAT = '#ff6f6f';
// The second and third engine lines: blue and gold, thinner than the best
// arrow and each with its score in a small pill.
const OVERLAY_CANDIDATE = ['#63c8ff', '#ffd166'];
// Ring colours for the threat marks: red is your loose piece, gold is theirs,
// blue dashed is your pinned piece. They match the panel's bad, warn and info
// colours, so the board and the Threats card say the same thing.
const OVERLAY_MARK_YOU = '#ff6f6f';
const OVERLAY_MARK_THEM = '#ffd166';
const OVERLAY_MARK_PIN = '#63c8ff';
const OVERLAY_NS = 'http://www.w3.org/2000/svg';

function overlayCell(square, flipped) {
  const parsed = Chess.parseSquare(square);
  if (!parsed) return null;
  return {
    x: flipped ? 7 - parsed.file : parsed.file,
    y: flipped ? parsed.rank : 7 - parsed.rank
  };
}

// Cell centres, shortened at both ends: an arrow that starts under the piece
// and ends under the target hides the two squares the user wants to see.
function overlayArrow(uci, flipped) {
  if (typeof uci !== 'string' || uci.length < 4) return null;
  const from = overlayCell(uci.slice(0, 2), flipped);
  const to = overlayCell(uci.slice(2, 4), flipped);
  if (!from || !to) return null;
  const ax = from.x + 0.5;
  const ay = from.y + 0.5;
  const bx = to.x + 0.5;
  const by = to.y + 0.5;
  const dx = bx - ax;
  const dy = by - ay;
  const length = Math.hypot(dx, dy);
  if (!length) return null;
  const ux = dx / length;
  const uy = dy / length;
  return {
    x1: ax + ux * 0.20,
    y1: ay + uy * 0.20,
    x2: bx - ux * 0.42,
    y2: by - uy * 0.42,
    ux,
    uy,
    length
  };
}

function overlaySvg(boardEl) {
  if (!boardEl || typeof boardEl.querySelector !== 'function') return null;
  let svg = boardEl.querySelector(`svg[${OVERLAY_ATTR}]`);
  if (svg) return svg;
  svg = document.createElementNS(OVERLAY_NS, 'svg');
  svg.setAttribute(OVERLAY_ATTR, '1');
  svg.setAttribute('viewBox', '0 0 8 8');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.position = 'absolute';
  svg.style.left = '0';
  svg.style.top = '0';
  svg.style.width = '100%';
  svg.style.height = '100%';
  svg.style.pointerEvents = 'none';
  svg.style.zIndex = '6';
  svg.style.overflow = 'visible';
  boardEl.appendChild(svg);
  return svg;
}

function drawOverlayArrow(svg, arrow, color, width, opacity, dash = '') {
  if (!svg || !arrow || arrow.length < 0.25) return;
  const line = document.createElementNS(OVERLAY_NS, 'line');
  line.setAttribute('x1', String(arrow.x1));
  line.setAttribute('y1', String(arrow.y1));
  line.setAttribute('x2', String(arrow.x2));
  line.setAttribute('y2', String(arrow.y2));
  line.setAttribute('stroke', color);
  line.setAttribute('stroke-width', String(width));
  line.setAttribute('stroke-linecap', 'round');
  line.setAttribute('opacity', String(opacity));
  if (dash) line.setAttribute('stroke-dasharray', dash);
  line.setAttribute('data-cw-arrow', 'shaft');
  const head = 0.26;
  const half = 0.15;
  const tipX = arrow.x2 + arrow.ux * head;
  const tipY = arrow.y2 + arrow.uy * head;
  const poly = document.createElementNS(OVERLAY_NS, 'polygon');
  poly.setAttribute('points', [
    `${tipX},${tipY}`,
    `${arrow.x2 - arrow.uy * half},${arrow.y2 + arrow.ux * half}`,
    `${arrow.x2 + arrow.uy * half},${arrow.y2 - arrow.ux * half}`
  ].join(' '));
  poly.setAttribute('fill', color);
  poly.setAttribute('opacity', String(opacity));
  poly.setAttribute('data-cw-arrow', 'head');
  svg.appendChild(line);
  svg.appendChild(poly);
}

// A short score for the pill on the board: one decimal in pawns, or the mate
// count. The panel keeps two decimals; the board needs a quick read.
function overlayScoreText(line) {
  if (!line || typeof line !== 'object') return '';
  const mate = line.whiteMate !== null && line.whiteMate !== undefined ? Number(line.whiteMate) : null;
  if (mate !== null && Number.isFinite(mate)) return mate > 0 ? `+M${mate}` : `-M${Math.abs(mate)}`;
  const cp = line.whiteCp !== null && line.whiteCp !== undefined ? Number(line.whiteCp) : null;
  if (cp !== null && Number.isFinite(cp)) {
    const pawns = Math.sign(cp) * Math.round(Math.abs(cp) / 10) / 10;
    return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
  }
  return typeof line.evalText === 'string' ? line.evalText : '';
}

// A pill near the arrow, on the side of the shaft. Two labels that would sit
// on top of each other try the other side and then a wider offset, so the
// second and third scores stay readable when the moves are close together.
const OVERLAY_LABEL_H = 0.36;
function overlayLabelBox(arrow, text, index = 0, placed = []) {
  if (!arrow || !text) return null;
  const w = 0.155 * String(text).length + 0.24;
  const h = OVERLAY_LABEL_H;
  const mx = (arrow.x1 + arrow.x2) / 2;
  const my = (arrow.y1 + arrow.y2) / 2;
  const px = -arrow.uy;
  const py = arrow.ux;
  const side = index === 1 ? -1 : 1;
  const offsets = [0.42 * side, -0.42 * side, 0.86 * side, -0.86 * side];
  let cx = mx;
  let cy = my;
  for (const off of offsets) {
    const tx = clamp(mx + px * off, w / 2 + 0.06, 8 - w / 2 - 0.06);
    const ty = clamp(my + py * off, h / 2 + 0.06, 8 - h / 2 - 0.06);
    const hit = placed.some((box) => Math.abs(box.cx - tx) < (box.w + w) / 2 + 0.04
      && Math.abs(box.cy - ty) < (box.h + h) / 2 + 0.04);
    cx = tx;
    cy = ty;
    if (!hit) break;
  }
  return { x: cx - w / 2, y: cy - h / 2, w, h, cx, cy, text: String(text) };
}

function drawOverlayLabel(svg, box, color, kind) {
  if (!svg || !box) return;
  const group = document.createElementNS(OVERLAY_NS, 'g');
  group.setAttribute('data-cw-label', kind);
  group.setAttribute('data-score', box.text);
  const rect = document.createElementNS(OVERLAY_NS, 'rect');
  rect.setAttribute('x', String(box.x));
  rect.setAttribute('y', String(box.y));
  rect.setAttribute('width', String(box.w));
  rect.setAttribute('height', String(box.h));
  rect.setAttribute('rx', '0.09');
  rect.setAttribute('fill', '#0b110e');
  rect.setAttribute('fill-opacity', '0.86');
  rect.setAttribute('stroke', color);
  rect.setAttribute('stroke-width', '0.025');
  const text = document.createElementNS(OVERLAY_NS, 'text');
  text.setAttribute('x', String(box.cx));
  text.setAttribute('y', String(box.cy));
  text.setAttribute('text-anchor', 'middle');
  text.setAttribute('dominant-baseline', 'central');
  text.setAttribute('font-size', '0.24');
  text.setAttribute('font-weight', '700');
  text.setAttribute('font-family', 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace');
  text.setAttribute('fill', '#ffffff');
  text.textContent = box.text;
  group.appendChild(rect);
  group.appendChild(text);
  svg.appendChild(group);
}

// The badge on the square of the last move: ?! for an inaccuracy, ? for a
// mistake and ?? for a blunder. A clean or good move gets no badge.
const OVERLAY_BADGE = {
  inaccuracy: { text: '?!', color: '#ffd166' },
  mistake: { text: '?', color: '#ff9a5c' },
  blunder: { text: '??', color: '#ff6f6f' }
};

function overlayBadgeBox(badge, flipped) {
  if (!badge || typeof badge !== 'object') return null;
  const spec = OVERLAY_BADGE[badge.label];
  if (!spec) return null;
  const cell = overlayCell(badge.square, flipped);
  if (!cell) return null;
  const w = 0.155 * spec.text.length + 0.24;
  const h = 0.36;
  const x = clamp(cell.x + 0.06, 0.04, 8 - w - 0.04);
  const y = clamp(cell.y + 0.06, 0.04, 8 - h - 0.04);
  return {
    x,
    y,
    w,
    h,
    cx: x + w / 2,
    cy: y + h / 2,
    text: spec.text,
    color: spec.color,
    label: badge.label,
    square: String(badge.square)
  };
}

function drawOverlayBadge(svg, box) {
  if (!svg || !box) return;
  const group = document.createElementNS(OVERLAY_NS, 'g');
  group.setAttribute('data-cw-badge', box.label);
  group.setAttribute('data-square', box.square);
  const rect = document.createElementNS(OVERLAY_NS, 'rect');
  rect.setAttribute('x', String(box.x));
  rect.setAttribute('y', String(box.y));
  rect.setAttribute('width', String(box.w));
  rect.setAttribute('height', String(box.h));
  rect.setAttribute('rx', '0.09');
  rect.setAttribute('fill', '#0b110e');
  rect.setAttribute('fill-opacity', '0.9');
  rect.setAttribute('stroke', box.color);
  rect.setAttribute('stroke-width', '0.03');
  const text = document.createElementNS(OVERLAY_NS, 'text');
  text.setAttribute('x', String(box.cx));
  text.setAttribute('y', String(box.cy));
  text.setAttribute('text-anchor', 'middle');
  text.setAttribute('dominant-baseline', 'central');
  text.setAttribute('font-size', '0.24');
  text.setAttribute('font-weight', '800');
  text.setAttribute('font-family', 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace');
  text.setAttribute('fill', '#ffffff');
  text.textContent = box.text;
  group.appendChild(rect);
  group.appendChild(text);
  svg.appendChild(group);
}

// The centre of a square in the overlay grid, for a ring around the piece.
function overlayRing(square, flipped) {
  const cell = overlayCell(square, flipped);
  if (!cell) return null;
  return { cx: cell.x + 0.5, cy: cell.y + 0.5 };
}

// The rings for the Threats card, in the same order the card lists them: your
// loose pieces first, then theirs, then your pinned pieces. A square that is
// already red does not get a second ring: the loose piece is the one to look
// at first. Junk rows are skipped, never drawn as a guess.
function overlayMarks(threats, flipped, enabled = true) {
  if (!enabled || !threats || typeof threats !== 'object') return [];
  const rows = [];
  const seen = new Set();
  const add = (list, kind, color, dashed) => {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      const square = item && typeof item.square === 'string' ? item.square : '';
      if (!square || seen.has(square)) continue;
      const ring = overlayRing(square, flipped);
      if (!ring) continue;
      seen.add(square);
      rows.push({ square, kind, color, dashed, cx: ring.cx, cy: ring.cy });
    }
  };
  add(threats.you, 'you', OVERLAY_MARK_YOU, false);
  add(threats.them, 'them', OVERLAY_MARK_THEM, false);
  add(threats.pins, 'pin', OVERLAY_MARK_PIN, true);
  return rows;
}

// The opponent's best capture on your most valuable loose piece: a dashed red
// arrow from the attacker to the piece, so the board shows what they threaten.
function overlayThreatArrow(threats, flipped, enabled = true) {
  if (!enabled || !threats || typeof threats !== 'object') return null;
  const capture = threats.capture;
  if (!capture || typeof capture !== 'object') return null;
  const from = typeof capture.from === 'string' ? capture.from : '';
  const square = typeof capture.square === 'string' ? capture.square : '';
  if (from.length !== 2 || square.length !== 2 || from === square) return null;
  const arrow = overlayArrow(from + square, flipped);
  if (!arrow) return null;
  return { from, square, arrow };
}

// A dark halo under the colour keeps the ring readable on a light board and on
// a dark one, the same way the arrows carry their own colour.
function drawOverlayRing(svg, ring) {
  if (!svg || !ring) return;
  const halo = document.createElementNS(OVERLAY_NS, 'circle');
  halo.setAttribute('cx', String(ring.cx));
  halo.setAttribute('cy', String(ring.cy));
  halo.setAttribute('r', '0.34');
  halo.setAttribute('fill', 'none');
  halo.setAttribute('stroke', '#000000');
  halo.setAttribute('stroke-width', '0.115');
  halo.setAttribute('opacity', '0.35');
  halo.setAttribute('data-cw-mark', `${ring.kind}-halo`);
  const circle = document.createElementNS(OVERLAY_NS, 'circle');
  circle.setAttribute('cx', String(ring.cx));
  circle.setAttribute('cy', String(ring.cy));
  circle.setAttribute('r', '0.34');
  circle.setAttribute('fill', 'none');
  circle.setAttribute('stroke', ring.color);
  circle.setAttribute('stroke-width', '0.07');
  circle.setAttribute('opacity', '0.92');
  if (ring.dashed) circle.setAttribute('stroke-dasharray', '0.16 0.1');
  circle.setAttribute('data-cw-mark', ring.kind);
  svg.appendChild(halo);
  svg.appendChild(circle);
}

// lines is the engine's formatted MultiPV list. The top line is our move; its
// second ply is the opponent's best answer, drawn thinner and red so the two
// cannot be confused when they cross. candidatesEnabled adds the second and
// third lines in blue and gold, and scoresEnabled puts each score in a small
// pill near its arrow. threats adds the rings from the Threats card and the
// dashed threat arrow from the attacker to your loose piece; they stay on the
// board when the arrows are switched off. badge marks the square of the last
// move when it was an inaccuracy, mistake or blunder.
function paintBoardOverlay(boardEl, lines, flipped, enabled, replyEnabled = true, threats = null, marksEnabled = true, candidatesEnabled = false, scoresEnabled = false, badge = null) {
  if (!boardEl || typeof boardEl.querySelector !== 'function') return;
  const svg = boardEl.querySelector(`svg[${OVERLAY_ATTR}]`);
  const list = Array.isArray(lines) ? lines : [];
  const first = enabled ? list[0] : null;
  const best = first && typeof first.bestUci === 'string' ? first.bestUci : '';
  // The reply arrow has its own switch: some players want only their move.
  const reply = replyEnabled !== false && best && Array.isArray(first.pv) && typeof first.pv[1] === 'string' ? first.pv[1] : '';
  const candidates = [];
  if (enabled && candidatesEnabled && best) {
    const seen = new Set([best]);
    for (let i = 1; i < list.length && candidates.length < 2; i += 1) {
      const line = list[i];
      const uci = line && typeof line.bestUci === 'string' ? line.bestUci : '';
      if (!uci || seen.has(uci)) continue;
      seen.add(uci);
      candidates.push({ line, uci });
    }
  }
  const marks = overlayMarks(threats, flipped, marksEnabled);
  const threatArrow = overlayThreatArrow(threats, flipped, marksEnabled);
  const badgeBox = overlayBadgeBox(badge, flipped);
  if (!best && marks.length === 0 && !badgeBox && !threatArrow) {
    if (svg) {
      svg.textContent = '';
      svg.removeAttribute('data-sig');
    }
    return;
  }
  const target = overlaySvg(boardEl);
  const marksSig = marks.map((mark) => `${mark.kind}:${mark.square}`).join(',');
  const extra = (candidatesEnabled || scoresEnabled)
    ? `|c${candidatesEnabled ? 1 : 0}:${candidates.map((c) => `${c.uci}:${overlayScoreText(c.line)}`).join(',')}|s${scoresEnabled ? 1 : 0}`
    : '';
  const badgeSig = badgeBox ? `|b:${badgeBox.square}:${badgeBox.label}` : '';
  const threatSig = threatArrow ? `|t:${threatArrow.from}>${threatArrow.square}` : '';
  const sig = `${flipped ? 'b' : 'w'}|${best}|${reply}|${replyEnabled === false ? 'r0' : 'r1'}${extra}${marksSig ? `|${marksSig}` : ''}${badgeSig}${threatSig}`;
  if (target.getAttribute('data-sig') === sig) return;
  target.setAttribute('data-sig', sig);
  target.textContent = '';
  const theirs = reply ? overlayArrow(reply, flipped) : null;
  const ours = overlayArrow(best, flipped);
  if (theirs) drawOverlayArrow(target, theirs, OVERLAY_THREAT, 0.07, 0.55);
  const candArrows = candidates
    .map((c) => ({ ...c, arrow: overlayArrow(c.uci, flipped) }))
    .filter((c) => c.arrow);
  for (let i = candArrows.length - 1; i >= 0; i -= 1) {
    const color = OVERLAY_CANDIDATE[i % OVERLAY_CANDIDATE.length];
    drawOverlayArrow(target, candArrows[i].arrow, color, i === 0 ? 0.065 : 0.055, i === 0 ? 0.6 : 0.5);
  }
  if (ours) drawOverlayArrow(target, ours, OVERLAY_OURS, 0.095, 0.9);
  if (threatArrow) drawOverlayArrow(target, threatArrow.arrow, OVERLAY_THREAT, 0.055, 0.7, '0.14 0.1');
  for (const ring of marks) drawOverlayRing(target, ring);
  if (scoresEnabled) {
    const placed = [];
    const addLabel = (arrow, line, kind, color, index) => {
      const text = overlayScoreText(line);
      if (!arrow || !text) return;
      const box = overlayLabelBox(arrow, text, index, placed);
      if (!box) return;
      placed.push(box);
      drawOverlayLabel(target, box, color, kind);
    };
    if (ours) addLabel(ours, first, 'best', OVERLAY_OURS, 0);
    candArrows.forEach((c, i) => addLabel(
      c.arrow,
      c.line,
      i === 0 ? 'second' : 'third',
      OVERLAY_CANDIDATE[i % OVERLAY_CANDIDATE.length],
      i + 1
    ));
  }
  if (badgeBox) drawOverlayBadge(target, badgeBox);
}

// Local Stockfish 19 NNUE. The engine ships as a classic worker script plus a
// .wasm sidecar. A blob worker cannot see its own directory, and the build does
// not ask for "stockfish.wasm" either: it builds the name from self.location.href
// plus a content hash, so the request looks like
//   https://www.chess.comhttps://www.chess.com/554211df-...
// Matching on ".wasm" therefore never fired and NNUE silently failed. The shim
// below answers every request that is not the engine's own script with the wasm
// bytes from the mirror, which is the only other thing this build fetches.
// Verified in Chrome on chess.com: blob workers and WASM compile are not blocked
// by the page CSP, and the engine answers uci in ~110 ms.

// Pure: the worker preamble. The engine fetches exactly two things, its own
// script (never, it is already inlined) and its wasm sidecar, so everything that
// is not the script URL is answered with the wasm from the mirror.
function buildNnueShim(wasmUrl, engineJsUrl) {
  return (
    `self.__CW_WASM=${JSON.stringify(wasmUrl)};` +
    `self.__CW_JS=${JSON.stringify(engineJsUrl)};` +
    '(function(){var real=self.fetch?self.fetch.bind(self):null;if(!real)return;' +
    'self.fetch=function(u,o){var s=String(u&&u.url?u.url:u);' +
    'if(s===self.__CW_JS)return real(u,o);' +
    'return real(self.__CW_WASM,o);};})();\n'
  );
}

// 5 s, 20 s, 60 s, then every five minutes.
const RETRY_BACKOFF_MS = [5000, 20000, 60000, 300000];
// A stalled CDN edge would otherwise leave boot pending forever, so the retry
// loop would never see the failure.
const ENGINE_FETCH_TIMEOUT_MS = 15000;

// A fetch that never left the machine throws TypeError; an edge that is not
// ready answers 5xx. Both mean "try again" and neither is a verdict about the
// build, so neither may poison the NNUE skip cache.
function isNetworkError(err) {
  if (!err) return false;
  if (err.name === 'TypeError' || err.name === 'TimeoutError' || err.name === 'AbortError') return true;
  return /^HTTP 5\d\d/.test(String(err.message || ''));
}

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// SHA-256 is the gate in front of every Worker. In a non-secure context there
// is no subtle crypto; that is a reason to stay offline, not a reason to run
// unverified bytes.
async function sha256Hex(buffer) {
  const subtle = globalThis.crypto && globalThis.crypto.subtle;
  if (!subtle || typeof subtle.digest !== 'function') throw new Error('SHA-256 unavailable in this context');
  return toHex(await subtle.digest('SHA-256', buffer));
}

// What the engine says it is, not what we hoped it was. The panel prints this
// string and the debug report repeats it, so a build served from another tag
// must not be mislabelled by a constant: the vendored worker answers
// `id name Stockfish 19 Lite WASM` (measured 2026-11-26 in the browser).
function engineLabel(idName, nnue) {
  // The JS fallback has its own name whatever number it carries.
  if (!nnue) return 'Stockfish 2019 JS';
  const match = /Stockfish\s+(\d+(?:\.\d+)?)/i.exec(String(idName || ''));
  return match ? `Stockfish ${match[1]} NNUE` : 'Stockfish 19 NNUE';
}

class WraithEngine {
  constructor() {
    this.worker = null;
    this.mode = 'offline';
    this.ready = false;
    this.searching = false;
    this.lines = new Map();
    this.search = null;
    this.queued = null;
    this.onProgress = null;
    this.onReady = null;
    this.onError = null;
    this.lastOptions = {};
    this.booted = null;
    this.watchdogTimer = null;
    // Not derived from the mode string: "Stockfish 2019 JS" contains "19" too,
    // and that made the fallback take the NNUE-only option path.
    this.nnue = false;
    this.nnueRetried = false;
    this.recovering = false;
    this.recoveries = 0;
    // Boot can fail for reasons that outlive a page load: no network, a CDN
    // edge that has not warmed, a captive portal. Retrying is the difference
    // between a script that recovers and one that stays offline until reload.
    this.retryTimer = null;
    this.retryAttempt = 0;
    this.retryDelay = 0;
    this.retryAt = 0;
    // A verified wasm body is handed to the worker as a blob URL. It must live
    // as long as that worker and be revoked when the worker is replaced.
    this.assetUrls = [];
  }

  #clearAssetUrls() {
    for (const url of this.assetUrls) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        /* already revoked */
      }
    }
    this.assetUrls = [];
  }

  async boot() {
    if (!this.booted) this.booted = this.#bootInner();
    try {
      await this.booted;
    } finally {
      this.booted = null;
    }
  }

  async ensureReady() {
    if (this.ready) return true;
    if (!this.worker) {
      try {
        await this.boot();
      } catch (err) {
        this.onError && this.onError(err && err.message ? err.message : 'engine boot failed');
      }
      // Boot already decided this is offline and scheduled its backoff. Waiting
      // the full nine-second ready window only freezes the first move.
      if (this.mode === 'offline' && !this.worker) return false;
    }
    const started = Date.now();
    while (!this.ready && Date.now() - started < 9000) {
      if (this.mode === 'offline' && !this.worker) return false;
      await sleep(90);
    }
    return this.ready;
  }

  async #bootInner() {
    // The NNUE build cannot find its .wasm from a blob worker, so after the
    // first failure the four second handshake is pure delay. Remember the
    // verdict for a week instead of paying it on every page load.
    if (readNnueSkip()) {
      try {
        await this.#spawn(false);
        return;
      } catch (err) {
        // A pinned hash failure is not a reason to stay quietly offline: the
        // backoff may see a repaired mirror, and until then no worker exists.
        this.#scheduleRetry(err);
        throw err;
      }
    }
    try {
      try {
        await this.#spawn(true);
        return;
      } catch (err) {
        // Only a failed *fallback* proves the build is the problem. A fetch
        // that dies on the way to the CDN says nothing about NNUE, and
        // remembering that verdict for a week would downgrade every later
        // load because of one bad minute of Wi-Fi.
        this.nnueFailure = err;
        this.onError && this.onError(`NNUE engine unavailable (${err.message}); trying the JS engine`);
      }
      await this.#spawn(false);
      if (!isNetworkError(this.nnueFailure)) rememberNnueSkip();
    } catch (err) {
      this.#scheduleRetry(err);
      throw err;
    }
  }

  // 5 s, 20 s, 60 s, then every 5 minutes. A laptop that slept through a
  // Wi-Fi blip recovers on its own; one that is genuinely offline costs a
  // timer every five minutes and nothing else.
  #scheduleRetry(err) {
    this.mode = 'offline';
    this.ready = false;
    if (this.retryTimer) return;
    this.retryAttempt += 1;
    const delay = RETRY_BACKOFF_MS[Math.min(this.retryAttempt - 1, RETRY_BACKOFF_MS.length - 1)];
    this.retryDelay = delay;
    this.retryAt = Date.now() + delay;
    const seconds = Math.round(delay / 1000);
    this.onError && this.onError(`engine offline (${err && err.message ? err.message : 'boot failed'}); retrying in ${seconds}s`);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.booted = null;
      this.boot().catch(() => {});
    }, delay);
  }

  // Kill the worker, unblock whoever is waiting on it, and boot a fresh one in
  // the background. One recovery at a time: a worker that fails while the
  // replacement is still booting must not start a boot loop.
  #recover(reason) {
    // Two attempts per crash cluster: a worker that cannot start at all must not
    // spin, and the counter is cleared by the next readyok. Past that the
    // cluster is not a crash, it is a dead engine, and the backoff owns it.
    if (this.recovering) return;
    if (this.recoveries >= 2) {
      this.#scheduleRetry(new Error(reason || 'engine keeps failing'));
      return;
    }
    this.recoveries += 1;
    this.recovering = true;
    if (this.watchdogTimer) clearTimeout(this.watchdogTimer);
    this.watchdogTimer = null;
    try {
      this.worker && this.worker.terminate();
    } catch {
      /* already gone */
    }
    this.worker = null;
    this.ready = false;
    this.booted = null;
    // The queued search was asked of the dead worker: it is cancelled with it
    // instead of waiting for a bestmove that will never come.
    this.#settleSearch();
    this.#settleQueued();
    this.#clearAssetUrls();
    this.onError && this.onError(reason);
    // Register the recovery boot on `booted` so a search that arrives while it
    // runs joins it. Calling #bootInner directly left `booted` empty, and the
    // search started a second boot: the recovery worker was terminated and a
    // second copy of the engine was downloaded.
    this.boot()
      .catch(() => {})
      .finally(() => {
        this.recovering = false;
      });
  }

  async #spawn(preferNnue) {
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        /* already gone */
      }
    }
    if (this.handshakeTimer) clearTimeout(this.handshakeTimer);
    if (this.uciRetryTimer) clearTimeout(this.uciRetryTimer);
    if (this.watchdogTimer) clearTimeout(this.watchdogTimer);
    this.watchdogTimer = null;
    this.worker = null;
    this.ready = false;
    this.searching = false;
    this.#clearAssetUrls();

    const source = preferNnue ? await this.#nnueWorkerSource() : await this.#plainWorkerSource();
    this.mode = preferNnue ? 'Stockfish 19 NNUE' : 'Stockfish 2019 JS';
    this.nnue = Boolean(preferNnue);
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    const worker = new Worker(url);
    URL.revokeObjectURL(url);
    this.worker = worker;
    // A new worker starts at Stockfish's defaults. The remembered option
    // values belong to the dead worker, and reusing them skipped the Skill and
    // MultiPV commands: a crash silently restored full strength and one line.
    this.lastOptions = {};

    worker.onmessage = (event) => this.#onLine(event.data);
    worker.onerror = (event) => {
      if (preferNnue) {
        rememberNnueSkip();
        this.onError && this.onError('NNUE worker failed to start; using the JS engine');
        this.#settleSearch();
        this.#settleQueued();
        // Register the fallback on `booted`: a search that arrives while the
        // fallback boots must join it instead of starting a second one.
        this.boot().catch((err) => this.#scheduleRetry(err));
        return;
      }
      // A worker that dies after booting keeps `ready` true, so every search
      // after it waits out the full budget before the watchdog notices. Rebuild
      // now instead of losing a move to the handshake.
      this.#recover(event && event.message ? event.message : 'engine worker error');
    };

    this.#send('uci');
    // A worker that boots asynchronously can drop the first message. Ask again
    // once, then give the whole handshake a deadline.
    this.uciRetryTimer = setTimeout(() => {
      if (!this.ready && this.worker === worker) this.#send('uci');
    }, 1200);
    // 1.2 MB of wasm on a cold CDN edge compiles slower than the 2019 build,
    // so NNUE gets a longer deadline — and one silent second chance, because
    // the first request for a brand-new tag can 404 before jsDelivr warms it.
    this.handshakeTimer = setTimeout(() => {
      if (this.ready || this.worker !== worker) return;
      if (preferNnue) {
        if (!this.nnueRetried) {
          this.nnueRetried = true;
          try {
            worker.terminate();
          } catch {
            /* already gone */
          }
          this.worker = null;
          // The second NNUE attempt failing is a boot failure like any other.
          this.#spawn(true).catch((err) => this.#scheduleRetry(err));
          return;
        }
        rememberNnueSkip();
        this.onError && this.onError('NNUE engine did not start; using the JS engine');
        this.#spawn(false).catch((err) => this.#scheduleRetry(err));
      } else {
        // A worker that spawns and never says uciok is not a network problem
        // the fetch could see: the script arrived and died compiling, or the
        // page blocked the worker. It still has to enter the backoff, or the
        // engine is dead until someone reloads.
        try {
          worker.terminate();
        } catch {
          /* already gone */
        }
        this.worker = null;
        this.#scheduleRetry(new Error('engine did not answer uci'));
      }
    }, preferNnue ? 6500 : 4000);
  }

  async #fetchBytes(url) {
    const res = await fetch(url, { cache: 'force-cache', signal: AbortSignal.timeout(ENGINE_FETCH_TIMEOUT_MS) });
    if (!res || !res.ok) throw new Error(`HTTP ${res ? res.status : 0} for ${url}`);
    const bytes = await res.arrayBuffer();
    if (!bytes || !bytes.byteLength) throw new Error(`empty engine body for ${url}`);
    return bytes;
  }

  // The only place engine bytes enter the page. Size first, then hash: a body
  // that passed both is the body the release pinned, and only then is it
  // allowed to become a Worker (or an inlined script).
  async #verifiedBytes(kind) {
    const bytes = await this.#fetchBytes(ENGINE_FILES[kind]);
    const expectedSize = ENGINE_BYTES[kind];
    const expectedHash = ENGINE_SHA256[kind];
    if (!expectedHash) throw new Error(`engine integrity: no SHA-256 pinned for ${kind}`);
    if (bytes.byteLength !== expectedSize) {
      throw new Error(`engine integrity: size mismatch for ${kind} (${bytes.byteLength} != ${expectedSize})`);
    }
    const actual = await sha256Hex(bytes);
    if (actual !== expectedHash) {
      throw new Error(`engine integrity: SHA-256 mismatch for ${kind} (${actual.slice(0, 12)}... != ${expectedHash.slice(0, 12)}...)`);
    }
    return bytes;
  }

  async #nnueWorkerSource() {
    const [js, wasm] = await Promise.all([
      this.#verifiedBytes('nnueJs'),
      this.#verifiedBytes('nnueWasm')
    ]);
    // The shim needs a URL, but the bytes are already verified. A blob keeps the
    // worker from fetching the sidecar a second time behind our back.
    const wasmUrl = URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' }));
    this.assetUrls.push(wasmUrl);
    const code = new TextDecoder().decode(js);
    return buildNnueShim(wasmUrl, ENGINE_FILES.nnueJs) + code;
  }

  async #plainWorkerSource() {
    return new TextDecoder().decode(await this.#verifiedBytes('fallbackJs'));
  }

  #send(cmd) {
    if (this.worker) this.worker.postMessage(cmd);
  }

  #onLine(raw) {
    const line = typeof raw === 'string' ? raw.trim() : '';
    if (!line) return;

    if (line.startsWith('id name ')) {
      this.idName = line.slice(8).trim();
      this.mode = engineLabel(this.idName, this.nnue);
      return;
    }

    if (line === 'uciok') {
      if (this.handshakeTimer) clearTimeout(this.handshakeTimer);
      if (this.uciRetryTimer) clearTimeout(this.uciRetryTimer);
      this.#send(`setoption name Hash value ${CONFIG.hashMb}`);
      if (this.nnue) this.#send('setoption name UCI_ShowWDL value true');
      this.#send('isready');
      return;
    }

    if (line === 'readyok') {
      this.ready = true;
      this.recoveries = 0;
      // It came back: the backoff starts over, so the next outage retries fast.
      this.retryAttempt = 0;
      this.retryDelay = 0;
      this.retryAt = 0;
      if (this.retryTimer) clearTimeout(this.retryTimer);
      this.retryTimer = null;
      // It booted: whatever we remembered about this mirror is wrong now.
      if (this.nnue) forgetNnueSkip();
      if (this.handshakeTimer) clearTimeout(this.handshakeTimer);
      this.onReady && this.onReady(this.mode);
      return;
    }

    if (line.startsWith('bestmove ')) {
      this.#finish(line);
      return;
    }

    if (line.startsWith('info ') && this.searching && this.search) {
      const info = Chess.parseUciInfoLine(line);
      if (!info || info.bound || !info.pv || info.pv.length === 0) return;
      this.lines.set(info.multipv, info);
      if (info.depth >= 6) this.#emit(false);
    }
  }

  #emit(final, bestmove) {
    if (!this.search) return;
    const payload = {
      fen: this.search.fen,
      turn: this.search.turn,
      flipped: this.search.flipped,
      lines: this.#formatted(),
      bestmove: bestmove || (this.lines.get(1) && this.lines.get(1).pv[0]) || null,
      depth: this.search.depth,
      final,
      engine: this.mode
    };
    if (final) this.onFinal && this.onFinal(payload);
    else this.onProgress && this.onProgress(payload);
  }

  #formatted() {
    if (!this.search) return [];
    const turn = this.search.turn;
    const fen = this.search.fen;
    return Array.from(this.lines.entries())
      .sort((a, b) => a[0] - b[0])
      .slice(0, this.search.multiPv)
      .map(([, info]) => {
        const { whiteCp, whiteMate } = Chess.normalizeScoreForWhite(info.scoreCp, info.mateIn, turn);
        return {
          multipv: info.multipv,
          depth: info.depth,
          scoreCp: info.scoreCp,
          mateIn: info.mateIn,
          whiteCp,
          whiteMate,
          wdl: info.wdl ? Chess.normalizeWdlForWhite(info.wdl, turn) : null,
          evalText: Chess.formatEvalText(whiteCp, whiteMate),
          pv: info.pv,
          bestUci: info.pv[0] || null,
          bestSan: (Chess.pvToSan(fen, info.pv.slice(0, 1)) || [])[0] || null,
          sanLine: Chess.formatPvWithNumbers(fen, info.pv, 6)
        };
      });
  }

  #finish(line) {
    if (this.watchdogTimer) {
      clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    const parts = line.split(/\s+/);
    const bestmove = parts[1] && parts[1] !== '(none)' ? parts[1] : null;
    const next = this.queued;
    this.queued = null;
    this.#emit(true, bestmove);
    this.#resolveSearch(this.#formatted());
    if (next) this.#runNow(next);
  }

  // One owner for the running slot: a finished move resolves its lines, a
  // dropped search resolves an empty list, and both leave the same state.
  #resolveSearch(lines) {
    const search = this.search;
    this.search = null;
    this.searching = false;
    if (search && search.resolve) search.resolve(lines);
  }

  // A search that is dropped must settle: a promise that never resolves wedges
  // whoever awaits it (the Scan button, the play probe, the verification loop),
  // and the panel keeps saying "thinking" because the `.then` never runs.
  #settleQueued() {
    const queued = this.queued;
    this.queued = null;
    if (queued && queued.resolve) queued.resolve([]);
  }

  #settleSearch() {
    this.lines = new Map();
    this.#resolveSearch([]);
  }

  async analyze(request) {
    const hasMoves = Array.isArray(request && request.uciMoves) && request.uciMoves.length > 0;
    if (!request || (!hasMoves && !request.fen)) return [];
    const ready = await this.ensureReady();
    if (!ready) return [];
    return new Promise((resolve) => {
      const job = { ...request, resolve };
      if (this.searching) {
        this.#send('stop');
        // Latest wins, but the job it displaces settles: overwriting the slot
        // silently left its caller awaiting a promise that never resolved.
        this.#settleQueued();
        this.queued = job;
        return;
      }
      this.#runNow(job);
    });
  }

  #runNow(job) {
    this.#applyOptions(job);
    this.lines = new Map();
    this.search = job;
    this.searching = true;
    // An empty move list is not a position. `positionMoves([])` answers
    // `position startpos`, which would have the engine analyse the opening
    // while the board sits in the middlegame or the endgame.
    const hasMoves = Array.isArray(job.uciMoves) && job.uciMoves.length > 0;
    this.#send(hasMoves ? positionMoves(job.uciMoves) : `position fen ${job.fen}`);
    const depth = clampInt(job.depth, 4, 22, CONFIG.maxDepth);
    const movetime = clampInt(job.moveTimeMs, 120, 6000, CONFIG.moveTimeMs);
    // `searchmoves` makes the engine judge candidates the wider search left
    // out, which is how a repertoire move gets an eval of its own and how a
    // beginner move gets a measured price instead of a claimed one. A list is
    // allowed: the restricted MultiPV reports one line per candidate.
    const only = searchmoveList(job.searchmoves);
    const onlyFlag = only.length ? ` searchmoves ${only.join(' ')}` : '';
    this.#send(`go depth ${depth} movetime ${movetime}${onlyFlag}`);
    this.#armWatchdog(job);
  }

  // A worker can accept `go` and never answer. Without this the panel keeps
  // saying "thinking" and the scan loop waits on a search that ended nowhere.
  #armWatchdog(job) {
    if (this.watchdogTimer) clearTimeout(this.watchdogTimer);
    this.watchdogTimer = setTimeout(() => {
      this.watchdogTimer = null;
      if (!this.search || this.search !== job) return;
      this.onError && this.onError('engine stopped answering; retrying');
      this.#send('stop');
      this.watchdogTimer = setTimeout(() => {
        this.watchdogTimer = null;
        if (this.search !== job) return;
        this.search = null;
        this.searching = false;
        this.lines = new Map();
        this.onFinal && this.onFinal({
          fen: job.fen,
          turn: job.turn,
          flipped: job.flipped,
          lines: [],
          bestmove: null,
          depth: 0,
          final: true,
          engine: this.mode
        });
        if (job.resolve) job.resolve([]);
        this.#recover('engine stopped answering; rebuilt');
      }, 2500);
    }, searchBudgetMs(job));
  }

  // Drop the remembered NNUE verdict and try the full engine once more.
  async retryNnue() {
    forgetNnueSkip();
    this.nnueRetried = false;
    if (this.watchdogTimer) clearTimeout(this.watchdogTimer);
    this.watchdogTimer = null;
    try {
      this.worker && this.worker.terminate();
    } catch {
      /* already gone */
    }
    this.worker = null;
    this.ready = false;
    this.booted = null;
    this.#settleSearch();
    this.#settleQueued();
    this.#clearAssetUrls();
    await this.boot();
    return this.mode;
  }

  #applyOptions(job) {
    const elo = job.elo;
    const limit = Number.isFinite(elo) && elo > 0;
    if (this.nnue) {
      this.#send(`setoption name UCI_LimitStrength value ${limit ? 'true' : 'false'}`);
      if (limit) this.#send(`setoption name UCI_Elo value ${clampInt(elo, 1320, 3190, 1650)}`);
      this.#send(`setoption name Skill Level value ${clampInt(job.skill, 0, 20, 20)}`);
    } else {
      // The 2019 build has no UCI_Elo: Skill Level is the whole strength dial.
      const skill = limit ? eloToSkill(elo) : clampInt(job.skill, 0, 20, 20);
      if (this.lastOptions.skill !== skill) {
        this.#send(`setoption name Skill Level value ${skill}`);
        this.lastOptions.skill = skill;
      }
    }
    // One restricted move is asked about once; a list is asked for one line
    // each, because the point is comparing the candidates. A normal search
    // keeps the setting's full 1-10 range: 1.86.0 raised the default to eight
    // lines, but this clamp still cut them to five before `go`.
    const restricted = searchmoveList(job.searchmoves).length;
    const multiPv =
      restricted > 1
        ? clampInt(job.multiPv, 1, Math.min(10, restricted), restricted)
        : clampInt(restricted === 1 ? 1 : job.multiPv, 1, 10, 1);
    if (this.lastOptions.multiPv !== multiPv) {
      this.#send(`setoption name MultiPV value ${multiPv}`);
      this.lastOptions.multiPv = multiPv;
    }
  }

  stop() {
    if (this.searching) this.#send('stop');
    this.#settleQueued();
  }

  destroy() {
    if (this.watchdogTimer) clearTimeout(this.watchdogTimer);
    this.watchdogTimer = null;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    try {
      this.#send('quit');
      this.worker && this.worker.terminate();
    } catch {
      /* closing the tab is enough */
    }
    this.worker = null;
    // Dropping a promise without settling it is a hang, not a cleanup: whoever
    // awaits the running or the queued search never continues.
    this.#settleSearch();
    this.#settleQueued();
    this.#clearAssetUrls();
    // A destroyed engine that still reports ready is a trap: the next search
    // posts into nothing and the watchdog pays the whole budget to find out.
    this.ready = false;
    this.booted = null;
    this.lastOptions = {};
  }
}

// A restricted search may be about one move or about a list of candidates. A
// malformed entry is dropped, never forwarded as a command.
function searchmoveList(value) {
  return String(value || '')
    .trim()
    .split(/\s+/)
    .filter((move) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move));
}

function positionMoves(uciMoves) {
  if (!Array.isArray(uciMoves) || uciMoves.length === 0) return 'position startpos';
  return `position startpos moves ${uciMoves.join(' ')}`;
}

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
// Chess.com's public API allows serial reads and may answer parallel ones with
// a 429, so every new archive request waits for the one before it.
let archiveQueue = Promise.resolve();
// A long session must not keep opening moves from the hour it booted: the cache
// lives one pacing refresh, then the archive is read again.
const ARCHIVE_TTL_MS = 15 * 60 * 1000;
function archiveGames(user, offset, force) {
  const key = `${String(user).toLowerCase()}|${monthPath(offset)}`;
  const hit = archiveReads.get(key);
  if (hit && !force && Date.now() - hit.at < ARCHIVE_TTL_MS) return hit.promise;
  const pending = archiveQueue.then(async () => {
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
  });
  archiveQueue = pending.catch(() => {});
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

// ---------------------------------------------------------------------------
// Rival scout: the opponent's public games, read from the same archive.
//
// Before a game the useful question is what the rival plays and where they
// score worst. The public archive already carries the PGNs, so the scout is
// built from the same read as the account's own repertoire: first moves as
// white and black, the reply to 1.e4 and 1.d4, the weakest line with two or
// more games, recent form and the head-to-head against this account. One
// request per month, serial, cached per account and rival for six hours.
const SCOUT_TTL_MS = 6 * 60 * 60 * 1000;
const SCOUT_RETRY_MS = 20 * 60 * 1000;
const SCOUT_MIN_GAMES = 2;
const SCOUT_MAX_GAMES = 80;

function pgnResult(pgn) {
  if (typeof pgn !== 'string') return '';
  const match = /\[Result\s+"([^"]*)"\]/i.exec(pgn);
  const value = match ? match[1].trim() : '';
  return value === '1-0' || value === '0-1' || value === '1/2-1/2' ? value : '';
}

function resultForSide(result, side) {
  if (result === '1/2-1/2') return 'draw';
  if (result === '1-0') return side === 'w' ? 'win' : side === 'b' ? 'loss' : null;
  if (result === '0-1') return side === 'b' ? 'win' : side === 'w' ? 'loss' : null;
  return null;
}

function scoutFromGames(games, rival, me) {
  const name = normalizeAccountName(rival);
  const mine = normalizeAccountName(me);
  const list = Array.isArray(games) ? games : [];
  const out = {
    rival: name, games: 0, wins: 0, draws: 0, losses: 0, score: null,
    white: { games: 0, moves: [], top: null },
    black: { games: 0, moves: [], answers: [], top: null },
    weak: null, recent: [], h2h: null
  };
  if (!name) return out;
  const whiteMoves = new Map();
  const blackMoves = new Map();
  const answers = new Map();
  const h2h = { games: 0, wins: 0, draws: 0, losses: 0, last: '' };
  const recent = [];
  let used = 0;
  let whiteGames = 0;
  let blackGames = 0;
  const add = (map, key, outcome) => {
    if (!key) return;
    const row = map.get(key) || { san: key, games: 0, points: 0 };
    row.games += 1;
    row.points += outcome === 'win' ? 1 : outcome === 'draw' ? 0.5 : 0;
    map.set(key, row);
  };
  // The archive is oldest-first: the newest games are read first and the last
  // five results are kept in play order.
  for (let i = list.length - 1; i >= 0 && used < SCOUT_MAX_GAMES; i--) {
    const game = list[i];
    if (!game || game.rules !== 'chess' || !game.pgn) continue;
    const side = pgnPlayerSide(game.pgn, name);
    if (!side) continue;
    const result = pgnResult(game.pgn);
    const outcome = resultForSide(result, side);
    if (!outcome) continue;
    used += 1;
    if (outcome === 'win') out.wins += 1;
    else if (outcome === 'loss') out.losses += 1;
    else out.draws += 1;
    recent.push(outcome === 'win' ? 'W' : outcome === 'loss' ? 'L' : 'D');
    if (!pgnHasFen(game.pgn)) {
      const firstW = sanKey(firstMoveOf(game.pgn, 'w'));
      const firstB = sanKey(firstMoveOf(game.pgn, 'b'));
      if (side === 'w') {
        whiteGames += 1;
        add(whiteMoves, firstW, outcome);
      } else {
        blackGames += 1;
        add(blackMoves, firstB, outcome);
        const answer = firstMoveUci(firstMoveOf(game.pgn, 'w'));
        if (answer) {
          if (!answers.has(answer)) answers.set(answer, { to: firstW, uci: answer, moves: new Map(), games: 0 });
          const bucket = answers.get(answer);
          bucket.games += 1;
          add(bucket.moves, firstB, outcome);
        }
      }
    }
    if (mine && mine !== name) {
      const mySide = pgnPlayerSide(game.pgn, mine);
      if (mySide) {
        h2h.games += 1;
        const mineOutcome = resultForSide(result, mySide);
        if (mineOutcome === 'win') h2h.wins += 1;
        else if (mineOutcome === 'loss') h2h.losses += 1;
        else h2h.draws += 1;
        h2h.last = mineOutcome;
      }
    }
  }
  out.games = used;
  out.score = used ? Math.round(((out.wins + out.draws * 0.5) / used) * 100) : null;
  out.recent = recent.slice(0, 5).reverse();
  const rows = (map, total) => [...map.values()].map((row) => ({
    san: row.san,
    games: row.games,
    share: total ? Math.round((row.games / total) * 100) : 0,
    score: Math.round((row.points / row.games) * 100)
  })).sort((a, b) => b.games - a.games || b.score - a.score || a.san.localeCompare(b.san));
  out.white.games = whiteGames;
  out.white.moves = rows(whiteMoves, whiteGames);
  out.white.top = out.white.moves[0] || null;
  out.black.games = blackGames;
  out.black.moves = rows(blackMoves, blackGames);
  out.black.top = out.black.moves[0] || null;
  out.black.answers = [...answers.values()].map((bucket) => ({
    to: bucket.to,
    uci: bucket.uci,
    games: bucket.games,
    moves: rows(bucket.moves, bucket.games)
  })).filter((bucket) => bucket.moves.length > 0)
    .sort((a, b) => b.games - a.games || a.to.localeCompare(b.to));
  const leaks = [];
  for (const row of out.white.moves) {
    if (row.games >= SCOUT_MIN_GAMES) leaks.push({ label: `white ${row.san}`, games: row.games, score: row.score });
  }
  for (const bucket of out.black.answers) {
    const top = bucket.moves[0];
    if (top && top.games >= SCOUT_MIN_GAMES) leaks.push({ label: `vs ${bucket.to}: ${top.san}`, games: top.games, score: top.score });
  }
  leaks.sort((a, b) => a.score - b.score || b.games - a.games || a.label.localeCompare(b.label));
  out.weak = leaks.length && leaks[0].score < 50 ? leaks[0] : null;
  out.h2h = h2h.games
    ? { ...h2h, score: Math.round(((h2h.wins + h2h.draws * 0.5) / h2h.games) * 100) }
    : null;
  return out;
}

function scoutText(scout) {
  if (!scout || !scout.games) return 'no public games';
  const parts = [`${scout.rival}: ${scout.games} public games, ${scout.wins}W ${scout.draws}D ${scout.losses}L (${scout.score}%)`];
  if (scout.white && scout.white.top) {
    parts.push(`as white ${scout.white.top.san} ${scout.white.top.share}% (${scout.white.top.score}% score)`);
  }
  const answer = scout.black && Array.isArray(scout.black.answers) ? scout.black.answers[0] : null;
  if (answer && answer.moves && answer.moves[0]) {
    parts.push(`vs ${answer.to} plays ${answer.moves[0].san} ${answer.moves[0].share}% (${answer.moves[0].score}% score)`);
  } else if (scout.black && scout.black.top) {
    parts.push(`as black ${scout.black.top.san} ${scout.black.top.share}% (${scout.black.top.score}% score)`);
  }
  if (scout.weak) parts.push(`weak spot ${scout.weak.label} ${scout.weak.score}% in ${scout.weak.games} games`);
  if (scout.h2h) parts.push(`head to head ${scout.h2h.wins}W ${scout.h2h.draws}D ${scout.h2h.losses}L`);
  if (Array.isArray(scout.recent) && scout.recent.length) parts.push(`recent ${scout.recent.join('')}`);
  return parts.join(' · ');
}

function scoutKey(rival) {
  return `chess-wraith-scout-v1:${currentAccount()}:${normalizeAccountName(rival) || 'none'}`;
}

function readScout(rival) {
  try {
    const cached = JSON.parse(localStorage.getItem(scoutKey(rival)) || 'null');
    if (!cached) return null;
    const now = Date.now();
    if (Number(cached.retryAt) > 0) return cached.retryAt > now ? cached : null;
    if (!(Number(cached.at) > 0)) return null;
    if (now - Number(cached.at) > SCOUT_TTL_MS) return null;
    return cached;
  } catch {
    return null;
  }
}

function saveScout(rival, value) {
  try {
    localStorage.setItem(scoutKey(rival), JSON.stringify(value));
  } catch {
    /* private mode: the session keeps the value */
  }
}

let scoutPendingFor = '';
let scoutPendingPromise = null;

async function syncScout(rival, force) {
  const name = normalizeAccountName(rival);
  const me = currentAccount();
  if (!name || name === 'anonymous' || name === me) return null;
  if (state.scoutPending) {
    if (scoutPendingFor === name) return state.scout || null;
    if (scoutPendingPromise) await scoutPendingPromise.catch(() => null);
  }
  const cached = readScout(name);
  if (cached && !force) {
    if (cached.retryAt) {
      state.scoutError = String(cached.error || 'throttled');
      return null;
    }
    if (cached.scout) {
      state.scout = cached.scout;
      state.scoutError = '';
      return cached.scout;
    }
    return null;
  }
  state.scoutPending = true;
  state.scoutError = '';
  scoutPendingFor = name;
  const run = (async () => {
    try {
      if (force) forgetArchive(name);
      const current = await archiveGames(name, 0, force);
      let scout = scoutFromGames(current, name, me);
      if (scout.games < 5) {
        const older = await archiveGames(name, 1, force);
        const more = scoutFromGames(older.concat(current), name, me);
        if (more.games > scout.games) scout = more;
      }
      if (!scout.games) throw new Error('no games');
      scout.at = Date.now();
      state.scout = scout;
      saveScout(name, { scout, at: scout.at });
      return scout;
    } catch (error) {
      state.scoutError = String((error && error.message) || error).slice(0, 40);
      saveScout(name, { retryAt: Date.now() + SCOUT_RETRY_MS, error: state.scoutError });
      return null;
    } finally {
      state.scoutPending = false;
      scoutPendingFor = '';
      if (typeof refreshPanel === 'function') refreshPanel();
    }
  })();
  scoutPendingPromise = run;
  try {
    return await run;
  } finally {
    if (scoutPendingPromise === run) scoutPendingPromise = null;
  }
}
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

// The card after every game: what the engine saw, not what the result screen says.
// Every number here is already computed during play (the loss of each chosen
// move, the swing of each opponent move); this file only turns them into one
// readable line. ACPL is the honest metric; chess.com's accuracy percentage is
// their own formula and is not reproduced.

// Centipawn loss to a rating: the exact inverse of `acplBand`, which is what
// the strength model already believes a player of a given rating loses. The old
// fit was a different curve with a 1050 floor, so a game played at a 133
// account's own loss rate came back as `like 1093` — the number the account was
// supposed to be. Inverting the band closes that loop: 293 cp is 133 again.
function performanceFromAcpl(acpl) {
  // Number(null) is 0, and 0 would be a perfect game: a missing sample must
  // stay missing. A boolean or a list is not a sample either: `Number(true)`
  // is 1 and `Number([])` is 0, which rated garbage at the ceiling.
  const value = typeof acpl === 'number'
    ? acpl
    : typeof acpl === 'string' && acpl.trim() !== '' ? Number(acpl) : null;
  if (value === null || !Number.isFinite(value) || value < 0) return null;
  // Below ~57 the band's upper branch is the one in force; above it, the
  // beginner branch (320 - 0.2e). The two pieces meet at the 1320 floor.
  const elo = value < 57.2 ? (96 - value) * 34 : (320 - value) / 0.2;
  return Math.round(clamp(elo, 100, 2850));
}

function meanOf(list) {
  return list.reduce((total, value) => total + value, 0) / list.length;
}

// A result is one of three words, and local storage is not this file's to
// trust: a row with any other string counted as a played game with no win,
// draw or loss, so the win rate and every hourly score fell with a game that
// never happened. Every reader below passes its rows through this rule.
const REPORT_RESULTS = ['win', 'loss', 'draw'];

function reportResult(value) {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return REPORT_RESULTS.includes(text) ? text : '';
}

function reportGames(list) {
  const out = [];
  for (const item of Array.isArray(list) ? list : []) {
    const result = reportResult(item && item.result);
    if (!result) continue;
    // A stored "Win" is the same game as "win"; copy only the row that needs
    // it, so a normal list keeps its identity.
    out.push(item.result === result ? item : { ...item, result });
  }
  return out;
}

function cleanLosses(list) {
  if (!Array.isArray(list)) return [];
  return list
    // A null is a missing sample, not a zero: Number(null) is 0 and would
    // quietly drag the average down. A boolean or a list is not a sample
    // either: Number(true) is 1 and Number([]) is 0.
    .filter((value) => typeof value === 'number'
      || (typeof value === 'string' && value.trim() !== ''))
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value) && value >= 0)
    .map((value) => Math.min(600, Math.round(value)));
}

// Fewer than five assessed moves is not an average, it is noise: a single
// brilliant move would advertise a 2800 performance for a 133 account.
const REPORT_MIN_SAMPLES = 5;

function gameReport(input) {
  const o = input || {};
  const mine = cleanLosses(o.myLosses);
  const theirs = cleanLosses(o.oppLosses);
  const myAcpl = mine.length >= REPORT_MIN_SAMPLES ? Math.round(meanOf(mine)) : null;
  const oppAcpl = theirs.length >= REPORT_MIN_SAMPLES ? Math.round(meanOf(theirs)) : null;
  const myPerf = performanceFromAcpl(myAcpl);
  const oppPerf = performanceFromAcpl(oppAcpl);
  const rating = reportPositive(o.rating, null);
  // Moves over the blunder line (more than 100 cp, the same cut the quality
  // chip uses). A count, so zero is a real answer; a game with no assessed
  // move at all has no count instead of a perfect one.
  const blunders = mine.length
    ? mine.filter((loss) => {
      const quality = moveQuality(loss);
      return Boolean(quality) && quality.label === 'blunder';
    }).length
    : null;
  // The post-game review is built from the graded move log before a new game
  // clears it. A report built without a log keeps no review instead of zeroes.
  const review = Array.isArray(o.moveLog)
    ? gameReview(o.moveLog, { oppAccuracy: o.oppAccuracy, opening: o.openingLine, color: o.color, finalFen: o.finalFen })
    : null;
  return {
    result: reportResult(o.result),
    moves: reportPositive(o.moves, null),
    myAcpl,
    oppAcpl,
    myPerf,
    oppPerf,
    blunders,
    rating,
    // The rival's published rating as the page showed it. Kept so the archive
    // can split the record by opponent strength; null on a page with no rating.
    oppRating: reportPositive(o.oppRating, null),
    // How far above the account the play sat. Null when either side is missing:
    // a delta against an unknown rating is a made-up number.
    delta: myPerf !== null && rating !== null ? myPerf - rating : null,
    samples: mine.length,
    color: o.color === 'black' ? 'black' : o.color === 'white' ? 'white' : 'unknown',
    // The clock class the game was played at. Old reports have no field and
    // stay out of the time-control table instead of being guessed.
    timeClass: reportTimeClass(o.timeClass),
    opening: reportLabel(o.opening, 'unknown', 24),
    // The first plies as SAN, for the opening tree. An older report has no
    // line and stays out of the tree instead of reading as an empty opening.
    line: reportLine(o.line),
    // The best position the account reached on its own turn. Null when the
    // engine never scored a turn; a negative peak means it never got level.
    peakCp: reportPeakCp(o.peakCp),
    review,
    at: reportPositive(o.at, Date.now())
  };
}

// Filter the stored history without hiding why it is empty: a side or opening
// with no game is a real answer, not a broken panel.
function filterReports(list, color, opening) {
  const side = color === 'white' || color === 'black' ? color : 'all';
  const line = typeof opening === 'string' && opening && opening !== 'all' ? opening : 'all';
  return (Array.isArray(list) ? list : []).filter((item) => item
    && reportResult(item.result)
    && (side === 'all' || item.color === side)
    && (line === 'all' || item.opening === line));
}

// The openings present in the archive, sorted for a small select. Unknown is
// kept separate because it is a missing label, not an opening named unknown.
function reportOpenings(list) {
  const values = (Array.isArray(list) ? list : [])
    .map((item) => item && reportResult(item.result) ? item.opening : null)
    .filter((value) => typeof value === 'string' && value && value !== 'unknown');
  return [...new Set(values)].sort((a, b) => a.localeCompare(b));
}

// One row per opening, newest archive first. The record, score and loss per
// move are computed from the same games, so the table cannot disagree with
// the filters above it. An opening the reader has not played is not a row.
// Leaks order puts the largest loss per move first; score order puts the best
// result first. A draw is half a point, the same rule as a tournament table.
function reportSideRows(list) {
  const rows = [];
  for (const color of ['white', 'black']) {
    const games = filterReports(list, color, 'all');
    if (!games.length) continue;
      const wins = games.filter((item) => item.result === 'win').length;
      const draws = games.filter((item) => item.result === 'draw').length;
      // Mean loss per move and mean review accuracy for this side. Only games
      // that carry the number count; a side with no engine scores keeps null
      // instead of a perfect zero.
      const acpls = games.map((item) => item.myAcpl).filter((value) => typeof value === 'number' && Number.isFinite(value));
      const accs = games.map((item) => (item.review && typeof item.review.accuracy === 'number' ? item.review.accuracy : NaN)).filter((value) => Number.isFinite(value));
      rows.push({
        color,
        games: games.length,
        wins,
        draws,
        losses: games.length - wins - draws,
        score: Math.round(((wins + draws * 0.5) / games.length) * 100),
        acpl: acpls.length ? Math.round(meanOf(acpls)) : null,
        accuracy: accs.length ? Math.round(meanOf(accs) * 10) / 10 : null
      });
  }
  return rows;
}

// Current and best win streak, oldest game first. A draw or a loss ends the
// run. The archive is already ordered, so no separate date sort can disagree.
function reportStreak(list) {
  const games = reportGames(list);
  let current = 0;
  let best = 0;
  for (const item of games) {
    if (item.result === 'win') current += 1;
    else current = 0;
    if (current > best) best = current;
  }
  return { current, best, games: games.length };
}

// Score in the game after a loss, oldest game first. A draw is half a point.
// The first game has no previous game, so it is not a sample.
function reportAfterLoss(list) {
  const games = reportGames(list);
  const row = { games: 0, wins: 0, draws: 0, losses: 0, score: 0 };
  for (let index = 1; index < games.length; index += 1) {
    if (games[index - 1].result !== 'loss') continue;
    row.games += 1;
    if (games[index].result === 'win') row.wins += 1;
    else if (games[index].result === 'draw') row.draws += 1;
    else if (games[index].result === 'loss') row.losses += 1;
  }
  row.score = row.games ? Math.round(((row.wins + row.draws * 0.5) / row.games) * 100) : 0;
  return row;
}

// How the account converts from a clearly lost or a clearly winning position.
// peakCp is the best engine score reached on its own turn: a game with
// peakCp <= -BEHIND_CP never got level, and one with peakCp >= AHEAD_CP was
// winning at some point. Only games the engine scored count; a game with no
// peak stays out instead of being guessed. A draw is half a save.
const REPORT_BEHIND_CP = -200;
const REPORT_AHEAD_CP = 200;
function reportWhenBehind(list) {
  const games = reportGames(list);
  const behind = { games: 0, wins: 0, draws: 0, losses: 0, saved: 0, score: 0 };
  const ahead = { games: 0, wins: 0, draws: 0, losses: 0, slipped: 0, hold: 0 };
  for (const item of games) {
    const peak = reportNumberOrNull(item.peakCp);
    if (peak === null) continue;
    if (peak <= REPORT_BEHIND_CP) {
      behind.games += 1;
      if (item.result === 'win') behind.wins += 1;
      else if (item.result === 'draw') behind.draws += 1;
      else if (item.result === 'loss') behind.losses += 1;
    } else if (peak >= REPORT_AHEAD_CP) {
      ahead.games += 1;
      if (item.result === 'win') ahead.wins += 1;
      else if (item.result === 'draw') ahead.draws += 1;
      else if (item.result === 'loss') ahead.losses += 1;
    }
  }
  behind.saved = behind.wins + behind.draws * 0.5;
  behind.score = behind.games ? Math.round((behind.saved / behind.games) * 100) : 0;
  ahead.slipped = ahead.losses + ahead.draws * 0.5;
  ahead.hold = ahead.games ? Math.round(((ahead.games - ahead.slipped) / ahead.games) * 100) : 0;
  return { behind, ahead, games: behind.games + ahead.games };
}

// Record against opponents rated higher than the account, and the reverse.
// Both ratings must be stored: a game with no opponent rating or no own
// rating is not a sample, never assumed to be an equal. A draw is half a
// point, the same rule as the rest of the report.
function reportVsStronger(list) {
  const stronger = { games: 0, wins: 0, draws: 0, losses: 0, score: 0 };
  const weaker = { games: 0, wins: 0, draws: 0, losses: 0, score: 0 };
  for (const item of reportGames(list)) {
    const opp = reportNumberOrNull(item.oppRating);
    const mine = reportNumberOrNull(item.rating);
    if (opp === null || mine === null || opp <= 0 || mine <= 0) continue;
    if (opp === mine) continue;
    const bucket = opp > mine ? stronger : weaker;
    bucket.games += 1;
    if (item.result === 'win') bucket.wins += 1;
    else if (item.result === 'draw') bucket.draws += 1;
    else if (item.result === 'loss') bucket.losses += 1;
  }
  stronger.score = stronger.games ? Math.round(((stronger.wins + stronger.draws * 0.5) / stronger.games) * 100) : 0;
  weaker.score = weaker.games ? Math.round(((weaker.wins + weaker.draws * 0.5) / weaker.games) * 100) : 0;
  return { stronger, weaker, games: stronger.games + weaker.games };
}

// The rating gap: the average of opponent rating minus own rating over the
// games that stored both ratings. A positive number means the account faced a
// stronger field on average; zero is an even field. A game without both
// ratings is not a sample and stays out of the sum and the count.
function reportOppGap(list) {
  let games = 0;
  let sum = 0;
  let stronger = 0;
  let weaker = 0;
  for (const item of reportGames(list)) {
    const opp = reportNumberOrNull(item.oppRating);
    const mine = reportNumberOrNull(item.rating);
    if (opp === null || mine === null || opp <= 0 || mine <= 0) continue;
    const diff = opp - mine;
    games += 1;
    sum += diff;
    if (diff > 0) stronger += 1;
    else if (diff < 0) weaker += 1;
  }
  const average = games ? Math.round(sum / games) : null;
  const sign = average === null ? '' : average > 0 ? '+' : '';
  return {
    games,
    average,
    stronger,
    weaker,
    even: games - stronger - weaker,
    label: games ? `${sign}${average} avg · ${games} game${games === 1 ? '' : 's'}` : 'no rated games',
    detail: games
      ? `${stronger} stronger · ${games - stronger - weaker} even · ${weaker} weaker opponent${weaker === 1 ? '' : 's'}.`
      : 'A game needs both ratings to count in the gap.'
  };
}

// The best score by local weekday. A draw is half a point, and a day with no
// games is not a sample. Ties go to the day with more games.
function reportWeekdayRows(list) {
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const rows = names.map((label, day) => ({ day, label, games: 0, wins: 0, draws: 0, losses: 0, score: 0 }));
  for (const item of reportGames(list)) {
    const at = Number(item.at);
    // Zero is the stored "no timestamp", not the first second of 1970.
    if (!Number.isFinite(at) || at <= 0) continue;
    const date = new Date(at);
    if (!Number.isFinite(date.getTime())) continue;
    const row = rows[date.getDay()];
    row.games += 1;
    if (item.result === 'win') row.wins += 1;
    else if (item.result === 'draw') row.draws += 1;
    else if (item.result === 'loss') row.losses += 1;
  }
  for (const row of rows) row.score = row.games ? Math.round(((row.wins + row.draws * 0.5) / row.games) * 100) : 0;
  return rows.filter((row) => row.games > 0);
}

function reportBestWeekday(list) {
  return reportWeekdayRows(list)
    .sort((a, b) => b.score - a.score || b.games - a.games || a.day - b.day)[0] || null;
}

// The weekday with the lowest score in the same filter. Ties go to the day
// with more games, then the earlier day, the same rule as the best weekday.
function reportWorstWeekday(list) {
  return reportWeekdayRows(list)
    .sort((a, b) => a.score - b.score || b.games - a.games || a.day - b.day)[0] || null;
}

// Six flat windows for the Stats chart. The best hour answers one question;
// this row shows the rest of the day and how many games support each window.
function reportHourWindows(list) {
  const windows = Array.from({ length: 6 }, (_, index) => {
    const start = index * 4;
    return {
      start,
      end: start + 3,
      label: `${String(start).padStart(2, '0')}–${String(start + 3).padStart(2, '0')}`,
      games: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      score: 0
    };
  });
  for (const item of Array.isArray(list) ? list : []) {
    const at = Number(item && item.at);
    if (!item || !item.result || !Number.isFinite(at)) continue;
    const date = new Date(at);
    if (!Number.isFinite(date.getTime())) continue;
    const row = windows[Math.floor(date.getHours() / 4)];
    row.games += 1;
    if (item.result === 'win') row.wins += 1;
    else if (item.result === 'draw') row.draws += 1;
    else if (item.result === 'loss') row.losses += 1;
  }
  for (const row of windows) {
    row.score = row.games ? Math.round(((row.wins + row.draws * 0.5) / row.games) * 100) : 0;
  }
  return windows;
}
// One row per local hour. A game with no readable timestamp is not an hour:
// the old loop counted it in no bucket, so the count and the total disagreed.
function reportHourRows(list) {
  const rows = Array.from({ length: 24 }, (_, hour) => ({ hour, games: 0, wins: 0, draws: 0, losses: 0, score: 0 }));
  for (const item of reportGames(list)) {
    const at = Number(item.at);
    // Same rule as the weekday: a missing timestamp is not hour 00:00.
    if (!Number.isFinite(at) || at <= 0) continue;
    const date = new Date(at);
    if (!Number.isFinite(date.getTime())) continue;
    const row = rows[date.getHours()];
    row.games += 1;
    if (item.result === 'win') row.wins += 1;
    else if (item.result === 'draw') row.draws += 1;
    else row.losses += 1;
  }
  for (const row of rows) {
    row.score = row.games ? Math.round(((row.wins + row.draws * 0.5) / row.games) * 100) : 0;
  }
  return rows;
}

// An hour with one game is not a habit. The panel prints the sample next to
// the score, and a 100% or a 0% from a single game says nothing about the
// account; the pace profile already needs three games for its usual hour.
const REPORT_HOUR_MIN_GAMES = 2;

function reportBestHour(list) {
  return reportHourRows(list)
    .filter((row) => row.games >= REPORT_HOUR_MIN_GAMES)
    .sort((a, b) => b.score - a.score || b.games - a.games || a.hour - b.hour)[0] || null;
}

function reportWorstHour(list) {
  return reportHourRows(list)
    .filter((row) => row.games >= REPORT_HOUR_MIN_GAMES)
    .sort((a, b) => a.score - b.score || b.games - a.games || a.hour - b.hour)[0] || null;
}

function reportOpeningRows(list, sort = 'leaks') {
  const games = (Array.isArray(list) ? list : []).filter((item) => item
    && reportResult(item.result) && typeof item.opening === 'string'
    && item.opening && item.opening !== 'unknown');
  const byOpening = new Map();
  for (const item of games) {
    const row = byOpening.get(item.opening)
      || { opening: item.opening, games: 0, wins: 0, draws: 0, losses: 0, acpl: [], acc: [], lastAt: 0 };
    row.games += 1;
    if (item.result === 'win') row.wins += 1;
    else if (item.result === 'draw') row.draws += 1;
    else if (item.result === 'loss') row.losses += 1;
    // Recency is the difference between a leak that is still happening and one
    // from a month ago; a missing timestamp is not a game played in 1970.
    const at = Number(item.at);
    if (Number.isFinite(at) && at > row.lastAt) row.lastAt = at;
    if (Number.isFinite(item.myAcpl)) row.acpl.push(item.myAcpl);
    // Mean review accuracy per opening, the same row Chess.com opening stats
    // show: only games with a stored review accuracy count, a missing one is
    // not a zero.
    const acc = item.review && typeof item.review.accuracy === 'number' ? item.review.accuracy : NaN;
    if (Number.isFinite(acc) && acc >= 0 && acc <= 100) row.acc.push(acc);
    byOpening.set(item.opening, row);
  }
  const rows = [...byOpening.values()].map((row) => ({
    opening: row.opening,
    games: row.games,
    wins: row.wins,
    draws: row.draws,
    losses: row.losses,
    winRate: Math.round((row.wins / row.games) * 100),
    score: Math.round(((row.wins + row.draws * 0.5) / row.games) * 100),
    acpl: row.acpl.length ? Math.round(meanOf(row.acpl)) : null,
    accuracy: row.acc.length ? Math.round(meanOf(row.acc) * 10) / 10 : null,
    accuracyGames: row.acc.length,
    lastAt: row.lastAt
  }));
  if (sort === 'score') {
    return rows.sort((a, b) => b.score - a.score
      || b.games - a.games || a.opening.localeCompare(b.opening));
  }
  return rows.sort((a, b) => (b.acpl === null ? -1 : b.acpl) - (a.acpl === null ? -1 : a.acpl)
    || b.games - a.games || a.opening.localeCompare(b.opening));
}

// One study target: the opening with the largest loss per move that has at
// least two games behind it. A single game is a hint, not a pattern, so it is
// not a target. The rows already exclude an unknown label.
const NEXT_STUDY_MIN_GAMES = 2;

function reportNextStudy(list) {
  const rows = reportOpeningRows(list, 'leaks')
    .filter((row) => row.games >= NEXT_STUDY_MIN_GAMES && Number.isFinite(row.acpl));
  return rows.length ? rows[0] : null;
}

// Openings where the player loses most, not where a single move costs most.
// Chess.com's game review names the opening, the games played and the results;
// an opening leak report (Chessbook, Audit Chess) ranks lines by the losses they
// keep producing. Two games is the floor: one loss is a hint, not a pattern.
// Ties fall to the higher loss rate, then the lower score, then the sample.
const OPENING_LEAK_MIN_GAMES = 2;

function openingAdvice(opening, row) {
  const name = reportLabel(opening, '', 24);
  if (!name || name === 'unknown' || !row) return '';
  const games = reportCount(row.games) ?? 0;
  const losses = reportCount(row.losses) ?? 0;
  const lossRate = reportCount(row.lossRate);
  const acpl = reportNumberOrNull(row.acpl);
  if (lossRate !== null && lossRate >= 60) {
    return `Review the first 8 moves of ${name}: ${losses} of ${games} games lost.`;
  }
  if (acpl !== null && acpl >= 80) {
    return `Drill ${name}: ${acpl} cp lost per move.`;
  }
  if (losses >= 2) return `Check the first 8 moves of ${name} before playing it again.`;
  return `Keep ${name}; review the lost games after move 8.`;
}

function reportOpeningLeaks(list) {
  return reportOpeningRows(list, 'leaks')
    .filter((row) => row.games >= OPENING_LEAK_MIN_GAMES && row.losses > 0)
    .map((row) => {
      const lossRate = Math.round((row.losses / row.games) * 100);
      const withRate = { ...row, lossRate };
      return { ...withRate, advice: openingAdvice(row.opening, withRate) };
    })
    .sort((a, b) => b.losses - a.losses
      || b.lossRate - a.lossRate
      || a.score - b.score
      || b.games - a.games
      || a.opening.localeCompare(b.opening));
}

// One short suggestion for the game just reviewed. It reads the same leak rows
// as the Stats card, so the card and the tip cannot disagree. With one game on
// the opening the tip asks for a second sample instead of inventing a pattern.
function reportOpeningSuggestion(report, list) {
  const rep = report && typeof report === 'object' ? report : null;
  const opening = rep ? reportLabel(rep.opening, 'unknown', 24) : 'unknown';
  if (!opening || opening === 'unknown') {
    return { opening: 'unknown', advice: 'Play two games in one opening to get a pattern.', leak: null };
  }
  const leak = reportOpeningLeaks(list).find((row) => row.opening === opening) || null;
  if (leak) return { opening, advice: leak.advice, leak };
  const games = reportGames(list).filter((item) => item.opening === opening);
  if (games.length < OPENING_LEAK_MIN_GAMES) {
    return { opening, advice: `Play two games in ${opening} to get a pattern.`, leak: null };
  }
  return { opening, advice: `No losing pattern in ${opening} yet; keep it.`, leak: null };
}

// The best-scoring opening for each side. It reads the same rows as the table,
// so a filter or a stored game cannot make the two answers disagree.
function reportBestOpeningBySide(list) {
  const best = (color) => {
    const rows = reportOpeningRows(filterReports(list, color, 'all'), 'score');
    return rows.length ? rows[0] : null;
  };
  return { white: best('white'), black: best('black') };
}

function reportKey(user) {
  const name = normalizeAccountName(user);
  return `${STORAGE_KEY}:report:${name || 'anonymous'}`;
}

// A stored field can be empty. `Number('')` is 0, and a 0 there is not a
// measurement: it is a missing sample that would paint as a perfect game. The
// `gameReport` rule (missing is not zero) applies when reading from disk too.
function reportNumberOrNull(value) {
  // Numbers and numeric strings only: `Number(true)` is 1 and `Number([])` is
  // 0, so a boolean or a list would slip back in as a sample.
  if (typeof value === 'number') return Number.isFinite(value) ? Math.round(value) : null;
  if (typeof value !== 'string' || value.trim() === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number) : null;
}

// A counter (moves, rating) can only be positive; a value that only adds up
// (samples, timestamp) falls to zero. The same read rule for the nine numeric
// fields, not one for five and `Number()` for the rest.
function reportPositive(value, fallback) {
  const number = reportNumberOrNull(value);
  return number !== null && number > 0 ? number : fallback;
}

// A count can be zero and that zero is a real reading: a game with no blunder
// scored one, and that is the answer, not a missing sample. Only an absent or
// unusable value is null, the same rule the averages follow.
function reportCount(value) {
  const number = reportNumberOrNull(value);
  return number !== null && number >= 0 ? number : null;
}

// A label from storage is text, not markup and not a number. Keep it short so
// one corrupt row cannot stretch the select across the panel.
function reportLabel(value, fallback, max) {
  if (typeof value !== 'string') return fallback;
  const text = value.trim().slice(0, max);
  return text || fallback;
}

// The opening line stored with a report: SAN moves from the start position.
// The first bad item stops the line, so a corrupt row cannot shift the moves
// that follow it; a line with no usable move reads as null.
const REPORT_LINE_PLIES = 16;
function reportLine(value) {
  if (!Array.isArray(value)) return null;
  const out = [];
  for (const item of value) {
    if (typeof item !== 'string') break;
    const san = item.trim();
    if (!san || san.length > 10 || /\s/.test(san)) break;
    out.push(san);
    if (out.length >= REPORT_LINE_PLIES) break;
  }
  return out.length ? out : null;
}

// A lead is winning from three pawns up on the account's own turn, the same
// edge the engine treats as decided. The ceiling keeps a forced mate or a
// runaway eval from becoming an absurd number in the archive.
const CONVERSION_LEAD_CP = 300;
const PEAK_CP_CAP = 2000;

// The account's advantage in centipawns from one engine line, or null when the
// line carries no score. A forced mate counts as the ceiling: it is a win, not
// a number another move can outbid. `side` is the account's colour.
function leadForSide(line, side) {
  if (!line || typeof line !== 'object') return null;
  const sign = side === 'b' ? -1 : 1;
  const mate = line.whiteMate;
  if (typeof mate === 'number' && Number.isFinite(mate) && mate !== 0) {
    return (mate > 0 ? 1 : -1) === sign ? PEAK_CP_CAP : -PEAK_CP_CAP;
  }
  const raw = line.whiteCp;
  if (raw === null || raw === undefined || typeof raw === 'boolean' || typeof raw === 'object') return null;
  if (typeof raw === 'string' && raw.trim() === '') return null;
  const cp = Number(raw);
  if (!Number.isFinite(cp)) return null;
  return Math.max(-PEAK_CP_CAP, Math.min(PEAK_CP_CAP, Math.round(cp * sign)));
}

// The peak is the best position ever reached, never the latest one: a game that
// was once +5 and then gave it back still had +5 in hand. A missing previous
// peak stays null until a real score arrives.
function peakLeadUpdate(prev, lead) {
  const known = Number.isFinite(prev) ? prev : null;
  if (typeof lead !== 'number' || !Number.isFinite(lead)) return known;
  const clamped = Math.max(-PEAK_CP_CAP, Math.min(PEAK_CP_CAP, Math.round(lead)));
  return known === null ? clamped : Math.max(known, clamped);
}

// Stored peak: a real number inside the cap, or null when the game had no
// engine read. Zero is a reading (never led), not a missing sample.
function reportPeakCp(value) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    return Math.max(-PEAK_CP_CAP, Math.min(PEAK_CP_CAP, Math.round(value)));
  }
  if (typeof value !== 'string' || value.trim() === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.max(-PEAK_CP_CAP, Math.min(PEAK_CP_CAP, Math.round(number)));
}

// The readable lead, in pawns with a sign: `+4.2`, `-1.0`. Used by the panel
// and the copy report so both spell the number the same way.
function leadText(cp) {
  if (typeof cp !== 'number' || !Number.isFinite(cp)) return '';
  const pawns = cp / 100;
  return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

// Stored review is untrusted JSON like every other field: counts keep zero,
// labels stay short text, and a row without a usable count, worst move or
// pattern reads as no review instead of a fake clean game.
function readReview(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const inaccuracy = reportCount(value.inaccuracy);
  const mistake = reportCount(value.mistake);
  const blunder = reportCount(value.blunder);
  const errorsCount = reportCount(value.errors);
  const accuracy = typeof value.accuracy === 'number' && Number.isFinite(value.accuracy)
    ? Math.max(0, Math.min(100, Math.round(value.accuracy * 10) / 10))
    : null;
  // Round 83: the rival accuracy and the opening line stored with the review.
  // An older review without them reads as missing, never as zero.
  const accuracyOpp = typeof value.accuracyOpp === 'number' && Number.isFinite(value.accuracyOpp)
    ? Math.max(0, Math.min(100, Math.round(value.accuracyOpp * 10) / 10))
    : null;
  const openingLine = reportLabel(value.opening, '', 48);
  let worst = null;
  if (value.worst && typeof value.worst === 'object' && !Array.isArray(value.worst)) {
    const loss = reportCount(value.worst.loss);
    if (loss !== null) {
      worst = {
        ply: reportPositive(value.worst.ply, 0),
        side: value.worst.side === 'b' ? 'b' : 'w',
        san: reportLabel(value.worst.san, '', 12),
        loss,
        label: reportLabel(value.worst.label, 'move', 12)
      };
    }
  }
  let pattern = null;
  if (value.pattern && typeof value.pattern === 'object' && !Array.isArray(value.pattern)) {
    const key = reportLabel(value.pattern.key, '', 40);
    const label = reportLabel(value.pattern.label, '', 32);
    const lens = ['phase', 'piece', 'time'].includes(value.pattern.lens) ? value.pattern.lens : 'phase';
    if (key && label) {
      pattern = {
        key,
        label,
        lens,
        lost: reportCount(value.pattern.lost) ?? 0,
        errors: reportCount(value.pattern.errors) ?? 0,
        moves: reportCount(value.pattern.moves) ?? 0
      };
    }
  }
  // Time trouble from storage: each bucket keeps its counts and a bounded
  // mean accuracy; a bucket with no accuracy sample reads as null, never 0.
  let timePressure = null;
  if (value.timePressure && typeof value.timePressure === 'object' && !Array.isArray(value.timePressure)) {
    const emptyBucket = () => ({ moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: null, accuracyMoves: 0 });
    const bucketOf = (source) => {
      if (!source || typeof source !== 'object' || Array.isArray(source)) return { row: emptyBucket(), usable: false };
      const moves = reportCount(source.moves);
      const errors = reportCount(source.errors);
      const blunders = reportCount(source.blunders);
      const lost = reportCount(source.lost);
      const accuracy = typeof source.accuracy === 'number' && Number.isFinite(source.accuracy)
        ? Math.max(0, Math.min(100, Math.round(source.accuracy * 10) / 10))
        : null;
      const accuracyMoves = reportCount(source.accuracyMoves) ?? 0;
      const usable = moves !== null || errors !== null || blunders !== null || lost !== null || accuracy !== null;
      return {
        row: usable ? {
          moves: moves ?? 0,
          errors: errors ?? 0,
          blunders: blunders ?? 0,
          lost: lost ?? 0,
          accuracy: accuracyMoves > 0 ? accuracy : null,
          accuracyMoves
        } : emptyBucket(),
        usable
      };
    };
    const low = bucketOf(value.timePressure.under30);
    const tight = bucketOf(value.timePressure.under15);
    if (low.usable || tight.usable) {
      timePressure = {
        timed: reportCount(value.timePressure.timed) ?? 0,
        under30: low.row,
        under15: tight.row
      };
    }
  }
  if (inaccuracy === null && mistake === null && blunder === null && !worst && !pattern) return null;
  // Phase rows from storage: counts keep zero, anything unusable reads as zero,
  // and an object with nothing usable at all is no phase breakdown.
  let phases = null;
  if (value.phases && typeof value.phases === 'object' && !Array.isArray(value.phases)) {
    const clean = {};
    let usable = false;
    for (const key of ['opening', 'middle', 'endgame']) {
      const p = value.phases[key];
      const source = p && typeof p === 'object' && !Array.isArray(p) ? p : null;
      const lost = source ? reportCount(source.lost) : null;
      const errors = source ? reportCount(source.errors) : null;
      const moves = source ? reportCount(source.moves) : null;
      if (lost !== null || errors !== null || moves !== null) usable = true;
      clean[key] = { lost: lost ?? 0, errors: errors ?? 0, moves: moves ?? 0 };
    }
    if (usable) phases = clean;
  }
  // Piece rows from storage carry the same rule as phases: zero stays zero
  // and a missing or junk row is zero, never a negative or a NaN.
  let pieces = null;
  if (value.pieces && typeof value.pieces === 'object' && !Array.isArray(value.pieces)) {
    const clean = {};
    let usable = false;
    for (const key of PIECE_KEYS) {
      const p = value.pieces[key];
      const source = p && typeof p === 'object' && !Array.isArray(p) ? p : null;
      const lost = source ? reportCount(source.lost) : null;
      const errors = source ? reportCount(source.errors) : null;
      const moves = source ? reportCount(source.moves) : null;
      if (lost !== null || errors !== null || moves !== null) usable = true;
      clean[key] = { lost: lost ?? 0, errors: errors ?? 0, moves: moves ?? 0 };
    }
    if (usable) pieces = clean;
  }
  // Flagged moves from storage: the marked errors of the last game, in order.
  // A row without a usable loss is dropped; a stored review from before this
  // list existed reads as null, never as "no errors".
  // Evaluation curve from storage: before/after centipawns per graded move.
  // Junk rows are dropped and a review stored before the curve existed reads
  // as null, never as an empty flat line.
  let curve = null;
  if (Array.isArray(value.curve)) {
    curve = [];
    for (const row of value.curve) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
      const before = reportNumberOrNull(row.before);
      const after = reportNumberOrNull(row.after);
      if (before === null || after === null) continue;
      curve.push({
        ply: reportPositive(row.ply, 0),
        side: row.side === 'b' ? 'b' : 'w',
        san: reportLabel(row.san, '', 12),
        before: Math.max(-1000, Math.min(1000, Math.round(before))),
        after: Math.max(-1000, Math.min(1000, Math.round(after))),
        loss: reportCount(row.loss) ?? 0,
        label: ['inaccuracy', 'mistake', 'blunder', 'good', 'clean'].includes(row.label) ? row.label : 'clean'
      });
      if (curve.length >= 120) break;
    }
  }
  let flagged = null;
  if (Array.isArray(value.flagged)) {
    flagged = [];
    for (const row of value.flagged) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
      const loss = reportCount(row.loss);
      if (loss === null) continue;
      const clean = {
        ply: reportPositive(row.ply, 0),
        side: row.side === 'b' ? 'b' : 'w',
        san: reportLabel(row.san, '', 12),
        loss,
        label: ['inaccuracy', 'mistake', 'blunder'].includes(row.label) ? row.label : 'error',
        best: reportLabel(row.best, '', 12)
      };
      const why = reportLabel(row.why, '', 60);
      if (why) clean.why = why;
      const fen = fenText(row.fen);
      if (fen) clean.fen = fen;
      const uci = uciMoveText(row.uci);
      if (uci) clean.uci = uci;
      const bestUci = uciMoveText(row.bestUci);
      if (bestUci) clean.bestUci = bestUci;
      flagged.push(clean);
      if (flagged.length >= 12) break;
    }
  }
  // Castling from storage: short, long or none, with the ply of the move.
  // A review stored before this read existed has none, never "did not castle".
  let castle = null;
  if (value.castle && typeof value.castle === 'object' && !Array.isArray(value.castle)) {
    if (value.castle.side === 'short' || value.castle.side === 'long') {
      const ply = reportPositive(value.castle.ply, 0);
      if (ply > 0) castle = { side: value.castle.side, ply };
    } else if (value.castle.side === 'none') {
      castle = { side: 'none', ply: 0 };
    }
  }
  // Endgame type and punishing counts from storage: a known type stays, junk
  // reads as no endgame; a review stored before these reads existed stays null.
  let endgame = null;
  if (value.endgame && typeof value.endgame === 'object' && !Array.isArray(value.endgame)) {
    if (ENDGAME_TYPES.includes(value.endgame.type)) endgame = { type: value.endgame.type };
  }
  let punish = null;
  if (value.punish && typeof value.punish === 'object' && !Array.isArray(value.punish)) {
    const chances = reportCount(value.punish.chances);
    const punished = reportCount(value.punish.punished);
    const gaveBack = reportCount(value.punish.gaveBack);
    if (chances !== null || punished !== null || gaveBack !== null) {
      punish = { chances: chances ?? 0, punished: punished ?? 0, gaveBack: gaveBack ?? 0 };
    }
  }
  const errors = errorsCount !== null
    ? errorsCount
    : (inaccuracy || 0) + (mistake || 0) + (blunder || 0);
  return {
    moves: reportCount(value.moves) ?? 0,
    scored: reportCount(value.scored) ?? 0,
    clean: reportCount(value.clean) ?? 0,
    good: reportCount(value.good) ?? 0,
    inaccuracy: inaccuracy || 0,
    mistake: mistake || 0,
    blunder: blunder || 0,
    errors,
    accuracy,
    accuracyOpp,
    opening: openingLine,
    worst,
    flagged,
    curve,
    phases,
    pieces,
    timePressure,
    pattern,
    castle,
    endgame,
    punish
  };
}

function readReport(user) {
  try {
    const raw = localStorage.getItem(reportKey(user));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const report = {
      result: reportResult(parsed.result),
      moves: reportPositive(parsed.moves, null),
      myAcpl: reportNumberOrNull(parsed.myAcpl),
      oppAcpl: reportNumberOrNull(parsed.oppAcpl),
      myPerf: reportNumberOrNull(parsed.myPerf),
      oppPerf: reportNumberOrNull(parsed.oppPerf),
      blunders: reportCount(parsed.blunders),
      rating: reportPositive(parsed.rating, null),
      oppRating: reportPositive(parsed.oppRating, null),
      delta: reportNumberOrNull(parsed.delta),
      samples: reportPositive(parsed.samples, 0),
      color: parsed.color === 'black' ? 'black' : parsed.color === 'white' ? 'white' : 'unknown',
      timeClass: reportTimeClass(parsed.timeClass),
      opening: reportLabel(parsed.opening, 'unknown', 24),
      line: reportLine(parsed.line),
      peakCp: reportPeakCp(parsed.peakCp),
      review: readReview(parsed.review),
      at: reportPositive(parsed.at, 0)
    };
    return report.result ? report : null;
  } catch (error) {
    return null;
  }
}

function saveReport(user, report) {
  try {
    if (!report || !report.result) localStorage.removeItem(reportKey(user));
    else localStorage.setItem(reportKey(user), JSON.stringify(report));
  } catch (error) {
    /* storage blocked: the card still shows this session */
  }
}

// A history, not a single card: the shape of a night is in the sequence, and one
// game is noise. Twenty entries is small enough to keep in localStorage without
// asking, and long enough that a form bar means something.
const REPORT_HISTORY_LIMIT = 20;

function pushReport(list, report, limit = REPORT_HISTORY_LIMIT) {
  const cap = Math.max(1, Math.round(Number(limit) || REPORT_HISTORY_LIMIT));
  const kept = reportGames(list);
  if (!report || !reportResult(report.result)) return kept.slice(-cap);
  // One entry per game: the same result re-scanned must not double the night.
  const at = Number(report.at) || 0;
  const moves = Number(report.moves) || 0;
  const duplicate = kept.some((item) => Number(item.at) === at && at > 0 && Number(item.moves) === moves);
  if (duplicate) return kept.slice(-cap);
  return [...kept, report].slice(-cap);
}

// Averages over the games that have a number, never over a zero standing in for
// a missing sample. The bars use the same list, so the summary and the chart
// cannot disagree.
function reportSummary(list) {
  const games = reportGames(list);
  const known = (key) => games.map((item) => item[key]).filter((value) => Number.isFinite(value));
  const average = (values) => (values.length ? Math.round(meanOf(values)) : null);
  const wins = games.filter((item) => item.result === 'win').length;
  const losses = games.filter((item) => item.result === 'loss').length;
  const draws = games.filter((item) => item.result === 'draw').length;
  const acpls = known('myAcpl');
  const blunderRows = known('blunders');
  const blunders = blunderRows.length ? blunderRows.reduce((total, value) => total + value, 0) : null;
  // Recent form: the newer half against the older half. A positive number
  // means the player loses fewer centipawns now, so it is an improvement.
  const half = Math.floor(acpls.length / 2);
  const trend = acpls.length >= 4 && half > 0
    ? Math.round(meanOf(acpls.slice(0, half)) - meanOf(acpls.slice(half)))
    : null;
  return {
    games: games.length,
    wins,
    losses,
    draws,
    winRate: games.length ? Math.round((wins / games.length) * 100) : null,
    // Points, not only wins: a draw is half a point, the same rule as the
    // opening table. The summary strip and the opening rows then agree.
    score: games.length ? Math.round(((wins + draws * 0.5) / games.length) * 100) : null,
    acpl: average(acpls),
    oppAcpl: average(known('oppAcpl')),
    perf: average(known('myPerf')),
    best: acpls.length ? Math.min(...acpls) : null,
    // Blunders across the games that recorded a count. A game without the
    // field is a missing sample: it stays out of the sum and the divisor.
    blunders,
    blundersPerGame: blunders === null ? null : Math.round((blunders / blunderRows.length) * 10) / 10,
    // Mean length of the games that recorded one; a missing count is not a zero.
    avgMoves: average(known('moves')),
    trend,
    form: games.slice(-REPORT_HISTORY_LIMIT).map((item) => ({
      result: item.result,
      acpl: Number.isFinite(item.myAcpl) ? item.myAcpl : null,
      moves: Number.isFinite(item.moves) ? item.moves : null
    }))
  };
}

// The costliest pattern across reviewed games: each game stores the one
// pattern that cost it the most, so the archive can count how often each one
// comes back and how many centipawns it took. Unreviewed games are not a
// sample. The largest total loss wins; ties go to more errors, then more games.
function reportCostlyPattern(list) {
  const groups = new Map();
  for (const item of reportGames(list)) {
    const pattern = item.review && item.review.pattern;
    if (!pattern || typeof pattern.key !== 'string' || !pattern.key) continue;
    const lost = reportCount(pattern.lost);
    if (lost === null || lost <= 0) continue;
    let row = groups.get(pattern.key);
    if (!row) {
      row = {
        key: pattern.key,
        label: reportLabel(pattern.label, pattern.key, 32),
        lens: ['phase', 'piece', 'time'].includes(pattern.lens) ? pattern.lens : 'phase',
        games: 0, lost: 0, errors: 0
      };
      groups.set(pattern.key, row);
    }
    row.games += 1;
    row.lost += lost;
    row.errors += reportCount(pattern.errors) || 0;
  }
  const rows = [...groups.values()].sort((a, b) => b.lost - a.lost
    || b.errors - a.errors
    || b.games - a.games
    || a.key.localeCompare(b.key));
  return rows[0] || null;
}

// The last reviewed games for the small error strip: result, errors, accuracy
// and pattern. Unreviewed games are skipped instead of becoming zero bars.
function reportRecentReviews(list, count = 8) {
  const cap = Math.max(1, Math.round(Number(count) || 8));
  return reportGames(list)
    .filter((item) => item.review && Number.isFinite(item.review.errors) && item.review.errors >= 0)
    .slice(-cap)
    .map((item) => ({
      result: item.result,
      at: item.at,
      errors: item.review.errors,
      accuracy: item.review.accuracy,
      pattern: item.review.pattern || null
    }));
}

// The last results as one line, oldest to newest. The filter that built the
// list already decided which games count; this only turns them into letters.
function reportFormLine(list, count = 10) {
  const cap = Math.max(1, Math.round(Number(count) || 10));
  return reportGames(list)
    .slice(-cap)
    .map((item) => (item.result === 'win' ? 'W' : item.result === 'loss' ? 'L' : 'D'))
    .join(' ');
}

// Points from the same slice the form line shows: a win is one, a draw half.
// A list with no scored game is not zero points, it is no line.
function reportFormScore(list, count = 10) {
  const cap = Math.max(1, Math.round(Number(count) || 10));
  const games = reportGames(list).slice(-cap);
  if (!games.length) return null;
  const points = games.reduce((sum, item) => sum
    + (item.result === 'win' ? 1 : item.result === 'draw' ? 0.5 : 0), 0);
  return { points, games: games.length };
}
// Rating after each game, oldest first. A missing or non-positive rating is a
// hole, not a zero. The path keeps every valid game in the current filter so
// the start, peak and last value come from the same list as the chart.
function reportRatingPath(list) {
  const points = (Array.isArray(list) ? list : [])
    .filter((item) => item && item.result && Number.isFinite(Number(item.rating)) && Number(item.rating) > 0)
    .map((item) => ({ rating: Math.round(Number(item.rating)), result: item.result }));
  if (!points.length) {
    return { points: [], games: 0, start: null, end: null, change: null, peak: null, peakIndex: -1 };
  }
  const start = points[0].rating;
  const end = points[points.length - 1].rating;
  let peak = points[0].rating;
  let peakIndex = 0;
  for (let index = 1; index < points.length; index += 1) {
    if (points[index].rating > peak) {
      peak = points[index].rating;
      peakIndex = index;
    }
  }
  return { points, games: points.length, start, end, change: end - start, peak, peakIndex };
}

// The recent rating pace: the change over the newest rated games, never the
// whole archive. Three samples is the floor; one good game is not a trend. The
// next 25 point mark is a small, honest goal from the current rating.
function reportRatingPace(list, window = 5, knownPath = null) {
  // The Stats paint already built the path for the chart. Reuse it instead of
  // walking and sorting the same archive a second time.
  const path = knownPath || reportRatingPath(list);
  const size = clampInt(window, 3, REPORT_HISTORY_LIMIT, 5);
  const target = path.end === null ? null : Math.ceil((path.end + 1) / 25) * 25;
  if (path.games < 3) {
    return {
      games: path.games, samples: path.games, from: null, to: path.end,
      slope: null, direction: 'none', target,
      toTarget: target === null ? null : target - path.end, gamesToTarget: null
    };
  }
  const points = path.points.slice(-size);
  const from = points[0].rating;
  const to = points[points.length - 1].rating;
  const raw = (to - from) / (points.length - 1);
  const slope = Math.round(raw * 10) / 10;
  const toTarget = target - path.end;
  return {
    games: path.games,
    samples: points.length,
    from,
    to,
    slope,
    direction: raw > 0.05 ? 'up' : raw < -0.05 ? 'down' : 'flat',
    target,
    toTarget,
    gamesToTarget: raw > 0.05 ? Math.ceil(toTarget / raw) : null
  };
}

// Score by game length: short games test the opening, long games test the
// endgame. `moves` is stored as plies, so a 40 is 20 full moves.
const LENGTH_BANDS = [
  { key: 'short', label: 'under 20', max: 19 },
  { key: 'mid', label: '20–39', max: 39 },
  { key: 'long', label: '40+', max: Infinity }
];

function reportLengthBuckets(list) {
  const rows = LENGTH_BANDS.map((band) => ({
    key: band.key, label: band.label, games: 0, wins: 0, draws: 0, losses: 0, score: 0
  }));
  for (const item of Array.isArray(list) ? list : []) {
    const plies = Number(item && item.moves);
    if (!item || !item.result || !Number.isFinite(plies) || plies <= 0) continue;
    const moves = Math.ceil(plies / 2);
    const index = moves <= LENGTH_BANDS[0].max ? 0 : moves <= LENGTH_BANDS[1].max ? 1 : 2;
    const row = rows[index];
    row.games += 1;
    if (item.result === 'win') row.wins += 1;
    else if (item.result === 'draw') row.draws += 1;
    else if (item.result === 'loss') row.losses += 1;
  }
  for (const row of rows) {
    row.score = row.games ? Math.round(((row.wins + row.draws * 0.5) / row.games) * 100) : 0;
  }
  const played = rows.filter((row) => row.games > 0);
  const best = played.slice().sort((a, b) => b.score - a.score || b.games - a.games)[0] || null;
  return {
    games: played.reduce((total, row) => total + row.games, 0),
    rows,
    best,
    max: rows.reduce((top, row) => Math.max(top, row.games), 0)
  };
}

// Four blocks of five games. The line chart answers "which game"; the blocks
// answer "did the night hold". A short oldest block keeps its own game count,
// so two games cannot pass for five. Slots stay fixed, so the card does not
// jump when the archive is small.
const BLOCK_SIZE = 5;
const BLOCK_COUNT = 4;

function reportBlocks(list, size = BLOCK_SIZE, count = BLOCK_COUNT) {
  const games = (Array.isArray(list) ? list : []).filter((item) => item && item.result);
  const width = Math.max(1, Math.round(Number(size) || BLOCK_SIZE));
  const slots = Math.max(1, Math.round(Number(count) || BLOCK_COUNT));
  const blocks = [];
  for (let end = games.length; end > 0 && blocks.length < slots; end -= width) {
    const slice = games.slice(Math.max(0, end - width), end);
    const wins = slice.filter((item) => item.result === 'win').length;
    const draws = slice.filter((item) => item.result === 'draw').length;
    blocks.unshift({
      games: slice.length,
      score: Math.round(((wins + draws * 0.5) / slice.length) * 100)
    });
  }
  while (blocks.length < slots) blocks.unshift({ games: 0, score: 0 });
  const played = blocks.filter((block) => block.games > 0);
  const full = played.filter((block) => block.games === width);
  // A full block is the fair comparison; a short tail still counts when it is
  // the only evidence. A draw is half a point, the same rule as the summary.
  const best = (full.length ? full : played).slice().sort((a, b) => b.score - a.score)[0] || null;
  return {
    size: width,
    blocks,
    best,
    last: played[played.length - 1] || null,
    games: games.length
  };
}

// A session is a run of games with less than 30 minutes between them. The
// archive answers "how did the night go": the score and the games of each
// session, the last one and the best one. Two games far apart are two
// sessions, never one. Only the last six bars are drawn; the count is total.
const SESSION_GAP_MINUTES = 30;
const SESSION_SLOTS = 6;

function reportSessions(list, gapMinutes = SESSION_GAP_MINUTES, slots = SESSION_SLOTS) {
  const gap = Math.max(1, Number(gapMinutes) || SESSION_GAP_MINUTES) * 60000;
  const width = Math.max(1, Math.round(Number(slots) || SESSION_SLOTS));
  const games = (Array.isArray(list) ? list : [])
    .filter((item) => item && item.result && Number.isFinite(Number(item.at)))
    .map((item) => ({ result: item.result, at: Number(item.at) }))
    .sort((a, b) => a.at - b.at);
  const groups = [];
  for (const item of games) {
    let row = groups[groups.length - 1];
    if (!row || item.at - row.to >= gap) {
      row = { from: item.at, to: item.at, games: 0, wins: 0, draws: 0, losses: 0 };
      groups.push(row);
    }
    row.to = item.at;
    row.games += 1;
    if (item.result === 'win') row.wins += 1;
    else if (item.result === 'draw') row.draws += 1;
    else if (item.result === 'loss') row.losses += 1;
  }
  for (const row of groups) {
    row.score = row.games ? Math.round(((row.wins + row.draws * 0.5) / row.games) * 100) : 0;
  }
  const best = groups.slice().sort((a, b) => b.score - a.score || b.games - a.games)[0] || null;
  return {
    gapMinutes: Math.round(gap / 60000),
    sessions: groups.slice(-width),
    count: groups.length,
    games: games.length,
    best,
    last: groups[groups.length - 1] || null
  };
}

// Loss per move, one game at a time: six fixed bands and the middle half.
// The average can hide a night with two clean games and two blunders; the
// spread shows it. A game without a loss per move is a hole, not a zero, and
// fewer than three games is not a distribution yet.
const ACPL_BANDS = [0, 20, 40, 60, 80, 100];

function reportAcplSpread(list) {
  const games = (Array.isArray(list) ? list : []).filter((item) => item && item.result);
  const values = games
    .map((item) => item.myAcpl)
    .filter((value) => typeof value === 'number' && Number.isFinite(value) && value >= 0)
    .sort((a, b) => a - b);
  // The last band is open ended: 100 cp/move and worse share one bar, and the
  // label says so. Every band keeps its slot when it has no game, so the shape
  // of the night does not jump around.
  const bins = ACPL_BANDS.map((from, index) => ({
    from,
    to: index === ACPL_BANDS.length - 1 ? null : ACPL_BANDS[index + 1],
    label: index === ACPL_BANDS.length - 1
      ? `${from}+`
      : `${from}–${ACPL_BANDS[index + 1] - 1}`,
    count: 0
  }));
  for (const value of values) {
    const last = bins.length - 1;
    let index = bins.findIndex((bin, i) => i === last || value < ACPL_BANDS[i + 1]);
    if (index < 0) index = last;
    bins[index].count += 1;
  }
  // Nearest-rank quartiles: with four games the middle half is the second and
  // third value, not an interpolated number the player never scored.
  const at = (q) => values[Math.min(values.length - 1, Math.floor((values.length - 1) * q))];
  const median = !values.length
    ? null
    : values.length % 2
      ? values[(values.length - 1) / 2]
      : Math.round((values[values.length / 2 - 1] + values[values.length / 2]) / 2);
  let peak = null;
  for (const bin of bins) if (bin.count > 0 && (!peak || bin.count > peak.count)) peak = bin;
  return {
    games: values.length,
    bins,
    median,
    p25: values.length ? at(0.25) : null,
    p75: values.length ? at(0.75) : null,
    peak,
    max: bins.reduce((top, bin) => Math.max(top, bin.count), 0)
  };
}

// A spreadsheet copy of the last games. The card and the bars are for looking;
// this is for keeping the night after the panel is gone. Missing samples stay
// empty instead of becoming zero, the same rule the averages follow.
function reportCsv(list) {
  const cell = (value) => {
    let text = value === null || value === undefined ? '' : String(value);
    // A text cell that begins like a spreadsheet formula runs when the export
    // is opened. Prefix it so it stays data; numbers keep their sign.
    if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const isoTimestamp = (value) => {
    const at = Number(value);
    if (!Number.isFinite(at) || at <= 0) return '';
    // A corrupt stored timestamp must not make the whole export throw.
    try {
      return new Date(at).toISOString();
    } catch {
      return '';
    }
  };
  const rows = [['at', 'result', 'color', 'opening', 'moves', 'my_acpl', 'opp_acpl', 'my_perf', 'opp_perf', 'rating', 'delta', 'samples', 'opp_rating', 'blunders', 'accuracy', 'peak_cp', 'time_class']];
  // The export keeps every stored row, even a result the statistics ignore:
  // it is a copy of the archive, and the cell guard below keeps a text result
  // from running as a formula.
  for (const item of Array.isArray(list) ? list : []) {
    if (!item || !item.result) continue;
    rows.push([
      isoTimestamp(item.at),
      item.result,
      item.color ?? '',
      item.opening ?? '',
      item.moves ?? '',
      item.myAcpl ?? '',
      item.oppAcpl ?? '',
      item.myPerf ?? '',
      item.oppPerf ?? '',
      item.rating ?? '',
      item.delta ?? '',
      item.samples ?? '',
      item.oppRating ?? '',
      item.blunders ?? '',
      reportAccuracyCell(item),
      item.peakCp ?? '',
      reportTimeClass(item.timeClass) ?? ''
    ]);
  }
  return rows.map((row) => row.map(cell).join(',')).join('\r\n');
}

// The accuracy stored with a game review, or an empty cell. A game with no
// review is not a zero, the same rule every other missing sample follows.
function reportAccuracyCell(item) {
  const review = item && item.review && typeof item.review === 'object' ? item.review : null;
  const accuracy = review ? review.accuracy : null;
  return typeof accuracy === 'number' && Number.isFinite(accuracy) && accuracy >= 0 && accuracy <= 100
    ? accuracy : '';
}

// The result of the game the move list belongs to, written the way PGN expects.
// A stored report is not proof by itself: when a verdict never painted, the card
// still holds the previous game. Its ply count, our side and a recent stamp all
// have to agree with the board before its result is allowed to label this one.
const PGN_REPORT_MAX_AGE_MS = 30 * 60 * 1000;
function pgnResultFor(report, opts = {}) {
  if (opts.gameOver !== true) return '*';
  const result = report && reportResult(report.result);
  if (!result) return '*';
  const color = report.color === 'black' ? 'black' : report.color === 'white' ? 'white' : '';
  if (!color || color !== opts.color) return '*';
  const moves = Number(opts.moves);
  if (!(moves > 0) || Number(report.moves) !== moves) return '*';
  const at = Number(report.at);
  const now = Number(opts.now);
  if (!Number.isFinite(at) || at <= 0 || !Number.isFinite(now)) return '*';
  if (now - at > PGN_REPORT_MAX_AGE_MS) return '*';
  if (result === 'draw') return '1/2-1/2';
  const weAreWhite = color === 'white';
  if (result === 'win') return weAreWhite ? '1-0' : '0-1';
  return weAreWhite ? '0-1' : '1-0';
}

// The game so far, as PGN: the format another engine or a review board reads.
// Only a replayed move list can be exported; a board read mid-game has no
// history, and inventing one would export a game the account did not play.
function pgnFromUci(uciMoves, opts = {}) {
  if (!Array.isArray(uciMoves) || uciMoves.length === 0) return '';
  if (typeof Chess === 'undefined' || typeof Chess.pvToSan !== 'function') return '';
  const san = Chess.pvToSan(Chess.START_FEN, uciMoves) || [];
  // `pvToSan` stops at an illegal move and leaves the raw UCI in the list; a
  // SAN move and a UCI string are never the same text.
  if (san.length !== uciMoves.length
    || san.some((move, index) => move === uciMoves[index])) return '';
  const tag = (value) => String(value || '').replace(/["\\]/g, '').trim().slice(0, 40);
  const at = Number(opts.at);
  const when = Number.isFinite(at) && at > 0 && Number.isFinite(new Date(at).getTime())
    ? new Date(at) : new Date();
  const pad = (value) => String(value).padStart(2, '0');
  const date = `${when.getUTCFullYear()}.${pad(when.getUTCMonth() + 1)}.${pad(when.getUTCDate())}`;
  const result = ['1-0', '0-1', '1/2-1/2', '*'].includes(opts.result) ? opts.result : '*';
  // Supplemental tags follow the seven-tag roster. A rating only goes on a
  // side the panel actually measured: our own from the account, the rival's
  // from the player row when the page showed one.
  const eloTag = (name, value) => {
    const number = Number(value);
    return Number.isFinite(number) && number > 0
      ? `[${name} "${Math.round(number)}"]` : null;
  };
  const ratings = [
    eloTag('WhiteElo', opts.whiteElo),
    eloTag('BlackElo', opts.blackElo)
  ].filter(Boolean);
  // Annotated copy: every graded move carries the centipawns it lost as a PGN
  // comment and an inaccuracy, mistake or blunder also gets its standard NAG
  // number so PGN readers print the mark (?!/?/??) on the board. A move with
  // no price stays silent instead of reading as clean. Keys are plies (1-based)
  // in the same order as the SAN tokens.
  const marks = new Map();
  for (const mark of Array.isArray(opts.marks) ? opts.marks : []) {
    if (!mark || typeof mark !== 'object') continue;
    const ply = Math.round(Number(mark.ply));
    if (!(ply > 0) || marks.has(ply)) continue;
    const quality = moveQuality(mark.loss);
    if (!quality) continue;
    marks.set(ply, { loss: Math.round(Number(mark.loss)), label: quality.label });
  }
  const annotated = marks.size > 0;
  const nag = { inaccuracy: '$6', mistake: '$2', blunder: '$4' };
  const rawAccuracy = Number(opts.accuracy);
  const accuracyTag = annotated && typeof opts.accuracy === 'number' && Number.isFinite(rawAccuracy)
    && rawAccuracy >= 0 && rawAccuracy <= 100
    ? `[Accuracy "${Math.round(rawAccuracy * 10) / 10}"]` : null;
  const headers = [
    '[Event "Chess Wraith"]',
    '[Site "Chess.com"]',
    `[Date "${date}"]`,
    '[Round "-"]',
    `[White "${tag(opts.white) || '?'}"]`,
    `[Black "${tag(opts.black) || '?'}"]`,
    `[Result "${result}"]`,
    ...ratings,
    annotated ? '[Annotator "Chess Wraith"]' : null,
    accuracyTag
  ].filter(Boolean).join('\n');
  const tokens = [];
  san.forEach((move, index) => {
    if (index % 2 === 0) tokens.push(`${index / 2 + 1}.`);
    tokens.push(move);
    const mark = marks.get(index + 1);
    if (!mark) return;
    if (nag[mark.label]) tokens.push(nag[mark.label]);
    tokens.push(`{ ${mark.loss} cp · ${mark.label} }`);
  });
  tokens.push(result);
  const lines = [];
  let line = '';
  for (const token of tokens) {
    if (line && line.length + token.length + 1 > 79) {
      lines.push(line);
      line = token;
    } else {
      line = line ? `${line} ${token}` : token;
    }
  }
  if (line) lines.push(line);
  return `${headers}\n\n${lines.join('\n')}\n`;
}

// Read-only setup check. Every value comes from the same panel snapshot the
// user already sees; it does not open a page, call the engine or touch storage.
// The setup check must say whether the engine has a replayed move list or only
// a board. Castling rights are the visible consequence: without the list they
// are off, so a move the panel suggests cannot be a castle.
function doctorMoveList(turnSource, moves) {
  const source = String(turnSource || '').trim();
  const count = Number(moves);
  if (source === 'moves') {
    return Number.isFinite(count) && count > 0
      ? `Replayed · ${count} ${count === 1 ? 'ply' : 'plies'}`
      : 'Replayed from the move list';
  }
  if (source === 'start') return 'Start position';
  if (!source) return 'No board yet';
  return 'Guessed from the board · castling off';
}

// Five fixed bands around the account rating. A positive delta is play above
// the account. A game without both numbers is not a band.
const LEVEL_BANDS = [
  { key: 'up2', label: '+100 or more', from: 100, to: Infinity },
  { key: 'up1', label: '+25 to +99', from: 25, to: 99 },
  { key: 'level', label: '-24 to +24', from: -24, to: 24 },
  { key: 'down1', label: '-99 to -25', from: -99, to: -25 },
  { key: 'down2', label: '-100 or less', from: -Infinity, to: -100 }
];

function reportLevel(list) {
  const games = (Array.isArray(list) ? list : []).filter((item) => item && Number.isFinite(item.delta));
  const rows = LEVEL_BANDS.map((band) => ({ key: band.key, label: band.label, count: 0, share: 0 }));
  for (const item of games) {
    const index = LEVEL_BANDS.findIndex((band) => item.delta >= band.from && item.delta <= band.to);
    if (index >= 0) rows[index].count += 1;
  }
  const values = games.map((item) => item.delta).sort((a, b) => a - b);
  const median = values.length
    ? (values.length % 2
      ? values[(values.length - 1) / 2]
      : Math.round((values[values.length / 2 - 1] + values[values.length / 2]) / 2))
    : null;
  for (const row of rows) row.share = games.length ? Math.round((row.count / games.length) * 100) : 0;
  const above = rows[0].count + rows[1].count;
  const below = rows[3].count + rows[4].count;
  return {
    games: games.length,
    rows,
    median,
    above,
    below,
    label: games.length
      ? `median ${median > 0 ? '+' : ''}${median} · ${games.length} game${games.length === 1 ? '' : 's'}`
      : 'no rated games',
    detail: games.length
      ? `${above} above · ${below} below the account rating.`
      : 'A game needs an account rating and five assessed moves.'
  };
}

// Three bands around the account rating, by opponent strength. A rival rated
// 100 or more above the account is stronger; within 99 either way is even.
// A game without both ratings is not a band, it is an unrated rival.
const RIVAL_BANDS = [
  { key: 'stronger', label: 'stronger', from: 100, to: Infinity },
  { key: 'even', label: 'even', from: -99, to: 99 },
  { key: 'weaker', label: 'weaker', from: -Infinity, to: -100 }
];

function reportRivals(list) {
  const rows = RIVAL_BANDS.map((band) => ({
    key: band.key, label: band.label, games: 0, wins: 0, draws: 0, losses: 0, score: 0
  }));
  let games = 0;
  let unknown = 0;
  let diffSum = 0;
  for (const item of Array.isArray(list) ? list : []) {
    const result = reportResult(item && item.result);
    if (!result) continue;
    const mine = reportPositive(item.rating, null);
    const theirs = reportPositive(item.oppRating, null);
    if (mine === null || theirs === null) {
      unknown += 1;
      continue;
    }
    const diff = theirs - mine;
    const index = RIVAL_BANDS.findIndex((band) => diff >= band.from && diff <= band.to);
    if (index < 0) continue;
    const row = rows[index];
    row.games += 1;
    if (result === 'win') row.wins += 1;
    else if (result === 'draw') row.draws += 1;
    else row.losses += 1;
    games += 1;
    diffSum += diff;
  }
  for (const row of rows) {
    row.score = row.games ? Math.round(((row.wins + row.draws * 0.5) / row.games) * 100) : 0;
  }
  const average = games ? Math.round(diffSum / games) : null;
  return {
    games,
    unknown,
    rows,
    average,
    max: rows.reduce((top, row) => Math.max(top, row.games), 0),
    label: games
      ? `rivals average ${average > 0 ? '+' : ''}${average} · ${games} game${games === 1 ? '' : 's'}`
      : 'no rated rivals',
    detail: games
      ? `${rows[0].games} stronger · ${rows[1].games} even · ${rows[2].games} weaker.`
      : 'A game needs both ratings and a result.'
  };
}

// Blown wins: the account led by three pawns or more on its own turn and did
// not win. Only a game with a recorded peak counts; a game with no engine read
// is not a lead and not a blow. A draw after a winning lead is still a blown
// win, because the half point left is the same mistake.
function reportConversion(list) {
  const games = reportGames(list).filter((item) => Number.isFinite(item.peakCp));
  const leads = games.filter((item) => item.peakCp >= CONVERSION_LEAD_CP);
  const won = leads.filter((item) => item.result === 'win').length;
  const drew = leads.filter((item) => item.result === 'draw').length;
  const lost = leads.filter((item) => item.result === 'loss').length;
  const blown = drew + lost;
  const rate = leads.length ? Math.round((won / leads.length) * 100) : null;
  const slip = leads
    .filter((item) => item.result !== 'win')
    .slice()
    .sort((a, b) => b.peakCp - a.peakCp)[0] || null;
  return {
    games: games.length,
    leads: leads.length,
    won,
    drew,
    lost,
    blown,
    rate,
    worst: slip ? { peakCp: slip.peakCp, result: slip.result } : null,
    best: games.length ? Math.max(...games.map((item) => item.peakCp)) : null,
    label: leads.length
      ? `converted ${won} of ${leads.length} · ${rate}%`
      : 'no winning lead yet',
    detail: leads.length
      ? `${won} won · ${drew} drawn · ${lost} lost after a winning lead.`
      : 'A game needs a recorded peak of +3.00 or more on your turn.'
  };
}

// Errors by phase across the reviewed games in the filter. Each review already
// carries its own phase rows, so the archive only adds them up; a game without
// a review is not a sample, and a phase with no graded move keeps its zero.
const PHASE_KEYS = ['opening', 'middle', 'endgame'];
const PIECE_KEYS = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
function reportPhases(list) {
  const totals = {
    opening: { lost: 0, errors: 0, moves: 0 },
    middle: { lost: 0, errors: 0, moves: 0 },
    endgame: { lost: 0, errors: 0, moves: 0 }
  };
  let games = 0;
  for (const item of reportGames(list)) {
    const phases = item.review && item.review.phases;
    if (!phases || typeof phases !== 'object') continue;
    games += 1;
    for (const key of PHASE_KEYS) {
      const row = phases[key];
      if (!row || typeof row !== 'object') continue;
      totals[key].lost += reportCount(row.lost) ?? 0;
      totals[key].errors += reportCount(row.errors) ?? 0;
      totals[key].moves += reportCount(row.moves) ?? 0;
    }
  }
  const totalLost = PHASE_KEYS.reduce((sum, key) => sum + totals[key].lost, 0);
  const rows = PHASE_KEYS.map((key) => ({
    key,
    label: REVIEW_PHASE_NAMES[key],
    lost: totals[key].lost,
    errors: totals[key].errors,
    moves: totals[key].moves,
    share: totalLost > 0 ? Math.round((totals[key].lost / totalLost) * 100) : null
  }));
  const spot = rows.slice().sort((a, b) => b.lost - a.lost || a.key.localeCompare(b.key))[0] || null;
  return {
    games,
    totalLost,
    rows,
    worst: spot && spot.lost > 0 ? spot : null,
    label: games && totalLost > 0
      ? `${spot.label} · ${spot.share}% of the loss`
      : games ? 'clean games' : 'no reviewed games',
    detail: games
      ? `${rows[0].lost} opening · ${rows[1].lost} middle game · ${rows[2].lost} endgame centipawns over ${games} reviewed game${games === 1 ? '' : 's'}.`
      : 'Finish a game with graded moves to see the phase breakdown.'
  };
}

// Errors by the piece that moved, added up across the reviewed games in the
// filter. A review stored before the piece rows existed is not a sample, and a
// piece with no graded move keeps its zero instead of disappearing.
function reportPieces(list) {
  const totals = {};
  for (const key of PIECE_KEYS) totals[key] = { lost: 0, errors: 0, moves: 0 };
  let games = 0;
  for (const item of reportGames(list)) {
    const pieces = item.review && item.review.pieces;
    if (!pieces || typeof pieces !== 'object') continue;
    games += 1;
    for (const key of PIECE_KEYS) {
      const row = pieces[key];
      if (!row || typeof row !== 'object') continue;
      totals[key].lost += reportCount(row.lost) ?? 0;
      totals[key].errors += reportCount(row.errors) ?? 0;
      totals[key].moves += reportCount(row.moves) ?? 0;
    }
  }
  const totalLost = PIECE_KEYS.reduce((sum, key) => sum + totals[key].lost, 0);
  const rows = PIECE_KEYS.map((key) => ({
    key,
    label: REVIEW_PIECE_NAMES[key],
    lost: totals[key].lost,
    errors: totals[key].errors,
    moves: totals[key].moves,
    share: totalLost > 0 ? Math.round((totals[key].lost / totalLost) * 100) : null
  }));
  const spot = rows.slice().sort((a, b) => b.lost - a.lost || b.errors - a.errors || a.key.localeCompare(b.key))[0] || null;
  return {
    games,
    totalLost,
    rows,
    worst: spot && spot.lost > 0 ? spot : null,
    label: games && totalLost > 0
      ? `${spot.label} · ${spot.share}% of the loss`
      : games ? 'clean games' : 'no reviewed games',
    detail: !games
      ? 'Finish a game with graded moves to see the piece breakdown.'
      : totalLost > 0
        ? `Most loss came from ${spot.label}: ${spot.lost} centipawns over ${spot.moves} graded move${spot.moves === 1 ? '' : 's'}, ${spot.errors} error${spot.errors === 1 ? '' : 's'} (${spot.share}% of the total).`
        : 'No centipawns lost with any piece in the reviewed games.'
  };
}

// Accuracy across the reviewed games in the filter: the mean of the per-game
// accuracy already stored in each review, the last five reviewed games against
// the five before them, and the best and worst game. A game with no review or
// no accuracy is not a sample; an accuracy of zero is a real reading. The trend
// needs two blocks of five, so a short archive reads a mean and no direction.
const ACCURACY_WINDOW = 5;
function reportAccuracy(list) {
  const rows = reportGames(list).filter((item) => item.review
    && typeof item.review.accuracy === 'number'
    && Number.isFinite(item.review.accuracy));
  const scores = rows.map((item) => item.review.accuracy);
  const mean = (values) => (values.length
    ? Math.round((values.reduce((total, value) => total + value, 0) / values.length) * 10) / 10
    : null);
  const overall = mean(scores);
  const recent = mean(scores.slice(-ACCURACY_WINDOW));
  const prior = scores.length >= ACCURACY_WINDOW * 2
    ? mean(scores.slice(-ACCURACY_WINDOW * 2, -ACCURACY_WINDOW))
    : null;
  const trend = recent !== null && prior !== null
    ? Math.round((recent - prior) * 10) / 10
    : null;
  let best = null;
  let worst = null;
  for (const item of rows) {
    const accuracy = item.review.accuracy;
    if (!best || accuracy > best.accuracy) best = { accuracy, result: item.result };
    if (!worst || accuracy < worst.accuracy) worst = { accuracy, result: item.result };
  }
  const direction = trend === null ? '' : trend > 0 ? 'up' : trend < 0 ? 'down' : 'flat';
  const label = overall === null
    ? 'no reviewed games'
    : trend === null
      ? `mean ${overall}%`
      : `mean ${overall}% · ${trend > 0 ? '+' : ''}${trend} last ${ACCURACY_WINDOW}`;
  const detail = overall === null
    ? 'Finish a game with graded moves to see accuracy here.'
    : `${overall}% mean over ${rows.length} reviewed game${rows.length === 1 ? '' : 's'}.`
      + (trend === null
        ? ` ${ACCURACY_WINDOW * 2} reviewed games are needed for a trend.`
        : ` Last ${ACCURACY_WINDOW} averaged ${recent}%, the ${ACCURACY_WINDOW} before ${prior}%.`);
  return { games: rows.length, mean: overall, recent, prior, trend, direction, best, worst, label, detail };
}

// Period report: the last N games against the N before them, the way a coach
// reads a month against the month before. The archive keeps twenty games, so
// the default split is ten against ten; with fewer games both halves shrink
// together and the oldest extra game stays out. A metric with no sample on
// either side reads null, never zero.
const PERIOD_SIZE = 10;

function periodStats(rows) {
  const games = rows.length;
  const wins = rows.filter((item) => item.result === 'win').length;
  const draws = rows.filter((item) => item.result === 'draw').length;
  const pick = (read) => rows.map(read).filter((value) => typeof value === 'number' && Number.isFinite(value));
  const mean = (values) => (values.length ? meanOf(values) : null);
  const round1 = (value) => (value === null ? null : Math.round(value * 10) / 10);
  const accuracy = pick((item) => item.review && item.review.accuracy);
  const acpl = pick((item) => item.myAcpl);
  const blunders = pick((item) => item.blunders);
  const errors = pick((item) => item.review && item.review.errors);
  return {
    games,
    wins,
    draws,
    losses: games - wins - draws,
    score: Math.round(((wins + draws * 0.5) / games) * 100),
    accuracy: round1(mean(accuracy)),
    acpl: mean(acpl) === null ? null : Math.round(mean(acpl)),
    blunders: round1(mean(blunders)),
    errors: round1(mean(errors))
  };
}

function reportPeriod(list, size = PERIOD_SIZE) {
  const games = reportGames(list);
  const want = Number.isFinite(Number(size)) && Number(size) >= 1 ? Math.trunc(Number(size)) : PERIOD_SIZE;
  const span = Math.min(want, Math.floor(games.length / 2));
  if (span < 1) {
    return {
      games: games.length,
      size: 0,
      current: null,
      previous: null,
      deltas: null,
      verdict: '',
      label: 'no period yet',
      detail: 'Play two games to compare a period with the one before.'
    };
  }
  const current = periodStats(games.slice(-span));
  const previous = periodStats(games.slice(-span * 2, -span));
  const diff = (key, digits = 0) => {
    if (current[key] === null || previous[key] === null) return null;
    const factor = 10 ** digits;
    return Math.round((current[key] - previous[key]) * factor) / factor;
  };
  const deltas = {
    score: diff('score'),
    accuracy: diff('accuracy', 1),
    acpl: diff('acpl'),
    blunders: diff('blunders', 1),
    errors: diff('errors', 1)
  };
  let up = 0;
  let down = 0;
  const mark = (value, limit) => {
    if (value === null) return;
    if (value >= limit) up += 1;
    else if (value <= -limit) down += 1;
  };
  mark(deltas.score, 5);
  mark(deltas.accuracy, 1);
  mark(deltas.acpl === null ? null : -deltas.acpl, 5);
  mark(deltas.blunders === null ? null : -deltas.blunders, 0.2);
  mark(deltas.errors === null ? null : -deltas.errors, 0.2);
  const verdict = up > down ? 'better' : down > up ? 'worse' : (up || down) ? 'even' : '';
  const parts = [`Score ${current.score}% vs ${previous.score}%`];
  if (current.accuracy !== null && previous.accuracy !== null) parts.push(`accuracy ${current.accuracy}% vs ${previous.accuracy}%`);
  if (current.acpl !== null && previous.acpl !== null) parts.push(`loss per move ${current.acpl} vs ${previous.acpl} cp`);
  if (current.blunders !== null && previous.blunders !== null) parts.push(`blunders per game ${current.blunders} vs ${previous.blunders}`);
  if (current.errors !== null && previous.errors !== null) parts.push(`errors per game ${current.errors} vs ${previous.errors}`);
  const detail = (span === 1
    ? 'Last game against the one before.'
    : `Last ${span} games against the ${span} before.`) + ` ${parts.join(', ')}.`;
  return {
    games: games.length,
    size: span,
    current,
    previous,
    deltas,
    verdict,
    label: `last ${span} vs ${span} before`,
    detail
  };
}

// Castling habits from the reviewed games in the filter: how often you
// castle, how your games go when you do and when you do not, short or long,
// and the average move number. Only reviews that stored the castling read
// count; an older review stays out instead of reading as "did not castle".
function reportCastling(list) {
  let total = 0;
  let castled = 0;
  let short = 0;
  let long = 0;
  let none = 0;
  let castleWins = 0;
  let castleDraws = 0;
  let noneWins = 0;
  let noneDraws = 0;
  let moveSum = 0;
  for (const item of reportGames(list)) {
    const castle = item.review && item.review.castle;
    if (!castle || typeof castle !== 'object') continue;
    if (castle.side !== 'short' && castle.side !== 'long' && castle.side !== 'none') continue;
    total += 1;
    if (castle.side === 'none') {
      none += 1;
      if (item.result === 'win') noneWins += 1;
      else if (item.result === 'draw') noneDraws += 1;
      continue;
    }
    castled += 1;
    if (castle.side === 'short') short += 1;
    else long += 1;
    if (item.result === 'win') castleWins += 1;
    else if (item.result === 'draw') castleDraws += 1;
    const ply = reportPositive(castle.ply, 0);
    moveSum += Math.max(1, Math.ceil(ply / 2));
  }
  const score = (wins, draws, games) => (games ? Math.round(((wins + draws * 0.5) / games) * 100) : null);
  const castledScore = score(castleWins, castleDraws, castled);
  const noneScore = score(noneWins, noneDraws, none);
  const share = total ? Math.round((castled / total) * 100) : null;
  const avgMove = castled ? Math.round((moveSum / castled) * 10) / 10 : null;
  const label = total ? `${share}% castled` : 'no castling data yet';
  const detail = total
    ? `${castled} of ${total} reviewed game${total === 1 ? '' : 's'} castled (${short} short, ${long} long). Score ${castledScore === null ? '–' : `${castledScore}%`} when castled vs ${noneScore === null ? '–' : `${noneScore}%`} when not.`
    : 'Finish a reviewed game to see your castling.';
  return { total, castled, short, long, none, share, castledScore, noneScore, avgMove, label, detail };
}

// Endgame profile: the reviewed games that reached an endgame, split by the
// biggest piece left (queen, rook, bishop, knight or pawn). A review stored
// before the endgame read existed is not a sample, and a type with no game
// reads as a dash, never zero percent.
function reportEndgames(list) {
  const totals = {};
  for (const key of ENDGAME_TYPES) totals[key] = { games: 0, wins: 0, draws: 0, losses: 0 };
  let games = 0;
  for (const item of reportGames(list)) {
    const endgame = item.review && item.review.endgame;
    if (!endgame || typeof endgame !== 'object') continue;
    if (!ENDGAME_TYPES.includes(endgame.type)) continue;
    games += 1;
    const row = totals[endgame.type];
    row.games += 1;
    if (item.result === 'win') row.wins += 1;
    else if (item.result === 'draw') row.draws += 1;
    else row.losses += 1;
  }
  const rows = ENDGAME_TYPES.map((key) => {
    const row = totals[key];
    return {
      key,
      label: ENDGAME_LABELS[key],
      games: row.games,
      wins: row.wins,
      draws: row.draws,
      losses: row.losses,
      score: row.games ? Math.round(((row.wins + row.draws * 0.5) / row.games) * 100) : null
    };
  });
  const reached = rows.filter((row) => row.games > 0);
  const wins = reached.reduce((sum, row) => sum + row.wins, 0);
  const draws = reached.reduce((sum, row) => sum + row.draws, 0);
  const score = games ? Math.round(((wins + draws * 0.5) / games) * 100) : null;
  const ranked = reached
    .filter((row) => row.games >= 2)
    .slice()
    .sort((a, b) => b.score - a.score || b.games - a.games || ENDGAME_TYPES.indexOf(a.key) - ENDGAME_TYPES.indexOf(b.key));
  const best = ranked[0] || null;
  const worst = ranked.length > 1 ? ranked[ranked.length - 1] : null;
  const label = games ? `${games} endgame${games === 1 ? '' : 's'} · ${score}% score` : 'no endgames yet';
  const detail = games
    ? `You reached ${games} endgame${games === 1 ? '' : 's'}: ${reached.map((row) => `${row.games} ${row.label.toLowerCase()}`).join(', ')}.${best ? ` Best: ${best.label} ${best.score}% (${best.games} games).` : ''}`
    : 'Finish a reviewed game that reaches an endgame to see your endgame profile.';
  return { games, score, rows, best, worst, label, detail };
}

// Punishing: when the opponent blunders (their move lost 100 cp or more), did
// your next move keep the gain? A move that lost 50 cp or less counts as
// punished; a blunder back counts as gave back. A review stored before this
// read existed is not a sample.
function reportPunish(list) {
  let games = 0;
  let chances = 0;
  let punished = 0;
  let gaveBack = 0;
  for (const item of reportGames(list)) {
    const p = item.review && item.review.punish;
    if (!p || typeof p !== 'object') continue;
    const c = reportCount(p.chances);
    const d = reportCount(p.punished);
    const g = reportCount(p.gaveBack);
    if (c === null && d === null && g === null) continue;
    games += 1;
    chances += c ?? 0;
    punished += d ?? 0;
    gaveBack += g ?? 0;
  }
  const share = chances ? Math.round((punished / chances) * 100) : null;
  const label = chances ? `${share}% punished · ${chances} chance${chances === 1 ? '' : 's'}` : 'no opponent blunders yet';
  const detail = chances
    ? `You punished ${punished} of ${chances} opponent blunder${chances === 1 ? '' : 's'}${gaveBack ? ` and gave back ${gaveBack}` : ''}.`
    : 'When the opponent blunders, your next move is checked here.';
  return { games, chances, punished, gaveBack, share, label, detail };
}

// Mate counts from the stored reasons on the flagged rows: a missed mate or a
// mate in 1 allowed. The reason is already saved with the review, so the
// archive only counts it; a review without flagged reasons is not a sample.
function mateCounts(flagged) {
  const out = { missed: 0, allowed: 0, mateInOne: 0 };
  for (const f of Array.isArray(flagged) ? flagged : []) {
    if (!f || typeof f !== 'object') continue;
    const why = typeof f.why === 'string' ? f.why.trim() : '';
    if (why === 'allows mate in 1') out.allowed += 1;
    else if (why === 'misses mate' || /^misses mate in \d+$/.test(why)) {
      out.missed += 1;
      if (why === 'misses mate' || why === 'misses mate in 1') out.mateInOne += 1;
    }
  }
  return out;
}

function reportMates(list) {
  let games = 0;
  let missed = 0;
  let allowed = 0;
  let mateInOne = 0;
  for (const item of reportGames(list)) {
    const review = item.review;
    if (!review || typeof review !== 'object' || !Array.isArray(review.flagged)) continue;
    const counts = mateCounts(review.flagged);
    if (!counts.missed && !counts.allowed) continue;
    games += 1;
    missed += counts.missed;
    allowed += counts.allowed;
    mateInOne += counts.mateInOne;
  }
  const total = missed + allowed;
  const label = total ? `${missed} missed · ${allowed} allowed` : 'no mate chances yet';
  const detail = total
    ? `From stored reasons: you missed ${missed} mate${missed === 1 ? '' : 's'} and allowed ${allowed} mate${allowed === 1 ? '' : 's'} in 1 in ${games} reviewed game${games === 1 ? '' : 's'}.`
    : 'A flagged move with a mate reason shows up here.';
  return { games, missed, allowed, mateInOne, total, label, detail };
}

// Opening tree from the stored opening lines: every move branches from the
// start, and each node carries the games that reached it and their score. A
// walk path picks one branch; a missing step stops at the last valid node
// instead of inventing a branch. A draw is half a point, like the other cards.
function reportOpeningTree(list, path) {
  const games = reportGames(list).filter((item) => Array.isArray(item.line) && item.line.length);
  const root = { games: 0, wins: 0, draws: 0, losses: 0, children: new Map() };
  const add = (node, result) => {
    node.games += 1;
    if (result === 'win') node.wins += 1;
    else if (result === 'loss') node.losses += 1;
    else node.draws += 1;
  };
  for (const item of games) {
    add(root, item.result);
    let node = root;
    for (const san of item.line.slice(0, REPORT_LINE_PLIES)) {
      let child = node.children.get(san);
      if (!child) {
        child = { games: 0, wins: 0, draws: 0, losses: 0, children: new Map() };
        node.children.set(san, child);
      }
      add(child, item.result);
      node = child;
    }
  }
  const walked = [];
  let current = root;
  for (const step of Array.isArray(path) ? path : []) {
    const next = typeof step === 'string' ? current.children.get(step) : null;
    if (!next) break;
    walked.push(step);
    current = next;
  }
  const scoreOf = (node) => (node.games ? Math.round(((node.wins + node.draws * 0.5) / node.games) * 100) : null);
  const children = [...current.children.entries()]
    .map(([san, node]) => ({ san, games: node.games, wins: node.wins, draws: node.draws, losses: node.losses, score: scoreOf(node) }))
    .sort((a, b) => b.games - a.games || a.san.localeCompare(b.san));
  const line = walked.map((san, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${san}` : san)).join(' ');
  const node = { games: current.games, wins: current.wins, draws: current.draws, losses: current.losses, score: scoreOf(current) };
  return {
    games: games.length,
    path: walked,
    line,
    node,
    children,
    label: games.length ? `${games.length} game${games.length === 1 ? '' : 's'}` : 'no lines yet',
    detail: games.length
      ? `${games.length} game${games.length === 1 ? '' : 's'} with a stored opening line.`
      : 'Finish a game to build the opening tree.'
  };
}

// Mistake squares: where the flagged moves of the reviewed games land. The
// destination square comes from the stored UCI move; a row without a usable
// square stays out instead of landing on a made-up square.
function reportMistakeSquares(list) {
  const games = reportGames(list).filter((item) => item.review && typeof item.review === 'object');
  const counts = new Map();
  let moves = 0;
  let totalLoss = 0;
  for (const item of games) {
    const flagged = Array.isArray(item.review.flagged) ? item.review.flagged : [];
    for (const row of flagged) {
      if (!row || typeof row !== 'object') continue;
      const uci = uciMoveText(row.uci);
      if (!uci) continue;
      const square = uci.slice(2, 4);
      const loss = reportCount(row.loss) ?? 0;
      const cur = counts.get(square) || { square, moves: 0, loss: 0 };
      cur.moves += 1;
      cur.loss += loss;
      counts.set(square, cur);
      moves += 1;
      totalLoss += loss;
    }
  }
  const rows = [...counts.values()].sort((a, b) => b.moves - a.moves || b.loss - a.loss || a.square.localeCompare(b.square));
  const top = rows[0] || null;
  return {
    games: games.length,
    moves,
    squares: rows.length,
    totalLoss,
    max: top ? top.moves : 0,
    rows,
    top,
    label: moves ? `${moves} move${moves === 1 ? '' : 's'} · ${rows.length} square${rows.length === 1 ? '' : 's'}` : 'from your reviews',
    detail: top
      ? `Most mistakes land on ${top.square}: ${top.moves} move${top.moves === 1 ? '' : 's'}, -${top.loss} cp.`
      : 'No flagged move with a square yet.'
  };
}

// Move number bands: the flagged moves of the reviewed games split by the
// move they were played on. A row without a ply stays out; the share is the
// part of all flagged moves in the band.
const MOVE_BANDS = ['1-10', '11-20', '21-30', '31-40', '41+'];

function reportMoveBands(list) {
  const games = reportGames(list).filter((item) => item.review && typeof item.review === 'object');
  const counts = new Map();
  let moves = 0;
  let totalLoss = 0;
  for (const item of games) {
    const flagged = Array.isArray(item.review.flagged) ? item.review.flagged : [];
    for (const row of flagged) {
      if (!row || typeof row !== 'object') continue;
      const ply = reportPositive(row.ply, 0);
      if (!ply) continue;
      const moveNo = Math.ceil(ply / 2);
      const band = moveNo <= 10 ? '1-10' : moveNo <= 20 ? '11-20' : moveNo <= 30 ? '21-30' : moveNo <= 40 ? '31-40' : '41+';
      const loss = reportCount(row.loss) ?? 0;
      const cur = counts.get(band) || { band, moves: 0, loss: 0 };
      cur.moves += 1;
      cur.loss += loss;
      counts.set(band, cur);
      moves += 1;
      totalLoss += loss;
    }
  }
  const rows = MOVE_BANDS.filter((band) => counts.has(band)).map((band) => {
    const row = counts.get(band);
    return { ...row, share: Math.round((row.moves / moves) * 100) };
  });
  const worst = rows.slice().sort((a, b) => b.loss - a.loss || b.moves - a.moves || a.band.localeCompare(b.band))[0] || null;
  return {
    games: games.length,
    moves,
    totalLoss,
    rows,
    worst,
    label: moves ? `${moves} flagged move${moves === 1 ? '' : 's'}` : 'from your reviews',
    detail: worst
      ? `Most loss in moves ${worst.band}: ${worst.moves} error${worst.moves === 1 ? '' : 's'}, -${worst.loss} cp.`
      : 'No flagged move with a move number yet.'
  };
}

// Moves played with little time on the clock. The per-game review stores the
// two buckets; the archive only adds them up across the reviewed games in the
// filter. A game without timed moves is not a sample.
function reportTimePressure(list) {
  const make = () => ({ moves: 0, errors: 0, blunders: 0, lost: 0, accuracySum: 0, accuracyMoves: 0 });
  const totals = { under30: make(), under15: make() };
  let games = 0;
  let timed = 0;
  for (const item of reportGames(list)) {
    const tp = item.review && item.review.timePressure;
    if (!tp || typeof tp !== 'object') continue;
    games += 1;
    timed += reportCount(tp.timed) ?? 0;
    for (const key of ['under30', 'under15']) {
      const row = tp[key];
      if (!row || typeof row !== 'object') continue;
      totals[key].moves += reportCount(row.moves) ?? 0;
      totals[key].errors += reportCount(row.errors) ?? 0;
      totals[key].blunders += reportCount(row.blunders) ?? 0;
      totals[key].lost += reportCount(row.lost) ?? 0;
      const acc = typeof row.accuracy === 'number' && Number.isFinite(row.accuracy) ? row.accuracy : null;
      const count = reportCount(row.accuracyMoves) ?? 0;
      if (acc !== null && count > 0) {
        totals[key].accuracySum += acc * count;
        totals[key].accuracyMoves += count;
      }
    }
  }
  const finish = (row) => ({
    moves: row.moves,
    errors: row.errors,
    blunders: row.blunders,
    lost: row.lost,
    accuracy: row.accuracyMoves
      ? Math.round((row.accuracySum / row.accuracyMoves) * 10) / 10
      : null
  });
  const under30 = finish(totals.under30);
  const under15 = finish(totals.under15);
  const label = games === 0 || timed === 0
    ? (games ? 'no timed moves' : 'no timed moves yet')
    : under30.moves === 0
      ? 'no moves under 30 s'
      : `${under30.accuracy === null ? '-' : `${under30.accuracy}%`} under 30 s · ${under30.errors} err`;
  const detail = games === 0
    ? 'Finish a game with graded moves and a clock to see time trouble.'
    : timed === 0
      ? 'The reviewed games have no clock samples.'
      : `${under30.moves} graded move${under30.moves === 1 ? '' : 's'} under 30 s (${under30.errors} error${under30.errors === 1 ? '' : 's'}, ${under30.blunders} blunder${under30.blunders === 1 ? '' : 's'}), ${under15.moves} under 15 s.`;
  return { games, timed, under30, under15, label, detail };
}

// The reviewed games that hurt most: highest error count, then lowest stored
// accuracy, then the newest. A row without a review is not a sample; the list
// respects the Side and Opening filters because the caller passes the filtered
// archive.
function reportWorstGames(list, limit = 5) {
  const rows = [];
  for (const item of reportGames(list)) {
    const review = item.review;
    if (!review || typeof review !== 'object') continue;
    const errors = reportCount(review.errors) ?? 0;
    const accuracy = typeof review.accuracy === 'number' && Number.isFinite(review.accuracy)
      ? review.accuracy
      : null;
    rows.push({
      result: reportResult(item.result),
      color: item.color === 'black' ? 'black' : item.color === 'white' ? 'white' : 'unknown',
      opening: reportLabel(item.opening, 'unknown', 24),
      accuracy,
      errors,
      blunders: reportCount(review.blunder) ?? 0,
      pattern: review.pattern && review.pattern.label ? review.pattern.label : '',
      at: reportPositive(item.at, 0)
    });
  }
  rows.sort((a, b) => b.errors - a.errors
    || (a.accuracy === null ? 101 : a.accuracy) - (b.accuracy === null ? 101 : b.accuracy)
    || b.at - a.at);
  const cap = Number.isFinite(Number(limit)) ? Math.max(1, Math.trunc(Number(limit))) : 5;
  return rows.slice(0, cap);
}

// The marked mistakes of your own moves across the reviewed games in the
// filter, newest game first and the costliest move of a game first. Only the
// side you played is listed: a rival blunder is not your leak, and a game with
// no stored colour has no side to attribute. A review from before the flagged
// list existed contributes nothing here instead of claiming a clean game.
function reportMistakeFeed(list, limit = 6) {
  const rows = [];
  for (const item of reportGames(list)) {
    const review = item.review;
    if (!review || typeof review !== 'object' || !Array.isArray(review.flagged)) continue;
    const mine = item.color === 'white' ? 'w' : item.color === 'black' ? 'b' : '';
    if (!mine) continue;
    const opening = reportLabel(item.opening, 'unknown', 24);
    const result = reportResult(item.result);
    const at = reportPositive(item.at, 0);
    for (const f of review.flagged) {
      if (!f || typeof f !== 'object' || f.side !== mine) continue;
      const loss = reportCount(f.loss);
      if (loss === null) continue;
      rows.push({
        at,
        result,
        opening,
        ply: reportPositive(f.ply, 0),
        side: f.side,
        san: reportLabel(f.san, '', 12),
        label: ['inaccuracy', 'mistake', 'blunder'].includes(f.label) ? f.label : 'error',
        loss,
        best: reportLabel(f.best, '', 12),
        why: reportLabel(f.why, '', 60)
      });
    }
  }
  rows.sort((a, b) => b.at - a.at || b.loss - a.loss || a.ply - b.ply || a.san.localeCompare(b.san));
  const cap = Number.isFinite(Number(limit)) ? Math.max(1, Math.trunc(Number(limit))) : 6;
  return rows.slice(0, cap);
}

// Mistake themes: the flagged moves of the reviewed games grouped by the
// plain reason stored on each row. A theme row links to the costliest retry
// puzzle of that theme when one exists in the retry queue.
function reportMistakeThemes(list) {
  const map = new Map();
  let errors = 0;
  let tagged = 0;
  for (const item of reportGames(list)) {
    const review = item.review;
    if (!review || typeof review !== 'object' || !Array.isArray(review.flagged)) continue;
    const seen = new Set();
    for (const f of review.flagged) {
      if (!f || typeof f !== 'object') continue;
      errors += 1;
      const theme = mistakeTheme(f.why);
      if (!theme) continue;
      tagged += 1;
      const loss = reportCount(f.loss) ?? 0;
      let row = map.get(theme.key);
      if (!row) {
        row = { key: theme.key, label: theme.label, count: 0, loss: 0, games: 0, puzzleId: '' };
        map.set(theme.key, row);
      }
      row.count += 1;
      row.loss += loss;
      if (!seen.has(theme.key)) {
        seen.add(theme.key);
        row.games += 1;
      }
    }
  }
  for (const puzzle of reportRetryPuzzles(list)) {
    const theme = mistakeTheme(puzzle.why);
    if (!theme) continue;
    const row = map.get(theme.key);
    if (row && !row.puzzleId) row.puzzleId = puzzle.id;
  }
  const rows = [...map.values()].sort((a, b) => b.count - a.count || b.loss - a.loss || a.label.localeCompare(b.label));
  const top = rows[0] || null;
  return {
    total: errors,
    tagged,
    untagged: errors - tagged,
    rows,
    label: errors ? `${tagged} tagged · ${errors} error${errors === 1 ? '' : 's'}` : 'no themes yet',
    detail: errors
      ? `Plain reason on ${tagged} of ${errors} flagged move${errors === 1 ? '' : 's'}.${top ? ` Most common: ${top.label} (${top.count}).` : ''}`
      : 'Finish a reviewed game with a flagged move to see the themes.'
  };
}

// A spreadsheet copy of the reviewed games only. It keeps the review fields
// beside the game row so the archive stays readable outside the panel; missing
// samples are empty cells, and text that starts like a formula is prefixed.
function reviewCsv(list) {
  const cell = (value) => {
    let text = value === null || value === undefined ? '' : String(value);
    if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = "'" + text;
    return /[",\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  };
  const isoTimestamp = (value) => {
    const at = Number(value);
    if (!Number.isFinite(at) || at <= 0) return '';
    try {
      return new Date(at).toISOString();
    } catch {
      return '';
    }
  };
  const header = ['at', 'result', 'color', 'opening', 'accuracy', 'errors', 'inaccuracy', 'mistake', 'blunder',
    'worst_move', 'worst_loss', 'pattern', 'pattern_lost',
    'under30_moves', 'under30_errors', 'under30_blunders', 'under30_accuracy', 'under30_lost',
    'under15_moves', 'under15_errors', 'under15_blunders', 'under15_accuracy', 'under15_lost',
    'endgame', 'punish_chances', 'punish_punished', 'punish_gave_back', 'mates_missed', 'mates_allowed'];
  const rows = [header];
  for (const item of reportGames(list)) {
    const review = item.review;
    if (!review || typeof review !== 'object') continue;
    const tp = review.timePressure && typeof review.timePressure === 'object' ? review.timePressure : null;
    const low = tp && tp.under30 && typeof tp.under30 === 'object' ? tp.under30 : {};
    const tight = tp && tp.under15 && typeof tp.under15 === 'object' ? tp.under15 : {};
    const worst = review.worst && typeof review.worst === 'object' ? review.worst : null;
    const pattern = review.pattern && typeof review.pattern === 'object' ? review.pattern : null;
    const endgame = review.endgame && typeof review.endgame === 'object' ? review.endgame.type ?? '' : '';
    const punish = review.punish && typeof review.punish === 'object' ? review.punish : null;
    const mates = mateCounts(review.flagged);
    rows.push([
      isoTimestamp(item.at),
      item.result,
      item.color ?? '',
      item.opening ?? '',
      review.accuracy ?? '',
      review.errors ?? '',
      review.inaccuracy ?? '',
      review.mistake ?? '',
      review.blunder ?? '',
      worst ? `${worst.ply || 0} ${worst.san || ''}`.trim() : '',
      worst ? worst.loss ?? '' : '',
      pattern ? pattern.label ?? '' : '',
      pattern ? pattern.lost ?? '' : '',
      low.moves ?? '', low.errors ?? '', low.blunders ?? '', low.accuracy ?? '', low.lost ?? '',
      tight.moves ?? '', tight.errors ?? '', tight.blunders ?? '', tight.accuracy ?? '', tight.lost ?? '',
      endgame,
      punish ? punish.chances ?? '' : '',
      punish ? punish.punished ?? '' : '',
      punish ? punish.gaveBack ?? '' : '',
      mates.missed,
      mates.allowed
    ]);
  }
  return rows.map((row) => row.map(cell).join(',')).join('\r\n');
}

function doctorRows(v = {}, now = Date.now()) {
  const version = String(v.version || '').trim() || 'unknown';
  const latest = String(v.updateLatest || '').trim();
  const newer = latest ? versionNewer(latest, version) : false;
  const board = Number(v.ply) > 0;
  const account = String(v.account || '').trim();
  const warn = String(v.warn || '').trim();
  const updateError = String(v.updateError || '').trim();
  const updateVerifyError = String(v.updateVerifyError || '').trim();
  const updateVerified = v.updateVerified !== false;
  const ratingError = String(v.ratingError || '').trim();
  // A number here means the reader found our clock on this layout. Missing is
  // not 0:00, and a value from the opponent is worse than no value at all.
  const clockRead = typeof v.clock === 'number' && Number.isFinite(v.clock) && v.clock >= 0;
  const clock = clockRead
    ? `${Math.floor(v.clock / 60)}:${String(Math.floor(v.clock % 60)).padStart(2, '0')}`
    : 'not readable yet';
  // The class the clock peak selected. It names the published rating the engine
  // is anchored to, so a 30|0 game read as daily is visible here.
  const timeClass = clockRead && typeof v.ratingClass === 'string' ? v.ratingClass.trim() : '';
  const engine = /^engine offline/i.test(warn)
    ? 'Offline'
    : v.engineReady ? `Ready${v.engine ? ` · ${v.engine}` : ''}` : 'Starting';
  const checked = Number(v.updateAt) > 0
    ? formatAge(Math.max(0, Number(now) - Number(v.updateAt)))
    : 'Never';
  let missing = 'Nothing. The panel can read a board and a game.';
  if (!board) missing = 'Open a Chess.com game. The panel cannot see a board.';
  else if (!account) missing = 'Sign in to Chess.com to use your own rating. A public board still works.';
  else if (/^engine offline/i.test(warn)) missing = 'The engine is offline. Check that the local Stockfish file can load.';
  const lastError = warn || updateError || updateVerifyError || ratingError;
  const sessions = v.sessions && Array.isArray(v.sessions.sessions) ? v.sessions : null;
  const rows = [
    { label: 'Installed', value: version, state: 'ok' },
    { label: 'Newer release', value: !latest ? 'Not checked' : newer ? `Yes · ${latest}${updateVerified ? '' : ' · not verified'}` : `No · ${latest} is the latest`, state: !latest || newer ? 'warn' : 'ok' },
    { label: 'Engine', value: engine, state: engine === 'Offline' ? 'bad' : engine === 'Starting' ? 'warn' : 'ok' },
    { label: 'Browser', value: board ? `Connected · ${Number(v.ply)} moves read` : 'Not connected · no board', state: board ? 'ok' : 'warn' },
    { label: 'Move list', value: doctorMoveList(v.turnSource, v.moves), state: v.turnSource === 'moves' || v.turnSource === 'start' ? 'ok' : 'warn' },
    { label: 'Clock', value: timeClass ? `${clock} · ${timeClass}` : clock, state: clockRead ? 'ok' : 'warn' },
    { label: 'Account', value: account || 'Not signed in · board still works', state: account ? 'ok' : 'warn' },
    { label: 'storage', value: String(v.storage || 'not checked'), state: v.storage === 'writable' ? 'ok' : 'warn' },
    { label: 'Data needed', value: missing, state: missing.startsWith('Nothing') ? 'ok' : 'warn' },
    { label: 'Update check', value: checked, state: checked === 'Never' ? 'warn' : 'ok' },
    { label: 'Last error', value: lastError || 'None recorded', state: lastError ? 'warn' : 'ok' }
  ];
  // The row exists only when the panel hands over the archive; a test that
  // checks the other eight rows does not need a fake session list.
  if (sessions) {
    rows.splice(7, 0, {
      label: 'Sessions',
      value: sessions.count ? `${sessions.count} session${sessions.count === 1 ? '' : 's'} · last ${sessions.last.score}%` : 'No sessions yet',
      state: sessions.count ? 'ok' : 'warn'
    });
  }
  // The row exists only when the panel hands over the archive.
  const level = v.level && Array.isArray(v.level.rows) ? v.level : null;
  if (level) {
    rows.splice(rows.length - 1, 0, {
      label: 'Level check',
      value: level.games ? level.label : 'no rated games',
      state: level.games ? 'ok' : 'warn'
    });
  }
  // Same rule: the row exists only when the panel hands the archive over.
  const rivals = v.rivals && Array.isArray(v.rivals.rows) ? v.rivals : null;
  if (rivals) {
    rows.splice(rows.length - 1, 0, {
      label: 'Rivals',
      value: rivals.games ? rivals.label : 'no rated rivals',
      state: rivals.games ? 'ok' : 'warn'
    });
  }
  const conversion = v.conversion && Number.isFinite(v.conversion.leads) ? v.conversion : null;
  if (conversion) {
    rows.splice(rows.length - 1, 0, {
      label: 'Conversion',
      value: conversion.leads ? conversion.label : 'no winning lead yet',
      state: conversion.leads ? (conversion.blown ? 'warn' : 'ok') : 'warn'
    });
  }
  return rows;
}

// One line above the rows. It counts the states instead of making the reader
// scan eight rows; the rows still hold the exact answer.
function doctorSummary(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const count = (state) => list.filter((row) => row && row.state === state).length;
  const ok = count('ok');
  const warn = count('warn');
  const bad = count('bad');
  const state = bad ? 'bad' : warn ? 'warn' : 'ok';
  const text = bad
    ? `${bad} blocked · ${warn} need a look`
    : warn
      ? `${warn} need a look · ${ok} ready`
      : 'Setup ready';
  return { ok, warn, bad, state, text };
}

function reportHistoryKey(user) {
  const name = normalizeAccountName(user);
  return `${STORAGE_KEY}:games:${name || 'anonymous'}`;
}

function readReportHistory(user) {
  try {
    const raw = localStorage.getItem(reportHistoryKey(user));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && reportResult(item.result))
      .slice(-REPORT_HISTORY_LIMIT)
      .map((item) => ({
        result: reportResult(item.result),
        // The same read rule as `readReport`: an empty string, a boolean or a
        // list is a missing sample, not a zero. `Number('')` is 0, and a stored
        // night was painted as perfect in the averages.
        moves: reportPositive(item.moves, null),
        myAcpl: reportNumberOrNull(item.myAcpl),
        oppAcpl: reportNumberOrNull(item.oppAcpl),
        myPerf: reportNumberOrNull(item.myPerf),
        oppPerf: reportNumberOrNull(item.oppPerf),
        blunders: reportCount(item.blunders),
        rating: reportPositive(item.rating, null),
        oppRating: reportPositive(item.oppRating, null),
        delta: reportNumberOrNull(item.delta),
        samples: reportPositive(item.samples, 0),
        color: item.color === 'black' ? 'black' : item.color === 'white' ? 'white' : 'unknown',
        opening: reportLabel(item.opening, 'unknown', 24),
        line: reportLine(item.line),
        peakCp: reportPeakCp(item.peakCp),
        review: readReview(item.review),
        at: reportPositive(item.at, 0)
      }));
  } catch (error) {
    return [];
  }
}

// Blunder-free streak and the best reviewed games in the filter. A clean game
// is a reviewed game with zero blunders; unreviewed games are skipped instead
// of breaking or extending the run. Rows sort by accuracy (highest first),
// then fewest blunders, then fewest errors, then newest.
function reportBestGames(list, limit = 3) {
  const reviewed = reportGames(list).filter((item) => item.review && typeof item.review === 'object');
  let current = 0;
  let best = 0;
  let lastClean = null;
  const rows = [];
  for (const item of reviewed) {
    const review = item.review;
    const blunders = reportCount(review.blunder) ?? 0;
    const errors = reportCount(review.errors) ?? 0;
    const accuracy = typeof review.accuracy === 'number' && Number.isFinite(review.accuracy)
      ? review.accuracy
      : null;
    if (blunders === 0) {
      current += 1;
      if (current > best) best = current;
      lastClean = {
        opening: reportLabel(item.opening, 'unknown', 24),
        result: item.result,
        accuracy,
        at: reportPositive(item.at, 0)
      };
    } else {
      current = 0;
    }
    rows.push({
      result: item.result,
      color: item.color === 'black' ? 'black' : item.color === 'white' ? 'white' : 'unknown',
      opening: reportLabel(item.opening, 'unknown', 24),
      accuracy,
      errors,
      blunders,
      at: reportPositive(item.at, 0)
    });
  }
  const acc = (row) => (row.accuracy === null ? -1 : row.accuracy);
  rows.sort((a, b) => acc(b) - acc(a)
    || a.blunders - b.blunders
    || a.errors - b.errors
    || b.at - a.at);
  const cap = Number.isFinite(Number(limit)) ? Math.max(1, Math.trunc(Number(limit))) : 3;
  return {
    games: reviewed.length,
    current,
    best,
    lastClean,
    rows: rows.slice(0, cap),
    label: reviewed.length
      ? `clean run ${current} · best ${best}`
      : 'no reviewed games yet'
  };
}

// Next study actions from the player's own games only. Each rule needs a real
// sample: an opening leak needs two games, a repeated pattern two games, a
// weak phase two errors and time trouble at least three graded moves under
// 30 s. Fewer than that is not a plan and the card says so.
function reportStudyPlan(list, limit = 3) {
  const games = reportGames(list);
  const reviewed = games.filter((item) => item.review && typeof item.review === 'object');
  const items = [];
  const leaks = reportOpeningLeaks(list);
  if (leaks.length) {
    const row = leaks[0];
    items.push({
      key: `opening:${row.opening}`,
      title: `review ${row.opening}`,
      detail: `${row.losses} loss${row.losses === 1 ? '' : 'es'} in ${row.games} games (${row.lossRate}%) · ${row.advice}`,
      opening: row.opening,
      weight: 100 + row.losses * 10
    });
  }
  const pattern = reportCostlyPattern(list);
  if (pattern && pattern.games >= 2) {
    items.push({
      key: `pattern:${pattern.key}`,
      title: `drill ${pattern.label}`,
      detail: `${pattern.lost} cp lost across ${pattern.games} games · ${pattern.errors} error${pattern.errors === 1 ? '' : 's'}`,
      weight: 90 + pattern.games
    });
  }
  const phases = reportPhases(list);
  if (phases.worst && phases.worst.errors >= 2) {
    items.push({
      key: `phase:${phases.worst.key}`,
      title: `steady the ${phases.worst.label}`,
      detail: `${phases.worst.share ?? 0}% of the loss · ${phases.worst.errors} errors in ${phases.games} reviewed game${phases.games === 1 ? '' : 's'}`,
      weight: 60 + phases.worst.errors * 5
    });
  }
  const time = reportTimePressure(list);
  if (time.under30.moves >= 3 && time.under30.errors > 0) {
    items.push({
      key: 'time:under30',
      title: 'protect the clock under 30 s',
      detail: `${time.under30.accuracy === null ? '–' : `${time.under30.accuracy}%`} accuracy · ${time.under30.errors} error${time.under30.errors === 1 ? '' : 's'} in ${time.under30.moves} moves`,
      weight: 70 + time.under30.errors * 5
    });
  }
  items.sort((a, b) => b.weight - a.weight || a.key.localeCompare(b.key));
  const cap = Number.isFinite(Number(limit)) ? Math.max(1, Math.trunc(Number(limit))) : 3;
  const out = items.slice(0, cap);
  return {
    games: games.length,
    reviewed: reviewed.length,
    items: out,
    label: out.length
      ? `${out.length} from ${reviewed.length} reviewed`
      : reviewed.length ? 'no repeated leak yet' : 'no reviewed games yet',
    detail: reviewed.length
      ? `${reviewed.length} reviewed game${reviewed.length === 1 ? '' : 's'} in this filter.`
      : 'Finish a game with graded moves to build a study plan.'
  };
}

// Spaced drills: the study plan names today's leaks; this queue turns them
// into a small SRS list persisted per account. A finished drill moves through
// 1, 3, 7, 14 and 30 days; "again" sends it back to today. It never invents
// a drill without the same real samples the plan already requires.
const DRILL_DAY_MS = 24 * 60 * 60 * 1000;
const DRILL_INTERVALS = [1, 3, 7, 14, 30];
const DRILL_STATE_LIMIT = 100;

function drillStateKey(user) {
  const name = normalizeAccountName(user);
  return `${STORAGE_KEY}:drills:${name || 'anonymous'}`;
}

function cleanDrillEntry(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const box = Number(value.box);
  const due = Number(value.due);
  const reps = Number(value.reps);
  const lapses = Number(value.lapses);
  if (![box, due, reps, lapses].some((n) => Number.isFinite(n))) return null;
  return {
    box: Number.isFinite(box) ? Math.max(0, Math.min(DRILL_INTERVALS.length, Math.trunc(box))) : 0,
    due: Number.isFinite(due) && due > 0 ? Math.trunc(due) : 0,
    reps: Number.isFinite(reps) && reps > 0 ? Math.min(9999, Math.trunc(reps)) : 0,
    lapses: Number.isFinite(lapses) && lapses > 0 ? Math.min(9999, Math.trunc(lapses)) : 0
  };
}

function cleanDrillState(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return {};
  const out = {};
  let count = 0;
  for (const key of Object.keys(state)) {
    if (count >= DRILL_STATE_LIMIT) break;
    if (!key || key.length > 80 || key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    const entry = cleanDrillEntry(state[key]);
    if (!entry) continue;
    out[key] = entry;
    count += 1;
  }
  return out;
}

function readDrillState(user) {
  try {
    const raw = localStorage.getItem(drillStateKey(user));
    if (!raw) return {};
    return cleanDrillState(JSON.parse(raw));
  } catch (error) {
    return {};
  }
}

function saveDrillState(user, state) {
  try {
    const clean = cleanDrillState(state);
    if (!Object.keys(clean).length) localStorage.removeItem(drillStateKey(user));
    else localStorage.setItem(drillStateKey(user), JSON.stringify(clean));
  } catch (error) {
    /* storage blocked: the queue still shows, without persistence */
  }
}

// Per-account history of done and again marks: at most the newest 200 rows so a
// long year of drills cannot fill the origin's storage quota.
const DRILL_LOG_LIMIT = 200;

function drillLogKey(user) {
  const name = normalizeAccountName(user);
  return `${STORAGE_KEY}:drill-log:${name || 'anonymous'}`;
}

function cleanDrillLog(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const action = item.action === 'done' || item.action === 'again' ? item.action : null;
    const key = typeof item.key === 'string' ? item.key.trim() : '';
    const at = Number(item.at);
    if (!action || !key || key.length > 80 || !Number.isFinite(at) || at <= 0) continue;
    out.push({ key, action, at: Math.trunc(at) });
  }
  return out.slice(-DRILL_LOG_LIMIT);
}

function readDrillLog(user) {
  try {
    const raw = localStorage.getItem(drillLogKey(user));
    if (!raw) return [];
    return cleanDrillLog(JSON.parse(raw));
  } catch (error) {
    return [];
  }
}

function saveDrillLog(user, list) {
  try {
    const clean = cleanDrillLog(list);
    if (!clean.length) localStorage.removeItem(drillLogKey(user));
    else localStorage.setItem(drillLogKey(user), JSON.stringify(clean));
  } catch (error) {
    /* storage blocked: the queue still shows, without history */
  }
}

// One queue action: the new state plus the new log, as an append of the
// mark's own action with its timestamp. Existing rows stay untouched.
function drillMarkWithLog(state, log, key, action, now = Date.now()) {
  const next = drillMark(state, key, action, now);
  const prev = cleanDrillLog(log);
  if (typeof key !== 'string' || !key || next[key] === undefined) return { state: next, log: prev };
  if (JSON.stringify(next) === JSON.stringify(cleanDrillState(state))) return { state: next, log: prev };
  const at = Number.isFinite(Number(now)) && Number(now) > 0 ? Math.trunc(Number(now)) : Date.now();
  return {
    state: next,
    log: cleanDrillLog(prev.concat([{
      key,
      action: action === 'again' ? 'again' : 'done',
      at
    }]))
  };
}

// Advance or reset one drill without mutating the stored state.
function drillMark(state, key, action, now = Date.now()) {
  const next = Object.assign({}, cleanDrillState(state));
  if (typeof key !== 'string' || !key) return next;
  const at = Number.isFinite(Number(now)) && Number(now) > 0 ? Math.trunc(Number(now)) : Date.now();
  const prev = next[key] || { box: 0, due: 0, reps: 0, lapses: 0 };
  if (action === 'again') {
    next[key] = { box: 0, due: at, reps: prev.reps, lapses: prev.lapses + 1 };
  } else {
    const box = Math.min(DRILL_INTERVALS.length, prev.box + 1);
    const days = DRILL_INTERVALS[box - 1];
    next[key] = { box, due: at + days * DRILL_DAY_MS, reps: prev.reps + 1, lapses: prev.lapses };
  }
  return next;
}

function reportDrillQueue(list, state = {}, now = Date.now(), planIn = null) {
  const plan = planIn || reportStudyPlan(list, 10);
  const saved = cleanDrillState(state);
  const at = Number.isFinite(Number(now)) && Number(now) > 0 ? Math.trunc(Number(now)) : Date.now();
  const cards = plan.items.map((item) => {
    const prev = Object.prototype.hasOwnProperty.call(saved, item.key) ? saved[item.key] : null;
    const box = prev ? prev.box : 0;
    const due = prev && prev.due > 0 ? prev.due : at;
    const status = due <= at ? 'due' : 'scheduled';
    const days = Math.max(1, Math.ceil((due - at) / DRILL_DAY_MS));
    return {
      key: item.key,
      title: item.title,
      detail: item.detail,
      opening: item.opening || '',
      weight: Number(item.weight) || 0,
      box,
      due,
      reps: prev ? prev.reps : 0,
      lapses: prev ? prev.lapses : 0,
      status,
      dueLabel: status === 'due' ? 'due now' : `in ${days}d`
    };
  });
  cards.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'due' ? -1 : 1;
    if (a.status === 'due') return b.weight - a.weight || a.key.localeCompare(b.key);
    return a.due - b.due || b.weight - a.weight || a.key.localeCompare(b.key);
  });
  const due = cards.filter((card) => card.status === 'due').length;
  const scheduled = cards.length - due;
  return {
    cards,
    due,
    scheduled,
    total: cards.length,
    label: cards.length ? `${due} due · ${scheduled} scheduled` : 'no drills yet',
    detail: cards.length
      ? `${cards.length} drill${cards.length === 1 ? '' : 's'} from this filter. done advances 1, 3, 7, 14 and 30 days; again resets to today.`
      : plan.detail
  };
}

// Seven-day review forecast counted from the queue's own due dates: bucket 0
// is everything already due today, then one bucket per local day ahead. A
// drill due further out than a week is not in any bucket; the window total
// counts every bucket and the week total is buckets 1 to 7.
function reportDrillForecast(queue, now = Date.now()) {
  const cards = queue && Array.isArray(queue.cards) ? queue.cards : [];
  const at = Number.isFinite(Number(now)) && Number(now) > 0 ? Math.trunc(Number(now)) : Date.now();
  const days = new Array(8).fill(0);
  let late = 0;
  for (const card of cards) {
    const due = Number(card && card.due);
    if (!Number.isFinite(due) || due <= 0 || due > at + 7 * DRILL_DAY_MS) continue;
    if (due <= at) { days[0] += 1; if (due < at) late += 1; continue; }
    // Same day count the queue row shows: a drill marked done a moment ago is
    // due in 1d, not today just because a few milliseconds have passed.
    const offset = Math.min(7, Math.round((due - at) / DRILL_DAY_MS));
    days[offset] += 1;
  }
  const week = days.slice(1).reduce((sum, n) => sum + n, 0);
  const peak = Math.min(7, days.reduce((best, n, i) => (n > days[best] ? i : best), 0));
  return {
    days,
    due: days[0],
    week,
    total: days.reduce((sum, n) => sum + n, 0),
    late,
    peak,
    label: cards.length ? `${days[0]} due · ${week} this week` : '–'
  };
}

// The queue as a plain-text checklist: the due-first order the card shows, an
// empty box per line and the box and due date at the end. Nothing that is not
// in the queue is written, so an empty queue returns an empty string.
function drillQueueText(queue) {
  const cards = queue && Array.isArray(queue.cards) ? queue.cards : [];
  if (!cards.length) return '';
  const title = queue && typeof queue.label === 'string' && queue.label ? queue.label : '';
  const lines = [title ? `Drill queue: ${title}` : 'Drill queue'];
  for (const card of cards) {
    lines.push(`[ ] ${card.title} · ${card.dueLabel} · box ${card.box}/${DRILL_INTERVALS.length}`);
  }
  return lines.join('\n');
}

// Retry puzzles: the flagged moves of your own games come back as small
// puzzles. Each one keeps the position before the move, the move played and
// the best move; a row without them cannot be replayed and stays out. The
// schedule is the drill queue's: done advances 1, 3, 7, 14 and 30 days and
// show answer resets the puzzle to due now.
const RETRY_PUZZLE_LIMIT = 20;

function reportRetryPuzzles(list, limit = RETRY_PUZZLE_LIMIT) {
  const rows = [];
  const seen = new Set();
  for (const item of reportGames(list)) {
    const review = item.review;
    if (!review || typeof review !== 'object' || !Array.isArray(review.flagged)) continue;
    const mine = item.color === 'white' ? 'w' : item.color === 'black' ? 'b' : '';
    if (!mine) continue;
    const opening = reportLabel(item.opening, 'unknown', 24);
    const at = reportPositive(item.at, 0);
    for (const f of review.flagged) {
      if (!f || typeof f !== 'object' || f.side !== mine) continue;
      const loss = reportCount(f.loss);
      if (loss === null) continue;
      const fen = fenText(f.fen);
      const uci = uciMoveText(f.uci);
      const bestUci = uciMoveText(f.bestUci);
      if (!fen || !uci || !bestUci || uci === bestUci) continue;
      const ply = reportPositive(f.ply, 0);
      const san = reportLabel(f.san, '', 12);
      const id = `${at}:${ply}:${san}:${loss}`;
      if (seen.has(id)) continue;
      seen.add(id);
      rows.push({
        id,
        at,
        opening,
        ply,
        side: f.side,
        san,
        label: ['inaccuracy', 'mistake', 'blunder'].includes(f.label) ? f.label : 'error',
        loss,
        best: reportLabel(f.best, '', 12),
        why: reportLabel(f.why, '', 60),
        fen,
        uci,
        bestUci
      });
    }
  }
  rows.sort((a, b) => b.loss - a.loss || b.at - a.at || a.ply - b.ply || a.san.localeCompare(b.san));
  const cap = Number.isFinite(Number(limit)) ? Math.max(1, Math.trunc(Number(limit))) : RETRY_PUZZLE_LIMIT;
  return rows.slice(0, cap);
}

function drillStateKeyFor(user, kind) {
  const name = normalizeAccountName(user);
  return `${STORAGE_KEY}:${kind}:${name || 'anonymous'}`;
}

function retryStateKey(user) {
  return drillStateKeyFor(user, 'retry');
}

function threatStateKey(user) {
  return drillStateKeyFor(user, 'threat');
}

function readDrillStateKey(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    return cleanDrillState(JSON.parse(raw));
  } catch (error) {
    return {};
  }
}

function saveDrillStateKey(key, state) {
  try {
    const clean = cleanDrillState(state);
    if (!Object.keys(clean).length) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(clean));
  } catch (error) {
    /* storage blocked: the card still works, without persistence */
  }
}

function readRetryState(user) {
  return readDrillStateKey(retryStateKey(user));
}

function saveRetryState(user, state) {
  saveDrillStateKey(retryStateKey(user), state);
}

function readThreatState(user) {
  return readDrillStateKey(threatStateKey(user));
}

function saveThreatState(user, state) {
  saveDrillStateKey(threatStateKey(user), state);
}

function safeStateKey(user) {
  return drillStateKeyFor(user, 'safe');
}

function readSafeState(user) {
  return readDrillStateKey(safeStateKey(user));
}

function saveSafeState(user, state) {
  saveDrillStateKey(safeStateKey(user), state);
}

function bookStateKey(user) {
  return drillStateKeyFor(user, 'book');
}

function readBookState(user) {
  return readDrillStateKey(bookStateKey(user));
}

function saveBookState(user, state) {
  saveDrillStateKey(bookStateKey(user), state);
}

function reportRetryQueue(puzzles, state = {}, now = Date.now()) {
  const list = Array.isArray(puzzles) ? puzzles : [];
  const saved = cleanDrillState(state);
  const at = Number.isFinite(Number(now)) && Number(now) > 0 ? Math.trunc(Number(now)) : Date.now();
  const cards = list.map((p) => {
    const prev = Object.prototype.hasOwnProperty.call(saved, p.id) ? saved[p.id] : null;
    const box = prev ? prev.box : 0;
    const due = prev && prev.due > 0 ? prev.due : at;
    const status = due <= at ? 'due' : 'scheduled';
    const days = Math.max(1, Math.ceil((due - at) / DRILL_DAY_MS));
    return {
      ...p,
      box,
      due,
      reps: prev ? prev.reps : 0,
      lapses: prev ? prev.lapses : 0,
      status,
      dueLabel: status === 'due' ? 'due now' : `in ${days}d`
    };
  });
  cards.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'due' ? -1 : 1;
    if (a.status === 'due') return b.loss - a.loss || b.at - a.at || a.ply - b.ply;
    return a.due - b.due || b.loss - a.loss;
  });
  const due = cards.filter((card) => card.status === 'due').length;
  const scheduled = cards.length - due;
  return {
    cards,
    due,
    scheduled,
    total: cards.length,
    label: cards.length ? `${due} due · ${scheduled} scheduled` : 'no puzzles yet',
    detail: cards.length
      ? `${cards.length} puzzle${cards.length === 1 ? '' : 's'} from your own flagged moves. Solve one to advance 1, 3, 7, 14 and 30 days; show answer resets it to due now.`
      : 'Finish a reviewed game with a flagged move to build retry puzzles.'
  };
}

// Threat check positions: the same flagged moves as the retry puzzles, with
// the threat the opponent had in that position. A position where you are in
// check is not a last-look position and stays out.
function reportThreatPuzzles(list, limit = RETRY_PUZZLE_LIMIT) {
  const out = [];
  for (const p of reportRetryPuzzles(list, limit)) {
    const threat = threatCheck(p.fen, p.side);
    if (!threat || threat.kind === 'check') continue;
    out.push({ ...p, threat });
  }
  return out;
}

function reportThreatQueue(puzzles, state = {}, now = Date.now()) {
  const q = reportRetryQueue(puzzles, state, now);
  const count = q.total;
  return {
    ...q,
    label: count ? q.label : 'no checks yet',
    detail: count
      ? `${count} position${count === 1 ? '' : 's'} from your own flagged moves. Find the threat before you move; solve one to advance 1, 3, 7, 14 and 30 days; show answer resets it to due now.`
      : 'Finish a reviewed game with a flagged move to build threat checks.'
  };
}

// Blunder check questions: one move from a reviewed game sits on the board
// before it was played and the question is safe or blunder. The played move
// of a flagged blunder makes the blunder question; the best move of a flagged
// row makes the safe question. Both kinds are mixed and a hash of the id
// keeps the two questions of one position apart in the queue.
const SAFE_PUZZLE_LIMIT = 20;

function safeQuestionOrder(id) {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

function reportSafePuzzles(list, limit = SAFE_PUZZLE_LIMIT) {
  const blunders = [];
  const safes = [];
  const seen = new Set();
  for (const item of reportGames(list)) {
    const review = item.review;
    if (!review || typeof review !== 'object' || !Array.isArray(review.flagged)) continue;
    const mine = item.color === 'white' ? 'w' : item.color === 'black' ? 'b' : '';
    if (!mine) continue;
    const opening = reportLabel(item.opening, 'unknown', 24);
    const at = reportPositive(item.at, 0);
    for (const f of review.flagged) {
      if (!f || typeof f !== 'object' || f.side !== mine) continue;
      const loss = reportCount(f.loss);
      if (loss === null) continue;
      const fen = fenText(f.fen);
      const uci = uciMoveText(f.uci);
      const bestUci = uciMoveText(f.bestUci);
      if (!fen || !uci || !bestUci || uci === bestUci) continue;
      const ply = reportPositive(f.ply, 0);
      const san = reportLabel(f.san, '', 12);
      const best = reportLabel(f.best, '', 12);
      const why = reportLabel(f.why, '', 60);
      const label = ['inaccuracy', 'mistake', 'blunder'].includes(f.label) ? f.label : 'error';
      const base = `${at}:${ply}:${san}:${loss}`;
      const row = { at, opening, ply, side: f.side, san, label, loss, best, why, fen, uci, bestUci };
      if (label === 'blunder') {
        const id = `${base}:b`;
        if (!seen.has(id)) {
          seen.add(id);
          blunders.push({ ...row, id, kind: 'blunder', move: san, moveUci: uci, note: why || `lost ${loss} cp` });
        }
      }
      if (best) {
        const id = `${base}:s`;
        if (!seen.has(id)) {
          seen.add(id);
          safes.push({ ...row, id, kind: 'safe', move: best, moveUci: bestUci, note: explainBestMove(fen, bestUci) || 'the best move here' });
        }
      }
    }
  }
  const byLoss = (a, b) => b.loss - a.loss || b.at - a.at || a.ply - b.ply || a.san.localeCompare(b.san);
  blunders.sort(byLoss);
  safes.sort(byLoss);
  const cap = Number.isFinite(Number(limit)) ? Math.max(1, Math.trunc(Number(limit))) : SAFE_PUZZLE_LIMIT;
  const picked = [];
  const used = new Set();
  const take = (from, count) => {
    let n = 0;
    for (const p of from) {
      if (picked.length >= cap || n >= count) break;
      if (used.has(p.id)) continue;
      used.add(p.id);
      picked.push(p);
      n += 1;
    }
  };
  const half = Math.ceil(cap / 2);
  take(blunders, half);
  take(safes, cap - half);
  take(blunders, cap);
  take(safes, cap);
  picked.sort((a, b) => safeQuestionOrder(a.id) - safeQuestionOrder(b.id));
  return picked;
}

function reportSafeQueue(puzzles, state = {}, now = Date.now()) {
  const list = Array.isArray(puzzles) ? puzzles : [];
  const saved = cleanDrillState(state);
  const at = Number.isFinite(Number(now)) && Number(now) > 0 ? Math.trunc(Number(now)) : Date.now();
  const cards = list.map((p) => {
    const prev = Object.prototype.hasOwnProperty.call(saved, p.id) ? saved[p.id] : null;
    const box = prev ? prev.box : 0;
    const due = prev && prev.due > 0 ? prev.due : at;
    const status = due <= at ? 'due' : 'scheduled';
    const days = Math.max(1, Math.ceil((due - at) / DRILL_DAY_MS));
    return {
      ...p,
      box,
      due,
      reps: prev ? prev.reps : 0,
      lapses: prev ? prev.lapses : 0,
      status,
      dueLabel: status === 'due' ? 'due now' : `in ${days}d`,
      order: safeQuestionOrder(p.id)
    };
  });
  cards.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'due' ? -1 : 1;
    if (a.status === 'due') return a.order - b.order;
    return a.due - b.due || a.order - b.order;
  });
  const due = cards.filter((card) => card.status === 'due').length;
  const scheduled = cards.length - due;
  return {
    cards,
    due,
    scheduled,
    total: cards.length,
    label: cards.length ? `${due} due · ${scheduled} scheduled` : 'no questions yet',
    detail: cards.length
      ? `${cards.length} one-move check${cards.length === 1 ? '' : 's'} from your own blunders and best moves. Answer one to advance 1, 3, 7, 14 and 30 days; show answer resets it to due now.`
      : 'Finish a reviewed game with a flagged blunder to build safe or blunder checks.'
  };
}

// Book check: the opening moves the account played in its own stored lines.
// Each position before the account's move is one question; the most played
// move is the answer and the other moves of the archive fill the options
// first. A position with fewer than two options is a forced move and stays
// out. A line that does not replay from the start position stops there.
const BOOK_PUZZLE_LIMIT = 20;
const BOOK_PUZZLE_PLIES = 8;

function reportBookPuzzles(list, limit = BOOK_PUZZLE_LIMIT) {
  const positions = new Map();
  let index = 0;
  for (const item of reportGames(list)) {
    index += 1;
    const line = reportLine(item.line);
    if (!line) continue;
    const mine = item.color === 'white' ? 'w' : item.color === 'black' ? 'b' : '';
    if (!mine) continue;
    const opening = reportLabel(item.opening, 'unknown', 24);
    const at = reportPositive(item.at, 0);
    let state = Chess.parseFen(Chess.START_FEN);
    for (let i = 0; i < line.length && i < BOOK_PUZZLE_PLIES; i += 1) {
      const san = line[i];
      const move = Chess.matchSanMove(state, san);
      if (!move) break;
      if (state.turn === mine) {
        const fen = Chess.buildFen(state);
        let entry = positions.get(fen);
        if (!entry) {
          entry = { fen, side: state.turn, ply: i + 1, opening, at, games: 0, answers: new Map(), seen: new Set() };
          positions.set(fen, entry);
        }
        if (!entry.seen.has(index)) {
          entry.seen.add(index);
          entry.games += 1;
        }
        const uci = Chess.moveToUci(move);
        const prev = entry.answers.get(uci);
        if (prev) prev.count += 1;
        else entry.answers.set(uci, { san, count: 1, uci });
        if (at >= entry.at) {
          entry.at = at;
          entry.opening = opening;
        }
      }
      state = move.nextState;
    }
  }
  const questions = [];
  for (const entry of positions.values()) {
    const answers = [...entry.answers.values()].sort((a, b) => b.count - a.count || a.san.localeCompare(b.san));
    const answer = answers[0];
    const options = answers.map((row) => ({ san: row.san, uci: row.uci }));
    if (options.length < 3) {
      const state = Chess.parseFen(entry.fen);
      const legal = Chess.generateLegalMoves(state);
      const fillers = legal
        .map((move) => ({ san: Chess.formatMoveSan(state, legal, move), uci: Chess.moveToUci(move) }))
        .filter((row) => !options.some((option) => option.uci === row.uci))
        .sort((a, b) => a.san.localeCompare(b.san));
      for (const filler of fillers) {
        if (options.length >= 3) break;
        options.push(filler);
      }
    }
    if (options.length < 2) continue;
    const id = `b${safeQuestionOrder(`${entry.fen}|${answer.san}`)}`;
    options.sort((a, b) => safeQuestionOrder(`${id}:${a.san}`) - safeQuestionOrder(`${id}:${b.san}`));
    questions.push({
      id,
      fen: entry.fen,
      side: entry.side,
      ply: entry.ply,
      answer: answer.san,
      answerUci: answer.uci,
      options,
      opening: entry.opening,
      games: entry.games,
      at: entry.at
    });
  }
  questions.sort((a, b) => b.games - a.games || b.at - a.at || a.id.localeCompare(b.id));
  const cap = Number.isFinite(Number(limit)) ? Math.max(1, Math.trunc(Number(limit))) : BOOK_PUZZLE_LIMIT;
  return questions.slice(0, cap);
}

function reportBookQueue(puzzles, state = {}, now = Date.now()) {
  const list = Array.isArray(puzzles) ? puzzles : [];
  const saved = cleanDrillState(state);
  const at = Number.isFinite(Number(now)) && Number(now) > 0 ? Math.trunc(Number(now)) : Date.now();
  const cards = list.map((p) => {
    const prev = Object.prototype.hasOwnProperty.call(saved, p.id) ? saved[p.id] : null;
    const box = prev ? prev.box : 0;
    const due = prev && prev.due > 0 ? prev.due : at;
    const status = due <= at ? 'due' : 'scheduled';
    const days = Math.max(1, Math.ceil((due - at) / DRILL_DAY_MS));
    return {
      ...p,
      box,
      due,
      reps: prev ? prev.reps : 0,
      lapses: prev ? prev.lapses : 0,
      status,
      dueLabel: status === 'due' ? 'due now' : `in ${days}d`,
      order: safeQuestionOrder(p.id)
    };
  });
  cards.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'due' ? -1 : 1;
    if (a.status === 'due') return a.order - b.order;
    return a.due - b.due || a.order - b.order;
  });
  const due = cards.filter((card) => card.status === 'due').length;
  const scheduled = cards.length - due;
  return {
    cards,
    due,
    scheduled,
    total: cards.length,
    label: cards.length ? `${due} due · ${scheduled} scheduled` : 'no questions yet',
    detail: cards.length
      ? `${cards.length} opening move${cards.length === 1 ? '' : 's'} from your own lines. Answer one to advance 1, 3, 7, 14 and 30 days; show answer resets it to due now.`
      : 'Finish a game with a stored opening line to build book checks.'
  };
}

// The board of a retry puzzle as 64 cells in reading order: square, piece
// letter (empty string for a free square) and square colour. Flipped puts
// black at the bottom, the way the flagged side saw the board.
function retryBoardCells(fen, flipped = false) {
  const placement = String(fen || '').trim().split(/\s+/)[0] || '';
  const rows = placement.split('/');
  if (rows.length !== 8) return [];
  const grid = [];
  for (const row of rows) {
    const cells = [];
    for (const ch of row) {
      if (ch >= '1' && ch <= '8') {
        for (let i = 0; i < Number(ch); i += 1) cells.push('');
      } else if ('PNBRQKpnbrqk'.includes(ch)) {
        cells.push(ch);
      } else {
        return [];
      }
    }
    if (cells.length !== 8) return [];
    grid.push(cells);
  }
  const out = [];
  for (let r = 0; r < 8; r += 1) {
    for (let f = 0; f < 8; f += 1) {
      const rank = 7 - r;
      out.push({
        square: 'abcdefgh'[f] + (rank + 1),
        piece: grid[r][f],
        light: (f + rank) % 2 === 1
      });
    }
  }
  return flipped ? out.reverse() : out;
}

const TIME_CLASSES = ['bullet', 'blitz', 'rapid', 'daily'];

function reportTimeClass(value) {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return TIME_CLASSES.includes(text) ? text : null;
}

// One row per time class, filled only by games that stored one. A game stored
// before the field existed is not a sample: guessing from a missing clock would
// invent a bullet game out of a rapid one.
function reportTimeControls(list) {
  const rows = TIME_CLASSES.map((key) => ({
    key, label: key[0].toUpperCase() + key.slice(1), games: 0, wins: 0, draws: 0, losses: 0, score: 0, accuracy: null, acpl: null
  }));
  const byKey = new Map(rows.map((row) => [row.key, row]));
  const acc = new Map();
  const acpl = new Map();
  for (const item of reportGames(list)) {
    const cls = reportTimeClass(item.timeClass);
    if (!cls) continue;
    const row = byKey.get(cls);
    row.games += 1;
    if (item.result === 'win') row.wins += 1;
    else if (item.result === 'draw') row.draws += 1;
    else row.losses += 1;
    if (item.review && typeof item.review.accuracy === 'number' && Number.isFinite(item.review.accuracy)) {
      if (!acc.has(cls)) acc.set(cls, []);
      acc.get(cls).push(item.review.accuracy);
    }
    if (typeof item.myAcpl === 'number' && Number.isFinite(item.myAcpl)) {
      if (!acpl.has(cls)) acpl.set(cls, []);
      acpl.get(cls).push(item.myAcpl);
    }
  }
  for (const row of rows) {
    row.score = row.games ? Math.round(((row.wins + row.draws * 0.5) / row.games) * 100) : 0;
    const a = acc.get(row.key) || [];
    row.accuracy = a.length ? Math.round(meanOf(a) * 10) / 10 : null;
    const c = acpl.get(row.key) || [];
    row.acpl = c.length ? Math.round(meanOf(c)) : null;
  }
  const played = rows.filter((row) => row.games > 0);
  const best = played.slice().sort((a, b) => b.score - a.score || b.games - a.games
    || TIME_CLASSES.indexOf(a.key) - TIME_CLASSES.indexOf(b.key))[0] || null;
  return {
    games: played.reduce((total, row) => total + row.games, 0),
    rows,
    best,
    label: best ? `best ${best.key} · ${best.score}%` : 'no time class saved',
    detail: best
      ? `${best.games} game${best.games === 1 ? '' : 's'} in ${best.key} scored ${best.score}%${best.accuracy === null ? '' : `, ${best.accuracy}% accuracy`}.`
      : 'New games save the time class from the clock. Old games stay out instead of being guessed.'
  };
}

// Personal records from the games in the filter. A missing rating, ACPL or
// review is skipped, never a zero; a draw counts as half a point nowhere here,
// because these are runs and single-game marks.
function reportRecords(list) {
  const games = reportGames(list);
  let winRun = 0;
  let winStreak = 0;
  let unbeatenRun = 0;
  let unbeatenStreak = 0;
  let bestAcpl = null;
  let bestAccuracy = null;
  let upset = null;
  const byColor = {
    white: { games: 0, wins: 0, percent: null },
    black: { games: 0, wins: 0, percent: null }
  };
  // Head-to-head by side: win rate split by whether the opponent's saved
  // rating was above or below the account's rating. Both ratings must be on
  // the report; ties are skipped, and a draw counts as half a point.
  const bySide = {
    stronger: { games: 0, wins: 0, draws: 0, losses: 0, score: 0 },
    weaker: { games: 0, wins: 0, draws: 0, losses: 0, score: 0 }
  };
  const days = new Map();
  for (const item of games) {
    const opp = reportNumberOrNull(item.oppRating);
    const mine = reportNumberOrNull(item.rating);
    if (opp !== null && mine !== null && opp > 0 && mine > 0 && opp !== mine) {
      const bucket = bySide[opp > mine ? 'stronger' : 'weaker'];
      bucket.games += 1;
      if (item.result === 'win') bucket.wins += 1;
      else if (item.result === 'draw') bucket.draws += 1;
      else bucket.losses += 1;
    }
    // Win rate by side: only games with a known color count. A side with no
    // game stays null instead of a made-up 0%.
    if (item.color === 'white' || item.color === 'black') {
      const row = byColor[item.color];
      row.games += 1;
      if (item.result === 'win') row.wins += 1;
    }
    // Biggest upset: the win against the highest-rated opponent relative to the
    // account's own rating. Both ratings must be on the report; a game with
    // only one is not a sample. Ties keep the earlier win.
    if (item.result === 'win') {
      const opp = reportNumberOrNull(item.oppRating);
      const mine = reportNumberOrNull(item.rating);
      if (opp !== null && mine !== null && opp > 0 && mine > 0) {
        const diff = opp - mine;
        if (upset === null || diff > upset.diff) {
          upset = { diff, opp, mine, opening: reportLabel(item.opening, 'unknown', 24) };
        }
      }
    }
    if (item.result === 'win') {
      winRun += 1;
      if (winRun > winStreak) winStreak = winRun;
    } else {
      winRun = 0;
    }
    if (item.result === 'win' || item.result === 'draw') {
      unbeatenRun += 1;
      if (unbeatenRun > unbeatenStreak) unbeatenStreak = unbeatenRun;
    } else {
      unbeatenRun = 0;
    }
    if (typeof item.myAcpl === 'number' && Number.isFinite(item.myAcpl)
      && (bestAcpl === null || item.myAcpl < bestAcpl.acpl)) {
      bestAcpl = { acpl: Math.round(item.myAcpl), opening: reportLabel(item.opening, 'unknown', 24), result: item.result };
    }
    if (item.review && typeof item.review.accuracy === 'number' && Number.isFinite(item.review.accuracy)
      && (bestAccuracy === null || item.review.accuracy > bestAccuracy.accuracy)) {
      bestAccuracy = { accuracy: item.review.accuracy, opening: reportLabel(item.opening, 'unknown', 24), result: item.result };
    }
    const at = Number(item.at);
    if (Number.isFinite(at) && at > 0) {
      const d = new Date(at);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const row = days.get(key) || { date: key, games: 0, wins: 0 };
      row.games += 1;
      if (item.result === 'win') row.wins += 1;
      days.set(key, row);
    }
  }
  const bestDay = [...days.values()].filter((row) => row.wins > 0)
    .sort((a, b) => b.wins - a.wins || b.games - a.games || b.date.localeCompare(a.date))[0] || null;
  for (const row of [byColor.white, byColor.black]) {
    row.percent = row.games ? Math.round((row.wins / row.games) * 100) : null;
  }
  for (const bucket of [bySide.stronger, bySide.weaker]) {
    bucket.score = bucket.games ? Math.round(((bucket.wins + bucket.draws * 0.5) / bucket.games) * 100) : null;
  }
  const label = games.length
    ? `win streak ${winStreak} · unbeaten ${unbeatenStreak}`
    : 'no games yet';
  return {
    games: games.length,
    winStreak,
    unbeatenStreak,
    bestAcpl,
    bestAccuracy,
    bestDay,
    upset,
    byColor,
    bySide,
    label,
    detail: games.length
      ? `${games.length} game${games.length === 1 ? '' : 's'} in this filter.`
      : 'Finish a game to start the record book.'
  };
}

// One compact JSON copy of the Stats view for the current filter. It carries
// the same numbers the cards show; missing samples stay null, never zero.
function statsJson(list, meta = {}) {
  const games = reportGames(list);
  const filter = meta && typeof meta === 'object' ? meta : {};
  const clean = (value) => JSON.parse(JSON.stringify(value ?? null));
  return JSON.stringify({
    schema: 'chess-wraith-stats',
    version: 1,
    generated_at: new Date().toISOString(),
    filter: {
      color: ['white', 'black'].includes(filter.color) ? filter.color : 'all',
      opening: typeof filter.opening === 'string' && filter.opening ? filter.opening : 'all'
    },
    games: games.length,
    summary: clean(reportSummary(games)),
    sides: clean(reportSideRows(games)),
    opening_leaks: clean(reportOpeningLeaks(games)),
    accuracy: clean(reportAccuracy(games)),
    time_pressure: clean(reportTimePressure(games)),
    conversion: clean(reportConversion(games)),
    phases: clean(reportPhases(games)),
    clean_streak: clean(reportBestGames(games)),
    study_plan: clean(reportStudyPlan(games)),
    time_controls: clean(reportTimeControls(games)),
    records: clean(reportRecords(games)),
    rows: games.map((item) => ({
      at: item.at,
      result: item.result,
      color: item.color,
      opening: item.opening,
      time_class: item.timeClass ?? null,
      moves: item.moves,
      my_acpl: item.myAcpl,
      opp_acpl: item.oppAcpl,
      my_perf: item.myPerf,
      rating: item.rating,
      opp_rating: item.oppRating,
      peak_cp: item.peakCp,
      blunders: item.blunders,
      accuracy: item.review ? item.review.accuracy : null,
      errors: item.review ? item.review.errors : null,
      review_blunders: item.review ? item.review.blunder : null,
      pattern: item.review && item.review.pattern ? item.review.pattern.label : null
    }))
  }, null, 2);
}

function saveReportHistory(user, list) {
  try {
    const kept = Array.isArray(list) ? list.slice(-REPORT_HISTORY_LIMIT) : [];
    if (!kept.length) localStorage.removeItem(reportHistoryKey(user));
    else localStorage.setItem(reportHistoryKey(user), JSON.stringify(kept));
  } catch (error) {
    /* storage blocked: the chart still shows this session */
  }
}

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

// Synthetic board input. Verified on the live chess.com board: a click pair and
// a drag both move the piece (e2e4, e7e5, g1f3). Coordinates are jittered and
// the pointer travels a curved path, so the event stream is not a fixed cadence.

function jitteredSquareClientXY(boardEl, squareStr, flipped) {
  const sq = Chess.parseSquare(squareStr);
  if (!sq || !boardEl) return null;
  const rect = boardEl.getBoundingClientRect();
  if (rect.width < 40 || rect.height < 40) return null;

  const sqW = rect.width / 8;
  const sqH = rect.height / 8;
  const col = flipped ? 7 - sq.file : sq.file;
  const row = flipped ? sq.rank : 7 - sq.rank;
  return {
    x: rect.left + (col + 0.5) * sqW + gaussian() * sqW * 0.52,
    y: rect.top + (row + 0.5) * sqH + gaussian() * sqH * 0.52
  };
}

function isInsideBoard(el, boardEl) {
  return Boolean(el && boardEl && (el === boardEl || boardEl.contains(el)));
}

function eventInit(x, y, buttons) {
  const chromeOffsetY = Math.max(72, window.outerHeight - window.innerHeight || 88);
  return {
    bubbles: true,
    cancelable: true,
    composed: true,
    view: window,
    clientX: Math.round(x),
    clientY: Math.round(y),
    screenX: Math.round(x + (window.screenX || 0)),
    screenY: Math.round(y + (window.screenY || 0) + chromeOffsetY),
    button: 0,
    buttons
  };
}

function emitPointer(target, type, x, y, buttons) {
  const opts = eventInit(x, y, buttons);
  if (type.startsWith('pointer')) {
    try {
      target.dispatchEvent(
        new PointerEvent(type, { ...opts, pointerId: 1, pointerType: 'mouse', isPrimary: true })
      );
    } catch {
      /* very old engines: the mouse event below is still delivered */
    }
  } else {
    target.dispatchEvent(new MouseEvent(type, opts));
  }
}

async function movePointerCurve(fromPt, toPt, buttons, boardEl) {
  const dist = Math.hypot(toPt.x - fromPt.x, toPt.y - fromPt.y);
  const steps = Math.max(6, Math.min(16, Math.round(dist / 28) + 4));
  const dx = toPt.x - fromPt.x;
  const dy = toPt.y - fromPt.y;
  const perp = Math.hypot(dx, dy) || 1;
  const arc = (Math.random() - 0.5) * Math.min(34, dist * 0.18);
  const ctrlX = (fromPt.x + toPt.x) / 2 + (-dy / perp) * arc;
  const ctrlY = (fromPt.y + toPt.y) / 2 + (dx / perp) * arc;

  for (let i = 1; i <= steps; i++) {
    const raw = i / steps;
    const t = raw < 0.5 ? 2 * raw * raw : 1 - Math.pow(-2 * raw + 2, 2) / 2;
    const inv = 1 - t;
    const x = inv * inv * fromPt.x + 2 * inv * t * ctrlX + t * t * toPt.x;
    const y = inv * inv * fromPt.y + 2 * inv * t * ctrlY + t * t * toPt.y;
    let target = document.elementFromPoint(x, y);
    if (!isInsideBoard(target, boardEl)) target = boardEl;
    emitPointer(target, 'pointermove', x, y, buttons);
    emitPointer(target, 'mousemove', x, y, buttons);
    await sleep(rand(7, 15));
  }
}

async function clickPoint(pt, boardEl) {
  let target = document.elementFromPoint(pt.x, pt.y);
  if (!isInsideBoard(target, boardEl)) target = boardEl;
  emitPointer(target, 'pointermove', pt.x, pt.y, 0);
  emitPointer(target, 'pointerdown', pt.x, pt.y, 1);
  emitPointer(target, 'mousedown', pt.x, pt.y, 1);
  await sleep(rand(18, 42));
  emitPointer(target, 'pointerup', pt.x, pt.y, 0);
  emitPointer(target, 'mouseup', pt.x, pt.y, 0);
  emitPointer(target, 'click', pt.x, pt.y, 0);
  return true;
}

// A drag and a click are not interchangeable on chess.com: click-to-move can be
// switched off in the site's own settings, and a drag can be lost to an overlay.
// The retry therefore has to use the gesture that just failed the least: the
// other one.
function retryInputMode(mode) {
  return mode === 'drag' ? 'click' : 'drag';
}

function findPromotionPiece(boardEl, promoCls) {
  const selector = `.promotion-window .promotion-piece.${promoCls}`;
  const inside = boardEl && typeof boardEl.querySelector === 'function' ? boardEl.querySelector(selector) : null;
  if (inside) return inside;
  return typeof document === 'undefined' ? null : document.querySelector(selector);
}

// The dialog is painted after the drag, and how late depends on the machine, so
// one look 100 ms after the drop was a coin flip on a slow board. Poll instead:
// a promotion left open is a move that never registers and a session that stops.
async function awaitPromotionPiece(boardEl, promoCls, attempts = 8, pauseMs = 120, sleepFn = sleep) {
  const tries = Math.max(1, Math.round(attempts));
  for (let attempt = 0; attempt < tries; attempt++) {
    const el = findPromotionPiece(boardEl, promoCls);
    if (el) return el;
    if (attempt < tries - 1) await sleepFn(pauseMs);
  }
  return null;
}

async function clickPromotion(boardEl, promoCls, clockSeconds) {
  const press = async (el) => {
    const box = el.getBoundingClientRect();
    await clickPoint(
      {
        x: box.left + box.width * (0.5 + gaussian() * 0.4),
        y: box.top + box.height * (0.5 + gaussian() * 0.4)
      },
      boardEl
    );
  };
  const plan = promotionPollPlan(clockSeconds);
  const piece = await awaitPromotionPiece(boardEl, promoCls, plan.attempts, plan.pauseMs);
  if (!piece) return false;
  await press(piece);
  // A dialog still on screen means the click missed it. One more press is
  // cheaper than a whole move retry.
  await sleep(220);
  const still = findPromotionPiece(boardEl, promoCls);
  if (still) await press(still);
  return true;
}

async function executeMoveOnBoard(boardEl, uciMove, flipped, turnColor, options = {}) {
  if (!boardEl || !uciMove || uciMove.length < 4) return false;
  const fromSq = uciMove.slice(0, 2);
  const toSq = uciMove.slice(2, 4);
  const promo = uciMove.length >= 5 ? uciMove[4].toLowerCase() : null;

  const fromPt = jitteredSquareClientXY(boardEl, fromSq, flipped);
  const toPt = jitteredSquareClientXY(boardEl, toSq, flipped);
  if (!fromPt || !toPt) return false;

  const mode = options.inputMode || 'mixed';
  const useDrag = mode === 'drag' ? true : mode === 'click' ? false : Math.random() < 0.65;

  if (useDrag) {
    let fromTarget = document.elementFromPoint(fromPt.x, fromPt.y);
    if (!isInsideBoard(fromTarget, boardEl)) fromTarget = boardEl;
    emitPointer(fromTarget, 'pointermove', fromPt.x, fromPt.y, 0);
    await sleep(rand(15, 35));
    emitPointer(fromTarget, 'pointerdown', fromPt.x, fromPt.y, 1);
    emitPointer(fromTarget, 'mousedown', fromPt.x, fromPt.y, 1);
    await sleep(rand(28, 60));
    await movePointerCurve(fromPt, toPt, 1, boardEl);
    await sleep(rand(18, 45));
    let toTarget = document.elementFromPoint(toPt.x, toPt.y);
    if (!isInsideBoard(toTarget, boardEl)) toTarget = boardEl;
    emitPointer(toTarget, 'pointerup', toPt.x, toPt.y, 0);
    emitPointer(toTarget, 'mouseup', toPt.x, toPt.y, 0);
  } else {
    await clickPoint(fromPt, boardEl);
    await sleep(rand(45, 110));
    await movePointerCurve(fromPt, toPt, 0, boardEl);
    await clickPoint(toPt, boardEl);
  }

  if (promo) await clickPromotion(boardEl, `${turnColor === 'b' ? 'b' : 'w'}${promo}`, options.clockSeconds);
  return true;
}

// Shadow-DOM panel, same design language as NITRO WRAITH: one token block, six
// themes that only move accents and background, a rail of views, cards with an
// accent spine, and motion that only explains state. Closed shadow root, so the
// page cannot style it and cannot find it by id.

const PANEL_CSS = `
:host{all:initial}
*,*::before,*::after{box-sizing:border-box}
@property --nt-hue{syntax:'<number>';inherits:true;initial-value:0}
@media (prefers-reduced-motion: reduce){
  .panel *,.panel *::before,.panel *::after{
    animation-duration:.001ms !important;animation-iteration-count:1 !important;
    transition-duration:.001ms !important;scroll-behavior:auto !important;
  }
  .panel[data-theme="rgb"],.panel[data-theme="rgb"]::after{animation:none !important}
}
.panel{
  --acc:#35ea86;--acc-2:#9bf7c5;
  --acc-dim:color-mix(in srgb,var(--acc) 14%,transparent);
  --line:color-mix(in srgb,var(--acc) 12%,transparent);
  --line-strong:color-mix(in srgb,var(--acc) 26%,transparent);
  --ink:#e9f7ef;--ink-2:#cfe9db;--dim:#7d9188;--dim-2:#7f9389;
  --warn:#ffb340;--bad:#ff6f6f;--info:#63c8ff;
  --ink-warn:color-mix(in srgb,var(--warn) 30%,var(--ink));
  --ink-bad:color-mix(in srgb,var(--bad) 25%,var(--ink));
  --ink-on-acc:#06110b;
  --card:rgba(255,255,255,.028);
  --bg-hi:rgba(12,17,14,.985);--bg-lo:rgba(5,8,6,.995);
  --verdict-white:#e9f7ef;--verdict-black:#050806;
  --font-ui:ui-sans-serif,-apple-system,'Segoe UI',system-ui,sans-serif;
  --font-mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  position:fixed;top:16px;right:16px;z-index:2147483000;
  display:flex;flex-direction:column;width:400px;max-width:calc(100vw - 32px);
  max-height:calc(100vh - 32px);overflow:hidden;
  color:var(--ink);
  background:var(--bg-lo);
  border:1px solid var(--line-strong);border-radius:13px;
  box-shadow:none;
  font:13px/1.45 var(--font-mono);-webkit-font-smoothing:antialiased;user-select:none;
  animation:nt-boot .42s cubic-bezier(.2,.9,.25,1) both;
}
@keyframes nt-boot{from{opacity:0;transform:translateY(10px) scale(.97)}to{opacity:1;transform:none}}
.panel,.panel[data-theme="carbon"]{color-scheme:dark}
.panel[data-theme="aurora"]{--acc:#3fe0c5;--acc-2:#a78bfa;--ink:#e8fbf7;--ink-2:#c3ece5;--dim:#7c9a98;--dim-2:#789693;--bg-hi:rgba(7,19,20,.985);--bg-lo:rgba(4,10,13,.995)}
.panel[data-theme="sunset"]{--acc:#ff9a5c;--acc-2:#ff77b0;--ink:#fff3ea;--ink-2:#f6d8c7;--dim:#a08a80;--dim-2:#9c877d;--bg-hi:rgba(24,12,11,.985);--bg-lo:rgba(12,6,8,.995)}
.panel[data-theme="ice"]{--acc:#66e3ff;--acc-2:#d7f7ff;--ink:#eefaff;--ink-2:#c9e9f6;--dim:#7e97a4;--dim-2:#7a93a0;--bg-hi:rgba(8,16,24,.985);--bg-lo:rgba(4,8,14,.995)}
.panel[data-theme="violet"]{--acc:#c08bff;--acc-2:#f0a9ff;--ink:#f7f0ff;--ink-2:#ddcbf2;--dim:#93849f;--dim-2:#8f809b;--bg-hi:rgba(18,11,27,.985);--bg-lo:rgba(8,5,14,.995)}
.panel[data-theme="rgb"]{
  --nt-hue:0;--nt-hue-period:6s;
  --acc:hsl(var(--nt-hue) 88% 64%);--acc-2:hsl(calc(var(--nt-hue) + 46) 92% 72%);
  --ink:#f6f7ff;--ink-2:#d9dcf0;--dim:#8d90a6;--dim-2:#8a8da3;
  --bg-hi:rgba(11,11,19,.985);--bg-lo:rgba(5,5,10,.995);
  animation:nt-boot .42s cubic-bezier(.2,.9,.25,1) both,nt-rgb-hue var(--nt-hue-period) linear infinite;
}
.panel[data-theme="rgb"][data-rgb-speed="fast"]{--nt-hue-period:3s}
.panel[data-theme="rgb"][data-rgb-speed="slow"]{--nt-hue-period:12s}
.panel[data-theme="rgb"]::after{content:'';position:absolute;inset:0;border-radius:inherit;pointer-events:none;border:1px solid hsl(var(--nt-hue) 92% 68%);z-index:6}
.panel[data-theme="rgb"] .title{color:hsl(var(--nt-hue) 92% 72%)}
@keyframes nt-rgb-hue{from{--nt-hue:0}to{--nt-hue:360}}

.head{position:relative;display:flex;align-items:center;gap:8px;padding:10px 11px 8px;cursor:grab;touch-action:none}
.head:active{cursor:grabbing}
.head::after{content:'';position:absolute;left:11px;right:11px;bottom:0;height:1px;background:var(--line)}
.mark{position:relative;flex:none;display:grid;place-items:center;width:26px;height:26px;border-radius:8px;color:var(--acc);
  background:color-mix(in srgb,var(--acc) 12%,var(--bg-hi));
  border:1px solid var(--line-strong)}
.mark svg{width:17px;height:17px;display:block}
.dot{width:6px;height:6px;border-radius:50%;background:var(--dim-2);flex:none}
.panel[data-state="running"] .dot{background:var(--acc);animation:nt-pulse 1.7s ease-in-out infinite}
.panel[data-state="paused"] .dot{background:var(--warn)}
.panel[data-state="warn"] .dot{background:var(--bad)}
@keyframes nt-pulse{0%,100%{opacity:1}50%{opacity:.35}}
.mark .dot{position:absolute;right:-2px;top:-2px;width:5px;height:5px;outline:2px solid var(--bg-hi)}
.brand{flex:1 1 auto;min-width:0}
.title{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:800 12px/1.15 var(--font-ui);letter-spacing:.07em;text-transform:lowercase;color:var(--ink)}
.sub{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:2px;font:600 8.5px/1 var(--font-ui);letter-spacing:.13em;text-transform:lowercase;color:var(--dim-2)}
.sub b{color:var(--acc);font-weight:700}
.txtbtn{all:unset;flex:none;display:grid;place-items:center;min-width:26px;height:24px;padding:0 4px;border-radius:6px;cursor:pointer;color:var(--dim);background:rgba(255,255,255,.04);border:1px solid var(--line);font:700 8px/1 var(--font-ui);letter-spacing:.05em;text-transform:lowercase;transition:color .15s,background .15s,border-color .15s,transform .12s}
.txtbtn:hover{color:var(--acc-2);background:var(--acc-dim);border-color:var(--line-strong)}
.txtbtn:active{transform:scale(.95)}
.txtbtn.stop{color:var(--ink-bad)}
.txtbtn.stop:hover{color:var(--bad);background:color-mix(in srgb,var(--bad) 14%,transparent);border-color:color-mix(in srgb,var(--bad) 40%,transparent)}
button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible,[role="switch"]:focus-visible{outline:2px solid var(--acc);outline-offset:2px}

.chips{display:flex;align-items:center;gap:6px;padding:0 11px 9px}
.chip{all:unset;flex:none;padding:4px 9px;border-radius:999px;cursor:pointer;
  font:700 8.5px/1 var(--font-ui);letter-spacing:.1em;text-transform:lowercase;
  color:var(--dim-2);background:rgba(255,255,255,.04);border:1px solid var(--line);transition:color .15s,background .15s,border-color .15s,transform .12s}
.chip:hover{color:var(--ink);border-color:var(--line-strong)}
.chip:active{transform:scale(.96)}
.chip.on{color:var(--acc-2);background:var(--acc-dim);border-color:color-mix(in srgb,var(--acc) 32%,transparent)}
.chip.afk.on{color:var(--acc-2);background:var(--acc-dim);border-color:color-mix(in srgb,var(--acc) 40%,transparent)}
.chip.warn{color:var(--ink-warn);background:color-mix(in srgb,var(--warn) 10%,transparent);border-color:color-mix(in srgb,var(--warn) 28%,transparent)}
.chip .k{color:color-mix(in srgb,currentColor 55%,transparent);margin-right:4px}
/* Simple is the default view: the eval, the best move, the lines and the
   on/off chips. Advanced opens the other tabs and every card. */
.panel[data-mode="simple"] .tab[data-tab-btn="tune"],
.panel[data-mode="simple"] .tab[data-tab-btn="info"],
.panel[data-mode="simple"] .tab[data-tab-btn="stats"]{display:none}
.panel[data-mode="simple"] .adv-card{display:none}
.panel.mode-swap .views{animation:cw-mode-in .18s cubic-bezier(.2,.9,.25,1) both}
@keyframes cw-mode-in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
.pace{margin-left:auto;font:600 8px/1 var(--font-mono);letter-spacing:.06em;color:var(--dim-2);text-transform:lowercase}

.race-line{height:2px;margin:0 11px;border-radius:99px;background:rgba(255,255,255,.05);overflow:hidden;opacity:0;transition:opacity .2s}
.panel[data-state="running"] .race-line{opacity:1}
.race-line i{display:block;height:100%;transform:scaleX(var(--fill,0));transform-origin:left center;
  background:var(--acc)}

.main{display:flex;flex:1 1 auto;min-height:0}
.tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border-top:1px solid var(--line);border-bottom:1px solid var(--line);background:transparent}
.tab{all:unset;position:relative;padding:9px 3px 8px;text-align:center;cursor:pointer;color:var(--dim-2);font:700 10px/1.2 var(--font-ui);letter-spacing:.08em;text-transform:lowercase;border-bottom:2px solid transparent;transition:color .15s,border-color .15s}
.tab:hover{color:var(--ink-2);background:var(--acc-dim)}
.tab[aria-selected="true"]{color:var(--acc);border-bottom-color:var(--acc)}
.tab:focus-visible{outline:2px solid var(--acc);outline-offset:-3px}
.tab:active{transform:translateY(1px)}

.views{flex:1 1 auto;min-width:0;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:14px 15px 15px;scrollbar-gutter:stable}
.views::-webkit-scrollbar{width:6px}
.views::-webkit-scrollbar-thumb{background:color-mix(in srgb,var(--acc) 22%,transparent);border-radius:99px}
.view{display:none}
.panel[data-tab="live"] .v-live,.panel[data-tab="tune"] .v-tune,.panel[data-tab="info"] .v-info,.panel[data-tab="stats"] .v-stats{display:block;animation:nt-view .28s cubic-bezier(.2,.9,.25,1) both}
@keyframes nt-view{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}
.view-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 1px 8px;padding-bottom:6px;border-bottom:1px solid var(--line)}
.view-head span{display:inline-flex;align-items:center;gap:6px;font:800 7.5px/1 var(--font-ui);letter-spacing:.18em;text-transform:lowercase;color:var(--acc)}
.view-head span::before{content:'';width:10px;height:1px;border-radius:99px;background:var(--acc)}
.chart{display:flex;align-items:flex-end;gap:3px;height:56px;padding:8px 1px 0;margin-bottom:2px}
.bar{flex:1 1 0;min-width:3px;border-radius:3px 3px 0 0;background:var(--dim-2);opacity:.9}
.bar.win{background:var(--acc)}
.bar.loss{background:var(--bad)}
.bar.draw{background:var(--warn)}
.bar.empty{height:2px;background:var(--line-strong);opacity:1}
.view-head b{font:600 8px/1.2 var(--font-ui);letter-spacing:.04em;color:var(--dim-2);text-align:right}

.hero{display:grid;grid-template-columns:1fr 1px 1fr;align-items:center;padding:8px 2px 9px}
.stat{text-align:center;min-width:0}
.stat b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:700 30px/1 var(--font-mono);letter-spacing:-.02em;font-variant-numeric:tabular-nums;color:var(--ink);transition:color .25s}
.stat b.good{color:var(--acc)}
.stat b.bad{color:var(--ink-bad)}
.stat b.mid{font-size:20px}
.stat b.bump{animation:nt-bump .32s cubic-bezier(.34,1.4,.5,1)}
@keyframes nt-bump{0%{transform:scale(1)}35%{transform:scale(1.11)}100%{transform:scale(1)}}
.stat span{display:block;margin-top:5px;font:700 8px/1 var(--font-ui);letter-spacing:.17em;text-transform:lowercase;color:var(--dim)}
.sep{display:block;width:1px;height:34px;background:var(--line-strong)}

.verdict{display:grid;gap:7px;margin:0 0 11px;padding:11px 12px;border:1px solid var(--line);border-radius:9px;background:var(--card)}
.verdict-h{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.verdict-h span{font:700 8px/1 var(--font-ui);letter-spacing:.12em;text-transform:lowercase;color:var(--dim-2)}
.verdict-h b{font:800 18px/1.1 var(--font-ui);letter-spacing:.02em;color:var(--ink)}
.verdict-bar{position:relative;height:8px;border-radius:2px;background:var(--verdict-black);border:1px solid var(--line-strong);overflow:hidden}
.verdict-bar i{display:block;height:100%;width:50%;background:var(--verdict-white);transition:width .25s}
.verdict-mid{position:absolute;left:50%;top:-1px;bottom:-1px;width:1px;background:var(--acc);opacity:.9}
.verdict-f{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font:500 10px/1.35 var(--font-ui);color:var(--dim)}
.verdict-f b{flex:none;font:600 10px/1.35 var(--font-mono);color:var(--ink-2)}
.verdict-x{font:500 11px/1.4 var(--font-ui);color:var(--ink-2);padding-top:7px;border-top:1px solid var(--line)}
.verdict-x:empty{display:none}
.mlacc{display:grid;gap:2px;padding:0 0 8px;margin:0 0 8px;border-bottom:1px solid var(--line)}
.mlacc-row{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font:500 10px/1.4 var(--font-ui);color:var(--dim)}
.mlacc-row b{font:600 10px/1.4 var(--font-mono);color:var(--ink-2)}
.mlsum{margin:0 0 8px;padding:0 0 7px;border-bottom:1px solid var(--line);font:600 9.5px/1.45 var(--font-ui);color:var(--dim-2);overflow-wrap:anywhere}
.mlsum[data-state="rated"]{color:var(--ink-2)}
.verdict[data-state="idle"] .verdict-bar i{background:var(--line-strong)}
.verdict[data-state="loading"] .verdict-h b{color:var(--info)}
.verdict[data-state="error"] .verdict-h b{color:var(--ink-bad)}

/* Winning chances: the same read as the bar, drawn over the game. The dot
   moves with a short transform transition; the area fades in on the first
   score. No gradient, no glow. */
.evalgraph{margin:0 0 11px;padding:9px 10px 6px;border:1px solid var(--line);border-radius:8px;background:var(--card)}
.eg-h{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:3px}
.eg-h span{font:700 9px/1 var(--font-ui);letter-spacing:.12em;text-transform:lowercase;color:var(--dim-2)}
.eg-h b{font:700 11px/1 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--ink-2)}
.eg-svg{display:block;width:100%;height:48px;overflow:visible}
.eg-mid{stroke:var(--line-strong);stroke-width:.6;stroke-dasharray:2 3}
.eg-area{fill:var(--acc);opacity:.14;transition:opacity .18s ease}
.eg-line{fill:none;stroke:var(--acc);stroke-width:1.4;stroke-linejoin:round;stroke-linecap:round;vector-effect:non-scaling-stroke}
.eg-dot{fill:var(--acc);transition:transform .18s cubic-bezier(.2,.9,.25,1)}
.evalgraph[data-state="idle"] .eg-line,.evalgraph[data-state="idle"] .eg-dot{opacity:.35}
@media (prefers-reduced-motion: reduce){.eg-dot,.eg-area{transition:none}}

.card{position:relative;margin-bottom:11px;padding:12px 13px 12px;border-radius:11px;
  background:var(--card);border:1px solid var(--line);
  transition:border-color .2s,transform .18s}
.card:last-child{margin-bottom:2px}
.card:hover{border-color:var(--line-strong);box-shadow:none}
.card::before{content:'';position:absolute;left:0;top:9px;bottom:9px;width:2px;border-radius:99px;
  background:var(--acc);opacity:.85}
.card-h{display:flex;align-items:baseline;flex-wrap:wrap;gap:3px 8px;margin-bottom:9px}
.card-t{font:800 10px/1 var(--font-ui);letter-spacing:.16em;text-transform:lowercase;color:var(--ink-2)}
.card-s{font:600 9.5px/1.2 var(--font-ui);letter-spacing:.04em;color:var(--dim-2)}
.card-age{margin-left:auto;font:600 8px/1.2 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--dim-2)}
.panel[data-state="running"] .card-s.live{color:var(--acc)}

.move-status{display:flex;align-items:center;gap:7px;margin:0 1px 9px;padding:7px 9px;border-radius:8px;background:rgba(255,255,255,.025);border:1px solid var(--line);font:600 10px/1.2 var(--font-ui);color:var(--dim);transition:border-color .2s,background .2s}
.move-status b{flex:none;font-weight:700;color:var(--ink-2)}
.move-status .move-detail{margin-left:auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:600 8.5px/1.2 var(--font-mono);color:var(--dim-2)}
.move-dot{width:5px;height:5px;border-radius:50%;background:var(--dim-2);flex:none}
.move-status[data-tone="you"] .move-dot{background:var(--acc)}
.move-status[data-tone="warn"] .move-dot{background:var(--warn)}
.lines{display:flex;flex-direction:column;gap:3px}
.line{display:flex;gap:8px;font:12px/1.5 var(--font-mono);white-space:nowrap;overflow:hidden}
.line b{flex:none;min-width:44px;font-weight:700;color:var(--dim-2);font-variant-numeric:tabular-nums}
.line:first-child b{color:var(--acc)}
.line span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;color:var(--ink-2)}
.line:first-child span{color:var(--ink)}
.empty{padding:6px 1px;font:500 10px/1.4 var(--font-ui);color:var(--dim)}
.movelog{display:flex;flex-direction:column;gap:1px;max-height:98px;overflow:auto;overscroll-behavior:contain}
.review-strip{display:flex;align-items:flex-end;gap:4px;min-height:25px;margin-top:9px;padding-top:8px;border-top:1px solid var(--line)}
.review-bar{flex:1 1 0;min-width:5px;border-radius:3px 3px 1px 1px;background:var(--acc);opacity:.82}
.review-bar.clean{opacity:.3}
.review-bar.bad{background:var(--bad);opacity:.85}
.review-empty{padding:2px 0;font:500 10px/1.4 var(--font-ui);color:var(--dim)}
.eval-chart{position:relative;height:86px;margin-top:9px;border:1px solid var(--line);border-radius:6px;overflow:hidden;background:var(--bg-2,transparent)}
.eval-chart svg{display:block;width:100%;height:100%}
.eval-chart .ec-mid{stroke:var(--line);stroke-width:1;vector-effect:non-scaling-stroke}
.eval-chart .ec-line{fill:none;stroke:var(--ink-2);stroke-width:1.5;vector-effect:non-scaling-stroke;stroke-linejoin:round;stroke-linecap:round}
.eval-chart .ec-white{fill:var(--acc);opacity:.26}
.eval-chart .ec-black{fill:var(--bad);opacity:.24}
.eval-chart .ec-mark{fill:var(--bad);stroke:var(--bg,#111);stroke-width:.6;vector-effect:non-scaling-stroke}
.eval-chart .ec-mark.warn{fill:var(--warn)}
.eval-chart .ec-live{fill:var(--acc);stroke:var(--bg,#111);stroke-width:1;vector-effect:non-scaling-stroke;transition:transform 180ms ease}
.eval-chart .ec-cap{font:600 9px/1 var(--font-ui);fill:var(--dim);letter-spacing:.04em}
@media (prefers-reduced-motion:reduce){.eval-chart .ec-live{transition:none}}
.mlrow{display:flex;align-items:baseline;gap:7px;padding:3px 0;border-bottom:1px solid rgba(255,255,255,.04);font:600 11px/1.35 var(--font-ui)}
.mlrow:first-child{animation:ml-in .16s ease both}
.mlrow:last-child{border-bottom:0}
.mlrow b{flex:0 0 30px;font:600 9px/1.35 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--dim-2)}
.mlrow .msan{flex:none;font:700 11px/1.35 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--ink);white-space:nowrap}
.mlrow .mop{flex:1 1 auto;min-width:0;font:600 9.5px/1.35 var(--font-ui);letter-spacing:.01em;color:var(--dim);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mlrow .mop:empty{visibility:hidden}
.mlrow .mq{flex:none;padding:1px 5px;border-radius:99px;border:1px solid var(--line);font:700 8.5px/1.3 var(--font-ui);letter-spacing:.05em;text-transform:lowercase;color:var(--dim)}
.mlrow .mq.good{color:var(--acc);border-color:color-mix(in srgb,var(--acc) 35%,transparent)}
.mlrow .mq.warn{color:var(--ink-warn);border-color:color-mix(in srgb,var(--warn) 32%,transparent)}
.mlrow .mq.bad{color:var(--ink-bad);border-color:color-mix(in srgb,var(--bad) 32%,transparent)}
.mlrow .mcp{flex:0 0 auto;font:600 9px/1.35 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--dim)}
@keyframes ml-in{from{opacity:0;transform:translateY(-3px)}to{opacity:1;transform:none}}

.rows{display:grid;gap:1px;margin-top:2px}
.row{display:flex;align-items:baseline;justify-content:space-between;gap:12px;padding:4px 0;font:500 11.5px/1.45 var(--font-ui);color:var(--dim);border-bottom:1px solid rgba(255,255,255,.03)}
.row:last-child{border-bottom:0}
.row b{font:600 12px/1.45 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--ink-2)}
.row b.good{color:var(--acc)}
.row b.warn{color:var(--ink-warn)}
.row b.bad{color:var(--ink-bad)}
.row b .score{color:var(--dim);font-weight:500}

.seg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin-bottom:8px}
.seg button{all:unset;display:grid;place-items:center;padding:6px 2px;border-radius:8px;cursor:pointer;text-align:center;
  font:700 9px/1.2 var(--font-ui);letter-spacing:.06em;text-transform:lowercase;color:var(--dim);
  background:rgba(255,255,255,.035);border:1px solid var(--line);transition:color .15s,background .15s,border-color .15s}
.seg button:hover{color:var(--ink-2);border-color:var(--line-strong)}
.seg button[aria-pressed="true"]{color:var(--acc-2);background:var(--acc-dim);border-color:color-mix(in srgb,var(--acc) 38%,transparent)}
.set{display:flex;align-items:center;justify-content:space-between;gap:9px;padding:4px 0;border-bottom:1px solid rgba(255,255,255,.03)}
.set:last-child{border-bottom:0}
.set-lbl{font:500 10.5px/1.35 var(--font-ui);color:var(--ink-2);min-width:0}
.set-lbl i{display:block;font-style:normal;color:var(--dim-2);font-size:8.5px;letter-spacing:.04em}
.set-val{display:flex;align-items:center;gap:6px;flex:none}
.set-on{font:700 8px/1 var(--font-ui);letter-spacing:.1em;text-transform:lowercase;color:var(--acc-2)}
.num{width:58px;padding:3px 6px;border-radius:6px;border:1px solid var(--line);background:rgba(0,0,0,.28);
  color:var(--ink-2);font:600 10px/1.4 var(--font-mono);font-variant-numeric:tabular-nums;text-align:right;color-scheme:dark}
.num:focus-visible{outline:2px solid var(--acc);outline-offset:1px;border-color:var(--acc)}
.sw{all:unset;position:relative;width:34px;height:18px;border-radius:999px;cursor:pointer;background:rgba(255,255,255,.08);border:1px solid var(--line);transition:background .2s,border-color .2s}
.sw::after{content:'';position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:50%;background:var(--dim);transition:transform .22s cubic-bezier(.34,1.4,.5,1),background .2s}
.sw[aria-checked="true"]{background:var(--acc-dim);border-color:color-mix(in srgb,var(--acc) 45%,transparent)}
.sw[aria-checked="true"]::after{transform:translateX(16px);background:var(--acc)}
.themes{display:flex;gap:6px;margin:2px 0 9px}
.theme{all:unset;flex:1;height:22px;border-radius:7px;cursor:pointer;border:1px solid var(--line);position:relative;overflow:hidden}
.theme i{position:absolute;inset:0;display:block}
.theme[aria-pressed="true"]{border-color:var(--acc)}
.th-carbon i{background:#35ea86}
.th-aurora i{background:#3fe0c5}
.th-sunset i{background:#ff9a5c}
.th-ice i{background:#66e3ff}
.th-violet i{background:#c08bff}
.th-rgb i{background:hsl(var(--nt-hue,0) 88% 62%)}

.kbd{display:inline-block;padding:1px 5px;border-radius:4px;border:1px solid var(--line-strong);background:rgba(0,0,0,.3);
  font:600 8.5px/1.5 var(--font-mono);color:var(--ink-2)}
.info-row{display:flex;align-items:baseline;justify-content:space-between;gap:10px;padding:3px 0;font:500 10px/1.5 var(--font-ui);color:var(--dim);border-bottom:1px solid rgba(255,255,255,.03)}
.info-row:last-child{border-bottom:0}
.info-row b{font:600 10px/1.5 var(--font-mono);color:var(--ink-2)}
.info-row a{color:var(--acc-2);text-decoration:none;border-bottom:1px dotted color-mix(in srgb,var(--acc) 45%,transparent)}
.foot{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 11px;border-top:1px solid var(--line);
  font:600 8.5px/1 var(--font-mono);letter-spacing:.05em;text-transform:lowercase;color:var(--dim-2)}
.warnline{color:var(--ink-warn);font-size:8.5px;text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.resize{position:absolute;right:2px;bottom:2px;z-index:5;width:16px;height:16px;cursor:nwse-resize;touch-action:none;
  opacity:.55;border-right:2px solid var(--line-strong);border-bottom:2px solid var(--line-strong);border-radius:0 0 10px 0;
  transition:opacity .15s,border-color .15s}
.resize:hover,.resize:focus-visible{opacity:1;border-color:var(--acc);outline:none}
.resize::after{content:'';position:absolute;right:4px;bottom:4px;width:6px;height:6px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;color:var(--dim);opacity:.8}
.size-hint{position:absolute;right:22px;bottom:7px;z-index:6;padding:2px 6px;border-radius:6px;border:1px solid var(--line-strong);background:rgba(4,8,6,.92);color:var(--ink-2);font:700 9.5px/1.5 var(--font-mono);letter-spacing:.04em;pointer-events:none;opacity:0;transform:translateY(3px);transition:opacity .12s ease,transform .12s ease}
.size-hint[data-open="true"]{opacity:1;transform:none}
.history{padding:6px 11px 0;font-size:8.5px;line-height:1.45;color:var(--dim-2);display:flex;flex-direction:column;gap:2px}
.history[hidden]{display:none}
.history span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.history b{color:var(--ink);font-weight:600;margin-right:6px}
.panel[data-collapsed="true"]{width:auto}
.panel[data-collapsed="true"] .body{display:none}
.panel[data-collapsed="true"] .head{border-bottom:0}
.panel[data-collapsed="true"] .head::after{display:none}
.upd{display:inline-flex;align-items:center;gap:4px;flex:none;margin-right:2px;padding:3px 7px;border-radius:99px;border:1px solid color-mix(in srgb,var(--acc) 42%,transparent);background:color-mix(in srgb,var(--acc) 15%,transparent);color:var(--acc);font:800 0px/1 var(--font-ui);letter-spacing:.08em;text-transform:lowercase;text-decoration:none;white-space:nowrap;cursor:pointer;transition:background .16s ease,border-color .16s ease,transform .12s ease}
.upd:hover{background:color-mix(in srgb,var(--acc) 24%,transparent);border-color:color-mix(in srgb,var(--acc) 70%,transparent)}
.upd:active{transform:scale(.96)}
.upd svg{width:11px;height:11px;flex:none}
/* The label is always visible so the update control can be found at a glance;
   it uses its own smaller size so the header title keeps its full room. */
.upd span{display:inline;font-size:8px;letter-spacing:.08em;text-transform:lowercase;line-height:1}
/* The title's intrinsic width with the UI font is about 113 px at 12 px/800;
   the brand never drops below that, so the pill label can never squeeze it. */
@media (min-width: 900px){
  .head .brand{min-width:118px;flex:1 1 auto}
  .upd span{font-size:8.5px}
}
.upd[data-newer="true"]{animation:nt-pulse 1.9s ease-in-out infinite}
.themes .theme-toggle{flex:0 0 auto;height:22px;padding:0 8px}
.theme-toggle{flex:none;padding:5px 10px;border-radius:999px;border:1px solid var(--line-strong);background:rgba(255,255,255,.04);color:var(--ink-2);font:700 8.5px/1 var(--font-ui);letter-spacing:.06em;text-transform:lowercase;cursor:pointer;transition:color .15s,background .15s,transform .12s}
.theme-toggle:hover{color:var(--ink);border-color:var(--acc)}
.theme-toggle:active{transform:scale(.97)}
.panel[data-theme="paper"] .theme-toggle{background:#fbf8f1;border-color:var(--line-strong);color:var(--ink)}
.upd-note{margin:6px 0 0;color:var(--dim);font:10px/1.4 var(--font-ui);border-left:2px solid var(--acc);padding-left:7px}.upd[hidden]{display:none}
@keyframes nt-pulse{0%,100%{opacity:1}55%{opacity:.45}}
.card-actions{display:flex;gap:6px;padding:7px 0 0}
.card-actions .act{flex:1;padding:5px 8px;border-radius:7px;border:1px solid var(--line-strong);background:rgba(255,255,255,.03);color:var(--ink-2);font:700 8px/1 var(--font-ui);letter-spacing:.1em;text-transform:lowercase;text-align:center;cursor:pointer;text-decoration:none}
.card-actions .act:hover{border-color:var(--acc);color:var(--acc)}
.band{display:grid;gap:5px;margin:2px 0 9px;padding:7px 9px;border-radius:9px;background:rgba(255,255,255,.022);border:1px solid var(--line)}
.band-h{display:flex;align-items:baseline;justify-content:space-between;font:700 7.5px/1 var(--font-ui);letter-spacing:.14em;text-transform:lowercase;color:var(--dim-2)}
.band-h b{font:700 11px/1 var(--font-mono);letter-spacing:0;color:var(--acc)}
.band-bar{height:5px;border-radius:99px;background:rgba(255,255,255,.05);overflow:hidden}
.band-bar i{display:block;height:100%;transform:scaleX(var(--band,0));transform-origin:left center;background:var(--acc);transition:transform .3s}
.band-f{display:flex;justify-content:space-between;font:600 8px/1 var(--font-mono);color:var(--dim)}
.band-f b{color:var(--ink-2);font-weight:600}

/* Flat refresh: one accent, solid surfaces, no shadow. The panel is a tool,
   not a card on a marketing page. Text is larger and the spacing is even. */
.body{display:flex;flex-direction:column;flex:1 1 auto;min-height:0}
.panel{
  --acc:#4cc98a;--acc-2:#4cc98a;
  --line:#293a31;--line-strong:#3b5447;
  --ink:#f2f7f4;--ink-2:#d5e5db;--dim:#9aada1;--dim-2:#9aada1;
  --card:#151d18;--bg-hi:#151d18;--bg-lo:#0d1411;
  width:400px;max-width:calc(100vw - 32px);border-radius:12px;
  background:var(--bg-lo);border:1px solid var(--line-strong);
  box-shadow:none;font:13px/1.5 var(--font-ui);
}
.panel[data-theme="carbon"]{--acc:#4cc98a;--acc-2:#4cc98a;--bg-hi:#151d18;--bg-lo:#0d1411}
.panel[data-theme="aurora"]{--acc:#2dd4bf;--acc-2:#2dd4bf;--bg-hi:#0f1d1c;--bg-lo:#0a1514}
.panel[data-theme="sunset"]{--acc:#f59e6b;--acc-2:#f59e6b;--bg-hi:#221512;--bg-lo:#160d0b}
.panel[data-theme="ice"]{--acc:#67c9e8;--acc-2:#67c9e8;--bg-hi:#0f1b23;--bg-lo:#0a1319}
.panel[data-theme="violet"]{--acc:#b79bf0;--acc-2:#b79bf0;--bg-hi:#1a1424;--bg-lo:#120d1a}
.panel[data-theme="rgb"]{--acc:hsl(var(--nt-hue) 88% 64%);--acc-2:hsl(calc(var(--nt-hue) + 46) 92% 72%);--line:color-mix(in srgb,var(--acc) 22%,transparent);--line-strong:color-mix(in srgb,var(--acc) 40%,transparent);--bg-hi:#16111c;--bg-lo:#0c0910;animation:nt-boot .42s cubic-bezier(.2,.9,.25,1) both,nt-rgb-hue var(--nt-hue-period) linear infinite}
.head{padding:14px 14px 11px;gap:10px}
.head::after{left:14px;right:14px}
.mark{width:30px;height:30px;border-radius:8px}
.title{font-size:14px;letter-spacing:.08em}
.sub{font-size:10px;letter-spacing:.05em;margin-top:3px}
.txtbtn{min-width:30px;height:26px;padding:0 6px;font-size:9.5px}
.chips{padding:0 14px 12px;gap:7px}
.chip{padding:6px 10px;border-radius:6px;font-size:10px;letter-spacing:.05em}
.pace{font-size:9px}
.tab{padding:11px 3px 10px;font-size:11px;letter-spacing:.06em}
.views{padding:14px 14px 16px}
.view-head{margin:0 0 12px;padding-bottom:8px}
.view-head span{font-size:10px;letter-spacing:.08em}
.view-head b{font-size:9px}
.hero{padding:10px 2px 14px}
.stat b{font-size:32px}
.stat b.mid{font-size:24px}
.stat span{font-size:9px;letter-spacing:.1em;margin-top:7px}
.card{padding:12px 12px 13px;margin-bottom:11px;border-radius:10px;box-shadow:none}
.card:hover{box-shadow:none}
.made{margin-left:auto;font:600 8.5px/1.2 var(--font-ui);letter-spacing:.04em;color:var(--dim-2)}
.card-h{gap:4px 8px;margin-bottom:10px}
.card-t{font-size:10px;letter-spacing:.1em}
.card-s{font-size:9.5px}
.card-age{font-size:9px}
.line{font-size:12px;gap:8px}
.line b{min-width:46px}
.empty{font-size:11.5px}
.row{font-size:12px;padding:5px 0;gap:12px}
.row b{font-size:12px}
.set{padding:6px 0}
.set-lbl{font-size:11.5px}
.set-lbl i{font-size:9.5px}
.num{width:66px;padding:5px 7px;border-radius:6px;font-size:12px}
.sw{width:38px;height:20px}
.sw::after{width:14px;height:14px;top:2px;left:2px}
.sw[aria-checked="true"]::after{transform:translateX(18px)}
.themes{gap:8px;margin:4px 0 12px}
.theme{height:26px;border-radius:6px}
.seg{gap:6px;margin-bottom:10px}
.seg button{padding:8px 4px;border-radius:6px;font-size:10px;letter-spacing:.04em}
.card-actions .act{padding:8px 10px;border-radius:6px;font-size:10px;letter-spacing:.05em}
.band{padding:10px 11px;border-radius:8px;background:var(--card)}
.band-h{font-size:9px;letter-spacing:.08em}
.band-h b{font-size:13px}
.band-f{font-size:9px}
.band-bar{height:6px;border-radius:0;background:#23332a}
.foot{padding:9px 14px;font-size:9px;letter-spacing:.04em}
.history{padding:8px 14px 0;font-size:10px}
.upd{padding:3px 6px}
.upd span{font-size:9px;letter-spacing:.05em}
.upd[data-newer="true"]{animation:none}
.kbd{font-size:9px;padding:2px 5px;border-radius:4px}
.info-row{font-size:11.5px;padding:5px 0;gap:12px}
.foot .warnline{font-size:9px}
.size-hint{font-size:10px}

/* Stats chart: a fixed 0-100 cp scale, so a taller bar always means a worse
   game and two panels can be compared without guessing the scale. */
.opening-list{display:grid;gap:2px;margin-top:7px;padding-top:5px;border-top:1px solid var(--line)}
.opening-cap{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:7px;font:700 8px/1.4 var(--font-ui);letter-spacing:.08em;text-transform:lowercase;color:var(--dim-2)}
.opening-sort{all:unset;cursor:pointer;padding:2px 6px;border-radius:5px;border:1px solid var(--line);color:var(--dim-2);font:700 8px/1.3 var(--font-ui);letter-spacing:.06em;text-transform:lowercase}
.opening-sort:hover,.opening-sort:focus-visible{color:var(--acc-2);border-color:var(--line-strong)}
.opening-row{all:unset;display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:8px;align-items:baseline;padding:4px 2px;cursor:pointer;border-radius:4px;font:500 10px/1.45 var(--font-ui);color:var(--dim)}
.opening-row:hover{background:var(--acc-dim);color:var(--ink-2)}
.opening-row:focus-visible{outline:2px solid var(--acc);outline-offset:0}
.opening-row[aria-current="true"]{color:var(--ink);background:var(--acc-dim)}
.opening-row b{font:600 10px/1.45 var(--font-mono);color:var(--ink-2)}
.opening-row i{font:600 8px/1.4 var(--font-ui);font-style:normal;color:var(--dim-2)}
.time-cap{margin-top:7px}
.worst-list{display:grid;gap:2px;margin-top:2px}
.worst-row{all:unset;box-sizing:border-box;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 8px;align-items:baseline;width:100%;padding:6px 2px;border-bottom:1px solid var(--line);border-radius:4px;cursor:pointer;font:500 11px/1.45 var(--font-ui);color:var(--dim)}
.worst-row:last-child{border-bottom:0}
.worst-row:hover{background:var(--acc-dim);color:var(--ink-2)}
.worst-row:focus-visible{outline:2px solid var(--acc);outline-offset:0}
.worst-row[aria-current="true"]{background:var(--acc-dim)}
.worst-row[data-unknown="true"]{cursor:default}
.worst-row[data-unknown="true"]:hover{background:none;color:var(--dim)}
.worst-row[data-static="true"]{cursor:default}
.worst-row[data-static="true"]:hover{background:none;color:var(--dim)}
.worst-row .wr-main{display:grid;gap:1px;min-width:0}
.worst-row .wr-head{display:flex;flex-wrap:wrap;gap:2px 6px;align-items:baseline;min-width:0}
.worst-row .wr-head b{font:600 11px/1.45 var(--font-ui);color:var(--ink-2)}
.worst-row .wr-head span{font:500 10.5px/1.45 var(--font-mono);color:var(--dim)}
.worst-row .wr-meta{font:600 10px/1.45 var(--font-mono);color:var(--ink-2);white-space:nowrap;text-align:right}
.worst-row i{display:block;font:500 10.5px/1.4 var(--font-ui);font-style:normal;color:var(--dim-2);overflow-wrap:anywhere}
.drill-list{display:grid;gap:2px;margin-top:2px}
.drill-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 8px;align-items:start;width:100%;padding:6px 2px;border-bottom:1px solid var(--line);font:500 11px/1.45 var(--font-ui);color:var(--dim)}
.drill-row:last-child{border-bottom:0}
.drill-main{display:grid;gap:2px;min-width:0}
.drill-title{all:unset;box-sizing:border-box;min-width:0;font:600 11px/1.45 var(--font-ui);color:var(--ink-2);overflow-wrap:anywhere}
button.drill-title{cursor:pointer}
button.drill-title:hover{color:var(--acc)}
button.drill-title:focus-visible{outline:2px solid var(--acc);outline-offset:1px}
button.drill-title[aria-current="true"]{color:var(--acc)}
.drill-detail{font:500 10.5px/1.4 var(--font-ui);color:var(--dim-2);overflow-wrap:anywhere}
.drill-meta{font:600 9px/1.4 var(--font-mono);color:var(--dim);text-transform:lowercase}
.drill-row[data-status="due"] .drill-meta{color:var(--acc)}
.drill-acts{display:flex;gap:4px;align-items:center;flex-wrap:wrap;justify-content:flex-end}
.drill-btn{all:unset;box-sizing:border-box;padding:4px 7px;border-radius:6px;border:1px solid var(--line-strong);background:rgba(255,255,255,.03);color:var(--ink-2);font:700 8.5px/1 var(--font-ui);letter-spacing:.06em;text-transform:lowercase;cursor:pointer;transition:border-color .15s,color .15s,background .15s}
.drill-btn:hover{border-color:var(--acc);color:var(--acc);background:var(--acc-dim)}
.drill-btn:focus-visible{outline:2px solid var(--acc);outline-offset:1px}
@media (max-width:420px){.drill-row{grid-template-columns:minmax(0,1fr)}.drill-acts{justify-content:flex-start}}
.retry-card .retry-prompt{font:600 11px/1.4 var(--font-ui);color:var(--ink-2);margin:2px 0 6px}
.retry-board{display:grid;grid-template-columns:repeat(8,1fr);width:min(232px,100%);aspect-ratio:1/1;border:1px solid var(--line-strong);border-radius:8px;overflow:hidden;margin:0 auto 6px;background:var(--surface-2)}
.retry-board[hidden]{display:none}
.retry-cell{all:unset;box-sizing:border-box;display:flex;align-items:center;justify-content:center;position:relative;cursor:pointer;font:400 clamp(13px,4.2vw,21px)/1 "Segoe UI Symbol","Noto Sans Symbols 2","DejaVu Sans",sans-serif;user-select:none}
.retry-cell.light{background:#e9e2d0}
.retry-cell.dark{background:#6f8f5f}
.retry-cell:focus-visible{outline:2px solid var(--acc);outline-offset:-2px}
.retry-cell.sel{outline:2px solid var(--acc);outline-offset:-2px}
.retry-cell.target::after{content:'';position:absolute;width:26%;height:26%;border-radius:50%;background:rgba(20,26,22,.45)}
.retry-cell.good{outline:3px solid #35ea86;outline-offset:-3px}
.retry-cell.bad{outline:3px solid #ff6f6f;outline-offset:-3px}
.retry-piece{line-height:1;pointer-events:none}
.retry-piece.w{color:#fffdf8;-webkit-text-stroke:1px #1b211d}
.retry-piece.b{color:#141a16}
.retry-msg{font:500 10.5px/1.4 var(--font-ui);color:var(--dim);min-height:14px}
.retry-msg.good{color:var(--acc)}
.retry-msg.bad{color:var(--ink-bad)}
.safe-card .card-actions{flex-wrap:wrap}
.safe-board .retry-cell{cursor:default}
.rfretry{all:unset;box-sizing:border-box;flex:none;padding:2px 6px;border-radius:5px;border:1px solid var(--line-strong);background:rgba(255,255,255,.03);color:var(--ink-2);font:700 8px/1 var(--font-ui);letter-spacing:.06em;text-transform:lowercase;cursor:pointer}
.rfretry:hover{border-color:var(--acc);color:var(--acc);background:var(--acc-dim)}
.rfretry:focus-visible{outline:2px solid var(--acc);outline-offset:1px}
.drill-forecast{display:grid;gap:4px;margin:0 0 7px}
.drill-forecast-bars{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:4px;align-items:end;height:30px;padding:0 1px;border-bottom:1px solid var(--line-strong)}
.drill-forecast-col{display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:2px;height:100%;min-width:0}
.drill-forecast-col b{font:600 8px/1 var(--font-mono);color:var(--ink-2);font-variant-numeric:tabular-nums}
.drill-forecast-col i{display:block;width:100%;max-width:16px;min-height:2px;background:var(--acc);border-radius:2px 2px 0 0;transform-origin:50% 100%;transition:transform .16s ease-out}
.drill-forecast-col[data-today="1"] i{background:var(--ink-2)}
.drill-forecast-col.zero b{color:var(--dim-2);font-weight:500}
.drill-forecast-col.zero i{background:var(--line-strong)}
.drill-forecast-caption{display:flex;align-items:baseline;justify-content:space-between;gap:6px;font:600 8px/1.3 var(--font-mono);color:var(--dim-2);text-transform:lowercase}
.drill-forecast-caption b{color:var(--acc)}
@media (prefers-reduced-motion: reduce){.drill-forecast-col i{transition:none}}
.review-tip{margin:7px 0 0;padding-left:7px;border-left:2px solid var(--acc);font:500 11.5px/1.4 var(--font-ui);color:var(--ink-2);overflow-wrap:anywhere}
.review-tip[hidden]{display:none}
.review-flags{display:flex;flex-direction:column;gap:3px;margin-top:9px}
.review-flags:empty{display:none}
.rfrow{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px;padding:4px 0;border-top:1px solid var(--line);font:500 11px/1.3 var(--font-ui);color:var(--ink-2);min-width:0}
.rfrow:first-child{border-top:0}
.rfrow .rfn{flex:none;min-width:24px;color:var(--dim);font-variant-numeric:tabular-nums}
.rfrow .rfs{flex:none;color:var(--ink);font-weight:700}
.rfrow .mq{flex:none;padding:1px 5px;border-radius:99px;border:1px solid var(--line);font:700 8.5px/1.3 var(--font-ui);letter-spacing:.05em;text-transform:lowercase}
.rfrow .mq.warn{color:var(--ink-warn);border-color:color-mix(in srgb,var(--warn) 32%,transparent)}
.rfrow .mq.bad{color:var(--ink-bad);border-color:color-mix(in srgb,var(--bad) 32%,transparent)}
.rfrow .rfc{flex:none;color:var(--ink-bad);font-variant-numeric:tabular-nums}
.rfrow .rfb{margin-left:auto;min-width:0;color:var(--dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rfrow .rfw{flex-basis:100%;padding-left:30px;color:var(--dim);font:500 10.5px/1.4 var(--font-ui);overflow-wrap:anywhere}
.opening-leak{all:unset;display:block;box-sizing:border-box;width:100%;padding:6px 2px;border-bottom:1px solid var(--line);cursor:pointer;border-radius:4px}
.opening-leak:last-child{border-bottom:0}
.opening-leak:hover{background:var(--acc-dim)}
.opening-leak:focus-visible{outline:2px solid var(--acc);outline-offset:0}
.opening-leak[aria-current="true"]{background:var(--acc-dim)}
.opening-leak .ol-top{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font:500 10px/1.45 var(--font-ui);color:var(--dim)}
.opening-leak .ol-top b{font:600 10px/1.45 var(--font-mono);color:var(--ink-2);white-space:nowrap}
.opening-leak i{display:block;margin-top:2px;font:500 11px/1.4 var(--font-ui);font-style:normal;color:var(--dim);overflow-wrap:anywhere}
.hour-cap{margin-left:0}
.hour-strip{display:grid;grid-template-columns:repeat(6,1fr);gap:5px;align-items:end;height:42px;margin:0 0 8px;padding:0 2px;border-bottom:1px solid var(--line)}
.hour-cell{display:flex;flex-direction:column;justify-content:flex-end;align-items:center;height:100%;gap:2px;min-width:0}
.hour-cell i{display:block;width:100%;max-width:32px;background:var(--acc);border-radius:1px 1px 0 0;min-height:1px}
.hour-cell.empty i{background:var(--line-strong)}
.hour-cell span{font:600 8px/1 var(--font-mono);color:var(--dim-2);white-space:nowrap;letter-spacing:-.02em}
.rating-card{margin:0;padding:0}
.rating-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.rating-head span{font:700 8px/1.4 var(--font-ui);letter-spacing:.1em;text-transform:lowercase;color:var(--dim-2)}
.rating-head b{font:600 11px/1.4 var(--font-mono);color:var(--acc)}
.rating-path{height:58px;margin:1px 0 0}
.rating-svg{display:block;width:100%;height:58px}
.rating-svg .grid{stroke:var(--line-strong);stroke-width:.5;opacity:.65}
.rating-svg .line{fill:none;stroke:var(--acc);stroke-width:1.5;vector-effect:non-scaling-stroke;stroke-linejoin:round;stroke-linecap:round}
.rating-svg .dot{fill:var(--acc)}
.rating-svg .peak{fill:var(--warn)}
.rating-meta{display:flex;justify-content:space-between;gap:5px;font:500 8px/1.4 var(--font-mono);color:var(--dim-2);letter-spacing:.01em}
.rating-meta b{color:var(--ink-2);font-weight:600}
.rating-path .empty{font:500 9px/58px var(--font-ui);color:var(--dim-2);text-align:center}
.rating-svg .point{fill:var(--dim-2);opacity:.7}
.rating-pace{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 7px;margin-top:7px;padding-top:7px;border-top:1px solid var(--line);font:500 9px/1.4 var(--font-ui);color:var(--dim-2)}
.rating-pace .rp-k{font:700 8px/1.4 var(--font-ui);letter-spacing:.1em;text-transform:lowercase;color:var(--dim-2)}
.rating-pace b{font:600 10px/1.4 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--acc)}
.rating-pace b.down{color:var(--ink-bad)}
.rating-pace b.flat{color:var(--ink-warn)}
.rating-pace .rp-note{flex:1 1 100%;min-width:0}
.side-list{display:grid;grid-template-columns:1fr 1fr;gap:4px;margin:7px 0 2px}
.opening-colors{display:grid;gap:2px;margin:4px 0 8px}
.side-row{display:grid;gap:1px;padding:5px 7px;border:1px solid var(--line);background:var(--card);font:500 10px/1.4 var(--font-ui);color:var(--dim)}
.side-row span{font:700 8px/1.4 var(--font-ui);letter-spacing:.08em;text-transform:lowercase;color:var(--dim-2)}
.side-row b{font:600 11px/1.4 var(--font-mono);color:var(--ink-2)}
.side-row i{font:600 8px/1.4 var(--font-ui);font-style:normal;color:var(--dim-2)}
.stats-filter{display:flex;gap:6px;padding:0 0 7px}
.stats-filter label{display:flex;align-items:center;gap:4px;flex:1;min-width:0;font:700 8px/1 var(--font-ui);letter-spacing:.08em;text-transform:lowercase;color:var(--dim-2)}
.stats-filter select{min-width:0;flex:1;padding:3px 4px;border-radius:5px;border:1px solid var(--line);background:var(--bg-hi);color:var(--ink-2);font:11px/1.2 var(--font-mono)}
.chart-cap{display:flex;justify-content:space-between;gap:8px;margin:0 0 6px 42px;
  font:600 9px/1.2 var(--font-ui);letter-spacing:.05em;color:var(--dim-2);text-transform:lowercase}
.chart-wrap{display:grid;grid-template-columns:34px minmax(0,1fr);gap:7px;align-items:stretch}
.chart-y{display:flex;flex-direction:column;justify-content:space-between;padding:1px 0;
  font:600 9px/1 var(--font-mono);color:var(--dim-2);text-align:right;font-variant-numeric:tabular-nums}
.chart{display:flex;align-items:flex-end;gap:4px;height:88px;padding:8px 0 0;margin:0;
  border-bottom:1px solid var(--line-strong)}
.bar{flex:1 1 0;min-width:3px;border-radius:2px 2px 0 0;background:var(--dim-2);opacity:1}
.bar.win{background:var(--acc)}
.bar.loss{background:var(--bad)}
.bar.draw{background:var(--warn)}
.bar.empty{height:2px;background:var(--line-strong)}
.chart-x{display:flex;justify-content:space-between;margin:5px 0 7px 41px;
  font:600 9px/1 var(--font-ui);letter-spacing:.05em;color:var(--dim-2);text-transform:lowercase}

/* Stats summary: three numbers on one flat strip. They answer the common
   question before the charts, and leave the detail rows for context. */
.stats-sum{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:0 0 9px;
  border:1px solid var(--line);border-radius:10px;background:var(--card)}
.stats-sum div{min-width:0;padding:9px 10px 8px;border-right:1px solid var(--line)}
.stats-sum div:last-child{border-right:0}
.stats-sum b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  font:700 21px/1.15 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--ink)}
.stats-sum span{display:block;margin-top:5px;font:700 8px/1 var(--font-ui);
  letter-spacing:.12em;text-transform:lowercase;color:var(--dim)}
.stats-record{display:flex;align-items:baseline;justify-content:space-between;gap:8px;
  margin:0 1px 9px;font:500 10px/1.4 var(--font-mono);color:var(--dim-2)}
.stats-record b{font-weight:600;color:var(--ink-2)}

/* Spread: six fixed loss bands. A taller bar is more games, so consistency
   reads as one tall centre and tilt reads as a long tail to the right. */
.spread-cap{display:flex;align-items:baseline;justify-content:space-between;gap:8px;
  margin:0 0 6px;font:700 8.5px/1.3 var(--font-ui);letter-spacing:.06em;
  text-transform:lowercase;color:var(--dim-2)}
.spread-cap b{font:600 9.5px/1.3 var(--font-mono);letter-spacing:0;text-transform:none;color:var(--acc)}
.spread-cap b.bad{color:var(--ink-bad)}
.spread-cap b.even{color:var(--dim)}
.spread-chart{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:5px;align-items:end;
  height:58px;padding:0 1px;border-bottom:1px solid var(--line-strong)}
.spread-cell{display:flex;flex-direction:column;justify-content:flex-end;align-items:center;
  gap:3px;height:100%;min-width:0}
.spread-cell b{font:600 8.5px/1 var(--font-mono);color:var(--ink-2);font-variant-numeric:tabular-nums}
.spread-cell i{display:block;width:100%;max-width:34px;min-height:2px;background:var(--acc);border-radius:2px 2px 0 0}
.spread-cell.zero b{color:var(--dim-2);font-weight:500}
.spread-cell.zero i{background:var(--line-strong)}
.spread-axis{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:5px;margin:5px 0 0;
  font:600 8px/1 var(--font-mono);color:var(--dim-2);text-align:center;font-variant-numeric:tabular-nums}

/* Length: three bands, score up the bar. A short game that scores well says
   the opening is fine; a long game that scores well says the endgame is. */
.length-chart{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;align-items:end;
  height:58px;padding:0 1px;border-bottom:1px solid var(--line-strong)}
.length-cell{display:flex;flex-direction:column;justify-content:flex-end;align-items:center;
  gap:3px;height:100%;min-width:0}
.length-cell b{font:600 8.5px/1 var(--font-mono);color:var(--ink-2);font-variant-numeric:tabular-nums}
.length-cell i{display:block;width:100%;max-width:34px;min-height:2px;background:var(--acc);border-radius:2px 2px 0 0}
.length-cell.zero b{color:var(--dim-2);font-weight:500}
.length-cell.zero i{background:var(--line-strong)}
.length-axis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin:5px 0 0;
  font:600 8px/1 var(--font-mono);color:var(--dim-2);text-align:center;font-variant-numeric:tabular-nums}

/* Blocks: four five-game slices. A tall bar is a strong block, so a top-heavy
   left side and a short right side show a night that faded. Fixed slots keep
   the shape stable; a short block says how many games it holds. */
.block-chart{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;align-items:end;
  height:60px;padding:0 1px;border-bottom:1px solid var(--line-strong)}
.block-cell{display:flex;flex-direction:column;justify-content:flex-end;align-items:center;
  gap:3px;height:100%;min-width:0}
.block-cell b{font:600 9.5px/1 var(--font-mono);color:var(--ink-2);font-variant-numeric:tabular-nums}
.block-cell i{display:block;width:100%;max-width:38px;min-height:2px;background:var(--acc);border-radius:2px 2px 0 0}
.block-cell.partial b{color:var(--dim)}
.block-cell.partial i{background:var(--dim-2)}
.block-cell.zero b{color:var(--dim-2);font-weight:500}
/* Level check: five fixed bands of play above or below the account rating. */
.level-chart{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:5px;align-items:end;
  height:60px;padding:0 1px;border-bottom:1px solid var(--line-strong)}
.level-chart .block-cell b{font-size:10px}
/* Rivals: score by opponent strength against the account rating. */
.rival-chart{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;align-items:end;
  height:60px;padding:0 1px;border-bottom:1px solid var(--line-strong)}
.rival-chart .block-cell b{font-size:10px}
.block-cell.zero i{background:var(--line-strong)}
.block-axis{display:flex;justify-content:space-between;margin:5px 0 0;
  font:600 8px/1 var(--font-ui);letter-spacing:.05em;color:var(--dim-2);text-transform:lowercase}
.session-chart{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:4px;align-items:end;
  height:60px;padding:0 1px;border-bottom:1px solid var(--line-strong)}
.session-chart .block-cell i{max-width:30px}

/* Next study: one action, not another table. The accent edge makes it the
   first thing the eye lands on after the summary. Flat surface, no shadow. */
.next{display:flex;align-items:center;gap:12px;margin:0 0 10px;padding:11px 12px 11px 14px;
  border:1px solid var(--line-strong);border-left:3px solid var(--acc);border-radius:8px;
  background:var(--card)}
.next-main{flex:1 1 auto;min-width:0}
.next-kicker{display:block;font:800 9px/1.2 var(--font-ui);letter-spacing:.12em;text-transform:lowercase;color:var(--acc)}
.next-name{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:4px;
  font:700 18px/1.15 var(--font-mono);letter-spacing:-.01em;color:var(--ink)}
.next-meta{display:block;margin-top:3px;font:500 10.5px/1.35 var(--font-ui);color:var(--dim)}
.next-act{all:unset;flex:none;padding:8px 11px;border-radius:6px;cursor:pointer;text-align:center;
  border:1px solid var(--acc);background:var(--acc);color:var(--ink-on-acc);
  font:800 9px/1 var(--font-ui);letter-spacing:.07em;text-transform:lowercase}
.next-act:hover{background:var(--acc-2);border-color:var(--acc-2)}
.next-act:disabled{background:transparent;border-color:var(--line-strong);color:var(--dim-2);cursor:default}
.next[data-state="empty"]{border-left-color:var(--line-strong)}
.next[data-state="empty"] .next-kicker{color:var(--dim-2)}
.filter-line{display:flex;align-items:center;justify-content:space-between;gap:8px;
  margin:-2px 0 10px;padding:5px 2px 6px;border-bottom:1px solid var(--line);
  font:600 9.5px/1.3 var(--font-ui);color:var(--dim)}
.filter-line[hidden]{display:none}
.filter-line b{color:var(--acc-2);font-family:var(--font-mono);font-weight:600}
.filter-clear{all:unset;flex:none;padding:3px 6px;border-radius:4px;cursor:pointer;
  color:var(--acc-2);font:700 8.5px/1.3 var(--font-ui);letter-spacing:.06em;text-transform:lowercase}
.filter-clear:hover,.filter-clear:focus-visible{background:var(--acc-dim)}
.doctor-line{display:flex;align-items:baseline;justify-content:space-between;gap:8px;
  margin:7px 0 3px;padding:5px 7px;border-radius:5px;background:rgba(255,255,255,.025);
  font:600 9.5px/1.35 var(--font-ui);color:var(--dim)}
.doctor-line[hidden]{display:none}
.doctor-line[data-state="ok"]{color:var(--acc)}
.doctor-line[data-state="warn"]{color:var(--ink-warn)}
.doctor-line[data-state="bad"]{color:var(--ink-bad)}
.card-s[data-state="checking"]{display:inline-flex;align-items:center;gap:5px;color:var(--info)}
.card-s[data-state="checking"]::before{content:'';width:8px;height:8px;border-radius:50%;
  border:1.5px solid color-mix(in srgb,var(--info) 35%,transparent);border-top-color:var(--info);
  animation:nt-spin .8s linear infinite}
.card-s[data-state="ok"]{color:var(--acc)}
.card-s[data-state="warn"]{color:var(--ink-warn)}
.card-s[data-state="bad"]{color:var(--ink-bad)}
.card.clock-card[data-state="watch"] .card-s{color:var(--ink-warn)}
.card.clock-card[data-state="low"] .card-s{color:var(--ink-bad)}
.card.clock-card[data-state="low"]::before{background:var(--bad)}
@keyframes nt-spin{to{transform:rotate(360deg)}}

/* A 360 px screen is a real target, not a squeezed desktop. The panel keeps a
   16 px gutter and the action moves under the label instead of overflowing. */
@media (max-width:380px){
  .panel{max-width:calc(100vw - 16px);border-radius:10px}
  .head{padding:12px 10px 10px;gap:7px}
  .chips{padding:0 10px 10px;gap:5px}
  .chip{padding:5px 8px;font-size:9.5px}
  .views{padding:12px 10px 14px}
  .stats-sum div{padding:9px 7px 8px}
  .stats-sum b{font-size:20px}
  .stats-sum span{font-size:7.5px;letter-spacing:.08em}
  .verdict-h b{font-size:17px}
  .verdict-f b{font-size:12px}
  .block-cell b{font-size:9px}
  .next{padding:10px;gap:8px;flex-wrap:wrap}
  .next-name{font-size:16px}
  .next-act{width:100%;padding:9px 10px}
  .card{padding:11px 10px 12px}
  .foot{padding:8px 10px}
  .foot > span:first-child{white-space:nowrap}
  .foot .made{font-size:9px;letter-spacing:.02em;white-space:nowrap}
  .opening-row{grid-template-columns:minmax(0,1fr) auto;gap:3px 8px}
  .opening-row i{grid-column:1 / -1}
}

/* Paper is the default study surface: warm stock, dark ink, one deep green.
   The six dark skins stay available in Tune. No gradient and no shadow. */
.panel[data-theme="paper"]{
  --acc:#246b46;--acc-2:#1b5537;
  --line:#ddd5c5;--line-strong:#b9ad97;
  --ink:#1c241f;--ink-2:#3b463f;--dim:#58645c;--dim-2:#626e66;
  --warn:#7a4f00;--bad:#a32626;--info:#0b5a80;
  --ink-warn:color-mix(in srgb,var(--warn) 70%,var(--ink));
  --ink-bad:color-mix(in srgb,var(--bad) 78%,var(--ink));
  --ink-on-acc:#fbf8f1;
  --card:#fbf8f1;--bg-hi:#f7f2e8;--bg-lo:#f2ede2;
  --surface-2:#f5f0e4;--surface-3:#ece5d7;--track:#e2dacb;
  --verdict-white:#fbf8f1;--verdict-black:#1b211d;
  --font-ui:Georgia,'Times New Roman',serif;
  --font-display:Georgia,'Times New Roman',serif;
  color-scheme:light;
  background:var(--bg-lo);
}
.panel[data-theme="paper"] .title{letter-spacing:.04em}
.panel[data-theme="paper"] .sub{letter-spacing:.04em}
.panel[data-theme="paper"] .head::after{background:var(--line)}
.panel[data-theme="paper"] .tab{padding:11px 3px 10px;font-size:11px;letter-spacing:.06em}
.panel[data-theme="paper"] .tabs{background:#f7f2e8;border-color:var(--line)}
.panel[data-theme="paper"] .tab:hover{background:var(--acc-dim);color:var(--acc-2)}
.panel[data-theme="paper"] .tab[aria-selected="true"]{color:var(--acc);border-bottom-color:var(--acc)}
.panel[data-theme="paper"] .txtbtn{background:#fbf8f1;border-color:var(--line)}
.panel[data-theme="paper"] .chip{background:#fbf8f1;border-color:var(--line)}
.panel[data-theme="paper"] .chip.on{background:var(--acc-dim);color:var(--acc);border-color:var(--line-strong)}
.panel[data-theme="paper"] .chip.afk.on{color:var(--acc);background:var(--acc-dim);border-color:var(--line-strong)}
.panel[data-theme="paper"] .race-line{background:#e2dacb}
.panel[data-theme="paper"] .band{background:#f7f2e8}
.panel[data-theme="paper"] .band-bar{background:#e2dacb}
.panel[data-theme="paper"] .seg button{background:#fbf8f1;border-color:var(--line)}
.panel[data-theme="paper"] .num{background:#fffdf8;color:var(--ink);border-color:var(--line-strong)}
.panel[data-theme="paper"] .sw{background:#ece5d7;border-color:var(--line-strong)}
.panel[data-theme="paper"] .sw::after{background:#8f998f}
.panel[data-theme="paper"] .sw[aria-checked="true"]{background:var(--acc-dim);border-color:var(--acc)}
.panel[data-theme="paper"] .sw[aria-checked="true"]::after{background:var(--acc)}
.panel[data-theme="paper"] .theme{border-color:var(--line-strong)}
.panel[data-theme="paper"] .th-paper i{background:#f2ede2;border-right:1px solid #ddd5c5}
.panel[data-theme="paper"] .card,
.panel[data-theme="paper"] .verdict,
.panel[data-theme="paper"] .stats-sum,
.panel[data-theme="paper"] .next{background:var(--card)}
.panel[data-theme="paper"] .row,
.panel[data-theme="paper"] .set,
.panel[data-theme="paper"] .info-row{border-bottom-color:var(--line)}
.panel[data-theme="paper"] .opening-row:hover,
.panel[data-theme="paper"] .opening-row[aria-current="true"]{background:var(--acc-dim)}
.panel[data-theme="paper"] .filter-line{border-bottom-color:var(--line)}
.panel[data-theme="paper"] .doctor-line{background:#f5f0e4}
.panel[data-theme="paper"] .card-actions .act{background:#fbf8f1;border-color:var(--line-strong)}
.panel[data-theme="paper"] .rfretry{background:#fbf8f1;border-color:var(--line-strong)}
.panel[data-theme="paper"] .retry-msg.bad{color:var(--bad)}
.panel[data-theme="paper"] .stats-sum div{border-color:var(--line)}
.panel[data-theme="paper"] .stats-record{color:var(--dim)}
.panel[data-theme="paper"] .size-hint{background:#1c241f;color:#fbf8f1;border-color:#3b463f}
.panel[data-theme="paper"] .verdict-h b{color:var(--ink)}
.panel[data-theme="paper"] .verdict-f{color:var(--dim)}

@media (max-width:380px){
  .verdict-f{flex-wrap:wrap}
  .verdict-f b{margin-left:0}
}

/* 1.141 UI pass: a calm scoresheet HUD. One accent, a four-step surface
   ladder, hairline borders, bigger labels and one primary action per view.
   Flat surfaces, no shadow. */
.panel,.panel[data-theme="carbon"]{
  --acc:#7fd48a;--acc-2:#a9e6b0;
  --acc-dim:color-mix(in srgb,var(--acc) 13%,transparent);
  --line:#22322a;--line-strong:#36493f;
  --ink:#f2f8f3;--ink-2:#cfe0d5;--dim:#9db0a4;--dim-2:#93a69a;
  --warn:#f2b84b;--bad:#ff7b72;--info:#6cc4f5;
  --ink-warn:color-mix(in srgb,var(--warn) 45%,var(--ink));
  --ink-bad:color-mix(in srgb,var(--bad) 45%,var(--ink));
  --ink-on-acc:#07130c;
  --card:#131b16;--bg-hi:#121a15;--bg-lo:#0b110e;
  --surface-2:#1a241e;--surface-3:#080d0b;--track:#223029;
  --verdict-white:#f2efe4;--verdict-black:#0a0f0c;
  --font-ui:"Segoe UI Variable Text","Segoe UI",system-ui,-apple-system,sans-serif;
  --font-display:"Bahnschrift","DIN Alternate","Segoe UI Variable Display","Segoe UI",system-ui,sans-serif;
  --font-mono:"Cascadia Mono","Cascadia Code",ui-monospace,SFMono-Regular,Consolas,monospace;
  width:400px;max-width:calc(100vw - 32px);border-radius:14px;
  background:var(--bg-lo);border:1px solid var(--line-strong);
  box-shadow:none;font:13.5px/1.45 var(--font-ui);color:var(--ink);
}
.panel[data-theme="aurora"]{--acc:#3fe0c5;--acc-2:#8ff0dd;--bg-hi:#0f1d1c;--bg-lo:#0a1514;--card:#101f1e;--surface-2:#162a28;--surface-3:#071110;--track:#1d3836;--line:#1f3a38;--line-strong:#2f5753;--ink:#eefaf7;--ink-2:#c9ece5;--dim:#93b3ae;--dim-2:#8aaba6}
.panel[data-theme="sunset"]{--acc:#f59e6b;--acc-2:#ffc09a;--bg-hi:#221512;--bg-lo:#160d0b;--card:#211512;--surface-2:#2c1c17;--surface-3:#100908;--track:#3a2620;--line:#3a2620;--line-strong:#573a30;--ink:#fff3ea;--ink-2:#f6d8c7;--dim:#b59c90;--dim-2:#ab9388}
.panel[data-theme="ice"]{--acc:#67c9e8;--acc-2:#a5e4f7;--bg-hi:#0f1b23;--bg-lo:#0a1319;--card:#0f1c24;--surface-2:#152630;--surface-3:#070f14;--track:#1b3340;--line:#1c3441;--line-strong:#2b4f62;--ink:#eefaff;--ink-2:#c9e9f6;--dim:#93aebb;--dim-2:#8aa5b2}
.panel[data-theme="violet"]{--acc:#b79bf0;--acc-2:#d6c2ff;--bg-hi:#1a1424;--bg-lo:#120d1a;--card:#191323;--surface-2:#221a30;--surface-3:#0c0812;--track:#2d2340;--line:#2d2340;--line-strong:#463665;--ink:#f7f0ff;--ink-2:#ddcbf2;--dim:#a99bb8;--dim-2:#a092b0}
.panel[data-theme="rgb"]{--card:#141019;--surface-2:#1c1624;--surface-3:#0a070e;--track:#2a2136;--line:color-mix(in srgb,var(--acc) 22%,transparent);--line-strong:color-mix(in srgb,var(--acc) 40%,transparent);--ink:#f6f7ff;--ink-2:#d9dcf0;--dim:#a3a6bd;--dim-2:#9a9db4;--nt-hue-period:6s;animation:nt-boot .42s cubic-bezier(.2,.9,.25,1) both,nt-rgb-hue var(--nt-hue-period) linear infinite}

/* Header: mark, name, state, then the three window buttons. */
.head{padding:12px 14px 8px;gap:8px;align-items:center}
.head::after{display:none}
.mark{width:32px;height:32px;border-radius:10px;background:var(--acc-dim);border:1px solid color-mix(in srgb,var(--acc) 30%,transparent);color:var(--acc)}
.mark svg{width:19px;height:19px}
.mark .dot{width:8px;height:8px;right:-3px;top:-3px;outline:2px solid var(--bg-lo);background:var(--dim-2)}
.panel[data-state="running"] .mark .dot{background:var(--acc);animation:nt-pulse 1.7s ease-in-out infinite}
.panel[data-state="paused"] .mark .dot{background:var(--warn)}
.panel[data-state="warn"] .mark .dot{background:var(--bad)}
.brand{min-width:0}
.title{font:700 14px/1.1 var(--font-display);letter-spacing:.05em;text-transform:lowercase;color:var(--ink)}
.sub{margin-top:3px;font:600 10px/1 var(--font-ui);letter-spacing:.03em;text-transform:lowercase;color:var(--dim-2)}
.sub b{color:var(--acc-2)}
.state-pill{flex:none;display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 9px;border-radius:999px;border:1px solid var(--line);background:var(--surface-2);color:var(--ink-2);font:700 10px/1 var(--font-ui);letter-spacing:.02em;text-transform:lowercase;white-space:nowrap}
.state-pill::before{content:'';width:6px;height:6px;border-radius:50%;background:var(--dim-2)}
.state-pill[data-state="running"]{color:var(--acc-2);border-color:color-mix(in srgb,var(--acc) 34%,transparent);background:var(--acc-dim)}
.state-pill[data-state="running"]::before{background:var(--acc);animation:nt-pulse 1.7s ease-in-out infinite}
.state-pill[data-state="paused"]{color:var(--ink-warn);border-color:color-mix(in srgb,var(--warn) 30%,transparent);background:color-mix(in srgb,var(--warn) 8%,var(--surface-2))}
.state-pill[data-state="paused"]::before{background:var(--warn)}
.state-pill[data-state="warn"]{color:var(--ink-bad);border-color:color-mix(in srgb,var(--bad) 30%,transparent);background:color-mix(in srgb,var(--bad) 8%,var(--surface-2))}
.state-pill[data-state="warn"]::before{background:var(--bad)}
.head:has(.upd:not([hidden])) .state-pill{display:none}
.txtbtn{min-width:0;height:28px;padding:0 9px;border-radius:8px;background:var(--surface-2);border:1px solid var(--line);color:var(--dim);font:700 10.5px/1 var(--font-ui);letter-spacing:.02em;text-transform:lowercase;transition:color .15s,background .15s,border-color .15s,transform .12s}
.txtbtn:hover{color:var(--ink);background:color-mix(in srgb,var(--acc) 10%,var(--surface-2));border-color:var(--line-strong)}
.txtbtn:active{transform:scale(.95)}
.txtbtn.stop{color:var(--ink-bad);border-color:color-mix(in srgb,var(--bad) 26%,var(--line));background:color-mix(in srgb,var(--bad) 8%,var(--surface-2))}
.txtbtn.stop:hover{color:var(--bad);background:color-mix(in srgb,var(--bad) 16%,var(--surface-2));border-color:color-mix(in srgb,var(--bad) 48%,transparent)}
.upd{height:24px;padding:0 8px;font-size:10px;border-radius:999px}
.upd span{font-size:9.5px;letter-spacing:.03em}

/* Mode bar: the Simple / Advanced switch sits in the header block. */
.mode-bar{display:flex;align-items:center;gap:10px;padding:0 14px 10px;border-bottom:1px solid var(--line)}
.mode-toggle{display:inline-flex;align-items:center;gap:7px;height:28px;padding:0 10px 0 8px;border-radius:999px;background:var(--surface-2);border:1px solid var(--line);color:var(--dim);font:700 10.5px/1 var(--font-ui);letter-spacing:.02em;text-transform:lowercase;cursor:pointer;transition:color .15s,background .15s,border-color .15s,transform .12s}
.mode-toggle:hover{color:var(--ink);border-color:var(--line-strong);background:color-mix(in srgb,var(--acc) 8%,var(--surface-2))}
.mode-toggle:active{transform:scale(.97)}
.mode-toggle .mode-k{color:color-mix(in srgb,currentColor 60%,transparent)}
.mode-toggle .mode-v{color:var(--ink-2)}
.mode-toggle[aria-pressed="true"]{color:var(--acc-2);background:var(--acc-dim);border-color:color-mix(in srgb,var(--acc) 36%,transparent)}
.mode-toggle[aria-pressed="true"] .mode-v{color:var(--acc-2)}
.mode-track{position:relative;flex:none;width:28px;height:16px;border-radius:999px;background:var(--track);border:1px solid var(--line);transition:background .2s,border-color .2s}
.mode-track i{position:absolute;top:2px;left:2px;width:10px;height:10px;border-radius:50%;background:var(--dim-2);transition:transform .22s cubic-bezier(.34,1.4,.5,1),background .2s}
.mode-toggle[aria-pressed="true"] .mode-track{background:color-mix(in srgb,var(--acc) 22%,var(--track));border-color:color-mix(in srgb,var(--acc) 50%,transparent)}
.mode-toggle[aria-pressed="true"] .mode-track i{transform:translateX(12px);background:var(--acc)}
.mode-hint{flex:1 1 auto;min-width:0;text-align:right;font:600 10px/1.2 var(--font-ui);letter-spacing:.01em;color:var(--dim-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.panel[data-mode="simple"] .mode-hint::after{content:'eval · best move · lines'}
.panel[data-mode="advanced"] .mode-hint::after{content:'every card and setting'}

/* Chips: one row of quiet pills. Only the primary action is a solid fill. */
.chips{display:flex;align-items:center;gap:6px;padding:0 14px 10px;flex-wrap:nowrap}
.chip{display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 10px;border-radius:999px;background:var(--surface-2);border:1px solid var(--line);color:var(--dim);font:700 10.5px/1 var(--font-ui);letter-spacing:.02em;text-transform:lowercase;transition:color .15s,background .15s,border-color .15s,transform .12s}
.chip:hover{color:var(--ink);border-color:var(--line-strong);background:color-mix(in srgb,var(--acc) 8%,var(--surface-2))}
.chip:active{transform:scale(.96)}
.chip .k{color:color-mix(in srgb,currentColor 60%,transparent);margin-right:0}
.chip.on{color:var(--acc-2);background:var(--acc-dim);border-color:color-mix(in srgb,var(--acc) 36%,transparent)}
.chip.afk.on{color:var(--acc-2);background:var(--acc-dim);border-color:color-mix(in srgb,var(--acc) 40%,transparent)}
.chip.legit{cursor:default;color:var(--dim-2);border-style:solid;background:transparent}
.chip.legit::before{content:'';width:5px;height:5px;border-radius:50%;background:var(--acc);opacity:.75;flex:none}
.chip.legit:hover{color:var(--dim-2);border-color:var(--line);background:transparent}
.chip.auto:not(.on){color:var(--ink-warn);border-color:color-mix(in srgb,var(--warn) 34%,transparent);background:color-mix(in srgb,var(--warn) 8%,var(--surface-2))}
.chip-dot{width:6px;height:6px;border-radius:50%;background:var(--dim-2);flex:none}
.chip.on .chip-dot{background:var(--acc)}
.chip.afk.on .chip-dot{background:var(--acc)}
.chip.auto:not(.on) .chip-dot{background:var(--warn)}
.pace{margin-left:auto;font:600 10px/1 var(--font-mono);letter-spacing:.02em;color:var(--dim-2);font-variant-numeric:tabular-nums;padding:4px 7px;border-radius:7px;background:var(--surface-3);border:1px solid var(--line);min-width:30px;text-align:center}

/* Rail: a segmented control with a thumb that slides on transform. */
.tabs{position:relative;flex:none;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:0;margin:0 14px 12px;padding:3px;border:1px solid var(--line);border-radius:11px;background:var(--surface-3);overflow:hidden}
.tabs::after{content:'';position:absolute;top:3px;bottom:3px;left:3px;width:calc((100% - 6px) / 4);border-radius:8px;background:var(--acc-dim);border:1px solid color-mix(in srgb,var(--acc) 34%,transparent);transform:translateX(calc(var(--rail-index,0) * 100%));transition:transform .24s cubic-bezier(.2,.9,.25,1);pointer-events:none}
.tabs[data-index="0"]{--rail-index:0}
.tabs[data-index="1"]{--rail-index:1}
.tabs[data-index="2"]{--rail-index:2}
.tabs[data-index="3"]{--rail-index:3}
.tab{position:relative;z-index:1;padding:8px 4px;border:0;border-radius:8px;text-align:center;color:var(--dim);font:700 11px/1.2 var(--font-ui);letter-spacing:.03em;text-transform:lowercase;background:transparent;transition:color .15s}
.tab:hover{color:var(--ink);background:transparent}
.tab[aria-selected="true"]{color:var(--acc-2);border-bottom-color:transparent}
.tab:focus-visible{outline:2px solid var(--acc);outline-offset:-2px}
.tab:active{transform:none}
.panel[data-mode="simple"] .tabs{grid-template-columns:1fr}
.panel[data-mode="simple"] .tabs::after{display:none}
.panel[data-mode="simple"] .tab[data-tab-btn="live"]{color:var(--acc-2);background:var(--acc-dim);border-radius:8px}

/* Views and cards: hairline borders, a quiet hover, no shadow. */
.views{padding:0 14px 14px;scrollbar-gutter:stable}
.views::-webkit-scrollbar{width:8px}
.views::-webkit-scrollbar-thumb{background:var(--line-strong);border-radius:99px;border:2px solid var(--bg-lo)}
.views::-webkit-scrollbar-track{background:transparent}
.view-head{margin:0 2px 10px;padding-bottom:8px;border-bottom:1px solid var(--line)}
.view-head span{font:700 11px/1 var(--font-ui);letter-spacing:.06em;text-transform:lowercase;color:var(--acc-2)}
.view-head span::before{width:6px;height:6px;border-radius:2px;background:var(--acc)}
.view-head b{font:600 10px/1.2 var(--font-ui);letter-spacing:.01em;color:var(--dim-2)}
.card{position:relative;margin-bottom:10px;padding:12px 12px 13px;border-radius:12px;background:var(--card);border:1px solid var(--line);transition:border-color .18s}
.card:hover{border-color:var(--line-strong);box-shadow:none}
.card::before{display:none}
.card-h{gap:4px 8px;margin-bottom:10px;align-items:baseline}
.card-t{font:700 11px/1.2 var(--font-ui);letter-spacing:.06em;text-transform:lowercase;color:var(--ink)}
.card-s{font:600 10px/1.2 var(--font-ui);letter-spacing:.01em;color:var(--dim-2)}
.card-age{margin-left:auto;font:600 10px/1.2 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--dim-2)}

/* Live: the move strip and the verdict card are the hero. */
.race-line{margin:0 14px}
.move-status{margin:0 0 10px;padding:8px 10px;border-radius:10px;background:var(--surface-2);border:1px solid var(--line);font:600 11.5px/1.2 var(--font-ui);color:var(--dim);gap:8px}
.move-status b{font:700 12px/1.2 var(--font-ui);color:var(--ink)}
.move-status .move-detail{font:600 10.5px/1.2 var(--font-mono);color:var(--dim-2);font-variant-numeric:tabular-nums}
.move-dot{width:7px;height:7px}
.move-status[data-tone="you"]{border-color:color-mix(in srgb,var(--acc) 34%,transparent);background:var(--acc-dim)}
.move-status[data-tone="you"] b{color:var(--acc-2)}
.move-status[data-tone="you"] .move-dot{background:var(--acc);animation:nt-pulse 1.7s ease-in-out infinite}
.move-status[data-tone="warn"]{border-color:color-mix(in srgb,var(--warn) 34%,transparent);background:color-mix(in srgb,var(--warn) 8%,var(--surface-2))}
.move-status[data-tone="warn"] .move-dot{background:var(--warn)}

.verdict{gap:9px;margin:0 0 10px;padding:12px;border-radius:12px;background:var(--card);border:1px solid var(--line)}
.verdict-h{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:baseline;gap:8px}
.verdict-h span{font:700 10px/1 var(--font-ui);letter-spacing:.06em;text-transform:lowercase;color:var(--dim-2)}
.verdict-h b{font:700 21px/1.05 var(--font-display);letter-spacing:.01em;color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.verdict-h b.verdict-cp{font:700 15px/1 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--acc-2)}
.verdict-bar{height:14px;border-radius:5px;background:var(--verdict-black);border:1px solid var(--line-strong);overflow:hidden}
.verdict-bar i{background:var(--verdict-white);transition:width .35s cubic-bezier(.2,.9,.25,1)}
.verdict-mid{width:2px;background:var(--acc);opacity:1;left:calc(50% - 1px)}
.verdict-ends{display:flex;justify-content:space-between;margin-top:-2px;font:700 9.5px/1 var(--font-ui);letter-spacing:.06em;text-transform:lowercase;color:var(--dim-2)}
.verdict-f{font:600 12px/1.35 var(--font-ui);color:var(--ink-2)}
.verdict-x{padding-top:8px;border-top:1px solid var(--line);font:500 11.5px/1.4 var(--font-ui);color:var(--dim)}
.verdict-x[data-dup="true"]{display:none}
.verdict[data-state="loading"] .verdict-h b{color:var(--info)}
.verdict[data-state="loading"] .verdict-h b:first-of-type::before{content:'';display:inline-block;width:9px;height:9px;margin-right:7px;border-radius:50%;border:1.5px solid color-mix(in srgb,var(--info) 35%,transparent);border-top-color:var(--info);animation:nt-spin .8s linear infinite;vertical-align:1px}
.verdict[data-state="loading"] .verdict-bar i{animation:nt-pulse 1.4s ease-in-out infinite}
.verdict[data-state="error"] .verdict-h b{color:var(--ink-bad)}
.verdict[data-state="idle"] .verdict-bar i{background:var(--line-strong)}

.evalgraph{margin:0 0 10px;padding:10px 12px 8px;border-radius:12px;background:var(--card);border:1px solid var(--line)}
.eg-h span{font:700 10px/1 var(--font-ui);letter-spacing:.06em;text-transform:lowercase;color:var(--dim-2)}
.eg-h b{font:700 12px/1 var(--font-mono);color:var(--acc-2)}
.eg-svg{height:54px}

.hero{display:grid;grid-template-columns:1fr 1px 1fr;align-items:center;margin:0 0 10px;padding:12px 8px;border-radius:12px;background:var(--card);border:1px solid var(--line)}
.stat b{font:700 34px/1 var(--font-display);letter-spacing:-.01em;font-variant-numeric:tabular-nums;color:var(--ink)}
.stat b.good{color:var(--acc)}
.stat b.bad{color:var(--ink-bad)}
.stat b.mid{font-size:24px;font-family:var(--font-mono);letter-spacing:-.02em}
.stat span{margin-top:7px;font:700 10px/1 var(--font-ui);letter-spacing:.08em;text-transform:lowercase;color:var(--dim-2)}
.sep{height:40px;background:var(--line)}

.band{margin:0 0 10px;padding:10px 12px;border-radius:12px;background:var(--card);border:1px solid var(--line);gap:6px}
.band-h{font:700 10px/1 var(--font-ui);letter-spacing:.06em;text-transform:lowercase;color:var(--dim-2)}
.band-h b{font:700 13px/1 var(--font-mono);color:var(--acc-2)}
.band-bar{height:6px;border-radius:99px;background:var(--track)}
.band-bar i{background:var(--acc);transition:transform .3s cubic-bezier(.2,.9,.25,1)}
.band-f{font:600 10px/1 var(--font-mono);color:var(--dim-2)}
.band-f b{color:var(--ink-2)}

.lines{gap:4px}
.line{gap:10px;font:12.5px/1.5 var(--font-mono);padding:5px 8px;border-radius:8px;background:var(--surface-3);border:1px solid transparent}
.line b{min-width:52px;font-weight:700;color:var(--dim-2);font-variant-numeric:tabular-nums}
.line:first-child{background:var(--acc-dim);border-color:color-mix(in srgb,var(--acc) 26%,transparent)}
.line:first-child b{color:var(--acc-2)}
.line span{color:var(--ink-2)}
.line:first-child span{color:var(--ink)}
.empty{font:500 11.5px/1.45 var(--font-ui);color:var(--dim)}

.card-actions{gap:8px;padding:10px 0 0}
.card-actions .act{flex:1;min-height:30px;padding:7px 10px;border-radius:8px;border:1px solid var(--line-strong);background:var(--surface-2);color:var(--ink-2);font:700 10.5px/1.2 var(--font-ui);letter-spacing:.02em;text-transform:lowercase;text-align:center;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center;justify-content:center;transition:color .15s,background .15s,border-color .15s,transform .12s}
.card-actions .act:hover{border-color:var(--acc);color:var(--acc-2);background:var(--acc-dim)}
.card-actions .act:active{transform:scale(.98)}

/* Rows and settings: label on the left, tabular value on the right. */
.rows{gap:0;margin-top:0}
.row{padding:6px 0;font:500 12px/1.4 var(--font-ui);color:var(--dim);gap:12px;border-bottom:1px solid color-mix(in srgb,var(--ink) 6%,transparent)}
.row b{font:600 12px/1.4 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--ink-2)}
.row b.good{color:var(--acc-2)}
.row b.warn{color:var(--ink-warn)}
.row b.bad{color:var(--ink-bad)}
.info-row{padding:6px 0;font:500 12px/1.45 var(--font-ui);color:var(--dim);border-bottom:1px solid color-mix(in srgb,var(--ink) 6%,transparent)}
.info-row b{font:600 11.5px/1.45 var(--font-mono);color:var(--ink-2)}
.info-row a{color:var(--acc-2);text-decoration:none;border-bottom:1px dotted color-mix(in srgb,var(--acc) 55%,transparent)}
.info-row a:hover{color:var(--acc)}

.set{padding:6px 0;gap:10px;border-bottom:1px solid color-mix(in srgb,var(--ink) 6%,transparent)}
.set-lbl{font:500 12px/1.35 var(--font-ui);color:var(--ink-2)}
.set-lbl i{font-size:10px;color:var(--dim-2);letter-spacing:.01em;margin-top:1px}
.set-val{gap:8px}
.set-on{padding:3px 7px;border-radius:999px;background:var(--acc-dim);border:1px solid color-mix(in srgb,var(--acc) 28%,transparent);font:700 9.5px/1 var(--font-ui);letter-spacing:.04em;text-transform:lowercase;color:var(--acc-2)}
.num{width:72px;height:30px;padding:0 8px;border-radius:8px;border:1px solid var(--line);background:var(--surface-3);color:var(--ink);font:600 12px/1.4 var(--font-mono);font-variant-numeric:tabular-nums;text-align:right;color-scheme:dark;transition:border-color .15s,background .15s}
.num:hover{border-color:var(--line-strong)}
.num:focus-visible{outline:2px solid var(--acc);outline-offset:1px;border-color:var(--acc)}
.sw{box-sizing:border-box;width:40px;height:22px;border-radius:999px;background:var(--track);border:1px solid var(--line);transition:background .2s,border-color .2s}
.sw::after{top:2px;left:2px;width:16px;height:16px;background:var(--dim-2);transition:transform .22s cubic-bezier(.34,1.4,.5,1),background .2s}
.sw[aria-checked="true"]{background:var(--acc-dim);border-color:color-mix(in srgb,var(--acc) 50%,transparent)}
.sw[aria-checked="true"]::after{transform:translateX(18px);background:var(--acc)}

.themes{display:grid;gap:8px;margin:2px 0 0}
.theme-tools{display:flex;gap:8px}
.theme-tools .theme-toggle{flex:1;height:30px;padding:0 10px;border-radius:8px;border:1px solid var(--line-strong);background:var(--surface-2);color:var(--ink-2);font:700 10.5px/1 var(--font-ui);letter-spacing:.02em;text-transform:lowercase;cursor:pointer;transition:color .15s,background .15s,border-color .15s,transform .12s}
.theme-tools .theme-toggle:hover{color:var(--ink);border-color:var(--acc);background:var(--acc-dim)}
.theme-tools .theme-toggle:active{transform:scale(.98)}
.theme-row{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px}
.theme{box-sizing:border-box;position:relative;height:28px;border-radius:8px;border:1px solid var(--line-strong);overflow:hidden;cursor:pointer;transition:transform .12s,border-color .15s}
.theme:hover{transform:translateY(-1px);border-color:var(--ink-2)}
.theme:active{transform:scale(.96)}
.theme[aria-pressed="true"]{outline:2px solid var(--acc);outline-offset:2px;border-color:var(--acc)}
.th-paper i{background:#f2ede2}
.th-carbon i{background:#7fd48a}
.th-aurora i{background:#3fe0c5}
.th-sunset i{background:#f59e6b}
.th-ice i{background:#67c9e8}
.th-violet i{background:#b79bf0}
.th-rgb i{background:hsl(var(--nt-hue,0) 88% 62%)}

/* Stats: summary, next study, charts and rows. */
.stats-sum{margin:0 0 10px;border-radius:12px;border:1px solid var(--line);background:var(--card);overflow:hidden}
.stats-sum div{padding:10px 12px}
.stats-sum b{font:700 22px/1.1 var(--font-display);font-variant-numeric:tabular-nums;color:var(--ink)}
.stats-sum span{margin-top:6px;font:700 10px/1 var(--font-ui);letter-spacing:.06em;text-transform:lowercase;color:var(--dim-2)}
.stats-record{margin:0 2px 10px;font:500 10.5px/1.4 var(--font-mono);color:var(--dim-2)}
.next{margin:0 0 10px;padding:12px 12px 12px 14px;border-radius:12px;border:1px solid var(--line-strong);border-left:3px solid var(--acc);background:var(--card);gap:12px}
.next-kicker{font:700 10px/1.2 var(--font-ui);letter-spacing:.06em;text-transform:lowercase;color:var(--acc-2)}
.next-name{margin-top:4px;font:700 18px/1.15 var(--font-display);color:var(--ink)}
.next-meta{margin-top:4px;font:500 11px/1.35 var(--font-ui);color:var(--dim)}
.next-act{box-sizing:border-box;min-height:34px;padding:8px 12px;border-radius:8px;border:1px solid var(--acc);background:var(--acc);color:var(--ink-on-acc);font:700 10.5px/1 var(--font-ui);letter-spacing:.03em;text-transform:lowercase;transition:background .15s,border-color .15s,transform .12s}
.next-act:hover{background:var(--acc-2);border-color:var(--acc-2)}
.next-act:active{transform:scale(.98)}
.next-act:disabled{background:transparent;border-color:var(--line-strong);color:var(--dim-2);cursor:default}
.next[data-state="loading"] .next-name{color:var(--dim)}
.next[data-state="loading"] .next-kicker::after{content:'';display:inline-block;width:8px;height:8px;margin-left:6px;border-radius:50%;border:1.5px solid color-mix(in srgb,var(--acc) 35%,transparent);border-top-color:var(--acc);animation:nt-spin .8s linear infinite;vertical-align:0}

.chart-cap,.chart-x,.block-axis,.spread-axis,.length-axis{font-size:10px;color:var(--dim-2)}
.chart-y{font-size:10px}
.chart{height:88px;border-bottom:1px solid var(--line-strong)}
.bar{border-radius:3px 3px 0 0}
.spread-cap{font-size:10.5px;color:var(--dim-2)}
.spread-cap b{font-size:11px}
.spread-cell b,.length-cell b,.block-cell b{font-size:10px}
.hour-cell span{font-size:9px}
.opening-row{font-size:11px;padding:5px 4px;border-radius:6px}
.opening-row b{font-size:11px}
.opening-row i{font-size:9.5px}
.worst-row{font-size:11.5px;padding:6px 4px;border-radius:6px}
.worst-row .wr-head b{font-size:11.5px}
.worst-row .wr-meta{font-size:10.5px}
.drill-row{font-size:11.5px;padding:6px 4px}
.drill-title{font-size:11.5px}
.drill-detail{font-size:11px}
.side-row{font-size:11px;padding:6px 8px;border-radius:9px}
.side-row b{font-size:12px}
.rating-head span{font-size:10px}
.rating-head b{font-size:12px}
.rating-meta{font-size:10px}
.rating-pace{font-size:10px}
.rating-pace b{font-size:11px}
.review-tip{font-size:12px}
.rfrow{font-size:11.5px}
.rfrow .rfw{font-size:11px}
.opening-leak{padding:6px 4px;border-radius:6px}
.opening-leak .ol-top{font-size:11px}
.opening-leak .ol-top b{font-size:11px}
.opening-leak i{font-size:11.5px}
.mlrow{padding:4px 0}
.mlrow b{font-size:10px}
.mlrow .msan{font-size:12px}
.mlrow .mop{font-size:10px}
.mlrow .mq{font-size:9px;padding:2px 6px}
.mlrow .mcp{font-size:10px}
.mlacc-row{font-size:11px}
.mlacc-row b{font-size:11px}
.mlsum{font-size:10.5px}
.mlsum[data-state="playing"],.mlsum[data-state="next"],.mlsum[data-state="saved"]{color:var(--acc-2)}
.mlsum[data-state="paused"]{color:var(--ink-warn)}
.mlsum[data-state="played"]{color:var(--ink-2)}
.upd-note{font-size:11px;line-height:1.45}
.doctor-line{font-size:10.5px}
.kbd{font-size:10px;padding:2px 6px;border-bottom-width:2px}

/* Bottom dock: the last two events, then the status line and the credit.
   The warning wraps to its own row so it never fights the credit. */
.history{padding:5px 14px 4px;border-top:1px solid var(--line);background:var(--surface-3);font:500 10px/1.4 var(--font-mono);color:var(--dim-2);gap:2px}
.history[hidden]{display:none}
.history span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.history b{color:var(--dim);font-weight:600;margin-right:6px}
.foot{display:flex;align-items:center;flex-wrap:wrap;gap:3px 8px;padding:8px 22px 8px 14px;border-top:1px solid var(--line);background:var(--surface-3);font:600 10px/1.3 var(--font-mono);letter-spacing:.01em;text-transform:lowercase;color:var(--dim-2)}
.foot > span:first-child{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.foot .made{flex:none;white-space:nowrap;font:600 10px/1.3 var(--font-ui);letter-spacing:.01em;color:var(--dim-2)}
.foot .warnline{flex:1 1 100%;order:3;min-width:0;text-align:left;white-space:normal;overflow:visible;font:600 10px/1.35 var(--font-ui);color:var(--ink-warn)}
.foot .warnline:empty{display:none}
.resize{width:18px;height:18px;right:2px;bottom:2px;opacity:.7}
.resize:hover,.resize:focus-visible{opacity:1;border-color:var(--acc)}

/* Paper: the same layout on warm stock with dark ink. */
.panel[data-theme="paper"] .mode-toggle{background:var(--surface-2);border-color:var(--line);color:var(--dim)}
.panel[data-theme="paper"] .mode-toggle:hover{background:var(--acc-dim);color:var(--acc);border-color:var(--line-strong)}
.panel[data-theme="paper"] .mode-toggle[aria-pressed="true"]{background:var(--acc-dim);color:var(--acc);border-color:var(--line-strong)}
.panel[data-theme="paper"] .mode-toggle[aria-pressed="true"] .mode-v{color:var(--acc)}
.panel[data-theme="paper"] .mode-track{background:var(--track);border-color:var(--line-strong)}
.panel[data-theme="paper"] .mode-track i{background:#8f998f}
.panel[data-theme="paper"] .mode-toggle[aria-pressed="true"] .mode-track{background:var(--acc-dim);border-color:var(--acc)}
.panel[data-theme="paper"] .mode-toggle[aria-pressed="true"] .mode-track i{background:var(--acc)}
.panel[data-theme="paper"] .mode-hint{color:var(--dim)}
.panel[data-theme="paper"] .state-pill{background:var(--surface-2);border-color:var(--line);color:var(--ink-2)}
.panel[data-theme="paper"] .state-pill[data-state="running"]{color:var(--acc);background:var(--acc-dim);border-color:var(--line-strong)}
.panel[data-theme="paper"] .state-pill[data-state="paused"]{color:var(--ink-warn);background:color-mix(in srgb,var(--warn) 8%,var(--surface-2));border-color:color-mix(in srgb,var(--warn) 34%,var(--line))}
.panel[data-theme="paper"] .state-pill[data-state="warn"]{color:var(--ink-bad);background:color-mix(in srgb,var(--bad) 8%,var(--surface-2));border-color:color-mix(in srgb,var(--bad) 34%,var(--line))}
.panel[data-theme="paper"] .txtbtn{background:var(--surface-2);border-color:var(--line)}
.panel[data-theme="paper"] .txtbtn:hover{background:var(--acc-dim);color:var(--acc);border-color:var(--line-strong)}
.panel[data-theme="paper"] .txtbtn.stop{color:var(--ink-bad);background:color-mix(in srgb,var(--bad) 8%,var(--surface-2));border-color:color-mix(in srgb,var(--bad) 30%,var(--line))}
.panel[data-theme="paper"] .chip{background:var(--surface-2);border-color:var(--line)}
.panel[data-theme="paper"] .chip:hover{background:var(--acc-dim);color:var(--acc);border-color:var(--line-strong)}
.panel[data-theme="paper"] .chip.on{background:var(--acc-dim);color:var(--acc);border-color:var(--line-strong)}
.panel[data-theme="paper"] .chip.afk.on{color:var(--acc);background:var(--acc-dim);border-color:var(--line-strong)}
.panel[data-theme="paper"] .chip.legit{background:transparent;color:var(--dim-2);border-color:var(--line)}
.panel[data-theme="paper"] .chip.legit::before{background:var(--acc)}
.panel[data-theme="paper"] .chip.auto:not(.on){color:var(--ink-warn);background:color-mix(in srgb,var(--warn) 8%,var(--surface-2));border-color:color-mix(in srgb,var(--warn) 40%,var(--line))}
.panel[data-theme="paper"] .pace{background:var(--surface-2);border-color:var(--line);color:var(--dim)}
.panel[data-theme="paper"] .tabs{background:var(--surface-3);border-color:var(--line)}
.panel[data-theme="paper"] .tabs::after{background:var(--acc-dim);border-color:var(--line-strong)}
.panel[data-theme="paper"] .tab{padding:8px 4px;font-size:11px;letter-spacing:.03em}
.panel[data-theme="paper"] .tab[aria-selected="true"]{color:var(--acc)}
.panel[data-theme="paper"] .num{background:#fffdf8;color:var(--ink);border-color:var(--line-strong)}
.panel[data-theme="paper"] .sw{background:var(--track);border-color:var(--line-strong)}
.panel[data-theme="paper"] .sw::after{background:#8f998f}
.panel[data-theme="paper"] .sw[aria-checked="true"]{background:var(--acc-dim);border-color:var(--acc)}
.panel[data-theme="paper"] .sw[aria-checked="true"]::after{background:var(--acc)}
.panel[data-theme="paper"] .set-on{background:var(--acc-dim);border-color:var(--line-strong);color:var(--acc)}
.panel[data-theme="paper"] .theme-tools .theme-toggle{background:var(--surface-2);border-color:var(--line-strong);color:var(--ink-2)}
.panel[data-theme="paper"] .theme-tools .theme-toggle:hover{background:var(--acc-dim);color:var(--acc);border-color:var(--acc)}
.panel[data-theme="paper"] .card-actions .act{background:var(--surface-2);border-color:var(--line-strong)}
.panel[data-theme="paper"] .card-actions .act:hover{background:var(--acc-dim);color:var(--acc);border-color:var(--acc)}
.panel[data-theme="paper"] .line{background:var(--surface-3)}
.panel[data-theme="paper"] .line:first-child{background:var(--acc-dim);border-color:var(--line-strong)}
.panel[data-theme="paper"] .move-status{background:var(--surface-2)}
.panel[data-theme="paper"] .move-status[data-tone="you"]{background:var(--acc-dim);border-color:var(--line-strong)}
.panel[data-theme="paper"] .history{background:var(--surface-3);border-top-color:var(--line);color:var(--dim)}
.panel[data-theme="paper"] .history b{color:var(--dim-2)}
.panel[data-theme="paper"] .foot{background:var(--surface-3)}
.panel[data-theme="paper"] .verdict-bar{border-color:var(--line-strong)}
.panel[data-theme="paper"] .verdict-h b{color:var(--ink)}
.panel[data-theme="paper"] .verdict-h b.verdict-cp{color:var(--acc)}
.panel[data-theme="paper"] .verdict-f{color:var(--ink-2)}
.panel[data-theme="paper"] .verdict-x{color:var(--dim)}
.panel[data-theme="paper"] .next[data-state="loading"] .next-name{color:var(--dim)}

/* 1.142: the confidence line under the engine lines. It sits in the Lines
   card, so Simple and Advanced both show it. */
.conf{margin:7px 0 0;font:600 10.5px/1.45 var(--font-ui);color:var(--dim-2);overflow-wrap:anywhere}
.conf[data-state="ready"]{color:var(--ink-2)}
.conf[data-state="clear"]{color:var(--acc-2)}
.panel[data-theme="paper"] .conf{color:var(--dim)}
.panel[data-theme="paper"] .conf[data-state="ready"]{color:var(--ink-2)}
.panel[data-theme="paper"] .conf[data-state="clear"]{color:var(--acc)}

/* 1.143: the win, draw and loss chances line under the confidence line. */
.wdl{margin:4px 0 0;font:600 10.5px/1.45 var(--font-ui);color:var(--dim-2);overflow-wrap:anywhere}
.wdl[data-state="ready"]{color:var(--ink-2)}
.panel[data-theme="paper"] .wdl{color:var(--dim)}
.panel[data-theme="paper"] .wdl[data-state="ready"]{color:var(--ink-2)}

/* 1.151: the opening tree and the mistake squares heatmap. */
.tree-line{margin:4px 0 2px;font:600 11px/1.45 var(--font-mono);color:var(--ink-2);overflow-wrap:anywhere}
.tree-bar{display:flex;align-items:center;gap:6px;margin:7px 0 2px;flex-wrap:wrap}
.tree-bar .act{flex:0 0 auto;min-height:26px;padding:4px 9px;border-radius:7px;border:1px solid var(--line-strong);background:var(--surface-2);color:var(--ink-2);font:700 9px/1 var(--font-ui);letter-spacing:.04em;text-transform:lowercase;cursor:pointer}
.tree-bar .act:hover{border-color:var(--acc);color:var(--acc)}
.tree-bar .act:focus-visible{outline:2px solid var(--acc);outline-offset:1px}
.tree-bar .act[disabled]{opacity:.4;cursor:default}
.tree-bar .act[disabled]:hover{border-color:var(--line-strong);color:var(--ink-2)}
.tree-hint{font:500 9.5px/1.4 var(--font-ui);color:var(--dim-2)}
.tree-moves{display:flex;flex-direction:column;margin-top:4px}
.tree-move{all:unset;display:grid;grid-template-columns:minmax(42px,auto) auto minmax(0,1fr);gap:8px;align-items:baseline;padding:5px 3px;border-bottom:1px solid var(--line);cursor:pointer;border-radius:5px}
.tree-move:last-child{border-bottom:0}
.tree-move:hover{background:var(--acc-dim)}
.tree-move:focus-visible{outline:2px solid var(--acc);outline-offset:0}
.tree-move span{font:600 12px/1.45 var(--font-mono);color:var(--ink)}
.tree-move b{font:600 10.5px/1.45 var(--font-mono);color:var(--ink-2)}
.tree-move b.good{color:var(--acc)}
.tree-move b.bad{color:var(--ink-bad)}
.tree-move i{font:600 9.5px/1.4 var(--font-ui);font-style:normal;color:var(--dim-2);text-align:right}
.heat-grid{display:grid;grid-template-columns:repeat(8,1fr);gap:2px;width:min(196px,100%);margin:7px auto 6px;padding:3px;border:1px solid var(--line);border-radius:7px;background:var(--surface-2)}
.heat-cell{display:flex;align-items:center;justify-content:center;aspect-ratio:1/1;border-radius:3px;font:600 9px/1 var(--font-mono);user-select:none}
.heat-cell.light{background:#e9e2d0;color:#2a2a22}
.heat-cell.dark{background:#6f8f5f;color:#fff}
.heat-cell.h1.light{background:#e6cf9a}
.heat-cell.h2.light{background:#e2ac5c}
.heat-cell.h3.light{background:#d98a35}
.heat-cell.h1.dark{background:#8a9a58}
.heat-cell.h2.dark{background:#b08838}
.heat-cell.h3.dark{background:#c2661f}
.heat-list{display:flex;flex-direction:column}
.heat-row{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:8px;align-items:baseline;padding:4px 2px;border-bottom:1px solid var(--line);font:500 11px/1.45 var(--font-ui);color:var(--dim)}
.heat-row:last-child{border-bottom:0}
.heat-row span{font:600 11.5px/1.45 var(--font-mono);color:var(--ink-2)}
.heat-row b{font:600 10px/1.45 var(--font-mono);color:var(--ink-2)}
.heat-row i{font:600 9.5px/1.45 var(--font-mono);font-style:normal;color:var(--dim-2)}
.panel[data-theme="paper"] .tree-move:hover{background:var(--acc-dim)}

/* 1.152: the book check move buttons. */
.book-options{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 8px}
.book-options[hidden]{display:none}
.book-option{all:unset;box-sizing:border-box;flex:1 1 0;min-width:64px;min-height:32px;display:flex;align-items:center;justify-content:center;padding:5px 10px;border:1px solid var(--line-strong);border-radius:7px;background:var(--surface-2);color:var(--ink);font:600 12px/1.2 var(--font-mono);cursor:pointer;text-align:center}
.book-option:not([disabled]):hover{border-color:var(--acc);color:var(--acc)}
.book-option:focus-visible{outline:2px solid var(--acc);outline-offset:1px}
.book-option[disabled]{opacity:.55;cursor:default}
.book-option.good{border-color:var(--acc);color:var(--acc);opacity:1}
.book-option.bad{border-color:var(--ink-bad);color:var(--ink-bad);opacity:1}
.panel[data-theme="paper"] .book-option.bad{border-color:var(--bad);color:var(--bad)}

/* A 390-440 px window is still a small screen: the state pill hides and the
   chips shrink so the row and the title keep their room. */
@media (max-width:440px){
  .state-pill{display:none}
  .head{padding:12px 12px 8px;gap:7px}
  .mode-bar{padding:0 12px 10px}
  .chips{padding:0 12px 10px;gap:4px}
  .chip{height:25px;padding:0 8px;font-size:10px;gap:4px}
  .pace{padding:3px 5px;font-size:9.5px;min-width:22px}
  .tabs{margin:0 12px 12px}
  .views{padding:0 12px 14px}
  .history{padding:5px 12px 4px}
  .foot{padding:8px 22px 8px 12px}
}

@media (max-width:380px){
  .panel{max-width:calc(100vw - 16px);border-radius:12px}
  .head{padding:10px 10px 8px;gap:6px}
  .state-pill{display:none}
  .mark{width:28px;height:28px}
  .title{font-size:13px}
  .txtbtn{height:26px;padding:0 7px;font-size:10px}
  .mode-bar{padding:0 10px 8px;gap:8px}
  .mode-toggle{height:26px;padding:0 8px 0 6px;font-size:10px;gap:6px}
  .mode-track{width:26px;height:15px}
  .mode-track i{width:9px;height:9px}
  .mode-toggle[aria-pressed="true"] .mode-track i{transform:translateX(11px)}
  .mode-hint{font-size:9.5px}
  .chips{padding:0 10px 8px;gap:4px}
  .chip{height:24px;padding:0 8px;font-size:10px;gap:4px}
  .pace{padding:3px 5px;font-size:9.5px;min-width:22px}
  .tabs{margin:0 10px 10px}
  .views{padding:0 10px 12px}
  .card{padding:11px 10px 12px}
  .verdict{padding:11px 10px}
  .verdict-h b{font-size:18px}
  .stat b{font-size:30px}
  .stat b.mid{font-size:21px}
  .next{padding:10px;gap:8px;flex-wrap:wrap}
  .next-name{font-size:16px}
  .next-act{width:100%}
  .history{padding:5px 10px 4px}
  .foot{padding:8px 20px 8px 10px}
  .theme-row{gap:5px}
  .theme{height:26px}
}
`;

const ICON = {
  mark: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 3c-1.4 0-2.4.9-2.4 2 0 .8.4 1.3 1 1.7-1.3 1-2 2.6-2 4.4 0 1.7.6 2.8 1.5 3.6-1.2.8-2 2-2 3.4 0 1.5.9 2.7 2.2 3.3L9 24h6l-1.3-2.6c1.3-.6 2.2-1.8 2.2-3.3 0-1.4-.8-2.6-2-3.4.9-.8 1.5-1.9 1.5-3.6 0-1.8-.7-3.4-2-4.4.6-.4 1-.9 1-1.7 0-1.1-1-2-2.4-2Z" fill="currentColor"/></svg>',
  live: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 12h3l3-7 3 14 3-9 3 4h3"/></svg>',
  tune: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="3.2"/><path d="M12 3v2.6M12 18.4V21M3 12h2.6M18.4 12H21M5.6 5.6l1.9 1.9M16.5 16.5l1.9 1.9M18.4 5.6l-1.9 1.9M7.5 16.5l-1.9 1.9"/></svg>',
  stats: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.4v.2"/></svg>',
  min: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M5 12h14"/></svg>',
  hide: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 12h16M12 4v16"/></svg>',
  stop: '<svg viewBox="0 0 24 24" fill="none"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/></svg>'
};

const PANEL_HTML = `
<div class="head" data-el="head">
  <span class="mark" aria-hidden="true">${ICON.mark}<i class="dot" data-el="dot"></i></span>
  <div class="brand">
    <span class="title">CHESS WRAITH</span>
    <span class="sub"><span data-el="engine">starting</span> · <b>v${VERSION}</b></span>
  </div>
  <span class="state-pill" data-el="statePill" data-state="idle" title="Panel state"><span data-el="stateText">waiting</span></span>
  <button class="upd" data-el="update" type="button" hidden title="check for updates" aria-label="check for updates"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M8 11l4 4 4-4M5 20h14"/></svg><span>updates</span></button>
  <button class="txtbtn stop" type="button" data-el="stop" title="Stop AUTO (Alt+Shift+S)" aria-label="Stop AUTO">Stop</button>
  <button class="txtbtn" type="button" data-el="min" title="Collapse (double-click the title)" aria-label="Collapse panel">Min</button>
  <button class="txtbtn" type="button" data-el="hide" title="Hide (Alt+Shift+H)" aria-label="Hide panel">Hide</button>
</div>
<div class="body">
  <div class="mode-bar">
    <button class="mode-toggle" type="button" data-el="mode" aria-pressed="false" title="Simple shows the eval, best move, lines and on/off. Advanced shows every control and stat."><span class="mode-track" aria-hidden="true"><i></i></span><span class="mode-k">view</span><span class="mode-v" data-el="modeTxt">SIMPLE</span></button>
    <span class="mode-hint" aria-hidden="true"></span>
  </div>
  <div class="chips">
    <button class="chip auto" type="button" data-el="auto" aria-pressed="true" title="AUTO is always on; click to resume if stopped"><i class="chip-dot" aria-hidden="true"></i><span class="k">AUTO</span><span data-el="autoTxt">ON</span></button>
    <button class="chip afk" type="button" data-el="afk" aria-pressed="false"><span class="k">AFK</span><span data-el="afkTxt">OFF</span></button>
    <span class="chip legit" data-el="styleChip" style="cursor:default" title="One way to play: never the engine's raw best, always inside a human band">LEGIT</span>
    <span class="pace" data-el="clock">—</span>
  </div>
  <div class="race-line" aria-hidden="true"><i data-el="fill"></i></div>
  <div class="tabs" data-el="rail" data-index="0">
    <button class="tab" type="button" data-tab-btn="live" aria-label="Live">Live</button>
    <button class="tab" type="button" data-tab-btn="tune" aria-label="Tune">Tune</button>
    <button class="tab" type="button" data-tab-btn="info" aria-label="Info">Info</button>
    <button class="tab" type="button" data-tab-btn="stats" aria-label="Stats">Stats</button>
  </div>
  <div class="main">
    <div class="views">
      <div class="view v-live">
        <div class="move-status" data-el="moveStatus" role="status" aria-live="polite">
          <span class="move-dot" aria-hidden="true"></span>
          <b data-el="moveState">no board</b>
          <span class="move-detail" data-el="moveDetail">open a game</span>
        </div>
        <div class="verdict" data-el="verdict" data-state="idle" role="img" aria-label="Position verdict: waiting for a board">
          <div class="verdict-h"><span>position</span><b data-el="verdictSide">Waiting</b><b class="verdict-cp" data-el="verdictCp">–</b></div>
          <div class="verdict-bar" aria-hidden="true"><i data-el="verdictFill"></i><span class="verdict-mid"></span></div>
          <div class="verdict-ends" aria-hidden="true"><span>white</span><span>black</span></div>
          <div class="verdict-f"><span data-el="verdictText">Open a game to read the position.</span></div>
          <div class="verdict-x" data-el="explain">open a game to read the move</div>
        </div>
        <div class="evalgraph adv-card" data-el="evalGraph" data-state="idle" role="img" aria-label="Winning chances over the game: waiting for a board">
          <div class="eg-h"><span>winning chances</span><b data-el="egNow">–</b></div>
          <svg class="eg-svg" viewBox="0 0 200 46" preserveAspectRatio="none" aria-hidden="true">
            <line class="eg-mid" x1="0" y1="23" x2="200" y2="23"></line>
            <path class="eg-area" data-el="egArea" d=""></path>
            <polyline class="eg-line" data-el="egLine" points=""></polyline>
            <circle class="eg-dot" data-el="egDot" r="2.4" cx="0" cy="0"></circle>
          </svg>
        </div>
        <div class="hero">
          <div class="stat"><b data-el="eval">–</b><span>Eval</span></div>
          <span class="sep" aria-hidden="true"></span>
          <div class="stat"><b class="mid" data-el="best">–</b><span>Best</span></div>
        </div>
        <div class="band adv-card">
          <div class="band-h"><span>Target</span><b data-el="target2">–</b></div>
          <div class="band-bar"><i data-el="bandFill"></i></div>
          <div class="band-f"><span>loss/move <b data-el="acpl2">–</b></span><span>band <b data-el="bandCap">–</b></span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Lines</span><span class="card-s live" data-el="engineTag">waiting</span><span class="card-age" data-el="depth">–</span></div>
          <div class="lines" data-el="lines"><div class="empty">waiting for a board…</div></div>
          <div class="conf" data-el="confidence" data-state="empty" role="status" aria-live="polite">confidence · waiting for a second line</div>
          <div class="wdl" data-el="wdl" data-state="empty" role="status" aria-live="polite">chances · waiting for the engine</div>
          <div class="card-actions">
            <button class="act" type="button" data-el="copyFen" title="Copy the position as FEN; a move list adds castling and en passant">copy FEN</button>
            <button class="act" type="button" data-el="copyPgn" title="Copy the moves played as PGN; a mid-game board has no history to export">copy PGN</button>
          </div>
        </div>
        <div class="card adv-card" data-el="moveLogCard">
          <div class="card-h"><span class="card-t">Moves</span><span class="card-s" data-el="moveLogCount">graded live</span></div>
          <div class="mlacc" data-el="moveAcc">
            <div class="mlacc-row"><span>accuracy · you</span><b data-el="accYou">–</b></div>
            <div class="mlacc-row"><span>accuracy · rival</span><b data-el="accOpp">–</b></div>
          </div>
          <div class="mlsum" data-el="moveLogSummary" data-state="empty" role="status" aria-live="polite" title="clean 10 cp or less, good 11 to 25, inaccuracy 26 to 50, mistake 51 to 100, blunder over 100. The worst move is the one that lost the most.">no graded move yet</div>
          <div class="movelog" data-el="moveLog" role="list" aria-label="Your graded moves in this game"></div>
          <div class="card-actions">
            <button class="act" type="button" data-el="copyAnnotated" title="Copy the game as PGN with the centipawns and mark of every graded move">copy annotated PGN</button>
            <button class="act" type="button" data-el="exportPgn" title="Save the game as a .pgn file with the marked errors">export PGN</button>
          </div>
          <div class="mlsum" data-el="pgnAuto" data-state="idle" role="status" aria-live="polite">PGN auto-save on · saved in browser</div>
        </div>
        <div class="card adv-card">
          <div class="card-h"><span class="card-t">Session</span><span class="card-s" data-el="turn">–</span></div>
          <div class="rows">
            <div class="row"><span>Opponent</span><b data-el="opp">–</b></div>
            <div class="row"><span>Playing at</span><b data-el="target">–</b></div>
            <div class="row"><span>Your pace</span><b data-el="pace">–</b></div>
            <div class="row"><span>Their tempo</span><b data-el="tempoRow">–</b></div>
            <div class="row"><span>Your last</span><b data-el="lastQuality" title="Centipawns lost on your last move">–</b></div>
            <div class="row"><span>Last move</span><b data-el="lastMove" title="The last move on the board, in coordinates">–</b></div>
            <div class="row"><span>Plan</span><b data-el="plan" title="The move AUTO will play and how long until it plays">–</b></div>
            <div class="row"><span>Fair play</span><b data-el="fairPlayInfo">–</b></div>
            <div class="row"><span>Games</span><b data-el="games">–</b></div>
            <div class="row"><span>Rest</span><b data-el="rest">–</b></div>
            <div class="row"><span>Opening</span><b data-el="openingBook">–</b></div>
            <div class="row"><span>Book</span><b data-el="bookMoves" title="Moves the offline book knows from this position">–</b></div>
          </div>
        </div>
        <div class="card clock-card adv-card" data-el="clockCard">
          <div class="card-h"><span class="card-t">clock</span><span class="card-s" data-el="clockState">no clock</span></div>
          <div class="rows">
            <div class="row"><span>left</span><b data-el="clockLeftCard">–</b></div>
            <div class="row"><span>move budget</span><b data-el="clockBudget">–</b></div>
            <div class="row"><span>reserve</span><b data-el="clockReserve">–</b></div>
          </div>
        </div>
        <div class="card adv-card" data-el="threatCard">
          <div class="card-h"><span class="card-t">Threats</span><span class="card-s" data-el="threatState">no board</span></div>
          <div class="rows">
            <div class="row"><span>Hanging</span><b data-el="threatMine" title="Your pieces attacked and not defended, or attacked by something cheaper, by the best capture sequence">–</b></div>
            <div class="row"><span>Their loose</span><b data-el="threatTheirs" title="Their pieces attacked and not defended, or attacked by something cheaper, by the best capture sequence">–</b></div>
            <div class="row"><span>Pinned</span><b data-el="threatPins" title="Your pieces pinned to the king or a more valuable piece">–</b></div>
          </div>
        </div>
        <div class="card adv-card" data-el="scoutCard">
          <div class="card-h"><span class="card-t">Scout</span><span class="card-s" data-el="scoutState">no rival</span></div>
          <div class="rows">
            <div class="row"><span>Rival</span><b data-el="scoutRival">–</b></div>
            <div class="row"><span>Public games</span><b data-el="scoutRecord">–</b></div>
            <div class="row"><span>As white</span><b data-el="scoutWhite">–</b></div>
            <div class="row"><span>As black</span><b data-el="scoutBlack">–</b></div>
            <div class="row"><span>Weak spot</span><b data-el="scoutWeak">–</b></div>
            <div class="row"><span>Head to head</span><b data-el="scoutH2h">–</b></div>
          </div>
        </div>
        <div class="card adv-card">
          <div class="card-h"><span class="card-t">Account</span><span class="card-s">profile only</span></div>
          <div class="rows">
            <div class="row"><span>User</span><b data-el="account">anonymous</b></div>
            <div class="row"><span>Rating</span><b data-el="rating">–</b></div>
            <div class="row"><span>Session</span><b><span data-el="sessionLen">–</span> <span data-el="sessionScore" class="score"></span></b></div>
            <div class="row"><span>Guard</span><b data-el="guard">off</b></div>
          </div>
        </div>
      </div>
      <div class="view v-tune">
        <div class="view-head"><span>Tune</span><b>legit · engine · panel</b></div>
        <div class="card">
          <div class="card-h"><span class="card-t">Engine</span><span class="card-s">local, no server</span></div>
          <div class="set"><span class="set-lbl">Target Elo<i>0 = your own rating</i></span><span class="set-val"><input class="num" type="number" data-el="elo" min="0" max="3190" step="10"></span></div>
          <div class="set"><span class="set-lbl">Depth</span><span class="set-val"><input class="num" type="number" data-el="depthInput" min="4" max="20" step="1"></span></div>
          <div class="set"><span class="set-lbl">Search ms</span><span class="set-val"><input class="num" type="number" data-el="movetime" min="150" max="5000" step="50"></span></div>
          <div class="set"><span class="set-lbl">Slack cp<i>how far from best it may drift</i></span><span class="set-val"><input class="num" type="number" data-el="slack" min="0" max="300" step="5"></span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Pacing</span><span class="card-s">human window</span></div>
          <div class="set"><span class="set-lbl">Min delay</span><span class="set-val"><input class="num" type="number" data-el="mint" min="250" max="6000" step="50"></span></div>
          <div class="set"><span class="set-lbl">Max delay</span><span class="set-val"><input class="num" type="number" data-el="maxt" min="400" max="15000" step="100"></span></div>
          <div class="set"><span class="set-lbl">Lines shown</span><span class="set-val"><input class="num" type="number" data-el="showLines" min="1" max="4" step="1"></span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Board</span><span class="card-s">drawn on the page</span></div>
          <div class="set"><span class="set-lbl">Board arrows<i>best move and the reply, on the squares</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="arrows" aria-checked="true" aria-label="Board arrows"></button></span></div>
          <div class="set"><span class="set-lbl">Reply arrow<i>opponent's best answer, thinner in red</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="replyArrow" aria-checked="true" aria-label="Reply arrow"></button></span></div>
          <div class="set"><span class="set-lbl">Candidate arrows<i>second and third best moves, thinner with their score</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="candidateArrows" aria-checked="true" aria-label="Candidate arrows"></button></span></div>
          <div class="set"><span class="set-lbl">Arrow scores<i>the score next to each arrow</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="arrowScores" aria-checked="true" aria-label="Arrow scores"></button></span></div>
          <div class="set"><span class="set-lbl">Move badge<i>?! ? or ?? on the square of a bad move</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="moveBadge" aria-checked="true" aria-label="Move badge"></button></span></div>
          <div class="set"><span class="set-lbl">Threat marks<i>red: your loose piece · gold: theirs · blue: your pin</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="threatMarks" aria-checked="true" aria-label="Threat marks"></button></span></div>
          <div class="set"><span class="set-lbl">Blunder shield<i>no loose move that throws the result</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="blunderShield" aria-checked="true" aria-label="Blunder shield"></button></span></div>
          <div class="set"><span class="set-lbl">Level play<i>below 1320, play at your own loss rate</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="levelPlay" aria-checked="true" aria-label="Level play"></button></span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">AFK</span><span class="card-s">unattended session</span></div>
          <div class="set"><span class="set-lbl">AUTO<i>always on; Stop pauses this tab only</i></span><span class="set-val"><span class="set-on">ON</span></span></div>
          <div class="set"><span class="set-lbl">Next game<i>automatic when a game ends</i></span><span class="set-val"><span class="set-on">ON</span></span></div>
          <div class="set"><span class="set-lbl">Keep-alive<i>near-silent audio, starts on the first click</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="afkKeepAlive" aria-checked="false" aria-label="Keep alive"></button></span></div>
          <div class="set"><span class="set-lbl">Play while hidden<i>on by default; Chrome may freeze tabs</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="playHidden" aria-checked="false" aria-label="Play while hidden"></button></span></div>
          <div class="set"><span class="set-lbl">Auto-save PGN<i>every finished game is saved in this browser</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="autoSavePgn" aria-checked="true" aria-label="Auto-save PGN"></button></span></div>
          <div class="mlsum" data-el="fullAuto" data-state="playing" role="status" aria-live="polite">full auto · next game armed</div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Session</span><span class="card-s">next game, never rematch</span></div>
          <div class="set"><span class="set-lbl">Tilt guard<i>0 = off; losses in a row that stop AUTO</i></span><span class="set-val"><input class="num" type="number" data-el="stopLosses" min="0" max="50" step="1"></span></div>
          <div class="set"><span class="set-lbl">Game cap<i>0 = off; games in one run</i></span><span class="set-val"><input class="num" type="number" data-el="sessionGames" min="0" max="200" step="1"></span></div>
          <div class="mlsum" data-el="sessionToday" data-state="idle" role="status" aria-live="polite">today · no finished games yet</div>
          <div class="card-actions">
            <button class="act" type="button" data-el="copyDay" title="Copy today's finished games as one line of text">copy day</button>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Theme</span><span class="card-s" data-el="themeName">Carbon</span></div>
          <div class="themes" data-el="themes">
            <div class="theme-tools">
              <button class="act theme-toggle" type="button" data-el="themeToggle" aria-pressed="false">light theme</button>
              <button class="act theme-toggle" type="button" data-el="rgbSpeed" title="RGB skin cycle speed: normal 6 s, fast 3 s, slow 12 s">rgb: normal</button>
            </div>
            <div class="theme-row">
              <button class="theme th-paper" type="button" data-theme-btn="paper" aria-label="Paper" title="Paper"><i></i></button>
              <button class="theme th-carbon" type="button" data-theme-btn="carbon" aria-label="Carbon" title="Carbon"><i></i></button>
              <button class="theme th-aurora" type="button" data-theme-btn="aurora" aria-label="Aurora" title="Aurora"><i></i></button>
              <button class="theme th-sunset" type="button" data-theme-btn="sunset" aria-label="Sunset" title="Sunset"><i></i></button>
              <button class="theme th-ice" type="button" data-theme-btn="ice" aria-label="Ice" title="Ice"><i></i></button>
              <button class="theme th-violet" type="button" data-theme-btn="violet" aria-label="Violet" title="Violet"><i></i></button>
              <button class="theme th-rgb" type="button" data-theme-btn="rgb" aria-label="RGB" title="RGB"><i></i></button>
            </div>
          </div>
        </div>
      </div>
      <div class="view v-info">
        <div class="view-head"><span>Info</span><b>one tab, no server</b></div>
        <div class="card">
          <div class="card-h"><span class="card-t">Setup check</span><span class="card-s">read only</span></div>
          <div class="doctor-line" data-el="doctorLine" role="status" aria-live="polite" hidden><span data-el="doctorSummary">Setup not checked</span></div>
          <div class="rows" id="cw-doctor-rows" data-el="doctorRows" role="status" aria-live="polite" hidden></div>
          <div class="card-actions">
            <button class="act" type="button" data-el="doctorBtn" aria-expanded="false" aria-controls="cw-doctor-rows">Check my setup</button>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Build</span><span class="card-s" data-el="build">–</span></div>
          <div class="info-row"><span>Engine</span><b data-el="engineInfo">–</b></div>
          <div class="info-row"><span>Keep-alive</span><b data-el="kaInfo">off</b></div>
          <div class="info-row"><span>First moves</span><b data-el="openingInfo">–</b></div>
          <div class="info-row"><span>Source</span><a href="https://github.com/ezurinho/chess-wraith" target="_blank" rel="noopener noreferrer">github.com/ezurinho/chess-wraith</a></div>
          <div class="card-actions">
            <button class="act" type="button" data-el="copyReport">copy report</button>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Backup</span><span class="card-s" data-el="backupState" role="status" aria-live="polite">reading…</span></div>
          <p class="upd-note" data-el="backupHint" title="Every saved chess-wraith key as one JSON object. Restore adds the keys of a valid backup and never deletes what is already stored.">Copy or restore every saved key as JSON. Restore keeps what is already stored; reload the tab to apply.</p>
          <div class="card-actions">
            <button class="act" type="button" data-el="copyBackup" title="Copy all saved chess-wraith data as JSON">copy backup</button>
            <button class="act" type="button" data-el="restoreBackup" title="Restore a chess-wraith backup from the clipboard without deleting existing keys">restore backup</button>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">PGN archive</span><span class="card-s" data-el="pgnArchiveState" role="status" aria-live="polite">no games saved yet</span></div>
          <p class="upd-note" data-el="pgnArchiveHint" title="Every finished game is archived in this browser with no click. export PGN also writes a copy to a folder you pick once.">Every finished game is archived here with no click. Copy them all or add a folder copy with export PGN.</p>
          <div class="card-actions">
            <button class="act" type="button" data-el="copyArchive" title="Copy every archived PGN on the clipboard">copy archive</button>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Last game</span><span class="card-s" data-el="reportAt">none yet</span></div>
          <div class="rows">
            <div class="row"><span>Result</span><b data-el="reportResult">–</b></div>
            <div class="row"><span>You</span><b data-el="reportYou">–</b></div>
            <div class="row"><span>Rival</span><b data-el="reportRival">–</b></div>
            <div class="row"><span>Account</span><b data-el="reportAccount">–</b></div>
          </div>
        </div>
        <div class="card" data-el="reviewCard">
          <div class="card-h"><span class="card-t">Game review</span><span class="card-s" data-el="reviewGame">none yet</span></div>
          <div class="rows">
            <div class="row"><span>Errors</span><b data-el="reviewErrors">–</b></div>
            <div class="row"><span>Accuracy</span><b data-el="reviewAccuracy">–</b></div>
            <div class="row"><span>Accuracy · rival</span><b data-el="reviewAccuracyOpp">–</b></div>
            <div class="row"><span>Opening</span><b data-el="reviewOpening">–</b></div>
            <div class="row"><span>Costliest pattern</span><b data-el="reviewPattern">–</b></div>
            <div class="row"><span>Worst move</span><b data-el="reviewWorst">–</b></div>
            <div class="row"><span>Peak lead</span><b data-el="reviewPeak">–</b></div>
            <div class="row"><span>Time trouble</span><b data-el="reviewTimeTrouble">–</b></div>
          </div>
          <p class="review-tip" data-el="reviewTip" hidden></p>
          <div class="review-flags" data-el="reviewFlags" role="list" aria-label="No flagged moves yet"></div>
          <div class="eval-chart" data-el="evalChart" role="img" aria-label="Evaluation graph: no graded moves yet"></div>
          <div class="review-strip" data-el="reviewHistory" role="img" aria-label="No reviewed games yet"></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">updates</span><span class="card-s" data-el="updateState" role="status" aria-live="polite">checking…</span></div>
          <div class="rows">
            <div class="row"><span>installed</span><b data-el="installed">–</b></div>
            <div class="row"><span>latest</span><b data-el="latest">–</b></div>
            <div class="row"><span>manifest</span><b data-el="updateVerified">unverified</b></div>
            <div class="row"><span>checked</span><b data-el="checked">never</b></div>
          </div>
          <p class="upd-note" data-el="updateNote" hidden></p>
          <div class="card-actions">
            <button class="act" type="button" data-el="checkNow">check now</button>
            <a class="act" data-el="updateNotes" href="${UPDATE_PAGE_URL}" target="_blank" rel="noopener noreferrer">release notes</a>
            <a class="act" data-el="updateInstall" href="${UPDATE_DOWNLOAD_URL}" target="_blank" rel="noopener noreferrer" hidden>install</a>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Keys</span><span class="card-s">while the tab is focused</span></div>
          <div class="info-row"><span>Resume AUTO</span><span><span class="kbd">Alt</span> <span class="kbd">Shift</span> <span class="kbd">A</span></span></div>
          <div class="info-row"><span>AFK</span><span><span class="kbd">Alt</span> <span class="kbd">Shift</span> <span class="kbd">F</span></span></div>
          <div class="info-row"><span>Play one move</span><span><span class="kbd">Alt</span> <span class="kbd">Shift</span> <span class="kbd">M</span></span></div>
          <div class="info-row"><span>Hide panel</span><span><span class="kbd">Alt</span> <span class="kbd">Shift</span> <span class="kbd">H</span></span></div>
          <div class="info-row"><span>Stop AUTO</span><span><span class="kbd">Alt</span> <span class="kbd">Shift</span> <span class="kbd">S</span></span></div>
        </div>
      </div>
      <div class="view v-stats">
        <div class="view-head"><span>Stats</span><b>last 20 games</b></div>
        <div class="stats-sum" role="group" aria-label="Stats summary">
          <div><b data-el="statsScore">–</b><span>score</span></div>
          <div><b data-el="statsAcpl">–</b><span>loss / move</span></div>
          <div><b data-el="statsGames">–</b><span>games</span></div>
        </div>
        <div class="stats-record"><span data-el="statsRecord">–</span><span>draw = half</span></div>
        <div class="next" data-el="nextBand" data-state="empty" role="group" aria-label="Next study">
          <div class="next-main">
            <span class="next-kicker">Next study</span>
            <b class="next-name" data-el="nextName">No study target yet</b>
            <span class="next-meta" data-el="nextMeta">Play 2 games on one opening.</span>
          </div>
          <button class="next-act" type="button" data-el="nextBtn" aria-label="No study target yet" disabled>Study this</button>
        </div>
        <div class="filter-line" data-el="filterLine" hidden>
          <span>Filtered to <b data-el="filterName">all</b></span>
          <button class="filter-clear" type="button" data-el="filterClear">clear filter</button>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Form</span><span class="card-s" data-el="statsForm">no games yet</span></div>
          <div class="stats-filter">
            <label>Side<select data-el="statsColor"><option value="all">all</option><option value="white">white</option><option value="black">black</option></select></label>
            <label>Opening<select data-el="statsOpening"><option value="all">all</option></select></label>
          </div>
          <div class="chart-cap"><span>centipawns, lower is better</span><span>last 20</span></div>
          <div class="chart-wrap">
            <div class="chart-y" aria-hidden="true"><span>100</span><span>50</span><span>0</span></div>
            <div class="chart" data-el="chart" role="img" aria-label="No games yet"></div>
          </div>
          <div class="chart-x" aria-hidden="true"><span>oldest</span><span>newest</span></div>
          <div class="chart-cap hour-cap"><span>score by time window</span><span>local</span></div>
          <div class="hour-strip" data-el="hourStrip" role="img" aria-label="No games yet"></div>
          <div class="rows">
            <div class="row"><span>Rival loss</span><b data-el="statsOpp">–</b></div>
            <div class="row"><span>Looks like</span><b data-el="statsPerf">–</b></div>
            <div class="row"><span>Best game</span><b data-el="statsBest">–</b></div>
            <div class="row"><span>Blunders</span><b data-el="statsBlunders">–</b></div>
            <div class="row"><span>Costly pattern</span><b data-el="statsPattern">–</b></div>
            <div class="row"><span>Game length</span><b data-el="statsLength">–</b></div>
            <div class="row"><span>Recent form</span><b data-el="statsTrend">–</b></div>
            <div class="row"><span>Win streak</span><b data-el="statsStreak">–</b></div>
            <div class="row"><span>Best streak</span><b data-el="statsBestStreak">–</b></div>
            <div class="row"><span>Last games</span><b data-el="statsFormLine">–</b></div>
            <div class="row"><span>Best weekday</span><b data-el="statsWeekday">–</b></div>
            <div class="row"><span>Worst weekday</span><b data-el="statsWorstWeekday">–</b></div>
            <div class="row"><span>Best hour</span><b data-el="statsHour">–</b></div>
            <div class="row"><span>Worst hour</span><b data-el="statsWorstHour">–</b></div>
            <div class="row"><span>After a loss</span><b data-el="statsAfterLoss">–</b></div>
            <div class="row"><span>Saves from lost</span><b data-el="statsBehind">–</b></div>
            <div class="row"><span>Vs higher rated</span><b data-el="statsStronger">–</b></div>
            <div class="row"><span>Rated gap</span><b data-el="statsGap">–</b></div>
            <div class="row"><span>Move avg</span><b data-el="statsMove">–</b></div>
            <div class="row"><span>Clock left</span><b data-el="statsClock">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Period report</span><span class="card-s" data-el="periodSamples">two periods</span></div>
          <div class="spread-cap"><span>this period vs the one before</span><b data-el="periodVerdict">–</b></div>
          <div class="rows">
            <div class="row"><span>Score</span><b data-el="periodScore">–</b></div>
            <div class="row"><span>Accuracy</span><b data-el="periodAccuracy">–</b></div>
            <div class="row"><span>Loss / move</span><b data-el="periodAcpl">–</b></div>
            <div class="row"><span>Blunders / game</span><b data-el="periodBlunders">–</b></div>
            <div class="row"><span>Errors / game</span><b data-el="periodErrors">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Spread</span><span class="card-s" data-el="spreadSamples">consistency</span></div>
          <div class="spread-cap"><span>games by loss / move</span><b data-el="spreadSummary">–</b></div>
          <div class="spread-chart" data-el="spread" role="img" aria-label="No games yet"></div>
          <div class="spread-axis" aria-hidden="true"><span>0–19</span><span>20–39</span><span>40–59</span><span>60–79</span><span>80–99</span><span>100+</span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Length</span><span class="card-s" data-el="lengthSamples">endgame</span></div>
          <div class="spread-cap"><span>score by full moves</span><b data-el="lengthSummary">–</b></div>
          <div class="length-chart" data-el="lengthChart" role="img" aria-label="No games yet"></div>
          <div class="length-axis" aria-hidden="true"><span>under 20</span><span>20–39</span><span>40+</span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Blocks</span><span class="card-s" data-el="blockSamples">five games each</span></div>
          <div class="spread-cap"><span>score by five games</span><b data-el="blockSummary">–</b></div>
          <div class="block-chart" data-el="blockChart" role="img" aria-label="No saved games yet"></div>
          <div class="block-axis" aria-hidden="true"><span>older</span><span>newer</span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Sessions</span><span class="card-s" data-el="sessionSamples">30 min gaps</span></div>
          <div class="spread-cap"><span>score by session</span><b data-el="sessionSummary">–</b></div>
          <div class="session-chart" data-el="sessionChart" role="img" aria-label="No sessions yet"></div>
          <div class="block-axis" aria-hidden="true"><span>older</span><span>newer</span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Level check</span><span class="card-s" data-el="levelSamples">performance - rating</span></div>
          <div class="spread-cap"><span>play vs account</span><b data-el="levelMedian">-</b></div>
          <div class="level-chart" data-el="levelChart" role="img" aria-label="No rated games yet"></div>
          <div class="block-axis" aria-hidden="true"><span>below</span><span>level</span><span>above</span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Rivals</span><span class="card-s" data-el="rivalSamples">opponent - account</span></div>
          <div class="spread-cap"><span>score by rival strength</span><b data-el="rivalSummary">–</b></div>
          <div class="rival-chart" data-el="rivalChart" role="img" aria-label="No rated rivals yet"></div>
          <div class="block-axis" aria-hidden="true"><span>stronger</span><span>even</span><span>weaker</span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Conversion</span><span class="card-s" data-el="convSamples">led by 3+ pawns</span></div>
          <div class="spread-cap"><span>won after leading</span><b data-el="convSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Winning leads</span><b data-el="convLeads">–</b></div>
            <div class="row"><span>Converted</span><b data-el="convWon">–</b></div>
            <div class="row"><span>Blown</span><b data-el="convBlown">–</b></div>
            <div class="row"><span>Worst slip</span><b data-el="convWorst">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Punishing</span><span class="card-s" data-el="punishSamples">opponent blunders</span></div>
          <div class="spread-cap"><span>punished after a blunder</span><b data-el="punishSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Chances</span><b data-el="punishChances">–</b></div>
            <div class="row"><span>Punished</span><b data-el="punishDone">–</b></div>
            <div class="row"><span>Gave back</span><b data-el="punishBack">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Phases</span><span class="card-s" data-el="phaseSamples">opening · middle · endgame</span></div>
          <div class="spread-cap"><span>loss by phase</span><b data-el="phaseSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Opening</span><b data-el="phaseOpening">–</b></div>
            <div class="row"><span>Middle game</span><b data-el="phaseMiddle">–</b></div>
            <div class="row"><span>Endgame</span><b data-el="phaseEndgame">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Castling</span><span class="card-s" data-el="castleSamples">reviewed games</span></div>
          <div class="spread-cap"><span>castled share</span><b data-el="castleSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Castled</span><b data-el="castleCastled">–</b></div>
            <div class="row"><span>Score castled</span><b data-el="castleScore">–</b></div>
            <div class="row"><span>Score not castled</span><b data-el="castleNoneScore">–</b></div>
            <div class="row"><span>Short / long</span><b data-el="castleSides">–</b></div>
            <div class="row"><span>Average move</span><b data-el="castleMove">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Endgames</span><span class="card-s" data-el="endgameSamples">reviewed games</span></div>
          <div class="spread-cap"><span>score by endgame type</span><b data-el="endgameSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Queen</span><b data-el="endgameQueen">–</b></div>
            <div class="row"><span>Rook</span><b data-el="endgameRook">–</b></div>
            <div class="row"><span>Bishop</span><b data-el="endgameBishop">–</b></div>
            <div class="row"><span>Knight</span><b data-el="endgameKnight">–</b></div>
            <div class="row"><span>Pawn</span><b data-el="endgamePawn">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Pieces</span><span class="card-s" data-el="pieceSamples">loss by piece moved</span></div>
          <div class="spread-cap"><span>loss by piece moved</span><b data-el="pieceSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Pawn</span><b data-el="piecePawn">–</b></div>
            <div class="row"><span>Knight</span><b data-el="pieceKnight">–</b></div>
            <div class="row"><span>Bishop</span><b data-el="pieceBishop">–</b></div>
            <div class="row"><span>Rook</span><b data-el="pieceRook">–</b></div>
            <div class="row"><span>Queen</span><b data-el="pieceQueen">–</b></div>
            <div class="row"><span>King</span><b data-el="pieceKing">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Accuracy</span><span class="card-s" data-el="statAccSamples">reviewed games</span></div>
          <div class="spread-cap"><span>mean accuracy</span><b data-el="statAccSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Mean</span><b data-el="statAccMean">–</b></div>
            <div class="row"><span>Last 5</span><b data-el="statAccRecent">–</b></div>
            <div class="row"><span>Best game</span><b data-el="statAccBest">–</b></div>
            <div class="row"><span>Worst game</span><b data-el="statAccWorst">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Time trouble</span><span class="card-s" data-el="timePressureSamples">timed moves</span></div>
          <div class="spread-cap time-cap"><span>under 30 seconds</span><b data-el="timePressureSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Under 30 s</span><b data-el="timePressureLow">–</b></div>
            <div class="row"><span>Under 15 s</span><b data-el="timePressureTight">–</b></div>
          </div>
          <div class="card-actions">
            <button class="act" type="button" data-el="copyReviews" title="Copy every reviewed game as CSV">copy reviews</button>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Worst games</span><span class="card-s">by errors</span></div>
          <div class="worst-list" data-el="worstGames" aria-label="No reviewed games yet"></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Mistakes to review</span><span class="card-s">your moves</span></div>
          <div class="worst-list" data-el="mistakeFeed" aria-label="No marked mistakes yet"></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Mistake themes</span><span class="card-s" data-el="themeSamples">from your reviews</span></div>
          <div class="spread-cap"><span>what you repeat</span><b data-el="themeSummary">–</b></div>
          <div class="worst-list" data-el="themeList" aria-label="No mistake themes yet"></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Mates</span><span class="card-s" data-el="mateSamples">from your reviews</span></div>
          <div class="spread-cap"><span>missed and allowed</span><b data-el="mateSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Missed</span><b data-el="mateMissed">–</b></div>
            <div class="row"><span>Allowed</span><b data-el="mateAllowed">–</b></div>
            <div class="row"><span>Mate in 1</span><b data-el="mateOne">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Mistake squares</span><span class="card-s" data-el="squareSamples">from your reviews</span></div>
          <div class="spread-cap"><span>where mistakes land</span><b data-el="squareSummary">–</b></div>
          <div class="heat-grid" data-el="squareHeat" role="img" aria-label="No flagged moves with a square yet"></div>
          <div class="heat-list" data-el="squareRows" aria-label="No flagged moves yet"></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Move number</span><span class="card-s" data-el="bandSamples">from your reviews</span></div>
          <div class="spread-cap"><span>errors by move</span><b data-el="bandSummary">–</b></div>
          <div class="heat-list" data-el="bandRows" aria-label="No flagged moves yet"></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Study plan</span><span class="card-s" data-el="planSamples">from your games</span></div>
          <div class="spread-cap"><span>next actions</span><b data-el="planSummary">–</b></div>
          <div class="plan-list" data-el="studyPlan" aria-label="No study plan yet"></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Drill queue</span><span class="card-s" data-el="drillSamples">from your games</span></div>
          <div class="spread-cap"><span>spaced review</span><b data-el="drillSummary">–</b></div>
          <div class="drill-forecast" data-el="drillForecast" role="img" aria-label="No drills due in the next seven days">
            <div class="drill-forecast-bars" data-el="drillForecastBars"></div>
            <div class="drill-forecast-caption"><span data-el="drillForecastLine">–</span><span data-el="drillForecastWeek">–</span></div>
          </div>
          <div class="drill-list" data-el="drillList" aria-label="No drills yet"></div>
          <div class="card-actions">
            <button class="act" type="button" data-el="copyDrills" title="Copy the drill queue as a plain-text checklist">copy plan</button>
          </div>
        </div>
        <div class="card retry-card">
          <div class="card-h"><span class="card-t">Retry</span><span class="card-s" data-el="retrySamples">your mistakes</span></div>
          <div class="spread-cap"><span>puzzles from your games</span><b data-el="retrySummary">–</b></div>
          <div class="retry-prompt" data-el="retryPrompt">–</div>
          <div class="retry-board" data-el="retryBoard" role="group" aria-label="Retry board" hidden></div>
          <div class="retry-msg" data-el="retryMsg" aria-live="polite"></div>
          <div class="card-actions">
            <button class="act" type="button" data-el="retryShow" title="Show the best move and why">show answer</button>
            <button class="act" type="button" data-el="retryNext" title="Skip to the next puzzle">next</button>
          </div>
        </div>
        <div class="card retry-card threat-card">
          <div class="card-h"><span class="card-t">Threat check</span><span class="card-s" data-el="threatSamples">your last look</span></div>
          <div class="spread-cap"><span>spot the threat first</span><b data-el="threatSummary">–</b></div>
          <div class="retry-prompt" data-el="threatPrompt">–</div>
          <div class="retry-board" data-el="threatBoard" role="group" aria-label="Threat board" hidden></div>
          <div class="retry-msg" data-el="threatMsg" aria-live="polite"></div>
          <div class="card-actions">
            <button class="act" type="button" data-el="threatNo" title="Nothing is hanging">no threat</button>
            <button class="act" type="button" data-el="threatShow" title="Show the threat">show answer</button>
            <button class="act" type="button" data-el="threatNext" title="Skip to the next position">next</button>
          </div>
        </div>
        <div class="card retry-card safe-card">
          <div class="card-h"><span class="card-t">Blunder check</span><span class="card-s" data-el="safeSamples">your moves</span></div>
          <div class="spread-cap"><span>safe or blunder?</span><b data-el="safeSummary">–</b></div>
          <div class="retry-prompt" data-el="safePrompt">–</div>
          <div class="retry-board safe-board" data-el="safeBoard" role="group" aria-label="Blunder check board" hidden></div>
          <div class="retry-msg" data-el="safeMsg" aria-live="polite"></div>
          <div class="card-actions">
            <button class="act" type="button" data-el="safeSafe" title="This move is safe">safe</button>
            <button class="act" type="button" data-el="safeBlunder" title="This move is a blunder">blunder</button>
            <button class="act" type="button" data-el="safeShow" title="Show the answer">show answer</button>
            <button class="act" type="button" data-el="safeNext" title="Skip to the next check">next</button>
          </div>
        </div>
        <div class="card retry-card safe-card book-card">
          <div class="card-h"><span class="card-t">Book check</span><span class="card-s" data-el="bookSamples">your openings</span></div>
          <div class="spread-cap"><span>your next move</span><b data-el="bookSummary">–</b></div>
          <div class="retry-prompt" data-el="bookPrompt">–</div>
          <div class="retry-board safe-board" data-el="bookBoard" role="group" aria-label="Book check board" hidden></div>
          <div class="retry-msg" data-el="bookMsg" aria-live="polite"></div>
          <div class="book-options" data-el="bookOptions" role="group" aria-label="Pick your next move" hidden></div>
          <div class="card-actions">
            <button class="act" type="button" data-el="bookShow" title="Show your move">show answer</button>
            <button class="act" type="button" data-el="bookNext" title="Skip to the next position">next</button>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Clean games</span><span class="card-s" data-el="cleanSamples">reviewed games</span></div>
          <div class="spread-cap"><span>blunder-free streak</span><b data-el="cleanSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Current</span><b data-el="cleanCurrent">–</b></div>
            <div class="row"><span>Best</span><b data-el="cleanBest">–</b></div>
            <div class="row"><span>Last clean</span><b data-el="cleanLast">–</b></div>
          </div>
          <div class="worst-list" data-el="bestGames" aria-label="No reviewed games yet"></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Time controls</span><span class="card-s" data-el="tcSamples">saved clock class</span></div>
          <div class="spread-cap"><span>score by time class</span><b data-el="tcSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Bullet</span><b data-el="tcBullet">–</b></div>
            <div class="row"><span>Blitz</span><b data-el="tcBlitz">–</b></div>
            <div class="row"><span>Rapid</span><b data-el="tcRapid">–</b></div>
            <div class="row"><span>Daily</span><b data-el="tcDaily">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Records</span><span class="card-s">saved games</span></div>
          <div class="spread-cap"><span>personal bests</span><b data-el="recSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Win streak</span><b data-el="recStreak">–</b></div>
            <div class="row"><span>Unbeaten</span><b data-el="recUnbeaten">–</b></div>
            <div class="row"><span>Best game</span><b data-el="recBestAcpl">–</b></div>
            <div class="row"><span>Best accuracy</span><b data-el="recBestAcc">–</b></div>
            <div class="row"><span>Best day</span><b data-el="recBestDay">–</b></div>
            <div class="row"><span>Biggest upset</span><b data-el="recUpset">–</b></div>
            <div class="row"><span>Win rate by side</span><b data-el="recColor">–</b></div>
            <div class="row"><span>Vs rated</span><b data-el="recSide">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Rating</span><span class="card-s">saved games</span></div>
          <div class="rating-card">
            <div class="rating-head"><span>Rating path</span><b data-el="ratingChange">–</b></div>
            <div class="rating-path" data-el="ratingPath" role="img" aria-label="No rating samples"></div>
            <div class="rating-meta"><span>start <b data-el="ratingStart">–</b></span><span>peak <b data-el="ratingPeak">–</b></span><span>now <b data-el="ratingNow">–</b></span></div>
            <div class="rating-pace"><span class="rp-k">Pace</span><b data-el="ratingPaceValue">–</b><span class="rp-note" data-el="ratingPaceNote">three rated games fill this line</span></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Openings</span><span class="card-s">click one to filter</span></div>
          <div class="side-list" data-el="statsSides" aria-label="Record by side"></div>
          <div class="opening-colors" data-el="statsOpeningColors" aria-label="Best opening by side"></div>
          <div class="opening-cap"><span data-el="openingCap">Biggest leaks · loss per move</span><button class="opening-sort" type="button" data-el="openingSort" data-mode="leaks" aria-pressed="false" title="Switch between loss per move and score, where a draw is half a point">by score</button></div>
          <div class="opening-list" data-el="statsOpenings" aria-label="Openings by loss per move, worst first"></div>
          <div class="card-actions">
            <button class="act" type="button" data-el="copyStats" title="Copy the last 20 games as CSV">copy stats</button>
            <button class="act" type="button" data-el="copyStatsJson" title="Copy the stats view for this filter as JSON">copy json</button>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Opening leaks</span><span class="card-s">2+ games · by losses</span></div>
          <div class="opening-leaks" data-el="openingLeaks" aria-label="No opening pattern with two games yet"></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Opening tree</span><span class="card-s" data-el="treeSamples">no lines yet</span></div>
          <div class="tree-line" data-el="treeLine">start of the tree</div>
          <div class="row"><span>Here</span><b data-el="treeSummary">–</b></div>
          <div class="tree-bar">
            <button class="act" type="button" data-el="treeBack" title="Go back one move in the tree" disabled>back</button>
            <button class="act" type="button" data-el="treeStart" title="Go back to the start of the tree" disabled>start</button>
            <span class="tree-hint">click a move to walk the tree</span>
          </div>
          <div class="tree-moves" data-el="treeMoves" aria-label="No opening lines yet"></div>
        </div>
      </div>
    </div>
  </div>
  <div class="history" data-el="history" hidden></div>
  <div class="foot"><span data-el="foot">waiting</span><span class="warnline" data-el="warn"></span><span class="made">made by ezur</span></div>
  <span class="size-hint" data-el="sizeHint" role="status" aria-live="polite" aria-label="Panel size while resizing" hidden></span>
  <div class="resize" data-el="resize" role="separator" aria-orientation="horizontal" tabindex="0" aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home Shift+ArrowLeft Shift+ArrowRight Shift+ArrowUp Shift+ArrowDown" aria-label="Resize the panel. Drag the corner, use the arrow keys, or double-click to fit it again." title="Drag or use the arrow keys to resize. Home or double-click resets the size."></div>
</div>
`;

function clockText(ms) {
  const total = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m}:${String(total % 60).padStart(2, '0')}`;
}

const THEME_NAMES = { paper: 'Paper', carbon: 'Carbon', aurora: 'Aurora', sunset: 'Sunset', ice: 'Ice', violet: 'Violet', rgb: 'RGB' };

// Retry board glyphs: the filled shapes for both colours, white painted white
// with a dark edge in CSS so the piece reads on light and dark squares.
const RETRY_GLYPHS = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' };
const RETRY_NAMES = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', P: 'pawn' };

// @property inside a shadow root is ignored by Chrome: --nt-hue would jump
// from 0 to 360 instead of easing, and the RGB skin would flash red to red.
// CSS.registerProperty registers it on the document, where the shadow tree
// inherits it, and does not depend on injected styles or the page CSP.
function registerThemeProperties() {
  try {
    if (window.__cwThemeProps || !window.CSS || typeof window.CSS.registerProperty !== 'function') return;
    window.CSS.registerProperty({ name: '--nt-hue', syntax: '<number>', inherits: true, initialValue: '0' });
    window.__cwThemeProps = true;
  } catch { /* already registered or browser unsupported */ }
}

class WraithPanel {
  constructor(cfg, handlers) {
    registerThemeProperties();
    this.cfg = cfg;
    this.handlers = handlers;
    this.host = document.createElement('div');
    this.host.style.cssText = 'all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483000;';
    this.shadow = this.host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = PANEL_CSS;
    this.shadow.appendChild(style);

    const panel = document.createElement('div');
    panel.className = 'panel';
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-label', 'Chess Wraith control panel');
    panel.style.pointerEvents = 'auto';
    panel.innerHTML = PANEL_HTML;
    panel.dataset.mode = 'auto';
    this.shadow.appendChild(panel);
    this.panel = panel;
    this.el = {};
    for (const node of panel.querySelectorAll('[data-el]')) this.el[node.dataset.el] = node;

    this.hidden = false;
    // Retry card state: the puzzle on screen, whether its answer is shown,
    // the selected square and the wrong tries of the current puzzle.
    this.retryId = '';
    this.retryShown = false;
    this.retrySolved = false;
    this.retrySelected = '';
    this.retryMisses = 0;
    this.retryKey = '';
    this.retryCards = [];
    this.retryCurrent = null;
    // Threat check card state: the position on screen, whether its answer is
    // shown, the selected attacker square, the wrong tries and the last miss.
    this.threatId = '';
    this.threatShown = false;
    this.threatSolved = false;
    this.threatSelected = '';
    this.threatMisses = 0;
    this.threatMissKind = '';
    this.threatHint = '';
    this.threatKey = '';
    this.threatCards = [];
    this.threatCurrent = null;
    // Blunder check card state: the question on screen, whether the answer is
    // shown, the pick and whether it was right.
    this.safeId = '';
    this.safeShown = false;
    this.safeSolved = false;
    this.safePick = '';
    this.safeKey = '';
    this.safeCards = [];
    this.safeCurrent = null;
    // Book check card state: the opening question on screen, whether the
    // answer is shown, the picked move, the wrong tries and whether it was right.
    this.bookId = '';
    this.bookShown = false;
    this.bookSolved = false;
    this.bookPick = '';
    this.bookMisses = 0;
    this.bookKey = '';
    this.bookCards = [];
    this.bookCurrent = null;
    // Stats report cache: the archive array, the filter and its size name one
    // pass of the report reads, reused by every repaint that changes nothing.
    this.statsMemo = null;
    // Opening tree walk: the SAN moves from the start, and the last painted
    // keys of the tree list and the mistake heatmap.
    this.treePath = [];
    this.treeKey = null;
    this.squareHeatKey = null;
    this.squareRowsKey = null;
    this.bandRowsKey = null;
    this.#wire();
    this.setTab(cfg.panelTab, false);
    this.setMode(cfg.panelMode, false);
    this.setTheme(cfg.theme || 'carbon');
    this.setRgbSpeed(cfg.rgbSpeed);
    this.panel.dataset.collapsed = String(Boolean(cfg.panelCollapsed));
    this.#restorePosition();
    this.#restoreSize();
    // An alt-tab, a zoom change or a rotated screen can shrink the viewport
    // under a saved corner; reclamp without rewriting the stored value.
    window.addEventListener('resize', () => {
      if (Number.isFinite(this.cfg.panelW)) this.#previewSize(this.cfg.panelW, this.cfg.panelH);
      // The clamp is visual only: a temporary shrink must not rewrite the
      // corner the user chose, or growing the window back loses it.
      if (Number.isFinite(this.cfg.panelX)) this.#placePanel(this.cfg.panelX, this.cfg.panelY, false);
    });
    this.render();
  }

  mount() {
    if (!this.host.isConnected) (document.body || document.documentElement).appendChild(this.host);
  }

  unmount() {
    if (this.host.isConnected) this.host.remove();
  }

  paintRatingPath(path) {
    const box = this.el.ratingPath;
    if (!box) return;
    const change = this.el.ratingChange;
    const start = this.el.ratingStart;
    const peak = this.el.ratingPeak;
    const now = this.el.ratingNow;
    if (!path || !path.games) {
      change.textContent = '–';
      start.textContent = '–';
      peak.textContent = '–';
      now.textContent = '–';
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'no rating samples yet';
      box.replaceChildren(empty);
      box.setAttribute('aria-label', 'No rating samples');
      this.ratingKey = '';
      return;
    }
    const delta = path.change > 0 ? `+${path.change}` : String(path.change);
    change.textContent = `${delta} pts`;
    change.title = 'Change from the first to the last saved game in this filter.';
    start.textContent = String(path.start);
    peak.textContent = String(path.peak);
    now.textContent = String(path.end);
    box.setAttribute('aria-label', `Rating path over ${path.games} game${path.games === 1 ? '' : 's'}. Start ${path.start}. Peak ${path.peak}. Now ${path.end}. ${delta} points.`);
    const key = path.points.map((point) => point.rating).join(',');
    if (this.ratingKey === key) return;
    this.ratingKey = key;
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'rating-svg');
    svg.setAttribute('viewBox', '0 0 100 40');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    for (const y of [4, 20, 36]) {
      const grid = document.createElementNS(ns, 'line');
      grid.setAttribute('class', 'grid');
      grid.setAttribute('x1', '0');
      grid.setAttribute('x2', '100');
      grid.setAttribute('y1', String(y));
      grid.setAttribute('y2', String(y));
      svg.appendChild(grid);
    }
    const low = Math.min(...path.points.map((point) => point.rating));
    const high = Math.max(...path.points.map((point) => point.rating));
    const flat = high === low;
    const span = high - low || 1;
    const x = (index) => path.games === 1 ? 50 : (index / (path.games - 1)) * 100;
    const y = (rating) => flat ? 20 : 36 - ((rating - low) / span) * 32;
    if (path.games > 1) {
      const line = document.createElementNS(ns, 'polyline');
      line.setAttribute('class', 'line');
      line.setAttribute('points', path.points.map((point, index) => `${x(index).toFixed(2)},${y(point.rating).toFixed(2)}`).join(' '));
      svg.appendChild(line);
    }
    // A point per rated game: the line shows the shape, the points let a
    // reader see each game without a second table. The chart stays aria-hidden;
    // the full sentence above it is the screen-reader copy.
    path.points.forEach((point, index) => {
      const dot = document.createElementNS(ns, 'circle');
      dot.setAttribute('class', 'point');
      dot.setAttribute('cx', String(x(index)));
      dot.setAttribute('cy', String(y(point.rating)));
      dot.setAttribute('r', '.8');
      const title = document.createElementNS(ns, 'title');
      title.textContent = `Game ${index + 1} of ${path.games}: ${point.rating} (${point.result})`;
      dot.appendChild(title);
      svg.appendChild(dot);
    });
    const last = document.createElementNS(ns, 'circle');
    last.setAttribute('class', 'dot');
    last.setAttribute('cx', String(x(path.games - 1)));
    last.setAttribute('cy', String(y(path.end)));
    last.setAttribute('r', '1.8');
    svg.appendChild(last);
    if (path.peakIndex !== path.games - 1) {
      const top = document.createElementNS(ns, 'circle');
      top.setAttribute('class', 'peak');
      top.setAttribute('cx', String(x(path.peakIndex)));
      top.setAttribute('cy', String(y(path.peak)));
      top.setAttribute('r', '1.6');
      svg.appendChild(top);
    }
    box.replaceChildren(svg);
  }

  paintRatingPace(pace) {
    const value = this.el.ratingPaceValue;
    const note = this.el.ratingPaceNote;
    if (!value || !note) return;
    value.classList.remove('down', 'flat');
    if (!pace || !pace.games) {
      value.textContent = '–';
      note.textContent = 'No rated games yet.';
      return;
    }
    if (pace.samples < 3) {
      value.textContent = '–';
      note.textContent = `${pace.samples} rated game${pace.samples === 1 ? '' : 's'} · three are needed.`;
      return;
    }
    const sign = pace.slope > 0 ? '+' : '';
    value.textContent = `${sign}${pace.slope.toFixed(1)} / game`;
    value.title = 'Change per rated game over the newest samples in this filter.';
    if (pace.direction === 'up') {
      note.textContent = `last ${pace.samples} rated · ${pace.toTarget} pts to ${pace.target} · about ${pace.gamesToTarget > 99 ? '100+' : pace.gamesToTarget} games`;
    } else if (pace.direction === 'down') {
      value.classList.add('down');
      note.textContent = `last ${pace.samples} rated · next 25 at ${pace.target}`;
    } else {
      value.classList.add('flat');
      note.textContent = `last ${pace.samples} rated · flat · next 25 at ${pace.target}`;
    }
    note.title = `From ${pace.from} to ${pace.to} over ${pace.samples} rated games.`;
  }

  // Six bands over the filtered games. The label carries the same facts as the
  // bars, and an unchanged archive does not rebuild the chart on every tick.
  paintSpread(spread) {
    const box = this.el.spread;
    if (!box) return;
    const data = spread || reportAcplSpread([]);
    const summary = this.el.spreadSummary;
    const samples = this.el.spreadSamples;
    const key = `${data.games}|${data.median}|${data.p25}|${data.p75}|${data.bins.map((bin) => bin.count).join(',')}`;
    box.setAttribute('aria-label', data.games < 3
      ? `Loss per move spread needs three games. ${data.games} saved.`
      : `Loss per move spread over ${data.games} games. Median ${data.median} centipawns. Half the games sit between ${data.p25} and ${data.p75}. Most games: ${data.peak ? data.peak.label : 'none'} centipawns.`);
    if (this.spreadKey === key) return;
    this.spreadKey = key;
    if (summary) {
      summary.textContent = data.games < 3
        ? (data.games ? `${data.games} of 3 games` : '3 games fill this')
        : `median ${data.median} · half ${data.p25}–${data.p75}`;
    }
    if (samples) samples.textContent = data.games ? `${data.games} game${data.games === 1 ? '' : 's'}` : 'consistency';
    const nodes = data.bins.map((bin) => {
      const cell = document.createElement('div');
      cell.className = `spread-cell${bin.count ? '' : ' zero'}`;
      cell.title = `${bin.label} cp · ${bin.count} game${bin.count === 1 ? '' : 's'}`;
      cell.setAttribute('aria-hidden', 'true');
      const count = document.createElement('b');
      count.textContent = String(bin.count);
      const bar = document.createElement('i');
      bar.style.height = `${bin.count && data.max ? Math.max(6, Math.round((bin.count / data.max) * 76)) : 0}%`;
      cell.append(count, bar);
      return cell;
    });
    box.replaceChildren(...nodes);
  }

  // Three length bands. The bar is the score, so a taller bar is a better
  // result in that band; the count and the games go in the label and title.
  paintLength(length) {
    const box = this.el.lengthChart;
    if (!box) return;
    const data = length || reportLengthBuckets([]);
    const summary = this.el.lengthSummary;
    const samples = this.el.lengthSamples;
    const key = `${data.games}|${data.rows.map((row) => `${row.games}:${row.score}`).join(',')}`;
    const parts = data.rows.map((row) => `${row.label} moves: ${row.score}% in ${row.games} game${row.games === 1 ? '' : 's'}`);
    box.setAttribute('aria-label', data.games
      ? `Score by game length over ${data.games} games. ${parts.join('. ')}.`
      : 'No games with a move count yet');
    if (this.lengthKey === key) return;
    this.lengthKey = key;
    if (summary) summary.textContent = data.best
      ? `best ${data.best.label} · ${data.best.score}%`
      : '3 games fill this';
    if (samples) samples.textContent = data.games ? `${data.games} game${data.games === 1 ? '' : 's'}` : 'endgame';
    const nodes = data.rows.map((row) => {
      const cell = document.createElement('div');
      cell.className = `length-cell${row.games ? '' : ' zero'}`;
      cell.title = `${row.label} moves · ${row.games ? `${row.score}% in ${row.games} game${row.games === 1 ? '' : 's'}` : 'no games'}`;
      cell.setAttribute('aria-hidden', 'true');
      const score = document.createElement('b');
      score.textContent = row.games ? `${row.score}%` : '–';
      const bar = document.createElement('i');
      bar.style.height = `${row.games ? Math.max(3, Math.round(row.score * 0.5)) : 1}px`;
      cell.append(score, bar);
      return cell;
    });
    box.replaceChildren(...nodes);
  }

  // Four blocks of five games. The key stops a two-second repaint from
  // rebuilding the bars when the archive did not change.
  paintBlocks(blocks) {
    const box = this.el.blockChart;
    if (!box) return;
    const data = blocks || reportBlocks([]);
    const summary = this.el.blockSummary;
    const samples = this.el.blockSamples;
    const key = `${data.games}|${data.blocks.map((block) => `${block.games}:${block.score}`).join(',')}`;
    const parts = data.blocks.map((block, index) =>
      `block ${index + 1}: ${block.score}% in ${block.games} game${block.games === 1 ? '' : 's'}`);
    box.setAttribute('aria-label', data.games
      ? `Score by five games over ${data.games} games. ${parts.join('. ')}.`
      : 'No saved games yet');
    if (this.blockKey === key) return;
    this.blockKey = key;
    if (summary) {
      summary.textContent = data.best && data.last
        ? `best ${data.best.score}% · last ${data.last.score}%`
        : 'five games fill a block';
    }
    if (samples) samples.textContent = data.games ? `${data.games} game${data.games === 1 ? '' : 's'}` : 'five games each';
    const nodes = data.blocks.map((block, index) => {
      const cell = document.createElement('div');
      const full = block.games === data.size;
      cell.className = `block-cell${block.games ? (full ? '' : ' partial') : ' zero'}`;
      cell.title = block.games
        ? `Block ${index + 1} · ${block.score}% in ${block.games} game${block.games === 1 ? '' : 's'}`
        : `Block ${index + 1} · no games`;
      cell.setAttribute('aria-hidden', 'true');
      const score = document.createElement('b');
      score.textContent = block.games ? `${block.score}%` : '–';
      const bar = document.createElement('i');
      bar.style.height = block.games ? `${Math.max(3, Math.round(block.score * 0.5))}px` : '1px';
      cell.append(score, bar);
      return cell;
    });
    box.replaceChildren(...nodes);
  }

  // Six session bars. The key stops a two-second repaint from rebuilding
  // them when the archive did not change.
  paintSessions(sessions) {
    const box = this.el.sessionChart;
    if (!box) return;
    const data = sessions || reportSessions([]);
    const parts = data.sessions.map((row, index) =>
      `session ${index + 1}: ${row.score}% in ${row.games} game${row.games === 1 ? '' : 's'}`);
    box.setAttribute('aria-label', data.sessions.length
      ? `Score by session over ${data.count} session${data.count === 1 ? '' : 's'}. ${parts.join('. ')}.`
      : 'No sessions yet');
    const key = `${data.count}|${data.sessions.map((row) => `${row.games}:${row.score}`).join(',')}`;
    if (this.sessionKey === key) return;
    this.sessionKey = key;
    if (this.el.sessionSummary) {
      this.el.sessionSummary.textContent = data.last
        ? `last ${data.last.score}% · ${data.last.games} game${data.last.games === 1 ? '' : 's'}`
        : '30-min gaps';
    }
    if (this.el.sessionSamples) {
      this.el.sessionSamples.textContent = data.count
        ? `${data.count} session${data.count === 1 ? '' : 's'}`
        : '30 min gaps';
    }
    const nodes = data.sessions.map((row, index) => {
      const cell = document.createElement('div');
      cell.className = `block-cell${row.games ? '' : ' zero'}`;
      cell.title = row.games
        ? `Session ${index + 1} · ${row.score}% in ${row.games} game${row.games === 1 ? '' : 's'}`
        : `Session ${index + 1} · no games`;
      cell.setAttribute('aria-hidden', 'true');
      const score = document.createElement('b');
      score.textContent = row.games ? `${row.score}%` : '–';
      const bar = document.createElement('i');
      bar.style.height = row.games ? `${Math.max(3, Math.round(row.score * 0.5))}px` : '1px';
      cell.append(score, bar);
      return cell;
    });
    box.replaceChildren(...nodes);
  }

  // Five fixed bands of performance minus rating. The median is the headline;
  // a game without a rating or five assessed moves is not a band.
  paintLevel(level) {
    const box = this.el.levelChart;
    if (!box) return;
    const data = level || reportLevel([]);
    const max = data.rows.reduce((most, row) => Math.max(most, row.count), 0);
    if (this.el.levelMedian) {
      this.el.levelMedian.textContent = data.games
        ? `median ${data.median > 0 ? '+' : ''}${data.median} · ${data.games} game${data.games === 1 ? '' : 's'}`
        : 'no rated games';
    }
    if (this.el.levelSamples) {
      this.el.levelSamples.textContent = data.games ? `${data.above} above · ${data.below} below` : 'performance - rating';
    }
    box.setAttribute('aria-label', data.games
      ? `Play versus account rating over ${data.games} game${data.games === 1 ? '' : 's'}. Median ${data.median > 0 ? 'plus ' : ''}${data.median}. ` + data.rows.map((row) => `${row.label}: ${row.count}`).join('. ')
      : 'No rated games yet. A game needs an account rating and five assessed moves.');
    const key = `${data.games}|${data.median}|${data.rows.map((row) => row.count).join(',')}`;
    if (this.levelKey === key) return;
    this.levelKey = key;
    const nodes = data.rows.map((row) => {
      const cell = document.createElement('div');
      cell.className = `block-cell${row.count ? '' : ' zero'}`;
      cell.title = `${row.label}: ${row.count} game${row.count === 1 ? '' : 's'} (${row.share}%)`;
      cell.setAttribute('aria-hidden', 'true');
      const count = document.createElement('b');
      count.textContent = String(row.count);
      const bar = document.createElement('i');
      bar.style.height = row.count && max ? `${Math.max(4, Math.round((row.count / max) * 34))}px` : '2px';
      cell.append(count, bar);
      return cell;
    });
    box.replaceChildren(...nodes);
  }

  // Three bands of rival strength against the account rating. The bar is the
  // score in that band; the count and the games go in the label and the title.
  // A game missing either rating is not a band, it is an unrated rival.
  paintRivals(rivals) {
    const box = this.el.rivalChart;
    if (!box) return;
    const data = rivals || reportRivals([]);
    if (this.el.rivalSummary) {
      this.el.rivalSummary.textContent = data.games ? data.label : 'stronger or weaker';
    }
    if (this.el.rivalSamples) {
      this.el.rivalSamples.textContent = data.games
        ? `${data.games} game${data.games === 1 ? '' : 's'}`
        : 'opponent - account';
    }
    box.setAttribute('aria-label', data.games
      ? `Score by opponent strength over ${data.games} game${data.games === 1 ? '' : 's'}. ${data.detail} Rivals average ${data.average > 0 ? '+' : ''}${data.average} rating points.`
      : 'No rated rivals yet. A game needs both ratings and a result.');
    const key = `${data.games}|${data.rows.map((row) => `${row.games}:${row.score}`).join(',')}`;
    if (this.rivalKey === key) return;
    this.rivalKey = key;
    const nodes = data.rows.map((row) => {
      const cell = document.createElement('div');
      cell.className = `block-cell${row.games ? '' : ' zero'}`;
      const record = `${row.wins}W ${row.draws}D ${row.losses}L`;
      cell.title = row.games
        ? `${row.label} · ${row.score}% in ${row.games} game${row.games === 1 ? '' : 's'} (${record})`
        : `${row.label} · no games`;
      cell.setAttribute('aria-hidden', 'true');
      const score = document.createElement('b');
      score.textContent = row.games ? `${row.score}%` : '–';
      const bar = document.createElement('i');
      bar.style.height = row.games ? `${Math.max(3, Math.round(row.score * 0.5))}px` : '1px';
      cell.append(score, bar);
      return cell;
    });
    box.replaceChildren(...nodes);
  }

  // Blown wins: only games with a recorded peak count. A lead of three pawns
  // or more that did not end in a win is the number the card is named for.
  paintConversion(data) {
    const d = data || reportConversion([]);
    if (this.el.convSamples) {
      this.el.convSamples.textContent = d.games
        ? `${d.games} game${d.games === 1 ? '' : 's'} read`
        : 'led by 3+ pawns';
    }
    if (this.el.convSummary) {
      this.el.convSummary.textContent = d.leads ? `${d.rate}%` : '–';
      this.el.convSummary.title = d.leads
        ? `Won ${d.won} of ${d.leads} games that reached a winning lead. ${d.detail}`
        : 'A game needs a recorded peak of +3.00 or more on your turn.';
    }
    if (this.el.convLeads) {
      this.el.convLeads.textContent = d.leads ? String(d.leads) : '–';
      this.el.convLeads.title = 'Games in this filter where your side led by three pawns or more on your own turn.';
    }
    if (this.el.convWon) {
      this.el.convWon.textContent = d.leads ? `${d.won} · ${d.rate}%` : '–';
      this.el.convWon.title = 'Winning leads converted into a win.';
    }
    if (this.el.convBlown) {
      this.el.convBlown.textContent = d.leads ? `${d.blown}${d.blown ? ` (${d.drew}D ${d.lost}L)` : ''}` : '–';
      this.el.convBlown.title = 'Games led by three pawns or more and drawn or lost.';
    }
    if (this.el.convWorst) {
      this.el.convWorst.textContent = d.worst ? `${leadText(d.worst.peakCp)} ${d.worst.result}` : '–';
      this.el.convWorst.title = d.worst
        ? `Biggest lead given away: ${leadText(d.worst.peakCp)}, finished ${d.worst.result}.`
        : 'No winning lead given away in this filter.';
    }
  }

  // Errors by phase: the reviewed games in the filter add up their phase rows.
  // A phase with no graded move reads as zero loss, not as a missing sample.
  paintPhases(data) {
    const d = data || reportPhases([]);
    if (this.el.phaseSamples) {
      this.el.phaseSamples.textContent = d.games
        ? `${d.games} reviewed`
        : 'opening · middle · endgame';
    }
    if (this.el.phaseSummary) {
      this.el.phaseSummary.textContent = d.games ? (d.worst ? d.label : 'no loss') : '–';
      this.el.phaseSummary.title = d.games ? d.detail : 'Finish a game with graded moves to see the phase breakdown.';
    }
    const cells = [
      [this.el.phaseOpening, d.rows[0]],
      [this.el.phaseMiddle, d.rows[1]],
      [this.el.phaseEndgame, d.rows[2]]
    ];
    for (const [el, row] of cells) {
      if (!el || !row) continue;
      const graded = d.games > 0 && row.moves > 0;
      el.textContent = graded
        ? `${row.lost} cp · ${row.errors} err · ${row.share ?? 0}%`
        : (d.games ? 'no loss' : '–');
      el.title = graded
        ? `${row.label}: ${row.lost} centipawns lost over ${row.moves} graded move${row.moves === 1 ? '' : 's'}, ${row.errors} error${row.errors === 1 ? '' : 's'}, ${row.share ?? 0}% of the total loss.`
        : `No graded move in the ${row.label} across the reviewed games.`;
    }
  }

  // Period report: the last N games against the N before them. Each row shows
  // the current value, the previous value and the change, colored by whether
  // the change is good for that metric (more score and accuracy is good,
  // fewer centipawns, blunders and errors is good).
  paintPeriod(data) {
    const d = data || reportPeriod([]);
    const el = this.el;
    if (el.periodSamples) el.periodSamples.textContent = d.size ? d.label : 'two periods';
    if (el.periodVerdict) {
      el.periodVerdict.textContent = d.verdict || '–';
      el.periodVerdict.className = d.verdict === 'better' ? 'good' : d.verdict === 'worse' ? 'bad' : d.verdict === 'even' ? 'even' : '';
      el.periodVerdict.title = d.detail;
    }
    const row = (node, key, show, unit, high, limit) => {
      if (!node) return;
      const cur = d.current ? d.current[key] : null;
      const prev = d.previous ? d.previous[key] : null;
      const delta = d.deltas ? d.deltas[key] : null;
      if (cur === null || prev === null || delta === null) {
        node.textContent = '–';
        node.className = '';
        node.title = d.detail;
        return;
      }
      const sign = delta > 0 ? '+' : '';
      node.textContent = `${show(cur)} vs ${show(prev)} · ${sign}${delta}${unit}`;
      const good = high ? delta >= limit : delta <= -limit;
      const bad = high ? delta <= -limit : delta >= limit;
      node.className = good ? 'good' : bad ? 'bad' : '';
      node.title = d.detail;
    };
    row(el.periodScore, 'score', (v) => `${v}%`, '%', true, 5);
    row(el.periodAccuracy, 'accuracy', (v) => `${v}%`, '%', true, 1);
    row(el.periodAcpl, 'acpl', (v) => `${v} cp`, ' cp', false, 5);
    row(el.periodBlunders, 'blunders', (v) => String(v), '', false, 0.2);
    row(el.periodErrors, 'errors', (v) => String(v), '', false, 0.2);
  }

  // Castling habits across the reviewed games in the filter: how often you
  // castle, the score with and without it, short or long, and the average
  // move number. An older review without the castling read stays out.
  paintCastling(data) {
    const d = data || reportCastling([]);
    const el = this.el;
    if (el.castleSamples) el.castleSamples.textContent = d.total ? `${d.total} reviewed` : 'reviewed games';
    if (el.castleSummary) {
      el.castleSummary.textContent = d.total ? `${d.share}% castled` : '–';
      el.castleSummary.title = d.detail;
    }
    if (el.castleCastled) {
      el.castleCastled.textContent = d.total ? `${d.castled} of ${d.total}` : '–';
      el.castleCastled.title = d.detail;
    }
    const compare = (mine, other) => (mine === null || other === null ? '' : mine > other ? 'good' : mine < other ? 'bad' : '');
    if (el.castleScore) {
      el.castleScore.textContent = d.castledScore === null ? '–' : `${d.castledScore}%`;
      el.castleScore.className = compare(d.castledScore, d.noneScore);
      el.castleScore.title = 'Score in games where you castled.';
    }
    if (el.castleNoneScore) {
      el.castleNoneScore.textContent = d.noneScore === null ? '–' : `${d.noneScore}%`;
      el.castleNoneScore.className = compare(d.noneScore, d.castledScore);
      el.castleNoneScore.title = 'Score in games where you did not castle (after 10 graded moves).';
    }
    if (el.castleSides) {
      el.castleSides.textContent = d.castled ? `${d.short} / ${d.long}` : '–';
      el.castleSides.title = 'Short castling / long castling.';
    }
    if (el.castleMove) {
      el.castleMove.textContent = d.avgMove === null ? '–' : `move ${d.avgMove}`;
      el.castleMove.title = 'Average move number when you castled.';
    }
  }

  // Endgame profile across the reviewed games in the filter: the games that
  // reached an endgame, split by the biggest piece left. A type with no game
  // reads as a dash, never zero percent.
  paintEndgames(data) {
    const d = data || reportEndgames([]);
    const el = this.el;
    if (el.endgameSamples) el.endgameSamples.textContent = d.games ? `${d.games} reviewed` : 'reviewed games';
    if (el.endgameSummary) {
      el.endgameSummary.textContent = d.games ? `${d.score}% score` : '–';
      el.endgameSummary.title = d.detail;
    }
    const cells = [
      [el.endgameQueen, d.rows[0]],
      [el.endgameRook, d.rows[1]],
      [el.endgameBishop, d.rows[2]],
      [el.endgameKnight, d.rows[3]],
      [el.endgamePawn, d.rows[4]]
    ];
    for (const [node, row] of cells) {
      if (!node) continue;
      if (!row || !row.games) {
        node.textContent = '–';
        node.className = '';
        node.title = d.detail;
        continue;
      }
      node.textContent = `${row.games} · ${row.score}%`;
      const split = d.best && d.worst && d.best.key !== d.worst.key && d.best.score !== d.worst.score;
      node.className = split && row.key === d.best.key ? 'good' : split && row.key === d.worst.key ? 'bad' : '';
      node.title = `${row.label} endings: ${row.games} game${row.games === 1 ? '' : 's'}, ${row.score}% score.`;
    }
  }

  // Punishing: opponent blunders and whether our next move kept the gain.
  paintPunish(data) {
    const d = data || reportPunish([]);
    const el = this.el;
    if (el.punishSamples) el.punishSamples.textContent = d.games ? `${d.games} reviewed` : 'opponent blunders';
    if (el.punishSummary) {
      el.punishSummary.textContent = d.chances ? `${d.share}% punished` : '–';
      el.punishSummary.className = d.chances ? (d.share >= 60 ? 'good' : d.share <= 30 ? 'bad' : '') : '';
      el.punishSummary.title = d.detail;
    }
    if (el.punishChances) {
      el.punishChances.textContent = d.chances ? String(d.chances) : '–';
      el.punishChances.title = d.detail;
    }
    if (el.punishDone) {
      el.punishDone.textContent = d.chances ? `${d.punished} of ${d.chances}` : '–';
      el.punishDone.title = d.detail;
    }
    if (el.punishBack) {
      el.punishBack.textContent = d.chances ? String(d.gaveBack) : '–';
      el.punishBack.title = d.detail;
    }
  }

  // Mates from the stored reasons on the flagged rows.
  paintMates(data) {
    const d = data || reportMates([]);
    const el = this.el;
    if (el.mateSamples) el.mateSamples.textContent = d.games ? `${d.games} reviewed` : 'from your reviews';
    if (el.mateSummary) {
      el.mateSummary.textContent = d.total ? `${d.missed} missed · ${d.allowed} allowed` : '–';
      el.mateSummary.className = d.total ? 'bad' : '';
      el.mateSummary.title = d.detail;
    }
    if (el.mateMissed) {
      el.mateMissed.textContent = d.total ? String(d.missed) : '–';
      el.mateMissed.title = d.detail;
    }
    if (el.mateAllowed) {
      el.mateAllowed.textContent = d.total ? String(d.allowed) : '–';
      el.mateAllowed.title = d.detail;
    }
    if (el.mateOne) {
      el.mateOne.textContent = d.total ? String(d.mateInOne) : '–';
      el.mateOne.title = d.detail;
    }
  }

  // Mistake squares: where the flagged moves of the reviewed games land. The
  // heat board shows the hot squares; the top list names them with count and
  // cost. An older review with no flagged square stays out.
  paintMistakeSquares(data) {
    const d = data || reportMistakeSquares([]);
    const el = this.el;
    if (el.squareSamples) el.squareSamples.textContent = d.label;
    if (el.squareSummary) {
      el.squareSummary.textContent = d.top
        ? `${d.top.square} · ${d.top.moves} move${d.top.moves === 1 ? '' : 's'}`
        : '–';
      el.squareSummary.title = d.detail;
    }
    const board = el.squareHeat;
    if (board) {
      const key = `${d.moves}|${d.max}|${d.rows.map((row) => `${row.square}:${row.moves}:${row.loss}`).join(';')}`;
      if (this.squareHeatKey !== key) {
        this.squareHeatKey = key;
        const nodes = [];
        const bySquare = new Map(d.rows.map((row) => [row.square, row]));
        for (let rank = 8; rank >= 1; rank -= 1) {
          for (const file of 'abcdefgh') {
            const square = `${file}${rank}`;
            const row = bySquare.get(square);
            const cell = document.createElement('span');
            const light = (file.charCodeAt(0) - 97 + rank) % 2 === 0;
            cell.className = `heat-cell ${light ? 'light' : 'dark'}`;
            if (row) {
              const level = row.moves === d.max ? 3 : row.moves >= d.max * 0.6 ? 2 : 1;
              cell.classList.add(`h${level}`);
              cell.textContent = String(row.moves);
              cell.title = `${square}: ${row.moves} move${row.moves === 1 ? '' : 's'}, -${row.loss} cp.`;
              cell.setAttribute('aria-label', cell.title);
            }
            nodes.push(cell);
          }
        }
        board.replaceChildren(...nodes);
        board.setAttribute('aria-label', d.top
          ? `Mistake heatmap: most flagged moves land on ${d.top.square}, ${d.top.moves} move${d.top.moves === 1 ? '' : 's'}.`
          : 'No flagged moves with a square yet');
      }
    }
    const list = el.squareRows;
    if (list) {
      const key = d.rows.slice(0, 4).map((row) => `${row.square}:${row.moves}:${row.loss}`).join(';');
      if (this.squareRowsKey !== key) {
        this.squareRowsKey = key;
        const nodes = [];
        for (const row of d.rows.slice(0, 4)) {
          const line = document.createElement('div');
          line.className = 'heat-row';
          const name = document.createElement('span');
          name.textContent = row.square;
          const count = document.createElement('b');
          count.textContent = `${row.moves} move${row.moves === 1 ? '' : 's'}`;
          const cost = document.createElement('i');
          cost.textContent = `-${row.loss} cp`;
          line.append(name, count, cost);
          nodes.push(line);
        }
        if (!nodes.length) {
          const empty = document.createElement('div');
          empty.className = 'empty';
          empty.textContent = 'no flagged moves yet';
          nodes.push(empty);
        }
        list.replaceChildren(...nodes);
      }
    }
  }

  // Move number: the flagged moves split by the move they were played on.
  // Each row is one band with its errors, cost and share of all flagged moves.
  paintMoveBands(data) {
    const d = data || reportMoveBands([]);
    const el = this.el;
    if (el.bandSamples) el.bandSamples.textContent = d.label;
    if (el.bandSummary) {
      el.bandSummary.textContent = d.worst ? `moves ${d.worst.band}` : '–';
      el.bandSummary.title = d.detail;
    }
    const list = el.bandRows;
    if (!list) return;
    const key = d.rows.map((row) => `${row.band}:${row.moves}:${row.loss}:${row.share}`).join(';');
    if (this.bandRowsKey === key) return;
    this.bandRowsKey = key;
    const nodes = [];
    for (const row of d.rows) {
      const line = document.createElement('div');
      line.className = 'heat-row';
      const name = document.createElement('span');
      name.textContent = `Moves ${row.band}`;
      const count = document.createElement('b');
      count.textContent = `${row.moves} err · -${row.loss} cp`;
      const share = document.createElement('i');
      share.textContent = `${row.share}%`;
      line.append(name, count, share);
      nodes.push(line);
    }
    if (!nodes.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'no flagged moves yet';
      nodes.push(empty);
    }
    list.replaceChildren(...nodes);
    list.setAttribute('aria-label', d.worst
      ? `Errors by move number: most loss in moves ${d.worst.band}, ${d.worst.moves} error${d.worst.moves === 1 ? '' : 's'}.`
      : 'No flagged moves yet');
  }

  // Opening tree: walk the stored opening lines one move at a time. Each row
  // is a branch with its games and score; back and start move the walk.
  paintOpeningTree(data) {
    const d = data || reportOpeningTree([], []);
    const el = this.el;
    this.treePath = d.path.slice();
    if (el.treeSamples) el.treeSamples.textContent = d.label;
    if (el.treeLine) {
      el.treeLine.textContent = d.line || 'start of the tree';
      el.treeLine.title = d.detail;
    }
    if (el.treeSummary) {
      el.treeSummary.textContent = d.node.games
        ? `${d.node.games} game${d.node.games === 1 ? '' : 's'} · ${d.node.wins}W ${d.node.draws}D ${d.node.losses}L · ${d.node.score}% score`
        : '–';
      el.treeSummary.title = d.detail;
    }
    if (el.treeBack) el.treeBack.disabled = !d.path.length;
    if (el.treeStart) el.treeStart.disabled = !d.path.length;
    const box = el.treeMoves;
    if (!box) return;
    const key = `${d.path.join(' ')}|${d.games}|${d.children.map((c) => `${c.san}:${c.games}:${c.score}`).join(';')}`;
    if (this.treeKey === key) return;
    this.treeKey = key;
    const nodes = [];
    for (const child of d.children) {
      const line = document.createElement('button');
      line.type = 'button';
      line.className = 'tree-move';
      line.dataset.san = child.san;
      line.setAttribute('aria-label', `Walk ${child.san}: ${child.games} game${child.games === 1 ? '' : 's'}, ${child.score}% score`);
      line.title = `${child.san}: ${child.games} game${child.games === 1 ? '' : 's'}, ${child.wins}W ${child.draws}D ${child.losses}L, ${child.score}% score. Click to walk this branch.`;
      const san = document.createElement('span');
      san.textContent = child.san;
      const score = document.createElement('b');
      score.textContent = `${child.score}%`;
      score.className = child.games >= 2 && child.score >= 60 ? 'good' : child.games >= 2 && child.score <= 40 ? 'bad' : '';
      const sample = document.createElement('i');
      sample.textContent = `${child.games} game${child.games === 1 ? '' : 's'}`;
      line.append(san, score, sample);
      line.addEventListener('click', () => {
        this.treePath = d.path.concat([child.san]);
        this.render(this.lastView);
        const next = this.el.treeMoves.querySelector('.tree-move') || this.el.treeBack;
        if (next) next.focus();
      });
      nodes.push(line);
    }
    if (!nodes.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = d.games ? 'end of line' : 'no opening lines yet';
      nodes.push(empty);
    }
    box.replaceChildren(...nodes);
    box.setAttribute('aria-label', d.children.length
      ? `Next moves in your opening tree: ${d.children.slice(0, 4).map((c) => `${c.san} ${c.games} games ${c.score}%`).join(', ')}`
      : d.games ? 'End of the stored opening line' : 'No opening lines yet');
  }

  // Errors by the piece that moved, added up across the reviewed games in the
  // filter. A piece with no graded move reads as no moves, never as a clean one.
  paintPieces(data) {
    const d = data || reportPieces([]);
    if (this.el.pieceSamples) {
      this.el.pieceSamples.textContent = d.games ? `${d.games} reviewed` : 'loss by piece moved';
    }
    if (this.el.pieceSummary) {
      this.el.pieceSummary.textContent = d.games ? d.label : '–';
      this.el.pieceSummary.title = d.detail;
    }
    const cells = [
      [this.el.piecePawn, d.rows[0]],
      [this.el.pieceKnight, d.rows[1]],
      [this.el.pieceBishop, d.rows[2]],
      [this.el.pieceRook, d.rows[3]],
      [this.el.pieceQueen, d.rows[4]],
      [this.el.pieceKing, d.rows[5]]
    ];
    for (const [el, row] of cells) {
      if (!el || !row) continue;
      const graded = d.games > 0 && row.moves > 0;
      el.textContent = graded
        ? `${row.lost} cp · ${row.errors} err · ${row.share ?? 0}%`
        : (d.games ? 'no moves' : '–');
      el.title = graded
        ? `${row.label}: ${row.lost} centipawns lost over ${row.moves} graded move${row.moves === 1 ? '' : 's'}, ${row.errors} error${row.errors === 1 ? '' : 's'}, ${row.share ?? 0}% of the total loss.`
        : `No graded ${row.label.replace(/ moves$/, '')} move in the reviewed games.`;
    }
  }

  // Loose pieces on the current board: what the opponent can take from us and
  // what we can take from them, plus our pinned pieces. No readable board reads
  // as no board, never as a clean position.
  paintThreats(data) {
    const has = Boolean(data && (Array.isArray(data.you) || Array.isArray(data.them)));
    const you = has && Array.isArray(data.you) ? data.you : [];
    const them = has && Array.isArray(data.them) ? data.them : [];
    const pins = has && Array.isArray(data.pins) ? data.pins : [];
    if (this.el.threatCard) this.el.threatCard.dataset.state = has ? (you.length ? 'watch' : 'ok') : 'none';
    if (this.el.threatState) {
      this.el.threatState.textContent = has
        ? (you.length ? `${you.length} hanging` : 'none hanging')
        : 'no board';
    }
    const detail = (rows) => rows
      .map((row) => `${row.name} ${row.square} (${row.loss} for a ${row.attacker}, ${row.defended ? 'defended' : 'undefended'}${row.pinned ? `, pinned to the ${row.pinned}` : ''})`)
      .join('; ');
    if (this.el.threatMine) {
      this.el.threatMine.textContent = has ? threatSummary(you) : '–';
      this.el.threatMine.className = has ? (you.length ? 'warn' : 'good') : '';
      this.el.threatMine.title = !has
        ? 'Open a game to read the threats.'
        : you.length
          ? `Attacked and not held: ${detail(you)}.`
          : 'No loose piece on your side of the board.';
    }
    if (this.el.threatTheirs) {
      this.el.threatTheirs.textContent = has ? threatSummary(them) : '–';
      this.el.threatTheirs.className = has && them.length ? 'good' : '';
      this.el.threatTheirs.title = !has
        ? 'Open a game to read the threats.'
        : them.length
          ? `Loose on their side: ${detail(them)}.`
          : 'No loose piece on their side of the board.';
    }
    if (this.el.threatPins) {
      this.el.threatPins.textContent = has ? threatPinSummary(pins) : '–';
      this.el.threatPins.className = has ? (pins.length ? 'warn' : 'good') : '';
      this.el.threatPins.title = !has
        ? 'Open a game to read the threats.'
        : pins.length
          ? `Pinned: ${pins.map((row) => `${row.name} ${row.square} to the ${row.target} (${row.by})`).join('; ')}.`
          : 'No pinned piece on your side of the board.';
    }
  }

  // The rival's public games: what they open with, where they score worst and
  // the record against this account. A missing name or a failed read is said in
  // words, never filled with a guess.
  paintScout(view) {
    const card = this.el.scoutCard;
    if (!card) return;
    const rival = view && view.rival ? String(view.rival) : '';
    const data = view && view.data ? view.data : null;
    const pending = Boolean(view && view.pending);
    const error = view && view.error ? String(view.error) : '';
    card.dataset.state = !rival ? 'none' : data ? 'ready' : error ? 'error' : 'loading';
    if (this.el.scoutState) {
      this.el.scoutState.textContent = !rival
        ? 'no rival'
        : data
          ? `${data.games} public games`
          : pending
            ? 'reading…'
            : error
              ? 'no public games'
              : 'waiting';
    }
    if (this.el.scoutRival) this.el.scoutRival.textContent = rival || '–';
    const blank = (el, text, title) => {
      if (!el) return;
      el.textContent = text;
      el.className = '';
      el.title = title;
    };
    if (!data) {
      const why = !rival
        ? 'Open a game to read the rival.'
        : pending
          ? 'Reading the rival public games from the Chess.com public API.'
          : error
            ? `No public games read for this rival (${error}).`
            : 'Waiting for the rival public games.';
      blank(this.el.scoutRecord, '–', why);
      blank(this.el.scoutWhite, '–', why);
      blank(this.el.scoutBlack, '–', why);
      blank(this.el.scoutWeak, '–', why);
      blank(this.el.scoutH2h, '–', why);
      return;
    }
    const pct = (value) => (Number.isFinite(Number(value)) ? `${Math.round(Number(value))}%` : '–');
    const line = (row) => (row ? `${row.san} ${pct(row.share)} · ${pct(row.score)}` : '–');
    const record = `${data.games} · ${data.wins}W ${data.draws}D ${data.losses}L · ${pct(data.score)}`;
    const white = data.white && data.white.top ? line(data.white.top) : '–';
    const answer = data.black && Array.isArray(data.black.answers) && data.black.answers[0]
      ? data.black.answers[0]
      : null;
    const black = answer && answer.moves && answer.moves[0]
      ? `vs ${answer.to}: ${line(answer.moves[0])}`
      : data.black && data.black.top
        ? line(data.black.top)
        : '–';
    const weak = data.weak ? `${data.weak.label} · ${pct(data.weak.score)} · ${data.weak.games}g` : 'none yet';
    const h2h = data.h2h
      ? `${data.h2h.wins}W ${data.h2h.draws}D ${data.h2h.losses}L · ${pct(data.h2h.score)}`
      : 'first meeting';
    const full = typeof scoutText === 'function' ? scoutText(data) : '';
    const set = (el, text, title, tone) => {
      if (!el) return;
      el.textContent = text;
      el.className = tone || '';
      el.title = title;
    };
    set(this.el.scoutRecord, record, `${data.games} public games: ${data.wins} wins, ${data.draws} draws, ${data.losses} losses. ${full}`, data.score >= 50 ? 'good' : 'warn');
    set(this.el.scoutWhite, white, data.white && data.white.top
      ? `As white: ${data.white.top.san} in ${pct(data.white.top.share)} of games, ${pct(data.white.top.score)} score over ${data.white.top.games} games.`
      : 'No white game read for this rival.', '');
    set(this.el.scoutBlack, black, answer && answer.moves && answer.moves[0]
      ? `As black against ${answer.to}: ${answer.moves[0].san} in ${pct(answer.moves[0].share)} of games, ${pct(answer.moves[0].score)} score over ${answer.moves[0].games} games.`
      : data.black && data.black.top
        ? `As black: ${data.black.top.san} in ${pct(data.black.top.share)} of games, ${pct(data.black.top.score)} score.`
        : 'No black game read for this rival.', '');
    set(this.el.scoutWeak, weak, data.weak
      ? `Lowest score with two or more games: ${data.weak.label}, ${pct(data.weak.score)} over ${data.weak.games} games.`
      : 'No line with two or more games scores under 50% yet.', data.weak ? 'good' : '');
    set(this.el.scoutH2h, h2h, data.h2h
      ? `Games against this account: ${data.h2h.wins} wins, ${data.h2h.draws} draws, ${data.h2h.losses} losses.`
      : 'No game against this account in the public archive.', '');
  }

  // Accuracy across the reviewed games in the filter. The trend compares the
  // last five reviewed games with the five before them; a short archive shows
  // the mean and a dash instead of an invented direction.
  paintAccuracyCard(data) {
    const d = data || reportAccuracy([]);
    if (this.el.statAccSamples) {
      this.el.statAccSamples.textContent = d.games ? `${d.games} reviewed` : 'reviewed games';
    }
    if (this.el.statAccSummary) {
      this.el.statAccSummary.textContent = d.mean === null ? '–' : d.label;
      this.el.statAccSummary.title = d.detail;
    }
    if (this.el.statAccMean) {
      this.el.statAccMean.textContent = d.mean === null ? '–' : `${d.mean}%`;
      this.el.statAccMean.className = d.mean === null ? '' : (d.mean >= 80 ? 'good' : d.mean < 60 ? 'warn' : '');
      this.el.statAccMean.title = 'Mean of the per-game accuracy over the reviewed games in this filter.';
    }
    if (this.el.statAccRecent) {
      this.el.statAccRecent.textContent = d.recent === null
        ? '–'
        : d.trend === null ? `${d.recent}%` : `${d.recent}% (${d.trend > 0 ? '+' : ''}${d.trend})`;
      this.el.statAccRecent.className = d.trend === null ? '' : (d.trend > 0 ? 'good' : d.trend < 0 ? 'bad' : '');
      this.el.statAccRecent.title = d.trend === null
        ? `Mean accuracy of the last ${ACCURACY_WINDOW} reviewed games.`
        : `Last ${ACCURACY_WINDOW} averaged ${d.recent}%, the ${ACCURACY_WINDOW} before ${d.prior}% (${d.trend > 0 ? '+' : ''}${d.trend}).`;
    }
    if (this.el.statAccBest) {
      this.el.statAccBest.textContent = d.best ? `${d.best.accuracy}% · ${d.best.result}` : '–';
      this.el.statAccBest.title = d.best
        ? `Most accurate reviewed game: ${d.best.accuracy}%, ${d.best.result}.` : 'No reviewed game yet.';
    }
    if (this.el.statAccWorst) {
      this.el.statAccWorst.textContent = d.worst ? `${d.worst.accuracy}% · ${d.worst.result}` : '–';
      this.el.statAccWorst.title = d.worst
        ? `Least accurate reviewed game: ${d.worst.accuracy}%, ${d.worst.result}.` : 'No reviewed game yet.';
    }
  }

  // Time trouble across the reviewed games in the filter. Moves under 30 s
  // and under 15 s show their count, accuracy and errors; no timed moves reads
  // as an honest empty state instead of a perfect score.
  paintTimePressure(data) {
    const d = data || reportTimePressure([]);
    if (this.el.timePressureSamples) {
      this.el.timePressureSamples.textContent = d.games
        ? `${d.games} reviewed · ${d.timed} timed`
        : 'timed moves';
    }
    if (this.el.timePressureSummary) {
      this.el.timePressureSummary.textContent = d.games ? d.label : '–';
      this.el.timePressureSummary.title = d.detail;
    }
    const cells = [
      [this.el.timePressureLow, d.under30],
      [this.el.timePressureTight, d.under15]
    ];
    for (const [el, row] of cells) {
      if (!el) continue;
      const has = d.games > 0 && row.moves > 0;
      el.textContent = has
        ? `${row.moves} move${row.moves === 1 ? '' : 's'} · ${row.accuracy === null ? '–' : `${row.accuracy}%`} · ${row.errors} err`
        : (d.games ? 'no moves' : '–');
      el.className = has ? (row.errors > 0 ? 'warn' : 'good') : '';
      el.title = has
        ? `${row.lost} centipawns lost over ${row.moves} graded move${row.moves === 1 ? '' : 's'}, ${row.errors} error${row.errors === 1 ? '' : 's'}, ${row.blunders} blunder${row.blunders === 1 ? '' : 's'}.`
        : (d.games ? 'No graded move with the clock this low.' : 'Finish a game with graded moves and a clock to see time trouble.');
    }
  }

  // Worst reviewed games in the filter: error count, accuracy and the pattern
  // that hurt. A row with a known opening is a filter button, matching the
  // opening rows above.
  paintWorstGames(rows, opening) {
    const box = this.el.worstGames;
    if (!box) return;
    const list = Array.isArray(rows) ? rows : [];
    const key = `${opening || 'all'}|${JSON.stringify(list)}`;
    if (this.worstKey === key) return;
    this.worstKey = key;
    const nodes = [];
    for (const row of list) {
      const line = document.createElement('button');
      line.type = 'button';
      line.className = 'worst-row';
      line.dataset.opening = row.opening;
      const known = row.opening && row.opening !== 'unknown';
      if (!known) line.dataset.unknown = 'true';
      if (known && opening === row.opening) line.setAttribute('aria-current', 'true');
      line.title = known
        ? `Filter Stats by ${row.opening}`
        : 'No opening label stored for this game';
      const main = document.createElement('span');
      main.className = 'wr-main';
      const head = document.createElement('span');
      head.className = 'wr-head';
      const name = document.createElement('b');
      name.textContent = row.opening;
      const detail = document.createElement('span');
      detail.textContent = `${row.result} · ${row.accuracy === null ? '–' : `${row.accuracy}%`} · ${row.errors} err`;
      head.append(name, detail);
      main.appendChild(head);
      if (row.pattern) {
        const pattern = document.createElement('i');
        pattern.textContent = row.pattern;
        main.appendChild(pattern);
      }
      const meta = document.createElement('span');
      meta.className = 'wr-meta';
      meta.textContent = `${row.errors} err`;
      line.append(main, meta);
      if (known) {
        line.addEventListener('click', () => {
          if (!this.el.statsOpening) return;
          this.el.statsOpening.value = opening === row.opening ? 'all' : row.opening;
          this.render(this.lastView);
        });
      }
      line.setAttribute('aria-label', `${row.opening}, ${row.result}, ${row.accuracy === null ? 'no accuracy' : `${row.accuracy}% accuracy`}, ${row.errors} errors${row.pattern ? `, ${row.pattern}` : ''}${known ? ', click to filter' : ''}`);
      nodes.push(line);
    }
    if (!nodes.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'no reviewed games yet';
      nodes.push(empty);
    }
    box.replaceChildren(...nodes);
    box.setAttribute('aria-label', list.length
      ? `Worst reviewed games by errors: ${list.slice(0, 3).map((row) => `${row.opening} ${row.errors} err`).join(', ')}`
      : 'No reviewed games yet');
  }

  // Your own marked mistakes across the reviewed games in the filter, newest
  // game first and the costliest move first. A row with a known opening is a
  // filter button, matching the Worst games card above.
  paintMistakeFeed(rows, opening) {
    const box = this.el.mistakeFeed;
    if (!box) return;
    const list = Array.isArray(rows) ? rows : [];
    const key = `${opening || 'all'}|${JSON.stringify(list)}`;
    if (this.mistakeKey === key) return;
    this.mistakeKey = key;
    const nodes = [];
    for (const row of list) {
      const line = document.createElement('button');
      line.type = 'button';
      line.className = 'worst-row mistake-row';
      line.dataset.opening = row.opening;
      line.dataset.label = row.label;
      const known = row.opening && row.opening !== 'unknown';
      if (!known) line.dataset.unknown = 'true';
      if (known && opening === row.opening) line.setAttribute('aria-current', 'true');
      const move = `${moveNumberLabel(row.ply, row.side)} ${row.san || '–'}`;
      line.title = `${move} ${row.label}, ${row.loss} centipawns lost${row.best ? `; best move ${row.best}` : ''}${row.why ? `; ${row.why}` : ''}${known ? ` · click to filter by ${row.opening}` : ''}`;
      const main = document.createElement('span');
      main.className = 'wr-main';
      const head = document.createElement('span');
      head.className = 'wr-head';
      const name = document.createElement('b');
      name.textContent = move;
      const detail = document.createElement('span');
      detail.textContent = row.opening;
      head.append(name, detail);
      main.appendChild(head);
      const hint = document.createElement('i');
      hint.textContent = `${row.label}${row.best ? ` · best ${row.best}` : ''}${row.why ? ` · ${row.why}` : ''}`;
      main.appendChild(hint);
      const meta = document.createElement('span');
      meta.className = 'wr-meta';
      meta.textContent = `-${row.loss} cp`;
      line.append(main, meta);
      if (known) {
        line.addEventListener('click', () => {
          if (!this.el.statsOpening) return;
          this.el.statsOpening.value = opening === row.opening ? 'all' : row.opening;
          this.render(this.lastView);
        });
      }
      line.setAttribute('aria-label', `${move}, ${row.label}, ${row.loss} centipawns lost${row.best ? `, best move ${row.best}` : ''}${row.why ? `, ${row.why}` : ''}, ${row.opening}${known ? ', click to filter' : ''}`);
      nodes.push(line);
    }
    if (!nodes.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'no marked mistakes yet';
      nodes.push(empty);
    }
    box.replaceChildren(...nodes);
    box.setAttribute('aria-label', list.length
      ? `Your marked mistakes to review: ${list.slice(0, 3).map((row) => `${row.label} ${row.san}`).join(', ')}`
      : 'No marked mistakes yet');
  }

  // Mistake themes: the flagged moves of the filter grouped by their plain
  // reason. A row with a retry puzzle is a button that opens that puzzle in
  // the Retry card; a row without one is plain text.
  paintThemes(data) {
    const d = data || reportMistakeThemes([]);
    if (this.el.themeSamples) this.el.themeSamples.textContent = d.rows.length ? `${d.rows.length} theme${d.rows.length === 1 ? '' : 's'}` : 'from your reviews';
    if (this.el.themeSummary) {
      this.el.themeSummary.textContent = d.total ? d.label : '–';
      this.el.themeSummary.title = d.detail;
    }
    const box = this.el.themeList;
    if (!box) return;
    const rows = Array.isArray(d.rows) ? d.rows : [];
    const key = JSON.stringify(rows);
    if (this.themeKey === key) return;
    this.themeKey = key;
    const nodes = [];
    for (const row of rows) {
      const line = document.createElement(row.puzzleId ? 'button' : 'div');
      if (row.puzzleId) line.type = 'button';
      line.className = 'worst-row theme-item';
      line.dataset.theme = row.key;
      if (!row.puzzleId) line.dataset.static = 'true';
      line.title = `${row.label}: ${row.count} flagged move${row.count === 1 ? '' : 's'} over ${row.games} game${row.games === 1 ? '' : 's'}, ${row.loss} centipawns lost.${row.puzzleId ? ' Click to open the worst one in Retry.' : ''}`;
      const main = document.createElement('span');
      main.className = 'wr-main';
      const head = document.createElement('span');
      head.className = 'wr-head';
      const name = document.createElement('b');
      name.textContent = row.label;
      const detail = document.createElement('span');
      detail.textContent = `${row.games} game${row.games === 1 ? '' : 's'}`;
      head.append(name, detail);
      main.appendChild(head);
      const hint = document.createElement('i');
      hint.textContent = `${row.count} move${row.count === 1 ? '' : 's'}${row.puzzleId ? ' · click to retry the worst one' : ''}`;
      main.appendChild(hint);
      const meta = document.createElement('span');
      meta.className = 'wr-meta';
      meta.textContent = `-${row.loss} cp`;
      line.append(main, meta);
      if (row.puzzleId) {
        line.addEventListener('click', () => {
          this.retryId = row.puzzleId;
          this.retryShown = false;
          this.retrySolved = false;
          this.retrySelected = '';
          this.retryMisses = 0;
          this.retryKey = '';
          this.render(Object.assign({}, this.lastView || {}, { reportHistory: (this.lastView && this.lastView.reportHistory) || [] }));
          const card = this.el.retryBoard ? this.el.retryBoard.closest('.card') : null;
          const views = card ? card.closest('.views') : null;
          if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
        });
      }
      line.setAttribute('aria-label', `${row.label}, ${row.count} flagged move${row.count === 1 ? '' : 's'} over ${row.games} game${row.games === 1 ? '' : 's'}, ${row.loss} centipawns lost${row.puzzleId ? ', click to retry the worst one' : ''}`);
      nodes.push(line);
    }
    if (!nodes.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'no themes yet';
      nodes.push(empty);
    }
    box.replaceChildren(...nodes);
    box.setAttribute('aria-label', rows.length
      ? `Mistake themes: ${rows.slice(0, 3).map((row) => `${row.label} ${row.count}`).join(', ')}`
      : 'No mistake themes yet');
  }

  // Next study actions from the filter's own games. Rows with an opening
  // filter Stats, matching the leak and worst-game rows; the rest are text.
  paintStudyPlan(data, opening) {
    const d = data || reportStudyPlan([]);
    if (this.el.planSamples) this.el.planSamples.textContent = d.reviewed ? `${d.reviewed} reviewed` : 'from your games';
    if (this.el.planSummary) {
      this.el.planSummary.textContent = d.label;
      this.el.planSummary.title = d.detail;
    }
    const box = this.el.studyPlan;
    if (!box) return;
    const items = Array.isArray(d.items) ? d.items : [];
    const key = `${opening || 'all'}|${JSON.stringify(items)}|${d.label}`;
    if (this.planKey === key) return;
    this.planKey = key;
    const nodes = [];
    for (const item of items) {
      const line = document.createElement(item.opening ? 'button' : 'div');
      line.className = 'worst-row plan-row';
      if (item.opening) {
        line.type = 'button';
        line.dataset.opening = item.opening;
        if (opening === item.opening) line.setAttribute('aria-current', 'true');
        line.title = `Filter Stats by ${item.opening}`;
        line.addEventListener('click', () => {
          if (!this.el.statsOpening) return;
          this.el.statsOpening.value = opening === item.opening ? 'all' : item.opening;
          this.render(this.lastView);
        });
      } else {
        line.dataset.unknown = 'true';
      }
      const main = document.createElement('span');
      main.className = 'wr-main';
      const head = document.createElement('span');
      head.className = 'wr-head';
      const title = document.createElement('b');
      title.textContent = item.title;
      head.appendChild(title);
      const detail = document.createElement('i');
      detail.textContent = item.detail;
      main.append(head, detail);
      line.appendChild(main);
      line.setAttribute('aria-label', `${item.title}. ${item.detail}`);
      nodes.push(line);
    }
    if (!nodes.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = d.reviewed ? 'no repeated leak yet' : 'finish a reviewed game to build a plan';
      nodes.push(empty);
    }
    box.replaceChildren(...nodes);
    box.setAttribute('aria-label', items.length
      ? `Study plan: ${items.map((item) => item.title).join(', ')}`
      : 'No study plan yet');
  }

  // Seven-day due forecast under the Drill queue header: one column per day
  // from today, counted from the queue's own due dates. Columns scale to the
  // tallest day, so a quiet week reads as an empty strip, not an invented one.
  paintDrillForecast(queue, now) {
    const bars = this.el.drillForecastBars;
    const line = this.el.drillForecastLine;
    const week = this.el.drillForecastWeek;
    const wrap = this.el.drillForecast;
    if (!bars) return;
    // The same clock the queue was built with: a fresh drill is due at that
    // instant, and reading Date.now() again a few ms later would count every
    // new drill as late.
    const f = reportDrillForecast(queue, now);
    const cards = queue && Array.isArray(queue.cards) ? queue.cards : [];
    const key = `${cards.length}|${f.days.join(',')}`;
    if (this.forecastKey !== key) {
      this.forecastKey = key;
      const max = Math.max(1, ...f.days);
      const nodes = [];
      for (let i = 0; i < f.days.length; i += 1) {
        const n = f.days[i];
        const col = document.createElement('div');
        col.className = n ? 'drill-forecast-col' : 'drill-forecast-col zero';
        if (i === 0) col.dataset.today = '1';
        col.setAttribute('aria-label', `${i === 0 ? 'today' : `in ${i}d`}: ${n} drill${n === 1 ? '' : 's'}`);
        const count = document.createElement('b');
        count.textContent = n ? String(n) : '';
        const bar = document.createElement('i');
        bar.style.height = n ? `${Math.max(3, Math.round((n / max) * 18))}px` : '2px';
        col.append(count, bar);
        nodes.push(col);
      }
      bars.replaceChildren(...nodes);
    }
    if (line) line.textContent = f.label;
    if (week) {
      const late = f.late ? ` · ${f.late} late` : '';
      week.textContent = cards.length ? `peak day +${f.peak}d${late}` : '';
      week.title = cards.length
        ? `${f.total} drill${f.total === 1 ? '' : 's'} in the next seven days; peak day is ${f.peak === 0 ? 'today' : `in ${f.peak}d`}.`
        : 'No drills in the next seven days.';
    }
    if (wrap) {
      wrap.setAttribute('aria-label', cards.length
        ? `Next seven days: ${f.days.map((n, i) => `${i === 0 ? 'today' : `in ${i}d`} ${n}`).join(', ')}`
        : 'No drills due in the next seven days');
    }
  }

  // Spaced drills from the same filtered leaks as the Study plan. Each row
  // persists a due date and box per account; done advances the interval and
  // again resets the drill to today. Opening rows also filter Stats.
  paintDrills(data, opening, account, now) {
    const d = data || reportDrillQueue([]);
    if (this.el.drillSamples) this.el.drillSamples.textContent = d.total ? d.label : 'from your games';
    if (this.el.drillSummary) {
      const next = (d.cards || []).find((card) => card.status === 'scheduled');
      this.el.drillSummary.textContent = d.total
        ? (d.due ? `${d.due} due now` : (next ? `next ${next.dueLabel}` : '–'))
        : '–';
      this.el.drillSummary.title = d.detail;
    }
    this.paintDrillForecast(d, now);
    const box = this.el.drillList;
    if (!box) return;
    const cards = Array.isArray(d.cards) ? d.cards : [];
    const key = `${account || ''}|${opening || 'all'}|${JSON.stringify(cards)}`;
    if (this.drillKey === key) return;
    this.drillKey = key;
    const nodes = [];
    for (const card of cards) {
      const row = document.createElement('div');
      row.className = 'drill-row';
      row.dataset.key = card.key;
      row.dataset.status = card.status;
      const main = document.createElement('div');
      main.className = 'drill-main';
      if (card.opening) {
        const title = document.createElement('button');
        title.type = 'button';
        title.className = 'drill-title';
        title.textContent = card.title;
        title.title = `Filter Stats by ${card.opening}`;
        if (opening === card.opening) title.setAttribute('aria-current', 'true');
        title.addEventListener('click', () => {
          if (!this.el.statsOpening) return;
          this.el.statsOpening.value = opening === card.opening ? 'all' : card.opening;
          this.render(this.lastView);
        });
        main.appendChild(title);
      } else {
        const title = document.createElement('b');
        title.className = 'drill-title';
        title.textContent = card.title;
        main.appendChild(title);
      }
      const detail = document.createElement('span');
      detail.className = 'drill-detail';
      detail.textContent = card.detail;
      const meta = document.createElement('span');
      meta.className = 'drill-meta';
      meta.textContent = `${card.dueLabel} · box ${card.box}/5`;
      main.append(detail, meta);
      const acts = document.createElement('div');
      acts.className = 'drill-acts';
      const done = document.createElement('button');
      done.type = 'button';
      done.className = 'drill-btn';
      done.textContent = 'done';
      done.title = 'Advance the spaced review: 1, 3, 7, 14 and 30 days.';
      done.setAttribute('aria-label', `Mark ${card.title} done`);
      const again = document.createElement('button');
      again.type = 'button';
      again.className = 'drill-btn';
      again.textContent = 'again';
      again.title = 'Reset this drill to due today.';
      again.setAttribute('aria-label', `Reset ${card.title}`);
      const mark = (action) => {
        const acct = account || '';
        const current = readDrillState(acct);
        const done = drillMarkWithLog(current, readDrillLog(acct), card.key, action, Date.now());
        saveDrillState(acct, done.state);
        saveDrillLog(acct, done.log);
        // The next render must rebuild both the rows and the forecast from the
        // saved state: the cached keys otherwise keep the old due dates.
        this.drillKey = '';
        this.forecastKey = '';
        this.render(Object.assign({}, this.lastView || {}, { reportHistory: (this.lastView && this.lastView.reportHistory) || [] }));
      };
      done.addEventListener('click', () => mark('done'));
      again.addEventListener('click', () => mark('again'));
      acts.append(done, again);
      row.append(main, acts);
      row.setAttribute('aria-label', `${card.title}. ${card.detail}. ${card.dueLabel}.`);
      nodes.push(row);
    }
    if (!nodes.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = d.total ? 'no drills yet' : 'finish a reviewed game to build a drill queue';
      nodes.push(empty);
    }
    box.replaceChildren(...nodes);
    box.setAttribute('aria-label', cards.length
      ? `Drill queue: ${cards.map((card) => `${card.title} ${card.dueLabel}`).join(', ')}`
      : 'No drills yet');
  }

  // Retry puzzles from your own flagged moves: the position before the move
  // sits on a small board, the answer stays hidden until you pick a move or
  // press show answer, and the schedule is the drill queue's. The board is
  // rebuilt only when the puzzle, the selected square or the answer changes.
  paintRetry(data, account) {
    const q = data || reportRetryQueue([]);
    const cards = Array.isArray(q.cards) ? q.cards : [];
    const el = this.el;
    if (el.retrySamples) el.retrySamples.textContent = q.total ? q.label : 'your mistakes';
    if (el.retrySummary) {
      const next = cards.find((card) => card.status === 'scheduled');
      el.retrySummary.textContent = q.total
        ? (q.due ? `${q.due} due now` : (next ? `next ${next.dueLabel}` : '–'))
        : '–';
      el.retrySummary.title = q.detail;
    }
    if (!el.retryBoard) return;
    this.retryCards = cards;
    if (!cards.length) {
      this.retryCurrent = null;
      const key = `empty|${account || ''}`;
      if (this.retryKey !== key) {
        this.retryKey = key;
        el.retryBoard.replaceChildren();
        el.retryBoard.hidden = true;
        if (el.retryPrompt) el.retryPrompt.textContent = 'no puzzles yet';
        if (el.retryMsg) {
          el.retryMsg.textContent = 'finish a reviewed game with a flagged move to build retry puzzles';
          el.retryMsg.className = 'retry-msg';
        }
        if (el.retryShow) el.retryShow.disabled = true;
        if (el.retryNext) el.retryNext.disabled = true;
      }
      return;
    }
    let current = cards.find((card) => card.id === this.retryId) || null;
    if (!current) {
      current = cards.find((card) => card.status === 'due') || cards[0];
      this.retryId = current.id;
      this.retryShown = false;
      this.retrySolved = false;
      this.retrySelected = '';
      this.retryMisses = 0;
    }
    this.retryCurrent = current;
    if (el.retryShow) el.retryShow.disabled = this.retryShown;
    if (el.retryNext) el.retryNext.disabled = cards.length < 2 && this.retryShown;
    const flipped = current.side === 'b';
    const selected = this.retrySelected;
    const key = [current.id, current.box, current.due, flipped ? 'b' : 'w', selected, this.retryShown ? 'shown' : 'ask', this.retryMisses].join('|');
    if (this.retryKey !== key) {
      this.retryKey = key;
      const state = typeof Chess !== 'undefined' && Chess.parseFen ? Chess.parseFen(current.fen) : null;
      const legal = state && Chess.generateLegalMoves ? Chess.generateLegalMoves(state) : [];
      const bestFrom = current.bestUci.slice(0, 2);
      const bestTo = current.bestUci.slice(2, 4);
      const playedFrom = current.uci.slice(0, 2);
      const playedTo = current.uci.slice(2, 4);
      const targets = new Set();
      if (selected && state) {
        for (const move of legal) {
          if (Chess.squareName(move.fromFile, move.fromRank) === selected) targets.add(Chess.squareName(move.toFile, move.toRank));
        }
      }
      const good = this.retryShown ? [bestFrom, bestTo] : [];
      const bad = this.retryShown ? [playedFrom, playedTo] : [];
      this.#paintMiniBoard(el.retryBoard, current.fen, flipped, selected, targets, good, bad, `Retry board: ${current.side === 'w' ? 'white' : 'black'} to move, move ${Math.max(1, Math.ceil(current.ply / 2))}`);
      if (el.retryPrompt) {
        const move = moveNumberLabel(current.ply, current.side);
        el.retryPrompt.textContent = this.retryShown
          ? (this.retrySolved
            ? `right! ${current.best || current.bestUci} is the best move · you played ${current.san}`
            : `best ${current.best || current.bestUci} · you played ${current.san}`)
          : `find a better move · ${move} · ${current.label} · -${current.loss} cp${current.status === 'scheduled' ? ` · ${current.dueLabel}` : ''}`;
      }
      if (el.retryMsg) {
        const why = current.why ? ` · ${current.why}` : '';
        if (this.retryShown) {
          el.retryMsg.textContent = `${this.retrySolved ? 'solved' : 'answer shown'}${why}`;
          el.retryMsg.className = `retry-msg ${this.retrySolved ? 'good' : 'bad'}`;
        } else if (this.retryMisses) {
          el.retryMsg.textContent = `not the best · try again (${this.retryMisses} wrong)`;
          el.retryMsg.className = 'retry-msg bad';
        } else {
          el.retryMsg.textContent = 'click a piece, then its target square';
          el.retryMsg.className = 'retry-msg';
        }
      }
    }
  }

  // Blunder check: one move from your reviewed games on the board before it
  // was played, and the question is safe or blunder. The move is marked on the
  // board; the answer stays hidden until a pick or show answer. The schedule
  // is the drill queue's, saved per account.
  paintSafe(data, account) {
    const q = data || reportSafeQueue([]);
    const cards = Array.isArray(q.cards) ? q.cards : [];
    const el = this.el;
    if (el.safeSamples) el.safeSamples.textContent = q.total ? q.label : 'your moves';
    if (el.safeSummary) {
      const next = cards.find((card) => card.status === 'scheduled');
      el.safeSummary.textContent = q.total
        ? (q.due ? `${q.due} due now` : (next ? `next ${next.dueLabel}` : '–'))
        : '–';
      el.safeSummary.title = q.detail;
    }
    if (!el.safeBoard) return;
    this.safeCards = cards;
    if (!cards.length) {
      this.safeCurrent = null;
      const key = `empty|${account || ''}`;
      if (this.safeKey !== key) {
        this.safeKey = key;
        el.safeBoard.replaceChildren();
        el.safeBoard.hidden = true;
        if (el.safePrompt) el.safePrompt.textContent = 'no questions yet';
        if (el.safeMsg) {
          el.safeMsg.textContent = 'finish a reviewed game with a flagged blunder to build safe or blunder checks';
          el.safeMsg.className = 'retry-msg';
        }
        if (el.safeSafe) el.safeSafe.disabled = true;
        if (el.safeBlunder) el.safeBlunder.disabled = true;
        if (el.safeShow) el.safeShow.disabled = true;
        if (el.safeNext) el.safeNext.disabled = true;
      }
      return;
    }
    let current = cards.find((card) => card.id === this.safeId) || null;
    if (!current) {
      current = cards.find((card) => card.status === 'due') || cards[0];
      this.safeId = current.id;
      this.safeShown = false;
      this.safeSolved = false;
      this.safePick = '';
    }
    this.safeCurrent = current;
    if (el.safeSafe) el.safeSafe.disabled = this.safeShown;
    if (el.safeBlunder) el.safeBlunder.disabled = this.safeShown;
    if (el.safeShow) el.safeShow.disabled = this.safeShown;
    if (el.safeNext) el.safeNext.disabled = cards.length < 2 && this.safeShown;
    const flipped = current.side === 'b';
    const key = [current.id, current.box, current.due, flipped ? 'b' : 'w', this.safeShown ? 'shown' : 'ask', this.safeSolved ? 'solved' : 'shown', this.safePick].join('|');
    if (this.safeKey !== key) {
      this.safeKey = key;
      const from = current.moveUci.slice(0, 2);
      const to = current.moveUci.slice(2, 4);
      const good = this.safeShown && current.kind === 'safe' ? [from, to] : [];
      const bad = this.safeShown && current.kind === 'blunder' ? [from, to] : [];
      this.#paintMiniBoard(el.safeBoard, current.fen, flipped, this.safeShown ? '' : from, new Set(this.safeShown ? [] : [to]), good, bad, `Blunder check board: ${current.side === 'w' ? 'white' : 'black'} to move, move ${Math.max(1, Math.ceil(current.ply / 2))}`, false);
      const move = moveNumberLabel(current.ply, current.side);
      const answer = current.kind === 'safe' ? 'it is safe' : 'it is a blunder';
      if (el.safePrompt) {
        el.safePrompt.textContent = this.safeShown
          ? `${this.safeSolved ? 'right! ' : ''}${answer}`
          : `safe or blunder? · ${move} ${current.move}${current.status === 'scheduled' ? ` · ${current.dueLabel}` : ''}`;
      }
      if (el.safeMsg) {
        if (this.safeShown) {
          el.safeMsg.textContent = `${this.safeSolved ? 'solved' : (this.safePick ? 'wrong' : 'answer shown')} · ${current.note}`;
          el.safeMsg.className = `retry-msg ${this.safeSolved ? 'good' : 'bad'}`;
        } else {
          el.safeMsg.textContent = 'pick safe or blunder';
          el.safeMsg.className = 'retry-msg';
        }
      }
    }
  }

  // Book check: the account's own opening moves. The board shows the position
  // before the move and three move buttons hold the answer and two other
  // moves. A wrong pick stays for another try; a right pick or show answer
  // reveals the move and marks the card.
  paintBook(data, account) {
    const q = data || reportBookQueue([]);
    const cards = Array.isArray(q.cards) ? q.cards : [];
    const el = this.el;
    if (el.bookSamples) el.bookSamples.textContent = q.total ? q.label : 'your openings';
    if (el.bookSummary) {
      const next = cards.find((card) => card.status === 'scheduled');
      el.bookSummary.textContent = q.total
        ? (q.due ? `${q.due} due now` : (next ? `next ${next.dueLabel}` : '–'))
        : '–';
      el.bookSummary.title = q.detail;
    }
    if (!el.bookBoard) return;
    this.bookCards = cards;
    if (!cards.length) {
      this.bookCurrent = null;
      this.bookId = '';
      this.bookShown = false;
      this.bookSolved = false;
      this.bookPick = '';
      this.bookMisses = 0;
      const key = `empty|${account || ''}`;
      if (this.bookKey !== key) {
        this.bookKey = key;
        el.bookBoard.replaceChildren();
        el.bookBoard.hidden = true;
        if (el.bookOptions) {
          el.bookOptions.replaceChildren();
          el.bookOptions.hidden = true;
        }
        if (el.bookPrompt) el.bookPrompt.textContent = 'no questions yet';
        if (el.bookMsg) {
          el.bookMsg.textContent = 'finish a game with a stored opening line to build book checks';
          el.bookMsg.className = 'retry-msg';
        }
        if (el.bookShow) el.bookShow.disabled = true;
        if (el.bookNext) el.bookNext.disabled = true;
      }
      return;
    }
    let current = cards.find((card) => card.id === this.bookId) || null;
    if (!current) {
      current = cards.find((card) => card.status === 'due') || cards[0];
      this.bookId = current.id;
      this.bookShown = false;
      this.bookSolved = false;
      this.bookPick = '';
      this.bookMisses = 0;
    }
    this.bookCurrent = current;
    if (el.bookShow) el.bookShow.disabled = this.bookShown;
    if (el.bookNext) el.bookNext.disabled = cards.length < 2 && this.bookShown;
    const flipped = current.side === 'b';
    const key = [current.id, current.box, current.due, flipped ? 'b' : 'w', this.bookShown ? 'shown' : 'ask', this.bookSolved ? 'solved' : 'shown', this.bookPick, this.bookMisses].join('|');
    if (this.bookKey === key) return;
    this.bookKey = key;
    const answerFrom = current.answerUci.slice(0, 2);
    const answerTo = current.answerUci.slice(2, 4);
    const pick = current.options.find((option) => option.san === this.bookPick) || null;
    const good = this.bookShown && (this.bookSolved || !this.bookPick) ? [answerFrom, answerTo] : [];
    const bad = pick && !this.bookSolved ? [pick.uci.slice(0, 2), pick.uci.slice(2, 4)] : [];
    this.#paintMiniBoard(el.bookBoard, current.fen, flipped, '', new Set(), good, bad, `Book check board: ${current.side === 'w' ? 'white' : 'black'} to move, move ${Math.max(1, Math.ceil(current.ply / 2))}`, false);
    const move = moveNumberLabel(current.ply, current.side);
    if (el.bookPrompt) {
      el.bookPrompt.textContent = this.bookShown
        ? `${this.bookSolved ? 'right! ' : 'your move was '}${current.answer}`
        : `your move · ${move}${current.status === 'scheduled' ? ` · ${current.dueLabel}` : ''}`;
    }
    if (el.bookMsg) {
      if (this.bookShown) {
        el.bookMsg.textContent = `${this.bookSolved ? 'solved' : 'answer shown'} · ${current.opening} · ${current.games} game${current.games === 1 ? '' : 's'}`;
        el.bookMsg.className = `retry-msg ${this.bookSolved ? 'good' : 'bad'}`;
      } else if (this.bookPick) {
        el.bookMsg.textContent = `wrong · try again (${this.bookMisses} wrong)`;
        el.bookMsg.className = 'retry-msg bad';
      } else {
        el.bookMsg.textContent = 'pick your move';
        el.bookMsg.className = 'retry-msg';
      }
    }
    if (el.bookOptions) {
      el.bookOptions.hidden = false;
      const nodes = current.options.map((option) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'book-option';
        btn.dataset.san = option.san;
        btn.textContent = option.san;
        btn.title = `Play ${option.san}`;
        if (this.bookShown) {
          btn.disabled = true;
          if (option.san === current.answer) btn.classList.add('good');
        } else if (option.san === this.bookPick) {
          btn.classList.add('bad');
        }
        return btn;
      });
      el.bookOptions.replaceChildren(...nodes);
    }
  }

  // The small 8x8 board shared by the Retry, Threat check and Blunder check
  // cards: 64 cells with the filled piece glyphs, the selected square, the
  // legal targets as dots and the green / red answer squares. Only the Retry
  // and Threat check cards are clickable; the Blunder check board is read only.
  #paintMiniBoard(board, fen, flipped, selected, targets, good, bad, label, interactive = true) {
    const cells = retryBoardCells(fen, flipped);
    const nodes = [];
    for (const cell of cells) {
      const btn = document.createElement(interactive ? 'button' : 'span');
      if (interactive) btn.type = 'button';
      else btn.setAttribute('aria-hidden', 'true');
      btn.className = `retry-cell ${cell.light ? 'light' : 'dark'}`;
      btn.dataset.sq = cell.square;
      if (cell.piece) {
        const glyph = document.createElement('span');
        glyph.className = `retry-piece ${cell.piece === cell.piece.toUpperCase() ? 'w' : 'b'}`;
        glyph.textContent = RETRY_GLYPHS[cell.piece.toUpperCase()] || '';
        btn.appendChild(glyph);
      }
      if (selected === cell.square) btn.classList.add('sel');
      if (targets.has(cell.square)) btn.classList.add('target');
      if (good.includes(cell.square)) btn.classList.add('good');
      else if (bad.includes(cell.square)) btn.classList.add('bad');
      if (interactive) {
        const side = cell.piece ? (cell.piece === cell.piece.toUpperCase() ? 'white ' : 'black ') : '';
        const name = cell.piece ? `${side}${RETRY_NAMES[cell.piece.toUpperCase()] || 'piece'}` : 'empty';
        btn.setAttribute('aria-label', `${cell.square} ${name}`);
      }
      nodes.push(btn);
    }
    board.replaceChildren(...nodes);
    board.hidden = false;
    board.setAttribute('aria-label', label);
  }

  // Threat check: the position before your flagged move, you to move. Find
  // what the opponent threatens (the attacker square and its target) or say
  // nothing is hanging. The schedule is the drill queue's, saved per account.
  paintThreat(data, account) {
    const q = data || reportThreatQueue([]);
    const cards = Array.isArray(q.cards) ? q.cards : [];
    const el = this.el;
    if (el.threatSamples) el.threatSamples.textContent = q.total ? q.label : 'your last look';
    if (el.threatSummary) {
      const next = cards.find((card) => card.status === 'scheduled');
      el.threatSummary.textContent = q.total
        ? (q.due ? `${q.due} due now` : (next ? `next ${next.dueLabel}` : '–'))
        : '–';
      el.threatSummary.title = q.detail;
    }
    if (!el.threatBoard) return;
    this.threatCards = cards;
    if (!cards.length) {
      this.threatCurrent = null;
      const key = `empty|${account || ''}`;
      if (this.threatKey !== key) {
        this.threatKey = key;
        el.threatBoard.replaceChildren();
        el.threatBoard.hidden = true;
        if (el.threatPrompt) el.threatPrompt.textContent = 'no checks yet';
        if (el.threatMsg) {
          el.threatMsg.textContent = 'finish a reviewed game with a flagged move to build threat checks';
          el.threatMsg.className = 'retry-msg';
        }
        if (el.threatNo) el.threatNo.disabled = true;
        if (el.threatShow) el.threatShow.disabled = true;
        if (el.threatNext) el.threatNext.disabled = true;
      }
      return;
    }
    let current = cards.find((card) => card.id === this.threatId) || null;
    if (!current) {
      current = cards.find((card) => card.status === 'due') || cards[0];
      this.threatId = current.id;
      this.threatShown = false;
      this.threatSolved = false;
      this.threatSelected = '';
      this.threatMisses = 0;
      this.threatMissKind = '';
      this.threatHint = '';
    }
    this.threatCurrent = current;
    if (el.threatNo) el.threatNo.disabled = this.threatShown;
    if (el.threatShow) el.threatShow.disabled = this.threatShown;
    if (el.threatNext) el.threatNext.disabled = cards.length < 2 && this.threatShown;
    const threat = current.threat || { kind: 'none' };
    const flipped = current.side === 'b';
    const selected = this.threatSelected;
    const key = [current.id, current.box, current.due, flipped ? 'b' : 'w', selected, this.threatShown ? 'shown' : 'ask', this.threatSolved ? 'solved' : 'shown', this.threatMisses, this.threatMissKind, this.threatHint].join('|');
    if (this.threatKey !== key) {
      this.threatKey = key;
      const state = typeof Chess !== 'undefined' && Chess.parseFen ? Chess.parseFen(current.fen) : null;
      const opp = state ? { ...state, turn: state.turn === 'w' ? 'b' : 'w', ep: '-' } : null;
      const legal = opp && Chess.generateLegalMoves ? Chess.generateLegalMoves(opp) : [];
      const targets = new Set();
      if (selected && state) {
        for (const move of legal) {
          if (Chess.squareName(move.fromFile, move.fromRank) === selected) targets.add(Chess.squareName(move.toFile, move.toRank));
        }
      }
      const good = this.threatShown && threat.kind !== 'none' ? [threat.from, threat.to] : [];
      this.#paintMiniBoard(el.threatBoard, current.fen, flipped, selected, targets, good, [], `Threat board: ${current.side === 'w' ? 'white' : 'black'} to move, move ${Math.max(1, Math.ceil(current.ply / 2))}`);
      const move = moveNumberLabel(current.ply, current.side);
      const piece = threat.piece || 'piece';
      const answer = threat.kind === 'mate'
        ? `the ${piece} on ${threat.from} mates on ${threat.to}`
        : (threat.kind === 'capture' ? `the ${piece} on ${threat.from} threatens the ${threat.target} on ${threat.to}` : 'nothing is hanging');
      const why = threat.kind === 'mate'
        ? 'mate in 1'
        : (threat.kind === 'capture' ? `the ${threat.target} on ${threat.to} is hanging` : 'nothing is hanging');
      if (el.threatPrompt) {
        el.threatPrompt.textContent = this.threatShown
          ? `${this.threatSolved ? 'right! ' : ''}${answer}`
          : `what does the opponent threaten? · ${move}${current.status === 'scheduled' ? ` · ${current.dueLabel}` : ''}`;
      }
      if (el.threatMsg) {
        if (this.threatShown) {
          el.threatMsg.textContent = `${this.threatSolved ? 'solved' : 'answer shown'} · ${why}`;
          el.threatMsg.className = `retry-msg ${this.threatSolved ? 'good' : 'bad'}`;
        } else if (this.threatHint) {
          el.threatMsg.textContent = this.threatHint;
          el.threatMsg.className = 'retry-msg';
        } else if (this.threatMisses) {
          el.threatMsg.textContent = this.threatMissKind === 'no'
            ? `there is a threat · try again (${this.threatMisses} wrong)`
            : `not the threat · try again (${this.threatMisses} wrong)`;
          el.threatMsg.className = 'retry-msg bad';
        } else {
          el.threatMsg.textContent = 'click the attacker, then its target · or no threat';
          el.threatMsg.className = 'retry-msg';
        }
      }
    }
  }

  #threatMark(id, action) {
    const acct = this.lastView && this.lastView.account ? this.lastView.account : '';
    const next = drillMark(readThreatState(acct), id, action, Date.now());
    saveThreatState(acct, next);
    this.threatKey = '';
    this.render(Object.assign({}, this.lastView || {}, { reportHistory: (this.lastView && this.lastView.reportHistory) || [] }));
  }

  #threatRepaint() {
    this.threatKey = '';
    this.render(Object.assign({}, this.lastView || {}, { reportHistory: (this.lastView && this.lastView.reportHistory) || [] }));
  }

  #threatShowAnswer() {
    const p = this.threatCurrent;
    if (!p || this.threatShown) return;
    this.threatShown = true;
    this.threatSolved = false;
    this.threatSelected = '';
    this.threatMissKind = '';
    this.threatHint = '';
    this.threatKey = '';
    this.#threatMark(p.id, 'again');
  }

  #threatNextPuzzle() {
    const cards = this.threatCards || [];
    if (!cards.length) return;
    const idx = cards.findIndex((card) => card.id === this.threatId);
    const next = cards[(idx + 1) % cards.length];
    this.threatId = next.id;
    this.threatShown = false;
    this.threatSolved = false;
    this.threatSelected = '';
    this.threatMisses = 0;
    this.threatMissKind = '';
    this.threatHint = '';
    this.threatKey = '';
    this.#threatRepaint();
  }

  #threatNoThreat() {
    const p = this.threatCurrent;
    if (!p || this.threatShown) return;
    const threat = p.threat || { kind: 'none' };
    this.threatSelected = '';
    this.threatHint = '';
    this.threatKey = '';
    if (threat.kind === 'none') {
      this.threatShown = true;
      this.threatSolved = true;
      this.threatMisses = 0;
      this.threatMissKind = '';
      this.#threatMark(p.id, 'done');
      return;
    }
    this.threatMisses += 1;
    this.threatMissKind = 'no';
    this.#threatRepaint();
  }

  #threatClick(sq) {
    const p = this.threatCurrent;
    if (!p || this.threatShown) return;
    if (typeof Chess === 'undefined' || !Chess.parseFen) return;
    const state = Chess.parseFen(p.fen);
    if (!state) return;
    const opp = { ...state, turn: state.turn === 'w' ? 'b' : 'w', ep: '-' };
    const legal = Chess.generateLegalMoves(opp);
    const theirs = (square) => {
      const file = 'abcdefgh'.indexOf(square[0]);
      const rank = Number(square[1]) - 1;
      const piece = state.grid[rank] ? state.grid[rank][file] : '';
      return Boolean(piece) && (state.turn === 'w' ? piece === piece.toLowerCase() : piece === piece.toUpperCase());
    };
    const repaint = () => {
      this.threatKey = '';
      this.render(Object.assign({}, this.lastView || {}, { reportHistory: (this.lastView && this.lastView.reportHistory) || [] }));
    };
    const from = this.threatSelected;
    if (!from) {
      if (theirs(sq)) {
        this.threatSelected = sq;
        this.threatHint = '';
        repaint();
      } else {
        this.threatHint = 'click the opponent\'s piece that attacks';
        repaint();
      }
      return;
    }
    if (sq === from) {
      this.threatSelected = '';
      this.threatHint = '';
      repaint();
      return;
    }
    if (theirs(sq)) {
      this.threatSelected = sq;
      this.threatHint = '';
      repaint();
      return;
    }
    const moves = legal.filter((move) => Chess.squareName(move.fromFile, move.fromRank) === from && Chess.squareName(move.toFile, move.toRank) === sq);
    this.threatSelected = '';
    this.threatHint = '';
    this.threatKey = '';
    if (!moves.length) {
      repaint();
      return;
    }
    const threat = p.threat || { kind: 'none' };
    if ((threat.kind === 'capture' || threat.kind === 'mate') && threat.from === from && threat.to === sq) {
      this.threatShown = true;
      this.threatSolved = true;
      this.threatMisses = 0;
      this.threatMissKind = '';
      this.#threatMark(p.id, 'done');
      return;
    }
    this.threatMisses += 1;
    this.threatMissKind = 'click';
    repaint();
  }

  #safeMark(id, action) {
    const acct = this.lastView && this.lastView.account ? this.lastView.account : '';
    const next = drillMark(readSafeState(acct), id, action, Date.now());
    saveSafeState(acct, next);
    this.safeKey = '';
    this.render(Object.assign({}, this.lastView || {}, { reportHistory: (this.lastView && this.lastView.reportHistory) || [] }));
  }

  #safeRepaint() {
    this.safeKey = '';
    this.render(Object.assign({}, this.lastView || {}, { reportHistory: (this.lastView && this.lastView.reportHistory) || [] }));
  }

  #safeAnswer(pick) {
    const p = this.safeCurrent;
    if (!p || this.safeShown) return;
    this.safePick = pick === 'blunder' ? 'blunder' : 'safe';
    this.safeShown = true;
    this.safeSolved = this.safePick === p.kind;
    this.safeKey = '';
    this.#safeMark(p.id, this.safeSolved ? 'done' : 'again');
  }

  #safeShowAnswer() {
    const p = this.safeCurrent;
    if (!p || this.safeShown) return;
    this.safeShown = true;
    this.safeSolved = false;
    this.safePick = '';
    this.safeKey = '';
    this.#safeMark(p.id, 'again');
  }

  #safeNextQuestion() {
    const cards = this.safeCards || [];
    if (!cards.length) return;
    const idx = cards.findIndex((card) => card.id === this.safeId);
    const next = cards[(idx + 1) % cards.length];
    this.safeId = next.id;
    this.safeShown = false;
    this.safeSolved = false;
    this.safePick = '';
    this.safeKey = '';
    this.#safeRepaint();
  }

  #bookMark(id, action) {
    const acct = this.lastView && this.lastView.account ? this.lastView.account : '';
    const next = drillMark(readBookState(acct), id, action, Date.now());
    saveBookState(acct, next);
    this.bookKey = '';
    this.render(Object.assign({}, this.lastView || {}, { reportHistory: (this.lastView && this.lastView.reportHistory) || [] }));
  }

  #bookRepaint() {
    this.bookKey = '';
    this.render(Object.assign({}, this.lastView || {}, { reportHistory: (this.lastView && this.lastView.reportHistory) || [] }));
  }

  #bookPick(san) {
    const p = this.bookCurrent;
    if (!p || this.bookShown) return;
    const option = p.options.find((row) => row.san === san);
    if (!option) return;
    this.bookPick = san;
    if (san === p.answer) {
      this.bookShown = true;
      this.bookSolved = true;
      this.bookMisses = 0;
      this.bookKey = '';
      this.#bookMark(p.id, 'done');
      if (this.el.bookNext && !this.el.bookNext.disabled) this.el.bookNext.focus();
      return;
    }
    this.bookMisses += 1;
    this.bookKey = '';
    this.#bookMark(p.id, 'again');
    const next = this.el.bookOptions ? this.el.bookOptions.querySelector('.book-option:not([disabled]):not(.bad)') : null;
    if (next) next.focus();
  }

  #bookShowAnswer() {
    const p = this.bookCurrent;
    if (!p || this.bookShown) return;
    this.bookShown = true;
    this.bookSolved = false;
    this.bookPick = '';
    this.bookKey = '';
    this.#bookMark(p.id, 'again');
    if (this.el.bookNext && !this.el.bookNext.disabled) this.el.bookNext.focus();
  }

  #bookNextQuestion() {
    const cards = this.bookCards || [];
    if (!cards.length) return;
    const idx = cards.findIndex((card) => card.id === this.bookId);
    const next = cards[(idx + 1) % cards.length];
    this.bookId = next.id;
    this.bookShown = false;
    this.bookSolved = false;
    this.bookPick = '';
    this.bookMisses = 0;
    this.bookKey = '';
    this.#bookRepaint();
  }

  #retryMark(id, action) {
    const acct = this.lastView && this.lastView.account ? this.lastView.account : '';
    const next = drillMark(readRetryState(acct), id, action, Date.now());
    saveRetryState(acct, next);
    this.retryKey = '';
    this.render(Object.assign({}, this.lastView || {}, { reportHistory: (this.lastView && this.lastView.reportHistory) || [] }));
  }

  #retryShowAnswer() {
    const p = this.retryCurrent;
    if (!p || this.retryShown) return;
    this.retryShown = true;
    this.retrySolved = false;
    this.retrySelected = '';
    this.retryKey = '';
    this.#retryMark(p.id, 'again');
  }

  #retryNextPuzzle() {
    const cards = this.retryCards || [];
    if (!cards.length) return;
    const idx = cards.findIndex((card) => card.id === this.retryId);
    const next = cards[(idx + 1) % cards.length];
    this.retryId = next.id;
    this.retryShown = false;
    this.retrySolved = false;
    this.retrySelected = '';
    this.retryMisses = 0;
    this.retryKey = '';
    this.render(Object.assign({}, this.lastView || {}, { reportHistory: (this.lastView && this.lastView.reportHistory) || [] }));
  }

  #retryClick(sq) {
    const p = this.retryCurrent;
    if (!p || this.retryShown) return;
    if (typeof Chess === 'undefined' || !Chess.parseFen) return;
    const state = Chess.parseFen(p.fen);
    if (!state) return;
    const legal = Chess.generateLegalMoves(state);
    const own = (square) => {
      const file = 'abcdefgh'.indexOf(square[0]);
      const rank = Number(square[1]) - 1;
      const piece = state.grid[rank] ? state.grid[rank][file] : '';
      return Boolean(piece) && (state.turn === 'w' ? piece === piece.toUpperCase() : piece === piece.toLowerCase());
    };
    const repaint = () => {
      this.retryKey = '';
      this.render(Object.assign({}, this.lastView || {}, { reportHistory: (this.lastView && this.lastView.reportHistory) || [] }));
    };
    const from = this.retrySelected;
    if (!from) {
      if (own(sq)) {
        this.retrySelected = sq;
        repaint();
      }
      return;
    }
    if (sq === from) {
      this.retrySelected = '';
      repaint();
      return;
    }
    if (own(sq)) {
      this.retrySelected = sq;
      repaint();
      return;
    }
    const moves = legal.filter((move) => Chess.squareName(move.fromFile, move.fromRank) === from && Chess.squareName(move.toFile, move.toRank) === sq);
    if (!moves.length) {
      this.retrySelected = '';
      repaint();
      return;
    }
    const pick = moves.find((move) => Chess.moveToUci(move) === p.bestUci) || moves.find((move) => move.promotion === 'q') || moves[0];
    const uci = Chess.moveToUci(pick);
    this.retrySelected = '';
    this.retryKey = '';
    if (uci === p.bestUci) {
      this.retryShown = true;
      this.retrySolved = true;
      this.retryMisses = 0;
      this.#retryMark(p.id, 'done');
      return;
    }
    this.retryMisses += 1;
    repaint();
  }

  // Blunder-free streak and best reviewed games in the filter. A best row with
  // a known opening is a filter button, matching the worst games above.
  paintBestGames(data, opening) {
    const d = data || reportBestGames(null);
    if (this.el.cleanSamples) this.el.cleanSamples.textContent = d.games ? `${d.games} reviewed` : 'reviewed games';
    if (this.el.cleanSummary) {
      this.el.cleanSummary.textContent = d.games ? d.label : '–';
      this.el.cleanSummary.title = 'Reviewed games with zero blunders in a row, current and best.';
    }
    if (this.el.cleanCurrent) this.el.cleanCurrent.textContent = d.games ? String(d.current) : '–';
    if (this.el.cleanBest) this.el.cleanBest.textContent = d.games ? String(d.best) : '–';
    if (this.el.cleanLast) {
      this.el.cleanLast.textContent = d.lastClean
        ? `${d.lastClean.opening} · ${d.lastClean.result}${d.lastClean.accuracy === null ? '' : ` · ${d.lastClean.accuracy}%`}`
        : (d.games ? 'none yet' : '–');
      this.el.cleanLast.title = d.lastClean
        ? 'Newest reviewed game with zero blunders.'
        : 'No reviewed game with zero blunders yet.';
    }
    const box = this.el.bestGames;
    if (!box) return;
    const rows = Array.isArray(d.rows) ? d.rows : [];
    const key = `${opening || 'all'}|${JSON.stringify(rows)}`;
    if (this.bestKey === key) return;
    this.bestKey = key;
    const nodes = [];
    for (const row of rows) {
      const line = document.createElement('button');
      line.type = 'button';
      line.className = 'worst-row best-row';
      line.dataset.opening = row.opening;
      const known = row.opening && row.opening !== 'unknown';
      if (!known) line.dataset.unknown = 'true';
      if (known && opening === row.opening) line.setAttribute('aria-current', 'true');
      line.title = known ? `Filter Stats by ${row.opening}` : 'No opening label stored for this game';
      const main = document.createElement('span');
      main.className = 'wr-main';
      const head = document.createElement('span');
      head.className = 'wr-head';
      const name = document.createElement('b');
      name.textContent = row.opening;
      const detail = document.createElement('span');
      detail.textContent = `${row.result} · ${row.accuracy === null ? '–' : `${row.accuracy}%`} · ${row.blunders} blunder${row.blunders === 1 ? '' : 's'}`;
      head.append(name, detail);
      main.appendChild(head);
      if (known) {
        line.addEventListener('click', () => {
          if (!this.el.statsOpening) return;
          this.el.statsOpening.value = opening === row.opening ? 'all' : row.opening;
          this.render(this.lastView);
        });
      }
      const meta = document.createElement('span');
      meta.className = 'wr-meta';
      meta.textContent = `${row.errors} err`;
      line.append(main, meta);
      line.setAttribute('aria-label', `${row.opening}, ${row.result}, ${row.accuracy === null ? 'no accuracy' : `${row.accuracy}% accuracy`}, ${row.blunders} blunders, ${row.errors} errors${known ? ', click to filter' : ''}`);
      nodes.push(line);
    }
    if (!nodes.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'no reviewed games yet';
      nodes.push(empty);
    }
    box.replaceChildren(...nodes);
    box.setAttribute('aria-label', rows.length
      ? `Best reviewed games: ${rows.slice(0, 3).map((row) => `${row.opening} ${row.accuracy === null ? 'no accuracy' : `${row.accuracy}%`}`).join(', ')}`
      : 'No reviewed games yet');
  }

  // Time class rows from the stored field only. A class with no games stays a
  // dash; the best class is named by score, then by sample size.
  paintTimeControls(data) {
    const d = data || reportTimeControls([]);
    if (this.el.tcSamples) {
      this.el.tcSamples.textContent = d.games ? `${d.games} game${d.games === 1 ? '' : 's'}` : 'saved clock class';
    }
    if (this.el.tcSummary) {
      this.el.tcSummary.textContent = d.games ? d.label : '–';
      this.el.tcSummary.title = d.detail;
    }
    const refs = { bullet: 'tcBullet', blitz: 'tcBlitz', rapid: 'tcRapid', daily: 'tcDaily' };
    for (const row of d.rows) {
      const node = this.el[refs[row.key]];
      if (!node) continue;
      node.textContent = row.games ? `${row.score}% · ${row.games}g` : '–';
      node.className = row.games ? (d.best && d.best.key === row.key ? 'good' : '') : '';
      node.title = row.games
        ? `${row.wins}W ${row.draws}D ${row.losses}L · score ${row.score}%${row.accuracy === null ? '' : ` · ${row.accuracy}% accuracy`}${row.acpl === null ? '' : ` · ${row.acpl} cp`} across ${row.games} game${row.games === 1 ? '' : 's'}.`
        : 'No saved game with this time class yet.';
    }
  }

  // Personal records from the saved games: streaks, cleanest ACPL game, best
  // accuracy and the day with most wins. Empty states stay dashes.
  paintRecords(data) {
    const d = data || reportRecords([]);
    if (this.el.recSummary) {
      this.el.recSummary.textContent = d.games ? d.label : '–';
      this.el.recSummary.title = d.detail;
    }
    if (this.el.recStreak) this.el.recStreak.textContent = d.games ? String(d.winStreak) : '–';
    if (this.el.recUnbeaten) this.el.recUnbeaten.textContent = d.games ? String(d.unbeatenStreak) : '–';
    if (this.el.recBestAcpl) {
      this.el.recBestAcpl.textContent = d.bestAcpl ? `${d.bestAcpl.acpl} cp · ${d.bestAcpl.opening}` : '–';
      this.el.recBestAcpl.title = d.bestAcpl
        ? `Lowest mean centipawn loss in this filter: ${d.bestAcpl.acpl} cp, ${d.bestAcpl.result} as ${d.bestAcpl.opening}.`
        : 'No game with graded moves yet.';
    }
    if (this.el.recBestAcc) {
      this.el.recBestAcc.textContent = d.bestAccuracy ? `${d.bestAccuracy.accuracy}% · ${d.bestAccuracy.opening}` : '–';
      this.el.recBestAcc.title = d.bestAccuracy
        ? `Highest reviewed accuracy in this filter: ${d.bestAccuracy.accuracy}%, ${d.bestAccuracy.result} as ${d.bestAccuracy.opening}.`
        : 'No reviewed game yet.';
    }
    if (this.el.recBestDay) {
      this.el.recBestDay.textContent = d.bestDay ? `${d.bestDay.wins}W · ${d.bestDay.date.slice(5)}` : '–';
      this.el.recBestDay.title = d.bestDay
        ? `Most wins in one local day: ${d.bestDay.wins} in ${d.bestDay.games} game${d.bestDay.games === 1 ? '' : 's'} on ${d.bestDay.date}.`
        : 'No win saved yet.';
    }
    if (this.el.recUpset) {
      const u = d.upset;
      if (u) {
        const sign = u.diff > 0 ? '+' : '';
        this.el.recUpset.textContent = `${sign}${u.diff} · ${u.opp} vs ${u.mine}`;
        this.el.recUpset.title = `Biggest upset in this filter: beat ${u.opp} as ${u.opening} while rated ${u.mine} (${sign}${u.diff} rating).`;
      } else {
        this.el.recUpset.textContent = '–';
        this.el.recUpset.title = 'No rated win with both ratings saved yet.';
      }
    }
    if (this.el.recColor) {
      const c = d.byColor || {};
      const side = (s) => (s && s.games ? `${s.percent}%` : '–');
      const w = c.white || { games: 0, wins: 0, percent: null };
      const b = c.black || { games: 0, wins: 0, percent: null };
      this.el.recColor.textContent = d.games ? `W ${side(w)} · B ${side(b)}` : '–';
      this.el.recColor.title = d.games
        ? `Win rate by side in this filter. White ${w.wins}/${w.games} games, black ${b.wins}/${b.games} games.`
        : 'No game saved yet.';
    }
    if (this.el.recSide) {
      const s = d.bySide || {};
      const hi = s.stronger || { games: 0 };
      const lo = s.weaker || { games: 0 };
      const pct = (bucket) => (bucket.games ? `${bucket.score}%` : '–');
      this.el.recSide.textContent = hi.games || lo.games ? `vs hi ${pct(hi)} · lo ${pct(lo)}` : '–';
      this.el.recSide.title = hi.games || lo.games
        ? `Score by opponent rating in this filter. Higher-rated: ${hi.wins}W ${hi.draws}D ${hi.losses}L in ${hi.games} games; lower-rated: ${lo.wins}W ${lo.draws}D ${lo.losses}L in ${lo.games} games.`
        : 'No rated game with both ratings saved yet.';
    }
  }

  paintDoctor() {
    const box = this.el.doctorRows;
    if (!box) return;
    if (this.el.doctorBtn) this.el.doctorBtn.setAttribute('aria-expanded', 'true');
    const view = this.lastView || {};
    const archive = Array.isArray(view.reportHistory) ? view.reportHistory : null;
    const rows = doctorRows(Object.assign({}, view, {
      sessions: archive ? reportSessions(archive) : null,
      level: archive ? reportLevel(archive) : null,
      rivals: archive ? reportRivals(archive) : null,
      conversion: archive ? reportConversion(archive) : null
    }));
    const counts = doctorSummary(rows);
    if (this.el.doctorLine) {
      this.el.doctorLine.hidden = false;
      this.el.doctorLine.dataset.state = counts.state;
    }
    if (this.el.doctorSummary) this.el.doctorSummary.textContent = counts.text;
    box.textContent = '';
    for (const row of rows) {
      const line = document.createElement('div');
      line.className = 'row';
      const label = document.createElement('span');
      label.textContent = row.label;
      const value = document.createElement('b');
      value.className = row.state;
      value.textContent = row.value;
      line.append(label, value);
      box.appendChild(line);
    }
    box.hidden = false;
  }

  #wire() {
    const on = (el, type, fn) => el && el.addEventListener(type, fn);
    on(this.el.doctorBtn, 'click', () => this.paintDoctor());
    on(this.el.nextBtn, 'click', () => {
      const next = this.lastNext;
      if (!next || !this.el.statsOpening) return;
      this.el.statsOpening.value = next.opening;
      this.render(this.lastView);
      this.el.statsOpening.focus();
    });
    on(this.el.filterClear, 'click', () => {
      if (!this.el.statsOpening) return;
      this.el.statsOpening.value = 'all';
      this.render(this.lastView);
      this.el.statsOpening.focus();
    });
    on(this.el.mode, 'click', () => this.setMode(this.cfg.panelMode === 'advanced' ? 'simple' : 'advanced'));
    on(this.el.auto, 'click', () => this.handlers.resumeAuto());
    on(this.el.stop, 'click', () => this.handlers.stop());
    on(this.el.afk, 'click', () => this.handlers.toggleAfk());
    on(this.el.hide, 'click', () => this.handlers.hide());
    on(this.el.min, 'click', () => this.toggleCollapsed());
    on(this.el.checkNow, 'click', () => {
      if (this.handlers.checkUpdate) this.handlers.checkUpdate();
    });

    on(this.el.update, 'click', () => {
      if (this.handlers.openUpdate) this.handlers.openUpdate();
    });
    on(this.el.copyReport, 'click', () => {
      if (this.handlers.copyReport) this.handlers.copyReport();
    });
    on(this.el.copyDay, 'click', () => {
      if (this.handlers.copyDay) this.handlers.copyDay();
    });
    on(this.el.copyBackup, 'click', () => {
      if (this.handlers.copyBackup) this.handlers.copyBackup();
    });
    on(this.el.restoreBackup, 'click', () => {
      if (this.handlers.restoreBackup) this.handlers.restoreBackup();
    });
    on(this.el.copyStats, 'click', () => {
      if (this.handlers.copyStats) this.handlers.copyStats();
    });
    on(this.el.copyDrills, 'click', () => {
      if (this.handlers.copyDrills) this.handlers.copyDrills();
    });
    on(this.el.retryShow, 'click', () => this.#retryShowAnswer());
    on(this.el.retryNext, 'click', () => this.#retryNextPuzzle());
    on(this.el.retryBoard, 'click', (event) => {
      const cell = event.target && event.target.closest ? event.target.closest('.retry-cell') : null;
      if (cell && cell.dataset.sq) this.#retryClick(cell.dataset.sq);
    });
    on(this.el.threatNo, 'click', () => this.#threatNoThreat());
    on(this.el.threatShow, 'click', () => this.#threatShowAnswer());
    on(this.el.threatNext, 'click', () => this.#threatNextPuzzle());
    on(this.el.threatBoard, 'click', (event) => {
      const cell = event.target && event.target.closest ? event.target.closest('.retry-cell') : null;
      if (cell && cell.dataset.sq) this.#threatClick(cell.dataset.sq);
    });
    on(this.el.safeSafe, 'click', () => this.#safeAnswer('safe'));
    on(this.el.safeBlunder, 'click', () => this.#safeAnswer('blunder'));
    on(this.el.safeShow, 'click', () => this.#safeShowAnswer());
    on(this.el.safeNext, 'click', () => this.#safeNextQuestion());
    on(this.el.bookShow, 'click', () => this.#bookShowAnswer());
    on(this.el.bookNext, 'click', () => this.#bookNextQuestion());
    on(this.el.bookOptions, 'click', (event) => {
      const btn = event.target && event.target.closest ? event.target.closest('.book-option') : null;
      if (btn && btn.dataset.san) this.#bookPick(btn.dataset.san);
    });
    on(this.el.copyReviews, 'click', () => {
      if (this.handlers.copyReviews) this.handlers.copyReviews();
    });
    on(this.el.copyStatsJson, 'click', () => {
      if (this.handlers.copyStatsJson) this.handlers.copyStatsJson();
    });
    const refilter = () => this.render(this.lastView);
    on(this.el.statsColor, 'change', refilter);
    on(this.el.statsOpening, 'change', refilter);
    on(this.el.openingSort, 'click', () => {
      const score = this.el.openingSort.dataset.mode !== 'score';
      this.el.openingSort.dataset.mode = score ? 'score' : 'leaks';
      this.el.openingSort.setAttribute('aria-pressed', String(score));
      this.el.openingSort.textContent = score ? 'by leaks' : 'by score';
      this.render(this.lastView);
    });
    on(this.el.treeBack, 'click', () => {
      this.treePath = Array.isArray(this.treePath) ? this.treePath.slice(0, -1) : [];
      this.render(this.lastView);
    });
    on(this.el.treeStart, 'click', () => {
      this.treePath = [];
      this.render(this.lastView);
    });
    on(this.el.copyFen, 'click', () => {
      if (this.handlers.copyFen) this.handlers.copyFen();
    });
    on(this.el.copyPgn, 'click', () => {
      if (this.handlers.copyPgn) this.handlers.copyPgn();
    });
    on(this.el.copyAnnotated, 'click', () => {
      if (this.handlers.copyAnnotated) this.handlers.copyAnnotated();
    });
    on(this.el.exportPgn, 'click', () => {
      if (this.handlers.exportPgn) this.handlers.exportPgn();
    });
    on(this.el.copyArchive, 'click', () => {
      if (this.handlers.copyArchive) this.handlers.copyArchive();
    });
    on(this.el.head, 'dblclick', () => this.toggleCollapsed());

    this.#wireTabs();

    for (const btn of this.panel.querySelectorAll('[data-theme-btn]')) {
      on(btn, 'click', () => {
        this.cfg.theme = btn.dataset.themeBtn;
        this.setTheme(this.cfg.theme);
        this.handlers.settingsApplied(this.cfg);
      });
    }

    // One clear control next to the swatch rail: the rail picks an accent, this
    // button picks light or dark. Its label names the theme it switches to.
    on(this.el.themeToggle, 'click', () => {
      this.cfg.theme = this.cfg.theme === 'paper' ? 'carbon' : 'paper';
      this.setTheme(this.cfg.theme);
      this.handlers.settingsApplied(this.cfg);
    });

    // RGB cycle speed: normal (6 s) -> fast (3 s) -> slow (12 s). It only
    // changes how fast the RGB skin turns its hue; fixed themes do not move.
    on(this.el.rgbSpeed, 'click', () => {
      this.cfg.rgbSpeed = rgbSpeedNext(this.cfg.rgbSpeed);
      this.setRgbSpeed(this.cfg.rgbSpeed);
      this.handlers.settingsApplied(this.cfg);
    });

    for (const sw of this.panel.querySelectorAll('[data-toggle]')) {
      on(sw, 'click', () => {
        const key = sw.dataset.toggle;
        if (key === 'playHidden') {
          this.cfg.pauseWhenHidden = !this.cfg.pauseWhenHidden;
          sw.setAttribute('aria-checked', String(!this.cfg.pauseWhenHidden));
        } else {
          this.cfg[key] = !this.cfg[key];
          sw.setAttribute('aria-checked', String(Boolean(this.cfg[key])));
        }
        this.handlers.settingsApplied(this.cfg);
        if (key === 'afkKeepAlive') this.handlers.toggleAfk(this.cfg);
      });
    }

    const bindNumber = (el, key, affectsSearch) => {
      if (!el) return;
      el.value = String(this.cfg[key]);
      on(el, 'change', () => {
        this.cfg[key] = clampInt(el.value, Number(el.min), Number(el.max), this.cfg[key]);
        el.value = String(this.cfg[key]);
        // The two delay bounds are one range: moving one past the other must
        // move the other too, or the saved pair is invalid until the reload.
        if (this.cfg.maxThinkMs < this.cfg.minThinkMs) {
          if (key === 'minThinkMs') {
            this.cfg.maxThinkMs = this.cfg.minThinkMs;
            if (this.el.maxt) this.el.maxt.value = String(this.cfg.maxThinkMs);
          } else if (key === 'maxThinkMs') {
            this.cfg.minThinkMs = this.cfg.maxThinkMs;
            if (this.el.mint) this.el.mint.value = String(this.cfg.minThinkMs);
          }
        }
        if (affectsSearch) this.handlers.settingsChanged(this.cfg);
        else this.handlers.settingsApplied(this.cfg);
      });
    };
    // Only the four knobs that change the search restart it; the rest are
    // display or pacing and must not throw away the running analysis.
    for (const key of ['targetElo', 'maxDepth', 'moveTimeMs']) {
      bindNumber(this.el[{ targetElo: 'elo', maxDepth: 'depthInput', moveTimeMs: 'movetime' }[key]], key, true);
    }
    for (const [el, key] of [[this.el.mint, 'minThinkMs'], [this.el.maxt, 'maxThinkMs'], [this.el.slack, 'humanSlackCp'], [this.el.showLines, 'showLines'], [this.el.stopLosses, 'stopAfterLosses'], [this.el.sessionGames, 'sessionMaxGames']]) {
      bindNumber(el, key, false);
    }

    this.#drag();
    this.#resize();
  }

  #positionLimits() {
    // offsetWidth is 0 before layout; the CSS width is the honest fallback.
    const width = this.panel.offsetWidth || 360;
    return {
      maxLeft: Math.max(8, window.innerWidth - width - 8),
      maxTop: Math.max(8, window.innerHeight - 44),
    };
  }

  #placePanel(left, top, remember = true) {
    const { maxLeft, maxTop } = this.#positionLimits();
    const x = clamp(Math.round(left), 8, maxLeft);
    const y = clamp(Math.round(top), 8, maxTop);
    this.panel.style.right = 'auto';
    this.panel.style.left = `${x}px`;
    this.panel.style.top = `${y}px`;
    if (remember) {
      this.cfg.panelX = x;
      this.cfg.panelY = y;
    }
    return { left: x, top: y };
  }

  #savePosition() {
    this.handlers.settingsApplied(this.cfg);
  }

  #restorePosition() {
    if (!Number.isFinite(this.cfg.panelX) || !Number.isFinite(this.cfg.panelY)) return;
    this.#placePanel(this.cfg.panelX, this.cfg.panelY);
  }

  #resetPosition() {
    this.panel.style.left = '';
    this.panel.style.top = '';
    this.panel.style.right = '';
    this.cfg.panelX = null;
    this.cfg.panelY = null;
    this.#savePosition();
  }

  // The size shows while the corner is stretched and disappears on release:
  // it is a hint, not a permanent value that covers a card.
  #showSize(width, height, ms) {
    const hint = this.el.sizeHint;
    if (!hint) return;
    const label = panelSizeLabel(width, height);
    if (!label) return;
    hint.textContent = label;
    hint.hidden = false;
    hint.setAttribute('data-open', 'true');
    // The handle is already a separator; announcing the current size stops the
    // screen reader from saying only "Resize the panel" while dragging.
    const handle = this.el.resize;
    if (handle) {
      handle.setAttribute('aria-valuenow', String(Math.round(width)));
      handle.setAttribute('aria-valuetext', `${Math.round(width)} by ${Math.round(height)} pixels`);
    }
    if (this.sizeHintTimer) clearTimeout(this.sizeHintTimer);
    this.sizeHintTimer = ms ? setTimeout(() => this.#hideSize(), ms) : null;
  }

  #hideSize() {
    if (this.sizeHintTimer) clearTimeout(this.sizeHintTimer);
    this.sizeHintTimer = null;
    // The handle is cleared before the hint is read: if the hint were missing,
    // the old announced size would stay on the separator.
    const handle = this.el.resize;
    if (handle) {
      handle.removeAttribute('aria-valuenow');
      handle.removeAttribute('aria-valuetext');
    }
    const hint = this.el.sizeHint;
    if (!hint) return;
    hint.hidden = true;
    hint.setAttribute('data-open', 'false');
  }

  #applySize(width, height) {
    const size = panelSizeFor(width, height, window.innerWidth, window.innerHeight);
    if (size.width === null || size.height === null) return null;
    this.panel.style.width = `${size.width}px`;
    this.panel.style.height = `${size.height}px`;
    this.cfg.panelW = size.width;
    this.cfg.panelH = size.height;
    return size;
  }

  // The screen rules the paint but does not erase the chosen size: when the
  // window shrinks the panel fits, and when it grows back the saved size returns.
  #previewSize(width, height) {
    const size = panelSizeFor(width, height, window.innerWidth, window.innerHeight);
    if (size.width === null || size.height === null) return null;
    this.panel.style.width = `${size.width}px`;
    this.panel.style.height = `${size.height}px`;
    return size;
  }

  #restoreSize() {
    if (!Number.isFinite(this.cfg.panelW) || !Number.isFinite(this.cfg.panelH)) return;
    this.#previewSize(this.cfg.panelW, this.cfg.panelH);
  }

  #clearSize() {
    this.panel.style.width = '';
    this.panel.style.height = '';
    this.cfg.panelW = null;
    this.cfg.panelH = null;
  }

  // The corner drags with the pointer and double-click returns to the
  // automatic size. The size is saved with the rest of the settings, and the
  // screen edge rules: it is never larger than the window.
  #resize() {
    const handle = this.el.resize;
    if (!handle) return;
    let resizing = false;
    let moved = false;
    let sx = 0;
    let sy = 0;
    let ow = 0;
    let oh = 0;
    handle.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const rect = this.panel.getBoundingClientRect();
      resizing = true;
      moved = false;
      sx = e.clientX;
      sy = e.clientY;
      ow = rect.width;
      oh = rect.height;
      handle.setPointerCapture?.(e.pointerId);
      this.#showSize(rect.width, rect.height);
    });
    window.addEventListener('pointermove', (e) => {
      if (!resizing) return;
      const size = panelSizeFor(ow + e.clientX - sx, oh + e.clientY - sy,
        window.innerWidth, window.innerHeight);
      this.panel.style.width = `${size.width}px`;
      this.panel.style.height = `${size.height}px`;
      this.#showSize(size.width, size.height);
      if (Math.abs(size.width - ow) > 1 || Math.abs(size.height - oh) > 1) moved = true;
    });
    window.addEventListener('pointercancel', () => {
      if (!resizing) return;
      resizing = false;
      this.#hideSize();
    });
    window.addEventListener('pointerup', () => {
      if (!resizing) return;
      resizing = false;
      this.#hideSize();
      if (!moved) return;
      const rect = this.panel.getBoundingClientRect();
      this.#applySize(rect.width, rect.height);
      if (Number.isFinite(this.cfg.panelX)) this.#placePanel(this.cfg.panelX, this.cfg.panelY);
      this.#savePosition();
    });
    handle.addEventListener('dblclick', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.#clearSize();
      this.#hideSize();
      if (Number.isFinite(this.cfg.panelX)) this.#placePanel(this.cfg.panelX, this.cfg.panelY);
      this.#savePosition();
    });
    // The same corner from the keyboard: arrows 8 px, Shift 24, and Home to
    // the automatic size. Without focus on the handle the panel only resizes
    // with the pointer.
    handle.addEventListener('keydown', (e) => {
      const arrow = /^Arrow(Left|Right|Up|Down)$/.test(e.key);
      if (!arrow && e.key !== 'Home') return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Home') {
        this.#clearSize();
        this.#hideSize();
        if (Number.isFinite(this.cfg.panelX)) this.#placePanel(this.cfg.panelX, this.cfg.panelY);
        this.#savePosition();
        return;
      }
      const rect = this.panel.getBoundingClientRect();
      const next = panelSizeKey(rect.width, rect.height, e.key, e.shiftKey,
        window.innerWidth, window.innerHeight);
      if (!next) return;
      this.#applySize(next.width, next.height);
      this.#showSize(next.width, next.height, 900);
      this.#savePosition();
    });
  }

  #drag() {
    let dragging = false;
    let moved = false;
    let sx = 0;
    let sy = 0;
    let ox = 0;
    let oy = 0;
    this.el.head.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button, a')) return;
      dragging = true;
      moved = false;
      const r = this.panel.getBoundingClientRect();
      sx = e.clientX;
      sy = e.clientY;
      ox = r.left;
      oy = r.top;
      this.panel.style.right = 'auto';
      this.panel.style.left = `${ox}px`;
      this.panel.style.top = `${oy}px`;
    });
    window.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const maxLeft = Math.max(8, window.innerWidth - this.panel.offsetWidth - 8);
      const maxTop = Math.max(8, window.innerHeight - 40);
      const left = clamp(ox + e.clientX - sx, 8, maxLeft);
      const top = clamp(oy + e.clientY - sy, 8, maxTop);
      this.panel.style.left = `${left}px`;
      this.panel.style.top = `${top}px`;
      if (Math.abs(left - ox) > 1 || Math.abs(top - oy) > 1) moved = true;
    });
    window.addEventListener('pointerup', () => {
      if (!dragging) return;
      dragging = false;
      if (!moved) return;
      const left = parseFloat(this.panel.style.left);
      const top = parseFloat(this.panel.style.top);
      if (!Number.isFinite(left) || !Number.isFinite(top)) return;
      this.#placePanel(left, top);
      this.#savePosition();
    });

    // The header is a keyboard control too: arrows move 8 px, Shift 24 and
    // Home returns the panel to its corner. The pointer and the keyboard share
    // placePanel/savePosition, so they cannot drift into two positions.
    const head = this.el.head;
    if (!head) return;
    head.tabIndex = 0;
    head.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight ArrowUp ArrowDown Home');
    head.setAttribute('aria-label', 'Panel header. Arrow keys move the panel, Shift moves 24 pixels, Home resets it.');
    head.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home'].includes(e.key)) return;
      if (e.target !== head && e.target.closest && e.target.closest('button, a, input, select, textarea')) return;
      e.preventDefault();
      if (e.key === 'Home') {
        this.#resetPosition();
        return;
      }
      const step = e.shiftKey ? 24 : 8;
      const rect = this.panel.getBoundingClientRect();
      // Step from where the panel is visible, not from a stored corner the
      // current window may have clamped: a key must always move the panel.
      const baseLeft = rect.width > 0
        ? rect.left
        : (Number.isFinite(this.cfg.panelX) ? this.cfg.panelX : rect.left);
      const baseTop = rect.height > 0
        ? rect.top
        : (Number.isFinite(this.cfg.panelY) ? this.cfg.panelY : rect.top);
      let left = baseLeft;
      let top = baseTop;
      if (e.key === 'ArrowLeft') left -= step;
      else if (e.key === 'ArrowRight') left += step;
      else if (e.key === 'ArrowUp') top -= step;
      else top += step;
      this.#placePanel(left, top);
      this.#savePosition();
    });
  }

  // The rail is a real tablist, the same contract Nitro uses: one tab in the
  // tab order, arrows/Home/End move both the view and the focus, and the
  // active view is stored with the rest of the settings.
  #wireTabs() {
    const rail = this.el.rail;
    if (!rail) return;
    rail.setAttribute('role', 'tablist');
    rail.setAttribute('aria-label', 'Panel views');
    const tabs = [...rail.querySelectorAll('[data-tab-btn]')];
    for (const btn of tabs) {
      const name = btn.dataset.tabBtn;
      const view = this.panel.querySelector(`.v-${name}`);
      if (view) {
        view.id = `cw-view-${name}`;
        view.setAttribute('role', 'tabpanel');
        view.setAttribute('aria-label', name.charAt(0).toUpperCase() + name.slice(1));
      }
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-controls', `cw-view-${name}`);
      btn.setAttribute('aria-selected', 'false');
      btn.tabIndex = -1;
      btn.addEventListener('click', () => this.setTab(name));
    }
    rail.addEventListener('keydown', (event) => {
      const btn = event.target && event.target.closest ? event.target.closest('[data-tab-btn]') : null;
      if (!btn) return;
      const keys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'];
      if (!keys.includes(event.key)) return;
      const buttons = [...rail.querySelectorAll('[data-tab-btn]')];
      const current = buttons.indexOf(btn);
      if (current < 0) return;
      let next = current;
      if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = buttons.length - 1;
      else if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (current + 1) % buttons.length;
      else next = (current - 1 + buttons.length) % buttons.length;
      event.preventDefault();
      event.stopPropagation();
      this.setTab(buttons[next].dataset.tabBtn);
      buttons[next].focus();
    });
  }

  setTheme(theme) {
    const name = THEME_NAMES[theme] ? theme : 'carbon';
    this.panel.dataset.theme = name;
    if (this.el.themeName) this.el.themeName.textContent = THEME_NAMES[name];
    for (const btn of this.panel.querySelectorAll('[data-theme-btn]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.themeBtn === name));
    }
    this.#paintThemeToggle();
  }

  setRgbSpeed(value) {
    const name = RGB_SPEEDS.includes(value) ? value : 'normal';
    this.panel.dataset.rgbSpeed = name;
    this.panel.style.setProperty('--nt-hue-period', rgbPeriod(name));
    const button = this.el.rgbSpeed;
    if (!button) return;
    button.textContent = `rgb: ${name}`;
    button.setAttribute('aria-pressed', String(name !== 'normal'));
    button.title = `RGB skin cycle speed: ${name} (${rgbPeriod(name)} per turn). Click for the next speed.`;
  }

  #paintThemeToggle() {
    const button = this.el.themeToggle;
    if (!button) return;
    const light = this.panel.dataset.theme === 'paper';
    button.textContent = light ? 'dark theme' : 'light theme';
    button.setAttribute('aria-pressed', String(light));
    button.title = light ? 'Switch to the dark theme' : 'Switch to the light theme';
  }

  #paintVerdict(top, offline, view) {
    const raw = top && top.evalText ? String(top.evalText) : '';
    const read = evalRead(raw);
    let state = read.state;
    let side = read.side;
    let phrase = read.phrase;
    let score = read.score || '–';
    if (!raw) {
      score = '–';
      if (offline) {
        state = 'error';
        side = 'Offline';
        phrase = 'the engine is not ready';
      } else if (Number(view.ply) > 0) {
        state = 'loading';
        side = 'Reading';
        phrase = 'waiting for the engine score';
      } else {
        state = 'idle';
        side = 'Waiting';
        phrase = 'open a game to read the position';
      }
    }
    this.el.verdict.dataset.state = state;
    this.el.verdictSide.textContent = side;
    this.el.verdictText.textContent = phrase;
    this.el.verdictCp.textContent = score;
    this.el.verdictFill.style.width = `${read.state === 'ready' ? read.share : 50}%`;
    this.el.verdict.setAttribute('aria-label',
      `Position verdict: ${side}${phrase ? `, ${phrase}` : ''}${score !== '–' ? `, ${score}` : ''}.`);
    this.#paintEvalGraph(read, view);
  }

  // The graph keeps one point per scored position, oldest first, and the last
  // point is the live score. A new game (ply 0) starts a new line.
  #paintEvalGraph(read, view) {
    const box = this.el.evalGraph;
    if (!box) return;
    const ready = read.state === 'ready';
    if (!ready) {
      box.dataset.state = 'idle';
      this.el.egNow.textContent = '–';
      box.setAttribute('aria-label', 'Winning chances over the game: waiting for a board');
      return;
    }
    if (Number(view && view.ply) === 0) this.evalHistory = [];
    if (!Array.isArray(this.evalHistory)) this.evalHistory = [];
    const share = Math.max(0, Math.min(100, Number(read.share) || 50));
    const last = this.evalHistory[this.evalHistory.length - 1];
    if (last === undefined || Math.abs(last - share) > 0.4) this.evalHistory.push(share);
    if (this.evalHistory.length > 80) this.evalHistory.shift();
    const hist = this.evalHistory;
    const n = hist.length;
    const x = (i) => (n === 1 ? 200 : (i / (n - 1)) * 200);
    const y = (v) => 44 - (v / 100) * 44;
    const points = hist.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    this.el.egLine.setAttribute('points', points);
    this.el.egArea.setAttribute('d', `M0,44 L${points.split(' ').join(' L')} L200,44 Z`);
    this.el.egDot.style.transform = `translate(${x(n - 1).toFixed(1)}px, ${y(hist[n - 1]).toFixed(1)}px)`;
    this.el.egNow.textContent = `${Math.round(share)}%`;
    box.dataset.state = 'ready';
    box.setAttribute('aria-label',
      `Winning chances over the game: ${Math.round(share)}% for the better side, ${n} scored position${n === 1 ? '' : 's'}.`);
  }

  // One plain line under the verdict: what the best arrow does, in words.
  // Empty analysis falls back to the same idle copy the verdict uses.
  #paintExplain(v, top, offline) {
    const box = this.el.explain;
    if (!box) return;
    let text = top && typeof v.explain === 'string' ? v.explain : '';
    if (!text) {
      if (offline) text = 'the engine is not ready';
      else if (top) text = 'waiting for a move in words';
      else if (Number(v.ply) > 0) text = 'waiting for the engine score';
      else text = 'open a game to read the move';
    }
    if (box.textContent !== text) box.textContent = text;
    const dup = Boolean(this.el.verdictText && this.el.verdictText.textContent === text);
    if (box.dataset.dup !== String(dup)) box.dataset.dup = String(dup);
  }

  // One line above the move list: how many moves fell in each quality band and
  // which single move cost the most. A move with no price is not a clean move,
  // so it stays out of every band; an all-clean game still names its worst.
  #paintMoveSummary(entries) {
    const box = this.el.moveLogSummary;
    if (!box) return;
    const summary = moveLogSummary(entries);
    if (!summary.scored) {
      box.textContent = 'no graded move yet';
      box.dataset.state = 'empty';
      box.setAttribute('aria-label', 'Game quality: no graded move yet');
      return;
    }
    const bands = ['clean', 'good', 'inaccuracy', 'mistake', 'blunder']
      .filter((key) => summary[key] > 0)
      .map((key) => `${summary[key]} ${key}`);
    const worst = summary.worst
      ? `worst ${moveNumberLabel(summary.worst.ply, summary.worst.side)} ${summary.worst.san || '–'} · ${summary.worst.loss} cp`
      : '';
    box.textContent = [...bands, worst].filter(Boolean).join(' · ');
    box.dataset.state = 'rated';
    box.setAttribute('aria-label', summary.worst
      ? `Game quality: ${bands.join(', ')}. Worst move ${moveNumberLabel(summary.worst.ply, summary.worst.side)} ${summary.worst.san || 'unrated'} lost ${summary.worst.loss} centipawns.`
      : `Game quality: ${bands.join(', ')}.`);
  }

  // How much better the best move is than the second line, under the lines it
  // compares. A missing second line is a waiting line, not a guess.
  #paintConfidence(conf) {
    const box = this.el.confidence;
    if (!box) return;
    const text = conf && typeof conf.text === 'string' ? conf.text : '';
    if (!text) {
      box.textContent = 'confidence · waiting for a second line';
      box.dataset.state = 'empty';
      box.removeAttribute('title');
      box.setAttribute('aria-label', 'Move confidence: waiting for a second line');
      return;
    }
    box.textContent = text;
    box.dataset.state = conf.label === 'clear' || conf.label === 'forced mate' ? 'clear' : 'ready';
    box.title = 'How much better the best move is than the second line. Clear from 1.0, small edge from 0.4, close call below 0.4.';
    box.setAttribute('aria-label', `Move confidence: ${text}`);
  }

  // Win, draw and loss chances for the best line, from the engine WDL table.
  // The engine only sends it when it supports UCI_ShowWDL; a missing table is
  // said out loud instead of being drawn as 33/33/33.
  #paintWdl(wdl, top) {
    const box = this.el.wdl;
    if (!box) return;
    const ok = wdl && Number.isFinite(wdl.white) && Number.isFinite(wdl.draw) && Number.isFinite(wdl.black);
    if (!ok) {
      box.textContent = top ? 'chances · no wdl from this engine' : 'chances · waiting for the engine';
      box.dataset.state = 'empty';
      box.removeAttribute('title');
      box.setAttribute('aria-label', 'Win, draw and loss chances: waiting for the engine');
      return;
    }
    const white = Math.round(wdl.white);
    const draw = Math.round(wdl.draw);
    const black = Math.round(wdl.black);
    box.textContent = `chances · white ${white}% · draw ${draw}% · black ${black}%`;
    box.dataset.state = 'ready';
    box.title = 'Win, draw and loss chances for the best line, from the engine WDL table.';
    box.setAttribute('aria-label', `Win, draw and loss chances: white ${white} percent, draw ${draw} percent, black ${black} percent`);
  }

  // Accuracy for both sides from the lichess win% curve. Null is a missing
  // sample, not zero: a game with no measured pair shows a dash.
  #paintAccuracy(acc) {
    const a = acc && typeof acc === 'object' ? acc : {};
    const fmt = (value) => (typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(1)}%` : '–');
    if (this.el.accYou) this.el.accYou.textContent = fmt(a.you);
    if (this.el.accOpp) this.el.accOpp.textContent = fmt(a.opp);
    if (this.el.moveAcc) {
      const label = typeof a.you === 'number' || typeof a.opp === 'number'
        ? `Accuracy this game. You ${fmt(a.you)}. Rival ${fmt(a.opp)}.`
        : 'Accuracy this game: waiting for measured moves';
      this.el.moveAcc.setAttribute('aria-label', label);
    }
  }

  // The Moves card keeps every move of this game that landed: newest first,
  // its SAN and the quality the centipawns earned. A decided position is never
  // priced, so those rows say "unrated" instead of a clean they did not earn.
  #paintMoveLog(log) {
    const box = this.el.moveLog;
    if (!box) return;
    const entries = Array.isArray(log) ? log : [];
    const key = entries.map((e) => `${e.ply}|${e.side}|${e.san}|${e.loss}|${e.opening || ''}`).join(';');
    if (this.moveLogKey === key) return;
    this.moveLogKey = key;
    const count = this.el.moveLogCount;
    if (count) count.textContent = entries.length ? `${entries.length} this game` : 'graded live';
    this.#paintMoveSummary(entries);
    box.textContent = '';
    if (entries.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'no move played yet';
      box.appendChild(empty);
      box.setAttribute('aria-label', 'Your graded moves in this game: none yet');
      return;
    }
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      const e = entries[i] || {};
      const row = document.createElement('div');
      row.className = 'mlrow';
      row.setAttribute('role', 'listitem');
      const num = document.createElement('b');
      num.textContent = moveNumberLabel(e.ply, e.side);
      const san = document.createElement('span');
      san.className = 'msan';
      san.textContent = String(e.san || '–');
      // Opening name after this move, while the game is still in the book.
      const op = document.createElement('span');
      op.className = 'mop';
      op.textContent = typeof e.opening === 'string' ? e.opening : '';
      const q = moveQuality(e.loss);
      const chip = document.createElement('span');
      chip.className = `mq${q ? ` ${q.tone}` : ''}`;
      chip.textContent = q ? q.label : 'unrated';
      const cp = document.createElement('span');
      cp.className = 'mcp';
      const scored = e.loss !== null && e.loss !== undefined && Number.isFinite(Number(e.loss));
      cp.textContent = scored ? `${Math.round(Number(e.loss))} cp` : '–';
      row.append(num, san, op, chip, cp);
      if (op.textContent) row.title = `${moveNumberLabel(e.ply, e.side)} ${e.san || ''} · ${op.textContent}`;
      box.appendChild(row);
    }
    box.setAttribute('aria-label', `Your graded moves in this game, newest first: ${entries.length}`);
  }

  // The post-game review card: the last finished game at a glance and a flat
  // error strip over the last reviewed games. All text is lowercase labels and
  // mono numbers, like the rest of the panel; no gradients and no animation.
  // Who is winning, move by move: an SVG area chart in White's centipawns.
  // During a game it draws the live graded log (plus the engine read of the
  // position on the board); after the game it draws the curve stored with the
  // review, so it survives a reload. Errors are dotted and the tip is marked.
  #paintEvalChart(rep) {
    const box = this.el.evalChart;
    if (!box) return;
    const NS = 'http://www.w3.org/2000/svg';
    const view = this.lastView || {};
    const liveLog = Array.isArray(view.moveLog)
      ? view.moveLog.filter((e) => e && Number.isFinite(e.beforeCp) && Number.isFinite(e.afterCp))
      : [];
    const stored = rep && rep.review && Array.isArray(rep.review.curve) ? rep.review.curve : [];
    const live = liveLog.length > 0;
    const curve = live ? evalCurvePoints(liveLog, { liveCp: view.liveEval }) : evalCurvePoints(stored);
    const points = curve.points;
    if (points.length < 2) {
      if (this.evalKey !== 'empty') {
        this.evalKey = 'empty';
        const empty = document.createElement('div');
        empty.className = 'review-empty';
        empty.textContent = 'eval graph: no graded moves yet';
        box.replaceChildren(empty);
      }
      box.setAttribute('aria-label', 'Evaluation graph: no graded moves yet');
      return;
    }
    const key = (live ? 'L' : 'S') + points.map((p) => `${p.ply}:${p.cp}${p.live ? '!' : ''}`).join('|')
      + '#' + curve.marks.map((m) => `${m.ply}:${m.label}`).join(',');
    if (this.evalKey === key) return;
    this.evalKey = key;
    const maxPly = Math.max(1, points[points.length - 1].ply);
    const X = (ply) => (Math.max(0, ply) / maxPly) * 100;
    const Y = (cp) => 22 - (cp / 1000) * 19;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 100 44');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const add = (name, attrs) => {
      const node = document.createElementNS(NS, name);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
      svg.appendChild(node);
      return node;
    };
    const whitePts = points.map((p) => `${X(p.ply).toFixed(2)},${Y(Math.max(0, p.cp)).toFixed(2)}`).join(' ');
    const blackPts = points.map((p) => `${X(p.ply).toFixed(2)},${Y(Math.min(0, p.cp)).toFixed(2)}`).join(' ');
    add('polygon', { class: 'ec-white', points: `0,22 ${whitePts} 100,22` });
    add('polygon', { class: 'ec-black', points: `0,22 ${blackPts} 100,22` });
    add('line', { class: 'ec-mid', x1: 0, x2: 100, y1: 22, y2: 22 });
    add('polyline', { class: 'ec-line', points: points.map((p) => `${X(p.ply).toFixed(2)},${Y(p.cp).toFixed(2)}`).join(' ') });
    for (const m of curve.marks) {
      const dot = add('circle', {
        class: m.label === 'inaccuracy' ? 'ec-mark warn' : 'ec-mark',
        cx: X(m.ply).toFixed(2),
        cy: Y(m.cp).toFixed(2),
        r: 1.5
      });
      const title = document.createElementNS(NS, 'title');
      title.textContent = `ply ${m.ply}${m.san ? ` ${m.san}` : ''} · ${m.label}`;
      dot.appendChild(title);
    }
    const tip = points[points.length - 1];
    add('circle', { class: 'ec-live', cx: X(tip.ply).toFixed(2), cy: Y(tip.cp).toFixed(2), r: 1.9 });
    box.replaceChildren(svg);
    const lead = Math.abs(tip.cp) / 100;
    const side = tip.cp >= 0 ? 'white' : 'black';
    box.setAttribute('aria-label', `Evaluation graph: ${side} ahead by ${lead.toFixed(1)} after ${tip.ply} ${tip.ply === 1 ? 'ply' : 'plies'}${live ? ', live' : ''}`);
    box.title = `${live ? 'Live evaluation' : 'Evaluation'} from White's side: ${tip.cp >= 0 ? '+' : '-'}${lead.toFixed(1)} after ${tip.ply} ${tip.ply === 1 ? 'ply' : 'plies'}. Above the line White is winning, below it Black. Dots mark your inaccuracies, mistakes and blunders.`;
  }

  #paintReview(rep, history) {
    const review = rep && rep.review && typeof rep.review === 'object' ? rep.review : null;
    this.#paintEvalChart(rep);
    const rows = Array.isArray(history) ? history : [];
    this.el.reviewGame.textContent = rep && rep.result
      ? `${rep.result}${rep.at ? ` · ${eventLabel(rep.at, Date.now())}` : ''}`
      : 'none yet';
    // Peak lead is a report field, not a review field: it is shown with or
    // without a graded move list, because the engine read the position either way.
    const peak = rep && Number.isFinite(rep.peakCp) ? rep.peakCp : null;
    this.el.reviewPeak.textContent = peak === null ? '–' : leadText(peak);
    this.el.reviewPeak.title = peak === null
      ? 'No engine read on your turns in the last finished game.'
      : `Best position in the last finished game from your side: ${leadText(peak)}. A lead of +3.0 or more counts as a winning lead in Stats.`;
    const tip = rep && rep.result ? reportOpeningSuggestion(rep, rows) : null;
    if (tip) {
      this.el.reviewTip.textContent = tip.advice;
      this.el.reviewTip.title = `Opening pattern from your saved games (${tip.opening}).`;
      this.el.reviewTip.hidden = false;
    } else {
      this.el.reviewTip.textContent = '';
      this.el.reviewTip.title = '';
      this.el.reviewTip.hidden = true;
    }
    if (!review) {
      this.el.reviewErrors.textContent = '–';
      this.el.reviewErrors.className = '';
      this.el.reviewErrors.title = 'No graded moves in the last finished game.';
      this.el.reviewAccuracy.textContent = '–';
      this.el.reviewAccuracy.title = 'No measured move in the last finished game.';
      this.el.reviewAccuracyOpp.textContent = '–';
      this.el.reviewAccuracyOpp.title = 'No measured rival move in the last finished game.';
      this.el.reviewOpening.textContent = '–';
      this.el.reviewOpening.title = 'No opening line stored for the last finished game.';
      this.el.reviewPattern.textContent = '–';
      this.el.reviewPattern.className = '';
      this.el.reviewPattern.title = 'Finish a game with graded moves to see its costliest pattern.';
      this.el.reviewWorst.textContent = '–';
      this.el.reviewWorst.title = '';
      this.el.reviewTimeTrouble.textContent = '–';
      this.el.reviewTimeTrouble.className = '';
      this.el.reviewTimeTrouble.title = 'Finish a game with graded moves to see time trouble.';
    } else {
      const inaccuracy = Number.isFinite(review.inaccuracy) ? review.inaccuracy : 0;
      const mistake = Number.isFinite(review.mistake) ? review.mistake : 0;
      const blunder = Number.isFinite(review.blunder) ? review.blunder : 0;
      const errors = Number.isFinite(review.errors) ? review.errors : inaccuracy + mistake + blunder;
      this.el.reviewErrors.textContent = `${errors} · ${inaccuracy}/${mistake}/${blunder}`;
      this.el.reviewErrors.className = errors ? (blunder ? 'bad' : 'warn') : 'good';
      this.el.reviewErrors.title = `${inaccuracy} inaccurac${inaccuracy === 1 ? 'y' : 'ies'}, ${mistake} mistake${mistake === 1 ? '' : 's'}, ${blunder} blunder${blunder === 1 ? '' : 's'}`;
      this.el.reviewAccuracy.textContent = Number.isFinite(review.accuracy) ? `${review.accuracy}%` : '–';
      this.el.reviewAccuracy.title = 'Mean per-move accuracy over the graded moves of the last finished game.';
      this.el.reviewAccuracyOpp.textContent = Number.isFinite(review.accuracyOpp) ? `${review.accuracyOpp}%` : '–';
      this.el.reviewAccuracyOpp.title = 'Mean per-move accuracy of the rival in the last finished game, from the same win-percent curve.';
      const openingLine = typeof review.opening === 'string' ? review.opening : '';
      this.el.reviewOpening.textContent = openingLine || '–';
      this.el.reviewOpening.title = openingLine && openingLine !== '–' && openingLine !== 'unknown'
        ? `Opening line of the last finished game: ${openingLine}${/ · book$/.test(openingLine) ? ' (still inside the bundled book)' : ''}.`
        : 'No opening line stored for the last finished game.';
      const pat = review.pattern;
      this.el.reviewPattern.textContent = pat && pat.label ? `${pat.label} · ${pat.lost} cp` : 'no costly pattern';
      this.el.reviewPattern.className = pat ? 'warn' : 'good';
      this.el.reviewPattern.title = pat
        ? `${pat.label}: ${pat.errors} error${pat.errors === 1 ? '' : 's'} over ${pat.moves} graded move${pat.moves === 1 ? '' : 's'}, ${pat.lost} centipawns lost.`
        : 'No inaccuracy, mistake or blunder was graded in the last game.';
      const w = review.worst;
      if (w && w.label) {
        this.el.reviewWorst.textContent = `${moveNumberLabel(w.ply, w.side)} ${w.san || '–'} · ${w.loss} cp`;
        this.el.reviewWorst.title = `Worst move: ${w.label}, ${w.loss} centipawns lost.`;
      } else {
        this.el.reviewWorst.textContent = '–';
        this.el.reviewWorst.title = '';
      }
      const tp = review.timePressure && typeof review.timePressure === 'object' ? review.timePressure : null;
      const low = tp && tp.under30 && typeof tp.under30 === 'object' ? tp.under30 : null;
      if (!tp || !low || !Number.isFinite(tp.timed) || tp.timed === 0) {
        this.el.reviewTimeTrouble.textContent = tp ? 'no timed moves' : 'no clock';
        this.el.reviewTimeTrouble.className = '';
        this.el.reviewTimeTrouble.title = tp
          ? 'The last game had graded moves but no clock samples.'
          : 'No clock samples were stored with the last game.';
      } else if (!low.moves) {
        this.el.reviewTimeTrouble.textContent = 'none under 30 s';
        this.el.reviewTimeTrouble.className = 'good';
        this.el.reviewTimeTrouble.title = `No graded move under 30 seconds (${tp.timed} timed move${tp.timed === 1 ? '' : 's'}).`;
      } else {
        const lowAcc = Number.isFinite(low.accuracy) ? `${low.accuracy}%` : '–';
        this.el.reviewTimeTrouble.textContent = `${lowAcc} under 30 s · ${low.errors} err`;
        this.el.reviewTimeTrouble.className = low.errors ? (low.blunders ? 'bad' : 'warn') : 'good';
        this.el.reviewTimeTrouble.title = `${low.moves} graded move${low.moves === 1 ? '' : 's'} under 30 seconds in the last game, ${low.errors} error${low.errors === 1 ? '' : 's'}, ${low.blunders} blunder${low.blunders === 1 ? '' : 's'} (${low.lost} centipawns lost).`;
      }
    }
    // Marked errors of the last reviewed game: move number, played move, what
    // it lost and the better move the chooser knew. Rows come from the stored
    // review, so they survive a reload; an older review without the list says
    // so instead of claiming a clean game.
    const flagsBox = this.el.reviewFlags;
    if (flagsBox) {
      const flags = review && Array.isArray(review.flagged) ? review.flagged : [];
      const flagKey = `${reportPositive(rep && rep.at, 0)}|` + (flags.map((f) => `${f.ply}:${f.loss}:${f.san}:${f.best}:${f.why || ''}:${f.bestUci || ''}`).join('|') || (review ? 'none' : 'noreview'));
      if (this.reviewFlagsKey !== flagKey) {
        this.reviewFlagsKey = flagKey;
        if (!review) {
          flagsBox.replaceChildren();
          flagsBox.setAttribute('aria-label', 'No reviewed game yet');
        } else if (!flags.length) {
          const empty = document.createElement('div');
          empty.className = 'review-empty';
          empty.textContent = review.flagged === null || review.flagged === undefined
            ? 'no marked errors stored for this game'
            : 'no marked errors in this game';
          flagsBox.replaceChildren(empty);
          flagsBox.setAttribute('aria-label', 'No marked errors');
        } else {
          const list = [];
          for (const f of flags.slice(0, 8)) {
            const row = document.createElement('div');
            row.className = 'rfrow';
            row.setAttribute('role', 'listitem');
            row.dataset.label = String(f.label || '');
            const num = document.createElement('span');
            num.className = 'rfn';
            num.textContent = moveNumberLabel(f.ply, f.side);
            const san = document.createElement('b');
            san.className = 'rfs';
            san.textContent = String(f.san || '–');
            const tag = document.createElement('span');
            tag.className = `mq ${f.label === 'inaccuracy' ? 'warn' : 'bad'}`;
            tag.textContent = String(f.label || 'error');
            const cp = document.createElement('span');
            cp.className = 'rfc';
            cp.textContent = `-${Math.round(Number(f.loss) || 0)} cp`;
            const best = document.createElement('span');
            best.className = 'rfb';
            best.textContent = f.best ? `best ${f.best}` : '';
            row.title = `${moveNumberLabel(f.ply, f.side)} ${f.san || ''} ${f.label}, ${f.loss} centipawns lost${f.best ? `; best move ${f.best}` : ''}${f.why ? `; ${f.why}` : ''}.`;
            row.append(num, san, tag, cp, best);
            if (f.fen && f.uci && f.bestUci && f.bestUci !== f.uci) {
              const retry = document.createElement('button');
              retry.type = 'button';
              retry.className = 'rfretry';
              retry.textContent = 'retry';
              retry.title = 'Try this position again in Stats → Retry';
              retry.setAttribute('aria-label', `Retry ${moveNumberLabel(f.ply, f.side)} ${f.san || ''}`);
              retry.addEventListener('click', () => {
                this.retryId = `${reportPositive(rep && rep.at, 0)}:${reportPositive(f.ply, 0)}:${reportLabel(f.san, '', 12)}:${reportCount(f.loss) ?? 0}`;
                this.retryShown = false;
                this.retrySolved = false;
                this.retrySelected = '';
                this.retryMisses = 0;
                this.retryKey = '';
                if (this.el.statsColor) this.el.statsColor.value = 'all';
                if (this.el.statsOpening) this.el.statsOpening.value = 'all';
                this.setTab('stats');
                this.render(Object.assign({}, this.lastView || {}, { reportHistory: (this.lastView && this.lastView.reportHistory) || [] }));
              });
              row.append(retry);
            }
            if (f.why) {
              const why = document.createElement('span');
              why.className = 'rfw';
              why.textContent = String(f.why);
              row.append(why);
            }
            list.push(row);
          }
          flagsBox.replaceChildren(...list);
          flagsBox.setAttribute('aria-label', `Marked errors in the last reviewed game: ${flags.length}`);
        }
      }
    }
    const recent = reportRecentReviews(rows, 8);
    const key = recent.map((item) => `${item.at || 0}:${item.errors}`).join('|');
    if (this.reviewKey === key) return;
    this.reviewKey = key;
    const box = this.el.reviewHistory;
    if (!recent.length) {
      const empty = document.createElement('div');
      empty.className = 'review-empty';
      empty.textContent = 'no reviewed games yet';
      box.replaceChildren(empty);
      box.setAttribute('aria-label', 'No reviewed games yet');
      return;
    }
    const max = Math.max(...recent.map((item) => Math.max(1, item.errors)), 1);
    const bars = [];
    for (const item of recent) {
      const bar = document.createElement('i');
      bar.className = `review-bar${item.errors >= 3 ? ' bad' : item.errors === 0 ? ' clean' : ''}`;
      bar.style.height = `${item.errors > 0 ? Math.max(4, Math.round((item.errors / max) * 22)) : 2}px`;
      bar.title = `${item.result} · ${item.errors} error${item.errors === 1 ? '' : 's'}${item.at ? ` · ${eventLabel(item.at, Date.now())}` : ''}`;
      bars.push(bar);
    }
    box.replaceChildren(...bars);
    box.setAttribute('aria-label', `Errors in the last ${recent.length} reviewed game${recent.length === 1 ? '' : 's'}, oldest to newest: ${recent.map((item) => item.errors).join(', ')}`);
  }

  setTab(tab, persist = true) {
    const name = ['live', 'tune', 'info', 'stats'].includes(tab) ? tab : 'live';
    const index = { live: 0, tune: 1, info: 2, stats: 3 }[name];
    this.panel.dataset.tab = name;
    this.el.rail.dataset.index = String(index);
    this.cfg.panelTab = name;
    for (const btn of this.panel.querySelectorAll('[data-tab-btn]')) {
      const selected = btn.dataset.tabBtn === name;
      btn.setAttribute('aria-selected', String(selected));
      btn.tabIndex = selected ? 0 : -1;
    }
    if (persist) this.handlers.settingsApplied(this.cfg);
  }

  // Simple is the default: the eval, the best move, the lines and the on/off
  // chips. Advanced opens the other tabs and every card. The choice is saved
  // with the rest of the settings, and a simple view never sits on a hidden tab.
  setMode(mode, persist = true) {
    const name = mode === 'advanced' ? 'advanced' : 'simple';
    this.cfg.panelMode = name;
    this.panel.dataset.mode = name;
    if (this.el.mode) {
      this.el.mode.setAttribute('aria-pressed', String(name === 'advanced'));
      this.el.mode.title = name === 'advanced'
        ? 'Advanced shows every control and stat. Click for the simple view.'
        : 'Simple shows the eval, best move, lines and on/off. Click for every control and stat.';
    }
    if (this.el.modeTxt) this.el.modeTxt.textContent = name === 'advanced' ? 'ADVANCED' : 'SIMPLE';
    if (name === 'simple' && this.panel.dataset.tab && this.panel.dataset.tab !== 'live') {
      this.setTab('live', false);
    }
    if (persist) {
      this.panel.classList.remove('mode-swap');
      void this.panel.offsetWidth;
      this.panel.classList.add('mode-swap');
      this.handlers.settingsApplied(this.cfg);
    }
  }

  toggleCollapsed() {
    const next = this.panel.dataset.collapsed !== 'true';
    this.panel.dataset.collapsed = String(next);
    this.cfg.panelCollapsed = next;
    this.handlers.settingsApplied(this.cfg);
  }

  toggleHidden() {
    this.hidden = !this.hidden;
    this.panel.style.display = this.hidden ? 'none' : '';
    return this.hidden;
  }

  render(view = {}) {
    const v = view;
    const warn = String(v.warn || '');
    const engineOffline = /^engine offline/i.test(warn);
    const retry = /retrying in (\d+)s/i.exec(warn);
    const top = v.analysis && v.analysis.lines && v.analysis.lines[0];
    const state = v.warn ? 'warn' : v.status === 'thinking' ? 'paused' : v.autoPlay ? 'running' : 'paused';
    this.panel.dataset.state = state;
    if (this.el.statePill) {
      const pill = engineOffline ? 'warn' : state;
      const label = engineOffline ? 'offline' : v.status === 'thinking' ? 'thinking' : v.autoPlay ? 'playing' : 'paused';
      this.el.statePill.dataset.state = pill;
      this.el.stateText.textContent = label;
      this.el.statePill.title = `Panel state: ${label}`;
    }

    if (v.engine) {
      this.el.engine.textContent = v.engine;
      if (this.el.engineInfo) this.el.engineInfo.textContent = v.engine;
    }
    this.el.engineTag.textContent = engineOffline ? 'offline' : v.status === 'thinking' ? 'thinking' : (v.engine || 'ready');

    if (top) {
      const cp = typeof top.whiteCp === 'number' ? top.whiteCp : 0;
      this.el.eval.textContent = top.evalText || '–';
      this.el.eval.className = cp > 20 ? 'good' : cp < -20 ? 'bad' : '';
      this.el.best.textContent = v.analysis.bestSan || top.bestSan || '–';
      this.el.depth.textContent = `d${top.depth}`;
      const box = this.el.lines;
      box.textContent = '';
      const take = Math.min(this.cfg.showLines, v.analysis.lines.length);
      for (let i = 0; i < take; i++) {
        const line = v.analysis.lines[i];
        const row = document.createElement('div');
        row.className = 'line';
        const b = document.createElement('b');
        b.textContent = line.evalText;
        const s = document.createElement('span');
        s.textContent = line.sanLine || (line.pv || []).join(' ');
        row.append(b, s);
        box.appendChild(row);
      }
    } else {
      this.el.eval.textContent = '–';
      this.el.eval.className = '';
      this.el.best.textContent = '–';
      this.el.depth.textContent = '–';
      this.el.lines.textContent = '';
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = engineOffline
        ? `waiting for the engine${retry ? ` · retry ${retry[1]}s` : ''}`
        : v.status === 'thinking' ? 'thinking…' : 'waiting for a board…';
      this.el.lines.appendChild(empty);
    }
    const evalNow = this.el.eval.textContent;
    if (this.lastEvalShown !== undefined && this.lastEvalShown !== evalNow && evalNow !== '–') {
      this.el.eval.classList.remove('bump');
      void this.el.eval.offsetWidth;
      this.el.eval.classList.add('bump');
    }
    this.lastEvalShown = evalNow;

    this.#paintVerdict(top, engineOffline, v);
    this.#paintExplain(v, top, engineOffline);
    this.#paintConfidence(v.confidence);
    this.#paintWdl(v.wdl, top);
    this.#paintAccuracy(v.accuracy);
    if (this.el.openingBook) this.el.openingBook.textContent = v.openingBook || '–';
    if (this.el.bookMoves) this.el.bookMoves.textContent = v.bookMoves || '–';
    this.#paintMoveLog(v.moveLog);
    if (this.el.pgnAuto) {
      const auto = String(v.pgnAuto || '');
      this.el.pgnAuto.textContent = auto || 'PGN auto-save on · saved in browser';
      this.el.pgnAuto.dataset.state = /^auto-saved /.test(auto) ? 'saved' : 'idle';
      this.el.pgnAuto.title = auto;
    }
    if (this.el.fullAuto) {
      const full = v.fullAuto && typeof v.fullAuto === 'object' ? v.fullAuto : {};
      this.el.fullAuto.textContent = String(full.text || 'full auto · waiting for a board');
      this.el.fullAuto.dataset.state = String(full.state || 'paused');
      this.el.fullAuto.title = String(full.text || '');
    }

    this.el.turn.textContent = v.turn ? (v.turn === 'w' ? 'White to move' : 'Black to move') : '–';
    // One line for the question a player asks between moves: whose move is
    // it, and how far into the game. Passive tabs and an unreadable turn are
    // named instead of showing a move that is not there.
    const ply = Math.max(0, Number(v.ply) || 0);
    let moveState = 'no board';
    let moveTone = 'idle';
    if (v.passiveTab) {
      moveState = 'passive tab';
      moveTone = 'warn';
    } else if (v.turn) {
      if (v.turnCertain === false) {
        moveState = 'turn unreadable';
        moveTone = 'warn';
      } else if (v.myTurn) {
        moveState = 'your move';
        moveTone = 'you';
      } else {
        moveState = 'their move';
      }
    }
    this.el.moveState.textContent = moveState;
    this.el.moveStatus.dataset.tone = moveTone;
    const clockLeft = Number.isFinite(v.clock) ? `${Math.round(v.clock)}s left` : '';
    this.el.moveDetail.textContent = v.turn
      ? `move ${Math.floor(ply / 2) + 1}${clockLeft ? ` · ${clockLeft}` : ''}`
      : 'open a game';
    const band = Number(v.band) || 0;
    // `v.acpl > 0` hid a measured zero: a game whose moves all matched the
    // engine is 0 cp/move, not a missing sample. The count tells them apart.
    const measuredAcpl = Number.isFinite(v.acpl)
      && ((Number(v.acplSamples) || 0) > 0 || v.acpl > 0);
    const acpl = measuredAcpl ? Math.round(v.acpl) : null;
    const boost = Number(v.slackBoost) || 0;
    this.el.acpl2.textContent = acpl === null ? '–' : `${acpl} cp`;
    this.el.bandCap.textContent = band ? `${band} cp` : '–';
    this.el.bandFill.style.setProperty('--band', String(band && acpl !== null ? clamp(acpl / band, 0, 1) : 0));
    this.el.account.textContent = v.account || 'anonymous';
    this.el.pace.textContent = v.pace ? `${Math.round(v.pace / 1000)}s · ${v.paceSource}` : '–';
    this.el.pace.title = v.paceAge ? `pace read ${v.paceAge}` : '';
    this.el.tempoRow.textContent = v.tempo ? `${Math.round(v.tempo / 1000)}s` : '–';
    // The board exposes its move list as UCI, so the panel can name the
    // move that produced the position without guessing from the FEN.
    const lastMove = typeof v.lastMove === 'string' ? v.lastMove : '';
    this.el.lastMove.textContent = lastMove.length >= 4
      ? `${lastMove.slice(0, 2)}-${lastMove.slice(2, 4)}${lastMove[4] ? `=${lastMove[4].toUpperCase()}` : ''}`
      : '–';
    // What AUTO is about to play, and how long until it plays. The arrow shows
    // the engine's best move; the chooser can pick another move inside the
    // human band, so this row is the one place that names the real move.
    if (this.el.plan) {
      const plan = v.plan && typeof v.plan.san === 'string' && v.plan.san ? v.plan : null;
      if (plan) {
        const secs = Math.max(0, Math.ceil((Number(plan.inMs) || 0) / 1000));
        this.el.plan.textContent = secs > 0 ? `${plan.san} · in ${secs}s` : `${plan.san} · now`;
        this.el.plan.title = `AUTO will play ${plan.san}${secs > 0 ? ` in about ${secs} second${secs === 1 ? '' : 's'}` : ' now'}.`;
      } else {
        this.el.plan.textContent = '–';
        this.el.plan.title = 'The move AUTO will play and how long until it plays.';
      }
    }
    const last = v.lastLoss;
    const quality = moveQuality(last);
    if (quality) {
      const cp = Math.round(Number(last));
      this.el.lastQuality.textContent = `${quality.label} · ${cp} cp`;
      this.el.lastQuality.className = quality.tone;
      this.el.lastQuality.setAttribute('aria-label',
        `Your last move: ${quality.label}, ${cp} centipawns lost`);
    } else {
      this.el.lastQuality.textContent = '–';
      this.el.lastQuality.className = '';
      this.el.lastQuality.removeAttribute('aria-label');
    }
    // Session state is one-based (the current game), while this row counts
    // games already played. The first game must read zero, not one.
    this.el.games.textContent = String(Math.max(0, (Number(v.games) || 0) - 1));
    this.el.rest.textContent = Number(v.sessionMaxMs) > 0
      ? (Number(v.restMs) > 0 ? clockText(v.restMs) : 'limit reached')
      : 'no limit';
    this.el.sessionLen.textContent = clockText(v.sessionMs);
    const tally = v.results || {};
    const played = (tally.win || 0) + (tally.loss || 0) + (tally.draw || 0);
    // Only after a game has ended: "0-0-0" next to the clock is noise. The
    // win share is the one number a night's score is really asking for.
    const winPct = played > 0 ? Math.round(((tally.win || 0) * 100) / played) : 0;
    const avg = played > 0 ? avgGameText(v.sessionMs, played) : '';
    this.el.sessionScore.textContent = played > 0
      ? `${tally.win || 0}-${tally.loss || 0}-${tally.draw || 0} · ${winPct}%${avg ? ` · ${avg}` : ''}`
      : '';
    this.el.sessionScore.title = played > 0
      ? `Session: ${tally.win || 0}W ${tally.loss || 0}L ${tally.draw || 0}D (${winPct}% won)${avg ? `, ${avg} per finished game` : ''}`
      : '';
    if (this.el.sessionToday) {
      const today = String(v.today || 'today · no finished games yet');
      this.el.sessionToday.textContent = today;
      this.el.sessionToday.dataset.state = /no finished games/.test(today) ? 'idle' : 'played';
      this.el.sessionToday.title = 'Finished games today on this account; the session counter starts again on each run';
    }
    this.el.guard.textContent = boost > 0 ? `+${boost} cp` : 'off';
    this.el.rating.textContent = v.accountRating
      ? `${v.accountRating} ${v.ratingClass || ''}`.trim()
      : v.boardRating
        ? `${v.boardRating} · page`
        : v.ratingError
          ? 'offline'
          : 'anonymous';
    this.el.rating.title = v.accountRating
      ? v.ratingAt
        ? `measured from the public profile · checked ${formatAge(Date.now() - v.ratingAt)}`
        : 'the public rating of the signed-in account'
      : v.boardRating
        ? 'read from your player row on this page; the public profile has no rating for this time class yet'
        : 'the public rating of the signed-in account';
    // The real rating wins. The estimate is a fallback derived from the
    // opponent's moves, and showing it in place of a known 113 was the bug.
    this.el.opp.textContent = v.opponent ? String(v.opponent) : v.estimate ? `~${v.estimate}` : '–';
    this.el.opp.title = v.opponent
      ? 'read from the opponent row on this page'
      : v.estimate
        ? 'not published: estimated from the opponent\'s average centipawn loss'
        : 'no opponent rating on this page';
    const level = v.levelTarget > 0;
    const source = level
      ? ' · your level'
      : v.eloSource === 'account' || v.eloSource === 'board'
        ? `${v.provisional ? ' · prov' : v.eloGap ? ' · floor' : v.eloSource === 'board' ? ' · page' : ' · acct'}`
        : v.eloSource === 'target' ? ' · set' : ' · default';
    this.el.target.textContent = level
      ? `${v.accountRating || v.boardRating}${source}`
      : v.elo ? `${v.elo}${source}` : 'full';
    this.el.target.title = level
      ? `under Stockfish's 1320 floor: the engine searches at the floor and the chooser aims at the ~${v.levelTarget} cp/move an account rated ${v.accountRating || v.boardRating} gives away. Turn Level play off in Tune to play at the floor.`
      : v.eloGap
      ? `your ${v.accountRating || v.boardRating} is under Stockfish's 1320 floor: the engine plays at the floor and the move window widens by ${v.eloGap} points worth of slack`
      : v.eloSource === 'account'
        ? v.provisional
          ? `anchored to your published ${v.accountRating} with few games behind it, shrunk towards the prior`
          : 'anchored to your own published rating'
        : v.eloSource === 'board'
          ? `anchored to the ${v.boardRating} in your player row on this page`
          : v.eloSource === 'target'
            ? 'anchored to the manual Target Elo'
            : 'no rating known: anchored to the 1500 default';
    this.el.target2.textContent = v.elo ? String(v.elo) : '–';

    const autoOn = Boolean(v.autoPlay);
    this.el.auto.classList.toggle('on', autoOn);
    this.el.auto.setAttribute('aria-pressed', String(autoOn));
    this.el.autoTxt.textContent = autoOn ? 'ON' : 'PAUSED';
    this.el.auto.title = autoOn
      ? 'AUTO is always on. The square Stop button pauses this tab; this chip resumes it.'
      : 'AUTO is paused. Press this chip or Alt+Shift+A to resume.';
    this.el.auto.setAttribute('aria-label', autoOn ? 'AUTO always on' : 'AUTO paused; resume');

    const afkOn = Boolean(!this.cfg.pauseWhenHidden || this.cfg.afkKeepAlive);
    this.el.afk.classList.toggle('on', afkOn);
    this.el.afk.setAttribute('aria-pressed', String(afkOn));
    this.el.afkTxt.textContent = afkOn ? 'ON' : 'OFF';

    this.el.styleChip.textContent = v.styleLabel || LEGIT.label;
    this.el.clock.textContent = Number.isFinite(v.clock) ? `${Math.round(v.clock)}s` : '—';
    const plan = v.clockPlan || { active: false, state: 'none' };
    this.el.clockCard.dataset.state = plan.state || 'none';
    this.el.clockState.textContent = plan.active ? plan.state : 'no clock';
    this.el.clockLeftCard.textContent = plan.active ? `${Math.round(plan.clock)}s` : '–';
    this.el.clockBudget.textContent = plan.active ? `${plan.moveMs} ms` : '–';
    this.el.clockReserve.textContent = plan.active ? `${plan.reserve.toFixed(1)}s kept` : '–';
    this.paintThreats(v.threats);
    this.paintScout(v.scout);
    this.el.fill.style.setProperty('--fill', String(clamp((v.ply || 0) / 80, 0, 1)));
    this.el.warn.textContent = engineOffline ? (retry ? `retry ${retry[1]}s` : 'retrying') : warn;
    this.el.warn.title = warn;
    const events = Array.isArray(v.events) ? v.events.slice(-2) : [];
    this.el.history.hidden = events.length === 0;
    this.el.history.title = events.map((item) => `${eventLabel(item.at, Date.now())} ${item.text}`).join('\n');
    this.el.history.textContent = '';
    for (const item of events) {
      const line = document.createElement('span');
      const when = document.createElement('b');
      when.textContent = eventLabel(item.at, Date.now());
      line.appendChild(when);
      line.appendChild(document.createTextNode(item.text));
      this.el.history.appendChild(line);
    }
    this.el.foot.textContent = v.passiveTab
      ? 'second tab · passive'
      : v.throttled
        ? 'tab hidden · timers batched'
        : v.status === 'thinking'
          ? 'thinking'
          : autoOn
            ? (v.ply ? 'AUTO · playing' : 'AUTO · waiting')
            : 'AUTO paused · press AUTO';
    this.el.build.textContent = v.version || VERSION;
    this.el.installed.textContent = v.version || VERSION;
    const latest = String(v.updateLatest || '');
    const installed = String(v.version || VERSION);
    const newer = versionNewer(latest, installed);
    const verifyError = String(v.updateVerifyError || '');
    const ready = newer && Boolean(v.updateVerified);
    const tag = newer ? latest : installed;
    const releaseBase = `https://github.com/${UPDATE_REPO}/releases`;
    // The pill and the install link only show when a newer release exists and
    // its bytes were verified (size, SHA-256, GitHub digest and @version). A
    // failed check or a failed verification leaves both hidden; the Info card
    // keeps the state line and the manual check.
    this.el.update.hidden = !ready;
    this.el.update.querySelector('span').textContent = ready ? latest : 'updates';
    this.el.update.title = ready
      ? `Download v${latest} (SHA-256 verified)`
      : 'check for updates';
    this.el.update.setAttribute('aria-label', ready ? `Update available: v${latest}` : 'check for updates');
    this.el.update.dataset.newer = ready ? 'true' : 'false';
    this.el.updateInstall.hidden = !ready;
    this.el.updateInstall.textContent = `install v${latest}`;
    // The release API names the asset it published; when the API was rate
    // limited, the raw tag copy that was verified is the install link.
    this.el.updateInstall.href = String(v.updateUrl || '') || `${releaseBase}/download/v${latest}/chess-wraith.user.js`;
    this.el.updateNotes.href = `${releaseBase}/tag/v${tag}`;
    // The short changelog stays under the rows: one line, no modal.
    const notes = String(v.updateNotes || '');
    this.el.updateNote.hidden = !(newer && notes);
    this.el.updateNote.textContent = notes;
    this.el.latest.textContent = latest ? latest : '–';
    const manifest = v.updateManifest;
    this.el.updateVerified.textContent = v.updateVerified && manifest ? 'verified' : 'unverified';
    this.el.updateVerified.title = v.updateVerified && manifest
      ? `${manifest.file} · ${manifest.size} bytes · sha256 ${manifest.sha256.slice(0, 16)}…`
      : 'No valid update.json for this release';
    this.el.checked.textContent = v.updateAt ? formatAge(Date.now() - v.updateAt) : 'never';
    this.el.updateState.textContent = v.updateChecking
      ? 'checking…'
      : v.updateError
        ? `failed · ${v.updateError}`
        : verifyError
          ? `verify failed · ${verifyError}`
          : newer
            ? (v.updateVerified ? 'newer · verified' : 'newer · unverified')
            : latest
              ? (v.updateVerified ? 'up to date · verified' : 'up to date · unverified')
              : 'not checked';
    this.el.updateState.dataset.state = v.updateChecking
      ? 'checking'
      : v.updateError || verifyError
        ? 'bad'
        : newer
          ? 'warn'
          : latest
            ? 'ok'
            : 'idle';
    this.el.kaInfo.textContent = v.keepAlive || 'off';
    const backup = v.backup || { keys: 0, text: 'no saved data yet' };
    this.el.backupState.textContent = backup.text;
    this.el.backupState.dataset.state = backup.keys > 0 ? 'ok' : 'idle';
    const archive = v.pgnArchive && typeof v.pgnArchive === 'object' ? v.pgnArchive : { count: 0, text: 'no games saved yet' };
    if (this.el.pgnArchiveState) {
      this.el.pgnArchiveState.textContent = String(archive.text || 'no games saved yet');
      this.el.pgnArchiveState.dataset.state = archive.count > 0 ? 'ok' : 'idle';
      this.el.pgnArchiveState.title = String(archive.text || '');
    }
    if (this.el.openingInfo) this.el.openingInfo.textContent = v.opening || 'none yet';
    if (this.el.fairPlayInfo) this.el.fairPlayInfo.textContent = v.fairPlay || 'none yet';
    // The card after the last game. `lastReport` is null until one finished,
    // and a game with too few assessed moves shows the result but no average.
    const rep = v.report;
    const cp = (acpl) => (Number.isFinite(acpl) ? `${acpl} cp/move` : '–');
    const like = (perf) => (Number.isFinite(perf) ? ` · like ${perf}` : '');
    this.el.reportAt.textContent = rep && rep.at ? eventLabel(rep.at, Date.now()) : 'none yet';
    this.el.reportResult.textContent = rep && rep.result
      ? `${rep.result}${rep.moves ? ` · ${rep.moves} moves` : ''}`
      : '–';
    this.el.reportYou.textContent = rep && Number.isFinite(rep.myAcpl) ? cp(rep.myAcpl) + like(rep.myPerf) : 'not enough moves';
    this.el.reportRival.textContent = rep && Number.isFinite(rep.oppAcpl) ? cp(rep.oppAcpl) + like(rep.oppPerf) : '–';
    this.el.reportAccount.textContent = rep && rep.rating
      ? `${rep.rating}${Number.isFinite(rep.delta) ? ` · ${rep.delta >= 0 ? '+' : ''}${rep.delta}` : ''}`
      : '–';
    // Stats: the last twenty games, drawn from the same entries the card uses.
    // The two selects filter that archive; an empty result says so instead of
    // looking like an account that has never played.
    this.lastView = v;
    const history = Array.isArray(v.reportHistory) ? v.reportHistory : null;
    this.#paintReview(rep, history);
    const openings = history ? reportOpenings(history) : [];
    const openingKey = openings.join('\u0000');
    if (this.el.statsOpening && this.openingKey !== openingKey) {
      this.openingKey = openingKey;
      const keep = this.el.statsOpening.value;
      this.el.statsOpening.textContent = '';
      for (const value of ['all', ...openings]) {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = value;
        this.el.statsOpening.appendChild(option);
      }
      this.el.statsOpening.value = openings.includes(keep) ? keep : 'all';
    }
    const color = this.el.statsColor ? this.el.statsColor.value : 'all';
    const opening = this.el.statsOpening ? this.el.statsOpening.value : 'all';
    this.filter = { color, opening };
    // One study target from the whole archive, not from the current filter: a
    // filter must not hide the leak that needs the next session. The archive
    // changes by append, so the grouping is reused on a two-second paint.
    const nextKey = history
      ? history.map((item) => `${item.at}|${item.result}|${item.myAcpl}|${item.opening}`).join('\u0000')
      : 'none';
    if (this.nextKey !== nextKey) {
      this.nextKey = nextKey;
      this.nextStudy = history ? reportNextStudy(history) : null;
    }
    const next = this.nextStudy || null;
    this.lastNext = next;
    const nextActive = Boolean(next && opening === next.opening);
    this.el.nextName.textContent = next
      ? next.opening
      : history === null ? 'Reading saved games' : 'No study target yet';
    this.el.nextMeta.textContent = next
      ? `${next.acpl} cp/move · ${next.games} game${next.games === 1 ? '' : 's'} · ${next.score}%`
      : history === null
        ? 'The saved games load with the panel.'
        : history.length ? 'Play 2 games on one opening.' : 'No saved games yet.';
    this.el.nextMeta.title = next
      ? `${next.acpl} centipawns per move, ${next.games} games, ${next.score}% score`
      : '';
    this.el.nextBtn.disabled = !next || nextActive;
    this.el.nextBtn.textContent = nextActive ? 'Filtered' : 'Study this';
    this.el.nextBtn.setAttribute('aria-label', next
      ? nextActive ? `${next.opening} is already filtered` : `Filter stats to ${next.opening}`
      : 'No study target yet');
    this.el.nextBand.dataset.state = next ? 'ready' : history === null ? 'loading' : 'empty';
    this.el.filterLine.hidden = opening === 'all';
    this.el.filterName.textContent = opening;
    // One filter pass for the whole view. It used to run again for the streak,
    // the weekday, the hour, the day strip, the after-loss row, the rating
    // path and the pace: seven copies of the same walk over the archive.
    const filtered = history ? filterReports(history, color, opening) : [];
    // The report reads walk the archive and some call the rules engine (the
    // threat read, the best-move words of the blunder check). A repaint on the
    // same archive and filter (engine progress repaints every 150 ms) asks the
    // same questions, so the answers are kept by the archive array, the filter
    // and the archive size; a new game or a filter change starts a new pass.
    const archiveKey = history
      ? `${history.length}|${history[0] ? history[0].at : ''}|${history[history.length - 1] ? history[history.length - 1].at : ''}`
      : 'none';
    let stats = this.statsMemo;
    if (!stats || stats.history !== history || stats.color !== color || stats.opening !== opening || stats.key !== archiveKey) {
      stats = { history, color, opening, key: archiveKey, values: new Map() };
      this.statsMemo = stats;
    }
    const read = (name, compute) => {
      if (stats.values.has(name)) return stats.values.get(name);
      const value = compute();
      stats.values.set(name, value);
      return value;
    };
    const sum = history ? read('summary', () => reportSummary(filtered)) : v.reportSummary;
    const has = Boolean(sum && sum.games);
    const noMatch = Boolean(history && history.length && !has);
    this.el.statsScore.textContent = has && Number.isFinite(sum.score) ? `${sum.score}%` : '–';
    this.el.statsGames.textContent = has ? String(sum.games) : '–';
    this.el.statsRecord.textContent = has ? `${sum.wins}W · ${sum.losses}L · ${sum.draws}D · ${sum.winRate}%` : '–';
    this.el.statsAcpl.textContent = has && Number.isFinite(sum.acpl) ? `${sum.acpl} cp` : '–';
    this.el.statsOpp.textContent = has && Number.isFinite(sum.oppAcpl) ? `${sum.oppAcpl} cp` : '–';
    this.el.statsPerf.textContent = has && Number.isFinite(sum.perf) ? `like ${sum.perf}` : '–';
    this.el.statsBest.textContent = has && Number.isFinite(sum.best) ? `${sum.best} cp` : '–';
    this.el.statsBlunders.textContent = has && Number.isFinite(sum.blunders)
      ? `${sum.blunders} · ${Number(sum.blundersPerGame).toFixed(1)}/game`
      : '–';
    this.el.statsBlunders.title = 'Moves that lost more than 100 centipawns, and the average per game over the games that recorded a count. A game with no assessed move has no count.';
    const costly = has && history ? read('costly', () => reportCostlyPattern(filtered)) : null;
    this.el.statsPattern.textContent = costly
      ? `${costly.label} · ${costly.games} game${costly.games === 1 ? '' : 's'} · ${costly.lost} cp`
      : '–';
    this.el.statsPattern.title = costly
      ? `Costliest pattern across reviewed games in this filter: ${costly.label}, ${costly.errors} error${costly.errors === 1 ? '' : 's'} and ${costly.lost} centipawns over ${costly.games} reviewed game${costly.games === 1 ? '' : 's'}. Each game counts its top pattern only.`
      : 'No reviewed games in this filter yet.';
    this.el.statsLength.textContent = has && Number.isFinite(sum.avgMoves) ? `${sum.avgMoves} moves` : '–';
    this.el.statsLength.title = 'Average moves per game in this filter. A game with no move count is not a zero.';
    this.el.statsMove.textContent = Number.isFinite(v.avgMoveMs) ? `${(v.avgMoveMs / 1000).toFixed(1)}s` : '–';
    this.el.statsMove.title = 'Average wait between turns over the last 40 moves.';
    this.el.statsClock.textContent = Number.isFinite(v.clock) ? clockText(v.clock * 1000) : '–';
    this.el.statsClock.title = 'Clock left on the board for your side.';
    this.el.statsTrend.textContent = has && Number.isFinite(sum.trend)
      ? (sum.trend > 0 ? `${sum.trend} cp better` : sum.trend < 0 ? `${-sum.trend} cp worse` : 'level')
      : '–';
    const streak = read('streak', () => reportStreak(filtered));
    this.el.statsStreak.textContent = has ? String(streak.current) : '–';
    this.el.statsStreak.title = 'Wins in a row at the newest end of this filter.';
    this.el.statsBestStreak.textContent = has ? String(streak.best) : '–';
    this.el.statsBestStreak.title = 'Longest run of wins in this filter.';
    const weekday = history ? read('weekday', () => reportBestWeekday(filtered)) : null;
    this.el.statsWeekday.textContent = weekday ? `${weekday.label} ${weekday.score}% · ${weekday.games} game${weekday.games === 1 ? '' : 's'}` : '–';
    this.el.statsWeekday.title = 'Local weekday with the best score in this filter. A draw is half a point.';
    const worstWeekday = history ? read('worstWeekday', () => reportWorstWeekday(filtered)) : null;
    this.el.statsWorstWeekday.textContent = worstWeekday ? `${worstWeekday.label} ${worstWeekday.score}% · ${worstWeekday.games} game${worstWeekday.games === 1 ? '' : 's'}` : '–';
    this.el.statsWorstWeekday.title = 'Local weekday with the lowest score in this filter. A draw is half a point. A day with one game is a small sample.';
    const hour = history ? read('hour', () => reportBestHour(filtered)) : null;
    this.el.statsHour.textContent = hour
      ? `${String(hour.hour).padStart(2, '0')}:00 · ${hour.score}% · ${hour.games} game${hour.games === 1 ? '' : 's'}`
      : '–';
    this.el.statsHour.title = 'Local hour with the best score in this filter, from hours with at least two games. A draw is half a point.';
    const worstHour = history ? read('worstHour', () => reportWorstHour(filtered)) : null;
    this.el.statsWorstHour.textContent = worstHour
      ? `${String(worstHour.hour).padStart(2, '0')}:00 · ${worstHour.score}% · ${worstHour.games} game${worstHour.games === 1 ? '' : 's'}`
      : '–';
    this.el.statsWorstHour.title = 'Local hour with the lowest score in this filter, from hours with at least two games. A draw is half a point.';
    this.el.statsHour.title = 'Local hour with the best score in this filter. A draw is half a point.';
    // The day chart uses the same filtered history as the ACPL chart. Empty
    // windows keep their slot, so the shape of the day stays readable.
    const hourBox = this.el.hourStrip;
    if (hourBox) {
      const rows = history ? read('hourWindows', () => reportHourWindows(filtered)) : [];
      const played = rows.filter((row) => row.games > 0);
      const best = played.slice().sort((a, b) => b.score - a.score || b.games - a.games)[0] || null;
      hourBox.setAttribute('aria-label', best
        ? `Score by four-hour window. Best ${best.label}: ${best.score}% in ${best.games} game${best.games === 1 ? '' : 's'}.`
        : 'No games yet');
      const hourKey = JSON.stringify(rows);
      if (this.hourKey !== hourKey) {
        this.hourKey = hourKey;
        const nodes = rows.map((row) => {
          const cell = document.createElement('div');
          cell.className = `hour-cell${row.games ? '' : ' empty'}`;
          cell.title = `${row.label} · ${row.games ? `${row.score}% · ${row.games} game${row.games === 1 ? '' : 's'}` : 'no games'}`;
          const bar = document.createElement('i');
          bar.style.height = `${row.games ? Math.max(3, Math.round(row.score * 0.28)) : 1}px`;
          const label = document.createElement('span');
          label.textContent = row.label;
          cell.append(bar, label);
          cell.setAttribute('aria-hidden', 'true');
          return cell;
        });
        hourBox.replaceChildren(...nodes);
      }
    }
    const afterLoss = history ? read('afterLoss', () => reportAfterLoss(filtered)) : null;
    this.el.statsAfterLoss.textContent = afterLoss && afterLoss.games
      ? `${afterLoss.score}% · ${afterLoss.games} game${afterLoss.games === 1 ? '' : 's'}` : '–';
    this.el.statsAfterLoss.title = 'Score in the next game after a loss. A draw is half a point.';
    const behind = has && history ? read('behind', () => reportWhenBehind(filtered)) : null;
    this.el.statsBehind.textContent = behind && behind.behind.games
      ? `${behind.behind.score}% · ${behind.behind.games} game${behind.behind.games === 1 ? '' : 's'}`
      : '–';
    this.el.statsBehind.title = behind && behind.ahead.games
      ? `Score in games the engine never had level (best score ${REPORT_BEHIND_CP} cp or lower). A draw is half a save. From winning (${REPORT_AHEAD_CP} cp or higher): ${behind.ahead.hold}% held in ${behind.ahead.games} game${behind.ahead.games === 1 ? '' : 's'}.`
      : `Score in games the engine never had level (best score ${REPORT_BEHIND_CP} cp or lower). A draw is half a save.`;
    const stronger = has && history ? read('stronger', () => reportVsStronger(filtered)) : null;
    this.el.statsStronger.textContent = stronger && stronger.stronger.games
      ? `${stronger.stronger.score}% · ${stronger.stronger.games} game${stronger.stronger.games === 1 ? '' : 's'}`
      : '–';
    this.el.statsStronger.title = stronger && stronger.stronger.games
      ? `Score against opponents rated above the account on the page: ${stronger.stronger.wins}W ${stronger.stronger.draws}D ${stronger.stronger.losses}L. A draw is half a point. Against lower-rated opponents: ${stronger.weaker.score}% in ${stronger.weaker.games} game${stronger.weaker.games === 1 ? '' : 's'}.`
      : 'Score against opponents rated above the account. Games without both ratings stay out.';
    const gap = has && history ? read('gap', () => reportOppGap(filtered)) : null;
    this.el.statsGap.textContent = gap && gap.games ? gap.label : '–';
    this.el.statsGap.title = gap && gap.games
      ? `Average opponent rating minus the account rating over rated games: ${gap.detail} A positive gap means a stronger field on average.`
      : 'Average opponent rating minus the account rating. Games without both ratings stay out.';
    this.el.statsForm.textContent = has
      ? `${sum.games} game${sum.games === 1 ? '' : 's'} · ${sum.winRate}% won`
      : noMatch ? 'no games match' : 'no games yet';
    const recent = has && history ? filtered : [];
    const form = read('form', () => reportFormScore(recent));
    this.el.statsFormLine.textContent = has && history
      ? [read('formLine', () => reportFormLine(recent)), form ? `${form.points}/${form.games}` : ''].filter(Boolean).join(' · ') || '–'
      : '–';
    this.el.statsFormLine.title = 'Oldest to newest, the last ten games in this filter. W won, L lost, D draw. The second number is points out of games; a draw is half.';
    this.paintPeriod(history ? read('period', () => reportPeriod(filtered)) : null);

    // Rating path: the value after each game in the same filter as the chart.
    // It answers whether the night is climbing, flat or sliding; the peak dot
    // shows the best point even when the last game is lower.
    const ratingPath = history ? read('ratingPath', () => reportRatingPath(filtered)) : null;
    this.paintRatingPath(ratingPath);
    this.paintRatingPace(history ? read('ratingPace', () => reportRatingPace(filtered, 5, ratingPath)) : null);
    this.paintSpread(history ? read('spread', () => reportAcplSpread(filtered)) : null);
    this.paintLength(history ? read('length', () => reportLengthBuckets(filtered)) : null);
    this.paintBlocks(history ? read('blocks', () => reportBlocks(filtered)) : null);
    this.paintSessions(history ? read('sessions', () => reportSessions(filtered)) : null);
    this.paintLevel(history ? read('level', () => reportLevel(filtered)) : null);
    this.paintRivals(history ? read('rivals', () => reportRivals(filtered)) : null);
    this.paintConversion(history ? read('conversion', () => reportConversion(filtered)) : null);
    this.paintPunish(history ? read('punish', () => reportPunish(filtered)) : null);
    this.paintPhases(history ? read('phases', () => reportPhases(filtered)) : null);
    this.paintCastling(history ? read('castling', () => reportCastling(filtered)) : null);
    this.paintEndgames(history ? read('endgames', () => reportEndgames(filtered)) : null);
    this.paintPieces(history ? read('pieces', () => reportPieces(filtered)) : null);
    this.paintAccuracyCard(history ? read('accuracy', () => reportAccuracy(filtered)) : null);
    this.paintTimePressure(history ? read('timePressure', () => reportTimePressure(filtered)) : null);
    this.paintWorstGames(history ? read('worstGames', () => reportWorstGames(filtered)) : [], opening);
    this.paintMistakeFeed(history ? reportMistakeFeed(filtered) : [], opening);
    this.paintThemes(history ? read('themes', () => reportMistakeThemes(filtered)) : null);
    this.paintMates(history ? read('mates', () => reportMates(filtered)) : null);
    this.paintMistakeSquares(history ? read('mistakeSquares', () => reportMistakeSquares(filtered)) : null);
    this.paintMoveBands(history ? read('moveBands', () => reportMoveBands(filtered)) : null);
    this.paintStudyPlan(history ? read('studyPlan', () => reportStudyPlan(filtered)) : null, opening);
    const drillNow = Date.now();
    const drillPlan = history ? read('drillPlan', () => reportStudyPlan(filtered, 10)) : null;
    this.paintDrills(history ? reportDrillQueue(filtered, readDrillState(v.account), drillNow, drillPlan) : null, opening, v.account, drillNow);
    this.paintRetry(history ? reportRetryQueue(read('retryPuzzles', () => reportRetryPuzzles(filtered)), readRetryState(v.account), drillNow) : null, v.account);
    this.paintThreat(history ? reportThreatQueue(read('threatPuzzles', () => reportThreatPuzzles(filtered)), readThreatState(v.account), drillNow) : null, v.account);
    this.paintSafe(history ? reportSafeQueue(read('safePuzzles', () => reportSafePuzzles(filtered)), readSafeState(v.account), drillNow) : null, v.account);
    this.paintBook(history ? reportBookQueue(read('bookPuzzles', () => reportBookPuzzles(filtered)), readBookState(v.account), drillNow) : null, v.account);
    this.paintBestGames(history ? read('bestGames', () => reportBestGames(filtered)) : null, opening);
    this.paintTimeControls(history ? read('timeControls', () => reportTimeControls(filtered)) : null);
    this.paintRecords(history ? read('records', () => reportRecords(filtered)) : null);

    // Two compact cards, one per side. They keep the side filter honest: the
    // chart shows the filtered games, while this row says how the archive
    // splits before the filter.
    const sideBox = this.el.statsSides;
    const sideRows = history ? read('sideRows', () => reportSideRows(history)) : [];
    const sideKey = JSON.stringify(sideRows);
    if (this.sideKey !== sideKey) {
      this.sideKey = sideKey;
      const sideNodes = [];
      for (const row of sideRows) {
        const line = document.createElement('div');
        line.className = `side-row ${row.color}`;
        const name = document.createElement('span');
        name.textContent = row.color;
        const record = document.createElement('b');
        record.textContent = `${row.wins}W ${row.draws}D ${row.losses}L`;
        const score = document.createElement('i');
        score.textContent = `${row.score}% score · ${row.games} game${row.games === 1 ? '' : 's'}` + (row.acpl != null ? ` · ${row.acpl} ACPL` : '') + (row.accuracy != null ? ` · ${row.accuracy}% acc` : '');
        line.append(name, record, score);
        sideNodes.push(line);
      }
      if (!sideNodes.length) {
        const empty = document.createElement('div');
        empty.className = 'empty';
        empty.textContent = 'no side data';
        sideNodes.push(empty);
      }
      sideBox.replaceChildren(...sideNodes);
    }
    // Best opening for each side: a white idea and a black idea can differ, and
    // the record beside them says how much evidence supports each line.
    const colorBox = this.el.statsOpeningColors;
    if (colorBox) {
      const bestBySide = history
        ? read('bestBySide', () => reportBestOpeningBySide(history))
        : { white: null, black: null };
      const colorKey = JSON.stringify(bestBySide);
      if (this.openingColorKey !== colorKey) {
        this.openingColorKey = colorKey;
        const colorNodes = [];
        for (const color of ['white', 'black']) {
          const row = bestBySide[color];
          const line = document.createElement('div');
          line.className = 'opening-row';
          const name = document.createElement('span');
          name.textContent = `${color} opening`;
          const score = document.createElement('b');
          score.textContent = row ? `${row.opening} ${row.score}% score` : 'none yet';
          const sample = document.createElement('i');
          sample.textContent = row
            ? `${row.wins}W ${row.draws}D ${row.losses}L · ${row.games} game${row.games === 1 ? '' : 's'}`
            : 'no opening data';
          line.append(name, score, sample);
          colorNodes.push(line);
        }
        colorBox.replaceChildren(...colorNodes);
      }
    }
    // Opening table: record, score and loss per move. The button switches
    // between the two questions: which opening leaks most, and which one
    // scores best. A row is also a filter: a click sets the Opening select,
    // so the chart, the rating line and the record answer for that opening.
    const openingBox = this.el.statsOpenings;
    if (openingBox) {
      const byScore = Boolean(this.el.openingSort && this.el.openingSort.dataset.mode === 'score');
      if (this.el.openingCap) {
        this.el.openingCap.textContent = byScore ? 'Opening score · best first' : 'Biggest leaks · loss per move';
      }
      openingBox.setAttribute('aria-label', byScore
        ? 'Openings by score, best first. A draw is half a point. Each row is a filter button.'
        : 'Openings by loss per move, worst first. Each row is a filter button.');
      const rows = history ? read(`openingRows:${byScore ? 'score' : 'leaks'}`, () => reportOpeningRows(history, byScore ? 'score' : 'leaks')) : [];
      const openingKey = `${byScore}|${opening}|${JSON.stringify(rows.slice(0, 4))}`;
      if (this.openingRowsKey !== openingKey) {
        this.openingRowsKey = openingKey;
        const nodes = [];
        for (const row of rows.slice(0, 4)) {
        const line = document.createElement('button');
        line.type = 'button';
        line.className = 'opening-row';
        line.dataset.opening = row.opening;
        line.setAttribute('aria-label', `Filter Stats by ${row.opening}`);
        line.title = `Show only ${row.opening} in the chart and rating line`;
        if (opening === row.opening) line.setAttribute('aria-current', 'true');
        const name = document.createElement('span');
        name.textContent = row.opening;
        const rate = document.createElement('b');
        rate.textContent = byScore ? `${row.score}% score` : `${row.winRate}% won`;
        const sample = document.createElement('i');
        // An old leak and a current one are different problems: the row dates
        // its last game when the archive has a readable timestamp.
        const lastSeen = row.lastAt > 0 && row.lastAt <= Date.now()
          ? ` · last ${formatAge(Date.now() - row.lastAt)}` : '';
        const accText = Number.isFinite(row.accuracy) ? ` · ${row.accuracy}% acc` : '';
        sample.textContent = byScore
          ? `${row.wins}W ${row.draws}D ${row.losses}L${accText}`
          : `${row.games} game${row.games === 1 ? '' : 's'}${Number.isFinite(row.acpl) ? ` · ${row.acpl} cp` : ''}${accText}${lastSeen}`;
        line.append(name, rate, sample);
        line.addEventListener('click', () => {
          if (!this.el.statsOpening) return;
          this.el.statsOpening.value = row.opening;
          this.render(this.lastView);
          const next = [...this.el.statsOpenings.querySelectorAll('.opening-row')]
            .find((node) => node.dataset.opening === row.opening);
          if (next) next.focus();
        });
          nodes.push(line);
        }
        if (!nodes.length) {
          const empty = document.createElement('div');
          empty.className = 'empty';
          empty.textContent = 'no opening data';
          nodes.push(empty);
        }
        openingBox.replaceChildren(...nodes);
      }
    }
    // Opening leaks: the lines where the archive loses most, each with one
    // short action. A row also filters Stats, like the opening table above.
    const leakBox = this.el.openingLeaks;
    if (leakBox) {
      const leaks = history ? read('openingLeaks', () => reportOpeningLeaks(history)) : [];
      const leakKey = `${opening}|${leaks.slice(0, 3).map((row) => `${row.opening}:${row.games}:${row.losses}:${row.acpl}`).join(';')}`;
      if (this.openingLeaksKey !== leakKey) {
        this.openingLeaksKey = leakKey;
        const nodes = [];
        for (const row of leaks.slice(0, 3)) {
          const line = document.createElement('button');
          line.type = 'button';
          line.className = 'opening-leak';
          line.dataset.opening = row.opening;
          line.setAttribute('aria-label', `Filter Stats by ${row.opening}. ${row.advice}`);
          line.title = row.advice;
          if (opening === row.opening) line.setAttribute('aria-current', 'true');
          const top = document.createElement('span');
          top.className = 'ol-top';
          const name = document.createElement('span');
          name.textContent = row.opening;
          const rate = document.createElement('b');
          rate.textContent = `${row.losses}L / ${row.games} · ${row.lossRate}% lost`;
          top.append(name, rate);
          const advice = document.createElement('i');
          advice.textContent = row.advice;
          line.append(top, advice);
          line.addEventListener('click', () => {
            if (!this.el.statsOpening) return;
            this.el.statsOpening.value = opening === row.opening ? 'all' : row.opening;
            this.render(this.lastView);
          });
          nodes.push(line);
        }
        if (!nodes.length) {
          const empty = document.createElement('div');
          empty.className = 'empty';
          empty.textContent = 'play two games in one opening to see leaks';
          nodes.push(empty);
        }
        leakBox.replaceChildren(...nodes);
        leakBox.setAttribute('aria-label', leaks.length
          ? `Opening leaks by losses: ${leaks.slice(0, 3).map((row) => `${row.opening} ${row.losses}L of ${row.games}`).join(', ')}`
          : 'No opening pattern with two games yet');
      }
    }
    // Opening tree: walk the stored opening lines from the start, one move at
    // a time. The path lives on the panel, so a repaint keeps the branch.
    const treePath = Array.isArray(this.treePath) ? this.treePath : [];
    this.paintOpeningTree(history ? read(`openingTree:${treePath.join(' ')}`, () => reportOpeningTree(filtered, treePath)) : null);
    // Rebuild the bars only when the sequence changed: this renders every 2 s.
    const formKey = JSON.stringify(has ? sum.form : []);
    if (this.chartKey !== formKey) {
      this.chartKey = formKey;
      const chart = this.el.chart;
      chart.textContent = '';
      this.el.chart.setAttribute('aria-label', has
        ? `Loss per move for ${sum.games} games, oldest to newest. Lower is better.`
        : 'No games yet.');
      for (const game of (has ? sum.form : [])) {
        const bar = document.createElement('i');
        const shape = ['win', 'loss', 'draw'].includes(game.result) ? game.result : 'empty';
        bar.className = `bar ${shape}`;
        // The scale is fixed at 0-100 centipawns: a taller bar is a worse game,
        // and the axis in the panel says so. Missing samples stay short.
        bar.style.height = Number.isFinite(game.acpl)
          ? `${Math.max(3, Math.min(100, game.acpl))}%`
          : '3%';
        const parts = [game.result];
        if (game.moves) parts.push(`${game.moves} moves`);
        if (Number.isFinite(game.acpl)) parts.push(`${game.acpl} cp/move`);
        bar.title = parts.join(' · ');
        chart.appendChild(bar);
      }
    }


    for (const sw of this.panel.querySelectorAll('[data-toggle]')) {
      const key = sw.dataset.toggle;
      const on = key === 'playHidden' ? !this.cfg.pauseWhenHidden : Boolean(this.cfg[key]);
      sw.setAttribute('aria-checked', String(on));
    }
    if (this.el.elo && document.activeElement !== this.el.elo) this.el.elo.value = String(this.cfg.targetElo);
    if (this.el.slack && document.activeElement !== this.el.slack) this.el.slack.value = String(this.cfg.humanSlackCp);
    if (this.el.stopLosses && document.activeElement !== this.el.stopLosses) this.el.stopLosses.value = String(this.cfg.stopAfterLosses);
    if (this.el.sessionGames && document.activeElement !== this.el.sessionGames) this.el.sessionGames.value = String(this.cfg.sessionMaxGames);
    this.setTheme(this.cfg.theme || 'carbon');
  }
}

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
  // A cleared timer is no plan: the row must not keep naming a move that will
  // not be played.
  state.armedMove = null;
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
  state.armedMove = null;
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
          finalFen: snapshot.fen,
          rating: anchoredRating(),
          oppRating: state.opponentRating,
          peakCp: state.peakLead,
          color: mySide(snapshot.flipped) === 'b' ? 'black' : 'white',
          timeClass: Number(state.clockPeak) > 0 ? timeClassFromSeconds(Number(state.clockPeak)) : null,
          opening: openingPrefix(snapshot)[0] || 'unknown',
          openingLine: openingTrackLabel(openingPrefix(snapshot, OPENING_TRACK_PLIES)),
          line: openingPrefix(snapshot, 16),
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
// The Info card reads the archive on every paint, and the archive can hold
// 600,000 characters. Keep the summary by the raw text it came from, so a
// repaint with no new game does not parse the whole archive again.
let pgnArchiveCache = { raw: null, summary: null };
function pgnArchiveNow() {
  let raw = null;
  try {
    raw = localStorage.getItem(pgnArchiveKey(currentAccount()));
  } catch (error) {
    raw = null;
  }
  if (pgnArchiveCache.raw === raw && pgnArchiveCache.summary) return pgnArchiveCache.summary;
  const summary = pgnArchiveSummary(parsePgnArchive(raw));
  pgnArchiveCache = { raw, summary };
  return summary;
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

// The engine sends an info line many times a second while it searches. The
// state follows every line, but repainting the whole panel on each one is
// wasted work: one paint per 150 ms looks the same and costs a fraction.
const PROGRESS_PAINT_MS = 150;
let progressPaintAt = 0;
let progressPaintTimer = null;

function paintProgress() {
  progressPaintTimer = null;
  progressPaintAt = Date.now();
  refreshPanel();
}

engine.onProgress = (result) => {
  if (!state.snapshot || result.fen !== state.snapshot.fen) return;
  state.analysis = result;
  notePeakLead(result);
  const wait = PROGRESS_PAINT_MS - (Date.now() - progressPaintAt);
  if (wait <= 0) {
    if (progressPaintTimer) {
      clearTimeout(progressPaintTimer);
      progressPaintTimer = null;
    }
    paintProgress();
    return;
  }
  if (!progressPaintTimer) progressPaintTimer = setTimeout(paintProgress, wait);
};

engine.onFinal = (result) => {
  if (progressPaintTimer) {
    clearTimeout(progressPaintTimer);
    progressPaintTimer = null;
  }
  progressPaintAt = Date.now();
  onFinal(result);
};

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
    // The Plan row countdown ticks in whole seconds the same way.
    else if (state.armedMove) refreshPanel();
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

})();
