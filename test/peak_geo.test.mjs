// GEO-peak: the geometric detail of The Peak is drawn only. It adds no collider (the divider island and the walk
// piers keep exactly the boxes they had), wall dressing stays within a few centimetres of its wall face, litter
// lies outside the play area, and the lite tiers get fewer pieces.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { dressGeo } from '../src/peak_geo.js';
import { weepPoints, RETAIN_FACES } from '../src/peak_geo_walls.js';
import { dividerIsland, ISLAND } from '../src/peak_geo_road.js';
import { walkPier, PIER } from '../src/peak_geo_walk.js';
import { branchSpots, branchRods } from '../src/peak_geo_litter.js';
import { PEAK_GEO as G } from '../src/config_peak_geo.js';

function mockBuilder() {
  const pieces = [], colliders = [];
  const b = {
    add(mat, geo) { geo.computeBoundingBox(); pieces.push({ mat, box: geo.boundingBox.clone() }); return geo; },
    box(mat, x, y, z, w, h, d, o = {}) {
      const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); b.add(mat, g);
      if (o.collide !== false) colliders.push({ minX: x - w / 2, maxX: x + w / 2, minY: y - h / 2, maxY: y + h / 2, minZ: z - d / 2, maxZ: z + d / 2 });
      return g;
    },
    collider(minX, minY, minZ, maxX, maxY, maxZ, o = {}) { const c = { minX, minY, minZ, maxX, maxY, maxZ, ...o }; colliders.push(c); return c; },
  };
  return { b, pieces, colliders };
}
const P = new Proxy({}, { get: (t, k) => (t[k] ||= Object.assign(new THREE.MeshStandardMaterial(), { name: String(k) })) });
const flora = { n: 0, add() { this.n++; } };

function withTier(level, fn) {
  const prev = globalThis.__game;
  globalThis.__game = level ? { qualityLevel: level } : undefined;
  try { return fn(); } finally { globalThis.__game = prev; }
}

test('peak geo: the detail pass adds no collider on any tier', () => {
  for (const tier of [null, 'high', 'ultra', 'tablet', 'low']) {
    const m = mockBuilder();
    withTier(tier, () => dressGeo(m.b, P, flora));
    assert.equal(m.colliders.length, 0, tier || 'default');
    assert.ok(m.pieces.length > 50, 'pieces drawn on ' + tier);
  }
});

test('peak geo: lite tiers get fewer pieces than the rich ones', () => {
  const rich = mockBuilder(), lite = mockBuilder();
  withTier('high', () => dressGeo(rich.b, P, flora));
  withTier('tablet', () => dressGeo(lite.b, P, flora));
  assert.ok(lite.pieces.length < rich.pieces.length * 0.7, `${lite.pieces.length} vs ${rich.pieces.length}`);
});

test('peak geo: divider island and walk piers keep their old collider boxes', () => {
  const m = mockBuilder();
  dividerIsland(m.b, P);
  assert.deepEqual(m.colliders.map(({ minX, minY, minZ, maxX, maxY, maxZ }) => [minX, minY, minZ, maxX, maxY, maxZ]), [[-4.5, 0, 64.8, 4.5, 2.15, 68.8]]);
  assert.deepEqual(ISLAND, { x0: -4.5, x1: 4.5, z0: 64.8, z1: 68.8, y: 0, h: 2.15 });
  const w = mockBuilder();
  walkPier(w.b, P, -40, 16);
  assert.deepEqual(w.colliders.map(({ minX, minY, minZ, maxX, maxY, maxZ }) => [minX, minY, minZ, maxX, maxY, maxZ]), [[-40.55, 16, -58.8, -39.45, 18.15, -57.3]]);
  // the drawn pier stays within 6 cm of its collider
  for (const p of w.pieces) {
    assert.ok(p.box.min.x >= -40.55 - 0.06 && p.box.max.x <= -39.45 + 0.06, 'x');
    assert.ok(p.box.min.z >= PIER.z0 - 0.06 && p.box.max.z <= PIER.z1 + 0.06, 'z');
    assert.ok(p.box.max.y <= 16 + PIER.h + 1e-6, 'top');
  }
});

test('peak geo: weep pipes sit inside their wall run, about one per step', () => {
  for (const face of RETAIN_FACES) for (const [x0, x1] of face.runs) {
    const pts = weepPoints(x0, x1, face.z);
    for (const x of pts) assert.ok(x >= x0 + 0.6 - 1e-9 && x <= x1 - 0.6 + 1e-9);
    assert.ok(Math.abs(pts.length - (x1 - x0 - 1.5) / G.weepStep) <= 1.5, `${pts.length} on ${x1 - x0} m`);
  }
});

test('peak geo: wall dressing stands at most 15 cm off the wall faces', () => {
  const m = mockBuilder();
  withTier('high', () => dressGeo(m.b, P, flora));
  for (const face of RETAIN_FACES) {
    const onFace = m.pieces.filter((p) => p.box.min.y >= face.y0 + 0.3 && p.box.max.y <= face.y1 + 0.2
      && Math.abs((p.box.min.z + p.box.max.z) / 2 - face.z) < 0.6 && face.runs.some(([a, c]) => p.box.min.x >= a - 1 && p.box.max.x <= c + 1));
    assert.ok(onFace.length > 10, 'pieces on the face at z ' + face.z);
    for (const p of onFace) {
      const out = face.n > 0 ? p.box.max.z - face.z : face.z - p.box.min.z;
      assert.ok(out <= 0.15, `piece ${out.toFixed(3)} m off the face at z ${face.z}`);
    }
  }
});

test('peak geo: fallen branches lie outside the play area and out of the tram gorge', () => {
  const spots = branchSpots(G.branches);
  assert.equal(spots.length, G.branches);
  for (const [x, z] of spots) {
    const north = z < (Math.abs(x) < 18 ? -72 : -60), flank = Math.abs(x) > 104.5;
    assert.ok(north || flank, `branch at ${x.toFixed(1)}, ${z.toFixed(1)}`);
    assert.ok(!(x > 46 && x < 64 && z < -54), 'not in the gorge');
  }
  const rods = branchRods(0, 0, 0.3, 2, 0.05, 7, () => 1);
  assert.ok(rods.length >= 3 && rods.length <= 4);
  for (const r of rods) assert.ok(r[1] >= 1 && r[4] >= 1, 'on the ground');
});
