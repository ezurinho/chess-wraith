# Round 56 research: a block score for the night

Date: 2026-12-14. Sources read before the code changed.

The Stats view already shows one game per bar and one average per filter. It
does not say whether the night held from the first five games to the last
five. A player who fades sees a good average and a bad last hour.

Sources:

1. UK Government Analysis Function, *Data visualisation: testing dashboards for
   design and accessibility*.
   <https://analysisfunction.civilservice.gov.uk/policy-store/data-visualisation-testing-dashboards-for-design-and-accessibility>
   Put the headline first, avoid horizontal scrolling, and test the states a
   reader meets.
2. U.S. Web Design System, *Data visualizations*.
   <https://designsystem.digital.gov/components/data-visualizations>
   A chart needs an accessible name and the same facts in text. Colour is
   never the only signal.
3. CDC COVE, *Sparkline*.
   <https://www.cdc.gov/cove/data-visualization-types/sparkline.html>
   A small chart is for a glance; grouped small charts must share a scale and
   a shape so a reader can compare them.
4. UGA DASH, *Data visualizations*.
   <https://dash.uga.edu/create-accessible-content/data-visualizations>
   Lead with the takeaway, label values directly, and keep a text alternative
   for the numbers.
5. W3C WAI, *Understanding SC 4.1.3: Status Messages*.
   <https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html>
   A result that appears without focus must reach assistive technology.

## Three ideas

### 1. Blocks: score by five games (shipped)

Split the newest 20 saved games into four blocks of five. Each block shows its
score as a large number and a bar on one fixed scale. The line above names the
best block and the last block. A short oldest block keeps its game count and a
different tone, so two games cannot pass for five. A draw is half a point, the
same rule as the summary strip. The card is read-only and uses the saved games
the page already loads.

Why it fits: the line chart answers "which game"; the blocks answer "did the
night hold". It adds one glance, not one more table.

### 2. Opening clock (not built)

Show the median full-move count for each opening. It would separate an opening
that loses in 18 moves from one that loses in 40. It needs a second grouping
over the same archive, and the Length card already covers the general case.
Left for a later round.

### 3. Tilt guard (not built)

After three losses in a row, show a quiet line with the score after a loss and
a Stop action. It touches the run state and needs a product decision about
automatic stops. Left for a later round.

## What shipped

- `reportBlocks` in `src/62-report.js`, and the **Blocks** card in
  `src/80-panel.js`.
- Four fixed slots, a partial-block tone and a text summary.
- A 360 px check that captures the panel with the position verdict
  (`docs/screenshots/panel-360x800.png`) and the Stats view with the Blocks
  card (`docs/screenshots/stats-360x800.png`). The check fails on horizontal
  scroll or overlap.
- Polish: larger verdict and summary numbers at 360 px, and a tighter summary
  label that stays readable in the narrow panel.

## What this round did not test

- No real chess.com game or account was used. The browser harness serves the
  Chess.com-shaped fixture.
- The engine still downloads from the release tag; no new engine path was
  added.
