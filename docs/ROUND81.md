# Round 81: Retry puzzles from your own mistakes

Date: 2026-12-23. Sources read before the work was finished.

## 1. What the niche offers

- **Chess.com forum "Retry missing in Game Review"** (April 2026): players ask
  where the retry button went; "Game Review used to be very instructive when
  you could quiz yourself by trying to improve upon your poor moves".
- **Chess.com forum "I was tired of repeating the same blunders, so I built a
  tool that turns them into puzzles"** (March 2026): the worst blunders come
  back as interactive puzzles where you find the move you missed.
- **Blunder Tutor**: "Every blunder comes back until you get it right"; miss
  it and you see your move beside the best one, with the refutation.
- **Retake**: "you try first", "then you learn why", "your mistakes come
  back"; Stockfish 19 runs on the device.
- **Deblunder blunder trainer guide**: replay the position before your own
  blunder, hide the answer, choose a move as if you were playing; hide the
  answer until you commit, score the first attempt, show the cause on the
  board, use positions from your games; spaced repetition on day one, after a
  few days, then after a week or two. Lichess ships "Learn from your
  mistakes" with the same idea.
- **GuessTheMove.net** (October 2026): guess-the-move trainer with a score.

## 2. The gap

The Game review card listed every flagged move with its cost, the better move
and the plain reason, and the Drill queue scheduled the leaks of the Study
plan. But the review showed the mistake once and never asked you to redo it,
the flagged rows did not keep the position after the review was saved, and
the drills were topics ("review e4"), not the exact board where the piece was
hung.

## 3. What shipped

1. **The position stays with the flagged row**: `gameReview` stores `fen`,
   `uci` and `bestUci` on a flagged row when the move log has them;
   `readReview` keeps them from storage and drops junk; a row from an older
   game keeps its old shape.
2. **Retry puzzles**: `reportRetryPuzzles(list, limit)` gathers your own
   flagged moves that carry a position, a move and a different best move.
   The id is `<at>:<ply>:<san>:<loss>`; puzzles sort by cost, then newest.
3. **Spaced schedule**: `reportRetryQueue(puzzles, state, now)` reuses the
   drill queue's shape and `drillMark`: solve advances 1, 3, 7, 14 and 30
   days; show answer resets the puzzle to due now and counts a lapse. State
   is saved per account under `chess-wraith-settings-v1:retry:<account>`.
4. **The board**: `retryBoardCells(fen, flipped)` turns the FEN into 64 cells
   and flips for black. The Retry card in Stats draws them as buttons with
   the filled piece glyphs, marks the selected piece and its legal targets,
   and on solve or show answer marks the best move squares green and the
   played move square red. Clicks go through the rules engine, so only legal
   moves count.
5. **The card**: Stats -> **Retry** with `2 due · 0 scheduled`, the prompt
   (`find a better move · 3… · blunder · -200 cp`), the board, the message
   line and `show answer` / `next`. The Game review card's flagged rows get a
   small `retry` button that opens the same puzzle in Stats.
6. **Docs**: `docs/research/round-1.145.0.md`, `docs/research.md` section and
   test count (97 files, 736 tests), `docs/PANEL.md`, `README.md`,
   `docs/VERIFY.md`.

## 4. Files

- `src/20-utils.js`: `uciMoveText`, `fenText`; `gameReview` keeps `fen`,
  `uci`, `bestUci` on flagged rows.
- `src/62-report.js`: `readReview` keeps the three fields;
  `reportRetryPuzzles`, `retryStateKey`, `readRetryState`, `saveRetryState`,
  `reportRetryQueue`, `retryBoardCells`.
- `src/81-panel-html.js`: the Retry card in Stats.
- `src/82-panel.js`: `paintRetry`, `#retryClick`, `#retryShowAnswer`,
  `#retryNextPuzzle`, `#retryMark`, the retry button on review flags.
- `src/80-panel-css.js`: `.retry-card`, `.retry-board`, `.retry-cell`,
  `.retry-piece`, `.retry-msg`, `.rfretry` and paper overrides.
- `tests/unit/round145.test.js`: 6 checks.
- `tests/live/run.js`: the round 145 check and two new renders
  (`retry-1440x900.png`, `retry-1920x1080.png`).
