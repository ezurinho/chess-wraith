#!/usr/bin/env node
'use strict';

/*
 * Model-based winrate probe for the move chooser.
 *
 * It does not play chess.com games: it plays the real `chooseMove` against a
 * club-level opponent in a centipawn model. Each ply the chooser sees a list of
 * candidate moves (best, then 4, 9, 16, 28, 45, 80 and 140 cp worse) and picks
 * one; the opponent plays the best move 55% of the time and slips 10-40 cp the
 * rest. The score moves by the loss of the side that moved, and a game ends at
 * +-400 cp or after 120 plies (draw).
 *
 * The number is a regression signal for the chooser, not a rating claim. Run it
 * on two commits to compare: `node tools/winrate.js 400`.
 */

const path = require('node:path');
const { loadFragments } = require(path.join(__dirname, '..', 'tests', 'unit', 'helpers.js'));

const api = loadFragments(
  ['10-config.js', '20-utils.js', '60-analysis.js'],
  '{ chooseMove }'
);

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LOSSES = [0, 4, 9, 16, 28, 45, 80, 140];
const cfg = { humanSlackCp: 40, minThinkMs: 700, maxThinkMs: 3200, clockFloorSeconds: 12 };

function playGame(seed) {
  const rng = mulberry(seed);
  let score = 0;
  let blunders = 0;
  let moves = 0;
  for (let ply = 0; ply < 120; ply += 1) {
    const white = ply % 2 === 0;
    const mover = white ? score : -score;
    const lines = LOSSES.map((loss, index) => ({
      bestUci: `a${(index % 8) + 1}a${(index % 8) + 1}`,
      scoreCp: mover - loss,
      mateIn: null,
      evalText: '',
    }));
    let loss;
    if (white) {
      const pick = api.chooseMove(lines, cfg, { top1Streak: 0, rng });
      loss = pick ? pick.cpLoss : 0;
      moves += 1;
      if (loss >= 25) blunders += 1;
    } else {
      loss = rng() < 0.55 ? 0 : 10 + Math.floor(rng() * 30);
    }
    score += white ? -loss : loss;
    if (Math.abs(score) >= 400) {
      return { result: score > 0 ? 'win' : 'loss', blunders, moves };
    }
  }
  return { result: 'draw', blunders, moves };
}

const games = Math.max(1, Number(process.argv[2]) || 400);
const tally = { win: 0, loss: 0, draw: 0 };
let blunders = 0;
let moves = 0;
for (let i = 0; i < games; i += 1) {
  const game = playGame(1000 + i);
  tally[game.result] += 1;
  blunders += game.blunders;
  moves += game.moves;
}
const pct = (n) => `${((n / games) * 100).toFixed(1)}%`;
console.log(`games ${games}`);
console.log(`win ${tally.win} (${pct(tally.win)}) · draw ${tally.draw} (${pct(tally.draw)}) · loss ${tally.loss} (${pct(tally.loss)})`);
console.log(`blunder rate ${((blunders / Math.max(1, moves)) * 100).toFixed(1)}% of moves (>= 25 cp)`);
