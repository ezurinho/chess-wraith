#!/usr/bin/env node
'use strict';

/*
 * Release helper for CHESS WRAITH.
 *
 * `check`   verifies that every public version marker agrees.
 * `prepare` decides what the next green main run should publish and, when
 *           needed, bumps the patch version and writes the release notes.
 *
 * It intentionally has no dependencies: GitHub Actions runs it with Node 22.
 */

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const authorship = require('./authorship');

const ROOT = path.resolve(__dirname, '..');
const RELEASE_INSTALL = 'https://github.com/ezurinho/chess-wraith/releases/latest/download/chess-wraith.user.js';
const NOTES_FILE = path.join(ROOT, '.release-notes.md');

const FILES = {
  script: 'chess-wraith.user.js',
  meta: 'chess-wraith.meta.js',
  pkg: 'package.json',
  lock: 'package-lock.json',
  manifest: 'update.json',
  readme: 'README.md',
  changelog: 'CHANGELOG.md',
  headerSource: 'src/00-header.js',
  configSource: 'src/10-config.js'
};

function readFile(relative) {
  return fs.readFileSync(path.join(ROOT, relative), 'utf8');
}

function writeFile(relative, text) {
  fs.writeFileSync(path.join(ROOT, relative), text);
}

function git(args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
}

function tagExists(tag) {
  return spawnSync('git', ['rev-parse', '-q', '--verify', 'refs/tags/' + tag], {
    cwd: ROOT,
    stdio: 'ignore'
  }).status === 0;
}

function extractVersion(line) {
  // From // @version      1.2.0 or const VERSION = '1.2.0'
  var idx = line.indexOf('version');
  if (idx < 0) return '';
  var after = line.substring(idx + 7).trim();
  // Remove leading spaces and non-version chars
  var start = after.search(/\d/);
  if (start < 0) return '';
  var s = after.substring(start);
  // Take up to 3 number groups separated by dots
  var end = s.search(/[^\d.]/);
  if (end < 0) end = s.length;
  return s.substring(0, end);
}

function versions() {
  var script = readFile(FILES.script);
  var meta = readFile(FILES.meta);
  var headerSource = readFile(FILES.headerSource);
  var configSource = readFile(FILES.configSource);
  var pkg = JSON.parse(readFile(FILES.pkg));
  var lock = JSON.parse(readFile(FILES.lock));
  var manifest = JSON.parse(readFile(FILES.manifest));
  var readme = readFile(FILES.readme);

  // Script @version - find line with @version and extract
  var scriptVersion = '';
  var sl = script.split('\n');
  for (var i = 0; i < sl.length; i++) {
    var v = extractVersion(sl[i]);
    if (v && /^\d+\.\d+\.\d+$/.test(v)) {
      scriptVersion = v;
      break;
    }
  }

  // Constant VERSION
  var constantVersion = '';
  var ci = configSource.indexOf("const VERSION = '");
  if (ci >= 0) {
    var ce = configSource.indexOf("';", ci);
    if (ce < 0) ce = configSource.length;
    constantVersion = configSource.substring(ci + "const VERSION = '".length, ce).trim();
  }

  // Meta @version
  var metaVersion = '';
  var ml = meta.split('\n');
  for (var i = 0; i < ml.length; i++) {
    var v = extractVersion(ml[i]);
    if (v && /^\d+\.\d+\.\d+$/.test(v)) {
      metaVersion = v;
      break;
    }
  }

  // Source header @version
  var sourceHeaderVersion = '';
  var hl = headerSource.split('\n');
  for (var i = 0; i < hl.length; i++) {
    var v = extractVersion(hl[i]);
    if (v && /^\d+\.\d+\.\d+$/.test(v)) {
      sourceHeaderVersion = v;
      break;
    }
  }

  // Source VERSION constant
  var sourceConfigVersion = '';
  var sci = configSource.indexOf("const VERSION = '");
  if (sci >= 0) {
    var sc = configSource.indexOf("';", sci);
    if (sc < 0) sc = configSource.length;
    sourceConfigVersion = configSource.substring(sci + "const VERSION = '".length, sc).trim();
  }

  // Package version
  var packageVersion = String(pkg.version || '');

  // README badge and release link
  var badge = readme.match(/version-(\d+\.\d+\.\d+)-/);
  var readmeBadge = badge ? badge[1] : '';
  var release = readme.match(/releases\/tag\/v(\d+\.\d+\.\d+)/);
  var readmeRelease = release ? release[1] : '';

  return {
    script: scriptVersion,
    constant: constantVersion,
    meta: metaVersion,
    sourceHeader: sourceHeaderVersion,
    sourceConfig: sourceConfigVersion,
    package: packageVersion,
    lock: String(lock.version || ''),
    lockRoot: String((lock.packages && lock.packages[''] && lock.packages[''].version) || ''),
    manifest: String(manifest.version || ''),
    readmeBadge: readmeBadge,
    readmeRelease: readmeRelease
  };
}

