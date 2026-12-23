// Round 142: the board shows the top three lines with their scores, the move
// line names tactics, and the Lines card says how clear the best move is.
// These checks pin the overlay pills, the tactic reads, the confidence line
// and the two new Tune switches.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { loadFragments } = require('./helpers');
const { bootSource } = require('./harness');
const { ALL_FRAGMENTS } = require('./fragments.js');
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const KEY = 'chess-wraith-settings-v1:tester';

const dom = new JSDOM('<!doctype html><html><body><div id="board"></div></body></html>');
const overlay = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '45-overlay.js'],
  '{ overlayArrow, overlayScoreText, overlayLabelBox, paintBoardOverlay }',
  { document: dom.window.document, getComputedStyle: dom.window.getComputedStyle.bind(dom.window) }
);
const board = dom.window.document.getElementById('board');

const analysis = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '60-analysis.js'],
  '{ explainBestMove, moveConfidence }'
);

function boot(seed) {
  return bootSource(ALL_FRAGMENTS.map(read).join('\n'), seed ? { seed } : {});
}

const LINES = [
  { bestUci: 'e2e4', bestSan: 'e4', pv: ['e2e4', 'e7e5'], whiteCp: 35, whiteMate: null, evalText: '+0.35', scoreCp: 35 },
  { bestUci: 'd2d4', bestSan: 'd4', pv: ['d2d4', 'd7d5'], whiteCp: 20, whiteMate: null, evalText: '+0.20', scoreCp: 20 },
  { bestUci: 'g1f3', bestSan: 'Nf3', pv: ['g1f3', 'g8f6'], whiteCp: 10, whiteMate: null, evalText: '+0.10', scoreCp: 10 }
];

test('the board score pill reads one decimal in pawns or the mate count', () => {
  assert.equal(overlay.overlayScoreText({ whiteCp: 35, whiteMate: null }), '+0.4');
  assert.equal(overlay.overlayScoreText({ whiteCp: -120, whiteMate: null }), '-1.2');
  assert.equal(overlay.overlayScoreText({ whiteCp: 0, whiteMate: null }), '0.0');
  assert.equal(overlay.overlayScoreText({ whiteCp: 30000, whiteMate: 3 }), '+M3');
  assert.equal(overlay.overlayScoreText({ whiteCp: -30000, whiteMate: -2 }), '-M2');
  assert.equal(overlay.overlayScoreText({ evalText: '+1.25' }), '+1.25');
  assert.equal(overlay.overlayScoreText(null), '');
});

test('a score pill sits beside its arrow and stays inside the board', () => {
  const arrow = overlay.overlayArrow('e2e4', false);
  const box = overlay.overlayLabelBox(arrow, '+0.4', 0, []);
  assert.ok(box, 'a label box is built');
  assert.equal(box.text, '+0.4');
  assert.ok(box.w > 0.6 && box.h > 0.3);
  assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.w <= 8 && box.y + box.h <= 8, 'the pill stays on the board');
  const second = overlay.overlayLabelBox(arrow, '+0.2', 0, [box]);
  assert.ok(Math.abs(second.cx - box.cx) > 0.5 || Math.abs(second.cy - box.cy) > 0.5, 'a second pill moves away');
  assert.equal(overlay.overlayLabelBox(null, '+0.4'), null);
  assert.equal(overlay.overlayLabelBox(arrow, ''), null);
});

test('candidate arrows draw the second and third lines with their scores', () => {
  overlay.paintBoardOverlay(board, LINES, false, true, true, null, true, true, true);
  const svg = board.querySelector('svg[data-cw-overlay]');
  assert.equal(svg.querySelectorAll('[data-cw-arrow]').length, 8, 'best, reply, second and third: four arrows');
  const labels = [...svg.querySelectorAll('[data-cw-label]')];
  assert.deepEqual(labels.map((g) => g.getAttribute('data-cw-label')), ['best', 'second', 'third']);
  assert.deepEqual(labels.map((g) => g.getAttribute('data-score')), ['+0.4', '+0.2', '+0.1']);
  assert.deepEqual(labels.map((g) => g.querySelector('text').textContent), ['+0.4', '+0.2', '+0.1']);
  const colors = [...svg.querySelectorAll('[data-cw-arrow="shaft"]')].map((n) => n.getAttribute('stroke'));
  assert.deepEqual(colors, ['#ff6f6f', '#ffd166', '#63c8ff', '#5cf2a0'], 'reply, third, second, best');
  for (const g of labels) {
    const rect = g.querySelector('rect');
    const x = Number(rect.getAttribute('x'));
    const y = Number(rect.getAttribute('y'));
    const w = Number(rect.getAttribute('width'));
    const h = Number(rect.getAttribute('height'));
    assert.ok(x >= 0 && y >= 0 && x + w <= 8 && y + h <= 8, 'the pill stays on the board');
  }
  const sig = svg.getAttribute('data-sig');
  overlay.paintBoardOverlay(board, LINES, false, true, true, null, true, true, true);
  assert.equal(svg.getAttribute('data-sig'), sig, 'the same lines repaint nothing');
});

