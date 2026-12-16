# Round 72: study plan, clean games and stats JSON

Date: 2026-12-16

The archive already knew which openings leak and which games hurt most. Two
questions were still open: what should the player study next, and what do the
clean games look like? This round adds a Study plan card, a Clean games card
with the best reviewed games, and a JSON copy of the Stats view.

## Sources

1. Aimchess, player report - time management, advantage capitalization and
   opening performance, then a weekly study plan built from the player's own
   mistakes. https://aimchess.com/ and
   https://chesscoursefinder.com/skills/game-review-and-analysis-tools
2. Audit Chess, features - game review with accuracy by phase, and a list of
   games sortable by accuracy, phase accuracy and blunders to find best games.
   https://www.auditchess.com/features
3. Lumichess, insights - stats dashboard for Chess.com and Lichess: openings
   that score, opponents, time of day and rating by time control.
   https://lumichess.com/insights
4. Chess.com, Advanced Stats - strengths and weaknesses by phase for Diamond
   members, compared across supported time controls.
   https://support.chess.com/en/articles/15451190-how-do-i-use-advanced-stats
5. ChessRank, free stats dashboard - accuracy and results per time control,
   best and worst openings, rating trends. https://chessrank.org/chess-stats
6. Chessvision, Insights - review gaps in opening preparation and missed
   endgame chances, then turn one position into a Study.
   https://chessvision.ai/docs/library/insights

## What shipped

1. **Study plan card in Stats** (shipped). `reportStudyPlan` in
   `src/62-report.js` ranks up to three next actions from the games in the
   current filter, using the same helpers as the cards above it: the biggest
   opening leak (two or more games, at least one loss), a costliest pattern
   repeated in two or more games, a weak phase with two or more errors, and
   time trouble with at least three graded moves under 30 s and at least one
   error. Fewer samples return an honest empty state (`no repeated leak yet`
   or `finish a reviewed game to build a plan`). Rows with an opening filter
   Stats, matching the leak and worst-game rows.
2. **Clean games card in Stats** (shipped). `reportBestGames` counts reviewed
   games with zero blunders in a row (current and best), names the newest
   clean game with its opening, result and accuracy, and lists up to three
   best reviewed games in the filter sorted by accuracy, then fewest
   blunders, then fewest errors, then newest. Unreviewed games are skipped,
   never counted as clean or as a broken streak; a missing accuracy stays
   `–`.
3. **Stats JSON copy** (shipped). `statsJson` writes one JSON document
   (`schema: chess-wraith-stats`, version 1) for the active Side/Opening
   filter with summary, sides, opening leaks, accuracy, time pressure,
   conversion, phases, clean streak, study plan and compact game rows.
   `copy json` in the Openings card calls `copyStatsJson` in `src/90-boot.js`,
   confirms `stats json copied (N)` and refuses an empty filter instead of
   copying a blank.

## Verification

- `tests/unit/study-best.test.js`: clean streak skips unreviewed games, best
  row ordering and ties, study plan ranking and sample guards, JSON shape,
  null cells and filter fallback.
- `tests/live/run.js`: round 71 drives the real panel in headless Chrome:
  plan rows, clean streak values, click-to-filter, JSON copy and footer,
  and fits the new cards at 1920, 1440 and 390 px (PNG in `docs/renders/`).
- `npm run check`: English gate, build check, lint, full unit suite, README
  check, browser suite and release check.

## Limits

- The plan is deterministic advice from the stored numbers, not a generated
  course. It does not know time controls because the stored game report does
  not carry one.
- The JSON copy describes the last 20 saved games and the active filter only.
- No live chess.com game was played; the browser checks use the local fixture.
