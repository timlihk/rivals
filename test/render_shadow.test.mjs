import test from 'node:test';
import assert from 'node:assert/strict';
import { bucketTriangles } from '../src/render_shadow.js';

test('cross-cell and map-sized triangles go into exactly one spatial batch', () => {
  const pos = new Float32Array([0,0,0, 30,0,0, 0,0,10, -200,0,-200, 200,0,-200, 0,0,200]);
  const indices = new Uint16Array([5,4,3, 2,1,0]);
  const buckets = bucketTriangles(pos, indices, 24);
  assert.deepEqual(buckets.get('0,-3'), [5,4,3]);
  assert.deepEqual(buckets.get('0,0'), [2,1,0]);
});

test('buckets do not mix triangles from opposite corners', () => {
  const position = new Float32Array([
    0, 0, 0, 1, 0, 0, 0, 1, 0,
    100, 0, 100, 101, 0, 100, 100, 1, 100,
  ]);
  const buckets = bucketTriangles(position, null, 24);
  assert.equal(buckets.size, 2);
  const counts = [...buckets.values()].map((v) => v.length);
  assert.deepEqual(counts.sort(), [3, 3]);
});
