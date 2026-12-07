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
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-1.101.39-5CF2A0?style=flat-square&labelColor=0B1711" alt="version"></a>
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#controls">Controls</a> ·
  <a href="#what-it-does">What it does</a> ·
  <a href="#limits">Limits</a> ·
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
person could have produced. AUTO and AFK start with the page and stay on.

<!-- release:start -->
## Current release

**[1.101.39](https://github.com/ezurinho/chess-wraith/releases/tag/v1.101.39) · 2026-12-06**

- Time out a stalled engine download
- Call the limits section what it is
- Fix two README typos

[Full changelog](CHANGELOG.md)
<!-- release:end -->

## Windows

The userscript is the product and runs inside the chess.com tab. An optional
`CHESS-WRAITH-Launcher.exe` is a small native launcher, not a second bot: it
writes the current userscript to `%LOCALAPPDATA%\Chess Wraith`, opens the
Tampermonkey install page, then opens chess.com. Tampermonkey is still required,
and the launcher never touches the game or installs anything silently.
Download it from the [latest release](https://github.com/ezurinho/chess-wraith/releases/latest/download/CHESS-WRAITH-Launcher.exe)
and verify it against `SHA256SUMS.txt`; it is unsigned, so SmartScreen may warn.

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/) (or Violentmonkey).
2. Open **[chess-wraith.user.js](https://github.com/ezurinho/chess-wraith/releases/latest/download/chess-wraith.user.js)** and confirm the install, or run `CHESS-WRAITH-Launcher.exe` and confirm the same prompt.
3. Open any game, bot match or analysis board on `https://www.chess.com`.
4. The panel appears in the top-right corner with **AUTO** already on. The square **Stop** button pauses this tab; the AUTO chip (or `Alt+Shift+A`) resumes it.

The first run downloads the engine from jsDelivr, once. After that your browser
cache serves it and the whole thing works offline.

## Controls

| Control | What it does |
| --- | --- |
| **Auto** / `Alt+Shift+A` | AUTO is always on. The chip shows `ON` or `PAUSED` and resumes a stopped tab; it cannot switch AUTO off. |
| **AFK** / `Alt+Shift+F` | Keep-alive and play-while-hidden in one switch, on by default. The rematch is automatic and cannot be turned off. |
| Rail (left icons) | Live, Tune, Info and Stats views. The rail is a keyboard tablist (arrows, Home, End) and remembers the last view. |
| Swatches in Tune | Six themes: Carbon, Aurora, Sunset, Ice, Violet, RGB. |
| **Step** / `Alt+Shift+M` | Plays the current suggestion once; it never changes AUTO. |
| **Scan** | Re-reads the board and re-runs the engine now. |
| **copy FEN** (Lines) | Copies the position as FEN. With a move list it is the full FEN (castling, en passant, counters); a board the script cannot reconstruct gives the placement and the side to move, and a guessed turn is named. |
| **⚙** | Target Elo (`0` = your own), depth, think time, delay window, slack, line count. |
| **–** / double-click the header | Collapses the panel to a header. |
| **Hide** / `Alt+Shift+H` | Hides the panel completely; the script keeps running. |
| **Stop** / `Alt+Shift+S` | Panic stop: AUTO paused, AFK off, search cancelled, timers cleared, panel hidden. The square Stop next to the title pauses without hiding the panel. |
| Header drag / arrow keys | Moves the panel anywhere; arrows move 8 px (24 with Shift) and Home returns it to the top-right. The corner survives a reload. |
| `Alt+Shift+T` | Cycles the six themes without opening Tune. |

See [docs/PANEL.md](docs/PANEL.md) for what each rail view contains and
the six themes.

## Shipping

Every change is released: `npm run ship <x.y.z> "<title>"` prepares the version,
runs the full check, commits, tags, pushes and publishes the release, then waits
until jsDelivr serves the new tag. A failing check never reaches a tag. Each
release carries `SHA256SUMS.txt` for the userscript, its meta file, `update.json`
and the optional Windows launcher.

### Upgrade and rollback

The panel checks `update.json` on boot, every six hours and when the tab returns.
The manifest carries the version, size and SHA-256, so the panel shows
`verified` only when the downloaded file matches the latest release. Install
from the `UPDATE` pill and confirm the Tampermonkey prompt. To roll back, open
the release history, install `chess-wraith.user.js` from the previous tag, and
turn off Tampermonkey's update check for this script until a fixed version is
out; otherwise the next check offers the bad build again. The maintainer does
not move a published tag: revert the change, run the full check, and ship a new
patch release.

## What it does

| Area | Behaviour |
| --- | --- |
| **Board reading** | Grid, orientation, move list (`data-ply` or `.node` rows), last-move highlights, clocks, both player ratings (yours and the opponent's, from the player rows) and the game-over modal, straight from the DOM. |
| **Turn detection** | The turn is taken from the move list, the running clock or the last-move highlight, and the source is recorded. When none of the three is readable the panel says `turn not readable; not playing` and nothing is played on a guess. |
| **Engine** | Stockfish in a blob worker. It tries Stockfish 19 NNUE (Lite, single thread, WASM, WDL + MultiPV) first and falls back to the bundled Stockfish 2019 JS build when the NNUE build cannot resolve its `.wasm` from a blob worker. The panel always shows which one is running. Search time follows the material: 0.85× in the opening, 1.35× with ten men or fewer, because that is where a game is converted or thrown away. |
| **Analysis** | Evaluation from White's point of view, best move in SAN, candidate lines with depth, and the engine's own strength limiter (`Skill Level`) tuned to the rating on the board. |
| **After an AFK night** | The panel keeps the last five transitions (session limit, rematch retry, a move that was not mine, rematch pressed) and shows the newest two with a `HH:MM`. The history is per account and survives a reload, so a Tampermonkey update at 03:00 does not erase the night; lines from another day keep their date (`24/11 23:40`). The tooltip has all five, and the bug report carries them. |
| **Sessions that survive a reload** | The run (games, score and start time) is written per account and restored while it is still the same run: a Tampermonkey update at 03:00 no longer turns `9 of 15` back into `1 of 15`. There is no cap by default; when `sessionMaxGames` or `sessionMaxMs` is set, the limit is a hard stop and the next run starts only on an explicit resume. |
| **Promotion under a flag** | The promotion dialog is painted after the drop, so it is polled — eight looks over 840 ms. That budget is fine with a minute on the clock and fatal with two seconds, so below 8 s the poll speeds up (40 ms looks) and spends at most a third of what is left. |
| **Floor** | Stockfish's `UCI_Elo` bottoms out at 1320 (`src/search.h`, `LowestElo`), so below it strength cannot follow the account. What follows it is the loss rate: `acplBand(elo)` is two curves joined at the floor (a 133 account gives away about 293 cp a move; a 1320 one about 57), and the chooser aims at that number instead of always at the best move. Below the floor the search returns ten lines, not four: the four best moves are all good, and measured against a 293 target they delivered 43 cp/move. Ten lines reach 157. The rest is improvised — four moves in ten come from the legal moves, weighted towards captures and checks and away from aimless king walks, so the bad move looks like a beginner's bad move and not like a random number generator. An improvised move that would allow mate in one is swapped for the engine's. `Level play` in Tune turns all of it off; above 1320 it does nothing. The panel says `133 · your level`, and the old `1320 · floor` label is now only what the engine is asked for. |
| **One way to play** | No `GM`/`rage`/`full engine` presets and no switch out of it: the panel shows `LEGIT` and means it. The strength is anchored to your own published rating and may drift only 75 cp below or 25 above it (your target Elo when nobody is measured yet), the chosen move stays within the slack band of the best one, and the engine is never asked for its raw best line — there is no random-miss dice either: below the floor the weaker play is a deterministic loss-rate target, not a coin flip. Form moves that number by up to 30 points per game (keyed by the account and the game number, so the same game always asks for the same strength), never past the 75/25 envelope. |
| **Pacing** | Delays inside your own window, moved by the gap between the top two lines (±18–28%), checks (+12%), captures (−8%), the phase, the time control (bullet plays at half the delay, rapid at 1.15× — but only when the rhythm was learned locally, never on top of a median that was already measured for that exact class), a forced move at 45%, a 3.5% chance of a rare second thought, faster play on a low clock and a 2%-an-hour session drift capped at 6%. The window stays inside 0.65×–1.5× of this account's own rhythm and never below 35% of the opponent's think time. The rhythm itself is measured, not guessed: the median `%clk` of the account's own moves in its last 40 games of the same time class (the opponent's clocks are in the same PGN and are ignored), falling back to the locally learned sample, then to class defaults (bullet 0.7 s, blitz 1.6 s and rapid 5.5 s, each from chess.com's own archive; the rapid leaderboard itself medians 4.3 s) so a fresh profile does not open a rapid game at blitz speed. It is also capped at an eighteenth of the remaining clock, so a six second median does not flag the account. |
| **Your own rating** | Once per six hours, and again during a session once three games and twenty minutes have gone by (a night of wins moves the account; the engine has to follow it), the public profile endpoint is asked for the signed-in account's rating in every time class. The class on the board (bullet/blitz/rapid/daily, derived from the clock) picks the anchor; the panel shows `1840 blitz` and `Playing at 1840 · acct`. A rating with fewer than 20 games in that class is shrunk towards the prior by how much of its Glicko-2 uncertainty is left, and the panel says `· prov` instead of `· acct`: a 2100 with two games aims at 1583, not at 2100. When the profile has no rating for that class, your own player row on the board supplies it (`1840 · page`, checked every two seconds) instead of a 1500 default: a 133 account plays at `133 · your level`, not at 1525. The rating reader accepts the whole pool from 100 up, so beginners are not thrown away as fragments. Only with no number anywhere does it fall back to the manual Target Elo, then to 1500 (and the panel says `· default`). |
| **After every game** | The Info tab keeps a card for the last finished game: result and move count, your centipawn loss per move and the rival's, the rating each of those games looks like and how far above the account that play sat. That rating is the inverse of the strength model itself, so a game played at a 133 account's own loss rate reads `like 133` — the old fit was a different curve with a 1050 floor and answered `like 1093`. It is written per account and survives a reload. With fewer than five assessed moves the card shows the result and `not enough moves` instead of inventing an average from three. |
| **Stats** | A new rail tab keeps the last twenty games per account: a bar per game (taller is a cleaner game, coloured by result), the record and win rate, average loss per move for both sides, the rating that play looks like, and the best game. Averages skip games with fewer than five assessed moves instead of counting them as zeros, and the same entries feed the card and the bars, so the two cannot disagree. **Copy stats** exports the same twenty games as a CSV. |
| **On the board** | The engine's move is drawn where it happens: a green arrow from the piece to the target and, thinner and red, the opponent's best answer to it. One SVG inside the board element, `pointer-events: none`, `viewBox="0 0 8 8"`, so it follows the board's own size and flip without measuring a single square. Toggle it in Tune (`Board arrows`); it clears on a new game and never appears on an uncertain turn. It was wired to a field that does not exist until 1.61.2, so this is the first version where the arrow is actually on the board. |
| **Per account** | Everything is per signed-in username: settings (depth, delay, slack, theme), the rating anchor, the published and learned pace, the opening memory and the accuracy-guard slack. A second account on the same browser starts from its own defaults, not from the first account's tuning. The username is read from the navbar and, if that has not painted yet, from chess.com's own session object. |
| **Hand on the board** | A click outside the panel defers the pending move for 2 s, twice; if the hand stays, the move waits and lands once the board is left alone. It is a delay, not a pause. |
| **Variety** | Your first two plies are remembered locally; a first move repeated three times in six games drops to 28% weight, and a governor keeps it off move #1 every single turn. |
| **AFK** | After a game ends it always waits a human pause (1.7–4.2 s, 12% of the time 5–9.5 s), presses Rematch or the shortest new game on screen, and re-arms AUTO when the next board appears. A missing or declined button is reported and retried after a cooldown instead of ending the night. The AFK chip is keep-alive audio and play-while-hidden, both on by default, and the panel reports `on`, `blocked` or `off`. |
| **Session cap** | Off by default: a session runs until Stop. `sessionMaxGames` and `sessionMaxMs` in `src/10-config.js` are opt-in safety valves; when one is set it is a hard stop — AUTO pauses, the panel and history say `session limit: 15 games`, and the stop is saved per account until Alt+Shift+A (or the AUTO chip) starts a new run at one game. |
| **Takeover** | A move on your turn that the script did not click is reported as `kept playing after a move that was not mine` and the run continues from the new position. It takes three scans of the same position, because one scan can catch the board mid-paint; with nobody at the board, a repaint must not end the night. Only fires on a board with a real clock and a certain turn, so the analysis board never triggers it. |
| **One tab** | A lease in `localStorage`, renewed every 3 s. A second tab on the same board goes passive and says `another tab is playing`; closing a tab releases the lease on unload. |
| **Accuracy guard** | `acplBand(elo)` is the loss a human at that rating averages per move. Past 15 assessed moves, an account under 45% of its band gets 12 cp of extra slack at a time (cap 160) for that session; over twice the band, it gives it back. Your saved setting is never rewritten. |
| **Verification** | After playing, it re-reads the board. If the move did not land it retries with the other gesture, then re-arms the same move up to three times (0.9 s, 1.8 s, 2.7 s); after that it waits and looks again instead of stopping. A promotion dialog is waited for (up to ~1 s) instead of clicked blind. |
| **No stalls** | A 2 s tick that sees your turn, a fresh analysis and nothing armed re-arms the move: the panel used to say `playing` while a swallowed callback left it sitting there. |
| **Hidden tab** | Chrome batches a hidden tab's timers to roughly one per minute, and chess.com keeps the clock running either way. A 1 s worker ticker pings the page while the tab is out of sight; a worker's timer budget is separate in most browsers, though that is not a documented guarantee. The reliable half is the detection: when the 2 s tick itself arrives more than 1.8× late the panel says `tab hidden · timers batched`, so the user knows it is the tab and not the board. |
| **Pauses** | Stop is the only pause you press. The one-tab lease also parks a passive tab, and an armed session cap is a hard stop; everything else waits and retries. A promotion dialog, a premove and a low clock delay the move, never skip it; a hidden tab plays by default; a finished game queues the next one. |
| **Updates** | The panel checks `cdn.jsdelivr.net/gh/ezurinho/chess-wraith@latest/update.json` on boot and every six hours (GitHub's release API as fallback), and again whenever you come back to the tab, the window regains focus or the network returns, at most once every five minutes. `update.json` carries the version, size and SHA-256 of the release userscript; the panel shows `verified` only for a valid manifest of the latest version and `unverified` otherwise. The last answer is cached, so a reload paints the `UPDATE vX.Y.Z` pill immediately instead of four seconds later. Both requests are public static files; nothing about the account leaves the tab. |
| **Panel** | Closed Shadow DOM, no page styles and no light-DOM ids, draggable, resizable and collapsible. The corner resizes it like an app window (drag, arrow keys, Home or a double-click to fit it again), the size is remembered and clamped to the screen. A target strip with the accuracy band and a fill bar, live ACPL, the opponent estimate, your pace, their tempo, games played, time left and an account card with the signed-in user. |

## Verified on the real board

On 2026-11-27 the released file was evaluated inside `chess.com/analysis`, the
wasm engine answered, and the script played through chess.com's own handlers: a
quiet move, castling (`e1g1`), en passant (`e5d6`) and a promotion (`e7e8q`, the
dialog included), each confirmed by re-reading the FEN afterwards. The same
session is how the board arrows were found to have never drawn. `docs/review.md`
has the grade, the comparison with A.C.A.S., chesshook and Game Review, and the
primary sources.

## Limits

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
npm test             # node --test "tests/unit/*.test.js" (jsdom and engine fixtures)
npm run test:browser # panel and results in a real headless Chrome (CDP)
npm run readme:check # the generated README sections match the repository
node tools/release.js check   # package, header, README badge and CHANGELOG agree
npm run check        # the full gate CI runs: build:check, lint, tests, README and release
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
| `tests/live/` | CDP harness: the built userscript in a real headless Chrome page. |

The rules engine is checked with real perft counts: `20 / 400 / 8902` from the
start position, `48 / 2039` on Kiwipete and `14 / 191 / 2812` on the en-passant
position. Move selection and pacing are property-tested over hundreds of draws.

The panel and `parseGameResult` are checked in a real headless Chrome, not only
in jsdom: `npm run test:browser` serves a chess.com-shaped fixture, injects the
built userscript, clicks the rail and sends real key events, then scores a
result dialog. Chrome must be on the machine, or point `CHROME_PATH` (or
`CHROME_BIN`) at it.

For debugging, `window.ChessWraith` (`state`, `board()`, `analyzeNow()`,
`playNow()`, `retryEngine()`, `unload()`) is opt-in: open the page with `?cw=1` or set
`localStorage['chess-wraith-debug'] = '1'`. Without it nothing is added to the
page's global scope.

## License

MIT for the userscript. Bundled Stockfish builds are GPLv3 — see
[`vendor/Copying.txt`](vendor/Copying.txt).