test('candidate arrows and arrow scores have their own switches', () => {
  overlay.paintBoardOverlay(board, LINES, false, true, true, null, true, true, true);
  const svg = board.querySelector('svg[data-cw-overlay]');
  overlay.paintBoardOverlay(board, LINES, false, true, true, null, true, false, true);
  assert.equal(svg.querySelectorAll('[data-cw-arrow]').length, 4, 'candidates off: best and reply only');
  assert.deepEqual([...svg.querySelectorAll('[data-cw-label]')].map((g) => g.getAttribute('data-cw-label')), ['best']);
  overlay.paintBoardOverlay(board, LINES, false, true, true, null, true, true, false);
  assert.equal(svg.querySelectorAll('[data-cw-arrow]').length, 8, 'scores off keeps the arrows');
  assert.equal(svg.querySelectorAll('[data-cw-label]').length, 0, 'and drops every pill');
  overlay.paintBoardOverlay(board, LINES, false, true, true, null, true, false, false);
  assert.equal(svg.querySelectorAll('[data-cw-arrow]').length, 4);
  assert.equal(svg.querySelectorAll('[data-cw-label]').length, 0);
  assert.equal(svg.getAttribute('data-sig'), 'w|e2e4|e7e5|r1', 'the old signature stays when both are off');
});

test('candidate arrows skip a repeated move and a line without one', () => {
  const lines = [
    { bestUci: 'e2e4', pv: ['e2e4', 'e7e5'], whiteCp: 20, whiteMate: null },
    { bestUci: 'e2e4', pv: ['e2e4'], whiteCp: 20, whiteMate: null },
    { bestUci: '', whiteCp: 0 },
    { bestUci: 'd2d4', pv: ['d2d4'], whiteCp: 5, whiteMate: null },
    { bestUci: 'g1f3', pv: ['g1f3'], whiteCp: 0, whiteMate: null }
  ];
  overlay.paintBoardOverlay(board, lines, false, true, false, null, true, true, true);
  const svg = board.querySelector('svg[data-cw-overlay]');
  assert.equal(svg.querySelectorAll('[data-cw-arrow]').length, 6, 'best, second and third: three arrows, no reply');
  assert.deepEqual([...svg.querySelectorAll('[data-cw-label]')].map((g) => g.getAttribute('data-score')), ['+0.2', '+0.1', '0.0']);
});

test('a mate line gets a mate pill', () => {
  const lines = [
    { bestUci: 'd1h5', pv: ['d1h5'], whiteCp: 30000, whiteMate: 2 },
    { bestUci: 'e2e4', pv: ['e2e4'], whiteCp: 30, whiteMate: null }
  ];
  overlay.paintBoardOverlay(board, lines, false, true, false, null, true, true, true);
  const svg = board.querySelector('svg[data-cw-overlay]');
  assert.deepEqual([...svg.querySelectorAll('[data-cw-label]')].map((g) => g.getAttribute('data-score')), ['+M2', '+0.3']);
});

