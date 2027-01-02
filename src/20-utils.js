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

// Tricky moves: our good move (clean, good or inaccuracy) that the opponent
// answered with a blunder. The opponent's reply loss is kept on our next entry
// as oppLoss; a reply that lost 100 cp or more is a blunder. The best trap is
// the one where the opponent lost the most; a tie goes to the earlier ply.
function trickyMoves(log) {
  const entries = Array.isArray(log) ? log : [];
  let count = 0;
  let best = null;
  for (let i = 0; i < entries.length - 1; i += 1) {
    const item = entries[i];
    if (!item || typeof item !== 'object') continue;
    const quality = moveQuality(item.loss);
    if (!quality || (quality.label !== 'clean' && quality.label !== 'good' && quality.label !== 'inaccuracy')) continue;
    const next = entries[i + 1];
    if (!next || typeof next !== 'object') continue;
    const oppLoss = typeof next.oppLoss === 'number' && Number.isFinite(next.oppLoss) ? next.oppLoss : null;
    if (oppLoss === null || oppLoss < 100) continue;
    count += 1;
    const ply = Math.max(0, Math.round(Number(item.ply) || 0));
    const row = {
      ply,
      side: item.side === 'b' ? 'b' : 'w',
      san: typeof item.san === 'string' ? item.san.slice(0, 12) : '',
      oppLoss: Math.round(oppLoss)
    };
    if (!best || row.oppLoss > best.oppLoss || (row.oppLoss === best.oppLoss && row.ply < best.ply)) best = row;
  }
  return { count, best };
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
  return { moves: entries.length, scored, unrated: entries.length - scored, ...bands, tricky: trickyMoves(entries).count, worst };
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

// Material on the board from the FEN: pawns 1, knights and bishops 3, rooks 5,
// queens 9, kings 0. A promotion counts as the piece now on the board, the
// same read as an eval bar's material count. A board with no kings or a
// broken field is not a board.
const MATERIAL_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9 };
function materialBalance(fen) {
  const field = String(fen || '').split(' ')[0];
  if (!/^[rnbqkpRNBQKP1-8/]+$/.test(field) || !/[kK]/.test(field)) {
    return { white: 0, black: 0, diff: 0, side: '', text: 'no board' };
  }
  let white = 0;
  let black = 0;
  for (const piece of field) {
    const value = MATERIAL_VALUES[piece.toLowerCase()];
    if (!value) continue;
    if (piece === piece.toLowerCase()) black += value;
    else white += value;
  }
  const diff = white - black;
  const side = diff > 0 ? 'white' : diff < 0 ? 'black' : '';
  return { white, black, diff, side, text: diff === 0 ? 'even' : `${side} +${Math.abs(diff)}` };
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
    punish,
    tricky: trickyMoves(entries)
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

// FIDE time classes used by the presets: bullet under 3 minutes, blitz under
// 10, rapid under 60 and classical from 60 minutes on. A clock with no time
// has no class. This is the class a preset match uses, not the Chess.com
// rating bucket (which has no classical class).
function fideTimeClass(seconds) {
  const s = Number(seconds);
  if (!Number.isFinite(s) || s <= 0) return '';
  if (s < 180) return 'bullet';
  if (s < 600) return 'blitz';
  if (s < 3600) return 'rapid';
  return 'classical';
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
    const knownPreset = typeof raw.preset === 'string' && presetById(raw.preset) ? raw.preset : '';
    const merged = { ...CONFIG, ...(knownPreset ? presetSettings(knownPreset) : {}), ...raw };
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
    // The active preset is read back from the real values: a stored preset id
    // applies its settings, an explicit edit wins, and a config that matches
    // no preset is 'custom'. Old installs get the same auto-detection.
    merged.preset = raw.preset === 'custom' ? 'custom' : presetMatch(merged);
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

// Presets: one-click settings built from PRESET_FEATURES and PRESETS in
// 10-config.js. A preset names only features that exist in the real settings;
// any feature it leaves out keeps the CONFIG default, so a new setting appears
// in every preset at its default without editing the presets. `presetProblems`
// is the single validator used by the tests and the repo agent check.
function presetById(id) {
  return PRESETS.find((preset) => preset.id === id) || null;
}

function presetFeatureSetting(feature) {
  return feature.setting || feature.key;
}

function presetFeatureShown(feature, value) {
  return feature.invert ? !value : value;
}

function presetSettings(id) {
  const preset = presetById(id);
  const out = {};
  for (const feature of PRESET_FEATURES) {
    const setting = presetFeatureSetting(feature);
    let value = CONFIG[setting];
    if (preset && preset.settings && Object.prototype.hasOwnProperty.call(preset.settings, feature.key)) {
      value = presetFeatureShown(feature, preset.settings[feature.key]);
    }
    out[setting] = value;
  }
  return out;
}

function presetMatch(cfg) {
  const source = cfg && typeof cfg === 'object' ? cfg : {};
  for (const preset of PRESETS) {
    const values = presetSettings(preset.id);
    const same = PRESET_FEATURES.every((feature) => {
      const setting = presetFeatureSetting(feature);
      const actual = Object.prototype.hasOwnProperty.call(source, setting) ? source[setting] : CONFIG[setting];
      return actual === values[setting];
    });
    if (same) return preset.id;
  }
  return 'custom';
}

function presetProblems(config = CONFIG, presets = PRESETS, features = PRESET_FEATURES) {
  const problems = [];
  const keys = new Map();
  for (const feature of features) {
    if (!feature || typeof feature.key !== 'string' || !feature.key) {
      problems.push('a feature has no key');
      continue;
    }
    if (keys.has(feature.key)) problems.push(`feature listed twice: ${feature.key}`);
    keys.set(feature.key, feature);
    const setting = presetFeatureSetting(feature);
    if (!Object.prototype.hasOwnProperty.call(config, setting)) {
      problems.push(`feature ${feature.key} has no real setting: ${setting}`);
    } else if (feature.kind === 'bool' && typeof config[setting] !== 'boolean') {
      problems.push(`feature ${feature.key} is not a boolean setting`);
    } else if (feature.kind === 'int' && !Number.isFinite(Number(config[setting]))) {
      problems.push(`feature ${feature.key} is not a number setting`);
    }
    if (feature.kind === 'int' && (!Number.isFinite(feature.min) || !Number.isFinite(feature.max) || feature.min > feature.max)) {
      problems.push(`feature ${feature.key} has a bad range`);
    }
  }
  const ids = new Set();
  for (const preset of presets) {
    if (!preset || typeof preset.id !== 'string' || !preset.id) {
      problems.push('a preset has no id');
      continue;
    }
    if (ids.has(preset.id)) problems.push(`preset listed twice: ${preset.id}`);
    ids.add(preset.id);
    const settings = preset.settings && typeof preset.settings === 'object' ? preset.settings : {};
    for (const key of Object.keys(settings)) {
      const feature = keys.get(key);
      if (!feature) {
        problems.push(`preset ${preset.id} uses unknown feature: ${key}`);
        continue;
      }
      const value = settings[key];
      if (feature.kind === 'bool' && typeof value !== 'boolean') {
        problems.push(`preset ${preset.id} feature ${key} must be a boolean`);
      }
      if (feature.kind === 'int' && (!Number.isInteger(value) || value < feature.min || value > feature.max)) {
        problems.push(`preset ${preset.id} feature ${key} must be a whole number from ${feature.min} to ${feature.max}`);
      }
    }
  }
  return problems;
}

function presetValueText(feature, value) {
  if (feature.kind === 'bool') return value ? 'on' : 'off';
  return String(value);
}

function applyPreset(cfg, id) {
  if (!cfg || typeof cfg !== 'object' || !presetById(id)) return false;
  Object.assign(cfg, presetSettings(id));
  cfg.preset = id;
  return true;
}
