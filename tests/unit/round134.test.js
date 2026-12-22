// Round 134: Backup card in Info. `copy backup` puts every chess-wraith
// storage key (settings, history, reports, drills) on the clipboard as one
// JSON object; `restore backup` reads a valid backup back from the clipboard
// and writes its keys without deleting anything already stored. Foreign keys,
// the probe key, non-string values and junk never cross in either direction.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragments } = require('./helpers');
const { bootSource } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const api = loadFragments(['20-utils.js'], `{
  BACKUP_SCHEMA, BACKUP_PREFIX, BACKUP_MAX_KEYS, backupBytes, backupSizeText,
  backupOverview, backupPayload, backupText, parseBackup, applyBackup
}`);
const FRAGMENTS = [
  '10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '40-board.js',
  '45-overlay.js', '50-engine.js', '55-pace.js', '60-analysis.js', '62-report.js',
  '65-afk.js', '70-input.js', '80-panel.js', '90-boot.js'
];

function fakeStorage(entries = {}) {
  const data = { ...entries };
  return {
    get length() { return Object.keys(data).length; },
    key(index) { return Object.keys(data)[index] ?? null; },
    getItem(key) { return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null; },
    setItem(key, value) { data[key] = String(value); },
    removeItem(key) { delete data[key]; },
    dump() { return { ...data }; }
  };
}

test('backupPayload copies only chess-wraith keys, sorted, with schema and stamp', () => {
  const store = fakeStorage({
    'chess-wraith-settings-v1:alice': '{"theme":"rgb"}',
    'chess-wraith-report-history-v1:alice': '[{"result":"win"}]',
    'chess-wraith-probe': '1',
    'other-app': 'x',
    'chess-wraith-raw:text': 'plain text stays a string'
  });
  const payload = api.backupPayload(store, Date.UTC(2026, 11, 21, 12, 0, 0), '  alice  ');
  assert.equal(payload.schema, 'chess-wraith-backup-v1');
  assert.equal(api.BACKUP_SCHEMA, 'chess-wraith-backup-v1');
  assert.equal(api.BACKUP_PREFIX, 'chess-wraith-');
  assert.equal(payload.at, '2026-12-21T12:00:00.000Z');
  assert.equal(payload.account, 'alice');
  assert.deepEqual(Object.keys(payload.keys), [
    'chess-wraith-raw:text',
    'chess-wraith-report-history-v1:alice',
    'chess-wraith-settings-v1:alice'
  ]);
  assert.equal(payload.keys['chess-wraith-raw:text'], 'plain text stays a string');
  assert.equal(payload.keys['chess-wraith-settings-v1:alice'], '{"theme":"rgb"}');
  assert.equal(payload.skipped, 0);
  // junk clock and junk account never invent data
  const odd = api.backupPayload(store, NaN, null);
  assert.equal(odd.at, '');
  assert.equal(odd.account, '');
  // no storage is an empty backup, not a throw
  assert.deepEqual(api.backupPayload(null).keys, {});
  assert.equal(api.backupText(null), '');
  assert.equal(api.backupText([]), '');
});

test('backupOverview counts keys and size and says when nothing is saved', () => {
  assert.deepEqual(api.backupOverview(fakeStorage()), { keys: 0, bytes: 0, text: 'no saved data yet' });
  assert.deepEqual(api.backupOverview(null), { keys: 0, bytes: 0, text: 'no saved data yet' });
  const store = fakeStorage({
    'chess-wraith-a': '12345',
    'chess-wraith-b': 'abcdef',
    'chess-wraith-probe': '1',
    'other-app': 'zzzzzzzzzz'
  });
  const overview = api.backupOverview(store);
  assert.equal(overview.keys, 2);
  assert.equal(overview.bytes, api.backupBytes('chess-wraith-a12345') + api.backupBytes('chess-wraith-babcdef'));
  assert.match(overview.text, /^2 keys · /);
  const one = api.backupOverview(fakeStorage({ 'chess-wraith-only': 'x' }));
  assert.match(one.text, /^1 key · /);
  assert.equal(api.backupSizeText(0), '0 B');
  assert.equal(api.backupSizeText(512), '512 B');
  assert.equal(api.backupSizeText(1536), '2 KB');
  assert.equal(api.backupSizeText(2 * 1024 * 1024), '2.0 MB');
  assert.equal(api.backupSizeText('nope'), '0 B');
});

