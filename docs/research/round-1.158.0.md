# Round 1.158.0 research: the repo agent learns better

Date: 2026-12-30. Web search is still under the shared daily limit until the
next UTC day, so this round uses the shared repo agent spec (`agent_spec.md`,
Esteban 2026-12-29 20:28Z), the 1.157.0 agent code and the repo's own checks:
`tools/build.js`, `tools/readme.js`, `tools/release.js`,
`tools/check-english.js`, `tests/unit/docs.test.js`,
`tests/unit/integrity.test.js` and `tests/unit/readme.test.js`.

## The gap

The 1.157.0 agent learned one Laplace rate per action kind. That is honest but
slow: a good kind hid a failing context, a recent slide took many losses to
move the score, a blocked action had no way back after a short outage, the
agent did not use the `docs_note` check for anything, and every observation
ran the whole quick test slice again.

## What 1.158.0 changes

- **Context-aware rates**: `stats[kind].contexts` keeps wins, losses, tries,
  last and streak for each exact context. The ranking rate blends the kind rate
  with the context rate (weight `min(1, tries / 4)`), so a fix that works for
  `docs/research.md` scores higher there and a context that keeps failing drops
  on its own.
- **Recency blend**: `stats[kind].recent` keeps the newest 8 outcomes. The
  effective rate is `0.5 * laplace + 0.5 * recent_laplace`, so a slide after a
  long winning run lowers the score at once instead of waiting for the
  all-time average to catch up. With no recent or context data the effective
  rate equals the plain Laplace rate.
- **Failure streak**: `stats[kind].streak` (and the per-context streak) counts
  consecutive failures and resets to 0 on success. Status shows it beside the
  rate.
- **Cooldown and retry probe**: a blocked kind + context now stays skipped for
  a 6 hour cooldown (`AGENT_COOLDOWN_MS`). After the cooldown the candidate
  returns with a 0.6 score penalty and a `retry after cooldown` reason; a
  failed retry restarts the cooldown, a success clears the block.
- **Exploration**: when the top candidate is blocked, the agent runs the next
  open candidate (for example a lower failing check instead of only the
  keep-alive). The cycle report now names `skipped` and `explored`.
- **Per-kind confidence**: `confidence = tries / (tries + 4)`, shown for each
  kind and overall in `status` and `status --json`, next to the Laplace rate,
  effective rate, streak and blocked retry time.
- **New real action `write_docs_note`**: the `docs_note` check had no rule
  before. It now maps to a safe, idempotent executor that creates
  `docs/research/round-<version>.md` when the round note is missing.
- **Sharper checks**: `agent_interface` now also proves the README shows the
  run, status and reset-memory commands and the report line format; memory
  validation requires `tries === wins + losses` and checks the new fields.
- **Faster observation**: the quick test slice result is cached in
  `.agent/test-cache.json` (gitignored) under a hash of the files it reads.
  A repeated observation inside 10 minutes reuses it, `--dry-run` never writes
  it, and `--no-cache` or `rerun_tests` forces a fresh run.
- **Tests**: `tests/unit/round159.test.js` (11 tests) proves each new
  behaviour, the CLI output, the cache and the real repo checks; the 12 shared
  contract tests in `tests/unit/round158.test.js` stay.
