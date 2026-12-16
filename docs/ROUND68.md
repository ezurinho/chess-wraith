# Round 68: opening leaks and the per-game opening tip

Date: 2026-12-16

The archive already ranked openings by loss per move and the review card named
the costliest pattern of one game. Neither answered the question a player asks
after a loss: which opening do I keep losing, and what should I do about it in
the next game? This round adds an Opening leaks card in Stats and a short
opening tip under the Game review card.

## Sources

1. Chess.com Help, "How does Game Review work?" - the review names the opening
   played, the number of games played in it, the results and a suggested course.
   https://support.chess.com/en/articles/8584089-how-does-game-review-work
2. Chess.com, "Game Review Now Available For All Chess.com Members" - find
   which openings lead to wins and which lead to losses.
   https://www.chess.com/news/view/chesscom-releases-new-game-review
3. Chessbook, "Free Chess Opening Leak Report" - ranks recurring opening
   mistakes by expected points lost and offers one fix per leak.
   https://chessbook.com/opening-report
4. Audit Chess - "Opening Trouble: your most costly openings ranked by win rate
   and eval loss".
   https://www.auditchess.com/analyze
5. ScriptChess Multi-Game Analyzer - one report across many games naming the
   openings that work and the ones that do not.
   https://scriptchess.com/tools/multiple-chess-games-analyzer

## What shipped

1. **Opening leaks card in Stats** (shipped). `reportOpeningLeaks` in
   `src/62-report.js` reuses `reportOpeningRows` and keeps openings with two or
   more games and at least one loss. Rows sort by losses, then loss rate, then
   lower score, then sample size. Each row carries `lossRate` and a short
   `advice` string from `openingAdvice`: 60% losses or more asks to review the
   first 8 moves with the record, 80 cp/move or more asks to drill the line,
   two or more losses asks to check the first 8 moves, and anything else asks
   to review the lost games after move 8. The card shows the top three rows;
   each row is a button that filters Stats by that opening (clicking the active
   row clears the filter). One-game openings and `unknown` stay out.
2. **Opening tip in the Game review card** (shipped). `reportOpeningSuggestion`
   reads the same leak rows for the opening of the last finished game. A known
   leak returns its advice; an opening with fewer than two games asks for a
   second sample; an opening with two or more games and no losses says to keep
   it; an unknown or missing opening asks for two games in one opening. The tip
   is hidden when there is no finished game.

## Verification

- `tests/unit/game-review.test.js`: leak ordering, loss rate, advice thresholds,
  one-game/unknown exclusion, suggestion branches, panel painting of the tip and
  the card, click-to-filter, empty state and 360 px fit.
- `tests/live/run.js`: a real headless Chrome page paints the tip and the card,
  checks the values, clicks a leak row and measures both cards at 1366 and
  360 px for overflow.
- `npm run check`: English gate, build check, lint, unit suite, README and
  release checks, the browser suite and `node tools/release.js check`.

## Limits

- The archive stores the opening label only; the leak is by opening name, not
  by exact variation or move number. The tip is a short deterministic action,
  not a generated course.
- Two games is the minimum sample. A single loss is not shown as a pattern.
- No live chess.com game was played; the browser checks run on the local
  fixture page.
