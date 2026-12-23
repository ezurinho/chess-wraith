// Round 146: the threat check card trains the last look. The position before
// your flagged move sits on the small board, you find what the opponent
// threatens (the attacker square and its target) or say nothing is hanging,
// and the schedule is the drill queue's.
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
const THREAT_KEY = 'chess-wraith-settings-v1:threat:tester';
const PAWN = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
const KINGS = '4k3/8/8/8/8/8/8/4K3 b - - 0 1';
const ROOKS = 'r3k3/8/8/8/8/8/8/R3K3 w - - 0 1';
const MATE = '4r1k1/8/8/8/8/8/5PPP/6K1 w - - 0 1';
const CHECK = '4k3/8/8/8/8/8/4r3/4K3 w - - 0 1';
const BADRANK = '7/8/8/8/8/8/8/8 w - - 0 1';

const analysis = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '60-analysis.js'],
  '{ threatCheck }'
);
const bare = loadFragments(
  ['10-config.js', '20-utils.js', '60-analysis.js'],
  '{ threatCheck }'
);
const report = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '60-analysis.js', '62-report.js'],
  '{ reportThreatPuzzles, reportThreatQueue, readThreatState, saveThreatState, drillMark }'
);

function boot(seed) {
  return bootSource(ALL_FRAGMENTS.map(read).join('\n'), seed ? { seed } : {});
}

const GAME_A = {
  result: 'loss', color: 'white', opening: 'e4', at: 1000,
  review: {
    errors: 1,
    flagged: [{
      ply: 5, side: 'w', san: 'e3', loss: 120, label: 'mistake', best: 'e4',
      why: 'leaves the pawn on e3 hanging', fen: PAWN, uci: 'e2e3', bestUci: 'e2e4'
    }]
  }
};
const GAME_B = {
  result: 'loss', color: 'black', opening: 'd4', at: 2000,
  review: {
    errors: 1,
    flagged: [{
      ply: 6, side: 'b', san: 'Kd7', loss: 200, label: 'blunder', best: 'Ke7',
      why: 'misses the pin on b5', fen: KINGS, uci: 'e8d7', bestUci: 'e8e7'
    }]
  }
};
const GAME_C = {
  result: 'loss', color: 'white', opening: 'c4', at: 3000,
  review: {
    errors: 1,
    flagged: [{
      ply: 5, side: 'w', san: 'Ra2', loss: 150, label: 'blunder', best: 'Rxa8',
      why: 'leaves the rook on a1 hanging', fen: ROOKS, uci: 'a1a2', bestUci: 'a1a8'
    }]
  }
};
const GAME_D = {
  result: 'loss', color: 'white', opening: 'g3', at: 2500,
  review: {
    errors: 1,
    flagged: [{
      ply: 5, side: 'w', san: 'Kh1', loss: 80, label: 'mistake', best: 'Re1',
      why: 'allows mate in 1', fen: MATE, uci: 'g1h1', bestUci: 'g1f1'
    }]
  }
};
const GAME_E = {
  result: 'loss', color: 'white', opening: 'e4', at: 4000,
  review: {
    errors: 1,
    flagged: [{
      ply: 5, side: 'w', san: 'Kd1', loss: 90, label: 'mistake', best: 'Kf1',
      fen: CHECK, uci: 'e1d1', bestUci: 'e1f1'
    }]
  }
};
const GAME_F = {
  result: 'loss', color: 'white', opening: 'e4', at: 5000,
  review: {
    errors: 1,
    flagged: [{
      ply: 5, side: 'w', san: 'e3', loss: 70, label: 'mistake', best: 'e4',
      fen: BADRANK, uci: 'e2e3', bestUci: 'e2e4'
    }]
  }
};

