// chess.com's own write-up lists "global scope audits" among the things they
// look for in cheat clients. A script that names itself on `window` for every
// visitor is a free fingerprint, so the debug API is opt-in.
function debugEnabled() {
  try {
    if (/[?&]cw=1(&|$)/.test(location.search)) return true;
    return localStorage.getItem('chess-wraith-debug') === '1';
  } catch {
    return false;
  }
}

// The release API answers with JSON. The tag it names is the live version; the
// body becomes the short changelog line. A body is never read as a version.
async function readRelease() {
  const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined;
  const response = await fetch(UPDATE_API_URL, {
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal
  });
  if (!response || !response.ok) throw new Error(`HTTP ${response ? response.status : 0}`);
  const text = await response.text();
  const version = parseReleaseTag(text);
  if (!version) throw new Error('release tag missing');
  let notes = '';
  let digest = '';
  try {
    const parsed = JSON.parse(text);
    notes = shortenReleaseNote(parsed.body);
    digest = releaseAssetDigest(parsed, 'chess-wraith.user.js');
  } catch {
    // A body that does not parse is no note; the tag already answered.
  }
  // The download link is the asset GitHub actually published for this release.
  // A release with no matching asset keeps url empty and the caller falls back
  // to the raw tag path.
  const url = releaseAssetUrl(text, UPDATE_REPO, 'chess-wraith.user.js');
  return { version, notes, url, digest };
}

// When the API is rate limited (60 requests an hour per IP without a token) the
// manifest still names the version, but the release body is gone. CHANGELOG.md
// at the release tag gives the same one-line note with no rate limit; main is
// the fallback for a tag that has no changelog file.
const UPDATE_CHANGELOG_URL = `https://raw.githubusercontent.com/${UPDATE_REPO}/main/CHANGELOG.md`;
async function readChangelogNote(version) {
  const urls = [
    `${UPDATE_RAW_TAG_URL}${version}/CHANGELOG.md`,
    `${UPDATE_CHANGELOG_URL}?t=${Date.now()}`
  ];
  for (const url of urls) {
    try {
      const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined;
      const response = await fetch(url, {
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal
      });
      if (!response || !response.ok) continue;
      const note = changelogNoteFor(await response.text(), version);
      if (note) return note;
    } catch {
      /* try the next source */
    }
  }
  return '';
}

// The manifest carries the artifact's size and SHA-256 as well as its version.
// Raw main updates with the release commit; the CDN alias is the fallback. A
// malformed or empty manifest is no proof at all, never "probably fine".
async function readManifestAt(url) {
  const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined;
  const response = await fetch(url, {
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal
  });
  if (!response || !response.ok) throw new Error(`HTTP ${response ? response.status : 0}`);
  const manifest = parseUpdateManifest(await response.text());
  if (!manifest) throw new Error('invalid manifest');
  return manifest;
}

// The manifest at the release tag is the proof for that exact tag. Main can be
// one commit ahead of the latest release, and a CDN alias can lag behind it;
// raw GitHub at the tag is immutable and sends CORS. A tag with no matching
// manifest is not a release, so the caller skips that version.
async function readTagManifest(version) {
  const raw = `${UPDATE_RAW_TAG_URL}${version}/update.json`;
  try {
    const manifest = await readManifestAt(`${raw}?t=${Date.now()}`);
    if (manifest.version === version) return manifest;
  } catch {
    /* try the CDN tag */
  }
  const manifest = await readManifestAt(`${UPDATE_CDN_TAG_URL}${version}/update.json`);
  if (manifest.version !== version) throw new Error('tag manifest mismatch');
  return manifest;
}

// SHA256SUMS.txt at the tag is a second copy of the hash. When it is present
// the download must match it too; a missing file leaves update.json and the
// GitHub digest as the proof.
async function readTagSums(version) {
  const urls = [
    `${UPDATE_RAW_TAG_URL}${version}/SHA256SUMS.txt`,
    `${UPDATE_CDN_TAG_URL}${version}/SHA256SUMS.txt`
  ];
  for (const url of urls) {
    try {
      const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined;
      const response = await fetch(url, {
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal
      });
      if (!response || !response.ok) continue;
      const hash = parseSha256Sums(await response.text(), 'chess-wraith.user.js');
      if (hash) return hash;
    } catch {
      /* try the next source */
    }
  }
  return '';
}

