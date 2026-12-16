'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFragments } = require('./helpers');

const api = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '65-afk.js'],
  `{ pickRematchButton, nextGameDelay, sessionLimit, parseGameResult, resultCounts, resultReadDecision, RESULT_READ_TRIES, resumeSession, rematchCooldownMs, REMATCH_RETRY_MS, REMATCH_COOLDOWNS, Chess, CONFIG }`
);

test('the session cap is a hard stop, not a rollover', () => {
  const byGames = api.sessionLimit({ startedAt: 0, games: 15, now: 1, maxGames: 15 });
  assert.equal(byGames.stop, true);
  assert.equal(byGames.rollover, false);
  assert.match(byGames.reason, /15 games/);
  const byTime = api.sessionLimit({ startedAt: 0, games: 3, now: 3 * 60 * 60 * 1000, maxMs: 3 * 60 * 60 * 1000 });
  assert.equal(byTime.stop, true);
  assert.match(byTime.reason, /3h/);
});

test('below the cap the session keeps playing', () => {
  const r = api.sessionLimit({ startedAt: 0, games: 14, now: 1000, maxGames: 15, maxMs: 3 * 60 * 60 * 1000 });
  assert.equal(r.stop, false);
  assert.equal(r.rollover, false);
  assert.equal(r.reason, '');
});

test('the config ships with always auto on', () => {
  assert.equal(api.CONFIG.alwaysAuto, true);
});

test('the shipped defaults never stop on their own', () => {
  assert.equal(api.CONFIG.sessionMaxGames, 0, 'no game cap unless the user arms one');
  assert.equal(api.CONFIG.sessionMaxMs, 0, 'no time cap either');
  assert.equal(api.CONFIG.pauseWhenHidden, false, 'a hidden tab keeps playing');
  assert.equal(api.CONFIG.afkKeepAlive, true, 'and the keep-alive is armed');
  const limit = api.sessionLimit({
    startedAt: 0,
    games: 500,
    now: 48 * 60 * 60 * 1000,
    maxGames: api.CONFIG.sessionMaxGames,
    maxMs: api.CONFIG.sessionMaxMs
  });
  assert.equal(limit.stop, false, '500 games and two days later, still playing');
});

test('a session with no cap still resumes after a reload', () => {
  const now = 1_700_000_000_000;
  const r = api.resumeSession({ startedAt: now - 40 * 60 * 1000, games: 6 }, now, 0);
  assert.equal(r.resumed, true);
  assert.equal(r.games, 6, 'the score came back');
});

test('the rematch cooldown backs off instead of hammering the table', () => {
  const base = api.rematchCooldownMs(0);
  assert.ok(base >= api.REMATCH_RETRY_MS, 'never faster than one retry round');
  assert.ok(base <= 60000, 'and never long enough to sit idle for a minute');
  let previous = 0;
  for (let round = 0; round < 10; round++) {
    const wait = api.rematchCooldownMs(round);
    assert.ok(wait >= previous, `the ladder went backwards at round ${round}`);
    previous = wait;
  }
  const last = api.REMATCH_COOLDOWNS[api.REMATCH_COOLDOWNS.length - 1];
  assert.equal(api.rematchCooldownMs(999), last, 'the last rung holds');
  assert.equal(api.rematchCooldownMs(-3), base, 'junk rounds use the base');
  assert.equal(api.rematchCooldownMs('x'), base);
});

test('auto next picks the new game, not the rematch, when both are offered', () => {
  const index = api.pickRematchButton([
    { text: 'New 5 min' },
    { text: 'Rematch' },
    { text: 'Game Review' }
  ]);
  assert.equal(index, 0);
  const none = api.pickRematchButton([{ text: 'Rematch' }, { text: 'Game Review' }]);
  assert.equal(none, -1, 'a lone rematch is never pressed by default');
});

test('a disabled rematch is skipped, not pressed', () => {
  const index = api.pickRematchButton([
    { text: 'Rematch', disabled: true },
    { text: 'New 5 min' }
  ]);
  assert.equal(index, 1);
  const ignored = api.pickRematchButton([{ text: 'New 5 min' }, { text: 'Rematch' }], [], true);
  assert.equal(ignored, 0, 'there is no rematch-first mode left to switch on');
});

test('the shortest new game is preferred over the longest', () => {
  const index = api.pickRematchButton([
    { text: 'New 30 min' },
    { text: 'New 3 min' },
    { text: 'New 10 min' }
  ]);
  assert.equal(index, 1);
});

