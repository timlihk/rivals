// Street level of Old Town's closed buildings and what is fixed to their walls: glazed doors in stone
// surrounds with a step, timber shop fronts (stall riser, pilasters, mullions, a lettered fascia under a cornice,
// bracket lamps) whose big pane shows the room behind it (src/town_glass.js), cables slung along the fronts to
// a junction box, tie-rod plates, a faded painted wall sign, the bell tower's door and slit windows.
// Everything is drawn on the wall face: no collider, and the panes are the building's own. Pieces at the foot
// start 6 cm up: a pavement kerb runs along some of these walls and the joinery stands on it.
import * as THREE from 'three';
import { cylGeo, rodGeo } from './geo.js';
import { wallFace, archShape, archStones } from './town_shapes.js';
import { inscription, inscriptionFaded } from './town_graphics.js';
import { recess } from './town_gates.js';
import { registryOf } from './destruct_registry.js';

const PAINTS = [0x6f8f84, 0x93503c, 0x7b8c98, 0x8a6a50, 0x5d7366];
const BOARDS = ['fresco', 'olive', 'vino', 'fiori', 'forno', 'drogheria'];
export const SHOP = { w: 2.0, h: 1.7, y: 1.65 };

function lamp(F, M, u, y) {
  F.box(M.iron, u, y, 0.03, 0.1, 0.22, 0.05);
  F.rod(M.iron, [u, y + 0.06, 0.05], [u, y + 0.16, 0.36], 0.016);
  F.add(M.iron, new THREE.ConeGeometry(0.16, 0.09, 8, 1, true), u, y + 0.1, 0.38);
  const reg = registryOf(F);
  if (reg) reg.decor('lampFit', reg.capture(() => F.add(M.lampLit, new THREE.SphereGeometry(0.05, 6, 4), u, y + 0.04, 0.38)));
  else F.add(M.lampLit, new THREE.SphereGeometry(0.05, 6, 4), u, y + 0.04, 0.38);
}

// A glazed door round the pane that is already there (1 x 1.3 m centred 1.6 m up): lite = the far rows' version.
export function glazedDoor(b, M, side, face, c, seed, lite = false) {
  const F = wallFace(b, side, face, c), paint = M.surface('joinery', PAINTS[Math.abs(seed) % PAINTS.length]);
  for (const s of [-1, 1]) {
    F.box(M.dressed, s * 0.74, 1.32, 0.07, 0.2, 2.48, 0.14);
    F.box(paint, s * 0.57, 1.24, 0.045, 0.13, 2.32, 0.07);
  }
  F.box(M.dressed, 0, 2.66, 0.085, 1.72, 0.22, 0.17);
  F.box(paint, 0, 2.33, 0.045, 1.02, 0.16, 0.07);
  F.box(paint, 0, 0.52, 0.04, 1.02, 0.86, 0.06);
  F.box(M.stone, 0, 0.085, 0.14, 1.74, 0.05, 0.28);
  if (lite) return;
  F.box(M.dressed, 0, 2.8, 0.11, 1.86, 0.07, 0.22);
  for (const s of [-1, 1]) {
    F.box(M.dressed, s * 0.74, 0.24, 0.085, 0.26, 0.32, 0.17);
    F.box(M.darkWood, s * 0.26, 0.5, 0.074, 0.4, 0.66, 0.012);
    F.box(M.iron, s * 0.46, 1.6, 0.03, 0.012, 1.3, 0.012);
  }
  F.box(M.darkWood, 0, 1.6, 0.03, 0.03, 1.3, 0.03);
  F.box(M.darkWood, 0, 1.92, 0.03, 1.0, 0.024, 0.026);
  F.box(M.darkWood, 0, 1.28, 0.03, 1.0, 0.024, 0.026);
  F.box(M.bronze, 0.09, 1.02, 0.085, 0.03, 0.16, 0.03);
  F.box(M.bronze, 0.09, 1.02, 0.07, 0.07, 0.22, 0.012);
  F.box(M.iron, -0.52, 0.2, 0.082, 0.06, 0.1, 0.016);
  if (seed % 2 === 0) lamp(F, M, 0, 2.98);
  else F.box(M.bronze, 0.98, 1.55, 0.02, 0.16, 0.11, 0.012);     // a blank brass plate by the door
}

