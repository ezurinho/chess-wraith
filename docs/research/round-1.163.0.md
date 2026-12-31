# Round 1.163.0 research: the repo agent guards its gitignore and learns from exploration

Date: 2026-12-31. This round uses the shared repo agent spec (`agent_spec.md`,
Esteban 2026-12-29 20:28Z), the 1.162.1 agent code and the repo's own checks:
`tools/build.js`, `tools/readme.js`, `tools/release.js`,
`tools/check-english.js`, `tests/unit/docs.test.js`,
`tests/unit/integrity.test.js` and `tests/unit/readme.test.js`.

## The gap

The agent cleans leftover `.agent` temp files, but nothing checked that
`.gitignore` keeps the agent scratch files out of git: a removed rule could let
`.agent/test-cache.json` or `.agent/last-observation.json` be committed. And
the agent reported `explored` on a single run but never learned whether
exploring a lower-ranked action (after skipping a blocked top candidate)
actually works.

## What 1.163.0 changes

- **New real check and action `agent_gitignore` -> `fix_agent_gitignore`**
  (base 0.45): the check fails when `.gitignore` is missing or does not ignore
  `.agent/last-observation.json`, `.agent/memory.archive-*.json`,
  `.agent/test-cache.json` and `.agent/*.tmp-*`. The safe, idempotent executor
  appends the missing rules, or creates `.gitignore` with the four rules, is
  dry-run aware and fails honestly.
- **Exploration tracking**: `learn` accepts `explored`, updates
  `memory.exploration` (`wins`, `losses`, `tries`, `last`) and marks the
  history entry `explored: true`. Validation checks the optional block,
  `summary` exposes `exploration` with rate, confidence and confidence band,
  `run_cycle` passes `explored` and includes it in the report memory, and the
  CLI status prints `explored: 2W 1L · tries 3 · rate 67% · confidence 43%
  (medium) · last ...` once an explored action has run.
- **Tests**: `tests/unit/round164.test.js` (6 tests) proves the gitignore check
  and fix, the rule ranking, exploration tracking in memory and validation,
  status output, the panel line and the real repo checks.
