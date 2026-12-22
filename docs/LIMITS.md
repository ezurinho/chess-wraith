# Limits and risk

CHESS WRAITH runs a chess engine in your browser tab and plays moves for you.
This page says what the engine can and cannot do, and what using the script
means for your Chess.com account. It is written in plain words on purpose.

## Engine limits

- **One thread only.** The engine is Stockfish 19 Lite (WASM NNUE), single
  threaded. Multi-threaded WASM needs `SharedArrayBuffer`, and that needs
  cross-origin isolation headers (`Cross-Origin-Opener-Policy: same-origin` and
  `Cross-Origin-Embedder-Policy: require-corp`). A userscript cannot add
  response headers to chess.com, so `crossOriginIsolated` is false there and
  the `Threads` option does nothing.
- **Lite, not full.** The full single-threaded build is about 94 MB of JS and
  WASM for every page load. The lite build is about 1.7 MB and keeps the NNUE
  net. It loses a few dozen Elo at long thinking times. At 150-6000 ms per move
  on one thread, that gap is smaller than the strength the script leaves on
  purpose.
- **Measured speed.** On the test machine the lite build reached `uciok` in
  111 ms and searched about 776 kN/s (depth 18 in 1.7 s). Your machine and
  browser will differ.
- **It needs a download and WebAssembly.** The engine files come from a pinned
  mirror (jsDelivr or GitHub) and are checked against a fixed size and SHA-256
  before they run. With no network, a blocked CDN or no WebAssembly, the engine
  stays offline and the panel says so. It does not fall back to a weaker cloud
  engine.
- **The browser can slow it down.** A hidden tab gets fewer timer ticks. The
  script starts a small worker to keep the page awake, and the panel says when
  the tab is throttled. A slow machine or a busy tab still makes the search
  shallower.
- **It is an assistant, not a grandmaster.** The script aims at the account's
  own rating band on purpose. It does not promise a rating, a win, or a
  perfect move. The evaluation and the lines are only as good as the search
  that fits in the time budget.

## Ban risk

Using automation on Chess.com can get your account banned. Read this before
you install the script.

- **The rules forbid it.** The Chess.com Fair Play Policy (last updated
  2026-03-25) forbids, in its own words: *"chess engines, software of any kind,
  bots, plugins, browser extensions, or any tools that analyze positions
  during play. We can detect if you are using any of these programs."* It also
  forbids tablebases and automated analysis of games in progress. There is no
  exemption for a tool that only paces a human move.
- **The numbers are large.** Chess.com's Fair Play Update for November 2025
  (published 2025-12-19) reports 126,000 accounts closed in that month and 16
  titled players banned. Chess.com says about 85% of closures are automated and
  lists more than 100 gameplay factors.
- **Pacing is not cover.** The script waits like a person, varies its timing
  and plays below full strength. That lowers the timing signal. It hides
  nothing. A run of clean games is not proof of safety.
- **Use an account you are willing to lose.** Do not use the script on an
  account you care about.

## What the script does not do

- It does not ask for passwords or log in for you.
- It does not upload positions, games or telemetry. The engine and the board
  reader run locally in the tab.
- It reads public Chess.com data (your rating, your public game archive and the
  rival's public games) through the documented public API, one request at a
  time.
- It does not promise a rating, a win or undetected play.

## Sources

- Chess.com Fair Play Policy: <https://www.chess.com/legal/fair-play>
- Chess.com fair-play explainer: <https://www.chess.com/cheating>
- Chess.com Fair Play Update, November 2025:
  <https://www.chess.com/blog/FairPlay/fair-play-update-november-2025>
- stockfish.js engine table (builds, sizes, threads):
  <https://github.com/nmrugg/stockfish.js/>
- Chess.com PubAPI help:
  <https://support.chess.com/en/articles/9650547-what-is-the-pubapi-and-how-do-i-use-it>
- More notes and measurements: [research.md](research.md)