// One download of the release userscript. The caller hashes the bytes before
// it trusts them, so a 200 with the wrong body is still a failed update.
async function downloadUpdateBytes(url) {
  const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined;
  const response = await fetch(url, {
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal
  });
  if (!response || !response.ok) throw new Error(`HTTP ${response ? response.status : 0}`);
  const buffer = await response.arrayBuffer();
  return new Uint8Array(buffer);
}

// Try the tag files in order: raw GitHub at the tag, jsDelivr at the same tag,
// then the release asset GitHub published. The first copy that matches the
// manifest, the GitHub digest and its own @version header wins. Any other copy
// is discarded and the whole update fails closed.
async function downloadVerifiedUpdate(version, manifest, digest, assetUrl) {
  const sources = [
    `${UPDATE_RAW_TAG_URL}${version}/chess-wraith.user.js`,
    `${UPDATE_CDN_TAG_URL}${version}/chess-wraith.user.js`
  ];
  if (assetUrl && !sources.includes(assetUrl)) sources.push(assetUrl);
  const sums = await readTagSums(version);
  let lastError = 'download failed';
  for (const url of sources) {
    try {
      const bytes = await downloadUpdateBytes(url);
      const result = await verifyUpdateArtifact(bytes, manifest, { digest, sums });
      if (result.ok) return { ok: true, url, sha256: result.sha256, size: result.size };
      lastError = result.error || 'verify failed';
    } catch (error) {
      lastError = String((error && error.message) || error).slice(0, 60);
    }
  }
  return { ok: false, error: lastError };
}

const UPDATE_CACHE_KEY = 'chess-wraith-update-v1';

// The last known version, so a reload paints the button immediately instead of
// four seconds later.
function readUpdateCache() {
  try {
    const cached = JSON.parse(localStorage.getItem(UPDATE_CACHE_KEY) || 'null');
    return cached && versionParts(cached.latest) ? cached : null;
  } catch {
    return null;
  }
}

function writeUpdateCache(latest, manifest, notes, url, digest, verified) {
  try {
    localStorage.setItem(UPDATE_CACHE_KEY, JSON.stringify({
      latest,
      manifest: manifest || null,
      notes: notes || '',
      url: url || '',
      digest: digest || '',
      verified: verified === true,
      at: Date.now()
    }));
  } catch {
    /* private mode: the in-memory value is still correct */
  }
}

function restoreUpdateCache() {
  const cached = readUpdateCache();
  if (!cached) return;
  state.updateAt = Number(cached.at) || 0;
  state.updateNotes = typeof cached.notes === 'string' ? cached.notes : '';
  state.updateUrl = typeof cached.url === 'string' ? cached.url : '';
  state.updateDigest = typeof cached.digest === 'string' ? cached.digest : '';
  state.updateLatest = cached.latest;
  const manifest = parseUpdateManifest(cached.manifest);
  const verified = cached.verified === true && manifest && manifest.version === cached.latest;
  state.updateManifest = verified ? manifest : null;
  state.updateVerified = Boolean(verified);
}

