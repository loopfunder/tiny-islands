// Derived from FORMAT.md. All measurements here are in metres. The oracle
// connects rectangles by shared edges and never rasterises the island.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { checkIsland } from '../tools/desk-check/island.mjs';

const file = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)));
const specFor = id => file('desk/items/' + id + '.json').spec;
const sample = () => ({
  id: 'i005', title: 'Sounding Island', dock: 'east',
  land: [{size:[8,2,8],position:[6,0]}, {size:[6,3,6],position:[-1,0]}],
  primitives: [
    {shape:'box', size:[4,2,4], position:[-1,3,0], color:'#f4e2c6'},
    {shape:'sphere', size:[1], position:[-1,5,0], color:'#fff1c9', emissive:'#ffb84d'},
  ],
});
const spec = specFor('i005');
const verdict = (d, s = spec, existing = []) =>
  checkIsland(JSON.stringify(d), {expectedId:d.id, spec:s, existing});
const permitted = (v, keys) => v && typeof v === 'object' && !Array.isArray(v)
  && Object.keys(v).every(k => keys.includes(k));
const range = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const vec = (v, n, lo, hi) => Array.isArray(v) && v.length === n && v.every(x => range(x,lo,hi));
const rect = (x,z,w,d) => [x-w/2, z-d/2, x+w/2, z+d/2];
const overlapLengths = (a,b) => [0,1].map(i => Math.min(a[i+2],b[i+2])-Math.max(a[i],b[i]));
const meets = (a,b) => overlapLengths(a,b).every(v => v > 0);
const contains = (r,x,z) => x > r[0] && z > r[1] && x < r[2] && z < r[3];
const fits = r => r.every(v => Math.abs(v) <= 15);

