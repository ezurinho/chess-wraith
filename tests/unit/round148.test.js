// Round 148: the blunder check card shows one move from a reviewed game on
// the board before it was played and asks safe or blunder. The played move of
// a flagged blunder is the blunder question; the best move of a flagged row
// is the safe question. The schedule is the drill queue's, saved per account.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragments } = require('./helpers');
const { bootSource } = require('./harness');
const { ALL_FRAGMENTS } = require('./fragments.js');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const KEY = 'chess-wraith-settings-v1:tester';
const SAFE_KEY = 'chess-wraith-settings-v1:safe:tester';
const PAWN = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
const KINGS = '4k3/8/8/8/8/8/8/4K3 b - - 0 1';
const ROOKS = 'r3k3/8/8/8/8/8/8/R3K3 w - - 0 1';
const MATE = '4r1k1/8/8/8/8/8/5PPP/6K1 w - - 0 1';

const report = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '55-pace.js', '60-analysis.js', '62-report.js'],
  '{ reportSafePuzzles, reportSafeQueue, reportDrillQueue, readSafeState, saveSafeState, safeQuestionOrder, drillMark }'
);

function boot(seed) {
  return bootSource(ALL_FRAGMENTS.map(read).join('\n'), seed ? { seed } : {});
}

const GAME_B1 = {
  result: 'loss', color: 'white', opening: 'e4', at: 1000,
  review: {
    errors: 1,
    flagged: [{
      ply: 5, side: 'w', san: 'Ra2', loss: 150, label: 'blunder', best: 'Rxa8',
      why: 'leaves the rook on a1 hanging', fen: ROOKS, uci: 'a1a2', bestUci: 'a1a8'
    }]
  }
};
const GAME_B2 = {
  result: 'loss', color: 'white', opening: 'd4', at: 2000,
  review: {
    errors: 1,
    flagged: [{
      ply: 5, side: 'w', san: 'e3', loss: 80, label: 'mistake', best: 'e4',
      why: 'leaves the pawn on e3 hanging', fen: PAWN, uci: 'e2e3', bestUci: 'e2e4'
    }]
  }
};
const GAME_B3 = {
  result: 'loss', color: 'white', opening: 'g3', at: 3000,
  review: {
    errors: 1,
    flagged: [{
      ply: 7, side: 'w', san: 'Kh1', loss: 200, label: 'blunder', best: 'Re1',
      fen: MATE, uci: 'g1h1', bestUci: 'g1f1'
    }]
  }
};
const GAME_ONE = {
  result: 'loss', color: 'white', opening: 'c4', at: 9000,
  review: {
    errors: 1,
    flagged: [{
      ply: 5, side: 'w', san: 'Ra2', loss: 150, label: 'blunder', best: '',
      why: 'leaves the rook on a1 hanging', fen: ROOKS, uci: 'a1a2', bestUci: 'a1a8'
    }]
  }
};

