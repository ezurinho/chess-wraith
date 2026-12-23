# Round 1.151.0 research: opening tree and mistake squares

Date: 2026-12-23. Sources read before the work was designed.

## What the 2026 trainers say

- **Audit Chess** (auditchess.com/opening-tree and features page, October
  2026): "An opening tree shows every move you and your opponents have played
  branching out from the start, with results attached to each node." "Opening
  tree — win / draw / loss at every move of the openings you actually play."
  "Walk down a line and watch the win rate... find the precise point your
  repertoire starts leaking points."
- **Chessenpai** (chessenpai.com/chess-heatmap): "Your habits, square by
  square. The squares where your mistakes land, and the wins you did not
  see." "Chess.com's Insights show win rates and accuracy by phase and
  opening. They do not show where on the board your mistakes happen. The
  heatmap does." "When the same three squares light up in the Blunders layer
  across thirty games, you are not unlucky; you have a habit."
- **FlawChess** (flawchess.com, open source, 2026): an opening explorer that
  scans the first 8 moves of all your games, endgame analytics by type, and
  time management stats.
- **Lumichess** (lumichess.com/ai-coach/opening-trainer): an opening trainer
  built from your own games, worst line first.
- **Zeitnot** (zeitnot-chess.com sample report): a 60-second verdict with
  "Fix first" and a named strength.

## The gap

chess-wraith had an Opening leaks card (openings ranked by losses) and a Book
row (the next book moves from the current position), but no opening tree: the
archive did not keep the opening moves, so it could not show win, draw and
loss at every move of the lines the account really plays. It also had
Mistakes to review and Mistake themes, but no view of where on the board the
mistakes land, while every flagged row already stored the UCI move.

## What 1.151.0 adds

- `reportLine(value)` in `src/62-report.js`: keeps the first sixteen SAN moves
  of an opening line, trims spaces and stops at the first bad item. `gameReport`
  stores `line`, `gameReport` gets it from `openingPrefix(snapshot, 16)` in
  `src/96-scan.js`, and `readReport` / `readReportHistory` keep a valid line
  from storage while an older report stays null.
- `reportOpeningTree(list, path)`: builds the tree from the stored lines. Every
  node carries games, wins, draws, losses and score (a draw is half a point);
  children sort by games, then move name. A walk path picks one branch and a
  missing or non-string step stops at the last valid node. The label is
  `N games` and the line text is `1. e4 e5 2. Nf3`.
- The **Opening tree** card in Stats, right after Opening leaks: `N games`,
  the current line (`start of the tree` or `1. e4 e5 2. Nf3`), the node record
  (`3 games · 2W 1D 0L · 83% score`), `back` and `start` buttons, and one row
  per next move with its score and game count. A branch with two or more games
  is green at 60% or more and red at 40% or less. Clicking a row walks the
  tree; `end of line` marks a leaf and `no opening lines yet` marks an empty
  archive.
- `reportMistakeSquares(list)`: counts the flagged moves of the reviewed games
  by destination square from the stored UCI move, with the total centipawns
  lost per square. Rows sort by moves, then loss, then square name.
- The **Mistake squares** card in Stats, right after Mates: `N moves · M
  squares`, the top square (`e4 · 6 moves`), a small 8x8 heat board with the
  count on every hot square (three heat levels) and the top four squares with
  count and cost (`e4  6 moves  -710 cp`). With no flagged square the card
  says `from your reviews` and `no flagged moves yet`.
- Docs: `docs/research/round-1.151.0.md`, `docs/research.md` section and test
  count (103 files, 769 tests), `docs/PANEL.md`, `README.md`,
  `docs/VERIFY.md`.
