// Round 65: the conversion card and the phase breakdown. Conversion is the
// lead the engine recorded on the account's own turn against the result it
// finished with; phases add up the per-phase rows every review already carries.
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
  '{ leadForSide, peakLeadUpdate, reportPeakCp, leadText, reportConversion, reportPhases, gameReview, readReview, gameReport, readReport, readReportHistory, reportKey, reportHistoryKey, reportCsv, doctorRows }'
);

const FRAGMENTS = [
  '10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '40-board.js',
  '45-overlay.js', '50-engine.js', '55-pace.js', '60-analysis.js', '62-report.js',
  '65-afk.js', '70-input.js', '80-panel.js', '90-boot.js'
];

const head = (result, peakCp, extra = {}) => ({ result, peakCp, at: 1000, ...extra });

test('the lead is signed for the account colour and a mate is the ceiling', () => {
  assert.equal(api.leadForSide({ whiteCp: 450 }, 'w'), 450);
  assert.equal(api.leadForSide({ whiteCp: 450 }, 'b'), -450);
  assert.equal(api.leadForSide({ whiteCp: -120 }, 'b'), 120);
  assert.equal(api.leadForSide({ whiteCp: 0 }, 'w'), 0, 'level is a reading, not a missing score');
  assert.equal(api.leadForSide({ whiteCp: 99999 }, 'w'), 2000, 'a runaway eval is capped');
  assert.equal(api.leadForSide({ whiteCp: -99999 }, 'b'), 2000);
  assert.equal(api.leadForSide({ whiteMate: 3 }, 'w'), 2000, 'a forced mate for us is the ceiling');
  assert.equal(api.leadForSide({ whiteMate: -2 }, 'w'), -2000, 'a mate against us is the floor');
  assert.equal(api.leadForSide({ whiteMate: -2 }, 'b'), 2000);
  assert.equal(api.leadForSide({ whiteCp: null }, 'w'), null, 'no score is not zero');
  assert.equal(api.leadForSide({ whiteCp: '' }, 'w'), null);
  assert.equal(api.leadForSide({ whiteCp: true }, 'w'), null);
  assert.equal(api.leadForSide(null, 'w'), null);
  assert.equal(api.leadForSide({}, 'b'), null);
});

test('the peak only moves up and a missing peak stays missing', () => {
  assert.equal(api.peakLeadUpdate(null, 120), 120);
  assert.equal(api.peakLeadUpdate(120, 400), 400);
  assert.equal(api.peakLeadUpdate(400, 120), 400, 'a later dip does not lower the peak');
  assert.equal(api.peakLeadUpdate(400, null), 400, 'a missing score keeps the peak');
  assert.equal(api.peakLeadUpdate(null, null), null, 'no score yet is not zero');
  assert.equal(api.peakLeadUpdate(null, NaN), null);
  assert.equal(api.peakLeadUpdate(100, 5000), 2000, 'the cap holds at the update too');
  assert.equal(api.peakLeadUpdate(-250, -100), -100, 'a game that only ever lost still moves up');
});

test('a stored peak keeps zero, rejects junk and clamps the cap', () => {
  assert.equal(api.reportPeakCp(0), 0, 'zero is a real reading');
  assert.equal(api.reportPeakCp(450), 450);
  assert.equal(api.reportPeakCp(-80), -80);
  assert.equal(api.reportPeakCp(99999), 2000);
  assert.equal(api.reportPeakCp(null), null);
  assert.equal(api.reportPeakCp(undefined), null);
  assert.equal(api.reportPeakCp(''), null);
  assert.equal(api.reportPeakCp(true), null);
  assert.equal(api.reportPeakCp([]), null);
  assert.equal(api.reportPeakCp('450'), 450);
  assert.equal(api.reportPeakCp('junk'), null);
  assert.equal(api.leadText(450), '+4.5');
  assert.equal(api.leadText(-80), '-0.8');
  assert.equal(api.leadText(0), '+0.0');
  assert.equal(api.leadText(null), '');
});

