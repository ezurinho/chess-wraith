'use strict';

/*
 * The README describes the launcher, so the launcher is the source of truth.
 * This runs the real help and status paths, compares every accepted flag and
 * every documented command, and checks the version the binary reports.
 */

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const README = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
const PACKAGE = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const LAUNCHER = process.argv[2];

function fail(message) {
  console.error('readme-cli: ' + message);
  process.exit(1);
}

if (!LAUNCHER) fail('pass the host launcher path');
if (!fs.existsSync(LAUNCHER)) fail('launcher does not exist: ' + LAUNCHER);

const help = spawnSync(LAUNCHER, ['--help'], { encoding: 'utf8' });
if (help.status !== 0 && help.status !== 2) {
  fail('launcher --help exited ' + help.status + ': ' + (help.stderr || help.stdout).trim());
}
const helpText = (help.stdout || '') + '\n' + (help.stderr || '');
const accepted = new Set(['--help']);
for (const match of helpText.matchAll(/^\s+-{1,2}([a-z][a-z0-9-]*)/gm)) {
  accepted.add('--' + match[1]);
}
if (accepted.size < 2) fail('launcher --help printed no flags');

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'chess-readme-'));
try {
  const statusFile = path.join(folder, 'status.json');
  const status = spawnSync(LAUNCHER, ['--no-open', '--status-file', statusFile], {
    encoding: 'utf8',
    env: { ...process.env, XDG_CONFIG_HOME: folder, LOCALAPPDATA: folder }
  });
  if (status.status !== 0) {
    fail('launcher status run exited ' + status.status + ': ' + (status.stderr || status.stdout).trim());
  }
  let report;
  try {
    report = JSON.parse(fs.readFileSync(statusFile, 'utf8'));
  } catch (error) {
    fail('launcher did not write a JSON status report: ' + error.message);
  }
  if (report.version !== PACKAGE.version) {
    fail('launcher reports version ' + report.version + ', package.json says ' + PACKAGE.version);
  }
} finally {
  fs.rmSync(folder, { recursive: true, force: true });
}

const named = new Set();
for (const match of README.matchAll(/(?<![\w-])--[a-z][a-z0-9-]*/g)) {
  named.add(match[0]);
}
const missing = [...accepted].filter((flag) => !named.has(flag)).sort();
if (missing.length) fail('README is missing launcher flags: ' + missing.join(', '));
const unknown = [...named].filter((flag) => !accepted.has(flag)).sort();
if (unknown.length) fail('README names flags the launcher rejects: ' + unknown.join(', '));

for (const match of README.matchAll(/npm run ([a-z][a-z0-9:-]*)/g)) {
  if (!PACKAGE.scripts || !PACKAGE.scripts[match[1]]) {
    fail('README runs npm run ' + match[1] + ', which package.json does not define');
  }
}
if (!README.includes('npm ci')) fail('README does not show npm ci');

const tag = README.match(/releases\/tag\/v(\d+\.\d+\.\d+)/);
if (!tag) fail('README has no release tag');
if (tag[1] !== PACKAGE.version) {
  fail('README links v' + tag[1] + ', package.json says ' + PACKAGE.version);
}
if (!README.includes('CHESS-WRAITH-Launcher.exe')) {
  fail('README does not name the launcher executable');
}

console.log('readme-cli: ' + accepted.size + ' flags, ' + PACKAGE.version + ' version, commands match');
