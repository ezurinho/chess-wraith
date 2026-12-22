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

test('the release workflow only fills an existing release', () => {
  const docs = fs.readFileSync(path.join(ROOT, 'docs', 'releasing.md'), 'utf8');
  assert.doesNotMatch(workflow, /release\.js notes/,
    'the workflow must not call a release.js command that does not exist');
  assert.match(workflow, /test -s \.release-notes\.md/);
  assert.match(workflow, /--notes-file \.release-notes\.md/);
  // A release made with GITHUB_TOKEN is authored by github-actions[bot].
  // Only the owner creates releases locally; the workflow fills assets.
  assert.doesNotMatch(workflow, /gh release create/,
    'the workflow must not create a release with GITHUB_TOKEN');
  assert.match(workflow, /gh release view "\$TAG"[\s\S]*Create it locally as ezurinho/,
    'the workflow must stop with a notice when the release is missing');
  assert.match(workflow, /gh release upload "\$TAG"[\s\S]*--clobber/,
    'the workflow must replace the published assets');
  assert.match(workflow, /gh release edit "\$TAG"[\s\S]*--notes-file/,
    'the workflow must refresh the notes');
  assert.match(docs, /Only `ezurinho` creates a release/);
  assert.doesNotMatch(docs, /publishes with the\s+workflow token/,
    'the docs must not describe the workflow as the publisher');
});

test('a release retry reuses the tag and refreshes the release', () => {
  assert.match(workflow, /rev-parse -q --verify "refs\/tags\/\$TAG"/,
    'the workflow must accept an existing tag on a retry');
  assert.match(workflow, /git rev-list -n 1 "\$TAG"/,
    'an existing tag must point at the same commit');
  assert.match(workflow, /gh release view "\$TAG"/);
  assert.match(workflow, /gh release upload "\$TAG"[\s\S]*--clobber/,
    'a retry must replace the published assets');
  assert.match(workflow, /gh release edit "\$TAG"[\s\S]*--notes-file/,
    'a retry must refresh the notes');
});

test('release check passes on the current tree', () => {
  const run = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'release.js'), 'check'], {
    cwd: ROOT,
    encoding: 'utf8'
  });
  assert.equal(run.status, 0, run.stderr || run.stdout);
});

test('the ship helper verifies the tag and uploads the checksum file', () => {
  const ship = fs.readFileSync(path.join(ROOT, 'tools', 'ship.js'), 'utf8');
  assert.match(ship, /run\('gh', \['release', 'create', `v\$\{version\}`, '--verify-tag'/);
  assert.match(ship, /'SHA256SUMS\.txt'/);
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

function releaseFixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'chess-wraith-release-'));
  // Registered before the first git call, so a broken setup cannot leak it.
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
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
  // Its authorship guard is real too, so the fixture history is audited by the
  // same module the release workflow runs.
  write('tools/authorship.js', fs.readFileSync(path.join(ROOT, 'tools', 'authorship.js')));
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
  write('README.md', `[![Download](https://img.shields.io/badge/Download-v${VERSION}-blue.svg)]` +
    `(https://github.com/ezurinho/chess-wraith/releases/latest) · ` +
    `[![version](https://img.shields.io/badge/version-${VERSION}-green.svg)]` +
    `(https://github.com/ezurinho/chess-wraith/releases/tag/v${VERSION})\n`);
  write('CHANGELOG.md', `# Changelog\n\n## ${VERSION} - 2026-01-01\n\n- First release.\n`);
  // The notes are untracked in the real repo, like they are here.
  write('.gitignore', '.release-notes.md\n');
  write('.release-notes.md', `# CHESS WRAITH ${VERSION}\n\nThe notes of the published release.\n`);

  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'release: ' + VERSION);
  git('tag', '-a', 'v' + VERSION, '-m', 'CHESS WRAITH ' + VERSION);
  return {
    root,
    git,
    write,
    notes: path.join(root, '.release-notes.md'),
    changelog: path.join(root, 'CHANGELOG.md')
  };
}

// A docs-only push after the tag: HEAD moves, the script does not.
function afterTagDocsPush(fixture) {
  fixture.write('docs/research.md', '# research\n');
  fixture.git('add', '-A');
  fixture.git('commit', '-q', '-m', 'docs: research');
}

// A fix lands after the tag: the version header stays, the code changes.
function afterTagScriptChange(fixture) {
  fixture.write('chess-wraith.user.js', `// ==UserScript==\n// @version      ${VERSION}\n` +
    '// ==/UserScript==\n// fix: an illegal move is never played\n');
  fixture.git('add', '-A');
  fixture.git('commit', '-q', '-m', 'fix: un movimiento ilegal no se juega');
}

