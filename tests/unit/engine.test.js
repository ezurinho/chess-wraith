'use strict';

// The worker lifecycle was the one thing nothing tested: the panel can say
// "engine ready" and still be lying if the UCI handshake never finished. This
// file boots the real engine class against a fake Worker and drives the
// protocol by hand, so handshake, options, queued searches and resolution are
// covered without a browser.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const nodeCrypto = require('node:crypto');
const { JSDOM } = require('jsdom');

const { loadFragments } = require('./helpers');

const ROOT = path.resolve(__dirname, '..', '..');
// The real vendored bytes: the harness now has to pass SHA-256, and using the
// files the release ships keeps every existing engine test honest.
const VENDOR = {
  nnueJs: fs.readFileSync(path.join(ROOT, 'vendor', 'stockfish-19-lite-single.js')),
  nnueWasm: fs.readFileSync(path.join(ROOT, 'vendor', 'stockfish-19-lite-single.wasm')),
  fallbackJs: fs.readFileSync(path.join(ROOT, 'vendor', 'stockfish.js'))
};
const bytesOf = (bytes) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
const engineResponse = (kind, bytes = VENDOR[kind]) => ({
  ok: true,
  status: 200,
  arrayBuffer: async () => bytesOf(bytes),
  text: async () => bytes.toString('utf8')
});
const engineFor = (url) => {
  const value = String(url);
  if (value.endsWith('/stockfish-19-lite-single.js')) return 'nnueJs';
  if (value.endsWith('/stockfish-19-lite-single.wasm')) return 'nnueWasm';
  if (value.endsWith('/stockfish.js')) return 'fallbackJs';
  return null;
};
// Compute synchronously inside the promise: the real subtle crypto uses a
// thread pool, and a test should not race the worker on that latency. The
// digest API and the comparison are still the ones production runs.
const digest = async (algorithm, data) => {
  const bytes = ArrayBuffer.isView(data)
    ? Buffer.from(data.buffer, data.byteOffset, data.byteLength)
    : Buffer.from(data);
  const result = nodeCrypto.createHash('sha256').update(bytes).digest();
  return result.buffer.slice(result.byteOffset, result.byteOffset + result.byteLength);
};

function harness({ nnueSkip = true, fetchImpl = null } = {}) {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://www.chess.com/play/online' });
  const workers = [];
  class FakeWorker {
    constructor(url) {
      this.url = url;
      this.sent = [];
      this.terminated = false;
      workers.push(this);
    }
    postMessage(cmd) { this.sent.push(cmd); }
    terminate() { this.terminated = true; }
    reply(line) { this.onmessage && this.onmessage({ data: line }); }
  }
  const storage = new Map();
  if (nnueSkip) storage.set('chess-wraith-nnue-skip-v1', JSON.stringify({ mirror: 'v0.0.0-test', at: Date.now() }));
  // Fake timers: the watchdog only matters after ten real seconds, which no test
  // should wait for. advance() runs what is due in order, like the event loop.
  const timers = new Map();
  let timerId = 1;
  let fakeNow = 0;
  const fakeSetTimeout = (fn, ms, ...args) => {
    const id = timerId++;
    timers.set(id, { at: fakeNow + (Number(ms) || 0), fn, args });
    return id;
  };
  const fakeClearTimeout = (id) => timers.delete(id);
  // Production uses AbortSignal.timeout. The native timer would ignore this
  // harness's clock, so the test shim schedules the same abort on fake time.
  const fakeAbortSignal = {
    timeout: (ms) => {
      const controller = new AbortController();
      fakeSetTimeout(() => controller.abort(new DOMException('The operation was aborted due to timeout', 'TimeoutError')), ms);
      return controller.signal;
    }
  };
  const advance = (ms) => {
    const target = fakeNow + ms;
    for (;;) {
      const due = [...timers.entries()].filter(([, t]) => t.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      timers.delete(due[0]);
      fakeNow = due[1].at;
      due[1].fn(...due[1].args);
    }
    fakeNow = target;
  };
  const api = loadFragments(
    ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '40-board.js', '50-engine.js'],
    '{ WraithEngine, positionMoves, CONFIG, ENGINE_MIRROR, engineLabel }',
    {
      window: dom.window,
      document: dom.window.document,
      navigator: dom.window.navigator,
      location: dom.window.location,
      Blob: dom.window.Blob,
      Worker: FakeWorker,
      URL: { createObjectURL: () => 'blob:fake', revokeObjectURL: () => {} },
      crypto: { subtle: { digest } },
      TextDecoder,
      fetch: fetchImpl || (async (url) => engineResponse(engineFor(url))),
      localStorage: {
        getItem: (k) => (storage.has(k) ? storage.get(k) : null),
        setItem: (k, v) => storage.set(k, String(v)),
        removeItem: (k) => storage.delete(k)
      },
      setTimeout: fakeSetTimeout,
      clearTimeout: fakeClearTimeout,
      AbortSignal: fakeAbortSignal,
      setInterval,
      clearInterval
    }
  );
  return { api, dom, workers, storage, advance, VENDOR, engineResponse };
}

