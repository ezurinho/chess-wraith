# Round 69: the Accuracy card and the annotated PGN copy

Date: 2026-12-16

The Game review card shows the accuracy of one game and Stats already has a
Mean/ACPL form, but nothing answered the question a player asks across a week:
is accuracy moving, and can the reviewed game leave the panel with its marks
on? This round adds an Accuracy card in Stats, an accuracy column in the CSV
copy, and a `copy annotated PGN` button on the Moves card.

## Sources

1. Chess.com Help, "How is accuracy in Analysis determined?" - accuracy is a
   0-100 score against the engine's best play and most games land between 50
   and 95 under CAPS2.
   https://support.chess.com/en/articles/8708970-how-is-accuracy-in-analysis-determined
2. ChessGoals, "Using the new Chess.com Insights" - the Insights Average
   Accuracy chart is read over time and expects a slow drift of 1-2 points,
   not a nightly swing.
   https://chessgoals.com/chess-com-insights/
3. Rooksense Help, "Exporting annotated PGN" - the annotated export keeps the
   original headers, writes a comment per move and a standard symbol for each
   marked move (?!/?/??), plus an Annotator header.
   https://rooksense.com/help/annotated-pgn
4. Chessable PGN Exporter source - standard NAG numbers: `?!` is `$6`, `?` is
   `$2`, `??` is `$4`.
   https://greasyfork.org/en/scripts/598066-chessable-pgn-exporter/code
5. Ironwood Chess, "Saving and sharing analysis" - annotated PGN and analysis
   JSON preserve the review marks that plain PGN drops.
   https://ironwoodchess.com/help/saving-and-sharing/

## What shipped

1. **Accuracy card in Stats** (shipped). `reportAccuracy` in `src/62-report.js`
   reads the per-game `review.accuracy` already stored with each report. It
   returns the reviewed count, the mean, the last five reviewed games against
   the five before them, the trend and direction, and the best and worst
   reviewed game with its result. A game with no review or no stored accuracy
   is not a sample; zero accuracy is a real reading. The trend needs two blocks
   of five, so a short archive shows the mean and no direction. The card shows
   the mean, the last-five line with the trend, best game and worst game. The
   CSV copy gains an `accuracy` column before `peak_cp`; a missing review stays
   an empty cell.
2. **Annotated PGN copy** (shipped). `pgnFromUci` takes optional `marks` (the
   graded move log: ply and centipawn loss) and writes a PGN comment
   `{ 80 cp · mistake }` after every priced move plus the standard NAG number
   `$6` (`?!`), `$2` (`?`) or `$4` (`??`) on inaccuracy, mistake and blunder.
   Clean and good moves get the comment without a NAG; an unpriced move stays
   silent. The `[Annotator "Chess Wraith"]` header appears with the marks and
   `[Accuracy "<value>"]` when the finished game was measured. The plain PGN
   copy keeps its old headers and move text. The Moves card now has a
   `copy annotated PGN` button; the move log cap rises from 40 to 120 of our
   own moves so a long game keeps every graded move for the copy and the
   post-game review.

## Verification

- `tests/unit/accuracy-export.test.js`: mean, windows, trend, best and worst,
  missing samples and zero; CSV column position and empty cells; NAG numbers,
  comments, duplicate and out-of-range plies, accuracy header guards; panel
  painting of the Accuracy card and the annotated copy button; the annotated
  clipboard copy through the real panel click; the 120-move log cap.
- `tests/unit/report.test.js`: the CSV header and row expectations include the
  `accuracy` column.
- `tests/live/run.js`: a real headless Chrome page paints the Accuracy card,
  checks the values and measures the card at 1366 and 360 px for overflow.
- `npm run check`: English gate, build check, lint, unit suite, README and
  release checks, the browser suite and `node tools/release.js check`.

## Limits

- Accuracy is the mean of the per-move lichess win% curve already stored in
  the review; it is not Chess.com's CAPS2 number.
- The annotated copy marks the moves the engine graded in this game (our own
  moves). A board joined mid-game, or a game loaded from the archive, has no
  per-move log to annotate.
- The trend needs ten reviewed games. Nine games show a mean and no arrow.
