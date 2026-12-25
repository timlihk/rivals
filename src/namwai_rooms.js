// The two car ports of Nam Wai as lived-in rooms: a tiled dado and whitewashed wall with a skirting on the
// closed sides, downstand beams, strip lights on conduit and a ceiling fan overhead, and along the foot of
// the walls the things a village household keeps there (steel shelving with cartons and tins, a workbench,
// gas cylinders, sacks, crates, stacked chairs, a folded table, buckets). Drawn only: everything on the floor
// keeps within 0.45 m of a closed wall, the rest hangs above head height, and nothing here collides.
import { nwHash as hash } from './namwai_geo.js';
import { wbox, wdrum } from './namwai_dress.js';
import { villageBay } from './namwai_village.js';

const ROOM = { dado: 1.25, skirt: 0.1, reach: 0.45, beam: [0.24, 0.3], bay: 2.3 };

// The inside of wall frame F (u along the wall, v into the room from its inner face, t: the wall's thickness).
const inner = (F, t) => ({ ox: F.ox + F.ux * F.len - F.nx * t, oz: F.oz + F.uz * F.len - F.nz * t, ux: -F.ux, uz: -F.uz, nx: -F.nx, nz: -F.nz, len: F.len });

// One bay of a closed wall, by kind k, centred on u with its foot on y.
function bay(c, I, k, id, u, y) {
  const alu = c.q('frame_alu'), dark = c.q('frame_dark'), steel = c.q('pipe'), wood = c.q('pot'), pl = (i) => c.q('pl' + ((Math.floor(i) % 4) + 4) % 4), h = (n) => hash(id, 700 + n);
  if (k === 0) { // steel shelving: four posts, four shelves, cartons and tins (scanned cartons and cans where the pack is in)
    const scan = villageBay(c.b, I, 'shelf', id, u, y, [0, 1, 2, 3].map((j) => y + 0.145 + j * 0.55));
    for (const a of [-0.55, 0.52]) for (const v of [0.03, 0.39]) wbox(alu, I, u + a, u + a + 0.03, v, v + 0.03, y, y + 1.85);
    for (let j = 0; j < 4; j++) {
      const sy = y + 0.12 + j * 0.55;
      wbox(alu, I, u - 0.55, u + 0.55, 0.03, 0.42, sy, sy + 0.025);
      for (let i = 0, e = -0.5; !scan && i < 4 && e < 0.3; i++) {
        const w = 0.16 + h(j * 5 + i) * 0.22, hh = 0.14 + h(j * 5 + i + 20) * 0.26;
        if (h(j * 5 + i + 40) < 0.5) wbox(i % 2 ? wood : pl(2), I, u + e, u + e + w, 0.07, 0.38, sy + 0.025, sy + 0.025 + hh);
        else wdrum(pl(id + i + j), I, u + e + 0.09, 0.22, sy + 0.025, sy + 0.025 + Math.min(hh, 0.24), 0.085, 7);
        e += w + 0.04 + h(j * 5 + i + 60) * 0.1;
      }
    }
  } else if (k === 1) { // workbench: plank top on a steel frame, a tool box, tins, a crate under it
    wbox(wood, I, u - 0.75, u + 0.75, 0.02, 0.44, y + 0.82, y + 0.87);
    for (const a of [-0.72, 0.68]) for (const v of [0.04, 0.38]) wbox(dark, I, u + a, u + a + 0.04, v, v + 0.04, y, y + 0.82);
    wbox(dark, I, u - 0.72, u + 0.72, 0.04, 0.08, y + 0.3, y + 0.34);
    if (!villageBay(c.b, I, 'bench', id, u, y)) {
      wbox(pl(0), I, u - 0.6, u - 0.2, 0.1, 0.34, y + 0.87, y + 1.02); wbox(dark, I, u - 0.46, u - 0.34, 0.2, 0.24, y + 1.02, y + 1.05);
      wdrum(pl(3), I, u + 0.15, 0.22, y + 0.87, y + 1.06, 0.08, 7); wdrum(pl(1), I, u + 0.38, 0.26, y + 0.87, y + 1.0, 0.07, 7);
      wbox(pl(1), I, u - 0.3, u + 0.24, 0.05, 0.4, y, y + 0.28);
    }
    wbox(wood, I, u - 0.7, u + 0.7, 0, 0.012, y + 1.1, y + 1.75); // tool board on the wall
    for (let i = 0; i < 5; i++) wbox(i % 2 ? steel : dark, I, u - 0.58 + i * 0.27, u - 0.54 + i * 0.27, 0.012, 0.03, y + 1.25 + h(i) * 0.1, y + 1.62);
  } else if (k === 2 && villageBay(c.b, I, 'gas', id, u, y)) { // scanned gas bottles and a bucket
  } else if (k === 3 && villageBay(c.b, I, 'sacks', id, u, y)) { // scanned cement bags; the folded table stays drawn
    wbox(pl(2), I, u + 0.15, u + 0.95, 0.03, 0.07, y + 0.02, y + 1.2); wbox(alu, I, u + 0.2, u + 0.23, 0.07, 0.1, y + 0.02, y + 1.15); wbox(alu, I, u + 0.87, u + 0.9, 0.07, 0.1, y + 0.02, y + 1.15);
  } else if (k === 4 && villageBay(c.b, I, 'crates', id, u, y)) { // scanned crates and cartons
  } else if (k === 2) { // gas cylinders and a bucket
    for (const o of [-0.36, 0, 0.36]) { wdrum(steel, I, u + o, 0.2, y, y + 0.56, 0.15); wdrum(dark, I, u + o, 0.2, y + 0.56, y + 0.66, 0.09); }
    wdrum(pl(id), I, u + 0.75, 0.24, y, y + 0.27, 0.14);
  } else if (k === 3) { // sacks stacked flat, a folded table stood against the wall
    for (let j = 0; j < 4; j++) { const o = (h(j) - 0.5) * 0.08; wbox(pl(2), I, u - 0.75 + o, u - 0.05 + o, 0.04, 0.42, y + j * 0.15, y + j * 0.15 + 0.14); }
    wbox(pl(2), I, u + 0.15, u + 0.95, 0.03, 0.07, y + 0.02, y + 1.2); wbox(alu, I, u + 0.2, u + 0.23, 0.07, 0.1, y + 0.02, y + 1.15); wbox(alu, I, u + 0.87, u + 0.9, 0.07, 0.1, y + 0.02, y + 1.15);
  } else if (k === 4) { // crates in two stacks, plastic chairs stacked
    for (const [o, n] of [[-0.55, 3], [0.02, 2]]) for (let j = 0; j < n; j++) { const d = (h(j + n) - 0.5) * 0.05; wbox(pl(id + j + n), I, u + o + d, u + o + 0.52 + d, 0.04, 0.4, y + j * 0.29, y + j * 0.29 + 0.28); }
    for (let j = 0; j < 4; j++) { const m = pl(id + 1); wbox(m, I, u + 0.68, u + 1.08, 0.05, 0.44, y + 0.4 + j * 0.07, y + 0.43 + j * 0.07); wbox(m, I, u + 0.68, u + 1.08, 0.05, 0.08, y + 0.43 + j * 0.07, y + 0.8 + j * 0.07); }
    for (const a of [0.68, 1.05]) for (const v of [0.05, 0.41]) wbox(pl(id + 1), I, u + a, u + a + 0.03, v, v + 0.03, y, y + 0.4);
  } else { // a board switch box with its conduit, a hose coiled on a hook, a broom
    wbox(c.q('ac'), I, u - 0.2, u + 0.1, 0, 0.09, y + 1.35, y + 1.75); wbox(dark, I, u - 0.16, u + 0.06, 0.09, 0.093, y + 1.45, y + 1.65);
    wbox(steel, I, u - 0.06, u - 0.035, 0.01, 0.035, y + 1.75, y + 2.9);
    for (let i = 0; i < 3; i++) wbox(pl(3), I, u + 0.45 - i * 0.02, u + 0.95 + i * 0.02, 0.01 + i * 0.025, 0.035 + i * 0.025, y + 1.0 - i * 0.03, y + 1.5 + i * 0.03);
    wbox(wood, I, u + 1.2, u + 1.23, 0.03, 0.06, y, y + 1.35); wbox(pl(0), I, u + 1.08, u + 1.35, 0.02, 0.08, y, y + 0.14);
  }
}

