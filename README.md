# CHESS WRAITH

CHESS WRAITH is a Tampermonkey userscript that reads the chess.com board and runs Stockfish in the browser tab.
It shows the evaluation, the best move and the candidate lines, and it can play with human timing.

[![version](https://img.shields.io/badge/version-1.101.96-5CF2A0?style=flat-square)](https://github.com/ezurinho/chess-wraith/releases/tag/v1.101.96) · [Changelog](CHANGELOG.md)

<!-- release:start -->
## Current release

**[1.101.96](https://github.com/ezurinho/chess-wraith/releases/tag/v1.101.96) · 2026-12-15**

- The Moves card shows accuracy for both sides: every measured move is priced with the lichess win% curve (eval before, eval after, drop mapped to 0-100) and averaged; a game with no measured pair shows a dash. The opponent's loss list and both accuracy lists reset with each new game.
- A plain line under the verdict says what the best arrow does in words: `advances the pawn to e4`, `develops the knight to f3`, `takes the bishop on b5`, `castles kingside`, `checkmate`, `promotes a pawn to a queen`, `forces mate in N`. It reads the same FEN and UCI the arrow uses and never explains a stale position.
- Reply arrow switch in Tune: the opponent's best answer (thinner, red) has its own toggle, saved like the other settings; off draws only our move.
- Live opening name: a small offline book matches the played SAN line and shows `Ruy Lopez · book` or `no longer in book` in the Session card; unknown lines say `unknown · out of book`.
- Browser fixtures, docs and renders refreshed; unit suite adds accuracy, move line, opening book and panel checks.

[Full changelog](CHANGELOG.md)
<!-- release:end -->

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/) or Violentmonkey.
2. Open [chess-wraith.user.js](https://github.com/ezurinho/chess-wraith/releases/latest/download/chess-wraith.user.js) and confirm the install.
3. Open a game, bot match or analysis board on `https://www.chess.com`. The panel appears in the top-right with AUTO on.

The release carries `chess-wraith.user.js`, `chess-wraith.meta.js`, `update.json` and `SHA256SUMS.txt`. Check the files against `SHA256SUMS.txt` before you install them, and follow [docs/VERIFY.md](docs/VERIFY.md) to check the panel on your screen.

## Use

- Four word tabs: Live, Tune, Info and Stats. AUTO plays the suggested move with the timing saved from your games; Stop pauses the tab and AFK keeps playing.
- Seven skins in Tune (carbon dark by default, plus RGB with a live hue): `Alt+Shift+T` cycles them and `Alt+1..7` picks one by its place in the row. The Board card also has the reply arrow switch: off draws only your move.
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
- The **Moves** card grades every move of the current game, newest first: SAN, centipawns and a lowercase quality chip, with accuracy for both sides from the lichess win% curve. Unpriced moves in a decided position say `unrated`; a new game starts empty.
- A plain line under the verdict says what the best arrow does in words (capture, castle, check, mate, promotion, development).
- The Session card names the live opening from a small offline book and marks whether the line is still book or out of book.
- Openings ordered by loss per move, with win, draw and loss counts. One button switches to score.
- White and Black records, a rating path, a pace line to the next 25 points, and Spread, Length and Blocks cards.
- A **Next study** filter and **Check my setup** rows. Flat skin, readable at 360 px, with four tabs on one row.

## What it does not do

- It does not handle passwords or bypass chess.com rules.
- It does not upload positions, games or telemetry. The engine and the board reader run locally.
- It does not promise a rating, a win or undetected play.

Using automation on chess.com can get the account banned. Use an account you are willing to lose.
Remove the script in Tampermonkey; site settings stay in local storage until you clear site data. MIT license.
