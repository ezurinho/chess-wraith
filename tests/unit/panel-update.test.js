// The Updates card must say the same thing as the header pill: current version,
// latest version, and one visible way to read the notes or install the release.
// Same and newer are the two states a user can see, so both are driven here.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { bootSource } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const FRAGMENTS = [
  '10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '40-board.js',
  '45-overlay.js',
  '50-engine.js', '55-pace.js', '60-analysis.js', '62-report.js', '65-afk.js', '70-input.js',
  '80-panel.js', '90-boot.js'
];
const KEY = 'chess-wraith-settings-v1:tester';

function boot() {
  return bootSource(FRAGMENTS.map(read).join('\n'), { seed: (store) => store.setItem(KEY, '{}') });
}

test('a same-version check shows up to date and offers no install', () => {
  const { api, stop } = boot();
  try {
    api.panel.render({
      version: '1.101.84', updateLatest: '1.101.84', updateAt: Date.now(), updateVerified: true
    });
    assert.equal(api.panel.el.installed.textContent, '1.101.84');
    assert.equal(api.panel.el.latest.textContent, '1.101.84');
    assert.equal(api.panel.el.updateState.textContent, 'up to date · verified');
    assert.equal(api.panel.el.update.hidden, true, 'no pill when the build is current');
    assert.equal(api.panel.el.update.textContent, 'updates', 'the idle label stays lowercase');
    assert.equal(api.panel.el.updateNote.hidden, true, 'no changelog without a newer release');
    assert.equal(api.panel.el.updateInstall.hidden, true, 'no install action for the same build');
    assert.match(api.panel.el.updateNotes.href, /\/releases\/tag\/v1\.101\.84$/, 'notes link names the release');
  } finally {
    stop();
  }
});

test('a newer release shows the pill, the install action and its notes', () => {
  const { api, stop } = boot();
  try {
    api.panel.render({
      version: '1.101.84', updateLatest: '1.101.85', updateAt: Date.now(), updateVerified: true,
      updateNotes: 'Worst weekday row and human rhythm'
    });
    assert.equal(api.panel.el.updateState.textContent, 'newer · verified');
    assert.equal(api.panel.el.update.hidden, false, 'header pill is visible');
    assert.equal(api.panel.el.updateInstall.hidden, false, 'install action is visible');
    assert.equal(api.panel.el.updateInstall.textContent, 'install v1.101.85');
    assert.match(api.panel.el.updateInstall.href, /releases\/download\/v1\.101\.85\/chess-wraith\.user\.js$/, 'install names the checked release');
    assert.match(api.panel.el.updateNotes.href, /\/releases\/tag\/v1\.101\.85$/, 'notes link names the newer tag');
    assert.equal(api.panel.el.update.getAttribute('aria-label'), 'Update available: v1.101.85');
    assert.equal(api.panel.el.updateNote.hidden, false, 'the short changelog shows with a newer release');
    assert.equal(api.panel.el.updateNote.textContent, 'Worst weekday row and human rhythm');
  } finally {
    stop();
  }
});

test('a failed check hides the pill and the changelog', () => {
  const { api, stop } = boot();
  try {
    api.panel.render({
      version: '1.101.84', updateLatest: '', updateError: 'HTTP 0', updateAt: Date.now()
    });
    assert.equal(api.panel.el.update.hidden, true, 'no pill after a failed check');
    assert.equal(api.panel.el.updateNote.hidden, true, 'no changelog after a failed check');
    assert.equal(api.panel.el.updateInstall.hidden, true, 'no install action after a failed check');
    assert.match(api.panel.el.updateState.textContent, /^failed/);
  } finally {
    stop();
  }
});

test('a failed verification hides the pill and the install action', () => {
  const { api, stop } = boot();
  try {
    api.panel.render({
      version: '1.101.84', updateLatest: '1.101.85', updateAt: Date.now(),
      updateVerified: false, updateVerifyError: 'sha256 mismatch', updateNotes: 'A short note'
    });
    assert.equal(api.panel.el.updateState.textContent, 'verify failed · sha256 mismatch');
    assert.equal(api.panel.el.updateState.dataset.state, 'bad');
    assert.equal(api.panel.el.update.hidden, true, 'no pill on a bad hash');
    assert.equal(api.panel.el.updateInstall.hidden, true, 'no install action on a bad hash');
    assert.equal(api.panel.el.updateVerified.textContent, 'unverified');
  } finally {
    stop();
  }
});
