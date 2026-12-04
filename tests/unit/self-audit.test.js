'use strict';

// Fair play is judged by the shape of the delays, so the report is tested as
// one: a short sample must say so, fixed delays must be flagged, and a varied
// human-looking run must not.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFragments } = require('./helpers');

const utils = loadFragments(['10-config.js', '20-utils.js'], '{ fairPlayReport, resetFairPlay }');

test('no moves yet is none yet, not a confident zero', () => {
  assert.equal(utils.fairPlayReport([]).label, 'none yet');
  assert.equal(utils.fairPlayReport(null).label, 'none yet');
  assert.equal(utils.fairPlayReport([0, -5, NaN]).label, 'none yet');
});

test('a varied human-looking run is reported as varied', () => {
  const report = utils.fairPlayReport([1200, 3100, 2400, 900, 4200, 1800, 2600, 3300, 2100, 1500]);
  assert.equal(report.moves, 10);
  assert.equal(report.fixed, false);
  assert.ok(report.sdMs > 500);
  assert.ok(report.underSecond > 0);
  assert.match(report.label, /^avg \d+\.\d+s \| sd \d+(\.\d+)?(?:s|ms) \| <1s \d+% \| varied$/);
});

test('fixed delays are flagged only with enough moves', () => {
  const fixed = new Array(8).fill(1200);
  assert.equal(utils.fairPlayReport(fixed).fixed, true);
  assert.match(utils.fairPlayReport(fixed).label, /fixed delays$/);
  assert.equal(utils.fairPlayReport(new Array(7).fill(1200)).fixed, false, 'seven moves is too few to judge');
});

test('sub-second answers are counted, and millisecond runs stay millisecond', () => {
  const quick = utils.fairPlayReport([200, 400, 600, 800, 300]);
  assert.equal(quick.underSecond, 1);
  assert.match(quick.label, /<1s 100%/);
  assert.match(quick.label, /^avg \d+ms \| sd \d+ms/);
});

test('a new game starts the profile from nothing', () => {
  const history = [1200, 1400, 1600, 1800, 2000, 2200, 2400, 2600];
  assert.equal(utils.fairPlayReport(history).moves, 8);
  utils.resetFairPlay(history);
  assert.equal(history.length, 0, 'the old game does not leak into the new one');
  assert.equal(utils.fairPlayReport(history).label, 'none yet');
});
