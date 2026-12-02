import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));

test('the normal Pages build publishes only the chart for each plot’s current state', t => {
  const copy = mkdtempSync(join(tmpdir(), 'tiny-island-chart-'));
  t.after(() => rmSync(copy, { recursive: true, force: true }));
  for (const file of ['tools', 'desk', 'islands', 'src/geometry.js', 'src/art-format.js', 'src/walk-ground.js', 'package.json']) {
    cpSync(join(root, file), join(copy, file), { recursive: true });
  }
  // Simulate the old outputs left by an earlier build, in both directions.
  mkdirSync(join(copy, 'thumbs'), {recursive:true});
  for (const name of ['i007.svg', 'slot-i006.svg', 'map-key.svg']) {
    writeFileSync(join(copy, 'thumbs', name), name);
  }
  execFileSync(process.execPath, ['tools/registry/build-islands-index.mjs', '--local'], {cwd: copy});
  const read = (path) => readFileSync(join(copy, path), 'utf8');
  const picture = (name) => {
    const path = 'thumbs/' + name + '.svg';
    assert.ok(existsSync(join(copy, path)), path);
    return read(path);
  };
  const index = JSON.parse(read('islands/index.json'));
  assert.equal(read('thumbs/map-key.svg'), 'map-key.svg');
  assert.equal(readdirSync(join(copy, 'thumbs')).filter(n => /^(slot-)?i\d{3}\.svg$/.test(n)).length, 33);
  const installed = new Set(index.islands.map(({id}) => id));
  for (const entry of index.islands) {
    const island = JSON.parse(read(entry.file));
    const svg = picture(entry.id);
    assert.ok(svg.includes('Island survey'), entry.id);
    assert.ok(svg.includes(island.title), entry.id);
    assert.ok(svg.includes(island.dock + ' berth'), entry.id);
    assert.ok(svg.includes('data:image/'), 'Render the installed scenery for ' + entry.id);
    assert.ok(Buffer.byteLength(svg) < 20000, entry.id);
  }
  for (let n = 4; n <= 33; n++) {
    const id = 'i' + String(n).padStart(3, '0');
    const item = JSON.parse(read('desk/items/' + id + '.json'));
    if (installed.has(id)) {
      assert.equal(existsSync(join(copy, 'thumbs/slot-' + id + '.svg')), false, id);
      continue;
    }
    assert.equal(existsSync(join(copy, 'thumbs/' + id + '.svg')), false, id);
    const svg = picture('slot-' + id);
    assert.ok(svg.includes(item.title), id);
    assert.ok(svg.includes('Plot brief'), id);
    assert.ok(svg.includes(item.spec.dockSide + ' berth'), id);
    assert.ok(svg.includes(item.spec.minBeaconHeight + ' m'), id);
    assert.ok(svg.includes(item.spec.minLandCells + ' m²'), id);
  }
});
