// Round 161: the repo agent gets exponential backoff on the cooldown (6 hours
// after the second failure, doubling on every failed retry up to 7 days), a
// real rule and action for the changelog check (sync_changelog_heading adds a
// missing heading or moves an out-of-order version section to the top), a
// confidence band (low, medium, high) in status, and tests for all of it.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { loadFragments } = require('./helpers');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');
const pkg = JSON.parse(read('package.json'));
const VERSION = pkg.version;
const CLI = path.join(ROOT, 'tools', 'agent-cli.mjs');

const CORE_EXPORT = `{
  observe, decide, act, learn, run_cycle, status,
  rate: agentRate, effectiveRate: agentEffectiveRate, exploreBonus: agentExploreBonus,
  confidence: agentConfidence, confidenceLabel: agentConfidenceLabel, cooldownFor: agentCooldownFor,
  blockState: agentBlockState, emptyMemory: agentEmptyMemory,
  summary: agentSummary, validateMemory: agentValidateMemory, parseMemory: agentParseMemory,
  reportLine: agentReportLine, resetMemory: agentResetMemory,
  panelView: agentPanelView, repoMemory: agentRepoMemory,
  storeRepoMemory: agentStoreRepoMemory, browserSignals: agentBrowserSignals,
  browserExecutors: agentBrowserExecutors, browserCycle: agentBrowserCycle,
  refreshRepoMemory: agentRefreshRepoMemory,
  KIND_TITLES: AGENT_KIND_TITLES, STORAGE_KEY: AGENT_STORAGE_KEY,
  REPO_STORAGE_KEY: AGENT_REPO_STORAGE_KEY, MEMORY_PATH: AGENT_MEMORY_PATH,
  HISTORY_CAP: AGENT_HISTORY_CAP, BLOCK_AT: AGENT_BLOCK_AT,
  COOLDOWN_MS: AGENT_COOLDOWN_MS, MAX_COOLDOWN_MS: AGENT_MAX_COOLDOWN_MS,
  RECENT_WINDOW: AGENT_RECENT_WINDOW, RETRY_PENALTY: AGENT_RETRY_PENALTY,
  RECENCY_HALF_LIFE_MS: AGENT_RECENCY_HALF_LIFE_MS, EXPLORE_C: AGENT_EXPLORE_C
}`;
const core = loadFragments(['10-config.js', 'agent.js'], CORE_EXPORT);

function memoryWith(stats, blocked = [], history = []) {
  return { version: 1, stats, blocked, history };
}

const failing = (name, detail = 'stale') => ({ name, ok: false, detail });
const HOUR = 60 * 60 * 1000;

