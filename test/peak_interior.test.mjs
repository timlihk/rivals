// The Peak's interior furniture (src/peak_interior.js): the plan is drawn only (no collider), stays inside
// the triangle budget, and every piece stands where a body of radius 0.34 m cannot reach it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMaps } from './helpers/map_harness.mjs';

const { build } = await loadMaps();
const { furnish, counterFronts, interiorsOf, coveredByShelf } = await import('../src/peak_interior.js');
const { boxGeo } = await import('../src/geo.js');
const { wallXZ } = await import('../src/peak_arch.js');
const { PEAK_LEVELS, PEAK_STAIRS, PEAK_STAIR, PEAK_ZONES } = await import('../src/peak_config.js');

const BODY = 0.34, BUDGET = 6000, FLOOR_PIECES = new Set(['mat']), SERVICE = new Set(['duct', 'pipe']);
const { physics, wb } = build('peak');
const { faces, plan } = interiorsOf(wb);
const faceOf = (p) => faces[p.f];
const wallPieces = plan.filter((p) => !FLOOR_PIECES.has(p.kind) && !SERVICE.has(p.kind));

test('peak interiors: the furniture is drawn only and stays under the triangle budget', () => {
  const mat = () => ({ userData: {}, clone() { return this; } });
  const P = new Proxy({}, { get: () => mat() }), tally = { tris: 0, boxes: 0, colliders: 0 };
  const rec = {
    box: (m, x, y, z, w, h, d, o = {}) => { tally.boxes++; if (o.collide !== false) tally.colliders++; tally.tris += boxGeo(w, h, d, o.c || 0).index.count / 3; },
    add: (m, g) => { tally.tris += (g.index ? g.index.count : g.attributes.position.count) / 3; },
  };
  furnish(rec, P, plan);
  counterFronts(rec, P);
  assert.ok(plan.length > 40, 'the plan has pieces: ' + plan.length);
  assert.equal(tally.colliders, 0, 'no piece asks for a collider');
  assert.ok(tally.tris > 500 && tally.tris < BUDGET, 'triangles ' + tally.tris + ' under ' + BUDGET);
});

test('peak interiors: every wall piece stands on solid wall inside the band a body cannot reach', () => {
  assert.ok(wallPieces.length >= 30, 'wall pieces: ' + wallPieces.length);
  for (const p of wallPieces) {
    const { w } = faceOf(p), [x, z] = wallXZ(p.axis, p.at + p.n * 0.15, p.c), [wx, wz] = wallXZ(p.axis, w.at, p.c);
    assert.ok(p.dep > 0 && p.dep < BODY, p.kind + ' reaches ' + p.dep + ' m from the wall');
    assert.equal(physics.boxFree(wx, p.y + 1, wz, 0.05, 0.2), false, p.kind + ' at ' + p.c + ' stands in an opening');
    assert.equal(physics.boxFree(x, p.y + 0.3, z, BODY, 1.6), false, p.kind + ' at ' + p.c + ' is within reach of a body');
  }
});

test('peak interiors: nothing on a face overlaps a ticket machine, hose reel, drawn notice or another piece', () => {
  let covered = 0;
  faces.forEach((f, i) => {
    const mine = plan.filter((p) => faceOf(p) === f && p.kind !== 'mat' && p.kind !== 'dado');
    const tall = f.items.filter((it) => it.kind === 'ticket' || it.kind === 'reel').map((it) => [it.c - 0.37, it.c + 0.37]);
    const spans = [...mine.map((p) => [p.c - p.len / 2, p.c + p.len / 2]), ...tall].sort((a, b) => a[0] - b[0]);
    for (let k = 1; k < spans.length; k++) assert.ok(spans[k][0] >= spans[k - 1][1], f.w.axis + ' wall at ' + f.face + ': ' + spans[k - 1] + ' and ' + spans[k] + ' overlap');
    // the notices hang above the low pieces; only the tall shelving could hide one, and those are left out
    const notices = f.items.filter((it) => it.kind === 'poster' && !coveredByShelf(plan, i, it.c)).map((it) => [it.c - 0.44, it.c + 0.44]);
    covered += f.items.filter((it) => it.kind === 'poster' && coveredByShelf(plan, i, it.c)).length;
    for (const s of mine.filter((p) => p.kind === 'shelf')) {
      for (const n of notices) assert.ok(n[0] >= s.c + s.len / 2 || s.c - s.len / 2 >= n[1], 'a shelf at ' + s.c + ' hides a notice at ' + n);
    }
  });
  assert.ok(covered > 0, 'the shelving covers at least one notice, which is then left out');
});

test('peak interiors: every mat lies inside a doorway and clear of the tram track', () => {
  const mats = plan.filter((p) => p.kind === 'mat');
  assert.ok(mats.length >= 10, 'mats: ' + mats.length);
  for (const p of mats) {
    const { w } = faceOf(p);
    assert.ok(w.ops.some((op) => op.y === 0 && Math.abs(op.c - p.c) < 1e-6 && op.w >= p.len), 'mat at ' + p.c + ' inside a door');
    const [x, z] = wallXZ(p.axis, p.at + p.n * 0.68, p.c), hx = p.axis === 'x' ? p.len / 2 : 0.6;
    assert.ok(x < 46 || x > 64 || x + hx < PEAK_ZONES.tram.cx - 1.62 || x - hx > PEAK_ZONES.tram.cx + 1.62, 'mat at ' + x + ',' + z + ' clear of the track');
  }
});

test('peak interiors: the ducts and sprinkler mains hang above head height and clear of the stairwells', () => {
  const run = PEAK_STAIR.stepsPerLevel * PEAK_STAIR.tread;
  const stairs = PEAK_STAIRS.filter((s) => s.y0 >= PEAK_LEVELS.plazaY).map((s) => ({
    y0: s.y0, x0: s.x - s.w / 2, x1: s.x + s.w / 2, z0: s.dir === '-z' ? s.z - run : s.z, z1: s.dir === '+z' ? s.z + run : s.z,
  }));
  for (const p of plan.filter((q) => SERVICE.has(q.kind))) {
    const half = p.kind === 'duct' ? 0.3 : 0.05, lo = p.a0, hi = p.a1;
    assert.ok(p.y + 3 > 2.9, p.kind + ' underside at ' + (p.y + 3) + ' m above the floor');
    const run = p.axis === 'x' ? [lo - 0.2, hi + 0.2, p.at - half - 0.2, p.at + half + 0.2] : [p.at - half - 0.2, p.at + half + 0.2, lo - 0.2, hi + 0.2];
    for (const s of stairs.filter((q) => q.y0 === p.y)) {
      const hit = run[0] < s.x1 && run[1] > s.x0 && run[2] < s.z1 && run[3] > s.z0;
      assert.equal(hit, false, p.kind + ' at ' + p.at + ' on floor ' + p.y + ' crosses a stairwell');
    }
  }
});
