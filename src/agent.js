// Repo agent core: one autonomous loop for this repo.
// OBSERVE the real repo checks, DECIDE with rules, ACT with safe fixes and
// LEARN from what worked and what failed. No LLM, no hidden state.
// The Node CLI (tools/agent-cli.mjs) imports this same file, and the panel
// shows the agent line from the same memory schema.

const AGENT_VERSION = 1;
const AGENT_HISTORY_CAP = 200;
const AGENT_BLOCK_AT = 2;
const AGENT_MEMORY_PATH = '.agent/memory.json';
const AGENT_STORAGE_KEY = 'chess-wraith-agent-memory-v1';
const AGENT_REPO_STORAGE_KEY = 'chess-wraith-agent-repo-memory-v1';
const AGENT_OBSERVATION_KEY = 'chess-wraith-agent-observation-v1';
const AGENT_REPO_MEMORY_URL = 'https://raw.githubusercontent.com/ezurinho/chess-wraith/main/.agent/memory.json';
const AGENT_REPO_MEMORY_FALLBACK_URL = 'https://cdn.jsdelivr.net/gh/ezurinho/chess-wraith@main/.agent/memory.json';

// One short title per action kind. The panel line and the CLI report both use
// the same words.
const AGENT_KIND_TITLES = {
  sync_version_markers: 'align the version markers',
  rebuild_bundle: 'rebuild the userscript bundle',
  refresh_update_manifest: 'refresh update.json',
  refresh_checksums: 'refresh SHA256SUMS.txt',
  sync_readme_release: 'sync the README release block',
  fix_docs_index: 'update the docs test count',
  repair_memory: 'repair the agent memory',
  rerun_tests: 'rerun the quick tests',
  record_observation: 'record the health check',
  sync_repo_memory: 'sync the repo agent memory'
};

// Rules: a failing check turns into a ranked action candidate. `base` is the
// rule priority from 0 to 1. `kind` and `context` are the unit the agent
// learns from and the unit that gets blocked after two failures.
const AGENT_RULES = [
  {
    check: 'version_consistency',
    kind: 'sync_version_markers',
    context: 'package.json',
    base: 0.96,
    expected: 'every version marker matches package.json and the bundle is rebuilt'
  },
  {
    check: 'build_freshness',
    kind: 'rebuild_bundle',
    context: 'chess-wraith.user.js',
    base: 0.92,
    expected: 'the built userscript, meta file, update.json and checksums match src/'
  },
  {
    check: 'update_json',
    kind: 'refresh_update_manifest',
    context: 'update.json',
    base: 0.88,
    expected: 'update.json carries the size and SHA-256 of the built userscript'
  },
  {
    check: 'checksums',
    kind: 'refresh_checksums',
    context: 'SHA256SUMS.txt',
    base: 0.86,
    expected: 'SHA256SUMS.txt lists the hash of the userscript, meta file and update.json'
  },
  {
    check: 'memory_valid',
    kind: 'repair_memory',
    context: AGENT_MEMORY_PATH,
    base: 0.84,
    expected: 'the agent memory file is valid JSON with the shared schema'
  },
  {
    check: 'readme_release',
    kind: 'sync_readme_release',
    context: 'README.md',
    base: 0.8,
    expected: 'the README release block, version badge and release link match the changelog'
  },
  {
    check: 'docs_index',
    kind: 'fix_docs_index',
    context: 'docs/research.md',
    base: 0.7,
    expected: 'the docs test count matches the files and tests in tests/unit'
  },
  {
    check: 'tests_quick',
    kind: 'rerun_tests',
    context: 'tests/unit',
    base: 0.55,
    expected: 'the quick test slice passes'
  }
];

function agentEmptyMemory() {
  return { version: AGENT_VERSION, stats: {}, blocked: [], history: [] };
}

function agentRound(value, digits = 4) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function agentCloneMemory(memory) {
  try {
    return JSON.parse(JSON.stringify(memory));
  } catch {
    return agentEmptyMemory();
  }
}

// Laplace prior: one win and one loss are already on the books, so a new kind
// starts at 0.5 and every real outcome moves the rate.
function agentRate(memory, kind) {
  const stat = memory && memory.stats && memory.stats[kind];
  const wins = stat ? Number(stat.wins) || 0 : 0;
  const losses = stat ? Number(stat.losses) || 0 : 0;
  return (wins + 1) / (wins + losses + 2);
}

