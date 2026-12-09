'use strict';

// The Windows launcher embeds launcher/assets/userscript.js with go:embed.
// A stale copy there builds an exe that carries an older script than the one
// the release publishes, so the build has to refresh it and --check has to see
// the drift.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const copy = path.join(ROOT, 'launcher', 'assets', 'userscript.js');
const script = path.join(ROOT, 'chess-wraith.user.js');

test('the launcher copy matches the userscript it embeds', () => {
  assert.ok(fs.existsSync(copy), 'the launcher copy is missing');
  assert.equal(fs.readFileSync(copy, 'utf8'), fs.readFileSync(script, 'utf8'));
});

test('build --check refuses a stale launcher copy', () => {
  const original = fs.readFileSync(copy, 'utf8');
  fs.writeFileSync(copy, `${original}\n// stale\n`);
  try {
    const result = spawnSync(process.execPath, ['tools/build.js', '--check'], {
      cwd: ROOT,
      encoding: 'utf8'
    });
    assert.notEqual(result.status, 0, '--check accepted a stale launcher copy');
    assert.match(result.stderr, /launcher\/assets\/userscript\.js is stale/);
  } finally {
    fs.writeFileSync(copy, original);
  }
});
