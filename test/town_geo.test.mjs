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

test('town geo: a playable house gets a drawn tiled roof over its parapet: both slopes, eaves past the walls, nothing solid', async () => {
  const { houseGeo } = await import('../src/town_geo.js');
  const { GEO_HOUSE_ROOF: R } = await import('../src/config_town_geo.js');
  const mat = (name) => ({ name }), M = { roof: mat('roof'), darkWood: mat('wood'), plaster: mat('plaster'), iron: mat('iron'), tileEdge: mat('edge'), dressed: mat('dressed'), paint: () => mat('paint'), surface: () => mat('surface') };
  const added = [], solid = [];
  const b = { add: (m, g) => { added.push([m, g]); return g; }, box: (...a) => { solid.push(a); } };
  houseGeo(b, M, { x0: -6, x1: 6, z0: -4, z1: 4, y: 6.4, par: 0.9, m: 1, stairSide: '-x', mat: M.plaster });
  const slopes = added.filter(([m, g]) => m === M.roof && g.attributes.position.count > 100); // the two pitched planes (the tile mouths are small)
  assert.equal(slopes.length, 2);
  let minY = Infinity, maxY = -Infinity, maxZ = -Infinity, maxX = -Infinity;
  for (const [, g] of slopes) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { minY = Math.min(minY, p.getY(i)); maxY = Math.max(maxY, p.getY(i)); maxZ = Math.max(maxZ, p.getZ(i)); maxX = Math.max(maxX, p.getX(i)); }
  }
  assert.ok(minY >= 6.4 + 0.9, 'the roof starts above the parapet: ' + minY);
  assert.ok(maxY <= 6.4 + 0.9 + R.lift + R.riseMax + 0.1 && maxY > minY + 1);
  assert.ok(Math.abs(maxZ - (4 + R.lip)) < 0.05 && Math.abs(maxX - (6 + R.lip)) < 0.05, 'eaves overhang the walls');
  assert.ok(solid.every((a) => a.at(-1)?.collide === false), 'no collider');
});

test('town geo: sandbag walls keep the shared collider; sacks stay inside it bar a small sag; sign posts keep theirs', async () => {
  const { townSandbags, sackGeo, TOWN_BAG } = await import('../src/town_sandbags.js');
  const g = sackGeo(0.56, 0.2, 0.6); g.computeBoundingBox();
  assert.ok(Math.abs(g.boundingBox.max.x - 0.28) < 1e-6 && Math.abs(g.boundingBox.max.z - 0.3) < 0.031 && g.boundingBox.max.y <= 0.1 + 1e-6);
  const cols = [], geos = [], mat = {};
  const b = { add: (m, geo) => geos.push(geo), collider: (...a) => cols.push(a) };
  townSandbags(b, { surface: () => mat }, 10, -4, 3.4, 'x');
  assert.deepEqual(cols, [[10 - 1.7, 0, -4 - TOWN_BAG.t / 2, 10 + 1.7, TOWN_BAG.h, -4 + TOWN_BAG.t / 2, { surface: 'sand' }]]);
  assert.ok(geos.length >= 35 && geos.length <= 45, 'bags ' + geos.length);
  for (const geo of geos) { geo.computeBoundingBox(); assert.ok(geo.boundingBox.min.y > -0.04 && geo.boundingBox.max.y < TOWN_BAG.h + 0.04 && Math.abs(geo.boundingBox.max.x - 10) < 1.8); }
  const { townSignPost, TOWN_SIGN } = await import('../src/town_signpost.js');
  assert.ok(TOWN_SIGN.w / TOWN_SIGN.h > 3 && TOWN_SIGN.w / TOWN_SIGN.h < 3.4, 'the plaque keeps the lettering cell shape (512 x 160)');
  assert.equal(typeof townSignPost, 'function');
});
