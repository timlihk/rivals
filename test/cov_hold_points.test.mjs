// Unit tests for src/hold_points.js: Hold placement validation, WeakMap caching, holdOffered and pointTriples.
import test from 'node:test';
import assert from 'node:assert/strict';
import { holdPlacement, holdOffered, pointTriples } from '../src/hold_points.js';

test('holdPlacement rejects missing map, physics or nav without throwing', () => {
  const r1 = holdPlacement(null, {}, { nodeAt: () => 0 });
  assert.equal(r1.ok, false);
  assert.equal(r1.reason, 'no-nav');

  const r2 = holdPlacement({}, null, { nodeAt: () => 0 });
  assert.equal(r2.ok, false);
  assert.equal(r2.reason, 'no-nav');

  const r3 = holdPlacement({}, {}, {});
  assert.equal(r3.ok, false);
  assert.equal(r3.reason, 'no-nav');

  assert.equal(holdOffered(null, null, null), false);
});

test('holdPlacement caches failed and throwing results per map object', () => {
  let calls = 0;
  const badMap = {
    bounds: { x: 40, z: 40 },
    spawnsA: [{ x: -30, y: 0, z: 0 }],
    spawnsB: [{ x: 30, y: 0, z: 0 }],
  };
  const physics = { solids: [] };
  const throwingNav = {
    nodeAt() { calls++; throw new Error('boom'); },
    path() { return null; },
  };

  const first = holdPlacement(badMap, physics, throwingNav);
  assert.equal(first.ok, false);
  assert.equal(first.reason, 'error');
  assert.equal(holdOffered(badMap, physics, throwingNav), false);

  // Second call returns cached result without calling nav again
  const callsAfterFirst = calls;
  const second = holdPlacement(badMap, physics, throwingNav);
  assert.equal(second, first);
  assert.equal(calls, callsAfterFirst);
});

test('holdPlacement returns ok=false when nav has no reachable nodes and caches per distinct map', () => {
  const emptyMap = {
    bounds: { x: 50, z: 50 },
    spawnsA: [{ x: -40, y: 0, z: 0 }],
    spawnsB: [{ x: 40, y: 0, z: 0 }],
  };
  const nav = { nodeAt: () => -1, path: () => null };
  const r = holdPlacement(emptyMap, { solids: [] }, nav);
  assert.equal(r.ok, false);
  assert.equal(holdOffered(emptyMap, { solids: [] }, nav), false);
  // Same map object hits cache
  assert.equal(holdPlacement(emptyMap, { solids: [] }, nav), r);
});

test('pointTriples converts point objects to [x, y, z] tuples immutably', () => {
  const pts = [
    { name: 'A', x: -10, y: 0.5, z: 4 },
    { name: 'B', x: 0, y: 1, z: 0 },
    { name: 'C', x: 10, y: 0.5, z: -4 },
  ];
  assert.deepEqual(pointTriples(pts), [
    [-10, 0.5, 4],
    [0, 1, 0],
    [10, 0.5, -4],
  ]);
  assert.deepEqual(pointTriples([]), []);
});
