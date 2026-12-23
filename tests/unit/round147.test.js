// Round 147: the mistake themes card groups the flagged moves of your
// reviewed games by the plain reason stored on each row. A theme with a retry
// puzzle opens that puzzle in the Retry card; a theme without one is text.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragments } = require('./helpers');
const { bootSource } = require('./harness');
const { ALL_FRAGMENTS } = require('./fragments.js');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const KEY = 'chess-wraith-settings-v1:tester';
const PAWN = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
const KINGS = '4k3/8/8/8/8/8/8/4K3 b - - 0 1';
const ROOKS = 'r3k3/8/8/8/8/8/8/R3K3 w - - 0 1';
const MATE = '4r1k1/8/8/8/8/8/5PPP/6K1 w - - 0 1';

const analysis = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '60-analysis.js'],
  '{ mistakeTheme }'
);
const bare = loadFragments(
  ['10-config.js', '20-utils.js', '60-analysis.js'],
  '{ mistakeTheme }'
);
const report = loadFragments(
  ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '60-analysis.js', '62-report.js'],
  '{ reportMistakeThemes, reportRetryPuzzles }'
);

function boot(seed) {
  return bootSource(ALL_FRAGMENTS.map(read).join('\n'), seed ? { seed } : {});
}

const GAME_A = {
  result: 'loss', color: 'white', opening: 'e4', at: 1000,
  review: {
    errors: 1,
    flagged: [{
      ply: 5, side: 'w', san: 'e3', loss: 120, label: 'mistake', best: 'e4',
      why: 'leaves the pawn on e3 hanging', fen: PAWN, uci: 'e2e3', bestUci: 'e2e4'
    }]
  }
};
const GAME_B = {
  result: 'loss', color: 'black', opening: 'd4', at: 2000,
  review: {
    errors: 1,
    flagged: [{
      ply: 6, side: 'b', san: 'Kd7', loss: 200, label: 'blunder', best: 'Ke7',
      why: 'misses the pin on b5', fen: KINGS, uci: 'e8d7', bestUci: 'e8e7'
    }]
  }
};
const GAME_C = {
  result: 'loss', color: 'white', opening: 'c4', at: 3000,
  review: {
    errors: 2,
    flagged: [
      {
        ply: 5, side: 'w', san: 'Ra2', loss: 150, label: 'blunder', best: 'Rxa8',
        why: 'leaves the rook on a1 hanging', fen: ROOKS, uci: 'a1a2', bestUci: 'a1a8'
      },
      {
        ply: 7, side: 'w', san: 'Kh1', loss: 80, label: 'mistake', best: 'Re1',
        why: 'allows mate in 1', fen: MATE, uci: 'g1h1', bestUci: 'g1f1'
      }
    ]
  }
};
const GAME_D = {
  result: 'loss', color: 'white', opening: 'e4', at: 4000,
  review: {
    errors: 1,
    flagged: [{
      ply: 5, side: 'w', san: 'e3', loss: 90, label: 'mistake', best: 'e4',
      why: 'leaves the pawn on e3 hanging', fen: PAWN, uci: 'e2e3', bestUci: 'e2e4'
    }]
  }
};
const GAME_E = {
  result: 'loss', color: 'white', opening: 'g3', at: 5000,
  review: {
    errors: 1,
    flagged: [{
      ply: 5, side: 'w', san: 'Kd1', loss: 60, label: 'mistake', best: 'Kf1',
      why: 'misses mate in 3'
    }]
  }
};
const GAME_F = {
  result: 'loss', color: 'white', opening: 'a3', at: 6000,
  review: {
    errors: 1,
    flagged: [{ ply: 5, side: 'w', san: 'a3', loss: 40, label: 'inaccuracy', best: 'a4' }]
  }
};
const GAME_G = {
  result: 'loss', color: 'white', opening: 'b3', at: 7000,
  review: { errors: 0, flagged: [] }
};
const GAME_H = { result: 'loss', color: 'white', opening: 'b4', at: 8000, review: null };
const GAME_I = {
  result: 'loss', color: 'white', opening: 'h3', at: 9000,
  review: {
    errors: 1,
    flagged: [{
      ply: 5, side: 'w', san: 'Nf3', loss: 300, label: 'blunder', best: 'Nxh3',
      why: 'misses winning the knight on h3'
    }]
  }
};

