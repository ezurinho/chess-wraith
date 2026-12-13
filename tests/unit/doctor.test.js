'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFragments } = require('./helpers');

const api = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '60-analysis.js', '62-report.js'],
  '{ doctorRows, reportBestHour, reportHourWindows }'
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

test('the setup check says when the installed build is current', () => {
  const value = api.doctorRows({ version: '1.101.77', updateLatest: '1.101.77' })
    .find((row) => row.label === 'Newer release').value;
  assert.equal(value, 'No · 1.101.77 is the latest');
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
});
