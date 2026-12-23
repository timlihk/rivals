// Wall frames of the Nam Wai houses: one frame per footprint edge, boxes and faces drawn in a frame's own
// coordinates (u along the wall, v out of the house, y up), roofs, and the ground under a house.
import * as THREE from 'three';
import { extent, pointInPoly, centroid } from './namwai_geo.js';

export const UP = [0, 1, 0], DOWN = [0, -1, 0], neg = (v) => [-v[0], -v[1], -v[2]];
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const pickOf = (arr, h) => arr[Math.floor(h * arr.length) % arr.length];
// ------------------------------------------------------------------ frames
// A frame is one footprint edge: u runs along it from its first vertex, v points out of the house.
export const P = (F, u, v, y) => [F.ox + F.ux * u + F.nx * v, y, F.oz + F.uz * u + F.nz * v];
export function framesOf(h) {
  const n = h.pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = h.pts[i], c = h.pts[(i + 1) % n], len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (len < 0.05) continue;
    const ux = (c[0] - a[0]) / len, uz = (c[1] - a[1]) / len;
    let nx = uz, nz = -ux;
    if (pointInPoly(h.pts, (a[0] + c[0]) / 2 + nx * 0.25, (a[1] + c[1]) / 2 + nz * 0.25)) { nx = -nx; nz = -nz; }
    out.push({ i, ox: a[0], oz: a[1], ux, uz, nx, nz, len });
  }
  return out;
}
// Box from (u0, v0, y0) to (u1, v1, y1). faces: t op, b ottom, o uter (+v), i nner (-v), r ight (+u), l eft (-u).
export function fbox(g, F, u0, u1, v0, v1, y0, y1, faces = 'toirl') {
  const N = [F.nx, 0, F.nz], U = [F.ux, 0, F.uz];
  if (faces.includes('t')) g.quad(P(F, u0, v0, y1), P(F, u1, v0, y1), P(F, u1, v1, y1), P(F, u0, v1, y1), UP, u0, v0, u1, v1);
  if (faces.includes('b')) g.quad(P(F, u0, v0, y0), P(F, u1, v0, y0), P(F, u1, v1, y0), P(F, u0, v1, y0), DOWN, u0, v0, u1, v1);
  if (faces.includes('o')) g.quad(P(F, u0, v1, y0), P(F, u1, v1, y0), P(F, u1, v1, y1), P(F, u0, v1, y1), N, u0, y0, u1, y1);
  if (faces.includes('i')) g.quad(P(F, u0, v0, y0), P(F, u1, v0, y0), P(F, u1, v0, y1), P(F, u0, v0, y1), neg(N), u0, y0, u1, y1);
  if (faces.includes('r')) g.quad(P(F, u1, v0, y0), P(F, u1, v1, y0), P(F, u1, v1, y1), P(F, u1, v0, y1), U, v0, y0, v1, y1);
  if (faces.includes('l')) g.quad(P(F, u0, v0, y0), P(F, u0, v1, y0), P(F, u0, v1, y1), P(F, u0, v0, y1), neg(U), v0, y0, v1, y1);
}
// Wall of an edge whose top slopes from ya at u0 to yb at u1 (a single-pitch roof).
export function slopeWall(g, F, y0, ya, yb) {
  g.quad(P(F, 0, 0, y0), P(F, F.len, 0, y0), P(F, F.len, 0, yb), P(F, 0, 0, ya), [F.nx, 0, F.nz], 0, y0, F.len, Math.max(ya, yb));
}
// Sloped bar (stair rails): from (ua, ya) to (ub, yb), v0..v1 wide, h tall.
export function bar(g, F, ua, ya, ub, yb, v0, v1, h) {
  const N = [F.nx, 0, F.nz];
  g.quad(P(F, ua, v0, ya + h), P(F, ub, v0, yb + h), P(F, ub, v1, yb + h), P(F, ua, v1, ya + h), UP, ua, v0, ub, v1);
  g.quad(P(F, ua, v1, ya), P(F, ub, v1, yb), P(F, ub, v1, yb + h), P(F, ua, v1, ya + h), N, ua, ya, ub, yb + h);
  g.quad(P(F, ua, v0, ya), P(F, ub, v0, yb), P(F, ub, v0, yb + h), P(F, ua, v0, ya + h), neg(N), ua, ya, ub, yb + h);
}
// Flat polygon (roof, floor, ceiling) at height y.
export function flat(g, pts, y, up) {
  const tris = THREE.ShapeUtils.triangulateShape(pts.map(([x, z]) => new THREE.Vector2(x, z)), []);
  const i0 = g.pos.length / 3;
  for (const [x, z] of pts) { g.pos.push(x, y, z); g.nor.push(0, up ? 1 : -1, 0); g.uv.push(x, -z); }
  for (const [a, b, c] of tris) {
    const cr = (pts[b][0] - pts[a][0]) * (pts[c][1] - pts[a][1]) - (pts[b][1] - pts[a][1]) * (pts[c][0] - pts[a][0]);
    if ((cr < 0) === up) g.idx.push(i0 + a, i0 + b, i0 + c); else g.idx.push(i0 + a, i0 + c, i0 + b);
  }
}
// Apex roof over the footprint (an outbuilding's shallow pitch).
export function apexRoof(g, pts, y, h) {
  const [cx, cz] = centroid(pts);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    g.tri([a[0], y, a[1]], [b[0], y, b[1]], [cx, y + h, cz], UP);
  }
}
// Upright cylinder (water tank) on the roof.
export function cyl(g, x, z, r, y0, y1, seg = 10) {
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2, c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    g.quad([x + c0 * r, y0, z + s0 * r], [x + c1 * r, y0, z + s1 * r], [x + c1 * r, y1, z + s1 * r], [x + c0 * r, y1, z + s0 * r], [(c0 + c1) / 2, 0, (s0 + s1) / 2], a0 * r, y0, a1 * r, y1);
    g.tri([x + c0 * r, y1, z + s0 * r], [x + c1 * r, y1, z + s1 * r], [x, y1, z], UP);
  }
}

