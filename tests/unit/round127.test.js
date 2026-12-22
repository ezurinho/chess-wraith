// Round 127: full auto PGN. Every finished game is written to the PGN folder
// picked once with export PGN (use %LOCALAPPDATA%\chess-wraith\pgn), with no
// click, no picker and never the browser Downloads folder. The Tune AFK card
// shows the whole unattended loop in one line: auto play, the next-game ladder
// and the PGN auto-save.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadFragments } = require('./helpers');
const { bootSource } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
const api = loadFragments(['65-afk.js'], '{ fullAutoView }');
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const FRAGMENTS = [
  '10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '40-board.js',
  '45-overlay.js', '50-engine.js', '55-pace.js', '60-analysis.js', '62-report.js',
  '65-afk.js', '70-input.js', '80-panel.js', '90-boot.js'
];

function boot(globals) {
  return bootSource(FRAGMENTS.map(read).join('\n'), globals ? { globals } : {});
}

// The folder handle the browser keeps in IndexedDB: one map keyed by store key.
function fakeIndexedDB(store) {
  return {
    open() {
      const req = {};
      const db = {
        objectStoreNames: { contains: () => true },
        transaction() {
          const tx = {};
          const os = {
            get(key) {
              const get = {};
              queueMicrotask(() => {
                get.result = store.has(key) ? store.get(key) : undefined;
                if (get.onsuccess) get.onsuccess();
              });
              return get;
            },
            put(value, key) { store.set(key, value); }
          };
          tx.objectStore = () => os;
          queueMicrotask(() => { if (tx.oncomplete) tx.oncomplete(); });
          return tx;
        }
      };
      queueMicrotask(() => {
        req.result = db;
        if (req.onupgradeneeded) req.onupgradeneeded();
        if (req.onsuccess) req.onsuccess();
      });
      return req;
    }
  };
}

function fakeFolder(permission = 'granted') {
  const files = [];
  const dir = {
    queryPermission: async () => permission,
    getFileHandle: async (name) => ({
      createWritable: async () => ({
        write: async (text) => { files.push({ name, text }); },
        close: async () => {}
      })
    })
  };
  return { dir, files };
}

test('full auto line names all three gears and never claims one that is off', () => {
  const playing = api.fullAutoView({ autoPlay: true, gameOverSeen: false, autoSavePgn: true, pgnStatus: 'PGN auto-save on · saved in browser', games: 3 });
  assert.equal(playing.state, 'playing');
  assert.equal(playing.text, 'full auto · game 3 · playing · next game armed · PGN auto-save on · saved in browser');
  const next = api.fullAutoView({ autoPlay: true, gameOverSeen: true, rematchRounds: 2, pgnStatus: 'auto-saved chess-wraith-1.127.0-202612201800.pgn', games: 4 });
  assert.equal(next.state, 'next');
  assert.equal(next.text, 'full auto · game 4 · next game retry 2 · auto-saved chess-wraith-1.127.0-202612201800.pgn');
  const first = api.fullAutoView({ autoPlay: true, gameOverSeen: true, rematchRounds: 0 });
  assert.equal(first.text, 'full auto · next game now · PGN auto-save on');
  const paused = api.fullAutoView({ autoPlay: false, gameOverSeen: true, rematchRounds: 3 });
  assert.equal(paused.state, 'paused');
  assert.match(paused.text, /^full auto paused · press AUTO to resume · /);
  const off = api.fullAutoView({ autoPlay: true, autoSavePgn: false });
  assert.equal(off.state, 'playing');
  assert.match(off.text, /PGN auto-save off$/);
  assert.equal(api.fullAutoView(null).state, 'paused');
});

test('auto-save is on by default and keeps the finished game in the browser archive', async () => {
  const { api: booted, stop } = boot();
  try {
    assert.equal(booted.cfg.autoSavePgn, true);
    assert.equal(booted.statusView().pgnAuto, 'PGN auto-save on · saved in browser');
    booted.state.snapshot = { fen: START, turn: 'w', turnCertain: true, flipped: false, ply: 2, uciMoves: ['e2e4', 'e7e5'] };
    assert.equal(await booted.autoSavePgn(), true, 'no folder needed: the archive takes the game');
    assert.ok(booted.state.pgnAuto && booted.state.pgnAuto.name);
    assert.equal(booted.state.pgnAuto.archived, true);
    assert.equal(booted.state.pgnAuto.savedFile, false);
    assert.equal(booted.statusView().pgnArchive.count, 1);
    const view = booted.statusView();
    assert.equal(view.pgnAuto, `auto-saved ${booted.state.pgnAuto.name}`);
    assert.match(view.fullAuto.text, /^full auto · .*next game armed · auto-saved /);
  } finally {
    stop();
  }
});

