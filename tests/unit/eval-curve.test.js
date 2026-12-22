// Round 82: the evaluation graph of the Game review card. Who is winning move
// by move, in White's centipawns: the graded move log keeps the eval before
// and after every graded move, the review stores the curve so it survives a
// reload, and evalCurvePoints turns it into the points the SVG draws (with the
// errors dotted and the engine read of the current position as a live tip).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragments } = require('./helpers');
const { PANEL_FRAGMENTS, BOOT_FRAGMENTS, readSource } = require('./fragments.js');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const api = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '60-analysis.js', '62-report.js'],
  '{ gameReview, readReview, evalCurvePoints }'
);

test('the graded move log becomes a curve with before and after evals', () => {
  const review = api.gameReview([
    { ply: 1, side: 'w', san: 'e4', loss: 0, accuracy: 98, beforeCp: 20, afterCp: 25 },
    { ply: 3, side: 'w', san: 'Qh5', loss: 180, accuracy: 35, beforeCp: 18, afterCp: -140 },
    { ply: 5, side: 'w', san: 'Nf3', loss: 40, accuracy: 70, beforeCp: -150, afterCp: -320 },
    { ply: 7, side: 'w', san: 'a3', loss: 0, accuracy: 95 }
  ]);
  assert.equal(review.curve.length, 3, 'only graded moves with both evals make the curve');
  assert.deepEqual(review.curve[1], { ply: 3, side: 'w', san: 'Qh5', before: 18, after: -140, loss: 180, label: 'blunder' });
  assert.equal(review.curve[2].label, 'inaccuracy');
  // Clamped so a mate score cannot flatten the rest of the curve.
  const huge = api.gameReview([{ ply: 1, side: 'w', san: 'e4', loss: 0, beforeCp: 120, afterCp: 99999 }]);
  assert.equal(huge.curve[0].after, 1000);
});

test('evalCurvePoints orders by ply, marks errors and adds the live tip', () => {
  const curve = [
    { ply: 3, side: 'w', san: 'Qh5', beforeCp: 18, afterCp: -140, loss: 180, label: 'blunder' },
    { ply: 1, side: 'w', san: 'e4', beforeCp: 20, afterCp: 25, loss: 0, label: 'clean' },
    { ply: 5, side: 'w', san: 'Nf3', beforeCp: -150, afterCp: -320, loss: 40, label: 'inaccuracy' }
  ];
  const { points, marks } = api.evalCurvePoints(curve);
  assert.deepEqual(points.map((p) => p.cp), [20, 25, -140, -320]);
  assert.deepEqual(points.map((p) => p.ply), [0, 1, 3, 5]);
  assert.equal(marks.length, 2, 'good and clean moves are not dotted');
  assert.deepEqual(marks.map((m) => m.label), ['blunder', 'inaccuracy']);
  // A live graded log has the loss but no label yet: the mark is derived.
  const derived = api.evalCurvePoints([{ ply: 1, san: 'e4', beforeCp: 40, afterCp: -140, loss: 180 }]);
  assert.equal(derived.marks.length, 1, 'a live blunder is dotted without a stored label');
  assert.equal(derived.marks[0].label, 'blunder');
  const live = api.evalCurvePoints(curve, { liveCp: 45 });
  assert.equal(live.points.length, 5);
  assert.equal(live.points[4].live, true);
  assert.equal(live.points[4].ply, 6, 'the live tip sits after the last move');
  assert.equal(live.points[4].cp, 45);
  // Junk and empty input never fake a flat line.
  assert.deepEqual(api.evalCurvePoints(null).points, []);
  assert.deepEqual(api.evalCurvePoints([{ ply: 1, san: 'e4' }, null, 7]).points, []);
  // A single live read still gives a one-point curve.
  assert.equal(api.evalCurvePoints([], { liveCp: -30 }).points.length, 1);
});

test('readReview keeps a stored curve, drops junk and reads old reviews as null', () => {
  const stored = api.readReview({
    errors: 2, blunder: 1,
    curve: [
      { ply: 1, side: 'w', san: 'e4', before: 20, after: 25, loss: 0, label: 'clean' },
      { ply: 3, side: 'w', san: 'Qh5', before: 'x', after: 5, loss: 180, label: 'blunder' },
      { ply: 5, side: 'w', san: 'Nf3', before: -150000, after: -320, loss: 40, label: 'weird' }
    ]
  });
  assert.equal(stored.curve.length, 2, 'the row without numeric evals is dropped');
  assert.equal(stored.curve[1].before, -1000, 'evals are clamped');
  assert.equal(stored.curve[1].label, 'clean', 'an unknown label is not an error');
  assert.equal(api.readReview({ blunder: 0 }).curve, null, 'an older review without a curve is null, not an empty line');
});

test('the panel draws the eval chart live and from the stored review', () => {
  const panel = readSource(PANEL_FRAGMENTS);
  const boot = readSource(BOOT_FRAGMENTS);
  assert.match(panel, /data-el="evalChart"/, 'the review card has the chart box');
  assert.match(panel, /#paintEvalChart\(rep\)/, 'the chart painter exists and runs with the review paint');
  assert.match(panel, /class: 'ec-live'/, 'the tip is marked');
  assert.match(panel, /prefers-reduced-motion:reduce\)\{\.eval-chart \.ec-live\{transition:none\}/, 'the tip motion respects reduced motion');
  assert.match(boot, /info\.entry\.afterCp = /, 'a graded move stores its after eval');
  assert.match(boot, /liveEval: state\.analysis/, 'the view carries the live engine read');
});