test('reportSafePuzzles builds safe and blunder questions from flagged moves', () => {
  const pool = report.reportSafePuzzles([GAME_B1, GAME_B2, GAME_B3]);
  assert.equal(pool.length, 5);
  assert.deepEqual(pool.map((p) => p.id).sort(), [
    '1000:5:Ra2:150:b', '1000:5:Ra2:150:s',
    '2000:5:e3:80:s',
    '3000:7:Kh1:200:b', '3000:7:Kh1:200:s'
  ].sort(), 'a mistake row has no blunder question');
  const byId = new Map(pool.map((p) => [p.id, p]));
  const blunder = byId.get('1000:5:Ra2:150:b');
  assert.equal(blunder.kind, 'blunder');
  assert.equal(blunder.move, 'Ra2');
  assert.equal(blunder.moveUci, 'a1a2');
  assert.equal(blunder.note, 'leaves the rook on a1 hanging');
  assert.equal(blunder.fen, ROOKS);
  assert.equal(blunder.best, 'Rxa8');
  const safe = byId.get('1000:5:Ra2:150:s');
  assert.equal(safe.kind, 'safe');
  assert.equal(safe.move, 'Rxa8');
  assert.equal(safe.moveUci, 'a1a8');
  assert.equal(safe.note, 'wins the rook on a8 with check');
  assert.equal(byId.get('2000:5:e3:80:s').note, 'advances the pawn to e4');
  assert.equal(byId.get('2000:5:e3:80:s').move, 'e4');
  assert.equal(byId.get('3000:7:Kh1:200:b').note, 'lost 200 cp', 'a blunder without a reason says what it lost');
  assert.equal(byId.get('3000:7:Kh1:200:s').move, 'Re1');
  assert.equal(byId.get('3000:7:Kh1:200:s').note, 'moves the king to f1');
  // The queue order is a stable hash of the id, so the two questions of one
  // position do not sit side by side by loss.
  const orders = pool.map((p) => report.safeQuestionOrder(p.id));
  assert.deepEqual(pool.map((p) => p.id), pool.slice().sort((a, b) => report.safeQuestionOrder(a.id) - report.safeQuestionOrder(b.id)).map((p) => p.id));
  assert.equal(new Set(orders).size, pool.length, 'the hash keeps the ids apart');

  // A best move that the position cannot play falls back to the plain note.
  const odd = report.reportSafePuzzles([{
    result: 'loss', color: 'black', at: 1000,
    review: { flagged: [{ ply: 6, side: 'b', san: 'Kd7', loss: 60, label: 'mistake', best: 'e2e4', fen: KINGS, uci: 'e8d7', bestUci: 'e2e4' }] }
  }]);
  assert.equal(odd[0].note, 'the best move here', 'an unreadable best move keeps the neutral note');
  assert.equal(odd[0].kind, 'safe');

  // An unknown label is not a blunder: only the best move becomes a question.
  const oddLabel = report.reportSafePuzzles([{
    result: 'loss', color: 'white', at: 1000,
    review: { flagged: [{ ply: 5, side: 'w', san: 'Ra2', loss: 150, label: 'weird', best: 'Rxa8', fen: ROOKS, uci: 'a1a2', bestUci: 'a1a8' }] }
  }]);
  assert.deepEqual(oddLabel.map((p) => p.id), ['1000:5:Ra2:150:s']);
  assert.equal(oddLabel[0].label, 'error');

  // Junk, missing positions and the same flagged row twice stay out.
  const junk = report.reportSafePuzzles([
    null,
    {},
    { result: 'loss', color: 'white', at: 1000, review: { flagged: 'x' } },
    { result: 'loss', color: 'white', at: 1000, review: { flagged: [null, 5, { side: 'w', loss: 'bad' }] } },
    { result: 'loss', color: 'white', at: 1000, review: { flagged: [{ ply: 5, side: 'w', san: 'Ra2', loss: 150, label: 'blunder', fen: '', uci: 'a1a2', bestUci: 'a1a8' }] } },
    { result: 'loss', color: 'white', at: 1000, review: { flagged: [{ ply: 5, side: 'w', san: 'Ra2', loss: 150, label: 'blunder', fen: ROOKS, uci: 'a1a8', bestUci: 'a1a8' }] } },
    { result: 'loss', color: 'white', at: 1000, review: { flagged: [{ ply: 5, side: 'b', san: 'Ra2', loss: 150, label: 'blunder', fen: ROOKS, uci: 'a1a2', bestUci: 'a1a8' }] } },
    { result: 'loss', color: '', at: 1000, review: { flagged: [{ ply: 5, side: 'w', san: 'Ra2', loss: 150, label: 'blunder', fen: ROOKS, uci: 'a1a2', bestUci: 'a1a8' }] } },
    { result: 'loss', color: 'white', at: 1000, review: null },
    GAME_B1,
    GAME_B1
  ]);
  assert.deepEqual(junk.map((p) => p.id).sort(), ['1000:5:Ra2:150:b', '1000:5:Ra2:150:s'], 'only the valid row twice becomes one pair');
  assert.deepEqual(report.reportSafePuzzles(null), []);
  assert.deepEqual(report.reportSafePuzzles([]), []);
  assert.deepEqual(report.reportSafePuzzles([GAME_ONE]).map((p) => p.id), ['9000:5:Ra2:150:b'], 'a row without a best move has no safe question');
  assert.deepEqual(report.reportSafePuzzles([GAME_ONE]).map((p) => p.note), ['leaves the rook on a1 hanging']);
});

