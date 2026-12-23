// Ride structures of Headland Park, all generic procedural designs (NO real brand/ride copies, NO animals):
//   - a seaside carousel with striped conical canopy, brass poles & stylized boat/carriage seats;
//   - the swing tower with striped umbrella canopy & 16 double-chain chair swings;
//   - the overhead roller coaster on real A-frame steel support bents with a parked closed-day train;
//   - the landmark Ferris wheel in the south-east backdrop rising cleanly above the coastal ridge.
// Map data (c) OpenStreetMap contributors (ODbL).
import * as THREE from 'three';
import { beamGeo, rodGeo, cylGeo, boxGeo, place } from './geo.js';
import { oceanparkGround } from './oceanpark_ground.js';
import { opSpots } from './oceanpark_spots.js';
import { opPaint } from './oceanpark_look.js';
import { OP_RIDES as R, OP_PAINT } from './oceanpark_config.js';
import { castsIntoPlay } from './oceanpark_far.js';
import { lerp } from './mathx.js';
import { parkDetail } from './oceanpark_detail.js';
import { swingDetail, carouselDetail, catwalkSegment, bentDetail, carDetail } from './oceanpark_ride_detail.js';
import { OP_RIDE_DETAIL } from './oceanpark_geo_config.js';

// Catmull-Rom through pts ([x, y, z] ...), one point every `step` metres.
function smooth(pts, step) {
  const out = [], P = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i + 1 < pts.length; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    const n = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      out.push([0, 1, 2].map((a) => 0.5 * (2 * p1[a] + (p2[a] - p0[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * t3)));
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// Striped conical canopy built from alternating pie-wedge triangles (2 colours, crisp fairground read).
function stripedCanopy(b, matA, matB, x, y, z, r, h, wedges = 12) {
  const addWedges = (mat, parity) => {
    const pos = [], nor = [], uv = [];
    for (let i = parity; i < wedges; i += 2) {
      const a0 = (i / wedges) * Math.PI * 2, a1 = ((i + 1) / wedges) * Math.PI * 2, am = (a0 + a1) / 2;
      const p0 = [x + Math.cos(a0) * r, y, z + Math.sin(a0) * r];
      const p1 = [x + Math.cos(a1) * r, y, z + Math.sin(a1) * r];
      const apex = [x, y + h, z];
      const slopeLen = Math.hypot(r, h), ny = r / slopeLen, nr = h / slopeLen;
      const nx = Math.cos(am) * nr, nz = Math.sin(am) * nr;
      // Outward/upward winding: (p1 - apex) x (p0 - apex)
      for (const p of [apex, p1, p0]) { pos.push(p[0], p[1], p[2]); nor.push(nx, ny, nz); uv.push(p[0] * 0.25, p[2] * 0.25); }
      // Underside soffit so canopy looks solid from below
      for (const p of [apex, p0, p1]) { pos.push(p[0], p[1] - 0.04, p[2]); nor.push(0, -1, 0); uv.push(0, 0); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    b.add(mat, g);
  };
  addWedges(matA, 0);
  addWedges(matB, 1);
}

// 1. Generic Seaside Carousel: stepped round deck, central column, striped conical canopy with valance
//    and brass spire, 10 vertical brass poles, and stylized miniature boats/carriages (strictly NO animals).
function carousel(b, M, P) {
  const g = oceanparkGround(), C = R.carousel, y = g.groundY(C.x, C.z);
  const red = opPaint(M, OP_PAINT.ride, 0), cream = opPaint(M, OP_PAINT.ride, 4);
  const blue = opPaint(M, OP_PAINT.ride, 1), gold = opPaint(M, OP_PAINT.ride, 2), teal = opPaint(M, OP_PAINT.ride, 3);
  // Stepped circular base deck + ornamental rim
  b.add(P.kerb, place(cylGeo(C.r + 0.55, C.r + 0.7, 0.2, 24), C.x, y + 0.1, C.z));
  b.add(P.hoist, place(cylGeo(C.r, C.r + 0.08, C.deckH, 24), C.x, y + C.deckH / 2 + 0.06, C.z));
  b.collider(C.x - C.r * 0.85, y, C.z - C.r * 0.85, C.x + C.r * 0.85, y + C.deckH + 0.04, C.z + C.r * 0.85, { surface: 'wood' });
  // Central ornate fluted column with brass trim rings (solid cover in the middle of the carousel)
  const colY = y + C.deckH, colH = C.h - C.deckH;
  b.add(cream, place(cylGeo(0.95, 1.05, colH, 16), C.x, colY + colH / 2, C.z));
  for (const ry of [0.25, colH * 0.5, colH - 0.3]) b.add(P.brass, place(cylGeo(1.06, 1.06, 0.14, 16), C.x, colY + ry, C.z));
  b.collider(C.x - 1.0, y, C.z - 1.0, C.x + 1.0, y + C.h, C.z + 1.0, { surface: 'concrete' });
  // Striped conical canopy roof + scalloped valance rim + finial spire
  const eaveY = y + C.h;
  stripedCanopy(b, red, cream, C.x, eaveY, C.z, C.r + 0.65, C.roofH, 12);
  b.add(gold, place(cylGeo(C.r + 0.68, C.r + 0.68, 0.42, 24), C.x, eaveY - 0.18, C.z));
  b.add(red, place(cylGeo(C.r + 0.72, C.r + 0.72, 0.1, 24), C.x, eaveY - 0.4, C.z));
  b.add(P.brass, place(cylGeo(0.06, 0.16, 1.5, 10), C.x, eaveY + C.roofH + 0.7, C.z));
  // 10 brass poles + stylized coastal carriages / miniature sailboats (NO animals!)
  const seatMats = [blue, red, gold, teal];
  for (let i = 0; i < C.poles; i++) {
    const a = (i / C.poles) * Math.PI * 2, pr = C.r * 0.74;
    const px = C.x + Math.cos(a) * pr, pz = C.z + Math.sin(a) * pr;
    b.add(P.brass, place(cylGeo(0.04, 0.04, colH, 8), px, colY + colH / 2, pz));
    const sy = colY + 0.75 + (i % 2) * 0.42;
    const mat = seatMats[i % seatMats.length];
    // Tangential carriage / boat hull facing along the spin direction
    const ry = -a;
    b.add(mat, place(boxGeo(0.62, 0.48, 1.32, 0.06), px, sy, pz, ry));
    b.add(cream, place(boxGeo(0.54, 0.28, 0.75, 0.04), px, sy + 0.34, pz, ry));
    b.add(P.brass, place(boxGeo(0.68, 0.06, 1.38, 0.01), px, sy + 0.24, pz, ry));
  }
  // Low perimeter safety stanchions round the deck (with two open entry gaps east/west)
  for (let i = 0; i < 16; i++) {
    if (i === 0 || i === 8) continue;
    const a = (i / 16) * Math.PI * 2, rr = C.r + 0.32;
    b.add(P.galv, place(cylGeo(0.04, 0.045, 0.92, 6), C.x + Math.cos(a) * rr, y + 0.56, C.z + Math.sin(a) * rr));
  }
  carouselDetail(parkDetail(b), M, P, C, y);
}

// 2. Swing Tower: stepped round plinth, tapered steel column with accent rings, striped umbrella canopy,
//    and 16 double-chain swings with contoured seats and safety bars.
function swingTower(b, M, P) {
  const g = oceanparkGround(), S = R.swing, y = g.groundY(S.x, S.z);
  const blue = opPaint(M, OP_PAINT.ride, 1), gold = opPaint(M, OP_PAINT.ride, 2);
  const red = opPaint(M, OP_PAINT.ride, 0), cream = opPaint(M, OP_PAINT.ride, 4), teal = opPaint(M, OP_PAINT.ride, 3);
  // Stepped circular plinth + central tapered steel column
  b.add(P.kerb, place(cylGeo(S.plinth * 0.52, S.plinth * 0.56, 0.45, 16), S.x, y + 0.225, S.z));
  b.collider(S.x - S.plinth * 0.48, y, S.z - S.plinth * 0.48, S.x + S.plinth * 0.48, y + 0.45, S.z + S.plinth * 0.48, { surface: 'stone' });
  b.add(P.galv, place(cylGeo(0.62, 0.95, S.h, 12), S.x, y + S.h / 2 + 0.35, S.z));
  b.collider(S.x - 0.85, y, S.z - 0.85, S.x + 0.85, y + S.h, S.z + 0.85, { surface: 'metal' });
  for (const ry of [2.5, 6.0, 9.5]) b.add(blue, place(cylGeo(0.88, 0.88, 0.35, 12), S.x, y + ry, S.z));
  // Striped umbrella crown canopy + valance ring + spire
  const topY = y + S.h + 0.2;
  stripedCanopy(b, blue, cream, S.x, topY, S.z, S.r, 2.4, 16);
  b.add(gold, place(cylGeo(S.r + 0.08, S.r + 0.08, 0.48, 24), S.x, topY - 0.16, S.z));
  b.add(red, place(cylGeo(S.r * 0.72, S.r * 0.96, 0.35, 24), S.x, topY - 0.45, S.z));
  b.add(P.brass, place(cylGeo(0.06, 0.2, 2.1, 8), S.x, topY + 3.2, S.z));
  // 16 double-chain hanging chair swings fanned slightly outward
  const seatCols = [red, gold, teal, blue];
  for (let i = 0; i < S.seats; i++) {
    const a = (i / S.seats) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), tx = -s, tz = c;
    const x0 = S.x + c * (S.r - 0.3), z0 = S.z + s * (S.r - 0.3);
    const x1 = S.x + c * (S.r + 1.45), z1 = S.z + s * (S.r + 1.45), y1 = topY - 6.2;
    for (const side of [-0.22, 0.22]) {
      b.add(P.galv, rodGeo(x0 + tx * side, topY - 0.35, z0 + tz * side, x1 + tx * side, y1 + 0.32, z1 + tz * side, 0.022, 4));
    }
    const mat = seatCols[i % seatCols.length];
    b.add(mat, place(boxGeo(0.55, 0.12, 0.52, 0.02), x1, y1, z1, -a));
    b.add(mat, place(boxGeo(0.12, 0.56, 0.52, 0.02), x1 - c * 0.24, y1 + 0.28, z1 - s * 0.24, -a));
    b.add(P.galv, place(boxGeo(0.05, 0.05, 0.54, 0.01), x1 + c * 0.22, y1 + 0.22, z1 + s * 0.22, -a));
    for (const side of [-0.24, 0.24]) {
      b.add(P.galv, place(boxGeo(0.48, 0.04, 0.04), x1 + tx * side, y1 + 0.22, z1 + tz * side, -a));
    }
  }
  swingDetail(parkDetail(b), M, P, S, y, topY);
}

// 3. Roller Coaster crossing overhead on real tubular steel A-frame support bents + static parked train.
function coaster(main0, M, P, hgt, far) {
  const g = oceanparkGround(), S = opSpots(), C = R.coaster, step = 5, ctrl = [];
  const tail = (list, from) => {
    let p = from;
    for (const [x, z, dy] of list) {
      const n = Math.max(1, Math.round(Math.hypot(x - p[0], z - p[2]) / step));
      for (let k = 1; k <= n; k++) { const px = lerp(p[0], x, k / n), pz = lerp(p[2], z, k / n); ctrl.push([px, hgt(px, pz) + lerp(p[3], dy, k / n), pz, 0]); }
      p = [x, 0, z, dy];
    }
  };
  const main = [];
  for (let x = C.main[0][0]; x < C.main[C.main.length - 1][0]; x += step) {
    let k = 0;
    while (k + 2 < C.main.length && x > C.main[k + 1][0]) k++;
    const t = (x - C.main[k][0]) / (C.main[k + 1][0] - C.main[k][0]);
    main.push([x, lerp(C.main[k][1], C.main[k + 1][1], t), C.z, 0]);
  }
  const last = C.main[C.main.length - 1];
  main.push([last[0], last[1], C.z, 0]);
  const west = [];
  tail(west, [C.main[0][0], C.main[0][1], C.z, C.main[0][1] - hgt(C.main[0][0], C.z)]);
  tail(ctrl, [last[0], last[1], C.z, last[1] - hgt(last[0], C.z)]);
  const pts = smooth([...west.reverse(), ...main, ...ctrl], C.step);
  const supportMat = M.paint(0.74, 0.77, 0.80);

  let next = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], c = pts[i + 1], dx = c[0] - a[0], dz = c[2] - a[2], L = Math.hypot(dx, dz) || 1;
    const b = castsIntoPlay(a[0], a[2]) || castsIntoPlay(c[0], c[2]) ? main0 : far;
    const sx = (-dz / L) * C.gauge / 2, sz = (dx / L) * C.gauge / 2;
    // Dual running rails + heavy tubular triangular-truss spine + crossties
    for (const s of [-1, 1]) b.add(P.track, beamGeo(a[0] + sx * s, a[1], a[2] + sz * s, c[0] + sx * s, c[1], c[2] + sz * s, 0.16, 0.16));
    b.add(P.galv, rodGeo(a[0], a[1] - 0.52, a[2], c[0], c[1] - 0.52, c[2], 0.22, 6));
    b.add(P.galv, beamGeo(a[0] - sx, a[1] - 0.12, a[2] - sz, a[0] + sx, a[1] - 0.12, a[2] + sz, 0.10, 0.12));
    for (const s of [-1, 1]) b.add(P.galv, rodGeo(a[0], a[1] - 0.52, a[2], a[0] + sx * s, a[1] - 0.1, a[2] + sz * s, 0.05, 4));
    catwalkSegment(parkDetail(b), P, a, c, sx, sz, i % OP_RIDE_DETAIL.walkPost === 0);
    if (i < next) continue;
    next = i + Math.round(C.supportStep / C.step);
    // Real A-frame tubular steel support bent anchored into a concrete footing pad
    for (let k = i; k < Math.min(i + 5, pts.length); k++) {
      const [x, y, z] = pts[k], inside = g.inPlay(x, z);
      const gy = inside ? g.groundY(x, z) : hgt(x, z), h = y - 0.55 - gy;
      if (h < 1.5) break;
      const freeSpot = inside ? S.free(x, z, 0.85) : true;
      if (!freeSpot && k < Math.min(i + 4, pts.length) - 1) continue;
      // Footing pad + A-frame twin angled cylindrical legs + horizontal tie beam
      const spread = Math.min(2.6, h * 0.16), nx = -dz / L, nz = dx / L;
      b.box(P.kerb, x + nx * spread, gy + 0.25, z + nz * spread, 1.0, 0.5, 1.0, { collide: false });
      b.box(P.kerb, x - nx * spread, gy + 0.25, z - nz * spread, 1.0, 0.5, 1.0, { collide: false });
      b.add(supportMat, rodGeo(x + nx * spread, gy + 0.4, z + nz * spread, x + nx * 0.45, y - 0.55, z + nz * 0.45, 0.28, 7));
      b.add(supportMat, rodGeo(x - nx * spread, gy + 0.4, z - nz * spread, x - nx * 0.45, y - 0.55, z - nz * 0.45, 0.28, 7));
      b.add(supportMat, beamGeo(x - nx * 0.6, y - 0.55, z - nz * 0.6, x + nx * 0.6, y - 0.55, z + nz * 0.6, 0.35, 0.35));
      if (h > 6) {
        const my = gy + h * 0.52, ms = lerp(spread, 0.45, 0.52);
        b.add(supportMat, rodGeo(x - nx * ms, my, z - nz * ms, x + nx * ms, my, z + nz * ms, 0.14, 5));
      }
      if (inside && freeSpot) b.collider(x - 0.45, gy, z - 0.45, x + 0.45, y, z + 0.45, { surface: 'metal' });
      bentDetail(parkDetail(b), P, x, z, nx, nz, spread, gy, y - 0.55);
      break;
    }
  }
  // Static 4-car coaster train parked near the crest (closed for the day)
  const b = main0, carMat = opPaint(M, OP_PAINT.ride, 2), trimMat = opPaint(M, OP_PAINT.ride, 1);
  const crestIdx = pts.findIndex((p) => p[0] > -64 && Math.abs(p[2] - C.z) < 1);
  if (crestIdx > 3) {
    for (let k = 0; k < 4; k++) {
      const p = pts[crestIdx + k], q = pts[Math.min(pts.length - 1, crestIdx + k + 1)];
      const ry = Math.atan2(-(q[2] - p[2]), q[0] - p[0]);
      b.add(P.dark, place(boxGeo(1.5, 0.22, 1.12, 0.02), p[0], p[1] + 0.12, p[2], ry));
      b.add(carMat, place(boxGeo(1.85, 0.62, 1.24, 0.08), p[0], p[1] + 0.42, p[2], ry));
      b.add(trimMat, place(boxGeo(1.5, 0.28, 1.28, 0.04), p[0], p[1] + 0.72, p[2], ry));
      b.add(P.dark, place(boxGeo(0.7, 0.42, 0.96, 0.03), p[0], p[1] + 0.85, p[2], ry));
      carDetail(parkDetail(b), P, p, ry);
    }
  }
}

// 4. Landmark Ferris Wheel in the south-east backdrop rising proudly above the headland ridge.
function bigWheel(b, M, P, hgt) {
  const W = R.wheel, gy = hgt(W.x, W.z), hy = gy + W.hub, th = Math.atan2(W.x, W.z);
  const ax = [Math.sin(th), Math.cos(th)], ux = [Math.cos(th), -Math.sin(th)];
  const at = (u, v, y) => [W.x + ux[0] * u + ax[0] * v, y, W.z + ux[1] * u + ax[1] * v];
  const rimCol = opPaint(M, OP_PAINT.ride, 4), hubCol = opPaint(M, OP_PAINT.ride, 0);
  const rim = (r, tube, v, mat) => {
    const t = new THREE.TorusGeometry(r, tube, 6, 48);
    t.rotateY(th);
    b.add(mat, place(t, W.x + ax[0] * v, hy, W.z + ax[1] * v));
  };
  // Twin outer rims + inner structural ring + 16 radial steel spokes
  for (const v of [-1.45, 1.45]) {
    rim(W.r, 0.26, v, rimCol);
    rim(W.r * 0.74, 0.16, v, P.galv);
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2, p = at(Math.cos(a) * W.r, v, hy + Math.sin(a) * W.r), q = at(0, v, hy);
      b.add(P.galv, rodGeo(q[0], q[1], q[2], p[0], p[1], p[2], 0.09, 5));
    }
  }
  // 20 windowed passenger gondolas suspended from crossbars between the twin rims
  for (let k = 0; k < W.cabins; k++) {
    const a = (k / W.cabins) * Math.PI * 2;
    const cx = Math.cos(a) * W.r, cy = hy + Math.sin(a) * W.r;
    const pL = at(cx, -1.45, cy), pR = at(cx, 1.45, cy), p = at(cx, 0, cy);
    b.add(P.galv, rodGeo(pL[0], pL[1], pL[2], pR[0], pR[1], pR[2], 0.08, 4));
    b.add(P.galv, rodGeo(p[0], p[1], p[2], p[0], p[1] - 0.58, p[2], 0.07, 4));
    b.add(opPaint(M, OP_PAINT.ride, k), place(boxGeo(1.75, 1.1, 1.65, 0.12), p[0], p[1] - 1.9, p[2], th));
    b.add(P.dark, place(boxGeo(1.68, 1.04, 1.58, 0.08), p[0], p[1] - 1.05, p[2], th));
    b.add(rimCol, place(boxGeo(1.82, 0.18, 1.72, 0.04), p[0], p[1] - 0.56, p[2], th));
  }
  // Central hub + heavy twin A-frame support legs grounded into hillside footings
  b.add(hubCol, rodGeo(...at(0, -2.4, hy), ...at(0, 2.4, hy), 0.85, 12));
  for (const u of [-1, 1]) for (const v of [-1, 1]) {
    const base = at(u * W.r * 0.62, v * 4.2, gy - 4.0);
    b.add(P.galv, rodGeo(base[0], base[1], base[2], ...at(0, v * 2.1, hy), 0.52, 7));
  }
}

// Adds the carousel, swing tower, roller coaster and backdrop Ferris wheel to WorldBuilder b.
export function buildRides(b, M, P, hgt, far = b) {
  carousel(b, M, P);
  swingTower(b, M, P);
  coaster(b, M, P, hgt, far);
  bigWheel(far, M, P, hgt);
}
