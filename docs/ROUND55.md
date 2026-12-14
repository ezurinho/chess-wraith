# Research for round 55

Date: 2026-12-14. The panel is a study tool over a live board. This round
changes the first read, the navigation and the default surface. These sources
shaped the work.

## 1. The evaluation bar is part of the first read

Chess.com puts the evaluation bar, engine lines and suggestion arrows in one
Analysis setting group. A player can turn each one off, but the default read is
the bar and the first line, not a table of numbers.

Source: <https://support.chess.com/en/articles/8583757-how-do-i-use-game-analysis>

Decision: add one flat position strip above the Live numbers. It shows a
white/black bar, the side that stands better and one plain sentence. The exact
score stays on the strip. A missing score is a named waiting state, not a zero.

## 2. Names beat icons in a narrow panel

W3C's tabs pattern uses a tablist, a visible label for every tab and a roving
tabindex. Lichess now aligns its evaluation gauge with the analysis panel and
its Blind Mode announces the evaluation and the best move. Small screens and
screen readers both do better when the control says what it does.

Sources:

- <https://www.w3.org/WAI/ARIA/apg/patterns/tabs/>
- <https://lichess.org/changelog>
- <https://lichess.org/page/blind-mode-changelog>

Decision: replace the icon rail with four word tabs: Live, Tune, Info, Stats.
The views get the full panel width. The header controls also use words. No view
is reachable only by a symbol.

## 3. One answer first, detail after

Progressive disclosure keeps the first screen to the choice a person needs now.
Stats already has many cards. The Live view had two numbers and a target band
before the engine lines; it did not say who is better in words.

Source: <https://www.nngroup.com/articles/progressive-disclosure/>

Decision: the verdict strip answers "who is better" in one line before the
cards. The engine lines, session rows and account rows stay below it. At 360 px
the strip wraps its score under the sentence; nothing scrolls sideways.

## Three original ideas

1. Make the panel look like a paper score sheet, not another dark HUD. Use a warm
   paper surface, dark ink, one deep green accent, serif labels and monospaced
   figures. Keep the six dark themes as choices; make Paper the default.
2. Give the four views words instead of generic line icons. A flat tab row uses
   the full width, names each view and leaves 34 px more room for the content.
3. Add a position verdict strip: a flat white/black bar, the leading side, the
   exact score and a short sentence. Show "reading the board" and "engine
   offline" as real states.

## What will be verified

The panel markup, tab keyboard contract, theme list and contrast, the new verdict
helper, the 360 px layout in Chromium, lint, the full unit suite and the browser
harness. The doctor "Check my setup" test stays in the suite and the docs/VERIFY
steps cover it.

## Result

The round adds Paper as the default skin, four word tabs with a real tablist and table-style header controls, and the Position verdict strip. The new `evalRead` helper and the 4.5:1 paper contrast are covered by tests; the tab semantics, paper default and 360 px layout are checked in the browser fixture. The old icon rail and its SVGs are gone.

## Not tested in this round

No real Chess.com game, live board or account is used. The browser harness serves a Chess.com-shaped fixture. The engine download and a real opponent stay manual checks. No network failure is forced for the update check; the update state has unit tests for the parsing and a manual step in docs/VERIFY. The 1320 live rating rung and a real engine download stay open from round 54.
