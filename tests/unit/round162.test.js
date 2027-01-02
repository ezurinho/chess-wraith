// Round 162: the repo agent learns context recency and watches its own saved
// observation. A new real check (observation_fresh) maps to the existing
// record_observation action, each context now keeps its own recent outcomes
// and the effective rate blends them (time-aware) once the context has four
// tries, and status prints per-context confidence bands.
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
  rate: agentRate, effectiveRate: agentEffectiveRate, contextRate: agentContextRate,
  exploreBonus: agentExploreBonus, confidence: agentConfidence,
  confidenceLabel: agentConfidenceLabel, cooldownFor: agentCooldownFor,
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

function store() {
  const box = { raw: null };
  return {
    box,
    loadMemory: () => box.raw,
    saveMemory: (memory) => { box.raw = JSON.stringify(memory); },
    read: () => JSON.parse(box.raw)
  };
}

function memoryWith(stats, blocked = [], history = []) {
  return { version: 1, stats, blocked, history };
}

const failing = (name, detail = 'stale') => ({ name, ok: false, detail });
const round4 = (value) => Math.round(value * 10000) / 10000;

test('the observation_fresh check flags a stale observation and record_observation fixes it', () => {
  const root = makeFixture();
  try {
    const first = JSON.parse(cli(root, ['run', '--dry-run', '--json']));
    const freshMissing = first.observation.checks.find((check) => check.name === 'observation_fresh');
    assert.equal(freshMissing.ok, true, 'a checkout with no saved observation stays ok');
    assert.equal(freshMissing.detail, 'no saved observation yet; the next run records one');
    assert.deepEqual(first.observation.checks.filter((check) => !check.ok), []);
    assert.equal(first.chosen.kind, 'record_observation');
    assert.equal(first.chosen.base, 0.2, 'with every check ok the keep-alive action runs');

    const observationPath = path.join(root, '.agent', 'last-observation.json');
    fs.mkdirSync(path.dirname(observationPath), { recursive: true });
    fs.writeFileSync(observationPath, `${JSON.stringify({ version: '1.2.3', timestamp: '2026-12-29T19:00:00Z', checks: [{ name: 'x', ok: true, detail: '' }] }, null, 2)}\n`);

    const dry = JSON.parse(cli(root, ['run', '--dry-run', '--json']));
    const stale = dry.observation.checks.find((check) => check.name === 'observation_fresh');
    assert.equal(stale.ok, false);
    assert.equal(stale.detail, `saved observation is stale: version=1.2.3 (package ${VERSION})`);
    assert.deepEqual(dry.observation.checks.filter((check) => !check.ok).map((check) => check.name), ['observation_fresh']);
    assert.equal(dry.chosen.kind, 'record_observation');
    assert.equal(dry.chosen.context, '.agent/last-observation.json');
    assert.equal(dry.chosen.base, 0.42);
    assert.equal(dry.candidates.filter((item) => item.kind === 'record_observation').length, 1, 'the rule replaces the keep-alive candidate');
    assert.equal(dry.result.changed, true);
    assert.equal(JSON.parse(fs.readFileSync(observationPath, 'utf8')).version, '1.2.3', 'a dry run writes nothing');

    const real = JSON.parse(cli(root, ['run', '--json']));
    assert.equal(real.chosen.kind, 'record_observation');
    assert.equal(real.result.ok, true);
    const saved = JSON.parse(fs.readFileSync(observationPath, 'utf8'));
    assert.equal(saved.version, VERSION);
    assert.ok(Array.isArray(saved.checks) && saved.checks.length > 0);
    assert.equal(typeof saved.timestamp, 'string');
    const memory = JSON.parse(fs.readFileSync(path.join(root, '.agent', 'memory.json'), 'utf8'));
    assert.equal(memory.stats.record_observation.wins, 1);
    assert.equal(memory.stats.record_observation.contexts['.agent/last-observation.json'].wins, 1);

    const after = JSON.parse(cli(root, ['run', '--dry-run', '--json']));
    const fixed = after.observation.checks.find((check) => check.name === 'observation_fresh');
    assert.equal(fixed.ok, true);
    assert.equal(fixed.detail, `saved observation matches ${VERSION} with ${saved.checks.length} checks`);
    assert.deepEqual(after.observation.checks.filter((check) => !check.ok), []);
    assert.equal(after.chosen.base, 0.2, 'the rule stops firing once the observation is fresh');

    fs.writeFileSync(observationPath, 'not json\n');
    const broken = JSON.parse(cli(root, ['run', '--dry-run', '--json']));
    assert.equal(broken.observation.checks.find((check) => check.name === 'observation_fresh').detail, '.agent/last-observation.json is not valid JSON');
    fs.writeFileSync(observationPath, `${JSON.stringify({ version: VERSION })}\n`);
    const partial = JSON.parse(cli(root, ['run', '--dry-run', '--json']));
    assert.equal(partial.observation.checks.find((check) => check.name === 'observation_fresh').detail, 'saved observation is stale: timestamp is missing, checks are missing');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('context recency blends a fresh miss into a proven context and fades old outcomes', () => {
  const now = '2026-12-30T12:00:00Z';
  const old = '2026-12-21T12:00:00Z';
  const memory = (context) => memoryWith({
    fix_docs_index: {
      wins: 4,
      losses: 1,
      tries: 5,
      last: now,
      streak: 0,
      contexts: { 'docs/research.md': context }
    }
  });

  const good = memory({
    wins: 5,
    losses: 0,
    tries: 5,
    last: now,
    streak: 0,
    recent: [true, true, true, true, true],
    recent_ts: [old, old, old, old, now]
  });
  const bad = memory({
    wins: 4,
    losses: 1,
    tries: 5,
    last: now,
    streak: 1,
    recent: [true, true, true, true, false],
    recent_ts: [old, old, old, old, now]
  });
  const freshLoss = memory({
    wins: 4,
    losses: 1,
    tries: 5,
    last: now,
    streak: 1,
    recent: [true, true, true, true, false],
    recent_ts: [now, now, now, now, now]
  });

  const goodRate = core.effectiveRate(good, 'fix_docs_index', 'docs/research.md', now);
  const badRate = core.effectiveRate(bad, 'fix_docs_index', 'docs/research.md', now);
  const freshRate = core.effectiveRate(freshLoss, 'fix_docs_index', 'docs/research.md', now);
  const fade = 0.5 ** 3;
  const goodRecent = (4 * fade + 2) / (4 * fade + 3);
  const badRecent = (4 * fade + 1) / (4 * fade + 3);
  assert.ok(Math.abs(goodRate - (0.5 * (6 / 7) + 0.5 * goodRecent)) < 1e-12);
  assert.ok(Math.abs(badRate - (0.5 * (5 / 7) + 0.5 * badRecent)) < 1e-12);
  assert.ok(Math.abs(freshRate - 5 / 7) < 1e-12, 'a fresh loss with fresh wins keeps the plain context rate');
  assert.ok(badRate < freshRate, 'a fresh miss drags the context below the same record with fresh wins');
  assert.ok(badRate < 5 / 7, 'the context recency pulls the score down below the Laplace context rate');
  assert.ok(goodRate < 6 / 7, 'old wins fade with the 3 day half-life');

  const legacy = memory({ wins: 4, losses: 1, tries: 5, last: now, streak: 1 });
  assert.equal(core.effectiveRate(legacy, 'fix_docs_index', 'docs/research.md', now), 5 / 7, 'a context without recent data keeps the plain context rate');
  assert.deepEqual(core.contextRate(legacy.stats.fix_docs_index, 'docs/research.md', now), { rate: 5 / 7, tries: 5 });

  const young = memoryWith({
    fix_docs_index: {
      wins: 1,
      losses: 0,
      tries: 1,
      last: now,
      streak: 0,
      recent: [true],
      recent_ts: [now],
      contexts: { 'docs/research.md': { wins: 0, losses: 1, tries: 1, last: now, streak: 1, recent: [false], recent_ts: [now] } }
    }
  });
  assert.equal(core.contextRate(young.stats.fix_docs_index, 'docs/research.md', now).rate, 1 / 3, 'under four context tries the recent outcomes do not blend yet');
  assert.ok(Math.abs(core.effectiveRate(young, 'fix_docs_index', 'docs/research.md', now) - (0.75 * (2 / 3) + 0.25 * (1 / 3))) < 1e-12);
});

test('learn stores recent context outcomes, caps the window and validates them', () => {
  const s = store();
  const candidate = { id: 'fix_docs_index::docs/research.md', kind: 'fix_docs_index', context: 'docs/research.md', score: 0.4375 };
  core.learn(candidate, { ok: false, changed: false, detail: 'first miss' }, { ...s, timestamp: '2026-12-29T19:00:00Z' });
  core.learn(candidate, { ok: false, changed: false, detail: 'second miss' }, { ...s, timestamp: '2026-12-29T19:01:00Z' });
  core.learn(candidate, { ok: true, changed: true, detail: 'updated' }, { ...s, timestamp: '2026-12-29T19:02:00Z' });
  const memory = s.read();
  const ctx = memory.stats.fix_docs_index.contexts['docs/research.md'];
  assert.deepEqual(ctx.recent, [false, false, true]);
  assert.deepEqual(ctx.recent_ts, ['2026-12-29T19:00:00Z', '2026-12-29T19:01:00Z', '2026-12-29T19:02:00Z']);
  assert.equal(ctx.streak, 0);
  assert.equal(ctx.tries, 3);
  assert.equal(core.validateMemory(memory).ok, true);
  const summary = core.summary(memory);
  assert.deepEqual(summary.per_kind.fix_docs_index.contexts['docs/research.md'], {
    wins: 1,
    losses: 2,
    tries: 3,
    last: '2026-12-29T19:02:00Z',
    rate: 0.4,
    confidence: 0.429,
    confidence_label: 'medium',
    streak: 0
  });

  for (let i = 0; i < 8; i += 1) {
    core.learn(candidate, { ok: i % 2 === 0, changed: true, detail: `run ${i}` }, { ...s, timestamp: `2026-12-29T19:1${i}:00Z` });
  }
  const capped = s.read().stats.fix_docs_index.contexts['docs/research.md'];
  assert.equal(capped.recent.length, core.RECENT_WINDOW);
  assert.equal(capped.recent_ts.length, core.RECENT_WINDOW);
  assert.equal(core.validateMemory(s.read()).ok, true);

  const badRecent = memoryWith({
    fix_docs_index: {
      wins: 1,
      losses: 0,
      tries: 1,
      last: 'x',
      contexts: { 'docs/research.md': { wins: 1, losses: 0, tries: 1, last: 'x', recent: [1] } }
    }
  });
  assert.equal(core.validateMemory(badRecent).ok, false);
  const badStamp = memoryWith({
    fix_docs_index: {
      wins: 1,
      losses: 0,
      tries: 1,
      last: 'x',
      contexts: { 'docs/research.md': { wins: 1, losses: 0, tries: 1, last: 'x', recent: [true], recent_ts: [] } }
    }
  });
  assert.equal(core.validateMemory(badStamp).ok, false);
  const longRecent = memoryWith({
    fix_docs_index: {
      wins: 1,
      losses: 0,
      tries: 1,
      last: 'x',
      contexts: { 'docs/research.md': { wins: 1, losses: 0, tries: 1, last: 'x', recent: Array(core.RECENT_WINDOW + 1).fill(true), recent_ts: Array(core.RECENT_WINDOW + 1).fill('x') } }
    }
  });
  assert.equal(core.validateMemory(longRecent).ok, false);
  const legacy = memoryWith({
    fix_docs_index: { wins: 3, losses: 1, tries: 4, last: 'x', contexts: { 'docs/research.md': { wins: 3, losses: 1, tries: 4, last: 'x', streak: 0 } } }
  });
  assert.equal(core.validateMemory(legacy).ok, true, 'older memory without context recent stays valid');
});

test('status shows per-context confidence bands in the JSON summary and the CLI text', () => {
  const memory = memoryWith({
    refresh_checksums: {
      wins: 3,
      losses: 1,
      tries: 4,
      last: '2026-12-29T19:00:00Z',
      streak: 0,
      contexts: {
        'SHA256SUMS.txt': { wins: 3, losses: 1, tries: 4, last: '2026-12-29T19:00:00Z', streak: 0 },
        'update.json': { wins: 0, losses: 1, tries: 1, last: '2026-12-29T18:00:00Z', streak: 1 }
      }
    }
  });
  const summary = core.summary(memory);
  assert.deepEqual(summary.per_kind.refresh_checksums.contexts['SHA256SUMS.txt'], {
    wins: 3,
    losses: 1,
    tries: 4,
    last: '2026-12-29T19:00:00Z',
    rate: 0.667,
    confidence: 0.5,
    confidence_label: 'medium',
    streak: 0
  });
  assert.equal(summary.per_kind.refresh_checksums.contexts['update.json'].confidence, 0.2);
  assert.equal(summary.per_kind.refresh_checksums.contexts['update.json'].confidence_label, 'low');
  assert.equal(summary.per_kind.refresh_checksums.contexts['update.json'].rate, 0.333);

  const root = makeFixture();
  try {
    fs.mkdirSync(path.join(root, '.agent'), { recursive: true });
    fs.writeFileSync(path.join(root, '.agent', 'memory.json'), `${JSON.stringify(memory, null, 2)}\n`);
    const json = JSON.parse(cli(root, ['status', '--json']));
    assert.equal(json.per_kind.refresh_checksums.contexts['SHA256SUMS.txt'].confidence_label, 'medium');
    assert.equal(json.per_kind.refresh_checksums.contexts['update.json'].confidence_label, 'low');
    const text = cli(root, ['status']);
    assert.match(text, /    SHA256SUMS\.txt: 3W 1L · tries 4 · rate 67% · confidence 50% \(medium\) · streak 0 · last 2026-12-29T19:00:00Z/);
    assert.match(text, /    update\.json: 0W 1L · tries 1 · rate 33% · confidence 20% \(low\) · streak 1 · last 2026-12-29T18:00:00Z/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the observation_fresh rule ranks below the fix rules and shares record_observation learning', () => {
  const observation = core.observe({
    version: '1.2.3',
    timestamp: '2026-12-29T19:30:00Z',
    checks: [
      failing('observation_fresh', 'saved observation is stale: version=1.2.2 (package 1.2.3)'),
      failing('changelog', 'CHANGELOG.md opens with "## 1.2.2 - 2026-12-29", expected 1.2.3')
    ]
  });
  const ranked = core.decide(observation, core.emptyMemory());
  assert.deepEqual(ranked.map((item) => item.kind), ['sync_changelog_heading', 'record_observation']);
  const record = ranked[1];
  assert.equal(record.context, '.agent/last-observation.json');
  assert.equal(record.title, 'record the health check');
  assert.equal(record.base, 0.42);
  assert.equal(record.expected, 'the saved observation matches the current version');
  assert.match(record.reason, /^observation_fresh: saved observation is stale/);
  assert.equal(record.score, round4(0.42 * (0.25 + 0.75 * 0.5)));
  assert.equal(core.run_cycle({ signals: observation, dryRun: true }).chosen.kind, 'sync_changelog_heading', 'a failing fix still ranks above the health record');

  const only = core.observe({
    version: '1.2.3',
    timestamp: '2026-12-29T19:30:00Z',
    checks: [failing('observation_fresh', 'saved observation is stale: version=1.2.2 (package 1.2.3)')]
  });
  const cycle = core.run_cycle({ signals: only, dryRun: true });
  assert.equal(cycle.chosen.kind, 'record_observation');
  assert.equal(cycle.chosen.context, '.agent/last-observation.json');
  assert.equal(cycle.chosen.base, 0.42);
  assert.equal(cycle.report_line, 'agent: record the health check · hit rate 0% (0/0) · 0 blocked');

  const memory = memoryWith({
    record_observation: {
      wins: 3,
      losses: 0,
      tries: 3,
      last: '2026-12-29T19:00:00Z',
      streak: 0,
      recent: [true, true, true],
      recent_ts: ['2026-12-29T17:00:00Z', '2026-12-29T18:00:00Z', '2026-12-29T19:00:00Z'],
      contexts: { '.agent/last-observation.json': { wins: 3, losses: 0, tries: 3, last: '2026-12-29T19:00:00Z', streak: 0 } }
    }
  });
  const proven = core.decide(only, memory).find((item) => item.kind === 'record_observation');
  const rate = core.effectiveRate(memory, 'record_observation', '.agent/last-observation.json', '2026-12-29T19:30:00Z');
  assert.equal(proven.score, round4(0.42 * (0.25 + 0.75 * rate)));
  assert.ok(proven.score > 0.2625, 'the proven context lifts the health record above the fresh prior');
});

test('the panel line keeps the shared format with per-context confidence data', () => {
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
        contexts: {
          'docs/research.md': {
            wins: 3,
            losses: 1,
            tries: 4,
            last: '2026-12-29T19:00:00Z',
            streak: 0,
            recent: [true, true, true, false],
            recent_ts: ['2026-12-29T16:00:00Z', '2026-12-29T17:00:00Z', '2026-12-29T18:00:00Z', '2026-12-29T19:00:00Z']
          }
        }
      }
    },
    [],
    [{ ts: '2026-12-29T19:00:00Z', kind: 'fix_docs_index', context: 'docs/research.md', score: 0.4375, ok: true, detail: 'updated' }]
  );
  api.storeRepoMemory(memory, '2026-12-29T19:30:00Z');
  const view = api.panelView();
  assert.equal(view.line, 'agent: update the docs test count · hit rate 75% (3/4) · 0 blocked');
  assert.equal(view.meta, 'from main');
  const summary = api.summary(memory);
  assert.equal(summary.per_kind.fix_docs_index.contexts['docs/research.md'].confidence_label, 'medium');
  assert.equal(summary.per_kind.fix_docs_index.contexts['docs/research.md'].rate, 0.667);
});

test('the real repo passes the agent checks and the round docs describe the new learning', () => {
  const report = JSON.parse(cli(ROOT, ['run', '--dry-run', '--json']));
  const failingChecks = report.observation.checks.filter((check) => !check.ok);
  assert.deepEqual(failingChecks, [], `failing checks: ${failingChecks.map((check) => `${check.name}: ${check.detail}`).join('; ')}`);
  assert.equal(report.observation.version, VERSION);
  assert.equal(report.chosen.kind, 'record_observation');
  assert.equal(report.dry_run, true);
  assert.match(report.report_line, /^agent: record the health check · hit rate \d+% \(\d+\/\d+\) · 0 blocked$/);
  assert.ok(report.observation.checks.some((check) => check.name === 'observation_fresh' && check.ok));

  const memory = JSON.parse(read('.agent/memory.json'));
  assert.equal(core.validateMemory(memory).ok, true, 'the committed memory is valid');
  assert.ok(memory.history.length >= 1);

  const readme = read('README.md');
  for (const word of ['observation_fresh', 'context recency', 'per-context', 'round162.test.js']) {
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cw-agent-r162-'));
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
