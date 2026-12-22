# CHESS WRAITH

CHESS WRAITH is a Tampermonkey userscript that reads the chess.com board and runs Stockfish in the browser tab.
It shows the evaluation, the best move and the candidate lines, and it can play with human timing.

[![Download the latest release](https://img.shields.io/badge/Download-v1.139.0-2ea44f?style=for-the-badge&logo=github)](https://github.com/ezurinho/chess-wraith/releases/latest) · [![version](https://img.shields.io/badge/version-1.139.0-5CF2A0?style=flat-square)](https://github.com/ezurinho/chess-wraith/releases/tag/v1.139.0) · [Changelog](CHANGELOG.md)

<!-- release:start -->
## Current release

**[1.139.0](https://github.com/ezurinho/chess-wraith/releases/tag/v1.139.0) · 2026-12-22**

- **Smaller source files, same script**: `src/80-panel.js` (4,535 lines) is now `80-panel-css.js`, `81-panel-html.js` and `82-panel.js`; `src/90-boot.js` (3,585 lines) is now nine fragments from `90-boot.js` to `98-boot.js`, one per job (account and state, update check, rematch and retry, status view, analysis and auto-move, play, scan and hotkeys, copy and PGN, boot wiring). `tools/build.js` joins them in order. The built userscript was byte-identical after the split (814,096 bytes, `node tools/build.js --check` passed before any other edit). Tests read the fragment list from `tests/unit/fragments.js` instead of repeating it.
- **Full auto-play cycle test**: `tests/unit/auto-cycle.test.js` boots the whole script and drives scan -> engine answer -> armed move -> swallowed click -> three retries -> give up -> next tick re-arms the same position. It fails if the old `autoMovedFen` hang comes back.
- **Limits and ban risk doc**: `docs/LIMITS.md` says in plain words what the engine can do (single-threaded Stockfish 19 Lite WASM NNUE, about 1.7 MB, no `SharedArrayBuffer` on chess.com, measured ~776 kN/s, needs WebAssembly and a pinned download) and what the account risk is (Chess.com Fair Play Policy, 126,000 accounts closed in November 2025, pacing hides nothing). README links it from "What it does not do".
- **Release badge fix**: `tools/release.js` now checks and rewrites the README `Download-vX.Y.Z` badge too, so it cannot drift from the version badge again (it was stuck at 1.136.0 while the script was 1.138.0).
- **Docs**: `src/README.md` lists the new fragments, `docs/VERIFY.md` steps no longer name an old version, `docs/research.md` records the split, the test and the limits page.
- **Tests**: full `npm test` 692/692 pass; `npm run test:browser` 62/62 pass in headless Chrome.

[Full changelog](CHANGELOG.md)
<!-- release:end -->

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/) or Violentmonkey.
2. Open [chess-wraith.user.js](https://github.com/ezurinho/chess-wraith/releases/latest/download/chess-wraith.user.js) and confirm the install.
3. Open a game, bot match or analysis board on `https://www.chess.com`. The panel appears in the top-right with AUTO on.

The release carries `chess-wraith.user.js`, `chess-wraith.meta.js`, `update.json` and `SHA256SUMS.txt`. Check the files against `SHA256SUMS.txt` before you install them, and follow [docs/VERIFY.md](docs/VERIFY.md) to check the panel on your screen.

Tampermonkey updates the script by itself from the release (`@updateURL` and `@downloadURL`). Turn on **Automatic installation** in Tampermonkey settings for silent updates. The panel also checks the release, downloads the new file and checks its size, SHA-256, GitHub digest and `@version` before it shows the install link. A bad or missing hash hides the link.

## Use

- Four word tabs: Live, Tune, Info and Stats. AUTO plays the suggested move with the timing saved from your games; Stop pauses the tab and AFK keeps playing. The Tune **AFK** card carries the full auto line: `full auto · game 4 · playing · next game armed · PGN auto-save on · saved in browser`, `next game in 12s · PGN auto-save on`, `next game retry 2` while the next-game ladder waits, or `full auto paused · press AUTO to resume`. Nothing else needs a click: AUTO is pinned on load, the next game is pressed automatically and every finished game is saved in the browser.
- **Full auto PGN**: every finished game is archived in this browser with no click, no folder and no dialog (`chess-wraith-pgn-archive-v1:<account>`, newest first, up to 40 games or 600,000 characters); the Moves card reads `auto-saved chess-wraith-1.137.0-<stamp>.pgn`. With a folder already picked with `export PGN` (for example `%LOCALAPPDATA%\chess-wraith\pgn`), the same file is also written there with no prompt; the folder is optional. With the `Auto-save PGN` switch off nothing is saved, and the browser Downloads folder is never used.
- A **PGN archive** card in Info (Simple and Advanced) shows `N games · K KB` or `no games saved yet`; `copy archive` copies every archived PGN at once. Two games finished in the same minute get their own names (`-2.pgn`, `-3.pgn`) and saving the same game again does not duplicate it.
- Seven skins in Tune (carbon dark by default, plus RGB with a live hue): `Alt+Shift+T` cycles them and `Alt+1..7` picks one by its place in the row. The Theme card has a tools row (`light theme`, `rgb: speed`) over the seven swatches, and the active swatch gets a 2 px accent outline. The Board card also has the reply arrow switch (off draws only your move) and the **Threat marks** switch (on by default): a red ring on your loose piece, a gold ring on theirs and a dashed blue ring on your pinned piece, drawn on the board itself. The rings stay when the arrows are off.
- **Scoresheet HUD**: a state pill in the header (`playing`, `thinking`, `paused`, `offline`), a white-on-black eval bar with `white` / `black` ends, a sliding tab thumb, bigger type (10-13.5 px), tabular numbers, 2 px focus rings and a 4.5:1 dark palette. The eval number bumps when the score changes; all motion stops under `prefers-reduced-motion`.
- **Verified auto-update**: the Updates card checks the latest GitHub release and the tag manifest (`update.json`). When a newer tag exists, it downloads the release file from the tag, then checks the size, the SHA-256 in `update.json`, the GitHub release asset digest and the `@name` / `@version` header. Only a file that passes every check shows the pill and the install link (`newer · verified`). A bad hash, a bad digest, a missing tag or a failed download fails closed: the pill and the install link stay hidden and the card says `verify failed · ...`. The short changelog falls back to the CHANGELOG.md section at the tag when the API is rate limited, and a failed check keeps an already-verified newer version on the pill. Settings and history stay per account.
- **Backup** in Info (Simple and Advanced): `copy backup` copies every saved key (settings, history, reports, drills) as one JSON object; `restore backup` reads a backup from the clipboard, adds its keys and keeps what is already stored, then asks for a page reload. Nothing leaves the browser.
- Auto next only: when a game ends the script asks chess.com for the next game (the shortest `new X min` / `new game` / `play again` button). There is no auto-rematch or rematch-first switch; Rematch is never pressed automatically, and old saved rematch settings are dropped on load. A pressed button waits `rematchRetryMs` (default 12 s) before it tries the next one the site offers.
- The Live **Session** row reads `3-1-0 · 75% · avg 4:01`: wins-losses-draws, win share and the average length of the finished games in this run (`avg 1h 05m` past an hour). Its **Plan** row names the move AUTO will really play and how long until it plays (`Nf3 · in 4s`): the arrow shows the engine's best move, while the chooser can pick another move inside the human band. The row reads `–` when no move is armed.
- The **Session** card in Tune edits the session caps: the tilt guard (`stopAfterLosses`, default 3, 0 disables it) and the game cap (`sessionMaxGames`, default 0, 0 disables it), and shows finished games today for this account: `today · 3 games · 2W 1L 0D · 67% won` (resets by itself at midnight, stored as `chess-wraith-today-v1:<account>`). The `copy day` button under it copies that record as one plain line: `chess-wraith day 2026-12-21 · 3 games · 2W 1L 0D · 67% won`.
- Clock management: the **clock** card in Live shows the remaining time, the move budget and the reserve kept back. Below `clockFloorSeconds` (default 12 s) the search is bounded so the reserve stays untouched, the blunder shield vetoes loose moves even for weak level-play accounts, and the chooser narrows its human slack to near-equal moves. The panel marks the clock `ok`, `watch` or `low`.
- Tilt guard: AUTO stops after `stopAfterLosses` losses in a row (default 3, 0 disables it) and says why; a win or a draw clears the streak. It lives in the saved settings.

## Run from source

Node.js 22 or newer is required (`engines` in `package.json`).

```bash
npm ci
npm run build
npm run check
npm run test:coverage   # unit tests with the coverage thresholds from package.json
```

`npm run build` writes `chess-wraith.user.js`. `npm run check` runs the English gate, the build check, lint, the unit tests, the README check, the browser harness and the release check. The browser harness needs a local Chrome or Chromium.

## Features

- Local Stockfish: evaluation, best move and candidate lines from the page the browser already shows.
- Flat **Position** strip: the better side, the score and one short sentence. A missing score is a waiting state, not `0.00`.
- Live **winning chances** graph: one point per scored position, an animated dot and reduce-motion support.
- A decided position plays the best move: the human slack is spent only while the game is open, and from +85 cp the chooser plays the best move. A close position gets a second, deeper search with a longer budget, still inside the person's pause. A **blunder shield** (on by default, switch in Tune) removes any non-book move that loses 25 cp or more from the weighted pick, while weak-account level play keeps its deliberate misses. `tools/winrate.js` measures the chooser (86.4% wins and 0.0% blunders in the seeded model; not a rating claim).
- Your last move is labelled by the centipawns it lost: clean, good, inaccuracy, mistake or blunder.
- The **Moves** card grades every move of the current game, newest first: SAN, centipawns and a lowercase quality chip, with accuracy for both sides from the lichess win% curve. A line above the list counts the quality bands and names the move that cost the most (for example `1 clean · 1 blunder · worst 3. Ng5 · 180 cp`); a move with no price stays out of every band. Unpriced moves in a decided position say `unrated`; a new game starts empty.
- A plain line under the verdict says what the best arrow does in words (capture, castle, check, mate, promotion, development).
- The Session card names the live opening from a small offline book and marks whether the line is still book or out of book.
- Openings ordered by loss per move, with win, draw and loss counts. One button switches to score.
- White and Black records, a rating path, a pace line to the next 25 points, and Spread, Length and Blocks cards.
- A **Rivals** card splits the last 20 games by opponent strength against the account rating: stronger (+100 or more), even (within 99) and weaker (-100 or less), each as a score bar with a draw counted as half, plus the average rating difference. The rival rating is saved per game, appended as an `opp_rating` column in the CSV copy and written as the other side's Elo tag in the PGN copy. Check my setup lists the same line as a Rivals row.
- A **Blunders** row in the Form card counts the moves that lost more than 100 cp and the average per game, over the games that recorded a count. The count is saved with each game report and appended as a `blunders` column in the CSV copy; a game with no assessed move has no count and is not a zero.
- A **Game review** card after each finished game: error count split into inaccuracies, mistakes and blunders (`errors · inacc/mistake/blunder`), mean move accuracy, the rival accuracy (`Accuracy · rival`, same lichess win-percent curve), the opening line the game followed (`Opening`: `Ruy Lopez, Morphy Defense · book` or `· left book at ply 8`), the worst move and the costliest pattern among phase (opening, middle game, endgame), piece moved and time pressure (30 seconds or less). The review is saved with the game report; a game with no graded move reads as no review, not a clean game. Under it the **marked errors** list names every flagged move in order of play with its cost and the better move when the chooser knew it (`4. Nf6 · mistake · -68 cp · best Nc6`); a review stored before the list existed says so instead of claiming a clean game. The **Moves** card labels every graded move with the opening it belongs to while the game is still in the bundled book (`.mop` span, e.g. `1. e4 · King's Pawn`), and the live **Opening** row says on which ply the game left the book.
- A **Costly pattern** row in the Form card adds up the saved top pattern of each reviewed game in the current filter, so a repeated leak shows across the night. A small flat strip in the review card draws the error count of the last eight reviewed games, oldest to newest.
- An **Opening leaks** card in Stats ranks the openings with two or more games and at least one loss by losses, then loss rate, with a short action for each (`Review the first 8 moves of e4: 2 of 3 games lost.`). Clicking a row filters Stats by that opening; a one-game opening is not a pattern.
- A short **opening tip** under the Game review card reads the same leak rows for the opening just played. With fewer than two games it asks for a second sample, and an unknown opening says so instead of inventing a pattern.
- A **Conversion** card in Stats: games in the filter where the engine read a winning lead (+3.00 or more on your own turn), how many were won, how many were blown (drawn or lost) and the biggest lead given away. The peak lead is saved with every game report, shown as a `Peak lead` row in the Game review card, added to the setup check as a Conversion row and appended as a `peak_cp` column in the CSV copy; a game with no engine read has no peak, and zero is a real reading.
- A **Phases** card in Stats adds up the opening, middle game and endgame rows of every reviewed game in the filter: centipawns lost, errors and share of the total loss, so the phase that keeps costing games is named. A game stored before the phase rows existed is not a sample, and a phase with no graded move reads zero.
- A **Threats** card in Live names the loose pieces on the current board from the grid the rules engine already parsed: your undefended pieces and the pieces attacked by something cheaper (`knight c3 (3)`), then the opponent's loose pieces, then your pinned pieces (`knight e2 (to king)`), or `none hanging`; a board that cannot be read says `no board`. Pins and exchanges are part of the read: a pinned piece cannot defend or attack off its pin line, a king cannot take a defended piece, and the loss is the net material of the best capture sequence, so a second attacker or an x-ray defender counts. A pinned piece that is hanging says `pinned to the king` (or the piece behind it). The same read is drawn on the board as rings: red for your loose piece, gold for theirs and a dashed blue ring for your pinned piece, with a dark halo so the rings read on light and dark boards.
- A **Scout** card in Live reads the rival's public games from the Chess.com public API once per rival, cached six hours: the rival name from the player row, `Public games` (`6 · 4W 1D 1L · 75%`), `As white` (main first move with share and score), `As black` (main reply and what it answers), `Weak spot` (lowest score with two or more games under 50%) and `Head to head` against this account. No rival, a pending read and a failed read each say so; a placeholder name or your own name is never used. Archive reads run one at a time to respect the public API limits.
- A **Pieces** card in Stats adds up the reviewed games in the filter by the piece that moved: centipawns lost, errors and share of the total, naming the costliest piece; a game stored before the piece rows existed is not a sample and a piece with no graded move reads `no moves`.
- An **Accuracy** card in Stats reads the per-game accuracy saved with every review: the mean over the reviewed games in the filter, the last five reviewed games against the five before them (ten games fill a trend), and the best and worst reviewed game with its result. The CSV copy gains an `accuracy` column before `peak_cp`; a game with no review stays an empty cell, and zero is a real reading.
- A **Time trouble** card in Stats adds up the revisited time-pressure buckets of every reviewed game in the filter: moves under 30 seconds and under 15 seconds with their accuracy, errors and blunders. Games stored before the bucket existed are not samples, and `no timed moves yet` is an honest empty state. A `copy reviews` button beside it copies only the reviewed games as CSV, including the error split, worst move, costliest pattern and both time buckets.
- A **Worst games** card in Stats lists the reviewed games in the filter by error count, then lowest accuracy, then newest; each row names the opening, result, accuracy, errors and saved pattern, and clicking a known opening filters Stats by it.
- A **Mistakes to review** card in Stats gathers the marked errors of your own moves from every reviewed game in the filter, newest game first and the costliest move first: move, opening, label, better move and centipawns lost (`-150 cp`). A rival blunder is not listed and a game without a stored colour stays out; clicking a known opening filters Stats by it like the Worst games rows, and an empty archive says `no marked mistakes yet`.
- A **Time trouble** row in the Game review card reads the last game's stored clock buckets: `35% under 30 s · 1 err` (bad on a blunder, warn on an error, good when clean), `none under 30 s`, or `no clock` / `no timed moves` instead of an invented score.
- The Moves card has a **copy annotated PGN** button: the game as PGN with `{ 80 cp · mistake }` comments on every graded move and the standard `?!` / `?` / `??` NAG numbers on inaccuracies, mistakes and blunders, plus `[Annotator "Chess Wraith"]` and `[Accuracy "<value>"]` when the finished game was measured. The plain `copy PGN` button keeps its old move text and headers. **export PGN** saves the same annotated game as a `.pgn` file (`chess-wraith-<version>-<stamp>.pgn`) in a folder you pick once (use `%LOCALAPPDATA%\chess-wraith\pgn`); the folder is remembered and later exports are silent. It never writes to the browser Downloads folder: with no folder picker the PGN goes to the clipboard and local storage. The folder is optional; automatic saves already live in the browser PGN archive.
- A **Drill queue** card in Stats turns the Study plan's real leaks into a spaced review list stored per account. Each drill shows `due now` or `in Nd` and its box; `done` advances 1, 3, 7, 14 and 30 days, `again` resets it to today, and an opening drill filters Stats when clicked.
- A **Next study** filter and **Check my setup** rows. Flat skin, readable at 360 px, with four tabs on one row.

## What it does not do

- It does not handle passwords or bypass chess.com rules.
- It does not upload positions, games or telemetry. The engine and the board reader run locally. It reads public Chess.com data (your rating, your public game archive and the rival's public games) through the documented public API, one request at a time.
- It does not promise a rating, a win or undetected play.

Read [docs/LIMITS.md](docs/LIMITS.md) for the engine limits and the ban risk in plain words.

Using automation on chess.com can get the account banned. Use an account you are willing to lose.
Remove the script in Tampermonkey; site settings stay in local storage until you clear site data. MIT license.
