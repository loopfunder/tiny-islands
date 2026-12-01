import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const loadChecker = async () => {
  try {
    return await import('../tools/desk-check/island.mjs');
  } catch (error) {
    assert.fail(`Island checker could not load: ${error.message}`);
  }
};

const rules = {
  dockSide: 'east', maxHeight: 14, maxShapes: 12,
  minLandCells: 50, minRelief: 1, minBeaconHeight: 6,
};

function sample() {
  return {
    id: 'i004', title: 'Sounding Island', dock: 'east',
    land: [
      { size: [8, 2, 8], position: [6, 0] },
      { size: [6, 3, 6], position: [-1, 0] },
    ],
    primitives: [
      { shape: 'box', size: [4, 2, 4], position: [-1, 3, 0], color: '#f4e2c6' },
      { shape: 'sphere', size: [1], position: [-1, 5, 0], color: '#fff1c9', emissive: '#ffb84d' },
    ],
  };
}

const check = (fn, island, spec = rules, existing = []) =>
  fn(typeof island === 'string' || Buffer.isBuffer(island) ? island : JSON.stringify(island), { expectedId: 'i004', spec, existing });

test('accepts a full-width berth, joined shore, supported light and exact boundary values', async () => {
  const { checkIsland } = await loadChecker();
  const result = check(checkIsland, sample(), { ...rules, maxShapes: 5, maxHeight: 7, minLandCells: 100 });
  assert.equal(result.ok, true, result.errors.join(' / '));
  assert.deepEqual(result.stats, { shapes: 5, landCells: 100, relief: 1, height: 7, beaconHeight: 6, dockSide: 'east' });
});

test('strict parser and schema reject malformed, ambiguous or active content', async () => {
  const { checkIsland, MAX_BYTES } = await loadChecker();
  const clean = JSON.stringify(sample());
  const cases = [
    ['', /JSON|empty/], [clean + ' true', /trailing/],
    [clean.replace('"dock":', '"dock":"east","d\\u006fck":'), /duplicate key/],
    [clean.replace('"dock":', '"__proto__":{},"dock":'), /forbidden key/],
    [clean.replace('"dock":', '"constructor":{},"dock":'), /forbidden key/],
    [clean.replace('"dock":', '"prototype":{},"dock":'), /forbidden key/],
    [clean.replace('"east"', '[[[[[]]]]]'), /nesting/],
    [clean.replace('[8,2,8]', '[8,2.00000000000000001,8]'), /whole-number/],
    [clean.replace('[8,2,8]', '[8,2.0,8]'), /whole-number/],
    [clean.replace('[8,2,8]', '[8,2e0,8]'), /whole-number/],
    [clean.replace('[8,2,8]', '[8,1e999,8]'), /whole-number/],
    [clean.replace('[8,2,8]', '[8,9007199254740993,8]'), /out of range/],
    [Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(clean)]), /byte order/],
    [Buffer.from([123, 255, 125]), /UTF-8/],
    [Buffer.from(clean + '\0'), /NUL/],
    [clean.padEnd(MAX_BYTES + 1, ' '), /too large to verify/],
    ['[]', /island.*object/],
  ];
  for (const [title] of [[''], ['   '], ['Shore\n'], ['Shore\u202e'], ['Shore\u200b'], ['<script>'], ['x.com'], ['https://example'], ['javascript:alert'], ['A'.repeat(61)], ['a  b'], ['\ud800']]) {
    cases.push([{ ...sample(), title }, /title/]);
  }
  cases.push(
    [{ ...sample(), id: 'i005' }, /id must/],
    [{ ...sample(), note: 'extra field' }, /unknown field/],
    [{ ...sample(), land: {} }, /land must/],
    [{ ...sample(), primitives: null }, /primitives must/],
    [{ ...sample(), primitives: [] }, /primitives must/],
    [{ ...sample(), dock: ['east'] }, /dock must/],
  );
  for (const [input, reason] of cases) {
    const result = check(checkIsland, input);
    assert.equal(result.ok, false, String(input).slice(0, 200));
    assert.match(result.errors[0], reason);
  }
  assert.equal(check(checkIsland, clean.padEnd(MAX_BYTES, ' ')).ok, true);
});

