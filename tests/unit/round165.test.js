// Round 165: the 1.164.0 visual redesign and ready-to-use presets. Presets
// are built from the real feature list (PRESET_FEATURES), validated against
// CONFIG, applied by the Tune view, saved with the rest of the settings and
// documented in docs/PRESETS.md. The repo agent checks that table and syncs
// it with its own action. The eval graph marks key moments and the public
// profile carries the neutral project credit.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { loadFragments } = require('./helpers');
const { bootSource } = require('./harness');
const { ALL_FRAGMENTS: FRAGMENTS } = require('./fragments.js');
const presets = require('../../tools/presets.js');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const readSrc = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const pkg = JSON.parse(read('package.json'));
const VERSION = pkg.version;
const KEY = 'chess-wraith-settings-v1:tester';
const CLI = path.join(ROOT, 'tools', 'agent-cli.mjs');

const CORE_EXPORT = `{
  CONFIG, PRESETS, PRESET_FEATURES, LEGIT, PROFILE, VERSION, UPDATE_REPO, ENGINE_MIRROR,
  presetById, presetFeatureSetting, presetFeatureShown, presetSettings,
  presetMatch, presetProblems, presetValueText, applyPreset
}`;
const core = loadFragments(['10-config.js', '20-utils.js'], CORE_EXPORT);

function boot(seed) {
  return bootSource(FRAGMENTS.map(readSrc).join('\n'), seed ? { seed } : {});
}

function makeFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cw-agent-r165-'));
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

test('the preset feature list is the real settings list and every preset is valid', () => {
  assert.deepEqual(core.presetProblems(), [], 'the real presets and features have no problems');
  assert.equal(core.PRESET_FEATURES.length, 22);
  assert.deepEqual(core.PRESETS.map((preset) => preset.id),
    ['balanced', 'study', 'club', 'sharp', 'bullet', 'blitz', 'rapid', 'classical', 'afk']);
  for (const feature of core.PRESET_FEATURES) {
    const setting = core.presetFeatureSetting(feature);
    assert.ok(Object.prototype.hasOwnProperty.call(core.CONFIG, setting), `feature ${feature.key} maps to a real setting`);
    if (feature.kind === 'bool') assert.equal(typeof core.CONFIG[setting], 'boolean', `${setting} is a boolean`);
    else assert.equal(typeof core.CONFIG[setting], 'number', `${setting} is a number`);
  }
  for (const preset of core.PRESETS) {
    assert.ok(preset.name && preset.blurb, `${preset.id} has a name and a blurb`);
    assert.deepEqual(Object.keys(preset.settings).sort(), core.PRESET_FEATURES.map((feature) => feature.key).sort(),
      `${preset.id} sets every real feature and nothing else`);
  }
  const balanced = core.presetSettings('balanced');
  for (const feature of core.PRESET_FEATURES) {
    const setting = core.presetFeatureSetting(feature);
    assert.equal(balanced[setting], core.CONFIG[setting], `balanced matches the CONFIG default for ${setting}`);
  }
  assert.equal(core.presetMatch(core.CONFIG), 'balanced', 'the default config reads back as the balanced preset');
  assert.equal(core.presetMatch({ ...core.CONFIG, maxDepth: 12, moveTimeMs: 350 }), 'custom', 'an unknown mix is custom');
  assert.deepEqual(core.LEGIT, { elo: null, skill: 20, slack: 40, miss: 0, label: 'Legit' },
    'presets never touch the honest human band');
});

