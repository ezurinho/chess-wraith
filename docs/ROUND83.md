# Round 83: Mistake themes, what you repeat

Date: 2026-12-23. Sources read before the work was finished.

## 1. What the niche offers

- **Audit Chess** (comparison page, October 2026): "Mistake themes: your
  errors ranked by tactic (fork, pin, back-rank mate), positional weakness,
  endgame rule and pawn structure, each one drillable."
- **Chessage Insights**: "Mistakes you repeat: the tactics behind your
  blunders, mistakes and misses... missing knight forks in five games is a
  lesson."
- **Chess Report**: "tactical blind spots" and "trends and timing".
- **chess-analyzer.com**: "a training plan from the mistakes you repeat".
- **FlawChess** (open source, 2026): "Blunder Check" and personalized puzzles
  from your own blunders, ranked by what the move cost.
- **Lichess / Chess.com game report**: names the phase and the opening, but
  the mistakes stay a flat list.

## 2. The gap

Every flagged move already kept a plain reason since 1.144.0 (`allows mate in
1`, `leaves the knight on f6 hanging`, `misses winning the knight on h3`,
`misses the fork on d6`, `misses the pin on b5`, `misses mate`, `misses mate
in 3`, `misses the promotion`). The Game review card showed the reason under
each row, the Mistakes to review card listed the moves newest first, and the
Retry card replayed the position before each move. But the reasons were never
added up: five hanging pieces in five games read as five separate rows, not
one habit to drill.

## 3. What shipped

1. **The theme map**: `mistakeTheme(why)` in `src/60-analysis.js` maps a
   stored reason to one of seven named themes: `allows mate in 1`, `misses
   mate` (also `misses mate in N`), `misses the promotion`, `misses a win`,
   `misses a fork`, `misses a pin` and `leaves a piece hanging`. Any other
   text returns `null` and stays out of the themes.
2. **The counts**: `reportMistakeThemes(list)` in `src/62-report.js` walks the
   flagged rows of the reviewed games in the filter and counts each theme:
   moves, games (two moves of the same theme in one game count one game), the
   total centipawns lost and the costliest retry puzzle of that theme when one
   exists in the retry queue. Rows sort by count, then loss, then label. It
   returns `{ total, tagged, untagged, rows, label, detail }`; with no flagged
   moves the label is `no themes yet`.
3. **The card**: Stats -> **Mistake themes**, right under Mistakes to review,
   shows `N themes`, `N tagged · M errors` and one row per theme with the
   label, the game count, the move count and `-X cp`. A theme with a retry
   puzzle is a button: click it and the Retry card opens that puzzle with the
   answer hidden and scrolls into view. A theme without a stored position is
   plain text. With no themes the card says `no themes yet`.
4. **The empty state**: a reviewed game with a flagged move but no stored
   reason reads `0 tagged · 1 error` and `no themes yet`; the card never
   invents a theme.
5. **Docs**: `docs/research/round-1.147.0.md`, `docs/research.md` section and
   test count (99 files, 744 tests), `docs/PANEL.md`, `README.md`,
   `docs/VERIFY.md`.

## 4. Files

- `src/60-analysis.js`: `mistakeTheme`.
- `src/62-report.js`: `reportMistakeThemes`.
- `src/81-panel-html.js`: the Mistake themes card in Stats.
- `src/82-panel.js`: `paintThemes`, the theme row click that opens the Retry
  card and scrolls it into view, and the Stats render call.
- `src/80-panel-css.js`: the non-clickable theme row style.
- `tests/unit/round147.test.js`, the round 147 check in `tests/live/run.js`.