test('the UCI handshake ends with a ready engine and a mode', async () => {
  const { api, workers } = harness();
  const engine = new api.WraithEngine();
  let readyMode = null;
  engine.onReady = (mode) => { readyMode = mode; };
  const booting = engine.boot();
  await new Promise((r) => setImmediate(r));
  const worker = workers[workers.length - 1];
  assert.ok(worker, 'a worker was spawned');
  assert.ok(worker.sent.includes('uci'), 'the handshake is asked for');
  worker.reply('uciok');
  assert.ok(worker.sent.some((c) => c.startsWith('setoption name Hash value ')), 'hash is set before isready');
  assert.ok(worker.sent.includes('isready'));
  worker.reply('readyok');
  await booting;
  assert.equal(engine.ready, true);
  assert.equal(readyMode, engine.mode);
  engine.destroy();
});

test('a search sends position and go, then resolves the formatted best move', async () => {
  const { api, workers } = harness();
  const engine = new api.WraithEngine();
  const finals = [];
  engine.onFinal = (p) => finals.push(p);
  const booting = engine.boot();
  await new Promise((r) => setImmediate(r));
  const worker = workers[workers.length - 1];
  worker.reply('uciok');
  worker.reply('readyok');
  await booting;

  const done = engine.analyze({
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    turn: 'w',
    flipped: false,
    uciMoves: ['e2e4', 'e7e5'],
    depth: 12,
    moveTimeMs: 400,
    multiPv: 1,
    elo: 0,
    skill: 20
  });
  await new Promise((r) => setImmediate(r));
  assert.ok(worker.sent.includes('position startpos moves e2e4 e7e5'), 'the move history is replayed');
  assert.ok(worker.sent.some((c) => c.startsWith('go depth 12 movetime 400')));
  worker.reply('info depth 12 seldepth 16 multipv 1 score cp 34 nodes 120000 pv g1f3 b8c6 f1b5');
  worker.reply('bestmove g1f3');
  const lines = await done;
  assert.equal(lines.length, 1);
  assert.equal(lines[0].bestUci, 'g1f3');
  assert.equal(lines[0].bestSan, 'Nf3');
  assert.equal(finals.length, 1);
  assert.equal(finals[0].bestmove, 'g1f3');
  assert.equal(finals[0].final, true);
  engine.destroy();
});

test('a destroyed engine does not claim to be ready', async () => {
  const { api, workers } = harness();
  const engine = new api.WraithEngine();
  const booting = engine.boot();
  await new Promise((r) => setImmediate(r));
  workers[workers.length - 1].reply('uciok');
  workers[workers.length - 1].reply('readyok');
  await booting;
  assert.equal(engine.ready, true);
  engine.destroy();
  assert.equal(engine.ready, false, 'nothing is ready after destroy');
  assert.equal(engine.worker, null);
  assert.equal(Object.keys(engine.lastOptions).length, 0, 'a fresh worker has default options');
});

test('a worker that dies after booting is replaced instead of timing out', async () => {
  // Plain engine on purpose: the NNUE spawn already falls back to the JS build
  // when its worker fails, so the case that had no answer is a dead JS worker.
  const { api, workers, storage } = harness({ nnueSkip: false });
  storage.set('chess-wraith-nnue-skip-v1', JSON.stringify({ mirror: api.ENGINE_MIRROR, at: Date.now() }));
  const engine = new api.WraithEngine();
  const errors = [];
  engine.onError = (m) => errors.push(m);
  const booting = engine.boot();
  await new Promise((r) => setImmediate(r));
  const first = workers[workers.length - 1];
  first.reply('uciok');
  first.reply('readyok');
  await booting;
  assert.equal(engine.ready, true);
  assert.equal(engine.nnue, false, 'the plain build is the one under test');

  first.onerror({ message: 'boom' });
  assert.equal(engine.ready, false, 'a dead worker is not ready any more');
  for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r));
  const second = workers[workers.length - 1];
  assert.notEqual(second, first, 'a fresh worker was spawned');
  assert.ok(second.sent.includes('uci'), 'and it is asked to handshake');
  assert.match(errors.join(' '), /boom/);
  engine.destroy();
});

test('an empty move list analyses the FEN, not the starting position', async () => {
  const { api, workers } = harness();
  const engine = new api.WraithEngine();
  const booting = engine.boot();
  await new Promise((r) => setImmediate(r));
  const worker = workers[workers.length - 1];
  worker.reply('uciok');
  worker.reply('readyok');
  await booting;

  const fen = '8/5pk1/6p1/8/3K4/5P2/6P1/8 w - - 0 40';
  const done = engine.analyze({
    fen,
    turn: 'w',
    flipped: false,
    uciMoves: [],
    depth: 12,
    moveTimeMs: 300,
    multiPv: 1,
    elo: 0,
    skill: 20
  });
  await new Promise((r) => setImmediate(r));
  assert.ok(worker.sent.includes('position fen ' + fen), 'the position comes from the FEN');
  assert.ok(!worker.sent.includes('position startpos'), 'the start position is not sent');
  worker.reply('info depth 12 seldepth 16 multipv 1 score cp 12 nodes 900 pv d4d5');
  worker.reply('bestmove d4d5');
  const lines = await done;
  assert.equal(lines[0].bestUci, 'd4d5');
  engine.destroy();
});

