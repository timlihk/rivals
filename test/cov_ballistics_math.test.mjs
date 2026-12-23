// The two axis-aligned early-outs in rayAabb (a ray parallel to Y or Z that misses the slab)
// and the face rule of solidAt. Both lines were uncovered.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rayAabb, solidAt } from '../src/ballistics_math.js';

const box = [0, 0, 0, 1, 1, 1];

test('a ray parallel to X misses when it is outside the Y slab', () => {
  assert.equal(rayAabb(0, 5, 0.5, 1, 0, 0, ...box), -1);
  assert.equal(rayAabb(0, -0.01, 0.5, 1, 0, 0, ...box), -1);
});

test('a ray parallel to X misses when it is outside the Z slab', () => {
  assert.equal(rayAabb(0, 0.5, 5, 1, 0, 0, ...box), -1);
  assert.equal(rayAabb(0, 0.5, -1e-9, 0, -1, 0, ...box), -1);
});

test('a ray that enters the box reports a non-negative distance, and a parallel ray inside the slab does not miss', () => {
  const t = rayAabb(-1, 0.5, 0.5, 1, 0, 0, ...box);
  assert.ok(t >= 0 && t <= 1);
  assert.ok(rayAabb(0.5, 0.5, -2, 0, 0, 1, ...box) >= 0);
});

test('a point on a face is outside the solid; a point in the open interior is inside', () => {
  const s = { minX: 0, maxX: 1, minY: 0, maxY: 1, minZ: 0, maxZ: 1, bulletPass: false };
  assert.equal(solidAt([s], 0, 0.5, 0.5), null);
  assert.equal(solidAt([s], 0.5, 0, 0.5), null);
  assert.equal(solidAt([s], 0.5, 0.5, 1), null);
  assert.equal(solidAt([s], 0.5, 0.5, 0.5), s);
  assert.equal(solidAt([{ ...s, bulletPass: true }], 0.5, 0.5, 0.5), null);
});
