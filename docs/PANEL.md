# The panel

CHESS WRAITH has one panel with four views, reachable from the rail under the
chips. The rail is a keyboard tablist: arrows move between views, Home and End
jump to the first and last, and the last view is remembered across reloads.

## Look

The panel is a calm scoresheet HUD. It uses one accent, a four-step surface
ladder (canvas, card, control, inset), hairline borders and no shadow. The
header has the knight mark, the engine and version line, a state pill
(`playing`, `thinking`, `paused` or `offline`) and the Stop, Min and Hide
buttons. The state pill is neutral with a coloured dot; only the running state
tints the pill. Under the header row sits the mode bar: a small switch with
`view` and the current mode (`simple` or `advanced`) on the left and a short
hint on the right (`eval · best move · lines` or `every card and setting`).
Under it sits one row of chips: AUTO, AFK, LEGIT and the clock. AUTO is amber
when paused, AFK is accent tint when on, LEGIT is a quiet badge with a small
green dot, and the clock sits in a small mono pill. At 440 px and below the
state pill hides and the chips shrink; at 380 px and below they shrink again,
so the row still fits a 328 px panel. The four views live in a segmented rail
with a thumb that slides to the active tab.

The Live view starts with the move strip, then the verdict card: the side
name, the score, a white-on-black evaluation bar with a centre tick and
`white` / `black` ends, the plain sentence and the move line. The loading
verdict shows a small spinner before its word. The eval number bumps when the
score changes. Cards are flat with a 1 px border and no accent spine. Body
text is 12-13.5 px, labels are 10-11 px, and every number uses tabular
figures. Focus rings are 2 px in the accent colour. All motion stops under
`prefers-reduced-motion`.

The bottom dock holds the last two events on the inset surface with mono
timestamps, then the status line and `made by ezur`. The footer leaves room
for the resize handle, and a warning (for example a tilt stop) wraps to its
own row only when it has text. The Next study band shows a spinner while the
saved games are still being read. The RGB skin animates its hue with
`--nt-hue-period`, so the `rgb: speed` button really sets 6 s, 3 s or 12 s.