test('a request with neither a fen nor moves resolves without searching', async () => {
  const { api, workers } = harness();
  const engine = new api.WraithEngine();
  const booting = engine.boot();
  await new Promise((r) => setImmediate(r));
  const worker = workers[workers.length - 1];
  worker.reply('uciok');
  worker.reply('readyok');
  await booting;

  const lines = await engine.analyze({ turn: 'w', uciMoves: [] });
  assert.equal(lines.length, 0);
  assert.ok(!worker.sent.some((c) => c.startsWith('position')), 'nothing was sent');
  engine.destroy();
});

test('the NNUE build gets the strength options the 2019 build cannot take', async () => {
  const { api, workers } = harness({ nnueSkip: false });
  const engine = new api.WraithEngine();
  const booting = engine.boot();
  await new Promise((r) => setImmediate(r));
  const worker = workers[workers.length - 1];
  assert.equal(engine.mode, 'Stockfish 19 NNUE');
  worker.reply('uciok');
  assert.ok(worker.sent.includes('setoption name UCI_ShowWDL value true'));
  worker.reply('readyok');
  await booting;

  const done = engine.analyze(request('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', { depth: 12, moveTimeMs: 400, elo: 1800 }));
  await new Promise((r) => setImmediate(r));
  assert.ok(worker.sent.includes('setoption name UCI_LimitStrength value true'));
  assert.ok(worker.sent.includes('setoption name UCI_Elo value 1800'));
  // The FEN is authoritative: an empty move list is not a position.
  assert.ok(worker.sent.includes('position fen rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'), 'the position comes from the FEN');
  worker.reply('bestmove e2e4');
  await done;
  engine.destroy();
});

test('an NNUE worker error settles the running and queued searches and boots one fallback', async () => {
  const { api, workers } = harness({ nnueSkip: false });
  const engine = new api.WraithEngine();
  const booting = engine.boot();
  await new Promise((r) => setImmediate(r));
  const nnue = workers[workers.length - 1];
  assert.equal(engine.mode, 'Stockfish 19 NNUE');
  nnue.reply('uciok');
  nnue.reply('readyok');
  await booting;
  assert.equal(engine.ready, true);

  const first = engine.analyze(request('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', { depth: 12, moveTimeMs: 400 }));
  const second = engine.analyze(request('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', { depth: 12, moveTimeMs: 400 }));
  await new Promise((r) => setImmediate(r));
  assert.equal(workers.length, 1, 'both searches are on the NNUE worker');

  // The one branch the previous settlement work never drove: the NNUE worker
  // itself dies after boot. Both callers must get an answer before the
  // fallback finishes downloading.
  nnue.onerror({ message: 'nnue exploded' });
  const settled = await Promise.race([
    Promise.all([first, second]),
    new Promise((_, reject) => setTimeout(() => reject(new Error('a search never settled')), 1500))
  ]);
  // The arrays come from the vm realm, so compare their shape, not their prototype.
  assert.equal(settled.length, 2, 'both callers get an answer');
  assert.equal(settled[0].length, 0);
  assert.equal(settled[1].length, 0);

  for (let i = 0; i < 20 && workers.length < 2; i += 1) await new Promise((r) => setImmediate(r));
  assert.equal(workers.length, 2, 'exactly one fallback worker is booted');
  const fallback = workers[1];
  fallback.reply('uciok');
  fallback.reply('readyok');
  await new Promise((r) => setImmediate(r));
  assert.equal(engine.mode, 'Stockfish 2019 JS');
  assert.equal(engine.ready, true);
  engine.destroy();
});

test('the NNUE handshake retries once, then falls back to the plain engine', async () => {
  const { api, workers, advance } = harness({ nnueSkip: false });
  const engine = new api.WraithEngine();
  const booting = engine.boot();
  await new Promise((r) => setImmediate(r));
  assert.equal(engine.mode, 'Stockfish 19 NNUE');
  const first = workers[0];
  assert.equal(workers.length, 1);

  // First deadline: the NNUE handshake is retried on a fresh worker.
  advance(6600);
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.equal(first.terminated, true, 'the silent NNUE worker is replaced');
  assert.equal(workers.length, 2, 'one silent retry, not a loop');
  assert.equal(engine.mode, 'Stockfish 19 NNUE');

  // Second deadline: the verdict is remembered and the plain build takes over.
  advance(6600);
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.equal(workers.length, 3, 'the fallback worker is the third one');
  assert.equal(engine.mode, 'Stockfish 2019 JS');
  const fallback = workers[2];
  fallback.reply('uciok');
  fallback.reply('readyok');
  await booting;
  await new Promise((r) => setImmediate(r));
  assert.equal(engine.ready, true);
  engine.destroy();
});

