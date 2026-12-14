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
    result: typeof o.result === 'string' ? o.result.slice(0, 12) : '',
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
  return (Array.isArray(list) ? list : []).filter((item) => item && item.result
    && (side === 'all' || item.color === side)
    && (line === 'all' || item.opening === line));
}

// The openings present in the archive, sorted for a small select. Unknown is
// kept separate because it is a missing label, not an opening named unknown.
function reportOpenings(list) {
  const values = (Array.isArray(list) ? list : [])
    .map((item) => item && item.result ? item.opening : null)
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
  const games = (Array.isArray(list) ? list : []).filter((item) => item && item.result);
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
  const games = (Array.isArray(list) ? list : []).filter((item) => item && item.result);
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
  for (const item of Array.isArray(list) ? list : []) {
    const at = Number(item && item.at);
    if (!item || !item.result || !Number.isFinite(at)) continue;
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

function reportBestHour(list) {
  const rows = Array.from({ length: 24 }, (_, hour) => ({ hour, games: 0, wins: 0, draws: 0, losses: 0, score: 0 }));
  for (const item of Array.isArray(list) ? list : []) {
    const at = Number(item && item.at);
    if (!item || !item.result || !Number.isFinite(at)) continue;
    const date = new Date(at);
    if (!Number.isFinite(date.getTime())) continue;
    const row = rows[date.getHours()];
    row.games += 1;
    if (item.result === 'win') row.wins += 1;
    else if (item.result === 'draw') row.draws += 1;
    else if (item.result === 'loss') row.losses += 1;
  }
  for (const row of rows) {
    row.score = row.games ? Math.round(((row.wins + row.draws * 0.5) / row.games) * 100) : 0;
  }
  return rows.filter((row) => row.games > 0)
    .sort((a, b) => b.score - a.score || b.games - a.games || a.hour - b.hour)[0] || null;
}

function reportOpeningRows(list, sort = 'leaks') {
  const games = (Array.isArray(list) ? list : []).filter((item) => item
    && item.result && typeof item.opening === 'string'
    && item.opening && item.opening !== 'unknown');
  const byOpening = new Map();
  for (const item of games) {
    const row = byOpening.get(item.opening)
      || { opening: item.opening, games: 0, wins: 0, draws: 0, losses: 0, acpl: [] };
    row.games += 1;
    if (item.result === 'win') row.wins += 1;
    else if (item.result === 'draw') row.draws += 1;
    else if (item.result === 'loss') row.losses += 1;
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
    acpl: row.acpl.length ? Math.round(meanOf(row.acpl)) : null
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
      result: typeof parsed.result === 'string' ? parsed.result.slice(0, 12) : '',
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
  const kept = Array.isArray(list) ? list.filter((item) => item && item.result) : [];
  if (!report || !report.result) return kept.slice(-cap);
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
  const games = (Array.isArray(list) ? list : []).filter((item) => item && item.result);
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
    // Points, not only wins: a draw is half a point, the same rule as the
    // opening table. The summary strip and the opening rows then agree.
    score: games.length ? Math.round(((wins + draws * 0.5) / games.length) * 100) : null,
    acpl: average(acpls),
    oppAcpl: average(known('oppAcpl')),
    perf: average(known('myPerf')),
    best: acpls.length ? Math.min(...acpls) : null,
    trend,
    form: games.slice(-REPORT_HISTORY_LIMIT).map((item) => ({
      result: item.result,
      acpl: Number.isFinite(item.myAcpl) ? item.myAcpl : null,
      moves: Number.isFinite(item.moves) ? item.moves : null
    }))
  };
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
  const rows = [['at', 'result', 'moves', 'my_acpl', 'opp_acpl', 'my_perf', 'opp_perf', 'rating', 'delta', 'samples']];
  for (const item of Array.isArray(list) ? list : []) {
    if (!item || !item.result) continue;
    rows.push([
      isoTimestamp(item.at),
      item.result,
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

// Read-only setup check. Every value comes from the same panel snapshot the
// user already sees; it does not open a page, call the engine or touch storage.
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

function doctorRows(v = {}, now = Date.now()) {
  const version = String(v.version || '').trim() || 'unknown';
  const latest = String(v.updateLatest || '').trim();
  const newer = latest ? versionNewer(latest, version) : false;
  const board = Number(v.ply) > 0;
  const account = String(v.account || '').trim();
  const warn = String(v.warn || '').trim();
  const updateError = String(v.updateError || '').trim();
  const ratingError = String(v.ratingError || '').trim();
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
  const lastError = warn || updateError || ratingError;
  const sessions = v.sessions && Array.isArray(v.sessions.sessions) ? v.sessions : null;
  const rows = [
    { label: 'Installed', value: version, state: 'ok' },
    { label: 'Newer release', value: !latest ? 'Not checked' : newer ? `Yes · ${latest}` : `No · ${latest} is the latest`, state: !latest || newer ? 'warn' : 'ok' },
    { label: 'Engine', value: engine, state: engine === 'Offline' ? 'bad' : engine === 'Starting' ? 'warn' : 'ok' },
    { label: 'Browser', value: board ? `Connected · ${Number(v.ply)} moves read` : 'Not connected · no board', state: board ? 'ok' : 'warn' },
    { label: 'Account', value: account || 'Not signed in · board still works', state: account ? 'ok' : 'warn' },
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
      .filter((item) => item && typeof item.result === 'string' && item.result)
      .slice(-REPORT_HISTORY_LIMIT)
      .map((item) => ({
        result: item.result.slice(0, 12),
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
