<div align="center">
  <img src="assets/hero.jpg" width="100%" alt="CHESS WRAITH">
</div>

<p align="center">
  <img src="assets/logo.svg" width="56" alt="">
</p>

<h1 align="center">CHESS WRAITH</h1>

<p align="center">
  <strong>Chess.com, at your pace.</strong><br>
  A Tampermonkey userscript that runs Stockfish locally, shows what it sees,
  and optionally plays for you with human timing.
</p>

<p align="center">
  <a href="https://github.com/ezurinho/chess-wraith/releases/latest/download/chess-wraith.user.js"><img src="https://img.shields.io/badge/install-userscript-5CF2A0?style=flat-square&labelColor=0B1711" alt="Install CHESS WRAITH"></a>
  <a href="https://github.com/ezurinho/chess-wraith/releases/latest"><img src="https://img.shields.io/github/v/release/ezurinho/chess-wraith?style=flat-square&label=release&labelColor=0B1711&color=62E2D0" alt="Latest release"></a>
  <a href="https://github.com/ezurinho/chess-wraith/actions/workflows/check.yml"><img src="https://github.com/ezurinho/chess-wraith/actions/workflows/check.yml/badge.svg?branch=main" alt="check"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-FFC66D?style=flat-square&labelColor=0B1711" alt="MIT license"></a>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-1.90.0-5CF2A0?style=flat-square&labelColor=0B1711" alt="version"></a>
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#controls">Controls</a> ·
  <a href="#what-it-does">What it does</a> ·
  <a href="#honest-limits">Honest limits</a> ·
  <a href="#development">Development</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

<p align="center">
  <img src="assets/panel-live.png" width="90%" alt="CHESS WRAITH live panel beside a chess.com analysis board">
</p>

<p align="center">
  <img src="assets/panel-tune.png" width="70%" alt="CHESS WRAITH settings view">
</p>

> One tab, one account, no passwords. The engine, the board reader and the
> panel all run locally; nothing is uploaded and there is no telemetry.

CHESS WRAITH reads the board chess.com already rendered, asks a local Stockfish
19 NNUE for its opinion, and plays a move with a delay and an input path that a
person could have produced. AUTO starts with the page and stays on.

<!-- release:start -->
## Current release