test('a second search queues behind the first and starts on its bestmove', async () => {
  const { api, workers } = harness();
  const engine = new api.WraithEngine();
  const booting = engine.boot();
  await new Promise((r) => setImmediate(r));
  const worker = workers[workers.length - 1];
  worker.reply('uciok');
  worker.reply('readyok');
  await booting;

  const first = engine.analyze({ fen: '8/8/8/8/8/8/8/K6k w - - 0 1', turn: 'w', uciMoves: [], depth: 8, moveTimeMs: 300, multiPv: 1 });
  await new Promise((r) => setImmediate(r));
  const second = engine.analyze({ fen: '8/8/8/8/8/8/8/K6k b - - 0 1', turn: 'b', uciMoves: [], depth: 8, moveTimeMs: 300, multiPv: 1 });
  await new Promise((r) => setImmediate(r));
  assert.ok(worker.sent.includes('stop'), 'the running search is stopped, not abandoned');
  worker.reply('bestmove a1a2');
  await first;
  await new Promise((r) => setImmediate(r));
  worker.reply('bestmove h1g2');
  await second;
  engine.destroy();
});
test('a search that never answers is stopped, the worker is dropped and the promise settles', async () => {
  const { api, workers, advance } = harness();
  const engine = new api.WraithEngine();
  const finals = [];
  engine.onFinal = (p) => finals.push(p);
  const booting = engine.boot();
  await new Promise((r) => setImmediate(r));
  const worker = workers[workers.length - 1];
  worker.reply('uciok');
  worker.reply('readyok');
  await booting;

  const pending = engine.analyze({
    fen: '8/8/8/8/8/8/8/K6k w - - 0 1',
    turn: 'w',
    uciMoves: [],
    depth: 20,
    moveTimeMs: 400,
    multiPv: 1
  });
  await new Promise((r) => setImmediate(r));
  assert.equal(engine.searching, true);

  // Nothing replies. The watchdog asks for a stop, then gives it 2.5 s.
  advance(8500);
  assert.ok(worker.sent.filter((c) => c === 'stop').length >= 1, 'the watchdog sends stop');
  advance(2600);
  await new Promise((r) => setImmediate(r));

  const lines = await pending;
  assert.equal(lines.length, 0, 'the search resolves empty instead of hanging');
  assert.equal(worker.terminated, true, 'the worker is terminated');
  assert.equal(engine.ready, false, 'the engine must re-handshake before the next move');
  assert.equal(finals.length, 1);
  assert.equal(finals[0].bestmove, null);
  assert.equal(finals[0].final, true);
  engine.destroy();
});
// The panel could say "offline" for eight hours and nothing ever asked again.
// Boot failures are now retried on a backoff, and a network failure is not
// allowed to poison the NNUE skip cache: one bad minute of Wi-Fi used to
// downgrade the next week of loads.
const flush = () => new Promise((resolve) => setImmediate(resolve));

test('an offline boot is retried on a backoff instead of staying dead', async () => {
  let calls = 0;
  const { api, workers, advance } = harness({
    nnueSkip: false,
    fetchImpl: async () => {
      calls += 1;
      if (calls <= 3) throw new TypeError('Failed to fetch');
      return engineResponse('fallbackJs');
    }
  });
  const engine = new api.WraithEngine();
  const errors = [];
  engine.onError = (message) => errors.push(message);
  await assert.rejects(() => engine.boot());
  assert.equal(engine.mode, 'offline');
  assert.equal(engine.retryAttempt, 1, 'the first failure schedules a retry');
  assert.equal(engine.retryDelay, 5000, 'after five seconds');
  assert.ok(errors.some((line) => /retrying in 5s/.test(line)), 'and says so');
  assert.equal(workers.length, 0, 'nothing was spawned while offline');

  advance(5000);
  await flush();
  await flush();
  assert.equal(workers.length, 1, 'the retry spawned a worker');
  const worker = workers[0];
  worker.reply('uciok');
  worker.reply('readyok');
  assert.equal(engine.ready, true);
  assert.equal(engine.retryAttempt, 0, 'a ready engine resets the backoff');
  engine.destroy();
});

test('a dead engine fails the first move promptly, not after nine seconds', async () => {
  const { api } = harness({
    nnueSkip: false,
    fetchImpl: async () => { throw new TypeError('Failed to fetch'); }
  });
  const engine = new api.WraithEngine();
  await assert.rejects(() => engine.boot());
  const started = Date.now();
  const ready = await engine.ensureReady();
  const elapsed = Date.now() - started;
  assert.equal(ready, false);
  assert.ok(elapsed < 1500, `ensureReady waited ${elapsed} ms for an engine already offline`);
  engine.destroy();
});

