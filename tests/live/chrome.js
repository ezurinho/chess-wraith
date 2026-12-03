'use strict';

// A headless Chrome of its own: a temporary profile, the debugging port Chrome
// picks (0), and the browser WebSocket from DevToolsActivePort. Nothing here
// touches the Chrome the user is browsing with.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const READY_MS = 20000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function findBrowser() {
  const candidates = [];
  for (const key of ['CW_CHROME', 'CHROME_PATH', 'CHROME_BIN']) {
    if (process.env[key]) candidates.push(process.env[key]);
  }

  if (process.platform === 'win32') {
    candidates.push(
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
      path.join(process.env.LOCALAPPDATA || '', 'Google/Chrome/Application/chrome.exe')
    );
  } else if (process.platform === 'darwin') {
    candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
  } else {
    candidates.push(
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser'
    );
  }

  return candidates.find((candidate) => candidate && fs.existsSync(candidate)) || null;
}

function buildArgs(profile) {
  return [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    // A race in a background tab cannot wait for Chrome to decide the timers are
    // worth waking: this harness measures the panel, not Chrome's budget.
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--hide-scrollbars',
    '--mute-audio',
    '--window-size=1280,900',
    'about:blank'
  ];
}

async function launch() {
  const binary = findBrowser();
  if (!binary) return { missing: true };

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'chess-wraith-chrome-'));
  const child = spawn(binary, buildArgs(profile), { stdio: 'ignore' });
  const portFile = path.join(profile, 'DevToolsActivePort');
  const until = Date.now() + READY_MS;

  // A suite killed by a timeout must not leave a Chrome of its own behind.
  process.on('exit', () => {
    try {
      child.kill('SIGKILL');
    } catch {
      /* already gone */
    }
  });

  while (Date.now() < until) {
    if (child.exitCode !== null) break;
    try {
      const [port, endpoint] = fs.readFileSync(portFile, 'utf8').trim().split('\n');
      if (port && endpoint) {
        return {
          binary,
          profile,
          wsUrl: `ws://127.0.0.1:${port}${endpoint}`,
          async close() {
            try {
              child.kill();
            } catch {
              /* already gone */
            }
            // Chrome keeps writing into its profile while it shuts down; a
            // removal that races it throws ENOTEMPTY and leaves the temp dir.
            if (child.exitCode === null && child.signalCode === null) {
              await new Promise((resolve) => {
                const timer = setTimeout(resolve, 5000);
                child.once('exit', () => {
                  clearTimeout(timer);
                  resolve();
                });
              });
            }
            try {
              fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
            } catch {
              /* a temp profile left behind is ugly, not a failed check */
            }
          }
        };
      }
    } catch {
      /* Chrome has not written its port yet */
    }
    await sleep(100);
  }

  try {
    child.kill();
  } catch {
    /* already gone */
  }
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  throw new Error(`Chrome did not open its debugging port: ${binary}`);
}

module.exports = { findBrowser, buildArgs, launch };
