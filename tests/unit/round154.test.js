// Round 154: the UI pass. Simple is truly simple (no rail, no log dock, no
// AFK chip, no copy row), the verdict reads as one plain sentence, Stats has
// a jump row, the empty states name the next action and every label keeps a
// readable floor. These checks pin the CSS pieces, the copy and the live DOM.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { bootSource } = require('./harness');
const { ALL_FRAGMENTS: FRAGMENTS, PANEL_FRAGMENTS, readSource } = require('./fragments.js');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const KEY = 'chess-wraith-settings-v1:tester';

function boot(seed) {
  return bootSource(FRAGMENTS.map(read).join('\n'), seed ? { seed } : {});
}

test('simple mode hides the rail, the log dock, the AFK chip and the copy row', () => {
  const source = readSource(PANEL_FRAGMENTS);
  const bundle = fs.readFileSync(path.join(ROOT, 'chess-wraith.user.js'), 'utf8');
  for (const piece of [
    '.panel[data-mode="simple"] .tabs,',
    '.panel[data-mode="simple"] .chip.afk,',
    '.panel[data-mode="simple"] .history,',
    '.panel[data-mode="simple"] .v-live .card-actions{display:none}'
  ]) {
    assert.ok(source.includes(piece), `panel source is missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle is missing ${piece}`);
  }
  const { api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    assert.equal(api.panel.panel.dataset.mode, 'simple');
    assert.equal(api.panel.el.modeTxt.textContent, 'SIMPLE');
    assert.equal(api.panel.el.statsNav.querySelectorAll('[data-jump]').length, 5);
  } finally {
    stop();
  }
});

test('a ready verdict reads as one plain sentence', () => {
  const { api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    api.state.autoPlay = false;
    const say = (evalText) => {
      api.panel.render({
        analysis: { lines: [{ evalText, bestSan: 'Nf3', depth: 12, sanLine: 'Nf3 d5' }] },
        ply: 5
      });
      return {
        side: api.panel.el.verdictSide.textContent,
        text: api.panel.el.verdictText.textContent,
        cp: api.panel.el.verdictCp.textContent,
        state: api.panel.el.verdict.dataset.state
      };
    };
    assert.deepEqual(say('+0.40'), { side: 'White', text: 'White is a little better', cp: '+0.40', state: 'ready' });
    assert.deepEqual(say('+0.90'), { side: 'White', text: 'White is a little better', cp: '+0.90', state: 'ready' });
    assert.deepEqual(say('+1.40'), { side: 'White', text: 'White is clearly better', cp: '+1.40', state: 'ready' });
    assert.deepEqual(say('-1.50'), { side: 'Black', text: 'Black is clearly better', cp: '-1.50', state: 'ready' });
    assert.deepEqual(say('-3.20'), { side: 'Black', text: 'Black is winning', cp: '-3.20', state: 'ready' });
    assert.deepEqual(say('+M3'), { side: 'White', text: 'White mates in 3', cp: '+M3', state: 'ready' });
    assert.deepEqual(say('-M2'), { side: 'Black', text: 'Black mates in 2', cp: '-M2', state: 'ready' });
    assert.deepEqual(say('+0.10'), { side: 'Level', text: 'Level position', cp: '+0.10', state: 'ready' });
    assert.deepEqual(say('+1.2.3'), { side: 'Score', text: 'score ready', cp: '+1.2.3', state: 'ready' });

    // Loading and idle copy stay as they were.
    api.panel.render({ analysis: { lines: [] }, ply: 5 });
    assert.equal(api.panel.el.verdictText.textContent, 'waiting for the engine score');
    api.panel.render({ analysis: { lines: [] }, ply: 0 });
    assert.equal(api.panel.el.verdictText.textContent, 'open a game to read the position');
  } finally {
    stop();
  }
});

test('the stats jump row names five groups and finds their cards', () => {
  const { window, api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    api.panel.setTab('stats', false);
    const nav = api.panel.el.statsNav;
    assert.equal(nav.getAttribute('aria-label'), 'Jump to a stats group');
    const buttons = [...nav.querySelectorAll('[data-jump]')];
    assert.deepEqual(buttons.map((btn) => btn.textContent), ['Form', 'Openings', 'Mistakes', 'Drills', 'Records']);
    assert.deepEqual(buttons.map((btn) => btn.dataset.jump), ['form', 'openings', 'mistakes', 'drills', 'records']);
    const targets = {
      form: api.panel.el.chart,
      openings: api.panel.el.statsOpenings,
      mistakes: api.panel.el.mistakeFeed,
      drills: api.panel.el.drillList,
      records: api.panel.el.recSummary
    };
    for (const btn of buttons) {
      const card = api.panel.jumpStats(btn.dataset.jump);
      assert.ok(card && card.classList.contains('card'), `jump ${btn.dataset.jump} finds a card`);
      assert.ok(card.contains(targets[btn.dataset.jump]), `jump ${btn.dataset.jump} finds its own card`);
      btn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    }
    assert.equal(api.panel.jumpStats('nope'), null, 'an unknown group does nothing');
    assert.equal(api.panel.jumpStats('constructor'), null, 'a prototype key does nothing');
  } finally {
    stop();
  }
});

