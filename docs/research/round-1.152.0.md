# Round 1.152.0 research: book check and move number

Date: 2026-12-23. Sources read before the work was designed.

## What the 2026 trainers say

- **Lumichess** (lumichess.com/ai-coach/opening-trainer): "A chess opening
  trainer built from the games you play. Most opening trainers start from a
  book. This one starts from your games." It reads the account's games, finds
  the openings that go worse, and drills positions from those same lines.
- **Chess Second** (chesssecond.info): "Build a repertoire from your own
  games... Chess Second reads your games and turns the openings you play most
  into books."
- **FlawChess** (flawchess.com and github.com/flawchess/flawchess, open
  source, 2026): "Bookmark your favorite openings, compare their performance,
  and see how your opening study impacts your win rate over time." Its feature
  list also has "Time management stats: clock advantage/deficit at endgame
  entry, performance under matching time pressure vs opponents, flag rates
  per time control."
- **Response Time Distributions in Rapid Chess** (Sigman, Etchemendy, Slezak
  and Cecchi, Frontiers in Neuroscience, 2010, PMC2965049): "During opening
  play, players are less likely to blunder less since they use previous
  knowledge and less pieces are exposed. In addition, as the game proceeds,
  players have progressively..." The paper reads the goodness of every move
  from the position value, so the error rate can be split by move number.
- **Intuition and deliberation in elite expertise** (Vidulich and Tsang,
  Cognitive Research: Principles and Implications, 2026, PMC13100097): the
  blunder propensity table by move number is near zero in moves 1-20 and
  rises in the middle game (about 0.11 in moves 21-25, 0.14 in 26-30, 0.16 in
  31-35 and 0.21 in 36-40) before the time control changes it again.
- **ChessReflex** (brodykretz.com/projects/chessreflex): "Reviews are
  scheduled with FSRS, a spaced repetition algorithm... pulls your public
  games, finds the first spot where you blundered, and asks you to find the
  move you missed."

## The gap

chess-wraith had an Opening tree (the lines you play) and a Book row (the next
book move from the current position), but no opening trainer: the stored
opening lines were only a view, never a drill. It also had Mistake squares
(where mistakes land) and Mistake themes (why they happen), but no view of
when they happen: every flagged row already stored its ply, so the move
number was free to read.

## What 1.152.0 adds

- `reportBookPuzzles(list, limit)` in `src/62-report.js`: replays the stored
  opening line of every game with a known colour from the start position and
  records the position before each of the account's own moves in the first
  eight plies. Positions group by FEN; the most played move is the answer and
  the other moves of the archive fill the options first, then legal moves
  from the position until there are three. A position with fewer than two
  options (a forced move) stays out, and a line that does not replay stops at
  the bad move. Questions sort by games, then newest game, then id.
- `reportBookQueue(puzzles, state, now)`: the same spaced schedule as the
  other drill cards (1, 3, 7, 14 and 30 days; show answer resets to due now).
  `bookStateKey`, `readBookState` and `saveBookState` keep it per account
  under `:book:<account>`.
- The **Book check** card in Stats, right after Blunder check: `your openings`
  or `N due · M scheduled`, the prompt (`your move · 3.`), a read-only 8x8
  board with the position before your move (flipped for black), three move
  buttons, the message line (`pick your move`, `wrong · try again (1 wrong)`,
  `solved · <opening> · N games` or `answer shown · <opening> · N games`) and
  `show answer` / `next` buttons. A wrong pick marks the move red and stays
  for another try; a right pick or show answer turns the answer squares green.
- `reportMoveBands(list)`: splits the flagged moves of the reviewed games by
  move number into five bands (1-10, 11-20, 21-30, 31-40, 41+), with errors,
  centipawns lost and share of all flagged moves per band, and names the band
  with the most loss.
- The **Move number** card in Stats, right after Mistake squares: `N flagged
  moves`, the worst band (`moves 1-10`) and one row per band with errors,
  cost and share (`Moves 1-10  3 err · -260 cp  60%`). With no flagged move
  the card says `from your reviews` and `no flagged moves yet`.
- Docs: `docs/research/round-1.152.0.md`, `docs/research.md` section and test
  count (104 files, 774 tests), `docs/PANEL.md`, `README.md`,
  `docs/VERIFY.md`.