// A test-only commit lands after the tag: it must not reach the notes.
function afterTagTestChange(fixture) {
  fixture.write('tests/unit/example.test.js', '// test\n');
  fixture.git('add', '-A');
  fixture.git('commit', '-q', '-m', 'test: keep renders out of the tree');
}

// Both production callers pass the version they were dispatched with.
function prepareOk(fixture, version) {
  const args = [path.join(fixture.root, 'tools', 'release.js'), 'prepare'];
  if (version) args.push(version);
  const run = spawnSync(process.execPath, args, {
    cwd: fixture.root,
    encoding: 'utf8',
    env: GIT_ENV
  });
  assert.equal(run.status, 0, run.stderr || run.stdout);
  return run.stdout;
}

test('skip mode leaves the release notes byte-identical', (t) => {
  const fixture = releaseFixture(t);
  const before = {
    notes: fs.readFileSync(fixture.notes),
    changelog: fs.readFileSync(fixture.changelog)
  };
  afterTagDocsPush(fixture);

  // Re-running the release for the version that is already published: the
  // version `ship.js` and the workflow pass must not force a bump by itself.
  const stdout = prepareOk(fixture, VERSION);

  assert.match(stdout, /^MODE=skip$/m, 'a docs-only push must not bump the version');
  assert.match(stdout, /^TAG=v1\.0\.0$/m);
  assert.deepEqual(
    fs.readFileSync(fixture.notes),
    before.notes,
    'the notes must stay byte-identical: skip must not write "Maintenance release."'
  );
  assert.deepEqual(
    fs.readFileSync(fixture.changelog),
    before.changelog,
    'skip must not add a changelog entry'
  );
  assert.equal(
    fixture.git('status', '--porcelain', '--untracked-files=normal'),
    '',
    'skip must not leave a modified file'
  );
});

// The other half of the same decision: a pin that only says "always skip" is
// as wrong as one that never skips, so this proves the branch still publishes
// when the script did change since the tag.
test('the release workflow runs the same gates as CI', () => {
  const checkWorkflow = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'check.yml'), 'utf8');
  for (const gate of ['npm run check', 'npm run test:coverage', 'npm run test:browser']) {
    assert.ok(checkWorkflow.includes(gate), `check.yml must run ${gate}`);
    assert.ok(workflow.includes(gate), `release.yml must run ${gate}`);
  }
  assert.match(workflow, /npm audit --omit=dev --audit-level=high/);
});


test('a dirty tree never prepares a release', (t) => {
  const fixture = releaseFixture(t);
  fixture.write('src/10-config.js', `const VERSION = '${VERSION}'; // sin commitear\n`);
  const run = spawnSync(process.execPath, [path.join(fixture.root, 'tools', 'release.js'), 'prepare'], {
    cwd: fixture.root,
    encoding: 'utf8',
    env: GIT_ENV
  });

  assert.notEqual(run.status, 0, 'prepare must refuse a dirty tree');
  assert.match(run.stderr, /commit or stash/);
});


test('a changed script bumps and republishes the notes', (t) => {
  const fixture = releaseFixture(t);
  const before = fs.readFileSync(fixture.notes, 'utf8');
  afterTagScriptChange(fixture);

  const stdout = prepareOk(fixture);

  assert.match(stdout, /^MODE=bump$/m, 'a script change must publish a new version');
  assert.match(stdout, /^VERSION=1\.0\.1$/m);
  assert.match(stdout, /^TAG=v1\.0\.1$/m);
  const after = fs.readFileSync(fixture.notes, 'utf8');
  assert.notEqual(after, before, 'a changed script republishes the notes');
  assert.match(after, /^# CHESS WRAITH 1\.0\.1$/m);
  assert.ok(after.includes('- fix: un movimiento ilegal no se juega'), 'the notes list the new commit');
  assert.ok(
    fs.readFileSync(fixture.changelog, 'utf8').includes('## 1.0.1 '),
    'a bump adds its changelog entry'
  );
  const readme = fs.readFileSync(path.join(fixture.root, 'README.md'), 'utf8');
  assert.ok(readme.includes('Download-v1.0.1-'), 'a bump rewrites the download badge');
  assert.ok(readme.includes('version-1.0.1-'), 'a bump rewrites the version badge');
  assert.ok(readme.includes('releases/tag/v1.0.1'), 'a bump rewrites the release link');
});

test('test commits stay out of the release notes', (t) => {
  const fixture = releaseFixture(t);
  afterTagScriptChange(fixture);
  afterTagTestChange(fixture);
  prepareOk(fixture);
  const notes = fs.readFileSync(fixture.notes, 'utf8');
  assert.ok(notes.includes('- fix: un movimiento ilegal no se juega'));
  assert.ok(!notes.includes('keep renders out of the tree'),
    'test: commits must not be listed as release changes');
});
