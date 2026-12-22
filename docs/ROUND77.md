# Round 77: A calmer panel UI pass

Date: 2026-12-22. Sources read before the work was finished.

## 1. What the niche offers

- **Raycast design system** (<https://www.shadcn.io/design/raycast>): a
  near-black canvas, a four-step surface ladder, hairline 1 px borders, zero
  drop shadows, one primary action and mono shortcut badges.
- **Raycast-like style notes** (<https://uilingo.dev/styles/raycast-com-like/>):
  keycap chips, mono badges, a selected row that lifts, dense small cards.
- **Mobbin dark mode screens** (<https://mobbin.com/explore/web/screens/dark-mode>):
  dark web screens from Vercel, Linear, Plane and Notion. One accent for the
  active control, not a rainbow of states.
- **Dribbble chess analysis shots** (<https://dribbble.com/search/chess-analysis>):
  chess.com and Lichess case studies. A quiet board and a narrow side column
  with the eval bar, the best move and the move list.
- **Chess.com game review critique** (forum thread 110227953): players want
  the graph, the move list and the board in view together and the turning
  points easy to find.
- **Lichess analysis board** (<https://lichess.org/analysis>): a flat dark
  board, a white/black eval bar with a centre tick and small quality chips.

## 2. The gap

The 1.136 pass gave the panel a real eval bar, a state pill, a sliding tab
thumb and seven themes. The pieces were right but the volume was wrong:
`afk on` was a solid green fill while `auto paused` was a quiet outline, so
the eye went to a secondary toggle. The history strip read an undefined token
(`--ink-dim`) and printed in the panel's ink colour. The footer put the
status, the warning and `made by ezur` on one line, and the resize handle
covered the end of the credit. The header had two red things (the state pill
and Stop). Loading had no shape. The RGB speed button wrote
`--nt-hue-period`, but a later rule hard-coded an 8 s cycle, so the speed
never changed. Paper tabs were taller than dark tabs. The Simple / Advanced
switch was a chip in the chips row, not a header control, and the Captain
asked for a visible mode toggle in the header with the choice saved.

## 3. What shipped

1. **One accent, one primary action**: only `Study this` is a solid accent
   fill. `afk on`, `view advanced`, the active tab and the running state use
   the accent tint and text. The AFK chip is no longer a solid block.
2. **A four-step surface ladder**: canvas `#0b110e`, card `#131b16`, control
   `#1a241e`, inset `#080d0b`, with hairline `#22322a` and strong `#36493f`.
   No shadow and no gradient.
3. **Quiet chips**: AUTO is amber when paused, AFK and VIEW are accent tint,
   LEGIT is a quiet badge with a small green dot, and the clock sits in a
   small mono pill. At 380 px and below the chips shrink so the row fits a
   328 px panel.
4. **A bottom dock**: the last two events sit on the inset surface with mono
   timestamps and a real token. The footer keeps the status on the left and
   the credit on the right, leaves 22 px for the resize handle, and wraps the
   warning to its own row only when it has text (`:empty` hides it).
5. **States with a shape**: a small spinner before the loading verdict word
   and before the loading Next study kicker; the checking spinner stays.
6. **The RGB speed works**: the rgb block animates `nt-rgb-hue` with
   `var(--nt-hue-period)`, so the button really sets 6 s, 3 s or 12 s.
7. **The mode switch moved to the header**: a mode bar under the header row
   holds a small switch with a sliding knob, `view` and the current mode, plus
   a one-line hint that follows the mode (`eval · best move · lines` or
   `every card and setting`). Simple stays the default and keeps the eval, the
   best move, the lines and the copy buttons; Advanced shows every tab, card
   and setting; the saved `panelMode` choice still comes back on reload. The
   chips row is now AUTO, AFK, LEGIT and the clock.
8. **Docs**: `docs/PANEL.md`, `docs/research.md` and
   `docs/research/round-1.141.0.md` record the sources and the design.

## 4. Limits

- The render code is the same; the markup only moves the existing mode button
  into the new mode bar and adds a decorative track and hint, so no behaviour
  changed.
- The panel still has no shadow and no gradient by design (the flat UI test
  forbids them).
- No live chess.com game was played; the boot tests and the headless Chrome
  checks drive the real script against the local fixture.
