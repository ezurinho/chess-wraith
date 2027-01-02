# Engine and detection research

Everything below is measured on this machine against the live site, or cited to a
public source. Nothing here is a guess dressed as a fact.

## 1. Which engine can a userscript actually run

| Build | Ship size | Boot on chess.com | Speed | WDL | Verdict |
| --- | --- | --- | --- | --- | --- |
| `stockfish-19-lite-single` (WASM NNUE) | 28 KB js + 1.17 MB wasm | 111 ms to `uciok` | 1,285,348 nodes in 1,657 ms = ~776 kN/s, depth 18 | yes | **used** |
| `stockfish.js` (2019, asm.js) | 1.4 MB | ~600 ms | ~40–60 kN/s, depth ~14 | no | fallback |
| Multi-threaded Stockfish WASM | 1.2 MB + threads | — | up to 4× on paper | yes | **impossible here** |
| chess.com's own analysis | 0 (server) | — | full depth, cloud | yes | not reachable from a userscript |

Multi-threading needs `SharedArrayBuffer`, which needs `Cross-Origin-Opener-Policy`
and `Cross-Origin-Embedder-Policy` headers on the top-level page. chess.com does
not send them, and a userscript cannot add response headers. Single-thread NNUE is
the ceiling, and it is the same engine the analysis board shows when you open it
locally.

Why the wasm failed for three releases is documented in `src/50-engine.js`: the
build derives its wasm URL from `self.location.href` plus a content hash, so the
request is `https://www.chess.comhttps://www.chess.com/554211df-…`. A shim that
matched on `.wasm` never saw it; the current shim answers every request that is
not the engine's own script with the mirror bytes.

## 2. What fair-play systems can see

