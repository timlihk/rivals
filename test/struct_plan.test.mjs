// What can be destroyed and how (src/struct_plan.js): breachable walls, collapsible blocks, hole planning,
// the colliders that stay and the wire form.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Physics } from '../src/physics.js';
import { STRUCT as S, STRUCT_FIELDS } from '../src/config_struct.js';
import { findWalls, findBlocks, planHole, wallBoxes, blockLayout, sides, holeRec, stageRec, decodeRecs, burstReq, decodeBurst } from '../src/struct_plan.js';

const box = (minX, minY, minZ, maxX, maxY, maxZ, o = {}) => ({ minX, minY, minZ, maxX, maxY, maxZ, bulletPass: false, surface: 'concrete', ...o });
const BOUNDS = { minX: -30, maxX: 30, minZ: -30, maxZ: 30 };
// ground; a 10 m plaster wall thin in x; a wall against a solid mass; a metal wall; a boundary wall; a parapet;
// a free-standing block; a block carrying a crate; a row of three low barriers; a low one against a tall mass
const world = () => [
  box(-40, -1, -40, 40, 0, 40),
  box(-0.15, 0, -5, 0.15, 3, 5, { impactFinish: 'plaster' }),          // 1 breachable
  box(10, 0, -5, 10.3, 3, 5), box(10.3, 0, -5, 16, 3, 5),               // 2 wall on a solid mass, 3 the mass
  box(-10, 0, 8, -2, 3, 8.2, { surface: 'metal' }),                     // 4 metal
  box(-29.9, 0, -20, -29.6, 3, 20),                                     // 5 at the map edge
  box(-8, 0, -12, -2, 1.1, -11.7, { impactFinish: 'brick' }),           // 6 parapet
  box(18, 0, 12, 22, 2.6, 15),                                          // 7 block
  box(18, 0, 20, 22, 2.6, 23), box(19, 2.6, 21, 20, 3.4, 22),           // 8 block with 9 a crate on it
  box(-20, 0, -20, -18.4, 0.8, -19.2), box(-18.4, 0, -20, -16.8, 0.8, -19.2), box(-16.8, 0, -20, -15.2, 0.8, -19.2), // 10-12 barriers
  box(-20, 0, 0, -18, 1, 1), box(-18, 0, 0, -14, 3, 4, { surface: 'metal' }), // 13 a low block against 14 a container
];

test('findWalls keeps thin masonry with open ground on both sides', () => {
  const s = world(), ph = new Physics(s), walls = findWalls(s, ph, null, BOUNDS);
  assert.deepEqual(walls.map((w) => w.id), [1, 6]);
  const w = walls[0];
  assert.equal(w.ax, 0); assert.equal(w.L, 10); assert.equal(w.H, 3); assert.equal(w.cls, 'render'); assert.equal(w.lo, -5);
  assert.equal(walls[1].ax, 2); assert.equal(walls[1].cls, 'brick');
  assert.equal(sides(w, 5, 1, ph, null, BOUNDS), 0, 'floor at y 0 on both sides');
});

test('planHole: a doorway on the floor near a low burst, a port higher up, slivers swallowed', () => {
  const s = world(), ph = new Physics(s), [w] = findWalls(s, ph, null, BOUNDS);
  const [lw, lh] = S.hole.large, [sw, sh] = S.hole.small;
  for (const [large, hw, hh] of [[true, lw, lh], [false, sw, sh]]) {
    const r = planHole(w, { x: 0.2, y: 1, z: 0 }, large, 0);
    assert.ok(Math.abs(r[1] - r[0] - hw * 100) <= 1 && Math.abs((r[0] + r[1]) / 2 - 500) <= 1, JSON.stringify(r));
    assert.equal(r[2], 0); assert.equal(r[3], Math.round(hh * 100));
  }
  // high on the wall: centred on the burst, and the strip left under the top goes too
  const high = planHole(w, { x: 0.2, y: 2.4, z: 1 }, false, 0);
  assert.ok(high[2] > 100 && high[3] === 300, JSON.stringify(high));
  // near the end: no sliver of wall is left beside the hole
  const end = planHole(w, { x: 0.2, y: 1, z: -4.9 }, true, 0);
  assert.equal(end[0], 0); assert.equal(end[1], Math.round(lw * 100));
  // open air only on both sides (no shared floor): a hole round the burst
  const air = planHole(w, { x: 0.2, y: 1.5, z: 0 }, false, undefined);
  assert.ok(air[2] > 0 && air[3] < 300);
});

