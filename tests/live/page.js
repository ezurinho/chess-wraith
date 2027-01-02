'use strict';

// The page driver: a CDP page with the fixture loaded, its userscript injected,
// a real mouse and real keys. Kept apart from run.js so that file is checks and
// main, and this file is the browser plumbing.

const fs = require('node:fs');
const path = require('node:path');

const READY_MS = 20000;
const SCRIPT_MS = 20000;
const BOOT_MS = 20000;
const PANEL_MS = 8000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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

// A deadline for an event that must arrive: the timer is unref'd so a load that
// did arrive never keeps the process alive for the rest of its timeout.
function withDeadline(promise, ms, message) {
  let timer = null;
  const deadline = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
    if (timer.unref) timer.unref();
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

function createPage(cdp, sessionId, origin, exception) {
  const evaluate = (expression) => cdp.evaluate(expression, sessionId);

  // A reload replaces the document, and Page.loadEventFired is the event that
  // says the new one is done. Polling readyState can read the old document and
  // then inject into the page it is replacing.
  const loads = [];
  cdp.on('Page.loadEventFired', (params, eventSession) => {
    if (eventSession && eventSession !== sessionId) return;
    const waiting = loads.splice(0);
    for (const resolve of waiting) resolve();
  });
  const nextLoad = () => new Promise((resolve) => loads.push(resolve));

  return {
    evaluate,

    async navigate() {
      const loaded = nextLoad();
      await cdp.send('Page.navigate', { url: `${origin}/?cw=1` }, sessionId);
      await withDeadline(loaded, READY_MS, 'the fixture page never loaded');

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
        SCRIPT_MS,
        'the userscript never finished loading'
      );
      if (await evaluate('window.__fixtureScript') === 'error') {
        throw new Error('the userscript tag failed to load');
      }
      try {
        await until(() => evaluate('Boolean(globalThis.ChessWraith)'), BOOT_MS, 'the userscript never booted');
      } catch (error) {
        const detail = exception ? exception() : '';
        throw new Error(error.message + (detail ? ` (${detail.split('\n')[0]})` : ''));
      }
      await until(
        () => evaluate(`(() => {
          const rect = ChessWraith.panel.panel.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        })()`),
        PANEL_MS,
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

    // A real drag, as a person would make it: press, several moves with the
    // button held, release. Chrome turns these into pointer events.
    async drag(x1, y1, x2, y2) {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1, y: y1 }, sessionId);
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mousePressed', x: x1, y: y1, button: 'left', buttons: 1, clickCount: 1
      }, sessionId);
      for (let step = 1; step <= 6; step += 1) {
        const x = x1 + ((x2 - x1) * step) / 6;
        const y = y1 + ((y2 - y1) * step) / 6;
        await cdp.send('Input.dispatchMouseEvent', {
          type: 'mouseMoved', x, y, button: 'left', buttons: 1
        }, sessionId);
        await sleep(12);
      }
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mouseReleased', x: x2, y: y2, button: 'left', buttons: 0, clickCount: 1
      }, sessionId);
    },

    // The same drag without releasing: the check reads what the panel shows
    // while the button is still down and releaseAt finishes it.
    async dragHold(x1, y1, x2, y2) {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1, y: y1 }, sessionId);
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mousePressed', x: x1, y: y1, button: 'left', buttons: 1, clickCount: 1
      }, sessionId);
      for (let step = 1; step <= 6; step += 1) {
        const x = x1 + ((x2 - x1) * step) / 6;
        const y = y1 + ((y2 - y1) * step) / 6;
        await cdp.send('Input.dispatchMouseEvent', {
          type: 'mouseMoved', x, y, button: 'left', buttons: 1
        }, sessionId);
        await sleep(12);
      }
    },

    async releaseAt(x, y) {
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1
      }, sessionId);
    },

    async doubleClick(x, y) {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }, sessionId);
      for (const clickCount of [1, 2]) {
        await cdp.send('Input.dispatchMouseEvent', {
          type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount
        }, sessionId);
        await cdp.send('Input.dispatchMouseEvent', {
          type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount
        }, sessionId);
      }
      // Chrome queues dblclick as its own task after the second mouseup; give
      // the page one turn to run its handler before the caller reads the DOM.
      await new Promise((resolve) => setTimeout(resolve, 50));
    },

    // The panel has to fit the screen it is on, so the suite shrinks the real
    // viewport and checks the clamp there. Chrome's device metrics override is
    // a real viewport change and fires `resize`; if a browser refuses it, the
    // window size is stubbed instead and the check that calls this says which
    // one it got.
    async viewport(width, height) {
      try {
        await cdp.send('Emulation.setDeviceMetricsOverride', {
          width, height, deviceScaleFactor: 1, mobile: false
        }, sessionId);
        await sleep(120);
        return 'Emulation.setDeviceMetricsOverride';
      } catch (error) {
        await evaluate(`(() => {
          window.__ntResizeRestore = { w: window.innerWidth, h: window.innerHeight };
          Object.defineProperty(window, 'innerWidth', { value: ${width}, configurable: true });
          Object.defineProperty(window, 'innerHeight', { value: ${height}, configurable: true });
          window.dispatchEvent(new Event('resize'));
          return true;
        })()`);
        await sleep(120);
        return 'stubbed window size';
      }
    },

    // Media features such as prefers-reduced-motion. The headless browser of
    // the test machine can report reduce by default; a check that needs motion
    // asks for no-preference and puts reduce back for its own second half.
    async media(features) {
      try {
        await cdp.send('Emulation.setEmulatedMedia', { features }, sessionId);
        await sleep(60);
        return 'Emulation.setEmulatedMedia';
      } catch (error) {
        return 'Unsupported';
      }
    },

    async resetViewport() {
      try {
        // The session id is the third argument, not the params: passing it as
        // params left the override in place and the screen never came back.
        await cdp.send('Emulation.clearDeviceMetricsOverride', {}, sessionId);
        await sleep(120);
        return 'Emulation.clearDeviceMetricsOverride';
      } catch (error) {
        await evaluate(`(() => {
          const original = window.__ntResizeRestore;
          if (!original) return false;
          Object.defineProperty(window, 'innerWidth', { value: original.w, configurable: true });
          Object.defineProperty(window, 'innerHeight', { value: original.h, configurable: true });
          delete window.__ntResizeRestore;
          window.dispatchEvent(new Event('resize'));
          return true;
        })()`);
        await sleep(120);
        return 'stubbed window size';
      }
    },

    // A real capture at the current viewport: the docs image is the panel the
    // checked build drew, not a later mock. A clip keeps the image on the
    // panel, so the fixture board does not fill half the frame.
    async screenshot(file, clip) {
      // Without an explicit panel clip, capture exactly the current viewport:
      // a fixture wider than the viewport otherwise stretches a 390 px image
      // to the content width (e.g. 504 px) and the docs no longer show 390.
      const region = clip || await evaluate(
        '({ x: 0, y: 0, width: window.innerWidth, height: window.innerHeight })'
      );
      const params = {
        format: 'png', fromSurface: true, captureBeyondViewport: true,
        clip: { ...region, scale: 1 }
      };
      const shot = await cdp.send('Page.captureScreenshot', params, sessionId);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
      return file;
    },

    // The result dialog is page markup, the same element chess.com shows: the
    // scan reads it, so the suite builds it instead of faking the parse. The
    // fixture page styles it, as the real page does.
    async dialog(text) {
      return evaluate(`(() => {
        const old = document.querySelector('[data-fixture-dialog]');
        if (old) old.remove();
        const modal = document.createElement('div');
        modal.className = 'game-over-modal-header-component';
        modal.setAttribute('data-fixture-dialog', '1');
        modal.textContent = ${JSON.stringify(text)};
        document.body.appendChild(modal);
        return modal.textContent;
      })()`);
    },

    // The key the page saved under is discovered from what it stored, not
    // assembled here: a storage-key format change breaks nothing in the
    // harness, and the checks still read what the panel actually saved.
    async saved() {
      const saved = await evaluate(`(() => {
        for (const key of Object.keys(localStorage)) {
          try {
            const value = JSON.parse(localStorage.getItem(key));
            if (value && typeof value === 'object' && 'panelTab' in value && 'theme' in value) {
              return { key, value };
            }
          } catch (error) {
            /* not JSON: not the settings */
          }
        }
        return null;
      })()`);
      return saved ? saved.value : null;
    },

    // The chosen panel size is a setting, not a key the harness invents, so
    // seeding and reading it both ask the settings object the page saved.
    async seedPanelSize(width, height) {
      return evaluate(`(() => {
        let found = 0;
        for (const key of Object.keys(localStorage)) {
          try {
            const value = JSON.parse(localStorage.getItem(key));
            if (value && typeof value === 'object' && 'panelTab' in value && 'theme' in value) {
              value.panelW = ${JSON.stringify(width)};
              value.panelH = ${JSON.stringify(height)};
              localStorage.setItem(key, JSON.stringify(value));
              found += 1;
            }
          } catch (error) { /* not the settings */ }
        }
        return found;
      })()`);
    },

    async panelSizeStored() {
      return evaluate(`(() => {
        for (const key of Object.keys(localStorage)) {
          try {
            const value = JSON.parse(localStorage.getItem(key));
            if (value && typeof value === 'object' && 'panelTab' in value) {
              return [value.panelW ?? null, value.panelH ?? null];
            }
          } catch (error) { /* not the settings */ }
        }
        return null;
      })()`);
    }
  };
}

module.exports = { createPage };
