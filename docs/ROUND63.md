# Round 63: one line of game review

Date: 2026-12-17

The Moves card graded every move one row at a time and the archive averaged a
whole game into a single loss per move. Neither said how many moves fell over
the blunder line, and the average hides them: one 250 cp giveaway inside a
clean game reads as an ordinary 40 cp/move. This round names the worst move in
the card and keeps the blunder count with the game.

## Sources

1. Lichess, "Blunder, mistake or inaccuracy: how does Lichess decide?" — the
   classification of a move is a count per band, not an average.
   https://lichess.org/@/tolius/blog/blunder-mistake-or-inaccuracy-how-does-lichess-decide/lGMJZrYw
2. Chess.com Help, "How are moves classified? What is a blunder or brilliant?"
   — the review names the single move that decided the game.
   https://support.chess.com/en/articles/8572705-how-are-moves-classified-what-is-a-blunder-or-brilliant-etc
3. Chess.com Help, "How does Game Review work?" — the review opens with the
   count of each move class before the move list.
   https://support.chess.com/en/articles/8584089-how-does-game-review-work
4. Lichess, "Lichess Accuracy metric" — accuracy for both sides and the same
   win% curve the Moves card already prints.
   https://lichess.org/page/accuracy

## Three ideas

1. **Quality line above the move list** (shipped). `moveLogSummary` in
   `src/20-utils.js` counts the bands the quality chip already uses (clean 0-10,
   good 11-25, inaccuracy 26-50, mistake 51-100, blunder over 100) and names
   the largest loss with its move number and SAN. A move with no price is a
   missing sample, not a clean move, so it stays out of every band; a tie goes
   to the earlier ply, so the move that started the slide is the one named.
   `moveNumberLabel` is the one place the white `12.` and black `12…` form is
   written, shared with the rows.
2. **Blunder count with the game** (shipped). `gameReport` stores `blunders`:
   the moves over the 100 cp line in the loss list it already receives. It is a
   count, so zero is a real answer for an assessed game; a game with no assessed
   move at all has no count instead of a perfect one. `readReport` and
   `readReportHistory` read it with the zero-preserving `reportCount`, the CSV
   copy appends a `blunders` column at the end, and `reportSummary` adds the
   total and the per-game rate over the games that recorded a count.
3. **Blunders row in the Stats form card** (shipped). The row reads
   `4 · 1.3/game` and a dash when no game has a count; the title names the
   threshold and the divisor.

## Not shipped

- Per-band accuracy split (clean moves' accuracy against the rest): the archive
  stores the game average only, and a second average per game would repeat the
  same number with more columns.
- Worst move in the stored report: the move log is per game in memory and is
  cleared by the next game, so the archive stays with counts, not SAN.

## What shipped

- `moveLogSummary` and `moveNumberLabel` (`src/20-utils.js`); the quality line
  in the Moves card (`#paintMoveSummary` in `src/80-panel.js`), announced as a
  status message and wrapping inside the card at 360 px.
- `blunders` in `gameReport`, `reportCount`, `readReport`, `readReportHistory`,
  the `blunders` CSV column and the `reportSummary` total and rate
  (`src/62-report.js`); the Blunders row in the Stats form card.
- Tests: `tests/unit/game-quality.test.js` (bands, tie break, move number, the
  blunder count and its zero, the stored count, the CSV column, the summary
  rate, the Moves line and the Stats row) and a browser check in
  `tests/live/run.js` that reads the line in a real Chrome page at 1366 and
  360 px and the Blunders row from a seeded archive.
- The CSV header tests in `tests/unit/report.test.js`, `tests/unit/rivals.test.js`
  and `tests/unit/panel-tabs.test.js` follow the new last column.

## Not verified here

No real Chess.com game was played to watch a blunder count fill in live. The
count comes from the same `myCpLosses` list the report already averages, and
the tests feed it through `gameReport` and the panel. An archive saved before
this round has no `blunders` field: those games are left out of the row instead
of counting as zero, and the CSV cell is empty.
