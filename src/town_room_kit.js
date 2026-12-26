// What makes Old Town's eight houses read as lived in (desktop tiers): curtains drawn back at every window, a side
// table with chairs and a picture downstairs, a made bed upstairs, a pattern on the rug. All of it stands against
// a wall or lies on the floor and is drawn only: nothing to hide behind and nothing to bump into, as with the
// dresser and wardrobe (src/town_rooms.js), and a shot passes through it.
import * as THREE from 'three';
import { boxGeo } from './geo.js';
import { turnProfile } from './town_shapes.js';
import { registryOf } from './destruct_registry.js';
import { townModel, townLit } from './town_models.js';

// Sizes in metres. rug: [border, band, field] per rug; cloth: curtain linens; blanket: bed covers.
// span: the clear wall a piece needs.
export const ROOM = Object.freeze({
  rug: Object.freeze([[0x5e2f2a, 0xc9b48f, 0x8d4a3a], [0x2f3f4c, 0xc8b995, 0x6e5142], [0x4a3524, 0xcdbb98, 0x7c6a48]]),
  linen: 0xe6dfcf,
  blanket: Object.freeze([0x6f7f8c, 0x8c5a48, 0x7c8466]),
  curtain: Object.freeze({ over: 0.14, under: 0.2, strip: 0.05, folds: 6, beside: 0.08 }),
  table: Object.freeze({ span: 2.2, w: 1.4, d: 0.44, h: 0.76 }),
  bed: Object.freeze({ span: 2.5, l: 1.95, d: 0.86 }),
  picture: Object.freeze([0x9a6f5c, 0xabab93, 0x7d8a8c, 0xd0bba2]),
});
const cloth = (M, c) => M.surface('plaster', c);
// one plain off-white linen for every curtain (a material of its own: the plaster's stains made boards of them)
const linens = new WeakMap();
function linen(M) {
  if (!linens.has(M)) { const m = M.plain('curtain linen', ROOM.linen, { roughness: 0.96 }); townLit(m); linens.set(M, m); }
  return linens.get(M);
}

// Curtains on an iron rod, drawn back either side of the window `op` (F: the room's wall face, centred on it).
export function curtains(F, M, op, y0, seed) {
  const C = ROOM.curtain, top = y0 + op.y + op.h + C.over, h = op.h + C.over + C.under, mat = linen(M);
  const reach = op.w / 2 + C.beside + C.folds * C.strip;
  F.rod(M.iron, [-reach - 0.06, top + 0.03, 0.07], [reach + 0.06, top + 0.03, 0.07], 0.011);
  // each curtain hangs in folds: narrow strips, alternately nearer and further, the hem a little uneven
  for (const s of [-1, 1]) for (let i = 0; i < C.folds; i++) {
    const hem = 0.025 * ((seed + i) % 3);
    F.box(mat, s * (op.w / 2 + C.beside + (i + 0.5) * C.strip), top - (h - hem) / 2, 0.04 + (i % 2) * 0.028, C.strip * 1.04, h - hem, 0.02);
  }
}

function picture(F, M, u, y, seed, w = 0.62, h = 0.46) {
  F.box(M.darkWood, u, y, 0.02, w, h, 0.035);
  F.box(M.surface('plaster', ROOM.picture[seed % ROOM.picture.length]), u, y, 0.04, w - 0.1, h - 0.1, 0.006);
  F.box(M.surface('plaster', ROOM.picture[(seed + 2) % ROOM.picture.length]), u - w * 0.08, y - h * 0.12, 0.044, w * 0.4, h * 0.3, 0.004);
}

