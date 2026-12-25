// Dressing of Hillside School that nobody can touch: nothing here has a collider, and everything is either
// flat against a wall, above head height, on a roof or on top of a solid that is already there. Roof
// finishes with upstands, plant and rooflights; door frames with their leaves folded back against the wall;
// the daylight side of the room windows; canopy lights; lamps standing on the parapets; drain channels at
// the foot of the retaining walls; ball-stop netting over the court; wall-hung fittings.
import { cylGeo, place, beamGeo } from './geo.js';
import { wallSign } from './school_signs.js';
import { flatRect, boxAt, wallQuad } from './school_geo.js';
import { rectMinus } from './school_shell.js';
import { scWindows } from './school_windows.js';
import { SC_ROOFLIGHT } from './school_day.js';
import { FIT, fitPanel, wallFit } from './school_fit.js';
import { windowBand } from './school_winframe.js';

// the wall finish of each room with windows (src/school_blocks.js FINISH), for the reveals
const WIN_WALL = { class: 'plasterCool', lab: 'plaster', art: 'plasterWarm', library: 'plasterWarm', pool: 'plasterCool' };
import { SC_LAMPS, SC_LAMP_H } from './school_light.js';
import { SC_Y, SC_SHELL, SC_STAIRS, SC_STAIR, SC_RAMPS, SC_WALK, SC_COURT, SC_WELLS, SC_ATRIUM, SC_LOOP, SC_HALL, SC_BRIDGE } from './school_config.js';
import { registryOf } from './destruct_registry.js';
import { buildSteel, entranceSoffit, gymPads } from './school_steel.js';

const { low: Y0, court: Y1, mid: Y2, top: Y3 } = SC_Y, T = SC_SHELL.wall;
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

export function buildDress(b, P, M, blocks, foliage) {
  for (const k of blocks) {
    if (!k.roofDeck) roof(b, P, k.box);
    else flatRect(b, P.deck, k.box[0], k.box[1], k.box[4], k.box[5], k.box[3] + 0.003); // the deck's own top (it was open to the room below)
    for (const v of k.voids) {
      if (v[6] === 'door') door(b, P, k.box, v);
      if (v[3] - v[2] > 6) hallRoof(b, P, v);
    }
  }
  daylight(b, P, blocks);
  rooflight(b, P);
  canopies(b, P);
  parapetLamps(b, P);
  sightEnds(b, P);
  drains(b, P);
  nets(b, P);
  fittings(b, P);
  hallKit(b, P, M);
  stairRails(b, P);
  buildSteel(b, P);
  wallLife(b, P, M, foliage);
  entrance(b, P, M);
}

// Roof steel of a hall: beams across the span between the lamp rows, purlins over them, timber acoustic
// panels in a band round the walls above the doors. Nothing lower than 2.9 m.
function hallRoof(b, P, [x0, x1, y0, y1, z0, z1]) {
  const G = 3.2;
  for (let i = Math.ceil(x0 / G + 0.1); i * G < x1 - 0.3; i++) {
    const x = i * G;
    boxAt(b, P.steelIn, x - 0.1, y1 - 0.62, z0, x + 0.1, y1 - 0.56, z1);
    boxAt(b, P.steelIn, x - 0.012, y1 - 0.56, z0, x + 0.012, y1 - 0.06, z1);
    boxAt(b, P.steelIn, x - 0.1, y1 - 0.06, z0, x + 0.1, y1, z1);
    for (const z of [z0, z1 - 0.3]) boxAt(b, P.steelIn, x - 0.16, y1 - 1.3, z, x + 0.16, y1 - 0.62, z + 0.3); // haunch on a wall pier
  }
  for (let k = Math.ceil(z0 / G + 0.1); k * G < z1 - 0.3; k++) boxAt(b, P.steelIn, x0, y1 - 0.2, k * G - 0.04, x1, y1 - 0.06, k * G + 0.04);
  if (y0 < 1) for (let x = x0 + 1; x + 2.4 < x1; x += 3.2) for (const [z, d] of [[z0, 1], [z1, -1]]) boxAt(b, P.panel, x, y0 + 3.0, Math.min(z, z + d * 0.05), x + 2.4, y0 + 5.2, Math.max(z, z + d * 0.05));
}