function agentTotals(memory) {
  let wins = 0;
  let losses = 0;
  let tries = 0;
  const stats = (memory && memory.stats) || {};
  for (const kind of Object.keys(stats)) {
    const stat = stats[kind] || {};
    wins += Number(stat.wins) || 0;
    losses += Number(stat.losses) || 0;
    tries += Number.isFinite(Number(stat.tries)) ? Number(stat.tries) : (Number(stat.wins) || 0) + (Number(stat.losses) || 0);
  }
  return { wins, losses, tries };
}

function agentValidateMemory(value) {
  const errors = [];
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, errors: ['memory must be an object'] };
  }
  if (value.version !== AGENT_VERSION) errors.push(`version must be ${AGENT_VERSION}`);
  if (!value.stats || typeof value.stats !== 'object' || Array.isArray(value.stats)) {
    errors.push('stats must be an object');
  } else {
    for (const kind of Object.keys(value.stats)) {
      const stat = value.stats[kind];
      if (!stat || typeof stat !== 'object' || Array.isArray(stat)) {
        errors.push(`stats.${kind} must be an object`);
        continue;
      }
      if (!Number.isFinite(stat.wins) || stat.wins < 0) errors.push(`stats.${kind}.wins must be a number`);
      if (!Number.isFinite(stat.losses) || stat.losses < 0) errors.push(`stats.${kind}.losses must be a number`);
      if (!Number.isFinite(stat.tries) || stat.tries < 0) errors.push(`stats.${kind}.tries must be a number`);
      if (typeof stat.last !== 'string') errors.push(`stats.${kind}.last must be a string`);
    }
  }
  if (!Array.isArray(value.blocked)) {
    errors.push('blocked must be an array');
  } else {
    value.blocked.forEach((entry, index) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        errors.push(`blocked[${index}] must be an object`);
        return;
      }
      if (typeof entry.kind !== 'string' || !entry.kind) errors.push(`blocked[${index}].kind must be a string`);
      if (typeof entry.context !== 'string') errors.push(`blocked[${index}].context must be a string`);
      if (!Number.isFinite(entry.failures) || entry.failures < AGENT_BLOCK_AT) {
        errors.push(`blocked[${index}].failures must be ${AGENT_BLOCK_AT} or more`);
      }
      if (typeof entry.since !== 'string') errors.push(`blocked[${index}].since must be a string`);
    });
  }
  if (!Array.isArray(value.history)) {
    errors.push('history must be an array');
  } else {
    if (value.history.length > AGENT_HISTORY_CAP) errors.push(`history must hold at most ${AGENT_HISTORY_CAP} entries`);
    value.history.forEach((entry, index) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        errors.push(`history[${index}] must be an object`);
        return;
      }
      if (typeof entry.ts !== 'string') errors.push(`history[${index}].ts must be a string`);
      if (typeof entry.kind !== 'string' || !entry.kind) errors.push(`history[${index}].kind must be a string`);
      if (typeof entry.context !== 'string') errors.push(`history[${index}].context must be a string`);
      if (!Number.isFinite(entry.score)) errors.push(`history[${index}].score must be a number`);
      if (typeof entry.ok !== 'boolean') errors.push(`history[${index}].ok must be a boolean`);
      if (typeof entry.detail !== 'string') errors.push(`history[${index}].detail must be a string`);
    });
  }
  return { ok: errors.length === 0, errors };
}

// Parse raw JSON text or an object. A missing or empty value is a valid empty
// memory: a fresh checkout has nothing to repair.
function agentParseMemory(raw) {
  if (raw === null || raw === undefined || raw === '') {
    return { valid: true, memory: agentEmptyMemory(), errors: [] };
  }
  let value = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch (error) {
      return { valid: false, memory: agentEmptyMemory(), errors: [`memory is not valid JSON: ${(error && error.message) || error}`] };
    }
  }
  const checked = agentValidateMemory(value);
  if (!checked.ok) return { valid: false, memory: agentEmptyMemory(), errors: checked.errors };
  return { valid: true, memory: agentCloneMemory(value), errors: [] };
}

