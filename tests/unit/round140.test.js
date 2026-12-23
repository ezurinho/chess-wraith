// Round 140: threat rings on the board, the Plan row and cheaper repaints.
// The Threats card already names the loose and pinned pieces in words; the
// board now rings them in the same colours. The Plan row names the move AUTO
// will really play (the chooser can pick another move inside the human band),
// and the panel stops redoing the expensive reads on every engine info line.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { loadFragments } = require('./helpers');
const { bootSource, START } = require('./harness');
const { ALL_FRAGMENTS, PANEL_FRAGMENTS, readSource } = require('./fragments.js');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const versionRe = (prefix, suffix = '') => new RegExp(prefix + VERSION.replace(/\./g, '\\.') + suffix);

const dom = new JSDOM('<!doctype html><html><body><div id="board"></div></body></html>');
const overlay = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '45-overlay.js'],
  '{ overlayCell, overlayRing, overlayMarks, paintBoardOverlay }',
  { document: dom.window.document, getComputedStyle: dom.window.getComputedStyle.bind(dom.window) }
);
const board = dom.window.document.getElementById('board');

function boot(seed) {
  return bootSource(ALL_FRAGMENTS.map(read).join('\n'), { seed });
}

test('overlayMarks rings your loose pieces, theirs and your pins in card order', () => {
  const threats = {
    you: [{ square: 'c4' }, { square: 'e2' }],
    them: [{ square: 'd5' }],
    pins: [{ square: 'e2' }, { square: 'g2' }]
  };
  const marks = overlay.overlayMarks(threats, false);
  assert.deepEqual(marks.map((m) => `${m.kind}:${m.square}`), ['you:c4', 'you:e2', 'them:d5', 'pin:g2']);
  assert.equal(marks[0].color, '#ff6f6f');
  assert.equal(marks[2].color, '#ffd166');
  assert.equal(marks[3].color, '#63c8ff');
  assert.equal(marks[3].dashed, true);
  assert.equal(marks[0].dashed, false);
  // a1 is the bottom-left cell in a white view and the top-right in a black view
  assert.deepEqual({ ...overlay.overlayRing('a1', false) }, { cx: 0.5, cy: 7.5 });
  assert.deepEqual({ ...overlay.overlayRing('a1', true) }, { cx: 7.5, cy: 0.5 });
  assert.equal(overlay.overlayRing('z9', false), null);
  assert.deepEqual(overlay.overlayMarks(null, false), []);
  assert.deepEqual(overlay.overlayMarks({ you: [{ square: 'z9' }, null, 5], them: 'x' }, false), []);
  assert.deepEqual(overlay.overlayMarks(threats, false, false), []);
});

test('paintBoardOverlay draws the threat rings and keeps them when arrows are off', () => {
  const threats = { you: [{ square: 'c4' }], them: [{ square: 'd5' }], pins: [{ square: 'g2' }] };
  overlay.paintBoardOverlay(board, [{ bestUci: 'e2e4', pv: ['e2e4', 'e7e5'] }], false, true, true, threats, true);
  const svg = board.querySelector('svg[data-cw-overlay]');
  assert.equal(svg.querySelectorAll('[data-cw-arrow]').length, 4);
  assert.equal(svg.querySelectorAll('[data-cw-mark="you"]').length, 1);
  assert.equal(svg.querySelectorAll('[data-cw-mark="them"]').length, 1);
  assert.equal(svg.querySelectorAll('[data-cw-mark="pin"]').length, 1);
  assert.equal(svg.querySelectorAll('[data-cw-mark="pin-halo"]').length, 1);
  assert.equal(svg.querySelector('[data-cw-mark="pin"]').getAttribute('stroke-dasharray'), '0.16 0.1');
  assert.equal(svg.querySelector('[data-cw-mark="you"]').getAttribute('cx'), '2.5');
  assert.equal(svg.querySelector('[data-cw-mark="you"]').getAttribute('cy'), '4.5');
  // arrows off: the rings stay
  overlay.paintBoardOverlay(board, [{ bestUci: 'e2e4', pv: ['e2e4', 'e7e5'] }], false, false, true, threats, true);
  assert.equal(svg.querySelectorAll('[data-cw-arrow]').length, 0);
  assert.equal(svg.querySelectorAll('[data-cw-mark="you"]').length, 1);
  // marks off and no arrows: the overlay is cleared
  overlay.paintBoardOverlay(board, null, false, false, true, threats, false);
  assert.equal(svg.querySelectorAll('[data-cw-mark]').length, 0);
  assert.equal(svg.getAttribute('data-sig'), null);
  // a new threat repaints even with the same move
  overlay.paintBoardOverlay(board, [{ bestUci: 'e2e4' }], false, true, true, { you: [{ square: 'c4' }] }, true);
  const before = svg.getAttribute('data-sig');
  overlay.paintBoardOverlay(board, [{ bestUci: 'e2e4' }], false, true, true, { you: [{ square: 'f7' }] }, true);
  assert.notEqual(svg.getAttribute('data-sig'), before);
  assert.equal(svg.querySelector('[data-cw-mark="you"]').getAttribute('cx'), '5.5');
});