// A side table against the wall with a bottle, a jug and a bowl on it, a chair or two beside it, a picture above.
export function sideTable(F, M, A, y0, seed, span) {
  const b = F.base, T = ROOM.table, top = M.surface('timber', seed % 2 ? 0xb08e68 : 0x9a7a58), s = seed % 2 ? 1 : -1;
  F.add(top, boxGeo(T.w, 0.04, T.d + 0.02, 0.008), 0, y0 + T.h, T.d / 2 + 0.03);
  F.box(M.darkWood, 0, y0 + T.h - 0.075, T.d / 2 + 0.03, T.w - 0.12, 0.09, T.d - 0.1);
  for (const su of [-1, 1]) for (const k of [0.07, T.d - 0.01]) F.box(M.darkWood, su * (T.w / 2 - 0.06), y0 + (T.h - 0.02) / 2, k, 0.05, T.h - 0.02, 0.05);
  const y = y0 + T.h + 0.02;
  F.add(A.glass, turnProfile([[0.04, 0], [0.045, 0.02], [0.045, 0.17], [0.018, 0.24], [0.018, 0.3]], 8), -0.42 * s, y, 0.2);
  F.add(A.honey, turnProfile([[0.035, 0], [0.04, 0.015], [0.04, 0.1], [0.02, 0.15], [0.02, 0.19]], 8), -0.3 * s, y, 0.3);
  const reg = registryOf(b);
  const jug = () => F.add(A.slip, turnProfile([[0.05, 0], [0.08, 0.05], [0.085, 0.14], [0.05, 0.21], [0.058, 0.25]], 10), 0.12 * s, y, 0.22);
  const bowl = () => F.add(A.slip, turnProfile([[0.07, 0], [0.12, 0.07], [0.13, 0.09], [0.12, 0.09]], 10), 0.42 * s, y, 0.24);
  for (const draw of [jug, bowl]) { if (reg) reg.decor('crockery', reg.capture(draw)); else draw(); }
  const sides = span > 3.3 ? [-1, 1] : span > 2.5 ? [s] : [];
  for (const su of sides) {
    const [x, , z] = F.point(su * (T.w / 2 + 0.36), 0, 0.31);
    if (!townModel(b, 'town_chair', x, y0, z, { s: 0.95, ry: F.angle + su * (0.5 + 0.2 * ((seed >> 1) % 2)) })) {
      // the single-file page has no model: a plain stool
      F.box(M.darkWood, su * (T.w / 2 + 0.36), y0 + 0.44, 0.3, 0.34, 0.035, 0.34);
      for (const [du, dk] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) F.box(M.darkWood, su * (T.w / 2 + 0.36) + du * 0.13, y0 + 0.21, 0.3 + dk * 0.13, 0.035, 0.42, 0.035);
    }
  }
  picture(F, M, 0.1 * s, y0 + 1.62, seed);
  if (span > 2.9) picture(F, M, 0.1 * s - s * 0.7, y0 + 1.55, seed + 1, 0.34, 0.42);
}

// A made bed along the wall: timber head and foot, mattress, a blanket turned back, a pillow; a stool beside it.
export function bed(F, M, y0, seed, span) {
  const b = F.base, B = ROOM.bed, s = seed % 2 ? 1 : -1, L = B.l, D = B.d, mid = D / 2 + 0.03;
  const linen = cloth(M, 0xded5c2), cover = cloth(M, ROOM.blanket[seed % ROOM.blanket.length]);
  F.box(M.darkWood, -s * (L / 2 - 0.03), y0 + 0.55, mid, 0.06, 1.1, D);
  F.box(M.darkWood, -s * (L / 2 - 0.03), y0 + 1.12, mid, 0.09, 0.06, D + 0.04);
  F.box(M.darkWood, s * (L / 2 - 0.03), y0 + 0.36, mid, 0.06, 0.72, D);
  for (const k of [0.05, D + 0.01]) F.box(M.darkWood, 0, y0 + 0.3, k, L - 0.1, 0.15, 0.04);
  F.add(linen, boxGeo(L - 0.14, 0.2, D - 0.06, 0.04), 0, y0 + 0.47, mid);
  F.add(cover, boxGeo(L * 0.62, 0.215, D - 0.03, 0.04), s * L * 0.17, y0 + 0.478, mid);
  F.add(linen, boxGeo(0.15, 0.03, D - 0.05, 0.012), -s * L * 0.13, y0 + 0.59, mid);
  F.add(linen, boxGeo(0.36, 0.11, 0.58, 0.045), -s * (L / 2 - 0.3), y0 + 0.585, mid);
  picture(F, M, -s * 0.2, y0 + 1.72, seed + 1, 0.5, 0.4);
  if (span > L + 0.9) {
    const [x, , z] = F.point(s * (L / 2 + 0.36), 0, 0.3);
    if (townModel(b, 'town_stool', x, y0, z, { s: 1, ry: seed })) F.box(cloth(M, 0x6e5142), s * (L / 2 + 0.36), y0 + 0.47, 0.3, 0.16, 0.03, 0.22);
  }
}

// The rug's pattern: a medallion with its heart, two small lozenges along the length, a fringe at each end.
export function rugPattern(b, M, x, y, z, turn, R) {
  const lozenge = (c, size, dx, dz, lift) => b.add(M.surface('plaster', c), new THREE.BoxGeometry(size, 0.004, size).rotateY(Math.PI / 4).translate(x + dx, y + lift, z + dz));
  const long = turn[0] > turn[1];
  lozenge(R[1], 0.4, 0, 0, 0.009); lozenge(R[0], 0.22, 0, 0, 0.0105);
  for (const e of [-1, 1]) {
    const o = e * (long ? turn[0] : turn[1]) * 0.3;
    lozenge(R[1], 0.18, long ? o : 0, long ? 0 : o, 0.009);
    const f = e * ((long ? turn[0] : turn[1]) / 2 + 0.025);
    b.add(M.surface('plaster', 0xcfc3a6), new THREE.BoxGeometry(long ? 0.05 : turn[0] - 0.04, 0.004, long ? turn[1] - 0.04 : 0.05).translate(x + (long ? f : 0), y + 0.004, z + (long ? 0 : f)));
  }
}