function agentSummary(memory) {
  const parsed = agentParseMemory(memory);
  const safe = parsed.valid ? parsed.memory : agentEmptyMemory();
  const totals = agentTotals(safe);
  const perKind = {};
  for (const kind of Object.keys(safe.stats)) {
    const stat = safe.stats[kind];
    perKind[kind] = {
      wins: Number(stat.wins) || 0,
      losses: Number(stat.losses) || 0,
      tries: Number(stat.tries) || 0,
      last: stat.last,
      rate: agentRound(agentRate(safe, kind), 3)
    };
  }
  const blocked = safe.blocked
    .filter((entry) => entry.failures >= AGENT_BLOCK_AT)
    .map((entry) => ({ kind: entry.kind, context: entry.context, failures: entry.failures, since: entry.since }));
  const last = safe.history.length ? Object.assign({}, safe.history[safe.history.length - 1]) : null;
  return {
    hit_rate: totals.tries > 0 ? totals.wins / totals.tries : 0,
    wins: totals.wins,
    losses: totals.losses,
    tries: totals.tries,
    per_kind: perKind,
    blocked,
    last
  };
}

function agentIsBlocked(memory, kind, context) {
  if (!memory || !Array.isArray(memory.blocked)) return false;
  return memory.blocked.some((entry) => entry.kind === kind && entry.context === context && entry.failures >= AGENT_BLOCK_AT);
}

