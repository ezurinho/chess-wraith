// Round 164: the repo agent guards its scratch files with a real check and
// action (agent_gitignore -> fix_agent_gitignore), and it tracks how often
// exploring a lower-ranked action works (memory.exploration, summary and
// status). Tests cover the new check and fix, the rule ranking, the
// exploration learning, status output, the panel line and the real repo.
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
const IGNORE_RULES = ['.agent/last-observation.json', '.agent/memory.archive-*.json', '.agent/test-cache.json', '.agent/*.tmp-*'];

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

function memoryWith(stats, blocked = [], history = [], exploration) {
  const memory = { version: 1, stats, blocked, history };
  if (exploration !== undefined) memory.exploration = exploration;
  return memory;
}

const failing = (name, detail = 'stale') => ({ name, ok: false, detail });
const round4 = (value) => Math.round(value * 10000) / 10000;

test('the agent_gitignore check flags missing ignore rules and fix_agent_gitignore restores them', () => {
  const root = makeFixture();
  try {
    const ignorePath = path.join(root, '.gitignore');
    fs.writeFileSync(ignorePath, fs.readFileSync(ignorePath, 'utf8').replace('.agent/test-cache.json\n', ''));
    const dry = JSON.parse(cli(root, ['run', '--dry-run', '--json']));
    const check = dry.observation.checks.find((item) => item.name === 'agent_gitignore');
    assert.equal(check.ok, false);
    assert.equal(check.detail, 'missing ignore rules: .agent/test-cache.json');
    assert.equal(dry.chosen.kind, 'fix_agent_gitignore');
    assert.equal(dry.chosen.context, '.gitignore');
    assert.equal(dry.chosen.base, 0.45);
    assert.equal(dry.result.changed, true);
    assert.equal(dry.result.detail, 'would add 1 ignore rule(s) to .gitignore: .agent/test-cache.json');
    assert.ok(!fs.readFileSync(ignorePath, 'utf8').includes('.agent/test-cache.json'), 'a dry run writes nothing');

    const real = JSON.parse(cli(root, ['run', '--json']));
    assert.equal(real.chosen.kind, 'fix_agent_gitignore');
    assert.equal(real.result.ok, true);
    assert.equal(real.result.changed, true);
    assert.equal(real.result.detail, 'added 1 ignore rule(s) to .gitignore: .agent/test-cache.json');
    assert.ok(fs.readFileSync(ignorePath, 'utf8').split('\n').includes('.agent/test-cache.json'));
    const memory = JSON.parse(fs.readFileSync(path.join(root, '.agent', 'memory.json'), 'utf8'));
    assert.equal(memory.stats.fix_agent_gitignore.wins, 1);
    assert.equal(memory.stats.fix_agent_gitignore.tries, 1);

    const after = JSON.parse(cli(root, ['run', '--dry-run', '--json']));
    const afterCheck = after.observation.checks.find((item) => item.name === 'agent_gitignore');
    assert.equal(afterCheck.ok, true);
    assert.equal(afterCheck.detail, 'the agent scratch files are ignored by git');
    assert.deepEqual(after.observation.checks.filter((item) => !item.ok), []);
    assert.equal(after.chosen.kind, 'record_observation');
    assert.equal(after.chosen.base, 0.2);

    fs.rmSync(ignorePath);
    const missingDry = JSON.parse(cli(root, ['run', '--dry-run', '--json']));
    assert.equal(missingDry.observation.checks.find((item) => item.name === 'agent_gitignore').detail, '.gitignore is missing');
    assert.equal(missingDry.chosen.kind, 'fix_agent_gitignore');
    assert.equal(missingDry.result.detail, `would create .gitignore with ${IGNORE_RULES.length} agent ignore rules`);
    assert.equal(fs.existsSync(ignorePath), false, 'a dry run creates no .gitignore');

    const missingReal = JSON.parse(cli(root, ['run', '--json']));
    assert.equal(missingReal.chosen.kind, 'fix_agent_gitignore');
    assert.equal(missingReal.result.ok, true);
    assert.equal(missingReal.result.detail, `created .gitignore with ${IGNORE_RULES.length} agent ignore rules`);
    const created = fs.readFileSync(ignorePath, 'utf8').split('\n');
    for (const rule of IGNORE_RULES) assert.ok(created.includes(rule), `the new .gitignore keeps ${rule}`);
    const final = JSON.parse(cli(root, ['run', '--dry-run', '--json']));
    assert.equal(final.observation.checks.find((item) => item.name === 'agent_gitignore').ok, true);
    assert.deepEqual(final.observation.checks.filter((item) => !item.ok), []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the agent_gitignore rule ranks below the docs fixes and reports the shared line', () => {
  const observation = core.observe({
    version: '1.2.3',
    timestamp: '2026-12-29T19:30:00Z',
    checks: [
      failing('agent_gitignore', 'missing ignore rules: .agent/test-cache.json'),
      failing('docs_index', 'stale row'),
      failing('docs_note', 'docs/research/round-1.2.3.md is missing')
    ]
  });
  const ranked = core.decide(observation, core.emptyMemory());
  assert.deepEqual(ranked.map((item) => item.kind), ['fix_docs_index', 'write_docs_note', 'fix_agent_gitignore', 'record_observation']);
  const ignore = ranked[2];
  assert.equal(ignore.context, '.gitignore');
  assert.equal(ignore.title, 'fix the agent gitignore');
  assert.equal(ignore.base, 0.45);
  assert.equal(ignore.expected, 'the agent scratch files stay ignored by git');
  assert.match(ignore.reason, /^agent_gitignore: missing ignore rules/);
  assert.equal(ignore.score, round4(0.45 * (0.25 + 0.75 * 0.5)));
  assert.equal(ignore.score, 0.2813);

  const only = core.observe({
    version: '1.2.3',
    timestamp: '2026-12-29T19:30:00Z',
    checks: [failing('agent_gitignore', 'missing ignore rules: .agent/test-cache.json')]
  });
  const cycle = core.run_cycle({ signals: only, dryRun: true });
  assert.equal(cycle.chosen.kind, 'fix_agent_gitignore');
  assert.equal(cycle.report_line, 'agent: fix the agent gitignore · hit rate 0% (0/0) · 0 blocked');
});

test('explored actions are counted in memory, the summary and validation', () => {
  const s = store();
  const blocked = memoryWith({}, [{ kind: 'sync_version_markers', context: 'package.json', failures: 2, since: '2026-12-29T19:00:00Z' }]);
  const signals = {
    version: '1.2.3',
    timestamp: '2026-12-29T19:02:00Z',
    checks: [failing('version_consistency', 'markers disagree'), failing('docs_index', 'stale row')]
  };
  const winExecutors = { fix_docs_index: () => ({ ok: true, changed: true, detail: 'updated the docs test count' }) };
  const report = core.run_cycle({ signals, memory: blocked, executors: winExecutors, ...s });
  assert.equal(report.explored, true);
  assert.equal(report.chosen.kind, 'fix_docs_index');
  assert.deepEqual(report.skipped, ['sync_version_markers::package.json']);
  const memory = s.read();
  assert.deepEqual(memory.exploration, { wins: 1, losses: 0, tries: 1, last: '2026-12-29T19:02:00Z' });
  assert.equal(memory.history[memory.history.length - 1].explored, true);
  assert.equal(core.validateMemory(memory).ok, true);
  assert.deepEqual(report.memory.exploration, {
    wins: 1,
    losses: 0,
    tries: 1,
    rate: 1,
    confidence: 0.2,
    confidence_label: 'low',
    last: '2026-12-29T19:02:00Z'
  });
  assert.equal(core.summary(memory).exploration.rate, 1);

  const normal = core.run_cycle({
    signals: { version: '1.2.3', timestamp: '2026-12-29T19:03:00Z', checks: [failing('docs_index', 'stale row')] },
    memory,
    executors: winExecutors,
    ...s
  });
  assert.equal(normal.explored, false);
  assert.deepEqual(s.read().exploration, { wins: 1, losses: 0, tries: 1, last: '2026-12-29T19:02:00Z' }, 'a normal run does not change the exploration count');
  assert.equal(s.read().history[s.read().history.length - 1].explored, undefined);

  const s2 = store();
  const blocked2 = memoryWith({}, [{ kind: 'sync_version_markers', context: 'package.json', failures: 2, since: '2026-12-29T19:00:00Z' }]);
  const loseExecutors = { fix_docs_index: () => ({ ok: false, changed: false, detail: 'still stale' }) };
  const failed = core.run_cycle({ signals, memory: blocked2, executors: loseExecutors, ...s2 });
  assert.equal(failed.explored, true);
  assert.equal(failed.result.ok, false);
  const memory2 = s2.read();
  assert.deepEqual(memory2.exploration, { wins: 0, losses: 1, tries: 1, last: '2026-12-29T19:02:00Z' });
  assert.equal(core.validateMemory(memory2).ok, true);
  const failedSummary = core.summary(memory2).exploration;
  assert.equal(failedSummary.rate, 0);
  assert.equal(failedSummary.confidence, 0.2);
  assert.equal(failedSummary.confidence_label, 'low');

  const plain = core.summary(core.emptyMemory()).exploration;
  assert.deepEqual(plain, { wins: 0, losses: 0, tries: 0, rate: 0, confidence: 0, confidence_label: 'low', last: '' });
  assert.equal(core.validateMemory(memoryWith({}, [], [], { wins: 1, losses: 1, tries: 2, last: 'x' })).ok, true);
  assert.equal(core.validateMemory(memoryWith({}, [], [], { wins: 1, losses: 0, tries: 2, last: 'x' })).ok, false, 'exploration tries must equal wins + losses');
  assert.equal(core.validateMemory(memoryWith({}, [], [], [])).ok, false);
  assert.equal(core.validateMemory(memoryWith({}, [], [], { wins: 1, losses: 0, tries: 1, last: 5 })).ok, false);
});

test('status shows the exploration record when an explored action ran', () => {
  const memory = memoryWith(
    { refresh_checksums: { wins: 3, losses: 1, tries: 4, last: '2026-12-29T19:00:00Z', streak: 0 } },
    [],
    [{ ts: '2026-12-29T19:00:00Z', kind: 'refresh_checksums', context: 'SHA256SUMS.txt', score: 0.5, ok: true, detail: 'refreshed', explored: true }],
    { wins: 2, losses: 1, tries: 3, last: '2026-12-29T19:00:00Z' }
  );
  const summary = core.summary(memory);
  assert.deepEqual(summary.exploration, {
    wins: 2,
    losses: 1,
    tries: 3,
    rate: 0.667,
    confidence: 0.429,
    confidence_label: 'medium',
    last: '2026-12-29T19:00:00Z'
  });
  const root = makeFixture();
  try {
    fs.mkdirSync(path.join(root, '.agent'), { recursive: true });
    fs.writeFileSync(path.join(root, '.agent', 'memory.json'), `${JSON.stringify(memory, null, 2)}\n`);
    const json = JSON.parse(cli(root, ['status', '--json']));
    assert.equal(json.exploration.wins, 2);
    assert.equal(json.exploration.tries, 3);
    assert.equal(json.exploration.confidence_label, 'medium');
    const text = cli(root, ['status']);
    assert.match(text, /  explored: 2W 1L · tries 3 · rate 67% · confidence 43% \(medium\) · last 2026-12-29T19:00:00Z/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the panel line keeps the shared format with exploration data', () => {
  const fake = new Map();
  const localStorage = {
    getItem: (key) => (fake.has(key) ? fake.get(key) : null),
    setItem: (key, value) => { fake.set(key, String(value)); },
    removeItem: (key) => { fake.delete(key); }
  };
  const api = loadFragments(['10-config.js', 'agent.js'], CORE_EXPORT, { localStorage });
  const memory = memoryWith(
    { fix_docs_index: { wins: 3, losses: 1, tries: 4, last: '2026-12-29T19:00:00Z', streak: 0 } },
    [],
    [{ ts: '2026-12-29T19:00:00Z', kind: 'fix_docs_index', context: 'docs/research.md', score: 0.4375, ok: true, detail: 'updated', explored: true }],
    { wins: 1, losses: 0, tries: 1, last: '2026-12-29T19:00:00Z' }
  );
  api.storeRepoMemory(memory, '2026-12-29T19:30:00Z');
  const view = api.panelView();
  assert.equal(view.line, 'agent: update the docs test count · hit rate 75% (3/4) · 0 blocked');
  assert.equal(view.meta, 'from main');
  assert.equal(api.summary(memory).exploration.confidence_label, 'low');
  assert.equal(api.summary(memory).exploration.rate, 1);
});

test('the real repo passes the agent checks and the round docs describe the new learning', () => {
  const report = JSON.parse(cli(ROOT, ['run', '--dry-run', '--json']));
  const failingChecks = report.observation.checks.filter((check) => !check.ok);
  assert.deepEqual(failingChecks, [], `failing checks: ${failingChecks.map((check) => `${check.name}: ${check.detail}`).join('; ')}`);
  assert.equal(report.observation.version, VERSION);
  assert.equal(report.chosen.kind, 'record_observation');
  assert.equal(report.dry_run, true);
  assert.match(report.report_line, /^agent: record the health check · hit rate \d+% \(\d+\/\d+\) · 0 blocked$/);
  assert.ok(report.observation.checks.some((check) => check.name === 'agent_gitignore' && check.ok));
  assert.ok(report.memory.exploration && Number.isFinite(report.memory.exploration.tries));

  const memory = JSON.parse(read('.agent/memory.json'));
  assert.equal(core.validateMemory(memory).ok, true, 'the committed memory is valid');
  assert.ok(memory.history.length >= 1);

  const readme = read('README.md');
  for (const word of ['agent_gitignore', 'fix the agent gitignore', 'explored', 'round164.test.js']) {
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cw-agent-r164-'));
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
