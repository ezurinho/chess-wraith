// Round 138: the Scout card reads the rival's public games from the Chess.com
// public API: openings as white and black, the weakest line, recent form and
// the head-to-head against this account. The board reader finds the rival name
// in the player row; a missing name or a failed read stays honest.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { loadFragments } = require('./helpers');
const { bootSource, START } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const FRAGMENTS = [
  '10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '40-board.js',
  '45-overlay.js', '50-engine.js', '55-pace.js', '60-analysis.js', '62-report.js',
  '65-afk.js', '70-input.js', '80-panel.js', '90-boot.js'
];

const game = (white, black, moves, result) => ({
  rules: 'chess',
  pgn: `[White "${white}"] [Black "${black}"] [Result "${result}"]\n\n${moves} ${result}`
});

// Rival as white: e4 three times (two wins, one loss) and d4 once (a loss).
// Rival as black: c5 twice against 1.e4 (one win, one loss) and e5 once
// against 1.d4 (a draw). One game is against the signed-in account "Me".
const GAMES = [
  game('Rival', 'a', '1. e4 e5', '1-0'),
  game('Rival', 'b', '1. e4 c5', '1-0'),
  game('Rival', 'c', '1. d4 d5', '0-1'),
  game('a', 'Rival', '1. e4 c5', '0-1'),
  game('me', 'Rival', '1. e4 c5', '0-1'),
  game('Rival', 'd', '1. e4 e6', '1/2-1/2')
];

function harness(store, fetcher, account = 'me') {
  return loadFragments(
    ['10-config.js', '20-utils.js', '55-pace.js'],
    '{ scoutFromGames, scoutText, pgnResult, resultForSide, readScout, saveScout, scoutKey, syncScout, archiveGames, state }',
    {
      fetch: fetcher || (() => { throw new Error('unexpected fetch'); }),
      localStorage: {
        getItem: (key) => (store && store.has(key) ? store.get(key) : null),
        setItem: (key, value) => { if (store) store.set(key, String(value)); }
      },
      document: { querySelector: () => ({ textContent: account }) },
      window: {},
      refreshPanel: () => {},
      state: { scout: null, scoutPending: false, scoutError: '' }
    }
  );
}

function mount(html) {
  const dom = new JSDOM(`<!doctype html><body>${html}</body>`, { url: 'https://www.chess.com/play/online' });
  const { window } = dom;
  window.Element.prototype.getBoundingClientRect = function () {
    if (this.matches && this.matches('wc-chess-board, chess-board, .board')) {
      return { left: 0, top: 0, width: 800, height: 800, right: 800, bottom: 800, x: 0, y: 0 };
    }
    return { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0 };
  };
  const api = loadFragments(
    ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '40-board.js'],
    '{ readOpponentName, scanBoard }',
    {
      window,
      document: window.document,
      navigator: window.navigator,
      localStorage: window.localStorage,
      location: window.location,
      Element: window.Element,
      Node: window.Node,
      MutationObserver: window.MutationObserver,
      AbortSignal,
      getComputedStyle: window.getComputedStyle.bind(window)
    }
  );
  return { window, api, dom };
}

const BOARD_PIECES = START.map(([code, square]) => `<div class="piece ${code} square-${square}"></div>`).join('');