function agentStorageGet(key) {
  if (typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function agentStorageSet(key, value) {
  if (typeof localStorage === 'undefined') return false;
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function agentLoadMemory(options = {}) {
  if (options && options.memory && typeof options.memory === 'object') {
    const parsed = agentParseMemory(options.memory);
    return parsed.valid ? parsed.memory : agentEmptyMemory();
  }
  let raw = null;
  if (options && typeof options.loadMemory === 'function') {
    try {
      raw = options.loadMemory();
    } catch {
      raw = null;
    }
  } else {
    raw = agentStorageGet(AGENT_STORAGE_KEY);
  }
  return agentParseMemory(raw).memory;
}

function agentReadMemory(options = {}) {
  if (options && options.memory && typeof options.memory === 'object') {
    return agentParseMemory(options.memory);
  }
  let raw = null;
  if (options && typeof options.loadMemory === 'function') {
    try {
      raw = options.loadMemory();
    } catch (error) {
      return { valid: false, memory: agentEmptyMemory(), errors: [`load failed: ${(error && error.message) || error}`] };
    }
  } else {
    raw = agentStorageGet(AGENT_STORAGE_KEY);
  }
  return agentParseMemory(raw);
}

function agentSaveMemory(memory, options = {}) {
  const parsed = agentParseMemory(memory);
  const safe = parsed.valid ? parsed.memory : agentEmptyMemory();
  if (options && typeof options.saveMemory === 'function') {
    try {
      options.saveMemory(safe);
      return true;
    } catch {
      return false;
    }
  }
  return agentStorageSet(AGENT_STORAGE_KEY, JSON.stringify(safe));
}

// OBSERVE: turn the environment signals into the shared observation object.
function observe(signals) {
  let src = signals;
  if (src === undefined) {
    src = typeof window !== 'undefined' && typeof localStorage !== 'undefined' ? agentBrowserSignals() : {};
  }
  if (!src || typeof src !== 'object') src = {};
  const version = typeof src.version === 'string' && src.version
    ? src.version
    : (typeof VERSION !== 'undefined' ? VERSION : '0.0.0');
  const rawTests = src.tests && typeof src.tests === 'object' ? src.tests : {};
  const tests = {
    total: Math.max(0, Number(rawTests.total) || 0),
    passed: Math.max(0, Number(rawTests.passed) || 0),
    failed: Math.max(0, Number(rawTests.failed) || 0),
    skipped: Math.max(0, Number(rawTests.skipped) || 0),
    command: typeof rawTests.command === 'string' ? rawTests.command : ''
  };
  const checks = Array.isArray(src.checks)
    ? src.checks
      .filter((check) => check && typeof check === 'object' && typeof check.name === 'string')
      .map((check) => ({
        name: check.name,
        ok: Boolean(check.ok),
        detail: check.detail == null ? '' : String(check.detail)
      }))
    : [];
  const rawCi = src.ci;
  let ci;
  if (typeof rawCi === 'string') {
    ci = { workflows: [], last: rawCi || 'unknown', detail: '' };
  } else {
    const c = rawCi && typeof rawCi === 'object' ? rawCi : {};
    ci = {
      workflows: Array.isArray(c.workflows) ? c.workflows.map(String) : [],
      last: typeof c.last === 'string' && c.last ? c.last : 'unknown',
      detail: c.detail == null ? '' : String(c.detail)
    };
  }
  const rawDeps = src.deps && typeof src.deps === 'object' ? src.deps : {};
  const deps = {
    total: Math.max(0, Number(rawDeps.total) || 0),
    missing: Math.max(0, Number(rawDeps.missing) || 0),
    outdated: Math.max(0, Number(rawDeps.outdated) || 0),
    pinned: Math.max(0, Number(rawDeps.pinned) || 0)
  };
  const errors = [];
  const pushError = (text) => {
    const value = String(text == null ? '' : text).trim();
    if (value && !errors.includes(value) && errors.length < 10) errors.push(value);
  };
  if (Array.isArray(src.errors)) src.errors.forEach(pushError);
  for (const check of checks) {
    if (!check.ok) pushError(`${check.name}: ${check.detail || 'failed'}`);
  }
  if (tests.failed > 0) pushError(`tests: ${tests.failed} failed of ${tests.total}`);
  const timestamp = typeof src.timestamp === 'string' && src.timestamp ? src.timestamp : new Date().toISOString();
  return { version, tests, checks, ci, errors, deps, timestamp };
}

function agentCandidate(rule, observation, memory, detail) {
  const base = rule.base;
  const rate = agentRate(memory, rule.kind);
  const score = agentRound(base * (0.25 + 0.75 * rate), 4);
  return {
    id: `${rule.kind}::${rule.context}`,
    kind: rule.kind,
    context: rule.context,
    title: rule.title || AGENT_KIND_TITLES[rule.kind] || rule.kind,
    reason: detail,
    base,
    score,
    expected: rule.expected || ''
  };
}

// DECIDE: apply the rules to the observation and rank the candidates.
function decide(observation, memory, options = {}) {
  const obs = observation && typeof observation === 'object' ? observation : observe({});
  const opts = options && typeof options === 'object' ? options : {};
  const mem = memory === undefined ? agentLoadMemory(opts) : memory;
  const checks = Array.isArray(obs.checks) ? obs.checks : [];
  const failing = new Map();
  for (const check of checks) {
    if (check && check.ok === false) failing.set(check.name, check);
  }
  const candidates = [];
  const seen = new Set();
  for (const rule of AGENT_RULES) {
    const check = failing.get(rule.check);
    if (!check) continue;
    const detail = check.detail ? `${rule.check}: ${check.detail}` : `${rule.check} failed`;
    candidates.push(agentCandidate(rule, obs, mem, detail));
    seen.add(rule.id || `${rule.kind}::${rule.context}`);
  }
  const tests = obs.tests || {};
  if (Number(tests.failed) > 0 && !candidates.some((item) => item.kind === 'rerun_tests')) {
    const rule = {
      kind: 'rerun_tests',
      context: 'tests/unit',
      base: 0.55,
      expected: 'the quick test slice passes'
    };
    candidates.push(agentCandidate(rule, obs, mem, `tests: ${tests.failed} failed of ${tests.total}`));
  }
  // Keep-alive: when every check passes (or every fix is blocked) the agent
  // still records the health check, so the loop never sits idle.
  const keepAlive = opts.keepAlive && typeof opts.keepAlive === 'object'
    ? opts.keepAlive
    : {
      kind: 'record_observation',
      context: '.agent/last-observation.json',
      base: 0.2,
      expected: 'the latest health check is saved for the next run'
    };
  if (keepAlive.kind && !seen.has(`${keepAlive.kind}::${keepAlive.context}`)) {
    candidates.push(agentCandidate({
      kind: keepAlive.kind,
      context: keepAlive.context,
      base: Number.isFinite(Number(keepAlive.base)) ? Number(keepAlive.base) : 0.2,
      expected: keepAlive.expected || '',
      title: keepAlive.title
    }, obs, mem, `keep-alive: ${keepAlive.reason || 'no failing check needs a fix'}`));
  }
  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.base !== a.base) return b.base - a.base;
    if (a.kind !== b.kind) return a.kind < b.kind ? -1 : 1;
    return a.context < b.context ? -1 : a.context > b.context ? 1 : 0;
  });
  return candidates;
}

