// Furniture of the Hillside School interiors, merged into the map's few materials: classroom desks with the
// chairs turned up on them, lab benches, corridor lockers, canteen tables, library bookcases and reading
// tables, art tables, a piano and a riser, gym mats, folded bleachers and wall hoops. Each placer is one
// object for tools/prop-overlap-audit.mjs; its collider follows the drawn mass. Nothing carries a name.
import { boxAt, flatRect, shadeCard, sidesBox } from './school_geo.js';
import { boxGeo, place } from './geo.js';
import { FIT, wallFit } from './school_fit.js';
import { lockerRelief, pinSheets } from './school_doorfit.js';
import { SC_Y } from './school_config.js';
import { buildHallKit } from './school_hallkit.js';
import { scDeskChair, scChairUp, scChairStack, scStoolUp } from './school_seats.js';
import { lightProp, registryOf } from './destruct_registry.js';
import { skewed } from './school_geo_kit.js';
import { SC_GEO } from './school_geo_config.js';
import { scDeskModels, scChairDecor, scHasModel } from './school_models.js';

const { low: Y0, court: Y1, mid: Y2 } = SC_Y;
const deskHash = (a, b) => { const s = Math.sin(a * 91.7 + b * 47.3) * 24634.6345; return s - Math.floor(s); };
// The floor finish a thing at (x, y) stands on (the room finishes of src/school_blocks.js FINISH), and the
// soft shadow it lays on it.
const floorOf = (P, x, y) => (y >= Y2 ? (x < -20 ? P.vinyl : x > 20 ? P.vinylWarm : P.hallFloor) : y >= Y1 ? (x < 0 ? P.vinylWarm : P.timberFloor) : x < 0 ? P.timberFloor : P.poolDeck);
const shade = (b, P, x0, z0, x1, z1, y, m, kind) => shadeCard(b, floorOf(P, (x0 + x1) / 2, y), x0, z0, x1, z1, y, m, kind);
const legs = (b, mat, x0, x1, z0, z1, y0, y1, t = 0.04) => {
  for (const x of [x0, x1 - t]) for (const z of [z0, z1 - t]) sidesBox(b, mat, x, y0, z, x + t, y1, z + t);
};

// Student desk (1.2 x 0.6 m) with its chair up on it.
// The desk is drawn a few centimetres off its collider and turned a degree or two (SC_GEO.desk), so a room of
// them is not ruled in perfect rows; its collider stays where it was.
export const scDesk = lightProp('smallTable', function scDesk(b, P, x, y, z, k = 0) {
  const top = y + 0.74, J = SC_GEO.desk, d = skewed(b, x, z, (deskHash(x, z) - 0.5) * 2 * J.dx, (deskHash(z, x) - 0.5) * 2 * J.dz, (deskHash(x + z, k) - 0.5) * 2 * J.yaw);
  if (!scDeskModels(d, x, y, z, k + Math.round(x * 3 + z * 7))) { // the scanned desks and chairs, or the box-built ones
    boxAt(d, P.timber, x - 0.6, top - 0.03, z - 0.3, x + 0.6, top, z + 0.3);
    legs(d, P.metalDark, x - 0.57, x + 0.57, z - 0.27, z + 0.27, y, top - 0.03);
    boxAt(d, P.metalDark, x - 0.5, top - 0.16, z - 0.24, x + 0.5, top - 0.14, z + 0.2);   // book tray
    scDeskChair(d, P, x, y, z, top, k + Math.round(x * 3 + z * 7));
  }
  deskThings(d, P, x, top, z, k);
  shade(b, P, x - 0.6, z - 0.3, x + 0.6, z + 0.62, y, 0.22, 0);
  b.collider(x - 0.6, y, z - 0.3, x + 0.6, top, z + 0.3, { surface: 'wood' });
});

