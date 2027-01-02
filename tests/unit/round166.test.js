// Round 166: the 1.165.0 Midnight Scoresheet polish. The eval graph and its
// key-moment chips are clickable and read a scored position; the move list
// colours its notation by quality; Tune lists nine presets including the
// bullet, rapid and classical time classes; Alt+Shift+P cycles presets; every
// fixed theme keeps readable contrast; and the preset docs stay in sync with
// the real feature list.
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

test('the eval graph picks a scored position and the key-moment chips read it', () => {
  const { window, api, stop } = boot((store) => store.setItem(KEY, '{}'));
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
    const e4 = { ply: 2, side: 'w', san: 'e4', loss: 70 };
    const qh5 = { ply: 4, side: 'w', san: 'Qh5', loss: 120 };
    const nf6 = { ply: 6, side: 'b', san: 'Nf6', loss: 60 };
    const bb5 = { ply: 8, side: 'w', san: 'Bb5', loss: 90 };
    const oo = { ply: 10, side: 'w', san: 'O-O', loss: 10 };
    const d4 = { ply: 12, side: 'b', san: 'd4', loss: 30 };
    const points = () => panel.el.egLine.getAttribute('points').trim().split(/\s+/).length;
    const momentButtons = () => [...panel.el.egMoments.querySelectorAll('.eg-moment')];
    const row = (ply) => panel.el.moveLog.querySelector(`.mlrow[data-ply="${ply}"]`);

    render('+0.20', 2);
    assert.equal(points(), 1);
    assert.equal(panel.el.egMoments.hidden, true, 'no key moments before a graded drop');
    assert.equal(panel.el.egPick.hidden, true, 'no pick readout before a click');

    render('+3.00', 4, [qh5]);
    assert.equal(points(), 2);
    assert.equal(panel.el.egMoments.hidden, false);
    assert.equal(momentButtons().length, 1);
    assert.equal(momentButtons()[0].dataset.momentPly, '4');
    assert.equal(momentButtons()[0].className, 'eg-moment bad');
    assert.equal(momentButtons()[0].textContent, '2. Qh5 · -120 cp');
    assert.equal(momentButtons()[0].getAttribute('aria-pressed'), 'false');
    assert.equal(panel.el.egMarks.querySelectorAll('.eg-mark').length, 1);

    render('-1.50', 6, [qh5, nf6]);
    assert.equal(points(), 3);
    assert.equal(momentButtons().length, 2);
    assert.equal(momentButtons()[1].textContent, '3… Nf6 · -60 cp');
    assert.equal(momentButtons()[1].className, 'eg-moment warn');
    assert.equal(panel.el.egMoments.querySelector('.eg-more'), null);

    render('+0.50', 8, [qh5, bb5, nf6, e4]);
    assert.equal(points(), 4);
    assert.equal(panel.el.egMarks.querySelectorAll('.eg-mark').length, 4);
    assert.equal(momentButtons().length, 3, 'only the three costliest moments get a chip');
    assert.deepEqual(momentButtons().map((btn) => btn.dataset.momentPly), ['4', '8', '2']);
    assert.equal(momentButtons()[0].textContent, '2. Qh5 · -120 cp');
    assert.equal(momentButtons()[1].textContent, '4. Bb5 · -90 cp');
    assert.equal(momentButtons()[2].textContent, '1. e4 · -70 cp');
    assert.deepEqual(momentButtons().map((btn) => btn.className),
      ['eg-moment bad', 'eg-moment warn', 'eg-moment warn']);
    assert.equal(panel.el.egMoments.querySelector('.eg-more').textContent, '+1 more');

    render('+1.10', 10, [qh5, bb5, nf6, e4, oo]);
    assert.equal(points(), 5);
    assert.equal(panel.el.egMarks.querySelectorAll('.eg-mark').length, 4, 'a 10 cp move is not a key moment');
    assert.equal(momentButtons().length, 3);
    assert.equal(row(10).dataset.side, 'w');
    assert.equal(row(10).dataset.tone, 'good');
    assert.equal(row(10).querySelector('.mq').textContent, 'clean');
    assert.equal(row(6).dataset.tone, 'bad');
    assert.equal(row(6).querySelector('.mq').textContent, 'mistake');
    assert.equal(row(4).dataset.tone, 'bad');
    assert.equal(row(4).querySelector('.mq').textContent, 'blunder');

    render('+0.80', 12, [qh5, bb5, nf6, e4, oo, d4]);
    assert.equal(points(), 6);
    assert.equal(row(12).dataset.side, 'b');
    assert.equal(row(12).dataset.tone, 'warn');
    assert.equal(row(12).querySelector('.mq').textContent, 'inaccuracy');
    assert.equal(panel.el.moveLog.querySelector('.mlrow').dataset.ply, '12', 'newest move comes first');

    const click = (node, init = {}) => node.dispatchEvent(new window.MouseEvent('click', { bubbles: true, ...init }));
    const btn4 = panel.el.egMoments.querySelector('[data-moment-ply="4"]');
    const btn8 = panel.el.egMoments.querySelector('[data-moment-ply="8"]');
    click(btn4);
    assert.equal(panel.pickedPly, 4);
    assert.equal(panel.el.egPick.hidden, false);
    assert.equal(panel.el.egPick.textContent, '2. Qh5 · blunder · -120 cp');
    assert.equal(panel.el.egPick.dataset.tone, 'bad');
    assert.equal(panel.el.evalGraph.dataset.pick, '4');
    assert.equal(panel.el.evalGraph.getAttribute('aria-label'),
      'Winning chances over the game: 60% for the better side, 6 scored positions, 4 key moments. Selected 2. Qh5 · blunder · -120 cp.');
    assert.equal(panel.el.egCursor.classList.contains('on'), true);
    assert.equal(panel.el.egCursor.getAttribute('x1'), '40.0');
    assert.equal(panel.el.egCursor.getAttribute('x2'), '40.0');
    assert.equal(btn4.getAttribute('aria-pressed'), 'true');
    assert.equal(btn8.getAttribute('aria-pressed'), 'false');
    assert.equal(row(4).classList.contains('moment-focus'), true);
    assert.equal(row(8).classList.contains('moment-focus'), false);

    click(btn8);
    assert.equal(panel.pickedPly, 8);
    assert.equal(panel.el.egPick.textContent, '4. Bb5 · mistake · -90 cp');
    assert.equal(panel.el.egPick.dataset.tone, 'bad');
    assert.equal(panel.el.egCursor.getAttribute('x1'), '120.0');
    assert.equal(btn4.getAttribute('aria-pressed'), 'false');
    assert.equal(btn8.getAttribute('aria-pressed'), 'true');
    assert.equal(row(4).classList.contains('moment-focus'), false);
    assert.equal(row(8).classList.contains('moment-focus'), true);

    panel.el.egSvg.getBoundingClientRect = () => ({
      left: 100, top: 0, width: 200, height: 54, right: 300, bottom: 54, x: 100, y: 0
    });
    click(panel.el.egSvg, { clientX: 100 });
    assert.equal(panel.pickedPly, 2, 'a click on the left edge picks the first scored position');
    assert.equal(panel.el.egPick.textContent, '1. e4 · mistake · -70 cp');
    assert.equal(panel.el.egPick.dataset.tone, 'bad');
    assert.equal(panel.el.egCursor.getAttribute('x1'), '0.0');
    assert.equal(row(2).classList.contains('moment-focus'), true);
    assert.equal(row(8).classList.contains('moment-focus'), false);
    assert.equal(btn8.getAttribute('aria-pressed'), 'false');

    click(panel.el.egSvg, { clientX: 300 });
    assert.equal(panel.pickedPly, 12, 'a click on the right edge picks the last scored position');
    assert.equal(panel.el.egPick.textContent, '6… d4 · inaccuracy · -30 cp');
    assert.equal(panel.el.egPick.dataset.tone, 'warn');
    assert.equal(panel.el.egCursor.getAttribute('x1'), '200.0');
    assert.equal(row(12).classList.contains('moment-focus'), true);

    render('+0.80', 12, [qh5, bb5, nf6, e4, oo, { ...d4, loss: 35 }]);
    assert.equal(panel.pickedPly, 12, 'a repaint keeps the picked position');
    assert.equal(panel.el.egPick.textContent, '6… d4 · inaccuracy · -35 cp');
    assert.equal(row(12).classList.contains('moment-focus'), true, 'rebuilt rows keep the focus mark');

    render('+0.20', 0);
    assert.equal(panel.pickedPly, null, 'a new game clears the pick');
    assert.equal(panel.el.egPick.hidden, true);
    assert.equal(panel.el.egPick.textContent, '');
    assert.equal(panel.el.evalGraph.dataset.pick, undefined);
    assert.equal(panel.el.egCursor.classList.contains('on'), false);
    assert.equal(panel.el.egMoments.hidden, true);
    assert.equal(momentButtons().length, 0);
    assert.equal(panel.el.evalGraph.getAttribute('aria-label').includes('Selected'), false);

    render('+0.20', 4, [qh5]);
    panel.render({ analysis: { lines: [] }, ply: 0, status: 'idle', warn: '' });
    assert.equal(panel.el.evalGraph.dataset.state, 'idle');
    assert.equal(panel.pickedPly, null);
    assert.equal(panel.el.egPick.hidden, true);
    assert.equal(panel.el.egMoments.hidden, true);
    assert.equal(panel.el.evalGraph.getAttribute('aria-label'), 'Winning chances over the game: waiting for a board');
  } finally {
    stop();
  }
});