function agentActResult(result) {
  if (!result || typeof result !== 'object') {
    return { ok: false, changed: false, detail: 'the action returned no result' };
  }
  return {
    ok: Boolean(result.ok),
    changed: Boolean(result.changed),
    detail: result.detail == null ? '' : String(result.detail)
  };
}

// ACT: run the action for real through the environment executors. Safe actions
// only; dryRun computes what would change without writing.
function act(candidate, options = {}) {
  if (!candidate || typeof candidate !== 'object' || !candidate.kind) {
    return { ok: false, changed: false, detail: 'no candidate to act on' };
  }
  const opts = options && typeof options === 'object' ? options : {};
  let executors = opts.executors && typeof opts.executors === 'object' ? opts.executors : null;
  if (!executors && typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    executors = agentBrowserExecutors();
  }
  const executor = executors && typeof executors[candidate.kind] === 'function' ? executors[candidate.kind] : null;
  if (!executor) {
    return { ok: false, changed: false, detail: `no executor for ${candidate.kind} in this environment` };
  }
  try {
    const result = executor(candidate, opts);
    if (result && typeof result.then === 'function') {
      return result.then(agentActResult, (error) => ({
        ok: false,
        changed: false,
        detail: `executor error: ${(error && error.message) || error}`
      }));
    }
    return agentActResult(result);
  } catch (error) {
    return { ok: false, changed: false, detail: `executor error: ${(error && error.message) || error}` };
  }
}

// LEARN: append the outcome, move the learned rate, block a kind+context after
// two failures in a row and clear the block on a success.
function agentLearnMemory(candidate, result, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const loaded = agentReadMemory(opts);
  const next = loaded.valid ? agentCloneMemory(loaded.memory) : agentEmptyMemory();
  const ts = typeof opts.timestamp === 'string' && opts.timestamp ? opts.timestamp : new Date().toISOString();
  const ok = Boolean(result && result.ok);
  const kind = String(candidate && candidate.kind ? candidate.kind : 'unknown');
  const context = String(candidate && candidate.context ? candidate.context : '');
  const score = Number.isFinite(candidate && candidate.score) ? agentRound(candidate.score, 4) : 0;
  const detail = String(result && result.detail ? result.detail : '').slice(0, 240);
  next.history.push({ ts, kind, context, score, ok, detail });
  if (next.history.length > AGENT_HISTORY_CAP) next.history = next.history.slice(-AGENT_HISTORY_CAP);
  const prev = next.stats[kind] || { wins: 0, losses: 0, tries: 0, last: ts };
  next.stats[kind] = {
    wins: (Number(prev.wins) || 0) + (ok ? 1 : 0),
    losses: (Number(prev.losses) || 0) + (ok ? 0 : 1),
    tries: (Number(prev.tries) || 0) + 1,
    last: ts
  };
  if (ok) {
    next.blocked = next.blocked.filter((entry) => !(entry.kind === kind && entry.context === context));
  } else {
    let failures = 0;
    let since = ts;
    for (let i = next.history.length - 1; i >= 0; i -= 1) {
      const entry = next.history[i];
      if (entry.kind !== kind || entry.context !== context) continue;
      if (entry.ok) break;
      failures += 1;
      since = entry.ts;
    }
    if (failures >= AGENT_BLOCK_AT) {
      const existing = next.blocked.find((entry) => entry.kind === kind && entry.context === context);
      if (existing) existing.failures = failures;
      else next.blocked.push({ kind, context, failures, since });
    }
  }
  agentSaveMemory(next, opts);
  return { memory: next, summary: agentSummary(next) };
}

function learn(candidate, result, options = {}) {
  return agentLearnMemory(candidate, result, options).summary;
}

function agentReportLine(memory) {
  const summary = agentSummary(memory);
  const last = summary.last;
  const label = last ? (AGENT_KIND_TITLES[last.kind] || last.kind) : 'nothing to do';
  return `agent: ${label} · hit rate ${Math.round(summary.hit_rate * 100)}% (${summary.wins}/${summary.tries}) · ${summary.blocked.length} blocked`;
}