// Lamps under a soffit, on the world grid of 4 m that the soffit finish lights (school_surface.js scsoffit).
// When hangTo > y, twin suspension rods carry each fitting from the roof soffit above.
function soffitLamps(b, P, x0, x1, z0, z1, y, hangTo = null) {
  const reg = registryOf(b);
  for (let i = Math.ceil(x0 / 4 - 0.4); (i + 0.5) * 4 < x1 - 0.4; i++) for (let k = Math.ceil(z0 / 4 - 0.45); (k + 0.5) * 4 < z1 - 0.2; k++) {
    const x = (i + 0.5) * 4, z = (k + 0.5) * 4;
    boxAt(b, P.metalDark, x - 0.36, y - 0.06, z - 0.1, x + 0.36, y, z + 0.1);
    const draw = () => flatRect(b, P.light, x - 0.33, x + 0.33, z - 0.075, z + 0.075, y - 0.062, false);
    if (reg) reg.decor('lampFit', reg.capture(draw)); else draw();
    if (hangTo !== null && hangTo > y) {
      for (const dx of [-0.26, 0.26]) boxAt(b, P.metalDark, x + dx - 0.015, y, z - 0.015, x + dx + 0.015, hangTo, z + 0.015);
    }
  }
}

// What holds the canopies up and drains them: downstand beams at the columns, an edge beam, a gutter with
// brackets along the low edge and downpipes; then their lamps.
function canopies(b, P) {
  const [z0, z1] = SC_WALK.z, [x0, x1] = SC_WALK.x, cy = SC_WALK.canopyY;
  const gutter = (a0, a1, z, y) => {
    boxAt(b, P.rail, a0, y, z, a1, y + 0.13, z + 0.14);
    for (let x = a0 + 0.5; x < a1; x += 1.5) boxAt(b, P.metalDark, x - 0.015, y - 0.03, z - 0.02, x + 0.015, y + 0.15, z + 0.16);
  };
  const pipe = (x, z, ya, yb) => {
    b.add(P.rail, place(cylGeo(0.045, 0.045, yb - ya, 8), x, (ya + yb) / 2, z));
    for (let y = ya + 0.5; y < yb; y += 1.4) boxAt(b, P.metalDark, x - 0.07, y, z - 0.07, x + 0.07, y + 0.03, z + 0.07);
  };
  for (let x = x0 + 1; x <= x1 - 1 + 1e-6; x += SC_WALK.colStep) {
    boxAt(b, P.metalDark, x - 0.09, cy - 0.24, z0 + 0.05, x + 0.09, cy, z1 - 0.1);
    if (Math.abs(x) > 3.5 && Math.abs(Math.round(x)) % 12 === 9) pipe(x + 0.24, z1 - 0.5, Y2, cy);
  }
  boxAt(b, P.metalDark, x0, cy - 0.2, z1 - 0.32, x1, cy, z1 - 0.2);
  gutter(x0, x1, z1 + 0.4, cy + 0.08);
  soffitLamps(b, P, x0, x1, z0, z1, cy);
  for (const s of [-1, 1]) { // link bridges
    const [w0, w1] = SC_WELLS[s < 0 ? 0 : 1], [bz0, bz1] = SC_BRIDGE.z;
    soffitLamps(b, P, w0, w1, bz0 - 0.3, bz1 + 0.3, SC_BRIDGE.roofY);
    for (const z of [bz0 - 0.44, bz1 + 0.3]) gutter(w0, w1, z, SC_BRIDGE.roofY + 0.05);
  }
  const C = SC_COURT, [wz0, wz1] = C.wallZ, ry = C.roofY; // court roof: steel across the span, purlins, gutters both sides
  for (let z = wz0 + 0.5; z < wz1; z += 2.75) boxAt(b, P.metalDark, -C.wallX, ry - 0.34, z - 0.08, C.wallX, ry, z + 0.08);
  for (const x of [-9, -3, 3, 9]) boxAt(b, P.metalDark, x - 0.05, ry - 0.14, wz0, x + 0.05, ry, wz1);
  for (const z of [wz0 - 0.46, wz1 + 0.32]) gutter(-C.wallX - 0.3, C.wallX + 0.3, z, ry + 0.2);
  for (const x of [-6, 6]) for (const z of [wz0 - 0.32, wz1 + 0.32]) pipe(x + 0.2, z, Y1, ry + 0.2);
  soffitLamps(b, P, -C.wallX, C.wallX, wz0, wz1, ry - 0.34, ry);
  const [lx0, lx1, lz0, lz1] = SC_LOOP.canopy, ly = SC_LOOP.canopyY; // bus canopy
  for (let x = lx0 + 0.4; x <= lx1; x += (lx1 - lx0 - 0.8) / 4) boxAt(b, P.metalDark, x - 0.08, ly - 0.3, lz0 + 0.4, x + 0.08, ly, lz1 - 0.4);
  for (const z of [lz0 + 0.4, lz1 - 0.4]) boxAt(b, P.metalDark, lx0, ly - 0.22, z - 0.07, lx1, ly, z + 0.07);
  gutter(lx0, lx1, lz0 - 0.19, ly + 0.12);
  pipe(lx0 + 0.62, lz0 + 0.4, Y3, ly); pipe(lx1 - 0.62, lz0 + 0.4, Y3, ly);
  soffitLamps(b, P, lx0, lx1, lz0, lz1, ly);
  for (const s of [-1, 1]) for (const [x, z] of SC_LAMPS.porch) downlight(b, P, s * x, Y0 + SC_LAMP_H.porch + 0.06, z); // hall porches: one each
}
// A recessed downlight under a small slab (its pool is on the ground: school_light.js).
// Light finishes at the far ends of the long sightlines, so a figure at range stands against something
// pale: a precast panel on the walkway-level store of each base column (behind the 60 m walkway line) and a
// screen wall across each end of the top terrace (behind the 52 m plaza lines), each washed by a lamp. Drawn
// only: the panels sit on walls that are already solid, the screens stand on the boundary.
function sightEnds(b, P) {
  const { mid: Y2, top: Y3 } = SC_Y, [[lx, , lz], [px, , pz]] = SC_LAMPS.ends;
  for (const s of [-1, 1]) {
    boxAt(b, P.paleWall, Math.min(s * 54.93, s * 55), Y2 + 0.04, -7.55, Math.max(s * 54.93, s * 55), Y2 + 2.56, -4.25);
    boxAt(b, P.paleWall, Math.min(s * 59.84, s * 59.99), Y3, -38.4, Math.max(s * 59.84, s * 59.99), Y3 + 2.9, -30);
    boxAt(b, P.kerb, Math.min(s * 59.8, s * 59.99), Y3 + 2.9, -38.45, Math.max(s * 59.8, s * 59.99), Y3 + 3.0, -29.95);
    for (const [x, y, z, w] of [[lx, Y2, lz, 55], [px, Y3, pz, 59.84]]) {
      boxAt(b, P.metalDark, Math.min(s * x, s * w), y + 2.47, z - 0.17, Math.max(s * x, s * w), y + 2.56, z + 0.17);
      const reg = registryOf(b), draw = () => boxAt(b, P.light, Math.min(s * (x + 0.02), s * (w - 0.03)), y + 2.455, z - 0.14, Math.max(s * (x + 0.02), s * (w - 0.03)), y + 2.47, z + 0.14);
      if (reg) reg.decor('lampFit', reg.capture(draw)); else draw();
    }
  }
}

