// GEO-town: piers on Old Town's long stone walls (the depot walls behind each spawn, the yard walls). A plain
// 10-20 m ashlar wall reads as one box; real boundary walls are stiffened every few metres by a pier with a
// plinth. Each pier stands 0.11 m off the face (less than a body's half width, so a player hugging the wall never
// meets it and it is no cover), runs up under the coping, and rides in the ashlar batch. No colliders.
import { boxGeo, place } from './geo.js';
import { longWalls, blockers, openGround } from './town_geo_foot.js';
import { GEO_PIER, GEO_FOOT } from './config_town_geo.js';
import { pierAllowed } from './town_spawn_walls.js';

// Pier positions: { x, z, nx, nz, axis, h } on both long faces of each long wall, evenly spaced, on open ground.
export function pierSpots(colliders, P = GEO_PIER) {
  const grid = blockers(colliders, GEO_FOOT), out = [];
  for (const { c, axis, len } of longWalls(colliders, P)) {
    const n = Math.max(1, Math.round((len - 2 * P.end) / P.gap)), a0 = axis === 'x' ? c.minX : c.minZ, h = c.maxY - c.minY;
    for (let i = 0; i <= n; i++) {
      const a = a0 + P.end + ((len - 2 * P.end) * i) / n;
      for (const s of [-1, 1]) {
        const face = axis === 'x' ? (s < 0 ? c.minZ : c.maxZ) : (s < 0 ? c.minX : c.maxX);
        const nx = axis === 'x' ? 0 : s, nz = axis === 'x' ? s : 0;
        const x = axis === 'x' ? a : face, z = axis === 'x' ? face : a;
        if (openGround(x + nx * 0.3, z + nz * 0.3, grid) && pierAllowed(x, z)) out.push({ x, z, nx, nz, axis, h });
      }
    }
  }
  return out;
}

export function wallPiers(b, M, rich, P = GEO_PIER) {
  if (!rich) return 0;
  const spots = pierSpots(b.colliders, P);
  for (const p of spots) {
    const ry = p.axis === 'x' ? 0 : Math.PI / 2, k = P.out / 2;
    b.add(M.stone, place(boxGeo(P.w, p.h, P.out, 0.012), p.x + p.nx * k, p.h / 2, p.z + p.nz * k, ry));
    b.add(M.stone, place(boxGeo(P.w + 0.1, 0.42, P.out + 0.06, 0.015), p.x + p.nx * (k + 0.03), 0.21, p.z + p.nz * (k + 0.03), ry));
    b.add(M.stone, place(boxGeo(P.w + 0.06, 0.09, P.out + P.cap, 0.012), p.x + p.nx * (k + P.cap / 2), p.h - 0.17, p.z + p.nz * (k + P.cap / 2), ry));
  }
  return spots.length;
}