test('presetProblems catches unknown features, duplicates and bad values', () => {
  const feature = core.PRESET_FEATURES.find((item) => item.key === 'maxDepth');
  const preset = { id: 'test', name: 'test', blurb: 'test', settings: { maxDepth: 12 } };
  assert.deepEqual(core.presetProblems(core.CONFIG, [preset], core.PRESET_FEATURES), []);
  assert.match(core.presetProblems(core.CONFIG, [{ ...preset, settings: { teleport: true } }], core.PRESET_FEATURES).join('\n'),
    /unknown feature: teleport/);
  assert.match(core.presetProblems(core.CONFIG, [{ ...preset, settings: { maxDepth: 99 } }], core.PRESET_FEATURES).join('\n'),
    /must be a whole number from 4 to 20/);
  assert.match(core.presetProblems(core.CONFIG, [{ ...preset, settings: { maxDepth: 12.5 } }], core.PRESET_FEATURES).join('\n'),
    /must be a whole number/);
  assert.match(core.presetProblems(core.CONFIG, [{ ...preset, settings: { blunderShield: 'yes' } }], core.PRESET_FEATURES).join('\n'),
    /must be a boolean/);
  assert.match(core.presetProblems(core.CONFIG, [preset, preset], core.PRESET_FEATURES).join('\n'),
    /preset listed twice: test/);
  assert.match(core.presetProblems(core.CONFIG, [preset], [{ key: 'maxDepth', label: 'depth', kind: 'int', min: 4, max: 20 }, { key: 'ghost', label: 'ghost', kind: 'bool' }]).join('\n'),
    /feature ghost has no real setting: ghost/);
  assert.equal(core.presetValueText(feature, 12), '12');
  assert.equal(core.presetValueText({ kind: 'bool' }, true), 'on');
  assert.equal(core.presetById('nope'), null);
});

test('applyPreset writes real settings and leaves unknown ids alone', () => {
  const cfg = { ...core.CONFIG };
  assert.equal(core.applyPreset(cfg, 'nope'), false);
  assert.deepEqual(cfg, core.CONFIG, 'an unknown id changes nothing');
  assert.equal(core.applyPreset(null, 'blitz'), false);
  assert.equal(core.applyPreset(cfg, 'blitz'), true);
  assert.equal(cfg.maxDepth, 12);
  assert.equal(cfg.moveTimeMs, 350);
  assert.equal(cfg.showLines, 2);
  assert.equal(cfg.candidateArrows, false);
  assert.equal(cfg.preset, 'blitz');
  assert.equal(core.applyPreset(cfg, 'study'), true);
  assert.equal(cfg.showLines, 4);
  assert.equal(cfg.candidateArrows, true);
  assert.equal(cfg.preset, 'study');
  assert.equal(core.applyPreset(cfg, 'afk'), true);
  assert.equal(cfg.stopAfterLosses, 0);
  assert.equal(cfg.pauseWhenHidden, false);
  assert.equal(cfg.preset, 'afk');
  assert.deepEqual(core.LEGIT, { elo: null, skill: 20, slack: 40, miss: 0, label: 'Legit' });
});

test('saved settings start from a known preset and explicit keys win', () => {
  const blitz = boot((store) => store.setItem(KEY, JSON.stringify({ preset: 'blitz' })));
  try {
    assert.equal(blitz.api.cfg.preset, 'blitz');
    assert.equal(blitz.api.cfg.maxDepth, 12);
    assert.equal(blitz.api.cfg.moveTimeMs, 350);
    assert.equal(blitz.api.cfg.showLines, 2);
    assert.equal(blitz.api.cfg.pauseWhenHidden, false);
    assert.equal(blitz.api.cfg.afkKeepAlive, true);
  } finally {
    blitz.stop();
  }
  const edited = boot((store) => store.setItem(KEY, JSON.stringify({ preset: 'blitz', maxDepth: 18 })));
  try {
    assert.equal(edited.api.cfg.maxDepth, 18, 'an explicit key beats the preset');
    assert.equal(edited.api.cfg.moveTimeMs, 350, 'the rest of the preset still applies');
    assert.equal(edited.api.cfg.preset, 'custom', 'the edit switches the label to custom');
  } finally {
    edited.stop();
  }
  const junk = boot((store) => store.setItem(KEY, JSON.stringify({ preset: 'nonsense' })));
  try {
    assert.equal(junk.api.cfg.preset, 'balanced', 'a junk preset id falls back to the real defaults');
    assert.equal(junk.api.cfg.maxDepth, 18);
  } finally {
    junk.stop();
  }
  const themed = boot((store) => store.setItem(KEY, JSON.stringify({ preset: 'blitz', theme: 'paper' })));
  try {
    assert.equal(themed.api.cfg.theme, 'paper');
    assert.equal(themed.api.cfg.preset, 'blitz', 'a theme choice is not a preset feature');
    assert.equal(themed.api.panel.panel.dataset.theme, 'paper');
  } finally {
    themed.stop();
  }
  const custom = boot((store) => store.setItem(KEY, JSON.stringify({ preset: 'custom' })));
  try {
    assert.equal(custom.api.cfg.preset, 'custom');
  } finally {
    custom.stop();
  }
});

