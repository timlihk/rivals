// GEO-town: the wall-foot finder (src/town_geo_foot.js), the leaf-card sink (src/town_geo_ground.js) and the rule
// that the detail pass adds no collider to Old Town.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMaps } from './helpers/map_harness.mjs';
import { wallFoot, blockers, openGround } from '../src/town_geo_foot.js';
import { cardSink } from '../src/town_geo_ground.js';
import { GEO_FOOT } from '../src/config_town_geo.js';

const solid = (minX, minZ, maxX, maxZ, h = 2.5, o = {}) => ({ minX, minY: 0, minZ, maxX, maxY: h, maxZ, bulletPass: false, surface: 'stone', ...o });

test('town geo: a free-standing wall gets foot points on both long faces, just clear and facing out', () => {
  const { points, corners } = wallFoot([solid(-5, -0.3, 5, 0.3)]);
  const south = points.filter((p) => p.nz === -1), north = points.filter((p) => p.nz === 1);
  assert.ok(south.length >= 15 && north.length >= 15, `points ${south.length} / ${north.length}`);
  for (const p of south) assert.ok(Math.abs(p.z - (-0.3 - GEO_FOOT.out)) < 1e-9 && p.x > -5 && p.x < 5);
  assert.equal(points.filter((p) => p.nx !== 0).length, 0, 'the 0.6 m ends are too short for a foot');
  assert.equal(corners.length, 0);
});

test('town geo: no foot under a roof, inside another collider, on low or walkable pieces, or outside the bounds', () => {
  const wall = solid(-5, -0.3, 5, 0.3), roof = { ...solid(-5, 0.3, 0, 3), minY: 2.9, maxY: 3.2 };
  const kerb = solid(0, 0.3, 5, 0.6, 0.12), crate = solid(2, -1.2, 3, -0.3, 1, { surface: 'wood' });
  const far = solid(70, 0, 80, 1);
  const { points } = wallFoot([wall, roof, kerb, crate, far]);
  assert.ok(!points.some((p) => p.nz === 1 && p.x < 0), 'roofed side');
  assert.ok(!points.some((p) => p.nz === 1 && p.x > 0), 'kerb along the north foot');
  assert.ok(!points.some((p) => p.nz === -1 && p.x > 1.9 && p.x < 3.1), 'crate in the way');
  assert.ok(!points.some((p) => p.x > 60), 'outside the play area');
  assert.ok(!points.some((p) => Math.abs(p.z) > 0.31 && Math.abs(p.z) < 0.6 && p.nz === 0));
  const grid = blockers([wall, roof]);
  assert.equal(openGround(0, -2, grid), true);
  assert.equal(openGround(-2, 1, grid), false);
});

test('town geo: a wall that runs into another gives a corner on the open side', () => {
  const { corners } = wallFoot([solid(-5, -0.3, 5, 0.3), solid(5, -4, 5.6, 0.3)]);
  assert.ok(corners.some((c) => c.nz === -1 && c.x > 4 && c.x < 5 && c.z < -0.3), JSON.stringify(corners));
});

test('town geo: leaf cards carry the creeper batch attributes, two triangles each, normals up and unit length', () => {
  const S = cardSink();
  assert.equal(S.geometry(), null);
  S.card(1, 0, 2, 0.4, 0.6, 0.2, 0.1, [0.1, 0.2, 0.05]);
  S.card(1, 0, 2, 2.4, 0.05, 0.1, 0.08, [0.3, 0.2, 0.1]);
  const g = S.geometry();
  assert.deepEqual(Object.keys(g.attributes).sort(), ['color', 'normal', 'position', 'uv']);
  assert.equal(g.attributes.color.itemSize, 3);
  assert.equal(g.index.count, 12);
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) {
    assert.ok(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) < 1e-6);
    assert.ok(n.getY(i) > 0.7);
  }
});

test('town geo: Old Town keeps its colliders (the detail pass adds none) and the foot detail stays low (the wall piers apart)', async () => {
  const { build } = await loadMaps();
  const { wb } = build('town');
  const { townGeoFinish } = await import('../src/town_geo.js');
  const { townMaterials } = await import('../src/town_surface.js');
  const n = wb.colliders.length, before = wb.batches.size;
  const M = townMaterials(new Proxy({}, { get: () => null }));
  M.vine = M.paint(0.1, 0.2, 0.05);
  const added = [], add = wb.add.bind(wb);
  wb.add = (mat, geo) => { if (mat !== M.stone) added.push(geo); return add(mat, geo); };
  const r = townGeoFinish(wb, M);
  assert.equal(wb.colliders.length, n);
  assert.ok(r.tufts > 200 && r.drifts > 20, JSON.stringify(r));
  assert.ok(before > 0);
  for (const g of added) { g.computeBoundingBox(); assert.ok(g.boundingBox.max.y < 0.8, `piece top ${g.boundingBox.max.y}`); }
});
