// Round 80: the post-game review card lists the marked errors of the last
// game (move, cost, better move) and the Moves card exports the annotated PGN
// as a .pgn file. Both come from the same graded move log the review already
// stores, so the list survives a reload and an older review without the list
// never claims a clean game. The update check also reads the download URL from
// the release assets and keeps a newer notice when a check fails.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragments } = require('./helpers');
const { PANEL_FRAGMENTS, BOOT_FRAGMENTS, readSource } = require('./fragments.js');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const api = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '60-analysis.js', '62-report.js'],
  '{ gameReview, readReview, releaseAssetUrl, changelogNoteFor, shortenReleaseNote }'
);

test('the update download URL comes from the release asset, never a guessed path', () => {
  const repo = 'ezurinho/chess-wraith';
  const payload = {
    tag_name: 'v1.120.0',
    assets: [
      { name: 'chess-SHA256SUMS.txt', browser_download_url: `https://github.com/${repo}/releases/download/v1.120.0/chess-SHA256SUMS.txt` },
      { name: 'chess-wraith.user.js', browser_download_url: `https://github.com/${repo}/releases/download/v1.120.0/chess-wraith.user.js` }
    ]
  };
  assert.equal(
    api.releaseAssetUrl(payload, repo, 'chess-wraith.user.js'),
    `https://github.com/${repo}/releases/download/v1.120.0/chess-wraith.user.js`
  );
  assert.equal(api.releaseAssetUrl(JSON.stringify(payload), repo, 'chess-wraith.user.js'), api.releaseAssetUrl(payload, repo, 'chess-wraith.user.js'));
  // A release with no matching asset keeps the fallback path in the caller.
  assert.equal(api.releaseAssetUrl({ tag_name: 'v1.120.0', assets: [] }, repo, 'chess-wraith.user.js'), '');
  // A foreign URL in a malformed answer is refused.
  assert.equal(api.releaseAssetUrl({ assets: [{ name: 'chess-wraith.user.js', browser_download_url: 'https://evil.example/x.user.js' }] }, repo, 'chess-wraith.user.js'), '');
  assert.equal(api.releaseAssetUrl({ assets: [{ name: 'chess-wraith.user.js', browser_download_url: `https://github.com/other/repo/releases/download/v1/x.user.js` }] }, repo, 'chess-wraith.user.js'), '');
  assert.equal(api.releaseAssetUrl('not json', repo, 'chess-wraith.user.js'), '');
  assert.equal(api.releaseAssetUrl(null, repo, 'chess-wraith.user.js'), '');
});

test('the short changelog note falls back to the CHANGELOG section of the announced version', () => {
  const markdown = [
    '# Changelog',
    '',
    '## 1.120.0 - 2026-12-18',
    '',
    '- **Flagged moves in the review card**: the review lists every marked error.',
    '- Second bullet.',
    '',
    '## 1.119.0 - 2026-12-18',
    '',
    '- **Win rate by side**: old note.'
  ].join('\n');
  assert.equal(api.changelogNoteFor(markdown, '1.120.0'), 'Flagged moves in the review card: the review lists every marked error.');
  assert.equal(api.changelogNoteFor(markdown, 'v1.119.0'), 'Win rate by side: old note.');
  assert.equal(api.changelogNoteFor(markdown, '9.9.9'), '', 'an unknown version borrows no note');
  assert.equal(api.changelogNoteFor(markdown, ''), '');
  assert.equal(api.changelogNoteFor('', '1.120.0'), '');
});

