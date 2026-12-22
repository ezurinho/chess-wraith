# Research note - round 1.135.0 (2026-12-22)

Scope: the free and paid chess-assistance tools that compete with CHESS WRAITH,
and what they do about the unattended loop (auto play, next game, saved games).
Sources were read on 2026-12-22.

## Sources

- **A.C.A.S (Advanced Chess Assistance System)**, Psyyke, MIT:
  <https://github.com/Psyyke/A.C.A.S> and
  <https://greasyfork.org/en/scripts/459137-a-c-a-s-advanced-chess-assistance-system>.
  Free userscript for chess.com, Lichess and others: built-in WASM engines,
  optional localhost engine server, arrows, multiple lines. It shows moves; it
  does not claim a hands-off session that plays and saves every game.
- **ChessBot**, bariskisir (Chrome extension):
  <https://github.com/bariskisir/ChessBot>. Open source, local Stockfish 19
  Lite / Lozza engines, **auto play** with clock or random delay, mistake mode,
  **auto new match/tournament and auto rematch** after game over. Closest
  feature set to this script; no PGN archive or local session reports described.
- **chessbot.dev**, matisseduffield:
  <https://www.chessbot.dev/> and <https://github.com/matisseduffield/chessbot>.
  Open source, local Stockfish over WebSocket, auto-move with humanisation
  (delays, 0–50% suboptimal moves), no cloud. Desktop bridge, not a userscript.
- **Chess Assist** (Chrome Web Store):
  <https://chromewebstore.google.com/detail/chess-assist/lndpjblmeoajilkhmdppoalcfdpoiaic>.
  Closed-source extension: 15 bundled engines (Stockfish 8–19, Lozza, p4wn),
  auto-play with 0–15 s move delay, arrows, 16 languages. No documented tests
  and no game archive.
- **ChessSolve** (<https://chesssolve.com/>) and **Chess Analyzer - Free Game
  Review** (Chrome Web Store): live overlay arrows, eval bar and move
  classification, or post-game review with Stockfish 19 locally. Analysis only,
  not auto-play.
- **Chessify** pricing: <https://chessify.me/pricing>. Paid cloud analysis:
  Free ($0 shared server, 13 engines), Amateur ($6.67/mo billed yearly, 32
  threads), Master ($29.17/mo, 128 threads), with PGN storage and databases.
  Cloud analysis is fast but keeps the games on a third-party server.
- **ChessBase '27**: <https://cb27.chessbase.com/?lang=en>. Paid desktop suite
  (EUR 199.90 one-time for the program), databases, preparation and AI answers.
  A study tool, not a browser userscript.
- **Chess.com engines and Game Review**:
  <https://support.chess.com/en/articles/9462780-how-do-the-chess-engines-on-chess-com-work>
  and <https://support.chess.com/en/articles/8584089-how-does-game-review-work>.
  Chess.com runs Stockfish 18/19 server-side for review and offers a local
  Stockfish 18 (Lite HCE by default) on the analysis board; there is no
  built-in unattended auto-play loop.

## Comparison

| Tool | Price | Engine | Plays alone | Next game | Saved games | Local only | Tests |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A.C.A.S | free | WASM + localhost | no (assistant) | no | no | yes | not documented |
| ChessBot (bariskisir) | free | Stockfish 19 Lite, Lozza | yes, delay | auto new match | no | yes | no |
| chessbot.dev | free | local Stockfish | yes, humanised | no | no | yes | not documented |
| Chess Assist | free | 15 bundled engines | yes, delay | no | no | yes | no |
| ChessSolve / Chess Analyzer | free | Stockfish 19 | no | no | no | yes | no |
| Chessify | $0–$29.17/mo | cloud, 13 engines | no | no | cloud PGN | no | n/a |
| ChessBase '27 | EUR 199.90 | local engines | no | no | local DB | yes | n/a |
| chess.com Game Review | included | server-side | no | no | account cloud | no | n/a |
| **chess-wraith 1.135.0** | free | Stockfish 19 NNUE WASM | yes, account pacing | auto next (never rematch) | **browser archive by default**, optional folder file | yes | 85 files / 643 tests |

## Gap chosen for this round

1.134.0 pinned AUTO on and kept the next-game ladder, but the PGN save still
needed one manual setup step: `export PGN` had to be pressed once to pick a
folder before auto-save wrote anything (and auto-save silently skipped every
game when no folder was granted). Compared tools either save nothing or save to
the cloud; none archives finished games locally with no setup.

A hands-off loop must not depend on a folder picker. 1.135.0 therefore:

- **Archives every finished game in the browser automatically**
  (`chess-wraith-pgn-archive-v1:<account>`): per account, newest first, 40
  games / 600,000 characters cap, exact duplicate text replaced instead of
  stacked, unique file names inside the same minute (`-2.pgn`, `-3.pgn`, ...).
  `Auto-save PGN` is still on by default; switching it off saves nothing.
- **Optional folder copy**: an already-granted PGN folder still gets the same
  `.pgn` file with no prompt; no folder means the archive is the complete save,
  never a silent miss.
- **PGN archive card in Info** (Simple and Advanced): shows `N games · K KB` or
  `no games saved yet`, and `copy archive` copies all stored PGNs at once
  (nothing leaves the browser, no Downloads folder).

Not adopted: cloud analysis (Chessify), database/prep suites (ChessBase), auto
rematch (kept off by design), extra bundled engines (one Stockfish 19 NNUE
keeps the userscript small), and AI coach features (no external requests).
