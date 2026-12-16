# The panel

CHESS WRAITH has one panel with four views, reachable from the rail on the left.
The rail is a keyboard tablist: arrows move between views, Home and End jump to
the first and last, and the last view is remembered across reloads.

| View | What it shows |
| --- | --- |
| Live | Evaluation and best move, the target band, the engine lines with depth, one plain line under the verdict that says what the best arrow does, the Moves card (accuracy for both sides, a quality line that counts the bands and names the worst move, then this game's moves newest first with SAN, centipawns and a quality chip, and the **copy annotated PGN** button that writes each graded move as a PGN comment and mark), the session card (opening book state), the **clock** card (time left, move budget and the reserve kept back, with `ok` / `watch` / `low` state) and the account card. |
| Tune | Target Elo, depth, think time, delay window, slack and line count, board arrows and reply arrow switches, plus the seven theme swatches. There is no auto-rematch switch; auto next is fixed on. The Session card holds the two stop numbers: the tilt guard (`stopAfterLosses`, 0 disables it) and the game cap (`sessionMaxGames`, 0 disables it). |
| Info | Build and engine, keep-alive, openings, the last game, the Game review card (errors, accuracy, costliest pattern, worst move, peak lead, the opening tip and the last-eight error strip), update state and the key map. The setup check opens with a one-line summary of ready, warning and blocked rows. |
| Stats | A summary strip, a Next study band, then Form (including Costly pattern), Spread, Length, Rating, Openings and Opening leaks cards for the last 20 games. The Opening leaks card ranks openings with two or more games and at least one loss by losses, then loss rate, each with a short action; a row filters Stats by that opening. A **Conversion** card counts the games where the engine read a winning lead (three pawns or more on your own turn): converted, blown (drawn or lost) and the biggest lead given away. A **Phases** card adds up the opening, middle game and endgame rows of every reviewed game in the filter: centipawns lost, errors and share of the total loss. An **Accuracy** card shows the mean per-game accuracy of the reviewed games in the filter, the last five against the five before them (ten games fill a trend), and the best and worst reviewed game with its result; the CSV copy carries an `accuracy` column. The study band names the worst opening with two or more games; its button filters the form chart, the rating path and the record. A filtered line clears the filter. The form chart, the spread, the rating pace and the record follow the Side and Opening filters; an opening row is also a filter button. The Form card rows include Blunders: the moves that lost more than 100 cp and the average per game over the games that recorded a count. A CSV copy button sits under the table. The Level check card puts the account rating in the centre and the Rivals card splits the record by opponent strength: stronger (+100 or more), even (within 99) and weaker (-100 or less), each as a score bar and a draw counted as half. A game needs both ratings to be a band. |

## Themes

The seven swatches sit in the Tune view in this order: paper, carbon (the default, dark), aurora, sunset, ice, violet and rgb. Paper is the first swatch, not the default. `Alt+Shift+T` cycles them and `Alt+1..7` picks one by its place in that row (1 paper, 2 carbon, 3 aurora, 4 sunset, 5 ice, 6 violet, 7 rgb). The RGB skin animates one registered hue (`--nt-hue`) so the accent, the 1 px frame and the title turn together; with reduced motion the hue holds still. Theme and shortcut keys are in the README's Controls table.

## Controls

The keyboard map, the two stop buttons and the drag behaviour live in the
README's Controls table; this page only describes what each view contains.
