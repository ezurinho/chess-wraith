'use strict';

// The panel is a window: it has a usable minimum, it never grows past the
// screen and a missing size is the CSS auto size, not a zero. The arithmetic
// lives in 20-utils.js so these tests can pin it without a browser.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFragments } = require('./helpers');

const utils = loadFragments(['10-config.js', '20-utils.js'], '{ panelSizeFor, panelSizeKey, panelSizeLabel }');

test('a saved size that fits the screen comes back unchanged', () => {
  const size = utils.panelSizeFor(420, 360, 1280, 800);
  assert.equal(size.width, 420);
  assert.equal(size.height, 360);
  assert.equal(size.minWidth, 260);
  assert.equal(size.minHeight, 180);
  assert.equal(size.maxWidth, 1248);
  assert.equal(size.maxHeight, 768);
});

test('a tiny size is raised to the usable minimum', () => {
  const size = utils.panelSizeFor(120, 60, 1280, 800);
  assert.equal(size.width, 260);
  assert.equal(size.height, 180);
});

test('a huge size is clamped to the screen with its margin', () => {
  const size = utils.panelSizeFor(5000, 5000, 1280, 800);
  assert.equal(size.width, 1248);
  assert.equal(size.height, 768);
});

test('no saved size means the auto size, not zero', () => {
  const size = utils.panelSizeFor(null, null, 1280, 800);
  assert.equal(size.width, null);
  assert.equal(size.height, null);
  assert.equal(utils.panelSizeFor(0, -20, 1280, 800).width, null);
  assert.equal(utils.panelSizeFor(420.6, 360.4, 1280, 800).width, 421, 'pixels are rounded');
});

test('a screen smaller than the minimum keeps the panel usable', () => {
  const size = utils.panelSizeFor(1000, 900, 200, 150);
  assert.equal(size.maxWidth, 260);
  assert.equal(size.maxHeight, 180);
  assert.equal(size.width, 260);
  assert.equal(size.height, 180);
});

test('an arrow key resizes 8 px and Shift resizes 24', () => {
  const right = utils.panelSizeKey(400, 300, 'ArrowRight', false, 1280, 800);
  assert.equal(right.width, 408);
  assert.equal(right.height, 300);
  const down = utils.panelSizeKey(400, 300, 'ArrowDown', true, 1280, 800);
  assert.equal(down.width, 400);
  assert.equal(down.height, 324);
  const left = utils.panelSizeKey(400, 300, 'ArrowLeft', true, 1280, 800);
  assert.equal(left.width, 376);
  assert.equal(left.height, 300);
});

test('a key resize cannot pass the minimum or the screen', () => {
  const small = utils.panelSizeKey(260, 180, 'ArrowLeft', false, 1280, 800);
  assert.equal(small.width, 260);
  assert.equal(small.height, 180);
  const big = utils.panelSizeKey(1240, 760, 'ArrowRight', true, 1280, 800);
  assert.equal(big.width, 1248);
  assert.equal(big.height, 760);
});

test('the resize readout is an ASCII width x height', () => {
  assert.equal(utils.panelSizeLabel(420, 360), '420 x 360');
  assert.equal(utils.panelSizeLabel(420.6, 359.4), '421 x 359');
  assert.equal(utils.panelSizeLabel(null, 360), '');
  assert.equal(utils.panelSizeLabel(420, 0), '');
  assert.equal(utils.panelSizeLabel('json', 360), '');
});

test('Home asks for the automatic size and other keys are ignored', () => {
  const home = utils.panelSizeKey(400, 300, 'Home', false, 1280, 800);
  assert.equal(home.reset, true);
  assert.equal(home.width, null);
  assert.equal(home.height, null);
  assert.equal(utils.panelSizeKey(400, 300, 'Enter', false, 1280, 800), null);
});
