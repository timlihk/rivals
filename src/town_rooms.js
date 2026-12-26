// Oil bottles and pantry fittings mounted to uninterrupted stretches of wall.
// The selection uses the same door and window intervals as the collision shell.
import * as THREE from 'three';
import { turnProfile, wallFace } from './town_shapes.js';
import { inscription } from './town_graphics.js';
import { registryOf } from './destruct_registry.js';
import { townDresser, townBedroom, townLit, townFull } from './town_models.js';
import { ROOM, curtains, sideTable, bed, rugPattern } from './town_room_kit.js';

const reverse = { '+x': '-x', '-x': '+x', '+z': '-z', '-z': '+z' };
function roomStock(M) {
  if (Object.hasOwn(M, 'stock')) return M.stock;
  M.stock = {
    glass: M.plain('olive oil glass', 0x45553a, { roughness: 0.21, metalness: 0.21 }),
    honey: M.plain('amber glass', 0x735036, { roughness: 0.25, metalness: 0.18 }),
    slip: M.plain('salt glaze', 0xc3b596, { roughness: 0.39 }),
    cork: M.surface('timber', 0xd1b592),
  };
  // the room's daylight reaches the glass and glaze as it does the walls (they stood as black shapes on the shelf)
  for (const k of ['glass', 'honey', 'slip']) townLit(M.stock[k]);
  return M.stock;
}
export function pantry(b, M, side, face, a0, a1, ops, seed) {
  let start = a0,
    best = 0,
    centre = 0;
  for (const op of [...ops].sort((a, b) => a.c - b.c).concat({ c: a1, w: 0 })) {
    const end = op.c - op.w / 2,
      span = end - start;
    if (span > best) {
      best = span;
      centre = (start + end) * 0.5;
    }
    start = op.c + op.w / 2;
  }
  if (best < 1.36) return;
  const w = Math.min(2.66, best - 0.28),
    A = roomStock(M),
    inside = reverse[side];
  const F = wallFace(b, inside, face - (side[0] === '+' ? 1 : -1) * 0.3, centre);
  for (const s of [-1, 1]) F.box(M.darkWood, s * (w * 0.5 - 0.04), 1.73, 0.074, 0.081, 1.4, 0.14);
  const n = Math.max(3, Math.floor(w / 0.185));
  for (let row = 0; row < 3; row++) {
    const top = 1.09 + row * 0.44;
    F.box(M.wood, 0, top - 0.026, 0.091, w, 0.052, 0.19);
    for (let j = 0; j < n; j++) {
      if ((j + row + seed) % 7 === 0) continue;
      const u = ((j + 0.5 - n / 2) * (w - 0.15)) / n,
        kind = (j + row * 3 + seed) % 5;
      if (kind < 3) {
        const h = (kind === 1 ? 0.265 : 0.211) + (j % 3) * 0.008,
          r = kind === 0 ? 0.036 : 0.044;
        F.add(
          kind === 1 ? A.honey : A.glass,
          turnProfile(
            [
              [r * 0.79, 0],
              [r, 0.014],
              [r, h * 0.66],
              [r * 0.46, h * 0.83],
              [r * 0.4, h],
              [r * 0.47, h + 0.008],
            ],
            7
          ),
          u,
          top,
          0.115
        );
        F.add(A.cork, new THREE.CylinderGeometry(r * 0.38, r * 0.38, 0.031, 5), u, top + h + 0.015, 0.115);
        F.add(A.slip, new THREE.CylinderGeometry(r + 0.001, r + 0.001, h * 0.3, 7, 1, true), u, top + h * 0.34, 0.115);
      } else {
        const reg = registryOf(b), drawCrock = () => F.add(
          A.slip,
          turnProfile(
            [
              [0.034, 0],
              [0.049, 0.02],
              [0.066, 0.075],
              [0.063, 0.121],
              [0.048, 0.15],
              [0.042, 0.16],
              [0.039, 0.144],
            ],
            8
          ),
          u,
          top,
          0.095
        );
        if (reg) reg.decor('crockery', reg.capture(drawCrock)); else drawCrock();
      }
    }
  }
  F.box(M.darkWood, 0, 2.47, 0.07, w + 0.08, 0.2, 0.14);
  inscription(b, 'olive', ...F.point(0, 2.47, 0.145), w * 0.85, 0.18, F.angle);
}

