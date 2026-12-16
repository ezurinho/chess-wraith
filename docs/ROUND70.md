# Round 70: time trouble, worst games and review CSV

Date: 2026-12-16

The review card already named the costliest pattern of the last game and the
Accuracy card summarised every reviewed game. Two questions were still open:
does the clock explain the errors, and which reviewed games hurt the most?
This round adds a Time trouble card, a Worst games card and a review-only CSV
copy.

## Sources

1. ChessDrive, "Chess Clock: How It Works, Rules and Time Controls" - pooled
   Lichess data: moves played with under 10% of the base clock left blunder
   7.9 times per 100 moves against 6.2 otherwise in blitz (ratio 1.28).
   https://chessdrive.io/blog/chess-clock
2. Chess Goat, "Time Pressure in Chess, Measured: 356,000 Blitz Moves" -
   big mistakes rise 1.9 to 6.6 times between more than 90 seconds and under
   10 seconds left.
   https://trychessgoat.com/improve/time-pressure-data
3. Personal Chess, "Twenty minutes with no increment" - serious mistakes rise
   from 0.4% above five minutes to 4.1% below thirty seconds in 6,199 clocked
   moves.
   https://personalchess.com/en/news/rapid-chess-clock-data-from-the-global-chess-league
4. chessanalysis.co, "Do You Blunder More When Low on Time?" - the 30 second
   mark is the danger zone in their data; under 10 seconds blunders approach
   45% of moves.
   https://chessanalysis.co/research/blunder-more-low-on-time-rapid-chess
5. chess-review ADR 0005, time analysis - time trouble is reported next to the
   same rate for normal moves from clocked moves only, and games without a
   clock are reported rather than mixed in.
   https://github.com/imrajyavardhan12/chess-review/blob/main/docs/adr/0005-time-analysis.md
6. JOMOGO chess-review - cross-game review with time pressure buckets and
   accuracy trends.
   https://github.com/JOMOGO/chess-review

## What shipped

1. **Time trouble card in Stats** (shipped). `gameReview` in
   `src/20-utils.js` now stores `timePressure`: how many graded moves had a
   clock sample, and two buckets, `under30` (30 seconds or less) and `under15`
   (15 seconds or less). Each bucket keeps moves, errors, blunders, centipawns
   lost and mean accuracy over the moves that carried an accuracy value.
   `readReview` in `src/62-report.js` validates and clamps the stored object;
   old reviews or junk read as no time sample. `reportTimePressure` adds the
   buckets across the reviewed games in the current Side/Opening filter and
   shows `under 30 s` and `under 15 s` rows with count, accuracy and errors.
   The card and its label say `no timed moves yet` when there are no clock
   samples instead of showing a perfect zero.
2. **Worst games card in Stats** (shipped). `reportWorstGames` lists the
   reviewed games in the filter by error count, then lowest accuracy, then
   newest, up to five rows. Each row shows opening, result, accuracy, error
   count and the saved pattern; clicking a row with a known opening filters
   Stats by it, matching the opening rows above. A game without a review is
   not a row.
3. **Review CSV copy** (shipped). `reviewCsv` writes one header plus one row
   per reviewed game with the review fields beside the game fields: accuracy,
   errors split, worst move and loss, costliest pattern and its loss, and the
   two time-trouble buckets. Formula-like text cells are prefixed with an
   apostrophe. The Time trouble card has a `copy reviews` button wired to
   `copyReviews` in `src/90-boot.js`, which confirms `review csv copied (N)`
   or says `no reviewed games to copy yet`.

## Verification

- `tests/unit/game-review.test.js`: bucket math, empty logs, storage round
  trip, clamping and junk, aggregation across filters, worst-game ordering and
  ties, CSV header/rows/escaping and formula guard.
- `tests/live/run.js`: round 70 drives the real panel in headless Chrome:
  Time trouble values, Worst games order, click-to-filter and clear, copy
  button clipboard/empty state, and 360 px fit for both cards.
- `npm run check`: English gate, build check, lint, unit suite, README/release
  checks and the browser suite.

## Limits

- Time trouble is only computed for moves that already have a clock sample
  and a graded loss. Older stored games before round 70 have no time-pressure
  object and are skipped by the card, never counted as zero.
- 30 s and 15 s are fixed thresholds from the sources above, not scaled to the
  game's time control.
- Worst games treats every error the same weight and has no opponent-strength
  adjustment; it is a review queue, not a rating estimate.
- No live chess.com game was played; the browser checks run on the local
  fixture page.
