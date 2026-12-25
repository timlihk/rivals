// Clutter with a purpose on the Headland Park terraces (desktop tiers only, no colliders,
// src/oceanpark_detail.js): what a park closed for the day leaves out. By each kiosk booth a folded A-frame
// board, a stack of plastic chairs and a crate of empties; by each maintenance crate group a pallet, traffic
// cones and a coiled hose. Every piece is knee-high or less (never reads as
// cover), turned and spaced by a seeded hash so no two groups repeat, and set only where the clearance test of
// src/oceanpark_spots.js allows.
import { cylGeo, place } from './geo.js';
import { oceanparkGround } from './oceanpark_ground.js';
import { opSpots } from './oceanpark_spots.js';
import { opPaint } from './oceanpark_look.js';
import { OP_FURNITURE as F, OP_PAINT } from './oceanpark_config.js';
import { OP_CLUTTER as K } from './oceanpark_geo_config.js';
import { placeProp } from './assets_props.js';

const CRATE_H = 0.3; // height of one scanned crate: the second stands on the first
const hash = (a, b) => { const s = Math.sin(a * 39.3 + b * 17.9) * 43758.5453; return s - Math.floor(s); };

function aFrame(D, M, P, x, y, z, ry) {
  const c = Math.cos(ry), s = Math.sin(ry);
  for (const k of [-1, 1]) D.box(opPaint(M, OP_PAINT.kiosk, 4), x + s * k * 0.17, y + 0.45, z + c * k * 0.17, 0.6, 0.88, 0.03, ry);
  D.box(P.dark, x, y + 0.9, z, 0.6, 0.04, 0.38, ry);
}

// A stack of scanned plastic chairs when their pack is loaded (group 'f4park'), else the stack built here.
function chairs(D, M, x, y, z, ry, n) {
  let got = 0;
  for (let k = 0; k < n; k++) got += placeProp(D.base, 'f4_chair', x, y + k * 0.085, z, { s: 1, ry: ry + k * 0.02 }) ? 1 : 0;
  if (got) return;
  const col = opPaint(M, OP_PAINT.ride, 4);
  for (let k = 0; k < n; k++) D.box(col, x, y + 0.42 + k * 0.06, z, 0.46, 0.05, 0.46, ry + k * 0.03);
  D.box(col, x, y + 0.2, z, 0.42, 0.4, 0.42, ry);
  D.box(col, x - Math.cos(ry) * 0.21, y + 0.7 + n * 0.03, z + Math.sin(ry) * 0.21, 0.04, 0.5, 0.44, ry);
}

function cone(D, M, P, x, y, z) {
  D.box(P.dark, x, y + 0.015, z, 0.36, 0.03, 0.36);
  D.add(opPaint(M, OP_PAINT.ride, 0), place(cylGeo(0.03, 0.15, 0.62, 6), x, y + 0.34, z));
  D.add(P.signText, place(cylGeo(0.075, 0.105, 0.1, 6), x, y + 0.4, z));
}

function hose(D, M, x, y, z) {
  const col = opPaint(M, OP_PAINT.canopy, 3);
  for (let k = 0; k < 4; k++) D.add(col, place(cylGeo(0.34 - k * 0.02, 0.34 - k * 0.02, 0.035, 14, true), x, y + 0.02 + k * 0.035, z));
}

function pallet(D, P, x, y, z, ry) {
  D.box(P.hoist, x, y + 0.13, z, 1.2, 0.03, 1.0, ry);
  for (const k of [-0.45, 0, 0.45]) D.box(P.hoist, x + Math.sin(ry) * k, y + 0.06, z + Math.cos(ry) * k, 1.2, 0.1, 0.1, ry);
}

function empties(D, M, x, y, z, ry) {
  if (placeProp(D.base, 'sc_crate_b', x, y, z, { s: 1, ry })) { placeProp(D.base, 'sc_crate_b', x + 0.04, y + CRATE_H, z, { s: 1, ry: ry + 0.2 }); return; }
  D.box(opPaint(M, OP_PAINT.kiosk, 1), x, y + 0.15, z, 0.5, 0.3, 0.35, ry);
  D.box(opPaint(M, OP_PAINT.kiosk, 3), x + 0.05, y + 0.45, z, 0.5, 0.3, 0.35, ry + 0.2);
}

// True when no collider (crate, bench, kiosk, planter) reaches into the box of radius r at (x, z) up to 1.2 m.
const clear = (cols, x, y, z, r) => !cols.some((c) =>
  c.maxY > y + 0.05 && c.minY < y + 1.2 && c.maxX > x - r && c.minX < x + r && c.maxZ > z - r && c.minZ < z + r);

// First free spot on a seeded ring round (x, z), or null.
function near(S, g, cols, x, z, r0, seed) {
  for (let k = 0; k < 10; k++) {
    const a = hash(seed, k) * Math.PI * 2, d = r0 + hash(k, seed) * K.spread;
    const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
    if (S.free(px, pz, K.clear) && clear(cols, px, g.groundY(px, pz), pz, K.clear)) return [px, pz];
  }
  return null;
}

export function buildClutter(D, M, P) {
  const g = oceanparkGround(), S = opSpots(), at = (p) => g.groundY(p[0], p[1]), cols = D.base.colliders;
  const spot = (x, z, r0, seed) => near(S, g, cols, x, z, r0, seed);
  let n = 0;
  F.kiosks.forEach(([kx, kz], i) => {
    const groups = [(p, ry) => aFrame(D, M, P, p[0], at(p), p[1], ry), (p, ry) => chairs(D, M, p[0], at(p), p[1], ry, 3 + i % 3), (p, ry) => empties(D, M, p[0], at(p), p[1], ry)];
    groups.forEach((put, k) => { const p = spot(kx, kz, 2.9, i * 7 + k); if (p) { put(p, hash(i, k) * 6.28); n++; } });
  });
  const seen = [];
  F.crates.forEach(([cx, cz], i) => {
    if (seen.some(([sx, sz]) => Math.hypot(sx - cx, sz - cz) < 4)) return;
    seen.push([cx, cz]);
    const p = spot(cx, cz, 1.6, i + 40), q = spot(cx, cz, 2.2, i + 60), h = spot(cx, cz, 2.0, i + 80);
    if (p) { pallet(D, P, p[0], at(p), p[1], hash(i, 1) * 3.1); n++; }
    if (q) for (let k = 0; k < 2 + i % 2; k++) { const c = [q[0] + k * 0.55, q[1] + (k % 2) * 0.3]; cone(D, M, P, c[0], at(c), c[1]); n++; }
    if (h && i % 2 === 0) { hose(D, M, h[0], at(h), h[1]); n++; }
  });
  return n;
}