test('reportSafePuzzles mixes both kinds and fills the cap from the other kind', () => {
  const games = [];
  for (let i = 0; i < 12; i += 1) {
    games.push({
      result: 'loss', color: 'white', opening: 'e4', at: 1000 + i,
      review: {
        flagged: [{
          ply: 5, side: 'w', san: 'Ra2', loss: 150 + i, label: 'blunder', best: 'Rxa8',
          why: 'leaves the rook on a1 hanging', fen: ROOKS, uci: 'a1a2', bestUci: 'a1a8'
        }]
      }
    });
  }
  const four = report.reportSafePuzzles(games, 4);
  assert.equal(four.length, 4);
  assert.equal(four.filter((p) => p.kind === 'blunder').length, 2, 'half the cap is blunder questions');
  assert.equal(four.filter((p) => p.kind === 'safe').length, 2);
  assert.deepEqual(four.filter((p) => p.kind === 'blunder').map((p) => p.loss).sort((a, b) => b - a), [161, 160], 'the costliest blunders are first');
  const five = report.reportSafePuzzles(games, 5);
  assert.equal(five.filter((p) => p.kind === 'blunder').length, 3);
  assert.equal(five.filter((p) => p.kind === 'safe').length, 2);
  const one = report.reportSafePuzzles(games, 1);
  assert.deepEqual(one.map((p) => p.kind), ['blunder'], 'a single question is the worst blunder, not a safe move');
  assert.equal(report.reportSafePuzzles(games, 20).length, 20, 'the default cap is twenty');
  assert.equal(report.reportSafePuzzles(games, 'junk').length, 20, 'a junk limit falls back to the default');

  // Only mistakes (no blunder rows): the safe questions still fill the pool.
  const mistakes = [];
  for (let i = 0; i < 6; i += 1) {
    mistakes.push({
      result: 'loss', color: 'white', at: 2000 + i,
      review: {
        flagged: [{
          ply: 5, side: 'w', san: 'e3', loss: 80 + i, label: 'mistake', best: 'e4',
          why: 'leaves the pawn on e3 hanging', fen: PAWN, uci: 'e2e3', bestUci: 'e2e4'
        }]
      }
    });
  }
  const onlySafe = report.reportSafePuzzles(mistakes, 4);
  assert.equal(onlySafe.length, 4);
  assert.ok(onlySafe.every((p) => p.kind === 'safe'), 'no blunder row means no blunder question');
});

test('reportSafePuzzles breaks equal losses by game time, ply and move', () => {
  const row = (over) => ({
    ply: 5, side: 'w', san: 'Ra2', loss: 150, label: 'blunder', best: '',
    why: 'hangs the rook', fen: ROOKS, uci: 'a1a2', bestUci: 'a1a8', ...over
  });
  const game = (at, rows) => ({ result: 'loss', color: 'white', at, review: { flagged: rows } });
  const ids = (games, limit) => report.reportSafePuzzles(games, limit).map((p) => p.id);

  // Same loss: the later game first.
  assert.deepEqual(ids([game(4000, [row()]), game(5000, [row()])], 1), ['5000:5:Ra2:150:b']);
  // Same game and loss: the earlier ply first.
  assert.deepEqual(ids([game(5000, [row({ ply: 7 }), row({ ply: 5 })])], 1), ['5000:5:Ra2:150:b']);
  // Same game, loss and ply: the moves in name order.
  assert.deepEqual(ids([game(5000, [row({ ply: 7, san: 'Ra3', uci: 'a1a3' }), row({ ply: 7 })])], 1), ['5000:7:Ra2:150:b']);
  // Four equal losses pick the three worst by those rules and drop the oldest game.
  const tied = ids([
    game(4000, [row()]),
    game(5000, [row(), row({ ply: 7 }), row({ ply: 7, san: 'Ra3', uci: 'a1a3' })])
  ], 3);
  assert.deepEqual(tied.sort(), ['5000:5:Ra2:150:b', '5000:7:Ra2:150:b', '5000:7:Ra3:150:b']);
});

