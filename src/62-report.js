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
  return {
    result: reportResult(o.result),
    moves: reportPositive(o.moves, null),
    myAcpl,
    oppAcpl,
    myPerf,
    oppPerf,
    rating,
    // How far above the account the play sat. Null when either side is missing:
    // a delta against an unknown rating is a made-up number.
    delta: myPerf !== null && rating !== null ? myPerf - rating : null,
    samples: mine.length,
    color: o.color === 'black' ? 'black' : o.color === 'white' ? 'white' : 'unknown',
    opening: reportLabel(o.opening, 'unknown', 24),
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
    rows.push({
      color,
      games: games.length,
      wins,
      draws,
      losses: games.length - wins - draws,
      score: Math.round(((wins + draws * 0.5) / games.length) * 100)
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

// The best score by local weekday. A draw is half a point, and a day with no
// games is not a sample. Ties go to the day with more games.
function reportBestWeekday(list) {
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
  return rows.filter((row) => row.games > 0)
    .sort((a, b) => b.score - a.score || b.games - a.games || a.day - b.day)[0] || null;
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
      || { opening: item.opening, games: 0, wins: 0, draws: 0, losses: 0, acpl: [], lastAt: 0 };
    row.games += 1;
    if (item.result === 'win') row.wins += 1;
    else if (item.result === 'draw') row.draws += 1;
    else if (item.result === 'loss') row.losses += 1;
    // Recency is the difference between a leak that is still happening and one
    // from a month ago; a missing timestamp is not a game played in 1970.
    const at = Number(item.at);
    if (Number.isFinite(at) && at > row.lastAt) row.lastAt = at;
    if (Number.isFinite(item.myAcpl)) row.acpl.push(item.myAcpl);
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
    lastAt: row.lastAt
  }));
  if (sort === 'score') {
    return rows.sort((a, b) => b.score - a.score
      || b.games - a.games || a.opening.localeCompare(b.opening));
  }
  return rows.sort((a, b) => (b.acpl === null ? -1 : b.acpl) - (a.acpl === null ? -1 : a.acpl)
    || b.games - a.games || a.opening.localeCompare(b.opening));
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

// A label from storage is text, not markup and not a number. Keep it short so
// one corrupt row cannot stretch the select across the panel.
function reportLabel(value, fallback, max) {
  if (typeof value !== 'string') return fallback;
  const text = value.trim().slice(0, max);
  return text || fallback;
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
      rating: reportPositive(parsed.rating, null),
      delta: reportNumberOrNull(parsed.delta),
      samples: reportPositive(parsed.samples, 0),
      color: parsed.color === 'black' ? 'black' : parsed.color === 'white' ? 'white' : 'unknown',
      opening: reportLabel(parsed.opening, 'unknown', 24),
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
    acpl: average(acpls),
    oppAcpl: average(known('oppAcpl')),
    perf: average(known('myPerf')),
    best: acpls.length ? Math.min(...acpls) : null,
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
  const rows = [['at', 'result', 'color', 'opening', 'moves', 'my_acpl', 'opp_acpl', 'my_perf', 'opp_perf', 'rating', 'delta', 'samples']];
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
      item.samples ?? ''
    ]);
  }
  return rows.map((row) => row.map(cell).join(',')).join('\r\n');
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
  // Supplemental tags follow the seven-tag roster. A rating only goes on the
  // side the panel actually measured; the other player's rating is not known.
  const eloTag = (name, value) => {
    const number = Number(value);
    return Number.isFinite(number) && number > 0
      ? `[${name} "${Math.round(number)}"]` : null;
  };
  const ratings = [
    eloTag('WhiteElo', opts.whiteElo),
    eloTag('BlackElo', opts.blackElo)
  ].filter(Boolean);
  const headers = [
    '[Event "Chess Wraith"]',
    '[Site "Chess.com"]',
    `[Date "${date}"]`,
    '[Round "-"]',
    `[White "${tag(opts.white) || '?'}"]`,
    `[Black "${tag(opts.black) || '?'}"]`,
    `[Result "${result}"]`,
    ...ratings
  ].join('\n');
  const tokens = [];
  san.forEach((move, index) => {
    if (index % 2 === 0) tokens.push(`${index / 2 + 1}.`);
    tokens.push(move);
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

function doctorRows(v = {}) {
  const version = String(v.version || '').trim() || 'unknown';
  const latest = String(v.updateLatest || '').trim();
  const newer = latest ? versionNewer(latest, version) : false;
  const board = Number(v.ply) > 0;
  const account = String(v.account || '').trim();
  const warn = String(v.warn || '').trim();
  const updateError = String(v.updateError || '').trim();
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
  let missing = 'Nothing. The panel can read a board and a game.';
  if (!board) missing = 'Open a Chess.com game. The panel cannot see a board.';
  else if (!account) missing = 'Sign in to Chess.com to use your own rating. A public board still works.';
  else if (/^engine offline/i.test(warn)) missing = 'The engine is offline. Check that the local Stockfish file can load.';
  return [
    { label: 'Installed', value: version },
    { label: 'Newer release', value: !latest ? 'Not checked' : newer ? `Yes · ${latest}` : `No · ${latest} is the latest` },
    { label: 'Browser', value: board ? `Connected · ${Number(v.ply)} moves read` : 'Not connected · no board' },
    { label: 'Move list', value: doctorMoveList(v.turnSource, v.moves) },
    { label: 'Clock', value: timeClass ? `${clock} · ${timeClass}` : clock },
    { label: 'Account', value: account || 'Not signed in · board still works' },
    { label: 'storage', value: String(v.storage || 'not checked') },
    { label: 'Data needed', value: missing },
    { label: 'Last error', value: warn || updateError || ratingError || 'None recorded' }
  ];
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
        rating: reportPositive(item.rating, null),
        delta: reportNumberOrNull(item.delta),
        samples: reportPositive(item.samples, 0),
        color: item.color === 'black' ? 'black' : item.color === 'white' ? 'white' : 'unknown',
        opening: reportLabel(item.opening, 'unknown', 24),
        at: reportPositive(item.at, 0)
      }));
  } catch (error) {
    return [];
  }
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
