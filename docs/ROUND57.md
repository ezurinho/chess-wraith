# Round 57 research: sessions, not just games

Date: 2026-12-14

The Stats view answers "how is the archive?". It does not answer "how did the
night go?". A player remembers a session, not a row in a table.

## Sources

1. Chess.com, "How do I use Advanced Stats?". It groups play by phase and by
   key area, so one number does not hide the part that costs points.
   https://support.chess.com/en/articles/15451190-how-do-i-use-advanced-stats
2. Lumichess, "Chess Stats & Insights". Its Patterns view covers when people
   play and how games end, because the time of play changes the result.
   https://lumichess.com/insights
3. Chessboard Magic, "Time Usage Analysis". It groups a game by the moments
   where the player thought longest, not by a flat move list.
   https://wiki.chessboardmagic.com/Time_Usage_Analysis
4. Chess.com, "How can I see my Opening stats?". It shows a 90 day graph for
   one opening, so a trend keeps its own window.
   https://support.chess.com/en/articles/8705347-how-can-i-see-my-opening-stats

## Three ideas

1. **Sessions** (shipped). Split the archive at 30 minute gaps. Show the score
   and games of the last six sessions, the total count, the last score and the
   best session. A session is the unit a player remembers; it is not a block of
   five games and it is not a calendar day.
2. **Long-think map** (not shipped). Mark the three moves where the player
   spent the most clock time. The archive does not store per-move clocks, so
   this idea needs a new saved field and a new writer. It stays out.
3. **Opening window** (not shipped). A 90 day line for one opening, the same
   window Chess.com uses. The filter already selects one opening; the archive
   is small enough that a second chart would repeat the form chart. It stays
   out until saved games carry more than one month.

## What shipped

- `reportSessions` in `src/62-report.js`: 30 minute gap, last six bars, best
  and last session, half a point for a draw.
- A flat **Sessions** card in Stats, after Blocks. Six bars, one score each,
  `last N% · M games` and the session count.
- A **Sessions** row in Check my setup with the same data, plus its test.
- No gradient, no shadow, no new request, no storage write.
