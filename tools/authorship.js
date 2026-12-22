#!/usr/bin/env node
'use strict';

/*
 * Authorship guard for CHESS WRAITH.
 *
 * Only the owner may appear in the history: `ezurinho`, with the addresses the
 * history and GitHub's pull-request merge commits carry. A foreign author, a
 * foreign co-author trailer or an AI-attribution footer must fail the release
 * check before a tag is created. GitHub itself is allowed as the committer of a
 * web commit and as the author of a merged pull request; it is never a
 * contributor.
 */

const { execFileSync } = require('node:child_process');

const OWNER_NAMES = new Set(['ezurinho', 'ezur']);
const OWNER_EMAILS = new Set([
  '300234059+ezurinho@users.noreply.github.com',
  'ezurinho@users.noreply.github.com',
  // GitHub signs the synthetic merge commit of a pull request with the
  // account's public email; account id 300234059 is the same ezurinho.
  'olaesteban9@gmail.com'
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

// The dependency bots: GitHub signs their pull-request commits with a `[bot]`
// account and its noreply address.
const AUTOMATION = new Set([
  'dependabot[bot] <49699333+dependabot[bot]@users.noreply.github.com>',
  'renovate[bot] <29139614+renovate[bot]@users.noreply.github.com>',
  'github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>'
]);

function isAutomation(display, email) {
  const who = `${String(display || '').trim()} <${String(email || '').trim()}>`;
  return AUTOMATION.has(who.toLowerCase());
}

// GitHub sets GITHUB_BASE_REF on a pull request: a dependency bot may open
// one, a person still may not. The default branch keeps the strict rule.
function isProposal() {
  return Boolean(String(process.env.GITHUB_BASE_REF || '').trim());
}

function checkIdentity(display, email, options = {}) {
  const who = `${String(display || '').trim()} <${String(email || '').trim()}>`;
  if (who.trim().toLowerCase() === GITHUB_MERGE) {
    if (options.role === 'committer' || options.merge === true) return '';
  }
  if (owns(display, email)) return '';
  if (options.proposal && isAutomation(display, email)) return '';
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

function audit(root) {
  const output = execFileSync(
    'git',
    // The branch under test, not someone's unmerged proposal branches.
    ['log', '--format=%H%x01%an%x01%ae%x01%cn%x01%ce%x01%P%x01%B%x00'],
    { cwd: root, encoding: 'utf8' }
  );
  const proposal = isProposal();
  const problems = [];
  for (const record of output.split('\0')) {
    if (!record.trim()) continue;
    const [hash, authorName, authorEmail, committerName, committerEmail, parents, body] =
      record.split('\x01');
    const merge = parents.trim().split(/\s+/).filter(Boolean).length >= 2;
    for (const problem of [
      checkIdentity(authorName, authorEmail, { role: 'author', merge, proposal }),
      checkIdentity(committerName, committerEmail, { role: 'committer', merge, proposal }),
      checkMessage(body)
    ]) {
      if (problem) problems.push(`${hash.slice(0, 7)}: ${problem}`);
    }
  }
  return problems;
}

module.exports = {
  OWNER_NAMES, OWNER_EMAILS, AUTOMATION, checkIdentity, checkMessage,
  isAutomation, isProposal, audit
};
