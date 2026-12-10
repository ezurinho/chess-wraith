# CHESS WRAITH

CHESS WRAITH is a Tampermonkey userscript for chess.com players who want a local Stockfish panel and, when they choose, moves played with human timing.

[![version](https://img.shields.io/badge/version-1.101.51-5CF2A0?style=flat-square)](https://github.com/ezurinho/chess-wraith/releases/tag/v1.101.51) · [Changelog](CHANGELOG.md)

<!-- release:start -->
## Current release

**[1.101.51](https://github.com/ezurinho/chess-wraith/releases/tag/v1.101.51) · 2026-12-09**

- Keep the delay range valid when one bound moves
- Translate the remaining Spanish comments
- Match the screenshot sample to the board
- Refresh the panel screenshots for the flat UI
- Flatten the panel and keep the chosen corner through a resize
- Drop the test-count check for the removed agent file
- Wait for the detached launcher report
- Create the status folder before the launcher runs
- Name the repository in the source-free lookup
- Run the release check without a checkout
- Count completed games, not the current game number
- Run the published launcher in an empty folder
- Say no limit when the session has no time cap
- Check the README against the launcher help

[Full changelog](CHANGELOG.md)
<!-- release:end -->

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/) or Violentmonkey.
2. Open [chess-wraith.user.js](https://github.com/ezurinho/chess-wraith/releases/latest/download/chess-wraith.user.js) and confirm the install.
3. Open a game, bot match or analysis board on `https://www.chess.com`. The panel appears in the top-right corner with AUTO on.

The optional `CHESS-WRAITH-Launcher.exe` writes the current userscript to `%LOCALAPPDATA%\Chess Wraith`, then asks before it opens the install page and chess.com. Tampermonkey is still required. The release also carries `chess-wraith.meta.js`, `update.json` and `SHA256SUMS.txt`; verify them before running anything. The launcher is unsigned, so SmartScreen may warn.

The first run downloads the engine once and the browser caches the engine file. The panel still needs chess.com while the tab is open; only the update check needs its manifest endpoint.

## Launcher options

`CHESS-WRAITH-Launcher.exe --help` prints the options. `--no-open` writes the userscript without a dialog or a browser. `--status-file <path>` writes a JSON report with the launcher version and result, and creates the folder if it does not exist.

## Run from source

```bash
npm ci
npm run build
npm run check
```

`npm run build` writes `chess-wraith.user.js`. `npm run check` runs the English and release checks, the unit tests, the syntax checks and the browser harness. The browser part needs a local Chrome or Chromium; without one it stops with "No Chrome found" and the gate fails. `npm run test:browser` runs only that part.

## Remove it

Remove the userscript in Tampermonkey, then delete `%LOCALAPPDATA%\Chess Wraith` if you used the launcher. Userscript settings stay in the site's local storage; clear site data for the site if you want those gone too.

## What it does

- Reads the board, move list, clocks and ratings from the page chess.com already rendered, then runs Stockfish in the tab and shows the evaluation, best move and candidate lines.
- Can play the suggested move with a delay and input path measured from the account's own games. AUTO and AFK are separate controls; Stop pauses the tab.
- Keeps settings, rating anchor and game history per signed-in account.

## What it does not do

- It does not handle passwords or bypass chess.com's rules.
- It does not upload positions, games or telemetry. The engine and board reader run locally.
- It does not guarantee a rating, a win or undetected play.

Using automation on chess.com can get the account banned. Use an account you are willing to lose.
