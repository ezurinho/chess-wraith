# Verify CHESS WRAITH

1. Install the latest release and open `https://www.chess.com/play/online`.
2. Open the panel. It must open in **Carbon** (dark): a dark green-black surface, one green accent, a state pill in the header (`playing`, `thinking`, `paused` or `offline`) and the four view controls **Live**, **Tune**, **Info** and **Stats** in a segmented rail with a thumb that slides to the active tab. No view is a symbol alone.
3. The header controls must say **Stop**, **Min** and **Hide**. The version beside the engine must read the version you installed.
4. Open Info, then **Check my setup**.
5. The first line must show the version you installed.
6. **Browser** must say `Connected` and a move count above zero.
7. **Account** must show your name. If it says `Not signed in`, sign in on Chess.com.
8. **Data needed** must say `Nothing.` If it asks for a board, open a game. If it reports the engine offline, reload the tab.
9. **Last error** must say `None recorded`. Any other text is the error you should send. The ten rows must stay the same.
10. Open Live. The **Position** card must show the leading side, the exact score, a white-on-black evaluation bar with `white` / `black` ends and one sentence. With no score it must say `Open a game to read the position.` or `Reading`; it must not show `0.00`. With `+1.20` it must name White and `clearly better`. A mate must name the side and the count. If the engine is offline, the card must say `Offline`. The explain line under the sentence hides when it would repeat the same words.
11. The **Eval** number must match the score in the card. A missing score is `–`, not zero. A new score bumps the number for a moment.
12. Open Stats. **Rating path** must show a line, the start, the peak and the current rating from the games you saved. A game with no rating is skipped; it never becomes a zero.
13. The **Length** card must show three bars: under 20, 20–39 and 40+ full moves. Each bar shows the score in that band, and the line above names the best band and its score. A game with no move count is not a bar. Hover a bar to see its game count.
14. The **Next study** band must name the opening with the highest loss per move that has at least two games. Press **Study this**: the Opening select shows that opening, the form chart and rating path keep only those games, and a **Filtered to** line appears. Press **clear filter** to return to all games. With no such opening, the band asks for two games and the button stays disabled.
15. The **Pace** line must show a change per game after three rated games. The note must name the last sample count and the next 25 point mark. With fewer than three rated games, it must ask for three instead of guessing.
16. The **Stats summary** must show the score, the loss per move and the game count. The score counts a draw as half a point.
17. The **Spread** card must show six bars, one for each loss band. The line above the bars must show the median and the middle half, for example `median 60 · half 30–80`. With fewer than three games, the line must ask for three. A bar must never show a game that has no loss per move.
18. Click an **Opening** row. The Opening select must show that opening, the form chart must keep only those games, and the row must keep a visible current state. Choose **all** in the Opening select to clear the filter.
19. Press **Check my setup**. The summary line must count the ready and warning rows, and each value must use its state color. The ten rows must stay the same. `node --test tests/unit/doctor.test.js` covers this read-only check. The ninth row, **Sessions**, shows the session count and the last score.

## Sessions (1.101.87)

1. Open Stats with saved games from more than one sitting.
2. Find **Sessions**. It has six bars, the line `last N% · M games` and the session count.
3. Two games less than 30 minutes apart share one bar. A longer pause starts a new bar.
4. A draw is half a point. A game with no result or no saved time is not a game.
5. With fewer than six sessions the bars fill from the right; an empty slot shows a dash.
6. `node --test tests/unit/session-report.test.js` covers the gap, the draw, the last six bars, the empty archive and the doctor row.
20. Set the browser width to 360 px. The state pill hides, the chips stay on one row, Simple mode shows one full-width Live tab, the verdict must not overlap the Eval hero, and no card may scroll sideways. The check `the panel and the verdict hold 360 px without overlap` writes `docs/screenshots/panel-360x800.png` and `docs/screenshots/stats-360x800.png` from a real Chromium viewport.

## Blocks (1.101.86)

1. Open Stats with at least ten saved games.
2. Find **Blocks**. It has four fixed slots and the line `best N% · last N%`.
3. Each slot shows its score and a bar. A full slot holds five games; a short oldest slot keeps its smaller game count and a muted bar.
4. A draw is half a point. A missing result is not a game and does not enter a slot.
5. With fewer than five games the card keeps four slots and says `five games fill a block`.
6. The card reads the same filter as the summary, the Spread and the Length cards. Press a filter and the blocks follow it.
7. `node --test tests/unit/session-blocks.test.js` covers the fade, the draw, the short tail, the empty archive and the newest-game position.

The only step with your real account is to open one online game and make one move. The panel must show White or Black to move after that move.

## Not tested in this round

No real Chess.com game, account or live board was used. The browser harness serves a Chess.com-shaped fixture and the script reads it. The update flow runs against a fake network in `tests/unit/update-flow.test.js`: release API, raw tag files, CDN tag files and the release asset. It does not install a new script; Tampermonkey does that from `@updateURL` / `@downloadURL`. The 360 px check uses a real Chromium viewport. A real engine download and a real game stay manual checks.

## Open from round 54

- The 1320 rating rung still has no live measurement. The engine download and a real opponent stay manual.
- The new Position strip has unit coverage for level, pawn, mate, unknown and empty scores. Its offline and reading states are checked in the markup and the browser harness, not against a real engine failure.

## Speed check

1. Open the Stats view with 20 saved games.
2. Leave the panel open for ten seconds. The clock still ticks.
3. The side list, the opening rows and the day strip must keep their scroll position and their focus. The panel repaints only a section whose data changed.
4. The **Next study** band must keep its target on a clock tick. It regroups the openings only when the saved archive changes.
5. The word tabs remove the old icon rail and its seven SVGs. The Position strip is one parse and four text writes; it adds no timer and no storage read.
6. `node tests/unit/panel-dom-fixture.test.js` must pass. It renders the same archive twice and checks that the nodes stay the same.

## Update proof

1. Install the latest release and open Info. Wait four seconds.
2. **Latest** must read the newest release tag, **Manifest** must say `verified`, and the header pill must show that tag only after the downloaded file passes the size, SHA-256, GitHub digest and `@version` checks.
3. Press **check now**. The state must show `checking…` with a small spinner, then the same answer. **Checked** must say `just now`.
4. A failed check must show `failed · ...` in red. A bad hash, a bad digest, a missing tag manifest or a failed download must show `verify failed · ...` in red and hide the pill and the install link.
5. A release note that quotes `// @version 1.101.84` must not win over the release tag. `node --test tests/unit/update.test.js` covers that case, an older tag, an equal tag and bad JSON.
6. `node --test tests/unit/update-flow.test.js` runs the whole check against a fake network: a good release, a tampered file, a wrong GitHub digest, a manifest ahead of the release, a rate-limited API, a missing tag manifest, a failed download and the cache restore. No real GitHub request is made.
7. The live check uses the GitHub release API for the tag and digest, the tag `update.json` for the manifest, and the tag userscript for the bytes. Raw GitHub at the tag is first, jsDelivr at the tag is second, and the release asset is last. The test does not install a new script; Tampermonkey does that from `@updateURL` / `@downloadURL`.

If the panel does not appear, check that Tampermonkey allows scripts on `chess.com`. If the version is old, open the Info card and press **check now**.

## Level check (1.101.88)

1. Open Stats with saved games that have a rating and at least five assessed moves.
2. Find **Level check**. It has five bars, one for each band from -100 or less to +100 or more.
3. The headline reads `median +N · M games`, and the small line names how many games are above and below the account rating.
4. A game without a rating or five assessed moves is not a bar. An empty archive says `no rated games` and keeps five empty slots.
5. The card follows the same Opening filter as the other Stats cards.
6. At 360 px the card stays inside the panel and the five bars do not scroll sideways. The Chromium check writes `docs/screenshots/stats-360x800.png` with this card in view.
7. `node --test tests/unit/level-report.test.js` covers the band edges, an even sample, a missing delta, the empty archive and the doctor row.
8. **Check my setup** has a **Level check** row with the same median and count.

## Accuracy, move line and book (1.101.96)

