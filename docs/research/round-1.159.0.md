# Round 1.159.0 research: the repo agent learns with time and optimism

Date: 2026-12-30. Web search is available again, but this round is about the
repo's own agent, so it uses the shared repo agent spec (`agent_spec.md`,
Esteban 2026-12-29 20:28Z), the 1.158.0 agent code and the repo's own checks:
`tools/build.js`, `tools/readme.js`, `tools/release.js`,
`tools/check-english.js`, `tests/unit/docs.test.js`,
`tests/unit/integrity.test.js` and `tests/unit/readme.test.js`.

## The gap

The 1.158.0 agent weighted the newest 8 outcomes equally, so a win from last
week counted the same as a win from today. A kind the agent had never tried
never got a chance to prove itself once the tried kinds built up a history.
The `.agent` folder could collect leftover temp files from an interrupted
atomic write and nothing checked them, and an empty round note passed the
`docs_note` check.

## What 1.159.0 changes

- **Time-aware recency**: `stats[kind].recent_ts` stores one ISO timestamp per
  recent outcome. The recent rate weights each outcome by
  `0.5 ** (age / 3 days)` (`AGENT_RECENCY_HALF_LIFE_MS`), so an old win or loss
  fades while a fresh one still moves the score. Memory from before this round
  (no `recent_ts`) keeps the plain 8 outcome window. `learn` stamps the new
  outcome and seeds old outcomes with the old `last` time, and validation
  requires `recent_ts` to match `recent`.
- **UCB exploration bonus**: once the agent has tries on the books, an action
  kind it has never tried gets `0.05 * base * sqrt(ln(total tries + 1))`
  (`AGENT_EXPLORE_C`). Tried kinds keep the exact contract score, and a fresh
  memory adds no bonus, so the shared score formula still holds for every kind
  the agent has already measured. The bonus lets an untried action overtake a
  tried one that is failing.
- **Trend in status**: `per_kind[kind].trend = effective_rate - rate` shows
  whether the recent outcomes lift or drag a kind. `status` prints
  `trend +25%`, `trend -25%` or `trend 0%`.
- **New real check and action**: `agent_scratch` scans `.agent/` for leftover
  `*.tmp-*` files from interrupted atomic writes; `clean_agent_scratch` removes
  only those temp files (dry-run aware, idempotent, safe).
- **Sharper `docs_note` check**: an empty `docs/research/round-<version>.md`
  now fails the check with `is empty`, and `write_docs_note` rewrites an empty
  note instead of reporting it as present.
- **Tests**: `tests/unit/round160.test.js` (9 tests) proves the time-aware
  rate, the legacy fallback, `recent_ts` validation, the UCB bonus, the trend
  read, the scratch cleanup, the empty note rewrite, a full cycle and the real
  repo checks; `tests/unit/round159.test.js` updates two exact scores for the
  time-aware rate.
