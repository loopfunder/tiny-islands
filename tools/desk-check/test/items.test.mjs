// The desk files in this repository must load into the desk server as-is:
// same field names and limits as the server's work_items table.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadProject, matchSlot, isSafePath, ITEM_ID_RE } from '../lib/common.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const ITEM_KEYS = ['item_id', 'title', 'brief', 'acceptance', 'slot_path', 'check_kind', 'points', 'depends_on', 'spec'].sort();

const project = loadProject(join(ROOT, 'desk', 'project.json'));
const itemsDir = join(ROOT, 'desk', 'items');
const items = readdirSync(itemsDir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => ({ file: f, item: JSON.parse(readFileSync(join(itemsDir, f), 'utf8')) }));

test('project.json is valid and protects the checker', () => {
  for (const p of ['tools/**', '.github/**', 'desk/**', 'package.json']) assert.ok(project.protected.includes(p), p);
});

test('there are example work items', () => {
  assert.equal(items.length, 30);
});

for (const { file, item } of items) {
  test(`item ${file} matches the desk server's fields and limits`, () => {
    assert.deepEqual(Object.keys(item).sort(), ITEM_KEYS);
    assert.match(item.item_id, ITEM_ID_RE);
    assert.equal(`${item.item_id}.json`, file);
    assert.ok(typeof item.title === 'string' && item.title.length >= 1 && item.title.length <= 120);
    assert.ok(typeof item.brief === 'string' && item.brief.length >= 1 && item.brief.length <= 12000);
    assert.ok(typeof item.acceptance === 'string' && item.acceptance.length >= 1 && item.acceptance.length <= 8000);
    assert.equal(isSafePath(item.slot_path), null);
    assert.ok(!item.slot_path.includes('\\'));
    const slot = matchSlot(project, item.slot_path);
    assert.ok(slot, `slot_path ${item.slot_path} is not inside a slot`);
    assert.equal(slot.itemId, item.item_id, 'the item id must be the one derived from its slot path');
    assert.ok(['auto', 'creator'].includes(item.check_kind));
    assert.ok(Number.isInteger(item.points) && item.points >= 1 && item.points <= 200);
    assert.ok(Array.isArray(item.depends_on));
    for (const dep of item.depends_on) {
      assert.ok(items.some((o) => o.item.item_id === dep), `unknown dependency ${dep}`);
      assert.notEqual(dep, item.item_id);
    }
  });
}

test('slot paths are unique', () => {
  const paths = items.map((i) => i.item.slot_path);
  assert.equal(new Set(paths).size, paths.length);
});

test('generated desk files are reproducible and route pairs face each other', async () => {
  const { makeItems, makeSeeds } = await import('../make-items.mjs');
  const { ferryRoutes } = await import('../../../src/geometry.js');
  assert.deepEqual(items.map(({item}) => item), makeItems());
  const seeds = Object.values(makeSeeds());
  assert.deepEqual(JSON.parse(readFileSync(join(ROOT, 'desk','seeds.json'))), makeSeeds());
  const slots = [...seeds, ...items.map(({item}) => item)];
  const routes = ferryRoutes(slots.map(i => ({id:i.item_id,dock:i.spec.dockSide})));
  assert.equal(routes.filter(r => r.connected).length,16);
  assert.deepEqual(routes.filter(r => !r.connected).map(r => r.ids), [['i033']]);
  for (const points of [10,20,30]) {
    const tier = items.filter(({item}) => item.points === points);
    assert.equal(tier.length,10);
    assert.deepEqual(new Set(tier.map(({item}) => item.spec.dockSide)),new Set(['north','east','south','west']));
  }
});

test('contributor format example passes under its real desk work item', async () => {
  const { checkIsland, loadSpec } = await import('../island.mjs');
  const doc = readFileSync(join(ROOT,'docs','FORMAT.md'),'utf8');
  const example = doc.split('\n```json\n')[1].split('\n```')[0];
  const result = checkIsland(example,{expectedId:'i005',spec:loadSpec('i005')});
  assert.equal(result.ok,true,result.errors.join(' / '));
  assert.equal(result.stats.landCells,100);
  assert.equal(result.stats.shapes,5);
});
