# Round 80: Why the move was bad, threat arrow and book moves

Date: 2026-12-23. Sources read before the work was finished.

## 1. What the niche offers

- **Reddit r/lichess, "Puzzle mode ... explains your mistake in plain
  english"**: the app explains a mistake in plain words and makes puzzles from
  your own blunders; the top reply asks for a "train my weaknesses" mode.
- **chessdrive.io, "Chess.com App: What It Does Best, What It Misses"**:
  chess.com is good at saying a move was a blunder and weak at saying why.
- **Chess.com forum "How to stop blundering?"** and **trychessgoat**: the
  safety check is "what did my move change in the position? Did it leave some
  square weak?".
- **Reddit r/chess "New analysis feature: show the threat"** and **Lichess
  forum "[Feature] always show threat as arrow"**: a red arrow for the
  opponent's threat is "really helpful in analysing".
- **ChessBase Houdini "Threatened squares"**: a red square means a piece is
  under attack and not sufficiently defended.
- **A.C.A.S usage guide**: Opening Book, Move Ratings and Feedback, Move
  Detail, Future Moves, Animate Best Line, Learning Mode.
- **Chess.com Game Review help**: key moments (last book move, bad move,
  tactic) and retry mistakes.

## 2. The gap

The Game review card listed every flagged move with its cost and the better
move, but not why it was bad. The Threats card ringed your loose piece but the
board did not show which enemy piece takes it. The Session card named the
opening from the offline book but not the moves the book knows from here.

## 3. What shipped

1. **Why the move was bad**: `gradedMoveEntry` keeps `fen`, `uci` and
   `bestUci`; `mistakeWhy(fen, uci, bestUci)` returns `allows mate in 1`,
   `leaves the knight on f6 hanging`, `misses winning the knight on h3`,
   `misses the fork on d6`, `misses the pin on b5`, `leaves the knight
   hanging`, `leaves the bishop on c4 hanging`, `misses mate`, `misses mate in
   N` or `misses the promotion`, or nothing. `gameReview` stores it as `why`
   on the flagged row only when it has a reason; `readReview` and
   `reportMistakeFeed` keep it; the Game review card shows it under the row
   (`.rfw`) and the Mistakes to review hint appends it.
2. **Threat arrow**: `threatCapture(fen, side)` returns the attacker square
   and the loose piece square; `statusThreats` keeps it as `capture`;
   `overlayThreatArrow` and the dashed shaft in `drawOverlayArrow` draw a
   dashed red arrow from the attacker to the loose piece, kept with the arrows
   off and controlled by the Threat marks switch; the signature carries
   `|t:<from>><to>`.
3. **Book moves**: `openingBookNext(sanMoves, limit)` lists the book moves
   from the position; `statusBookMoves` returns `e4, d4, Nf3, c4` at the
   start, `out of book` past the book and `end of book` at a leaf; the Session
   card has a **Book** row under Opening.
4. **Docs**: `docs/research/round-1.144.0.md`, `docs/research.md` section and
   test count (96 files, 730 tests), `docs/PANEL.md`, `README.md`,
   `docs/VERIFY.md`.

## 4. Files

- `src/60-analysis.js`: `mistakeWhy`, `threatCapture`, `openingBookNext`.
- `src/20-utils.js`: `gameReview` stores `why` on a flagged row when it has one.
- `src/62-report.js`: `readReview` and `reportMistakeFeed` keep `why`.
- `src/93-status.js`: `capture` in `statusThreats`, `statusBookMoves` and
  `bookMoves` in `statusView`.
- `src/95-play.js`: `gradedMoveEntry` keeps `fen` and `uci`; `settleLandedMove`
  keeps `bestUci`.
- `src/45-overlay.js`: `overlayThreatArrow`, dashed shaft in
  `drawOverlayArrow`, threat arrow in `paintBoardOverlay`.
- `src/81-panel-html.js`: the Book row in the Session card.
- `src/82-panel.js`: Book row paint, `.rfw` in the review flags, why in the
  mistake feed hint and titles.
- `src/80-panel-css.js`: `.rfrow` wrap and `.rfw` styles.
- `tests/unit/round144.test.js`: 7 checks.
- `tests/live/run.js`: the round 144 check and three new renders
  (`threat-1440x900.png`, `book-1440x900.png`, `why-1440x900.png`).