1. Open a game on Live. Under the **Position** strip, the new line reads what the best arrow does: `develops the knight to f3`, `takes the pawn on e5`, `castles kingside`, `checkmate`.
2. The **Moves** card shows `accuracy · you` and `accuracy · rival`. Before five measured moves the value is `–`; after a real move it shows a percentage from the lichess win% curve.
3. Tune → Board has two switches: **Board arrows** and **Reply arrow**. Turn Reply arrow off: the red reply arrow disappears and the next load keeps it off.
4. The **Session** card row **Opening** shows the line name and `book` while the game follows the small book, then `out of book` once it leaves it. An unknown first move reads `unknown · out of book`.
5. `node --test tests/unit/accuracy.test.js tests/unit/panel-round59.test.js` covers the helpers and panel; `npm run test:browser` runs the round 59 check in headless Chrome (44 checks total).
6. Not checked on the live chess.com site: only the local fixture page; puzzle/daily hint-only mode is not in this release.

## Game review and costliest pattern (1.103.0)

1. Finish a game with graded moves. Info → **Game review** shows `errors · inacc/mistake/blunder`, accuracy, the costliest pattern and the worst move (for example `3 · 1/1/1`, `67.3%`, `middle game · 320 cp`, `11. Qh5 · 220 cp`).
2. The pattern is the largest centipawn loss among opening/middle/endgame, the piece moved and time pressure (clock at 30 s or less). A clean game says `no costly pattern`; a game without a graded move says `–`.
3. The flat strip under the card shows one bar per reviewed game (last eight), oldest to newest. Bars for three or more errors are red; zero-error games are a short dim bar.
4. Stats → Form → **Costly pattern** sums the saved top pattern of each reviewed game in the current filter (for example `middle game · 2 games · 430 cp`).
5. Reload the page: the review card, the strip and the Form row come back from the saved game report and history.
6. `node --test tests/unit/game-review.test.js` covers phases, pieces, counts, accuracy, time pressure, clean games, storage round-trip and the panel; `npm run test:browser` checks the real result dialog writes the review and paints the card.
7. Not checked on a live chess.com game: the flow is verified with the local fixture page and synthetic graded moves; real-game accuracy and winrate are not claimed.

## Study plan and Clean games (1.109.0)

1. Finish at least two reviewed games in one opening. Stats → **Study plan** shows up to three rows (for example `review e4`, `drill middle game`, `steady the middle game`), each with the numbers that caused it. A fresh account says `no reviewed games yet` and `finish a reviewed game to build a plan`.
2. Click an opening row in Study plan: the Opening filter switches to it, the cards repaint for that subset, and **clear filter** returns to all games.
3. Stats → **Clean games** shows current and best blunder-free streak, the newest clean game (opening, result, accuracy) and up to three best reviewed games. A game with `review: null` stays out of the streak and the rows.
4. Press **copy json** in the Openings card: the footer reads `stats json copied (N)`, and the copied text parses as JSON with `schema: chess-wraith-stats`, the active filter and the same study plan.
5. `node --test tests/unit/study-best.test.js` covers the helpers; `npm run test:browser` runs round 71 with the panel checks at 1920, 1440 and 390 px.
6. Not checked on a live chess.com game: only the local fixture page.

## Time controls and Records (1.110.0)

1. Finish games in more than one time control. Stats → **Time controls** shows one row per class (`Bullet`, `Blitz`, `Rapid`, `Daily`) with `score% · Ng`, for example `50% · 2g`, and the header names the best class and its score (`best rapid · 100%`). A class with no saved game shows `–`, and games saved before the clock class existed (or with junk) stay out instead of being guessed.
2. Hover a class row: the title shows wins, draws, losses, score, accuracy and ACPL over the games that carry them. The best class leads by score, then by sample size, with ties in bullet, blitz, rapid, daily order.
3. Stats → **Records** shows the longest win streak, longest unbeaten streak (draws count as unbeaten), cleanest ACPL game (with opening), best reviewed accuracy and the local day with the most wins (`2W · MM-DD`). Missing ACPL, accuracy or timestamp rows are skipped, never zero; a fresh account shows `no games yet`.
4. Change the Side or Opening filter: both cards repaint from the filtered games only. The CSV copy gains a `time_class` column at the end, and `copy json` carries `time_controls` and `records` for the same filtered archive.
5. `node --test tests/unit/time-records.test.js` covers the class validation, grouping, tie rules, streaks, missing values and CSV/JSON; `npm run test:browser` drives round 73 in headless Chrome at 1920, 1440 and 390 px (55 checks total).
6. Not checked on a live chess.com game: the flow uses the local fixture page and recorded games; the clock class must be saved with each new game report.

## Drill queue (1.111.0)

1. Finish at least two reviewed games in one opening. Stats -> **Drill queue** shows the same real leaks as the Study plan (for example `review e4`, `drill middle game`, `steady the middle game`, `protect the clock under 30 s`), each with `due now`, `box 0/5`, `done` and `again`.
2. Press **done** on a drill: the header count moves one card from due to scheduled, the row says `in 1d · box 1/5`, and the same action saves under the signed-in account. Reload the page: the scheduled row stays scheduled.
3. Press **again** on that row: it returns to `due now` and `box 0/5`, and the lapse count grows. Reload the page: the reset stays.
4. Press the title of an opening drill: Stats filters to that opening, the row gets the current state, and **clear filter** returns to all games.
5. With fewer than two reviewed games or no repeated leak, the card says `no drills yet` instead of inventing a drill. `copy json` keeps the existing Study plan and filters.
6. `node --test tests/unit/drill-queue.test.js` covers the queue, intervals, reset, storage cleanup and panel clicks; `npm run test:browser` runs round 74 in headless Chrome at 1920, 1440 and 390 px (56 checks total).
7. Not checked on a live Chess.com game: the browser harness uses the local fixture page with synthetic graded moves.

## Candidate arrows, tactic words and move confidence (1.142.0)

1. Open a game on Live with the engine running. The board shows the best move in green, the reply in red, and the second and third lines thinner in blue and gold. Each of the three arrows has a small score pill (`+1.4`, `+0.2`, `+M3`); the reply arrow has none.
2. Tune -> Board has two new switches, **Candidate arrows** and **Arrow scores**, both on by default. Turn Candidate arrows off: only the green arrow and the red reply stay, with the best score pill. Turn Arrow scores off: the arrows stay and every pill disappears. Reload the page: both choices come back.
3. Under the verdict, the move line names the tactic when it can prove one: `forks the king and the rook`, `pins the knight to the king`, `saves the knight`, `defends the bishop on c4`, `wins the knight on h3`. A quiet move still reads `develops the knight to f3`.
4. Under the engine lines, the confidence line reads `clear · +1.4 over the second line`, `small edge · +0.5 over the second line`, `close call · +0.1 over the second line`, `forced mate in 3` or `clear · avoids mate`. With fewer than two lines it reads `confidence · waiting for a second line`. Simple and Advanced both show it.
5. `node --test tests/unit/round142.test.js` covers the pills, the candidate arrows, the switches, the tactic words and the confidence bands; `npm run test:browser` runs the round 142 check in headless Chrome (65 checks total) and writes `docs/renders/arrows-1440x900.png` and `docs/renders/arrows-1920x1080.png`.
6. Not checked on a live chess.com game: only the local fixture page; the fixture board is rewritten to the fork position for the check.

## Move badge, chances line and book pacing (1.143.0)

1. Open a game on Live with the engine running. When the last move was bad, a small badge sits in the top-left corner of its square: `?!` in gold for an inaccuracy, `?` in orange for a mistake, `??` in red for a blunder. Your own move takes the loss from the move log; the rival's takes the measured loss for this position. A clean or good move gets no badge.
2. Tune -> Board has a new switch, **Move badge**, on by default. Turn it off: the badge disappears and the arrows stay. Turn it back on: the badge comes back. Reload the page: the choice comes back.
3. Under the confidence line the Lines card shows the chances line from the engine WDL table, from white's side: `chances · white 62% · draw 28% · black 10%`. A line without a WDL table reads `chances · no wdl from this engine`; before the first analysis it reads `chances · waiting for the engine`. Simple and Advanced both show it.
4. AUTO plays a book move a little faster (×0.82) and a recapture faster still (×0.72), and slows down on the first move out of the book (×1.12). The flags come from `movePacing` in `src/60-analysis.js` and are passed by `scheduleAutoMove` in `src/94-auto.js`.
5. `node --test tests/unit/round143.test.js` covers the badge map, the badge box, the pacing flags, the delay multipliers, the boot defaults, the saved switch, the chances line and the source/bundle/CSS pieces; `npm run test:browser` runs the round 143 check in headless Chrome (66 checks total) and writes `docs/renders/badge-1440x900.png` and `docs/renders/badge-1920x1080.png`.
6. Not checked on a live chess.com game: only the local fixture page; the fixture board is rewritten to the position after 1.e4 e5 2.Nf3 Nc6 for the check.