test('the Tune view lists every preset and applying one updates the controls', () => {
  const { window, api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    const panel = api.panel;
    const box = panel.el.presets;
    const state = panel.el.presetState;
    const buttons = [...box.querySelectorAll('[data-preset-btn]')];
    const ids = ['balanced', 'study', 'club', 'sharp', 'bullet', 'blitz', 'rapid', 'classical', 'afk'];
    assert.deepEqual(buttons.map((btn) => btn.dataset.presetBtn), ids);
    assert.deepEqual(buttons.map((btn) => btn.querySelector('b').textContent), ids);
    for (const btn of buttons) {
      assert.equal(btn.title.includes('Sets the engine, pacing, board and session controls.'), true);
      assert.ok(btn.querySelector('span').textContent.length > 0, 'every preset shows its blurb');
    }
    const btn = (id) => box.querySelector(`[data-preset-btn="${id}"]`);
    assert.equal(state.textContent, 'balanced');
    assert.equal(state.dataset.state, 'ok');
    assert.equal(btn('balanced').getAttribute('aria-pressed'), 'true');
    assert.equal(btn('blitz').getAttribute('aria-pressed'), 'false');
    const click = (node) => node.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    const toggle = (key) => panel.panel.querySelector(`[data-toggle="${key}"]`);

    click(btn('blitz'));
    assert.equal(api.cfg.preset, 'blitz');
    assert.equal(api.cfg.maxDepth, 12);
    assert.equal(api.cfg.moveTimeMs, 350);
    assert.equal(api.cfg.humanSlackCp, 60);
    assert.equal(api.cfg.showLines, 2);
    assert.equal(api.cfg.minThinkMs, 250);
    assert.equal(api.cfg.maxThinkMs, 900);
    assert.equal(api.cfg.clockFloorSeconds, 6);
    assert.equal(api.cfg.candidateArrows, false);
    assert.equal(api.cfg.arrowScores, false);
    assert.equal(panel.el.depthInput.value, '12');
    assert.equal(panel.el.movetime.value, '350');
    assert.equal(panel.el.slack.value, '60');
    assert.equal(panel.el.showLines.value, '2');
    assert.equal(panel.el.mint.value, '250');
    assert.equal(panel.el.maxt.value, '900');
    assert.equal(toggle('candidateArrows').getAttribute('aria-checked'), 'false');
    assert.equal(toggle('arrows').getAttribute('aria-checked'), 'true');
    assert.equal(state.textContent, 'blitz');
    assert.equal(state.dataset.state, 'ok');
    assert.match(state.title, /^Active preset: blitz/);
    assert.equal(btn('blitz').getAttribute('aria-pressed'), 'true');
    assert.equal(btn('balanced').getAttribute('aria-pressed'), 'false');
    assert.equal(JSON.parse(window.localStorage.getItem(KEY)).preset, 'blitz');
    assert.equal(JSON.parse(window.localStorage.getItem(KEY)).maxDepth, 12);

    click(panel.el.themeToggle);
    assert.equal(api.cfg.theme, 'paper');
    assert.equal(api.cfg.preset, 'blitz', 'changing the theme keeps the active preset');
    assert.equal(state.textContent, 'blitz');
    click(panel.el.themeToggle);
    assert.equal(api.cfg.theme, 'carbon');

    click(toggle('arrows'));
    assert.equal(api.cfg.arrows, false);
    assert.equal(api.cfg.preset, 'custom');
    assert.equal(state.textContent, 'custom');
    assert.equal(state.dataset.state, 'custom');
    assert.equal(state.title, 'Custom settings: no preset matches the current values');
    for (const btn of buttons) assert.equal(btn.getAttribute('aria-pressed'), 'false');
    assert.equal(JSON.parse(window.localStorage.getItem(KEY)).preset, 'custom');

    click(btn('club'));
    assert.equal(api.cfg.preset, 'club');
    assert.equal(api.cfg.maxDepth, 16);
    assert.equal(api.cfg.moveTimeMs, 1000);
    assert.equal(api.cfg.humanSlackCp, 60);
    assert.equal(api.cfg.arrows, true, 'applying a preset restores the covered settings');
    assert.equal(api.cfg.candidateArrows, false);
    assert.equal(panel.el.depthInput.value, '16');
    assert.equal(state.textContent, 'club');
    assert.equal(btn('club').getAttribute('aria-pressed'), 'true');

    click(toggle('playHidden'));
    assert.equal(api.cfg.pauseWhenHidden, true);
    assert.equal(toggle('playHidden').getAttribute('aria-checked'), 'false');
    assert.equal(api.cfg.preset, 'custom');
    assert.equal(state.textContent, 'custom');

    click(btn('study'));
    assert.equal(api.cfg.preset, 'study');
    assert.equal(api.cfg.pauseWhenHidden, false);
    assert.equal(toggle('playHidden').getAttribute('aria-checked'), 'true');
    assert.equal(api.cfg.showLines, 4);
    assert.equal(panel.el.showLines.value, '4');
    assert.equal(state.textContent, 'study');

    panel.el.depthInput.value = '17';
    panel.el.depthInput.dispatchEvent(new window.Event('change', { bubbles: true }));
    assert.equal(api.cfg.maxDepth, 17);
    assert.equal(api.cfg.preset, 'custom');
    assert.equal(state.textContent, 'custom');
    assert.equal(JSON.parse(window.localStorage.getItem(KEY)).maxDepth, 17);
    assert.equal(JSON.parse(window.localStorage.getItem(KEY)).preset, 'custom');

    assert.equal(panel.applyPreset('nope'), false);
    assert.equal(panel.applyPreset('afk'), true);
    assert.equal(api.cfg.preset, 'afk');
    assert.equal(api.cfg.stopAfterLosses, 0);
    assert.equal(api.cfg.maxThinkMs, 5200);
    assert.equal(panel.el.stopLosses.value, '0');
    assert.equal(panel.el.maxt.value, '5200');
    assert.equal(state.textContent, 'afk');
  } finally {
    stop();
  }
});