test('mistakeTheme maps the plain reasons to named themes', () => {
  assert.deepEqual(analysis.mistakeTheme('allows mate in 1'), { key: 'allow-mate', label: 'allows mate in 1' });
  assert.deepEqual(analysis.mistakeTheme('misses mate'), { key: 'miss-mate', label: 'misses mate' });
  assert.deepEqual(analysis.mistakeTheme('misses mate in 3'), { key: 'miss-mate', label: 'misses mate' });
  assert.deepEqual(analysis.mistakeTheme('misses the promotion'), { key: 'miss-promo', label: 'misses the promotion' });
  assert.deepEqual(analysis.mistakeTheme('misses winning the knight on h3'), { key: 'miss-win', label: 'misses a win' });
  assert.deepEqual(analysis.mistakeTheme('misses the fork on d5'), { key: 'miss-fork', label: 'misses a fork' });
  assert.deepEqual(analysis.mistakeTheme('misses the pin on b5'), { key: 'miss-pin', label: 'misses a pin' });
  assert.deepEqual(analysis.mistakeTheme('leaves the rook on a1 hanging'), { key: 'hang', label: 'leaves a piece hanging' });
  assert.deepEqual(analysis.mistakeTheme('leaves the knight on f6 hanging'), { key: 'hang', label: 'leaves a piece hanging' });
  assert.deepEqual(analysis.mistakeTheme('  allows mate in 1  '), { key: 'allow-mate', label: 'allows mate in 1' }, 'spaces around the reason are trimmed');
  assert.equal(analysis.mistakeTheme('misses mate in many'), null, 'a mate without a number is not a theme');
  assert.equal(analysis.mistakeTheme('leaves the rook on a1'), null, 'a hanging line needs the hanging word');
  assert.equal(analysis.mistakeTheme('something else'), null);
  assert.equal(analysis.mistakeTheme(''), null);
  assert.equal(analysis.mistakeTheme('   '), null);
  assert.equal(analysis.mistakeTheme(null), null);
  assert.equal(analysis.mistakeTheme(7), null);
  assert.equal(bare.mistakeTheme('misses the promotion').key, 'miss-promo', 'the theme map needs no chess engine');
});

