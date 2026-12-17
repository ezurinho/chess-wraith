// Round 75: the Drill queue card gets a seven-day review forecast, a per-account
// action log and a plain-text copy of the queue. The forecast counts the
// queue's own due dates; the log records every done and again; the copy writes
// the due-first checklist the card shows.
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
  '{ reportDrillQueue, reportDrillForecast, drillQueueText, drillMark, drillMarkWithLog, readDrillLog, saveDrillLog, cleanDrillLog, drillLogKey }'
);

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 17, 12, 0, 0);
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
  }
];

test('the seven-day forecast counts due today and the days ahead from the queue', () => {
  const empty = API.reportDrillForecast(null, NOW);
  assert.deepEqual(empty.days, [0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(empty.label, '–');
  assert.equal(empty.total, 0);

  // Four due drills on an archive that always carries its leak rows: the
  // queue lists all four and every one lands in the today bucket.
  const queue = API.reportDrillQueue(archive, {}, NOW);
  assert.equal(queue.due, 4);
  const forecast = API.reportDrillForecast(queue, NOW);
  assert.equal(forecast.due, 4);
  assert.equal(forecast.days[0], 4, 'late drills land in the today bucket');
  assert.deepEqual(forecast.days.slice(1), [0, 0, 0, 0, 0, 0, 0]);
  assert.equal(forecast.label, '4 due · 0 this week');
  assert.equal(forecast.peak, 0);

  // A drill finished for box 1 is scheduled one day out and moves to the
  // tomorrow bucket, so the week total sees it.
  const oneDay = API.drillMark({}, 'opening:e4', 'done', NOW);
  const q2 = API.reportDrillQueue(archive, oneDay, NOW);
  assert.equal(q2.due, 3);
  const f2 = API.reportDrillForecast(q2, NOW);
  assert.equal(f2.due, 3);
  assert.equal(f2.days[0], 3);
  assert.equal(f2.days[1], 1);
  assert.equal(f2.week, 1);
  assert.equal(f2.label, '3 due · 1 this week');
  assert.equal(f2.peak, 0, 'a tie keeps the earlier day');
});

test('drills past the week are not counted and late ones are flagged', () => {
  const queue = { cards: [
    { key: 'a', due: NOW - 2 * DAY },
    { key: 'b', due: NOW + 2 * DAY + 1000 },
    { key: 'c', due: NOW + 7 * DAY },
    { key: 'd', due: NOW + 8 * DAY },
    { key: 'e', due: 0 }
  ] };
  const f = API.reportDrillForecast(queue, NOW);
  assert.equal(f.days[0], 1);
  assert.equal(f.days[2], 1);
  assert.equal(f.days[7], 1);
  assert.equal(f.late, 1);
  assert.equal(f.total, 3);
  assert.equal(f.week, 2);
  assert.equal(f.label, '1 due · 2 this week');
  const tooFar = API.reportDrillForecast({ cards: [{ key: 'd', due: NOW + 8 * DAY }] }, NOW);
  assert.equal(tooFar.total, 0);
});

test('the action log keeps done and again rows per account, newest last, with junk dropped', () => {
  const store = new Map();
  const previous = global.localStorage;
  global.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)); },
    removeItem: (key) => { store.delete(key); }
  };
  try {
    assert.equal(API.drillLogKey('Tester'), 'chess-wraith-settings-v1:drill-log:tester');
    assert.equal(API.drillLogKey(''), 'chess-wraith-settings-v1:drill-log:anonymous');
    const first = API.drillMarkWithLog({}, [], 'opening:e4', 'done', NOW);
    assert.equal(first.log.length, 1);
    assert.deepEqual(first.log[0], { key: 'opening:e4', action: 'done', at: NOW });
    assert.equal(first.state['opening:e4'].box, 1);
    const second = API.drillMarkWithLog(first.state, first.log, 'opening:e4', 'again', NOW + DAY);
    assert.deepEqual(second.log.map((row) => row.action), ['done', 'again']);
    assert.equal(second.state['opening:e4'].box, 0);

    // An unknown key is not logged, and a bad state does not grow the log.
    const unknown = API.drillMarkWithLog(second.state, second.log, '', 'done', NOW);
    assert.equal(unknown.log.length, 2);
    const junk = API.cleanDrillLog([
      null, 'x', { key: 'a', action: 'done', at: 5 },
      { key: 'b', action: 'bogus', at: 5 }, { key: '', action: 'done', at: 5 },
      { key: 'c', action: 'again', at: -1 }, { key: 'd', action: 'again', at: 'junk' },
      { key: '__proto__', action: 'done', at: 6 }
    ]);
    assert.deepEqual(junk.map((row) => row.key), ['a', '__proto__']);

    API.saveDrillLog('tester', second.log);
    assert.deepEqual(API.readDrillLog('tester').map((row) => row.action), ['done', 'again']);
    assert.deepEqual(API.readDrillLog('other'), []);
    const big = Array.from({ length: 260 }, (_, i) => ({ key: `k${i}`, action: 'done', at: i + 1 }));
    API.saveDrillLog('tester', big);
    const saved = API.readDrillLog('tester');
    assert.equal(saved.length, 200);
    assert.equal(saved[saved.length - 1].key, 'k259');
    assert.equal(saved[0].key, 'k60');
    store.set(API.drillLogKey('tester'), '{bad json');
    assert.deepEqual(API.readDrillLog('tester'), []);
    API.saveDrillLog('tester', []);
    assert.equal(store.has(API.drillLogKey('tester')), false);
  } finally {
    global.localStorage = previous;
  }
});

