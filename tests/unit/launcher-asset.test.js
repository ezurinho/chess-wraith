'use strict';

// The Windows launcher embeds launcher/assets/userscript.js with go:embed.
// The copy is generated, not committed: a clean checkout has none, and the
// launcher build writes it from the userscript. When it is present, a stale
// copy still has to fail the check.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const copy = path.join(ROOT, 'launcher', 'assets', 'userscript.js');
const script = path.join(ROOT, 'chess-wraith.user.js');

function build() {
  const result = spawnSync(process.execPath, ['tools/build.js'], {
    cwd: ROOT,
    encoding: 'utf8'
  });
  assert.equal(result.status, 0, result.stderr);
}

test('build --check accepts a checkout without the generated launcher copy', () => {
  if (fs.existsSync(copy)) fs.rmSync(copy);
  const result = spawnSync(process.execPath, ['tools/build.js', '--check'], {
    cwd: ROOT,
    encoding: 'utf8'
  });
  assert.equal(result.status, 0, result.stderr);
});

test('the launcher copy matches the userscript it embeds', () => {
  if (!fs.existsSync(copy)) build();
  assert.equal(fs.readFileSync(copy, 'utf8'), fs.readFileSync(script, 'utf8'));
});

test('build --check refuses a stale launcher copy', () => {
  if (!fs.existsSync(copy)) build();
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