test('reportMistakeThemes groups the flagged moves by theme and links a retry puzzle', () => {
  const list = [GAME_A, GAME_B, GAME_C, GAME_D, GAME_E, GAME_F, GAME_G, GAME_H, GAME_I];
  const themes = report.reportMistakeThemes(list);
  assert.equal(themes.total, 8);
  assert.equal(themes.tagged, 7);
  assert.equal(themes.untagged, 1);
  assert.equal(themes.label, '7 tagged · 8 errors');
  assert.equal(themes.detail, 'Plain reason on 7 of 8 flagged moves. Most common: leaves a piece hanging (3).');
  assert.deepEqual(themes.rows.map((row) => row.key), ['hang', 'miss-win', 'miss-pin', 'allow-mate', 'miss-mate'], 'count first, then loss, then label');
  assert.deepEqual(themes.rows[0], {
    key: 'hang', label: 'leaves a piece hanging', count: 3, loss: 360, games: 3, puzzleId: '3000:5:Ra2:150'
  }, 'three hanging moves over three games link the costliest puzzle');
  assert.deepEqual(themes.rows[1], {
    key: 'miss-win', label: 'misses a win', count: 1, loss: 300, games: 1, puzzleId: ''
  }, 'a theme without a stored position has no puzzle');
  assert.deepEqual(themes.rows[2], {
    key: 'miss-pin', label: 'misses a pin', count: 1, loss: 200, games: 1, puzzleId: '2000:6:Kd7:200'
  });
  assert.deepEqual(themes.rows[3], {
    key: 'allow-mate', label: 'allows mate in 1', count: 1, loss: 80, games: 1, puzzleId: '3000:7:Kh1:80'
  });
  assert.deepEqual(themes.rows[4], {
    key: 'miss-mate', label: 'misses mate', count: 1, loss: 60, games: 1, puzzleId: ''
  });

  // Two rows of the same theme in one game count one game, not two.
  const twice = report.reportMistakeThemes([{
    result: 'loss', color: 'white', at: 1000,
    review: {
      flagged: [
        { ply: 5, side: 'w', san: 'e3', loss: 120, label: 'mistake', why: 'leaves the pawn on e3 hanging' },
        { ply: 9, side: 'w', san: 'd3', loss: 80, label: 'mistake', why: 'leaves the pawn on d3 hanging' }
      ]
    }
  }]);
  assert.equal(twice.rows[0].count, 2);
  assert.equal(twice.rows[0].games, 1, 'two moves in one game are one game');
  assert.equal(twice.rows[0].loss, 200);
  assert.equal(twice.rows[0].puzzleId, '', 'no stored position means no retry link');

  // A theme whose puzzles fall outside the retry queue keeps no link.
  const many = [];
  for (let i = 0; i < 25; i += 1) {
    many.push({
      result: 'loss', color: 'white', at: 1000 + i,
      review: {
        flagged: [{
          ply: 5, side: 'w', san: 'e3', loss: 400 - i, label: 'blunder', best: 'e4',
          why: 'leaves the pawn on e3 hanging', fen: PAWN, uci: 'e2e3', bestUci: 'e2e4'
        }]
      }
    });
  }
  many.push({
    result: 'loss', color: 'white', at: 5000,
    review: {
      flagged: [{
        ply: 5, side: 'w', san: 'Kh1', loss: 10, label: 'mistake', best: 'Re1',
        why: 'allows mate in 1', fen: MATE, uci: 'g1h1', bestUci: 'g1f1'
      }]
    }
  });
  const capped = report.reportMistakeThemes(many);
  assert.equal(capped.rows[0].key, 'hang');
  assert.equal(capped.rows[0].puzzleId, '1000:5:e3:400', 'the costliest puzzle of the theme is the first in the retry queue');
  assert.equal(capped.rows[1].key, 'allow-mate');
  assert.equal(capped.rows[1].puzzleId, '', 'a puzzle past the retry cap has no link');
  assert.equal(report.reportRetryPuzzles(many).length, 20, 'the retry queue keeps its cap');

  // Empty and junk input: honest empty state, no invented themes.
  const empty = report.reportMistakeThemes(null);
  assert.deepEqual(empty, {
    total: 0,
    tagged: 0,
    untagged: 0,
    rows: [],
    label: 'no themes yet',
    detail: 'Finish a reviewed game with a flagged move to see the themes.'
  });
  const junk = report.reportMistakeThemes([
    null,
    {},
    { result: 'loss', review: { flagged: 'x' } },
    { result: 'loss', review: { flagged: [null, 5, { why: 7, loss: 'bad' }, { why: 'misses mate', loss: 'bad' }] } }
  ]);
  assert.equal(junk.total, 2);
  assert.equal(junk.tagged, 1);
  assert.equal(junk.untagged, 1);
  assert.equal(junk.label, '1 tagged · 2 errors');
  assert.equal(junk.detail, 'Plain reason on 1 of 2 flagged moves. Most common: misses mate (1).');
  assert.deepEqual(junk.rows, [{ key: 'miss-mate', label: 'misses mate', count: 1, loss: 0, games: 1, puzzleId: '' }]);
  const noReason = report.reportMistakeThemes([GAME_F]);
  assert.equal(noReason.label, '0 tagged · 1 error');
  assert.equal(noReason.detail, 'Plain reason on 0 of 1 flagged move.');
  assert.deepEqual(noReason.rows, []);

  // A retry puzzle whose reason is not a theme is skipped by the link pass.
  const odd = report.reportMistakeThemes([{
    result: 'loss', color: 'white', at: 1000,
    review: {
      flagged: [{
        ply: 5, side: 'w', san: 'e3', loss: 120, label: 'mistake', best: 'e4',
        why: 'odd reason', fen: PAWN, uci: 'e2e3', bestUci: 'e2e4'
      }]
    }
  }]);
  assert.equal(odd.total, 1);
  assert.equal(odd.tagged, 0);
  assert.deepEqual(odd.rows, []);

  // A long corrupt reason can read as a theme only after the 60-char cut the
  // retry puzzle stores: the link pass finds no row and skips it.
  const longWhy = `leaves the ${'x'.repeat(41)} hangingzzz`;
  assert.equal(longWhy.length, 63);
  const cut = report.reportMistakeThemes([{
    result: 'loss', color: 'white', at: 1000,
    review: {
      flagged: [{
        ply: 5, side: 'w', san: 'e3', loss: 120, label: 'mistake', best: 'e4',
        why: longWhy, fen: PAWN, uci: 'e2e3', bestUci: 'e2e4'
      }]
    }
  }]);
  assert.equal(cut.total, 1);
  assert.equal(cut.tagged, 0);
  assert.deepEqual(cut.rows, []);
  assert.equal(report.reportRetryPuzzles([{
    result: 'loss', color: 'white', at: 1000,
    review: {
      flagged: [{
        ply: 5, side: 'w', san: 'e3', loss: 120, label: 'mistake', best: 'e4',
        why: longWhy, fen: PAWN, uci: 'e2e3', bestUci: 'e2e4'
      }]
    }
  }])[0].why, `leaves the ${'x'.repeat(41)} hanging`, 'the retry puzzle keeps the first 60 chars');
});