test('the queue text is the due-first checklist and stays empty without drills', () => {
  assert.equal(API.drillQueueText(null), '');
  assert.equal(API.drillQueueText({ cards: [] }), '');
  const queue = API.reportDrillQueue(archive, {}, NOW);
  const text = API.drillQueueText(queue);
  const lines = text.split('\n');
  assert.equal(lines[0], 'Drill queue: 4 due · 0 scheduled');
  assert.equal(lines[1], '[ ] review e4 · due now · box 0/5');
  assert.equal(lines.length, 5);
  assert.match(text, /\[ \] drill middle game · due now · box 0\/5/);
  const once = API.reportDrillQueue(archive, API.drillMark({}, 'opening:e4', 'done', NOW), NOW);
  assert.match(API.drillQueueText(once), /\[ \] review e4 · in 1d · box 1\/5/);
});

test('the panel paints the forecast, saves the log and the copy button is wired', () => {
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
    assert.ok(el.drillForecast, 'the forecast container exists');
    assert.equal(el.drillForecastBars.children.length, 8, 'today plus seven days');
    assert.equal(el.drillForecastLine.textContent, '4 due · 0 this week');
    assert.match(el.drillForecastWeek.textContent, /^peak day \+0d/);
    assert.match(el.drillForecast.getAttribute('aria-label'), /^Next seven days: today 4, in 1d 0/);
    const today = el.drillForecastBars.children[0];
    assert.equal(today.dataset.today, '1');
    assert.equal(today.querySelector('b').textContent, '4');
    el.drillList.querySelector('.drill-btn').click();
    const savedName = Object.keys(window.localStorage).find((key) => key.includes(':drills:'));
    const logName = Object.keys(window.localStorage).find((key) => key.includes(':drill-log:'));
    const saved = JSON.parse(window.localStorage.getItem(savedName));
    assert.equal(Object.values(saved)[0].box, 1);
    const log = JSON.parse(window.localStorage.getItem(logName));
    assert.equal(log.length, 1);
    assert.equal(log[0].action, 'done');
    assert.equal(el.drillForecastBars.children.length, 8);
    const logRows = Object.keys(window.localStorage).filter((key) => key.includes(':drill-log:'));
    assert.equal(logRows.length, 1, 'the log is saved under its own per-account key');
    assert.equal(JSON.parse(window.localStorage.getItem(logRows[0]))[0].action, 'done');
    assert.equal(el.copyDrills.textContent, 'copy plan');
    assert.equal(el.copyDrills.closest('.card-actions') !== null, true);
  } finally {
    stop();
  }
});
