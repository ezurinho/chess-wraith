# Research for round 54

Date: 2026-12-14. This round adds one study action, a setup summary and a real
360 px layout. These sources shaped the work.

## 1. Show one next action, not another table

Progressive disclosure keeps the first screen to the few choices a person needs
now, and puts the detail behind a request. Stats already has eight cards. A
ninth table would add work, not direction.

Source: <https://www.nngroup.com/articles/progressive-disclosure/>

Decision: one **Next study** band above the cards. It names the opening with the
highest loss per move that has at least two games. One button filters the view to
that opening. The full opening table stays below it.

## 2. The focus and state must survive a dark, narrow panel

WCAG 2.2 asks for a focus indicator with a 2 CSS px area and a 3:1 contrast
change. Non-text contrast asks for 3:1 on the visual information that shows a
control or its state. A 360 px screen makes a thin, low-contrast control harder
to see, not easier.

Sources:

- <https://www.w3.org/WAI/WCAG22/Understanding/focus-appearance.html>
- <https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast>

Decision: the study button uses the accent as a solid fill with dark text, the
focus ring stays 2 px, and the setup rows use green, amber and red text. The
button moves to a full-width row below 380 px.

## 3. A study target needs a name and a sample

Chess.com Game Review names the opening played and how many times the player
has seen it, then offers a course for that opening. A recommendation without a
sample is a guess.

Source: <https://support.chess.com/en/articles/8584089-how-does-game-review-work>

Decision: the band shows the opening name, its loss per move, its game count
and its score. A one-game opening is not a target. With no target, the band asks
for two games on one opening.

## Three ideas for this repo

1. Rank the saved openings by loss per move and put the worst one with two or
   more games in one action band. A filter is the next step after the finding.
2. Count the setup rows by state. The reader should see "three need a look"
   before reading eight labels.
3. Make the narrow layout a first-class case. Stack the study action and the
   opening sample, and keep the panel inside a 16 px gutter.

## What was not tested

No real Chess.com game, account or live board was used. The browser harness
serves a Chess.com-shaped fixture. The engine download and a real game stay
manual checks. The 360 px layout was checked in a real Chromium viewport.
