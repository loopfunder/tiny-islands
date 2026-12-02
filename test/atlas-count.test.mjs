import assert from 'node:assert/strict';
import test from 'node:test';
import { boardSummary, builtIslands, countLine, countParts } from '../src/atlas-count.js';

const island = id => ({id, title: id, author: '~builder'});
const founders = ['i001', 'i002', 'i003'].map(island);
const berths = new Set(Array.from({length: 30}, (_, n) => 'i' + String(n + 4).padStart(3, '0')));
const board = (merged, extra = []) => boardSummary({counters: {open: 99}, items: [...berths].map(id =>
  ({item_id: id, state: merged.includes(id) ? 'merged' : extra.includes(id) ? 'taken' : 'open'}))});

test('founding islands are published islands without a desk berth; the rest comes from the board', () => {
  const published = [...founders, island('i004'), island('i005'), island('i006')];
  const b = board(['i004', 'i005', 'i006']);
  assert.deepEqual(countParts(published, berths, b), {founding: 3, contributed: 3, built: 6, open: 27, tickets: 30});
  assert.equal(countLine(published, berths, b), '6 islands built: 3 founding, 3 by contributors · 27 open of 30 berths');
});

test('open and ticket numbers come from the board rows, never from a local total', () => {
  const b = board(['i004'], ['i010', 'i011']);
  assert.equal(countLine([...founders, island('i004')], berths, b), '4 islands built: 3 founding, 1 by contributors · 27 open of 30 berths');
});

test('without the desk the line states only what is published', () => {
  const published = [...founders, island('i004')];
  assert.equal(countLine(published, berths, null), '4 islands built: 3 founding, 1 by contributors');
  assert.equal(boardSummary({error: 'down'}), null);
  assert.equal(boardSummary(null), null);
});

test('a berth island shows built only when the board says merged', () => {
  const published = [...founders, island('i004'), island('i005')];
  const b = board(['i004']);
  assert.deepEqual(builtIslands(published, berths, b).map(i => i.id), ['i001', 'i002', 'i003', 'i004']);
  assert.equal(builtIslands(published, berths, null).length, 5);
  assert.equal(countLine(builtIslands(published, berths, b), berths, b), '4 islands built: 3 founding, 1 by contributors · 29 open of 30 berths');
});

test('the singular reads naturally', () => {
  assert.equal(countLine([island('i001')], berths, null), '1 island built: 1 founding, 0 by contributors');
});
