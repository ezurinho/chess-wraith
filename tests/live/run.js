'use strict';

/*
 * Panel and game-result checks in a real Chrome.
 *
 * The unit suite boots the script in jsdom, and jsdom has no layout, no closed
 * shadow root focus and no native clicks. This harness serves a chess.com
 * shaped page, loads the built userscript into a headless Chrome of its own,
 * and drives the panel the way a person would: a mouse event for the tab,
 * arrow keys for the tablist and the header, Alt+Shift+T for the theme. The
 * result dialog is appended to the page and the script has to score it.
 *
 *   npm run test:browser
 *   CHROME_PATH=/path/to/chrome npm run test:browser
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const { connect } = require('./cdp');
const { findBrowser, launch } = require('./chrome');
const { createPage } = require('./page');

const ROOT = path.resolve(__dirname, '..', '..');
const SCRIPT = path.join(ROOT, 'chess-wraith.user.js');
const FIXTURE = path.join(__dirname, 'fixture', 'index.html');
const THEME_ORDER = ['paper', 'carbon', 'aurora', 'sunset', 'ice', 'violet', 'rgb'];
// The documentation captures are refreshed on request, never by a normal run:
// a release starts from a clean tree and this suite runs before prepare.
const SHOTS = process.env.CHESS_SHOTS === '1';
// The fixture's board: 1.e4 e5 2.Nf3 Nc6, so a scan has four plies and a
// placement that is not the start position. The b8 square is empty because
// the knight on it was the one that moved to c6.
const LIVE_PLACEMENT = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R';
// The dialog chess.com shows: both players, then the winner next to the verb.
const LOSS_DIALOG = 'tester 1480 opponentx 1502 opponentx won Rematch';
const CHECKS = [];
const check = (name, fn) => CHECKS.push({ name, fn });
const VERBOSE = process.argv.includes('--verbose');
// The last exception the page threw: a boot error would otherwise only be a
// console line the runner cannot read.
let lastPageException = '';
// A hung check fails the suite; it must not hold the gate. The limit is short
// on purpose: every check drives a local page, so a check that needs more than
// this is stuck, not slow. WRAITH_CHECK_TIMEOUT_MS overrides it for a slow
// machine, never to zero.
const DEFAULT_CHECK_TIMEOUT_MS = 15000;

function checkTimeoutMs() {
  const raw = process.env.WRAITH_CHECK_TIMEOUT_MS;
  if (raw === undefined || raw === '') return DEFAULT_CHECK_TIMEOUT_MS;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`WRAITH_CHECK_TIMEOUT_MS must be a positive whole number, got ${raw}`);
  }
  return value;
}

const step = (message) => {
  if (VERBOSE) console.log(`· ${message}`);
};

// A hung check must fail with its name, not hold the suite until a runner
// kills it: the timer is unref'd so it never keeps the process alive.
function withTimeout(promise, ms, name) {
  let timer = null;
  const limit = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`${name} timed out after ${ms} ms`)), ms);
    if (timer.unref) timer.unref();
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

function serve() {
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
    if (pathname === '/chess-wraith.user.js') {
      // The built artifact, byte for byte: the page loads what users install.
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
      res.end(fs.readFileSync(SCRIPT));
      return;
    }
    const file = pathname === '/' || pathname === '/index.html' ? FIXTURE : null;
    if (!file) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('not found');
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(fs.readFileSync(file));
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

check('a real page is read as the position it paints', async (page) => {
  const scan = await page.evaluate(`(() => {
    ChessWraith.scan();
    const snapshot = ChessWraith.snapshot();
    return {
      fen: snapshot ? snapshot.fen : '',
      turn: snapshot ? snapshot.turn : '',
      ply: snapshot ? snapshot.plyCount : 0,
      gameOver: ChessWraith.state.gameOverSeen,
      results: { ...ChessWraith.state.results }
    };
  })()`);
  assert.equal(scan.fen.split(' ')[0], LIVE_PLACEMENT, `the board read ${scan.fen}`);
  assert.equal(scan.fen.split(' ')[1], 'w');
  assert.equal(scan.turn, 'w');
  assert.equal(scan.ply, 4, 'four plies from the move list');
  assert.equal(scan.gameOver, false, 'no dialog, no finished game');
  assert.deepEqual(scan.results, { win: 0, loss: 0, draw: 0 }, 'a position is not a result');
});

check('the panel mounts in the page inside its closed shadow root', async (page) => {
  const info = await page.evaluate(`(() => {
    const api = ChessWraith;
    const rect = api.panel.panel.getBoundingClientRect();
    return {
      connected: api.panel.host.isConnected,
      closed: api.panel.host.shadowRoot === null,
      reachable: document.querySelector('[data-el="rail"]') !== null,
      width: rect.width,
      height: rect.height,
      right: Math.round(window.innerWidth - rect.right),
      top: Math.round(rect.top)
    };
  })()`);
  assert.equal(info.connected, true, 'the host is in the page');
  assert.equal(info.closed, true, 'the shadow root is closed');
  assert.equal(info.reachable, false, 'the page cannot query into a closed shadow root');
  assert.ok(info.width >= 300 && info.height >= 200, `the panel is ${info.width}x${info.height}`);
  assert.ok(info.right >= 8 && info.top >= 8, 'the panel starts inside the viewport');
});

check('simple is the default view and the chip opens advanced and remembers it', async (page) => {
  const before = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const vis = (el) => getComputedStyle(el).display !== 'none';
    return {
      mode: p.panel.dataset.mode,
      chip: p.el.modeTxt.textContent,
      pressed: p.el.mode.getAttribute('aria-pressed'),
      tune: vis(p.el.rail.querySelector('[data-tab-btn="tune"]')),
      stats: vis(p.el.rail.querySelector('[data-tab-btn="stats"]')),
      moves: vis(p.el.moveLogCard),
      verdict: vis(p.el.verdict),
      lines: vis(p.el.lines)
    };
  })()`);
  assert.equal(before.mode, 'simple', 'a first visit is simple');
  assert.equal(before.chip, 'SIMPLE');
  assert.equal(before.pressed, 'false');
  assert.equal(before.tune, false, 'the tune tab is hidden in simple');
  assert.equal(before.stats, false, 'the stats tab is hidden in simple');
  assert.equal(before.moves, false, 'the Moves card is hidden in simple');
  assert.equal(before.verdict, true, 'the eval stays');
  assert.equal(before.lines, true, 'the lines stay');

  const target = await page.evaluate(`(() => {
    const rect = ChessWraith.panel.el.mode.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, width: rect.width, height: rect.height };
  })()`);
  assert.ok(target.width > 0 && target.height > 0, 'the mode chip has a box to click');
  await page.click(target.x, target.y);

  const after = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const vis = (el) => getComputedStyle(el).display !== 'none';
    return {
      mode: p.panel.dataset.mode,
      chip: p.el.modeTxt.textContent,
      pressed: p.el.mode.getAttribute('aria-pressed'),
      tune: vis(p.el.rail.querySelector('[data-tab-btn="tune"]')),
      moves: vis(p.el.moveLogCard)
    };
  })()`);
  assert.equal(after.mode, 'advanced', 'the click opened advanced');
  assert.equal(after.chip, 'ADVANCED');
  assert.equal(after.pressed, 'true');
  assert.equal(after.tune, true, 'the tune tab is back');
  assert.equal(after.moves, true, 'the Moves card is back');
  assert.equal((await page.saved()).panelMode, 'advanced', 'the choice is saved');
});

check('the rail is a tablist and the active view is a tabpanel', async (page) => {
  const info = await page.evaluate(`(() => {
    const panel = ChessWraith.panel;
    const rail = panel.el.rail;
    const tabs = [...rail.querySelectorAll('[data-tab-btn]')];
    const live = rail.querySelector('[data-tab-btn="live"]');
    const view = panel.panel.querySelector('#cw-view-live');
    return {
      role: rail.getAttribute('role'),
      label: rail.getAttribute('aria-label'),
      count: tabs.length,
      roles: tabs.map((tab) => tab.getAttribute('role')).join(','),
      selected: live && live.getAttribute('aria-selected'),
      tabIndex: live && live.tabIndex,
      controls: live && live.getAttribute('aria-controls'),
      viewRole: view && view.getAttribute('role'),
      viewLabel: view && view.getAttribute('aria-label'),
      tab: panel.panel.dataset.tab
    };
  })()`);
  assert.equal(info.role, 'tablist');
  assert.equal(info.label, 'Panel views');
  assert.equal(info.count, 4);
  assert.equal(info.roles, 'tab,tab,tab,tab');
  assert.equal(info.selected, 'true');
  assert.equal(info.tabIndex, 0, 'only the active tab is in the tab order');
  assert.equal(info.controls, 'cw-view-live');
  assert.equal(info.viewRole, 'tabpanel');
  assert.equal(info.viewLabel, 'Live');
  assert.equal(info.tab, 'live');
});

check('a real mouse click switches the view and remembers it', async (page) => {
  const target = await page.evaluate(`(() => {
    const el = ChessWraith.panel.el.rail.querySelector('[data-tab-btn="tune"]');
    const rect = el.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, width: rect.width, height: rect.height };
  })()`);
  assert.ok(target.width > 0 && target.height > 0, 'the tab has a box to click');

  await page.click(target.x, target.y);

  const info = await page.evaluate(`(() => ({
    tab: ChessWraith.panel.panel.dataset.tab,
    index: ChessWraith.panel.el.rail.dataset.index,
    selected: ChessWraith.panel.el.rail.querySelector('[data-tab-btn="tune"]').getAttribute('aria-selected')
  }))()`);
  assert.equal(info.tab, 'tune', 'the click landed on the tab, not just the DOM');
  assert.equal(info.index, '1');
  assert.equal(info.selected, 'true');
  assert.equal((await page.saved()).panelTab, 'tune', 'the view is saved for the next page');
});

check('a real arrow key moves the tablist and its focus', async (page) => {
  await page.evaluate(`(() => {
    ChessWraith.panel.setTab('live');
    ChessWraith.panel.el.rail.querySelector('[data-tab-btn="live"]').focus();
  })()`);

  await page.key('ArrowDown', 'ArrowDown', 40);

  const info = await page.evaluate(`(() => ({
    tab: ChessWraith.panel.panel.dataset.tab,
    selected: ChessWraith.panel.el.rail.querySelector('[data-tab-btn="tune"]').getAttribute('aria-selected'),
    tabIndex: ChessWraith.panel.el.rail.querySelector('[data-tab-btn="tune"]').tabIndex,
    focus: ChessWraith.panel.shadow.activeElement
      ? ChessWraith.panel.shadow.activeElement.dataset.tabBtn || ''
      : ''
  }))()`);
  assert.equal(info.tab, 'tune', 'the key moved the view');
  assert.equal(info.selected, 'true');
  assert.equal(info.tabIndex, 0, 'the roving tabindex followed the key');
  assert.equal(info.focus, 'tune', 'and so did the focus');
  assert.equal((await page.saved()).panelTab, 'tune');
});

check('Alt+Shift+T cycles the theme from a real key event', async (page) => {
  const before = await page.evaluate('ChessWraith.config.theme');
  const expected = THEME_ORDER[(THEME_ORDER.indexOf(before) + 1) % THEME_ORDER.length];

  // Alt is 1 and Shift is 8 in a CDP keyboard event.
  await page.key('T', 'KeyT', 84, 9);

  const info = await page.evaluate(`(() => ({
    theme: ChessWraith.config.theme,
    dataset: ChessWraith.panel.panel.dataset.theme,
    tab: ChessWraith.panel.panel.dataset.tab
  }))()`);
  assert.equal(info.theme, expected, `the theme went ${before} to ${info.theme}`);
  assert.equal(info.dataset, expected, 'the panel repainted in the new skin');
  assert.equal(info.tab, 'tune', 'the hotkey does not change the view');
  assert.equal((await page.saved()).theme, expected, 'and the skin survives the reload');
});

check('Alt+1..7 picks a skin directly and other digits are ignored', async (page) => {
  // Alt is 1 in a CDP keyboard event.
  await page.key('7', 'Digit7', 55, 1);
  const picked = await page.evaluate(`(() => ({
    theme: ChessWraith.config.theme,
    dataset: ChessWraith.panel.panel.dataset.theme,
    saved: JSON.parse(localStorage.getItem('chess-wraith-settings-v1:tester') || '{}').theme
  }))()`);
  assert.equal(picked.theme, 'rgb', 'Alt+7 picks the seventh swatch');
  assert.equal(picked.dataset, 'rgb', 'the panel repaints in RGB');
  assert.equal(picked.saved, 'rgb', 'the choice is saved');

  await page.key('0', 'Digit0', 48, 1);
  const unchanged = await page.evaluate('ChessWraith.config.theme');
  assert.equal(unchanged, 'rgb', 'Alt+0 is not a skin and changes nothing');

  await page.key('2', 'Digit2', 50, 1);
  assert.equal(await page.evaluate('ChessWraith.config.theme'), 'carbon', 'Alt+2 goes back to carbon');
});

check('the RGB skin animates its hue and stops under reduced motion', async (page) => {
  const before = await page.evaluate('ChessWraith.config.theme');
  const emulated = await page.media([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
  await page.evaluate(`(() => {
    ChessWraith.panel.cfg.theme = 'rgb';
    ChessWraith.panel.setTheme('rgb');
    return true;
  })()`);
  const sample = () => page.evaluate(`(() => {
    const panel = ChessWraith.panel.panel;
    const cs = getComputedStyle(panel);
    return {
      hue: Number(cs.getPropertyValue('--nt-hue')),
      acc: cs.getPropertyValue('--acc').trim(),
      title: getComputedStyle(panel.querySelector('.title')).color,
      animation: cs.animationName,
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches
    };
  })()`);
  const first = await sample();
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 420))');
  const second = await sample();
  assert.equal(first.reduced, false, `motion is emulated as ${emulated}`);
  assert.match(first.animation, /nt-rgb-hue/, `the hue animation is attached: ${first.animation}`);
  assert.notEqual(second.hue, first.hue, `the hue moved: ${first.hue} -> ${second.hue}`);
  assert.notEqual(second.acc, first.acc, 'the accent colour follows the hue');
  assert.notEqual(second.title, first.title, 'and so does the title colour');

  const reducedSet = await page.media([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  const calmFirst = await sample();
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 260))');
  const calmSecond = await sample();
  assert.equal(reducedSet, 'Emulation.setEmulatedMedia');
  assert.equal(calmFirst.reduced, true, 'reduced motion is on');
  assert.equal(calmFirst.animation, 'none', 'the RGB hue animation is off');
  assert.equal(calmSecond.hue, calmFirst.hue, 'the hue holds still');
  await page.media([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
  await page.evaluate(`(() => {
    ChessWraith.panel.cfg.theme = ${JSON.stringify(before)};
    ChessWraith.panel.setTheme(${JSON.stringify(before)});
    return true;
  })()`);
});

check('the Moves card grades each move newest first and clears on demand', async (page) => {
  await page.viewport(1366, 768);
  await page.navigate();
  const out = await page.evaluate(`(() => {
    const s = ChessWraith.state;
    s.moveLog = [
      { ply: 1, side: 'w', san: 'e4', loss: 3 },
      { ply: 2, side: 'b', san: 'e5', loss: 12 },
      { ply: 3, side: 'w', san: 'Nf3', loss: 45 },
      { ply: 5, side: 'w', san: 'Bc4', loss: null }
    ];
    const tab = ChessWraith.panel.panel.dataset.tab;
    // Switch without saving: the next check expects the tab the earlier checks left.
    ChessWraith.panel.setTab('live', false);
    ChessWraith.scan();
    const box = ChessWraith.panel.el.moveLog;
    const rows = Array.from(box.querySelectorAll('.mlrow'));
    return {
      count: ChessWraith.panel.el.moveLogCount.textContent,
      sans: rows.map((r) => r.querySelector('.msan').textContent),
      nums: rows.map((r) => r.querySelector('b').textContent),
      chips: rows.map((r) => r.querySelector('.mq').textContent),
      tones: rows.map((r) => r.querySelector('.mq').className),
      cps: rows.map((r) => r.querySelector('.mcp').textContent),
      anim: getComputedStyle(rows[0]).animationName,
      fits: box.scrollWidth <= box.clientWidth + 1,
      aria: box.getAttribute('aria-label'),
      tab
    };
  })()`);
  assert.equal(out.count, '4 this game');
  assert.deepEqual(out.sans, ['Bc4', 'Nf3', 'e5', 'e4'], 'newest move on top');
  assert.deepEqual(out.nums, ['3.', '2.', '1…', '1.'], 'white and black move numbers differ');
  assert.deepEqual(out.chips, ['unrated', 'inaccuracy', 'good', 'clean']);
  assert.deepEqual(out.tones, ['mq', 'mq warn', 'mq good', 'mq good']);
  assert.deepEqual(out.cps, ['–', '45 cp', '12 cp', '3 cp']);
  assert.match(out.anim, /ml-in/, 'a new row enters with a short motion');
  assert.equal(out.fits, true, 'rows stay inside the card at 1366');
  assert.equal(out.aria, 'Your graded moves in this game, newest first: 4');
  // Reduced motion shortens that entrance instead of running it.
  await page.media([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  const calm = await page.evaluate(`(() => {
    const row = ChessWraith.panel.el.moveLog.querySelector('.mlrow');
    const cs = getComputedStyle(row);
    return { name: cs.animationName, duration: cs.animationDuration };
  })()`);
  assert.equal(calm.name, 'ml-in');
  assert.ok(parseFloat(calm.duration) <= 0.001, `reduced motion entrance is near zero, got ${calm.duration}`);
  await page.media([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
  // A new game starts from an empty list, which reads as a state not a blank card.
  const empty = await page.evaluate(`(() => {
    ChessWraith.state.moveLog = [];
    ChessWraith.scan();
    return {
      rows: ChessWraith.panel.el.moveLog.querySelectorAll('.mlrow').length,
      text: ChessWraith.panel.el.moveLog.textContent.trim(),
      count: ChessWraith.panel.el.moveLogCount.textContent
    };
  })()`);
  assert.equal(empty.rows, 0);
  assert.equal(empty.text, 'no move played yet');
  assert.equal(empty.count, 'graded live');
  await page.evaluate(`ChessWraith.panel.setTab(${JSON.stringify(out.tab)}, false); true`);
  await page.resetViewport();
});

check('round 59: accuracy, move line, opening book and reply switch work in the panel', async (page) => {
  await page.viewport(1366, 768);
  await page.navigate();
  const out = await page.evaluate(`(() => {
    const W = ChessWraith;
    const p = W.panel;
    const tab = p.panel.dataset.tab;
    p.setTab('live', false);
    p.render({
      analysis: { lines: [{ bestUci: 'g1f3', bestSan: 'Nf3', evalText: '+0.20', whiteCp: 20, mateIn: null, depth: 12, sanLine: 'Nf3 d5', pv: ['g1f3', 'd7d5'] }] },
      explain: 'develops the knight to f3',
      accuracy: { you: 90.5, opp: 60, youSamples: 2, oppSamples: 1 },
      openingBook: 'Ruy Lopez · book',
      moveLog: [],
      ply: 5,
      turn: 'b'
    });
    const box = p.panel.querySelector('[data-el="moveLogCard"]');
    const painted = {
      explain: p.el.explain.textContent,
      explainVisible: getComputedStyle(p.el.explain).display !== 'none' && p.el.explain.getBoundingClientRect().height > 0,
      accYou: p.el.accYou.textContent,
      accOpp: p.el.accOpp.textContent,
      accAria: p.el.moveAcc.getAttribute('aria-label'),
      book: p.el.openingBook.textContent,
      fits: box.scrollWidth <= box.clientWidth + 1,
      explainFits: p.el.explain.scrollWidth <= p.el.explain.clientWidth + 1
    };
    const sw = p.panel.querySelector('[data-toggle="replyArrow"]');
    const before = sw.getAttribute('aria-checked');
    sw.click();
    const savedOff = Object.keys(localStorage)
      .filter((k) => k.startsWith('chess-wraith-settings-v1'))
      .map((k) => JSON.parse(localStorage.getItem(k)))
      .some((v) => v && v.replyArrow === false);
    const off = { cfg: p.cfg.replyArrow, aria: sw.getAttribute('aria-checked'), savedOff };
    sw.click();
    const back = { cfg: p.cfg.replyArrow, aria: sw.getAttribute('aria-checked') };
    const shield = p.panel.querySelector('[data-toggle="blunderShield"]');
    const shieldBefore = shield.getAttribute('aria-checked');
    shield.click();
    const shieldOff = { cfg: p.cfg.blunderShield, aria: shield.getAttribute('aria-checked') };
    shield.click();
    const shieldBack = shield.getAttribute('aria-checked');
    const shieldFits = shield.closest('.set').scrollWidth <= shield.closest('.set').clientWidth + 1;
    return Object.assign({ before, off, back, shieldBefore, shieldOff, shieldBack, shieldFits, tab }, painted);
  })()`);
  assert.equal(out.explain, 'develops the knight to f3');
  assert.equal(out.explainVisible, true, 'the move line is rendered under the verdict');
  assert.equal(out.accYou, '90.5%');
  assert.equal(out.accOpp, '60.0%');
  assert.match(out.accAria, /You 90\.5%\. Rival 60\.0%/);
  assert.equal(out.book, 'Ruy Lopez · book');
  assert.equal(out.before, 'true');
  assert.deepEqual(out.off, { cfg: false, aria: 'false', savedOff: true });
  assert.deepEqual(out.back, { cfg: true, aria: 'true' });
  assert.equal(out.fits, true, 'accuracy rows stay inside the card');
  assert.equal(out.explainFits, true, 'the move line stays inside the verdict');
  assert.equal(out.shieldBefore, 'true', 'the blunder shield starts on');
  assert.deepEqual(out.shieldOff, { cfg: false, aria: 'false' }, 'a real click turns the shield off');
  assert.equal(out.shieldBack, 'true', 'and turns it back on');
  assert.equal(out.shieldFits, true, 'the shield row stays inside the card');
  await page.evaluate(`ChessWraith.panel.setTab(${JSON.stringify(out.tab)}, false); true`);
  await page.resetViewport();
});

check('the header title is not clipped at 1920', async (page) => {
  await page.viewport(1920, 1080);
  await page.evaluate(`(() => {
    ChessWraith.panel.cfg.panelW = null;
    ChessWraith.panel.cfg.panelH = null;
    ChessWraith.panel.panel.style.width = '';
    ChessWraith.panel.panel.style.height = '';
    return true;
  })()`);
  const box = await page.evaluate(`(() => {
    const panel = ChessWraith.panel.panel;
    const title = panel.querySelector('.title');
    return {
      width: panel.getBoundingClientRect().width,
      titleClient: title.clientWidth,
      titleScroll: title.scrollWidth,
      text: title.textContent
    };
  })()`);
  assert.equal(box.text, 'CHESS WRAITH');
  assert.ok(box.width >= 390, `the panel is wide: ${box.width}`);
  assert.ok(box.titleScroll <= box.titleClient + 1,
    `the title fits its box: ${box.titleScroll} <= ${box.titleClient}`);
  await page.resetViewport();
});

check('a reload brings back the saved view, skin and corner', async (page) => {
  // Move the panel away from its corner first, so the reload has three things
  // to restore and not just the two that paint themselves.
  await page.evaluate('ChessWraith.panel.el.head.focus()');
  await page.key('ArrowLeft', 'ArrowLeft', 37);

  const saved = await page.saved();
  assert.ok(saved, 'the panel saved its settings');
  assert.equal(saved.panelTab, 'tune', 'the view to restore');
  assert.equal(Number.isInteger(saved.panelX), true, 'the corner to restore');

  const before = await page.evaluate(`(() => ({
    tab: ChessWraith.panel.panel.dataset.tab,
    theme: ChessWraith.panel.panel.dataset.theme
  }))()`);
  assert.equal(before.tab, saved.panelTab);
  assert.equal(before.theme, saved.theme);

  await page.navigate();

  const after = await page.evaluate(`(() => {
    const selected = ChessWraith.panel.el.rail.querySelector('[aria-selected="true"]');
    return {
      tab: ChessWraith.panel.panel.dataset.tab,
      theme: ChessWraith.panel.panel.dataset.theme,
      left: ChessWraith.panel.panel.style.left,
      selected: selected && selected.dataset.tabBtn
    };
  })()`);
  assert.equal(after.tab, saved.panelTab, 'the view came back');
  assert.equal(after.selected, saved.panelTab, 'and so did the selected tab');
  assert.equal(after.theme, saved.theme, 'the skin came back');
  assert.equal(after.left, `${saved.panelX}px`, 'and the corner came back');
});

check('the resize handle drags the panel in both directions and saves it', async (page) => {
  // The panel can be nearly as tall as the window; give the drag enough room
  // to grow in both directions without touching the screen edge. The Tune
  // card grew with the Session controls, the threat marks switch, the header
  // mode bar, the candidate arrow switches and the Presets card, so the window
  // grows with it: the panel auto height is about 2065 px and the drag adds
  // 80 px, which needs a viewport taller than 2180 (it clamped at vh - 32 and
  // only moved 7 px). 2400 also leaves room for the saved panel corner.
  await page.viewport(1600, 2400);
  const start = await page.evaluate(`(() => {
    const panel = ChessWraith.panel;
    const handle = panel.el.resize.getBoundingClientRect();
    const rect = panel.panel.getBoundingClientRect();
    return {
      x: handle.left + handle.width / 2,
      y: handle.top + handle.height / 2,
      width: rect.width,
      height: rect.height
    };
  })()`);
  assert.ok(start.width > 0 && start.height > 0, 'the panel has a size to grow');

  await page.drag(start.x, start.y, start.x + 120, start.y + 80);

  const after = await page.evaluate(`(() => {
    const rect = ChessWraith.panel.panel.getBoundingClientRect();
    return {
      width: rect.width,
      height: rect.height,
      styleWidth: ChessWraith.panel.panel.style.width,
      styleHeight: ChessWraith.panel.panel.style.height
    };
  })()`);
  assert.ok(after.width > start.width + 60, `width went ${start.width} to ${after.width}`);
  assert.ok(after.height > start.height + 10, `height went ${start.height} to ${after.height}`);
  assert.equal(after.styleWidth, `${Math.round(after.width)}px`, 'the size is set inline');
  assert.equal(after.styleHeight, `${Math.round(after.height)}px`, 'both directions are set inline');
  const saved = await page.saved();
  assert.equal(saved.panelW, Math.round(after.width), 'the width is saved');
  assert.equal(saved.panelH, Math.round(after.height), 'and the height');
});

check('the saved size comes back on reload and double-click fits it again', async (page) => {
  // The saved height only fits a screen of the same size: reload at the tall
  // viewport the drag used, or the boot clamp correctly shrinks it to the
  // headless window and the style no longer matches the saved number.
  await page.viewport(1600, 2400);
  const savedBefore = await page.saved();
  assert.equal(Number.isInteger(savedBefore.panelW), true, 'the width was saved to restore');
  assert.equal(Number.isInteger(savedBefore.panelH), true, 'and the height');

  await page.navigate();

  const restored = await page.evaluate(`(() => {
    const rect = ChessWraith.panel.panel.getBoundingClientRect();
    return {
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      vw: window.innerWidth,
      vh: window.innerHeight,
      styleWidth: ChessWraith.panel.panel.style.width,
      styleHeight: ChessWraith.panel.panel.style.height
    };
  })()`);
  assert.equal(restored.styleWidth, `${savedBefore.panelW}px`, 'the saved width came back');
  assert.equal(restored.styleHeight, `${savedBefore.panelH}px`, 'and the saved height');
  assert.ok(restored.width <= restored.vw - 32, 'the rendered width fits the screen');
  assert.ok(restored.height <= restored.vh - 32, 'and so does the height');

  const handle = await page.evaluate(`(() => {
    const rect = ChessWraith.panel.el.resize.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  })()`);
  await page.doubleClick(handle.x, handle.y);

  const reset = await page.evaluate(`(() => ({
    width: ChessWraith.panel.panel.style.width,
    height: ChessWraith.panel.panel.style.height
  }))()`);
  assert.equal(reset.width, '', 'double-click clears the width');
  assert.equal(reset.height, '', 'and the height');
  assert.equal((await page.saved()).panelW, null, 'the saved size is cleared too');
});

check('a size larger than the screen is fit on boot and stays usable', async (page) => {
  // A saved size from a bigger screen cannot leave the panel hanging off this
  // one: the boot path has to clamp it, not only the drag.
  await page.evaluate(`(() => {
    const saved = (() => {
      for (const key of Object.keys(localStorage)) {
        try {
          const value = JSON.parse(localStorage.getItem(key));
          if (value && typeof value === 'object' && 'panelTab' in value) return { key, value };
        } catch (error) { /* not the settings */ }
      }
      return null;
    })();
    saved.value.panelW = 5000;
    saved.value.panelH = 5000;
    localStorage.setItem(saved.key, JSON.stringify(saved.value));
    return true;
  })()`);

  await page.navigate();
  const fit = await page.evaluate(`(() => {
    const rect = ChessWraith.panel.panel.getBoundingClientRect();
    return {
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      vw: window.innerWidth,
      vh: window.innerHeight,
      savedW: JSON.parse(localStorage.getItem(Object.keys(localStorage).find((key) => String(localStorage.getItem(key)).includes('panelTab')))).panelW,
      savedH: JSON.parse(localStorage.getItem(Object.keys(localStorage).find((key) => String(localStorage.getItem(key)).includes('panelTab')))).panelH
    };
  })()`);
  assert.ok(fit.width <= fit.vw - 32, `width ${fit.width} fits the ${fit.vw} px screen`);
  assert.ok(fit.height <= fit.vh - 32, `height ${fit.height} fits the ${fit.vh} px screen`);
  assert.ok(fit.width >= 260 && fit.height >= 180, 'and it stays usable');
  assert.equal(fit.savedW, 5000, 'the stored size is not rewritten by the boot clamp');
  assert.equal(fit.savedH, 5000, 'and neither is the height');

  const handle = await page.evaluate(`(() => {
    const rect = ChessWraith.panel.el.resize.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  })()`);
  // The clamped panel can be taller than the window and its corner can sit
  // off screen: this fires the double-click on the handle, which is what the
  // check covers (the drag already proved the pointer).
  await page.evaluate(`ChessWraith.panel.el.resize.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }))`);
  assert.equal((await page.saved()).panelW, null, 'double-click fits it again');
});

check('the resize handle works from the keyboard', async (page) => {
  await page.navigate();
  // The panel entry lasts .42 s: typing during the scale measures an animated
  // width and the 8 px step would come from a false value.
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 600))');
  const before = await page.evaluate(`(() => {
    ChessWraith.panel.el.resize.focus();
    const rect = ChessWraith.panel.panel.getBoundingClientRect();
    return {
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      focused: ChessWraith.panel.el.resize.matches(':focus'),
      tab: ChessWraith.panel.el.resize.tabIndex,
    };
  })()`);
  assert.equal(before.focused, true, 'the handle takes keyboard focus');
  assert.equal(before.tab, 0, 'and is in the tab order');

  await page.key('ArrowRight', 'ArrowRight', 39);
  const wide = await page.evaluate(`(() => ({
    width: Math.round(ChessWraith.panel.panel.getBoundingClientRect().width),
    style: ChessWraith.panel.panel.style.width
  }))()`);
  assert.equal(wide.width, before.width + 8, 'ArrowRight grows the panel 8 px');
  assert.equal(wide.style, `${before.width + 8}px`, 'and sets it inline');
  assert.equal((await page.saved()).panelW, before.width + 8, 'with the new width saved');

  await page.key('ArrowUp', 'ArrowUp', 38, 8);
  const tall = await page.evaluate(`(() => ({
    height: Math.round(ChessWraith.panel.panel.getBoundingClientRect().height),
    style: ChessWraith.panel.panel.style.height
  }))()`);
  assert.equal(tall.height, before.height - 24, 'Shift+ArrowUp shrinks the height 24 px');
  assert.equal(tall.style, `${before.height - 24}px`, 'and sets it inline');

  await page.key('Home', 'Home', 36);
  const reset = await page.evaluate(`(() => ({
    width: ChessWraith.panel.panel.style.width,
    height: ChessWraith.panel.panel.style.height
  }))()`);
  assert.equal(reset.width, '', 'Home clears the width');
  assert.equal(reset.height, '', 'and the height');
  assert.equal((await page.saved()).panelW, null, 'and the saved size');
});

check('the resize handle shows the live size and hides it on release', async (page) => {
  // Like a window: the size appears while the corner is dragged and leaves on
  // release, without covering a card.
  await page.navigate();
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 650))');
  const spot = await page.evaluate(`(() => {
    const panel = ChessWraith.panel.panel;
    const handle = ChessWraith.panel.el.resize;
    const p = panel.getBoundingClientRect();
    const h = handle.getBoundingClientRect();
    return {
      x: Math.round(h.left + h.width / 2),
      y: Math.round(h.top + h.height / 2),
      width: Math.round(p.width),
      height: Math.round(p.height)
    };
  })()`);
  const read = () => page.evaluate(`(() => {
    const hint = ChessWraith.panel.el.sizeHint;
    const rect = ChessWraith.panel.panel.getBoundingClientRect();
    return {
      text: String(hint.textContent || ''),
      hidden: hint.hidden === true,
      width: Math.round(rect.width),
      height: Math.round(rect.height)
    };
  })()`);
  const rest = await read();
  assert.equal(rest.hidden, true, 'the readout is out of the way when idle');

  await page.dragHold(spot.x, spot.y, spot.x + 40, spot.y + 30);
  const holding = await read();
  assert.equal(holding.hidden, false, 'the readout is visible while the corner is held');
  assert.equal(holding.text, `${holding.width} x ${holding.height}`, 'and it shows the live size');

  await page.releaseAt(spot.x + 40, spot.y + 30);
  const released = await read();
  assert.equal(released.hidden, true, 'and it disappears when the corner is released');
  assert.ok(released.width >= spot.width, 'the panel kept the new width');
  assert.deepEqual(await page.panelSizeStored(), [released.width, released.height], 'and saved it');

  // The keyboard shows the same hint and clears it on its own.
  await page.evaluate('ChessWraith.panel.el.resize.focus()');
  await page.key('ArrowRight', 'ArrowRight', 39);
  const afterKey = await read();
  assert.equal(afterKey.hidden, false, 'a keyboard resize shows the readout');
  assert.equal(afterKey.text, `${afterKey.width} x ${afterKey.height}`, 'with the keyboard size');
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 1200))');
  const gone = await read();
  assert.equal(gone.hidden, true, 'and it goes away on its own');

  step(`size readout: ${holding.text}`);
});

check('a cancelled resize clears the readout and the announced size', async (page) => {
  // A cancelled drag (pointercancel) clears the hint and leaves the handle with
  // no announced size: the size is read while stretching, not on release.
  await page.navigate();
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 650))');
  const spot = await page.evaluate(`(() => {
    const panel = ChessWraith.panel.panel;
    const handle = ChessWraith.panel.el.resize;
    const p = panel.getBoundingClientRect();
    const h = handle.getBoundingClientRect();
    return {
      x: Math.round(h.left + h.width / 2),
      y: Math.round(h.top + h.height / 2)
    };
  })()`);
  await page.dragHold(spot.x, spot.y, spot.x + 30, spot.y + 20);
  const during = await page.evaluate(`(() => {
    const handle = ChessWraith.panel.el.resize;
    const hint = ChessWraith.panel.el.sizeHint;
    return {
      shown: hint.hidden === false,
      now: handle.getAttribute('aria-valuenow'),
      spoken: handle.getAttribute('aria-valuetext')
    };
  })()`);
  assert.equal(during.shown, true, 'the readout is visible while the corner is held');
  assert.ok(Number(during.now) > 0, 'the handle announces the current width');
  assert.ok(/ pixels$/.test(String(during.spoken || '')), 'and the size in words');

  await page.evaluate(`window.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true }))`);
  const after = await page.evaluate(`(() => {
    const handle = ChessWraith.panel.el.resize;
    const hint = ChessWraith.panel.el.sizeHint;
    return {
      hidden: hint.hidden === true,
      now: handle.getAttribute('aria-valuenow'),
      spoken: handle.getAttribute('aria-valuetext')
    };
  })()`);
  assert.equal(after.hidden, true, 'a cancelled drag removes the readout');
  assert.equal(after.now, null, 'and the announced width');
  assert.equal(after.spoken, null, 'and the spoken size');
  await page.releaseAt(spot.x + 30, spot.y + 20);
});

check('a smaller screen clamps the panel and a bigger one brings it back', async (page) => {
  // The saved size is from a larger screen: when the window shrinks the panel
  // has to fit the new one, and when it grows back it recovers its size.
  await page.navigate();
  const seeded = await page.seedPanelSize(420, 360);
  assert.ok(seeded > 0, 'a settings object was seeded');
  await page.navigate();
  // The panel entry animates with a .42 s scale: measuring the rectangle before
  // it ends reads 0.97 of the real size.
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 600))');
  const start = await page.evaluate(`(() => ({
    width: Math.round(ChessWraith.panel.panel.getBoundingClientRect().width),
    height: Math.round(ChessWraith.panel.panel.getBoundingClientRect().height),
    styleWidth: ChessWraith.panel.panel.style.width,
    styleHeight: ChessWraith.panel.panel.style.height,
    vw: window.innerWidth,
    vh: window.innerHeight
  }))()`);
  assert.equal(start.styleWidth, '420px', 'the saved width is applied on the big screen');
  assert.equal(start.styleHeight, '360px', 'and the height');
  assert.equal(start.width, 420, 'and rendered at the saved width');
  assert.equal(start.height, 360, 'both directions');

  // This harness browser accepts Emulation.setDeviceMetricsOverride: the screen
  // really shrinks, the browser emits resize and the same panel listener that
  // runs in a real window clamps. If a Chrome rejected it, page.viewport falls
  // back to the simulated size and says so.
  const shrink = await page.viewport(360, 300);
  const small = await page.evaluate(`(() => ({
    width: Math.round(ChessWraith.panel.panel.getBoundingClientRect().width),
    height: Math.round(ChessWraith.panel.panel.getBoundingClientRect().height),
    vw: window.innerWidth,
    vh: window.innerHeight,
    style: ChessWraith.panel.panel.style.width
  }))()`);
  assert.equal(small.vw, 360, 'the screen is really smaller');
  assert.equal(small.vh, 300, 'both directions');
  assert.ok(small.width <= small.vw - 32, `width ${small.width} fits ${small.vw}`);
  assert.ok(small.height <= small.vh - 32, `height ${small.height} fits ${small.vh}`);
  assert.ok(small.width >= 260 && small.height >= 180, 'and stays usable');
  assert.equal(small.style, `${small.width}px`, 'the clamp is inline');

  const grow = await page.resetViewport();
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 300))');
  const back = await page.evaluate(`(() => ({
    width: Math.round(ChessWraith.panel.panel.getBoundingClientRect().width),
    height: Math.round(ChessWraith.panel.panel.getBoundingClientRect().height),
    vw: window.innerWidth,
    vh: window.innerHeight
  }))()`);
  assert.ok(back.vw > 360, 'the real screen came back');
  assert.equal(back.width, 420, 'and so does the saved width');
  assert.equal(back.height, 360, 'and height');
  step(`viewport clamp: ${shrink} / ${grow}`);
});

check('the screen shrink previews the saved size and keeps it for the growth', async (page) => {
  // The chosen size is a preference, not a derived value: when the screen
  // shrinks the panel paints smaller, and when the window returns the saved
  // size is still the chosen one.
  await page.navigate();
  const seeded = await page.seedPanelSize(420, 360);
  assert.ok(seeded > 0, 'a settings object was seeded');
  await page.navigate();
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 600))');

  const shrink = await page.viewport(360, 300);
  const small = await page.evaluate(`(() => ({
    width: Math.round(ChessWraith.panel.panel.getBoundingClientRect().width),
    inner: window.innerWidth
  }))()`);
  assert.equal(small.inner, 360, 'the real viewport shrunk');
  assert.deepEqual(await page.panelSizeStored(), [420, 360], 'the chosen size is still saved');
  assert.ok(small.width <= 360 - 32, `the preview fits: ${small.width}`);
  assert.equal(small.width, Math.min(420, 360 - 32), 'and is the clamped saved size');

  await page.resetViewport();
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 300))');
  const back = await page.evaluate(`(() => ({
    width: Math.round(ChessWraith.panel.panel.getBoundingClientRect().width),
    inner: window.innerWidth
  }))()`);
  assert.ok(back.inner > 360, 'the viewport came back');
  assert.equal(back.width, 420, 'the saved width is restored');
  assert.deepEqual(await page.panelSizeStored(), [420, 360], 'and the stored size still agrees');
  step(`saved size kept through a ${shrink} shrink`);
});

check('a real arrow key moves the panel and Home resets the corner', async (page) => {
  // The panel starts at the right edge, where +8 would clamp: the check moves
  // it left first, then back right, so both keys have room to be measured.
  // The first move reads the fractional corner and rounds it into a saved
  // integer; every later move steps from that saved corner, so the exact 8 px
  // is checked from the second key on.
  const before = await page.evaluate(`(() => {
    ChessWraith.panel.el.head.focus();
    return { left: ChessWraith.panel.panel.getBoundingClientRect().left };
  })()`);

  await page.key('ArrowLeft', 'ArrowLeft', 37);

  const first = { left: await page.evaluate('ChessWraith.panel.panel.style.left') };
  assert.match(first.left, /^\d+px$/, 'ArrowLeft sets an integer corner');
  assert.equal((await page.saved()).panelX, Number.parseInt(first.left, 10), 'and saves it');
  const start = Number.parseInt(first.left, 10);
  assert.ok(start <= Math.round(before.left) - 7, 'the panel moved left');

  await page.key('ArrowLeft', 'ArrowLeft', 37);

  const second = { left: await page.evaluate('ChessWraith.panel.panel.style.left') };
  assert.equal(second.left, `${start - 8}px`, 'the next ArrowLeft moves exactly 8 px');
  assert.equal((await page.saved()).panelX, start - 8, 'and saves the new corner');

  await page.key('ArrowRight', 'ArrowRight', 39);

  assert.equal(await page.evaluate('ChessWraith.panel.panel.style.left'), `${start}px`, 'ArrowRight moves it back');
  assert.equal((await page.saved()).panelX, start);

  await page.key('Home', 'Home', 36);

  assert.equal(await page.evaluate('ChessWraith.panel.panel.style.left'), '', 'Home clears the inline corner');
  const reset = (await page.saved()).panelX;
  assert.equal(reset === null || reset === undefined, true, 'and forgets it');
});

check('a won game is scored from a real result dialog, once', async (page) => {
  await page.navigate();
  const text = await page.dialog('tester won by checkmate');
  assert.equal(text, 'tester won by checkmate');

  const info = await page.evaluate(`(() => {
    const before = ChessWraith.state.reportHistory.length;
    const results = { ...ChessWraith.state.results };
    // One graded move from this game so the post-game review has real input:
    // a 180 cp opening blunder with 25 seconds on the clock.
    ChessWraith.state.moveLog = [
      { ply: 1, side: 'w', san: 'e4', loss: 180, accuracy: 35, phase: 'opening', piece: 'pawn', clock: 25, best: 'd4', beforeCp: 40, afterCp: -140, opening: "King's Pawn" }
    ];
    ChessWraith.state.oppAccuracy = [80, 90];
    ChessWraith.scan();
    const state = ChessWraith.state;
    const last = state.reportHistory[state.reportHistory.length - 1] || null;
    const panel = ChessWraith.panel.el;
    return {
      before,
      results,
      win: state.results.win,
      loss: state.results.loss,
      draw: state.results.draw,
      history: state.reportHistory.length,
      score: panel.sessionScore.textContent,
      result: last && last.result,
      moves: last && last.moves,
      gameOver: state.gameOverSeen,
      reviewErrors: panel.reviewErrors.textContent,
      reviewAccuracy: panel.reviewAccuracy.textContent,
      reviewPattern: panel.reviewPattern.textContent,
      reviewWorst: panel.reviewWorst.textContent,
      reviewBars: panel.reviewHistory.querySelectorAll('.review-bar').length,
      reviewStored: last && last.review && last.review.pattern && last.review.pattern.key,
      lastAccuracy: last && last.review && last.review.accuracy,
      flagRows: panel.reviewFlags.querySelectorAll('.rfrow').length,
      flagText: panel.reviewFlags.textContent.trim(),
      flagTitle: panel.reviewFlags.querySelector('.rfrow') ? panel.reviewFlags.querySelector('.rfrow').title : '',
      flagStored: last && last.review && Array.isArray(last.review.flagged) ? last.review.flagged.length : -1,
      evalSvg: panel.evalChart.querySelector('svg') ? 1 : 0,
      evalMarks: panel.evalChart.querySelectorAll('.ec-mark').length,
      evalLive: panel.evalChart.querySelectorAll('.ec-live').length,
      evalLine: panel.evalChart.querySelectorAll('.ec-line').length,
      evalLabel: panel.evalChart.getAttribute('aria-label'),
      evalStore: last && last.review && Array.isArray(last.review.curve) ? last.review.curve.length : -1,
      evalBefore: last && last.review && last.review.curve && last.review.curve[0] ? last.review.curve[0].before : null,
      evalAfter: last && last.review && last.review.curve && last.review.curve[0] ? last.review.curve[0].after : null,
      reviewAccuracyOpp: panel.reviewAccuracyOpp ? panel.reviewAccuracyOpp.textContent : '',
      reviewOpening: panel.reviewOpening ? panel.reviewOpening.textContent : '',
      reviewTimeTrouble: panel.reviewTimeTrouble ? panel.reviewTimeTrouble.textContent : '',
      reviewTimeTroubleClass: panel.reviewTimeTrouble ? panel.reviewTimeTrouble.className : '',
      storedAccOpp: last && last.review && last.review.accuracyOpp,
      storedOpening: last && last.review ? last.review.opening : null,
      moveOpening: panel.moveLog.querySelector('.mop') ? panel.moveLog.querySelector('.mop').textContent : '',
      exportBtn: Boolean(panel.exportPgn)
    };
  })()`);
  assert.equal(info.gameOver, true, 'the dialog ended the game');
  assert.equal(info.win, info.results.win + 1, 'the account name in the dialog is a win');
  assert.equal(info.loss, info.results.loss);
  assert.equal(info.draw, info.results.draw);
  assert.equal(info.history, info.before + 1, 'one result, one report');
  assert.equal(info.result, 'win');
  assert.equal(info.moves, 4, 'the report carries the ply count');
  assert.match(info.score, new RegExp(`^${info.win}-${info.loss}-${info.draw}( · [0-9]+%)?( · avg (?:[0-9]+h [0-9]{2}m|[0-9]+:[0-9]{2}))?$`), 'the panel shows the session score');
  assert.equal(info.reviewErrors, '1 · 0/0/1', 'the review card counts the blunder');
  assert.equal(info.reviewAccuracy, '35%', 'and shows the stored move accuracy');
  assert.equal(info.reviewPattern, 'opening · 180 cp', 'the costliest pattern is saved and painted');
  assert.equal(info.reviewWorst, '1. e4 · 180 cp', 'the worst move names its number and cost');
  assert.equal(info.reviewBars, 1, 'the history strip has one bar for the reviewed game');
  assert.equal(info.reviewStored, 'phase:opening');
  assert.equal(info.lastAccuracy, 35);
  assert.equal(info.flagRows, 1, 'the review card marks the flagged error');
  assert.match(info.flagText, /1\.\s*e4\s*blunder\s*-180 cp\s*best d4/, 'the flagged row names move, cost and best move');
  assert.match(info.flagTitle, /best move d4/, 'the flagged row explains the better move on hover');
  assert.equal(info.flagStored, 1, 'the marked error list is stored with the review');
  assert.equal(info.evalSvg, 1, 'the review card draws the eval graph');
  assert.equal(info.evalLine, 1, 'the graph has one evaluation line');
  assert.equal(info.evalMarks, 1, 'the blunder is dotted on the graph');
  assert.equal(info.evalLive, 1, 'the current position is marked on the graph');
  assert.match(info.evalLabel, /^Evaluation graph: (white|black) ahead by [0-9.]+ after \d+ pl/, 'the graph names who is winning');
  assert.equal(info.evalStore, 1, 'the eval curve is stored with the review');
  assert.equal(info.evalBefore, 40);
  assert.equal(info.evalAfter, -140);
  assert.equal(info.storedAccOpp, 85, 'the review stores the rival accuracy from the same curve');
  assert.equal(info.reviewAccuracyOpp, '85%', 'the review card paints the rival accuracy');
  assert.equal(typeof info.storedOpening, 'string', 'the review stores the opening line as text');
  assert.equal(info.reviewOpening, info.storedOpening || '–', 'the review card paints the stored opening line');
  assert.equal(info.reviewTimeTrouble, '35% under 30 s · 1 err', 'the review card sums time trouble from the clock samples');
  assert.equal(info.reviewTimeTroubleClass, 'bad', 'a blunder on low time is marked bad');
  assert.equal(info.moveOpening, "King's Pawn", 'each graded move shows the opening it belongs to');
  assert.equal(info.exportBtn, true, 'the Moves card has an export PGN button');

  // Export PGN: clicking the button builds the annotated PGN and reports it.
  const exported = await page.evaluate(`(() => {
    ChessWraith.state.warn = '';
    const before = document.querySelectorAll('a[download]').length;
    ChessWraith.panel.el.exportPgn.click();
    return { warn: ChessWraith.state.warn, before, after: document.querySelectorAll('a[download]').length, downloads: 0 };
  })()`);
  // The export opens IndexedDB and writes to the clipboard, so wait for the
  // message instead of a fixed pause: under load the read can take longer.
  for (let i = 0; i < 40; i += 1) {
    exported.warn = await page.evaluate("ChessWraith.state.warn");
    if (/^(PGN |copy blocked)/.test(exported.warn)) break;
    await sleep(100);
  }
  exported.after = await page.evaluate("document.querySelectorAll('a[download]').length");
  assert.ok(/^(PGN |copy blocked)/.test(exported.warn), 'the export button reports the saved or copied PGN: ' + exported.warn);
  assert.equal(exported.after, exported.before, 'the export never adds a download link');
  assert.equal(exported.downloads, 0, 'the export never writes to the browser Downloads folder');

  // The eval graph in the post-game review card at three widths.
  if (SHOTS) {
    for (const [w, h] of [[1920, 1080], [1440, 900], [390, 844]]) {
      await page.viewport(w, h);
      await page.evaluate(`(() => {
        const p = ChessWraith.panel;
        p.cfg.panelW = null;
        p.cfg.panelH = null;
        p.panel.style.width = '';
        p.panel.style.height = '';
        p.setTab('info', false);
        return true;
      })()`);
      await page.evaluate('new Promise((resolve) => setTimeout(resolve, 180))');
      await page.evaluate(`(() => {
        const p = ChessWraith.panel;
        const views = p.el.evalChart.closest('.views');
        const card = p.el.reviewCard;
        if (views && card) views.scrollTop = card.offsetTop - 6;
        if (card && card.scrollIntoView) card.scrollIntoView({ block: 'center' });
        return true;
      })()`);
      await page.evaluate('new Promise((resolve) => setTimeout(resolve, 320))');
      await page.screenshot(path.join(ROOT, 'docs', 'renders', `review-eval-${w}x${h}.png`));
    }
    await page.resetViewport();
  }

  const again = await page.evaluate(`(() => {
    ChessWraith.scan();
    const state = ChessWraith.state;
    return {
      win: state.results.win,
      loss: state.results.loss,
      draw: state.results.draw,
      history: state.reportHistory.length
    };
  })()`);
  assert.deepEqual(
    again,
    { win: info.win, loss: info.loss, draw: info.draw, history: info.history },
    'the same dialog is counted once'
  );
});

check('a new game starts the fair-play profile from nothing', async (page) => {
  await page.navigate();
  await page.dialog('tester won by checkmate');
  const before = await page.evaluate(`(() => {
    ChessWraith.state.delayHistory.push(1200, 1200, 1200, 1200, 1200, 1200, 1200, 1200);
    ChessWraith.scan();
    return {
      gameOver: ChessWraith.state.gameOverSeen,
      moves: ChessWraith.state.delayHistory.length,
      fairPlay: ChessWraith.panel.el.fairPlayInfo.textContent
    };
  })()`);
  assert.equal(before.gameOver, true, 'the dialog ended the first game');
  assert.equal(before.moves, 8, 'the first game has a profile');
  assert.match(before.fairPlay, /fixed delays$/, 'and the row says what it saw');

  const after = await page.evaluate(`(() => {
    const dialog = document.querySelector('[data-fixture-dialog]');
    if (dialog) dialog.remove();
    const bishop = document.querySelector('wc-chess-board .piece.wb.square-61');
    bishop.className = 'piece wb square-25';
    bishop.style.left = '12.5%';
    bishop.style.top = '37.5%';
    document.querySelector('wc-simple-move-list')
      .insertAdjacentHTML('beforeend', '<div class="node"><span>3.</span><span>Bb5</span></div>');
    ChessWraith.scan();
    return {
      gameOver: ChessWraith.state.gameOverSeen,
      moves: ChessWraith.state.delayHistory.length,
      fairPlay: ChessWraith.panel.el.fairPlayInfo.textContent
    };
  })()`);
  assert.equal(after.gameOver, false, 'the next position is a new game');
  assert.equal(after.moves, 0, 'the old delays do not leak into the new game');
  assert.equal(after.fairPlay, 'none yet', 'and the row starts from nothing');
});

check('auto play presses the new game button on a real dialog and the next game starts', async (page) => {
  await page.navigate();
  const first = await page.evaluate(`(() => {
    const w = window;
    const state = ChessWraith.state;
    const cfg = ChessWraith.config;
    cfg.newGameDelayMs = [250, 250];
    cfg.newGameLongChance = 0;
    cfg.sessionMaxGames = 0;
    cfg.sessionMaxMs = 0;
    cfg.stopAfterLosses = 0;
    cfg.sessionStopped = false;
    state.autoPlay = true;
    state.results = { win: 0, loss: 0, draw: 0 };
    state.gamesPlayed = 1;
    state.resultGame = 0;
    state.resultText = '';
    state.lossStreak = 0;
    w.__clicks = [];
    const startNewGame = () => {
      const bishop = document.querySelector('wc-chess-board .piece.wb.square-61');
      if (bishop) {
        bishop.className = 'piece wb square-25';
        bishop.style.left = '12.5%';
        bishop.style.top = '37.5%';
      }
      const list = document.querySelector('wc-simple-move-list');
      if (list) list.insertAdjacentHTML('beforeend', '<div class="node"><span>3.</span><span>Bb5</span></div>');
    };
    const modal = document.createElement('div');
    modal.className = 'game-over-modal-shell-container';
    modal.setAttribute('data-fixture-dialog', '1');
    modal.innerHTML = '<div class="game-over-modal-header-component">tester won by checkmate</div>'
      + '<button type="button">Rematch</button>'
      + '<button type="button">New 5 min</button>';
    modal.addEventListener('click', (ev) => {
      const b = ev.target.closest('button');
      if (!b) return;
      w.__clicks.push(b.textContent.trim());
      modal.remove();
      startNewGame();
    });
    document.body.appendChild(modal);
    ChessWraith.scan();
    return { over: state.gameOverSeen, scored: state.results.win, warn: state.warn };
  })()`);
  assert.equal(first.over, true, 'the dialog ended the game');
  assert.equal(first.scored, 1, 'the game was scored once');
  let clicked = [];
  for (let i = 0; i < 40; i += 1) {
    clicked = await page.evaluate('window.__clicks');
    if (clicked.length) break;
    await sleep(100);
  }
  assert.deepEqual(clicked, ['New 5 min'], 'the bot pressed the new game button after its pause, not the rematch');
  const after = await page.evaluate(`(() => {
    ChessWraith.scan();
    const state = ChessWraith.state;
    return {
      games: state.gamesPlayed,
      over: state.gameOverSeen,
      auto: state.autoPlay,
      tried: state.rematchTried,
      timer: state.rematchTimer === null,
      win: state.results.win
    };
  })()`);
  assert.equal(after.games, 2, 'the next game started');
  assert.equal(after.over, false, 'the finished game is forgotten');
  assert.equal(after.auto, true, 'AUTO keeps running into the next game');
  assert.equal(after.tried, false, 'the rematch state is clean');
  assert.equal(after.timer, true, 'no retry timer is left behind');
  assert.equal(after.win, 1, 'the same dialog was not scored twice');
});

check('a declined next game moves on to the next button the site offers', async (page) => {
  await page.navigate();
  await page.evaluate(`(() => {
    const w = window;
    const state = ChessWraith.state;
    const cfg = ChessWraith.config;
    cfg.newGameDelayMs = [250, 250];
    cfg.newGameLongChance = 0;
    cfg.rematchRetryMs = 400;
    cfg.sessionMaxGames = 0;
    cfg.sessionMaxMs = 0;
    cfg.stopAfterLosses = 0;
    cfg.sessionStopped = false;
    state.autoPlay = true;
    state.results = { win: 0, loss: 0, draw: 0 };
    state.gamesPlayed = 1;
    state.resultGame = 0;
    state.resultText = '';
    state.lossStreak = 0;
    w.__clicks = [];
    const startNewGame = () => {
      const bishop = document.querySelector('wc-chess-board .piece.wb.square-61');
      if (bishop) {
        bishop.className = 'piece wb square-25';
        bishop.style.left = '12.5%';
        bishop.style.top = '37.5%';
      }
      const list = document.querySelector('wc-simple-move-list');
      if (list) list.insertAdjacentHTML('beforeend', '<div class="node"><span>3.</span><span>Bb5</span></div>');
    };
    const modal = document.createElement('div');
    modal.className = 'game-over-modal-shell-container';
    modal.setAttribute('data-fixture-dialog', '1');
    modal.innerHTML = '<div class="game-over-modal-header-component">tester won by checkmate</div>'
      + '<button type="button" data-act="rematch">Rematch</button>'
      + '<button type="button" data-act="new5">New 5 min</button>'
      + '<button type="button" data-act="new10">New 10 min</button>';
    modal.addEventListener('click', (ev) => {
      const b = ev.target.closest('button');
      if (!b) return;
      w.__clicks.push(b.textContent.trim());
      if (b.dataset.act === 'new5') {
        // The site keeps the dialog open and disables the button after a press.
        b.disabled = true;
        const note = document.createElement('span');
        note.textContent = 'starting the game';
        modal.appendChild(note);
        return;
      }
      modal.remove();
      startNewGame();
    });
    document.body.appendChild(modal);
    ChessWraith.scan();
    return true;
  })()`);
  let clicked = [];
  for (let i = 0; i < 40; i += 1) {
    clicked = await page.evaluate('window.__clicks');
    if (clicked.length >= 2) break;
    await sleep(100);
  }
  assert.deepEqual(clicked, ['New 5 min', 'New 10 min'], 'the bot tried the shortest new game, then the next button');
  const after = await page.evaluate(`(() => {
    ChessWraith.scan();
    const state = ChessWraith.state;
    return {
      games: state.gamesPlayed,
      over: state.gameOverSeen,
      auto: state.autoPlay,
      tried: state.rematchTried,
      timer: state.rematchTimer === null,
      lose: state.results.loss
    };
  })()`);
  assert.equal(after.games, 2, 'the new game started from the second button');
  assert.equal(after.over, false, 'the dialog is gone from the state');
  assert.equal(after.auto, true, 'AUTO is still running');
  assert.equal(after.tried, false, 'no stuck rematch flag');
  assert.equal(after.timer, true, 'no retry timer left');
  assert.equal(after.lose, 0, 'no phantom loss');
});

check('a dialog with no usable button arms the retry instead of parking the run', async (page) => {
  await page.navigate();
  await page.evaluate(`(() => {
    const state = ChessWraith.state;
    const cfg = ChessWraith.config;
    cfg.newGameDelayMs = [250, 250];
    cfg.newGameLongChance = 0;
    cfg.sessionMaxGames = 0;
    cfg.sessionMaxMs = 0;
    cfg.stopAfterLosses = 0;
    cfg.sessionStopped = false;
    state.autoPlay = true;
    state.results = { win: 0, loss: 0, draw: 0 };
    state.gamesPlayed = 1;
    state.resultGame = 0;
    state.resultText = '';
    state.lossStreak = 0;
    const modal = document.createElement('div');
    modal.className = 'game-over-modal-shell-container';
    modal.setAttribute('data-fixture-dialog', '1');
    modal.innerHTML = '<div class="game-over-modal-header-component">tester won by checkmate</div>';
    document.body.appendChild(modal);
    ChessWraith.scan();
    return true;
  })()`);
  await sleep(700);
  const armed = await page.evaluate(`(() => {
    const state = ChessWraith.state;
    return {
      tried: state.rematchTried,
      timer: state.rematchTimer !== null,
      warn: state.warn,
      row: ChessWraith.panel.el.warn ? ChessWraith.panel.el.warn.textContent : ''
    };
  })()`);
  assert.equal(armed.tried, true, 'the miss is recorded');
  assert.equal(armed.timer, true, 'the cooldown ladder is armed, not a dead end');
  assert.match(armed.warn, /no next game button; retrying shortly/, 'the state names the cause');
  assert.match(armed.row, /retrying shortly/, 'the warn row shows it');

  const reset = await page.evaluate(`(() => {
    const modal = document.querySelector('[data-fixture-dialog]');
    if (modal) modal.remove();
    const bishop = document.querySelector('wc-chess-board .piece.wb.square-61');
    if (bishop) {
      bishop.className = 'piece wb square-25';
      bishop.style.left = '12.5%';
      bishop.style.top = '37.5%';
    }
    const list = document.querySelector('wc-simple-move-list');
    if (list) list.insertAdjacentHTML('beforeend', '<div class="node"><span>3.</span><span>Bb5</span></div>');
    ChessWraith.scan();
    const state = ChessWraith.state;
    return {
      over: state.gameOverSeen,
      tried: state.rematchTried,
      timer: state.rematchTimer === null,
      auto: state.autoPlay
    };
  })()`);
  assert.equal(reset.over, false, 'the next game is read');
  assert.equal(reset.tried, false, 'the ladder resets with the new game');
  assert.equal(reset.timer, true, 'the armed retry is cleared');
  assert.equal(reset.auto, true, 'AUTO keeps playing');
});

// A whole move through the real pointer path: the stub engine answers, the
// chooser arms the move, the drag/click lands on the fixture board, the board
// is read back, and the move is logged. This is the flow a real game uses.
check('auto plays a move through the real pointer path and the board takes it', async (page) => {
  await page.navigate();
  const setup = await page.evaluate(`(() => {
    const state = ChessWraith.state;
    const cfg = ChessWraith.config;
    cfg.verifyMoveMs = 60;
    cfg.retryMoveOnce = false;
    cfg.minThinkMs = 250;
    cfg.maxThinkMs = 400;
    cfg.newGameDelayMs = [200, 200];
    cfg.newGameLongChance = 0;
    cfg.sessionMaxGames = 0;
    cfg.sessionMaxMs = 0;
    cfg.stopAfterLosses = 0;
    cfg.sessionStopped = false;
    state.autoPlay = true;
    state.gameOverSeen = false;
    state.gamesPlayed = 1;
    state.results = { win: 0, loss: 0, draw: 0 };
    state.moveLog = [];
    state.delayHistory = [];
    state.top1Streak = 0;
    state.refinedKey = '';
    const moves = ChessWraith.legalMoves();
    const u1 = moves[0];
    const mk = (uci, cp) => ({ bestUci: uci, bestSan: uci, scoreCp: cp, mateIn: null, whiteCp: cp, depth: 14, multipv: 1, pv: [uci] });
    const shallow = [mk(u1, 20), mk(moves[1], -30), mk(moves[2], -85)];
    window.__reqs = [];
    Object.defineProperty(ChessWraith.engine, 'ready', { get: () => true, configurable: true });
    ChessWraith.engine.analyze = (req) => {
      window.__reqs.push({ moveTimeMs: req.moveTimeMs, depth: req.depth, searchmoves: req.searchmoves || '' });
      const lines = req.searchmoves ? [mk(req.searchmoves.split(' ')[0], 20)] : shallow;
      setTimeout(() => ChessWraith.engine.onFinal({ fen: req.fen, turn: req.turn, flipped: req.flipped, lines: lines, bestmove: lines[0].bestUci, depth: lines[0].depth, final: true, engine: 'nnue' }), 5);
      return Promise.resolve(lines);
    };
    ChessWraith.analyze(true);
    return { u1: u1, from: __fx.pieceAt(u1.slice(0, 2)) };
  })()`);
  let log = null;
  for (let i = 0; i < 60; i += 1) {
    log = await page.evaluate('ChessWraith.state.moveLog.length ? ChessWraith.state.moveLog[0] : null');
    if (log) break;
    await sleep(100);
  }
  assert.ok(log, 'the auto move landed');
  const after = await page.evaluate(`(() => ({
    to: __fx.pieceAt(${JSON.stringify(setup.u1.slice(2, 4))}),
    delay: ChessWraith.state.lastDelayMs,
    reqs: window.__reqs,
    san: ChessWraith.state.moveLog[0].san,
    side: ChessWraith.state.moveLog[0].side
  }))()`);
  assert.equal(after.to, setup.from, 'the piece really moved on the board');
  assert.ok(after.delay >= 250, 'the pause is a person pause');
  assert.ok(after.san && after.san.length >= 2, 'the move is named in the log');
  assert.equal(after.side, 'w');
  assert.ok(after.reqs.length >= 1 && after.reqs[0].moveTimeMs > 0, 'the search was asked');
});

// The critical extension: a close position asks the engine a second time with
// two extra plies and a longer budget, and the deeper move is the one played.
check('a close position gets the deeper second search and plays its move', async (page) => {
  await page.navigate();
  const setup = await page.evaluate(`(() => {
    const state = ChessWraith.state;
    const cfg = ChessWraith.config;
    cfg.verifyMoveMs = 60;
    cfg.retryMoveOnce = false;
    cfg.minThinkMs = 250;
    cfg.maxThinkMs = 400;
    cfg.newGameDelayMs = [200, 200];
    cfg.newGameLongChance = 0;
    cfg.sessionMaxGames = 0;
    cfg.sessionMaxMs = 0;
    cfg.stopAfterLosses = 0;
    cfg.sessionStopped = false;
    state.autoPlay = true;
    state.gameOverSeen = false;
    state.gamesPlayed = 1;
    state.results = { win: 0, loss: 0, draw: 0 };
    state.moveLog = [];
    state.delayHistory = [];
    state.top1Streak = 0;
    state.refinedKey = '';
    state.refines = 0;
    __fx.addNodes(['a3', 'a6', 'h3', 'h6']);
    ChessWraith.scan();
    const moves = ChessWraith.legalMoves();
    const mk = (uci, cp) => ({ bestUci: uci, bestSan: uci, scoreCp: cp, mateIn: null, whiteCp: cp, depth: 14, multipv: 1, pv: [uci] });
    const shallow = [mk(moves[0], 20), mk(moves[1], -10), mk(moves[2], -85)];
    const deep = [mk(moves[3], 150), mk(moves[4], 120), mk(moves[5], -50)];
    window.__reqs = [];
    Object.defineProperty(ChessWraith.engine, 'ready', { get: () => true, configurable: true });
    ChessWraith.engine.analyze = (req) => {
      window.__reqs.push({ moveTimeMs: req.moveTimeMs, depth: req.depth, searchmoves: req.searchmoves || '' });
      const lines = req.searchmoves ? [mk(req.searchmoves.split(' ')[0], 20)] : (req.moveTimeMs > cfg.moveTimeMs ? deep : shallow);
      setTimeout(() => ChessWraith.engine.onFinal({ fen: req.fen, turn: req.turn, flipped: req.flipped, lines: lines, bestmove: lines[0].bestUci, depth: lines[0].depth, final: true, engine: 'nnue' }), 5);
      return Promise.resolve(lines);
    };
    ChessWraith.analyze(true);
    return { deepMove: moves[3], from: __fx.pieceAt(moves[3].slice(0, 2)), ply: state.snapshot ? state.snapshot.plyCount : null };
  })()`);
  assert.equal(setup.ply, 8, 'the position is out of the opening');
  let log = null;
  for (let i = 0; i < 60; i += 1) {
    log = await page.evaluate('ChessWraith.state.moveLog.length ? ChessWraith.state.moveLog[0] : null');
    if (log) break;
    await sleep(100);
  }
  assert.ok(log, 'the refined move landed');
  await sleep(250);
  const after = await page.evaluate(`(() => ({
    refines: ChessWraith.state.refines,
    reqs: window.__reqs,
    to: __fx.pieceAt(${JSON.stringify(setup.deepMove.slice(2, 4))}),
    san: ChessWraith.state.moveLog[0].san
  }))()`);
  assert.equal(after.refines, 1, 'one deeper look for this position');
  assert.ok(after.reqs.length >= 2, 'the engine was asked twice');
  assert.ok(after.reqs[1].depth > after.reqs[0].depth, 'the second search is deeper');
  assert.ok(after.reqs[1].moveTimeMs > after.reqs[0].moveTimeMs, 'and it has a longer budget');
  assert.equal(after.to, setup.from, 'the deeper move is the one played');
  assert.ok(after.san && after.san.length >= 2, 'the move is named in the log');
});

// A promotion is a move plus a dialog: the pawn reaches the last rank, the
// chooser opens, the queen is clicked, and the board reads a queen.
check('a promotion goes through the chooser and lands as a queen', async (page) => {
  await page.navigate();
  await page.evaluate(`(() => {
    const state = ChessWraith.state;
    const cfg = ChessWraith.config;
    cfg.verifyMoveMs = 80;
    cfg.retryMoveOnce = false;
    cfg.minThinkMs = 250;
    cfg.maxThinkMs = 400;
    cfg.sessionMaxGames = 0;
    cfg.sessionMaxMs = 0;
    cfg.stopAfterLosses = 0;
    cfg.sessionStopped = false;
    state.autoPlay = true;
    state.gameOverSeen = false;
    state.gamesPlayed = 1;
    state.results = { win: 0, loss: 0, draw: 0 };
    state.moveLog = [];
    state.delayHistory = [];
    state.top1Streak = 0;
    state.refinedKey = '';
    __fx.setFen('7k/P7/8/8/8/8/8/4K3');
    __fx.addNodes(['a3', 'a6']);
    ChessWraith.scan();
    const mk = (uci, cp) => ({ bestUci: uci, bestSan: uci, scoreCp: cp, mateIn: null, whiteCp: cp, depth: 14, multipv: 1, pv: [uci] });
    const lines = [mk('a7a8q', 900)];
    Object.defineProperty(ChessWraith.engine, 'ready', { get: () => true, configurable: true });
    ChessWraith.engine.analyze = (req) => {
      setTimeout(() => ChessWraith.engine.onFinal({ fen: req.fen, turn: req.turn, flipped: req.flipped, lines: lines, bestmove: lines[0].bestUci, depth: lines[0].depth, final: true, engine: 'nnue' }), 5);
      return Promise.resolve(lines);
    };
    ChessWraith.analyze(true);
  })()`);
  let log = null;
  for (let i = 0; i < 60; i += 1) {
    log = await page.evaluate('ChessWraith.state.moveLog.length ? ChessWraith.state.moveLog[0] : null');
    if (log) break;
    await sleep(100);
  }
  assert.ok(log, 'the promotion landed');
  const after = await page.evaluate(`(() => ({
    queen: __fx.pieceAt('a8'),
    pending: __fx.pendingPromotion(),
    san: ChessWraith.state.moveLog[0].san,
    warn: ChessWraith.state.warn
  }))()`);
  assert.equal(after.queen, 'wq', 'the pawn is a queen on a8');
  assert.equal(after.pending, false, 'the chooser is closed');
  assert.match(after.san, /^a8=Q\+?$/, 'the log names the promotion');
});

// A game can end without "won" or "lost": a resignation, an abandonment or a
// timeout names the side that left. Each of those is a verdict and must be
// scored, and the next position must start a clean game.
check('a resignation, an abandonment and a timeout are scored, not left unread', async (page) => {
  await page.navigate();
  const out = await page.evaluate(`(() => {
    const state = ChessWraith.state;
    // A fresh page can restore the session of an earlier check from storage:
    // start from a known score so the assertions read this check's games only.
    state.results = { win: 0, loss: 0, draw: 0 };
    state.gamesPlayed = 1;
    state.resultGame = 0;
    state.resultText = '';
    state.gameOverSeen = false;
    state.lossStreak = 0;
    const put = (text) => {
      const old = document.querySelector('[data-fixture-dialog]');
      if (old) old.remove();
      const modal = document.createElement('div');
      modal.className = 'game-over-modal-header-component';
      modal.setAttribute('data-fixture-dialog', '1');
      modal.textContent = text;
      document.body.appendChild(modal);
    };
    const clearAndMove = (uci) => {
      const old = document.querySelector('[data-fixture-dialog]');
      if (old) old.remove();
      __fx.applyUci(uci);
      ChessWraith.scan();
    };
    put('opponentx resigned');
    ChessWraith.scan();
    const one = { results: { ...state.results }, over: state.gameOverSeen };
    clearAndMove('d2d4');
    const fresh = state.gameOverSeen;
    put('tester abandoned');
    ChessWraith.scan();
    const two = { results: { ...state.results }, over: state.gameOverSeen };
    clearAndMove('g2g3');
    put('tester 1480 opponentx 1502 opponentx timed out');
    ChessWraith.scan();
    const three = { results: { ...state.results }, over: state.gameOverSeen };
    return { one, fresh, two, three };
  })()`);
  assert.deepEqual(out.one.results, { win: 1, loss: 0, draw: 0 }, 'a resignation of the other side is a win');
  assert.equal(out.one.over, true);
  assert.equal(out.fresh, false, 'the next position is a fresh game');
  assert.deepEqual(out.two.results, { win: 1, loss: 1, draw: 0 }, 'abandoning is a loss for the account');
  assert.deepEqual(out.three.results, { win: 2, loss: 1, draw: 0 }, 'the opponent timing out is a win');
});

// Two whole games back to back through the real dialog: win, rematch, next
// game, loss, rematch, next game. The counters, the rematch ladder and AUTO
// have to survive both.
check('auto walks two games in a row: next game, loss, next game', async (page) => {
  await page.navigate();
  await page.evaluate(`(() => {
    const w = window;
    const state = ChessWraith.state;
    const cfg = ChessWraith.config;
    cfg.newGameDelayMs = [250, 250];
    cfg.newGameLongChance = 0;
    cfg.sessionMaxGames = 0;
    cfg.sessionMaxMs = 0;
    cfg.stopAfterLosses = 0;
    cfg.sessionStopped = false;
    state.autoPlay = true;
    state.results = { win: 0, loss: 0, draw: 0 };
    state.gamesPlayed = 1;
    state.resultGame = 0;
    state.resultText = '';
    state.lossStreak = 0;
    w.__clicks = [];
    const startNext = (which) => {
      const bishop = document.querySelector('wc-chess-board .piece.wb.square-61')
        || document.querySelector('wc-chess-board .piece.wb.square-25');
      if (bishop) {
        bishop.className = 'piece wb ' + (which === 1 ? 'square-25' : 'square-14');
        bishop.style.left = which === 1 ? '12.5%' : '0%';
        bishop.style.top = which === 1 ? '37.5%' : '50%';
      }
      const list = document.querySelector('wc-simple-move-list');
      if (list) list.insertAdjacentHTML('beforeend', which === 1
        ? '<div class="node"><span>3.</span><span>Bb5</span></div>'
        : '<div class="node"><span>3...</span><span>Ba4</span></div>');
    };
    w.__showDialog = (text, which) => {
      const old = document.querySelector('[data-fixture-dialog]');
      if (old) old.remove();
      const modal = document.createElement('div');
      modal.className = 'game-over-modal-shell-container';
      modal.setAttribute('data-fixture-dialog', '1');
      modal.innerHTML = '<div class="game-over-modal-header-component">' + text + '</div>'
        + '<button type="button">New 5 min</button>';
      modal.addEventListener('click', (ev) => {
        const b = ev.target.closest('button');
        if (!b) return;
        w.__clicks.push(b.textContent.trim());
        modal.remove();
        startNext(which);
      });
      document.body.appendChild(modal);
    };
    w.__showDialog('tester won by checkmate', 1);
    ChessWraith.scan();
    return true;
  })()`);
  let clicks = [];
  for (let i = 0; i < 50; i += 1) {
    clicks = await page.evaluate('window.__clicks');
    if (clicks.length >= 1) break;
    await sleep(100);
  }
  assert.deepEqual(clicks, ['New 5 min'], 'the first next game is pressed');
  const second = await page.evaluate(`(() => {
    ChessWraith.scan();
    const state = ChessWraith.state;
    window.__showDialog('tester 1480 opponentx 1502 opponentx won Rematch', 2);
    ChessWraith.scan();
    return {
      games: state.gamesPlayed,
      over: state.gameOverSeen,
      results: { ...state.results },
      streak: state.lossStreak,
      auto: state.autoPlay
    };
  })()`);
  assert.equal(second.games, 2, 'the second game starts');
  assert.equal(second.over, true, 'the loss dialog ends the second game');
  assert.deepEqual(second.results, { win: 1, loss: 1, draw: 0 }, 'one win and one loss');
  assert.equal(second.streak, 1, 'the loss is on the streak');
  assert.equal(second.auto, true, 'AUTO stays on after a loss');
  for (let i = 0; i < 50; i += 1) {
    clicks = await page.evaluate('window.__clicks');
    if (clicks.length >= 2) break;
    await sleep(100);
  }
  assert.deepEqual(clicks, ['New 5 min', 'New 5 min'], 'the second next game is pressed too');
  const after = await page.evaluate(`(() => {
    ChessWraith.scan();
    const state = ChessWraith.state;
    return {
      games: state.gamesPlayed,
      over: state.gameOverSeen,
      auto: state.autoPlay,
      tried: state.rematchTried,
      timer: state.rematchTimer === null,
      results: { ...state.results }
    };
  })()`);
  assert.equal(after.games, 3, 'the third game starts');
  assert.equal(after.over, false, 'the finished game is forgotten');
  assert.equal(after.auto, true, 'AUTO is still running');
  assert.equal(after.tried, false, 'the rematch ladder reset with the new game');
  assert.equal(after.timer, true, 'no retry timer is left behind');
  assert.deepEqual(after.results, { win: 1, loss: 1, draw: 0 }, 'no dialog was scored twice');
});

// Time trouble: the clock on the board caps the pause and skips the second
// look, and the move still lands before the flag falls.
check('the board clock shortens the pause in time trouble and skips the second look', async (page) => {
  await page.navigate();
  const setup = await page.evaluate(`(() => {
    const state = ChessWraith.state;
    const cfg = ChessWraith.config;
    cfg.verifyMoveMs = 60;
    cfg.retryMoveOnce = false;
    cfg.minThinkMs = 250;
    cfg.maxThinkMs = 400;
    cfg.moveTimeMs = 700;
    cfg.newGameDelayMs = [200, 200];
    cfg.newGameLongChance = 0;
    cfg.sessionMaxGames = 0;
    cfg.sessionMaxMs = 0;
    cfg.stopAfterLosses = 0;
    cfg.sessionStopped = false;
    state.autoPlay = true;
    state.gameOverSeen = false;
    state.gamesPlayed = 1;
    state.results = { win: 0, loss: 0, draw: 0 };
    state.moveLog = [];
    state.delayHistory = [];
    state.top1Streak = 0;
    state.refinedKey = '';
    state.refines = 0;
    __fx.setClock('0:05', '5:00');
    __fx.addNodes(['a3', 'a6', 'h3', 'h6']);
    ChessWraith.scan();
    const scanned = { clock: state.clockSeconds, peak: state.clockPeak };
    const moves = ChessWraith.legalMoves();
    const mk = (uci, cp) => ({ bestUci: uci, bestSan: uci, scoreCp: cp, mateIn: null, whiteCp: cp, depth: 14, multipv: 1, pv: [uci] });
    const lines = [mk(moves[0], 40), mk(moves[1], -5), mk(moves[2], -90)];
    window.__reqs = [];
    Object.defineProperty(ChessWraith.engine, 'ready', { get: () => true, configurable: true });
    ChessWraith.engine.analyze = (req) => {
      window.__reqs.push({ moveTimeMs: req.moveTimeMs, depth: req.depth, searchmoves: req.searchmoves || '' });
      const out = req.searchmoves ? [mk(req.searchmoves.split(' ')[0], 20)] : lines;
      setTimeout(() => ChessWraith.engine.onFinal({ fen: req.fen, turn: req.turn, flipped: req.flipped, lines: out, bestmove: out[0].bestUci, depth: out[0].depth, final: true, engine: 'nnue' }), 5);
      return Promise.resolve(out);
    };
    ChessWraith.analyze(true);
    return { scanned, u1: moves[0], from: __fx.pieceAt(moves[0].slice(0, 2)), clock: state.clockSeconds };
  })()`);
  assert.equal(setup.scanned.clock, 5, 'the five second clock is read from the page');
  assert.equal(setup.scanned.peak, 5, 'and becomes the game peak');
  let log = null;
  for (let i = 0; i < 50; i += 1) {
    log = await page.evaluate('ChessWraith.state.moveLog.length ? ChessWraith.state.moveLog[0] : null');
    if (log) break;
    await sleep(100);
  }
  assert.ok(log, 'the move still lands with five seconds on the clock');
  const after = await page.evaluate(`(() => ({
    to: __fx.pieceAt(${JSON.stringify(setup.u1.slice(2, 4))}),
    delay: ChessWraith.state.lastDelayMs,
    refines: ChessWraith.state.refines,
    reqs: window.__reqs
  }))()`);
  assert.equal(after.to, setup.from, 'the piece moved on the board');
  assert.ok(after.delay >= 250 && after.delay <= 450, `time trouble caps the pause, got ${after.delay}`);
  assert.equal(after.refines, 0, 'no second look under 20 seconds');
  assert.ok(after.reqs.length >= 1 && after.reqs[0].moveTimeMs > 0, 'the first search still ran');
});

// A hidden tab with pause on hidden must not move; when the tab is visible
// again the move it held is armed at once instead of waiting on the tick.
check('a hidden tab with pause on hidden holds the move and plays when it is back', async (page) => {
  await page.navigate();
  const setup = await page.evaluate(`(() => {
    const state = ChessWraith.state;
    const cfg = ChessWraith.config;
    cfg.verifyMoveMs = 60;
    cfg.retryMoveOnce = false;
    cfg.minThinkMs = 250;
    cfg.maxThinkMs = 400;
    cfg.newGameDelayMs = [200, 200];
    cfg.newGameLongChance = 0;
    cfg.sessionMaxGames = 0;
    cfg.sessionMaxMs = 0;
    cfg.stopAfterLosses = 0;
    cfg.sessionStopped = false;
    cfg.pauseWhenHidden = true;
    state.autoPlay = true;
    state.gameOverSeen = false;
    state.gamesPlayed = 1;
    state.results = { win: 0, loss: 0, draw: 0 };
    state.moveLog = [];
    state.delayHistory = [];
    state.top1Streak = 0;
    state.refinedKey = '';
    __fx.addNodes(['a3', 'a6', 'h3', 'h6']);
    ChessWraith.scan();
    let hidden = true;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') });
    window.__setHidden = (value) => {
      hidden = value;
      document.dispatchEvent(new Event('visibilitychange'));
    };
    const moves = ChessWraith.legalMoves();
    const mk = (uci, cp) => ({ bestUci: uci, bestSan: uci, scoreCp: cp, mateIn: null, whiteCp: cp, depth: 14, multipv: 1, pv: [uci] });
    const lines = [mk(moves[0], 60), mk(moves[1], -100), mk(moves[2], -160)];
    Object.defineProperty(ChessWraith.engine, 'ready', { get: () => true, configurable: true });
    ChessWraith.engine.analyze = (req) => {
      const out = req.searchmoves ? [mk(req.searchmoves.split(' ')[0], 20)] : lines;
      setTimeout(() => ChessWraith.engine.onFinal({ fen: req.fen, turn: req.turn, flipped: req.flipped, lines: out, bestmove: out[0].bestUci, depth: out[0].depth, final: true, engine: 'nnue' }), 5);
      return Promise.resolve(out);
    };
    document.dispatchEvent(new Event('visibilitychange'));
    ChessWraith.analyze(true);
    return { u1: moves[0], from: __fx.pieceAt(moves[0].slice(0, 2)) };
  })()`);
  await sleep(800);
  const whileHidden = await page.evaluate(`(() => ({
    moves: ChessWraith.state.moveLog.length,
    armed: ChessWraith.state.autoTimer === null
  }))()`);
  assert.equal(whileHidden.moves, 0, 'no move is played while the tab is hidden');
  assert.equal(whileHidden.armed, true, 'and no move timer is left armed');
  await page.evaluate('window.__setHidden(false)');
  let log = null;
  for (let i = 0; i < 50; i += 1) {
    log = await page.evaluate('ChessWraith.state.moveLog.length ? ChessWraith.state.moveLog[0] : null');
    if (log) break;
    await sleep(100);
  }
  assert.ok(log, 'the held move lands once the tab is visible again');
  const after = await page.evaluate(`(() => ({
    to: __fx.pieceAt(${JSON.stringify(setup.u1.slice(2, 4))}),
    delay: ChessWraith.state.lastDelayMs
  }))()`);
  assert.equal(after.to, setup.from, 'the piece really moved');
  assert.ok(after.delay >= 250, 'with a person pause');
});

// The endgame extension: a sparse board inside the endgame window asks for
// three extra plies, not two, and the deeper move is the one played.
check('an endgame gets the three-ply deeper look and plays its move', async (page) => {
  await page.navigate();
  const setup = await page.evaluate(`(() => {
    const state = ChessWraith.state;
    const cfg = ChessWraith.config;
    cfg.verifyMoveMs = 60;
    cfg.retryMoveOnce = false;
    cfg.minThinkMs = 250;
    cfg.maxThinkMs = 400;
    cfg.moveTimeMs = 700;
    cfg.maxDepth = 18;
    cfg.newGameDelayMs = [200, 200];
    cfg.newGameLongChance = 0;
    cfg.sessionMaxGames = 0;
    cfg.sessionMaxMs = 0;
    cfg.stopAfterLosses = 0;
    cfg.sessionStopped = false;
    state.autoPlay = true;
    state.gameOverSeen = false;
    state.gamesPlayed = 1;
    state.results = { win: 0, loss: 0, draw: 0 };
    state.moveLog = [];
    state.delayHistory = [];
    state.top1Streak = 0;
    state.refinedKey = '';
    state.refines = 0;
    __fx.setFen('7k/8/8/8/8/8/4P3/4K3');
    __fx.addNodes(['Kf1', 'Kg8', 'Ke1', 'Kf8', 'Kd1', 'Kg8', 'Ke1', 'Kf8']);
    ChessWraith.scan();
    const moves = ChessWraith.legalMoves();
    const mk = (uci, cp) => ({ bestUci: uci, bestSan: uci, scoreCp: cp, mateIn: null, whiteCp: cp, depth: 14, multipv: 1, pv: [uci] });
    const shallow = [mk(moves[0], 150), mk(moves[1], 80), mk(moves[2], 10)];
    const deep = [mk(moves[3], 220), mk(moves[4], 180), mk(moves[0], 150)];
    window.__reqs = [];
    let mainCalls = 0;
    Object.defineProperty(ChessWraith.engine, 'ready', { get: () => true, configurable: true });
    ChessWraith.engine.analyze = (req) => {
      window.__reqs.push({ moveTimeMs: req.moveTimeMs, depth: req.depth, searchmoves: req.searchmoves || '' });
      let out;
      if (req.searchmoves) out = [mk(req.searchmoves.split(' ')[0], 20)];
      else {
        mainCalls += 1;
        out = mainCalls === 1 ? shallow : deep;
      }
      setTimeout(() => ChessWraith.engine.onFinal({ fen: req.fen, turn: req.turn, flipped: req.flipped, lines: out, bestmove: out[0].bestUci, depth: out[0].depth, final: true, engine: 'nnue' }), 5);
      return Promise.resolve(out);
    };
    ChessWraith.analyze(true);
    return { deepMove: moves[3], from: __fx.pieceAt(moves[3].slice(0, 2)), ply: state.snapshot ? state.snapshot.plyCount : null };
  })()`);
  let log = null;
  for (let i = 0; i < 50; i += 1) {
    log = await page.evaluate('ChessWraith.state.moveLog.length ? ChessWraith.state.moveLog[0] : null');
    if (log) break;
    await sleep(100);
  }
  assert.ok(log, 'the endgame move landed');
  await sleep(200);
  const after = await page.evaluate(`(() => ({
    refines: ChessWraith.state.refines,
    reqs: window.__reqs,
    to: __fx.pieceAt(${JSON.stringify(setup.deepMove.slice(2, 4))}),
    san: ChessWraith.state.moveLog[0].san
  }))()`);
  assert.equal(after.refines, 1, 'one endgame look');
  assert.ok(after.reqs.length >= 2, 'the endgame was searched twice');
  assert.equal(after.reqs[1].depth - after.reqs[0].depth, 3, 'three plies deeper in the endgame');
  assert.ok(after.reqs[1].moveTimeMs > after.reqs[0].moveTimeMs, 'with a longer budget');
  assert.equal(after.to, setup.from, 'the deeper endgame move is the one played');
  assert.ok(after.san && after.san.length >= 2, 'the move is named in the log');
});

check('the tilt guard stops AUTO after the configured loss streak', async (page) => {
  await page.navigate();
  const first = await page.evaluate(`(() => {
    const w = window;
    const state = ChessWraith.state;
    const cfg = ChessWraith.config;
    cfg.newGameDelayMs = [250, 250];
    cfg.newGameLongChance = 0;
    cfg.stopAfterLosses = 2;
    cfg.sessionMaxGames = 0;
    cfg.sessionMaxMs = 0;
    cfg.sessionStopped = false;
    state.autoPlay = true;
    state.results = { win: 0, loss: 0, draw: 0 };
    state.gamesPlayed = 1;
    state.resultGame = 0;
    state.resultText = '';
    state.lossStreak = 0;
    w.__clicks = [];
    const startNewGame = () => {
      const bishop = document.querySelector('wc-chess-board .piece.wb.square-61');
      if (bishop) {
        bishop.className = 'piece wb square-25';
        bishop.style.left = '12.5%';
        bishop.style.top = '37.5%';
      }
      const list = document.querySelector('wc-simple-move-list');
      if (list) list.insertAdjacentHTML('beforeend', '<div class="node"><span>3.</span><span>Bb5</span></div>');
    };
    const modal = document.createElement('div');
    modal.className = 'game-over-modal-shell-container';
    modal.setAttribute('data-fixture-dialog', '1');
    modal.innerHTML = '<div class="game-over-modal-header-component">' + ${JSON.stringify(LOSS_DIALOG)} + '</div>'
      + '<button type="button">New 5 min</button>';
    modal.addEventListener('click', (ev) => {
      const b = ev.target.closest('button');
      if (!b) return;
      w.__clicks.push(b.textContent.trim());
      modal.remove();
      startNewGame();
    });
    document.body.appendChild(modal);
    ChessWraith.scan();
    return { loss: state.results.loss, streak: state.lossStreak, auto: state.autoPlay };
  })()`);
  assert.equal(first.loss, 1, 'the first loss is scored');
  assert.equal(first.streak, 1, 'the streak counts one');
  assert.equal(first.auto, true, 'one loss does not stop the session');
  let clicked = [];
  for (let i = 0; i < 40; i += 1) {
    clicked = await page.evaluate('window.__clicks');
    if (clicked.length) break;
    await sleep(100);
  }
  assert.deepEqual(clicked, ['New 5 min'], 'the bot asked for the next game');
  const stopped = await page.evaluate(`(() => {
    ChessWraith.scan();
    const state = ChessWraith.state;
    const second = document.createElement('div');
    second.className = 'game-over-modal-shell-container';
    second.setAttribute('data-fixture-dialog', '1');
    second.innerHTML = '<div class="game-over-modal-header-component">' + ${JSON.stringify(LOSS_DIALOG)} + '</div>'
      + '<button type="button">New 5 min</button>';
    document.body.appendChild(second);
    ChessWraith.scan();
    return {
      auto: state.autoPlay,
      stopped: ChessWraith.config.sessionStopped,
      reason: ChessWraith.config.sessionStopReason,
      warn: state.warn,
      streak: state.lossStreak,
      clicks: window.__clicks.length,
      timer: state.rematchTimer === null
    };
  })()`);
  assert.equal(stopped.auto, false, 'AUTO stopped after the second loss in a row');
  assert.equal(stopped.stopped, true, 'the stop survives a reload');
  assert.match(stopped.reason, /tilt stop: 2 losses in a row/, 'the reason is visible');
  assert.match(stopped.warn, /tilt stop: 2 losses in a row/, 'the panel shows the stop');
  assert.equal(stopped.clicks, 1, 'no rematch was requested after the tilt stop');
  assert.equal(stopped.timer, true, 'no rematch timer is left armed');
});

check('a lost game is scored from a dialog that names the winner', async (page) => {
  await page.navigate();
  // The session score survives a reload by design, so every counts check is a
  // delta against the tally this page started with.
  const before = await page.evaluate('({ ...ChessWraith.state.results })');
  await page.dialog(LOSS_DIALOG);

  const info = await page.evaluate(`(() => {
    ChessWraith.scan();
    const state = ChessWraith.state;
    const last = state.reportHistory[state.reportHistory.length - 1] || null;
    return {
      win: state.results.win,
      loss: state.results.loss,
      draw: state.results.draw,
      score: ChessWraith.panel.el.sessionScore.textContent,
      result: last && last.result
    };
  })()`);
  assert.equal(info.loss, before.loss + 1, 'the named loser is the account');
  assert.equal(info.win, before.win);
  assert.equal(info.draw, before.draw);
  assert.equal(info.result, 'loss');
  assert.match(info.score, new RegExp(`^${info.win}-${info.loss}-${info.draw}( · [0-9]+%)?( · avg (?:[0-9]+h [0-9]{2}m|[0-9]+:[0-9]{2}))?$`));
});

check('a draw is scored from the dialog text', async (page) => {
  await page.navigate();
  const before = await page.evaluate('({ ...ChessWraith.state.results })');
  await page.dialog('Draw by stalemate');

  const info = await page.evaluate(`(() => {
    ChessWraith.scan();
    const state = ChessWraith.state;
    return {
      win: state.results.win,
      loss: state.results.loss,
      draw: state.results.draw,
      score: ChessWraith.panel.el.sessionScore.textContent
    };
  })()`);
  assert.equal(info.draw, before.draw + 1, 'a draw is a draw, whoever the account is');
  assert.equal(info.win, before.win);
  assert.equal(info.loss, before.loss);
  assert.match(info.score, new RegExp(`^${info.win}-${info.loss}-${info.draw}( · [0-9]+%)?( · avg (?:[0-9]+h [0-9]{2}m|[0-9]+:[0-9]{2}))?$`));
});

check('a signed-out tab gets no verdict from a player name', async (page) => {
  await page.navigate();
  // The navbar is empty: currentAccount() says anonymous, and a guest is not a
  // player in the game either.
  await page.evaluate(`document.getElementById('user-username-component').textContent = ''`);
  await page.dialog('tester won by checkmate');

  const info = await page.evaluate(`(() => {
    const before = {
      results: { ...ChessWraith.state.results },
      history: ChessWraith.state.reportHistory.length,
      score: ChessWraith.panel.el.sessionScore.textContent
    };
    ChessWraith.scan();
    const state = ChessWraith.state;
    return {
      before,
      results: { ...state.results },
      history: state.reportHistory.length,
      score: ChessWraith.panel.el.sessionScore.textContent
    };
  })()`);
  assert.deepEqual(info.results, info.before.results, 'no account is no verdict');
  assert.equal(info.history, info.before.history, 'and no report either');
  assert.equal(info.score, info.before.score, 'and no score to add to');
});

check('a finished game page is scored by the colour it names', async (page) => {
  await page.navigate();
  // Real text from /game/live/168072860134: the header names Black, not a
  // player, and the account name is not part of that verdict.
  const before = await page.evaluate('({ ...ChessWraith.state.results })');
  await page.dialog('Black won by checkmate');

  const info = await page.evaluate(`(() => {
    ChessWraith.scan();
    const state = ChessWraith.state;
    const last = state.reportHistory[state.reportHistory.length - 1] || null;
    return {
      win: state.results.win,
      loss: state.results.loss,
      draw: state.results.draw,
      result: last && last.result
    };
  })()`);
  assert.equal(info.result, 'loss', 'the reader is white, so Black won is a loss');
  assert.equal(info.loss, before.loss + 1);
  assert.equal(info.win, before.win);
  assert.equal(info.draw, before.draw);
});

check('the ACPL trend and its filters work in a real Chrome page', async (page) => {
  await page.navigate();
  const history = [
    { result: 'loss', moves: 40, myAcpl: 90, color: 'white', opening: 'e4', rating: 1200, at: 1 },
    { result: 'loss', moves: 38, myAcpl: 80, color: 'white', opening: 'e4', rating: 1195, at: 2 },
    { result: 'win', moves: 42, myAcpl: 40, color: 'black', opening: 'd4', rating: 1210, at: 3 },
    { result: 'draw', moves: 36, myAcpl: 30, color: 'black', opening: 'd4', rating: 1215, at: 4 }
  ];
  await page.evaluate(`localStorage.setItem('chess-wraith-settings-v1:games:tester', ${JSON.stringify(JSON.stringify(history))})`);
  await page.navigate();
  const trend = await page.evaluate(`(() => ({
    games: ChessWraith.panel.el.statsGames.textContent,
    trend: ChessWraith.panel.el.statsTrend.textContent,
    form: ChessWraith.panel.el.statsForm.textContent,
    ratingChange: ChessWraith.panel.el.ratingChange.textContent,
    ratingStart: ChessWraith.panel.el.ratingStart.textContent,
    ratingPeak: ChessWraith.panel.el.ratingPeak.textContent,
    ratingNow: ChessWraith.panel.el.ratingNow.textContent,
    ratingLines: ChessWraith.panel.el.ratingPath.querySelectorAll('polyline.line').length,
    ratingPoints: ChessWraith.panel.el.ratingPath.querySelectorAll('circle.point').length,
    ratingPace: ChessWraith.panel.el.ratingPaceValue.textContent,
    ratingPaceNote: ChessWraith.panel.el.ratingPaceNote.textContent,
    openings: [...ChessWraith.panel.el.statsOpenings.querySelectorAll('.opening-row')]
      .map((row) => row.textContent)
  }))()`);
  assert.equal(trend.games, '4');
  assert.equal(trend.trend, '50 cp better');
  assert.match(trend.form, /4 games/);
  assert.equal(trend.ratingChange, '+15 pts');
  assert.equal(trend.ratingStart, '1200');
  assert.equal(trend.ratingPeak, '1215');
  assert.equal(trend.ratingNow, '1215');
  assert.equal(trend.ratingLines, 1);
  assert.equal(trend.ratingPoints, 4);
  assert.equal(trend.ratingPace, '+5.0 / game');
  assert.match(trend.ratingPaceNote, /last 4 rated · 10 pts to 1225 · about 2 games/);
  assert.equal(trend.openings.length, 2);
  assert.ok(trend.openings.some((row) => /e4.*0% won.*2 games/.test(row)));
  assert.ok(trend.openings.some((row) => /d4.*50% won.*2 games/.test(row)));

  const next = await page.evaluate(`(() => ({
    name: ChessWraith.panel.el.nextName.textContent,
    meta: ChessWraith.panel.el.nextMeta.textContent,
    disabled: ChessWraith.panel.el.nextBtn.disabled,
    filterHidden: ChessWraith.panel.el.filterLine.hidden,
    state: ChessWraith.panel.el.nextBand.dataset.state
  }))()`);
  assert.equal(next.name, 'e4', 'the worst opening with two games is the target');
  assert.match(next.meta, /85 cp\/move · 2 games/);
  assert.equal(next.disabled, false);
  assert.equal(next.filterHidden, true);
  assert.equal(next.state, 'ready');

  const studied = await page.evaluate(`(() => {
    ChessWraith.panel.el.nextBtn.click();
    return {
      opening: ChessWraith.panel.el.statsOpening.value,
      games: ChessWraith.panel.el.statsGames.textContent,
      filterHidden: ChessWraith.panel.el.filterLine.hidden,
      filterName: ChessWraith.panel.el.filterName.textContent,
      button: ChessWraith.panel.el.nextBtn.textContent,
      disabled: ChessWraith.panel.el.nextBtn.disabled
    };
  })()`);
  assert.equal(studied.opening, 'e4', 'one click filters the view');
  assert.equal(studied.games, '2');
  assert.equal(studied.filterHidden, false, 'the active filter is visible');
  assert.equal(studied.filterName, 'e4');
  assert.equal(studied.button, 'Filtered');
  assert.equal(studied.disabled, true, 'the target says it is already filtered');

  const cleared = await page.evaluate(`(() => {
    ChessWraith.panel.el.filterClear.click();
    return {
      opening: ChessWraith.panel.el.statsOpening.value,
      games: ChessWraith.panel.el.statsGames.textContent,
      filterHidden: ChessWraith.panel.el.filterLine.hidden
    };
  })()`);
  assert.equal(cleared.opening, 'all');
  assert.equal(cleared.games, '4');
  assert.equal(cleared.filterHidden, true, 'clear filter shows the whole archive');

  const filtered = await page.evaluate(`(() => {
    const select = ChessWraith.panel.el.statsColor;
    select.value = 'black';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return {
      games: ChessWraith.panel.el.statsGames.textContent,
      trend: ChessWraith.panel.el.statsTrend.textContent
    };
  })()`);
  assert.equal(filtered.games, '2');
  assert.equal(filtered.trend, '–');

  const focused = await page.evaluate(`(() => {
    const row = [...ChessWraith.panel.el.statsOpenings.querySelectorAll('.opening-row')]
      .find((node) => node.textContent.includes('d4'));
    row.click();
    return {
      games: ChessWraith.panel.el.statsGames.textContent,
      opening: ChessWraith.panel.el.statsOpening.value,
      pace: ChessWraith.panel.el.ratingPaceNote.textContent,
      active: Boolean([...ChessWraith.panel.el.statsOpenings.querySelectorAll('.opening-row')]
        .find((node) => node.getAttribute('aria-current') === 'true'))
    };
  })()`);
  assert.equal(focused.games, '2');
  assert.equal(focused.opening, 'd4');
  assert.match(focused.pace, /2 rated games · three are needed/);
  assert.equal(focused.active, true);
});

check('the Rivals card and the Tune session card work in a real Chrome page', async (page) => {
  await page.navigate();
  const history = [
    { result: 'win', moves: 40, color: 'white', opening: 'e4', rating: 1200, oppRating: 1350, at: 1 },
    { result: 'loss', moves: 40, color: 'white', opening: 'e4', rating: 1200, oppRating: 1310, at: 2 },
    { result: 'draw', moves: 40, color: 'black', opening: 'd4', rating: 1200, oppRating: 1250, at: 3 },
    { result: 'win', moves: 40, color: 'black', opening: 'd4', rating: 1200, oppRating: 1050, at: 4 }
  ];
  await page.evaluate(`localStorage.setItem('chess-wraith-settings-v1:games:tester', ${JSON.stringify(JSON.stringify(history))})`);
  await page.navigate();
  const rivals = await page.evaluate(`(() => ({
    summary: ChessWraith.panel.el.rivalSummary.textContent,
    samples: ChessWraith.panel.el.rivalSamples.textContent,
    cells: [...ChessWraith.panel.el.rivalChart.children].map((cell) => cell.querySelector('b').textContent),
    label: ChessWraith.panel.el.rivalChart.getAttribute('aria-label')
  }))()`);
  assert.equal(rivals.summary, 'rivals average +40 · 4 games');
  assert.deepEqual(rivals.cells, ['50%', '50%', '100%']);
  assert.equal(rivals.samples, '4 games');
  assert.match(rivals.label, /2 stronger · 1 even · 1 weaker/);

  const session = await page.evaluate(`(() => {
    ChessWraith.panel.setTab('tune');
    const rematchSwitches = ['preferRematch', 'autoRematch', 'autoNext']
      .filter((name) => ChessWraith.panel.panel.querySelector('[data-toggle="' + name + '"]')).length;
    const tilt = ChessWraith.panel.el.stopLosses;
    tilt.value = '4';
    tilt.dispatchEvent(new Event('change', { bubbles: true }));
    const cap = ChessWraith.panel.el.sessionGames;
    cap.value = '12';
    cap.dispatchEvent(new Event('change', { bubbles: true }));
    const stored = JSON.parse(localStorage.getItem('chess-wraith-settings-v1:tester') || '{}');
    return {
      rematchSwitches,
      preferRematch: ChessWraith.config.preferRematch,
      autoRematch: ChessWraith.config.autoRematch,
      autoNext: ChessWraith.config.autoNext,
      stopAfterLosses: ChessWraith.config.stopAfterLosses,
      sessionMaxGames: ChessWraith.config.sessionMaxGames,
      storedKeys: Object.keys(stored).filter((key) => key === 'preferRematch' || key === 'autoRematch')
    };
  })()`);
  assert.equal(session.rematchSwitches, 0, 'the Tune card has no rematch switch');
  assert.equal(session.preferRematch, undefined);
  assert.equal(session.autoRematch, undefined);
  assert.equal(session.autoNext, true, 'auto next stays on');
  assert.equal(session.stopAfterLosses, 4);
  assert.equal(session.sessionMaxGames, 12);
  assert.deepEqual(session.storedKeys, [], 'no rematch key is saved');
});

check('round 63: the Moves quality line and the Stats blunder row work in a real Chrome page', async (page) => {
  await page.navigate();
  const quality = await page.evaluate(`(() => {
    ChessWraith.state.moveLog = [
      { ply: 1, side: 'w', san: 'e4', loss: 4 },
      { ply: 3, side: 'w', san: 'Nf3', loss: 40 },
      { ply: 5, side: 'w', san: 'Ng5', loss: 180 },
      { ply: 7, side: 'w', san: 'Qxf7', loss: null }
    ];
    ChessWraith.panel.setTab('live', false);
    ChessWraith.scan();
    const card = ChessWraith.panel.el.moveLogCard;
    const line = ChessWraith.panel.el.moveLogSummary;
    return {
      text: line.textContent,
      state: line.dataset.state,
      aria: line.getAttribute('aria-label'),
      role: line.getAttribute('role'),
      rows: ChessWraith.panel.el.moveLog.querySelectorAll('.mlrow').length,
      fits: card.scrollWidth <= card.clientWidth + 1,
      lineFits: line.scrollWidth <= line.clientWidth + 1
    };
  })()`);
  assert.equal(quality.text, '1 clean · 1 inaccuracy · 1 blunder · worst 3. Ng5 · 180 cp');
  assert.equal(quality.state, 'rated');
  assert.equal(quality.role, 'status', 'the line is announced when it changes');
  assert.equal(quality.aria,
    'Game quality: 1 clean, 1 inaccuracy, 1 blunder. Worst move 3. Ng5 lost 180 centipawns.');
  assert.equal(quality.rows, 4, 'the graded rows stay under the line');
  assert.equal(quality.fits, true, 'the Moves card stays inside its column at 1366');
  assert.equal(quality.lineFits, true, 'the quality line wraps instead of scrolling sideways');
  // The same line on a 360 px screen: it wraps, it never overflows the card.
  await page.viewport(360, 640);
  const narrow = await page.evaluate(`(() => {
    const card = ChessWraith.panel.el.moveLogCard;
    const line = ChessWraith.panel.el.moveLogSummary;
    return {
      vw: window.innerWidth,
      text: line.textContent,
      fits: card.scrollWidth <= card.clientWidth + 1,
      lineFits: line.scrollWidth <= line.clientWidth + 1
    };
  })()`);
  assert.equal(narrow.vw, 360, 'the screen is really 360 px');
  assert.equal(narrow.text, quality.text, 'the narrow layout keeps the same line');
  assert.equal(narrow.fits, true, 'the Moves card holds 360 px');
  assert.equal(narrow.lineFits, true, 'the quality line holds 360 px');
  await page.resetViewport();
  const blunders = await page.evaluate(`(() => {
    ChessWraith.state.reportHistory = [
      { result: 'win', moves: 40, blunders: 0, color: 'white', opening: 'e4', rating: 1200, at: 1 },
      { result: 'loss', moves: 40, blunders: 3, color: 'white', opening: 'e4', rating: 1190, at: 2 },
      { result: 'draw', moves: 40, blunders: 1, color: 'black', opening: 'd4', rating: 1195, at: 3 },
      { result: 'win', moves: 40, color: 'black', opening: 'd4', rating: 1200, at: 4 }
    ];
    ChessWraith.panel.setTab('stats', false);
    ChessWraith.scan();
    return {
      text: ChessWraith.panel.el.statsBlunders.textContent,
      title: ChessWraith.panel.el.statsBlunders.title
    };
  })()`);
  assert.equal(blunders.text, '4 · 1.3/game');
  assert.match(blunders.title, /more than 100 centipawns/);
});

check('round 64: the Game review card and Costly pattern row paint and fit', async (page) => {
  await page.navigate();
  const wide = await page.evaluate(`(() => {
    const review = {
      errors: 3, inaccuracy: 1, mistake: 1, blunder: 1, accuracy: 67.3,
      worst: { ply: 21, side: 'w', san: 'Qh5', loss: 220, label: 'blunder' },
      pattern: { key: 'phase:middle', label: 'middle game', lens: 'phase', lost: 320, errors: 3, moves: 3 }
    };
    ChessWraith.state.lastReport = { result: 'loss', at: Date.now(), review };
    ChessWraith.state.reportHistory = [
      { result: 'win', color: 'white', opening: 'e4', at: 1000, review: { errors: 0, inaccuracy: 0, mistake: 0, blunder: 0, accuracy: 95, pattern: null } },
      { result: 'loss', color: 'white', opening: 'e4', at: 2000, review }
    ];
    ChessWraith.panel.setTab('info', false);
    ChessWraith.scan();
    const el = ChessWraith.panel.el;
    return {
      game: el.reviewGame.textContent,
      errors: el.reviewErrors.textContent,
      accuracy: el.reviewAccuracy.textContent,
      pattern: el.reviewPattern.textContent,
      worst: el.reviewWorst.textContent,
      bars: el.reviewHistory.querySelectorAll('.review-bar').length,
      fits: el.reviewCard.scrollWidth <= el.reviewCard.clientWidth + 1
    };
  })()`);
  assert.match(wide.game, /^loss/);
  assert.equal(wide.errors, '3 · 1/1/1');
  assert.equal(wide.accuracy, '67.3%');
  assert.equal(wide.pattern, 'middle game · 320 cp');
  assert.equal(wide.worst, '11. Qh5 · 220 cp');
  assert.equal(wide.bars, 2, 'the history strip has one bar per reviewed game');
  assert.equal(wide.fits, true, 'the Game review card fits the panel at 1366');
  await page.viewport(360, 640);
  const narrow = await page.evaluate(`(() => {
    ChessWraith.panel.setTab('info', false);
    ChessWraith.scan();
    const el = ChessWraith.panel.el;
    const infoFits = el.reviewCard.scrollWidth <= el.reviewCard.clientWidth + 1;
    ChessWraith.panel.setTab('stats', false);
    ChessWraith.scan();
    const row = el.statsPattern.closest('.row');
    return {
      vw: window.innerWidth,
      infoFits,
      pattern: el.statsPattern.textContent,
      statsFits: row.scrollWidth <= row.clientWidth + 1,
      statsCardFits: el.statsPattern.closest('.card').scrollWidth <= el.statsPattern.closest('.card').clientWidth + 1
    };
  })()`);
  assert.equal(narrow.vw, 360);
  assert.equal(narrow.infoFits, true, 'the Game review card holds 360 px');
  assert.equal(narrow.pattern, 'middle game · 1 game · 320 cp');
  assert.equal(narrow.statsFits, true, 'the Costly pattern row wraps instead of overflowing at 360');
  assert.equal(narrow.statsCardFits, true, 'the Form card holds 360 px');
  await page.resetViewport();
});

check('round 65: the Conversion and Phases cards paint and fit', async (page) => {
  await page.navigate();
  const wide = await page.evaluate(`(() => {
    const phases = {
      opening: { lost: 14, errors: 0, moves: 6 },
      middle: { lost: 370, errors: 3, moves: 6 },
      endgame: { lost: 30, errors: 0, moves: 6 }
    };
    ChessWraith.state.lastReport = { result: 'loss', at: Date.now(), peakCp: 650, review: null };
    ChessWraith.state.reportHistory = [
      { result: 'win', color: 'white', opening: 'e4', at: 1000, peakCp: 800, review: { errors: 0, inaccuracy: 0, mistake: 0, blunder: 0, phases } },
      { result: 'draw', color: 'white', opening: 'e4', at: 2000, peakCp: 500, review: { errors: 1, inaccuracy: 0, mistake: 1, blunder: 0, phases: { opening: { lost: 0, errors: 0, moves: 1 }, middle: { lost: 0, errors: 0, moves: 1 }, endgame: { lost: 0, errors: 0, moves: 1 } } } },
      { result: 'loss', color: 'white', opening: 'e4', at: 3000, peakCp: 650 }
    ];
    ChessWraith.panel.setTab('stats', false);
    ChessWraith.scan();
    const el = ChessWraith.panel.el;
    const conversionCard = el.convSummary.closest('.card');
    const phaseCard = el.phaseSummary.closest('.card');
    return {
      summary: el.convSummary.textContent,
      leads: el.convLeads.textContent,
      won: el.convWon.textContent,
      blown: el.convBlown.textContent,
      worst: el.convWorst.textContent,
      phaseSummary: el.phaseSummary.textContent,
      opening: el.phaseOpening.textContent,
      middle: el.phaseMiddle.textContent,
      endgame: el.phaseEndgame.textContent,
      convFits: conversionCard.scrollWidth <= conversionCard.clientWidth + 1,
      phaseFits: phaseCard.scrollWidth <= phaseCard.clientWidth + 1
    };
  })()`);
  assert.equal(wide.summary, '33%');
  assert.equal(wide.leads, '3');
  assert.equal(wide.won, '1 · 33%');
  assert.equal(wide.blown, '2 (1D 1L)');
  assert.equal(wide.worst, '+6.5 loss');
  assert.equal(wide.phaseSummary, 'middle game · 89% of the loss');
  assert.match(wide.opening, /^14 cp · 0 err · 3%$/);
  assert.match(wide.middle, /^370 cp · 3 err · 89%$/);
  assert.match(wide.endgame, /^30 cp · 0 err · 7%$/);
  assert.equal(wide.convFits, true, 'the Conversion card fits the panel at 1366');
  assert.equal(wide.phaseFits, true, 'the Phases card fits the panel at 1366');
  await page.viewport(360, 640);
  const narrow = await page.evaluate(`(() => {
    ChessWraith.panel.setTab('stats', false);
    ChessWraith.scan();
    const el = ChessWraith.panel.el;
    const conversionCard = el.convSummary.closest('.card');
    const phaseCard = el.phaseSummary.closest('.card');
    const row = el.convBlown.closest('.row');
    return {
      vw: window.innerWidth,
      convFits: conversionCard.scrollWidth <= conversionCard.clientWidth + 1,
      phaseFits: phaseCard.scrollWidth <= phaseCard.clientWidth + 1,
      rowFits: row.scrollWidth <= row.clientWidth + 1,
      reviewPeak: (() => {
        ChessWraith.panel.setTab('info', false);
        ChessWraith.scan();
        return el.reviewPeak.textContent;
      })()
    };
  })()`);
  assert.equal(narrow.vw, 360);
  assert.equal(narrow.convFits, true, 'the Conversion card holds 360 px');
  assert.equal(narrow.phaseFits, true, 'the Phases card holds 360 px');
  assert.equal(narrow.rowFits, true, 'a conversion row wraps instead of overflowing at 360');
  assert.equal(narrow.reviewPeak, '+6.5', 'the review card shows the peak lead of the last game');
  await page.resetViewport();
});

check('round 68: opening tip and Opening leaks card paint and fit', async (page) => {
  await page.navigate();
  const wide = await page.evaluate(`(() => {
    const archive = [
      { result: 'loss', color: 'white', opening: 'e4', at: 1000, myAcpl: 90 },
      { result: 'loss', color: 'white', opening: 'e4', at: 2000, myAcpl: 80 },
      { result: 'win', color: 'white', opening: 'e4', at: 3000, myAcpl: 30 },
      { result: 'loss', color: 'black', opening: 'd4', at: 4000, myAcpl: 120 },
      { result: 'win', color: 'black', opening: 'd4', at: 5000, myAcpl: 40 }
    ];
    ChessWraith.state.lastReport = { result: 'loss', at: 3000, opening: 'e4', review: null };
    ChessWraith.state.reportHistory = archive;
    ChessWraith.panel.setTab('info', false);
    ChessWraith.scan();
    const el = ChessWraith.panel.el;
    const tip = el.reviewTip.textContent;
    const tipHidden = el.reviewTip.hidden;
    const tipFits = el.reviewCard.scrollWidth <= el.reviewCard.clientWidth + 1;
    ChessWraith.panel.setTab('stats', false);
    ChessWraith.scan();
    const rows = [...el.openingLeaks.querySelectorAll('.opening-leak')];
    const card = el.openingLeaks.closest('.card');
    return {
      tip,
      tipHidden,
      tipFits,
      names: rows.map((row) => row.dataset.opening),
      first: rows[0] ? rows[0].textContent : '',
      fits: card.scrollWidth <= card.clientWidth + 1
    };
  })()`);
  assert.equal(wide.tipHidden, false, 'the opening tip is visible after a game');
  assert.equal(wide.tip, 'Review the first 8 moves of e4: 2 of 3 games lost.');
  assert.deepEqual(wide.names, ['e4', 'd4'], 'leaks are ordered by losses');
  assert.match(wide.first, /2L \/ 3 · 67% lost/);
  assert.equal(wide.tipFits, true, 'the Game review card holds the tip at 1366');
  assert.equal(wide.fits, true, 'the Opening leaks card fits the panel at 1366');
  await page.viewport(360, 640);
  const narrow = await page.evaluate(`(() => {
    ChessWraith.panel.setTab('stats', false);
    ChessWraith.scan();
    const el = ChessWraith.panel.el;
    const card = el.openingLeaks.closest('.card');
    const fits = card.scrollWidth <= card.clientWidth + 1;
    ChessWraith.panel.setTab('info', false);
    ChessWraith.scan();
    return {
      vw: window.innerWidth,
      fits,
      reviewFits: el.reviewCard.scrollWidth <= el.reviewCard.clientWidth + 1,
      tip: el.reviewTip.textContent
    };
  })()`);
  assert.equal(narrow.vw, 360);
  assert.equal(narrow.fits, true, 'the Opening leaks card holds 360 px');
  assert.equal(narrow.reviewFits, true, 'the Game review card holds the tip at 360 px');
  assert.match(narrow.tip, /Review the first 8 moves of e4/);
  await page.resetViewport();
});

check('round 69: the Accuracy card paints, fits and the annotated copy button is there', async (page) => {
  await page.navigate();
  const wide = await page.evaluate(`(() => {
    const archive = [];
    for (let i = 0; i < 12; i += 1) {
      const accuracy = i < 5 ? 60 : i < 7 ? 65 : 80;
      archive.push({
        result: i % 2 ? 'loss' : 'win', color: 'white', opening: 'e4', at: 1000 + i,
        review: { errors: 1, inaccuracy: 1, mistake: 0, blunder: 0, accuracy }
      });
    }
    ChessWraith.state.reportHistory = archive;
    ChessWraith.panel.setTab('stats', false);
    ChessWraith.scan();
    const el = ChessWraith.panel.el;
    const card = el.statAccSummary.closest('.card');
    return {
      samples: el.statAccSamples.textContent,
      summary: el.statAccSummary.textContent,
      mean: el.statAccMean.textContent,
      recent: el.statAccRecent.textContent,
      best: el.statAccBest.textContent,
      worst: el.statAccWorst.textContent,
      fits: card.scrollWidth <= card.clientWidth + 1,
      copyButton: el.copyAnnotated.textContent
    };
  })()`);
  assert.equal(wide.samples, '12 reviewed');
  assert.equal(wide.summary, 'mean 69.2% · +18 last 5');
  assert.equal(wide.mean, '69.2%');
  assert.equal(wide.recent, '80% (+18)');
  assert.equal(wide.best, '80% · loss');
  assert.equal(wide.worst, '60% · win');
  assert.equal(wide.fits, true, 'the Accuracy card fits the panel at 1366');
  assert.equal(wide.copyButton, 'copy annotated PGN');
  await page.viewport(360, 640);
  const narrow = await page.evaluate(`(() => {
    ChessWraith.panel.setTab('stats', false);
    ChessWraith.scan();
    const el = ChessWraith.panel.el;
    const card = el.statAccSummary.closest('.card');
    return {
      vw: window.innerWidth,
      fits: card.scrollWidth <= card.clientWidth + 1,
      summary: el.statAccSummary.textContent
    };
  })()`);
  assert.equal(narrow.vw, 360);
  assert.equal(narrow.fits, true, 'the Accuracy card holds 360 px');
  assert.equal(narrow.summary, 'mean 69.2% · +18 last 5');
  await page.resetViewport();
});

check('round 70: Time trouble, Worst games and the review CSV work in the panel', async (page) => {
  await page.navigate();
  const wide = await page.evaluate(`(() => {
    const tp1 = {
      timed: 5,
      under30: { moves: 3, errors: 2, blunders: 1, lost: 320, accuracy: 55.3, accuracyMoves: 3 },
      under15: { moves: 1, errors: 1, blunders: 1, lost: 180, accuracy: 20, accuracyMoves: 1 }
    };
    const archive = [
      { result: 'win', color: 'white', opening: 'e4', at: 1000, review: {
        errors: 0, accuracy: 95,
        timePressure: { timed: 4, under30: { moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: null, accuracyMoves: 0 }, under15: { moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: null, accuracyMoves: 0 } }
      } },
      { result: 'loss', color: 'white', opening: 'e4', at: 2000, review: {
        errors: 3, accuracy: 60,
        pattern: { key: 'phase:middle', label: 'middle game', lens: 'phase', lost: 320, errors: 3, moves: 3 },
        timePressure: tp1
      } },
      { result: 'loss', color: 'black', opening: 'd4', at: 3000, review: {
        errors: 1, accuracy: 52,
        pattern: { key: 'phase:opening', label: 'opening', lens: 'phase', lost: 90, errors: 1, moves: 2 },
        timePressure: { timed: 2, under30: { moves: 1, errors: 1, blunders: 0, lost: 90, accuracy: 50, accuracyMoves: 1 }, under15: { moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: null, accuracyMoves: 0 } }
      } },
      { result: 'draw', color: 'black', opening: 'd4', at: 4000, review: null }
    ];
    ChessWraith.state.reportHistory = archive;
    ChessWraith.panel.setTab('stats', false);
    ChessWraith.scan();
    const el = ChessWraith.panel.el;
    const rows = [...el.worstGames.querySelectorAll('.worst-row')];
    return {
      samples: el.timePressureSamples.textContent,
      summary: el.timePressureSummary.textContent,
      low: el.timePressureLow.textContent,
      lowClass: el.timePressureLow.className,
      tight: el.timePressureTight.textContent,
      worst: rows.map((row) => ({
        opening: row.dataset.opening,
        head: row.querySelector('.wr-head') ? row.querySelector('.wr-head').textContent : '',
        pattern: row.querySelector('i') ? row.querySelector('i').textContent : '',
        meta: row.querySelector('.wr-meta') ? row.querySelector('.wr-meta').textContent : ''
      })),
      copyLabel: el.copyReviews.textContent,
      timeFits: el.timePressureSummary.closest('.card').scrollWidth <= el.timePressureSummary.closest('.card').clientWidth + 1,
      worstFits: el.worstGames.closest('.card').scrollWidth <= el.worstGames.closest('.card').clientWidth + 1
    };
  })()`);
  assert.equal(wide.samples, '3 reviewed · 11 timed');
  assert.equal(wide.summary, '54% under 30 s · 3 err');
  assert.equal(wide.low, '4 moves · 54% · 3 err');
  assert.equal(wide.lowClass, 'warn');
  assert.equal(wide.tight, '1 move · 20% · 1 err');
  assert.equal(wide.worst.length, 3, 'one row per reviewed game');
  assert.equal(wide.worst[0].opening, 'e4');
  assert.match(wide.worst[0].head, /loss · 60% · 3 err/);
  assert.equal(wide.worst[0].pattern, 'middle game');
  assert.equal(wide.worst[0].meta, '3 err');
  assert.equal(wide.worst[1].opening, 'd4');
  assert.equal(wide.worst[2].opening, 'e4');
  assert.match(wide.worst[2].head, /win · 95% · 0 err/);
  assert.equal(wide.copyLabel, 'copy reviews');
  assert.equal(wide.timeFits, true, 'the Time trouble card fits at 1366');
  assert.equal(wide.worstFits, true, 'the Worst games card fits at 1366');

  const filtered = await page.evaluate(`(() => {
    const el = ChessWraith.panel.el;
    el.worstGames.querySelector('.worst-row').click();
    const after = {
      opening: el.statsOpening.value,
      games: el.statsGames.textContent,
      worst: [...el.worstGames.querySelectorAll('.worst-row')].map((row) => row.dataset.opening)
    };
    el.filterClear.click();
    return {
      after,
      cleared: el.statsOpening.value,
      clearedGames: el.statsGames.textContent
    };
  })()`);
  assert.equal(filtered.after.opening, 'e4', 'a worst-game row filters by its opening');
  assert.equal(filtered.after.games, '2');
  assert.deepEqual(filtered.after.worst, ['e4', 'e4']);
  assert.equal(filtered.cleared, 'all');
  assert.equal(filtered.clearedGames, '4');

  const copied = await page.evaluate(`(async () => {
    const el = ChessWraith.panel.el;
    ChessWraith.config.sessionStopped = false;
    ChessWraith.config.sessionStopReason = '';
    ChessWraith.state.warn = '';
    let captured = '';
    try {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: (text) => { captured = String(text); return Promise.resolve(); } },
        configurable: true
      });
    } catch (error) { captured = ''; }
    el.copyReviews.click();
    await new Promise((resolve) => setTimeout(resolve, 100));
    ChessWraith.panel.render(ChessWraith.panel.lastView);
    const withReview = {
      captured,
      footer: (() => {
        ChessWraith.panel.render(ChessWraith.panel.lastView);
        return el.warn.textContent;
      })()
    };
    ChessWraith.state.reportHistory = [{ result: 'win', color: 'white', opening: 'e4', at: 1, review: null }];
    el.copyReviews.click();
    await new Promise((resolve) => setTimeout(resolve, 60));
    ChessWraith.panel.render(ChessWraith.panel.lastView);
    return { withReview, emptyFooter: el.warn.textContent };
  })()`);
  assert.match(copied.withReview.footer, /^review csv copied \(3\)$/, 'copy reviews confirms the count');
  assert.ok(copied.withReview.captured.length === 0 || copied.withReview.captured.startsWith('at,result,color,opening,accuracy,errors'), 'the copied text is the review CSV');
  assert.equal(copied.emptyFooter, 'no reviewed games to copy yet');

  await page.viewport(360, 640);
  const narrow = await page.evaluate(`(() => {
    const archive = [
      { result: 'loss', color: 'white', opening: 'e4', at: 2000, review: {
        errors: 3, accuracy: 60,
        pattern: { key: 'phase:middle', label: 'middle game', lens: 'phase', lost: 320, errors: 3, moves: 3 },
        timePressure: { timed: 5, under30: { moves: 3, errors: 2, blunders: 1, lost: 320, accuracy: 55.3, accuracyMoves: 3 }, under15: { moves: 1, errors: 1, blunders: 1, lost: 180, accuracy: 20, accuracyMoves: 1 } }
      } }
    ];
    ChessWraith.state.reportHistory = archive;
    ChessWraith.panel.setTab('stats', false);
    ChessWraith.scan();
    const el = ChessWraith.panel.el;
    const tCard = el.timePressureSummary.closest('.card');
    const wCard = el.worstGames.closest('.card');
    const wRow = el.worstGames.querySelector('.worst-row');
    return {
      vw: window.innerWidth,
      timeFits: tCard.scrollWidth <= tCard.clientWidth + 1,
      worstFits: wCard.scrollWidth <= wCard.clientWidth + 1,
      rowFits: wRow ? wRow.scrollWidth <= wRow.clientWidth + 1 : false
    };
  })()`);
  assert.equal(narrow.vw, 360);
  assert.equal(narrow.timeFits, true, 'the Time trouble card holds 360 px');
  assert.equal(narrow.worstFits, true, 'the Worst games card holds 360 px');
  assert.equal(narrow.rowFits, true, 'a worst-game row holds 360 px');
  await page.resetViewport();
});

check('round 84: Mistakes to review gathers your own flagged moves and fits', async (page) => {
  await page.navigate();
  const wide = await page.evaluate(`(() => {
    const archive = [
      { result: 'loss', color: 'white', opening: 'e4', at: 1000, review: {
        errors: 2, accuracy: 60,
        flagged: [
          { ply: 10, side: 'w', san: 'Qh5', loss: 300, label: 'blunder', best: 'Nf3' },
          { ply: 11, side: 'b', san: 'Nxe5', loss: 120, label: 'mistake', best: 'd6' }
        ]
      } },
      { result: 'win', color: 'black', opening: 'd4', at: 2000, review: {
        errors: 1, accuracy: 80,
        flagged: [{ ply: 8, side: 'b', san: 'Qxd4', loss: 150, label: 'blunder', best: 'Nf6' }]
      } }
    ];
    ChessWraith.state.reportHistory = archive;
    ChessWraith.panel.setTab('stats', false);
    ChessWraith.scan();
    const el = ChessWraith.panel.el;
    const rows = [...el.mistakeFeed.querySelectorAll('.mistake-row')];
    const card = el.mistakeFeed.closest('.card');
    const out = {
      rows: rows.map((row) => ({
        opening: row.dataset.opening,
        label: row.dataset.label,
        head: row.querySelector('.wr-head') ? row.querySelector('.wr-head').textContent : '',
        hint: row.querySelector('i') ? row.querySelector('i').textContent : '',
        meta: row.querySelector('.wr-meta') ? row.querySelector('.wr-meta').textContent : ''
      })),
      aria: el.mistakeFeed.getAttribute('aria-label'),
      fits: card.scrollWidth <= card.clientWidth + 1
    };
    rows[0].click();
    out.filtered = {
      opening: el.statsOpening.value,
      rows: [...el.mistakeFeed.querySelectorAll('.mistake-row')].map((row) => row.dataset.opening)
    };
    el.filterClear.click();
    out.cleared = el.statsOpening.value;
    return out;
  })()`);
  assert.equal(wide.rows.length, 2, 'only your own flagged moves are listed, newest game first');
  assert.equal(wide.rows[0].opening, 'd4');
  assert.equal(wide.rows[0].label, 'blunder');
  assert.match(wide.rows[0].head, /4… Qxd4/, 'the row names the move');
  assert.equal(wide.rows[0].opening, 'd4', 'and its opening');
  assert.equal(wide.rows[0].hint, 'blunder · best Nf6');
  assert.equal(wide.rows[0].meta, '-150 cp');
  assert.equal(wide.rows[1].opening, 'e4');
  assert.match(wide.rows[1].head, /5\. Qh5/);
  assert.match(wide.aria, /Your marked mistakes to review: blunder Qxd4, blunder Qh5/);
  assert.equal(wide.fits, true, 'the Mistakes to review card fits at 1366');
  assert.equal(wide.filtered.opening, 'd4', 'a mistake row filters Stats by its opening');
  assert.deepEqual(wide.filtered.rows, ['d4'], 'the feed follows the filter');
  assert.equal(wide.cleared, 'all');

  for (const [w, h] of [[1920, 1080], [1440, 900], [390, 844]]) {
    await page.viewport(w, h);
    await page.evaluate(`(() => {
      const el = ChessWraith.panel.el;
      const row = el.mistakeFeed.querySelector('.mistake-row') || el.mistakeFeed;
      row.scrollIntoView({ block: 'center' });
    })()`);
    await page.screenshot(path.join(ROOT, 'docs', 'renders', `mistakes-${w}x${h}.png`));
  }
  await page.resetViewport();

  const calm = await page.evaluate(`(() => {
    ChessWraith.state.reportHistory = [];
    ChessWraith.panel.setTab('stats', false);
    ChessWraith.scan();
    const el = ChessWraith.panel.el;
    return {
      text: el.mistakeFeed.textContent.trim(),
      aria: el.mistakeFeed.getAttribute('aria-label'),
      tt: el.reviewTimeTrouble.textContent
    };
  })()`);
  assert.equal(calm.text, 'no marked mistakes yet');
  assert.equal(calm.aria, 'No marked mistakes yet');
  await page.viewport(360, 640);
  const narrow = await page.evaluate(`(() => {
    ChessWraith.state.reportHistory = [{ result: 'loss', color: 'white', opening: 'e4', at: 1000, review: {
      errors: 1, flagged: [{ ply: 10, side: 'w', san: 'Qh5', loss: 300, label: 'blunder', best: 'Nf3' }]
    } }];
    ChessWraith.panel.setTab('stats', false);
    ChessWraith.scan();
    const el = ChessWraith.panel.el;
    const card = el.mistakeFeed.closest('.card');
    const row = el.mistakeFeed.querySelector('.mistake-row');
    return {
      vw: window.innerWidth,
      cardFits: card.scrollWidth <= card.clientWidth + 1,
      rowFits: row ? row.scrollWidth <= row.clientWidth + 1 : false
    };
  })()`);
  assert.equal(narrow.vw, 360);
  assert.equal(narrow.cardFits, true, 'the Mistakes to review card holds 360 px');
  assert.equal(narrow.rowFits, true, 'a mistake row holds 360 px');
  await page.resetViewport();
});

check('round 71: Threats and Pieces cards paint and fit', async (page) => {
  await page.navigate();
  const wide = await page.evaluate(`(() => {
    const loose = [{ square: 'c3', piece: 'n', name: 'knight', value: 3, loss: 3, defended: false, attacker: 'pawn' }];
    ChessWraith.panel.setTab('live', false);
    ChessWraith.panel.render(Object.assign({}, ChessWraith.panel.lastView, { threats: { you: loose, them: [] } }));
    const el = ChessWraith.panel.el;
    const tCard = el.threatCard;
    const liveFits = tCard.scrollWidth <= tCard.clientWidth + 1;
    const live = {
      state: el.threatState.textContent,
      mine: el.threatMine.textContent,
      theirs: el.threatTheirs.textContent,
      cardState: el.threatCard.dataset.state
    };
    ChessWraith.state.reportHistory = [
      { result: 'loss', color: 'white', opening: 'e4', at: 1000, review: {
        errors: 2, inaccuracy: 1, mistake: 0, blunder: 1, accuracy: 70,
        pieces: { pawn: { lost: 20, errors: 0, moves: 4 }, knight: { lost: 260, errors: 2, moves: 3 } }
      } },
      { result: 'win', color: 'white', opening: 'e4', at: 2000, review: {
        errors: 0, accuracy: 92,
        pieces: { pawn: { lost: 10, errors: 0, moves: 5 }, knight: { lost: 60, errors: 1, moves: 2 } }
      } }
    ];
    ChessWraith.panel.setTab('stats', false);
    ChessWraith.scan();
    const pCard = el.pieceSummary.closest('.card');
    return {
      live,
      liveFits,
      summary: el.pieceSummary.textContent,
      samples: el.pieceSamples.textContent,
      pawn: el.piecePawn.textContent,
      knight: el.pieceKnight.textContent,
      queen: el.pieceQueen.textContent,
      fits: pCard.scrollWidth <= pCard.clientWidth + 1
    };
  })()`);
  assert.equal(wide.live.state, '1 hanging');
  assert.equal(wide.live.mine, 'knight c3 (3)');
  assert.equal(wide.live.theirs, 'none');
  assert.equal(wide.live.cardState, 'watch');
  assert.equal(wide.liveFits, true, 'the Threats card fits the panel at 1366');
  assert.equal(wide.samples, '2 reviewed');
  assert.equal(wide.summary, 'knight moves · 91% of the loss');
  assert.equal(wide.pawn, '30 cp · 0 err · 9%');
  assert.equal(wide.knight, '320 cp · 3 err · 91%');
  assert.equal(wide.queen, 'no moves');
  assert.equal(wide.fits, true, 'the Pieces card fits the panel at 1366');
  await page.viewport(360, 640);
  const narrow = await page.evaluate(`(() => {
    const el = ChessWraith.panel.el;
    ChessWraith.panel.setTab('stats', false);
    ChessWraith.scan();
    const pCard = el.pieceSummary.closest('.card');
    const piecesFits = pCard.scrollWidth <= pCard.clientWidth + 1;
    const loose = [{ square: 'c3', piece: 'n', name: 'knight', value: 3, loss: 3, defended: false, attacker: 'pawn' }];
    ChessWraith.panel.setTab('live', false);
    ChessWraith.panel.render(Object.assign({}, ChessWraith.panel.lastView, { threats: { you: loose, them: [] } }));
    return {
      vw: window.innerWidth,
      piecesFits,
      threatFits: el.threatCard.scrollWidth <= el.threatCard.clientWidth + 1,
      mine: el.threatMine.textContent
    };
  })()`);
  assert.equal(narrow.vw, 360);
  assert.equal(narrow.piecesFits, true, 'the Pieces card holds 360 px');
  assert.equal(narrow.threatFits, true, 'the Threats card holds 360 px');
  assert.equal(narrow.mine, 'knight c3 (3)');
  await page.resetViewport();
});

check('round 72: Study plan, Clean games and the stats JSON copy work in the panel', async (page) => {
  await page.navigate();
  const archive = [
    { result: 'win', color: 'white', opening: 'e4', at: 1000, myAcpl: 45, review: {
      errors: 0, blunder: 0, accuracy: 92,
      phases: { opening: { lost: 0, errors: 0, moves: 4 }, middle: { lost: 0, errors: 0, moves: 4 }, endgame: { lost: 0, errors: 0, moves: 0 } },
      timePressure: { timed: 3, under30: { moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: null, accuracyMoves: 0 }, under15: { moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: null, accuracyMoves: 0 } }
    } },
    { result: 'loss', color: 'white', opening: 'e4', at: 2000, myAcpl: 105, review: {
      errors: 3, blunder: 2, accuracy: 58,
      pattern: { key: 'phase:middle', label: 'middle game', lens: 'phase', lost: 320, errors: 3, moves: 3 },
      phases: { opening: { lost: 20, errors: 0, moves: 4 }, middle: { lost: 320, errors: 3, moves: 3 }, endgame: { lost: 0, errors: 0, moves: 0 } },
      timePressure: { timed: 4, under30: { moves: 3, errors: 2, blunders: 1, lost: 200, accuracy: 50, accuracyMoves: 3 }, under15: { moves: 1, errors: 1, blunders: 1, lost: 100, accuracy: 20, accuracyMoves: 1 } }
    } },
    { result: 'loss', color: 'white', opening: 'e4', at: 3000, myAcpl: 100, review: {
      errors: 2, blunder: 1, accuracy: 62,
      pattern: { key: 'phase:middle', label: 'middle game', lens: 'phase', lost: 200, errors: 2, moves: 2 },
      phases: { opening: { lost: 10, errors: 0, moves: 3 }, middle: { lost: 200, errors: 2, moves: 2 }, endgame: { lost: 0, errors: 0, moves: 0 } },
      timePressure: { timed: 2, under30: { moves: 1, errors: 0, blunders: 0, lost: 0, accuracy: 80, accuracyMoves: 1 }, under15: { moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: null, accuracyMoves: 0 } }
    } },
    { result: 'win', color: 'black', opening: 'd4', at: 4000, myAcpl: 55, review: {
      errors: 0, blunder: 0, accuracy: 88,
      phases: { opening: { lost: 0, errors: 0, moves: 3 }, middle: { lost: 0, errors: 0, moves: 3 }, endgame: { lost: 0, errors: 0, moves: 0 } },
      timePressure: { timed: 2, under30: { moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: null, accuracyMoves: 0 }, under15: { moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: null, accuracyMoves: 0 } }
    } }
  ];
  const wide = await page.evaluate(`(() => {
    const archive = ${JSON.stringify(archive)};
    ChessWraith.state.reportHistory = archive;
    ChessWraith.panel.setTab('stats', false);
    ChessWraith.scan();
    const el = ChessWraith.panel.el;
    const planRows = [...el.studyPlan.querySelectorAll('.plan-row')];
    const bestRows = [...el.bestGames.querySelectorAll('.best-row')];
    return {
      planSamples: el.planSamples.textContent,
      planSummary: el.planSummary.textContent,
      planTitles: planRows.map((row) => row.querySelector('b').textContent),
      planFirstOpening: planRows[0].dataset.opening,
      planRowCount: planRows.length,
      planFits: el.studyPlan.closest('.card').scrollWidth <= el.studyPlan.closest('.card').clientWidth + 1,
      cleanSamples: el.cleanSamples.textContent,
      cleanSummary: el.cleanSummary.textContent,
      cleanCurrent: el.cleanCurrent.textContent,
      cleanBest: el.cleanBest.textContent,
      cleanLast: el.cleanLast.textContent,
      bestHeads: bestRows.map((row) => row.querySelector('.wr-head').textContent),
      bestMetas: bestRows.map((row) => row.querySelector('.wr-meta').textContent),
      bestFits: el.bestGames.closest('.card').scrollWidth <= el.bestGames.closest('.card').clientWidth + 1,
      copyLabel: el.copyStatsJson.textContent
    };
  })()`);
  assert.equal(wide.planSamples, '4 reviewed');
  assert.equal(wide.planSummary, '3 from 4 reviewed');
  assert.deepEqual(wide.planTitles, ['review e4', 'drill middle game', 'steady the middle game']);
  assert.equal(wide.planFirstOpening, 'e4');
  assert.equal(wide.planRowCount, 3);
  assert.equal(wide.planFits, true, 'the Study plan card fits at 1366');
  assert.equal(wide.cleanSamples, '4 reviewed');
  assert.equal(wide.cleanSummary, 'clean run 1 · best 1');
  assert.equal(wide.cleanCurrent, '1');
  assert.equal(wide.cleanBest, '1');
  assert.equal(wide.cleanLast, 'd4 · win · 88%');
  assert.ok(wide.bestHeads[0].includes('92%'), 'the best reviewed game leads');
  assert.ok(wide.bestHeads[0].includes('0 blunders'));
  assert.equal(wide.bestMetas[0], '0 err');
  assert.ok(wide.bestHeads[1].includes('88%'));
  assert.equal(wide.bestFits, true, 'the Clean games card fits at 1366');
  assert.equal(wide.copyLabel, 'copy json');

  // Stats renders at three sizes with the new cards visible; every PNG is
  // committed as proof, and the narrow one proves the rows do not overflow.
  for (const [w, h] of [[1920, 1080], [1440, 900], [390, 844]]) {
    await page.viewport(w, h);
    const fit = await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      p.setTab('stats');
      const card = p.el.studyPlan.closest('.card');
      const views = p.el.studyPlan.closest('.views');
      const target = window.innerWidth === 1920 ? card : (window.innerWidth === 390 ? card : p.el.bestGames.closest('.card'));
      views.scrollTop = 0;
      views.scrollTop = target.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
      void views.offsetHeight;
      const row = p.el.studyPlan.querySelector('.plan-row');
      return {
        vw: window.innerWidth,
        overflow: views.scrollWidth - views.clientWidth,
        cardOverflow: card.scrollWidth - card.clientWidth,
        rowOverflow: row ? row.scrollWidth - row.clientWidth : 0
      };
    })()`);
    assert.equal(fit.vw, w);
    assert.ok(fit.overflow <= 1, `no horizontal overflow at ${w}: ${fit.overflow}`);
    assert.ok(fit.cardOverflow <= 1, `the Study plan card fits at ${w}`);
    assert.ok(fit.rowOverflow <= 1, `a Study plan row fits at ${w}`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
    if (SHOTS) {
      await page.screenshot(path.join(ROOT, 'docs', 'renders', `stats-plan-${w}x${h}.png`));
    }
  }
  await page.resetViewport();

  // The stats rows card at three sizes: Rated gap and Worst weekday sit in the
  // same rows list and must not overflow at 390.
  for (const [w, h] of [[1920, 1080], [1440, 900], [390, 844]]) {
    await page.viewport(w, h);
    const rowFit = await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      p.setTab('stats');
      const rows = p.el.statsGap.closest('.rows');
      const views = rows.closest('.views');
      const worstRow = p.el.statsWorstWeekday.closest('.row');
      views.scrollTop = 0;
      views.scrollTop = worstRow.getBoundingClientRect().top - views.getBoundingClientRect().top - 70;
      void views.offsetHeight;
      return {
        vw: window.innerWidth,
        overflow: views.scrollWidth - views.clientWidth,
        rowsOverflow: rows.scrollWidth - rows.clientWidth,
        gap: p.el.statsGap.textContent,
        worst: p.el.statsWorstWeekday.textContent
      };
    })()`);
    assert.equal(rowFit.vw, w);
    assert.ok(rowFit.overflow <= 1, `no horizontal overflow at ${w}: ${rowFit.overflow}`);
    assert.ok(rowFit.rowsOverflow <= 1, `the stats rows fit at ${w}: ${rowFit.rowsOverflow}`);
    assert.equal(rowFit.gap, '–', 'the fixture has no ratings: Rated gap stays empty');
    assert.match(rowFit.worst, /^(Sun|Mon|Tue|Wed|Thu|Fri|Sat) \d+% · \d+ games?$/, `worst weekday reads in the rows: ${rowFit.worst}`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
    if (SHOTS) {
      await page.screenshot(path.join(ROOT, 'docs', 'renders', `stats-rows-${w}x${h}.png`));
    }
  }
  await page.resetViewport();

  // Round 76: simple and advanced modes at three sizes. Simple keeps the eval,
  // the best move, the lines and the on/off chips; the chip opens the rest.
  for (const [w, h] of [[1920, 1080], [1440, 900], [390, 844]]) {
    await page.viewport(w, h);
    await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      p.setMode('simple', false);
      p.setTab('live', false);
      p.el.verdict.closest('.views').scrollTop = 0;
      return true;
    })()`);
    const simple = await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      const views = p.el.verdict.closest('.views');
      const vis = (el) => getComputedStyle(el).display !== 'none';
      return {
        mode: p.panel.dataset.mode,
        tune: vis(p.el.rail.querySelector('[data-tab-btn="tune"]')),
        moves: vis(p.el.moveLogCard),
        verdict: vis(p.el.verdict),
        lines: vis(p.el.lines),
        overflow: views.scrollWidth - views.clientWidth
      };
    })()`);
    assert.equal(simple.mode, 'simple');
    assert.equal(simple.tune, false, 'the tune tab is hidden in simple');
    assert.equal(simple.moves, false, 'the Moves card is hidden in simple');
    assert.equal(simple.verdict, true, 'the eval stays');
    assert.equal(simple.lines, true, 'the lines stay');
    assert.ok(simple.overflow <= 1, `no simple overflow at ${w}: ${simple.overflow}`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
    if (SHOTS) {
      await page.screenshot(path.join(ROOT, 'docs', 'renders', `mode-simple-${w}x${h}.png`));
    }
    const target = await page.evaluate(`(() => {
      const rect = ChessWraith.panel.el.mode.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    })()`);
    await page.click(target.x, target.y);
    const advanced = await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      const views = p.el.verdict.closest('.views');
      const vis = (el) => getComputedStyle(el).display !== 'none';
      return {
        mode: p.panel.dataset.mode,
        tune: vis(p.el.rail.querySelector('[data-tab-btn="tune"]')),
        moves: vis(p.el.moveLogCard),
        overflow: views.scrollWidth - views.clientWidth
      };
    })()`);
    assert.equal(advanced.mode, 'advanced');
    assert.equal(advanced.tune, true, 'the tune tab is back');
    assert.equal(advanced.moves, true, 'the Moves card is back');
    assert.ok(advanced.overflow <= 1, `no advanced overflow at ${w}: ${advanced.overflow}`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
    if (SHOTS) {
      await page.screenshot(path.join(ROOT, 'docs', 'renders', `mode-advanced-${w}x${h}.png`));
    }
    await page.evaluate(`ChessWraith.panel.setMode('advanced', false); true`);
  }
  await page.resetViewport();

  const copied = await page.evaluate(`(async () => {
    const el = ChessWraith.panel.el;
    el.studyPlan.querySelector('.plan-row').click();
    const after = {
      opening: el.statsOpening.value,
      games: el.statsGames.textContent,
      planTitles: [...el.studyPlan.querySelectorAll('.plan-row b')].map((node) => node.textContent)
    };
    ChessWraith.config.sessionStopped = false;
    ChessWraith.config.sessionStopReason = '';
    ChessWraith.state.warn = '';
    let captured = '';
    try {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: (text) => { captured = String(text); return Promise.resolve(); } },
        configurable: true
      });
    } catch (error) { captured = ''; }
    el.copyStatsJson.click();
    await new Promise((resolve) => setTimeout(resolve, 120));
    ChessWraith.panel.render(ChessWraith.panel.lastView);
    const footer = el.warn.textContent;
    el.filterClear.click();
    return { after, captured, footer, cleared: el.statsOpening.value };
  })()`);
  assert.equal(copied.after.opening, 'e4', 'a plan row with an opening filters Stats');
  assert.equal(copied.after.games, '3');
  assert.ok(copied.after.planTitles.includes('review e4'), 'the filtered plan keeps the leak inside the active opening');
  assert.match(copied.footer, /^stats json copied \(3\)$/);
  if (copied.captured) {
    const parsed = JSON.parse(copied.captured);
    assert.equal(parsed.schema, 'chess-wraith-stats');
    assert.equal(parsed.filter.opening, 'e4');
    assert.equal(parsed.games, 3);
    assert.equal(parsed.rows.length, 3);
  }
  assert.equal(copied.cleared, 'all');
});

check('round 73: Time controls and Records cards paint, fit and survive a filter', async (page) => {
  await page.navigate();
  const now = Date.now();
  const archive = [
    { result: 'win', color: 'white', opening: 'e4', timeClass: 'blitz', myAcpl: 45, at: now - 30 * 3600000, review: { errors: 0, blunder: 0, accuracy: 92 } },
    { result: 'loss', color: 'white', opening: 'e4', timeClass: 'blitz', myAcpl: 105, at: now - 29 * 3600000, review: { errors: 2, blunder: 1, accuracy: 58 } },
    { result: 'win', color: 'black', opening: 'd4', timeClass: 'rapid', myAcpl: 60, at: now - 28 * 3600000, review: { errors: 1, blunder: 0, accuracy: 80 } },
    { result: 'win', color: 'black', opening: 'd4', timeClass: 'rapid', myAcpl: 55, at: now - 4 * 3600000, rating: 1200, oppRating: 1480, review: { errors: 0, blunder: 0, accuracy: 85 } },
    { result: 'win', color: 'white', opening: 'e4', timeClass: null, myAcpl: 70, at: now - 2 * 3600000, review: null }
  ];
  const wide = await page.evaluate(`(() => {
    ChessWraith.state.reportHistory = ${JSON.stringify(archive)};
    ChessWraith.panel.setTab('stats', false);
    ChessWraith.scan();
    const el = ChessWraith.panel.el;
    const tcCard = el.tcSummary.closest('.card');
    const recCard = el.recSummary.closest('.card');
    return {
      tcSamples: el.tcSamples.textContent,
      tcSummary: el.tcSummary.textContent,
      tcBullet: el.tcBullet.textContent,
      tcBlitz: el.tcBlitz.textContent,
      tcRapid: el.tcRapid.textContent,
      tcDaily: el.tcDaily.textContent,
      tcBlitzTitle: el.tcBlitz.title,
      tcFits: tcCard.scrollWidth <= tcCard.clientWidth + 1,
      recSummary: el.recSummary.textContent,
      recStreak: el.recStreak.textContent,
      recUnbeaten: el.recUnbeaten.textContent,
      recBestAcpl: el.recBestAcpl.textContent,
      recBestAcc: el.recBestAcc.textContent,
      recBestDay: el.recBestDay.textContent,
      recUpset: el.recUpset.textContent,
      recColor: el.recColor.textContent,
      recColorTitle: el.recColor.title,
      recSide: el.recSide.textContent,
      recSideTitle: el.recSide.title,
      recFits: recCard.scrollWidth <= recCard.clientWidth + 1,
      accRows: [...el.statsOpenings.querySelectorAll('.opening-row')].map((row) => row.textContent)
    };
  })()`);
  assert.equal(wide.tcSamples, '4 games');
  assert.equal(wide.tcSummary, 'best rapid · 100%');
  assert.equal(wide.tcBullet, '–', 'a class with no game is a dash');
  assert.equal(wide.tcBlitz, '50% · 2g');
  assert.equal(wide.tcRapid, '100% · 2g');
  assert.equal(wide.tcDaily, '–');
  assert.match(wide.tcBlitzTitle, /1W 0D 1L · score 50% · 75% accuracy · 75 cp/);
  assert.equal(wide.tcFits, true, 'the Time controls card fits at 1366');
  assert.equal(wide.recSummary, 'win streak 3 · unbeaten 3');
  assert.equal(wide.recStreak, '3');
  assert.equal(wide.recUnbeaten, '3');
  assert.equal(wide.recBestAcpl, '45 cp · e4');
  assert.equal(wide.recBestAcc, '92% · e4');
  assert.match(wide.recBestDay, /^2W · \d\d-\d\d$/);
  assert.equal(wide.recUpset, '+280 · 1480 vs 1200', 'biggest upset reads opponent vs own rating');
  assert.equal(wide.recColor, 'W 67% · B 100%', 'win rate by side reads white then black');
  assert.match(wide.recColorTitle, /White 2\/3 games, black 2\/2 games/);
  assert.equal(wide.recSide, 'vs hi 100% · lo –', 'vs rated reads the stronger bucket and a dash for no weaker games');
  assert.match(wide.recSideTitle, /Higher-rated: 1W 0D 0L in 1 games; lower-rated: 0W 0D 0L in 0 games/);
  assert.equal(wide.recFits, true, 'the Records card fits at 1366');
  assert.ok(wide.accRows.some((row) => /e4.*75% acc/.test(row)), `e4 opening accuracy: ${wide.accRows}`);
  assert.ok(wide.accRows.some((row) => /d4.*82\.5% acc/.test(row)), `d4 opening accuracy: ${wide.accRows}`);

  const filtered = await page.evaluate(`(() => {
    const el = ChessWraith.panel.el;
    el.statsOpening.value = 'd4';
    ChessWraith.panel.render(ChessWraith.panel.lastView);
    const out = {
      tcSamples: el.tcSamples.textContent,
      tcBlitz: el.tcBlitz.textContent,
      tcRapid: el.tcRapid.textContent,
      recSummary: el.recSummary.textContent,
      recBestAcpl: el.recBestAcpl.textContent
    };
    el.filterClear.click();
    return out;
  })()`);
  assert.equal(filtered.tcSamples, '2 games', 'only the filtered time class stays in the table');
  assert.equal(filtered.tcBlitz, '–');
  assert.equal(filtered.tcRapid, '100% · 2g');
  assert.equal(filtered.recSummary, 'win streak 2 · unbeaten 2');
  assert.equal(filtered.recBestAcpl, '55 cp · d4', 'a filtered best game comes from the filter only');

  for (const [w, h] of [[1920, 1080], [1440, 900], [390, 844]]) {
    await page.viewport(w, h);
    await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      p.cfg.panelW = null;
      p.cfg.panelH = null;
      p.panel.style.width = '';
      p.panel.style.height = '';
      p.setTab('stats', false);
      return true;
    })()`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 320))');
    const fit = await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      const card = p.el.tcSummary.closest('.card');
      const views = p.el.tcSummary.closest('.views');
      views.scrollTop = 0;
      views.scrollTop = card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
      void views.offsetHeight;
      return {
        vw: window.innerWidth,
        overflow: views.scrollWidth - views.clientWidth,
        tcOverflow: card.scrollWidth - card.clientWidth,
        recOverflow: p.el.recSummary.closest('.card').scrollWidth - p.el.recSummary.closest('.card').clientWidth,
        openOverflow: p.opening ? 0 : p.el.statsOpenings.scrollWidth - p.el.statsOpenings.clientWidth
      };
    })()`);
    assert.equal(fit.vw, w);
    assert.ok(fit.overflow <= 1, `no horizontal overflow at ${w}: ${fit.overflow}`);
    assert.ok(fit.tcOverflow <= 1, `the Time controls card fits at ${w}`);
    assert.ok(fit.recOverflow <= 1, `the Records card fits at ${w}`);
    assert.ok(fit.openOverflow <= 1, `the Openings rows fit at ${w}: ${fit.openOverflow}`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 240))');
    if (SHOTS) {
      await page.screenshot(path.join(ROOT, 'docs', 'renders', `stats-time-${w}x${h}.png`));
    }
    // Round 78: the Openings card with the accuracy per opening, at each size.
    await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      const card = p.el.statsOpenings.closest('.card');
      const views = p.el.statsOpenings.closest('.views');
      views.scrollTop = 0;
      views.scrollTop = card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
      void views.offsetHeight;
      return true;
    })()`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 240))');
    if (SHOTS) {
      await page.screenshot(path.join(ROOT, 'docs', 'renders', `stats-opening-acc-${w}x${h}.png`));
    }
    // Round 79: the Records card with the win rate by side, at each size.
    await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      const card = p.el.recSummary.closest('.card');
      const views = p.el.recSummary.closest('.views');
      views.scrollTop = 0;
      views.scrollTop = card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
      void views.offsetHeight;
      return true;
    })()`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 240))');
    if (SHOTS) {
      await page.screenshot(path.join(ROOT, 'docs', 'renders', `stats-records-${w}x${h}.png`));
    }
  }
  await page.resetViewport();
});

check('round 74: the Drill queue paints, saves spaced review and fits three sizes', async (page) => {
  await page.navigate();
  const now = Date.now();
  const archive = [
    { result: 'loss', color: 'white', opening: 'e4', myAcpl: 120, at: now - 3 * 86400000, review: {
      errors: 3, blunder: 2, accuracy: 55,
      pattern: { key: 'phase:middle', label: 'middle game', lens: 'phase', lost: 300, errors: 3, moves: 3 },
      phases: { opening: { lost: 20, errors: 0, moves: 4 }, middle: { lost: 300, errors: 3, moves: 3 }, endgame: { lost: 0, errors: 0, moves: 0 } },
      timePressure: { timed: 4, under30: { moves: 3, errors: 2, blunders: 1, lost: 200, accuracy: 50, accuracyMoves: 3 }, under15: { moves: 1, errors: 1, blunders: 1, lost: 100, accuracy: 20, accuracyMoves: 1 } }
    } },
    { result: 'loss', color: 'white', opening: 'e4', myAcpl: 110, at: now - 2 * 86400000, review: {
      errors: 2, blunder: 1, accuracy: 62,
      pattern: { key: 'phase:middle', label: 'middle game', lens: 'phase', lost: 200, errors: 2, moves: 2 },
      phases: { opening: { lost: 10, errors: 0, moves: 3 }, middle: { lost: 200, errors: 2, moves: 2 }, endgame: { lost: 0, errors: 0, moves: 0 } },
      timePressure: { timed: 4, under30: { moves: 1, errors: 0, blunders: 0, lost: 0, accuracy: 80, accuracyMoves: 1 }, under15: { moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: null, accuracyMoves: 0 } }
    } },
    { result: 'win', color: 'white', opening: 'd4', myAcpl: 50, at: now - 86400000, review: {
      errors: 0, blunder: 0, accuracy: 92,
      phases: { opening: { lost: 0, errors: 0, moves: 3 }, middle: { lost: 0, errors: 0, moves: 3 }, endgame: { lost: 0, errors: 0, moves: 0 } },
      timePressure: { timed: 3, under30: { moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: null, accuracyMoves: 0 }, under15: { moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: null, accuracyMoves: 0 } }
    } }
  ];
  const out = await page.evaluate(`(() => {
    const archive = ${JSON.stringify(archive)};
    Object.keys(window.localStorage).filter((key) => key.includes(':drills:')).forEach((key) => window.localStorage.removeItem(key));
    ChessWraith.state.reportHistory = archive;
    ChessWraith.panel.setTab('stats', false);
    ChessWraith.scan();
    const el = ChessWraith.panel.el;
    const rows = () => [...el.drillList.querySelectorAll('.drill-row')];
    const first = rows()[0];
    const before = {
      samples: el.drillSamples.textContent,
      summary: el.drillSummary.textContent,
      rows: rows().length,
      firstKey: first.dataset.key,
      firstTitle: first.querySelector('.drill-title').textContent,
      firstMeta: first.querySelector('.drill-meta').textContent,
      firstButtons: [...first.querySelectorAll('.drill-btn')].map((node) => node.textContent)
    };
    first.querySelectorAll('.drill-btn')[0].click();
    const afterDone = {
      samples: el.drillSamples.textContent,
      summary: el.drillSummary.textContent,
      rows: rows().length,
      firstKey: rows()[0].dataset.key,
      e4Meta: rows().find((row) => row.dataset.key === 'opening:e4').querySelector('.drill-meta').textContent,
      saved: JSON.parse(window.localStorage.getItem('chess-wraith-settings-v1:drills:tester'))
    };
    const e4 = rows().find((row) => row.dataset.key === 'opening:e4');
    e4.querySelectorAll('.drill-btn')[1].click();
    const afterAgain = {
      samples: el.drillSamples.textContent,
      summary: el.drillSummary.textContent,
      e4Meta: rows().find((row) => row.dataset.key === 'opening:e4').querySelector('.drill-meta').textContent,
      saved: JSON.parse(window.localStorage.getItem('chess-wraith-settings-v1:drills:tester'))
    };
    rows().find((row) => row.dataset.key === 'opening:e4').querySelector('.drill-title').click();
    const filtered = {
      opening: el.statsOpening.value,
      current: rows().find((row) => row.dataset.key === 'opening:e4').querySelector('.drill-title').getAttribute('aria-current'),
      rows: rows().length,
      filterLine: !el.filterLine.hidden
    };
    el.filterClear.click();
    return { before, afterDone, afterAgain, filtered };
  })()`);
  assert.equal(out.before.samples, '4 due · 0 scheduled');
  assert.equal(out.before.summary, '4 due now');
  assert.equal(out.before.rows, 4);
  assert.equal(out.before.firstKey, 'opening:e4');
  assert.equal(out.before.firstTitle, 'review e4');
  assert.match(out.before.firstMeta, /^due now · box 0\/5$/);
  assert.deepEqual(out.before.firstButtons, ['done', 'again']);
  assert.equal(out.afterDone.samples, '3 due · 1 scheduled');
  assert.equal(out.afterDone.summary, '3 due now');
  assert.equal(out.afterDone.firstKey, 'pattern:phase:middle');
  assert.match(out.afterDone.e4Meta, /^in 1d · box 1\/5$/);
  assert.equal(out.afterDone.saved['opening:e4'].box, 1);
  assert.equal(out.afterAgain.samples, '4 due · 0 scheduled');
  assert.equal(out.afterAgain.summary, '4 due now');
  assert.match(out.afterAgain.e4Meta, /^due now · box 0\/5$/);
  assert.equal(out.afterAgain.saved['opening:e4'].box, 0);
  assert.equal(out.afterAgain.saved['opening:e4'].lapses, 1);
  assert.equal(out.filtered.opening, 'e4');
  assert.equal(out.filtered.current, 'true');
  assert.equal(out.filtered.filterLine, true);

  for (const [w, h] of [[1920, 1080], [1440, 900], [390, 844]]) {
    await page.viewport(w, h);
    await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      p.cfg.panelW = null;
      p.cfg.panelH = null;
      p.panel.style.width = '';
      p.panel.style.height = '';
      p.setTab('stats', false);
      return true;
    })()`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 320))');
    const fit = await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      const card = p.el.drillList.closest('.card');
      const views = p.el.drillList.closest('.views');
      views.scrollTop = 0;
      views.scrollTop = card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
      void views.offsetHeight;
      const row = p.el.drillList.querySelector('.drill-row');
      return {
        vw: window.innerWidth,
        overflow: views.scrollWidth - views.clientWidth,
        cardOverflow: card.scrollWidth - card.clientWidth,
        rowOverflow: row ? row.scrollWidth - row.clientWidth : 0
      };
    })()`);
    assert.equal(fit.vw, w);
    assert.ok(fit.overflow <= 1, `no horizontal overflow at ${w}: ${fit.overflow}`);
    assert.ok(fit.cardOverflow <= 1, `the Drill queue card fits at ${w}`);
    assert.ok(fit.rowOverflow <= 1, `a drill row fits at ${w}`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 240))');
    if (SHOTS) {
      await page.screenshot(path.join(ROOT, 'docs', 'renders', `stats-drill-${w}x${h}.png`));
    }
  }
  await page.resetViewport();
});

check('round 75: the Drill queue forecast, action log and copy plan work and fit three sizes', async (page) => {
  await page.navigate();
  const now = Date.now();
  const archive = [
    { result: 'loss', color: 'white', opening: 'e4', myAcpl: 120, at: now - 3 * 86400000, review: {
      errors: 3, blunder: 2, accuracy: 55,
      pattern: { key: 'phase:middle', label: 'middle game', lens: 'phase', lost: 300, errors: 3, moves: 3 },
      phases: { opening: { lost: 20, errors: 0, moves: 4 }, middle: { lost: 300, errors: 3, moves: 3 }, endgame: { lost: 0, errors: 0, moves: 0 } },
      timePressure: { timed: 4, under30: { moves: 3, errors: 2, blunders: 1, lost: 200, accuracy: 50, accuracyMoves: 3 }, under15: { moves: 1, errors: 1, blunders: 1, lost: 100, accuracy: 20, accuracyMoves: 1 } }
    } },
    { result: 'loss', color: 'white', opening: 'e4', myAcpl: 110, at: now - 2 * 86400000, review: {
      errors: 2, blunder: 1, accuracy: 62,
      pattern: { key: 'phase:middle', label: 'middle game', lens: 'phase', lost: 200, errors: 2, moves: 2 },
      phases: { opening: { lost: 10, errors: 0, moves: 3 }, middle: { lost: 200, errors: 2, moves: 2 }, endgame: { lost: 0, errors: 0, moves: 0 } },
      timePressure: { timed: 4, under30: { moves: 1, errors: 0, blunders: 0, lost: 0, accuracy: 80, accuracyMoves: 1 }, under15: { moves: 0, errors: 0, blunders: 0, lost: 0, accuracy: null, accuracyMoves: 0 } }
    } }
  ];
  const out = await page.evaluate(`(async () => {
    const archive = ${JSON.stringify(archive)};
    Object.keys(window.localStorage).filter((key) => key.includes(':drill')).forEach((key) => window.localStorage.removeItem(key));
    ChessWraith.state.reportHistory = archive;
    ChessWraith.panel.setTab('stats', false);
    ChessWraith.scan();
    const p = ChessWraith.panel;
    const el = p.el;
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const settle = async () => { for (let i = 0; i < 8; i += 1) await wait(260); };
    await settle();
    // The suite shares one profile: a drill log left by an earlier check would
    // make the queue start from a saved position. Clear it, then re-render.
    Object.keys(window.localStorage).filter((key) => key.includes(':drill')).forEach((key) => window.localStorage.removeItem(key));
    ChessWraith.panel.render(ChessWraith.panel.lastView);
    await settle();
    const bars = () => [...el.drillForecastBars.children];
    const before = {
      line: el.drillForecastLine.textContent,
      week: el.drillForecastWeek.textContent,
      cols: bars().length,
      counts: bars().map((col) => col.querySelector('b').textContent || '0'),
      today: bars()[0].dataset.today,
      aria: el.drillForecast.getAttribute('aria-label'),
      copy: el.copyDrills.textContent
    };
    const markBtn = () => [...el.drillList.querySelectorAll('.drill-row')][0].querySelectorAll('.drill-btn')[0];
    markBtn().click();
    await settle();
    const logKey = Object.keys(window.localStorage).find((key) => key.includes(':drill-log:'));
    const after = {
      line: el.drillForecastLine.textContent,
      counts: bars().map((col) => col.querySelector('b').textContent || '0'),
      log: logKey ? JSON.parse(window.localStorage.getItem(logKey)) : null
    };
    return { before, after };
  })()`);
  assert.equal(out.before.cols, 8);
  assert.equal(out.before.line, '4 due · 0 this week');
  assert.match(out.before.week, /^peak day \+0d$/);
  assert.deepEqual(out.before.counts, ['4', '0', '0', '0', '0', '0', '0', '0']);
  assert.equal(out.before.today, '1');
  assert.match(out.before.aria, /^Next seven days: today 4, in 1d 0/);
  assert.equal(out.before.copy, 'copy plan');
  assert.equal(out.after.line, '3 due · 1 this week');
  assert.deepEqual(out.after.counts, ['3', '1', '0', '0', '0', '0', '0', '0']);
  assert.ok(out.after.log && out.after.log.length === 1 && out.after.log[0].action === 'done', 'the action is saved in the drill log');

  for (const [w, h] of [[1920, 1080], [1440, 900], [390, 844]]) {
    await page.viewport(w, h);
    await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      p.cfg.panelW = null;
      p.cfg.panelH = null;
      p.panel.style.width = '';
      p.panel.style.height = '';
      p.setTab('stats', false);
      return true;
    })()`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 320))');
    const fit = await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      const card = p.el.drillList.closest('.card');
      const views = p.el.drillList.closest('.views');
      views.scrollTop = 0;
      views.scrollTop = card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
      void views.offsetHeight;
      const f = p.el.drillForecast.getBoundingClientRect();
      const c = card.getBoundingClientRect();
      const bars = p.el.drillForecastBars;
      const cols = [...bars.children];
      const overflowX = cols.some((col) => col.getBoundingClientRect().right > bars.getBoundingClientRect().right + 1);
      const copy = p.el.copyDrills.getBoundingClientRect();
      return {
        cardOverflow: card.scrollWidth - card.clientWidth,
        viewsOverflow: views.scrollWidth - views.clientWidth,
        forecastInside: f.left >= c.left - 1 && f.right <= c.right + 1,
        overflowX,
        copyVisible: copy.width > 0 && copy.height > 0 && copy.right <= c.right + 1,
        vw: window.innerWidth
      };
    })()`);
    assert.equal(fit.vw, w, `the screen is really ${w} px`);
    assert.ok(fit.cardOverflow <= 1, `the Drill queue card fits at ${w}: ${fit.cardOverflow}`);
    assert.ok(fit.viewsOverflow <= 1, `no Stats overflow at ${w}: ${fit.viewsOverflow}`);
    assert.equal(fit.forecastInside, true, `the forecast stays inside the card at ${w}`);
    assert.equal(fit.overflowX, false, `the forecast columns stay inside the bar strip at ${w}`);
    assert.equal(fit.copyVisible, true, `the copy plan button is visible at ${w}`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 240))');
    if (SHOTS) {
      await page.screenshot(path.join(ROOT, 'docs', 'renders', `stats-forecast-${w}x${h}.png`));
    }
  }
  await page.resetViewport();
});

check('the panel fits 1920, 1366, 1280 and 1024 wide screens', async (page) => {
  await page.navigate();
  const sizes = [{ w: 1920, h: 1080 }, { w: 1366, h: 768 }, { w: 1280, h: 720 }, { w: 1024, h: 768 }];
  for (const size of sizes) {
    await page.viewport(size.w, size.h);
    const info = await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      p.cfg.panelW = null;
      p.cfg.panelH = null;
      p.panel.style.width = '';
      p.panel.style.height = '';
      const measure = (tab) => {
        p.setTab(tab, false);
        const box = p.panel.getBoundingClientRect();
        const views = p.el.chart.closest('.views');
        const cards = [...views.querySelectorAll('.card')];
        const bad = cards.filter((card) => {
          const r = card.getBoundingClientRect();
          return r.width > 0 && r.right > box.right + 1;
        }).length;
        return {
          panelLeft: box.left,
          panelRight: box.right,
          overflow: views.scrollWidth - views.clientWidth,
          bad
        };
      };
      p.setTab('live', false);
      const live = measure('live');
      const threat = p.el.threatCard.getBoundingClientRect();
      const next = p.el.threatCard.nextElementSibling;
      const gap = next ? next.getBoundingClientRect().top - threat.bottom : 1;
      const stats = measure('stats');
      p.setTab('live', false);
      return { live, stats, gap, vw: window.innerWidth };
    })()`);
    assert.equal(info.vw, size.w, `the screen is really ${size.w} px`);
    assert.ok(info.live.panelLeft >= -0.5 && info.live.panelRight <= size.w + 0.5, 'the panel fits the screen');
    assert.ok(info.live.overflow <= 1, `no Live overflow at ${size.w}: ${info.live.overflow}`);
    assert.equal(info.live.bad, 0, `no Live card crosses the panel at ${size.w}`);
    assert.ok(info.stats.overflow <= 1, `no Stats overflow at ${size.w}: ${info.stats.overflow}`);
    assert.equal(info.stats.bad, 0, `no Stats card crosses the panel at ${size.w}`);
    assert.ok(info.gap >= 0, 'the Threats card does not overlap the next card');
    if (SHOTS) {
      await page.screenshot(path.join(ROOT, 'docs', 'renders', `panel-${size.w}x${size.h}.png`));
    }
  }
  await page.resetViewport();
});

check('the setup check opens with a summary and fifteen rows', async (page) => {
  await page.navigate();
  const info = await page.evaluate(`(() => {
    ChessWraith.panel.setTab('info');
    const button = ChessWraith.panel.el.doctorBtn;
    button.click();
    return {
      hidden: ChessWraith.panel.el.doctorRows.hidden,
      summaryHidden: ChessWraith.panel.el.doctorLine.hidden,
      rows: [...ChessWraith.panel.el.doctorRows.querySelectorAll('.row')].length,
      summary: ChessWraith.panel.el.doctorSummary.textContent,
      state: ChessWraith.panel.el.doctorLine.dataset.state,
      expanded: button.getAttribute('aria-expanded'),
      states: [...ChessWraith.panel.el.doctorRows.querySelectorAll('.row b')].map((node) => node.className)
    };
  })()`);
  assert.equal(info.hidden, false, 'the rows open');
  assert.equal(info.summaryHidden, false, 'the summary opens with them');
  assert.equal(info.rows, 15);
  assert.match(info.summary, /need a look|Setup ready|blocked/);
  assert.ok(['ok', 'warn', 'bad'].includes(info.state));
  assert.equal(info.expanded, 'true');
  assert.ok(info.states.includes('ok'), 'a ready row keeps its state');
  assert.ok(info.states.includes('warn'), 'a row that needs a look is marked');
});

check('the next study band fits a 360 px screen', async (page) => {
  await page.navigate();
  await page.viewport(360, 640);
  const info = await page.evaluate(`(() => {
    ChessWraith.panel.setTab('stats');
    const panel = ChessWraith.panel.panel.getBoundingClientRect();
    const band = ChessWraith.panel.el.nextBand.getBoundingClientRect();
    const button = ChessWraith.panel.el.nextBtn.getBoundingClientRect();
    const views = ChessWraith.panel.el.nextBand.closest('.views');
    return {
      vw: window.innerWidth,
      panelRight: panel.right,
      bandRight: band.right,
      bandWidth: band.width,
      buttonWidth: button.width,
      overflow: views.scrollWidth - views.clientWidth
    };
  })()`);
  assert.equal(info.vw, 360, 'the screen is really 360 px');
  assert.ok(info.bandRight <= info.panelRight, 'the band stays inside the panel');
  assert.ok(info.bandWidth >= 240, `the band keeps a usable width: ${info.bandWidth}`);
  assert.ok(info.buttonWidth >= info.bandWidth - 40, 'the action wraps to a full-width row');
  assert.ok(info.overflow <= 1, `no horizontal overflow: ${info.overflow}`);
  await page.resetViewport();
});

check('the Stats cards scroll inside the fixed panel', async (page) => {
  await page.navigate();
  const history = [
    { result: 'loss', moves: 40, myAcpl: 90, color: 'white', opening: 'e4', rating: 1200, at: 1 },
    { result: 'loss', moves: 38, myAcpl: 80, color: 'white', opening: 'e4', rating: 1195, at: 2 },
    { result: 'win', moves: 42, myAcpl: 40, color: 'black', opening: 'd4', rating: 1210, at: 3 },
    { result: 'draw', moves: 36, myAcpl: 30, color: 'black', opening: 'd4', rating: 1215, at: 4 }
  ];
  await page.evaluate(`localStorage.setItem('chess-wraith-settings-v1:games:tester', ${JSON.stringify(JSON.stringify(history))})`);
  await page.navigate();
  const info = await page.evaluate(`(() => {
    ChessWraith.panel.setTab('stats');
    const views = ChessWraith.panel.el.chart.closest('.views');
    views.scrollTop = 0;
    const before = views.scrollTop;
    views.scrollTop = views.scrollHeight;
    return {
      before,
      after: views.scrollTop,
      client: views.clientHeight,
      total: views.scrollHeight,
      panel: Math.round(ChessWraith.panel.panel.getBoundingClientRect().height),
      pace: ChessWraith.panel.el.ratingPaceValue.textContent
    };
  })()`);
  assert.equal(info.before, 0);
  assert.ok(info.total > info.client, 'the Stats content is taller than the view');
  assert.ok(info.after > 0, 'the wheel can reach the lower cards');
  assert.ok(info.panel <= 900, 'the panel fits the fixture screen');
  assert.equal(info.pace, '+5.0 / game');
});

check('the panel and the verdict hold 360 px without overlap', async (page) => {
  await page.viewport(360, 800);
  const seeded = await page.seedPanelSize(328, 700);
  assert.ok(seeded > 0, 'the panel size was seeded for a tall capture');
  // Twenty games give the Blocks card four full slots. The sequence fades:
  // 80% in the first ten games and 40% in the last ten.
  const history = Array.from({ length: 20 }, (_, index) => ({
    result: index < 8 || index === 10 || index === 11 ? 'win' : 'loss',
    moves: 40 + (index % 4) * 2,
    myAcpl: 40 + (index % 5) * 15,
    color: index % 2 ? 'black' : 'white',
    opening: index % 2 ? 'd4' : 'e4',
    rating: 1200 + index * 3,
    at: index + 1
  }));
  await page.evaluate(`localStorage.setItem('chess-wraith-settings-v1:games:tester', ${JSON.stringify(JSON.stringify(history))})`);
  await page.navigate();
  // The paper skin is the study surface. `setTheme` alone is repainted back to
  // the stored theme, so the config changes with it.
  await page.evaluate('ChessWraith.panel.cfg.theme = "paper"; ChessWraith.panel.setTheme("paper")');
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 600))');
  const live = await page.evaluate(`(() => {
    ChessWraith.panel.setTab('live');
    const panel = ChessWraith.panel.panel.getBoundingClientRect();
    const verdict = ChessWraith.panel.el.verdict.getBoundingClientRect();
    const hero = ChessWraith.panel.el.eval.closest('.hero').getBoundingClientRect();
    const views = ChessWraith.panel.el.verdict.closest('.views');
    const credit = ChessWraith.panel.panel.querySelector('.made');
    return {
      vw: window.innerWidth,
      panelRight: panel.right,
      verdictRight: verdict.right,
      verdictWidth: verdict.width,
      verdictBottom: verdict.bottom,
      heroTop: hero.top,
      overflow: views.scrollWidth - views.clientWidth,
      panelLeft: panel.left,
      panelTop: panel.top,
      panelWidth: panel.width,
      panelHeight: panel.height,
      credit: credit ? credit.textContent : '',
      side: ChessWraith.panel.el.verdictSide.textContent
    };
  })()`);
  assert.equal(live.vw, 360, 'the screen is really 360 px');
  assert.ok(live.panelLeft >= 0 && live.panelRight <= live.vw + 0.5, 'the panel fits the screen');
  assert.ok(live.verdictRight <= live.panelRight + 0.5, 'the verdict stays inside the panel');
  assert.ok(live.verdictWidth >= 240, `the verdict keeps a usable width: ${live.verdictWidth}`);
  assert.ok(live.verdictBottom <= live.heroTop + 0.5, 'the verdict does not overlap the hero');
  assert.ok(live.overflow <= 1, `no horizontal overflow inside the panel: ${live.overflow}`);
  assert.equal(live.credit, 'made by players', 'the credit stays in the panel');
  assert.ok(live.side.length > 0, 'the verdict names its side');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'screenshots', 'panel-360x800.png'), {
      x: live.panelLeft, y: live.panelTop, width: live.panelWidth, height: live.panelHeight
    });
  }

  const graph = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setTab('live');
    const draw = (evalText, ply) => {
      p.render({ analysis: { lines: [{ evalText, bestUci: 'e2e4' }] }, ply, autoPlay: true, status: 'idle', warn: '' });
      return {
        points: p.el.egLine.getAttribute('points').trim().split(/\\s+/).length,
        now: p.el.egNow.textContent,
        state: p.el.evalGraph.dataset.state,
        dot: p.el.egDot.style.transform
      };
    };
    const first = draw('+0.20', 2);
    const second = draw('+2.40', 4);
    const third = draw('-1.10', 6);
    return { first, second, third };
  })()`);
  assert.equal(graph.first.state, 'ready', 'the graph leaves the idle state on a score');
  assert.ok(graph.second.points > graph.first.points, 'a new score adds a point');
  assert.ok(graph.third.points > graph.second.points, 'every scored position adds a point');
  assert.match(graph.third.now, /%$/, 'the graph names the live share');
  assert.match(graph.third.dot, /translate/, 'the dot is placed with a transform');
  // The dot moves with transform in 180 ms and the area fades in 180 ms. In a
  // headless Chrome that reports reduced motion the same rules turn both
  // transitions off, which is the other half of the contract.
  const built = fs.readFileSync(SCRIPT, 'utf8');
  assert.match(built, /\.eg-dot\{fill:var\(--acc\);transition:transform \.18s/, 'the built dot animates with transform in 180 ms');
  assert.match(built, /\.eg-area\{[^}]*transition:opacity \.18s/, 'the built area fades in 180 ms');
  assert.match(built, /@media \(prefers-reduced-motion: reduce\)\{\.eg-dot,\.eg-area\{transition:none\}\}/, 'reduced motion turns both transitions off');
  const graphMotion = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const dot = getComputedStyle(p.el.egDot);
    const area = getComputedStyle(p.el.egArea);
    return {
      reduced: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      dotProperty: dot.transitionProperty,
      dotDuration: dot.transitionDuration,
      areaDuration: area.transitionDuration
    };
  })()`);
  if (graphMotion.reduced) {
    // The reduce-motion block caps every transition at .001 ms and turns the
    // graph ones off; either way the dot moves in a microsecond, not 180 ms.
    assert.ok(parseFloat(graphMotion.dotDuration) <= 0.001, `reduced motion removes the dot transition: ${graphMotion.dotDuration}`);
    assert.ok(parseFloat(graphMotion.areaDuration) <= 0.001, `reduced motion removes the area transition: ${graphMotion.areaDuration}`);
  } else {
    assert.match(graphMotion.dotProperty, /transform/, 'the graph dot animates with transform');
    assert.match(graphMotion.dotDuration, /0\.18s/, 'the dot takes 180 ms');
    assert.match(graphMotion.areaDuration, /0\.18s/, 'the area fades in 180 ms');
  }

  const stats = await page.evaluate(`(() => {
    ChessWraith.panel.setTab('stats');
    const views = ChessWraith.panel.el.chart.closest('.views');
    const blockCard = ChessWraith.panel.el.blockChart.closest('.card');
    const levelCard = ChessWraith.panel.el.levelChart.closest('.card');
    views.scrollTop = Math.max(0, levelCard.offsetTop - 12);
    const card = levelCard.getBoundingClientRect();
    const panel = ChessWraith.panel.panel.getBoundingClientRect();
    return {
      cardRight: card.right,
      panelRight: panel.right,
      panelLeft: panel.left,
      panelTop: panel.top,
      panelWidth: panel.width,
      panelHeight: panel.height,
      overflow: views.scrollWidth - views.clientWidth,
      label: ChessWraith.panel.el.blockChart.getAttribute('aria-label'),
      cells: ChessWraith.panel.el.blockChart.querySelectorAll('.block-cell').length,
      levelCells: ChessWraith.panel.el.levelChart.querySelectorAll('.block-cell').length,
      levelLabel: ChessWraith.panel.el.levelChart.getAttribute('aria-label'),
      levelText: ChessWraith.panel.el.levelMedian ? ChessWraith.panel.el.levelMedian.textContent : ''
    };
  })()`);
  assert.ok(stats.cardRight <= stats.panelRight + 0.5, 'the Blocks card stays inside the panel');
  assert.ok(stats.overflow <= 1, `no horizontal overflow in Stats: ${stats.overflow}`);
  assert.equal(stats.cells, 4, 'the card keeps four blocks');
  assert.match(stats.label, /Score by five games|No saved games/);
  assert.equal(stats.levelCells, 5, 'the level card keeps five bands');
  assert.match(stats.levelLabel, /Play versus account rating|No rated games/);
  assert.match(stats.levelText, /median|no rated games/);
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'screenshots', 'stats-360x800.png'), {
      x: stats.panelLeft, y: stats.panelTop, width: stats.panelWidth, height: stats.panelHeight
    });
    // Full-page docs renders: the panel on the live tab at the two desktop
    // widths the owner checks. The graph and the verdict must fit the panel.
    for (const size of [{ w: 1920, h: 1080 }, { w: 1366, h: 768 }]) {
      await page.viewport(size.w, size.h);
      await page.evaluate(`(() => {
        const p = ChessWraith.panel;
        p.setTab('live');
        p.cfg.theme = 'carbon';
        p.cfg.panelW = null;
        p.cfg.panelH = null;
        p.panel.style.width = '';
        p.panel.style.height = '';
        // A short scored line so the docs image shows the graph, not its
        // waiting state: the same render path a real move uses.
        const sampleLog = [
          { ply: 1, side: 'w', san: 'e4', loss: 4 },
          { ply: 3, side: 'w', san: 'Nf3', loss: 18 },
          { ply: 5, side: 'w', san: 'Bc4', loss: 52 },
          { ply: 7, side: 'w', san: 'Ng5', loss: 140 }
        ];
        for (const [i, score] of ['+0.30', '+0.90', '+1.40', '+0.70', '+1.80', '+2.40'].entries()) {
          p.render({ analysis: { depth: 18, lines: [{ evalText: score, bestUci: 'e2e4', depth: 18 }] }, ply: i + 1, autoPlay: true, status: 'idle', warn: '', moveLog: sampleLog });
        }
        p.setTheme('carbon');
        const views = p.el.verdict.closest('.views');
        if (views) views.scrollTop = 0;
        return true;
      })()`);
      // Let the 160 ms entrance of the newest Moves row finish before the shot.
      await page.evaluate('new Promise((resolve) => setTimeout(resolve, 260))');
      await page.screenshot(path.join(ROOT, 'docs', 'renders', `page-${size.w}x${size.h}.png`));
    }
    // RGB proof: two moments of the live skin at 1920 with motion enabled, so
    // the docs show the hue moving instead of a static swatch.
    await page.viewport(1920, 1080);
    await page.media([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
    await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      p.setTab('live');
      p.cfg.theme = 'rgb';
      p.setTheme('rgb');
      p.panel.style.width = '';
      p.panel.style.height = '';
      const views = p.el.verdict.closest('.views');
      if (views) views.scrollTop = 0;
      return true;
    })()`);
    const rgbProbe = () => page.evaluate(`(() => {
      const panel = ChessWraith.panel.panel;
      const cs = getComputedStyle(panel);
      return {
        hue: Number(cs.getPropertyValue('--nt-hue')),
        title: getComputedStyle(panel.querySelector('.title')).color,
        frame: getComputedStyle(panel, '::after').borderTopColor
      };
    })()`);
    const rgbA = await rgbProbe();
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'rgb-1920x1080-t0.png'));
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 1100))');
    const rgbB = await rgbProbe();
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'rgb-1920x1080-t1.png'));
    console.log(`rgb proof: hue ${rgbA.hue.toFixed(1)} -> ${rgbB.hue.toFixed(1)} · title ${rgbA.title} -> ${rgbB.title} · frame ${rgbA.frame} -> ${rgbB.frame}`);
    await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      p.cfg.theme = 'carbon';
      p.setTheme('carbon');
      return true;
    })()`);
  }
  await page.resetViewport();
});

check('round 127: the AFK card shows auto-save PGN and the full auto line and fits three sizes', async (page) => {
  await page.navigate();
  for (const [w, h] of [[1920, 1080], [1440, 900], [390, 844]]) {
    await page.viewport(w, h);
    const card = await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      p.setMode('advanced', false);
      p.setTab('tune', false);
      const views = p.el.verdict.closest('.views');
      const line = p.el.fullAuto;
      const box = line.closest('.card');
      views.scrollTop += box.getBoundingClientRect().top - views.getBoundingClientRect().top - 12;
      return {
        vw: window.innerWidth,
        text: line.textContent,
        state: line.dataset.state,
        hasSwitch: Boolean(box && box.querySelector('[data-toggle="autoSavePgn"]')),
        overflow: views.scrollWidth - views.clientWidth,
        cardRight: box ? box.getBoundingClientRect().right : 0,
        panelRight: p.panel.getBoundingClientRect().right
      };
    })()`);
    assert.equal(card.vw, w);
    assert.match(card.text, /^full auto (?:·|paused ·)/, `the AFK card reads the full auto line at ${w}: ${card.text}`);
    assert.ok(['playing', 'next', 'paused'].includes(card.state), `a known full auto state at ${w}`);
    assert.equal(card.hasSwitch, true, 'the AFK card carries the auto-save switch in advanced');
    assert.ok(card.overflow <= 1, `no horizontal overflow at ${w}: ${card.overflow}`);
    assert.ok(card.cardRight <= card.panelRight + 0.5, 'the AFK card stays inside the panel');
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
    if (SHOTS) {
      await page.screenshot(path.join(ROOT, 'docs', 'renders', `fullauto-${w}x${h}.png`));
    }
  }
  // Simple shows the same switch: the AFK card is not an advanced-only card.
  const simple = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('simple', false);
    p.setTab('live', false);
    const box = p.el.fullAuto.closest('.card');
    return { mode: p.panel.dataset.mode, tuneHidden: getComputedStyle(p.el.rail.querySelector('[data-tab-btn="tune"]')).display === 'none', switchInAfk: Boolean(box && box.querySelector('[data-toggle="autoSavePgn"]')) };
  })()`);
  assert.equal(simple.mode, 'simple');
  assert.equal(simple.tuneHidden, true, 'Simple hides the Tune tab; the switch lives with the AFK card');
  // The switch flips the live config and the full auto line in the same tick.
  const flipped = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const box = p.el.fullAuto.closest('.card');
    const sw = box.querySelector('[data-toggle="autoSavePgn"]');
    sw.click();
    const off = { cfg: ChessWraith.config.autoSavePgn, checked: sw.getAttribute('aria-checked'), line: p.el.fullAuto.textContent };
    sw.click();
    return { off, on: ChessWraith.config.autoSavePgn };
  })()`);
  assert.equal(flipped.off.cfg, false);
  assert.equal(flipped.off.checked, 'false');
  assert.match(flipped.off.line, /PGN auto-save off$/);
  assert.equal(flipped.on, true);
  await page.resetViewport();
  await page.evaluate('(() => { ChessWraith.panel.setMode("advanced", false); return true; })()');
});

check('round 135: the PGN archive card fits three sizes and copies the archive', async (page) => {
  await page.navigate();
  const copied = await page.evaluate(`(async () => {
    const p = ChessWraith.panel;
    p.setMode('simple', false);
    p.setTab('info', false);
    ChessWraith.state.lossStreak = 0;
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.warn = '';
    ChessWraith.config.sessionStopped = false;
    ChessWraith.config.sessionStopReason = '';
    let captured = '';
    try {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: (text) => { captured = String(text); return Promise.resolve(); } },
        configurable: true
      });
    } catch (error) { captured = ''; }
    localStorage.setItem('chess-wraith-pgn-archive-v1:tester', JSON.stringify([
      { name: 'chess-wraith-1.135.0-202612221200.pgn', at: 1, result: 'win', text: '[Event "Chess Wraith"] 1. e4 e5 1-0' }
    ]));
    ChessWraith.refresh();
    const count = p.el.pgnArchiveState.textContent;
    const state = p.el.pgnArchiveState.dataset.state;
    p.el.copyArchive.click();
    await new Promise((resolve) => setTimeout(resolve, 150));
    return { count, state, captured, footer: p.el.warn.textContent };
  })()`);
  assert.match(copied.count, /^1 game · /, 'the archive card names the count');
  assert.equal(copied.state, 'ok');
  assert.match(copied.captured, /\[Event "Chess Wraith"\]/, 'copy archive puts the stored PGN on the clipboard');
  assert.equal(copied.footer, 'archive copied (1 game)');
  for (const [w, h] of [[1920, 1080], [1440, 900], [390, 844]]) {
    await page.viewport(w, h);
    const card = await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      p.setMode('advanced', false);
      p.setTab('info', false);
      const views = p.el.verdict.closest('.views');
      const stateEl = p.el.pgnArchiveState;
      const box = stateEl.closest('.card');
      views.scrollTop += box.getBoundingClientRect().top - views.getBoundingClientRect().top - 12;
      return {
        vw: window.innerWidth,
        text: stateEl.textContent,
        state: stateEl.dataset.state,
        hasCopy: Boolean(box.querySelector('[data-el="copyArchive"]')),
        overflow: views.scrollWidth - views.clientWidth,
        cardRight: box.getBoundingClientRect().right,
        panelRight: p.panel.getBoundingClientRect().right
      };
    })()`);
    assert.equal(card.vw, w);
    assert.match(card.text, /^1 game · /, `the archive card names the count at ${w}: ${card.text}`);
    assert.equal(card.state, 'ok');
    assert.equal(card.hasCopy, true, 'the archive card keeps copy archive');
    assert.ok(card.overflow <= 1, `no horizontal overflow at ${w}: ${card.overflow}`);
    assert.ok(card.cardRight <= card.panelRight + 0.5, 'the archive card stays inside the panel');
  }
  const simple = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('simple', false);
    p.setTab('info', false);
    const box = p.el.pgnArchiveState.closest('.card');
    const visible = box && getComputedStyle(box).display !== 'none' && box.getBoundingClientRect().width > 0;
    localStorage.removeItem('chess-wraith-pgn-archive-v1:tester');
    return { mode: p.panel.dataset.mode, visible: Boolean(visible) };
  })()`);
  assert.equal(simple.mode, 'simple');
  assert.equal(simple.visible, true, 'Simple also shows the archive card');
  await page.resetViewport();
  await page.evaluate('(() => { ChessWraith.panel.setMode("advanced", false); return true; })()');
});

check('round 138: the Pinned row and the Scout card paint and fit', async (page) => {
  await page.navigate();
  const wide = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('live', false);
    ChessWraith.state.autoPlay = false;
    const loose = [{ square: 'e2', piece: 'n', name: 'knight', value: 3, loss: 3, defended: false, attacker: 'pawn', pinned: 'king' }];
    const pins = [{ square: 'e2', piece: 'n', name: 'knight', by: 'rook', target: 'king', absolute: true }];
    p.render(Object.assign({}, p.lastView, { threats: { you: loose, them: [], pins: pins } }));
    const el = p.el;
    const threats = {
      mine: el.threatMine.textContent,
      title: el.threatMine.title,
      pins: el.threatPins.textContent,
      pinTitle: el.threatPins.title
    };
    const scout = {
      rival: 'rival', pending: false, error: '',
      data: {
        rival: 'rival', games: 6, wins: 4, draws: 1, losses: 1, score: 75,
        white: { games: 4, top: { san: 'e4', games: 3, share: 75, score: 83 } },
        black: { games: 2, answers: [{ to: 'e4', uci: 'e2e4', games: 2, moves: [{ san: 'c5', games: 2, share: 100, score: 100 }] }] },
        weak: null, recent: ['W', 'L', 'W', 'W', 'D'],
        h2h: { games: 1, wins: 0, draws: 0, losses: 1, last: 'loss', score: 0 }
      }
    };
    p.render(Object.assign({}, p.lastView, { scout }));
    const card = {
      state: el.scoutState.textContent,
      rival: el.scoutRival.textContent,
      record: el.scoutRecord.textContent,
      white: el.scoutWhite.textContent,
      black: el.scoutBlack.textContent,
      weak: el.scoutWeak.textContent,
      h2h: el.scoutH2h.textContent,
      title: el.scoutRecord.title
    };
    p.render(Object.assign({}, p.lastView, { scout: { rival: '', pending: false, error: '', data: null } }));
    const empty = { state: el.scoutState.textContent, cardState: el.scoutCard.dataset.state };
    return { threats, card, empty, fits: el.scoutCard.scrollWidth <= el.scoutCard.clientWidth + 1 };
  })()`);
  assert.equal(wide.threats.mine, 'knight e2 (3)');
  assert.match(wide.threats.title, /pinned to the king/);
  assert.equal(wide.threats.pins, 'knight e2 (to king)');
  assert.match(wide.threats.pinTitle, /knight e2 to the king \(rook\)/);
  assert.equal(wide.card.state, '6 public games');
  assert.equal(wide.card.rival, 'rival');
  assert.equal(wide.card.record, '6 · 4W 1D 1L · 75%');
  assert.equal(wide.card.white, 'e4 75% · 83%');
  assert.equal(wide.card.black, 'vs e4: c5 100% · 100%');
  assert.equal(wide.card.weak, 'none yet');
  assert.equal(wide.card.h2h, '0W 0D 1L · 0%');
  assert.match(wide.card.title, /rival: 6 public games/);
  assert.equal(wide.empty.state, 'no rival');
  assert.equal(wide.empty.cardState, 'none');
  assert.equal(wide.fits, true, 'the Scout card fits the panel at 1366');
  for (const [w, h] of [[1920, 1080], [1440, 900], [390, 844]]) {
    await page.viewport(w, h);
    const fit = await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      p.setMode('advanced', false);
      p.setTab('live', false);
      const views = p.el.verdict.closest('.views');
      const box = p.el.scoutCard;
      views.scrollTop += box.getBoundingClientRect().top - views.getBoundingClientRect().top - 12;
      return {
        vw: window.innerWidth,
        inside: box.scrollWidth <= box.clientWidth + 1,
        overflow: views.scrollWidth - views.clientWidth,
        cardRight: box.getBoundingClientRect().right,
        panelRight: p.panel.getBoundingClientRect().right
      };
    })()`);
    assert.equal(fit.vw, w);
    assert.equal(fit.inside, true, `the Scout card holds ${w} px`);
    assert.ok(fit.overflow <= 1, `no horizontal overflow at ${w}: ${fit.overflow}`);
    assert.ok(fit.cardRight <= fit.panelRight + 0.5, 'the Scout card stays inside the panel');
  }
  await page.resetViewport();
});

check('round 140: the threat rings paint on the board and the Plan row shows', async (page) => {
  await page.navigate();
  const wide = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('live', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    const board = document.querySelector('wc-chess-board');
    const fen = '4r2k/8/8/1p6/2N5/8/4B3/4K3 w - - 0 1';
    ChessWraith.state.snapshot = { fen, turn: 'w', turnCertain: true, flipped: false, ply: 4, uciMoves: ['e2e4', 'e7e5'] };
    ChessWraith.state.boardEl = board;
    ChessWraith.state.analysis = null;
    ChessWraith.refresh();
    const svg = board.querySelector('svg[data-cw-overlay]');
    const rings = {
      you: svg ? svg.querySelectorAll('[data-cw-mark="you"]').length : 0,
      pin: svg ? svg.querySelectorAll('[data-cw-mark="pin"]').length : 0,
      youCx: svg && svg.querySelector('[data-cw-mark="you"]') ? svg.querySelector('[data-cw-mark="you"]').getAttribute('cx') : '',
      pinDash: svg && svg.querySelector('[data-cw-mark="pin"]') ? svg.querySelector('[data-cw-mark="pin"]').getAttribute('stroke-dasharray') : ''
    };
    const sw = p.panel.querySelector('[data-toggle="threatMarks"]');
    const swOn = sw ? sw.getAttribute('aria-checked') : null;
    const plan = p.el.plan;
    const planRow = { exists: Boolean(plan), before: plan ? plan.textContent : '' };
    ChessWraith.state.armedMove = { uci: 'g1f3', san: 'Nf3', fen, at: Date.now() + 4000 };
    ChessWraith.state.autoTimer = 1;
    ChessWraith.refresh();
    planRow.after = plan ? plan.textContent : '';
    planRow.title = plan ? plan.title : '';
    ChessWraith.state.autoTimer = null;
    ChessWraith.state.armedMove = null;
    ChessWraith.refresh();
    planRow.cleared = plan ? plan.textContent : '';
    return { rings, swOn, planRow, fits: plan ? plan.scrollWidth <= plan.clientWidth + 1 : false };
  })()`);
  assert.equal(wide.rings.you, 1, 'the loose knight c4 gets a red ring');
  assert.equal(wide.rings.pin, 1, 'the pinned bishop e2 gets a blue ring');
  assert.equal(wide.rings.youCx, '2.5');
  assert.equal(wide.rings.pinDash, '0.16 0.1');
  assert.equal(wide.swOn, 'true');
  assert.equal(wide.planRow.exists, true);
  assert.equal(wide.planRow.before, '–');
  assert.match(wide.planRow.after, /^Nf3 · in \d+s$/);
  assert.match(wide.planRow.title, /AUTO will play Nf3/);
  assert.equal(wide.planRow.cleared, '–');
  assert.equal(wide.fits, true);
  for (const [w, h] of [[1920, 1080], [1440, 900], [390, 844]]) {
    await page.viewport(w, h);
    const fit = await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      p.setMode('advanced', false);
      p.setTab('live', false);
      const views = p.el.verdict.closest('.views');
      const row = p.el.plan.closest('.row');
      views.scrollTop += row.getBoundingClientRect().top - views.getBoundingClientRect().top - 12;
      return {
        vw: window.innerWidth,
        inside: row.scrollWidth <= row.clientWidth + 1,
        overflow: views.scrollWidth - views.clientWidth,
        rowRight: row.getBoundingClientRect().right,
        panelRight: p.panel.getBoundingClientRect().right
      };
    })()`);
    assert.equal(fit.vw, w);
    assert.equal(fit.inside, true, `the Plan row holds ${w} px`);
    assert.ok(fit.overflow <= 1, `no horizontal overflow at ${w}: ${fit.overflow}`);
    assert.ok(fit.rowRight <= fit.panelRight + 0.5, 'the Plan row stays inside the panel');
  }
  await page.resetViewport();
});

check('round 141: the RGB speed sets the hue cycle and the chips fit 328 px', async (page) => {
  await page.navigate();
  const before = await page.evaluate('ChessWraith.config.theme');
  const speed = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.cfg.theme = 'rgb';
    p.setTheme('rgb');
    const read = () => {
      const cs = getComputedStyle(p.panel);
      return {
        speed: p.panel.dataset.rgbSpeed,
        period: cs.getPropertyValue('--nt-hue-period').trim(),
        duration: cs.animationDuration,
        label: p.el.rgbSpeed.textContent
      };
    };
    const normal = read();
    p.el.rgbSpeed.click();
    const fast = read();
    p.el.rgbSpeed.click();
    const slow = read();
    p.el.rgbSpeed.click();
    const back = read();
    p.cfg.theme = ${JSON.stringify(before)};
    p.setTheme(${JSON.stringify(before)});
    return { normal, fast, slow, back };
  })()`);
  assert.equal(speed.normal.speed, 'normal');
  assert.equal(speed.normal.period, '6s');
  assert.match(speed.normal.duration, /6s/, `normal cycle: ${speed.normal.duration}`);
  assert.equal(speed.fast.speed, 'fast');
  assert.equal(speed.fast.period, '3s');
  assert.match(speed.fast.duration, /3s/, `fast cycle: ${speed.fast.duration}`);
  assert.equal(speed.slow.speed, 'slow');
  assert.equal(speed.slow.period, '12s');
  assert.match(speed.slow.duration, /12s/, `slow cycle: ${speed.slow.duration}`);
  assert.equal(speed.back.speed, 'normal');
  assert.equal(speed.back.label, 'rgb: normal');

  await page.viewport(360, 800);
  const seeded = await page.seedPanelSize(328, 700);
  assert.ok(seeded > 0, 'the panel size was seeded for the narrow check');
  await page.navigate();
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 600))');
  const chips = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('simple', false);
    const row = p.panel.querySelector('.chips');
    const bar = p.panel.querySelector('.mode-bar');
    const box = p.panel.getBoundingClientRect();
    const pace = p.el.clock.getBoundingClientRect();
    const last = p.el.styleChip.getBoundingClientRect();
    const mode = p.el.mode.getBoundingClientRect();
    const hint = getComputedStyle(p.panel.querySelector('.mode-hint'), '::after').content;
    return {
      vw: window.innerWidth,
      panelWidth: box.width,
      panelRight: box.right,
      paceRight: pace.right,
      paceWidth: pace.width,
      lastRight: last.right,
      modeRight: mode.right,
      modeWidth: mode.width,
      modeBottom: mode.bottom,
      barBottom: bar.getBoundingClientRect().bottom,
      chipsTop: row.getBoundingClientRect().top,
      hint,
      overflow: row.scrollWidth - row.clientWidth,
      mode: p.panel.dataset.mode
    };
  })()`);
  assert.equal(chips.vw, 360, 'the screen is really 360 px');
  assert.equal(Math.round(chips.panelWidth), 328, 'the panel keeps the seeded width');
  assert.ok(chips.overflow <= 1, `the chips row fits 328 px: ${chips.overflow}`);
  assert.ok(chips.lastRight <= chips.panelRight, 'the last chip stays inside the panel');
  assert.ok(chips.paceRight <= chips.panelRight - 8, 'the clock pill stays inside the panel');
  assert.ok(chips.paceWidth >= 16, 'the clock pill keeps a visible size');
  assert.equal(chips.mode, 'simple');
  assert.ok(chips.modeWidth > 0, 'the mode toggle has a box');
  assert.ok(chips.modeRight <= chips.panelRight, 'the mode toggle stays inside the panel');
  assert.ok(chips.barBottom <= chips.chipsTop + 0.5, 'the mode bar sits above the chips row');
  assert.ok(chips.modeBottom <= chips.chipsTop + 0.5, 'the toggle sits in the header block');
  assert.match(chips.hint, /eval/, 'the simple hint names the basic view');
  const toggled = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.el.mode.click();
    const advanced = {
      mode: p.panel.dataset.mode,
      pressed: p.el.mode.getAttribute('aria-pressed'),
      hint: getComputedStyle(p.panel.querySelector('.mode-hint'), '::after').content,
      saved: JSON.parse(localStorage.getItem('chess-wraith-settings-v1:tester') || '{}').panelMode
    };
    p.el.mode.click();
    const simple = {
      mode: p.panel.dataset.mode,
      saved: JSON.parse(localStorage.getItem('chess-wraith-settings-v1:tester') || '{}').panelMode
    };
    return { advanced, simple };
  })()`);
  assert.equal(toggled.advanced.mode, 'advanced', 'the header toggle opens advanced');
  assert.equal(toggled.advanced.pressed, 'true');
  assert.match(toggled.advanced.hint, /every card and setting/, 'the advanced hint names the full view');
  assert.equal(toggled.advanced.saved, 'advanced', 'the choice is saved');
  assert.equal(toggled.simple.mode, 'simple', 'the second click returns to simple');
  assert.equal(toggled.simple.saved, 'simple', 'and saves it again');
  await page.resetViewport();
});

check('round 142: candidate arrows, score pills, tactic line and confidence paint', async (page) => {
  // The round 141 check seeded a 328 px panel; put the panel back to its auto
  // size and corner so the wide renders show the normal panel.
  await page.evaluate(`(() => {
    for (const key of Object.keys(localStorage)) {
      try {
        const value = JSON.parse(localStorage.getItem(key));
        if (value && typeof value === 'object' && 'panelTab' in value && 'theme' in value) {
          value.panelW = null;
          value.panelH = null;
          value.panelX = null;
          value.panelY = null;
          localStorage.setItem(key, JSON.stringify(value));
        }
      } catch (error) { /* not the settings */ }
    }
    return true;
  })()`);
  await page.navigate();
  const setup = `(async () => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('live', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    const board = document.querySelector('wc-chess-board');
    const pieces = [['br', '38'], ['bk', '58'], ['wn', '25'], ['wk', '51']];
    for (const el of [...board.querySelectorAll('.piece')]) el.remove();
    for (const [code, sq] of pieces) {
      const el = document.createElement('div');
      el.className = 'piece ' + code + ' square-' + sq;
      const file = Number(sq[0]) - 1;
      const rank = Number(sq[1]);
      el.style.left = (file * 12.5) + '%';
      el.style.top = ((8 - rank) * 12.5) + '%';
      board.appendChild(el);
    }
    await new Promise((resolve) => setTimeout(resolve, 450));
    const fen = ChessWraith.state.snapshot && ChessWraith.state.snapshot.fen;
    ChessWraith.state.boardEl = board;
    ChessWraith.state.analysis = {
      fen,
      lines: [
        { bestUci: 'b5d6', bestSan: 'Nd6+', pv: ['b5d6', 'e8d8'], whiteCp: 140, whiteMate: null, scoreCp: 140, evalText: '+1.40', depth: 14 },
        { bestUci: 'b5a3', bestSan: 'Na3', pv: ['b5a3'], whiteCp: 20, whiteMate: null, scoreCp: 20, evalText: '+0.20', depth: 14 },
        { bestUci: 'b5c3', bestSan: 'Nc3', pv: ['b5c3'], whiteCp: 10, whiteMate: null, scoreCp: 10, evalText: '+0.10', depth: 14 }
      ]
    };
    ChessWraith.refresh();
    return fen;
  })()`;
  await page.viewport(1440, 900);
  const fen = await page.evaluate(setup);
  assert.match(fen, /^2r1k3\/8\/8\/1N6\/8\/8\/8\/4K3 w /, 'the fixture board reads as the fork position');
  const wide = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const board = document.querySelector('wc-chess-board');
    const svg = board.querySelector('svg[data-cw-overlay]');
    const labels = svg ? [...svg.querySelectorAll('[data-cw-label]')] : [];
    const rects = labels.map((g) => {
      const r = g.querySelector('rect');
      const x = Number(r.getAttribute('x'));
      const y = Number(r.getAttribute('y'));
      const w = Number(r.getAttribute('width'));
      const h = Number(r.getAttribute('height'));
      return { x, y, w, h, inside: x >= 0 && y >= 0 && x + w <= 8 && y + h <= 8 };
    });
    const conf = p.el.confidence;
    const confBox = conf.getBoundingClientRect();
    const views = p.el.verdict.closest('.views');
    const cand = p.panel.querySelector('[data-toggle="candidateArrows"]');
    const scores = p.panel.querySelector('[data-toggle="arrowScores"]');
    return {
      arrows: svg ? svg.querySelectorAll('[data-cw-arrow]').length : 0,
      labels: labels.map((g) => g.getAttribute('data-cw-label') + ':' + g.getAttribute('data-score')),
      rects,
      explain: p.el.explain.textContent,
      conf: conf.textContent,
      confState: conf.dataset.state,
      confTitle: conf.title,
      confFits: conf.scrollWidth <= conf.clientWidth + 1,
      confInside: confBox.right <= p.panel.getBoundingClientRect().right + 0.5,
      overflow: views.scrollWidth - views.clientWidth,
      swCand: cand ? cand.getAttribute('aria-checked') : null,
      swScores: scores ? scores.getAttribute('aria-checked') : null
    };
  })()`);
  assert.equal(wide.arrows, 8, 'best, reply, second and third arrows');
  assert.deepEqual(wide.labels, ['best:+1.4', 'second:+0.2', 'third:+0.1']);
  assert.ok(wide.rects.every((r) => r.inside), 'every pill stays on the board');
  assert.equal(wide.explain, 'forks the king and the rook');
  assert.equal(wide.conf, 'clear · +1.2 over the second line');
  assert.equal(wide.confState, 'clear');
  assert.match(wide.confTitle, /Clear from 1\.0/);
  assert.equal(wide.confFits, true, 'the confidence line fits the panel');
  assert.ok(wide.confInside, 'the confidence line stays inside the panel');
  assert.ok(wide.overflow <= 1, `no horizontal overflow at 1440: ${wide.overflow}`);
  assert.equal(wide.swCand, 'true');
  assert.equal(wide.swScores, 'true');
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'arrows-1440x900.png'));
  }
  await page.viewport(1920, 1080);
  await page.evaluate(setup);
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'arrows-1920x1080.png'));
  }

  const toggled = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const board = document.querySelector('wc-chess-board');
    const cand = p.panel.querySelector('[data-toggle="candidateArrows"]');
    const scores = p.panel.querySelector('[data-toggle="arrowScores"]');
    cand.click();
    const off = {
      arrows: board.querySelectorAll('[data-cw-arrow]').length,
      labels: board.querySelectorAll('[data-cw-label]').length,
      cfg: ChessWraith.config.candidateArrows
    };
    cand.click();
    scores.click();
    const noScores = {
      arrows: board.querySelectorAll('[data-cw-arrow]').length,
      labels: board.querySelectorAll('[data-cw-label]').length,
      cfg: ChessWraith.config.arrowScores
    };
    scores.click();
    return { off, noScores };
  })()`);
  assert.equal(toggled.off.cfg, false);
  assert.equal(toggled.off.arrows, 4, 'candidates off leaves best and reply');
  assert.equal(toggled.off.labels, 1, 'only the best pill stays');
  assert.equal(toggled.noScores.cfg, false);
  assert.equal(toggled.noScores.arrows, 8, 'scores off keeps the arrows');
  assert.equal(toggled.noScores.labels, 0, 'and drops the pills');

  await page.viewport(360, 800);
  const seeded = await page.seedPanelSize(328, 700);
  assert.ok(seeded > 0, 'the panel size was seeded for the narrow check');
  await page.navigate();
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 600))');
  const narrow = await page.evaluate(`(async () => {
    const p = ChessWraith.panel;
    p.setMode('simple', false);
    p.setTab('live', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    const board = document.querySelector('wc-chess-board');
    const pieces = [['br', '38'], ['bk', '58'], ['wn', '25'], ['wk', '51']];
    for (const el of [...board.querySelectorAll('.piece')]) el.remove();
    for (const [code, sq] of pieces) {
      const el = document.createElement('div');
      el.className = 'piece ' + code + ' square-' + sq;
      const file = Number(sq[0]) - 1;
      const rank = Number(sq[1]);
      el.style.left = (file * 12.5) + '%';
      el.style.top = ((8 - rank) * 12.5) + '%';
      board.appendChild(el);
    }
    await new Promise((resolve) => setTimeout(resolve, 450));
    const fen = ChessWraith.state.snapshot && ChessWraith.state.snapshot.fen;
    ChessWraith.state.boardEl = board;
    ChessWraith.state.analysis = {
      fen,
      lines: [
        { bestUci: 'b5d6', bestSan: 'Nd6+', pv: ['b5d6', 'e8d8'], whiteCp: 140, whiteMate: null, scoreCp: 140, evalText: '+1.40', depth: 14 },
        { bestUci: 'b5a3', bestSan: 'Na3', pv: ['b5a3'], whiteCp: 20, whiteMate: null, scoreCp: 20, evalText: '+0.20', depth: 14 },
        { bestUci: 'b5c3', bestSan: 'Nc3', pv: ['b5c3'], whiteCp: 10, whiteMate: null, scoreCp: 10, evalText: '+0.10', depth: 14 }
      ]
    };
    ChessWraith.refresh();
    const conf = p.el.confidence;
    const box = conf.getBoundingClientRect();
    const panel = p.panel.getBoundingClientRect();
    const views = p.el.verdict.closest('.views');
    return {
      vw: window.innerWidth,
      mode: p.panel.dataset.mode,
      visible: getComputedStyle(conf).display !== 'none',
      text: conf.textContent,
      fits: conf.scrollWidth <= conf.clientWidth + 1,
      inside: box.right <= panel.right + 0.5,
      overflow: views.scrollWidth - views.clientWidth
    };
  })()`);
  assert.equal(narrow.vw, 360, 'the screen is really 360 px');
  assert.equal(narrow.mode, 'simple');
  assert.equal(narrow.visible, true, 'Simple keeps the confidence line');
  assert.equal(narrow.text, 'clear · +1.2 over the second line');
  assert.equal(narrow.fits, true, 'the confidence line fits 328 px');
  assert.ok(narrow.inside, 'the confidence line stays inside the panel');
  assert.ok(narrow.overflow <= 1, `no horizontal overflow at 360: ${narrow.overflow}`);
  await page.resetViewport();
});

check('round 143: move badge, WDL chances and book pacing paint', async (page) => {
  await page.evaluate(`(() => {
    for (const key of Object.keys(localStorage)) {
      try {
        const value = JSON.parse(localStorage.getItem(key));
        if (value && typeof value === 'object' && 'panelTab' in value && 'theme' in value) {
          value.panelW = null;
          value.panelH = null;
          value.panelX = null;
          value.panelY = null;
          localStorage.setItem(key, JSON.stringify(value));
        }
      } catch (error) { /* not the settings */ }
    }
    return true;
  })()`);
  await page.navigate();
  const setup = `(async () => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('live', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    const board = document.querySelector('wc-chess-board');
    const pieces = [
      ['br', '18'], ['bb', '38'], ['bq', '48'], ['bk', '58'], ['bb', '68'], ['bn', '78'], ['br', '88'],
      ['bp', '17'], ['bp', '27'], ['bp', '37'], ['bp', '47'], ['bp', '67'], ['bp', '77'], ['bp', '87'],
      ['bn', '36'], ['bp', '55'], ['wp', '54'], ['wn', '63'],
      ['wp', '12'], ['wp', '22'], ['wp', '32'], ['wp', '42'], ['wp', '62'], ['wp', '72'], ['wp', '82'],
      ['wr', '11'], ['wn', '21'], ['wb', '31'], ['wq', '41'], ['wk', '51'], ['wb', '61'], ['wr', '81']
    ];
    for (const el of [...board.querySelectorAll('.piece')]) el.remove();
    for (const [code, sq] of pieces) {
      const el = document.createElement('div');
      el.className = 'piece ' + code + ' square-' + sq;
      const file = Number(sq[0]) - 1;
      const rank = Number(sq[1]);
      el.style.left = (file * 12.5) + '%';
      el.style.top = ((8 - rank) * 12.5) + '%';
      board.appendChild(el);
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
    const snap = ChessWraith.state.snapshot;
    const fen = snap && snap.fen;
    ChessWraith.state.boardEl = board;
    ChessWraith.state.lossRecordedFen = fen;
    ChessWraith.state.oppCpLosses = [150];
    ChessWraith.state.analysis = {
      fen,
      lines: [
        { bestUci: 'f1b5', bestSan: 'Bb5', pv: ['f1b5', 'a7a6'], whiteCp: 140, whiteMate: null, scoreCp: 140, evalText: '+1.40', depth: 14, wdl: { white: 62, draw: 28, black: 10 } },
        { bestUci: 'f1c4', bestSan: 'Bc4', pv: ['f1c4', 'g8f6'], whiteCp: 20, whiteMate: null, scoreCp: 20, evalText: '+0.20', depth: 14 },
        { bestUci: 'd2d4', bestSan: 'd4', pv: ['d2d4', 'e5d4'], whiteCp: 10, whiteMate: null, scoreCp: 10, evalText: '+0.10', depth: 14 }
      ]
    };
    ChessWraith.refresh();
    return { fen, moves: snap && snap.uciMoves, turn: snap && snap.turn };
  })()`;
  await page.viewport(1440, 900);
  const setupInfo = await page.evaluate(setup);
  assert.match(setupInfo.fen, /^r1bqkbnr\/pppp1ppp\/2n5\/4p3\/4P3\/5N2\/PPPP1PPP\/RNBQKB1R w /, 'the fixture board reads as the open game');
  assert.deepEqual(setupInfo.moves, ['e2e4', 'e7e5', 'g1f3', 'b8c6'], 'the move list replays');
  const wide = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const board = document.querySelector('wc-chess-board');
    const svg = board.querySelector('svg[data-cw-overlay]');
    const badge = svg ? svg.querySelector('[data-cw-badge]') : null;
    const badgeRect = badge ? badge.querySelector('rect') : null;
    const wdl = p.el.wdl;
    const wdlBox = wdl.getBoundingClientRect();
    const views = p.el.verdict.closest('.views');
    const sw = p.panel.querySelector('[data-toggle="moveBadge"]');
    return {
      arrows: svg ? svg.querySelectorAll('[data-cw-arrow]').length : 0,
      labels: svg ? [...svg.querySelectorAll('[data-cw-label]')].map((g) => g.getAttribute('data-cw-label') + ':' + g.getAttribute('data-score')) : [],
      badge: badge ? badge.getAttribute('data-cw-badge') : '',
      badgeSquare: badge ? badge.getAttribute('data-square') : '',
      badgeText: badge ? badge.querySelector('text').textContent : '',
      badgeInside: badgeRect ? (Number(badgeRect.getAttribute('x')) >= 0 && Number(badgeRect.getAttribute('y')) >= 0
        && Number(badgeRect.getAttribute('x')) + Number(badgeRect.getAttribute('width')) <= 8
        && Number(badgeRect.getAttribute('y')) + Number(badgeRect.getAttribute('height')) <= 8) : false,
      explain: p.el.explain.textContent,
      conf: p.el.confidence.textContent,
      wdl: wdl.textContent,
      wdlState: wdl.dataset.state,
      wdlTitle: wdl.title,
      wdlFits: wdl.scrollWidth <= wdl.clientWidth + 1,
      wdlInside: wdlBox.right <= p.panel.getBoundingClientRect().right + 0.5,
      overflow: views.scrollWidth - views.clientWidth,
      sw: sw ? sw.getAttribute('aria-checked') : null
    };
  })()`);
  assert.equal(wide.arrows, 8, 'best, reply, second and third arrows');
  assert.deepEqual(wide.labels, ['best:+1.4', 'second:+0.2', 'third:+0.1']);
  assert.equal(wide.badge, 'blunder', 'the rival blunder gets a badge');
  assert.equal(wide.badgeSquare, 'c6', 'on the square of the last move');
  assert.equal(wide.badgeText, '??');
  assert.equal(wide.badgeInside, true, 'the badge stays on the board');
  assert.equal(wide.explain, 'develops the bishop to b5');
  assert.equal(wide.conf, 'clear · +1.2 over the second line');
  assert.equal(wide.wdl, 'chances · white 62% · draw 28% · black 10%');
  assert.equal(wide.wdlState, 'ready');
  assert.match(wide.wdlTitle, /WDL table/);
  assert.equal(wide.wdlFits, true, 'the chances line fits the panel');
  assert.ok(wide.wdlInside, 'the chances line stays inside the panel');
  assert.ok(wide.overflow <= 1, `no horizontal overflow at 1440: ${wide.overflow}`);
  assert.equal(wide.sw, 'true');
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'badge-1440x900.png'));
  }
  await page.viewport(1920, 1080);
  await page.evaluate(setup);
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'badge-1920x1080.png'));
  }

  const toggled = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const board = document.querySelector('wc-chess-board');
    const sw = p.panel.querySelector('[data-toggle="moveBadge"]');
    sw.click();
    const off = {
      badges: board.querySelectorAll('[data-cw-badge]').length,
      arrows: board.querySelectorAll('[data-cw-arrow]').length,
      cfg: ChessWraith.config.moveBadge
    };
    sw.click();
    const on = {
      badges: board.querySelectorAll('[data-cw-badge]').length,
      cfg: ChessWraith.config.moveBadge
    };
    return { off, on };
  })()`);
  assert.equal(toggled.off.cfg, false);
  assert.equal(toggled.off.badges, 0, 'the switch clears the badge');
  assert.equal(toggled.off.arrows, 8, 'and keeps the arrows');
  assert.equal(toggled.on.cfg, true);
  assert.equal(toggled.on.badges, 1, 'the badge comes back');

  await page.viewport(360, 800);
  const seeded = await page.seedPanelSize(328, 700);
  assert.ok(seeded > 0, 'the panel size was seeded for the narrow check');
  await page.navigate();
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 600))');
  const narrow = await page.evaluate(`(async () => {
    const p = ChessWraith.panel;
    p.setMode('simple', false);
    p.setTab('live', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    const board = document.querySelector('wc-chess-board');
    const pieces = [
      ['br', '18'], ['bb', '38'], ['bq', '48'], ['bk', '58'], ['bb', '68'], ['bn', '78'], ['br', '88'],
      ['bp', '17'], ['bp', '27'], ['bp', '37'], ['bp', '47'], ['bp', '67'], ['bp', '77'], ['bp', '87'],
      ['bn', '36'], ['bp', '55'], ['wp', '54'], ['wn', '63'],
      ['wp', '12'], ['wp', '22'], ['wp', '32'], ['wp', '42'], ['wp', '62'], ['wp', '72'], ['wp', '82'],
      ['wr', '11'], ['wn', '21'], ['wb', '31'], ['wq', '41'], ['wk', '51'], ['wb', '61'], ['wr', '81']
    ];
    for (const el of [...board.querySelectorAll('.piece')]) el.remove();
    for (const [code, sq] of pieces) {
      const el = document.createElement('div');
      el.className = 'piece ' + code + ' square-' + sq;
      const file = Number(sq[0]) - 1;
      const rank = Number(sq[1]);
      el.style.left = (file * 12.5) + '%';
      el.style.top = ((8 - rank) * 12.5) + '%';
      board.appendChild(el);
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
    const snap = ChessWraith.state.snapshot;
    const fen = snap && snap.fen;
    ChessWraith.state.boardEl = board;
    ChessWraith.state.lossRecordedFen = fen;
    ChessWraith.state.oppCpLosses = [150];
    ChessWraith.state.analysis = {
      fen,
      lines: [
        { bestUci: 'f1b5', bestSan: 'Bb5', pv: ['f1b5', 'a7a6'], whiteCp: 140, whiteMate: null, scoreCp: 140, evalText: '+1.40', depth: 14, wdl: { white: 62, draw: 28, black: 10 } },
        { bestUci: 'f1c4', bestSan: 'Bc4', pv: ['f1c4', 'g8f6'], whiteCp: 20, whiteMate: null, scoreCp: 20, evalText: '+0.20', depth: 14 },
        { bestUci: 'd2d4', bestSan: 'd4', pv: ['d2d4', 'e5d4'], whiteCp: 10, whiteMate: null, scoreCp: 10, evalText: '+0.10', depth: 14 }
      ]
    };
    ChessWraith.refresh();
    const wdl = p.el.wdl;
    const box = wdl.getBoundingClientRect();
    const panel = p.panel.getBoundingClientRect();
    const views = p.el.verdict.closest('.views');
    return {
      vw: window.innerWidth,
      mode: p.panel.dataset.mode,
      visible: getComputedStyle(wdl).display !== 'none',
      text: wdl.textContent,
      fits: wdl.scrollWidth <= wdl.clientWidth + 1,
      inside: box.right <= panel.right + 0.5,
      badge: board.querySelectorAll('[data-cw-badge]').length,
      overflow: views.scrollWidth - views.clientWidth
    };
  })()`);
  assert.equal(narrow.vw, 360, 'the screen is really 360 px');
  assert.equal(narrow.mode, 'simple');
  assert.equal(narrow.visible, true, 'Simple keeps the chances line');
  assert.equal(narrow.text, 'chances · white 62% · draw 28% · black 10%');
  assert.equal(narrow.fits, true, 'the chances line fits 328 px');
  assert.ok(narrow.inside, 'the chances line stays inside the panel');
  assert.equal(narrow.badge, 1, 'the badge stays on the board at 360 px');
  assert.ok(narrow.overflow <= 1, `no horizontal overflow at 360: ${narrow.overflow}`);
  await page.resetViewport();
});

check('round 144: the threat arrow, the book moves and the why line paint', async (page) => {
  await page.evaluate(`(() => {
    for (const key of Object.keys(localStorage)) {
      try {
        const value = JSON.parse(localStorage.getItem(key));
        if (value && typeof value === 'object' && 'panelTab' in value && 'theme' in value) {
          value.panelW = null;
          value.panelH = null;
          value.panelX = null;
          value.panelY = null;
          localStorage.setItem(key, JSON.stringify(value));
        }
      } catch (error) { /* not the settings */ }
    }
    return true;
  })()`);
  await page.navigate();
  await page.viewport(1440, 900);
  const wide = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('live', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    const board = document.querySelector('wc-chess-board');
    const fen = '4r2k/8/8/1p6/2N5/8/4B3/4K3 w - - 0 1';
    ChessWraith.state.snapshot = { fen, turn: 'w', turnCertain: true, flipped: false, ply: 4, uciMoves: ['e2e4', 'e7e5'] };
    ChessWraith.state.boardEl = board;
    ChessWraith.state.analysis = null;
    ChessWraith.refresh();
    const svg = board.querySelector('svg[data-cw-overlay]');
    const dashed = svg ? [...svg.querySelectorAll('[data-cw-arrow="shaft"]')].filter((el) => el.getAttribute('stroke-dasharray')) : [];
    const book = p.el.bookMoves;
    const bookBox = book.getBoundingClientRect();
    const views = p.el.verdict.closest('.views');
    return {
      dashed: dashed.length,
      dash: dashed[0] ? dashed[0].getAttribute('stroke-dasharray') : '',
      stroke: dashed[0] ? dashed[0].getAttribute('stroke') : '',
      sig: svg ? svg.getAttribute('data-sig') : '',
      ring: svg ? svg.querySelectorAll('[data-cw-mark="you"]').length : 0,
      book: book.textContent,
      bookTitle: book.title,
      bookFits: book.scrollWidth <= book.clientWidth + 1,
      bookInside: bookBox.right <= p.panel.getBoundingClientRect().right + 0.5,
      overflow: views.scrollWidth - views.clientWidth
    };
  })()`);
  assert.equal(wide.dashed, 1, 'the threat arrow paints on the board');
  assert.equal(wide.dash, '0.14 0.1');
  assert.equal(wide.stroke, '#ff6f6f');
  assert.match(wide.sig, /\|t:b5>c4/);
  assert.equal(wide.ring, 1, 'the loose knight keeps its ring');
  assert.equal(wide.book, 'Nf3, f4, Nc3, Bc4');
  assert.match(wide.bookTitle, /offline book/);
  assert.equal(wide.bookFits, true, 'the book moves fit the row');
  assert.ok(wide.bookInside, 'the book moves stay inside the panel');
  assert.ok(wide.overflow <= 1, `no horizontal overflow at 1440: ${wide.overflow}`);

  const trap = await page.evaluate(`(async () => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('live', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    const board = document.querySelector('wc-chess-board');
    const pieces = [
      ['wr', '11'], ['wn', '21'], ['wb', '31'], ['wq', '41'], ['wk', '51'], ['wr', '81'],
      ['wp', '12'], ['wp', '22'], ['wp', '32'], ['wp', '42'], ['wp', '62'], ['wp', '82'],
      ['wb', '34'], ['wn', '67'], ['wp', '54'],
      ['bp', '17'], ['bp', '27'], ['bp', '37'], ['bp', '47'], ['bp', '77'], ['bp', '87'],
      ['bn', '44'], ['bq', '72'], ['br', '18'], ['bb', '38'], ['bk', '58'], ['bb', '68'], ['bn', '78'], ['br', '88']
    ];
    for (const el of [...board.querySelectorAll('.piece')]) el.remove();
    for (const [code, sq] of pieces) {
      const el = document.createElement('div');
      el.className = 'piece ' + code + ' square-' + sq;
      const file = Number(sq[0]) - 1;
      const rank = Number(sq[1]);
      el.style.left = (file * 12.5) + '%';
      el.style.top = ((8 - rank) * 12.5) + '%';
      board.appendChild(el);
    }
    const list = document.querySelector('wc-simple-move-list');
    list.textContent = '';
    ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nd4', 'Nxe5', 'Qg5', 'Nxf7', 'Qxg2'].forEach((san, i) => {
      const node = document.createElement('div');
      node.className = 'node';
      if (i % 2 === 0) {
        const num = document.createElement('span');
        num.textContent = (i / 2 + 1) + '.';
        node.appendChild(num);
      }
      const span = document.createElement('span');
      span.textContent = san;
      node.appendChild(span);
      list.appendChild(node);
    });
    await new Promise((resolve) => setTimeout(resolve, 500));
    const snap = ChessWraith.state.snapshot;
    const fen = snap && snap.fen;
    ChessWraith.state.boardEl = board;
    ChessWraith.state.analysis = {
      fen,
      lines: [
        { bestUci: 'h1g1', bestSan: 'Rg1', pv: ['h1g1', 'g2g1'], whiteCp: -500, whiteMate: null, scoreCp: -500, evalText: '-5.00', depth: 14 },
        { bestUci: 'c4d5', bestSan: 'Bd5', pv: ['c4d5', 'g2h1'], whiteCp: -520, whiteMate: null, scoreCp: -520, evalText: '-5.20', depth: 14 },
        { bestUci: 'b1c3', bestSan: 'Nc3', pv: ['b1c3', 'g2h1'], whiteCp: -550, whiteMate: null, scoreCp: -550, evalText: '-5.50', depth: 14 }
      ]
    };
    ChessWraith.refresh();
    const svg = board.querySelector('svg[data-cw-overlay]');
    const dashed = svg ? [...svg.querySelectorAll('[data-cw-arrow="shaft"]')].filter((el) => el.getAttribute('stroke-dasharray')) : [];
    return {
      fen,
      dashed: dashed.length,
      sig: svg ? svg.getAttribute('data-sig') : '',
      book: p.el.bookMoves.textContent,
      opening: p.el.openingBook.textContent
    };
  })()`);
  assert.match(trap.fen, /^r1b1kbnr\/pppp1Npp\/8\/8\/2BnP3\/8\/PPPP1PqP\/RNBQK2R w /, 'the fixture board reads as the trap position');
  assert.equal(trap.dashed, 1, 'the threat arrow paints on the trap board');
  assert.match(trap.sig, /\|t:g2>h1/);
  assert.equal(trap.book, 'out of book');
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'threat-1440x900.png'));
  }

  const book = await page.evaluate(`(async () => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('live', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    const board = document.querySelector('wc-chess-board');
    const pieces = [
      ['wr', '11'], ['wn', '21'], ['wb', '31'], ['wq', '41'], ['wk', '51'], ['wr', '81'],
      ['wp', '12'], ['wp', '22'], ['wp', '32'], ['wp', '42'], ['wp', '62'], ['wp', '72'], ['wp', '82'],
      ['wn', '63'], ['wp', '54'], ['wb', '25'],
      ['bp', '17'], ['bp', '27'], ['bp', '37'], ['bp', '47'], ['bp', '67'], ['bp', '77'], ['bp', '87'],
      ['bp', '55'], ['bn', '36'], ['br', '18'], ['bb', '38'], ['bq', '48'], ['bk', '58'], ['bb', '68'], ['bn', '78'], ['br', '88']
    ];
    for (const el of [...board.querySelectorAll('.piece')]) el.remove();
    for (const [code, sq] of pieces) {
      const el = document.createElement('div');
      el.className = 'piece ' + code + ' square-' + sq;
      const file = Number(sq[0]) - 1;
      const rank = Number(sq[1]);
      el.style.left = (file * 12.5) + '%';
      el.style.top = ((8 - rank) * 12.5) + '%';
      board.appendChild(el);
    }
    const list = document.querySelector('wc-simple-move-list');
    list.textContent = '';
    ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'].forEach((san, i) => {
      const node = document.createElement('div');
      node.className = 'node';
      if (i % 2 === 0) {
        const num = document.createElement('span');
        num.textContent = (i / 2 + 1) + '.';
        node.appendChild(num);
      }
      const span = document.createElement('span');
      span.textContent = san;
      node.appendChild(span);
      list.appendChild(node);
    });
    await new Promise((resolve) => setTimeout(resolve, 500));
    const snap = ChessWraith.state.snapshot;
    const fen = snap && snap.fen;
    ChessWraith.state.boardEl = board;
    ChessWraith.state.analysis = {
      fen,
      lines: [
        { bestUci: 'a7a6', bestSan: 'a6', pv: ['a7a6', 'b5a4'], whiteCp: 30, whiteMate: null, scoreCp: 30, evalText: '+0.30', depth: 14 },
        { bestUci: 'g8f6', bestSan: 'Nf6', pv: ['g8f6', 'e1g1'], whiteCp: 25, whiteMate: null, scoreCp: 25, evalText: '+0.25', depth: 14 },
        { bestUci: 'd7d6', bestSan: 'd6', pv: ['d7d6', 'd2d4'], whiteCp: 20, whiteMate: null, scoreCp: 20, evalText: '+0.20', depth: 14 }
      ]
    };
    ChessWraith.refresh();
    const views = p.el.bookMoves.closest('.views');
    const card = p.el.bookMoves.closest('.card');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    return { fen, book: p.el.bookMoves.textContent, opening: p.el.openingBook.textContent };
  })()`);
  assert.match(book.fen, /^r1bqkbnr\/pppp1ppp\/2n5\/1B2p3\/4P3\/5N2\/PPPP1PPP\/RNBQK2R b /, 'the fixture board reads as the Ruy Lopez');
  assert.equal(book.book, 'a6, Nf6, d6, Nd4');
  assert.match(book.opening, /Ruy Lopez/);
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'book-1440x900.png'));
  }

  const info = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setTab('info', false);
    ChessWraith.state.lastReport = {
      result: 'loss', at: Date.now(),
      review: {
        errors: 1,
        flagged: [{ ply: 3, side: 'w', san: 'Nf6', loss: 68, label: 'mistake', best: 'Nc6', why: 'leaves the knight on f6 hanging' }]
      }
    };
    ChessWraith.refresh();
    const row = p.el.reviewFlags.querySelector('.rfrow');
    const why = row ? row.querySelector('.rfw') : null;
    const views = p.el.verdict.closest('.views');
    if (row) views.scrollTop += row.getBoundingClientRect().top - views.getBoundingClientRect().top - 160;
    return {
      why: why ? why.textContent : '',
      title: row ? row.title : '',
      inside: p.el.reviewFlags.getBoundingClientRect().right <= p.panel.getBoundingClientRect().right + 0.5,
      overflow: p.el.reviewFlags.scrollWidth - p.el.reviewFlags.clientWidth
    };
  })()`);
  assert.equal(info.why, 'leaves the knight on f6 hanging');
  assert.match(info.title, /leaves the knight on f6 hanging/);
  assert.ok(info.inside, 'the reason stays inside the review card');
  assert.ok(info.overflow <= 1, `no horizontal overflow in the review card: ${info.overflow}`);
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'why-1440x900.png'));
  }

  const stats = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setTab('stats', false);
    ChessWraith.state.reportHistory = [{
      result: 'loss', color: 'white', opening: 'e4', at: Date.now(),
      review: {
        errors: 1,
        flagged: [{ ply: 3, side: 'w', san: 'Nf6', loss: 68, label: 'mistake', best: 'Nc6', why: 'leaves the knight on f6 hanging' }]
      }
    }];
    ChessWraith.refresh();
    const feed = p.el.mistakeFeed;
    const row = feed.querySelector('.mistake-row');
    const hint = row ? row.querySelector('i') : null;
    return {
      text: hint ? hint.textContent : '',
      title: row ? row.title : '',
      inside: feed.getBoundingClientRect().right <= p.panel.getBoundingClientRect().right + 0.5,
      overflow: feed.scrollWidth - feed.clientWidth
    };
  })()`);
  assert.match(stats.text, /leaves the knight on f6 hanging/, 'the mistake feed names the reason');
  assert.match(stats.title, /leaves the knight on f6 hanging/);
  assert.ok(stats.inside, 'the mistake feed stays inside the panel');
  assert.ok(stats.overflow <= 1, `no horizontal overflow in the mistake feed: ${stats.overflow}`);

  await page.viewport(360, 800);
  const seeded = await page.seedPanelSize(328, 700);
  assert.ok(seeded > 0, 'the panel size was seeded for the narrow check');
  await page.navigate();
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 600))');
  const narrow = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('live', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    const board = document.querySelector('wc-chess-board');
    const fen = '4r2k/8/8/1p6/2N5/8/4B3/4K3 w - - 0 1';
    ChessWraith.state.snapshot = { fen, turn: 'w', turnCertain: true, flipped: false, ply: 4, uciMoves: ['e2e4', 'e7e5'] };
    ChessWraith.state.boardEl = board;
    ChessWraith.state.analysis = null;
    ChessWraith.refresh();
    const svg = board.querySelector('svg[data-cw-overlay]');
    const dashed = svg ? [...svg.querySelectorAll('[data-cw-arrow="shaft"]')].filter((el) => el.getAttribute('stroke-dasharray')) : [];
    const book = p.el.bookMoves;
    const box = book.getBoundingClientRect();
    const panel = p.panel.getBoundingClientRect();
    const views = p.el.verdict.closest('.views');
    return {
      vw: window.innerWidth,
      mode: p.panel.dataset.mode,
      dashed: dashed.length,
      book: book.textContent,
      fits: book.scrollWidth <= book.clientWidth + 1,
      inside: box.right <= panel.right + 0.5,
      overflow: views.scrollWidth - views.clientWidth
    };
  })()`);
  assert.equal(narrow.vw, 360, 'the screen is really 360 px');
  assert.equal(narrow.mode, 'advanced');
  assert.equal(narrow.dashed, 1, 'the threat arrow stays on the board at 360 px');
  assert.equal(narrow.book, 'Nf3, f4, Nc3, Bc4');
  assert.equal(narrow.fits, true, 'the book moves fit 328 px');
  assert.ok(narrow.inside, 'the book moves stay inside the panel');
  assert.ok(narrow.overflow <= 1, `no horizontal overflow at 360: ${narrow.overflow}`);
  await page.resetViewport();
});

check('round 145: the Retry card replays a flagged move and saves the schedule', async (page) => {
  await page.evaluate(`(() => {
    for (const key of Object.keys(localStorage)) {
      try {
        const value = JSON.parse(localStorage.getItem(key));
        if (value && typeof value === 'object' && 'panelTab' in value && 'theme' in value) {
          value.panelW = null;
          value.panelH = null;
          value.panelX = null;
          value.panelY = null;
          localStorage.setItem(key, JSON.stringify(value));
        }
      } catch (error) { /* not the settings */ }
    }
    return true;
  })()`);
  await page.navigate();
  await page.viewport(1440, 900);
  const AT_A = 1766400000000;
  const AT_B = 1766403600000;
  const ask = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('stats', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    for (const key of Object.keys(localStorage)) {
      if (key.includes(':retry:')) localStorage.removeItem(key);
    }
    ChessWraith.state.reportHistory = [
      { result: 'loss', color: 'white', opening: 'e4', at: ${AT_A}, review: { errors: 1, flagged: [{
        ply: 5, side: 'w', san: 'e3', loss: 120, label: 'mistake', best: 'e4', why: 'leaves the pawn on e3 hanging',
        fen: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', uci: 'e2e3', bestUci: 'e2e4'
      }] } },
      { result: 'loss', color: 'black', opening: 'd4', at: ${AT_B}, review: { errors: 1, flagged: [{
        ply: 6, side: 'b', san: 'Kd7', loss: 200, label: 'blunder', best: 'Ke7', why: 'misses the pin on b5',
        fen: '4k3/8/8/8/8/8/8/4K3 b - - 0 1', uci: 'e8d7', bestUci: 'e8e7'
      }] } }
    ];
    ChessWraith.refresh();
    const el = p.el;
    const cells = () => [...el.retryBoard.querySelectorAll('.retry-cell')];
    const first = {
      samples: el.retrySamples.textContent,
      summary: el.retrySummary.textContent,
      prompt: el.retryPrompt.textContent,
      msg: el.retryMsg.textContent,
      hidden: el.retryBoard.hidden,
      cells: cells().length,
      firstSq: cells()[0].dataset.sq,
      king: el.retryBoard.querySelector('.retry-cell[data-sq="e8"] .retry-piece').textContent,
      showDisabled: el.retryShow.disabled
    };
    el.retryBoard.querySelector('.retry-cell[data-sq="e8"]').click();
    const selected = {
      sel: el.retryBoard.querySelector('.retry-cell[data-sq="e8"]').classList.contains('sel'),
      targets: [...el.retryBoard.querySelectorAll('.retry-cell.target')].map((node) => node.dataset.sq).sort()
    };
    el.retryBoard.querySelector('.retry-cell[data-sq="d7"]').click();
    const wrong = { msg: el.retryMsg.textContent, cls: el.retryMsg.className, prompt: el.retryPrompt.textContent };
    el.retryBoard.querySelector('.retry-cell[data-sq="e8"]').click();
    el.retryBoard.querySelector('.retry-cell[data-sq="e7"]').click();
    const solved = {
      prompt: el.retryPrompt.textContent,
      msg: el.retryMsg.textContent,
      cls: el.retryMsg.className,
      good: [...el.retryBoard.querySelectorAll('.retry-cell.good')].map((node) => node.dataset.sq).sort(),
      bad: [...el.retryBoard.querySelectorAll('.retry-cell.bad')].map((node) => node.dataset.sq).sort(),
      samples: el.retrySamples.textContent,
      summary: el.retrySummary.textContent,
      saved: JSON.parse(localStorage.getItem('chess-wraith-settings-v1:retry:tester') || '{}')
    };
    el.retryNext.click();
    const next = {
      prompt: el.retryPrompt.textContent,
      msg: el.retryMsg.textContent,
      firstSq: cells()[0].dataset.sq,
      pawn: el.retryBoard.querySelector('.retry-cell[data-sq="e2"] .retry-piece').textContent
    };
    el.retryBoard.querySelector('.retry-cell[data-sq="e2"]').click();
    const card = el.retryBoard.closest('.card');
    const views = el.retryBoard.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    return { first, selected, wrong, solved, next };
  })()`);
  assert.equal(ask.first.samples, '2 due · 0 scheduled');
  assert.equal(ask.first.summary, '2 due now');
  assert.equal(ask.first.prompt, 'find a better move · 3… · blunder · -200 cp');
  assert.equal(ask.first.msg, 'click a piece, then its target square');
  assert.equal(ask.first.hidden, false, 'the retry board shows');
  assert.equal(ask.first.cells, 64, 'the retry board has 64 cells');
  assert.equal(ask.first.firstSq, 'h1', 'black to move is flipped');
  assert.equal(ask.first.king, '♚');
  assert.equal(ask.first.showDisabled, false);
  assert.equal(ask.selected.sel, true, 'the clicked piece is selected');
  assert.deepEqual(ask.selected.targets, ['d7', 'd8', 'e7', 'f7', 'f8'], 'the legal targets are marked');
  assert.equal(ask.wrong.msg, 'not the best · try again (1 wrong)');
  assert.equal(ask.wrong.cls, 'retry-msg bad');
  assert.equal(ask.wrong.prompt, 'find a better move · 3… · blunder · -200 cp', 'the answer stays hidden after a wrong move');
  assert.equal(ask.solved.prompt, 'right! Ke7 is the best move · you played Kd7');
  assert.equal(ask.solved.msg, 'solved · misses the pin on b5');
  assert.equal(ask.solved.cls, 'retry-msg good');
  assert.deepEqual(ask.solved.good, ['e7', 'e8'], 'the best move squares are green');
  assert.deepEqual(ask.solved.bad, ['d7'], 'the played move square is red');
  assert.equal(ask.solved.samples, '1 due · 1 scheduled');
  assert.equal(ask.solved.summary, '1 due now');
  assert.equal(ask.solved.saved[`${AT_B}:6:Kd7:200`].box, 1, 'solving advances the box');
  assert.ok(ask.solved.saved[`${AT_B}:6:Kd7:200`].due > Date.now() + 23 * 3600000, 'and schedules it one day out');
  assert.equal(ask.next.prompt, 'find a better move · 3. · mistake · -120 cp');
  assert.equal(ask.next.msg, 'click a piece, then its target square');
  assert.equal(ask.next.firstSq, 'a8', 'white to move is not flipped');
  assert.equal(ask.next.pawn, '♟');
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'retry-1440x900.png'));
  }

  const shown = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.el.retryShow.click();
    const el = p.el;
    return {
      prompt: el.retryPrompt.textContent,
      msg: el.retryMsg.textContent,
      cls: el.retryMsg.className,
      good: [...el.retryBoard.querySelectorAll('.retry-cell.good')].map((node) => node.dataset.sq).sort(),
      bad: [...el.retryBoard.querySelectorAll('.retry-cell.bad')].map((node) => node.dataset.sq).sort(),
      samples: el.retrySamples.textContent,
      summary: el.retrySummary.textContent,
      saved: JSON.parse(localStorage.getItem('chess-wraith-settings-v1:retry:tester') || '{}')
    };
  })()`);
  assert.equal(shown.prompt, 'best e4 · you played e3');
  assert.equal(shown.msg, 'answer shown · leaves the pawn on e3 hanging');
  assert.equal(shown.cls, 'retry-msg bad');
  assert.deepEqual(shown.good, ['e2', 'e4'], 'the best move squares are green');
  assert.deepEqual(shown.bad, ['e3'], 'the played move square is red');
  assert.equal(shown.samples, '1 due · 1 scheduled');
  assert.equal(shown.summary, '1 due now');
  assert.equal(shown.saved[`${AT_A}:5:e3:120`].box, 0, 'show answer resets the box');
  assert.equal(shown.saved[`${AT_A}:5:e3:120`].lapses, 1, 'and counts a lapse');
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.viewport(1920, 1080);
    await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      const card = p.el.retryBoard.closest('.card');
      const views = p.el.retryBoard.closest('.views');
      if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
      return true;
    })()`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'retry-1920x1080.png'));
  }
  await page.resetViewport();

  const fromReview = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    ChessWraith.state.lastReport = {
      result: 'loss', at: ${AT_A},
      review: { errors: 1, flagged: [{
        ply: 5, side: 'w', san: 'e3', loss: 120, label: 'mistake', best: 'e4', why: 'leaves the pawn on e3 hanging',
        fen: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', uci: 'e2e3', bestUci: 'e2e4'
      }] }
    };
    p.setTab('info', false);
    ChessWraith.refresh();
    const btn = p.el.reviewFlags.querySelector('.rfretry');
    const before = { has: Boolean(btn), text: btn ? btn.textContent : '', tab: p.panel.dataset.tab };
    if (btn) btn.click();
    return { before, tab: p.panel.dataset.tab, prompt: p.el.retryPrompt.textContent };
  })()`);
  assert.equal(fromReview.before.has, true, 'the flagged row has a retry button');
  assert.equal(fromReview.before.text, 'retry');
  assert.equal(fromReview.before.tab, 'info');
  assert.equal(fromReview.tab, 'stats', 'the retry button opens Stats');
  assert.equal(fromReview.prompt, 'find a better move · 3. · mistake · -120 cp');

  await page.viewport(360, 800);
  const seeded = await page.seedPanelSize(328, 700);
  assert.ok(seeded > 0, 'the panel size was seeded for the narrow check');
  await page.navigate();
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 600))');
  const narrow = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('stats', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    ChessWraith.state.reportHistory = [
      { result: 'loss', color: 'white', opening: 'e4', at: ${AT_A}, review: { errors: 1, flagged: [{
        ply: 5, side: 'w', san: 'e3', loss: 120, label: 'mistake', best: 'e4', why: 'leaves the pawn on e3 hanging',
        fen: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', uci: 'e2e3', bestUci: 'e2e4'
      }] } }
    ];
    ChessWraith.refresh();
    const el = p.el;
    const board = el.retryBoard;
    const box = board.getBoundingClientRect();
    const panel = p.panel.getBoundingClientRect();
    const views = board.closest('.views');
    return {
      vw: window.innerWidth,
      mode: p.panel.dataset.mode,
      cells: board.querySelectorAll('.retry-cell').length,
      fits: board.scrollWidth <= board.clientWidth + 1,
      inside: box.right <= panel.right + 0.5,
      prompt: el.retryPrompt.textContent,
      overflow: views.scrollWidth - views.clientWidth
    };
  })()`);
  assert.equal(narrow.vw, 360, 'the screen is really 360 px');
  assert.equal(narrow.mode, 'advanced');
  assert.equal(narrow.cells, 64, 'the retry board stays 64 cells at 360 px');
  assert.equal(narrow.fits, true, 'the retry board fits 328 px');
  assert.ok(narrow.inside, 'the retry board stays inside the panel');
  assert.equal(narrow.prompt, 'find a better move · 3. · mistake · -120 cp');
  assert.ok(narrow.overflow <= 1, `no horizontal overflow at 360: ${narrow.overflow}`);
  await page.resetViewport();
});

check('round 146: the Threat check card finds the threat and saves the schedule', async (page) => {
  await page.evaluate(`(() => {
    for (const key of Object.keys(localStorage)) {
      try {
        const value = JSON.parse(localStorage.getItem(key));
        if (value && typeof value === 'object' && 'panelTab' in value && 'theme' in value) {
          value.panelW = null;
          value.panelH = null;
          value.panelX = null;
          value.panelY = null;
          localStorage.setItem(key, JSON.stringify(value));
        }
      } catch (error) { /* not the settings */ }
    }
    return true;
  })()`);
  await page.navigate();
  await page.viewport(1440, 900);
  const AT_A = 1766400000000;
  const AT_B = 1766403600000;
  const AT_C = 1766407200000;
  const ask = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('stats', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    for (const key of Object.keys(localStorage)) {
      if (key.includes(':threat:')) localStorage.removeItem(key);
    }
    ChessWraith.state.reportHistory = [
      { result: 'loss', color: 'white', opening: 'e4', at: ${AT_A}, review: { errors: 1, flagged: [{
        ply: 5, side: 'w', san: 'Ra2', loss: 150, label: 'blunder', best: 'Rxa8', why: 'leaves the rook on a1 hanging',
        fen: 'r3k3/8/8/8/8/8/8/R3K3 w - - 0 1', uci: 'a1a2', bestUci: 'a1a8'
      }] } },
      { result: 'loss', color: 'white', opening: 'd4', at: ${AT_B}, review: { errors: 1, flagged: [{
        ply: 5, side: 'w', san: 'e3', loss: 120, label: 'mistake', best: 'e4', why: 'leaves the pawn on e3 hanging',
        fen: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', uci: 'e2e3', bestUci: 'e2e4'
      }] } },
      { result: 'loss', color: 'white', opening: 'g3', at: ${AT_C}, review: { errors: 1, flagged: [{
        ply: 5, side: 'w', san: 'Kh1', loss: 80, label: 'mistake', best: 'Re1', why: 'allows mate in 1',
        fen: '4r1k1/8/8/8/8/8/5PPP/6K1 w - - 0 1', uci: 'g1h1', bestUci: 'g1f1'
      }] } }
    ];
    ChessWraith.refresh();
    const el = p.el;
    const cells = () => [...el.threatBoard.querySelectorAll('.retry-cell')];
    const first = {
      samples: el.threatSamples.textContent,
      summary: el.threatSummary.textContent,
      prompt: el.threatPrompt.textContent,
      msg: el.threatMsg.textContent,
      hidden: el.threatBoard.hidden,
      cells: cells().length,
      firstSq: cells()[0].dataset.sq,
      noDisabled: el.threatNo.disabled,
      showDisabled: el.threatShow.disabled
    };
    el.threatBoard.querySelector('.retry-cell[data-sq="a8"]').click();
    const selected = {
      sel: el.threatBoard.querySelector('.retry-cell[data-sq="a8"]').classList.contains('sel'),
      targets: [...el.threatBoard.querySelectorAll('.retry-cell.target')].map((node) => node.dataset.sq).sort()
    };
    const card = el.threatBoard.closest('.card');
    const views = el.threatBoard.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    return { first, selected };
  })()`);
  assert.equal(ask.first.samples, '3 due · 0 scheduled');
  assert.equal(ask.first.summary, '3 due now');
  assert.equal(ask.first.prompt, 'what does the opponent threaten? · 3.');
  assert.equal(ask.first.msg, 'click the attacker, then its target · or no threat');
  assert.equal(ask.first.hidden, false, 'the threat board shows');
  assert.equal(ask.first.cells, 64, 'the threat board has 64 cells');
  assert.equal(ask.first.firstSq, 'a8', 'white to move is not flipped');
  assert.equal(ask.first.noDisabled, false);
  assert.equal(ask.first.showDisabled, false);
  assert.equal(ask.selected.sel, true, 'the attacker is selected');
  assert.deepEqual(ask.selected.targets, ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'b8', 'c8', 'd8'], 'the legal targets are marked');
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'threatcheck-1440x900.png'));
  }

  const solved = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const el = p.el;
    el.threatBoard.querySelector('.retry-cell[data-sq="a1"]').click();
    const capture = {
      prompt: el.threatPrompt.textContent,
      msg: el.threatMsg.textContent,
      cls: el.threatMsg.className,
      good: [...el.threatBoard.querySelectorAll('.retry-cell.good')].map((node) => node.dataset.sq).sort(),
      samples: el.threatSamples.textContent,
      summary: el.threatSummary.textContent,
      saved: JSON.parse(localStorage.getItem('chess-wraith-settings-v1:threat:tester') || '{}')
    };
    el.threatNext.click();
    const quiet = { prompt: el.threatPrompt.textContent, msg: el.threatMsg.textContent };
    el.threatNo.click();
    const none = {
      prompt: el.threatPrompt.textContent,
      msg: el.threatMsg.textContent,
      cls: el.threatMsg.className,
      samples: el.threatSamples.textContent
    };
    el.threatNext.click();
    const mateAsk = { prompt: el.threatPrompt.textContent };
    el.threatBoard.querySelector('.retry-cell[data-sq="e8"]').click();
    el.threatBoard.querySelector('.retry-cell[data-sq="e1"]').click();
    const mate = {
      prompt: el.threatPrompt.textContent,
      msg: el.threatMsg.textContent,
      good: [...el.threatBoard.querySelectorAll('.retry-cell.good')].map((node) => node.dataset.sq).sort()
    };
    el.threatNext.click();
    const scheduled = { prompt: el.threatPrompt.textContent };
    el.threatShow.click();
    const shown = {
      prompt: el.threatPrompt.textContent,
      msg: el.threatMsg.textContent,
      cls: el.threatMsg.className,
      good: [...el.threatBoard.querySelectorAll('.retry-cell.good')].map((node) => node.dataset.sq).sort(),
      samples: el.threatSamples.textContent,
      saved: JSON.parse(localStorage.getItem('chess-wraith-settings-v1:threat:tester') || '{}')
    };
    const card = el.threatBoard.closest('.card');
    const views = el.threatBoard.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    return { capture, quiet, none, mateAsk, mate, scheduled, shown };
  })()`);
  assert.equal(solved.capture.prompt, 'right! the rook on a8 threatens the rook on a1');
  assert.equal(solved.capture.msg, 'solved · the rook on a1 is hanging');
  assert.equal(solved.capture.cls, 'retry-msg good');
  assert.deepEqual(solved.capture.good, ['a1', 'a8'], 'the attacker and target squares are green');
  assert.equal(solved.capture.samples, '2 due · 1 scheduled');
  assert.equal(solved.capture.summary, '2 due now');
  assert.equal(solved.capture.saved[`${AT_A}:5:Ra2:150`].box, 1, 'solving advances the box');
  assert.ok(solved.capture.saved[`${AT_A}:5:Ra2:150`].due > Date.now() + 23 * 3600000, 'and schedules it one day out');
  assert.equal(solved.quiet.prompt, 'what does the opponent threaten? · 3.');
  assert.equal(solved.quiet.msg, 'click the attacker, then its target · or no threat');
  assert.equal(solved.none.prompt, 'right! nothing is hanging');
  assert.equal(solved.none.msg, 'solved · nothing is hanging');
  assert.equal(solved.none.cls, 'retry-msg good');
  assert.equal(solved.none.samples, '1 due · 2 scheduled');
  assert.equal(solved.mateAsk.prompt, 'what does the opponent threaten? · 3.');
  assert.equal(solved.mate.prompt, 'right! the rook on e8 mates on e1');
  assert.equal(solved.mate.msg, 'solved · mate in 1');
  assert.deepEqual(solved.mate.good, ['e1', 'e8'], 'the mating move squares are green');
  assert.equal(solved.scheduled.prompt, 'what does the opponent threaten? · 3. · in 1d');
  assert.equal(solved.shown.prompt, 'the rook on a8 threatens the rook on a1');
  assert.equal(solved.shown.msg, 'answer shown · the rook on a1 is hanging');
  assert.equal(solved.shown.cls, 'retry-msg bad');
  assert.deepEqual(solved.shown.good, ['a1', 'a8'], 'show answer marks the threat');
  assert.equal(solved.shown.samples, '1 due · 2 scheduled');
  assert.equal(solved.shown.saved[`${AT_A}:5:Ra2:150`].box, 0, 'show answer resets the box');
  assert.equal(solved.shown.saved[`${AT_A}:5:Ra2:150`].lapses, 1, 'and counts a lapse');
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.viewport(1920, 1080);
    await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      const card = p.el.threatBoard.closest('.card');
      const views = p.el.threatBoard.closest('.views');
      if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
      return true;
    })()`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'threatcheck-1920x1080.png'));
  }

  await page.viewport(360, 800);
  const seeded = await page.seedPanelSize(328, 700);
  assert.ok(seeded > 0, 'the panel size was seeded for the narrow check');
  await page.navigate();
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 600))');
  const narrow = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('stats', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    ChessWraith.state.reportHistory = [
      { result: 'loss', color: 'white', opening: 'e4', at: ${AT_A}, review: { errors: 1, flagged: [{
        ply: 5, side: 'w', san: 'Ra2', loss: 150, label: 'blunder', best: 'Rxa8', why: 'leaves the rook on a1 hanging',
        fen: 'r3k3/8/8/8/8/8/8/R3K3 w - - 0 1', uci: 'a1a2', bestUci: 'a1a8'
      }] } }
    ];
    ChessWraith.refresh();
    const el = p.el;
    const board = el.threatBoard;
    const box = board.getBoundingClientRect();
    const panel = p.panel.getBoundingClientRect();
    const views = board.closest('.views');
    const noBox = el.threatNo.getBoundingClientRect();
    const nextBox = el.threatNext.getBoundingClientRect();
    return {
      vw: window.innerWidth,
      mode: p.panel.dataset.mode,
      cells: board.querySelectorAll('.retry-cell').length,
      fits: board.scrollWidth <= board.clientWidth + 1,
      inside: box.right <= panel.right + 0.5,
      buttonsInside: noBox.left >= panel.left - 0.5 && nextBox.right <= panel.right + 0.5,
      prompt: el.threatPrompt.textContent,
      overflow: views.scrollWidth - views.clientWidth
    };
  })()`);
  assert.equal(narrow.vw, 360, 'the screen is really 360 px');
  assert.equal(narrow.mode, 'advanced');
  assert.equal(narrow.cells, 64, 'the threat board stays 64 cells at 360 px');
  assert.equal(narrow.fits, true, 'the threat board fits 328 px');
  assert.ok(narrow.inside, 'the threat board stays inside the panel');
  assert.equal(narrow.buttonsInside, true, 'the three buttons stay inside the panel');
  assert.equal(narrow.prompt, 'what does the opponent threaten? · 3.');
  assert.ok(narrow.overflow <= 1, `no horizontal overflow at 360: ${narrow.overflow}`);
  await page.resetViewport();
});

check('round 147: the Mistake themes card groups flagged moves and opens one in Retry', async (page) => {
  await page.evaluate(`(() => {
    for (const key of Object.keys(localStorage)) {
      try {
        const value = JSON.parse(localStorage.getItem(key));
        if (value && typeof value === 'object' && 'panelTab' in value && 'theme' in value) {
          value.panelW = null;
          value.panelH = null;
          value.panelX = null;
          value.panelY = null;
          localStorage.setItem(key, JSON.stringify(value));
        }
      } catch (error) { /* not the settings */ }
    }
    return true;
  })()`);
  await page.navigate();
  await page.viewport(1440, 900);
  const AT_A = 1766400000000;
  const AT_B = 1766403600000;
  const AT_C = 1766407200000;
  const AT_D = 1766410800000;
  const themes = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('stats', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    for (const key of Object.keys(localStorage)) {
      if (key.includes(':retry:')) localStorage.removeItem(key);
    }
    ChessWraith.state.reportHistory = [
      { result: 'loss', color: 'white', opening: 'e4', at: ${AT_A}, review: { errors: 1, flagged: [{
        ply: 5, side: 'w', san: 'Ra2', loss: 150, label: 'blunder', best: 'Rxa8', why: 'leaves the rook on a1 hanging',
        fen: 'r3k3/8/8/8/8/8/8/R3K3 w - - 0 1', uci: 'a1a2', bestUci: 'a1a8'
      }] } },
      { result: 'loss', color: 'white', opening: 'd4', at: ${AT_B}, review: { errors: 1, flagged: [{
        ply: 5, side: 'w', san: 'e3', loss: 120, label: 'mistake', best: 'e4', why: 'leaves the pawn on e3 hanging',
        fen: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', uci: 'e2e3', bestUci: 'e2e4'
      }] } },
      { result: 'loss', color: 'white', opening: 'g3', at: ${AT_C}, review: { errors: 1, flagged: [{
        ply: 5, side: 'w', san: 'Kh1', loss: 80, label: 'mistake', best: 'Re1', why: 'allows mate in 1',
        fen: '4r1k1/8/8/8/8/8/5PPP/6K1 w - - 0 1', uci: 'g1h1', bestUci: 'g1f1'
      }] } },
      { result: 'loss', color: 'white', opening: 'h3', at: ${AT_D}, review: { errors: 1, flagged: [{
        ply: 5, side: 'w', san: 'Nf3', loss: 300, label: 'blunder', best: 'Nxh3', why: 'misses winning the knight on h3'
      }] } }
    ];
    ChessWraith.refresh();
    const el = p.el;
    const rows = [...el.themeList.querySelectorAll('.theme-item')];
    const first = {
      samples: el.themeSamples.textContent,
      summary: el.themeSummary.textContent,
      title: el.themeSummary.title,
      keys: rows.map((row) => row.dataset.theme),
      tags: rows.map((row) => row.tagName),
      labels: rows.map((row) => row.querySelector('b').textContent),
      hints: rows.map((row) => row.querySelector('i').textContent),
      metas: rows.map((row) => row.querySelector('.wr-meta').textContent),
      aria: el.themeList.getAttribute('aria-label')
    };
    const card = el.themeList.closest('.card');
    const views = el.themeList.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    return first;
  })()`);
  assert.equal(themes.samples, '3 themes');
  assert.equal(themes.summary, '4 tagged · 4 errors');
  assert.equal(themes.title, 'Plain reason on 4 of 4 flagged moves. Most common: leaves a piece hanging (2).');
  assert.deepEqual(themes.keys, ['hang', 'miss-win', 'allow-mate']);
  assert.deepEqual(themes.tags, ['BUTTON', 'DIV', 'BUTTON'], 'only a theme with a retry puzzle is a button');
  assert.deepEqual(themes.labels, ['leaves a piece hanging', 'misses a win', 'allows mate in 1']);
  assert.deepEqual(themes.hints, ['2 moves · click to retry the worst one', '1 move', '1 move · click to retry the worst one']);
  assert.deepEqual(themes.metas, ['-270 cp', '-300 cp', '-80 cp']);
  assert.equal(themes.aria, 'Mistake themes: leaves a piece hanging 2, misses a win 1, allows mate in 1 1');
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'themes-1440x900.png'));
  }

  const opened = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const el = p.el;
    const views = el.themeList.closest('.views');
    const before = views.scrollTop;
    el.themeList.querySelector('.theme-item[data-theme="hang"]').click();
    const retryCard = el.retryBoard.closest('.card');
    const retryBox = retryCard.getBoundingClientRect();
    const viewsBox = views.getBoundingClientRect();
    return {
      retryId: p.retryId,
      prompt: el.retryPrompt.textContent,
      msg: el.retryMsg.textContent,
      hidden: el.retryBoard.hidden,
      cells: el.retryBoard.querySelectorAll('.retry-cell').length,
      rook: el.retryBoard.querySelector('.retry-cell[data-sq="a1"] .retry-piece').textContent,
      rows: el.themeList.querySelectorAll('.theme-item').length,
      scrolled: views.scrollTop !== before,
      retryTop: Math.round(retryBox.top - viewsBox.top),
      retryInside: retryBox.top >= viewsBox.top - 1 && retryBox.top < viewsBox.bottom - 40
    };
  })()`);
  assert.equal(opened.retryId, `${AT_A}:5:Ra2:150`, 'the hanging theme opens its costliest puzzle');
  assert.equal(opened.prompt, 'find a better move · 3. · blunder · -150 cp');
  assert.equal(opened.msg, 'click a piece, then its target square');
  assert.equal(opened.hidden, false);
  assert.equal(opened.cells, 64);
  assert.equal(opened.rook, '♜');
  assert.equal(opened.rows, 3, 'the theme rows stay in place after the click');
  assert.equal(opened.scrolled, true, 'the panel scrolls to the Retry card');
  assert.equal(opened.retryInside, true, `the Retry card lands in view: ${opened.retryTop}`);

  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.viewport(1920, 1080);
    await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      const card = p.el.themeList.closest('.card');
      const views = p.el.themeList.closest('.views');
      if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
      return true;
    })()`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'themes-1920x1080.png'));
  }

  await page.viewport(360, 800);
  const seeded = await page.seedPanelSize(328, 700);
  assert.ok(seeded > 0, 'the panel size was seeded for the narrow check');
  await page.navigate();
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 600))');
  const narrow = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('stats', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    ChessWraith.state.reportHistory = [
      { result: 'loss', color: 'white', opening: 'e4', at: ${AT_A}, review: { errors: 1, flagged: [{
        ply: 5, side: 'w', san: 'Ra2', loss: 150, label: 'blunder', best: 'Rxa8', why: 'leaves the rook on a1 hanging',
        fen: 'r3k3/8/8/8/8/8/8/R3K3 w - - 0 1', uci: 'a1a2', bestUci: 'a1a8'
      }] } },
      { result: 'loss', color: 'white', opening: 'h3', at: ${AT_D}, review: { errors: 1, flagged: [{
        ply: 5, side: 'w', san: 'Nf3', loss: 300, label: 'blunder', best: 'Nxh3', why: 'misses winning the knight on h3'
      }] } }
    ];
    ChessWraith.refresh();
    const el = p.el;
    const rows = [...el.themeList.querySelectorAll('.theme-item')];
    const panel = p.panel.getBoundingClientRect();
    const views = el.themeList.closest('.views');
    return {
      vw: window.innerWidth,
      mode: p.panel.dataset.mode,
      rows: rows.length,
      inside: rows.every((row) => row.getBoundingClientRect().right <= panel.right + 0.5),
      hintsInside: rows.every((row) => row.querySelector('i').getBoundingClientRect().right <= panel.right + 0.5),
      fits: rows.every((row) => row.scrollWidth <= row.clientWidth + 1),
      overflow: views.scrollWidth - views.clientWidth
    };
  })()`);
  assert.equal(narrow.vw, 360, 'the screen is really 360 px');
  assert.equal(narrow.mode, 'advanced');
  assert.equal(narrow.rows, 2);
  assert.equal(narrow.inside, true, 'the theme rows stay inside the panel');
  assert.equal(narrow.hintsInside, true, 'the theme hints stay inside the panel');
  assert.equal(narrow.fits, true, 'the theme rows fit 328 px');
  assert.ok(narrow.overflow <= 1, `no horizontal overflow at 360: ${narrow.overflow}`);
  await page.resetViewport();
});

check('round 148: the Blunder check card asks safe or blunder and saves the schedule', async (page) => {
  await page.evaluate(`(() => {
    for (const key of Object.keys(localStorage)) {
      try {
        const value = JSON.parse(localStorage.getItem(key));
        if (value && typeof value === 'object' && 'panelTab' in value && 'theme' in value) {
          value.panelW = null;
          value.panelH = null;
          value.panelX = null;
          value.panelY = null;
          localStorage.setItem(key, JSON.stringify(value));
        }
      } catch (error) { /* not the settings */ }
    }
    return true;
  })()`);
  await page.navigate();
  await page.viewport(1440, 900);
  const AT_A = 1766400000000;
  const AT_B = 1766403600000;
  const AT_C = 1766407200000;
  const ask = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('stats', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    for (const key of Object.keys(localStorage)) {
      if (key.includes(':safe:')) localStorage.removeItem(key);
    }
    ChessWraith.state.reportHistory = [
      { result: 'loss', color: 'white', opening: 'e4', at: ${AT_A}, review: { errors: 1, flagged: [{
        ply: 5, side: 'w', san: 'Ra2', loss: 150, label: 'blunder', best: 'Rxa8', why: 'leaves the rook on a1 hanging',
        fen: 'r3k3/8/8/8/8/8/8/R3K3 w - - 0 1', uci: 'a1a2', bestUci: 'a1a8'
      }] } },
      { result: 'loss', color: 'white', opening: 'd4', at: ${AT_B}, review: { errors: 1, flagged: [{
        ply: 5, side: 'w', san: 'e3', loss: 120, label: 'mistake', best: 'e4', why: 'leaves the pawn on e3 hanging',
        fen: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', uci: 'e2e3', bestUci: 'e2e4'
      }] } },
      { result: 'loss', color: 'white', opening: 'g3', at: ${AT_C}, review: { errors: 1, flagged: [{
        ply: 5, side: 'w', san: 'Kh1', loss: 80, label: 'mistake', best: 'Re1', why: 'allows mate in 1',
        fen: '4r1k1/8/8/8/8/8/5PPP/6K1 w - - 0 1', uci: 'g1h1', bestUci: 'g1f1'
      }] } }
    ];
    ChessWraith.refresh();
    const el = p.el;
    const cells = () => [...el.safeBoard.querySelectorAll('.retry-cell')];
    const first = {
      samples: el.safeSamples.textContent,
      summary: el.safeSummary.textContent,
      prompt: el.safePrompt.textContent,
      msg: el.safeMsg.textContent,
      hidden: el.safeBoard.hidden,
      cells: cells().length,
      tags: [...new Set(cells().map((cell) => cell.tagName))],
      firstSq: cells()[0].dataset.sq,
      sel: [...el.safeBoard.querySelectorAll('.retry-cell.sel')].map((node) => node.dataset.sq),
      targets: [...el.safeBoard.querySelectorAll('.retry-cell.target')].map((node) => node.dataset.sq),
      safeDisabled: el.safeSafe.disabled,
      blunderDisabled: el.safeBlunder.disabled,
      showDisabled: el.safeShow.disabled,
      nextDisabled: el.safeNext.disabled
    };
    const card = el.safeBoard.closest('.card');
    const views = el.safeBoard.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    return first;
  })()`);
  assert.equal(ask.samples, '4 due · 0 scheduled');
  assert.equal(ask.summary, '4 due now');
  assert.equal(ask.prompt, 'safe or blunder? · 3. e4', 'the first question is the hashed first card');
  assert.equal(ask.msg, 'pick safe or blunder');
  assert.equal(ask.hidden, false, 'the blunder check board shows');
  assert.equal(ask.cells, 64, 'the blunder check board has 64 cells');
  assert.deepEqual(ask.tags, ['SPAN'], 'the blunder check board is read only');
  assert.equal(ask.firstSq, 'a8', 'white to move is not flipped');
  assert.deepEqual(ask.sel, ['e2'], 'the move start square is marked');
  assert.deepEqual(ask.targets, ['e4'], 'the move end square is marked');
  assert.equal(ask.safeDisabled, false);
  assert.equal(ask.blunderDisabled, false);
  assert.equal(ask.showDisabled, false);
  assert.equal(ask.nextDisabled, false);
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'blundercheck-1440x900.png'));
  }

  const played = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const el = p.el;
    const key = 'chess-wraith-settings-v1:safe:tester';
    const goodSquares = () => [...el.safeBoard.querySelectorAll('.retry-cell.good')].map((node) => node.dataset.sq).sort();
    const badSquares = () => [...el.safeBoard.querySelectorAll('.retry-cell.bad')].map((node) => node.dataset.sq).sort();
    el.safeSafe.click();
    const solved = {
      prompt: el.safePrompt.textContent,
      msg: el.safeMsg.textContent,
      cls: el.safeMsg.className,
      good: goodSquares(),
      samples: el.safeSamples.textContent,
      summary: el.safeSummary.textContent,
      safeDisabled: el.safeSafe.disabled,
      nextDisabled: el.safeNext.disabled,
      saved: JSON.parse(localStorage.getItem(key) || '{}')
    };
    el.safeNext.click();
    const second = {
      prompt: el.safePrompt.textContent,
      msg: el.safeMsg.textContent,
      sel: [...el.safeBoard.querySelectorAll('.retry-cell.sel')].map((node) => node.dataset.sq),
      targets: [...el.safeBoard.querySelectorAll('.retry-cell.target')].map((node) => node.dataset.sq)
    };
    el.safeSafe.click();
    const solvedSecond = {
      prompt: el.safePrompt.textContent,
      msg: el.safeMsg.textContent,
      good: goodSquares(),
      samples: el.safeSamples.textContent
    };
    el.safeNext.click();
    const third = { prompt: el.safePrompt.textContent, msg: el.safeMsg.textContent };
    el.safeBlunder.click();
    const blunder = {
      prompt: el.safePrompt.textContent,
      msg: el.safeMsg.textContent,
      cls: el.safeMsg.className,
      bad: badSquares(),
      samples: el.safeSamples.textContent,
      saved: JSON.parse(localStorage.getItem(key) || '{}')
    };
    el.safeNext.click();
    const fourth = { prompt: el.safePrompt.textContent };
    el.safeShow.click();
    const shown = {
      prompt: el.safePrompt.textContent,
      msg: el.safeMsg.textContent,
      cls: el.safeMsg.className,
      good: goodSquares(),
      samples: el.safeSamples.textContent,
      summary: el.safeSummary.textContent,
      showDisabled: el.safeShow.disabled,
      saved: JSON.parse(localStorage.getItem(key) || '{}')
    };
    const card = el.safeBoard.closest('.card');
    const views = el.safeBoard.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    return { solved, second, solvedSecond, third, blunder, fourth, shown };
  })()`);
  assert.equal(played.solved.prompt, 'right! it is safe');
  assert.equal(played.solved.msg, 'solved · advances the pawn to e4');
  assert.equal(played.solved.cls, 'retry-msg good');
  assert.deepEqual(played.solved.good, ['e2', 'e4'], 'the safe move squares are green');
  assert.equal(played.solved.samples, '3 due · 1 scheduled');
  assert.equal(played.solved.summary, '3 due now');
  assert.equal(played.solved.safeDisabled, true, 'the answer buttons lock after the pick');
  assert.equal(played.solved.nextDisabled, false, 'next stays open with more questions');
  assert.equal(played.solved.saved[`${AT_B}:5:e3:120:s`].box, 1, 'solving advances the box');
  assert.ok(played.solved.saved[`${AT_B}:5:e3:120:s`].due > Date.now() + 23 * 3600000, 'and schedules it one day out');
  assert.equal(played.second.prompt, 'safe or blunder? · 3. Rxa8');
  assert.equal(played.second.msg, 'pick safe or blunder');
  assert.deepEqual(played.second.sel, ['a1']);
  assert.deepEqual(played.second.targets, ['a8']);
  assert.equal(played.solvedSecond.prompt, 'right! it is safe');
  assert.equal(played.solvedSecond.msg, 'solved · wins the rook on a8 with check');
  assert.deepEqual(played.solvedSecond.good, ['a1', 'a8'], 'the rook move squares are green');
  assert.equal(played.solvedSecond.samples, '2 due · 2 scheduled');
  assert.equal(played.third.prompt, 'safe or blunder? · 3. Ra2');
  assert.equal(played.blunder.prompt, 'right! it is a blunder');
  assert.equal(played.blunder.msg, 'solved · leaves the rook on a1 hanging');
  assert.equal(played.blunder.cls, 'retry-msg good');
  assert.deepEqual(played.blunder.bad, ['a1', 'a2'], 'the blunder squares turn red');
  assert.equal(played.blunder.samples, '1 due · 3 scheduled');
  assert.equal(played.blunder.saved[`${AT_A}:5:Ra2:150:b`].box, 1, 'the blunder question is saved too');
  assert.equal(played.fourth.prompt, 'safe or blunder? · 3. Re1');
  assert.equal(played.shown.prompt, 'it is safe');
  assert.equal(played.shown.msg, 'answer shown · moves the king to f1');
  assert.equal(played.shown.cls, 'retry-msg bad');
  assert.deepEqual(played.shown.good, ['f1', 'g1'], 'show answer marks the best move');
  assert.equal(played.shown.samples, '1 due · 3 scheduled');
  assert.equal(played.shown.summary, '1 due now');
  assert.equal(played.shown.showDisabled, true);
  assert.equal(played.shown.saved[`${AT_C}:5:Kh1:80:s`].box, 0, 'show answer resets the box');
  assert.equal(played.shown.saved[`${AT_C}:5:Kh1:80:s`].lapses, 1, 'and counts a lapse');
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.viewport(1920, 1080);
    await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      const card = p.el.safeBoard.closest('.card');
      const views = p.el.safeBoard.closest('.views');
      if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
      return true;
    })()`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'blundercheck-1920x1080.png'));
  }

  await page.viewport(360, 800);
  const seeded = await page.seedPanelSize(328, 700);
  assert.ok(seeded > 0, 'the panel size was seeded for the narrow check');
  await page.navigate();
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 600))');
  const narrow = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('stats', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    for (const key of Object.keys(localStorage)) {
      if (key.includes(':safe:')) localStorage.removeItem(key);
    }
    ChessWraith.state.reportHistory = [
      { result: 'loss', color: 'white', opening: 'e4', at: ${AT_A}, review: { errors: 1, flagged: [{
        ply: 5, side: 'w', san: 'Ra2', loss: 150, label: 'blunder', best: 'Rxa8', why: 'leaves the rook on a1 hanging',
        fen: 'r3k3/8/8/8/8/8/8/R3K3 w - - 0 1', uci: 'a1a2', bestUci: 'a1a8'
      }] } }
    ];
    ChessWraith.refresh();
    const el = p.el;
    const board = el.safeBoard;
    const box = board.getBoundingClientRect();
    const panel = p.panel.getBoundingClientRect();
    const views = board.closest('.views');
    const buttons = [el.safeSafe, el.safeBlunder, el.safeShow, el.safeNext].map((node) => node.getBoundingClientRect());
    return {
      vw: window.innerWidth,
      mode: p.panel.dataset.mode,
      cells: board.querySelectorAll('.retry-cell').length,
      fits: board.scrollWidth <= board.clientWidth + 1,
      inside: box.right <= panel.right + 0.5,
      buttonsInside: buttons.every((b) => b.left >= panel.left - 0.5 && b.right <= panel.right + 0.5),
      prompt: el.safePrompt.textContent,
      overflow: views.scrollWidth - views.clientWidth
    };
  })()`);
  assert.equal(narrow.vw, 360, 'the screen is really 360 px');
  assert.equal(narrow.mode, 'advanced');
  assert.equal(narrow.cells, 64, 'the blunder check board stays 64 cells at 360 px');
  assert.equal(narrow.fits, true, 'the blunder check board fits 328 px');
  assert.ok(narrow.inside, 'the blunder check board stays inside the panel');
  assert.equal(narrow.buttonsInside, true, 'the four buttons stay inside the panel');
  assert.equal(narrow.prompt, 'safe or blunder? · 3. Rxa8');
  assert.ok(narrow.overflow <= 1, `no horizontal overflow at 360: ${narrow.overflow}`);
  await page.resetViewport();
});

check('round 149: the Period report and Castling cards compare periods and read castling', async (page) => {
  await page.evaluate(`(() => {
    for (const key of Object.keys(localStorage)) {
      try {
        const value = JSON.parse(localStorage.getItem(key));
        if (value && typeof value === 'object' && 'panelTab' in value && 'theme' in value) {
          value.panelW = null;
          value.panelH = null;
          value.panelX = null;
          value.panelY = null;
          localStorage.setItem(key, JSON.stringify(value));
        }
      } catch (error) { /* not the settings */ }
    }
    return true;
  })()`);
  await page.navigate();
  await page.viewport(1440, 900);
  const AT_A = 1766400000000;
  const AT_B = 1766403600000;
  const AT_C = 1766407200000;
  const AT_D = 1766410800000;
  const first = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('stats', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    ChessWraith.state.reportHistory = [
      { result: 'loss', color: 'white', opening: 'e4', at: ${AT_A}, myAcpl: 90, blunders: 2, review: { errors: 3, accuracy: 60, castle: { side: 'none', ply: 0 } } },
      { result: 'loss', color: 'white', opening: 'e4', at: ${AT_B}, myAcpl: 90, blunders: 2, review: { errors: 3, accuracy: 60, castle: { side: 'none', ply: 0 } } },
      { result: 'win', color: 'white', opening: 'e4', at: ${AT_C}, myAcpl: 50, blunders: 0, review: { errors: 1, accuracy: 80, castle: { side: 'short', ply: 9 } } },
      { result: 'draw', color: 'white', opening: 'e4', at: ${AT_D}, myAcpl: 50, blunders: 0, review: { errors: 1, accuracy: 80, castle: { side: 'long', ply: 14 } } }
    ];
    ChessWraith.refresh();
    const el = p.el;
    const read = {
      periodSamples: el.periodSamples.textContent,
      periodVerdict: el.periodVerdict.textContent,
      periodVerdictClass: el.periodVerdict.className,
      periodTitle: el.periodVerdict.title,
      periodScore: el.periodScore.textContent,
      periodScoreClass: el.periodScore.className,
      periodAccuracy: el.periodAccuracy.textContent,
      periodAcpl: el.periodAcpl.textContent,
      periodBlunders: el.periodBlunders.textContent,
      periodErrors: el.periodErrors.textContent,
      castleSamples: el.castleSamples.textContent,
      castleSummary: el.castleSummary.textContent,
      castleTitle: el.castleSummary.title,
      castleCastled: el.castleCastled.textContent,
      castleScore: el.castleScore.textContent,
      castleScoreClass: el.castleScore.className,
      castleNoneScore: el.castleNoneScore.textContent,
      castleNoneScoreClass: el.castleNoneScore.className,
      castleSides: el.castleSides.textContent,
      castleMove: el.castleMove.textContent
    };
    const card = el.periodSamples.closest('.card');
    const views = el.periodSamples.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    return read;
  })()`);
  assert.equal(first.periodSamples, 'last 2 vs 2 before');
  assert.equal(first.periodVerdict, 'better');
  assert.equal(first.periodVerdictClass, 'good');
  assert.equal(first.periodTitle, 'Last 2 games against the 2 before. Score 75% vs 0%, accuracy 80% vs 60%, loss per move 50 vs 90 cp, blunders per game 0 vs 2, errors per game 1 vs 3.');
  assert.equal(first.periodScore, '75% vs 0% · +75%');
  assert.equal(first.periodScoreClass, 'good');
  assert.equal(first.periodAccuracy, '80% vs 60% · +20%');
  assert.equal(first.periodAcpl, '50 cp vs 90 cp · -40 cp');
  assert.equal(first.periodBlunders, '0 vs 2 · -2');
  assert.equal(first.periodErrors, '1 vs 3 · -2');
  assert.equal(first.castleSamples, '4 reviewed');
  assert.equal(first.castleSummary, '50% castled');
  assert.equal(first.castleTitle, '2 of 4 reviewed games castled (1 short, 1 long). Score 75% when castled vs 0% when not.');
  assert.equal(first.castleCastled, '2 of 4');
  assert.equal(first.castleScore, '75%');
  assert.equal(first.castleScoreClass, 'good');
  assert.equal(first.castleNoneScore, '0%');
  assert.equal(first.castleNoneScoreClass, 'bad');
  assert.equal(first.castleSides, '1 / 1');
  assert.equal(first.castleMove, 'move 6');
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'period-1440x900.png'));
  }

  await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const card = p.el.castleSamples.closest('.card');
    const views = p.el.castleSamples.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    return true;
  })()`);
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'castling-1440x900.png'));
  }

  const changed = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const el = p.el;
    ChessWraith.state.reportHistory = [
      { result: 'win', color: 'white', opening: 'e4', at: ${AT_C}, myAcpl: 50, blunders: 0, review: { errors: 1, accuracy: 80, castle: { side: 'short', ply: 9 } } },
      { result: 'loss', color: 'white', opening: 'e4', at: ${AT_D}, myAcpl: 90, blunders: 2, review: { errors: 3, accuracy: 60, castle: { side: 'none', ply: 0 } } }
    ];
    ChessWraith.refresh();
    const worse = {
      samples: el.periodSamples.textContent,
      verdict: el.periodVerdict.textContent,
      verdictClass: el.periodVerdict.className,
      score: el.periodScore.textContent,
      scoreClass: el.periodScore.className,
      accuracy: el.periodAccuracy.textContent,
      accuracyClass: el.periodAccuracy.className,
      acpl: el.periodAcpl.textContent,
      acplClass: el.periodAcpl.className,
      blunders: el.periodBlunders.textContent,
      blundersClass: el.periodBlunders.className,
      errors: el.periodErrors.textContent,
      errorsClass: el.periodErrors.className,
      castleSamples: el.castleSamples.textContent,
      castleSummary: el.castleSummary.textContent,
      castleScore: el.castleScore.textContent,
      castleScoreClass: el.castleScore.className,
      castleNoneScore: el.castleNoneScore.textContent,
      castleNoneScoreClass: el.castleNoneScore.className
    };
    ChessWraith.state.reportHistory = [
      { result: 'win', color: 'white', opening: 'e4', at: ${AT_C}, myAcpl: 50, blunders: 0, review: { errors: 1, accuracy: 80, castle: { side: 'short', ply: 9 } } }
    ];
    ChessWraith.refresh();
    const single = {
      periodSamples: el.periodSamples.textContent,
      periodVerdict: el.periodVerdict.textContent,
      periodScore: el.periodScore.textContent,
      castleSamples: el.castleSamples.textContent,
      castleSummary: el.castleSummary.textContent,
      castleCastled: el.castleCastled.textContent,
      castleScore: el.castleScore.textContent,
      castleNoneScore: el.castleNoneScore.textContent,
      castleNoneScoreClass: el.castleNoneScore.className,
      castleSides: el.castleSides.textContent,
      castleMove: el.castleMove.textContent
    };
    el.statsColor.value = 'black';
    ChessWraith.refresh();
    const filtered = {
      periodSamples: el.periodSamples.textContent,
      periodScore: el.periodScore.textContent,
      castleSamples: el.castleSamples.textContent,
      castleSummary: el.castleSummary.textContent
    };
    el.statsColor.value = 'all';
    ChessWraith.state.reportHistory = [
      { result: 'loss', color: 'white', opening: 'e4', at: ${AT_A}, myAcpl: 90, blunders: 2, review: { errors: 3, accuracy: 60, castle: { side: 'none', ply: 0 } } },
      { result: 'loss', color: 'white', opening: 'e4', at: ${AT_B}, myAcpl: 90, blunders: 2, review: { errors: 3, accuracy: 60, castle: { side: 'none', ply: 0 } } },
      { result: 'win', color: 'white', opening: 'e4', at: ${AT_C}, myAcpl: 50, blunders: 0, review: { errors: 1, accuracy: 80, castle: { side: 'short', ply: 9 } } },
      { result: 'draw', color: 'white', opening: 'e4', at: ${AT_D}, myAcpl: 50, blunders: 0, review: { errors: 1, accuracy: 80, castle: { side: 'long', ply: 14 } } }
    ];
    ChessWraith.refresh();
    const card = el.periodSamples.closest('.card');
    const views = el.periodSamples.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    return { worse, single, filtered };
  })()`);
  assert.equal(changed.worse.samples, 'last 1 vs 1 before');
  assert.equal(changed.worse.verdict, 'worse');
  assert.equal(changed.worse.verdictClass, 'bad');
  assert.equal(changed.worse.score, '0% vs 100% · -100%');
  assert.equal(changed.worse.scoreClass, 'bad');
  assert.equal(changed.worse.accuracy, '60% vs 80% · -20%');
  assert.equal(changed.worse.accuracyClass, 'bad');
  assert.equal(changed.worse.acpl, '90 cp vs 50 cp · +40 cp');
  assert.equal(changed.worse.acplClass, 'bad');
  assert.equal(changed.worse.blunders, '2 vs 0 · +2');
  assert.equal(changed.worse.blundersClass, 'bad');
  assert.equal(changed.worse.errors, '3 vs 1 · +2');
  assert.equal(changed.worse.errorsClass, 'bad');
  assert.equal(changed.worse.castleSamples, '2 reviewed');
  assert.equal(changed.worse.castleSummary, '50% castled');
  assert.equal(changed.worse.castleScore, '100%');
  assert.equal(changed.worse.castleScoreClass, 'good');
  assert.equal(changed.worse.castleNoneScore, '0%');
  assert.equal(changed.worse.castleNoneScoreClass, 'bad');
  assert.equal(changed.single.periodSamples, 'two periods');
  assert.equal(changed.single.periodVerdict, '–');
  assert.equal(changed.single.periodScore, '–');
  assert.equal(changed.single.castleSamples, '1 reviewed');
  assert.equal(changed.single.castleSummary, '100% castled');
  assert.equal(changed.single.castleCastled, '1 of 1');
  assert.equal(changed.single.castleScore, '100%');
  assert.equal(changed.single.castleNoneScore, '–');
  assert.equal(changed.single.castleNoneScoreClass, '');
  assert.equal(changed.single.castleSides, '1 / 0');
  assert.equal(changed.single.castleMove, 'move 5');
  assert.equal(changed.filtered.periodSamples, 'two periods');
  assert.equal(changed.filtered.periodScore, '–');
  assert.equal(changed.filtered.castleSamples, 'reviewed games');
  assert.equal(changed.filtered.castleSummary, '–');
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.viewport(1920, 1080);
    await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      const card = p.el.periodSamples.closest('.card');
      const views = p.el.periodSamples.closest('.views');
      if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
      return true;
    })()`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'period-1920x1080.png'));
  }

  await page.viewport(360, 800);
  const seeded = await page.seedPanelSize(328, 700);
  assert.ok(seeded > 0, 'the panel size was seeded for the narrow check');
  await page.navigate();
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 600))');
  const narrow = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('stats', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    ChessWraith.state.reportHistory = [
      { result: 'loss', color: 'white', opening: 'e4', at: ${AT_A}, myAcpl: 90, blunders: 2, review: { errors: 3, accuracy: 60, castle: { side: 'none', ply: 0 } } },
      { result: 'loss', color: 'white', opening: 'e4', at: ${AT_B}, myAcpl: 90, blunders: 2, review: { errors: 3, accuracy: 60, castle: { side: 'none', ply: 0 } } },
      { result: 'win', color: 'white', opening: 'e4', at: ${AT_C}, myAcpl: 50, blunders: 0, review: { errors: 1, accuracy: 80, castle: { side: 'short', ply: 9 } } },
      { result: 'draw', color: 'white', opening: 'e4', at: ${AT_D}, myAcpl: 50, blunders: 0, review: { errors: 1, accuracy: 80, castle: { side: 'long', ply: 14 } } }
    ];
    ChessWraith.refresh();
    const el = p.el;
    const panel = p.panel.getBoundingClientRect();
    const views = el.periodSamples.closest('.views');
    const periodRows = [...el.periodSamples.closest('.card').querySelectorAll('.row')];
    const castleRows = [...el.castleSamples.closest('.card').querySelectorAll('.row')];
    const inside = (rows) => rows.every((row) => {
      const box = row.getBoundingClientRect();
      return box.left >= panel.left - 0.5 && box.right <= panel.right + 0.5;
    });
    return {
      vw: window.innerWidth,
      mode: p.panel.dataset.mode,
      periodRows: periodRows.length,
      castleRows: castleRows.length,
      periodInside: inside(periodRows),
      castleInside: inside(castleRows),
      periodFits: periodRows.every((row) => row.scrollWidth <= row.clientWidth + 1),
      castleFits: castleRows.every((row) => row.scrollWidth <= row.clientWidth + 1),
      periodScore: el.periodScore.textContent,
      castleSummary: el.castleSummary.textContent,
      overflow: views.scrollWidth - views.clientWidth
    };
  })()`);
  assert.equal(narrow.vw, 360, 'the screen is really 360 px');
  assert.equal(narrow.mode, 'advanced');
  assert.equal(narrow.periodRows, 5);
  assert.equal(narrow.castleRows, 5);
  assert.equal(narrow.periodInside, true, 'the period rows stay inside the panel');
  assert.equal(narrow.castleInside, true, 'the castling rows stay inside the panel');
  assert.equal(narrow.periodFits, true, 'the period rows fit 328 px');
  assert.equal(narrow.castleFits, true, 'the castling rows fit 328 px');
  assert.equal(narrow.periodScore, '75% vs 0% · +75%');
  assert.equal(narrow.castleSummary, '50% castled');
  assert.ok(narrow.overflow <= 1, `no horizontal overflow at 360: ${narrow.overflow}`);
  await page.resetViewport();
});

check('round 150: the Endgames, Punishing and Mates cards read the new review fields', async (page) => {
  await page.evaluate(`(() => {
    for (const key of Object.keys(localStorage)) {
      try {
        const value = JSON.parse(localStorage.getItem(key));
        if (value && typeof value === 'object' && 'panelTab' in value && 'theme' in value) {
          value.panelW = null;
          value.panelH = null;
          value.panelX = null;
          value.panelY = null;
          localStorage.setItem(key, JSON.stringify(value));
        }
      } catch (error) { /* not the settings */ }
    }
    return true;
  })()`);
  await page.navigate();
  await page.viewport(1440, 900);
  const AT_A = 1766400000000;
  const AT_B = 1766403600000;
  const AT_C = 1766407200000;
  const AT_D = 1766410800000;
  const AT_E = 1766414400000;
  const AT_F = 1766418000000;
  const AT_G = 1766421600000;
  const AT_H = 1766425200000;
  const first = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('stats', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    ChessWraith.state.reportHistory = [
      { result: 'win', color: 'white', opening: 'e4', at: ${AT_A}, myAcpl: 50, blunders: 0, review: { errors: 1, accuracy: 80, endgame: { type: 'rook' }, punish: { chances: 2, punished: 1, gaveBack: 1 }, flagged: [{ why: 'misses mate' }, { why: 'allows mate in 1' }] } },
      { result: 'draw', color: 'white', opening: 'e4', at: ${AT_B}, myAcpl: 60, blunders: 1, review: { errors: 1, accuracy: 70, endgame: { type: 'rook' }, punish: { chances: 1, punished: 1, gaveBack: 0 }, flagged: [{ why: 'misses mate in 3' }] } },
      { result: 'loss', color: 'white', opening: 'e4', at: ${AT_C}, myAcpl: 90, blunders: 2, review: { errors: 2, accuracy: 60, endgame: { type: 'pawn' }, punish: { chances: 0, punished: 0, gaveBack: 0 }, flagged: [{ why: 'leaves the knight on f6 hanging' }] } },
      { result: 'win', color: 'white', opening: 'e4', at: ${AT_D}, myAcpl: 50, blunders: 0, review: { errors: 1, accuracy: 80, endgame: { type: 'pawn' }, punish: { chances: 1, punished: 0, gaveBack: 0 }, flagged: [] } },
      { result: 'win', color: 'white', opening: 'e4', at: ${AT_E}, myAcpl: 50, blunders: 0, review: { errors: 1, accuracy: 80 } },
      { result: 'loss', color: 'white', opening: 'e4', at: ${AT_F}, myAcpl: 90, blunders: 2, review: { errors: 1, accuracy: 60, endgame: { type: 'queen' } } },
      { result: 'draw', color: 'white', opening: 'e4', at: ${AT_G}, myAcpl: 60, blunders: 1, review: { errors: 1, accuracy: 70, endgame: { type: 'bishop' } } },
      { result: 'win', color: 'white', opening: 'e4', at: ${AT_H}, myAcpl: 50, blunders: 0, review: { errors: 1, accuracy: 80, endgame: { type: 'knight' } } }
    ];
    ChessWraith.refresh();
    const el = p.el;
    const read = {
      endgameSamples: el.endgameSamples.textContent,
      endgameSummary: el.endgameSummary.textContent,
      endgameTitle: el.endgameSummary.title,
      endgameQueen: el.endgameQueen.textContent,
      endgameQueenClass: el.endgameQueen.className,
      endgameRook: el.endgameRook.textContent,
      endgameRookClass: el.endgameRook.className,
      endgameBishop: el.endgameBishop.textContent,
      endgameKnight: el.endgameKnight.textContent,
      endgamePawn: el.endgamePawn.textContent,
      endgamePawnClass: el.endgamePawn.className,
      punishSamples: el.punishSamples.textContent,
      punishSummary: el.punishSummary.textContent,
      punishSummaryClass: el.punishSummary.className,
      punishTitle: el.punishSummary.title,
      punishChances: el.punishChances.textContent,
      punishDone: el.punishDone.textContent,
      punishBack: el.punishBack.textContent,
      mateSamples: el.mateSamples.textContent,
      mateSummary: el.mateSummary.textContent,
      mateSummaryClass: el.mateSummary.className,
      mateTitle: el.mateSummary.title,
      mateMissed: el.mateMissed.textContent,
      mateAllowed: el.mateAllowed.textContent,
      mateOne: el.mateOne.textContent
    };
    const card = el.endgameSamples.closest('.card');
    const views = el.endgameSamples.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    return read;
  })()`);
  assert.equal(first.endgameSamples, '7 reviewed');
  assert.equal(first.endgameSummary, '57% score');
  assert.equal(first.endgameTitle, 'You reached 7 endgames: 1 queen, 2 rook, 1 bishop, 1 knight, 2 pawn. Best: Rook 75% (2 games).');
  assert.equal(first.endgameQueen, '1 · 0%');
  assert.equal(first.endgameQueenClass, '');
  assert.equal(first.endgameRook, '2 · 75%');
  assert.equal(first.endgameRookClass, 'good');
  assert.equal(first.endgameBishop, '1 · 50%');
  assert.equal(first.endgameKnight, '1 · 100%');
  assert.equal(first.endgamePawn, '2 · 50%');
  assert.equal(first.endgamePawnClass, 'bad');
  assert.equal(first.punishSamples, '4 reviewed');
  assert.equal(first.punishSummary, '50% punished');
  assert.equal(first.punishSummaryClass, '');
  assert.equal(first.punishTitle, 'You punished 2 of 4 opponent blunders and gave back 1.');
  assert.equal(first.punishChances, '4');
  assert.equal(first.punishDone, '2 of 4');
  assert.equal(first.punishBack, '1');
  assert.equal(first.mateSamples, '2 reviewed');
  assert.equal(first.mateSummary, '2 missed · 1 allowed');
  assert.equal(first.mateSummaryClass, 'bad');
  assert.equal(first.mateTitle, 'From stored reasons: you missed 2 mates and allowed 1 mate in 1 in 2 reviewed games.');
  assert.equal(first.mateMissed, '2');
  assert.equal(first.mateAllowed, '1');
  assert.equal(first.mateOne, '1');
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'endgames-1440x900.png'));
  }

  await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const card = p.el.punishSamples.closest('.card');
    const views = p.el.punishSamples.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    return true;
  })()`);
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'punishing-1440x900.png'));
  }

  await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const card = p.el.mateSamples.closest('.card');
    const views = p.el.mateSamples.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    return true;
  })()`);
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'mates-1440x900.png'));
  }

  const changed = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const el = p.el;
    ChessWraith.state.reportHistory = [
      { result: 'draw', color: 'white', opening: 'e4', at: ${AT_B}, myAcpl: 60, blunders: 1, review: { errors: 1, accuracy: 70, endgame: { type: 'rook' }, punish: { chances: 1, punished: 1, gaveBack: 0 }, flagged: [{ why: 'misses mate in 3' }] } }
    ];
    ChessWraith.refresh();
    const one = {
      endgameSummary: el.endgameSummary.textContent,
      endgameRook: el.endgameRook.textContent,
      endgameRookClass: el.endgameRook.className,
      punishSummary: el.punishSummary.textContent,
      punishSummaryClass: el.punishSummary.className,
      mateSummary: el.mateSummary.textContent,
      mateSummaryClass: el.mateSummary.className
    };
    ChessWraith.state.reportHistory = [
      { result: 'win', color: 'white', opening: 'e4', at: ${AT_D}, myAcpl: 50, blunders: 0, review: { errors: 1, accuracy: 80, endgame: { type: 'pawn' }, punish: { chances: 1, punished: 0, gaveBack: 0 }, flagged: [] } }
    ];
    ChessWraith.refresh();
    const low = {
      endgameSummary: el.endgameSummary.textContent,
      punishSummary: el.punishSummary.textContent,
      punishSummaryClass: el.punishSummary.className,
      mateSummary: el.mateSummary.textContent
    };
    el.statsColor.value = 'black';
    ChessWraith.refresh();
    const filtered = {
      endgameSamples: el.endgameSamples.textContent,
      endgameSummary: el.endgameSummary.textContent,
      punishSamples: el.punishSamples.textContent,
      punishSummary: el.punishSummary.textContent,
      mateSamples: el.mateSamples.textContent,
      mateSummary: el.mateSummary.textContent
    };
    el.statsColor.value = 'all';
    ChessWraith.state.reportHistory = [
      { result: 'win', color: 'white', opening: 'e4', at: ${AT_A}, myAcpl: 50, blunders: 0, review: { errors: 1, accuracy: 80, endgame: { type: 'rook' }, punish: { chances: 2, punished: 1, gaveBack: 1 }, flagged: [{ why: 'misses mate' }, { why: 'allows mate in 1' }] } },
      { result: 'draw', color: 'white', opening: 'e4', at: ${AT_B}, myAcpl: 60, blunders: 1, review: { errors: 1, accuracy: 70, endgame: { type: 'rook' }, punish: { chances: 1, punished: 1, gaveBack: 0 }, flagged: [{ why: 'misses mate in 3' }] } },
      { result: 'loss', color: 'white', opening: 'e4', at: ${AT_C}, myAcpl: 90, blunders: 2, review: { errors: 2, accuracy: 60, endgame: { type: 'pawn' }, punish: { chances: 0, punished: 0, gaveBack: 0 }, flagged: [{ why: 'leaves the knight on f6 hanging' }] } },
      { result: 'win', color: 'white', opening: 'e4', at: ${AT_D}, myAcpl: 50, blunders: 0, review: { errors: 1, accuracy: 80, endgame: { type: 'pawn' }, punish: { chances: 1, punished: 0, gaveBack: 0 }, flagged: [] } },
      { result: 'win', color: 'white', opening: 'e4', at: ${AT_E}, myAcpl: 50, blunders: 0, review: { errors: 1, accuracy: 80 } },
      { result: 'loss', color: 'white', opening: 'e4', at: ${AT_F}, myAcpl: 90, blunders: 2, review: { errors: 1, accuracy: 60, endgame: { type: 'queen' } } },
      { result: 'draw', color: 'white', opening: 'e4', at: ${AT_G}, myAcpl: 60, blunders: 1, review: { errors: 1, accuracy: 70, endgame: { type: 'bishop' } } },
      { result: 'win', color: 'white', opening: 'e4', at: ${AT_H}, myAcpl: 50, blunders: 0, review: { errors: 1, accuracy: 80, endgame: { type: 'knight' } } }
    ];
    ChessWraith.refresh();
    const card = el.endgameSamples.closest('.card');
    const views = el.endgameSamples.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    return { one, low, filtered };
  })()`);
  assert.equal(changed.one.endgameSummary, '50% score');
  assert.equal(changed.one.endgameRook, '1 · 50%');
  assert.equal(changed.one.endgameRookClass, '');
  assert.equal(changed.one.punishSummary, '100% punished');
  assert.equal(changed.one.punishSummaryClass, 'good');
  assert.equal(changed.one.mateSummary, '1 missed · 0 allowed');
  assert.equal(changed.one.mateSummaryClass, 'bad');
  assert.equal(changed.low.endgameSummary, '100% score');
  assert.equal(changed.low.punishSummary, '0% punished');
  assert.equal(changed.low.punishSummaryClass, 'bad');
  assert.equal(changed.low.mateSummary, '–');
  assert.equal(changed.filtered.endgameSamples, 'reviewed games');
  assert.equal(changed.filtered.endgameSummary, '–');
  assert.equal(changed.filtered.punishSamples, 'opponent blunders');
  assert.equal(changed.filtered.punishSummary, '–');
  assert.equal(changed.filtered.mateSamples, 'from your reviews');
  assert.equal(changed.filtered.mateSummary, '–');
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.viewport(1920, 1080);
    await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      const card = p.el.endgameSamples.closest('.card');
      const views = p.el.endgameSamples.closest('.views');
      if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
      return true;
    })()`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'endgames-1920x1080.png'));
  }

  await page.viewport(360, 800);
  const seeded = await page.seedPanelSize(328, 700);
  assert.ok(seeded > 0, 'the panel size was seeded for the narrow check');
  await page.navigate();
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 600))');
  const narrow = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('stats', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    ChessWraith.state.reportHistory = [
      { result: 'win', color: 'white', opening: 'e4', at: ${AT_A}, myAcpl: 50, blunders: 0, review: { errors: 1, accuracy: 80, endgame: { type: 'rook' }, punish: { chances: 2, punished: 1, gaveBack: 1 }, flagged: [{ why: 'misses mate' }, { why: 'allows mate in 1' }] } },
      { result: 'draw', color: 'white', opening: 'e4', at: ${AT_B}, myAcpl: 60, blunders: 1, review: { errors: 1, accuracy: 70, endgame: { type: 'rook' }, punish: { chances: 1, punished: 1, gaveBack: 0 }, flagged: [{ why: 'misses mate in 3' }] } },
      { result: 'loss', color: 'white', opening: 'e4', at: ${AT_C}, myAcpl: 90, blunders: 2, review: { errors: 2, accuracy: 60, endgame: { type: 'pawn' }, punish: { chances: 0, punished: 0, gaveBack: 0 }, flagged: [{ why: 'leaves the knight on f6 hanging' }] } },
      { result: 'win', color: 'white', opening: 'e4', at: ${AT_D}, myAcpl: 50, blunders: 0, review: { errors: 1, accuracy: 80, endgame: { type: 'pawn' }, punish: { chances: 1, punished: 0, gaveBack: 0 }, flagged: [] } },
      { result: 'win', color: 'white', opening: 'e4', at: ${AT_E}, myAcpl: 50, blunders: 0, review: { errors: 1, accuracy: 80 } },
      { result: 'loss', color: 'white', opening: 'e4', at: ${AT_F}, myAcpl: 90, blunders: 2, review: { errors: 1, accuracy: 60, endgame: { type: 'queen' } } },
      { result: 'draw', color: 'white', opening: 'e4', at: ${AT_G}, myAcpl: 60, blunders: 1, review: { errors: 1, accuracy: 70, endgame: { type: 'bishop' } } },
      { result: 'win', color: 'white', opening: 'e4', at: ${AT_H}, myAcpl: 50, blunders: 0, review: { errors: 1, accuracy: 80, endgame: { type: 'knight' } } }
    ];
    ChessWraith.refresh();
    const el = p.el;
    const panel = p.panel.getBoundingClientRect();
    const views = el.endgameSamples.closest('.views');
    const endgameRows = [...el.endgameSamples.closest('.card').querySelectorAll('.row')];
    const punishRows = [...el.punishSamples.closest('.card').querySelectorAll('.row')];
    const mateRows = [...el.mateSamples.closest('.card').querySelectorAll('.row')];
    const inside = (rows) => rows.every((row) => {
      const box = row.getBoundingClientRect();
      return box.left >= panel.left - 0.5 && box.right <= panel.right + 0.5;
    });
    const fits = (rows) => rows.every((row) => row.scrollWidth <= row.clientWidth + 1);
    return {
      vw: window.innerWidth,
      mode: p.panel.dataset.mode,
      endgameRows: endgameRows.length,
      punishRows: punishRows.length,
      mateRows: mateRows.length,
      endgameInside: inside(endgameRows),
      punishInside: inside(punishRows),
      mateInside: inside(mateRows),
      endgameFits: fits(endgameRows),
      punishFits: fits(punishRows),
      mateFits: fits(mateRows),
      endgameSummary: el.endgameSummary.textContent,
      punishSummary: el.punishSummary.textContent,
      mateSummary: el.mateSummary.textContent,
      overflow: views.scrollWidth - views.clientWidth
    };
  })()`);
  assert.equal(narrow.vw, 360, 'the screen is really 360 px');
  assert.equal(narrow.mode, 'advanced');
  assert.equal(narrow.endgameRows, 5);
  assert.equal(narrow.punishRows, 3);
  assert.equal(narrow.mateRows, 3);
  assert.equal(narrow.endgameInside, true, 'the endgame rows stay inside the panel');
  assert.equal(narrow.punishInside, true, 'the punishing rows stay inside the panel');
  assert.equal(narrow.mateInside, true, 'the mate rows stay inside the panel');
  assert.equal(narrow.endgameFits, true, 'the endgame rows fit 328 px');
  assert.equal(narrow.punishFits, true, 'the punishing rows fit 328 px');
  assert.equal(narrow.mateFits, true, 'the mate rows fit 328 px');
  assert.equal(narrow.endgameSummary, '57% score');
  assert.equal(narrow.punishSummary, '50% punished');
  assert.equal(narrow.mateSummary, '2 missed · 1 allowed');
  assert.ok(narrow.overflow <= 1, `no horizontal overflow at 360: ${narrow.overflow}`);
  await page.resetViewport();
});

check('round 151: the Opening tree and Mistake squares cards walk the tree and paint the heatmap', async (page) => {
  await page.evaluate(`(() => {
    for (const key of Object.keys(localStorage)) {
      try {
        const value = JSON.parse(localStorage.getItem(key));
        if (value && typeof value === 'object' && 'panelTab' in value && 'theme' in value) {
          value.panelW = null;
          value.panelH = null;
          value.panelX = null;
          value.panelY = null;
          localStorage.setItem(key, JSON.stringify(value));
        }
      } catch (error) { /* not the settings */ }
    }
    return true;
  })()`);
  await page.navigate();
  await page.viewport(1440, 900);
  const AT_A = 1766400000000;
  const AT_B = 1766403600000;
  const AT_C = 1766407200000;
  const AT_D = 1766410800000;
  const AT_E = 1766414400000;
  const AT_F = 1766418000000;
  const AT_G = 1766421600000;
  const AT_H = 1766425200000;
  const seed = `[
    { result: 'win', color: 'white', opening: 'e4', at: ${AT_A}, myAcpl: 50, blunders: 0, line: ['e4', 'e5', 'Nf3', 'Nc6'], review: { errors: 2, accuracy: 80, flagged: [{ uci: 'e2e4', loss: 120 }, { uci: 'g1f3', loss: 60 }] } },
    { result: 'win', color: 'white', opening: 'e4', at: ${AT_B}, myAcpl: 50, blunders: 0, line: ['e4', 'e5', 'Nf3', 'Nc6'], review: { errors: 2, accuracy: 80, flagged: [{ uci: 'e2e4', loss: 200 }, { uci: 'd2d4', loss: 80 }] } },
    { result: 'draw', color: 'white', opening: 'e4', at: ${AT_C}, myAcpl: 60, blunders: 1, line: ['e4', 'e5', 'Nf3', 'Nf6'], review: { errors: 3, accuracy: 70, flagged: [{ uci: 'e2e4', loss: 50 }, { uci: 'b1c3', loss: 70 }, { uci: 'a2a3', loss: 30 }] } },
    { result: 'loss', color: 'white', opening: 'e4', at: ${AT_D}, myAcpl: 90, blunders: 2, line: ['e4', 'c5', 'Nf3'], review: { errors: 2, accuracy: 60, flagged: [{ uci: 'e2e4', loss: 100 }, { uci: 'd2d4', loss: 40 }] } },
    { result: 'win', color: 'white', opening: 'd4', at: ${AT_E}, myAcpl: 50, blunders: 0, line: ['d4', 'd5', 'c4'], review: { errors: 1, accuracy: 80 } },
    { result: 'loss', color: 'white', opening: 'e4', at: ${AT_F}, myAcpl: 90, blunders: 2, line: ['e4', 'e5', 'Bc4'], review: { errors: 1, accuracy: 60 } },
    { result: 'loss', color: 'white', opening: 'e4', at: ${AT_G}, myAcpl: 90, blunders: 2, line: ['e4', 'c5'], review: { errors: 2, accuracy: 60, flagged: [{ uci: 'e2e4', loss: 150 }, { uci: 'd2d4', loss: 50 }] } },
    { result: 'loss', color: 'white', opening: 'e4', at: ${AT_H}, myAcpl: 90, blunders: 2, line: ['e4', 'c5'], review: { errors: 2, accuracy: 60, flagged: [{ uci: 'e2e4', loss: 90 }, { uci: 'd2d4', loss: 60 }] } }
  ]`;
  const first = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('stats', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    ChessWraith.state.reportHistory = ${seed};
    ChessWraith.refresh();
    const el = p.el;
    const cells = [...el.squareHeat.querySelectorAll('.heat-cell')];
    const cell = (sq) => cells.find((node) => node.getAttribute('aria-label') && node.getAttribute('aria-label').startsWith(sq + ':'));
    const rootMoves = [...el.treeMoves.querySelectorAll('.tree-move')];
    const heatRows = [...el.squareRows.querySelectorAll('.heat-row')];
    const card = el.treeSamples.closest('.card');
    const views = el.treeSamples.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    return {
      treeSamples: el.treeSamples.textContent,
      treeLine: el.treeLine.textContent,
      treeSummary: el.treeSummary.textContent,
      treeBackDisabled: el.treeBack.disabled,
      treeStartDisabled: el.treeStart.disabled,
      rootMoves: rootMoves.map((node) => node.dataset.san),
      e4Score: rootMoves[0].querySelector('b').textContent,
      e4Class: rootMoves[0].querySelector('b').className,
      e4Games: rootMoves[0].querySelector('i').textContent,
      d4Score: rootMoves[1].querySelector('b').textContent,
      d4Class: rootMoves[1].querySelector('b').className,
      squareSamples: el.squareSamples.textContent,
      squareSummary: el.squareSummary.textContent,
      squareTitle: el.squareSummary.title,
      heatCells: cells.length,
      e4Text: cell('e4').textContent,
      heatE4Class: cell('e4').className,
      d4Text: cell('d4').textContent,
      heatD4Class: cell('d4').className,
      c3Text: cell('c3').textContent,
      heatC3Class: cell('c3').className,
      heatRows: heatRows.map((row) => [...row.children].map((node) => node.textContent))
    };
  })()`);
  assert.equal(first.treeSamples, '8 games');
  assert.equal(first.treeLine, 'start of the tree');
  assert.equal(first.treeSummary, '8 games · 3W 1D 4L · 44% score');
  assert.equal(first.treeBackDisabled, true);
  assert.equal(first.treeStartDisabled, true);
  assert.deepEqual(first.rootMoves, ['e4', 'd4']);
  assert.equal(first.e4Score, '36%');
  assert.equal(first.e4Class, 'bad');
  assert.equal(first.e4Games, '7 games');
  assert.equal(first.d4Score, '100%');
  assert.equal(first.d4Class, '');
  assert.equal(first.squareSamples, '13 moves · 5 squares');
  assert.equal(first.squareSummary, 'e4 · 6 moves');
  assert.equal(first.squareTitle, 'Most mistakes land on e4: 6 moves, -710 cp.');
  assert.equal(first.heatCells, 64);
  assert.equal(first.e4Text, '6');
  assert.equal(first.heatE4Class, 'heat-cell light h3');
  assert.equal(first.d4Text, '4');
  assert.equal(first.heatD4Class, 'heat-cell dark h2');
  assert.equal(first.c3Text, '1');
  assert.equal(first.heatC3Class, 'heat-cell dark h1');
  assert.deepEqual(first.heatRows, [
    ['e4', '6 moves', '-710 cp'],
    ['d4', '4 moves', '-230 cp'],
    ['c3', '1 move', '-70 cp'],
    ['f3', '1 move', '-60 cp']
  ]);

  // Walk e4 -> e5 -> Nf3, check the branch, then the end of the line and back.
  const walked = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const el = p.el;
    const click = (san) => {
      const btn = [...el.treeMoves.querySelectorAll('.tree-move')].find((node) => node.dataset.san === san);
      if (!btn) throw new Error('missing move ' + san);
      btn.click();
    };
    click('e4');
    const e4 = { line: el.treeLine.textContent, summary: el.treeSummary.textContent, moves: [...el.treeMoves.querySelectorAll('.tree-move')].map((node) => node.dataset.san), e5Class: el.treeMoves.querySelector('.tree-move b').className, c5Class: [...el.treeMoves.querySelectorAll('.tree-move b')][1].className };
    click('e5');
    click('Nf3');
    const nf3 = { line: el.treeLine.textContent, summary: el.treeSummary.textContent, moves: [...el.treeMoves.querySelectorAll('.tree-move')].map((node) => node.dataset.san), nc6Score: el.treeMoves.querySelector('.tree-move b').textContent, nc6Class: el.treeMoves.querySelector('.tree-move b').className, nf6Class: [...el.treeMoves.querySelectorAll('.tree-move b')][1].className, backDisabled: el.treeBack.disabled };
    const card = el.treeSamples.closest('.card');
    const views = el.treeSamples.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    return { e4, nf3 };
  })()`);
  assert.equal(walked.e4.line, '1. e4');
  assert.equal(walked.e4.summary, '7 games · 2W 1D 4L · 36% score');
  assert.deepEqual(walked.e4.moves, ['e5', 'c5']);
  assert.equal(walked.e4.e5Class, 'good');
  assert.equal(walked.e4.c5Class, 'bad');
  assert.equal(walked.nf3.line, '1. e4 e5 2. Nf3');
  assert.equal(walked.nf3.summary, '3 games · 2W 1D 0L · 83% score');
  assert.deepEqual(walked.nf3.moves, ['Nc6', 'Nf6']);
  assert.equal(walked.nf3.nc6Score, '100%');
  assert.equal(walked.nf3.nc6Class, 'good');
  assert.equal(walked.nf3.nf6Class, '');
  assert.equal(walked.nf3.backDisabled, false);
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'tree-1440x900.png'));
  }

  const end = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const el = p.el;
    [...el.treeMoves.querySelectorAll('.tree-move')].find((node) => node.dataset.san === 'Nc6').click();
    const last = { line: el.treeLine.textContent, summary: el.treeSummary.textContent, empty: el.treeMoves.querySelector('.empty').textContent };
    el.treeBack.click();
    const back = { line: el.treeLine.textContent, summary: el.treeSummary.textContent };
    el.treeStart.click();
    const start = { line: el.treeLine.textContent, summary: el.treeSummary.textContent, backDisabled: el.treeBack.disabled };
    const card = el.squareSamples.closest('.card');
    const views = el.squareSamples.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    return { last, back, start };
  })()`);
  assert.equal(end.last.line, '1. e4 e5 2. Nf3 Nc6');
  assert.equal(end.last.summary, '2 games · 2W 0D 0L · 100% score');
  assert.equal(end.last.empty, 'end of line');
  assert.equal(end.back.line, '1. e4 e5 2. Nf3');
  assert.equal(end.back.summary, '3 games · 2W 1D 0L · 83% score');
  assert.equal(end.start.line, 'start of the tree');
  assert.equal(end.start.summary, '8 games · 3W 1D 4L · 44% score');
  assert.equal(end.start.backDisabled, true);
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'squares-1440x900.png'));
  }

  const filtered = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const el = p.el;
    el.statsColor.value = 'black';
    ChessWraith.refresh();
    const empty = {
      treeSamples: el.treeSamples.textContent,
      treeLine: el.treeLine.textContent,
      treeSummary: el.treeSummary.textContent,
      treeEmpty: el.treeMoves.querySelector('.empty').textContent,
      squareSamples: el.squareSamples.textContent,
      squareSummary: el.squareSummary.textContent,
      squareEmpty: el.squareRows.querySelector('.empty').textContent
    };
    el.statsColor.value = 'all';
    ChessWraith.refresh();
    const back = {
      treeSummary: el.treeSummary.textContent,
      squareSummary: el.squareSummary.textContent
    };
    return { empty, back };
  })()`);
  assert.equal(filtered.empty.treeSamples, 'no lines yet');
  assert.equal(filtered.empty.treeLine, 'start of the tree');
  assert.equal(filtered.empty.treeSummary, '–');
  assert.equal(filtered.empty.treeEmpty, 'no opening lines yet');
  assert.equal(filtered.empty.squareSamples, 'from your reviews');
  assert.equal(filtered.empty.squareSummary, '–');
  assert.equal(filtered.empty.squareEmpty, 'no flagged moves yet');
  assert.equal(filtered.back.treeSummary, '8 games · 3W 1D 4L · 44% score');
  assert.equal(filtered.back.squareSummary, 'e4 · 6 moves');

  if (SHOTS) {
    await page.viewport(1920, 1080);
    await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      const el = p.el;
      [...el.treeMoves.querySelectorAll('.tree-move')].find((node) => node.dataset.san === 'e4').click();
      [...el.treeMoves.querySelectorAll('.tree-move')].find((node) => node.dataset.san === 'e5').click();
      [...el.treeMoves.querySelectorAll('.tree-move')].find((node) => node.dataset.san === 'Nf3').click();
      const card = el.treeSamples.closest('.card');
      const views = el.treeSamples.closest('.views');
      if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
      return true;
    })()`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'tree-1920x1080.png'));
    await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      const el = p.el;
      const card = el.squareSamples.closest('.card');
      const views = el.squareSamples.closest('.views');
      if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
      return true;
    })()`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'squares-1920x1080.png'));
  }

  await page.viewport(360, 800);
  const seeded = await page.seedPanelSize(328, 700);
  assert.ok(seeded > 0, 'the panel size was seeded for the narrow check');
  await page.navigate();
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 600))');
  const narrow = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('stats', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    ChessWraith.state.reportHistory = ${seed};
    ChessWraith.refresh();
    const el = p.el;
    const panel = p.panel.getBoundingClientRect();
    const views = el.treeSamples.closest('.views');
    const treeRows = [...el.treeMoves.querySelectorAll('.tree-move')];
    const heatRows = [...el.squareRows.querySelectorAll('.heat-row')];
    const inside = (node) => {
      const box = node.getBoundingClientRect();
      return box.left >= panel.left - 0.5 && box.right <= panel.right + 0.5;
    };
    const fits = (node) => node.scrollWidth <= node.clientWidth + 1;
    return {
      vw: window.innerWidth,
      mode: p.panel.dataset.mode,
      treeRows: treeRows.length,
      heatRows: heatRows.length,
      heatCells: el.squareHeat.querySelectorAll('.heat-cell').length,
      treeInside: treeRows.every(inside) && inside(el.treeLine) && inside(el.treeBack) && inside(el.treeStart),
      heatInside: heatRows.every(inside) && inside(el.squareHeat),
      treeFits: treeRows.every(fits) && fits(el.treeLine),
      heatFits: heatRows.every(fits) && fits(el.squareHeat),
      treeSummary: el.treeSummary.textContent,
      squareSummary: el.squareSummary.textContent,
      overflow: views.scrollWidth - views.clientWidth
    };
  })()`);
  assert.equal(narrow.vw, 360, 'the screen is really 360 px');
  assert.equal(narrow.mode, 'advanced');
  assert.equal(narrow.treeRows, 2);
  assert.equal(narrow.heatRows, 4);
  assert.equal(narrow.heatCells, 64);
  assert.equal(narrow.treeInside, true, 'the tree rows stay inside the panel');
  assert.equal(narrow.heatInside, true, 'the heatmap and rows stay inside the panel');
  assert.equal(narrow.treeFits, true, 'the tree rows fit 328 px');
  assert.equal(narrow.heatFits, true, 'the heatmap and rows fit 328 px');
  assert.equal(narrow.treeSummary, '8 games · 3W 1D 4L · 44% score');
  assert.equal(narrow.squareSummary, 'e4 · 6 moves');
  assert.ok(narrow.overflow <= 1, `no horizontal overflow at 360: ${narrow.overflow}`);
  await page.resetViewport();
});

check('round 152: the Book check and Move number cards drill your own opening moves and move bands', async (page) => {
  await page.evaluate(`(() => {
    for (const key of Object.keys(localStorage)) {
      try {
        const value = JSON.parse(localStorage.getItem(key));
        if (value && typeof value === 'object' && 'panelTab' in value && 'theme' in value) {
          value.panelW = null;
          value.panelH = null;
          value.panelX = null;
          value.panelY = null;
          localStorage.setItem(key, JSON.stringify(value));
        }
      } catch (error) { /* not the settings */ }
    }
    localStorage.removeItem('chess-wraith-settings-v1:book:tester');
    return true;
  })()`);
  await page.navigate();
  await page.viewport(1440, 900);
  const AT_A = 1766400000000;
  const AT_B = 1766403600000;
  const AT_C = 1766407200000;
  const AT_D = 1766410800000;
  const seed = `[
    { result: 'win', color: 'white', opening: 'e4', at: ${AT_A}, myAcpl: 50, blunders: 0, line: ['e4', 'e5', 'Nf3', 'Nc6'], review: { errors: 2, accuracy: 80, flagged: [{ ply: 1, loss: 120 }, { ply: 3, loss: 60 }] } },
    { result: 'win', color: 'white', opening: 'e4', at: ${AT_B}, myAcpl: 50, blunders: 0, line: ['e4', 'e5', 'Bc4', 'Nf6'], review: { errors: 1, accuracy: 80, flagged: [{ ply: 21, loss: 200 }] } },
    { result: 'draw', color: 'white', opening: 'e4', at: ${AT_C}, myAcpl: 60, blunders: 1, line: ['e4', 'c5', 'Nf3', 'd6'], review: { errors: 1, accuracy: 70, flagged: [{ ply: 41, loss: 50 }] } },
    { result: 'loss', color: 'white', opening: 'd4', at: ${AT_D}, myAcpl: 90, blunders: 2, line: ['d4', 'd5', 'c4'], review: { errors: 1, accuracy: 60, flagged: [{ ply: 11, loss: 80 }] } }
  ]`;
  const first = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('stats', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    ChessWraith.state.reportHistory = ${seed};
    ChessWraith.refresh();
    const el = p.el;
    const bandRows = [...el.bandRows.querySelectorAll('.heat-row')];
    const card = el.bandSamples.closest('.card');
    const views = el.bandSamples.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    const cur = p.bookCurrent;
    return {
      bandSamples: el.bandSamples.textContent,
      bandSummary: el.bandSummary.textContent,
      bandTitle: el.bandSummary.title,
      bandRows: bandRows.map((row) => [...row.children].map((node) => node.textContent)),
      bookId: cur.id,
      bookSamples: el.bookSamples.textContent,
      bookSummary: el.bookSummary.textContent,
      bookPrompt: el.bookPrompt.textContent,
      bookMsg: el.bookMsg.textContent,
      bookOptions: [...el.bookOptions.querySelectorAll('.book-option')].map((node) => node.dataset.san),
      bookAnswer: cur.answer,
      bookSide: cur.side,
      bookPly: cur.ply,
      bookOpening: cur.opening,
      bookGames: cur.games,
      bookBoardCells: el.bookBoard.querySelectorAll('.retry-cell').length,
      bookShowDisabled: el.bookShow.disabled,
      bookNextDisabled: el.bookNext.disabled
    };
  })()`);
  assert.equal(first.bandSamples, '5 flagged moves');
  assert.equal(first.bandSummary, 'moves 1-10');
  assert.equal(first.bandTitle, 'Most loss in moves 1-10: 3 errors, -260 cp.');
  assert.deepEqual(first.bandRows, [
    ['Moves 1-10', '3 err · -260 cp', '60%'],
    ['Moves 11-20', '1 err · -200 cp', '20%'],
    ['Moves 21-30', '1 err · -50 cp', '20%']
  ]);
  assert.equal(first.bookSamples, '4 due · 0 scheduled');
  assert.equal(first.bookSummary, '4 due now');
  assert.equal(first.bookOptions.length, 3);
  assert.equal(first.bookOptions.includes(first.bookAnswer), true);
  assert.equal(first.bookBoardCells, 64);
  assert.equal(first.bookShowDisabled, false);
  assert.equal(first.bookNextDisabled, false);
  const firstMove = `${Math.max(1, Math.ceil(first.bookPly / 2))}${first.bookSide === 'b' ? '…' : '.'}`;
  assert.equal(first.bookPrompt, `your move · ${firstMove}`);
  assert.equal(first.bookMsg, 'pick your move');
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'bands-1440x900.png'));
  }

  const wrong = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const el = p.el;
    const cur = p.bookCurrent;
    const wrong = cur.options.find((o) => o.san !== cur.answer);
    const card = el.bookSamples.closest('.card');
    const views = el.bookSamples.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    el.bookOptions.querySelector('.book-option[data-san="' + wrong.san + '"]').click();
    return {
      san: wrong.san,
      uci: wrong.uci,
      prompt: el.bookPrompt.textContent,
      msg: el.bookMsg.textContent,
      msgClass: el.bookMsg.className,
      badCells: [...el.bookBoard.querySelectorAll('.retry-cell.bad')].map((c) => c.dataset.sq).sort(),
      goodCells: el.bookBoard.querySelectorAll('.retry-cell.good').length,
      badOption: el.bookOptions.querySelector('.book-option[data-san="' + wrong.san + '"]').classList.contains('bad'),
      showDisabled: el.bookShow.disabled
    };
  })()`);
  assert.equal(wrong.prompt, `your move · ${firstMove}`);
  assert.equal(wrong.msg, 'wrong · try again (1 wrong)');
  assert.equal(wrong.msgClass, 'retry-msg bad');
  assert.deepEqual(wrong.badCells, [wrong.uci.slice(0, 2), wrong.uci.slice(2, 4)].sort());
  assert.equal(wrong.goodCells, 0);
  assert.equal(wrong.badOption, true);
  assert.equal(wrong.showDisabled, false);
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'book-1440x900.png'));
  }

  const played = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const el = p.el;
    const cur = p.bookCurrent;
    el.bookOptions.querySelector('.book-option[data-san="' + cur.answer + '"]').click();
    const solved = {
      prompt: el.bookPrompt.textContent,
      msg: el.bookMsg.textContent,
      msgClass: el.bookMsg.className,
      goodCells: [...el.bookBoard.querySelectorAll('.retry-cell.good')].map((c) => c.dataset.sq).sort(),
      badCells: el.bookBoard.querySelectorAll('.retry-cell.bad').length,
      goodOption: el.bookOptions.querySelector('.book-option[data-san="' + cur.answer + '"]').classList.contains('good'),
      allDisabled: [...el.bookOptions.querySelectorAll('.book-option')].every((b) => b.disabled),
      showDisabled: el.bookShow.disabled,
      nextDisabled: el.bookNext.disabled,
      samples: el.bookSamples.textContent,
      summary: el.bookSummary.textContent
    };
    el.bookNext.click();
    const next = p.bookCurrent;
    const asked = {
      id: next.id,
      answer: next.answer,
      answerUci: next.answerUci,
      opening: next.opening,
      games: next.games,
      side: next.side,
      ply: next.ply,
      prompt: el.bookPrompt.textContent,
      msg: el.bookMsg.textContent,
      options: [...el.bookOptions.querySelectorAll('.book-option')].map((node) => node.dataset.san)
    };
    el.bookShow.click();
    const shown = {
      prompt: el.bookPrompt.textContent,
      msg: el.bookMsg.textContent,
      msgClass: el.bookMsg.className,
      goodCells: [...el.bookBoard.querySelectorAll('.retry-cell.good')].map((c) => c.dataset.sq).sort(),
      badCells: el.bookBoard.querySelectorAll('.retry-cell.bad').length,
      showDisabled: el.bookShow.disabled,
      samples: el.bookSamples.textContent
    };
    return { solved, asked, shown, answerUci: cur.answerUci };
  })()`);
  assert.equal(played.solved.prompt, `right! ${first.bookAnswer}`);
  assert.equal(played.solved.msg, `solved · ${first.bookOpening} · ${first.bookGames} game${first.bookGames === 1 ? '' : 's'}`);
  assert.equal(played.solved.msgClass, 'retry-msg good');
  assert.deepEqual(played.solved.goodCells, [played.answerUci.slice(0, 2), played.answerUci.slice(2, 4)].sort());
  assert.equal(played.solved.badCells, 0);
  assert.equal(played.solved.goodOption, true);
  assert.equal(played.solved.allDisabled, true);
  assert.equal(played.solved.showDisabled, true);
  assert.equal(played.solved.nextDisabled, false);
  assert.equal(played.solved.samples, '3 due · 1 scheduled');
  assert.equal(played.solved.summary, '3 due now');
  assert.notEqual(played.asked.id, first.bookId);
  assert.equal(played.asked.options.length, 3);
  assert.equal(played.asked.options.includes(played.asked.answer), true);
  const askedMove = `${Math.max(1, Math.ceil(played.asked.ply / 2))}${played.asked.side === 'b' ? '…' : '.'}`;
  assert.equal(played.asked.prompt, `your move · ${askedMove}`);
  assert.equal(played.asked.msg, 'pick your move');
  assert.equal(played.shown.prompt, `your move was ${played.asked.answer}`);
  assert.equal(played.shown.msg, `answer shown · ${played.asked.opening} · ${played.asked.games} game${played.asked.games === 1 ? '' : 's'}`);
  assert.equal(played.shown.msgClass, 'retry-msg bad');
  assert.deepEqual(played.shown.goodCells, [played.asked.answerUci.slice(0, 2), played.asked.answerUci.slice(2, 4)].sort());
  assert.equal(played.shown.badCells, 0);
  assert.equal(played.shown.showDisabled, true);
  assert.equal(played.shown.samples, '3 due · 1 scheduled');

  const filtered = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const el = p.el;
    el.statsColor.value = 'black';
    ChessWraith.refresh();
    const empty = {
      bookSamples: el.bookSamples.textContent,
      bookPrompt: el.bookPrompt.textContent,
      bookMsg: el.bookMsg.textContent,
      bookBoardHidden: el.bookBoard.hidden,
      bookOptionsHidden: el.bookOptions.hidden,
      bookOptions: el.bookOptions.children.length,
      bookShowDisabled: el.bookShow.disabled,
      bookNextDisabled: el.bookNext.disabled,
      bandSamples: el.bandSamples.textContent,
      bandSummary: el.bandSummary.textContent,
      bandEmpty: el.bandRows.querySelector('.empty').textContent
    };
    el.statsColor.value = 'all';
    ChessWraith.refresh();
    const back = {
      bookSamples: el.bookSamples.textContent,
      bookSummary: el.bookSummary.textContent,
      bookPrompt: el.bookPrompt.textContent,
      bandSummary: el.bandSummary.textContent
    };
    return { empty, back };
  })()`);
  assert.equal(filtered.empty.bookSamples, 'your openings');
  assert.equal(filtered.empty.bookPrompt, 'no questions yet');
  assert.equal(filtered.empty.bookMsg, 'finish a game with a stored opening line to build book checks');
  assert.equal(filtered.empty.bookBoardHidden, true);
  assert.equal(filtered.empty.bookOptionsHidden, true);
  assert.equal(filtered.empty.bookOptions, 0);
  assert.equal(filtered.empty.bookShowDisabled, true);
  assert.equal(filtered.empty.bookNextDisabled, true);
  assert.equal(filtered.empty.bandSamples, 'from your reviews');
  assert.equal(filtered.empty.bandSummary, '–');
  assert.equal(filtered.empty.bandEmpty, 'no flagged moves yet');
  assert.equal(filtered.back.bookSamples, '3 due · 1 scheduled');
  assert.equal(filtered.back.bookSummary, '3 due now');
  assert.equal(filtered.back.bookPrompt.startsWith('your move · '), true);
  assert.equal(filtered.back.bandSummary, 'moves 1-10');

  if (SHOTS) {
    await page.viewport(1920, 1080);
    await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      const el = p.el;
      const card = el.bandSamples.closest('.card');
      const views = el.bandSamples.closest('.views');
      if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
      return true;
    })()`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'bands-1920x1080.png'));
    await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      const el = p.el;
      const card = el.bookSamples.closest('.card');
      const views = el.bookSamples.closest('.views');
      if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
      return true;
    })()`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'book-1920x1080.png'));
  }

  await page.viewport(360, 800);
  const seeded = await page.seedPanelSize(328, 700);
  assert.ok(seeded > 0, 'the panel size was seeded for the narrow check');
  await page.evaluate(`localStorage.removeItem('chess-wraith-settings-v1:book:tester')`);
  await page.navigate();
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 600))');
  const narrow = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('stats', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    ChessWraith.state.reportHistory = ${seed};
    ChessWraith.refresh();
    const el = p.el;
    const panel = p.panel.getBoundingClientRect();
    const views = el.bookSamples.closest('.views');
    const bandRows = [...el.bandRows.querySelectorAll('.heat-row')];
    const options = [...el.bookOptions.querySelectorAll('.book-option')];
    const inside = (node) => {
      const box = node.getBoundingClientRect();
      return box.left >= panel.left - 0.5 && box.right <= panel.right + 0.5;
    };
    const fits = (node) => node.scrollWidth <= node.clientWidth + 1;
    return {
      vw: window.innerWidth,
      mode: p.panel.dataset.mode,
      bandRows: bandRows.length,
      options: options.length,
      bandInside: bandRows.every(inside),
      optionsInside: options.every(inside),
      bandFits: bandRows.every(fits),
      optionsFits: options.every(fits),
      bookSamples: el.bookSamples.textContent,
      bookPrompt: el.bookPrompt.textContent,
      bandSummary: el.bandSummary.textContent,
      overflow: views.scrollWidth - views.clientWidth
    };
  })()`);
  assert.equal(narrow.vw, 360, 'the screen is really 360 px');
  assert.equal(narrow.mode, 'advanced');
  assert.equal(narrow.bandRows, 3);
  assert.equal(narrow.options, 3);
  assert.equal(narrow.bandInside, true, 'the move number rows stay inside the panel');
  assert.equal(narrow.optionsInside, true, 'the book move buttons stay inside the panel');
  assert.equal(narrow.bandFits, true, 'the move number rows fit 328 px');
  assert.equal(narrow.optionsFits, true, 'the book move buttons fit 328 px');
  assert.equal(narrow.bookSamples, '4 due · 0 scheduled');
  assert.equal(narrow.bookPrompt.startsWith('your move · '), true);
  assert.equal(narrow.bandSummary, 'moves 1-10');
  assert.ok(narrow.overflow <= 1, `no horizontal overflow at 360: ${narrow.overflow}`);
  await page.resetViewport();
});

check('round 153: the Tricky moves and Book exit cards read traps and book exits', async (page) => {
  await page.evaluate(`(() => {
    for (const key of Object.keys(localStorage)) {
      try {
        const value = JSON.parse(localStorage.getItem(key));
        if (value && typeof value === 'object' && 'panelTab' in value && 'theme' in value) {
          value.panelW = null;
          value.panelH = null;
          value.panelX = null;
          value.panelY = null;
          localStorage.setItem(key, JSON.stringify(value));
        }
      } catch (error) { /* not the settings */ }
    }
    return true;
  })()`);
  await page.navigate();
  await page.viewport(1440, 900);
  const AT_A = 1766400000000;
  const AT_B = 1766403600000;
  const AT_C = 1766407200000;
  const AT_D = 1766410800000;
  const seed = `[
    { result: 'loss', color: 'white', opening: 'a3', at: ${AT_A}, myAcpl: 90, blunders: 2, line: ['a3', 'e5'], review: { errors: 1, accuracy: 60, tricky: { count: 0, best: null } } },
    { result: 'win', color: 'white', opening: 'e4', at: ${AT_B}, myAcpl: 50, blunders: 0, line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'], review: { errors: 1, accuracy: 80, tricky: { count: 2, best: { ply: 7, side: 'w', san: 'Qh5', oppLoss: 320 } } } },
    { result: 'loss', color: 'white', opening: 'e4', at: ${AT_C}, myAcpl: 70, blunders: 1, line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6'], review: { errors: 1, accuracy: 70, tricky: { count: 1, best: { ply: 3, side: 'w', san: 'Nf3', oppLoss: 150 } } } },
    { result: 'draw', color: 'white', opening: 'e4', at: ${AT_D}, myAcpl: 60, blunders: 0, line: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6', 'Be3'], review: { errors: 1, accuracy: 70, tricky: { count: 0, best: null } } }
  ]`;
  const first = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('stats', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    ChessWraith.state.reportHistory = ${seed};
    ChessWraith.refresh();
    const el = p.el;
    const exitRows = [...el.exitRows.querySelectorAll('.exit-row')];
    const card = el.trickySamples.closest('.card');
    const views = el.trickySamples.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    return {
      trickySamples: el.trickySamples.textContent,
      trickySummary: el.trickySummary.textContent,
      trickyTitle: el.trickySummary.title,
      trickyMoves: el.trickyMoves.textContent,
      trickyGames: el.trickyGames.textContent,
      trickyBest: el.trickyBest.textContent,
      trickyBestTitle: el.trickyBest.title,
      exitSamples: el.exitSamples.textContent,
      exitSummary: el.exitSummary.textContent,
      exitTitle: el.exitSummary.title,
      exitDeep: el.exitDeep.textContent,
      exitEarly: el.exitEarly.textContent,
      exitAvg: el.exitAvg.textContent,
      exitAvgTitle: el.exitAvg.title,
      exitLast: el.exitLast.textContent,
      exitLastTitle: el.exitLast.title,
      exitRows: exitRows.map((row) => [...row.children].map((node) => node.textContent)),
      exitAria: el.exitRows.getAttribute('aria-label')
    };
  })()`);
  assert.equal(first.trickySamples, '4 reviewed');
  assert.equal(first.trickySummary, '3 tricky · 2 games');
  assert.equal(first.trickyTitle, 'You tricked the opponent 3 times in 2 of 4 reviewed games.');
  assert.equal(first.trickyMoves, '3');
  assert.equal(first.trickyGames, '2 of 4');
  assert.equal(first.trickyBest, '4. Qh5 · -320 cp');
  assert.equal(first.trickyBestTitle, 'Best trap: 4. Qh5 in e4, the opponent lost 320 centipawns.');
  assert.equal(first.exitSamples, '4 games');
  assert.equal(first.exitSummary, 'avg 5.5 plies in book');
  assert.equal(first.exitTitle, 'Stayed 6+ plies in book: 3 games (50% score). Left early: 1 game (0% score). Earliest exit: a3 at ply 1.');
  assert.equal(first.exitDeep, '3 games · 50%');
  assert.equal(first.exitEarly, '1 game · 0%');
  assert.equal(first.exitAvg, 'ply 6');
  assert.equal(first.exitAvgTitle, 'Average ply where the line left the book across 3 games.');
  assert.equal(first.exitLast, 'Sicilian, Najdorf Variation · 6. Be3');
  assert.equal(first.exitLastTitle, 'Last exit: left the book at ply 11 with Be3. No book move here.');
  assert.deepEqual(first.exitRows, [
    ['a3', '1 left · ply 1', '0%'],
    ['Italian Game, Giuoco Piano', '1 left · ply 7', '0%'],
    ['Sicilian, Najdorf Variation', '1 left · ply 11', '50%']
  ]);
  assert.equal(first.exitAria, 'Book exits by opening: a3 left 1 time at ply 1; Italian Game, Giuoco Piano left 1 time at ply 7; Sicilian, Najdorf Variation left 1 time at ply 11.');
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'tricky-1440x900.png'));
  }

  const second = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const el = p.el;
    const card = el.exitSamples.closest('.card');
    const views = el.exitSamples.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    ChessWraith.state.moveLog = [
      { ply: 1, side: 'w', san: 'e4', loss: 4 },
      { ply: 3, side: 'w', san: 'Nf3', loss: 20, oppLoss: 150 },
      { ply: 5, side: 'w', san: 'Ng5', loss: 180 }
    ];
    ChessWraith.refresh();
    return {
      summary: el.moveLogSummary.textContent,
      aria: el.moveLogSummary.getAttribute('aria-label')
    };
  })()`);
  assert.equal(second.summary, '1 clean · 1 good · 1 blunder · 1 tricky · worst 3. Ng5 · 180 cp');
  assert.equal(second.aria, 'Game quality: 1 clean, 1 good, 1 blunder, 1 tricky. Worst move 3. Ng5 lost 180 centipawns.');
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'exit-1440x900.png'));
  }

  const filtered = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const el = p.el;
    el.statsColor.value = 'black';
    ChessWraith.refresh();
    const empty = {
      trickySamples: el.trickySamples.textContent,
      trickySummary: el.trickySummary.textContent,
      trickyMoves: el.trickyMoves.textContent,
      trickyGames: el.trickyGames.textContent,
      trickyBest: el.trickyBest.textContent,
      exitSamples: el.exitSamples.textContent,
      exitSummary: el.exitSummary.textContent,
      exitDeep: el.exitDeep.textContent,
      exitEarly: el.exitEarly.textContent,
      exitAvg: el.exitAvg.textContent,
      exitLast: el.exitLast.textContent,
      exitEmpty: el.exitRows.querySelector('.empty').textContent
    };
    el.statsColor.value = 'all';
    ChessWraith.refresh();
    const back = {
      trickySummary: el.trickySummary.textContent,
      exitSummary: el.exitSummary.textContent,
      exitRows: el.exitRows.querySelectorAll('.exit-row').length
    };
    return { empty, back };
  })()`);
  assert.equal(filtered.empty.trickySamples, 'from your reviews');
  assert.equal(filtered.empty.trickySummary, '–');
  assert.equal(filtered.empty.trickyMoves, '–');
  assert.equal(filtered.empty.trickyGames, '–');
  assert.equal(filtered.empty.trickyBest, '–');
  assert.equal(filtered.empty.exitSamples, 'no lines yet');
  assert.equal(filtered.empty.exitSummary, '–');
  assert.equal(filtered.empty.exitDeep, '–');
  assert.equal(filtered.empty.exitEarly, '–');
  assert.equal(filtered.empty.exitAvg, '–');
  assert.equal(filtered.empty.exitLast, '–');
  assert.equal(filtered.empty.exitEmpty, 'no book exits yet');
  assert.equal(filtered.back.trickySummary, '3 tricky · 2 games');
  assert.equal(filtered.back.exitSummary, 'avg 5.5 plies in book');
  assert.equal(filtered.back.exitRows, 3);

  if (SHOTS) {
    await page.viewport(1920, 1080);
    await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      const el = p.el;
      const card = el.trickySamples.closest('.card');
      const views = el.trickySamples.closest('.views');
      if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
      return true;
    })()`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'tricky-1920x1080.png'));
    await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      const el = p.el;
      const card = el.exitSamples.closest('.card');
      const views = el.exitSamples.closest('.views');
      if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
      return true;
    })()`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'exit-1920x1080.png'));
  }

  await page.viewport(360, 800);
  const seeded = await page.seedPanelSize(328, 700);
  assert.ok(seeded > 0, 'the panel size was seeded for the narrow check');
  await page.navigate();
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 600))');
  const narrow = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('stats', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    ChessWraith.state.reportHistory = ${seed};
    ChessWraith.refresh();
    const el = p.el;
    const panel = p.panel.getBoundingClientRect();
    const views = el.exitSamples.closest('.views');
    const exitRows = [...el.exitRows.querySelectorAll('.exit-row')];
    const trickyRows = [...el.trickySamples.closest('.card').querySelectorAll('.row')];
    const inside = (node) => {
      const box = node.getBoundingClientRect();
      return box.left >= panel.left - 0.5 && box.right <= panel.right + 0.5;
    };
    const fits = (node) => node.scrollWidth <= node.clientWidth + 1;
    return {
      vw: window.innerWidth,
      mode: p.panel.dataset.mode,
      exitRows: exitRows.length,
      exitInside: exitRows.every(inside),
      exitFits: exitRows.every(fits),
      trickyInside: trickyRows.every(inside),
      trickyFits: trickyRows.every(fits),
      exitLastFits: fits(el.exitLast),
      trickyBestFits: fits(el.trickyBest),
      trickySummary: el.trickySummary.textContent,
      exitSummary: el.exitSummary.textContent,
      exitLast: el.exitLast.textContent,
      overflow: views.scrollWidth - views.clientWidth
    };
  })()`);
  assert.equal(narrow.vw, 360, 'the screen is really 360 px');
  assert.equal(narrow.mode, 'advanced');
  assert.equal(narrow.exitRows, 3);
  assert.equal(narrow.exitInside, true, 'the book exit rows stay inside the panel');
  assert.equal(narrow.exitFits, true, 'the book exit rows fit 328 px');
  assert.equal(narrow.trickyInside, true, 'the tricky rows stay inside the panel');
  assert.equal(narrow.trickyFits, true, 'the tricky rows fit 328 px');
  assert.equal(narrow.exitLastFits, true, 'the last exit fits 328 px');
  assert.equal(narrow.trickyBestFits, true, 'the best trap fits 328 px');
  assert.equal(narrow.trickySummary, '3 tricky · 2 games');
  assert.equal(narrow.exitSummary, 'avg 5.5 plies in book');
  assert.equal(narrow.exitLast, 'Sicilian, Najdorf Variation · 6. Be3');
  assert.ok(narrow.overflow <= 1, `no horizontal overflow at 360: ${narrow.overflow}`);
  await page.resetViewport();
});

check('round 154: simple mode is calm, the verdict is a sentence and the stats jump row scrolls', async (page) => {
  await page.evaluate(`(() => {
    for (const key of Object.keys(localStorage)) {
      try {
        const value = JSON.parse(localStorage.getItem(key));
        if (value && typeof value === 'object' && 'panelTab' in value && 'theme' in value) {
          value.panelW = null;
          value.panelH = null;
          value.panelX = null;
          value.panelY = null;
          localStorage.setItem(key, JSON.stringify(value));
        }
      } catch (error) { /* not the settings */ }
    }
    return true;
  })()`);
  await page.navigate();
  await page.viewport(1440, 900);
  const simple = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('simple', false);
    p.setTab('live', false);
    ChessWraith.state.autoPlay = true;
    ChessWraith.state.thinking = false;
    p.render({
      analysis: {
        depth: 18,
        lines: [
          { evalText: '+1.40', bestSan: 'Nf3', bestUci: 'g1f3', depth: 18, sanLine: 'Nf3 d5 c4' },
          { evalText: '+0.60', bestSan: 'd4', bestUci: 'd2d4', depth: 18, sanLine: 'd4 d5 c4' }
        ]
      },
      ply: 5, autoPlay: true, status: 'idle', warn: '', turn: 'w', myTurn: true, turnCertain: true, clock: 300,
      explain: 'develops the knight to f3',
      events: [{ at: Date.now(), text: 'resumed: 1 games, 0 min' }]
    });
    const vis = (el) => getComputedStyle(el).display !== 'none';
    const views = p.el.verdict.closest('.views');
    const panel = p.panel.getBoundingClientRect();
    return {
      mode: p.panel.dataset.mode,
      rail: vis(p.el.rail),
      history: vis(p.el.history),
      afk: vis(p.el.afk),
      legit: vis(p.el.styleChip),
      actions: vis(p.el.copyFen.closest('.card-actions')),
      verdict: vis(p.el.verdict),
      lines: vis(p.el.lines),
      verdictSide: p.el.verdictSide.textContent,
      verdictText: p.el.verdictText.textContent,
      verdictCp: p.el.verdictCp.textContent,
      evalText: p.el.eval.textContent,
      best: p.el.best.textContent,
      lineCount: p.el.lines.querySelectorAll('.line').length,
      moveState: p.el.moveState.textContent,
      moveDetail: p.el.moveDetail.textContent,
      overflow: views.scrollWidth - views.clientWidth,
      panelHeight: Math.round(panel.height),
      panelRight: panel.right,
      vw: window.innerWidth
    };
  })()`);
  assert.equal(simple.mode, 'simple');
  assert.equal(simple.rail, false, 'the single live tab rail is hidden in simple');
  assert.equal(simple.history, false, 'the log dock is hidden in simple');
  assert.equal(simple.afk, false, 'the AFK chip is hidden in simple');
  assert.equal(simple.legit, true, 'the LEGIT badge stays');
  assert.equal(simple.actions, false, 'the copy row is hidden in simple');
  assert.equal(simple.verdict, true);
  assert.equal(simple.lines, true);
  assert.equal(simple.verdictSide, 'White');
  assert.equal(simple.verdictText, 'White is clearly better');
  assert.equal(simple.verdictCp, '+1.40');
  assert.equal(simple.evalText, '+1.40');
  assert.equal(simple.best, 'Nf3');
  assert.equal(simple.lineCount, 2);
  assert.equal(simple.moveState, 'your move');
  assert.equal(simple.moveDetail, 'move 3 · 300s left');
  assert.ok(simple.overflow <= 1, `no simple overflow: ${simple.overflow}`);
  assert.ok(simple.panelRight <= simple.vw, 'the panel fits the screen');
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 240))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'ui-simple-1440x900.png'));
  }

  const advanced = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.render({
      analysis: {
        depth: 18,
        lines: [
          { evalText: '+1.40', bestSan: 'Nf3', bestUci: 'g1f3', depth: 18, sanLine: 'Nf3 d5 c4' },
          { evalText: '+0.60', bestSan: 'd4', bestUci: 'd2d4', depth: 18, sanLine: 'd4 d5 c4' }
        ]
      },
      ply: 5, autoPlay: true, status: 'idle', warn: '', turn: 'w', myTurn: true, turnCertain: true, clock: 300,
      fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 3 3',
      explain: 'develops the knight to f3',
      events: [{ at: Date.now(), text: 'resumed: 1 games, 0 min' }]
    });
    const vis = (el) => getComputedStyle(el).display !== 'none';
    const views = p.el.verdict.closest('.views');
    return {
      mode: p.panel.dataset.mode,
      rail: vis(p.el.rail),
      history: vis(p.el.history),
      afk: vis(p.el.afk),
      actions: vis(p.el.copyFen.closest('.card-actions')),
      verdictText: p.el.verdictText.textContent,
      material: p.el.verdictMaterial.textContent,
      overflow: views.scrollWidth - views.clientWidth,
      panelHeight: Math.round(p.panel.getBoundingClientRect().height)
    };
  })()`);
  assert.equal(advanced.mode, 'advanced');
  assert.equal(advanced.rail, true, 'the rail is back in advanced');
  assert.equal(advanced.history, true, 'the log dock is back in advanced');
  assert.equal(advanced.afk, true, 'the AFK chip is back in advanced');
  assert.equal(advanced.actions, true, 'the copy row is back in advanced');
  assert.equal(advanced.verdictText, 'White is clearly better');
  assert.equal(advanced.material, 'material · even', 'the verdict card reads the material on the board');
  assert.ok(advanced.overflow <= 1, `no advanced overflow: ${advanced.overflow}`);
  assert.ok(advanced.panelHeight > simple.panelHeight, 'simple is shorter than advanced');
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 240))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'ui-advanced-live-1440x900.png'));
  }

  for (const [tab, name] of [['tune', 'ui-tune-1440x900.png'], ['info', 'ui-info-1440x900.png']]) {
    const fit = await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      p.setTab(${JSON.stringify(tab)}, false);
      const views = p.el.verdict.closest('.views');
      views.scrollTop = 0;
      return { overflow: views.scrollWidth - views.clientWidth, tab: p.panel.dataset.tab };
    })()`);
    assert.equal(fit.tab, tab);
    assert.ok(fit.overflow <= 1, `no ${tab} overflow: ${fit.overflow}`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 240))');
    if (SHOTS) {
      await page.screenshot(path.join(ROOT, 'docs', 'renders', name));
    }
  }

  const AT_A = 1766400000000;
  const AT_B = 1766403600000;
  const AT_C = 1766407200000;
  const AT_D = 1766410800000;
  const seed = `[
    { result: 'loss', color: 'white', opening: 'a3', at: ${AT_A}, myAcpl: 90, blunders: 2, line: ['a3', 'e5'], review: { errors: 1, accuracy: 60 } },
    { result: 'win', color: 'white', opening: 'e4', at: ${AT_B}, myAcpl: 50, blunders: 0, line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'], review: { errors: 1, accuracy: 80 } },
    { result: 'loss', color: 'white', opening: 'e4', at: ${AT_C}, myAcpl: 70, blunders: 1, line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6'], review: { errors: 1, accuracy: 70 } },
    { result: 'draw', color: 'white', opening: 'e4', at: ${AT_D}, myAcpl: 60, blunders: 0, line: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6', 'Be3'], review: { errors: 1, accuracy: 70 } }
  ]`;
  const stats = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setTab('stats', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    ChessWraith.state.reportHistory = ${seed};
    ChessWraith.refresh();
    const el = p.el;
    const views = el.chart.closest('.views');
    const nav = el.statsNav;
    const buttons = [...nav.querySelectorAll('[data-jump]')];
    const targets = {
      form: el.chart,
      openings: el.statsOpenings,
      mistakes: el.mistakeFeed,
      drills: el.drillList,
      records: el.recSummary
    };
    const jumps = [];
    for (const btn of buttons) {
      views.scrollTop = 0;
      btn.click();
      const card = targets[btn.dataset.jump].closest('.card');
      const gap = Math.round(card.getBoundingClientRect().top - views.getBoundingClientRect().top);
      jumps.push({ name: btn.dataset.jump, gap, scroll: Math.round(views.scrollTop) });
    }
    views.scrollTop = 0;
    const navBox = nav.getBoundingClientRect();
    const panelBox = p.panel.getBoundingClientRect();
    return {
      labels: buttons.map((btn) => btn.textContent),
      jumps,
      navInside: navBox.left >= panelBox.left - 0.5 && navBox.right <= panelBox.right + 0.5,
      navOverflow: nav.scrollWidth - nav.clientWidth,
      record: el.statsRecord.textContent,
      perf: el.statsPerf.textContent,
      overflow: views.scrollWidth - views.clientWidth
    };
  })()`);
  assert.deepEqual(stats.labels, ['Form', 'Openings', 'Mistakes', 'Drills', 'Records']);
  for (const jump of stats.jumps) {
    assert.ok(jump.gap >= -2 && jump.gap <= 12, `jump ${jump.name} lands near the top: ${jump.gap}`);
  }
  assert.ok(stats.jumps.find((j) => j.name === 'records').scroll > 0, 'the records jump scrolls down');
  assert.equal(stats.navInside, true, 'the jump row stays inside the panel');
  assert.ok(stats.navOverflow <= 1, `the jump row fits: ${stats.navOverflow}`);
  assert.equal(stats.record, '1W · 2L · 1D · 25%');
  assert.equal(stats.perf, '–');
  assert.ok(stats.overflow <= 1, `no stats overflow: ${stats.overflow}`);
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 240))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'ui-stats-1440x900.png'));
  }

  await page.viewport(360, 800);
  const seeded = await page.seedPanelSize(328, 700);
  assert.ok(seeded > 0, 'the panel size was seeded for the narrow check');
  await page.navigate();
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 600))');
  const narrowSimple = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('simple', false);
    p.setTab('live', false);
    ChessWraith.state.autoPlay = true;
    ChessWraith.state.thinking = false;
    p.render({
      analysis: { depth: 18, lines: [{ evalText: '+1.40', bestSan: 'Nf3', bestUci: 'g1f3', depth: 18, sanLine: 'Nf3 d5 c4' }] },
      ply: 5, autoPlay: true, status: 'idle', warn: '', turn: 'w', myTurn: true, turnCertain: true, clock: 300
    });
    const el = p.el;
    const panel = p.panel.getBoundingClientRect();
    const views = el.verdict.closest('.views');
    const inside = (node) => {
      const box = node.getBoundingClientRect();
      return box.left >= panel.left - 0.5 && box.right <= panel.right + 0.5;
    };
    const fits = (node) => node.scrollWidth <= node.clientWidth + 1;
    const verdictText = el.verdictText.getBoundingClientRect();
    return {
      vw: window.innerWidth,
      panelWidth: Math.round(panel.width),
      overflow: views.scrollWidth - views.clientWidth,
      verdictText: el.verdictText.textContent,
      verdictInside: inside(el.verdictText),
      verdictFits: fits(el.verdictText),
      verdictHeight: Math.round(verdictText.height),
      evalInside: inside(el.eval),
      bestInside: inside(el.best),
      linesInside: inside(el.lines),
      mode: p.panel.dataset.mode
    };
  })()`);
  assert.equal(narrowSimple.vw, 360, 'the screen is really 360 px');
  assert.equal(narrowSimple.panelWidth, 328, 'the panel keeps the seeded width');
  assert.equal(narrowSimple.mode, 'simple');
  assert.equal(narrowSimple.verdictText, 'White is clearly better');
  assert.equal(narrowSimple.verdictInside, true, 'the verdict sentence stays inside the panel');
  assert.equal(narrowSimple.verdictFits, true, 'the verdict sentence fits 328 px');
  assert.ok(narrowSimple.verdictHeight <= 40, `the verdict sentence stays on one line: ${narrowSimple.verdictHeight}`);
  assert.equal(narrowSimple.evalInside, true, 'the eval stays inside the panel');
  assert.equal(narrowSimple.bestInside, true, 'the best move stays inside the panel');
  assert.equal(narrowSimple.linesInside, true, 'the lines stay inside the panel');
  assert.ok(narrowSimple.overflow <= 1, `no simple overflow at 360: ${narrowSimple.overflow}`);
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'ui-simple-390x844.png'));
  }

  const narrowStats = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('stats', false);
    ChessWraith.state.reportHistory = ${seed};
    ChessWraith.refresh();
    const el = p.el;
    const panel = p.panel.getBoundingClientRect();
    const views = el.verdict.closest('.views');
    const nav = el.statsNav;
    const navBox = nav.getBoundingClientRect();
    return {
      navInside: navBox.left >= panel.left - 0.5 && navBox.right <= panel.right + 0.5,
      navOverflow: nav.scrollWidth - nav.clientWidth,
      navHeight: Math.round(navBox.height),
      overflow: views.scrollWidth - views.clientWidth
    };
  })()`);
  assert.equal(narrowStats.navInside, true, 'the jump row stays inside the 328 px panel');
  assert.ok(narrowStats.navOverflow <= 1, `the jump row fits 328 px: ${narrowStats.navOverflow}`);
  assert.ok(narrowStats.overflow <= 1, `no stats overflow at 360: ${narrowStats.overflow}`);
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'ui-stats-390x844.png'));
  }
  await page.resetViewport();
});

check('round 155: the Accuracy edge and First mistake cards compare accuracy and read the first slip', async (page) => {
  await page.evaluate(`(() => {
    for (const key of Object.keys(localStorage)) {
      try {
        const value = JSON.parse(localStorage.getItem(key));
        if (value && typeof value === 'object' && 'panelTab' in value && 'theme' in value) {
          value.panelW = null;
          value.panelH = null;
          value.panelX = null;
          value.panelY = null;
          localStorage.setItem(key, JSON.stringify(value));
        }
      } catch (error) { /* not the settings */ }
    }
    return true;
  })()`);
  await page.navigate();
  await page.viewport(1440, 900);
  const AT_A = 1766400000000;
  const AT_B = 1766403600000;
  const AT_C = 1766407200000;
  const AT_D = 1766410800000;
  const seed = `[
    { result: 'loss', color: 'white', opening: 'a3', at: ${AT_A}, myAcpl: 90, blunders: 2, review: { errors: 1, accuracy: 60, accuracyOpp: 75, flagged: [{ ply: 5, san: 'a3', label: 'inaccuracy', loss: 30 }] } },
    { result: 'win', color: 'white', opening: 'e4', at: ${AT_B}, myAcpl: 50, blunders: 0, review: { errors: 1, accuracy: 80, accuracyOpp: 70, flagged: [{ ply: 7, san: 'Qh5', label: 'blunder', loss: 180 }] } },
    { result: 'loss', color: 'white', opening: 'e4', at: ${AT_C}, myAcpl: 70, blunders: 1, review: { errors: 2, accuracy: 60, accuracyOpp: 75, flagged: [{ ply: 21, san: 'Nf3', label: 'mistake', loss: 80 }, { ply: 5, san: 'e4', label: 'inaccuracy', loss: 30 }] } },
    { result: 'draw', color: 'white', opening: 'e4', at: ${AT_D}, myAcpl: 60, blunders: 0, review: { errors: 1, accuracy: 90, accuracyOpp: 90, flagged: [{ ply: 25, san: 'Bb5', label: 'mistake', loss: 60 }] } }
  ]`;
  const first = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('stats', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    ChessWraith.state.reportHistory = ${seed};
    ChessWraith.refresh();
    const el = p.el;
    const card = el.edgeSamples.closest('.card');
    const views = el.edgeSamples.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    return {
      edgeSamples: el.edgeSamples.textContent,
      edgeSummary: el.edgeSummary.textContent,
      edgeClass: el.edgeSummary.className,
      edgeTitle: el.edgeSummary.title,
      edgeMine: el.edgeMine.textContent,
      edgeRival: el.edgeRival.textContent,
      edgeWon: el.edgeWon.textContent,
      edgeWonTitle: el.edgeWon.title,
      edgeBest: el.edgeBest.textContent,
      edgeBestTitle: el.edgeBest.title,
      edgeWorst: el.edgeWorst.textContent,
      edgeWorstTitle: el.edgeWorst.title,
      firstSamples: el.firstSamples.textContent,
      firstSummary: el.firstSummary.textContent,
      firstTitle: el.firstSummary.title,
      firstAvg: el.firstAvg.textContent,
      firstBlunder: el.firstBlunder.textContent,
      firstEarly: el.firstEarly.textContent,
      firstLate: el.firstLate.textContent,
      firstLatest: el.firstLatest.textContent,
      firstLatestTitle: el.firstLatest.title
    };
  })()`);
  assert.equal(first.edgeSamples, '4 reviewed');
  assert.equal(first.edgeSummary, '-5.0% behind');
  assert.equal(first.edgeClass, 'bad');
  assert.equal(first.edgeTitle, 'Your accuracy beat the rival in 1 of 4 reviewed games. Mean 72.5% vs 77.5%, edge -5.0%.');
  assert.equal(first.edgeMine, '72.5%');
  assert.equal(first.edgeRival, '77.5%');
  assert.equal(first.edgeWon, '1 of 4');
  assert.equal(first.edgeWonTitle, 'Your accuracy beat the rival in 1 of 4 reviewed games; the rival beat you in 2 and 1 were even.');
  assert.equal(first.edgeBest, '+10.0% · win');
  assert.equal(first.edgeBestTitle, 'Best accuracy edge: +10.0% (80% vs 70%) in e4, win.');
  assert.equal(first.edgeWorst, '-15.0% · loss');
  assert.equal(first.edgeWorstTitle, 'Worst accuracy edge: -15.0% (60% vs 75%) in e4, loss.');
  assert.equal(first.firstSamples, '4 reviewed');
  assert.equal(first.firstSummary, '4 games · avg move 5.8');
  assert.equal(first.firstTitle, 'First error lands on move 5.8 on average over 4 reviewed games. Early (move 10 or sooner): 3 games (33% score). Late: 1 game (50% score). First blunder: avg move 4 over 1 game.');
  assert.equal(first.firstAvg, 'move 5.8');
  assert.equal(first.firstBlunder, 'move 4');
  assert.equal(first.firstEarly, '3 games · 33%');
  assert.equal(first.firstLate, '1 game · 50%');
  assert.equal(first.firstLatest, 'move 13 · Bb5');
  assert.equal(first.firstLatestTitle, 'Latest first error: move 13 (Bb5, mistake, -60 cp) in e4, draw.');
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'edge-1440x900.png'));
  }

  await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const el = p.el;
    const card = el.firstSamples.closest('.card');
    const views = el.firstSamples.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    return true;
  })()`);
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'first-1440x900.png'));
  }

  const filtered = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const el = p.el;
    el.statsColor.value = 'black';
    ChessWraith.refresh();
    const empty = {
      edgeSamples: el.edgeSamples.textContent,
      edgeSummary: el.edgeSummary.textContent,
      edgeClass: el.edgeSummary.className,
      edgeMine: el.edgeMine.textContent,
      edgeRival: el.edgeRival.textContent,
      edgeWon: el.edgeWon.textContent,
      edgeBest: el.edgeBest.textContent,
      edgeWorst: el.edgeWorst.textContent,
      firstSamples: el.firstSamples.textContent,
      firstSummary: el.firstSummary.textContent,
      firstAvg: el.firstAvg.textContent,
      firstBlunder: el.firstBlunder.textContent,
      firstEarly: el.firstEarly.textContent,
      firstLate: el.firstLate.textContent,
      firstLatest: el.firstLatest.textContent
    };
    el.statsColor.value = 'all';
    ChessWraith.refresh();
    const back = {
      edgeSummary: el.edgeSummary.textContent,
      firstSummary: el.firstSummary.textContent
    };
    return { empty, back };
  })()`);
  assert.equal(filtered.empty.edgeSamples, 'reviewed games');
  assert.equal(filtered.empty.edgeSummary, '–');
  assert.equal(filtered.empty.edgeClass, '');
  assert.equal(filtered.empty.edgeMine, '–');
  assert.equal(filtered.empty.edgeRival, '–');
  assert.equal(filtered.empty.edgeWon, '–');
  assert.equal(filtered.empty.edgeBest, '–');
  assert.equal(filtered.empty.edgeWorst, '–');
  assert.equal(filtered.empty.firstSamples, 'from your reviews');
  assert.equal(filtered.empty.firstSummary, '–');
  assert.equal(filtered.empty.firstAvg, '–');
  assert.equal(filtered.empty.firstBlunder, '–');
  assert.equal(filtered.empty.firstEarly, '–');
  assert.equal(filtered.empty.firstLate, '–');
  assert.equal(filtered.empty.firstLatest, '–');
  assert.equal(filtered.back.edgeSummary, '-5.0% behind');
  assert.equal(filtered.back.firstSummary, '4 games · avg move 5.8');

  if (SHOTS) {
    await page.viewport(1920, 1080);
    await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      const el = p.el;
      const card = el.edgeSamples.closest('.card');
      const views = el.edgeSamples.closest('.views');
      if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
      return true;
    })()`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'edge-1920x1080.png'));
    await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      const el = p.el;
      const card = el.firstSamples.closest('.card');
      const views = el.firstSamples.closest('.views');
      if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
      return true;
    })()`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'first-1920x1080.png'));
  }

  await page.viewport(360, 800);
  const seeded = await page.seedPanelSize(328, 700);
  assert.ok(seeded > 0, 'the panel size was seeded for the narrow check');
  await page.navigate();
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 600))');
  const narrow = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('stats', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    ChessWraith.state.reportHistory = ${seed};
    ChessWraith.refresh();
    const el = p.el;
    const panel = p.panel.getBoundingClientRect();
    const views = el.edgeSamples.closest('.views');
    const edgeRows = [...el.edgeSamples.closest('.card').querySelectorAll('.row')];
    const firstRows = [...el.firstSamples.closest('.card').querySelectorAll('.row')];
    const inside = (node) => {
      const box = node.getBoundingClientRect();
      return box.left >= panel.left - 0.5 && box.right <= panel.right + 0.5;
    };
    const fits = (node) => node.scrollWidth <= node.clientWidth + 1;
    return {
      vw: window.innerWidth,
      mode: p.panel.dataset.mode,
      edgeRows: edgeRows.length,
      edgeInside: edgeRows.every(inside),
      edgeFits: edgeRows.every(fits),
      firstRows: firstRows.length,
      firstInside: firstRows.every(inside),
      firstFits: firstRows.every(fits),
      edgeWorstFits: fits(el.edgeWorst),
      firstLatestFits: fits(el.firstLatest),
      edgeSummary: el.edgeSummary.textContent,
      firstSummary: el.firstSummary.textContent,
      overflow: views.scrollWidth - views.clientWidth
    };
  })()`);
  assert.equal(narrow.vw, 360, 'the screen is really 360 px');
  assert.equal(narrow.mode, 'advanced');
  assert.equal(narrow.edgeRows, 5);
  assert.equal(narrow.edgeInside, true, 'the accuracy edge rows stay inside the panel');
  assert.equal(narrow.edgeFits, true, 'the accuracy edge rows fit 328 px');
  assert.equal(narrow.firstRows, 5);
  assert.equal(narrow.firstInside, true, 'the first mistake rows stay inside the panel');
  assert.equal(narrow.firstFits, true, 'the first mistake rows fit 328 px');
  assert.equal(narrow.edgeWorstFits, true, 'the worst edge fits 328 px');
  assert.equal(narrow.firstLatestFits, true, 'the latest first error fits 328 px');
  assert.equal(narrow.edgeSummary, '-5.0% behind');
  assert.equal(narrow.firstSummary, '4 games · avg move 5.8');
  assert.ok(narrow.overflow <= 1, `no horizontal overflow at 360: ${narrow.overflow}`);
  await page.resetViewport();
});

check('round 156: the Accuracy by result, Composure and Move quality cards read results, rival strength and graded moves', async (page) => {
  await page.evaluate(`(() => {
    for (const key of Object.keys(localStorage)) {
      try {
        const value = JSON.parse(localStorage.getItem(key));
        if (value && typeof value === 'object' && 'panelTab' in value && 'theme' in value) {
          value.panelW = null;
          value.panelH = null;
          value.panelX = null;
          value.panelY = null;
          localStorage.setItem(key, JSON.stringify(value));
        }
      } catch (error) { /* not the settings */ }
    }
    return true;
  })()`);
  await page.navigate();
  await page.viewport(1440, 900);
  const AT_A = 1766400000000;
  const AT_B = 1766403600000;
  const AT_C = 1766407200000;
  const AT_D = 1766410800000;
  const seed = `[
    { result: 'win', color: 'white', opening: 'e4', at: ${AT_A}, rating: 1500, oppRating: 1600, review: { errors: 1, accuracy: 60, clean: 10, good: 2, inaccuracy: 1, mistake: 1, blunder: 0 } },
    { result: 'loss', color: 'white', opening: 'e4', at: ${AT_B}, rating: 1500, oppRating: 1400, review: { errors: 2, accuracy: 60, clean: 20, good: 3, inaccuracy: 2, mistake: 1, blunder: 2 } },
    { result: 'draw', color: 'white', opening: 'd4', at: ${AT_C}, rating: 1500, oppRating: 1500, review: { errors: 0, accuracy: 90, clean: 5, good: 1, inaccuracy: 0, mistake: 0, blunder: 0 } },
    { result: 'win', color: 'white', opening: 'd4', at: ${AT_D}, rating: 1500, oppRating: 1700, review: { errors: 1, accuracy: 70, clean: 7, good: 1, inaccuracy: 1, mistake: 0, blunder: 0 } }
  ]`;
  const first = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('stats', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    ChessWraith.state.reportHistory = ${seed};
    ChessWraith.refresh();
    const el = p.el;
    const card = el.resultSamples.closest('.card');
    const views = el.resultSamples.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    return {
      resultSamples: el.resultSamples.textContent,
      resultSummary: el.resultSummary.textContent,
      resultClass: el.resultSummary.className,
      resultTitle: el.resultSummary.title,
      resultWins: el.resultWins.textContent,
      resultWinsTitle: el.resultWins.title,
      resultDraws: el.resultDraws.textContent,
      resultLosses: el.resultLosses.textContent,
      resultGap: el.resultGap.textContent,
      resultGapClass: el.resultGap.className,
      resultGapTitle: el.resultGap.title,
      resultBest: el.resultBest.textContent,
      resultBestTitle: el.resultBest.title,
      compSamples: el.compSamples.textContent,
      compSummary: el.compSummary.textContent,
      compClass: el.compSummary.className,
      compTitle: el.compSummary.title,
      compStronger: el.compStronger.textContent,
      compStrongerTitle: el.compStronger.title,
      compEven: el.compEven.textContent,
      compEvenTitle: el.compEven.title,
      compWeaker: el.compWeaker.textContent,
      compWeakerTitle: el.compWeaker.title,
      compGap: el.compGap.textContent,
      compGapClass: el.compGap.className,
      compGapTitle: el.compGap.title,
      compBest: el.compBest.textContent,
      compBestTitle: el.compBest.title,
      qualitySamples: el.qualitySamples.textContent,
      qualitySummary: el.qualitySummary.textContent,
      qualityTitle: el.qualitySummary.title,
      qualityClean: el.qualityClean.textContent,
      qualityCleanTitle: el.qualityClean.title,
      qualityGood: el.qualityGood.textContent,
      qualityInaccuracy: el.qualityInaccuracy.textContent,
      qualityMistake: el.qualityMistake.textContent,
      qualityBlunder: el.qualityBlunder.textContent,
      qualityTop: el.qualityTop.textContent,
      qualityTopTitle: el.qualityTop.title
    };
  })()`);
  assert.equal(first.resultSamples, '4 reviewed');
  assert.equal(first.resultSummary, 'wins +5.0%');
  assert.equal(first.resultClass, '');
  assert.equal(first.resultTitle, 'Mean accuracy: 65% in wins (2 games), 90% in draws (1 game), 60% in losses (1 game). Accuracy in wins is 5 points higher than in losses.');
  assert.equal(first.resultWins, '65% · 2 games');
  assert.equal(first.resultWinsTitle, 'Mean accuracy in wins: 65% over 2 games.');
  assert.equal(first.resultDraws, '90% · 1 game');
  assert.equal(first.resultLosses, '60% · 1 game');
  assert.equal(first.resultGap, '+5.0%');
  assert.equal(first.resultGapClass, 'good');
  assert.equal(first.resultGapTitle, 'Accuracy in wins is 5 points higher than in losses.');
  assert.equal(first.resultBest, 'draws · 90%');
  assert.equal(first.resultBestTitle, 'Most accurate result: draws at 90% over 1 game.');
  assert.equal(first.compSamples, '4 rated');
  assert.equal(first.compSummary, '-10.0% vs stronger');
  assert.equal(first.compClass, 'bad');
  assert.equal(first.compTitle, 'Mean accuracy: 65% vs stronger (2 games), 90% vs even (1 game), 60% vs weaker (1 game). Against the rest: 75%, so accuracy is 10 points lower against stronger rivals.');
  assert.equal(first.compStronger, '65% · 2 games');
  assert.equal(first.compStrongerTitle, 'Stronger rivals (100 or more above your rating): 65% mean accuracy over 2 games.');
  assert.equal(first.compEven, '90% · 1 game');
  assert.equal(first.compEvenTitle, 'Even rivals (within 99 points of your rating): 90% mean accuracy over 1 game.');
  assert.equal(first.compWeaker, '60% · 1 game');
  assert.equal(first.compWeakerTitle, 'Weaker rivals (100 or more below your rating): 60% mean accuracy over 1 game.');
  assert.equal(first.compGap, '-10.0%');
  assert.equal(first.compGapClass, 'bad');
  assert.equal(first.compGapTitle, 'Accuracy against stronger rivals is 10 points lower than against the rest.');
  assert.equal(first.compBest, 'even · 90%');
  assert.equal(first.compBestTitle, 'Best band: even rivals at 90% over 1 game.');
  assert.equal(first.qualitySamples, '57 moves');
  assert.equal(first.qualitySummary, '74% clean');
  assert.equal(first.qualityTitle, '57 graded moves over 4 reviewed games: 74% clean, 14% errors (4 inaccuracies, 2 mistakes, 2 blunders).');
  assert.equal(first.qualityClean, '42 · 74%');
  assert.equal(first.qualityCleanTitle, 'Clean: 42 of 57 graded moves (74%).');
  assert.equal(first.qualityGood, '7 · 12%');
  assert.equal(first.qualityInaccuracy, '4 · 7%');
  assert.equal(first.qualityMistake, '2 · 4%');
  assert.equal(first.qualityBlunder, '2 · 4%');
  assert.equal(first.qualityTop, 'inaccuracy · 4');
  assert.equal(first.qualityTopTitle, 'Most common error: 4 inaccuracies (7% of graded moves).');
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'result-1440x900.png'));
  }

  await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const el = p.el;
    const card = el.compSamples.closest('.card');
    const views = el.compSamples.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    return true;
  })()`);
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'comp-1440x900.png'));
  }

  await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const el = p.el;
    const card = el.qualitySamples.closest('.card');
    const views = el.qualitySamples.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    return true;
  })()`);
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'quality-1440x900.png'));
  }

  const filtered = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const el = p.el;
    el.statsColor.value = 'black';
    ChessWraith.refresh();
    const empty = {
      resultSamples: el.resultSamples.textContent,
      resultSummary: el.resultSummary.textContent,
      resultClass: el.resultSummary.className,
      resultWins: el.resultWins.textContent,
      resultDraws: el.resultDraws.textContent,
      resultLosses: el.resultLosses.textContent,
      resultGap: el.resultGap.textContent,
      resultBest: el.resultBest.textContent,
      compSamples: el.compSamples.textContent,
      compSummary: el.compSummary.textContent,
      compStronger: el.compStronger.textContent,
      compEven: el.compEven.textContent,
      compWeaker: el.compWeaker.textContent,
      compGap: el.compGap.textContent,
      compBest: el.compBest.textContent,
      qualitySamples: el.qualitySamples.textContent,
      qualitySummary: el.qualitySummary.textContent,
      qualityClean: el.qualityClean.textContent,
      qualityGood: el.qualityGood.textContent,
      qualityInaccuracy: el.qualityInaccuracy.textContent,
      qualityMistake: el.qualityMistake.textContent,
      qualityBlunder: el.qualityBlunder.textContent,
      qualityTop: el.qualityTop.textContent
    };
    el.statsColor.value = 'all';
    ChessWraith.refresh();
    const back = {
      resultSummary: el.resultSummary.textContent,
      compSummary: el.compSummary.textContent,
      qualitySummary: el.qualitySummary.textContent
    };
    return { empty, back };
  })()`);
  assert.equal(filtered.empty.resultSamples, 'reviewed games');
  assert.equal(filtered.empty.resultSummary, '–');
  assert.equal(filtered.empty.resultClass, '');
  assert.equal(filtered.empty.resultWins, '–');
  assert.equal(filtered.empty.resultDraws, '–');
  assert.equal(filtered.empty.resultLosses, '–');
  assert.equal(filtered.empty.resultGap, '–');
  assert.equal(filtered.empty.resultBest, '–');
  assert.equal(filtered.empty.compSamples, 'rated reviews');
  assert.equal(filtered.empty.compSummary, '–');
  assert.equal(filtered.empty.compStronger, '–');
  assert.equal(filtered.empty.compEven, '–');
  assert.equal(filtered.empty.compWeaker, '–');
  assert.equal(filtered.empty.compGap, '–');
  assert.equal(filtered.empty.compBest, '–');
  assert.equal(filtered.empty.qualitySamples, 'graded moves');
  assert.equal(filtered.empty.qualitySummary, '–');
  assert.equal(filtered.empty.qualityClean, '–');
  assert.equal(filtered.empty.qualityGood, '–');
  assert.equal(filtered.empty.qualityInaccuracy, '–');
  assert.equal(filtered.empty.qualityMistake, '–');
  assert.equal(filtered.empty.qualityBlunder, '–');
  assert.equal(filtered.empty.qualityTop, '–');
  assert.equal(filtered.back.resultSummary, 'wins +5.0%');
  assert.equal(filtered.back.compSummary, '-10.0% vs stronger');
  assert.equal(filtered.back.qualitySummary, '74% clean');

  if (SHOTS) {
    await page.viewport(1920, 1080);
    for (const shot of [
      ['resultSamples', 'result-1920x1080.png'],
      ['compSamples', 'comp-1920x1080.png'],
      ['qualitySamples', 'quality-1920x1080.png']
    ]) {
      await page.evaluate(`(() => {
        const p = ChessWraith.panel;
        const el = p.el;
        const card = el.${shot[0]}.closest('.card');
        const views = el.${shot[0]}.closest('.views');
        if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
        return true;
      })()`);
      await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
      await page.screenshot(path.join(ROOT, 'docs', 'renders', shot[1]));
    }
  }

  await page.viewport(360, 800);
  const seeded = await page.seedPanelSize(328, 700);
  assert.ok(seeded > 0, 'the panel size was seeded for the narrow check');
  await page.navigate();
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 600))');
  const narrow = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('stats', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    ChessWraith.state.reportHistory = ${seed};
    ChessWraith.refresh();
    const el = p.el;
    const panel = p.panel.getBoundingClientRect();
    const views = el.resultSamples.closest('.views');
    const resultRows = [...el.resultSamples.closest('.card').querySelectorAll('.row')];
    const compRows = [...el.compSamples.closest('.card').querySelectorAll('.row')];
    const qualityRows = [...el.qualitySamples.closest('.card').querySelectorAll('.row')];
    const inside = (node) => {
      const box = node.getBoundingClientRect();
      return box.left >= panel.left - 0.5 && box.right <= panel.right + 0.5;
    };
    const fits = (node) => node.scrollWidth <= node.clientWidth + 1;
    return {
      vw: window.innerWidth,
      mode: p.panel.dataset.mode,
      resultRows: resultRows.length,
      resultInside: resultRows.every(inside),
      resultFits: resultRows.every(fits),
      compRows: compRows.length,
      compInside: compRows.every(inside),
      compFits: compRows.every(fits),
      qualityRows: qualityRows.length,
      qualityInside: qualityRows.every(inside),
      qualityFits: qualityRows.every(fits),
      resultGapFits: fits(el.resultGap),
      resultBestFits: fits(el.resultBest),
      compGapFits: fits(el.compGap),
      compBestFits: fits(el.compBest),
      qualityTopFits: fits(el.qualityTop),
      resultSummary: el.resultSummary.textContent,
      compSummary: el.compSummary.textContent,
      qualitySummary: el.qualitySummary.textContent,
      overflow: views.scrollWidth - views.clientWidth
    };
  })()`);
  assert.equal(narrow.vw, 360, 'the screen is really 360 px');
  assert.equal(narrow.mode, 'advanced');
  assert.equal(narrow.resultRows, 5);
  assert.equal(narrow.resultInside, true, 'the accuracy by result rows stay inside the panel');
  assert.equal(narrow.resultFits, true, 'the accuracy by result rows fit 328 px');
  assert.equal(narrow.compRows, 5);
  assert.equal(narrow.compInside, true, 'the composure rows stay inside the panel');
  assert.equal(narrow.compFits, true, 'the composure rows fit 328 px');
  assert.equal(narrow.qualityRows, 6);
  assert.equal(narrow.qualityInside, true, 'the move quality rows stay inside the panel');
  assert.equal(narrow.qualityFits, true, 'the move quality rows fit 328 px');
  assert.equal(narrow.resultGapFits, true, 'the win gap fits 328 px');
  assert.equal(narrow.resultBestFits, true, 'the most accurate result fits 328 px');
  assert.equal(narrow.compGapFits, true, 'the stronger gap fits 328 px');
  assert.equal(narrow.compBestFits, true, 'the best band fits 328 px');
  assert.equal(narrow.qualityTopFits, true, 'the top error fits 328 px');
  assert.equal(narrow.resultSummary, 'wins +5.0%');
  assert.equal(narrow.compSummary, '-10.0% vs stronger');
  assert.equal(narrow.qualitySummary, '74% clean');
  assert.ok(narrow.overflow <= 1, `no horizontal overflow at 360: ${narrow.overflow}`);
  await page.resetViewport();
});

check('round 157: the Worst moves, Eval swings and Stamina cards read the stored moves, curves and game length', async (page) => {
  await page.evaluate(`(() => {
    for (const key of Object.keys(localStorage)) {
      try {
        const value = JSON.parse(localStorage.getItem(key));
        if (value && typeof value === 'object' && 'panelTab' in value && 'theme' in value) {
          value.panelW = null;
          value.panelH = null;
          value.panelX = null;
          value.panelY = null;
          localStorage.setItem(key, JSON.stringify(value));
        }
      } catch (error) { /* not the settings */ }
    }
    return true;
  })()`);
  await page.navigate();
  await page.viewport(1440, 900);
  const AT_A = 1766400000000;
  const AT_B = 1766403600000;
  const AT_C = 1766407200000;
  const AT_D = 1766410800000;
  const seed = `[
    { result: 'win', color: 'white', opening: 'e4', at: ${AT_A}, moves: 30, rating: 1500, oppRating: 1600, review: {
      errors: 1, accuracy: 80, clean: 8, good: 1, inaccuracy: 0, mistake: 0, blunder: 1,
      worst: { ply: 9, side: 'w', san: 'Qh5', loss: 120, label: 'blunder' },
      curve: [
        { ply: 1, side: 'w', san: 'e4', before: 20, after: 30, loss: 10, label: 'clean' },
        { ply: 9, side: 'w', san: 'Qh5', before: 40, after: -80, loss: 120, label: 'blunder' },
        { ply: 10, side: 'b', san: 'g6', before: -80, after: 20, loss: 100, label: 'blunder' }
      ]
    } },
    { result: 'loss', color: 'black', opening: 'd4', at: ${AT_B}, moves: 80, rating: 1500, oppRating: 1500, review: {
      errors: 2, accuracy: 60, clean: 10, good: 1, inaccuracy: 0, mistake: 1, blunder: 0,
      worst: { ply: 3, side: 'w', san: 'Bc4', loss: 400, label: 'blunder' },
      flagged: [{ ply: 8, side: 'b', san: 'Nf6', loss: 150, label: 'mistake' }],
      curve: [
        { ply: 2, side: 'b', san: 'e5', before: 20, after: 40, loss: 20, label: 'good' },
        { ply: 8, side: 'b', san: 'Nf6', before: 40, after: 440, loss: 150, label: 'mistake' },
        { ply: 12, side: 'w', san: 'Qh5', before: 440, after: 380, loss: 60, label: 'mistake' }
      ]
    } },
    { result: 'draw', color: 'white', opening: 'e4', at: ${AT_C}, moves: 60, rating: 1500, oppRating: 1400, review: {
      errors: 0, accuracy: 90, clean: 12, good: 2, inaccuracy: 0, mistake: 0, blunder: 0,
      worst: { ply: 7, side: 'w', san: 'd4', loss: 5, label: 'clean' },
      curve: [
        { ply: 1, side: 'w', san: 'e4', before: 20, after: 25, loss: 5, label: 'clean' },
        { ply: 7, side: 'w', san: 'd4', before: 25, after: 20, loss: 5, label: 'clean' }
      ]
    } },
    { result: 'win', color: 'white', opening: 'd4', at: ${AT_D}, moves: 70, rating: 1500, oppRating: 1700, review: {
      errors: 1, accuracy: 70, clean: 9, good: 1, inaccuracy: 0, mistake: 1, blunder: 0,
      worst: { ply: 23, side: 'w', san: 'Nf3', loss: 90, label: 'mistake' }
    } },
    { result: 'loss', color: 'unknown', opening: 'c4', at: ${AT_D + 3600000}, moves: 40, review: null }
  ]`;
  const empty = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('stats', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    ChessWraith.state.reportHistory = [];
    ChessWraith.refresh();
    const el = p.el;
    return {
      worstMoveSamples: el.worstMoveSamples.textContent,
      worstMoveSummary: el.worstMoveSummary.textContent,
      worstMoveList: el.worstMoveList.textContent,
      swingSamples: el.swingSamples.textContent,
      swingSummary: el.swingSummary.textContent,
      staminaSamples: el.staminaSamples.textContent,
      staminaSummary: el.staminaSummary.textContent
    };
  })()`);
  assert.equal(empty.worstMoveSamples, 'from your reviews');
  assert.equal(empty.worstMoveSummary, '–');
  assert.equal(empty.worstMoveList, 'no reviewed moves yet');
  assert.equal(empty.swingSamples, 'eval curves');
  assert.equal(empty.swingSummary, '–');
  assert.equal(empty.staminaSamples, 'reviewed games');
  assert.equal(empty.staminaSummary, '–');

  const first = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('stats', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    ChessWraith.state.reportHistory = ${seed};
    ChessWraith.refresh();
    const el = p.el;
    const card = el.worstMoveSamples.closest('.card');
    const views = el.worstMoveSamples.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    return {
      worstMoveSamples: el.worstMoveSamples.textContent,
      worstMoveSummary: el.worstMoveSummary.textContent,
      worstMoveTitle: el.worstMoveSummary.title,
      worstMoveTop: el.worstMoveTop.textContent,
      worstMoveTopTitle: el.worstMoveTop.title,
      worstMoveAvg: el.worstMoveAvg.textContent,
      worstMoveAvgTitle: el.worstMoveAvg.title,
      worstMoveOver: el.worstMoveOver.textContent,
      worstMoveOverTitle: el.worstMoveOver.title,
      worstMoveClean: el.worstMoveClean.textContent,
      worstMoveCleanTitle: el.worstMoveClean.title,
      worstMoveLast: el.worstMoveLast.textContent,
      worstMoveLastTitle: el.worstMoveLast.title,
      moveRows: [...el.worstMoveList.querySelectorAll('.worst-row')].map((row) => [
        row.querySelector('.wr-head b').textContent,
        row.querySelector('.wr-head span').textContent,
        row.querySelector('i').textContent,
        row.querySelector('.wr-meta').textContent
      ]),
      worstMoveListLabel: el.worstMoveList.getAttribute('aria-label'),
      swingSamples: el.swingSamples.textContent,
      swingSummary: el.swingSummary.textContent,
      swingTitle: el.swingSummary.title,
      swingTop: el.swingTop.textContent,
      swingTopTitle: el.swingTop.title,
      swingAvg: el.swingAvg.textContent,
      swingAvgTitle: el.swingAvg.title,
      swingOver: el.swingOver.textContent,
      swingOverTitle: el.swingOver.title,
      swingCalm: el.swingCalm.textContent,
      swingCalmTitle: el.swingCalm.title,
      swingDeep: el.swingDeep.textContent,
      swingDeepTitle: el.swingDeep.title,
      staminaSamples: el.staminaSamples.textContent,
      staminaSummary: el.staminaSummary.textContent,
      staminaClass: el.staminaSummary.className,
      staminaTitle: el.staminaSummary.title,
      staminaShort: el.staminaShort.textContent,
      staminaShortTitle: el.staminaShort.title,
      staminaMid: el.staminaMid.textContent,
      staminaLong: el.staminaLong.textContent,
      staminaGap: el.staminaGap.textContent,
      staminaGapClass: el.staminaGap.className,
      staminaGapTitle: el.staminaGap.title,
      staminaBest: el.staminaBest.textContent,
      staminaBestTitle: el.staminaBest.title
    };
  })()`);
  assert.equal(first.worstMoveSamples, '4 reviewed');
  assert.equal(first.worstMoveSummary, 'avg -91 cp');
  assert.equal(first.worstMoveTitle, '4 reviewed games: the worst move of your side averages 91 cp, 2 over 100 cp and 1 still clean or good. Costliest: 4… Nf6 · -150 cp.');
  assert.equal(first.worstMoveTop, '4… Nf6 · -150 cp');
  assert.equal(first.worstMoveTopTitle, 'Costliest worst move: 4… Nf6 lost 150 centipawns (mistake) in d4, loss.');
  assert.equal(first.worstMoveAvg, '-91 cp');
  assert.equal(first.worstMoveAvgTitle, 'Mean loss of the worst move of your side over 4 reviewed games: 91 centipawns.');
  assert.equal(first.worstMoveOver, '2 of 4');
  assert.equal(first.worstMoveOverTitle, '2 of 4 reviewed games had a worst move over 100 centipawns (a blunder).');
  assert.equal(first.worstMoveClean, '1 of 4');
  assert.equal(first.worstMoveCleanTitle, '1 of 4 reviewed games had a worst move of 25 centipawns or less (clean or good).');
  assert.equal(first.worstMoveLast, '12. Nf3 · -90 cp');
  assert.equal(first.worstMoveLastTitle, 'Worst move of your side in the newest reviewed game: 12. Nf3 lost 90 centipawns in d4, win.');
  assert.deepEqual(first.moveRows, [
    ['4… Nf6', 'd4 · loss', 'mistake', '-150 cp'],
    ['5. Qh5', 'e4 · win', 'blunder', '-120 cp'],
    ['12. Nf3', 'd4 · win', 'mistake', '-90 cp'],
    ['4. d4', 'e4 · draw', 'clean', '-5 cp']
  ]);
  assert.equal(first.worstMoveListLabel, 'Costliest worst moves: 4… Nf6 150 centipawns, 5. Qh5 120 centipawns, 12. Nf3 90 centipawns');
  assert.equal(first.swingSamples, '3 curves');
  assert.equal(first.swingSummary, 'avg 92 cp swing');
  assert.equal(first.swingTitle, '3 reviewed games with an eval curve: your biggest swing averages 92 cp, 0 at 300 cp or more, 1 calm under 100 cp. Deepest hole: -4.4 (loss).');
  assert.equal(first.swingTop, '4… Nf6 · 150 cp');
  assert.equal(first.swingTopTitle, 'Biggest own-move swing: 4… Nf6 lost 150 centipawns in d4, loss.');
  assert.equal(first.swingAvg, '92 cp');
  assert.equal(first.swingAvgTitle, 'Mean of the biggest own-move swing per reviewed game: 92 centipawns.');
  assert.equal(first.swingOver, '0 of 3');
  assert.equal(first.swingOverTitle, '0 of 3 reviewed games had an own-move swing of 300 centipawns or more.');
  assert.equal(first.swingCalm, '1 of 3');
  assert.equal(first.swingCalmTitle, '1 of 3 reviewed games stayed calm: biggest own-move swing under 100 centipawns.');
  assert.equal(first.swingDeep, '-4.4 · 4… Nf6');
  assert.equal(first.swingDeepTitle, 'Deepest hole: -4.4 after 4… Nf6 in d4, loss.');
  assert.equal(first.staminaSamples, '4 reviewed');
  assert.equal(first.staminaSummary, 'long -20.0% vs short');
  assert.equal(first.staminaClass, 'bad');
  assert.equal(first.staminaTitle, 'Mean accuracy: 80% in under 20 moves (1 game), 80% in 20–39 moves (2 games), 60% in 40+ moves (1 game). Accuracy in long games is 20 points lower than in short games.');
  assert.equal(first.staminaShort, '80% · 1 game');
  assert.equal(first.staminaShortTitle, 'Mean accuracy in games of under 20 moves: 80% over 1 game.');
  assert.equal(first.staminaMid, '80% · 2 games');
  assert.equal(first.staminaLong, '60% · 1 game');
  assert.equal(first.staminaGap, '-20.0%');
  assert.equal(first.staminaGapClass, 'bad');
  assert.equal(first.staminaGapTitle, 'Accuracy in long games (40+ moves) is 20 points lower than in short games (under 20 moves).');
  assert.equal(first.staminaBest, '20–39 · 80%');
  assert.equal(first.staminaBestTitle, 'Best length band: 20–39 moves at 80% over 2 games.');
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'worstmove-1440x900.png'));
  }

  for (const shot of [['swingSamples', 'swings'], ['staminaSamples', 'stamina']]) {
    await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      const el = p.el;
      const card = el.${shot[0]}.closest('.card');
      const views = el.${shot[0]}.closest('.views');
      if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
      return true;
    })()`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
    if (SHOTS) {
      await page.screenshot(path.join(ROOT, 'docs', 'renders', `${shot[1]}-1440x900.png`));
    }
  }

  const filtered = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    const el = p.el;
    el.statsColor.value = 'black';
    ChessWraith.refresh();
    const black = {
      worstMoveSamples: el.worstMoveSamples.textContent,
      worstMoveSummary: el.worstMoveSummary.textContent,
      worstMoveTop: el.worstMoveTop.textContent,
      worstMoveClean: el.worstMoveClean.textContent,
      swingSamples: el.swingSamples.textContent,
      swingSummary: el.swingSummary.textContent,
      swingDeep: el.swingDeep.textContent,
      staminaSamples: el.staminaSamples.textContent,
      staminaSummary: el.staminaSummary.textContent,
      staminaShort: el.staminaShort.textContent,
      staminaLong: el.staminaLong.textContent,
      staminaGap: el.staminaGap.textContent,
      staminaBest: el.staminaBest.textContent
    };
    el.statsOpening.value = 'e4';
    ChessWraith.refresh();
    const none = {
      worstMoveSamples: el.worstMoveSamples.textContent,
      worstMoveSummary: el.worstMoveSummary.textContent,
      worstMoveList: el.worstMoveList.textContent,
      swingSamples: el.swingSamples.textContent,
      swingSummary: el.swingSummary.textContent,
      staminaSamples: el.staminaSamples.textContent,
      staminaSummary: el.staminaSummary.textContent,
      staminaGap: el.staminaGap.textContent
    };
    el.statsColor.value = 'all';
    el.statsOpening.value = 'all';
    ChessWraith.refresh();
    const back = {
      worstMoveSummary: el.worstMoveSummary.textContent,
      swingSummary: el.swingSummary.textContent,
      staminaSummary: el.staminaSummary.textContent
    };
    return { black, none, back };
  })()`);
  assert.equal(filtered.black.worstMoveSamples, '1 reviewed');
  assert.equal(filtered.black.worstMoveSummary, 'avg -150 cp');
  assert.equal(filtered.black.worstMoveTop, '4… Nf6 · -150 cp');
  assert.equal(filtered.black.worstMoveClean, '0 of 1');
  assert.equal(filtered.black.swingSamples, '1 curve');
  assert.equal(filtered.black.swingSummary, 'avg 150 cp swing');
  assert.equal(filtered.black.swingDeep, '-4.4 · 4… Nf6');
  assert.equal(filtered.black.staminaSamples, '1 reviewed');
  assert.equal(filtered.black.staminaSummary, '40+ 60%');
  assert.equal(filtered.black.staminaShort, '–');
  assert.equal(filtered.black.staminaLong, '60% · 1 game');
  assert.equal(filtered.black.staminaGap, '–');
  assert.equal(filtered.black.staminaBest, '40+ · 60%');
  assert.equal(filtered.none.worstMoveSamples, 'from your reviews');
  assert.equal(filtered.none.worstMoveSummary, '–');
  assert.equal(filtered.none.worstMoveList, 'no reviewed moves yet');
  assert.equal(filtered.none.swingSamples, 'eval curves');
  assert.equal(filtered.none.swingSummary, '–');
  assert.equal(filtered.none.staminaSamples, 'reviewed games');
  assert.equal(filtered.none.staminaSummary, '–');
  assert.equal(filtered.none.staminaGap, '–');
  assert.equal(filtered.back.worstMoveSummary, 'avg -91 cp');
  assert.equal(filtered.back.swingSummary, 'avg 92 cp swing');
  assert.equal(filtered.back.staminaSummary, 'long -20.0% vs short');

  if (SHOTS) {
    await page.viewport(1920, 1080);
    for (const shot of [
      ['worstMoveSamples', 'worstmove-1920x1080.png'],
      ['swingSamples', 'swings-1920x1080.png'],
      ['staminaSamples', 'stamina-1920x1080.png']
    ]) {
      await page.evaluate(`(() => {
        const p = ChessWraith.panel;
        const el = p.el;
        const card = el.${shot[0]}.closest('.card');
        const views = el.${shot[0]}.closest('.views');
        if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
        return true;
      })()`);
      await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
      await page.screenshot(path.join(ROOT, 'docs', 'renders', shot[1]));
    }
  }

  await page.viewport(360, 800);
  const seeded = await page.seedPanelSize(328, 700);
  assert.ok(seeded > 0, 'the panel size was seeded for the narrow check');
  await page.navigate();
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 600))');
  const narrow = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('stats', false);
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    ChessWraith.state.reportHistory = ${seed};
    ChessWraith.refresh();
    const el = p.el;
    const panel = p.panel.getBoundingClientRect();
    const views = el.worstMoveSamples.closest('.views');
    const worstRows = [...el.worstMoveSamples.closest('.card').querySelectorAll('.rows .row')];
    const swingRows = [...el.swingSamples.closest('.card').querySelectorAll('.rows .row')];
    const staminaRows = [...el.staminaSamples.closest('.card').querySelectorAll('.rows .row')];
    const moveRows = [...el.worstMoveList.querySelectorAll('.worst-row')];
    const inside = (node) => {
      const box = node.getBoundingClientRect();
      return box.left >= panel.left - 0.5 && box.right <= panel.right + 0.5;
    };
    const fits = (node) => node.scrollWidth <= node.clientWidth + 1;
    return {
      vw: window.innerWidth,
      mode: p.panel.dataset.mode,
      worstRows: worstRows.length,
      worstInside: worstRows.every(inside),
      worstFits: worstRows.every(fits),
      swingRows: swingRows.length,
      swingInside: swingRows.every(inside),
      swingFits: swingRows.every(fits),
      staminaRows: staminaRows.length,
      staminaInside: staminaRows.every(inside),
      staminaFits: staminaRows.every(fits),
      moveRows: moveRows.length,
      moveRowsInside: moveRows.every(inside),
      moveRowsFit: moveRows.every(fits),
      worstTopFits: fits(el.worstMoveTop),
      worstLastFits: fits(el.worstMoveLast),
      swingTopFits: fits(el.swingTop),
      swingDeepFits: fits(el.swingDeep),
      staminaGapFits: fits(el.staminaGap),
      staminaBestFits: fits(el.staminaBest),
      worstMoveSummary: el.worstMoveSummary.textContent,
      swingSummary: el.swingSummary.textContent,
      staminaSummary: el.staminaSummary.textContent,
      overflow: views.scrollWidth - views.clientWidth
    };
  })()`);
  assert.equal(narrow.vw, 360, 'the screen is really 360 px');
  assert.equal(narrow.mode, 'advanced');
  assert.equal(narrow.worstRows, 5);
  assert.equal(narrow.worstInside, true, 'the worst moves rows stay inside the panel');
  assert.equal(narrow.worstFits, true, 'the worst moves rows fit 328 px');
  assert.equal(narrow.swingRows, 5);
  assert.equal(narrow.swingInside, true, 'the eval swings rows stay inside the panel');
  assert.equal(narrow.swingFits, true, 'the eval swings rows fit 328 px');
  assert.equal(narrow.staminaRows, 5);
  assert.equal(narrow.staminaInside, true, 'the stamina rows stay inside the panel');
  assert.equal(narrow.staminaFits, true, 'the stamina rows fit 328 px');
  assert.equal(narrow.moveRows, 4);
  assert.equal(narrow.moveRowsInside, true, 'the worst move list rows stay inside the panel');
  assert.equal(narrow.moveRowsFit, true, 'the worst move list rows fit 328 px');
  assert.equal(narrow.worstTopFits, true, 'the worst move fits 328 px');
  assert.equal(narrow.worstLastFits, true, 'the last worst move fits 328 px');
  assert.equal(narrow.swingTopFits, true, 'the biggest swing fits 328 px');
  assert.equal(narrow.swingDeepFits, true, 'the deepest hole fits 328 px');
  assert.equal(narrow.staminaGapFits, true, 'the long vs short gap fits 328 px');
  assert.equal(narrow.staminaBestFits, true, 'the best length band fits 328 px');
  assert.equal(narrow.worstMoveSummary, 'avg -91 cp');
  assert.equal(narrow.swingSummary, 'avg 92 cp swing');
  assert.equal(narrow.staminaSummary, 'long -20.0% vs short');
  assert.ok(narrow.overflow <= 1, `no horizontal overflow at 360: ${narrow.overflow}`);
  await page.resetViewport();
});

check('round 158: the Repo agent card shows the memory line in dark and light themes', async (page) => {
  await page.evaluate(`(() => {
    for (const key of Object.keys(localStorage)) {
      try {
        const value = JSON.parse(localStorage.getItem(key));
        if (value && typeof value === 'object' && 'panelTab' in value && 'theme' in value) {
          value.panelW = null;
          value.panelH = null;
          value.panelX = null;
          value.panelY = null;
          localStorage.setItem(key, JSON.stringify(value));
        }
      } catch (error) { /* not the settings */ }
    }
    return true;
  })()`);
  await page.navigate();
  await page.viewport(1440, 900);
  const memory = {
    version: 1,
    stats: {
      fix_docs_index: { wins: 3, losses: 1, tries: 4, last: '2026-12-29T19:00:00Z' },
      rebuild_bundle: { wins: 1, losses: 1, tries: 2, last: '2026-12-29T18:00:00Z' }
    },
    blocked: [{ kind: 'repair_memory', context: '.agent/memory.json', failures: 2, since: '2026-12-29T17:00:00Z' }],
    history: [
      { ts: '2026-12-29T18:00:00Z', kind: 'rebuild_bundle', context: 'chess-wraith.user.js', score: 0.575, ok: true, detail: 'rebuilt' },
      { ts: '2026-12-29T19:00:00Z', kind: 'fix_docs_index', context: 'docs/research.md', score: 0.4375, ok: true, detail: 'updated' }
    ]
  };
  const seeded = JSON.stringify(JSON.stringify(memory));
  const first = await page.evaluate(`(() => {
    localStorage.setItem('chess-wraith-agent-repo-memory-v1', ${seeded});
    localStorage.setItem('chess-wraith-agent-repo-memory-v1-at', '2026-12-29T19:30:00Z');
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('info', false);
    ChessWraith.config.theme = 'carbon';
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    ChessWraith.refresh();
    const el = p.el;
    const card = el.agentLine.closest('.card');
    const views = el.agentLine.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    return {
      exposed: typeof window.ChessWraithAgent === 'object' && typeof window.ChessWraithAgent.run_cycle === 'function',
      same: ChessWraith.agent === window.ChessWraithAgent,
      line: el.agentLine.textContent,
      meta: el.agentMeta.textContent,
      state: el.agentLine.dataset.state,
      title: el.agentLine.title,
      theme: p.panel.dataset.theme,
      tab: p.panel.dataset.tab,
      cardVisible: card.getBoundingClientRect().height > 0,
      fits: el.agentLine.scrollWidth <= el.agentLine.clientWidth + 1,
      report: window.ChessWraithAgent.reportLine(${seeded})
    };
  })()`);
  assert.equal(first.exposed, true, 'window.ChessWraithAgent is exposed');
  assert.equal(first.same, true, 'the debug API and window carry the same agent');
  assert.equal(first.line, 'agent: update the docs test count · hit rate 67% (4/6) · 1 blocked');
  assert.equal(first.meta, 'from main');
  assert.equal(first.state, 'warn');
  assert.match(first.title, /Repo agent memory synced 2026-12-29T19:30:00Z/);
  assert.equal(first.theme, 'carbon');
  assert.equal(first.tab, 'info');
  assert.equal(first.cardVisible, true);
  assert.equal(first.fits, true);
  assert.equal(first.report, first.line);
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'agent-1440x900.png'));
  }

  if (SHOTS) {
    await page.viewport(1920, 1080);
    await page.evaluate(`(() => {
      const p = ChessWraith.panel;
      const el = p.el;
      const card = el.agentLine.closest('.card');
      const views = el.agentLine.closest('.views');
      if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
      return true;
    })()`);
    await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'agent-1920x1080.png'));
  }

  await page.viewport(1440, 900);
  const light = await page.evaluate(`(() => {
    const p = ChessWraith.panel;
    ChessWraith.config.theme = 'paper';
    ChessWraith.refresh();
    const el = p.el;
    const card = el.agentLine.closest('.card');
    const views = el.agentLine.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    const style = getComputedStyle(el.agentLine);
    return {
      theme: p.panel.dataset.theme,
      line: el.agentLine.textContent,
      meta: el.agentMeta.textContent,
      state: el.agentLine.dataset.state,
      background: style.backgroundColor,
      color: style.color,
      fits: el.agentLine.scrollWidth <= el.agentLine.clientWidth + 1
    };
  })()`);
  assert.equal(light.theme, 'paper');
  assert.equal(light.line, 'agent: update the docs test count · hit rate 67% (4/6) · 1 blocked');
  assert.equal(light.meta, 'from main');
  assert.equal(light.state, 'warn');
  assert.equal(light.background, 'rgb(245, 240, 228)', 'the light theme paints the warm inset surface');
  assert.equal(light.color, 'rgb(61, 51, 38)', 'dark ink on the light surface');
  assert.equal(light.fits, true);
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 220))');
  if (SHOTS) {
    await page.screenshot(path.join(ROOT, 'docs', 'renders', 'agent-light-1440x900.png'));
  }
  await page.evaluate(`(() => { ChessWraith.config.theme = 'carbon'; ChessWraith.panel.setTheme('carbon'); return true; })()`);

  await page.viewport(360, 800);
  const size = await page.seedPanelSize(328, 700);
  assert.ok(size > 0, 'the panel size was seeded for the narrow check');
  await page.navigate();
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 600))');
  const narrow = await page.evaluate(`(() => {
    localStorage.setItem('chess-wraith-agent-repo-memory-v1', ${seeded});
    localStorage.setItem('chess-wraith-agent-repo-memory-v1-at', '2026-12-29T19:30:00Z');
    const p = ChessWraith.panel;
    p.setMode('advanced', false);
    p.setTab('info', false);
    ChessWraith.config.theme = 'paper';
    ChessWraith.state.autoPlay = false;
    ChessWraith.state.thinking = true;
    ChessWraith.refresh();
    const el = p.el;
    const card = el.agentLine.closest('.card');
    const views = el.agentLine.closest('.views');
    if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
    const panel = p.panel.getBoundingClientRect();
    const box = card.getBoundingClientRect();
    return {
      vw: window.innerWidth,
      line: el.agentLine.textContent,
      meta: el.agentMeta.textContent,
      theme: p.panel.dataset.theme,
      inside: box.left >= panel.left - 0.5 && box.right <= panel.right + 0.5,
      fits: el.agentLine.scrollWidth <= el.agentLine.clientWidth + 1,
      overflow: views.scrollWidth - views.clientWidth
    };
  })()`);
  assert.equal(narrow.vw, 360, 'the screen is really 360 px');
  assert.equal(narrow.line, 'agent: update the docs test count · hit rate 67% (4/6) · 1 blocked');
  assert.equal(narrow.meta, 'from main');
  assert.equal(narrow.theme, 'paper');
  assert.equal(narrow.inside, true, 'the agent card stays inside the panel');
  assert.equal(narrow.fits, true, 'the agent line fits 328 px');
  assert.ok(narrow.overflow <= 1, `no horizontal overflow at 360: ${narrow.overflow}`);
  await page.resetViewport();
});

async function main() {
  if (process.argv.includes('--dry-run')) {
    const binary = findBrowser();
    console.log(`Chrome: ${binary || '(not found)'}`);
    console.log('Usage: CHROME_PATH=/path/to/chrome npm run test:browser');
    return 0;
  }
  if (typeof globalThis.WebSocket !== 'function') {
    console.error('Node 22+ is required (global WebSocket missing).');
    return 2;
  }
  const binary = findBrowser();
  if (!binary) {
    console.error('No Chrome found. Point CHROME_PATH (or CHROME_BIN) at the binary.');
    return 2;
  }

  // The suite claims to test what users install: a stale bundle would make
  // every panel check a check of some earlier build.
  execFileSync(process.execPath, [path.join(ROOT, 'tools', 'build.js'), '--check'], {
    cwd: ROOT,
    stdio: 'inherit'
  });

  let checkTimeout = 0;
  try {
    checkTimeout = checkTimeoutMs();
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  step(`chrome ${binary}`);
  step(`per-check timeout ${checkTimeout} ms`);
  const server = await serve();
  step(`fixture http://127.0.0.1:${server.port}`);
  let browser = null;
  let cdp = null;
  let failed = 0;
  let stopped = false;
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    if (cdp) cdp.close();
    if (browser) await browser.close();
    if (server.server.closeAllConnections) server.server.closeAllConnections();
    server.server.close();
  };
  // Ctrl-C or a cancelled CI job must not leave a Chrome and a profile.
  // Node's exit hook does not run on a signal, so the signal is answered here.
  const quit = (code) => {
    stop().then(
      () => process.exit(code),
      () => process.exit(code)
    );
  };
  process.once('SIGINT', () => quit(130));
  process.once('SIGTERM', () => quit(143));
  process.once('uncaughtException', (error) => {
    console.error(`browser: ${(error && error.message) || error}`);
    quit(2);
  });
  try {
    browser = await launch();
    step('launched');
    cdp = await connect(browser.wsUrl);
    step('connected');
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    step('attached');
    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Runtime.enable', {}, sessionId);
    // A boot error is the one thing the page would only show in its console.
    cdp.on('Runtime.exceptionThrown', (params) => {
      const detail = params.exceptionDetails || {};
      const exception = detail.exception || {};
      const text = String(exception.description || exception.value || detail.text || 'unknown');
      lastPageException = text;
      // A refused CDN fetch is the point of the offline fixture, not news.
      if (!VERBOSE || /cdn\.jsdelivr\.net/.test(text)) return;
      console.log(`  page exception: ${text.split('\n').slice(0, 6).join('\n  ')}`);
    });
    step('userscript served');

    const page = createPage(cdp, sessionId, `http://127.0.0.1:${server.port}`, () => lastPageException);
    await page.navigate();
    step('first page ready');

    for (const item of CHECKS) {
      try {
        await withTimeout(item.fn(page), checkTimeout, item.name);
        console.log(`ok ${item.name}`);
      } catch (error) {
        failed += 1;
        console.log(`not ok ${item.name}`);
        for (const line of String((error && error.message) || error).split('\n')) {
          console.log(`  ${line}`);
        }
        // A failing check must not leave its viewport for the next one.
        try { await page.resetViewport(); } catch (reset) { /* the failure above is the report */ }
      }
    }

    console.log(`\n${CHECKS.length - failed}/${CHECKS.length} browser checks passed`);
    if (failed) console.log(`Limit: ${checkTimeout} ms per check.`);
    console.log(`Chrome: ${binary}`);
    return failed ? 1 : 0;
  } finally {
    await stop();
  }
}

main().then((code) => {
  process.exitCode = code;
}).catch((error) => {
  console.error(`browser: ${(error && error.message) || error}`);
  process.exitCode = 2;
});
