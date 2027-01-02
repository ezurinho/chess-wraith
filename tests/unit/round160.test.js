// Round 160: the repo agent gets time-aware recency (a 3 day half-life on the
// recent outcomes), a small UCB bonus for untried actions once the agent has
// tries, a trend read in status, a new real check and action for leftover
// .agent temp files (agent_scratch -> clean_agent_scratch), a sharper docs_note
// check that also catches an empty round note, and tests for all of it.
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
  confidence: agentConfidence, blockState: agentBlockState, emptyMemory: agentEmptyMemory,
  summary: agentSummary, validateMemory: agentValidateMemory, parseMemory: agentParseMemory,
  reportLine: agentReportLine, resetMemory: agentResetMemory,
  panelView: agentPanelView, repoMemory: agentRepoMemory,
  storeRepoMemory: agentStoreRepoMemory, browserSignals: agentBrowserSignals,
  browserExecutors: agentBrowserExecutors, browserCycle: agentBrowserCycle,
  refreshRepoMemory: agentRefreshRepoMemory,
  KIND_TITLES: AGENT_KIND_TITLES, STORAGE_KEY: AGENT_STORAGE_KEY,
  REPO_STORAGE_KEY: AGENT_REPO_STORAGE_KEY, MEMORY_PATH: AGENT_MEMORY_PATH,
  HISTORY_CAP: AGENT_HISTORY_CAP, BLOCK_AT: AGENT_BLOCK_AT,
  COOLDOWN_MS: AGENT_COOLDOWN_MS, RECENT_WINDOW: AGENT_RECENT_WINDOW,
  RETRY_PENALTY: AGENT_RETRY_PENALTY, RECENCY_HALF_LIFE_MS: AGENT_RECENCY_HALF_LIFE_MS,
  EXPLORE_C: AGENT_EXPLORE_C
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

test('time-aware recency fades old outcomes and keeps the plain window for old memory', () => {
  assert.equal(core.RECENCY_HALF_LIFE_MS, 3 * 24 * 60 * 60 * 1000);
  const now = '2026-12-30T12:00:00Z';
  const memory = memoryWith({
    refresh_checksums: {
      wins: 2,
      losses: 2,
      tries: 4,
      last: now,
      streak: 0,
      recent: [true, true, false, false],
      recent_ts: ['2026-12-27T12:00:00Z', '2026-12-28T12:00:00Z', '2026-12-29T12:00:00Z', now]
    }
  });
  const w1 = 0.5;
  const w2 = 0.5 ** (2 / 3);
  const w3 = 0.5 ** (1 / 3);
  const w4 = 1;
  const recentRate = (w1 + w2 + 1) / (w1 + w2 + w3 + w4 + 2);
  const expected = 0.5 * 0.5 + 0.5 * recentRate;
  assert.ok(recentRate < 0.5, 'the older wins fade faster than the fresh losses');
  assert.ok(Math.abs(core.effectiveRate(memory, 'refresh_checksums', 'SHA256SUMS.txt', now) - expected) < 1e-12);

  const observation = core.observe({ version: '1.2.3', timestamp: now, checks: [failing('checksums', 'sums stale')] });
  const candidate = core.decide(observation, memory).find((item) => item.kind === 'refresh_checksums');
  assert.equal(candidate.score, round4(0.86 * (0.25 + 0.75 * expected)));
  assert.ok(candidate.score < 0.5375, 'the time-aware score is lower than the plain 0.5 prior score');

  const oldLosses = memoryWith({
    refresh_checksums: {
      wins: 0,
      losses: 2,
      tries: 2,
      last: now,
      recent: [false, false],
      recent_ts: ['2026-12-24T12:00:00Z', '2026-12-25T12:00:00Z']
    }
  });
  const freshLosses = memoryWith({
    refresh_checksums: {
      wins: 0,
      losses: 2,
      tries: 2,
      last: now,
      recent: [false, false],
      recent_ts: ['2026-12-30T11:00:00Z', now]
    }
  });
  assert.ok(
    core.effectiveRate(oldLosses, 'refresh_checksums', 'SHA256SUMS.txt', now) > core.effectiveRate(freshLosses, 'refresh_checksums', 'SHA256SUMS.txt', now),
    'old losses hurt less than fresh losses'
  );

  const legacy = memoryWith({
    refresh_checksums: {
      wins: 2,
      losses: 2,
      tries: 4,
      last: now,
      recent: [true, true, false, false]
    }
  });
  assert.equal(core.effectiveRate(legacy, 'refresh_checksums', 'SHA256SUMS.txt', now), 0.5, 'old memory without recent_ts keeps the plain window');
});