test('parseBackup accepts a real backup and rejects anything else', () => {
  const payload = api.backupPayload(fakeStorage({
    'chess-wraith-settings-v1': '{"a":1}',
    'chess-wraith-today-v1:alice': '{"games":2}'
  }), Date.UTC(2026, 11, 21), 'alice');
  const parsed = api.parseBackup(api.backupText(payload));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.count, 2);
  assert.equal(parsed.account, 'alice');
  assert.equal(parsed.at, '2026-12-21T00:00:00.000Z');
  assert.deepEqual(parsed.keys, payload.keys);
  for (const bad of ['', '   ', 'not json', 'null', '[]', '{}', '{"schema":"other","keys":{}}']) {
    const out = api.parseBackup(bad);
    assert.equal(out.ok, false, `rejects ${JSON.stringify(bad)}`);
    assert.ok(out.error, 'names the reason');
  }
  assert.equal(api.parseBackup('{"schema":"chess-wraith-backup-v1"}').error, 'backup has no keys');
  assert.equal(api.parseBackup('{"schema":"chess-wraith-backup-v1","keys":[]}').error, 'backup has no keys');
  assert.equal(
    api.parseBackup('{"schema":"chess-wraith-backup-v1","keys":{"other-app":"x"}}').error,
    'backup has no chess-wraith keys'
  );
  // foreign keys, the probe key and non-string values are dropped and counted
  const mixed = api.parseBackup(JSON.stringify({
    schema: api.BACKUP_SCHEMA,
    keys: {
      'other-app': 'x',
      'chess-wraith-probe': '1',
      'chess-wraith-num': 5,
      'chess-wraith-ok': 'yes'
    }
  }));
  assert.equal(mixed.ok, true);
  assert.deepEqual(mixed.keys, { 'chess-wraith-ok': 'yes' });
  assert.equal(mixed.ignored, 3);
  // the key cap holds on both sides
  const many = {};
  for (let i = 0; i < api.BACKUP_MAX_KEYS + 5; i += 1) many[`chess-wraith-k${String(i).padStart(3, '0')}`] = 'v';
  const capped = api.parseBackup(JSON.stringify({ schema: api.BACKUP_SCHEMA, keys: many }));
  assert.equal(capped.ok, true);
  assert.equal(capped.count, api.BACKUP_MAX_KEYS);
  assert.equal(capped.ignored, 5);
});

test('applyBackup writes keys, keeps existing data and fails closed', () => {
  const backup = api.backupText(api.backupPayload(fakeStorage({
    'chess-wraith-settings-v1': '{"theme":"aurora"}',
    'chess-wraith-new': 'yes'
  })));
  const target = fakeStorage({
    'chess-wraith-settings-v1': '{"theme":"carbon"}',
    'chess-wraith-keep': 'untouched',
    'other-app': 'stay'
  });
  const out = api.applyBackup(target, backup);
  assert.deepEqual(out, { ok: true, restored: 2, failed: 0, error: '' });
  assert.equal(target.dump()['chess-wraith-settings-v1'], '{"theme":"aurora"}');
  assert.equal(target.dump()['chess-wraith-new'], 'yes');
  assert.equal(target.dump()['chess-wraith-keep'], 'untouched', 'keys outside the backup are kept');
  assert.equal(target.dump()['other-app'], 'stay', 'foreign keys are kept');
  const before = target.dump();
  const bad = api.applyBackup(target, '{"schema":"nope"}');
  assert.equal(bad.ok, false);
  assert.equal(bad.restored, 0);
  assert.equal(bad.error, 'not a chess-wraith backup');
  assert.deepEqual(target.dump(), before, 'a rejected backup changes nothing');
  const blocked = {
    length: 0, key: () => null, getItem: () => null,
    setItem: () => { throw new Error('quota'); }
  };
  const failed = api.applyBackup(blocked, backup);
  assert.equal(failed.ok, false);
  assert.equal(failed.restored, 0);
  assert.equal(failed.error, 'storage blocked');
});

