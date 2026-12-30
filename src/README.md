# src/

One IIFE, twenty-six fragments, concatenated in this order by `tools/build.js`.

| Fragment | Owns | Does not |
| --- | --- | --- |
| `00-header.js` | Userscript metadata and the quick-config note. | Implement anything. |
| `10-config.js` | `VERSION`, `CONFIG`, `LEGIT`, the pinned engine mirror. | Read the DOM. |
| `20-utils.js` | clamp/sleep/random, settings persistence, Elo→skill, NNUE cache, search budget. | Touch the page. |
| `30-chess.js` | Rules, move generation, FEN, SAN, UCI parsing, `ChessStateTracker`, `inferMidgameState`. | Know about chess.com markup. |
| `35-chess-glue.js` | Exposes the rules engine as `globalThis.ChessBenchLogic`. | Hold state. |
| `40-board.js` | Every chess.com selector: grid, orientation, move list, clocks, highlights, modal. | Decide what to play. |
| `45-overlay.js` | Board arrows for the engine line and the opponent's best answer. | Read the board. |
| `50-engine.js` | Worker spawn, UCI lifecycle, WDL/MultiPV formatting, watchdog, NNUE retry. | Choose moves. |
| `55-pace.js` | `%clk` parsing and the per-account pace median. | Touch the DOM. |
| `60-analysis.js` | `sideScore`, `effectiveElo`, style profiles, `chooseMove`, `computeDelay`. | Touch the DOM. |
| `62-report.js` | Per-account game report and the twenty-game history. | Decide moves. |
| `65-afk.js` | Rematch choice, next-game delay, keep-alive audio. | Know the game state. |
| `70-input.js` | Synthetic pointer input (click and drag) and the landed-move check. | Decide legal moves. |
| `agent.js` | Repo agent core: observe, decide, act, learn, run cycle, status and the browser memory. | Read files or run a build. |
| `80-panel-css.js` | Panel styles: tokens, seven themes, layout, motion. | Read the board or hold state. |
| `81-panel-html.js` | Panel icons and markup. | Read the board or hold state. |
| `82-panel.js` | Closed Shadow DOM panel: views, paint, settings handlers, drag and resize. | Read the board. |
| `90-boot.js` | Account settings, state, rating, openings, pace, opening helpers. | Read the board. |
| `91-update.js` | Debug flag and update check (release, manifest, hash, digest). | Play moves. |
| `92-rematch.js` | Debug API, timers, move retry, rematch, session limits, AFK, event history. | Choose moves. |
| `93-status.js` | `statusView` and `refreshPanel`: the one view the panel paints. | Decide moves. |
| `94-auto.js` | Losses, analyze, opening probe, refine, `scheduleAutoMove`. | Click the board. |
| `95-play.js` | Improvised moves, `armAutoMove`, `playMove`, `playNow`. | Read the board. |
| `96-scan.js` | Scan loop, page ticker, board observer, stop, hotkeys. | Choose moves. |
| `97-copy.js` | Report, copy, backup and PGN helpers. | Choose moves. |
| `98-boot.js` | Resume, settings handlers, panel wiring, tab lease, boot. | Contain business rules. |

The rules engine is the only fragment with no DOM dependency and the only one
with a `module.exports` guard, which is why the tests can `require` it directly.
