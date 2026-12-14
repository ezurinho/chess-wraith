'use strict';

// Blocks answer one question: did the night hold? The card must not invent a
// full block from two games, and a draw pays half a point like everywhere else.

const test = require('node:test');
const assert = require('node:assert/strict');

const { loadFragments } = require('./helpers');

const api = loadFragments(
  ['10-config.js', '20-utils.js', '62-report.js'],
  '{ reportBlocks }'
);

const game = (result) => ({ result, moves: 40, myAcpl: 50, at: 1 });

test('ten games with a fade show a strong first block and a weak last block', () => {
  const list = [
    ...Array.from({ length: 5 }, () => game('win')),
    game('win'), game('win'), game('loss'), game('loss'), game('loss')
  ];
  const data = api.reportBlocks(list);
  assert.equal(data.games, 10);
  assert.equal(data.blocks.length, 4, 'the four slots stay in place');
  assert.deepEqual(data.blocks.map((block) => block.games), [0, 0, 5, 5]);
  assert.deepEqual(data.blocks.map((block) => block.score), [0, 0, 100, 40]);
  assert.equal(data.best.score, 100);
  assert.equal(data.last.score, 40);
});

test('a draw is half a point and a missing result is not a game', () => {
  const data = api.reportBlocks([
    game('win'), game('draw'), game('draw'), game('loss'), game('loss'),
    { moves: 30 }, null
  ]);
  assert.equal(data.games, 5, 'entries without a result do not enter a block');
  assert.equal(data.blocks[3].games, 5);
  assert.equal(data.blocks[3].score, 40);
});

test('a short oldest block keeps its own count and only wins best without a full block', () => {
  const data = api.reportBlocks([game('win'), game('win'), game('loss')]);
  assert.equal(data.blocks[3].games, 3);
  assert.equal(data.blocks[3].score, 67);
  assert.equal(data.blocks[3].games === data.size, false);
  assert.equal(data.best.score, 67, 'the short block is the only evidence here');
});

test('an empty archive keeps four empty slots and no headline', () => {
  const data = api.reportBlocks([]);
  assert.equal(data.games, 0);
  assert.equal(data.blocks.length, 4);
  assert.ok(data.blocks.every((block) => block.games === 0));
  assert.equal(data.best, null);
  assert.equal(data.last, null);
});

test('the newest five games form the newest block and the remainder sits oldest', () => {
  const data = api.reportBlocks([
    game('loss'),
    game('loss'), game('loss'), game('loss'), game('loss'), game('win')
  ]);
  assert.equal(data.blocks[3].games, 5, 'the newest block is full');
  assert.equal(data.blocks[3].score, 20, 'one win in the newest five');
  assert.equal(data.blocks[2].games, 1, 'the remainder is the oldest block');
  assert.equal(data.blocks[2].score, 0);
});
