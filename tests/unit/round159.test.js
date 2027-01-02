// Round 159: the repo agent learns better. This round adds context-aware
// rates, a recency blend that reacts faster, a failure streak that resets on
// success, a cooldown before a blocked action is retried (with a score
// penalty), exploration of the next open action when the top one is blocked,
// per-kind confidence in status, a new real action (write the round note) and
// a quick test cache that makes a repeated observation faster.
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
  rate: agentRate, effectiveRate: agentEffectiveRate, confidence: agentConfidence,
  blockState: agentBlockState, emptyMemory: agentEmptyMemory, summary: agentSummary,
  validateMemory: agentValidateMemory, parseMemory: agentParseMemory,
  reportLine: agentReportLine, resetMemory: agentResetMemory,
  panelView: agentPanelView, repoMemory: agentRepoMemory,
  storeRepoMemory: agentStoreRepoMemory, browserSignals: agentBrowserSignals,
  browserExecutors: agentBrowserExecutors, browserCycle: agentBrowserCycle,
  refreshRepoMemory: agentRefreshRepoMemory,
  KIND_TITLES: AGENT_KIND_TITLES, STORAGE_KEY: AGENT_STORAGE_KEY,
  REPO_STORAGE_KEY: AGENT_REPO_STORAGE_KEY, MEMORY_PATH: AGENT_MEMORY_PATH,
  HISTORY_CAP: AGENT_HISTORY_CAP, BLOCK_AT: AGENT_BLOCK_AT,
  COOLDOWN_MS: AGENT_COOLDOWN_MS, RECENT_WINDOW: AGENT_RECENT_WINDOW,
  RETRY_PENALTY: AGENT_RETRY_PENALTY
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

test('context-aware rates lift the proven context and leave other contexts alone', () => {
  const memory = memoryWith({
    fix_docs_index: {
      wins: 2,
      losses: 2,
      tries: 4,
      last: '2026-12-29T19:00:00Z',
      streak: 0,
      recent: [true, false, true, false],
      contexts: {
        'docs/research.md': { wins: 4, losses: 0, tries: 4, last: '2026-12-29T19:00:00Z', streak: 0 },
        'docs/PANEL.md': { wins: 0, losses: 4, tries: 4, last: '2026-12-29T19:00:00Z', streak: 4 }
      }
    }
  });
  assert.equal(core.rate(memory, 'fix_docs_index'), 0.5, 'the Laplace kind rate stays the same');
  assert.equal(core.effectiveRate(memory, 'fix_docs_index', 'docs/research.md'), 5 / 6, 'a proven context reaches its own rate');
  assert.equal(core.effectiveRate(memory, 'fix_docs_index', 'docs/PANEL.md'), 1 / 6, 'a failing context drags its own rate down');
  assert.equal(core.effectiveRate(memory, 'fix_docs_index', 'docs/OTHER.md'), 0.5, 'an unknown context keeps the kind rate');

  const observation = core.observe({ version: '1.2.3', timestamp: '2026-12-29T19:30:00Z', checks: [failing('docs_index', 'stale row')] });
  const good = core.decide(observation, memory).find((item) => item.kind === 'fix_docs_index');
  assert.equal(good.score, round4(0.7 * (0.25 + 0.75 * (5 / 6))), 'the score uses the context rate');
  assert.equal(good.score, 0.6125);

  const bad = memoryWith({
    fix_docs_index: {
      wins: 2,
      losses: 2,
      tries: 4,
      last: '2026-12-29T19:00:00Z',
      streak: 0,
      recent: [true, false, true, false],
      contexts: {
        'docs/research.md': { wins: 0, losses: 4, tries: 4, last: '2026-12-29T19:00:00Z', streak: 4 }
      }
    }
  });
  const weak = core.decide(observation, bad).find((item) => item.kind === 'fix_docs_index');
  assert.equal(weak.score, 0.2625, 'the same action scores lower in a context that keeps failing');

  const partial = memoryWith({
    fix_docs_index: {
      wins: 0,
      losses: 0,
      tries: 0,
      last: '2026-12-29T19:00:00Z',
      contexts: { 'docs/research.md': { wins: 2, losses: 0, tries: 2, last: '2026-12-29T19:00:00Z', streak: 0 } }
    }
  });
  assert.equal(core.effectiveRate(partial, 'fix_docs_index', 'docs/research.md'), 0.625, 'two context tries carry half the weight');
});

