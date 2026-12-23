// Where the cargo stands. The sun is 8 degrees up in the east-south-east, so every tier on the east quay
// throws 19 m of shadow across the deck: the east wall is cut by lanes and steps down in places so that
// the light comes through as bars and the west half of the deck keeps patches of sun.
import { boxSheet } from './pier_stacks.js';
import { fixture } from './pier_fabrication.js';
import { CONT } from './props_container.js';

export const QUAY_TOP = .54;
export const SHIP = Object.freeze({ x: 3, z: -33.5, yaw: -.075, deck: 2.07 });
export const BARGES = Object.freeze([{ x: 20, z: 29.7, len: 24, deck: .42 }, { x: -18, z: 29.7, len: 27, deck: .42 },
  { x: 39.2, z: -9, len: 24, deck: .42, turn: Math.PI / 2 }, { x: -39.2, z: 9, len: 24, deck: .42, turn: Math.PI / 2 }]);
// The box that hangs from the east crane's hook, over the rail and above head height.
export const SLUNG = Object.freeze({ x: 31.6, y: 5.0, z: 16.4, yaw: .46, hook: 9.1 });
const E = Math.PI / 2, W = -Math.PI / 2;
const pick = (table) => (r, f) => table[r % table.length][f % table[0].length];

export function cargoMass(b, M) {
  const s = boxSheet();
  // east quay, north to south: files run back from the quay edge
  s.block(48.1, QUAY_TOP, 33.9, 'L40', E, 1, 3, pick([[4, 5, 3]]), { seed: 3 });
  s.block(48.3, QUAY_TOP, 20.2, 'L20', E, 2, 2, pick([[4, 5], [5, 5]]), { seed: 5 }); // tall: keeps the sun out of the air along the west spawn's long diagonal
  s.block(48.0, QUAY_TOP, -13.4, 'L40', E, 1, 2, pick([[5, 4]]), { seed: 7 });
  s.block(48.2, QUAY_TOP, -29.7, 'L40', E, 1, 2, pick([[3, 4]]), { seed: 9 });
  s.block(48.4, QUAY_TOP, -39.4, 'L20', E, 1, 2, pick([[2, 1]]), { seed: 11 });
  // west quay
  s.block(-59.4, QUAY_TOP, -36.2, 'L40', W, 3, 3, pick([[3, 4, 2], [5, 4, 5], [4, 5, 3]]), { seed: 13 });
  s.block(-59.6, QUAY_TOP, 4.6, 'L40', W, 1, 3, pick([[4, 3, 5]]), { seed: 17 });
  s.block(-59.3, QUAY_TOP, 33.4, 'L20', W, 3, 2, pick([[2, 3], [4, 3], [3, 1]]), { seed: 19 });
  // barges under the south rail: boxes fore and aft, three abreast
  s.block(12.6, BARGES[0].deck, 26.9, 'L20', 0, 3, 3, pick([[3, 2, 3], [1, 3, 2], [4, 3, 4]]), { seed: 23 });
  s.block(-24.4, BARGES[1].deck, 26.9, 'L40', 0, 2, 3, pick([[3, 4, 2], [4, 2, 3]]), { seed: 29 });
  // and one lying along each end rail, close enough to be a wall
  s.block(36.7, BARGES[2].deck, -4.9, 'L40', E, 1, 3, pick([[4, 3, 4]]), { seed: 43 });
  s.block(36.7, BARGES[2].deck, -15.6, 'L20', E, 1, 3, pick([[2, 4, 3]]), { seed: 47 });
  s.block(-36.7, BARGES[3].deck, 4.9, 'L40', W, 1, 3, pick([[3, 4, 4]]), { seed: 53 });
  s.block(-36.7, BARGES[3].deck, 15.6, 'L20', W, 1, 3, pick([[4, 2, 3]]), { seed: 59 });
  // on the freighter's three hatches
  const c = Math.cos(SHIP.yaw), sn = Math.sin(SHIP.yaw);
  for (const [i, lx] of [-6, 2.2, 10.5].entries()) for (const [j, lz] of [-2.62, 0, 2.62].entries()) {
    const n = [[2, 3, 3], [3, 2, 3], [1, 3, 2]][i][j];
    for (let t = 0; t < n; t++) s.box(SHIP.x + lx * c + lz * sn, SHIP.deck + t * CONT.H, SHIP.z - lx * sn + lz * c, CONT.L20, SHIP.yaw, { roof: t === n - 1, seed: 31 });
  }
  // the far shore
  s.block(-110, 2.2, 176, 'L40', 0, 4, 1, (r) => 3 - (r % 2), { seed: 37 });
  s.box(SLUNG.x, SLUNG.y, SLUNG.z, CONT.L20, SLUNG.yaw, { under: true, colour: 'ochre', seed: 41 });
  b.add(M.stack, s.geometry());
  for (const g of BARGES) barge(b, M, g);
  slings(b, M);
  straddle(b, M);
}