test('a stalled engine fetch times out and starts the retry backoff', async () => {
  let calls = 0;
  const { api, advance } = harness({
    nnueSkip: false,
    fetchImpl: (url, options) => {
      calls += 1;
      return new Promise((_, reject) => {
        options.signal.addEventListener('abort', () => reject(options.signal.reason));
      });
    }
  });
  const engine = new api.WraithEngine();
  const errors = [];
  engine.onError = (message) => errors.push(message);
  const booting = engine.boot();
  const rejected = assert.rejects(booting);
  await flush();
  await flush();
  advance(15000);
  await flush();
  await flush();
  advance(15000);
  await flush();
  await rejected;
  assert.equal(calls >= 3, true, 'the timed-out requests moved on to the fallback');
  assert.equal(engine.retryAttempt, 1, 'the timeout schedules a retry');
  assert.equal(engine.retryDelay, 5000, 'after five seconds');
  assert.ok(errors.some((line) => /timeout|timed out|aborted/i.test(line)), 'the error names the timeout');

  const before = calls;
  advance(5000);
  await flush();
  await flush();
  assert.ok(calls > before, 'the retry issues a fresh request');
  engine.destroy();
});

test('a network failure does not remember the NNUE skip for a week', async () => {
  let calls = 0;
  const { api, workers, storage } = harness({
    nnueSkip: false,
    fetchImpl: async () => {
      calls += 1;
      if (calls === 1) throw new TypeError('Failed to fetch');
      return engineResponse('fallbackJs');
    }
  });
  const engine = new api.WraithEngine();
  const booting = engine.boot();
  await flush();
  const worker = workers[workers.length - 1];
  worker.reply('uciok');
  worker.reply('readyok');
  await booting;
  assert.equal(engine.nnue, false, 'this load fell back to the JS engine');
  assert.equal(
    storage.has('chess-wraith-nnue-skip-v1'),
    false,
    'but the next load still tries NNUE: the failure was the network, not the build'
  );
  engine.destroy();
});

test('a 404 on the NNUE script still remembers the skip', async () => {
  let calls = 0;
  const { api, workers, storage } = harness({
    nnueSkip: false,
    fetchImpl: async () => {
      calls += 1;
      if (calls === 1) throw new Error('HTTP 404 for nnue.js');
      return engineResponse('fallbackJs');
    }
  });
  const engine = new api.WraithEngine();
  const booting = engine.boot();
  await flush();
  const worker = workers[workers.length - 1];
  worker.reply('uciok');
  worker.reply('readyok');
  await booting;
  assert.equal(storage.has('chess-wraith-nnue-skip-v1'), true, 'a real 404 is a verdict');
  engine.destroy();
});
test('a SHA-256 mismatch stops the engine before a worker is created', async () => {
  const corrupted = Buffer.from(VENDOR.fallbackJs);
  corrupted[0] ^= 0xff;
  const { api, workers, storage, engineResponse } = harness({
    nnueSkip: false,
    fetchImpl: async () => engineResponse('fallbackJs', corrupted)
  });
  // Pin the JS build so the assertion is about the fallback hash, not NNUE.
  storage.set('chess-wraith-nnue-skip-v1', JSON.stringify({ mirror: api.ENGINE_MIRROR, at: Date.now() }));
  const engine = new api.WraithEngine();
  const errors = [];
  engine.onError = (message) => errors.push(message);
  await assert.rejects(
    () => engine.boot(),
    /engine integrity: SHA-256 mismatch for fallbackJs/
  );
  assert.equal(workers.length, 0, 'no Worker may be constructed from unverified bytes');
  assert.equal(engine.mode, 'offline');
  assert.equal(engine.retryAttempt, 1, 'the failure still enters the backoff');
  assert.ok(errors.some((line) => /SHA-256 mismatch/.test(line)), 'the reason reaches the panel');
  engine.destroy();
});

test('a corrupted NNUE sidecar falls back only to the verified JS engine', async () => {
  const { api, workers, engineResponse, VENDOR } = harness({
    nnueSkip: false,
    fetchImpl: async (url) => {
      const kind = engineFor(url);
      if (kind === 'nnueWasm') {
        const corrupted = Buffer.from(VENDOR.nnueWasm);
        corrupted[corrupted.length - 1] ^= 0xff;
        return engineResponse(kind, corrupted);
      }
      return engineResponse(kind);
    }
  });
  const engine = new api.WraithEngine();
  const errors = [];
  engine.onError = (message) => errors.push(message);
  const booting = engine.boot();
  await flush();
  const worker = workers[workers.length - 1];
  assert.ok(worker, 'the verified fallback spawned once NNUE failed');
  worker.reply('uciok');
  worker.reply('readyok');
  await booting;
  assert.equal(engine.nnue, false);
  assert.equal(engine.mode, 'Stockfish 2019 JS');
  assert.equal(workers.length, 1, 'the NNUE worker was never created');
  assert.ok(errors.some((line) => /SHA-256 mismatch for nnueWasm/.test(line)));
  engine.destroy();
});

