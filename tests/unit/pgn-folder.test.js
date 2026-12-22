// Round 125: PGN export never writes to the browser Downloads folder.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PANEL_FRAGMENTS, BOOT_FRAGMENTS, readSource } = require('./fragments.js');

const ROOT = path.resolve(__dirname, '..', '..');
const boot = readSource(BOOT_FRAGMENTS);
const panel = readSource(PANEL_FRAGMENTS);

test('export PGN asks once for a folder, remembers it and never uses a download link', () => {
  assert.equal(/a\.download\s*=/.test(boot), false, 'no anchor download attribute');
  assert.ok(boot.includes("indexedDB.open('chess-wraith-fs', 1)"), 'folder handle stays in IndexedDB');
  assert.ok(boot.includes("id: 'chess-wraith-pgn', mode: 'readwrite'"), 'directory picker with a stable id');
  assert.ok(boot.includes("PGN saved to your chess-wraith PGN folder"), 'clear message after a real save');
  assert.ok(boot.includes("const PGN_LAST_KEY = 'chess-wraith-pgn-last'"), 'fallback keeps the PGN in local storage');
  assert.ok(boot.includes('PGN copied · pick a PGN folder to save files'), 'fallback copies instead of downloading');
  assert.ok(panel.includes('exportPgn'), 'the Moves card still has the export button');
  const fn = boot.slice(boot.indexOf('async function exportPgn()'), boot.indexOf('// The AUTO chip and Alt+Shift+A'));
  assert.ok(fn.includes('createWritable'), 'writes the file into the chosen folder');
  assert.equal(/Downloads/.test(fn.replace(/\/\/.*$/gm, '')), false, 'no Downloads path in the export code');
});
