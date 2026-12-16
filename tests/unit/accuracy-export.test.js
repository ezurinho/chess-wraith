// Round 69: the Accuracy card in Stats and the annotated PGN copy. Accuracy is
// the per-game number already stored with each review; the PGN marks are the
// centipawn loss of every graded move, written as a comment and a NAG.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragments } = require('./helpers');
const { bootSource } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const api = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '60-analysis.js', '62-report.js'],
  '{ reportAccuracy, reportCsv, pgnFromUci, readReview, ACCURACY_WINDOW }'
);

const FRAGMENTS = [
  '10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '40-board.js',
  '45-overlay.js', '50-engine.js', '55-pace.js', '60-analysis.js', '62-report.js',
  '65-afk.js', '70-input.js', '80-panel.js', '90-boot.js'
];
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function boot() {
  return bootSource(FRAGMENTS.map(read).join('\n'));
}

function reviewed(result, accuracy, at = 1) {
  return accuracy === undefined
    ? { result, at }
    : { result, at, review: { errors: 0, inaccuracy: 0, mistake: 0, blunder: 0, accuracy } };
}

test('accuracy aggregates reviewed games and keeps missing samples missing', () => {
  const empty = api.reportAccuracy([]);
  assert.equal(empty.games, 0);
  assert.equal(empty.mean, null);
  assert.equal(empty.recent, null);
  assert.equal(empty.prior, null);
  assert.equal(empty.trend, null);
  assert.equal(empty.direction, '');
  assert.equal(empty.best, null);
  assert.equal(empty.worst, null);
  assert.equal(empty.label, 'no reviewed games');
  assert.match(empty.detail, /Finish a game with graded moves/);
  assert.equal(api.reportAccuracy(null).games, 0, 'a missing archive is not a sample');

  assert.equal(api.reportAccuracy([reviewed('win')]).games, 0, 'a game without a review is not a sample');
  assert.equal(api.reportAccuracy([reviewed('win', undefined, 1), { result: 'win', at: 2, review: {} }]).games, 0,
    'a review without accuracy is not a sample');
  assert.equal(api.reportAccuracy([{ result: 'win', at: 1, review: { accuracy: '90' } }]).games, 0,
    'a string is not a stored reading');
  assert.equal(api.reportAccuracy([{ result: 'win', at: 1, review: { accuracy: null } }]).games, 0);
  assert.equal(api.reportAccuracy([{ result: 'maybe', at: 1, review: { accuracy: 90 } }]).games, 0,
    'a row with no real result is ignored like the rest of Stats');

  const zero = api.reportAccuracy([reviewed('loss', 0)]);
  assert.equal(zero.games, 1);
  assert.equal(zero.mean, 0, 'zero accuracy is a real reading');
  assert.equal(zero.recent, 0);
  assert.equal(zero.trend, null, 'one game has no trend');
  assert.equal(zero.label, 'mean 0%');
  assert.deepEqual(zero.best, { accuracy: 0, result: 'loss' });
  assert.match(zero.detail, /10 reviewed games are needed for a trend/);
});

test('the last five are compared with the five before them', () => {
  const archive = [];
  for (let i = 0; i < 12; i += 1) {
    const accuracy = i < 5 ? 60 : i < 7 ? 65 : 80;
    archive.push(reviewed(i % 2 ? 'loss' : 'win', accuracy, 1000 + i));
  }
  const data = api.reportAccuracy(archive);
  assert.equal(data.games, 12);
  assert.equal(data.mean, 69.2);
  assert.equal(data.recent, 80, 'the last five are all 80');
  assert.equal(data.prior, 62, 'the five before average (60+60+60+65+65)/5');
  assert.equal(data.trend, 18);
  assert.equal(data.direction, 'up');
  assert.equal(data.label, 'mean 69.2% · +18 last 5');
  assert.deepEqual(data.best, { accuracy: 80, result: 'loss' });
  assert.deepEqual(data.worst, { accuracy: 60, result: 'win' });
  assert.match(data.detail, /12 reviewed games/);
  assert.match(data.detail, /Last 5 averaged 80%, the 5 before 62%\./);

  const falling = api.reportAccuracy(Array.from({ length: 10 }, (_, i) =>
    reviewed('win', i < 5 ? 80 : 70, 2000 + i)));
  assert.equal(falling.trend, -10, '70 - 80');
  assert.equal(falling.direction, 'down');
  assert.equal(falling.label, 'mean 75% · -10 last 5');

  const flat = api.reportAccuracy(Array.from({ length: 10 }, () => reviewed('draw', 72)));
  assert.equal(flat.trend, 0);
  assert.equal(flat.direction, 'flat');
  assert.equal(flat.label, 'mean 72% · 0 last 5');

  const nine = api.reportAccuracy(Array.from({ length: 9 }, () => reviewed('win', 85)));
  assert.equal(nine.games, 9);
  assert.equal(nine.trend, null, 'nine games cannot fill two blocks of five');
  assert.equal(nine.label, 'mean 85%');
  assert.equal(nine.direction, '');
});

