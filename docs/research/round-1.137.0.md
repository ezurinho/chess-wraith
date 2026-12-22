# Research note - round 1.137.0 (2026-12-22)

Scope: how a Tampermonkey userscript should check, download, verify and
install its own updates. Sources were read on 2026-12-22.

## Sources

- **Tampermonkey documentation**:
  <https://www.tampermonkey.net/documentation.php?locale=en>.
  `@updateURL` is the metadata URL checked for a new version; `@downloadURL`
  is the file downloaded when a newer version exists. Both need `@version`.
  Subresource Integrity only covers `@require` and `@resource`, not the
  userscript itself.
- **Tampermonkey changelog**:
  <https://www.tampermonkey.net/changelog.php?locale=en>.
  Version 5.5 decoupled update checks from the actual install: the user turns
  on **Automatic installation** for silent updates. Version 5.6.6242 added an
  inline install mode because Chrome 152+ no longer handles `.user.js` URLs
  directly.
- **Tampermonkey update interval**:
  <https://github.com/Tampermonkey/tampermonkey/issues/280>.
  The default check interval is long (days), the configurable minimum is 6
  hours, and the safety net is 1 hour. A script cannot force the manager to
  check sooner.
- **Tampermonkey version check**:
  <https://github.com/Tampermonkey/tampermonkey/issues/1159>.
  The manager reads the version from `@updateURL` and then checks the full
  script from `@downloadURL`; a downgrade is refused.
- **GitHub release asset digests**:
  <https://blog.github.com/changelog/2025-06-03-releases-now-expose-digests-for-release-assets/>.
  GitHub computes an immutable SHA-256 digest for every release asset at
  upload time and returns it as `digest: "sha256:<hex>"` in the Releases API.
- **GitHub REST API release assets**:
  <https://docs.github.com/en/rest/releases/assets>.
  The asset object carries `name`, `size`, `browser_download_url` and
  `digest`. A browser fetch of the release asset URL can be blocked by CORS;
  raw GitHub at the tag and jsDelivr at the tag send CORS and are immutable.
- **Auto-update security design**:
  <https://comcomponent.com/en/blog/2026/04/09/000-comcomponent-autoupdate-security/>.
  Put the root of trust on the client, bind version, file name, size and hash
  in one manifest, verify the artifact after download, fail closed, and keep
  the old version until the new one passes every check.
- **GitHub digest verification walkthrough**:
  <https://sekin.in/github-releases-show-sha-256-digests-for-assets-how-to-verify-downloads/>.
  A digest match proves the bytes match what GitHub stored; it does not prove
  who built them. The manifest hash and the tag binding add the release
  identity.

## What the old updater did well and what it missed

Good: the release API gave the tag and the short note, `update.json` gave the
version, size and SHA-256, raw main and jsDelivr were fallbacks, the last
answer was cached, and the panel showed the pill and the install link.

Missed:

- The script never downloaded the userscript or hashed it. "Verified" only
  meant the manifest version matched the release tag.
- When the release API was rate limited, raw main could be ahead of the latest
  release and the panel announced that unreleased version as verified.
- The install link showed for a newer version even when it was unverified.
- A cached up-to-date answer lost the latest row for five minutes after a
  reload.
- `statusView()` never passed `updateNotes` to the panel, so the short
  changelog line was fetched and cached but never shown.
- `npm run build` did not write `SHA256SUMS.txt`; only the release workflow
  did. `tools/ship.js` did not upload the checksum file.

## Design choices for 1.137.0

- **Candidates**: the release API tag, the raw main manifest and the jsDelivr
  `@latest` manifest are all candidates. The highest version with a real tag
  manifest wins. A version with no tag manifest is not a release.
- **Tag manifest**: `raw.githubusercontent.com/.../v<version>/update.json`
  first, then jsDelivr at the same tag. Both are immutable for that tag.
- **Download**: raw GitHub at the tag, jsDelivr at the tag, then the release
  asset URL. The first copy that passes every check wins.
- **Checks**: size, SHA-256 against `update.json`, SHA-256 against the GitHub
  release asset digest when the API gave one, SHA-256 against `SHA256SUMS.txt`
  at the tag when that file is present, and the `@name` / `@version` header
  inside the file.
- **Fail closed**: a bad hash, a bad digest, a missing tag manifest or a
  failed download hides the pill and the install link and shows
  `verify failed · ...` in the Info card. An unverified version is never kept
  after a later failed check.
- **Cache**: stores the verified flag and digest. A verified newer release
  paints the pill on reload; an up-to-date answer restores the latest row.
- **Install**: Tampermonkey's native `@updateURL` / `@downloadURL` update is
  the silent path (turn on **Automatic installation** in Tampermonkey). The
  verified install link is the fallback when the manager asks for a click.
- **Release files**: `npm run build` writes `SHA256SUMS.txt` from the same
  bytes as `update.json`. `tools/ship.js` uploads all four files and verifies
  the tag.

Not adopted: Ed25519 signing (the private key would need a new secret and a
release step that can fail), a self-evaluating loader (CSP and rollback risk),
and auto-opening tabs (popup blockers and visible interruptions).

## Checks

- `tests/unit/update.test.js`: digest shape, asset digest lookup, SHA256SUMS
  parsing, WebCrypto hash and the artifact verifier (size, hash, digest,
  version, name, empty file, bad manifest).
- `tests/unit/update-flow.test.js`: the whole check against a fake network:
  good release, tampered file, wrong digest, wrong SHA256SUMS line, manifest
  ahead of the release, rate-limited API, missing tag manifest, failed
  download, verified cache, unverified cache and up-to-date cache.
- `tests/unit/panel-update.test.js`: a failed verification hides the pill and
  the install link.
- `tests/unit/doctor.test.js`: the setup check names a failed verification.
- `tests/unit/integrity.test.js`: `SHA256SUMS.txt` matches every release file.
- `tests/unit/release.test.js`: `tools/ship.js` verifies the tag and uploads
  the checksum file.