test('statusView keeps the threat search per FEN and refreshPanel paints the rings', () => {
  const { window, api, stop } = boot();
  try {
    api.state.autoPlay = false;
    api.state.thinking = true;
    const fen = '4r2k/8/8/1p6/2N5/8/4B3/4K3 w - - 0 1';
    api.state.snapshot = { fen, turn: 'w', turnCertain: true, flipped: false, ply: 4, uciMoves: ['e2e4', 'e7e5'] };
    const first = api.statusView();
    const second = api.statusView();
    assert.equal(first.threats, second.threats, 'the same FEN reuses the threat read');
    assert.equal(first.threats.you[0].square, 'c4');
    assert.equal(first.threats.pins[0].square, 'e2');
    api.state.snapshot = { ...api.state.snapshot, fen: START };
    const third = api.statusView();
    assert.notEqual(third.threats, first.threats, 'a new FEN runs the threat read again');
    assert.equal(third.threats.you.length, 0);

    api.state.snapshot = { fen, turn: 'w', turnCertain: true, flipped: false, ply: 4, uciMoves: ['e2e4', 'e7e5'] };
    api.refreshPanel();
    const svg = api.state.boardEl.querySelector('svg[data-cw-overlay]');
    assert.ok(svg, 'the overlay svg is mounted on the board');
    assert.equal(svg.querySelectorAll('[data-cw-mark="you"]').length, 1);
    assert.equal(svg.querySelectorAll('[data-cw-mark="pin"]').length, 1);

    const sw = api.panel.panel.querySelector('[data-toggle="threatMarks"]');
    assert.ok(sw, 'the Tune board card has a threat marks switch');
    assert.equal(sw.getAttribute('aria-checked'), 'true');
    sw.dispatchEvent(new window.Event('click', { bubbles: true }));
    assert.equal(api.cfg.threatMarks, false);
    assert.equal(api.state.boardEl.querySelectorAll('[data-cw-mark]').length, 0, 'the rings clear when the switch is off');
    assert.equal(JSON.parse(window.localStorage.getItem('chess-wraith-settings-v1:tester')).threatMarks, false);
  } finally {
    stop();
  }
});

test('the Plan row names the move AUTO will play and clears with the timer', () => {
  const { api, stop } = boot();
  try {
    api.state.autoPlay = false;
    api.state.thinking = true;
    const fen = START;
    api.state.snapshot = { fen, turn: 'w', turnCertain: true, flipped: false, ply: 0, uciMoves: [] };
    api.armAutoMove('g1f3', fen, { line: { bestSan: 'Nf3' } }, 4000, {});
    const view = api.statusView();
    assert.ok(view.plan, 'a plan is shown while the timer is armed');
    assert.equal(view.plan.san, 'Nf3');
    assert.ok(view.plan.inMs > 3000 && view.plan.inMs <= 4000, `inMs ${view.plan.inMs}`);
    api.refreshPanel();
    assert.match(api.panel.el.plan.textContent, /^Nf3 · in \d+s$/);
    assert.match(api.panel.el.plan.title, /AUTO will play Nf3/);
    api.clearAutoTimer();
    assert.equal(api.statusView().plan, null, 'a cleared timer clears the plan');
    api.refreshPanel();
    assert.equal(api.panel.el.plan.textContent, '–');
  } finally {
    stop();
  }
});

test('the archive summary is cached by its raw text and read again after a new game', () => {
  const { api, window, stop } = boot((store) => {
    store.setItem('chess-wraith-pgn-archive-v1:tester', JSON.stringify([
      { name: 'a.pgn', at: 1, text: '[Event "A"]\n1. e4 *' }
    ]));
  });
  try {
    const first = api.statusView().pgnArchive;
    const second = api.statusView().pgnArchive;
    assert.equal(first, second, 'the same archive text reuses the summary object');
    assert.equal(first.count, 1);
    window.localStorage.setItem('chess-wraith-pgn-archive-v1:tester', JSON.stringify([
      { name: 'b.pgn', at: 2, text: '[Event "B"]\n1. d4 *' },
      { name: 'a.pgn', at: 1, text: '[Event "A"]\n1. e4 *' }
    ]));
    const third = api.statusView().pgnArchive;
    assert.notEqual(third, first);
    assert.equal(third.count, 2);
  } finally {
    stop();
  }
});

