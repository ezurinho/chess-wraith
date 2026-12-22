// Round 136: the panel UI pass. A state pill in the header, a real eval bar
// with white and black ends, a sliding tab thumb, a theme row with a clear
// selected ring, bigger type and a readable dark palette. These checks pin
// the new pieces, the contrast of the dark theme and the small dynamic
// details (state text, duplicate explain line, eval bump).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { bootSource } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const FRAGMENTS = [
  '10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '40-board.js',
  '45-overlay.js', '50-engine.js', '55-pace.js', '60-analysis.js', '62-report.js',
  '65-afk.js', '70-input.js', '80-panel.js', '90-boot.js'
];
const KEY = 'chess-wraith-settings-v1:tester';

function boot(seed) {
  return bootSource(FRAGMENTS.map(read).join('\n'), seed ? { seed } : {});
}

function rgb(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255);
}

function channel(value) {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function contrast(a, b) {
  const la = rgb(a).map(channel).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const lb = rgb(b).map(channel).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

test('the dark carbon palette keeps text and the accent at 4.5:1', () => {
  const source = read('80-panel.js');
  const block = /\.panel,\.panel\[data-theme="carbon"\]\{\n  (--acc:#7fd48a;[\s\S]*?)\n\}/.exec(source);
  assert.ok(block, 'the carbon token block is missing');
  const token = (name) => {
    const match = new RegExp('--' + name + ':\\s*(#[0-9a-f]{6})', 'i').exec(block[1]);
    assert.ok(match, 'carbon token missing: ' + name);
    return match[1];
  };
  const bg = token('bg-lo');
  const card = token('card');
  for (const ink of ['ink', 'ink-2', 'dim', 'dim-2']) {
    assert.ok(contrast(token(ink), card) >= 4.5, `${ink} on card ${contrast(token(ink), card).toFixed(2)}`);
    assert.ok(contrast(token(ink), bg) >= 4.5, `${ink} on page ${contrast(token(ink), bg).toFixed(2)}`);
  }
  assert.ok(contrast(token('acc'), bg) >= 4.5, 'accent on page');
  assert.ok(contrast(token('acc-2'), bg) >= 4.5, 'second accent on page');
  assert.ok(contrast(token('ink-on-acc'), token('acc')) >= 4.5, 'button text on accent');
  assert.ok(contrast(token('verdict-white'), token('verdict-black')) >= 3, 'the eval bar');
});

test('the panel carries the new HUD pieces and keeps motion cheap', () => {
  const source = read('80-panel.js');
  const bundle = fs.readFileSync(path.join(ROOT, 'chess-wraith.user.js'), 'utf8');
  for (const piece of [
    '.state-pill{',
    '.state-pill[data-state="running"]',
    '.chip-dot{',
    '.chip.auto:not(.on)',
    '.tabs::after{',
    '.tabs[data-index="3"]{--rail-index:3}',
    '.verdict-ends{',
    '.verdict-h b.verdict-cp{',
    '.verdict-x[data-dup="true"]{display:none}',
    '.theme-tools{',
    '.theme-row{',
    '.theme[aria-pressed="true"]{outline:2px solid var(--acc)',
    '.head:has(.upd:not([hidden])) .state-pill{display:none}',
    '--font-display:',
    '--surface-2:'
  ]) {
    assert.ok(source.includes(piece), `panel source is missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle is missing ${piece}`);
  }
  assert.equal(/transition:\s*all/.test(source), false, 'no transition: all');
  assert.match(source, /@media \(max-width:380px\)\{[\s\S]*\.state-pill\{display:none\}/);
  assert.match(source, /@media \(prefers-reduced-motion: reduce\)/);
});

test('the header state pill follows the panel state', () => {
  const { api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    api.state.autoPlay = false;
    api.panel.render({ autoPlay: true, status: 'idle', warn: '' });
    assert.equal(api.panel.el.stateText.textContent, 'playing');
    assert.equal(api.panel.el.statePill.dataset.state, 'running');

    api.panel.render({ autoPlay: true, status: 'thinking', warn: '' });
    assert.equal(api.panel.el.stateText.textContent, 'thinking');
    assert.equal(api.panel.el.statePill.dataset.state, 'paused');

    api.panel.render({ autoPlay: false, status: 'idle', warn: '' });
    assert.equal(api.panel.el.stateText.textContent, 'paused');
    assert.equal(api.panel.el.statePill.dataset.state, 'paused');

    api.panel.render({ autoPlay: true, status: 'idle', warn: 'engine offline: retrying in 5s' });
    assert.equal(api.panel.el.stateText.textContent, 'offline');
    assert.equal(api.panel.el.statePill.dataset.state, 'warn');
    assert.match(api.panel.el.statePill.title, /Panel state: offline/);
  } finally {
    stop();
  }
});

test('the explain line hides when it repeats the verdict and the eval bumps on a change', () => {
  const { api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    api.state.autoPlay = false;
    api.panel.render({
      analysis: { lines: [{ evalText: '+0.20', bestSan: 'Nf3', depth: 12, sanLine: 'Nf3 d5' }] },
      explain: 'develops the knight to f3',
      ply: 5
    });
    assert.equal(api.panel.el.explain.dataset.dup, 'false');
    assert.equal(api.panel.el.explain.textContent, 'develops the knight to f3');
    api.panel.render({
      analysis: { lines: [{ evalText: '+0.20', bestSan: 'Nf3', depth: 12, sanLine: 'Nf3 d5' }] },
      explain: 'develops the knight to f3',
      ply: 5
    });
    assert.equal(api.panel.el.eval.classList.contains('bump'), false, 'the same score does not bump again');

    api.panel.render({
      analysis: { lines: [{ evalText: '+0.90', bestSan: 'Nf3', depth: 12, sanLine: 'Nf3 d5' }] },
      explain: 'develops the knight to f3',
      ply: 5
    });
    assert.equal(api.panel.el.eval.classList.contains('bump'), true, 'a new score bumps the number');
    api.panel.render({
      analysis: { lines: [{ evalText: '+0.90', bestSan: 'Nf3', depth: 12, sanLine: 'Nf3 d5' }] },
      explain: 'develops the knight to f3',
      ply: 5
    });
    assert.equal(api.panel.el.eval.classList.contains('bump'), false, 'the same score does not bump again');

    api.panel.render({ analysis: { lines: [] }, ply: 5, explain: '' });
    assert.equal(api.panel.el.verdictText.textContent, 'waiting for the engine score');
    assert.equal(api.panel.el.explain.textContent, 'waiting for the engine score');
    assert.equal(api.panel.el.explain.dataset.dup, 'true', 'the repeated line is hidden');
  } finally {
    stop();
  }
});

test('the theme card splits its tools and its seven swatches into two rows', () => {
  const { api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    const themes = api.panel.el.themes;
    const tools = themes.querySelectorAll('.theme-tools button');
    const swatches = [...themes.querySelectorAll('.theme-row [data-theme-btn]')];
    assert.equal(tools.length, 2, 'light/dark and rgb speed sit in the tools row');
    assert.equal(swatches.length, 7);
    assert.deepEqual(swatches.map((btn) => btn.getAttribute('aria-label')),
      ['Paper', 'Carbon', 'Aurora', 'Sunset', 'Ice', 'Violet', 'RGB']);
    for (const btn of swatches) {
      assert.equal(btn.title, btn.getAttribute('aria-label'), 'each swatch names itself on hover');
    }
    api.panel.setTab('tune');
    assert.equal(api.panel.el.rail.dataset.index, '1', 'the tab thumb follows the active view');
    api.panel.setTab('stats');
    assert.equal(api.panel.el.rail.dataset.index, '3');
  } finally {
    stop();
  }
});
