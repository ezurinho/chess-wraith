# CHESS WRAITH

CHESS WRAITH is a Tampermonkey userscript for chess.com players who want a local Stockfish panel and, when they choose, moves played with human timing.

[![version](https://img.shields.io/badge/version-1.101.89-5CF2A0?style=flat-square)](https://github.com/ezurinho/chess-wraith/releases/tag/v1.101.89) · [Changelog](CHANGELOG.md)

<!-- release:start -->
## Current release

**[1.101.89](https://github.com/ezurinho/chess-wraith/releases/tag/v1.101.89) · 2026-12-14**

- Write the documentation captures only when asked
- Refresh the test census in the research notes
- Add a visible install action and pinned release notes to the Updates card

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

## Updates

The panel checks the release once on boot and every six hours, plus on focus when the tab has been open long enough, and names the installed and the latest version. The Updates card has **check now**, a release-notes link pinned to the release being offered, and **install vX.Y.Z**, which downloads that release's `chess-wraith.user.js` from GitHub. The card prints `verified` only when the published `update.json` names the same version, file and a 64-hex SHA-256; a mismatch is `unverified`. A failed check shows the cause in the card and keeps retrying on the same timer.

## Remove it

Remove the userscript in Tampermonkey. Userscript settings stay in the site's local storage; clear site data for the site if you want those gone too.

## What it does

- Reads the board, move list, clocks and ratings from the page chess.com already rendered, then runs Stockfish in the tab and shows the evaluation, best move and candidate lines.
- Puts a flat **Position** strip above the Live numbers: the side that stands better, the exact score, one short sentence and a white/black bar. A missing score is a waiting state, not `0.00`; an unavailable engine is `Offline`.
- Uses four word tabs for Live, Tune, Info and Stats and text header controls, so the panel never depends on an icon. **Paper** is the first skin: warm stock, dark ink and one deep green accent.
- Can play the suggested move with a delay and input path measured from the account's own games. AUTO and AFK are separate controls; Stop pauses the tab.
- Labels your last move from the centipawns it lost: clean, good, inaccuracy, mistake or blunder.
- Orders the openings you play by loss per move. The worst leak comes first, so the next study session has a target.
- Shows the win, draw and loss record for each opening. One button switches the same table to score, best first.
- Shows the record and score for White and Black, so a side that leaks games is easy to see.
- Draws a flat rating path for the saved games, with the start, peak and current rating, and skips games that have no rating.
- Adds a rating pace line from the newest rated games and the next 25 point mark. Fewer than three rated games ask for more data instead of guessing.
- Puts the score, the loss per move and the game count on one flat strip before the charts. The score counts a draw as half a point.
- Draws a Spread card with six loss bands, the median and the middle half, so a steady night and a night with two blunders read differently. The card waits for three games.
- Adds a Length card: score in short games (under 20 full moves), middle games (20–39) and long games (40+). It separates an opening leak from an endgame leak.
- Adds a **Blocks** card: four fixed slots of five games, each with its score and a flat bar. The line names the best block and the last block, so a night that fades is visible before the average hides it. A short newest slot keeps its game count. A draw is half a point.
- Puts one **Next study** band at the top of Stats. It names the opening with the highest loss per move that has at least two games, with its score and sample. One click filters the form chart, the rating path and the record to that opening. **clear filter** returns to all games.
- Shows a setup summary above the **Check my setup** rows. The line counts ready, warning and blocked checks, and each row value uses the same green, amber or red state.
- Keeps the panel readable at 360 px: the four word tabs stay on one row, the study action moves to its own full-width row, the Position strip wraps its score under the sentence, and the footer credit stays out of the way.
- Checks the live GitHub release tag and the `update.json` proof. The update pill appears only when the release tag is a higher number than the running build; a release note that quotes an old `@version` cannot trigger it.
- Repaints the side list, the opening table and the day strip only when the saved games change, so the two-second clock tick does no list work.
- Turns each opening row into a filter button: one click narrows the form chart, the record and the rating path to that opening.
- Keeps settings, rating anchor and game history per signed-in account.

## What it does not do

- It does not handle passwords or bypass chess.com's rules.
- It does not upload positions, games or telemetry. The engine and board reader run locally.
- It does not guarantee a rating, a win or undetected play.

Using automation on chess.com can get the account banned. Use an account you are willing to lose.

Releases before round 47 were published by GitHub Actions. From round 47, ezurinho publishes each release.
