// Which impact material a bullet hit (no THREE / DOM). Colliders carry a compact `surface` tag
// (src/world.js, src/map_*.js, src/prefabs*.js); SURFACE_MATERIAL maps every tag to one of the impact
// recipes in IMPACT (src/config_gunfeel.js). A collider may also say `material` directly (e.g. 'glass').
import { SURFACE_MATERIAL, IMPACT } from './config_gunfeel.js';

export function materialOf(surface, solid) {
  const m = solid && solid.material;
  if (m && IMPACT[m]) return m;
  if (IMPACT[surface]) return surface;
  return SURFACE_MATERIAL[surface] || 'concrete';
}

// This finish can differ from the structural material used by cover and footstep rules.
export function impactFinish(surface, solid, ny = 0) {
  if (surface === 'flesh' || surface === 'water' || surface === 'glass') return surface;
  const finish = (!ny && solid?.wallFinish) || solid?.impactFinish || solid?.cover;
  return SURFACE_MATERIAL[finish] || materialOf(surface, solid);
}

// May a bullet-hole decal stay on this collider? Not on things that move or can be destroyed
// (flagged dynamic / noDecal / breakable by whoever builds them) and not on materials without holes.
export function decalAllowed(material, solid) {
  if (!IMPACT[material] || !IMPACT[material].decal) return false;
  return !(solid && (solid.dynamic || solid.noDecal || solid.breakable));
}

// The solid a surface point belongs to: the box containing the point pushed `depth` m inside along -n.
export function solidUnder(solids, x, y, z, nx, ny, nz, depth = 0.01) {
  const px = x - nx * depth, py = y - ny * depth, pz = z - nz * depth;
  for (let i = 0; i < solids.length; i++) {
    const c = solids[i];
    if (px >= c.minX && px <= c.maxX && py >= c.minY && py <= c.maxY && pz >= c.minZ && pz <= c.maxZ) return c;
  }
  return null;
}

// Keep a decal of radius r centred at (u, v) inside the face [u0, u1] x [v0, v1] so it does not hang
// over an edge into the air. Returns the clamped coordinate (one axis at a time).
export function clampToFace(u, r, u0, u1) {
  if (u1 - u0 <= 2 * r) return (u0 + u1) / 2;
  return Math.min(u1 - r, Math.max(u0 + r, u));
}
