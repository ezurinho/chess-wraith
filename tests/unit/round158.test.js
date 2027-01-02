// Round 158: the repo agent. The core proves the shared contract (observe,
// decide, act, learn, run_cycle, status), the Laplace rate, blocking after two
// failures and clearing on success, memory persistence and the dry run. The
// CLI tests run the real repo checks on a copy of the repo. The panel test
// proves the one-line agent card.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { loadFragments } = require('./helpers');
const { bootSource } = require('./harness');
const { ALL_FRAGMENTS } = require('./fragments.js');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');
const readSrc = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const pkg = JSON.parse(read('package.json'));
const VERSION = pkg.version;
const CLI = path.join(ROOT, 'tools', 'agent-cli.mjs');

const CORE_EXPORT = `{
  observe, decide, act, learn, run_cycle, status,
  rate: agentRate, emptyMemory: agentEmptyMemory, summary: agentSummary,
  validateMemory: agentValidateMemory, parseMemory: agentParseMemory,
  reportLine: agentReportLine, resetMemory: agentResetMemory,
  panelView: agentPanelView, repoMemory: agentRepoMemory,
  storeRepoMemory: agentStoreRepoMemory, browserSignals: agentBrowserSignals,
  browserExecutors: agentBrowserExecutors, browserCycle: agentBrowserCycle,
  refreshRepoMemory: agentRefreshRepoMemory,
  KIND_TITLES: AGENT_KIND_TITLES, STORAGE_KEY: AGENT_STORAGE_KEY,
  REPO_STORAGE_KEY: AGENT_REPO_STORAGE_KEY, MEMORY_PATH: AGENT_MEMORY_PATH,
  HISTORY_CAP: AGENT_HISTORY_CAP, BLOCK_AT: AGENT_BLOCK_AT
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

test('the core exposes the shared contract and a new kind starts at rate 0.5', () => {
  for (const name of ['observe', 'decide', 'act', 'learn', 'run_cycle', 'status']) {
    assert.equal(typeof core[name], 'function', `missing ${name}`);
  }
  assert.equal(core.rate(core.emptyMemory(), 'rebuild_bundle'), 0.5, 'Laplace prior starts at 0.5');
  const observation = core.observe({
    version: '1.2.3',
    tests: { total: 9, passed: 8, failed: 1, skipped: 0, command: 'node --test' },
    checks: [
      { name: 'version_consistency', ok: true, detail: 'ok' },
      { name: 'docs_index', ok: false, detail: 'stale row' }
    ],
    ci: { workflows: ['check.yml'], last: 'success', detail: 'check on main' },
    deps: { total: 4, missing: 1, outdated: 0, pinned: 4 },
    errors: Array.from({ length: 14 }, (_, i) => `old error ${i}`),
    timestamp: '2026-12-29T19:30:00Z'
  });
  assert.equal(observation.version, '1.2.3');
  assert.deepEqual(observation.tests, { total: 9, passed: 8, failed: 1, skipped: 0, command: 'node --test' });
  assert.equal(observation.checks.length, 2);
  assert.equal(observation.ci.last, 'success');
  assert.deepEqual(observation.deps, { total: 4, missing: 1, outdated: 0, pinned: 4 });
  assert.equal(observation.errors.length, 10, 'errors cap at 10');
  assert.equal(observation.timestamp, '2026-12-29T19:30:00Z');

  const memory = core.emptyMemory();
  const candidates = core.decide(observation, memory);
  const fix = candidates.find((item) => item.kind === 'fix_docs_index');
  assert.ok(fix, 'the failing docs check becomes a candidate');
  assert.deepEqual(Object.keys(fix).sort(), ['base', 'context', 'expected', 'id', 'kind', 'reason', 'score', 'title'].sort());
  assert.equal(fix.context, 'docs/research.md');
  assert.equal(fix.base, 0.7);
  assert.equal(fix.score, Math.round(0.7 * (0.25 + 0.75 * 0.5) * 10000) / 10000, 'score uses the 0.5 prior');
  assert.equal(fix.score, 0.4375);
  assert.equal(candidates[candidates.length - 1].kind, 'record_observation', 'the keep-alive action ranks last');
  assert.equal(candidates[candidates.length - 1].score, 0.125);
  assert.equal(core.BLOCK_AT, 2);
  assert.equal(core.HISTORY_CAP, 200);
  assert.equal(core.MEMORY_PATH, '.agent/memory.json');
});

test('successes raise the learned rate and a proven lower-base action overtakes a failing one', () => {
  const observation = core.observe({
    version: '1.2.3',
    checks: [
      failing('build_freshness', 'bundle stale'),
      failing('checksums', 'sums stale')
    ]
  });
  const fresh = core.decide(observation, core.emptyMemory());
  assert.equal(fresh[0].kind, 'rebuild_bundle', 'the higher base wins at the 0.5 prior');
  assert.ok(fresh[0].score > fresh[1].score);

  const memory = memoryWith({
    rebuild_bundle: { wins: 0, losses: 2, tries: 2, last: '2026-12-29T18:00:00Z' },
    refresh_checksums: { wins: 4, losses: 0, tries: 4, last: '2026-12-29T18:10:00Z' }
  });
  assert.equal(core.rate(memory, 'rebuild_bundle'), 0.25, '0 wins and 2 losses: 1 / 4');
  assert.equal(core.rate(memory, 'refresh_checksums'), 5 / 6, '4 wins and 0 losses: 5 / 6');
  const learned = core.decide(observation, memory);
  assert.equal(learned[0].kind, 'refresh_checksums', 'the proven action overtakes the higher base');
  assert.equal(learned[0].score, Math.round(0.86 * (0.25 + 0.75 * (5 / 6)) * 10000) / 10000);
  assert.equal(learned[1].kind, 'rebuild_bundle');

  const s = store();
  const candidate = fresh[0];
  const one = core.learn(candidate, { ok: true, changed: true, detail: 'rebuilt' }, { ...s, timestamp: '2026-12-29T19:00:00Z' });
  assert.equal(one.per_kind.rebuild_bundle.wins, 1);
  assert.equal(core.rate(s.read(), 'rebuild_bundle'), 2 / 3, 'one win moves the rate to 2 / 3');
  const before = core.decide(observation, s.read())[0].score;
  core.learn(candidate, { ok: true, changed: true, detail: 'rebuilt again' }, { ...s, timestamp: '2026-12-29T19:01:00Z' });
  const after = core.decide(observation, s.read())[0].score;
  assert.ok(after > before, 'another win raises the score');
  assert.equal(core.rate(s.read(), 'rebuild_bundle'), 3 / 4);
  core.learn(candidate, { ok: false, changed: false, detail: 'boom' }, { ...s, timestamp: '2026-12-29T19:02:00Z' });
  assert.equal(core.rate(s.read(), 'rebuild_bundle'), 3 / 5, 'a loss lowers the rate');
});

test('two failures of the same kind and context block the action and a success clears it', () => {
  const s = store();
  const candidate = { id: 'fix_docs_index::docs/research.md', kind: 'fix_docs_index', context: 'docs/research.md', title: 'update the docs test count', base: 0.7, score: 0.4375 };
  const observation = core.observe({ version: '1.2.3', checks: [failing('docs_index', 'stale row')] });
  let summary = core.learn(candidate, { ok: false, changed: false, detail: 'first miss' }, { ...s, timestamp: '2026-12-29T19:00:00Z' });
  assert.deepEqual(summary.blocked, [], 'one failure is not a block');
  summary = core.learn(candidate, { ok: false, changed: false, detail: 'second miss' }, { ...s, timestamp: '2026-12-29T19:01:00Z' });
  assert.equal(summary.blocked.length, 1, 'two failures block the pair');
  assert.deepEqual(summary.blocked[0], {
    kind: 'fix_docs_index',
    context: 'docs/research.md',
    failures: 2,
    since: '2026-12-29T19:00:00Z'
  });
  assert.equal(summary.hit_rate, 0);
  const memory = s.read();
  assert.equal(core.rate(memory, 'fix_docs_index'), 1 / 4);

  const dry = core.run_cycle({ signals: { version: '1.2.3', timestamp: '2026-12-29T19:02:00Z', checks: [failing('docs_index', 'stale row')] }, memory, dryRun: true });
  assert.equal(dry.chosen.kind, 'record_observation', 'the blocked action is skipped and the keep-alive runs');
  assert.ok(dry.candidates.some((item) => item.kind === 'fix_docs_index'), 'the blocked action stays in the ranked list');
  assert.equal(dry.memory.blocked.length, 1);

  summary = core.learn(candidate, { ok: true, changed: true, detail: 'fixed' }, { ...s, timestamp: '2026-12-29T19:02:00Z' });
  assert.deepEqual(summary.blocked, [], 'a success clears the block');
  assert.equal(core.rate(s.read(), 'fix_docs_index'), 2 / 5, '1 win and 2 losses: 2 / 5');
  const again = core.run_cycle({ signals: { version: '1.2.3', checks: [failing('docs_index', 'stale row')] }, memory: s.read(), dryRun: true });
  assert.equal(again.chosen.kind, 'fix_docs_index', 'the action is available again');

  const other = { ...candidate, context: 'docs/PANEL.md' };
  core.learn(other, { ok: false, changed: false, detail: 'miss' }, { ...s, timestamp: '2026-12-29T19:03:00Z' });
  core.learn(other, { ok: false, changed: false, detail: 'miss' }, { ...s, timestamp: '2026-12-29T19:04:00Z' });
  assert.equal(core.summary(s.read()).blocked.length, 1, 'a different context blocks on its own');
});

test('memory persists across runs and history keeps the newest 200 records', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cw-agent-memory-'));
  const file = path.join(dir, 'memory.json');
  const options = {
    loadMemory: () => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null),
    saveMemory: (memory) => fs.writeFileSync(file, `${JSON.stringify(memory, null, 2)}\n`)
  };
  try {
    const candidate = { kind: 'refresh_checksums', context: 'SHA256SUMS.txt', score: 0.5375 };
    core.learn(candidate, { ok: true, changed: true, detail: 'refreshed' }, { ...options, timestamp: '2026-12-29T19:00:00Z' });
    const first = core.status(options);
    assert.equal(first.wins, 1);
    assert.equal(first.tries, 1);
    assert.equal(first.hit_rate, 1);
    assert.equal(first.per_kind.refresh_checksums.tries, 1);
    assert.equal(first.last.kind, 'refresh_checksums');
    assert.equal(first.valid, true);

    const reloaded = core.status({ loadMemory: options.loadMemory });
    assert.deepEqual(reloaded.per_kind, first.per_kind, 'a fresh load sees the same stats');
    assert.deepEqual(reloaded.last, first.last);

    for (let i = 0; i < 205; i += 1) {
      core.learn(candidate, { ok: i % 2 === 0, changed: true, detail: `run ${i}` }, { ...options, timestamp: `2026-12-29T20:${String(i % 60).padStart(2, '0')}:00Z` });
    }
    const memory = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(memory.history.length, 200, 'history is capped at 200');
    assert.equal(memory.history[199].detail, 'run 204');
    assert.equal(memory.history[0].detail, 'run 5');
    assert.equal(memory.stats.refresh_checksums.tries, 206);
    assert.equal(core.validateMemory(memory).ok, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('dry run writes nothing, changes no memory and still reports what would change', () => {
  const s = store();
  const writes = [];
  const executors = {
    fix_docs_index(candidate, options) {
      if (options.dryRun) return { ok: true, changed: true, detail: 'would update the docs test count' };
      writes.push('docs/research.md');
      return { ok: true, changed: true, detail: 'updated the docs test count' };
    }
  };
  const signals = { version: '1.2.3', checks: [failing('docs_index', 'stale row')] };
  const report = core.run_cycle({ signals, executors, dryRun: true, ...s });
  assert.equal(report.dry_run, true);
  assert.equal(report.chosen.kind, 'fix_docs_index');
  assert.equal(report.result.changed, true);
  assert.match(report.result.detail, /^would /);
  assert.equal(writes.length, 0, 'dry run calls no write');
  assert.equal(s.box.raw, null, 'dry run leaves the memory untouched');
  assert.equal(report.memory.tries, 0);
  assert.equal(report.report_line, 'agent: update the docs test count · hit rate 0% (0/0) · 0 blocked');

  const real = core.run_cycle({ signals, executors, ...s });
  assert.equal(writes.length, 1);
  assert.equal(real.result.changed, true);
  assert.equal(real.report_line, 'agent: update the docs test count · hit rate 100% (1/1) · 0 blocked');
  assert.equal(JSON.parse(s.box.raw).history.length, 1);
});

test('memory validation rejects broken files and a repair starts from a valid empty memory', () => {
  assert.equal(core.validateMemory(core.emptyMemory()).ok, true);
  assert.equal(core.validateMemory(null).ok, false);
  assert.equal(core.validateMemory({ version: 2, stats: {}, blocked: [], history: [] }).ok, false);
  assert.equal(core.validateMemory(memoryWith({}, [{ kind: 'a', context: 'b', failures: 1, since: 'x' }])).ok, false, 'a block needs two failures');
  assert.equal(core.validateMemory(memoryWith({}, [], [{ ts: 'x', kind: 'a', context: 'b', score: 1, ok: 'yes', detail: '' }])).ok, false);
  assert.equal(core.parseMemory('{oops').valid, false);
  assert.equal(core.parseMemory('').valid, true, 'a missing memory is a valid empty one');
  const parsed = core.parseMemory(memoryWith({ rebuild_bundle: { wins: 2, losses: 1, tries: 3, last: 'x' } }));
  assert.equal(parsed.valid, true);
  assert.equal(parsed.memory.stats.rebuild_bundle.wins, 2);
  assert.equal(core.parseMemory('{"version":1}').valid, false);

  const broken = core.observe({ version: '1.2.3', checks: [failing('memory_valid', 'memory is not valid JSON')] });
  const chosen = core.decide(broken, core.emptyMemory());
  assert.equal(chosen[0].kind, 'repair_memory');
  assert.equal(chosen[0].score, Math.round(0.84 * 0.625 * 10000) / 10000);
});

test('the browser helpers keep the same schema and the panel line reads repo memory first', () => {
  const fake = new Map();
  const localStorage = {
    getItem: (key) => (fake.has(key) ? fake.get(key) : null),
    setItem: (key, value) => { fake.set(key, String(value)); },
    removeItem: (key) => { fake.delete(key); }
  };
  const api = loadFragments(['10-config.js', 'agent.js'], CORE_EXPORT, { localStorage });

  let view = api.panelView();
  assert.equal(view.line, 'agent: nothing to do · hit rate 0% (0/0) · 0 blocked');
  assert.equal(view.meta, 'no runs yet');
  assert.equal(view.state, 'idle');

  const localMemory = memoryWith(
    { rebuild_bundle: { wins: 1, losses: 0, tries: 1, last: '2026-12-29T19:00:00Z' } },
    [],
    [{ ts: '2026-12-29T19:00:00Z', kind: 'rebuild_bundle', context: 'chess-wraith.user.js', score: 0.575, ok: true, detail: 'rebuilt' }]
  );
  localStorage.setItem(api.STORAGE_KEY, JSON.stringify(localMemory));
  view = api.panelView();
  assert.equal(view.line, 'agent: rebuild the userscript bundle · hit rate 100% (1/1) · 0 blocked');
  assert.equal(view.meta, 'local memory');
  assert.equal(view.state, 'ok');

  const repoMemory = memoryWith(
    {
      fix_docs_index: { wins: 3, losses: 1, tries: 4, last: '2026-12-29T19:00:00Z' },
      rebuild_bundle: { wins: 1, losses: 1, tries: 2, last: '2026-12-29T18:00:00Z' }
    },
    [{ kind: 'repair_memory', context: '.agent/memory.json', failures: 2, since: '2026-12-29T17:00:00Z' }],
    [{ ts: '2026-12-29T19:00:00Z', kind: 'fix_docs_index', context: 'docs/research.md', score: 0.4375, ok: true, detail: 'updated' }]
  );
  api.storeRepoMemory(repoMemory, '2026-12-29T19:30:00Z');
  view = api.panelView();
  assert.equal(view.line, 'agent: update the docs test count · hit rate 67% (4/6) · 1 blocked');
  assert.equal(view.meta, 'from main');
  assert.equal(view.state, 'warn');

  const signals = api.browserSignals();
  assert.equal(signals.version, VERSION);
  assert.ok(signals.checks.some((check) => check.name === 'memory_valid' && check.ok));
  const broken = api.browserSignals();
  localStorage.setItem(api.STORAGE_KEY, '{broken');
  const brokenSignals = api.browserSignals();
  assert.ok(brokenSignals.checks.some((check) => check.name === 'memory_valid' && !check.ok));
  assert.ok(broken && broken.checks.length >= 2);
  const repair = api.browserExecutors().repair_memory({ kind: 'repair_memory' }, {});
  assert.equal(repair.ok, true);
  assert.equal(api.panelView().meta, 'from main', 'the repo memory still wins for the panel');
});

test('the browser cycle syncs the repo memory, repairs broken memory and resets it', async () => {
  const fake = new Map();
  const localStorage = {
    getItem: (key) => (fake.has(key) ? fake.get(key) : null),
    setItem: (key, value) => { fake.set(key, String(value)); },
    removeItem: (key) => { fake.delete(key); }
  };
  const repoMemory = memoryWith(
    {
      fix_docs_index: { wins: 3, losses: 1, tries: 4, last: '2026-12-29T19:00:00Z' },
      rebuild_bundle: { wins: 1, losses: 1, tries: 2, last: '2026-12-29T18:00:00Z' }
    },
    [{ kind: 'repair_memory', context: '.agent/memory.json', failures: 2, since: '2026-12-29T17:00:00Z' }],
    [{ ts: '2026-12-29T19:00:00Z', kind: 'fix_docs_index', context: 'docs/research.md', score: 0.4375, ok: true, detail: 'updated' }]
  );
  const calls = [];
  const fetch = async (url) => {
    calls.push(String(url));
    if (String(url).includes('raw.githubusercontent.com')) {
      return { ok: true, status: 200, text: async () => JSON.stringify(repoMemory) };
    }
    return { ok: false, status: 404, text: async () => '' };
  };
  const api = loadFragments(['10-config.js', 'agent.js'], CORE_EXPORT, { localStorage, fetch, window: {} });

  const observed = api.observe();
  assert.equal(observed.version, VERSION);
  assert.ok(observed.checks.some((check) => check.name === 'memory_valid' && check.ok));

  const first = await api.browserCycle();
  assert.equal(first.chosen.kind, 'sync_repo_memory');
  assert.equal(first.result.ok, true);
  assert.equal(first.result.changed, true);
  assert.equal(first.memory.per_kind.sync_repo_memory.wins, 1);
  assert.equal(first.memory.blocked.length, 0);
  assert.equal(api.panelView().line, 'agent: update the docs test count · hit rate 67% (4/6) · 1 blocked');
  assert.equal(api.panelView().meta, 'from main');
  assert.equal(calls.length, 1);

  const second = await api.browserCycle();
  assert.equal(second.chosen.kind, 'sync_repo_memory');
  assert.equal(second.result.ok, true);
  assert.equal(second.result.changed, false, 'the same repo memory is not rewritten');

  const fallbackFetch = async (url) => {
    if (String(url).includes('cdn.jsdelivr.net')) {
      return { ok: true, status: 200, text: async () => JSON.stringify(repoMemory) };
    }
    throw new Error('offline');
  };
  const fallbackApi = loadFragments(['10-config.js', 'agent.js'], CORE_EXPORT, { localStorage, fetch: fallbackFetch, window: {} });
  const fallback = await fallbackApi.refreshRepoMemory();
  assert.equal(fallback.ok, true, 'the jsDelivr mirror is the second route');

  localStorage.setItem(api.STORAGE_KEY, '{broken');
  const repaired = await api.browserCycle();
  assert.equal(repaired.chosen.kind, 'repair_memory');
  assert.equal(repaired.result.ok, true);
  assert.equal(api.validateMemory(JSON.parse(localStorage.getItem(api.STORAGE_KEY))).ok, true);
  assert.ok([...fake.keys()].some((key) => key.startsWith(`${api.STORAGE_KEY}-archive-`)), 'the broken memory is archived');

  api.resetMemory({ timestamp: '2026-12-29T20:00:00Z' });
  assert.equal(api.status().tries, 0);
  assert.equal(api.status().report_line, 'agent: nothing to do · hit rate 0% (0/0) · 0 blocked');

  assert.equal(api.act({ kind: 'unknown_kind', context: 'x' }).ok, false, 'no executor is reported honestly');
  const asyncReport = await api.run_cycle({
    signals: { version: '1.2.3', checks: [failing('docs_index', 'stale')] },
    executors: { fix_docs_index: async () => ({ ok: true, changed: true, detail: 'async fixed' }) },
    dryRun: true
  });
  assert.equal(asyncReport.chosen.kind, 'fix_docs_index');
  assert.equal(asyncReport.result.ok, true);
  assert.equal(asyncReport.dry_run, true);
});

test('the built panel paints the agent line in Info and the bundle exposes window.ChessWraithAgent', async () => {
  const memory = memoryWith(
    {
      fix_docs_index: { wins: 3, losses: 1, tries: 4, last: '2026-12-29T19:00:00Z' },
      rebuild_bundle: { wins: 1, losses: 1, tries: 2, last: '2026-12-29T18:00:00Z' }
    },
    [{ kind: 'repair_memory', context: '.agent/memory.json', failures: 2, since: '2026-12-29T17:00:00Z' }],
    [{ ts: '2026-12-29T19:00:00Z', kind: 'fix_docs_index', context: 'docs/research.md', score: 0.4375, ok: true, detail: 'updated' }]
  );
  const seed = (storage) => {
    storage.setItem('chess-wraith-agent-repo-memory-v1', JSON.stringify(memory));
    storage.setItem('chess-wraith-agent-repo-memory-v1-at', '2026-12-29T19:30:00Z');
  };
  const { window, api, stop } = bootSource(ALL_FRAGMENTS.map(readSrc).join('\n'), { seed });
  try {
    assert.equal(typeof window.ChessWraithAgent, 'object', 'the core is exposed on window');
    assert.equal(typeof window.ChessWraithAgent.run_cycle, 'function');
    assert.equal(api.agent, window.ChessWraithAgent, 'the harness export carries the same object');
    api.panel.setMode('advanced', false);
    api.panel.setTab('info', false);
    api.refreshPanel();
    const line = api.panel.el.agentLine;
    const meta = api.panel.el.agentMeta;
    assert.equal(line.textContent, 'agent: update the docs test count · hit rate 67% (4/6) · 1 blocked');
    assert.equal(meta.textContent, 'from main');
    assert.equal(line.dataset.state, 'warn');
    assert.match(line.title, /Repo agent memory synced 2026-12-29T19:30:00Z/);

    api.panel.setTheme('paper', false);
    api.refreshPanel();
    assert.equal(api.panel.el.agentLine.textContent, 'agent: update the docs test count · hit rate 67% (4/6) · 1 blocked');
    assert.equal(api.panel.el.agentLine.closest('.card').classList.contains('agent-card'), true);

    api.panel.render(Object.assign({}, api.panel.lastView, { agent: { line: 'agent: refresh SHA256SUMS.txt · hit rate 50% (1/2) · 0 blocked', meta: 'local memory', state: 'ok', title: 'custom' } }));
    assert.equal(api.panel.el.agentLine.textContent, 'agent: refresh SHA256SUMS.txt · hit rate 50% (1/2) · 0 blocked');
    assert.equal(api.panel.el.agentMeta.textContent, 'local memory');
    assert.equal(api.panel.el.agentLine.dataset.state, 'ok');
  } finally {
    stop();
  }
  const css = read('src/80-panel-css.js');
  assert.match(css, /\.agent-line\{/);
  assert.match(css, /\.panel\[data-theme="paper"\] \.agent-line\{background:#f5f0e4/);
  const html = read('src/81-panel-html.js');
  assert.match(html, /data-el="agentLine"/);
  assert.match(html, /data-el="agentMeta"/);
});

function makeFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cw-agent-fixture-'));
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

test('the CLI runs a real cycle on the repo checks, writes .agent/memory.json and supports dry run, status and reset', () => {
  const root = makeFixture();
  try {
    const report = JSON.parse(cli(root, ['run', '--json']));
    assert.equal(report.observation.version, VERSION);
    const names = report.observation.checks.map((check) => check.name);
    for (const name of ['version_consistency', 'build_freshness', 'update_json', 'checksums', 'readme_release', 'english_copy', 'docs_index', 'memory_valid', 'tests_quick']) {
      assert.ok(names.includes(name), `missing check ${name}`);
    }
    assert.ok(report.observation.tests.total > 0, 'the quick test slice ran');
    assert.equal(report.observation.tests.failed, 0);
    assert.ok(report.observation.tests.command.includes('node --test'));
    assert.equal(report.observation.ci.last, 'unknown', 'offline keeps CI unknown');
    assert.equal(report.chosen.kind, 'record_observation', 'all checks pass, so the keep-alive records the health check');
    assert.equal(report.result.ok, true);
    assert.equal(report.report_line, 'agent: record the health check · hit rate 100% (1/1) · 0 blocked');
    const memoryPath = path.join(root, '.agent', 'memory.json');
    assert.ok(fs.existsSync(memoryPath), 'the real cycle writes .agent/memory.json');
    const memory = JSON.parse(fs.readFileSync(memoryPath, 'utf8'));
    assert.equal(memory.version, 1);
    assert.equal(memory.stats.record_observation.wins, 1);
    assert.equal(memory.stats.record_observation.tries, 1);
    assert.equal(memory.history.length, 1);
    assert.equal(memory.history[0].ok, true);
    assert.equal(core.validateMemory(memory).ok, true);
    assert.ok(fs.existsSync(path.join(root, '.agent', 'last-observation.json')));

    const before = fs.readFileSync(memoryPath, 'utf8');
    const dry = JSON.parse(cli(root, ['run', '--dry-run', '--json']));
    assert.equal(dry.dry_run, true);
    assert.equal(dry.chosen.kind, 'record_observation');
    assert.equal(dry.result.detail, 'would save the latest observation');
    assert.equal(fs.readFileSync(memoryPath, 'utf8'), before, 'dry run leaves memory byte for byte the same');

    const status = JSON.parse(cli(root, ['status', '--json']));
    assert.equal(status.valid, true);
    assert.equal(status.tries, 1);
    assert.equal(status.hit_rate, 1);
    assert.equal(status.per_kind.record_observation.wins, 1);
    assert.equal(status.last.kind, 'record_observation');
    assert.equal(status.report_line, 'agent: record the health check · hit rate 100% (1/1) · 0 blocked');
    assert.match(cli(root, ['status']), /hit rate 100% \(1\/1\)/);

    const reset = JSON.parse(cli(root, ['reset-memory', '--json']));
    assert.equal(reset.ok, true);
    assert.match(reset.archived, /^\.agent\/memory\.archive-.+\.json$/);
    assert.ok(fs.existsSync(path.join(root, reset.archived)), 'reset archives the old memory');
    const fresh = JSON.parse(fs.readFileSync(memoryPath, 'utf8'));
    assert.deepEqual(fresh, core.emptyMemory());
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the CLI repairs stale update.json, stale docs count, broken memory and mismatched version markers for real', () => {
  const root = makeFixture();
  try {
    const updatePath = path.join(root, 'update.json');
    const manifest = JSON.parse(fs.readFileSync(updatePath, 'utf8'));
    manifest.size = 1;
    fs.writeFileSync(updatePath, `${JSON.stringify(manifest, null, 2)}\n`);
    const fixed = JSON.parse(cli(root, ['run', '--json']));
    assert.equal(fixed.chosen.kind, 'refresh_update_manifest');
    assert.equal(fixed.result.ok, true);
    assert.equal(fixed.result.changed, true);
    const repaired = JSON.parse(fs.readFileSync(updatePath, 'utf8'));
    assert.equal(repaired.size, fs.statSync(path.join(root, 'chess-wraith.user.js')).size);

    const researchPath = path.join(root, 'docs', 'research.md');
    const research = fs.readFileSync(researchPath, 'utf8');
    fs.writeFileSync(researchPath, research.replace(/^\| Tests \| \d+ files \| \d+ tests in \d+ files.*$/m, '| Tests | 1 files | 1 tests in 1 files |'));
    const memoryPath = path.join(root, '.agent', 'memory.json');
    fs.writeFileSync(memoryPath, '{broken');
    const repair = JSON.parse(cli(root, ['run', '--json']));
    assert.equal(repair.chosen.kind, 'repair_memory');
    assert.equal(repair.result.ok, true);
    assert.equal(core.validateMemory(JSON.parse(fs.readFileSync(memoryPath, 'utf8'))).ok, true);
    const archived = fs.readdirSync(path.join(root, '.agent')).filter((name) => name.startsWith('memory.archive-'));
    assert.equal(archived.length, 1, 'the broken memory is archived, not lost');

    const docs = JSON.parse(cli(root, ['run', '--json']));
    assert.equal(docs.chosen.kind, 'fix_docs_index');
    assert.equal(docs.result.ok, true);
    assert.ok(fs.readFileSync(researchPath, 'utf8').includes('| Tests |'), 'the docs row is back');
    const row = (fs.readFileSync(researchPath, 'utf8').match(/^\| Tests \|.*$/m) || [''])[0];
    assert.ok(!row.includes('1 files | 1 tests'), 'the stale row was replaced');

    const headerPath = path.join(root, 'src', '00-header.js');
    fs.writeFileSync(headerPath, fs.readFileSync(headerPath, 'utf8').replace(/^\/\/ @version\s+\S+/m, '// @version      0.0.1'));
    const aligned = JSON.parse(cli(root, ['run', '--json']));
    assert.equal(aligned.chosen.kind, 'sync_version_markers');
    assert.equal(aligned.result.ok, true);
    const after = JSON.parse(cli(root, ['run', '--dry-run', '--json']));
    const versionCheck = after.observation.checks.find((check) => check.name === 'version_consistency');
    assert.equal(versionCheck.ok, true, versionCheck.detail);
    assert.ok(fs.readFileSync(path.join(root, 'chess-wraith.user.js'), 'utf8').includes(`@version      ${VERSION}`));
    assert.ok(fs.readFileSync(headerPath, 'utf8').includes(`@version      ${VERSION}`));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the real repo passes the agent checks in a dry run and the docs, README and memory agree', () => {
  const report = JSON.parse(cli(ROOT, ['run', '--dry-run', '--json']));
  const failingChecks = report.observation.checks.filter((check) => !check.ok);
  assert.deepEqual(failingChecks, [], `failing checks: ${failingChecks.map((check) => `${check.name}: ${check.detail}`).join('; ')}`);
  assert.equal(report.observation.version, VERSION);
  assert.equal(report.chosen.kind, 'record_observation');
  assert.equal(report.dry_run, true);

  const readme = read('README.md');
  assert.ok(readme.includes('## Repo agent'), 'README has the Repo agent section');
  assert.ok(readme.includes('node tools/agent-cli.mjs run'), 'README names the run command');
  assert.ok(readme.includes('node tools/agent-cli.mjs status'), 'README names the status command');
  assert.ok(readme.includes('node tools/agent-cli.mjs reset-memory'), 'README names reset-memory');
  assert.ok(readme.includes('.agent/memory.json'), 'README names the memory file');
  assert.ok(readme.includes('agent: <last decision> · hit rate NN% (wins/tries) · N blocked'), 'README shows the report line format');
  for (const token of ['OBSERVE', 'DECIDE', 'ACT', 'LEARN']) {
    assert.ok(readme.includes(`**${token}**`), `README names ${token}`);
  }
  const panel = read('src/81-panel-html.js');
  assert.ok(panel.includes('data-el="agentLine"'));
  assert.ok(panel.includes('data-el="agentMeta"'));
  assert.ok(panel.includes('Repo agent'));
  const bundle = read('chess-wraith.user.js');
  assert.ok(bundle.includes('window.ChessWraithAgent = ChessWraithAgent'));
  assert.ok(bundle.includes('data-el="agentLine"'));
  assert.ok(bundle.includes('function run_cycle('));
  assert.ok(fs.existsSync(path.join(ROOT, 'docs', 'research', 'round-1.157.0.md')));
  assert.ok(read('docs/research.md').includes('## Repo agent'));
  assert.ok(read('CHANGELOG.md').includes(`## ${VERSION} `));
  const memory = JSON.parse(read('.agent/memory.json'));
  assert.equal(core.validateMemory(memory).ok, true, 'the committed memory is valid');
  assert.ok(memory.history.length >= 1, 'the committed memory has real history');
  const researchRow = (read('docs/research.md').match(/^\| Tests \|.*$/m) || [''])[0];
  assert.ok(researchRow.includes('| Tests |'), 'docs/research.md carries the test count row');
});
