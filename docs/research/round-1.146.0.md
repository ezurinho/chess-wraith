# Round 1.146.0 research: the last look before every move

Date: 2026-12-23. Sources read before the work was designed.

## What the 2026 trainers say

- **FlawChess** (github.com/flawchess/flawchess, open source, 2026): "Threat
  Check: many blunders are a threat you missed. A sequence from a real game is
  replayed, and after each opponent move you have 12 seconds to draw the
  biggest threat as an arrow, or to call that there is none." The same tool
  also has "Blunder Check" (call each move good or blunder before it is
  played) and personalized puzzles from your own blunders.
- **chess.utilarium.app "Spot the threat"**: "Find the threat shows the
  position after your opponent's move, from your side. Play their best next
  move, the one that wins something, to prove you saw it." It also has "Safe
  or not": one move shown, decide if it is safe or a blunder.
- **Chessyo "Blunder Check"**: "before every move, ask what your opponent
  threatens... Tap the piece in danger and press Check, or tap Nothing if
  nothing is threatened." A threat is "a capture that wins material after the
  simple trade on that square, cheapest piece first, or a checkmate in one
  move. Even trades do not count, and a defender pinned to its king does not
  count as a defender."
- **Chessage "What's the Threat?"**: "Your opponent plays a move. The board is
  seen from your side, and it's your turn. Find what they threaten, and play
  that move for them: drag or click one of their pieces... A move that wins at
  least two pawns' worth of material, or forces checkmate, if you ignore it."
- **OptiChess "Chess blunder trainer: how to stop blundering"**: "The blunder
  check is the habit that catches them: before you play a move, look at it
  from your opponent's side. What can they capture? What checks do they have?
  What can they threaten?"
- **Chessworld "Blunder Check Trainer"**: the routine is "Opponent first: what
  did the opponent's last move change? Checks... Captures... Threats... Loose
  pieces..."
- **Chessalyz Blunder Prevention Trainer** (September 2026): "one move before
  the mistake: two candidate moves, only one is safe", with patterns like
  responding to check, safe captures, anti-fork, anti-pin and back-rank mates.
- **Sweatpantslife/chesser**: an anti-blunder "are you sure?" prompt that
  intercepts the tempting move and plays the refutation.
- **Audit Chess comparison** (October 2026): "Mistake themes: your errors
  ranked by tactic and pawn structure, each one drillable"; "Opening tree —
  win / draw / loss at every move of the openings you actually play"; "Puzzles
  from your own blunders".

## The gap

chess-wraith already had the Game review card with the plain reason for each
flagged move, the Retry card that replays the position before your own flagged
move, the Drill queue, the Threats card in Live and the dashed threat arrow on
the board. What it did not have was the habit drill: before you move, ask what
the opponent threatens. The 2026 trainers all build that habit from your own
games, one position at a time, with the answer hidden until you commit.

## What 1.146.0 adds

- `threatCheck(fen, side)` in `src/60-analysis.js`: what the opponent threatens
  in the position where `side` is to move. It reads mate in one first (the
  opponent's legal moves, one that leaves you in check with no legal reply),
  then the opponent's best capture on your side of the board from
  `threatCapture` (the attacker square and the loose piece square). It returns
  `{ kind: 'mate' | 'capture' | 'none' | 'check' }` or `null` when the FEN
  cannot be read. A position where you are in check is not a last-look
  position and stays out of the drill.
- `reportThreatPuzzles(list, limit)` in `src/62-report.js`: the same flagged
  moves as the Retry puzzles, each with its `threat`. `reportThreatQueue`
  reuses the drill queue's schedule (1, 3, 7, 14 and 30 days on a solve, show
  answer resets to due now and counts a lapse) and saves per account under
  `chess-wraith-settings-v1:threat:<account>`.
- The **Threat check** card in Stats: the position before your flagged move on
  the small 8x8 board (flipped for black), the prompt `what does the opponent
  threaten? · 3…`, the message line and three buttons: `no threat`,
  `show answer` and `next`. Click the opponent's attacker piece, then its
  target square (legal targets are marked with a dot), or press `no threat`
  when nothing is hanging. The best answer squares turn green; a wrong move
  reads `not the threat · try again (1 wrong)`, a wrong `no threat` reads
  `there is a threat · try again (1 wrong)`.
