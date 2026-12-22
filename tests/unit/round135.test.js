// Round 135: full auto without a folder pick. Every finished game is archived
// in the browser (keyed by account, capped, deduplicated) with no click and no
// permission prompt; an already-granted PGN folder still gets a second copy.
// The archive card in Info shows the count and copies every stored PGN.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragments } = require('./helpers');
const { bootSource, START } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const versionText = VERSION.replace(/\./g, '\\.');
const api = loadFragments(['65-afk.js'], `{
  PGN_ARCHIVE_PREFIX, PGN_ARCHIVE_MAX_GAMES, PGN_ARCHIVE_MAX_CHARS,
  pgnArchiveKey, pgnArchiveSizeText, capPgnArchive, parsePgnArchive,
  addPgnArchive, uniquePgnName, pgnArchiveSummary, pgnArchiveText
}`);
const FRAGMENTS = [
  '10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '40-board.js',
  '45-overlay.js', '50-engine.js', '55-pace.js', '60-analysis.js', '62-report.js',
  '65-afk.js', '70-input.js', '80-panel.js', '90-boot.js'
];

test('archive helpers keep newest games, drop junk, dedupe text and cap size', () => {
  assert.equal(api.pgnArchiveKey(' Alice '), 'chess-wraith-pgn-archive-v1:Alice');
  assert.equal(api.pgnArchiveKey(''), 'chess-wraith-pgn-archive-v1:guest');
  assert.equal(api.pgnArchiveKey(null), 'chess-wraith-pgn-archive-v1:guest');
  assert.deepEqual(api.parsePgnArchive('not json'), []);
  assert.deepEqual(api.parsePgnArchive(null), []);
  assert.deepEqual(api.parsePgnArchive([null, 5, { name: 'x' }, { text: '   ' }]), []);
  const parsed = api.parsePgnArchive(JSON.stringify([
    { name: 'b.pgn', at: '12', result: 'win', text: '[Event "B"]\n1. e4 *' },
    { name: 'a.pgn', at: -3, result: 7, text: ' [Event "A"] 1. d4 * ' },
    { name: 'junk.pgn', text: 42 }
  ]));
  assert.equal(parsed.length, 2);
  assert.deepEqual(parsed[0], { name: 'b.pgn', at: 12, result: 'win', text: '[Event "B"]\n1. e4 *' });
  assert.deepEqual(parsed[1], { name: 'a.pgn', at: 0, result: '7', text: ' [Event "A"] 1. d4 * ' });

  let list = [];
  for (let i = 0; i < 45; i += 1) {
    list = api.addPgnArchive(list, { name: `g${i}.pgn`, at: i, result: 'win', text: `[Event "${i}"]\n1. e4 *` });
  }
  assert.equal(list.length, api.PGN_ARCHIVE_MAX_GAMES);
  assert.equal(list[0].name, 'g44.pgn');
  assert.equal(list[list.length - 1].name, 'g5.pgn');

  // Saving the exact same game text again replaces it instead of duplicating.
  const again = api.addPgnArchive(list, { name: 'renamed.pgn', at: 99, text: '[Event "20"]\n1. e4 *' });
  assert.equal(again.length, list.length);
  assert.equal(again[0].name, 'renamed.pgn');
  assert.equal(again.filter((entry) => entry.text === '[Event "20"]\n1. e4 *').length, 1);

  // Junk never removes what is already archived.
  assert.equal(api.addPgnArchive(list, null).length, list.length);
  assert.equal(api.addPgnArchive(list, { text: '' }).length, list.length);
  assert.equal(api.addPgnArchive(list, { text: '   ' }).length, list.length);

  // Character cap: the newest entry that fits stays, the tail is cut.
  const big = 'x'.repeat(api.PGN_ARCHIVE_MAX_CHARS - 10);
  const capped = api.capPgnArchive([{ name: 'one.pgn', text: big }, { name: 'two.pgn', text: 'y'.repeat(100) }]);
  assert.equal(capped.length, 1);
  assert.equal(capped[0].name, 'one.pgn');
});