**[1.90.0](https://github.com/ezurinho/chess-wraith/releases/tag/v1.90.0) · 2026-11-30

- Restored one version across the header, config, package, README badge,
- Removed the unfinished duplicate update channel that made the userscript fail to parse; the tested update path remains in `90-boot.js`.
- The release helper now accepts the requested version, updates every marker and
- Repaired the changelog's UTF-8 punctuation.
- The NNUE JavaScript, its wasm sidecar and the 2019 fallback are pinned by byte
- `update.json` is generated from the exact released userscript with its version,
- Two engine regressions cover a corrupted fallback (no Worker is created) and a
- `heartbeatTab()` restored AUTO whenever a passive tab got the lease back,
- `statusView()` shows the stop reason before any transient warning, so the panel
- One boot regression holds the lease in another tab, seeds a stopped account,
- `alwaysAuto` used to make `sessionLimit` return `rollover: true`, so 15 games
- The stop is persisted per account (`sessionStopped`, `sessionStopReason`).
- One boot regression seeds a stopped account with a full session, checks AUTO
- The rail is a real tablist: `role=tab`/`tabpanel`, `aria-selected`, roving
- The active tab is saved per account and restored on load, so opening Tune and
- `Alt+Shift+T` cycles the six themes without opening Tune.
- Three tests cover the restored tab, the keyboard path and the theme hotkey.
- Dragging the panel now saves its corner in the account's settings and
- The header is focusable: arrows move the panel 8 px (24 with Shift) and Home
- Two regressions seed a saved corner, reload it, and drive the keyboard path.
- A stored `alwaysAuto: false` or an old account's `autoPlayOnLoad: false` could
- A finished game set `autoPlay` false whenever `autoRematch` was off, and a
- The AUTO chip is state plus resume (`ON`/`PAUSED`); the Tune "Always auto"
- AFK keeps only the hidden half (keep-alive and play-while-hidden). Turning it
- Two regressions: a stored false cannot boot AUTO off, and Alt+Shift+A can
- `#applyOptions` still clamped an unrestricted search to five lines, so the
- A fake-worker test asks for eight lines and checks that eight formatted lines
- The slack model can only pick among the lines the search offers. At a 1320
- Measured cost: one search that reports more lines, same depth and time.
- The 1320 rung is re-measured next; the previous run (20 plies, 0 improvised,
- `opts.improvise.length > 5` stood in for "there is something to pick from", and
- The gate asks for one alternative now. Found by measuring 1.84.0 instead of
- Both sides of the loss subtraction now run with the strength limit off (`elo: 0`,
- Costs one extra search per move. Not measured live yet; the 1320 rung is the run
- Same fixture, 14 plies: 261 cp/move against a 270-320 band, 13 of 14 moves
- Two rungs, one method: 133 delivers 261 (band 270-320), 600 delivers 236
- Same fixture, 20 plies, random opponent: the band-derived improvisation rate
- `(target - 8) / 400` happened to pass through the 133 account it was fitted on
- The rate now comes from what it has to carry: an improvised move costs about
- Not re-measured live yet: the 600 rung was 159 against 200 with the old rate.
- A 1320 account against an engine-best opponent played 18 moves with no
- The measurement is a lower bound there: both evaluations come from the same
- Grades move down, not up: product 8.5, verification 8.3, overall 8.4.
- Three account ratings, one method: 133 delivers 339-343 cp/move against a
- The 600 rung is under for a structural reason that is written down instead of
- Defect 9 (the model graded its own non-improvised moves) and defect 10 (a test
- A calibration at a 1320 account reported 0 cp/move for thirteen moves. The
- `selection.test.js` failed about once in twenty full runs: 400 binomial samples
- A 133 account delivers 339-343 cp/move under the ACPL definition, against a band
- The correction is in `docs/review.md` next to the number it replaces, and
- With the ACPL definition fixed in 1.75.0, a 133 account delivered 343 cp/move
- The shortlist was ordered by the restricted search's price, which is the noisy
- The ACPL convention is the eval before my move against the eval of the position
- Improvised moves now carry the position they create and the eval they came from,
- `recordMyMeasuredLoss`, its `pendingMyLoss` field and the scan-timing guard are
- Seven games at a 133 account, two kinds of opponent, one method. Delivered:
- Published as it is: the script plays like a careful beginner, not like the rating
- Two more invented measurements are gone from the panel: the loss sample that
- 1.72.0 aligned the depth and still delivered 32 cp/move against a 293 band at
- The three best-ranked candidates are now each verified with a plain full search
- 1.71.0 priced the candidates with a depth-10 restricted search while the loss
- The improvised search now runs at `cfg.maxDepth` with a 900 ms budget and six
- Calibrated against an opponent of the same level for the first time (a 133
- The candidates were priced by a depth-10 restricted search and compared with a
- The engine's best move now enters the restricted search, and the baseline is its
- Found while calibrating against a same-level opponent, not against the engine:
- The guard reads the board now: the FEN moved, the ply did not go backwards, and
- The review's first weakness is that the strength band was only ever measured
- `ChessWraith.legalMoves()` returns every legal move in UCI. Debug build only.
- The fair-play number now comes from chess.com's own Fair Play Update for
- The ACPL band is documented as an extrapolation past the end of the measured
- The flipped board is verified live: the FEN is identical after the flip and a
- Four games at a 133 account now published together: 185.8, 118.2, 62.0, 104.5.
- Found by reading `playMove` during the review, not by a test: the fallback
- The same fallback returned `true` without setting `pendingMyLoss`, so every
- Both attempts now share one verdict, `Chess.moveLanded`, returning `landed`,
- 185.8, 118.2 and 62.0 cp/move at the same 133 account, three releases, three
- The band is a design, not a result. `docs/review.md` says so, next to the
- Measured on 1.65.2, live, 26 plies: 118 cp/move. The improvised moves were
- The rate cap goes from 0.5 to 0.85 and the denominator from 480 to 400: at 293
- Measured on 1.65.1, live: one game at 185.8 cp/move and the next at 6.5 with
- Half the candidates now come from the moves that leave material loose, the
- Measured on 1.65.0, live: 185.8 cp/move against 293, with four improvised moves
- The candidate is chosen to be priced at 1.6x the band. The price is still what
- Measured on 1.64.0, live, at a 133 account: 66.5 cp/move against a 293 band.
- An improvised move now gets one restricted search over ten legal moves at low
- `searchmoves` accepts a list: one line per candidate, up to ten. A single move
- Mate in one is still refused, and the price is thrown away if the board moved
- `docs/review.md` rewritten for 1.64.0: the three measurement defects the live
- No code change.
- The live game of 1.63.3 lost black's a8 rook out of the position: the click
- The landed position is now compared with the position the rules say that move
- Measured on 1.63.2, live, at a 133 account: five improvised moves in ten and
- When the pool has a move that leaves material on a covered square, that move is
- Measured on 1.63.1, live, at a 133 account: ten moves, three of them
- `hangingAfter` reads the board after each candidate: the worst of the account's
- `isSquareAttacked` is exported for it.
- `chooseMove` returned `cpLoss: target` for an improvised move, so the panel's
- An improvised move's loss is measured after the fact now: the eval of the
- A move that improves is not a loss, and one move is capped at 600 cp.
- Neither chooser call site passed `accountElo`, and `styleProfile` takes the
- Both call sites pass `accountRatingNow() || state.boardRating` now.
- The improvisation rate is solved instead of guessed: the best line costs ~8 cp
- New `docs/review.md`: grade per area, the comparison with A.C.A.S., chesshook
- The review records what the live run proved — quiet move, castling, en passant
- `refreshPanel` passed `state.snapshot.boardEl`, which does not exist: `state`
- The boot test asserts the arrow elements exist once the engine answers, so the
- Found by driving the shipped bundle on chess.com's real analysis board with
- `?cw=1` exposes `__cw.snapshot()`, `__cw.playMove(uci)` and `__cw.analyze()`,
- The improvised move was a uniform draw over the legal moves. That is not how a
- The chooser learns what the move does (`capture`, `check`, `castle`, `piece`)
- `performanceFromAcpl` was a different fit from `acplBand`, floored at 1050:
- The opponent estimate carried the same formula copied inline; both sites call
- Measured what level play actually delivered instead of assuming: the chooser over
- Below the floor the search now returns ten lines (157 cp/move measured on the
- An improvised move that hands over mate in one is swapped for the engine's own,
- The band caption read `accuracy 19 cp` for what is a loss per move; it says
- `acplBand` is two curves joined at Stockfish's 1320 floor: a 133 account is
- `chooseMove` aims at that loss rate when the account is under the floor: the
- Slack follows the target (up to 720 cp), so MultiPV 4 can actually contain the
- `src/45-overlay.js` draws the top line as a green arrow from square to square
- It follows the board's flip, keeps one SVG per board, skips a repaint when the
- `Board arrows` in Tune turns it off; the default is on.
- `docs/review.md`: a graded review (7.6/10) with the eight weakest points,
- `docs/research.md`: what the 2026 public scripts actually ship (Complete Move
- `pushReport` keeps the last twenty games per account in localStorage, one
- `reportSummary` gives the record, win rate, both sides' average loss per move,
- New rail tab **Stats**: one bar per game in the last twelve (height is the
- The tab is rebuilt only when the sequence changes, so the 2 s render cannot
- `gameReport` (new fragment `src/62-report.js`) turns the loss of every chosen
- The card lives in the Info tab, is stored per account and survives a reload.
- `performanceFromAcpl` is the inverse of the opponent estimate, so `like 2288`
- `Your accuracy` is now `Loss / move`: it always showed centipawns, never a
- `ratingNumber` accepts ratings from 100, not 250. A 133 account and a 113
- `readBoardRatings` no longer needs one of four container classes: it finds the
- The anchor now falls back to your own row (`133 · page`) before the 1500
- A real opponent rating wins over the ACPL estimate in the target, the move
- `alwaysAuto` is on by default. It turns auto-play, rematch and the keep-alive on at
- The session cap is a rollover, not a stop. When 15 games or 3 hours trip, the run
- Tune has an Always auto switch. Turning it on restores the three settings; turning
- `sessionLimit` takes `rollover` and its verdict always carries the flag. Three tests
- `report()` adds `usual hour N` to the pace line when the archive had at least
- `paceFromGames` now returns a 24-hour histogram and the busiest hour of the
- `paceFromGames` now keeps the median of the account's own moves in three buckets:
- `paceBaseline(ply)` prefers the phase median, so a slow middlegame and a quick
- With a pace baseline the delay was drawn symmetrically around the median, which
- `probeRequest(fen, uciMoves, uci)` owns the restricted-search shape — MultiPV 1,
- The restricted-search budget existed as two copies of the same formula, one per
- 1.52.0 gave `playNow` a fixed `min(400, cfg.moveTimeMs)` probe, which on a short
- `playNow` (the panel button and the debug API) only reordered candidates; it
- It became `async`; every caller already ignored its return value.
- The counter went up when the restricted search answered, even if the position
- Switching accounts in one tab keeps its own settings, history and now its own
- The 180 ms floor could exceed `cfg.moveTimeMs` when that was set below it, so the
- The restricted search used a fixed 400 ms, which is a rapid budget: on 1+0 it
- `report()` adds `probe N` next to the repertoire line: the count of restricted
- 194 tests.
- The shared archive read now lives 15 minutes (`ARCHIVE_TTL_MS`), so the
- 194 tests.
- The pace profile and the repertoire both read `pub/player/<user>/games/<month>`;
- A manual refresh still clears that account's cached reads.
- 193 tests.
- The opening probe's 70–400 ms is now subtracted from the pace delay (`spentMs`),
- `scheduleAutoMove` refuses a result whose `fen` no longer matches the board: the
- 192 tests.
- `searchmoves`: the engine can now be asked about one move (`go depth 12 movetime
- When the tree's top move has a share of 0.6 or more and the main search never
- That candidate is allowed `slack + 70` cp and a 3Ã— wider eval spread: in the
- Shares are no longer compressed: `0.02 + share` instead of `0.2 + 4.5 * share`,
- 191 tests.
- `repertoireFromGames` also builds a tree of the account's opening plies (the
- Measured on a 167-game account: 117 nodes, six of them two plies in. After
- The repertoire now applies at every opening ply (`ply < 8`), not only the first.
- A PGN's `Nf3+` and an engine's `Nf3+` are the same move: `sanKey` strips the
- Limit, stated once: the tree reweights the engine's candidates; a signature
- 187 tests.
- Measured on a real 1631-blitz account (167 games): vs 1.e4 e5 93 %, vs 1.d4 d5
- `blackByFirst` keys black's shares by the white first move in UCI; a first move
- `syncRepertoire` reads the same archive for the openings only, so bot games and
- The report shows the conditioned table: `repertoire w e4 100% · b vs e4 e5 93% ·
- 186 tests.
- Measured: four near-equal lines gave 26 %/26 %/26 %/23 % over 400 draws, and
- `repertoireFromGames()` counts the first move of the last 60 games per colour
- `chooseMove` weights candidates by those shares, so the script plays the
- The report prints the repertoire it read: `repertoire w e4 75% · d4 25% · b c5
- 182 tests.
- Asked over UCI, the shipped worker answers `id name Stockfish 19 Lite WASM`;
- `engineLabel()` parses the `id name` line at handshake; the panel and the
- 178 tests.
- The move was armed with the full delay *after* the engine answered: a 700 ms
- The report prints `last delay … · search …` so the interval can be checked
- 177 tests.
- Measured: at depth 14 the engine stops after **121 ms** of a 700 ms budget
- `depthForAccount()` adds one ply per 100 points above 1500, clamped to the
- 176 tests.
- `copy report` now prints `rating … · rival … · form … · effective … (source)`.
- New research section with three measurements: a scan is 1.8 ms on a real
- 175 tests.
- `resolveElo()` used to wait for the next game or for the opponent's first
- New research section with the five public scripts read from source, dated:
- 174 tests.
- Chess.com's cheapest bot is 250 and a club player can be 300; the old floor
- 173 tests: the measured vs-computer markup reads `(300)` as 300.
- Measured on two real pages: `.user-tagline-rating` and
- It still returns `null` when the page hides ratings: an unknown opponent must
- 173 tests, including the measured vs-computer markup and a page with a clock
- `state.effectiveElo` was resolved only inside the rating callbacks, so a
- A manual target typed into the panel applies immediately, not after the next
- 171 tests: the signed-out boot removes the navbar name, makes the stats
- Form: each game asks for a deterministic Â±30 point offset keyed by the
- The profile rating used to be cached for six hours and never refreshed while
- 170 tests, including the envelope at the boot level: a 1480 account is never
- The archived game page has no move list in the light DOM (nine selectors,
- The score fixtures now start from a position two plies in, because a start
- The tracker parses `flipped` and `plyCount` from the DOM but its snapshot
- 167 tests, including one that flips the board and reads the dialog; it fails
- Every game-over selector in this repo was invented: on a real finished game
- The real title names the colour ("Black Won"), not the player, so the parser
- `textContent` glues every sibling block ("tester wonby checkmate"), not just
- `isGameOverDom()` treats an element inside a fixed overlay as shown; a
- 166 tests, and the session test now uses the real markup class for class.
- 1.34.0 asked whether the account's name appeared in the game-over dialog.
- A dialog can outlive its game by a second after a rematch. A game with fewer
- 165 tests.
- The session now keeps a score. It is read from the game-over dialog, which
- Persisted with the session, so a reload keeps the tally, and a name the script
- Fixed while testing it: `resumeSessionState()` is called twice (boot, then a
- Fixed with it: `textContent` glues the dialog header to the Rematch button
- 163 tests.
- 1.32.0 only retried a fetch that threw. A worker that spawned and never said
- All three route to the same backoff (5 s, 20 s, 60 s, then 5 min). A `readyok`
- 159 tests, including the mute worker and the exhausted crash cluster.
- Boot happened once. If both the NNUE fetch and the JS fallback threw — a
- The engine now retries on a backoff: 5 s, 20 s, 60 s, then every 5 minutes,
- Fixed underneath it: `rememberNnueSkip()` was writing a seven-day verdict on
- 157 tests: the backoff, the network-vs-build distinction, and the 404 case.
- `Alt+Shift+H` hides the panel by setting `display:none`. Nothing in the play
- `Alt+Shift+S` is a panic stop: auto-play off, `autoPlayOnLoad` off, AFK off,
- The panel's key list and the README table both carry it.
- 154 tests: a jsdom test turns auto-play and AFK on, sends the key, and asserts
- `tests/unit/docs.test.js` counts the `test(` declarations in `tests/unit/`,
- The two documents were rewritten to the current numbers (153 tests, 22 files).
- 1.29.0's `bundle.test.js` entry is unchanged; this only guards the claims
- Every boot test read `src/`. The file people install is
- `bundle.test.js` now boots the committed bundle in jsdom — chess.com-shaped
- `tests/unit/harness.js` holds the page, the fake worker and the timer tracking
- While adding it I overwrote the existing `bundle.test.js` instead of extending
- 151 tests, 22 files.
- `gamesPlayed` and `sessionStart` lived in memory, so every page load handed
- The run is now stored per account (`chess-wraith-session-v1:<user>`) and
- Turning auto play off clears it; so does the limit firing. A resumed run
- The AFK toggle now starts the clock on a new run instead of continuing the
- 150 tests: the resume rules (fresh, kept, stale, clock skew, junk) and a boot
- The panel history from 1.26.0 lived in memory only. A Tampermonkey update, a
- The five entries are now written per account
- Read back through a filter and a cap: a hand-edited storage value cannot
- Lines from another day carry `DD/MM` (`24/11 23:40`); today's keep `HH:MM`,
- 148 tests: the date label, the per-account restore, and the epoch line.
- `state.warn` was a single line: the newest reason overwrote the one before it,
- The panel now keeps the last five transitions with an `HH:MM` — session limit,
- The bug report gained a `history` line with the same entries.
- `pushEvent` collapses consecutive repeats and caps the list, so a retry loop
- 146 tests: the cap, the repeat collapse, the blank line, the 24-hour clock,
- `tests/unit/session.test.js` loads all twelve fragments into jsdom and lets
- Three cases: boot reads the start position and brings the engine up; the
- Timers are tracked and the page is closed in a `finally`, so the suite still
- 144 tests, 21 files.
- The promotion poll was a fixed eight looks at 120 ms: up to 840 ms between
- `promotionPollPlan(clockSeconds)` scales it: below 8 s the pauses drop to 40 ms
- The bug report now carries the clock, the last move delay and the search
- Docs: the test table said 106 tests in 14 files; it is 20 files and 141 tests.
- `UCI_Elo` bottoms out at 1320 upstream (`LowestElo` in `src/search.h`). Every
- The panel now marks the clamp: `1320 · floor`, and the tooltip says how far
- Compensation instead of pretence: `floorSlack(elo)` widens the accepted move
- 140 tests: the clamp at both ends, no slack above the floor, 84 cp at 900,
- The stats endpoint already returned `record { win, loss, draw }` per class and
- `ratingWeight(games)` follows Glicko-2's `1/sqrt(n)` settling from RD 350 and
- Panel: `· prov` instead of `· acct` under 20 games in the class, with the real
- The published rate now also survives a stale cache: the old code only restored
- 140 tests: weight monotonic and capped, two games under the settled value, zero
- **Chrome batches a hidden tab's timers to about one per minute.** With AFK on,
- A 1 s worker ticker now pings the page while the tab is hidden, since worker
- The scan tick measures its own lag. More than 1.8Ã— late (or 2.5 s, whichever
- A test for the rule: a minute for a 2 s tick is throttling, 2.4 s is jitter, a
- **The search was bounded by the setting, never by the clock.** `moveTimeMs`
- Measured why it matters: 57,340 blitz moves from the public archives, 2.6%
- Three tests for the bounds, including that a healthy clock changes nothing.
- **A worker that died after booting kept `ready` true.** The UCI handshake had
- The stall watchdog uses the same path: it stays responsible for unblocking the
- Two recoveries per crash cluster, cleared by the next readyok: a worker that
- Test with the fake worker: kill it after readyok, the engine is not ready any
- **Game over was only read when the position changed.** `runScan` checked
- **The 1.18.0 watchdog could fire into a finished game.** It is now gated by
- A jsdom test for the modal itself (visible modal â†’ game over, hidden modal â†’
- **A swallowed click ended the session.** `playMove` paused auto-play the first
- **A rejected coordinate returned silently.** When `executeMoveOnBoard` failed,
- **Nothing noticed a dead loop.** The 2 s tick also checks: auto-play on, our
- **A takeover takes two scans.** One scan can see the board mid-paint and accuse
- **The panel names the pace source.** It showed `–` while a fresh profile was
- Five tests for `moveRetryPlan`, one for the anchor sources. 132 tests.
- **The learned median was one bucket for every time class.** The published
- **Rapid measured, not inherited.** October 2026 rapid leaderboard, top 50, one
- One test for the new key, and the research note that backs the numbers.
- 129 tests.
- **Double scaling.** The published median is fetched per time class, so it is
- **A fresh profile opened rapid games at blitz speed.** With no published and
- Six tests: the skipped multiplier, the scaled learned sample, the unchanged
- After the drop, the script slept 95–175 ms, looked **once** for
- `awaitPromotionPiece` polls eight times, 120 ms apart (~1 s), and the click is
- The lookup no longer throws when there is no `document` (tests, workers).
- Five tests for the poll: late dialog, already-open dialog, never-open dialog,
- **A declined rematch used to end the session silently.** After the click the
- **A late dialog is not a miss.** When the game-over modal is not painted at
- **A stale retry can no longer kill the next game**: `onNewGame` clears the
- The debug API gains `rematchButton(skip)`, which is how the picker was
- Two tests for the skip list and the retry window. 117 tests.
- **An empty move list analysed the starting position.** `#runNow` asked
- `analyze()` also refuses a request with neither a FEN nor moves instead of
- Two tests for both branches; the old assertion that encoded `startpos` for an
- **Search time follows the phase.** An opening move does not need the full
- **`checked` reads like a sentence**: `just now`, `5m ago`, `3h ago`, `3d ago`
- The debug API gains `phaseTime(fen, ply)`, which is how the scaling was
- Three tests for the phase scale, the budget bounds and the age text. 113 tests.
- **Checks happen at the moments that matter**, not only on the six hour timer:
- **The last answer is cached** in `chess-wraith-update-v1`, so opening the panel
- A throttled check used to have no return value at all; it now reports that it
- One test for the throttle window (`updateCheckDue`). 110 tests.
- **The move retry always clicked.** Chess.com has a Move Method setting (drag,
- **The board was checked once.** A board that paints 400 ms late was read as a
- `tests/unit/input.test.js`: square geometry (both orientations, jitter staying
- `docs/research.md`: the PubAPI rate-limit rule quoted, and why the pace fetch is
- **`selftest()` now covers eleven checks**, not eight: the `%clk` parser is run
- **The 20 minute archive backoff never worked**: an error entry is written
- **One timeout per request** instead of one 8 s signal shared by this month and
- The pace constants moved into `src/55-pace.js`; they lived in boot, so the
- The published-pace cache is now per account **and per time class**. A player
- One test for the key, and the pace harness now resolves the signed-in name the
- **Own colour only**: a chess.com PGN carries both players' `%clk`, and the old
- **Newest games first**: the archive is oldest-first, so reading the first 40
- A name learned after boot (navbar painted late) also triggers the pace fetch,
- Two tests: colour filtering with a fixture where White and Black think 20 s and
- **Per-account settings**: `chess-wraith-settings-v1:<username>`. A second
- **The signed-in name no longer depends on the navbar having painted**: it is
- The pace row is clickable: it re-reads the account's public games instead of
- Five tests: key scoping, name sanitization, navbar vs session-object detection,
- The published median is now capped at a eighteenth of the remaining clock
- One test: ten minutes keeps the rhythm, forty seconds keeps an eighteen-move
- **`src/55-pace.js`**: chess.com writes `%clk` on every move of a finished game,
- **Measured what a human pace actually is** (328 games, three 2700+ accounts):
- The Session row now reads `1.6s · acct` or `1.6s · learned`, so it is obvious
- Four tests for the parser and the sample floor: per-side deltas, book moves
- The report read `cfg.slackCp`, a setting that never existed; the panel calls it
- **A fake-worker harness for the engine** (`tests/unit/engine.test.js`): the
- **`copy report`** in the Info tab: version, engine and mode, ply and turn
- **Two more DOM fixtures**: a mid-game scan (ply, SAN history, whose clock runs,
- `docs/research.md` now records why the lite single-threaded build is the only
- **A rejected `playMove` promise is caught.** When chess.com ignored a click
- `ChessWraith.step()` and the hotkey path no longer leak an unhandled rejection.
- **jsdom fixtures of chess.com's own markup.** `tests/unit/dom-board.test.js`
- **A daily canary** (`canary.yml`) fails when jsDelivr stops serving the pinned
- **A 1-minute game after a 10-minute one was being played as rapid.** The peak
- **`ChessWraith.selftest()`.** One call returns eight checks - version, board,
- **The rating row refreshes.** Clicking it asks the profile again instead of
- 83 tests, unchanged.
- **A failed rating request no longer retries on every reload.** chess.com's
- **`npm run ship <x.y.z> "<title>"`.** One command: prepare, full check, commit,
- 83 tests, unchanged.
- **Anchor: the signed-in account.** Once per six hours the script reads
- **The ceiling is the account.** `effectiveElo` lets the engine drift 75 Elo
- **The guard survives reloads.** The extra slack earned from playing above the
- **The clock sets the pace.** Bullet games play at half the delay, blitz at
- 82 tests (was 78); two new files: the rating normalizer and the account test.
- The Updates card row is `installed`, and a unit test now fails when any two
- 78 tests (was 76).
- **A cold tag is not a broken engine.** The NNUE worker now gets a 6.5 s
- **A slow answer is not a stuck panel.** Both update sources are asked at the
- 76 tests, unchanged.
- The pill shows only the version next to its arrow, and the tooltip and
- 76 tests, unchanged.
- The update check asks the GitHub release API first (immediate) and falls back
- 76 tests, unchanged.
- **Update pill.** On boot and every six hours the panel reads
- **One mode: legit.** The `adaptive`/`gm`/`club`/`casual`/`full engine` presets
- 76 tests (was 72): `tests/unit/update.test.js` covers the version comparison
- The delay is now drawn around the account's own baseline (0.78–1.22Ã—, median
- The test asserts the median lands within Â±10% of the baseline.
- 72 tests, five consecutive green runs.
- The guard messages (`paused: …`, `another tab is playing`) survive the engine
- The footer says `second tab · passive` while the lease belongs to another tab.
- 72 tests, unchanged: the fix is in the wiring, not in the pure helpers.
- **Takeover detection.** A move that lands on our turn without our click pauses
- **One tab per board.** A `localStorage` lease is renewed every 3 s; a second
- **Accuracy guard.** `acplBand(elo)` is the ACPL a human at that rating loses
- **Denser panel.** A target strip with the accuracy band and a fill bar, session
- 72 tests (was 53); the 19 new ones live in `tests/unit/guards.test.js`.
- **Session cap.** The AFK loop stops after 15 games or 3 hours, whichever comes
- `sessionLimit()` is pure and tested on both halves, the zero cap and the
- 53 tests (was 49).
- **NNUE was never failing to load: it was asking for the wrong file.** The
- **The NNUE verdict is no longer sticky.** A successful boot clears the
- **Pace is account-based.** Settings stay global; the opening memory and a new
- **Pace follows the opponent.** The gap between our move landing and theirs is
- **A hand on the board wins.** A pointerdown outside the panel defers the
- Panel: the Session card shows the account and your learned pace next to the
- 49 tests (was 37): the wasm shim against the real garbage URL, the pace band,
- `tools/release.js` now also moves `ENGINE_MIRROR` to the new tag and CI fails
- **The turn is evidence, not a default.** The tracker now records where the
- **Move lists without `data-ply` are read.** chess.com also renders moves as
- **`onlyMyTurn` is honoured.** Off, the script plays both seats; on (default),
- **A theme click no longer kills the analysis.** Settings are split in two:
- **The collapsed panel stays collapsed** across reloads; the setting was saved
- **Search watchdog.** A worker that accepts `go` and never answers used to leave
- **The engine is pinned to a release tag**, not `@main`: the bytes executed
- **AFK button search is scoped** to the game-over dialog, where `new game`
- Dead code removed: the no-op resize handler, the unwritten search counters and
- 37 tests (was 29): turn certainty per source, the search budget, the NNUE
- **Panel rebuilt** on the same design language as nitro-wraith: one token block,
- **AFK** (`Alt+Shift+F`, chip in the header): after a game ends it waits a
- **Keep-alive**: optional near-silent AudioContext tone so Chrome treats the
- **Play while hidden**: the pause is now a switch, off by default.
- 29 unit tests (was 22): rematch selection, disabled buttons, delay windows,
- The debug API is no longer a global by default. chess.com's own analysis of
- **The styles never weakened the engine.** `mode.includes('19')` is true for
- **Adaptive mode never measured the opponent.** The loss was read from
- **Dead code removed:** `turnOverride: cfg.sideOverride === 'auto' ? 'auto' : 'auto'`.
- **Deliberate misses:** the Casual preset now misses 12% of the time and
- **Opening variety:** the first two plies are remembered in localStorage and a
- **Time from the position, not only the clock:** the gap between the top two
- **Panel:** live ACPL for your own moves, opponent estimate and the target Elo.
- 22 unit tests (was 16), including the Eloâ†’skill map, adaptive targeting, miss
- The NNUE build never answers `uci` inside a userscript blob worker (it loses
- Panel buttons were one pixel family too wide for the header at 286 px; the
- Local Stockfish 19 NNUE (WASM) running in a blob worker: no remote analysis
- Reads the chess.com board from the DOM: grid, orientation, ply/SAN list,
- Panel in a closed Shadow DOM: evaluation, best move, three candidate lines,
- Auto-play with human pacing: log-normal-ish delays inside your own window,
- Move verification: after playing, the board is re-read and the move is retried
- Safety pauses: game over, promotion dialog, premove on the board, low clock,
- Hotkeys: `Alt+Shift+A` auto-play, `Alt+Shift+M` play one move, `Alt+Shift+H`
- Fallback engine (`stockfish.js`, no WASM) when the NNUE worker cannot start.

[Full changelog](CHANGELOG.md)
<!-- release:end -->

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/) (or Violentmonkey).
2. Open **[chess-wraith.user.js](https://github.com/ezurinho/chess-wraith/releases/latest/download/chess-wraith.user.js)** and confirm the install.
3. Open any game, bot match or analysis board on `https://www.chess.com`.
4. The panel appears in the top-right corner with **AUTO** already on. The square **Stop** button pauses this tab; the AUTO chip (or `Alt+Shift+A`) resumes it.

The first run downloads the engine from jsDelivr, once. After that your browser
cache serves it and the whole thing works offline.

## Controls

| Control | What it does |
| --- | --- |
| **Auto** / `Alt+Shift+A` | AUTO is always on. The chip shows `ON` or `PAUSED` and resumes a stopped tab; it cannot switch AUTO off. |
| **AFK** / `Alt+Shift+F` | Keep-alive and play-while-hidden in one switch. The rematch is automatic and cannot be turned off. |
| Rail (left icons) | Live, Tune, Info and Stats views. The rail is a keyboard tablist (arrows, Home, End) and remembers the last view. |
| Swatches in Tune | Six themes: Carbon, Aurora, Sunset, Ice, Violet, RGB. |
| **Step** / `Alt+Shift+M` | Plays the current suggestion once; it never changes AUTO. |
| **Scan** | Re-reads the board and re-runs the engine now. |
| **⚙** | Target Elo (`0` = your own), depth, think time, delay window, slack, line count. |
| **–** / double-click the header | Collapses the panel to a header. |
| **Hide** / `Alt+Shift+H` | Hides the panel completely; the script keeps running. |
| **Stop** / `Alt+Shift+S` | Panic stop: AUTO paused, AFK off, search cancelled, timers cleared, panel hidden. The square Stop next to the title pauses without hiding the panel. |
| Header drag / arrow keys | Moves the panel anywhere; arrows move 8 px (24 with Shift) and Home returns it to the top-right. The corner survives a reload. |
| `Alt+Shift+T` | Cycles the six themes without opening Tune. |

## Shipping

Every change is released: `npm run ship <x.y.z> "<title>"` prepares the version,
runs the full check, commits, tags, pushes and publishes the release, then waits
until jsDelivr serves the new tag. A failing check never reaches a tag.

## What it does

| Area | Behaviour |
| --- | --- |
| **Board reading** | Grid, orientation, move list (`data-ply` or `.node` rows), last-move highlights, clocks, both player ratings (yours and the opponent's, from the player rows) and the game-over modal, straight from the DOM. |
| **Turn detection** | The turn is taken from the move list, the running clock or the last-move highlight, and the source is recorded. When none of the three is readable the panel says `turn not readable; not playing` and nothing is played on a guess. |
| **Engine** | Stockfish in a blob worker. It tries Stockfish 19 NNUE (Lite, single thread, WASM, WDL + MultiPV) first and falls back to the bundled Stockfish 2019 JS build when the NNUE build cannot resolve its `.wasm` from a blob worker. The panel always shows which one is running. Search time follows the material: 0.85× in the opening, 1.35× with ten men or fewer, because that is where a game is converted or thrown away. |
| **Analysis** | Evaluation from White's point of view, best move in SAN, candidate lines with depth, and the engine's own strength limiter (`Skill Level`) tuned to the rating on the board. |
| **After an AFK night** | The panel keeps the last five transitions (session limit, AFK stopped, manual move suspected, rematch pressed) and shows the newest two with a `HH:MM`. The history is per account and survives a reload, so a Tampermonkey update at 03:00 does not erase the night; lines from another day keep their date (`24/11 23:40`). The tooltip has all five, and the bug report carries them. |
| **Session limits that survive a reload** | The AFK limits (15 games / 3 h by default) used to reset with the page: a Tampermonkey update at 03:00 turned `9 of 15` back into `1 of 15`. The run is now written per account and restored while it is still the same run — Stop, or the limit firing, starts a new one. |
| **Promotion under a flag** | The promotion dialog is painted after the drop, so it is polled — eight looks over 840 ms. That budget is fine with a minute on the clock and fatal with two seconds, so below 8 s the poll speeds up (40 ms looks) and spends at most a third of what is left. |
| **Floor** | Stockfish's `UCI_Elo` bottoms out at 1320 (`src/search.h`, `LowestElo`), so below it strength cannot follow the account. What follows it is the loss rate: `acplBand(elo)` is two curves joined at the floor (a 133 account gives away about 293 cp a move; a 1320 one about 57), and the chooser aims at that number instead of always at the best move. Below the floor the search returns ten lines, not four: the four best moves are all good, and measured against a 293 target they delivered 43 cp/move. Ten lines reach 157. The rest is improvised — four moves in ten come from the legal moves, weighted towards captures and checks and away from aimless king walks, so the bad move looks like a beginner's bad move and not like a random number generator. An improvised move that would allow mate in one is swapped for the engine's. `Level play` in Tune turns all of it off; above 1320 it does nothing. The panel says `133 · your level`, and the old `1320 · floor` label is now only what the engine is asked for. |
| **One way to play** | No `GM`/`rage`/`full engine` presets and no switch out of it: the panel shows `LEGIT` and means it. The strength is anchored to your own published rating and may drift only 75 cp below or 25 above it (your target Elo ihen nobody is measured yet), the chosen move stays within the slack band of the best one, and the engine is never asked for its raw best line — there is no random-miss dice either: below the floor the weaker play is a deterministic loss-rate target, not a coin flip. Form moves that number by up to 30 points per game (keyed by the account and the game number, so the same game always asks for the same strength), never past the 75/25 envelope. |
| **Pacing** | Delays inside your own window, moved by the gap between the top two lines (±18–28%), checks (+12%), captures (−8%), the phase, the time control (bullet plays at half the delay, rapid at 1.15× — but only when the rhythm was learned locally, never on top of a median that was already measured for that exact class), a forced move at 45%, a 3.5% chance of a rare second thought, faster play on a low clock and a 2%-an-hour session drift capped at 6%. The window stays inside 0.65×–1.5× of this account's own rhythm and never below 35% of the opponent's think time. The rhythm itself is measured, not guessed: the median `%clk` of the account's own moves in its last 40 games of the same time class (the opponent's clocks are in the same PGN and are ignored), falling back to the locally learned sample, then to class defaults (bullet 0.7 s, blitz 1.6 s and rapid 5.5 s, each from chess.com's own archive; the rapid leaderboard itself medians 4.3 s) so a fresh profile does not open a rapid game at blitz speed. It is also capped at a eighteenth of the remaining clock, so a six second median does not flag the account. |
| **Your own rating** | Once per six hours, and again during a session once three games and twenty minutes have gone by (a night of wins moves the account; the engine has to follow it), the public profile endpoint is asked for the signed-in account's rating in every time class. The class on the board (bullet/blitz/rapid/daily, derived from the clock) picks the anchor; the panel shows `1840 blitz` and `Playing at 1840 · acct`. A rating with fewer than 20 games in that class is shrunk towards the prior by how much of its Glicko-2 uncertainty is left, and the panel says `· prov` instead of `· acct`: a 2100 with two games aims at 1583, not at 2100. When the profile has no rating for that class, your own player row on the board supplies it (`1840 · page`, checked every two seconds) instead of a 1500 default: a 133 account plays at `133 · your level`, not at 1525. The rating reader accepts the whole pool from 100 up, so beginners are not thrown away as fragments. Only with no number anywhere does it fall back to the manual Target Elo, then to 1500 (and the panel says `· default`). |
| **After every game** | The Info tab keeps a card for the last finished game: result and move count, your centipawn loss per move and the rival's, the rating each of those games looks like and how far above the account that play sat. That rating is the inverse of the strength model itself, so a game played at a 133 account's own loss rate reads `like 133` — the old fit was a different curve with a 1050 floor and answered `like 1093`. It is written per account and survives a reload. With fewer than five assessed moves the card shows the result and `not enough moves` instead of inventing an average from three. |
| **Stats** | A new rail tab keeps the last twenty games per account: a bar per game (taller is a cleaner game, coloured by result), the record and win rate, average loss per move for both sides, the rating that play looks like, and the best game. Averages skip games with fewer than five assessed moves instead of counting them as zeros, and the same entries feed the card and the bars, so the two cannot disagree. |
| **On the board** | The engine's move is drawn where it happens: a green arrow from the piece to the target and, thinner and red, the opponent's best answer to it. One SVG inside the board element, `pointer-events: none`, `viewBox="0 0 8 8"`, so it follows the board's own size and flip without measuring a single square. Toggle it in Tune (`Board arrows`); it clears on a new game and never appears on an uncertain turn. It was wired to a field that does not exist until 1.61.2, so this is the first version where the arrow is actually on the board. |
| **Per account** | Everything is per signed-in username: settings (depth, delay, slack, theme), the rating anchor, the published and learned pace, the opening memory and the accuracy-guard slack. A second account on the same browser starts from its own defaults, not from the first account's tuning. The username is read from the navbar and, if that has not painted yet, from chess.com's own session object. |
| **Hand on the board** | A click outside the panel defers the pending move for 2 s, twice; after that the script stops and says `paused: your hand is on the board`. |
| **Variety** | Your first two plies are remembered locally; a first move repeated three times in six games drops to 28% weight, and a governor keeps it off move #1 every single turn. |
| **AFK** | After a game ends it always waits a human pause (1.7–4.2 s, 12% of the time 5–9.5 s), presses Rematch or the shortest new game on screen, and re-arms AUTO when the next board appears. If no button is offered it says so and waits for a new board. The AFK chip is only the hidden half: keep-alive audio and play-while-hidden, and the panel reports `on`, `blocked` or `off`. |
| **Session cap** | 15 games or 3 hours, whichever comes first (`sessionMaxGames`, `sessionMaxMs` in `src/10-config.js`). Both are hard stops: AUTO pauses, the panel and history say `session limit: 15 games`, and the stop is saved per account. A reload, a second tab or a late account switch does not rearm it; Alt+Shift+A (or the AUTO chip) starts a new run at one game. |
| **Takeover** | A move on your turn that the script did not click pauses auto-play with `paused: manual move detected`. It takes two scans of the same position, because one scan can catch the board mid-paint. Only fires on a board with a real clock and a certain turn, so the analysis board never triggers it. |
| **One tab** | A lease in `localStorage`, renewed every 3 s. A second tab on the same board goes passive and says `another tab is playing`; closing a tab releases the lease on unload. |
| **Accuracy guard** | `acplBand(elo)` is the loss a human at that rating averages per move. Past 15 assessed moves, an account under 45% of its band gets 12 cp of extra slack at a time (cap 160) for that session; over twice the band, it gives it back. Your saved setting is never rewritten. |
| **Verification** | After playing, it re-reads the board. If the move did not land it retries with the other gesture, then re-arms the same move up to three times (0.9 s, 1.8 s, 2.7 s) before stopping with `the board is not taking moves`. A promotion dialog is waited for (up to ~1 s) instead of clicked blind. |
| **No stalls** | A 2 s tick that sees your turn, a fresh analysis and nothing armed re-arms the move: the panel used to say `playing` while a swallowed callback left it sitting there. |
| **Hidden tab** | Chrome batches a hidden tab's timers to roughly one per minute, and chess.com keeps the clock running either way. A 1 s worker ticker pings the page while the tab is out of sight; a worker's timer budget is separate in most browsers, though that is not a documented guarantee. The reliable half is the detection: when the 2 s tick itself arrives more than 1.8× late the panel says `tab hidden · timers batched`, so the user knows it is the tab and not the board. |
| **Pauses** | Promotion dialog, premove on the board, low clock, hidden tab while AFK is off, Stop. A finished game is not a pause: it queues the next one. |
| **Updates** | The panel checks `cdn.jsdelivr.net/gh/ezurinho/chess-wraith@latest/update.json` on boot and every six hours (GitHub's release API as fallback), and again whenever you come back to the tab, the window regains focus or the network returns, at most once every five minutes. `update.json` carries the version, size and SHA-256 of the release userscript; the panel shows `verified` only for a valid manifest of the latest version and `unverified` otherwise. The last answer is cached, so a reload paints the `UPDATE vX.Y.Z` pill immediately instead of four seconds later. Both requests are public static files; nothing about the account leaves the tab. |
| **Panel** | Closed Shadow DOM, no page styles and no light-DOM ids, draggable and collapsible. A target strip with the accuracy band and a fill bar, live ACPL, the opponent estimate, your pace, their tempo, games played, time left and an account card with the signed-in user. |

## Verified on the real board

On 2026-11-27 the released file was evaluated inside `chess.com/analysis`, the
wasm engine answered, and the script played through chess.com's own handlers: a
quiet move, castling (`e1g1`), en passant (`e5d6`) and a promotion (`e7e8q`, the
dialog included), each confirmed by re-reading the FEN afterwards. The same
session is how the board arrows were found to have never drawn. `docs/review.md`
has the grade, the comparison with A.C.A.S., chesshook and Game Review, and the
primary sources.

## Honest limits

- **This is cheating.** chess.com's Fair Play policy forbids engine assistance in
  rated games. Detection is behavioural as well as client-side; a userscript
  cannot promise you will not be flagged. Use it on accounts you are willing to
  lose, and never in a rated game you care about.
- **It is not "undetectable".** Nothing here defeats a review of your games. The
  pacing and the move-choice governor reduce the obvious *signals* (instant
  moves, identical engine #1 every turn) — that is all they do.
- **Server-side checks are out of reach.** Premove handling, clock arbitration
  and result reporting happen on chess.com's servers. The script only drives the
  client it can see.
- **DOM changes break the reader.** chess.com ships UI changes; when the board
  markup changes, the selectors in `src/40-board.js` need updating. The panel
  will show `waiting for a board…` instead of failing silently.
- **NNUE is not guaranteed.** Stockfish 19 Lite WASM boots in ~110 ms here and
  runs at ~776 kN/s single-threaded, but it depends on a 1.8 MB verified download
  from jsDelivr and on `WebAssembly` inside a blob worker. If either is blocked
  the script falls back to the verified 2019 JS build, which is weaker and has no
  WDL bar. If neither hash matches, it stays offline instead of running bytes it
  cannot identify. The panel always names the engine that is running.
- **Synthetic events are not trusted events.** Moves are dispatched as
  `PointerEvent`s; `event.isTrusted` is `false` for them and no userscript can
  change that (see [research](docs/research.md)). If chess.com ever checks that
  flag on move input, this approach is done and only a real extension driving the
  browser would work.
- **Not tested on a live rated game.** Verified on the live analysis board and
  in a headless browser against today's markup: board reading in both
  orientations, start position and mid-game grids, engine boot with the JS
  fallback, analysis and panel rendering. The clock path, the premove check and
  the promotion dialog are code-reviewed, not reproduced: there are no clocks on
  the analysis board, and a rated game needs the account.
- **A mid-game analysis board is not playable.** Chess.com's board has no clock
  and (until you load a game) no move list there, so the turn cannot be known.
  The panel says so instead of guessing.

## How the engine is loaded

The userscript is a single file; the 1.8 MB engine is not embedded. On boot it
fetches `stockfish-19-lite-single.js` and `.wasm` through jsDelivr, checks each
body's byte length and SHA-256 against the constants pinned in
`src/10-config.js`, and only then starts a worker. The wasm is handed over as a
blob URL of the already-verified bytes, so the worker never downloads it a second
time. The shim exists because the build asks for its wasm at a URL it builds from
`self.location.href` plus a content hash
(`https://www.chess.comhttps://www.chess.com/554211df-…`); the verified blob
answers that request. `uciok` arrives in about 110 ms and the panel shows
`Stockfish 19 NNUE` with WDL.

If the worker does not answer within four seconds, or the NNUE verification
fails, the script falls back to `vendor/stockfish.js` (Stockfish 2019, no WASM)
from the same mirror — only after that file's hash matches too. If neither file
matches, no worker is created and the engine stays in its retry backoff. Nothing
is executed before it has been verified and nothing is fetched from anywhere else.

Measured on chess.com, MultiPV 3 with WDL:

| Build | Boot | Speed | WDL |
| --- | --- | --- | --- |
| `stockfish-19-lite-single` (WASM) | ~110 ms | ~776 kN/s, depth 18 in 1.7 s | yes |
| `stockfish.js` (2019, asm.js) | ~600 ms | ~40–60 kN/s | no |


The mirror URL is pinned to a release tag and never to `@main`: the engine runs
with chess.com's origin, so the bytes behind it must not change without a tag.
`tools/release.js` moves the pin when it bumps the version, and CI fails when the
pin, the package, the header, the README badge and the CHANGELOG disagree.

A failed NNUE boot is remembered for seven days per mirror so the four second
handshake is not paid on every page load; a successful boot clears the marker,
which is how the 1.3.0 fix reached browsers that had cached the old failure.
`ChessWraith.retryEngine()` (debug API) clears it by hand, and
`ChessWraith.selftest()` reports version, board, tracker, engine, panel bindings,
storage, rating, update state, the `%clk` parser and the delay bounds in one call.

## Development

```sh
npm ci
npm run build        # src/*.js  ->  chess-wraith.user.js + .meta.js
npm run build:check  # fails if the committed bundle is stale
npm run lint
npm test             # node --test "tests/unit/*.test.js" (90, incl. jsdom and engine fixtures)
npm run check        # all of the above, in CI order
node tools/release.js check   # package, header, README badge and CHANGELOG agree
```

| Path | Purpose |
| --- | --- |
| `src/00-header.js` | Userscript metadata and the quick-configuration note. |
| `src/10-config.js` | `CONFIG`, styles, engine mirror URLs. |
| `src/20-utils.js` | Clamp/sleep/random helpers and settings persistence. |
| `src/30-chess.js` | Rules engine: move generation, FEN, SAN, tracker, UCI parsing. |
| `src/40-board.js` | chess.com board reader. |
| `src/50-engine.js` | Stockfish worker, UCI lifecycle, WDL/MultiPV formatting. |
| `src/60-analysis.js` | Move selection, style profiles, pacing. |
| `src/65-afk.js` | Rematch decision, next-game timing, audio keep-alive. |
| `src/70-input.js` | Synthetic pointer input (click and drag). |
| `src/80-panel.js` | Shadow-DOM panel. |
| `src/90-boot.js` | Orchestrator and `window.ChessWraith` debug API. |
| `tools/build.js` | Concatenator and `--check` guard. |
| `tools/release.js` | Version bookkeeping: `check`, `prepare <version>`, `notes <version>`. |
| `tests/unit/` | Perft, SAN replay, UCI parsing, turn certainty, selection, pacing, bundle integrity, version drift. |

The rules engine is checked with real perft counts: `20 / 400 / 8902` from the
start position, `48 / 2039` on Kiwipete and `14 / 191 / 2812` on the en-passant
position. Move selection and pacing are property-tested over hundreds of draws.

For debugging, `window.ChessWraith` (`state`, `board()`, `analyzeNow()`,
`playNow()`, `retryEngine()`, `unload()`) is opt-in: open the page with `?cw=1` or set
`localStorage['chess-wraith-debug'] = '1'`. Without it nothing is added to the
page's global scope.

## License

MIT for the userscript. Bundled Stockfish builds are GPLv3 — see
[`vendor/Copying.txt`](vendor/Copying.txt).