test('threatCheck finds the mate in one and the capture the opponent threatens', () => {
  assert.deepEqual(analysis.threatCheck(ROOKS, 'w'), { kind: 'capture', from: 'a8', to: 'a1', piece: 'rook', target: 'rook', loss: 5 });
  assert.deepEqual(analysis.threatCheck(ROOKS, 'b'), { kind: 'capture', from: 'a1', to: 'a8', piece: 'rook', target: 'rook', loss: 5 }, 'black to move reads the white attacker');
  assert.deepEqual(analysis.threatCheck(MATE, 'w'), { kind: 'mate', from: 'e8', to: 'e1', piece: 'rook', target: 'king', loss: 0 });
  assert.deepEqual(analysis.threatCheck(PAWN, 'w'), { kind: 'none' }, 'a clean board has no threat');
  assert.deepEqual(analysis.threatCheck(KINGS, 'b'), { kind: 'none' });
  assert.deepEqual(analysis.threatCheck(CHECK, 'w'), { kind: 'check' }, 'a check position is not a last-look position');
  assert.equal(analysis.threatCheck('junk', 'w'), null);
  assert.equal(analysis.threatCheck('', 'w'), null);
  assert.equal(analysis.threatCheck(null, 'w'), null);
  assert.equal(analysis.threatCheck(BADRANK, 'w'), null, 'a rank with seven squares cannot be read');
  assert.equal(bare.threatCheck(ROOKS, 'w'), null, 'without the rules engine there is no threat read');
});

test('reportThreatPuzzles keeps the threat and reportThreatQueue schedules it', () => {
  const puzzles = report.reportThreatPuzzles([GAME_A, GAME_B, GAME_C, GAME_D, GAME_E, GAME_F]);
  assert.deepEqual(puzzles.map((p) => p.id), ['2000:6:Kd7:200', '3000:5:Ra2:150', '1000:5:e3:120', '2500:5:Kh1:80'], 'the check and the bad rank stay out');
  assert.deepEqual(puzzles[0].threat, { kind: 'none' });
  assert.deepEqual(puzzles[1].threat, { kind: 'capture', from: 'a8', to: 'a1', piece: 'rook', target: 'rook', loss: 5 });
  assert.deepEqual(puzzles[3].threat, { kind: 'mate', from: 'e8', to: 'e1', piece: 'rook', target: 'king', loss: 0 });
  assert.deepEqual(report.reportThreatPuzzles(null), []);

  const now = 10 * 86400000;
  const fresh = report.reportThreatQueue(puzzles, {}, now);
  assert.equal(fresh.total, 4);
  assert.equal(fresh.due, 4);
  assert.equal(fresh.label, '4 due · 0 scheduled');
  assert.match(fresh.detail, /^4 positions from your own flagged moves/);
  const one = report.reportThreatQueue([puzzles[0]], {}, now);
  assert.match(one.detail, /^1 position from your own flagged moves/);
  const empty = report.reportThreatQueue([], {}, now);
  assert.equal(empty.label, 'no checks yet');
  assert.match(empty.detail, /Finish a reviewed game/);

  const done = report.drillMark({}, '3000:5:Ra2:150', 'done', now);
  assert.equal(done['3000:5:Ra2:150'].box, 1);
  assert.equal(done['3000:5:Ra2:150'].due, now + 86400000, 'done advances one day');
  const scheduled = report.reportThreatQueue(puzzles, done, now + 1000);
  assert.equal(scheduled.due, 3);
  assert.equal(scheduled.scheduled, 1);
  assert.equal(scheduled.label, '3 due · 1 scheduled');
  assert.equal(scheduled.cards[3].status, 'scheduled');
  assert.equal(scheduled.cards[3].dueLabel, 'in 1d');

  // The storage round trip keeps the threat schedule per account and drops junk.
  const store = new Map();
  global.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  };
  report.saveThreatState('tester', done);
  assert.equal(store.has(THREAT_KEY), true);
  assert.equal(report.readThreatState('tester')['3000:5:Ra2:150'].box, 1);
  store.set(THREAT_KEY, '{junk');
  assert.deepEqual(report.readThreatState('tester'), {}, 'junk storage reads as empty');
  assert.deepEqual(report.readThreatState('nobody'), {}, 'a missing key reads as empty');
  report.saveThreatState('tester', {});
  assert.equal(store.has(THREAT_KEY), false, 'an empty state removes the key');
  report.saveThreatState('', done);
  assert.equal(store.has('chess-wraith-settings-v1:threat:anonymous'), true, 'a missing account name saves under anonymous');
  report.saveThreatState('', {});
  global.localStorage = {
    getItem: () => null,
    setItem: () => { throw new Error('blocked'); },
    removeItem: () => { throw new Error('blocked'); }
  };
  report.saveThreatState('tester', done);
  assert.deepEqual(report.readThreatState('tester'), {}, 'blocked storage reads as empty');
  delete global.localStorage;
});

