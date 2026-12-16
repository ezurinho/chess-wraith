// Round 74: the study plan leaks become a small spaced-repetition drill queue
// stored per account. Done advances 1, 3, 7, 14 and 30 days; again resets to
// today. The panel paints the queue, saves each click and filters by opening.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragments } = require('./helpers');
const { bootSource } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const API = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '60-analysis.js', '62-report.js'],
  '{ reportDrillQueue, drillMark, readDrillState, saveDrillState, drillStateKey }'
);

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 16, 12, 0, 0);
const archive = [
  {
    result: 'loss', color: 'white', opening: 'e4', myAcpl: 120, at: NOW - 3 * DAY,
    review: {
      errors: 3, blunder: 2, accuracy: 55,
      pattern: { key: 'phase:middle', label: 'middle game', lens: 'phase', lost: 300, errors: 3, moves: 3 },
      phases: {
        opening: { lost: 20, errors: 0, moves: 4 },
        middle: { lost: 300, errors: 3, moves: 3 },
        endgame: { lost: 0, errors: 0, moves: 0 }
      },
      timePressure: {
        timed: 4,
        under30: { moves: 3, errors: 2, blunders: 1, lost: 200, accuracy: 50, accuracyMoves: 3 },
        under15: { moves: 1, errors: 1, blunders: 1, lost: 100, accuracy: 20, accuracyMoves: 1 }
      }
    }
  },
  {
    result: 'loss', color: 'white', opening: 'e4', myAcpl: 110, at: NOW - 2 * DAY,
    review: {
      errors: 2, blunder: 1, accuracy: 62,
      pattern: { key: 'phase:middle', label: 'middle game', lens: 'phase', lost: 200, errors: 2, moves: 2 },
      phases: {
        opening: { lost: 10, errors: 0, moves: 3 },
        middle: { lost: 200, errors: 2, moves: 2 },
        endgame: { lost: 0, errors: 0, moves: 0 }
      },
      timePressure: {
        timed: 4,
        under30: { moves: 1, errors: 0, blunders: 0, lost: 0, accuracy: 80, accuracyMoves: 1 },
        under15: { moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: null, accuracyMoves: 0 }
      }
    }
  },
  {
    result: 'win', color: 'white', opening: 'd4', myAcpl: 50, at: NOW - DAY,
    review: {
      errors: 0, blunder: 0, accuracy: 92,
      phases: {
        opening: { lost: 0, errors: 0, moves: 3 },
        middle: { lost: 0, errors: 0, moves: 3 },
        endgame: { lost: 0, errors: 0, moves: 0 }
      },
      timePressure: {
        timed: 3,
        under30: { moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: null, accuracyMoves: 0 },
        under15: { moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: null, accuracyMoves: 0 }
      }
    }
  }
];

test('the drill queue lists the real study leaks due first and advances intervals', () => {
  const queue = API.reportDrillQueue(archive, {}, NOW);
  assert.equal(queue.total, 4);
  assert.equal(queue.due, 4);
  assert.equal(queue.scheduled, 0);
  assert.deepEqual(queue.cards.map((card) => card.key), ['opening:e4', 'pattern:phase:middle', 'phase:middle', 'time:under30']);
  assert.equal(queue.cards[0].title, 'review e4');
  assert.equal(queue.cards[0].status, 'due');
  assert.equal(queue.cards[0].dueLabel, 'due now');
  assert.equal(queue.cards[0].opening, 'e4');

  const once = API.drillMark({}, 'opening:e4', 'done', NOW);
  assert.equal(once['opening:e4'].box, 1);
  assert.equal(once['opening:e4'].due, NOW + DAY);
  assert.equal(once['opening:e4'].reps, 1);
  const later = API.reportDrillQueue(archive, once, NOW);
  const e4 = later.cards.find((card) => card.key === 'opening:e4');
  assert.equal(e4.status, 'scheduled');
  assert.equal(e4.dueLabel, 'in 1d');
  assert.equal(later.due, 3);
  assert.equal(later.scheduled, 1);
  assert.equal(later.label, '3 due · 1 scheduled');

  const dueAgain = API.reportDrillQueue(archive, once, NOW + DAY);
  assert.equal(dueAgain.cards.find((card) => card.key === 'opening:e4').status, 'due');
  const twice = API.drillMark(once, 'opening:e4', 'done', NOW + DAY);
  assert.equal(twice['opening:e4'].box, 2);
  assert.equal(twice['opening:e4'].due, NOW + DAY + 3 * DAY);
  const reset = API.drillMark(twice, 'opening:e4', 'again', NOW + 2 * DAY);
  assert.equal(reset['opening:e4'].box, 0);
  assert.equal(reset['opening:e4'].due, NOW + 2 * DAY);
  assert.equal(reset['opening:e4'].lapses, 1);
  assert.equal(reset['opening:e4'].reps, 2);

  const top = API.drillMark({ opening: { box: 5, due: 1, reps: 9, lapses: 2 } }, 'opening', 'done', NOW);
  assert.equal(top.opening.box, 5);
  assert.equal(top.opening.due, NOW + 30 * DAY);

  const empty = API.reportDrillQueue([], {}, NOW);
  assert.equal(empty.total, 0);
  assert.equal(empty.label, 'no drills yet');
  assert.match(empty.detail, /graded moves/);
});

