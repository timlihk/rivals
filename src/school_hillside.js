// What stands on the hill behind Hillside School and beyond it (far builder: drawn only, no shadows): hipped
// roofs and balconies on the hill houses, the platform each house stands on with its retaining wall, the
// retaining wall along the uphill side of the hill road, and three ranks of ridges fading into the haze.
import * as THREE from 'three';
import { SC_BACK } from './school_config.js';

const boxGeo = (x0, y0, z0, x1, y1, z1) => new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);

// Hipped roof over the rectangle at height y: eaves o m out, ridge rh m up along the longer side.
function hipRoof(x0, x1, z0, z1, y, rh, o = 0.6) {
  const a0 = x0 - o, a1 = x1 + o, c0 = z0 - o, c1 = z1 + o, alongX = a1 - a0 > c1 - c0, in_ = Math.min(a1 - a0, c1 - c0) / 2;
  const r0 = alongX ? [a0 + in_, y + rh, (c0 + c1) / 2] : [(a0 + a1) / 2, y + rh, c0 + in_], r1 = alongX ? [a1 - in_, y + rh, (c0 + c1) / 2] : [(a0 + a1) / 2, y + rh, c1 - in_];
  const A = [a0, y, c0], B = [a1, y, c0], C = [a1, y, c1], D = [a0, y, c1];
  const tris = alongX ? [A, r0, r1, A, r1, B, C, r1, r0, C, r0, D, D, r0, A, B, r1, C] : [B, r0, r1, B, r1, C, D, r1, r0, D, r0, A, A, r0, B, C, r1, D];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
  g.computeVertexNormals();
  return g;
}

export function hillHouses(far, P, heightAt) {
  SC_BACK.houses.forEach(([x, z, w, d, n], i) => {
    const foot = (cx, cz, cw, cd) => Math.min(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => heightAt(cx + (u * cw) / 2, cz + (v * cd) / 2))) - 1;
    const y0 = foot(x, z, w, d), top = y0 + 1 + n * 3.1, bx = x + w * 0.2, bz = z - d * 0.3;
    far.add(P.hillRoof, hipRoof(x - w / 2, x + w / 2, z - d / 2, z + d / 2, top, 2.0 + 0.3 * (i % 3)));
    far.add(P.hillRoof, hipRoof(bx - w * 0.3, bx + w * 0.3, bz - d * 0.3, bz + d * 0.3, top + 3.1, 1.7));
    // balconies on the downhill (south) face: a slab and a solid upstand at each upper floor
    for (let k = 1; k < n; k++) for (const s of i % 2 ? [-1, 1] : [0]) {
      const cx = x + s * w * 0.25, hw = i % 2 ? w * 0.19 : w * 0.34, by = y0 + 1 + k * 3.1, f = z + d / 2;
      far.add(P.retain, boxGeo(cx - hw, by - 0.14, f, cx + hw, by, f + 1.3));
      far.add(P.retain, boxGeo(cx - hw, by, f + 1.2, cx + hw, by + 0.95, f + 1.3));
    }
    // the platform the house stands on, held by a wall on the downhill side with a parapet
    const low = Math.min(heightAt(x - w / 2 - 3, z + d / 2 + 5), heightAt(x + w / 2 + 3, z + d / 2 + 5)) - 1.5;
    far.add(P.retain, boxGeo(x - w / 2 - 3, low, z - d / 2 - 1, x + w / 2 + 3, y0 + 1.05, z + d / 2 + 5));
    far.add(P.retain, boxGeo(x - w / 2 - 3, y0 + 1.05, z + d / 2 + 4.75, x + w / 2 + 3, y0 + 2.1, z + d / 2 + 5));
  });
}

// Retaining wall on the uphill (north) side of the hill road, in bays that step with the ground.
export function roadWall(far, P, heightAt) {
  const [x0, x1, zf, hw] = SC_BACK.paths[0];
  for (let x = Math.max(x0, -216); x < Math.min(x1, 216); x += 6) {
    const z = zf(x + 3) - hw - 1.2, y = heightAt(x + 3, z + hw + 1.2), up = heightAt(x + 3, z - 4);
    if (up - y < 1.2) continue;
    far.add(P.retain, boxGeo(x, y - 1, z - 0.5, x + 6, y + Math.min(4.5, up - y + 0.6), z));
  }
}

// Far ridges: three ranks of hills behind the school's own, each paler and bluer than the one before.
export function hazeRidges(far, P, lin) {
  const pos = [], col = [], idx = [];
  [[-760, 205, [0.36, 0.43, 0.47], 1.1], [-1150, 300, [0.50, 0.57, 0.64], 2.3], [-1700, 420, [0.63, 0.69, 0.77], 4.1]].forEach(([z, h, c, ph]) => {
    const base = pos.length / 3, C = lin(c), n = 64;
    for (let i = 0; i <= n; i++) {
      const x = -3200 + (6400 * i) / n, u = x * 0.0011 + ph;
      const top = h * (0.62 + 0.2 * Math.sin(u * 1.7) + 0.12 * Math.sin(u * 4.3 + ph) + 0.06 * Math.sin(u * 9.1 + 2 * ph));
      const zz = z - 0.00006 * x * x + 60 * Math.sin(u * 2.3);
      pos.push(x, -20, zz + top * 1.6, x, top, zz); col.push(...C, ...C);
      if (i < n) { const a = base + i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  far.add(P.hill, g);
}