test('Tune lists nine presets, the new time classes apply and Alt+Shift+P cycles them', () => {
  const { window, api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    const panel = api.panel;
    const box = panel.el.presets;
    const state = panel.el.presetState;
    const ids = ['balanced', 'study', 'club', 'sharp', 'bullet', 'blitz', 'rapid', 'classical', 'afk'];
    const buttons = [...box.querySelectorAll('[data-preset-btn]')];
    assert.deepEqual(buttons.map((btn) => btn.dataset.presetBtn), ids);
    assert.deepEqual(buttons.map((btn) => btn.querySelector('b').textContent), ids);
    const btn = (id) => box.querySelector(`[data-preset-btn="${id}"]`);
    const click = (node) => node.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    const toggle = (key) => panel.panel.querySelector(`[data-toggle="${key}"]`);
    assert.ok(panel.el.presetHint.textContent.includes('Alt+Shift+P cycles presets.'));
    assert.ok(panel.el.presetHint.textContent.includes('You can still change any setting after'));

    click(btn('bullet'));
    assert.equal(api.cfg.preset, 'bullet');
    assert.equal(api.cfg.maxDepth, 10);
    assert.equal(api.cfg.moveTimeMs, 250);
    assert.equal(api.cfg.multiPv, 3);
    assert.equal(api.cfg.humanSlackCp, 70);
    assert.equal(api.cfg.minThinkMs, 250);
    assert.equal(api.cfg.maxThinkMs, 600);
    assert.equal(api.cfg.clockFloorSeconds, 4);
    assert.equal(api.cfg.showLines, 2);
    assert.equal(api.cfg.candidateArrows, false);
    assert.equal(api.cfg.arrowScores, false);
    assert.equal(panel.el.depthInput.value, '10');
    assert.equal(panel.el.movetime.value, '250');
    assert.equal(panel.el.slack.value, '70');
    assert.equal(panel.el.mint.value, '250');
    assert.equal(panel.el.maxt.value, '600');
    assert.equal(toggle('candidateArrows').getAttribute('aria-checked'), 'false');
    assert.equal(toggle('arrowScores').getAttribute('aria-checked'), 'false');
    assert.equal(state.textContent, 'bullet');
    assert.equal(btn('bullet').getAttribute('aria-pressed'), 'true');
    assert.equal(JSON.parse(window.localStorage.getItem(KEY)).preset, 'bullet');

    click(btn('rapid'));
    assert.equal(api.cfg.preset, 'rapid');
    assert.equal(api.cfg.maxDepth, 16);
    assert.equal(api.cfg.moveTimeMs, 1500);
    assert.equal(api.cfg.multiPv, 6);
    assert.equal(api.cfg.humanSlackCp, 35);
    assert.equal(api.cfg.minThinkMs, 900);
    assert.equal(api.cfg.maxThinkMs, 4500);
    assert.equal(api.cfg.clockFloorSeconds, 15);
    assert.equal(api.cfg.showLines, 3);
    assert.equal(api.cfg.candidateArrows, true);
    assert.equal(api.cfg.arrowScores, true);
    assert.equal(panel.el.depthInput.value, '16');
    assert.equal(panel.el.showLines.value, '3');
    assert.equal(state.textContent, 'rapid');

    click(btn('classical'));
    assert.equal(api.cfg.preset, 'classical');
    assert.equal(api.cfg.maxDepth, 20);
    assert.equal(api.cfg.moveTimeMs, 2500);
    assert.equal(api.cfg.multiPv, 8);
    assert.equal(api.cfg.humanSlackCp, 20);
    assert.equal(api.cfg.minThinkMs, 1500);
    assert.equal(api.cfg.maxThinkMs, 6000);
    assert.equal(api.cfg.clockFloorSeconds, 20);
    assert.equal(api.cfg.showLines, 4);
    assert.equal(panel.el.depthInput.value, '20');
    assert.equal(panel.el.movetime.value, '2500');
    assert.equal(panel.el.slack.value, '20');
    assert.equal(panel.el.mint.value, '1500');
    assert.equal(panel.el.maxt.value, '6000');
    assert.equal(state.textContent, 'classical');
    assert.equal(JSON.parse(window.localStorage.getItem(KEY)).preset, 'classical');

    const press = (init) => {
      const event = new window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
      return window.dispatchEvent(event);
    };
    assert.equal(press({ key: 'p', altKey: true, shiftKey: true }), false, 'Alt+Shift+P cancels the browser default');
    assert.equal(api.cfg.preset, 'afk', 'classical cycles to afk');
    assert.equal(state.textContent, 'afk');
    assert.equal(api.state.events.some((event) => event.text === 'preset · afk'), true);
    assert.equal(JSON.parse(window.localStorage.getItem(KEY)).preset, 'afk');
    press({ key: 'P', altKey: true, shiftKey: true });
    assert.equal(api.cfg.preset, 'balanced', 'afk wraps to balanced');
    assert.equal(state.textContent, 'balanced');
    assert.equal(api.state.events.some((event) => event.text === 'preset · balanced'), true);
    press({ key: 'p', altKey: true, shiftKey: true });
    assert.equal(api.cfg.preset, 'study');
    assert.equal(api.state.events.some((event) => event.text === 'preset · study'), true);

    click(toggle('arrows'));
    assert.equal(api.cfg.preset, 'custom');
    assert.equal(state.textContent, 'custom');
    press({ key: 'p', altKey: true, shiftKey: true });
    assert.equal(api.cfg.preset, 'balanced', 'a custom mix cycles to the first preset');
    assert.equal(api.cfg.arrows, true, 'cycling a preset restores its settings');
    assert.equal(state.textContent, 'balanced');

    press({ key: 'p', altKey: true, shiftKey: true, ctrlKey: true });
    assert.equal(api.cfg.preset, 'balanced', 'Ctrl+Alt+Shift+P is ignored');
    press({ key: 'p', altKey: true });
    assert.equal(api.cfg.preset, 'balanced', 'Alt+P without Shift is ignored');
  } finally {
    stop();
  }
});