test('the recency blend reacts faster than the all-time Laplace rate', () => {
  const plain = memoryWith({
    refresh_checksums: { wins: 6, losses: 0, tries: 6, last: '2026-12-29T18:00:00Z' }
  });
  const recent = memoryWith({
    refresh_checksums: {
      wins: 6,
      losses: 0,
      tries: 6,
      last: '2026-12-29T19:00:00Z',
      streak: 0,
      recent: [false, false, false, false, true, true]
    }
  });
  assert.equal(core.rate(plain, 'refresh_checksums'), 7 / 8);
  assert.equal(core.rate(recent, 'refresh_checksums'), 7 / 8, 'the all-time rate ignores order');
  assert.equal(core.effectiveRate(recent, 'refresh_checksums', 'SHA256SUMS.txt'), 0.625, 'four recent losses pull the rate down fast');

  const observation = core.observe({ version: '1.2.3', timestamp: '2026-12-29T19:30:00Z', checks: [failing('checksums', 'sums stale')] });
  const steady = core.decide(observation, plain).find((item) => item.kind === 'refresh_checksums');
  const shaky = core.decide(observation, recent).find((item) => item.kind === 'refresh_checksums');
  assert.equal(steady.score, 0.7794);
  assert.equal(shaky.score, 0.6181);
  assert.ok(shaky.score < steady.score, 'the recent slide lowers the score');

  const s = store();
  const candidate = { kind: 'refresh_checksums', context: 'SHA256SUMS.txt', score: 0.6 };
  const outcomes = [true, true, true, true, true, false, false, false, true, false];
  outcomes.forEach((ok, index) => {
    core.learn(candidate, { ok, changed: true, detail: `run ${index}` }, { ...s, timestamp: `2026-12-29T20:${String(index).padStart(2, '0')}:00Z` });
  });
  const memory = s.read();
  assert.equal(memory.stats.refresh_checksums.recent.length, core.RECENT_WINDOW, 'the recent window is capped at 8');
  assert.deepEqual(memory.stats.refresh_checksums.recent, outcomes.slice(-8));
  assert.equal(memory.stats.refresh_checksums.streak, 1, 'one failure in a row after a win');
  assert.equal(memory.stats.refresh_checksums.contexts['SHA256SUMS.txt'].tries, 10);
  assert.equal(memory.stats.refresh_checksums.contexts['SHA256SUMS.txt'].streak, 1);
  assert.equal(core.validateMemory(memory).ok, true);
});

test('the failure streak resets on success and status shows confidence per kind', () => {
  const s = store();
  const candidate = { kind: 'fix_docs_index', context: 'docs/research.md', score: 0.4375 };
  const miss = (ts) => core.learn(candidate, { ok: false, changed: false, detail: 'stale row' }, { ...s, timestamp: ts });
  miss('2026-12-29T19:00:00Z');
  miss('2026-12-29T19:01:00Z');
  const three = miss('2026-12-29T19:02:00Z');
  assert.equal(three.per_kind.fix_docs_index.streak, 3, 'the streak counts consecutive failures');
  assert.equal(three.per_kind.fix_docs_index.confidence, 0.429, 'three tries: 3 / 7');
  assert.equal(three.confidence, 0.429);
  assert.equal(s.read().stats.fix_docs_index.contexts['docs/research.md'].streak, 3);
  assert.equal(three.blocked.length, 1);

  const win = core.learn(candidate, { ok: true, changed: true, detail: 'updated' }, { ...s, timestamp: '2026-12-29T19:03:00Z' });
  assert.equal(win.per_kind.fix_docs_index.streak, 0, 'a success resets the streak');
  assert.equal(win.per_kind.fix_docs_index.confidence, 0.5, 'four tries: 4 / 8');
  assert.equal(s.read().stats.fix_docs_index.contexts['docs/research.md'].streak, 0);
  assert.deepEqual(win.blocked, [], 'a success clears the block');
  assert.equal(win.per_kind.fix_docs_index.rate, 0.333, 'Laplace rate: 2 / 6');

  assert.equal(core.confidence(0), 0);
  assert.equal(core.confidence(1), 0.2);
  assert.equal(core.confidence(4), 0.5);
  assert.equal(core.confidence(8), 8 / 12);
});