test('rejects bogus budgets and dishonest terrain, dock, props or beacon geometry', async () => {
  const { checkIsland } = await loadChecker();
  const extend = (island, props) => island.primitives.push({ shape: 'box', size: [2, 1, 2], position: [5, 2, 0], color: '#6a634e', ...props });
  const cases = [
    ['wrong side', s => { s.dock = 'west'; }, /dock must be east/],
    ['extra dock', s => { s.dock = 'east west'; }, /dock must/],
    ['count', () => {}, /shape budget/, { maxShapes: 4 }],
    ['height', () => {}, /height limit/, { maxHeight: 6, minBeaconHeight: 5 }],
    ['land area', () => {}, /land area/, { minLandCells: 101 }],
    ['relief', () => {}, /land relief/, { minRelief: 2 }],
    ['unknown terrain field', s => { s.land[0].color = '#228833'; }, /unknown field/],
    ['terrain object', s => { s.land[0] = null; }, /land 1.*object/],
    ['off grid edges', s => { s.land[0].size[0] = 7; }, /even width and depth/],
    ['terrain position shape', s => { s.land[0].position.push(0); }, /position/],
    ['terrain range', s => { s.land[0].size[1] = 0; }, /size/],
    ['terrain outside tile', s => { s.land[0].position[0] = 15; }, /open sea ring/],
    ['terrain in edge ring', s => { s.land[0].position[1] = 12; }, /open sea ring/],
    ['terrain overlap', s => { s.land[1].position[0] = 0; }, /overlaps land/],
    ['land in dock', s => { s.land[0].size[0] = 10; s.land[1].position[0] = -2; }, /dock keep-clear/],
    ['disconnected land', s => { s.land[1].position[1] = 9; }, /edge-connected/],
    ['corner-connected land', s => { s.land[1].position[1] = 7; }, /edge-connected/],
    ['short berth', s => { s.land[0].position[0] = 5; s.land[1].position[0] = -2; }, /berth/],
    ['wrong berth level', s => { s.land[0].size[1] = 1; }, /berth/],
    ['narrow berth', s => { s.land[0].size[2] = 2; }, /berth/],
    ['extra prop field', s => { s.primitives[0].url = 'file:///etc/'; }, /unknown field/],
    ['unknown shape', s => { s.primitives[0].shape = 'toString'; }, /shape must/],
    ['bad size', s => { s.primitives[0].size.push(2); }, /size/],
    ['bad position', s => { s.primitives[0].position[1] = -1; }, /position/],
    ['rotation', s => { s.primitives[0].rotation_y = 45; }, /rotation_y/],
    ['malformed material', s => { s.primitives[0].color = '#fff'; }, /color/],
    ['color with trailing line', s => { s.primitives[0].color += '\n'; }, /color/],
    ['shape outside', s => extend(s, { position: [-15, 2, 0] }), /open sea ring/],
    ['rotated extents', s => extend(s, { size: [2, 1, 8], position: [-12, 2, 0], rotation_y: 90 }), /open sea ring/],
    ['round extents', s => extend(s, { shape: 'cylinder', size: [1, 3, 1], position: [-13, 2, 0] }), /open sea ring/],
    ['shape in dock', s => extend(s, { position: [11, 2, 0] }), /dock keep-clear/],
    ['blocking berth landing', s => extend(s, { position: [9, 2, 0] }), /berth landing/],
    ['overhanging the dock', s => extend(s, { position: [10, 8, 0] }), /dock keep-clear/],
    ['buried prop', s => extend(s, { position: [5, 1, 0] }), /intersects land/],
    ['intersecting prop', s => extend(s, { position: [-1, 3, 0] }), /overlaps primitive/],
    ['floating prop', s => extend(s, { position: [5, 3, 0] }), /no support/],
    ['center on shore edge', s => extend(s, { position: [5, 2, 4] }), /no support/],
    ['beacon absent', s => { delete s.primitives[1].emissive; }, /exactly one/],
    ['beacon black', s => { s.primitives[1].emissive = '#000000'; }, /emissive/],
    ['two beacons', s => extend(s, { shape: 'sphere', size: [1], emissive: '#ffb84d' }), /exactly one/],
    ['tiny beacon', s => { s.primitives[1].size = [2]; }, /radius-1 sphere/],
    ['non-sphere beacon', s => { s.primitives[1].shape = 'cone'; s.primitives[1].size = [1, 2]; }, /radius-1 sphere/],
    ['floating beacon', s => { s.primitives[1].position[1]++; }, /no support/],
    ['low beacon', () => {}, /beacon center/, { minBeaconHeight: 7 }],
    ['obstructed beacon', s => extend(s, { size: [2, 4, 2] }), /other.*below.*beacon/],
  ];
  for (const [name, change, expected, spec = {}] of cases) {
    const candidate = sample();
    change(candidate);
    const result = check(checkIsland, candidate, { ...rules, ...spec });
    assert.equal(result.ok, false, name);
    assert.match(result.errors[0], expected, name);
  }
  for (const spec of [null, { ...rules, maxShapes: 10000 }, { ...rules, dockSide: 'up' }, { ...rules, extra: 1 }]) {
    assert.match(check(checkIsland, sample(), spec).errors[0], /base item spec/);
  }
});

