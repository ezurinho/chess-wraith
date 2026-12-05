'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { test } = require('node:test');
const authorship = require('../../tools/authorship');

const ROOT = path.join(__dirname, '..', '..');
const AUTHOR = 'Co-authored-By: ezurinho <300234059+ezurinho@users.noreply.github.com>';
const OWNER = 'ezurinho <300234059+ezurinho@users.noreply.github.com>';
// No file, and no commit message, may carry another tool's name as credit. The
// pattern is built from parts so this file does not match itself.
const VENDOR = new RegExp('code' + 'buff', 'i');
const TEXT_FILE = /\.(js|md|json|ya?ml|html|txt|svg|sh)$/;

test('commit messages carry no external attribution', () => {
  assert.deepEqual(authorship.audit(ROOT), [], 'the history names only the owner');
});

test('the guard rejects a foreign co-author trailer', () => {
  const message = 'fix: a move is never played twice\n\n' +
    'Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>';
  assert.match(authorship.checkMessage(message), /co-author/);
  assert.equal(authorship.checkMessage(`fix: one move\n\n${AUTHOR}`), '', 'the owner may co-author');
});

test('the guard rejects a generated-with footer', () => {
  assert.match(authorship.checkMessage('fix: one move\n\nGenerated with an assistant'), /footer/);
  assert.equal(authorship.checkMessage('fix: generated with the engine analysis'), '', 'prose is not a footer');
});

test('a proposal branch is not the shipped history', () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'authorship-'));
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { stdio: 'ignore' });
  const commit = (message, name, email) => execFileSync('git', ['-C', repo,
    '-c', `user.name=${name}`, '-c', `user.email=${email}`,
    'commit', '-q', '--allow-empty', '-m', message]);
  try {
    git('init', '-q');
    commit('first', 'ezurinho', '300234059+ezurinho@users.noreply.github.com');
    git('update-ref', 'refs/remotes/origin/main', 'HEAD');
    commit('second', 'dependabot[bot]',
      '49699333+dependabot[bot]@users.noreply.github.com');
    // The page lists the base branch; the proposal is someone's unmerged work.
    // Both the author and the committer of the proposal are the bot.
    assert.equal(authorship.audit(repo).length, 2, 'the proposal is audited');
    const real = process.env.GITHUB_BASE_REF;
    process.env.GITHUB_BASE_REF = 'main';
    try {
      assert.deepEqual(authorship.audit(repo), [], 'the base branch is the history');
      assert.equal(authorship.historyRef(repo), 'origin/main');
    } finally {
      if (real === undefined) delete process.env.GITHUB_BASE_REF;
      else process.env.GITHUB_BASE_REF = real;
    }
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('the guard rejects a foreign author or committer', () => {
  assert.match(authorship.checkIdentity('Copilot', 'noreply@github.com'), /identity/);
  assert.equal(authorship.checkIdentity('ezurinho', '300234059+ezurinho@users.noreply.github.com'), '');
  assert.equal(authorship.checkIdentity('ezurinho', 'ezurinho@users.noreply.github.com'), '', 'the old email is the same account');
  assert.equal(authorship.checkIdentity('ezur', '300234059+ezurinho@users.noreply.github.com'), '', 'the old display name is the same account');
  const message = `fix: one move\n\nSigned-off-by: ${OWNER}`;
  assert.equal(authorship.checkMessage(message), '', 'the owner may sign off');
});

test('no tracked file credits another tool', () => {
  const files = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' })
    .trim()
    .split('\n')
    .filter((name) => TEXT_FILE.test(name));
  for (const file of files) {
    if (VENDOR.test(fs.readFileSync(path.join(ROOT, file), 'utf8'))) {
      assert.fail(`vendor attribution in ${file}`);
    }
  }
});