test('a cooldown holds a blocked action back and then lets it retry with a penalty', () => {
  assert.equal(core.COOLDOWN_MS, 6 * 60 * 60 * 1000);
  assert.equal(core.RETRY_PENALTY, 0.6);
  const s = store();
  const candidate = { id: 'fix_docs_index::docs/research.md', kind: 'fix_docs_index', context: 'docs/research.md', title: 'update the docs test count', base: 0.7, score: 0.4375 };
  core.learn(candidate, { ok: false, changed: false, detail: 'first miss' }, { ...s, timestamp: '2026-12-29T19:00:00Z' });
  core.learn(candidate, { ok: false, changed: false, detail: 'second miss' }, { ...s, timestamp: '2026-12-29T19:01:00Z' });
  const blocked = s.read();
  assert.deepEqual(core.blockState(blocked, 'fix_docs_index', 'docs/research.md', '2026-12-29T19:02:00Z'), {
    blocked: true, retry: false, since: '2026-12-29T19:00:00Z'
  });
  assert.equal(core.blockState(blocked, 'fix_docs_index', 'docs/research.md', '2026-12-30T00:59:59Z').blocked, true, 'one second before the cooldown ends');
  assert.deepEqual(core.blockState(blocked, 'fix_docs_index', 'docs/research.md', '2026-12-30T01:00:00Z'), {
    blocked: false, retry: true, since: '2026-12-29T19:00:00Z'
  });

  const early = core.decide(core.observe({ version: '1.2.3', timestamp: '2026-12-29T19:02:00Z', checks: [failing('docs_index', 'stale row')] }), blocked);
  const held = early.find((item) => item.kind === 'fix_docs_index');
  assert.equal(held.score, 0.3063, 'inside the cooldown the score is not penalised');
  const dryEarly = core.run_cycle({ signals: { version: '1.2.3', timestamp: '2026-12-29T19:02:00Z', checks: [failing('docs_index', 'stale row')] }, memory: blocked, dryRun: true });
  assert.equal(dryEarly.chosen.kind, 'record_observation', 'the blocked action is skipped inside the cooldown');
  assert.deepEqual(dryEarly.skipped, ['fix_docs_index::docs/research.md']);
  assert.equal(dryEarly.explored, true);
  assert.equal(dryEarly.report_line, 'agent: record the health check · hit rate 0% (0/2) · 1 blocked');

  const late = core.decide(core.observe({ version: '1.2.3', timestamp: '2026-12-30T01:05:00Z', checks: [failing('docs_index', 'stale row')] }), blocked);
  const probe = late.find((item) => item.kind === 'fix_docs_index');
  assert.equal(probe.score, 0.1843, 'the retry probe carries the 0.6 penalty and the time-aware recent rate');
  assert.match(probe.reason, /\(retry after cooldown\)$/);

  const executors = { fix_docs_index: (item, options) => (options.dryRun ? { ok: true, changed: true, detail: 'would update the docs test count' } : { ok: false, changed: false, detail: 'still stale' }) };
  const dryLate = core.run_cycle({ signals: { version: '1.2.3', timestamp: '2026-12-30T01:05:00Z', checks: [failing('docs_index', 'stale row')] }, memory: blocked, dryRun: true, executors });
  assert.equal(dryLate.chosen.kind, 'fix_docs_index', 'after the cooldown the action is tried again');
  assert.deepEqual(dryLate.skipped, []);

  const failedRetry = core.run_cycle({ signals: { version: '1.2.3', timestamp: '2026-12-30T01:05:00Z', checks: [failing('docs_index', 'stale row')] }, memory: blocked, executors, ...s });
  assert.equal(failedRetry.result.ok, false);
  const afterFail = s.read();
  assert.deepEqual(afterFail.blocked[0], { kind: 'fix_docs_index', context: 'docs/research.md', failures: 3, since: '2026-12-30T01:05:00Z' });
  assert.equal(core.blockState(afterFail, 'fix_docs_index', 'docs/research.md', '2026-12-30T01:06:00Z').blocked, true, 'a failed retry restarts the cooldown');
  assert.equal(core.blockState(afterFail, 'fix_docs_index', 'docs/research.md', '2026-12-30T07:05:00Z').blocked, true, 'the third failure doubles the cooldown to 12 hours');
  assert.equal(core.blockState(afterFail, 'fix_docs_index', 'docs/research.md', '2026-12-30T13:05:00Z').retry, true);
  assert.equal(afterFail.stats.fix_docs_index.streak, 3);

  const fixed = core.run_cycle({
    signals: { version: '1.2.3', timestamp: '2026-12-30T13:05:00Z', checks: [failing('docs_index', 'stale row')] },
    memory: afterFail,
    executors: { fix_docs_index: () => ({ ok: true, changed: true, detail: 'updated the docs test count' }) },
    ...s
  });
  assert.equal(fixed.chosen.kind, 'fix_docs_index');
  assert.equal(fixed.result.ok, true);
  assert.deepEqual(s.read().blocked, [], 'a successful retry clears the block');
  assert.equal(s.read().stats.fix_docs_index.streak, 0);
});