// A dumb steel lighter: raked ends, a rubbing strake, coaming, bitts and tyre fenders on the pier side.
function barge(b, M, { x, z, len, deck, turn = 0 }) {
  const f = fixture(b, x, 0, z, turn), tar = M.paint(.045, .055, .058), boot = M.paint(.33, .13, .08), iron = M.steel, wide = 8.6;
  f.box(tar, 0, (deck - 1.0) / 2 - .02, 0, len - 2.4, deck + 1.0, wide, .08);
  f.box(boot, 0, -1.45, 0, len - 2.6, .9, wide - .1);
  for (const s of [-1, 1]) {
    f.beam(tar, [s * (len / 2 - 1.3), deck - .52, 0], [s * (len / 2 + .2), deck - .32, 0], wide, 1.0);
    f.beam(boot, [s * (len / 2 - 1.5), -1.35, 0], [s * (len / 2 - .1), -.55, 0], wide - .1, .9);
    f.box(iron, 0, deck - .35, s * (wide / 2 + .03), len - 2.2, .16, .1, .02);
    f.box(iron, 0, deck + .13, s * (wide / 2 - .12), len - 2.6, .26, .09);
    for (const e of [-1, 1]) {
      f.cylinder(iron, e * (len / 2 - 1.9), deck + .28, s * (wide / 2 - .55), .11, .13, .56, 8);
      f.box(iron, e * (len / 2 - 1.9), deck + .5, s * (wide / 2 - .55), .14, .1, .5, .02);
    }
  }
}

// Four wire legs from the hook to the corner castings of the slung box.
function slings(b, M) {
  const f = fixture(b, SLUNG.x, 0, SLUNG.z, SLUNG.yaw), top = SLUNG.y + CONT.H, wire = M.steel;
  f.box(wire, 0, SLUNG.hook - .9, 0, 2.6, .18, .3, .03);
  f.pipe(wire, [0, SLUNG.hook + 1.2, 0], [0, SLUNG.hook - .9, 0], .05, 6);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) f.pipe(wire, [sx * 1.2, SLUNG.hook - .9, 0], [sx * (CONT.L20 / 2 - .08), top, sz * (CONT.W / 2 - .08)], .022, 5);
}

// A rubber-tyred straddle gantry over the tallest east stack, its spreader down on the top box.
function straddle(b, M) {
  const f = fixture(b, 50.6, QUAY_TOP, -13.4), paint = M.rail, dark = M.steel, h = 17.6, span = 4.6, base = 6.9;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      f.box(paint, sx * span, h / 2 + .9, sz * base, .62, h - .6, .62, .04);
      f.box(M.rubber, sx * span, .62, sz * base + .9, .5, 1.24, 1.24, .2);
      f.box(M.rubber, sx * span, .62, sz * base - .9, .5, 1.24, 1.24, .2);
      f.beam(paint, [sx * span, 3.2, sz * base], [sx * span, 1.5, sz * (base - 3.4)], .3, .34);
    }
    f.box(paint, sx * span, 1.5, 0, .7, .8, base * 2 + 2.6, .06);
    f.box(paint, sx * span, h + .9, 0, .7, .9, base * 2 + 1.2, .06);
    f.box(dark, sx * (span + .5), 9, base, .5, 2.2, 1.4, .08);
  }
  for (const sz of [-1, 1]) f.box(paint, 0, h + 1.0, sz * 4.2, span * 2 + .8, 1.1, .8, .06);
  f.box(dark, 0, h + .7, 0, 3.2, 1.3, 9.2, .1);
  f.box(paint, 0, 14.0, 0, 2.5, .34, 12.3, .05);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) f.pipe(dark, [sx * 1.0, h + .2, sz * 3.6], [sx * 1.1, 14.1, sz * 5.6], .03, 5);
  f.box(dark, span, h - 0.05, -5.2, 0.7, 1.4, 1.2, .05);
  f.box(M.glass, span + .2, h - 1.4, -5.2, 1.6, 1.7, 1.9, .1);
}
