'use strict';

// The badge uses the centipawn loss the script already measures. These tests
// pin every boundary, so a later tweak cannot move "mistake" into "blunder"
// without saying so.

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFragments } = require('./helpers');

const api = loadFragments(
  ['10-config.js', '20-utils.js'],
  '{ moveQuality }'
);

test('each loss band gets one label', () => {
  assert.equal(api.moveQuality(0).label, 'clean');
  assert.equal(api.moveQuality(10).label, 'clean');
  assert.equal(api.moveQuality(11).label, 'good');
  assert.equal(api.moveQuality(25).label, 'good');
  assert.equal(api.moveQuality(26).label, 'inaccuracy');
  assert.equal(api.moveQuality(50).label, 'inaccuracy');
  assert.equal(api.moveQuality(51).label, 'mistake');
  assert.equal(api.moveQuality(100).label, 'mistake');
  assert.equal(api.moveQuality(101).label, 'blunder');
  assert.equal(api.moveQuality(600).label, 'blunder');
});

test('the label carries the colour tone the panel uses', () => {
  assert.equal(api.moveQuality(4).tone, 'good');
  assert.equal(api.moveQuality(40).tone, 'warn');
  assert.equal(api.moveQuality(80).tone, 'bad');
});

test('a missing or negative loss is not a move', () => {
  assert.equal(api.moveQuality(null), null);
  assert.equal(api.moveQuality(undefined), null);
  assert.equal(api.moveQuality(''), null);
  assert.equal(api.moveQuality('nonsense'), null);
  assert.equal(api.moveQuality(-1), null);
});