test('the shipped panel and boot wire the Backup card in Info', () => {
  const panel = read('80-panel.js');
  const boot = read('90-boot.js');
  const info = panel.slice(panel.indexOf('<div class="view v-info">'));
  assert.ok(info.includes('<span class="card-t">Backup</span>'), 'Info has a Backup card');
  assert.ok(info.includes('data-el="backupState"'), 'card shows the saved-key line');
  assert.ok(info.includes('data-el="copyBackup"'), 'card has copy backup');
  assert.ok(info.includes('data-el="restoreBackup"'), 'card has restore backup');
  assert.ok(panel.includes("on(this.el.copyBackup, 'click'"), 'copy backup is wired');
  assert.ok(panel.includes("on(this.el.restoreBackup, 'click'"), 'restore backup is wired');
  assert.ok(panel.includes('this.el.backupState.textContent = backup.text;'), 'paint writes the state line');
  assert.ok(boot.includes('backup: backupNow(),'), 'statusView carries the overview');
  assert.ok(boot.includes('async function copyBackup()'), 'copyBackup exists');
  assert.ok(boot.includes('async function restoreBackup()'), 'restoreBackup exists');
  assert.ok(boot.includes('applyBackup(localStorage, text)'), 'restore writes through applyBackup');
  assert.ok(boot.includes("label: 'chess-wraith backup'"), 'clipboard label');
  assert.ok(boot.includes('reload the page to apply'), 'restore says a reload applies it');
  assert.ok(boot.includes('backup copied|restored ') || /keep = \/\^\(.*backup copied.*restored /.test(boot),
    'the engine handshake keeps the backup notice');
  assert.ok(boot.includes('copyBackup,\n    restoreBackup,') || boot.includes('copyBackup,\n  restoreBackup,'),
    'both handlers reach the panel');
  const versionText = VERSION.replace(/\./g, '\\.');
  assert.match(read('10-config.js'), new RegExp(`const VERSION = '${versionText}';`));
  assert.match(read('00-header.js'), new RegExp(`// @version\\s+${versionText}`));
});

test('copy backup and restore backup work through the Info card', async () => {
  const { api: booted, window, stop } = bootSource(FRAGMENTS.map(read).join('\n'));
  try {
    let written = null;
    let clipboardText = '';
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (text) => { written = text; clipboardText = text; },
        readText: async () => clipboardText
      }
    });
    const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
    const clickCopy = () => booted.panel.el.copyBackup.dispatchEvent(new window.Event('click', { bubbles: true }));
    const clickRestore = () => booted.panel.el.restoreBackup.dispatchEvent(new window.Event('click', { bubbles: true }));
    // The boot already saved settings, so the card names real keys.
    assert.match(booted.panel.el.backupState.textContent, /^\d+ keys? · /);
    assert.equal(booted.panel.el.backupState.dataset.state, 'ok');

    window.localStorage.setItem('chess-wraith-round134-note', 'keep me');
    window.localStorage.setItem('other-app', 'foreign');
    clickCopy();
    await settle();
    assert.ok(written, 'copy backup wrote JSON to the clipboard');
    const sent = JSON.parse(written);
    assert.equal(sent.schema, 'chess-wraith-backup-v1');
    assert.equal(sent.keys['chess-wraith-round134-note'], 'keep me');
    assert.equal('other-app' in sent.keys, false, 'foreign keys stay out of the backup');
    assert.match(booted.state.warn, /^backup copied \(\d+ keys?\)$/);
    assert.match(booted.panel.el.backupState.textContent, /^\d+ keys? · /);
    // the engine handshake landing after the copy must not erase the note
    booted.engine.onReady('ready');
    assert.match(booted.state.warn, /^backup copied/);

    // Lose the key like a cleared site would, keep an unrelated key, then restore.
    window.localStorage.removeItem('chess-wraith-round134-note');
    window.localStorage.setItem('chess-wraith-after', 'stays');
    clickRestore();
    await settle();
    assert.equal(window.localStorage.getItem('chess-wraith-round134-note'), 'keep me');
    assert.equal(window.localStorage.getItem('chess-wraith-after'), 'stays', 'restore never deletes saved keys');
    assert.equal(window.localStorage.getItem('other-app'), 'foreign');
    assert.match(booted.state.warn, /^restored \d+ keys?; reload the page to apply$/);
    booted.engine.onReady('ready');
    assert.match(booted.state.warn, /^restored /);

    // A backup that is not ours is refused and changes nothing.
    clipboardText = '{"hello":"world"}';
    const before = window.localStorage.getItem('chess-wraith-round134-note');
    clickRestore();
    await settle();
    assert.equal(booted.state.warn, 'restore failed: not a chess-wraith backup');
    assert.equal(window.localStorage.getItem('chess-wraith-round134-note'), before);

    // Empty clipboard says so instead of guessing.
    clipboardText = '';
    clickRestore();
    await settle();
    assert.equal(booted.state.warn, 'clipboard is empty or blocked');
  } finally {
    stop();
  }
});

test('the built userscript carries the package version and the backup helpers', () => {
  const bundle = fs.readFileSync(path.join(ROOT, 'chess-wraith.user.js'), 'utf8');
  assert.match(bundle, new RegExp(`// @version\\s+${VERSION.replace(/\./g, '\\.')}`));
  assert.ok(bundle.includes("const BACKUP_SCHEMA = 'chess-wraith-backup-v1'"));
  assert.ok(bundle.includes('function backupPayload(storage, now = Date.now(), account = \'\')'));
  assert.ok(bundle.includes('function parseBackup(text)'));
  assert.ok(bundle.includes('async function restoreBackup()'));
  assert.ok(bundle.includes('data-el="copyBackup"'));
  assert.ok(bundle.includes('data-el="restoreBackup"'));
});