## Why the move was bad, threat arrow and book moves (1.144.0)

1. Finish a game with at least one flagged move. Info -> **Game review** lists the marked errors; each flagged row with a clear reason gets a short plain line under it, like `leaves the knight on f6 hanging`, `allows mate in 1`, `misses winning the knight on h3`, `misses the fork on d6`, `misses the pin on b5`, `misses mate in 3` or `misses the promotion`. A move with no clear reason gets no line.
2. Stats -> **Mistakes to review** shows the same reason at the end of the hint for each row when the review stored one (`leaves the knight on f6 hanging`). A review saved before this version has no reason and still lists the move.
3. On Live, when the Threats card finds a loose piece with a clear attacker, a dashed red arrow points from the attacker to that piece on the board. It stays when the arrows are off. Tune -> Board -> **Threat marks** turns the rings and the arrow on and off together.
4. The Live **Session** card has a **Book** row under Opening: `e4, d4, Nf3, c4` at the start, the next book moves in the line (`a6, Nf6, d6, Nd4` after 1.e4 e5 2.Nf3 Nc6 3.Bb5), `out of book` past the book, `end of book` at a leaf and `–` when there is no move list.
5. `node --test tests/unit/round144.test.js` covers `mistakeWhy`, `openingBookNext`, `threatCapture`, the overlay threat arrow and its signature, the review storage and the panel; `npm run test:browser` runs the round 144 check in headless Chrome (67 checks total) and writes `docs/renders/threat-1440x900.png`, `docs/renders/book-1440x900.png` and `docs/renders/why-1440x900.png`.
6. Not checked on a live chess.com game: only the local fixture page; the fixture board is rewritten to the trap position and the Ruy Lopez position for the check.

## Retry puzzles from your own mistakes (1.145.0)

1. Finish a reviewed game with at least one flagged move. Stats -> **Retry** shows `N due · M scheduled` and `puzzles from your games`. The card picks the most costly due puzzle and shows the prompt (`find a better move · 3… · blunder · -200 cp`), a small 8x8 board with the position before the move, the message `click a piece, then its target square` and the `show answer` / `next` buttons.
2. Click a piece: it gets an outline and its legal target squares get a dot. Click a wrong target: the message reads `not the best · try again (1 wrong)` and the answer stays hidden. Click the right target: the prompt reads `right! Ke7 is the best move · you played Kd7`, the message reads `solved · misses the pin on b5`, the best move squares turn green, the played move square turns red, the count moves to `1 due · 1 scheduled`, and the puzzle is saved one day out under `chess-wraith-settings-v1:retry:<account>`.
3. Press **next**: the other puzzle shows. Press **show answer**: the prompt reads `best e4 · you played e3`, the message reads `answer shown · leaves the pawn on e3 hanging`, the best move squares are green, the played move square is red, and the puzzle resets to due now with one more lapse.
4. The board follows the side that moved: black at the bottom (h1 first cell) for a black move, white at the bottom (a8 first cell) for a white move. A flagged row from a game played before this version has no position and stays out; with no puzzles the card says `no puzzles yet` and `finish a reviewed game with a flagged move to build retry puzzles`.
5. Info -> **Game review**: a flagged row with a position gets a small `retry` button. Click it: Stats opens on the Retry card with that puzzle selected and the answer hidden.
6. `node --test tests/unit/round145.test.js` covers `reportRetryPuzzles`, `readReview` and `gameReview` fields, `reportRetryQueue` with `drillMark` and storage, `retryBoardCells`, the boot test with empty state, solve, show answer, next and the review retry button, plus source, bundle and CSS checks; `npm run test:browser` runs round 145 in headless Chrome and checks the card, the clicks, the schedule and the renders `docs/renders/retry-1440x900.png` and `docs/renders/retry-1920x1080.png`.
7. Not checked on a live chess.com game: only the local fixture page with two saved reviewed games. A real game must be reviewed with the engine running so the flagged rows carry `fen`, `uci` and `bestUci`.

## Threat check, the last look before every move (1.146.0)

1. Finish a reviewed game with at least one flagged move. Stats -> **Threat check** shows `N due · M scheduled` and `your last look`. The card picks the most costly due position and shows the prompt (`what does the opponent threaten? · 3.`), a small 8x8 board with the position before your flagged move, the message `click the attacker, then its target · or no threat` and the `no threat` / `show answer` / `next` buttons.
2. Click one of your own pieces: the message reads `click the opponent's piece that attacks` and nothing is selected. Click the opponent's attacker piece: it gets an outline and its legal target squares get a dot. Click a legal target that is not the threat: the message reads `not the threat · try again (1 wrong)` and the answer stays hidden. Click the right target: the prompt reads `right! the rook on a8 threatens the rook on a1`, the message reads `solved · the rook on a1 is hanging`, the attacker and target squares turn green, the count moves to `N-1 due · 1 scheduled`, and the position is saved one day out under `chess-wraith-settings-v1:threat:<account>`.
3. On a quiet position press **no threat**: the prompt reads `right! nothing is hanging` and the message reads `solved · nothing is hanging`. On a position with a threat, **no threat** reads `there is a threat · try again (1 wrong)`. On a mate threat, click the mating piece and the mating square: the prompt reads `right! the rook on e8 mates on e1` and the message reads `solved · mate in 1`.
4. Press **next**: the other position shows. Press **show answer**: the prompt reads `the rook on a8 threatens the rook on a1` (or `the rook on e8 mates on e1`, or `nothing is hanging`), the answer squares turn green, and the position resets to due now with one more lapse.
5. The board follows the side to move: black at the bottom (h1 first cell) for a black move, white at the bottom (a8 first cell) for a white move. A position where you are in check stays out; with no positions the card says `no checks yet` and `finish a reviewed game with a flagged move to build threat checks`.
6. `node --test tests/unit/round146.test.js` covers `threatCheck` (mate in one, capture, none, check, bad FEN, no rules engine), `reportThreatPuzzles`, `reportThreatQueue` with `drillMark` and storage, the boot test with empty state, capture, no threat, mate, show answer and next, and the source/bundle checks; `npm run test:browser` runs round 146 in headless Chrome and checks the card, the clicks, the schedule and the renders `docs/renders/threatcheck-1440x900.png` and `docs/renders/threatcheck-1920x1080.png`.
7. Not checked on a live chess.com game: only the local fixture page with saved reviewed games. A real game must be reviewed with the engine running so the flagged rows carry `fen`, `uci` and `bestUci`.

## Mistake themes, what you repeat (1.147.0)

1. Finish at least two reviewed games with flagged moves that carry a plain reason (for example `leaves the rook on a1 hanging` in one game and `leaves the pawn on e3 hanging` in another). Stats -> **Mistake themes**, right under Mistakes to review, shows `N themes` and `N tagged · M errors`. Each row shows the theme label, the game count, the move count and the total centipawns lost, like `leaves a piece hanging  2 games  -270 cp` with `2 moves · click to retry the worst one` under it.
2. Click a theme row with a retry puzzle: the panel scrolls to the Retry card and opens the costliest puzzle of that theme with the answer hidden (`find a better move · 3. · blunder · -150 cp`). A theme whose flagged moves have no stored position (an older review) is plain text and has no click.
3. A reviewed game with a flagged move but no stored reason reads `0 tagged · 1 error` and the card says `no themes yet`. With no reviewed games the card shows `–`, `from your reviews` and `no themes yet`.
4. `node --test tests/unit/round147.test.js` covers `mistakeTheme` (all seven themes, trimming, unknown text, no chess engine), `reportMistakeThemes` (counts, games, loss, puzzle link, sort, the retry cap, empty and junk input), the boot test with the empty state, the rows, the click that opens the Retry card and the singular and untagged cases, plus source, bundle and CSS checks; `npm run test:browser` runs round 147 in headless Chrome and checks the card, the click, the scroll, the 360 px fit and the renders `docs/renders/themes-1440x900.png` and `docs/renders/themes-1920x1080.png`.
5. Not checked on a live chess.com game: only the local fixture page with saved reviewed games. A real game must be reviewed with the engine running so the flagged rows carry `why` (and `fen`, `uci`, `bestUci` for the retry link).

