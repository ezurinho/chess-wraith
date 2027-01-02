// Round 167: the 1.166.0 Midnight Scoresheet polish. The verdict card reads
// material from the board, the Moves card rows pick their scored position on
// the eval graph, and the focusable graph steps with the arrow keys, Home,
// End and Escape. Presets stay synced with the real feature list.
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

const utils = loadFragments(['20-utils.js'], '{ materialBalance }');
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

test('materialBalance reads the board from the FEN and counts promotions as the new piece', () => {
  assert.deepEqual(utils.materialBalance(START_FEN),
    { white: 39, black: 39, diff: 0, side: '', text: 'even' });
  assert.deepEqual(utils.materialBalance('rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'),
    { white: 39, black: 30, diff: 9, side: 'white', text: 'white +9' });
  assert.deepEqual(utils.materialBalance('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w KQkq - 0 1'),
    { white: 34, black: 39, diff: -5, side: 'black', text: 'black +5' });
  assert.deepEqual(utils.materialBalance('4k3/8/8/8/8/8/8/QQ2K3 w - - 0 1'),
    { white: 18, black: 0, diff: 18, side: 'white', text: 'white +18' });
  assert.deepEqual(utils.materialBalance('4k3/pp4pp/8/8/8/8/PP4PP/4K3 w - - 0 1'),
    { white: 4, black: 4, diff: 0, side: '', text: 'even' });
  assert.deepEqual(utils.materialBalance('4k3/8/8/8/8/8/8/2B1K1N1 w - - 0 1'),
    { white: 6, black: 0, diff: 6, side: 'white', text: 'white +6' });
  assert.deepEqual(utils.materialBalance('4k3/8/8/8/8/8/8/4K2n w - - 0 1'),
    { white: 0, black: 3, diff: -3, side: 'black', text: 'black +3' });
  for (const bad of ['', null, undefined, 'not a fen', '8/8/8/8/8/8/8/8 w - - 0 1']) {
    assert.deepEqual(utils.materialBalance(bad),
      { white: 0, black: 0, diff: 0, side: '', text: 'no board' }, `bad fen: ${bad}`);
  }
});