// What was left on a desk top: on about one desk in three a closed exercise book, on some a second on it and a
// pencil, each lying at its own angle. Part of the desk (they go with it when it is knocked over) and in one dark
// material the desk group already uses: white paper would be a new batch, and the breakable props of a map have
// an allowance of batches (test/breakprops.test.mjs).
function deskThings(b, P, x, top, z, k) {
  const lay = (cx, cz, w, h, d, ry, y = top + 0.012) => b.add(P.metalDark, place(boxGeo(w, h, d, 0.002), cx, y + h / 2, cz, ry));
  for (const s of [-1, 1]) {
    const h = deskHash(x * 3 + s, z + k), cx = x + s * 0.3 + (deskHash(k, x + s) - 0.5) * 0.14, cz = z + (deskHash(z, k + s) - 0.5) * 0.1, ry = (deskHash(k + s, z) - 0.5) * 0.9;
    if (h < 0.6) continue;
    lay(cx, cz, 0.15, 0.009, 0.21, ry);                                                        // exercise book
    if (h > 0.85) lay(cx + 0.01, cz - 0.008, 0.148, 0.008, 0.208, ry + 0.25, top + 0.021);      // a second on it
    if (h > 0.7) lay(cx + 0.13 * Math.cos(ry), cz - 0.13 * Math.sin(ry), 0.007, 0.007, 0.17, ry + 0.3); // pencil
  }
}

// Lab bench along `axis`: cupboard base, dark top, a sink and two stools tucked under.
export function scLabBench(b, P, x, y, z, len, axis = 'x') {
  const w = axis === 'x' ? len : 1.2, d = axis === 'x' ? 1.2 : len, h = 0.92;
  boxAt(b, P.plaster, x - w / 2 + 0.05, y, z - d / 2 + 0.05, x + w / 2 - 0.05, y + h - 0.04, z + d / 2 - 0.05);
  boxAt(b, P.metalDark, x - w / 2, y + h - 0.04, z - d / 2, x + w / 2, y + h, z + d / 2);
  boxAt(b, P.rail, x - 0.25, y + h, z - 0.2, x + 0.25, y + h + 0.03, z + 0.2);
  boxAt(b, P.rail, x - 0.03, y + h, z - 0.03, x + 0.03, y + h + 0.35, z + 0.03);
  for (const s of [-1, 1]) { // a gas tap pair and a stool turned up on each half
    const u = s * len * 0.3, tx = axis === 'x' ? x + u : x, tz = axis === 'x' ? z : z + u;
    boxAt(b, P.rail, tx - 0.015, y + h, tz - 0.015, tx + 0.015, y + h + 0.16, tz + 0.015); boxAt(b, P.chairA, tx - 0.05, y + h + 0.13, tz - 0.012, tx + 0.05, y + h + 0.15, tz + 0.012);
    scStoolUp(b, P, axis === 'x' ? tx + 0.5 : x + 0.3, y + h, axis === 'x' ? z + 0.3 : tz + 0.5);
  }
  shade(b, P, x - w / 2, z - d / 2, x + w / 2, z + d / 2, y, 0.4, 1);
  b.collider(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, { surface: 'wood' });
}

// Bank of lockers against a wall: face = +1 / -1 along the wall normal (z for axis 'x').
export function scLockers(b, P, x0, x1, y, z, face) {
  const d = 0.45, h = 1.9, zb = face > 0 ? z : z - d, zf = face > 0 ? z + d : z;
  boxAt(b, P.locker, x0, y, zb, x1, y + h, zf);
  wallFit(b, P.fit, FIT.locker, (x0 + x1) / 2, y, face > 0 ? zf : zb, x1 - x0, h, [0, face], Math.round(Math.abs(x0) * 2) % 16, 0.004);
  lockerRelief(b, P.fit, (x0 + x1) / 2, y, face > 0 ? zf : zb, x1 - x0, h, [0, face]);
  shade(b, P, x0, Math.min(zb, zf), x1, Math.max(zb, zf), y, 0.5, 2);
  b.collider(x0, y, Math.min(zb, zf), x1, y + h, Math.max(zb, zf), { surface: 'metal' });
}

// Long canteen table with the chairs up along both sides.
export function scCanteenTable(b0, P, x, y, z, len = 3) {
  const top = y + 0.75, J = SC_GEO.desk, b = skewed(b0, x, z, (deskHash(x, z) - 0.5) * 2 * J.dx, (deskHash(z, x) - 0.5) * 2 * J.dz, (deskHash(z, 5) - 0.5) * J.yaw);
  boxAt(b, P.timber, x - len / 2, top - 0.04, z - 0.42, x + len / 2, top, z + 0.42);
  for (const s of [-1, 1]) boxAt(b, P.metalDark, x + s * (len / 2 - 0.3) - 0.04, y, z - 0.35, x + s * (len / 2 - 0.3) + 0.04, top - 0.04, z + 0.35);
  const real = scHasModel('school_chair'); // scanned chairs stand tucked along both sides (one in eight is away); the box-built ones are turned up on the top
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
    const cx = x - len / 2 + 0.5 + i * ((len - 1) / 2);
    if (!real) scChairUp(b, P, (i + (s > 0)) % 2 ? P.chairA : P.chairB, cx, top, z + s * 0.2, s > 0 ? Math.PI : 0);
    else if (deskHash(cx + s, z) >= 0.125) scChairDecor(b, cx + (deskHash(cx, s) - 0.5) * 0.1, y, z + s * (0.5 + 0.16 * deskHash(cx, z * s)), (s > 0 ? Math.PI : 0) + (deskHash(z, cx * s) - 0.5) * 0.3);
  }
  shade(b0, P, x - len / 2, z - 0.42, x + len / 2, z + 0.42, y, 0.3, 0);
  b0.collider(x - len / 2, y, z - 0.42, x + len / 2, top, z + 0.42, { surface: 'wood' });
}