// c: the houses' build context; p: the house plan; ground(x, z): height of the floor a thing stands on.
export function dressGarage(c, h, p, t, ground) {
  const { frames, ceil, open } = p, conc = c.q('concrete'), seed = p.seed ?? h.osm % 9973;
  const closed = frames.filter((F) => !open.includes(F) && F.len > 3);
  for (const [n, F] of closed.entries()) {
    const I = inner(F, t), at = (u, v) => ground(I.ox + I.ux * u + I.nx * v, I.oz + I.uz * u + I.nz * v), lo = Math.min(at(0, 0.2), at(I.len, 0.2)) - 0.1;
    // finish: tile to dado height, whitewash above, a cement skirting and a dado rail
    wbox(c.q('tile_white'), I, 0, I.len, 0, 0.015, lo, at(I.len / 2, 0.2) + ROOM.dado);
    wbox(c.q('plaster_white'), I, 0, I.len, 0, 0.01, at(I.len / 2, 0.2) + ROOM.dado, ceil);
    wbox(conc, I, 0, I.len, 0.015, 0.04, lo, at(I.len / 2, 0.2) + ROOM.skirt);
    wbox(c.q('door' + (seed % 4)), I, 0, I.len, 0.01, 0.028, at(I.len / 2, 0.2) + ROOM.dado, at(I.len / 2, 0.2) + ROOM.dado + 0.05);
    // the household's things, a bay at a time, clear of the corners where the columns stand
    for (let u = 1.5, i = 0; u < I.len - 1.5; u += ROOM.bay, i++) {
      const id = seed + n * 97 + i * 13;
      bay(c, I, (Math.floor(hash(id, 690) * 6) + i) % 6, id, u, at(u, 0.2));
    }
  }
  // overhead: downstand beams between the closed walls, strip lights on a conduit run, a fan
  const A = closed[0];
  if (!A) return;
  const I = inner(A, t), span = closed[1] ? Math.abs((closed[1].ox - A.ox) * A.nx + (closed[1].oz - A.oz) * A.nz) - 2 * t : 6, [bw, bd] = ROOM.beam;
  const steel = c.q('pipe'), white = c.q('ac'), dark = c.q('frame_dark');
  for (let u = I.len / 3; u < I.len - 1; u += I.len / 3) wbox(conc, I, u - bw / 2, u + bw / 2, 0, span, ceil - bd, ceil);
  wbox(steel, I, 0.6, I.len - 0.6, span / 2 - 0.012, span / 2 + 0.012, ceil - 0.03, ceil - 0.005);
  for (const f of [1 / 6, 0.5, 5 / 6]) {
    const u = I.len * f;
    wbox(white, I, u - 0.62, u + 0.62, span / 2 - 0.06, span / 2 + 0.06, ceil - 0.085, ceil - 0.03);
    wbox(c.q('plaster_white'), I, u - 0.6, u + 0.6, span / 2 - 0.02, span / 2 + 0.02, ceil - 0.125, ceil - 0.085);
  }
  const fu = I.len * 0.33 + 1.2, fv = span * 0.5;
  wbox(steel, I, fu - 0.015, fu + 0.015, fv - 0.015, fv + 0.015, ceil - 0.42, ceil);
  wdrum(white, I, fu, fv, ceil - 0.52, ceil - 0.42, 0.1, 8);
  wbox(dark, I, fu - 0.7, fu + 0.7, fv - 0.06, fv + 0.06, ceil - 0.48, ceil - 0.47); wbox(dark, I, fu - 0.06, fu + 0.06, fv - 0.7, fv + 0.7, ceil - 0.48, ceil - 0.47);
}