test('empty states name the next action and the copy is plain', () => {
  const { api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    api.state.autoPlay = false;
    api.panel.setTab('stats', false);
    api.refreshPanel();
    assert.equal(api.panel.el.statsRecord.textContent, 'no games yet · play one game');

    api.state.reportHistory = [{ result: 'win', color: 'white', opening: 'e4', moves: 30, myAcpl: 40, myPerf: 1500, at: 1000 }];
    api.refreshPanel();
    assert.equal(api.panel.el.statsRecord.textContent, '1W · 0L · 0D · 100%');
    assert.equal(api.panel.el.statsPerf.textContent, '1500', 'the plays-like row is a plain number');

    api.panel.el.statsColor.value = 'black';
    api.refreshPanel();
    assert.equal(api.panel.el.statsRecord.textContent, 'no games match');
    api.panel.el.statsColor.value = 'all';
    api.state.reportHistory = [];
    api.refreshPanel();
    assert.equal(api.panel.el.statsRecord.textContent, 'no games yet · play one game');

    // Lines empty state: no board asks for a game, thinking says thinking.
    api.panel.render({ analysis: { lines: [] }, ply: 0, status: 'idle' });
    assert.equal(api.panel.el.lines.querySelector('.empty').textContent, 'Open a game to see the best moves.');
    api.panel.render({ analysis: { lines: [] }, ply: 0, status: 'thinking' });
    assert.equal(api.panel.el.lines.querySelector('.empty').textContent, 'thinking…');

    const markup = read('81-panel-html.js');
    assert.match(markup, /<span>Plays like<\/span>/);
    assert.match(markup, /<span>Rival loss \/ move<\/span>/);
    assert.match(markup, /<span>Saved from lost<\/span>/);
    assert.match(markup, /<span>Tune<\/span><b>changes save as you go<\/b>/);
    assert.match(markup, /data-toggle="playHidden" aria-checked="true"/);
  } finally {
    stop();
  }
});

test('the type floor, tap targets and the jump row keep the flat tokens', () => {
  const source = read('80-panel-css.js');
  const bundle = fs.readFileSync(path.join(ROOT, 'chess-wraith.user.js'), 'utf8');
  for (const piece of [
    '.card-t{font-size:12px}',
    '.card-s{font-size:11px}',
    '.row{font-size:12.5px}',
    '.row b{font-size:12.5px;min-width:0;overflow-wrap:anywhere;text-align:right}',
    '.verdict-h b{font-size:23px}',
    '.verdict-bar{height:16px}',
    '.stat b{font-size:36px}',
    '.sw{width:42px;height:24px}',
    '.sw[aria-checked="true"]::after{transform:translateX(20px)}',
    '.chip{height:28px;font-size:11px}',
    '.txtbtn{height:30px;font-size:11px}',
    '.tab{font-size:12px}',
    '.stats-nav{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px}',
    '.stats-jump{all:unset;box-sizing:border-box;min-height:28px;',
    '.stats-jump:focus-visible{outline:2px solid var(--acc);outline-offset:2px}',
    '.panel[data-theme="paper"] .stats-jump{background:var(--surface-2);border-color:var(--line)}'
  ]) {
    assert.ok(source.includes(piece), `panel source is missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle is missing ${piece}`);
  }
  const block = /\/\* 1\.153 UI pass:[\s\S]*?\/\* A 390-440 px window/.exec(source);
  assert.ok(block, 'the UI pass block is missing');
  assert.equal(/#[0-9a-f]{3,8}\b/i.test(block[0]), false, 'the UI pass uses tokens, not raw hex');
  assert.equal(/gradient|drop-shadow|text-shadow|nt-glow/.test(block[0]), false, 'the UI pass stays flat');
  assert.equal(/text-transform:\s*uppercase/i.test(block[0]), false, 'no uppercase labels');
  assert.equal(/transition:\s*all/.test(block[0]), false, 'no transition: all');
});