// A timber shop front round a wide pane (SHOP). The pane itself is added by the caller.
export function shopFront(b, M, side, face, c, seed) {
  const F = wallFace(b, side, face, c), k = Math.abs(seed), paint = M.surface('joinery', PAINTS[(k + 2) % PAINTS.length]);
  const y0 = SHOP.y - SHOP.h / 2, y1 = SHOP.y + SHOP.h / 2, half = SHOP.w / 2;
  F.box(paint, 0, y0 / 2 + 0.03, 0.05, SHOP.w + 0.24, y0 - 0.06, 0.1);
  F.box(M.stone, 0, 0.1, 0.07, SHOP.w + 0.36, 0.08, 0.14);
  for (let i = -1; i <= 1; i++) F.box(M.darkWood, i * 0.7, y0 / 2 + 0.03, 0.104, 0.56, y0 - 0.3, 0.012);
  F.box(paint, 0, y0 + 0.02, 0.08, SHOP.w + 0.3, 0.07, 0.16);
  for (const s of [-1, 1]) {
    F.box(paint, s * (half + 0.1), 1.46, 0.06, 0.18, 2.76, 0.12);
    F.box(paint, s * (half + 0.1), 0.24, 0.07, 0.22, 0.32, 0.14);
    F.box(paint, s * (half + 0.1), 2.6, 0.07, 0.22, 0.1, 0.14);
    F.box(paint, s * 0.34, SHOP.y, 0.03, 0.045, SHOP.h, 0.05);
    lamp(F, M, s * 0.78, 3.14);
  }
  F.box(paint, 0, y1 - 0.34, 0.03, SHOP.w, 0.04, 0.05);
  F.box(paint, 0, y1 + 0.05, 0.05, SHOP.w + 0.04, 0.1, 0.1);
  // fascia with its lettering under a small cornice
  F.box(paint, 0, 2.86, 0.07, SHOP.w + 0.4, 0.44, 0.14);
  inscription(b, BOARDS[k % BOARDS.length], ...F.point(0, 2.86, 0.143), SHOP.w + 0.2, 0.36, F.angle);
  F.box(paint, 0, 3.11, 0.11, SHOP.w + 0.52, 0.06, 0.22);
  F.box(M.dressed, 0, 3.16, 0.09, SHOP.w + 0.44, 0.04, 0.18);
}

// What is fixed to one face of a block (a0..a1 along it, h its height): a cable in two sagging spans on iron
// brackets with a drop to a junction box, tie-rod plates at the floors, and on `sign` faces a faded painted sign.
export function faceFixtures(b, M, side, face, a0, a1, h, seed, sign) {
  const mid = (a0 + a1) / 2, F = wallFace(b, side, face, mid), len = a1 - a0, y = Math.min(h - 0.75, 6.05), k = Math.abs(seed);
  const posts = [-len / 2 + 0.5, (k % 3 - 1) * 0.8, len / 2 - 0.5];
  for (const u of posts) { F.box(M.iron, u, y, 0.05, 0.03, 0.16, 0.1); F.add(M.dressed, cylGeo(0.025, 0.03, 0.05, 6), u, y + 0.1, 0.09); }
  for (let j = 0; j < 2; j++) {
    const u0 = posts[j], u1 = posts[j + 1], n = 5;
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, sag = (t) => 0.22 * 4 * t * (1 - t);
      b.add(M.iron, rodGeo(...F.point(u0 + (u1 - u0) * t0, y + 0.12 - sag(t0), 0.09), ...F.point(u0 + (u1 - u0) * t1, y + 0.12 - sag(t1), 0.09), 0.007, 3));
    }
  }
  F.box(M.iron, posts[2] - 0.02, y - 0.7, 0.04, 0.2, 0.28, 0.08);
  F.rod(M.iron, [posts[2], y + 0.1, 0.06], [posts[2], y - 0.56, 0.05], 0.008);
  for (let fl = 1; fl * 3.2 < h - 0.5; fl++) for (const s of [-1, 1]) {
    F.add(M.iron, cylGeo(0.1, 0.1, 0.02, 8).rotateX(Math.PI / 2), s * (len / 2 - 1.3), fl * 3.2 + 0.1, 0.02);
    F.box(M.iron, s * (len / 2 - 1.3), fl * 3.2 + 0.1, 0.035, 0.26, 0.035, 0.014);
  }
  if (sign) inscriptionFaded(b, sign, ...F.point(len > 9 ? -len / 4 + 0.6 : 0, 3.22, 0.012), Math.min(3.6, len * 0.42), 0.62, F.angle);
}

