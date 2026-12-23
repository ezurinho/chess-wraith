# Round 1.150.0 research: endgames, punishing and mates

Date: 2026-12-23. Sources read before the work was designed.

## What the 2026 trainers say

- **Audit Chess** (comparison page, October 2026): an endgame profile, missed
  mates and blown wins. The same pages list "Period reports", "Mistake themes"
  and "Opening weaknesses".
- **FlawChess** (github.com/flawchess/flawchess, open source, 2026): endgame
  analytics by endgame type, so you can see which endings you reach and how
  you score in each one.
- **Zeitnot** (zeitnot-chess.com sample report): "Punishing: when your
  opponent blunders, you punish it 53% of the time" and "Endgames: which ones
  you reach and how you score".
- **Shahmat** (shahmat.io): "Endgames: which ones you reach and how you
  score" and "Mates: mate in one found vs missed".
- **Chess.com Insights** (CheckmateX review, November 2026): results by time
  of day and day of week, endings, openings and tactics.

## The gap

chess-wraith already had weekday and hour stats, best and worst hour, the
after-loss row, saves from lost games, stronger and weaker rivals and the
rating gap. It had no endgame profile: the review stored the phase rows and
the castling read, but not which endgame type a game reached. It had no
punishing read: the move log stored our loss on every move, but not the
opponent's blunder before it. And the review stored a plain reason on every
flagged move (`misses mate`, `misses mate in 3`, `allows mate in 1`), but no
card counted them.

## What 1.150.0 adds

- `endgameTypeFromFen(fen)` in `src/20-utils.js`: reads the endgame type from
  a FEN when there are ten men or fewer and the biggest piece is a queen,
  rook, bishop, knight or pawn. Bare kings return an empty string.
  `gameReview` stores `endgame: { type }` from the first endgame entry with a
  valid FEN, or from the final FEN when the game ended in the endgame.
- `gameReview` also counts `punish: { chances, punished, gaveBack }` from the
  opponent losses stored on our move log entries: a chance is an opponent
  loss of 100 cp or more, punished is our next move losing 50 cp or less,
  and gave back is our next move being a blunder. `gradedMoveEntry` in
  `src/95-play.js` stores `oppLoss` on our next move when the opponent just
  blundered, and `gameReport` passes `finalFen` from `src/96-scan.js`.
- `readReview` in `src/62-report.js` keeps a valid `endgame` and `punish`
  from storage, allows partial counts and drops junk.
- `reportEndgames(list)`: reviewed games with an endgame, the score, one row
  per type (queen, rook, bishop, knight, pawn) with games and score, and the
  best and worst type with two or more games. The **Endgames** card in Stats,
  right after Castling: `N reviewed`, `X% score`, `Queen` (`1 · 0%`), `Rook`
  (`2 · 75%`), `Bishop`, `Knight` and `Pawn`, with the best row green and the
  worst row red.
- `reportPunish(list)`: games, chances, punished, gave back and the punished
  share. The **Punishing** card in Stats, right after Conversion: `N
  reviewed`, `X% punished`, `Chances`, `Punished` (`2 of 4`) and `Gave back`.
- `mateCounts(flagged)` and `reportMates(list)`: missed mates, allowed mates
  and mate in one from the stored reasons. The **Mates** card in Stats, right
  after Mistake themes: `N reviewed`, `N missed · M allowed`, `Missed`,
  `Allowed` and `Mate in 1`.
- `reviewCsv` appends `endgame`, `punish_chances`, `punish_punished`,
  `punish_gave_back`, `mates_missed` and `mates_allowed`.
- Docs: `docs/research/round-1.150.0.md`, `docs/research.md` section and test
  count (102 files, 763 tests), `docs/PANEL.md`, `README.md`,
  `docs/VERIFY.md`.
