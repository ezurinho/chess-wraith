# Round 84: Blunder check, safe or blunder, and a faster Stats pass

Date: 2026-12-23. Sources read before the work was finished.

## 1. What the niche offers

- **FlawChess** (open source, 2026): "Blunder Check": call each move good or
  blunder before it is played.
- **chess-analysis.org** (Lwsed, 2026): "Is this move safe?".
- **chesser / chessy** (2026): the "are you sure?" prompt.
- **Audit Chess**: "Mistake themes", "Opening tree", "Period reports".
- **Chessage Insights**: "Mistakes you repeat".
- **Zeitnot**: a coach report card with tilt, hours and endgame types.
- **mychessrating.app**: tilt and timing notes, opening rehearsal.
- **Chess.com Insights / Advanced Stats**: results by day, missed mates and
  tactic types.
- **chessatlas**: weak opening branches with a drill for each.

## 2. The gap

Retry asks for the best move on the board and Threat check asks what the
opponent threatens. Neither trains the first question at the board: "is this
move safe, or is it a blunder?" The stored reviews already hold the played
move of a flagged blunder and the best move of a flagged row. And the Stats
render recomputed every report on each paint, even on Live and every 150 ms
of engine progress; some of those reports call the rules engine.

## 3. What shipped

1. **The question pool**: `reportSafePuzzles(list, limit)` in
   `src/62-report.js` builds safe and blunder questions from the flagged rows
   of the reviewed games in the filter. A `blunder` row adds a blunder
   question with the played move (`lost N cp` when no reason was stored); any
   flagged row with a best move adds a safe question with the best move and
   the plain move words (`wins the rook on a8 with check`, else `the best move
   here`). Rows with no position, the same move as best, or an unknown label
   stay out. Half the cap is blunders, half is safe moves, the rest fills from
   the other kind. Each kind sorts by loss, then newest game, then earlier
   ply, then move name; the final order is a stable hash of the question id
   (`safeQuestionOrder`).
2. **The schedule**: `reportSafeQueue(puzzles, state, now)` in
   `src/62-report.js` uses the drill queue's spaced review: a right answer
   advances 1, 3, 7, 14 and 30 days, a wrong pick or show answer resets it to
   due now. The state is saved per account under
   `chess-wraith-settings-v1:safe:<account>` via `readSafeState` /
   `saveSafeState`. Due questions come first in hash order; scheduled ones
   follow by due time, then hash order.
3. **The card**: Stats -> **Blunder check**, right under Threat check:
   `your moves` or `N due · M scheduled`, the due count, the prompt `safe or
   blunder? · 3. e4`, a read-only 8x8 board with the move marked from square
   to square (flipped for a black move), the message `pick safe or blunder`,
   and the `safe` / `blunder` / `show answer` / `next` buttons. After a pick
   the answer squares turn green for a safe move or red for a blunder, the
   prompt reads `right! it is safe` / `right! it is a blunder` or `it is safe`
   / `it is a blunder`, and the message reads `solved · <reason>`, `wrong ·
   <reason>` or `answer shown · <reason>`. With no questions the card says
   `no questions yet` and `finish a reviewed game with a flagged blunder to
   build safe or blunder checks`.
4. **The Stats memo**: the Stats render keeps its report results in
   `statsMemo` keyed by the history array, the side filter, the opening filter
   and the archive size line (the short Mistakes to review list still reads
   the filtered rows each paint). A repaint on the same archive and filter
   reuses them instead of walking the archive again, including the threat
   check read that calls the rules engine. The drill queue gets the memoized
   ten-item study plan instead of building a second one.
5. **Docs**: `docs/research/round-1.148.0.md`, `docs/research.md` section and
   test count (100 files, 750 tests), `docs/PANEL.md`, `README.md`,
   `docs/VERIFY.md`.

## 4. Files

- `src/62-report.js`: `reportSafePuzzles`, `reportSafeQueue`,
  `safeQuestionOrder`, `safeStateKey`, `readSafeState`, `saveSafeState`; the
  drill queue takes a prebuilt plan.
- `src/81-panel-html.js`: the Blunder check card in Stats.
- `src/82-panel.js`: `paintSafe`, the answer / show answer / next handlers,
  the read-only mini board, the Stats memo.
- `src/80-panel-css.js`: the safe card wrap and the read-only board cursor.
- `tests/unit/round148.test.js`, the round 148 check in `tests/live/run.js`.