test('the report stores the peak, and storage keeps or rejects it by the same rules', () => {
  const report = api.gameReport({ result: 'loss', peakCp: 620, myLosses: [] });
  assert.equal(report.peakCp, 620);
  assert.equal(api.gameReport({ result: 'win' }).peakCp, null, 'a game with no engine read has no peak');
  assert.equal(api.gameReport({ result: 'win', peakCp: 0 }).peakCp, 0, 'a never-leading game keeps its zero');
  assert.equal(api.gameReport({ result: 'win', peakCp: true }).peakCp, null);
  assert.equal(api.gameReport({ result: 'win', peakCp: 5000 }).peakCp, 2000);
  assert.equal(api.gameReport({ result: 'win', moves: 40, rating: 1200, peakCp: 420 }).peakCp, 420);

  const store = new Map();
  const previous = global.localStorage;
  global.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key)
  };
  try {
    store.set(api.reportKey('someone'), JSON.stringify(report));
    assert.equal(api.readReport('someone').peakCp, 620);
    store.set(api.reportKey('junk'), JSON.stringify({ result: 'win', peakCp: 'soon' }));
    assert.equal(api.readReport('junk').peakCp, null);
    store.set(api.reportHistoryKey('someone'), JSON.stringify([
      { result: 'loss', peakCp: 620, at: 1 },
      { result: 'win', peakCp: 0, at: 2 },
      { result: 'win', peakCp: '', at: 3 }
    ]));
    const history = api.readReportHistory('someone');
    assert.deepEqual(history.map((item) => item.peakCp), [620, 0, null]);
  } finally {
    global.localStorage = previous;
  }
});

test('the CSV copy carries the peak column', () => {
  const csv = api.reportCsv([{ result: 'loss', peakCp: 620, at: 1700000000000 }]);
  const rows = csv.split('\r\n');
  const head = rows[0].split(',');
  const col = head.indexOf('peak_cp');
  assert.ok(col >= 0, 'the export carries a peak_cp column');
  assert.equal(rows[1].split(',')[col], '620');
  assert.equal(api.reportCsv([{ result: 'win', at: 1700000000000 }]).split('\r\n')[1].split(',').at(-1), '',
    'a game with no peak exports an empty cell');
});

test('conversion counts winning leads and the ones that were given back', () => {
  const empty = api.reportConversion([]);
  assert.equal(empty.leads, 0);
  assert.equal(empty.rate, null);
  assert.equal(empty.worst, null);
  assert.equal(empty.label, 'no winning lead yet');

  const data = api.reportConversion([
    head('win', 300),    // exactly three pawns is a winning lead
    head('win', 800),
    head('draw', 500),   // a draw after a winning lead is still blown
    head('loss', 700),
    head('win', 299),    // below the line: not a lead
    { result: 'loss', at: 1 },   // no peak recorded: not a sample
    head('win', -150)    // never got level, so not a lead
  ]);
  assert.equal(data.games, 6, 'only games with a recorded peak count');
  assert.equal(data.leads, 4);
  assert.equal(data.won, 2);
  assert.equal(data.drew, 1);
  assert.equal(data.lost, 1);
  assert.equal(data.blown, 2);
  assert.equal(data.rate, 50);
  assert.deepEqual(data.worst, { peakCp: 700, result: 'loss' }, 'the biggest lead given away is the worst slip');
  assert.equal(data.best, 800);
  assert.equal(data.label, 'converted 2 of 4 · 50%');
  assert.match(data.detail, /2 won · 1 drawn · 1 lost/);

  const clean = api.reportConversion([head('win', 400), head('win', 120)]);
  assert.equal(clean.blown, 0);
  assert.equal(clean.rate, 100);
  assert.equal(clean.worst, null);
});

