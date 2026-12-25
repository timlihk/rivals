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

test('GEO-peak (round 7): slope registration plates sit flat on long wall runs at eye height', async () => {
  const { slopePlates } = await import('../src/peak_geo_walls.js');
  const { PEAK_SIGNS } = await import('../src/peak_config.js');
  assert.ok(PEAK_SIGNS.some(([key]) => key === 'slope') && PEAK_SIGNS.length <= 32, 'the plate has a cell in the 32-cell sign atlas');
  const plates = slopePlates();
  assert.ok(plates.length >= 4 && plates.length <= 12, `plate count ${plates.length}`);
  for (const [x, y, z, n] of plates) {
    const face = RETAIN_FACES.find((f) => Math.abs(f.z - z) < 0.05 && f.n === n);
    assert.ok(face, 'a plate belongs to a wall face');
    assert.ok(Math.abs(z - face.z) <= 0.03, 'and stands no more than 3 cm proud of it');
    assert.ok(y - face.y0 > 1.2 && y - face.y0 < 1.9 && y + G.plateW / 4 < face.y1, 'at eye height, under the cope');
    assert.ok(face.runs.some(([x0, x1]) => x - G.plateW / 2 > x0 && x + G.plateW / 2 < x1 && x1 - x0 >= G.plateMinRun), 'inside a long run');
  }
});

test('GEO-peak (round 7): scanned boulders lie outside the play area and add no collider', async () => {
  const { boulderSpots, bouldersLoaded, toeBoulder } = await import('../src/peak_boulders.js');
  const all = boulderSpots(false), lite = boulderSpots(true);
  assert.ok(all.length >= 12 && all.length <= 40, `boulder count ${all.length}`);
  assert.ok(lite.length < all.length && lite.length >= all.length / 2 - 1, 'the lite tiers place about half');
  for (const [x, z, s] of all) {
    assert.ok(x < -105 || x > 105 || z < -61.5, `boulder in play at ${x}, ${z}`);
    assert.ok(!(Math.abs(x) < 18 && z > -75), 'none in front of the lookout deck');
    assert.ok(s >= G.boulderSize[0] && s <= G.boulderSize[0] + G.boulderSize[1]);
  }
  // without the pack nothing is placed and the caller keeps its own block
  assert.equal(bouldersLoaded(() => false), false);
  assert.equal(toeBoulder({ add() { throw new Error('placed'); } }, 0, 0, 0, 0.3, 1), false);
});

test('peak crown (round 7): the crescent under the top deck stays above heads below and under the rail above', async () => {
  const { CROWN: C, crownGeometry, crownUnderY, crownTopY } = await import('../src/peak_crown.js');
  const { PEAK_LEVELS: L } = await import('../src/peak_config.js');
  const g = crownGeometry(), p = g.attributes.position.array;
  assert.ok(g.index.count / 3 < 400, 'a light shell');
  assert.deepEqual(Object.keys(g.attributes).sort(), ['normal', 'position', 'uv'], 'merges with the builder\'s boxes');
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < p.length; i += 3) { assert.ok(Number.isFinite(p[i] + p[i + 1] + p[i + 2])); lo = Math.min(lo, p[i + 1]); hi = Math.max(hi, p[i + 1]); }
  assert.ok(lo >= L.roofY + 2.1, `belly ${lo} clears a standing player on the roof deck`);
  assert.ok(hi <= L.topDeckY + 0.9, `tips ${hi} stay below the top of the deck's balustrade`);
  assert.ok(crownUnderY(C.x0) > crownUnderY((C.x0 + C.x1) / 2) + 1.5, 'the ends turn up');
  for (const x of [-46, -37, -28]) assert.ok(crownTopY(x) <= L.topDeckY, 'inside the deck it never rises through the floor');
});

test('GEO-peak (round 7): the catch fence stands on the toe wall behind the boundary and collides with nothing', async () => {
  const { catchFence, catchPosts } = await import('../src/peak_catch_fence.js');
  const { toeBays, TOE } = await import('../src/peak_geo_ground.js');
  const posts = catchPosts(0, 11.75);
  assert.equal(posts[0], 0); assert.equal(posts.at(-1), 11.75);
  for (let i = 1; i < posts.length; i++) assert.ok(Math.abs(posts[i] - posts[i - 1] - G.catchPost) < 0.4, 'even post spacing');
  const steel = { userData: {}, clone() { return { userData: {} }; } }, boxes = [], P = { galv: steel, catchMesh: {} };
  const b = { box: (m, x, y, z, w, h, d, o) => boxes.push({ z, d, y, h, o }), add() {}, collider() { throw new Error('collider'); } };
  catchFence(b, P, toeBays(), TOE.z + TOE.t / 2, true);
  assert.ok(boxes.length > toeBays().length * 3);
  for (const k of boxes) { assert.equal(k.o.collide, false); assert.ok(k.z - k.d / 2 > 74.2, 'behind the boundary'); assert.ok(k.y - k.h / 2 >= 1.6, 'on the cope'); }
});
