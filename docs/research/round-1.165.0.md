# Round 1.165.0 research: clickable review graph, time-class presets and move colours

Date: 2027-01-01. Version: 1.165.0.

## What the internet says about review graphs, key moments and time controls

The polish pass looked at chess review products, clock tools and UI notes on
the public web. The dates are the page dates or the crawl dates seen during
the pass.

- **Click the graph to jump to a move.** RookSense's review help
  (rooksense.com/help/review-pgn, updated 2026-11-18) says: "Click the graph
  to go to that move. Key moments: the moves worth looking at first. Click one
  to open it." C5 Chess (c5chess.com/blog/how-to-review-your-chess-games.html)
  marks mistakes with orange dots and blunders with red dots and lets a click
  on the graph jump to the move. Chessiro's review notes
  (chessiro.com/blog/inside-chessiro-game-review, last updated 2026-08-05)
  mark key moments on the graph, name move classes (including book), colour
  strong moves green and mistakes red, and add a time graph and a phase
  breakdown.
- **Move list and graph read together.** Chess Analyzer's changelog
  (chessanalyzer.pro/changelog, 2026-12-05) adds uncapped evals, a mobile
  analysis layout, a horizontal eval bar and move list badges whose notation
  colour matches the grade. Draftscreens' Gambit analysis screen
  (draftscreens.com/templates/gambit/screens/analysis, 2026-10-10) shows an
  engine panel with three lines and the best move in gold, move chips and
  round icon buttons. Webdesignhot's Chess.com breakdown
  (webdesignhot.com/design.md/chess-com/, 2026-08-03) calls for tabular
  monospace numerals for clocks and ratings and the board first on mobile.
- **Time classes are the first choice a player makes.** ZappChess's clock page
  (zappchess.com/chess-clock) and Chess12's clock tool
  (chess12.com/tools/chess-clock, updated 2026-12-26) group chess into the
  FIDE time classes: bullet, blitz, rapid and classical (with 1+0, 3+2, 15+10
  and 90+30 examples). A new player picks the class they play, not twenty
  numbers.

## What 1.165.0 changes

- **Clickable eval graph.** The winning-chances curve picks the nearest scored
  position on click. A dashed brass cursor marks the point and a readout line
  names the move, its grade and its cost (`2. Qh5 · blunder · -120 cp`), or
  the raw share for a position with no graded move. The graph's aria label
  carries the selected readout and the readout is a polite live region; a new
  game or idle board clears the pick.
- **Key-moment chips.** Up to three buttons above the curve list the costliest
  graded drops (50 cp or more, `bad` at 100 cp and `warn` below) as
  `2. Qh5 · -120 cp`, plus a `+N more` note when more exist. Each chip has
  `aria-pressed` and picks the same position as its tick on the graph.
- **Moves card colours and focus.** Each graded row carries its ply, side and
  quality tone; the SAN notation takes the badge colour (verdigris for
  clean/good, amber for inaccuracy, oxblood for mistake/blunder) and the
  picked row gets a brass edge so the graph and the move list read together.
- **Nine presets with the FIDE time classes.** New `bullet` (depth 10,
  250 ms, 3 lines, 70 cp slack, 4 s clock floor), `rapid` (depth 16, 1500 ms,
  6 lines, 35 cp slack, 15 s floor) and `classical` (depth 20, 2500 ms,
  8 lines, 20 cp slack, 20 s floor) presets join `balanced`, `study`, `club`,
  `sharp`, `blitz` and `afk`. Every preset is still checked against the real
  feature list and `docs/PRESETS.md` is regenerated from the code.
- **Presets grid and Alt+Shift+P.** The Tune Presets card is a three-column
  grid on desktop and two columns at 380 px or narrower with compact cards.
  Alt+Shift+P cycles the nine presets in Tune order from anywhere, saves the
  choice and logs `preset · <id>`; Ctrl or Meta cancels it, and the card hint
  names the shortcut.
- **All-theme contrast pin.** A new unit test checks text, accent, warning ink,
  danger ink, button text and the eval bar across carbon, aurora, sunset, ice,
  violet and paper, and pins the 1.165 CSS to theme tokens with no fixed hex,
  gradients, glow, text shadows or uppercase labels.
- **Tests.** `tests/unit/round166.test.js` (5 tests) covers graph picking and
  key-moment chips, the nine presets and Alt+Shift+P cycling, all-theme
  contrast and CSS/markup pins, preset validation and docs sync, and the real
  repo agent checks. `tests/unit/round165.test.js` is updated for nine presets.
  All 118 unit test files pass (876 tests).
