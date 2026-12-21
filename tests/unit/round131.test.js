// Round 131: copy day. The Tune Session card already shows finished games
// today for this account; the new `copy day` button puts that record on the
// clipboard as one plain line (`chess-wraith day 2026-12-21 · 3 games · 2W 1L
// 0D · 67% won`). No game yet copies nothing and says so, and a stored date
// that is not a plain YYYY-MM-DD is dropped instead of copied.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragments } = require('./helpers');
const { bootSource } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const api = loadFragments(['65-afk.js'], '{ dayCopyText }');
const FRAGMENTS = [
  '10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '40-board.js',
  '45-overlay.js', '50-engine.js', '55-pace.js', '60-analysis.js', '62-report.js',
  '65-afk.js', '70-input.js', '80-panel.js', '90-boot.js'
];

test('dayCopyText builds one line with the day, the games and the score', () => {
  assert.equal(
    api.dayCopyText({ date: '2026-12-21', games: 3, win: 2, loss: 1, draw: 0 }),
    'chess-wraith day 2026-12-21 · 3 games · 2W 1L 0D · 67% won'
  );
  assert.equal(
    api.dayCopyText({ date: '2026-12-21', games: 1, win: 0, loss: 0, draw: 1 }),
    'chess-wraith day 2026-12-21 · 1 game · 0W 0L 1D · 0% won'
  );
  // games counted without a score yet keeps the count and leaves the score out
  assert.equal(api.dayCopyText({ date: '2026-12-21', games: 2 }), 'chess-wraith day 2026-12-21 · 2 games');
});

test('no finished game or a bad date never copies an invented line', () => {
  assert.equal(api.dayCopyText({ date: '2026-12-21', games: 0, win: 0, loss: 0, draw: 0 }), '');
  assert.equal(api.dayCopyText(null), '');
  assert.equal(api.dayCopyText({ date: '2026-12-21', games: -3, win: 'x', loss: 0 }), '');
  assert.equal(
    api.dayCopyText({ date: 'yesterday; rm -rf', games: 2, win: 1, loss: 1 }),
    'chess-wraith day · 2 games · 1W 1L 0D · 50% won'
  );
  assert.equal(
    api.dayCopyText({ date: '2026-12-21', games: -4, win: 'x', loss: 2 }),
    'chess-wraith day 2026-12-21 · 2 games · 0W 2L 0D · 0% won'
  );
});

test('the copy day button lives in the Session card and copies the live day', async () => {
  const panel = read('80-panel.js');
  const tune = panel.slice(panel.indexOf('<div class="view v-tune">'));
  const sessionCard = tune.slice(tune.indexOf('<span class="card-t">Session</span><span class="card-s">next game, never rematch</span>'));
  const card = sessionCard.slice(0, sessionCard.indexOf('</div>\r\n        <div class="card">') > 0 ? sessionCard.indexOf('</div>\r\n        <div class="card">') : sessionCard.indexOf('</div>\n        <div class="card">'));
  assert.ok(card.includes('data-el="copyDay"'), 'copy day button lives in the Tune Session card');
  assert.ok(card.includes('data-el="sessionToday"'), 'right under the today line');
  const { api: booted, window, stop } = bootSource(FRAGMENTS.map(read).join('\n'));
  try {
    let copied = null;
    assert.equal(booted.panel.el.copyDay.textContent, 'copy day');
    assert.ok(booted.panel.el.copyDay.closest('.card-actions') !== null);
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text) => { copied = text; } },
    });
    const click = () => booted.panel.el.copyDay.dispatchEvent(new window.Event('click', { bubbles: true }));
    click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(copied, null, 'an empty day copies nothing');
    assert.match(booted.state.warn, /no finished games today to copy/);
    booted.bumpToday('win');
    booted.bumpToday('loss');
    booted.bumpToday('win');
    click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(copied, `chess-wraith day ${booted.state.today.date} · 3 games · 2W 1L 0D · 67% won`);
    assert.equal(booted.state.warn, 'day copied');
    // the engine handshake landing after the copy must not erase the note
    booted.engine.onReady('ready');
    assert.equal(booted.state.warn, 'day copied');
  } finally {
    stop();
  }
});
