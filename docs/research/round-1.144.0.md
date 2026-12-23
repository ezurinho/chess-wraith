# Research note - round 1.144.0 (2026-12-23)

Scope: three changes for CHESS WRAITH. First, say why a flagged move was bad
in plain words. Second, draw a dashed threat arrow from the attacker to your
loose piece. Third, name the moves the offline book knows from the current
position. The sources were read on 2026-12-23 before the code was written.

## Sources

- **Reddit r/lichess, "Introducing Puzzle mode to my free chess-review
  analysis/coach app that explains your mistake in plain english"**
  (<https://www.reddit.com/r/lichess/comments/1usy3oi/introducing_puzzle_mode_to_my_free_chessreview/>):
  the app explains a mistake in plain words and makes puzzles from your own
  blunders; the top reply asks for a "train my weaknesses" mode that focuses
  on the patterns you mess up most (hung pieces, missed forks, back-rank, time
  trouble).
- **chessdrive.io, "Chess.com App: What It Does Best, What It Misses"**
  (<https://chessdrive.io/blog/chess-com-app>): "The chess.com app is
  excellent at telling you that a move was a blunder. It is much weaker at
  telling you why it was available to play in the first place."
- **Chess.com forum, "How to stop blundering?"**
  (<https://www.chess.com/forum/view/general/how-to-stop-blundering>) and
  **trychessgoat, "How to Stop Blundering in Chess: The Is-It-Safe Habit"**
  (<https://trychessgoat.com/improve/stop-blundering/>): the safety check
  before a move is "what did my move change in the position? Did it leave some
  square weak?" and "see what your opponent's last move changed, list their
  checks, captures and threats".
- **Reddit r/chess, "New analysis feature: show the threat"**
  (<https://www.reddit.com/r/chess/comments/557bbc/new_analysis_feature_show_the_threat/>)
  and **Lichess forum, "[Feature] always show threat as arrow"**
  (<https://lichess.org/forum/lichess-feedback/feature-always-show-threat-as-arrow>):
  "please always show threat as red arrow beside the best move arrow, its
  really helpful in analysing". Lichess draws the opponent's best move as a
  pale red arrow.
- **ChessBase Houdini, "Threatened squares"**
  (<https://help.chessbase.com/Houdini_Pro/15/Eng/000100.htm>): "A red square
  means that the piece is under attack and not sufficiently defended, or that
  it is being attacked by a piece of lesser value."
- **A.C.A.S usage guide** (<https://acaschess.com/usage/>) and README
  (<https://github.com/Psyyke/A.C.A.S>): sections for Opening Book, Move
  Ratings and Feedback, Move Detail, Future Moves, Animate Best Line and
  Learning Mode; the README lists "Visual board metrics (safe, contested,
  enemy squares, captured pieces)" and "Move feedback and opponent
  predictions".
- **Chess.com Game Review help**
  (<https://support.chess.com/en/articles/8584089-how-does-game-review-work>)
  and **"Game Review Now Available For All Chess.com Members"**
  (<https://www.chess.com/news/view/chesscom-releases-new-game-review>): the
  review walks the key moments (the last book move, a bad move, a tactic) and
  lets you retry mistakes.
- **Chess.com forum, "Detailed Critique of New Game Review"**
  (<https://www.chess.com/forum/view/site-feedback/detailed-critique-of-new-game-review-110227953>):
  "you can't get an overall picture of your game where you can see the moves
  in relation to the whole".

## What the old code did well and what it missed

Good: the Game review card already lists every flagged move of your own moves
with its cost and the better move (`4. Nf6 · mistake · -68 cp · best Nc6`),
the Stats tab gathers the same rows in Mistakes to review, the Threats card
names your loose pieces and the board rings them, and the Session card names
the live opening from the offline book.

Missed:

- **The review said how much, not why.** A row like `4. Nf6 · mistake · -68
  cp · best Nc6` does not say what went wrong. The Reddit thread and the
  chessdrive review both name this gap: players want the mistake in plain
  words.
- **The board ringed the loose piece but not the attacker.** Lichess draws the
  threat as an arrow; the ring here says which piece is loose, not which
  enemy piece takes it.
- **The book named the opening, not the moves.** The Session card said `Ruy
  Lopez · book`, but not which moves the book knows from here, so the book
  could not be used to learn the next move.

## Design choices for 1.144.0

- **Why the move was bad.** `gradedMoveEntry` now keeps the position before
  the move (`fen`), the move (`uci`) and the best move the chooser knew
  (`bestUci`). `mistakeWhy(fen, uci, bestUci)` in `src/60-analysis.js` reads
  the position and says, in order: `allows mate in 1` when the opponent has a
  mate in one after the move; `leaves the knight on f6 hanging` when the move
  leaves a piece of yours loose that was not loose before (or the piece that
  just moved); then, from `explainBestMove` on the best move, `misses winning
  the knight on h3`, `misses the fork on d6`, `misses the pin on b5`, `leaves
  the knight hanging` (the best move saved it), `leaves the bishop on c4
  hanging` (the best move defended it), `misses mate`, `misses mate in N` or
  `misses the promotion`. A quiet move with no tactic gets no reason. The
  reason is stored on the flagged row (`why`) and shown under the row in the
  Game review card and in the Mistakes to review hint. A review stored before
  the position was kept has no `why` key and shows nothing extra.
- **Threat arrow.** `threatCapture(fen, side)` in `src/60-analysis.js` takes
  the top row of `hangingPieces` and the attacker square from the exchange
  search. `statusThreats` keeps it as `capture` next to `you`, `them` and
  `pins`. `overlayThreatArrow` and the dashed shaft in `drawOverlayArrow`
  (`src/45-overlay.js`) draw a dashed red arrow from the attacker to the loose
  piece, under the rings, kept when the arrows are off and controlled by the
  Threat marks switch. The overlay signature carries it as `|t:<from>><to>`.
- **Book moves.** `openingBookNext(sanMoves, limit)` in `src/60-analysis.js`
  lists the moves the offline book knows from the position, in book order.
  `statusBookMoves` keeps the read by the move list and returns `e4, d4, Nf3,
  c4` at the start, `out of book` past the book, `end of book` at a leaf. The
  Session card has a **Book** row under Opening.

## Limits

- The reason is best effort: it names a mate in one, a hanging piece or a
  tactic the best move had. A move that is bad for a positional reason gets no
  reason instead of a guess.
- The reason only exists for games played after this version, because the
  position before the move was not stored before.
- The threat arrow shows the opponent's best capture on your most valuable
  loose piece. It is not a full search of the opponent's threats (a fork or a
  mate threat is not drawn).
- The book is the small offline book the Session card already used; a move
  outside it is not a book move.
- No live chess.com game was played; the unit tests and the headless Chrome
  check drive the real script against the local fixture.
