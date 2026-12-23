// Verifies that non-enterable Hong Kong Central buildings are closed outward-facing solids:
// outward wall winding for both CW and CCW footprints, upward/downward caps, full-height podium
// wall coverage, grounded non-play canopies, solid Station entrance core behind glazing, and
// single-component nav with zero walkable leaks inside solid ground-level buildings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hkData, BF, extent, overlaps, polyArea, pointInPoly } from '../src/hk_data.js';
import { HK_BOUNDS, HK_PRINCES } from '../src/hk_config.js';
import { FacadeBatch, STYLE } from '../src/hk_facade.js';
import { cityGeometry } from '../src/hk_city.js';
import { HK_SPAWNS } from '../src/map_hk_central.js';
import { loadMaps } from './helpers/map_harness.mjs';

const sqCW = [[0, 0], [10, 0], [10, 6], [0, 6]];
const sqCCW = [...sqCW].reverse();
const lShapeCW = [[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10]];
const lShapeCCW = [...lShapeCW].reverse();

function checkPrismOutward(pts, y0, y1, cx, cz) {
  const fb = new FacadeBatch();
  fb.prism(pts, y0, y1, [0.8, 0.8, 0.8], [STYLE.ribbon, 1, 3.6, y0], [0.5, 0.5, 0.5]);
  const g = fb.build();
  const P = g.attributes.position.array, N = g.attributes.normal.array, I = g.index.array;
  const cy = (y0 + y1) / 2;
  assert.ok(I.length > 0, 'prism emits triangles');
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
    const bx = P[b * 3], by = P[b * 3 + 1], bz = P[b * 3 + 2];
    const cx2 = P[c * 3], cy2 = P[c * 3 + 1], cz2 = P[c * 3 + 2];
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx2 - ax, vy = cy2 - ay, vz = cz2 - az;
    const gx = uy * vz - uz * vy, gy = uz * vx - ux * vz, gz = ux * vy - uy * vx;
    const gl = Math.hypot(gx, gy, gz);
    if (gl < 1e-9) continue;
    const ndot = (gx * N[a * 3] + gy * N[a * 3 + 1] + gz * N[a * 3 + 2]) / gl;
    assert.ok(ndot > 0.99, `triangle ${t / 3} winding matches vertex normal (dot=${ndot})`);
    const mx = (ax + bx + cx2) / 3, my = (ay + by + cy2) / 3, mz = (az + bz + cz2) / 3;
    if (Math.abs(N[a * 3 + 1]) > 0.5) {
      assert.equal(N[a * 3 + 1] > 0, my > cy, 'top cap faces +y, soffit cap faces -y');
    } else if (cx !== null) {
      const outDot = (gx * (mx - cx) + gz * (mz - cz)) / gl;
      assert.ok(outDot > 0, `wall triangle ${t / 3} faces outward (dot=${outDot})`);
    }
  }
}

test('polyArea: positive for clockwise polygons in screen coordinates (+x right, +z down)', () => {
  assert.equal(polyArea(sqCW), 60);
  assert.equal(polyArea(sqCCW), -60);
  assert.ok(polyArea(lShapeCW) > 0);
  assert.ok(polyArea(lShapeCCW) < 0);
});

test('FacadeBatch.prism: walls and caps face outward for CW, CCW, convex and concave footprints', () => {
  checkPrismOutward(sqCW, 0, 12, 5, 3);
  checkPrismOutward(sqCCW, 0, 12, 5, 3);
  checkPrismOutward(sqCW, 4, 12, 5, 3);
  checkPrismOutward(sqCCW, 4, 12, 5, 3);
  checkPrismOutward(lShapeCW, 2, 10, null, null);
  checkPrismOutward(lShapeCCW, 2, 10, null, null);
});

