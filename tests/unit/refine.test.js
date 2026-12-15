'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFragments } = require('./helpers.js');

// The second look is the stronger search: it only runs where the top moves are
// close, it never runs on a clock that cannot pay for it, and its list leads
// the shallow list in score order. The chooser's tighter conversion window at
// +85 cp is the other half of the strength pass.
const api = loadFragments(
  ['10-config.js', '20-utils.js', '60-analysis.js'],
  '{ CONFIG, refineDecision, mergeRefinedLines, chooseMove, styleProfile, acplBand }'
);

const line = (uci, scoreCp, extra = {}) => ({
  bestUci: uci,
  bestSan: uci,
  scoreCp,
  mateIn: null,
  whiteCp: scoreCp,
  depth: 16,
  multipv: 1,
  pv: [uci],
  ...extra
});

test('a close, balanced position gets the deeper look with a bounded budget', () => {
  const lines = [line('e2e4', 20), line('d2d4', 5), line('g1f3', -20)];
  const plan = api.refineDecision(lines, { ply: 14, clockSeconds: 180, baseMs: 1200, depth: 18 });
  assert.equal(plan.refine, true);
  assert.equal(plan.extraDepth, 2);
  assert.ok(plan.extraMs >= 900 && plan.extraMs <= 2600, `extraMs was ${plan.extraMs}`);
  assert.equal(plan.extraMs, 1920, '1.6x the base search, inside the cap');
});

test('the budget never eats more than a small slice of a short clock', () => {
  const lines = [line('e2e4', 20), line('d2d4', 0)];
  const plan = api.refineDecision(lines, { ply: 30, clockSeconds: 24, baseMs: 2400, depth: 18 });
  assert.equal(plan.refine, true);
  assert.equal(plan.extraMs, 24 * 90, '9 percent of the remaining clock');
  const short = api.refineDecision(lines, { ply: 30, clockSeconds: 20, baseMs: 2400, depth: 18 });
  assert.equal(short.extraMs, 20 * 90, 'a 20 s clock pays 1.8 s, not the full cap');
  const tiny = api.refineDecision(lines, { ply: 30, clockSeconds: 19, baseMs: 1200, depth: 18 });
  assert.equal(tiny.refine, false, 'under 20 s the clock is for moving, not for a second look');
});

test('a decided position, a forced mate, the book and a wide gap are left alone', () => {
  const skip = { ply: 14, clockSeconds: 180, baseMs: 1200, depth: 18 };
  assert.equal(api.refineDecision([line('e2e4', 20)], skip).refine, false, 'one line');
  assert.equal(api.refineDecision([line('e2e4', 240), line('d2d4', 230)], skip).refine, false, 'decided');
  assert.equal(api.refineDecision([line('e2e4', 20, { mateIn: 5 }), line('d2d4', 10)], skip).refine, false, 'forced mate');
  assert.equal(api.refineDecision([line('e2e4', 20), line('d2d4', 10, { mateIn: -4 })], skip).refine, false, 'a mate against us');
  assert.equal(api.refineDecision([line('e2e4', 20), line('d2d4', 0)], { ...skip, ply: 6 }).refine, false, 'the opening book');
  assert.equal(api.refineDecision([line('e2e4', 20), line('d2d4', -30)], skip).refine, false, 'a 50 cp gap');
  assert.equal(api.refineDecision(null, skip).refine, false, 'no lines');
});

test('the refined list leads, dedupes and fills from the shallow search', () => {
  const shallow = [line('e2e4', 20), line('d2d4', 5), line('g1f3', -20)];
  const deep = [line('c2c4', 60), line('g1f3', 35), line('e2e4', 50)];
  const merged = api.mergeRefinedLines(shallow, deep);
  assert.deepEqual(merged.map((l) => l.bestUci), ['c2c4', 'e2e4', 'g1f3', 'd2d4'], 'best first, one row per move');
  assert.equal(merged[1].scoreCp, 50, 'the deeper row wins over the shallow one for the same move');
  assert.equal(api.mergeRefinedLines(shallow, []).length, 3, 'no refined lines means the shallow list stays');
  const mates = api.mergeRefinedLines([line('a2a3', 200)], [line('b2b4', 0, { mateIn: 2 }), line('c2c4', -5)]);
  assert.equal(mates[0].bestUci, 'b2b4', 'a mate for the mover still sorts first');
});

test('a clear edge keeps a tight 12 cp window instead of the full slack', () => {
  const cfg = { humanSlackCp: 40, minThinkMs: 700, maxThinkMs: 3200 };
  const edge = [line('e2e4', 90), line('d2d4', 70), line('g1f3', 50)];
  const balanced = [line('e2e4', 80), line('d2d4', 60), line('g1f3', 40)];
  let looseAtEdge = 0;
  let looseAtBalanced = 0;
  for (let i = 0; i < 200; i += 1) {
    if (api.chooseMove(edge, cfg, { rng: () => 0.99 }).cpLoss > 0) looseAtEdge += 1;
    if (api.chooseMove(balanced, cfg, { rng: () => 0.99 }).cpLoss > 0) looseAtBalanced += 1;
  }
  assert.equal(looseAtEdge, 0, 'no loose move at +90');
  assert.ok(looseAtBalanced > 0, 'at +80 the near-equal alternative is still allowed');
});

test('the tighter window still plays the best move when it is the only one inside 12 cp', () => {
  const cfg = { humanSlackCp: 40, minThinkMs: 700, maxThinkMs: 3200 };
  const lines = [line('e2e4', -95), line('d2d4', -112), line('g1f3', -150)];
  const picked = api.chooseMove(lines, cfg, { rng: () => 0.99 });
  assert.equal(picked.line.bestUci, 'e2e4');
  assert.equal(picked.cpLoss, 0, 'a losing position is still defended with the best move');
});

test('the profile band and the conversion floor stay aligned', () => {
  const profile = api.styleProfile({ humanSlackCp: 40 }, { accountElo: 1500 });
  assert.equal(profile.label, 'Legit');
  assert.ok(api.acplBand(1500) > api.acplBand(2000));
  assert.ok(profile.slack >= 40);
  assert.equal(api.CONFIG.maxDepth, 18, 'the configured cap stays under the engine ceiling');
});