test('the move line names forks, pins, saves, defences and won pieces', () => {
  assert.equal(analysis.explainBestMove('2r1k3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'b5d6'), 'forks the king and the rook');
  assert.equal(analysis.explainBestMove('7k/3q1r2/8/8/2N5/8/8/4K3 w - - 0 1', 'c4e5'), 'forks the queen and the rook');
  assert.equal(analysis.explainBestMove('7k/1r3r2/8/8/2N5/8/8/4K3 w - - 0 1', 'c4d6'), 'forks the two rooks');
  assert.equal(analysis.explainBestMove('4k3/8/2n5/8/2B5/8/8/4K3 w - - 0 1', 'c4b5'), 'pins the knight to the king');
  assert.equal(analysis.explainBestMove('4k3/6b1/8/8/8/2N5/8/4K3 w - - 0 1', 'c3d5'), 'saves the knight');
  assert.equal(analysis.explainBestMove('2r4k/8/8/8/2B5/8/R7/4K3 w - - 0 1', 'a2c2'), 'defends the bishop on c4');
  assert.equal(analysis.explainBestMove('4k3/8/8/8/8/7n/8/4K2R w - - 0 1', 'h1h3'), 'wins the knight on h3');
  assert.equal(analysis.explainBestMove('4k3/8/3p4/4n3/8/5N2/8/4K3 w - - 0 1', 'f3e5'), 'takes the knight on e5');
  assert.equal(analysis.explainBestMove(START, 'g1f3'), 'develops the knight to f3', 'a quiet move stays quiet');
});

test('the confidence line reads the gap to the second line', () => {
  assert.equal(analysis.moveConfidence(null), null);
  assert.equal(analysis.moveConfidence([{ bestUci: 'e2e4', scoreCp: 20 }]), null);
  assert.equal(analysis.moveConfidence([{ bestUci: 'e2e4', scoreCp: 20 }, { bestUci: '', scoreCp: 0 }]), null);
  const clear = analysis.moveConfidence([{ bestUci: 'e2e4', scoreCp: 140 }, { bestUci: 'd2d4', scoreCp: 0 }]);
  assert.equal(clear.label, 'clear');
  assert.equal(clear.gap, 140);
  assert.equal(clear.text, 'clear · +1.4 over the second line');
  const edge = analysis.moveConfidence([{ bestUci: 'e2e4', scoreCp: 55 }, { bestUci: 'd2d4', scoreCp: 0 }]);
  assert.equal(edge.label, 'small edge');
  assert.equal(edge.text, 'small edge · +0.6 over the second line');
  const close = analysis.moveConfidence([{ bestUci: 'e2e4', scoreCp: 10 }, { bestUci: 'd2d4', scoreCp: 0 }]);
  assert.equal(close.label, 'close call');
  assert.equal(close.text, 'close call · +0.1 over the second line');
  const mate = analysis.moveConfidence([{ bestUci: 'd1h5', mateIn: 3 }, { bestUci: 'e2e4', scoreCp: 30 }]);
  assert.equal(mate.label, 'forced mate');
  assert.equal(mate.text, 'forced mate in 3');
  assert.equal(analysis.moveConfidence([{ bestUci: 'e2e4', mateIn: -3 }, { bestUci: 'd2d4', scoreCp: 0 }]), null);
  const avoid = analysis.moveConfidence([{ bestUci: 'e2e4', scoreCp: 0 }, { bestUci: 'd2d4', mateIn: -3 }]);
  assert.equal(avoid.label, 'clear');
  assert.equal(avoid.text, 'clear · avoids mate');
});

test('the panel boots with candidate arrows and scores on, and the switches clear them', () => {
  const { window, api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    assert.equal(api.cfg.candidateArrows, true);
    assert.equal(api.cfg.arrowScores, true);
    const cand = api.panel.panel.querySelector('[data-toggle="candidateArrows"]');
    const scores = api.panel.panel.querySelector('[data-toggle="arrowScores"]');
    assert.ok(cand, 'Tune has the candidate arrows switch');
    assert.ok(scores, 'Tune has the arrow scores switch');
    assert.equal(cand.getAttribute('aria-checked'), 'true');
    assert.equal(scores.getAttribute('aria-checked'), 'true');
    assert.equal(api.panel.el.confidence.textContent, 'confidence · waiting for a second line');

    api.state.autoPlay = false;
    api.state.thinking = true;
    const fen = '2r1k3/8/8/1N6/8/8/8/4K3 w - - 0 1';
    api.state.snapshot = { fen, turn: 'w', turnCertain: true, flipped: false, ply: 4, uciMoves: ['e2e4', 'e7e5'] };
    api.state.analysis = {
      fen,
      lines: [
        { bestUci: 'b5d6', bestSan: 'Nd6+', pv: ['b5d6', 'e8d8'], whiteCp: 140, whiteMate: null, scoreCp: 140, evalText: '+1.40', depth: 14 },
        { bestUci: 'b5a3', bestSan: 'Na3', pv: ['b5a3'], whiteCp: 20, whiteMate: null, scoreCp: 20, evalText: '+0.20', depth: 14 },
        { bestUci: 'b5c3', bestSan: 'Nc3', pv: ['b5c3'], whiteCp: 10, whiteMate: null, scoreCp: 10, evalText: '+0.10', depth: 14 }
      ]
    };
    api.refreshPanel();
    const svg = api.state.boardEl.querySelector('svg[data-cw-overlay]');
    assert.ok(svg, 'the overlay is mounted');
    assert.equal(svg.querySelectorAll('[data-cw-arrow]').length, 8, 'best, reply, second and third');
    assert.deepEqual([...svg.querySelectorAll('[data-cw-label]')].map((g) => g.getAttribute('data-score')), ['+1.4', '+0.2', '+0.1']);
    assert.equal(api.panel.el.explain.textContent, 'forks the king and the rook');
    assert.equal(api.panel.el.confidence.textContent, 'clear · +1.2 over the second line');
    assert.equal(api.panel.el.confidence.dataset.state, 'clear');
    assert.match(api.panel.el.confidence.title, /Clear from 1\.0/);

    cand.dispatchEvent(new window.Event('click', { bubbles: true }));
    assert.equal(api.cfg.candidateArrows, false);
    assert.equal(api.state.boardEl.querySelectorAll('[data-cw-arrow]').length, 4, 'candidates off leaves best and reply');
    assert.equal(api.state.boardEl.querySelectorAll('[data-cw-label]').length, 1, 'only the best score stays');
    assert.equal(JSON.parse(window.localStorage.getItem(KEY)).candidateArrows, false);
    cand.dispatchEvent(new window.Event('click', { bubbles: true }));
    scores.dispatchEvent(new window.Event('click', { bubbles: true }));
    assert.equal(api.cfg.arrowScores, false);
    assert.equal(api.state.boardEl.querySelectorAll('[data-cw-arrow]').length, 8, 'scores off keeps the arrows');
    assert.equal(api.state.boardEl.querySelectorAll('[data-cw-label]').length, 0, 'and drops the pills');
    assert.equal(JSON.parse(window.localStorage.getItem(KEY)).arrowScores, false);
  } finally {
    stop();
  }
});

test('a saved off switch comes back off', () => {
  const { api, stop } = boot((store) => store.setItem(KEY, JSON.stringify({ candidateArrows: false, arrowScores: false })));
  try {
    assert.equal(api.cfg.candidateArrows, false);
    assert.equal(api.cfg.arrowScores, false);
    assert.equal(api.panel.panel.querySelector('[data-toggle="candidateArrows"]').getAttribute('aria-checked'), 'false');
    assert.equal(api.panel.panel.querySelector('[data-toggle="arrowScores"]').getAttribute('aria-checked'), 'false');
  } finally {
    stop();
  }
});

test('the confidence line lives in the Lines card, so Simple shows it', () => {
  const markup = read('81-panel-html.js');
  const start = markup.indexOf('<span class="card-t">Lines</span>');
  const end = markup.indexOf('data-el="copyFen"');
  assert.ok(start > 0 && end > start, 'the Lines card is in the markup');
  const card = markup.slice(start - 80, end);
  assert.ok(card.includes('data-el="confidence"'), 'the confidence line sits inside the Lines card');
  assert.equal(card.includes('adv-card'), false, 'the Lines card is not advanced-only');
  assert.ok(markup.includes('data-toggle="candidateArrows"'), 'Tune has the candidate arrows switch');
  assert.ok(markup.includes('data-toggle="arrowScores"'), 'Tune has the arrow scores switch');
});

test('the source, bundle and stylesheet carry the round 142 pieces', () => {
  const bundle = fs.readFileSync(path.join(ROOT, 'chess-wraith.user.js'), 'utf8');
  const css = read('80-panel-css.js');
  const markup = read('81-panel-html.js');
  const config = read('10-config.js');
  for (const piece of ['data-toggle="candidateArrows"', 'data-toggle="arrowScores"', 'data-el="confidence"']) {
    assert.ok(markup.includes(piece), `markup missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['candidateArrows: true', 'arrowScores: true']) {
    assert.ok(config.includes(piece), `config missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of [
    '.conf{margin:7px 0 0;font:600 10.5px/1.45 var(--font-ui)',
    '.conf[data-state="clear"]{color:var(--acc-2)}',
    '.panel[data-theme="paper"] .conf{color:var(--dim)}'
  ]) {
    assert.ok(css.includes(piece), `css missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle css missing ${piece}`);
  }
  assert.ok(read('45-overlay.js').includes('OVERLAY_CANDIDATE'), 'the overlay carries the candidate colours');
  assert.ok(read('45-overlay.js').includes('data-cw-label'), 'the overlay draws the score pills');
});
