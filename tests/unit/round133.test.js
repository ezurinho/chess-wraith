// Round 133: RGB skin cycle speed. The Theme card gets a second small button,
// `rgb: normal`, that cycles the RGB hue speed normal (6 s) -> fast (3 s) ->
// slow (12 s). rgbSpeedNext and rgbPeriod live in 20-utils.js so the cycle and
// the CSS duration are proven without opening Chrome; the panel writes the
// speed to data-rgb-speed and --nt-hue-period so the rgb animation follows it.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragments } = require('./helpers');
const { PANEL_FRAGMENTS, readSource } = require('./fragments.js');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const versionRe = (prefix, suffix = '') => new RegExp(prefix + VERSION.replace(/\./g, '\\.') + suffix);
const api = loadFragments(['20-utils.js'], '{ rgbSpeedNext, rgbPeriod, RGB_SPEEDS }');

test('rgbSpeedNext cycles normal -> fast -> slow -> normal', () => {
  assert.deepEqual([...api.RGB_SPEEDS], ['normal', 'fast', 'slow']);
  assert.equal(api.rgbSpeedNext('normal'), 'fast');
  assert.equal(api.rgbSpeedNext('fast'), 'slow');
  assert.equal(api.rgbSpeedNext('slow'), 'normal');
});

test('rgbSpeedNext and rgbPeriod clamp junk to normal (6 s)', () => {
  for (const junk of [undefined, null, '', 'turbo', 0, 5, {}, []]) {
    assert.equal(api.rgbSpeedNext(junk), 'normal', `junk ${String(junk)} lands on normal`);
    assert.equal(api.rgbPeriod(junk), '6s', `junk ${String(junk)} falls back to 6 s`);
  }
  assert.equal(api.rgbPeriod('normal'), '6s');
  assert.equal(api.rgbPeriod('fast'), '3s');
  assert.equal(api.rgbPeriod('slow'), '12s');
});

test('the RGB skin follows the chosen period and reduced motion still stops it', () => {
  const panel = readSource(PANEL_FRAGMENTS);
  assert.ok(panel.includes('--nt-hue-period:6s'), 'rgb block defaults to 6 s');
  assert.match(panel, /nt-rgb-hue var\(--nt-hue-period\) linear infinite/, 'animation uses the period variable');
  assert.ok(panel.includes('.panel[data-theme="rgb"][data-rgb-speed="fast"]{--nt-hue-period:3s}'));
  assert.ok(panel.includes('.panel[data-theme="rgb"][data-rgb-speed="slow"]{--nt-hue-period:12s}'));
  assert.match(panel, /prefers-reduced-motion: reduce\)\{[\s\S]*?\.panel\[data-theme="rgb"\],\.panel\[data-theme="rgb"\]::after\{animation:none !important\}/,
    'reduced motion still turns the RGB animation off');
});

test('the shipped panel wires the rgb speed button and stores the choice', () => {
  const panel = readSource(PANEL_FRAGMENTS);
  const config = read('10-config.js');
  assert.ok(panel.includes('data-el="rgbSpeed"'), 'Theme card has the rgb speed button');
  assert.ok(panel.includes('on(this.el.rgbSpeed, \'click\''), 'button has a click handler');
  assert.ok(panel.includes('this.cfg.rgbSpeed = rgbSpeedNext(this.cfg.rgbSpeed);'), 'click cycles the stored speed');
  assert.ok(panel.includes('this.setRgbSpeed(cfg.rgbSpeed);'), 'the saved speed is applied at open');
  assert.ok(panel.includes('setRgbSpeed(value) {'), 'setRgbSpeed exists');
  assert.ok(config.includes("rgbSpeed: 'normal'"), 'config carries the default');
  assert.match(read('10-config.js'), versionRe("const VERSION = '", "';"));
  assert.match(read('00-header.js'), versionRe('\\/\\/ @version\\s+'));
});

test('the built userscript carries the package version and the rgb speed code', () => {
  const bundle = fs.readFileSync(path.join(ROOT, 'chess-wraith.user.js'), 'utf8');
  assert.match(bundle, versionRe('\\/\\/ @version\\s+'));
  assert.ok(bundle.includes('function rgbSpeedNext(value)'));
  assert.ok(bundle.includes('function setRgbSpeed(value)') || bundle.includes('setRgbSpeed(value) {'));
  assert.ok(bundle.includes('data-el="rgbSpeed"'));
});
