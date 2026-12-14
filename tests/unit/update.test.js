'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFragments } = require('./helpers');

const api = loadFragments(
  ['10-config.js', '20-utils.js'],
  `{ versionNewer, versionParts, parseReleaseTag, updateCheckDue, parseUpdateManifest, shortenReleaseNote, UPDATE_MANIFEST_URL, UPDATE_MANIFEST_FALLBACK_URL, UPDATE_API_URL, UPDATE_DOWNLOAD_URL, UPDATE_PAGE_URL, UPDATE_RECHECK_MS, VERSION }`
);
const HASH = 'a'.repeat(64);

test('a higher version is newer, an equal or lower one is not', () => {
  assert.equal(api.versionNewer('1.4.3', '1.4.2'), true);
  assert.equal(api.versionNewer('1.4.2', '1.4.2'), false);
  assert.equal(api.versionNewer('1.9.9', '1.10.0'), false);
  assert.equal(api.versionNewer('1.10.0', '1.9.9'), true);
  assert.equal(api.versionNewer('2.0', '1.99.99'), true);
  assert.equal(api.versionNewer('v1.5.0', '1.4.2'), true);
});

test('garbage never pretends to be an update', () => {
  assert.equal(api.versionNewer('', '1.4.2'), false);
  assert.equal(api.versionNewer(null, '1.4.2'), false);
  assert.equal(api.versionNewer('next', '1.4.2'), false);
  assert.equal(api.versionNewer('1.4.3', undefined), false);
  // The fragments run in their own VM realm, so compare the shape as text.
  assert.equal(api.versionParts('1.4.2-beta').join('.'), '1.4.2');
  assert.equal(api.versionParts('x'), null);
  // A digit followed by text is not a version part. `parseInt` used to read
  // `2beta` as 2 and `1.2.3.4x` as a valid update.
  assert.equal(api.versionParts('1.4.2beta'), null);
  assert.equal(api.versionParts('1.4..2'), null);
  assert.equal(api.versionNewer('1.4.2beta', '1.4.1'), false);
});

test('the release tag comes from the JSON field, not from the notes', () => {
  const body = JSON.stringify({
    tag_name: 'v1.101.83',
    name: '1.101.83',
    body: 'Install from // @version 1.101.82 and read the changelog.'
  });
  assert.equal(api.parseReleaseTag(body), '1.101.83');
  assert.equal(api.parseReleaseTag('{"version":"v2.0.0"}'), '2.0.0');
  assert.equal(api.parseReleaseTag('{"tag_name":"v1.101.83"'), '', 'truncated JSON is no answer');
  assert.equal(api.parseReleaseTag('{"body":"@version 9.9.9"}'), '', 'a body is not a tag');
  assert.equal(api.parseReleaseTag('{"tag_name":"nightly"}'), '');
  assert.equal(api.parseReleaseTag([]), '');
  assert.equal(api.parseReleaseTag(null), '');
});

test('the updater reads public static files and installs from the latest release', () => {
  assert.match(api.UPDATE_MANIFEST_URL, /raw\.githubusercontent\.com\/ezurinho\/chess-wraith\/main\/update\.json$/);
  assert.match(api.UPDATE_MANIFEST_FALLBACK_URL, /@latest\/update\.json$/);
  assert.match(api.UPDATE_API_URL, /api\.github\.com\/repos\/ezurinho\/chess-wraith\/releases\/latest$/);
  assert.match(api.UPDATE_DOWNLOAD_URL, /releases\/latest\/download\/chess-wraith\.user\.js$/);
  assert.match(api.UPDATE_PAGE_URL, /releases\/latest$/);
  assert.match(api.VERSION, /^\d+\.\d+\.\d+$/);
});
test('the update manifest carries the version, size and SHA-256', () => {
  const manifest = api.parseUpdateManifest(JSON.stringify({
    version: '1.89.2',
    file: 'chess-wraith.user.js',
    size: 330000,
    sha256: HASH
  }));
  assert.equal(manifest.version, '1.89.2');
  assert.equal(manifest.size, 330000);
  assert.equal(manifest.sha256, HASH);
  assert.equal(manifest.file, 'chess-wraith.user.js');
});

test('a manifest with a bad hash or size is no manifest at all', () => {
  const base = { version: '1.89.2', file: 'chess-wraith.user.js', size: 330000, sha256: HASH };
  assert.equal(api.parseUpdateManifest({ ...base, sha256: 'abc' }), null);
  assert.equal(api.parseUpdateManifest({ ...base, sha256: 'g'.repeat(64) }), null);
  assert.equal(api.parseUpdateManifest({ ...base, sha256: 'A'.repeat(64) }).sha256, HASH, 'hex is normalised to lower case');
  assert.equal(api.parseUpdateManifest({ ...base, size: 0 }), null);
  assert.equal(api.parseUpdateManifest({ ...base, size: -1 }), null);
  assert.equal(api.parseUpdateManifest({ ...base, file: 'other.user.js' }), null);
  assert.equal(api.parseUpdateManifest('{not json'), null);
  assert.equal(api.parseUpdateManifest(null), null);
});

test('the release body becomes one short lowercase line', () => {
  assert.equal(
    api.shortenReleaseNote('## 1.101.78\n- Fix the **last move** row [details](https://x.test)\nmore'),
    'Fix the last move row details'
  );
  assert.equal(api.shortenReleaseNote(''), '');
  assert.equal(api.shortenReleaseNote(null), '');
  assert.equal(api.shortenReleaseNote('# heading only'), '');
  assert.equal(api.shortenReleaseNote('x'.repeat(200)).length, 120);
});

test('a check is due at boot, throttled for five minutes, then due again', () => {
  const now = 1_700_000_000_000;
  assert.equal(api.updateCheckDue(now, 0, api.UPDATE_RECHECK_MS), true, 'never checked');
  assert.equal(api.updateCheckDue(now, now - 1000, api.UPDATE_RECHECK_MS), false, 'just checked');
  assert.equal(api.updateCheckDue(now, now - 5 * 60 * 1000, api.UPDATE_RECHECK_MS), true, 'five minutes later');
  assert.equal(api.updateCheckDue(now, undefined, api.UPDATE_RECHECK_MS), true);
  assert.equal(api.updateCheckDue(now, 'nonsense', api.UPDATE_RECHECK_MS), true);
  assert.ok(api.UPDATE_RECHECK_MS > 0 && api.UPDATE_RECHECK_MS < 60 * 60 * 1000);
});