function check() {
  // Only the owner may appear in the history, and no commit may credit another
  // tool. A version that agrees everywhere is still not publishable if this
  // fails.
  var problems = authorship.audit(ROOT);
  if (problems.length) {
    throw new Error(problems[0] + (problems.length > 1 ? ` (+${problems.length - 1} more)` : ''));
  }
  var found = versions();
  var expected = found.script;
  var bad = [];
  for (var [key, value] of Object.entries(found)) {
    if (value !== expected) bad.push(key + '=' + value);
  }
  if (bad.length) {
    throw new Error('Version mismatch: ' + bad.join(', ') + ' (expected ' + expected +').');
  }
  if (!/^\d+\.\d+\.\d+$/.test(expected)) throw new Error('Version is not a plain semver: ' + expected);
  return expected;
}

function tags() {
  var output = git(['tag', '--sort=-v:refname']);
  if (!output) return [];
  return output.split('\n').filter(function(tag) { return /^v\d+\.\d+\.\d+$/.test(tag); });
}

function latestTag() {
  var list = tags();
  return list[0] || '';
}

function bumpPatch(version) {
  var m = version.match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (!m) throw new Error('Cannot bump non-semver version: ' + version);
  return m[1] + '.' + m[2] + '.' + (Number(m[3]) + 1);
}

function commitsSince(tag) {
  var range = tag ? tag + '..HEAD' : 'HEAD';
  var args = ['log', '--no-merges', '--pretty=format:%s'];
  if (!tag) args.push('--max-count=20');
  args.push(range);
  var output = git(args);
  if (!output) return [];
  return output.split('\n').map(function(line) { return line.trim(); }).filter(Boolean);
}

