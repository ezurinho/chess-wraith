# Round 1.153.0 research: book exit and tricky moves

Date: 2026-12-23. Sources read before the work was designed.

## Where the 2026 opening tools look

- **Out of Book** (outofbookchess.com): "checks every game against your
  preparation and shows the moves you forgot and the replies you never
  prepared." Its sample report counts `Forgot a move 30`, `Unprepared reply
  22`, `Stayed in book 131` and `Other openings 29` over 212 games.
- **Chess Second** (chesssecond.info): "Game Radar: catch every move where you
  left your book... Chess Second walks each game through all your books and
  stops at the first move that isn't in them: 'You played 4.Ng5, book has
  4.d3.'" It also says: "See what leaving costs you. Results by book compare
  your score when you stayed in book with your score when you left early.
  Leaks are the spots where you keep leaving your book."
- **ChessAtlas** (chessatlas.net, App Store): "Connect Lichess or Chess.com to
  spot opening deviations and review your lines... ChessAtlas checks every
  game against your prep and flags the first move where you deviated."
- **OpenBook Chess** changelog (21 July 2026): "New repertoire check: fetch
  your recent Lichess and Chess.com games and see where each one left your
  prep — prepared moves you mixed up, and opponent replies you hadn't
  covered."
- **RepertoireLab** (repertoirelab.app): "find the first move where each game
  left your preparation."

## The new move label

- **Chess.com** "What's New on Chess.com" (December 2026): "Added a Tricky
  move classification to Game Review for good moves and inaccuracies that put
  the opponent in a hard spot. (Web, iOS, Android · December 15, 2026)."
- **Chess.com Help** "How does Game Review work?" (updated December 2026):
  the move table lists `Tricky | An OK move that is difficult to play
  against.` The same page says "The first key move is usually the last book
  move."
- **Chess.com forum threads** on the new label: "a tricky move is a move
  difficult to respond to, possibly not being the best move in that position
  but still a good move" and "The next move by the opponent has to be
  precise."

## The gap

chess-wraith had the offline book (`openingTrack` already returned `leftAt`
and the line name), the stored opening lines (first sixteen SAN plies), Book
check (drill your own moves) and the Opening tree, but no read of where games
leave the book, how deep they stay, what leaving costs, or the last exit move
with the book moves. It also had no tricky read: the move log already kept
`oppLoss` on our next entry when the opponent just blundered, so a good move
answered by a blunder was in the data but never counted.

## What 1.153.0 adds

- `reportBookExit(list)` in `src/62-report.js`: walks every stored line
  through `openingTrack`. Plies in book are `line.length` when the line
  stayed in book, else `leftAt - 1`. Deep games (six or more plies in book)
  are compared with early exits (left before six plies in book); a short game
  that stayed in book stays out of both buckets. The read also names the
  average exit ply, the earliest exit, the last exit (opening, ply, move and
  the book moves from `openingBookNext`) and one row per opening with exits
  (left count, average exit ply, score in the games that left), capped at
  five rows.
- The **Book exit** card in Stats, right after Opening tree: `N games`,
  `avg X plies in book`, rows `Stayed 6+ plies`, `Left early`, `Average exit`
  and `Last exit`, then the exit rows (`Sicilian, Najdorf Variation  1 left ·
  ply 11  50%`).
- `trickyMoves(log)` in `src/20-utils.js`: our move with quality clean, good
  or inaccuracy followed by an entry whose `oppLoss` is 100 cp or more. It
  returns the count and the best trap (largest opponent loss, tie to the
  earlier ply).
- `gameReview` stores `tricky: { count, best }`; `moveLogSummary` returns
  `tricky`; `readReview` keeps a valid tricky read and drops junk;
  `reportTricky(list)` adds up the reviews: games, games with a trap, tricky
  moves and the best trap (largest opponent loss, tie to the newer game).
- The Moves card summary adds `· N tricky` when a good move tricked the
  opponent, and the title explains the word.
- The **Tricky moves** card in Stats, right after Move number: `N reviewed`,
  `N tricky · M games`, rows `Tricky moves`, `Games with a trap` (`M of K`)
  and `Best trap` (`4. Qh5 · -320 cp`).
- Docs: `docs/research/round-1.153.0.md`, `docs/research.md` section and test
  count (106 files, 784 tests), `docs/PANEL.md`, `README.md`,
  `docs/VERIFY.md`.

## The UI pass

The design skills read before the pass: `ui-ux-pro-max`, `frontend-design`,
`anti-slop-ui`, `impeccable`, `better-interface`, `better-ui`, `better-layout`,
`better-typography`, `better-colors`, `better-motion`, `baseline-ui`,
`critique-ui-screen` and `polish`. The rules that shaped the work: one primary
action per view, labels 11 px or more and body 12 px or more, tap targets of
24 px or more, visible 2 px focus rings, no color-only meaning, empty states
with one clear next action, no gradients or shadows, and a Simple mode that is
truly simple.

What the audit of the 1.152.0 screens found:

- Simple mode still showed a one-item tab rail (a dead control), the AFK chip,
  the two-line log dock and the copy row under the Lines card.
- The verdict read `White` in the header and `clearly better` under the bar,
  so the sentence needed a second look to know who was better.
- Many labels sat at 8-10 px (card sub-lines, chart axes, chips, footer,
  opening rows, drill meta, heat rows) and the switches were 40 x 22 px.
- The Stats view has more than thirty cards in one scroll with no way to jump
  to a group.
- Empty states said `waiting for a board…` and `–` instead of naming the next
  action, and three row labels read `Looks like`, `Rival loss` and `Saves from
  lost`.

What the pass changes:

- Simple mode hides the tab rail, the AFK chip, the log dock and the Lines
  copy row. It keeps the move strip, the verdict, the eval and best move hero,
  the Lines card with confidence and chances, AUTO, LEGIT and the clock.
- The verdict is one plain sentence: `White is a little better`, `White is
  clearly better`, `Black is winning`, `White mates in 3` or `Level position`.
- A type floor on every screen: card titles 12 px, card sub-lines 11 px, body
  rows 12.5 px, verdict side 23 px, verdict bar 16 px, hero numbers 36 px and
  26 px, chips 28 px high, text buttons 30 px, tabs 12 px, switches 42 x 24 px,
  number inputs 32 px, theme swatches 30 px, action buttons 32 px, the Next
  study button 36 px and the jump pills 28 px.
- A **Stats jump row** under the view head: `Form`, `Openings`, `Mistakes`,
  `Drills` and `Records`. A click scrolls that card to the top of the view
  (`jumpStats(name)` in `src/82-panel.js`); an unknown name does nothing.
- Empty states with one next action: the Lines card says `Open a game to see
  the best moves.` (or `thinking…`), the Stats record says `no games yet ·
  play one game` (or `no games match` when a filter is empty).
- Plain copy: `Plays like` with a plain number, `Rival loss / move`, `Saved
  from lost`, the Tune view head says `changes save as you go`, and the Play
  while hidden switch starts checked because it is on by default.
- `tests/unit/round154.test.js` (5 tests) and the round 154 browser check
  cover the Simple rules, the verdict sentences, the jump row, the empty
  states, the copy, the type floor, the flat tokens and the 360 px fit, and
  refresh the renders `ui-simple-1440x900.png`, `ui-simple-390x844.png`,
  `ui-stats-390x844.png`, `ui-advanced-live-1440x900.png`,
  `ui-tune-1440x900.png`, `ui-info-1440x900.png` and
  `ui-stats-1440x900.png`.