test('the panel boots with the threat check card, solves a capture and a no-threat position', () => {
  const { window, api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    api.state.autoPlay = false;
    api.state.thinking = true;
    api.panel.setTab('stats', false);
    const el = api.panel.el;

    // No reviewed games: an honest empty state, no board and no buttons.
    api.refreshPanel();
    assert.equal(el.threatSummary.textContent, '–');
    assert.equal(el.threatPrompt.textContent, 'no checks yet');
    assert.equal(el.threatMsg.textContent, 'finish a reviewed game with a flagged move to build threat checks');
    assert.equal(el.threatBoard.hidden, true);
    assert.equal(el.threatNo.disabled, true);
    assert.equal(el.threatShow.disabled, true);
    assert.equal(el.threatNext.disabled, true);

    api.state.reportHistory = [GAME_A, GAME_B, GAME_C, GAME_D];
    api.refreshPanel();
    assert.equal(el.threatSamples.textContent, '4 due · 0 scheduled');
    assert.equal(el.threatSummary.textContent, '4 due now');
    assert.equal(el.threatBoard.hidden, false);
    assert.equal(el.threatBoard.querySelectorAll('.retry-cell').length, 64);
    assert.equal(el.threatPrompt.textContent, 'what does the opponent threaten? · 3…');
    assert.equal(el.threatMsg.textContent, 'click the attacker, then its target · or no threat');
    assert.equal(el.threatNo.disabled, false);
    assert.equal(el.threatShow.disabled, false);
    assert.equal(el.threatNext.disabled, false);
    // Black to move: the board is flipped, so h1 is the first cell.
    assert.equal(el.threatBoard.querySelectorAll('.retry-cell')[0].dataset.sq, 'h1');

    // Your own piece is not the attacker: a hint, not a wrong try.
    el.threatBoard.querySelector('.retry-cell[data-sq="e8"]').click();
    assert.equal(el.threatMsg.textContent, 'click the opponent\'s piece that attacks');
    assert.equal(el.threatBoard.querySelector('.retry-cell[data-sq="e8"]').classList.contains('sel'), false);

    // A legal move that is not the threat counts a wrong try.
    el.threatBoard.querySelector('.retry-cell[data-sq="e1"]').click();
    assert.equal(el.threatBoard.querySelector('.retry-cell[data-sq="e1"]').classList.contains('sel'), true, 'the attacker is selected');
    assert.equal(el.threatBoard.querySelector('.retry-cell[data-sq="d1"]').classList.contains('target'), true, 'a legal target is marked');
    el.threatBoard.querySelector('.retry-cell[data-sq="d1"]').click();
    assert.equal(el.threatMsg.textContent, 'not the threat · try again (1 wrong)');
    assert.equal(el.threatMsg.className, 'retry-msg bad');
    assert.equal(window.localStorage.getItem(THREAT_KEY), null, 'a wrong try is not saved');

    // Nothing is hanging: the no threat button solves it and advances one day.
    el.threatNo.click();
    assert.equal(el.threatPrompt.textContent, 'right! nothing is hanging');
    assert.equal(el.threatMsg.textContent, 'solved · nothing is hanging');
    assert.equal(el.threatMsg.className, 'retry-msg good');
    assert.equal(el.threatNo.disabled, true);
    assert.equal(el.threatShow.disabled, true);
    assert.equal(el.threatSamples.textContent, '3 due · 1 scheduled');
    const savedB = JSON.parse(window.localStorage.getItem(THREAT_KEY));
    assert.equal(savedB['2000:6:Kd7:200'].box, 1);
    assert.ok(savedB['2000:6:Kd7:200'].due > Date.now() + 23 * 3600000, 'due in one day');

    // Next moves to the capture threat: the black rook on a8 takes the rook on a1.
    el.threatNext.click();
    assert.equal(el.threatPrompt.textContent, 'what does the opponent threaten? · 3.');
    assert.equal(el.threatBoard.querySelectorAll('.retry-cell')[0].dataset.sq, 'a8', 'white to move is not flipped');
    el.threatBoard.querySelector('.retry-cell[data-sq="a8"]').click();
    assert.equal(el.threatBoard.querySelector('.retry-cell[data-sq="a1"]').classList.contains('target'), true, 'the capture square is a legal target');
    el.threatBoard.querySelector('.retry-cell[data-sq="a1"]').click();
    assert.equal(el.threatPrompt.textContent, 'right! the rook on a8 threatens the rook on a1');
    assert.equal(el.threatMsg.textContent, 'solved · the rook on a1 is hanging');
    assert.equal(el.threatMsg.className, 'retry-msg good');
    assert.equal(el.threatBoard.querySelector('.retry-cell[data-sq="a8"]').classList.contains('good'), true, 'the attacker square is green');
    assert.equal(el.threatBoard.querySelector('.retry-cell[data-sq="a1"]').classList.contains('good'), true, 'the target square is green');
    const savedC = JSON.parse(window.localStorage.getItem(THREAT_KEY));
    assert.equal(savedC['3000:5:Ra2:150'].box, 1);

    // Next moves to the quiet pawn position: no threat again.
    el.threatNext.click();
    assert.equal(el.threatPrompt.textContent, 'what does the opponent threaten? · 3.');
    el.threatNo.click();
    assert.equal(el.threatPrompt.textContent, 'right! nothing is hanging');

    // Next moves to the mate threat: the rook on e8 mates on e1.
    el.threatNext.click();
    assert.equal(el.threatPrompt.textContent, 'what does the opponent threaten? · 3.');
    el.threatBoard.querySelector('.retry-cell[data-sq="e8"]').click();
    el.threatBoard.querySelector('.retry-cell[data-sq="h5"]').click();
    assert.equal(el.threatBoard.querySelector('.retry-cell[data-sq="e8"]').classList.contains('sel'), false, 'a square that is not a legal target deselects');
    assert.equal(el.threatMsg.textContent, 'click the attacker, then its target · or no threat', 'a non-target click is not a wrong try');
    el.threatBoard.querySelector('.retry-cell[data-sq="e8"]').click();
    el.threatBoard.querySelector('.retry-cell[data-sq="e8"]').click();
    assert.equal(el.threatBoard.querySelector('.retry-cell[data-sq="e8"]').classList.contains('sel'), false, 'clicking the selected piece deselects it');
    el.threatBoard.querySelector('.retry-cell[data-sq="e8"]').click();
    el.threatBoard.querySelector('.retry-cell[data-sq="e1"]').click();
    assert.equal(el.threatPrompt.textContent, 'right! the rook on e8 mates on e1');
    assert.equal(el.threatMsg.textContent, 'solved · mate in 1');
    assert.equal(el.threatBoard.querySelector('.retry-cell[data-sq="e8"]').classList.contains('good'), true);
    assert.equal(el.threatBoard.querySelector('.retry-cell[data-sq="e1"]').classList.contains('good'), true);

    // Next wraps to the scheduled no-threat position: show answer resets it.
    el.threatNext.click();
    assert.equal(el.threatPrompt.textContent, 'what does the opponent threaten? · 3… · in 1d');
    el.threatShow.click();
    assert.equal(el.threatPrompt.textContent, 'nothing is hanging');
    assert.equal(el.threatMsg.textContent, 'answer shown · nothing is hanging');
    assert.equal(el.threatMsg.className, 'retry-msg bad');
    const afterShowB = JSON.parse(window.localStorage.getItem(THREAT_KEY));
    assert.equal(afterShowB['2000:6:Kd7:200'].box, 0);
    assert.equal(afterShowB['2000:6:Kd7:200'].lapses, 1);

    // Next is the scheduled capture threat: no threat is wrong, the capture solves it again.
    el.threatNext.click();
    assert.equal(el.threatPrompt.textContent, 'what does the opponent threaten? · 3. · in 1d');
    el.threatNo.click();
    assert.equal(el.threatMsg.textContent, 'there is a threat · try again (1 wrong)');
    assert.equal(el.threatMsg.className, 'retry-msg bad');
    el.threatBoard.querySelector('.retry-cell[data-sq="a8"]').click();
    el.threatBoard.querySelector('.retry-cell[data-sq="a1"]').click();
    assert.equal(el.threatPrompt.textContent, 'right! the rook on a8 threatens the rook on a1');
    const afterC = JSON.parse(window.localStorage.getItem(THREAT_KEY));
    assert.equal(afterC['3000:5:Ra2:150'].box, 2, 'a second solve advances the box');
    assert.ok(afterC['3000:5:Ra2:150'].due > Date.now() + 2 * 86400000, 'and schedules it three days out');

    // Next wraps to the due no-threat position: solving it again advances the box.
    el.threatNext.click();
    assert.equal(el.threatPrompt.textContent, 'what does the opponent threaten? · 3…');
    el.threatNo.click();
    assert.equal(el.threatPrompt.textContent, 'right! nothing is hanging');
    const afterB = JSON.parse(window.localStorage.getItem(THREAT_KEY));
    assert.equal(afterB['2000:6:Kd7:200'].box, 1, 'the lapsed position starts again at box 1');

    // The scheduled quiet pawn position: show answer resets it.
    const goto = (predicate) => {
      for (let i = 0; i < 6; i += 1) {
        if (predicate()) return true;
        el.threatNext.click();
      }
      return predicate();
    };
    assert.ok(goto(() => el.threatPrompt.textContent === 'what does the opponent threaten? · 3. · in 1d' && Boolean(el.threatBoard.querySelector('.retry-cell[data-sq="e2"] .retry-piece'))), 'the quiet pawn position is scheduled');
    el.threatShow.click();
    assert.equal(el.threatPrompt.textContent, 'nothing is hanging');
    assert.equal(el.threatMsg.textContent, 'answer shown · nothing is hanging');

    // The scheduled mate threat: show answer marks the mating move.
    assert.ok(goto(() => el.threatPrompt.textContent === 'what does the opponent threaten? · 3. · in 1d' && Boolean(el.threatBoard.querySelector('.retry-cell[data-sq="e8"] .retry-piece'))), 'the mate threat is scheduled');
    el.threatShow.click();
    assert.equal(el.threatPrompt.textContent, 'the rook on e8 mates on e1');
    assert.equal(el.threatMsg.textContent, 'answer shown · mate in 1');
    assert.equal(el.threatBoard.querySelector('.retry-cell[data-sq="e8"]').classList.contains('good'), true);
    assert.equal(el.threatBoard.querySelector('.retry-cell[data-sq="e1"]').classList.contains('good'), true);

    // One position left: after solving it the next button is disabled.
    api.state.reportHistory = [GAME_A];
    api.refreshPanel();
    el.threatNo.click();
    assert.equal(el.threatPrompt.textContent, 'right! nothing is hanging');
    assert.equal(el.threatNext.disabled, true, 'one solved position has nowhere to go');
  } finally {
    stop();
  }
});