test('a worker that never says uciok enters the backoff instead of dying there', async () => {
  const { api, workers, advance, storage } = harness({ nnueSkip: false });
  // Pin the plain engine: the handshake deadline is the 4 s one, not NNUE's 6.5 s.
  storage.set('chess-wraith-nnue-skip-v1', JSON.stringify({ mirror: api.ENGINE_MIRROR, at: Date.now() }));
  const engine = new api.WraithEngine();
  const errors = [];
  engine.onError = (message) => errors.push(message);
  await engine.boot();
  const dead = workers[0];
  assert.ok(dead && dead.sent.includes('uci'), 'the handshake was asked for');
  assert.equal(engine.retryAttempt, 0);

  advance(4000);
  assert.equal(engine.retryAttempt, 1, 'silence is a failure, not a state');
  assert.equal(engine.retryDelay, 5000);
  assert.equal(dead.terminated, true, 'the mute worker is terminated');
  assert.ok(errors.some((line) => /did not answer uci/.test(line)), 'and the reason is named');

  advance(5000);
  await flush();
  await flush();
  const fresh = workers[workers.length - 1];
  assert.notEqual(fresh, dead, 'a new worker was spawned');
  fresh.reply('uciok');
  fresh.reply('readyok');
  assert.equal(engine.ready, true);
  assert.equal(engine.retryAttempt, 0, 'recovery resets the ladder');
  engine.destroy();
});

test('a crash cluster that exhausts its retries hands the engine to the backoff', async () => {
  const { api, workers, advance, storage } = harness({ nnueSkip: false });
  storage.set('chess-wraith-nnue-skip-v1', JSON.stringify({ mirror: api.ENGINE_MIRROR, at: Date.now() }));
  const engine = new api.WraithEngine();
  await engine.boot();
  const worker = workers[0];
  worker.reply('uciok');
  worker.reply('readyok');
  assert.equal(engine.ready, true);

  engine.recoveries = 2;
  engine.worker.onerror({ message: 'boom' });
  assert.equal(engine.retryAttempt, 1, 'the third crash is not another rebuild');
  assert.equal(engine.ready, false);
  advance(5000);
  await flush();
  await flush();
  assert.ok(workers.length > 1, 'and it boots again after the backoff');
  engine.destroy();
});
test('the label comes from the engine, not from a constant', async () => {
  const { api, workers } = harness({ nnueSkip: false });
  const engine = new api.WraithEngine();
  const booting = engine.boot();
  await new Promise((r) => setImmediate(r));
  const worker = workers[workers.length - 1];
  worker.reply('id name Stockfish 21 Lite WASM');
  assert.equal(engine.mode, 'Stockfish 21 NNUE');
  assert.equal(engine.idName, 'Stockfish 21 Lite WASM');
  worker.reply('uciok');
  worker.reply('readyok');
  await booting;
  assert.equal(engine.mode, 'Stockfish 21 NNUE');
  engine.destroy();

  assert.equal(api.engineLabel('Stockfish 19 Lite WASM', true), 'Stockfish 19 NNUE');
  assert.equal(api.engineLabel('', true), 'Stockfish 19 NNUE', 'no id line, the shipped build');
  assert.equal(api.engineLabel('Stockfish 11 64', false), 'Stockfish 2019 JS', 'the fallback keeps its name');
});

test('a restricted search asks the engine about one move only', async () => {
  const { api, workers } = harness();
  const engine = new api.WraithEngine();
  const booting = engine.boot();
  await new Promise((r) => setImmediate(r));
  const worker = workers[workers.length - 1];
  worker.reply('uciok');
  worker.reply('readyok');
  await booting;

  const done = engine.analyze({
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    turn: 'w',
    flipped: false,
    uciMoves: ['e2e4', 'e7e5'],
    depth: 12,
    moveTimeMs: 400,
    multiPv: 4,
    searchmoves: 'g1f3',
    elo: 0,
    skill: 20
  });
  await new Promise((r) => setImmediate(r));
  assert.ok(worker.sent.includes('setoption name MultiPV value 1'), 'a restricted search has one line');
  assert.ok(worker.sent.includes('go depth 12 movetime 400 searchmoves g1f3'), JSON.stringify(worker.sent.slice(-4)));
  worker.reply('info depth 12 seldepth 16 multipv 1 score cp 12 nodes 400 pv g1f3 b8c6');
  worker.reply('bestmove g1f3');
  const lines = await done;
  assert.equal(lines.length, 1);
  assert.equal(lines[0].bestUci, 'g1f3');

  // A list of candidates is one line each: that is how an improvised move gets
  // a measured price before it is played.
  const many = engine.analyze({
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    turn: 'w',
    flipped: false,
    uciMoves: ['e2e4', 'e7e5'],
    depth: 12,
    moveTimeMs: 400,
    multiPv: 3,
    searchmoves: 'g1f3 b1c3 d2d4',
    elo: 0,
    skill: 20
  });
  await new Promise((r) => setImmediate(r));
  assert.ok(worker.sent.includes('setoption name MultiPV value 3'), JSON.stringify(worker.sent.slice(-3)));
  assert.ok(worker.sent.includes('go depth 12 movetime 400 searchmoves g1f3 b1c3 d2d4'));
  worker.reply('info depth 12 seldepth 16 multipv 1 score cp 12 nodes 400 pv g1f3 b8c6');
  worker.reply('info depth 12 seldepth 16 multipv 2 score cp 4 nodes 400 pv b1c3 b8c6');
  worker.reply('info depth 12 seldepth 16 multipv 3 score cp -38 nodes 400 pv d2d4 d7d5');
  worker.reply('bestmove g1f3');
  const three = await many;
  assert.equal(three.length, 3);
  assert.equal(three[2].bestUci, 'd2d4');
  assert.equal(three[2].scoreCp, -38);

  // A malformed or missing searchmoves must not reach the engine as a command.
  const plain = engine.analyze({
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    turn: 'w',
    flipped: false,
    uciMoves: ['e2e4'],
    depth: 10,
    moveTimeMs: 300,
    multiPv: 4,
    searchmoves: 'not-a-move',
    elo: 0,
    skill: 20
  });
  await new Promise((r) => setImmediate(r));
  assert.ok(worker.sent.some((c) => c === 'go depth 10 movetime 300'), 'the junk flag is dropped');
  worker.reply('info depth 10 seldepth 14 multipv 1 score cp 20 nodes 100 pv e2e4');
  worker.reply('bestmove e2e4');
  await plain;
  engine.destroy();
});