test('the new graph, move color and preset CSS passes all-theme contrast and stays flat', () => {
  const css = readSrc('80-panel-css.js');
  const html = readSrc('81-panel-html.js');
  const panel = readSrc('82-panel.js');
  const scan = readSrc('96-scan.js');

  for (const piece of [
    '.eg-svg{cursor:pointer;touch-action:manipulation}',
    '.eg-cursor{stroke:var(--acc);stroke-width:1;stroke-dasharray:2 2;opacity:0;pointer-events:none}',
    '.eg-cursor.on{opacity:.9}',
    '.eg-pick{margin:5px 0 0;font:600 10.5px/1.3 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--ink-2)}',
    '.eg-pick[data-tone="good"]{color:var(--acc-2)}',
    '.eg-pick[data-tone="warn"]{color:var(--ink-warn)}',
    '.eg-pick[data-tone="bad"]{color:var(--ink-bad)}',
    '.eg-moments{display:flex;flex-wrap:wrap;align-items:center;gap:5px;margin-top:6px}',
    '.eg-moment::before{content:\'\';width:5px;height:5px;border-radius:50%;background:var(--warn)}',
    '.eg-moment.bad::before{background:var(--bad)}',
    '.eg-more{font:600 10px/1 var(--font-ui);color:var(--dim)}',
    '.mlrow[data-tone="good"] .msan{color:var(--acc-2)}',
    '.mlrow[data-tone="warn"] .msan{color:var(--ink-warn)}',
    '.mlrow[data-tone="bad"] .msan{color:var(--ink-bad)}',
    '.mlrow.moment-focus{background:var(--acc-dim);border-radius:6px;box-shadow:inset 2px 0 0 var(--acc)}',
    '.mlrow.moment-focus b{color:var(--acc-2)}',
    '.presets{grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}',
    '.preset{min-height:44px;padding:7px 9px}',
    '.panel[data-theme="paper"] .eg-moment{background:var(--surface-2);border-color:var(--line);color:var(--ink-2)}',
    '.panel[data-theme="paper"] .mlrow.moment-focus b{color:var(--acc)}',
    '@media (max-width:380px){\n  .presets{grid-template-columns:repeat(2,minmax(0,1fr))}'
  ]) {
    assert.ok(css.includes(piece), `CSS should carry ${piece.split('\n')[0]}`);
  }
  const tail = css.slice(css.indexOf('/* 1.165:'));
  assert.ok(tail.length > 0, 'the 1.165 CSS section exists');
  assert.equal(/#[0-9a-f]{3,8}\b/i.test(tail), false, 'the 1.165 CSS uses theme tokens, not fixed hex');
  for (const banned of ['linear-gradient', 'radial-gradient', 'repeating-linear-gradient',
    'drop-shadow', 'text-shadow', 'nt-glow', '--ink-dim', 'text-transform: uppercase',
    'transition: all', 'transition:all']) {
    assert.equal(css.includes(banned), false, `the panel CSS should not use ${banned}`);
  }

  assert.ok(html.includes('<svg class="eg-svg" data-el="egSvg"'));
  assert.ok(html.includes('<line class="eg-cursor" data-el="egCursor"'));
  assert.ok(html.includes('<div class="eg-pick" data-el="egPick" aria-live="polite" hidden></div>'));
  assert.ok(html.includes('<div class="eg-moments" data-el="egMoments" hidden></div>'));
  assert.ok(html.includes('data-el="evalGraph" data-state="idle" role="group"'));
  assert.ok(html.includes('Alt+Shift+P cycles presets.'));
  for (const piece of [
    'pickGraphPly(ply) {', '#paintGraphMoments(log) {', '#applyMomentFocus() {', '#clearGraphPick() {',
    'btn.dataset.momentPly', 'this.el.egSvg.getBoundingClientRect()',
    'row.dataset.ply = String(e.ply ?? \'\')', 'row.dataset.tone = q ? q.tone : \'\'',
    'this.#paintMoveLog(v.moveLog);\n    this.#applyMomentFocus();'
  ]) {
    assert.ok(panel.includes(piece), `the panel script should carry ${piece.split('\n')[0]}`);
  }
  for (const piece of ['function cyclePreset() {', 'panel.applyPreset(next)',
    'noteEvent(`preset · ${next}`)', "else if (key === 'p') {"]) {
    assert.ok(scan.includes(piece), `the scan script should carry ${piece}`);
  }

  const rgb = (hex) => [0, 2, 4].map((i) => parseInt(hex.slice(1 + i, 3 + i), 16) / 255);
  const channel = (value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  const luminance = (color) => color.map(channel).reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a, b) => {
    const x = luminance(a);
    const y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  const mix = (a, b, share) => a.map((value, i) => value * share + b[i] * (1 - share));
  for (const name of ['carbon', 'aurora', 'sunset', 'ice', 'violet', 'paper']) {
    const head = name === 'carbon' ? '.panel,.panel[data-theme="carbon"]{' : `.panel[data-theme="${name}"]{`;
    const at = css.indexOf(head);
    assert.ok(at >= 0, `${name} theme block exists`);
    const rest = css.slice(at + head.length);
    const block = rest.slice(0, rest.indexOf('\n}'));
    const tokens = {};
    for (const match of block.matchAll(/--([a-z0-9-]+):(#[0-9a-f]{6})/gi)) tokens[match[1]] = rgb(match[2]);
    for (const token of ['ink', 'ink-2', 'dim', 'dim-2', 'acc', 'acc-2', 'warn', 'bad', 'ink-on-acc',
      'card', 'bg-lo', 'surface-2', 'surface-3', 'verdict-white', 'verdict-black']) {
      assert.ok(tokens[token], `${name} defines --${token}`);
    }
    for (const ink of ['ink', 'ink-2', 'dim', 'dim-2', 'acc', 'acc-2']) {
      for (const bg of ['card', 'bg-lo', 'surface-2', 'surface-3']) {
        const ratio = contrast(tokens[ink], tokens[bg]);
        assert.ok(ratio >= 4.5, `${name} ${ink} on ${bg} is ${ratio.toFixed(2)}:1`);
      }
    }
    const warnShare = name === 'paper' ? 0.7 : 0.45;
    const badShare = name === 'paper' ? 0.78 : 0.45;
    const inkWarn = mix(tokens.warn, tokens.ink, warnShare);
    const inkBad = mix(tokens.bad, tokens.ink, badShare);
    for (const bg of ['card', 'surface-2', 'surface-3']) {
      assert.ok(contrast(inkWarn, tokens[bg]) >= 4.5, `${name} warning ink on ${bg}`);
      assert.ok(contrast(inkBad, tokens[bg]) >= 4.5, `${name} danger ink on ${bg}`);
    }
    assert.ok(contrast(tokens['ink-on-acc'], tokens.acc) >= 4.5, `${name} button text on accent`);
    assert.ok(contrast(tokens['verdict-white'], tokens['verdict-black']) >= 3, `${name} eval bar`);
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
  const base = core.presetSettings('bullet');
  const bad = core.presetProblems(core.CONFIG, [
    { id: 'bad', name: 'bad', blurb: 'bad', settings: { ...base, teleport: true } }
  ], core.PRESET_FEATURES);
  assert.match(bad.join('\n'), /preset bad uses unknown feature: teleport/,
    'a preset using a feature missing from the real list fails validation');
  const stale = core.presetProblems(core.CONFIG, [
    { id: 'bad', name: 'bad', blurb: 'bad', settings: { ...base, maxDepth: 99 } }
  ], core.PRESET_FEATURES);
  assert.match(stale.join('\n'), /preset bad feature maxDepth must be a whole number from 4 to 20/);

  assert.deepEqual(presets.checkPresetDocs(ROOT), {
    name: 'preset_features',
    ok: true,
    detail: '9 presets match the real settings and docs/PRESETS.md'
  });
  const docs = read('docs/PRESETS.md');
  for (const [id, blurb] of [
    ['bullet', 'the fastest search and delays for bullet'],
    ['rapid', 'a steady search and normal delays for rapid'],
    ['classical', 'deep search and long delays for classical games']
  ]) {
    assert.ok(docs.includes(`| \`${id}\` | ${blurb} |`), `docs/PRESETS.md lists ${id}`);
  }
  const table = docs.slice(docs.indexOf('### Presets'), docs.indexOf('### Feature matrix'));
  assert.equal(table.split('\n').filter((line) => /^\| `/.test(line)).length, 9, 'docs/PRESETS.md lists nine presets');
  assert.deepEqual(presets.syncPresetDocs(ROOT, { dryRun: true }), {
    ok: true,
    changed: false,
    detail: 'docs/PRESETS.md already matches the presets'
  });
  assert.equal(presets.presetDocsBlock(ROOT).ok, true);
  const loaded = presets.loadPresetConfig(ROOT);
  assert.equal(loaded.PRESETS.length, 9);
});

test('the real repo passes every agent check and the 1.165.0 docs are in place', () => {
  const report = JSON.parse(cli(ROOT, ['run', '--dry-run', '--json']));
  const failing = report.observation.checks.filter((item) => !item.ok);
  assert.deepEqual(failing, [], `failing checks: ${failing.map((item) => `${item.name}: ${item.detail}`).join('; ')}`);
  const presetCheck = report.observation.checks.find((item) => item.name === 'preset_features');
  assert.equal(presetCheck.ok, true);
  assert.equal(presetCheck.detail, '9 presets match the real settings and docs/PRESETS.md');
  assert.equal(report.observation.version, VERSION);
  assert.equal(report.chosen.kind, 'record_observation');

  const readme = read('README.md');
  for (const word of ['bullet', 'rapid', 'classical', 'Alt+Shift+P', 'clickable', 'key moments',
    'docs/PRESETS.md', 'made by players', 'round166.test.js']) {
    assert.ok(readme.includes(word), `README should mention ${word}`);
  }
  assert.match(readme, new RegExp(`version-${VERSION}-[^)]*\\)\\]\\([^)]*/releases/tag/v${VERSION}`),
    'the README version badge links to the current release');
  assert.ok(read('tools/readme.js').includes("next.replace(/(\\/releases\\/tag\\/v)\\d+\\.\\d+\\.\\d+/, '$1' + version)"),
    'readme sync updates the version badge link too');
  const panelDocs = read('docs/PANEL.md');
  for (const word of ['bullet', 'rapid', 'classical', 'Alt+Shift+P', 'key moment', 'clickable']) {
    assert.ok(panelDocs.includes(word), `docs/PANEL.md should mention ${word}`);
  }
  assert.ok(read('docs/VERIFY.md').includes('(1.165.0)'), 'docs/VERIFY.md has a 1.165.0 section');
  const note = read('docs/research/round-1.165.0.md');
  assert.ok(note.includes('1.165.0'), 'the 1.165.0 round note names its version');
  for (const source of ['rooksense.com', 'chessiro.com', 'c5chess.com', 'zappchess.com', 'chess12.com', 'chessanalyzer.pro']) {
    assert.ok(note.includes(source), `the 1.165.0 research note cites ${source}`);
  }
  assert.ok(read(`docs/research/round-${VERSION}.md`).includes(VERSION), 'the current round note names the version');
  for (const name of ['round158', 'round159', 'round160', 'round161', 'round162', 'round163', 'round164']) {
    assert.ok(read(`tests/unit/${name}.test.js`).includes("name === 'PRESETS.md'"),
      `${name} fixture copies docs/PRESETS.md so the preset check passes there`);
  }
  assert.ok(read('CHANGELOG.md').includes(`## ${VERSION} `), 'CHANGELOG opens with this version');
  const researchRow = (read('docs/research.md').match(/^\| Tests \|.*$/m) || [''])[0];
  const files = fs.readdirSync(path.join(ROOT, 'tests', 'unit')).filter((name) => name.endsWith('.test.js'));
  const tests = files.reduce((total, name) => total + (fs.readFileSync(path.join(ROOT, 'tests', 'unit', name), 'utf8').match(/^test\(/gm) || []).length, 0);
  assert.ok(researchRow.includes(`| Tests | ${files.length} files | ${tests} tests in ${files.length} files`),
    'docs/research.md carries the current test count');
});