function releaseBullets(tag) {
  var subjects = commitsSince(tag);
  var filtered = [];
  for (var i = 0; i < subjects.length; i++) {
    var s = subjects[i];
    if (s.indexOf('release') === 0) continue; // starts with "release"
    if (s.indexOf('[skip ci]') >= 0) continue;
    if (/^(ci|docs|chore)(\(|:)/.test(s)) continue;
    filtered.push(s);
  }
  var unique = [...new Set(filtered)];
  return unique.length ? unique.map(function(subject) { return '- ' + subject; }) : ['- Maintenance release.'];
}

function setVersion(next) {
  var header = readFile(FILES.headerSource);
  var configSource = readFile(FILES.configSource);
  var previous = JSON.parse(readFile(FILES.pkg)).version;
  var pkg = readFile(FILES.pkg);
  var lock = readFile(FILES.lock)
    .split('"version": "' + previous + '"').join('"version": "' + next + '"');
  var readme = readFile(FILES.readme);

  header = header.replace(/^\/\/ @version\s+\S+/m, '// @version      ' + next);
  configSource = configSource.replace(/const VERSION = '[^']+';/, "const VERSION = '" + next + "';");
  configSource = configSource.replace(/chess-wraith@v\d+\.\d+\.\d+\/vendor/, 'chess-wraith@v' + next + '/vendor');
  pkg = pkg.replace(/("version":\s*")[^"]+(")/, '$1' + next + '$2');
  readme = readme.replace(/version-\d+\.\d+\.\d+-/, 'version-' + next + '-');
  readme = readme.replace(/releases\/tag\/v\d+\.\d+\.\d+/g, 'releases/tag/v' + next);

  writeFile(FILES.headerSource, header);
  writeFile(FILES.configSource, configSource);
  writeFile(FILES.pkg, pkg);
  writeFile(FILES.lock, lock);
  writeFile(FILES.readme, readme);

  execFileSync(process.execPath, [path.join(ROOT, 'tools/build.js')], {
    cwd: ROOT,
    stdio: 'inherit'
  });
}

function addChangelog(version, bullets) {
  var old = readFile(FILES.changelog);
  if (old.includes('## ' + version + ' ')) return;
  var eol = old.includes('\r\n') ? '\r\n' : '\n';
  var date = new Date().toISOString().slice(0, 10);
  var entry = ['## ' + version + ' - ' + date, '', ...bullets, '', ''].join(eol);
  var updated = old.replace(/^(# Changelog\r?\n\r?\n)/, '$1' + entry);
  if (updated === old) throw new Error('CHANGELOG.md has no "# Changelog" header.');
  writeFile(FILES.changelog, updated);
}

function changelogBullets(version) {
  var text = readFile(FILES.changelog);
  var start = text.indexOf('## ' + version + ' ');
  if (start < 0) return ['- Maintenance release.'];
  var lines = text.slice(start).split('\n').slice(1);
  var bullets = [];
  for (var i = 0; i < lines.length; i++) {
    if (/^## /.test(lines[i])) break;
    if (/^- /.test(lines[i])) bullets.push(lines[i].trim());
  }
  return bullets.length ? bullets : ['- Maintenance release.'];
}

function writeNotes(version, bullets) {
  var lines = [
    '# CHESS WRAITH ' + version,
    '',
    'Published by the manual release workflow after the full check suite passed.',
    '',
    '## Changes',
    '',
    ...bullets,
    '',
    '## Verification',
    '',
    'GitHub Actions: build check, lint, README/release consistency and the full unit suite passed.',
    '',
    '## Install or update',
    '',
    RELEASE_INSTALL,
    ''
  ];
  fs.writeFileSync(NOTES_FILE, lines.join('\n'), 'utf8');
}

function prepare(requested) {
  // A release starts from a clean tree: if the fix is uncommitted, the diff
  // against the tag does not see it and the tag publishes the previous version.
  if (git(['status', '--porcelain'])) {
    throw new Error('release: commit or stash the working tree before prepare');
  }
  // The published file has to be the exact build of src/.
  execFileSync(process.execPath, [path.join(ROOT, 'tools', 'build.js'), '--check'], {
    cwd: ROOT,
    stdio: 'pipe'
  });
  var current = check();
  var requestedVersion = String(requested || '').replace(/^v/, '');
  if (requestedVersion && !/^\d+\.\d+\.\d+$/.test(requestedVersion)) {
    throw new Error('Requested version is not a plain semver: ' + requestedVersion);
  }
  var currentTag = 'v' + current;
  var tagged = tagExists(currentTag);

  var mode = 'publish';
  var previous = latestTag();

  if (tagged) {
    previous = currentTag;
    var changed = git(['diff', '--name-only', currentTag + '..HEAD', '--', FILES.script]);
    mode = changed ? 'bump' : 'skip';
  }

  var next = requestedVersion || (mode === 'bump' ? bumpPatch(current) : current);
  if (requestedVersion && requestedVersion !== current) mode = 'bump';
  // Skip means the script did not change: the notes and the changelog are the
  // published record of a release, and a docs-only push must not rewrite them
  // with "Maintenance release." (releaseBullets drops docs, chore and ci).
  if (mode === 'skip') {
    // A retry of an already published tag still needs the notes file for the
    // workflow's final check. The changelog section is the published record.
    writeNotes(next, changelogBullets(next));
    console.log('MODE=' + mode);
    console.log('VERSION=' + next);
    console.log('TAG=v' + next);
    console.log('PREV_TAG=' + (previous || ''));
    return;
  }
  var bullets = releaseBullets(previous);

  setVersion(next);
  addChangelog(next, bullets);
  execFileSync(process.execPath, [path.join(ROOT, 'tools/readme.js'), 'sync'], {
    cwd: ROOT,
    stdio: 'inherit'
  });

  writeNotes(next, bullets);

  console.log('MODE=' + mode);
  console.log('VERSION=' + next);
  console.log('TAG=v' + next);
  console.log('PREV_TAG=' + (previous || ''));
}

try {
  var command = process.argv[2] || 'check';
  if (command === 'check') {
    var version = check();
    console.log('version ' + version + ' is consistent');
  } else if (command === 'prepare') {
    prepare(process.argv[3]);
  } else {
    throw new Error('Unknown command: ' + command);
  }
} catch (error) {
  console.error('release: ' + error.message);
  process.exit(1);
}