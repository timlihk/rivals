// Machine detail of the Headland Park rides (desktop tiers only, src/oceanpark_detail.js):
// the swing tower's slewing drive, sweep arms and tip ring the chairs hang from, its column ladder and
// lights; the carousel's overhead sweeps and crank boxes, drive ring and centre panels; an operator console on a
// post at each ride; on the coaster a maintenance catwalk beside the track, cross-bracing and base plates on the
// bents, and bogies, lap bars and headrests on the parked train. No colliders: the consoles are slim posts,
// not cover.
import * as THREE from 'three';
import { boxGeo, cylGeo, rodGeo, place } from './geo.js';
import { opPaint } from './oceanpark_look.js';
import { OP_PAINT } from './oceanpark_config.js';
import { OP_RIDE_DETAIL as K } from './oceanpark_geo_config.js';
import { condenserUnit } from './oceanpark_roof_detail.js';

const ring = (r, tube, x, y, z, seg = 32) => place(new THREE.TorusGeometry(r, tube, 4, seg).rotateX(Math.PI / 2), x, y, z);

// Operator console on a post facing yaw ry: pedestal, sloped desk with buttons, a small hood and a beacon.
export function console1(D, M, P, x, y, z, ry) {
  const c = Math.cos(ry), s = Math.sin(ry), at = (f, side) => [x + s * f + c * side, z + c * f - s * side];
  D.box(P.galv, x, y + 0.45, z, 0.12, 0.9, 0.12);
  D.box(opPaint(M, OP_PAINT.ride, 1), x, y + 1.0, z, 0.62, 0.26, 0.42, ry);
  const [px, pz] = at(0.12, 0);
  D.box(P.dark, px, y + 1.15, pz, 0.56, 0.03, 0.2, ry);
  for (const [k, col] of [[-0.18, 0], [0, 2], [0.18, 3]]) {
    const [bx, bz] = at(0.12, k);
    D.add(opPaint(M, OP_PAINT.ride, col), place(cylGeo(0.03, 0.03, 0.04, 8), bx, y + 1.18, bz));
  }
  const [hx, hz] = at(-0.17, 0);
  D.box(P.dark, hx, y + 1.27, hz, 0.62, 0.28, 0.06, ry);
  D.add(opPaint(M, OP_PAINT.ride, 2), place(cylGeo(0.05, 0.06, 0.12, 8), hx, y + 1.47, hz));
}

// Swing tower crown: S the ride (OP_RIDES.swing), y its ground, topY the canopy eave.
export function swingDetail(D, M, P, S, y, topY) {
  const red = opPaint(M, OP_PAINT.ride, 0), arm = S.r - 0.3, hub = topY - K.swingHub;
  D.add(P.galv, place(cylGeo(1.05, 1.1, 0.5, 16), S.x, hub, S.z));           // slewing ring
  D.add(P.dark, place(cylGeo(0.75, 0.8, 0.8, 12), S.x, hub + 0.55, S.z));    // drive housing
  D.box(red, S.x + 0.95, hub + 0.45, S.z, 0.5, 0.5, 0.7);          // motor
  for (let i = 0; i < S.seats; i++) {
    const a = (i / S.seats) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    D.add(P.galv, rodGeo(S.x + c * 0.95, hub + 0.2, S.z + s * 0.95, S.x + c * arm, topY - 0.38, S.z + s * arm, 0.06, 5));
    D.add(P.galv, rodGeo(S.x + c * 0.95, hub - 0.2, S.z + s * 0.95, S.x + c * arm * 0.6, topY - 0.5, S.z + s * arm * 0.6, 0.035, 4));
  }
  D.add(P.galv, ring(arm, 0.06, S.x, topY - 0.38, S.z, 48));
  D.add(P.galv, ring(arm * 0.6, 0.04, S.x, topY - 0.5, S.z, 32));
  // service ladder up the column's north face with stand-offs
  const lz = S.z - 1.05, y0 = y + 0.5, y1 = hub - 0.3;
  for (const side of [-0.2, 0.2]) D.box(P.galv, S.x + side, (y0 + y1) / 2, lz, 0.05, y1 - y0, 0.05);
  for (let ly = y0 + 0.3; ly < y1; ly += K.rung) D.box(P.galv, S.x, ly, lz, 0.4, 0.03, 0.03);
  for (let ly = y0 + 1.5; ly < y1; ly += 2.5) D.box(P.galv, S.x, ly, lz + 0.12, 0.06, 0.05, 0.3);
  // floodlights on the column under the canopy, cable conduit down to a junction box at the plinth
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4, c = Math.cos(a), s = Math.sin(a);
    D.box(P.dark, S.x + c * 0.85, hub - 0.9, S.z + s * 0.85, 0.3, 0.22, 0.3, -a);
  }
  D.box(P.galv, S.x + 0.62, (y + 0.45 + hub - 1) / 2, S.z + 0.62, 0.06, hub - 1 - y - 0.45, 0.06);
  D.box(P.dark, S.x + 0.82, y + 1.2, S.z + 0.82, 0.4, 0.55, 0.22, -Math.PI / 4);
  console1(D, M, P, S.x + S.plinth * 0.5 + K.consoleOut, y, S.z + 4.2, -Math.PI / 2);
}

