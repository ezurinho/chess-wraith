# Round 1.155.0 research: accuracy by result, composure and move quality

Date: 2026-12-29. Sources read before the work was designed. A fresh web
search hit the shared daily limit on 2026-12-29, so this round reuses the
sources already read for round 1.154.0 and listed there.

## Accuracy in wins and losses

- **Chess.com forum** "Please explain Insights: accuracy of similar players"
  (<https://www.chess.com/forum/view/general/please-explain-insights-accuracy-of-similar-players>):
  a player compares their own accuracy in wins and losses: "my average
  accuracy is 84% when I won and 75.4 when I lost."
- **Chess.com Help** "How is accuracy in Analysis determined?"
  (<https://support.chess.com/en/articles/8708970-how-is-accuracy-in-analysis-determined>,
  21 June 2025): "Each game review shows you an accuracy score and classifies
  all of your moves." Accuracy is "a measurement of how closely you played to
  what the computer has determined to be the best possible play against your
  opponent's specific moves."
- **CheckmateX** "Chess.com Insights vs Aimchess" (2026,
  <https://checkmatex.app/blog/chess-com-insights-vs-aimchess-2026>): the
  Chess.com Insights help page lists "Accuracy and results: games over time,
  your average accuracy, accuracy by move number, and results".

## Accuracy against stronger rivals

- **RookSac** "How to read your chess review" (<https://rooksac.com/guide.html>,
  updated 29 September 2026): the report dashboard has a "You vs. your
  opponents" section: "Your accuracy edge over the specific players you faced,
  their average rating, and a scatter of your accuracy against opponent
  strength. If your accuracy collapses against higher-rated opponents, that is
  a composure and time-management signal, not a knowledge gap."
- **ChessGoals** "Using the new Chess.com Insights"
  (<https://chessgoals.com/chess-com-insights/>): "Surprisingly, I'm much more
  accurate than opposing players across nearly all aspects of the game. So why
  am I not higher rated? Oh yeah, time management."
- **Chessage Insights** (<https://www.chessage.com/insights>): "One game
  review tells you what went wrong in one game. Insights look across all the
  games you have analyzed and find what keeps happening."

## Move quality across the archive

- **Chess.com Help** "How are moves classified? What is a blunder or
  brilliant?" (<https://support.chess.com/en/articles/8572705-how-are-moves-classified-what-is-a-blunder-or-brilliant-etc>):
  a move is classified from the loss it costs. chess-wraith already stores
  clean (0-10 cp), good (11-25), inaccuracy (26-50), mistake (51-100) and
  blunder (over 100) on every review.

## The gap

The archive stored `accuracy` on every review, the result of every game, both
ratings on new reports, and the five quality counts on every review. Stats had
an Accuracy card and an Accuracy edge card against the rival, and a Rivals card
by opponent strength, but no card answered:

- how accuracy changes with the result (wins, draws, losses);
- how accuracy changes with the strength of the rival (composure);
- what share of the graded moves across the archive is clean, good or an
  error.

The accuracy reads also did not share one bounds rule: `reportAccuracyEdge`
dropped a stored value outside 0..100, while `reportAccuracy`,
`reportTimeControls`, `reportRecords` and `reportPeriod` accepted it.

## What 1.155.0 adds

- `reportAccuracyByResult(list)` in `src/62-report.js`: averages the stored
  review accuracy per result (win, draw, loss), names the overall mean, the
  win gap against losses, and the most accurate band (a tie goes to the band
  with more games, then wins, draws, losses). A game with no review or no real
  0..100 accuracy stays out.
- The **Accuracy by result** card in Stats, right after Accuracy edge:
  `N reviewed`, the win gap (`wins +5.0%`, `wins -3.2%` or `even`), rows
  `Wins`, `Draws`, `Losses`, `Wins vs losses` and `Most accurate`
  (`draws · 90%`). With no reviewed game the card says `reviewed games` and
  `–`.
- `reportComposure(list)`: groups reviewed games by opponent rating minus
  account rating with the Rivals bands (stronger is +100 or more, even is
  within 99, weaker is -100 or less), averages accuracy per band and compares
  the stronger band with every other rated reviewed game. A game needs both
  ratings and a real accuracy.
- The **Composure** card in Stats, right after Accuracy by result: `N rated`,
  the gap (`-10.0% vs stronger`), rows `Vs stronger`, `Vs even`, `Vs weaker`,
  `Stronger vs rest` and `Best band`. With no rated review the card says
  `rated reviews` and `–`.
- `reportMoveQuality(list)`: adds the clean, good, inaccuracy, mistake and
  blunder counts stored on every review, computes each band's share of graded
  moves, the error share and the most common error (a tie keeps the fixed
  clean, good, inaccuracy, mistake, blunder order). A review with no graded
  move stays out.
- The **Move quality** card in Stats, right after Composure: `N moves`,
  `74% clean`, rows `Clean`, `Good`, `Inaccuracy`, `Mistake`, `Blunder` (count
  and share) and `Top error` (`inaccuracy · 4`). With no graded move the card
  says `graded moves` and `–`.
- Accuracy bounds fix: `reportAccuracy`, `reportTimeControls`, `reportRecords`
  and `reportPeriod` now use `accuracyValue`, so a stored accuracy outside
  0..100 is dropped instead of winning a best mark or pulling a mean.
- Docs: `docs/research/round-1.155.0.md`, `docs/research.md` section and test
  count (108 files, 794 tests), `docs/PANEL.md`, `README.md`, `docs/VERIFY.md`.
- Tests: `tests/unit/round156.test.js` (6 tests) and the round 156 browser
  check, with renders `result-1440x900.png`, `result-1920x1080.png`,
  `comp-1440x900.png`, `comp-1920x1080.png`, `quality-1440x900.png` and
  `quality-1920x1080.png`.
