// Round 141: the panel UI pass. A calm scoresheet HUD with one accent, a
// four-step surface ladder, quiet chips, a bottom dock that never clips the
// credit, loading spinners and an RGB speed button that really sets the hue
// cycle. These checks pin the new CSS pieces, the dark and paper contrast and
// the live DOM they style.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { bootSource } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const { ALL_FRAGMENTS: FRAGMENTS } = require('./fragments.js');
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

function carbonTokens() {
  const source = read('80-panel-css.js');
  const block = /\.panel,\.panel\[data-theme="carbon"\]\{\n  (--acc:#e2b25f;[\s\S]*?)\n\}/.exec(source);
  assert.ok(block, 'the carbon token block is missing');
  return (name) => {
    const match = new RegExp('--' + name + ':\\s*(#[0-9a-f]{6})', 'i').exec(block[1]);
    assert.ok(match, 'carbon token missing: ' + name);
    return match[1];
  };
}

test('the carbon palette keeps a four-step surface ladder and 4.5:1 text', () => {
  const token = carbonTokens();
  const ladder = ['bg-lo', 'card', 'surface-2', 'surface-3'].map(token);
  assert.equal(new Set(ladder).size, 4, `the four surfaces are distinct: ${ladder.join(' ')}`);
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
  for (const surface of ['surface-2', 'surface-3']) {
    assert.ok(contrast(token('dim-2'), token(surface)) >= 4.5, `dim-2 on ${surface}`);
  }
});

test('the panel carries the new HUD pieces in the source and the bundle', () => {
  const source = read('80-panel-css.js');
  const bundle = fs.readFileSync(path.join(ROOT, 'chess-wraith.user.js'), 'utf8');
  for (const piece of [
    '.chip.legit::before{',
    '.chip.afk.on{color:var(--acc-2);background:var(--acc-dim)',
    '.pace{margin-left:auto;font:600 10px/1 var(--font-mono)',
    '.set-on{padding:3px 7px;border-radius:999px',
    '.verdict[data-state="loading"] .verdict-h b:first-of-type::before{',
    '.next[data-state="loading"] .next-kicker::after{',
    '.foot{display:flex;align-items:center;flex-wrap:wrap',
    '.foot .warnline{flex:1 1 100%;order:3',
    '.foot .warnline:empty{display:none}',
    '.history{padding:5px 14px 4px;border-top:1px solid var(--line);background:var(--surface-3)',
    '.th-carbon i{background:#e2b25f}',
    '.mode-bar{display:flex;align-items:center;gap:10px;padding:0 14px 10px;border-bottom:1px solid var(--line)}',
    '.mode-toggle{display:inline-flex;align-items:center;gap:7px;height:28px',
    '.mode-track{position:relative;flex:none;width:28px;height:16px',
    '.panel[data-mode="simple"] .mode-hint::after{content:\'eval · best move · lines\'}',
    '.panel[data-mode="advanced"] .mode-hint::after{content:\'every card and setting\'}'
  ]) {
    assert.ok(source.includes(piece), `panel source is missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle is missing ${piece}`);
  }
  assert.equal(source.includes('--ink-dim'), false, 'the history strip no longer reads an undefined token');
  assert.equal(bundle.includes('--ink-dim'), false, 'the bundle no longer reads an undefined token');
});

test('the RGB speed button sets the hue cycle and the CSS follows the period', () => {
  const source = read('80-panel-css.js');
  assert.match(source, /\.panel\[data-theme="rgb"\]\{[^}]*--nt-hue-period:6s;animation:nt-boot \.42s cubic-bezier\(\.2,\.9,\.25,1\) both,nt-rgb-hue var\(--nt-hue-period\) linear infinite\}/,
    'the rgb block animates the hue with the period variable');
  assert.match(source, /\.panel\[data-theme="rgb"\]\[data-rgb-speed="fast"\]\{--nt-hue-period:3s\}/);
  assert.match(source, /\.panel\[data-theme="rgb"\]\[data-rgb-speed="slow"\]\{--nt-hue-period:12s\}/);
  assert.equal(/nt-rgb-hue 8s/.test(source), false, 'the hard-coded 8 s cycle is gone');

  const { api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    const panel = api.panel;
    panel.setTheme('rgb');
    panel.setRgbSpeed('normal');
    assert.equal(panel.panel.dataset.rgbSpeed, 'normal');
    assert.equal(panel.panel.style.getPropertyValue('--nt-hue-period'), '6s');
    assert.equal(panel.el.rgbSpeed.textContent, 'rgb: normal');
    panel.el.rgbSpeed.click();
    assert.equal(panel.panel.dataset.rgbSpeed, 'fast');
    assert.equal(panel.panel.style.getPropertyValue('--nt-hue-period'), '3s');
    assert.equal(panel.el.rgbSpeed.textContent, 'rgb: fast');
    panel.el.rgbSpeed.click();
    assert.equal(panel.panel.dataset.rgbSpeed, 'slow');
    assert.equal(panel.panel.style.getPropertyValue('--nt-hue-period'), '12s');
    panel.el.rgbSpeed.click();
    assert.equal(panel.panel.dataset.rgbSpeed, 'normal');
    assert.equal(panel.el.rgbSpeed.textContent, 'rgb: normal');
  } finally {
    stop();
  }
});

test('the footer keeps the credit clear of the resize handle and wraps the warning', () => {
  const source = read('80-panel-css.js');
  assert.match(source, /\.foot\{[^}]*padding:8px 22px 8px 14px/,
    'the footer leaves room for the 18 px resize handle');
  assert.match(source, /\.foot \.made\{flex:none;white-space:nowrap/);
  assert.match(source, /\.foot \.warnline\{flex:1 1 100%;order:3;min-width:0;text-align:left;white-space:normal;overflow:visible/);
  assert.match(source, /\.foot \.warnline:empty\{display:none\}/);
  const { api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    const foot = api.panel.panel.querySelector('.foot');
    const made = foot.querySelector('.made');
    const warn = foot.querySelector('.warnline');
    assert.equal(made.textContent, 'made by players');
    assert.equal(warn.textContent, '', 'no warning by default, so the row hides');
    api.panel.render({ autoPlay: false, status: 'idle', warn: 'tilt stop: 2 losses in a row' });
    assert.equal(warn.textContent, 'tilt stop: 2 losses in a row');
    api.panel.render({ autoPlay: false, status: 'idle', warn: '' });
    assert.equal(warn.textContent, '', 'the warning clears again');
  } finally {
    stop();
  }
});

test('the paper theme keeps the new chips, clock and dock readable', () => {
  const source = read('80-panel-css.js');
  for (const piece of [
    '.panel[data-theme="paper"] .state-pill[data-state="running"]{',
    '.panel[data-theme="paper"] .chip.afk.on{color:var(--acc);background:var(--acc-dim)',
    '.panel[data-theme="paper"] .chip.legit::before{background:var(--acc)}',
    '.panel[data-theme="paper"] .pace{background:var(--surface-2);border-color:var(--line);color:var(--dim)}',
    '.panel[data-theme="paper"] .set-on{background:var(--acc-dim);border-color:var(--line-strong);color:var(--acc)}',
    '.panel[data-theme="paper"] .history{background:var(--surface-3);border-top-color:var(--line);color:var(--dim)}',
    '.panel[data-theme="paper"] .foot{background:var(--surface-3)}'
  ]) {
    assert.ok(source.includes(piece), `paper override missing: ${piece}`);
  }
  assert.equal(/\.panel\[data-theme="paper"\] \.chip\.afk\.on\{color:var\(--ink-on-acc\);background:var\(--acc\)\}/.test(source), false,
    'the paper AFK chip is no longer a solid fill');
});

test('the chips row and the dock fit a 328 px panel', () => {
  const source = read('80-panel-css.js');
  const blocks = [...source.matchAll(/@media \(max-width:380px\)\{([\s\S]*?)\n\}/g)].map((m) => m[1]);
  const narrow = blocks.find((body) => body.includes('.state-pill{display:none}'));
  assert.ok(narrow, 'the narrow screen block is missing');
  assert.match(narrow, /\.mode-bar\{padding:0 10px 8px;gap:8px\}/);
  assert.match(narrow, /\.mode-toggle\{height:26px;padding:0 8px 0 6px;font-size:10px;gap:6px\}/);
  assert.match(narrow, /\.chips\{padding:0 10px 8px;gap:4px\}/);
  assert.match(narrow, /\.chip\{height:24px;padding:0 8px;font-size:10px;gap:4px\}/);
  assert.match(narrow, /\.pace\{padding:3px 5px;font-size:9\.5px;min-width:22px\}/);
  assert.match(narrow, /\.foot\{padding:8px 20px 8px 10px\}/);
  assert.match(narrow, /\.state-pill\{display:none\}/);
  const compact = [...source.matchAll(/@media \(max-width:440px\)\{([\s\S]*?)\n\}/g)]
    .map((m) => m[1])
    .find((body) => body.includes('.state-pill{display:none}'));
  assert.ok(compact, 'the 440 px block is missing');
  assert.match(compact, /\.chip\{height:25px;padding:0 8px;font-size:10px;gap:4px\}/);
  assert.match(compact, /\.pace\{padding:3px 5px;font-size:9\.5px;min-width:22px\}/);
});

test('the Simple / Advanced toggle sits in the header block and keeps its saved choice', () => {
  const markup = read('81-panel-html.js');
  const modeBar = /<div class="mode-bar">([\s\S]*?)<\/div>/.exec(markup);
  assert.ok(modeBar, 'the mode bar is missing');
  assert.match(modeBar[1], /data-el="mode"/, 'the toggle lives in the mode bar');
  assert.match(modeBar[1], /data-el="modeTxt"/, 'and names the current mode');
  assert.match(modeBar[1], /class="mode-track"/, 'with a switch track');
  const chips = /<div class="chips">([\s\S]*?)<\/div>/.exec(markup);
  assert.ok(chips, 'the chips row is missing');
  assert.equal(chips[1].includes('data-el="mode"'), false, 'the chips row no longer carries the mode toggle');
  assert.ok(markup.indexOf('class="mode-bar"') < markup.indexOf('class="chips"'), 'the mode bar sits above the chips');
  assert.ok(markup.indexOf('class="mode-bar"') > markup.indexOf('class="head"'), 'and below the header row');
  const { window, api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    const mode = api.panel.el.mode;
    assert.ok(mode.closest('.mode-bar'), 'the toggle is in the mode bar');
    assert.equal(mode.closest('.chips'), null, 'and not in the chips row');
    assert.equal(mode.closest('.head'), null, 'the mode bar is not inside the drag area');
    assert.equal(api.panel.el.modeTxt.textContent, 'SIMPLE');
    assert.equal(mode.getAttribute('aria-pressed'), 'false');
    mode.dispatchEvent(new window.Event('click', { bubbles: true }));
    assert.equal(api.panel.panel.dataset.mode, 'advanced');
    assert.equal(api.panel.el.modeTxt.textContent, 'ADVANCED');
    assert.equal(mode.getAttribute('aria-pressed'), 'true');
    assert.equal(JSON.parse(window.localStorage.getItem(KEY)).panelMode, 'advanced', 'the choice is saved');
    mode.dispatchEvent(new window.Event('click', { bubbles: true }));
    assert.equal(api.panel.panel.dataset.mode, 'simple');
    assert.equal(JSON.parse(window.localStorage.getItem(KEY)).panelMode, 'simple');
  } finally {
    stop();
  }
});
