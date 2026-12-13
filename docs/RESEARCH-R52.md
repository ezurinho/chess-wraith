# Research for round 52

Date: 2026-12-13. The panel keeps every game on this machine. These three
sources shaped the Stats work.

## 1. A spread chart shows consistency, not only the average

CARA counts each game by accuracy band and draws the distribution, so a tight
cluster and a wide spread are easy to tell apart. Chess Analyzer Pro shows the
same idea as a move quality distribution. The average alone hides a night with
two clean games and two blunders.

Source: <https://pguntermann.github.io/CARA/manual.html>
Source: <https://chessanalyzer.xyz/docs/stats-and-history>

Decision: add a Spread card with six loss-per-move bands, the median and the
middle half of the games. It reads the same saved history as the form chart.
A game without a loss per move is a hole, not a zero.

## 2. A chart needs a text name and a visible label

Apple's chart guidance asks for labels on axes and marks, and an accessibility
label that describes the chart for assistive technology. Chess.com's own review
also puts the accuracy number next to the graph, not in a tooltip only.

Source: <https://developer.apple.com/design/human-interface-guidelines/charts>
Source: <https://support.chess.com/en/articles/10328363-how-do-i-use-game-review-on-the-app>

Decision: every bar keeps a title, the Spread chart has a full sentence in
`aria-label`, the median and middle half are visible text, and the axis names
the bands. The chart does not use color as the only signal.

## 3. Do not rebuild the page on every timer tick

MDN says to defer non-critical work at startup. web.dev says to avoid repeated
layout work and to read once, then write. The panel paints every two seconds,
so it rebuilt the side list, opening rows, day strip and rating line even when
the saved games had not changed.

Source: <https://developer.mozilla.org/en-US/docs/Web/Performance/Guides/Optimizing_startup_performance>
Source: <https://web.dev/articles/avoid-large-complex-layouts-and-layout-thrashing>

Decision: filter the history once per paint, keep one key per dynamic section,
and replace a section only when its key changes. The benchmark renders 200
frames with 20 games and reports milliseconds per frame before and after.

## Result

The three ideas use saved data only. The panel still sends no game to a server.
