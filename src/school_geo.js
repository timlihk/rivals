// Small geometry helpers of the Hillside School map: single quads with metre UVs (walls, room faces,
// terrace tops), railings with posts and a glass or bar infill, solid parapets. Every quad is wound so its
// front face points the way its normal says (back faces are culled).
import * as THREE from 'three';
import { boxGeo, planeGeo } from './geo.js';
import { SC_RAIL } from './school_config.js';

// Quad from four corners (counter-clockwise seen from the front) with normal n; UVs are metres in the
// plane: the larger of the two horizontal axes for walls, x / z for floors.
export function quadGeo(p, n) {
  const pos = [], uv = [], nor = [];
  for (const q of p) {
    pos.push(q[0], q[1], q[2]); nor.push(n[0], n[1], n[2]);
    if (Math.abs(n[1]) > 0.5) uv.push(q[0], -q[2]);
    else if (Math.abs(n[0]) > 0.5) uv.push(-n[0] * q[2], q[1]);
    else uv.push(n[2] * q[0], q[1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

// Vertical wall quad from (ax, az) to (bx, bz), y0..y1, facing to the right of a -> b (screen: +x right,
// +z down), i.e. the same rule as FacadeBatch.wall.
export function wallQuad(b, mat, ax, az, bx, bz, y0, y1) {
  const L = Math.hypot(bx - ax, bz - az);
  if (L < 1e-3 || y1 - y0 < 1e-3) return;
  const nx = (bz - az) / L, nz = -(bx - ax) / L;
  b.add(mat, quadGeo(orient([[ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az]], [nx, 0, nz]), [nx, 0, nz]));
}

// Reorders four corners so (p1 - p0) x (p2 - p0) points along n.
export function orient(p, n) {
  const e1 = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], e2 = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
  const c = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  return c[0] * n[0] + c[1] * n[1] + c[2] * n[2] < 0 ? [p[0], p[3], p[2], p[1]] : p;
}

// Horizontal rectangle at height y facing up (or down), with world-continuous metre UVs.
export function flatRect(b, mat, x0, x1, z0, z1, y, up = true) {
  if (x1 - x0 < 1e-3 || z1 - z0 < 1e-3) return;
  if (up) { const g = planeGeo(x1 - x0, z1 - z0, (x0 + x1) / 2, (z0 + z1) / 2); g.translate((x0 + x1) / 2, y, (z0 + z1) / 2); b.add(mat, g); return; }
  b.add(mat, quadGeo(orient([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [0, -1, 0]), [0, -1, 0]));
}

// Plain box from corner to corner (visual only unless o.collide).
export function boxAt(b, mat, x0, y0, z0, x1, y1, z1, o = {}) {
  const w = x1 - x0, h = y1 - y0, d = z1 - z0;
  if (w <= 1e-3 || h <= 1e-3 || d <= 1e-3) return;
  b.box(mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, w, h, d, { collide: false, ...o });
}

// Railing along x or z at height y from a0 to a1 (at = the fixed coordinate): posts, a top rail, glass or bar
// infill, and a bullet-pass collider so nobody walks off the edge.
export function railing(b, P, axis, at, a0, a1, y, o = {}) {
  const len = a1 - a0, h = o.h || SC_RAIL.h, c = (a0 + a1) / 2;
  if (len < 0.2) return;
  const put = (mat, u, yy, lu, hh, t) => (axis === 'x' ? b.add(mat, boxGeo(lu, hh, t).translate(u, yy, at)) : b.add(mat, boxGeo(t, hh, lu).translate(at, yy, u)));
  const n = Math.max(1, Math.round(len / SC_RAIL.post)), bay = len / n;
  put(P.rail, c, y + h, len, 0.05, 0.07);
  for (let i = 0; i <= n; i++) {
    const u = a0 + bay * i, m = u + bay / 2;
    put(P.rail, u, y + h / 2, 0.05, h, 0.05);
    put(P.metalDark, u, y + 0.008, 0.16, 0.016, 0.16);       // base plate on the slab
    put(P.metalDark, u, y + h - 0.045, 0.1, 0.04, 0.085);    // saddle where the top rail lengths meet
    if (i === n) break;
    if (o.glass) {
      put(P.glass, m, y + 0.1 + (h - 0.22) / 2, bay - 0.14, h - 0.22, 0.02);
      for (const e of [-1, 1]) for (const yy of [0.3, h - 0.3]) put(P.metalDark, m + e * (bay / 2 - 0.055), y + yy, 0.07, 0.09, 0.05); // glass clamps
    } else for (const yy of [0.12, 0.37, 0.61, 0.85]) put(P.rail, m, y + yy * h / 1.1, bay - 0.05, 0.028, 0.028);
  }
  if (axis === 'x') b.collider(a0, y, at - 0.05, a1, y + h, at + 0.05, { bulletPass: true, surface: 'metal' });
  else b.collider(at - 0.05, y, a0, at + 0.05, y + h, a1, { bulletPass: true, surface: 'metal' });
}

// Solid parapet wall with a coping (collides; stops bullets).
export function parapet(b, P, axis, at, a0, a1, y, h, mat) {
  const t = 0.3, len = a1 - a0, c = (a0 + a1) / 2;
  if (len < 0.2) return;
  if (axis === 'x') { b.box(mat, c, y + h / 2, at, len, h, t, { surface: 'concrete' }); b.box(P.kerb, c, y + h + 0.04, at, len + 0.06, 0.08, t + 0.08, { collide: false }); }
  else { b.box(mat, at, y + h / 2, c, t, h, len, { surface: 'concrete' }); b.box(P.kerb, at, y + h + 0.04, c, t + 0.08, 0.08, len + 0.06, { collide: false }); }
}

// A box drawn without the faces nobody can see: its four sides, and its underside when `under` (a ceiling
// fitting's frame); a leg that stands on the floor under a top needs neither end.
export function sidesBox(b, mat, x0, y0, z0, x1, y1, z1, under = false) {
  const q = (p, n) => b.add(mat, quadGeo(orient(p, n), n));
  q([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1]);
  q([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]);
  q([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0]);
  q([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0]);
  if (under) q([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]);
}

// The soft shadow of a thing that stands on a floor: a card of the floor's own material laid 15 mm over it (closer, the tablet depth buffer lets the floor win),
// m metres wider than the thing's footprint all round. Its texture coordinates (beyond any metre on the map)
// tell the finish program how far a point is from the card's middle; the indoor light is cut there
// (src/school_indoor.js scShade). kind 0: open underneath (desks, tables); 1: solid to the floor (lockers,
// cases); 2: solid and painted blue (tints what it shades).
export const SC_CARD = { u: 200, v: 200, step: 10, lift: 0.015 };
export function shadeCard(b, mat, x0, z0, x1, z1, y, m = 0.25, kind = 0) {
  const g = planeGeo(x1 - x0 + 2 * m, z1 - z0 + 2 * m), U = SC_CARD.u, V = SC_CARD.v + SC_CARD.step * kind;
  g.setAttribute('uv', new THREE.Float32BufferAttribute([U - 1, V - 1, U - 1, V + 1, U + 1, V + 1, U + 1, V - 1], 2));
  g.translate((x0 + x1) / 2, y + SC_CARD.lift, (z0 + z1) / 2);
  b.add(mat, g);
}
