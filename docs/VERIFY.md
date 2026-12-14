# Verify CHESS WRAITH

1. Install the userscript and open `https://www.chess.com/play/online`.
2. Open the panel, then Info, then **Check my setup**.
3. The first line must show the version you installed.
4. **Browser** must say `Connected` and a move count above zero.
5. **Account** must show your name. If it says `Not signed in`, sign in on Chess.com.
6. **Data needed** must say `Nothing.` If it asks for a board, open a game. If it reports the engine offline, reload the tab.
7. **Last error** must say `None recorded`. Any other text is the error you should send.
8. Open Stats. **Rating path** must show a line, the start, the peak and the current rating from the games you saved. A game with no rating is skipped; it never becomes a zero.
9. The **Length** card must show three bars: under 20, 20–39 and 40+ full moves. Each bar shows the score in that band, and the line above names the best band and its score. A game with no move count is not a bar. Hover a bar to see its game count.
10. The **Next study** band must name the opening with the highest loss per move that has at least two games. Press **Study this**: the Opening select shows that opening, the form chart and rating path keep only those games, and a **Filtered to** line appears. Press **clear filter** to return to all games. With no such opening, the band asks for two games and the button stays disabled.
11. The **Pace** line must show a change per game after three rated games. The note must name the last sample count and the next 25 point mark. With fewer than three rated games, it must ask for three instead of guessing.
12. The **Stats summary** must show the score, the loss per move and the game count. The score counts a draw as half a point.
13. The **Spread** card must show six bars, one for each loss band. The line above the bars must show the median and the middle half, for example `median 60 · half 30–80`. With fewer than three games, the line must ask for three. A bar must never show a game that has no loss per move.
14. Click an **Opening** row. The Opening select must show that opening, the form chart must keep only those games, and the row must keep a visible current state. Click again is not needed; choose **all** in the Opening select to clear the filter.
15. Press **Check my setup**. The summary line must count the ready and warning rows, and each value must use its state color. The eight rows must stay the same.
16. Set the browser width to 360 px. The Next study button must move to its own full-width row. No card may scroll sideways.

The only step with your real account is to open one online game and make one move. The panel must show White or Black to move after that move.

## Not tested in this round

No real Chess.com game, account or live board was used. The browser harness serves a Chess.com-shaped fixture and the script reads it. The update check reads the public GitHub release and raw `update.json`; it does not install a new script. The 360 px check uses a real Chromium viewport. A real engine download and a real game stay manual checks.

## Speed check

1. Open the Stats view with 20 saved games.
2. Leave the panel open for ten seconds. The clock still ticks.
3. The side list, the opening rows and the day strip must keep their scroll position and their focus. The panel repaints only a section whose data changed.
4. The **Next study** band must keep its target on a clock tick. It regroups the openings only when the saved archive changes.
5. `node tests/unit/panel-dom-fixture.test.js` must pass. It renders the same archive twice and checks that the nodes stay the same.

## Update proof

1. Install 1.101.83 and open Info. Wait four seconds.
2. **Latest** must read `1.101.84` after the release exists, **Manifest** must say `verified`, and the header pill must show `1.101.84`.
3. Press **check now**. The state must show `checking…` with a small spinner, then the same answer. **Checked** must say `just now`.
4. A failed check must show `failed · ...` in red. No test forces a network failure; this state is a manual check.
5. A release note that quotes `// @version 1.101.83` must not win over the release tag. `node --test tests/unit/update.test.js` covers that case, an older tag, an equal tag and bad JSON.
6. The live check uses the GitHub release API for the tag and raw `update.json` for the proof. jsDelivr is the fallback. The test does not install a new script; Tampermonkey does that from `@updateURL`.

If the panel does not appear, check that Tampermonkey allows scripts on `chess.com`. If the version is old, open the Info card and press **check now**.
