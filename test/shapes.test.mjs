import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from '../vendor/three/three.module.js';
import { cornerRadius, edgeSegments, fitToSize, footprint, insetTriangle, roundBox } from '../src/shapes.js';

const extent = array => {
  const box = new THREE.Box3().setFromArray(array);
  return box.getSize(new THREE.Vector3()).toArray().map(v => Math.round(v*1e6)/1e6);
};

test('rounded boxes keep the exact size of the piece and ease only the edges', () => {
  for (const [size, kind] of [[[4,3,5],'part'], [[14,2,10],'land'], [[.5,1,.5],'part']]) {
    const seg = 3, n = edgeSegments(seg);
    const geometry = new THREE.BoxGeometry(...size, n, n, n);
    const { position, normal } = geometry.attributes;
    const r = cornerRadius(size, kind);
    roundBox(position.array, normal.array, size, r, seg);
    assert.deepEqual(extent(position.array), size);
    assert.ok(r > 0 && r <= Math.min(...size)/2);
    // The exact corner is cut: no vertex sits on all three outer faces at once.
    for (let i = 0; i < position.count; i++) {
      const outer = [0,1,2].filter(a => Math.abs(Math.abs(position.array[i*3+a]) - size[a]/2) < 1e-6).length;
      assert.ok(outer < 3, 'corner vertex left square');
      assert.ok(Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < 1e-6);
    }
  }
});

test('the bevelled roof keeps the exact base, apex height and depth of the piece', () => {
  const { points, bevel, inradius } = insetTriangle(6, 2.5, .14);
  assert.ok(bevel > 0 && bevel < inradius);
  // Each inset edge is parallel to the original and exactly one bevel inside it.
  const original = [[-3,-1.25],[3,-1.25],[0,1.25]];
  for (let i = 0; i < 3; i++) {
    const [ax, ay] = original[i], [bx, by] = original[(i+1)%3];
    const length = Math.hypot(bx-ax, by-ay);
    const distance = ([px, py]) => Math.abs((bx-ax)*(ay-py) - (ax-px)*(by-ay)) / length;
    assert.ok(Math.abs(distance(points[i]) - bevel) < 1e-9);
    assert.ok(Math.abs(distance(points[(i+1)%3]) - bevel) < 1e-9);
  }
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const depth = 4 - 2*bevel;
  const prism = new THREE.ExtrudeGeometry(shape, {depth, bevelEnabled:true, bevelThickness:bevel, bevelSize:bevel, bevelSegments:2, curveSegments:1});
  fitToSize(prism.attributes.position.array, [6, 2.5, 4]);
  assert.deepEqual(extent(prism.attributes.position.array), [6, 2.5, 4]);
});

test('occlusion pads follow each shape footprint from the piece data', () => {
  assert.deepEqual(footprint({shape:'box', size:[4,3,5]}), [4,5]);
  assert.deepEqual(footprint({shape:'prism', size:[4,1.5,5]}), [4,5]);
  assert.deepEqual(footprint({shape:'cylinder', size:[1.2,1.6,9]}), [3.2,3.2]);
  assert.deepEqual(footprint({shape:'cone', size:[1.5,4]}), [3,3]);
  assert.deepEqual(footprint({shape:'sphere', size:[.8]}), [1.6,1.6]);
});
