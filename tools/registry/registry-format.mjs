#!/usr/bin/env node
import { credit, addedCredit } from './history.mjs';
import { readBerths } from './atlas-berths.mjs';
import { writeBoardPreviews } from './board-previews.mjs';
import { loadProject } from '../desk-check/lib/common.mjs';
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
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkIsland, loadSpec, readBounded, ROOT } from '../desk-check/island.mjs';
import { islandId, isIslandId, SLOT_COUNT } from '../../src/geometry.js';

const seeds = JSON.parse(readFileSync(join(ROOT, 'desk/seeds.json'), 'utf8'));
export { handleFrom, parseLog } from './history.mjs';
export function authorFrom(record) {
  return credit(record, loadProject(join(ROOT, 'desk/project.json')).desk_bot_id);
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
  return addedCredit("islands/" + file, cwd);
}

export function main() {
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
  index.berths = readBerths(ROOT);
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
  writeBoardPreviews(ROOT, index);
  if (prev !== next) writeFileSync(target, next);
  console.log(`islands/index.json: ${index.islands.length} islands${prev === next ? ' (unchanged)' : ''}`);
}
