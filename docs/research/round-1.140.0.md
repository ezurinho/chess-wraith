# Research note - round 1.140.0 (2026-12-22)

Scope: three changes for CHESS WRAITH. First, draw the Threats card on the
board as rings. Second, show the move AUTO will really play and when. Third,
stop the panel from redoing the heavy reads on every engine info line. Sources
were read on 2026-12-22.

## Sources

- **Chesshook** (<https://github.com/0mlml/chesshook>): a chess.com userscript
  with a "Render Threats" feature. Its README says it renders undefended
  pieces, underdefended pieces, pinned pieces and mates on the board. It also
  draws a green arrow for the best move.
- **Chess.com Smart Assistant** (Greasy Fork script 610901,
  <https://greasyfork.org/en/scripts/610901-chess-com-smart-assistant-sf19-wasm-3200-syzygy-frosted-bento-ui/code>):
  a chess.com assistant with a "Threat Rings" switch. Its own label says
  "Red = threatened; Gold = hanging enemy". It draws the rings as a layer over
  the board with `pointer-events: none`, one ring per square, and it has a
  separate switch for pins.
- **Chess.com Highlighter** (Chrome Web Store,
  <https://chromewebstore.google.com/detail/chesscom-highlighter/ijalkedcklihhankncgkeckaldbdncck>):
  an extension that highlights attacked and hanging pieces, attackers,
  defenders and safe or hanging moves. It is built for beginners and
  intermediate players as a visual aid.
- **Lichess analysis aids** (PR #19037 and
  <https://raw.githubusercontent.com/lichess-org/lila/master/ui/analyse/src/motif/boardAnalysis.ts>):
  Lichess merged pinned, undefended and checkable-king aids in January 2026.
  The pin test and the exchange search are the same rules this script already
  uses in `hangingPieces` and `pinnedPieces`.
- **MDN `requestAnimationFrame`**
  (<https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame>):
  a browser paints at most once per frame (about 60 times a second on a normal
  screen). Work that repaints more often than that is wasted.

## What the old code did well and what it missed

Good: the Threats card already named the loose and pinned pieces in words, and
the board overlay already drew the best move and the reply arrow on the board
with one SVG. The overlay kept a signature so a repaint with the same move did
nothing.

Missed:

- The Threats card was text only. A player had to read `knight c4 (3)` and then
  find c4 on the board. Other chess.com tools already ring the pieces.
- The arrow showed the engine's best move, but AUTO can pick another move
  inside the human band. Nothing named the move that would really be played or
  when it would land.
- `statusView()` runs on every engine info line. It ran the threat exchange
  search, the opening book walk and a full `JSON.parse` of the PGN archive on
  every one of them, and the panel repainted the whole DOM each time.

## Design choices for 1.140.0

- **Rings use the same data as the card.** `overlayMarks` reads the `threats`
  object `statusView()` already builds, so the board and the card cannot
  disagree. Red is your loose piece, gold is theirs, and a dashed blue ring is
  your pinned piece. A square that is already red does not get a second ring.
  Each ring has a dark halo under the colour so it reads on a light board and
  on a dark one. The rings stay when the arrows are off, and the Tune Board
  card has a `Threat marks` switch (on by default).
- **The Plan row names the real move.** `armAutoMove` stores the chosen UCI,
  its SAN and the time the timer fires. `statusView()` exposes it only while
  the timer is armed for the current FEN, so a stopped or cleared timer cannot
  leave a stale move on screen. The 2 s tick repaints while a plan is armed so
  the countdown moves.
- **Cheaper repaints.** The threat search is kept by FEN and side, the opening
  book line by FEN and move list, the opening variety by its source object, the
  PGN archive summary by its raw text, and the learned pace samples by their
  raw text. Engine progress still updates `state.analysis` on every line, but
  the panel repaints at most once per 150 ms; the final result repaints at
  once.

## Limits

- The rings mark the same pieces the Threats card lists (up to 6 loose pieces
  per side and 3 pins), not every attacked square. A full attack map is a
  different feature.
- The Plan row only shows while AUTO has a move armed. When the engine is
  thinking or the board is not readable it reads `–`.
- The 150 ms paint window is a fixed number, not a frame timer: the panel is
  not an animation, and a fixed window is simpler to test.
- No live chess.com game was played; the boot tests and the headless Chrome
  check drive the real script against the local fixture.
