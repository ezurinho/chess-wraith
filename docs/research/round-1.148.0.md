# Round 1.148.0 research: safe or blunder, and a faster Stats pass

Date: 2026-12-23. Sources read before the work was designed.

## What the 2026 trainers say

- **FlawChess** (open source, 2026): "Blunder Check": the review asks you to
  call each move good or blunder before it is played, then shows what the
  engine thinks. The same site lists personalized puzzles from your own
  blunders and "20+ motifs".
- **chess-analysis.org** (Lwsed, 2026): "Is this move safe?": a one-tap
  judgement drill on a real position before the move is revealed.
- **chesser / chessy** (2026): the "are you sure?" prompt that makes a player
  commit to a call before the answer shows.
- **Audit Chess** (comparison page, October 2026): "Mistake themes", "Opening
  tree" and "Period reports: the last 40 games against the period before".
- **Chessage Insights**: "Mistakes you repeat".
- **Zeitnot** (zeitnot-chess.com): a coach report with tilt, best and worst
  hours, king safety and endgame types, graded like a report card.
- **mychessrating.app**: tilt and timing notes, opening rehearsal and goals.
- **Chess.com Insights / Advanced Stats**: results by time of day, missed
  mates and tactic types.
- **chessatlas**: weak opening branches with a drill for each one.

## The gap

chess-wraith already turns your flagged moves into two drills: **Retry** asks
for the best move on the board and **Threat check** asks what the opponent
threatens. None of them trains the first question a player asks at the board:
"is this move safe, or is it a blunder?" The stored reviews already hold both
halves of that question: the played move of a flagged blunder and the best
move of any flagged row (the engine's answer). Nothing used them as a quick
call.

On the code side, the Stats render ran every report function on each paint,
including while the Live tab was open and while the engine repainted every
150 ms. Several of those reports walk the whole archive and the threat read
calls the rules engine. The same archive and filter gave the same answers
again and again.

## What 1.148.0 adds

- `reportSafePuzzles(list, limit)` in `src/62-report.js`: builds the question
  pool from the flagged rows of the reviewed games in the filter. A row with
  the label `blunder` adds a **blunder** question with the played move and its
  reason (`lost N cp` when the review stored none); any flagged row with a
  best move adds a **safe** question with the best move and the plain move
  words (`wins the rook on a8 with check`, else `the best move here`). A row
  with no position, a played move equal to the best move or an unknown label
  stays out (an unknown label is not a blunder). The pool takes half blunder
  questions and half safe questions up to the limit, fills the rest from the
  other kind, sorts each kind by loss, then newest game, then earlier ply,
  then move name, and shuffles the result with a stable hash of the question
  id (`safeQuestionOrder`).
- `reportSafeQueue(puzzles, state, now)` in `src/62-report.js`: puts the pool
  on the same spaced schedule as the drill queue (`drillMark`, 1, 3, 7, 14 and
  30 days; a wrong pick or show answer resets it to due now), saved per
  account under `chess-wraith-settings-v1:safe:<account>` with the
  `readSafeState` / `saveSafeState` helpers. Due questions come first in hash
  order; scheduled ones follow by due time.
- The **Blunder check** card in Stats, right under Threat check: `your moves`
  or `N due · M scheduled`, the due count, the prompt `safe or blunder? · 3.
  e4`, a read-only 8x8 board with the move marked from square to square
  (flipped for a black move), the message `pick safe or blunder`, and the
  `safe` / `blunder` / `show answer` / `next` buttons. After a pick the board
  turns the squares green for a safe move or red for a blunder, the prompt
  reads `right! it is safe` / `right! it is a blunder` or `it is safe` / `it
  is a blunder`, and the message reads `solved · <reason>`, `wrong · <reason>`
  or `answer shown · <reason>`. With no questions the card says `no questions
  yet` and `finish a reviewed game with a flagged blunder to build safe or
  blunder checks`.
- **Stats memo**: the Stats render keeps its report results in `statsMemo`
  keyed by the report history array, the side filter, the opening filter and
  the archive size line (the short Mistakes to review list still reads the
  filtered rows each paint). A repaint on the same archive and filter (engine
  progress, a button on another tab) reuses the values, and the drill queue
  gets the already built ten-item study plan instead of building a second
  one. A new game array or a filter change starts a new pass.
- Docs: `docs/research/round-1.148.0.md`, `docs/research.md` section and test
  count (100 files, 750 tests), `docs/ROUND84.md`, `docs/PANEL.md`,
  `README.md`, `docs/VERIFY.md`.
