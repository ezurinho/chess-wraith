# Round 74: Spaced drill queue

## Why this feature

The repository already had a Study plan that ranked leaks from the stored games
(opening, costly pattern, weak phase, time trouble). A plan is a list, not a
training loop. The next step was to close the loop with a small per-account
spaced-repetition queue: review a drill today, mark it done and see it again in
1, 3, 7, 14 and 30 days, or press again to send it back to today.

Competitor research compared Chess.com Game Review and Advanced Stats, Lichess
analysis and Insights, Aimchess, Chessable, Chessvision, Wiazir, FlawChess and
ChessRank. The strongest local gap was a review -> drill -> due-date loop that
works without an account or a cloud service:

1. Lichess features and Insights (free analysis, mistakes-to-training, insights):
   https://lichess.org/features
   https://lichess.org/blog/VmZbaigAABACtXQC/chess-insights
2. Chess.com Game Review / Advanced Stats (unlimited review and advanced stats
   sit behind paid tiers):
   https://support.chess.com/en/articles/8562418-what-does-each-level-of-premium-membership-get-me
   https://support.chess.com/en/articles/15451190-how-do-i-use-advanced-stats
3. Aimchess (personalized weekly plan and mistake training, paid):
   https://aimchess.com/
4. Chessvision Insights (review gaps and turn a position into a study):
   https://chessvision.ai/docs/library/insights
5. FlawChess (blunder-rate trends, training days and streaks, open source):
   https://github.com/flawchess/flawchess
6. Wazir (rating, score and accuracy trends, local tool):
   https://github.com/shreyashchandra/Wazir

## What shipped

1. **Drill queue card in Stats.** `reportDrillQueue` in `src/62-report.js`
   converts the same real plan items into a due-first queue. Each card shows
   the drill title, the evidence that created it, a due label (`due now` or
   `in Nd`) and the box (`box 0/5` to `box 5/5`). With no repeated leak the
   card stays honest: `no drills yet` and the plan's empty-state sentence.
2. **Spaced repetition per account.** `done` advances a drill to 1, 3, 7, 14
   and 30 days; `again` resets it to today and increments lapses. State is
   stored under `chess-wraith-settings-v1:drills:<account>` and cleaned field
   by field on read; junk, prototype keys and malformed JSON are discarded.
   The queue never jumps over a due date or invents a card without the plan's
   own sample floor (two games, two errors or three timed moves).
3. **Filter link.** An opening drill title is a button that filters Stats by
   that opening, matching the Study plan and opening leak rows. The drill list
   follows the active Side/Opening filter, while the Next study band still
   reads the whole archive.
4. **Dark first, compact rows.** The new rows use the existing tokenised
   surfaces and accent, lowercase labels, a short border/colour transition,
   keyboard focus rings and a single-column layout below 420 px. No new
   modal, no ambient animation and no external request were added.

## Verification

- `tests/unit/drill-queue.test.js`: plan-to-queue ordering, due and scheduled
  counts, interval progression, reset and lapses, per-account storage,
  malformed state cleanup, panel paint, done/again clicks and opening filter.
- `tests/live/run.js`: round 74 drives the real built script in headless
  Chrome, checks the queue, saves done/again to local storage, filters by
  opening and fits the card at 1920, 1440 and 390 px. Captures go to
  `docs/renders/stats-drill-<size>.png` when `CHESS_SHOTS=1`.
- `npm run check`: English gate, build check, lint, full unit suite, README
  check, browser suite and release check.

## Limits

- The queue is a spaced reminder list built from stored review numbers, not a
  generated puzzle course. It does not create chess positions or run a solver.
- The due clock is local browser time. Clearing site data or changing browser
  profile removes the queue state, the same as the saved game history.
- No live Chess.com game was played; the browser check uses the local fixture
  page with synthetic graded moves.