test('the eval graph marks key moments and clears them on a new game', () => {
  const { api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    const panel = api.panel;
    api.state.autoPlay = false;
    panel.setTab('live');
    const render = (evalText, ply, moveLog = []) => panel.render({
      analysis: { lines: [{ evalText, bestSan: 'Nf3', depth: 12, sanLine: 'Nf3 d5' }] },
      ply,
      moveLog,
      status: 'idle',
      warn: '',
      autoPlay: false
    });
    const points = () => panel.el.egLine.getAttribute('points').trim().split(/\s+/).length;

    render('+0.20', 2);
    assert.equal(points(), 1);
    render('+3.00', 4, [{ ply: 4, loss: 120 }]);
    assert.equal(points(), 2);
    assert.equal(panel.el.egMarks.querySelectorAll('.eg-mark').length, 1);
    assert.equal(panel.el.egMarks.querySelector('.eg-mark').getAttribute('class'), 'eg-mark bad');
    render('-1.50', 6, [{ ply: 4, loss: 120 }, { ply: 6, loss: 60 }, { ply: 2, loss: 10 }]);
    assert.equal(points(), 3);
    const marks = [...panel.el.egMarks.querySelectorAll('.eg-mark')];
    assert.equal(marks.length, 2, 'a 10 cp move is not a key moment');
    assert.deepEqual(marks.map((mark) => mark.getAttribute('class')), ['eg-mark bad', 'eg-mark warn']);
    for (const mark of marks) {
      assert.equal(mark.getAttribute('x1'), mark.getAttribute('x2'));
      assert.equal(mark.getAttribute('y1'), '40');
      assert.equal(mark.getAttribute('y2'), '46');
    }
    assert.equal(panel.el.evalGraph.dataset.marks, '2');
    assert.match(panel.el.evalGraph.getAttribute('aria-label'), /3 scored positions, 2 key moments/);

    render('-1.50', 6, [{ ply: 4, loss: 120 }, { ply: 6, loss: 60 }]);
    assert.equal(points(), 3, 'the same score on the same ply does not add a point');

    render('+0.20', 0);
    assert.equal(points(), 1, 'a new game starts a new line');
    assert.equal(panel.el.egMarks.children.length, 0);
    assert.equal(panel.el.evalGraph.dataset.marks, '0');
    assert.doesNotMatch(panel.el.evalGraph.getAttribute('aria-label'), /key moment/);

    render('+0.20', 4, [{ ply: 4, loss: 120 }]);
    panel.render({ analysis: { lines: [] }, ply: 0, status: 'idle', warn: '' });
    assert.equal(panel.el.evalGraph.dataset.state, 'idle');
    assert.equal(panel.el.evalGraph.dataset.marks, '0');
    assert.equal(panel.el.egMarks.children.length, 0);
    assert.equal(panel.el.evalGraph.getAttribute('aria-label'), 'Winning chances over the game: waiting for a board');
  } finally {
    stop();
  }
});

