#!/usr/bin/env node
// Builds islands/index.json from the island files and the git history. The file
// is never committed: .github/workflows/main.yml builds it when the site is
// deployed, and you build it locally to preview.
//   node tools/registry/build-islands-index.mjs           write islands/index.json
//   node tools/registry/build-islands-index.mjs --check   exit 1 if it would change
//
// Author: the GitHub handle of whoever added the file, taken from the commit
// that added it (git log --diff-filter=A). An island can be removed by the desk and
// added again later, so the credit comes from the most recent addition: the
// file as it exists now. With squash merges made through the
// GitHub API that commit's author is the pull request author; the handle is
// read from the noreply e-mail when present, otherwise the author name is used
// if it looks like a handle.
//
// A builder without a GitHub account: the desk's GitHub App opens the pull request and squash-merges
// it with the message "Builder: ~name". Only when the adding commit was authored by that App (its
// noreply e-mail) and its message has that exact line is the author "~name". The same line in
// anyone else's commit is ignored.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkIsland, loadSpec, readBounded, ROOT } from '../desk-check/island.mjs';
import { islandId, isIslandId, SLOT_COUNT } from '../../src/geometry.js';

const seeds = JSON.parse(readFileSync(join(ROOT, 'desk/seeds.json'), 'utf8'));
const HANDLE_RE = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
const NOREPLY_RE = /^(?:[0-9]+\+)?([A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38})@users\.noreply\.github\.com$/i;
const DESK_APP_RE = /^363262555\+loopfunder-desk\[bot\]@users\.noreply\.github\.com$/;
const BUILDER_LINE_RE = /^Builder: ~([A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38})$/;

export function handleFrom({ email, name }) {
  const m = NOREPLY_RE.exec(email ?? '');
  if (m) return m[1].toLowerCase();
  if (typeof name === 'string' && HANDLE_RE.test(name)) return name.toLowerCase();
  return null;
}

export function authorFrom({ email, name, message }) {
  if (DESK_APP_RE.test(email ?? '')) {
    for (const line of String(message ?? '').split(/\r?\n/)) {
      const m = BUILDER_LINE_RE.exec(line);
      if (m) return `~${m[1].toLowerCase()}`;
    }
  }
  return handleFrom({ email, name });
}

// git log output, one record per adding commit ("e-mail NUL name NUL message RS"), newest first
// (--topo-order: a commit is listed before its ancestors whatever its date says). The commit that
// added the file as it exists now is the first record.
export function parseLog(out) {
  const records = String(out).split('\x1e').map((r) => r.replace(/^\n/, '')).filter((r) => r.trim());
  const newest = records[0];
  if (!newest) return {};
  const [email, name, message] = newest.split('\0');
  return { email, name, message };
}

// Entries are one trusted slot filename, its bytes and optional history.
export function buildIslandsIndex(entries) {
  const islands = [];
  const skipped = [];
  const existing = [];
  for (const entry of [...entries].sort((a, b) => a.file.localeCompare(b.file))) {
    const id = entry.file.replace(/\.json$/, '');
    if (!isIslandId(id) || entry.file !== `${id}.json`) continue;
    const result = checkIsland(entry.bytes, { expectedId: id, spec: loadSpec(id), existing });
    if (!result.ok) {
      skipped.push({ file: entry.file, reason: result.errors[0] });
      continue;
    }
    existing.push({name:entry.file, fingerprint:result.fingerprint});
    islands.push({
      id, title: result.island.title, author: authorFrom(entry) ?? seeds[id]?.author ?? 'unknown',
      file: `islands/${entry.file}`, ...result.stats,
    });
  }
  return { index: { version: 1, generated_by: 'tools/registry/build-islands-index.mjs', islands }, skipped };
}

export function serialize(index) {
  return `${JSON.stringify(index, null, 2)}\n`;
}

export function addedBy(file, cwd = ROOT) {
  try {
    return parseLog(execFileSync('git', ['log', '--topo-order', '--diff-filter=A', '--format=%ae%x00%an%x00%B%x1e', '--', `islands/${file}`], { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString());
  } catch {
    return {};
  }
}

function main() {
  const dir = join(ROOT, 'islands');
  const local = process.argv.includes('--local');
  const entries = [];
  for (let n = 1; n <= SLOT_COUNT; n++) {
    const file = `${islandId(n)}.json`;
    let bytes;
    try { bytes = readBounded(join(dir, file)); }
    catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    entries.push({ file, bytes, ...(local ? {} : addedBy(file)) });
  }
  const { index, skipped } = buildIslandsIndex(entries);
  if (skipped.length) {
    for (const item of skipped) console.error(`Invalid ${item.file}: ${item.reason}`);
    process.exitCode = 1;
    return;
  }
  const next = serialize(index);
  const target = join(dir, 'index.json');
  let prev = '';
  try {
    prev = readFileSync(target, 'utf8');
  } catch {}
  if (process.argv.includes('--check')) {
    if (prev !== next) {
      console.log('islands/index.json is out of date');
      process.exit(1);
    }
    return;
  }
  if (prev !== next) writeFileSync(target, next);
  console.log(`islands/index.json: ${index.islands.length} islands${prev === next ? ' (unchanged)' : ''}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