test('exploring a lower-ranked action when the top one is blocked', () => {
  const fresh = core.decide(core.observe({
    version: '1.2.3',
    timestamp: '2026-12-29T19:02:00Z',
    checks: [failing('version_consistency', 'markers disagree'), failing('docs_index', 'stale row')]
  }), core.emptyMemory());
  assert.deepEqual(fresh.map((item) => item.kind), ['sync_version_markers', 'fix_docs_index', 'record_observation']);

  const memory = memoryWith({
    sync_version_markers: {
      wins: 10,
      losses: 2,
      tries: 12,
      last: '2026-12-29T18:00:00Z',
      streak: 2,
      recent: [true, true, true, true, true, true, false, false],
      contexts: { 'package.json': { wins: 10, losses: 2, tries: 12, last: '2026-12-29T18:00:00Z', streak: 2 } }
    }
  }, [{ kind: 'sync_version_markers', context: 'package.json', failures: 2, since: '2026-12-29T19:00:00Z' }]);
  const observation = core.observe({
    version: '1.2.3',
    timestamp: '2026-12-29T19:02:00Z',
    checks: [failing('version_consistency', 'markers disagree'), failing('docs_index', 'stale row')]
  });
  const ranked = core.decide(observation, memory);
  assert.equal(ranked[0].kind, 'sync_version_markers', 'the blocked action still has the top raw score');
  assert.equal(ranked[0].score, round4(0.96 * (0.25 + 0.75 * core.effectiveRate(memory, 'sync_version_markers', 'package.json'))));
  assert.ok(ranked[0].score > ranked[1].score);

  const report = core.run_cycle({ signals: observation, memory, dryRun: true });
  assert.equal(report.chosen.kind, 'fix_docs_index', 'the next open action runs instead of sitting idle');
  assert.deepEqual(report.skipped, ['sync_version_markers::package.json']);
  assert.equal(report.explored, true);
  assert.equal(report.candidates[0].kind, 'sync_version_markers', 'the blocked action stays visible in the ranked list');

  const none = core.run_cycle({ signals: observation, memory: core.emptyMemory(), dryRun: true });
  assert.equal(none.chosen.kind, 'sync_version_markers');
  assert.deepEqual(none.skipped, []);
  assert.equal(none.explored, false);
});

