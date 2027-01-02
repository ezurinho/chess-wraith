#!/usr/bin/env node
// Repo agent CLI for CHESS WRAITH.
//
//   node tools/agent-cli.mjs run [--dry-run] [--json]
//   node tools/agent-cli.mjs status [--json]
//   node tools/agent-cli.mjs reset-memory
//
// It imports the same core as the userscript (src/agent.js) and adds the real
// repo probes and the safe file actions. Memory lives in .agent/memory.json.
// Every child process runs hidden (windowsHide) so nothing opens on the screen.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const agent = require('../src/agent.js');
const presets = require('./presets.js');

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(HERE, '..');
const QUICK_TESTS = [
  'tests/unit/docs.test.js',
  'tests/unit/readme.test.js',
  'tests/unit/integrity.test.js',
  'tests/unit/readme-contract.test.js'
];
const TEST_CACHE_RELATIVE = '.agent/test-cache.json';
const TEST_CACHE_TTL_MS = 10 * 60 * 1000;
const QUICK_CACHE_FILES = [
  'package.json',
  'package-lock.json',
  'README.md',
  'CHANGELOG.md',
  'update.json',
  'SHA256SUMS.txt',
  'chess-wraith.user.js',
  'chess-wraith.meta.js',
  'docs/research.md',
  'docs/PRESETS.md',
  'docs/LIMITS.md'
];
const QUICK_CACHE_DIRS = ['src', 'tools', 'tests/unit', '.github/workflows'];

function parseArgs(argv) {
  const args = { command: 'run', dryRun: false, json: false, offline: process.env.AGENT_OFFLINE === '1', noCache: process.env.AGENT_NO_CACHE === '1', root: DEFAULT_ROOT, help: false };
  const rest = [];
  for (let i = 0; i < argv.length; i += 1) {
    const item = argv[i];
    if (item === '--dry-run') args.dryRun = true;
    else if (item === '--json') args.json = true;
    else if (item === '--offline') args.offline = true;
    else if (item === '--no-cache') args.noCache = true;
    else if (item === '--help' || item === '-h') args.help = true;
    else if (item === '--root') {
      i += 1;
      if (i >= argv.length) throw new Error('--root needs a folder');
      args.root = path.resolve(argv[i]);
    } else if (item.startsWith('--root=')) {
      args.root = path.resolve(item.slice('--root='.length));
    } else if (item.startsWith('-')) {
      throw new Error(`unknown option: ${item}`);
    } else {
      rest.push(item);
    }
  }
  if (rest.length) args.command = rest[0];
  return args;
}

function readText(root, relative) {
  const file = path.join(root, relative);
  if (!fs.existsSync(file)) return null;
  return fs.readFileSync(file, 'utf8');
}

function readJson(root, relative) {
  const text = readText(root, relative);
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(temp, text);
  fs.renameSync(temp, file);
}

function childEnv() {
  // A CLI call made from inside `node --test` inherits NODE_TEST_CONTEXT, and
  // a nested test runner then prints no summary. Drop it so the quick slice
  // reports its real counts in both places.
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  return env;
}

function runNode(root, args, timeout = 30000) {
  const result = spawnSync(process.execPath, args, {
    cwd: root,
    env: childEnv(),
    encoding: 'utf8',
    windowsHide: true,
    timeout
  });
  return {
    status: result.status,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    error: result.error ? String(result.error.message || result.error) : ''
  };
}

