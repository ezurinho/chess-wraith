'use strict';

// The Live panel turns the engine score into one sentence and one flat bar.
// These cases keep the empty, level, pawn, mate and absurd scores honest.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFragments } = require('./helpers');

const api = loadFragments(['10-config.js', '20-utils.js'], '{ evalRead }');

test('a missing score is a waiting state, not 0.00', () => {
  for (const empty of ['', '–', '-', null, undefined]) {
    assert.deepEqual(api.evalRead(empty), {
      state: 'idle', side: 'Waiting', phrase: 'Open a game to read the position.', share: 50, score: '',
    });
  }
});

test('a small score is level and a pawn score names the side', () => {
  const level = api.evalRead('0.00');
  assert.equal(level.state, 'ready');
  assert.equal(level.side, 'Level');
  assert.equal(level.phrase, 'level position');
  assert.equal(level.share, 50);

  const white = api.evalRead('+1.20');
  assert.equal(white.side, 'White');
  assert.equal(white.phrase, 'clearly better');
  assert.equal(white.share, 65);
  assert.equal(white.score, '+1.20');

  const black = api.evalRead('-0.35');
  assert.equal(black.side, 'Black');
  assert.equal(black.phrase, 'a little better');
  assert.equal(black.share, 46);
});

test('a large score and a mate are winning states', () => {
  assert.equal(api.evalRead('+3.40').phrase, 'winning');
  assert.equal(api.evalRead('+3.40').share, 93);
  assert.equal(api.evalRead('-4.00').side, 'Black');
  assert.equal(api.evalRead('-4.00').share, 0);

  const whiteMate = api.evalRead('+M3');
  assert.equal(whiteMate.side, 'White');
  assert.equal(whiteMate.phrase, 'mates in 3');
  assert.equal(whiteMate.share, 100);
  assert.equal(whiteMate.score, '+M3');

  const blackMate = api.evalRead('-M2');
  assert.equal(blackMate.side, 'Black');
  assert.equal(blackMate.share, 0);
});

test('an unknown score text does not fake a side or a bar', () => {
  const raw = api.evalRead('score pending');
  assert.equal(raw.state, 'ready');
  assert.equal(raw.side, 'Score');
  assert.equal(raw.share, 50);
});
