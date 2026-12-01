import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {checkIsland,loadSpec} from '../tools/desk-check/island.mjs';
const island=JSON.parse(readFileSync(new URL('../islands/i004.json',import.meta.url)));
const recipe={version:1,seed:777,pieces:[['lamp','sphere','#eed580',0,0,0,50,60,50,0,0,0,'glow']],placements:[['lamp',-800,800,100,0,100]],views:[['Arrival',0,1500,-800,600,100],['House',0,700,100,300,0],['Point',0,500,-800,800,100]]};
const check=art=>checkIsland(JSON.stringify({...island,art}),{expectedId:island.id,spec:loadSpec(island.id)});
test('a complete bounded visual recipe passes the normal desk checker and is preserved',()=>{
 const r=check(recipe);assert.equal(r.ok,true,r.errors.join(' '));assert.deepEqual(JSON.parse(JSON.stringify(r.island.art)),recipe);
});
test('unknown model references, out-of-plot pieces, invalid cameras and excessive instancing fail',()=>{
 for(const edit of [r=>r.placements[0][0]='absent',r=>r.placements[0][1]=4400,r=>r.views[1][1]=2300,r=>r.pieces=Array(301).fill(r.pieces[0]),r=>r.views[0][2]=500]){const r=structuredClone(recipe);edit(r);assert.equal(check(r).ok,false);}
});
