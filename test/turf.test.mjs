// Turf helper (src/turf.js): the mask of where turf is, how far inside, how trodden and how high; the tuft
// geometry and the wrapping grid of tuft places. Pure checks, no WebGL.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/map_harness.mjs';
const { turfMaskData, turfMaskAt, tuftGeometry, tuftPlaces, TURF, TURF_GLSL } = await import('../src/turf.js');

const bounds = { minX: 0, maxX: 20, minZ: 0, maxZ: 12 };
// a lawn 10 x 8 m at y = 3 inside a paved field
const lawn = (x, z) => (x >= 4 && x <= 14 && z >= 2 && z <= 10 ? 3 : null);

test('mask: inside distance grows from the edge, nothing outside the turf', () => {
  const m = turfMaskData({ bounds, turfAt: lawn });
  assert.equal(m.nx, 50); assert.equal(m.nz, 30);
  assert.ok(m.turf > 0 && m.turf < m.nx * m.nz);
  assert.equal(turfMaskAt(m, 1, 1).inside, 0);
  const edge = turfMaskAt(m, 4.2, 6).inside, mid = turfMaskAt(m, 9, 6).inside;
  assert.ok(edge < 0.25, `edge ${edge}`);
  assert.ok(Math.abs(mid - m.edge) < 1e-6, 'deep inside reads the full edge distance');
  assert.ok(turfMaskAt(m, 5, 6).inside > edge && turfMaskAt(m, 5, 6).inside < mid);
});

test('mask: height is kept to a centimetre and reaches just past the edge', () => {
  const m = turfMaskData({ bounds, turfAt: (x, z) => (lawn(x, z) === null ? null : 3 + x * 0.25) });
  assert.ok(Math.abs(turfMaskAt(m, 9, 6).y - (3 + 9 * 0.25)) < 0.06);
  assert.ok(Math.abs(turfMaskAt(m, 3.7, 6).y - (3 + 4.2 * 0.25)) < 0.12, 'one texel outside carries the lawn height');
});

test('mask: what stands on the turf wears a ring round its foot, a path wears a line', () => {
  const box = { minX: 8, maxX: 9, minZ: 5, maxZ: 6, minY: 3, maxY: 4 }, over = { minX: 11, maxX: 12, minZ: 5, maxZ: 6, minY: 5, maxY: 6 };
  const m = turfMaskData({ bounds, turfAt: lawn, solids: [box, over, { minX: 0, maxX: 20, minZ: 0, maxZ: 12, minY: -2, maxY: 3 }], paths: [[5, 8, 13, 8, 0.8]] });
  assert.equal(turfMaskAt(m, 8.5, 5.5).worn, 1, 'under the box');
  assert.ok(turfMaskAt(m, 9.2, 5.5).worn > 0.3, 'beside the box');
  assert.equal(turfMaskAt(m, 10.4, 3.2).worn, 0, 'open lawn');
  assert.equal(turfMaskAt(m, 11.5, 5.5).worn, 0, 'a canopy overhead does not wear the lawn; nor does the terrace under it');
  assert.ok(turfMaskAt(m, 9, 8).worn > 0.7, 'on the path');
  assert.equal(turfMaskAt(m, 9, 9.4).worn, 0, 'off the path');
});

test('tufts: one triangle a blade, roots on the ground, places fill the grid', () => {
  const g = tuftGeometry();
  assert.equal(g.attributes.position.count, TURF.blades * 3);
  for (let i = 0; i < g.attributes.position.count; i++) {
    const tip = g.attributes.uv.getY(i) > 0.5;
    assert.ok(tip ? g.attributes.position.getY(i) > 0.6 : g.attributes.position.getY(i) === 0);
  }
  const p = tuftPlaces(1000, 24);
  let minX = 99, maxX = -99;
  for (let k = 0; k < 1000; k++) { minX = Math.min(minX, p[k * 4]); maxX = Math.max(maxX, p[k * 4]); assert.ok(p[k * 4 + 1] >= 0 && p[k * 4 + 1] <= 24); }
  assert.ok(minX >= 0 && maxX <= 24 && maxX - minX > 22);
  assert.deepEqual([...tuftPlaces(50, 24)], [...tuftPlaces(50, 24)], 'the same places every time');
});

test('the shader helper names nothing of any map', () => {
  assert.ok(!/op[A-Z]|pk[a-z]|hk[A-Z]|nw[A-Z]/.test(TURF_GLSL));
  assert.ok(TURF_GLSL.includes('vec3 turfShade('));
});