test('the review counts its phases and the archive adds them up', () => {
  const review = api.gameReview([
    { ply: 1, side: 'w', san: 'e4', loss: 4, phase: 'opening', piece: 'pawn', clock: 300 },
    { ply: 17, side: 'w', san: 'Qh5', loss: 220, phase: 'middle', piece: 'queen', clock: 200 },
    { ply: 19, side: 'w', san: 'Nf3', loss: 60, phase: 'middle', piece: 'knight', clock: 180 }
  ]);
  assert.deepEqual(review.phases, {
    opening: { lost: 4, errors: 0, moves: 1 },
    middle: { lost: 280, errors: 2, moves: 2 },
    endgame: { lost: 0, errors: 0, moves: 0 }
  }, 'a phase with no move keeps zero instead of disappearing');

  const data = api.reportPhases([
    { result: 'loss', at: 1, review: { errors: 2, inaccuracy: 1, mistake: 0, blunder: 1, phases: review.phases } },
    {
      result: 'win', at: 2,
      review: {
        errors: 1, inaccuracy: 0, mistake: 1, blunder: 0,
        phases: {
          opening: { lost: 10, errors: 0, moves: 5 },
          middle: { lost: 90, errors: 1, moves: 4 },
          endgame: { lost: 30, errors: 0, moves: 6 }
        }
      }
    },
    { result: 'win', at: 3 }   // no review: not a sample
  ]);
  assert.equal(data.games, 2);
  assert.equal(data.totalLost, 414);
  assert.deepEqual(data.rows.map((row) => row.lost), [14, 370, 30]);
  assert.deepEqual(data.rows.map((row) => row.errors), [0, 3, 0]);
  assert.deepEqual(data.rows.map((row) => row.moves), [6, 6, 6]);
  assert.deepEqual(data.rows.map((row) => row.share), [3, 89, 7]);
  assert.equal(data.worst.key, 'middle');
  assert.match(data.label, /^middle game · 89% of the loss$/);

  const clean = api.reportPhases([{
    result: 'win', at: 1,
    review: {
      errors: 0,
      phases: {
        opening: { lost: 0, errors: 0, moves: 4 },
        middle: { lost: 0, errors: 0, moves: 4 },
        endgame: { lost: 0, errors: 0, moves: 2 }
      }
    }
  }]);
  assert.equal(clean.games, 1);
  assert.equal(clean.worst, null);
  assert.equal(clean.label, 'clean games');
  assert.equal(clean.rows[0].share, null, 'a zero total has no share to invent');

  const none = api.reportPhases([]);
  assert.equal(none.games, 0);
  assert.equal(none.rows.length, 3);
  assert.equal(none.label, 'no reviewed games');
});

test('a stored phase breakdown is cleaned field by field and old reviews read null', () => {
  const base = { errors: 1, inaccuracy: 0, mistake: 1, blunder: 0 };
  const kept = api.readReview({
    ...base,
    phases: {
      opening: { lost: '12', errors: 1, moves: 3 },
      middle: { lost: true, errors: -4, moves: '' },
      endgame: 'junk'
    }
  });
  assert.deepEqual(kept.phases, {
    opening: { lost: 12, errors: 1, moves: 3 },
    middle: { lost: 0, errors: 0, moves: 0 },
    endgame: { lost: 0, errors: 0, moves: 0 }
  });
  assert.equal(api.readReview(base).phases, null, 'a review stored before phases has none');
  assert.equal(api.readReview({ ...base, phases: { opening: null, middle: null, endgame: null } }).phases, null,
    'an object with nothing usable is no breakdown');
});

test('the setup check names conversion only when the archive was handed over', () => {
  const conversion = api.reportConversion([head('win', 600), head('loss', 500)]);
  const rows = api.doctorRows({ conversion });
  const row = rows.find((item) => item.label === 'Conversion');
  assert.ok(row, 'a conversion row is present when the archive exists');
  assert.equal(row.state, 'warn', 'a blown lead asks for a look');
  assert.match(row.value, /converted 1 of 2/);
  assert.equal(api.doctorRows({}).some((item) => item.label === 'Conversion'), false,
    'no archive, no conversion row');
  const clean = api.doctorRows({ conversion: api.reportConversion([head('win', 600)]) });
  assert.equal(clean.find((item) => item.label === 'Conversion').state, 'ok');
});

