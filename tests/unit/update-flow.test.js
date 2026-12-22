'use strict';

// The update flow against a fake network: release API, raw tag files, CDN tag
// files and the release asset. No real GitHub request is made. The checks are
// fail-closed: a bad hash, a bad digest, a missing tag or a failed download
// never leaves an install link on the panel.

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { bootSource } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel));
const pkg = JSON.parse(read('package.json').toString('utf8'));
const NEXT = pkg.version.replace(/^(\d+)\.(\d+)\.(\d+)$/, (_, a, b, c) => `${a}.${b}.${Number(c) + 1}`);
const AHEAD = NEXT.replace(/^(\d+)\.(\d+)\.(\d+)$/, (_, a, b, c) => `${a}.${b}.${Number(c) + 1}`);
const FRAGMENTS = [
  '10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '40-board.js',
  '45-overlay.js', '50-engine.js', '55-pace.js', '60-analysis.js', '62-report.js',
  '65-afk.js', '70-input.js', '80-panel.js', '90-boot.js'
];
const SOURCE = FRAGMENTS.map((name) => read(path.join('src', name)).toString('utf8')).join('\n');
const VENDOR = {
  'stockfish-19-lite-single.js': read('vendor/stockfish-19-lite-single.js'),
  'stockfish-19-lite-single.wasm': read('vendor/stockfish-19-lite-single.wasm'),
  'stockfish.js': read('vendor/stockfish.js')
};
const REPO = 'ezurinho/chess-wraith';
const API = `https://api.github.com/repos/${REPO}/releases/latest`;
const RAW = `https://raw.githubusercontent.com/${REPO}`;
const CDN = `https://cdn.jsdelivr.net/gh/${REPO}`;
const ASSET = `https://github.com/${REPO}/releases/download/v${NEXT}/chess-wraith.user.js`;
const TAG_SCRIPT = `${RAW}/v${NEXT}/chess-wraith.user.js`;
const TAG_MANIFEST = `${RAW}/v${NEXT}/update.json`;
const CDN_TAG_MANIFEST = `${CDN}@v${NEXT}/update.json`;
const CDN_TAG_SCRIPT = `${CDN}@v${NEXT}/chess-wraith.user.js`;
const MAIN_MANIFEST = `${RAW}/main/update.json`;
const CDN_LATEST_MANIFEST = `${CDN}@latest/update.json`;
const TAG_CHANGELOG = `${RAW}/v${NEXT}/CHANGELOG.md`;
const TAG_SUMS = `${RAW}/v${NEXT}/SHA256SUMS.txt`;

const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const scriptText = (version) =>
  `// ==UserScript==\n// @name         CHESS WRAITH\n// @version      ${version}\n// @downloadURL  https://github.com/${REPO}/releases/latest/download/chess-wraith.user.js\n// ==/UserScript==\nconsole.log('new');\n`;
const scriptBytes = Buffer.from(scriptText(NEXT), 'utf8');
const scriptHash = sha256(scriptBytes);
const manifest = {
  version: NEXT,
  file: 'chess-wraith.user.js',
  size: scriptBytes.length,
  sha256: scriptHash
};
const release = {
  tag_name: `v${NEXT}`,
  body: `## ${NEXT}\n- Verified update: download, hash and install.\n`,
  assets: [
    { name: 'chess-wraith.user.js', browser_download_url: ASSET, digest: `sha256:${scriptHash}` },
    { name: 'update.json', browser_download_url: `https://github.com/${REPO}/releases/download/v${NEXT}/update.json`, digest: 'sha256:' + '0'.repeat(64) }
  ]
};
const changelog = `# Changelog\n\n## ${NEXT} - 2026-12-22\n\n- Verified update: download, hash and install.\n`;

function reply({ status = 200, json, text, bytes } = {}) {
  const ok = status >= 200 && status < 300;
  const bodyText = text != null ? text : json != null ? JSON.stringify(json) : '';
  const bodyBytes = bytes != null ? Uint8Array.from(bytes) : new TextEncoder().encode(bodyText);
  return {
    ok,
    status,
    text: async () => bodyText,
    json: async () => (json != null ? json : JSON.parse(bodyText || '{}')),
    arrayBuffer: async () => bodyBytes.buffer.slice(bodyBytes.byteOffset, bodyBytes.byteOffset + bodyBytes.byteLength)
  };
}

