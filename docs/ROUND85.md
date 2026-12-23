# Round 85: Period report and castling habits

Date: 2026-12-23. Sources read before the work was finished.

## 1. What the niche offers

- **Audit Chess**: "Period reports — today, this week, this month or your last
  40 / 100 games against the period before."
- **Chesslord Insights**: "Castling: when you castle, and how your games go
  when you don't", plus game phases, mates found vs missed, time of day.
- **Zeitnot**: "Your king catches a cold in the center 29% of your games
  without castling", endgames by type, punishing, conversion, mindset.
- **Shahmat**: thirty cards in the order a coach would read your games,
  including castling and endgames.
- **Chess.com Insights**: accuracy and results over time, endings, openings,
  tactics.
- **Aimchess**: six core aspects scored against players at your rating.
- **ChessPivot**: the tactical mistakes you repeat across your last 40 games.

## 2. The gap

chess-wraith had single-window stats and a five-against-five accuracy trend,
but no period report that puts the last games against the period before
across score, accuracy, loss per move, blunders and errors. It also had no
castling read: the move log already held our own moves with the SAN the board
would show, so `O-O` and `O-O-O` were sitting there unused.

## 3. What shipped

1. **The period report**: `reportPeriod(list, size = 10)` and
   `periodStats(rows)` in `src/62-report.js` compare the last N games with the
   N before them. The archive keeps twenty games, so the default split is ten
   against ten; with fewer games both halves shrink together and the oldest
   extra game stays out. Each period carries games, wins, draws, losses,
   score, accuracy, loss per move, blunders per game and errors per game; a
   metric with no sample on either side reads null, never zero. Deltas
   compare the two periods, and a verdict word (`better`, `worse`, `even` or
   empty) counts the metrics that moved past their threshold (score 5,
   accuracy 1, loss per move 5, blunders and errors 0.2). The label is
   `last 10 vs 10 before` and the detail names both values for every metric
   that has them.
2. **The Period report card**: Stats -> **Period report**, right after Form:
   `last 10 vs 10 before`, the verdict word colored good, bad or even, and one
   row per metric like `75% vs 0% · +75%`, `50 cp vs 90 cp · -40 cp` or
   `0 vs 2 · -2`. With fewer than two games the card says `two periods` and
   `–`.
3. **The castling read**: `castleFromLog(entries, color)` in
   `src/20-utils.js` reads our castling move from the move log (`O-O` or
   `O-O-O`, with a check or mate suffix when it gives one). A game with no
   castling move counts as `none` only after ten of our graded moves; a
   shorter game is not a sample and returns null. `gameReview` stores
   `castle` on the review, `gameReport` passes the colour, and `readReview`
   keeps a valid castling read from storage while an older review stays null
   instead of reading as "did not castle".
4. **The Castling card**: `reportCastling(list)` in `src/62-report.js` counts
   how many reviewed games castled, short or long, the score when castled and
   when not, the share and the average move number. Stats -> **Castling**,
   right after Phases: `N reviewed`, `X% castled`, `Castled` (`2 of 4`),
   `Score castled` (`75%`), `Score not castled` (`0%`), `Short / long`
   (`1 / 1`) and `Average move` (`move 6`). With no castling data the card
   says `reviewed games` and `–`.
5. **Docs**: `docs/research/round-1.149.0.md`, `docs/research.md` section and
   test count (101 files, 755 tests), `docs/PANEL.md`, `README.md`,
   `docs/VERIFY.md`.

## 4. Files

- `src/20-utils.js`: `CASTLE_MIN_MOVES`, `castleFromLog`, `castle` on the
  review.
- `src/62-report.js`: `reportPeriod`, `periodStats`, `PERIOD_SIZE`,
  `reportCastling`, `castle` in `readReview`, colour passed to `gameReview`.
- `src/81-panel-html.js`: the Period report card after Form and the Castling
  card after Phases.
- `src/82-panel.js`: `paintPeriod`, `paintCastling`, the two memo reads.
- `src/80-panel-css.js`: the bad and even verdict colors.
- `tests/unit/round149.test.js`, the round 149 check in `tests/live/run.js`.