test('learn keeps recent_ts aligned with recent and validation enforces it', () => {
  const s = store();
  const candidate = { kind: 'refresh_checksums', context: 'SHA256SUMS.txt', score: 0.6 };
  core.learn(candidate, { ok: true, changed: true, detail: 'first' }, { ...s, timestamp: '2026-12-29T20:00:00Z' });
  core.learn(candidate, { ok: true, changed: true, detail: 'second' }, { ...s, timestamp: '2026-12-29T21:00:00Z' });
  const memory = s.read();
  assert.deepEqual(memory.stats.refresh_checksums.recent, [true, true]);
  assert.deepEqual(memory.stats.refresh_checksums.recent_ts, ['2026-12-29T20:00:00Z', '2026-12-29T21:00:00Z']);
  assert.equal(core.validateMemory(memory).ok, true);

  const seeded = memoryWith({
    refresh_checksums: { wins: 1, losses: 0, tries: 1, last: '2026-12-29T18:00:00Z', recent: [true] }
  });
  core.learn(candidate, { ok: true, changed: true, detail: 'seeded' }, { ...s, memory: seeded, timestamp: '2026-12-29T19:00:00Z' });
  assert.deepEqual(s.read().stats.refresh_checksums.recent_ts, ['2026-12-29T18:00:00Z', '2026-12-29T19:00:00Z'], 'old recent outcomes are stamped with the old last time');

  const mismatch = memoryWith({
    refresh_checksums: { wins: 1, losses: 0, tries: 1, last: 'x', recent: [true], recent_ts: ['2026-12-29T20:00:00Z', '2026-12-29T21:00:00Z'] }
  });
  assert.equal(core.validateMemory(mismatch).ok, false, 'recent_ts must match recent');
  const noRecent = memoryWith({
    refresh_checksums: { wins: 1, losses: 0, tries: 1, last: 'x', recent_ts: ['2026-12-29T20:00:00Z'] }
  });
  assert.equal(core.validateMemory(noRecent).ok, false, 'recent_ts needs recent');
  const badStamp = memoryWith({
    refresh_checksums: { wins: 1, losses: 0, tries: 1, last: 'x', recent: [true], recent_ts: [5] }
  });
  assert.equal(core.validateMemory(badStamp).ok, false);
  const longStamps = memoryWith({
    refresh_checksums: {
      wins: 1,
      losses: 0,
      tries: 1,
      last: 'x',
      recent: Array(core.RECENT_WINDOW + 1).fill(true),
      recent_ts: Array(core.RECENT_WINDOW + 1).fill('2026-12-29T20:00:00Z')
    }
  });
  assert.equal(core.validateMemory(longStamps).ok, false);
});

test('untried actions get a small UCB bonus once the agent has tries', () => {
  assert.equal(core.EXPLORE_C, 0.05);
  const memory = memoryWith({
    sync_version_markers: { wins: 10, losses: 2, tries: 12, last: '2026-12-29T18:00:00Z' }
  });
  const observation = core.observe({
    version: '1.2.3',
    timestamp: '2026-12-29T19:30:00Z',
    checks: [failing('version_consistency', 'markers disagree'), failing('docs_index', 'stale row')]
  });
  const candidates = core.decide(observation, memory);
  const tried = candidates.find((item) => item.kind === 'sync_version_markers');
  const untried = candidates.find((item) => item.kind === 'fix_docs_index');
  const keepAlive = candidates.find((item) => item.kind === 'record_observation');
  assert.equal(tried.score, round4(0.96 * (0.25 + 0.75 * (11 / 14))), 'a tried kind keeps the exact contract score');
  const expectedBonus = 0.05 * 0.7 * Math.sqrt(Math.log(13));
  assert.equal(core.exploreBonus(memory, 'fix_docs_index', 0.7), expectedBonus);
  assert.equal(core.exploreBonus(memory, 'sync_version_markers', 0.96), 0, 'no bonus once the kind has tries');
  assert.equal(core.exploreBonus(core.emptyMemory(), 'fix_docs_index', 0.7), 0, 'no bonus on a fresh memory');
  assert.equal(untried.score, round4(0.7 * (0.25 + 0.75 * 0.5) + expectedBonus));
  assert.equal(untried.score, 0.4936);
  assert.equal(keepAlive.score, round4(0.2 * (0.25 + 0.75 * 0.5) + 0.05 * 0.2 * Math.sqrt(Math.log(13))));
  assert.deepEqual(candidates.map((item) => item.kind), ['sync_version_markers', 'fix_docs_index', 'record_observation']);

  const fresh = core.decide(observation, core.emptyMemory());
  assert.equal(fresh.find((item) => item.kind === 'fix_docs_index').score, 0.4375, 'no bonus when the agent has no tries yet');
  assert.equal(fresh.find((item) => item.kind === 'record_observation').score, 0.125);

  const losing = memoryWith({
    sync_version_markers: { wins: 0, losses: 2, tries: 2, last: '2026-12-29T18:00:00Z' }
  });
  const explored = core.decide(observation, losing);
  assert.equal(explored[0].kind, 'fix_docs_index', 'the untried action overtakes a failing tried one');
  assert.equal(explored[1].kind, 'sync_version_markers');
});