test('duplicate comparison ignores metadata and split boxes and normalizes horizontal symmetries', async () => {
  const { checkIsland } = await loadChecker();
  const original = sample();
  const result = check(checkIsland, original);
  assert.equal(result.ok, true, result.errors.join(' / '));
  const history = [{ name: 'i001.json', fingerprint: result.fingerprint }];
  const repainted = sample();
  repainted.title = 'A different name';
  repainted.primitives[0].color = '#005577';
  repainted.primitives[0].rotation_y = 90;
  repainted.primitives[1].emissive = '#fff1c9';
  repainted.primitives.reverse();
  assert.match(check(checkIsland, repainted, rules, history).errors[0], /same geometry as islands\/i001.json/);
  const divided = sample();
  divided.land.splice(0, 1, { size: [4,2,8], position: [4,0] }, { size: [4,2,8], position: [8,0] });
  divided.primitives.splice(0, 1,
    { shape: 'box', size: [4,1,4], position: [-1,3,0], color: '#ffffff' },
    { shape: 'box', size: [4,1,4], position: [-1,4,0], color: '#000000' });
  assert.match(check(checkIsland, divided, rules, history).errors[0], /same geometry/);
  for (const [sx, sz] of [[-1, 1], [1, -1], [-1,-1], [1, 1]]) {
    for (const swap of [false, true]) {
      const changed = sample();
      const move = (x, z) => swap ? [sz*z+1, sx*x] : [sx*x, sz*z+1];
      changed.dock = swap ? sx === 1 ? 'south' : 'north' : sx === 1 ? 'east' : 'west';
      changed.land = changed.land.map(({ position, size: [w,h,d] }) => ({position: move(...position), size: swap ? [d,h,w] : [w,h,d]}));
      changed.primitives = changed.primitives.map(({ position: [x,y,z], ...p }) => {
        const [u,v] = move(x,z);
        return {...p, position: [u,y,v]};
      });
      assert.match(check(checkIsland, changed, { ...rules, dockSide: changed.dock }, history).errors[0], /same geometry/, [sx, sz, swap].join());
    }
  }
  const different = sample();
  different.land[1].size[2] += 2;
  assert.equal(check(checkIsland, different, rules, history).ok, true);
});