test('wallBoxes: the colliders of a wall with holes fill exactly what is left and carry its tags', () => {
  const s = world(), ph = new Physics(s), [w] = findWalls(s, ph, null, BOUNDS);
  const hole = planHole(w, { x: 0.2, y: 1, z: 0 }, true, 0), boxes = wallBoxes(w, [hole]);
  assert.equal(boxes.length, 3);
  const vol = (b) => (b.maxX - b.minX) * (b.maxY - b.minY) * (b.maxZ - b.minZ);
  const want = 0.3 * (10 * 3 - S.hole.large[0] * S.hole.large[1]);
  assert.ok(Math.abs(boxes.reduce((a, b) => a + vol(b), 0) - want) < 1e-6);
  for (const b of boxes) { assert.equal(b.impactFinish, 'plaster'); assert.equal(b.structOf, w.c); assert.equal(b.minX, -0.15); assert.equal(b.maxX, 0.15); }
  // the opening is free for a standing body; the jambs are not
  const after = new Physics([s[0], ...boxes]);
  assert.ok(after.boxFree(0, 0.05, 0, 0.34, 1.8));
  assert.ok(!after.boxFree(0, 0.05, 2, 0.34, 1.8));
  assert.ok(after.los(-3, 1.5, 0, 3, 1.5, 0) && !after.los(-3, 1.5, 2.5, 3, 1.5, 2.5));
  assert.ok(!new Physics(s).los(-3, 1.5, 0, 3, 1.5, 0));
});

test('findBlocks takes free-standing blocks with nothing on them', () => {
  const s = world(), ph = new Physics(s), blocks = findBlocks(s, ph, null, BOUNDS);
  // (9 stands on a block, not on a floor; 13 leans on something tall)
  assert.deepEqual(blocks.map((b) => b.id), [7, 10, 11, 12]);
  assert.equal(blocks[0].margin, 2, 'nothing within 2 m: the widest margin');
  assert.ok(blocks.slice(1).every((b) => b.margin === S.block.lowMargin[0]), 'a barrier in a row takes none of its neighbours\' surface');
  // a low block breaks down like a tall one: its colliders stay inside it and end as rubble to step over
  for (const b of blocks.slice(1)) for (const stage of [1, 2]) {
    const lay = blockLayout(b, stage), c = b.c;
    for (const q of lay.boxes) assert.ok(q.minX >= c.minX - 1e-9 && q.maxX <= c.maxX + 1e-9 && q.minZ >= c.minZ - 1e-9 && q.maxZ <= c.maxZ + 1e-9 && q.maxX > q.minX && q.maxZ > q.minZ && q.maxY <= c.maxY + 1e-9);
    if (stage === 2) assert.ok(lay.top <= 0.42 + 1e-9);
  }
});

test('blockLayout: stubs stay inside the block, stage 2 is low with ways in, and it never changes', () => {
  const s = world(), ph = new Physics(s), [b] = findBlocks(s, ph, null, BOUNDS), c = b.c;
  const one = blockLayout(b, 1), two = blockLayout(b, 2);
  assert.equal(JSON.stringify(blockLayout(b, 2)), JSON.stringify(two));
  for (const lay of [one, two]) for (const q of lay.boxes) {
    assert.ok(q.minX >= c.minX - 1e-9 && q.maxX <= c.maxX + 1e-9 && q.minZ >= c.minZ - 1e-9 && q.maxZ <= c.maxZ + 1e-9 && q.minY === c.minY && q.maxY <= c.maxY + 1e-9);
    assert.equal(q.structOf, c);
  }
  assert.ok(Math.min(...one.cols.map((q) => q.h)) >= S.block.stub[0][0] * b.H - 0.05);
  assert.ok(Math.max(...two.cols.map((q) => q.h)) <= S.block.stubMax[1] + 1e-9);
  assert.ok(two.fill <= 0.42, 'the rubble is low enough to step onto');
  assert.ok(one.top <= b.H && two.top < one.top);
  // the column footprints tile the ring round the inner area without overlapping
  const ar = (q) => (q.maxX - q.minX) * (q.maxZ - q.minZ);
  const ring = (c.maxX - c.minX) * (c.maxZ - c.minZ) - ar(two.inner);
  assert.ok(Math.abs(two.cols.reduce((a, q) => a + ar(q.face), 0) - ring) < 1e-6);
});