test('the CSV copy carries accuracy before peak_cp and leaves a missing review empty', () => {
  const csv = api.reportCsv([
    { result: 'win', at: 1700000000000, peakCp: 300, review: { errors: 1, accuracy: 78.4 } },
    { result: 'loss', at: 1700000000001, review: { errors: 0 } },
    { result: 'draw', at: 1700000000002, review: { accuracy: 0 } },
    { result: 'win', at: 1700000000003 }
  ]);
  const rows = csv.split('\r\n');
  const head = rows[0].split(',');
  assert.equal(rows[0], 'at,result,color,opening,moves,my_acpl,opp_acpl,my_perf,opp_perf,rating,delta,samples,opp_rating,blunders,accuracy,peak_cp,time_class');
  const col = head.indexOf('accuracy');
  assert.equal(col, head.indexOf('peak_cp') - 1, 'accuracy sits before peak_cp');
  assert.equal(rows[1].split(',')[col], '78.4');
  assert.equal(rows[2].split(',')[col], '', 'a review without accuracy exports an empty cell');
  assert.equal(rows[3].split(',')[col], '0', 'zero is a real reading, not an empty cell');
  assert.equal(rows[4].split(',')[col], '', 'a game with no review exports an empty cell');
  assert.equal(rows[1].split(',')[head.indexOf('peak_cp')], '300');
  assert.equal(api.reportCsv([{ result: 'win', at: 1, review: { accuracy: '90' } }]).split('\r\n')[1].split(',')[col], '');
});

test('the annotated PGN marks every graded move and plain PGN stays plain', () => {
  const moves = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6'];
  const plain = api.pgnFromUci(moves, { white: 'ezurinho', result: '1-0', accuracy: 82.4 });
  assert.equal(plain.includes('Annotator'), false, 'no marks means no Annotator tag');
  assert.equal(plain.includes('Accuracy'), false, 'plain PGN keeps its old headers');
  assert.match(plain, /1\. e4 e5 2\. Nf3 Nc6 3\. Bb5 a6 1-0\n$/);

  const annotated = api.pgnFromUci(moves, {
    white: 'ezurinho', result: '1-0', accuracy: 82.46,
    marks: [
      { ply: 1, loss: 4 },
      { ply: 2, loss: 250 },
      { ply: 3, loss: 40 },
      { ply: 5, loss: 80 },
      { ply: 6, loss: 130 },
      { ply: 7, loss: 10 },
      { ply: 2, loss: 10 },
      { ply: 'x', loss: 200 },
      { ply: 4, loss: null },
      null
    ]
  });
  const flat = annotated.replace(/\s+/g, ' ');
  assert.match(annotated, /\[Annotator "Chess Wraith"\]/);
  assert.match(annotated, /\[Accuracy "82\.5"\]/);
  assert.match(flat, /1\. e4 \{ 4 cp · clean \} e5 \$4 \{ 250 cp · blunder \} 2\. Nf3 \$6 \{ 40 cp · inaccuracy \} Nc6 3\. Bb5 \$2 \{ 80 cp · mistake \} a6 \$4 \{ 130 cp · blunder \} 1-0/);
  assert.equal(flat.includes('Nc6 $'), false, 'an unrated move stays silent and the first ply wins a duplicate');
  assert.equal(flat.includes('10 cp'), false, 'a mark past the last move is ignored');
  assert.equal(annotated.endsWith('\n'), true);
  assert.equal(annotated.split('\n')[0], '[Event "Chess Wraith"]');

  const good = api.pgnFromUci(['e2e4'], { marks: [{ ply: 1, loss: 20 }], accuracy: 120 });
  assert.match(good.replace(/\s+/g, ' '), /1\. e4 \{ 20 cp · good \} \*/);
  assert.equal(good.includes('$'), false, 'a good move gets the comment and no NAG');
  assert.equal(good.includes('[Accuracy'), false, 'an accuracy out of range is left off');
  assert.equal(api.pgnFromUci(['e2e4'], { marks: [], accuracy: 0 }).includes('[Annotator'), false);
  assert.equal(api.pgnFromUci(['e2e4', 'e7e5'], { marks: [{ ply: 1, loss: 0 }], accuracy: 0 }).includes('[Accuracy "0"]'), true);
  assert.equal(api.pgnFromUci(['e2e4'], { marks: [{ ply: 1, loss: 0 }], accuracy: 'x' }).includes('[Accuracy'), false);
});

