# Round 62: clock reserve, pressure guard and auto-next only

Date: 2026-12-16

Auto-rematch was already out of the button ladder (round 61.98), but the
`preferRematch` switch and stored key still existed, and the clock bound only
looked at the raw time left. This round removes the switch for good and makes
the clock a first-class part of move selection.

## Sources

1. Chess Programming Wiki, "Time Management" — base/20 + increment/2 baseline
   and the clock-driven budget. https://www.chessprogramming.org/Time_Management
2. Russek, "Time Spent Thinking in Online Chess Reflects the Value of
   Computation", Cognitive Science 2025 — faster moves as the clock drops.
   https://onlinelibrary.wiley.com/doi/10.1111/cogs.70119
3. Lichess blog, "How does the Clock impact the Rate of Mistakes?" — blunder
   rate rises in low time while inaccuracies do not.
   https://lichess.org/@/jk_182/blog/how-does-the-clock-impact-the-rate-of-mistakes/JSazQplM
4. Chess.com Help, lag forgiveness — 500 ms per move plus a 1000 ms bank, so a
   click needs real margin on the clock.
   https://support.chess.com/en/articles/8615369-what-is-lag-forgiveness-why-did-the-clocks-suddenly-change
5. Chess.PhD, "Chess Time Management" — keep a reserve and cap a single think.
   https://chess.phd/blog/chess-time-management

## What shipped

- **Auto-next only**: `preferRematch`, `REMATCH_PRIORITY` and the rematch-first
  switch are gone from config, defaults, UI and docs. The ladder only picks
  new-game buttons; old `preferRematch` / `autoRematch` keys are deleted on
  load. `autoRematch` is renamed `autoNext` (fixed on).
- **Clock reserve**: `clockFloorSeconds` (default 12 s) now protects a reserve
  in both the move search and the engine watchdog. Spendable time is what is
  left after the reserve (capped at 35% of the clock); search keeps up to 125
  ms per spendable second, floor 150 ms; the watchdog uses 600 ms per
  spendable second, floor 900 ms.
- **Pressure guard**: at or below the floor the chooser narrows human slack to
  12 cp, suppresses level-play deliberate misses and improvised moves, and
  applies the blunder-shield veto regardless of account level.
- **Live clock card**: Live shows time left, the move budget and the reserve
  kept, with `ok` / `watch` / `low` state styling. Lowercase labels, existing
  theme variables, no new animation.

## Evidence and limits

- Unit tests cover the reserve math, `clockPlan`, the watchdog deadline, the
  pressure guard (slack + no improvised miss) and the clock card render.
- `tools/winrate.js 400`: 342 wins (85.5%), 58 draws, 0 losses, 0.0% blunders
  in the seeded chooser model (the model has no clock; it is a regression
  signal, not a rating claim).
- No real Chess.com game with a human, clocks or a real account was played.
  The live advantage graph and auto-next ladder are exercised by the headless
  browser suite against the real page fixture; they are not a live-account
  test.