// Double-sided library bookcase along `axis` with shelves of abstract coloured book blocks.
export function scBookcase(b, P, x, y, z, len, axis = 'z') {
  const h = 2.0, d = 0.9, w = axis === 'x' ? len : d, dd = axis === 'x' ? d : len;
  boxAt(b, P.timber, x - w / 2, y, z - dd / 2, x + w / 2, y + h, z + dd / 2);
  for (const side of [-1, 1]) { // both long faces: shelves of spines, drawn by the finish program
    const id = Math.round(Math.abs(x) + z * 3 + side + 40) % 16;
    if (axis === 'z') wallFit(b, P.fit, FIT.books, x + side * d / 2, y, z, len, h, [side, 0], id, 0.004);
    else wallFit(b, P.fit, FIT.books, x, y, z + side * d / 2, len, h, [0, side], id, 0.004);
  }
  shade(b, P, x - w / 2, z - dd / 2, x + w / 2, z + dd / 2, y, 0.5, 1);
  b.collider(x - w / 2, y, z - dd / 2, x + w / 2, y + h, z + dd / 2, { surface: 'wood' });
}

// Plain table (reading table, art table) w x d at height h.
export function scTable(b, P, x, y, z, w, d, h = 0.76, mat = null) {
  boxAt(b, mat || P.timber, x - w / 2, y + h - 0.05, z - d / 2, x + w / 2, y + h, z + d / 2);
  legs(b, P.metalDark, x - w / 2 + 0.03, x + w / 2 - 0.03, z - d / 2 + 0.03, z + d / 2 - 0.03, y, y + h - 0.05, 0.06);
  shade(b, P, x - w / 2, z - d / 2, x + w / 2, z + d / 2, y, 0.25, 0);
  b.collider(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, { surface: 'wood' });
}

// Solid box prop (gym mat stack, piano, riser, folded bleacher, cupboard, vaulting box).
export function scBlock(b, P, mat, x0, y, z0, x1, h, z1, trim = null) {
  boxAt(b, mat, x0, y, z0, x1, y + h, z1);
  if (trim) boxAt(b, trim, x0 - 0.01, y + h - 0.04, z0 - 0.01, x1 + 0.01, y + h + 0.005, z1 + 0.01);
  shade(b, P, x0, z0, x1, z1, y, Math.min(0.5, 0.2 + h * 0.2), 1);
  b.collider(x0, y, z0, x1, y + h, z1, { surface: 'wood' });
}

// Marker board on a wall (1.2 m high): n = the way it faces ([nx, nz]).
function whiteboard(b, P, x, y, z, len, n, id = 0) {
  wallFit(b, P.fit, FIT.board, x, y, z, len, 1.2, n, id);
}
// Pin board (1.0 m high) with paper sheets.
function pinboard(b, P, x, y, z, len, n, id = 0) {
  wallFit(b, P.fit, FIT.pin, x, y + 1.05, z, len, 1.0, n, id);
  pinSheets(b, P.fit, x, y + 1.05, z, len, 1.0, n, id);
}