## Blunder check, safe or blunder (1.148.0)

1. Finish a reviewed game with at least one flagged move that carries a position (`fen`, `uci`, `bestUci`). Stats -> **Blunder check**, right under Threat check, shows `N due · M scheduled`, the due count and the prompt `safe or blunder? · 3. e4` (a blunder row asks about the played move; any flagged row with a best move asks about the best move). A read-only 8x8 board marks the move from square to square, flipped for a black move, and the message reads `pick safe or blunder`.
2. Press **safe** or **blunder**: the prompt reads `right! it is safe` or `right! it is a blunder` on a right call, else `it is safe` or `it is a blunder`. The message reads `solved · <reason>`, `wrong · <reason>` or `answer shown · <reason>`. The answer squares turn green for a safe move or red for a blunder, and the count moves to `N-1 due · 1 scheduled`. A right answer saves the question one day out under `chess-wraith-settings-v1:safe:<account>`; a wrong pick or **show answer** resets it to due now with one more lapse.
3. Press **next**: the next question shows. With one question left the **next** button locks after the answer. With no questions the card says `no questions yet` and `finish a reviewed game with a flagged blunder to build safe or blunder checks`.
4. Reload the page: the card comes back with the saved schedule for the account. Stats repaints on the same archive and filter reuse the memoized reports instead of walking the archive again.
5. `node --test tests/unit/round148.test.js` covers `reportSafePuzzles` (both kinds, the half cap, the fill, the tie-breaks, the unknown label, junk and missing positions), `reportSafeQueue` with `drillMark` and storage, the boot test with the empty state, the four answers, next, show answer and the Stats memo, plus source, bundle and CSS checks; `npm run test:browser` runs round 148 in headless Chrome and checks the card, the clicks, the schedule, the 360 px fit and the renders `docs/renders/blundercheck-1440x900.png` and `docs/renders/blundercheck-1920x1080.png`.
6. Not checked on a live chess.com game: only the local fixture page with saved reviewed games. A real game must be reviewed with the engine running so the flagged rows carry `fen`, `uci` and `bestUci`.

## Period report and castling habits (1.149.0)

1. Play at least four games so the archive has two periods. Stats -> **Period report**, right after Form, shows `last 2 vs 2 before` (or `last 10 vs 10 before` with twenty games) and a verdict word: `better` in green, `worse` in red, `even` in grey, or `–` with fewer than two games. Each row shows both values and the change: `75% vs 0% · +75%` for Score, `80% vs 60% · +20%` for Accuracy, `50 cp vs 90 cp · -40 cp` for Loss / move, `0 vs 2 · -2` for Blunders / game and `1 vs 3 · -2` for Errors / game. A row with no sample on either side reads `–`.
2. Finish a reviewed game where you castled (short or long) and one where you did not. Stats -> **Castling**, right after Phases, shows `N reviewed` and `X% castled`, then `Castled` (`2 of 4`), `Score castled` (`75%`), `Score not castled` (`0%`), `Short / long` (`1 / 1`) and `Average move` (`move 6`). A game counts as not castled only after ten of your graded moves; a game with no castling read (an older review) stays out and the card says `reviewed games` and `–` when there is none.
3. The Side and Opening filters apply to both cards: a filter with no games clears them to `two periods` and `reviewed games`.
4. `node --test tests/unit/round149.test.js` covers `reportPeriod` (better, worse, even, flat, one-against-one, partial data, empty and junk input, the size cap and the 20-game split), `castleFromLog` (short, long, check and mate suffix, colour filter, ten-move rule, junk), the `castle` field in `gameReview`, `gameReport` and `readReview`, `reportCastling` (counts, scores, share, average move, singular and empty states), the boot test with both cards, the verdict colors, the memo and the filter, plus source, bundle and CSS checks; `npm run test:browser` runs round 149 in headless Chrome and checks both cards, the worse and single-game states, the filter, the 360 px fit and the renders `docs/renders/period-1440x900.png`, `docs/renders/period-1920x1080.png` and `docs/renders/castling-1440x900.png`.
5. Not checked on a live chess.com game: only the local fixture page with saved reviewed games. A real game must be reviewed with the engine running so the review stores the castling read from the move log.

## Endgames, punishing and mates (1.150.0)

1. Finish a reviewed game that reached an endgame. Stats -> **Endgames**, right after Castling, shows `N reviewed` and `X% score`, then one row per type (`Queen`, `Rook`, `Bishop`, `Knight`, `Pawn`) with games and score, like `2 · 75%`. The best type with two or more games is green and the worst is red; a type with one game has no color. A game with no endgame stays out, and with no endgame data the card says `reviewed games` and `–`.
2. Finish a reviewed game where the opponent blundered (100 cp or more). Stats -> **Punishing**, right after Conversion, shows `N reviewed`, `X% punished`, `Chances`, `Punished` (`2 of 4`) and `Gave back`. A next move losing 50 cp or less counts as punished; a blunder counts as gave back. With no chances the card says `opponent blunders` and `–`.
3. Finish a reviewed game with a flagged mate reason (`misses mate`, `misses mate in 3` or `allows mate in 1`). Stats -> **Mates**, right after Mistake themes, shows `N reviewed`, `N missed · M allowed`, `Missed`, `Allowed` and `Mate in 1`. With no mate reasons the card says `from your reviews` and `–`.
4. The Side and Opening filters apply to all three cards. A filter with no games clears them to `reviewed games`, `opponent blunders` and `from your reviews`. The `copy reviews` CSV gains `endgame`, `punish_chances`, `punish_punished`, `punish_gave_back`, `mates_missed` and `mates_allowed`.
5. `node --test tests/unit/round150.test.js` covers `endgameTypeFromFen` (all five types, bare kings, too many men, bad FEN), `gameReview` (endgame from the first endgame entry, final FEN fallback, punish counts), `readReview` (valid, partial and junk fields), `reportEndgames` (counts, scores, best and worst, singular and empty states), `reportPunish`, `reportMates`, `mateCounts`, `reviewCsv`, `gradedMoveEntry` `oppLoss`, the boot test with all three cards, the colors, the memo and the filter, plus source, bundle and CSS checks; `npm run test:browser` runs round 150 in headless Chrome (73 checks total) and checks the cards, the changed and filtered states, the 360 px fit and the renders `docs/renders/endgames-1440x900.png`, `docs/renders/endgames-1920x1080.png`, `docs/renders/punishing-1440x900.png` and `docs/renders/mates-1440x900.png`.
6. Not checked on a live chess.com game: only the local fixture page with saved reviewed games. A real game must be reviewed with the engine running so the review stores the endgame type, the punish counts and the mate reasons.

## Opening tree and mistake squares (1.151.0)

1. Finish a few games so the archive has opening lines. Stats -> **Opening tree**, right after Opening leaks, shows `N games`, `start of the tree` and the root record (`8 games · 3W 1D 4L · 44% score`), then one row per first move with its score and game count (`e4  36%  7 games`, `d4  100%  1 game`). A branch with two or more games is green at 60% or more and red at 40% or less; a branch with one game has no color.
2. Click a move row: the line reads `1. e4`, the record changes to that branch and the rows show the next moves (`e5  63%  4 games`, `c5  0%  3 games`). Click deeper (`1. e4 e5 2. Nf3`); at the end of the stored line the card says `end of line`. Press **back** to go up one move and **start** to return to the root. An older report without a stored line stays out, and with no lines the card says `no lines yet` and `no opening lines yet`.
3. Finish a reviewed game with a flagged move. Stats -> **Mistake squares**, right after Mates, shows `N moves · M squares`, the top square (`e4 · 6 moves`) and a small 8x8 heat board with the count on every hot square (three heat levels). The top four squares sit under the board with count and cost (`e4  6 moves  -710 cp`). A flagged row without a usable UCI move stays out; with no flagged square the card says `from your reviews` and `no flagged moves yet`.
4. The Side and Opening filters apply to both cards. A filter with no games clears them to `no lines yet`, `start of the tree`, `–`, `no opening lines yet`, `from your reviews` and `no flagged moves yet`.
5. `node --test tests/unit/round151.test.js` covers `reportLine` (trim, bad item stops the line, cap at sixteen), the `line` field in `gameReport`, `readReport` and `readReportHistory`, `reportOpeningTree` (branches, scores, draw as half, tie-break by move name, path walk, missing and non-string step, end of line, singular and empty states), `reportMistakeSquares` (destination square, loss sum, sort and tie-break, junk rows, singular and empty states), the boot test with both cards, the clicks, back and start, the heat levels, the memo and the filter, plus source, bundle and CSS checks; `npm run test:browser` runs round 151 in headless Chrome (74 checks total) and checks both cards, the walk, the heatmap, the filter, the 360 px fit and the renders `docs/renders/tree-1440x900.png`, `docs/renders/tree-1920x1080.png`, `docs/renders/squares-1440x900.png` and `docs/renders/squares-1920x1080.png`.
6. Not checked on a live chess.com game: only the local fixture page with saved reviewed games. A real game must be finished with the engine running so the report stores the opening line and the review stores the flagged UCI moves.