// One full cycle: observe, decide, skip blocked candidates, act the best one,
// learn, and return the report. A dry run writes nothing and learns nothing.
function run_cycle(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const dryRun = Boolean(opts.dryRun);
  let signals = opts.signals;
  if (typeof opts.observe === 'function') {
    try {
      signals = opts.observe(opts);
    } catch (error) {
      signals = { errors: [`observe failed: ${(error && error.message) || error}`] };
    }
  }
  const observation = observe(signals);
  const loaded = agentReadMemory(opts);
  const memory = loaded.valid ? loaded.memory : agentEmptyMemory();
  const candidates = decide(observation, memory, opts);
  const open = candidates.filter((candidate) => !agentIsBlocked(memory, candidate.kind, candidate.context));
  const chosen = open.length ? open[0] : null;
  const finish = (result, nextMemory) => {
    const summary = agentSummary(nextMemory);
    const reportLine = `agent: ${chosen ? chosen.title : 'nothing to do'} · hit rate ${Math.round(summary.hit_rate * 100)}% (${summary.wins}/${summary.tries}) · ${summary.blocked.length} blocked`;
    return {
      observation,
      candidates,
      chosen,
      result,
      memory: {
        hit_rate: summary.hit_rate,
        wins: summary.wins,
        losses: summary.losses,
        tries: summary.tries,
        per_kind: summary.per_kind,
        blocked: summary.blocked,
        last: summary.last
      },
      report_line: reportLine,
      dry_run: dryRun
    };
  };
  if (!chosen) {
    if (!dryRun) agentSaveMemory(memory, opts);
    return finish(null, memory);
  }
  const actOptions = Object.assign({}, opts, { observation });
  const result = act(chosen, actOptions);
  if (result && typeof result.then === 'function') {
    return result.then((resolved) => {
      if (dryRun) return finish(resolved, memory);
      const learned = agentLearnMemory(chosen, resolved, Object.assign({}, opts, { memory }));
      return finish(resolved, learned.memory);
    });
  }
  if (dryRun) return finish(result, memory);
  const learned = agentLearnMemory(chosen, result, Object.assign({}, opts, { memory }));
  return finish(result, learned.memory);
}

function status(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const loaded = agentReadMemory(opts);
  const summary = agentSummary(loaded.valid ? loaded.memory : agentEmptyMemory());
  return Object.assign({}, summary, {
    valid: loaded.valid,
    errors: loaded.errors,
    report_line: agentReportLine(loaded.valid ? loaded.memory : agentEmptyMemory())
  });
}

function agentResetMemory(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const ts = typeof opts.timestamp === 'string' && opts.timestamp ? opts.timestamp : new Date().toISOString();
  let raw = null;
  if (typeof opts.loadMemory === 'function') {
    try { raw = opts.loadMemory(); } catch { raw = null; }
  } else {
    raw = agentStorageGet(AGENT_STORAGE_KEY);
  }
  if (typeof opts.archiveMemory === 'function') {
    try { opts.archiveMemory(raw, ts); } catch { /* keep going: a fresh memory still helps */ }
  } else if (raw && typeof localStorage !== 'undefined') {
    agentStorageSet(`${AGENT_STORAGE_KEY}-archive-${ts.replace(/[:.]/g, '-')}`, typeof raw === 'string' ? raw : JSON.stringify(raw));
  }
  agentSaveMemory(agentEmptyMemory(), opts);
  return agentSummary(agentEmptyMemory());
}

// Browser helpers: the userscript keeps the same schema in local storage and
// mirrors the repo memory (published on main) for the panel line.
function agentRepoMemory() {
  const raw = agentStorageGet(AGENT_REPO_STORAGE_KEY);
  const at = agentStorageGet(`${AGENT_REPO_STORAGE_KEY}-at`) || '';
  const parsed = agentParseMemory(raw);
  return { valid: parsed.valid && Boolean(raw), memory: parsed.memory, fetchedAt: at, errors: parsed.errors };
}