function classroom(b, P, x0, x1, z0, z1, board) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  let k = 0;
  for (const dx of [-2.1, 0, 2.1]) for (const dz of [-1.0, 0.5, 2.0]) scDesk(b, P, cx + dx, Y2, cz + dz, k++);
  scTable(b, P, cx - 2.2, Y2, z0 + 0.85, 1.4, 0.7, 0.76);
  if (scHasModel('school_chair')) scChairDecor(b, cx - 2.1, Y2, z0 + 0.42, 0.35);   // the teacher's chair, between the table and the board wall
  scChairStack(b, P, x1 - 0.45, Y2, z1 - 0.5, 5, Math.PI);
  whiteboard(b, P, board > -20 ? x1 - 2.05 : cx, Y2 + 0.95, board, 3.6, [0, 1], Math.round(-x0) % 16); // clear of the south room's door
  if (x0 > -45) pinboard(b, P, x0, Y2, cz + 0.4, 2.4, [1, 0], Math.round(-x0 * 3) % 16);
  else pinboard(b, P, x1, Y2, cz + 0.4, 2.4, [-1, 0], Math.round(-x0 * 3) % 16);
}

function lab(b, P, x0, x1, z0, z1, alongZ) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  if (alongZ) { scLabBench(b, P, cx - 1.6, Y2, cz + 0.6, 4.2, 'z'); scLabBench(b, P, cx + 1.6, Y2, cz + 1.1, 3.2, 'z'); }
  else { scLabBench(b, P, cx + 0.2, Y2, z0 + 1.9, 4.6, 'x'); scLabBench(b, P, cx + 0.2, Y2, z0 + 4.2, 4.6, 'x'); }
  scBlock(b, P, P.plaster, x1 - 0.65, Y2, z0 + 0.1, x1 - 0.05, 2.1, z0 + 1.9, P.metalDark);
  // the cupboard is a fume cupboard: a glazed sash half up over a dark work top, a duct to the ceiling
  boxAt(b, P.pane, x1 - 0.67, Y2 + 0.95, z0 + 0.2, x1 - 0.65, Y2 + 1.95, z0 + 1.8);
  for (const yy of [0.9, 1.42, 1.95]) boxAt(b, P.rail, x1 - 0.685, Y2 + yy, z0 + 0.14, x1 - 0.65, Y2 + yy + 0.05, z0 + 1.86);
  for (const zz of [z0 + 0.14, z0 + 1.81]) boxAt(b, P.rail, x1 - 0.685, Y2 + 0.9, zz, x1 - 0.65, Y2 + 2.0, zz + 0.05);
  boxAt(b, P.plant, x1 - 0.5, Y2 + 2.1, z0 + 0.8, x1 - 0.2, Y2 + 3.35, z0 + 1.2);
  whiteboard(b, P, alongZ ? x0 + 1.9 : cx, Y2 + 0.95, z0, 3.2, [0, 1], Math.round(x0) % 16); // clear of the south lab's door
  pinboard(b, P, x0, Y2, cz + 0.6, 2.0, [1, 0], Math.round(x0 * 3) % 16);
}

export function buildFurniture(b, P) {
  for (const s of [-1, 1]) {
    // corridor lockers on the south wall, between the doors
    for (const [a, c] of [[-41.6, -37.2], [-34.5, -29.3], [-26.6, -23.2]]) scLockers(b, P, s < 0 ? a : -c, s < 0 ? c : -a, Y2, -16, -1);
  }
  classroom(b, P, -37.95, -30.45, -26.6, -20.3, -26.6);
  classroom(b, P, -45.6, -38.25, -15.7, -9.4, -15.7 + 0.02);
  lab(b, P, 30.45, 37.95, -26.6, -20.3, false);
  lab(b, P, 38.25, 45.6, -15.7, -9.4, true);
  // canteen tables on the atrium floor
  for (const s of [-1, 1]) for (const z of [-11.4, -14.6, -17.8]) scCanteenTable(b, P, s * 6.5, Y2, z, 3);
  library(b, P);
  artMusic(b, P);
  gym(b, P);
  poolHall(b, P);
  buildHallKit(b, P);
}

function library(b, P) {
  for (const x of [30.2, 33.6, 37.0]) scBookcase(b, P, x, Y1, 1.4, 5.6, 'z');
  scBookcase(b, P, 44.9, Y1, 2.0, 7.2, 'z');
  for (const [x, z] of [[29.5, 9.6], [40.5, 9.0]]) {
    scTable(b, P, x, Y1, z, 2.6, 1.2);
    // scanned chairs at the reading tables, two a side, one pulled out (no collider: they stand in the table's own ground)
    if (scHasModel('school_chair')) for (const s of [-1, 1]) for (const dx of [-0.65, 0.65]) scChairDecor(b, x + dx + 0.06 * s, Y1, z + s * (0.72 + 0.2 * deskHash(x + dx, s)), (s > 0 ? Math.PI : 0) + (deskHash(dx, x * s) - 0.5) * 0.5);
  }
  scBlock(b, P, P.timber, 25.6, Y1, 6.2, 27.4, 1.05, 8.6, P.metalDark);
}

