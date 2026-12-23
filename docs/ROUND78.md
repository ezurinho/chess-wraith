# Round 78: Candidate arrows, tactic words and move confidence

Date: 2026-12-22. Sources read before the work was finished.

## 1. What the niche offers

- **Reddit r/Chesscom, "Multiple suggestion arrows"**: players miss the extra
  arrows the analysis board used to show; now it is one arrow for the best move.
- **Lichess forum, "Setting Multiple lines"**: multiple lines "results in
  three arrows".
- **Louistuis/chess-analysis-extension**: up to five numbered, colour-coded
  arrows, a score next to each end square, spread when two lines share a square.
- **heloIJS/chess-see**: green best arrow, blue dashed second, amber dashed
  third, live eval chip.
- **Vladnoflip/live-chess-analyzer**: MultiPV arrows with a score badge next to
  each arrow and a text explanation.
- **IchNukeDichWeg/Mephisto**: multiple lines with rank and score, Move
  confidence (how much better best is than second), Explain moves (names the
  tactic and stays quiet when it cannot be sure).
- **SketchDanylo/board-studio**: Arrow Eval colours arrows by move grade.
- **Chess.com - Stockfish 19 Arrow Overlay** (Greasy Fork 604640): top-3 move
  arrows on chess.com.

## 2. The gap

The board drew only the best move and the reply. The Lines card listed the
other lines as text, so a player had to look away from the board to compare
them, and no arrow carried its score. The move line stopped at the piece
("develops the knight to f3") and never named a fork, a pin, a saved piece, a
defence or a capture that really wins material. The Lines card showed the top
lines but did not say whether the best move was far ahead of the second or a
close call.

## 3. What shipped

1. **Candidate arrows**: lines 2 and 3 are drawn on the board under the best
   arrow, thinner in blue (`#63c8ff`) and gold (`#ffd166`). A repeated move or
   a line without a move is skipped. The old call signature keeps the old
   behaviour and the old `data-sig` format.
2. **Score pills**: each drawn arrow (best, second, third) gets a small pill
   with its score (`+1.4`, `-0.8`, `0.0`, `+M3`). The pill sits beside the
   shaft, moves to the other side when it would overlap an earlier pill, and
   stays inside the 8x8 board. The reply arrow has no pill.
3. **Two Tune switches**: `Candidate arrows` and `Arrow scores` in the Board
   card, both on by default and saved with the rest of the settings.
4. **Tactic words**: the move line now names `forks the king and the rook`,
   `forks the two rooks`, `pins the knight to the king`, `saves the knight`,
   `defends the bishop on c4` and `wins the knight on h3`. A fork needs a safe
   forking piece; a capture only says "wins" when the material stays won; a
   quiet move stays quiet.
5. **Confidence line**: under the engine lines, `clear · +1.4 over the second
   line` from 1.0, `small edge` from 0.4, `close call` below 0.4, `forced mate
   in N`, or `clear · avoids mate`. It sits in the Lines card, so Simple and
   Advanced both show it; with fewer than two lines it says `confidence ·
   waiting for a second line`.
6. **Cheaper repaints**: the move line is kept by FEN, move and mate count in
   `statusMemo`, so engine info lines do not rerun the tactic read.

## 4. Files

- `src/45-overlay.js`: `OVERLAY_CANDIDATE`, `overlayScoreText`,
  `overlayLabelBox`, `drawOverlayLabel`, the two new flags in
  `paintBoardOverlay`.
- `src/60-analysis.js`: `explainAttacks`, `explainTargets`, `explainPlural`,
  the tactic reads in `explainBestMove`, and `moveConfidence`.
- `src/93-status.js`: `statusExplain` memo, `confidence` in `statusView()`,
  the two new flags passed to `paintBoardOverlay`.
- `src/10-config.js`, `src/20-utils.js`: `candidateArrows` and `arrowScores`
  defaults and merge.
- `src/81-panel-html.js`: the confidence line in the Lines card and the two
  switches in Tune.
- `src/82-panel.js`: `#paintConfidence`.
- `src/80-panel-css.js`: `.conf` styles and paper overrides.
- `tests/unit/round142.test.js`: 12 checks.
- `tests/live/run.js`: the round 142 check and two new renders
  (`arrows-1440x900.png`, `arrows-1920x1080.png`).
- Docs: `docs/research/round-1.142.0.md`, `docs/research.md`, `docs/PANEL.md`,
  `README.md`, `docs/VERIFY.md`.