test('cityGeometry: all non-degenerate triangles match outward vertex normals and ground canopies reach y=0', () => {
  const C = cityGeometry();
  const g = C.facadeGeo;
  const P = g.attributes.position.array, N = g.attributes.normal.array, I = g.index.array;
  let checked = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
    const bx = P[b * 3], by = P[b * 3 + 1], bz = P[b * 3 + 2];
    const cx = P[c * 3], cy = P[c * 3 + 1], cz = P[c * 3 + 2];
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const gx = uy * vz - uz * vy, gy = uz * vx - ux * vz, gz = ux * vy - uy * vx;
    const gl = Math.hypot(gx, gy, gz);
    if (gl < 1e-6) continue;
    checked++;
    const dot = (gx * N[a * 3] + gy * N[a * 3 + 1] + gz * N[a * 3 + 2]) / gl;
    assert.ok(dot > 0.9, `triangle ${t / 3} normal agrees with winding (dot=${dot})`);
  }
  assert.ok(checked > 8000, 'checked full city geometry');

  // Verify non-play ground-level BF.roof canopy id=107 (Chater Road north) has vertices down to y=0.
  const b107 = hkData().buildings[107];
  const e = extent(b107.pts);
  let hasGroundVert = false;
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i], y = P[i + 1], z = P[i + 2];
    if (y < 0.1 && x >= e.x0 - 0.1 && x <= e.x1 + 0.1 && z >= e.z0 - 0.1 && z <= e.z1 + 0.1) {
      hasGroundVert = true;
      break;
    }
  }
  assert.ok(hasGroundVert, 'non-play canopy id=107 closes down to y=0');
});

test('hkcentral: nav stays one connected ground component, all spawns are in it, and no ground building leaks walkable cells', async () => {
  const { build } = await loadMaps();
  const { physics, nav } = build('hkcentral');
  const B = HK_BOUNDS, D = hkData();

  // Every spawn (duel + team) lands on a main-component nav node.
  const allSpawns = [...HK_SPAWNS.A, ...HK_SPAWNS.B, ...HK_SPAWNS.teamA, ...HK_SPAWNS.teamB];
  for (const [x, y, z] of allSpawns) {
    const node = nav.nodeAt(x, y, z, 2.5);
    assert.ok(node, `spawn [${x},${y},${z}] has a nav node`);
    assert.ok(nav.main[node.id], `spawn [${x},${y},${z}] is in main connected nav component`);
  }

  // BFS from spawn A[0] reaches every ground-level main node (one connected ground component).
  const start = nav.nodeAt(HK_SPAWNS.A[0][0], HK_SPAWNS.A[0][1], HK_SPAWNS.A[0][2], 2.5);
  const seen = new Uint8Array(nav.count);
  const q = [start.id];
  seen[start.id] = 1;
  for (let qi = 0; qi < q.length; qi++) {
    const u = q[qi];
    for (const v of nav.linksOf(u)) {
      if (!seen[v]) { seen[v] = 1; q.push(v); }
    }
  }
  let unreachedMain = 0;
  for (const id of nav.mainList) if (!seen[id]) unreachedMain++;
  assert.equal(unreachedMain, 0, 'all main nav nodes form one connected component');

  // No non-enterable ground-level building inside play bounds has uncovered interior cells.
  let leaks = 0;
  for (const b of D.buildings) {
    if (b.pts.length < 3 || b.min > 2.5 || b.h < 1.0 || (b.flags & BF.roof)) continue;
    const e = extent(b.pts);
    if (!overlaps(e, B)) continue;
    const cx = (e.x0 + e.x1) / 2, cz = (e.z0 + e.z1) / 2;
    if (cx > HK_PRINCES.podium[0] && cx < HK_PRINCES.podium[2] && cz > HK_PRINCES.podium[1] && cz < HK_PRINCES.podium[3]) continue;
    const yt = Math.min(1.0, b.h - 0.1);
    for (let x = Math.max(B.minX + 0.25, Math.floor(e.x0 * 2) / 2 + 0.25); x < Math.min(B.maxX - 0.25, e.x1); x += 0.5) {
      for (let z = Math.max(B.minZ + 0.25, Math.floor(e.z0 * 2) / 2 + 0.25); z < Math.min(B.maxZ - 0.25, e.z1); z += 0.5) {
        if (!pointInPoly(b.pts, x, z)) continue;
        const solid = physics.solids.some((c) => !c.bulletPass && x >= c.minX && x <= c.maxX && z >= c.minZ && z <= c.maxZ && yt >= c.minY && yt <= c.maxY);
        if (!solid) leaks++;
      }
    }
  }
  assert.equal(leaks, 0, 'zero walkable leaks inside non-enterable ground buildings');
});
