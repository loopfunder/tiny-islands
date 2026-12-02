import assert from 'node:assert/strict';
import test from 'node:test';
import { LiveAtlas, claimUrl } from '../src/atlas-live.js';
import { replaySteps } from '../src/atlas-replay.js';
import { berthBrief } from '../tools/registry/atlas-berths.mjs';
const installed={id:'i001',title:'First island',author:'~one'};
const source={item_id:'i007',title:'Oyster Reach',points:10,spec:{dockSide:'east',minLandCells:84,minBeaconHeight:5},brief:'An issued survey',acceptance:'Build the dock.'};
test('berths project issued facts without assigning tiers or time to earlier commissions',()=>{
  const b=berthBrief(source);
  assert.equal(b.id,'i007'); assert.equal(b.dock,'east'); assert.equal(b.tier,undefined); assert.equal(b.minutes,undefined);
  assert.equal(claimUrl(b.id),'https://loopfunder.com/help-build/tiny-islands?claim=i007');
  const enriched=berthBrief({...source,detail:{tier:'standard',effort:{minutes:20}}});
  assert.equal(enriched.minutes,20); assert.equal(enriched.tier,'standard');
});
test('an island appears from published geometry; claims, release and removal follow the desk',()=>{
  const w=new LiveAtlas(); w.publish({islands:[installed]});
  const read=(state,events=[],cursor='1')=>w.activity({cursor,live:state?[{item_id:'i007',state,handle:'~sailor'}]:[],events});
  for(const state of ['claimed','submitted','checked','agreeing']) { read(state);assert.equal(w.marker('i007').state,state); }
  read(null);assert.equal(w.marker('i007'),undefined);
  read(null,[{kind:'accepted',seq:1,item_id:'i007',handle:'~sailor'}],'2');
  assert.equal(w.islands().length,1);
  const p={id:'i007',author:'~sailor',title:'Oyster Reach'}; w.publish({islands:[installed,p]});
  assert.deepEqual(w.islands(),[installed,p]);
  read(null,[{kind:'removed',seq:2,item_id:'i007'}],'3');assert.deepEqual(w.islands(),[installed]);
});
test('replay leaves removed islands out; a refill arrives as a normal placement',()=>{
  const p=replaySteps([installed],[{id:'i001'},{id:'i007'}],[{item_id:'i007',accepted_at:'2025-01-01',removed_at:'2025-01-02'}]);
  assert.equal(p.frame(0).count,0);
  assert.equal(p.steps.some(s=>s.id==='i007'),false);
  for(let n=0;n<=p.steps.length;n++) assert.deepEqual(p.frame(n).outlines,[]);
  assert.deepEqual(p.frame(p.steps.length).islands,[installed]);
  const refill={id:'i004',author:'~second',title:'New harbour'};
  const r=replaySteps([installed,refill],[{id:'i001'},{id:'i004'}],[
    {item_id:'i004',accepted_at:'2025-01-01',removed_at:'2025-01-02',handle:'~first'},
    {item_id:'i004',accepted_at:'2025-01-03',removed_at:null,handle:'~second'}]);
  assert.deepEqual(r.steps.map(s=>[s.id,s.row.handle]),[['i001',undefined],['i004','~second']]);
  assert.equal(r.steps.some(s=>s.remove),false);
  assert.deepEqual(r.frame(1).islands,[installed]);assert.deepEqual(r.frame(2).islands,[installed,refill]);
});

test('a removed island never reappears from a stale Pages read',()=>{
  const old={id:'i004',author:'~first',title:'First harbour'};
  const fresh={id:'i004',author:'~second',title:'New harbour'};
  const w=new LiveAtlas();w.publish({islands:[old]});
  w.activity({cursor:'1',live:[],events:[{seq:1,kind:'removed',item_id:'i004',handle:'~first'}]});
  w.publish({islands:[old]});
  assert.deepEqual(w.islands(),[]);
  w.activity({cursor:'2',live:[],events:[{seq:2,kind:'accepted',item_id:'i004',handle:'~second'}]});
  assert.deepEqual(w.islands(),[]);
  w.publish({islands:[fresh]});assert.deepEqual(w.islands(),[fresh]);
});