## Book check and move number (1.152.0)

1. Finish a few games so the archive has opening lines. Stats -> **Book check**, right after Blunder check, shows `N due · M scheduled` (or `your openings` with no lines), the prompt (`your move · 1.`), a read-only 8x8 board with the position before your move (flipped for black) and three move buttons. Pick a wrong move: it turns red, the board marks the move red and the message reads `wrong · try again (1 wrong)`; the question stays. Pick the right move: the answer squares turn green, the prompt reads `right! <move>`, the message reads `solved · <opening> · N games` and the card moves to tomorrow (`N due · M scheduled`). Press **next** to move to another due question and **show answer** to reveal it (`your move was <move>`, `answer shown · <opening> · N games`); show answer resets the card to due now. A forced move stays out, and with no stored line the card says `no questions yet` and `finish a game with a stored opening line to build book checks`.
2. Finish reviewed games with flagged moves on different move numbers. Stats -> **Move number**, right after Mistake squares, shows `N flagged moves`, the worst band (`moves 1-10`) and one row per band with errors, cost and share (`Moves 1-10  3 err · -260 cp  60%`). A flagged row without a ply stays out; with no flagged move the card says `from your reviews` and `no flagged moves yet`.
3. The Side and Opening filters apply to both cards. A filter with no games clears them to `your openings`, `no questions yet`, `from your reviews` and `no flagged moves yet`.
4. `node --test tests/unit/round152.test.js` covers `reportBookPuzzles` (positions from stored lines, white and black, most played answer, tie-break by move name, archive answers then legal fillers, forced move skipped, bad line stops, unknown colour and missing line skipped, limit and empty states), `reportBookQueue` (due and scheduled order, labels, detail, singular and empty states), `bookStateKey`, `readBookState` and `saveBookState`, `reportMoveBands` (five bands, share, worst band, tie-breaks, junk rows, singular and empty states), the boot test with both cards, the wrong pick, the right pick, show answer, next, the single-question state, the memo and the filter, plus source, bundle and CSS checks; `npm run test:browser` runs round 152 in headless Chrome (75 checks total) and checks both cards, the wrong and right picks, show answer, the filter, the 360 px fit and the renders `docs/renders/book-1440x900.png`, `docs/renders/book-1920x1080.png`, `docs/renders/bands-1440x900.png` and `docs/renders/bands-1920x1080.png`.
5. Not checked on a live chess.com game: only the local fixture page with saved reviewed games. A real game must be finished with the engine running so the report stores the opening line and the review stores the flagged ply.

## Book exit and tricky moves (1.153.0)

1. Finish a few games so the archive has opening lines. Stats -> **Book exit**, right after Opening tree, shows `N games` and `avg X plies in book`, then `Stayed 6+ plies` (`3 games · 50%`), `Left early` (`1 game · 0%`), `Average exit` (`ply 6`) and `Last exit` (`Sicilian, Najdorf Variation · 6. Be3`). Under the rows one line per opening with exits shows the count, the average exit ply and the score in the games that left (`1 left · ply 11  50%`). Hover the last exit to see the move played and the book moves from that position. A game that stayed in book but ended before six plies stays out of both buckets, and with no stored line the card says `no lines yet` and `no book exits yet`.
2. Finish a reviewed game where a good move of yours was answered by an opponent blunder (100 cp or more). The Moves card summary adds `· N tricky` before the worst move (`1 clean · 1 good · 1 blunder · 1 tricky · worst 3. Ng5 · 180 cp`). Stats -> **Tricky moves**, right after Move number, shows `N reviewed`, `N tricky · M games`, rows `Tricky moves`, `Games with a trap` (`M of K`) and `Best trap` (`4. Qh5 · -320 cp`). A mistake or a blunder of yours is never tricky, and a reply that lost 99 cp or less is not a blunder; with no tricky move the card says `from your reviews` and `no tricky move yet`.
3. The Side and Opening filters apply to both cards. A filter with no games clears them to `from your reviews`, `no lines yet`, `–` and `no book exits yet`.
4. `node --test tests/unit/round153.test.js` covers `reportBookExit` (in-book lines, exits at each ply, deep and early buckets, the short in-book game, average exit, earliest and last exit, the book moves, rows, the five-row cap, tie-breaks, singular and empty states), `trickyMoves` (clean, good and inaccuracy moves, the 100 cp edge, the blunder and the small reply, the last move, junk and the best-trap tie), `moveLogSummary`, `gameReview`, `gameReport`, `readReview` and `reportTricky` (counts, best trap, tie to the newer game, singular and empty states), the boot test with both cards, the Moves summary line, the memo and the filter, plus source, bundle and CSS checks; `npm run test:browser` runs round 153 in headless Chrome (76 checks total) and checks both cards, the Moves summary, the filter, the 360 px fit and the renders `docs/renders/tricky-1440x900.png`, `docs/renders/tricky-1920x1080.png`, `docs/renders/exit-1440x900.png` and `docs/renders/exit-1920x1080.png`.
5. Not checked on a live chess.com game: only the local fixture page with saved reviewed games. A real game must be finished with the engine running so the report stores the opening line and the move log keeps the opponent blunder loss on the next move.

## UI pass: Simple and the jump row (1.153.0)

1. Open the panel on a fresh profile. It starts in Simple mode: the header, the mode bar (`view simple`), the chips row (`auto`, `legit` and the clock; no `afk`), the move strip, the verdict card, the eval and best move hero and the Lines card. There is no tab rail, no log dock and no `copy FEN` / `copy PGN` row. The verdict reads as one sentence: `White is clearly better`, `Black is winning`, `White mates in 3` or `Level position`.
2. Click the mode switch. Advanced shows the four tabs, the rail, the AFK chip, the log dock and the copy row. Click it again: Simple returns to Live.
3. Open Stats in Advanced. Under the view head there are five pills: `Form`, `Openings`, `Mistakes`, `Drills` and `Records`. Click each one: that card scrolls to the top of the view. With no saved games the record line says `no games yet · play one game`; a filter with no games says `no games match`.
4. Check the type: card titles are 12 px, card sub-lines 11 px, body rows 12.5 px, the verdict side 23 px, the eval 36 px and the best move 26 px. The switches are 42 x 24 px, the chips 28 px high and the action buttons 32 px. Every label stays readable at 360 px with no horizontal scroll.
5. `node --test tests/unit/round154.test.js` covers the Simple rules, the verdict sentences, the jump row, the empty states, the copy, the type floor and the flat tokens; `npm run test:browser` runs round 154 in headless Chrome (77 checks total) and checks the Simple and Advanced layout, the jump row, the 360 px fit and the renders `docs/renders/ui-simple-1440x900.png`, `docs/renders/ui-simple-390x844.png`, `docs/renders/ui-stats-390x844.png`, `docs/renders/ui-advanced-live-1440x900.png`, `docs/renders/ui-tune-1440x900.png`, `docs/renders/ui-info-1440x900.png` and `docs/renders/ui-stats-1440x900.png`.
6. Not checked on a live chess.com game: only the local fixture page. The panel is a fixed overlay, so the page behind it is not part of the check.

