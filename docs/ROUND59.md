# Round 59 research: accuracy, the move in words and the book

Date: 2026-12-15

A number under the board does not tell a player what the arrow means, and one
average for the game hides the opponent. This round borrows three ideas that
free chess helpers already ship.

## Sources

1. Lichess, accuracy formula (win% curve and the 103.1668 / 0.04354 constants
   used for a move's accuracy), as published by lichess-org. https://github.com/lichess-org/lila
2. chee, live chess analysis overlay: move grades, accuracy, multiple arrows
   and hint-only pages. https://chromewebstore.google.com/detail/chee-live-chess-analysis/ekgoeikafahejbjhpandajnomnohlang
3. ChessHelper.ai: reply arrow, eval bar and human-like play. https://chesshelper.ai/
4. Chess.com Insights: accuracy shown next to results so a record is read with
   the play behind it. https://www.chess.com/insights

## Three ideas

1. **Accuracy for both sides** (shipped). `moveAccuracy` maps the eval before
   and after a move through the win% curve, `meanAccuracy` averages only real
   samples. The Moves card prints `accuracy · you` and `accuracy · rival`.
2. **Move line under the verdict** (shipped). `explainBestMove(fen, uci)` turns
   the top line into one plain sentence; illegal or missing input stays empty.
3. **Opening book and reply arrow switch** (shipped). `openingBook` matches the
   longest SAN prefix in a small offline table and says book or out of book;
   the reply arrow gets its own saved switch in Tune.

## Not shipped

- Puzzle / daily hint-only mode: it needs a real page fixture for chess.com
  puzzle pages, and inventing selectors from memory would be a guess. Left for
  a round that can record the page.