// A queued search is a promise somebody awaits: the Scan button, the play
// probe, the verification loop. The slot holds one of them, so a search that is
// displaced, stopped, destroyed or lost with the worker used to be dropped
// without ever settling, and its caller waited forever.
// One shape for a test analysis request; a case names only what it varies.
// The default budget is the fast one most cases use; a search test that wants
// the full budget says so.
function request(fen, overrides = {}) {
  return { fen, turn: 'w', uciMoves: [], depth: 8, moveTimeMs: 300, multiPv: 1, elo: 0, skill: 20, ...overrides };
}

async function readyEngine() {
  const harnessed = harness();
  const engine = new harnessed.api.WraithEngine();
  const booting = engine.boot();
  await new Promise((r) => setImmediate(r));
  const worker = harnessed.workers[harnessed.workers.length - 1];
  worker.reply('uciok');
  worker.reply('readyok');
  await booting;
  return { engine, worker, api: harnessed.api };
}

test('a queued search that is displaced settles instead of hanging', async () => {
  const { engine, worker } = await readyEngine();
  const first = engine.analyze(request('8/8/8/8/8/8/8/K6k w - - 0 1'));
  await new Promise((r) => setImmediate(r));
  const second = engine.analyze(request('8/8/8/8/8/8/8/K6k b - - 0 1'));
  await new Promise((r) => setImmediate(r));
  let displaced = null;
  second.then((lines) => { displaced = lines; });
  const third = engine.analyze(request('8/8/8/8/8/8/7K/7k w - - 0 1'));
  await new Promise((r) => setImmediate(r));
  assert.ok(displaced && displaced.length === 0, 'the displaced search settles empty');

  worker.reply('bestmove a1a2');
  await first;
  await new Promise((r) => setImmediate(r));
  assert.ok(
    worker.sent.filter((cmd) => cmd.startsWith('go ')).length >= 2,
    'the latest queued search runs on the freed engine'
  );
  worker.reply('bestmove h1g2');
  await third;
  engine.destroy();
});

test('a stop settles the search that was waiting behind the running one', async () => {
  const { engine, worker } = await readyEngine();
  const first = engine.analyze(request('8/8/8/8/8/8/8/K6k w - - 0 1'));
  await new Promise((r) => setImmediate(r));
  let queued = null;
  const second = engine.analyze(request('8/8/8/8/8/8/8/K6k b - - 0 1'));
  second.then((lines) => { queued = lines; });
  await new Promise((r) => setImmediate(r));

  engine.stop();
  await new Promise((r) => setImmediate(r));
  assert.ok(queued && queued.length === 0, 'a stopped queued search settles empty');
  worker.reply('bestmove a1a2');
  await first;
  engine.destroy();
});

test('destroy settles the running and the queued search', async () => {
  const { engine } = await readyEngine();
  let running = null;
  const first = engine.analyze(request('8/8/8/8/8/8/8/K6k w - - 0 1'));
  first.then((lines) => { running = lines; });
  await new Promise((r) => setImmediate(r));
  let queued = null;
  const second = engine.analyze(request('8/8/8/8/8/8/8/K6k b - - 0 1'));
  second.then((lines) => { queued = lines; });
  await new Promise((r) => setImmediate(r));

  engine.destroy();
  await new Promise((r) => setImmediate(r));
  assert.ok(running && running.length === 0, 'the running search settles empty');
  assert.ok(queued && queued.length === 0, 'and so does the queued one');
});

