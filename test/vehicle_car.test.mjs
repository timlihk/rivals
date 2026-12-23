// Assembled road vehicles (src/vehicle_car.js, vehicle_fascia.js, vehicle_look.js): every type stays in
// the car collision box and its triangle budgets at each detail level, fascia panels are well formed,
// looks are deterministic and shared by mirror twins, and the batch shows the right slots per pass.
import './helpers/map_harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
const { vehicleParts, shapeOf } = await import('../src/vehicle_car.js');
const { fasciaGrid } = await import('../src/vehicle_fascia.js');
const { CAR_TYPES } = await import('../src/vehicle_types.js');
const { pickVariant, pickPaint, paintFn, CLEAN, PAINTS } = await import('../src/vehicle_look.js');
const { SLOT_ON } = await import('../src/vehicle_batch.js');
const { decalUv, DECALS } = await import('../src/vehicle_decals.js');

const stats = (P) => {
  const bb = new THREE.Box3();
  let tris = 0;
  for (const list of Object.values(P)) if (Array.isArray(list)) for (const g of list) { tris += g.index.count / 3; g.computeBoundingBox(); bb.union(g.boundingBox); }
  return { tris, bb };
};
const BUDGET = { near: 19500, mid: 3600, far: 1500, shadow: 350 };
const WORN = { ...CLEAN, story: 'wreck', age: 1, rust: 0.9, dents: true, broken: ['side0L', 'rs'], crazed: ['ws'], primer: 'door' };

for (const [name, spec] of Object.entries(CAR_TYPES)) {
  test(`${name}: inside its box, on the ground, within budget at every level`, () => {
    const box = name === 'van' ? [2.42, 0.96, 1.93] : [2.2, 0.92, 1.46];
    for (const vr of [CLEAN, WORN]) for (const lod of ['near', 'mid', 'far', 'shadow']) {
      const { tris, bb } = stats(vehicleParts(spec, [0.5, 0.5, 0.5], vr, lod));
      assert.ok(tris <= BUDGET[lod], `${lod} ${tris} triangles`);
      assert.ok(bb.max.x <= box[0] + 1e-3 && bb.min.x >= -box[0] - 1e-3, `${lod} x ${bb.min.x}..${bb.max.x}`);
      assert.ok(bb.max.z <= box[1] + 1e-3 && bb.min.z >= -box[1] - 1e-3, `${lod} z ${bb.min.z}..${bb.max.z}`);
      assert.ok(bb.max.y <= box[2] + 1e-3 && bb.min.y > -0.01, `${lod} y ${bb.min.y}..${bb.max.y}`);
    }
  });
  test(`${name}: fascia panels are finite, face outward and close on the beltline`, () => {
    const sh = shapeOf(spec);
    for (const e of [0, 1]) for (const lod of ['near', 'mid', 'far']) {
      const g = fasciaGrid(sh, e, lod), S = g.P.length, C = g.P[0].length;
      for (let i = 0; i < S; i++) for (let j = 0; j < C; j++) {
        const p = g.P[i][j], n = g.N[i][j];
        assert.ok(p.every(Number.isFinite) && n.every(Number.isFinite));
        assert.ok(Math.abs(Math.hypot(...n) - 1) < 1e-6);
        assert.ok(n[0] * (p[0] - sh.wrapX[e]) + n[2] * p[2] > 0, 'normal points away from the centre line');
        if (i) assert.ok(p[1] > g.P[i - 1][j][1] - 1e-9, 'rows rise');
        if (j) assert.ok(p[2] > g.P[i][j - 1][2] - 0.02, 'columns run from -z to +z (the bumper may bulge past the wing)');
      }
      // top row: on the closing edge (a few mm proud)
      for (let j = 0; j < C; j++) { const p = g.P[S - 1][j], q = sh.edgeAt(p[0]); assert.ok(Math.abs(p[1] - q[1]) < 0.012, `edge height off by ${p[1] - q[1]}`); }
      assert.ok(g.anchors.plate, 'plate anchor');
      assert.ok(e ? g.anchors.tailR && g.anchors.tailL : g.anchors.headR && g.anchors.headL, 'lamp anchors');
    }
  });
}