function artMusic(b, P) {
  scTable(b, P, -42.2, Y1, 0.6, 2.4, 1.3, 0.82, P.plaster);
  scTable(b, P, -40.4, Y1, 5.2, 2.4, 1.3, 0.82, P.plaster);
  scBlock(b, P, P.timber, -45.5, Y1, -2.5, -41.5, 1.9, -1.9, P.metalDark);
  scBlock(b, P, P.metalDark, -27.6, Y1, -2.45, -25.9, 1.25, -1.8, P.timber);
  scBlock(b, P, P.timber, -33.6, Y1, 3.2, -30.6, 0.3, 5.4);
  const reg = registryOf(b);
  for (let i = 0; i < 6; i++) {
    const a = -0.9 + i * 0.36, x = -29 + Math.sin(a) * 3.2, z = 9.5 - Math.cos(a) * 3.2;
    const draw = () => {
      boxAt(b, i % 2 ? P.chairA : P.chairB, x - 0.2, Y1 + 0.42, z - 0.2, x + 0.2, Y1 + 0.46, z + 0.2);
      for (const dx of [-0.17, 0.15]) for (const dz of [-0.17, 0.15]) boxAt(b, P.rail, x + dx, Y1, z + dz, x + dx + 0.025, Y1 + 0.42, z + dz + 0.025);
    };
    if (scHasModel('school_chair')) scChairDecor(b, x, Y1, z, a + Math.PI); // the players' chairs face the riser
    else if (reg) reg.decor('chair', reg.capture(draw)); else draw();
  }
}

function gym(b, P) {
  const x0 = -45.6, x1 = -18.4, z0 = 23.4, z1 = 44.6, cz = (z0 + z1) / 2, lw = 0.05;
  const line = (a0, a1, c0, c1) => boxAt(b, P.chairA, a0, Y0 + 0.002, c0, a1, Y0 + 0.006, c1);
  line(x0 + 1.5, x1 - 1.5, z0 + 2, z0 + 2 + lw); line(x0 + 1.5, x1 - 1.5, z1 - 2 - lw, z1 - 2);
  line(x0 + 1.5, x0 + 1.5 + lw, z0 + 2, z1 - 2); line(x1 - 1.5 - lw, x1 - 1.5, z0 + 2, z1 - 2);
  line((x0 + x1) / 2 - lw, (x0 + x1) / 2 + lw, z0 + 2, z1 - 2);
  for (const [a, c] of [[x0 + 0.3, -35.2], [-28.8, x1 - 0.3]]) scBlock(b, P, P.timber, a, Y0, z0 + 0.05, c, 1.3, z0 + 1.05, P.metalDark);
  scBlock(b, P, P.mat, -43.8, Y0, 41.6, -41.6, 0.5, 43.4);
  scBlock(b, P, P.mat, -40.9, Y0, 41.6, -38.7, 0.5, 43.4);
  scBlock(b, P, P.timber, -26, Y0, 30.8, -24.6, 1.0, 31.4, P.mat);
  for (const [x, dir] of [[x0, 1], [x1, -1]]) {
    boxAt(b, P.line, Math.min(x + dir * 1.2, x + dir * 1.25), Y0 + 2.75, cz - 0.9, Math.max(x + dir * 1.2, x + dir * 1.25), Y0 + 3.8, cz + 0.9);
    boxAt(b, P.metalDark, Math.min(x, x + dir * 1.2), Y0 + 3.2, cz - 0.05, Math.max(x, x + dir * 1.2), Y0 + 3.3, cz + 0.05);
  }
}

function poolHall(b, P) {
  for (const x of [22, 27, 37, 42]) {
    boxAt(b, P.timber, x - 0.9, 0.4 + 0.42, 43.15, x + 0.9, 0.4 + 0.47, 43.55);
    b.collider(x - 0.9, 0.4, 43.15, x + 0.9, 0.4 + 0.47, 43.55, { surface: 'wood' });
    boxAt(b, P.kerb, x - 0.8, 0.4, 43.25, x - 0.6, 0.82, 43.45); boxAt(b, P.kerb, x + 0.6, 0.4, 43.25, x + 0.8, 0.82, 43.45);
  }
  flatRect(b, P.line, 22.6, 41.4, 27.9, 28.1, 0.405);
}