function downlight(b, P, x, y, z) {
  boxAt(b, P.metalDark, x - 0.3, y - 0.06, z - 0.1, x + 0.3, y, z + 0.1);
  const reg = registryOf(b), draw = () => flatRect(b, P.light, x - 0.27, x + 0.27, z - 0.075, z + 0.075, y - 0.062, false);
  if (reg) reg.decor('lampFit', reg.capture(draw)); else draw();
}

// Open stair flights: a base plate under every baluster, a mid rail, and the handrail carried on level past
// the top and bottom steps.
function stairRails(b, P) {
  for (const [x, z, y0, y1, w, cheek] of SC_STAIRS) {
    if (cheek) continue;
    const len = ((y1 - y0) / SC_STAIR.rise) * SC_STAIR.run, ze = z - len, n = Math.max(2, Math.round(len / 1.6));
    for (const s of [-1, 1]) {
      const sx = x + s * (w / 2 - 0.08);
      b.add(P.rail, beamGeo(sx, y0 + 0.5, z, sx, y1 + 0.5, ze, 0.03, 0.03));
      boxAt(b, P.rail, sx - 0.03, y0 + 0.97, z, sx + 0.03, y0 + 1.03, z + 0.3);
      boxAt(b, P.rail, sx - 0.03, y1 + 0.97, ze - 0.3, sx + 0.03, y1 + 1.03, ze);
      for (let i = 0; i <= n; i++) {
        const zz = z + ((ze - z) * i) / n, yy = y0 + ((y1 - y0) * i) / n;
        boxAt(b, P.metalDark, sx - 0.07, yy, zz - 0.07, sx + 0.07, yy + 0.02, zz + 0.07);
        boxAt(b, P.metalDark, sx - 0.04, yy + 0.94, zz - 0.045, sx + 0.04, yy + 0.975, zz + 0.045);
      }
    }
  }
}

