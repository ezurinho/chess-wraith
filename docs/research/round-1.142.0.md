# Research note - round 1.142.0 (2026-12-22)

Scope: three changes for CHESS WRAITH. First, draw the second and third engine
lines on the board with their scores. Second, make the move line name the
tactic. Third, show how clear the best move is against the second line. The
sources were read on 2026-12-22 before the code was written.

## Sources

- **Reddit r/Chesscom, "Multiple suggestion arrows"**
  (<https://www.reddit.com/r/Chesscom/comments/1wgpfoj/multiple_suggestion_arrows/>):
  a player says the analysis board used to show several suggestions and now
  shows exactly one arrow for the best move. The thread is the clearest ask
  for more than one arrow on the board.
- **Lichess forum, "Setting Multiple lines"**
  (<https://lichess.org/forum/lichess-feedback/setting-multiple-lines>):
  turning on multiple lines "results in three arrows". The Lichess feedback
  threads "arrows on analysis board" and "Showing more than one engine line"
  ask for the same thing: the engine already computes the lines, so show them
  on the board.
- **Louistuis/chess-analysis-extension**
  (<https://github.com/Louistuis/chess-analysis-extension>): a Chrome extension
  that draws up to five numbered, colour-coded arrows over the chess.com board.
  Each arrow has its score next to its end square, and when two lines end on
  the same square their numbers and scores are spread apart. The colour runs
  from green for the best line to red at 300 cp behind.
- **heloIJS/chess-see** (<https://github.com/heloIJS/chess-see>): a local
  Stockfish HUD with a green best arrow, a blue dashed second-best arrow and an
  amber dashed third-best arrow, plus a small live eval chip.
- **Vladnoflip/live-chess-analyzer**
  (<https://github.com/Vladnoflip/live-chess-analyzer>): MultiPV arrows with a
  score badge next to each arrow, and a text explanation of the selected move.
- **IchNukeDichWeg/Mephisto** (<https://github.com/IchNukeDichWeg/Mephisto>):
  multiple lines "each drawn with its rank and score", **Move confidence** (how
  much better best is than second) and **Explain moves** ("names the tactic,
  and stays quiet when it cannot be sure").
- **SketchDanylo/board-studio**
  (<https://github.com/SketchDanylo/board-studio>): Arrow Eval colours arrows
  by the move grade, and Rate Moves puts a badge on the move that led to the
  shown position.
- **Chess.com - Stockfish 19 Arrow Overlay** (Greasy Fork 604640,
  <https://greasyfork.org/en/scripts/604640-chess-com-stockfish-19-arrow-overlay>):
  local Stockfish 19 lite analysis with top-3 move arrows on chess.com.
- **Chess.com forum, "best move arrows in analysis board?"**
  (<https://www.chess.com/forum/view/game-analysis/best-move-arrows-in-analysis-board>):
  players expect the arrows to show on the board and notice when they do not.
- **Chess.com Game Review help**
  (<https://support.chess.com/en/articles/8584089-how-does-game-review-work>):
  the site's own review explains moves in words, which is the bar the plain
  move line is measured against.

## What the old code did well and what it missed

Good: the overlay already drew the best move in green and the opponent's best
answer in red, with a signature so a repaint with the same move did nothing.
The Lines card already listed up to four engine lines with their scores, and
the move line already named captures, castling, checks, mates, promotions and
development.

Missed:

- **One arrow on the board.** The Lines card showed the second and third lines
  as text, but the board only drew the top move and the reply. Every tool in
  the list above puts the other lines on the board too, and the Reddit thread
  is a direct complaint about one arrow.
- **No score on the board.** A player looking at the board had to look back at
  the panel to know how good the arrow was. Louistuis, chess-see and
  live-chess-analyzer all put the score next to the arrow.
- **The move line stopped at the piece.** "Develops the knight to f3" is true
  but says nothing about a fork, a pin, a piece that was hanging and is now
  saved, a piece that is now defended, or a capture that really wins material.
  Mephisto's "Explain moves" names the tactic and stays quiet when it cannot
  be sure.
- **No confidence read.** The Lines card showed the top lines but did not say
  whether the best move was far ahead of the second or a close call. Mephisto
  ships this as "Move confidence".

## Design choices for 1.142.0

- **Candidate arrows.** `paintBoardOverlay` takes two new flags,
  `candidatesEnabled` and `scoresEnabled`. With candidates on, lines 2 and 3
  are drawn under the best arrow: blue `#63c8ff` and gold `#ffd166`, thinner
  and more transparent than the green best arrow. A repeated move or a line
  without a move is skipped. The old call signature keeps the old behaviour
  and the old `data-sig` format, so the earlier overlay tests and any caller
  that does not pass the flags are unchanged.
- **Score pills.** Each drawn arrow (best, second, third) gets a small pill
  with its score: one decimal in pawns (`+1.4`, `-0.8`, `0.0`) or the mate
  count (`+M3`, `-M2`). The pill sits beside the shaft at its midpoint; a pill
  that would overlap an earlier one tries the other side and then a wider
  offset, and every pill is clamped inside the 8x8 viewBox. The reply arrow
  has no pill: its score is the line's score, not the score after the reply.
- **Two Tune switches.** `Candidate arrows` and `Arrow scores` live in the
  Board card, both on by default, both saved with the rest of the settings.
  Turning candidates off leaves the best arrow and the reply; turning scores
  off leaves the arrows and drops the pills.
- **Tactic reads in the move line.** `explainAttacks` and `explainTargets`
  read what the moved piece attacks from its new square. A fork needs two
  targets worth at least a piece (or the king and a piece) and a safe forking
  piece: the opponent's best capture on the destination square must not win
  material. A pin is a pin made by the moved piece, absolute pins first. A
  capture says `wins the knight on h3` only when the captured piece is worth
  at least a knight and the material stays won after the best recapture;
  otherwise it keeps `takes the ...`. A piece that was hanging before the move
  and is safe after it says `saves the knight`. A move that defends another
  piece that was hanging and is no longer hanging says `defends the bishop on
  c4`. A quiet move stays quiet: `develops the knight to f3`.
- **Confidence line.** `moveConfidence` reads the gap between the top two
  lines from the mover's side, the same way the chooser does. From 1.0 it is
  `clear`, from 0.4 `small edge`, below 0.4 `close call`, with the gap in
  pawns (`clear · +1.4 over the second line`). A forced mate for us is
  `forced mate in N`; a second line that is a mate against us is
  `clear · avoids mate`; a forced mate against us has no confidence to show.
  The line sits in the Lines card, so Simple and Advanced both show it.
- **Cheaper repaints.** The move line now runs a pin read, an exchange search
  and a hanging-piece read, so `statusView()` keeps the explanation by FEN,
  move and mate count instead of recomputing it on every engine info line.

## Limits

- The board shows at most three of our arrows (best, second, third) and one
  reply arrow. More lines stay in the Lines card.
- The pills are placed by a simple rule (midpoint, perpendicular offset, try
  the other side, then a wider offset), not a full packing solver. On a very
  crowded board two pills can still sit close together.
- The tactic reads are one move deep: they name what the moved piece attacks,
  pins or defends right after the move, not a longer combination. A fork is
  only named when the forking piece is not lost to the best capture.
- The confidence line compares the top two engine lines only. With one line,
  or with a forced mate against us, it says it is waiting or shows nothing.
- No live chess.com game was played; the unit tests and the headless Chrome
  check drive the real script against the local fixture.
