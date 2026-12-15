# Round 60: the blunder shield

Date: 2026-12-15

The chooser already had a human slack and a deeper second look, but the slack
was a flat centipawn window. A 35 cp drift in a quiet position was treated the
same as a 35 cp drift that throws the game. This round adds a veto between the
search and the weighted pick.

## Sources

1. Lichess, "Lichess Accuracy metric" — accuracy and win-probability curve.
   https://lichess.org/page/accuracy
2. Lichess, "Blunder, mistake or inaccuracy: how does Lichess decide?" —
   win-probability drops and the nonlinear cost of a mistake.
   https://lichess.org/@/tolius/blog/blunder-mistake-or-inaccuracy-how-does-lichess-decide/lGMJZrYw
3. Chess.com Help, move classification thresholds (expected points lost).
   https://support.chess.com/en/articles/8572705-how-are-moves-classified-what-is-a-blunder-or-brilliant-etc
4. Microsoft Research, "The human side of AI for chess" — matching human play
   is not the same as playing weak: strength and style are separate dials.
   https://www.microsoft.com/en-us/research/blog/the-human-side-of-ai-for-chess

## What shipped

- **Blunder shield** (`blunderShield`, on by default): any non-book move that
  loses 25 cp or more is removed from the chooser's candidate list. Moves
  within 0-24 cp keep their weighted variety, so the play stays human; a move
  that would be counted as a blunder is never spent out of the slack. Weak
  account models (`targetElo` below 1320 with level play) keep their deliberate
  misses, and the switch in Tune turns the guard off.
- `tools/winrate.js` on the same 2,000 seeded model games: win rate 68.7% ->
  86.4%, blunder rate (>=25 cp) 4.4% -> 0.0%. The model is a regression signal
  for the chooser, not a rating claim: no real Chess.com game was played.
- The existing live winning-chances graph and the auto rematch ladder are
  unchanged; the browser suite already drives both through the real fixture
  and real dialogs.

## Not verified here

A real online game on Chess.com with a human, clocks and a real account was
not played. Strength numbers above come from the centipawn chooser model and
the deterministic unit checks, not from games against humans or Stockfish.