// Independent slow oracle: enumerate square centres and use repeated set growth,
// then check each small axis-aligned shape by scanning terrain and all other
// shapes. It has no checker imports, flood queue, raster indices or digests.
function oracle(island, spec) {
  const { land, primitives: parts } = island;
  const inside = (x, z, a, b, c, d) => x > a && x < b && z > c && z < d;
  const landAt = (x, z) => land.filter(({position: [u,v], size: [w,,d]}) =>
    inside(x,z,u-w/2,u+w/2,v-d/2,v+d/2));
  const floor = new Map();
  for (let x = -18.5; x < 19; x++) {
    for (let z = -18.5; z < 19; z++) {
      const hits = landAt(x,z);
      if (hits.length === 0) continue;
      if (hits.length !== 1 || Math.abs(x) > 15 || Math.abs(z) > 15 || (x > 10 && Math.abs(z) < 2)) return false;
      floor.set(`${x},${z}`, hits[0].size[1]);
    }
  }
  if (island.dock !== 'east' || land.length + parts.length + 1 > spec.maxShapes || floor.size < spec.minLandCells) return false;
  const heights = [...floor.values()];
  if (Math.max(...heights, 2) > spec.maxHeight || Math.max(...heights) - Math.min(...heights) < spec.minRelief) return false;
  const reached = new Set();
  for (const z of [-1.5,-0.5,0.5,1.5]) {
    if (floor.get(`9.5,${z}`) !== 2) return false;
    reached.add(`9.5,${z}`);
  }
  let before;
  do {
    before = reached.size;
    for (const key of floor.keys()) {
      const [x,z] = key.split(',').map(Number);
      if (reached.has(`${x-1},${z}`) || reached.has(`${x+1},${z}`) || reached.has(`${x},${z-1}`) || reached.has(`${x},${z+1}`)) reached.add(key);
    }
  } while (reached.size !== before);
  if (reached.size !== floor.size) return false;

  const boxes = parts.map(({shape, position: [x,y,z], size, emissive}) => {
    let [w,h,d] = size;
    if (shape === 'sphere') w = h = d = 2 * w;
    return { x, y, z, top: y+h, a: x-w/2, b: x+w/2, c: z-d/2, d: z+d/2, shape, emissive };
  });
  const [light, ...more] = boxes.filter(p => p.emissive);
  if (!light || more.length || light.top-1 < spec.minBeaconHeight) return false;
  const overlaps = (p, q) => p.a < q.b && p.b > q.a && p.c < q.d && p.d > q.c;
  return boxes.every((p, index) => {
    if (p.top > spec.maxHeight || (p !== light && p.top > light.y)) return false;
    if (p.a < -15 || p.b > 15 || p.c < -15 || p.d > 15 || overlaps(p,{a:9,b:16,c:-2,d:2})) return false;
    for (const [key,h] of floor) {
      const [x,z] = key.split(',').map(Number);
      if (h > p.y && overlaps(p,{a:x-.5,b:x+.5,c:z-.5,d:z+.5})) return false;
    }
    if (boxes.some((q,i) => i !== index && p.y < q.top && p.top > q.y && overlaps(p,q))) return false;
    return boxes.some(q => q.shape === 'box' && q.top === p.y && inside(p.x,p.z,q.a,q.b,q.c,q.d))
      || [-.5,.5].every(dx => [-.5,.5].every(dz => floor.get(`${p.x+dx},${p.z+dz}`) === p.y));
  });
}

