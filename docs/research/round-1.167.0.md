# Round 1.167.0 research: key-moment jumps and clock time-class preset match

Date: 2027-01-02. Version: 1.167.0.

## What the internet says about review shortcuts and time classes

The polish pass looked at chess review shortcut sheets, clock tools and review
guides on the public web. The dates are the page dates or the crawl dates seen
during the pass.

- **Next mistake is one key away.** Chess Analyzer's shortcut page
  (chessanalyzer.xyz/docs/shortcuts, v2.7.0, updated 2026-12-08) lists the
  standard keys: Previous move `←` or `K`, Next move `→` or `J`, First move
  `Home` or `↓`, Last move `End` or `↑`, and Next mistake, blunder or miss `N`
  or `Shift+→`. It ships Standard and Vim presets and a cheat sheet on `F1`
  or `?`. Chessda's review guide (chessda.com/guide/how-to-read-a-chess-game-review,
  read 2027-01-02) tells the reader to walk the game with the arrows or
  `←` / `→`, and Ironwood's expanded graph help
  (ironwoodchess.com/help/expanded-analysis-graph/, read 2027-01-02) offers
  click-or-drag selection plus Previous and Next controls.
- **Key moments are the moves worth looking at first.** RookSense's review
  help (rooksense.com/help/review-pgn, updated 2026-11-18) describes a review
  summary with per-side counts, "Key moments: the moves worth looking at
  first. Click one to open it", retry on the mistakes and an annotated PGN
  save. The same pattern is in the 1.165.0 review notes (RookSense and
  Chessiro): mark the drops, then let the player jump between them.
- **Time classes are the first choice a player makes.** Chess12's clock
  (chess12.com/tools/chess-clock, updated 2026-12-26) lays out the 2026 FIDE
  and USCF time-control standards: Bullet under 3 minutes, Blitz 3–10
  minutes (for example 3+2 or 5+3), Rapid more than 10 and under 60 minutes
  (for example 15+10) and Classical 60 minutes or more (for example 90+30).
  Tembrica's clock (timbrica.com/en/chess-clock, published 2026-04-16,
  updated 2026-12-31) ships seven standard presets from 1+0 to 90+30 across
  bullet, blitz, rapid and classical. That is the cutoff a preset match should
  use: the clock on the page names the class, and one click sets the matching
  engine pacing.

## What 1.167.0 changes

- **Clock time class and preset match.** `fideTimeClass(seconds)` in
  `src/20-utils.js` maps a clock to `bullet` (under 3 minutes), `blitz` (under
  10), `rapid` (under 60) or `classical` (60 minutes and up); a clock with no
  time has no class. `statusView` carries `clockPeak`, the highest clock seen
  this game, so a fresh game uses its real starting time. The clock card adds
  a `time class` row (`bullet`, `blitz`, `rapid`, `classical` or `–`) and a
  `use <class> preset` button when the active preset differs (for example
  `use rapid preset`). Clicking it applies that preset through the normal
  preset path (controls, saved settings, engine rescan) and the button hides
  once the active preset matches.
- **Key-moment jumps.** With the graph focused, `N` jumps to the next key
  moment (a scored drop of 50 cp or more), `Shift+N` jumps to the previous one
  and both wrap around; `Shift+ArrowRight` and `Shift+ArrowLeft` do the same.
  `J` and `K` step to the next and previous scored position beside
  `ArrowLeft` and `ArrowRight`, `Home` and `End` jump to the ends and `Escape`
  clears the pick. With no key moment the key is left alone, and the graph's
  `aria-keyshortcuts` lists every key.
- **Presets stay synced.** The nine presets (`balanced`, `study`, `club`,
  `sharp`, `bullet`, `blitz`, `rapid`, `classical`, `afk`) still set every
  real feature and nothing else; `docs/PRESETS.md` is generated from the code,
  and a preset naming a feature missing from `PRESET_FEATURES` fails
  validation in the tests.
- **Tests.** `tests/unit/round168.test.js` (6 tests) covers the time-class
  helper, the clock card preset match, key-moment and J / K stepping, the
  1.167 CSS and markup pins, preset validation and docs sync, and the real
  repo agent checks. All 120 unit test files pass (888 tests).