test('archive names stay unique inside one minute and the summary names the count', () => {
  const base = 'chess-wraith-1.135.0-202612221200.pgn';
  assert.equal(api.uniquePgnName(base, []), base);
  assert.equal(api.uniquePgnName(base, null), base);
  const taken = [
    { name: base },
    { name: 'chess-wraith-1.135.0-202612221200-2.pgn' }
  ];
  assert.equal(
    api.uniquePgnName(base, taken),
    'chess-wraith-1.135.0-202612221200-3.pgn'
  );

  assert.deepEqual(api.pgnArchiveSummary([]), { count: 0, bytes: 0, text: 'no games saved yet' });
  assert.deepEqual(api.pgnArchiveSummary(null), { count: 0, bytes: 0, text: 'no games saved yet' });
  assert.equal(api.pgnArchiveSizeText(0), '0 B');
  assert.equal(api.pgnArchiveSizeText(512), '512 B');
  assert.equal(api.pgnArchiveSizeText(1536), '2 KB');
  assert.equal(api.pgnArchiveSizeText('nope'), '0 B');
  assert.deepEqual(api.pgnArchiveSummary([{ text: 'abcd' }]), { count: 1, bytes: 4, text: '1 game · 4 B' });
  assert.equal(api.pgnArchiveSummary([{ text: 'abcd' }, { text: 'efgh' }]).text, '2 games · 8 B');
  assert.equal(api.pgnArchiveText([{ text: ' first \n' }, { text: '' }, { text: 'second' }]), 'first\n\nsecond');
  assert.equal(api.pgnArchiveText(null), '');
});

test('a finished game is archived in the browser with no click and no folder', async () => {
  const { api: booted, window, stop } = bootSource(FRAGMENTS.map(read).join('\n'));
  try {
    assert.equal(booted.cfg.autoSavePgn, true);
    assert.equal(booted.statusView().pgnAuto, 'PGN auto-save on · saved in browser');
    assert.equal(booted.statusView().pgnArchive.count, 0);
    booted.state.snapshot = { fen: START, turn: 'w', turnCertain: true, flipped: false, ply: 2, uciMoves: ['e2e4', 'e7e5'] };
    booted.state.gameOverSeen = true;
    booted.state.lastReport = {
      result: 'win', moves: 2, color: 'white', rating: 1334, at: Date.now(),
      review: { errors: 0, inaccuracy: 0, mistake: 0, blunder: 0, accuracy: 91.2 }
    };
    booted.state.moveLog = [{ ply: 1, side: 'w', san: 'e4', loss: 3 }];
    assert.equal(await booted.autoSavePgn(), true);
    const { name, archived, savedFile } = booted.state.pgnAuto;
    assert.equal(archived, true);
    assert.equal(savedFile, false, 'no folder was needed');
    assert.match(name, /^chess-wraith-\d+\.\d+\.\d+-\d{12}\.pgn$/);

    const stored = JSON.parse(window.localStorage.getItem('chess-wraith-pgn-archive-v1:tester'));
    assert.equal(stored.length, 1);
    assert.equal(stored[0].name, name);
    assert.equal(stored[0].result, 'win');
    assert.match(stored[0].text, /\[Annotator "Chess Wraith"\]/);
    assert.match(stored[0].text, /1\. e4 \{ 3 cp · clean \} e5 1-0/);

    const view = booted.statusView();
    assert.equal(view.pgnAuto, `auto-saved ${name}`);
    assert.equal(view.pgnArchive.count, 1);
    assert.match(view.pgnArchive.text, /^1 game · /);
    assert.ok(view.fullAuto.text.includes(`auto-saved ${name}`));

    // Info card paints the count and the archive copies every game at once.
    booted.panel.render(view);
    assert.match(booted.panel.el.pgnArchiveState.textContent, /^1 game · /);
    assert.equal(booted.panel.el.pgnArchiveState.dataset.state, 'ok');

    let written = '';
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text) => { written = text; } }
    });
    booted.panel.el.copyArchive.dispatchEvent(new window.Event('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.match(written, /\[Annotator "Chess Wraith"\]/);
    assert.equal(booted.state.warn, 'archive copied (1 game)');
    booted.engine.onReady('ready');
    assert.match(booted.state.warn, /^archive copied/, 'the engine handshake keeps the notice');

    // The same game scanned again does not stack a duplicate.
    assert.equal(await booted.autoSavePgn(), true);
    assert.equal(booted.statusView().pgnArchive.count, 1);

    // A different game in the same minute gets its own name and stays first.
    booted.state.lastReport = { result: 'loss', moves: 2, color: 'white', rating: 1334, at: Date.now() };
    booted.state.snapshot = { fen: START, turn: 'w', turnCertain: true, flipped: false, ply: 2, uciMoves: ['d2d4', 'g8f6'] };
    booted.state.moveLog = [{ ply: 1, side: 'w', san: 'd4', loss: 1 }];
    assert.equal(await booted.autoSavePgn(), true);
    const second = booted.state.pgnAuto.name;
    // Inside one minute the name gets a -2 suffix; if the wall clock crossed a
    // minute between the two saves, the second game keeps a fresh minute stamp.
    assert.notEqual(second, name);
    assert.ok(
      second === name.replace(/\.pgn$/, '-2.pgn') || /^chess-wraith-\d+\.\d+\.\d+-\d{12}\.pgn$/.test(second),
      'a different game in the same minute gets -2, or its own minute stamp after a minute rollover'
    );
    const two = JSON.parse(window.localStorage.getItem('chess-wraith-pgn-archive-v1:tester'));
    assert.equal(two.length, 2);
    assert.equal(two[0].name, second);
    assert.equal(two[0].result, 'loss');
    assert.equal(booted.statusView().pgnArchive.count, 2);
    booted.panel.render(booted.statusView());
    assert.match(booted.panel.el.pgnArchiveState.textContent, /^2 games · /);

    // Switched off: nothing is archived or written.
    booted.cfg.autoSavePgn = false;
    assert.equal(await booted.autoSavePgn(), false);
    assert.equal(booted.statusView().pgnArchive.count, 2);
    assert.match(booted.statusView().fullAuto.text, /PGN auto-save off$/);
  } finally {
    stop();
  }
});

