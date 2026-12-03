'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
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

// `prepare` decides what the next green main run publishes. A docs-only push
// after the tag leaves the script unchanged, so it must not republish the notes:
// skip returns before `releaseBullets` could turn them into "Maintenance
// release." The fixture is a real git repo whose tools/release.js is the real
// file, so the whole decision runs, not a copy of it.
const IDENTITY = [
  '-c',
  'user.name=ezurinho',
  '-c',
  'user.email=300234059+ezurinho@users.noreply.github.com',
  '-c',
  'commit.gpgsign=false',
  '-c',
  'tag.gpgsign=false'
];

function releaseFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'chess-wraith-release-'));
  const write = (relative, text) => {
    const target = path.join(root, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text);
  };
  const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
  const git = (...args) => execFileSync('git', [...IDENTITY, ...args], {
    cwd: root,
    encoding: 'utf8'
  });

  // The real script, not a copy of its logic: the fixture root is its ROOT.
  write('tools/release.js', fs.readFileSync(path.join(ROOT, 'tools', 'release.js')));
  write('chess-wraith.user.js', '// ==UserScript==\n// @version      1.0.0\n// ==/UserScript==\n');
  write('chess-wraith.meta.js', '// @version      1.0.0\n');
  write('src/00-header.js', '// @version      1.0.0\n');
  write('src/10-config.js', "const VERSION = '1.0.0';\n");
  write('package.json', JSON.stringify({ name: 'chess-wraith', version: '1.0.0' }));
  write('package-lock.json', JSON.stringify({
    name: 'chess-wraith',
    version: '1.0.0',
    lockfileVersion: 3,
    packages: { '': { name: 'chess-wraith', version: '1.0.0' } }
  }));
  write('update.json', JSON.stringify({ version: '1.0.0' }));
  write('README.md', '[![version](https://img.shields.io/badge/version-1.0.0-green.svg)]' +
    '(https://github.com/ezurinho/chess-wraith/releases/tag/v1.0.0)\n');
  write('CHANGELOG.md', '# Changelog\n\n## 1.0.0 - 2026-01-01\n\n- First release.\n');
  write('.release-notes.md', '# CHESS WRAITH 1.0.0\n\nThe notes of the published release.\n');

  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-q', '-m', 'release: 1.0.0');
  git('tag', '-a', 'v1.0.0', '-m', 'CHESS WRAITH 1.0.0');
  // A docs-only push after the tag: HEAD moves, the script does not.
  write('docs/research.md', '# research\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'docs: research');
  return { root, read, git };
}

test('skip mode leaves the release notes byte-identical', (t) => {
  const fixture = releaseFixture();
  t.after(() => fs.rmSync(fixture.root, { recursive: true, force: true }));

  const notesPath = path.join(fixture.root, '.release-notes.md');
  const before = {
    notes: fs.readFileSync(notesPath),
    changelog: fixture.read('CHANGELOG.md')
  };
  const env = { ...process.env };
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY']) {
    delete env[key];
  }
  const run = spawnSync(process.execPath, [path.join(fixture.root, 'tools', 'release.js'), 'prepare'], {
    cwd: fixture.root,
    encoding: 'utf8',
    env
  });

  assert.equal(run.status, 0, run.stderr || run.stdout);
  assert.match(run.stdout, /^MODE=skip$/m, 'a docs-only push must not bump the version');
  assert.match(run.stdout, /^TAG=v1\.0\.0$/m);
  assert.deepEqual(
    fs.readFileSync(notesPath),
    before.notes,
    'the notes must stay byte-identical: skip must not write "Maintenance release."'
  );
  assert.equal(fixture.read('CHANGELOG.md'), before.changelog, 'skip must not add a changelog entry');
  assert.equal(fixture.git('status', '--porcelain'), '', 'skip must not leave a modified file');
});
