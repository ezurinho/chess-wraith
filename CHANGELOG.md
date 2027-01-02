# Changelog

## 1.167.0 - 2027-01-02

- Clock time class and one-click preset match: new `fideTimeClass(seconds)` helper in `src/20-utils.js` maps the clock to the FIDE time classes used by the presets (`bullet` under 3 minutes, `blitz` under 10, `rapid` under 60, `classical` from 60 minutes on; a clock with no time has no class). `statusView` carries `clockPeak` (the highest clock seen this game, so a fresh game uses its real starting time); the clock card adds a `time class` row (`bullet`, `blitz`, `rapid`, `classical` or `–`) and a `use <class> preset` button when the active preset differs (for example `use rapid preset`). Clicking the button applies that preset through the normal preset path (controls, saved settings, engine rescan) and hides the button once the active preset matches; the button has a 26 px pill style, paper theme tokens and a 2 px focus ring
- Key-moment jumps on the graph: with the graph focused, `N` jumps to the next key moment (a scored drop of 50 cp or more), `Shift+N` jumps to the previous one and both wrap around; `Shift+ArrowRight` / `Shift+ArrowLeft` do the same. `J` / `K` step to the next / previous scored position beside `ArrowLeft` / `ArrowRight`, while `Home` / `End` jump to the ends and `Escape` clears the pick. With no key moment the key is left alone, and `aria-keyshortcuts` on the graph lists every key
- Presets stay synced: the nine presets (`balanced`, `study`, `club`, `sharp`, `bullet`, `blitz`, `rapid`, `classical`, `afk`) still set every real feature and nothing else, `docs/PRESETS.md` stays generated from the code, and the tests fail if a preset names a feature missing from `PRESET_FEATURES` or an unknown key
- Docs: research note `docs/research/round-1.167.0.md` with the internet sources and dates behind key-moment shortcuts and FIDE time classes (Chess Analyzer keyboard shortcuts v2.7.0 updated 2026-12-08, Chess12 clock updated 2026-12-26, Tembrica clock updated 2026-12-31, RookSense review PGN updated 2026-11-18, Chessda review guide and Ironwood graph help read 2027-01-02), `docs/research.md` section and test count (120 files, 888 tests), `docs/PANEL.md` clock class and shortcut notes, `docs/VERIFY.md` steps and refreshed renders in `docs/renders/` and `docs/screenshots/`
- Tests: `tests/unit/round168.test.js` (6 tests) covers the time-class helper, the clock card preset match, key-moment and J / K stepping, the 1.167 CSS and markup pins, preset validation and docs sync, and the real repo agent checks; all 120 unit test files pass (888 tests)

## 1.166.0 - 2027-01-01

- Material read under the verdict: new `materialBalance(fen)` helper in `src/20-utils.js` counts the material on the board from the FEN (pawns 1, knights and bishops 3, rooks 5, queens 9, kings 0, so a promotion counts as the piece now on the board) and returns the white and black totals, the difference, the side ahead and a plain text (`even`, `white +9`, `black +5` or `no board` when the field is broken or has no kings). `statusView` carries the board `fen`; the verdict card shows a small mono line `material · even`, `material · white +9` or `material · –` when there is no board, keeps the side ahead in the ink colour, and names the material in the verdict aria label (`Material white +9.`)
- Move list picks the graph point: each graded row in the Moves card can take focus (`tabIndex 0`), carries `aria-current` when picked and picks its scored position on the eval graph on click or with Enter / Space, so the graph readout, dashed cursor, key-moment chip and brass row edge move together from either side; a row without a scored graph point leaves the pick alone, and rows get a pointer cursor, a soft accent hover and a 2 px focus ring
- Keyboard stepping on the graph: the winning-chances graph is focusable (`tabindex 0`); ArrowLeft and ArrowRight step through scored positions (with no pick they start at the last and first point), Home and End jump to the ends, Escape clears the pick, and the focus ring is 2 px in the accent colour. Graph clicks, key-moment chips and move rows keep working as before
- Presets stay synced: the nine presets (`balanced`, `study`, `club`, `sharp`, `bullet`, `blitz`, `rapid`, `classical`, `afk`) still set every real feature and nothing else, `docs/PRESETS.md` stays generated from the code, and the tests fail if a preset names a feature missing from `PRESET_FEATURES` or an unknown key
- Docs: research note `docs/research/round-1.166.0.md` with the internet sources and dates behind clickable review graphs, material counts and time-class clocks (Chessda review guide, Ironwood expanded graph help, Chess Analyzer eval bar guide, Chess.com help 8708638 dated 2025-03-27, Tembrica clock updated 2026-12-31 and the rest), `docs/research.md` section and test count (119 files, 882 tests), `docs/PANEL.md` material, row pick and keyboard notes, `docs/VERIFY.md` steps and refreshed renders in `docs/renders/` and `docs/screenshots/`
- Tests: `tests/unit/round167.test.js` (6 tests) covers the material helper and its verdict line, move-row picking and keyboard graph stepping, the 1.166 CSS and markup pins, preset validation and docs sync, and the real repo agent checks; all 119 unit test files pass (882 tests)

## 1.165.0 - 2027-01-01

- Clickable eval graph and key-moment chips: clicking the winning-chances curve picks the nearest scored position, and a dashed brass cursor plus a readout line show the move, its grade and its cost (`2. Qh5 · blunder · -120 cp`), or the raw share for a position with no graded move. The graph's aria label names the selected readout and the readout is a polite live region; a new game or idle board clears the pick. Key-moment chips above the curve list the three costliest graded drops (50 cp or more, bad at 100 cp, warn below) with the move label and cp loss, plus a `+N more` note when more exist; chips are buttons with `aria-pressed` and clicking one picks the same position as clicking its tick
- Moves card colors and focus: each graded row carries its ply, side and quality tone, the SAN notation takes the badge colour (verdigris for clean/good, amber for inaccuracy, oxblood for mistake/blunder), and the picked position lights its row with a brass edge so the graph and the move list read together
- Nine presets with the FIDE time classes: new `bullet` (depth 10, 250 ms, 3 lines, 70 cp slack, 4 s clock floor, 2 lines shown), `rapid` (depth 16, 1500 ms, 6 lines, 35 cp slack, 15 s floor, 3 lines) and `classical` (depth 20, 2500 ms, 8 lines, 20 cp slack, 20 s floor, 4 lines) presets beside `balanced`, `study`, `club`, `sharp`, `blitz` and `afk`; every preset is still validated against the real feature list and `docs/PRESETS.md` is regenerated with the nine rows and matrix
- Presets grid and shortcut: the Tune Presets card uses a three-column grid on desktop and two columns at 380 px or narrower with compact cards; Alt+Shift+P cycles the nine presets in Tune order from anywhere (saved with the settings, logged as `preset · <id>`, ignored with Ctrl or Meta) and the card hint names the shortcut
- Contrast test for every fixed theme: a new unit test pins text, accent, warning ink, danger ink, button text and eval-bar contrast across carbon, aurora, sunset, ice, violet and paper, and pins the 1.165 CSS to theme tokens with no fixed hex, gradients, glow, shadows on text or uppercase labels
- Docs: research note `docs/research/round-1.165.0.md` with the internet sources and dates behind clickable review graphs, key-moment chips, time-class presets and move-list colours, `docs/research.md` section and test count (118 files, 876 tests), `docs/PANEL.md` graph, presets, shortcut and move-color notes, `docs/VERIFY.md` steps, `docs/PRESETS.md` and refreshed renders in `docs/renders/` and `docs/screenshots/`
- Tests: `tests/unit/round166.test.js` (5 tests) covers graph picking and key-moment chips, the nine presets and Alt+Shift+P cycling, all-theme contrast and CSS/markup pins, preset validation and docs sync, and the real repo agent checks; `tests/unit/round165.test.js` is updated for the nine presets; the headless browser double-click helper waits one turn for Chrome to deliver `dblclick` so the resize reset check does not race; all 118 unit test files pass (876 tests)

## 1.164.0 - 2027-01-01

- New look from scratch: the **Midnight Scoresheet** identity. Deep ink-blue ground, warm ivory ink, brass accent, oxblood danger and verdigris info; serif display type (Georgia / Iowan Old Style / Palatino) for the brand, verdict and hero numbers, humanist sans for body text and mono for engine numbers and clocks. A brass ring knight mark, a brass rule under the header and a thin brass top edge, a solid brass plate under the active tab, folio cards with a brass diamond before every title and soft elevation with box-shadow only. No gradients, no glow, no uppercase labels and reduced motion respected. All seven themes are restyled (carbon default, paper warm stock with a deep bronze accent, aurora, sunset, ice, violet and rgb) and the RGB hue animation is kept
- Ready-to-use presets built from the real settings: `PRESET_FEATURES` (22 real features with kind, range and setting mapping) and `PRESETS` (`balanced`, `study`, `club`, `sharp`, `blitz`, `afk`) in `src/10-config.js`; preset helpers in `src/20-utils.js` (`presetSettings`, `presetMatch`, `presetProblems`, `applyPreset`, `presetById`); a Presets card at the top of Tune with one button per preset, the active name and a `custom` label after a manual edit; `loadSettings` applies a saved preset first and lets explicit keys win; every preset stays inside the honest human band (`LEGIT` unchanged)
- Generated preset docs: `tools/presets.js` renders `docs/PRESETS.md` (preset list and full feature matrix) from `PRESET_FEATURES` and `PRESETS`; the file is checked and synced by the repo agent
- Eval graph key moments: small tick marks under the winning-chances curve at graded mistakes and blunders (warn from 50 cp, bad from 100 cp), counted in the graph aria label and cleared on a new game or idle state
- Repo agent: new real check `preset_features` and action `sync_preset_docs` (base 0.62, title `sync the preset docs`): the check fails when a preset names an unknown feature, a value is out of range or `docs/PRESETS.md` is missing, stale or has no markers; the safe idempotent executor creates or rewrites the generated table and is dry-run aware; `docs/PRESETS.md` joins the quick cache files
- Repo for everyone: a single `PROFILE` in `src/10-config.js` holds the public name, repo slug and neutral credit (`made by players`); update URLs, the engine mirror and the repo agent derive from it; the panel footer reads `PROFILE.credit` and no personal strings remain in the panel; the README adds a "Setup for a new user" section, a Presets section and a neutral voice for any player or fork
- Docs: research note `docs/research/round-1.164.0.md` with the internet sources and dates behind the design, `docs/research.md` section and test count (117 files, 871 tests), `docs/PANEL.md` look and presets sections, `docs/VERIFY.md` steps, `docs/PRESETS.md` and refreshed renders in `docs/renders/` and `docs/screenshots/`
- Tests: `tests/unit/round165.test.js` (11 tests) covers preset validation, applying presets in the Tune view, saved presets and overrides, key moments on the eval graph, the preset docs and agent sync action, the neutral profile and the real repo checks; design-pinning tests move to the new brass accent and neutral credit; all 117 unit test files pass (871 tests)

## 1.163.0 - 2026-12-31

- Repo agent learning upgrade: a real check and action that keeps the agent scratch files out of git (`agent_gitignore` -> `fix_agent_gitignore`), and exploration tracking (memory counts how often an explored action, chosen after skipping a blocked top candidate, works; summary and status show it)
- `src/agent.js`: `learn` accepts `explored` and updates `memory.exploration` (`wins`, `losses`, `tries`, `last`), history entries carry `explored: true` when the run was an exploration, validation checks the optional `exploration` block, `summary` exposes `exploration` with rate, confidence and band, and `run_cycle` passes `explored` and includes it in the report memory
- New real check and action `agent_gitignore` -> `fix_agent_gitignore` (base 0.45): the check fails when `.gitignore` is missing or does not ignore `.agent/last-observation.json`, `.agent/memory.archive-*.json`, `.agent/test-cache.json` and `.agent/*.tmp-*`; the safe idempotent executor appends the missing rules (or creates `.gitignore` with the four rules), is dry-run aware and fails honestly
- `status` and `status --json`: the summary carries `exploration`; the CLI prints `explored: 2W 1L · tries 3 · rate 67% · confidence 43% (medium) · last ...` once an explored action has run
- Docs: research note round 1.163.0, `docs/research.md` section and test count (116 files, 860 tests), README "Repo agent" section, `docs/VERIFY.md` steps
- Tests: `tests/unit/round164.test.js` (6 tests) covers the agent gitignore check and fix, the rule ranking, exploration tracking in memory and validation, status output, the panel line and the real repo checks; all 116 unit test files pass (860 tests)

## 1.162.1 - 2026-12-31

- Hotfix for the engine progress throttle: `paintProgress` now starts the 150 ms paint window after the panel paint finishes, so a slow paint (for example under coverage) does not repaint the panel on every progress line; the progress repaint test stays stable in the coverage job
- Docs: short round note `docs/research/round-1.162.1.md`; the 1.162.0 repo agent changes are unchanged

## 1.162.0 - 2026-12-31

- Repo agent learning upgrade: a real check and action for an empty changelog section (`changelog_notes` -> `write_changelog_note`), a sharper round note check that also catches a note without the version and a `write_docs_note` fix, and context exploration (a kind tried in one context gets the small UCB bonus in a new context)
- `src/agent.js`: `exploreBonus(memory, kind, base, context)` keeps the untried-kind bonus and now also returns it when the kind has tries in other contexts but none in this one, so a proven action is explored in a new context; a tried context keeps the exact contract score
- New real check and action `changelog_notes` -> `write_changelog_note` (base 0.81, below the heading fix at 0.82 and above the README sync at 0.8): the check fails when the current version section of `CHANGELOG.md` has no bullet, and the safe idempotent executor adds an honest bullet right after the heading, keeps the rest of the section and the older sections, is dry-run aware and fails honestly when `CHANGELOG.md` or the version section is missing
- Sharper `docs_note` and `write_docs_note`: the check now also fails when `docs/research/round-<version>.md` exists and is not empty but does not name the current version; the executor appends one honest version line instead of rewriting the note
- Docs: research note round 1.162.0, `docs/research.md` section and test count (115 files, 854 tests), README "Repo agent" section, `docs/VERIFY.md` steps
- Tests: `tests/unit/round163.test.js` (7 tests) covers the changelog note check and fix, the honest missing-file failure, the round note version check and fix, the context exploration bonus, the rule ranking, the panel line and the real repo checks; all 115 unit test files pass (854 tests)

## 1.161.0 - 2026-12-30

- Repo agent learning upgrade: context recency (each context keeps its own recent outcomes and the effective rate blends them with the 3 day half-life once the context has four tries), a new real check `observation_fresh` that maps to the existing `record_observation` action, and per-context confidence bands in status
- `src/agent.js`: `learn` now stores `recent` and `recent_ts` inside `stats[kind].contexts[context]` (up to 8 outcomes); `contextRate(stat, context, now)` blends the Laplace context rate with the time-aware recent context rate once the context has 4 tries, so a fresh miss in a proven context lowers the score and old outcomes fade. Older memory without context recent data stays valid and keeps the plain context rate
- New real check `observation_fresh`: checks `.agent/last-observation.json` when it exists (valid JSON, current version, timestamp and checks). A missing file is fine on a fresh checkout; a stale or broken file fails and maps to `record_observation` (base 0.42, above the 0.2 keep-alive), so the agent records a fresh observation and shares the learning with the health record
- `status` and `status --json`: each kind carries `contexts` with wins, losses, tries, rate, confidence, confidence_label, streak and last; the CLI status prints one indented line per context with its rate, confidence band and streak
- Docs: research note round 1.161.0, `docs/research.md` section and test count (114 files, 847 tests), README "Repo agent" section, `docs/VERIFY.md` steps
- Tests: `tests/unit/round162.test.js` (7 tests) covers the observation_fresh check and fix, context recency and fade, context recent storage and validation, per-context confidence in status, the rule ranking and shared learning, the panel line and the real repo checks; all 114 unit test files pass (847 tests)

## 1.160.0 - 2026-12-30

- Repo agent learning upgrade: exponential backoff on the blocked action cooldown, a real rule and action for the changelog check (`sync_changelog_heading`), and a confidence band (`low`, `medium`, `high`) in status
- `src/agent.js`: `cooldownFor(failures)` waits 6 hours after the second failure and doubles the wait on every failed retry (12h, 24h, 48h, 96h, then capped at 7 days, `AGENT_MAX_COOLDOWN_MS`). A failed retry restarts the longer cooldown, a success clears the block, and the CLI status line prints the real backoff retry time
- New real rule and action `sync_changelog_heading`: the `changelog` check had no rule before. It now maps to a safe, idempotent executor that adds a short honest `## <version> - <date>` heading when the changelog has no section for the current version, or moves an out-of-order version section to the top of `CHANGELOG.md`; it fails honestly when the file is missing. The rule ranks above `sync_readme_release` (base 0.82 vs 0.8), so the changelog is fixed before the README block syncs
- `status` and `status --json`: `confidence_label` (`low` under 40%, `medium` under 70%, `high` from 70%) beside confidence, and the CLI header prints `confidence NN% (band)`; `max_cooldown_ms` joins the summary
- Docs: research note round 1.160.0, `docs/research.md` section and test count (113 files, 840 tests), README "Repo agent" section, `docs/VERIFY.md` steps
- Tests: `tests/unit/round161.test.js` (7 tests) covers the cooldown backoff and cap, the status retry time, the confidence bands, the changelog rule and heading add, the out-of-order section move, the ranking over the README sync, the honest missing-file failure, the panel line and the real repo checks; `tests/unit/round159.test.js` updates the failed-retry timestamps for the 12 hour backoff; all 113 unit test files pass (840 tests)

## 1.159.0 - 2026-12-30

- Repo agent learning upgrade: time-aware recency with a 3 day half-life, a small UCB exploration bonus for untried actions once the agent has tries, a trend read in status, a new real check and action for leftover `.agent` temp files and a sharper round note check that also catches an empty note
- `src/agent.js`: `recent_ts` stores one ISO timestamp per recent outcome; `effectiveRate(memory, kind, context, now)` weights each recent outcome by `0.5 ** (age / 3 days)`, so old wins and losses fade while fresh ones still move the score. Old memory without `recent_ts` keeps the plain 8 outcome window. `exploreBonus(memory, kind, base)` adds `0.05 * base * sqrt(ln(total tries + 1))` to an untried kind once the agent has tries, so new actions get explored; tried kinds keep the exact contract score. `learn` stamps `recent_ts` (seeding old outcomes with the old `last` time) and validation enforces `recent_ts` matches `recent`
- `status` and `status --json`: per-kind `trend` (effective rate minus Laplace rate) beside confidence, effective rate and streak; the CLI status row prints `trend +25%` / `trend -25%` / `trend 0%`
- New real check and action `agent_scratch` -> `clean_agent_scratch`: observation now scans `.agent/` for leftover `*.tmp-*` files from interrupted atomic writes and fails `agent_scratch`; the safe idempotent executor removes only those temp files (dry-run aware). `docs_note` now also fails when `docs/research/round-<version>.md` is empty, and `write_docs_note` rewrites an empty note
- Docs: research note round 1.159.0, `docs/research.md` section and test count (112 files, 833 tests), README "Repo agent" section, `docs/VERIFY.md` steps
- Tests: `tests/unit/round160.test.js` (9 tests) covers time-aware recency and the legacy window, `recent_ts` persistence and validation, the UCB bonus for untried actions, the trend read in status and CLI output, the `clean_agent_scratch` action, the empty round note rewrite, a full cycle with the time-aware fields, the panel line and the real repo checks; `tests/unit/round159.test.js` updates two exact scores for the time-aware rate; all 112 unit test files pass (833 tests)

## 1.158.0 - 2026-12-30

- Repo agent learning upgrade: context-aware rates, a recency blend, a failure streak that resets on success, a cooldown with a retry probe, exploration of the next open action when the top one is blocked, per-kind confidence in status and a faster observation with a quick test cache
- `src/agent.js`: `score = base * (0.25 + 0.75 * effectiveRate)`; the effective rate keeps the Laplace kind rate `(wins + 1) / (wins + losses + 2)` and blends it with the newest 8 outcomes (recency weight 0.5) and the exact kind + context rate (full weight after 4 tries). `rate()` stays the plain Laplace rate; `effectiveRate()` is the new ranking read
- Learning: `stats[kind]` now also stores `streak` (consecutive failures, reset to 0 on success), `recent` (last 8 outcomes) and `contexts` (per-context wins, losses, tries, last and streak); memory validation now also requires `tries` to equal `wins + losses`. Two failures in a row for the same kind and context still block the pair, and the block now holds for a 6 hour cooldown (`AGENT_COOLDOWN_MS`); after the cooldown the action returns as a retry probe with a 0.6 score penalty, a failed retry restarts the cooldown and a success clears the block. When the top action is blocked the agent explores the next open action and the report names `skipped` and `explored`
- `status` and `status --json`: per-kind confidence (`tries / (tries + 4)`), effective rate, failure streak, overall confidence and the blocked retry time; the one-line report stays `agent: <last decision> · hit rate NN% (wins/tries) · N blocked`
- New real action `write_docs_note`: the `docs_note` check now has a rule and a safe idempotent executor that creates `docs/research/round-<version>.md` when the round note is missing. The `agent_interface` check now also proves the README shows the run, status and reset-memory commands and the report line format
- Faster observation: the quick test slice result is cached in `.agent/test-cache.json` (gitignored), keyed by the hash of the files it reads, reused for 10 minutes when nothing changed, never written on `--dry-run`, and skipped with `--no-cache` or when the agent reruns the tests itself
- Docs: research note round 1.158.0, `docs/research.md` section and test count (111 files, 824 tests), README "Repo agent" section, `docs/VERIFY.md` steps
- Tests: `tests/unit/round159.test.js` (11 tests) covers context-aware rates, the recency blend and window cap, the failure streak and confidence, the cooldown and retry probe, exploration of the next open action, the `write_docs_note` action, memory validation for the new fields, CLI status output, the quick test cache and its invalidation, the panel line and the real repo checks; `tests/unit/round158.test.js` keeps the 12 shared-contract tests; all 111 unit test files pass (824 tests)

## 1.157.0 - 2026-12-29

- Repo agent: the repo gets one autonomous self-learning agent with the shared pattern (OBSERVE, DECIDE, ACT, LEARN). No LLM, not a chatbot: a small rule engine with memory that runs the repo's own checks and fixes cheap drift
- `src/agent.js`: pure core built into the userscript and exposed as `window.ChessWraithAgent`, with `observe`, `decide`, `act`, `learn`, `run_cycle` (also `runCycle`) and `status`. OBSERVE returns version, quick tests, checks, CI state, up to ten errors, dependency signals and an ISO UTC timestamp; DECIDE ranks candidates `{id, kind, context, title, reason, base, score, expected}` with `score = base * (0.25 + 0.75 * rate(kind))` and the Laplace rate `(wins + 1) / (wins + losses + 2)`
- Learning: every outcome is saved to `.agent/memory.json` (newest 200 history records, `stats` per kind with wins, losses, tries and last time, `blocked` list). A success moves the rate up, a failure moves it down, two failures in a row for the same kind and context block that action (it is skipped and left alone), and a later success clears the block. `hit_rate` is wins over tries
- Real safe actions: `sync_version_markers` (align twelve version markers to `package.json` and rebuild), `rebuild_bundle`, `refresh_update_manifest`, `refresh_checksums`, `sync_readme_release`, `fix_docs_index`, `repair_memory`, `rerun_tests`, plus the low-priority keep-alive `record_observation` so the agent never sits idle when every check passes. `--dry-run` computes what would change without writing or learning
- `tools/agent-cli.mjs`: imports the same core and adds the real probes: version consistency, build freshness, `update.json`, `SHA256SUMS.txt`, README release truth, English copy, docs test count, docs note, changelog heading, agent interface, memory validity, a real quick test slice (`node --test` on the docs, README, integrity and README contract tests), dependency signals and the last CI state when `gh` is available. Commands: `run [--dry-run] [--json]`, `status [--json]` and `reset-memory` (archives the old memory to `.agent/memory.archive-<stamp>.json`). Every child process runs hidden
- Repo agent card in Info: one line `agent: <last decision> · hit rate NN% (wins/tries) · N blocked` (for example `agent: update the docs test count · hit rate 67% (4/6) · 1 blocked`) with a source tag (`from main`, `local memory` or `no runs yet`). The browser keeps the same memory schema in local storage and mirrors `.agent/memory.json` from `main` (raw GitHub first, jsDelivr second); the card follows the panel tokens in Paper (light) and in every dark theme
- Docs: research note round 1.157.0, `docs/research.md` section and test count (110 files, 813 tests), `docs/PANEL.md`, README "Repo agent" section with the loop, CLI commands, memory path and report line, and `docs/VERIFY.md` steps
- Tests: `tests/unit/round158.test.js` (12 tests) covers the core contract, the 0.5 prior and score formula, learned rates changing the chosen action, blocking after two failures, clearing a block on success, persistence across runs, the 200 record history cap, the dry run, memory validation, the browser helpers, the browser cycle and repo memory sync, the panel line in the built script, the CLI commands and real fix cycles on a repo copy; the round 158 browser check checks the card, the line, Paper (light) theme, the 360 px fit and the renders `agent-1440x900.png`, `agent-1920x1080.png` and `agent-light-1440x900.png`; all 110 unit test files pass (813 tests) and browser 81/81 pass

## 1.156.0 - 2026-12-29

- Worst moves card in Stats, right after Move quality: reads the costliest move of your own side in each reviewed game: N reviewed, the average worst move (avg -91 cp), rows Worst move (4… Nf6 · -150 cp), Average worst (-91 cp), Over 100 cp (2 of 4), Clean worst (1 of 4) and Last worst (12. Nf3 · -90 cp), then the five costliest worst moves as rows (move, opening, result, label and -150 cp) that filter Stats by their opening when clicked; the stored worst move counts only when it belongs to your side, otherwise the costliest flagged move of your side is used, a game with no colour stays out, and with no reviewed move the card says from your reviews, no reviewed moves yet and –
- reportWorstMoves(list, limit = 5) in src/62-report.js takes the worst move of your side per reviewed game, falls back to the costliest flagged row of your side when the rival made the stored worst move, and names the average loss, the games over 100 cp, the games whose worst move was still clean or good, the costliest move (a tie goes to the newer game) and the last worst move
- Eval swings card in Stats, right after Worst moves: reads the stored eval curve of each reviewed game and names your biggest own-move drop: N curves, the average swing (avg 92 cp swing), rows Biggest swing (4… Nf6 · 150 cp), Average swing (92 cp), Games 300+ (0 of 3), Calm games (1 of 3) and Deepest hole (-4.4 · 4… Nf6); the sign flips for a black game, the loss is read from before and after when it is missing, and with no curve the card says eval curves and –
- reportSwings(list) in src/62-report.js walks every stored eval curve, takes the largest loss on your own moves, flips White's centipawns for a black game to find the deepest hole, and counts games at 300 cp or more and calm games under 100 cp; a tie goes to the newer game
- Stamina card in Stats, right after Eval swings: mean accuracy by game length with the same three bands as the Length card: N reviewed, the gap (long -20.0% vs short, colored good or bad), rows Under 20, 20–39, 40+ (accuracy and games), Long vs short and Best band (20–39 · 80%); a game needs a positive move count and a real accuracy, and with no reviewed game the card says reviewed games and –
- reportStamina(list) in src/62-report.js groups reviewed games by full moves (under 20, 20–39, 40+ from the stored plies), averages the accuracy per band, compares long games with short ones and names the best band (a tie goes to the band with more games, then the fixed order)
- Accuracy bounds fix: reportWorstGames, reportBestGames, reportSideRows, reportRecentReviews, reviewCsv and the stats JSON rows now use accuracyValue, so a stored accuracy outside 0..100 is dropped everywhere instead of winning a best mark or showing in an export
- Stats JSON export: copy json now carries accuracy_edge, accuracy_by_result, composure, move_quality, worst_moves, swings, stamina, first_mistake, tricky, mistake_squares, move_bands and book_exit next to the older reads
- Docs: research note round 1.156.0, research.md section and test count (109 files, 801 tests), PANEL.md, README, VERIFY
- Tests: round157.test.js (7 checks) and the round 157 browser check pass, with renders worstmove-1440x900.png, worstmove-1920x1080.png, swings-1440x900.png, swings-1920x1080.png, stamina-1440x900.png and stamina-1920x1080.png; lint, build check, English check, README check and release check pass; all 109 unit test files pass (801 tests) and browser 80/80 pass

