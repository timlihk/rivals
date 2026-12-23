// Outside of the cargo shed (src/props_port.js cargoShed), desktop tiers only: downpipes at the corners, a roller
// shutter box and guide channels over each big door, lamps over the doors, door number boards on stand-offs,
// louvred vents high in the gable walls and a concrete plinth along the wall foot. Everything hugs the walls
// (at most 0.3 m proud, and only above head height where it is that deep), so nothing reads as cover.
import { cylGeo, place } from './geo.js';
import { SHED } from './props_port.js';

export function shedDressing(b, M, cx, cz) {
  const { w, d, h } = SHED, o = { collide: false }, x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
  const grey = M.paint(0.42, 0.44, 0.45), dark = M.paint(0.12, 0.13, 0.14), board = M.paint(0.86, 0.84, 0.76);
  for (const x of [x0 + 0.15, x1 - 0.15]) for (const z of [z0 - 0.08, z1 + 0.08]) {
    b.add(grey, place(cylGeo(0.06, 0.06, h - 0.3, 8), x, h / 2, z));
    b.box(grey, x, 0.18, z + Math.sign(z - cz) * 0.06, 0.14, 0.12, 0.26, o); // shoe
  }
  for (const z of [z0, z1]) {
    const s = Math.sign(z - cz);
    for (const [a, c] of [[x0, cx - 9.6], [cx - 4.4, cx + 4.4], [cx + 9.6, x1]]) b.box(M.floor, (a + c) / 2, 0.15, z + s * 0.04, c - a, 0.3, 0.08, o); // plinth
    [cx - 7, cx + 7].forEach((dx, i) => {
      b.box(grey, dx, 4.88, z + s * 0.16, 5.5, 0.55, 0.32, o); // roller shutter box
      for (const e of [-2.56, 2.56]) b.box(dark, dx + e, 2.3, z + s * 0.05, 0.1, 4.6, 0.1, o); // guides
      b.box(M.steel, dx, 5.42, z + s * 0.12, 0.34, 0.18, 0.24, o);
      b.box(M.lampOff, dx, 5.32, z + s * 0.12, 0.28, 0.02, 0.2, o);
      const bx = cx + (i ? 2.2 : -2.2); // on the wall between the pilasters
      b.box(board, bx, 3.6, z + s * 0.07, 0.9, 0.6, 0.04, o);
      b.box(dark, bx, 3.6, z + s * 0.095, 0.5, 0.36, 0.01, o); // the number, as a dark field
      for (const e of [-0.3, 0.3]) b.box(M.steel, bx + e, 3.6, z + s * 0.025, 0.04, 0.04, 0.05, o);
    });
  }
  for (const x of [x0, x1]) {
    const s = Math.sign(x - cx);
    b.box(M.floor, x + s * 0.04, 0.15, cz - d / 4 - 1, 0.08, 0.3, d / 2 - 2.2, o);
    b.box(M.floor, x + s * 0.04, 0.15, cz + d / 4 + 1, 0.08, 0.3, d / 2 - 2.2, o);
    b.box(M.steel, x + s * 0.12, 4.42, cz, 0.24, 0.18, 0.34, o);
    b.box(M.lampOff, x + s * 0.12, 4.32, cz, 0.2, 0.02, 0.28, o);
    for (const zv of [cz - 4.5, cz + 4.5]) {
      b.box(dark, x + s * 0.03, h - 1.2, zv, 0.06, 1.0, 1.4, o);
      for (let k = 0; k < 5; k++) b.box(grey, x + s * 0.07, h - 1.6 + k * 0.2, zv, 0.06, 0.04, 1.4, o); // louvres
    }
  }
}