test('reportSafeQueue schedules the questions and saves them per account', () => {
  const puzzles = report.reportSafePuzzles([GAME_B1, GAME_B2, GAME_B3]);
  const now = 10 * 86400000;
  const fresh = report.reportSafeQueue(puzzles, {}, now);
  assert.equal(fresh.total, 5);
  assert.equal(fresh.due, 5);
  assert.equal(fresh.scheduled, 0);
  assert.equal(fresh.label, '5 due · 0 scheduled');
  assert.match(fresh.detail, /^5 one-move checks from your own blunders and best moves/);
  assert.deepEqual(fresh.cards.map((c) => c.status), ['due', 'due', 'due', 'due', 'due']);
  assert.equal(fresh.cards[0].dueLabel, 'due now');
  const dueOrders = fresh.cards.map((c) => c.order);
  assert.deepEqual(dueOrders, dueOrders.slice().sort((a, b) => a - b), 'due cards follow the question hash');
  const single = report.reportSafeQueue([puzzles[0]], {}, now);
  assert.match(single.detail, /^1 one-move check from your own blunders and best moves/);
  const empty = report.reportSafeQueue([], {}, now);
  assert.equal(empty.label, 'no questions yet');
  assert.equal(empty.detail, 'Finish a reviewed game with a flagged blunder to build safe or blunder checks.');
  assert.deepEqual(report.reportSafeQueue(null, {}, 0).cards, []);

  const firstId = fresh.cards[0].id;
  const done = report.drillMark({}, firstId, 'done', now);
  assert.equal(done[firstId].box, 1);
  assert.equal(done[firstId].due, now + 86400000, 'done advances one day');
  const scheduled = report.reportSafeQueue(puzzles, done, now + 1000);
  assert.equal(scheduled.due, 4);
  assert.equal(scheduled.scheduled, 1);
  assert.equal(scheduled.label, '4 due · 1 scheduled');
  const card = scheduled.cards.find((c) => c.id === firstId);
  assert.equal(card.status, 'scheduled');
  assert.equal(card.dueLabel, 'in 1d');
  assert.equal(scheduled.cards[scheduled.cards.length - 1].id, firstId, 'scheduled cards move behind the due ones');

  // Two cards done at the same moment share a due time: the hash keeps their order.
  const ids = fresh.cards.map((c) => c.id);
  const pair = report.drillMark(report.drillMark({}, ids[4], 'done', now), ids[3], 'done', now);
  const sameDue = report.reportSafeQueue(puzzles, pair, now + 1000);
  assert.equal(sameDue.label, '3 due · 2 scheduled');
  assert.deepEqual(sameDue.cards.slice(-2).map((c) => c.id), [ids[3], ids[4]], 'equal due times keep the hash order');
  // A scheduled card at the end of the pool still moves behind the due ones.
  const lastDone = report.drillMark({}, ids[4], 'done', now);
  const lastScheduled = report.reportSafeQueue(puzzles, lastDone, now + 1000);
  assert.equal(lastScheduled.cards[lastScheduled.cards.length - 1].id, ids[4]);
  assert.deepEqual(lastScheduled.cards.slice(0, 4).map((c) => c.id), [ids[0], ids[1], ids[2], ids[3]]);

  // The drill queue accepts a prebuilt plan (the panel keeps it by the filter).
  const plan = { items: [{ key: 'pattern:fork', title: 'drill a fork', detail: 'd', weight: 9 }], detail: 'plan detail' };
  const planned = report.reportDrillQueue([], {}, now, plan);
  assert.equal(planned.cards.length, 1);
  assert.equal(planned.cards[0].key, 'pattern:fork');
  assert.equal(planned.detail, '1 drill from this filter. done advances 1, 3, 7, 14 and 30 days; again resets to today.');
  assert.equal(report.reportDrillQueue([], {}, now, { items: [], detail: 'plan detail' }).detail, 'plan detail', 'an empty plan keeps its detail');

  // Storage: per account under :safe:, junk reads empty, an empty state removes the key.
  const store = new Map();
  global.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  };
  report.saveSafeState('tester', done);
  assert.equal(store.has(SAFE_KEY), true);
  assert.equal(report.readSafeState('tester')[firstId].box, 1);
  store.set(SAFE_KEY, '{junk');
  assert.deepEqual(report.readSafeState('tester'), {}, 'junk storage reads as empty');
  assert.deepEqual(report.readSafeState('nobody'), {}, 'a missing key reads as empty');
  report.saveSafeState('tester', {});
  assert.equal(store.has(SAFE_KEY), false, 'an empty state removes the key');
  report.saveSafeState('', done);
  assert.equal(store.has('chess-wraith-settings-v1:safe:anonymous'), true, 'a missing account name saves under anonymous');
  report.saveSafeState('', {});
  global.localStorage = {
    getItem: () => null,
    setItem: () => { throw new Error('blocked'); },
    removeItem: () => { throw new Error('blocked'); }
  };
  report.saveSafeState('tester', done);
  assert.deepEqual(report.readSafeState('tester'), {}, 'blocked storage reads as empty');
  delete global.localStorage;
});

