// Iron Bridge, what lies alongside the east quay: a river barge with its hatches and wheelhouse, two harbour
// launches (the Pier's lofted hull, src/pier_launch.js) and a skiff pulled up on the west bank's rocks.
// They float outside the play area: visual only, no colliders.
import { fixture } from './pier_fabrication.js';
import { harbourLaunch } from './pier_launch.js';

// the launch's own paints (src/pier_launch.js), so the boats add no material of their own
const PAINT = Object.freeze({ tar: [0.045, 0.055, 0.058], boot: [0.33, 0.13, 0.08], trim: [0.55, 0.56, 0.51] });
export const BOATS = Object.freeze({
  barge: { z: 58, len: 26, beam: 5.6, side: 1.9, draught: 0.9, off: 0.35 },   // off: gap to the quay wall (its fenders)
  launches: [[-44, 0.04], [-88, -0.05]],                                        // [z, yaw off the quay line]
  skiff: [-42.9, 34, 0.5],
});

// A dumb barge moored bow upstream: a steel hull with a rubbing strake, a coaming with three hatch covers, bitts,
// tyre fenders on the quay side and a small wheelhouse aft.
export function barge(b, M, x, z, waterY, B = BOATS.barge) {
  const f = fixture(b, x, waterY - B.draught, z, Math.PI / 2), hull = M.paint(...PAINT.tar), boot = M.paint(...PAINT.boot);
  const deck = hull, house = M.paint(...PAINT.trim), hatch = boot, h = B.side + B.draught, L = B.len, W = B.beam;
  f.box(boot, 0, B.draught * 0.5, 0, L - 0.5, B.draught, W - 0.1, 0.12);          // boot-topping at the waterline
  f.box(hull, 0, B.draught + B.side / 2, 0, L, B.side, W, 0.14);
  f.box(hull, L / 2 + 0.5, B.draught + B.side * 0.62, 0, 1.6, B.side * 0.76, W * 0.72, 0.3); // the swim of the bow
  f.box(hull, 0, h - 0.18, 0, L + 0.2, 0.16, W + 0.16, 0.05);                     // rubbing strake
  f.box(deck, 0, h + 0.02, 0, L - 0.4, 0.06, W - 0.3, 0.01);
  for (const [cx, len] of [[5.4, 6.2], [-1.6, 6.2], [-8.6, 6.2]]) {
    f.box(hull, cx, h + 0.3, 0, len + 0.3, 0.55, W - 1.5, 0.03);                 // coaming
    f.box(hatch, cx, h + 0.66, 0, len + 0.5, 0.2, W - 1.3, 0.06);                // hatch cover
    for (let i = -2; i <= 2; i++) f.box(hatch, cx + i * 1.25, h + 0.78, 0, 0.1, 0.08, W - 1.4, 0.01);
  }
  f.box(house, -L / 2 + 2.3, h + 1.15, 0, 3.0, 2.2, W - 2.0, 0.08);
  f.box(M.glass, -L / 2 + 2.3, h + 1.6, 0, 3.04, 0.7, W - 2.3, 0.01);
  f.box(deck, -L / 2 + 2.3, h + 2.32, 0, 3.5, 0.12, W - 1.5, 0.04);
  f.cylinder(hull, -L / 2 + 1.3, h + 3.0, W / 2 - 1.6, 0.14, 0.16, 1.3, 10);    // stack
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) f.cylinder(hull, sx * (L / 2 - 1.2), h + 0.3, sz * (W / 2 - 0.5), 0.13, 0.13, 0.5, 8); // bitts
  for (const sx of [-9, -3, 3, 9]) f.box(hull, sx, h - 0.75, W / 2 + 0.12, 0.8, 0.8, 0.24, 0.2); // fenders on the quay side
}

export function quayBoats(b, M, S) {
  const B = BOATS, wall = S.edge;
  barge(b, M, wall - B.barge.off - B.barge.beam / 2, B.barge.z, S.waterY);
  // the launches' ironwork and planking in the hull paints too: three paints and the glass are all the boats draw
  const L = Object.assign(Object.create(M), { steel: M.paint(...PAINT.tar), wood: M.paint(...PAINT.trim), as: undefined });
  for (const [z, yaw] of B.launches) harbourLaunch(b, L, wall - 2.3, z, Math.PI / 2 + yaw, { y: S.waterY - 0.02 });
  const f = fixture(b, B.skiff[0], S.waterY - 0.1, B.skiff[1], B.skiff[2]), boot = M.paint(...PAINT.boot), trim = M.paint(...PAINT.trim);
  f.box(boot, 0, 0.3, 0, 4.2, 0.7, 1.6, 0.1); f.box(boot, 2.5, 0.36, 0, 1.2, 0.6, 1.1, 0.1); f.box(trim, 0, 0.62, 0, 3.6, 0.08, 1.3, 0.02);
}