## Accuracy edge and first mistake (1.154.0)

1. Finish a few reviewed games where the engine measured both sides. Stats -> **Accuracy edge**, right after Accuracy, shows `N reviewed`, the edge word (`+4.2% edge`, `-1.7% behind` or `even`), then `Your accuracy` (`76.7%`), `Rival accuracy` (`78.3%`), `Outplayed rival` (`1 of 3`), `Best edge` (`+10.0% · win`) and `Worst edge` (`-15.0% · loss`). A game missing either accuracy stays out, a tie in edge goes to the newer game, and with no paired review the card says `reviewed games` and `–`.
2. Finish reviewed games with flagged moves on different move numbers. Stats -> **First mistake**, right after Move number, shows `N reviewed` and `N games · avg move 6.7`, then `First error` (`move 6.7`), `First blunder` (`move 4`), `Early (1-10)` (`2 games · 50%`), `Late (11+)` (`1 game · 50%`) and `Latest first error` (`move 13 · Bb5`). A row without a ply is skipped, an older review without a flagged list and a clean game stay out, and a tie in the latest first error goes to the newer game. With no flagged move the card says `from your reviews` and `–`.
3. The Side and Opening filters apply to both cards. A filter with no games clears them to `reviewed games`, `from your reviews` and `–`.
4. `node --test tests/unit/round155.test.js` covers `reportAccuracyEdge` (paired accuracies, means, edge, outplayed, behind, ties, best and worst, tie-break to the newer game, missing and junk values, singular and empty states), `reportFirstMistake` (first flagged error, unsorted rows, first blunder, early and late scores, latest tie-break, clean games and older reviews skipped, rows without a ply, singular and empty states), the boot test with both cards, the colors, the filter, plus source, bundle and markup checks; `npm run test:browser` runs round 155 in headless Chrome (78 checks total) and checks both cards, the filter, the 360 px fit and the renders `docs/renders/edge-1440x900.png`, `docs/renders/edge-1920x1080.png`, `docs/renders/first-1440x900.png` and `docs/renders/first-1920x1080.png`.
5. Not checked on a live chess.com game: only the local fixture page with saved reviewed games. A real game must be finished with the engine running so the review stores both accuracies and the flagged moves with their ply.

## Accuracy by result, composure and move quality (1.155.0)

1. Finish a few reviewed games with wins, draws and losses. Stats -> **Accuracy by result**, right after Accuracy edge, shows `N reviewed`, the win gap (`wins +5.0%`, `wins -3.2%` or `even`), then `Wins` (`65% · 2 games`), `Draws`, `Losses`, `Wins vs losses` (`+5.0%`) and `Most accurate` (`draws · 90%`). A game missing an accuracy stays out, a tie in mean accuracy goes to the band with more games, and with no reviewed game the card says `reviewed games` and `–`.
2. Finish reviewed games with both ratings. Stats -> **Composure**, right after Accuracy by result, shows `N rated`, the gap against the rest (`-10.0% vs stronger`), then `Vs stronger`, `Vs even`, `Vs weaker`, `Stronger vs rest` and `Best band`. A game needs both ratings and an accuracy; a negative gap is red, and with no rated review the card says `rated reviews` and `–`.
3. Open Stats -> **Move quality**, right after Composure. It shows `N moves`, `74% clean`, then `Clean`, `Good`, `Inaccuracy`, `Mistake`, `Blunder` (count and share) and `Top error` (`inaccuracy · 4`). A review with no graded move stays out, and with no graded move the card says `graded moves` and `–`.
4. The Side and Opening filters apply to all three cards. A filter with no games clears them to `reviewed games`, `rated reviews`, `graded moves` and `–`. A stored accuracy outside 0..100 is dropped by the Accuracy, Time controls, Records and Period report reads too.
5. `node --test tests/unit/round156.test.js` covers `reportAccuracyByResult` (means per result, win gap, best band, tie-break, junk and missing values, singular and empty states), `reportComposure` (band limits, means, gap against the rest, positive, even and negative gaps, missing ratings and accuracies, empty states), `reportMoveQuality` (band sums, shares, error share, top error, tie order, zero and empty states), the accuracy bounds fix, the boot test with all three cards, the colors, the filter, plus source, bundle and markup checks; `npm run test:browser` runs round 156 in headless Chrome (79 checks total) and checks all three cards, the filter, the 360 px fit and the renders `docs/renders/result-1440x900.png`, `docs/renders/result-1920x1080.png`, `docs/renders/comp-1440x900.png`, `docs/renders/comp-1920x1080.png`, `docs/renders/quality-1440x900.png` and `docs/renders/quality-1920x1080.png`.
6. Not checked on a live chess.com game: only the local fixture page with saved reviewed games. A real game must be finished with the engine running so the review stores the accuracy, the ratings and the quality counts.

## Worst moves, eval swings and stamina (1.156.0)

1. Finish a few reviewed games. Stats -> **Worst moves**, right after Move quality, shows `N reviewed`, the average worst move (`avg -91 cp`), then `Worst move` (`4… Nf6 · -150 cp`), `Average worst` (`-91 cp`), `Over 100 cp` (`2 of 4`), `Clean worst` (`1 of 4`) and `Last worst` (`12. Nf3 · -90 cp`). Under the rows the five costliest worst moves list the move, opening, result, label and `-150 cp`; clicking a row with a known opening filters Stats by it. The stored worst move counts only when it is your move; when the rival made the worst move, the costliest flagged move of your side is used. A game with no stored colour stays out, and with no reviewed move the card says `from your reviews`, `no reviewed moves yet` and `–`.
2. Open Stats -> **Eval swings**, right after Worst moves. It shows `N curves`, `avg 92 cp swing`, then `Biggest swing` (`4… Nf6 · 150 cp`), `Average swing` (`92 cp`), `Games 300+` (`0 of 3`), `Calm games` (`1 of 3`) and `Deepest hole` (`-4.4 · 4… Nf6`). The sign flips for a black game, a game with no eval curve stays out, and with no curve the card says `eval curves` and `–`.
3. Open Stats -> **Stamina**, right after Eval swings. It shows `N reviewed`, the gap (`long -20.0% vs short`, red when lower, green when higher, quiet when even), then `Under 20`, `20–39`, `40+` (accuracy and games), `Long vs short` (`-20.0%`) and `Best band` (`20–39 · 80%`). A game needs a move count and a real accuracy; with no reviewed game the card says `reviewed games` and `–`.
4. The Side and Opening filters apply to all three cards. A filter with no games clears them to `from your reviews`, `eval curves`, `reviewed games` and `–`. A stored accuracy outside 0..100 is dropped by the Worst games, Clean games, side rows, review CSV and Stats JSON reads too.
5. `node --test tests/unit/round157.test.js` covers `reportWorstMoves` (own worst move, rival worst fallback to flagged, tie-breaks, clean worst, cap and limit, singular and empty states), `reportSwings` (own-move drop, before/after loss fallback, black sign flip, deepest hole, big and calm counts, tie-breaks, junk rows, empty states), `reportStamina` (bands from plies, means, long vs short gap, best band tie-break, singular and empty states), the remaining accuracy bounds fix, the stats JSON export, the boot test with all three cards, the colors, the filter, the list click, plus source, bundle and markup checks; `npm run test:browser` runs round 157 in headless Chrome (80 checks total) and checks all three cards, the list rows, the filter, the 360 px fit and the renders `docs/renders/worstmove-1440x900.png`, `docs/renders/worstmove-1920x1080.png`, `docs/renders/swings-1440x900.png`, `docs/renders/swings-1920x1080.png`, `docs/renders/stamina-1440x900.png` and `docs/renders/stamina-1920x1080.png`.
6. Not checked on a live chess.com game: only the local fixture page with saved reviewed games. A real game must be finished with the engine running so the review stores the worst move, the eval curve, the accuracy and the move count.

## Repo agent (1.157.0)

