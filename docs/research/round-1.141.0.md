# Research note - round 1.141.0 (2026-12-22)

Scope: one UI pass on the panel. Make it prettier and easier to use without
changing any logic: hierarchy, type, spacing, colour, states and motion. The
sources were read on 2026-12-22 before the CSS was written.

## Sources

- **Raycast design system** (shadcn.io/design/raycast,
  <https://www.shadcn.io/design/raycast>): a near-black canvas, a four-step
  surface ladder, hairline 1 px borders, zero drop shadows, one primary action
  and mono shortcut badges. The page says the restraint is the point: one
  white CTA, quiet borders, a small set of radii.
- **Raycast-like style notes** (UI Lingo,
  <https://uilingo.dev/styles/raycast-com-like/>): "command palette" dark
  product UI. Keycap chips, mono shortcut badges, a selected row that lifts,
  dense small cards. Good for a tool that sits on top of another page.
- **Mobbin dark mode screens** (<https://mobbin.com/explore/web/screens/dark-mode>):
  a gallery of dark web screens (Vercel, Linear, Plane, Notion). The common
  pattern is a dark canvas with a lighter card, a 1 px border and one accent
  for the active control, not a rainbow of states.
- **Dribbble chess analysis shots** (<https://dribbble.com/search/chess-analysis>):
  chess.com and Lichess case studies. The analysis screens keep the board
  quiet and put the evaluation bar, the best move and the move list in a
  narrow side column with one accent.
- **Chess.com game review critique** (Chess.com forum thread 110227953): players
  ask for the evaluation graph, the move list and the board to stay in view
  together, and for the turning points to be easy to find. The lesson for a
  small panel is that the verdict and the move list are the hero; the rest is
  reference.
- **Lichess analysis board** (<https://lichess.org/analysis>): a flat dark
  board with a white/black evaluation bar, a centre tick and a move list with
  small quality chips. No shadow, no gradient.
- **Linear-style notes** (UX Patterns reel, Instagram Dfy4GqxCRyL): "tight
  density, quiet borders, one colour, keyboard first, strict alignment".

## What the old panel did well and what it missed

Good: the 1.136 pass already gave the panel a real eval bar, a state pill, a
sliding tab thumb, seven themes and a flat surface with no shadow. The type
was bigger than the first version and every control had a focus ring.

Missed:

- **The chips shouted in the wrong order.** `afk on` was a solid green fill,
  the loudest thing on the panel, while `auto paused` was a quiet amber
  outline. The eye went to a secondary toggle instead of the state that
  matters. `legit` was dashed and looked broken, and the clock was a bare
  dash at the far right.
- **The bottom was raw.** The last two events printed in the panel's ink
  colour because the rule read an undefined token (`--ink-dim`). The footer
  put the status, the warning and `made by ezur` on one line, and the 18 px
  resize handle covered the end of the credit.
- **The header had two red things.** The state pill and the Stop button were
  both red-tinted, so a paused panel looked like an error.
- **Loading had no shape.** `Reading` turned blue, but nothing moved. The
  Next study band had a `loading` state in the data and no style for it.
- **The RGB speed button did nothing.** `setRgbSpeed` wrote `--nt-hue-period`
  (6 s, 3 s, 12 s), but a later rule hard-coded `nt-rgb-hue 8s`, so the hue
  always turned in 8 seconds.
- **Paper and dark tabs disagreed.** A paper-only rule made the tabs taller
  than the dark ones.
- **The Simple / Advanced switch was a chip, not a header control.** It sat in
  the chips row between LEGIT and the clock, so the most important view choice
  looked like one more toggle. The Captain asked for a visible Simple /
  Advanced toggle in the header on every panel, with the choice saved.

## Design choices for 1.141.0

- **One accent, one primary action.** Only `Study this` is a solid accent
  fill. `afk on`, `view advanced`, the active tab and the running state use
  the accent tint and the accent text. The AFK chip is no longer a solid
  block.
- **A four-step surface ladder.** Canvas `#0b110e`, card `#131b16`, control
  `#1a241e`, inset `#080d0b`, with a hairline `#22322a` and a stronger
  `#36493f`. No shadow and no gradient; the border and the step do the work.
- **Quiet chips.** `auto paused` is amber with an amber dot, `afk on` and
  `view advanced` are accent tint, `legit` is a quiet badge with a small
  green dot, and the clock sits in a small mono pill. At 380 px and below the
  chips shrink so the row still fits a 328 px panel.
- **A bottom dock.** The last two events sit on the inset surface with mono
  timestamps and a real token. The footer keeps the status on the left and
  the credit on the right, leaves 22 px for the resize handle, and wraps the
  warning to its own row only when there is one (`:empty` hides it).
- **States with a shape.** The verdict shows a small spinner before the
  loading word, the Next study band shows one before its kicker, and the
  existing checking spinner stays. Hover and active states are on every
  control; the focus ring stays 2 px.
- **The RGB speed works.** The rgb block animates `nt-rgb-hue` with
  `var(--nt-hue-period)`, so the speed button really sets 6 s, 3 s or 12 s.
- **Paper keeps its contrast.** The paper tokens are unchanged; the new
  chips, clock, `on` pill, history strip and footer get paper overrides.
- **The mode switch moved to the header.** A mode bar sits under the header
  row: a small switch with a sliding knob, `view` and the current mode, plus a
  one-line hint that changes with the mode (`eval · best move · lines` or
  `every card and setting`). Simple stays the default and keeps the eval, the
  best move, the lines and the copy buttons; Advanced shows every tab, card
  and setting. The existing `setMode` code and the saved `panelMode` setting
  are unchanged, so the choice still comes back on reload. The chips row is
  now AUTO, AFK, LEGIT and the clock, with room to breathe at 328 px.
- **No logic change.** The render code is the same; the markup only moves the
  existing mode button into the new mode bar and adds a decorative track and
  hint.
