# Research note - round 1.138.0 (2026-12-22)

Scope: two live features for CHESS WRAITH. First, the Threats card should read
pins and exchanges, not only the cheapest attacker. Second, a Scout card should
read the rival's public games and show what they play. Sources were read on
2026-12-22.

## Sources

- **Lichess analysis aids (PR #19037, merged 2026-01-12)**:
  <https://github.com/lichess-org/lila/pull/19037> and the merged source
  <https://raw.githubusercontent.com/lichess-org/lila/master/ui/analyse/src/motif/boardAnalysis.ts>.
  Lichess added three visual aids: pinned pieces, undefended pieces and a
  checkable king. `detectPins` finds absolute pins to the king and significant
  relative pins (the piece behind is worth more than the pinned piece, and it is
  undefended or worth more than the pinner). A pinned piece is not a usable
  attacker unless the target is the pinner or a square between the pinner and
  the target. `detectUndefended` uses a static exchange search (SEE) to find the
  material loss, not a single attacker value. A king attacker is dropped when
  the target square is defended.
- **Lichess analysis board help**:
  <https://lichess.org/analysis/help>. The keyboard map has a best move arrow
  and a show threat key; the board shows pins and loose pieces as shapes.
- **Chess.com PubAPI help**:
  <https://support.chess.com/en/articles/9650547-what-is-the-pubapi-and-how-do-i-use-it>.
  The API is read-only and serves public data only (profiles, game archives,
  clubs, tournaments). Serial access is unlimited; parallel requests may get a
  `429 Too Many Requests`. Endpoints refresh at most once every 12 hours. A
  browser extension may use the published API; it may not scrape or use
  undocumented endpoints.
- **Chess.com Published-Data API announcement**:
  <https://www.chess.com/announcements/view/published-data-api>. Public data is
  what a logged-out visitor can see; chat and conditional moves are private.
  The archive endpoint is `/pub/player/{username}/games/{YYYY}/{MM}` and returns
  a `games` array with PGN, time class, rules and end time.
- **Opponent scouting tools**:
  <https://chessatlas.net/features/opponent-analysis>,
  <https://openingspy.com/fingerprint> and
  <https://chessscout.net/scout-chess-opponent>. All three read public
  Chess.com or Lichess games and show the same core facts: the openings a
  player uses as White and Black with frequency and score, the lines where they
  score worst, recent form and the head-to-head record. None needs the rival's
  permission because the games are already public.
- **Chess.com player row markup** (open-source readers):
  <https://thieleju.github.io/chess-com-insights/content/dom.ts.html> reads
  `.board-layout-top` / `.board-layout-bottom` and inside them
  `.cc-user-username-component`, `.user-tagline-compact-username` or
  `.user-username-component`.
  <https://github.com/vietan0/hide-ratings/blob/main/src/ts/hideOpponent.ts>
  uses `.player-tagline .cc-user-username-component, .player-tagline .user-username-component`.
  <https://github.com/amosyang123/stockfish-player/blob/main/stockfish_player/browser_play.py>
  also reads `a[href*="/member/"]` links in the player panel.
  <https://greasyfork.org/en/scripts/600246-return-ru-by-flags-on-chess-com/code>
  adds `[data-test-element="user-tagline-username"]` and `[data-username]`.

## What the old code did well and what it missed

Good: the Threats card already read the board grid the rules engine parsed, so
it could not disagree with a legal move about what stands where. It named the
piece, square, material at stake and attacker, and it said `no board` instead of
`none hanging` when the board was unreadable. The archive reader already
fetched the account's own public games, cached them for six hours and built the
repertoire from the same PGNs.

Missed:

- The Threats card counted every defender and every attacker. A bishop pinned
  to the king still "defended" a knight, so a loose piece looked held. A pinned
  bishop still "attacked" a knight, so a safe piece looked loose. A king was
  listed as an attacker of a defended piece, so a defended pawn looked hanging.
- The loss was `value - cheapest attacker`, which misses a second attacker or a
  defender behind the first one. The README said pins and x-ray defenders were
  not modelled.
- There was no read of the rival's username or public games. The panel showed
  the rival rating but nothing about what they play or where they score worst.

## Design choices for 1.138.0

- **Pins**: `threatPins` scans every sliding piece along its rays. The first
  enemy piece on a ray is a pin candidate; the next piece behind it is the
  target. A king target is an absolute pin. Any other target is a relative pin
  only when it is worth more than the pinned piece and is undefended or worth
  more than the pinner. One pin per pinned square, absolute first. The king is
  worth 100 for this test, not 0, so a king in front of a rook is never pinned.
- **Usable attackers**: a pinned piece only attacks the pinner or a square
  between the pinner and the target. A king only attacks a square that the other
  side does not defend.
- **Exchange**: `threatExchange` tries each capture and the best answer to it,
  with the pins recomputed on the smaller board. The board loses one piece per
  ply, so the search ends by itself; a depth cap of 8 is only a guard. The loss
  is the net material of the best line, so x-ray attackers and defenders count.
- **Pinned row**: the Threats card gains a `Pinned` row for your pieces, with
  `knight e2 (to king)` and a title that names the pinner. A hanging piece that
  is pinned carries `pinned to the king` (or the piece behind it) in its title.
- **Rival name**: `readOpponentName` reads the player row the same way the
  rating reader picks top and bottom. It tries the three username classes, the
  tagline element, `data-username` and `/member/` links. A placeholder
  (`Opponent`, `You`, `Guest`), the signed-in account's own name or a missing
  row returns null, never a guess.
- **Scout data**: `scoutFromGames` reads the same archive as the repertoire:
  first move as White and Black, the reply to 1.e4 and 1.d4, the weakest line
  with two or more games and a score under 50%, the last five results and the
  head-to-head against this account. A FEN game counts in the record but has no
  opening move. Other rules and games without a result stay out.
- **Serial reads and cache**: every new archive request waits for the one
  before it, so the public API never sees parallel calls from this script. The
  scout is cached per account and rival for six hours; a failed read backs off
  for twenty minutes. The current month is read first; the previous month fills
  in when the current month has fewer than five games.
- **Panel**: a `Scout` card in Live (Advanced) shows `Rival`, `Public games`,
  `As white`, `As black`, `Weak spot` and `Head to head`. No rival, a pending
  read and a failed read each say so in words.

Not adopted: fetching the rival's profile or stats endpoint (the archive
already carries the games and the rating is on the page), a separate request
per time class (the opening habits do not need one), and a checkable-king aid
(useful on an analysis board, noisy during a live game).

## Checks

- `tests/unit/threats-pins.test.js`: pinned defender, pinned attacker, absolute
  pin, relative pin to a queen, a pin to a pawn that is not a pin, two
  attackers, a king that cannot take a defended pawn, a king that can take a
  free pawn, junk input, limits, summaries and the painted `Pinned` row.
- `tests/unit/scout.test.js`: openings and score, weak spot, recent form,
  head-to-head, junk and FEN games, per-account cache, failed read backoff,
  second-month fill, in-flight dedupe, serial archive queue, the board reader
  with every username shape, and the painted Scout card with its empty states.
