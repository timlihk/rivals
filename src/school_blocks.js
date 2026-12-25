// The buildings of the Hillside School map as closed shells with enterable voids (src/school_shell.js):
// two five-storey teaching blocks (corridor + open classrooms / labs, the other rooms shut and solid), the
// tall atrium block (one hall with a gallery), two one-storey terrace pavilions with roof decks (art and
// music rooms; the library) and two halls on the lower deck (sports hall; pool hall). schoolBlocks() is
// pure data (also read by the tests); buildBlocks() adds colliders, façades and room surfaces.
import { STYLE } from './hk_config.js';
import { shellOf, roomQuad, rectMinus } from './school_shell.js';
import { scWindows } from './school_windows.js';
import { quadGeo } from './school_geo.js';
import { FIT, wallFit } from './school_fit.js';
import { doorRelief } from './school_doorfit.js';
import { SC_SHELL, SC_TEACH, SC_ATRIUM, SC_PAVILION, SC_HALL } from './school_config.js';

const T = SC_SHELL.wall, I = SC_SHELL.inner, DH = SC_SHELL.doorH;
const mx = (v) => [-v[1], -v[0], v[2], v[3], v[4], v[5], v[6]];   // mirror a void through x = 0
const mirrorBlock = (k, b, rooms) => ({
  ...b, key: k, box: mx(b.box).slice(0, 6), voids: b.voids.map((v) => { const m = mx(v); m[6] = rooms[v[6]] || v[6]; return m; }),
  doorPanels: (b.doorPanels || []).map((d) => ({ ...d, x: -d.x })),
});

function teach() {
  const C = SC_TEACH, [x0, x1, z0, z1] = C.rect, y0 = C.y0, ceil = 11.4;
  const [cz0, cz1] = [C.corridor[2], C.corridor[3]];
  const voids = [
    [C.corridor[0], C.corridor[1], y0, ceil, cz0, cz1, 'corridor'],
    [x0, x0 + T, y0, y0 + DH, -19.5, -16.5, 'door'],
    [x1 - T, x1, y0, y0 + DH, -19.5, -16.5, 'door'],
  ];
  const doorPanels = [];
  const cell = (c) => [C.splits[c] + (c > 0 ? I / 2 : 0), C.splits[c + 1] - (c < 2 ? I / 2 : 0)];
  for (const row of ['n', 's']) for (let c = 0; c < 3; c++) {
    const [a, b] = cell(c), dx = (a + b) / 2 + (row === 'n' ? 1.6 : -1.6), w = C.roomDoor;
    const open = C.open.some(([r, k]) => r === row && k === c);
    const rz = row === 'n' ? C.north : C.south;
    if (open) {
      voids.push([a, b, y0, ceil, rz[0], rz[1], 'class']);
      voids.push([dx - w / 2, dx + w / 2, y0, y0 + DH, row === 'n' ? rz[1] : cz1, row === 'n' ? cz0 : rz[0], 'door']);
    } else doorPanels.push({ x: dx, z: row === 'n' ? cz0 : cz1, side: row === 'n' ? 1 : -1, y: y0, w });
  }
  return { key: 'teachW', box: [x0, x1, y0, C.y1, z0, z1], voids, colour: C.colour, style: STYLE.ribbon, doorPanels };
}

function atrium() {
  const A = SC_ATRIUM, [x0, x1, z0, z1] = A.rect, h = A.hall;
  const voids = [
    [h[0], h[1], h[2], h[3], h[4], h[5], 'atrium'],
    [A.northDoor[0], A.northDoor[1], A.northDoor[2], A.northDoor[3], z0, z0 + T, 'door'],
    [A.southDoor[0], A.southDoor[1], A.y0, A.y0 + 3, z1 - T, z1, 'door'],
    [x0, x0 + T, A.y0, A.y0 + DH, A.sideDoor[0], A.sideDoor[1], 'door'],
    [x1 - T, x1, A.y0, A.y0 + DH, A.sideDoor[0], A.sideDoor[1], 'door'],
  ];
  return { key: 'atrium', box: [x0, x1, A.y0, A.y1, z0, z1], voids, colour: A.colour, style: STYLE.ribbon };
}

function pavilion() {
  const C = SC_PAVILION, [x0, x1, z0, z1] = C.rect, y0 = C.y0, top = C.y1 - 0.4, d = C.doors;
  const voids = [
    [x0 + T, x1 - T, y0, top, z0 + T, z1 - T, 'art'],
    [x1 - T, x1, y0, y0 + DH, d.side[0], d.side[1], 'door'],
    [x0, x0 + T, y0, y0 + DH, d.outer[0], d.outer[1], 'door'],
    [d.south[0], d.south[1], y0, y0 + DH, z1 - T, z1, 'door'],
  ];
  return { key: 'artW', box: [x0, x1, y0, C.y1, z0, z1], voids, colour: C.colour, style: STYLE.ribbon, roofDeck: true };
}