1. Open the panel in Advanced mode and go to **Info**. Under **Build** there is a **Repo agent** card with one line: `agent: <last decision> · hit rate NN% (wins/tries) · N blocked`, for example `agent: record the health check · hit rate 100% (1/1) · 0 blocked`. The small tag beside the title reads `from main` when the repo memory was fetched, `local memory` when the browser has its own runs, or `no runs yet` on a fresh profile with no network.
2. Run the agent from the repo: `node tools/agent-cli.mjs run`. The line prints the same format (`agent: <chosen action> · hit rate NN% (wins/tries) · N blocked`), the observed version, the check count, the quick test count, the chosen action with its score and the result. `.agent/memory.json` gets one new history record and the kind's stats move by one win or one loss.
3. Run `node tools/agent-cli.mjs run --dry-run`: it observes and decides, writes no file and leaves `.agent/memory.json` byte for byte the same.
4. Run `node tools/agent-cli.mjs status`: it shows the hit rate, one row per action kind with wins, losses, tries and learned rate, the blocked list and the last history record. `node tools/agent-cli.mjs status --json` returns the same summary as JSON.
5. Break a real check on a copy of the repo (for example set `size` in `update.json` to `1`) and run `node tools/agent-cli.mjs run`: the agent picks `refresh update.json`, rewrites `update.json` and `SHA256SUMS.txt`, learns a win and the next run reports all checks ok. Make the same action fail twice in a row and it moves to `blocked`; the agent skips it and picks the next action instead. A later success clears the block.
6. `node tools/agent-cli.mjs reset-memory` writes `.agent/memory.archive-<stamp>.json` and starts a fresh `.agent/memory.json`.
7. The panel line follows the same memory schema in browser storage and mirrors `.agent/memory.json` from `main` (raw GitHub first, jsDelivr second). In light theme (**Paper**) the card keeps dark ink on the warm surface and the state dot is green when the agent has wins, amber when an action is blocked.
8. `node --test tests/unit/round158.test.js` covers the core (observe, decide, act, learn, run_cycle, status, memory validation, Laplace rate, blocking after two failures, clearing a block, history cap, dry run, persistence), the browser storage helpers, the panel line, the CLI commands and a real cycle on a copy of the repo with its real checks; `npm run test:browser` runs round 158 in headless Chrome (81 checks total) and checks the card, the line, the light theme, the 360 px fit and the renders `docs/renders/agent-1440x900.png`, `docs/renders/agent-1920x1080.png` and `docs/renders/agent-light-1440x900.png`.
9. Not checked on a live chess.com page: only the local fixture page and the Node CLI. The browser line shows the repo memory after the next successful fetch; offline it shows the cached memory or the local browser memory.

## Repo agent learning (1.158.0)

1. Run `node tools/agent-cli.mjs status`: the header shows the overall confidence next to the hit rate; each kind row shows wins, losses, tries, the Laplace rate, the effective rate, confidence, the failure streak and the last time; a blocked row shows the retry time (`since + 6 hours`). `node tools/agent-cli.mjs status --json` carries `confidence`, `per_kind[kind].effective_rate`, `per_kind[kind].confidence`, `per_kind[kind].streak` and `cooldown_ms`.
2. Run `node tools/agent-cli.mjs run --dry-run`: the observed checks include `docs_note` and `agent_interface`, the line keeps the shared format `agent: <last decision> · hit rate NN% (wins/tries) · N blocked`, and no file is written (`.agent/test-cache.json` stays absent on a fresh copy).
3. Run `node tools/agent-cli.mjs run`: `.agent/memory.json` gains one history record and the kind's stats now also carry `streak`, `recent` (up to 8 outcomes) and `contexts`. Run it again inside 10 minutes: the `tests_quick` check reads `10/10 quick tests passed (cached)` and the run finishes faster. `run --no-cache` runs the quick tests again.
4. Edit a file the quick tests read (for example add a comment to `tools/build.js`): the next run reports the fresh quick test count instead of `(cached)`.
5. Delete `docs/research/round-<version>.md` on a copy of the repo and run `node tools/agent-cli.mjs run`: the agent chooses `write the round note` (`write_docs_note`), creates the file, learns a win, and the next run reports the check ok.
6. To see the cooldown: block an action twice (two failing runs on a broken check), then check `status`: the blocked row shows `retry after` 6 hours after `since`. Inside the cooldown the action is skipped and the next open action runs; after the cooldown it returns with a 0.6 score penalty, a failed retry restarts the cooldown and a success clears the block.
7. `node --test tests/unit/round158.test.js tests/unit/round159.test.js` covers the shared contract (12 tests) and the new learning (11 tests): context-aware rates, the recency blend and its 8 outcome window, the failure streak and confidence, the cooldown and retry probe, exploration of the next open action, `write_docs_note`, memory validation, CLI status output, the quick test cache and its invalidation, the panel line and the real repo checks.
8. Not checked on a live chess.com page: the panel line is unchanged and reads the richer memory schema from `main` (older memory without the new fields stays valid and scores with the plain Laplace rate).

## Repo agent time and optimism (1.159.0)

1. Run `node tools/agent-cli.mjs status`: each kind row now ends with `trend +25%`, `trend -25%` or `trend 0%` beside the rate, effective rate, confidence and streak; `status --json` carries `per_kind[kind].trend`.
2. Run `node tools/agent-cli.mjs run --dry-run`: the observed checks include `agent_scratch`; a clean `.agent` folder reports `no leftover .agent temp files`.
3. Create a leftover temp file (for example `.agent/memory.json.tmp-1-2`) on a copy of the repo and run `node tools/agent-cli.mjs run --dry-run`: the agent chooses `clean the agent scratch files` (`clean_agent_scratch`) and reports `would remove 1 agent scratch file(s)`. Run without `--dry-run`: the temp file is removed, the action learns a win, and the next run reports `agent_scratch` ok.
4. Truncate `docs/research/round-<version>.md` to empty on a copy and run `node tools/agent-cli.mjs run --dry-run`: the `docs_note` check reports `is empty` and the agent chooses `write the round note`; the real run rewrites the note with its title and the next run reports the check ok.
5. Check the time-aware recency in `.agent/memory.json`: `stats[kind].recent` and `stats[kind].recent_ts` have the same length (up to 8), and an outcome older than 3 days carries half the weight of a fresh one. Memory without `recent_ts` stays valid and scores with the plain window.
6. Check the UCB bonus: on a memory with tries on the books, an untried action kind scores `base * (0.25 + 0.75 * 0.5) + 0.05 * base * sqrt(ln(total tries + 1))`; a tried kind keeps the exact contract score.
7. `node --test tests/unit/round159.test.js tests/unit/round160.test.js` covers the shared learning behavior and the new round: time-aware recency, `recent_ts` validation, the UCB bonus, the trend read, `clean_agent_scratch`, the empty note rewrite, a full cycle, the panel line and the real repo checks.
8. Not checked on a live chess.com page: the panel line is unchanged and reads the richer memory schema from `main` (older memory without `recent_ts` stays valid).

## Repo agent backoff and changelog heading (1.160.0)

1. Run `node tools/agent-cli.mjs status`: the header prints `confidence NN% (low|medium|high)` and a blocked row shows the retry time from the backoff. `status --json` carries `confidence_label`, `per_kind[kind].confidence_label` and `max_cooldown_ms`.
2. Check the backoff in a blocked entry: 2 failures wait 6 hours, 3 failures 12 hours, 4 failures 24 hours, 5 failures 48 hours, 6 failures 96 hours, then 7 days at most. A failed retry restarts the longer wait and a success clears the block.
3. Break the changelog heading on a copy of the repo (remove the `## <version> ` section) and run `node tools/agent-cli.mjs run --dry-run`: the `changelog` and `readme_release` checks fail and the agent chooses `add the changelog heading` (`sync_changelog_heading`). The real run adds a short `## <version> - <date>` heading; the next run chooses `sync the README release block` and the run after reports all checks ok.
4. Move the current version section below an older section on a copy and run `node tools/agent-cli.mjs run`: the agent chooses `add the changelog heading` and reports `moved the <version> section to the top of CHANGELOG.md`; the older sections stay in place.
5. Delete `CHANGELOG.md` on a copy and run: the agent chooses `add the changelog heading` and reports `CHANGELOG.md is missing` with `ok=false`, learns a loss and does not fake a fix.
6. `node --test tests/unit/round159.test.js tests/unit/round161.test.js` covers the shared learning behavior and the new round: backoff and cap, status retry time, confidence bands, changelog heading add and move, ranking, honest failure, the panel line and the real repo checks.
7. Not checked on a live chess.com page: the panel line is unchanged and reads the richer memory schema from `main`.