function mockFetch(routes) {
  return async (url) => {
    const raw = String(url);
    const key = raw.split('?')[0];
    for (const [name, bytes] of Object.entries(VENDOR)) {
      if (key.endsWith('/' + name)) return reply({ bytes });
    }
    if (key.includes('/pub/player/')) {
      return reply({ json: { chess_rapid: { last: { rating: 1480 }, record: { win: 40, loss: 38, draw: 2 } } } });
    }
    if (Object.prototype.hasOwnProperty.call(routes, key)) {
      const value = routes[key];
      if (typeof value === 'function') return value(raw);
      if (value instanceof Error) throw value;
      return value;
    }
    if (key.includes(`/${REPO}/`) || key.includes(`gh/${REPO}`)) return reply({ status: 404, text: '' });
    return reply({ json: { chess_rapid: { last: { rating: 1480 }, record: { win: 40, loss: 38, draw: 2 } } } });
  };
}

function boot(routes, seed) {
  return bootSource(SOURCE, {
    globals: { fetch: mockFetch(routes || {}) },
    ...(seed ? { seed } : {})
  });
}

function happyRoutes(overrides = {}) {
  return {
    [API]: reply({ json: release }),
    [MAIN_MANIFEST]: reply({ json: manifest }),
    [CDN_LATEST_MANIFEST]: reply({ json: manifest }),
    [TAG_MANIFEST]: reply({ json: manifest }),
    [CDN_TAG_MANIFEST]: reply({ json: manifest }),
    [TAG_SCRIPT]: reply({ bytes: scriptBytes }),
    [CDN_TAG_SCRIPT]: reply({ bytes: scriptBytes }),
    [ASSET]: reply({ bytes: scriptBytes }),
    [TAG_SUMS]: reply({ text: `${scriptHash}  chess-wraith.user.js\n` }),
    [TAG_CHANGELOG]: reply({ text: changelog }),
    ...overrides
  };
}

test('a newer release is downloaded, hashed and verified before install', async () => {
  const { api, window, stop } = boot(happyRoutes());
  try {
    const ok = await api.checkUpdate(true);
    assert.equal(ok, true, JSON.stringify({ error: api.state.updateError, verify: api.state.updateVerifyError, latest: api.state.updateLatest }));
    assert.equal(api.state.updateLatest, NEXT);
    assert.equal(api.state.updateVerified, true);
    assert.equal(api.state.updateDigest, scriptHash);
    assert.equal(api.state.updateUrl, ASSET);
    assert.equal(api.state.updateVerifyError, '');
    assert.equal(api.state.updateError, '');
    assert.equal(api.state.updateManifest.version, NEXT);
    assert.equal(api.panel.el.update.hidden, false, 'the pill shows');
    assert.equal(api.panel.el.updateInstall.hidden, false, 'the install link shows');
    assert.equal(api.panel.el.updateInstall.href, ASSET);
    assert.equal(api.panel.el.updateVerified.textContent, 'verified');
    assert.equal(api.panel.el.updateState.textContent, 'newer · verified');
    assert.match(api.panel.el.updateNote.textContent, /Verified update/);
    const opened = [];
    window.open = (url) => { opened.push(url); return null; };
    api.panel.el.update.click();
    assert.deepEqual(opened, [ASSET], 'the pill opens the verified release asset');
    const cached = JSON.parse(window.localStorage.getItem(api.UPDATE_CACHE_KEY));
    assert.equal(cached.verified, true);
    assert.equal(cached.digest, scriptHash);
    assert.equal(cached.url, ASSET);
  } finally {
    stop();
  }
});

