'use strict';

// The source fragments in bundle order. Tests that boot the whole script use
// this list, so a new fragment is added in one place.

const fs = require('node:fs');
const path = require('node:path');

const SRC = path.join(__dirname, '..', '..', 'src');
const PANEL_FRAGMENTS = ['agent.js', '80-panel-css.js', '81-panel-html.js', '82-panel.js'];
const BOOT_FRAGMENTS = [
  '90-boot.js', '91-update.js', '92-rematch.js', '93-status.js', '94-auto.js',
  '95-play.js', '96-scan.js', '97-copy.js', '98-boot.js'
];
const ALL_FRAGMENTS = [
  '10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '40-board.js',
  '45-overlay.js', '50-engine.js', '55-pace.js', '60-analysis.js', '62-report.js',
  '65-afk.js', '70-input.js', ...PANEL_FRAGMENTS, ...BOOT_FRAGMENTS
];

function readSource(names) {
  return names.map((name) => fs.readFileSync(path.join(SRC, name), 'utf8')).join('\n');
}

module.exports = { ALL_FRAGMENTS, PANEL_FRAGMENTS, BOOT_FRAGMENTS, readSource };
