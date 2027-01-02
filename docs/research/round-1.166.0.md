# Round 1.166.0 research: material read, move rows that pick the graph and keyboard stepping

Date: 2027-01-01. Version: 1.166.0.

## What the internet says about material counts, graph clicks and stepping

The polish pass looked at chess review guides, analysis boards and clock tools
on the public web. The dates are the page dates or the crawl dates seen during
the pass.

- **Click the graph, click the move, step with the arrows.** Chessda's review
  guide (chessda.com/guide/how-to-read-a-chess-game-review, read 2027-01-02)
  says to scan the win-probability curve where the coloured dots are the key
  moments, "click or drag anywhere to put that position on the board", and to
  "use the arrows (or ← / →) to walk the game" while every move carries its
  classification badge in the move list. Ironwood Chess's expanded graph help
  (ironwoodchess.com/help/expanded-analysis-graph/, read 2027-01-02) lets a
  player click or drag on the graph to select a position and step with
  Previous and Next; its capture markers show the lost piece at each move
  rather than a running total. The web-chess design notes
  (github.com/Sir-Teo/web-chess/blob/main/ANALYSIS_DESIGN.md, read 2027-01-02)
  put a clickable annotated MoveList with quality badges beside Prev / Play /
  Next move controls. A Lichess-style review issue
  (github.com/darieldatoon/langchain-chess/issues/63, opened 2026-09-30) asks
  for phase dividers on the eval graph and a "learn from your mistakes" flow.
- **Material is read from the board, not the captured pile.** Chess Analyzer's
  guide to the eval bar (chessanalyzer.app/guides/reading-the-eval-bar.html,
  read 2027-01-02) puts the captured pieces under the bar and explains that
  "the advantage is computed from the material currently on the board, not by
  adding up the captured pile": a pawn that promotes to a queen adds a queen
  without any capture, so the material count has to follow the pieces on the
  board. Chess.com's help page (support.chess.com article 8708638, 2025-03-27)
  shows the captured pieces under each name and a `+ number` only next to the
  player with more material left. Ironwood's graph help makes the same split:
  capture icons mark events, not a cumulative total.
- **Time classes are the first choice a player makes.** Tembrica's clock
  (timbrica.com/en/chess-clock, published 2026-04-16, updated 2026-12-31)
  ships seven standard presets from 1+0 to 90+30 across bullet, blitz, rapid
  and classical. Chess12's clock (chess12.com/tools/chess-clock, updated
  2026-12-26) groups the FIDE time classes (1+0, 3+2, 15+10, 90+30) and
  ZappChess's clock (zappchess.com/chess-clock, read 2027-01-02) lists bullet
  1+0 or 1+1, blitz 3+2 or 5+3, rapid 10+5, 15+10 or 25+10 and classical
  90+30. That is why the nine presets keep the four time-class names.

## What 1.166.0 changes

- **Material read under the verdict.** `materialBalance(fen)` in
  `src/20-utils.js` counts the pieces on the board (pawns 1, knights and
  bishops 3, rooks 5, queens 9, kings 0) and returns the totals, the
  difference, the side ahead and a plain text (`even`, `white +9`,
  `black +5`, or `no board` for a broken field or a board without kings). A
  promotion counts as the piece now on the board. `statusView` carries the
  board `fen`, and the verdict card shows `material · even`,
  `material · white +9` or `material · –` when there is no board, with the
  material named in the verdict aria label.
- **Move rows pick the graph point.** Every graded row in the Moves card can
  take focus, marks the picked row with `aria-current`, and picks its scored
  position on the eval graph on click or with Enter / Space. The readout,
  dashed cursor, key-moment chip and brass row edge stay in sync from either
  side; a row without a scored point leaves the pick alone.
- **Keyboard stepping on the graph.** The winning-chances graph takes focus
  (`tabindex 0`): ArrowLeft and ArrowRight step through the scored positions
  (with no pick they start at the last and first point), Home and End jump to
  the ends, Escape clears the pick, and a 2 px accent focus ring shows where
  the keyboard is.
- **Presets stay synced.** The nine presets (`balanced`, `study`, `club`,
  `sharp`, `bullet`, `blitz`, `rapid`, `classical`, `afk`) still set every
  real feature and nothing else; `docs/PRESETS.md` is still generated from the
  code, and a preset that names a feature missing from `PRESET_FEATURES` fails
  validation in the tests.
- **Tests.** `tests/unit/round167.test.js` (6 tests) covers the material
  helper and verdict line, move-row picking and keyboard stepping, the 1.166
  CSS and markup pins, preset validation and docs sync, and the real repo
  agent checks. All 119 unit test files pass (882 tests).