// Carousel: C the ride (OP_RIDES.carousel), y its ground.
export function carouselDetail(D, M, P, C, y) {
  const eave = y + C.h, colY = y + C.deckH, gold = opPaint(M, OP_PAINT.ride, 2);
  for (let i = 0; i < C.poles; i++) {
    const a = (i / C.poles) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), pr = C.r * 0.74;
    D.add(P.galv, rodGeo(C.x + c * 1.05, eave - 0.55, C.z + s * 1.05, C.x + c * (C.r + 0.5), eave - 0.3, C.z + s * (C.r + 0.5), 0.05, 5));
    D.box(P.dark, C.x + c * pr, eave - 0.62, C.z + s * pr, 0.26, 0.2, 0.18, -a);   // crank box
    D.box(gold, C.x + c * (C.r + 0.66), eave - 0.18, C.z + s * (C.r + 0.66), 0.05, 0.32, 2 * Math.PI * C.r / C.poles * 0.7, -a);
  }
  D.add(P.galv, ring(C.r * 0.74, 0.05, C.x, eave - 0.52, C.z, 40));
  D.add(P.dark, place(cylGeo(1.25, 1.3, 0.22, 20), C.x, colY + 0.11, C.z));   // drive ring at the column foot
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    D.box(gold, C.x + Math.cos(a) * 1.04, colY + 1.8, C.z + Math.sin(a) * 1.04, 0.04, 1.4, 0.62, -a);
  }
  console1(D, M, P, C.x + C.r + K.consoleOut + 0.7, y, C.z - 2.2, -Math.PI / 2);
}

// One coaster track segment a -> c ([x, y, z]); (sx, sz) half the gauge across the track.
export function catwalkSegment(D, P, a, c, sx, sz, post) {
  const L = Math.hypot(sx, sz) || 1, ox = (sx / L) * K.walkOff, oz = (sz / L) * K.walkOff;
  D.add(P.dark, beam(a[0] + ox, a[1] - 0.3, a[2] + oz, c[0] + ox, c[1] - 0.3, c[2] + oz, K.walkW, 0.04));
  const ex = ox + (sx / L) * K.walkW / 2, ez = oz + (sz / L) * K.walkW / 2;
  D.add(P.galv, rodGeo(a[0] + ex, a[1] + 0.72, a[2] + ez, c[0] + ex, c[1] + 0.72, c[2] + ez, 0.025, 4));
  if (post) D.add(P.galv, rodGeo(a[0] + ex, a[1] - 0.3, a[2] + ez, a[0] + ex, a[1] + 0.72, a[2] + ez, 0.022, 4));
  D.add(P.galv, rodGeo(a[0] + ox, a[1] - 0.32, a[2] + oz, a[0], a[1] - 0.5, a[2], 0.03, 4));
}

function beam(x0, y0, z0, x1, y1, z1, w, h) {
  const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0), g = boxGeo(w, h, len);
  const m = new THREE.Matrix4().lookAt(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1), new THREE.Vector3(0, 1, 0));
  return g.applyMatrix4(m).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
}

