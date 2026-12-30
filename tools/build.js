#!/usr/bin/env node
'use strict';

/*
 * The installable artifact is one userscript. The source is split into ordered
 * fragments so each part can be read and tested on its own, and this tool
 * concatenates them inside a single IIFE (they share one lexical scope).
 *
 *   node tools/build.js           write chess-wraith.user.js, .meta.js and update.json
 *   node tools/build.js --check   fail if any artifact on disk is stale
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT = path.join(ROOT, 'chess-wraith.user.js');
const META = path.join(ROOT, 'chess-wraith.meta.js');
const MANIFEST = path.join(ROOT, 'update.json');
const SUMS = path.join(ROOT, 'SHA256SUMS.txt');
// The launcher embeds this copy with go:embed. It must carry the same bytes as
// the published userscript, or a direct `go build` ships the old script.
const LAUNCHER = path.join(ROOT, 'launcher', 'assets', 'userscript.js');
const HEADER = '00-header.js';

const MODULES = [
  '10-config.js',
  '20-utils.js',
  '30-chess.js',
  '35-chess-glue.js',
  '40-board.js',
  '45-overlay.js',
  '50-engine.js',
  '55-pace.js',
  '60-analysis.js',
  '62-report.js',
  '65-afk.js',
  '70-input.js',
  'agent.js',
  '80-panel-css.js',
  '81-panel-html.js',
  '82-panel.js',
  '90-boot.js',
  '91-update.js',
  '92-rematch.js',
  '93-status.js',
  '94-auto.js',
  '95-play.js',
  '96-scan.js',
  '97-copy.js',
  '98-boot.js'
];

const normalize = (text) => text.replace(/\r\n?/g, '\n');
const read = (name) => normalize(fs.readFileSync(path.join(ROOT, 'src', name), 'utf8'));

function header() {
  return read(HEADER);
}

function metaHeader(text) {
  const marker = '// ==/UserScript==';
  const end = text.indexOf(marker);
  if (end < 0) throw new Error('src/00-header.js has no ==/UserScript== block');
  const lineEnd = text.indexOf('\n', end);
  return lineEnd < 0 ? `${text.slice(0, end + marker.length)}\n` : text.slice(0, lineEnd + 1);
}

function bundle() {
  const body = MODULES.map(read).join('\n');
  return `${header()}\n(function () {\n'use strict';\n\n${body}\n})();\n`;
}

// The updater's proof is generated from the exact bytes written above, not
// maintained by hand. `--check` compares both, so a release cannot tag a stale
// manifest beside a new bundle.
function manifest(text) {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const bytes = Buffer.from(text, 'utf8');
  return `${JSON.stringify({
    version: pkg.version,
    file: path.basename(SCRIPT),
    size: bytes.length,
    sha256: crypto.createHash('sha256').update(bytes).digest('hex')
  }, null, 2)}\n`;
}

// The checksum file is generated from the exact bytes written above, so a
// release cannot ship a stale SHA256SUMS.txt beside a new bundle.
function sums(text, meta, update) {
  const hash = (value) => crypto.createHash('sha256').update(Buffer.from(value, 'utf8')).digest('hex');
  return [
    `${hash(text)}  ${path.basename(SCRIPT)}`,
    `${hash(meta)}  ${path.basename(META)}`,
    `${hash(update)}  ${path.basename(MANIFEST)}`,
    ''
  ].join('\n');
}

function main() {
  const next = bundle();
  const meta = metaHeader(next);
  const update = manifest(next);
  const checksums = sums(next, meta, update);
  const check = process.argv.includes('--check');
  const current = fs.existsSync(SCRIPT) ? normalize(fs.readFileSync(SCRIPT, 'utf8')) : '';
  const currentMeta = fs.existsSync(META) ? normalize(fs.readFileSync(META, 'utf8')) : '';
  const currentManifest = fs.existsSync(MANIFEST) ? normalize(fs.readFileSync(MANIFEST, 'utf8')) : '';
  const currentSums = fs.existsSync(SUMS) ? normalize(fs.readFileSync(SUMS, 'utf8')) : '';
  const currentLauncher = fs.existsSync(LAUNCHER) ? normalize(fs.readFileSync(LAUNCHER, 'utf8')) : '';

  if (check) {
    if (current !== next) {
      console.error('chess-wraith.user.js is stale: run `npm run build`');
      process.exit(1);
    }
    if (currentMeta !== meta) {
      console.error('chess-wraith.meta.js is stale: run `npm run build`');
      process.exit(1);
    }
    if (currentManifest !== update) {
      console.error('update.json is stale: run `npm run build`');
      process.exit(1);
    }
    if (currentSums !== checksums) {
      console.error('SHA256SUMS.txt is stale: run `npm run build`');
      process.exit(1);
    }
    // The copy is generated during the launcher build; a clean checkout has
    // none. When it is present, a mismatch is still a failed check.
    if (currentLauncher && currentLauncher !== next) {
      console.error('launcher/assets/userscript.js is stale: run `npm run build`');
      process.exit(1);
    }
    console.log(`bundle ok · ${Buffer.byteLength(next, 'utf8')} bytes · ${MODULES.length + 1} fragments`);
    return;
  }

  fs.writeFileSync(SCRIPT, next);
  fs.writeFileSync(META, meta);
  fs.writeFileSync(MANIFEST, update);
  fs.writeFileSync(SUMS, checksums);
  fs.mkdirSync(path.dirname(LAUNCHER), { recursive: true });
  fs.writeFileSync(LAUNCHER, next);
  console.log(`wrote chess-wraith.user.js (${Buffer.byteLength(next, 'utf8')} bytes)`);
}

main();
