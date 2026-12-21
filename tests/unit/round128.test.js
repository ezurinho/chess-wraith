// Round 128: today record. The session counter starts again on every reload and
// on every new run, so the Tune Session card now also shows finished games
// today for this account: `today · 3 games · 2W 1L 0D · 67% won`. One record
// per account keyed by the local date: it rolls over by itself when the day
// changes, takes only real results (win, loss, draw) and never invents games.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragments } = require('./helpers');
const { bootSource } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const api = loadFragments(['65-afk.js'], '{ localDayKey, emptyDay, normalizeDay, addDayResult, todayLine }');
const FRAGMENTS = [
  '10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '40-board.js',
  '45-overlay.js', '50-engine.js', '55-pace.js', '60-analysis.js', '62-report.js',
  '65-afk.js', '70-input.js', '80-panel.js', '90-boot.js'
];

function boot(globals) {
  return bootSource(FRAGMENTS.map(read).join('\n'), globals ? { globals } : {});
}

test('day key uses the local date and the record rolls over at midnight', () => {
  const noon = new Date(2026, 11, 21, 12, 0, 0).getTime();
  const late = new Date(2026, 11, 21, 23, 59, 0).getTime();
  const nextDay = new Date(2026, 11, 22, 0, 1, 0).getTime();
  assert.equal(api.localDayKey(noon), '2026-12-21');
  assert.equal(api.localDayKey(late), '2026-12-21');
  assert.equal(api.localDayKey(nextDay), '2026-12-22');
  const today = api.addDayResult(api.emptyDay('2026-12-21'), 'win', noon);
  assert.deepEqual(api.normalizeDay(today, late), { date: '2026-12-21', games: 1, win: 1, loss: 0, draw: 0 });
  assert.deepEqual(api.normalizeDay(today, nextDay), { date: '2026-12-22', games: 0, win: 0, loss: 0, draw: 0 }, 'a new day starts at zero');
  assert.deepEqual(api.normalizeDay(null, noon), { date: '2026-12-21', games: 0, win: 0, loss: 0, draw: 0 });
});

test('only real results count and the line reads the score in the same order', () => {
  const noon = new Date(2026, 11, 21, 12, 0, 0).getTime();
  let day = api.emptyDay('2026-12-21');
  day = api.addDayResult(day, 'win', noon);
  day = api.addDayResult(day, 'loss', noon);
  day = api.addDayResult(day, 'win', noon);
  assert.deepEqual(day, { date: '2026-12-21', games: 3, win: 2, loss: 1, draw: 0 });
  const same = api.addDayResult(day, 'resign', noon);
  assert.deepEqual(same, day, 'an unknown result changes nothing');
  assert.deepEqual(api.addDayResult(day, '', noon), day);
  assert.equal(api.todayLine(day), 'today · 3 games · 2W 1L 0D · 67% won');
  assert.equal(api.todayLine(api.addDayResult(api.emptyDay('2026-12-21'), 'draw', noon)), 'today · 1 game · 0W 0L 1D · 0% won');
  assert.equal(api.todayLine(api.emptyDay('2026-12-21')), 'today · no finished games yet');
  assert.equal(api.todayLine(null), 'today · no finished games yet');
  assert.equal(api.todayLine({ date: '2026-12-21', games: -4, win: 'x', loss: 2 }), 'today · 2 games · 0W 2L 0D · 0% won', 'garbage is clamped, never negative');
});

test('the Session card shows today in both modes and paints it from the live state', () => {
  const panel = read('80-panel.js');
  const tune = panel.slice(panel.indexOf('<div class="view v-tune">'));
  const sessionCard = tune.slice(tune.indexOf('<span class="card-t">Session</span><span class="card-s">next game, never rematch</span>'));
  const card = sessionCard.slice(0, sessionCard.indexOf('</div>\r\n        <div class="card">') > 0 ? sessionCard.indexOf('</div>\r\n        <div class="card">') : sessionCard.indexOf('</div>\n        <div class="card">'));
  assert.ok(card.includes('data-el="sessionToday"'), 'today line lives in the Tune Session card, visible in Simple and Advanced');
  assert.ok(card.includes('data-el="sessionGames"'), 'next to the game cap');
  assert.ok(!/adv-card/.test(card.slice(0, 80)), 'not an Advanced-only card');
});

test('boot reads the account record, one result bumps it, and the panel paints it', () => {
  const { api: booted, window, stop } = boot();
  try {
    assert.equal(booted.statusView().today, 'today · no finished games yet');
    booted.panel.render(booted.statusView());
    assert.equal(booted.panel.el.sessionToday.textContent, 'today · no finished games yet');
    assert.equal(booted.panel.el.sessionToday.dataset.state, 'idle');
    booted.bumpToday('win');
    booted.bumpToday('loss');
    booted.bumpToday('win');
    const view = booted.statusView();
    assert.equal(view.today, 'today · 3 games · 2W 1L 0D · 67% won');
    booted.panel.render(view);
    assert.equal(booted.panel.el.sessionToday.textContent, 'today · 3 games · 2W 1L 0D · 67% won');
    assert.equal(booted.panel.el.sessionToday.dataset.state, 'played');
    const stored = JSON.parse(window.localStorage.getItem(booted.todayKey()));
    assert.deepEqual(stored, { date: api.localDayKey(Date.now()), games: 3, win: 2, loss: 1, draw: 0 });
    // The scoring path extends the session tally and the day record together.
    assert.match(read('90-boot.js'), /state\.results\[result\] \+= 1;\r?\n\s+bumpToday\(result\);/);
  } finally {
    stop();
  }
});

test('a stored record from yesterday comes back as zero and a stored record from today is kept', () => {
  const { api: booted, window, stop } = boot();
  try {
    const key = booted.todayKey();
    const today = api.localDayKey(Date.now());
    window.localStorage.setItem(key, JSON.stringify({ date: '2001-01-01', games: 9, win: 8, loss: 1, draw: 0 }));
    assert.equal(booted.todayLine(booted.readToday()), 'today · no finished games yet', 'stale day rolls over');
    window.localStorage.setItem(key, JSON.stringify({ date: today, games: 5, win: 3, loss: 1, draw: 1 }));
    assert.equal(booted.todayLine(booted.readToday()), 'today · 5 games · 3W 1L 1D · 60% won');
    window.localStorage.setItem(key, 'not json');
    assert.equal(booted.todayLine(booted.readToday()), 'today · no finished games yet', 'corrupt storage never throws');
  } finally {
    stop();
  }
});
