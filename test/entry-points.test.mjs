import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { evaluateGate } from '../tools/desk-check/gate.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => JSON.parse(readFileSync(join(root,file)));
const run = (script, args, cwd = root) => {
  const r = spawnSync(process.execPath, [join(root,script), ...args], { cwd, encoding:'utf8', timeout:20000 });
  assert.ifError(r.error);
  return r;
};
const checker = 'tools/desk-check/island.mjs';
const final = 'tools/desk-check/final.mjs';

test('production workflow contract: gate extracts one data file, base limits win, final checks the verdict stage', async t => {
  const { loadSpec } = await import('../tools/desk-check/island.mjs');
  const { generateWitness } = await import('../tools/desk-check/make-witnesses.mjs');
  const scratch = mkdtempSync(join(root,'.qa-entry-'));
  t.after(() => rmSync(scratch,{recursive:true,force:true}));
  const base = join(scratch,'base-islands');
  mkdirSync(base);
  mkdirSync(join(scratch,'desk','items'),{recursive:true});
  const itemId = 'i005';
  const slot = `islands/${itemId}.json`;
  const project = read('desk/project.json');
  const spec = loadSpec(itemId);
  const island = generateWitness(5,spec);
  const needsMore = structuredClone(island);
  const mast = needsMore.primitives.find(p => p.shape === 'cylinder');
  mast.size[2] += 5;
  needsMore.primitives.find(p => p.emissive).position[1] += 5;
  // The PR/scratch directory offers a plausible but looser item.
  writeFileSync(join(scratch,'desk','items',`${itemId}.json`),JSON.stringify({
    ...read(`desk/items/${itemId}.json`), spec:{...spec,maxHeight:24},
  }));

  const gateFile = join(scratch,'gate.json');
  const verdict = join(scratch,'verdict.json');
  function extract(data) {
    const bytes = Buffer.from(JSON.stringify(data));
    const result = evaluateGate({ project, title:itemId, nameStatus:['A',slot,''].join('\0'),
      git:{ entryAt:() => ({mode:'100644',type:'blob',oid:'data'}), existsOnBase:() => false,
        size:() => bytes.length, read:() => bytes } });
    assert.equal(result.ok,true,result.reason);
    writeFileSync(gateFile,JSON.stringify({kind:result.kind,path:result.path,item_id:result.itemId,file:'submission.json'}));
    writeFileSync(join(scratch,'submission.json'),result.bytes);
  }
  const verify = () => run(checker,['--gate',gateFile,'--existing',base,'--out',scratch],scratch);
  const finish = (stage = 'island') => run(final,['--out',scratch,'--stage',stage],scratch);
  const first = finish();
  assert.equal(first.status,1,first.stdout);
  extract(needsMore);
  const rejected = verify();
  assert.equal(rejected.status,1,rejected.stdout);
  assert.match(rejected.stdout,/^REJECTED: .*height limit is 9 m/m);
  assert.equal(finish().status,1);
  extract(island);
  const positive = verify();
  assert.equal(positive.status,0,positive.stdout + positive.stderr);
  assert.match(positive.stdout,/^ACCEPTED: i005 \(6 shapes, .* east dock\)$/m);
  assert.equal(finish().status,0);
  assert.equal(finish('bad-stage').status,1);
  assert.equal(read(verdict.slice(root.length)).item_id,itemId);

  const historical = {...island,id:'i007',title:'Recoloured History'};
  writeFileSync(join(base,'i007.json'),JSON.stringify(historical));
  assert.match(verify().stdout,/same geometry as islands\/i007.json/);
  assert.equal(finish().status,1);
  writeFileSync(join(base,'i007.json'),'{"id":"i007"}');
  assert.match(verify().stdout,/existing i007.json is invalid/);
  rmSync(join(base,'i007.json'));
  symlinkSync(join(scratch,'submission.json'),join(base,'i007.json'));
  assert.match(verify().stdout,/could not read existing i007.json/);
  rmSync(join(base,'i007.json'));

  writeFileSync(gateFile,JSON.stringify({kind:'add',path:slot,item_id:itemId,file:'other.json'}));
  assert.match(verify().stdout,/gate add requires submission.json/);
  for (const gate of [{kind:'weird',path:slot,item_id:itemId},{kind:'remove',item_id:itemId},{kind:'remove',path:slot}]) {
    writeFileSync(gateFile,JSON.stringify(gate));
    assert.equal(verify().status,1);
    assert.equal(finish().status,1);
  }
  rmSync(join(scratch,'submission.json'));
  writeFileSync(gateFile,JSON.stringify({kind:'remove',path:slot,item_id:itemId}));
  assert.match(verify().stdout,/^ACCEPTED: removal of islands\/i005.json by the desk/m);
  assert.equal(finish().status,0);
});

test('local and direct entry points validate starter islands against base and refuse oversized data', async t => {
  const scratch = mkdtempSync(join(root,'.qa-entry-'));
  t.after(() => rmSync(scratch,{recursive:true,force:true}));
  for (const id of ['i001','i002','i003']) {
    const r = run('tools/desk-check/local.mjs',[`islands/${id}.json`]);
    assert.equal(r.status,0,r.stdout+r.stderr);
    assert.match(r.stdout,new RegExp(`^ACCEPTED: ${id} \\(.+ dock\\)$`,'m'));
  }
  const extra = join(scratch,'i034.json');
  writeFileSync(extra,JSON.stringify({...read('islands/i001.json'),id:'i034'}));
  assert.match(run(checker,[extra]).stdout,/invalid island id/);
  writeFileSync(extra,Buffer.alloc(32769,32));
  assert.match(run(checker,[extra,'--id','i004']).stdout,/too large to verify/);
  const link = join(scratch,'i004.json');
  symlinkSync(extra,link);
  assert.equal(run(checker,[link]).status,1);
});

test('registry lists validated data and attributes the latest addition and Desk builders', async () => {
  const { buildIslandsIndex, parseLog, authorFrom } = await import('../tools/registry/build-islands-index.mjs');
  const desk = '363262555+loopfunder-desk[bot]@users.noreply.github.com';
  const only = read('islands/i001.json');
  const log = `${desk}\0desk\0first\n\nBuilder: ~Rowan\n\x1e\n22+alice@users.noreply.github.com\0Alice\0older\n\x1e`;
  assert.equal(authorFrom(parseLog(log)),'~rowan');
  assert.equal(authorFrom({email:'11+alice@users.noreply.github.com',message:'Builder: ~Rowan'}),'alice');
  const { index, skipped } = buildIslandsIndex([
    {file:'i001.json',bytes:Buffer.from(JSON.stringify(only)),...parseLog(log)},
    {file:'i002.json',bytes:Buffer.from('{}')},
  ]);
  assert.equal(index.islands.length,1);
  assert.equal(index.islands[0].file,'islands/i001.json');
  assert.equal(index.islands[0].author,'~rowan');
  assert.equal(index.islands[0].height,14);
  assert.equal(skipped[0].file,'i002.json');
});
