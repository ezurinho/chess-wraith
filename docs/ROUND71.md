# Round 71: hanging pieces in Live and the Pieces card in Stats

Date: 2026-12-16

The Stats cards named the phase and the clock that cost centipawns, and the
review named the costliest pattern of one game. Two questions were still open:
what can my opponent take right now, and which piece am I moving when the loss
happens? This round adds a Live Threats card for loose pieces on the current
board and a Stats Pieces card across reviewed games.

## Sources

1. Chess Triage, "How to stop hanging pieces in chess, from 5,718 games" -
   0.52 pieces hung per game across ratings, 84% of them with more than a
   minute on the clock and 80% taken on the very next move; by piece, queens
   are 30% of hung pieces, rooks 23%, knights 22%, bishops 18% and pawns 7%.
   https://chesstriage.com/how-to-stop-hanging-pieces/
2. Chess Triage, "Why do I keep losing at chess? What lost 5,364 games" - 54%
   of lost games turned on a piece left to be taken or a threat walked into;
   27% left a piece to be taken for nothing and 27% walked into the opponent's
   threat.
   https://chesstriage.com/why-do-i-keep-losing-at-chess/
3. ChessPivot, "Amateur Chess Observatory - Fall 2026" - of 13,754 pieces lost
   after being left hanging, 47% could still be saved at the moment of the
   mistake, and that share is flat from 400 to 2399.
   https://www.chesspivot.com/en/observatory/fall-2026
4. Chess Assist (GreasyFork 602571) - the public competitor lists "tactical
   threats, undefended pieces" on the board as a feature; the table in
   docs/research.md showed chess-wraith had arrows but no loose-piece read.
   https://greasyfork.org/en/scripts/602571-chess-assist

## What shipped

1. **Threats card in Live** (shipped). `hangingPieces` and `squareAttackers` in
   `src/60-analysis.js` read the board grid the rules engine already parsed and
   list every piece of a side that the opponent attacks and that is either
   undefended (loss is the full piece value) or attacked by a cheaper piece
   (loss is the difference). Kings, fair trades and attacked-but-held equal
   pieces stay out. The list sorts by loss, then piece value, then square, and
   caps at six. `statusView` in `src/90-boot.js` fills `threats.you` for our
   side and `threats.them` for the opponent, or null when there is no readable
   board. The card shows `Hanging` and `Their loose` with the square and the
   material at stake (`knight c3 (3)`), a state word (`1 hanging`, `none
   hanging`, `no board`), and a full list in the title. A pin or an x-ray
   defender is not modelled; the card names material, not the engine's verdict.
2. **Pieces card in Stats** (shipped). `gameReview` in `src/20-utils.js` now
   stores one row per piece moved (pawn, knight, bishop, rook, queen, king:
   lost, errors, moves), built from the piece groups the pattern already
   competes over. `readReview` in `src/62-report.js` validates the rows with
   the phase rule: zero stays zero, a missing or junk row is zero, a review
   with no piece rows is not a sample. `reportPieces` adds the rows up across
   the reviewed games in the current Side/Opening filter and names the
   costliest piece with its share of the total loss. The card shows one row per
   piece with centipawns, errors and share, `no moves` for a piece never
   moved, and a dash when no reviewed game carries piece rows.

## Verification

- `tests/unit/round71.test.js`: undefended piece, defended piece attacked by a
  cheaper pawn, fair trade, the opponent's side of the same board, empty and
  junk FEN, the cap and the summary text; the review piece rows, the storage
  reader with junk and old reviews, the aggregation with a costliest piece,
  clean games, bogus results and no history; the Live Threats card paint and
  its four states; the Stats Pieces card paint, its empty states.
- `tests/live/run.js`: round 71 drives the real panel in headless Chrome: the
  Threats card values and state, the Pieces card values, and both cards at
  1366 and 360 px for overflow.
- `npm run check`: English gate, build check, lint, unit suite, README and
  release checks, the browser suite and `node tools/release.js check`.

## Limits

- Attackers are read from the board grid, not from a search: pins, x-ray
  defenders and en passant are not modelled, so a pinned defender can hide a
  loose piece and a defended piece is treated as held.
- The piece breakdown is only as good as the stored review: a game finished
  before round 71 has phases and a pattern but no piece rows, and it is skipped
  by the card, never counted as zero.
- No live chess.com game was played; the browser checks run on the local
  fixture page.