// The two long retaining walls: bulkhead lamps, level signs, planting spilling over the parapets above.
function wallLife(b, P, M, foliage) {
  const reg = registryOf(b);
  const lamp = (x, y, z) => {
    boxAt(b, P.metalDark, x - 0.17, y + 2.5, z, x + 0.17, y + 2.68, z + 0.11);
    const draw = () => boxAt(b, P.light, x - 0.14, y + 2.52, z + 0.11, x + 0.14, y + 2.62, z + 0.125);
    if (reg) reg.decor('lampFit', reg.capture(draw)); else draw();
    boxAt(b, P.rail, x - 0.012, y + 2.68, z + 0.02, x + 0.012, y + 3.6, z + 0.045); // its conduit
  };
  for (const s of [-1, 1]) {
    for (const [x, y, z] of SC_LAMPS.bulkhead) lamp(s * x, y, z);
    wallSign(b, M, 'level1', s * 12, Y0 + 2.1, 17, 1.6, 0.4, [0, 1], P);
    wallSign(b, M, 'level2', s * 6.8, Y1 + 2.1, -3, 1.6, 0.4, [0, 1], P);
    for (const x of [5, 8.5, 12, 22, 26, 31.5, 35, 43.5, 49, 53, 58]) foliage.add('shrub', s * x, Y1 + 1.8, 16.95, 0.42 + 0.2 * ((x * 7) % 3) / 3, x);
    for (const x of [5, 8, 11.5, 20, 22.5, 48.5, 53, 57.5]) foliage.add('shrub', s * x, Y2 + 1.8, -3.38, 0.42 + 0.2 * ((x * 5) % 3) / 3, x);
  }
}

// Main entrance on the top terrace: a canopy slab on tie rods over the atrium's north door, the name board
// (generic words) over it, a floor mat.
function entrance(b, P, M) {
  const [x0, x1, y0, y1] = SC_ATRIUM.northDoor, z = SC_ATRIUM.rect[2];
  boxAt(b, P.soffit0, x0 - 1.2, y1 + 0.25, z - 2.4, x1 + 1.2, y1 + 0.43, z);
  entranceSoffit(b, P, x0 - 1.2, x1 + 1.2, y1 + 0.25, z - 2.4, z);
  boxAt(b, P.metalDark, x0 - 1.25, y1 + 0.43, z - 2.45, x1 + 1.25, y1 + 0.5, z);
  for (const x of [x0 - 0.9, x1 + 0.9]) b.add(P.rail, beamGeo(x, y1 + 0.45, z - 2.2, x, y1 + 2.1, z - 0.02, 0.03, 0.03));
  for (const s of [-1, 1]) for (const [x, lz] of SC_LAMPS.entrance) downlight(b, P, s * x, y1 + 0.25, lz);
  wallSign(b, M, 'name', 0, y1 + 1.35, z, 6.4, 0.8, [0, -1], P);
  boxAt(b, P.metalDark, x0 + 0.36, y0 + 0.002, z - 1.54, x1 - 0.36, y0 + 0.012, z - 0.26);
  flatRect(b, P.tyre, x0 + 0.42, x1 - 0.42, z - 1.48, z - 0.32, y0 + 0.014);
}