test('a worker crash settles the search queued behind it', async () => {
  const { engine, worker } = await readyEngine();
  const first = engine.analyze(request('8/8/8/8/8/8/8/K6k w - - 0 1'));
  await new Promise((r) => setImmediate(r));
  let queued = null;
  const second = engine.analyze(request('8/8/8/8/8/8/8/K6k b - - 0 1'));
  second.then((lines) => { queued = lines; });
  await new Promise((r) => setImmediate(r));

  worker.onerror({ message: 'boom' });
  await first;
  await new Promise((r) => setImmediate(r));
  assert.ok(queued && queued.length === 0, 'the crash loses the queued search, it does not strand it');
  engine.destroy();
});

test('a search during a crash recovery shares the replacement boot', async () => {
  const { api, workers, advance } = harness();
  const engine = new api.WraithEngine();
  const booting = engine.boot();
  await new Promise((r) => setImmediate(r));
  const first = workers[0];
  first.reply('uciok');
  first.reply('readyok');
  await booting;
  assert.equal(engine.ready, true);

  first.onerror({ message: 'boom' });
  const pending = engine.analyze(request('8/8/8/8/8/8/8/K6k w - - 0 1'));
  for (let i = 0; i < 10; i += 1) await new Promise((r) => setImmediate(r));
  assert.equal(
    workers.length,
    2,
    'one replacement, not two: the search must join the recovery boot'
  );
  const replacement = workers[1];
  replacement.reply('uciok');
  replacement.reply('readyok');
  advance(100);
  for (let i = 0; i < 25 && !engine.searching; i += 1) await new Promise((r) => setImmediate(r));
  assert.equal(engine.searching, true, 'the queued search starts on the shared boot');
  replacement.reply('bestmove a1a2');
  await pending;
  engine.destroy();
});

test('a rebuilt engine is told the strength and multipv again', async () => {
  // The plain build remembers the last option values to avoid repeating them.
  // A crash replaces the worker, and a new worker starts at Stockfish's full
  // strength with one line: the remembered values belong to the dead worker.
  const { api, workers, storage } = harness({ nnueSkip: false });
  storage.set('chess-wraith-nnue-skip-v1', JSON.stringify({ mirror: api.ENGINE_MIRROR, at: Date.now() }));
  const engine = new api.WraithEngine();
  const booting = engine.boot();
  await new Promise((r) => setImmediate(r));
  const first = workers[0];
  assert.equal(engine.mode, 'Stockfish 2019 JS', 'the plain build is the one under test');
  first.reply('uciok');
  first.reply('readyok');
  await booting;

  const one = engine.analyze(request('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', { elo: 1800, multiPv: 8 }));
  await new Promise((r) => setImmediate(r));
  assert.ok(first.sent.includes('setoption name Skill Level value 5'), 'the first worker is limited');
  assert.ok(first.sent.includes('setoption name MultiPV value 8'), 'and asked for eight lines');
  first.reply('bestmove e2e4');
  await one;

  first.onerror({ message: 'boom' });
  for (let i = 0; i < 20 && workers.length < 2; i += 1) await new Promise((r) => setImmediate(r));
  const second = workers[workers.length - 1];
  assert.notEqual(second, first, 'a fresh worker was spawned');
  second.reply('uciok');
  second.reply('readyok');
  await new Promise((r) => setImmediate(r));

  const two = engine.analyze(request('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', { elo: 1800, multiPv: 8 }));
  await new Promise((r) => setImmediate(r));
  assert.ok(second.sent.includes('setoption name Skill Level value 5'), 'the new worker gets the skill, not full strength');
  assert.ok(second.sent.includes('setoption name MultiPV value 8'), 'and the line count');
  second.reply('bestmove e2e4');
  await two;
  engine.destroy();
});

test('a normal search keeps the full MultiPV setting, not the old five', async () => {
  const { api, workers } = harness();
  const engine = new api.WraithEngine();
  const booting = engine.boot();
  await new Promise((r) => setImmediate(r));
  const worker = workers[workers.length - 1];
  worker.reply('uciok');
  worker.reply('readyok');
  await booting;

  const done = engine.analyze({
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    turn: 'w',
    flipped: false,
    uciMoves: ['e2e4'],
    depth: 12,
    moveTimeMs: 400,
    multiPv: 8,
    elo: 0,
    skill: 20
  });
  await new Promise((r) => setImmediate(r));
  assert.ok(
    worker.sent.includes('setoption name MultiPV value 8'),
    JSON.stringify(worker.sent.slice(-4))
  );
  for (let i = 1; i <= 8; i += 1) {
    worker.reply(`info depth 12 seldepth 16 multipv ${i} score cp ${20 - i} nodes 400 pv e2e4 e7e5`);
  }
  worker.reply('bestmove e2e4');
  const lines = await done;
  assert.equal(lines.length, 8, '1.86.0 promised eight lines and the engine only returned five');
  engine.destroy();
});