test('an empty archive says so instead of copying nothing', async () => {
  const { api: booted, window, stop } = bootSource(FRAGMENTS.map(read).join('\n'));
  try {
    let asked = 0;
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => { asked += 1; } }
    });
    booted.panel.el.copyArchive.dispatchEvent(new window.Event('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(asked, 0);
    assert.equal(booted.state.warn, 'no archived games yet');
    assert.equal(booted.panel.el.pgnArchiveState.textContent, 'no games saved yet');
    assert.equal(booted.panel.el.pgnArchiveState.dataset.state, 'idle');
    booted.engine.onReady('ready');
    assert.equal(booted.state.warn, 'no archived games yet');
  } finally {
    stop();
  }
});

test('the archive card, helpers and version ship in the panel and the bundle', () => {
  const panel = read('80-panel.js');
  const boot = read('90-boot.js');
  assert.ok(panel.includes('data-el="pgnArchiveState"'), 'Info card shows the archive count');
  assert.ok(panel.includes('data-el="copyArchive"'), 'Info card has copy archive');
  assert.ok(panel.includes("on(this.el.copyArchive, 'click'"), 'copy archive is wired');
  assert.ok(panel.includes('saved in browser'), 'the Moves line names the browser save');
  assert.ok(boot.includes('async function copyArchive()'), 'copyArchive exists');
  assert.ok(boot.includes('pgnArchive: pgnArchiveNow(),'), 'statusView carries the archive');
  assert.ok(boot.includes('copyArchive,\n    resumeAuto,') || boot.includes('copyArchive,\n  hide:'), 'handler reaches the panel');
  assert.equal(/a\.download\s*=/.test(boot), false, 'still never a browser download');
  assert.match(read('10-config.js'), new RegExp(`const VERSION = '${versionText}';`));
  assert.match(read('00-header.js'), new RegExp(`// @version\\s+${versionText}`));
  const bundle = fs.readFileSync(path.join(ROOT, 'chess-wraith.user.js'), 'utf8');
  assert.match(bundle, new RegExp(`// @version\\s+${versionText}`));
  assert.ok(bundle.includes("const PGN_ARCHIVE_PREFIX = 'chess-wraith-pgn-archive-v1'"));
  assert.ok(bundle.includes('function addPgnArchive(list, item)'));
  assert.ok(bundle.includes('async function copyArchive()'));
  assert.ok(bundle.includes('data-el="copyArchive"'));
  assert.ok(fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8').includes('PGN archive'));
  assert.ok(fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8').includes('## 1.135.0 - '));
});
