'use strict';

/*
 * Fragments share one lexical scope in the bundle, so tests load them the same
 * way: the sources are concatenated into one module, exported once, and mapped
 * back to `src/`. The map is what `npm run test:coverage` reads: the gate
 * measured the only fragment a `require` could reach, not the ones the suite
 * exercises. A test that stubs the DOM hands the fakes as globals: the module
 * reads them from the real global, and each test file is its own process, so
 * the swap cannot leak into another file.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..', '..');
const SRC = path.join(ROOT, 'src');
// Untracked and rewritten per run: `coverage/` is already gitignored.
const CACHE = path.join(ROOT, 'coverage', '.fragments');
const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function read(name) {
  return fs.readFileSync(path.join(SRC, name), 'utf8').replace(/\r\n?/g, '\n');
}

// One VLQ field of a source-map segment.
function vlq(value) {
  let n = value < 0 ? ((-value) << 1) | 1 : value << 1;
  let out = '';
  do {
    let digit = n & 31;
    n >>>= 5;
    if (n > 0) digit |= 32;
    out += BASE64[digit];
  } while (n > 0);
  return out;
}

// The concatenated module and a line-by-line map back to each fragment.
function buildModule(sources, exportExpr) {
  const lines = [];
  let body = '';
  for (let index = 0; index < sources.length; index += 1) {
    const chunk = sources[index].text.split('\n');
    for (let local = 0; local < chunk.length; local += 1) {
      body += `${chunk[local]}\n`;
      lines.push({ index, local });
    }
  }
  body += `;module.exports = (${exportExpr});\n`;
  lines.push(null);
  let lastSource = 0;
  let lastLine = 0;
  const mappings = [];
  for (const entry of lines) {
    if (!entry) {
      mappings.push('');
      continue;
    }
    mappings.push(`A${vlq(entry.index - lastSource)}${vlq(entry.local - lastLine)}A`);
    lastSource = entry.index;
    lastLine = entry.local;
  }
  const map = {
    version: 3,
    sources: sources.map((source) => `../../src/${source.name}`),
    names: [],
    mappings: mappings.join(';'),
  };
  const encoded = Buffer.from(JSON.stringify(map), 'utf8').toString('base64');
  return `${body}//# sourceMappingURL=data:application/json;base64,${encoded}\n`;
}

// The sandbox used to hand the fragments a fake DOM and clock; a module reads
// the real global, so the fakes are defined there for the test that passes them.
function install(globals) {
  for (const [name, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, name, {
      value, configurable: true, writable: true, enumerable: false,
    });
  }
}

const wrapped = new WeakMap();

// The last install wins, so a second harness would answer with the first one's
// fakes. Every call re-installs only when another harness ran since, which is
// cheap, and a restored global then never outlives the call that needed it.
let current = null;

function scoped(exports, globals) {
  const names = Object.keys(globals);
  if (!names.length) return exports;
  const token = {};
  const cache = wrapped.get(exports) || new Map();
  wrapped.set(exports, cache);
  const wrap = (value) => {
    if (typeof value !== 'function') return value;
    if (cache.has(value)) return cache.get(value);
    const bound = function (...args) {
      if (current !== token) {
        install(globals);
        current = token;
      }
      return new.target
        ? Reflect.construct(value, args, new.target === bound ? value : new.target)
        : Reflect.apply(value, this, args);
    };
    bound.prototype = value.prototype;
    cache.set(value, bound);
    return bound;
  };
  return new Proxy(exports, {
    get(target, key) {
      return wrap(target[key]) ?? target[key];
    }
  });
}

function loadFragments(names, exportExpr, globals = {}) {
  const sources = names.map((name) => ({ name, text: read(name) }));
  fs.mkdirSync(CACHE, { recursive: true });
  const key = crypto.createHash('sha256')
    .update(`${names.join('|')}\n${exportExpr}`)
    .digest('hex')
    .slice(0, 16);
  const file = path.join(CACHE, `${key}.cjs`);
  fs.writeFileSync(file, buildModule(sources, exportExpr));
  // A fresh module per call, like the fresh context the sandbox gave: a test
  // that changes CONFIG must not change the next file's defaults.
  // Loading installs the fakes for the top-level code; every call and every
  // second harness installs its own, so the load-time swap is undone after.
  const saved = Object.entries(globals)
    .map(([name]) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
  install(globals);
  delete require.cache[file];
  const exports = require(file);
  for (const [name, descriptor] of saved) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else delete globalThis[name];
  }
  current = null;
  return scoped(exports, globals);
}

module.exports = { ROOT, loadFragments };