test('checker agrees with independently enumerated shore and support on 1,200 small cases', async () => {
  const { checkIsland } = await loadChecker();
  let state = 20261201;
  const pick = n => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor(state / 2**32 * n);
  };
  let accepted = 0;
  const rejections = new Set();
  for (let n = 0; n < 1200; n++) {
    const s = sample();
    s.land[1].size[2] = 4 + 2*pick(4);
    s.land[1].size[1] = 3 + pick(3);
    s.primitives[0].position[1] = s.land[1].size[1];
    s.primitives[1].position[1] = s.land[1].size[1] + 2;
    if (pick(3) === 0) s.land[0].position[1] += pick(11)-5;
    if (pick(3) === 0) s.land[1].position[1] += pick(13)-6;
    if (pick(3) === 0) s.primitives[0].position[0] += pick(7)-3;
    if (pick(4) === 0) s.primitives[1].position[1] += pick(5)-2;
    if (pick(2) === 0) {
      s.primitives.push({shape:'box', size:[1+pick(4),1+pick(3),1+pick(4)], position:[4+pick(9),1+pick(4),pick(13)-6], color:'#674232'});
    }
    const spec = { ...rules, minLandCells: 40+pick(75), minBeaconHeight: 5+pick(4) };
    const result = check(checkIsland,s,spec);
    assert.equal(result.ok, oracle(s,spec), JSON.stringify({s,spec,error:result.errors[0]}));
    if (result.ok) accepted++;
    else rejections.add(result.errors[0]);
  }
  assert.ok(accepted >= 150 && accepted < 1000, accepted);
  assert.ok(rejections.size >= 10, [...rejections].join('\n'));
});

test('all starter islands and all thirty independent work-item witnesses are valid and unique together', async () => {
  const { checkIsland, loadSpec } = await loadChecker();
  const history = [];
  for (let n = 1; n <= 33; n++) {
    const id = `i${String(n).padStart(3, '0')}`;
    const source = new URL(`../${n <= 3 ? 'islands' : 'witnesses'}/${id}.json`, import.meta.url);
    // A checkout without local witness files still tests the deterministic generator.
    let text;
    try { text = readFileSync(source); }
    catch (error) {
      if (error.code !== 'ENOENT' || n <= 3) throw error;
      const { generateWitness } = await import('../tools/desk-check/make-witnesses.mjs');
      text = JSON.stringify(generateWitness(n, loadSpec(id)), null, 2);
    }
    const result = checkIsland(text, { expectedId: id, spec: loadSpec(id), existing: history });
    assert.equal(result.ok, true, `${id}: ${result.errors.join(' / ')}`);
    history.push({ name: `${id}.json`, fingerprint: result.fingerprint });
  }
});

test('the symmetry fingerprint preserves a gable axis and round shapes across transformed islands', async () => {
  const { checkIsland } = await loadChecker();
  const initial = sample();
  initial.primitives.splice(1,0,
    { shape:'prism', size:[3,2,5], position:[6,2,-1], color:'#446655', rotation_y:90 },
    { shape:'cylinder', size:[1,1,1], position:[7,2,2], color:'#d58844', rotation_y:270 },
  );
  const result = check(checkIsland,initial);
  assert.equal(result.ok,true,result.errors.join(' / '));
  const history = [{name:'i001.json',fingerprint:result.fingerprint}];
  for (let n = 0; n < 8; n++) {
    const signX = n & 1 ? -1 : 1;
    const signZ = n & 2 ? -1 : 1;
    const swap = Boolean(n & 4);
    const move = (x,z) => swap ? [signZ*z,signX*x] : [signX*x,signZ*z];
    const rotated = structuredClone(initial);
    rotated.dock = swap ? signX > 0 ? 'south' : 'north' : signX > 0 ? 'east' : 'west';
    for (const shape of rotated.land) {
      shape.position = move(...shape.position);
      if (swap) [shape.size[0],shape.size[2]] = [shape.size[2],shape.size[0]];
    }
    for (const shape of rotated.primitives) {
      const [x,y,z] = shape.position;
      const [u,v] = move(x,z);
      shape.position = [u,y,v];
      if (shape.shape === 'prism' && swap) shape.rotation_y = 0;
      if (shape.shape === 'cylinder') shape.rotation_y = 90;
    }
    assert.match(check(checkIsland,rotated,{...rules,dockSide:rotated.dock},history).errors[0],/same geometry/);
  }
});
