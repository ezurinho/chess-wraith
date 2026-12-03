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

// `prepare` decides what the next green main run publishes. When the script
// did not change since the tag, skip must leave the notes byte-identical
// instead of republishing them as "Maintenance release."; when it did change,
// the notes must be published again. These fixtures are real git repos whose
// tools/release.js is the real file, so the decision runs as the workflow
// runs it, not as a copy of it.
const VERSION = '1.0.0';
const IDENTITY = [
  '-c', 'user.name=ezurinho',
  '-c', 'user.email=300234059+ezurinho@users.noreply.github.com',
  '-c', 'commit.gpgsign=false',
  '-c', 'tag.gpgsign=false'
];
// A runner that exports GIT_DIR would point the fixture's git at the wrong
// repository, so both the setup and the script spawn get a clean env.
const GIT_ENV = { ...process.env };
for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY']) {
  delete GIT_ENV[key];
}

function releaseFixture(options = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'chess-wraith-release-'));
  const write = (relative, text) => {
    const target = path.join(root, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text);
  };
  const git = (...args) => execFileSync('git', [...IDENTITY, ...args], {
    cwd: root,
    encoding: 'utf8',
    env: GIT_ENV
  });

  // The real script, not a copy of its logic: the fixture root is its ROOT.
  write('tools/release.js', fs.readFileSync(path.join(ROOT, 'tools', 'release.js')));
  // The two tools a bump runs; skip must never reach either of them.
  write('tools/build.js', '#!/usr/bin/env node\n');
  write('tools/readme.js', '#!/usr/bin/env node\n');
  write('chess-wraith.user.js', `// ==UserScript==\n// @version      ${VERSION}\n// ==/UserScript==\n`);
  write('chess-wraith.meta.js', `// @version      ${VERSION}\n`);
  write('src/00-header.js', `// @version      ${VERSION}\n`);
  write('src/10-config.js', `const VERSION = '${VERSION}';\n`);
  write('package.json', JSON.stringify({ name: 'chess-wraith', version: VERSION }, null, 2));
  write('package-lock.json', JSON.stringify({
    name: 'chess-wraith',
    version: VERSION,
    lockfileVersion: 3,
    packages: { '': { name: 'chess-wraith', version: VERSION } }
  }, null, 2));
  write('update.json', JSON.stringify({ version: VERSION }, null, 2));
  write('README.md', `[![version](https://img.shields.io/badge/version-${VERSION}-green.svg)]` +
    `(https://github.com/ezurinho/chess-wraith/releases/tag/v${VERSION})\n`);
  write('CHANGELOG.md', `# Changelog\n\n## ${VERSION} - 2026-01-01\n\n- First release.\n`);
  // The notes are untracked in the real repo, like they are here.
  write('.gitignore', '.release-notes.md\n');
  write('.release-notes.md', `# CHESS WRAITH ${VERSION}\n\nThe notes of the published release.\n`);

  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'release: ' + VERSION);
  git('tag', '-a', 'v' + VERSION, '-m', 'CHESS WRAITH ' + VERSION);
  if (options.scriptChanged) {
    // A fix lands after the tag: the version header stays, the code changes.
    write('chess-wraith.user.js', `// ==UserScript==\n// @version      ${VERSION}\n` +
      '// ==/UserScript==\n// fix: an illegal move is never played\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'fix: un movimiento ilegal no se juega');
  } else {
    // A docs-only push after the tag: HEAD moves, the script does not.
    write('docs/research.md', '# research\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'docs: research');
  }
  return { root, git };
}

function prepare(fixture) {
  return spawnSync(process.execPath, [path.join(fixture.root, 'tools', 'release.js'), 'prepare'], {
    cwd: fixture.root,
    encoding: 'utf8',
    env: GIT_ENV
  });
}

test('skip mode leaves the release notes byte-identical', (t) => {
  const fixture = releaseFixture();
  t.after(() => fs.rmSync(fixture.root, { recursive: true, force: true }));
  const notes = path.join(fixture.root, '.release-notes.md');
  const changelog = path.join(fixture.root, 'CHANGELOG.md');
  const before = { notes: fs.readFileSync(notes), changelog: fs.readFileSync(changelog) };

  const run = prepare(fixture);

  assert.equal(run.status, 0, run.stderr || run.stdout);
  assert.match(run.stdout, /^MODE=skip$/m, 'a docs-only push must not bump the version');
  assert.match(run.stdout, /^TAG=v1\.0\.0$/m);
  assert.deepEqual(
    fs.readFileSync(notes),
    before.notes,
    'the notes must stay byte-identical: skip must not write "Maintenance release."'
  );
  assert.deepEqual(fs.readFileSync(changelog), before.changelog, 'skip must not add a changelog entry');
  assert.equal(
    fixture.git('status', '--porcelain', '--untracked-files=normal'),
    '',
    'skip must not leave a modified file'
  );
});

// The other half of the same decision: a pin that only says "always skip" is
// as wrong as one that never skips, so this proves the branch still
// publishes when the script did change since the tag.
test('a changed script bumps and republishes the notes', (t) => {
  const fixture = releaseFixture({ scriptChanged: true });
  t.after(() => fs.rmSync(fixture.root, { recursive: true, force: true }));
  const notes = path.join(fixture.root, '.release-notes.md');
  const before = fs.readFileSync(notes, 'utf8');

  const run = prepare(fixture);

  assert.equal(run.status, 0, run.stderr || run.stdout);
  assert.match(run.stdout, /^MODE=bump$/m, 'a script change must publish a new version');
  assert.match(run.stdout, /^VERSION=1\.0\.1$/m);
  assert.match(run.stdout, /^TAG=v1\.0\.1$/m);
  const after = fs.readFileSync(notes, 'utf8');
  assert.notEqual(after, before, 'a changed script republishes the notes');
  assert.match(after, /^# CHESS WRAITH 1\.0\.1$/m);
  assert.ok(after.includes('- fix: un movimiento ilegal no se juega'), 'the notes list the new commit');
  assert.ok(
    fs.readFileSync(path.join(fixture.root, 'CHANGELOG.md'), 'utf8').includes('## 1.0.1 '),
    'a bump adds its changelog entry'
  );
});
