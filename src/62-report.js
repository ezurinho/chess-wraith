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
      const accs = games
        .map((item) => (item.review && typeof item.review === 'object' ? accuracyValue(item.review.accuracy) : null))
        .filter((value) => value !== null);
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
  // Tricky moves from storage: the count and the best trap. A review stored
  // before this read existed stays null, never "no tricky move".
  let tricky = null;
  if (value.tricky && typeof value.tricky === 'object' && !Array.isArray(value.tricky)) {
    const count = reportCount(value.tricky.count);
    if (count !== null) {
      const source = value.tricky.best && typeof value.tricky.best === 'object' && !Array.isArray(value.tricky.best) ? value.tricky.best : null;
      const oppLoss = source ? reportCount(source.oppLoss) : null;
      const san = source ? reportLabel(source.san, '', 12) : '';
      tricky = {
        count,
        best: oppLoss !== null && san
          ? { ply: reportPositive(source.ply, 0), side: source.side === 'b' ? 'b' : 'w', san, oppLoss }
          : null
      };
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
    punish,
    tricky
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
      accuracy: accuracyValue(item.review.accuracy),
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
  // Round 156: the same 0..100 rule as the other accuracy reads. A stored 120
  // or -5 is junk, not a game that drags the mean or wins the best mark.
  const rows = reportGames(list).filter((item) => item.review
    && typeof item.review === 'object'
    && accuracyValue(item.review.accuracy) !== null);
  const scores = rows.map((item) => accuracyValue(item.review.accuracy));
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
    const accuracy = accuracyValue(item.review.accuracy);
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

// One accuracy from storage: a real percentage only. A missing rival accuracy
// is not a zero, so a game without both numbers stays out of the edge read.
function accuracyValue(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100
    ? Math.round(value * 10) / 10
    : null;
}

// Accuracy edge: your accuracy against the rival's accuracy in the same
// reviewed game. Both numbers are stored on the review; a game missing either
// one is not a sample. The best and worst edges break a tie to the newer game.
function reportAccuracyEdge(list) {
  const games = reportGames(list).filter((item) => item.review && typeof item.review === 'object');
  let count = 0;
  let sumMine = 0;
  let sumRival = 0;
  let sumGap = 0;
  let outplayed = 0;
  let behind = 0;
  let tied = 0;
  let best = null;
  let worst = null;
  let bestAt = 0;
  let worstAt = 0;
  for (const item of games) {
    const mine = accuracyValue(item.review.accuracy);
    const rival = accuracyValue(item.review.accuracyOpp);
    if (mine === null || rival === null) continue;
    const gap = Math.round((mine - rival) * 10) / 10;
    count += 1;
    sumMine += mine;
    sumRival += rival;
    sumGap += gap;
    if (gap > 0) outplayed += 1;
    else if (gap < 0) behind += 1;
    else tied += 1;
    const at = reportPositive(item.at, 0);
    const row = {
      gap,
      mine,
      rival,
      result: item.result,
      opening: reportLabel(item.opening, 'unknown', 24)
    };
    if (!best || gap > best.gap || (gap === best.gap && at > bestAt)) {
      best = row;
      bestAt = at;
    }
    if (!worst || gap < worst.gap || (gap === worst.gap && at > worstAt)) {
      worst = row;
      worstAt = at;
    }
  }
  const meanMine = count ? Math.round((sumMine / count) * 10) / 10 : null;
  const meanRival = count ? Math.round((sumRival / count) * 10) / 10 : null;
  const edge = count ? Math.round((sumGap / count) * 10) / 10 : null;
  const signed = (value) => `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
  const label = edge === null
    ? 'no paired reviews'
    : edge > 0 ? `${signed(edge)} edge` : edge < 0 ? `${signed(edge)} behind` : 'even';
  const detail = edge === null
    ? 'Finish a reviewed game with both accuracies to compare you with the rival.'
    : `Your accuracy beat the rival in ${outplayed} of ${count} reviewed game${count === 1 ? '' : 's'}. Mean ${meanMine}% vs ${meanRival}%, edge ${signed(edge)}.`;
  return { games: count, outplayed, behind, tied, meanMine, meanRival, edge, best, worst, label, detail };
}

// Accuracy by result: how well you played in the games you won, drew and lost.
// Only a reviewed game with a real 0..100 accuracy is a sample; a game with no
// review or no accuracy stays out instead of pulling a bucket to zero. The gap
// compares wins with losses and needs at least one game in each.
function reportAccuracyByResult(list) {
  const keys = ['win', 'draw', 'loss'];
  const labels = { win: 'wins', draw: 'draws', loss: 'losses' };
  const totals = {
    win: { games: 0, sum: 0 },
    draw: { games: 0, sum: 0 },
    loss: { games: 0, sum: 0 }
  };
  let games = 0;
  let sum = 0;
  for (const item of reportGames(list)) {
    const accuracy = item.review && typeof item.review === 'object' ? accuracyValue(item.review.accuracy) : null;
    if (accuracy === null) continue;
    totals[item.result].games += 1;
    totals[item.result].sum += accuracy;
    games += 1;
    sum += accuracy;
  }
  const rows = keys.map((key) => ({
    result: key,
    label: labels[key],
    games: totals[key].games,
    accuracy: totals[key].games ? Math.round((totals[key].sum / totals[key].games) * 10) / 10 : null
  }));
  const win = rows[0];
  const draw = rows[1];
  const loss = rows[2];
  const mean = games ? Math.round((sum / games) * 10) / 10 : null;
  const gap = win.games && loss.games ? Math.round((win.accuracy - loss.accuracy) * 10) / 10 : null;
  const best = rows.filter((row) => row.games > 0)
    .sort((a, b) => b.accuracy - a.accuracy || b.games - a.games || keys.indexOf(a.result) - keys.indexOf(b.result))[0] || null;
  const signed = (value) => `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
  const label = gap === null
    ? (best ? `${best.label} ${best.accuracy}%` : 'no reviewed games')
    : gap === 0 ? 'even' : `wins ${signed(gap)}`;
  const parts = rows.map((row) => (row.games
    ? `${row.accuracy}% in ${row.label} (${row.games} game${row.games === 1 ? '' : 's'})`
    : `no ${row.label}`));
  const detail = !games
    ? 'Finish a game with graded moves to compare accuracy in wins and losses.'
    : `Mean accuracy: ${parts.join(', ')}.`
      + (gap === null
        ? ' Play at least one win and one loss to compare them.'
        : gap === 0
          ? ' Accuracy is the same in wins and losses.'
          : ` Accuracy in wins is ${Math.abs(gap)} points ${gap > 0 ? 'higher' : 'lower'} than in losses.`);
  return { games, mean, rows, win, draw, loss, gap, best, label, detail };
}

// Composure: accuracy against stronger, even and weaker rivals, using the same
// bands as the Rivals card. A game needs both ratings and a real accuracy, so
// an unrated game or a game with no review stays out. The gap compares the
// stronger band with every other rated reviewed game; a negative gap means
// accuracy drops against stronger opponents.
function reportComposure(list) {
  const totals = RIVAL_BANDS.map((band) => ({ key: band.key, label: band.label, games: 0, sum: 0 }));
  let games = 0;
  let strongerSum = 0;
  let restGames = 0;
  let restSum = 0;
  for (const item of reportGames(list)) {
    const accuracy = item.review && typeof item.review === 'object' ? accuracyValue(item.review.accuracy) : null;
    const mine = reportPositive(item.rating, null);
    const theirs = reportPositive(item.oppRating, null);
    if (accuracy === null || mine === null || theirs === null) continue;
    const diff = theirs - mine;
    const index = RIVAL_BANDS.findIndex((band) => diff >= band.from && diff <= band.to);
    if (index < 0) continue;
    totals[index].games += 1;
    totals[index].sum += accuracy;
    games += 1;
    if (index === 0) strongerSum += accuracy;
    else {
      restGames += 1;
      restSum += accuracy;
    }
  }
  const rows = totals.map((row) => ({
    key: row.key,
    label: row.label,
    games: row.games,
    accuracy: row.games ? Math.round((row.sum / row.games) * 10) / 10 : null
  }));
  const stronger = rows[0];
  const even = rows[1];
  const weaker = rows[2];
  const gap = stronger.games && restGames
    ? Math.round((strongerSum / stronger.games - restSum / restGames) * 10) / 10
    : null;
  const best = rows.filter((row) => row.games > 0)
    .sort((a, b) => b.accuracy - a.accuracy || b.games - a.games
      || RIVAL_BANDS.findIndex((band) => band.key === a.key) - RIVAL_BANDS.findIndex((band) => band.key === b.key))[0] || null;
  const signed = (value) => `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
  const label = gap !== null
    ? `${signed(gap)} vs stronger`
    : stronger.games
      ? `stronger ${stronger.accuracy}%`
      : best ? `${best.label} ${best.accuracy}%` : 'no rated reviews';
  const parts = rows.map((row) => (row.games
    ? `${row.accuracy}% vs ${row.label} (${row.games} game${row.games === 1 ? '' : 's'})`
    : `no ${row.label} rival`));
  const restAccuracy = restGames ? Math.round((restSum / restGames) * 10) / 10 : null;
  const detail = !games
    ? 'Finish a reviewed game with both ratings to see accuracy by rival strength.'
    : `Mean accuracy: ${parts.join(', ')}.`
      + (gap === null
        ? ' Play both a stronger rival and another rated rival to compare.'
        : gap === 0
          ? ' Accuracy is the same against stronger rivals as against the rest.'
          : ` Against the rest: ${restAccuracy}%, so accuracy is ${Math.abs(gap)} points ${gap > 0 ? 'higher' : 'lower'} against stronger rivals.`);
  return { games, rows, stronger, even, weaker, gap, restAccuracy, best, label, detail };
}

// Move quality across the reviewed games in the filter: every review stores
// its own clean, good, inaccuracy, mistake and blunder counts, so the archive
// only adds them up. A review with no graded move is not a sample.
const QUALITY_BANDS = [
  { key: 'clean', label: 'Clean' },
  { key: 'good', label: 'Good' },
  { key: 'inaccuracy', label: 'Inaccuracy' },
  { key: 'mistake', label: 'Mistake' },
  { key: 'blunder', label: 'Blunder' }
];

function reportMoveQuality(list) {
  const totals = { clean: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 };
  let games = 0;
  for (const item of reportGames(list)) {
    const review = item.review && typeof item.review === 'object' ? item.review : null;
    if (!review) continue;
    const clean = reportCount(review.clean) ?? 0;
    const good = reportCount(review.good) ?? 0;
    const inaccuracy = reportCount(review.inaccuracy) ?? 0;
    const mistake = reportCount(review.mistake) ?? 0;
    const blunder = reportCount(review.blunder) ?? 0;
    const graded = clean + good + inaccuracy + mistake + blunder;
    if (graded <= 0) continue;
    games += 1;
    totals.clean += clean;
    totals.good += good;
    totals.inaccuracy += inaccuracy;
    totals.mistake += mistake;
    totals.blunder += blunder;
  }
  const moves = QUALITY_BANDS.reduce((total, band) => total + totals[band.key], 0);
  const rows = QUALITY_BANDS.map((band) => ({
    key: band.key,
    label: band.label,
    moves: totals[band.key],
    share: moves ? Math.round((totals[band.key] / moves) * 100) : 0
  }));
  const errors = totals.inaccuracy + totals.mistake + totals.blunder;
  const errorShare = moves ? Math.round((errors / moves) * 100) : 0;
  const top = rows.filter((row) => row.key !== 'clean' && row.key !== 'good' && row.moves > 0)
    .sort((a, b) => b.moves - a.moves
      || QUALITY_BANDS.findIndex((band) => band.key === a.key) - QUALITY_BANDS.findIndex((band) => band.key === b.key))[0] || null;
  const label = moves ? `${rows[0].share}% clean` : 'no graded moves';
  const detail = moves
    ? `${moves} graded move${moves === 1 ? '' : 's'} over ${games} reviewed game${games === 1 ? '' : 's'}: ${rows[0].share}% clean, ${errorShare}% errors (${totals.inaccuracy} inaccurac${totals.inaccuracy === 1 ? 'y' : 'ies'}, ${totals.mistake} mistake${totals.mistake === 1 ? '' : 's'}, ${totals.blunder} blunder${totals.blunder === 1 ? '' : 's'}).`
    : 'Finish a reviewed game with graded moves to see your move quality.';
  return {
    games, moves, rows,
    clean: totals.clean, good: totals.good, inaccuracy: totals.inaccuracy, mistake: totals.mistake, blunder: totals.blunder,
    errors, errorShare, top, label, detail
  };
}

// Worst moves: the costliest move of your own side in each reviewed game.
// `worst` on the review covers both sides, so it counts only when its side is
// the side you played; when the rival made the worst move, the costliest
// flagged row of your side is the fallback. A game with no stored colour has
// no side to blame and stays out instead of guessing.
const WORST_MOVE_LIST = 5;

function worstMoveText(row) {
  if (!row) return '';
  const san = row.san || '–';
  return row.ply > 0 ? `${moveNumberLabel(row.ply, row.side)} ${san}` : san;
}

function worstLossText(loss) {
  return loss > 0 ? `-${loss} cp` : '0 cp';
}

function reportWorstMoves(list, limit = WORST_MOVE_LIST) {
  const rows = [];
  for (const item of reportGames(list)) {
    const mine = item.color === 'white' ? 'w' : item.color === 'black' ? 'b' : '';
    const review = item.review && typeof item.review === 'object' && !Array.isArray(item.review) ? item.review : null;
    if (!mine || !review) continue;
    let pick = null;
    const stored = review.worst && typeof review.worst === 'object' && !Array.isArray(review.worst) ? review.worst : null;
    if (stored && stored.side === mine) {
      const loss = reportCount(stored.loss);
      if (loss !== null) {
        pick = {
          ply: reportPositive(stored.ply, 0),
          side: mine,
          san: reportLabel(stored.san, '', 12),
          loss,
          label: reportLabel(stored.label, 'move', 12)
        };
      }
    }
    if (!pick && Array.isArray(review.flagged)) {
      for (const row of review.flagged) {
        if (!row || typeof row !== 'object' || Array.isArray(row) || row.side !== mine) continue;
        const loss = reportCount(row.loss);
        if (loss === null) continue;
        const ply = reportPositive(row.ply, 0);
        if (!pick || loss > pick.loss || (loss === pick.loss && ply < pick.ply)) {
          pick = {
            ply,
            side: mine,
            san: reportLabel(row.san, '', 12),
            loss,
            label: ['inaccuracy', 'mistake', 'blunder'].includes(row.label) ? row.label : 'error'
          };
        }
      }
    }
    if (!pick) continue;
    rows.push({
      at: reportPositive(item.at, 0),
      result: item.result,
      opening: reportLabel(item.opening, 'unknown', 24),
      ...pick
    });
  }
  const games = rows.length;
  const sum = rows.reduce((total, row) => total + row.loss, 0);
  const avgLoss = games ? Math.round(sum / games) : null;
  const over100 = rows.filter((row) => row.loss > 100).length;
  const cleanWorst = rows.filter((row) => row.loss <= 25).length;
  let top = null;
  let topAt = 0;
  let last = null;
  for (const row of rows) {
    if (!top || row.loss > top.loss || (row.loss === top.loss && row.at > topAt)) {
      top = row;
      topAt = row.at;
    }
    if (!last || row.at >= last.at) last = row;
  }
  const cap = Number.isFinite(Number(limit)) ? Math.max(1, Math.trunc(Number(limit))) : WORST_MOVE_LIST;
  const sorted = rows.slice().sort((a, b) => b.loss - a.loss || b.at - a.at || a.ply - b.ply);
  const label = games ? `avg ${worstLossText(avgLoss)}` : 'no reviewed moves';
  const detail = games
    ? `${games} reviewed game${games === 1 ? '' : 's'}: the worst move of your side averages ${avgLoss} cp, ${over100} over 100 cp and ${cleanWorst} still clean or good. Costliest: ${worstMoveText(top)} · ${worstLossText(top.loss)}.`
    : 'Finish a reviewed game with a graded move to see your worst moves.';
  return {
    games,
    avgLoss,
    over100,
    cleanWorst,
    top,
    last,
    rows: sorted.slice(0, cap),
    label,
    detail
  };
}

// Eval swings: the biggest single eval drop on your own moves in each
// reviewed game, read from the stored eval curve. `before` and `after` are
// White's centipawns, so the sign flips for a black game; the deepest hole is
// the lowest point the curve reached for your side. A game with no colour or
// no curve is not a sample.
const SWING_BIG_CP = 300;
const SWING_CALM_CP = 100;

function reportSwings(list) {
  const rows = [];
  for (const item of reportGames(list)) {
    const mine = item.color === 'white' ? 'w' : item.color === 'black' ? 'b' : '';
    const review = item.review && typeof item.review === 'object' && !Array.isArray(item.review) ? item.review : null;
    if (!mine || !review || !Array.isArray(review.curve)) continue;
    const sign = mine === 'b' ? -1 : 1;
    let biggest = null;
    let low = null;
    for (const row of review.curve) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
      const before = reportNumberOrNull(row.before);
      const after = reportNumberOrNull(row.after);
      if (before === null || after === null) continue;
      const b = Math.max(-1000, Math.min(1000, Math.round(before)));
      const a = Math.max(-1000, Math.min(1000, Math.round(after)));
      const side = row.side === 'b' ? 'b' : 'w';
      const ply = reportPositive(row.ply, 0);
      const san = reportLabel(row.san, '', 12);
      for (const value of [b, a]) {
        const cp = value * sign;
        if (!low || cp < low.cp) low = { cp, ply, side, san };
      }
      if (side !== mine) continue;
      const stored = reportCount(row.loss);
      const loss = stored !== null ? stored : Math.abs(a - b);
      if (!biggest || loss > biggest.loss || (loss === biggest.loss && ply < biggest.ply)) {
        biggest = { ply, side, san, loss };
      }
    }
    if (!biggest) continue;
    rows.push({
      at: reportPositive(item.at, 0),
      result: item.result,
      opening: reportLabel(item.opening, 'unknown', 24),
      biggest,
      low
    });
  }
  const games = rows.length;
  const sum = rows.reduce((total, row) => total + row.biggest.loss, 0);
  const avgSwing = games ? Math.round(sum / games) : null;
  const over300 = rows.filter((row) => row.biggest.loss >= SWING_BIG_CP).length;
  const calm = rows.filter((row) => row.biggest.loss < SWING_CALM_CP).length;
  let top = null;
  let topAt = 0;
  let deepest = null;
  let deepAt = 0;
  for (const row of rows) {
    const swing = { at: row.at, result: row.result, opening: row.opening, ...row.biggest };
    if (!top || swing.loss > top.loss || (swing.loss === top.loss && row.at > topAt)) {
      top = swing;
      topAt = row.at;
    }
    if (row.low) {
      const hole = { at: row.at, result: row.result, opening: row.opening, ...row.low };
      if (!deepest || hole.cp < deepest.cp || (hole.cp === deepest.cp && row.at > deepAt)) {
        deepest = hole;
        deepAt = row.at;
      }
    }
  }
  const label = games ? `avg ${avgSwing} cp swing` : 'no eval curves';
  const detail = games
    ? `${games} reviewed game${games === 1 ? '' : 's'} with an eval curve: your biggest swing averages ${avgSwing} cp, ${over300} at ${SWING_BIG_CP} cp or more, ${calm} calm under ${SWING_CALM_CP} cp.`
      + (deepest ? ` Deepest hole: ${leadText(deepest.cp)} (${deepest.result}).` : '')
    : 'Finish a reviewed game with an eval curve to see your swings.';
  return { games, avgSwing, over300, calm, top, deepest, label, detail };
}

// Stamina: accuracy by game length, with the same three bands as the Length
// card (under 20, 20-39 and 40+ full moves). A game needs a positive move
// count and a real 0..100 accuracy; the gap compares long games with short
// ones and needs a sample in both.
function reportStamina(list) {
  const totals = LENGTH_BANDS.map((band) => ({ key: band.key, label: band.label, games: 0, sum: 0 }));
  let games = 0;
  for (const item of reportGames(list)) {
    const plies = Number(item.moves);
    const accuracy = item.review && typeof item.review === 'object' && !Array.isArray(item.review)
      ? accuracyValue(item.review.accuracy)
      : null;
    if (!Number.isFinite(plies) || plies <= 0 || accuracy === null) continue;
    const moves = Math.ceil(plies / 2);
    const index = moves <= LENGTH_BANDS[0].max ? 0 : moves <= LENGTH_BANDS[1].max ? 1 : 2;
    totals[index].games += 1;
    totals[index].sum += accuracy;
    games += 1;
  }
  const rows = totals.map((row) => ({
    key: row.key,
    label: row.label,
    games: row.games,
    accuracy: row.games ? Math.round((row.sum / row.games) * 10) / 10 : null
  }));
  const short = rows[0];
  const mid = rows[1];
  const long = rows[2];
  const gap = long.games && short.games ? Math.round((long.accuracy - short.accuracy) * 10) / 10 : null;
  const best = rows.filter((row) => row.games > 0)
    .sort((a, b) => b.accuracy - a.accuracy || b.games - a.games
      || LENGTH_BANDS.findIndex((band) => band.key === a.key) - LENGTH_BANDS.findIndex((band) => band.key === b.key))[0] || null;
  const signed = (value) => `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
  const label = gap !== null
    ? `long ${signed(gap)} vs short`
    : best ? `${best.label} ${best.accuracy}%` : 'no reviewed games';
  const parts = rows.map((row) => (row.games
    ? `${row.accuracy}% in ${row.label} moves (${row.games} game${row.games === 1 ? '' : 's'})`
    : `no ${row.label} games`));
  const detail = !games
    ? 'Finish a reviewed game with a move count and an accuracy to compare short and long games.'
    : `Mean accuracy: ${parts.join(', ')}.`
      + (gap === null
        ? ' Play both a short game and a long game to compare.'
        : gap === 0
          ? ' Accuracy is the same in long games as in short games.'
          : ` Accuracy in long games is ${Math.abs(gap)} points ${gap > 0 ? 'higher' : 'lower'} than in short games.`);
  return { games, rows, short, mid, long, gap, best, label, detail };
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
  const accuracy = pick((item) => (item.review && typeof item.review === 'object' ? accuracyValue(item.review.accuracy) : null));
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

// Tricky moves: our good move (clean, good or inaccuracy) that the opponent
// answered with a blunder. The review keeps the count and the best trap of
// every game; a review stored before this read existed is not a sample. The
// best trap is the one where the opponent lost the most; a tie goes to the
// newer game.
function reportTricky(list) {
  let games = 0;
  let withTrap = 0;
  let moves = 0;
  let best = null;
  let bestAt = 0;
  for (const item of reportGames(list)) {
    const t = item.review && item.review.tricky;
    if (!t || typeof t !== 'object') continue;
    const count = reportCount(t.count);
    if (count === null) continue;
    games += 1;
    moves += count;
    if (count > 0) withTrap += 1;
    const b = t.best;
    if (!b || typeof b !== 'object') continue;
    const oppLoss = reportCount(b.oppLoss);
    const san = reportLabel(b.san, '', 12);
    if (oppLoss === null || !san) continue;
    const at = reportPositive(item.at, 0);
    if (!best || oppLoss > best.oppLoss || (oppLoss === best.oppLoss && at > bestAt)) {
      best = {
        ply: reportPositive(b.ply, 0),
        side: b.side === 'b' ? 'b' : 'w',
        san,
        oppLoss,
        opening: reportLabel(item.opening, 'unknown', 24)
      };
      bestAt = at;
    }
  }
  const label = moves ? `${moves} tricky · ${withTrap} game${withTrap === 1 ? '' : 's'}` : 'no tricky move yet';
  const detail = moves
    ? `You tricked the opponent ${moves} time${moves === 1 ? '' : 's'} in ${withTrap} of ${games} reviewed game${games === 1 ? '' : 's'}.`
    : (games ? 'No good move was answered with a blunder yet.' : 'Finish a reviewed game to see moves that tricked the opponent.');
  return { games, withTrap, moves, best, label, detail };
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

// First mistake: when the first flagged error of each reviewed game lands.
// The flagged rows are our own marked errors; a row without a ply is skipped,
// and a review with no flagged list (an older review) is not a sample. A clean
// game has no first error and stays out of the average.
const FIRST_MISTAKE_EARLY_MOVE = 10;

function reportFirstMistake(list) {
  const games = reportGames(list).filter((item) => item.review && typeof item.review === 'object');
  let count = 0;
  let sumMove = 0;
  let blunderGames = 0;
  let sumBlunder = 0;
  const early = { games: 0, wins: 0, draws: 0, losses: 0, score: 0 };
  const late = { games: 0, wins: 0, draws: 0, losses: 0, score: 0 };
  let latest = null;
  let latestAt = 0;
  const addResult = (bucket, result) => {
    bucket.games += 1;
    if (result === 'win') bucket.wins += 1;
    else if (result === 'draw') bucket.draws += 1;
    else bucket.losses += 1;
  };
  for (const item of games) {
    const flagged = Array.isArray(item.review.flagged) ? item.review.flagged : null;
    if (!flagged) continue;
    let first = null;
    let firstBlunder = null;
    for (const row of flagged) {
      if (!row || typeof row !== 'object') continue;
      const ply = reportPositive(row.ply, 0);
      if (!ply) continue;
      const label = ['inaccuracy', 'mistake', 'blunder'].includes(row.label) ? row.label : 'error';
      const clean = {
        ply,
        move: Math.ceil(ply / 2),
        san: reportLabel(row.san, '', 12),
        label,
        loss: reportCount(row.loss) ?? 0
      };
      if (!first || clean.ply < first.ply) first = clean;
      if (label === 'blunder' && (!firstBlunder || clean.ply < firstBlunder.ply)) firstBlunder = clean;
    }
    if (!first) continue;
    count += 1;
    sumMove += first.move;
    addResult(first.move <= FIRST_MISTAKE_EARLY_MOVE ? early : late, item.result);
    if (firstBlunder) {
      blunderGames += 1;
      sumBlunder += firstBlunder.move;
    }
    const at = reportPositive(item.at, 0);
    if (!latest || first.move > latest.move || (first.move === latest.move && at > latestAt)) {
      latest = {
        move: first.move,
        ply: first.ply,
        san: first.san,
        label: first.label,
        loss: first.loss,
        result: item.result,
        opening: reportLabel(item.opening, 'unknown', 24)
      };
      latestAt = at;
    }
  }
  const avgMove = count ? Math.round((sumMove / count) * 10) / 10 : null;
  const avgBlunder = blunderGames ? Math.round((sumBlunder / blunderGames) * 10) / 10 : null;
  const scoreOf = (bucket) => {
    bucket.score = bucket.games ? Math.round(((bucket.wins + bucket.draws * 0.5) / bucket.games) * 100) : 0;
  };
  scoreOf(early);
  scoreOf(late);
  const label = count ? `${count} game${count === 1 ? '' : 's'} · avg move ${avgMove}` : 'from your reviews';
  const detail = count
    ? `First error lands on move ${avgMove} on average over ${count} reviewed game${count === 1 ? '' : 's'}. Early (move ${FIRST_MISTAKE_EARLY_MOVE} or sooner): ${early.games} game${early.games === 1 ? '' : 's'} (${early.score}% score). Late: ${late.games} game${late.games === 1 ? '' : 's'} (${late.score}% score).`
      + (blunderGames ? ` First blunder: avg move ${avgBlunder} over ${blunderGames} game${blunderGames === 1 ? '' : 's'}.` : ' No blunder yet.')
    : 'Finish a reviewed game with a flagged move to see when the first mistake lands.';
  return { games: count, avgMove, blunderGames, avgBlunder, early, late, latest, label, detail };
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
    const accuracy = accuracyValue(review.accuracy);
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
      accuracyValue(review.accuracy) ?? '',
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
    const accuracy = accuracyValue(review.accuracy);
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

// Book exit: where each stored opening line leaves the offline book, and what
// leaving costs. Every game with a stored line is walked through openingTrack;
// plies played inside the book are counted, deep games (six or more plies in
// book) are compared with early exits, and the openings that leave the book
// most are ranked. A game with no stored line stays out instead of reading as
// an early exit.
const BOOK_EXIT_PLIES = 6;
const BOOK_EXIT_ROWS = 5;

function reportBookExit(list) {
  const byOpening = new Map();
  let games = 0;
  let inBookSum = 0;
  let leftGames = 0;
  let exitSum = 0;
  const deep = { games: 0, wins: 0, draws: 0, losses: 0 };
  const early = { games: 0, wins: 0, draws: 0, losses: 0 };
  let earliest = null;
  let last = null;
  for (const item of reportGames(list)) {
    const line = reportLine(item.line);
    if (!line) continue;
    const track = openingTrack(line);
    if (!track.plies) continue;
    games += 1;
    const inBook = track.book ? line.length : Math.max(0, track.leftAt - 1);
    inBookSum += inBook;
    const left = !track.book && track.leftAt > 0;
    const opening = track.name === 'unknown' ? reportLabel(item.opening, 'unknown', 24) : track.name;
    // A game that stayed in book but ended before six plies is a short game,
    // not an early exit: it stays out of both buckets instead of reading as one.
    const bucket = inBook >= BOOK_EXIT_PLIES ? deep : (left ? early : null);
    if (bucket) {
      bucket.games += 1;
      if (item.result === 'win') bucket.wins += 1;
      else if (item.result === 'draw') bucket.draws += 1;
      else bucket.losses += 1;
    }
    let row = byOpening.get(opening);
    if (!row) {
      row = { opening, left: 0, exitSum: 0, wins: 0, draws: 0, losses: 0 };
      byOpening.set(opening, row);
    }
    if (!left) continue;
    leftGames += 1;
    exitSum += track.leftAt;
    row.left += 1;
    row.exitSum += track.leftAt;
    if (item.result === 'win') row.wins += 1;
    else if (item.result === 'draw') row.draws += 1;
    else row.losses += 1;
    const at = reportPositive(item.at, 0);
    const ply = track.leftAt;
    const san = line[ply - 1] || '';
    const book = openingBookNext(line.slice(0, ply - 1));
    if (!earliest || ply < earliest.ply) {
      earliest = { opening, ply, san, at };
    }
    if (!last || at >= last.at) last = { opening, ply, san, book, at };
  }
  const pct = (bucket) => (bucket.games ? Math.round(((bucket.wins + bucket.draws * 0.5) / bucket.games) * 100) : null);
  const deepScore = pct(deep);
  const earlyScore = pct(early);
  const avgInBook = games ? Math.round((inBookSum / games) * 10) / 10 : null;
  const avgExit = leftGames ? Math.round(exitSum / leftGames) : null;
  const rows = [...byOpening.values()]
    .filter((row) => row.left > 0)
    .map((row) => ({
      opening: row.opening,
      left: row.left,
      avgExit: Math.round(row.exitSum / row.left),
      score: Math.round(((row.wins + row.draws * 0.5) / row.left) * 100)
    }))
    .sort((a, b) => b.left - a.left || a.avgExit - b.avgExit || a.opening.localeCompare(b.opening))
    .slice(0, BOOK_EXIT_ROWS);
  const label = games ? `${games} game${games === 1 ? '' : 's'} · avg ${avgInBook} plies in book` : 'no opening lines yet';
  const detail = games
    ? `Stayed ${BOOK_EXIT_PLIES}+ plies in book: ${deep.games} game${deep.games === 1 ? '' : 's'}${deepScore === null ? '' : ` (${deepScore}% score)`}. Left early: ${early.games} game${early.games === 1 ? '' : 's'}${earlyScore === null ? '' : ` (${earlyScore}% score)`}.${earliest ? ` Earliest exit: ${earliest.opening} at ply ${earliest.ply}.` : ''}`
    : 'Finish a game with a stored opening line to see where you leave the book.';
  return {
    games,
    avgInBook,
    leftGames,
    avgExit,
    deep: { games: deep.games, score: deepScore },
    early: { games: early.games, score: earlyScore },
    earliest: earliest ? { opening: earliest.opening, ply: earliest.ply, san: earliest.san } : null,
    last: last ? { opening: last.opening, ply: last.ply, san: last.san, book: last.book } : null,
    rows,
    label,
    detail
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
    const accuracy = item.review && typeof item.review === 'object' ? accuracyValue(item.review.accuracy) : null;
    if (accuracy !== null) {
      if (!acc.has(cls)) acc.set(cls, []);
      acc.get(cls).push(accuracy);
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
    const accuracy = item.review && typeof item.review === 'object' ? accuracyValue(item.review.accuracy) : null;
    if (accuracy !== null && (bestAccuracy === null || accuracy > bestAccuracy.accuracy)) {
      bestAccuracy = { accuracy, opening: reportLabel(item.opening, 'unknown', 24), result: item.result };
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
    accuracy_edge: clean(reportAccuracyEdge(games)),
    accuracy_by_result: clean(reportAccuracyByResult(games)),
    composure: clean(reportComposure(games)),
    move_quality: clean(reportMoveQuality(games)),
    worst_moves: clean(reportWorstMoves(games)),
    swings: clean(reportSwings(games)),
    stamina: clean(reportStamina(games)),
    first_mistake: clean(reportFirstMistake(games)),
    tricky: clean(reportTricky(games)),
    mistake_squares: clean(reportMistakeSquares(games)),
    move_bands: clean(reportMoveBands(games)),
    book_exit: clean(reportBookExit(games)),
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
      accuracy: accuracyValue(item.review ? item.review.accuracy : null),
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