test('the preset docs are generated from the code and the agent check reports them', () => {
  assert.deepEqual([...presets.presetProblems(ROOT).problems], []);
  assert.deepEqual(presets.checkPresetDocs(ROOT), {
    name: 'preset_features',
    ok: true,
    detail: '9 presets match the real settings and docs/PRESETS.md'
  });
  const docs = read('docs/PRESETS.md');
  assert.ok(docs.includes(presets.START) && docs.includes(presets.END), 'the docs carry the generated table markers');
  for (const id of ['balanced', 'study', 'club', 'sharp', 'bullet', 'blitz', 'rapid', 'classical', 'afk']) {
    assert.ok(docs.includes(`\`${id}\``), `docs/PRESETS.md names ${id}`);
  }
  for (const label of ['target Elo', 'blunder shield', 'play while hidden', 'auto-save PGN', 'tilt guard', 'game cap']) {
    assert.ok(docs.includes(label), `docs/PRESETS.md lists the real feature ${label}`);
  }
  assert.ok(docs.includes('`pauseWhenHidden` (shown inverted)'), 'the inverted setting is named in the table');
  assert.deepEqual(presets.syncPresetDocs(ROOT, { dryRun: true }), {
    ok: true,
    changed: false,
    detail: 'docs/PRESETS.md already matches the presets'
  });
  const loaded = presets.loadPresetConfig(ROOT);
  assert.equal(loaded.PROFILE.credit, 'made by players');
  assert.equal(presets.presetDocsBlock(ROOT).ok, true);
});

