import test from 'node:test';
import assert from 'node:assert/strict';

test('walkers can cross the south dock onto the elevated shore, while sea and solid scenery stop movement', async () => {
  const {walkHeight} = await import('../src/walk-ground.js').catch(()=>({}));
  assert.equal(typeof walkHeight,'function','Missing walkable terrain sampler');
  const island={dock:'south',land:[{position:[0,6],size:[8,3,8]}],primitives:[{shape:'box',size:[2,3,2],position:[0,3,5]}]};
  assert.equal(walkHeight(island,0,14),2);
  assert.equal(walkHeight(island,0,9),3);
  assert.equal(walkHeight(island,0,5),null);
  assert.equal(walkHeight(island,9,14),null);
});
