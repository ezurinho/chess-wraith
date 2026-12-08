'use strict';

// The README names npm scripts, release files, one Windows folder and the panel
// corner. Each of those is a promise the repo has to keep: a renamed script or a
// release file that stops being built leaves the install steps broken with no
// other test noticing.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

const README = read('README.md');
const pkg = JSON.parse(read('package.json'));

test('every npm script the README names exists in package.json', () => {
  const named = [...README.matchAll(/npm run ([a-z:]+)/g)].map((match) => match[1]);
  assert.ok(named.length > 0, 'the README names no npm scripts');
  for (const script of named) {
    assert.ok(
      pkg.scripts && pkg.scripts[script],
      `README names npm run ${script}, package.json has no such script`
    );
  }
});

test('every release file the README names is produced by the release workflow', () => {
  const files = ['chess-wraith.user.js', 'chess-wraith.meta.js', 'update.json'];
  for (const file of files) {
    assert.ok(exists(file), `README names ${file} but the repo has no such file`);
  }
  const workflow = read('.github/workflows/release.yml');
  for (const file of [...files, 'CHESS-WRAITH-Launcher.exe', 'SHA256SUMS.txt']) {
    assert.ok(workflow.includes(file), `release.yml no longer ships ${file}`);
  }
  // The exe is built from launcher/main.go, so the source must stay in place.
  assert.ok(exists('launcher/main.go'), 'the launcher source is gone');
});

test('the documented launcher folder matches the launcher product name', () => {
  const main = read('launcher/main.go');
  const product = main.match(/product\s*=\s*"([^"]+)"/);
  assert.ok(product, 'launcher/main.go has no product name');
  const folder = `%LOCALAPPDATA%\\${product[1]}`;
  assert.ok(README.includes(folder), `README must name the launcher folder ${folder}`);
});

test('the documented panel corner matches the panel CSS', () => {
  assert.ok(README.includes('top-right'), 'the README no longer says top-right');
  const panel = read('src/80-panel.js');
  assert.match(panel, /position:fixed;top:16px;right:16px/, 'the panel is not pinned to the top-right');
});
