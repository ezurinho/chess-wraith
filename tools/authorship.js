#!/usr/bin/env node
'use strict';

/*
 * Authorship guard for CHESS WRAITH.
 *
 * Only the owner may appear in the history: `ezurinho`, with the two addresses
 * the history already carries. A foreign author, a foreign co-author trailer or
 * an AI-attribution footer must fail the release check before a tag is created.
 * GitHub itself is allowed as the committer of a web commit and as the author
 * of a merged pull request; it is never a contributor.
 */

const { execFileSync } = require('node:child_process');

const OWNER_NAMES = new Set(['ezurinho', 'ezur']);
const OWNER_EMAILS = new Set([
  '300234059+ezurinho@users.noreply.github.com',
  'ezurinho@users.noreply.github.com'
]);
const GITHUB_MERGE = 'github <noreply@github.com>';
// Built from fragments so this file does not match itself when a tracked file
// is scanned for a vendor credit.
const TOOLS = [
  'code' + 'buff',
  'copi' + 'lot',
  'chat' + 'gpt',
  'open' + 'ai',
  'anthro' + 'pic',
  'clau' + 'de',
  'de' + 'vin',
  'ai' + 'der'
];
const TOOL = new RegExp('\\b(' + TOOLS.join('|') + ')\\b', 'i');
const FOOTER = /^(generated|made|written|assisted|authored|powered)\s+(with|by)\b/i;
const TRAILER = /^co-authored-by:\s*([^<]+?)\s*<([^>]+)>/i;

function owns(display, email) {
  const name = String(display || '').trim().toLowerCase();
  const address = String(email || '').trim().toLowerCase();
  return OWNER_NAMES.has(name) && OWNER_EMAILS.has(address);
}

function historyRef(root) {
  // The repository page shows the base branch of a pull request, not the
  // proposal: a dependency bot's commit must not fail a gate over history the
  // page never lists. GitHub sets GITHUB_BASE_REF for a pull_request, and every
  // workflow checks out with fetch-depth 0, so `origin/<base>` is here.
  const base = String(process.env.GITHUB_BASE_REF || '').trim();
  if (!base) return '';
  const remote = `origin/${base}`;
  try {
    execFileSync('git', ['rev-parse', '--verify', '--quiet', remote],
      { cwd: root, stdio: 'ignore' });
  } catch {
    return '';
  }
  return remote;
}

function checkIdentity(display, email, options = {}) {
  const who = `${String(display || '').trim()} <${String(email || '').trim()}>`;
  if (who.trim().toLowerCase() === GITHUB_MERGE) {
    if (options.role === 'committer' || options.merge === true) return '';
  }
  if (owns(display, email)) return '';
  return `unexpected ${options.role || 'commit'} identity: ${who.trim()}`;
}

function checkMessage(message) {
  for (const raw of String(message || '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const trailer = line.match(TRAILER);
    if (trailer) {
      if (!owns(trailer[1], trailer[2])) return `unexpected co-author trailer: ${line}`;
      continue;
    }
    if (FOOTER.test(line)) return `unexpected attribution footer: ${line}`;
    if (TOOL.test(line)) return `unexpected tool credit: ${line}`;
  }
  return '';
}

function audit(root, ref = historyRef(root)) {
  const output = execFileSync(
    'git',
    // The shipped history: the base branch of a pull request, or the checked-out
    // branch when this is not a proposal.
    ['log', ...(ref ? [ref] : []), '--format=%H%x01%an%x01%ae%x01%cn%x01%ce%x01%P%x01%B%x00'],
    { cwd: root, encoding: 'utf8' }
  );
  const problems = [];
  for (const record of output.split('\0')) {
    if (!record.trim()) continue;
    const [hash, authorName, authorEmail, committerName, committerEmail, parents, body] =
      record.split('\x01');
    const merge = parents.trim().split(/\s+/).filter(Boolean).length >= 2;
    for (const problem of [
      checkIdentity(authorName, authorEmail, { role: 'author', merge }),
      checkIdentity(committerName, committerEmail, { role: 'committer', merge }),
      checkMessage(body)
    ]) {
      if (problem) problems.push(`${hash.slice(0, 7)}: ${problem}`);
    }
  }
  return problems;
}

module.exports = {
  OWNER_NAMES, OWNER_EMAILS, checkIdentity, checkMessage, historyRef, audit
};