test('the panel boots with the mistake themes card and opens a theme in Retry', () => {
  const { window, api, stop } = boot((store) => store.setItem(KEY, '{}'));
  try {
    api.state.autoPlay = false;
    api.state.thinking = true;
    api.panel.setTab('stats', false);
    const el = api.panel.el;

    // No reviewed games: an honest empty state.
    api.refreshPanel();
    assert.equal(el.themeSamples.textContent, 'from your reviews');
    assert.equal(el.themeSummary.textContent, '–');
    assert.equal(el.themeList.querySelectorAll('.theme-item').length, 0);
    assert.equal(el.themeList.querySelector('.empty').textContent, 'no themes yet');
    assert.equal(el.themeList.getAttribute('aria-label'), 'No mistake themes yet');

    api.state.reportHistory = [GAME_A, GAME_B, GAME_C, GAME_D, GAME_E, GAME_F, GAME_G, GAME_H, GAME_I];
    api.refreshPanel();
    assert.equal(el.themeSamples.textContent, '5 themes');
    assert.equal(el.themeSummary.textContent, '7 tagged · 8 errors');
    assert.equal(el.themeSummary.title, 'Plain reason on 7 of 8 flagged moves. Most common: leaves a piece hanging (3).');
    const rows = [...el.themeList.querySelectorAll('.theme-item')];
    assert.deepEqual(rows.map((row) => row.dataset.theme), ['hang', 'miss-win', 'miss-pin', 'allow-mate', 'miss-mate']);
    assert.equal(rows[0].tagName, 'BUTTON', 'a theme with a retry puzzle is a button');
    assert.equal(rows[0].dataset.static, undefined);
    assert.equal(rows[0].querySelector('b').textContent, 'leaves a piece hanging');
    assert.equal(rows[0].querySelector('.wr-head span').textContent, '3 games');
    assert.equal(rows[0].querySelector('i').textContent, '3 moves · click to retry the worst one');
    assert.equal(rows[0].querySelector('.wr-meta').textContent, '-360 cp');
    assert.equal(rows[0].getAttribute('aria-label'), 'leaves a piece hanging, 3 flagged moves over 3 games, 360 centipawns lost, click to retry the worst one');
    assert.equal(rows[1].tagName, 'DIV', 'a theme without a retry puzzle is plain text');
    assert.equal(rows[1].dataset.static, 'true');
    assert.equal(rows[1].querySelector('i').textContent, '1 move');
    assert.equal(rows[1].getAttribute('aria-label'), 'misses a win, 1 flagged move over 1 game, 300 centipawns lost');
    assert.equal(el.themeList.getAttribute('aria-label'), 'Mistake themes: leaves a piece hanging 3, misses a win 1, misses a pin 1');

    // Click the hanging theme: the Retry card opens its costliest puzzle.
    rows[0].click();
    assert.equal(api.panel.retryId, '3000:5:Ra2:150');
    assert.equal(el.retryPrompt.textContent, 'find a better move · 3. · blunder · -150 cp');
    assert.equal(el.retryBoard.hidden, false);
    assert.equal(el.retryBoard.querySelectorAll('.retry-cell').length, 64);
    assert.equal(el.retryBoard.querySelector('.retry-cell[data-sq="a1"] .retry-piece').textContent, '♜');
    assert.equal(el.themeList.querySelectorAll('.theme-item').length, 5, 'the theme rows stay in place after the click');

    // A single theme reads in the singular and a missing reason is counted.
    api.state.reportHistory = [GAME_E];
    api.refreshPanel();
    assert.equal(el.themeSamples.textContent, '1 theme');
    assert.equal(el.themeSummary.textContent, '1 tagged · 1 error');
    assert.equal(el.themeSummary.title, 'Plain reason on 1 of 1 flagged move. Most common: misses mate (1).');
    const one = el.themeList.querySelector('.theme-item');
    assert.equal(one.tagName, 'DIV');
    assert.equal(one.querySelector('.wr-head span').textContent, '1 game');
    assert.equal(one.querySelector('i').textContent, '1 move');
    assert.equal(one.getAttribute('aria-label'), 'misses mate, 1 flagged move over 1 game, 60 centipawns lost');
    assert.equal(el.themeList.getAttribute('aria-label'), 'Mistake themes: misses mate 1');

    // Only an untagged mistake: the card says so instead of inventing a theme.
    api.state.reportHistory = [GAME_F];
    api.refreshPanel();
    assert.equal(el.themeSamples.textContent, 'from your reviews');
    assert.equal(el.themeSummary.textContent, '0 tagged · 1 error');
    assert.equal(el.themeSummary.title, 'Plain reason on 0 of 1 flagged move.');
    assert.equal(el.themeList.querySelector('.empty').textContent, 'no themes yet');
    assert.equal(el.themeList.getAttribute('aria-label'), 'No mistake themes yet');
  } finally {
    stop();
  }
});

test('the source, bundle and stylesheet carry the round 147 pieces', () => {
  const bundle = fs.readFileSync(path.join(ROOT, 'chess-wraith.user.js'), 'utf8');
  const markup = read('81-panel-html.js');
  const panel = read('82-panel.js');
  const reportSrc = read('62-report.js');
  const analysisSrc = read('60-analysis.js');
  const css = read('80-panel-css.js');
  for (const piece of ['data-el="themeList"', 'data-el="themeSummary"', 'data-el="themeSamples"', 'Mistake themes']) {
    assert.ok(markup.includes(piece), `markup missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['function mistakeTheme(']) {
    assert.ok(analysisSrc.includes(piece), `analysis missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['function reportMistakeThemes(']) {
    assert.ok(reportSrc.includes(piece), `report missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['paintThemes(data)', 'reportMistakeThemes(filtered)', 'theme-item', 'click to retry the worst one']) {
    assert.ok(panel.includes(piece), `panel missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
  for (const piece of ['.worst-row[data-static="true"]']) {
    assert.ok(css.includes(piece), `stylesheet missing ${piece}`);
    assert.ok(bundle.includes(piece), `bundle missing ${piece}`);
  }
});