test('the scout reads the rival openings, score and weak spot', () => {
  const api = harness();
  const scout = api.scoutFromGames(GAMES, 'Rival', 'Me');
  assert.equal(scout.rival, 'rival');
  assert.equal(scout.games, 6);
  assert.equal(scout.wins, 4);
  assert.equal(scout.draws, 1);
  assert.equal(scout.losses, 1);
  assert.equal(scout.score, 75);
  assert.deepEqual(scout.white.top, { san: 'e4', games: 3, share: 75, score: 83 });
  assert.deepEqual(scout.white.moves.map((row) => row.san), ['e4', 'd4']);
  assert.equal(scout.black.games, 2);
  assert.equal(scout.black.answers.length, 1);
  assert.equal(scout.black.answers[0].to, 'e4');
  assert.equal(scout.black.answers[0].uci, 'e2e4');
  assert.deepEqual(scout.black.answers[0].moves[0], { san: 'c5', games: 2, share: 100, score: 100 });
  assert.equal(scout.weak, null, 'no line with two games scores under 50%');
  assert.deepEqual(scout.recent, ['W', 'L', 'W', 'W', 'D']);
  assert.deepEqual(scout.h2h, { games: 1, wins: 0, draws: 0, losses: 1, last: 'loss', score: 0 });
  assert.match(api.scoutText(scout), /^rival: 6 public games, 4W 1D 1L \(75%\) · as white e4 75% \(83% score\) · vs e4 plays c5 100% \(100% score\) · head to head 0W 0D 1L · recent WLWWD$/);
  // A line with two games under 50% becomes the weak spot.
  const leaky = GAMES.concat([
    game('a', 'Rival', '1. d4 Nf6', '1-0'),
    game('b', 'Rival', '1. d4 Nf6', '1-0')
  ]);
  const weak = api.scoutFromGames(leaky, 'Rival', 'Me');
  assert.deepEqual(weak.weak, { label: 'vs d4: Nf6', games: 2, score: 0 });
  assert.match(api.scoutText(weak), /weak spot vs d4: Nf6 0% in 2 games/);
  // A rival with no games against this account is a first meeting, not 0%.
  const fresh = api.scoutFromGames(GAMES.slice(0, 3), 'Rival', 'Me');
  assert.equal(fresh.h2h, null);
  assert.equal(api.scoutText(fresh).includes('head to head'), false);
});

test('the scout keeps junk, other rules and FEN games out of the openings', () => {
  const api = harness();
  const empty = api.scoutFromGames(null, 'Rival', 'Me');
  assert.equal(empty.games, 0);
  assert.equal(empty.score, null);
  assert.equal(empty.white.top, null);
  assert.equal(empty.black.top, null);
  assert.equal(empty.weak, null);
  assert.equal(empty.h2h, null);
  assert.equal(api.scoutText(empty), 'no public games');
  assert.equal(api.scoutFromGames(GAMES, '', 'Me').games, 0, 'no rival name is no scout');
  const junk = [
    null,
    { rules: 'chess960', pgn: GAMES[0].pgn },
    { rules: 'chess', pgn: '[White "Rival"] [Black "a"]\n\n1. e4 e5' },
    { rules: 'chess', pgn: '[White "Rival"] [Black "a"] [Result "1-0"]\n\n1. e4 e5 1-0', time_class: 'blitz' },
    { rules: 'chess', pgn: '[White "Other"] [Black "a"] [Result "1-0"]\n\n1. e4 e5 1-0' },
    { rules: 'chess', pgn: '[White "Rival"] [Black "a"] [Result "*"]\n\n1. e4 e5 *' }
  ];
  const clean = api.scoutFromGames(junk, 'Rival', 'Me');
  assert.equal(clean.games, 1, 'only the game with a result and the rival counts');
  assert.equal(clean.white.top.san, 'e4');
  // A game from a FEN counts in the record but has no opening move.
  const fromFen = {
    rules: 'chess',
    pgn: '[White "Rival"] [Black "a"] [FEN "8/8/8/8/8/8/8/K6k w - - 0 1"] [Result "1-0"]\n\n1. e4 e5 1-0'
  };
  const fen = api.scoutFromGames([fromFen], 'Rival', 'Me');
  assert.equal(fen.games, 1);
  assert.equal(fen.wins, 1);
  assert.equal(fen.white.top, null);
  assert.equal(api.pgnResult('[Result "1-0"]'), '1-0');
  assert.equal(api.pgnResult('[Result "*"]'), '');
  assert.equal(api.pgnResult(null), '');
  assert.equal(api.resultForSide('1-0', 'w'), 'win');
  assert.equal(api.resultForSide('1-0', 'b'), 'loss');
  assert.equal(api.resultForSide('0-1', 'b'), 'win');
  assert.equal(api.resultForSide('1/2-1/2', 'w'), 'draw');
  assert.equal(api.resultForSide('', 'w'), null);
});