test('the panel paints the Accuracy card from the filtered archive', () => {
  const { api: booted, stop } = boot();
  try {
    const archive = [];
    for (let i = 0; i < 12; i += 1) {
      const accuracy = i < 5 ? 60 : i < 7 ? 65 : 80;
      archive.push({
        result: i % 2 ? 'loss' : 'win', color: 'white', opening: 'e4', at: 1000 + i,
        review: { errors: 1, inaccuracy: 1, mistake: 0, blunder: 0, accuracy }
      });
    }
    booted.panel.render({ ...booted.statusView(), reportHistory: archive });
    const el = booted.panel.el;
    assert.equal(el.statAccSamples.textContent, '12 reviewed');
    assert.equal(el.statAccSummary.textContent, 'mean 69.2% · +18 last 5');
    assert.equal(el.statAccMean.textContent, '69.2%');
    assert.equal(el.statAccMean.className, '');
    assert.equal(el.statAccRecent.textContent, '80% (+18)');
    assert.equal(el.statAccRecent.className, 'good');
    assert.equal(el.statAccBest.textContent, '80% · loss');
    assert.equal(el.statAccWorst.textContent, '60% · win');
    assert.match(el.statAccSummary.title, /Last 5 averaged 80%, the 5 before 62%\./);

    booted.panel.render({
      ...booted.statusView(),
      reportHistory: [{ result: 'loss', color: 'white', opening: 'e4', at: 1, review: { errors: 0, accuracy: 45 } }]
    });
    assert.equal(el.statAccSamples.textContent, '1 reviewed');
    assert.equal(el.statAccSummary.textContent, 'mean 45%');
    assert.equal(el.statAccMean.textContent, '45%');
    assert.equal(el.statAccMean.className, 'warn');
    assert.equal(el.statAccRecent.textContent, '45%');
    assert.equal(el.statAccRecent.className, '');
    assert.equal(el.statAccBest.textContent, '45% · loss');
    assert.equal(el.statAccWorst.textContent, '45% · loss');

    booted.panel.render({ ...booted.statusView(), reportHistory: [] });
    assert.equal(el.statAccSamples.textContent, 'reviewed games');
    assert.equal(el.statAccSummary.textContent, '–');
    assert.equal(el.statAccMean.textContent, '–');
    assert.equal(el.statAccRecent.textContent, '–');
    assert.equal(el.statAccBest.textContent, '–');
    assert.equal(el.statAccWorst.textContent, '–');
  } finally {
    stop();
  }
});

test('the copy annotated PGN button carries the graded marks and the game accuracy', async () => {
  const { window, api: booted, stop } = boot();
  try {
    let copied = '';
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text) => { copied = text; } },
    });
    booted.state.autoPlay = false;
    booted.state.snapshot = { fen: START, turn: 'w', turnCertain: true, flipped: false, ply: 2, uciMoves: ['e2e4', 'e7e5'] };
    booted.state.gameOverSeen = true;
    booted.state.lastReport = {
      result: 'win', moves: 2, color: 'white', rating: 1334, at: Date.now(),
      review: { errors: 1, inaccuracy: 0, mistake: 1, blunder: 0, accuracy: 88.5 }
    };
    booted.state.moveLog = [
      { ply: 1, side: 'w', san: 'e4', loss: 4 },
      { ply: 3, side: 'w', san: 'Nf3', loss: 60 }
    ];
    booted.panel.el.copyAnnotated.dispatchEvent(new window.Event('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.match(copied, /\[Annotator "Chess Wraith"\]/);
    assert.match(copied, /\[Accuracy "88\.5"\]/);
    assert.match(copied.replace(/\s+/g, ' '), /1\. e4 \{ 4 cp · clean \} e5 1-0/);
    assert.match(booted.state.warn, /annotated PGN copied/);
    // The engine settling must not wipe the copy confirmation.
    booted.engine.onReady('ready');
    assert.match(booted.state.warn, /annotated PGN copied/);

    // The plain copy button is unchanged: no marks, no accuracy tag.
    booted.panel.el.copyPgn.dispatchEvent(new window.Event('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(copied.includes('Annotator'), false);
    assert.equal(copied.includes('Accuracy'), false);
    assert.match(copied, /1\. e4 e5 1-0\n$/);
    assert.match(booted.state.warn, /PGN copied/);

    // No move list is still the same empty message.
    booted.state.snapshot = { fen: START, turn: 'w', turnCertain: true, flipped: false, ply: 0, uciMoves: null };
    copied = '';
    booted.panel.el.copyAnnotated.dispatchEvent(new window.Event('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.match(booted.state.warn, /no move list to copy yet/);
    assert.equal(copied, '');
  } finally {
    stop();
  }
});

test('the annotated copy button is wired and the move log keeps a full game', () => {
  const { api: booted, stop } = boot();
  try {
    assert.equal(booted.panel.el.copyAnnotated.textContent, 'copy annotated PGN');
    assert.match(booted.panel.el.copyAnnotated.title, /centipawns and mark/);
    // A long game of our own moves stays until 120 of them, instead of the old 40.
    booted.state.moveLog = [];
    for (let i = 0; i < 120; i += 1) {
      booted.state.moveLog.push({ ply: i + 1, side: i % 2 ? 'b' : 'w', san: `M${i + 1}`, loss: 5 });
    }
    const snap = booted.Chess.parseFen(START);
    snap.plyCount = 0;
    booted.settleLandedMove(null, snap, { cpLoss: 5, beforeCp: null }, 'e2e4');
    assert.equal(booted.state.moveLog.length, 120, 'the cap holds at 120 of our own moves');
    assert.equal(booted.state.moveLog.at(-1).san, 'e4');
    assert.equal(booted.state.moveLog[0].ply, 2, 'the oldest entry went');
  } finally {
    stop();
  }
});
