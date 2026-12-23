// insideAny (src/map_geo.js) answers exactly what testing every polygon would.
import test from 'node:test';
import assert from 'node:assert/strict';
import { insideAny, pointInPoly } from '../src/map_geo.js';

const POLYS = [
  [[0, 0], [10, 0], [10, 8], [5, 3], [0, 8]],      // concave
  [[20, -5], [26, 1], [20, 7], [14, 1]],           // diamond, its box overlaps nothing
  [[-9, -9], [-3, -9], [-3, -3], [-9, -3], [-9, -9]], // closed ring
];

test('insideAny matches pointInPoly over every polygon, edges and corners included', () => {
  const inside = insideAny(POLYS);
  let hits = 0;
  for (let x = -12; x <= 30; x += 0.25) for (let z = -12; z <= 12; z += 0.25) {
    const want = POLYS.some((p) => pointInPoly(p, x, z));
    assert.equal(inside(x, z), want, `at ${x}, ${z}`);
    if (want) hits++;
  }
  assert.ok(hits > 500);
});

test('insideAny of no polygons is false', () => { assert.equal(insideAny([])(0, 0), false); });