test('a tampered download fails closed and hides the install link', async () => {
  const tampered = Buffer.from(scriptBytes);
  tampered[tampered.length - 2] = 0x58;
  assert.equal(tampered.length, scriptBytes.length, 'same size, different bytes');
  const { api, stop } = boot(happyRoutes({
    [TAG_SCRIPT]: reply({ bytes: tampered }),
    [CDN_TAG_SCRIPT]: reply({ bytes: tampered }),
    [ASSET]: reply({ bytes: tampered })
  }));
  try {
    const ok = await api.checkUpdate(true);
    assert.equal(ok, false);
    assert.equal(api.state.updateLatest, NEXT);
    assert.equal(api.state.updateVerified, false);
    assert.equal(api.state.updateVerifyError, 'sha256 mismatch');
    assert.equal(api.state.updateUrl, '');
    assert.equal(api.panel.el.update.hidden, true, 'no pill on a bad hash');
    assert.equal(api.panel.el.updateInstall.hidden, true, 'no install link on a bad hash');
    assert.equal(api.panel.el.updateState.textContent, 'verify failed · sha256 mismatch');
    assert.equal(api.panel.el.updateState.dataset.state, 'bad');
  } finally {
    stop();
  }
});

test('a GitHub digest mismatch fails closed even when update.json matches', async () => {
  const wrong = {
    ...release,
    assets: [{ ...release.assets[0], digest: 'sha256:' + 'f'.repeat(64) }, release.assets[1]]
  };
  const { api, stop } = boot(happyRoutes({ [API]: reply({ json: wrong }) }));
  try {
    const ok = await api.checkUpdate(true);
    assert.equal(ok, false);
    assert.equal(api.state.updateVerified, false);
    assert.equal(api.state.updateVerifyError, 'digest mismatch');
    assert.equal(api.state.updateUrl, '');
    assert.equal(api.panel.el.update.hidden, true);
    assert.equal(api.panel.el.updateInstall.hidden, true);
    assert.equal(api.panel.el.updateState.textContent, 'verify failed · digest mismatch');
  } finally {
    stop();
  }
});

test('a SHA256SUMS mismatch fails closed even when update.json matches', async () => {
  const { api, stop } = boot(happyRoutes({
    [TAG_SUMS]: reply({ text: 'b'.repeat(64) + '  chess-wraith.user.js\n' })
  }));
  try {
    const ok = await api.checkUpdate(true);
    assert.equal(ok, false);
    assert.equal(api.state.updateVerified, false);
    assert.equal(api.state.updateVerifyError, 'sums mismatch');
    assert.equal(api.state.updateUrl, '');
    assert.equal(api.panel.el.update.hidden, true);
    assert.equal(api.panel.el.updateInstall.hidden, true);
    assert.equal(api.panel.el.updateState.textContent, 'verify failed · sums mismatch');
  } finally {
    stop();
  }
});

test('a manifest ahead of the latest release is skipped for the real tag', async () => {
  const aheadManifest = { version: AHEAD, file: 'chess-wraith.user.js', size: scriptBytes.length, sha256: scriptHash };
  const { api, stop } = boot(happyRoutes({
    [MAIN_MANIFEST]: reply({ json: aheadManifest }),
    [CDN_LATEST_MANIFEST]: reply({ json: aheadManifest })
  }));
  try {
    const ok = await api.checkUpdate(true);
    assert.equal(ok, true);
    assert.equal(api.state.updateLatest, NEXT, 'ahead of the release is not a release');
    assert.equal(api.state.updateVerified, true);
    assert.equal(api.state.updateError, '');
  } finally {
    stop();
  }
});

test('when the release API is rate limited the tag files still prove the update', async () => {
  const { api, stop } = boot(happyRoutes({
    [API]: reply({ status: 403, text: '{"message":"API rate limit exceeded"}' })
  }));
  try {
    const ok = await api.checkUpdate(true);
    assert.equal(ok, true);
    assert.equal(api.state.updateLatest, NEXT);
    assert.equal(api.state.updateVerified, true);
    assert.equal(api.state.updateDigest, scriptHash);
    assert.equal(api.state.updateUrl, TAG_SCRIPT, 'the verified raw tag file is the install link');
    assert.equal(api.panel.el.updateInstall.href, TAG_SCRIPT);
    assert.equal(api.panel.el.updateState.textContent, 'newer · verified');
  } finally {
    stop();
  }
});

