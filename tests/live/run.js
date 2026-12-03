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
const { connect } = require('./cdp');
const { findBrowser, launch } = require('./chrome');

const ROOT = path.resolve(__dirname, '..', '..');
const SCRIPT = path.join(ROOT, 'chess-wraith.user.js');
const FIXTURE = path.join(__dirname, 'fixture', 'index.html');
const SETTINGS_KEY = 'chess-wraith-settings-v1:tester';
const THEME_ORDER = ['carbon', 'aurora', 'sunset', 'ice', 'violet', 'rgb'];
// The fixture's board: 1.e4 e5 2.Nf3 Nc6, so a scan has four plies and a
// placement that is not the start position. The b8 square is empty because
// the knight on it was the one that moved to c6.
const LIVE_PLACEMENT = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R';
const CHECKS = [];
const check = (name, fn) => CHECKS.push({ name, fn });
const VERBOSE = process.argv.includes('--verbose');
// The last exception the page threw: a boot error would otherwise only be a
// console line the runner cannot read.
let lastPageException = '';
const CHECK_TIMEOUT_MS = 45000;

const step = (message) => {
  if (VERBOSE) console.log(`· ${message}`);
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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

async function until(fn, ms, message) {
  const deadline = Date.now() + ms;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      if (await fn()) return true;
    } catch (error) {
      lastError = error;
    }
    await sleep(100);
  }
  throw new Error(message + (lastError ? `: ${lastError.message}` : ''));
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

function createPage(cdp, sessionId, origin) {
  const evaluate = (expression) => cdp.evaluate(expression, sessionId);
  return {
    cdp,
    sessionId,
    origin,
    evaluate,
    async navigate() {
      await cdp.send('Page.navigate', { url: `${origin}/?cw=1` }, sessionId);
      await until(() => evaluate('document.readyState === "complete"'), 20000, 'the fixture page never loaded');
      // A userscript manager injects the file after the page exists; running
      // it at document-start would mount the panel before there is a body.
      await evaluate(`(() => {
        if (document.querySelector('script[data-fixture-userscript]')) return 'already';
        const script = document.createElement('script');
        script.src = '/chess-wraith.user.js';
        script.setAttribute('data-fixture-userscript', '1');
        script.addEventListener('load', () => { window.__fixtureScript = 'loaded'; });
        script.addEventListener('error', () => { window.__fixtureScript = 'error'; });
        document.head.appendChild(script);
        return script.src;
      })()`);
      await until(
        () => evaluate('typeof window.__fixtureScript === "string"'),
        20000,
        'the userscript never finished loading'
      );
      if (await evaluate('window.__fixtureScript') === 'error') {
        throw new Error('the userscript tag failed to load');
      }
      try {
        await until(() => evaluate('Boolean(globalThis.ChessWraith)'), 20000, 'the userscript never booted');
      } catch (error) {
        throw new Error(error.message + (lastPageException ? ` (${lastPageException.split('\n')[0]})` : ''));
      }
      await until(
        () => evaluate(`(() => {
          const rect = ChessWraith.panel.panel.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        })()`),
        8000,
        'the panel never rendered'
      );
    },
    async click(x, y) {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }, sessionId);
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1
      }, sessionId);
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1
      }, sessionId);
    },
    async key(key, code, windowsVirtualKeyCode, modifiers = 0) {
      const base = { key, code, windowsVirtualKeyCode, nativeVirtualKeyCode: windowsVirtualKeyCode, modifiers };
      await cdp.send('Input.dispatchKeyEvent', { ...base, type: 'rawKeyDown' }, sessionId);
      await cdp.send('Input.dispatchKeyEvent', { ...base, type: 'keyUp' }, sessionId);
    },
    // The result dialog is page markup, the same element chess.com shows: the
    // scan reads it, so the suite builds it instead of faking the parse.
    async dialog(text) {
      return evaluate(`(() => {
        const old = document.querySelector('[data-fixture-dialog]');
        if (old) old.remove();
        const modal = document.createElement('div');
        modal.className = 'game-over-modal-header-component';
        modal.setAttribute('data-fixture-dialog', '1');
        modal.style.cssText = 'position:fixed;left:16px;top:16px;padding:10px 14px;'
          + 'background:#1b1a18;color:#fff;border-radius:6px;z-index:10';
        modal.textContent = ${JSON.stringify(text)};
        document.body.appendChild(modal);
        return modal.textContent;
      })()`);
    }
  };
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
    selected: ChessWraith.panel.el.rail.querySelector('[data-tab-btn="tune"]').getAttribute('aria-selected'),
    saved: (JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)}) || '{}') || {}).panelTab
  }))()`);
  assert.equal(info.tab, 'tune', 'the click landed on the tab, not just the DOM');
  assert.equal(info.index, '1');
  assert.equal(info.selected, 'true');
  assert.equal(info.saved, 'tune', 'the view is saved for the next page');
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
      : '',
    saved: (JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)}) || '{}') || {}).panelTab
  }))()`);
  assert.equal(info.tab, 'tune', 'the key moved the view');
  assert.equal(info.selected, 'true');
  assert.equal(info.tabIndex, 0, 'the roving tabindex followed the key');
  assert.equal(info.focus, 'tune', 'and so did the focus');
  assert.equal(info.saved, 'tune');
});

