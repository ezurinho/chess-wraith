'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFragments } = require('./helpers');

const api = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '60-analysis.js', '62-report.js'],
  '{ doctorRows, reportBestHour }'
);

test('the setup check explains a missing board and account', () => {
  const rows = api.doctorRows({ version: '1.101.77', ply: 0 });
  const value = (label) => rows.find((row) => row.label === label).value;
  assert.equal(value('Installed'), '1.101.77');
  assert.equal(value('Newer release'), 'Not checked');
  assert.match(value('Browser'), /Not connected/);
  assert.match(value('Account'), /Not signed in/);
  assert.match(value('Data needed'), /Open a Chess\.com game/);
  assert.equal(value('Last error'), 'None recorded');
});

test('the setup check reports a newer release, a board and the last error', () => {
  const rows = api.doctorRows({
    version: '1.101.77', updateLatest: '1.101.78', ply: 32,
    account: 'edward', warn: 'engine offline · retrying in 4s',
  });
  const value = (label) => rows.find((row) => row.label === label).value;
  assert.equal(value('Newer release'), 'Yes · 1.101.78');
  assert.match(value('Browser'), /Connected · 32 moves/);
  assert.equal(value('Account'), 'edward');
  assert.match(value('Data needed'), /engine is offline/);
  assert.match(value('Last error'), /engine offline/);
});

test('the setup check says whether the move list is replayed or guessed', () => {
  const value = (input) => api.doctorRows(input).find((row) => row.label === 'Move list').value;
  assert.equal(value({ ply: 12, turnSource: 'moves', moves: 12 }), 'Replayed · 12 plies');
  assert.equal(value({ ply: 1, turnSource: 'moves', moves: 1 }), 'Replayed · 1 ply');
  assert.match(value({ ply: 20, turnSource: 'assumed' }), /Guessed/);
  assert.match(value({ ply: 20, turnSource: 'clock' }), /castling off/);
  assert.equal(value({ turnSource: 'start' }), 'Start position');
  assert.equal(value({}), 'No board yet');
});

test('the setup check says when the installed build is current', () => {
  const value = api.doctorRows({ version: '1.101.77', updateLatest: '1.101.77' })
    .find((row) => row.label === 'Newer release').value;
  assert.equal(value, 'No · 1.101.77 is the latest');
});

test('the setup check names the clock it could read, not a zero', () => {
  const value = (input) => api.doctorRows(input).find((row) => row.label === 'Clock').value;
  assert.equal(value({ clock: 452 }), '7:32');
  assert.equal(value({ clock: 0 }), '0:00');
  assert.equal(value({ clock: null }), 'not readable yet');
  assert.equal(value({ clock: 'oops' }), 'not readable yet');
  assert.equal(value({}), 'not readable yet');
  assert.equal(value({ clock: 452, ratingClass: 'rapid' }), '7:32 · rapid');
  assert.equal(value({ clock: 452, ratingClass: '' }), '7:32');
  assert.equal(value({ clock: null, ratingClass: 'rapid' }), 'not readable yet');
});

test('the best hour uses the local hour and a draw is half a point', () => {
  const at = (hour, day) => new Date(2026, 0, day, hour, 0).getTime();
  const best = api.reportBestHour([
    { result: 'win', at: at(18, 1) },
    { result: 'win', at: at(18, 2) },
    { result: 'loss', at: at(9, 3) },
    { result: 'draw', at: at(9, 4) },
  ]);
  assert.equal(best.hour, 18);
  assert.equal(best.score, 100);
  assert.equal(best.games, 2);
  assert.equal(api.reportBestHour([]), null);
  assert.equal(api.reportBestHour([{ result: 'win', at: at(3, 1) }]), null,
    'one game is not an hour');
});
