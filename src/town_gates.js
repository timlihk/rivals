// Old Town's timber gates: boarded leaves on strap hinges with studs and a ring, either hung in an arched stone
// opening in a wall or folded back against a pier. They are also what a distant figure is seen against at the
// end of the long views (src/lookdev_enemy_views.js TOWN_LINES): deep-toned paint, darker than a sunlit soldier
// and lighter than one in shade. Drawn on the wall face only; nothing here collides.
import * as THREE from 'three';
import { archShape, archStones } from './town_shapes.js';

const darks = new WeakMap();
// one shared material for the dark of every reveal (M.plain makes a new material at each call)
export function recess(M) {
  if (!darks.has(M)) darks.set(M, M.plain('recess', 0x262923));
  return darks.get(M);
}
export const GATE_PAINT = { oxblood: 0x5c2c22, green: 0x6f8f84, brown: 0x8a6a50 };

function ironwork(F, M, u, y0, w, h, side, k) {
  // three strap hinges from the hanging edge, a row of studs on each, a ring handle near the meeting edge
  for (const f of [0.16, 0.5, 0.84]) {
    const y = y0 + h * f, len = w * 0.74;
    F.box(M.iron, u + side * (w / 2 - len / 2 - 0.02), y, k + 0.008, len, 0.055, 0.014);
    F.box(M.iron, u + side * (w / 2 - 0.07), y, k + 0.012, 0.1, 0.16, 0.02);
    for (let i = 0; i < 4; i++) F.box(M.iron, u + side * (w / 2 - 0.2 - i * len * 0.24), y, k + 0.02, 0.03, 0.03, 0.014);
  }
  F.add(M.bronze, new THREE.TorusGeometry(0.07, 0.012, 4, 10), u - side * (w / 2 - 0.16), y0 + Math.min(1.1, h * 0.45), k + 0.03);
  F.box(M.iron, u - side * (w / 2 - 0.16), y0 + Math.min(1.1, h * 0.45) + 0.07, k + 0.012, 0.07, 0.07, 0.02);
}
// boards: grooves as thin dark strips, two ledges across the back shown as a raised rail front
function boards(F, M, paint, u, y0, w, h, k) {
  const n = Math.max(3, Math.round(w / 0.19));
  for (let i = 1; i < n; i++) F.box(M.darkWood, u - w / 2 + (w * i) / n, y0 + h / 2, k + 0.002, 0.012, h - 0.04, 0.006);
  for (const f of [0.08, 0.92]) F.box(paint, u, y0 + h * f, k + 0.012, w - 0.03, 0.13, 0.03);
}

// A rectangular leaf standing flat against a wall: u its centre, y0 its foot. side: +1 / -1, which edge is hung.
export function gateLeaf(F, M, u, y0, w, h, colour, side, k = 0.05) {
  const paint = M.surface('joinery', colour);
  F.box(paint, u, y0 + h / 2, k, w, h, 0.07);
  boards(F, M, paint, u, y0, w, h, k + 0.035);
  ironwork(F, M, u, y0, w, h, side, k + 0.04);
}

// A two-leaf gate in an arched opening of radius r springing at `spring`: stone jambs with imposts, voussoirs
// with a keystone, the dark of the reveal, the leaves a little back from the face, a worn stone sill.
export function archedGate(F, M, r, spring, colour, y0 = 0) {
  const paint = M.surface('joinery', colour), dark = recess(M);
  F.add(dark, new THREE.ShapeGeometry(archShape(r, spring), 12), 0, y0, 0.008);
  F.add(paint, new THREE.ShapeGeometry(archShape(r - 0.05, spring), 12), 0, y0 + 0.03, 0.02);
  archStones(F, M, 0, y0 + spring, 0.0, r, 0.24, 0.16, 11);
  for (const s of [-1, 1]) {
    const x = s * (r + 0.13);
    F.box(M.dressed, x, y0 + spring / 2, 0.07, 0.26, spring, 0.14);
    F.box(M.dressed, x, y0 + spring - 0.04, 0.085, 0.34, 0.13, 0.17);
    F.box(M.dressed, x, y0 + 0.15, 0.08, 0.32, 0.3, 0.16);
    boards(F, M, paint, s * r / 2, y0 + 0.03, r - 0.06, spring, 0.022);
    ironwork(F, M, s * (r / 2 - 0.02), y0 + 0.03, r - 0.08, spring, s, 0.026);
    // the boards run on up into the arch
    for (let i = 1; i < 6; i++) { const bu = s * (r * i) / 6, top = Math.sqrt(Math.max(0, (r - 0.07) ** 2 - bu * bu)); F.box(M.darkWood, bu, y0 + spring + top / 2, 0.024, 0.012, top, 0.006); }
  }
  F.box(M.darkWood, 0, y0 + (spring + r) / 2, 0.03, 0.05, spring + r - 0.08, 0.03);
  F.box(M.iron, 0, y0 + spring, 0.034, 2 * r - 0.12, 0.05, 0.012);
  F.box(M.dressed, 0, y0 + 0.03, 0.1, 2 * r + 0.1, 0.06, 0.2);
}
