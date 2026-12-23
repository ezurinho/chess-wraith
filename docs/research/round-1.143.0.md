# Research note - round 1.143.0 (2026-12-23)

Scope: three changes for CHESS WRAITH. First, mark a bad last move on the
board with a small badge. Second, show the win, draw and loss chances from the
engine WDL table that the script already reads. Third, make the clock play
book moves and recaptures faster and the first move out of the book slower.
The sources were read on 2026-12-23 before the code was written.

## Sources

- **SketchDanylo/board-studio**
  (<https://github.com/SketchDanylo/board-studio>): a chess.com userscript
  with **Rate Moves**, "chess.com Game Review-style badges (Brilliant, Great,
  Best, Excellent, Good, Book, Inaccuracy, Mistake, Miss, Blunder) on the move
  that led to the shown position, with the move's squares tinted", and
  **Clutch pacing**, which "spends its clock like a person of its rating: the
  time left shared over the moves to come, less for book moves, recaptures and
  forced moves, more for hard ones".
- **Louistuis/chess-analysis-extension**
  (<https://github.com/Louistuis/chess-analysis-extension>): the analysis panel
  shows "win / draw / loss percentages for the best line, from the engine's
  `UCI_ShowWDL` output".
- **Chess.com Game Review help**
  (<https://support.chess.com/en/articles/8584089-how-does-game-review-work>)
  and **How are moves classified**
  (<https://support.chess.com/en/articles/8572705-how-are-moves-classified-what-is-a-blunder-or-brilliant-etc>):
  the site's review puts a badge on the move that led to the position and
  names the bands Inaccuracy, Mistake and Blunder.
- **Stockfish UCI docs**
  (<https://official-stockfish.github.io/docs/stockfish-wiki/UCI-Protocol-and-Stockfish-Commands.html>):
  `UCI_ShowWDL` makes the engine print `wdl <win> <draw> <loss>` in the info
  line, in permille for the side to move. The engine here already sets the
  option and parses the numbers.
- **A.C.A.S feedback** (Greasy Fork 459137, discussion 323821): users ask for
  opening book arrows and move ratings; the script has `bookMoveColorHex`,
  `bookMoveOpacity` and `enableMoveRatings` in its config.
- **Reddit r/chess, "What would you like to see improved on Chess.com?"**
  (<https://www.reddit.com/r/chess/comments/1ut2kk/what_would_you_like_to_see_improved_on_chesscom/>):
  players want the analysis board to answer on the fly while they click
  through a line, which this script already does by reading the board.

## What the old code did well and what it missed

Good: the Moves card already grades every one of our moves with the same
bands (clean, good, inaccuracy, mistake, blunder), the Session card shows the
last move's grade in words, and the engine already asks for WDL and stores
`{ white, draw, black }` on every line. The clock already shortens a move for
a capture, a check, a low clock and a small legal move count.

Missed:

- **The grade never reached the board.** A player looking at the board saw the
  arrows and the rings, but not that the last move was a blunder. Board Studio
  puts a Game Review-style badge on the move's square; chess.com's own review
  does the same.
- **The WDL numbers were thrown away.** `UCI_ShowWDL` was on and the parser
  filled `line.wdl`, but nothing in the panel ever showed it. Louistuis shows
  the win / draw / loss split for the best line.
- **The clock treated a book move like a hard think.** A person plays the
  opening from memory and recaptures at once, then slows down on the first
  move out of the book. The delay only knew capture, check, gap and move
  count, so a book move and a recapture got the same window as any other move.

## Design choices for 1.143.0

- **Move badge.** `statusView()` builds `moveBadge` for the last move on the
  board: our own move takes the loss from the last move-log entry, the rival's
  takes the measured loss for this position (`lossRecordedFen === snap.fen`).
  Only an inaccuracy, mistake or blunder gets a badge; a clean or good move
  gets none. `overlayBadgeBox` maps the three labels to `?!` (gold), `?`
  (orange) and `??` (red), puts the pill in the top-left corner of the
  destination square and keeps it inside the 8x8 board. `drawOverlayBadge`
  paints it last, on top of the arrows and the score pills, and it stays when
  the arrows are off. The Tune Board card has a `Move badge` switch
  (`moveBadge`, on by default) and the overlay signature includes the badge so
  a new grade repaints.
- **Chances line.** `statusView()` exposes `wdl` from the top line when the
  engine sent one. The Lines card shows `chances · white 62% · draw 28% ·
  black 10%` under the confidence line, from white's side like the eval bar.
  A line without a WDL table says `chances · no wdl from this engine`; no
  analysis yet says `chances · waiting for the engine`. Nothing is invented as
  33/33/33.
- **Book and recapture pacing.** `movePacing(snap, move, bestSan)` reads the
  move list and the offline book: `isBook` when the line after the move is
  still in the book, `leftBook` when the line was in the book and the move
  leaves it, `isRecapture` when the move captures on the square of the last
  move. `computeDelay` multiplies the window by 0.82 for a book move, 0.72
  for a recapture and 1.12 for the first move out of the book. The flags are
  passed from `scheduleAutoMove` in `src/94-auto.js`.

## Limits

- The badge is one move deep and uses the loss the script already measured:
  the rival's loss comes from the normal analysis, not the full-strength
  measurement used for our own moves, so a rival badge can be a little
  stricter or looser than the Moves card.
- The badge only marks inaccuracy, mistake and blunder. Clean and good moves
  get no badge on the board; the Moves card still lists every grade.
- The chances line is for the best line only, and only when the engine sends
  WDL. The fallback engine does not, so the line says so.
- The book is the small offline book the Session card already uses; a move
  outside it is not a book move, and the first move out of the book is only
  named when the line was inside the book before it.
- No live chess.com game was played; the unit tests and the headless Chrome
  check drive the real script against the local fixture.
