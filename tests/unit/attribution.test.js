'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { test } = require('node:test');

const ROOT = path.join(__dirname, '..', '..');
const AUTHOR = 'co-authored-by: ezurinho <300234059+ezurinho@users.noreply.github.com>';
const IDENTITIES = new Set([
  'ezurinho <300234059+ezurinho@users.noreply.github.com>',
  'ezur <300234059+ezurinho@users.noreply.github.com>'
]);
const GITHUB_MERGE = 'github <noreply@github.com>';

test('commit messages carry no external attribution', () => {
  const log = execFileSync('git', ['log', '--all', '--format=%B%x00'], {
    cwd: ROOT,
    encoding: 'utf8'
  });
  const records = execFileSync(
    'git',
    ['log', '--all', '--format=%H%x01%an <%ae>%x01%cn <%ce>%x01%P%x00'],
    { cwd: ROOT, encoding: 'utf8' }
  );
  for (const record of records.split('\0')) {
    if (!record.trim()) continue;
    const [, author, committer, parents] = record.split('\x01');
    const isMerge = parents.trim().split(/\s+/).filter(Boolean).length >= 2;
    for (const [isAuthor, identity] of [[true, author], [false, committer]]) {
      const text = identity.trim().toLowerCase();
      // GitHub is a legitimate committer for web commits, and the author of a
      // synthetic pull-request merge only.
      if (text === GITHUB_MERGE && (!isAuthor || isMerge)) continue;
      if (!IDENTITIES.has(text)) {
        assert.fail(`unexpected commit identity: ${identity.trim()}`);
      }
    }
  }

  for (const message of log.split('\0')) {
    for (const line of message.split('\n')) {
      const text = line.trim().toLowerCase();
      if (text.startsWith('co-authored-by:') && text !== AUTHOR) {
        assert.fail(`unexpected co-author trailer: ${line.trim()}`);
      }
      if (text.startsWith('generated with ')) {
        assert.fail(`unexpected generated-with footer: ${line.trim()}`);
      }
    }
  }
});
