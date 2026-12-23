# Research note - round 1.145.0 (2026-12-23)

Scope: one change for CHESS WRAITH. The flagged moves of your own games come
back as retry puzzles: the position before the move sits on a small board, the
answer stays hidden until you pick a move or press show answer, and the puzzle
returns on a spaced schedule. The sources were read on 2026-12-23 before the
code was written.

## Sources

- **Chess.com forum, "Retry missing in Game Review"**
  (<https://www.chess.com/forum/view/help-support/retry-missing-in-game-review>):
  April 2026 thread. "Where did the retry move button go?" and "Game Review
  used to be very instructive when you could quiz yourself by trying to
  improve upon your poor moves." The retry button was removed by design and
  players miss it.
- **Chess.com forum, "I was tired of repeating the same blunders, so I built a
  tool that turns them into puzzles"**
  (<https://www.chess.com/forum/view/game-analysis/i-was-tired-of-repeating-the-same-blunders-so-i-built-a-tool-that-turns-them-into-puzzles>):
  March 2026 thread. The author says random puzzles did not help much and
  learning from his own mistakes did; the app serves the worst blunders as
  interactive puzzles where you find the move you missed.
- **Blunder Tutor** (<https://blundertutor.com/>): "Every blunder comes back
  until you get it right." "Each blunder becomes a puzzle from your own game.
  Miss it, and you see your move beside the best one, with the refutation."
  Spaced repetition brings missed positions back until the right move is a
  reflex.
- **Retake** (<https://github.com/Ali-Baharii/retake>): "Replay your chess
  mistakes until they stick." The three steps are "Coach: you try first",
  "Then you learn why" and "Your mistakes come back"; Stockfish 19 runs on the
  device and nothing is uploaded.
- **Deblunder, "Chess blunder trainer: practice your own mistakes"**
  (<https://deblunder.com/en/guides/chess-blunder-trainer/>): "Take the
  position from your game right before you blundered, put it on an empty
  board, hide the solution and choose a move as if you were still playing."
  The minimum for a trainer: "Hide the answer until you commit to a move",
  "Score the first attempt, not the corrected one", "Show the cause on the
  board" and "Use positions from your games". Spaced repetition: solve on day
  one, again after a few days, then after a week or two. It also notes that
  Lichess ships "Learn from your mistakes", which shows your move in red and
  asks you to find a better one before revealing anything.
- **GuessTheMove.net** (<https://ontheroadtochessmaster.substack.com/p/introducing-guessthemovenet>):
  October 2026 guess-the-move trainer with a score and an optional clock, the
  same "you try first" idea for whole games.
- **Reddit r/lichess, "Puzzle mode ... explains your mistake in plain
  english"** (<https://www.reddit.com/r/lichess/comments/1usy3oi/introducing_puzzle_mode_to_my_free_chessreview/>):
  the app makes puzzles from your own blunders; the top reply asks for a mode
  that trains the patterns you miss most.

## What the old code did well and what it missed

Good: the Game review card lists every flagged move with its cost, the better
move and the plain reason (`leaves the knight on f6 hanging`), the Mistakes to
review card gathers the same rows in Stats, and the Drill queue schedules the
leaks of the Study plan with 1, 3, 7, 14 and 30 day intervals.

Missed:

- **The review showed the mistake once, it did not ask you to redo it.**
  Reading that the engine preferred another move is recognition; choosing the
  move yourself is recall. Every tool in the sources above is built on that
  difference, and chess.com removed its own retry button in 2026.
- **The flagged rows did not keep the position.** Round 5 stored the FEN
  before the move, the move and the best move only long enough to write the
  why line; the review dropped them on save, so nothing could replay the
  position later.
- **The Drill queue trains leaks, not positions.** "review e4" or "drill
  middle game" is a topic; it is not the exact board where you hung the
  knight.

## Design choices for 1.145.0

- **Keep the position with the flagged row.** `gameReview` now stores `fen`,
  `uci` and `bestUci` on a flagged row when the move log has them (validated
  by `fenText` and `uciMoveText` in `src/20-utils.js`); `readReview` keeps
  them from storage and drops junk. A row from an older game keeps its old
  shape and stays out of the puzzles.
- **Retry puzzles.** `reportRetryPuzzles(list, limit)` in `src/62-report.js`
  gathers the flagged moves of your own games that carry a position, a move
  and a different best move. The id is `<at>:<ply>:<san>:<loss>`, so the same
  move is one puzzle and the review card can point at it. Puzzles sort by
  cost, then newest game.
- **Spaced schedule.** `reportRetryQueue(puzzles, state, now)` reuses the
  drill queue's shape and `drillMark`: solve advances 1, 3, 7, 14 and 30
  days; show answer resets the puzzle to due now and counts a lapse. State is
  saved per account under `chess-wraith-settings-v1:retry:<account>`.
- **The board.** `retryBoardCells(fen, flipped)` turns the FEN into 64 cells
  (square, piece, colour) and flips for black, the way the flagged side saw
  the board. The Retry card in Stats draws them as buttons with the filled
  piece glyphs (white painted white with a dark edge), marks the selected
  piece and its legal targets, and on solve or show answer marks the best
  move squares green and the played move square red. The click path uses the
  rules engine (`Chess.parseFen`, `Chess.generateLegalMoves`, `Chess.moveToUci`),
  so only legal moves count; a promotion picks the best move's piece when it
  matches, else the queen.
- **The card.** Stats -> **Retry**: `2 due · 0 scheduled`, the prompt
  (`find a better move · 3… · blunder · -200 cp`), the board, the message
  line (`not the best · try again (1 wrong)`, `solved · misses the pin on b5`,
  `answer shown · leaves the pawn on e3 hanging`) and two buttons: `show
  answer` and `next`. The Game review card's flagged rows get a small `retry`
  button that opens the same puzzle in Stats.

## Limits

- A puzzle needs a game played after 1.145.0 (or a review saved with the
  position), because older reviews did not keep the FEN.
- The puzzle accepts the stored best move only. A different move that is also
  good is marked "not the best"; the engine is not asked again at retry time.
- The board is a small 8x8 grid in the panel; it does not drag pieces, and a
  promotion is auto-queen unless the best move is another piece.
- No live chess.com game was played; the unit tests and the headless Chrome
  check drive the real script against the local fixture.
