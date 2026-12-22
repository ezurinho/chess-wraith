# Round 76: Threat rings, the Plan row and cheaper repaints

Date: 2026-12-22. Sources read before the work was finished.

## 1. What the niche offers

- **Chesshook** (<https://github.com/0mlml/chesshook>): a chess.com userscript
  with a "Render Threats" feature. It draws undefended pieces, underdefended
  pieces, pinned pieces and mates on the board, and a green arrow for the best
  move.
- **Chess.com Smart Assistant** (Greasy Fork 610901): a chess.com assistant
  with a "Threat Rings" switch. Its label says "Red = threatened; Gold = hanging
  enemy". It draws rings in a layer over the board with `pointer-events: none`
  and has a separate switch for pins.
- **Chess.com Highlighter** (Chrome Web Store): an extension that highlights
  attacked and hanging pieces, attackers, defenders and safe or hanging moves
  as a beginner aid.
- **Lichess analysis aids** (PR #19037, `boardAnalysis.ts`): pinned, undefended
  and checkable-king aids, using the same pin and exchange rules this script
  already has in `hangingPieces` and `pinnedPieces`.
- **MDN `requestAnimationFrame`**: a browser paints at most once per frame, so
  repainting more often than that is wasted work.

## 2. The gap

The Threats card named the loose and pinned pieces in words, but the board
showed only the best move and the reply arrow. A player had to read
`knight c4 (3)` and then find c4. The arrow also showed the engine's best move
while AUTO could pick another move inside the human band, so nothing named the
move that would really be played or when. And `statusView()` ran the threat
search, the opening book walk and a full `JSON.parse` of the PGN archive on
every engine info line, with a full panel repaint each time.

## 3. What shipped

1. **Threat rings on the board**: `overlayRing`, `overlayMarks` and
   `drawOverlayRing` in `src/45-overlay.js`. Red ring for your loose piece, gold
   for theirs, dashed blue for your pinned piece. A square that is already red
   does not get a second ring. Each ring has a dark halo so it reads on light
   and dark boards. The rings stay when the arrows are off, and the Tune Board
   card has a `Threat marks` switch (`threatMarks`, on by default).
2. **Plan row in Live**: the Session card names the move AUTO will really play
   and how long until it plays (`Nf3 · in 4s`). `armAutoMove` stores the chosen
   UCI, its SAN and the time the timer fires in `state.armedMove`; `statusView()`
   exposes it only while the timer is armed for the current FEN; the 2 s tick
   repaints while a plan is armed so the countdown moves.
3. **Cheaper repaints**: the threat search is kept by FEN and side, the opening
   book line by FEN and move list, the opening variety by its source object, the
   PGN archive summary by its raw text and the learned pace samples by their raw
   text. Engine progress still updates `state.analysis` on every line, but the
   panel repaints at most once per 150 ms; the final result repaints at once.
4. **Docs**: `docs/PANEL.md` fixes the rail position (under the chips, not on
   the left) and lists the new switch and row; `docs/research.md` and
   `docs/research/round-1.140.0.md` record the sources and the design.

## 4. Limits

- The rings mark the same pieces the Threats card lists (up to 6 loose pieces
  per side and 3 pins), not every attacked square.
- The Plan row only shows while AUTO has a move armed; otherwise it reads `–`.
- The 150 ms paint window is a fixed number, not a frame timer.
- No live chess.com game was played; the boot tests and the headless Chrome
  check drive the real script against the local fixture.