## 1.155.0 - 2026-12-29

- Accuracy by result card in Stats, right after Accuracy edge: compares your accuracy in the games you won, drew and lost: N reviewed, the win gap (wins +5.0%, wins -3.2% or even), rows Wins, Draws, Losses, Wins vs losses and Most accurate (draws · 90%); a game missing an accuracy stays out, a tie in mean accuracy goes to the band with more games, and with no reviewed game the card says reviewed games and –
- reportAccuracyByResult(list) in src/62-report.js averages the stored review accuracy per result, names the overall mean, the win gap against losses and the most accurate band (a tie goes to more games, then wins, draws, losses), and asks for a win and a loss when one side is missing; accuracyValue(value) keeps a real 0..100 percentage and drops junk
- Composure card in Stats, right after Accuracy by result: reads your accuracy by rival strength with the same bands as the Rivals card: N rated, the gap against the rest (-10.0% vs stronger), rows Vs stronger, Vs even, Vs weaker, Stronger vs rest and Best band; a game needs both ratings and an accuracy, and with no rated review the card says rated reviews and –
- reportComposure(list) in src/62-report.js groups reviewed games by opponent rating minus account rating (stronger +100 or more, even within 99, weaker -100 or less), averages accuracy per band and compares the stronger band with every other rated reviewed game
- Move quality card in Stats, right after Composure: adds up the clean, good, inaccuracy, mistake and blunder counts stored on every review: N moves, 74% clean, rows Clean, Good, Inaccuracy, Mistake, Blunder (count · share) and Top error (inaccuracy · 4); a review with no graded move stays out, and with no graded move the card says graded moves and –
- reportMoveQuality(list) in src/62-report.js adds the five review bands, computes each share of graded moves, the error share and the most common error (a tie keeps the fixed clean, good, inaccuracy, mistake, blunder order)
- Accuracy bounds fix: reportAccuracy, reportTimeControls, reportRecords and reportPeriod now use accuracyValue, so a stored accuracy outside 0..100 is dropped instead of winning a best mark or pulling a mean
- Docs: research note round 1.155.0, research.md section and test count (108 files, 794 tests), PANEL.md, README, VERIFY
- Tests: round156.test.js (6 checks) and the round 156 browser check pass, with renders result-1440x900.png, result-1920x1080.png, comp-1440x900.png, comp-1920x1080.png, quality-1440x900.png and quality-1920x1080.png; lint, build check, English check, README check and release check pass; all 108 unit test files pass (794 tests) and browser 79/79 pass

## 1.154.0 - 2026-12-29

- Accuracy edge card in Stats, right after Accuracy: compares your accuracy with the rival accuracy in the same reviewed games: N reviewed, the edge word (+4.2% edge, -1.7% behind or even), rows Your accuracy, Rival accuracy, Outplayed rival (3 of 5), Best edge (+10.0% · win) and Worst edge (-15.0% · loss); a game missing either accuracy stays out, a tie in edge goes to the newer game, and with no paired review the card says reviewed games and –
- reportAccuracyEdge(list) in src/62-report.js pairs review.accuracy with review.accuracyOpp, counts the games you outplayed, the rival outplayed and the ties, and names both means, the mean edge, the best edge and the worst edge; accuracyValue(value) keeps a real 0..100 percentage and drops junk
- First mistake card in Stats, right after Move number: reads when the first flagged error of each reviewed game lands: N reviewed, N games · avg move 6.7, rows First error, First blunder, Early (1-10), Late (11+), Latest first error (move 13 · Bb5); a row without a ply is skipped, a clean game and an older review without a flagged list stay out, and a tie in the latest first error goes to the newer game
- reportFirstMistake(list) in src/62-report.js takes the first flagged error of each game, names the average move of the first error and the first blunder, splits the games into early (move 10 or sooner) and late (move 11 or later) with their score, and names the latest first error
- Docs: research note round 1.154.0, research.md section and test count (107 files, 788 tests), PANEL.md, README, VERIFY
- Tests: round155.test.js (4 checks) and the round 155 browser check pass, with renders edge-1440x900.png, edge-1920x1080.png, first-1440x900.png and first-1920x1080.png; lint, build check, English check, README check and release check pass; all 107 unit test files pass (788 tests) and browser 78/78 pass

## 1.153.0 - 2026-12-28

- Book exit card in Stats, right after Opening tree: reads where the stored opening lines leave the offline book: N games, avg X plies in book, rows Stayed 6+ plies, Left early, Average exit and Last exit (Sicilian, Najdorf Variation · 6. Be3), then one row per opening with exits (1 left · ply 11  50%); a short game that stayed in book stays out of both buckets, the last exit title names the move played and the book moves from that position, and with no stored line the card says no lines yet and no book exits yet
- reportBookExit(list) in src/62-report.js walks every stored line through openingTrack, counts plies in book, compares deep games (six or more plies in book) with early exits (left before six plies), and names the average exit ply, the earliest exit, the last exit with the book moves from openingBookNext, and the top five openings by exits with their average exit ply and score in the games that left
- Tricky moves card in Stats, right after Move number: counts the good moves the opponent answered with a blunder: N reviewed, N tricky · M games, rows Tricky moves, Games with a trap (M of K) and Best trap (4. Qh5 · -320 cp); a tricky move is a clean, good or inaccuracy move of ours followed by an opponent reply that lost 100 cp or more, and with no tricky move the card says no tricky move yet
- trickyMoves(log) in src/20-utils.js returns the count and the best trap (largest opponent loss, tie to the earlier ply); gameReview stores tricky: { count, best }, moveLogSummary returns tricky, readReview keeps a valid tricky read and drops junk, and reportTricky(list) adds up the reviews (largest opponent loss, tie to the newer game)
- The Moves card summary adds · N tricky when a good move tricked the opponent, and the title explains the word
- UI pass: Simple is truly simple (no tab rail, no AFK chip, no log dock, no copy row; keeps the move strip, verdict, eval and best move hero and Lines card), the verdict reads as one plain sentence (White is clearly better, Black is winning, White mates in 3, Level position), a readable type floor on every screen (labels 11 px or more, body rows 12.5 px, card titles 12 px, verdict side 23 px, hero numbers 36/26 px, chips 28 px, switches 42x24 px, text buttons 30 px, tabs 12 px, action buttons 32 px), a Stats jump row (Form, Openings, Mistakes, Drills, Records) that scrolls a card to the top, empty states with one next action, plain copy (Plays like, Rival loss / move, Saved from lost, changes save as you go) and the Play while hidden switch starts checked because it is on by default
- Docs: research note round 1.153.0 (with the UI pass), research.md section and test count (106 files, 784 tests), PANEL.md, README, VERIFY
- Tests: round153.test.js and round154.test.js (10 checks) pass, browser 77/77 pass with renders, lint, build check, English check, README check and release check pass; the full unit suite runs on CI

## 1.152.0 - 2026-12-24

- **Book check card in Stats**: right after Blunder check, it drills your own opening moves from the stored opening lines: `your openings` or `N due · M scheduled`, the prompt (`your move · 3.`), a read-only 8x8 board with the position before your move (flipped for black), three move buttons, the message line (`pick your move`, `wrong · try again (1 wrong)`, `solved · <opening> · N games` or `answer shown · <opening> · N games`) and `show answer` / `next` buttons. A wrong pick marks the move red and stays for another try; a right pick or show answer turns the answer squares green. The schedule advances 1, 3, 7, 14 and 30 days on a right pick and resets to due now on a wrong pick or show answer, saved per account. With no stored line the card says `no questions yet` and `finish a game with a stored opening line to build book checks`.
- **Book check read**: `reportBookPuzzles(list, limit)` replays the stored opening line of every game with a known colour from the start position and records the position before each of the account's own moves in the first eight plies. Positions group by FEN; the most played move is the answer and the other moves of the archive fill the options first, then legal moves from the position until there are three. A forced move stays out, and a line that does not replay stops at the bad move. `reportBookQueue` reuses the spaced schedule; `bookStateKey`, `readBookState` and `saveBookState` keep it per account under `:book:<account>`.
- **Move number card in Stats**: right after Mistake squares, it splits the flagged moves of the reviewed games by move number into five bands (1-10, 11-20, 21-30, 31-40, 41+): `N flagged moves`, the worst band (`moves 1-10`) and one row per band with errors, cost and share (`Moves 1-10  3 err · -260 cp  60%`). A flagged row without a ply stays out; with no flagged move the card says `from your reviews` and `no flagged moves yet`.
- **Move number read**: `reportMoveBands(list)` counts errors, centipawns lost and share per band, and names the band with the most loss (ties break by more errors, then band name).
- **CI**: `npm run check` no longer runs `npm run test:browser`; the check job runs the browser suite in its own job and the release workflow runs it as its own step, so the check job ran the same 75 browser checks twice and hit the 30-minute timeout seconds after the coverage table printed. The README now says `npm run check` covers the English gate, build check, lint, unit tests, README check and release check, and `npm run test:browser` is the browser harness.
- **Docs**: `docs/research/round-1.152.0.md` records the sources; `docs/research.md` adds the round section and the new test count (104 files, 774 tests); `docs/PANEL.md`, `README.md` and `docs/VERIFY.md` describe both cards. All renders in `docs/renders/` and both 360 px screenshots in `docs/screenshots/` are refreshed; four new renders `book-1440x900.png`, `book-1920x1080.png`, `bands-1440x900.png` and `bands-1920x1080.png` show the cards.
- **Tests**: new `tests/unit/round152.test.js` (5 checks) and a new headless Chrome check in `tests/live/run.js`; full `npm test` 777/777 pass and `npm run test:browser` 75/75 pass.

## 1.151.0 - 2026-12-23

- **Opening tree card in Stats**: right after Opening leaks, it walks the opening lines stored with your games: `N games`, the current line (`start of the tree` or `1. e4 e5 2. Nf3`), the node record (`3 games · 2W 1D 0L · 83% score`), `back` and `start` buttons, and one clickable row per next move with its score and game count (`Nc6  100%  2 games`). A branch with two or more games is green at 60% or more and red at 40% or less; clicking a row walks the tree and `end of line` marks a leaf. With no lines the card says `no lines yet` and `no opening lines yet`.
- **Opening line read**: `reportLine(value)` keeps the first sixteen SAN moves, trims spaces and stops at the first bad item. `gameReport` stores `line`, `gameReport` gets it from `openingPrefix(snapshot, 16)`, and `readReport` / `readReportHistory` keep a valid line from storage while an older report stays null.
- **Opening tree read**: `reportOpeningTree(list, path)` builds the tree from the stored lines: games, wins, draws, losses and score per node (a draw is half a point), children sorted by games then move name, and a missing or non-string step stops at the last valid node.
- **Mistake squares card in Stats**: right after Mates, it shows where your flagged moves land: `N moves · M squares`, the top square (`e4 · 6 moves`), a small 8x8 heat board with the count on every hot square (three heat levels) and the top four squares with count and cost (`e4  6 moves  -710 cp`). With no flagged square the card says `from your reviews` and `no flagged moves yet`.
- **Mistake squares read**: `reportMistakeSquares(list)` counts the flagged moves of the reviewed games by destination square from the stored UCI move, with the total centipawns lost per square, sorted by moves, then loss, then square name.
- **Docs**: `docs/research/round-1.151.0.md` records the sources; `docs/research.md` adds the round section and the new test count (103 files, 769 tests); `docs/PANEL.md`, `README.md` and `docs/VERIFY.md` describe both cards. All renders in `docs/renders/` and both 360 px screenshots in `docs/screenshots/` are refreshed; four new renders `tree-1440x900.png`, `tree-1920x1080.png`, `squares-1440x900.png` and `squares-1920x1080.png` show the cards.
- **Tests**: new `tests/unit/round151.test.js` (6 checks) and a new headless Chrome check in `tests/live/run.js`; full `npm test` 772/772 pass and `npm run test:browser` 74/74 pass.

## 1.150.0 - 2026-12-23

- **Endgames card in Stats**: right after Castling, it reads the endgame type stored on each review (queen, rook, bishop, knight or pawn, from the first endgame FEN or the final FEN): `N reviewed`, `X% score` and one row per type with games and score, like `2 · 75%`. The best type with two or more games is green and the worst is red; a type with one game has no color. With no endgame data the card says `reviewed games` and `–`.
- **Endgame read**: `endgameTypeFromFen(fen)` reads the endgame type when there are ten men or fewer and the biggest piece is a queen, rook, bishop, knight or pawn; bare kings return an empty string. `gameReview` stores `endgame: { type }` from the first endgame entry with a valid FEN, or from the final FEN when the game ended in the endgame; `gameReport` passes `finalFen`, `readReview` keeps a valid endgame from storage, and `reportEndgames(list)` builds the card.
- **Punishing card in Stats**: right after Conversion, it counts the opponent blunders (100 cp or more) and what your next move did with them: `N reviewed`, `X% punished`, `Chances`, `Punished` (`2 of 4`) and `Gave back`. A next move losing 50 cp or less is punished; a blunder gives the win back. With no chances the card says `opponent blunders` and `–`.
- **Punishing read**: `gradedMoveEntry` stores `oppLoss` on your next move when the opponent just blundered; `gameReview` counts `punish: { chances, punished, gaveBack }`; `readReview` keeps valid counts (partial allowed, junk dropped); `reportPunish(list)` builds the card.
- **Mates card in Stats**: right after Mistake themes, it counts the stored reasons on your flagged moves (`misses mate`, `misses mate in N`, `allows mate in 1`): `N reviewed`, `N missed · M allowed`, `Missed`, `Allowed` and `Mate in 1`. With no mate reasons the card says `from your reviews` and `–`. `mateCounts(flagged)` and `reportMates(list)` build the card.
- **CSV**: `reviewCsv` appends `endgame`, `punish_chances`, `punish_punished`, `punish_gave_back`, `mates_missed` and `mates_allowed`.
- **Docs**: `docs/research/round-1.150.0.md` records the sources; `docs/research.md` adds the round section and the new test count (102 files, 763 tests); `docs/PANEL.md`, `README.md` and `docs/VERIFY.md` describe the three cards. All renders in `docs/renders/` and both 360 px screenshots in `docs/screenshots/` are refreshed; four new renders `endgames-1440x900.png`, `endgames-1920x1080.png`, `punishing-1440x900.png` and `mates-1440x900.png` show the cards.
- **Tests**: new `tests/unit/round150.test.js` (8 checks) and a new headless Chrome check in `tests/live/run.js`; full `npm test` 766/766 pass and `npm run test:browser` 73/73 pass.

## 1.149.0 - 2026-12-23

- **Period report card in Stats**: right after Form, it compares the last games with the period before them: `last 10 vs 10 before` (both halves shrink together when the archive is shorter), a verdict word (`better`, `worse`, `even` or `–`) colored good, bad or even, and one row per metric with both values and the change: `75% vs 0% · +75%` for Score, `80% vs 60% · +20%` for Accuracy, `50 cp vs 90 cp · -40 cp` for Loss / move, `0 vs 2 · -2` for Blunders / game and `1 vs 3 · -2` for Errors / game. A metric with no sample on either side reads `–`; with fewer than two games the card says `two periods` and `–`.
- **Period report read**: `reportPeriod(list, size = 10)` and `periodStats(rows)` compute games, wins, draws, losses, score, accuracy, loss per move, blunders per game and errors per game for both periods, the deltas and the verdict (score 5, accuracy 1, loss per move 5, blunders and errors 0.2 thresholds).
- **Castling card in Stats**: right after Phases, it reads the castling stored on each review from the move log (`O-O` or `O-O-O`): `N reviewed`, `X% castled`, `Castled` (`2 of 4`), `Score castled` (`75%`), `Score not castled` (`0%`), `Short / long` (`1 / 1`) and `Average move` (`move 6`). A game counts as not castled only after ten of your graded moves; a shorter game and an older review without the read stay out instead of reading as "did not castle".
- **Castling read**: `castleFromLog(entries, color)` reads our castling move from the move log; `gameReview` stores `castle` on the review, `gameReport` passes the colour, `readReview` keeps a valid castling read from storage, and `reportCastling(list)` counts castled and not castled games, short and long, the scores, the share and the average move number.
- **Docs**: `docs/research/round-1.149.0.md` records the sources; `docs/research.md` adds the round section and the new test count (101 files, 755 tests); `docs/ROUND85.md` is the round note; `docs/PANEL.md`, `README.md` and `docs/VERIFY.md` describe both cards. All renders in `docs/renders/` and both 360 px screenshots in `docs/screenshots/` are refreshed; three new renders `period-1440x900.png`, `period-1920x1080.png` and `castling-1440x900.png` show the cards.
- **Tests**: new `tests/unit/round149.test.js` (5 checks) and a new headless Chrome check in `tests/live/run.js`; full `npm test` 758/758 pass and `npm run test:browser` 72/72 pass.

## 1.148.0 - 2026-12-23

- **Blunder check card in Stats**: one flagged move from your reviewed games sits on a read-only 8x8 board (the played move of a flagged blunder, or the best move of any flagged row) and asks `safe or blunder?` before the answer shows. The card shows `N due · M scheduled`, the due count, the prompt (`safe or blunder? · 3. e4`), the message `pick safe or blunder` and the `safe` / `blunder` / `show answer` / `next` buttons. After a pick the answer squares turn green for a safe move or red for a blunder, the prompt reads `right! it is safe` / `right! it is a blunder` or `it is safe` / `it is a blunder`, and the message reads `solved · <reason>`, `wrong · <reason>` or `answer shown · <reason>`. A right answer advances 1, 3, 7, 14 and 30 days; a wrong pick or show answer resets it to due now; the schedule is saved per account. With no questions the card says `no questions yet`.
- **Question pool and schedule**: `reportSafePuzzles(list, limit)` builds blunder questions from flagged blunder rows and safe questions from any flagged row with a best move, half of each kind up to the cap, sorted by loss, newest game, earlier ply, move name, then a stable hash of the id (`safeQuestionOrder`). `reportSafeQueue` reuses the drill queue schedule and `readSafeState` / `saveSafeState` keep it under `:safe:<account>`.
- **Faster Stats repaints**: the Stats render keeps its report results in `statsMemo` keyed by the archive array and the filters, so a repaint on the same archive (engine progress, another tab) does not walk the archive or call the threat read's rules engine again; the drill queue takes the memoized ten-item study plan.
- **Docs**: `docs/research/round-1.148.0.md` records the sources; `docs/research.md` adds the round section and the new test count (100 files, 750 tests); `docs/ROUND84.md` is the round note; `docs/PANEL.md`, `README.md` and `docs/VERIFY.md` describe the Blunder check card. All renders in `docs/renders/` and both 360 px screenshots in `docs/screenshots/` are refreshed; two new renders `blundercheck-1440x900.png` and `blundercheck-1920x1080.png` show the card.
- **Tests**: new `tests/unit/round148.test.js` (6 checks) and a new headless Chrome check in `tests/live/run.js`; full `npm test` 753/753 pass and `npm run test:browser` 71/71 pass.

## 1.147.0 - 2026-12-23

- **Mistake themes card in Stats**: the flagged moves of your reviewed games are grouped by the plain reason stored on each row: `leaves a piece hanging`, `misses a win`, `misses a fork`, `misses a pin`, `misses mate`, `allows mate in 1` and `misses the promotion`. The card shows `N themes`, `N tagged · M errors` and one row per theme with the game count, the move count and the total centipawns lost, like `leaves a piece hanging  2 games  -270 cp`. A theme with a retry puzzle is a button: click it and the Retry card opens the costliest puzzle of that theme with the answer hidden and scrolls into view. A theme without a stored position is plain text. With no themes it says `no themes yet`.
- **Theme map**: `mistakeTheme(why)` maps a stored reason to one of seven named themes; any other text stays out. `reportMistakeThemes(list)` counts moves, games (two moves of the same theme in one game count one game), total loss and the costliest retry puzzle per theme; rows sort by count, then loss, then label.
- **Docs**: `docs/research/round-1.147.0.md` records the sources; `docs/research.md` adds the round section and the new test count (99 files, 744 tests); `docs/ROUND83.md` is the round note; `docs/PANEL.md`, `README.md` and `docs/VERIFY.md` describe the Mistake themes card. All renders in `docs/renders/` and both 360 px screenshots in `docs/screenshots/` are refreshed; two new renders `themes-1440x900.png` and `themes-1920x1080.png` show the card.
- **Tests**: new `tests/unit/round147.test.js` (4 checks) and a new headless Chrome check in `tests/live/run.js`; full `npm test` 747/747 pass and `npm run test:browser` 70/70 pass.

## 1.146.0 - 2026-12-23

- **Threat check card in Stats**: the position before your flagged move sits on the small 8x8 board (flipped for black) and asks `what does the opponent threaten?`. Click the opponent's attacker piece, then its target square (legal targets are marked with a dot), or press **no threat** when nothing is hanging. The answer squares turn green; a wrong move reads `not the threat · try again (1 wrong)` and a wrong `no threat` reads `there is a threat · try again (1 wrong)`. A solved capture reads `right! the rook on a8 threatens the rook on a1` and `solved · the rook on a1 is hanging`; a mate reads `right! the rook on e8 mates on e1` and `solved · mate in 1`; a quiet position reads `right! nothing is hanging`. Solving advances 1, 3, 7, 14 and 30 days, show answer resets it to due now and counts a lapse, and the schedule is saved per account. With no positions it says `no checks yet`.
- **Threat read**: `threatCheck(fen, side)` reads mate in one first, else the opponent's best capture on your side; a position where you are in check stays out of the drill.
- **Docs**: `docs/research/round-1.146.0.md` records the sources; `docs/research.md` adds the round section and the new test count (98 files, 740 tests); `docs/ROUND82.md` is the round note; `docs/PANEL.md`, `README.md` and `docs/VERIFY.md` describe the Threat check card. All renders in `docs/renders/` and both 360 px screenshots in `docs/screenshots/` are refreshed; two new renders `threatcheck-1440x900.png` and `threatcheck-1920x1080.png` show the card.
- **Tests**: new `tests/unit/round146.test.js` (4 checks) and a new headless Chrome check in `tests/live/run.js`; full `npm test` 743/743 pass and `npm run test:browser` 69/69 pass.

## 1.145.0 - 2026-12-23

- **Retry card in Stats**: your own flagged moves come back as puzzles. The position before the move sits on a small 8x8 board (black at the bottom for a black move), the answer stays hidden until you click a piece and a legal target square or press **show answer**. Then the best move squares turn green, the played move square turns red and the plain reason sits under the board. Solving advances the puzzle 1, 3, 7, 14 and 30 days; show answer resets it to due now and counts a lapse. The card shows `N due · M scheduled`, the prompt (`find a better move · 3… · blunder · -200 cp`), the message line (`not the best · try again (1 wrong)`, `solved · misses the pin on b5`, `answer shown · leaves the pawn on e3 hanging`) and `show answer` / `next`. With no puzzles it says `no puzzles yet`.
- **Game review**: flagged rows now keep the position, the move and the best move when the move log has them, and a flagged row with a position gets a small `retry` button that opens that puzzle in Stats. A row from an older game keeps its old shape and stays out of the puzzles.
- **Docs**: `docs/research/round-1.145.0.md` records the sources; `docs/research.md` adds the round section and the new test count (97 files, 736 tests); `docs/ROUND81.md` is the round note; `docs/PANEL.md`, `README.md` and `docs/VERIFY.md` describe the Retry card and the retry button. All renders in `docs/renders/` and both 360 px screenshots in `docs/screenshots/` are refreshed; two new renders `retry-1440x900.png` and `retry-1920x1080.png` show the card.
- **Tests**: new `tests/unit/round145.test.js` (6 checks) and a new headless Chrome check in `tests/live/run.js`; full `npm test` 739/739 pass and `npm run test:browser` 68/68 pass. The export PGN browser check now waits for the message instead of a fixed pause.

## 1.144.0 - 2026-12-23

- **Why the move was bad**: every flagged move in the Game review card gets a short plain line under it when there is a clear reason: `allows mate in 1`, `leaves the knight on f6 hanging`, `misses winning the knight on h3`, `misses the fork on d6`, `misses the pin on b5`, `leaves the bishop on c4 hanging`, `misses mate`, `misses mate in 3` or `misses the promotion`. `mistakeWhy(fen, uci, bestUci)` in `src/60-analysis.js` works out the reason; `gradedMoveEntry` in `src/95-play.js` keeps the position before the move (`fen`), the move (`uci`) and the best move (`bestUci`); `gameReview` in `src/20-utils.js` stores it as `why` on the flagged row only when it has one; `readReview` and `reportMistakeFeed` in `src/62-report.js` keep it; the Game review card shows it under the row (`.rfw` in `src/80-panel-css.js`) and the Mistakes to review hint appends it. A move with no clear reason gets no line.
- **Threat arrow**: when the Threats card finds a loose piece with a clear attacker, a dashed red arrow points from the attacker to that piece on the board. `threatCapture(fen, side)` in `src/60-analysis.js` returns the attacker square and the loose piece square; `statusThreats` in `src/93-status.js` keeps it as `capture`; `overlayThreatArrow` and the dashed shaft in `drawOverlayArrow` in `src/45-overlay.js` draw it. It stays when the arrows are off, follows the **Threat marks** switch in Tune -> Board and is part of the overlay signature (`|t:<from>><to>`).
- **Book moves**: the Session card has a **Book** row under Opening that lists the next moves the offline book knows from this position: `e4, d4, Nf3, c4` at the start, `a6, Nf6, d6, Nd4` after 1.e4 e5 2.Nf3 Nc6 3.Bb5, `out of book` past the book, `end of book` at a leaf and `–` when there is no move list. `openingBookNext(sanMoves, limit)` in `src/60-analysis.js` lists the moves; `statusBookMoves` in `src/93-status.js` formats the row; `statusView()` exposes `bookMoves`.
- **Docs**: `docs/research/round-1.144.0.md` records the sources (Reddit r/lichess puzzle-mode thread, chessdrive.io review of the chess.com app, chess.com forum on stopping blunders, trychessgoat safety check, Reddit r/chess and Lichess forum threads on the threat arrow, ChessBase Houdini threatened squares, A.C.A.S usage guide, Chess.com Game Review help); `docs/research.md` adds the round section and the new test count (96 files, 730 tests); `docs/ROUND80.md` is the round note; `docs/PANEL.md`, `README.md` and `docs/VERIFY.md` describe the why line, the threat arrow and the Book row. All renders in `docs/renders/` and both 360 px screenshots in `docs/screenshots/` are refreshed with `CHESS_SHOTS=1`; three new renders `threat-1440x900.png`, `book-1440x900.png` and `why-1440x900.png` show the dashed threat arrow, the Book row and the why line.
- **Tests**: new `tests/unit/round144.test.js` (7 checks: `openingBookNext`, `threatCapture`, the overlay threat arrow and its signature, `mistakeWhy`, the review storage and the mistake feed, the boot test with the Book row and the why line, and the source/bundle/CSS pieces) and a new headless Chrome check in `tests/live/run.js` (the loose snapshot draws the dashed threat arrow and the Book row reads `Nf3, f4, Nc3, Bc4`; the trap position draws the dashed arrow from g2 to h1 and reads `out of book`; the Ruy Lopez position reads `a6, Nf6, d6, Nd4`; the Info review card shows `leaves the knight on f6 hanging`; the Stats mistake feed hint carries the why line; and the 360 px check fits). Full `npm test` 733/733 pass; `npm run test:browser` 67/67 pass.