function hall() {
  const C = SC_HALL, [x0, x1, z0, z1] = C.rect, y0 = C.y0, d = C.doors, dh = C.doorH;
  const voids = [
    [x0 + T, x1 - T, y0, C.inner, z0 + T, z1 - T, 'gym'],
    [x0, x0 + T, y0, y0 + dh, d.outer[0], d.outer[1], 'door'],
    [x1 - T, x1, y0, y0 + dh, d.inside[0], d.inside[1], 'door'],
    [d.north[0], d.north[1], y0, y0 + dh, z0, z0 + T, 'door'],
  ];
  return { key: 'gym', box: [x0, x1, y0, C.y1, z0, z1], voids, colour: C.colour, style: STYLE.roof };
}

// All blocks of the map (west originals and their east twins with their own room finishes).
export function schoolBlocks() {
  const t = teach(), p = pavilion(), h = hall();
  return [
    t, mirrorBlock('teachE', t, { class: 'lab' }),
    atrium(),
    p, mirrorBlock('library', p, { art: 'library' }),
    h, mirrorBlock('pool', h, { gym: 'pool' }),
  ];
}

// Room finishes: floor, wall and ceiling material keys of src/school_look.js.
const FINISH = {
  corridor: ['vinyl', 'plaster', 'ceilIn'], class: ['vinyl', 'plasterCool', 'ceilIn'], lab: ['vinylWarm', 'plaster', 'ceilIn'],
  door: ['vinyl', 'plaster', 'plaster'], atrium: ['hallFloor', 'plaster', 'ceilIn'], art: ['vinylWarm', 'plasterWarm', 'ceilIn'],
  library: ['timberFloor', 'plasterWarm', 'ceilIn'], gym: ['timberFloor', 'plaster', 'ceilIn'], pool: ['poolDeck', 'plasterCool', 'ceilIn'],
};
const finishOf = (room, kind) => { const f = FINISH[room] || FINISH.door; return kind === 'floor' ? f[0] : kind === 'ceil' ? f[2] : f[1]; };

// Adds every block: solid colliders, façade walls into the FacadeBatch fb, roof caps (not over roof decks),
// room surfaces and the shut door panels along the corridors. Returns the shells (for dressing).
export function buildBlocks(b, P, fb) {
  const out = [];
  for (const blk of schoolBlocks()) {
    const sh = shellOf(blk), seed = blk.box[0] * 0.37 + blk.box[4] * 0.11;
    for (const s of sh.solids) b.collider(s[0], s[2], s[4], s[1], s[3], s[5], { surface: 'concrete' });
    const st = [5 * 8 + blk.style, seed, SC_SHELL.storey, blk.box[2]];
    for (const f of sh.facade) fb.wall(f.seg[0], f.seg[1], f.seg[2], f.seg[3], f.y0, f.y1, blk.colour, st);
    const [x0, x1, , y1, z0, z1] = blk.box, roofC = [blk.colour[0] * 0.78, blk.colour[1] * 0.78, blk.colour[2] * 0.76];
    if (!blk.roofDeck) fb.cap([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], y1, true, roofC, [STYLE.roof, seed, SC_SHELL.storey, blk.box[2]]);
    const wins = scWindows([blk]);
    for (const f of sh.rooms) for (const r of wallPieces(f, wins)) b.add(P[finishOf(f.room, f.kind)], quadGeo(roomQuad({ ...f, rect: r }), f.n));
    for (const d of blk.doorPanels || []) doorPanel(b, P, d);
    out.push({ ...blk, shell: sh });
  }
  return out;
}

// A room wall face with its window bands cut out (the glazing stands back in the wall: src/school_winframe.js);
// every other face is one piece.
export function wallPieces(f, wins) {
  if (f.kind !== 'wall') return [f.rect];
  const axis = f.axis === 0 ? 'x' : 'z';
  const holes = wins.filter((w) => w.axis === axis && w.room === f.room && Math.abs(w.at - f.at) < 1e-6).map((w) => [w.p, w.q, w.y0, w.y1]);
  return holes.length ? rectMinus(f.rect, holes) : [f.rect];
}

// A shut classroom door on the corridor wall (the room behind it is solid): one panel, drawn by the finish
// program as a veneered leaf in a painted frame (src/school_fit.js).
function doorPanel(b, P, d) {
  wallFit(b, P.fit, FIT.door, d.x, d.y, d.z, d.w + 0.16, 2.4, [0, d.side], Math.round(Math.abs(d.x) * 3) % 16, 0.015);
  doorRelief(b, P.fit, d.x, d.y, d.z, d.w + 0.16, [0, d.side]);
}
