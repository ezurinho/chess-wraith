#!/usr/bin/env node
'use strict';

// The check job runs the unit suite twice: once inside `npm run check` and
// once more in the c8 coverage step right after. On CI the coverage step is
// the one that counts, so this step skips the duplicate run; a local
// `npm run check` still runs the full unit suite.
const { spawnSync } = require('node:child_process');

if (process.env.CI) {
  console.log('CI: the coverage step runs the unit tests; skipping the duplicate run');
  process.exit(0);
}
const run = spawnSync('npm', ['test'], { stdio: 'inherit', shell: true, windowsHide: true });
process.exit(run.status === null ? 1 : run.status);