test('drill state is stored per account and junk is discarded', () => {
  const store = new Map();
  const previous = global.localStorage;
  global.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)); },
    removeItem: (key) => { store.delete(key); }
  };
  try {
    assert.equal(API.drillStateKey('Tester'), 'chess-wraith-settings-v1:drills:tester');
    const state = API.drillMark({}, 'phase:middle', 'done', NOW);
    API.saveDrillState('tester', state);
    assert.deepEqual(API.readDrillState('tester'), state);
    assert.deepEqual(API.readDrillState('other'), {});
    store.set(API.drillStateKey('tester'), JSON.stringify({
      'phase:middle': { box: 99, due: 'junk', reps: -2, lapses: 'x' },
      'opening:e4': 'junk',
      __proto__: { box: 1, due: 1 },
      constructor: { box: 1, due: 1 }
    }));
    const cleaned = API.readDrillState('tester');
    assert.deepEqual(cleaned, { 'phase:middle': { box: 5, due: 0, reps: 0, lapses: 0 } });
    store.set(API.drillStateKey('tester'), '{bad json');
    assert.deepEqual(API.readDrillState('tester'), {});
    API.saveDrillState('tester', {});
    assert.equal(store.has(API.drillStateKey('tester')), false);
  } finally {
    global.localStorage = previous;
  }
});

test('the panel paints the drill queue and saves done, again and opening filters', () => {
  const fragments = [
    '10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '40-board.js',
    '45-overlay.js', '50-engine.js', '55-pace.js', '60-analysis.js', '62-report.js',
    '65-afk.js', '70-input.js', '80-panel.js', '90-boot.js'
  ];
  const { window, api, stop } = bootSource(fragments.map((name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8')).join('\n'));
  try {
    api.state.autoPlay = false;
    const view = { ...api.statusView(), reportHistory: archive };
    api.panel.render(view);
    const el = api.panel.el;
    assert.equal(el.drillSamples.textContent, '4 due · 0 scheduled');
    assert.equal(el.drillSummary.textContent, '4 due now');
    assert.equal(el.drillList.querySelectorAll('.drill-row').length, 4);
    assert.equal(el.drillList.querySelector('.drill-row').dataset.key, 'opening:e4');
    assert.match(el.drillList.querySelector('.drill-meta').textContent, /due now · box 0\/5/);
    const first = el.drillList.querySelector('.drill-row');
    first.querySelector('.drill-btn').click();
    assert.equal(el.drillSamples.textContent, '3 due · 1 scheduled');
    assert.equal(el.drillSummary.textContent, '3 due now');
    const saved = JSON.parse(window.localStorage.getItem('chess-wraith-settings-v1:drills:tester'));
    assert.equal(saved['opening:e4'].box, 1);
    assert.equal(el.drillList.querySelector('.drill-row').dataset.key, 'pattern:phase:middle');
    const e4 = [...el.drillList.querySelectorAll('.drill-row')].find((row) => row.dataset.key === 'opening:e4');
    assert.match(e4.querySelector('.drill-meta').textContent, /in 1d · box 1\/5/);
    e4.querySelectorAll('.drill-btn')[1].click();
    assert.equal(JSON.parse(window.localStorage.getItem('chess-wraith-settings-v1:drills:tester'))['opening:e4'].box, 0);
    el.drillList.querySelector('button.drill-title').click();
    assert.equal(el.drillList.querySelectorAll('.drill-row').length, 4);
    assert.equal(el.statsOpening.value, 'e4');
    assert.ok(el.drillList.querySelector('button.drill-title').getAttribute('aria-current') === 'true');
  } finally {
    stop();
  }
});