// Flat roof: screed inside a kerbed upstand, plant on pads, rooflights on the two halls.
function roof(b, P, [x0, x1, , y, z0, z1]) {
  const u = 0.35, h = 0.5;
  flatRect(b, P.roof, x0 + u, x1 - u, z0 + u, z1 - u, y + 0.1);
  for (const [a, c, d, e] of [[x0, x1, z0, z0 + u], [x0, x1, z1 - u, z1], [x0, x0 + u, z0 + u, z1 - u], [x1 - u, x1, z0 + u, z1 - u]]) boxAt(b, P.kerb, a, y, d, c, y + h, e);
  const hall = y < 10, n = hall ? 4 : 3;
  for (let i = 0; i < n; i++) {
    const cx = x0 + ((x1 - x0) * (i + 0.5)) / n, r = hash(cx, z0), cz = z0 + 3 + r * (z1 - z0 - 6);
    if (hall) { // a rooflight: glass on a kerb
      boxAt(b, P.kerb, cx - 1.1, y, z0 + 3, cx + 1.1, y + 0.45, z1 - 3);
      boxAt(b, P.pane, cx - 0.95, y + 0.45, z0 + 3.15, cx + 0.95, y + 0.5, z1 - 3.15);
      continue;
    }
    boxAt(b, P.kerb, cx - 1.3, y, cz - 0.9, cx + 1.3, y + 0.25, cz + 0.9);
    boxAt(b, P.plant, cx - 1.1, y + 0.25, cz - 0.7, cx + 1.1, y + 1.5 + r, cz + 0.7);
    b.add(P.rail, place(cylGeo(0.07, 0.07, z1 - z0 - 2, 6), cx + 1.6, y + 0.3, (z0 + z1) / 2, 0, Math.PI / 2));
    for (let pz = z0 + 2; pz <= z1 - 2 + 1e-6; pz += 4) boxAt(b, P.kerb, cx + 1.46, y, pz - 0.12, cx + 1.74, y + 0.25, pz + 0.12);
  }
}

// Which way a void's thin slab faces: [axis, lo, hi, at, sign towards the block's middle].
function across(box, v) {
  const alongZ = v[1] - v[0] < v[5] - v[4];
  return alongZ ? ['z', v[4], v[5], (v[0] + v[1]) / 2, Math.sign((box[0] + box[1]) / 2 - v[0]) || 1]
    : ['x', v[0], v[1], (v[4] + v[5]) / 2, Math.sign((box[4] + box[5]) / 2 - v[4]) || 1];
}
// Lays a box given along-wall and through-wall ranges.
const slab = (b, mat, axis, a0, a1, t0, t1, y0, y1) => (axis === 'z' ? boxAt(b, mat, Math.min(t0, t1), y0, a0, Math.max(t0, t1), y1, a1) : boxAt(b, mat, a0, y0, Math.min(t0, t1), a1, y1, Math.max(t0, t1)));

// Door opening: a steel frame in the reveal, and the two glazed leaves opened flat against the wall inside.
function door(b, P, box, v) {
  const [axis, a0, a1, at, s] = across(box, v), y0 = v[2], y1 = v[3], f = 0.07, th = Math.max(v[1] - v[0], v[5] - v[4]) > 3 ? 0.22 : 0.16;
  for (const [p, q] of [[a0, a0 + f], [a1 - f, a1]]) slab(b, P.leaf, axis, p, q, at - th, at + th, y0, y1);
  slab(b, P.leaf, axis, a0, a1, at - th, at + th, y1 - f, y1);
  const w = (a1 - a0) / 2, t0 = at + s * (th + 0.03), t1 = t0 + s * 0.05, top = y1 - f;
  for (const [p, q] of [[a0 - w, a0 - 0.02], [a1 + 0.02, a1 + w]]) {
    for (const [c, d, e, g] of [[p, q, y0 + 0.02, y0 + 0.25], [p, q, top - 0.12, top], [p, p + 0.1, y0 + 0.25, top - 0.12], [q - 0.1, q, y0 + 0.25, top - 0.12], [p, q, y0 + 0.98, y0 + 1.1]]) slab(b, P.leaf, axis, c, d, t0, t1, e, g);
    slab(b, P.pane, axis, p + 0.1, q - 0.1, t0 + s * 0.015, t1 - s * 0.015, y0 + 0.25, top - 0.12);
    slab(b, P.rail, axis, p + 0.02, q - 0.02, t0, t1 + s * 0.004, y0 + 0.02, y0 + 0.2);             // kick plate
    slab(b, P.rail, axis, p + 0.14, q - 0.14, t1, t1 + s * 0.05, y0 + 1.02, y0 + 1.06);             // push bar
  }
}

