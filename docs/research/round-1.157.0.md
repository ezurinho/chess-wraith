# Round 1.157.0 research: the repo agent

Date: 2026-12-29. A fresh web search hit the shared daily limit on 2026-12-29,
so this round uses the shared repo agent spec (`agent_spec.md`, Esteban
19:26Z and 19:28Z), the ezur-bot research agent pattern (OBSERVE, DECIDE, ACT,
LEARN with a saved outcome for every decision) and the checks this repo already
owns: `tools/build.js`, `tools/release.js`, `tools/readme.js`,
`tools/check-english.js`, `tests/unit/docs.test.js`, `tests/unit/integrity.test.js`
and `tests/unit/readme.test.js`.

## The gap

Every check in this repo was written to stop a bad release: the bundle must
match `src/`, `update.json` and `SHA256SUMS.txt` must match the built files,
every version marker must agree, the README release block must match the
changelog, the docs test count must match the suite, and the English gate must
stay clean. But nothing in the repo ran those checks by itself, fixed the
cheap drift, or remembered what worked. A stale `update.json` or a stale docs
test count only failed after a person or CI ran the suite.

## What 1.157.0 adds

- `src/agent.js`: the repo agent core, one fragment built into the userscript
  and exposed as `window.ChessWraithAgent`. It has no LLM, no network calls of
  its own and no DOM dependency. It exports the shared contract:
  `observe`, `decide`, `act`, `learn`, `run_cycle` (also `runCycle`) and
  `status`.
- **OBSERVE** builds the shared observation object: `version`, `tests`
  (`total`, `passed`, `failed`, `skipped`, `command`), `checks` (a list of
  `{name, ok, detail}`), `ci`, `errors` (max 10) and `deps` (`missing`,
  `outdated`, `pinned` counts) with an ISO 8601 UTC timestamp.
- **DECIDE** turns each failing check into a ranked action candidate:
  `{id, kind, context, title, reason, base, score, expected}`. The score is
  `base * (0.25 + 0.75 * rate(kind))` where
  `rate(kind) = (wins + 1) / (wins + losses + 2)` (Laplace prior, starts at
  0.5). Candidates sort by score, then base, then kind. A low-priority
  keep-alive action (`record_observation`, base 0.2) means the loop never sits
  idle when every check passes or every fix is blocked.
- **ACT** runs one safe, idempotent action per cycle through the environment
  executors. `dryRun` computes what would change without writing. Real actions:
  `sync_version_markers`, `rebuild_bundle`, `refresh_update_manifest`,
  `refresh_checksums`, `sync_readme_release`, `fix_docs_index`,
  `repair_memory`, `rerun_tests` and `record_observation`.
- **LEARN** appends a history record for every act (newest 200 kept), updates
  `stats[kind]` (`wins`, `losses`, `tries`, `last`), blocks a `(kind, context)`
  pair after two failures in a row, and clears the block on a later success.
  The memory is saved atomically to `.agent/memory.json` and committed with
  the schema `{version: 1, stats, blocked, history}`. `hit_rate` is total wins
  over total tries.
- `run_cycle` observes, decides, skips blocked candidates, acts the best one,
  learns, and returns `{observation, candidates, chosen, result, memory,
  report_line}`. The report line is the same everywhere:
  `agent: <chosen title or "nothing to do"> · hit rate NN% (wins/tries) · N blocked`.
- `tools/agent-cli.mjs` imports the same core and adds the real repo probes:
  version markers (12 places, including the pinned engine mirror), build
  freshness (`tools/build.js --check`), `update.json`, `SHA256SUMS.txt`, the
  README release block (`tools/readme.js check`), the English gate
  (`tools/check-english.js`), the docs test count, the round note, the
  changelog heading, the agent interface, memory validity, a quick real test
  slice (`node --test` on the docs, README, integrity and README contract
  tests), dependency signals and the last CI run when `gh` is available.
  Commands: `run [--dry-run] [--json]`, `status [--json]`, `reset-memory`.
  Every child process runs with `windowsHide`, so nothing opens on the screen.
- The panel gets a **Repo agent** card in Info: one line
  `agent: <last decision> · hit rate NN% (wins/tries) · N blocked` and a small
  source tag (`from main`, `local memory` or `no runs yet`). The browser keeps
  the same memory schema in local storage and mirrors `.agent/memory.json`
  from `main` (raw GitHub first, jsDelivr second), so the line shows the real
  repo memory when online and falls back to the local browser memory offline.
  The card uses the panel's own tokens, so it reads in Paper (light) and in
  every dark theme.
- Docs: `docs/research/round-1.157.0.md`, `docs/research.md` section and test
  count, `docs/PANEL.md`, `README.md` ("Repo agent" section), `docs/VERIFY.md`.
- Tests: `tests/unit/round158.test.js` and the round 158 browser check, with
  renders `agent-1440x900.png`, `agent-1920x1080.png` and
  `agent-light-1440x900.png` (Paper theme).
