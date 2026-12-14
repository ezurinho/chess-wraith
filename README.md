# CHESS WRAITH

CHESS WRAITH is a Tampermonkey userscript for chess.com players who want a local Stockfish panel and, when they choose, moves played with human timing.

[![version](https://img.shields.io/badge/version-1.101.77-5CF2A0?style=flat-square)](https://github.com/ezurinho/chess-wraith/releases/tag/v1.101.77) · [Changelog](CHANGELOG.md)

<!-- release:start -->
## Current release

**[1.101.77](https://github.com/ezurinho/chess-wraith/releases/tag/v1.101.77) · 2026-12-13**

- Add a read-only setup check in the Info view. It shows the build, board, account, missing data and last error.
- Add the best local hour in Stats, with its score and sample size.

[Full changelog](CHANGELOG.md)
<!-- release:end -->

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/) or Violentmonkey.
2. Open [chess-wraith.user.js](https://github.com/ezurinho/chess-wraith/releases/latest/download/chess-wraith.user.js) and confirm the install.
3. Open a game, bot match or analysis board on `https://www.chess.com`. The panel appears in the top-right corner with AUTO on.

To check the install on your own screen, follow [docs/VERIFY.md](docs/VERIFY.md). It lists the version, board and account lines the panel must show.

The release carries `chess-wraith.user.js`, `chess-wraith.meta.js`, `update.json` and `SHA256SUMS.txt`. There is no `.exe` to install: Tampermonkey updates the script from the meta file. Verify the files with `SHA256SUMS.txt` before you install them.

The first run downloads the engine once and the browser caches the engine file. The panel still needs chess.com while the tab is open; only the update check needs its manifest endpoint. The always-visible `updates` control checks the manifest, shows the first line of the release notes, and opens the latest download when a newer version exists.

## Run from source

```bash
npm ci
npm run build
npm run check
```

`npm run build` writes `chess-wraith.user.js`. `npm run check` runs the English and release checks, the unit tests, the syntax checks and the browser harness. The browser part needs a local Chrome or Chromium; without one it stops with "No Chrome found" and the gate fails. `npm run test:browser` runs only that part.

## Remove it

Remove the userscript in Tampermonkey. Userscript settings stay in the site's local storage; clear site data for the site if you want those gone too.

## What it does

- Reads the board, move list, clocks and ratings from the page chess.com already rendered, then runs Stockfish in the tab and shows the evaluation, best move and candidate lines.
- Can play the suggested move with a delay and input path measured from the account's own games. AUTO and AFK are separate controls; Stop pauses the tab.
- Labels your last move from the centipawns it lost: clean, good, inaccuracy, mistake or blunder.
- Orders the openings you play by loss per move. The worst leak comes first, so the next study session has a target.
- Shows the win, draw and loss record for each opening. One button switches the same table to score, best first.
- Shows the record and score for White and Black, so a side that leaks games is easy to see.
- Keeps settings, rating anchor and game history per signed-in account.

## What it does not do

- It does not handle passwords or bypass chess.com's rules.
- It does not upload positions, games or telemetry. The engine and board reader run locally.
- It does not guarantee a rating, a win or undetected play.

Using automation on chess.com can get the account banned. Use an account you are willing to lose.

Releases before round 47 were published by GitHub Actions. From round 47, ezurinho publishes each release.
