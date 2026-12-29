# Round 1.154.0 research: accuracy edge and first mistake

Date: 2026-12-29. Sources read before the work was designed.

## What the 2026 review tools show

- **RookSac** "How to read your chess review" (<https://rooksac.com/guide.html>,
  updated 29 September 2026): the report dashboard has a "You vs. your
  opponents" section: "Your accuracy edge over the specific players you faced,
  their average rating, and a scatter of your accuracy against opponent
  strength. If your accuracy collapses against higher-rated opponents, that is
  a composure and time-management signal, not a knowledge gap." The same page
  says the move quality section shows "an accuracy figure for you and for your
  opponents" and the charts show "Accuracy over time (you vs opponents)".
- **Chess.com Help** "How is accuracy in Analysis determined?"
  (<https://support.chess.com/en/articles/8708970-how-is-accuracy-in-analysis-determined>,
  21 June 2025): "Each game review shows you an accuracy score and classifies
  all of your moves." Accuracy is "a measurement of how closely you played to
  what the computer has determined to be the best possible play against your
  opponent's specific moves."
- **ChessGoals** "Using the new Chess.com Insights"
  (<https://chessgoals.com/chess-com-insights/>): "Surprisingly, I'm much more
  accurate than opposing players across nearly all aspects of the game. So why
  am I not higher rated? Oh yeah, time management."
- **Chess.com forum** "Please explain Insights: accuracy of similar players"
  (<https://www.chess.com/forum/view/general/please-explain-insights-accuracy-of-similar-players>):
  a player compares their own accuracy in wins and losses: "my average
  accuracy is 84% when I won and 75.4 when I lost."
- **CheckmateX** "Chess.com Insights vs Aimchess" (2026,
  <https://checkmatex.app/blog/chess-com-insights-vs-aimchess-2026>): the
  Chess.com Insights help page lists "Accuracy and results: games over time,
  your average accuracy, accuracy by move number, and results".
- **Chessage Insights** (<https://www.chessage.com/insights>): "One game
  review tells you what went wrong in one game. Insights look across all the
  games you have analyzed and find what keeps happening." It lists "Winning
  and lost positions: how often you finish a won game, and how often you save
  a lost one".

## When the first mistake lands

- **The Blunder Curve: Blunders by Rating Level** (chessanalysis.co,
  15 April 2026,
  <https://chessanalysis.co/research/blunder-curve-blunders-by-rating-level>):
  "It Is Not How Many, It Is When. If higher-rated players are still
  blundering, what separates them from beginners? The answer lies in the
  timing. As players improve, they push their first major mistake deeper and
  deeper into the game. At the 400-600 level, the average first blunder occurs
  on Move 16. By the time players reach 1500-1700, they are surviving until
  Move 30 before making a catastrophic error. The percentage of games
  containing at least one blunder remains high (dropping only slightly from
  75.6% to 72.8%), but the duration of quality play nearly doubles." The same
  study says the raw blunder count is "remarkably flat across all rating
  bands" and the opening blunder rate falls from 19.6% at 400-600 to 7.1% at
  1500-1700.

## The gap

chess-wraith stored `accuracy` and `accuracyOpp` on every review since round
83, but the rival accuracy was only shown inside the Game review card. No
Stats card compared you with the rival across the archive, so the "you vs
your opponents" read was missing. The review also stored every flagged row
with its ply, and the Move number card split all flagged moves into bands,
but nothing read the first error of each game: the move where the game first
slips, the first blunder and the score when the slip comes early or late.

## What 1.154.0 adds

- `accuracyValue(value)` in `src/62-report.js`: a real percentage only, 0 to
  100, rounded to one decimal. A missing or junk value is null, never zero.
- `reportAccuracyEdge(list)`: pairs your accuracy with the rival accuracy on
  each reviewed game. It counts the games you outplayed, the games the rival
  outplayed and the ties, and names the mean of both, the mean edge, the best
  edge and the worst edge (a tie goes to the newer game). A game missing
  either accuracy stays out. The label is `+4.2% edge`, `-1.7% behind`,
  `even` or `no paired reviews`.
- The **Accuracy edge** card in Stats, right after Accuracy: `N reviewed`,
  the edge word colored good or bad, rows `Your accuracy`, `Rival accuracy`,
  `Outplayed rival` (`3 of 5`), `Best edge` (`+10.0% · win`) and `Worst edge`
  (`-15.0% · loss`). With no paired review the card says `reviewed games` and
  `–`.
- `reportFirstMistake(list)`: takes the first flagged error of each reviewed
  game. A row without a ply is skipped, an older review without a flagged
  list and a clean game stay out. It names the average move of the first
  error and the first blunder, splits the games into early (move 10 or
  sooner) and late (move 11 or later) with their score, and names the latest
  first error (a tie goes to the newer game).
- The **First mistake** card in Stats, right after Move number: `N reviewed`,
  `N games · avg move 6.7`, rows `First error`, `First blunder`, `Early
  (1-10)`, `Late (11+)` and `Latest first error` (`move 13 · Bb5`). With no
  flagged move the card says `from your reviews` and `–`.
- Docs: `docs/research/round-1.154.0.md`, `docs/research.md` section and test
  count (107 files, 788 tests), `docs/PANEL.md`, `README.md`,
  `docs/VERIFY.md`.
- Tests: `tests/unit/round155.test.js` (4 tests) and the round 155 browser
  check, with renders `edge-1440x900.png`, `edge-1920x1080.png`,
  `first-1440x900.png` and `first-1920x1080.png`.
