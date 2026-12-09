# AGENTS.md

Working notes for agents and humans editing this repo. The README is for users;
this file is for whoever changes the code.

## Commands

```sh
npm ci
npm run build        # src/*.js -> chess-wraith.user.js + .meta.js (ordered concat)
npm run build:check  # fails when the committed bundle is stale
npm run lint         # eslint: no-undef and no-unused-vars are the point
npm test             # node --test "tests/unit/*.test.js"
npm run test:browser # panel and results in a real headless Chrome (CDP)
npm run check        # all of the above, in CI order
node tools/release.js check    # package/header/README badge/CHANGELOG agree
npm run ship 1.6.2 "title"     # prepare + check + commit + tag + publish + CDN wait
```

## Every change ships

Work is not finished in a working tree. After any user-visible change, publish
it: `npm run ship <x.y.z> "<title>"` runs `release.js prepare`, the full check,
the commit, the tag, the push, `gh release create` and then waits for jsDelivr to
serve the new tag before it exits. It refuses to tag when a check fails. Do not
hand-roll the steps and do not leave a change uncommitted: the release is the
only version anyone installs.

## Invariants

1. `src/` is a single IIFE split into fragments that share one lexical scope.
   `tools/build.js` owns the order; a new fragment must be added there or it is
   silently dropped. `npm run build:check` catches a stale bundle, not a missing
   fragment.
2. The version lives in six places (`package.json`, `src/00-header.js`,
   `src/10-config.js`, `ENGINE_MIRROR`, the README badge, `update.json`) plus the
   top `CHANGELOG.md` section. `node tools/release.js prepare <v>` moves all of
   them and rebuilds; `check` fails when they disagree. Do not hand-edit one.
3. `ENGINE_MIRROR` is pinned to a release tag, and it must stay equal to the
   package version: the release is what jsDelivr can serve. The tag is created by
   the release workflow after the checks pass.
4. Nothing is written to `window` unless `?cw=1` is in the URL or
   `localStorage['chess-wraith-debug'] === '1'`. Keep it that way.
5. The panel uses `textContent` for anything that came from the page. No
   `innerHTML` with data.
6. The tracker reports `turnCertain: false` when the turn is a guess. Never let
   auto-play, Step or a synthetic click act on a guess.
7. Commits are authored and committed only by
   `ezurinho <300234059+ezurinho@users.noreply.github.com>`. Never credit
   another tool, agent or team: no external co-author trailer, no generated-with
   footer and no team account. The owner's own trailer is legacy and is not added
   to a new commit. The attribution test enforces all of it.

## Where things are

- `src/30-chess.js` — rules, FEN, SAN, UCI parsing and the tracker. It has a
  `module.exports` guard so tests can `require` it directly.
- `src/40-board.js` — every chess.com selector. Two move-list shapes exist:
  `[data-ply]` nodes and `.node` rows inside `wc-simple-move-list`.
- `src/50-engine.js` — worker lifecycle, UCI, WDL, MultiPV, watchdog, and
  `searchmoves` restricted searches: one move is judged once (MultiPV 1), a list
  is judged one line per candidate, up to ten.
- `src/55-pace.js` — `%clk` parsing from public PGN and the per-account pace
  median. Chess.com splits the clock comment across tokens; the parser knows.
- `src/90-boot.js` — orchestration and the debug API.
- `tests/unit/` — pure logic, jsdom board fixtures, a fake-worker engine test, the
  pace parser, per-account settings, input geometry, the promotion poll, the
  move retry plan, the game-over transition, engine recovery, the clock bounds
  and timer throttling, and the beginner improvisation rate. **328 tests.**
  The coverage gate measures the fragments a test loads through
  `tests/unit/helpers.js` (12 of the 14 code fragments today), not one of
  them: its floor (80% of lines, 88% of branches, 89% of functions) sits a
  point under the measured 81/89/90, so a change that drops it fails. The
  full-page jsdom harness (`tests/unit/harness.js`) boots the whole script
  in its own sandbox, so `80-panel.js` and `90-boot.js` stay outside it.
  AUTO
  is an invariant: boot, account adoption and the end of a game pin it on,
  except after a persisted session stop; only an explicit resume clears that, and
  a passive tab taking the lease back cannot rearm it. The
  panel remembers its corner and its active tab in the account's settings; the
  header moves with the keyboard and the rail is a real tablist. The real wasm download and compile still
  need a browser; the UCI protocol, options, queued searches and fallback are
  covered in a browser-shaped environment.
- `tests/unit/dom-board.test.js` — jsdom fixtures of chess.com markup; the
  selector layer is tested, not just eyeballed.
- `tests/unit/harness.js` — the jsdom bench both boot tests share: chess.com-shaped
  markup, a protocol-level fake worker, and a tracked timer set so a test can
  close the page the way a tab close would.
- `tests/unit/session.test.js` — the whole script from `src/`, one jsdom page:
  boot, board read, engine handshake, panel host, a finished game whose rematch
  button is pressed, and the session limit surviving a reload.
- `tests/live/run.js` — the CDP harness: a headless Chrome of its own, a
  chess.com-shaped fixture, a real mouse click and real key events on the panel,
  and a result dialog scored from the page. Needs Chrome on `PATH`, or
  `CHROME_PATH` / `CHROME_BIN`; it is
  a separate `npm run test:browser`, not part of the jsdom gate. **21 checks.**
  The panel size check shrinks the real viewport with
  `Emulation.setDeviceMetricsOverride` (a real resize that fires `resize`); it
  falls back to a stubbed window size only when a browser refuses the override,
  and reports which one it used.
- `tests/unit/bundle.test.js` — five static checks on the committed artifact
  (build freshness, header/version/badge agreement, IIFE shape, vendored wasm)
  plus one that boots `chess-wraith.user.js` itself and runs its selftest. A
  fragment dropped by `tools/build.js` passes the other five and fails this one.
- `docs/research.md` — measured engine numbers, what a fair-play system can see,
  and the comparison with `nitro-wraith`. Update the numbers when they change;
  they are claims, and claims rot.

## Gotchas

- Two timers race on purpose: the 2 s scan loop and the debounced board observer.
  `state.thinking` gates the first; the engine watchdog is what unblocks it.
- `settingsChanged` restarts the search; `settingsApplied` only repaints. Mixing
  them up makes a theme click throw away the analysis.
- The analysis board has no clocks and no move list until a game is loaded, so a
  mid-game board there cannot be known: the script refuses to play instead of
  guessing.
- chess.com re-renders the board on every move; `readGridFromBoard` bails on
  `dragging` pieces to avoid a half-empty snapshot.