test('the new real action write_docs_note creates a missing round note and is idempotent', () => {
  const observation = core.observe({
    version: '1.2.3',
    timestamp: '2026-12-29T19:30:00Z',
    checks: [failing('docs_note', 'docs/research/round-1.2.3.md is missing')]
  });
  const candidate = core.decide(observation, core.emptyMemory()).find((item) => item.kind === 'write_docs_note');
  assert.ok(candidate, 'a missing round note becomes a candidate');
  assert.equal(candidate.context, 'docs/research');
  assert.equal(candidate.title, 'write the round note');
  assert.equal(candidate.base, 0.68);
  assert.equal(candidate.score, 0.425);
  assert.equal(candidate.expected, 'the round note docs/research/round-<version>.md exists');

  const root = makeFixture();
  try {
    const relative = path.join('docs', 'research', `round-${VERSION}.md`);
    fs.rmSync(path.join(root, relative));
    const dry = JSON.parse(cli(root, ['run', '--dry-run', '--json']));
    const noteCheck = dry.observation.checks.find((check) => check.name === 'docs_note');
    assert.equal(noteCheck.ok, false);
    assert.equal(dry.chosen.kind, 'write_docs_note');
    assert.equal(dry.result.changed, true);
    assert.equal(dry.result.detail, `would create docs/research/round-${VERSION}.md`);
    assert.equal(fs.existsSync(path.join(root, relative)), false, 'dry run writes no note');
    assert.equal(fs.existsSync(path.join(root, '.agent', 'test-cache.json')), false, 'dry run writes no cache');

    const real = JSON.parse(cli(root, ['run', '--json']));
    assert.equal(real.chosen.kind, 'write_docs_note');
    assert.equal(real.result.ok, true);
    assert.equal(real.result.changed, true);
    assert.equal(real.result.detail, `created docs/research/round-${VERSION}.md`);
    const note = fs.readFileSync(path.join(root, relative), 'utf8');
    assert.ok(note.includes(`# Round ${VERSION} research`), 'the note has a simple title');
    assert.match(note, /Added by the repo agent because the round note for /);
    const memory = JSON.parse(fs.readFileSync(path.join(root, '.agent', 'memory.json'), 'utf8'));
    assert.equal(memory.stats.write_docs_note.wins, 1);
    assert.equal(memory.stats.write_docs_note.tries, 1);

    const after = JSON.parse(cli(root, ['run', '--json']));
    assert.equal(after.observation.checks.find((check) => check.name === 'docs_note').ok, true);
    assert.equal(after.chosen.kind, 'record_observation', 'the note check passes on the next run');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('memory validation accepts the new learning fields and rejects inconsistent counts', () => {
  const good = memoryWith({
    fix_docs_index: {
      wins: 1,
      losses: 1,
      tries: 2,
      last: '2026-12-29T19:00:00Z',
      streak: 1,
      recent: [true, false],
      contexts: {
        'docs/research.md': { wins: 1, losses: 1, tries: 2, last: '2026-12-29T19:00:00Z', streak: 1 }
      }
    }
  });
  assert.equal(core.validateMemory(good).ok, true);
  assert.equal(core.parseMemory(JSON.stringify(good)).valid, true);

  const mismatch = memoryWith({ rebuild_bundle: { wins: 2, losses: 0, tries: 1, last: 'x' } });
  assert.equal(core.validateMemory(mismatch).ok, false, 'tries must equal wins + losses');
  const badRecent = memoryWith({ rebuild_bundle: { wins: 1, losses: 0, tries: 1, last: 'x', recent: [1] } });
  assert.equal(core.validateMemory(badRecent).ok, false, 'recent holds booleans');
  const longRecent = memoryWith({ rebuild_bundle: { wins: 1, losses: 0, tries: 1, last: 'x', recent: Array(core.RECENT_WINDOW + 1).fill(true) } });
  assert.equal(core.validateMemory(longRecent).ok, false, 'recent is capped');
  const badStreak = memoryWith({ rebuild_bundle: { wins: 1, losses: 0, tries: 1, last: 'x', streak: -1 } });
  assert.equal(core.validateMemory(badStreak).ok, false);
  const badContexts = memoryWith({ rebuild_bundle: { wins: 1, losses: 0, tries: 1, last: 'x', contexts: [] } });
  assert.equal(core.validateMemory(badContexts).ok, false);
  const badContextTries = memoryWith({
    rebuild_bundle: {
      wins: 1,
      losses: 0,
      tries: 1,
      last: 'x',
      contexts: { 'chess-wraith.user.js': { wins: 1, losses: 0, tries: 2, last: 'x' } }
    }
  });
  assert.equal(core.validateMemory(badContextTries).ok, false);
  const badContextStreak = memoryWith({
    rebuild_bundle: {
      wins: 1,
      losses: 0,
      tries: 1,
      last: 'x',
      contexts: { 'chess-wraith.user.js': { wins: 1, losses: 0, tries: 1, last: 'x', streak: -2 } }
    }
  });
  assert.equal(core.validateMemory(badContextStreak).ok, false);
});

test('the CLI status shows per-kind confidence, effective rate, streak and the cooldown retry time', () => {
  const root = makeFixture();
  try {
    const memory = memoryWith(
      {
        refresh_checksums: {
          wins: 3,
          losses: 1,
          tries: 4,
          last: '2026-12-29T19:00:00Z',
          streak: 0,
          recent: [true, true, false, true],
          contexts: { 'SHA256SUMS.txt': { wins: 3, losses: 1, tries: 4, last: '2026-12-29T19:00:00Z', streak: 0 } }
        }
      },
      [{ kind: 'rebuild_bundle', context: 'chess-wraith.user.js', failures: 2, since: '2026-12-29T19:00:00Z' }],
      [{ ts: '2026-12-29T19:00:00Z', kind: 'refresh_checksums', context: 'SHA256SUMS.txt', score: 0.5, ok: true, detail: 'refreshed' }]
    );
    fs.mkdirSync(path.join(root, '.agent'), { recursive: true });
    fs.writeFileSync(path.join(root, '.agent', 'memory.json'), `${JSON.stringify(memory, null, 2)}\n`);
    const json = JSON.parse(cli(root, ['status', '--json']));
    assert.equal(json.valid, true);
    assert.equal(json.confidence, 0.5, 'four tries: 4 / 8');
    assert.equal(json.per_kind.refresh_checksums.confidence, 0.5);
    assert.equal(json.per_kind.refresh_checksums.effective_rate, 0.667);
    assert.equal(json.per_kind.refresh_checksums.streak, 0);
    assert.equal(json.cooldown_ms, core.COOLDOWN_MS);
    const text = cli(root, ['status']);
    assert.match(text, /confidence 50%/);
    assert.match(text, /refresh_checksums: 3W 1L · tries 4 · rate 67% · effective 67% · confidence 50% · streak 0/);
    assert.match(text, /blocked: rebuild_bundle \(chess-wraith\.user\.js\) after 2 failures since 2026-12-29T19:00:00Z · retry after 2026-12-30T01:00:00\.000Z/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the quick test cache makes a repeated observation faster and invalidates on change', () => {
  const root = makeFixture();
  try {
    const cachePath = path.join(root, '.agent', 'test-cache.json');
    const firstDry = JSON.parse(cli(root, ['run', '--dry-run', '--json']));
    assert.equal(firstDry.observation.tests.total, 10);
    assert.equal(firstDry.observation.tests.passed, 10);
    assert.ok(!firstDry.observation.checks.find((check) => check.name === 'tests_quick').detail.includes('(cached)'));
    assert.equal(fs.existsSync(cachePath), false, 'a dry run never writes the cache');

    const first = JSON.parse(cli(root, ['run', '--json']));
    assert.ok(fs.existsSync(cachePath), 'a real run writes the cache');
    assert.ok(!first.observation.checks.find((check) => check.name === 'tests_quick').detail.includes('(cached)'));
    assert.equal(first.chosen.kind, 'record_observation');

    const second = JSON.parse(cli(root, ['run', '--json']));
    const quick = second.observation.checks.find((check) => check.name === 'tests_quick');
    assert.equal(quick.ok, true);
    assert.equal(quick.detail, '10/10 quick tests passed (cached)');
    assert.equal(second.observation.tests.total, 10);
    assert.equal(second.observation.tests.command, first.observation.tests.command);
    assert.equal(second.chosen.kind, 'record_observation');

    const noCache = JSON.parse(cli(root, ['run', '--dry-run', '--json', '--no-cache']));
    assert.ok(!noCache.observation.checks.find((check) => check.name === 'tests_quick').detail.includes('(cached)'));

    fs.appendFileSync(path.join(root, 'tools', 'build.js'), '\n// cache probe\n');
    const changed = JSON.parse(cli(root, ['run', '--dry-run', '--json']));
    const afterEdit = changed.observation.checks.find((check) => check.name === 'tests_quick');
    assert.equal(afterEdit.ok, true);
    assert.ok(!afterEdit.detail.includes('(cached)'), 'a changed input invalidates the cache');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the panel line keeps the shared format with the richer memory', () => {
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
  assert.equal(view.blocked, 1);
  assert.equal(api.summary(memory).confidence, 0.5);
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
  for (const word of ['context-aware', 'recency', 'cooldown', 'confidence', 'write the round note', 'round159.test.js']) {
    assert.ok(readme.includes(word), `README Repo agent section should mention ${word}`);
  }
  assert.ok(fs.existsSync(path.join(ROOT, 'docs', 'research', `round-${VERSION}.md`)));
  const researchRow = (read('docs/research.md').match(/^\| Tests \|.*$/m) || [''])[0];
  const files = fs.readdirSync(path.join(ROOT, 'tests', 'unit')).filter((name) => name.endsWith('.test.js'));
  const tests = files.reduce((total, name) => total + (fs.readFileSync(path.join(ROOT, 'tests', 'unit', name), 'utf8').match(/^test\(/gm) || []).length, 0);
  assert.ok(researchRow.includes(`| Tests | ${files.length} files | ${tests} tests in ${files.length} files`), 'docs/research.md carries the current test count');
});

function makeFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cw-agent-r159-'));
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
