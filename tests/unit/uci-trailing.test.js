'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const Chess = require('../../src/30-chess.js');

test('a line that ends in a bare pv keeps its depth and score', () => {
  const info = Chess.parseUciInfoLine('info depth 12 seldepth 18 score cp 34 nodes 900 pv');
  assert.ok(info, 'the line must parse');
  assert.equal(info.depth, 12);
  assert.equal(info.scoreCp, 34);
  assert.deepEqual(info.pv, []);
});

test('a line with no score and no pv is still dropped', () => {
  assert.equal(Chess.parseUciInfoLine('info depth 12 nodes 900'), null);
});
