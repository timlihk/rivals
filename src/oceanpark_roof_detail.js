// Roofs and wall services of the Headland Park buildings (desktop tiers only,
// src/oceanpark_detail.js): flat roofs carry what a real plant roof carries (condenser units with fans,
// a water tank on its stand, vent stacks, a duct run, a hatch, an aerial mast) so their edges are not a ruler
// line against the sky; walls get downpipes with shoes, split air-conditioner units on brackets under the
// windows, wall lamps and a cable conduit. Placement is seeded by the building id, so no two neighbours match.
import { cylGeo, rodGeo, place } from './geo.js';
import { OP_ROOF_DETAIL as K } from './oceanpark_geo_config.js';
import { FACE } from './oceanpark_detail.js';

// Faces of a box fixed to a wall: all but its back (local +z faces the wall).
const OPEN = FACE.all & ~FACE.pz;

const hash = (a, b) => { const s = Math.sin(a * 91.7 + b * 47.3) * 43758.5453; return s - Math.floor(s); };

export function insidePoly(pts, x, z) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i], [xj, zj] = pts[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

// Distance from (x, z) to the nearest edge of the footprint.
export function edgeDistance(pts, x, z) {
  let best = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length], dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

// Spots on the roof at least `keep` m in from every edge, chosen from a seeded scan of the footprint.
export function roofSpots(pts, seed, keep, n, taken = []) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const out = [];
  for (let k = 0; k < n * 12 && out.length < n; k++) {
    const x = x0 + (x1 - x0) * hash(seed, k), z = z0 + (z1 - z0) * hash(k, seed + 3.1);
    if (!insidePoly(pts, x, z) || edgeDistance(pts, x, z) < keep) continue;
    if (out.some(([ox, oz]) => Math.hypot(ox - x, oz - z) < K.apart)) continue;
    if (taken.some(([ox, oz]) => Math.hypot(ox - x, oz - z) < K.apart + 1.6)) continue;
    out.push([x, z]);
  }
  return out;
}

function condenser(D, P, x, y, z, ry) {
  D.box(P.galv, x, y + 0.08, z, 1.1, 0.16, 0.7, ry);
  D.box(P.hoist, x, y + 0.55, z, 1.0, 0.78, 0.62, ry);
  D.add(P.dark, place(cylGeo(0.26, 0.26, 0.04, 8), x, y + 0.96, z));
  D.box(P.dark, x, y + 0.5, z, 1.02, 0.5, 0.5, ry);
}

function tank(D, P, x, y, z) {
  const h = 0.9;
  for (const [dx, dz] of [[0.55, 0.55], [0.55, -0.55], [-0.55, 0.55], [-0.55, -0.55]]) D.box(P.galv, x + dx, y + h / 2, z + dz, 0.08, h, 0.08);
  D.box(P.galv, x, y + h, z, 1.4, 0.08, 1.4);
  D.add(P.hoist, place(cylGeo(0.72, 0.72, 1.5, 10), x, y + h + 0.79, z));
  D.add(P.galv, place(cylGeo(0.74, 0.74, 0.06, 10), x, y + h + 1.56, z));
  D.add(P.galv, rodGeo(x + 0.72, y + 0.2, z, x + 0.72, y + h + 1.4, z, 0.04, 5));
}

function mast(D, P, x, y, z, h, ry) {
  D.add(P.galv, rodGeo(x, y, z, x, y + h, z, 0.035, 5));
  const c = Math.cos(ry), s = Math.sin(ry);
  for (const [f, w] of [[0.72, 0.9], [0.86, 0.6]]) D.add(P.galv, rodGeo(x - c * w, y + h * f, z - s * w, x + c * w, y + h * f, z + s * w, 0.015, 4));
  for (const a of [0, 2.1, 4.2]) D.add(P.steel, rodGeo(x, y + h * 0.7, z, x + Math.cos(a) * h * 0.45, y, z + Math.sin(a) * h * 0.45, 0.006, 3));
}

// Plant on a flat roof at height y over footprint pts (clockwise [x, z]); seed the building id.
export function condenserUnit(D, P, x, y, z, ry) { condenser(D, P, x, y, z, ry); }

function polyArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return Math.abs(a) / 2;
}

// A stair / lift motor room on a big roof: rendered block, flat slab lid, steel door, a vent louvre.
function plantRoom(D, P, x, y, z, ry) {
  const [w, h, d] = K.room, c = Math.cos(ry), s = Math.sin(ry);
  D.box(P.hall, x, y + h / 2, z, w, h, d, ry);
  D.box(P.kerb, x, y + h + 0.08, z, w + 0.3, 0.16, d + 0.3, ry);
  D.box(P.dark, x + s * (d / 2 + 0.02), y + 1.05, z + c * (d / 2 + 0.02), 0.95, 2.05, 0.05, ry);
  D.box(P.galv, x - c * (w / 2 + 0.02), y + h - 0.6, z + s * (w / 2 + 0.02), 0.05, 0.5, 0.8, ry);
}