function oracle(d,s,id) {
  if (!permitted(d,['id','title','dock','land','primitives']) || id !== d.id ||
      !/^i(?:00[1-9]|0[12][0-9]|03[0-3])$/.test(id) || d.dock !== s.dockSide) return false;
  if (typeof d.title !== 'string' || !range(d.title.length,1,60) ||
      !/^[a-z0-9]/i.test(d.title) || /[^a-z0-9 '!\-]/i.test(d.title) ||
      d.title.endsWith(' ') || d.title.includes('  ')) return false;
  if (!Array.isArray(d.land) || !d.land.length || !Array.isArray(d.primitives)) return false;
  const shapes = 1 + d.land.length + d.primitives.length;
  if (shapes > s.maxShapes) return false;
  const [dx,dz] = {east:[1,0],west:[-1,0],north:[0,-1],south:[0,1]}[d.dock];
  const deck = rect(dx*13,dz*13,dx ? 6 : 4,dx ? 4 : 6);
  const strip = rect(dx*9.5,dz*9.5,dx ? 1 : 4,dx ? 4 : 1);
  const terrain = [];
  let area = 0;
  for (const p of d.land) {
    if (!permitted(p,['size','position']) || !vec(p.size,3,1,32) || !vec(p.position,2,-16,16)) return false;
    const [w,h,l] = p.size;
    const r = rect(...p.position,w,l);
    if (w % 2 || l % 2 || !fits(r) || meets(r,deck) || terrain.some(t => meets(t.r,r))) return false;
    area += w*l;
    terrain.push({r,h});
  }
  const heights = terrain.map(t => t.h);
  const relief = Math.max(...heights) - Math.min(...heights);
  if (area < s.minLandCells || relief < s.minRelief) return false;

  const groundHeight = (x,z) => terrain.find(t => contains(t.r,x,z))?.h ?? 0;
  for (const t of [-1.5,-.5,.5,1.5]) {
    if (groundHeight(9.5*dx+t*dz,9.5*dz+t*dx) !== 2) return false;
  }
  const connected = new Set([terrain[0]]);
  for (const a of connected) for (const b of terrain) {
    const [x,z] = overlapLengths(a.r,b.r);
    if ((x === 0 && z > 0) || (z === 0 && x > 0)) connected.add(b);
  }
  if (connected.size !== terrain.length) return false;

  const scenery = [];
  let beacon;
  for (const p of d.primitives) {
    const arity = new Map([['box',3],['prism',3],['sphere',1],['cone',2],['cylinder',3]]);
    if (!permitted(p,['shape','size','position','color','rotation_y','emissive']) ||
        !vec(p.size,arity.get(p.shape),1,32) || !vec(p.position,3,-15,32) ||
        p.position[1] < 1 || typeof p.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(p.color) ||
        ![undefined,0,90,180,270].includes(p.rotation_y)) return false;
    const [x,y,z] = p.position, [a,b,c] = p.size;
    let w, h, l;
    switch (p.shape) {
      case 'sphere': w = h = l = 2*a; break;
      case 'cone': w = l = 2*a; h = b; break;
      case 'cylinder': w = l = 2*Math.max(a,b); h = c; break;
      default: [w,h,l] = [90,270].includes(p.rotation_y) ? [c,b,a] : [a,b,c];
    }
    const r = rect(x,z,w,l);
    const part = {p,x,y,z,r,top:y+h};
    if (!fits(r) || meets(r,deck) || meets(r,strip) || part.top > s.maxHeight ||
        terrain.some(t => t.h > y && meets(r,t.r)) ||
        scenery.some(t => t.y < part.top && t.top > y && meets(r,t.r))) return false;
    if ('emissive' in p) {
      if (beacon || typeof p.emissive !== 'string' ||
          !/^#(?:ffb84d|ffd89a|fff1c9)$/i.test(p.emissive) || p.shape !== 'sphere' || a !== 1) return false;
      beacon = part;
    }
    scenery.push(part);
  }
  if (!beacon || beacon.y+1 < s.minBeaconHeight ||
      Math.max(2,...heights,...scenery.filter(t => t !== beacon).map(t => t.top)) > beacon.y) return false;
  for (const {x,y,z} of scenery) {
    const onLand = [-.5,.5].every(i => [-.5,.5].every(j => groundHeight(x+i,z+j) === y));
    const onPart = scenery.some(t => t.top === y && (
      (t.p.shape === 'box' && contains(t.r,x,z)) ||
      (t.p.shape === 'cylinder' && Math.abs(t.x-x)+Math.abs(t.z-z) < t.p.size[0])
    ));
    if (!onLand && !onPart) return false;
  }
  return {shapes, landCells:area, relief, height:beacon.top, beaconHeight:beacon.y+1, dockSide:d.dock};
}

function face(d, turns) {
  const rotate = ([x,z]) => [[x,z],[-z,x],[-x,-z],[z,-x]][turns];
  d.dock = ['east','south','west','north'][turns];
  for (const p of d.land) {
    p.position = rotate(p.position);
    if (turns % 2) [p.size[0],p.size[2]] = [p.size[2],p.size[0]];
  }
  for (const p of d.primitives) {
    const [x,y,z] = p.position;
    const [u,v] = rotate([x,z]);
    p.position = [u,y,v];
    p.rotation_y = ((p.rotation_y ?? 0)+270*turns)%360;
  }
  return d;
}

test('independent rectangle judge agrees on 1800 generated islands and all accepted statistics', t => {
  let state = 91573;
  function pick(values) {
    state = (Math.imul(1664525,state)+1013904223) >>> 0;
    return values[Math.floor(state/2**32*values.length)];
  }
  let passes = 0;
  const signatures = new Set();
  for (let i=0; i<1800; i++) {
    const d = sample();
    const turns = i%4;
    const h = pick([1,3,4,5]);
    const width = pick([4,6,8,10]);
    const x = 2-width/2;
    d.land[0].size[2] = pick([4,6,8,10,12]);
    d.land[1] = {size:[width,h,pick([4,6,8,10,12])],position:[x,pick([-2,0,2])]};
    const shape = pick(['box','cylinder']);
    const top = pick([1,2,3]);
    const height = pick([1,2,3,4]);
    const z = d.land[1].position[1];
    const base = d.primitives[0];
    Object.assign(base,{shape, size:shape === 'box' ? [top*2,height,3] : [top,pick([1,2,3]),height],position:[x,h,z]});
    const light = d.primitives[1];
    light.position = [x,h+height,z];
    switch (i%11) {
      case 0: light.position[0] += pick([1,2,3]); break;
      case 1: d.land[1].position[0] += pick([-2,-1,1,2]); break;
      case 2: d.land[0].position[1] += pick([2,3,4,5]); break;
      case 3: base.rotation_y = pick([90,180,270]); break;
      case 4: light.position[1] += pick([-1,1]); break;
      case 5: d.primitives.push({shape:'prism',size:[3,1,2],position:[6,2,1],color:'#123abc'}); break;
      case 6: d.primitives.push({shape:'cone',size:[1,2],position:[pick([4,8,9,10]),2,0],color:'#889933'}); break;
      case 7: d.primitives.reverse(); break;
      case 8: d.land.push({size:[2,4,2],position:[pick([3,7,14,15]),5]}); break;
    }
    face(d,turns);
    const item = {...spec,dockSide:d.dock};
    const expected = oracle(d,item,d.id);
    const actual = verdict(d,item);
    signatures.add(JSON.stringify(d));
    assert.deepEqual(actual.ok && actual.stats, expected, 'case ' + i + ': ' + JSON.stringify(d));
    if (expected) passes++;
  }
  t.diagnostic(`1800 cases, ${signatures.size} distinct, ${passes} accepted, ${1800-passes} rejected`);
  assert.ok(signatures.size > 1600);
  assert.ok(passes > 300 && 1800-passes > 300);
});

const seedSpec = file('desk/seeds.json').i001.spec;

function checkSeam(label, original, divided, s) {
  const reference = verdict(original,s);
  assert.ok(reference.ok, reference.errors[0]);
  assert.ok(verdict(divided,s).ok, 'fixture must meet the physical rules');
  const history = [{name:original.id+'.json',fingerprint:reference.fingerprint}];
  assert.match(verdict(divided,s,history).errors[0] ?? 'accepted', /same geometry/, label);
}

test('straight lighthouse sections in the first seed describe one continuous mast', () => {
  const d = file('islands/i001.json');
  const joined = structuredClone(d);
  joined.primitives.splice(0,3,{...joined.primitives[0],size:[2,2,6]});
  checkSeam('straight mast',d,joined,seedSpec);
  joined.primitives[0].size[1] = 3;
  assert.ok(verdict(joined,seedSpec,[{name:'i001.json',fingerprint:verdict(d,seedSpec).fingerprint}]).ok);
});

test('a seed gable has the same ridge and eaves when its length is split', () => {
  const d = file('islands/i001.json');
  const split = structuredClone(d);
  const p = split.primitives[6]; // ridge runs east-west
  split.primitives.splice(6,1,...[-1,1].map(x => ({
    ...p, size:[4,2,2], position:[x,5,-3],
  })));
  checkSeam('roof halves',d,split,seedSpec);
  split.primitives[6].rotation_y = 0;
  split.primitives[6].size = [2,2,4]; // same outer box, different roof
  assert.ok(verdict(split,seedSpec,[{name:'i001.json',fingerprint:verdict(d,seedSpec).fingerprint}]).ok);
});

test('continuous tapers compare equally across a joint, and a kink is distinct', () => {
  for (const shape of ['cone','cylinder']) {
    const original = sample();
    original.primitives.push({shape,size:shape === 'cone' ? [2,2] : [1,3,2],
      position:[5,2,0],color:'#f0e0c0'});
    const divided = structuredClone(original);
    const end = divided.primitives.pop();
    const mid = shape === 'cone' ? 1 : 2;
    divided.primitives.push({...end,shape:'cylinder',size:[mid,mid+1,1]},
      {...end,size:shape === 'cone' ? [mid,1] : [1,mid,1],position:[5,3,0]});
    checkSeam(shape,original,divided,spec);
    divided.primitives.at(-2).size[1]--;
    assert.ok(verdict(divided,spec,[{name:'original',fingerprint:verdict(original).fingerprint}]).ok);
  }
});

test('the contribution stage reserves the three starter slots even when a starter is absent', async t => {
  const {mkdtempSync, writeFileSync, rmSync} = await import('node:fs');
  const {join} = await import('node:path');
  const {spawnSync} = await import('node:child_process');
  const {fileURLToPath} = await import('node:url');
  const root = fileURLToPath(new URL('../',import.meta.url));
  const emptyBase = mkdtempSync(join(root,'.qa-seed-'));
  t.after(() => rmSync(emptyBase,{recursive:true,force:true}));
  for (const id of ['i001','i002','i003']) {
    const path = 'islands/'+id+'.json';
    const gate = join(emptyBase,'gate.json');
    writeFileSync(gate,JSON.stringify({kind:'add',path,item_id:id,file:'submission.json'}));
    writeFileSync(join(emptyBase,'submission.json'),JSON.stringify(file(path)));
    const r = spawnSync(process.execPath,['tools/desk-check/island.mjs','--gate',gate,'--existing',emptyBase],
      {cwd:root,encoding:'utf8',timeout:20000});
    assert.ifError(r.error);
    assert.equal(r.status,1,r.stdout);
    assert.match(r.stdout,/starter/);
  }
});

test('the gate bounds change-list data before inspecting individual records', async () => {
  const {evaluateGate} = await import('../tools/desk-check/gate.mjs');
  const result = evaluateGate({nameStatus:' '.repeat(204)});
  assert.equal(result.ok,false);
  assert.match(result.reason,/too large to verify/);
});

function atTierLimits(id, beaconBottom) {
  const s = specFor(id);
  const [width,depth] = {84:[2,26],152:[6,20],240:[8,26]}[s.minLandCells];
  const crest = s.minRelief+2;
  const d = sample();
  d.id = id;
  const cx = 2-width/2;
  d.land = [{size:[8,2,4],position:[6,0]}, {size:[width,crest,depth],position:[cx,0]}];
  d.primitives[0].size = [1,beaconBottom-crest,1];
  d.primitives[0].position = [cx,crest,0];
  d.primitives[1].position = [cx,beaconBottom,0];
  for (let z = 1-depth/2; z < depth/2; z++) {
    for (let x = 3-width; x < 2; x++) {
      if (Math.abs(x-cx) < 2 && Math.abs(z) < 2) continue;
      if (d.primitives.length + 3 === s.maxShapes) break;
      d.primitives.push({shape:'box',size:[1,1,1],position:[x,crest,z],color:'#FFFFFF'});
    }
  }
  return face(d,['east','south','west','north'].indexOf(s.dockSide));
}

test('each real tier accepts its exact area, relief, count, height and light thresholds', () => {
  for (const id of ['i005','i014','i027']) {
    const s = specFor(id);
    for (const bottom of [s.minBeaconHeight-1,s.maxHeight-2]) {
      const d = atTierLimits(id,bottom);
      const stats = {shapes:s.maxShapes,landCells:s.minLandCells,relief:s.minRelief,
        height:bottom+2,beaconHeight:bottom+1,dockSide:s.dockSide};
      assert.deepEqual(oracle(d,s,id),stats);
      assert.deepEqual(verdict(d,s).stats,stats);
      const lessLand = structuredClone(d);
      lessLand.land[1].size[2] -= 2;
      assert.match(verdict(lessLand,s).errors[0],/land area/);
      const extra = structuredClone(d);
      extra.primitives.push(extra.primitives.at(-1));
      assert.match(verdict(extra,s).errors[0],/shape budget/);
    }
    const lowLight = atTierLimits(id,s.minBeaconHeight-1);
    lowLight.primitives[1].position[1]--;
    if (--lowLight.primitives[0].size[1] === 0) lowLight.primitives.shift();
    assert.match(verdict(lowLight,s).errors[0],/beacon center/);
    const flat = atTierLimits(id,s.minBeaconHeight-1);
    flat.land[1].size[1]--;
    assert.match(verdict(flat,s).errors[0],/land relief/);
    const tall = atTierLimits(id,s.maxHeight-2);
    tall.primitives[0].size[1]++;
    tall.primitives[1].position[1]++;
    assert.match(verdict(tall,s).errors[0],/height limit/);
  }
});

test('byte, depth and numeric token boundaries have deterministic verdicts', () => {
  const d = sample();
  const clean = JSON.stringify(d);
  const check = data => checkIsland(data,{expectedId:d.id,spec});
  for (const n of [32767,32768]) assert.ok(check(Buffer.from(clean.padEnd(n))).ok);
  for (const n of [32769,1024*1024]) assert.match(check(Buffer.alloc(n,32)).errors[0],/too large/);
  assert.ok(check(clean.replace('"Sounding Island"','"Sounding\\u0020Island"')).ok);
  assert.ok(check(clean.replace('[-1,3,0]','[-1,3,-0]')).ok);
  for (const raw of ['0.0','0e0','00','+0','1.','NaN','Infinity','9007199254740992']) {
    assert.match(check(clean.replace('[-1,3,0]', '[-1,3,'+raw+']')).errors[0],/invalid JSON/);
  }
  for (const invalid of [[0x80],[0xc0,0xaf],[0xe2,0x82],[0xed,0xa0,0x80],[0xf4,0x90,0x80,0x80]]) {
    assert.match(check(Buffer.concat([Buffer.from(clean),Buffer.from(invalid)])).errors[0],/UTF-8/);
  }
  assert.match(check('['.repeat(16000)+']'.repeat(16000)).errors[0],/deeper than 4/);
  for (const raw of [clean.slice(0,-1),clean+'{}',clean.replace('"east"','"east\\x00"'),
      clean.replace('"east"','"east",'),clean.replace('"land":','"l\\u0061nd":null,"land":'),
      clean.replace('"land":','"\\u005f_proto__":{},"land":')]) assert.match(check(raw).errors[0],/invalid JSON/);
});

test('required fields, tuple arities, size and coordinate ranges', () => {
  for (const select of [d => d, d => d.land[0], d => d.primitives[0]]) {
    for (const k of Object.keys(select(sample()))) {
      const d = sample();
      delete select(d)[k];
      assert.equal(verdict(d).ok,false,'missing '+k);
    }
  }
  for (const shape of ['box','prism','cylinder','cone','sphere']) {
    const sizes = {box:[1,1,1],prism:[1,1,1],cylinder:[1,1,1],cone:[1,1],sphere:[1]};
    const d = sample();
    const p = {shape,size:sizes[shape],position:[5,2,0],color:'#00Ffab'};
    d.primitives.push(p);
    for (const angle of [0,90,180,270]) {
      p.rotation_y = angle;
      assert.ok(verdict(d).ok,shape);
    }
    for (const value of [-1,0,32,33]) {
      p.size = [value,...sizes[shape].slice(1)];
      const reason = verdict(d).errors[0];
      assert.match(reason,value === 32 ? /open sea ring/ : /size must/);
    }
    for (const size of [[],[...sizes[shape],1]]) {
      p.size = size;
      assert.match(verdict(d).errors[0],/size must/);
    }
  }
  for (const title of ['0',"A-B's 3!",'Z'.repeat(60)]) assert.ok(verdict({...sample(),title}).ok);
  for (const title of ['',' A','A ','!','A  B','Z'.repeat(61),'A\u0000','A\u200d']) {
    assert.match(verdict({...sample(),title}).errors[0],/title/);
  }
  const d = sample();
  for (const light of ['#FFB84D','#FFD89A','#FFF1C9']) {
    d.primitives[1].emissive = light;
    assert.ok(verdict(d).ok);
  }
  for (const axis of [0,1]) for (const v of [-17,-16,15,16,17]) {
    const d = sample();
    d.land[1].position[axis] = v;
    assert.equal(verdict(d).ok,false);
  }
  for (const axis of [0,1,2]) for (const v of [-16,0,16,25]) {
    const d = sample();
    d.primitives[1].position[axis] = v;
    assert.deepEqual(verdict(d).ok,Boolean(oracle(d,spec,d.id)));
  }
});

test('quarter-turned odd envelopes at the sea and landing boundaries, with a supported overhang', () => {
  const d = sample();
  d.land[0].size[2] = 30;
  d.primitives.push({shape:'prism', size:[2,1,3], position:[6,2,14], rotation_y:90,color:'#123ABC'});
  assert.ok(verdict(d).ok); // ends exactly at z=15
  d.primitives.at(-1).rotation_y = 0; // half a metre into the sea
  assert.match(verdict(d).errors[0],/open sea ring/);
  d.primitives.at(-1).position = [8,2,0];
  assert.ok(verdict(d).ok); // ends exactly at x=9
  d.primitives.at(-1).rotation_y = 90;
  assert.match(verdict(d).errors[0],/landing/);
  d.primitives.at(-1).position = [3,2,8];
  d.primitives.at(-1).size = [2,1,5];
  assert.ok(verdict(d).ok); // centre on ground, footprint over water
});

test('flat-top support is strict at box edges and cylinder diamond boundaries', () => {
  for (const shape of ['box','cylinder','cone','prism','sphere']) {
    const d = sample();
    const base = d.primitives[0];
    base.shape = shape;
    base.size = {box:[4,2,4],cylinder:[2,3,2],cone:[2,2],prism:[4,2,4],sphere:[1]}[shape];
    for (const [dx,dz] of [[0,0],[1,0],[1,1],[2,0]]) {
      d.primitives[1].position = [-1+dx,5,dz];
      const ok = shape === 'box' ? dx < 2 : shape === 'cylinder' && dx+dz < 2;
      assert.equal(verdict(d).ok,ok,shape+' at '+[dx,dz]);
    }
  }
});

test('maximum submission and populated registry complete inside the CLI budget', async t => {
  const {mkdirSync,mkdtempSync,rmSync,writeFileSync,truncateSync} = await import('node:fs');
  const {join} = await import('node:path');
  const {spawnSync} = await import('node:child_process');
  const {fileURLToPath} = await import('node:url');
  const {generateWitness} = await import('../tools/desk-check/make-witnesses.mjs');
  const root = fileURLToPath(new URL('../',import.meta.url));
  const dir = mkdtempSync(join(root,'.qa-budget-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const base = join(dir,'base');
  mkdirSync(base);
  for (let n = 1; n <= 32; n++) {
    const id = 'i'+String(n).padStart(3,'0');
    const d = n < 4 ? file('islands/'+id+'.json') : generateWitness(n,specFor(id));
    writeFileSync(join(base,id+'.json'),JSON.stringify(d).padEnd(32768));
  }
  const input = join(dir,'i033.json');
  const d = atTierLimits('i033',22);
  writeFileSync(input,JSON.stringify(d).padEnd(32768));
  const run = () => spawnSync(process.execPath,['tools/desk-check/island.mjs',input,'--existing',base],
    {cwd:root,encoding:'utf8',timeout:20000});
  const timings = [];
  for (let i = 0; i < 3; i++) {
    const start = performance.now();
    const r = run();
    assert.ifError(r.error);
    assert.equal(r.status,0,r.stdout+r.stderr);
    assert.match(r.stdout,/ACCEPTED: i033 \(32 shapes, 240 m² land, 24 m high/);
    timings.push(Math.round(performance.now()-start));
  }
  t.diagnostic('32,768 bytes, 32 shapes, 32 full-size history files, fresh processes (ms): '+timings.join(', '));
  for (const [bytes,reason] of [
    [Buffer.from([0xed,0xa0,0x80]),/UTF-8/],
    ['['.repeat(16000)+']'.repeat(16000),/nesting/],
    ['{"unfinished":',/invalid JSON/],
  ]) {
    writeFileSync(input,bytes);
    const failed = run();
    assert.ifError(failed.error);
    assert.equal(failed.status,1,failed.stderr);
    assert.match(failed.stdout.trim(),/^REJECTED: [^\r\n]+$/);
    assert.match(failed.stdout,reason);
  }
  truncateSync(input,8*1024*1024);
  const r = run();
  assert.ifError(r.error);
  assert.equal(r.status,1,r.stdout+r.stderr);
  assert.match(r.stdout,/REJECTED: too large to verify/);
  // The same oversized regular file stands in for the runner's diff listing.
  // It must fail at the reader, before any repository lookup.
  const gate = spawnSync(process.execPath,['tools/desk-check/gate.mjs','--repo',dir,
    '--project','desk/project.json','--out',dir,'--name-status',input],
    {cwd:root,encoding:'utf8',timeout:20000});
  assert.ifError(gate.error);
  assert.equal(gate.status,1);
  assert.match(gate.stdout,/change list too large to verify \(max 203 bytes\)/);
});

test('all three seed islands retain their identity under every planar symmetry in real open slots', () => {
  const sides = ['east','south','west','north'];
  for (const id of ['i001','i002','i003']) {
    const original = file('islands/'+id+'.json');
    const source = verdict(original,file('desk/seeds.json')[id].spec);
    assert.ok(source.ok);
    const history = [{name:id+'.json',fingerprint:source.fingerprint}];
    for (const mirror of [false,true]) for (let turns=0; turns<4; turns++) {
      const d = structuredClone(original);
      const sourceSide = sides.indexOf(original.dock);
      const side = sides[((mirror ? 4-sourceSide : sourceSide)+turns)%4];
      const horizontal = original.dock === 'east' || original.dock === 'west';
      for (const p of d.land) p.position[horizontal ? 1 : 0]++;
      for (const p of d.primitives) p.position[horizontal ? 2 : 0]++;
      if (mirror) {
        for (const p of d.land) p.position[1] *= -1;
        for (const p of d.primitives) p.position[2] *= -1;
      }
      face(d,turns);
      d.dock = side;
      d.title = 'An Island';
      d.land.reverse();
      d.primitives.reverse();
      for (const p of d.primitives) {
        p.color = '#000000';
        p.rotation_y = (p.rotation_y+180)%360;
        if (p.shape === 'box') {
          [p.size[0],p.size[2]] = [p.size[2],p.size[0]];
          p.rotation_y = (p.rotation_y+90)%360;
        }
      }
      d.id = {east:'i014',west:'i015',south:'i018',north:'i019'}[side];
      const s = specFor(d.id);
      assert.ok(oracle(d,s,d.id),[id,side,mirror,turns,...verdict(d,s).errors].join(' '));
      assert.match(verdict(d,s,history).errors[0],new RegExp('same geometry as islands/'+id));
    }
  }
});

test('a scenery cap on a shortened terrace preserves the seed silhouette', () => {
  const seed = file('islands/i001.json');
  const d = structuredClone(seed);
  d.id = 'i014';
  const terrace = d.land[4];
  const [w,h,l] = terrace.size;
  const [x,z] = terrace.position;
  terrace.size[1]--;
  d.primitives.push({shape:'box',size:[w,1,l],position:[x,h-1,z],color:'#B9B980'});
  const s = specFor(d.id);
  assert.ok(oracle(d,s,d.id));
  const history = [{name:'i001.json',fingerprint:verdict(seed,seedSpec).fingerprint}];
  assert.match(verdict(d,s,history).errors[0] ?? 'accepted',/same geometry/);
  d.primitives.at(-1).size[0] -= 2;
  assert.ok(verdict(d,s,history).ok);
});

test('a combined registry detects duplicate geometry from independently valid slots', async () => {
  const {buildIslandsIndex} = await import('../tools/registry/build-islands-index.mjs');
  const first = sample();
  const second = {...sample(),id:'i007',title:'Another Name'};
  assert.ok(verdict(first,specFor(first.id)).ok);
  assert.ok(verdict(second,specFor(second.id)).ok);
  const entry = d => ({file:d.id+'.json',bytes:Buffer.from(JSON.stringify(d))});
  const result = buildIslandsIndex([entry(second),entry(first)]);
  assert.deepEqual(result.index.islands.map(d => d.id),['i005']);
  assert.match(result.skipped[0].reason,/same geometry as islands\/i005.json/);
});

test('a four-shape island can honestly meet every tier and a smaller terrace is a genuine change', () => {
  for (const id of ['i005','i014','i027']) {
    const s = specFor(id);
    const d = atTierLimits(id,s.minBeaconHeight-1);
    d.primitives = [d.primitives[1]];
    d.land[1].size[1] = s.minBeaconHeight-1;
    assert.equal(verdict(d,s).stats?.shapes,4);
    const wider = structuredClone(d);
    wider.land[0].size[2] += 2;
    const result = verdict(wider,s);
    assert.ok(result.ok);
    assert.ok(verdict(d,s,[{name:'wide.json',fingerprint:result.fingerprint}]).ok);
  }
});

test('a hosted verdict belongs to the merge revision named by its event', async () => {
  const {evaluateGate} = await import('../tools/desk-check/gate.mjs');
  const current = '1'.repeat(40);
  const bytes = Buffer.from(JSON.stringify(sample()));
  const record = {
    project:file('desk/project.json'),title:'i005',nameStatus:'A\0islands/i005.json\0',
    git:{revision:() => current,entryAt:() => ({type:'blob',mode:'100644',oid:'data'}),
      existsOnBase:() => false,size:() => bytes.length,read:() => bytes},
  };
  for (const expectedRevision of ['', '2'.repeat(40)]) {
    const result = evaluateGate({...record,expectedRevision});
    assert.equal(result.ok,false);
    assert.match(result.reason,/revision/);
  }
  assert.equal(evaluateGate({...record,expectedRevision:current}).ok,true);
});
