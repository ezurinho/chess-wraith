# Round 1.149.0 research: period report and castling habits

Date: 2026-12-23. Sources read before the work was designed.

## What the 2026 trainers say

- **Audit Chess** (features page, October 2026): "Period reports — today, this
  week, this month or your last 40 / 100 games against the period before."
  The same page lists an "Opening tree", "Opening weaknesses" and "35 tools".
- **Chesslord Insights** (chesslord.app/chess-insights): "Castling: when you
  castle, and how your games go when you don't", plus "Game phases", "Mates:
  mate in one found vs missed", "Time of day" and "Day of the week".
- **Zeitnot** (zeitnot-chess.com sample report): "Your king catches a cold in
  the center 29% of your games without castling", "Endgames: which ones you
  reach and how you score", "Punishing: when your opponent blunders, you
  punish it 53% of the time" and a report card graded out of 20.
- **Shahmat** (shahmat.io): "Patterns reads 1,000 of your games at once...
  thirty cards in the order a coach would read your games"; "Castling: when,
  which side, and how often you don't"; "Endgames: which ones you reach and
  how you score".
- **Chess.com Insights** (CheckmateX review, November 2026): accuracy and
  results over time, endings, openings and tactics; Diamond only.
- **Aimchess**: six core aspects scored against players at your rating, then
  drills.
- **ChessPivot**: "a profile of the tactical mistakes you repeat across your
  last 40 games".

## The gap

chess-wraith had single-window stats: the summary strip and the Form card
read the last 20 games, and the Accuracy card compared the last five reviewed
games with the five before them. It had no period report that puts the last
games against the period before across score, accuracy, loss per move,
blunders and errors, and no castling read at all: the move log already holds
our own moves with the SAN the board would show, so `O-O` and `O-O-O` were
sitting there unused.

## What 1.149.0 adds

- `reportPeriod(list, size = 10)` and `periodStats(rows)` in
  `src/62-report.js`: the last N games against the N before them. The archive
  keeps twenty games, so the default split is ten against ten; with fewer
  games both halves shrink together and the oldest extra game stays out. Each
  period carries games, wins, draws, losses, score, accuracy, loss per move,
  blunders per game and errors per game; a metric with no sample on either
  side reads null, never zero. Deltas compare the two periods, and a verdict
  word (`better`, `worse`, `even` or empty) counts the metrics that moved past
  their threshold (score 5, accuracy 1, loss per move 5, blunders and errors
  0.2). The label is `last 10 vs 10 before` and the detail names both values
  for every metric that has them.
- The **Period report** card in Stats, right after Form: `last 10 vs 10
  before`, the verdict word colored good, bad or even, and one row per metric
  like `75% vs 0% · +75%`, `50 cp vs 90 cp · -40 cp` or `0 vs 2 · -2`.
- `castleFromLog(entries, color)` in `src/20-utils.js`: reads our castling
  move from the move log (`O-O` or `O-O-O`, with a check or mate suffix when
  it gives one). A game with no castling move counts as `none` only after ten
  of our graded moves; a shorter game is not a sample and returns null.
  `gameReview` stores `castle` on the review, `gameReport` passes the colour,
  and `readReview` keeps a valid castling read from storage while an older
  review stays null instead of reading as "did not castle".
- `reportCastling(list)` in `src/62-report.js`: how many reviewed games
  castled, short or long, the score when castled and when not, the share and
  the average move number. The **Castling** card in Stats, right after Phases:
  `N reviewed`, `X% castled`, `Castled` (`2 of 4`), `Score castled` (`75%`),
  `Score not castled` (`0%`), `Short / long` (`1 / 1`) and `Average move`
  (`move 6`). With no castling data the card says `reviewed games` and `–`.
- Docs: `docs/research/round-1.149.0.md`, `docs/research.md` section and test
  count (101 files, 755 tests), `docs/ROUND85.md`, `docs/PANEL.md`,
  `README.md`, `docs/VERIFY.md`.