// Bracing of one A-frame bent: legs from (x +- nx*spread, gy) up to (x +- nx*0.45, top).
export function bentDetail(D, P, x, z, nx, nz, spread, gy, top) {
  const leg = (s, t) => [x + s * nx * (spread + (0.45 - spread) * t), gy + 0.4 + (top - gy - 0.4) * t, z + s * nz * (spread + (0.45 - spread) * t)];
  for (const [t0, t1] of [[0.12, 0.5], [0.5, 0.85]]) {
    if ((top - gy) * (t1 - t0) < 1.2) continue;
    const a = leg(1, t0), b = leg(-1, t1), c = leg(-1, t0), d = leg(1, t1);
    D.add(P.galv, rodGeo(...a, ...b, 0.07, 4));
    D.add(P.galv, rodGeo(...c, ...d, 0.07, 4));
  }
  for (const s of [-1, 1]) {
    const fx = x + s * nx * spread, fz = z + s * nz * spread;
    D.box(P.galv, fx, gy + 0.53, fz, 0.7, 0.05, 0.7);
    for (const [bx, bz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) D.add(P.steel, place(cylGeo(0.03, 0.03, 0.1, 6), fx + bx * 0.27, gy + 0.6, fz + bz * 0.27));
  }
}

// The parked train: one car at p, yaw ry.
export function carDetail(D, P, p, ry) {
  const c = Math.cos(ry), s = Math.sin(ry), at = (f, side, y) => [p[0] + c * f + s * side, p[1] + y, p[2] - s * f + c * side];
  for (const f of [-0.6, 0.6]) for (const side of [-0.5, 0.5]) {
    const [x, y, z] = at(f, side, 0.02);
    D.add(P.dark, place(cylGeo(0.1, 0.1, 0.08, 8).rotateX(Math.PI / 2), x, y, z, ry));
  }
  for (const f of [-0.2, 0.25]) {
    D.box(P.dark, ...at(f - 0.12, 0, 1.0), 0.12, 0.34, 0.9, ry, 0.03);       // headrests
    D.box(P.galv, ...at(f + 0.1, 0, 0.98), 0.05, 0.05, 0.95, ry);            // lap bar
  }
  D.box(P.galv, ...at(-1.0, 0, 0.18), 0.3, 0.06, 0.08, ry);                  // coupling
}

// Cable car station machinery and roof: H the hall (src/oceanpark_station.js stationHall), S OP_STATION, wheels
// the bull wheel centres. Drive motor and gearbox over each bull wheel, condensers, turbine vents and lightning
// rods on the roof, downpipes and louvred vents on the walls.
export function stationDetail(D, M, P, H, S, wheels) {
  const y = H.y, top = y + H.h, cy = y + S.cableY;
  for (const w of wheels) {
    D.box(P.hallTrim, w.x + 1.0, cy + 0.85, w.z, 1.3, 0.8, 0.9);          // motor
    D.add(P.dark, place(cylGeo(0.32, 0.32, 0.5, 10).rotateZ(Math.PI / 2), w.x + 0.2, cy + 0.85, w.z));
    D.box(P.galv, w.x + 0.6, cy + 0.42, w.z, 2.0, 0.08, 1.2);
  }
  const roofY = top + S.roofT, cx = (H.x0 + H.x1) / 2;
  for (const f of [0.12, 0.88]) for (const g of [0.2, 0.5, 0.8]) {
    const x = H.x0 + (H.x1 - H.x0) * f, z = H.z0 + (H.z1 - H.z0) * g;
    D.add(P.galv, place(cylGeo(0.22, 0.22, 0.4, 10), x, roofY + 0.2, z));
    D.add(P.galv, place(cylGeo(0.12, 0.34, 0.42, 10), x, roofY + 0.6, z));
  }
  for (const f of [0.3, 0.45, 0.62]) condenserUnit(D, P, H.x0 + (H.x1 - H.x0) * f, roofY, H.z0 + 2.4, 0);
  // downpipes at every other pilaster of the west wall and along the south and east walls, louvred vents low on the east wall
  for (let z = H.z0 + 4; z < H.z1 - 2; z += 15) D.add(P.galv, rodGeo(H.x0 - 0.1, y + 0.1, z + 0.45, H.x0 - 0.1, top + 0.2, z + 0.45, 0.06, 6));
  for (let x = H.x0 + 6; x < H.x1 - 2; x += 14) D.add(P.galv, rodGeo(x, y + 0.1, H.z1 + 0.1, x, top + 0.2, H.z1 + 0.1, 0.06, 6));
  for (let z = H.z0 + 5; z < H.z1 - 3; z += 9) {
    D.add(P.galv, rodGeo(H.x1 + 0.1, y + 0.1, z, H.x1 + 0.1, top + 0.2, z, 0.06, 6));
    D.box(P.dark, H.x1 + 0.04, y + 2.6, z + 3.2, 0.06, 1.2, 1.6);
    for (let k = 0; k < 6; k++) D.box(P.galv, H.x1 + 0.08, y + 2.1 + k * 0.2, z + 3.2, 0.06, 0.04, 1.6);
  }
  const cz = (H.z0 + H.z1) / 2, lz = (H.z1 - H.z0) * S.lantern[1] / 2 - 0.3;
  for (const z of [cz - lz, cz + lz]) D.add(P.galv, rodGeo(cx, roofY + S.lantern[2], z, cx, roofY + S.lantern[2] + 1.6, z, 0.02, 4));
}