// The bell tower's brick shaft (half width r, height `base`): a boarded door under a stone arch on two faces,
// slit windows with stone dressings up the shaft, a bracket lamp by the door, iron tie plates.
export function towerDress(b, M, tx, z, r, base, m) {
  const dark = recess(M), sides = ['+z', '-z', '+x', '-x'];
  sides.forEach((side, j) => {
    const xs = side[1] === 'x', sg = side[0] === '+' ? 1 : -1, F = wallFace(b, side, (xs ? tx : z) + sg * (r + 0.005), xs ? z : tx);
    if (j === (m > 0 ? 1 : 0) || j === (m > 0 ? 2 : 3)) {
      const rr = 0.62, spring = 1.55, paint = M.surface('joinery', 0x8a6a50);
      F.add(dark, new THREE.ShapeGeometry(archShape(rr, spring), 10), 0, 0.32, 0.006);
      F.add(paint, new THREE.ShapeGeometry(archShape(rr - 0.04, spring), 10), 0, 0.36, 0.016);
      archStones(F, M, 0, 0.32 + spring, 0, rr, 0.2, 0.13, 9);
      for (const s of [-1, 1]) {
        F.box(M.dressed, s * (rr + 0.11), 0.32 + spring / 2, 0.06, 0.22, spring, 0.12);
        for (const hy of [0.75, 1.5]) F.box(M.iron, s * 0.3, hy, 0.024, 0.5, 0.05, 0.012);
      }
      for (let i = -2; i <= 2; i++) F.box(M.darkWood, i * 0.2, 1.3, 0.02, 0.012, 1.9, 0.006);
      F.add(M.bronze, new THREE.TorusGeometry(0.06, 0.011, 4, 10), 0.14, 1.25, 0.04);
      F.box(M.stone, 0, 0.37, 0.16, 1.7, 0.1, 0.32);
      lamp(F, M, 1.25, 2.5);
    }
    for (let y = 4.3; y < base - 3.6; y += 3.4) {
      F.box(dark, 0, y, 0.004, 0.24, 1.0, 0.008);
      for (const s of [-1, 1]) F.box(M.dressed, s * 0.2, y, 0.05, 0.14, 1.12, 0.1);
      F.box(M.dressed, 0, y + 0.62, 0.06, 0.62, 0.14, 0.12);
      F.box(M.dressed, 0, y - 0.6, 0.07, 0.66, 0.1, 0.16);
      for (let i = 0; i < 4; i++) F.add(M.darkWood, new THREE.PlaneGeometry(0.24, 0.16).rotateX(-0.6), 0, y - 0.36 + i * 0.24, 0.03);
    }
    for (const s of [-1, 1]) for (let y = 3.2; y < base - 1; y += 3.4) {
      F.add(M.iron, cylGeo(0.09, 0.09, 0.02, 8).rotateX(Math.PI / 2), s * (r - 0.6), y, 0.02);
      F.box(M.iron, s * (r - 0.6), y, 0.03, 0.03, 0.3, 0.014);
    }
  });
}
