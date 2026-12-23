// Dressing of the stream in the drainage channel: river stones and silt bars in the low-flow trough, reeds
// and weeds rooted in the joints of the apron and banks, and a low weir with a fall. Drawn only: everything
// lies at or below the channel bed's collider or is a blade of grass, so nothing changes where a body can go.
import { Tris, sphere } from './namwai_backdrop.js';
import { floraOf } from './namwai_flora.js';
import { nwConc, nwWater } from './namwai_mats.js';
import { NW_PROPS as P } from './namwai_props_tune.js';

// b: WorldBuilder, M: materials, L: village layout, rnd: seeded random source.
export function dressStream(b, M, L, rnd) {
  const N = L.nullah, S = P.stream, g = L.ground, mid = (N.x0 + N.x1) / 2, sH = N.stream / 2, bH = N.bed / 2;
  const bedY = (z) => Math.max(0.14, (g.heightAt(N.x0, z) + g.heightAt(N.x1, z)) / 2 - N.depth);
  const nearBridge = (z, pad) => N.bridges.some((bz) => Math.abs(z - bz) < N.bridgeW / 2 + pad);
  const stone = new Tris(), F = floraOf(L), foam = new Tris(), ball = sphere(6, 4);
  for (let i = 0; i < S.stones; i++) {
    const z = N.z0 + 0.8 + rnd() * (N.z1 - N.z0 - 1.6), r = S.r[0] + rnd() * rnd() * (S.r[1] - S.r[0]);
    const x = mid + (rnd() - 0.5) * 2 * (sH - r * 0.6), y = bedY(z) - N.trough;
    stone.put(ball, r, r * (0.5 + rnd() * 0.3), r * (0.6 + rnd() * 0.35), rnd() * 6.28, x, y + r * 0.08, z);
  }
  // silt bars against the trough walls, where the flow is slack
  for (let i = 0; i < S.bars; i++) {
    const z = N.z0 + 1.5 + rnd() * (N.z1 - N.z0 - 3), e = rnd() < 0.5 ? -1 : 1, y = bedY(z) - N.trough;
    stone.put(ball, 0.3 + rnd() * 0.2, 0.1, 1.1 + rnd() * 1.4, 0, mid + e * (sH - 0.12), y + 0.02, z);
  }
  for (let i = 0; i < S.reeds; i++) {
    const z = N.z0 + 0.6 + rnd() * (N.z1 - N.z0 - 1.2), e = rnd() < 0.5 ? -1 : 1, edge = rnd() < 0.6;
    if (nearBridge(z, 0.2) || (e > 0 && N.stairZ && z > N.stairZ[0] - 0.5 && z < N.stairZ[1] + 0.5)) continue;
    const x = mid + e * (edge ? sH - 0.1 - rnd() * 0.15 : bH - rnd() * 0.25), y = bedY(z) - (edge ? N.trough : 0);
    if (!edge && i % 4 === 0) F.taro(x, y, z, 0.5 + rnd() * 0.3, rnd, 3); else F.grass(x, y, z, edge ? S.reedH : S.reedH * 0.5, 0.5 + rnd() * 0.3, rnd, 0.95, edge ? 1 : 3);
  }
  // stones that stand out of the water: the surface shader (src/namwai_surface.js, the stream) draws a foam
  // collar and a wake at exactly these places
  for (let k = 0; ; k++) {
    const z = N.z0 + 2.7 * k + 0.8 * Math.sin(k * 2.4), x = mid + 0.5 * Math.sin(k * 1.7);
    if (z > N.z1 - 1) break;
    if (z < N.z0 + 1) continue;
    const y = bedY(z) - N.trough, r = 0.2 + 0.05 * Math.sin(k * 5.1);
    stone.put(ball, r, r * 0.95, r * 1.1, k * 1.3, x, y + r * 0.55, z);
  }
  // the weir: a concrete sill across the trough; the water stands higher above it and falls over it
  const wz = N.weir, wy = bedY(wz) - N.trough, x0 = mid - sH + 0.06, x1 = mid + sH - 0.06, hi = wy + N.pool, lo = wy + N.run;
  const sill = new Tris();
  sill.box(mid, wz, N.stream, 0.22, wy, hi - 0.02);
  foam.quad([[x0, hi, wz + 0.11], [x1, hi, wz + 0.11], [x1, lo, wz - 0.2], [x0, lo, wz - 0.2]], [0, 0.6, -0.8]);
  b.add(nwConc(S.stone, 1.7), stone.geo());
  b.add(nwConc(S.sill, 1.6), sill.geo());
  const spill = nwWater(0.35, 0.6, wz, 2);
  spill.userData.waterDepth = 0.02; // film over the concrete sill
  b.add(spill, foam.geo());
}