function agentStoreRepoMemory(memory, at) {
  const parsed = agentParseMemory(memory);
  if (!parsed.valid) return false;
  const ok = agentStorageSet(AGENT_REPO_STORAGE_KEY, JSON.stringify(parsed.memory));
  if (ok) agentStorageSet(`${AGENT_REPO_STORAGE_KEY}-at`, at || new Date().toISOString());
  return ok;
}

function agentDisplayMemory() {
  const repo = agentRepoMemory();
  if (repo.valid) return { memory: repo.memory, source: 'repo', fetchedAt: repo.fetchedAt };
  const local = agentReadMemory();
  return { memory: local.valid ? local.memory : agentEmptyMemory(), source: local.valid && local.memory.history.length ? 'local' : 'none', fetchedAt: '' };
}

let agentPanelCache = { key: '', view: null };

function agentPanelView() {
  const rawRepo = agentStorageGet(AGENT_REPO_STORAGE_KEY) || '';
  const rawLocal = agentStorageGet(AGENT_STORAGE_KEY) || '';
  const at = agentStorageGet(`${AGENT_REPO_STORAGE_KEY}-at`) || '';
  const key = `${rawRepo}|${rawLocal}|${at}`;
  if (agentPanelCache.key === key && agentPanelCache.view) return agentPanelCache.view;
  const repo = agentParseMemory(rawRepo);
  const local = agentParseMemory(rawLocal);
  const useRepo = Boolean(rawRepo) && repo.valid;
  const memory = useRepo ? repo.memory : (local.valid ? local.memory : agentEmptyMemory());
  const summary = agentSummary(memory);
  const view = {
    line: agentReportLine(memory),
    meta: useRepo ? 'from main' : (rawLocal && local.valid && memory.history.length ? 'local memory' : 'no runs yet'),
    source: useRepo ? 'repo' : (rawLocal && local.valid && memory.history.length ? 'local' : 'none'),
    state: summary.blocked.length ? 'warn' : (summary.tries > 0 ? 'ok' : 'idle'),
    hit_rate: summary.hit_rate,
    tries: summary.tries,
    blocked: summary.blocked.length,
    title: useRepo && at ? `Repo agent memory synced ${at}` : 'Repo agent memory kept in this browser'
  };
  agentPanelCache = { key, view };
  return view;
}

async function agentFetchJson(url) {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response || !response.ok) throw new Error(`http ${response ? response.status : 'error'}`);
  if (typeof response.text === 'function') {
    const text = await response.text();
    return JSON.parse(text);
  }
  return response.json();
}

async function agentRefreshRepoMemory(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const urls = [AGENT_REPO_MEMORY_URL, AGENT_REPO_MEMORY_FALLBACK_URL];
  let lastError = '';
  for (const url of urls) {
    try {
      const payload = await agentFetchJson(url);
      const parsed = agentParseMemory(payload);
      if (!parsed.valid) {
        lastError = parsed.errors[0] || 'bad schema';
        continue;
      }
      const before = agentRepoMemory();
      const changed = !before.valid || JSON.stringify(before.memory) !== JSON.stringify(parsed.memory);
      if (!opts.dryRun) agentStoreRepoMemory(parsed.memory, new Date().toISOString());
      return {
        ok: true,
        changed,
        detail: changed ? 'synced the repo agent memory' : 'repo agent memory is up to date',
        memory: parsed.memory
      };
    } catch (error) {
      lastError = (error && error.message) || String(error);
    }
  }
  return { ok: false, changed: false, detail: `repo agent memory fetch failed: ${lastError || 'no route'}` };
}

function agentBrowserSignals(extra) {
  const rawLocal = agentStorageGet(AGENT_STORAGE_KEY);
  const parsedLocal = agentParseMemory(rawLocal);
  const version = typeof VERSION !== 'undefined' ? String(VERSION) : '0.0.0';
  const checks = [
    { name: 'version_consistency', ok: /^\d+\.\d+\.\d+$/.test(version), detail: version },
    { name: 'memory_valid', ok: parsedLocal.valid, detail: parsedLocal.valid ? 'memory is valid' : (parsedLocal.errors[0] || 'invalid memory') }
  ];
  return Object.assign({
    version,
    tests: { total: 0, passed: 0, failed: 0, skipped: 0, command: 'repo checks run from the Node CLI' },
    checks,
    ci: { workflows: [], last: 'unknown', detail: 'browser' },
    deps: { total: 0, missing: 0, outdated: 0, pinned: 0 }
  }, extra || {});
}

