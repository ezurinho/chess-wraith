// The Stats card must work on the page, not only on a plain object. This test
// mounts the userscript on the Chess.com board markup the panel reads
// (player-component, user-tagline-rating, wc-chess-board) and then drives the
// real Side and Opening selects.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { bootSource } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const FRAGMENTS = [
  '10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '40-board.js',
  '45-overlay.js',
  '50-engine.js', '55-pace.js', '60-analysis.js', '62-report.js', '65-afk.js', '70-input.js',
  '80-panel.js', '90-boot.js'
];
const html = fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'chesscom-post-game.html'), 'utf8');
const KEY = 'chess-wraith-settings-v1:games:tester';

const history = [
  { result: 'loss', moves: 40, myAcpl: 90, color: 'white', opening: 'e4', rating: 1200, at: 1 },
  { result: 'loss', moves: 38, myAcpl: 80, color: 'white', opening: 'e4', rating: 1195, at: 2 },
  { result: 'win', moves: 42, myAcpl: 40, color: 'black', opening: 'd4', rating: 1210, at: 3 },
  { result: 'draw', moves: 36, myAcpl: 30, color: 'black', opening: 'd4', rating: 1215, at: 4 }
];

function boot() {
  return bootSource(FRAGMENTS.map((name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8')).join('\n'), {
    html,
    seed: (store) => store.setItem(KEY, JSON.stringify(history))
  });
}

function choose(window, el, value) {
  el.value = value;
  el.dispatchEvent(new window.Event('change', { bubbles: true }));
}

test('the mounted panel draws the ACPL trend from a Chess.com-shaped page DOM', () => {
  const { window, api, stop } = boot();
  try {
    assert.equal(api.panel.host.isConnected, true, 'the panel is mounted in the page');
    assert.equal(window.document.getElementById('board').className, 'board');
    assert.equal(api.panel.el.statsGames.textContent, '4');
    assert.equal(api.panel.el.statsLength.textContent, '39 moves');
    assert.equal(api.panel.el.statsScore.textContent, '38%');
    assert.equal(api.panel.el.statsAcpl.textContent, '60 cp');
    assert.equal(api.panel.el.statsTrend.textContent, '50 cp better');
    assert.equal(api.panel.el.statsStreak.textContent, '0');
    assert.equal(api.panel.el.statsBestStreak.textContent, '1');
    assert.equal(api.panel.el.statsAfterLoss.textContent, '50% · 2 games');
    assert.equal(api.panel.el.statsFormLine.textContent, 'L L W D · 1.5/4');
    assert.match(api.panel.el.statsFormLine.title, /Oldest to newest/);
    assert.match(api.panel.el.statsFormLine.title, /a draw is half/);
    assert.equal(api.panel.el.statsAfterLoss.title.includes('next game after a loss'), true);
    assert.match(api.panel.el.statsWeekday.textContent, /^[A-Z][a-z]{2} \d+% · \d+ games?$/);
    assert.equal(api.panel.el.statsWeekday.title.includes('Local weekday'), true);
    assert.match(api.panel.el.statsHour.textContent, /^\d{2}:00 · \d+% · \d+ games?$/);
    assert.match(api.panel.el.statsWorstHour.textContent, /^\d{2}:00 · \d+% · \d+ games?$/);
    assert.equal(api.panel.el.statsWorstHour.title.includes('at least two games'), true);
    assert.equal(api.panel.el.hourStrip.querySelectorAll('.hour-cell').length, 6);
    assert.equal(api.panel.el.spread.querySelectorAll('.spread-cell').length, 6);
    assert.equal(api.panel.el.spread.querySelectorAll('.spread-cell:not(.zero)').length, 3);
    assert.equal(api.panel.el.spreadSummary.textContent, 'median 60 · half 30–80');
    assert.equal(api.panel.el.spreadSamples.textContent, '4 games');
    assert.match(api.panel.el.spread.getAttribute('aria-label'), /Median 60 centipawns\. Half the games sit between 30 and 80\. Most games: 80–99/);
    assert.equal(api.panel.el.lengthChart.querySelectorAll('.length-cell').length, 3);
    assert.equal(api.panel.el.lengthChart.querySelectorAll('.length-cell:not(.zero)').length, 2);
    assert.equal(api.panel.el.lengthSummary.textContent, 'best 20–39 · 50%');
    assert.equal(api.panel.el.lengthSamples.textContent, '4 games');
    assert.match(api.panel.el.lengthChart.getAttribute('aria-label'), /Score by game length over 4 games\. under 20 moves: 25% in 2 games\. 20–39 moves: 50% in 2 games\. 40\+ moves: 0% in 0 games/);
    assert.equal(api.panel.el.hourStrip.querySelectorAll('.hour-cell:not(.empty)').length, 1);
    assert.match(api.panel.el.hourStrip.getAttribute('aria-label'), /Score by four-hour window\. Best \d{2}–\d{2}: 38% in 4 games/);
    assert.equal(api.panel.el.ratingChange.textContent, '+15 pts');
    assert.equal(api.panel.el.ratingStart.textContent, '1200');
    assert.equal(api.panel.el.ratingPeak.textContent, '1215');
    assert.equal(api.panel.el.ratingNow.textContent, '1215');
    assert.equal(api.panel.el.ratingPath.querySelectorAll('svg').length, 1);
    assert.equal(api.panel.el.ratingPath.querySelectorAll('polyline.line').length, 1);
    assert.equal(api.panel.el.ratingPath.querySelectorAll('circle.point').length, 4);
    assert.match(api.panel.el.ratingPath.getAttribute('aria-label'), /Rating path over 4 games\. Start 1200\. Peak 1215\. Now 1215\. \+15 points/);
    assert.equal(api.panel.el.ratingPaceValue.textContent, '+5.0 / game');
    assert.match(api.panel.el.ratingPaceNote.textContent, /last 4 rated · 10 pts to 1225 · about 2 games/);
    assert.equal(api.panel.el.statsOpenings.querySelectorAll('.opening-row').length, 2);
    assert.match(api.panel.el.statsOpenings.textContent, /e4/);
    assert.match(api.panel.el.statsOpenings.textContent, /d4/);
    assert.match(api.panel.el.openingCap.textContent, /loss per move/);
    assert.match(api.panel.el.statsOpeningColors.textContent, /white opening/);
    assert.match(api.panel.el.statsOpeningColors.textContent, /e4 0% score/);
    assert.match(api.panel.el.statsOpeningColors.textContent, /black opening/);
    assert.match(api.panel.el.statsOpeningColors.textContent, /d4 75% score/);
    const d4 = [...api.panel.el.statsOpenings.querySelectorAll('.opening-row')]
      .find((row) => row.textContent.includes('d4'));
    assert.equal(d4.tagName, 'BUTTON');
    d4.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    assert.equal(api.panel.el.statsGames.textContent, '2', 'the opening row filters the form');
    assert.equal(api.panel.el.ratingNow.textContent, '1215');
    assert.match(api.panel.el.ratingPaceNote.textContent, /2 rated games · three are needed/);
    assert.equal(api.panel.el.statsOpening.value, 'd4');
    const active = [...api.panel.el.statsOpenings.querySelectorAll('.opening-row')]
      .find((row) => row.getAttribute('aria-current') === 'true');
    assert.equal(active.textContent.includes('d4'), true, 'the active opening keeps a visible state');
  } finally {
    stop();
  }
});

test('a timer repaint reuses the stats nodes when the archive is unchanged', () => {
  const { api, stop } = boot();
  try {
    const side = api.panel.el.statsSides.firstElementChild;
    const opening = api.panel.el.statsOpenings.firstElementChild;
    const hour = api.panel.el.hourStrip.firstElementChild;
    api.panel.render(api.statusView());
    assert.equal(api.panel.el.statsSides.firstElementChild, side, 'the side list was rebuilt');
    assert.equal(api.panel.el.statsOpenings.firstElementChild, opening, 'the opening table was rebuilt');
    assert.equal(api.panel.el.hourStrip.firstElementChild, hour, 'the day strip was rebuilt');
  } finally {
    stop();
  }
});

test('the stats card shows the record for each side', () => {
  const { api, stop } = boot();
  try {
    const rows = api.panel.el.statsSides.querySelectorAll('.side-row');
    assert.equal(rows.length, 2);
    assert.match(api.panel.el.statsSides.textContent, /white0W 0D 2L0% score · 2 games/);
    assert.match(api.panel.el.statsSides.textContent, /black1W 1D 0L75% score · 2 games/);
    assert.equal(api.panel.el.statsSides.getAttribute('aria-label'), 'Record by side');

    api.state.reportHistory = [{ result: 'win', color: 'white', moves: 30, myAcpl: 20, opening: 'e4', at: 5 }];
    api.panel.render(api.statusView());
    assert.equal(api.panel.el.statsSides.querySelectorAll('.side-row').length, 1);
    assert.match(api.panel.el.statsSides.textContent, /white1W 0D 0L100% score · 1 game/);

    api.state.reportHistory = [];
    api.panel.render(api.statusView());
    assert.equal(api.panel.el.statsSides.textContent, 'no side data');

    api.state.reportHistory = null;
    api.panel.render(api.statusView());
    assert.equal(api.panel.el.statsSides.textContent, 'no side data');
  } finally {
    stop();
  }
});

test('the stats card shows the move average and the clock left', () => {
  const { api, stop } = boot();
  try {
    api.state.delayHistory = [3000, 5000];
    api.state.clockSeconds = 180;
    api.panel.render(api.statusView());
    assert.equal(api.panel.el.statsMove.textContent, '4.0s');
    assert.match(api.panel.el.statsMove.title, /last 40 moves/);
    assert.equal(api.panel.el.statsClock.textContent, '3:00');
    assert.match(api.panel.el.statsClock.title, /Clock left/);

    api.state.delayHistory = [];
    api.state.clockSeconds = null;
    api.panel.render(api.statusView());
    assert.equal(api.panel.el.statsMove.textContent, '–');
    assert.equal(api.panel.el.statsClock.textContent, '–');
  } finally {
    stop();
  }
});

test('the opening button switches from leaks to score and back', () => {
  const { api, stop } = boot();
  try {
    const box = api.panel.el.statsOpenings;
    assert.equal(api.panel.el.openingSort.dataset.mode, 'leaks');
    assert.match(box.textContent, /0% won/);

    api.panel.el.openingSort.click();
    assert.equal(api.panel.el.openingSort.dataset.mode, 'score');
    assert.equal(api.panel.el.openingSort.getAttribute('aria-pressed'), 'true');
    assert.match(api.panel.el.openingCap.textContent, /Opening score/);
    assert.match(box.getAttribute('aria-label'), /Openings by score/);
    assert.match(box.textContent, /75% score/);
    assert.match(box.textContent, /1W 1D 0L/);
    assert.equal(box.firstElementChild.textContent.includes('d4'), true, 'd4 scores best first');

    api.panel.el.openingSort.click();
    assert.equal(api.panel.el.openingSort.dataset.mode, 'leaks');
    assert.match(api.panel.el.openingCap.textContent, /loss per move/);
    assert.match(box.getAttribute('aria-label'), /Openings by loss per move/);
    assert.match(box.textContent, /0% won/);
  } finally {
    stop();
  }
});

test('the pace anchor keeps its time class and shows how old the read is', () => {
  const { api, stop } = boot();
  try {
    api.state.clockPeak = 300;
    api.state.clockSeconds = 300;
    api.state.paceProfile = {
      cls: 'blitz',
      at: Date.now() - 3 * 3600e3,
      medianMs: 1600,
      samples: 12,
      phases: { opening: 900, middle: 1600, end: 2200 }
    };
    api.panel.render(api.statusView());
    assert.equal(api.panel.el.pace.textContent, '2s · acct');
    assert.equal(api.panel.el.pace.title, 'pace read 3 hours ago');

    // 60 s is a bullet clock. The blitz median above is not evidence for it,
    // so the anchor falls back to the bullet default and the age goes away.
    api.state.clockPeak = 60;
    api.state.clockSeconds = 60;
    api.panel.render(api.statusView());
    assert.equal(api.panel.el.pace.textContent, '1s · class');
    assert.equal(api.panel.el.pace.title, '');
  } finally {
    stop();
  }
});

test('the Side and Opening selects filter the mounted panel and show an empty state', () => {
  const { window, api, stop } = boot();
  try {
    choose(window, api.panel.el.statsColor, 'black');
    assert.equal(api.panel.el.statsGames.textContent, '2');
    assert.equal(api.panel.el.statsTrend.textContent, '–', 'two games are not a trend');

    choose(window, api.panel.el.statsColor, 'white');
    assert.equal(api.panel.el.statsGames.textContent, '2');

    choose(window, api.panel.el.statsColor, 'all');
    choose(window, api.panel.el.statsOpening, 'e4');
    assert.equal(api.panel.el.statsGames.textContent, '2');
    assert.equal(api.panel.el.statsTrend.textContent, '–');

    choose(window, api.panel.el.statsColor, 'black');
    assert.equal(api.panel.el.statsGames.textContent, '–');
    assert.equal(api.panel.el.statsTrend.textContent, '–');
    assert.equal(api.panel.el.statsForm.textContent, 'no games match');
  } finally {
    stop();
  }
});

test('a new game adds its side and opening to the selects', () => {
  const { window, api, stop } = boot();
  try {
    api.panel.render({
      reportHistory: [
        ...history,
        { result: 'win', moves: 30, myAcpl: 20, color: 'white', opening: 'c4', at: 5 }
      ]
    });
    const values = [...api.panel.el.statsOpening.options].map((option) => option.value);
    assert.deepEqual(values, ['all', 'c4', 'd4', 'e4']);
    assert.equal(api.panel.el.statsGames.textContent, '5');
  } finally {
    stop();
  }
});

test('the live panel names whose move it is and how far the game is', () => {
  const { api, stop } = boot();
  try {
    api.panel.render({ turn: 'w', myTurn: true, turnCertain: true, ply: 24, clock: 41,
      lastMove: 'g1f3' });
    assert.equal(api.panel.el.moveState.textContent, 'your move');
    assert.equal(api.panel.el.moveDetail.textContent, 'move 13 · 41s left');
    assert.equal(api.panel.el.lastMove.textContent, 'g1-f3');
    assert.equal(api.panel.el.moveStatus.dataset.tone, 'you');
    // UCI appends the promotion piece; the panel keeps the standard letter.
    api.panel.render({ turn: 'b', ply: 60, lastMove: 'e7e8q' });
    assert.equal(api.panel.el.lastMove.textContent, 'e7-e8=Q');
    api.panel.render({ turn: 'b', ply: 60 });
    assert.equal(api.panel.el.lastMove.textContent, '–', 'no move list reads as unknown');

    api.panel.render({ turn: 'b', myTurn: false, turnCertain: false, ply: 25 });
    assert.equal(api.panel.el.moveState.textContent, 'turn unreadable');
    assert.equal(api.panel.el.moveStatus.dataset.tone, 'warn');

    api.panel.render({ turn: 'b', myTurn: false, turnCertain: true, ply: 25, clock: 9 });
    assert.equal(api.panel.el.moveState.textContent, 'their move');
    assert.equal(api.panel.el.moveDetail.textContent, 'move 13 · 9s left');

    api.panel.render({});
    assert.equal(api.panel.el.moveState.textContent, 'no board');
    assert.equal(api.panel.el.moveDetail.textContent, 'open a game');
  } finally {
    stop();
  }
});
test('the mounted setup check fills its live status rows', () => {
  const { api, stop } = boot();
  try {
    const box = api.panel.el.doctorRows;
    assert.equal(box.hidden, true);
    assert.equal(box.getAttribute('role'), 'status');
    assert.equal(box.getAttribute('aria-live'), 'polite');
    assert.equal(api.panel.el.doctorBtn.getAttribute('aria-expanded'), 'false');
    api.panel.el.doctorBtn.click();
    assert.equal(box.hidden, false);
    assert.equal(api.panel.el.doctorBtn.getAttribute('aria-expanded'), 'true');
    assert.equal(box.querySelectorAll('.row').length, 15);
    assert.match(box.textContent, /Installed\d+\.\d+\.\d+/);
    assert.match(box.textContent, /Data needed/);
    assert.match(box.textContent, /Rivals/, 'the archive hands over a rivals row');
    assert.match(box.textContent, /Conversion/, 'the archive hands over a conversion row');
  } finally {
    stop();
  }
});
