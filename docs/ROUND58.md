# Round 58 research: play above or below the account

Date: 2026-12-14

The Stats view says how strong the play looked in one game. It does not say how
often the play sat above the account rating. That is the number a player wants
before a session: is the form real, or was one game a good day?

## Sources

1. Chess.com, "What does my Stats page show?". It puts the rating change and
   the game count on one line, so the number and its sample stay together.
   https://support.chess.com/en/articles/8705902-what-does-my-stats-page-show
2. Lumichess, "Chess Stats & Insights". It names "how you do against stronger
   and weaker players" as a first-class view, because one record can hide who
   supplied the points. https://lumichess.com/insights
3. Chess.com Insights. A profile shows win, draw and loss rates next to
   accuracy, so a result is never read without the play behind it.
   https://www.chess.com/insights/ikhasu
4. Doathingy, "Chess.com Stats Dashboard". Its list separates win rate from
   the hour you play, the colour and the opponent strength.
   https://doathingy.com/blog/chess-com-stats-dashboard

## Three ideas

1. **Level check** (shipped). Put the account rating in the centre and split
   the saved `delta` into five bands. The median tells whether the play sat
   above or below the account; the five bars show whether the median comes
   from many games or one. A game without both numbers is not a band.
2. **Result by opponent band** (not shipped). The archive does not store the
   opponent rating, so this idea needs a new saved field and a new writer. It
   stays out.
3. **A 90 day level line** (not shipped). One dot per game would repeat the
   Rating path with a second scale. The five bands answer the question with
   less ink and no new request.

## What shipped

- `reportLevel` in `src/62-report.js`: five fixed bands, the median delta, the
  count above and below, and a word state for an empty archive.
- A flat **Level check** card in Stats after Sessions: five count bars, one
  median line and an axis that reads below, level, above.
- A **Level check** row in Check my setup with the same median and count.
- Tests cover the band edges, an even sample, a missing delta, the empty
  archive and the doctor row.
