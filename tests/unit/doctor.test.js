'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFragments } = require('./helpers');

const api = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '60-analysis.js', '62-report.js'],
  '{ doctorRows, doctorSummary, reportBestHour, reportHourWindows }'
);

test('the setup check explains a missing board and account', () => {
  const rows = api.doctorRows({ version: '1.101.77', ply: 0 });
  const value = (label) => rows.find((row) => row.label === label).value;
  assert.equal(value('Installed'), '1.101.77');
  assert.equal(value('Newer release'), 'Not checked');
  assert.equal(value('Engine'), 'Starting');
  assert.match(value('Browser'), /Not connected/);
  assert.match(value('Account'), /Not signed in/);
  assert.match(value('Data needed'), /Open a Chess\.com game/);
  assert.equal(value('Update check'), 'Never');
  assert.equal(value('Last error'), 'None recorded');
});

test('the setup check reports a newer release, a board and the last error', () => {
  const rows = api.doctorRows({
    version: '1.101.77', updateLatest: '1.101.78', ply: 32,
    account: 'edward', warn: 'engine offline · retrying in 4s',
    updateAt: 1_000_000, engineReady: true, engine: 'nnue'
  }, 1_000_000 + 120_000);
  const value = (label) => rows.find((row) => row.label === label).value;
  assert.equal(value('Newer release'), 'Yes · 1.101.78');
  assert.equal(value('Engine'), 'Offline');
  assert.match(value('Browser'), /Connected · 32 moves/);
  assert.equal(value('Account'), 'edward');
  assert.match(value('Data needed'), /engine is offline/);
  assert.equal(value('Update check'), '2m ago');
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
test('the setup check names a ready engine and the last update time', () => {
  const rows = api.doctorRows({
    version: '1.101.83', updateLatest: '1.101.82', ply: 8,
    account: 'edward', engineReady: true, engine: 'nnue', turnSource: 'moves', moves: 8,
    clock: 300, storage: 'writable',
    updateAt: 5_000, updateError: 'HTTP 0'
  }, 5_000 + 3 * 3600e3);
  const value = (label) => rows.find((row) => row.label === label).value;
  assert.equal(value('Engine'), 'Ready · nnue');
  assert.equal(value('Newer release'), 'No · 1.101.82 is the latest');
  assert.equal(value('Update check'), '3h ago');
  assert.equal(value('Last error'), 'HTTP 0');
});

test('the setup summary counts ready, warning and blocked rows', () => {
  const ready = api.doctorRows({
    version: '1.101.84', updateLatest: '1.101.84', ply: 8,
    account: 'edward', engineReady: true, engine: 'nnue', turnSource: 'moves', moves: 8,
    clock: 300, storage: 'writable', updateAt: Date.now()
  });
  assert.equal(ready.find((row) => row.label === 'Installed').state, 'ok');
  assert.equal(api.doctorSummary(ready).text, 'Setup ready');
  assert.equal(api.doctorSummary(ready).state, 'ok');

  const started = api.doctorRows({ version: '1.101.84', ply: 0 });
  const summary = api.doctorSummary(started);
  assert.equal(summary.bad, 0);
  assert.ok(summary.warn >= 5);
  assert.equal(summary.state, 'warn');
  assert.match(summary.text, /need a look/);

  const blocked = api.doctorRows({
    version: '1.101.84', ply: 1, account: 'edward', engineReady: true,
    engine: 'nnue', updateLatest: '1.101.84', warn: 'engine offline'
  });
  assert.equal(blocked.find((row) => row.label === 'Engine').state, 'bad');
  assert.equal(api.doctorSummary(blocked).state, 'bad');
  assert.match(api.doctorSummary(blocked).text, /blocked/);
  assert.equal(api.doctorSummary([]).text, 'Setup ready');
});

test('the setup check says when the installed build is current', () => {
  const value = api.doctorRows({ version: '1.101.77', updateLatest: '1.101.77' })
    .find((row) => row.label === 'Newer release').value;
  assert.equal(value, 'No · 1.101.77 is the latest');
});

test('the setup check names a failed update verification', () => {
  const rows = api.doctorRows({
    version: '1.101.77', updateLatest: '1.101.78', updateVerified: false,
    updateVerifyError: 'sha256 mismatch', updateAt: Date.now()
  });
  const value = (label) => rows.find((row) => row.label === label).value;
  assert.equal(value('Newer release'), 'Yes · 1.101.78 · not verified');
  assert.equal(value('Last error'), 'sha256 mismatch');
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
test('the day chart groups games into six four-hour windows', () => {
  const at = (hour, day) => new Date(2026, 0, day, hour, 0).getTime();
  const windows = api.reportHourWindows([
    { result: 'win', at: at(18, 1) },
    { result: 'draw', at: at(19, 2) },
    { result: 'loss', at: at(9, 3) },
    { result: 'win', at: 'bad' },
  ]);
  assert.equal(windows.length, 6);
  assert.deepEqual(windows.map((row) => row.label), ['00–03', '04–07', '08–11', '12–15', '16–19', '20–23']);
  assert.equal(windows[4].games, 2);
  assert.equal(windows[4].score, 75);
  assert.equal(windows[2].score, 0);
  assert.equal(windows[0].games, 0);
  assert.equal(api.reportHourWindows([]).every((row) => row.games === 0), true);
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