test('the verdict card shows the material read and names it in the label', () => {
  const { api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    const panel = api.panel;
    api.state.autoPlay = false;
    panel.setTab('live');
    const render = (fen, evalText = '+0.20') => panel.render({
      analysis: { lines: [{ evalText, bestSan: 'Nf3', depth: 12, sanLine: 'Nf3 d5' }] },
      fen,
      ply: 2,
      moveLog: [],
      status: 'idle',
      warn: '',
      autoPlay: false
    });
    const material = () => panel.el.verdictMaterial;

    render(START_FEN);
    assert.equal(material().textContent, 'material · even');
    assert.equal(material().dataset.side, '');
    assert.match(panel.el.verdict.getAttribute('aria-label'), /\. Material even\.$/);

    render('rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    assert.equal(material().textContent, 'material · white +9');
    assert.equal(material().dataset.side, 'white');
    assert.match(panel.el.verdict.getAttribute('aria-label'), /Material white \+9\.$/);

    render('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w KQkq - 0 1');
    assert.equal(material().textContent, 'material · black +5');
    assert.equal(material().dataset.side, 'black');
    assert.match(panel.el.verdict.getAttribute('aria-label'), /Material black \+5\.$/);

    render('', '+0.20');
    assert.equal(material().textContent, 'material · –');
    assert.equal(material().dataset.side, '');
    assert.equal(panel.el.verdict.getAttribute('aria-label').includes('Material'), false);

    const view = api.statusView();
    assert.equal(typeof view.fen, 'string', 'statusView carries the board FEN');
    if (api.state.snapshot) assert.equal(view.fen, api.state.snapshot.fen);
  } finally {
    stop();
  }
});

test('clicking a move row picks its graph point and the graph steps with the keyboard', () => {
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
    const nf6 = { ply: 6, side: 'b', san: 'Nf6', loss: 60 };
    const late = { ply: 8, side: 'w', san: 'Bb5', loss: 20 };
    render('+0.20', 2, [e4]);
    render('+3.00', 4, [e4, qh5]);
    render('-1.50', 6, [e4, qh5, nf6, late]);
    const row = (ply) => panel.el.moveLog.querySelector(`.mlrow[data-ply="${ply}"]`);
    const click = (node) => node.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    const press = (node, key) => {
      const event = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      node.dispatchEvent(event);
      return event.defaultPrevented;
    };
    assert.equal(panel.el.evalGraph.getAttribute('tabindex'), '0');
    for (const ply of [2, 4, 6, 8]) {
      assert.equal(row(ply).tabIndex, 0, `row ${ply} can take focus`);
      assert.equal(row(ply).getAttribute('aria-current'), 'false');
    }

    click(row(4));
    assert.equal(panel.pickedPly, 4);
    assert.equal(panel.el.egPick.textContent, '2. Qh5 · blunder · -120 cp');
    assert.equal(row(4).classList.contains('moment-focus'), true);
    assert.equal(row(4).getAttribute('aria-current'), 'true');
    assert.equal(row(2).getAttribute('aria-current'), 'false');
    assert.equal(panel.el.egMoments.querySelector('[data-moment-ply="4"]').getAttribute('aria-pressed'), 'true');

    assert.equal(press(row(2), 'Enter'), true, 'Enter on a row picks it');
    assert.equal(panel.pickedPly, 2);
    assert.equal(panel.el.egPick.textContent, '1. e4 · mistake · -70 cp');
    assert.equal(row(2).getAttribute('aria-current'), 'true');
    assert.equal(row(4).getAttribute('aria-current'), 'false');
    assert.equal(press(row(6), ' '), true, 'Space on a row picks it');
    assert.equal(panel.pickedPly, 6);
    assert.equal(panel.el.egPick.textContent, '3… Nf6 · mistake · -60 cp');

    click(row(8));
    assert.equal(panel.pickedPly, 6, 'a row without a scored graph point leaves the pick alone');
    assert.equal(press(row(6), 'a'), false, 'other keys on a row are left alone');
    assert.equal(panel.pickedPly, 6);

    const graph = panel.el.evalGraph;
    assert.equal(press(graph, 'a'), false, 'other keys on the graph are left alone');
    assert.equal(press(graph, 'Escape'), true, 'Escape clears the pick');
    assert.equal(panel.pickedPly, null);
    assert.equal(panel.el.egPick.hidden, true);
    assert.equal(row(6).getAttribute('aria-current'), 'false');
    assert.equal(press(graph, 'Escape'), false, 'Escape with no pick is left alone');

    assert.equal(press(graph, 'ArrowRight'), true);
    assert.equal(panel.pickedPly, 2, 'ArrowRight starts at the first scored position');
    press(graph, 'ArrowRight');
    assert.equal(panel.pickedPly, 4);
    press(graph, 'ArrowRight');
    assert.equal(panel.pickedPly, 6);
    press(graph, 'ArrowRight');
    assert.equal(panel.pickedPly, 6, 'ArrowRight stops at the last scored position');
    press(graph, 'ArrowLeft');
    assert.equal(panel.pickedPly, 4);
    press(graph, 'ArrowLeft');
    assert.equal(panel.pickedPly, 2);
    press(graph, 'ArrowLeft');
    assert.equal(panel.pickedPly, 2, 'ArrowLeft stops at the first scored position');
    press(graph, 'End');
    assert.equal(panel.pickedPly, 6);
    press(graph, 'Home');
    assert.equal(panel.pickedPly, 2);
    press(graph, 'Escape');
    assert.equal(panel.pickedPly, null);
    press(graph, 'ArrowLeft');
    assert.equal(panel.pickedPly, 6, 'ArrowLeft with no pick starts at the last scored position');
    assert.equal(row(6).getAttribute('aria-current'), 'true');
    assert.equal(row(6).classList.contains('moment-focus'), true);
  } finally {
    stop();
  }
});