// Plant on a flat roof at height y over footprint pts (clockwise [x, z]); seed the building id. The number of
// items follows the roof area; roofs over K.roomArea also get a motor room.
export function roofPlant(D, P, pts, y, seed) {
  const area = polyArea(pts), n = Math.max(2, Math.min(K.items, Math.round(area / K.perItem)));
  const room = area > K.roomArea ? roofSpots(pts, seed + 29, K.keep + 2, 1) : [];
  if (room.length) plantRoom(D, P, room[0][0], y, room[0][1], Math.round(hash(seed, 31) * 4) * Math.PI / 2);
  const spots = roofSpots(pts, seed, K.keep, n, room);
  spots.forEach(([x, z], k) => {
    const ry = Math.round(hash(seed, k + 9) * 4) * Math.PI / 2 + (hash(k, seed) - 0.5) * 0.06, kind = (seed + k) % 5;
    if (kind === 0 || kind === 3) condenser(D, P, x, y, z, ry);
    else if (kind === 1) tank(D, P, x, y, z);
    else if (kind === 2) {
      for (let v = 0; v < 3; v++) {
        const vx = x + (v - 1) * 0.6, h = 0.8 + 0.5 * hash(v, seed);
        D.add(P.galv, place(cylGeo(0.12, 0.12, h, 8), vx, y + h / 2, z));
        D.add(P.dark, place(cylGeo(0.2, 0.16, 0.1, 8), vx, y + h + 0.05, z));
      }
    } else mast(D, P, x, y, z, K.mast * (0.7 + 0.6 * hash(seed, 2)), ry);
  });
  if (spots.length > 1) {
    const [[ax, az], [bx, bz]] = spots;
    D.box(P.galv, ax, y + 0.3, (az + bz) / 2, 0.42, 0.4, Math.abs(bz - az) + 0.4);
    D.box(P.galv, (ax + bx) / 2, y + 0.3, bz, Math.abs(bx - ax) + 0.4, 0.4, 0.42);
  }
  const hatch = roofSpots(pts, seed + 17, K.keep, 1)[0];
  if (hatch) D.box(P.dark, hatch[0], y + 0.25, hatch[1], 0.9, 0.5, 0.9);
}

// Services on one wall a -> b (clockwise, outward normal (nx, nz)) from floor y0 to the wall top y1.
// kind: 'windows' (window rows: units under them), 'blank', or 'kiosk' (a shutter front, its awning and board
// fill the wall to about 4 m: only the downpipe and units above the board).
export function wallServices(D, P, a, b, y0, y1, kind, seed, foot = y0, floorH = K.floor) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (L < K.minWall || y1 - y0 < 2.6) return;
  const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, nx = dz, nz = -dx, ry = Math.atan2(-dz, dx);
  const at = (u, out) => [a[0] + dx * u + nx * out, a[1] + dz * u + nz * out];
  // downpipe near the wall's end, with brackets and a shoe at the foot
  const [px, pz] = at(L - 0.35, 0.1);
  const low = Math.min(y0, foot);
  D.add(P.galv, rodGeo(px, low + 0.15, pz, px, y1 + 0.1, pz, 0.055, 6));
  for (let y = low + 1.2; y < y1; y += K.pipeBracket) D.box(P.galv, px - nx * 0.05, y, pz - nz * 0.05, 0.14, 0.04, 0.14, ry, OPEN);
  D.box(P.galv, px + nx * 0.06, low + 0.1, pz + nz * 0.06, 0.12, 0.08, 0.12, ry, OPEN);
  // a skirting where the wall meets the ground in front, string courses on the floor joints of taller walls
  const [mx, mz] = at(L / 2, K.skirt[1] / 2);
  D.box(P.kerb, mx, foot + K.skirt[0] / 2, mz, L, K.skirt[0], K.skirt[1], ry, FACE.py | FACE.nz);
  if (kind !== 'kiosk' && y1 - y0 > K.courseMin) {
    const [sx, sz] = at(L / 2, K.course[1] / 2);
    for (let y = y0 + floorH; y < y1 - 0.5; y += floorH) D.box(P.kerb, sx, y, sz, L, K.course[0], K.course[1], ry, FACE.py | FACE.ny | FACE.nz);
  }
  // a conduit along the wall at lintel height and a wall lamp over its middle
  const cy = y0 + K.conduitY;
  if (kind !== 'kiosk' && cy < y1 - 0.3) {
    const [cx, cz] = at(L / 2, 0.04);
    D.box(P.galv, cx, cy, cz, 0.05, 0.05, L - 1.2, ry + Math.PI / 2);
    D.box(P.dark, cx + nx * 0.12, cy + 0.35, cz + nz * 0.12, 0.3, 0.12, 0.22, ry, OPEN);
    D.box(P.galv, cx + nx * 0.05, cy + 0.2, cz + nz * 0.05, 0.05, 0.3, 0.1, ry, OPEN);
  }
  if (kind === 'blank') return;
  // split air-conditioner units on brackets, one per floor every few metres, offset row to row
  for (let y = y0 + (kind === 'kiosk' ? K.acKiosk : K.acY), f = 0; y < y1 - 0.8; y += K.floor, f++) {
    for (let u = 1.6 + (f % 2) * K.acStep / 2 + hash(seed, f) * 1.2; u < L - 1.2; u += K.acStep) {
      if (hash(u, seed + f) < K.acSkip) continue;
      const [ux, uz] = at(u, 0.24);
      D.box(P.hoist, ux, y, uz, 0.8, 0.52, 0.3, ry, OPEN);
      D.box(P.dark, ux + nx * 0.16, y, uz + nz * 0.16, 0.42, 0.42, 0.02, ry, FACE.nz);
      D.box(P.galv, ux - nx * 0.05, y - 0.3, uz - nz * 0.05, 0.86, 0.04, 0.4, ry, FACE.py | FACE.ny | FACE.nz);
    }
  }
}
