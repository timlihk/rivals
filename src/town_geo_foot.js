// GEO-town: where Old Town's walls meet the open ground. Read from the colliders after the map is built, so every
// house, garden wall, depot wall and block gets its foot without a hand-kept list: points along each solid's faces,
// just clear of the face, on open ground (inside the play area, outside every collider, not under a floor or roof),
// and the concave corners where a face runs into another wall. Pure maths: no THREE.
import { GEO_FOOT, GEO_KERB, GEO_PIER } from './config_town_geo.js';

const FACES = [
  // [axis along, fixed side, outward normal x, z]
  ['x', 'minZ', 0, -1], ['x', 'maxZ', 0, 1], ['z', 'minX', -1, 0], ['z', 'maxX', 1, 0],
];

const standing = (c, F) => !c.bulletPass && Math.abs(c.minY) <= F.foot && c.maxY - c.minY >= F.minH && F.surfaces.includes(c.surface);
const inside = (c, x, z) => x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ;

// Colliders that block a point at the foot (anything from the ground up to knee height except the ground slab)
// and those that roof it over, binned on a grid of `cell` m squares.
const CELL = 4;
const key = (i, j) => i * 4096 + j;
export function blockers(colliders, F = GEO_FOOT) {
  const grid = new Map();
  for (const c of colliders) {
    if (c.minY < -1 || !((c.minY < 0.5 && c.maxY > 0.02) || c.minY >= F.roof)) continue;
    for (let i = Math.floor(c.minX / CELL); i <= Math.floor(c.maxX / CELL); i++) {
      for (let j = Math.floor(c.minZ / CELL); j <= Math.floor(c.maxZ / CELL); j++) {
        const k = key(i, j);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(c);
      }
    }
  }
  return grid;
}

// True when (x, z) is open ground: inside the bounds, in no low collider and under no roof.
export function openGround(x, z, grid, F = GEO_FOOT) {
  if (!inBounds(x, z, F)) return false;
  for (const c of grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || []) if (inside(c, x, z)) return false;
  return true;
}

// Foot points: { x, z, nx, nz, along: [ax, az], s } with (nx, nz) the face's outward normal and s the distance
// along the face; corners: { x, z, nx, nz } at the ends of faces that run into another solid.
// pick(c): which colliders count as walls (default: standing solids, see GEO_FOOT); minLen: shortest face used.
export function wallFoot(colliders, F = GEO_FOOT, pick = (c) => standing(c, F), minLen = F.minLen) {
  const B = blockers(colliders, F), points = [], corners = [];
  for (const c of colliders) {
    if (!pick(c)) continue;
    for (const [axis, side, nx, nz] of FACES) {
      const a0 = axis === 'x' ? c.minX : c.minZ, a1 = axis === 'x' ? c.maxX : c.maxZ, len = a1 - a0, at = c[side];
      if (len < minLen) continue;
      const pt = (a, out) => (axis === 'x' ? [a, at + nz * out] : [at + nx * out, a]);
      const ax = axis === 'x' ? 1 : 0, az = 1 - ax;
      for (let s = F.step / 2; s < len; s += F.step) {
        const [x, z] = pt(a0 + s, F.out), [px, pz] = pt(a0 + s, F.out + F.probe);
        if (openGround(x, z, B, F) && openGround(px, pz, B, F)) points.push({ x, z, nx, nz, along: [ax, az], s });
      }
      for (const [end, dir] of [[a0, -1], [a1, 1]]) {
        const [x, z] = pt(end - dir * 0.2, 0.2), [bx, bz] = pt(end + dir * 0.15, 0.2);
        if (openGround(x, z, B, F) && !openGround(bx, bz, B, F) && inBounds(bx, bz, F)) corners.push({ x, z, nx, nz });
      }
    }
  }
  return { points, corners };
}

// The kerbs (low stone runs, GEO_KERB) as a source of foot points, both faces.
export const isKerb = (c, K = GEO_KERB) => c.surface === K.surface && Math.abs(c.minY) < 0.02 && c.maxY - c.minY >= K.h[0] && c.maxY - c.minY <= K.h[1];
export function kerbFoot(colliders, F = GEO_FOOT, K = GEO_KERB) {
  return wallFoot(colliders, F, (c) => isKerb(c, K), K.minLen).points;
}

// Long stone walls (GEO_PIER): { c, axis, len } for each, the collider and the axis it runs along.
export function longWalls(colliders, P = GEO_PIER) {
  const out = [];
  for (const c of colliders) {
    if (c.surface !== 'stone' || c.bulletPass || Math.abs(c.minY) > 0.06 || c.maxY - c.minY < P.minH) continue;
    const lx = c.maxX - c.minX, lz = c.maxZ - c.minZ, axis = lx >= lz ? 'x' : 'z', len = Math.max(lx, lz);
    if (len >= P.minLen && Math.min(lx, lz) <= 1.2) out.push({ c, axis, len });
  }
  return out;
}

function inBounds(x, z, F) {
  const b = F.bounds;
  return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
}