test('the 1.166 material, row pick and keyboard graph CSS and markup stay flat', () => {
  const css = readSrc('80-panel-css.js');
  const html = readSrc('81-panel-html.js');
  const panel = readSrc('82-panel.js');
  const status = readSrc('93-status.js');
  const utilsSrc = readSrc('20-utils.js');

  for (const piece of [
    '.verdict-m{margin-top:5px;font:600 10.5px/1.3 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--dim)}',
    '.verdict-m[data-side="white"],.verdict-m[data-side="black"]{color:var(--ink-2)}',
    '.evalgraph:focus-visible{outline:2px solid var(--acc);outline-offset:2px}',
    '.mlrow{cursor:pointer;border-radius:6px;transition:background .15s}',
    '.mlrow:not(.moment-focus):hover{background:color-mix(in srgb,var(--acc) 7%,transparent)}',
    '.mlrow:focus-visible{outline:2px solid var(--acc);outline-offset:1px}'
  ]) {
    assert.ok(css.includes(piece), `CSS should carry ${piece}`);
  }
  const tail = css.slice(css.indexOf('/* 1.166:'));
  assert.ok(tail.length > 0, 'the 1.166 CSS section exists');
  assert.equal(/#[0-9a-f]{3,8}\b/i.test(tail), false, 'the 1.166 CSS uses theme tokens, not fixed hex');
  for (const banned of ['linear-gradient', 'radial-gradient', 'repeating-linear-gradient',
    'drop-shadow', 'text-shadow', 'nt-glow', '--ink-dim', 'text-transform: uppercase',
    'transition: all', 'transition:all']) {
    assert.equal(css.includes(banned), false, `the panel CSS should not use ${banned}`);
  }

  assert.ok(html.includes('<div class="verdict-m" data-el="verdictMaterial">material · –</div>'));
  assert.ok(html.includes('data-el="evalGraph" data-state="idle" role="group" tabindex="0"'));
  assert.ok(utilsSrc.includes('function materialBalance(fen) {'));
  assert.ok(utilsSrc.includes('const MATERIAL_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9 };'));
  assert.ok(status.includes("fen: snap ? String(snap.fen || '') : '',"));
  for (const piece of [
    "event.target.closest('.mlrow')",
    'this.pickGraphPly(row.dataset.ply)',
    "event.key !== 'Enter' && event.key !== ' '",
    "key === 'Escape'",
    "const nextKey = lower === 'ArrowRight' || lower === 'j';",
    "const prevKey = lower === 'ArrowLeft' || lower === 'k';",
    "key !== 'Home' && key !== 'End'",
    'row.tabIndex = 0;',
    "row.setAttribute('aria-current', 'false');",
    "row.setAttribute('aria-current', on ? 'true' : 'false');",
    'materialBalance(view && view.fen)',
    'this.el.verdictMaterial.textContent = `material · ${materialText}`;'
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
  const base = core.presetSettings('rapid');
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

test('the real repo passes every agent check and the 1.166.0 docs are in place', () => {
  const report = JSON.parse(cli(ROOT, ['run', '--dry-run', '--json']));
  const failing = report.observation.checks.filter((item) => !item.ok);
  assert.deepEqual(failing, [], `failing checks: ${failing.map((item) => `${item.name}: ${item.detail}`).join('; ')}`);
  const presetCheck = report.observation.checks.find((item) => item.name === 'preset_features');
  assert.equal(presetCheck.ok, true);
  assert.equal(presetCheck.detail, '9 presets match the real settings and docs/PRESETS.md');
  assert.equal(report.observation.version, VERSION);
  assert.equal(report.chosen.kind, 'record_observation');

  const readme = read('README.md');
  for (const word of ['material · white +3', 'move row', 'Home / End', 'Escape',
    'docs/PRESETS.md', 'made by players', 'round167.test.js']) {
    assert.ok(readme.includes(word), `README should mention ${word}`);
  }
  const panelDocs = read('docs/PANEL.md');
  for (const word of ['material ·', 'move row', 'Home / End', 'Escape']) {
    assert.ok(panelDocs.includes(word), `docs/PANEL.md should mention ${word}`);
  }
  assert.ok(read('docs/VERIFY.md').includes('(1.166.0)'), 'docs/VERIFY.md has a 1.166.0 section');
  const note = read('docs/research/round-1.166.0.md');
  assert.ok(note.includes('1.166.0'), 'the 1.166.0 round note names its version');
  for (const source of ['chessda.com', 'ironwoodchess.com', 'chessanalyzer.app', 'support.chess.com', 'timbrica.com']) {
    assert.ok(note.includes(source), `the 1.166.0 research note cites ${source}`);
  }
  assert.ok(read(`docs/research/round-${VERSION}.md`).includes(VERSION), 'the current round note names the version');
  assert.ok(read('CHANGELOG.md').includes(`## ${VERSION} `), 'CHANGELOG opens with this version');
  const researchRow = (read('docs/research.md').match(/^\| Tests \|.*$/m) || [''])[0];
  const files = fs.readdirSync(path.join(ROOT, 'tests', 'unit')).filter((name) => name.endsWith('.test.js'));
  const tests = files.reduce((total, name) => total + (fs.readFileSync(path.join(ROOT, 'tests', 'unit', name), 'utf8').match(/^test\(/gm) || []).length, 0);
  assert.ok(researchRow.includes(`| Tests | ${files.length} files | ${tests} tests in ${files.length} files`),
    'docs/research.md carries the current test count');
});
