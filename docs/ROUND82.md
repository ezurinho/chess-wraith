# Round 82: Threat check, the last look before every move

Date: 2026-12-23. Sources read before the work was finished.

## 1. What the niche offers

- **FlawChess** (open source, 2026): "Threat Check: many blunders are a
  threat you missed. A sequence from a real game is replayed, and after each
  opponent move you have 12 seconds to draw the biggest threat as an arrow,
  or to call that there is none."
- **chess.utilarium.app "Spot the threat"**: shows the position after your
  opponent's move, from your side; play their best next move, the one that
  wins something, to prove you saw it. "Safe or not" asks if one move is safe
  or a blunder.
- **Chessyo "Blunder Check"**: before every move, ask what your opponent
  threatens; tap the piece in danger or tap Nothing. A threat is a capture
  that wins material after the simple trade, cheapest piece first, or a
  checkmate in one move.
- **Chessage "What's the Threat?"**: find what they threaten and play that
  move for them; a move that wins at least two pawns or forces checkmate.
- **OptiChess** and **Chessworld**: the blunder check routine starts with the
  opponent: what can they capture, what checks do they have, what do they
  threaten, which piece is loose.
- **Chessalyz Blunder Prevention Trainer** (September 2026): one move before
  the mistake, two candidate moves, only one is safe.
- **Sweatpantslife/chesser**: an anti-blunder "are you sure?" prompt.

## 2. The gap

The Game review card gave the plain reason for each flagged move, the Retry
card replayed the position before your own flagged move, the Drill queue
scheduled the Study plan leaks, and the Threats card named the loose pieces
on the live board. But nothing trained the habit the 2026 trainers all build:
before you move, ask what the opponent threatens. The flagged rows already
keep the position before the move, so the same board can ask the question.

## 3. What shipped

1. **The threat read**: `threatCheck(fen, side)` in `src/60-analysis.js`
   returns what the opponent threatens in the position where `side` is to
   move: mate in one first (the opponent's legal moves, one that leaves you
   in check with no legal reply), then the opponent's best capture on your
   side from `threatCapture` (the attacker square and the loose piece square).
   It returns `{ kind: 'mate' | 'capture' | 'none' | 'check' }` or `null` when
   the FEN cannot be read. A position where you are in check is not a
   last-look position and stays out of the drill.
2. **The positions**: `reportThreatPuzzles(list, limit)` in `src/62-report.js`
   takes the same flagged moves as the Retry puzzles and adds each `threat`.
   `reportThreatQueue(puzzles, state, now)` reuses the drill queue's schedule
   (1, 3, 7, 14 and 30 days on a solve; show answer resets to due now and
   counts a lapse) and saves per account under
   `chess-wraith-settings-v1:threat:<account>`.
3. **The card**: Stats -> **Threat check** shows `N due · M scheduled`, the
   prompt (`what does the opponent threaten? · 3…`), the small 8x8 board with
   the position before your flagged move (flipped for black), the message
   line and three buttons: `no threat`, `show answer` and `next`.
4. **The clicks**: click the opponent's attacker piece, then its target
   square (legal targets are marked with a dot), or press `no threat` when
   nothing is hanging. The answer squares turn green; a wrong move reads
   `not the threat · try again (1 wrong)` and a wrong `no threat` reads
   `there is a threat · try again (1 wrong)`. A solved capture reads
   `right! the rook on a8 threatens the rook on a1` and `solved · the rook on
   a1 is hanging`; a mate reads `right! the rook on e8 mates on e1` and
   `solved · mate in 1`; a quiet position reads `right! nothing is hanging`.
5. **Shared board**: the Retry and Threat check cards draw through one
   `#paintMiniBoard` helper, so the 64 cells, the glyphs, the selected square,
   the target dots and the green / red squares stay the same in both cards.
6. **Docs**: `docs/research/round-1.146.0.md`, `docs/research.md` section and
   test count (98 files, 740 tests), `docs/PANEL.md`, `README.md`,
   `docs/VERIFY.md`.

## 4. Files

- `src/60-analysis.js`: `threatCheck`.
- `src/62-report.js`: `drillStateKeyFor`, `readDrillStateKey`, `saveDrillStateKey`,
  `threatStateKey`, `readThreatState`, `saveThreatState`, `reportThreatPuzzles`,
  `reportThreatQueue`.
- `src/81-panel-html.js`: the Threat check card in Stats.
- `src/82-panel.js`: `#paintMiniBoard`, `paintThreat`, `#threatMark`,
  `#threatRepaint`, `#threatShowAnswer`, `#threatNextPuzzle`,
  `#threatNoThreat`, `#threatClick`, the wiring and the Stats render call.
- `tests/unit/round146.test.js`, the round 146 check in `tests/live/run.js`.