function sha256(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

function firstLine(text) {
  return String(text || '').trim().split(/\r?\n/)[0] || '';
}

function versionMarkers(root) {
  const pkg = readJson(root, 'package.json') || {};
  const lock = readJson(root, 'package-lock.json') || {};
  const manifest = readJson(root, 'update.json') || {};
  const script = readText(root, 'chess-wraith.user.js') || '';
  const meta = readText(root, 'chess-wraith.meta.js') || '';
  const header = readText(root, 'src/00-header.js') || '';
  const config = readText(root, 'src/10-config.js') || '';
  const readme = readText(root, 'README.md') || '';
  const headerVersion = (text) => {
    for (const line of text.split('\n')) {
      if (!/@version/.test(line)) continue;
      const found = line.match(/(\d+\.\d+\.\d+)/);
      if (found) return found[1];
    }
    return '';
  };
  return {
    package: String(pkg.version || ''),
    lock: String(lock.version || ''),
    lockRoot: String((lock.packages && lock.packages[''] && lock.packages[''].version) || ''),
    script: headerVersion(script),
    meta: headerVersion(meta),
    sourceHeader: headerVersion(header),
    sourceConfig: (config.match(/const VERSION = '([^']+)'/) || [])[1] || '',
    mirror: (config.match(/@v(\d+\.\d+\.\d+)\/vendor/) || [])[1] || '',
    manifest: String(manifest.version || ''),
    readmeBadge: (readme.match(/version-(\d+\.\d+\.\d+)-/) || [])[1] || '',
    readmeDownload: (readme.match(/Download-v(\d+\.\d+\.\d+)-/) || [])[1] || '',
    readmeRelease: (readme.match(/releases\/tag\/v(\d+\.\d+\.\d+)/) || [])[1] || ''
  };
}

function checkVersionConsistency(root) {
  const markers = versionMarkers(root);
  const expected = markers.package;
  const bad = Object.keys(markers)
    .filter((key) => markers[key] !== expected)
    .map((key) => `${key}=${markers[key] || 'missing'}`);
  const ok = /^\d+\.\d+\.\d+$/.test(expected) && bad.length === 0;
  return {
    name: 'version_consistency',
    ok,
    detail: ok
      ? `all ${Object.keys(markers).length} markers match ${expected}`
      : `markers disagree with package.json ${expected || '(missing)'}: ${bad.join(', ')}`
  };
}

function checkBuildFreshness(root) {
  const result = runNode(root, ['tools/build.js', '--check'], 30000);
  if (result.error) return { name: 'build_freshness', ok: false, detail: `build check did not run: ${result.error}` };
  if (result.status === 0) {
    return { name: 'build_freshness', ok: true, detail: firstLine(result.stdout) || 'bundle ok' };
  }
  const message = firstLine(result.stderr || result.stdout) || 'build check failed';
  if (/update\.json is stale|SHA256SUMS\.txt is stale/.test(message) && !/user\.js is stale|meta\.js is stale|launcher\//.test(message)) {
    return { name: 'build_freshness', ok: true, detail: 'the bundle matches src/; update.json or SHA256SUMS.txt is stale' };
  }
  return { name: 'build_freshness', ok: false, detail: message };
}

function checkUpdateJson(root) {
  const pkg = readJson(root, 'package.json');
  if (!pkg) return { name: 'update_json', ok: false, detail: 'package.json is missing or not valid JSON' };
  const manifest = readJson(root, 'update.json');
  if (!manifest) return { name: 'update_json', ok: false, detail: 'update.json is missing or not valid JSON' };
  const bundlePath = path.join(root, 'chess-wraith.user.js');
  if (!fs.existsSync(bundlePath)) return { name: 'update_json', ok: false, detail: 'chess-wraith.user.js is missing' };
  const bytes = fs.readFileSync(bundlePath);
  const hash = sha256(bytes);
  const problems = [];
  if (manifest.version !== pkg.version) problems.push(`version=${manifest.version || 'missing'} (package ${pkg.version})`);
  if (manifest.file !== 'chess-wraith.user.js') problems.push(`file=${manifest.file || 'missing'}`);
  if (manifest.size !== bytes.length) problems.push(`size=${manifest.size} (bundle ${bytes.length})`);
  if (manifest.sha256 !== hash) problems.push(`sha256=${String(manifest.sha256 || '').slice(0, 12)} (bundle ${hash.slice(0, 12)})`);
  return {
    name: 'update_json',
    ok: problems.length === 0,
    detail: problems.length
      ? `update.json drifted: ${problems.join(', ')}`
      : `update.json matches the ${bytes.length} byte bundle (${hash.slice(0, 12)})`
  };
}

function expectedSums(root, overrides = {}) {
  const files = ['chess-wraith.user.js', 'chess-wraith.meta.js', 'update.json'];
  const lines = [];
  for (const file of files) {
    let bytes;
    if (Object.prototype.hasOwnProperty.call(overrides, file)) {
      bytes = Buffer.from(overrides[file], 'utf8');
    } else {
      const full = path.join(root, file);
      if (!fs.existsSync(full)) return null;
      bytes = fs.readFileSync(full);
    }
    lines.push(`${sha256(bytes)}  ${file}`);
  }
  return `${lines.join('\n')}\n`;
}

function checkChecksums(root) {
  const sumsPath = path.join(root, 'SHA256SUMS.txt');
  if (!fs.existsSync(sumsPath)) return { name: 'checksums', ok: false, detail: 'SHA256SUMS.txt is missing' };
  const expected = expectedSums(root);
  if (expected === null) return { name: 'checksums', ok: false, detail: 'a release file is missing' };
  const current = fs.readFileSync(sumsPath, 'utf8').replace(/\r\n?/g, '\n');
  if (current === expected) {
    return { name: 'checksums', ok: true, detail: 'SHA256SUMS.txt matches all 3 release files' };
  }
  const currentLines = current.trim().split('\n');
  const expectedLines = expected.trim().split('\n');
  const drifted = expectedLines
    .filter((line) => !currentLines.includes(line))
    .map((line) => line.slice(66));
  return {
    name: 'checksums',
    ok: false,
    detail: `SHA256SUMS.txt drifted: ${drifted.join(', ') || 'format differs'}`
  };
}

function checkTool(root, name, args, okText) {
  const result = runNode(root, args, 30000);
  if (result.error) return { name, ok: false, detail: `did not run: ${result.error}` };
  const detail = firstLine(result.stdout || result.stderr) || (result.status === 0 ? okText : `${name} failed`);
  return { name, ok: result.status === 0, detail };
}

function censusTests(root) {
  const dir = path.join(root, 'tests', 'unit');
  if (!fs.existsSync(dir)) return { files: 0, tests: 0 };
  const files = fs.readdirSync(dir).filter((name) => name.endsWith('.test.js')).sort();
  let tests = 0;
  for (const name of files) {
    const body = fs.readFileSync(path.join(dir, name), 'utf8');
    tests += (body.match(/^test\(/gm) || []).length;
  }
  return { files: files.length, tests };
}

function checkDocsIndex(root) {
  const census = censusTests(root);
  const expected = `| Tests | ${census.files} files | ${census.tests} tests in ${census.files} files`;
  const research = readText(root, 'docs/research.md');
  if (research === null) return { name: 'docs_index', ok: false, detail: 'docs/research.md is missing' };
  const row = (research.match(/^\| Tests \| \d+ files \| \d+ tests in \d+ files.*$/m) || [''])[0];
  if (!row) return { name: 'docs_index', ok: false, detail: 'docs/research.md has no Tests row' };
  if (row.includes(expected)) {
    return { name: 'docs_index', ok: true, detail: `docs/research.md carries the current count (${census.files} files, ${census.tests} tests)` };
  }
  return { name: 'docs_index', ok: false, detail: `docs/research.md says "${row.trim()}" but the suite has ${census.files} files and ${census.tests} tests` };
}

function checkDocsNote(root, version) {
  const relative = `docs/research/round-${version}.md`;
  const file = path.join(root, relative);
  if (!fs.existsSync(file)) {
    return { name: 'docs_note', ok: false, detail: `${relative} is missing` };
  }
  const text = fs.readFileSync(file, 'utf8');
  if (!text.trim()) {
    return { name: 'docs_note', ok: false, detail: `${relative} is empty` };
  }
  if (!text.includes(version)) {
    return { name: 'docs_note', ok: false, detail: `${relative} does not name ${version}` };
  }
  return { name: 'docs_note', ok: true, detail: `${relative} exists and names ${version}` };
}

function scratchFiles(root) {
  const dir = path.join(root, '.agent');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((name) => name.includes('.tmp-'))
    .sort()
    .map((name) => `.agent/${name}`);
}

function checkAgentScratch(root) {
  const files = scratchFiles(root);
  if (!files.length) return { name: 'agent_scratch', ok: true, detail: 'no leftover .agent temp files' };
  return { name: 'agent_scratch', ok: false, detail: `leftover temp files: ${files.join(', ')}` };
}

const AGENT_IGNORE_RULES = [
  '.agent/last-observation.json',
  '.agent/memory.archive-*.json',
  '.agent/test-cache.json',
  '.agent/*.tmp-*'
];

function checkAgentGitignore(root) {
  const file = path.join(root, '.gitignore');
  if (!fs.existsSync(file)) return { name: 'agent_gitignore', ok: false, detail: '.gitignore is missing' };
  const lines = fs.readFileSync(file, 'utf8').replace(/\r\n?/g, '\n').split('\n').map((line) => line.trim());
  const missing = AGENT_IGNORE_RULES.filter((rule) => !lines.includes(rule));
  if (!missing.length) return { name: 'agent_gitignore', ok: true, detail: 'the agent scratch files are ignored by git' };
  return { name: 'agent_gitignore', ok: false, detail: `missing ignore rules: ${missing.join(', ')}` };
}

function checkObservationFresh(root, version) {
  const file = path.join(root, '.agent', 'last-observation.json');
  if (!fs.existsSync(file)) {
    return { name: 'observation_fresh', ok: true, detail: 'no saved observation yet; the next run records one' };
  }
  let saved;
  try {
    saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return { name: 'observation_fresh', ok: false, detail: '.agent/last-observation.json is not valid JSON' };
  }
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) {
    return { name: 'observation_fresh', ok: false, detail: '.agent/last-observation.json is not an object' };
  }
  const problems = [];
  if (saved.version !== version) problems.push(`version=${saved.version || 'missing'} (package ${version})`);
  if (typeof saved.timestamp !== 'string' || !saved.timestamp) problems.push('timestamp is missing');
  if (!Array.isArray(saved.checks) || !saved.checks.length) problems.push('checks are missing');
  return {
    name: 'observation_fresh',
    ok: problems.length === 0,
    detail: problems.length
      ? `saved observation is stale: ${problems.join(', ')}`
      : `saved observation matches ${version} with ${saved.checks.length} checks`
  };
}

function checkChangelog(root, version) {
  const changelog = readText(root, 'CHANGELOG.md');
  if (changelog === null) return { name: 'changelog', ok: false, detail: 'CHANGELOG.md is missing' };
  const first = changelog.split(/\r?\n/).find((line) => /^## /.test(line)) || '';
  if (first.startsWith(`## ${version} `)) {
    return { name: 'changelog', ok: true, detail: `CHANGELOG.md opens with ${version}` };
  }
  return { name: 'changelog', ok: false, detail: `CHANGELOG.md opens with "${first.trim() || 'no heading'}", expected ${version}` };
}

function changelogSection(root, version) {
  const changelog = readText(root, 'CHANGELOG.md');
  if (changelog === null) return { ok: false, reason: 'missing' };
  const lines = changelog.replace(/\r\n?/g, '\n').split('\n');
  const headingIndex = lines.findIndex((line) => line.startsWith(`## ${version} `));
  if (headingIndex < 0) return { ok: false, reason: 'noheading' };
  let end = headingIndex + 1;
  while (end < lines.length && !/^## /.test(lines[end])) end += 1;
  return { ok: true, lines, headingIndex, end, section: lines.slice(headingIndex + 1, end) };
}

function checkChangelogNotes(root, version) {
  const found = changelogSection(root, version);
  if (!found.ok) {
    if (found.reason === 'missing') return { name: 'changelog_notes', ok: false, detail: 'CHANGELOG.md is missing' };
    return { name: 'changelog_notes', ok: false, detail: `CHANGELOG.md has no section for ${version}` };
  }
  const bullets = found.section.filter((line) => /^- \S/.test(line.trim()));
  if (bullets.length) {
    return { name: 'changelog_notes', ok: true, detail: `CHANGELOG.md ${version} section has ${bullets.length} bullet(s)` };
  }
  return { name: 'changelog_notes', ok: false, detail: `CHANGELOG.md ${version} section has no bullets` };
}

function checkAgentInterface(root) {
  const readme = readText(root, 'README.md') || '';
  const panel = readText(root, 'src/81-panel-html.js') || '';
  const missing = [];
  if (!readme.includes('## Repo agent')) missing.push('README.md has no Repo agent section');
  if (!readme.includes('tools/agent-cli.mjs')) missing.push('README.md does not name tools/agent-cli.mjs');
  if (!readme.includes('node tools/agent-cli.mjs run')) missing.push('README.md does not show the run command');
  if (!readme.includes('node tools/agent-cli.mjs status')) missing.push('README.md does not show the status command');
  if (!readme.includes('node tools/agent-cli.mjs reset-memory')) missing.push('README.md does not show the reset-memory command');
  if (!readme.includes('.agent/memory.json')) missing.push('README.md does not name .agent/memory.json');
  if (!readme.includes('agent: <last decision> · hit rate NN% (wins/tries) · N blocked')) missing.push('README.md does not show the report line format');
  if (!panel.includes('data-el="agentLine"')) missing.push('the panel has no agent line');
  return {
    name: 'agent_interface',
    ok: missing.length === 0,
    detail: missing.length ? missing.join('; ') : 'README Repo agent section, CLI commands, report line and panel line are present'
  };
}

function checkMemoryValid(root) {
  const file = path.join(root, '.agent', 'memory.json');
  if (!fs.existsSync(file)) {
    return { name: 'memory_valid', ok: true, detail: 'no memory file yet; the next run creates it' };
  }
  const raw = fs.readFileSync(file, 'utf8');
  const parsed = agent.parseMemory(raw);
  if (parsed.valid) {
    return {
      name: 'memory_valid',
      ok: true,
      detail: `valid memory with ${parsed.memory.history.length} history entries and ${Object.keys(parsed.memory.stats).length} kinds`
    };
  }
  return { name: 'memory_valid', ok: false, detail: parsed.errors[0] || 'memory is not valid' };
}

function quickCacheFiles(root) {
  const files = [];
  for (const relative of QUICK_CACHE_FILES) {
    const full = path.join(root, relative);
    if (fs.existsSync(full) && fs.statSync(full).isFile()) files.push(relative);
  }
  const walk = (relative) => {
    const dir = path.join(root, relative);
    if (!fs.existsSync(dir)) return;
    for (const name of fs.readdirSync(dir).sort()) {
      const child = `${relative}/${name}`;
      const full = path.join(dir, name);
      const stat = fs.statSync(full);
      if (stat.isDirectory()) walk(child);
      else if (stat.isFile()) files.push(child);
    }
  };
  for (const relative of QUICK_CACHE_DIRS) walk(relative);
  return files;
}

function quickCacheKey(root) {
  const hash = crypto.createHash('sha256');
  for (const relative of quickCacheFiles(root)) {
    hash.update(relative);
    hash.update('\0');
    hash.update(fs.readFileSync(path.join(root, relative)));
    hash.update('\0');
  }
  return hash.digest('hex');
}

function readQuickCache(root, key) {
  const file = path.join(root, TEST_CACHE_RELATIVE);
  if (!fs.existsSync(file)) return null;
  try {
    const cached = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!cached || cached.key !== key) return null;
    if (!Number.isFinite(cached.saved_at) || Date.now() - cached.saved_at > TEST_CACHE_TTL_MS) return null;
    if (!cached.tests || typeof cached.ok !== 'boolean') return null;
    return cached;
  } catch {
    return null;
  }
}

function writeQuickCache(root, key, payload) {
  try {
    writeAtomic(path.join(root, TEST_CACHE_RELATIVE), `${JSON.stringify({
      key,
      saved_at: Date.now(),
      tests: payload.tests,
      ok: payload.ok,
      detail: payload.detail
    }, null, 2)}\n`);
  } catch {
    /* a cache miss is harmless */
  }
}

function runQuickTests(root, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const useCache = opts.useCache !== false && process.env.AGENT_NO_CACHE !== '1';
  const existing = QUICK_TESTS.filter((relative) => fs.existsSync(path.join(root, relative)));
  const command = `node --test --test-concurrency=1 ${existing.join(' ')}`;
  if (!existing.length) {
    return {
      tests: { total: 0, passed: 0, failed: 1, skipped: 0, command: `node --test --test-concurrency=1 ${QUICK_TESTS.join(' ')}` },
      ok: false,
      detail: 'quick test files are missing'
    };
  }
  const key = useCache ? quickCacheKey(root) : '';
  if (useCache) {
    const cached = readQuickCache(root, key);
    if (cached) {
      return {
        tests: Object.assign({}, cached.tests, { command }),
        ok: cached.ok,
        detail: cached.ok
          ? `${cached.tests.passed}/${cached.tests.total} quick tests passed (cached)`
          : `${cached.detail} (cached)`
      };
    }
  }
  const result = runNode(root, ['--test', '--test-reporter=tap', '--test-concurrency=1', ...existing], 60000);
  const output = `${result.stdout}\n${result.stderr}`;
  const number = (label) => {
    const match = output.match(new RegExp(`^# ${label} (\\d+)$`, 'm'));
    return match ? Number(match[1]) : 0;
  };
  const total = number('tests');
  const passed = number('pass');
  const failed = number('fail') + (result.error ? 1 : 0);
  const skipped = number('skipped');
  const ok = !result.error && result.status === 0 && failed === 0 && total > 0;
  const payload = {
    tests: { total, passed, failed, skipped, command },
    ok,
    detail: ok
      ? `${passed}/${total} quick tests passed`
      : `quick tests failed: ${passed}/${total} passed, ${failed} failed${result.error ? ` (${result.error})` : ''}`
  };
  if (useCache && opts.writeCache !== false) writeQuickCache(root, key, payload);
  return payload;
}

function checkDeps(root) {
  const pkg = readJson(root, 'package.json') || {};
  const names = Object.keys(Object.assign({}, pkg.dependencies || {}, pkg.devDependencies || {}));
  const lock = readJson(root, 'package-lock.json') || {};
  const locked = (lock.packages && typeof lock.packages === 'object') ? lock.packages : {};
  let missing = 0;
  let outdated = 0;
  let pinned = 0;
  const hasModules = fs.existsSync(path.join(root, 'node_modules'));
  for (const name of names) {
    const lockEntry = locked[`node_modules/${name}`];
    if (lockEntry && lockEntry.version) pinned += 1;
    const installedFile = path.join(root, 'node_modules', name, 'package.json');
    if (!hasModules || !fs.existsSync(installedFile)) {
      missing += 1;
      continue;
    }
    if (lockEntry && lockEntry.version) {
      try {
        const installed = JSON.parse(fs.readFileSync(installedFile, 'utf8'));
        if (installed.version !== lockEntry.version) outdated += 1;
      } catch { /* an unreadable manifest counts as outdated */ outdated += 1; }
    }
  }
  return {
    deps: { total: names.length, missing, outdated, pinned },
    detail: `${names.length} declared, ${missing} missing, ${outdated} outdated, ${pinned} pinned in the lockfile`
  };
}

function checkCi(root, offline) {
  const workflowDir = path.join(root, '.github', 'workflows');
  let workflows = [];
  try {
    workflows = fs.readdirSync(workflowDir).filter((name) => /\.ya?ml$/.test(name)).sort();
  } catch { workflows = []; }
  const ci = { workflows, last: 'unknown', detail: workflows.length ? `${workflows.length} workflow files` : 'no workflow files' };
  if (offline || !workflows.length) return ci;
  const probe = spawnSync('gh', ['run', 'list', '--limit', '1', '--json', 'conclusion,status,workflowName,headBranch'], {
    cwd: root,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 8000
  });
  if (probe.error || probe.status !== 0) {
    ci.detail = 'gh is not available';
    return ci;
  }
  try {
    const runs = JSON.parse(probe.stdout || '[]');
    if (runs.length) {
      const run = runs[0];
      ci.last = String(run.conclusion || run.status || 'unknown').toLowerCase();
      ci.detail = `${run.workflowName || 'workflow'} on ${run.headBranch || 'unknown'} · ${ci.last}`;
    }
  } catch {
    ci.detail = 'gh returned no run list';
  }
  return ci;
}

function buildSignals(root, options = {}) {
  const pkg = readJson(root, 'package.json') || {};
  const version = String(pkg.version || '0.0.0');
  const quick = runQuickTests(root, { useCache: !options.noCache, writeCache: !options.dryRun });
  const checks = [
    checkVersionConsistency(root),
    checkBuildFreshness(root),
    checkUpdateJson(root),
    checkChecksums(root),
    checkMemoryValid(root),
    checkObservationFresh(root, version),
    checkTool(root, 'readme_release', ['tools/readme.js', 'check'], 'README.md is in sync'),
    checkTool(root, 'english_copy', ['tools/check-english.js'], 'English copy check clean'),
    checkDocsIndex(root),
    checkDocsNote(root, version),
    presets.checkPresetDocs(root),
    checkChangelog(root, version),
    checkChangelogNotes(root, version),
    checkAgentInterface(root),
    checkAgentScratch(root),
    checkAgentGitignore(root),
    { name: 'tests_quick', ok: quick.ok, detail: quick.detail }
  ];
  const dep = checkDeps(root);
  return {
    version,
    tests: quick.tests,
    checks,
    ci: checkCi(root, Boolean(options.offline)),
    deps: dep.deps,
    timestamp: new Date().toISOString()
  };
}

function snapshotFiles(root, files) {
  const map = {};
  for (const file of files) {
    const full = path.join(root, file);
    map[file] = fs.existsSync(full) ? sha256(fs.readFileSync(full)) : 'missing';
  }
  return map;
}

function execSyncVersion(candidate, options) {
  const root = options.root;
  const pkg = readJson(root, 'package.json');
  if (!pkg || !/^\d+\.\d+\.\d+$/.test(String(pkg.version || ''))) {
    return { ok: false, changed: false, detail: 'package.json has no plain semver version' };
  }
  const next = String(pkg.version);
  const markers = versionMarkers(root);
  const mismatched = Object.keys(markers).filter((key) => markers[key] !== next);
  if (!mismatched.length) return { ok: true, changed: false, detail: `version markers already match ${next}` };
  if (options.dryRun) {
    return { ok: true, changed: true, detail: `would align ${mismatched.join(', ')} to ${next} and rebuild the bundle` };
  }
  let changed = false;
  const edit = (relative, transform) => {
    const file = path.join(root, relative);
    if (!fs.existsSync(file)) return;
    const before = fs.readFileSync(file, 'utf8');
    const after = transform(before);
    if (after !== before) {
      fs.writeFileSync(file, after);
      changed = true;
    }
  };
  edit('src/00-header.js', (text) => text.replace(/^\/\/ @version\s+\S+/m, `// @version      ${next}`));
  edit('src/10-config.js', (text) => text
    .replace(/const VERSION = '[^']+';/, `const VERSION = '${next}';`)
    .replace(/@v\d+\.\d+\.\d+\/vendor/, `@v${next}/vendor`));
  const lockPath = path.join(root, 'package-lock.json');
  if (fs.existsSync(lockPath)) {
    try {
      const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
      let lockChanged = false;
      if (lock.version !== next) { lock.version = next; lockChanged = true; }
      if (lock.packages && lock.packages[''] && lock.packages[''].version !== next) {
        lock.packages[''].version = next;
        lockChanged = true;
      }
      if (lockChanged) {
        fs.writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
        changed = true;
      }
    } catch { /* the build check names a broken lockfile */ }
  }
  edit('README.md', (text) => text
    .replace(/version-\d+\.\d+\.\d+-/, `version-${next}-`)
    .replace(/Download-v\d+\.\d+\.\d+-/, `Download-v${next}-`)
    .replace(/releases\/tag\/v\d+\.\d+\.\d+/g, `releases/tag/v${next}`));
  const build = runNode(root, ['tools/build.js'], 60000);
  if (build.error || build.status !== 0) {
    return { ok: false, changed, detail: `markers were edited but the build failed: ${build.error || firstLine(build.stderr || build.stdout) || 'build error'}` };
  }
  return { ok: true, changed: true, detail: `aligned the version markers to ${next} and rebuilt the bundle` };
}

function execRebuildBundle(candidate, options) {
  const root = options.root;
  const files = ['chess-wraith.user.js', 'chess-wraith.meta.js', 'update.json', 'SHA256SUMS.txt'];
  if (options.dryRun) {
    const check = runNode(root, ['tools/build.js', '--check'], 30000);
    if (!check.error && check.status === 0) return { ok: true, changed: false, detail: 'bundle is already fresh' };
    return { ok: true, changed: true, detail: `would rebuild the bundle (${firstLine(check.stderr || check.stdout) || 'stale'})` };
  }
  const before = snapshotFiles(root, files);
  const build = runNode(root, ['tools/build.js'], 60000);
  if (build.error || build.status !== 0) {
    return { ok: false, changed: false, detail: `build failed: ${build.error || firstLine(build.stderr || build.stdout) || 'build error'}` };
  }
  const after = snapshotFiles(root, files);
  const changed = files.some((file) => before[file] !== after[file]);
  return {
    ok: true,
    changed,
    detail: changed ? 'rebuilt the bundle, meta file, update.json and checksums' : 'the bundle was already fresh'
  };
}

function execRefreshManifest(candidate, options) {
  const root = options.root;
  const pkg = readJson(root, 'package.json');
  const bundlePath = path.join(root, 'chess-wraith.user.js');
  if (!pkg || !fs.existsSync(bundlePath)) {
    return { ok: false, changed: false, detail: 'package.json or chess-wraith.user.js is missing' };
  }
  const bytes = fs.readFileSync(bundlePath);
  const manifestText = `${JSON.stringify({
    version: pkg.version,
    file: 'chess-wraith.user.js',
    size: bytes.length,
    sha256: sha256(bytes)
  }, null, 2)}\n`;
  const manifestPath = path.join(root, 'update.json');
  const currentManifest = fs.existsSync(manifestPath) ? fs.readFileSync(manifestPath, 'utf8') : '';
  const manifestChanged = currentManifest !== manifestText;
  const sumsText = expectedSums(root, { 'update.json': manifestText });
  if (sumsText === null) return { ok: false, changed: false, detail: 'a release file is missing' };
  const sumsPath = path.join(root, 'SHA256SUMS.txt');
  const currentSums = fs.existsSync(sumsPath) ? fs.readFileSync(sumsPath, 'utf8').replace(/\r\n?/g, '\n') : '';
  const sumsChanged = currentSums !== sumsText;
  const changed = manifestChanged || sumsChanged;
  if (!changed) return { ok: true, changed: false, detail: 'update.json and SHA256SUMS.txt are already fresh' };
  if (options.dryRun) {
    return { ok: true, changed: true, detail: 'would refresh update.json and SHA256SUMS.txt from the built bundle' };
  }
  if (manifestChanged) writeAtomic(manifestPath, manifestText);
  if (sumsChanged) writeAtomic(sumsPath, sumsText);
  return { ok: true, changed: true, detail: 'refreshed update.json and SHA256SUMS.txt from the built bundle' };
}

function execRefreshChecksums(candidate, options) {
  const root = options.root;
  const expected = expectedSums(root);
  if (expected === null) return { ok: false, changed: false, detail: 'a release file is missing' };
  const sumsPath = path.join(root, 'SHA256SUMS.txt');
  const current = fs.existsSync(sumsPath) ? fs.readFileSync(sumsPath, 'utf8').replace(/\r\n?/g, '\n') : '';
  if (current === expected) return { ok: true, changed: false, detail: 'SHA256SUMS.txt is already fresh' };
  if (options.dryRun) return { ok: true, changed: true, detail: 'would refresh SHA256SUMS.txt from the release files' };
  writeAtomic(sumsPath, expected);
  return { ok: true, changed: true, detail: 'refreshed SHA256SUMS.txt from the release files' };
}

function execSyncReadme(candidate, options) {
  const root = options.root;
  if (options.dryRun) {
    const check = runNode(root, ['tools/readme.js', 'check'], 30000);
    if (!check.error && check.status === 0) return { ok: true, changed: false, detail: 'the README release block is already in sync' };
    return { ok: true, changed: true, detail: `would sync the README release block (${firstLine(check.stderr || check.stdout) || 'stale'})` };
  }
  const readmePath = path.join(root, 'README.md');
  const before = fs.existsSync(readmePath) ? fs.readFileSync(readmePath, 'utf8') : '';
  const sync = runNode(root, ['tools/readme.js', 'sync'], 30000);
  if (sync.error || sync.status !== 0) {
    return { ok: false, changed: false, detail: `README sync failed: ${sync.error || firstLine(sync.stderr || sync.stdout) || 'sync error'}` };
  }
  const after = fs.existsSync(readmePath) ? fs.readFileSync(readmePath, 'utf8') : '';
  const changed = before !== after;
  return {
    ok: true,
    changed,
    detail: changed ? 'synced the README release block and version links' : 'the README release block was already in sync'
  };
}

function execFixDocsIndex(candidate, options) {
  const root = options.root;
  const researchPath = path.join(root, 'docs', 'research.md');
  if (!fs.existsSync(researchPath)) return { ok: false, changed: false, detail: 'docs/research.md is missing' };
  const census = censusTests(root);
  const prefix = `| Tests | ${census.files} files | ${census.tests} tests in ${census.files} files`;
  const text = fs.readFileSync(researchPath, 'utf8');
  const pattern = /^\| Tests \| \d+ files \| \d+ tests in \d+ files.*$/m;
  if (!pattern.test(text)) return { ok: false, changed: false, detail: 'docs/research.md has no Tests row' };
  const current = (text.match(pattern) || [''])[0].trim();
  if (current.includes(prefix)) {
    return { ok: true, changed: false, detail: `docs test count already matches (${census.files} files, ${census.tests} tests)` };
  }
  if (options.dryRun) {
    return { ok: true, changed: true, detail: `would update the docs test count to ${census.files} files and ${census.tests} tests` };
  }
  fs.writeFileSync(researchPath, text.replace(pattern, (row) => row.replace(/^\| Tests \| \d+ files \| \d+ tests in \d+ files/, prefix)));
  return { ok: true, changed: true, detail: `updated the docs test count to ${census.files} files and ${census.tests} tests` };
}

function execWriteDocsNote(candidate, options) {
  const root = options.root;
  const pkg = readJson(root, 'package.json');
  const version = pkg && /^\d+\.\d+\.\d+$/.test(String(pkg.version || '')) ? String(pkg.version) : '';
  if (!version) return { ok: false, changed: false, detail: 'package.json has no plain semver version' };
  const relative = `docs/research/round-${version}.md`;
  const file = path.join(root, relative);
  const existing = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  if (existing !== null && existing.trim()) {
    if (existing.includes(version)) return { ok: true, changed: false, detail: `${relative} already exists` };
    if (options.dryRun) return { ok: true, changed: true, detail: `would add the version line to ${relative}` };
    const line = `Round ${version}: the repo agent added this line because the note did not name the version.`;
    writeAtomic(file, `${existing.trimEnd()}\n\n${line}\n`);
    return { ok: true, changed: true, detail: `added the version line to ${relative}` };
  }
  if (options.dryRun) return { ok: true, changed: true, detail: `would ${existing === null ? 'create' : 'rewrite'} ${relative}` };
  const date = new Date().toISOString().slice(0, 10);
  const text = `# Round ${version} research\n\nDate: ${date}.\n\nAdded by the repo agent because the round note for ${version} was missing.\n`;
  writeAtomic(file, text);
  return {
    ok: true,
    changed: true,
    detail: existing === null ? `created ${relative}` : `wrote the empty round note ${relative}`
  };
}

function execCleanAgentScratch(candidate, options) {
  const root = options.root;
  const files = scratchFiles(root);
  if (!files.length) return { ok: true, changed: false, detail: 'no agent scratch files to clean' };
  if (options.dryRun) {
    return { ok: true, changed: true, detail: `would remove ${files.length} agent scratch file(s): ${files.join(', ')}` };
  }
  let removed = 0;
  for (const relative of files) {
    try {
      fs.rmSync(path.join(root, relative), { force: true });
      removed += 1;
    } catch { /* a locked temp file is tried again next cycle */ }
  }
  if (!removed) return { ok: false, changed: false, detail: 'could not remove the agent scratch files' };
  return { ok: true, changed: true, detail: `removed ${removed} agent scratch file(s): ${files.join(', ')}` };
}

function execFixAgentGitignore(candidate, options) {
  const root = options.root;
  const file = path.join(root, '.gitignore');
  if (!fs.existsSync(file)) {
    if (options.dryRun) return { ok: true, changed: true, detail: `would create .gitignore with ${AGENT_IGNORE_RULES.length} agent ignore rules` };
    const text = `# Repo agent scratch files (.agent/memory.json is committed)\n${AGENT_IGNORE_RULES.join('\n')}\n`;
    writeAtomic(file, text);
    return { ok: true, changed: true, detail: `created .gitignore with ${AGENT_IGNORE_RULES.length} agent ignore rules` };
  }
  const before = fs.readFileSync(file, 'utf8').replace(/\r\n?/g, '\n');
  const lines = before.split('\n').map((line) => line.trim());
  const missing = AGENT_IGNORE_RULES.filter((rule) => !lines.includes(rule));
  if (!missing.length) return { ok: true, changed: false, detail: 'the agent scratch files are already ignored' };
  if (options.dryRun) return { ok: true, changed: true, detail: `would add ${missing.length} ignore rule(s) to .gitignore: ${missing.join(', ')}` };
  const base = before === '' || before.endsWith('\n') ? before : `${before}\n`;
  fs.writeFileSync(file, `${base}${missing.join('\n')}\n`);
  return { ok: true, changed: true, detail: `added ${missing.length} ignore rule(s) to .gitignore: ${missing.join(', ')}` };
}

function execSyncPresetDocs(candidate, options) {
  const result = presets.syncPresetDocs(options.root, { dryRun: Boolean(options.dryRun) });
  return { ok: result.ok, changed: result.changed, detail: result.detail };
}

function execSyncChangelog(candidate, options) {
  const root = options.root;
  const pkg = readJson(root, 'package.json');
  const version = pkg && /^\d+\.\d+\.\d+$/.test(String(pkg.version || '')) ? String(pkg.version) : '';
  if (!version) return { ok: false, changed: false, detail: 'package.json has no plain semver version' };
  const file = path.join(root, 'CHANGELOG.md');
  if (!fs.existsSync(file)) return { ok: false, changed: false, detail: 'CHANGELOG.md is missing' };
  const text = fs.readFileSync(file, 'utf8').replace(/\r\n?/g, '\n');
  const lines = text.split('\n');
  const firstHeading = lines.find((line) => /^## /.test(line)) || '';
  if (firstHeading.startsWith(`## ${version} `)) {
    return { ok: true, changed: false, detail: `CHANGELOG.md already opens with ${version}` };
  }
  const headingIndex = lines.findIndex((line) => line.startsWith(`## ${version} `));
  if (headingIndex >= 0) {
    if (options.dryRun) return { ok: true, changed: true, detail: `would move the ${version} section to the top of CHANGELOG.md` };
    let end = headingIndex + 1;
    while (end < lines.length && !/^## /.test(lines[end])) end += 1;
    const section = lines.slice(headingIndex, end);
    while (section.length && section[section.length - 1].trim() === '') section.pop();
    const rest = lines.slice(0, headingIndex).concat(lines.slice(end));
    const titleIndex = rest.findIndex((line) => /^# /.test(line));
    const insertAt = titleIndex >= 0 ? titleIndex + 1 : 0;
    const head = rest.slice(0, insertAt);
    while (head.length && head[head.length - 1].trim() === '') head.pop();
    const tail = rest.slice(insertAt);
    while (tail.length && tail[0].trim() === '') tail.shift();
    const next = `${[...head, '', ...section, '', ...tail].join('\n').trimEnd()}\n`;
    fs.writeFileSync(file, next);
    return { ok: true, changed: true, detail: `moved the ${version} section to the top of CHANGELOG.md` };
  }
  if (options.dryRun) return { ok: true, changed: true, detail: `would add a ${version} heading to CHANGELOG.md` };
  const date = new Date().toISOString().slice(0, 10);
  const entry = `## ${version} - ${date}\n\n- Repo agent: added this changelog heading because the release notes for ${version} were missing.`;
  const titleIndex = lines.findIndex((line) => /^# /.test(line));
  let next;
  if (titleIndex >= 0) {
    const head = lines.slice(0, titleIndex + 1);
    const tail = lines.slice(titleIndex + 1);
    while (tail.length && tail[0].trim() === '') tail.shift();
    next = `${head.join('\n')}\n\n${entry}\n\n${tail.join('\n')}`;
  } else {
    next = `${entry}\n\n${text}`;
  }
  fs.writeFileSync(file, `${next.trimEnd()}\n`);
  return { ok: true, changed: true, detail: `added a ${version} heading to CHANGELOG.md` };
}

function execWriteChangelogNote(candidate, options) {
  const root = options.root;
  const pkg = readJson(root, 'package.json');
  const version = pkg && /^\d+\.\d+\.\d+$/.test(String(pkg.version || '')) ? String(pkg.version) : '';
  if (!version) return { ok: false, changed: false, detail: 'package.json has no plain semver version' };
  const file = path.join(root, 'CHANGELOG.md');
  if (!fs.existsSync(file)) return { ok: false, changed: false, detail: 'CHANGELOG.md is missing' };
  const found = changelogSection(root, version);
  if (!found.ok) {
    if (found.reason === 'missing') return { ok: false, changed: false, detail: 'CHANGELOG.md is missing' };
    return { ok: false, changed: false, detail: `CHANGELOG.md has no section for ${version}` };
  }
  if (found.section.some((line) => /^- \S/.test(line.trim()))) {
    return { ok: true, changed: false, detail: `CHANGELOG.md already has a note for ${version}` };
  }
  if (options.dryRun) return { ok: true, changed: true, detail: `would add a changelog note for ${version}` };
  const bullet = `- Repo agent: added this changelog note because the ${version} section had no bullets.`;
  const head = found.lines.slice(0, found.headingIndex + 1);
  const rest = found.lines.slice(found.headingIndex + 1);
  while (rest.length && rest[0].trim() === '') rest.shift();
  const next = [...head, '', bullet, ...(rest.length ? ['', ...rest] : [])].join('\n').trimEnd();
  fs.writeFileSync(file, `${next}\n`);
  return { ok: true, changed: true, detail: `added a changelog note for ${version}` };
}

function execRepairMemory(candidate, options) {
  const root = options.root;
  const file = path.join(root, '.agent', 'memory.json');
  const raw = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  const parsed = agent.parseMemory(raw);
  if (parsed.valid) return { ok: true, changed: false, detail: 'the agent memory is already valid' };
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  if (options.dryRun) {
    return { ok: true, changed: true, detail: `would archive the broken memory to .agent/memory.archive-${stamp}.json and start fresh` };
  }
  if (raw !== null) writeAtomic(path.join(root, '.agent', `memory.archive-${stamp}.json`), raw);
  writeAtomic(file, `${JSON.stringify(agent.emptyMemory(), null, 2)}\n`);
  return { ok: true, changed: true, detail: 'archived the broken memory and started fresh' };
}

function execRerunTests(candidate, options) {
  const quick = runQuickTests(options.root, { useCache: false });
  return { ok: quick.ok, changed: false, detail: quick.detail };
}

function execRecordObservation(candidate, options) {
  const root = options.root;
  const observation = options.observation || agent.observe({});
  if (options.dryRun) return { ok: true, changed: true, detail: 'would save the latest observation' };
  writeAtomic(path.join(root, '.agent', 'last-observation.json'), `${JSON.stringify(observation, null, 2)}\n`);
  return { ok: true, changed: true, detail: 'saved the latest observation' };
}

function makeExecutors() {
  return {
    sync_version_markers: execSyncVersion,
    rebuild_bundle: execRebuildBundle,
    refresh_update_manifest: execRefreshManifest,
    refresh_checksums: execRefreshChecksums,
    sync_readme_release: execSyncReadme,
    sync_changelog_heading: execSyncChangelog,
    write_changelog_note: execWriteChangelogNote,
    fix_docs_index: execFixDocsIndex,
    write_docs_note: execWriteDocsNote,
    sync_preset_docs: execSyncPresetDocs,
    clean_agent_scratch: execCleanAgentScratch,
    fix_agent_gitignore: execFixAgentGitignore,
    repair_memory: execRepairMemory,
    rerun_tests: execRerunTests,
    record_observation: execRecordObservation
  };
}

function memoryFile(root) {
  return path.join(root, '.agent', 'memory.json');
}

function loadMemoryRaw(root) {
  const file = memoryFile(root);
  if (!fs.existsSync(file)) return null;
  return fs.readFileSync(file, 'utf8');
}

function saveMemoryTo(root) {
  return (memory) => writeAtomic(memoryFile(root), `${JSON.stringify(memory, null, 2)}\n`);
}

function runSummary(report) {
  const obs = report.observation;
  const passed = obs.checks.filter((check) => check.ok).length;
  const lines = [report.report_line];
  lines.push(`observed version ${obs.version} · ${passed}/${obs.checks.length} checks ok · tests ${obs.tests.passed}/${obs.tests.total} · errors ${obs.errors.length} · deps missing ${obs.deps.missing} outdated ${obs.deps.outdated} pinned ${obs.deps.pinned}`);
  if (report.chosen) {
    lines.push(`chosen ${report.chosen.kind} (${report.chosen.context}) · score ${report.chosen.score} · ${report.chosen.reason}`);
  } else {
    lines.push('chosen nothing');
  }
  if (report.skipped && report.skipped.length) {
    lines.push(`skipped ${report.skipped.length} blocked candidate(s): ${report.skipped.join(', ')}${report.explored ? ' · exploring the next open action' : ''}`);
  }
  if (report.result) {
    lines.push(`result ok=${report.result.ok} changed=${report.result.changed} · ${report.result.detail}`);
  }
  if (report.dry_run) lines.push('dry run: no files written and memory unchanged');
  return lines.join('\n');
}

function statusText(summary) {
  const lines = [summary.report_line];
  const confidence = Math.round((Number.isFinite(summary.confidence) ? summary.confidence : 0) * 100);
  const band = summary.confidence_label || 'low';
  lines.push(`memory valid=${summary.valid} · hit rate ${Math.round(summary.hit_rate * 100)}% (${summary.wins}/${summary.tries}) · confidence ${confidence}% (${band}) · ${summary.blocked.length} blocked`);
  const kinds = Object.keys(summary.per_kind).sort();
  for (const kind of kinds) {
    const stat = summary.per_kind[kind];
    const effective = Number.isFinite(stat.effective_rate) ? stat.effective_rate : stat.rate;
    const kindConfidence = Math.round((Number.isFinite(stat.confidence) ? stat.confidence : 0) * 100);
    const trend = Number.isFinite(stat.trend) ? stat.trend : 0;
    const trendText = trend === 0 ? '0%' : `${trend > 0 ? '+' : ''}${Math.round(trend * 100)}%`;
    lines.push(`  ${kind}: ${stat.wins}W ${stat.losses}L · tries ${stat.tries} · rate ${Math.round(stat.rate * 100)}% · effective ${Math.round(effective * 100)}% · confidence ${kindConfidence}% · streak ${stat.streak || 0} · trend ${trendText} · last ${stat.last}`);
    const contexts = stat.contexts && typeof stat.contexts === 'object' ? stat.contexts : {};
    for (const ctxName of Object.keys(contexts).sort()) {
      const ctx = contexts[ctxName];
      if (!ctx || typeof ctx !== 'object') continue;
      const ctxConfidence = Math.round((Number.isFinite(ctx.confidence) ? ctx.confidence : 0) * 100);
      const ctxBand = ctx.confidence_label || 'low';
      lines.push(`    ${ctxName}: ${ctx.wins}W ${ctx.losses}L · tries ${ctx.tries} · rate ${Math.round(ctx.rate * 100)}% · confidence ${ctxConfidence}% (${ctxBand}) · streak ${ctx.streak || 0} · last ${ctx.last}`);
    }
  }
  const exploration = summary.exploration && typeof summary.exploration === 'object' ? summary.exploration : null;
  if (exploration && exploration.tries > 0) {
    const expConfidence = Math.round((Number.isFinite(exploration.confidence) ? exploration.confidence : 0) * 100);
    const expBand = exploration.confidence_label || 'low';
    lines.push(`  explored: ${exploration.wins}W ${exploration.losses}L · tries ${exploration.tries} · rate ${Math.round(exploration.rate * 100)}% · confidence ${expConfidence}% (${expBand}) · last ${exploration.last}`);
  }
  for (const entry of summary.blocked) {
    const sinceMs = Date.parse(entry.since);
    const cooldown = typeof agent.cooldownFor === 'function' ? agent.cooldownFor(entry.failures) : summary.cooldown_ms;
    const retryAt = Number.isFinite(sinceMs) && Number.isFinite(cooldown) ? new Date(sinceMs + cooldown).toISOString() : 'unknown';
    lines.push(`  blocked: ${entry.kind} (${entry.context}) after ${entry.failures} failures since ${entry.since} · retry after ${retryAt}`);
  }
  if (summary.last) {
    lines.push(`  last: ${summary.last.ts} · ${summary.last.kind} (${summary.last.context}) · ${summary.last.ok ? 'ok' : 'failed'} · ${summary.last.detail}`);
  }
  return lines.join('\n');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('usage: node tools/agent-cli.mjs run [--dry-run] [--json] [--offline] [--no-cache] [--root DIR]');
    console.log('       node tools/agent-cli.mjs status [--json] [--root DIR]');
    console.log('       node tools/agent-cli.mjs reset-memory [--json] [--root DIR]');
    return 0;
  }
  const root = args.root;
  if (args.command === 'run') {
    const signals = buildSignals(root, { offline: args.offline, dryRun: args.dryRun, noCache: args.noCache });
    const report = await agent.run_cycle({
      signals,
      executors: makeExecutors(),
      root,
      dryRun: args.dryRun,
      offline: args.offline,
      loadMemory: () => loadMemoryRaw(root),
      saveMemory: saveMemoryTo(root)
    });
    if (args.json) console.log(JSON.stringify(report, null, 2));
    else console.log(runSummary(report));
    return 0;
  }
  if (args.command === 'status') {
    const summary = agent.status({ loadMemory: () => loadMemoryRaw(root) });
    if (args.json) console.log(JSON.stringify(summary, null, 2));
    else console.log(statusText(summary));
    return 0;
  }
  if (args.command === 'reset-memory') {
    const raw = loadMemoryRaw(root);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const archive = `.agent/memory.archive-${stamp}.json`;
    if (raw !== null) writeAtomic(path.join(root, archive), raw);
    writeAtomic(memoryFile(root), `${JSON.stringify(agent.emptyMemory(), null, 2)}\n`);
    const payload = {
      ok: true,
      archived: raw !== null ? archive : '',
      memory: agent.emptyMemory(),
      summary: agent.summary(agent.emptyMemory())
    };
    if (args.json) console.log(JSON.stringify(payload, null, 2));
    else if (raw !== null) console.log(`memory archived to ${archive}; started fresh`);
    else console.log('memory started fresh');
    return 0;
  }
  throw new Error(`unknown command: ${args.command}`);
}

main().then((code) => {
  process.exitCode = code;
}).catch((error) => {
  console.error(`agent-cli: ${(error && error.message) || error}`);
  process.exitCode = 1;
});
