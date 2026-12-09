'use strict';

// The English gate used to read two files against a short word list, so five
// Spanish changelog bullets and every Spanish comment in the suite passed it.
// These two tests are the gate: one proves the detector catches the copy that
// slipped through, the other proves the tree is clean.

const test = require('node:test');
const assert = require('node:assert/strict');
const { scanLine, scanText, audit } = require('../../tools/check-english.js');

test('the gate catches the Spanish that used to ship', () => {
  assert.deepEqual(scanLine('- Endurece el banco de CDP y cubre el arranque').length > 0, true);
  assert.deepEqual(scanLine('- Comprueba el panel en un Chrome real, no solo en jsdom').length > 0, true);
  assert.deepEqual(scanLine('// Un segundo reloj del mismo movimiento no es una jugada').length > 0, true);
  assert.deepEqual(scanLine('Cierra el pin por los dos lados: un script cambiado vuelve a publicar').length > 0, true);
  assert.deepEqual(scanLine('Los números serían falsos').length > 0, true);
});

test('the gate leaves English alone', () => {
  for (const line of [
    '- Fail the first move in under a second when the engine is already offline.',
    '// A second clock for the same move is not a move: reading it as one flips the side.',
    'The panel remembers its corner and its active tab in the account settings.',
    'npm run check runs the English and release checks, the unit tests and the syntax checks.'
  ]) {
    assert.deepEqual(scanLine(line), [], `flagged English: ${line}`);
  }
});

test('the tracked copy, sources and comments are in English', () => {
  assert.deepEqual(audit(), []);
});

test('a finding names the file and the line', () => {
  const findings = scanText('one\ntwo\n- Deja una sola forma de peticion en las pruebas del motor');
  assert.equal(findings.length, 1);
  assert.equal(findings[0].line, 3);
  assert.ok(findings[0].hits.includes('deja'));
});
