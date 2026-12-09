#!/usr/bin/env node
'use strict';

/*
 * English copy gate.
 *
 * The public README, the changelog, the security note, docs, sources, tools
 * and tests are written in English. This gate is what keeps them that way: it
 * reads every tracked file of those kinds and fails on a line that looks
 * Spanish.
 *
 * The old version read two files against a list of 70 words, so a shipped
 * changelog bullet such as "Endurece el banco de CDP y cubre el arranque" and
 * every Spanish comment in the tests passed the gate for months. The check is
 * now on the whole tree and the list covers words actually used in the
 * project, not only the ones that happen to carry an accent.
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

const ROOT_FILES = ['README.md', 'CHANGELOG.md', 'SECURITY.md', 'AGENTS.md'];
const DIRECTORIES = ['docs', 'src', 'tools', 'tests'];
const EXTENSIONS = new Set(['.md', '.js']);
// The gate and its test carry Spanish on purpose: one as the word list, the
// other as the samples that must be caught.
const EXEMPT = new Set(['tools/check-english.js', 'tests/unit/english.test.js']);

// A Spanish accent in prose is decisive: English copy in this repo does not
// carry one, and a stray "café" is cheaper to rename than to special-case.
const ACCENT = /[áéíóúüñÁÉÍÓÚÜÑ¿¡]/;

// Words and forms that appear in Spanish and not in an English sentence about
// this project. Accents are optional on purpose: the Spanish that slipped in
// was written without them.
const WORDS = new Set([
  'ademas', 'además', 'ahora', 'allí', 'alli', 'antes', 'aqui', 'aquí',
  'arranque', 'archivo', 'archivos', 'asi', 'así', 'aunque', 'banco',
  'borraba', 'borraba', 'cada', 'cambiado', 'cambiando', 'cambiar',
  'cambiaria', 'cambio', 'cerrado', 'cierra', 'codigo', 'código',
  'comparte', 'comprueba', 'configuracion', 'configuración', 'contra',
  'cuando', 'cuenta', 'cuentas', 'cubre', 'debe', 'deben', 'deja', 'dejar',
  'del', 'desde', 'despues', 'después', 'donde', 'durante', 'ejecucion',
  'ejecución', 'endurece', 'enroque', 'entre', 'esta', 'estaba', 'estas',
  'este', 'estos', 'fallo', 'forma', 'fuera', 'funcion', 'función', 'hace',
  'hacer', 'hacia', 'hasta', 'hay', 'hecho', 'horas', 'jamás', 'jamas',
  'juego', 'juegos', 'jugada', 'jugadas', 'lados', 'las', 'luego', 'mejor',
  'mientras', 'mismo', 'momento', 'motor', 'mucho', 'muy', 'nada', 'nuevo',
  'nueva', 'nunca', 'numeros', 'números', 'otra', 'otro', 'otros', 'para',
  'partida', 'peor', 'pero', 'peticion', 'petición', 'pieza', 'piezas',
  'porque', 'prueba', 'pruebas', 'puede', 'pueden', 'pues', 'quedaba',
  'quedó', 'quedo', 'quizá', 'quiza', 'reloj', 'relojes', 'resto', 'según',
  'segun', 'seria', 'serían', 'siempre', 'sola', 'solo', 'sólo', 'sobre',
  'tambien', 'también', 'tampoco', 'tablero', 'tal', 'tenia', 'tenía',
  'tiene', 'tienen', 'todavia', 'todavía', 'todo', 'todos', 'tomara',
  'tomaría', 'usar', 'usando', 'veces', 'ventana', 'vuelve', 'y'
]);

function words(line) {
  return (line.toLowerCase().match(/[a-záéíóúüñ]+/g) || []);
}

// One line is Spanish when it carries an accent, or when two distinct Spanish
// words appear in it. Two is what keeps a single borrowed word ("motor", "y")
// out of the report while a real sentence is caught.
function scanLine(line) {
  if (ACCENT.test(line)) return ['accent'];
  const hits = [...new Set(words(line).filter((word) => WORDS.has(word)))];
  return hits.length >= 2 ? hits : [];
}

function scanText(text) {
  const findings = [];
  text.split('\n').forEach((line, index) => {
    const hits = scanLine(line);
    if (hits.length) {
      findings.push({ line: index + 1, hits, text: line.trim().slice(0, 100) });
    }
  });
  return findings;
}

function walk(directory, files) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name === 'node_modules' || entry.name === 'vendor' || entry.name === 'fixture') continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(absolute, files);
    else if (EXTENSIONS.has(path.extname(entry.name))) {
      const relative = path.relative(ROOT, absolute).split(path.sep).join('/');
      if (!EXEMPT.has(relative)) files.push(absolute);
    }
  }
  return files;
}

function files() {
  const found = ROOT_FILES.filter((relative) => fs.existsSync(path.join(ROOT, relative)))
    .map((relative) => path.join(ROOT, relative));
  for (const relative of DIRECTORIES) {
    const absolute = path.join(ROOT, relative);
    if (fs.existsSync(absolute)) walk(absolute, found);
  }
  return found;
}

function audit() {
  const problems = [];
  for (const absolute of files()) {
    const relative = path.relative(ROOT, absolute).split(path.sep).join('/');
    if (EXEMPT.has(relative)) continue;
    for (const finding of scanText(fs.readFileSync(absolute, 'utf8'))) {
      problems.push(`${relative}:${finding.line}: Spanish ${finding.hits.join(', ')}: ${finding.text}`);
    }
  }
  return problems;
}

if (require.main === module) {
  const problems = audit();
  if (problems.length) {
    console.error(`English copy check failed: ${problems.length} finding(s)`);
    problems.slice(0, 40).forEach((problem) => console.error(`  ${problem}`));
    process.exit(1);
  }
  console.log(`English copy check: ${files().length} file(s) clean`);
}

module.exports = { scanLine, scanText, audit, files };
