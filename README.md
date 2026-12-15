# CHESS WRAITH

CHESS WRAITH is a Tampermonkey userscript that reads the chess.com board and runs Stockfish in the browser tab.
It shows the evaluation, the best move and the candidate lines, and it can play with human timing.

[![version](https://img.shields.io/badge/version-1.101.90-5CF2A0?style=flat-square)](https://github.com/ezurinho/chess-wraith/releases/tag/v1.101.90) · [Changelog](CHANGELOG.md)

<!-- release:start -->
## Current release

**[1.101.90](https://github.com/ezurinho/chess-wraith/releases/tag/v1.101.90) · 2026-12-15**

- Play the best move in a decided position: the chooser no longer spends its human slack when the score is clear, and the engine searches deeper (18 plies, 1.2 s).
- Add the winning-chances graph to Live: one point per scored position, an animated dot and reduce-motion support.
- Wider panel and larger type: 400 px, 13 px base, roomier cards and rows.
- Add tools/winrate.js: the chooser's model winrate went from 3.8% to 56.8% with the conversion rule.

[Full changelog](CHANGELOG.md)
<!-- release:end -->

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/) or Violentmonkey.
2. Open [chess-wraith.user.js](https://github.com/ezurinho/chess-wraith/releases/latest/download/chess-wraith.user.js) and confirm the install.
3. Open a game, bot match or analysis board on `https://www.chess.com`. The panel appears in the top-right with AUTO on.

The release carries `chess-wraith.user.js`, `chess-wraith.meta.js`, `update.json` and `SHA256SUMS.txt`. Check the files against `SHA256SUMS.txt` before you install them, and follow [docs/VERIFY.md](docs/VERIFY.md) to check the panel on your screen.

## Use

- Four word tabs: Live, Tune, Info and Stats. AUTO plays the suggested move with the timing saved from your games; Stop pauses the tab and AFK keeps playing.
- The Updates card checks the release and offers the install link for a newer tag. Settings and history stay per account.

## Run from source

```bash
npm ci
npm run build
npm run check
```

`npm run build` writes `chess-wraith.user.js`. `npm run check` runs the English gate, the build check, lint, the unit tests, the README check, the browser harness and the release check. The browser harness needs a local Chrome or Chromium.

## Features

- Local Stockfish: evaluation, best move and candidate lines from the page the browser already shows.
- Flat **Position** strip: the better side, the score and one short sentence. A missing score is a waiting state, not `0.00`.
- Live **winning chances** graph: one point per scored position, an animated dot and reduce-motion support.
- A decided position plays the best move: the human slack is spent only while the game is open. `tools/winrate.js` measures the chooser (3.8% to 56.8% wins in the model).
- Your last move is labelled by the centipawns it lost: clean, good, inaccuracy, mistake or blunder.
- Openings ordered by loss per move, with win, draw and loss counts. One button switches to score.
- White and Black records, a rating path, a pace line to the next 25 points, and Spread, Length and Blocks cards.
- A **Next study** filter and **Check my setup** rows. Flat skin, readable at 360 px, with four tabs on one row.

## What it does not do

- It does not handle passwords or bypass chess.com rules.
- It does not upload positions, games or telemetry. The engine and the board reader run locally.
- It does not promise a rating, a win or undetected play.

Using automation on chess.com can get the account banned. Use an account you are willing to lose.
Remove the script in Tampermonkey; site settings stay in local storage until you clear site data. MIT license.