test('a version with no tag manifest is not an update', async () => {
  const aheadManifest = { version: AHEAD, file: 'chess-wraith.user.js', size: scriptBytes.length, sha256: scriptHash };
  const { api, stop } = boot({
    [API]: reply({ status: 403, text: '' }),
    [MAIN_MANIFEST]: reply({ json: aheadManifest }),
    [CDN_LATEST_MANIFEST]: reply({ json: aheadManifest })
  });
  try {
    const ok = await api.checkUpdate(true);
    assert.equal(ok, false);
    assert.equal(api.state.updateLatest, '');
    assert.equal(api.state.updateVerified, false);
    assert.equal(api.state.updateError, 'no release manifest');
    assert.equal(api.panel.el.update.hidden, true);
    assert.equal(api.panel.el.updateInstall.hidden, true);
    assert.equal(api.panel.el.updateState.textContent, 'failed · no release manifest');
  } finally {
    stop();
  }
});

test('a download error fails closed with no install link', async () => {
  const { api, stop } = boot(happyRoutes({
    [TAG_SCRIPT]: reply({ status: 500, text: '' }),
    [CDN_TAG_SCRIPT]: reply({ status: 500, text: '' }),
    [ASSET]: reply({ status: 500, text: '' })
  }));
  try {
    const ok = await api.checkUpdate(true);
    assert.equal(ok, false);
    assert.equal(api.state.updateVerified, false);
    assert.equal(api.state.updateVerifyError, 'HTTP 500');
    assert.equal(api.state.updateUrl, '');
    assert.equal(api.panel.el.update.hidden, true);
    assert.equal(api.panel.el.updateInstall.hidden, true);
    assert.equal(api.panel.el.updateState.textContent, 'verify failed · HTTP 500');
  } finally {
    stop();
  }
});

test('a verified newer release is restored from cache before the first check', () => {
  const cache = {
    latest: NEXT,
    manifest,
    notes: 'Verified update',
    url: ASSET,
    digest: scriptHash,
    verified: true,
    at: Date.now()
  };
  const { api, stop } = boot({}, (store) => store.setItem('chess-wraith-update-v1', JSON.stringify(cache)));
  try {
    assert.equal(api.state.updateLatest, NEXT);
    assert.equal(api.state.updateVerified, true);
    assert.equal(api.state.updateDigest, scriptHash);
    assert.equal(api.state.updateNotes, 'Verified update');
    assert.equal(api.panel.el.update.hidden, false);
    assert.equal(api.panel.el.updateInstall.hidden, false);
    assert.equal(api.panel.el.updateState.textContent, 'newer · verified');
  } finally {
    stop();
  }
});

test('an unverified cache never shows the pill', () => {
  const cache = {
    latest: NEXT,
    manifest,
    notes: 'Verified update',
    url: ASSET,
    digest: '',
    verified: false,
    at: Date.now()
  };
  const { api, stop } = boot({}, (store) => store.setItem('chess-wraith-update-v1', JSON.stringify(cache)));
  try {
    assert.equal(api.state.updateVerified, false);
    assert.equal(api.panel.el.update.hidden, true);
    assert.equal(api.panel.el.updateInstall.hidden, true);
  } finally {
    stop();
  }
});

test('an up-to-date cache restores the latest row instead of not checked', () => {
  const currentManifest = { version: pkg.version, file: 'chess-wraith.user.js', size: 1, sha256: 'a'.repeat(64) };
  const cache = {
    latest: pkg.version,
    manifest: currentManifest,
    notes: '',
    url: '',
    digest: '',
    verified: true,
    at: Date.now()
  };
  const { api, stop } = boot({}, (store) => store.setItem('chess-wraith-update-v1', JSON.stringify(cache)));
  try {
    assert.equal(api.state.updateLatest, pkg.version);
    assert.equal(api.state.updateVerified, true);
    assert.equal(api.panel.el.latest.textContent, pkg.version);
    assert.equal(api.panel.el.updateState.textContent, 'up to date · verified');
    assert.equal(api.panel.el.update.hidden, true);
  } finally {
    stop();
  }
});