Chess.com publishes the shape of its process, not the model: games are analysed
and accounts are closed in bulk (the fair-play page reports ~314,000 closures in
one quarter and ~105,000 per month), with human review before closure
([chess.com/cheating](https://www.chess.com/cheating),
[Fair Play Policy](https://www.chess.com/legal/fair-play)). Two categories of
signal follow from that, and they are not equally hard to beat:

- **Statistical**: move quality against the player's own history, centipawn loss,
  engine-correlation scores, and the timing of moves. This is what the pacing in
  `src/60-analysis.js` is built for: a window per account, a floor set by the
  opponent, the gap between the top lines, and a rare second thought.
- **Client-side**: whether the events that produced a move were real. A userscript
  dispatches `PointerEvent`s, and `event.isTrusted` is `false` for every one of
  them ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/Event/isTrusted)).
  There is no API a page script can call to mint a trusted event. If chess.com
  checks that flag on move input, the only workaround is driving the browser from
  outside the page (extension with `chrome.debugger`, CDP, or Playwright), which is
  exactly what `nitro-wraith` does for typing and what this userscript cannot do.

What the script does about the ambiguity: it never plays the move the user is
about to make (a pointerdown outside the panel defers and then stops it), it
paces against the opponent, and it stops when the turn cannot be read instead of
guessing. What it cannot do is make its own input plausible to a check that asks
the browser for provenance.

## 2b. The account is the anchor, and the clock picks the class

Chess.com publishes one rating per time class, and the endpoint is readable from
a chess.com tab: on 2026-11-25 an injected script on `www.chess.com` fetched
`https://api.chess.com/pub/player/hikaru/stats`, got HTTP 200 with
`type: "cors"`, and read `chess_blitz.last.rating = 3450`
([Published-Data API](https://www.chess.com/news/view/published-data-api)).
The response does not carry an `Access-Control-Allow-Origin` header visible to
JS, which is normal: CORS response headers are not on the safelisted list, so
`headers.get` returns `null` while the request still passes.

Which class applies is decided by the clock on the board, not by a setting: the
peak clock seen in the game maps to bullet (below 3 minutes), blitz (below 10),
rapid (below 30) and daily. That is why the same account can be anchored at 1650
in rapid and 1500 in bullet. The anchor is the account's own number, and
`effectiveElo` lets the engine drift at most 75 below and 25 above it; a
published 1400 can no longer be told to play like a 2000 by a knob, and an
account with no readable rating falls back to the manual target and then to 1500.

Why anchor at all: chess.com says its system weighs "over 100 gameplay factors"
and closes about 85% of cases automatically
([chess.com/cheating](https://www.chess.com/cheating), June 2025), and the one
comparison such a system always has is the account's own history. A player who
suddenly scores two rating bands above their published level is the least
defensible pattern there is.

Timing follows the same logic. The largest public study of human think time - 519
million moves from 12.49 million Lichess games - shows time spent tracks the
value of computation in the position: people think longer where the position is
sharp and shorter where there is only one move
([Russek et al. 2025](https://cocosci.princeton.edu/papers/RussekThinking2025.pdf)).
A model trained on human games allocates more time in the early middle game
(plies 2-30) than an engine does
([Rheude et al. 2021](https://ml-research.github.io/papers/rheude2021time.pdf)).
So the delay here moves with the gap between the top two lines, checks, captures,
the phase, the time control and the account's own learned median, and a forced
move is played almost at once. A long session also drifts 2% slower per hour,
capped at 6% after three hours - the same time-on-task effect the typing model in
`nitro-wraith` carries. A fixed window is the part that looks like a clock.

## What the clock says, class by class

Measured from the public archive in October 2026: 328 bullet and blitz games gave
medians of 0.70 s and 1.60 s per move. The rapid ladder was not in that sample,
so it was measured separately from the October rapid leaderboard - the top 50,
every fourth player, one month of games: eight of twelve had rapid games, 3,000+
rapid moves in total, and the median of their per-game medians was **4.3 s**
(spread 2.0-13.5 s). The default stays at 5.5 s for a fresh profile because that
sample is the strongest end of the ladder, and the leaderboard's `time_class`
values confirm the boundaries the code uses: 60 s and 30 s games are bullet, 180
and 300 s are blitz, 600 and 900 s are rapid.


## Eight hours of nothing to look at

A tab left alone all night is a log with no reader: every decision was already
made, and the state at dawn is one line. That is why the last five transitions
are kept rather than the current warning — a warning is overwritten by the next
one, and the interesting one is usually the oldest.

The cap is five because the panel is 322 px wide: two lines fit under the foot,
the rest live in the tooltip. Repeats are collapsed, because a retry loop can
fire the same reason every four seconds and would otherwise erase its own
history.

## The night outlives the tab

An in-memory history has a hole a user would find in a week: the update
checker itself reloads nothing, but a Tampermonkey update, a laptop waking from
sleep with a discarded tab, or a `chess.com` navigation all start the script
again — and the log with it. The five entries are therefore written per account
under `chess-wraith-history-v1:<user>`, cleared when the list is empty, and
capped on read as well as on write: storage is shared with everything else on
the origin, and a hand-edited value must not paint 200 lines into a 322 px
panel.

Dates matter once the list survives midnight. A line from 23:40 shown as
`23:40` next to a line from 00:10 reads as "twenty minutes ago" when it is a
day older, so anything not from today carries `DD/MM`.

## A limit that resets itself is not a limit

The defaults are 15 games and three hours, and until 1.28.0 both counters lived
in `state`: `gamesPlayed` and `sessionStart` were rebuilt on every page load.
That made the limit advisory. A Tampermonkey auto-update — which this script
checks for every six hours — reloads nothing by itself, but the update prompt
the user accepts at 03:00 does, and the account starts a brand-new 15-game
allowance. The same applies to a discarded tab restored by the browser.

The fix is a small stored object `{startedAt, games}` per account. It is
resumed only while the elapsed time is inside the configured limit, so a tab
opened the next morning is a new session rather than a 19-hour one; a start
time in the future (a clock that jumped) is treated the same way. Turning auto
play off clears it, and so does the limit firing: tomorrow should not inherit
yesterday's exhausted run.

## The engine floor is a wall, not an opinion

Stockfish's option table is explicit (`src/search.h`, current master):

```
constexpr static int LowestElo  = 1320;
constexpr static int HighestElo = 3190;
```

`UCI_Elo` is registered with those bounds in `src/engine.cpp`, so `setoption name
UCI_Elo value 900` is clamped by the engine itself. Anything under 1320 is played
at 1320 whatever the panel says. The script used to clamp silently: a 900-rated
account was told the engine was aimed at 900.

A live probe of the bundled lite build did not answer a plain `uci` in a bare
worker (twenty seconds, zero messages: the build wants its own boot handshake),
so the 1320 here rests on upstream source, not on a measurement of this artifact.
The clamp is conservative either way: if the shipped build had a higher floor, the
panel would still be telling the truth about a number it cannot request.

## A rating with two games behind it

`/pub/player/{u}/stats` returns `record { win, loss, draw }` next to each
`last.rating`. The games count was being thrown away, so an account with two
rated games was anchored as if the number were stable. Glicko-2, which chess.com
uses, starts a rating at RD 350 and settles it by roughly `1/sqrt(n)` while the
opponents are close and the results even:

```
games  RD   weight  target when the rating is 2100 and the prior 1200
    0  350   0.000   1200
    1  247   0.295   1466
    2  201   0.425   1583
    3  174   0.503   1652
    5  142   0.594   1735
   10  105   0.700   1830
   20   76   0.783   1905
   50   49   0.861   1975
  100   35   0.900   2010
```

Weight is `1 - RD/350`, capped at 0.9 so a prior never disappears entirely, and
below 20 games the panel shows `· prov`. This is a prior derived from the rating
system, not a measurement of chess.com's internal RD: if a class rating is missing
the code still borrows the nearest class as it did before, which the earlier
measurement (37 accounts, 31 of 33 differ by more than 400 Elo between classes)
says is a guess and not a substitute.

## Two models of one archive read it once

Sharing has a price: a boot that cached the archive would keep the openings from
the minute it loaded, and the 20-minute refresh below it would re-read a promise
instead of the archive. The cache therefore lives **15 minutes** (`ARCHIVE_TTL_MS`),
one pacing refresh, and after that the next read is real. Measured in the harness:
two reads inside the window cost one request, a read after 16 minutes costs another.


The pace profile and the repertoire were reading `pub/player/<user>/games/<month>`
independently: two requests per month, and the second one is exactly what chess.com
answers with a 429 (measured threshold: keep >=1.1 s between requests).

`archiveGames(user, offset)` now caches the in-flight promise per month, so both
models await one read and a failed read is dropped instead of poisoning the next
scan. Measured in the test harness: the pace profile reads N months, the repertoire
adds **zero** requests on top. A manual refresh (`force`) clears the cache for that
account so the click still means fresh.

## The probe spends think time like a person does

The restricted search is not free: 70 ms on a warm worker, up to ~400 ms cold. The
first version added that on top of the delay `computeDelay` had already chosen, so
opening moves came out one probe slower than the account's own median — a pace
regression introduced by the feature that was supposed to fix the opening.

Now the delay is reduced by exactly what the probe spent (`spentMs`, clamped to
0..4000, floor still 95 ms), so probe + pause is the same think time as a move
without a probe. Measured in the bundle: `computeDelay(...spentMs: 0)` minus
`computeDelay(...spentMs: 400)` is 400 ms.

The probe's budget follows the clock: `min(400, cfg.moveTimeMs, max(180, 0.6 x
searchBudget))` ms, never under 80.
In a 3+0 game the main search gets 300–700 ms per move, and a fixed 400 ms probe
would have spent most of it on a move the account plays on instinct.

`report()` carries `probe N` next to the repertoire line once a restricted search
has fired, so the panel says out loud whether the account's own move was judged
or only reordered.

The probe also re-enters `scheduleAutoMove` about 70 ms later, which is long
enough for the board to have moved on. That function now refuses a `result` whose
`fen` no longer matches the board: a move computed for one position is never
armed for another.

## The account's move gets its own search

1.48.0 could only reorder the moves the engine already had. The signature line
of the measured account proves the hole: after 1.e4 e5 it plays **2.Ne2 in 9 of 9**
games, and a MultiPV 4 search at that position answers Nf3 / Nc6 / Nc3 / Bc4
territory — 2.Ne2 is not on the table at any price, so the tree was silent in
exactly the case that matters.

`probeOpeningMove` asks a second, restricted question: `go depth 12 movetime 400
searchmoves g1e2` (MultiPV forced to 1, since a restricted search has one line).
The answer is merged into the main result as a normal candidate flagged
`opening`; the slack for it is `slack + 70` cp and the eval spread is 3x the
normal one, because in the opening the evidence is the account's record, not the
eval. A probed move that loses more than that is not played at all.

Table weights were also compressed: `0.2 + 4.5 * share` turned a 60-of-60 habit
into an 89 % pick. `0.02 + share` turns it into 95 %, and a 60/40 habit into
60/40, which is what the shares mean.

## The repertoire is a tree, and above four plies the tree is thin

1.47.0 read only the first move, so the third was the engine's again. Reading
the whole opening from the same archive (last 60 games of `aloka_27`, 167 games
in the month) gives a tree keyed by the moves that lead to a position:

| plies before the account's move | nodes | nodes with ≥2 games |
|---|---|---|
| 0 (its first move) | 1 | 1 |
| 1 | 4 | 4 |
| 2 | 7 | 6 |
| 3 | 16 | 4 |
| 4 | 19 | 7 |
| 5 | 20 | 6 |
| 6 | 24 | 4 |
| 7 | 26 | 3 |

117 nodes from 60 games, and the deep ones are single samples: above four plies
the account's own record stops being evidence. That is why a node needs two
games and why an unknown prefix falls back to the deepest node that does exist.

Where the tree does bind it is unmistakable: after 1.e4 e5 this account plays
2.Ne2 in **9 of 9** games, and after 1.e4 e5 2.Nf3 it answers 2...d6 in 9 of 9.
No engine picks 2.Ne2.

**The limit that keeps it honest:** the tree only reweights the moves the engine
already put on the table (MultiPV 4). A signature move the search never
considered is not forced, because the strength envelope is not negotiable. So
the tree shapes the order of its own candidates, it does not override them —
after 1.e4 e5 the engine's list is Nf3/Nc6 territory and 2.Ne2 loses to it.

## A reply is an answer, not an average

The repertoire shipped in 1.46.0 had a modelling bug: black's moves were
averaged over every white first move. Measured on a real 1631-blitz account
(`aloka_27`, `games/2026/10`, 167 games):

| white plays | the account answered | share |
|---|---|---|
| 1.e4 | e5 | 93 % (n=42) |
| 1.d4 | d5 | 89 % (n=27) |
| 1.Nf3 | b6 | 60 % (n=5) |

Marginal over the same games: e5 56 %, d5 32 %, b6 11 %. The average would
answer 1.d4 with e5 — a move this player never chose against 1.d4. The same
account as white played 1.e4 in **60 of 60** games (100 %).

The black table is now keyed by the move it answers, in UCI because that is what
the tracker reads off the board: `blackByFirst['e2e4'] = { e5: 0.93 }`. A first
move faced fewer than twice is left to the engine, never to the average.

## The repertoire only loaded where there was a clock

`syncPaceProfile` returns early without a clock, because a pace needs a time
class. A bot game has none, so on `/play/computer` — the page auto-play exists
for — the repertoire never loaded and the picker stayed uniform. `syncRepertoire`
reads the same archive for the first moves only: one request per account per six
hours, cached under `chess-wraith-repertoire-v1:<user>`, with the same
20-minute backoff when the month is empty.

## A repertoire from the account's own games

The opening picker was a dice roll with a good excuse: four near-equal engine
lines, weights from the centipawn loss, and the only anti-repeat rule multiplied
the repeated first move by 0.28. Measured over 400 draws on the start position
with `e2e4, d2d4, g1f3, c2c4` within 20 cp: **26 % / 26 % / 26 % / 23 %**. With
`repeatUci='e2e4'` that move fell to **12 %** — a player who changes first move
seven games out of eight is rarer than one who keeps it.

The archive the pace reader already downloads carries every PGN, so the
repertoire is free: `repertoireFromGames()` counts the first move of the last
60 games per colour and hands the shares to `chooseMove`. Checked against a real
public archive (hikaru, `games/2026/11`, 486 games):

| side | first moves read |
|---|---|
| white | e4 39 %, c4 39 %, d4 18 %, e3 4 % |
| black | c5 38 %, d5 28 %, Nf6 16 %, g6 13 % |

Two things that had been assumed are now measured. A repertoire has *shares*,
not one move: 39/39/18 is what a real player looks like, not 100/0/0. And the
first move is not the place for diversity — the anti-repeat rule made the
script *less* human, so it now stands down when the move is one the account
actually plays that often (share ≥ 0.3).

With the shares in play the same 400 draws land at roughly **55 % / 25 % / 12 % /
8 %**, which is the account's own distribution with the engine's eval as a tie-
breaker. An account that never played these lines gets the old uniform draw.
## The panel was naming the engine from memory

Asked directly over UCI in the browser (2026-11-26, the shipped tag), the
vendored worker answers:

```
id name Stockfish 19 Lite WASM
id author the Stockfish developers (see AUTHORS file)
uciok
```

The panel printed `Stockfish 19 NNUE`, a constant in `50-engine.js`. The family
was right, the build was not: the string it reports is the **Lite WASM** port,
and the net is the lite-single one. Nothing broke, because this tag ships that
build — but the label was a promise nothing checked, and the release that serves
a different binary would have kept claiming 19.

`engineLabel()` now parses the `id name` line, so the panel and the report say
what the engine says. The JS fallback keeps its own name: it is the 2019 build
whatever number it carries.
## The search was paid for twice

The delay is meant to be the interval between the opponent's move and ours. It
was armed *after* the engine answered, so the real interval was search + delay:

| class | account median | search (measured) | real interval | error |
|---|---|---|---|---|
| bullet | 0.70 s | 0.12-0.72 s | 0.82-1.42 s | **+17 % to +103 %** |
| blitz | 1.60 s | 0.12-0.72 s | 1.72-2.32 s | +7 % to +45 % |
| rapid | 5.50 s | 0.12-3.0 s | 5.62-8.50 s | +2 % to +55 % |

The search numbers are the ones measured for the depth cap (121 ms at depth 14,
715 ms at 22 with a 700 ms budget, 3014 ms at 22 with a 3000 ms budget). The
error is not cosmetic: in a 40-move bullet game the extra 0.7 s per move is 28 s
of clock, which is the whole increment.

`visibleDelayMs(target, spent)` now returns what is left of the target after the
search, with a 120 ms floor so the click is never instant. The report prints both
numbers — `last delay 1600ms · search 715ms` — so the interval can be read off the
panel instead of inferred.
## The depth cap was the strength ceiling, and it did not follow the account

Measured 2026-11-26 in the browser with the bundled engine, MultiPV 4, on a
normal Italian middlegame (`r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b`):

| budget | cap | search stopped at | depth | move |
|---|---|---|---|---|
| 700 ms | 14 | **121 ms** | 14 | g8f6 |
| 700 ms | 22 | 715 ms | **16** | f8c5 |
| 3000 ms | 14 | **218 ms** | 14 | g8f6 |
| 3000 ms | 22 | 3014 ms | **21** | f8c5 |

Two things follow. First, the cap is what stops the search, not the clock: the
engine finishes depth 14 in a sixth of the time it is given and then plays the
move depth 14 found. Second, the move is different — g8f6 against f8c5 — so the
cap is not cosmetic, it changes what the account plays.

`depthForAccount(base, elo)` now adds one ply per 100 points above 1500, clamped
to the engine's own 22. A 1425 account keeps 14 and pays nothing; a 2200 account
gets 21 and spends the budget it already had.
## The three numbers a report needs, and the ones it had

Measured on 2026-11-26 with 1.41.0 in the browser:

| Claim | How it was measured | Result |
|---|---|---|
| a scan is cheap | 50 × `ChessWraith.scan()` on a 17-piece game page | **1.8 ms** per scan, of which 0.01 ms is listing the pieces and 0.04 ms reading their boxes |
| the script survives the other pages | booted 1.41.0 on `/analysis` and `/play/online` | board found, engine `Stockfish 19 NNUE`, no warning, **0 uncaught errors** |
| the opening is not a book | 400 draws of `chooseMove()` over four opening lines | d2d4 26 %, e2e4 26 %, g1f3 26 %, c2c4 23 %; with `repeatUci = e2e4` the same move drops to **12 %** |

The report line is now the whole chain — `rating 1480 rapid · rival 1000 · form 0 ·
effective 1425 (default)` — because "effective 1374" cannot be checked by anyone
without knowing what it was anchored to. A test boots the script, waits for both
the rival and the account rating, and asserts every link.
## What the five public scripts actually are

Read from the published source on 2026-11-26 (greasyfork `/code`), not from
their descriptions:

| Script | Version | Where the move is computed | Account rating | Persistence |
|---|---|---|---|---|
| Auto Move 548147 | — | local Stockfish | no | none |
| Bot v2.1 550809 | — | local engine | no | none |
| Chess Assist 603538 | — | local engine | no | none |
| OmniChess 586665 | — | local engine | no | none |
| Dual engine 526240 | 7.0 | **remote** (`GM_xmlhttpRequest`, Stockfish 19 + Patricia 5.1) | no `pub/player`, no `rating`, no `setoption`, so the strength cannot follow anyone | no `localStorage` |

Measured by counting the source: 526240 has 12 mentions of Patricia, 2 of
`GM_xmlhttpRequest`, 11 `setTimeout`, 17 `delay`, one `Math.random`, and zero of
`UCI_Elo`, `setoption`, `pub/player`, `rating` or `localStorage`. Its licence
forbids modification and redistribution. In other words: the position leaves the
browser, and the engine cannot be told who it is playing.

chess-wraith 1.41.0 keeps the engine in the tab (`@grant none`, no network for
moves), pins `UCI_Elo` to the account, and stores per account.
## The rating had three names and the script knew none of them

Census on two real pages, 2026-11-26 (`/game/live/168072860134` and
`/play/computer`), counting what `readOpponentRating` looked for:

| Selector | game page | vs computer |
|---|---|---|
| `.user-tagline-rating` | 0 | 0 |
| `[data-cy="user-tagline-rating"]` | 0 | 0 |
| `[data-user-block-part="rating"]` | 0 | 1 (`(300)`) |
| `[class*="user-rating"]` | 0 | 1 |
| `.player-top` / `.player-bottom` | 1 / 1 | 0 / 0 |
| `.player-row-top` | 0 | 1 |
| `.clock-component` | 2 | 0 |

So the rating reader was aimed at a name that no page uses, and the clocks —
which are correct — sit in `.clock-component`, inside `.player-top` on the game
page and nowhere on a clockless bot game. The reader now walks the opponent's
player container (`board-layout`, `player-top/bottom`, `player-row-top/bottom`),
looks for the rating under all three names, and only then accepts a lone
`(1234)` tag inside that container. A page that hides ratings (signed out) still
returns `null`: unknown is not 1500.
## The default never ran

`state.effectiveElo` was only resolved inside the rating callbacks. A signed-out
tab, or an account whose profile request comes back 403/429, never reached them,
so the value stayed `null` — and the search falls back to `cfg.targetElo`, which
is `0` by default. The engine then clamps 0 to its own floor: an account-less tab
played at 1320 while the panel documented 1500, and a manual target typed into
the panel did not apply until the next rating fetch.

Resolved once at boot and again whenever settings change. The boot test removes
the navbar name, makes the stats endpoint answer 404, and asserts the strength is
1500; before the fix it was `null`.
## The strength follows the account, and keeps following it

`effectiveElo` has always been anchored to the account: `base` is the published
rating in the class the clock says, the ceiling is `base + 25`, the floor is
`base - 75`, and a stronger opponent cannot pull it up past that ceiling. What
was missing was time. Two things:

- **Form.** One strength for a whole night is its own fingerprint. Each game now
  carries a deterministic offset in ±30 points, keyed by `account:gameNumber`, so
  the same game always asks for the same strength and the next one differs. It is
  applied inside the envelope and only when an account rating exists.
- **The anchor moved while the tab was open.** The profile cache is six hours
  (`RATING_TTL_MS`) and nothing refreshed it mid-session, so a night of wins was
  played at the rating the account had at boot. `ratingRefreshDue` re-reads the
  profile at game boundaries after three games and twenty minutes, and the panel
  keeps working while the fetch is in flight.

Measured with `effectiveElo` and the five form offsets -30/-15/0/+15/+30
(min..max asked of the engine):

| Account | vs 200 lower | vs same | vs 200 higher |
|---|---|---|---|
| 1200 | 1245..1245 | 1300..1345 | 1315..1345 |
| 1400 | 1325..1360 | 1395..1425 | 1395..1425 |
| 1800 | 1725..1760 | 1795..1825 | 1795..1825 |
| 2400 | 2325..2360 | 2395..2425 | 2395..2425 |

No row exceeds `account + 25`: against a stronger opponent the script plays its
own level and loses more often, which is the trade a legitimate account makes.
Below 1320 the engine clamps at its own floor (the 1200 row reads 1245 because
`base` clamps to 1320 and the window is `-75`); the compensation there is the
wider slack, 84 cp for a 900-rated account.
## The archive page has no move list at all

Probed 2026-11-25 on `https://www.chess.com/game/live/168072860134`, signed out:

| Selector | Nodes |
|---|---|
| `wc-simple-move-list` | 0 |
| `wc-move-list` | 0 |
| `.move-list` `.node` `[data-ply]` `.vertical-move-list` | 0 |
| any element whose text starts `1.` | 0 |
| custom elements other than `wc-chess-board` | 0 |

The archived game page renders the result, the clock and the buttons, and no
move list in the light DOM. So `readPlyCount` returns `null` there — not because
the selector is wrong, but because there is nothing to read. That makes the
`ply < 2` guard from 1.35.0 inert on exactly the page where the score is read.

A finished game also cannot end on the starting position: chess.com aborts a
game that never really started, and aborted games are not scored. So the stale
dialog guard now leads with the board itself — `placement === Chess.START_PLACEMENT`
is a no-count — and keeps the ply check for pages that do expose a list. The
regression test for the score fixture had to move two pawns: a start-position
fixture under a finished dialog is a state chess.com never produces.
## The snapshot never knew which side we were on

`tracker.updateFromDomSnapshot(grid, hints)` reads `hints.flipped` and
`hints.plyCount` to parse the board, and `getSnapshot()` returns the *position*
— a live snapshot's keys are exactly:

```
grid placement turn castling ep halfmove fullmove turnSource fen
uciMoves turnCertain changed lastMoveUci
```

No `flipped`, no `plyCount`. Every caller downstream asked the snapshot
nevertheless: `mySide(state.snapshot.flipped)` answered `'w'` for every game,
and `resultCounts(... ply: snapshot.plyCount ...)` never saw a move list at all.

For a game played as Black that is a wrong clock, a wrong turn gate and, since
1.36.0, a wrong score: the dialog says `Black Won`, the script believes it is
White, and records a loss. The fix is four fields: the snapshot boot keeps is a
shallow copy of the tracker's with the two view facts re-attached. The
regression test flips the board and reads the dialog, and fails by name
(`the snapshot knows the board is flipped`) when the copy is removed.
## The selectors were wrong

Everything about the game-over dialog in this repo was invented, and it was
wrong. A real finished game, read from the DOM on 2026-11-25:

| Selector in this repo | On the real page |
| --- | --- |
| `.game-over-modal` | absent |
| `.game-over-modal-content` | absent |
| `.game-over-header-component` | absent |
| `.game-review-buttons` | absent |
| `.board-modal` | absent |
| `.game-over-modal-shell-container` | **400×163, visible** |
| `.board-modal-component` | **400×163, visible** |
| `.game-over-modal-header-component` | **400×75, flex, visible** |

When the repo's names match nothing on the page, `isGameOverDom()` answers
`false` for a game that has just ended — no rematch, no result — and 165 tests
agreed with it, because every fixture was built from the same invented names.
That is what a fixture is for and that is exactly how it lies.

Two more things the real page settled:

- The title names the **colour**, not the player: `Black Won` / `by checkmate`.
  A name-only parser returns `null` there (or worse, a loss for the side that
  actually won), so the parser now maps `white`/`black` against the colour we
  are playing. That also works signed out, where there is no account name.
- `textContent` glues *every* sibling block, not just a header and a capitalised
  button: the real dialog reads `tester wonby checkmate`. The case-boundary
  trick from 1.34.0 missed this one. `innerText` has the line breaks a reader
  sees, and a leaf-walking fallback gives jsdom the same shape.

`isGameOverDom()` also stopped asking only about the element's own
`offsetParent`: the real header is `position: relative` inside a fixed overlay,
so it reported a 400×75 modal as hidden.
## The name next to the verb

1.34.0 decided a result by asking whether the account's name appeared in the
dialog. Both players appear in that dialog — the header shows the winner, and the
player rows show both names and both ratings — so the test was satisfied by the
loser's own name.

    tester 1480 · opponent 1502 · opponent won

reads as a win for `tester` under a substring test. The correct reading is
local: the word attached to `won`/`lost` is the side that verb is about, and it
is the only token in the text that means anything:

```js
const near = /([a-z0-9_-]{2,})\s+(won|lost)\b/.exec(line);
```

That also removes the need for a name-based escape hatch: an empty account name
still returns `null`, and a recognised name still wins only when it is the one
holding the verb.

Second fix in the same function: a rematch paints a fresh board under the old
dialog for a moment, so the same text can be scanned once for the game it
belongs to and once for the one that just started. A game with fewer than two
plies on the board is not that game — chess.com aborts anything that never
reached two moves, so a real result can never be that young. When there is no
move list at all the dialog is all there is, and it is trusted.
## "tester wonRematch"

The game-over dialog is the only place chess.com states a result, and it states
the *winner*, not the outcome: "tester won", "tester won by resignation", or a
bare "Draw". Turning that into a session score needs three decisions:

1. **Whose name.** The dialog says who won, and `#user-username-component` says
   who we are. A name we do not recognise returns `null` rather than assuming a
   win; a wrong score is worse than no score.
2. **Glued text.** `textContent` concatenates sibling blocks without a space, so
   the header and the Rematch button arrive as "tester wonRematch" and a strict
   `\bwon\b` never matches. A space at the lower→upper case boundary is what the
   page looks like to a reader, and it is what the parser inserts.
3. **Counting once.** A dialog that survives into the next scan, or a rematch
   where the old modal lingers, would count the same game twice. The result is
   tagged with the game number that produced it and ignored while that number
   has not changed.

The first attempt at this scored zero because `resumeSessionState()` runs twice —
once at boot and again when a late account name is adopted — and the second call
assigned the stored session's empty results over a score that had just been
counted. It now adopts the stored results only when the session was actually
resumed, the same shape as the `Math.max` already guarding the game count.
## Silence is a failure

The first version of the backoff only covered a fetch that threw. Three other
ways for the engine to be dead had no owner:

1. **A worker that spawns and never says `uciok`.** The handshake deadline ran,
   printed `engine did not answer uci` and stopped. The obvious causes — a page
   that blocks blob workers, a wasm compile that dies — are not network errors,
   so no retry ever happened.
2. **A crash cluster past its second rebuild.** `#recover` returned early once
   `recoveries >= 2`, by design, to stop a boot loop. It stopped everything else
   too, and the engine stayed dead behind a single line.
3. **The fire-and-forget spawns** in the NNUE fallback (`.catch(() => {})`)
   swallowed a failed fetch whole.

All three now end in `#scheduleRetry`, and a `readyok` resets the ladder either
way. The rule is one sentence: any path that leaves the engine unable to answer
has to have a timer attached to it.

Worth recording from the tests: the harness seeds an NNUE-skip entry with
`mirror: 'v0.0.0-test'`, but `nnueSkipActive` requires the mirror to match the
pinned URL, so the seed was inert and the engine booted NNUE. The first two
assertions failed because they waited 4 s for a 6.5 s deadline — the test was
exercising the wrong branch and passing the right vibe. It now pins the skip with
`ENGINE_MIRROR` before boot.
## Offline at boot used to be permanent

`#bootInner` had one failure path nobody had taken: if both the NNUE fetch and
the JS fallback fetch threw, the promise rejected, the caller swallowed it, and
`mode` stayed `'offline'` until the tab was reloaded. On a laptop that is the
normal ending of a Wi-Fi blip — and with AFK armed, eight hours of nothing.

Two things were wrong in that path.

1. **No retry.** Boot happens once. It now schedules 5 s, 20 s, 60 s, then every
   five minutes, and a `readyok` resets the ladder. A genuinely offline machine
   pays a timer every five minutes; a machine that came back plays.
2. **A network blip was remembered as a broken build.** `rememberNnueSkip()`
   wrote seven days of `NNUE_SKIP_TTL_MS` on *any* NNUE failure, including
   `TypeError: Failed to fetch`. One bad minute of Wi-Fi downgraded every load for
   a week, silently, to the 2019 build. The skip is now written only when the
   fallback also fails to fetch or the error is not a network error (5xx counts as
   network; a 404 does not — that is a real verdict about the mirror).
## Hide is not stop

`panel.toggleHidden()` sets `style.display = 'none'` and flips a boolean. Nothing
in the play path reads that boolean: `grep panel\.hidden src/` returns the panel
itself and one line in `panicStop`. So a hidden panel with auto-play armed is a
script still playing at full speed behind an empty corner — which is the exact
shape of the moment someone walks into the room.

`Alt+Shift+S` therefore does the work hiding does not: auto-play off,
`autoPlayOnLoad` off, `autoRematch` off, the search cancelled, the move and
rematch timers cleared, and only then the panel hidden. It writes a `panic stop`
line to the per-account history, so the next person to open the panel can tell
the difference between 'it never played' and 'it was stopped'.
## Timers in a hidden tab

What is documented: Chrome has throttled timers in hidden pages since 88, in
stages — a 1 s alignment, then chained timers (more than five deep) to 1/minute,
then after five minutes hidden a budget of one wake-up per minute. Chess.com
does not need a page timer to keep a game clock: the clock is server-side, so a
batching tab loses games, not frames.

What is *not* documented: whether a dedicated worker's intervals are batched on
the same schedule. The claim ``worker timers are exempt`` is repeated by
practitioners and contradicted nowhere official, so it is used here as a
best-effort mitigation and not as a guarantee. The guarantee is the lag check:
`throttleDecision` sees a 2 s tick arrive a minute late and says so, whether or
not the worker survived the batching.

## Low clock is not an edge case

57,340 moves from three blitz leaderboard players in October 2026 (Hikaru,
jefferyx, Andreikka), read from the `%clk` comments of their public PGN:

- median clock at a move: **53.7 s**
- **2.6%** of moves are played with under 5 s left
- 6% under 10 s, 23.8% under 30 s

At roughly 40 moves of your own per game, that is about one move per game inside
the window where the old `movetime * 6 + 6000` deadline (10.2 s for a 700 ms
search) could outlive the flag. The budget assumes a full clock; the clock is
what actually runs out.

## What a rebuild costs

Measured in the live tab on the analysis page, three times in a row, each one
after `destroy()`: the NNUE worker is ready again in **206, 205 and 306 ms**,
counting the shim fetch and the wasm compile. That is the number 1.19.0 needed:
a recovery fits inside a bullet move, so rebuilding on the spot beats waiting out
a 6–40 s search budget for an answer that is never coming.

## Most games end without moving a piece

661 games from the October 2026 rapid leaderboard, sorted by how they ended:
318 resignations, 195 flags, 5 agreed draws, 3 abandonments — **521 of 661, 79%**,
end on a board that does not move. The last ply is the opponent's: they resign,
their clock runs out, and the pieces stay exactly where they are. Any code that
only notices a game over when the position changes misses four endings in five,
which is what `runScan` did until 1.18.1: the modal was read inside the
`if (changed)` branch, so those games never armed a rematch.

## The archive API has no free lunch, but it does have a serial lane

The PubAPI documentation is explicit: *"Your serial access rate is unlimited. If
you always wait to receive the response to your previous request before making
your next request, then you should never encounter rate limiting."* Parallel
requests may get `429 Too Many Requests`, and *"if we detect abnormal or
suspicious activity, we may block your application entirely"*
([published-data-api](https://www.chess.com/news/view/published-data-api)).

That sentence shaped the cache: the pace sync asks for one month, waits, then
asks for the previous month, so it is serial by construction, two requests per
account per six hours, and a `429` is written down with a twenty minute backoff
instead of being retried. Before 1.9.0 that backoff was dead code: the reader
rejected entries without `at` before it looked at `retryAt`.

## The pace anchor is measured, not invented

`%clk` is written on every move of a finished chess.com game, so a public
archive is a record of exactly how long the account thinks. Measured on 328
games from three 2700+ accounts (`magnuscarlsen`, `alireza2003`, `gukesh_d`,
2026-08/10):

| Class | Moves sampled | Median | p25 | p75 | p90 |
| --- | --- | --- | --- | --- | --- |
| bullet | 13,158 | **0.70 s** | 0.40 | 1.30 | 2.30 |
| blitz | 11,290 | **1.60 s** | 0.80 | 4.30 | 8.90 |

Two things follow. First, a fixed 400-700 ms budget per move is not a
human rhythm, it is a *fast* human rhythm even for a grandmaster. Second, the
distribution is not uniform: p75 is 2.7x the median in blitz and p90 is 5.6x,
because some moves are taken in a second and some take half a minute. The
delays are drawn from a triangular skew and the visual band matches, but the
median is the number that matters, and it belongs to the account.

So the script now reads the same `%clk` stream: last month of the same time
class, the account's own colour only (the opponent's clocks are right there in
the same PGN and would otherwise halve the signal), newest games first, median of
the deltas, 30-move floor, premoves (0 s) and stalls (over 150 s) dropped, cached
six hours per account. Measured on the live archive, own-side median for one
2700+ account is 1.7 s from 1492 moves, against 1.9 s when both colours are
mixed: the mixed number was the *opponent's* rhythm leaking in. That median becomes `baselineMs`
and is used before the locally learned one exists. A 1800 blitz account whose
games average 3 s a move now moves at 3 s from move one, not after ten moves of
defaults.

## What the fair-play policy actually says

chess.com's Fair Play Policy (last updated 2026-03-25) forbids, in its own
words: *"chess engines, software of any kind, bots, plugins, browser extensions,
or any tools that analyze positions during play. We can detect if you are using
any of these programs."* It also forbids tablebases and "automated analysis or
blunder checking of your games in progress". There is no exemption for a
tool that only paces a human move, so the honest reading is that a userscript
that plays ranked games is a violation whatever its pacing. The pacing work
below is about not looking like a machine, not about being allowed.

## Why the lite single-threaded build, and not the strong one

Stockfish.js 19 ships five builds. The multi-threaded ones need the page to be
cross-origin isolated (`Cross-Origin-Opener-Policy: same-origin` plus
`Cross-Origin-Embedder-Policy: require-corp`), and a userscript cannot add
response headers to chess.com: `crossOriginIsolated` is false there and
`SharedArrayBuffer` is unavailable, so `setoption name Threads` does nothing.
The remaining choice is single-threaded full (about 94 MB of js + wasm per page
load) or single-threaded lite (about 1.7 MB). Lite keeps the NNUE net and loses
a few dozen Elo at long thinking times; at 150-6000 ms per move, on one thread,
the difference is smaller than the strength we deliberately leave on the table.
Source: [stockfish.js engine table](https://github.com/nmrugg/stockfish.js/).

## 2c. Move-level detection is now a benchmark, not a vibe

ChessFraud (ACM, 2026) is the first public benchmark for move-level cheating
detection: 505 tournament games where engine use was explicitly logged, plus
12,000 Lichess games with one move swapped for an engine or human-aligned
model suggestion. Its point is that human-aligned models - the ones that play
like a 1800 rather than like Stockfish - complicate detection precisely because
move choice stops separating them from a person.

That is the design our ACPL band imitates, and it is also why the band is not a
defence: the paper trains detectors on the same signal we optimise. Treat the
guard as a way to not look absurd, not as cover.

Chess.com's own [Fair Play policy](https://www.chess.com/legal/fair-play)
(last updated 2026-03-25) forbids "chess engines, software of any kind, bots,
plugins, browser extensions, or any tools that analyze positions during play" and
states "We can detect if you are using any of these programs". Their
[fair-play explainer](https://www.chess.com/cheating) says about 85% of closures
are automated and lists 100+ gameplay factors.

Volume, from the primary source rather than a summary: the
[Fair Play Update for November 2025](https://www.chess.com/blog/FairPlay/fair-play-update-november-2025)
(19 December 2025) reports **126,000 accounts closed in that month** and 16
titled players banned, "relatively consistent with previous months". That is about
4,200 closures a day, which is the number this project's own cost-benefit
argument rests on: the base rate is high enough that a run of clean games is not
evidence of safety, and low enough that most accounts are never touched.

## 2f. The ladder, and where it cannot be measured yet

Same method, three account ratings. Each run is one game; the band is the target
the model was given, the delivery is what the panel measured at the move.

| Account | Band (cp/move) | Delivered | Moves measured | Note |
| --- | --- | --- | --- | --- |
| 133 | 270-320 | 339-343, then **261** | 20, 14 | improvised share 0.71, then 0.93 after 1.82.0 |
| 600 | 200 | 159, then **236** | 20 each | improvised share 0.48, then 0.60 after 1.81.0 |
| 1320 | 60 | **2** | 18 | engine-best opponent; zero improvised moves in the game |

The random opponent is only a stand-in at the bottom of the ladder: it takes
material, which is what a 133 does, and it hands the game over, which is what a
1320 does not. Against an engine-best opponent instead, a 1320 account delivered
**2 cp/move** over 18 plies, against a 60 cp band, with **no improvised move at
all**: the improvisation chance at that band is (60-8)/400 = 0.13, so the game
was 18 near-optimal moves. Two defects fall out of that: the band is unreachable
by construction at the top (13% of moves cannot carry a 60 cp average unless each
costs 460), and the subtraction is self-consistent — both evaluations come from
the same weakened search, so a loss measured against the engine's own limited
view is a lower bound, not the loss against a full-strength reference.

The 600 rung is 20% under its band for a structural reason: only 48% of the moves
are improvised at that rating and the rest are near-best, so the mean is diluted
below the per-move target. Whether to compensate by scaling the per-move target is
a decision for the next release, not a number to invent now.

## 2e. Measured delivery, against two kinds of opponent

Apology first: until 1.70.0 the panel's loss/move was only recorded when the
opponent was slow, because the sample was keyed on `prevSnapshot` landing between
the two plies. Against a fast opponent, 17 improvised moves produced one
measurement. The numbers below are from after that fix.

Two opponents, both on the real analysis board, script driven through synthetic
pointer events on chess.com's handlers:

- **Engine-best**: the position is analysed and the opponent plays Stockfish's
  first choice. It declines most of the material a beginner move offers.
- **Same-level**: the opponent plays a uniformly random legal move, which is a
  stand-in for a 133 account rather than a model of it. It takes material, and it
  takes nothing back.

| Release | Opponent | Plies measured | Delivered ACPL at a 133 |
| --- | --- | --- | --- |
| 1.65.2 | engine-best | 26 | 118 |
| 1.66.0 | engine-best | 26 | 62 |
| 1.67.0 | engine-best | 26 | 105 |
| 1.70.0 | same-level | 16 | 100 |
| 1.71.0 | same-level | 12 | 7 |
| 1.72.0 | same-level | 17 | 32 |
| 1.73.0 | same-level | 14 | 82 |
| 1.75.0 | same-level | 20 | **343** |
| 1.76.0 | same-level | 20 | **339** |

**The measurement changed on 2026-11-27 and the numbers with it.** Everything
above that is labelled "old metric" measured my loss after the opponent's reply,
which refunds the mistake whenever the opponent errs; the ACPL convention compares
the eval before the move with the eval of the position it creates. Two runs of the
new definition at a 133 account: **343 and 339 cp/move**.

Band for a 133 account: 270-320 cp/move. Under the ACPL definition the delivery
is 339-343, inside the band's ceiling rather than a third of it — and the 82 was a
measurement error, not a strength result. What the table does show is the direction of
travel and where it came from: the restricted multi-move search was pricing moves
inaccurately (a candidate priced 293 realised 0), 1.72.0 used the same depth and
1.73.0 verifies each of the three best candidates with a plain full search before
committing, which nearly tripled the delivered number.

Reproducing this needs `?cw=1`, a fake `(133)` rating node, and a loop that
alternates `playNow()` with a random legal move from `ChessWraith.legalMoves()`.
## 2d. The ACPL band is an extrapolation, and the data says so

The band (270-320 cp/move at a 133 account) has no direct dataset behind it. The
nearest public one is a per-band sample of Lichess blitz games analysed in bulk
(`chessanalysis.co`):

| Chess.com band | Games | Average CPL | Blunder rate |
| --- | --- | --- | --- |
| 500-700 | 68,678 | 181.9 | 19.2% |
| 700-900 | 68,203 | 177.2 | 19.3% |
| 800-1100 | 68,351 | 169.0 | 19.0% |
| 1100-1300 | 69,081 | 161.2 | 18.5% |
| 1300-1600 | 66,704 | 155.7 | 18.3% |
| 1600-1800 | 75,412 | 149.7 | 18.2% |

Two things follow. First, every band measured is below 133's 270-320, so the band
is an extrapolation past the end of the data, not a measurement. Second, the
blunder rate barely moves from 600 to 1700 (19.2% to 18.2%): a sample that cannot
separate those two players cannot be used to place a 133. The band stays as a
design parameter, and the review says so next to the numbers it produces.
Source: [chessanalysis.co CPL by rating](https://chessanalysis.co/research/lichess-blitz-accuracy-by-rating).

## What the 2026 public scripts ship, and what none of them does

Read on 2026-11-26 from GreasyFork and GitHub, not from their screenshots:

| | Complete Move Guide (563087) | Chess.com Bot 7.1 (597658) | chess-sniper | Chessvision.ai | chess.com Game Review | chess-wraith 1.58.0 |
|---|---|---|---|---|---|---|
| Move source | local Stockfish, depth 1–25 | Stockfish 16 WASM NNUE | native Stockfish via a Python bridge | its own cloud engine | server-side, after the game | Stockfish 19 NNUE in a blob worker |
| Shown on the board | from/to circles | tactical threats, undefended pieces | no overlay | scans a diagram, not the live board | arrows inside the review page | green move arrow + red reply arrow |
| Follows the account's rating | no | no | no (it is built for maximum strength) | n/a | n/a | `UCI_Elo` + pace + slack, per account |
| Plays by itself | no | yes, with a human delay | yes (snipe targets) | no | no | yes, with measured pacing and AFK rematch |
| Persistence | none | none documented | `config.json` on disk | account | cloud | per-account settings, session, pace, history, reports |
| Tests in the repo | none | none | none | closed source | n/a | 238 node tests, 7 of them boot the whole script |
| Fair-play stance | silent | silent | advertises streamsniping | training tool | official | states the risk and refuses to hide it |

Two things stand out. First, none of the public scripts anchors the engine to the
**account's own published rating**; they either play full strength or expose a
depth slider, so the account's moves do not match the account's history — the one
statistical signal chess.com's fair-play page says it weighs most. Second, the
ones that do play for you have no test suite; chess-sniper needs a native
Stockfish install and a Python bridge, which rules out the one-tab model.

Sources: [563087](https://greasyfork.org/en/scripts/563087-chess-com-complete-move-guide),
[597658](https://greasyfork.org/en/scripts/597658-chess-com-bot-stockfish-16-wasm-nnue-tactical-analysis-reupload),
[chess-sniper](https://github.com/Akira-Development-Team/chess-sniper),
[chessvision.ai](https://chessvision.ai/),
[Game Review](https://support.chess.com/en/articles/8584089-how-does-game-review-work),
[fair play](https://www.chess.com/cheating).

## 2c. The last-move label

Chess.com Game Review names moves from Best to Blunder. Its current classifier
uses expected points, not raw centipawns: 0.02 to 0.05 lost is Good, 0.05 to
0.10 is Inaccuracy, 0.10 to 0.20 is Mistake and 0.20 or more is Blunder. This
script does not model win probability for every move, so the panel does not copy
those cutoffs or call a move "best". It uses the centipawn loss it already
measures: 0-10 clean, 11-25 good, 26-50 inaccuracy, 51-100 mistake, above 100
blunder. The label is a reading of the engine loss, not a Chess.com rating.

Sources: [move classifications](https://support.chess.com/en/articles/8572705-how-are-moves-classified-what-is-a-blunder-or-brilliant-etc),
[Game Review](https://support.chess.com/en/articles/8584089-how-does-game-review-work).

## 3. How this compares with nitro-wraith

| | `nitro-wraith` | `chess-wraith` |
| --- | --- | --- |
| Delivery | Tampermonkey userscript | same |
| Heavy lifting | none (typing) | Stockfish 19 NNUE in a blob worker |
| Input | synthetic `KeyboardEvent` | synthetic `PointerEvent` |
| Account model | per-account pace ceiling from the account's own top speed | published rating per time class + learned pace + opening memory + earned accuracy slack, all keyed by username |
| Session model | queue with breaks, DQ streak handling | AUTO always on, rematch loop, optional hidden-tab keep-alive, hand-on-board stop |
| Tests | 120 files | 888 tests in 120 files (most of them boot the whole script) |
| Release | dispatch, gated by checks | same, plus a version/mirror gate |

Verification differs in one place: nitro-wraith has a canary workflow against
the live site, this repo does not. Both now boot the built userscript in a real
headless Chrome and drive the panel through CDP (`tests/live/run.js`); the live
chess.com board itself is still a manual probe.

## Chess.com userscripts in the wild (2026-12-21)

Checked the public chess.com userscripts on Greasy Fork and OpenUserJS before this
release: Super Chess Bot (quantavil, MIT; Stockfish 19 Lite or Julia 1.1 in a Web
Worker, premove queue, human-like jitter, auto-promotion), Chess.com Bot with
Evaluation Bar (thehackerclient), 0mlml/chesshook (autoqueue, engine arrows,
automove with a min/max move time), Violevo/Chess-Bot and Chess.com Stockfish Auto
Move. All of them lean on engine strength, delay ranges and overlays. None of them
lets the player tune how fast the RGB skin turns its hue, so 1.133.0 adds that:
`rgb: normal` cycles the RGB cycle normal (6 s) -> fast (3 s) -> slow (12 s) in the
Theme card.

## Hands-off PGN archive (2026-12-22)

Compared the free and paid tools in the niche before 1.135.0 (full table and
links in `docs/research/round-1.135.0.md`): A.C.A.S
(<https://github.com/Psyyke/A.C.A.S>), ChessBot
(<https://github.com/bariskisir/ChessBot>), chessbot.dev
(<https://www.chessbot.dev/>), Chess Assist (Chrome Web Store), ChessSolve
(<https://chesssolve.com/>), Chessify (<https://chessify.me/pricing>),
ChessBase '27 (<https://cb27.chessbase.com/?lang=en>) and chess.com's own
engines (<https://support.chess.com/en/articles/9462780-how-do-the-chess-engines-on-chess-com-work>).
The auto-play extensions end the loop at the next game; none keeps a local
archive of finished games with no folder setup. 1.135.0 closes that last manual
step: every finished game is archived per account in browser storage
(`chess-wraith-pgn-archive-v1:<account>`, 40 games / 600,000 characters cap,
duplicates replaced, same-minute names suffixed `-2.pgn`), a previously granted
PGN folder still receives a silent copy, and the Info **PGN archive** card shows
`N games · K KB` with `copy archive`.

## Panel UI pass (2026-12-22)

Read the Vercel Web Interface Guidelines, Lichess and Chess.com analysis board
notes, Chess Compass game review, dark mode contrast guides and dense dashboard
type notes before 1.136.0 (links in `docs/research/round-1.136.0.md`). The old
panel was flat and honest but small: 8-9 px labels, an accent spine on every
card, a thin verdict bar and no single word for the panel state. 1.136.0 turns
it into a scoresheet HUD: a state pill in the header (`playing`, `thinking`,
`paused`, `offline`), a white-on-black eval bar with `white` / `black` ends and
the score in the verdict header, a segmented tab rail with a sliding thumb,
a Theme card with a tools row over seven swatches, 10-13.5 px type, tabular
numbers, 2 px focus rings and a 4.5:1 dark palette. Motion stays on transform
and opacity and stops under `prefers-reduced-motion`.

## Verified auto-update (2026-12-22)

Read the Tampermonkey header and changelog, the GitHub release asset digest
notes and the auto-update security design before 1.137.0 (links in
`docs/research/round-1.137.0.md`). The old updater read the release tag and
`update.json`, but it never downloaded the userscript or hashed it: "verified"
only meant the manifest version matched the tag, and the install link showed
even when it did not. 1.137.0 makes the update fail closed: the highest version
with a real tag manifest wins, the file is downloaded from the tag, and the
size, SHA-256, GitHub asset digest and `@name` / `@version` header must all
match before the pill and the install link appear. Tampermonkey still does the
silent install from `@updateURL` / `@downloadURL`; the verified link is the
fallback. `npm run build` now writes `SHA256SUMS.txt` from the same bytes, and
`tools/ship.js` uploads it with the release.

## Pins, exchanges and the rival scout (2026-12-22)

Read the Lichess analysis aids PR #19037 and its `boardAnalysis.ts` source,
the Chess.com PubAPI help page and Published-Data API announcement, three
opponent scouting tools and open-source Chess.com username readers before
1.138.0 (links in `docs/research/round-1.138.0.md`). Lichess merged pinned,
undefended and checkable-king aids in January 2026 using absolute and
significant relative pins plus a static exchange search. The old Threats card
here counted every attacker and defender: a pinned bishop still held a knight,
a pinned bishop still attacked one, and a king "attacked" a defended pawn. The
loss was one subtraction, not an exchange. 1.138.0 adds `threatPins`,
`threatAttackers`, `threatExchange`, `pinnedPieces` and `threatPinSummary`;
the Threats card gains a `Pinned` row and a hanging piece that is pinned says
so in its title. The rival scout reads the username from the player row
(`cc-user-username-component`, `user-username-component`, compact tagline,
`data-username` or `/member/` links) and builds `scoutFromGames` from the
same public archive as the repertoire: openings as white and black, the reply
to 1.e4 and 1.d4, the weakest line with two or more games under 50%, recent
form and the head-to-head. Archive reads now run one at a time because the
PubAPI allows serial reads and may answer parallel ones with a 429; the scout
is cached per account and rival for six hours.


## Smaller source files, limits doc and the full auto-play cycle (2026-12-22)

The HOME-3 audit asked for three things after the bug fixes: split the two
large source files, add an integration test for the scan -> auto-move -> retry
cycle, and write down the Stockfish WASM limits and the ban risk. 1.139.0 does
all three.

- **Split with no behavior change.** `src/80-panel.js` (4,535 lines) is now
  `80-panel-css.js`, `81-panel-html.js` and `82-panel.js`. `src/90-boot.js`
  (3,585 lines) is now nine fragments from `90-boot.js` to `98-boot.js`, one
  per job: account and state, update check, rematch and retry, status view,
  analysis and auto-move, play, scan and hotkeys, copy and PGN, boot wiring.
  The fragments are joined in order by `tools/build.js`; the built userscript
  was byte-identical after the split (814,096 bytes, checked with
  `node tools/build.js --check` before any other edit). Tests now read the
  fragment list from `tests/unit/fragments.js` instead of repeating it.
- **Integration test.** `tests/unit/auto-cycle.test.js` boots the whole script
  in jsdom and drives the real cycle: the boot scan reads the board, the fake
  engine answers `e2e4`, the move is armed, the click is swallowed, the retry
  ladder runs the first try plus three retries, gives up with
  `the board is not taking moves; retrying`, clears `autoMovedFen`, and the
  next tick arms the same position again. The old bug parked the session
  forever on `autoMovedFen`; this test fails if that path regresses.
- **Limits and ban risk.** `docs/LIMITS.md` says in plain words what the
  engine can do (single-threaded Stockfish 19 Lite WASM NNUE, about 1.7 MB,
  no `SharedArrayBuffer` on chess.com, measured ~776 kN/s, needs WebAssembly
  and a pinned download) and what the account risk is (Chess.com Fair Play
  Policy, 126,000 accounts closed in November 2025, pacing hides nothing).
  README links it from "What it does not do".
- **Release badge fix.** `tools/release.js` now checks and rewrites the
  README `Download-vX.Y.Z` badge too, so it cannot drift from the version
  badge again (it was stuck at 1.136.0 while the script was 1.138.0).

## Threat rings, the Plan row and cheaper repaints (2026-12-22)

Read Chesshook, the Chess.com Smart Assistant script, the Chess.com Highlighter
extension, the Lichess analysis aids and MDN's `requestAnimationFrame` page
before 1.140.0 (links in `docs/research/round-1.140.0.md`). Chesshook and the
Smart Assistant both draw the loose and pinned pieces on the board as rings or
marks, and the Highlighter sells the same idea as a beginner aid. The old
Threats card here was text only: the player had to read `knight c4 (3)` and
find c4 on the board. 1.140.0 adds `overlayRing`, `overlayMarks` and
`drawOverlayRing` in `src/45-overlay.js`: red for your loose piece, gold for
theirs and a dashed blue ring for your pinned piece, with a dark halo under the
colour and a `Threat marks` switch in Tune (on by default). The rings read the
same `threats` object as the card, so the two cannot disagree, and they stay on
the board when the arrows are off.

The arrow shows the engine's best move, but the chooser can pick another move
inside the human band. The new **Plan** row in the Live Session card names the
move AUTO will really play and how long until it plays (`Nf3 · in 4s`), read
from `state.armedMove` while the timer is armed for the current FEN.

`statusView()` runs on every engine info line. It used to run the threat
exchange search, the opening book walk and a full `JSON.parse` of the PGN
archive on every one of them, and the panel repainted the whole DOM each time.
The expensive reads are now kept by their input (FEN and side for threats, FEN
and move list for the opening line, the source object for opening variety, the
raw text for the archive summary and the learned pace samples), and engine
progress repaints at most once per 150 ms while the final result repaints at
once.

## A calmer panel UI pass (2026-12-22)

Read the Raycast design system, the Raycast-like style notes, Mobbin dark
mode screens, Dribbble chess analysis shots, the Chess.com game review
critique and the Lichess analysis board before 1.141.0 (links in
`docs/research/round-1.141.0.md`). The common thread is restraint: a dark
canvas with a lighter card, hairline borders, one accent for the active
control and one solid primary action.

The old panel had the right pieces but the wrong volume. `afk on` was a
solid green fill while `auto paused` was a quiet outline, so the eye went to
a secondary toggle. The history strip read an undefined token and printed in
the panel's ink colour. The footer put the status, the warning and the credit
on one line, and the resize handle covered the end of `made by ezur`. The
RGB speed button wrote `--nt-hue-period` but a later rule hard-coded an 8 s
cycle, so the speed never changed.

1.141.0 keeps the render code and changes `src/80-panel-css.js` plus the
panel markup: a four-step surface ladder (canvas, card, control, inset), one
accent and one solid primary action, quiet chips with a dot for `legit` and a
mono pill for the clock, a bottom dock where the warning wraps to its own row
only when it has text, a spinner on the loading verdict and the loading Next
study band, and an RGB block that animates with `var(--nt-hue-period)`. The
Simple / Advanced switch moves out of the chips row into a mode bar in the
header block: a small switch with a sliding knob, `view` and the current
mode, plus a one-line hint that follows the mode. Simple stays the default
and keeps the eval, the best move, the lines and the copy buttons; Advanced
shows every tab, card and setting; the saved `panelMode` choice still comes
back on reload. At 440 px and below the state pill hides and the chips shrink;
at 380 px and below they shrink again so the row fits a 328 px panel. The
paper tokens are unchanged and the new pieces get paper overrides.

## Candidate arrows, tactic words and move confidence (2026-12-22)

Read Reddit r/Chesscom "Multiple suggestion arrows", the Lichess forum threads
on multiple lines and arrows, Louistuis/chess-analysis-extension, heloIJS/chess-see,
Vladnoflip/live-chess-analyzer, IchNukeDichWeg/Mephisto, SketchDanylo/board-studio
and the Chess.com Stockfish 19 Arrow Overlay before 1.142.0 (links in
`docs/research/round-1.142.0.md`). The Reddit thread is a direct complaint that
the analysis board now shows one arrow for the best move; the Lichess forum
says multiple lines "results in three arrows"; Louistuis puts a score next to
each arrow and spreads labels when two lines share a square; Mephisto ships
"Move confidence" and "Explain moves" that name the tactic and stay quiet when
it cannot be sure.

The board here drew only the best move and the reply. 1.142.0 adds
`OVERLAY_CANDIDATE`, `overlayScoreText`, `overlayLabelBox` and
`drawOverlayLabel` in `src/45-overlay.js`: lines 2 and 3 are drawn thinner in
blue and gold under the best arrow, each drawn arrow gets a small score pill
(`+1.4`, `-0.8`, `+M3`), and a pill that would overlap an earlier one moves to
the other side and stays inside the board. Two Tune switches, `Candidate
arrows` and `Arrow scores`, are on by default and saved with the rest of the
settings. The old call signature keeps the old behaviour and the old
`data-sig` format.

`explainBestMove` in `src/60-analysis.js` now reads what the moved piece
attacks from its new square (`explainAttacks`, `explainTargets`): a safe fork
says `forks the king and the rook` or `forks the two rooks`, a pin made by the
moved piece says `pins the knight to the king`, a piece that was hanging and
is safe after the move says `saves the knight`, a move that defends a hanging
piece says `defends the bishop on c4`, and a capture says `wins the knight on
h3` only when the material stays won after the best recapture. A quiet move
stays quiet. `moveConfidence` reads the gap between the top two lines from the
mover's side: `clear · +1.4 over the second line` from 1.0, `small edge` from
0.4, `close call` below 0.4, `forced mate in N`, or `clear · avoids mate`. The
line sits in the Lines card, so Simple and Advanced both show it. The move
line is kept by FEN, move and mate count in `statusMemo`, so engine info lines
do not rerun the tactic read.

## Move badge, WDL chances and book pacing (2026-12-23)

Read SketchDanylo/board-studio, Louistuis/chess-analysis-extension, the
Chess.com Game Review help pages, the Stockfish UCI docs, the A.C.A.S feedback
thread and a Reddit r/chess thread on the analysis board before 1.143.0 (links
in `docs/research/round-1.143.0.md`). Board Studio puts a chess.com Game
Review-style badge on the move that led to the shown position and spends less
clock on book moves and recaptures; Louistuis shows the win, draw and loss
percentages from the engine's `UCI_ShowWDL` output; the Stockfish docs say
`UCI_ShowWDL` prints `wdl <win> <draw> <loss>` in permille for the side to
move.

The Moves card here already graded every move, but the board never showed the
grade, the engine already asked for WDL and stored `{ white, draw, black }` on
every line while the panel never showed it, and the clock treated a book move
and a recapture like any other move. 1.143.0 adds:

- `OVERLAY_BADGE`, `overlayBadgeBox` and `drawOverlayBadge` in
  `src/45-overlay.js`: an inaccuracy gets `?!` in gold, a mistake `?` in
  orange and a blunder `??` in red, in the top-left corner of the destination
  square, drawn last on top of the arrows and the score pills and kept when
  the arrows are off. `paintBoardOverlay` takes the badge as a tenth argument
  and keeps it in the signature (`|b:<square>:<label>`).
- `statusView()` in `src/93-status.js` builds `moveBadge` for the last move:
  our own move takes the loss from the last move-log entry, the rival's takes
  the measured loss for this position (`lossRecordedFen === snap.fen`). Only
  inaccuracy, mistake and blunder get a badge. A `Move badge` switch
  (`moveBadge`, on by default) sits in the Tune Board card.
- `wdl` in `statusView()` from the top line, painted by `#paintWdl` in
  `src/82-panel.js` as `chances · white 62% · draw 28% · black 10%` under the
  confidence line, from white's side like the eval bar. A line without a WDL
  table says `chances · no wdl from this engine`; no analysis says
  `chances · waiting for the engine`.
- `movePacing(snap, move, bestSan)` in `src/60-analysis.js` returns `isBook`,
  `leftBook` and `isRecapture`; `computeDelay` multiplies the window by 0.82
  for a book move, 1.12 for the first move out of the book and 0.72 for a
  recapture; `scheduleAutoMove` in `src/94-auto.js` passes the flags.

## Why the move was bad, threat arrow and book moves (2026-12-23)

Read the Reddit r/lichess puzzle-mode thread, chessdrive.io's review of the
chess.com app, the chess.com forum thread on stopping blunders, trychessgoat's
safety-check habit, the Reddit r/chess and Lichess forum threads on the threat
arrow, ChessBase Houdini's threatened-squares help, the A.C.A.S usage guide and
the Chess.com Game Review help before 1.144.0 (links in
`docs/research/round-1.144.0.md`). The Reddit thread explains a mistake in
plain words; chessdrive says chess.com is good at saying a move was a blunder
and weak at saying why; Lichess users ask for the threat as a red arrow; the
A.C.A.S guide lists an opening book and move feedback.

The Game review card here listed every flagged move with its cost and the
better move, the Threats card ringed your loose piece and the Session card
named the opening from the offline book. 1.144.0 adds:

- `mistakeWhy(fen, uci, bestUci)` in `src/60-analysis.js`: `allows mate in 1`,
  `leaves the knight on f6 hanging`, `misses winning the knight on h3`,
  `misses the fork on d6`, `misses the pin on b5`, `leaves the knight
  hanging`, `leaves the bishop on c4 hanging`, `misses mate`, `misses mate in
  N` or `misses the promotion`, or nothing. `gradedMoveEntry` keeps the
  position before the move (`fen`), the move (`uci`) and the best move
  (`bestUci`); `gameReview` stores the reason as `why` on the flagged row only
  when it has one; `readReview` and `reportMistakeFeed` keep it; the Game
  review card shows it under the row (`.rfw`) and the Mistakes to review hint
  appends it.
- `threatCapture(fen, side)` returns the attacker square and the loose piece
  square; `statusThreats` keeps it as `capture`; `overlayThreatArrow` and the
  dashed shaft in `drawOverlayArrow` draw a dashed red arrow from the attacker
  to the loose piece, kept with the arrows off and controlled by the Threat
  marks switch; the overlay signature carries `|t:<from>><to>`.
- `openingBookNext(sanMoves, limit)` lists the moves the offline book knows
  from the position; `statusBookMoves` returns `e4, d4, Nf3, c4` at the start,
  `out of book` past the book, `end of book` at a leaf and `–` when there is no
  move list; the Session card has a **Book** row under Opening.

## Retry puzzles from your own mistakes (2026-12-23)

Read the chess.com forum thread "Retry missing in Game Review" (April 2026),
the chess.com forum thread "I was tired of repeating the same blunders, so I
built a tool that turns them into puzzles" (March 2026), Blunder Tutor, Retake,
the Deblunder blunder trainer guide, GuessTheMove.net and the Reddit r/lichess
puzzle-mode thread before 1.145.0 (links in
`docs/research/round-1.145.0.md`). Chess.com removed its retry button and
players miss it; the tools that grew in 2026 all replay the position before
your own blunder, hide the answer, and bring the position back on a schedule.

The Game review card listed every flagged move with its cost, the better move
and the plain reason, and the Drill queue scheduled the leaks of the Study
plan. 1.145.0 adds:

- `fenText` and `uciMoveText` in `src/20-utils.js`; `gameReview` stores `fen`,
  `uci` and `bestUci` on a flagged row when the move log has them, and
  `readReview` in `src/62-report.js` keeps them from storage and drops junk. A
  row from an older game keeps its old shape and stays out of the puzzles.
- `reportRetryPuzzles(list, limit)` in `src/62-report.js` gathers your own
  flagged moves that carry a position, a move and a different best move; the
  id is `<at>:<ply>:<san>:<loss>` and puzzles sort by cost, then newest.
  `reportRetryQueue(puzzles, state, now)` reuses the drill queue's shape and
  `drillMark`: solve advances 1, 3, 7, 14 and 30 days, show answer resets the
  puzzle to due now and counts a lapse. State is saved per account under
  `chess-wraith-settings-v1:retry:<account>`.
- `retryBoardCells(fen, flipped)` turns the FEN into 64 cells and flips for
  black. The **Retry** card in Stats draws them as buttons with the filled
  piece glyphs, marks the selected piece and its legal targets, and on solve
  or show answer marks the best move squares green and the played move square
  red. Clicks go through the rules engine, so only legal moves count. The
  card shows `2 due · 0 scheduled`, the prompt (`find a better move · 3… ·
  blunder · -200 cp`), the board, the message line and `show answer` / `next`;
  the Game review card's flagged rows get a small `retry` button that opens
  the same puzzle in Stats.

## Threat check, the last look before every move (2026-12-23)

Read FlawChess (open source, 2026), chess.utilarium.app "Spot the threat",
Chessyo "Blunder Check", Chessage "What's the Threat?", OptiChess "Chess
blunder trainer", Chessworld "Blunder Check Trainer", Chessalyz Blunder
Prevention Trainer, Sweatpantslife/chesser and the Audit Chess comparison
before 1.146.0 (links in `docs/research/round-1.146.0.md`). All of them build
the same habit: before you move, ask what the opponent threatens. The Game
review card gave the plain reason for each flagged move, the Retry card
replayed the position before your own flagged move, and the Threats card
named the loose pieces on the live board, but nothing drilled the question.

1.146.0 adds:

- `threatCheck(fen, side)` in `src/60-analysis.js`: what the opponent
  threatens in the position where `side` is to move. It reads mate in one
  first (the opponent's legal moves, one that leaves you in check with no
  legal reply), then the opponent's best capture on your side from
  `threatCapture` (the attacker square and the loose piece square). It returns
  `{ kind: 'mate' | 'capture' | 'none' | 'check' }` or `null` when the FEN
  cannot be read. A position where you are in check is not a last-look
  position and stays out of the drill.
- `reportThreatPuzzles(list, limit)` in `src/62-report.js` takes the same
  flagged moves as the Retry puzzles and adds each `threat`.
  `reportThreatQueue(puzzles, state, now)` reuses the drill queue's schedule
  (1, 3, 7, 14 and 30 days on a solve; show answer resets to due now and
  counts a lapse) and saves per account under
  `chess-wraith-settings-v1:threat:<account>`; `drillStateKeyFor`,
  `readDrillStateKey` and `saveDrillStateKey` are shared with the Retry card.
- The **Threat check** card in Stats shows `N due · M scheduled`, the prompt
  (`what does the opponent threaten? · 3…`), the small 8x8 board with the
  position before your flagged move (flipped for black), the message line and
  three buttons: `no threat`, `show answer` and `next`. Click the opponent's
  attacker piece, then its target square (legal targets are marked with a
  dot), or press `no threat` when nothing is hanging. The answer squares turn
  green; a wrong move reads `not the threat · try again (1 wrong)` and a wrong
  `no threat` reads `there is a threat · try again (1 wrong)`. A solved
  capture reads `right! the rook on a8 threatens the rook on a1` and
  `solved · the rook on a1 is hanging`; a mate reads `right! the rook on e8
  mates on e1` and `solved · mate in 1`; a quiet position reads `right!
  nothing is hanging`. The Retry and Threat check cards draw through one
  `#paintMiniBoard` helper.

## Mistake themes, what you repeat (2026-12-23)

Read Audit Chess (comparison page, October 2026), Chessage Insights, Chess
Report, chess-analyzer.com, FlawChess and the classic Lichess / Chess.com
game report before 1.147.0 (links in `docs/research/round-1.147.0.md`). The
2026 trainers all turn a flat list of single errors into a repeated habit:
"Mistakes you repeat: the tactics behind your blunders, mistakes and
misses... missing knight forks in five games is a lesson" (Chessage),
"Mistake themes: your errors ranked by tactic... each one drillable" (Audit
Chess). chess-wraith stored a plain reason on every flagged move since
1.144.0, but the reasons were never added up.

1.147.0 adds:

- `mistakeTheme(why)` in `src/60-analysis.js`: maps a stored reason to one
  of seven named themes: `allows mate in 1`, `misses mate` (also `misses
  mate in N`), `misses the promotion`, `misses a win`, `misses a fork`,
  `misses a pin` and `leaves a piece hanging`. Any other text returns
  `null` and stays out of the themes.
- `reportMistakeThemes(list)` in `src/62-report.js` walks the flagged rows
  of the reviewed games in the filter and counts each theme: moves, games (two
  moves of the same theme in one game count one game), the total centipawns
  lost and the costliest retry puzzle of that theme when one exists in the
  retry queue. Rows sort by count, then loss, then label. It returns
  `{ total, tagged, untagged, rows, label, detail }`; with no flagged moves
  the label is `no themes yet`.
- The **Mistake themes** card in Stats, right under Mistakes to review, shows
  `N themes`, `N tagged · M errors` and one row per theme with the label,
  the game count, the move count and `-X cp`. A theme with a retry puzzle is
  a button: click it and the Retry card opens that puzzle with the answer
  hidden and scrolls into view. A theme without a stored position is plain
  text. With no themes the card says `no themes yet`.

## Blunder check, safe or blunder (2026-12-23)

Read FlawChess, chess-analysis.org (Lwsed), chesser / chessy, Audit Chess,
Chessage Insights, Zeitnot, mychessrating.app, Chess.com Insights and
chessatlas before 1.148.0 (links in `docs/research/round-1.148.0.md`). The
2026 trainers all add a quick judgement drill on your own positions:
FlawChess "Blunder Check" asks you to call each move good or blunder before it
is played, chess-analysis.org asks "Is this move safe?", and chesser asks
"are you sure?" before the answer shows. chess-wraith already had Retry (find
the best move) and Threat check (find what the opponent threatens), but it
never asked the first question at the board. And on the code side, the Stats
render recomputed every report on each paint, even on Live and on every 150 ms
engine repaint, while several reports walk the whole archive and the threat
read calls the rules engine.

1.148.0 adds:

- `reportSafePuzzles(list, limit)` in `src/62-report.js`: builds safe and
  blunder questions from the flagged rows of the reviewed games in the
  filter. A `blunder` row adds a blunder question with the played move
  (`lost N cp` when no reason was stored); any flagged row with a best move
  adds a safe question with the best move and the plain move words (`wins the
  rook on a8 with check`, else `the best move here`). Rows with no position,
  the same move as best, or an unknown label stay out. Half the cap is
  blunders, half is safe moves, the rest fills from the other kind. Each kind
  sorts by loss, then newest game, then earlier ply, then move name; the
  final order is a stable hash of the question id (`safeQuestionOrder`).
- `reportSafeQueue(puzzles, state, now)` in `src/62-report.js`: the drill
  queue's spaced review for the new card: a right answer advances 1, 3, 7, 14
  and 30 days, a wrong pick or show answer resets it to due now. The state is
  saved per account under `chess-wraith-settings-v1:safe:<account>` via
  `readSafeState` / `saveSafeState`. Due questions come first in hash order;
  scheduled ones follow by due time, then hash order.
- The **Blunder check** card in Stats, right under Threat check: `your moves`
  or `N due · M scheduled`, the due count, the prompt `safe or blunder? · 3.
  e4`, a read-only 8x8 board with the move marked from square to square
  (flipped for a black move), the message `pick safe or blunder`, and the
  `safe` / `blunder` / `show answer` / `next` buttons. After a pick the answer
  squares turn green for a safe move or red for a blunder, the prompt reads
  `right! it is safe` / `right! it is a blunder` or `it is safe` / `it is a
  blunder`, and the message reads `solved · <reason>`, `wrong · <reason>` or
  `answer shown · <reason>`. With no questions the card says `no questions
  yet` and `finish a reviewed game with a flagged blunder to build safe or
  blunder checks`.
- **Stats memo**: the Stats render keeps its report results in `statsMemo`
  keyed by the history array, the side filter, the opening filter and the
  archive size line (the short Mistakes to review list still reads the
  filtered rows each paint). A repaint on the same archive and filter reuses
  them instead of walking the archive again, including the threat check read
  that calls the rules engine. The drill queue gets the memoized ten-item
  study plan instead of building a second one. A new game array or a filter
  change starts a new pass.

## Period report and castling habits (2026-12-23)

Read Audit Chess, Chesslord Insights, Zeitnot, Shahmat, Chess.com Insights,
Aimchess and ChessPivot before 1.149.0 (links in
`docs/research/round-1.149.0.md`). Audit Chess lists "Period reports — today,
this week, this month or your last 40 / 100 games against the period before";
Chesslord, Zeitnot and Shahmat all show how your games go when you castle and
when you do not ("Castling: when you castle, and how your games go when you
don't", "your king catches a cold in the center 29% of your games without
castling"). chess-wraith had single-window stats and a five-against-five
accuracy trend, but no period report and no castling read, while the move log
already held our own moves with the SAN the board would show.

1.149.0 adds:

- `reportPeriod(list, size = 10)` and `periodStats(rows)` in
  `src/62-report.js`: the last N games against the N before them. The archive
  keeps twenty games, so the default split is ten against ten; with fewer
  games both halves shrink together and the oldest extra game stays out. Each
  period carries games, wins, draws, losses, score, accuracy, loss per move,
  blunders per game and errors per game; a metric with no sample on either
  side reads null, never zero. Deltas compare the two periods, and a verdict
  word (`better`, `worse`, `even` or empty) counts the metrics that moved past
  their threshold (score 5, accuracy 1, loss per move 5, blunders and errors
  0.2). The label is `last 10 vs 10 before` and the detail names both values
  for every metric that has them.
- The **Period report** card in Stats, right after Form: `last 10 vs 10
  before`, the verdict word colored good, bad or even, and one row per metric
  like `75% vs 0% · +75%`, `50 cp vs 90 cp · -40 cp` or `0 vs 2 · -2`. With
  fewer than two games the card says `two periods` and `–`.
- `castleFromLog(entries, color)` in `src/20-utils.js`: reads our castling
  move from the move log (`O-O` or `O-O-O`, with a check or mate suffix when
  it gives one). A game with no castling move counts as `none` only after ten
  of our graded moves; a shorter game is not a sample and returns null.
  `gameReview` stores `castle` on the review, `gameReport` passes the colour,
  and `readReview` keeps a valid castling read from storage while an older
  review stays null instead of reading as "did not castle".
- `reportCastling(list)` in `src/62-report.js`: how many reviewed games
  castled, short or long, the score when castled and when not, the share and
  the average move number. The **Castling** card in Stats, right after Phases:
  `N reviewed`, `X% castled`, `Castled` (`2 of 4`), `Score castled` (`75%`),
  `Score not castled` (`0%`), `Short / long` (`1 / 1`) and `Average move`
  (`move 6`). With no castling data the card says `reviewed games` and `–`.

## Endgames, punishing and mates (2026-12-23)

Read Audit Chess, FlawChess, Zeitnot, Shahmat and Chess.com Insights before
1.150.0 (links in `docs/research/round-1.150.0.md`). Audit Chess lists an
endgame profile, missed mates and blown wins; FlawChess shows endgame
analytics by endgame type; Zeitnot reports "Punishing: when your opponent
blunders, you punish it 53% of the time" and "Endgames: which ones you reach
and how you score"; Shahmat lists the same endgames card and "Mates: mate in
one found vs missed". chess-wraith had weekday and hour stats, but no endgame
profile, no punishing read and no mate count, while the review already stored
the phase rows, the move log stored our loss on every move and the flagged
rows stored a plain reason.

1.150.0 adds:

- `endgameTypeFromFen(fen)` in `src/20-utils.js`: reads the endgame type from
  a FEN when there are ten men or fewer and the biggest piece is a queen,
  rook, bishop, knight or pawn. Bare kings return an empty string.
  `gameReview` stores `endgame: { type }` from the first endgame entry with a
  valid FEN, or from the final FEN when the game ended in the endgame.
- `gameReview` counts `punish: { chances, punished, gaveBack }` from the
  opponent losses stored on our move log entries: a chance is an opponent
  loss of 100 cp or more, punished is our next move losing 50 cp or less, and
  gave back is our next move being a blunder. `gradedMoveEntry` in
  `src/95-play.js` stores `oppLoss` on our next move when the opponent just
  blundered, and `gameReport` passes `finalFen` from `src/96-scan.js`.
- `readReview` in `src/62-report.js` keeps a valid `endgame` and `punish`
  from storage, allows partial counts and drops junk.
- `reportEndgames(list)`: reviewed games with an endgame, the score, one row
  per type (queen, rook, bishop, knight, pawn) with games and score, and the
  best and worst type with two or more games. The **Endgames** card in Stats,
  right after Castling: `N reviewed`, `X% score`, `Queen` (`1 · 0%`), `Rook`
  (`2 · 75%`), `Bishop`, `Knight` and `Pawn`, with the best row green and the
  worst row red.
- `reportPunish(list)`: games, chances, punished, gave back and the punished
  share. The **Punishing** card in Stats, right after Conversion: `N
  reviewed`, `X% punished`, `Chances`, `Punished` (`2 of 4`) and `Gave back`.
- `mateCounts(flagged)` and `reportMates(list)`: missed mates, allowed mates
  and mate in one from the stored reasons. The **Mates** card in Stats, right
  after Mistake themes: `N reviewed`, `N missed · M allowed`, `Missed`,
  `Allowed` and `Mate in 1`.
- `reviewCsv` appends `endgame`, `punish_chances`, `punish_punished`,
  `punish_gave_back`, `mates_missed` and `mates_allowed`.

## Opening tree and mistake squares (2026-12-23)

Read Audit Chess, Chessenpai, FlawChess, Lumichess and Zeitnot before 1.151.0
(links in `docs/research/round-1.151.0.md`). Audit Chess builds an opening
tree from your own games: "win / draw / loss at every move of the openings you
actually play", and you "walk down a line and watch the win rate... find the
precise point your repertoire starts leaking points". Chessenpai maps your
mistakes square by square: "The squares where your mistakes land... Chess.com's
Insights do not show where on the board your mistakes happen. The heatmap
does." chess-wraith had Opening leaks and a Book row, but no opening tree, and
no view of where the flagged moves land, while every flagged row already
stored the UCI move.

1.151.0 adds:

- `reportLine(value)` in `src/62-report.js`: keeps the first sixteen SAN moves
  of an opening line, trims spaces and stops at the first bad item. `gameReport`
  stores `line`, `gameReport` gets it from `openingPrefix(snapshot, 16)` in
  `src/96-scan.js`, and `readReport` / `readReportHistory` keep a valid line
  from storage while an older report stays null.
- `reportOpeningTree(list, path)`: builds the tree from the stored lines. Every
  node carries games, wins, draws, losses and score (a draw is half a point);
  children sort by games, then move name. A walk path picks one branch and a
  missing or non-string step stops at the last valid node. The label is
  `N games` and the line text is `1. e4 e5 2. Nf3`.
- The **Opening tree** card in Stats, right after Opening leaks: `N games`,
  the current line (`start of the tree` or `1. e4 e5 2. Nf3`), the node record
  (`3 games · 2W 1D 0L · 83% score`), `back` and `start` buttons, and one row
  per next move with its score and game count. A branch with two or more games
  is green at 60% or more and red at 40% or less. Clicking a row walks the
  tree; `end of line` marks a leaf and `no opening lines yet` marks an empty
  archive.
- `reportMistakeSquares(list)`: counts the flagged moves of the reviewed games
  by destination square from the stored UCI move, with the total centipawns
  lost per square. Rows sort by moves, then loss, then square name.
- The **Mistake squares** card in Stats, right after Mates: `N moves · M
  squares`, the top square (`e4 · 6 moves`), a small 8x8 heat board with the
  count on every hot square (three heat levels) and the top four squares with
  count and cost (`e4  6 moves  -710 cp`). With no flagged square the card
  says `from your reviews` and `no flagged moves yet`.

## Book check and move number (2026-12-23)

Read Lumichess, Chess Second, FlawChess, ChessReflex and two chess decision
studies before 1.152.0 (links in `docs/research/round-1.152.0.md`). Lumichess
builds an opening trainer from the games you play: "Most opening trainers
start from a book. This one starts from your games." Chess Second turns the
openings you play most into books. FlawChess lets you "bookmark your favorite
openings, compare their performance, and see how your opening study impacts
your win rate over time". The rapid chess study (PMC2965049) reads the
goodness of every move from the position value, and the elite study
(PMC13100097) shows the blunder rate changes with the move number. chess-wraith
had an Opening tree and a Book row, but no opening drill from the stored
lines, and no view of when the flagged moves happen, while every flagged row
already stored its ply.

1.152.0 adds:

- `reportBookPuzzles(list, limit)` in `src/62-report.js`: replays the stored
  opening line of every game with a known colour from the start position and
  records the position before each of the account's own moves in the first
  eight plies. Positions group by FEN; the most played move is the answer and
  the other moves of the archive fill the options first, then legal moves
  from the position until there are three. A position with fewer than two
  options (a forced move) stays out, and a line that does not replay stops at
  the bad move. Questions sort by games, then newest game, then id.
- `reportBookQueue(puzzles, state, now)`: the same spaced schedule as the
  other drill cards (1, 3, 7, 14 and 30 days; show answer resets to due now).
  `bookStateKey`, `readBookState` and `saveBookState` keep it per account
  under `:book:<account>`.
- The **Book check** card in Stats, right after Blunder check: `your openings`
  or `N due · M scheduled`, the prompt (`your move · 3.`), a read-only 8x8
  board with the position before your move (flipped for black), three move
  buttons, the message line (`pick your move`, `wrong · try again (1 wrong)`,
  `solved · <opening> · N games` or `answer shown · <opening> · N games`) and
  `show answer` / `next` buttons. A wrong pick marks the move red and stays
  for another try; a right pick or show answer turns the answer squares green.
- `reportMoveBands(list)`: splits the flagged moves of the reviewed games by
  move number into five bands (1-10, 11-20, 21-30, 31-40, 41+), with errors,
  centipawns lost and share of all flagged moves per band, and names the band
  with the most loss.
- The **Move number** card in Stats, right after Mistake squares: `N flagged
  moves`, the worst band (`moves 1-10`) and one row per band with errors,
  cost and share (`Moves 1-10  3 err · -260 cp  60%`). With no flagged move
  the card says `from your reviews` and `no flagged moves yet`.

## Book exit and tricky moves (2026-12-23)

Read Out of Book, Chess Second, ChessAtlas, OpenBook Chess, RepertoireLab and
the Chess.com Game Review help page before 1.153.0 (links in
`docs/research/round-1.153.0.md`). Out of Book "checks every game against your
preparation" and counts the games that stayed in book. Chess Second "walks
each game through all your books and stops at the first move that isn't in
them" and compares "your score when you stayed in book with your score when
you left early". ChessAtlas "flags the first move where you deviated". The
Chess.com help page lists the new `Tricky` label: "An OK move that is
difficult to play against", added on 15 December 2026 for "good moves and
inaccuracies that put the opponent in a hard spot". chess-wraith had the
offline book and the stored lines, but no read of where games leave the book
or what leaving costs, and no tricky read, while the move log already kept
the opponent blunder loss on our next entry.

1.153.0 adds:

- `reportBookExit(list)` in `src/62-report.js`: walks every stored line
  through `openingTrack`; plies in book are the line length when the line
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

## UI pass: Simple is truly simple (2026-12-23)

Read the design skills before the pass: `ui-ux-pro-max`, `frontend-design`,
`anti-slop-ui`, `impeccable`, `better-interface`, `better-ui`, `better-layout`,
`better-typography`, `better-colors`, `better-motion`, `baseline-ui`,
`critique-ui-screen` and `polish`. The rules that shaped this round: one
primary action per view, a readable type floor (labels 11 px or more, body
12 px or more), tap targets of 24 px or more, visible 2 px focus rings, no
color-only meaning, empty states with one clear next action, no gradients or
shadows, and a Simple mode that really is simple.

What the audit found in the 1.152.0 panel:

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

1.153.0 adds:

- Simple mode hides the tab rail, the AFK chip, the log dock and the Lines
  copy row (`.panel[data-mode="simple"] .tabs`, `.chip.afk`, `.history`,
  `.v-live .card-actions`). It keeps the move strip, the verdict, the eval and
  best move hero, the Lines card with confidence and chances, AUTO, LEGIT and
  the clock.
- The verdict is one plain sentence: `White is a little better`, `White is
  clearly better`, `Black is winning`, `White mates in 3` or `Level position`.
  The side word and the score stay in the header.
- A type floor on every screen: card titles 12 px, card sub-lines 11 px, body
  rows 12.5 px, verdict side 23 px, verdict bar 16 px, hero numbers 36 px and
  26 px, chips 28 px high, text buttons 30 px, tabs 12 px, switches 42 x 24 px,
  number inputs 32 px, theme swatches 30 px, action buttons 32 px, the Next
  study button 36 px and the jump pills 28 px. The narrow 440 px and 380 px
  blocks keep their pinned sizes.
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

## Accuracy edge and first mistake (2026-12-29)

Read RookSac's review guide, the Chess.com accuracy help page, ChessGoals,
the Chess.com forum thread on Insights accuracy, Chessage Insights and The
Blunder Curve before 1.154.0 (links in `docs/research/round-1.154.0.md`).
RookSac puts "You vs. your opponents" in its report dashboard: "Your accuracy
edge over the specific players you faced, their average rating, and a scatter
of your accuracy against opponent strength." Chess.com's help page says each
game review shows "an accuracy score" for the player, and ChessGoals noticed
"more accurate than opposing players across nearly all aspects of the game".
The Blunder Curve says "It is not how many, it is when": "As players improve,
they push their first major mistake deeper and deeper into the game. At the
400-600 level, the average first blunder occurs on Move 16. By the time
players reach 1500-1700, they are surviving until Move 30 before making a
catastrophic error." chess-wraith stored both accuracies on every review and
the flagged rows with their ply, but no card compared you with the rival and
no card read when the first mistake landed.

1.154.0 adds:

- `accuracyValue(value)` and `reportAccuracyEdge(list)` in `src/62-report.js`:
  pairs your accuracy with the rival accuracy on each reviewed game, counts
  the games you outplayed, the games the rival outplayed and the ties, and
  names the mean of both, the mean edge, the best edge and the worst edge
  (ties go to the newer game). A game missing either accuracy stays out.
- The **Accuracy edge** card in Stats, right after Accuracy: `N reviewed`,
  the edge word (`+4.2% edge`, `-1.7% behind` or `even`), rows `Your
  accuracy`, `Rival accuracy`, `Outplayed rival` (`3 of 5`), `Best edge`
  (`+10.0% · win`) and `Worst edge` (`-15.0% · loss`). With no paired review
  the card says `reviewed games` and `–`.
- `reportFirstMistake(list)` in `src/62-report.js`: takes the first flagged
  error of each reviewed game (a row without a ply is skipped, an older
  review without a flagged list and a clean game stay out), names the average
  move of the first error and the first blunder, splits the games into early
  (move 10 or sooner) and late (move 11 or later) with their score, and names
  the latest first error (ties go to the newer game).
- The **First mistake** card in Stats, right after Move number: `N reviewed`,
  `N games · avg move 6.7`, rows `First error`, `First blunder`, `Early
  (1-10)`, `Late (11+)` and `Latest first error` (`move 13 · Bb5`). With no
  flagged move the card says `from your reviews` and `–`.
- `tests/unit/round155.test.js` (4 tests) and the round 155 browser check
  cover both reads, the panel cards, the empty states, the filter, the 360 px
  fit and the renders `edge-1440x900.png`, `edge-1920x1080.png`,
  `first-1440x900.png` and `first-1920x1080.png`.

## Accuracy by result, composure and move quality (2026-12-29)

A fresh web search hit the shared daily limit on 2026-12-29, so this round
reuses the sources read for 1.154.0 (links in `docs/research/round-1.154.0.md`):
the Chess.com forum thread on Insights accuracy ("my average accuracy is 84%
when I won and 75.4 when I lost"), RookSac's review guide ("If your accuracy
collapses against higher-rated opponents, that is a composure and
time-management signal, not a knowledge gap"), Chess.com's accuracy help page
and Chessage Insights ("Insights look across all the games you have analyzed
and find what keeps happening"). The archive stored accuracy, the result, both
ratings and the five move-quality counts on every review, but Stats did not
split accuracy by result, split it by rival strength, or add up the graded
move bands across games. The accuracy reads also disagreed on junk: the edge
card dropped a value outside 0..100 while the other reads kept it.

1.155.0 adds:

- `reportAccuracyByResult(list)` in `src/62-report.js`: averages the stored
  review accuracy per result (win, draw, loss), names the overall mean, the
  win gap against losses and the most accurate band (a tie goes to the band
  with more games, then wins, draws, losses). A game with no review or no real
  0..100 accuracy stays out.
- The **Accuracy by result** card in Stats, right after Accuracy edge:
  `N reviewed`, the win gap (`wins +5.0%`, `wins -3.2%` or `even`), rows
  `Wins`, `Draws`, `Losses`, `Wins vs losses` and `Most accurate`
  (`draws · 90%`). With no reviewed game the card says `reviewed games` and
  `–`.
- `reportComposure(list)`: groups reviewed games by opponent rating minus
  account rating with the Rivals bands (stronger is +100 or more, even is
  within 99, weaker is -100 or less), averages accuracy per band and compares
  the stronger band with every other rated reviewed game. A game needs both
  ratings and a real accuracy.
- The **Composure** card in Stats, right after Accuracy by result: `N rated`,
  the gap (`-10.0% vs stronger`), rows `Vs stronger`, `Vs even`,
  `Vs weaker`, `Stronger vs rest` and `Best band`. With no rated review the
  card says `rated reviews` and `–`.
- `reportMoveQuality(list)`: adds the clean, good, inaccuracy, mistake and
  blunder counts stored on every review, computes each band's share of graded
  moves, the error share and the most common error (a tie keeps the fixed
  clean, good, inaccuracy, mistake, blunder order). A review with no graded
  move stays out.
- The **Move quality** card in Stats, right after Composure: `N moves`,
  `74% clean`, rows `Clean`, `Good`, `Inaccuracy`, `Mistake`, `Blunder`
  (count and share) and `Top error` (`inaccuracy · 4`). With no graded move
  the card says `graded moves` and `–`.
- Accuracy bounds fix: `reportAccuracy`, `reportTimeControls`,
  `reportRecords` and `reportPeriod` now use `accuracyValue`, so a stored
  accuracy outside 0..100 is dropped instead of winning a best mark or pulling
  a mean.
- `tests/unit/round156.test.js` (6 tests) and the round 156 browser check
  cover the three reads, the bounds fix, the panel cards, the empty states,
  the filter, the 360 px fit and the renders `result-1440x900.png`,
  `result-1920x1080.png`, `comp-1440x900.png`, `comp-1920x1080.png`,
  `quality-1440x900.png` and `quality-1920x1080.png`.

## Worst moves, eval swings and stamina (2026-12-29)

A fresh web search hit the shared daily limit on 2026-12-29, so this round
reuses the sources read for 1.154.0 (links in `docs/research/round-1.154.0.md`):
RookSac's review guide, the Chess.com move classification help page (a move
is classified from the loss it costs), Chess.com's accuracy help page,
Chessage Insights ("Insights look across all the games you have analyzed and
find what keeps happening") and The Blunder Curve ("It Is Not How Many, It Is
When"). Every review stored `worst` and the eval `curve`, but Stats only
read them for the last game inside Info: no card answered what your own worst
move costs per game, how big your own-move eval swings are, or whether your
accuracy holds up in long games. The accuracy bounds rule from 1.155.0 also
missed `reportWorstGames`, `reportBestGames`, `reportSideRows`,
`reportRecentReviews` and `reviewCsv`.

1.156.0 adds:

- `reportWorstMoves(list, limit = 5)` in `src/62-report.js`: takes the
  costliest move of your own side in each reviewed game. The stored `worst`
  counts only when its side is the side you played; when the rival made it,
  the costliest flagged row of your side is the fallback, and a game with no
  colour stays out. It names the average loss, the games over 100 cp, the
  clean or good worst moves (25 cp or less), the costliest move (a tie goes
  to the newer game) and the last worst move.
- The **Worst moves** card in Stats, right after Move quality: `N reviewed`,
  `avg -91 cp`, rows `Worst move` (`4… Nf6 · -150 cp`), `Average worst`,
  `Over 100 cp`, `Clean worst` and `Last worst`, then the five costliest
  worst moves as rows that filter Stats by their opening when clicked. With
  no reviewed move the card says `from your reviews`,
  `no reviewed moves yet` and `–`.
- `reportSwings(list)`: walks every stored eval curve, takes the largest
  loss on your own moves (read from before and after when the loss is
  missing), flips White's centipawns for a black game to find the deepest
  hole, and counts games at 300 cp or more and calm games under 100 cp; a
  tie goes to the newer game.
- The **Eval swings** card in Stats, right after Worst moves: `N curves`,
  `avg 92 cp swing`, rows `Biggest swing` (`4… Nf6 · 150 cp`),
  `Average swing`, `Games 300+`, `Calm games` and `Deepest hole`
  (`-4.4 · 4… Nf6`). With no curve the card says `eval curves` and `–`.
- `reportStamina(list)`: groups reviewed games by full moves (under 20,
  20–39 and 40+ from the stored plies, the same bands as the Length card),
  averages the accuracy per band, compares long games with short ones and
  names the best band (a tie goes to the band with more games, then the
  fixed order). A game needs a positive move count and a real 0..100
  accuracy.
- The **Stamina** card in Stats, right after Eval swings: `N reviewed`, the
  gap (`long -20.0% vs short`, colored good or bad), rows `Under 20`,
  `20–39`, `40+` (accuracy and games), `Long vs short` and `Best band`
  (`20–39 · 80%`). With no reviewed game the card says `reviewed games`
  and `–`.
- Accuracy bounds fix: `reportWorstGames`, `reportBestGames`,
  `reportSideRows`, `reportRecentReviews`, `reviewCsv` and the `statsJson`
  rows now use `accuracyValue`, so a stored accuracy outside 0..100 is
  dropped everywhere instead of winning a best mark or showing in an export.
- Stats JSON export: `copy json` now carries `accuracy_edge`,
  `accuracy_by_result`, `composure`, `move_quality`, `worst_moves`,
  `swings`, `stamina`, `first_mistake`, `tricky`, `mistake_squares`,
  `move_bands` and `book_exit` next to the older reads.
- `tests/unit/round157.test.js` (7 tests) and the round 157 browser check
  cover the three reads, the bounds fix, the JSON export, the panel cards,
  the empty states, the filter, the list click, the 360 px fit and the
  renders `worstmove-1440x900.png`, `worstmove-1920x1080.png`,
  `swings-1440x900.png`, `swings-1920x1080.png`, `stamina-1440x900.png`
  and `stamina-1920x1080.png`.

## Repo agent (2026-12-29)

A fresh web search hit the shared daily limit on 2026-12-29, so this round
uses the shared repo agent spec (Esteban, 2026-12-29 19:26Z and 19:28Z), the
ezur-bot research agent pattern and the checks this repo already owns
(`tools/build.js`, `tools/release.js`, `tools/readme.js`,
`tools/check-english.js`, the docs test count and the integrity tests). The
repo had strong release checks, but nothing ran them on its own, fixed the
cheap drift or remembered what worked.

1.157.0 adds:

- `src/agent.js`: the pure repo agent core built into the userscript and
  exposed as `window.ChessWraithAgent`, with the shared contract
  `observe`, `decide`, `act`, `learn`, `run_cycle` (also `runCycle`) and
  `status`. No LLM, no network calls of its own.
- OBSERVE builds the shared observation: version, quick test result, real
  checks, CI state, up to ten recent errors, dependency signals and an ISO
  UTC timestamp. DECIDE turns each failing check into a ranked candidate
  `{id, kind, context, title, reason, base, score, expected}` with
  `score = base * (0.25 + 0.75 * rate(kind))` and the Laplace rate
  `(wins + 1) / (wins + losses + 2)`. ACT runs one safe idempotent action
  (or computes it under `--dry-run`). LEARN appends the outcome to
  `.agent/memory.json` (newest 200 records), moves the kind rate, blocks a
  kind and context after two failures in a row and clears the block on a
  later success.
- Real actions: `sync_version_markers`, `rebuild_bundle`,
  `refresh_update_manifest`, `refresh_checksums`, `sync_readme_release`,
  `fix_docs_index`, `repair_memory`, `rerun_tests` and the low-priority
  keep-alive `record_observation` so the agent never sits idle when every
  check passes.
- `tools/agent-cli.mjs` imports the same core and adds the real probes:
  version consistency across twelve markers, build freshness, `update.json`,
  `SHA256SUMS.txt`, README release truth, English copy, docs test count,
  docs note, changelog heading, agent interface, memory validity, a real
  quick test slice, dependency signals and the last CI run when `gh` is
  available. Commands: `run [--dry-run] [--json]`, `status [--json]` and
  `reset-memory`. Every child process runs hidden.
- The panel gets a **Repo agent** card in Info with one line
  `agent: <last decision> · hit rate NN% (wins/tries) · N blocked` and a
  source tag (`from main`, `local memory` or `no runs yet`). The browser
  keeps the same schema in local storage and mirrors `.agent/memory.json`
  from `main`, and the card follows the panel tokens in Paper (light) and
  the dark themes.
- Docs: `docs/research/round-1.157.0.md`, this section, the test count row,
  `docs/PANEL.md`, `README.md` and `docs/VERIFY.md`.
- `tests/unit/round158.test.js` (12 tests) and the round 158 browser check
  cover the core, the learning loop, blocking and clearing, persistence, the
  dry run, memory validation, the browser helpers, the panel line, the CLI
  commands and real fix cycles on a repo copy, with the renders
  `agent-1440x900.png`, `agent-1920x1080.png` and `agent-light-1440x900.png`.

## Repo agent learning (2026-12-30)

A fresh web search is still under the shared daily limit, so this round uses
the shared repo agent spec (Esteban 2026-12-29 20:28Z), the 1.157.0 agent and
the repo's own checks. The 1.157.0 agent learned one Laplace rate per kind,
which is slow to react and blind to context, and it had no rule for the
`docs_note` check.

1.158.0 adds:

- **Context-aware rates**: `stats[kind].contexts` keeps wins, losses, tries,
  last and streak for each exact context. The ranking rate blends the kind rate
  with the context rate (weight `min(1, tries / 4)`), so a fix proven for
  `docs/research.md` scores higher there and a failing context drops on its own.
- **Recency blend**: `stats[kind].recent` keeps the newest 8 outcomes. The
  effective rate is `0.5 * laplace + 0.5 * recent_laplace`, so a recent slide
  lowers the score at once. With no recent or context data it equals the plain
  Laplace rate `(wins + 1) / (wins + losses + 2)`.
- **Failure streak**: `stats[kind].streak` and the per-context streak count
  consecutive failures and reset to 0 on success; status shows the streak.
- **Cooldown and retry probe**: a blocked kind and context stays skipped for a
  6 hour cooldown (`AGENT_COOLDOWN_MS`). After the cooldown the candidate
  returns with a 0.6 score penalty and a `retry after cooldown` reason; a
  failed retry restarts the cooldown and a success clears the block.
- **Exploration**: when the top candidate is blocked, the next open candidate
  runs; the cycle report names `skipped` and `explored`.
- **Confidence in status**: `confidence = tries / (tries + 4)`, per kind and
  overall, shown next to the Laplace rate, effective rate, streak and the
  blocked retry time.
- **New real action `write_docs_note`**: the `docs_note` check now maps to a
  safe, idempotent executor that creates `docs/research/round-<version>.md`
  when the round note is missing. The `agent_interface` check now also proves
  the README shows the run, status and reset-memory commands and the report
  line format, and memory validation requires `tries === wins + losses`.
- **Faster observation**: the quick test slice result is cached in
  `.agent/test-cache.json` (gitignored) under a hash of the files it reads,
  reused for 10 minutes when nothing changed, never written on `--dry-run`,
  and skipped with `--no-cache` or when the agent reruns the tests itself.
- **Tests**: `tests/unit/round159.test.js` (11 tests) proves the new learning
  and the new action, the CLI status output, the cache and the real repo
  checks; the 12 shared contract tests in `tests/unit/round158.test.js` stay.

## Repo agent time and optimism (2026-12-30)

This round uses the shared repo agent spec (Esteban 2026-12-29 20:28Z), the
1.158.0 agent and the repo's own checks. The 1.158.0 agent weighted the newest
8 outcomes equally and never gave untried kinds a chance to prove themselves,
and nothing checked leftover `.agent` temp files or an empty round note.

1.159.0 adds:

- **Time-aware recency**: `stats[kind].recent_ts` stores one ISO timestamp per
  recent outcome; the recent rate weights each outcome by
  `0.5 ** (age / 3 days)` (`AGENT_RECENCY_HALF_LIFE_MS`), so old outcomes fade
  while fresh ones still move the score. Memory without `recent_ts` keeps the
  plain 8 outcome window. `learn` stamps the new outcome and seeds old ones
  with the old `last` time; validation requires `recent_ts` to match `recent`.
- **UCB exploration bonus**: once the agent has tries, an untried kind gets
  `0.05 * base * sqrt(ln(total tries + 1))` (`AGENT_EXPLORE_C`); tried kinds
  keep the exact contract score and a fresh memory adds no bonus.
- **Trend in status**: `per_kind[kind].trend = effective_rate - rate` and the
  CLI prints `trend +25%`, `trend -25%` or `trend 0%`.
- **New real check and action**: `agent_scratch` finds leftover `.agent`
  `*.tmp-*` files and `clean_agent_scratch` removes only those temp files.
- **Sharper `docs_note` check**: an empty round note fails with `is empty` and
  `write_docs_note` rewrites it.
- **Tests**: `tests/unit/round160.test.js` (9 tests) plus the updated exact
  scores in `tests/unit/round159.test.js`; all 112 unit test files pass (833
  tests by the repo's census).

## Repo agent backoff and changelog heading (2026-12-30)

This round uses the shared repo agent spec (Esteban 2026-12-29 20:28Z), the
1.159.0 agent and the repo's own checks. The 1.159.0 agent retried a blocked
action after the same 6 hour wait every time, the `changelog` check had no rule
or action, and status showed a confidence number with no plain band.

1.160.0 adds:

- **Exponential backoff cooldown**: `cooldownFor(failures)` waits 6 hours after
  the second failure and doubles on every failed retry (12h, 24h, 48h, 96h),
  capped at 7 days (`AGENT_MAX_COOLDOWN_MS`). A failed retry restarts the
  longer wait, a success clears the block, and the CLI status line prints the
  real backoff retry time.
- **New real rule and action `sync_changelog_heading`**: adds a short honest
  `## <version> - <date>` heading when the changelog has no section for the
  current version, or moves an out-of-order version section to the top of
  `CHANGELOG.md`; a missing file fails honestly. The rule base is 0.82, above
  `sync_readme_release` at 0.8.
- **Confidence band**: `confidenceLabel` maps confidence to `low` (under 40%),
  `medium` (under 70%) or `high` (70% and up); `summary` carries
  `confidence_label` overall and per kind and the CLI status header prints
  `confidence NN% (band)`.
- **Tests**: `tests/unit/round161.test.js` (7 tests) plus the updated
  failed-retry timestamps in `tests/unit/round159.test.js`; all 113 unit test
  files pass (840 tests by the repo's census).

## Repo agent context recency and observation freshness (2026-12-30)

This round uses the shared repo agent spec (Esteban 2026-12-29 20:28Z), the
1.160.0 agent and the repo's own checks. The 1.160.0 agent blended a context
rate into the effective rate, but the context kept only total wins and losses,
the saved observation was written but never checked, and status showed
confidence per kind only.

1.161.0 adds:

- **Context recency**: `learn` stores `recent` and `recent_ts` inside
  `stats[kind].contexts[context]` (up to 8 outcomes); `contextRate(stat,
  context, now)` blends the Laplace context rate with the context's own
  time-aware recent rate once the context has 4 tries, so a fresh miss in a
  proven context lowers the score and old outcomes fade. Older memory without
  context recent data stays valid.
- **New real check `observation_fresh`**: checks `.agent/last-observation.json`
  when it exists (valid JSON, current version, timestamp and checks); a
  missing file is fine on a fresh checkout, and a stale or broken file maps to
  `record_observation` (base 0.42), which records a fresh observation.
- **Per-context confidence in status**: each kind carries `contexts` with
  wins, losses, tries, rate, confidence, confidence_label, streak and last,
  and the CLI status prints one indented line per context.
- **Tests**: `tests/unit/round162.test.js` (7 tests); all 114 unit test files
  pass (847 tests by the repo's census).

## Repo agent changelog note and context exploration (2026-12-31)

This round uses the shared repo agent spec (Esteban 2026-12-29 20:28Z), the
1.161.0 agent and the repo's own checks. A changelog section with no bullets
passed the `changelog` check, the round note check passed a note that never
named the version, and the UCB bonus only covered a kind with zero tries.

1.162.0 adds:

- **New real check and action `changelog_notes` -> `write_changelog_note`**
  (base 0.81, below the heading fix at 0.82 and above the README sync at 0.8):
  the check fails when the current version section of `CHANGELOG.md` has no
  bullet; the safe idempotent executor adds one honest bullet right after the
  heading, keeps the rest of the section and the older sections, is dry-run
  aware and fails honestly when the file or the section is missing.
- **Sharper `docs_note` and `write_docs_note`**: the check now also fails when
  `docs/research/round-<version>.md` exists and is not empty but does not name
  the current version; the executor appends one honest version line.
- **Context exploration**: `exploreBonus(memory, kind, base, context)` keeps
  the untried-kind bonus and also returns it when the kind has tries in other
  contexts but none in this one; a tried context keeps the exact contract
  score.
- **Tests**: `tests/unit/round163.test.js` (7 tests); all 115 unit test files
  pass (854 tests by the repo's census).

## Progress paint throttle hotfix (2026-12-31)

The 1.162.0 agent round passed its normal test step, the browser job and the
action-pins job, but the coverage job failed the same progress repaint timing
test four times: under coverage the panel paint takes longer than the 150 ms
paint window, and `paintProgress` stamped the window at the start of the
paint, so every next progress line painted immediately. 1.162.1 stamps the
window after `refreshPanel()` returns, so a slow paint coalesces the next
progress lines into one trailing paint. The 1.162.0 agent changes are
unchanged; all 115 unit test files pass (854 tests).

## Repo agent gitignore guard and exploration tracking (2026-12-31)

This round uses the shared repo agent spec (Esteban 2026-12-29 20:28Z), the
1.162.1 agent and the repo's own checks. Nothing checked that `.gitignore`
kept the agent scratch files out of git, and the agent did not learn whether
exploring a lower-ranked action after skipping a blocked top candidate works.

1.163.0 adds:

- **New real check and action `agent_gitignore` -> `fix_agent_gitignore`**
  (base 0.45): the check fails when `.gitignore` is missing or does not ignore
  `.agent/last-observation.json`, `.agent/memory.archive-*.json`,
  `.agent/test-cache.json` and `.agent/*.tmp-*`; the safe idempotent executor
  appends the missing rules or creates `.gitignore` with the four rules.
- **Exploration tracking**: `learn` accepts `explored`, updates
  `memory.exploration` (`wins`, `losses`, `tries`, `last`) and marks the
  history entry; validation checks the optional block, `summary` exposes
  `exploration` with rate, confidence and band, `run_cycle` passes `explored`
  and includes it in the report memory, and status prints the `explored:` line.
- **Tests**: `tests/unit/round164.test.js` (6 tests); all 116 unit test files
  pass (860 tests by the repo's census).

## Key-moment jumps and clock time-class preset match (2027-01-02)

This round added key-moment jumps on the graph and a time-class read with a
one-click preset match in the clock card. The sources and dates are in
`docs/research/round-1.167.0.md` (Chess Analyzer shortcut page v2.7.0,
updated 2026-12-08; Chess12 clock, updated 2026-12-26; Tembrica clock,
updated 2026-12-31; RookSense review help, updated 2026-11-18; Chessda review
guide and Ironwood graph help, read 2027-01-02).

1.167.0 adds:

- **Clock time class and preset match**: `fideTimeClass(seconds)` maps the
  clock to `bullet` (under 3 min), `blitz` (under 10), `rapid` (under 60) or
  `classical` (60+); `statusView` carries `clockPeak`; the clock card adds a
  `time class` row and a `use <class> preset` button when the active preset
  differs, applying that preset through the normal preset path and hiding the
  button once it matches.
- **Key-moment jumps**: with the graph focused, `N` / `Shift+N` (or
  `Shift+→` / `Shift+←`) jump to the next / previous key moment and wrap;
  `J` / `K` step to the next / previous scored position beside the arrows;
  `Home` / `End` and `Escape` keep working; `aria-keyshortcuts` lists the
  keys.
- **Presets**: the nine presets stay synced with the real feature list and
  `docs/PRESETS.md`; a preset naming a missing feature fails validation.
- **Tests**: `tests/unit/round168.test.js` (6 tests); all 120 unit test files
  pass (888 tests by the repo's census).

## Material read, move rows that pick the graph and keyboard stepping (2027-01-01)

This round added a material read under the verdict, made every Moves row pick
its scored graph point, and gave the graph keyboard stepping. The sources and
dates are in `docs/research/round-1.166.0.md` (Chessda review guide and
Ironwood expanded graph help, read 2027-01-02; Chess Analyzer eval bar guide,
read 2027-01-02; Chess.com help 8708638, 2025-03-27; Tembrica clock, updated
2026-12-31; Chess12 clock, updated 2026-12-26; ZappChess clock; web-chess
design notes; Lichess-style review issue 63, 2026-09-30).

1.166.0 adds:

- **Material read**: `materialBalance(fen)` counts the board (pawns 1,
  knights and bishops 3, rooks 5, queens 9, kings 0, promotions as the new
  piece) and returns totals, difference, side and text (`even`, `white +9`,
  `black +5`, `no board`); `statusView` carries the board `fen`; the verdict
  card shows `material · even`, `material · white +9` or `material · –` and
  names the material in its aria label.
- **Move rows pick the graph**: graded rows take focus, carry `aria-current`
  when picked and pick their scored position on click or Enter / Space; rows
  without a scored point leave the pick alone; hover and focus styles match
  the flat theme-token look.
- **Keyboard graph stepping**: the graph is focusable; ArrowLeft / ArrowRight
  step through scored positions, Home / End jump to the ends, Escape clears
  the pick, with a 2 px accent focus ring.
- **Presets**: the nine presets stay synced with the real feature list and
  `docs/PRESETS.md`; a preset naming a missing feature fails validation.
- **Tests**: `tests/unit/round167.test.js` (6 tests); all 119 unit test files
  pass (882 tests by the repo's census).

## Clickable eval graph, time-class presets and move colours (2027-01-01)

This round polished the Midnight Scoresheet panel: the eval graph and its
key-moment ticks are clickable, the Moves card colours notation by grade,
Tune gains the FIDE time-class presets and an Alt+Shift+P cycle, and a test
pins contrast for every fixed theme. The sources and dates are in
`docs/research/round-1.165.0.md` (RookSense review help, updated 2026-11-18;
Chessiro review notes, 2026-08-05; C5 Chess review guide; Chess Analyzer
changelog, 2026-12-05; Draftscreens Gambit analysis screen, 2026-10-10;
ZappChess clock page; Chess12 clock tool, 2026-12-26; Webdesignhot Chess.com
breakdown, 2026-08-03).

1.165.0 adds:

- **Clickable eval graph**: clicking the curve picks the nearest scored
  position; a dashed brass cursor and a readout line show the move, grade and
  cost (or the raw share), the graph aria label names the selection and the
  readout is a polite live region; a new game or idle board clears it.
- **Key-moment chips**: up to three buttons above the curve list the costliest
  drops (50 cp or more) as `2. Qh5 · -120 cp` plus a `+N more` note; each chip
  has `aria-pressed` and picks the same position as its tick.
- **Move colours and focus**: graded rows carry ply, side and tone; SAN takes
  the badge colour (good, inaccuracy, mistake/blunder) and the picked row
  gets a brass edge.
- **Nine presets**: new `bullet`, `rapid` and `classical` presets beside
  `balanced`, `study`, `club`, `sharp`, `blitz` and `afk`; the Tune grid is
  three columns on desktop and two at 380 px or narrower; Alt+Shift+P cycles
  the presets in Tune order, saves and logs `preset · <id>`.
- **Contrast and CSS pins**: all fixed themes keep 4.5:1 text, accent, warning
  and danger ink and a readable eval bar; the 1.165 CSS stays on theme tokens
  with no fixed hex, gradients, glow, text shadows or uppercase labels.
- **Tests**: `tests/unit/round166.test.js` (5 tests); all 118 unit test files
  pass (876 tests by the repo's census).

## Midnight Scoresheet redesign and presets (2027-01-01)

This round redesigned the panel from scratch, added ready-to-use presets built
from the real settings and made the repo neutral for any player. The sources
and dates behind the design are in `docs/research/round-1.164.0.md`
(chess.com support articles 8572705/8584089, 2026-12-15; Terkea Rematch design
notes 0054/0051; Draftscreens Gambit; Sokosumi Chess.com design breakdown,
2026-12-17; getappdesign Lichess notes, 2026-10-06; and the public chess
analysis sites and GitHub overlay projects listed there).

1.164.0 adds:

- **Midnight Scoresheet look**: deep ink-blue ground, warm ivory ink, brass
  accent, oxblood danger and verdigris info; serif display type for the brand,
  verdict and hero numbers, humanist sans body and mono numbers; a brass ring
  knight mark, brass header rule and top edge, brass active tab plate, folio
  cards with a brass diamond before every title and box-shadow elevation only.
  All seven themes are restyled; no gradients, no glow, no uppercase labels,
  reduced motion respected.
- **Presets from the real feature list**: `PRESET_FEATURES` (22 real
  settings) and `PRESETS` (`balanced`, `study`, `club`,
  `sharp`, `blitz`, `afk`) in `src/10-config.js`; validation and
  apply helpers in `src/20-utils.js`; a Presets card at the top of Tune with
  active label and `custom` detection; saved configs start from a preset and
  explicit keys still win.
- **Generated docs and repo agent check**: `tools/presets.js` writes
  `docs/PRESETS.md`; the new `preset_features` check and
  `sync_preset_docs` action (base 0.62, `sync the preset docs`) keep the
  table in sync with the code.
- **Eval graph key moments**: gold ticks for mistakes (50 cp or more) and red
  ticks for blunders (100 cp or more) under the winning-chances curve, counted
  in the graph label.
- **Repo for everyone**: `PROFILE` holds name, repo slug and the neutral
  credit `made by players`; update URLs, the engine mirror and the repo agent
  derive from it; README gains a Setup for a new user section.
- **Tests**: `tests/unit/round165.test.js` (11 tests); all 117 unit test
  files pass (871 tests by the repo's census).
