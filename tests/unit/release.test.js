'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');

const ROOT = path.join(__dirname, '..', '..');
const release = fs.readFileSync(path.join(ROOT, 'tools', 'release.js'), 'utf8');
const workflow = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'release.yml'), 'utf8');

test('release check reads the lockfile and the README release link', () => {
  assert.match(release, /lock: 'package-lock\.json'/);
  assert.match(release, /lockRoot:/, 'the nested packages[""] version must be checked too');
  assert.match(release, /readmeRelease:/, 'the README release link must be checked too');
});

test('the bump rewrites both lockfile version fields', () => {
  assert.match(release, /split\('"version": "' \+ previous \+ '"'\)/,
    'the lockfile rewrite must target the previous project version, not every dependency');
  assert.match(workflow, /git add [^\n]*package-lock\.json/,
    'the release commit must stage the lockfile');
});

test('the release workflow publishes the notes prepare wrote', () => {
  assert.doesNotMatch(workflow, /release\.js notes/,
    'the workflow must not call a release.js command that does not exist');
  assert.match(workflow, /test -s \.release-notes\.md/);
  assert.match(workflow, /gh release create/);
  assert.match(workflow, /--notes-file \.release-notes\.md/);
});

test('release check passes on the current tree', () => {
  const run = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'release.js'), 'check'], {
    cwd: ROOT,
    encoding: 'utf8'
  });
  assert.equal(run.status, 0, run.stderr || run.stdout);
});
