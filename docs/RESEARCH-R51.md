# Research for round 51

Date: 2026-12-13. The project keeps its own data and does not send a game to a
server. These three sources shaped the Stats and setup work.

## 1. A rating graph needs a clear start, peak and current value

Chess.com's own Stats page shows the rating change for the selected period, the
highest rating and the current rating. The page also says that the time control
changes the graph. The lesson is simple: one chart is not enough; the reader
needs the range and the direction beside the line.

Source: https://support.chess.com/en/articles/8705902-what-does-my-stats-page-show

Decision: keep the saved rating line, show the start, peak and current value,
and add a short pace line. The pace uses only the last five rated games, so one
lucky game cannot set the trend.

## 2. A dashboard can filter itself from its own marks

Luca Deluca's chess dashboard uses cross-filtering: a click on a mark narrows
the other panels, while the clicked panel keeps all of its values so the reader
can compare. The same rule fits this small panel. An opening row is a real mark,
not only a label.

Source: https://www.lucagdeluca.com/writing/chess-games-as-a-dashboard

Decision: the opening rows become buttons. A click sets the opening filter and
the loss chart, rating line and record use that opening. The opening table keeps
the whole archive, matching the cross-filter rule.

## 3. A chart needs a text name and must respect reduced motion

WAI-ARIA shows a figure with a caption for a complex chart. The WCAG technique
C39 and the Chrome motion guide both say that animation must respect the
`prefers-reduced-motion` setting. The panel already reduces motion; the chart
text must carry the same facts as the line.

Source: https://www.w3.org/TR/wai-aria-1.3
Source: https://www.w3.org/WAI/WCAG22/Techniques/css/C39.html
Source: https://developer.chrome.com/docs/modern-web-guidance/guides/ui-behaviors/motion

Decision: each rating sample gets a point with a title, the chart keeps a full
`aria-label`, and the visible pace line repeats the range in words. The panel
keeps the reduced-motion rule and the opening buttons take keyboard focus.
