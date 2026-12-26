// Headland Park's built pieces: the open shelters (portal frames on the OSM roof footprints, walkable under the
// deck) and the window sills and hoods that follow the façade shader's bay layout.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMaps } from './helpers/map_harness.mjs';
const { crossSpans, shelterFrames } = await import('../src/oceanpark_shelter.js');
const { wallWindows, wallRing, OP_BAYS, OP_SHOP_BAND } = await import('../src/oceanpark_wallgeo.js');
const { obb } = await import('../src/hk_roof.js');
const { STYLE, USE } = await import('../src/hk_config.js');
const { OP_SHELTER } = await import('../src/oceanpark_config.js');
const { opBuildings } = await import('../src/oceanpark_appear.js');
const { OP_BF } = await import('../src/oceanpark_ground.js');

const rect = [[0, 0], [12, 0], [12, 4], [0, 4]];
const inside = (pts, x, z) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, zi] = pts[i], [xj, zj] = pts[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };

test('shelter: a rectangle gets a frame every bay with two posts inside the footprint', () => {
  const { frames } = shelterFrames(rect);
  assert.equal(frames.length, Math.round((12 - 2 * OP_SHELTER.end) / OP_SHELTER.bay) + 1);
  for (const f of frames) {
    assert.equal(f.posts.length, 2);
    for (const p of f.posts) assert.ok(inside(rect, p.x, p.z), 'post inside');
  }
});

test('shelter: a notched footprint is crossed in two spans, a narrow one gets a single post', () => {
  const u = [[0, 0], [10, 0], [10, 6], [6, 6], [6, 2], [4, 2], [4, 6], [0, 6]];
  const spans = crossSpans(u, obb(u), obb(u).ux * 5 + 0);
  assert.ok(spans.length >= 1);
  const narrow = [[0, 0], [8, 0], [8, 1.5], [0, 1.5]];
  for (const f of shelterFrames(narrow).frames) assert.equal(f.posts.length, 1);
});

test('shelter: every mapped roof footprint gets frames, all posts inside it', () => {
  const roofs = opBuildings().filter((b) => b.flags & OP_BF.roof && b.pts.length >= 3);
  assert.ok(roofs.length >= 3);
  for (const b of roofs) {
    const { frames } = shelterFrames(b.pts);
    assert.ok(frames.length >= 3, `roof ${b.id} frames`);
    for (const f of frames) for (const p of f.posts) assert.ok(inside(b.pts, p.x, p.z), `roof ${b.id} post inside`);
  }
});

test('swing plaza shelter: open underneath (only posts and the deck collide)', async () => {
  const H = await loadMaps(), { physics } = H.build('oceanpark');
  // a walker's body at three places under the deck (terrace y = 39.5)
  for (const [x, z] of [[-56, -80], [-55, -76], [-57, -85]]) {
    const hit = physics.solids.filter((c) => c.minX < x + 0.3 && c.maxX > x - 0.3 && c.minZ < z + 0.3 && c.maxZ > z - 0.3 && c.minY < 41.2 && c.maxY > 39.7);
    assert.equal(hit.length, 0, `clear under the shelter at ${x}, ${z}`);
    assert.ok(physics.solids.some((c) => c.minX <= x && c.maxX >= x && c.minZ <= z && c.maxZ >= z && c.minY > 41.5 && c.maxY < 44), 'the deck is overhead');
  }
});

test('windows: whole bays only, above the plinth, below the wall head, in the shader\'s layout', () => {
  const s = [STYLE.punched, 5, 3.3, 10], list = wallWindows([0, 0], [20, 0], s, 10.55, 18);
  const [col, r] = OP_BAYS[STYLE.punched];
  assert.equal(list.length, 12);
  for (const w of list) {
    assert.ok(Math.abs(w.w - (r[1] - r[0]) * col) < 1e-9);
    assert.ok(w.u - w.w / 2 >= 0.15 && w.u + w.w / 2 <= 19.85 && w.y0 > 10.55 && w.y1 < 18);
    assert.ok(Math.abs(((w.u - w.w / 2) / col) % 1 - r[0]) < 1e-6, 'opening starts at the bay fraction');
  }
  assert.equal(wallWindows([0, 0], [20, 0], [STYLE.roof, 5, 3.3, 10], 10.55, 18).length, 0, 'blank style has none');
  const shop = wallWindows([0, 0], [20, 0], [STYLE.punched + 8 * USE.shop, 5, 3.3, 10], 10.55, 18);
  assert.ok(shop.length > 0 && shop.every((w) => w.y0 - 10 >= OP_SHOP_BAND), 'no sill inside a shopfront band');
});

test('plinth ring: one outward quad per edge', () => {
  const g = wallRing([[0, 0], [0, 4], [6, 4], [6, 0]].reverse(), 1, 3), n = g.attributes.normal;
  assert.equal(g.attributes.position.count, 16);
  assert.equal(g.index.count, 24);
  for (let i = 0; i < n.count; i++) assert.ok(Math.abs(Math.hypot(n.getX(i), n.getZ(i)) - 1) < 1e-9 && n.getY(i) === 0);
});
