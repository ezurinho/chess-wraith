# Round 1.161.0 research: the repo agent learns context recency and checks its observation

Date: 2026-12-30. This round uses the shared repo agent spec (`agent_spec.md`,
Esteban 2026-12-29 20:28Z), the 1.160.0 agent code and the repo's own checks:
`tools/build.js`, `tools/readme.js`, `tools/release.js`,
`tools/check-english.js`, `tests/unit/docs.test.js`,
`tests/unit/integrity.test.js` and `tests/unit/readme.test.js`.

## The gap

The 1.160.0 agent blended a context rate into the effective rate, but the
context only kept total wins and losses, so a fresh miss in a proven context
did not move the score until enough new failures piled up. The saved
observation (`.agent/last-observation.json`) was written by the health record
but never checked, so a stale or broken file went unnoticed. Status showed
confidence per kind, not per context.

## What 1.161.0 changes

- **Context recency**: `learn` now stores `recent` and `recent_ts` inside
  `stats[kind].contexts[context]` (up to 8 outcomes). `contextRate(stat,
  context, now)` blends the Laplace context rate with the context's own
  time-aware recent rate (recency weight 0.5, 3 day half-life) once the
  context has 4 tries, so a fresh miss in a proven context lowers the score
  and old outcomes fade. Older memory without context recent data stays valid
  and keeps the plain context rate.
- **New real check `observation_fresh`**: checks `.agent/last-observation.json`
  when it exists (valid JSON, current version, timestamp and checks). A
  missing file is fine on a fresh checkout; a stale or broken file fails and
  maps to the existing `record_observation` action (base 0.42, above the 0.2
  keep-alive), so the agent records a fresh observation and shares the
  learning with the health record.
- **Per-context confidence in status**: each kind in `summary` and `status
  --json` now carries `contexts` with wins, losses, tries, rate, confidence,
  confidence_label, streak and last; the CLI status prints one indented line
  per context with its rate, confidence band and streak.
- **Tests**: `tests/unit/round162.test.js` (7 tests) proves the observation
  check and fix, context recency and fade, context recent storage and
  validation, per-context confidence in status, the rule ranking and shared
  learning, the panel line and the real repo checks.