check('Alt+Shift+T cycles the theme from a real key event', async (page) => {
  const before = await page.evaluate('ChessWraith.config.theme');
  const expected = THEME_ORDER[(THEME_ORDER.indexOf(before) + 1) % THEME_ORDER.length];

  // Alt is 1 and Shift is 8 in a CDP keyboard event.
  await page.key('T', 'KeyT', 84, 9);

  const info = await page.evaluate(`(() => ({
    theme: ChessWraith.config.theme,
    dataset: ChessWraith.panel.panel.dataset.theme,
    tab: ChessWraith.panel.panel.dataset.tab,
    saved: (JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)}) || '{}') || {}).theme
  }))()`);
  assert.equal(info.theme, expected, `the theme went ${before} to ${info.theme}`);
  assert.equal(info.dataset, expected, 'the panel repainted in the new skin');
  assert.equal(info.tab, 'tune', 'the hotkey does not change the view');
  assert.equal(info.saved, expected, 'and the skin survives the reload');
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

  const first = await page.evaluate(`(() => ({
    left: ChessWraith.panel.panel.style.left,
    saved: (JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)}) || '{}') || {}).panelX
  }))()`);
  assert.match(first.left, /^\d+px$/, 'ArrowLeft sets an integer corner');
  assert.equal(first.saved, Number.parseInt(first.left, 10), 'and saves it');
  const start = Number.parseInt(first.left, 10);
  assert.ok(start <= Math.round(before.left) - 7, 'the panel moved left');

  await page.key('ArrowLeft', 'ArrowLeft', 37);

  const second = await page.evaluate(`(() => ({
    left: ChessWraith.panel.panel.style.left,
    saved: (JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)}) || '{}') || {}).panelX
  }))()`);
  assert.equal(second.left, `${start - 8}px`, 'the next ArrowLeft moves exactly 8 px');
  assert.equal(second.saved, start - 8, 'and saves the new corner');

  await page.key('ArrowRight', 'ArrowRight', 39);

  const right = await page.evaluate(`(() => ({
    left: ChessWraith.panel.panel.style.left,
    saved: (JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)}) || '{}') || {}).panelX
  }))()`);
  assert.equal(right.left, `${start}px`, 'ArrowRight moves it back');
  assert.equal(right.saved, start);

  await page.key('Home', 'Home', 36);

  const reset = await page.evaluate(`(() => ({
    left: ChessWraith.panel.panel.style.left,
    saved: (JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)}) || '{}') || {}).panelX
  }))()`);
  assert.equal(reset.left, '', 'Home clears the inline corner');
  assert.equal(reset.saved === null || reset.saved === undefined, true, 'and forgets it');
});

check('a won game is scored from a real result dialog', async (page) => {
  await page.navigate();
  const text = await page.dialog('tester won by checkmate');
  assert.equal(text, 'tester won by checkmate');

  const info = await page.evaluate(`(() => {
    const before = ChessWraith.state.reportHistory.length;
    const results = { ...ChessWraith.state.results };
    ChessWraith.scan();
    const state = ChessWraith.state;
    const last = state.reportHistory[state.reportHistory.length - 1] || null;
    return {
      before,
      results,
      win: state.results.win,
      loss: state.results.loss,
      draw: state.results.draw,
      history: state.reportHistory.length,
      score: ChessWraith.panel.el.sessionScore.textContent,
      result: last && last.result,
      moves: last && last.moves,
      gameOver: state.gameOverSeen
    };
  })()`);
  assert.equal(info.gameOver, true, 'the dialog ended the game');
  assert.equal(info.win, info.results.win + 1, 'the account name in the dialog is a win');
  assert.equal(info.loss, info.results.loss);
  assert.equal(info.draw, info.results.draw);
  assert.equal(info.history, info.before + 1, 'one result, one report');
  assert.equal(info.result, 'win');
  assert.equal(info.moves, 4, 'the report carries the ply count');
  assert.equal(info.score, `${info.win}-${info.loss}-${info.draw}`, 'the panel shows the session score');
});

check('a lost game is scored from a dialog that names the winner', async (page) => {
  await page.navigate();
  // The session score survives a reload by design, so every counts check is a
  // delta against the tally this page started with.
  const before = await page.evaluate('({ ...ChessWraith.state.results })');
  await page.dialog('tester lost on time');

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
  assert.equal(info.score, `${info.win}-${info.loss}-${info.draw}`);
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
  assert.equal(info.score, `${info.win}-${info.loss}-${info.draw}`);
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

  step(`chrome ${binary}`);
  const server = await serve();
  step(`fixture http://127.0.0.1:${server.port}`);
  let browser = null;
  let cdp = null;
  let failed = 0;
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

    const page = createPage(cdp, sessionId, `http://127.0.0.1:${server.port}`);
    await page.navigate();
    step('first page ready');

    for (const item of CHECKS) {
      try {
        await withTimeout(item.fn(page), CHECK_TIMEOUT_MS, item.name);
        console.log(`ok ${item.name}`);
      } catch (error) {
        failed += 1;
        console.log(`not ok ${item.name}`);
        for (const line of String((error && error.message) || error).split('\n')) {
          console.log(`  ${line}`);
        }
      }
    }

    console.log(`\n${CHECKS.length - failed}/${CHECKS.length} browser checks passed`);
    console.log(`Chrome: ${binary}`);
    return failed ? 1 : 0;
  } finally {
    if (cdp) cdp.close();
    if (browser) await browser.close();
    if (server.server.closeAllConnections) server.server.closeAllConnections();
    server.server.close();
  }
}

main().then((code) => {
  process.exitCode = code;
}).catch((error) => {
  console.error(`browser: ${(error && error.message) || error}`);
  process.exitCode = 2;
});