test('engine progress repaints once per window and the final result paints at once', async () => {
  const { api, stop, window } = boot();
  try {
    // The 4 s update check repaints the panel when it finishes; keep it out of
    // the paint count on a slow machine.
    api.state.updateChecking = true;
    // Let the boot's own async work (engine ready, rating and repertoire reads,
    // the first scan) finish before counting paints.
    const deadline = Date.now() + 4000;
    while (Date.now() < deadline && !(api.engine.ready && api.state.analysis)) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    api.state.autoPlay = false;
    api.state.thinking = true;
    // A FEN that is not the boot board: the boot search's own progress lines
    // are ignored, so only the lines this test sends reach the panel.
    const fen = '4r2k/8/8/1p6/2N5/8/4B3/4K3 w - - 0 1';
    let paints = 0;
    let allPaints = 0;
    const original = api.panel.render.bind(api.panel);
    api.panel.render = (view) => {
      allPaints += 1;
      // The boot's own async work can still paint after the wait above. Only
      // the paints for this test's FEN count, so a late boot paint cannot land
      // in the burst window.
      if (api.state.snapshot && api.state.snapshot.fen === fen) paints += 1;
      return original(view);
    };
    // Wait for a quiet window so the next scan tick is far away and cannot
    // replace the snapshot in the middle of the burst.
    let lastPaint = allPaints;
    let quietSince = Date.now();
    const quietDeadline = Date.now() + 6000;
    while (Date.now() < quietDeadline) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      if (allPaints !== lastPaint) {
        lastPaint = allPaints;
        quietSince = Date.now();
      } else if (Date.now() - quietSince >= 250) {
        break;
      }
    }
    // Take the fixture board out of the page. The 2 s scan tick would find it
    // and replace this test's snapshot in the middle of the burst.
    const fixture = window.document.querySelector('wc-chess-board');
    if (fixture) fixture.remove();
    api.state.snapshot = { fen, turn: 'w', turnCertain: true, flipped: false, ply: 4, uciMoves: ['e2e4', 'e7e5'] };
    api.state.analysis = null;
    api.state.boardEl = null;
    // Stop every page timer (scan tick, update check, heartbeat, a late boot
    // search) so only the progress timer can paint during the burst.
    api.clearTimers();
    const result = (depth) => ({
      fen,
      turn: 'w',
      flipped: false,
      lines: [{ bestUci: 'e2e4', bestSan: 'e4', whiteCp: 20, depth, pv: ['e2e4'] }],
      bestmove: 'e2e4',
      depth,
      final: false
    });
    api.engine.onProgress(result(10));
    const afterFirst = paints;
    assert.ok(afterFirst >= 1, 'the first progress line paints');
    api.engine.onProgress(result(11));
    api.engine.onProgress(result(12));
    api.engine.onProgress(result(13));
    assert.equal(paints, afterFirst, 'lines inside the window wait for one paint');
    assert.equal(api.state.analysis.lines[0].depth, 13, 'the state follows every line');
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.equal(paints, afterFirst + 1, 'one trailing paint covers the burst');
    api.engine.onFinal({ ...result(14), final: true });
    assert.equal(paints, afterFirst + 2, 'the final result paints at once');
  } finally {
    stop();
  }
});

test('the shipped panel and bundle carry the threat marks, the Plan row and the version', () => {
  const panel = readSource(PANEL_FRAGMENTS);
  assert.ok(panel.includes('data-toggle="threatMarks"'), 'Tune has the threat marks switch');
  assert.ok(panel.includes('data-el="plan"'), 'Live has the Plan row');
  assert.ok(read('10-config.js').includes('threatMarks: true'), 'config carries the default');
  assert.match(read('10-config.js'), versionRe("const VERSION = '", "';"));
  assert.match(read('00-header.js'), versionRe('\\/\\/ @version\\s+'));
  const bundle = fs.readFileSync(path.join(ROOT, 'chess-wraith.user.js'), 'utf8');
  assert.match(bundle, versionRe('\\/\\/ @version\\s+'));
  assert.ok(bundle.includes('function overlayMarks('));
  assert.ok(bundle.includes('data-toggle="threatMarks"'));
  assert.ok(bundle.includes('data-el="plan"'));
});
