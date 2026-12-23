# Round 79: Move badge, WDL chances and book pacing

Date: 2026-12-23. Sources read before the work was finished.

## 1. What the niche offers

- **SketchDanylo/board-studio**: Rate Moves puts a Game Review-style badge on
  the move that led to the shown position; Clutch pacing spends less time on
  book moves, recaptures and forced moves and more on hard ones.
- **Louistuis/chess-analysis-extension**: win / draw / loss percentages for
  the best line, from the engine's `UCI_ShowWDL` output.
- **Chess.com Game Review help** and **How are moves classified**: the site's
  review badges the move that led to the position and names Inaccuracy,
  Mistake and Blunder.
- **Stockfish UCI docs**: `UCI_ShowWDL` prints `wdl <win> <draw> <loss>` for
  the side to move. The engine here already sets the option and parses it.
- **A.C.A.S feedback**: users ask for opening book arrows and move ratings.

## 2. The gap

The Moves card graded every move, but the board never showed the grade: a
player looking at the board could not see that the last move was a blunder.
The engine already asked for WDL and stored `{ white, draw, black }` on every
line, but the panel never showed it. The clock shortened a capture or a check
but treated a book move and a recapture like any other move.

## 3. What shipped

1. **Move badge**: `statusView()` builds `moveBadge` for the last move (our
   own from the move log, the rival's from the measured loss for this
   position). Only an inaccuracy, mistake or blunder gets a badge: `?!` gold,
   `?` orange, `??` red, in the top-left corner of the destination square.
   `overlayBadgeBox` and `drawOverlayBadge` in `src/45-overlay.js`; the badge
   stays when the arrows are off and is part of the overlay signature.
2. **Tune switch**: `Move badge` in the Board card (`moveBadge`, on by
   default, saved with the rest of the settings).
3. **Chances line**: `chances · white 62% · draw 28% · black 10%` under the
   confidence line in the Lines card, from the top line's WDL table. A line
   without WDL says `chances · no wdl from this engine`; no analysis says
   `chances · waiting for the engine`.
4. **Book and recapture pacing**: `movePacing(snap, move, bestSan)` returns
   `isBook`, `leftBook` and `isRecapture`; `computeDelay` multiplies the
   window by 0.82, 1.12 and 0.72; `scheduleAutoMove` passes the flags.
5. **Docs**: `docs/research/round-1.143.0.md`, `docs/research.md` section and
   test count (95 files, 723 tests), `docs/PANEL.md`, `README.md`,
   `docs/VERIFY.md`.

## 4. Files

- `src/10-config.js`, `src/20-utils.js`: `moveBadge` default and merge.
- `src/45-overlay.js`: `OVERLAY_BADGE`, `overlayBadgeBox`,
  `drawOverlayBadge`, the badge parameter in `paintBoardOverlay`.
- `src/60-analysis.js`: `movePacing`, the three multipliers in `computeDelay`.
- `src/93-status.js`: `wdl` and `moveBadge` in `statusView()`, the badge and
  switch passed to `paintBoardOverlay`.
- `src/94-auto.js`: `movePacing` flags passed to `computeDelay`.
- `src/81-panel-html.js`: the chances line and the Move badge switch.
- `src/82-panel.js`: `#paintWdl`.
- `src/80-panel-css.js`: `.wdl` styles and paper overrides.
- `tests/unit/round143.test.js`: 8 checks.
- `tests/live/run.js`: the round 143 check and two new renders
  (`badge-1440x900.png`, `badge-1920x1080.png`).
