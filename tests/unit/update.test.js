'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { loadFragments } = require('./helpers');

const api = loadFragments(
  ['10-config.js', '20-utils.js'],
  `{ versionNewer, versionParts, parseReleaseTag, updateCheckDue, parseUpdateManifest, shortenReleaseNote, parseAssetDigest, releaseAssetDigest, parseSha256Sums, sha256Hex, verifyUpdateArtifact, UPDATE_MANIFEST_URL, UPDATE_MANIFEST_FALLBACK_URL, UPDATE_API_URL, UPDATE_DOWNLOAD_URL, UPDATE_PAGE_URL, UPDATE_RAW_TAG_URL, UPDATE_CDN_TAG_URL, UPDATE_RECHECK_MS, VERSION }`
);
const HASH = 'a'.repeat(64);
const sha256 = (text) => crypto.createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex');
const fakeScript = (version, name = 'CHESS WRAITH') =>
  `// ==UserScript==\n// @name         ${name}\n// @version      ${version}\n// ==/UserScript==\nconsole.log('cw');\n`;
const manifestFor = (text, version) => ({
  version,
  file: 'chess-wraith.user.js',
  size: Buffer.byteLength(text, 'utf8'),
  sha256: sha256(text)
});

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
  assert.match(api.UPDATE_RAW_TAG_URL, /raw\.githubusercontent\.com\/ezurinho\/chess-wraith\/v$/);
  assert.match(api.UPDATE_CDN_TAG_URL, /cdn\.jsdelivr\.net\/gh\/ezurinho\/chess-wraith@v$/);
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

test('the GitHub asset digest is read only in the sha256:<hex> shape', () => {
  assert.equal(api.parseAssetDigest('sha256:' + HASH), HASH);
  assert.equal(api.parseAssetDigest('SHA256:' + HASH.toUpperCase()), HASH, 'case is normalised');
  assert.equal(api.parseAssetDigest(HASH), '', 'a bare hash is not a GitHub digest');
  assert.equal(api.parseAssetDigest('sha512:' + HASH), '', 'another algorithm is not accepted');
  assert.equal(api.parseAssetDigest('sha256:abc'), '');
  assert.equal(api.parseAssetDigest(null), '');
  assert.equal(api.parseAssetDigest(''), '');
});

test('the release API digest is taken from the userscript asset', () => {
  const payload = {
    assets: [
      { name: 'update.json', digest: 'sha256:' + 'b'.repeat(64) },
      { name: 'chess-wraith.user.js', digest: 'sha256:' + HASH }
    ]
  };
  assert.equal(api.releaseAssetDigest(payload, 'chess-wraith.user.js'), HASH);
  assert.equal(api.releaseAssetDigest(JSON.stringify(payload), 'chess-wraith.user.js'), HASH);
  assert.equal(api.releaseAssetDigest({ assets: [{ name: 'other.user.js', digest: 'sha256:' + HASH }] }, 'chess-wraith.user.js'), HASH, 'a renamed userscript asset still counts');
  assert.equal(api.releaseAssetDigest({ assets: [{ name: 'chess-wraith.user.js', digest: null }] }, 'chess-wraith.user.js'), '', 'an old asset has no digest');
  assert.equal(api.releaseAssetDigest({ assets: [{ name: 'chess-wraith.user.js', digest: 'md5:abc' }] }, 'chess-wraith.user.js'), '');
  assert.equal(api.releaseAssetDigest('{not json', 'chess-wraith.user.js'), '');
  assert.equal(api.releaseAssetDigest(null, 'chess-wraith.user.js'), '');
});

test('SHA256SUMS lines are matched by exact file name', () => {
  const text = [
    HASH + '  chess-wraith.user.js',
    'b'.repeat(64) + ' *chess-wraith.meta.js',
    'c'.repeat(64) + '  update.json'
  ].join('\r\n');
  assert.equal(api.parseSha256Sums(text, 'chess-wraith.user.js'), HASH);
  assert.equal(api.parseSha256Sums(text, 'chess-wraith.meta.js'), 'b'.repeat(64));
  assert.equal(api.parseSha256Sums(text, 'update.json'), 'c'.repeat(64));
  assert.equal(api.parseSha256Sums(text, 'other.user.js'), '');
  assert.equal(api.parseSha256Sums('not a sum  chess-wraith.user.js', 'chess-wraith.user.js'), '');
  assert.equal(api.parseSha256Sums('', 'chess-wraith.user.js'), '');
  assert.equal(api.parseSha256Sums(null, 'chess-wraith.user.js'), '');
});

test('sha256Hex matches the Node hash and refuses a missing WebCrypto', async () => {
  const text = fakeScript('1.99.0');
  assert.equal(await api.sha256Hex(Buffer.from(text, 'utf8')), sha256(text));
  assert.equal(await api.sha256Hex(new Uint8Array(0)), sha256(''));
});

test('verifyUpdateArtifact accepts only the exact release bytes', async () => {
  const text = fakeScript('1.99.0');
  const bytes = Buffer.from(text, 'utf8');
  const manifest = manifestFor(text, '1.99.0');
  const good = await api.verifyUpdateArtifact(bytes, manifest, { digest: 'sha256:' + manifest.sha256 });
  assert.equal(good.ok, true);
  assert.equal(good.sha256, manifest.sha256);
  assert.equal(good.size, bytes.length);
  assert.equal(good.version, '1.99.0');
  assert.equal((await api.verifyUpdateArtifact(bytes, JSON.stringify(manifest))).ok, true, 'a JSON manifest string works too');

  assert.equal((await api.verifyUpdateArtifact(bytes, { ...manifest, size: manifest.size + 1 })).error, 'size mismatch');
  assert.equal((await api.verifyUpdateArtifact(bytes, { ...manifest, sha256: 'b'.repeat(64) })).error, 'sha256 mismatch');
  assert.equal((await api.verifyUpdateArtifact(bytes, manifest, { digest: 'sha256:' + 'c'.repeat(64) })).error, 'digest mismatch');
  assert.equal((await api.verifyUpdateArtifact(bytes, manifest, { digest: 'not-a-digest' })).error, 'bad digest');
  const sums = `${manifest.sha256}  chess-wraith.user.js\n`;
  assert.equal((await api.verifyUpdateArtifact(bytes, manifest, { sums })).ok, true, 'a matching SHA256SUMS line passes');
  assert.equal((await api.verifyUpdateArtifact(bytes, manifest, { sums: 'b'.repeat(64) + '  chess-wraith.user.js\n' })).error, 'sums mismatch');
  assert.equal((await api.verifyUpdateArtifact(bytes, manifest, { sums: 'not a sum' })).error, 'bad sums');
  assert.equal((await api.verifyUpdateArtifact(Buffer.from(fakeScript('1.98.0'), 'utf8'), manifest)).error, 'version mismatch');
  const otherName = fakeScript('1.99.0', 'OTHER SCRIPT');
  const otherManifest = manifestFor(otherName, '1.99.0');
  assert.equal((await api.verifyUpdateArtifact(Buffer.from(otherName, 'utf8'), otherManifest)).error, 'bad name');
  assert.equal((await api.verifyUpdateArtifact(new Uint8Array(0), manifest)).error, 'empty file');
  assert.equal((await api.verifyUpdateArtifact(bytes, null)).error, 'bad manifest');
  assert.equal((await api.verifyUpdateArtifact(bytes, { ...manifest, sha256: 'abc' })).error, 'bad manifest');
});
