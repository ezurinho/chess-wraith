# Round 1.147.0 research: mistake themes, what you repeat

Date: 2026-12-23. Sources read before the work was designed.

## What the 2026 trainers say

- **Audit Chess** (comparison page, October 2026): "Mistake themes: your
  errors ranked by tactic (fork, pin, back-rank mate), positional weakness,
  endgame rule and pawn structure, each one drillable." The same page lists
  an "Opening tree" and "Puzzles from your own blunders".
- **Chessage Insights**: "Mistakes you repeat: the tactics behind your
  blunders, mistakes and misses... missing knight forks in five games is a
  lesson." The card turns a list of single errors into a repeated habit.
- **Chess Report**: "what's costing you chess games" lists "tactical blind
  spots" and "trends and timing: whether you're improving, which phase loses
  you games, and how you play at different times of day".
- **chess-analyzer.com**: "a training plan from the mistakes you repeat" and
  "Insights: your openings, time of day, tilt, opponents".
- **FlawChess** (open source, 2026): "Blunder Check" and personalized puzzles
  from your own blunders; the puzzle list is ranked by what the move cost.
- **Lichess / Chess.com game report** (the classic form): the accuracy card
  names the phase and the opening, but the mistakes stay a flat list.

## The gap

chess-wraith already stored a plain reason on every flagged move since 1.144.0
(`allows mate in 1`, `leaves the knight on f6 hanging`, `misses winning the
knight on h3`, `misses the fork on d6`, `misses the pin on b5`, `misses mate`,
`misses mate in 3`, `misses the promotion`). The Game review card showed the
reason under each row, the Mistakes to review card listed the moves newest
first, and the Retry card replayed the position before each move. But the
reasons were never added up: a player who hangs a piece in five games saw five
separate rows, not the one habit to drill.

## What 1.147.0 adds

- `mistakeTheme(why)` in `src/60-analysis.js`: maps a stored reason to one of
  seven named themes: `allows mate in 1`, `misses mate` (also `misses mate in
  N`), `misses the promotion`, `misses a win`, `misses a fork`, `misses a pin`
  and `leaves a piece hanging`. Any other text returns `null` and stays out of
  the themes.
- `reportMistakeThemes(list)` in `src/62-report.js`: walks the flagged rows of
  the reviewed games in the filter and counts each theme: how many moves, how
  many games (two moves of the same theme in one game count one game), the
  total centipawns lost and the costliest retry puzzle of that theme when one
  exists in the retry queue. Rows sort by count, then loss, then label. It
  returns `{ total, tagged, untagged, rows, label, detail }`; with no flagged
  moves the label is `no themes yet`.
- The **Mistake themes** card in Stats, right under Mistakes to review:
  `N themes`, `N tagged · M errors` and one row per theme with the label, the
  game count, the move count and `-X cp`. A theme with a retry puzzle is a
  button: click it and the Retry card opens that puzzle with the answer hidden
  and scrolls into view. A theme without a stored position is plain text.
  With no themes the card says `no themes yet`.
- Docs: `docs/research/round-1.147.0.md`, `docs/research.md` section and test
  count (99 files, 744 tests), `docs/ROUND83.md`, `docs/PANEL.md`, `README.md`,
  `docs/VERIFY.md`.
