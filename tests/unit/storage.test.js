'use strict';

// A blocked or full localStorage loses the settings and the night card on the
// next load. The setup check says which state the store is in, so a support
// report does not have to guess.

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFragments } = require('./helpers');

const FRAGMENTS = ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '60-analysis.js', '62-report.js'];

function workingStore(store = new Map()) {
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key)
  };
}

function failingStore(name) {
  return {
    getItem: () => null,
    setItem: () => {
      throw new DOMException('the store said no', name);
    },
    removeItem: () => {}
  };
}

function load(localStorage) {
  return loadFragments(FRAGMENTS, '{ storageProbe, doctorRows }', { localStorage });
}

test('a working store is reported as writable in the setup check', () => {
  const store = new Map();
  const api = load(workingStore(store));
  assert.equal(api.storageProbe(1000), 'writable');
  // The probe key is removed again: it is not a setting and not history.
  assert.equal(store.has('chess-wraith-probe'), false);
  const row = api.doctorRows({ storage: api.storageProbe(61000) })
    .find((item) => item.label === 'storage');
  assert.equal(row.value, 'writable');
});

test('a full store is named full', () => {
  const api = load(failingStore('QuotaExceededError'));
  assert.equal(api.storageProbe(1000), 'full');
});

test('a blocked store is named blocked', () => {
  const api = load(failingStore('SecurityError'));
  assert.equal(api.storageProbe(1000), 'blocked');
});

test('the setup check says when the store was not probed', () => {
  const api = load(workingStore());
  const row = api.doctorRows({}).find((item) => item.label === 'storage');
  assert.equal(row.value, 'not checked');
});
