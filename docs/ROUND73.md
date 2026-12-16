# Round 73 research — time controls and personal records

Date: 2026-12-16. Sources read before the cards were finished.

## 1. What the niche offers

- **Chess.com Stats** (<https://www.chess.com/insights>): record by time control
  (bullet, blitz, rapid, daily) with win/draw/loss and rating; the archive keeps
  the time class per game.
- **Lichess user page** (<https://lichess.org/@/ezurinho>): per-speed ratings and
  results, plus a compact activity/streak view over recent games.
- **OpeningTree** (<https://www.openingtree.com/>): imports a player's games by
  time control and shows results per opening; it does not summarise personal
  records such as cleanest game or best day.
- **Aimchess** (<https://aimchess.com/>): weekly report with results by time
  control, accuracy and improvement trends over the account's own games.
- **Chessable / Chess.com Insights**: record streaks and best games are shown
  as single highlights, not as a filterable Stats card.
- **chess-wraith 1.109.0**: Stats already had Accuracy, Phases, Pieces,
  Time trouble, Worst games, Study plan and Clean games, all read from the
  saved archive, but no per-time-control split and no personal-record card.

## 2. Features picked

1. **Time controls card** (`reportTimeClass`, `reportTimeControls` in
   `src/62-report.js`): the report stores `timeClass` when it is bullet, blitz,
   rapid or daily, older reports read `null`; the table adds only games that
   carry one, counts wins/draws/losses, score (draw = half point), mean accuracy
   and mean ACPL over the rows that have them, and names the best class by
   score, then sample size, then fixed order. The Stats CSV gains a trailing
   `time_class` column.
2. **Records card** (`reportRecords`): longest win streak, longest unbeaten
   streak (win or draw), cleanest ACPL game, best reviewed accuracy and the
   local day with the most wins; missing values are skipped and empty archives
   show dashes/`no games yet`. The JSON copy carries both cards.

## 3. Limits

- The saved rows before this release have no `timeClass`; they stay out of the
  table instead of being inferred from a missing clock.
- Streaks and records follow the active Side/Opening filter, not the full
  archive, matching the other Stats cards.
- No live chess.com game was played; verification uses the fixture page and
  recorded games.