export const aabbOf = (pts) => { const e = extent(pts); return [e.x0, e.z0, e.x1, e.z1]; };
export const aabbOfFrame = (F, u0, u1, v0, v1) => {
  const p = [P(F, u0, v0, 0), P(F, u1, v0, 0), P(F, u0, v1, 0), P(F, u1, v1, 0)];
  return [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[2])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[2]))];
};
// Ground height: the terrace raster inside the drawn ground, the elevation model beyond it.
export function groundY(L, x, z) {
  const g = L.ground;
  return x >= g.x0 && x < g.x0 + g.nx * g.cell && z >= g.z0 && z < g.z0 + g.nz * g.cell ? g.heightAt(x, z) : L.elev(x, z);
}
// lowest and highest ground under the footprint
export function groundRange(L, h) {
  const e = extent(h.pts);
  let lo = Infinity, hi = -Infinity;
  for (let x = e.x0; x <= e.x1; x += 0.5) for (let z = e.z0; z <= e.z1; z += 0.5) {
    if (!pointInPoly(h.pts, x, z)) continue;
    const g = groundY(L, x, z);
    if (g < lo) lo = g;
    if (g > hi) hi = g;
  }
  return [lo, hi];
}
// highest ground just outside an edge: what that edge's ground storey stands on
export function edgeGround(L, F) {
  let hi = -Infinity;
  for (let u = 0; u <= F.len; u += 0.5) hi = Math.max(hi, groundY(L, F.ox + F.ux * u + F.nx * 0.35, F.oz + F.uz * u + F.nz * 0.35));
  return hi;
}
// the edge the mapped door point faces
export function frontFrame(frames, front) {
  if (!front) return frames[0];
  let best = frames[0], bs = -Infinity;
  for (const F of frames) {
    const d = F.nx * front.nx + F.nz * front.nz, out = (front.x - F.ox) * F.nx + (front.z - F.oz) * F.nz;
    const s = d - 0.05 * Math.abs(out - 1.6);
    if (d > 0.5 && s > bs) { bs = s; best = F; }
  }
  return best;
}
export const frontU = (F, front) => (front ? (front.x - F.ox) * F.ux + (front.z - F.oz) * F.uz : F.len / 2);

// A single-pitch roof: rises along the longest edge (or along roof:direction), h() gives the rise at (x, z).
export function pitchOf(frames, dir) {
  const F = frames.reduce((a, b) => (a.len > b.len ? a : b));
  let ux = F.ux, uz = F.uz;
  if (dir === 'n' || dir === 's') { ux = 0; uz = dir === 'n' ? -1 : 1; } else if (dir === 'e' || dir === 'w') { ux = dir === 'e' ? 1 : -1; uz = 0; }
  let lo = Infinity, hi = -Infinity;
  for (const E of frames) for (const u of [0, E.len]) { const p = P(E, u, 0, 0), t = p[0] * ux + p[2] * uz; lo = Math.min(lo, t); hi = Math.max(hi, t); }
  const span = hi - lo || 1;
  return { at: (x, z) => 0.55 * ((x * ux + z * uz - lo) / span) };
}
export function pitchRoof(g, pts, y, pitch) {
  const tris = THREE.ShapeUtils.triangulateShape(pts.map(([x, z]) => new THREE.Vector2(x, z)), []);
  const i0 = g.pos.length / 3;
  for (const [x, z] of pts) { g.pos.push(x, y + pitch.at(x, z), z); g.nor.push(0, 1, 0); g.uv.push(x, -z); }
  for (const [a, b, c] of tris) {
    const cr = (pts[b][0] - pts[a][0]) * (pts[c][1] - pts[a][1]) - (pts[b][1] - pts[a][1]) * (pts[c][0] - pts[a][0]);
    if (cr < 0) g.idx.push(i0 + a, i0 + b, i0 + c); else g.idx.push(i0 + a, i0 + c, i0 + b);
  }
}
