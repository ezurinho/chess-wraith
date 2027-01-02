// Round 168: the 1.167.0 Midnight Scoresheet polish. The clock card reads the
// FIDE time class and offers the matching preset, and the graph jumps to the
// next or previous key moment with N / Shift+N (or Shift+arrows) beside the
// J / K position stepping. Presets stay synced with the real feature list.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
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
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const utils = loadFragments(['20-utils.js'], '{ fideTimeClass }');
const CORE_EXPORT = `{
  CONFIG, PRESETS, PRESET_FEATURES, LEGIT, PROFILE, VERSION, UPDATE_REPO, ENGINE_MIRROR,
  presetById, presetFeatureSetting, presetFeatureShown, presetSettings,
  presetMatch, presetProblems, presetValueText, applyPreset
}`;
const core = loadFragments(['10-config.js', '20-utils.js'], CORE_EXPORT);

function boot(seed) {
  return bootSource(FRAGMENTS.map(readSrc).join('\n'), seed ? { seed } : {});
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

test('fideTimeClass maps a clock to bullet, blitz, rapid or classical', () => {
  assert.equal(utils.fideTimeClass(60), 'bullet');
  assert.equal(utils.fideTimeClass(179), 'bullet');
  assert.equal(utils.fideTimeClass(180), 'blitz');
  assert.equal(utils.fideTimeClass(300), 'blitz');
  assert.equal(utils.fideTimeClass(599), 'blitz');
  assert.equal(utils.fideTimeClass(600), 'rapid');
  assert.equal(utils.fideTimeClass(900), 'rapid');
  assert.equal(utils.fideTimeClass(3599), 'rapid');
  assert.equal(utils.fideTimeClass(3600), 'classical');
  assert.equal(utils.fideTimeClass(7200), 'classical');
  for (const bad of [0, -5, NaN, '', null, undefined, 'junk']) {
    assert.equal(utils.fideTimeClass(bad), '', `no class for ${String(bad)}`);
  }
});

test('the clock card reads the time class and applies the matching preset', () => {
  const { window, api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    const panel = api.panel;
    api.state.autoPlay = false;
    panel.setTab('live');
    const render = (clockPeak, clock = clockPeak) => panel.render({
      analysis: { lines: [{ evalText: '+0.20', bestSan: 'Nf3', depth: 12, sanLine: 'Nf3 d5' }] },
      fen: START_FEN,
      ply: 2,
      moveLog: [],
      status: 'idle',
      warn: '',
      autoPlay: false,
      clock,
      clockPeak,
      clockPlan: { active: true, state: 'ok', clock, moveMs: 800, reserve: 12 }
    });
    const click = (node) => node.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    const cls = () => panel.el.clockClass.textContent;
    const button = () => panel.el.clockPreset;

    render(900);
    assert.equal(cls(), 'rapid');
    assert.equal(button().hidden, false);
    assert.equal(button().disabled, false);
    assert.equal(button().textContent, 'use rapid preset');
    assert.equal(button().dataset.preset, 'rapid');
    assert.match(button().title, /Apply the rapid preset/);
    click(button());
    assert.equal(api.cfg.preset, 'rapid');
    assert.equal(api.cfg.maxDepth, 16);
    assert.equal(api.cfg.moveTimeMs, 1500);
    assert.equal(api.cfg.multiPv, 6);
    assert.equal(api.cfg.humanSlackCp, 35);
    assert.equal(panel.el.presetState.textContent, 'rapid');
    assert.equal(JSON.parse(window.localStorage.getItem(KEY)).preset, 'rapid');
    render(900);
    assert.equal(cls(), 'rapid');
    assert.equal(button().hidden, true, 'the button hides when the active preset already matches');

    render(180);
    assert.equal(cls(), 'blitz');
    assert.equal(button().textContent, 'use blitz preset');
    click(button());
    assert.equal(api.cfg.preset, 'blitz');
    assert.equal(api.cfg.maxDepth, 12);
    assert.equal(api.cfg.moveTimeMs, 350);

    render(3600);
    assert.equal(cls(), 'classical');
    assert.equal(button().textContent, 'use classical preset');
    click(button());
    assert.equal(api.cfg.preset, 'classical');
    assert.equal(api.cfg.maxDepth, 20);
    assert.equal(api.cfg.moveTimeMs, 2500);

    render(60);
    assert.equal(cls(), 'bullet');
    assert.equal(button().textContent, 'use bullet preset');
    click(button());
    assert.equal(api.cfg.preset, 'bullet');
    assert.equal(api.cfg.maxDepth, 10);
    assert.equal(api.cfg.moveTimeMs, 250);
    render(60);
    assert.equal(button().hidden, true, 'bullet preset matches the bullet clock');

    render(0, 0);
    assert.equal(cls(), '–');
    assert.equal(button().hidden, true);
    assert.equal(button().dataset.preset, '');
    assert.equal(button().textContent, '');

    api.state.clockPeak = 900;
    assert.equal(api.statusView().clockPeak, 900, 'statusView carries the clock peak');
  } finally {
    stop();
  }
});

test('the graph jumps to key moments with N and steps with J and K', () => {
  const { window, api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    const panel = api.panel;
    api.state.autoPlay = false;
    panel.setTab('live');
    const render = (evalText, ply, moveLog) => panel.render({
      analysis: { lines: [{ evalText, bestSan: 'Nf3', depth: 12, sanLine: 'Nf3 d5' }] },
      fen: START_FEN,
      ply,
      moveLog,
      status: 'idle',
      warn: '',
      autoPlay: false
    });
    const e4 = { ply: 2, side: 'w', san: 'e4', loss: 70 };
    const qh5 = { ply: 4, side: 'w', san: 'Qh5', loss: 120 };
    const nf6 = { ply: 6, side: 'b', san: 'Nf6', loss: 30 };
    const bb5 = { ply: 8, side: 'w', san: 'Bb5', loss: 90 };
    const oo = { ply: 10, side: 'w', san: 'O-O', loss: 10 };
    render('+0.20', 2, [e4]);
    render('+3.00', 4, [e4, qh5]);
    render('-1.50', 6, [e4, qh5, nf6]);
    render('+0.50', 8, [e4, qh5, nf6, bb5]);
    render('+1.10', 10, [e4, qh5, nf6, bb5, oo]);
    const graph = panel.el.evalGraph;
    const press = (key, extra = {}) => {
      const event = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra });
      graph.dispatchEvent(event);
      return event.defaultPrevented;
    };
    assert.match(graph.getAttribute('aria-keyshortcuts'), /ArrowLeft/);
    assert.match(graph.getAttribute('aria-keyshortcuts'), /Shift\+N/);
    assert.match(graph.getAttribute('aria-keyshortcuts'), /J K/);

    assert.equal(press('ArrowRight'), true);
    assert.equal(panel.pickedPly, 2);
    press('j');
    assert.equal(panel.pickedPly, 4);
    press('J');
    assert.equal(panel.pickedPly, 6);
    press('k');
    assert.equal(panel.pickedPly, 4);
    press('K');
    assert.equal(panel.pickedPly, 2);
    press('Home');
    assert.equal(panel.pickedPly, 2);
    press('End');
    assert.equal(panel.pickedPly, 10);
    assert.equal(press('x'), false, 'other keys are left alone');
    assert.equal(press('Escape'), true);
    assert.equal(panel.pickedPly, null);

    assert.equal(press('n'), true);
    assert.equal(panel.pickedPly, 2, 'N starts at the first key moment');
    assert.equal(panel.el.egPick.textContent, '1. e4 · mistake · -70 cp');
    press('n');
    assert.equal(panel.pickedPly, 4);
    press('n');
    assert.equal(panel.pickedPly, 8, 'the 30 cp move is not a key moment');
    press('n');
    assert.equal(panel.pickedPly, 2, 'N wraps back to the first key moment');
    press('N', { shiftKey: true });
    assert.equal(panel.pickedPly, 8, 'Shift+N wraps to the last key moment');
    press('N', { shiftKey: true });
    assert.equal(panel.pickedPly, 4);
    press('N', { shiftKey: true });
    assert.equal(panel.pickedPly, 2);

    press('Escape');
    press('ArrowRight');
    press('ArrowRight');
    assert.equal(panel.pickedPly, 4);
    press('ArrowLeft');
    assert.equal(panel.pickedPly, 2);
    press('ArrowRight', { shiftKey: true });
    assert.equal(panel.pickedPly, 4, 'Shift+ArrowRight jumps to the next key moment');
    press('ArrowRight', { shiftKey: true });
    assert.equal(panel.pickedPly, 8);
    press('ArrowRight', { shiftKey: true });
    assert.equal(panel.pickedPly, 2, 'Shift+ArrowRight wraps to the first key moment');
    press('ArrowLeft', { shiftKey: true });
    assert.equal(panel.pickedPly, 8, 'Shift+ArrowLeft wraps to the last key moment');
    press('ArrowLeft', { shiftKey: true });
    assert.equal(panel.pickedPly, 4);
    press('ArrowLeft');
    assert.equal(panel.pickedPly, 2);
    press('ArrowRight');
    press('ArrowRight');
    assert.equal(panel.pickedPly, 6, 'the 30 cp move is a scored position');
    press('n');
    assert.equal(panel.pickedPly, 8, 'N moves forward from a position between key moments');
    press('N', { shiftKey: true });
    assert.equal(panel.pickedPly, 4, 'Shift+N moves back from a position between key moments');

    render('+1.10', 10, [oo]);
    const before = panel.pickedPly;
    assert.equal(press('n'), false, 'N does nothing when there is no key moment');
    assert.equal(panel.pickedPly, before);
    assert.equal(panel.el.egMoments.hidden, true);
  } finally {
    stop();
  }
});