test('the panel boots with the blunder check card, answers safe and blunder and saves the schedule', () => {
  const { window, api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    api.state.autoPlay = false;
    api.state.thinking = true;
    api.panel.setTab('stats', false);
    const el = api.panel.el;

    // No reviewed games: an honest empty state, no board and no buttons.
    api.refreshPanel();
    assert.equal(el.safeSamples.textContent, 'your moves');
    assert.equal(el.safeSummary.textContent, '–');
    assert.equal(el.safePrompt.textContent, 'no questions yet');
    assert.equal(el.safeMsg.textContent, 'finish a reviewed game with a flagged blunder to build safe or blunder checks');
    assert.equal(el.safeBoard.hidden, true);
    assert.equal(el.safeSafe.disabled, true);
    assert.equal(el.safeBlunder.disabled, true);
    assert.equal(el.safeShow.disabled, true);
    assert.equal(el.safeNext.disabled, true);

    api.state.reportHistory = [GAME_B1, GAME_B2, GAME_B3];
    api.refreshPanel();
    assert.equal(el.safeSamples.textContent, '5 due · 0 scheduled');
    assert.equal(el.safeSummary.textContent, '5 due now');
    assert.equal(el.safeBoard.hidden, false);
    const cells = () => [...el.safeBoard.querySelectorAll('.retry-cell')];
    assert.equal(cells().length, 64);
    assert.ok(cells().every((cell) => cell.tagName === 'SPAN'), 'the blunder check board is read only');
    assert.equal(cells()[0].getAttribute('aria-hidden'), 'true');
    assert.equal(el.safePrompt.textContent, 'safe or blunder? · 3. Rxa8', 'the first question is the hashed first card: the safe best move');
    assert.equal(el.safeMsg.textContent, 'pick safe or blunder');
    assert.equal(el.safeSafe.disabled, false);
    assert.equal(el.safeShow.disabled, false);
    assert.equal(el.safeBoard.querySelector('.retry-cell[data-sq="a1"]').classList.contains('sel'), true, 'the move start square is marked');
    assert.equal(el.safeBoard.querySelector('.retry-cell[data-sq="a8"]').classList.contains('target'), true, 'the move end square is marked');
    assert.equal(el.safeBoard.querySelector('.retry-cell.good'), null, 'the answer stays hidden');

    // Answer the safe move right: solved, the move squares turn green, box 1.
    el.safeSafe.click();
    assert.equal(el.safePrompt.textContent, 'right! it is safe');
    assert.equal(el.safeMsg.textContent, 'solved · wins the rook on a8 with check');
    assert.equal(el.safeMsg.className, 'retry-msg good');
    assert.equal(el.safeBoard.querySelector('.retry-cell[data-sq="a1"]').classList.contains('good'), true);
    assert.equal(el.safeBoard.querySelector('.retry-cell[data-sq="a8"]').classList.contains('good'), true);
    assert.equal(el.safeSafe.disabled, true);
    assert.equal(el.safeBlunder.disabled, true);
    assert.equal(el.safeShow.disabled, true);
    const savedA = JSON.parse(window.localStorage.getItem(SAFE_KEY));
    assert.equal(savedA['1000:5:Ra2:150:s'].box, 1);
    assert.ok(savedA['1000:5:Ra2:150:s'].due > Date.now() + 23 * 3600000, 'due in one day');
    assert.equal(el.safeSamples.textContent, '4 due · 1 scheduled');

    // Next is the blunder question of the same position: the played move Ra2.
    el.safeNext.click();
    assert.equal(el.safePrompt.textContent, 'safe or blunder? · 3. Ra2');
    assert.equal(el.safeBoard.querySelector('.retry-cell[data-sq="a1"]').classList.contains('sel'), true, 'a1 to a2 is marked');
    assert.equal(el.safeBoard.querySelector('.retry-cell[data-sq="a2"]').classList.contains('target'), true);
    el.safeBlunder.click();
    assert.equal(el.safePrompt.textContent, 'right! it is a blunder');
    assert.equal(el.safeMsg.textContent, 'solved · leaves the rook on a1 hanging');
    assert.equal(el.safeMsg.className, 'retry-msg good');
    assert.equal(el.safeBoard.querySelector('.retry-cell[data-sq="a1"]').classList.contains('bad'), true, 'the blunder squares turn red');
    assert.equal(el.safeBoard.querySelector('.retry-cell[data-sq="a2"]').classList.contains('bad'), true);
    const savedB = JSON.parse(window.localStorage.getItem(SAFE_KEY));
    assert.equal(savedB['1000:5:Ra2:150:b'].box, 1);
    assert.equal(el.safeSamples.textContent, '3 due · 2 scheduled');

    // Next is the safe pawn move: a wrong blunder pick reveals it is safe and lapses.
    el.safeNext.click();
    assert.equal(el.safePrompt.textContent, 'safe or blunder? · 3. e4');
    el.safeBlunder.click();
    assert.equal(el.safePrompt.textContent, 'it is safe');
    assert.equal(el.safeMsg.textContent, 'wrong · advances the pawn to e4');
    assert.equal(el.safeMsg.className, 'retry-msg bad');
    assert.equal(el.safeBoard.querySelector('.retry-cell[data-sq="e2"]').classList.contains('good'), true);
    assert.equal(el.safeBoard.querySelector('.retry-cell[data-sq="e4"]').classList.contains('good'), true);
    const savedC = JSON.parse(window.localStorage.getItem(SAFE_KEY));
    assert.equal(savedC['2000:5:e3:80:s'].box, 0, 'a wrong answer resets the box');
    assert.equal(savedC['2000:5:e3:80:s'].lapses, 1);
    assert.equal(el.safeSamples.textContent, '3 due · 2 scheduled');

    // Next is the blunder without a reason: show answer reveals it and lapses.
    el.safeNext.click();
    assert.equal(el.safePrompt.textContent, 'safe or blunder? · 4. Kh1');
    el.safeShow.click();
    assert.equal(el.safePrompt.textContent, 'it is a blunder');
    assert.equal(el.safeMsg.textContent, 'answer shown · lost 200 cp');
    assert.equal(el.safeMsg.className, 'retry-msg bad');
    assert.equal(el.safeBoard.querySelector('.retry-cell[data-sq="g1"]').classList.contains('bad'), true, 'g1 to h1 is red');
    assert.equal(el.safeBoard.querySelector('.retry-cell[data-sq="h1"]').classList.contains('bad'), true);
    const savedD = JSON.parse(window.localStorage.getItem(SAFE_KEY));
    assert.equal(savedD['3000:7:Kh1:200:b'].lapses, 1);
    assert.equal(el.safeShow.disabled, true);

    // Next is the safe king move: the answer marks g1 and f1 green.
    el.safeNext.click();
    assert.equal(el.safePrompt.textContent, 'safe or blunder? · 4. Re1');
    el.safeSafe.click();
    assert.equal(el.safePrompt.textContent, 'right! it is safe');
    assert.equal(el.safeMsg.textContent, 'solved · moves the king to f1');
    assert.equal(el.safeBoard.querySelector('.retry-cell[data-sq="g1"]').classList.contains('good'), true);
    assert.equal(el.safeBoard.querySelector('.retry-cell[data-sq="f1"]').classList.contains('good'), true);

    // One question left: after answering it the next button is disabled.
    api.state.reportHistory = [GAME_ONE];
    api.refreshPanel();
    assert.equal(el.safeSamples.textContent, '1 due · 0 scheduled');
    assert.equal(el.safePrompt.textContent, 'safe or blunder? · 3. Ra2');
    assert.equal(el.safeNext.disabled, false, 'next is still a skip before the answer');
    el.safeSafe.click();
    assert.equal(el.safePrompt.textContent, 'it is a blunder');
    assert.equal(el.safeMsg.textContent, 'wrong · leaves the rook on a1 hanging');
    assert.equal(el.safeNext.disabled, true, 'one answered question has nowhere to go');

    // The Stats memo follows the archive array and the filter, not the paint.
    api.state.reportHistory = [GAME_B1, GAME_B2, GAME_B3];
    api.refreshPanel();
    const first = api.panel.statsMemo;
    assert.ok(first && first.values.has('threatPuzzles'), 'the memo keeps the threat puzzles');
    assert.ok(first.values.has('safePuzzles'), 'the memo keeps the safe questions');
    assert.ok(first.values.has('safePuzzles') && first.values.get('safePuzzles').length === 5);
    api.refreshPanel();
    assert.equal(api.panel.statsMemo, first, 'a repaint on the same archive reuses the memo');
    el.statsColor.value = 'black';
    api.refreshPanel();
    assert.notEqual(api.panel.statsMemo, first, 'a filter change starts a new pass');
    assert.equal(el.safeSummary.textContent, '–', 'no black games means no questions');
    el.statsColor.value = 'all';
    api.state.reportHistory = [GAME_B2];
    api.refreshPanel();
    assert.notEqual(api.panel.statsMemo, first, 'a new archive array starts a new pass');
    assert.equal(el.safeSamples.textContent, '1 due · 0 scheduled');
  } finally {
    stop();
  }
});

