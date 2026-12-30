# Round 1.160.0 research: the repo agent backs off and fixes the changelog

Date: 2026-12-30. This round uses the shared repo agent spec (`agent_spec.md`,
Esteban 2026-12-29 20:28Z), the 1.159.0 agent code and the repo's own checks:
`tools/build.js`, `tools/readme.js`, `tools/release.js`,
`tools/check-english.js`, `tests/unit/docs.test.js`,
`tests/unit/integrity.test.js` and `tests/unit/readme.test.js`.

## The gap

The 1.159.0 agent retried a blocked action after the same 6 hour cooldown
every time, so an action that kept failing could come back every 6 hours
forever. The `changelog` check had no rule or action, so a stale changelog
heading stayed broken and kept the README release check failing too. Status
showed a confidence number with no plain word for how much to trust it.

## What 1.160.0 changes

- **Exponential backoff cooldown**: `cooldownFor(failures)` waits 6 hours after
  the second failure and doubles the wait on every failed retry (12h, 24h,
  48h, 96h), capped at 7 days (`AGENT_MAX_COOLDOWN_MS`). A failed retry
  restarts the longer wait, a success clears the block, and `status` prints
  the real backoff retry time.
- **New real rule and action `sync_changelog_heading`**: the `changelog` check
  now maps to a safe, idempotent executor. If the changelog has no section for
  the current version, it adds a short honest `## <version> - <date>` heading
  with a note that the release notes were missing; if the version section
  exists lower in the file, it moves that section to the top. A missing
  `CHANGELOG.md` fails honestly. The rule base is 0.82, above
  `sync_readme_release` at 0.8, so the changelog is fixed first.
- **Confidence band**: `confidenceLabel` maps confidence to `low` (under 40%),
  `medium` (under 70%) or `high` (70% and up). `summary` carries
  `confidence_label` overall and per kind, and the CLI status header prints
  `confidence NN% (band)`.
- **Tests**: `tests/unit/round161.test.js` (7 tests) proves the backoff and
  cap, the status retry time, the confidence bands, the changelog heading
  add and section move, the ranking over the README sync, the honest
  missing-file failure, the panel line and the real repo checks;
  `tests/unit/round159.test.js` updates the failed-retry timestamps for the
  12 hour backoff.
