# Round 75: Backup card in Info

Date: 2026-12-21. Sources read before the card was finished.

## 1. What the niche offers

- **Chess.com My Data** (<https://support.chess.com/en/articles/8598425-gdpr-and-the-right-to-be-forgotten-how-can-i-view-or-delete-my-account-data>): the account holder can view or delete the data Chess.com stores (profile, username, email, device info, trusted IPs). It does not export the local statistics a third-party userscript keeps in the browser.
- **Chess.com Published-Data API** (<https://support.chess.com/en/articles/9650547-published-data-api>): read-only, public data only (player profiles, monthly game archives, clubs, tournaments). Private data and any local analysis stay out.
- **Chess.com game downloads** (<https://support.chess.com/en/articles/8598090-how-do-i-view-my-own-games>): PGN files per game or per month; the site does not back up the strike, leak, drill or record cards this script derives from them.
- **Lichess API and studies export** (<https://lichess.org/api>, <https://github.com/lichess-org/api/blob/master/doc/specs/tags/studies/api-study-by-username-export.pgn.yaml>): the API exposes account preferences and a PGN export of the user's studies, not a JSON copy of a browser extension's own stored state.
- **Lichess Tools, Records DB Window** (<https://lichess.org/@/TotalNoob69/blog/organize-everything-in-lichess-with-the-records-db-window/HhWETf6l>): stores its records in the browser and ships a Backup button (plus Restore and Append) because clearing site data or moving machines would otherwise lose the work.

## 2. The gap

`chess-wraith` keeps every derived number in the page's `localStorage`: settings per account, game history, reports and report history, drills, pace profile, today, guard and openings. The panel could copy one card at a time (`copy report`, `copy stats`, `copy json`, `copy reviews`, `copy plan`, `copy day`) but there was no single copy of everything and no way to put it back. A user who cleared site data, changed browser or moved to another PC lost the whole archive, and unlike a PGN archive none of it can be rebuilt from Chess.com.

## 3. What shipped

1. **Backup card in Info** (Simple and Advanced): `copy backup` writes one JSON object (`schema: "chess-wraith-backup-v1"`, ISO time, account, sorted keys) with every saved `chess-wraith-*` key except the transient `chess-wraith-probe` key; the card header reads `6 keys · 412 KB` or `no saved data yet`.
2. **Restore backup**: reads the backup from the clipboard (a prompt when the page denies the read), validates the schema, keeps only `chess-wraith-*` keys with string values, writes them and never deletes keys already stored. The footer confirms `restored N keys; reload the page to apply`; a rejected backup says why and changes nothing.
3. **Limits that fail closed**: caps at 200 keys and 2,000,000 characters per backup on both directions, blocked storage returns `storage blocked`, junk JSON returns `not a chess-wraith backup`.
4. **Tokens and layout**: the new card uses the existing card, note and action-row classes, the same accent and lowercase labels, no new animation, no new external request. It sits between Build and Last game in Info and fits the 300 px panel.

## 4. Limits

- Restore needs the clipboard read permission (or the prompt fallback); Firefox may ask once.
- A restore does not rewrite the live in-memory config or engine: the page reload applies it. The backup never touches the engine mirror or NNUE skip keys.
- No cloud account: a backup is a clipboard string, the user decides where to keep it.
- No live chess.com game was played; the boot test drives the real panel with the jsdom fixture.