// The longest stretch of a wall run (a0..a1) with no opening in it: { span, centre }.
export function clearSpan(a0, a1, ops) {
  let start = a0, span = 0, centre = 0;
  for (const op of [...ops].sort((a, b) => a.c - b.c).concat({ c: a1, w: 0 })) {
    const end = op.c - op.w / 2;
    if (end - start > span) { span = end - start; centre = (start + end) / 2; }
    start = op.c + op.w / 2;
  }
  return { span, centre };
}
// Furniture that stands against a wall and is drawn only (nothing to hide behind, nothing to bump into): a
// dresser with its plate rack downstairs, a wardrobe and a framed picture upstairs. y0: the floor.
export function furnish(b, M, side, face, a0, a1, ops, y0, seed) {
  const { span, centre } = clearSpan(a0 + 0.4, a1 - 0.4, ops);
  const inner = face - (side[0] === '+' ? 1 : -1) * 0.3, rich = townFull();
  if (rich) for (const op of ops) if (op.y > 0) curtains(wallFace(b, reverse[side], inner, op.c), M, op, y0, seed + Math.round(op.c * 3));
  if (span < 1.5) return;
  const A = roomStock(M), F = wallFace(b, reverse[side], inner, centre);
  const carcass = M.surface('timber', seed % 2 ? 0x90735f : 0xc3aa80);
  // one wall in three carries a different piece (desktop tiers): a side table with chairs downstairs, a bed upstairs
  if (rich && seed % 3 === 0 && span >= (y0 < 1 ? ROOM.table.span : ROOM.bed.span)) {
    if (y0 < 1) sideTable(F, M, A, y0, seed, span);
    else bed(F, M, y0, seed, span);
    return;
  }
  if (y0 < 1) {
    // the scanned cabinet where its model is there (src/town_models.js), else the box-built carcass
    const scanned = townDresser(F, y0, seed, span);
    if (!scanned) {
      F.box(carcass, 0, y0 + 0.46, 0.16, 1.24, 0.9, 0.3);
      F.box(M.wood, 0, y0 + 0.925, 0.17, 1.3, 0.035, 0.35);
    }
    for (const s of [-1, 1]) {
      if (!scanned) {
        F.box(M.darkWood, s * 0.3, y0 + 0.4, 0.314, 0.5, 0.6, 0.012);
        F.box(M.bronze, s * 0.07, y0 + 0.45, 0.325, 0.018, 0.07, 0.014);
      }
      F.box(carcass, s * 0.6, y0 + 1.42, 0.09, 0.035, 0.96, 0.16);
    }
    for (const sy of [1.3, 1.62, 1.9]) F.box(M.wood, 0, y0 + sy, 0.09, 1.2, 0.025, 0.17);
    const reg = registryOf(b);
    for (let i = 0; i < 5; i++) if ((i + seed) % 4) {
      const drawPlate = () => F.add(A.slip, new THREE.CylinderGeometry(0.1, 0.1, 0.012, 12).rotateX(Math.PI / 2 - 0.16), (i - 2) * 0.23, y0 + 1.42 + (i % 2) * 0.32, 0.05);
      if (reg) reg.decor('crockery', reg.capture(drawPlate)); else drawPlate();
    }
    F.add(A.glass, turnProfile([[0.05, 0], [0.07, 0.1], [0.03, 0.2], [0.03, 0.27]], 8), -0.35, y0 + 0.94, 0.17);
    const drawBowl = () => F.add(A.slip, turnProfile([[0.07, 0], [0.1, 0.08], [0.11, 0.1], [0.1, 0.1]], 10), 0.25, y0 + 0.94, 0.17);
    if (reg) reg.decor('crockery', reg.capture(drawBowl)); else drawBowl();
  } else {
    F.box(carcass, -0.25, y0 + 0.97, 0.18, 1.0, 1.9, 0.34);
    F.box(M.darkWood, -0.25, y0 + 1.95, 0.19, 1.08, 0.06, 0.38);
    for (const s of [-1, 1]) F.box(M.darkWood, -0.25 + s * 0.245, y0 + 0.97, 0.354, 0.44, 1.7, 0.012);
    townBedroom(F, y0, seed, span);
    if (span > 2.3) {
      F.box(M.darkWood, 0.75, y0 + 1.6, 0.02, 0.56, 0.44, 0.035);
      F.box(M.surface('plaster', [0xd0bba2, 0xabab93, 0x9a6f5c][seed % 3]), 0.75, y0 + 1.6, 0.04, 0.46, 0.34, 0.006);
    }
  }
}
// A lamp hung from the ceiling over a rug, clear of heads (the shade ends 2.3 m above the floor).
export function lampAndRug(b, M, x, z, yFloor, yCeil, seed) {
  b.add(M.iron, new THREE.CylinderGeometry(0.006, 0.006, yCeil - yFloor - 2.46, 4).translate(x, (yCeil + yFloor + 2.46) / 2, z));
  b.add(M.surface('plaster', 0xd0bba2), turnProfile([[0.035, 0.16], [0.06, 0.13], [0.21, 0.01], [0.22, 0]], 12).translate(x, yFloor + 2.3, z));
  const reg = registryOf(b);
  if (reg) reg.decor('lampFit', reg.capture(() => b.add(M.lampLit, new THREE.SphereGeometry(0.045, 8, 6).translate(x, yFloor + 2.33, z))));
  else b.add(M.lampLit, new THREE.SphereGeometry(0.045, 8, 6).translate(x, yFloor + 2.33, z));
  const turn = seed % 2 ? [2.3, 1.5] : [1.5, 2.3], R = ROOM.rug[Math.abs(seed) % ROOM.rug.length];
  // a woven rug: a dark border, a pale band and a warm field (the old dark middle read as a hole in the floor)
  b.add(M.surface('plaster', R[0]), new THREE.BoxGeometry(turn[0], 0.006, turn[1]).translate(x, yFloor + 0.005, z));
  b.add(M.surface('plaster', R[1]), new THREE.BoxGeometry(turn[0] - 0.16, 0.007, turn[1] - 0.16).translate(x, yFloor + 0.005, z));
  b.add(M.surface('plaster', R[2]), new THREE.BoxGeometry(turn[0] - 0.36, 0.008, turn[1] - 0.36).translate(x, yFloor + 0.005, z));
  if (townFull()) rugPattern(b, M, x, yFloor, z, turn, R);
}
