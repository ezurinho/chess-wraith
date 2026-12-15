# CHESS WRAITH

CHESS WRAITH is a Tampermonkey userscript that reads the chess.com board and runs Stockfish in the browser tab.
It shows the evaluation, the best move and the candidate lines, and it can play with human timing.

[![version](https://img.shields.io/badge/version-1.101.95-5CF2A0?style=flat-square)](https://github.com/ezurinho/chess-wraith/releases/tag/v1.101.95) · [Changelog](CHANGELOG.md)

<!-- release:start -->
## Current release

**[1.101.95](https://github.com/ezurinho/chess-wraith/releases/tag/v1.101.95) · 2026-12-15**

- Endgame technique: with ten or fewer men on the board the second look runs three plies deeper (not two), accepts a gap up to 90 cp and a score up to +-5, with a 3.2 s budget cap that still stays under 9% of the clock. A capture or check as the best move widens the window to 80 cp. The visible pause still comes from the person's delay.
- A resignation, an abandonment or a timeout dialog now names a verdict and is scored: `opponentx resigned` is a win, `tester abandoned` a loss, `White resigned` works on a finished page without an account. Those games used to stay unscored while the rematch moved on.
- A hidden tab with pause on hidden re-arms its held move at once when the tab becomes visible again, instead of waiting for the two second tick.
- Browser checks cover two full games back to back through the real dialog, resignation/abandon/timeout scoring, a five second clock that caps the pause and skips the second look, a hidden tab holding and resuming a move, and the three-ply endgame look.

[Full changelog](CHANGELOG.md)
<!-- release:end -->

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/) or Violentmonkey.
2. Open [chess-wraith.user.js](https://github.com/ezurinho/chess-wraith/releases/latest/download/chess-wraith.user.js) and confirm the install.
3. Open a game, bot match or analysis board on `https://www.chess.com`. The panel appears in the top-right with AUTO on.

The release carries `chess-wraith.user.js`, `chess-wraith.meta.js`, `update.json` and `SHA256SUMS.txt`. Check the files against `SHA256SUMS.txt` before you install them, and follow [docs/VERIFY.md](docs/VERIFY.md) to check the panel on your screen.

## Use

- Four word tabs: Live, Tune, Info and Stats. AUTO plays the suggested move with the timing saved from your games; Stop pauses the tab and AFK keeps playing.
- Seven skins in Tune (carbon dark by default, plus RGB with a live hue): `Alt+Shift+T` cycles them and `Alt+1..7` picks one by its place in the row.
- The Updates card checks the release and offers the install link for a newer tag. Settings and history stay per account.
- Tilt guard: AUTO stops after `stopAfterLosses` losses in a row (default 3, 0 disables it) and says why; a win or a draw clears the streak. A pressed rematch waits `rematchRetryMs` (default 12 s) before it tries the next button the site offers. Both live in the saved settings.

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
- A decided position plays the best move: the human slack is spent only while the game is open, and from +85 cp the chooser plays the best move. A close position gets a second, deeper search with a longer budget, still inside the person's pause. `tools/winrate.js` measures the chooser (3.8% to 69.8% wins in the model).
- Your last move is labelled by the centipawns it lost: clean, good, inaccuracy, mistake or blunder.
- The **Moves** card grades every move of the current game, newest first: SAN, centipawns and a lowercase quality chip. Unpriced moves in a decided position say `unrated`; a new game starts empty.
- Openings ordered by loss per move, with win, draw and loss counts. One button switches to score.
- White and Black records, a rating path, a pace line to the next 25 points, and Spread, Length and Blocks cards.
- A **Next study** filter and **Check my setup** rows. Flat skin, readable at 360 px, with four tabs on one row.

## What it does not do

- It does not handle passwords or bypass chess.com rules.
- It does not upload positions, games or telemetry. The engine and the board reader run locally.
- It does not promise a rating, a win or undetected play.

Using automation on chess.com can get the account banned. Use an account you are willing to lose.
Remove the script in Tampermonkey; site settings stay in local storage until you clear site data. MIT license.
