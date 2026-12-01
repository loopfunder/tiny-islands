import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('site trusts only canonical index paths and authors are rendered as text', async () => {
  const { registryEntries, authorLine } = await import('../src/geometry.js');
  const active = {id:'i001', file:'islands/i001.json', author:'~maker', title:'Harbour'};
  assert.deepEqual(registryEntries({islands:[active,active,{id:'i002',file:'https://example.test/i002.json'},{id:'i003',file:'islands/i001.json'}]}),[active]);
  assert.equal(authorLine('~maker'), 'Built by maker');
  assert.equal(authorLine('alice'), 'Built by @alice');
  assert.equal(authorLine('<img>'), 'Builder unlisted');
});

test('the ferry endpoints sit on touching outer dock faces and the sea is between the tiles', async () => {
  const { dock, ferryRoutes, islandCenter } = await import('../src/geometry.js');
  assert.deepEqual(dock('east'), {size:[6,1,4],position:[13,1,0],tip:[16,2,0]});
  assert.deepEqual(dock('north').tip, [0,2,-16]);
  const routes = ferryRoutes([{id:'i001',dock:'east'},{id:'i002',dock:'west'},{id:'i003',dock:'south'}]);
  assert.equal(routes.filter(r => r.connected).length, 1);
  assert.equal(routes.length, 2);
  const route = routes.find(r => r.connected);
  assert.equal(route.from[0], islandCenter('i001').x + 16);
  assert.equal(route.to[0], islandCenter('i002').x - 16);
  assert.equal(route.from[2], route.to[2]);
  assert.equal(ferryRoutes([{id:'i001',dock:'east'},{id:'i002',dock:'south'}]).filter(r => r.connected).length, 0);
});

test('static entry provides a keyboard path, text alternative and local assets', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="island-list"/);
  assert.match(html, /aria-describedby="world-description"/);
  for (const id of ['overview','rotate-left','rotate-right','zoom-in','zoom-out']) {
    assert.match(html, new RegExp(`<button[^>]*id="${id}"`));
  }
  assert.match(html, /href="https:\/\/loopfunder.com\/help-build\/tiny-islands"[^>]*>Add a piece with your own agent/);
  for (const [, attr] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    if (attr.includes('loopfunder.com/help-build/')) continue;
    assert.ok(attr.startsWith('./') || attr.startsWith('#'), attr);
  }
});