test('unrelated buttons are never chosen', () => {
  assert.equal(api.pickRematchButton([{ text: 'Game Review' }, { text: 'Share' }]), -1);
  assert.equal(api.pickRematchButton([]), -1);
  assert.equal(api.pickRematchButton(null), -1);
});

test('button text is matched regardless of case and extra spaces', () => {
  const index = api.pickRematchButton([{ text: '  NEW 5 MIN  ' }]);
  assert.equal(index, 0);
  assert.equal(api.pickRematchButton([{ text: '  REMATCH  ' }], [], true), -1, 'rematch is never chosen');
});

test('a declined next game moves on to the next button the site offers', () => {
  const candidates = [{ text: 'Rematch' }, { text: 'New 3 min' }, { text: 'Game Review' }, { text: 'New 5 min' }];
  assert.equal(api.pickRematchButton(candidates), 3, 'the first attempt is the shortest new game');
  assert.equal(api.pickRematchButton(candidates, ['new 5 min']), 1, 'the second is the next new game');
  assert.equal(api.pickRematchButton(candidates, ['  NEW 5 MIN ']), 1, 'the skip is normalised');
  assert.equal(api.pickRematchButton(candidates, ['new 5 min', 'new 3 min']), -1, 'nothing left to press');
  assert.equal(api.pickRematchButton(candidates, null), 3, 'no skip list picks the shortest new game');
  assert.equal(api.pickRematchButton(candidates, [], true), 3, 'a stray flag cannot bring rematch back');
  assert.equal(api.REMATCH_PRIORITY, undefined, 'no rematch priority list ships');
  assert.equal(api.CONFIG.preferRematch, undefined, 'no rematch preference ships');
});

test('the retry pause gives the opponent time to answer without idling', () => {
  assert.ok(api.REMATCH_RETRY_MS >= 5000, 'not so short that a human answer is missed');
  assert.ok(api.REMATCH_RETRY_MS <= 30000, 'not so long that an empty session sits there');
});

test('the next-game delay stays inside the configured windows', () => {
  const cfg = { newGameDelayMs: [1700, 4200], newGameLongMs: [5000, 9500], newGameLongChance: 0.12 };
  let long = 0;
  for (let i = 0; i < 2000; i++) {
    const ms = api.nextGameDelay(cfg);
    assert.ok(ms >= 1700 && ms <= 9500, `out of range: ${ms}`);
    const isShort = ms <= 4200;
    const isLong = ms >= 5000;
    assert.ok(isShort || isLong, `landed between windows: ${ms}`);
    if (isLong) long++;
  }
  const share = long / 2000;
  assert.ok(share > 0.05 && share < 0.2, `long-pause share off: ${share}`);
});

test('a hostile config falls back to the defaults instead of throwing', () => {
  const ms = api.nextGameDelay({ newGameDelayMs: 'nope', newGameLongMs: null, newGameLongChance: 'x' });
  assert.ok(Number.isFinite(ms) && ms > 0);
});

test('a delay pair of junk values still gives a real pause', () => {
  // Both entries are present, so the old length check accepted them and the
  // arithmetic produced NaN. setTimeout(NaN) fires immediately, which turns a
  // corrupt setting into a rematch loop.
  const ms = api.nextGameDelay(
    { newGameDelayMs: ['x', 'y'], newGameLongMs: [null, null], newGameLongChance: 0 },
    () => 0
  );
  assert.equal(ms, 1700, 'the short default window is the fallback');
});

test('a delay pair of blanks or booleans is not a delay window', () => {
  // Number('') is 0 and Number(true) is 1: both passed a bare finite check and
  // made setTimeout fire almost at once, the same corrupt-setting loop.
  for (const pair of [['', true], [false, false], ['  ', '2']]) {
    const ms = api.nextGameDelay(
      { newGameDelayMs: pair, newGameLongMs: [null, null], newGameLongChance: 0 },
      () => 0.5
    );
    assert.equal(ms, 2950, `pair ${JSON.stringify(pair)} falls back to the default window`);
  }
});

test('a stored delay is held inside a livable range', () => {
  const base = { newGameLongMs: [5000, 9500], newGameLongChance: 0 };
  assert.equal(api.nextGameDelay({ ...base, newGameDelayMs: [0, 0] }, () => 0.5), 250,
    'zero would turn the timer into a rematch loop');
  assert.equal(api.nextGameDelay({ ...base, newGameDelayMs: [1e12, 1e12] }, () => 0.5), 600000,
    'an absurd pair must not stall the session for days');
});

test('a session stops on games even if the clock has not moved', () => {
  const limit = api.sessionLimit({ startedAt: 1000, games: 15, now: 5000, maxGames: 15, maxMs: 3600000 });
  assert.equal(limit.stop, true);
  assert.match(limit.reason, /15 games/);
});

