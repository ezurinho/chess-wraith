'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { latestEntry, render } = require('../../tools/readme.js');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('the README release block contains exactly the current changelog entry', () => {
  const entry = latestEntry();
  const pkg = JSON.parse(read('package.json'));

  assert.equal(entry.version, pkg.version);
  assert.ok(entry.bullets.length > 0);
  assert.ok(entry.bullets.every((bullet) => bullet.startsWith('- ')));

  const block = render(entry, '\n');
  assert.equal(
    (block.match(/^\*\*\[\d+\.\d+\.\d+\]/gm) || []).length,
    1,
    'the block must render one release heading, not the whole changelog'
  );
  assert.ok(
    block.includes(
      `**[${entry.version}](https://github.com/ezurinho/chess-wraith/releases/tag/v${entry.version}) · ${entry.date}**`
    ),
    'the release heading must open and close its bold marker'
  );

  assert.ok(
    read('README.md').includes(block),
    'README release block is stale; run npm run readme:sync'
  );
});