test('records and burst requests survive the wire and malformed ones are refused', () => {
  const recs = [...holeRec(12, [100, 250, 0, 205], 0x1234, true), ...stageRec(7, 2, 0)];
  assert.equal(recs.length, 2 * STRUCT_FIELDS);
  const back = decodeRecs(recs);
  assert.deepEqual(back[0], [0, 12, 100, 250, 0, 205, 0x1234 | 0x8000]);
  assert.deepEqual(back[1], [1, 7, 2, 0, 0, 0, 0]);
  assert.equal(decodeRecs(recs.slice(1)), null);
  assert.equal(decodeRecs([0, 1, 300, 250, 0, 205, 1]), null, 'u1 <= u0');
  assert.equal(decodeRecs([1, 1, 3, 0, 0, 0, 1]), null, 'no stage 3');
  assert.equal(decodeRecs([2, 1, 1, 0, 0, 0, 1]), null, 'unknown kind');
  assert.equal(decodeRecs(new Array(STRUCT_FIELDS * 100).fill(0)), null, 'too many');
  const q = decodeBurst(burstReq({ x: 1.234, y: 2, z: -3.5 }, 'gl'));
  assert.deepEqual(q, { pos: { x: 1.23, y: 2, z: -3.5 }, weapon: 'gl' });
  assert.equal(decodeBurst([1, 2, 3]), null);
  assert.equal(decodeBurst([1, 2, 3, 99]), null);
});

test('holeRects: what collides follows the drawn outline of a hole', async () => {
  const { holeRects } = await import('../src/struct_plan.js');
  const { holeShape, inRing } = await import('../src/struct_math.js');
  const L = 8, H = 3.2, dist = (ring, u, v) => Math.min(...ring.map((a, i) => { const b = ring[(i + 1) % ring.length], du = b[0] - a[0], dv = b[1] - a[1], t = Math.max(0, Math.min(1, ((u - a[0]) * du + (v - a[1]) * dv) / (du * du + dv * dv || 1))); return Math.hypot(u - a[0] - du * t, v - a[1] - dv * t); }));
  for (const [rect, flat, seed] of [[[300, 450, 0, 205], true, 11], [[250, 355, 90, 220], false, 77], [[0, 150, 0, 205], true, 5]]) {
    const ring = holeShape(rect.map((v) => v / 100), L, H, seed, S.jag, flat, S.teeth.masonry).ring, rects = holeRects(rect, ring);
    assert.deepEqual(rects[0], rect); assert.deepEqual(holeRects(rect, ring), rects);
    assert.ok(rects.length > 3 && rects.length <= 24 && rects.every((r) => r.every(Number.isInteger) && r[1] > r[0] && r[3] > r[2]), `${rects.length} rows`);
    const open = (u, v) => rects.some((r) => u * 100 > r[0] && u * 100 < r[1] && v * 100 > r[2] && v * 100 < r[3]);
    let worst = 0;
    for (let u = 0.02; u < L; u += 0.04) for (let v = 0.02; v < H; v += 0.04) if (open(u, v) !== inRing(ring, u, v)) worst = Math.max(worst, dist(ring, u, v));
    assert.ok(worst <= 0.16, `the opening and the outline differ by ${worst.toFixed(2)} m at most`);
  }
  assert.equal(holeRects([100, 144, 100, 140], [[0.9, 0.9], [1.5, 0.9], [1.5, 1.5], [0.9, 1.5]]).length, 1, 'a loophole keeps its plain opening');
});