test('a session stops on wall-clock even with games left', () => {
  const limit = api.sessionLimit({ startedAt: 0, games: 2, now: 7200000, maxGames: 15, maxMs: 7200000 });
  assert.equal(limit.stop, true);
  assert.match(limit.reason, /2h/);
});

test('a session keeps going while both caps have room', () => {
  const limit = api.sessionLimit({ startedAt: 1000, games: 3, now: 2000, maxGames: 15, maxMs: 3600000 });
  assert.equal(limit.stop, false);
  assert.equal(limit.reason, '');
});

test('a zero or missing cap disables that half and never divides by zero', () => {
  assert.equal(api.sessionLimit({ startedAt: 0, games: 999, now: 0, maxGames: 0, maxMs: 0 }).stop, false);
  assert.equal(api.sessionLimit({}).stop, false);
  assert.equal(api.sessionLimit({ games: NaN, now: NaN, maxGames: Infinity, maxMs: NaN }).stop, false);
});
test('the dialog names the winner, so the account name decides the result', () => {
  assert.equal(api.parseGameResult('tester won', 'tester'), 'win');
  assert.equal(api.parseGameResult('tester won by resignation', 'tester'), 'win');
  assert.equal(api.parseGameResult('tester won', 'someoneelse'), 'loss');
  assert.equal(api.parseGameResult('  TESTER  WON  ', 'Tester'), 'win');
  // The modal's textContent glues the header to the Rematch button.
  assert.equal(api.parseGameResult('tester wonRematch', 'tester'), 'win');
  assert.equal(api.parseGameResult('tester wonNewGame', 'someoneelse'), 'loss');
});

test('draws never depend on a name', () => {
  assert.equal(api.parseGameResult('Draw', 'tester'), 'draw');
  assert.equal(api.parseGameResult('Draw by agreement', ''), 'draw');
  assert.equal(api.parseGameResult('Draw by stalemate', 'x'), 'draw');
});

test('a sentence that is not a result is null, not a guess', () => {
  assert.equal(api.parseGameResult('', 'tester'), null);
  assert.equal(api.parseGameResult('Game Review', 'tester'), null);
  assert.equal(api.parseGameResult('tester won', ''), null, 'no account name means no verdict');
  assert.equal(api.parseGameResult('Black Won', 'anonymous'), null, 'a signed-out tab has no side to score');
  assert.equal(api.parseGameResult('tester won', 'anonymous'), null, 'a signed-out tab has no verdict');
  assert.equal(api.parseGameResult('tester won', 'guest'), null, 'a guest has no side to score');
});

test('a session keeps its score across a reload and drops nonsense', () => {
  const now = 1_700_000_000_000;
  const same = api.resumeSession({ startedAt: now - 60_000, games: 4, results: { win: 3, loss: 1, draw: 0 } }, now, 3 * 3600e3);
  assert.equal(same.resumed, true);
  assert.deepEqual({ ...same.results }, { win: 3, loss: 1, draw: 0 });
  const junk = api.resumeSession({ startedAt: now - 60_000, games: 4, results: { win: -5, loss: 'x', draw: 2.7 } }, now, 3 * 3600e3);
  assert.deepEqual({ ...junk.results }, { win: 0, loss: 0, draw: 3 });
  const old = api.resumeSession({ startedAt: now - 40 * 3600e3, games: 4, results: { win: 3 } }, now, 3 * 3600e3);
  assert.equal(old.resumed, false);
  assert.deepEqual({ ...old.results }, { win: 0, loss: 0, draw: 0 });
});
test('both players are in the dialog, so the word attached to "won" decides', () => {
  const win = 'tester 1480 opponentx 1502 tester won Rematch';
  const loss = 'tester 1480 opponentx 1502 opponentx won Rematch';
  assert.equal(api.parseGameResult(win, 'tester'), 'win');
  // The account name is in this text too; only adjacency separates the two.
  assert.equal(api.parseGameResult(loss, 'tester'), 'loss');
  assert.equal(api.parseGameResult('tester 1480 opponentx 1502 opponentx won', 'someoneelse'), 'loss', 'a name that is not the winner is the side that lost');
  assert.equal(api.parseGameResult('tester 1480 opponentx 1502 opponentx won', ''), null, 'no account, no verdict');
});

