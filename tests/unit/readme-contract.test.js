'use strict';

// The README names npm scripts, release files and the panel corner. Each of
// those is a promise the repo has to keep: a renamed script or a release file
// that stops being built leaves the install steps broken with no other test
// noticing.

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
  for (const file of [...files, 'SHA256SUMS.txt']) {
    assert.ok(workflow.includes(file), `release.yml no longer ships ${file}`);
  }
  assert.ok(!workflow.includes('Launcher.exe'), 'release.yml still ships a launcher');
});

test('the README links the limits and ban risk page', () => {
  assert.ok(exists('docs/LIMITS.md'), 'docs/LIMITS.md is missing');
  assert.ok(README.includes('docs/LIMITS.md'), 'the README does not link docs/LIMITS.md');
  const limits = read('docs/LIMITS.md');
  assert.match(limits, /ban/i, 'the limits page must name the ban risk');
  assert.match(limits, /single threaded|one thread/i, 'the limits page must name the engine thread limit');
});

test('the panel credits the build', () => {
  const panel = read('src/81-panel-html.js');
  const config = read('src/10-config.js');
  assert.match(panel, /PROFILE.credit/, 'the panel takes its credit from the profile');
  assert.match(config, /credit: 'made by players'/, 'the profile carries the public credit');
});

test('the documented panel corner matches the panel CSS', () => {
  assert.ok(README.includes('top-right'), 'the README no longer says top-right');
  const panel = read('src/80-panel-css.js');
  assert.match(panel, /position:fixed;top:16px;right:16px/, 'the panel is not pinned to the top-right');
});