## 1.143.0 - 2026-12-23

- **Move badge on the board**: the last move gets a small badge in the top-left corner of its destination square when it was bad: `?!` in gold (`#ffd166`) for an inaccuracy, `?` in orange (`#ff9a5c`) for a mistake and `??` in red (`#ff6f6f`) for a blunder. It works for both sides: your own move takes the loss from the last move-log entry, the rival's takes the measured loss for this position (`lossRecordedFen === snap.fen`). A clean or good move gets no badge. `src/45-overlay.js` adds `OVERLAY_BADGE`, `overlayBadgeBox` and `drawOverlayBadge`; `paintBoardOverlay` takes the badge as a tenth argument and keeps it in the signature (`|b:<square>:<label>`). The badge is drawn last, stays inside the 8x8 board and stays when the arrows are off.
- **Move badge switch**: `Move badge` in the Tune Board card (`moveBadge`, on by default, saved with the rest of the settings). Turning it off clears the badge and keeps the arrows.
- **Chances line**: under the confidence line the Lines card shows the win, draw and loss split from the top line's WDL table, from white's side like the eval bar: `chances · white 62% · draw 28% · black 10%`. A line without a WDL table says `chances · no wdl from this engine`; before the first analysis it says `chances · waiting for the engine`. Simple and Advanced both show it. `statusView()` exposes `wdl`; `#paintWdl` in `src/82-panel.js` paints it; `.wdl` styles and paper overrides are in `src/80-panel-css.js`.
- **Book and recapture pacing**: `movePacing(snap, move, bestSan)` in `src/60-analysis.js` returns `isBook`, `leftBook` and `isRecapture`; `computeDelay` multiplies the window by 0.82 for a book move, 0.72 for a recapture and 1.12 for the first move out of the book; `scheduleAutoMove` in `src/94-auto.js` passes the flags.
- **Docs**: `docs/research/round-1.143.0.md` records the sources (SketchDanylo/board-studio Rate Moves and Clutch pacing, Louistuis/chess-analysis-extension WDL percentages, Chess.com Game Review help and move classification, Stockfish UCI docs for `UCI_ShowWDL`, A.C.A.S feedback, Reddit r/chess analysis board thread); `docs/research.md` adds the round section and the new test count (95 files, 723 tests); `docs/ROUND79.md` is the round note; `docs/PANEL.md`, `README.md` and `docs/VERIFY.md` describe the badge, the switch, the chances line and the pacing. All renders in `docs/renders/` and both 360 px screenshots in `docs/screenshots/` are refreshed with `CHESS_SHOTS=1`; two new renders `badge-1440x900.png` and `badge-1920x1080.png` show the badge, the chances line and the arrows together.
- **Tests**: new `tests/unit/round143.test.js` (8 checks: the badge map, the badge box, the pacing flags, the delay multipliers, the boot defaults with the badge, the chances line and the switch, the saved off switch, and the source/bundle/CSS pieces) and a new headless Chrome check in `tests/live/run.js` (the fixture board is rewritten to the position after 1.e4 e5 2.Nf3 Nc6 and the move list replays, the overlay draws 8 arrow elements, 3 score pills and one `??` badge on c6, the move line reads `develops the bishop to b5`, the confidence line reads `clear · +1.2 over the second line`, the chances line reads `chances · white 62% · draw 28% · black 10%`, the Move badge switch clears the badge and keeps the arrows, and Simple keeps the chances line at 328 px). Full `npm test` 726/726 pass; `npm run test:browser` 66/66 pass.

## 1.142.0 - 2026-12-23