test('the 1.167 clock preset and shortcut CSS and markup stay flat', () => {
  const css = readSrc('80-panel-css.js');
  const html = readSrc('81-panel-html.js');
  const panel = readSrc('82-panel.js');
  const status = readSrc('93-status.js');
  const utilsSrc = readSrc('20-utils.js');

  for (const piece of [
    '.clock-preset{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;margin-top:8px;height:26px;padding:0 10px;border-radius:999px;border:1px solid var(--line-strong);background:var(--surface-2);font:600 11px/1 var(--font-ui);color:var(--ink-2);cursor:pointer;transition:border-color .15s,background .15s}',
    '.clock-preset[hidden]{display:none}',
    '.clock-preset:hover{border-color:var(--acc);background:var(--acc-dim);color:var(--ink)}',
    '.clock-preset:focus-visible{outline:2px solid var(--acc);outline-offset:2px}',
    '.panel[data-theme="paper"] .clock-preset{background:var(--surface-2);border-color:var(--line-strong);color:var(--ink-2)}',
    '.panel[data-theme="paper"] .clock-preset:hover{background:var(--acc-dim);border-color:var(--acc);color:var(--ink)}'
  ]) {
    assert.ok(css.includes(piece), `CSS should carry ${piece}`);
  }
  const tail = css.slice(css.indexOf('/* 1.167:'));
  assert.ok(tail.length > 0, 'the 1.167 CSS section exists');
  assert.equal(/#[0-9a-f]{3,8}\b/i.test(tail), false, 'the 1.167 CSS uses theme tokens, not fixed hex');
  for (const banned of ['linear-gradient', 'radial-gradient', 'repeating-linear-gradient',
    'drop-shadow', 'text-shadow', 'nt-glow', '--ink-dim', 'text-transform: uppercase',
    'transition: all', 'transition:all']) {
    assert.equal(css.includes(banned), false, `the panel CSS should not use ${banned}`);
  }

  assert.ok(html.includes('<div class="row"><span>time class</span><b data-el="clockClass">–</b></div>'));
  assert.ok(html.includes('<button class="clock-preset" type="button" data-el="clockPreset" hidden></button>'));
  assert.ok(html.includes('aria-keyshortcuts="ArrowLeft ArrowRight Home End Escape J K N Shift+N Shift+ArrowLeft Shift+ArrowRight"'));
  assert.ok(utilsSrc.includes('function fideTimeClass(seconds) {'));
  assert.ok(status.includes('clockPeak: state.clockPeak,'));
  for (const piece of [
    '#keyMomentPlies() {',
    "lower === 'j'",
    "lower === 'k'",
    "lower === 'n'",
    'fideTimeClass(Number(v.clockPeak) || Number(v.clock))',
    "this.el.clockPreset.textContent = usePreset ? `use ${usePreset} preset` : '';",
    'this.el.clockPreset.dataset.preset = usePreset;',
    'if (id) this.applyPreset(id);'
  ]) {
    assert.ok(panel.includes(piece), `the panel script should carry ${piece}`);
  }
});

test('the nine presets stay synced with the real feature list and docs', () => {
  assert.deepEqual([...presets.presetProblems(ROOT).problems], []);
  assert.deepEqual(core.PRESETS.map((preset) => preset.id),
    ['balanced', 'study', 'club', 'sharp', 'bullet', 'blitz', 'rapid', 'classical', 'afk']);
  const featureKeys = core.PRESET_FEATURES.map((feature) => feature.key).sort();
  for (const preset of core.PRESETS) {
    assert.deepEqual(Object.keys(preset.settings).sort(), featureKeys,
      `${preset.id} sets every real feature and nothing else`);
  }
  const missingFeature = core.PRESET_FEATURES.filter((feature) => feature.key !== 'threatMarks');
  assert.match(core.presetProblems(core.CONFIG, core.PRESETS, missingFeature).join('\n'),
    /preset balanced uses unknown feature: threatMarks/,
    'a preset using a feature missing from the real list fails validation');
  const base = core.presetSettings('classical');
  assert.match(core.presetProblems(core.CONFIG, [
    { id: 'bad', name: 'bad', blurb: 'bad', settings: { ...base, teleport: true } }
  ], core.PRESET_FEATURES).join('\n'), /preset bad uses unknown feature: teleport/);
  assert.deepEqual(presets.checkPresetDocs(ROOT), {
    name: 'preset_features',
    ok: true,
    detail: '9 presets match the real settings and docs/PRESETS.md'
  });
  const docs = read('docs/PRESETS.md');
  const table = docs.slice(docs.indexOf('### Presets'), docs.indexOf('### Feature matrix'));
  assert.equal(table.split('\n').filter((line) => /^\| `/.test(line)).length, 9, 'docs/PRESETS.md lists nine presets');
  assert.deepEqual(presets.syncPresetDocs(ROOT, { dryRun: true }), {
    ok: true,
    changed: false,
    detail: 'docs/PRESETS.md already matches the presets'
  });
});

test('the real repo passes every agent check and the 1.167.0 docs are in place', () => {
  const report = JSON.parse(cli(ROOT, ['run', '--dry-run', '--json']));
  const failing = report.observation.checks.filter((item) => !item.ok);
  assert.deepEqual(failing, [], `failing checks: ${failing.map((item) => `${item.name}: ${item.detail}`).join('; ')}`);
  const presetCheck = report.observation.checks.find((item) => item.name === 'preset_features');
  assert.equal(presetCheck.ok, true);
  assert.equal(presetCheck.detail, '9 presets match the real settings and docs/PRESETS.md');
  assert.equal(report.observation.version, VERSION);
  assert.equal(report.chosen.kind, 'record_observation');

  const readme = read('README.md');
  for (const word of ['time class', 'use rapid preset', 'Shift+N', 'Home / End', 'Escape',
    'docs/PRESETS.md', 'made by players', 'round168.test.js']) {
    assert.ok(readme.includes(word), `README should mention ${word}`);
  }
  const panelDocs = read('docs/PANEL.md');
  for (const word of ['time class', 'use rapid preset', 'Shift+N', 'key moment']) {
    assert.ok(panelDocs.includes(word), `docs/PANEL.md should mention ${word}`);
  }
  assert.ok(read('docs/VERIFY.md').includes('(1.167.0)'), 'docs/VERIFY.md has a 1.167.0 section');
  const note = read('docs/research/round-1.167.0.md');
  assert.ok(note.includes('1.167.0'), 'the 1.167.0 round note names its version');
  for (const source of ['chessanalyzer.xyz', 'chess12.com', 'timbrica.com', 'rooksense.com']) {
    assert.ok(note.includes(source), `the 1.167.0 research note cites ${source}`);
  }
  assert.ok(read(`docs/research/round-${VERSION}.md`).includes(VERSION), 'the current round note names the version');
  assert.ok(read('CHANGELOG.md').includes(`## ${VERSION} `), 'CHANGELOG opens with this version');
  const researchRow = (read('docs/research.md').match(/^\| Tests \|.*$/m) || [''])[0];
  const files = fs.readdirSync(path.join(ROOT, 'tests', 'unit')).filter((name) => name.endsWith('.test.js'));
  const tests = files.reduce((total, name) => total + (fs.readFileSync(path.join(ROOT, 'tests', 'unit', name), 'utf8').match(/^test\(/gm) || []).length, 0);
  assert.ok(researchRow.includes(`| Tests | ${files.length} files | ${tests} tests in ${files.length} files`),
    'docs/research.md carries the current test count');
});
