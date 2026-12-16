# Round 64: post-game review card and the costliest pattern

Date: 2026-12-16

A game report averaged the whole game into one loss per move and counted
blunders, but it did not say how the errors were distributed, which move cost
most, or which habit kept costing games. This round adds a review of the
finished game, stored with the report, and a strip across games.

## Sources

1. Chess.com Help, "How does Game Review work?" - move classification
   (inaccuracy, mistake, blunder) and accuracy after each game.
   https://support.chess.com/en/articles/8584089-how-does-game-review-work
2. Chess.com, "Game Review Now With New Features" - phase grades for opening,
   middlegame and endgame plus a report card at the end of each review.
   https://www.chess.com/news/view/chesscom-launches-game-review-v2
3. World Chess Help, "How to analyse your game" - accuracy by opening,
   middlegame and endgame, not only one game average.
   https://support.worldchess.com/en/articles/11503875-how-to-analyse-your-game
4. JOMOGO/chess-review - cross-game phase performance and time pressure
   (errors by share of clock left), a comparable open-source review tool.
   https://github.com/JOMOGO/chess-review
5. Chess Triage, "Where chess games are lost" - blunders under 30 seconds left
   are concentrated in the endgame, the time-pressure cut used here.
   https://chesstriage.com/where-chess-games-are-lost
6. Lichess accuracy metric - the win% accuracy curve already used by the Moves
   card (no new percentage formula is invented).
   https://lichess.org/page/accuracy

## What shipped

1. **Phase and piece on every graded move** (shipped). `gradedMoveEntry` in
   `src/90-boot.js` adds `phase` (`gamePhaseFor`: 10 men or fewer endgame, plies
   1-16 opening, otherwise middle game), `piece` (`gamePieceFor`, from SAN) and
   `clock` (seconds left when readable). `measureLanded` saves the per-move
   accuracy on the entry, so the review can average the same numbers.
2. **Game review** (shipped). `gameReview` in `src/20-utils.js` counts
   clean/good/inaccuracy/mistake/blunder, errors, mean accuracy, the worst move
   and the costliest pattern among three lenses: phase, piece moved and time
   pressure (30 seconds or less). Only groups with at least one error compete;
   largest total centipawn loss wins, ties go to more errors, then phase before
   piece before time. A clean game has `pattern: null`. The Info view gains a
   Game review card (errors `3 · 1/1/1`, accuracy, costliest pattern, worst move)
   and a flat strip of the last eight reviewed games. No gradients, no new
   animation.
3. **Reviewed archive** (shipped). `gameReport` stores `review` when a move log
   is supplied; `readReview` sanitizes it on read; `readReportHistory` keeps it.
   Stats -> Form -> Costly pattern (`reportCostlyPattern`) sums the saved top
   pattern of each reviewed game in the filter. The copy report line adds the
   error split, accuracy, pattern and worst move.

## Verification

- `tests/unit/game-review.test.js`: phases, SAN pieces, counts, accuracy, worst
  move, pattern ties, time pressure, clean/empty logs, storage round-trip with
  corrupt values, archive aggregation, panel rendering and graded entries.
- `tests/live/run.js`: a real result dialog in headless Chrome scores the game,
  saves the review from a graded move and paints the card values.
- `npm run check`: English check, build check, lint, 518 unit tests, browser
  suite, README and release checks.

## Limits

- No live chess.com game is played by the tests; the real result dialog runs
  on the local fixture page.
- Only our graded moves enter the review. A move in a decided position stays
  unrated (it has no loss) and is excluded, the same rule as the Moves card.
- Time pressure only exists when the board clock was readable and 30 seconds or
  less; a game without a clock cannot claim it.
- Phase uses material and ply, not a full game-review engine; it does not
  classify tactics or missed opportunities.
