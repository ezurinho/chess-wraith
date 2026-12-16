# Round 65: conversion card and phase breakdown

Date: 2026-12-16

The review named the worst move and the costliest pattern of a single game, and
the archive counted blunders and patterns. Nothing said whether a winning
position was actually converted, or which phase of the game keeps costing
points across the night. This round stores the peak lead with every report and
adds up the phase rows every review already carries.

## Sources

1. Audit Chess features - "Blown wins: games you were winning and still lost,
   split by opening, middlegame and endgame" and "mistake themes" ranked by
   phase. https://www.auditchess.com/features
2. Chess.com, "Game Review Now With New Features" - phase grades for opening,
   middlegame and endgame. https://www.chess.com/news/view/chesscom-launches-game-review-v2
3. Chess.com Help, "How does Game Review work?" - the per-game review opens
   with move classes and accuracy before the move list.
   https://support.chess.com/en/articles/8584089-how-does-game-review-work
4. World Chess Help, "How to analyse your game" - accuracy by opening,
   middlegame and endgame, not only one game average.
   https://support.worldchess.com/en/articles/11503875-how-to-analyse-your-game
5. Kiebitz, "Where your play breaks down" - errors split by phase across the
   whole history. https://kiebitz.dev/
6. Chess Coach (Chrome Web Store) - a local Stockfish review that turns the
   player's own blunders into drills. https://chromewebstore.google.com/detail/chess-coach-free-game-rev/fmhlbjmkcfiocjnifdobcbidcbcfmcgm

## What shipped

1. **Peak lead recorded live** (shipped). `leadForSide` in `src/62-report.js`
   turns one engine line into the account's advantage in centipawns from its
   own colour: a forced mate counts as the 2000 cp ceiling, a missing score is
   null (never zero), and the value is clamped to the cap. `peakLeadUpdate`
   keeps the best value, never the latest. `notePeakLead` in `src/90-boot.js`
   runs from `onFinal`, from the progress handler and from the refined second
   look, and ignores a result for another position. `state.peakLead` is reset
   on a new game and stored in the report as `peakCp`.
2. **Conversion card in Stats** (shipped). `reportConversion` counts the games
   in the current filter whose recorded peak reached +300 cp (three pawns) on
   the account's own turn: converted wins, blown games (drawn or lost), the
   conversion rate, and the biggest lead given away. A game with no engine read
   is not a sample. The card shows the rate, the count, the blown split and the
   worst slip. The peak is also a `Peak lead` row in the Game review card, a
   Conversion row in the setup check, and a `peak_cp` column in the CSV copy
   (`src/62-report.js`, `src/80-panel.js`, `src/90-boot.js`).
3. **Phases card in Stats** (shipped). `gameReview` in `src/20-utils.js` now
   returns a `phases` object with `lost`, `errors` and `moves` per phase from
   the same groups the pattern competes over. `readReview` sanitizes it field
   by field and reads an old review without phases as null. `reportPhases`
   sums the phase rows over the reviewed games in the filter and returns each
   phase's centipawns lost, errors, graded moves and share of the total loss.
   A phase with no graded move keeps its zero; a filtered archive with no
   review is not a sample.

## Verification

- `tests/unit/conversion.test.js`: lead signs for both colours, mate ceiling,
  clamping, null handling, peak update (no dip, stale fen ignored), report
  round-trip with corrupt and empty values, CSV `peak_cp` column, conversion
  threshold and blown split, phase counts in the review, archived phases with
  shares, storage sanitization, setup-check row, panel painting of both cards
  and the peak row, and the boot peak tracker.
- `tests/live/run.js`: a real headless Chrome page paints both cards, checks
  the values, and measures the cards at 1366 and 360 px for overflow; the
  setup check now expects fifteen rows (the Conversion row joins the archive
  rows).
- `npm run check`: English gate, build check, lint, unit suite, README and
  release checks, the browser suite and `node tools/release.js check`.

## Limits

- The peak comes from the engine read on the account's turns, so it is the
  best position the account had in hand before its own move, not a continuous
  eval curve. A game with no engine read stores no peak.
- Conversion uses one cut (+300 cp) and the same three result words as the
  rest of the archive; it does not classify how the lead was given back.
- Phases come from the graded move log (material and ply); reviews stored by
  version 1.103.0 and earlier have no phase rows and stay out of the Phases
  card until a new reviewed game arrives.
- No live chess.com game was played; the browser checks run on the local
  fixture page.