- **Candidate arrows on the board**: the best move stays the solid green arrow and the reply stays thinner in red; the second and third engine lines are drawn under them, thinner in blue (`#63c8ff`) and gold (`#ffd166`). A repeated move or a line without a move is skipped. `src/45-overlay.js` adds `OVERLAY_CANDIDATE`, `overlayScoreText`, `overlayLabelBox` and `drawOverlayLabel`; the old call signature keeps the old behaviour and the old `data-sig` format.
- **Score pills**: each drawn arrow (best, second, third) gets a small pill with its score: one decimal in pawns (`+1.4`, `-0.8`, `0.0`) or the mate count (`+M3`, `-M2`). The pill sits beside the shaft, moves to the other side when it would overlap an earlier pill, and stays inside the 8x8 board. The reply arrow has no pill.
- **Two Tune switches**: `Candidate arrows` and `Arrow scores` in the Board card, both on by default and saved with the rest of the settings (`candidateArrows`, `arrowScores` in `src/10-config.js` and `src/20-utils.js`). Turning candidates off leaves the best arrow and the reply; turning scores off leaves the arrows and drops the pills.
- **Tactic words in the move line**: `explainBestMove` now reads what the moved piece attacks from its new square (`explainAttacks`, `explainTargets`): `forks the king and the rook`, `forks the queen and the rook`, `forks the two rooks`, `pins the knight to the king`, `saves the knight`, `defends the bishop on c4`, `wins the knight on h3`. A fork needs a safe forking piece (the opponent's best capture on the destination square must not win material); a capture only says "wins" when the captured piece is worth at least a knight and the material stays won after the best recapture; a quiet move stays quiet (`develops the knight to f3`).
- **Confidence line**: under the engine lines, `moveConfidence` reads the gap between the top two lines from the mover's side: `clear · +1.4 over the second line` from 1.0, `small edge · +0.5 over the second line` from 0.4, `close call · +0.1 over the second line` below 0.4, `forced mate in 3`, or `clear · avoids mate`. It sits in the Lines card, so Simple and Advanced both show it; with fewer than two lines it says `confidence · waiting for a second line`. CSS in `src/80-panel-css.js` (`.conf` and paper overrides); markup in `src/81-panel-html.js`; paint in `src/82-panel.js`.
- **Cheaper repaints**: the move line now runs a pin read, an exchange search and a hanging-piece read, so `statusView()` keeps the explanation by FEN, move and mate count in `statusMemo` instead of recomputing it on every engine info line.
- **Docs**: `docs/research/round-1.142.0.md` records the sources (Reddit r/Chesscom "Multiple suggestion arrows", Lichess forum multiple-lines threads, Louistuis/chess-analysis-extension, heloIJS/chess-see, Vladnoflip/live-chess-analyzer, IchNukeDichWeg/Mephisto, SketchDanylo/board-studio, Chess.com Stockfish 19 Arrow Overlay); `docs/research.md` adds the round section and the new test count (94 files, 715 tests); `docs/ROUND78.md` is the round note; `docs/PANEL.md` and `README.md` describe the new board arrows, switches and confidence line. All renders in `docs/renders/` and both 360 px screenshots in `docs/screenshots/` are refreshed with `CHESS_SHOTS=1`; two new renders `arrows-1440x900.png` and `arrows-1920x1080.png` show the candidate arrows, the pills, the tactic line and the confidence line.
- **Tests**: new `tests/unit/round142.test.js` (12 checks: the score pill text and placement, candidate arrows and labels, the two switches, duplicate/missing lines, mate pills, the tactic words, the confidence bands, the boot defaults and saved switches, the confidence line in the Lines card, and the source/bundle/CSS pieces) and a new headless Chrome check in `tests/live/run.js` (the fixture board reads as the fork position, the overlay draws 8 arrow elements and 3 pills with the right scores, the move line reads `forks the king and the rook`, the confidence line reads `clear · +1.2 over the second line`, both switches clear the right pieces, and Simple keeps the confidence line at 328 px). The resize drag check now uses a 1600x1880 viewport because the Tune card grew by two switches; the assertion is unchanged. Full `npm test` 718/718 pass; `npm run test:browser` 65/65 pass.

## 1.141.0 - 2026-12-22

- **Panel UI pass: a calmer scoresheet HUD**: one accent and one solid primary action (`Study this`); `afk on`, the active tab and the running state use the accent tint instead of a solid fill. A four-step surface ladder (canvas `#0b110e`, card `#131b16`, control `#1a241e`, inset `#080d0b`) with hairline borders and no shadow. The state pill is neutral with a coloured dot; the Stop button is calmer. The chips row is quiet: AUTO is amber when paused, AFK is accent tint when on, LEGIT is a quiet badge with a small green dot, and the clock sits in a small mono pill. At 440 px and below the state pill hides and the chips shrink; at 380 px and below they shrink again, so the row fits a 328 px panel. The verdict card has a 14 px white-on-black eval bar and a small spinner before the loading word; the Next study band shows a spinner while the saved games are read. All CSS is in `src/80-panel-css.js`; the markup and the render code are unchanged.
- **Simple / Advanced switch in the header**: the mode toggle moved out of the chips row into a mode bar under the header row. It is a small switch with a sliding knob, `view` and the current mode, plus a one-line hint that follows the mode (`eval · best move · lines` or `every card and setting`). Simple stays the default and keeps the move strip, the verdict card, the eval and best move hero and the Lines card with the copy buttons; Advanced shows all four tabs and every card and setting. The saved `panelMode` choice still comes back on reload, and switching back to Simple returns to Live. The chips row is now AUTO, AFK, LEGIT and the clock. Markup in `src/81-panel-html.js`; CSS in `src/80-panel-css.js`; the render code is unchanged.
- **Bottom dock**: the last two events sit on the inset surface with mono timestamps and a real token (the old rule read an undefined `--ink-dim`). The footer keeps the status on the left and `made by ezur` on the right, leaves 22 px for the resize handle, and wraps the warning (for example a tilt stop) to its own row only when it has text. Paper gets matching overrides and its tabs are no longer taller than the dark ones.
- **RGB speed fix**: the rgb block now animates `nt-rgb-hue` with `var(--nt-hue-period)`, so the `rgb: speed` button really sets 6 s, 3 s or 12 s. Before, a later rule hard-coded an 8 s cycle and the button did nothing.
- **Docs**: `docs/PANEL.md` describes the new look; `docs/research/round-1.141.0.md` records the sources (Raycast design system, UI Lingo, Mobbin dark mode, Dribbble chess analysis, Chess.com game review critique, Lichess analysis board); `docs/research.md` adds the round section and the new test count; `docs/ROUND77.md` is the round note. All renders in `docs/renders/` and both 360 px screenshots in `docs/screenshots/` are refreshed with `CHESS_SHOTS=1`.
- **Tests**: new `tests/unit/round141.test.js` (7 checks: the carbon surface ladder and contrast, the new HUD pieces in the source and the bundle, the RGB speed button and the CSS period, the footer wrap and the credit room, the paper overrides, the narrow-screen chips, the header mode toggle) and a new headless Chrome check in `tests/live/run.js` (the RGB speed sets 6 s, 3 s and 12 s in the computed animation and the chips row fits a 328 px panel). Full `npm test` 703/703 pass; `npm run test:browser` 64/64 pass.

## 1.140.0 - 2026-12-22

- **Threat rings on the board**: the Threats card now paints on the board itself. A red ring marks your loose piece, a gold ring marks the opponent's loose piece and a dashed blue ring marks your pinned piece. The rings use the same `hangingPieces` and `pinnedPieces` read as the card, so the two cannot disagree; a square that is already red does not get a second ring, and each ring has a dark halo so it reads on light and dark boards. The rings stay when the arrows are off. New `overlayRing`, `overlayMarks` and `drawOverlayRing` in `src/45-overlay.js`; `paintBoardOverlay` takes the threats and the marks switch; `refreshPanel()` in `src/93-status.js` passes them; new `Threat marks` switch in the Tune Board card (`threatMarks`, on by default) in `src/10-config.js` and `src/81-panel-html.js`.
- **Plan row in Live**: the Session card now names the move AUTO will really play and how long until it plays (`Nf3 · in 4s`). The arrow shows the engine's best move, but the chooser can pick another move inside the human band; the Plan row reads the armed move from `armAutoMove` (`state.armedMove`) and clears when the timer is cleared or a new game starts. The 2 s tick repaints while a plan is armed so the countdown moves.
- **Cheaper panel repaints**: `statusView()` runs on every engine info line, so the expensive reads are now kept by their input: the threat search by FEN and side, the opening book line by FEN and move list, the opening variety by its source object, the PGN archive summary by its raw text and the learned pace samples by their raw text. Engine progress still updates `state.analysis` on every line, but the panel repaints at most once per 150 ms and the final result repaints at once.
- **Docs**: `docs/PANEL.md` fixes the rail position (it sits under the chips, not on the left) and lists the new switch and row; `docs/research/round-1.140.0.md` records the sources (Chesshook, Chess.com Smart Assistant, Chess.com Highlighter, Lichess analysis aids, MDN `requestAnimationFrame`); `docs/research.md` adds the round section and the new test count; `docs/ROUND76.md` is the round note.
- **Tests**: new `tests/unit/round140.test.js` (7 checks: ring order and colours, rings on the board with arrows off, the threat cache and the switch, the Plan row, the archive cache, the progress paint window, the shipped bundle) and a new headless Chrome check in `tests/live/run.js`. Full `npm test` 699/699 pass; `npm run test:browser` 63/63 pass.

## 1.139.0 - 2026-12-22

- **Smaller source files, same script**: `src/80-panel.js` (4,535 lines) is now `80-panel-css.js`, `81-panel-html.js` and `82-panel.js`; `src/90-boot.js` (3,585 lines) is now nine fragments from `90-boot.js` to `98-boot.js`, one per job (account and state, update check, rematch and retry, status view, analysis and auto-move, play, scan and hotkeys, copy and PGN, boot wiring). `tools/build.js` joins them in order. The built userscript was byte-identical after the split (814,096 bytes, `node tools/build.js --check` passed before any other edit). Tests read the fragment list from `tests/unit/fragments.js` instead of repeating it.
- **Full auto-play cycle test**: `tests/unit/auto-cycle.test.js` boots the whole script and drives scan -> engine answer -> armed move -> swallowed click -> three retries -> give up -> next tick re-arms the same position. It fails if the old `autoMovedFen` hang comes back.
- **Limits and ban risk doc**: `docs/LIMITS.md` says in plain words what the engine can do (single-threaded Stockfish 19 Lite WASM NNUE, about 1.7 MB, no `SharedArrayBuffer` on chess.com, measured ~776 kN/s, needs WebAssembly and a pinned download) and what the account risk is (Chess.com Fair Play Policy, 126,000 accounts closed in November 2025, pacing hides nothing). README links it from "What it does not do".
- **Release badge fix**: `tools/release.js` now checks and rewrites the README `Download-vX.Y.Z` badge too, so it cannot drift from the version badge again (it was stuck at 1.136.0 while the script was 1.138.0).
- **Docs**: `src/README.md` lists the new fragments, `docs/VERIFY.md` steps no longer name an old version, `docs/research.md` records the split, the test and the limits page.
- **Tests**: full `npm test` 692/692 pass; `npm run test:browser` 62/62 pass in headless Chrome.

## 1.138.0 - 2026-12-22

- **Pin-aware Threats card**: the Threats card now reads pins and exchanges, not only the cheapest attacker. A pinned piece cannot defend or attack off its pin line, a king cannot take a defended piece, and the loss is the net material of the best capture sequence, so a second attacker or an x-ray defender counts. A new `Pinned` row names your pinned pieces (`knight e2 (to king)`), and a hanging piece that is pinned says `pinned to the king` (or the piece behind it) in its title. Pure helpers `threatPins`, `threatAttackers`, `threatExchange`, `pinnedPieces` and `threatPinSummary` in `src/60-analysis.js`; the `Pinned` row and titles in `src/80-panel.js`; `pins` in `statusView()` in `src/90-boot.js`.
- **Scout card in Live (Advanced)**: reads the rival's username from the player row (`.cc-user-username-component`, `.user-username-component`, compact tagline, `data-username` or `/member/` links) and the rival's public games from the Chess.com public API. It shows `Rival`, `Public games` (`6 · 4W 1D 1L · 75%`), `As white` (main first move with share and score), `As black` (main reply and what it answers), `Weak spot` (lowest score with two or more games under 50%) and `Head to head` against this account. A placeholder name or your own name is never used; no rival, a pending read and a failed read each say so in words. `readOpponentName` in `src/40-board.js`; `scoutFromGames`, `scoutText`, `readScout`, `saveScout` and `syncScout` in `src/55-pace.js`; state and scan trigger in `src/90-boot.js`; card and paint in `src/80-panel.js`.
- **Public API reads run one at a time**: every new archive request waits for the one before it, because the Chess.com PubAPI allows serial reads and may answer parallel ones with a 429. The scout is cached per account and rival for six hours and backs off for twenty minutes after a failed read; the previous month fills in when the current month has fewer than five games.
- **Docs**: README, `docs/PANEL.md`, `docs/research.md` and `docs/research/round-1.138.0.md` (Lichess PR #19037 and `boardAnalysis.ts`, Chess.com PubAPI help and Published-Data API, scouting tools, Chess.com username readers).
- **Tests**: `tests/unit/threats-pins.test.js` (7 checks: pinned defender, pinned attacker, absolute pin, relative pin, two attackers, defended king, junk and limits, painted row) and `tests/unit/scout.test.js` (7 checks: openings and score, weak spot, junk and FEN games, cache and backoff, in-flight dedupe, serial archive queue, board reader, painted card). `tests/live/run.js` adds `round 138: the Pinned row and the Scout card paint and fit` at 1920, 1440 and 390 px. Full `npm test` 690/690 pass; `npm run test:browser` 62/62 pass.

## 1.137.0 - 2026-12-22

- **Verified auto-update**: the Updates card checks the latest GitHub release and the tag manifest (`update.json`), downloads the release file from the tag, and checks the size, the SHA-256 in `update.json`, the GitHub release asset digest, `SHA256SUMS.txt` at the tag and the `@name` / `@version` header. Only a file that passes every check shows the pill and the install link (`newer · verified`). A bad hash, a bad digest, a bad sums line, a missing tag manifest or a failed download fails closed: the pill and the install link stay hidden and the card says `verify failed · ...`. The highest version with a real tag manifest wins, so a manifest that is ahead of the latest release is skipped. The short changelog falls back to the `CHANGELOG.md` section at the tag when the release API is rate limited, and a failed check keeps an already-verified newer version on the pill. Pure helpers `parseAssetDigest`, `releaseAssetDigest`, `parseSha256Sums`, `sha256Hex` and `verifyUpdateArtifact` in `src/20-utils.js`; tag manifest, tag sums, verified download, fail-closed check and cache in `src/90-boot.js`; pill and install link gating in `src/80-panel.js`; setup check in `src/62-report.js`. Tampermonkey still does the silent install from `@updateURL` / `@downloadURL`; turn on **Automatic installation** in Tampermonkey settings.
- **Fixes**: `statusView()` now passes `updateNotes` to the panel, so the short changelog line shows; a cached up-to-date answer restores the latest row instead of `not checked` for five minutes; the setup check names a failed update verification; `tools/build.js` writes `SHA256SUMS.txt` from the same bytes and `--check` verifies it; `tools/ship.js` verifies the tag and uploads all four release files.
- **From 1.136.0**: panel UI pass with a scoresheet HUD (state pill, white-on-black eval bar, sliding tab thumb, theme rows, bigger type). Details in the 1.136.0 entry below.
- **From 1.136.0 fixes**: unstick auto-play retries after three missed clicks, copy `moveLog` in `statusView`, drop stale probe lines.
- **CI**: the check job gets 30 minutes for the unit suite plus the c8 coverage pass.
- Research: `docs/research/round-1.137.0.md` reads the Tampermonkey header and changelog, GitHub release asset digests and the auto-update security design.
- Tests: `tests/unit/update.test.js` and `tests/unit/update-flow.test.js` (24 checks across both: digest shape, SHA256SUMS parsing, artifact verifier, and the full update flow against a fake network: good release, tampered file, wrong digest, wrong sums, manifest ahead of the release, rate-limited API, missing tag manifest, failed download and cache restore). Round 133 and 134 bundle checks now read the package version. Full `npm test` 676/676 pass.

## 1.136.0 - 2026-12-22

- **Panel UI pass: a scoresheet HUD** (Simple and Advanced). The header now has a state pill that says `playing`, `thinking`, `paused` or `offline` in one word, and the knight mark dot is bigger. The verdict card is a real evaluation bar: a white fill on a black track with a centre tick and `white` / `black` ends, the side name and the score in the header, and the plain sentence under it. The explain line hides when it repeats the verdict (the loading state no longer prints `waiting for the engine score` twice). The eval number bumps when the score changes. The four tabs are a segmented rail with a thumb that slides on `transform` using the existing `data-index`; Simple mode shows one full-width Live tab. The Theme card splits into a tools row (`light theme`, `rgb: speed`) over a row of seven swatches with a 2 px accent outline on the active one. Type is bigger (10-13.5 px, no 8 px labels), numbers use tabular figures, cards drop the accent spine, the AUTO chip shows a dot and turns amber when paused, and every control has a 2 px focus ring. The dark carbon palette keeps 4.5:1 for text and 3:1 for the eval bar; all motion stops under `prefers-reduced-motion`. CSS and markup in `src/80-panel.js`; state pill, explain dedupe and eval bump in `render()` and `#paintExplain()`.
- Research: `docs/research/round-1.136.0.md` reads the Vercel Web Interface Guidelines, Lichess and Chess.com analysis board notes, Chess Compass game review, dark mode contrast guides and dense dashboard type notes.
- Tests: `tests/unit/round136.test.js` (5 checks: dark palette contrast, new CSS pieces and no `transition: all`, state pill text for every state, duplicate explain line and eval bump, theme tools row and seven swatches with titles). Browser suite refreshed the renders in `docs/renders` and `docs/screenshots` at 1920, 1366, 1280, 1024 and 360 px.

## 1.135.0 - 2026-12-22

- **Full auto PGN with no folder pick** (Simple and Advanced): every finished game is now archived in the browser automatically (`chess-wraith-pgn-archive-v1:<account>`), with no click, no folder picker and no permission prompt. The archive keeps the newest 40 games or 600,000 characters, replaces an identical game instead of duplicating it, and names two games finished in the same minute `...-2.pgn`, `...-3.pgn` so neither overwrites the other. A PGN folder already granted with `export PGN` still receives the same file silently; with no folder the archive alone is the complete save, so auto-save never skips a finished game. `Auto-save PGN` stays on by default and an explicit off saves nothing. New **PGN archive** card in Info shows `N games · K KB` or `no games saved yet`, and `copy archive` copies all archived PGNs at once; the Moves line and the full auto line now read `PGN auto-save on · saved in browser`. Pure helpers `pgnArchiveKey`, `pgnArchiveSizeText`, `capPgnArchive`, `parsePgnArchive`, `addPgnArchive`, `uniquePgnName`, `pgnArchiveSummary` and `pgnArchiveText` in `src/65-afk.js`; `readPgnArchive`, `writePgnArchive`, `pgnArchiveNow`, `copyArchive` and the archive-first `autoSavePgn` in `src/90-boot.js`; card, paint and wiring in `src/80-panel.js`. Nothing leaves the browser.
- Research: `docs/research/round-1.135.0.md` compares A.C.A.S, ChessBot, chessbot.dev, Chess Assist, ChessSolve, Chess Analyzer, Chessify, ChessBase '27 and chess.com Game Review; none archives finished games locally with no setup.
- Tests: `tests/unit/round135.test.js` (5 checks: archive parsing, caps, dedupe and unique names; boot-level archive save, no-folder save, folder copy, same-minute naming, copy archive, switch off and engine-handshake notice; empty archive message; shipped panel, helpers and bundle at 1.135.0).

## 1.134.0 - 2026-12-21

- **Backup card in Info** (Simple and Advanced): `copy backup` puts every saved `chess-wraith-*` key (settings, history, reports, drills, pace, today, guard, openings) on the clipboard as one JSON object `chess-wraith-backup-v1` with the time and the account; `restore backup` reads a backup back from the clipboard (a prompt when the page denies the read), writes its keys and never deletes anything already stored, then says `restored N keys; reload the page to apply`. Foreign keys, the probe key and non-string values never cross in either direction, caps hold at 200 keys and 2,000,000 characters, and a rejected backup leaves storage untouched. The card line reads `6 keys · 412 KB` or `no saved data yet`. Pure helpers `backupPayload`, `backupOverview`, `backupText`, `parseBackup` and `applyBackup` in `src/20-utils.js`; card, paint and wiring in `src/80-panel.js`; `copyBackup`, `restoreBackup` and `backup` in `statusView()` in `src/90-boot.js`; the engine handshake keeps the backup confirmation in the footer like the other copy notices. Nothing leaves the browser.
- Tests: `tests/unit/round134.test.js` (7 checks: payload selection, overview text and sizes, parser validation and caps, restore semantics and blocked storage, shipped wiring, boot-level copy/restore/refusal with the engine handshake, built bundle).

## 1.133.0 - 2026-12-21

- RGB cycle speed: the Theme card has a second small button next to the light/dark switch, `rgb: normal`, that cycles the RGB skin hue speed normal (6 s) -> fast (3 s) -> slow (12 s) and stores the choice as `rgbSpeed` in settings. The panel writes `data-rgb-speed` and `--nt-hue-period`, and the rgb animation runs `nt-rgb-hue var(--nt-hue-period) linear infinite`; fixed themes do not move, and reduced motion still turns the RGB animation off. Pure helpers `rgbSpeedNext` and `rgbPeriod` in `src/20-utils.js`; wiring in `src/80-panel.js` (`setRgbSpeed`, button in the Theme card); default `rgbSpeed: 'normal'` in `src/10-config.js`.
- Tests: `tests/unit/round133.test.js` (5 checks: cycle order, junk clamping, CSS period and reduced motion, shipped wiring, built bundle).

## 1.132.0 - 2026-12-21

- **Copy confirmations stay readable when the engine is offline**: the 1 s retry tick used to overwrite the footer line (`PGN copied`, `stats json copied (3)`, `day copied`) with `retry 20s` before the user could read it. `copyConfirmed` now keeps a 4 s notice (`state.copyNotice` / `copyNoticeUntil`) that `engine.onError` keeps while the engine keeps retrying; when it expires the normal offline line returns.
- **Live harness back to 60/60**: the resize drag and the saved-size reload now run at a 1600x1680 viewport (the Tune card grew, so the `vh - 32` clamp at 1540 px left the drag only 3 px of room), and the round 72 stats-json check reads the confirmation instead of the retry text.
- **Round 61 PGN test no longer races CI**: it polls the clipboard after each click instead of waiting one `setTimeout(0)`, so a loaded runner cannot read the first game's `BlackElo` on the second click.
- `tests/unit/panel-round61.test.js` updated; 629 unit tests, 60/60 browser checks.

## 1.131.0 - 2026-12-21

- **Copy day button in the Tune Session card** (Simple and Advanced): the new `copy day` button under the today line puts the day's finished games on the clipboard as one plain line — `chess-wraith day 2026-12-21 · 3 games · 2W 1L 0D · 67% won`. With no finished game yet it copies nothing and the footer says `no finished games today to copy`; a stored date that is not a plain YYYY-MM-DD is dropped, and a scoreless day copies only the count. New pure helper `dayCopyText` in `src/65-afk.js`; `copyDay` in `src/90-boot.js` goes through the shared `copyConfirmed` path.
- `tests/unit/round131.test.js` covers the line wording, the empty and garbage cases and the button copying the live day.

## 1.130.0 - 2026-12-21

- **Average game length in the Session row** (Simple and Advanced): once a game has ended the Live Session row reads `3-1-0 · 75% · avg 4:01` — the session clock divided by the finished games, `avg 1h 05m` past an hour — instead of only the tally and win share. With no finished game or no clock yet the row stays as before, and a very short game reads `avg 0:01`, never `avg 0:00`. New pure helper `avgGameText` in `src/65-afk.js`; the title names the average per finished game.
- `tests/unit/round130.test.js` covers the division and the hour format, empty and garbage input, and the row with and without a clock.

## 1.129.0 - 2026-12-21

- **Next game countdown in the AFK line** (Simple and Advanced): while the next-game timer is armed the full auto line reads `full auto · next game in 12s · PGN auto-save on`, counting down in whole seconds on the two-second tick, instead of a static `next game now` / `next game retry N`. The line falls back to the plain ladder text when no timer is pending and never shows `0s`. New pure helper `nextInSeconds` in `src/65-afk.js`; `fullAutoView` reads `nextInMs`; `state.nextGameAt` in `src/90-boot.js` tracks the pending timer for the next-game wait, the retry ladder and the late-dialog look.
- `tests/unit/round129.test.js` covers the rounding and garbage waits, the line wording in every state and the boot/tick wiring.

## 1.128.0 - 2026-12-21

- **Today record in the Tune Session card** (Simple and Advanced): the session counter starts again on every reload and on every new run, so the card now also answers "how much did I play today?". One record per account keyed by the local date shows `today · 3 games · 2W 1L 0D · 67% won`, or `today · no finished games yet` before the first result. It rolls over by itself at midnight (`normalizeDay`), takes only real results (win, loss, draw) and is bumped once per scored game next to the session tally (`bumpToday` in the game-over scan). Stored as `chess-wraith-today-v1:<account>`; corrupt or blocked storage never throws.
- `tests/unit/round128.test.js` covers the day key and rollover, invalid results, the line wording, the card markup, the boot read and the panel paint.

## 1.127.0 - 2026-12-20

- **Full auto PGN**: every finished game is written to the PGN folder picked once with export PGN (use `%LOCALAPPDATA%\chess-wraith\pgn`), with no click, no picker and never the browser Downloads folder. `autoSavePgn()` runs on the game-over scan with the annotated game (`chess-wraith-<version>-<stamp>.pgn`); with no remembered folder, a lapsed permission or the switch off it does nothing and waits for the next game. The Moves card shows `auto-saved <file>`.
- **Full auto line in the AFK card** (Simple and Advanced): `fullAutoView()` reads the three gears of an unattended session in one line: auto play, the next-game ladder (`next game now` / `next game retry N`) and the PGN auto-save (`PGN auto-save on · export PGN picks the folder once`, `auto-saved <file>` or `PGN auto-save off`); after Stop it reads `full auto paused · press AUTO to resume`. The `Auto-save PGN` switch lives in the AFK card so Simple shows it too; it is on by default and an explicit off survives a reload.
- `tests/unit/round127.test.js` covers the status line, the silent write into a remembered folder handle, the lapsed permission, the switched-off case and the card markup.

## 1.126.0 - 2026-12-20

- **By-side rows now show strength**: `reportSideRows()` adds `acpl` (mean centipawns lost per move) and `accuracy` (mean review accuracy) for White and Black; the Stats side cards read `75% score · 4 games · 38 ACPL · 79.8% acc`. A side with no engine scores or no stored review keeps null and that part is left out instead of showing a perfect zero.
- **Engine mirror pin is back on the release**: `ENGINE_MIRROR` pointed at `v1.112.2`, so the canary job failed on the version check; it now points at `v1.126.0`, the same vendor files.
- `tests/unit/report.test.js` covers the side averages and the null cases.

## 1.125.0 - 2026-12-20

- **PGN export never writes to Downloads**: `exportPgn()` asks once for a PGN folder (pick `%LOCALAPPDATA%\chess-wraith\pgn`), stores the folder handle in IndexedDB (`chess-wraith-fs`) and writes every PGN straight there with `createWritable`; later exports are silent. When the browser has no folder picker or the picker is declined, the PGN goes to the clipboard and to local storage (`chess-wraith-pgn-last`), never to the browser download folder. The Blob `a.download` link is gone.
- `tests/unit/pgn-folder.test.js` checks the folder-picker path, the IndexedDB store and that no anchor download exists.
- The four old `chess-wraith-*.pgn` files left in Downloads were deleted.

## 1.124.0 - 2026-12-19

- **Mistakes to review card in Stats**: `reportMistakeFeed(list, limit)` gathers the marked errors of your own moves from the stored flagged lists of every reviewed game in the filter, newest game first and the costliest move of a game first. A rival blunder is not listed, a game with no stored colour has no side to attribute, and a review from before the flagged list existed contributes nothing. Each row shows the move, its opening, the label, the better move and the centipawns lost (`-150 cp`), and clicking a known opening filters Stats by it like the Worst games rows. `[data-el="mistakeFeed"]`, honest empty state `no marked mistakes yet`, six rows by default.
- **Time trouble row in the Game review card**: `[data-el="reviewTimeTrouble"]` reads the stored time-pressure buckets of the last game: `35% under 30 s · 1 err` (bad on a blunder, warn on an error, good when clean), `none under 30 s` when the game had timed moves but none that low, and `no clock` / `no timed moves` instead of an invented score. Like the Stats card it counts only moves the clock measured.
- `tests/unit/mistake-feed.test.js` adds 4 checks (own moves only and newest first, costliest-first with unknown colour left out, empty inputs and cap, panel row/card markup and the time-pressure buckets); the live harness asserts the review row text and class and drives the Mistakes card with a click filter, a calm empty state and a 360 px fit.

## 1.123.0 - 2026-12-19

- **Opening name move by move**: the bundled opening book now covers the common club lines (Vienna, Bishop's Opening, Four Knights, Alapin and Open Sicilian, Najdorf, Dragon, Sveshnikov, Rossolimo, Moscow, French Winawer/Classical/Advance/Exchange, Caro-Kann Advance/Exchange, Semi-Slav, London System, Trompowsky, Catalan, Grünfeld, Modern Benoni, Benko Gambit, Budapest Gambit, Nimzo-Indian Rubinstein/Classical, King's Indian Attack, Nimzo-Larsen, Bird's Opening and more; names checked against the ECO lists on 2026-12-19). New `openingTrack` / `openingTrackLabel` walk the played SAN list one ply at a time: the live Opening row says the line and on which ply the game left the book (`Ruy Lopez, Morphy Defense · left book at ply 8`), and every graded move in the Moves card carries the opening it belongs to while the game is in book (`openingAfterMove`, `.mop` span). Past the book a row keeps no stale name.
- **Rival accuracy and opening line in the Game review card**: `gameReview(log, { oppAccuracy, opening })` stores the rival's mean accuracy from the same lichess win-percent curve and the opening line the game followed; the card paints two new rows, `Accuracy · rival` (`[data-el="reviewAccuracyOpp"]`) and `Opening` (`[data-el="reviewOpening"]`). `readReview` keeps or refuses both like every other stored field; an older review without them reads as missing, never as zero.
- `tests/unit/opening-track.test.js` adds 7 checks (track per ply, verified book names, `openingAfterMove`, unknown/empty input, review fields and storage, panel rows and `.mop`, `gradedMoveEntry` in and out of book); the live harness asserts the rival accuracy row, the opening row and the per-move opening label.

## 1.122.0 - 2026-12-19

- **Evaluation graph in the Game review card**: a live SVG area chart of who is winning move by move (`evalCurvePoints`, `[data-el="evalChart"]`). Above the line White is ahead, below it Black; inaccuracies are orange dots, mistakes and blunders red. During a game it draws the graded log so far plus the engine read of the current position (tip ring animates in 180 ms, off with reduced motion); after the game it draws the curve stored with the review, so it survives a reload.
- **Graded moves keep both evals**: every measured move stores the eval before and after it (`beforeCp`, `afterCp`, White's centipawns, clamped to +/-1000), and `gameReview` saves the curve in the review (`readReview` drops junk rows, old reviews read as null).
- `tests/unit/eval-curve.test.js` adds 4 checks; the live harness asserts the chart, the error dot, the live tip, the stored curve and its values.

## 1.121.0 - 2026-12-19

- **Head-to-head by rating**: a new Records row (`reportRecords().bySide`, `[data-el="recSide"]`) splits the score by whether the opponent's saved rating was higher or lower than the account's: `vs hi 50% · lo 75%`. Both ratings must be on the game; equal or missing ratings stay out and a draw is half a point. A bucket with no games reads `–` (tooltip `vs hi 50% · lo –` style, never 0%). The JSON copy carries `records.bySide`.
- `tests/unit/time-records.test.js` adds 1 check (higher/lower buckets, draw half point, equal and missing ratings skipped, null score, JSON copy); the live harness asserts `vs hi 100% · lo –` and its tooltip; the Records card stays inside the panel at 1366, 1440 and 390.

## 1.120.0 - 2026-12-18

- **Marked errors in the game review card**: the review stores every inaccuracy, mistake and blunder from the graded move log (`flagged` in `gameReview`) and the card lists them under `data-el="reviewFlags"` as `4. Nf6 · mistake · -68 cp · best Nc6`. Good moves stay out, rows stay in order of play, the list is capped at 12, and a review stored before the list existed says so instead of claiming a clean game.
- **Export PGN**: the Moves card has `export PGN`, which saves the annotated game (NAG marks and centipawn comments) as `chess-wraith-1.120.0-<stamp>.pgn`; if the browser blocks the download, the PGN goes to the clipboard.
- **Update check**: the install link comes from the release asset (`releaseAssetUrl`, only github.com release URLs for this repo are accepted), the short changelog falls back to the CHANGELOG.md section of the announced version when the API is rate limited (`changelogNoteFor`), and a failed check keeps an already-known newer version on the pill instead of hiding it.
- `tests/unit/review-flags.test.js` adds 6 checks (update asset URL, changelog fallback, flagged list, cap, stored review, source contract); the live harness asserts the flagged row and the export button.

## 1.119.0 - 2026-12-18

- Win rate by side: a new Records row (`reportRecords().byColor`, `[data-el="recColor"]`) shows the win rate as white and as black in the current filter, e.g. `W 67% · B 100%`. Only games with a known color count; a side with no game reads `–`, never 0%. The percent is wins over games (draws are not wins), the same rule as the Time controls card.
- `tests/unit/time-records.test.js` adds 1 check (`win rate by side counts only games with a known color`); the live harness asserts the row at 1366 and the title counts; README and `update.json` follow 1.119.0.

## 1.118.0 - 2026-12-18

- Opening accuracy: every row in the Openings card now shows the mean review accuracy of the games played in that opening (`reportOpeningRows` returns `accuracy` and `accuracyGames`, shown as `· 75% acc`). Only games with a stored review accuracy count; a game without a review or an out-of-range value stays out, and the mean keeps one decimal. Same idea as the Accuracy column of Chess.com opening stats.
- `tests/unit/report.test.js` adds 1 check (`an opening row averages review accuracy and skips games without one`) and updates the opening table check for the two new fields; the live harness asserts the e4 and d4 rows in round 73 and renders `docs/renders/stats-opening-acc-{1920x1080,1440x900,390x844}.png`; README and `update.json` follow 1.118.0.

## 1.117.0 - 2026-12-18

- Biggest upset: a new Records row (`reportRecords().upset`, `[data-el="recUpset"]`) shows the win over the highest-rated opponent relative to the account's own rating as `+280 · 1480 vs 1200`. Both ratings must be saved on the report; a game with one rating, or a draw or loss, stays out. Ties keep the earlier win, and a rated win against a lower-rated rival keeps its negative gap. Same idea as the biggest-upset record in Chess.com history dashboards.
- `tests/unit/time-records.test.js` adds 1 check (the biggest upset picks the highest gap, keeps the earlier win on a tie, keeps negative gaps and skips unrated or non-win games); the live harness gives one fixture win ratings and asserts the row at 1366; README and `update.json` follow 1.117.0.

## 1.116.0 - 2026-12-18

- Simple and Advanced views: a `VIEW` chip in the header switches between them (`setMode`, `panelMode` in the settings, simple by default). Simple keeps the eval, the best move, the lines and the on/off chips; Advanced opens the Tune, Info and Stats tabs and every card (`.adv-card`). The choice is saved, a simple view never sits on a hidden tab, and the swap rises in 180 ms (opacity and translateY only, off under reduced motion).
- Update pill only when a newer release really exists: the header pill and its short changelog stay hidden when the build is up to date, the check failed or there is no answer yet; the Info card keeps the manual check and the state line.
- Worst weekday: a new stats row (`reportWorstWeekday`, `[data-el="statsWorstWeekday"]`) shows the local weekday with the lowest score in the current filter, e.g. `Tue 0% · 2 games`, using the same rows as the best weekday (ties go to the day with more games, then the earlier day; a game with no timestamp stays out).
- Human rhythm: `computeDelay` takes `prevDelayMs` and shortens the reply by 14% after a long think (more than 1.25 times the account baseline, or the window centre when there is no baseline); the play loop passes the previous delay from `state.delayHistory`. Independent draws had no carry-over and read as a metronome.
- `tests/unit/panel-mode.test.js` adds 4 checks (simple default, the chip saves and returns to live, a stored choice wins and junk falls back, the stylesheet hides the other tabs and cards); `tests/unit/report.test.js` adds 2 checks (`worst weekday is the lowest scoring day in the same filter`, `worst weekday stays empty with no dated games`) and `tests/unit/selection.test.js` adds 1 (`a long think carries over: the next move comes quicker`); the live harness clicks the chip, checks the update pill states and renders the stats rows and both modes at 1920, 1440 and 390 (`docs/renders/stats-rows-*.png`, `mode-simple-*.png`, `mode-advanced-*.png`); README and `update.json` follow 1.116.0.

## 1.115.0 - 2026-12-17

- Rated gap: a new stats row (`reportOppGap`, `[data-el="statsGap"]`) shows the average of opponent rating minus the account rating over the filtered games that stored both ratings, e.g. `+50 avg · 5 games`. A positive gap means a stronger field on average; the tooltip splits the games into stronger, even and weaker opponents. A game without both ratings stays out of the sum and the count.
- `tests/unit/report.test.js` adds 2 checks (`rated gap averages opponent rating minus own rating over rated games`, `rated gap stays empty with no rated games`); README and `update.json` follow 1.115.0.

## 1.114.0 - 2026-12-17

- Vs higher rated: a new stats row (`reportVsStronger`, `[data-el="statsStronger"]`) splits the filtered games by opponent rating on the page: games where the opponent's rating was above the account's give the `Vs higher rated` score, the reverse bucket is in the tooltip. Both ratings must be stored, equal ratings and games missing one stay out, and a draw is half a point.
- `tests/unit/report.test.js` adds 2 checks (`vs stronger splits the record by opponent rating and skips missing ratings`, `vs stronger stays empty with no rated games`); README and `update.json` follow 1.114.0.

## 1.113.0 - 2026-12-17

- Saves from lost: a new stats row (`reportWhenBehind`, `[data-el="statsBehind"]`) built from the engine's `peakCp`, the best score the account reached on its own turn. Games with `peakCp` at -200 cp or lower never got level: the row shows the score saved there (a draw is half a save). The title adds how many games from +200 cp or higher were held. Games the engine never scored stay out instead of being guessed.
- `tests/unit/report.test.js` adds 2 checks for the two buckets, the half points and an empty history; `README.md` and `update.json` follow 1.113.0.

## 1.112.2 - 2026-12-17

- The header update pill shows its label (`updates`, the newer version, or the short check) at every width; it only pulses when a newer release exists. The title keeps its room at 1920, and `docs/renders/stats-forecast-*.png` (1920, 1440, 390) are tracked.
- ui: show the update pill label in the header and add the drill forecast renders

## 1.112.1 - 2026-12-17

- Drill forecast: a drill marked done is counted in the day it is due (1d, 3d...) instead of today, and the queue rows and forecast repaint right after done or again.

## 1.112.0 - 2026-12-17

- Drill forecast: the stats panel shows when drill cards are due (today, tomorrow, this week) and which opening comes next, read from the spaced-review queue. 160 ms opacity and transform reveal, off under reduce-motion.
- Tests: new `tests/unit/drill-forecast.test.js`; live harness updated; renders refreshed.

## 1.111.0 - 2026-12-16

- chess 1.111.0: Drill queue card turns Study plan leaks into a per-account spaced review with done (1, 3, 7, 14, 30 days), again reset and opening filter

## 1.110.0 - 2026-12-16

- chess 1.110.0: time controls and records cards, time_class CSV and stats JSON

## 1.109.0 - 2026-12-16

- feat: Study plan card ranks next actions from the filtered games' own leaks; Clean games card tracks the blunder-free streak and best reviewed games; copy json exports the active Stats view as chess-wraith-stats JSON.
- Study rules need real samples (two games for an opening leak or repeated pattern, two errors for a weak phase, three timed moves under 30 s with an error); short archives get an honest empty state.

## 1.108.0 - 2026-12-16

- feat: Threats card for loose pieces in Live and Pieces card in Stats
- The Threats card reads the board grid for undefended pieces and pieces attacked by something cheaper, names the square and material at stake (`knight c3 (3)`) for both sides, and says `no board` when the grid cannot be read; the Pieces card adds up the piece rows stored with every review (old reviews have none and are skipped, never zero).

## 1.107.0 - 2026-12-16

- feat: Time trouble card in Stats splits graded moves under 30 s and under 15 s, with accuracy, errors and blunders; Worst games card ranks reviewed games by errors and accuracy and filters Stats by opening; copy reviews exports reviewed games as CSV with time-trouble columns.
- The review now stores a time-pressure breakdown per game (old reviews stay without one, never zero); a formula-like opening stays text in the CSV copy.

## 1.106.0 - 2026-12-16

- feat: Accuracy card in Stats with a CSV accuracy column and annotated PGN copy with marks

## 1.105.0 - 2026-12-16

- feat: opening leaks card and per-game opening tip

## 1.104.0 - 2026-12-16

- feat: Conversion card (won and blown winning leads with a saved peak lead) and Phases card (loss and errors by phase across reviewed games)

## 1.103.0 - 2026-12-16

- feat: post-game review card with error counts, accuracy, costliest pattern and last-eight error strip

## 1.102.0 - 2026-12-16

- feat: Moves card quality line with the worst move, and a Blunders row in Stats (count saved with the report and exported as a CSV column)

## 1.101.100 - 2026-12-16

- feat: clock reserve guard, live clock card and auto-next only — rematch switch removed

## 1.101.99 - 2026-12-16

- feat: Rivals card in Stats (opponent rating in the archive, CSV and PGN) and a Session card in Tune (rematch first, tilt guard, game cap)

## 1.101.98 - 2026-12-16

- test: live browser checks follow the auto-next ladder (new game button, no rematch)
- feat: auto next instead of auto rematch — the button ladder asks for a new game, preferRematch opt-in

## 1.101.97 - 2026-12-15

- Blunder shield (on by default, switch in Tune): the chooser removes any non-book move that loses 25 cp or more before the weighted pick, so the human slack is spent only on near-equal moves. Weak-account level play keeps its deliberate misses. In the seeded chooser model, win rate goes from 68.7% to 86.4% and the blunder rate (>=25 cp) from 4.4% to 0.0% (model regression signal, not a rating claim; no real Chess.com game was played).
- The live winning-chances graph and the automatic next match/rematch ladder are covered by the existing real-browser checks; this round adds a real-switch check for the shield in Tune.
- Docs: docs/ROUND60.md; unit checks for the shield, its saved switch and the level-play exemption.

## 1.101.96 - 2026-12-15

- The Moves card shows accuracy for both sides: every measured move is priced with the lichess win% curve (eval before, eval after, drop mapped to 0-100) and averaged; a game with no measured pair shows a dash. The opponent's loss list and both accuracy lists reset with each new game.
- A plain line under the verdict says what the best arrow does in words: `advances the pawn to e4`, `develops the knight to f3`, `takes the bishop on b5`, `castles kingside`, `checkmate`, `promotes a pawn to a queen`, `forces mate in N`. It reads the same FEN and UCI the arrow uses and never explains a stale position.
- Reply arrow switch in Tune: the opponent's best answer (thinner, red) has its own toggle, saved like the other settings; off draws only our move.
- Live opening name: a small offline book matches the played SAN line and shows `Ruy Lopez · book` or `no longer in book` in the Session card; unknown lines say `unknown · out of book`.
- Browser fixtures, docs and renders refreshed; unit suite adds accuracy, move line, opening book and panel checks.

## 1.101.95 - 2026-12-15

- Endgame technique: with ten or fewer men on the board the second look runs three plies deeper (not two), accepts a gap up to 90 cp and a score up to +-5, with a 3.2 s budget cap that still stays under 9% of the clock. A capture or check as the best move widens the window to 80 cp. The visible pause still comes from the person's delay.
- A resignation, an abandonment or a timeout dialog now names a verdict and is scored: `opponentx resigned` is a win, `tester abandoned` a loss, `White resigned` works on a finished page without an account. Those games used to stay unscored while the rematch moved on.
- A hidden tab with pause on hidden re-arms its held move at once when the tab becomes visible again, instead of waiting for the two second tick.
- Browser checks cover two full games back to back through the real dialog, resignation/abandon/timeout scoring, a five second clock that caps the pause and skips the second look, a hidden tab holding and resuming a move, and the three-ply endgame look.

## 1.101.94 - 2026-12-15

- A close position gets a second, deeper look: when the top two lines are within 45 cp and the clock has at least 20 s, the engine searches two plies deeper with a longer budget (bounded to 9% of the clock), and the deeper move is the one played. The visible pause still comes from the person's delay.
- A clear edge is converted more carefully: from +85 cp the chooser plays the best move instead of spending the full human slack, so a winning position is not thrown back. The model winrate in tools/winrate.js goes from 59.5% to 69.8% and the blunder rate from 5.4% to 4.3% of moves.
- Browser checks cover a full auto move through the real pointer path, the deeper second search, and a promotion through the chooser.

## 1.101.93 - 2026-12-15

- Add a **Moves** card to Live: every move of the current game that landed, newest first, with its SAN, the centipawns it cost and a lowercase quality chip (clean, good, inaccuracy, mistake, blunder). A decided position is never priced, so those rows read `unrated`. A new game starts from an empty list.
- Export `Chess.formatMoveSan` on the rules module so the log names moves the way the board does.
- Unit and browser checks cover the card, the quality scale, the row motion and its reduce-motion cut.

## 1.101.92 - 2026-12-15

- RGB skin now animates for real: one registered `--nt-hue` number drives the accent, a 1 px frame and the title in an 8 second cycle. Reduced motion freezes the hue.
- Alt+1..7 picks a skin directly by its place in the Tune theme row; Alt+Shift+T still cycles.
- Panel is 400 px wide again: the flat refresh rule was overriding it to 360 px and clipping the header title to "chess wra…".

## 1.101.91 - 2026-12-15

- Tilt guard: stop the session after a losing streak (stopAfterLosses, default 3; 0 disables it), with the reason in the panel and the stop kept across reloads.
- Rematch retry delay is a setting now (rematchRetryMs, default 12 s): a declined rematch moves to the next button the site offers.
- Browser checks for the whole rematch loop: press, declined rematch to New 5 min, a dialog with no button that arms the retry, and the tilt stop.

## 1.101.90 - 2026-12-15

- Play the best move in a decided position: the chooser no longer spends its human slack when the score is clear, and the engine searches deeper (18 plies, 1.2 s).
- Add the winning-chances graph to Live: one point per scored position, an animated dot and reduce-motion support.
- Wider panel and larger type: 400 px, 13 px base, roomier cards and rows.
- Add tools/winrate.js: the chooser's model winrate went from 3.8% to 56.8% with the conversion rule.

## 1.101.89 - 2026-12-14

- Write the documentation captures only when asked
- Refresh the test census in the research notes
- Add a visible install action and pinned release notes to the Updates card

## 1.101.88 - 2026-12-14

- Add the level check card to Stats

## 1.101.87 - 2026-12-14

- Add a **Sessions** card to Stats: games split at 30 minute gaps, the last six session scores, the last score and the best session.
- Add a **Sessions** row to **Check my setup** with the same count and last score.
- Keep the card flat: six bars, one accent colour, a dash for an empty slot and no new request or storage write.

## 1.101.86 - 2026-12-14

- Add a five-game block score to Stats

## 1.101.85 - 2026-12-14

- Add a position verdict and paper word tabs

## 1.101.84 - 2026-12-14

- Add a **Next study** band to Stats. It names the opening with the highest loss per move that has at least two games, with its score and sample. One click filters the form chart, the rating path and the record to that opening; **clear filter** returns to all games.
- Add a setup summary to **Check my setup**. The line counts ready, warning and blocked rows, and each row value uses the same green, amber or red state.
- Refresh the panel for 360 px: the study action wraps to a full-width row, the opening sample drops under its name, and the footer keeps its label on one line.
- Show the update check as a loading spinner, an amber newer release or a red failure.
- Cache the study target by the saved archive, so the two-second paint does not regroup the openings.
- Add tests for the next study target, the setup summary, the 360 px band and the doctor action.

## 1.101.83 - 2026-12-13

- Read the GitHub release `tag_name` from parsed JSON, never from a text scan, so a release note that quotes an old `@version` cannot hide a new release.
- Read the update proof from raw `update.json` first, with jsDelivr as the fallback; the CDN alias can serve the previous tag for twelve hours.
- Add a Length card to Stats: score in games under 20, 20–39 and 40+ full moves.
- Show the engine state and the last update time in Check my setup, and reuse the rating path when the pace line is painted.

## 1.101.82 - 2026-12-13

- Show the build version in the header, beside the engine, so the panel always names the running build. The flat cards, rail, update pill and `made by ezur` credit stay as they are.

## 1.101.81 - 2026-12-13

- Add a Spread card with six loss bands, the median and the middle half of the saved games.
- Put the score, the loss per move and the game count on one flat summary strip.
- Filter the saved games once per paint and keep unchanged sections in place: the test render fell from 19.7 ms to 14.3 ms.
- Announce the setup check rows with `aria-expanded` on the button.
- Add `docs/RESEARCH-R52.md` with the three sources for this round.

## 1.101.80 - 2026-12-13

- Add a rating pace line from the newest rated games, with the next 25 point mark and a three game floor.
- Split Stats into Form, Rating and Openings cards so the chart, line and table read in order.
- Make each opening row a filter button for the form chart, record and rating path.
- Show a point per rated game and announce the rating range in the chart label.
- Keep the taller Stats view scrollable inside the fixed panel.
- Announce the setup check rows to screen readers.

## 1.101.79 - 2026-12-13

- Draw the saved rating path in Stats: start, peak, current and change. Games without a rating are skipped.

## 1.101.78 — 2026-12-13

- Draw a flat score-by-time-window chart in Stats, with the best four-hour window and its sample size.
- Fix the stale test count in the repository research notes.

## 1.101.77 — 2026-12-13

- Add a read-only setup check in the Info view. It shows the build, board, account, missing data and last error.
- Add the best local hour in Stats, with its score and sample size.

## 1.101.76 - 2026-12-12

- Show the score after a loss, with its sample size.

## 1.101.75 - 2026-12-12

- Show the best weekday in the Stats view.
- The release workflow no longer creates a release as a bot.

## 1.101.74 - 2026-12-12

- Record the 1.101.73 asset hashes

## 1.101.73 - 2026-12-12

- Update the userscript manifest
- Show the current and best win streak

## 1.101.72 - 2026-12-12

- Show the best opening for each colour

## 1.101.71 - 2026-12-12

- The Stats view shows the record and score for White and Black. A draw counts
  as half a point, the same rule as the opening table.
- Add `docs/releasing.md`. It explains why a workflow release shows a bot and
  how to publish as `ezurinho` with the GitHub CLI.


## 1.101.70 - 2026-12-12

- Show the average move time and the clock in stats
- Announce the opening sort in the panel

## 1.101.69 - 2026-12-12

- Show the opening score by result

## 1.101.68 - 2026-12-12

- let the release prepare write the changelog entry
- Refresh the update manifest for the opening leaks
- Order opening leaks by loss per move

## 1.101.67 - 2026-12-12

- Label the last move from its centipawn loss

## 1.101.66 - 2026-12-11

- Filter the post-game ACPL trend by side and opening, and test the panel on a Chess.com DOM fixture.
- Show the recent ACPL trend in the post-game panel and test the render.

## 1.101.58 - 2026-12-11

- Ignore a PGN clock with 60 or more seconds instead of inventing think time

## 1.101.57 - 2026-12-11

- Reject malformed clock text and make release retries safe

## 1.101.56 - 2026-12-11

- Reject a clock field with 60 or more seconds instead of inventing time

## 1.101.55 - 2026-12-11

- Keep the move history when another widget on the page carries `data-ply`

## 1.101.54 - 2026-12-11

- Keep the panel and its cards flat

## 1.101.53 - 2026-12-11

- Ship the userscript without a launcher
- Show the build credit in the panel

## 1.101.52 - 2026-12-11

- Drop stale castling rights when the board returns unseen
- Stop a saved game from inventing castling rights
- Fail a hung browser check with its name
- Open the browser in the gate
- Show no score as a dash, not 0.0
- Keep a Win-Draw-Loss line without a score
- Keep a UCI line that ends in a bare pv
- Use the existing colour helper in the guard
- Refuse a board that holds an impossible position
- Show all 20 games in the loss chart
- Refresh the panel with flat surfaces and a real loss chart

## 1.101.51 - 2026-12-09

- Keep the delay range valid when one bound moves
- Translate the remaining Spanish comments
- Match the screenshot sample to the board
- Refresh the panel screenshots for the flat UI
- Flatten the panel and keep the chosen corner through a resize
- Drop the test-count check for the removed agent file
- Wait for the detached launcher report
- Create the status folder before the launcher runs
- Name the repository in the source-free lookup
- Run the release check without a checkout
- Count completed games, not the current game number
- Run the published launcher in an empty folder
- Say no limit when the session has no time cap
- Check the README against the launcher help

## 1.101.50 - 2026-12-09

- Report a failed URL handler
- Give the launcher test its embedded asset
- Run the launcher test in the check job
- Create the status folder before writing the report
- Prove Cancel starts no browser

## 1.101.49 - 2026-12-09

- The launcher asks before it opens the install page; Cancel leaves the
  userscript installed and opens nothing.

## 1.101.48 - 2026-12-09

- Show the rating check age in hours and days

## 1.101.47 - 2026-12-09

- Say one move in the copied report
- Show zero games in a fresh session
- Update the test counts for the extra launcher check
- Build the launcher copy instead of committing it
- Commit the launcher copy the build check reads
- Refresh the launcher's userscript copy on build
- test: check the README contract against the panel and releases

## 1.101.46 - 2026-12-09

- A fresh session shows `Games 0`, not `Games 1`: the row no longer turns a
  real zero into its fallback value.

## 1.101.45 - 2026-12-09

- Build the launcher copy during packaging instead of committing it.

## 1.101.44 - 2026-12-09

- Rebuild the launcher's embedded copy on every build; a stale copy now fails the build check.

## 1.101.43 - 2026-12-08

- Fail the first move in under a second when the engine is already offline, instead of waiting nine seconds for a ready signal that cannot arrive.

## 1.101.42 - 2026-12-08

- Remove the duplicate offline state from the panel.

## 1.101.41 - 2026-12-08

- Keep one loss-per-move row in the report.
- Put the engine retry state on one line and keep the full error in its tooltip.

## 1.101.40 - 2026-12-08

- Show the pace summary in whole seconds.
- Keep the self-audit contract on whole seconds.


## 1.101.39 - 2026-12-06

- Time out a stalled engine download
- Call the limits section what it is
- Fix two README typos

## 1.101.38 - 2026-12-06

- Bound a stored game delay to a livable range

## 1.101.37 - 2026-12-06

- Keep a blank or boolean delay pair out of the rematch timer
- Export a formula-looking result as text
- Keep a malformed rematch delay finite

## 1.101.36 - 2026-12-06

- Keep a FEN tag in a comment and a semicolon comment out of the PGN

## 1.101.35 - 2026-12-06

- Read the FEN fallback from the movetext, not the raw PGN

## 1.101.34 - 2026-12-06

- Read PGN moves with one tokenizer, in every spelling

## 1.101.33 - 2026-12-06

- Drop a boolean or a list before averaging loss samples
- Leave a blank saved corner out of the panel position
- Count a zero castle and drop an e.p. note when keying openings

## 1.101.32 - 2026-12-06

- Handle dependency updates by hand
- Read stored report history with the report's own numeric rule
- Key an opening from the FEN header, not only the movetext

## 1.101.31 - 2026-12-06

- Write the report with the rule it is read with

## 1.101.30 - 2026-12-06

- Read every numeric report field with one rule

## 1.101.29 - 2026-12-06

- Do not guess a move, do not read a blank as a perfect game
- Make the hygiene check read code, not comments
- Pin the linter and check the hygiene rules
- Let actionlint read the workflows too
- Read each action reference once
- Bound every job and stop leaving the token in the checkout

## 1.101.28 - 2026-12-06

- Read `0.3]}` as an eval, not as a move number

## 1.101.27 - 2026-12-06

- Retry a tag lookup once before failing
- Ignore a second clock printed for the same move

## 1.101.26 - 2026-12-06

- Keep the other side out of the pace
- Fail the pin gate when a tag cannot be verified

## 1.101.25 - 2026-12-06

- Read the pace from the clocks a PGN actually prints
- Check the label against the commit it names
- Drop the unused import from the label check
- Run the label check from the pin job
- Check that a pinned action carries one release label
- Move eslint to 10
- build(deps): bump the actions group with 2 updates (#7)
- Reject missing local actions in the pin gate
- Validate the pin policy with fixtures
- Require full-SHA action references
- Pin every action and check the pins
- Serialize the coverage run too
- Run unit tests one file at a time
- Run every unit test through npm test
- Cover the keep-alive and result guards
- Document the panel views and controls
- Say what the loader keeps and where the gate stops
- Keep each harness on its own fakes
- Load every test through one fragment loader
- Measure the coverage the suite actually loads
- Remove the humanizer copy nothing calls
- Prove the draw's weighting and the lost-mate rule
- Update the test counts the docs claim
- Test the near-equal draw and the delay model
- Allow only a dependency bot to open a pull request
- Audit the history the page shows, not a proposal branch
- Give the resize test room in a small window
- Scan the branch, not someone's proposal branches
- Pin the release gates to CI's gates
- Audit the dependencies on the release path
- Audit the shipped dependencies in CI
- Run the release gates before publishing
- Measure the published userscript, not only the fragments
- Refuse a dirty release tree

## 1.101.24 - 2026-12-05

- Maintenance release.

## 1.101.23 - 2026-12-05

- Maintenance release.

## 1.101.22 - 2026-12-04

- Ask one page helper for the seeded panel size

## 1.101.21 - 2026-12-04

- Maintenance release.

## 1.101.20 - 2026-12-04

- Maintenance release.

## 1.101.19 - 2026-12-04

- Maintenance release.

## 1.101.18 - 2026-12-04

- Maintenance release.

## 1.101.17 - 2026-12-04

- Maintenance release.

## 1.101.16 - 2026-12-04

- Maintenance release.

## 1.101.15 - 2026-12-04

- Maintenance release.

## 1.101.14 - 2026-12-03

- Show opening variety and guard authorship
- Score the finished game by colour
- Test startup and clean up after a signal
- Harden the CDP bench and cover startup
- Check the panel in a real Chrome, not only in jsdom
- Pass the dispatched version into the skip-mode test
- Close the pin on both sides: a changed script publishes again
- Pin skip mode in a test: prepare leaves the notes untouched
- Do not rewrite the notes when there is nothing new: skip returns before touching the changelog and notes that releaseBullets left at Maintenance release

## 1.101.13 - 2026-12-03

No verdict without an account.

- `parseGameResult` scored a signed-out tab as a loss: `currentAccount()` says
  `anonymous` when nobody is signed in, and a guest is not a player in the game
  either. A named winner that is not the account only means we lost when we know
  we were in that game, so no account (or the board's colour) now reads `null`,
  the same verdict an empty name already gave.
- The comments a refactor left above the wrong functions are back on the
  functions they describe (`tabLeaseDecision`, `versionNewer`, `searchBudgetMs`
  and `resumeSession`), and the phase comment says piece count, which is what
  the code counts.
- Three assertions keep a signed-out tab and a guest at `null`, and the engine
  tests keep one request shape; the full check passes (264 tests).
- Leave one request shape in the engine tests, without the ruleRequest alias.
- Share one request shape in the engine tests, with each case naming only what changes.

## 1.101.12 - 2026-12-02

One owner for the running search.

- `#finish`, `#settleSearch` and every other transition now resolve the running
  slot through one `#resolveSearch(lines)`, so a finished move and a dropped
  search cannot drift apart in what they clear or who they settle.
- No behavior change: 26 engine tests and the full check pass.

## 1.101.11 - 2026-12-02

A replacement boot is shared.

- `#recover` and the NNUE crash fallback started a boot without registering it
  on `booted`, so a search arriving during the recovery started a second boot:
  the recovery worker was terminated and the engine was downloaded twice. Both
  now go through `boot()`, and the search joins the recovery.
- One test drives a crash and a search during the recovery; it spawned three
  workers before the fix and two after. 262 tests.

## 1.101.10 - 2026-12-02

A queued search always settles.

- The engine keeps one search running and one queued. The queued promise was
  dropped without settling when a third search displaced it, when Stop cancelled
  it, when the page destroyed the engine, or when a worker crash lost it. The
  caller awaiting it (the Scan button, the play probe) waited forever, and the
  panel stayed on `thinking` because the `.then` never ran. The queue now lives
  on the engine, a displaced or cancelled search resolves empty like a stopped
  one, and `destroy` settles the running search too.
- Four tests drive the fake worker through a displaced, a stopped, a destroyed
  and a crashed search. 261 tests.

## 1.101.9 - 2026-12-02

The copy helper takes one object, not four answers.

- `copyConfirmed(text, label, done, empty)` took four positional strings, two
  of them optional, so a caller could pass the empty guard where the success
  message belonged. It now takes `{ label, done, empty }`, one named object per
  button. Every message is unchanged, and the empty-history and "copy blocked"
  branches still read the same.

## 1.101.8 - 2026-12-02

One helper copies, one place warns.

- `copyReport`, `copyStats` and `copyFen` each repeated the same
  clipboard-then-message pattern. One `copyConfirmed(text, label, done, empty)`
  now owns it, so the empty-history guard and the "copy blocked" warning
  cannot drift between the three buttons. The messages are unchanged.


## 1.101.7 - 2026-12-01

The debug board answers like the copy button.

- `ChessWraith.board()` returned the placement-only FEN while the copy button
  copied the tracker's full FEN. When the placement matches, the debug view now
  reports the same FEN the button copies.
- The attribution test scans every tracked text file and every commit message
  for another tool's credit; a foreign trailer fails it. 257 tests.

## 1.101.6 - 2026-12-01

A guessed turn is named.

- When the side to move is only assumed, the copy confirms "FEN copied (turn
  assumed)" instead of implying the FEN is certain, matching the panel's "turn
  not readable; not playing". 256 tests.

## 1.101.5 - 2026-12-01

The FEN claim matches what is copied.

- The button copies the position's FEN as the panel knows it: a move list gives
  the full FEN with castling and en passant, a bare board gives placement and
  side to move. The tooltip and the README now say so. 256 tests.

## 1.101.4 - 2026-12-01

The position is one copy away.

- The Lines card has a **copy FEN** button: the position on the board as FEN,
  ready for another engine or a Lichess analysis board.
- An empty board answers "no position to copy yet", and a late engine handshake
  keeps the confirmation instead of clearing it. 256 tests.

## 1.101.3 - 2026-12-01

The Stats export explains itself.

- The copy button now has a tooltip: "Copy the last 20 games as CSV".
- The button test covers the engine-ready, blocked-clipboard and empty-history
  branches as well as the successful copy. 255 tests.

## 1.101.2 - 2026-12-01

The copy confirmation stays put.

- The engine handshake can settle just after the button press, and its ready
  handler wiped the confirmation before it could be read. The copy messages are
  now preserved, including the blocked-copy instructions.
- The message says `1 game`, not `1 games`.
- The Stats button test now drives the real clipboard and the panel click path,
  so the wipe is covered rather than only the handler wiring. 255 tests.

## 1.101.1 - 2026-12-01

Every stored game survives the export.

- `reportCsv` now carries `opp_perf` as well, so the rival's performance rating is in
  the spreadsheet exactly as it is on the card.
- A corrupt or out-of-range timestamp no longer makes the whole copy reject: the row
  keeps its game and leaves only the `at` cell empty.
- The Stats button now has a repository test for its handler wiring, alongside the pure
  CSV test. 255 tests.

## 1.101.0 - 2026-12-01

The Stats card gained a copy button for the last twenty games.

- One row per game: timestamp, result, moves, both centipawn-loss averages, both
  performance ratings, account rating, rating delta and sample count.
- Fields the report could not measure stay empty instead of pretending to be
  zero, and commas or quotes in a field are escaped for the spreadsheet.
- The CSV builder is pure and tested separately from the clipboard path.

## 1.100.3 - 2026-12-01

One more way for the dialog to leave without the game.

- The post-press wait still had the old ending: if the page closed the game-over
  dialog before the next game started, it marked the rematch as tried and
  returned, and a page without the dialog never reaches the game-over branch,
  so no retry was armed. That branch now schedules a ladder rung like every
  other failure and keeps polling for the dialog. It still never clicks outside
  the dialog.
- The duplicate rematch reset in `onNewGame` is gone, so the helper introduced
  in 1.100.1 is the only reset path.
- Tests: a boot test presses the site's Rematch button, removes the dialog before
  the next game, and asserts a later rung with AUTO still on. It fails against
  the old branch. 253 total.

## 1.100.2 - 2026-12-01

The night no longer ends when the dialog leaves.

- A game-over dialog the page closes, or a person dismisses, used to strand the
  run: the scan only enters the game-over branch while the modal is on screen,
  and the retry waited for that branch. A failed rematch now arms the next rung
  itself, and three misses with no dialog reschedule instead of marking the game
  as tried. The run keeps polling for the dialog and never clicks outside it.
- The opt-in cap stop moved into its own function, so the rematch path reads as
  one state machine.
- Tests: the panic key is asserted to leave its marker for the next load, a
  missing button asserts the ladder is armed, and a new boot test removes the
  dialog mid-wait to prove the run keeps asking. 252 total.

## 1.100.1 - 2026-12-01

A Stop no longer outlives its tab, and an empty table is asked politely.

- Stop killed AFK and saved that kill as a preference: the next load pinned AUTO
  back on but left hidden play off, which is the one pause a fresh reload was not
  supposed to keep. The kill is marked now and boot re-arms AFK with AUTO;
  pressing the chip still means what it says.
- A dialog nobody answered was re-pressed every 54 seconds for as long as the tab
  lived. The retry now backs off 30 s, 1 minute, 2 minutes and 5 minutes, and one
  helper owns the per-game rematch state that three places used to reset by hand.
- The gesture listeners that start the keep-alive audio are removed by
  `unload()`, and the stale session stop moved next to the settings migration
  that explains it.

## 1.100.0 - 2026-12-01

AFK until Stop: nothing but the Stop button ends the run.

- The session caps (15 games / 3 h) turned every night into a scheduled stop.
  They are opt-in now: `sessionMaxGames` and `sessionMaxMs` ship at 0, and an
  install from 1.99.0 has the old defaults cleared once, so the upgrade does not
  keep stopping at fifteen games.
- A declined rematch, a dialog with no button, a board that swallowed three
  gestures and a move the script did not click each used to flip AUTO off. They
  are waits with a retry now: the scan asks again after a cooldown, the move
  retry re-arms the analysis, and a foreign move is reported while the run
  continues from the position on screen.
- A low clock no longer skips the move: the delay already shortened under eight
  seconds, but not playing at five was a guaranteed flag. AFK (keep-alive audio
  plus play-while-hidden) is on by default, and the keep-alive starts on the
  first click because a browser suspends a new AudioContext until then.

## 1.99.0 - 2026-12-01

The shortlist was cut before anything expensive enough was tried.

- At a 133 account the verified loss hovered at 140 against a 293 band: the pool
  stopped at six candidates and the verification at six more, so the cheap end of
  the list was the only thing ever priced. Eight in the pool, ten verified, and it
  stops as soon as one lands within 25% of the band - the proposal is the price,
  the verification is the truth, and the truth runs lower.

## 1.98.0 - 2026-12-01

The low rung was playing twice as well as it promised.

- A 133 account under the honest filter: 140 cp/move against a 270-320 band, three
  improvised moves in six scored. Under the old metric it read 261 and looked like
  it landed. It does not: half the promise, which is the one direction that makes
  the account look stronger than the label on it.
- Next: the rate that pays a beginner band, measured on the same filter.

## 1.97.0 - 2026-12-01

Measured the way the panel now measures.

- A 600 account: 181 cp/move against a 200 cp band, two improvised moves, inside
  the near-balanced filter and the delivery-only counter added in 1.95.0/1.96.0.
  The old reading was 236 with decided positions scored and intent counted.
- Two scored moves is a reading, not a sample.

## 1.96.0 - 2026-12-01

- Maintenance release.

## 1.97.0 — 2026-11-30

First number measured the way the panel now measures.

- A 600 account: 181 cp/move against a 200 cp band, two improvised moves, inside
  the near-balanced filter that 1.95.0 and 1.96.0 introduced. The old reading was
  236 with decided positions scored and intent counted.
- Two scored moves is not a sample, it is a reading. Written down as such.

## 1.96.0 — 2026-11-30

The improvised counter was counting intent.

- A move was labelled improvised and the counter rose whether or not the weak
  move reached the board. Measured: four "improvised" moves in a game, every one
  of them scored 0 cp - the counter said four, the board saw none.
- It now rises only for a move that cost at least 20 cp, and only after the same
  full-strength measurement the panel uses. The number and the board are the same
  event.

## 1.95.0 — 2026-11-30

A decided position prices every move at zero.

- At +5 any legal move keeps the evaluation, so the before/after subtraction
  reports 0 cp and the average drifts towards a number nobody earned. Measured: a
  won game at a 1320 account, four improvised moves, every one of them 0 cp.
- Losses are scored only inside |eval| < 400 now, which is the filter the published
  human samples use. The panel says less, and what it says is about the move.

## 1.94.0 — 2026-11-30

Above the floor the rate was divided by the wrong price.

- 1.92.0 asked for `p = (band - spread/2) / 300`, borrowing the 300 cp cost of an
  improvised move measured at a 133 account. Above the engine floor that is not
  what an improvised move costs: it is validated against the band and lands on it,
  so the price is the band itself. Dividing by 300 asked for a 0.13 rate where 0.93
  was needed, and 0.13 x 57 cannot lift a 5 cp game to 57.
- `p = (band - spread/2) / band`, capped at 0.95. Below the floor nothing changes:
  the 133 and 600 rungs keep their fitted rate.

## 1.93.0 — 2026-11-30

Review of 1.92.0: the top rung is measured, and its ceiling is real.

- Sixteen plies at a 1320 account: 10.5 cp/move, two improvised moves, against a
  57 cp band. The rate now fires (it never did before 1.91.0), so the shortfall is
  no longer the rate: an improvised move at this band costs about 45 cp, not the
  300 the model assumed. Two of sixteen cannot pay 57.
- The honest reading: at and above the engine floor the worst reasonable move in
  these positions is cheaper than the band, so no rate can reach it. The band is
  the unreachable part, not the chooser. Documented rather than fitted.

## 1.92.0 — 2026-11-30

The rate above the floor was priced against the wrong bill.

- 1.91.0 made improvising possible above the engine floor (one improvised move in
  fourteen plies, the first ever at a 1320 account) and delivered 11 cp against a
  57 cp band, because the chance was charged for the list's whole spread. The list
  costs about half its spread, not all of it: p * 300 + (1 - p) * spread/2 is the
  bill the band has to cover.
- Below the floor nothing moves: the fitted formula still sets the rate for the
  133 and 600 rungs.

## 1.91.0 — 2026-11-30

The top of the ladder had no rate at all.

- `levelPlayTarget` returns 0 at and above the engine floor, on the assumption
  that a 1320 account is what UCI_Elo 1320 plays. It is not: measured 4-6 cp/move
  against a 57 cp band, thirty-four plies with zero improvised moves, because the
  rate that pays a band only existed below the floor.
- The rate now knows how far the engine's own list falls short: the spread of the
  returned lines is the slack that can be spent inside the search, and the
  shortfall against the band sets the chance. Below the floor the formula still
  sets a floor under it, so the measured 133 and 600 rungs keep their rate.

## 1.90.1 — 2026-11-30

AUTO stopped switching itself off in the middle of a game.

- A board position the script did not recognise paused the session after two
  scans. One of those scans could land while the page was still repainting my own
  move, so the repaint read as a person taking over and AUTO went off mid-game.
  Three scans now, and a 2.5 s grace window right after my own move, where a
  changed board is paint and not a hand.
- A real takeover still pauses. It just has to look like one for three scans.

## 1.90.0 — 2026-11-30

The release line is consistent again after the 1.2.0 header reset.

- Restored one version across the header, config, package, README badge,
  update manifest and engine mirror.
- Removed the unfinished duplicate update channel that made the userscript fail to parse; the tested update path remains in `90-boot.js`.
- The release helper now accepts the requested version, updates every marker and
  rebuilds the manifest; the undefined `configSource` crash is gone.
- Repaired the changelog's UTF-8 punctuation.

## 1.89.2 — 2026-11-26

The engine and the update answer have a hash to prove themselves.

- The NNUE JavaScript, its wasm sidecar and the 2019 fallback are pinned by byte
  length and SHA-256 in `src/10-config.js`. Both are checked on the main thread
  before any Worker is constructed; the wasm is handed to the worker as a blob of
  the verified bytes, and a mismatch fails closed instead of running the body.
- `update.json` is generated from the exact released userscript with its version,
  size and SHA-256. The updater prefers it, falls back to the release API, and the
  panel says `verified` or `unverified` instead of guessing.
- Two engine regressions cover a corrupted fallback (no Worker is created) and a
  corrupted NNUE sidecar (only the verified JS fallback runs); a third pins the
  vendor hashes and the manifest to the committed artifact.

## 1.89.1 — 2026-11-26

A passive tab can no longer rearm a stopped session.

- `heartbeatTab()` restored AUTO whenever a passive tab got the lease back,
  without checking the hard stop. It now keeps `state.autoPlay` off and restores
  the stop reason when `sessionStopped` is set.
- `statusView()` shows the stop reason before any transient warning, so the panel
  always explains why AUTO is off.
- One boot regression holds the lease in another tab, seeds a stopped account,
  takes the lease back and checks AUTO stays off.

## 1.89.0 — 2026-11-26

The session cap is a stop, not a rollover.

- `alwaysAuto` used to make `sessionLimit` return `rollover: true`, so 15 games
  or 3 hours reset the clock and kept playing. Both caps now return `stop: true`:
  AUTO pauses, the panel shows `session limit: ...`, and the reason is written to
  the event history.
- The stop is persisted per account (`sessionStopped`, `sessionStopReason`).
  Boot, account adoption and `onNewGame` refuse to rearm a stopped account;
  `resumeSessionState` clears the stored half-run. Alt+Shift+A (or the AUTO chip)
  is the only resume and starts a new run at one game.
- One boot regression seeds a stopped account with a full session, checks AUTO
  stays off and the session is gone, then resumes and checks the new run starts
  at one game.

## 1.88.0 — 2026-11-26

The rail behaves like Nitro's.

- The rail is a real tablist: `role=tab`/`tabpanel`, `aria-selected`, roving
  tabindex, and arrows/Home/End move both the view and the focus.
- The active tab is saved per account and restored on load, so opening Tune and
  coming back later no longer lands on Live.
- `Alt+Shift+T` cycles the six themes without opening Tune.
- Three tests cover the restored tab, the keyboard path and the theme hotkey.

## 1.87.0 — 2026-11-26

The panel stays where you put it.

- Dragging the panel now saves its corner in the account's settings and
  restores it on the next load, clamped to the viewport.
- The header is focusable: arrows move the panel 8 px (24 with Shift) and Home
  returns it to the default corner. A window resize reclamps a saved corner.
- Two regressions seed a saved corner, reload it, and drive the keyboard path.

## 1.86.2 — 2026-11-27

AUTO is a mode, not a switch.

- A stored `alwaysAuto: false` or an old account's `autoPlayOnLoad: false` could
  still reach the engine: boot forced the flags, then `adoptAccountSettings`
  copied the stored object over them. Boot and account adoption now pin
  auto-play and rematch after the copy.
- A finished game set `autoPlay` false whenever `autoRematch` was off, and a
  passive tab that got the lease back stayed idle. Both paths now restore AUTO.
- The AUTO chip is state plus resume (`ON`/`PAUSED`); the Tune "Always auto"
  and "Auto rematch" switches are static rows. Stop is the one pause, on the
  header's square button; `Alt+Shift+S` keeps its panic behaviour and hides the
  panel. Stop also drops AFK, including the keep-alive audio.
- AFK keeps only the hidden half (keep-alive and play-while-hidden). Turning it
  off no longer cancels the rematch or resets the session.
- Two regressions: a stored false cannot boot AUTO off, and Alt+Shift+A can
  resume but never toggle it off.

## 1.86.1 — 2026-11-27

The eight lines 1.86.0 promised never left the engine.

- `#applyOptions` still clamped an unrestricted search to five lines, so the
  new default of eight and the setting's maximum of ten were cut to five before
  `go`. The clamp is now the setting's own 1-10 range.
- A fake-worker test asks for eight lines and checks that eight formatted lines
  come back; it fails on the 1.86.0 clamp.

## 1.86.0 — 2026-11-27

Four lines were not enough to price a 60 cp band.

- The slack model can only pick among the lines the search offers. At a 1320
  account the fourth-best move is still within a few centipawns of the best, so a
  112 cp slack had nothing to spend and the game went at 5 cp/move against a 60 cp
  band. Eight lines by default now, and the setting can go to ten.
- Measured cost: one search that reports more lines, same depth and time.
- The 1320 rung is re-measured next; the previous run (20 plies, 0 improvised,
  5 cp/move) is what motivated this.

## 1.85.0 — 2026-11-27

The gate that made the rate irrelevant.

- `opts.improvise.length > 5` stood in for "there is something to pick from", and
  it shut the door wherever the search offered a short list: at a 1320 account it
  offers four moves, so the 0.20 rate added in 1.81.0 could never fire. Twelve
  moves, zero improvised, 10 cp/move against a 60 cp band.
- The gate asks for one alternative now. Found by measuring 1.84.0 instead of
  trusting the unit test, which passed both before and after.

## 1.84.0 — 2026-11-27

The panel was watching the engine agree with itself.

- Both sides of the loss subtraction now run with the strength limit off (`elo: 0`,
  full strength), and both are searched fresh. Before, the before-eval came from
  the limited search the move was chosen in, so a 1320 account measured 2 cp/move:
  the engine's own view on both sides of the minus sign.
- Costs one extra search per move. Not measured live yet; the 1320 rung is the run
  that will show it.

## 1.83.0 — 2026-11-27

Review of 1.82.0: the 133 rung landed on the band's floor.

- Same fixture, 14 plies: 261 cp/move against a 270-320 band, 13 of 14 moves
  improvised. It used to be 339 with 71% improvisation, which was the band plus a
  game's worth of spread on top.
- Two rungs, one method: 133 delivers 261 (band 270-320), 600 delivers 236
  (band 200). Both inside one game's spread of their band.

## 1.82.0 — 2026-11-27

Review of 1.81.0: the 600 rung moved from 159 to 236 on a 200 band.

- Same fixture, 20 plies, random opponent: the band-derived improvisation rate
  took the rung from 20% under to 18% over. The dilution is gone; what is left is
  one game's spread, and it is written down as such.

## 1.81.0 — 2026-11-27

The improvisation rate was a curve through its own fitting points.

- `(target - 8) / 400` happened to pass through the 133 account it was fitted on
  and collapsed above it: at a 1320 account it asked for 13% improvisation, a
  whole game went by without one, and the 60 cp band was never attempted.
- The rate now comes from what it has to carry: an improvised move costs about
  300 cp, so `p * 300` must reach the band. At a 133 account it moves from 0.71 to
  0.85, at 600 from 0.48 to 0.67; past a 255 cp band the 0.85 cap is the ceiling
  and the test says so instead of pretending otherwise.
- Not re-measured live yet: the 600 rung was 159 against 200 with the old rate.

## 1.80.0 — 2026-11-27

Review of 1.79.0: the top of the ladder delivers nothing, and it is published.

- A 1320 account against an engine-best opponent played 18 moves with no
  improvised move and measured 2 cp/move against a 60 cp band. The improvisation
  chance at that band is 0.13, so the band cannot be reached by construction.
- The measurement is a lower bound there: both evaluations come from the same
  weakened search, so it sees the engine agreeing with itself, not the loss a full
  reference would price.
- Grades move down, not up: product 8.5, verification 8.3, overall 8.4.

## 1.79.0 — 2026-11-27

Review of 1.78.0: the ladder, with the rung that cannot be measured.

- Three account ratings, one method: 133 delivers 339-343 cp/move against a
  270-320 band, 600 delivers 159 against 200, and 1320 cannot be measured with a
  random opponent because it mates it in seven plies.
- The 600 rung is under for a structural reason that is written down instead of
  hidden: only 48% of its moves are improvised, so the mean is diluted.
- Defect 9 (the model graded its own non-improvised moves) and defect 10 (a test
  that failed one full run in twenty) are in the review with the numbers.

## 1.78.0 — 2026-11-27

Every move is measured, not just the improvised ones.

- A calibration at a 1320 account reported 0 cp/move for thirteen moves. The
  non-improvised moves were never measured: they pushed the engine's own slack
  figure, which is the model marking its own homework. All moves now go through
  the same measurement, before-eval against after-eval, by a fresh search.
- `selection.test.js` failed about once in twenty full runs: 400 binomial samples
  around 0.6 put a 0.55-0.65 window inside two sigma. 1000 samples now.

## 1.77.0 — 2026-11-27

Review of 1.76.0: the published 82 was a measurement error.

- A 133 account delivers 339-343 cp/move under the ACPL definition, against a band
  of 270-320. The 82 published two releases ago measured the loss after the
  opponent's reply and refunded the mistake.
- The correction is in `docs/review.md` next to the number it replaces, and
  `docs/research.md` marks which figures use the old metric.

## 1.76.0 — 2026-11-27

Measured properly, the band was overshot: six candidates, not three.

- With the ACPL definition fixed in 1.75.0, a 133 account delivered 343 cp/move
  against the 270-320 band — above it, with four of fifteen moves clamped at 600.
- The shortlist was ordered by the restricted search's price, which is the noisy
  number, so the candidate that verified best was often thrown away. Six are
  verified now and the best verified one is played.

## 1.75.0 — 2026-11-27

The loss was measured after the opponent's reply, which refunded it.

- The ACPL convention is the eval before my move against the eval of the position
  my move creates. The panel measured after the reply, so when the opponent gave
  the material back the loss became 0: a move verified at 293 cp reported 82.
- Improvised moves now carry the position they create and the eval they came from,
  and the panel re-measures that position itself — independent of the search that
  chose the move — as soon as the move lands.
- `recordMyMeasuredLoss`, its `pendingMyLoss` field and the scan-timing guard are
  gone: one definition, measured in one place.

## 1.74.0 — 2026-11-27

Review of 1.73.0: the first calibration against a same-level opponent.

- Seven games at a 133 account, two kinds of opponent, one method. Delivered:
  82 cp/move against a same-level opponent, 105 against perfect play, band 270-320.
- Published as it is: the script plays like a careful beginner, not like the rating
  it is given, and the review says so next to the number.
- Two more invented measurements are gone from the panel: the loss sample that
  vanished when the opponent was fast, and the restricted price that called a move
  293 when it cost 0.

## 1.73.0 — 2026-11-27

The restricted search proposes, a real search disposes.

- 1.72.0 aligned the depth and still delivered 32 cp/move against a 293 band at
  a 133 account: the multi-move restricted search priced a candidate at 293 and
  the position after it evaluated 0 worse.
- The three best-ranked candidates are now each verified with a plain full search
  of the position the move creates, and the verified difference — the same
  subtraction the panel uses afterwards — decides which one is played.

## 1.72.0 — 2026-11-27

Priced at the depth the loss is measured at.

- 1.71.0 priced the candidates with a depth-10 restricted search while the loss
  is measured by a depth-14 analysis, and against a same-level opponent it
  delivered 7-21 cp/move: the shallow search had not converged, so a move priced
  at 293 realised at 0. The script was paying for search noise.
- The improvised search now runs at `cfg.maxDepth` with a 900 ms budget and six
  candidates instead of ten, so the price and the measurement share a depth.

## 1.71.0 — 2026-11-27

The price of an improvised move was a depth difference.

- Calibrated against an opponent of the same level for the first time (a 133
  account on both sides, black playing random legal moves). 1.70.0 delivered
  100 cp/move against a band of 293, with twelve of sixteen measured moves at 0.
- The candidates were priced by a depth-10 restricted search and compared with a
  best move priced by the depth-14 full search. Most of the "loss" was the depth
  gap, so the chosen move was often a perfectly good one, and the 1.6x target
  multiplier was paying for the same error twice.
- The engine's best move now enters the restricted search, and the baseline is its
  line at the same depth. The multiplier is gone.

## 1.70.0 — 2026-11-27

The loss was only counted when the opponent was slow.

- Found while calibrating against a same-level opponent, not against the engine:
  17 improvised moves produced one measurement. `recordMyMeasuredLoss` kept its
  sample only if `prevSnapshot` landed between my move and the reply, and a fast
  opponent delivers both plies inside one scan.
- The guard reads the board now: the FEN moved, the ply did not go backwards, and
  it is my turn again. The measurement no longer depends on how fast the opponent
  is — which is the one thing a same-level calibration changes.

## 1.69.0 — 2026-11-27

A debug helper for the calibration nobody could run.

- The review's first weakness is that the strength band was only ever measured
  against perfect play, which declines most of the bad moves the band asks for.
  Measuring against an opponent of the same level needs the legal move list, and
  the rules module deletes itself from the page globals after boot.
- `ChessWraith.legalMoves()` returns every legal move in UCI. Debug build only.

## 1.68.0 — 2026-11-27

Review of 1.67.0, with the sources behind the claims.

- The fair-play number now comes from chess.com's own Fair Play Update for
  November 2025: 126,000 accounts closed in one month, 16 titled bans.
- The ACPL band is documented as an extrapolation past the end of the measured
  data, with the sample table and its flat blunder rate printed next to it.
- The flipped board is verified live: the FEN is identical after the flip and a
  move lands on the right squares.
- Four games at a 133 account now published together: 185.8, 118.2, 62.0, 104.5.

## 1.67.0 — 2026-11-27

The second attempt is not a different rule.

- Found by reading `playMove` during the review, not by a test: the fallback
  input mode was verified with "the grid changed", the exact check the first
  attempt had already stopped trusting. A click that grabbed another piece and
  moved it counted as a success and cleared the warning.
- The same fallback returned `true` without setting `pendingMyLoss`, so every
  move the board took on the second try was invisible in the panel's loss/move.
  The measurement was undercounting in the direction that flattered it.
- Both attempts now share one verdict, `Chess.moveLanded`, returning `landed`,
  `wrong` or `none`, and one accounting function, `settleLandedMove`.

## 1.66.1 — 2026-11-27

Review of 1.66.0: three games, three numbers, and the spread is the finding.

- 185.8, 118.2 and 62.0 cp/move at the same 133 account, three releases, three
  24–26 ply sessions. Thirteen white moves is not a sample.
- The band is a design, not a result. `docs/review.md` says so, next to the
  measurements and the defect that produced each release.

## 1.66.0 — 2026-11-27

Half the moves wrong is not a 133.

- Measured on 1.65.2, live, 26 plies: 118 cp/move. The improvised moves were
  right on the band — 247, 555, 215, 265, 147 — but only five of thirteen moves
  were improvised, so the game averaged half the band.
- The rate cap goes from 0.5 to 0.85 and the denominator from 480 to 400: at 293
  it is now one move in 1.4 rather than one in two. A 133 does not play half its
  moves well.

## 1.65.2 — 2026-11-27

A random list of candidates misses the expensive move.

- Measured on 1.65.1, live: one game at 185.8 cp/move and the next at 6.5 with
  the same release and the same account. With ten random legal moves, nothing in
  the list is expensive often enough to pick.
- Half the candidates now come from the moves that leave material loose, the
  other half at random. The engine still prices all ten and picks.

## 1.65.1 — 2026-11-27

Aim above the band, because the opponent declines.

- Measured on 1.65.0, live: 185.8 cp/move against 293, with four improvised moves
  that cost 0 in the end. A candidate priced at 293 by a depth-10 search is often
  not taken by the opponent, so the realised loss is smaller than the price.
- The candidate is chosen to be priced at 1.6x the band. The price is still what
  the panel reports, not the band.

## 1.65.0 — 2026-11-27

The improvised move is priced by the engine.

- Measured on 1.64.0, live, at a 133 account: 66.5 cp/move against a 293 band.
  A static taste can only pick among the moves it can judge, and the ones that
  hang material are rare; the opponent does not always take them.
- An improvised move now gets one restricted search over ten legal moves at low
  depth. The engine prices each candidate and the one nearest the band is played.
  The panel's loss is that price, not the band.
- `searchmoves` accepts a list: one line per candidate, up to ten. A single move
  still forces MultiPV 1.
- Mate in one is still refused, and the price is thrown away if the board moved
  while the engine was answering.

## 1.64.1 — 2026-11-27

The review is the release note.

- `docs/review.md` rewritten for 1.64.0: the three measurement defects the live
  sessions found, the strength table (133 asks 270–320 cp/move, 66.5 delivered),
  the competitor table, and the next release named.
- No code change.

## 1.64.0 — 2026-11-27

A click can move a piece I did not ask for.

- The live game of 1.63.3 lost black's a8 rook out of the position: the click
  selected the wrong piece, the board moved it, the grid changed, and `playMove`
  called that a success because it only compared "changed" with "not changed".
- The landed position is now compared with the position the rules say that move
  produces (`generateLegalMoves` â†’ `nextState.grid`). A different move is
  reported as such and is not counted as played.

## 1.63.3 — 2026-11-27

A hanging move is chosen, not weighed.

- Measured on 1.63.2, live, at a 133 account: five improvised moves in ten and
  6 cp/move. Weighting the hanging move at 2.5 per point was not enough — a free
  pawn capture weighs more, and most moves leave nothing hanging at all, so the
  pool fell back to good moves.
- When the pool has a move that leaves material on a covered square, that move is
  picked. Otherwise the old weighting stands.

## 1.63.2 — 2026-11-27

The improvised move hung nothing.

- Measured on 1.63.1, live, at a 133 account: ten moves, three of them
  improvised, 40 cp/move against a 293 band. The capture-first weighting was
  the problem — taking a free piece is a good move, so the "beginner" played
  well and the band was never reachable.
- `hangingAfter` reads the board after each candidate: the worst of the account's
  pieces the opponent attacks and nobody defends. `beginnerWeight` adds 2.5 per
  point, so leaving the queen on a covered square outweighs a pawn capture. That
  is the shape of a 133's move: material first, then the piece back.
- `isSquareAttacked` is exported for it.

## 1.63.1 — 2026-11-27

The loss of an improvised move was the target, not a measurement.

- `chooseMove` returned `cpLoss: target` for an improvised move, so the panel's
  loss/move mixed real search drops with a constant. The live game on 1.63.0:
  eleven of twenty samples were exactly 293 cp, the number the script wanted,
  not the number it played.
- An improvised move's loss is measured after the fact now: the eval of the
  position after the move (`whiteCp`) against the one the script chose from, with
  a ply guard so a stale pairing is dropped instead of counted. The arithmetic is
  `myLossFromWhiteCp`, tested from both sides.
- A move that improves is not a loss, and one move is capped at 600 cp.

## 1.63.0 — 2026-11-27

The beginner model could never run.

- Neither chooser call site passed `accountElo`, and `styleProfile` takes the
  level from that option only. `levelPlayTarget` therefore saw the target setting
  (1500 or the account's own number) and returned 0 for every account, so the
  band and the improvisation added in 1.60 and 1.61 were unreachable in the real
  script. Measured live on chess.com's board before the fix: a 133 account
  delivered 11.5 cp/move against a 293 band.
- Both call sites pass `accountRatingNow() || state.boardRating` now.
- The improvisation rate is solved instead of guessed: the best line costs ~8 cp
  and an improvised move ~490, so `p = (target - 8) / 480`, clamped at 0.5.
  At 1245 that is one move in eight; at 133, one in two.

## 1.62.0 — 2026-11-27

A review with the live board behind it.

- New `docs/review.md`: grade per area, the comparison with A.C.A.S., chesshook
  and Game Review, and the primary sources (Stockfish 1320–3190, chess.com's
  closure numbers and the sentence about analysing games in progress).
- The review records what the live run proved — quiet move, castling, en passant
  and promotion through real pointer events — and what it broke: the arrows.

## 1.61.2 — 2026-11-27

The board arrows never drew.

- `refreshPanel` passed `state.snapshot.boardEl`, which does not exist: `state`
  owns the board element, the snapshot never did. `paintBoardOverlay` returned on
  its first line, so the arrows shipped in 1.58.0 have never appeared on a real
  page. Both call sites pass `state.boardEl` now.
- The boot test asserts the arrow elements exist once the engine answers, so the
  module cannot be wired to nothing again.
- Found by driving the shipped bundle on chess.com's real analysis board with
  `?cw=1` and the real wasm engine: the script played Nf3 and Ne5 through real
  pointer events and verified them; the overlay was the one thing missing.

## 1.61.1 — 2026-11-27

Debug hooks for the one path tests cannot reach.

- `?cw=1` exposes `__cw.snapshot()`, `__cw.playMove(uci)` and `__cw.analyze()`,
  so the click geometry and the move verification can be exercised on a real
  chess.com board instead of only in jsdom. No user-visible change.

## 1.61.0 — 2026-11-27

Bad moves that look like a beginner, not like a dice roll.

- The improvised move was a uniform draw over the legal moves. That is not how a
  133 plays: it walks the king into the open and ignores a free queen, which is
  the one way the account's moves could still look like a machine. It is weighted
  now — material first, then checks, then castling, with king moves cut to 15%
  and an early queen halved — so the miss is a human miss.
- The chooser learns what the move does (`capture`, `check`, `castle`, `piece`)
  from the board in `90-boot.js`; the taste stays in `60-analysis.js` and is
  testable on its own.

## 1.60.1 — 2026-11-27

The card's rating stops lying about beginners.

- `performanceFromAcpl` was a different fit from `acplBand`, floored at 1050:
  a game the account played at its own 293 cp/move came back as `like 1093`,
  the exact number the feature exists to avoid. It is the inverse of the band
  now: 293 cp is 135 again, and `acplBand(133)` round-trips within a few points.
- The opponent estimate carried the same formula copied inline; both sites call
  the one function, so the card and the panel cannot disagree.

## 1.60.0 — 2026-11-27

Beginner moves, not a beginner-shaped re-weighting.

- Measured what level play actually delivered instead of assuming: the chooser over
  the four MultiPV lines averaged 43 cp/move against a 293 target. The four best
  moves are all good, so the bell around the target was flat and the pick was a
  coin toss between near-best moves.
- Below the floor the search now returns ten lines (157 cp/move measured on the
  same harness) and four moves in ten are improvised uniformly from the legal
  moves, the way a beginner's are. The delivered loss lands near the account's
  band instead of near the engine's.
- An improvised move that hands over mate in one is swapped for the engine's own,
  so the promise survives the improvisation.
- The band caption read `accuracy 19 cp` for what is a loss per move; it says
  `loss/move`.

## 1.59.0 — 2026-11-26

Play at your level, not at the engine's floor.

- `acplBand` is two curves joined at Stockfish's 1320 floor: a 133 account is
  expected to lose ~293 cp a move, a 1320 account ~57. The panel's `Playing at`
  row now says `133 · your level` instead of `1320 · floor`.
- `chooseMove` aims at that loss rate when the account is under the floor: the
  weight is centred on the target instead of on 0, so the account plays moves of
  its own size rather than the fourth-best move every time. `Level play` in Tune
  turns it off; above 1320 it is a no-op. Forced mate is still taken, and a move
  that walks into a forced mate is still rejected.
- Slack follows the target (up to 720 cp), so MultiPV 4 can actually contain the
  moves the account is supposed to play.

## 1.58.0 — 2026-11-26

The engine's move, on the board.

- `src/45-overlay.js` draws the top line as a green arrow from square to square
  and the opponent's best answer as a thinner red one, inside the board element
  (`viewBox="0 0 8 8"`, `pointer-events: none`, no innerHTML).
- It follows the board's flip, keeps one SVG per board, skips a repaint when the
  move has not changed, clears on a new game and on a turn it cannot read.
- `Board arrows` in Tune turns it off; the default is on.
- `docs/review.md`: a graded review (7.6/10) with the eight weakest points,
  including the unexplained `gameOverSeen` flake under load.
- `docs/research.md`: what the 2026 public scripts actually ship (Complete Move
  Guide, Chess.com Bot 7.1, chess-sniper, Chessvision, Game Review) and the one
  thing none of them does — anchor the engine to the account's own rating.

## 1.57.0 — 2026-11-26

A Stats tab: the shape of the night, not one card.

- `pushReport` keeps the last twenty games per account in localStorage, one
  entry per game even if the same result screen is scanned twice.
- `reportSummary` gives the record, win rate, both sides' average loss per move,
  the rating that play looks like and the best game — and skips missing samples
  instead of averaging zeros.
- New rail tab **Stats**: one bar per game in the last twelve (height is the
  inverse of the loss, colour is the result), plus the six numbers above.
- The tab is rebuilt only when the sequence changes, so the 2 s render cannot
  make the bars flicker.

## 1.56.0 — 2026-11-26

The panel now says how the game went, with the same numbers it played by.

- `gameReport` (new fragment `src/62-report.js`) turns the loss of every chosen
  move and the swing of every opponent move into one card: result, moves, both
  sides' centipawn loss per move, the rating that play looks like, and the gap to
  the account. Under five assessed moves it reports the result and no average.
- The card lives in the Info tab, is stored per account and survives a reload.
  The copy-report text carries it too, so a bug report includes the last game.
- `performanceFromAcpl` is the inverse of the opponent estimate, so `like 2288`
  on the card and `~2086` on the rival row cannot be two different curves.
- `Your accuracy` is now `Loss / move`: it always showed centipawns, never a
  percentage, and the label was the only thing claiming otherwise.

## 1.55.1 — 2026-11-26

The ratings on the panel are the ones on the board.

- `ratingNumber` accepts ratings from 100, not 250. A 133 account and a 113
  opponent were both discarded as fragments, which is why the panel said
  `anonymous` while the rows under the board had the numbers.
- `readBoardRatings` no longer needs one of four container classes: it finds the
  two ratings wherever they live and assigns top/bottom from the row class, the
  board geometry, or document order. `readMyRating` is the signed-in player's.
- The anchor now falls back to your own row (`133 · page`) before the 1500
  default, so `Playing at` shows `1245 · floor` instead of `1525`.
- A real opponent rating wins over the ACPL estimate in the target, the move
  choice and the panel. `~2086` was an estimate shown in place of a known 113.

## 1.55.0 — 2026-11-26

The run does not end by itself any more.

- `alwaysAuto` is on by default. It turns auto-play, rematch and the keep-alive on at
  boot, so opening a game is enough: no click, no `Alt+Shift+A`, no second tab kept
  open by hand.
- The session cap is a rollover, not a stop. When 15 games or 3 hours trip, the run
  closes and the next one opens with the same settings; the history says
  `session limit: 15 games · rolled over` instead of the panel going quiet.
- Tune has an Always auto switch. Turning it on restores the three settings; turning
  them off one by one still works, and the per-account settings survive a reload.
- `sessionLimit` takes `rollover` and its verdict always carries the flag. Three tests
  cover the rollover, the plain stop and the default.

## 1.54.2 — 2026-11-26

The report shows the hour the account usually plays.

- `report()` adds `usual hour N` to the pace line when the archive had at least
  three games in that hour. The data was collected in 1.54.1 and had no reader.

## 1.54.1 — 2026-11-26

The profile learns when the account plays.

- `paceFromGames` now returns a 24-hour histogram and the busiest hour of the
  archive it already reads (three games in an hour before it trusts one). Same read,
  no extra request; nothing acts on it yet.

## 1.54.0 — 2026-11-26

The account's rhythm has phases.

- `paceFromGames` now keeps the median of the account's own moves in three buckets:
  their first 8 moves, moves 9-30, and everything after. Thirty moves still buy a
  whole profile; twelve buy a phase.
- `paceBaseline(ply)` prefers the phase median, so a slow middlegame and a quick
  opening are both the account's, not an average of the two.

## 1.53.0 — 2026-11-26

Move times are right-skewed, like a person's.

- With a pace baseline the delay was drawn symmetrically around the median, which
  never produces the occasional long think. It now samples an empirical shape
  (0.55x to 1.95x, mostly near 1x) with a real tail, inside the same 0.65x-1.5x band.

## 1.52.3 — 2026-11-26

The probe request exists once.

- `probeRequest(fen, uciMoves, uci)` owns the restricted-search shape — MultiPV 1,
  depth cap, `searchmoves`, budget — for both the timer and the play button. That
  shape is what drifted in 1.52.0; one copy is left.

## 1.52.2 — 2026-11-26

One probe budget, one place.

- The restricted-search budget existed as two copies of the same formula, one per
  caller, and the second copy drifted in 1.52.0. `probeBudgetMs()` now owns it and
  both the timer and the button call it.

## 1.52.1 — 2026-11-26

The button's probe obeys the same budget as the timer's.

- 1.52.0 gave `playNow` a fixed `min(400, cfg.moveTimeMs)` probe, which on a short
  clock let the manual path think longer than the auto path. Both now use
  `min(400, cfg.moveTimeMs, max(180, 0.6 x searchBudget))`.

## 1.52.0 — 2026-11-26

The play button plays the account's move too.

- `playNow` (the panel button and the debug API) only reordered candidates; it
  never asked the engine about the move the account actually plays. It now runs the
  same restricted search the timer runs, re-checks the position after the await, and
  falls back to the old path when the position moved on.
- It became `async`; every caller already ignored its return value.

## 1.51.6 — 2026-11-26

`probe N` counts the probes that actually judged a move.

- The counter went up when the restricted search answered, even if the position
  had moved on or the move was already a candidate. It now increments only when the
  line reaches the decision, so the report means "N of my moves were judged".

## 1.51.5 — 2026-11-26

The probe count belongs to the account that earned it.

- Switching accounts in one tab keeps its own settings, history and now its own
  probe counter: `probes`, `probeLine` and `probedKey` reset in
  `adoptAccountSettings`, so the report never adds one login's probes to another's
  repertoire line.

## 1.51.4 — 2026-11-26

The probe never outlasts the search the user chose.

- The 180 ms floor could exceed `cfg.moveTimeMs` when that was set below it, so the
  subsidary search ran longer than the main one. The budget is now
  `min(400, cfg.moveTimeMs, max(180, 0.6 x searchBudget))` ms with an 80 ms floor.

## 1.51.3 — 2026-11-26

The probe's budget follows the clock.

- The restricted search used a fixed 400 ms, which is a rapid budget: on 1+0 it
  spent most of the move's search on a move the account plays without thinking.
  It is now `min(400, max(180, 0.6 x searchBudget))` ms.

## 1.51.2 — 2026-11-26

The report says whether the repertoire was really consulted.

- `report()` adds `probe N` next to the repertoire line: the count of restricted
  searches that answered this session, the only visible sign that the account's own
  move was judged instead of merely reordered.
- 194 tests.

## 1.51.1 — 2026-11-26

A long session keeps reading the archive instead of the hour it booted.

- The shared archive read now lives 15 minutes (`ARCHIVE_TTL_MS`), so the
  repertoire follows the account through a long AFK session instead of freezing at
  the first read. Measured: two reads inside the window cost one request, a read
  after 16 minutes costs another.
- 194 tests.

## 1.51.0 — 2026-11-26

One archive read feeds both the pace and the openings.

- The pace profile and the repertoire both read `pub/player/<user>/games/<month>`;
  they now share one request per month instead of two, and a failed read is not
  cached. Measured: the repertoire adds zero requests on top of the pace read.
- A manual refresh still clears that account's cached reads.
- 193 tests.

## 1.50.0 — 2026-11-26

The probe's thinking counts as thinking, and a stale result never gets a move.

- The opening probe's 70–400 ms is now subtracted from the pace delay (`spentMs`),
  so a move with a probe takes the same wall-clock time as one without it.
- `scheduleAutoMove` refuses a result whose `fen` no longer matches the board: the
  probe re-enters it a moment later, and a move computed for one position is never
  armed for another.
- 192 tests.

## 1.49.0 — 2026-11-26

The account's own move gets its own search, so the repertoire can be played.

- `searchmoves`: the engine can now be asked about one move (`go depth 12 movetime
  400 searchmoves g1e2`, MultiPV forced to 1).
- When the tree's top move has a share of 0.6 or more and the main search never
  offered it, auto-play runs that restricted search and merges the answer as a
  candidate flagged `opening`, once per position.
- That candidate is allowed `slack + 70` cp and a 3Ã— wider eval spread: in the
  opening the evidence is the account's record, not the eval. A probed move that
  loses more than that is never played.
- Shares are no longer compressed: `0.02 + share` instead of `0.2 + 4.5 * share`,
  so a 60-of-60 habit is now a 95 % pick (was 89 %) and a 60/40 habit is 60/40.
- 191 tests.

## 1.48.0 — 2026-11-26

The openings come from the whole tree, not just the first move.

- `repertoireFromGames` also builds a tree of the account's opening plies (the
  last 60 games, 8 plies, a node needs two games), keyed by the SAN moves that
  lead to the position; the picker follows the deepest node it has and falls back
  to the next one up when a line is unknown.
- Measured on a 167-game account: 117 nodes, six of them two plies in. After
  1.e4 e5 it plays 2.Ne2 in 9 of 9 games; after 1.e4 e5 2.Nf3 it answers 2...d6
  in 9 of 9. An engine never picks 2.Ne2 — that is the point.
- The repertoire now applies at every opening ply (`ply < 8`), not only the first.
- A PGN's `Nf3+` and an engine's `Nf3+` are the same move: `sanKey` strips the
  suffix on both sides, so a check never silently drops into the engine's line.
- Limit, stated once: the tree reweights the engine's candidates; a signature
  move the search never considered is not forced (MultiPV 4).
- 187 tests.

## 1.47.0 — 2026-11-26

Black's repertoire is keyed by the move it answers, and it loads without a clock.

- Measured on a real 1631-blitz account (167 games): vs 1.e4 e5 93 %, vs 1.d4 d5
  89 %, while the marginal table says e5 56 %, d5 32 % — the average would answer
  1.d4 with a move that player never played against it.
- `blackByFirst` keys black's shares by the white first move in UCI; a first move
  faced fewer than twice is left to the engine, never to the average.
- `syncRepertoire` reads the same archive for the openings only, so bot games and
  the analysis board (no clock, no time class) get the repertoire too: one request
  per account per six hours, cached, with a 20-minute backoff on an empty month.
- The report shows the conditioned table: `repertoire w e4 100% · b vs e4 e5 93% ·
  d4 d5 89% (60 games)`.
- 186 tests.

## 1.46.0 — 2026-11-26

The opening comes from the account's own games, not from a dice roll.

- Measured: four near-equal lines gave 26 %/26 %/26 %/23 % over 400 draws, and
  the anti-repeat rule pushed the repeated first move down to **12 %** — less
  human than repeating it.
- `repertoireFromGames()` counts the first move of the last 60 games per colour
  from the archive the pace reader already downloads; no extra request. Real
  archive check (hikaru, 2026/11, 486 games): white e4 39 %, c4 39 %, d4 18 %.
- `chooseMove` weights candidates by those shares, so the script plays the
  account's repertoire with the engine's eval as a tie-breaker. The anti-repeat
  rule stands down for a move with share â‰¥ 0.3.
- The report prints the repertoire it read: `repertoire w e4 75% · d4 25% · b c5
  100% (9 games)`.
- 182 tests.

## 1.45.0 — 2026-11-26

The engine is named by the engine, not by a constant.

- Asked over UCI, the shipped worker answers `id name Stockfish 19 Lite WASM`;
  the panel printed a hardcoded `Stockfish 19 NNUE`. The family was right, the
  build was not, and a different tag would have been mislabelled silently.
- `engineLabel()` parses the `id name` line at handshake; the panel and the
  report follow it. The 2019 JS fallback keeps its own name.
- 178 tests.

## 1.44.0 — 2026-11-26

The delay is the whole interval, so the search is no longer paid for twice.

- The move was armed with the full delay *after* the engine answered: a 700 ms
  search against a 700 ms bullet median made the real interval 1.4 s, and 28 s
  of clock over a 40-move game. `visibleDelayMs()` now waits only what is left of
  the target, with a 120 ms floor.
- The report prints `last delay … · search …` so the interval can be checked
  instead of assumed.
- 177 tests.

## 1.43.0 — 2026-11-26

The depth cap follows the account, so a strong account is not played at a 1500
account's depth.

- Measured: at depth 14 the engine stops after **121 ms** of a 700 ms budget
  (218 ms of 3000) and answers `g8f6` on an Italian middlegame; with the cap at
  22 the same budget reaches depth 16 and answers `f8c5`. The cap, not the clock,
  was deciding the move.
- `depthForAccount()` adds one ply per 100 points above 1500, clamped to the
  engine's 22. A 1425 account keeps the old 14 and costs nothing; a 2200 one gets
  21. The report prints `depth 14->21` when the cap is raised.
- 176 tests.

## 1.42.0 — 2026-11-26

The bug report carries the anchor chain, and the page costs 1.8 ms.

- `copy report` now prints `rating … · rival … · form … · effective … (source)`.
  "effective 1374" was unverifiable without the numbers it was anchored to.
- New research section with three measurements: a scan is 1.8 ms on a real
  game page, 1.41.0 boots clean on `/analysis` and `/play/online` with no
  uncaught error, and the opening picker spreads over four moves (23-26 % each)
  while the repeated move drops to 12 %.
- 175 tests.

## 1.41.0 — 2026-11-26

The rival's rating lands in the anchor in the same scan, and the comparison is
now read from the competitors' source.

- `resolveElo()` used to wait for the next game or for the opponent's first
  measured loss; the anchor is now resolved in the scan that learns the rating.
  The end state was already right (an integration test pins it at 1425 for a
  1500 default against a 1000 opponent), but the script no longer depends on a
  second, indirect path to get there.
- New research section with the five public scripts read from source, dated:
  one of them computes the move on a remote server and none of them reads the
  account's rating.
- 174 tests.

## 1.40.1 — 2026-11-26

The rating floor is 250, not 400.

- Chess.com's cheapest bot is 250 and a club player can be 300; the old floor
  threw those away. The 3–4 digit regex plus the player-container scope already
  reject clocks and usernames, so the floor only has to reject fragments.
- 173 tests: the measured vs-computer markup reads `(300)` as 300.

## 1.40.0 — 2026-11-26

The opponent's rating is read where chess.com actually keeps it.

- Measured on two real pages: `.user-tagline-rating` and
  `[data-cy="user-tagline-rating"]` do not exist (0 nodes), while the live
  layouts expose the rating as `[data-user-block-part="rating"]` or a
  `cc-user-rating-*` class inside `.player-top` / `.player-row-top`. The reader
  walks the opponent's player container, tries all three names, and only then
  accepts a lone numeric tag there.
- It still returns `null` when the page hides ratings: an unknown opponent must
  not become a 1500 guess in the strength calculation.
- 173 tests, including the measured vs-computer markup and a page with a clock
  and no rating.

## 1.39.1 — 2026-11-26

The strength exists before the first search.

- `state.effectiveElo` was resolved only inside the rating callbacks, so a
  signed-out tab or a blocked profile request left it `null` and the search fell
  back to `cfg.targetElo` (0), which the engine clamps to 1320 — the panel
  documented 1500. It is now resolved at boot and on every settings change.
- A manual target typed into the panel applies immediately, not after the next
  rating fetch.
- 171 tests: the signed-out boot removes the navbar name, makes the stats
  endpoint answer 404, and asserts 1500.

## 1.39.0 — 2026-11-26

The strength stays the account's while the night moves the account.

- Form: each game asks for a deterministic Â±30 point offset keyed by the
  account and the game number, inside the existing `-75/+25` envelope. One
  strength for a whole session is a fingerprint; a player has good and bad days.
- The profile rating used to be cached for six hours and never refreshed while
  the tab was open, so a session was played at the rating the account had at
  boot. It is now re-read at game boundaries after three games and twenty
  minutes (`ratingRefreshDue`), and the panel says when it was last measured.
- 170 tests, including the envelope at the boot level: a 1480 account is never
  asked to play above 1505.

## 1.38.0 — 2026-11-25

The score no longer depends on a move list that the page does not render.

- The archived game page has no move list in the light DOM (nine selectors,
  all zero), so `plyCount` is `null` there and the "fewer than two plies"
  guard never ran. The stale-dialog guard now leads with the board: a finished
  game is never sitting on the starting position, and an aborted game is not
  scored, so that placement cannot be counted.
- The score fixtures now start from a position two plies in, because a start
  position under a finished dialog is a state the site never produces.

## 1.37.0 — 2026-11-25

Playing as Black is no longer treated as playing as White.

- The tracker parses `flipped` and `plyCount` from the DOM but its snapshot
  returns the position only, so `mySide(state.snapshot.flipped)` answered
  "white" for every game. The snapshot the scan loop keeps now carries both,
  which fixes the side-aware clock, the `onlyMyTurn` gate for Black, and the
  session score: a "Black Won" dialog in a game you played as Black counts as
  a win instead of a loss.
- 167 tests, including one that flips the board and reads the dialog; it fails
  by name if the view facts are dropped again.

## 1.36.0 — 2026-11-25

Game-over detection now matches the page it runs on.

- Every game-over selector in this repo was invented: on a real finished game
  `.game-over-modal`, `.game-over-modal-content`, `.game-over-header-component`
  and `.game-review-buttons` are all absent. The real dialog is
  `.game-over-modal-shell-container` > `.board-modal-component` >
  `.game-over-modal-header-component`. Detection, rematch and the session score
  had been looking for classes the site does not use; the old names stay as a
  fallback.
- The real title names the colour ("Black Won"), not the player, so the parser
  resolves white/black against the side you are playing — which also makes a
  signed-out tab able to score a draw.
- `textContent` glues every sibling block ("tester wonby checkmate"), not just
  capitalised ones. The dialog text now prefers `innerText`, with a leaf-walk
  fallback for engines that do not have it.
- `isGameOverDom()` treats an element inside a fixed overlay as shown; a
  `position: relative` header inside a fixed modal used to read as hidden.
- 166 tests, and the session test now uses the real markup class for class.

## 1.35.0 — 2026-11-25

The session score no longer trusts a name it can see anywhere in the dialog.

- 1.34.0 asked whether the account's name appeared in the game-over dialog.
  Both players do — the player rows list both names and both ratings — so the
  loser's own name made a loss read as a win. The result is now decided by the
  word attached to `won`/`lost`, which is the only token in that text that
  means anything.
- A dialog can outlive its game by a second after a rematch. A game with fewer
  than two plies on the board is not the game the dialog is about, so it is not
  counted; chess.com never scores a game that young.
- 165 tests.

## 1.34.0 — 2026-11-25

The panel can tell you how the night went.

- The session now keeps a score. It is read from the game-over dialog, which
  names the winner ("you won", "<name> won", "Draw"), and it is shown next to
  the session clock as `w-l-d`.
- Persisted with the session, so a reload keeps the tally, and a name the script
  does not recognise is `null` instead of a guess.
- Fixed while testing it: `resumeSessionState()` is called twice (boot, then a
  late account name) and the second call overwrote a score already counted with
  the stored one. It now only takes the stored results when the session resumed.
- Fixed with it: `textContent` glues the dialog header to the Rematch button
  ("tester wonRematch"), which made the first parser miss every real dialog.
- 163 tests.

## 1.33.0 — 2026-11-25

The retry now covers the ways the engine dies quietly.

- 1.32.0 only retried a fetch that threw. A worker that spawned and never said
  `uciok` got one warning and stayed dead; a crash cluster past its second
  rebuild returned early into the same silence; the NNUE fallback's
  fire-and-forget spawns swallowed their failures.
- All three route to the same backoff (5 s, 20 s, 60 s, then 5 min). A `readyok`
  resets the ladder whichever path brought the engine back.
- 159 tests, including the mute worker and the exhausted crash cluster.

## 1.32.0 — 2026-11-25

Offline at boot is no longer permanent.

- Boot happened once. If both the NNUE fetch and the JS fallback threw — a
  laptop waking from sleep, a CDN edge without the new tag, a captive portal —
  the engine stayed `offline` until the tab was reloaded, with AFK armed and
  nothing playing.
- The engine now retries on a backoff: 5 s, 20 s, 60 s, then every 5 minutes,
  and a `readyok` resets the ladder. The panel's warning line says which attempt
  and when the next one is.
- Fixed underneath it: `rememberNnueSkip()` was writing a seven-day verdict on
  *any* NNUE failure, `TypeError: Failed to fetch` included. One bad minute of
  Wi-Fi downgraded every load for a week to the 2019 build. The skip is now
  written only when the failure is not a network error (5xx counts as network, a
  404 does not).
- 157 tests: the backoff, the network-vs-build distinction, and the 404 case.

## 1.31.0 — 2026-11-25

A key that stops the session, not just the panel.

- `Alt+Shift+H` hides the panel by setting `display:none`. Nothing in the play
  loop reads that flag, so a hidden panel kept playing: the one gesture that looks
  like stopping did not stop anything.
- `Alt+Shift+S` is a panic stop: auto-play off, `autoPlayOnLoad` off, AFK off,
  search cancelled, move and rematch timers cleared, panel hidden, and a
  `panic stop` line in the per-account history so the state is legible later.
- The panel's key list and the README table both carry it.
- 154 tests: a jsdom test turns auto-play and AFK on, sends the key, and asserts
  all four effects.

## 1.30.0 — 2026-11-25

The docs prove their numbers.

Twice in two days the test count printed in `AGENTS.md` and in the research
table described a suite that no longer existed, and nothing failed — including
the release check. A stale count is small, but it is the kind of small that
teaches people to stop reading the docs.

- `tests/unit/docs.test.js` counts the `test(` declarations in `tests/unit/`,
  counts the files, and fails when `AGENTS.md` or `docs/research.md` disagree.
  Add a test without updating the docs and the suite says so by name.
- The two documents were rewritten to the current numbers (153 tests, 22 files).
- 1.29.0's `bundle.test.js` entry is unchanged; this only guards the claims
  around it.

## 1.29.0 — 2026-11-25

The artifact is tested, not just the source.

- Every boot test read `src/`. The file people install is
  `chess-wraith.user.js`, built by a manual `MODULES` order in
  `tools/build.js`; a fragment dropped from that list kept every unit test green
  and shipped a script that throws on load.
- `bundle.test.js` now boots the committed bundle in jsdom — chess.com-shaped
  board, protocol-level fake worker, stubbed public API and storage — and runs
  the script's own `selftest`: engine up, board read as the start position, 11
  checks green. It sits next to the five static checks that were already there.
- `tests/unit/harness.js` holds the page, the fake worker and the timer tracking
  so the fragments test and the bundle test cannot drift apart.
- While adding it I overwrote the existing `bundle.test.js` instead of extending
  it; the test count (150 â†’ 146) is what caught it. The five checks are back,
  byte for byte, with the boot test appended.
- 151 tests, 22 files.

## 1.28.0 — 2026-11-25

A limit that resets itself is not a limit.

- `gamesPlayed` and `sessionStart` lived in memory, so every page load handed
  the account a fresh allowance. A Tampermonkey update accepted at 03:00, or a
  discarded tab the browser restored, silently moved `9 of 15` back to `1 of
  15` — the safety valve the user set was advisory.
- The run is now stored per account (`chess-wraith-session-v1:<user>`) and
  resumed on boot while it is still the same run: inside `sessionMaxMs`, with a
  start time that is not in the future. Anything else starts fresh.
- Turning auto play off clears it; so does the limit firing. A resumed run
  writes a `resumed:` line into the history, which is how you see that the
  counter came back.
- The AFK toggle now starts the clock on a new run instead of continuing the
  old counters.
- 150 tests: the resume rules (fresh, kept, stale, clock skew, junk) and a boot
  that restores six games and the original start time.

## 1.27.0 — 2026-11-25

The night outlives the tab.

- The panel history from 1.26.0 lived in memory only. A Tampermonkey update, a
  discarded tab or a chess.com navigation started the script again and wiped
  the only record of why it stopped — which is the exact moment you want it.
- The five entries are now written per account
  (`chess-wraith-history-v1:<user>`), restored on boot and when a late account
  name is adopted, and cleared once the list is empty.
- Read back through a filter and a cap: a hand-edited storage value cannot
  paint two hundred lines into a 322 px panel.
- Lines from another day carry `DD/MM` (`24/11 23:40`); today's keep `HH:MM`,
  so a night that crosses midnight is not misread as twenty minutes.
- 148 tests: the date label, the per-account restore, and the epoch line.

## 1.26.0 — 2026-11-25

A tab you left alone can say what happened.

- `state.warn` was a single line: the newest reason overwrote the one before it,
  so coming back to "paused" never said whether it stopped at 01:12 or 05:40.
- The panel now keeps the last five transitions with an `HH:MM` — session limit,
  AFK stopped, rematch declined, manual move suspected, rematch pressed, game
  over with auto-play off — and shows the newest two under the foot. The
  tooltip carries all five.
- The bug report gained a `history` line with the same entries.
- `pushEvent` collapses consecutive repeats and caps the list, so a retry loop
  cannot flush the history it is meant to explain.
- 146 tests: the cap, the repeat collapse, the blank line, the 24-hour clock,
  and the AFK rematch press showing up in the history end to end.

## 1.25.0 — 2026-11-25

The bench that starts the script.

Every other test loaded a slice. Boot was never run outside a browser, so the
one failure that ends a session first — the script throwing on page load — had
no test at all.

- `tests/unit/session.test.js` loads all twelve fragments into jsdom and lets
  boot run against chess.com-shaped markup, a protocol-level fake worker
  (`uci`/`uciok`, `isready`/`readyok`, one `info` + `bestmove`) and a stubbed
  account API.
- Three cases: boot reads the start position and brings the engine up; the
  engine answer reaches `state.analysis`; and a finished game with AFK on
  presses Rematch once, without a human.
- Timers are tracked and the page is closed in a `finally`, so the suite still
  exits on its own.
- 144 tests, 21 files.

## 1.24.0 — 2026-11-25

Promotion does not spend a low clock waiting.

- The promotion poll was a fixed eight looks at 120 ms: up to 840 ms between
  the drop and the piece choice. With 1:30 on the clock that is nothing; with
  two seconds it is the game.
- `promotionPollPlan(clockSeconds)` scales it: below 8 s the pauses drop to 40 ms
  and the budget is a third of the clock (`1 s` â†’ 4 looks over 160 ms), above it
  the old patience is unchanged.
- The bug report now carries the clock, the last move delay and the search
  budget, so a "it stopped" report says whether the clock was the cause.
- Docs: the test table said 106 tests in 14 files; it is 20 files and 141 tests.

## 1.23.0 — 2026-11-25

Say when the engine cannot be as weak as the account.

- `UCI_Elo` bottoms out at 1320 upstream (`LowestElo` in `src/search.h`). Every
  account under that was aimed at a number the engine silently ignored: a
  900-rated player was told `900` and got 1320.
- The panel now marks the clamp: `1320 · floor`, and the tooltip says how far
  under the floor the account is. The report text carries it too.
- Compensation instead of pretence: `floorSlack(elo)` widens the accepted move
  window by a fifth of the gap (capped at 120 cp), so a 900 account picks from
  looser candidates rather than playing 1320 chess with the panel lying about it.
- 140 tests: the clamp at both ends, no slack above the floor, 84 cp at 900,
  the cap at 600, monotone in the gap.

## 1.22.0 — 2026-11-25

Strength anchored to a rating that has games behind it.

- The stats endpoint already returned `record { win, loss, draw }` per class and
  it was being dropped. An account with two rated games was aimed at its rating
  as if it were settled: a lucky 2100 played like a 2100.
- `ratingWeight(games)` follows Glicko-2's `1/sqrt(n)` settling from RD 350 and
  `settledRating(rating, games, prior)` blends the rating with a 1200 prior by
  that weight. Two games at 2100 aim at 1583; twenty aim at 1905; the weight is
  capped at 0.9 so the prior never fully disappears.
- Panel: `· prov` instead of `· acct` under 20 games in the class, with the real
  published number in the tooltip. The games count rides along in the six-hour
  cache, so a reload does not un-shrink it.
- The published rate now also survives a stale cache: the old code only restored
  `ratings` on a fresh entry, so a stale one fell through to the network.
- 140 tests: weight monotonic and capped, two games under the settled value, zero
  games all prior, garbage in null out.

## 1.21.1 — 2026-11-25

Softened 1.21.0's claim. "Worker timers are not batched the same way page timers
are" is folklore: practitioners repeat it, no official document states it, and
the honest position is that the worker is a best-effort wake-up while the lag
check is the guarantee. README and `docs/research.md` now say that, with the
stage schedule Chrome does document.

## 1.21.0 — 2026-11-25

AFK in a hidden tab, which is how AFK actually runs.

- **Chrome batches a hidden tab's timers to about one per minute.** With AFK on,
  `pauseWhenHidden` is off on purpose, so the 2 s scan and the move delay come
  back late while chess.com's clock keeps counting. Nothing in the panel said
  so: it looked like the board had stopped taking moves.
- A 1 s worker ticker now pings the page while the tab is hidden, since worker
  intervals are not batched the same way page timers are. Best effort by
  nature — the browser sets the rules — but it is the only wake-up left when the
  main thread is starved.
- The scan tick measures its own lag. More than 1.8Ã— late (or 2.5 s, whichever
  is bigger) while the tab is hidden sets `state.throttled` and the panel foot
  says `tab hidden · timers batched`. The report text carries it too. Detection
  is exact; the ticker is the mitigation.
- A test for the rule: a minute for a 2 s tick is throttling, 2.4 s is jitter, a
  visible tab is never throttled. 140 tests.

## 1.20.0 — 2026-11-25

Time management that reads the clock instead of the config.

- **The search was bounded by the setting, never by the clock.** `moveTimeMs`
  came from `phaseMoveTime` and the watchdog waited `movetime * 6 + 6000`, so
  with 4 s on the clock the engine could still be thinking after the flag fell.
  `clockBoundMoveTime` caps the search at a fifth of what is left (never above
  the configured value, floor 150 ms) and `searchBudgetMs` now caps the deadline
  at half the clock, so a dead engine is noticed while there is still time to
  click.
- Measured why it matters: 57,340 blitz moves from the public archives, 2.6%
  played with under 5 s left — about one such move per game.
- Three tests for the bounds, including that a healthy clock changes nothing.
  139 tests.

## 1.19.2 — 2026-11-25

Measured the thing 1.19.0 assumed: a destroyed NNUE worker is ready again in
206, 205 and 306 ms on the live analysis page, shim fetch and wasm compile
included. Recovery is cheaper than a stalled search by two orders of magnitude,
and `docs/research.md` now records it.

## 1.19.1 — 2026-11-25

`destroy()` left `ready: true` behind. The next search posted into a null worker
and waited out the whole budget for an answer that could not come — the same
failure the 1.19.0 recovery exists to catch, arriving through the front door.
Found while measuring a rebuild in the browser: `boot()` reported ready in 3 ms,
which is not a wasm compile, it is a lie. Destroy now clears `ready`, `booted`
and the option cache, and a test pins it so a destroyed engine cannot pretend.
136 tests.

## 1.19.0 — 2026-11-25

The engine can now lose a worker and come back inside the same move.

- **A worker that died after booting kept `ready` true.** The UCI handshake had
  said readyok, so `ensureReady` returned immediately and every search after the
  crash waited out the whole budget (6–40 s) before the watchdog noticed. On a
  3-second clock that is the game. `#recover` now kills the worker, drops the
  ready flag, settles whoever was waiting and boots a replacement in the
  background, so the next scan finds a live engine instead of paying a
  handshake mid-move.
- The stall watchdog uses the same path: it stays responsible for unblocking the
  caller, and `#recover` rebuilds instead of leaving `worker: null` for the next
  `ensureReady` to discover.
- Two recoveries per crash cluster, cleared by the next readyok: a worker that
  cannot start at all must not spin.
- Test with the fake worker: kill it after readyok, the engine is not ready any
  more, and a fresh worker is spawned and handshaking. 135 tests.

## 1.18.2 — 2026-11-25

The measurement behind 1.18.1, recorded so the claim does not rest on a hunch:
661 rapid games from the October leaderboard, 521 of them (79%) ended with the
board untouched — 318 resignations, 195 flags, 5 agreed draws, 3 abandonments.
`docs/research.md` now says so, next to the reason it mattered.

## 1.18.1 — 2026-11-25

The rematch never fired after a game that ended on the clock, which is the
normal way a session ends at night.

- **Game over was only read when the position changed.** `runScan` checked
  `scanned.gameOver` inside the `if (changed)` branch. A flag fall or a
  resignation does not move a piece, so the check never ran: the script sat on
  the last position, `gameOverSeen` stayed false, and `queueRematch` — which is
  called from that same branch — was never reached. The modal is now read on
  every scan, before the changed/unchanged split. This is the likeliest reason
  the session "stopped" mid-game in the first place.
- **The 1.18.0 watchdog could fire into a finished game.** It is now gated by
  `autoArmDecision`, which refuses a finished board, and `playNow` refuses too,
  because a timeout leaves the last analysis and the last turn still on screen.
- A jsdom test for the modal itself (visible modal â†’ game over, hidden modal â†’
  not), and the decision helper is tested case by case. 134 tests.

## 1.18.0 — 2026-11-25

Auto-play could stop mid-game and never say why, and the panel could show no
pace while the moves were paced. The stalls first.

- **A swallowed click ended the session.** `playMove` paused auto-play the first
  time chess.com did not register a move. An ad overlay, a promotion dialog that
  painted late or a board still animating is a *transient*, not a broken board.
  It now re-arms the same analysis up to three times (0.9 s, 1.8 s, 2.7 s) and
  stops on the fourth miss with `the board is not taking moves`.
- **A rejected coordinate returned silently.** When `executeMoveOnBoard` failed,
  `playMove` returned false with no warning, no retry and `state.analysis` still
  set, so the 2 s tick skipped the rescan and the position sat there. Every
  failure path now lands in the retry.
- **Nothing noticed a dead loop.** The 2 s tick also checks: auto-play on, our
  turn, a fresh analysis, no auto timer and no retry timer — then arms the move.
  That is the watchdog for the stall nobody predicted.
- **A takeover takes two scans.** One scan can see the board mid-paint and accuse
  you of moving when the script's own click was late; it now confirms the same
  position twice before pausing. The rule is otherwise unchanged: real clock,
  certain turn, ply advanced, grid not the one we produced.
- **The panel names the pace source.** It showed `–` while a fresh profile was
  paced by its class default, and `learned` even when the learned sample came
  from another time class. `paceAnchorFor` is now the single answer — acct,
  learned, class or none — and the row prints it next to the milliseconds.
- Five tests for `moveRetryPlan`, one for the anchor sources. 132 tests.

## 1.17.0 — 2026-11-25

Pace, third pass: the learned sample was still class-blind, and the rapid number
was finally measured on chess.com instead of borrowed.

- **The learned median was one bucket for every time class.** The published
  median has been per class since it was written, but the locally learned one was
  stored under `chess-wraith-pace-v1:<user>`, so a bullet rhythm learned in
  1-minute games could pace a 10-minute game — the same failure as the double
  scaling fixed in 1.16.0, one layer down. The key now carries the class
  (`…:<user>:bullet`), and a class with no history falls to its class default
  instead of to another class's rhythm. Old samples are left in the old key and
  ignored: forty moves rebuild the profile in one game.
- **Rapid measured, not inherited.** October 2026 rapid leaderboard, top 50, one
  month of games: eight of twelve sampled players had rapid games, 3,000+ moves,
  median of per-player medians **4.3 s** (2.0-13.5 s). The default stays 5.5 s
  for a fresh profile because that sample is the strongest end of the ladder.
  The same dump validated the class boundaries the code uses (60/30 s bullet,
  180/300 s blitz, 600/900 s rapid).
- One test for the new key, and the research note that backs the numbers.
- 129 tests.

## 1.16.1 — 2026-11-25

Wording, not behaviour: 1.16.0 said the three class medians were measured on
chess.com. Bullet and blitz were (328 games from the public archive); rapid was
the Lichess cross-check, because that sample contained no rapid games. The
comment, the README row and the note under 1.16.0 now say which is which.

Also unwrapped the `AGENTS.md` line that had run past the column.

## 1.16.0 — 2026-11-25

Pacing: the account's own rhythm was being scaled twice, and a fresh profile had
no class to stand on.

- **Double scaling.** The published median is fetched per time class, so it is
  already the bullet or rapid number. `computeDelay` then multiplied it by the
  clock (Ã—0.5 under two minutes, Ã—1.15 from ten) again: a bullet account whose
  own games average 700 ms was played at 350 ms, half its own rhythm — exactly
  the gap a fair-play check compares against the account's history. A
  class-scoped baseline now skips the clock multiplier; the locally learned
  sample, which is class-agnostic, still scales.
- **A fresh profile opened rapid games at blitz speed.** With no published and
  no learned baseline, a 10-minute game used the generic 700–1600 ms window, so
  the first moves came in around 1.4 s. Now the fallback is the class median —
  bullet 0.7 s and blitz 1.6 s measured on chess.com, rapid 5.5 s from the
  Lichess cross-check — and the band sits on it. Daily and unknown classes keep the generic window.
- Six tests: the skipped multiplier, the scaled learned sample, the unchanged
  class scale, the class table and the rapid default. 128 tests.

## 1.15.0 — 2026-11-25

Promotion: the one move that used to be clicked blind.

- After the drop, the script slept 95–175 ms, looked **once** for
  `.promotion-window .promotion-piece` and clicked if it was there. On a slow
  board the dialog is painted later than that; the click went nowhere, the move
  never registered, the opposite-gesture retry dragged the pawn again onto the
  same square and the session ended in a pause. Promotions are rare enough that
  it never showed up in the games that were tested.
- `awaitPromotionPiece` polls eight times, 120 ms apart (~1 s), and the click is
  re-issued once if the dialog is still on screen 220 ms later — cheaper than a
  whole move retry.
- The lookup no longer throws when there is no `document` (tests, workers).
- Five tests for the poll: late dialog, already-open dialog, never-open dialog,
  single attempt, and the selector it builds. 122 tests.

## 1.14.0 — 2026-11-25

AFK: the one path that parked a session on a dialog nobody was going to press.

- **A declined rematch used to end the session silently.** After the click the
  script marked the rematch as tried and never looked again, so when the
  opponent had left, chess.com kept its `Rematch` button on screen forever and
  auto-play sat there. Now, twelve seconds later, it takes the next button the
  dialog offers — `New 5 min` and friends — skipping the one already pressed, up
  to three attempts before it stops out loud (`rematch declined; AFK stopped`).
- **A late dialog is not a miss.** When the game-over modal is not painted at
  the moment the delay expires, it looks three times, four seconds apart, before
  calling it a miss.
- **A stale retry can no longer kill the next game**: `onNewGame` clears the
  armed timer, which otherwise fired mid-game, set `rematchTried` and left the
  following game over without a rematch.
- The debug API gains `rematchButton(skip)`, which is how the picker was
  verified against a synthetic game-over dialog.
- Two tests for the skip list and the retry window. 117 tests.

## 1.13.0 — 2026-11-25

A real engine bug, found while proving the 1.12.0 timings against a bare FEN.

- **An empty move list analysed the starting position.** `#runNow` asked
  `job.uciMoves ? …`, and the field is always an array, so a snapshot with no
  readable move list (a board joined mid-game, a position without history) sent
  `position startpos` and the engine answered for the opening. On the analysed
  endgame FEN it suggested `Nf3`, a move that does not exist there; auto-play
  then clicked, the click did nothing and the session paused. Now the position
  comes from the FEN unless there is at least one move to replay.
- `analyze()` also refuses a request with neither a FEN nor moves instead of
  sending `position fen undefined`.
- Two tests for both branches; the old assertion that encoded `startpos` for an
  empty history was corrected. 115 tests.

## 1.12.0 — 2026-11-25

Review of the search and of the update row.

- **Search time follows the phase.** An opening move does not need the full
  700 ms and the ten-man endgame is where the half-pawn decides the result, so
  the request is scaled by material: 0.85Ã— in the opening (first 16 plies, full
  board), 1.15Ã— at 11–16 men, 1.35Ã— at 10 men or fewer. The watchdog budget is
  derived from the same number, so nothing waits longer than before.
- **`checked` reads like a sentence**: `just now`, `5m ago`, `3h ago`, `3d ago`
  instead of `4320m ago` after a long break.
- The debug API gains `phaseTime(fen, ply)`, which is how the scaling was
  verified against the live build.
- Three tests for the phase scale, the budget bounds and the age text. 113 tests.

## 1.11.0 — 2026-11-25

The update pill now shows up on its own; it used to depend on a timer that a
background tab freezes.

- **Checks happen at the moments that matter**, not only on the six hour timer:
  on boot (four seconds), when the tab becomes visible again, when the window
  regains focus and when the network comes back. `UPDATE_RECHECK_MS` (five
  minutes) keeps those three events from becoming a burst, and a manual click on
  the row still forces a check.
- **The last answer is cached** in `chess-wraith-update-v1`, so opening the panel
  after a reload shows `UPDATE vX.Y.Z` immediately instead of four seconds later.
- A throttled check used to have no return value at all; it now reports that it
  skipped, which is what the live verification reads.
- One test for the throttle window (`updateCheckDue`). 110 tests.

## 1.10.0 — 2026-11-25

Review of the input path: one real failure mode, one timing assumption.

- **The move retry always clicked.** Chess.com has a Move Method setting (drag,
  click or both), so an account set to drag-only loses every click: the first
  attempt had a 35 % chance of being a click, and when it failed the retry
  clicked again. Now the first gesture is chosen as before and the retry uses
  the other one, which is what makes drag-only and click-only accounts work.
- **The board was checked once.** A board that paints 400 ms late was read as a
  failed move and got retried, which is the one path where a second gesture
  could be sent to a board that already moved. It now looks twice before
  calling the move lost.
- `tests/unit/input.test.js`: square geometry (both orientations, jitter staying
  inside its own 100 px cell), a board too small to click returning nothing, and
  the retry invariant. 109 tests.

## 1.9.1 — 2026-11-25

- `docs/research.md`: the PubAPI rate-limit rule quoted, and why the pace fetch is
  serial (two requests, six-hour cache, twenty-minute backoff on `429`).

## 1.9.0 — 2026-11-25

Three checks that can only fail on a real page, and two pace bugs found by
asking what the cache was actually doing.

- **`selftest()` now covers eleven checks**, not eight: the `%clk` parser is run
  against the exact token shape chess.com writes (a silent break would leave the
  delay on a fixed window), the delay is asserted inside 250–9000 ms for the
  current settings, and the settings key is checked to be the scoped one. That
  is the part of the script a unit test cannot see.
- **The 20 minute archive backoff never worked**: an error entry is written
  without `at`, and `readPaceProfile` rejected anything without `at` before it
  looked at `retryAt`. Every failed fetch was retried immediately.
- **One timeout per request** instead of one 8 s signal shared by this month and
  last month, which left the second request whatever the first had not spent;
  and a click during an in-flight fetch no longer starts a second download.
- The pace constants moved into `src/55-pace.js`; they lived in boot, so the
  standalone pace harness could not see them and the cache silently threw.

## 1.8.1 — 2026-11-25

- The published-pace cache is now per account **and per time class**. A player
  who alternates bullet and blitz was re-downloading the same half megabyte of
  PGN on every switch, because the single entry was keyed only by account.
- One test for the key, and the pace harness now resolves the signed-in name the
  same way the page does. 103 tests.

## 1.8.0 — 2026-11-25

The pace anchor stops averaging the opponent into your own rhythm.

- **Own colour only**: a chess.com PGN carries both players' `%clk`, and the old
  parser summed the two. The headers name White and Black, so the profile now
  takes the account's side only. On the live archive: 1.7 s (1492 of its own
  moves) instead of 1.9 s (2974 mixed moves).
- **Newest games first**: the archive is oldest-first, so reading the first 40
  games anchored a returning player to a season they have already left. The loop
  now walks from the newest game backwards.
- A name learned after boot (navbar painted late) also triggers the pace fetch,
  not only the settings swap.
- Two tests: colour filtering with a fixture where White and Black think 20 s and
  2 s, and recency (a month of clockless games followed by one recent game).
  102 tests.

## 1.7.2 — 2026-11-25

Settings stop belonging to the browser and start belonging to the account.

- **Per-account settings**: `chess-wraith-settings-v1:<username>`. A second
  account on the same machine no longer inherits the first one's depth, slack,
  delay or theme. One-time migration copies the old global key into the account
  that is signed in, so an existing install keeps its tuning. Anonymous keeps
  the global key.
- **The signed-in name no longer depends on the navbar having painted**: it is
  read from `#user-username-component` / `.user-username` / `.profile-username`
  and, failing that, from `window.chesscom.user.username` (or the navigation
  config). A late name is adopted mid-session instead of leaving everything on
  anonymous.
- The pace row is clickable: it re-reads the account's public games instead of
  waiting out the six-hour cache, the same way the rating row already did.
- Five tests: key scoping, name sanitization, navbar vs session-object detection,
  isolation between two accounts, and the migration. 100 tests.

## 1.7.1 — 2026-11-25

A six second pace is honest until the clock is not.

- The published median is now capped at a eighteenth of the remaining clock
  (`min(ms, max(280, clockMs / 18))`, under the same low-clock setting). With ten
  minutes left nothing changes; with forty seconds the account moves like a
  person in time trouble instead of flagging while thinking six seconds per move.
- One test: ten minutes keeps the rhythm, forty seconds keeps an eighteen-move
  tank, nine seconds becomes a scramble and never zero.

## 1.7.0 — 2026-11-25

The pacing stops being a default and becomes the account's own measured rhythm.

- **`src/55-pace.js`**: chess.com writes `%clk` on every move of a finished game,
  so a public archive says exactly how long the account thinks. The script now
  reads the last month of the same time class, drops premoves (0 s) and
  disconnects (over 150 s), takes the median of 30+ moves and uses it as
  `baselineMs` before the locally learned sample exists. Cached six hours per
  account, one request, never for an anonymous tab.
- **Measured what a human pace actually is** (328 games, three 2700+ accounts):
  bullet median 0.70 s (p90 2.3 s), blitz median 1.60 s (p90 8.9 s). A fixed
  400-700 ms think time is not neutral: it is faster than a grandmaster's median
  blitz move. That is the number the account anchor fixes.
- The Session row now reads `1.6s · acct` or `1.6s · learned`, so it is obvious
  which baseline produced the delay, and `copy report` prints it.
- Four tests for the parser and the sample floor: per-side deltas, book moves
  excluded, premove, stall, class filter, 30-move minimum. 95 tests.

## 1.6.8 — 2026-11-25

`copy report` printed `slack undefined cp`.

- The report read `cfg.slackCp`, a setting that never existed; the panel calls it
  `humanSlackCp`. It now prints the real number and the guard's session boost
  (`slack 40+15 cp`), so the one line that explains the move choice is true.

## 1.6.7 — 2026-11-25

The engine stops being the untested part, and a bug report becomes one click.

- **A fake-worker harness for the engine** (`tests/unit/engine.test.js`): the
  real class boots against a stub Worker, so the UCI handshake, the hash and WDL
  options, `UCI_LimitStrength`/`UCI_Elo` on the NNUE build, `position startpos
  moves`, and a queued search that must send `stop` are all asserted. Four tests
  that would have caught a handshake that never says readyok.
- **`copy report`** in the Info tab: version, engine and mode, ply and turn
  certainty, the account's rating and the effective Elo, the live settings and
  the current warning, straight to the clipboard (textarea fallback if the page
  denies it). The panel's text is not selectable, so the old way was retyping.
- **Two more DOM fixtures**: a mid-game scan (ply, SAN history, whose clock runs,
  clock seconds) and a flipped board read from the other side. 90 tests.
- `docs/research.md` now records why the lite single-threaded build is the only
  honest choice: a userscript cannot make chess.com cross-origin isolated, and
  the full build is ~94 MB.

## 1.6.6 — 2026-11-25

A move that failed to register used to fail silently.

- **A rejected `playMove` promise is caught.** When chess.com ignored a click
  the rejection was unhandled: auto-play stayed on, no timer was armed, and the
  panel said "playing" while nothing played. The failure now surfaces in the
  status line and the scan loop resumes.
- `ChessWraith.step()` and the hotkey path no longer leak an unhandled rejection.

## 1.6.5 — 2026-11-25

The selector layer stops being the untested part.

- **jsdom fixtures of chess.com's own markup.** `tests/unit/dom-board.test.js`
  builds a real board (`div.piece.wp.square-52`, the `square-{file}{rank}`
  convention), a move list with figurines and a spare-pieces tray, then reads it
  back through the shipped reader: start position, a dragging piece invalidating
  the snapshot, promotion/spare pieces excluded, `e4 e5 Nf3` parsed in order.
  87 tests (was 83).
- **A daily canary** (`canary.yml`) fails when jsDelivr stops serving the pinned
  tag, when either engine file 404s, when the release is missing an asset, or
  when `ENGINE_MIRROR` drifts from `package.json`. A green release with a dead
  engine URL is the failure this catches.

## 1.6.4 — 2026-11-25

Two things the panel could not tell you, and one it was lying about.

- **A 1-minute game after a 10-minute one was being played as rapid.** The peak
  clock only ever grew, so once the session had seen a 600-second game every
  later game was scaled and anchored as rapid. Both the peak and the opponent
  tempo now reset when a new game starts, and the anchor is renewed the moment
  the clock changes time class.
- **`ChessWraith.selftest()`.** One call returns eight checks - version, board,
  tracker, engine, panel bindings, storage, rating and update - each with a
  detail string. A bug report is now a list of facts.
- **The rating row refreshes.** Clicking it asks the profile again instead of
  waiting out the six-hour cache, and a request already in flight is not
  duplicated.
- 83 tests, unchanged.

## 1.6.3 — 2026-11-25

`npm run ship` passed each word of the release title through a shell. It now
spawns npm through its JavaScript entry point, so arguments keep their exact
boundaries and the deprecation warning about shell concatenation is gone.

## 1.6.2 — 2026-11-25

- **A failed rating request no longer retries on every reload.** chess.com's
  PubAPI docs say serial access is unlimited but a throttled answer is possible
  (`429`), so a failed fetch now stores a retry time fifteen minutes out. The
  last good ratings stay in use meanwhile.
- **`npm run ship <x.y.z> "<title>"`.** One command: prepare, full check, commit,
  tag, push, `gh release create`, then poll jsDelivr until both engine files are
  served. It never tags when a check fails; the working tree and GitHub stop
  drifting apart.
- 83 tests, unchanged.

## 1.6.1 — 2026-11-25

People get slower as a session goes on; the delay now does too, 2% an hour
capped at 6% after three hours (the same drift `nitro-wraith`'s typing model
uses, from de Jong et al. 2020 on time-on-task). 83 tests.

## 1.6.0 — 2026-11-25

The rating is no longer a number you type. It is the account's own.

- **Anchor: the signed-in account.** Once per six hours the script reads
  `api.chess.com/pub/player/<user>/stats` (public, CORS-enabled, measured from a
  chess.com tab on 2026-11-25) and keeps the rating for every time class. The
  clock on the board picks which one applies, so the same account is anchored at
  its rapid rating in a 10-minute game and its blitz rating in a 3-minute one.
  The panel shows `1840 blitz` and `Playing at 1840 · acct`.
- **The ceiling is the account.** `effectiveElo` lets the engine drift 75 Elo
  below and 25 above the published rating instead of aiming 130 above whoever is
  across the board. `Target Elo` in Tune still exists as a manual override; `0`
  (the new default) means "my own". No rating, a blocked request or a signed-out
  browser falls back to the manual value, then to 1500.
- **The guard survives reloads.** The extra slack earned from playing above the
  account's ACPL band is saved per username, so a fresh tab does not forget it.
- **The clock sets the pace.** Bullet games play at half the delay, blitz at
  0.78, rapid and longer at 1.15, on top of the per-account learned median; a
  forced move (exactly one legal reply) is played at 45% to stop the script from
  thinking for three seconds in an obvious position.
- 82 tests (was 78); two new files: the rating normalizer and the account test.

## 1.5.4 — 2026-11-25

The Info tab's Build card showed `–` for its own version: the new Updates card
reused `data-el="build"`, and the second binding won.

- The Updates card row is `installed`, and a unit test now fails when any two
  elements in the panel share a `data-el` name.
- 78 tests (was 76).

## 1.5.3 — 2026-11-25

Two things that only show up on a release day.

- **A cold tag is not a broken engine.** The NNUE worker now gets a 6.5 s
  handshake deadline and one silent retry before the script settles for the 2019
  build. The first request for a just-published tag can 404 while jsDelivr warms
  the edge, and the old code paid for that with the whole session.
- **A slow answer is not a stuck panel.** Both update sources are asked at the
  same time with a 10 s abort, and the higher version wins: `@latest` is fast but
  stale for hours, the release API is exact but rate-limited.
- 76 tests, unchanged.

## 1.5.2 — 2026-11-25

The pill said `UPDATE 1.5.1` and ate the header: the title rendered as
`CHESS WRA…`.

- The pill shows only the version next to its arrow, and the tooltip and
  `aria-label` carry the full sentence.
- 76 tests, unchanged.

## 1.5.1 — 2026-11-25

`@latest` on jsDelivr kept answering `1.4.2` for minutes after 1.5.0 was tagged,
so a copy that had just been released was told it was up to date.

- The update check asks the GitHub release API first (immediate) and falls back
  to the jsDelivr `@latest` copy of `package.json` when that fails.
- 76 tests, unchanged.

## 1.5.0 — 2026-11-25

Two changes: the panel now tells you when there is a newer release, and there is
no longer any way to make it play like an engine.

- **Update pill.** On boot and every six hours the panel reads
  `cdn.jsdelivr.net/gh/ezurinho/chess-wraith@latest/package.json` (GitHub's
  release API as the fallback) and shows `UPDATE vX.Y.Z` in the header when the
  latest tag is newer. Clicking it downloads the latest release; the Info tab has
  the installed/latest/checked rows, a `check now` button and a link to GitHub.
  `versionNewer()` never treats an unparseable answer as an update.
- **One mode: legit.** The `adaptive`/`gm`/`club`/`casual`/`full engine` presets
  are gone, along with the deliberate-miss dice. The header shows a static
  `LEGIT` chip, the rating sits ~130 Elo above the measured opponent (your
  target Elo when there is none), and the slack floor of 40 cp means not even a
  slack setting of zero asks Stockfish for its raw best line.
- 76 tests (was 72): `tests/unit/update.test.js` covers the version comparison
  and the pinned update URLs, and the selection tests now assert the single
  legit contract instead of the removed presets.

## 1.4.2 — 2026-11-25

CI caught a flaky assertion in the pace test, and the flake was the feature
working badly: the account band clamped a uniform draw, so a session's median
sat wherever the clamp put it.

- The delay is now drawn around the account's own baseline (0.78–1.22Ã—, median
  on the baseline) instead of being clamped into 0.65–1.5Ã—, which piled mass on
  both edges and let the median drift past 2 800 ms on a 2 000 ms account.
- The test asserts the median lands within Â±10% of the baseline.
- 72 tests, five consecutive green runs.

## 1.4.1 — 2026-11-25

The engine reporting `readyok` cleared every warning, including the two that
explain why auto-play just turned itself off.

- The guard messages (`paused: …`, `another tab is playing`) survive the engine
  boot; a normal warning still clears.
- The footer says `second tab · passive` while the lease belongs to another tab.
- 72 tests, unchanged: the fix is in the wiring, not in the pure helpers.

## 1.4.0 — 2026-11-25

Three ways a bot gets caught that have nothing to do with move quality: it plays
after a human took over, two tabs drive the same board, and the account plays
far above its own rating. Each one now has a guard, and the panel shows the
numbers behind them.

- **Takeover detection.** A move that lands on our turn without our click pauses
  auto-play and says `paused: manual move detected`. It only fires on a board
  with a real clock, a certain turn and a ply that advanced by exactly one, so
  the analysis board never triggers it.
- **One tab per board.** A `localStorage` lease is renewed every 3 s; a second
  tab goes passive with `another tab is playing`, and closing a tab releases the
  lease on `pagehide` instead of leaving the board locked.
- **Accuracy guard.** `acplBand(elo)` is the ACPL a human at that rating loses
  per move. After 15 assessed moves, `acplGuard()` raises the slack 12 cp at a
  time (cap 160) when the account is under 45% of its band, and gives it back
  when it is over twice the band. The boost is per session: the saved setting is
  never rewritten.
- **Denser panel.** A target strip with the accuracy band and a fill bar, session
  rows for your pace, their tempo, games played and time left, and an account
  card with the signed-in user, rating, session length and current guard.
- 72 tests (was 53); the 19 new ones live in `tests/unit/guards.test.js`.

## 1.3.1 — 2026-11-25

A session with no end is the one shape that is hard to explain away, and the AFK
loop had none.

- **Session cap.** The AFK loop stops after 15 games or 3 hours, whichever comes
  first, and says which one it was. Both live in `CONFIG`
  (`sessionMaxGames`, `sessionMaxMs`); zero disables either half.
- `sessionLimit()` is pure and tested on both halves, the zero cap and the
  missing-values case.
- 53 tests (was 49).

## 1.3.0 — 2026-11-25

The engine the README promised and the engine that ran were not the same one.
This release makes Stockfish 19 NNUE actually boot, and makes the pacing depend
on the account and the opponent instead of only on a fixed window.

- **NNUE was never failing to load: it was asking for the wrong file.** The
  build does not request `stockfish.wasm`; it builds a name from
  `self.location.href` plus a content hash, so the request looked like
  `https://www.chess.comhttps://www.chess.com/554211df-…` and the old shim --
  which matched on `.wasm` -- never fired. The shim now answers every request
  that is not the engine's own script with the wasm from the mirror.
  Measured in Chrome on chess.com: `uciok` in 111 ms, 1,285,348 nodes in
  1,657 ms with MultiPV 3 and WDL on (â‰ˆ776 kN/s, depth 18). The JS build stays
  as the documented fallback for a blocked worker or a cold cache.
- **The NNUE verdict is no longer sticky.** A successful boot clears the
  seven-day skip marker, so a fix ships to browsers that had cached the old
  failure.
- **Pace is account-based.** Settings stay global; the opening memory and a new
  rolling median of this account's own think times are stored per signed-in
  username. Once there are six samples, a move is kept inside 0.65Ã—–1.5Ã— of the
  account's own rhythm, so the same account does not play like two people.
- **Pace follows the opponent.** The gap between our move landing and theirs is
  their think time; the delay never drops below 35% of it (capped at 3.2 s),
  because answering a ten-second opponent instantly is a pattern on its own.
- **A hand on the board wins.** A pointerdown outside the panel defers the
  pending move for two seconds, twice; after that the script stops and says
  `paused: your hand is on the board`.
- Panel: the Session card shows the account and your learned pace next to the
  opponent's tempo.
- 49 tests (was 37): the wasm shim against the real garbage URL, the pace band,
  the opponent floor, and the board parser's pure helpers.
- `tools/release.js` now also moves `ENGINE_MIRROR` to the new tag and CI fails
  when the mirror, the package, the header, the README badge and the CHANGELOG
  disagree.

## 1.2.0 — 2026-11-25

A review against the live site found seven ways the script could be confidently
wrong. This release makes the wrong cases visible instead of silent.

- **The turn is evidence, not a default.** The tracker now records where the
  turn came from (`start`, `moves`, `ply`, `clock`, `highlight`, `override`,
  `assumed`). When it is only a guess, the panel says `turn not readable; not
  playing` and neither auto-play nor Step will move a piece. Previously a
  mid-game attach with no move list and no clock assumed White to move, which
  meant the eval and the suggested move belonged to the other player, and a
  click during the opponent's turn became a premove.
- **Move lists without `data-ply` are read.** chess.com also renders moves as
  `.node` rows inside `wc-simple-move-list`; those are now parsed in DOM order,
  so the exact path (full UCI history, exact halfmove clock) works there too.
- **`onlyMyTurn` is honoured.** Off, the script plays both seats; on (default),
  it only moves its own side.
- **A theme click no longer kills the analysis.** Settings are split in two:
  style, target Elo, depth and movetime restart the search; theme, collapse,
  pacing, line count and switches only save and repaint.
- **The collapsed panel stays collapsed** across reloads; the setting was saved
  but never applied on mount.
- **Search watchdog.** A worker that accepts `go` and never answers used to leave
  the panel saying `thinking` forever, with the 2 s scan loop waiting on it. The
  engine now sends `stop` after `movetime * 6 + 6 s`, and if the answer still
  does not arrive 2.5 s later it drops the worker, reports it and reboots.
- **The engine is pinned to a release tag**, not `@main`: the bytes executed
  inside chess.com must not change without a tag. The NNUE verdict is cached for
  seven days per mirror, so the four second handshake that can only fail is paid
  once a week instead of on every page load. `ChessWraith.retryEngine()` clears
  the verdict.
- **AFK button search is scoped** to the game-over dialog, where `new game`
  cannot hit the site navigation.
- Dead code removed: the no-op resize handler, the unwritten search counters and
  the unused `bestSan` branch.
- 37 tests (was 29): turn certainty per source, the search budget, the NNUE
  verdict cache and the README version badge.
## 1.1.0 — 2026-11-25

The interface is now the NITRO WRAITH system, and the session can run unattended.

- **Panel rebuilt** on the same design language as nitro-wraith: one token block,
  six themes (Carbon, Aurora, Sunset, Ice, Violet, RGB) behind a single
  `data-theme`, an icon rail with Live / Tune / Info, cards with an accent spine,
  a big eval-and-best hero, a session card and a footer line. Motion is limited
  to state (boot, pulse, bump, scan) and dies under `prefers-reduced-motion`.
- **AFK** (`Alt+Shift+F`, chip in the header): after a game ends it waits a
  human pause (1.7–4.2 s, 12% of the time 5–9.5 s), presses Rematch or the
  shortest new game it can find, and re-arms auto-play when the next board
  appears. It stops and says so if no button is offered.
- **Keep-alive**: optional near-silent AudioContext tone so Chrome treats the
  tab as active; the panel shows `on`, `blocked` or `off` instead of pretending.
- **Play while hidden**: the pause is now a switch, off by default.
- 29 unit tests (was 22): rematch selection, disabled buttons, delay windows,
  hostile configs and button text normalisation.

## 1.0.3 — 2026-11-25

- The debug API is no longer a global by default. chess.com's own analysis of
  cheat clients lists "global scope audits" as a detection angle; `window.ChessWraith`
  is now exposed only with `?cw=1` in the URL or
  `localStorage['chess-wraith-debug'] = '1'`. The panel, auto-play and engine are
  unaffected.

## 1.0.2 — 2026-11-25

A code review turned up three things the previous release claimed but did not
do. All three are fixed, and the play itself is closer to a person.

- **The styles never weakened the engine.** `mode.includes('19')` is true for
  "Stockfish 2019 JS", so the fallback took the NNUE-only option path and every
  preset played at full strength. A real `nnue` flag now selects the branch, and
  the fallback maps the target Elo onto `Skill Level` (1320 â†’ 0, 3190 â†’ 20).
- **Adaptive mode never measured the opponent.** The loss was read from
  `state.analysis` after it had been cleared, so `oppCpLosses` stayed empty and
  the estimate was always 1500. Measurement moved to the moment the new position
  is evaluated, which is the only point where both evaluations exist.
- **Dead code removed:** `turnOverride: cfg.sideOverride === 'auto' ? 'auto' : 'auto'`.
- **Deliberate misses:** the Casual preset now misses 12% of the time and
  Adaptive 5%, capped at 2.5Ã— the slack, never throwing away a forced mate. Club
  and GM stay clean.
- **Opening variety:** the first two plies are remembered in localStorage and a
  first move repeated three times in six games is down-weighted to 28%.
- **Time from the position, not only the clock:** the gap between the top two
  lines moves the delay (Â±18–28%), checks add 12%, captures come 8% faster, and
  3.5% of moves get a rare second thought 1.45–1.95Ã— longer.
- **Panel:** live ACPL for your own moves, opponent estimate and the target Elo.
- 22 unit tests (was 16), including the Eloâ†’skill map, adaptive targeting, miss
  rate, repeat penalty, gap-driven delay and the rethink cap.

## 1.0.1 — 2026-11-25

Verified against the published mirror (jsDelivr) on the live chess.com analysis
board, which exposed two real defects:

- The NNUE build never answers `uci` inside a userscript blob worker (it loses
  the script URL it needs to locate `stockfish.wasm`), so the engine stayed
  "starting" forever. The script now asks twice, waits four seconds, and falls
  back to the bundled Stockfish 2019 JS build, which is what actually runs.
- Panel buttons were one pixel family too wide for the header at 286 px; the
  panel is now 304 px with a zero-minimum grid, so the settings button no longer
  sits on the border.

## 1.0.0 — 2026-11-25

First release.

- Local Stockfish 19 NNUE (WASM) running in a blob worker: no remote analysis
  service, no account data leaves the tab.
- Reads the chess.com board from the DOM: grid, orientation, ply/SAN list,
  last-move highlights, clocks, opponent rating, game-over modal.
- Panel in a closed Shadow DOM: evaluation, best move, three candidate lines,
  engine tag, depth, clock, auto-play state.
- Auto-play with human pacing: log-normal-ish delays inside your own window,
  capture/check nudges, low-clock speed-up, adaptive study phase, and a
  top-1 streak governor so it does not play the engine's first move forever.
- Move verification: after playing, the board is re-read and the move is retried
  once before auto-play pauses itself and tells you why.
- Safety pauses: game over, promotion dialog, premove on the board, low clock,
  hidden tab.
- Hotkeys: `Alt+Shift+A` auto-play, `Alt+Shift+M` play one move, `Alt+Shift+H`
  panel.
- Fallback engine (`stockfish.js`, no WASM) when the NNUE worker cannot start.