test('status shows the trend read and the CLI prints it', () => {
  const falling = memoryWith({
    refresh_checksums: { wins: 6, losses: 0, tries: 6, last: '2026-12-29T18:00:00Z', streak: 0, recent: [false, false, false, false, true, true] }
  });
  const summary = core.summary(falling);
  assert.equal(summary.per_kind.refresh_checksums.rate, 0.875);
  assert.equal(summary.per_kind.refresh_checksums.effective_rate, 0.625);
  assert.equal(summary.per_kind.refresh_checksums.trend, -0.25, 'recent losses drag the kind down');
  assert.equal(summary.per_kind.refresh_checksums.confidence, 0.6);

  const rising = memoryWith({
    fix_docs_index: { wins: 0, losses: 6, tries: 6, last: '2026-12-29T18:00:00Z', streak: 0, recent: [true, true, true, true, false, false] }
  });
  const up = core.summary(rising).per_kind.fix_docs_index;
  assert.equal(up.rate, 0.125);
  assert.equal(up.effective_rate, 0.375);
  assert.equal(up.trend, 0.25, 'recent wins lift the kind up');

  const root = makeFixture();
  try {
    fs.mkdirSync(path.join(root, '.agent'), { recursive: true });
    fs.writeFileSync(path.join(root, '.agent', 'memory.json'), `${JSON.stringify(falling, null, 2)}\n`);
    const json = JSON.parse(cli(root, ['status', '--json']));
    assert.equal(json.per_kind.refresh_checksums.trend, -0.25);
    const text = cli(root, ['status']);
    assert.match(text, /refresh_checksums: 6W 0L · tries 6 · rate 88% · effective 63% · confidence 60% · streak 0 · trend -25% · last 2026-12-29T18:00:00Z/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the new agent_scratch check maps to clean_agent_scratch and removes leftover temp files', () => {
  const observation = core.observe({
    version: '1.2.3',
    timestamp: '2026-12-29T19:30:00Z',
    checks: [failing('agent_scratch', 'leftover temp files: .agent/memory.json.tmp-1-2')]
  });
  const candidate = core.decide(observation, core.emptyMemory()).find((item) => item.kind === 'clean_agent_scratch');
  assert.ok(candidate, 'leftover temp files become a candidate');
  assert.equal(candidate.context, '.agent');
  assert.equal(candidate.title, 'clean the agent scratch files');
  assert.equal(candidate.base, 0.5);
  assert.equal(candidate.expected, 'no leftover .agent temp files');
  assert.equal(candidate.score, 0.3125);

  const root = makeFixture();
  try {
    fs.mkdirSync(path.join(root, '.agent'), { recursive: true });
    const first = path.join(root, '.agent', 'memory.json.tmp-999-1');
    const second = path.join(root, '.agent', 'test-cache.json.tmp-123-4');
    fs.writeFileSync(first, 'partial');
    fs.writeFileSync(second, 'partial');
    const dry = JSON.parse(cli(root, ['run', '--dry-run', '--json']));
    const check = dry.observation.checks.find((item) => item.name === 'agent_scratch');
    assert.equal(check.ok, false);
    assert.ok(check.detail.includes('.agent/memory.json.tmp-999-1'));
    assert.ok(check.detail.includes('.agent/test-cache.json.tmp-123-4'));
    assert.equal(dry.chosen.kind, 'clean_agent_scratch');
    assert.equal(dry.result.changed, true);
    assert.equal(dry.result.detail, 'would remove 2 agent scratch file(s): .agent/memory.json.tmp-999-1, .agent/test-cache.json.tmp-123-4');
    assert.ok(fs.existsSync(first) && fs.existsSync(second), 'dry run removes nothing');

    const real = JSON.parse(cli(root, ['run', '--json']));
    assert.equal(real.chosen.kind, 'clean_agent_scratch');
    assert.equal(real.result.ok, true);
    assert.equal(real.result.changed, true);
    assert.equal(real.result.detail, 'removed 2 agent scratch file(s): .agent/memory.json.tmp-999-1, .agent/test-cache.json.tmp-123-4');
    assert.equal(fs.existsSync(first), false);
    assert.equal(fs.existsSync(second), false);
    const memory = JSON.parse(fs.readFileSync(path.join(root, '.agent', 'memory.json'), 'utf8'));
    assert.equal(memory.stats.clean_agent_scratch.wins, 1);
    assert.equal(memory.stats.clean_agent_scratch.tries, 1);

    const after = JSON.parse(cli(root, ['run', '--json']));
    assert.equal(after.observation.checks.find((item) => item.name === 'agent_scratch').ok, true);
    assert.equal(after.chosen.kind, 'record_observation', 'the scratch check passes on the next run');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('an empty round note fails docs_note and write_docs_note rewrites it', () => {
  const root = makeFixture();
  try {
    const relative = path.join('docs', 'research', `round-${VERSION}.md`);
    const notePath = path.join(root, relative);
    fs.writeFileSync(notePath, '');
    const dry = JSON.parse(cli(root, ['run', '--dry-run', '--json']));
    const check = dry.observation.checks.find((item) => item.name === 'docs_note');
    assert.equal(check.ok, false);
    assert.equal(check.detail, `docs/research/round-${VERSION}.md is empty`);
    assert.equal(dry.chosen.kind, 'write_docs_note');
    assert.equal(dry.result.detail, `would rewrite docs/research/round-${VERSION}.md`);
    assert.equal(fs.readFileSync(notePath, 'utf8'), '', 'dry run leaves the empty note alone');

    const real = JSON.parse(cli(root, ['run', '--json']));
    assert.equal(real.chosen.kind, 'write_docs_note');
    assert.equal(real.result.ok, true);
    assert.equal(real.result.changed, true);
    assert.equal(real.result.detail, `wrote the empty round note docs/research/round-${VERSION}.md`);
    assert.ok(fs.readFileSync(notePath, 'utf8').includes(`# Round ${VERSION} research`));

    const after = JSON.parse(cli(root, ['run', '--dry-run', '--json']));
    assert.equal(after.observation.checks.find((item) => item.name === 'docs_note').ok, true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a full cycle records the time-aware fields and reports the shared line', () => {
  const s = store();
  const signals = { version: '1.2.3', timestamp: '2026-12-30T12:00:00Z', checks: [failing('checksums', 'sums stale')] };
  const report = core.run_cycle({
    signals,
    executors: { refresh_checksums: () => ({ ok: true, changed: true, detail: 'refreshed SHA256SUMS.txt' }) },
    ...s
  });
  assert.equal(report.chosen.kind, 'refresh_checksums');
  assert.equal(report.report_line, 'agent: refresh SHA256SUMS.txt · hit rate 100% (1/1) · 0 blocked');
  assert.equal(report.memory.per_kind.refresh_checksums.trend, 0);
  assert.equal(report.memory.per_kind.refresh_checksums.confidence, 0.2);
  assert.equal(report.memory.per_kind.refresh_checksums.streak, 0);
  const saved = s.read();
  assert.deepEqual(saved.stats.refresh_checksums.recent, [true]);
  assert.deepEqual(saved.stats.refresh_checksums.recent_ts, ['2026-12-30T12:00:00Z']);
  assert.equal(core.validateMemory(saved).ok, true);

  const second = core.run_cycle({
    signals: { version: '1.2.3', timestamp: '2026-12-30T13:00:00Z', checks: [failing('checksums', 'sums stale again')] },
    executors: { refresh_checksums: () => ({ ok: false, changed: false, detail: 'still stale' }) },
    ...s
  });
  assert.equal(second.chosen.kind, 'refresh_checksums');
  assert.equal(second.report_line, 'agent: refresh SHA256SUMS.txt · hit rate 50% (1/2) · 0 blocked');
  const after = s.read();
  assert.equal(after.stats.refresh_checksums.streak, 1);
  assert.deepEqual(after.stats.refresh_checksums.recent, [true, false]);
  assert.deepEqual(after.stats.refresh_checksums.recent_ts, ['2026-12-30T12:00:00Z', '2026-12-30T13:00:00Z']);
  assert.ok(after.stats.refresh_checksums.contexts['SHA256SUMS.txt']);
});

test('the panel line keeps the shared format with recent_ts and trend', () => {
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
  assert.equal(api.summary(memory).per_kind.fix_docs_index.trend, 0);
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
  for (const word of ['time-aware', 'half-life', 'UCB', 'clean the agent scratch files', 'trend', 'round160.test.js']) {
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cw-agent-r160-'));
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