test('looks: deterministic, mirror twins match, colours come from the showroom palette', () => {
  assert.deepEqual(pickVariant(-27, 7.5), pickVariant(27, -7.5));
  assert.deepEqual(pickVariant(12, 3), pickVariant(12, 3));
  const stories = new Set();
  for (let k = 0; k < 60; k++) stories.add(pickVariant(k * 3.7, k * 1.3).story);
  assert.equal(stories.size, 4);
  assert.ok(PAINTS.includes(pickPaint([0.55, 0.38, 0.1])));
  assert.deepEqual(pickPaint([0.9, 0.9, 0.9]).rgb, [0.7, 0.7, 0.68]);
});

test('paintFn: aux stays in range; dirt gathers low and behind wheels, dust and fade on top, rust low', () => {
  const spec = CAR_TYPES.hatch, f = paintFn(spec, [0.1, 0.22, 0.42], { ...WORN, dirt: 0.6, spray: 0.8, dust: 0.6 });
  const avg = (fn) => { let s = [0, 0, 0], n = 0; for (let x = -2; x <= 2; x += 0.11) for (let y = 0.2; y <= 1.4; y += 0.07) { const r = fn(x, y); if (!r) continue; r.a.forEach((v, k) => { assert.ok(v >= 0 && v <= 1); s[k] += v; }); n++; } return s.map((v) => v / n); };
  const low = avg((x, y) => (y < 0.45 ? f([x, y, 0.87], [0, 0, 1]) : null)), high = avg((x, y) => (y > 0.9 ? f([x, y, 0.8], [0, 0, 1]) : null));
  const roof = avg((x, y) => (y > 1.3 ? f([x, y, 0.2], [0, 1, 0]) : null));
  assert.ok(low[0] > high[0] * 2, 'road film low down');
  assert.ok(roof[0] > high[0], 'dust on top');
  assert.ok(low[2] > high[2] + 0.05, 'rust at the sills');
  assert.ok(roof[2] > 0.1 && roof[2] < 0.35, 'sun fade on the roof, no chipping');
  const clean = paintFn(spec, [0.1, 0.22, 0.42], CLEAN)([0, 0.9, 0.87], [0, 0, 1]);
  assert.ok(clean.a[0] < 0.1 && clean.a[2] === 0 && clean.a[1] > 0.5);
});

test('batch slots: near / far swap, shells cast the shadows, lite shows mid and casts from its hull', () => {
  assert.deepEqual(SLOT_ON.near, [0, 1, 0]); assert.deepEqual(SLOT_ON.far, [1, 0, 1]);
  assert.deepEqual(SLOT_ON.main, [1, 1, 0]); assert.deepEqual(SLOT_ON.shadow, [0, 0, 1]); assert.deepEqual(SLOT_ON.shell, [1, 0, 0]);
  for (let st = 0; st < 3; st++) {
    assert.equal(SLOT_ON.near[st] + SLOT_ON.far[st], 1, 'exactly one of near / far');
    assert.equal(SLOT_ON.near[st] + SLOT_ON.shell[st] + SLOT_ON.shadow[st], 1, 'kit cars: near, shell or the inset shadow copy');
    assert.equal(SLOT_ON.main[st] + SLOT_ON.shadow[st], 1, 'exactly one of mid / hull');
  }
});

test('decal atlas cells stay inside the atlas and do not overlap', () => {
  const names = Object.keys(DECALS);
  for (const n of names) { const [u0, v0, u1, v1] = decalUv(n); assert.ok(u0 >= 0 && v0 >= 0 && u1 <= 1 && v1 <= 1 && u1 > u0 && v1 > v0, n); }
  for (let a = 0; a < names.length; a++) for (let b = a + 1; b < names.length; b++) {
    const [ax, ay, aw, ah] = DECALS[names[a]], [bx, by, bw, bh] = DECALS[names[b]];
    assert.ok(ax + aw <= bx || bx + bw <= ax || ay + ah <= by || by + bh <= ay, `${names[a]} overlaps ${names[b]}`);
  }
});
