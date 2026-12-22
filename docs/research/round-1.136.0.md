# Research note - round 1.136.0 (2026-12-22)

Scope: how a chess analysis panel should look and feel. The goal was a
clearer, friendlier panel for CHESS WRAITH: bigger type, one accent, a real
evaluation bar, a state pill, a sliding tab thumb and a theme row that is easy
to read. Sources were read on 2026-12-22.

## Sources

- **Vercel Web Interface Guidelines**:
  <https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md>.
  Rules used: visible `:focus-visible` rings, `prefers-reduced-motion`,
  animate `transform` and `opacity` only, never `transition: all`, tabular
  numbers for values, `overscroll-behavior: contain` on scroll boxes,
  `touch-action: manipulation`, and short labels that say what the control
  does.
- **Lichess analysis board and feedback threads**:
  <https://lichess.org/analysis> and
  <https://github.com/lichess-org/lila/issues/13023>.
  The engine block lists 1-5 lines with score, depth and SAN. The evaluation
  bar sits beside the board. Players ask for fewer eye jumps between the
  board, the eval and the move list.
- **Chess.com analysis board help**:
  <https://support.chess.com/en/articles/8583825-how-do-i-use-the-analysis-board>.
  The evaluation number sits next to the board and updates for each move.
  Engine settings cover depth and the number of lines.
- **Chess Compass game review**:
  <https://www.chesscompass.com/review>.
  The eval bar sits beside the board with the score and the engine lines.
  Moves are graded as precise, good, inaccuracy, mistake and blunder, and
  each side gets an accuracy score.
- **Rematch decision 0051, game review interaction**:
  <https://terkea.github.io/rematch/docs/decisions/0051-review-interaction/>.
  The eval graph names both sides, the 50% line is visible, and a phone gets
  a shorter strip so the verdict stays on the first screen.
- **Dark mode best practices**:
  <https://graphedge.com/dark-mode-design-best-practices-for-a-sleek-user-friendly-website/>
  and <https://www.uxteam.com/designing-for-dark-mode-key-considerations-and-best-practices/>.
  Body text needs 4.5:1 contrast, pure black and pure white are harsh, and
  hover, active and focus states must stay visible on dark surfaces.
- **Dense dashboard UI notes**:
  <https://github.com/educlopez/ui-craft/blob/main/skills/ui-craft-dense-dashboard/SKILL.md>
  and <https://lopifi.com/docs/foundations/typography>.
  Body text is 13-14 px, dense tables can use 12 px, every number uses
  `tabular-nums`, spacing follows a 4/8 px scale, and 1 px borders carry
  depth instead of shadows.
- **Material Design 3 layout**:
  <https://m3.material.io/foundations/layout/layout-overview>.
  Layout directs attention to the most important thing first.

## What the old panel did well and what it did not

Good: the four word tabs, the keyboard tablist, the seven skins, the flat
surface, the reduced-motion rule and the honest empty states. The panel
already had no shadow and no gradient.

Weak spots seen in the 1.135.0 renders and the CSS:

- Many labels were 8-9 px. On a 400 px panel the small text was hard to read.
- Every card had the same left accent spine, so nothing stood out.
- The verdict was a thin 8 px bar with the score in a small footer line. It
  did not read like a chess evaluation bar.
- The header had no single word for the current state. The footer carried it.
- The tab row was four underlined words with no moving marker.
- The Theme card put two buttons and seven swatches in one row.
- The loading state printed "waiting for the engine score" twice, once in the
  verdict and once in the explain line.

## Design choices for 1.136.0

- **Scoresheet HUD**: a compact desk for a chess game. The eval bar is the
  hero, the move list is the score sheet, and the state pill answers "what is
  the panel doing" in one word.
- **Type**: Bahnschrift / DIN Alternate for display numbers and titles,
  Segoe UI Variable for body text, Cascadia Mono for moves and values. All
  are local fonts, so nothing is fetched and the script stays offline.
- **Size**: body 12-13.5 px, labels 10-11 px, no 8 px text. Numbers use
  `tabular-nums`.
- **Color**: one green accent per dark skin, a warm paper white for the eval
  bar, and semantic amber and coral for warnings. The dark carbon palette
  keeps 4.5:1 for text and 3:1 for the eval bar.
- **Eval bar**: white fill on a black track with a centre tick and `white` /
  `black` ends. The score sits in the verdict header next to the side name.
- **Tabs**: a segmented control with a thumb that slides on `transform` using
  the existing `data-index` on the rail. Simple mode shows one full-width
  Live tab.
- **Theme card**: two rows. The top row holds `light theme` and `rgb: speed`;
  the bottom row holds the seven swatches with a clear outline on the active
  one.
- **Motion**: the state dot pulses while playing, the eval number bumps when
  the score changes, the tab thumb slides, and the loading bar pulses. All of
  it stops under `prefers-reduced-motion`.
- **Accessibility**: 2 px focus rings on every control, 26-34 px hit targets,
  `aria-label` on icon-only controls, `overscroll-behavior: contain` on the
  scroll box, and the duplicate explain line is hidden with `data-dup`.

Not adopted: web fonts (offline script), shadows or gradients (flat surface
rule), a vertical eval bar (the panel is a narrow side column, a horizontal
bar reads better), and extra tabs (four views stay).

## Checks

- `tests/unit/round136.test.js`: dark palette contrast, new CSS pieces,
  state pill text, duplicate explain line, eval bump, theme rows.
- `npm run test:browser`: the full Chrome suite at 1920, 1366, 1280, 1024 and
  360 px, plus fresh renders in `docs/renders` and `docs/screenshots`.