function agentBrowserExecutors() {
  return {
    repair_memory(candidate, options) {
      const raw = agentStorageGet(AGENT_STORAGE_KEY);
      if (options && options.dryRun) {
        return { ok: true, changed: true, detail: 'would archive the broken memory and start fresh' };
      }
      if (raw) agentStorageSet(`${AGENT_STORAGE_KEY}-archive-${Date.now()}`, raw);
      agentSaveMemory(agentEmptyMemory());
      return { ok: true, changed: true, detail: 'archived the broken memory and started fresh' };
    },
    sync_repo_memory(candidate, options) {
      return agentRefreshRepoMemory(options).then((res) => ({ ok: res.ok, changed: res.changed, detail: res.detail }));
    },
    record_observation(candidate, options) {
      if (options && options.dryRun) return { ok: true, changed: true, detail: 'would save the latest observation' };
      const observation = options && options.observation ? options.observation : observe(agentBrowserSignals());
      agentStorageSet(AGENT_OBSERVATION_KEY, JSON.stringify(observation));
      return { ok: true, changed: true, detail: 'saved the latest observation' };
    }
  };
}

function agentBrowserCycle(options = {}) {
  const opts = Object.assign({}, options);
  if (!opts.signals && typeof opts.observe !== 'function') opts.signals = agentBrowserSignals();
  if (!opts.executors) opts.executors = agentBrowserExecutors();
  if (!opts.keepAlive) {
    opts.keepAlive = {
      kind: 'sync_repo_memory',
      context: AGENT_MEMORY_PATH,
      title: AGENT_KIND_TITLES.sync_repo_memory,
      base: 0.25,
      expected: 'the panel shows the latest repo agent memory'
    };
  }
  return run_cycle(opts);
}

let agentBootStarted = false;

function agentBootBrowser() {
  if (agentBootStarted) return Promise.resolve(null);
  if (typeof window === 'undefined' || typeof fetch !== 'function') return Promise.resolve(null);
  agentBootStarted = true;
  let cycle;
  try {
    cycle = agentBrowserCycle();
  } catch {
    return Promise.resolve(null);
  }
  return Promise.resolve(cycle)
    .then((report) => {
      if (typeof refreshPanel === 'function') refreshPanel();
      return report;
    })
    .catch(() => null);
}

const ChessWraithAgent = {
  CORE_VERSION: AGENT_VERSION,
  MEMORY_PATH: AGENT_MEMORY_PATH,
  STORAGE_KEY: AGENT_STORAGE_KEY,
  REPO_STORAGE_KEY: AGENT_REPO_STORAGE_KEY,
  OBSERVATION_KEY: AGENT_OBSERVATION_KEY,
  REPO_MEMORY_URL: AGENT_REPO_MEMORY_URL,
  REPO_MEMORY_FALLBACK_URL: AGENT_REPO_MEMORY_FALLBACK_URL,
  HISTORY_CAP: AGENT_HISTORY_CAP,
  BLOCK_AT: AGENT_BLOCK_AT,
  KIND_TITLES: AGENT_KIND_TITLES,
  emptyMemory: agentEmptyMemory,
  rate: agentRate,
  totals: agentTotals,
  validateMemory: agentValidateMemory,
  parseMemory: agentParseMemory,
  summary: agentSummary,
  reportLine: agentReportLine,
  resetMemory: agentResetMemory,
  observe,
  decide,
  act,
  learn,
  run_cycle,
  runCycle: run_cycle,
  status,
  panelView: agentPanelView,
  displayMemory: agentDisplayMemory,
  repoMemory: agentRepoMemory,
  storeRepoMemory: agentStoreRepoMemory,
  refreshRepoMemory: agentRefreshRepoMemory,
  browserSignals: agentBrowserSignals,
  browserExecutors: agentBrowserExecutors,
  browserCycle: agentBrowserCycle,
  boot: agentBootBrowser
};

if (typeof window !== 'undefined') window.ChessWraithAgent = ChessWraithAgent;
if (typeof globalThis !== 'undefined') globalThis.ChessWraithAgent = ChessWraithAgent;
if (typeof module !== 'undefined' && module.exports) module.exports = ChessWraithAgent;