test('the source, bundle and stylesheet carry the round 146 pieces', () => {
  const bundle = fs.readFileSync(path.join(ROOT, 'chess-wraith.user.js'), 'utf8');
  const markup = read('81-panel-html.js');
  const panel = read('82-panel.js');
  const reportSrc = read('62-report.js');
  const analysisSrc = read('60-analysis.js');
  for (const piece of ['data-el="threatBoard"', 'data-el="threatPrompt"', 'data-el="threatMsg"', 'data-el="threatNo"', 'data-el="threatShow"', 'data-el="threatNext"', 'data-el="threatSummary"', 'data-el="threatSamples"']) {
    assert.ok(markup.includes(piece), `markup missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['function threatCheck(', 'function threatCapture(']) {
    assert.ok(analysisSrc.includes(piece), `analysis missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['function reportThreatPuzzles(', 'function reportThreatQueue(', 'function threatStateKey(', 'function readThreatState(', 'function saveThreatState(']) {
    assert.ok(reportSrc.includes(piece), `report missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['paintThreat(data, account)', '#threatClick(sq)', '#threatNoThreat()', '#threatShowAnswer()', '#threatNextPuzzle()', '#paintMiniBoard(', 'reportThreatPuzzles(filtered)']) {
    assert.ok(panel.includes(piece), `panel missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
});