// The room side of the windows the cladding draws outside (src/school_windows.js): one pane panel per band
// (sky, mullions, dirt and blinds are drawn by its finish) with a sill board under it; the halls' clerestory
// also shows from outside as dark glass in a frame, flush on the hall wall.
function daylight(b, P, blocks) {
  for (const w of scWindows(blocks)) {
    const { p, q, y0, y1, hall } = w, [nx, nz] = w.n, zs = w.axis === 'z', o = zs ? nz : nx, at = w.at - o * 0.012, ax = zs ? 'x' : 'z';
    windowBand(b, P, w, P[WIN_WALL[w.room] || 'plaster']);
    if (!hall) continue;
    const n = Math.round((q - p) / 1.35), e = w.shell + o * 0.02;
    slab(b, P.pane, ax, p, q, e, e + o * 0.02, y0, y1);
    for (let i = 0; i <= n; i++) { const u = p + ((q - p) * i) / n; slab(b, P.metalDark, ax, u - 0.04, u + 0.04, e, e + o * 0.07, y0 - 0.06, y1 + 0.06); }
    for (const f of [y0 - 0.08, y1]) slab(b, P.metalDark, ax, p, q, e, e + o * 0.09, f, f + 0.08);
  }
}

// The atrium rooflight: glazing set in the ceiling over the south half of the hall (the sun it lets in is
// worked out in src/school_day.js), its kerb and dark glass on the roof.
function rooflight(b, P) {
  const [x0, x1, z0, z1] = SC_ROOFLIGHT.rect, y = SC_ROOFLIGHT.y, top = SC_ATRIUM.y1;
  b.add(P.fit, fitPanel(FIT.pane, [x0, y - 0.045, z0], [1, 0, 0], [0, 0, 1], x1 - x0, z1 - z0, 3));
  for (const [a, c, d, e] of [[x0 - 0.12, x1 + 0.12, z0 - 0.12, z0], [x0 - 0.12, x1 + 0.12, z1, z1 + 0.12], [x0 - 0.12, x0, z0, z1], [x1, x1 + 0.12, z0, z1]]) boxAt(b, P.steelIn, a, y - 0.3, d, c, y, e);
  boxAt(b, P.kerb, x0 - 0.2, top, z0 - 0.2, x1 + 0.2, top + 0.5, z1 + 0.2);
  boxAt(b, P.pane, x0, top + 0.5, z0, x1, top + 0.56, z1);
}

// A lamp standing on a parapet: post, arm out over the lower terrace side, head.
function parapetLamps(b, P) {
  const reg = registryOf(b);
  const lamp = (x, y, z) => {
    b.add(P.rail, place(cylGeo(0.035, 0.05, 2.1, 8), x, y + 1.05, z));
    boxAt(b, P.rail, x - 0.03, y + 2.06, z - 0.75, x + 0.03, y + 2.12, z + 0.05);
    boxAt(b, P.metalDark, x - 0.11, y + 1.98, z - 0.95, x + 0.11, y + 2.08, z - 0.5);
    const draw = () => flatRect(b, P.light, x - 0.08, x + 0.08, z - 0.9, z - 0.55, y + 1.975, false);
    if (reg) reg.decor('lampFit', reg.capture(draw)); else draw();
  };
  for (const s of [-1, 1]) for (const [x, y, z] of SC_LAMPS.parapet) lamp(s * x, y + 1.85, z);
}

// Slot drains along the foot of the two long retaining walls, broken where a stair or ramp lands.
function drains(b, P) {
  const cut = SC_STAIRS.map(([x, , , , w]) => [x - w / 2 - 0.4, x + w / 2 + 0.4, -9, 99]).concat(SC_RAMPS.map((r) => [Math.min(r.x, r.land[0]) - 21, Math.max(r.x, r.land[1]) + 21, 0, 99].map((c, i) => (i < 2 ? Math.max(-41, Math.min(41, c)) : c))));
  for (const [z, y] of [[17.25, Y0], [-2.75, Y1]]) {
    const holes = y === Y0 ? cut : cut.concat(SC_WELLS.flatMap(([a, c]) => [[a, c, 0, 99], [-c, -a, 0, 99]]), [[-46, -24, 0, 99], [24, 46, 0, 99]]);
    for (const [x0, x1] of rectMinus([-59.5, 59.5, 0, 1], holes)) {
      flatRect(b, P.metalDark, x0, x1, z - 0.09, z + 0.09, y + 0.004);
      flatRect(b, P.grate, x0, x1, z - 0.09, z + 0.09, y + 0.012);
    }
  }
}

