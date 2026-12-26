// What makes a closed store of Hillside School read as a building from the open ground beside it (every team
// spawn of the court terrace faces one at 3 to 10 m): on the high and ultra tiers a thin concrete roof edge under
// a metal flashing, and on the long service wall a bulkhead lamp over the door, a meter cupboard with its door,
// handle and hood, a cable tray under the eave on brackets with the drops to the cupboard and to a junction box,
// a high louvre and a rainwater pipe with its hopper. The tiers below draw the door and the cupboard as plain
// slabs of two finishes they already draw. Drawn only: nothing here collides.
import { cylGeo, place } from './geo.js';
import { boxAt } from './school_geo.js';

const bx = (b, mat, xa, xb, ya, yb, za, zb) => boxAt(b, mat, Math.min(xa, xb), ya, Math.min(za, zb), Math.max(xa, xb), yb, Math.max(za, zb));

// The roof edge of a store w x d at (x, z) whose wall head is at height top: a slab edge and a flashing.
export function storeRoofEdge(b, H, x, z, w, d, top) {
  const hw = w / 2, hd = d / 2;
  bx(b, H.kerb, x - hw - 0.14, x + hw + 0.14, top - 0.04, top + 0.1, z - hd - 0.14, z + hd + 0.14);
  bx(b, H.metalDark, x - hw - 0.16, x + hw + 0.16, top + 0.1, top + 0.135, z - hd - 0.16, z + hd + 0.16);
}

// Where the lamp over a store's service door hangs: [height over the ground, stand-off from the wall].
export const SC_STORE_LAMP = Object.freeze({ y: 2.36, off: 0.1 });

// The service wall: the plane x = xs seen from the side n (+1 / -1), running from z - hd to z + hd; the door stands
// at dz and the wall's far end (the store's shutter front) lies towards f (+1 / -1 in z). y: ground, h: wall height.
export function storeService(b, H, xs, n, z, hd, dz, f, y, h) {
  const on = (mat, u0, u1, y0, y1, e0, e1) => bx(b, mat, xs + n * e0, xs + n * e1, y + y0, y + y1, u0, u1);
  // bulkhead lamp over the door: a cast back plate, the lit lens, a guard bar
  on(H.metalDark, dz - 0.15, dz + 0.15, SC_STORE_LAMP.y - 0.09, SC_STORE_LAMP.y + 0.09, 0, 0.035);
  on(H.light, dz - 0.12, dz + 0.12, SC_STORE_LAMP.y - 0.06, SC_STORE_LAMP.y + 0.06, 0.035, SC_STORE_LAMP.off);
  on(H.metalDark, dz - 0.13, dz + 0.13, SC_STORE_LAMP.y - 0.008, SC_STORE_LAMP.y + 0.008, SC_STORE_LAMP.off, SC_STORE_LAMP.off + 0.012);
  // meter cupboard beside the door: body, a pair of doors with a shadow gap, hood, handle, a label plate
  const cz = dz + f * 1.05, cw = 0.3, c0 = 0.98, c1 = 1.78;
  on(H.plant, cz - cw, cz + cw, c0, c1, 0, 0.17);
  on(H.metalDark, cz - cw - 0.02, cz + cw + 0.02, c1, c1 + 0.025, 0, 0.2);
  on(H.metalDark, cz - 0.006, cz + 0.006, c0 + 0.03, c1 - 0.03, 0.17, 0.173);
  for (const s of [-1, 1]) on(H.leaf, cz + s * 0.02 + (s < 0 ? -cw + 0.045 : 0), cz + s * 0.02 + (s < 0 ? 0 : cw - 0.045), c0 + 0.03, c1 - 0.03, 0.17, 0.178);
  on(H.rail, cz + 0.035, cz + 0.055, 1.3, 1.44, 0.178, 0.2);
  on(H.kerb, cz - 0.2, cz - 0.07, 1.56, 1.66, 0.178, 0.181);
  // cable tray under the eave from over the cupboard to the wall's far end, on brackets; two drops to the cupboard
  // and one to a junction box by the corner
  const ty = h - 0.42, z1 = z + f * (hd - 0.55), a = Math.min(cz - f * 0.3, z1), c = Math.max(cz - f * 0.3, z1);
  on(H.rail, a, c, ty, ty + 0.012, 0.03, 0.15);
  for (const e of [0.03, 0.14]) on(H.rail, a, c, ty, ty + 0.05, e, e + 0.01);
  on(H.metalDark, a + 0.05, c - 0.05, ty + 0.014, ty + 0.034, 0.05, 0.075);
  on(H.metalDark, a + 0.05, c - 0.05, ty + 0.014, ty + 0.03, 0.09, 0.105);
  for (let u = a + 0.25; u < c; u += 1.15) { on(H.metalDark, u - 0.015, u + 0.015, ty - 0.03, ty, 0, 0.15); on(H.metalDark, u - 0.015, u + 0.015, ty - 0.12, ty, 0, 0.012); }
  for (const s of [-0.12, 0.1]) on(H.rail, cz + s - 0.012, cz + s + 0.012, c1 + 0.025, ty, 0.02, 0.044);
  const jz = z1 - f * 0.12;
  on(H.rail, jz - 0.012, jz + 0.012, 1.62, ty, 0.02, 0.044);
  on(H.plant, jz - 0.1, jz + 0.1, 1.36, 1.62, 0, 0.09);
  on(H.metalDark, jz - 0.105, jz + 0.105, 1.62, 1.635, 0, 0.1);
  // a high louvre between the cupboard and the corner
  const lz = (cz + f * 0.5 + z1) / 2, lw = Math.min(0.8, Math.abs(z1 - cz) / 2 - 0.5);
  if (lw > 0.3) {
    on(H.metalDark, lz - lw - 0.05, lz + lw + 0.05, h - 1.2, h - 0.6, 0, 0.02);
    on(H.louvre, lz - lw, lz + lw, h - 1.15, h - 0.65, 0, 0.035);
  }
  // rainwater pipe down the far corner: hopper under the roof edge, pipe, two clips, a shoe
  const pz = z + f * (hd - 0.2), px = xs + n * 0.075;
  b.add(H.rail, place(cylGeo(0.042, 0.042, h - 0.34, 10, true), px, y + 0.12 + (h - 0.34) / 2, pz));
  on(H.metalDark, pz - 0.1, pz + 0.1, h - 0.24, h - 0.06, 0, 0.17);
  for (const cy of [0.7, h - 0.8]) on(H.metalDark, pz - 0.06, pz + 0.06, cy, cy + 0.03, 0, 0.125);
  on(H.rail, pz - 0.05, pz + 0.05, 0.04, 0.14, 0.03, 0.2);
}

// The same wall on the tiers that draw the plain store: a door leaf in its frame and the cupboard, as slabs.
export function storeServicePlain(b, frame, leaf, xs, n, dz, f, y) {
  const on = (mat, u0, u1, y0, y1, e0, e1) => bx(b, mat, xs + n * e0, xs + n * e1, y + y0, y + y1, u0, u1);
  on(frame, dz - 0.57, dz + 0.57, 0, 2.17, 0, 0.03);
  on(leaf, dz - 0.5, dz + 0.5, 0.015, 2.1, 0.03, 0.045);
  on(frame, dz + 0.3, dz + 0.43, 1.02, 1.045, 0.045, 0.085);
  const cz = dz + f * 1.05;
  on(leaf, cz - 0.3, cz + 0.3, 0.98, 1.78, 0, 0.17);
  on(frame, cz - 0.32, cz + 0.32, 1.78, 1.805, 0, 0.2);
}
