# CHESS WRAITH

CHESS WRAITH is a Tampermonkey userscript for chess.com players who want a local Stockfish panel and, when they choose, moves played with human timing.

[![version](https://img.shields.io/badge/version-1.101.47-5CF2A0?style=flat-square)](https://github.com/ezurinho/chess-wraith/releases/tag/v1.101.47) · [Changelog](CHANGELOG.md)

<!-- release:start -->
## Current release

**[1.101.47](https://github.com/ezurinho/chess-wraith/releases/tag/v1.101.47) · 2026-12-09**

- Say one move in the copied report
- Show zero games in a fresh session
- Update the test counts for the extra launcher check
- Build the launcher copy instead of committing it
- Commit the launcher copy the build check reads
- Refresh the launcher's userscript copy on build
- test: check the README contract against the panel and releases

[Full changelog](CHANGELOG.md)
<!-- release:end -->

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/) or Violentmonkey.
2. Open [chess-wraith.user.js](https://github.com/ezurinho/chess-wraith/releases/latest/download/chess-wraith.user.js) and confirm the install.
3. Open a game, bot match or analysis board on `https://www.chess.com`. The panel appears in the top-right corner with AUTO on.

The optional `CHESS-WRAITH-Launcher.exe` writes the current userscript to `%LOCALAPPDATA%\Chess Wraith`, opens the install page and then opens chess.com. Tampermonkey is still required. The release also carries `chess-wraith.meta.js`, `update.json` and `SHA256SUMS.txt`; verify them before running anything. The launcher is unsigned, so SmartScreen may warn.

The first run downloads the engine once and the browser caches the engine file. The panel still needs chess.com while the tab is open; only the update check needs its manifest endpoint.

## Run from source

```bash
npm ci
npm run build
npm run check
```

`npm run build` writes `chess-wraith.user.js`. `npm run check` runs the English and release checks, the unit tests and the syntax checks. It does not open a browser. `npm run test:browser` is the browser harness and needs a local Chrome or Chromium.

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