| View | What it shows |
| --- | --- |
| Live | Evaluation and best move, the target band, the engine lines with depth, a confidence line under them (`clear · +1.4 over the second line`, `small edge`, `close call`, `forced mate in 3` or `clear · avoids mate`; `confidence · waiting for a second line` until two lines exist) and a chances line from the engine WDL table (`chances · white 62% · draw 28% · black 10%`, `chances · no wdl from this engine` or `chances · waiting for the engine`), one plain line under the verdict that says what the best arrow does (capture, castle, check, mate, promotion, development, fork, pin, save, defence or a won piece), the Moves card (accuracy for both sides, a quality line that counts the bands and names the worst move, then this game's moves newest first with SAN, centipawns and a quality chip, and the **copy annotated PGN** button that writes each graded move as a PGN comment and mark), the session card (opening book state, the **Book** row with the next moves the offline book knows from this position, `e4, d4, Nf3, c4` at the start, `out of book` past the book or `end of book` at a leaf, and the **Plan** row: the move AUTO will really play and how long until it plays, `Nf3 · in 4s`, or `–` when no move is armed), the **clock** card (time left, move budget and the reserve kept back, with `ok` / `watch` / `low` state), the **Threats** card (loose pieces on the current board: `Hanging` for your side, `Their loose` for the opponent and `Pinned` for your pinned pieces, each named by piece, square and material at stake, with `none hanging` and `no board` as honest empty states; pins, defended kings and the best exchange sequence are counted; the same pieces are ringed on the board: red for your loose piece, gold for theirs and a dashed blue ring for your pinned piece, and a dashed red arrow points from the attacker to your loose piece), the **Scout** card (the rival's public games: name, record, main opening as white and black, weak spot with two or more games and the head-to-head against this account, cached six hours) and the account card. |
| Tune | Target Elo, depth, think time, delay window, slack and line count, board arrows, reply arrow, candidate arrows, arrow scores, move badge and threat marks switches (the threat marks switch also turns the dashed red threat arrow on and off), plus the Theme card: a tools row (`light theme`, `rgb: speed`) over a row of seven swatches. There is no auto-rematch switch; auto next is fixed on. The Session card holds the two stop numbers: the tilt guard (`stopAfterLosses`, 0 disables it) and the game cap (`sessionMaxGames`, 0 disables it). |
| Info | Build and engine, keep-alive, openings, the last game, the Game review card (errors, accuracy, rival accuracy, opening line, costliest pattern, worst move, peak lead, the evaluation graph, the opening tip and the last-eight error strip; every flagged row in the marked errors list gets a short plain reason under it when there is one, like `leaves the knight on f6 hanging`, and a `retry` button that opens that position in Stats → Retry), update state and the key map. The setup check opens with a one-line summary of ready, warning and blocked rows. |
| Stats | A summary strip, a Next study band, then Form (including Costly pattern), Spread, Length, Rating, Openings and Opening leaks cards for the last 20 games. The Opening leaks card ranks openings with two or more games and at least one loss by losses, then loss rate, each with a short action; a row filters Stats by that opening. A **Conversion** card counts the games where the engine read a winning lead (three pawns or more on your own turn): converted, blown (drawn or lost) and the biggest lead given away. A **Phases** card adds up the opening, middle game and endgame rows of every reviewed game in the filter: centipawns lost, errors and share of the total loss. A **Pieces** card adds up the piece rows of every reviewed game in the filter (pawn through king: centipawns lost, errors and share) and names the costliest piece; a review stored before the piece rows existed is not a sample. An **Accuracy** card shows the mean per-game accuracy of the reviewed games in the filter, the last five against the five before them (ten games fill a trend), and the best and worst reviewed game with its result; the CSV copy carries an `accuracy` column. A **Time trouble** card adds the saved time-pressure buckets across reviewed games: graded moves under 30 s and under 15 s with their accuracy, errors and blunders (old reviews without a clock sample are skipped, never zero), plus a `copy reviews` button that copies only reviewed games as CSV with the error split, worst move, pattern and time columns. A **Worst games** card lists the reviewed games in the filter by error count, then accuracy, then newest, with opening, result, accuracy, errors and pattern; clicking a known opening filters Stats by it. A **Mistake themes** card groups the flagged moves of the reviewed games in the filter by the plain reason stored on each row (`leaves a piece hanging`, `misses a win`, `misses a fork`, `misses a pin`, `misses mate`, `allows mate in 1` or `misses the promotion`): `N themes`, `N tagged · M errors`, and one row per theme with the game count, the move count and the total centipawns lost; a theme with a retry puzzle is a button that opens its costliest puzzle in the Retry card and scrolls it into view, and a theme without one is plain text. A **Study plan** card ranks next actions from the filtered games' own leaks (an opening leak, a repeated costly pattern, a weak phase, time trouble) and needs a real sample; a **Clean games** card shows the blunder-free streak and the best reviewed games; `copy json` exports the active Stats view as `chess-wraith-stats` JSON. A **Time controls** card splits the filtered saved games by their stored clock class (bullet, blitz, rapid, daily): score, game count, accuracy and ACPL, and names the best class by score then sample; a game stored before the field existed stays out instead of being guessed. A **Records** card shows the longest win streak, longest unbeaten streak, cleanest ACPL game, best accuracy and the local day with the most wins, skipping missing values. A **Retry** card turns your own flagged moves into puzzles: `N due · M scheduled`, the prompt (`find a better move · 3… · blunder · -200 cp`), a small 8x8 board with the position before the move (black at the bottom when black moved; click a piece then a legal target, marked with a dot), the message line (`not the best · try again (1 wrong)`, `solved · misses the pin on b5` or `answer shown · leaves the pawn on e3 hanging`) and `show answer` / `next` buttons; the best move squares turn green and the played move square turns red, and the schedule advances 1, 3, 7, 14 and 30 days on a solve and resets to due now on show answer, saved per account. The study band names the worst opening with two or more games; its button filters the form chart, the rating path and the record. A filtered line clears the filter. The form chart, the spread, the rating pace and the record follow the Side and Opening filters; an opening row is also a filter button. The Form card rows include Blunders: the moves that lost more than 100 cp and the average per game over the games that recorded a count. A CSV copy button sits under the table. The Level check card puts the account rating in the centre and the Rivals card splits the record by opponent strength: stronger (+100 or more), even (within 99) and weaker (-100 or less), each as a score bar and a draw counted as half. A game needs both ratings to be a band. | A **Threat check** card asks `what does the opponent threaten?` on the position before your flagged move: `N due · M scheduled`, the prompt (`what does the opponent threaten? · 3…`), the small 8x8 board (flipped for black; click the opponent's attacker piece, then its target square, marked with a dot, or press `no threat`), the message line (`not the threat · try again (1 wrong)`, `there is a threat · try again (1 wrong)`, `solved · the rook on a1 is hanging`, `solved · mate in 1` or `solved · nothing is hanging`) and `no threat` / `show answer` / `next` buttons; the answer squares turn green and the schedule advances 1, 3, 7, 14 and 30 days on a solve and resets to due now on show answer, saved per account. A **Blunder check** card asks `safe or blunder?` on one flagged move from your reviewed games: `your moves` or `N due · M scheduled`, the prompt (`safe or blunder? · 3. e4`), a read-only 8x8 board with the move marked from square to square (flipped for black), the message line (`pick safe or blunder`, `solved · <reason>`, `wrong · <reason>` or `answer shown · <reason>`) and `safe` / `blunder` / `show answer` / `next` buttons; the answer squares turn green for a safe move or red for a blunder, and the schedule advances 1, 3, 7, 14 and 30 days on a right answer and resets to due now on a wrong pick or show answer, saved per account. Most Stats reports are memoized by the archive array and the filters, so a repaint on the same archive and filter does not walk the archive again.

## Modes

The mode bar in the header switches between **Simple** and **Advanced**. Simple
is the default: it keeps the move strip, the verdict card, the eval and best
move hero and the Lines card with the copy buttons, and hides the Tune, Info
and Stats tabs and every advanced card. Advanced shows all four tabs and every
card and setting. The switch is a real toggle with a sliding knob; the choice
is saved with the rest of the settings (`panelMode`) and comes back on reload.
A simple view never sits on a hidden tab: switching back to Simple returns to
Live.

## Themes

The seven swatches sit in the Tune view in this order: paper, carbon (the default, dark), aurora, sunset, ice, violet and rgb. Paper is the first swatch, not the default. The active swatch gets a 2 px accent outline. `Alt+Shift+T` cycles them and `Alt+1..7` picks one by its place in that row (1 paper, 2 carbon, 3 aurora, 4 sunset, 5 ice, 6 violet, 7 rgb). The RGB skin animates one registered hue (`--nt-hue`) so the accent, the 1 px frame and the title turn together; with reduced motion the hue holds still. Theme and shortcut keys are in the README's Controls table.

## Controls

The keyboard map, the two stop buttons and the drag behaviour live in the
README's Controls table; this page only describes what each view contains.