test('gameReview lists the marked errors in order with the better move', () => {
  const review = api.gameReview([
    { ply: 1, side: 'w', san: 'e4', loss: 4, best: 'e4' },
    { ply: 4, side: 'b', san: 'Nf6', loss: 68, best: 'Nc6', phase: 'opening' },
    { ply: 5, side: 'w', san: 'Bc4', loss: 30, best: 'Bb5' },
    { ply: 8, side: 'b', san: 'Qh4', loss: 180, best: 'Be7' },
    { ply: 9, side: 'w', san: 'Nf3', loss: null, best: 'd3' },
    { ply: 10, side: 'b', san: 'Qxf2', loss: 900, best: 'Qh5' }
  ]);
  assert.equal(review.errors, 4);
  assert.equal(review.flagged.length, 4, 'only inaccuracy, mistake and blunder are flagged');
  assert.deepEqual(review.flagged.map((f) => f.ply), [4, 5, 8, 10], 'errors stay in order of play');
  assert.deepEqual(review.flagged[0], { ply: 4, side: 'b', san: 'Nf6', loss: 68, label: 'mistake', best: 'Nc6' });
  assert.equal(review.flagged[1].label, 'inaccuracy');
  assert.equal(review.flagged[2].label, 'blunder');
  assert.equal(review.flagged[2].best, 'Be7');
  assert.equal(review.flagged[3].side, 'b');

  const none = api.gameReview([{ ply: 1, side: 'w', san: 'e4', loss: 0 }]);
  assert.deepEqual(none.flagged, [], 'a clean game flags nothing');
  assert.equal(api.gameReview([]).flagged.length, 0);
});

test('gameReview caps the flagged list at twelve entries', () => {
  const log = [];
  for (let i = 1; i <= 20; i += 1) log.push({ ply: i, side: i % 2 ? 'w' : 'b', san: `m${i}`, loss: 60 + i });
  const review = api.gameReview(log);
  assert.equal(review.flagged.length, 12);
  assert.equal(review.flagged[0].ply, 1);
  assert.equal(review.flagged[11].ply, 12);
});

test('readReview keeps the marked list and drops junk rows', () => {
  const base = { errors: 2, inaccuracy: 1, blunder: 1 };
  const good = api.readReview({
    ...base,
    flagged: [
      { ply: 3, side: 'w', san: 'Bc4', loss: 30, label: 'inaccuracy', best: 'Bb5' },
      { ply: 'x', side: 'q', san: 5, loss: 200, label: '???', best: 7 },
      { ply: 4, side: 'b', san: 'Nf6', loss: 'junk' },
      null,
      'text'
    ]
  });
  assert.equal(good.flagged.length, 2, 'rows without a usable loss are dropped');
  assert.deepEqual(good.flagged[0], { ply: 3, side: 'w', san: 'Bc4', loss: 30, label: 'inaccuracy', best: 'Bb5' });
  assert.equal(good.flagged[1].side, 'w');
  assert.equal(good.flagged[1].ply, 0);
  assert.equal(good.flagged[1].label, 'error');

  const old = api.readReview(base);
  assert.equal(old.flagged, null, 'a review stored before the list existed reads as null, not empty');
  assert.equal(api.readReview({ ...base, flagged: 'junk' }).flagged, null);
});

test('the panel paints the flagged list and offers export PGN; boot wires it', () => {
  const panel = readSource(PANEL_FRAGMENTS);
  const boot = readSource(BOOT_FRAGMENTS);
  assert.match(panel, /data-el="reviewFlags"/);
  assert.match(panel, /data-el="exportPgn"/);
  assert.match(panel, /className = 'rfrow'/);
  assert.match(panel, /this\.el\.reviewFlags/);
  assert.match(panel, /on\(this\.el\.exportPgn, 'click'/);
  assert.match(panel, /v\.updateUrl/);
  assert.match(panel, /\.review-flags\{/);
  assert.match(boot, /exportPgn,/);
  assert.match(boot, /async function exportPgn\(\)/);
  assert.match(boot, /window\.showDirectoryPicker\(\{ id: 'chess-wraith-pgn'/);
  assert.match(boot, /createWritable\(\)/);
  assert.equal(/a\.download\s*=/.test(boot), false, 'no download link into the browser folder');
  assert.match(boot, /releaseAssetUrl\(text, UPDATE_REPO, 'chess-wraith\.user\.js'\)/);
  assert.match(boot, /readChangelogNote\(latest\)/);
  assert.match(boot, /const kept = state\.updateLatest && versionNewer\(state\.updateLatest, VERSION\)/);
  assert.match(boot, /window\.open\(state\.updateUrl \|\| UPDATE_DOWNLOAD_URL/);
});