// Ball-stop netting from above head height to the court roof, along both long sides.
function nets(b, P) {
  const [x0, x1] = SC_COURT.rect, [z0, z1] = SC_COURT.wallZ;
  const ry = SC_COURT.roofY, yb = Y1 + 2.5, n = 6, step = (x1 - x0) / n;
  for (const z of [z0 - 0.1, z1 + 0.1]) {
    wallQuad(b, P.net, x0, z, x1, z, yb, ry);
    for (let i = 0; i <= n; i++) boxAt(b, P.rail, x0 + i * step - 0.025, yb - 0.06, z - 0.025, x0 + i * step + 0.025, ry, z + 0.025);
    for (let i = 0; i < n * 6; i++) { // tension wire along the foot of the mesh, hanging a little between the droppers
      const t = (i % 6) / 6, t1 = t + 1 / 6, sag = (u) => -0.09 * 4 * u * (1 - u), xa = x0 + (i / 6) * step, ya = yb + Math.min(sag(t), sag(t1));
      boxAt(b, P.rail, xa, ya - 0.012, z - 0.012, xa + step / 6, ya + 0.012, z + 0.012);
    }
    boxAt(b, P.rail, x0, (yb + ry) / 2 - 0.012, z - 0.012, x1, (yb + ry) / 2 + 0.012, z + 0.012);
  }
}

// Wall-hung fittings on the retaining walls and block fronts: drinking fountains, service cabinets,
// rainwater pipes, and the condensers of the pavilions' air conditioning high on their walls.
function fittings(b, P) {
  for (const s of [-1, 1]) {
    for (const [x, y, z] of [[s * 26, Y0, 17], [s * 44, Y1, -3], [s * 8, Y1, -3]]) { // fountain: basin, splash plate, spout
      boxAt(b, P.steel, x - 0.25, y + 0.78, z, x + 0.25, y + 0.95, z + 0.3);
      boxAt(b, P.steel, x - 0.3, y + 0.95, z, x + 0.3, y + 1.4, z + 0.02);
      boxAt(b, P.rail, x - 0.015, y + 0.95, z + 0.2, x + 0.015, y + 1.07, z + 0.23);
      boxAt(b, P.rail, x - 0.03, y + 0.2, z + 0.02, x + 0.03, y + 0.78, z + 0.08);
    }
    for (const [x, y, z, w, h] of [[s * 37, Y0, 17, 1.1, 1.5], [s * 10.5, Y1, -3, 0.8, 1.2], [s * 56.5, Y1, -3, 1.2, 1.6], [s * 51, Y0, 17, 0.7, 0.9]]) { // cabinets
      boxAt(b, P.plant, x - w / 2, y + 0.5, z, x + w / 2, y + 0.5 + h, z + 0.14);
      boxAt(b, P.metalDark, x - 0.01, y + 0.55, z + 0.14, x + 0.01, y + 0.45 + h, z + 0.15);
    }
    for (const [x, z, y0, y1] of [[s * 46.12, -9.2, Y2, 26], [s * 21.88, -9.2, Y2, 26], [s * 13.12, -9.2, Y2, 21], [s * 46.12, 12.9, Y1, Y2], [s * 23.88, 12.9, Y1, Y2]]) {
      b.add(P.rail, place(cylGeo(0.055, 0.055, y1 - y0, 8), x, (y0 + y1) / 2, z + 0.26));
    }
    for (const z of [2, 6]) { // condensers on brackets, 2.4 m up the pavilion's court-side wall
      const x = s * 23.98, o = -s * 0.5;
      boxAt(b, P.plant, Math.min(x, x + o), Y1 + 2.5, z - 0.45, Math.max(x, x + o), Y1 + 3.15, z + 0.45);
      boxAt(b, P.metalDark, Math.min(x, x + o) - 0.01, Y1 + 2.56, z - 0.3, Math.max(x, x + o) + 0.01, Y1 + 3.09, z + 0.3);
    }
  }
}