test('the scout cache is per account and rival and backs off after a failure', async () => {
  const store = new Map();
  const calls = [];
  const fetcher = async (url) => {
    calls.push(String(url));
    if (String(url).includes('/broken/')) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ games: GAMES }) };
  };
  const api = harness(store, fetcher);
  const scout = await api.syncScout('Rival');
  assert.equal(scout.rival, 'rival');
  assert.equal(scout.games, 6);
  assert.equal(calls.length, 1, 'one month is enough when it has games');
  assert.equal(api.state.scout.games, 6);
  assert.ok(api.scoutKey('Rival').includes(':me:rival'));
  assert.equal(api.readScout('rival').scout.games, 6);
  await api.syncScout('Rival');
  assert.equal(calls.length, 1, 'a fresh cache is served without a request');
  assert.equal(await api.syncScout('me'), null);
  assert.equal(calls.length, 1, 'the signed-in account is never scouted');
  const broken = await api.syncScout('broken');
  assert.equal(broken, null);
  assert.equal(api.state.scoutError, 'HTTP 404');
  const afterFail = calls.length;
  assert.equal(await api.syncScout('broken'), null);
  assert.equal(calls.length, afterFail, 'a failed read backs off instead of retrying every scan');
  assert.equal(api.readScout('broken').error, 'HTTP 404');
  // A second month fills in when the current month has fewer than five games.
  const store2 = new Map();
  const calls2 = [];
  const sparse = async (url) => {
    calls2.push(String(url));
    const games = calls2.length === 1 ? GAMES.slice(0, 2) : GAMES.slice(2);
    return { ok: true, status: 200, json: async () => ({ games }) };
  };
  const two = harness(store2, sparse);
  const filled = await two.syncScout('rival');
  assert.equal(calls2.length, 2, 'the previous month is read when the current month is thin');
  assert.equal(filled.games, 6);
});

test('a second scout call for the same rival does not send a second request', async () => {
  let calls = 0;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const fetcher = async () => {
    calls += 1;
    await gate;
    return { ok: true, status: 200, json: async () => ({ games: GAMES }) };
  };
  const api = harness(new Map(), fetcher);
  const first = api.syncScout('rival');
  const second = api.syncScout('rival');
  assert.equal(await second, null, 'the second call returns at once');
  release();
  const done = await first;
  assert.equal(done.games, 6);
  assert.equal(calls, 1);
});

test('archive reads wait for each other so the public API stays serial', async () => {
  let active = 0;
  let maxActive = 0;
  const calls = [];
  const fetcher = async (url) => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    calls.push(String(url));
    await new Promise((resolve) => setTimeout(resolve, 15));
    active -= 1;
    return { ok: true, status: 200, json: async () => ({ games: [] }) };
  };
  const api = harness(new Map(), fetcher);
  await Promise.all([api.archiveGames('alpha', 0), api.archiveGames('beta', 0), api.archiveGames('gamma', 0)]);
  assert.equal(calls.length, 3);
  assert.equal(maxActive, 1, 'only one archive request is in flight at a time');
});

test('the board reader finds the rival name in the player row', () => {
  const rows = (top, bottom) => '<div class="nav"><div id="user-username-component">Me</div></div>'
    + `<div class="board-layout-top"><div class="player-component player-top">${top}<span class="user-tagline-rating">(1500)</span></div></div>`
    + `<div class="board-layout-bottom"><div class="player-component player-bottom">${bottom}<span class="user-tagline-rating">(1400)</span></div></div>`;
  const plain = mount(rows('<span class="cc-user-username-component">Rival</span>', '<span class="user-username-component">Me</span>'));
  assert.equal(plain.api.readOpponentName('w', false), 'rival');
  assert.equal(plain.api.readOpponentName('b', true), 'rival');
  assert.equal(plain.api.readOpponentName(null, false), 'rival');
  assert.equal(plain.api.readOpponentName('w', true), null, 'the own row is never the rival');
  const compact = mount(rows('<span class="user-tagline-compact-username">Rival2</span>', '<span class="user-username-component">Me</span>'));
  assert.equal(compact.api.readOpponentName('w', false), 'rival2');
  const link = mount(rows('<a href="/member/Rival3">Rival3</a>', '<span class="user-username-component">Me</span>'));
  assert.equal(link.api.readOpponentName('w', false), 'rival3');
  const attr = mount(rows('<span data-username="Rival4">Rival4</span>', '<span class="user-username-component">Me</span>'));
  assert.equal(attr.api.readOpponentName('w', false), 'rival4');
  const placeholder = mount(rows('<span class="user-username-component">Opponent</span>', '<span class="user-username-component">Me</span>'));
  assert.equal(placeholder.api.readOpponentName('w', false), null, 'a placeholder is not a name');
  const navbar = mount('<div class="nav"><div id="user-username-component">Me</div></div>');
  assert.equal(navbar.api.readOpponentName('w', false), null, 'the navbar is not a player row');
  const noBand = mount('<div class="player-component"><span class="user-username-component">Rival5</span></div>'
    + '<div class="player-component"><span class="user-username-component">Me</span></div>');
  assert.equal(noBand.api.readOpponentName('w', false), 'rival5', 'document order: the rival row is painted first');
  // The full scan carries the name beside the rating.
  const scan = mount(rows('<span class="cc-user-username-component">Rival</span>', '<span class="user-username-component">Me</span>')
    + `<wc-chess-board class="board">${BOARD_PIECES}</wc-chess-board>`);
  const read0 = scan.api.scanBoard('w');
  assert.equal(read0.valid, true);
  assert.equal(read0.opponentName, 'rival');
});