test('a missing, stale or broken preset table is reported and repaired', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cw-presets-'));
  try {
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'src', '10-config.js'), path.join(dir, 'src', '10-config.js'));
    fs.copyFileSync(path.join(ROOT, 'src', '20-utils.js'), path.join(dir, 'src', '20-utils.js'));
    assert.deepEqual(presets.checkPresetDocs(dir), {
      name: 'preset_features',
      ok: false,
      detail: 'docs/PRESETS.md is missing'
    });
    assert.deepEqual(presets.syncPresetDocs(dir, { dryRun: true }), {
      ok: true,
      changed: true,
      detail: 'would create docs/PRESETS.md with the preset table'
    });
    assert.equal(fs.existsSync(path.join(dir, 'docs', 'PRESETS.md')), false, 'a dry run writes nothing');
    assert.deepEqual(presets.syncPresetDocs(dir), {
      ok: true,
      changed: true,
      detail: 'created docs/PRESETS.md with the preset table'
    });
    assert.equal(presets.checkPresetDocs(dir).ok, true);
    const file = path.join(dir, 'docs', 'PRESETS.md');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('| `balanced` | the default human-paced play |', '| `balanced` | old text |'));
    assert.deepEqual(presets.checkPresetDocs(dir), {
      name: 'preset_features',
      ok: false,
      detail: 'docs/PRESETS.md is stale: the preset table does not match the presets'
    });
    assert.deepEqual(presets.syncPresetDocs(dir), {
      ok: true,
      changed: true,
      detail: 'updated the preset table in docs/PRESETS.md'
    });
    assert.equal(presets.checkPresetDocs(dir).ok, true);
    const bad = path.join(dir, 'src', '10-config.js');
    const source = fs.readFileSync(bad, 'utf8');
    const needle = "    id: 'blitz',\n    name: 'blitz',\n    blurb: 'fast search and short delays for blitz',\n    settings: {\n      targetElo: 0,";
    assert.ok(source.includes(needle), 'the fixture can break the blitz preset');
    fs.writeFileSync(bad, source.replace(needle,
      "    id: 'blitz',\n    name: 'blitz',\n    blurb: 'fast search and short delays for blitz',\n    settings: {\n      teleport: true,\n      targetElo: 0,"));
    const broken = presets.checkPresetDocs(dir);
    assert.equal(broken.ok, false);
    assert.match(broken.detail, /^preset problem: preset blitz uses unknown feature: teleport/);
    const failed = presets.syncPresetDocs(dir);
    assert.equal(failed.ok, false);
    assert.equal(failed.changed, false);
    assert.match(failed.detail, /^preset problem: preset blitz uses unknown feature: teleport/);
    fs.writeFileSync(bad, 'const broken = ;');
    assert.match(presets.checkPresetDocs(dir).detail, /^preset problem: could not read src\/10-config.js/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the repo agent syncs a stale preset table through sync_preset_docs', () => {
  const root = makeFixture();
  try {
    const file = path.join(root, 'docs', 'PRESETS.md');
    fs.rmSync(file);
    const dry = JSON.parse(cli(root, ['run', '--dry-run', '--json']));
    const check = dry.observation.checks.find((item) => item.name === 'preset_features');
    assert.equal(check.ok, false);
    assert.equal(check.detail, 'docs/PRESETS.md is missing');
    assert.equal(dry.chosen.kind, 'sync_preset_docs');
    assert.equal(dry.chosen.context, 'docs/PRESETS.md');
    assert.equal(dry.chosen.base, 0.62);
    assert.equal(dry.chosen.title, 'sync the preset docs');
    assert.equal(dry.chosen.expected, 'the preset docs match the real settings and presets');
    assert.equal(dry.result.changed, true);
    assert.equal(dry.result.detail, 'would create docs/PRESETS.md with the preset table');
    assert.equal(fs.existsSync(file), false, 'a dry run writes nothing');

    const real = JSON.parse(cli(root, ['run', '--json']));
    assert.equal(real.chosen.kind, 'sync_preset_docs');
    assert.equal(real.result.ok, true);
    assert.equal(real.result.changed, true);
    assert.equal(real.result.detail, 'created docs/PRESETS.md with the preset table');
    assert.ok(fs.existsSync(file));
    const memory = JSON.parse(fs.readFileSync(path.join(root, '.agent', 'memory.json'), 'utf8'));
    assert.equal(memory.stats.sync_preset_docs.wins, 1);
    assert.equal(memory.stats.sync_preset_docs.tries, 1);

    const after = JSON.parse(cli(root, ['run', '--dry-run', '--json']));
    const afterCheck = after.observation.checks.find((item) => item.name === 'preset_features');
    assert.equal(afterCheck.ok, true);
    assert.equal(afterCheck.detail, '9 presets match the real settings and docs/PRESETS.md');
    assert.deepEqual(after.observation.checks.filter((item) => !item.ok), []);
    assert.equal(after.chosen.kind, 'record_observation');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the public profile carries the neutral credit and one repo slug', () => {
  assert.deepEqual(core.PROFILE, {
    name: 'CHESS WRAITH',
    repo: 'ezurinho/chess-wraith',
    credit: 'made by players'
  });
  assert.equal(core.UPDATE_REPO, core.PROFILE.repo);
  assert.equal(core.ENGINE_MIRROR, `https://cdn.jsdelivr.net/gh/${core.PROFILE.repo}@v${core.VERSION}/vendor`);
  const html = readSrc('81-panel-html.js');
  assert.ok(html.includes('${PROFILE.credit}'), 'the footer reads the profile credit');
  assert.equal(html.includes('made by ezur'), false, 'the panel no longer carries a personal credit');
  const panel = readSrc('82-panel.js');
  assert.equal(/made by ezur/.test(panel), false);
  assert.equal(panel.includes('${PROFILE.credit}'), false);
  const agent = readSrc('agent.js');
  assert.ok(agent.includes("const AGENT_REPO = (typeof PROFILE !== 'undefined' && PROFILE && PROFILE.repo) ? PROFILE.repo"));
  const { api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    assert.equal(api.panel.panel.querySelector('.made').textContent, 'made by players');
    assert.equal(api.panel.el.presetsCard.querySelector('.card-t').textContent, 'Presets');
  } finally {
    stop();
  }
});