// Sports hall: wall bars flat on the south wall, a scoreboard and a wall clock high on the west wall; pool
// hall: depth marks band, a ring and a pole on brackets. All within 0.15 m of a wall.
// A plate for each teaching-level room on its corridor side: at door-head height past where the open leaf folds
// back against the wall (beside the door it would be behind the leaf, or behind the lockers), and the floor
// directory on the lift core's west face in the atrium.
export const SC_PLATE = { y: 2.1, w: 0.5, h: 0.25, x: [30.45, 41.38] };
function roomPlates(b, P, M) {
  const K = SC_PLATE, y = SC_Y.mid + K.y;
  for (const s of [-1, 1]) {
    wallSign(b, M, s < 0 ? 'r301' : 'r303', s * K.x[0], y, -20, K.w, K.h, [0, 1], P);
    wallSign(b, M, s < 0 ? 'r302' : 'r304', s * K.x[1], y, -16, K.w, K.h, [0, -1], P);
  }
  const [c0, , cz0, cz1] = SC_ATRIUM.core;
  wallSign(b, M, 'directory', c0, SC_Y.mid + 1.75, (cz0 + cz1) / 2, 1.7, 0.85, [-1, 0], P);
}

function hallKit(b, P, M) {
  const z = 45 - T;
  for (const x0 of [-44, -40.5, -26.5, -23]) {
    for (const u of [0, 0.85, 1.7]) boxAt(b, P.timber, x0 + u, Y0 + 0.1, z - 0.09, x0 + u + 0.07, Y0 + 2.6, z);
    for (let y = 0.3; y < 2.6; y += 0.19) boxAt(b, P.timber, x0, Y0 + y, z - 0.07, x0 + 1.77, Y0 + y + 0.035, z - 0.035);
  }
  const wx = -46 + T;
  boxAt(b, P.metalDark, wx, Y0 + 4.1, 31, wx + 0.1, Y0 + 5.3, 34);
  for (const [a, c] of [[31.3, 32.2], [32.8, 33.7]]) boxAt(b, P.light, wx + 0.1, Y0 + 4.4, a, wx + 0.105, Y0 + 5, c);
  b.add(P.line, place(cylGeo(0.3, 0.3, 0.04, 20), wx + 0.03, Y0 + 4.7, 36.5, 0, 0, Math.PI / 2));
  gymPads(b, P, wx);
  const ex = 46 - T;
  boxAt(b, P.busTrim, ex - 0.01, Y0 + 0.4 + 1.5, 28.5, ex, Y0 + 0.4 + 1.62, 40);
  boxAt(b, P.rail, ex - 0.09, Y0 + 2.1, 30, ex - 0.06, Y0 + 2.13, 34.5);
  b.add(P.chairA, place(cylGeo(0.36, 0.36, 0.09, 18), ex - 0.06, Y0 + 1.9, 37, 0, 0, Math.PI / 2));
  wallSign(b, M, 'gym', -32, Y0 + 3.5, 23 + T, 3.2, 0.8, [0, 1], P);
  roomPlates(b, P, M);
  wallSign(b, M, 'pool', 32, Y0 + 3.5, 23 + T, 3.2, 0.8, [0, 1], P);
  const [px0, px1, pz0, pz1] = SC_HALL.pool.rect; // backstroke flags over both ends of the pool, lane numbers on the end wall
  for (const x of [px0 + 4, px1 - 4]) {
    boxAt(b, P.rail, x - 0.008, Y0 + 2.9, 23 + T, x + 0.008, Y0 + 2.915, 45 - T);
    for (let k = 0, zz = pz0 - 2; zz < pz1 + 2; zz += 0.45, k++) boxAt(b, [P.chairA, P.line, P.chairB][k % 3], x - 0.006, Y0 + 2.62, zz, x + 0.006, Y0 + 2.9, zz + 0.3);
  }
  for (let i = 0; i < SC_HALL.pool.lanes; i++) {
    const zz = pz0 + ((pz1 - pz0) * (i + 0.5)) / SC_HALL.pool.lanes;
    boxAt(b, P.busTrim, ex - 0.012, Y0 + 2.0, zz - 0.2, ex, Y0 + 2.4, zz + 0.2);
    boxAt(b, P.line, ex - 0.02, Y0 + 2.08, zz - 0.03 - 0.02 * i, ex - 0.012, Y0 + 2.32, zz + 0.03 + 0.02 * i);
  }
}