async function checkUpdate(force) {
  if (state.updateChecking) return false;
  if (!force && !updateCheckDue(Date.now(), state.updateAt, UPDATE_RECHECK_MS)) return false;
  state.updateChecking = true;
  state.updateError = '';
  state.updateVerifyError = '';
  refreshPanel();
  try {
    const [release, mainManifest, cdnManifest] = await Promise.all([
      readRelease().catch(() => null),
      readManifestAt(`${UPDATE_MANIFEST_URL}?t=${Date.now()}`).catch(() => null),
      readManifestAt(UPDATE_MANIFEST_FALLBACK_URL).catch(() => null)
    ]);
    // Every source is a candidate. The highest version with a real tag manifest
    // wins: main can be one commit ahead of the latest release, and a CDN alias
    // can serve the previous tag for hours.
    const candidates = [];
    const addCandidate = (value) => {
      const version = String(value || '').trim().replace(/^v/i, '');
      if (versionParts(version) && !candidates.includes(version)) candidates.push(version);
    };
    if (release) addCandidate(release.version);
    if (mainManifest) addCandidate(mainManifest.version);
    if (cdnManifest) addCandidate(cdnManifest.version);
    if (!candidates.length) throw new Error('no version');
    candidates.sort((a, b) => (versionNewer(a, b) ? -1 : versionNewer(b, a) ? 1 : 0));
    let latest = '';
    let manifest = null;
    for (const candidate of candidates) {
      try {
        manifest = await readTagManifest(candidate);
        latest = candidate;
        break;
      } catch {
        manifest = null;
      }
    }
    if (!latest || !manifest) throw new Error('no release manifest');
    const newer = versionNewer(latest, VERSION);
    let verified = true;
    let digest = '';
    let url = '';
    let verifyError = '';
    if (newer) {
      const assetUrl = release && release.version === latest && release.url ? release.url : '';
      const expectedDigest = release && release.version === latest ? release.digest : '';
      const result = await downloadVerifiedUpdate(latest, manifest, expectedDigest, assetUrl);
      if (result.ok) {
        verified = true;
        digest = result.sha256;
        url = assetUrl || result.url;
      } else {
        verified = false;
        verifyError = result.error || 'verify failed';
      }
    }
    const notes = release && release.version === latest && release.notes
      ? release.notes
      : await readChangelogNote(latest).catch(() => '');
    state.updateLatest = latest;
    state.updateManifest = manifest;
    state.updateVerified = verified;
    state.updateDigest = digest;
    state.updateUrl = url;
    state.updateError = '';
    state.updateVerifyError = verifyError;
    state.updateNotes = notes || '';
    writeUpdateCache(latest, manifest, state.updateNotes, state.updateUrl, digest, verified);
  } catch (error) {
    // A failed check is not proof that no update exists: a newer version
    // already verified stays on the pill, and the Info card still says the
    // check failed. An unverified version is dropped, never kept.
    const kept = state.updateLatest && versionNewer(state.updateLatest, VERSION)
      ? (state.updateVerified ? state.updateLatest : '')
      : '';
    state.updateLatest = kept;
    state.updateManifest = kept ? state.updateManifest : null;
    state.updateVerified = Boolean(kept && state.updateVerified);
    state.updateDigest = kept ? state.updateDigest : '';
    state.updateUrl = kept ? state.updateUrl : '';
    state.updateNotes = kept ? state.updateNotes : '';
    state.updateVerifyError = '';
    state.updateError = String((error && error.message) || error).slice(0, 60);
  } finally {
    state.updateChecking = false;
    state.updateAt = Date.now();
    refreshPanel();
  }
  return !state.updateError && !state.updateVerifyError;
}

function startUpdateCheck() {
  restoreUpdateCache();
  refreshPanel();
  // Four seconds: the engine and the board matter more than a version number.
  setTimeout(() => {
    checkUpdate();
  }, 4000);
  setInterval(() => {
    checkUpdate();
  }, UPDATE_CHECK_MS);
  // A tab left open for a day is exactly when a release appears, and a frozen
  // background timer never fires. Coming back to the tab is the reliable moment,
  // and UPDATE_RECHECK_MS keeps the three events from becoming a burst. A
  // manual click on the row skips the throttle.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) checkUpdate();
    // A tab that comes back from hidden must not wait for the two-second tick
    // to find its move: a move dropped while hidden is re-armed at once.
    if (!document.hidden && state.autoPlay && state.snapshot && state.analysis
      && state.analysis.fen === state.snapshot.fen && !state.autoTimer) {
      scheduleAutoMove(state.analysis);
    }
  });
  window.addEventListener('focus', () => checkUpdate());
  window.addEventListener('online', () => checkUpdate());
}