## Repo agent context recency and observation freshness (1.161.0)

1. Run `node tools/agent-cli.mjs status`: each kind row is followed by one indented line per context, for example `    SHA256SUMS.txt: 3W 1L · tries 4 · rate 67% · confidence 50% (medium) · streak 0 · last 2026-12-29T19:00:00Z`. `status --json` carries `per_kind[kind].contexts` with rate, confidence and confidence_label.
2. Check context recency in a unit test or on a copy: a context with 4 or more tries and a fresh miss (`recent` ending in `false`, old wins in `recent_ts`) scores lower than the same record with fresh wins, and old wins fade with the 3 day half-life. A context with fewer than 4 tries, or older memory without context `recent`, keeps the plain context rate.
3. Write a stale observation to `.agent/last-observation.json` (for example `{"version":"1.2.3","timestamp":"2026-12-29T19:00:00Z","checks":[]}`) on a copy and run `node tools/agent-cli.mjs run --dry-run`: the `observation_fresh` check fails and the agent chooses `record the health check` (`record_observation`, base 0.42). The real run writes a fresh observation with the current version; the next run reports the check ok and the keep-alive base 0.2 runs.
4. Delete `.agent/last-observation.json` on a copy and run: `observation_fresh` stays ok with `no saved observation yet; the next run records one`.
5. Write broken JSON to `.agent/last-observation.json`: `observation_fresh` fails with `.agent/last-observation.json is not valid JSON` and the agent records a fresh one.
6. `node --test tests/unit/round159.test.js tests/unit/round162.test.js` covers the shared learning behavior and the new round: context recency and fade, context recent storage and validation, per-context confidence in status, observation freshness, the rule ranking, the panel line and the real repo checks.
7. Not checked on a live chess.com page: the panel line is unchanged and reads the richer memory schema from `main` (older memory without context recent fields stays valid).

## Repo agent changelog note and context exploration (1.162.0)

1. Run `node tools/agent-cli.mjs run --dry-run --json` and read the checks: `changelog_notes` reports `CHANGELOG.md <version> section has N bullet(s)` and `docs_note` reports `docs/research/round-<version>.md exists and names <version>`.
2. Empty the current version section of `CHANGELOG.md` on a copy (keep the heading, remove the bullets) and run `node tools/agent-cli.mjs run --dry-run`: `changelog_notes` fails with `has no bullets` and the agent chooses `write the changelog note` (`write_changelog_note`, base 0.81), above `sync the README release block` at 0.8. The real run adds `- Repo agent: added this changelog note because the <version> section had no bullets.` right after the heading; the next run syncs the README release block, and the run after reports all checks ok.
3. Remove the current version heading from `CHANGELOG.md` on a copy and run: `changelog` (0.82) still wins over `changelog_notes` (0.81), so `sync_changelog_heading` runs first and its placeholder bullet also fixes `changelog_notes`.
4. Delete `CHANGELOG.md` while `sync_changelog_heading` and `sync_readme_release` are blocked: the agent chooses `write_changelog_note` and reports `CHANGELOG.md is missing` with `ok=false`, learns a loss and does not fake a fix.
5. Overwrite `docs/research/round-<version>.md` with text that does not name the version and run `node tools/agent-cli.mjs run --dry-run`: `docs_note` fails with `does not name <version>` and the agent chooses `write the round note` (`write_docs_note`). The real run appends `Round <version>: the repo agent added this line because the note did not name the version.` and keeps the existing text.
6. Check context exploration in a unit test or on a copy: a kind with tries in `docs/PANEL.md` but none in `docs/research.md` gets `0.05 * base * sqrt(ln(total tries + 1))` for the new context, while a tried context and an empty or missing context table keep the exact contract score.
7. `node --test tests/unit/round159.test.js tests/unit/round163.test.js` covers the shared learning behavior and the new round: changelog notes, the honest missing-file failure, the round note version check, context exploration, ranking, the panel line and the real repo checks.
8. Not checked on a live chess.com page: the panel line is unchanged and reads the memory schema from `main` (older memory without context recent fields stays valid).

## Progress paint throttle hotfix (1.162.1)

1. `node --test tests/unit/round140.test.js` passes: four engine progress lines inside the 150 ms window paint once, the trailing paint covers the burst and the final result paints at once.
2. No UI or agent change in this hotfix: the 1.162.0 agent checks, status lines and panel line stay the same.

## Repo agent gitignore guard and exploration tracking (1.163.0)

1. Run `node tools/agent-cli.mjs run --dry-run --json` and read the checks: `agent_gitignore` reports `the agent scratch files are ignored by git`.
2. Remove `.agent/test-cache.json` from `.gitignore` on a copy and run `node tools/agent-cli.mjs run --dry-run`: `agent_gitignore` fails with `missing ignore rules: .agent/test-cache.json` and the agent chooses `fix the agent gitignore` (`fix_agent_gitignore`, base 0.45). The real run appends the rule; the next run reports the check ok.
3. Delete `.gitignore` on a copy and run: the agent creates `.gitignore` with the four agent ignore rules (`.agent/last-observation.json`, `.agent/memory.archive-*.json`, `.agent/test-cache.json`, `.agent/*.tmp-*`), dry-run aware.
4. Check exploration tracking: when the top candidate is blocked and the agent runs the next open action, `memory.exploration` counts the win or loss and the history entry carries `explored: true`; a normal run does not change the count. `status --json` carries `exploration` and the text prints `explored: 2W 1L · tries 3 · rate 67% · confidence 43% (medium) · last ...`.
5. `node --test tests/unit/round159.test.js tests/unit/round164.test.js` covers the shared learning behavior and the new round: the gitignore check and fix, ranking, exploration tracking and validation, status output, the panel line and the real repo checks.
6. Not checked on a live chess.com page: the panel line is unchanged and reads the memory schema from `main` (older memory without `exploration` stays valid).

## Midnight Scoresheet redesign, presets and repo for everyone (1.164.0)

1. Run `node tools/build.js` and open the panel on chess.com (or run `npm run test:browser`). The panel shows the Midnight Scoresheet look: brass ring mark, serif brand and verdict, brass rule under the header, brass plate under the active tab, folio cards with a brass diamond before each title and the neutral credit `made by players` in the footer. The seven themes in Tune restyle the same layout; the RGB skin still turns its hue and holds still under reduced motion.
2. Open Tune and find the **Presets** card above the other cards. It lists six buttons (`balanced`, `study`, `club`, `sharp`, `blitz`, `afk`); the active name sits beside the card title. Click `blitz`: depth becomes 12, search 350 ms, lines 2 and the delays drop; the saved settings carry `preset: "blitz"`. Change any setting a preset covers (for example the arrows switch or the depth box): the label turns to `custom`. Reload with `{"preset":"blitz"}` in the saved settings to see the preset come back; add `maxDepth` next to it to see the explicit key win and the label read `custom`.
3. Run `node -e "const p=require('./tools/presets.js'); console.log(p.checkPresetDocs(process.cwd()))"`: it prints `preset_features`, `ok: true` and `6 presets match the real settings and docs/PRESETS.md`. Read `docs/PRESETS.md`: the table lists the 22 real features and every preset value.
4. On a copy, delete `docs/PRESETS.md` and run `node tools/agent-cli.mjs run --dry-run`: `preset_features` fails with `docs/PRESETS.md is missing` and the agent chooses `sync the preset docs` (`sync_preset_docs`, base 0.62). The real run creates the file; the next run reports the check ok. Edit a preset in `src/10-config.js` to name an unknown feature: the check fails with `preset blitz uses unknown feature: ...` and the action refuses to write.
5. Open a game and let the engine grade a mistake or blunder. The winning-chances graph shows a gold tick (50 cp or more) or a red tick (100 cp or more) at the scored position, the graph label counts the key moments and a new game clears them.
6. `node --test tests/unit/round165.test.js` covers presets, the Tune card, saved presets and overrides, the graph marks, the docs sync and the neutral profile; `node --test tests/unit/round136.test.js tests/unit/round141.test.js tests/unit/round154.test.js` covers the new brass palette and type floor.
7. Not checked on a live chess.com page: the panel footer credit and the preset card are DOM-only changes, and the engine and board reader are untouched by this round.
