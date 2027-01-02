// Round 163: the repo agent fills an empty changelog section with a real
// bullet (changelog_notes -> write_changelog_note), the round note check now
// also fails when the note does not name the current version and
// write_docs_note adds an honest version line, and a kind tried in one
// context gets a small exploration bonus in a new context.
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

function memoryWith(stats, blocked = [], history = []) {
  return { version: 1, stats, blocked, history };
}

const failing = (name, detail = 'stale') => ({ name, ok: false, detail });
const round4 = (value) => Math.round(value * 10000) / 10000;

function emptyChangelogSection(root) {
  const file = path.join(root, 'CHANGELOG.md');
  const lines = fs.readFileSync(file, 'utf8').replace(/\r\n?/g, '\n').split('\n');
  const start = lines.findIndex((line) => line.startsWith(`## ${VERSION} `));
  let end = start + 1;
  while (end < lines.length && !/^## /.test(lines[end])) end += 1;
  const next = [...lines.slice(0, start + 1), '', ...lines.slice(end)].join('\n');
  fs.writeFileSync(file, next);
}

test('the changelog_notes check fails on an empty version section and write_changelog_note fills it', () => {
  const root = makeFixture();
  try {
    emptyChangelogSection(root);
    const dry = JSON.parse(cli(root, ['run', '--dry-run', '--json']));
    const noteCheck = dry.observation.checks.find((check) => check.name === 'changelog_notes');
    assert.equal(noteCheck.ok, false);
    assert.equal(noteCheck.detail, `CHANGELOG.md ${VERSION} section has no bullets`);
    assert.equal(dry.chosen.kind, 'write_changelog_note');
    assert.equal(dry.chosen.context, 'CHANGELOG.md');
    assert.equal(dry.chosen.base, 0.81);
    assert.equal(dry.result.changed, true);
    assert.equal(dry.result.detail, `would add a changelog note for ${VERSION}`);
    assert.ok(!fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8').includes('Repo agent: added this changelog note'), 'a dry run writes nothing');

    const real = JSON.parse(cli(root, ['run', '--json']));
    assert.equal(real.chosen.kind, 'write_changelog_note');
    assert.equal(real.result.ok, true);
    assert.equal(real.result.changed, true);
    assert.equal(real.result.detail, `added a changelog note for ${VERSION}`);
    const changelog = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
    const lines = changelog.split('\n');
    const heading = lines.findIndex((line) => line.startsWith(`## ${VERSION} `));
    assert.ok(heading >= 0);
    assert.equal(lines[heading + 1], '', 'the heading keeps a blank line after it');
    assert.equal(lines[heading + 2], `- Repo agent: added this changelog note because the ${VERSION} section had no bullets.`);
    assert.ok(changelog.includes('## 1.161.0 '), 'older sections stay in place');
    const memory = JSON.parse(fs.readFileSync(path.join(root, '.agent', 'memory.json'), 'utf8'));
    assert.equal(memory.stats.write_changelog_note.wins, 1);
    assert.equal(memory.stats.write_changelog_note.tries, 1);

    const after = JSON.parse(cli(root, ['run', '--dry-run', '--json']));
    const afterCheck = after.observation.checks.find((check) => check.name === 'changelog_notes');
    assert.equal(afterCheck.ok, true);
    assert.equal(afterCheck.detail, `CHANGELOG.md ${VERSION} section has 1 bullet(s)`);
    assert.equal(after.chosen.kind, 'sync_readme_release', 'the stale README block is the next open fix');
    const afterMemory = JSON.parse(fs.readFileSync(path.join(root, '.agent', 'memory.json'), 'utf8'));
    assert.equal(afterMemory.stats.write_changelog_note.tries, 1, 'the note action does not run twice');

    const synced = JSON.parse(cli(root, ['run', '--json']));
    assert.equal(synced.chosen.kind, 'sync_readme_release');
    assert.equal(synced.result.ok, true);
    const final = JSON.parse(cli(root, ['run', '--dry-run', '--json']));
    assert.deepEqual(final.observation.checks.filter((check) => !check.ok), []);
    assert.equal(final.chosen.kind, 'record_observation');
    assert.equal(final.chosen.base, 0.2);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('write_changelog_note fails honestly when CHANGELOG.md is missing', () => {
  const root = makeFixture();
  try {
    const now = new Date().toISOString();
    const memory = memoryWith({}, [
      { kind: 'sync_changelog_heading', context: 'CHANGELOG.md', failures: 2, since: now },
      { kind: 'sync_readme_release', context: 'README.md', failures: 2, since: now }
    ]);
    fs.mkdirSync(path.join(root, '.agent'), { recursive: true });
    fs.writeFileSync(path.join(root, '.agent', 'memory.json'), `${JSON.stringify(memory, null, 2)}\n`);
    fs.rmSync(path.join(root, 'CHANGELOG.md'));
    const report = JSON.parse(cli(root, ['run', '--json']));
    assert.equal(report.observation.checks.find((check) => check.name === 'changelog_notes').detail, 'CHANGELOG.md is missing');
    assert.equal(report.chosen.kind, 'write_changelog_note');
    assert.equal(report.result.ok, false);
    assert.equal(report.result.changed, false);
    assert.equal(report.result.detail, 'CHANGELOG.md is missing');
    const saved = JSON.parse(fs.readFileSync(path.join(root, '.agent', 'memory.json'), 'utf8'));
    assert.equal(saved.stats.write_changelog_note.losses, 1);
    assert.equal(saved.stats.write_changelog_note.streak, 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('docs_note fails when the note does not name the version and write_docs_note adds the version line', () => {
  const root = makeFixture();
  try {
    const relative = path.join('docs', 'research', `round-${VERSION}.md`);
    const notePath = path.join(root, relative);
    fs.writeFileSync(notePath, '# Round note\n\nSome old words.\n');
    const dry = JSON.parse(cli(root, ['run', '--dry-run', '--json']));
    const noteCheck = dry.observation.checks.find((check) => check.name === 'docs_note');
    assert.equal(noteCheck.ok, false);
    assert.equal(noteCheck.detail, `docs/research/round-${VERSION}.md does not name ${VERSION}`);
    assert.equal(dry.chosen.kind, 'write_docs_note');
    assert.equal(dry.result.changed, true);
    assert.equal(dry.result.detail, `would add the version line to docs/research/round-${VERSION}.md`);
    assert.equal(fs.readFileSync(notePath, 'utf8'), '# Round note\n\nSome old words.\n', 'a dry run leaves the note alone');

    const real = JSON.parse(cli(root, ['run', '--json']));
    assert.equal(real.chosen.kind, 'write_docs_note');
    assert.equal(real.result.ok, true);
    assert.equal(real.result.changed, true);
    assert.equal(real.result.detail, `added the version line to docs/research/round-${VERSION}.md`);
    const note = fs.readFileSync(notePath, 'utf8');
    assert.ok(note.includes('# Round note'));
    assert.ok(note.includes('Some old words.'));
    assert.ok(note.includes(`Round ${VERSION}: the repo agent added this line because the note did not name the version.`));
    const memory = JSON.parse(fs.readFileSync(path.join(root, '.agent', 'memory.json'), 'utf8'));
    assert.equal(memory.stats.write_docs_note.wins, 1);
    assert.equal(memory.stats.write_docs_note.tries, 1);

    const after = JSON.parse(cli(root, ['run', '--dry-run', '--json']));
    const afterCheck = after.observation.checks.find((check) => check.name === 'docs_note');
    assert.equal(afterCheck.ok, true);
    assert.equal(afterCheck.detail, `docs/research/round-${VERSION}.md exists and names ${VERSION}`);
    assert.deepEqual(after.observation.checks.filter((check) => !check.ok), []);
    assert.equal(after.chosen.kind, 'record_observation');
    assert.equal(after.chosen.base, 0.2);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a kind tried in another context gets a small context exploration bonus', () => {
  const now = '2026-12-29T19:30:00Z';
  const memory = memoryWith({
    fix_docs_index: {
      wins: 2,
      losses: 0,
      tries: 2,
      last: now,
      streak: 0,
      recent: [true, true],
      recent_ts: ['2026-12-29T17:00:00Z', '2026-12-29T18:00:00Z'],
      contexts: { 'docs/PANEL.md': { wins: 2, losses: 0, tries: 2, last: now, streak: 0 } }
    }
  });
  const expectedBonus = 0.05 * 0.7 * Math.sqrt(Math.log(3));
  assert.equal(core.exploreBonus(memory, 'fix_docs_index', 0.7, 'docs/research.md'), expectedBonus, 'an untried context gets the bonus');
  assert.equal(core.exploreBonus(memory, 'fix_docs_index', 0.7, 'docs/PANEL.md'), 0, 'a tried context gets no bonus');
  assert.equal(core.exploreBonus(memory, 'fix_docs_index', 0.7), 0, 'a tried kind without a context keeps the plain score');
  const emptyTable = memoryWith({
    fix_docs_index: { wins: 2, losses: 0, tries: 2, last: now, streak: 0, contexts: {} }
  });
  assert.equal(core.exploreBonus(emptyTable, 'fix_docs_index', 0.7, 'docs/research.md'), 0, 'an empty context table gets no bonus');
  const noTable = memoryWith({
    fix_docs_index: { wins: 2, losses: 0, tries: 2, last: now, streak: 0 }
  });
  assert.equal(core.exploreBonus(noTable, 'fix_docs_index', 0.7, 'docs/research.md'), 0);
  assert.equal(core.exploreBonus(core.emptyMemory(), 'fix_docs_index', 0.7, 'docs/research.md'), 0);

  const observation = core.observe({ version: '1.2.3', timestamp: now, checks: [failing('docs_index', 'stale row')] });
  const candidate = core.decide(observation, memory).find((item) => item.kind === 'fix_docs_index');
  const rate = core.effectiveRate(memory, 'fix_docs_index', 'docs/research.md', now);
  assert.equal(candidate.score, round4(0.7 * (0.25 + 0.75 * rate) + expectedBonus));
  const triedContext = memoryWith({
    fix_docs_index: {
      wins: 2,
      losses: 0,
      tries: 2,
      last: now,
      streak: 0,
      recent: [true, true],
      recent_ts: ['2026-12-29T17:00:00Z', '2026-12-29T18:00:00Z'],
      contexts: { 'docs/research.md': { wins: 2, losses: 0, tries: 2, last: now, streak: 0 } }
    }
  });
  const triedCandidate = core.decide(observation, triedContext).find((item) => item.kind === 'fix_docs_index');
  assert.equal(triedCandidate.score, round4(0.7 * (0.25 + 0.75 * core.effectiveRate(triedContext, 'fix_docs_index', 'docs/research.md', now))));
  assert.ok(candidate.score > triedCandidate.score, 'the new context is explored above the tried context');

  const untriedKind = memoryWith({
    sync_version_markers: { wins: 10, losses: 2, tries: 12, last: now, streak: 0 }
  });
  assert.equal(core.exploreBonus(untriedKind, 'fix_docs_index', 0.7, 'docs/research.md'), 0.05 * 0.7 * Math.sqrt(Math.log(13)));
  assert.equal(core.exploreBonus(untriedKind, 'fix_docs_index', 0.7), 0.05 * 0.7 * Math.sqrt(Math.log(13)));
});

test('the changelog_notes rule ranks below the heading fix and above the README sync and docs fixes', () => {
  const observation = core.observe({
    version: '1.2.3',
    timestamp: '2026-12-29T19:30:00Z',
    checks: [
      failing('changelog_notes', 'CHANGELOG.md 1.2.3 section has no bullets'),
      failing('readme_release', 'README.md release block is stale'),
      failing('docs_index', 'stale row'),
      failing('docs_note', 'docs/research/round-1.2.3.md does not name 1.2.3')
    ]
  });
  const ranked = core.decide(observation, core.emptyMemory());
  assert.deepEqual(ranked.map((item) => item.kind), ['write_changelog_note', 'sync_readme_release', 'fix_docs_index', 'write_docs_note', 'record_observation']);
  const note = ranked[0];
  assert.equal(note.context, 'CHANGELOG.md');
  assert.equal(note.title, 'write the changelog note');
  assert.equal(note.base, 0.81);
  assert.equal(note.expected, 'the current changelog section has at least one bullet');
  assert.match(note.reason, /^changelog_notes: CHANGELOG\.md 1\.2\.3 section has no bullets/);
  assert.equal(note.score, round4(0.81 * (0.25 + 0.75 * 0.5)));
  assert.equal(note.score, 0.5063);

  const withHeading = core.observe({
    version: '1.2.3',
    timestamp: '2026-12-29T19:30:00Z',
    checks: [
      failing('changelog', 'CHANGELOG.md opens with "## 1.2.2 - 2026-12-29", expected 1.2.3'),
      failing('changelog_notes', 'CHANGELOG.md has no section for 1.2.3'),
      failing('readme_release', 'README.md release block is stale')
    ]
  });
  assert.deepEqual(core.decide(withHeading, core.emptyMemory()).map((item) => item.kind), ['sync_changelog_heading', 'write_changelog_note', 'sync_readme_release', 'record_observation']);
  const only = core.observe({
    version: '1.2.3',
    timestamp: '2026-12-29T19:30:00Z',
    checks: [failing('changelog_notes', 'CHANGELOG.md 1.2.3 section has no bullets')]
  });
  const cycle = core.run_cycle({ signals: only, dryRun: true });
  assert.equal(cycle.chosen.kind, 'write_changelog_note');
  assert.equal(cycle.report_line, 'agent: write the changelog note · hit rate 0% (0/0) · 0 blocked');
});

test('the panel line keeps the shared format with the new actions', () => {
  const fake = new Map();
  const localStorage = {
    getItem: (key) => (fake.has(key) ? fake.get(key) : null),
    setItem: (key, value) => { fake.set(key, String(value)); },
    removeItem: (key) => { fake.delete(key); }
  };
  const api = loadFragments(['10-config.js', 'agent.js'], CORE_EXPORT, { localStorage });
  const memory = memoryWith(
    {
      write_changelog_note: { wins: 3, losses: 1, tries: 4, last: '2026-12-29T19:00:00Z', streak: 0 }
    },
    [],
    [{ ts: '2026-12-29T19:00:00Z', kind: 'write_changelog_note', context: 'CHANGELOG.md', score: 0.5, ok: true, detail: 'added a changelog note' }]
  );
  api.storeRepoMemory(memory, '2026-12-29T19:30:00Z');
  const view = api.panelView();
  assert.equal(view.line, 'agent: write the changelog note · hit rate 75% (3/4) · 0 blocked');
  assert.equal(view.meta, 'from main');
  assert.equal(view.state, 'ok');
  const summary = api.summary(memory);
  assert.equal(summary.per_kind.write_changelog_note.confidence_label, 'medium');
});

test('the real repo passes the agent checks and the round docs describe the new learning', () => {
  const report = JSON.parse(cli(ROOT, ['run', '--dry-run', '--json']));
  const failingChecks = report.observation.checks.filter((check) => !check.ok);
  assert.deepEqual(failingChecks, [], `failing checks: ${failingChecks.map((check) => `${check.name}: ${check.detail}`).join('; ')}`);
  assert.equal(report.observation.version, VERSION);
  assert.equal(report.chosen.kind, 'record_observation');
  assert.equal(report.dry_run, true);
  assert.match(report.report_line, /^agent: record the health check · hit rate \d+% \(\d+\/\d+\) · 0 blocked$/);
  assert.ok(report.observation.checks.some((check) => check.name === 'changelog_notes' && check.ok));
  assert.ok(report.observation.checks.some((check) => check.name === 'docs_note' && check.ok));

  const memory = JSON.parse(read('.agent/memory.json'));
  assert.equal(core.validateMemory(memory).ok, true, 'the committed memory is valid');
  assert.ok(memory.history.length >= 1);

  const readme = read('README.md');
  for (const word of ['changelog_notes', 'write the changelog note', 'context exploration', 'round163.test.js']) {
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cw-agent-r163-'));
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
