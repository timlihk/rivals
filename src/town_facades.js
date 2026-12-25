// Joinery, shop fascias and the domestic detail on the playable houses. These
// fittings sit alongside actual openings, leaving the lintel and sill clear.
import * as THREE from 'three';
import { boxGeo, place, cylGeo } from './geo.js';
import { facade, wallFace, turnProfile } from './town_shapes.js';
import { inscription } from './town_graphics.js';
import { lightDecor, registryOf } from './destruct_registry.js';

import { flowerRail, windowSurround } from './town_stonework.js';

const timberColors = [0x8eab99, 0x788880, 0x9baba9, 0xa2917d];
export const SHUTTER_GAP = Object.freeze([0.075, 0.085, 0.08]), SHUTTER_SLAT = 0.1; // the gap's tone; slat width (m) on a 0.102 m pitch
const shutter = lightDecor('shutter', function shutter(F, M, u, y, w, h, paint, close = false) {
  const d = close ? 0.067 : 0.079;
  // Behind the louvres is shadow, not a board: the old timber backing showed between the slats as a red-brown
  // panel in sun and the leaf read as brickwork in a green frame (round 4).
  F.box(M.paint(...SHUTTER_GAP), u, y, d * 0.47, w, h, 0.052);
  for (const s of [-1, 1]) {
    F.box(paint, u + s * (w / 2 - 0.037), y, d, 0.073, h, 0.041);
    F.box(paint, u, y + s * (h / 2 - 0.032), d, w, 0.064, 0.041);
  }
  // Extruded, sloping louvres catch fine highlights at grazing angles.
  const n = Math.floor((h - 0.12) / 0.102);
  for (let i = 0; i < n; i++) {
    const g = new THREE.PlaneGeometry(w - 0.12, SHUTTER_SLAT).rotateX(-0.61);
    F.add(paint, g, u, y - h / 2 + 0.12 + (i * (h - 0.17)) / n, d * 0.94);
  }
  for (const s of [-1, 1]) F.box(M.iron, u - w * 0.32, y + s * h * 0.33, d + 0.018, 0.071, 0.034, 0.015);
});
export function dressedOpenings(b, M, side, face, ops, y0, paint) {
  for (const op of ops) {
    const F = wallFace(b, side, face, op.c),
      yb = y0 + op.y;
    if (op.y === 0) {
      for (const s of [-1, 1]) F.box(M.dressed, s * (op.w / 2 + 0.091), op.h / 2, 0.038, 0.15, op.h, 0.1);
      F.box(M.dressed, 0, op.h + 0.095, 0.068, op.w + 0.47, 0.18, 0.17);
      F.box(M.dressed, 0, op.h + 0.215, 0.085, op.w + 0.59, 0.066, 0.21);
      continue;
    }
    const y = yb + op.h / 2;
    for (const s of [-1, 1]) F.box(M.dressed, s * (op.w / 2 + 0.058), y, 0.043, 0.092, op.h + 0.06, 0.09);
    F.box(M.dressed, 0, yb - 0.056, 0.085, op.w + 0.28, 0.1, 0.21);
    F.box(M.dressed, 0, yb + op.h + 0.06, 0.062, op.w + 0.28, 0.105, 0.15);
    const mat = paint || M.surface('joinery', timberColors[Math.abs(Math.round(face)) % 4]);
    if (y0 > 0 || Math.round(op.c * 3) % 3 !== 0) {
      for (const s of [-1, 1]) shutter(F, M, s * (op.w / 2 + 0.38), y, 0.52, op.h + 0.03, mat);
    }
  }
}
// Muntins and shaded sash/casement rebates on the *closed* buildings only.
export function closedWindow(b, M, side, face, c, y, seed, near) {
  const F = wallFace(b, side, face, c),
    wood = M.darkWood;
  windowSurround(F, M, y, seed, near);
  if (y > 3 && (Math.abs(seed)%5 === 1)) flowerRail(F,M,y-.68);
  for (const s of [-1, 1]) {
    F.box(wood, s * 0.516, y, 0.051, 0.065, 1.4, 0.083);
    F.box(wood, 0, y + s * 0.668, 0.049, 1.085, 0.072, 0.078);
  }
  F.box(wood, 0, y, 0.06, 0.038, 1.28, 0.05);
  F.box(wood, 0, y + 0.2, 0.06, 1, 0.037, 0.05);
  if (near) F.box(M.dressed, 0, y - 0.743, 0.079, 1.28, 0.095, 0.2);
  if (near && seed % 3 === 0) F.box(M.dressed, 0, y + 0.741, 0.069, 1.26, 0.107, 0.17);
  if(near && Math.abs(seed)%4 === 1) herbs(F,M,y-.70,seed);
  if (near && seed % 3 !== 2) {
    // Shutters as they are left: both closed over the window, one leaf shut, or folded back at their own angles.
    const paint = M.surface('joinery', timberColors[Math.abs(seed) % 4]), state = Math.abs(seed * 7 + Math.round(y)) % 6;
    for (const s of [-1,1]) {
      const shut = state === 0 || (state === 1 && s < 0);
      const angle = shut ? Math.PI - 0.06 - 0.08 * (s > 0 ? 1 : 0) : s * 0 + (0.16 + ((Math.abs(seed) + (s > 0 ? 2 : 0)) % 4) * 0.27);
      const [hx,,hz] = F.point(s*.696,0,.115);
      const leaf = facade(b,hx,hz,F.angle-s*angle);
      shutter(leaf,M,s*.24,y,.48,1.35,paint);
    }
  } else if (!near && seed % 2 === 0) {
    // the far rows: a board with six sloping louvres to each leaf, standing a little off the wall
    const paint = M.surface('joinery', timberColors[Math.abs(seed) % 4]);
    for (const s of [-1, 1]) {
      const [hx,,hz] = F.point(s*.57,0,.05), leaf = facade(b,hx,hz,F.angle-s*(0.12+0.3*(Math.abs(seed)%3)));
      leaf.box(paint, s * 0.215, y, 0.02, 0.43, 1.32, 0.04);
      for (let i = 0; i < 6; i++) leaf.add(paint, new THREE.PlaneGeometry(0.34, 0.15).rotateX(-0.6), s * 0.215, y - 0.52 + i * 0.208, 0.062);
    }
  }
}
// Hand-thrown terracotta trough, with a recessed soil bed and separate leaf clusters.
const herbs = lightDecor('pot', function herbs(F,M,y,seed) {
  const pot=M.surface('plaster',0xb87858), soil=M.darkWood, green=M.paint(.32,.41,.19);
  F.box(pot,.09,y+.069,.16,.63,.146,.19);
  F.box(soil,.09,y+.147,.16,.57,.018,.146);
  for (let k=0;k<11;k++) {
    const u=.09+.245*Math.sin(k*2.4+seed), depth=.16+.052*Math.cos(k*1.81);
    const sprig=new THREE.IcosahedronGeometry(.077,0).scale(.75,1.32,.78);
    sprig.rotateZ(Math.sin(k+seed)*.40);
    F.add(green,sprig,u,y+.196+.034*Math.cos(k*2.9),depth);
  }
});
function shopLamp(F, M, u, y) {
  F.box(M.iron, u, y, 0.044, 0.15, 0.29, 0.077);
  F.rod(M.iron, [u, y + 0.08, 0.06], [u, y + 0.21, 0.45], 0.022);
  F.rod(M.iron, [u, y + 0.21, 0.45], [u, y + 0.06, 0.48], 0.016);
  F.add(
    M.iron,
    turnProfile(
      [
        [0.045, 0],
        [0.215, -0.072],
        [0.224, -0.055],
        [0.061, 0.024],
      ],
      16
    ),
    u,
    y + 0.044,
    0.48
  );
  const reg = registryOf(F);
  if (reg) reg.decor('lampFit', reg.capture(() => F.add(M.lampLit, new THREE.SphereGeometry(0.06, 8, 6), u, y - 0.041, 0.48)));
  else F.add(M.lampLit, new THREE.SphereGeometry(0.06, 8, 6), u, y - 0.041, 0.48);
}
function sign(F, b, M, key, u, y, w, h, depth = 0.095) {
  F.box(M.darkWood, u, y, depth / 2, w + 0.07, h + 0.066, depth);
  inscription(b, key, ...F.point(u, y, depth + 0.005), w, h, F.angle);
}
export function houseTrim(b, M, x, z, w, d, m, index) {
  const a = m > 0 ? Math.PI : 0;
  const F = facade(b, x, z - (m * d) / 2, a);
  const key = ['drogheria', 'fiori', 'vino', 'forno'][index];
  sign(F, b, M, m < 0 && index === 3 ? 'vino' : key, 0, 2.83, w * 0.56, 0.47);
  for (const s of [-1, 1]) shopLamp(F, M, s * w * 0.219, 3.16);
  sign(F, b, M, index === 3 ? 'piazza' : 'via2', w * 0.37, 2.69, 0.94, 0.35, 0.042);
  for (const s of [-1, 1]) {
    F.box(M.iron, s * (w * 0.5 - 0.34), 3.38, 0.052, 0.074, 0.11, 0.092);
    F.rod(M.iron, [s * (w * 0.5 - 0.34), 3.38, 0.062], [s * (w * 0.5 - 0.34), 6.5, 0.06], 0.014);
  }
  // Exposed ceiling joists end at the upstairs floor, away from the stairwell.
  const iw = w - 1.99,
    dx = m * 0.53;
  for (let j = 0; j < 5; j++) {
    const zz = z + ((j - 2) * (d - 0.65)) / 5;
    b.box(M.darkWood, x + dx, 2.91, zz, iw, 0.15, 0.15, { collide: false });
    b.box(M.wood, x, 6.06, zz, w - 0.63, 0.17, 0.13, { collide: false });
  }
  const doorSide = facade(b, x + (m * w) / 2, z, (m * Math.PI) / 2);
  sign(doorSide, b, M, 'via', d * 0.31, 2.92, 1.1, 0.36, 0.041);
  // Iron tie-rod plates in line with the floor joists.
  for (const s of [-1, 1]) {
    const fl = facade(b, x, z + (s * d) / 2, s > 0 ? 0 : Math.PI);
    for (const k of [-1, 1]) {
      fl.add(M.iron, cylGeo(0.101, 0.101, 0.021, 12).rotateX(Math.PI / 2), k * (w / 2 - 0.9), 3.43, 0.05);
      fl.add(M.bronze, cylGeo(0.03, 0.03, 0.045, 6).rotateX(Math.PI / 2), k * (w / 2 - 0.9), 3.43, 0.077);
    }
  }
}
export function streetLantern(b, M, x, z, h) {
  const p = [
    [0.23, 0],
    [0.25, 0.07],
    [0.21, 0.1],
    [0.19, 0.18],
    [0.135, 0.25],
    [0.123, 0.6],
    [0.09, 0.72],
    [0.087, 0.82],
    [0.075, 0.9],
    [0.051, h - 1.29],
    [0.105, h - 1.23],
    [0.115, h - 1.15],
    [0.071, h - 1.1],
  ];
  b.add(M.iron, place(turnProfile(p, 14), x, 0, z));
  for (const [r, y] of [
    [0.136, 0.4],
    [0.116, 0.74],
    [0.079, 1.25],
    [0.067, h - 1.53],
  ])
    b.add(M.bronze, place(cylGeo(r, r, 0.031, 12), x, y, z));
  const y = h - 0.72, reg = registryOf(b);
  if (reg) reg.decor('lampFit', reg.capture(() => b.add(M.lampLit, place(cylGeo(0.216, 0.126, 0.47, 6), x, y, z))));
  else b.add(M.lampLit, place(cylGeo(0.216, 0.126, 0.47, 6), x, y, z));
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3;
    const xx = Math.cos(a),
      zz = Math.sin(a);
    const g = cylGeo(0.013, 0.013, 0.5, 6)
      .rotateZ(-xx * 0.16)
      .rotateX(zz * 0.16);
    b.add(M.iron, place(g, x + xx * 0.173, y, z + zz * 0.173));
  }
  b.add(
    M.iron,
    place(
      turnProfile(
        [
          [0.076, 0],
          [0.151, 0.1],
          [0.149, 0.14],
        ],
        6
      ),
      x,
      y - 0.37,
      z
    )
  );
  b.add(
    M.iron,
    place(
      turnProfile(
        [
          [0.245, 0],
          [0.255, 0.044],
          [0.194, 0.089],
          [0.123, 0.188],
          [0.048, 0.204],
          [0.026, 0.28],
        ],
        6
      ),
      x,
      y + 0.229,
      z
    )
  );
  b.collider(x - 0.12, 0, z - 0.12, x + 0.12, h, z + 0.12, { surface: 'metal' });
}