test('the cooldown doubles after each failed retry, caps at 7 days and shows in status', () => {
  assert.equal(core.COOLDOWN_MS, 6 * HOUR);
  assert.equal(core.MAX_COOLDOWN_MS, 7 * 24 * HOUR);
  assert.equal(core.cooldownFor(1), 6 * HOUR, 'a fresh pair starts at 6 hours');
  assert.equal(core.cooldownFor(2), 6 * HOUR);
  assert.equal(core.cooldownFor(3), 12 * HOUR);
  assert.equal(core.cooldownFor(4), 24 * HOUR);
  assert.equal(core.cooldownFor(5), 48 * HOUR);
  assert.equal(core.cooldownFor(6), 96 * HOUR);
  assert.equal(core.cooldownFor(7), 168 * HOUR);
  assert.equal(core.cooldownFor(8), 168 * HOUR, 'the wait is capped at 7 days');
  assert.equal(core.cooldownFor(30), 168 * HOUR);

  const blockedThree = memoryWith({}, [{ kind: 'rebuild_bundle', context: 'chess-wraith.user.js', failures: 3, since: '2026-12-29T00:00:00Z' }]);
  assert.equal(core.blockState(blockedThree, 'rebuild_bundle', 'chess-wraith.user.js', '2026-12-29T11:59:59Z').blocked, true, 'still blocked before 12 hours');
  assert.equal(core.blockState(blockedThree, 'rebuild_bundle', 'chess-wraith.user.js', '2026-12-29T12:00:00Z').retry, true, 'retry opens after 12 hours');
  const blockedFour = memoryWith({}, [{ kind: 'rebuild_bundle', context: 'chess-wraith.user.js', failures: 4, since: '2026-12-29T00:00:00Z' }]);
  assert.equal(core.blockState(blockedFour, 'rebuild_bundle', 'chess-wraith.user.js', '2026-12-30T00:00:00Z').retry, true, 'retry opens after 24 hours');

  const root = makeFixture();
  try {
    const memory = memoryWith(
      { refresh_checksums: { wins: 1, losses: 0, tries: 1, last: '2026-12-29T19:00:00Z', streak: 0 } },
      [{ kind: 'rebuild_bundle', context: 'chess-wraith.user.js', failures: 3, since: '2026-12-29T19:00:00Z' }],
      [{ ts: '2026-12-29T19:00:00Z', kind: 'refresh_checksums', context: 'SHA256SUMS.txt', score: 0.5, ok: true, detail: 'refreshed' }]
    );
    fs.mkdirSync(path.join(root, '.agent'), { recursive: true });
    fs.writeFileSync(path.join(root, '.agent', 'memory.json'), `${JSON.stringify(memory, null, 2)}\n`);
    const json = JSON.parse(cli(root, ['status', '--json']));
    assert.equal(json.max_cooldown_ms, core.MAX_COOLDOWN_MS);
    assert.equal(json.confidence_label, 'low');
    const text = cli(root, ['status']);
    assert.match(text, /confidence 20% \(low\)/);
    assert.match(text, /blocked: rebuild_bundle \(chess-wraith\.user\.js\) after 3 failures since 2026-12-29T19:00:00Z · retry after 2026-12-30T07:00:00\.000Z/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('confidence labels split low, medium and high in the summary and the CLI header', () => {
  assert.equal(core.confidenceLabel(0), 'low');
  assert.equal(core.confidenceLabel(0.2), 'low');
  assert.equal(core.confidenceLabel(0.39), 'low');
  assert.equal(core.confidenceLabel(0.4), 'medium');
  assert.equal(core.confidenceLabel(0.5), 'medium');
  assert.equal(core.confidenceLabel(0.69), 'medium');
  assert.equal(core.confidenceLabel(0.7), 'high');
  assert.equal(core.confidenceLabel(0.95), 'high');

  const summary = core.summary(memoryWith({
    one: { wins: 1, losses: 0, tries: 1, last: '2026-12-29T19:00:00Z' },
    four: { wins: 3, losses: 1, tries: 4, last: '2026-12-29T19:00:00Z' },
    twelve: { wins: 11, losses: 1, tries: 12, last: '2026-12-29T19:00:00Z' }
  }));
  assert.equal(summary.per_kind.one.confidence_label, 'low');
  assert.equal(summary.per_kind.four.confidence_label, 'medium');
  assert.equal(summary.per_kind.twelve.confidence_label, 'high');
  assert.equal(summary.confidence_label, 'high', '17 tries: 17 / 21');

  const root = makeFixture();
  try {
    const memory = memoryWith({
      refresh_checksums: { wins: 3, losses: 1, tries: 4, last: '2026-12-29T19:00:00Z', streak: 0 }
    });
    fs.mkdirSync(path.join(root, '.agent'), { recursive: true });
    fs.writeFileSync(path.join(root, '.agent', 'memory.json'), `${JSON.stringify(memory, null, 2)}\n`);
    const json = JSON.parse(cli(root, ['status', '--json']));
    assert.equal(json.confidence_label, 'medium');
    assert.equal(json.per_kind.refresh_checksums.confidence_label, 'medium');
    const text = cli(root, ['status']);
    assert.match(text, /confidence 50% \(medium\)/);
    assert.match(text, /refresh_checksums: 3W 1L · tries 4 · rate 67% · effective 67% · confidence 50% · streak 0 · trend 0%/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the changelog rule maps to sync_changelog_heading and the CLI adds a missing heading', () => {
  const observation = core.observe({
    version: '1.2.3',
    timestamp: '2026-12-29T19:30:00Z',
    checks: [failing('changelog', 'CHANGELOG.md opens with "## 1.2.2 - 2026-12-29", expected 1.2.3')]
  });
  const candidate = core.decide(observation, core.emptyMemory()).find((item) => item.kind === 'sync_changelog_heading');
  assert.ok(candidate, 'a stale changelog heading becomes a candidate');
  assert.equal(candidate.context, 'CHANGELOG.md');
  assert.equal(candidate.title, 'add the changelog heading');
  assert.equal(candidate.base, 0.82);
  assert.equal(candidate.expected, 'CHANGELOG.md opens with the current version heading');
  assert.equal(candidate.score, 0.5125);

  const root = makeFixture();
  try {
    const changelogPath = path.join(root, 'CHANGELOG.md');
    const original = fs.readFileSync(changelogPath, 'utf8');
    const start = original.indexOf(`## ${VERSION} `);
    assert.ok(start > 0, 'fixture changelog has the current section');
    const next = original.indexOf('\n## ', start + 1);
    const stripped = `${original.slice(0, start)}${next >= 0 ? original.slice(next + 1) : ''}`;
    fs.writeFileSync(changelogPath, stripped);

    const dry = JSON.parse(cli(root, ['run', '--dry-run', '--json']));
    assert.equal(dry.observation.checks.find((item) => item.name === 'changelog').ok, false);
    assert.equal(dry.observation.checks.find((item) => item.name === 'readme_release').ok, false);
    assert.equal(dry.chosen.kind, 'sync_changelog_heading');
    assert.equal(dry.result.changed, true);
    assert.equal(dry.result.detail, `would add a ${VERSION} heading to CHANGELOG.md`);
    assert.equal(fs.readFileSync(changelogPath, 'utf8'), stripped, 'dry run leaves the changelog alone');

    const real = JSON.parse(cli(root, ['run', '--json']));
    assert.equal(real.chosen.kind, 'sync_changelog_heading');
    assert.equal(real.result.ok, true);
    assert.equal(real.result.changed, true);
    assert.equal(real.result.detail, `added a ${VERSION} heading to CHANGELOG.md`);
    const updated = fs.readFileSync(changelogPath, 'utf8');
    const first = updated.split('\n').find((line) => /^## /.test(line)) || '';
    assert.ok(first.startsWith(`## ${VERSION} - `), 'the changelog now opens with the current version');
    assert.ok(updated.includes(`Repo agent: added this changelog heading because the release notes for ${VERSION} were missing.`));
    const memory = JSON.parse(fs.readFileSync(path.join(root, '.agent', 'memory.json'), 'utf8'));
    assert.equal(memory.stats.sync_changelog_heading.wins, 1);
    assert.equal(memory.stats.sync_changelog_heading.tries, 1);

    const readme = JSON.parse(cli(root, ['run', '--json']));
    assert.equal(readme.observation.checks.find((item) => item.name === 'changelog').ok, true);
    assert.equal(readme.observation.checks.find((item) => item.name === 'readme_release').ok, false);
    assert.equal(readme.chosen.kind, 'sync_readme_release');
    assert.equal(readme.result.ok, true);

    const after = JSON.parse(cli(root, ['run', '--dry-run', '--json']));
    assert.deepEqual(after.observation.checks.filter((item) => !item.ok), []);
    assert.equal(after.chosen.kind, 'record_observation');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('sync_changelog_heading moves an out-of-order version section to the top', () => {
  const root = makeFixture();
  try {
    const changelogPath = path.join(root, 'CHANGELOG.md');
    const original = fs.readFileSync(changelogPath, 'utf8');
    const start = original.indexOf(`## ${VERSION} `);
    const next = original.indexOf('\n## ', start + 1);
    const section = original.slice(start, next >= 0 ? next : original.length).trimEnd();
    const rest = `${original.slice(0, start)}${next >= 0 ? original.slice(next + 1) : ''}`.trimEnd();
    fs.writeFileSync(changelogPath, `${rest}\n\n${section}\n`);

    const dry = JSON.parse(cli(root, ['run', '--dry-run', '--json']));
    assert.equal(dry.observation.checks.find((item) => item.name === 'changelog').ok, false);
    assert.equal(dry.chosen.kind, 'sync_changelog_heading');
    assert.equal(dry.result.detail, `would move the ${VERSION} section to the top of CHANGELOG.md`);
    assert.ok(!fs.readFileSync(changelogPath, 'utf8').startsWith(`# Changelog\n\n## ${VERSION} `), 'dry run keeps the order');

    const real = JSON.parse(cli(root, ['run', '--json']));
    assert.equal(real.chosen.kind, 'sync_changelog_heading');
    assert.equal(real.result.ok, true);
    assert.equal(real.result.changed, true);
    assert.equal(real.result.detail, `moved the ${VERSION} section to the top of CHANGELOG.md`);
    const updated = fs.readFileSync(changelogPath, 'utf8');
    assert.ok(updated.startsWith(`# Changelog\n\n## ${VERSION} - `), 'the current section is first');
    assert.ok(updated.includes('## 1.159.0 - 2026-12-30'), 'the older section is still there');

    const after = JSON.parse(cli(root, ['run', '--dry-run', '--json']));
    assert.deepEqual(after.observation.checks.filter((item) => !item.ok), [], 'the README block already matches the moved section');
    assert.equal(after.chosen.kind, 'record_observation');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the changelog rule ranks above the README sync and fails honestly when the file is missing', () => {
  const observation = core.observe({
    version: '1.2.3',
    timestamp: '2026-12-29T19:30:00Z',
    checks: [
      failing('changelog', 'CHANGELOG.md opens with "## 1.2.2 - 2026-12-29", expected 1.2.3'),
      failing('readme_release', 'README.md release block is stale')
    ]
  });
  const ranked = core.decide(observation, core.emptyMemory());
  assert.deepEqual(ranked.map((item) => item.kind), ['sync_changelog_heading', 'sync_readme_release', 'record_observation']);
  assert.equal(ranked[0].base, 0.82);
  assert.equal(ranked[1].base, 0.8);
  const dry = core.run_cycle({ signals: observation, dryRun: true });
  assert.equal(dry.chosen.kind, 'sync_changelog_heading');

  const root = makeFixture();
  try {
    fs.rmSync(path.join(root, 'CHANGELOG.md'));
    const report = JSON.parse(cli(root, ['run', '--json']));
    assert.equal(report.chosen.kind, 'sync_changelog_heading');
    assert.equal(report.result.ok, false);
    assert.equal(report.result.changed, false);
    assert.equal(report.result.detail, 'CHANGELOG.md is missing');
    const memory = JSON.parse(fs.readFileSync(path.join(root, '.agent', 'memory.json'), 'utf8'));
    assert.equal(memory.stats.sync_changelog_heading.losses, 1);
    assert.equal(memory.stats.sync_changelog_heading.streak, 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the panel line keeps the shared format with confidence labels', () => {
  const fake = new Map();
  const localStorage = {
    getItem: (key) => (fake.has(key) ? fake.get(key) : null),
    setItem: (key, value) => { fake.set(key, String(value)); },
    removeItem: (key) => { fake.delete(key); }
  };
  const api = loadFragments(['10-config.js', 'agent.js'], CORE_EXPORT, { localStorage });
  const memory = memoryWith(
    {
      fix_docs_index: {
        wins: 3,
        losses: 1,
        tries: 4,
        last: '2026-12-29T19:00:00Z',
        streak: 0,
        recent: [true, true, true, false],
        recent_ts: ['2026-12-29T16:00:00Z', '2026-12-29T17:00:00Z', '2026-12-29T18:00:00Z', '2026-12-29T19:00:00Z'],
        contexts: { 'docs/research.md': { wins: 3, losses: 1, tries: 4, last: '2026-12-29T19:00:00Z', streak: 0 } }
      }
    },
    [{ kind: 'repair_memory', context: '.agent/memory.json', failures: 2, since: '2026-12-29T17:00:00Z' }],
    [{ ts: '2026-12-29T19:00:00Z', kind: 'fix_docs_index', context: 'docs/research.md', score: 0.4375, ok: true, detail: 'updated' }]
  );
  api.storeRepoMemory(memory, '2026-12-29T19:30:00Z');
  const view = api.panelView();
  assert.equal(view.line, 'agent: update the docs test count · hit rate 75% (3/4) · 1 blocked');
  assert.equal(view.meta, 'from main');
  assert.equal(view.state, 'warn');
  const summary = api.summary(memory);
  assert.equal(summary.confidence_label, 'medium');
  assert.equal(summary.per_kind.fix_docs_index.confidence_label, 'medium');
});

test('the real repo passes the agent checks and the round docs describe the new learning', () => {
  const report = JSON.parse(cli(ROOT, ['run', '--dry-run', '--json']));
  const failingChecks = report.observation.checks.filter((check) => !check.ok);
  assert.deepEqual(failingChecks, [], `failing checks: ${failingChecks.map((check) => `${check.name}: ${check.detail}`).join('; ')}`);
  assert.equal(report.observation.version, VERSION);
  assert.equal(report.chosen.kind, 'record_observation');
  assert.equal(report.dry_run, true);
  assert.match(report.report_line, /^agent: record the health check · hit rate \d+% \(\d+\/\d+\) · 0 blocked$/);

  const memory = JSON.parse(read('.agent/memory.json'));
  assert.equal(core.validateMemory(memory).ok, true, 'the committed memory is valid');
  assert.ok(memory.history.length >= 1);

  const readme = read('README.md');
  for (const word of ['backoff', 'add the changelog heading', 'confidence band', 'round161.test.js']) {
    assert.ok(readme.includes(word), `README Repo agent section should mention ${word}`);
  }
  assert.ok(fs.existsSync(path.join(ROOT, 'docs', 'research', `round-${VERSION}.md`)));
  assert.ok(read('CHANGELOG.md').includes(`## ${VERSION} `));
  const researchRow = (read('docs/research.md').match(/^\| Tests \|.*$/m) || [''])[0];
  const files = fs.readdirSync(path.join(ROOT, 'tests', 'unit')).filter((name) => name.endsWith('.test.js'));
  const tests = files.reduce((total, name) => total + (fs.readFileSync(path.join(ROOT, 'tests', 'unit', name), 'utf8').match(/^test\(/gm) || []).length, 0);
  assert.ok(researchRow.includes(`| Tests | ${files.length} files | ${tests} tests in ${files.length} files`), 'docs/research.md carries the current test count');
});

function makeFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cw-agent-r161-'));
  const copyDir = (relative, filter) => {
    const from = path.join(ROOT, relative);
    const to = path.join(dir, relative);
    fs.mkdirSync(to, { recursive: true });
    for (const name of fs.readdirSync(from)) {
      if (filter && !filter(name)) continue;
      const source = path.join(from, name);
      if (fs.statSync(source).isDirectory()) continue;
      fs.cpSync(source, path.join(to, name));
    }
  };
  copyDir('src');
  copyDir('tools');
  copyDir('vendor');
  copyDir('tests/unit');
  copyDir('.github/workflows');
  copyDir('docs', (name) => name === 'research.md' || name === 'LIMITS.md' || name === 'PRESETS.md');
  copyDir('docs/research', (name) => name === `round-${VERSION}.md`);
  for (const file of ['package.json', 'package-lock.json', 'README.md', 'CHANGELOG.md', 'update.json', 'SHA256SUMS.txt', 'chess-wraith.user.js', 'chess-wraith.meta.js', '.gitignore']) {
    fs.cpSync(path.join(ROOT, file), path.join(dir, file));
  }
  return dir;
}

function cli(root, args) {
  const result = spawnSync(process.execPath, [CLI, '--root', root, '--offline', ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 120000
  });
  assert.equal(result.error, undefined, `agent-cli did not run: ${result.error}`);
  assert.equal(result.status, 0, `agent-cli failed: ${result.stderr || result.stdout}`);
  return result.stdout;
}
