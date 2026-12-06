'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFragments } = require('./helpers');

class Oscillator {
  constructor() {
    this.frequency = { value: 0 };
    this.connected = false;
    this.started = false;
    this.stopped = false;
  }
  connect() { this.connected = true; }
  start() { this.started = true; }
  stop() { this.stopped = true; }
}

class Gain {
  constructor() { this.gain = { value: 0 }; this.connected = false; }
  connect() { this.connected = true; }
}

class FakeContext {
  constructor() {
    this.state = 'suspended';
    this.destination = {};
    this.closed = false;
  }
  createGain() { return new Gain(); }
  createOscillator() { return new Oscillator(); }
  resume() { this.state = 'running'; return Promise.resolve(); }
  close() { this.state = 'closed'; this.closed = true; }
}

const exportsExpr =
  '{ startKeepAlive, stopKeepAlive, keepAliveStatus, dialogText, resultCounts, Chess }';

function load(window) {
  return loadFragments(
    ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '65-afk.js'],
    exportsExpr,
    { window, ChessBenchLogic: { START_PLACEMENT: 'start' } },
  );
}

test('the keep-alive reports on, then off', () => {
  const api = load({ AudioContext: FakeContext });
  assert.equal(api.startKeepAlive(), 'on');
  assert.equal(api.keepAliveStatus(), 'on');
  assert.equal(api.stopKeepAlive(), 'off');
  assert.equal(api.keepAliveStatus(), 'off');
});

test('no AudioContext is reported as unsupported', () => {
  const api = load({});
  assert.equal(api.startKeepAlive(), 'unsupported');
  assert.equal(api.keepAliveStatus(), 'unsupported');
});

test('a context that throws is reported as blocked', () => {
  class Throwing {
    constructor() { throw new Error('blocked'); }
  }
  const api = load({ AudioContext: Throwing });
  assert.equal(api.startKeepAlive(), 'blocked');
  assert.equal(api.stopKeepAlive(), 'off');
});

test('the dialog text prefers the visible line and joins fragments', () => {
  const api = load({ AudioContext: FakeContext });
  assert.equal(api.dialogText({ innerText: ' tester won by checkmate ' }), ' tester won by checkmate ');
  const root = {
    innerText: '',
    childNodes: [
      { nodeType: 3, nodeValue: 'tester' },
      { nodeType: 1, children: [], textContent: 'won' },
    ],
  };
  assert.equal(api.dialogText(root).replace(/\s+/g, ' ').trim(), 'tester won');
  assert.equal(api.dialogText(null), '');
});

test('only a scored finished game counts', () => {
  const api = load({ AudioContext: FakeContext });
  assert.equal(api.resultCounts({ result: 'win', gamesPlayed: 2, resultGame: 1, ply: 2, placement: 'x' }), true);
  assert.equal(api.resultCounts({ result: 'win', gamesPlayed: 2, resultGame: 2, ply: 2, placement: 'x' }), false);
  assert.equal(api.resultCounts({ result: 'win', gamesPlayed: 0, resultGame: 1, ply: 2, placement: 'x' }), false);
  assert.equal(api.resultCounts({ result: 'win', gamesPlayed: 2, resultGame: 1, ply: 1, placement: 'x' }), false);
  assert.equal(api.resultCounts({ result: 'win', gamesPlayed: 2, resultGame: 1, ply: 2, placement: api.Chess.START_PLACEMENT }), false);
  assert.equal(api.resultCounts({}), false);
});