test('a resignation, an abandonment and a timeout name a verdict too', () => {
  assert.equal(api.parseGameResult('opponentx resigned', 'tester'), 'win', 'the other side resigned');
  assert.equal(api.parseGameResult('tester resigned', 'tester'), 'loss', 'the account resigned');
  assert.equal(api.parseGameResult('tester 1480 opponentx 1502 opponentx resigned', 'tester'), 'win');
  assert.equal(api.parseGameResult('tester 1480 opponentx 1502 tester resigned', 'tester'), 'loss');
  assert.equal(api.parseGameResult('opponentx abandoned the game', 'tester'), 'win', 'abandoned by the opponent');
  assert.equal(api.parseGameResult('tester abandoned', 'tester'), 'loss', 'abandoned by the account');
  assert.equal(api.parseGameResult('opponentx timed out', 'tester'), 'win', 'the opponent flagged');
  assert.equal(api.parseGameResult('tester timed out', 'tester'), 'loss', 'the account flagged');
  assert.equal(api.parseGameResult('White resigned', 'anonymous', 'b'), 'win', 'a finished page names the colour');
  assert.equal(api.parseGameResult('Black abandoned', 'anonymous', 'b'), 'loss');
  assert.equal(api.parseGameResult('opponentx resigned', 'anonymous'), null, 'no name and no colour is no verdict');
  assert.equal(api.parseGameResult('tester won by resignation', 'tester'), 'win', 'won still wins');
  assert.equal(api.parseGameResult('tester lost by resignation', 'tester'), 'loss');
});

test('a dialog that outlives its game is not counted for the next one', () => {
  const base = { result: 'win', gamesPlayed: 7, resultGame: 0 };
  assert.equal(api.resultCounts({ ...base, ply: 24 }), true, 'a real finished game');
  assert.equal(api.resultCounts({ ...base, ply: 0 }), false, 'a fresh board under an old dialog');
  assert.equal(api.resultCounts({ ...base, ply: 1 }), false);
  assert.equal(api.resultCounts({ ...base, ply: null }), true, 'no move list: the dialog is all we have');
  assert.equal(api.resultCounts({ ...base, ply: null, placement: api.Chess.START_PLACEMENT }), false, 'a finished game is never at the start');
  assert.equal(api.resultCounts({ ...base, ply: null, placement: '8/8/8/8/8/8/8/K6k w - - 0 1' }), true, 'an endgame position counts');
  assert.equal(api.resultCounts({ ...base, ply: 24, resultGame: 7 }), false, 'the same game twice');
  assert.equal(api.resultCounts({ ...base, ply: 24, result: null }), false, 'no result, nothing to count');
  assert.equal(api.resultCounts({ ...base, ply: 24, gamesPlayed: 0 }), false, 'no game played');
});
test('a dialog that paints before its verdict is read again', () => {
  // The modal can be readable a few hundred milliseconds before the text that
  // names the winner. The old scan marked the game seen on the first look and
  // the result was never scored.
  assert.deepEqual(api.resultReadDecision(null, 0, false), { seen: false, score: false, retry: true });
  assert.deepEqual(api.resultReadDecision(null, api.RESULT_READ_TRIES - 1, false),
    { seen: false, score: false, retry: true });
  assert.deepEqual(api.resultReadDecision(null, api.RESULT_READ_TRIES, false),
    { seen: true, score: false, retry: false }, 'a dialog that never names a side lets AUTO move on');
  assert.deepEqual(api.resultReadDecision('win', 0, false), { seen: true, score: true, retry: false });
  assert.deepEqual(api.resultReadDecision('win', 0, true), { seen: true, score: false, retry: false });
  assert.deepEqual(api.resultReadDecision(null, 0, true), { seen: true, score: false, retry: false });
  assert.equal(api.resultReadDecision('loss', 0, false, 0).score, true, 'the limit never blocks a known result');
  assert.equal(api.resultReadDecision(null, 'x', false).retry, true, 'junk counters start at zero');
});

test('a finished game page names the colour, not the player', () => {
  // Real text from chess.com, /game/live/168072860134: White LeonLiur, Black
  // am3058, result 0-1, header "Black Won by checkmate".
  assert.equal(api.parseGameResult('Black Won by checkmate', '', 'b'), 'win');
  assert.equal(api.parseGameResult('Black Won by checkmate', '', 'w'), 'loss');
  assert.equal(api.parseGameResult('White Won by resignation', '', 'w'), 'win');
  assert.equal(api.parseGameResult('Black Won Game Review Remove Ads', '', 'b'), 'win');
  // A player whose name starts with b is not the colour Black.
  assert.equal(api.parseGameResult('bob won', 'alice', 'w'), 'loss');
  assert.equal(api.parseGameResult('Draw by agreement', '', 'w'), 'draw');
});
