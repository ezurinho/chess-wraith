# Research for round 53

Date: 2026-12-13. This round fixes the update check and adds a length card.
These sources shaped the work.

## 1. An update check compares a version, not a page of text

Tampermonkey reads `@updateURL`, takes the `@version` from that file, and
downloads from `@downloadURL` only when the version is higher. The version tag
is required. The manager does not read the release notes.

Source: <https://www.tampermonkey.net/documentation.php?locale=en&q=update_url>

Decision: the panel reads the GitHub release `tag_name` from parsed JSON. The
old code ran a regex over the whole answer first, so a release note that quoted
`// @version 1.101.82` could beat the real `v1.101.83` tag. A text scan is not a
version check.

## 2. Numeric parts decide which version is newer

Semantic Versioning compares major, minor and patch as numbers. `1.10.0` is
newer than `1.9.0`; a text sort says the opposite.

Source: <https://semver.org/>

Decision: keep the numeric part-by-part compare and make the parser strict.
Every part must be digits. `1.4.2beta` is no version, not 1.4.2. The tests cover
older, equal, newer, missing and malformed answers.

## 3. A CDN alias can be stale; a release file is the proof

The GitHub REST endpoint `GET /repos/{owner}/{repo}/releases/latest` returns the
most recent published release, and its JSON carries `tag_name`.

Source: <https://docs.github.com/en/rest/releases/releases>

Measured on 2026-12-13 with `curl -I`:

- `cdn.jsdelivr.net/gh/...@latest/update.json` sends `s-maxage=43200`, so an
  edge can serve the previous tag for up to twelve hours.
- `raw.githubusercontent.com/.../main/update.json` sends `max-age=300` and
  `access-control-allow-origin: *`.
- The GitHub release asset download redirects to `release-assets.githubusercontent.com`
  and did not send an `access-control-allow-origin` header, so a page fetch
  cannot read it.

Decision: the release API is the version source. Raw `update.json` is the first
proof source; jsDelivr is the fallback. A timestamp query skips the five minute
raw cache on a manual check. A manifest alone never names a version, because
main can be one commit ahead while a release is still being published.

## Three ideas for this repo

1. Read `tag_name` from the JSON object and never scan the release body.
2. Fetch the proof from raw main first, with the CDN alias as a fallback.
3. Add a Length card so the saved games show whether the leak is in the opening
   or in the endgame. Reuse the rating path already built for the chart when
   the pace line is painted.

## What was not tested

No real Chess.com game was played in this round. The release API and the raw
manifest are public and were read with `curl`. The panel paths that need a live
board stay covered by the fixture tests and the browser harness.