test('the real repo passes the preset checks and the round docs are in place', () => {
  const report = JSON.parse(cli(ROOT, ['run', '--dry-run', '--json']));
  const failing = report.observation.checks.filter((item) => !item.ok);
  assert.deepEqual(failing, [], `failing checks: ${failing.map((item) => `${item.name}: ${item.detail}`).join('; ')}`);
  const presetCheck = report.observation.checks.find((item) => item.name === 'preset_features');
  assert.equal(presetCheck.ok, true);
  assert.equal(presetCheck.detail, '9 presets match the real settings and docs/PRESETS.md');
  assert.equal(report.observation.version, VERSION);
  assert.equal(report.chosen.kind, 'record_observation');
  const readme = read('README.md');
  for (const word of ['docs/PRESETS.md', 'preset_features', 'sync the preset docs', 'Setup for a new user', 'made by players', 'round165.test.js']) {
    assert.ok(readme.includes(word), `README should mention ${word}`);
  }
  const note = read(`docs/research/round-${VERSION}.md`);
  assert.ok(note.includes(VERSION), 'the round note names the version');
  assert.ok(read('CHANGELOG.md').includes(`## ${VERSION} `), 'CHANGELOG opens with this version');
  const researchRow = (read('docs/research.md').match(/^\| Tests \|.*$/m) || [''])[0];
  const files = fs.readdirSync(path.join(ROOT, 'tests', 'unit')).filter((name) => name.endsWith('.test.js'));
  const tests = files.reduce((total, name) => total + (fs.readFileSync(path.join(ROOT, 'tests', 'unit', name), 'utf8').match(/^test\(/gm) || []).length, 0);
  assert.ok(researchRow.includes(`| Tests | ${files.length} files | ${tests} tests in ${files.length} files`),
    'docs/research.md carries the current test count');
});
