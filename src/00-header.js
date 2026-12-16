// ==UserScript==
// @name         CHESS WRAITH
// @namespace    chess.wraith
// @version      1.101.100
// @updateURL    https://github.com/ezurinho/chess-wraith/releases/latest/download/chess-wraith.meta.js
// @downloadURL  https://github.com/ezurinho/chess-wraith/releases/latest/download/chess-wraith.user.js
// @description  Human-paced Chess.com assistant: local Stockfish 19 NNUE, evaluation, candidate lines and auto-play that waits like a person and keeps playing, AFK, until you press Stop. One account, no passwords, no telemetry.
// @homepageURL  https://github.com/ezurinho/chess-wraith
// @supportURL   https://github.com/ezurinho/chess-wraith/issues
// @author       CHESS WRAITH
// @match        https://www.chess.com/*
// @icon         https://raw.githubusercontent.com/ezurinho/chess-wraith/main/assets/logo.svg
// @license      MIT
// @grant        none
// @run-at       document-idle
// @noframes
// ==/UserScript==

/*
===================================================================================
QUICK CONFIGURATION
===================================================================================

Everything adjustable lives in CONFIG, in src/10-config.js, and at runtime in the
panel's gear menu. Nothing is hidden:

  CONFIG.autoPlayOnLoad -> true: AUTO starts with the page and has no off switch;
                           the square Stop button pauses this tab.
  CONFIG.targetElo      -> strength requested from Stockfish (UCI_Elo); 0 follows
                           the signed-in account's own rating.
  CONFIG.maxDepth       -> search depth ceiling per position.
  CONFIG.moveTimeMs     -> search time ceiling per position.
  CONFIG.humanSlackCp   -> centipawns of slack used to pick a human-looking
                           move instead of always move #1.
  CONFIG.sessionMaxGames / sessionMaxMs -> 0 by default: the run continues until
                           Stop. Set a number to arm a cap.

AUTO and AFK are ON on first run and stay on across restarts; Stop (the square
button or Alt+Shift+S) is the only pause. Nothing is sent anywhere: the engine,
the board reader and the panel all run in this tab.
*/