test('the source, bundle and stylesheet carry the round 148 pieces', () => {
  const bundle = fs.readFileSync(path.join(ROOT, 'chess-wraith.user.js'), 'utf8');
  const markup = read('81-panel-html.js');
  const panel = read('82-panel.js');
  const reportSrc = read('62-report.js');
  const css = read('80-panel-css.js');
  for (const piece of ['data-el="safeBoard"', 'data-el="safePrompt"', 'data-el="safeMsg"', 'data-el="safeSafe"', 'data-el="safeBlunder"', 'data-el="safeShow"', 'data-el="safeNext"', 'data-el="safeSummary"', 'data-el="safeSamples"', 'Blunder check']) {
    assert.ok(markup.includes(piece), `markup missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['function reportSafePuzzles(', 'function reportSafeQueue(', 'function safeStateKey(', 'function readSafeState(', 'function saveSafeState(', 'function safeQuestionOrder(', 'planIn || reportStudyPlan(list, 10)']) {
    assert.ok(reportSrc.includes(piece), `report missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['paintSafe(data, account)', '#safeAnswer(', '#safeShowAnswer()', '#safeNextQuestion()', 'reportSafePuzzles(filtered)', 'reportSafeQueue(read(', 'this.statsMemo', "read('threatPuzzles'", "read('safePuzzles'"]) {
    assert.ok(panel.includes(piece), `panel missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['.safe-board .retry-cell{cursor:default}', '.safe-card .card-actions{flex-wrap:wrap}']) {
    assert.ok(css.includes(piece), `stylesheet missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
});
