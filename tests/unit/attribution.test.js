'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { test } = require('node:test');

const ROOT = path.join(__dirname, '..', '..');
const AUTHOR = 'co-authored-by: ezurinho <300234059+ezurinho@users.noreply.github.com>';
const IDENTITIES = new Set([
  'ezurinho <300234059+ezurinho@users.noreply.github.com>',
  'ezur <300234059+ezurinho@users.noreply.github.com>',
  // GitHub's synthetic pull-request merge commit.
  'github <noreply@github.com>'
]);

test('commit messages carry no external attribution', () => {
  const log = execFileSync('git', ['log', '--all', '--format=%B%x00'], {
    cwd: ROOT,
    encoding: 'utf8'
  });
  const identities = execFileSync('git', ['log', '--all', '--format=%an <%ae>%n%cn <%ce>'], {
    cwd: ROOT,
    encoding: 'utf8'
  });
  for (const identity of identities.split('\n')) {
    if (identity.trim() && !IDENTITIES.has(identity.trim().toLowerCase())) {
      assert.fail(`unexpected commit identity: ${identity.trim()}`);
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