test('a finished game is written to the remembered PGN folder with no click', async () => {
  const folder = fakeFolder();
  const { api: booted, stop } = boot({ indexedDB: fakeIndexedDB(new Map([['pgnDir', folder.dir]])) });
  try {
    booted.state.snapshot = { fen: START, turn: 'w', turnCertain: true, flipped: false, ply: 2, uciMoves: ['e2e4', 'e7e5'] };
    booted.state.gameOverSeen = true;
    booted.state.lastReport = {
      result: 'win', moves: 2, color: 'white', rating: 1334, at: Date.now(),
      review: { errors: 0, inaccuracy: 0, mistake: 0, blunder: 0, accuracy: 91.2 }
    };
    booted.state.moveLog = [{ ply: 1, side: 'w', san: 'e4', loss: 3 }];
    assert.equal(await booted.autoSavePgn(), true);
    assert.equal(folder.files.length, 1);
    const { name, text } = folder.files[0];
    assert.match(name, /^chess-wraith-\d+\.\d+\.\d+-\d{12}\.pgn$/, 'file name carries the version and the stamp');
    assert.match(text, /\[Annotator "Chess Wraith"\]/);
    assert.match(text, /\[Accuracy "91\.2"\]/);
    assert.match(text, /1\. e4 \{ 3 cp · clean \} e5 1-0/);
    assert.equal(booted.state.pgnAuto.name, name);
    const view = booted.statusView();
    assert.equal(view.pgnAuto, `auto-saved ${name}`);
    assert.equal(view.fullAuto.state, 'next');
    assert.ok(view.fullAuto.text.includes(`auto-saved ${name}`));
    // The Moves status line paints the saved file too.
    booted.panel.render(view);
    assert.equal(booted.panel.el.pgnAuto.textContent, `auto-saved ${name}`);
    assert.equal(booted.panel.el.pgnAuto.dataset.state, 'saved');
    assert.match(booted.panel.el.fullAuto.textContent, /^full auto · /);
    assert.equal(booted.panel.el.fullAuto.dataset.state, 'next');

    // Switched off: nothing is written, even with a folder ready.
    booted.cfg.autoSavePgn = false;
    assert.equal(await booted.autoSavePgn(), false);
    assert.equal(folder.files.length, 1);
    assert.match(booted.statusView().fullAuto.text, /PGN auto-save off$/);
  } finally {
    stop();
  }
});

test('a folder whose permission lapsed is skipped without a prompt', async () => {
  const folder = fakeFolder('prompt');
  let pickerAsked = false;
  const { api: booted, window, stop } = boot({ indexedDB: fakeIndexedDB(new Map([['pgnDir', folder.dir]])) });
  try {
    window.showDirectoryPicker = async () => { pickerAsked = true; return folder.dir; };
    booted.state.snapshot = { fen: START, turn: 'w', turnCertain: true, flipped: false, ply: 2, uciMoves: ['e2e4', 'e7e5'] };
    assert.equal(await booted.autoSavePgn(), true, 'the browser archive still holds the game');
    assert.equal(booted.state.pgnAuto.archived, true);
    assert.equal(booted.state.pgnAuto.savedFile, false);
    assert.equal(folder.files.length, 0);
    assert.equal(pickerAsked, false, 'auto-save never opens a picker');
    assert.equal(booted.statusView().pgnArchive.count, 1);
  } finally {
    stop();
  }
});

test('the AFK card carries the auto-save switch and the full auto line in both modes', () => {
  const panel = read('80-panel.js');
  const afkStart = panel.indexOf('<span class="card-t">AFK</span>');
  const afk = panel.slice(afkStart, panel.indexOf('</div>', panel.indexOf('data-el="fullAuto"', afkStart)));
  assert.ok(afk.includes('data-toggle="autoSavePgn"'), 'switch lives in the AFK card, visible in Simple and Advanced');
  assert.ok(afk.includes('data-el="fullAuto"'), 'full auto line in the AFK card');
  assert.equal([...panel.matchAll(/data-toggle="autoSavePgn"/g)].length, 1, 'one switch only');
  assert.ok(panel.includes('data-el="pgnAuto"'), 'Moves card keeps the auto-save status line');
  assert.match(panel, /on\(this\.el\.pgnAuto\.dataset|this\.el\.pgnAuto\.dataset\.state/, 'pgn status paints the saved state');
  assert.equal(/a\.download\s*=/.test(read('90-boot.js')), false, 'still never a browser download');
  assert.ok(read('20-utils.js').includes('merged.autoSavePgn = merged.autoSavePgn !== false'), 'stored false survives a reload, a missing value is on');
});
