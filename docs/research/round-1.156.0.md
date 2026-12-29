# Round 1.156.0 research: worst moves, eval swings and stamina

Date: 2026-12-29. Sources read before the work was designed. A fresh web
search hit the shared daily limit on 2026-12-29, so this round reuses the
sources already read for round 1.154.0 and listed there.

## The costliest move of each game

- **RookSac** "How to read your chess review" (<https://rooksac.com/guide.html>,
  updated 29 September 2026): the report dashboard reads your moves against
  the rival's, and a review should point at the moves that cost the most
  before it lists the rest.
- **Chess.com Help** "How are moves classified? What is a blunder or
  brilliant?" (<https://support.chess.com/en/articles/8572705-how-are-moves-classified-what-is-a-blunder-or-brilliant-etc>):
  a move is classified from the loss it costs, the same bands the review
  already stores (clean 0-10 cp, good 11-25, inaccuracy 26-50, mistake
  51-100, blunder over 100).
- **Chessage Insights** (<https://www.chessage.com/insights>): "One game
  review tells you what went wrong in one game. Insights look across all the
  games you have analyzed and find what keeps happening."

## Eval swings

- **Chess.com Help** "How is accuracy in Analysis determined?"
  (<https://support.chess.com/en/articles/8708970-how-is-accuracy-in-analysis-determined>,
  21 June 2025): accuracy measures "how closely you played to what the
  computer has determined to be the best possible play"; the evaluation
  curve is the same data drawn move by move.
- **CheckmateX** "Chess.com Insights vs Aimchess" (2026,
  <https://checkmatex.app/blog/chess-com-insights-vs-aimchess-2026>): the
  Insights page lists "Accuracy and results: games over time, your average
  accuracy, accuracy by move number, and results".

## Accuracy in long games

- **RookSac** "How to read your chess review": "If your accuracy collapses
  against higher-rated opponents, that is a composure and time-management
  signal, not a knowledge gap."
- **ChessGoals** "Using the new Chess.com Insights"
  (<https://chessgoals.com/chess-com-insights/>): "Surprisingly, I'm much more
  accurate than opposing players across nearly all aspects of the game. So why
  am I not higher rated? Oh yeah, time management."
- **The Blunder Curve** (chessanalysis.co, 15 April 2026,
  <https://chessanalysis.co/research/blunder-curve-blunders-by-rating-level>):
  "It Is Not How Many, It Is When." The first major mistake moves deeper as
  rating rises, so where in a game the errors land matters as much as how
  many there are.

## The gap

Every review stored `worst` (the costliest move of the game) and `curve`
(the eval before and after every graded move), but Stats only read them for
the last game inside Info. Nothing answered:

- what your own worst move costs per game across the archive, and which
  moves and openings cost the most;
- how big your own-move eval swings are, and how deep the hole got;
- whether your accuracy holds up in long games.

The accuracy bounds rule from 1.155.0 also missed five readers:
`reportWorstGames`, `reportBestGames`, `reportSideRows`,
`reportRecentReviews` and `reviewCsv` still kept a stored accuracy outside
0..100, and `statsJson` exported the raw value.

## What 1.156.0 adds

- `reportWorstMoves(list, limit = 5)` in `src/62-report.js`: takes the
  costliest move of your own side in each reviewed game. `worst` on the
  review covers both sides, so it counts only when its side is the side you
  played; when the rival made the stored worst move, the costliest flagged
  row of your side is the fallback. A game with no stored colour stays out.
  It names the average loss, the games over 100 cp, the games whose worst
  move was still clean or good (25 cp or less), the costliest move (a tie
  goes to the newer game) and the last worst move (the newest game).
- The **Worst moves** card in Stats, right after Move quality: `N reviewed`,
  the average worst move (`avg -91 cp`), rows `Worst move`
  (`4… Nf6 · -150 cp`), `Average worst`, `Over 100 cp`, `Clean worst` and
  `Last worst`, then the five costliest worst moves as rows (move, opening,
  result, label and loss) that filter Stats by their opening when clicked.
  With no reviewed move the card says `from your reviews`,
  `no reviewed moves yet` and `–`.
- `reportSwings(list)`: walks every stored eval curve, takes the largest
  loss on your own moves (the loss is read from before and after when it is
  missing), flips White's centipawns for a black game to find the deepest
  hole, and counts games at 300 cp or more and calm games under 100 cp. A
  tie goes to the newer game.
- The **Eval swings** card in Stats, right after Worst moves: `N curves`,
  `avg 92 cp swing`, rows `Biggest swing` (`4… Nf6 · 150 cp`),
  `Average swing`, `Games 300+`, `Calm games` and `Deepest hole`
  (`-4.4 · 4… Nf6`). With no curve the card says `eval curves` and `–`.
- `reportStamina(list)`: groups reviewed games by full moves (under 20,
  20–39 and 40+ from the stored plies, the same bands as the Length card),
  averages the accuracy per band, compares long games with short ones and
  names the best band (a tie goes to the band with more games, then the
  fixed order). A game needs a positive move count and a real 0..100
  accuracy.
- The **Stamina** card in Stats, right after Eval swings: `N reviewed`, the
  gap (`long -20.0% vs short`, colored good or bad), rows `Under 20`,
  `20–39`, `40+` (accuracy and games), `Long vs short` and `Best band`
  (`20–39 · 80%`). With no reviewed game the card says `reviewed games`
  and `–`.
- Accuracy bounds fix: `reportWorstGames`, `reportBestGames`,
  `reportSideRows`, `reportRecentReviews`, `reviewCsv` and the `statsJson`
  rows now use `accuracyValue`, so a stored accuracy outside 0..100 is
  dropped everywhere instead of winning a best mark or showing in an
  export.
- Stats JSON export: `copy json` now carries `accuracy_edge`,
  `accuracy_by_result`, `composure`, `move_quality`, `worst_moves`,
  `swings`, `stamina`, `first_mistake`, `tricky`, `mistake_squares`,
  `move_bands` and `book_exit` next to the older reads.
- Docs: `docs/research/round-1.156.0.md`, `docs/research.md` section and
  test count (109 files, 801 tests), `docs/PANEL.md`, `README.md`,
  `docs/VERIFY.md`.
- Tests: `tests/unit/round157.test.js` (7 tests) and the round 157 browser
  check, with renders `worstmove-1440x900.png`, `worstmove-1920x1080.png`,
  `swings-1440x900.png`, `swings-1920x1080.png`, `stamina-1440x900.png`
  and `stamina-1920x1080.png`.