test('the panel paints the conversion, phase and peak rows', () => {
  const { api: booted, stop } = bootSource(FRAGMENTS.map(read).join('\n'));
  try {
    const phases = {
      opening: { lost: 14, errors: 0, moves: 6 },
      middle: { lost: 370, errors: 3, moves: 6 },
      endgame: { lost: 30, errors: 0, moves: 6 }
    };
    const archive = [
      { result: 'win', color: 'white', opening: 'e4', at: 1000, peakCp: 800, review: { errors: 0, inaccuracy: 0, mistake: 0, blunder: 0, phases } },
      {
        result: 'draw', color: 'white', opening: 'e4', at: 2000, peakCp: 500,
        review: {
          errors: 1, inaccuracy: 0, mistake: 1, blunder: 0,
          phases: {
            opening: { lost: 0, errors: 0, moves: 4 },
            middle: { lost: 0, errors: 0, moves: 4 },
            endgame: { lost: 0, errors: 0, moves: 2 }
          }
        }
      },
      { result: 'loss', color: 'white', opening: 'e4', at: 3000, peakCp: 650 }
    ];
    booted.panel.render({
      ...booted.statusView(),
      report: { result: 'loss', at: 3000, peakCp: 650, review: null },
      reportHistory: archive
    });
    assert.equal(booted.panel.el.convSummary.textContent, '33%');
    assert.equal(booted.panel.el.convLeads.textContent, '3');
    assert.equal(booted.panel.el.convWon.textContent, '1 · 33%');
    assert.equal(booted.panel.el.convBlown.textContent, '2 (1D 1L)');
    assert.equal(booted.panel.el.convWorst.textContent, '+6.5 loss');
    assert.match(booted.panel.el.convSamples.textContent, /3 games read/);
    assert.equal(booted.panel.el.phaseSummary.textContent, 'middle game · 89% of the loss');
    assert.match(booted.panel.el.phaseOpening.textContent, /^14 cp · 0 err · 3%$/);
    assert.match(booted.panel.el.phaseMiddle.textContent, /^370 cp · 3 err · 89%$/);
    assert.match(booted.panel.el.phaseEndgame.textContent, /^30 cp · 0 err · 7%$/);
    assert.match(booted.panel.el.phaseSamples.textContent, /2 reviewed/);
    assert.equal(booted.panel.el.reviewPeak.textContent, '+6.5');

    booted.panel.render({
      ...booted.statusView(),
      report: { result: 'win', at: 4000, review: null },
      reportHistory: []
    });
    assert.equal(booted.panel.el.convSummary.textContent, '–');
    assert.equal(booted.panel.el.convWorst.textContent, '–');
    assert.equal(booted.panel.el.phaseSummary.textContent, '–');
    assert.equal(booted.panel.el.phaseOpening.textContent, '–');
    assert.equal(booted.panel.el.reviewPeak.textContent, '–');
  } finally {
    stop();
  }
});

test('the boot keeps the best lead on the account turn and ignores a stale line', () => {
  const { api: booted, stop } = bootSource(FRAGMENTS.map(read).join('\n'));
  try {
    assert.equal(booted.state.peakLead, null, 'no engine read yet is not zero');
    const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    assert.equal(typeof booted.notePeakLead, 'function', 'the harness exports notePeakLead');
    booted.state.snapshot = { fen, flipped: false };
    booted.notePeakLead({ fen, lines: [{ whiteCp: 420 }] });
    assert.equal(booted.state.peakLead, 420);
    booted.notePeakLead({ fen, lines: [{ whiteCp: 120 }] });
    assert.equal(booted.state.peakLead, 420, 'a later dip does not lower the peak');
    booted.notePeakLead({ fen: 'other fen', lines: [{ whiteCp: 1500 }] });
    assert.equal(booted.state.peakLead, 420, 'a stale result is not this game');
    booted.notePeakLead({ fen, lines: [{ whiteMate: 2 }] });
    assert.equal(booted.state.peakLead, 2000, 'a forced mate is the ceiling');
    booted.state.snapshot = { fen, flipped: true };
    booted.state.peakLead = null;
    booted.notePeakLead({ fen, lines: [{ whiteCp: 400 }] });
    assert.equal(booted.state.peakLead, -400, 'as black, a white edge is our deficit');
  } finally {
    stop();
  }
});
