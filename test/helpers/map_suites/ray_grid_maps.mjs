// The LOS spatial grid (src/physics.js _raySlabsGrid) must answer every boolean ray identically to the
// full ordered scan. Shared with test/maps.test.mjs so the four maps are built once.
import assert from 'node:assert/strict';
import { RAY } from '../../../src/physics.js';

const SENTINEL = {};
function losFullScan(ph, ax, ay, az, bx, by, bz) {
  const r = ph.ray;
  r[RAY.OX] = ax; r[RAY.OY] = ay; r[RAY.OZ] = az;
  r[RAY.TX] = bx; r[RAY.TY] = by; r[RAY.TZ] = bz;
  let dx = bx - ax, dy = by - ay, dz = bz - az;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (d < 1e-4) return true;
  dx /= d; dy /= d; dz /= d;
  r[RAY.DX] = dx; r[RAY.DY] = dy; r[RAY.DZ] = dz;
  r[RAY.MAX] = d - 0.02;
  ph._rayWant = false; ph._rayBullet = false; ph._raySkip = SENTINEL;
  return !ph._raySlabs();
}

export function registerRayGridMaps(test, { get }) {
  let seed = 0x5eed1234;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (const mapKey of ['pier', 'town', 'oceanpark', 'school']) {
    test(`ray grid: ${mapKey} boolean rays match the full scan`, () => {
      const { map, physics: ph } = get(mapKey);
      const { minX, maxX, minZ, maxZ } = map.bounds;
      let agrees = 0;
      for (let i = 0; i < 4000; i++) {
        const ax = minX + rand() * (maxX - minX), az = minZ + rand() * (maxZ - minZ);
        const bx = minX + rand() * (maxX - minX), bz = minZ + rand() * (maxZ - minZ);
        const ay = 0.1 + rand() * 3, by = 0.1 + rand() * 3;
        const grid = ph.los(ax, ay, az, bx, by, bz);
        const full = losFullScan(ph, ax, ay, az, bx, by, bz);
        assert.equal(grid, full, `${mapKey} ray ${i}: (${ax},${ay},${az}) -> (${bx},${by},${bz})`);
        agrees++;
      }
      assert.ok(agrees === 4000);
    });
  }
}
