'use strict';

/*
 * Fragments share one lexical scope in the bundle, so tests load them the same
 * way: the sources are concatenated into one module, exported once, and mapped
 * back to `src/`. The map is what `npm run test:coverage` reads: the gate
 * measured the only fragment a `require` could reach, not the ones the suite
 * exercises. A test that stubs the DOM keeps the sandbox, because a module
 * runs in the real global and the stub must not leak into another file.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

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
    sourcesContent: sources.map((source) => source.text),
    names: [],
    mappings: mappings.join(';'),
  };
  const encoded = Buffer.from(JSON.stringify(map), 'utf8').toString('base64');
  return `${body}//# sourceMappingURL=data:application/json;base64,${encoded}\n`;
}

function loadFragments(names, exportExpr, extras = {}) {
  const sources = names.map((name) => ({ name, text: read(name) }));
  if (Object.keys(extras).length) {
    const context = vm.createContext({
      console, Math, Date, JSON, performance: { now: () => 0 }, ...extras,
    });
    const body = sources.map((source) => source.text).join('\n');
    vm.runInContext(`${body}\n;globalThis.__exported = (${exportExpr});`, context, {
      filename: 'bundle-fragments.js',
    });
    return context.__exported;
  }
  fs.mkdirSync(CACHE, { recursive: true });
  const key = crypto.createHash('sha256')
    .update(`${names.join('|')}\n${exportExpr}`)
    .digest('hex')
    .slice(0, 16);
  const file = path.join(CACHE, `${key}.cjs`);
  fs.writeFileSync(file, buildModule(sources, exportExpr));
  // A fresh module per call, like the fresh context the sandbox gave: a test
  // that changes CONFIG must not change the next file's defaults.
  delete require.cache[file];
  return require(file);
}

module.exports = { ROOT, loadFragments };