test('the Scout card paints the rival record and honest empty states', () => {
  const html = '<div class="board-layout-top"><div class="player-component player-top"><span class="cc-user-username-component">Rival</span><span class="user-tagline-rating">(1500)</span></div></div>'
    + '<div class="board-layout-bottom"><div class="player-component player-bottom"><span class="user-username-component">tester</span><span class="user-tagline-rating">(1400)</span></div></div>'
    + `<wc-chess-board class="board">${BOARD_PIECES}</wc-chess-board>`
    + '<div id="user-username-component">tester</div>';
  const { api: booted, stop } = bootSource(FRAGMENTS.map(read).join('\n'), { html });
  try {
    booted.state.autoPlay = false;
    const el = booted.panel.el;
    const scout = harness().scoutFromGames(GAMES, 'Rival', 'Me');
    // No rival yet.
    booted.state.opponentName = null;
    booted.state.scout = null;
    booted.state.scoutPending = false;
    booted.state.scoutError = '';
    booted.panel.render(booted.statusView());
    assert.equal(el.scoutState.textContent, 'no rival');
    assert.equal(el.scoutRival.textContent, '–');
    assert.equal(el.scoutCard.dataset.state, 'none');
    // Pending read.
    booted.state.opponentName = 'rival';
    booted.state.scoutPending = true;
    booted.panel.render(booted.statusView());
    assert.equal(el.scoutState.textContent, 'reading…');
    assert.equal(el.scoutCard.dataset.state, 'loading');
    // A failed read says no public games.
    booted.state.scoutPending = false;
    booted.state.scoutError = 'HTTP 404';
    booted.panel.render(booted.statusView());
    assert.equal(el.scoutState.textContent, 'no public games');
    assert.equal(el.scoutCard.dataset.state, 'error');
    // The data paints every row.
    booted.state.scoutError = '';
    booted.state.scout = scout;
    booted.panel.render(booted.statusView());
    assert.equal(el.scoutState.textContent, '6 public games');
    assert.equal(el.scoutRival.textContent, 'rival');
    assert.equal(el.scoutRecord.textContent, '6 · 4W 1D 1L · 75%');
    assert.equal(el.scoutWhite.textContent, 'e4 75% · 83%');
    assert.equal(el.scoutBlack.textContent, 'vs e4: c5 100% · 100%');
    assert.equal(el.scoutWeak.textContent, 'none yet');
    assert.equal(el.scoutH2h.textContent, '0W 0D 1L · 0%');
    assert.match(el.scoutRecord.title, /rival: 6 public games/);
    assert.match(booted.report(), /scout rival: rival: 6 public games/);
    // A scout for another rival is not painted under this one.
    booted.state.scout = { ...scout, rival: 'someoneelse' };
    booted.panel.render(booted.statusView());
    assert.equal(el.scoutRecord.textContent, '–');
  } finally {
    stop();
  }
});
