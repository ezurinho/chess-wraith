# Round 1.164.0 research: Midnight Scoresheet, presets and a repo for everyone

Date: 2027-01-01. Version: 1.164.0.

## What the internet says about chess analysis UIs

The design pass looked at chess analysis products and UI notes on the public
web. The dates are the page dates or the crawl dates seen during the pass.

- **Plain-language verdicts and move classes.** Chess.com's Game Review and
  Insights pages (support.chess.com articles 8572705 and 8584089, updated
  2026-12-15; 8708970, 2025-06-21; 8705347) name moves in plain words
  (Brilliant, Great, Best, Excellent, Good, Book, Inaccuracy, Mistake, Miss,
  Blunder) and put the accuracy number next to a short sentence. Lichess
  features and analysis help pages describe the same pattern: evaluation,
  best move, lines and a graph of the game.
- **The graph is the spine of a review.** Terkea's Rematch design notes
  (terkea.github.io/rematch, docs 0054 and 0051) lay out a review around the
  evaluation graph with red-pen arrows, glyph badges and clickable graph
  points. Bestchessanalysisapp.com (2026-11-12), checkmatex.app (2026-08-25),
  kingdomofchess.com (2026-10-07), chessiro.com (2026-07-19 and 2026-07-31),
  chesslume.com (2026-06-17), skyboundchess.com (2026-09-09),
  auditchess.com (2026-09-04) and chess.rodeo (2025-11-14) all lead with the
  eval bar or the eval curve and a one-line read of who stands better.
- **Quiet tournament halls beat neon dashboards.** Draftscreens' Gambit
  template (draftscreens.com/templates/gambit) uses deep baize green, ivory
  cards, a brass accent, Playfair Display headings, Geist Mono for clocks and
  evals and DM Sans body text, with hairline ivory borders and no shadows.
  Sokosumi's Chess.com design breakdown (2026-12-17) notes Chess Sans at
  weight 800 for display. The Lichess design notes (getappdesign.md, 2026-10-06)
  describe a hue-driven dark theme with the board as the centrepiece.
  Chessdock (2026-11-30, plus its opening explorer), Chess Analyzer
  (chessanalyzer.xyz docs, 2026-12-08), Ironwood Chess, Decode Chess
  (threats, good moves, plans, piece function), Aimchess (tactics, endgame,
  advantage conversion, resourcefulness, time management, openings),
  Chessy (2026-12) and Walnut Chess (2026-12-23) repeat the same list of
  features a player expects: lines, arrows, threats, plans, stats by phase
  and a way to drill mistakes.
- **Ready-made choices help new players.** The same products ship modes or
  presets (speed classes, study vs play, coach levels) instead of asking a
  new user to tune twenty numbers before the first game.
- **Open-source overlays and skins.** GitHub projects such as
  11nawid/chess-com-best-move-overlay, xtdw/chess-tempo (2026-12-30),
  11nawid/chessbridge and ThatKidGlitchy/chess-hacks (skins, themes,
  multi-engine), and the Firefox add-on chess-com-analysis-arrows (2026-11-21)
  show that users like a small, readable panel with arrows and themes, not a
  wall of controls.

## What 1.164.0 changes

- **New visual identity: Midnight Scoresheet.** A full from-scratch rewrite of
  `src/80-panel-css.js`. Deep ink-blue ground, warm ivory ink, brass accent,
  oxblood danger and verdigris info. Serif display type (Georgia, Iowan Old
  Style, Palatino) for the brand, verdict and hero numbers; humanist sans for
  body text; mono for engine numbers and clocks. A brass ring knight mark, a
  brass rule under the header and a thin brass top edge, a solid brass plate
  under the active tab, folio cards with a brass diamond before every title
  and soft elevation with box-shadow only. No gradients, no glow, no uppercase
  labels, no `transition: all`; reduced motion turns animation off. All seven
  themes are restyled: carbon (default), paper (warm stock with a deep bronze
  accent), aurora, sunset, ice, violet and rgb. The RGB hue animation keeps
  its exact keyframes and speed control.
- **Eval graph key moments.** Small tick marks under the winning-chances curve
  mark each graded mistake (50 cp or more, gold) and blunder (100 cp or more,
  red) at the scored position where it happened, the same "click the steepest
  drops" read as a chess review graph. The graph aria label counts them, and a
  new game or idle state clears them.
- **Ready-to-use presets from the real feature list.** `PRESET_FEATURES` in
  `src/10-config.js` names 22 real features with kind, range and setting
  mapping; `PRESETS` ships `balanced`, `study`, `club`, `sharp`, `blitz` and
  `afk`. A preset may only set keys from the real list, and a feature left out
  keeps the `CONFIG` default, so new settings appear in every preset without
  editing the presets. `balanced` equals the defaults. `presetProblems` is the
  single validator; `applyPreset` and `loadSettings` apply the values (explicit
  saved keys still win); editing a covered setting turns the label to
  `custom`. Every preset stays inside the honest human band (`LEGIT` is
  unchanged).
- **Presets card in Tune.** The first card in Tune lists one button per preset
  with its name and blurb, shows the active name beside the title and updates
  every control after a click.
- **Generated preset docs.** `tools/presets.js` renders `docs/PRESETS.md` (the
  preset list and a full feature matrix with the inverted
  `pauseWhenHidden` setting shown as `play while hidden`) from the real code.
- **Repo agent check and action.** `preset_features` fails when a preset names
  an unknown feature, a value is out of range or `docs/PRESETS.md` is missing,
  stale or has no markers. The safe idempotent action `sync_preset_docs` (base
  0.62, title `sync the preset docs`) creates or rewrites the table and is
  dry-run aware. `docs/PRESETS.md` joins the quick cache files.
- **Repo for everyone.** `PROFILE` in `src/10-config.js` holds the public name,
  repo slug and neutral credit (`made by players`); update URLs, the engine
  mirror and the repo agent derive from it. The panel footer reads
  `PROFILE.credit` and no personal strings remain in the panel. The README
  adds a "Setup for a new user" section and a Presets section, and the repo
  agent section no longer points at a personal list of other repos.
- **Tests.** `tests/unit/round165.test.js` (11 tests) covers preset validation,
  the Tune view buttons and controls, saved presets and overrides, key moments
  on the eval graph, the preset docs and the agent sync action, the neutral
  profile and the real repo checks. Design-pinning tests move to the new brass
  accent and neutral credit. All 117 unit test files pass (871 tests).
