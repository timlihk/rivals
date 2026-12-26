// What a school left behind for the summer, in the Hillside School rooms, for the high and ultra tiers
// (src/school_geo_kit.js): the teacher's desk with its marking and a mug, bins by the door, cardboard boxes in a
// corner, a clock over the board, a projector on the ceiling; boxes and a bag left on the corridor lockers, a
// cable tray and smoke detectors along the corridor ceiling; trays and bins at the servery; books left on the
// library tables and a trolley; music stands at the music room's chairs; balls, cones and a ball cart in the
// sports hall; kickboards, floats and a lifebuoy in the pool hall. Drawn only: nothing here collides, nothing is
// taller than a knee unless it stands against a wall, on a solid that is already there, or hangs overhead.
import * as THREE from 'three';
import { shell, turned, sheet, drum, lying, ball, h01 } from './school_geo_kit.js';
import { SC_Y } from './school_config.js';
import { beamGeo } from './geo.js';
import { geoLabs } from './school_geo_labs.js';

const { low: Y0, court: Y1, mid: Y2 } = SC_Y;
const both = (fn) => { fn(-1); fn(1); };

// A pile of n flat things (exercise books, folders, trays) on y, each turned a little.
function pile(b, mats, x, y, z, w, d, t, n, k) {
  for (let i = 0; i < n; i++) turned(b, mats[i % mats.length], x + (h01(k, i) - 0.5) * 0.03, y + i * t, z + (h01(i, k) - 0.5) * 0.03, w, t * 0.92, d, (h01(k + i, 3) - 0.5) * 0.25);
}
// A cardboard box w x h x d, a strip of tape across its flaps.
function carton(b, H, x, y, z, w, h, d, yaw) {
  turned(b, H.timber, x, y, z, w, h, d, yaw, 0.008);
  turned(b, H.white, x, y + h, z, w * 0.98, 0.004, 0.05, yaw);
}
// A waste bin and a recycling box side by side along x at (x, z) on floor y.
function bins(b, H, x, y, z) {
  drum(b, H.metalDark, x, y, z, 0.17, 0.14, 0.38, 10, true);
  drum(b, H.metalDark, x, y, z, 0.14, 0.14, 0.01, 10);
  shell(b, H.chairB, x + 0.26, y, z - 0.17, x + 0.58, y + 0.46, z + 0.17);
  shell(b, H.white, x + 0.3, y + 0.46, z - 0.13, x + 0.54, y + 0.47, z + 0.13);
}
// A wall clock on the wall face at (x, z) facing n ([nx, nz]).
function clock(b, H, x, y, z, n) {
  lying(b, H.metalDark, n[0] ? 'x' : 'z', x + n[0] * 0.025, y, z + n[1] * 0.025, 0.16, 0.05, 16);
  lying(b, H.white, n[0] ? 'x' : 'z', x + n[0] * 0.052, y, z + n[1] * 0.052, 0.14, 0.004, 16);
  shell(b, H.metalDark, x + n[0] * 0.055 - 0.005, y - 0.005, z + n[1] * 0.055 - 0.005, x + n[0] * 0.058 + 0.005, y + 0.1, z + n[1] * 0.058 + 0.005);
}
// A projector under the ceiling at (x, z): a drop pole and the body.
function projector(b, H, x, z, ceil) {
  shell(b, H.white, x - 0.02, ceil - 0.55, z - 0.02, x + 0.02, ceil, z + 0.02, false);
  turned(b, H.white, x, ceil - 0.68, z, 0.36, 0.13, 0.3, 0, 0.02);
  lying(b, H.metalDark, 'z', x + 0.09, ceil - 0.615, z - 0.16, 0.035, 0.03, 10);
}

// The teacher's desk top at y: marking, a box file, a mug, a paper or two.
function teacherDesk(b, H, x, y, z, k) {
  pile(b, [H.chairB, H.chairA, H.white, H.leaf], x - 0.35, y, z - 0.05, 0.21, 0.3, 0.012, 7 + (k % 4), k);
  turned(b, H.leaf, x + 0.1, y, z - 0.12, 0.08, 0.32, 0.26, 0.1 * k);
  drum(b, H.white, x + 0.4, y, z + 0.1, 0.045, 0.04, 0.1, 10);
  sheet(b, H.white, x + 0.05, y + 0.002, z + 0.15, 0.21, 0.3, 0.4 + k);
}

function classroom(b, H, [x0, x1, z0, z1], o) {
  const ceil = Y2 + 3.4, cx = (x0 + x1) / 2;
  teacherDesk(b, H, o.desk[0], Y2 + 0.76, o.desk[1], o.k);
  bins(b, H, o.bins[0], Y2, o.bins[1]);
  carton(b, H, o.corner[0], Y2, o.corner[1], 0.5, 0.36, 0.42, 0.15);
  carton(b, H, o.corner[0] + 0.05, Y2 + 0.36, o.corner[1] - 0.04, 0.42, 0.3, 0.36, -0.2);
  carton(b, H, o.corner[0] - 0.08, Y2, o.corner[1] + 0.52, 0.44, 0.3, 0.4, 0.5);
  clock(b, H, o.clock[0], Y2 + 2.65, o.clock[1], o.clockN);
  projector(b, H, o.proj[0], o.proj[1], ceil);
  // under a desk, a ball someone forgot; by the back wall, a bag; a sheet of paper on the floor
  ball(b, H.chairA, o.ball[0], Y2, o.ball[1], 0.11, 10);
  turned(b, H.chairB, o.bag[0], Y2, o.bag[1], 0.32, 0.4, 0.16, 0.3, 0.04);
  turned(b, H.metalDark, o.bag[0], Y2 + 0.4, o.bag[1], 0.1, 0.03, 0.03, 0.3);
  sheet(b, H.white, cx + 0.8, Y2 + 0.002, z0 + (z1 - z0) * 0.55, 0.21, 0.3, 1.1 + o.k);
}

function corridor(b, H, s) {
  const X = (x) => s * x, ceil = Y2 + 3.4;
  // on the lockers (top at 1.9 m, the bank 0.45 m deep against z = -16)
  carton(b, H, X(-40.2), Y2 + 1.9, -16.24, 0.5, 0.32, 0.4, 0.1 * s);
  turned(b, H.chairA, X(-33.1), Y2 + 1.9, -16.25, 0.34, 0.38, 0.2, -0.2 * s, 0.04);
  pile(b, [H.leaf, H.chairB, H.white], X(-30.4), Y2 + 1.9, -16.22, 0.24, 0.32, 0.03, 5, 3 + s);
  ball(b, H.chairA, X(-24.6), Y2 + 1.9, -16.22, 0.12, 10);
  carton(b, H, X(-25.6), Y2 + 1.9, -16.24, 0.42, 0.26, 0.38, -0.12 * s);
  // the cable tray on brackets along the north wall under the ceiling, smoke detectors down the middle
  const [a, c] = [Math.min(X(-45.6), X(-22.4)), Math.max(X(-45.6), X(-22.4))];
  shell(b, H.steel, a, ceil - 0.3, -19.97, c, ceil - 0.26, -19.67);
  for (let x = a + 0.6; x < c; x += 1.6) shell(b, H.steel, x - 0.02, ceil - 0.31, -19.97, x + 0.02, ceil, -19.94, false);
  for (let x = a + 2; x < c; x += 6) drum(b, H.white, x, ceil - 0.05, -18, 0.06, 0.06, 0.05, 12);
}

function canteen(b, H) {
  // trays stacked on the servery counter (top at 0.98 m), cutlery boxes beside them
  for (const x of [-5.2, -1.4, 3.6]) pile(b, [H.chairB, H.chairB, H.leaf], x, Y2 + 0.98, -23.8, 0.46, 0.34, 0.025, 9 + (Math.abs(x * 3) % 5), x);
  for (const x of [-3.2, 1.6]) shell(b, H.white, x - 0.2, Y2 + 0.98, -23.95, x + 0.2, Y2 + 1.08, -23.65);
  // a napkin box and a sauce bottle on some tables (tops at 0.75 m)
  both((s) => {
    for (const z of [-11.4, -17.8]) {
      shell(b, H.white, s * 6.5 - 0.08, Y2 + 0.75, z - 0.05, s * 6.5 + 0.08, Y2 + 0.85, z + 0.05);
      drum(b, H.chairA, s * 6.5 + 0.2, Y2 + 0.75, z + 0.02, 0.03, 0.035, 0.18, 8);
    }
  });
  // sorting bins against the back wall past the servery: general, paper, cans
  [H.metalDark, H.chairB, H.chairA].forEach((m, i) => {
    const x = 7.4 + i * 0.46;
    shell(b, m, x, Y2, -26.58, x + 0.42, Y2 + 0.82, -26.18);
    shell(b, H.white, x + 0.05, Y2 + 0.82, -26.54, x + 0.37, Y2 + 0.83, -26.22);
  });
}

function library(b, H) {
  // books left on the reading tables (tops at 0.76 m) and on top of the cases (2.0 m)
  for (const [x, z, k] of [[29.5, 9.6, 1], [40.5, 9.0, 2]]) {
    pile(b, [H.chairB, H.leaf, H.chairA, H.timber], x - 0.6, Y1 + 0.76, z + 0.2, 0.2, 0.27, 0.03, 4, k);
    pile(b, [H.leaf, H.chairA], x + 0.5, Y1 + 0.76, z - 0.25, 0.17, 0.24, 0.025, 2, k + 5);
    turned(b, H.white, x + 0.1, Y1 + 0.76, z + 0.3, 0.32, 0.02, 0.24, 0.6);
  }
  for (const [x, z] of [[30.2, -0.6], [33.6, 3.1], [37.0, 0.4], [44.9, 4.2]]) pile(b, [H.chairB, H.leaf, H.chairA], x, Y1 + 2.0, z, 0.2, 0.28, 0.03, 3, x + z);
  // a returns trolley by the desk: two shelves of books on a frame on castors
  const tx = 28.6, tz = 6.6;
  for (const y of [0.12, 0.55]) shell(b, H.timber, tx - 0.45, Y1 + y, tz - 0.22, tx + 0.45, Y1 + y + 0.03, tz + 0.22);
  for (const dx of [-0.43, 0.41]) for (const dz of [-0.2, 0.18]) shell(b, H.metalDark, tx + dx, Y1, tz + dz, tx + dx + 0.02, Y1 + 0.95, tz + dz + 0.02, false);
  for (let i = 0; i < 9; i++) for (const y of [0.15, 0.58]) {
    const m = [H.chairB, H.leaf, H.chairA, H.timber][(i + (y > 0.3)) % 4];
    shell(b, m, tx - 0.42 + i * 0.09, Y1 + y, tz - 0.12, tx - 0.35 + i * 0.09, Y1 + y + 0.2 + 0.05 * h01(i, y), tz + 0.12);
  }
}

// Music stands in front of the arc of chairs (centre (-29, 9.5), chairs at 3.2 m): each a pole on a tripod and a
// tilted desk facing its chair.
function music(b, H) {
  for (let i = 0; i < 6; i++) {
    const a = -0.9 + i * 0.36, x = -29 + Math.sin(a) * 2.55, z = 9.5 - Math.cos(a) * 2.55;
    shell(b, H.metalDark, x - 0.012, Y1, z - 0.012, x + 0.012, Y1 + 1.0, z + 0.012);
    for (let k = 0; k < 3; k++) { const t = a + k * 2.1; turned(b, H.metalDark, x + Math.sin(t) * 0.13, Y1, z - Math.cos(t) * 0.13, 0.02, 0.02, 0.28, -t); }
    turned(b, H.metalDark, x, Y1 + 1.0, z, 0.5, 0.32, 0.015, -a);
  }
}

// The art room: jars and pots on the tables (tops at 0.82 m), a roll of paper, easels folded against the walls.
function art(b, H) {
  for (const [x, z, k] of [[-42.2, 0.6, 1], [-40.4, 5.2, 2]]) {
    for (let i = 0; i < 5; i++) drum(b, [H.white, H.chairA, H.chairB][i % 3], x - 0.8 + i * 0.32 + 0.1 * h01(k, i), Y1 + 0.82, z - 0.3 + 0.4 * h01(i, k), 0.05, 0.045, 0.1 + 0.05 * h01(k + i, 1), 10);
    lying(b, H.white, 'x', x + 0.4, Y1 + 0.82 + 0.05, z + 0.35, 0.05, 0.9, 10);
  }
  for (const [x, z, n] of [[-45.45, 4.5, [1, 0]], [-45.45, 6.0, [1, 0]], [-45.45, 2.4, [1, 0]]]) {
    const top = Y1 + 1.75, foot = x + n[0] * 0.5;   // legs leaning from the floor 0.5 m out up to the wall
    for (const dz of [-0.28, 0.28]) b.add(H.timber, beamGeo(foot, Y1, z + dz, x + n[0] * 0.04, top, z + dz * 0.6, 0.035, 0.035));
    b.add(H.timber, beamGeo(foot - n[0] * 0.18, Y1 + 0.75, z - 0.3, foot - n[0] * 0.18, Y1 + 0.75, z + 0.3, 0.03, 0.05));
  }
}

function gym(b, H) {
  // a ball cart against the south wall: a cage on castors full of balls
  const cx = -36.2, cz = 43.9;
  shell(b, H.metalDark, cx - 0.5, Y0 + 0.1, cz - 0.3, cx + 0.5, Y0 + 0.13, cz + 0.3);
  for (const dx of [-0.49, 0.47]) for (const dz of [-0.29, 0.27]) shell(b, H.rail, cx + dx, Y0, cz + dz, cx + dx + 0.02, Y0 + 0.95, cz + dz + 0.02);
  for (const y of [0.5, 0.93]) for (const dz of [-0.29, 0.27]) shell(b, H.rail, cx - 0.49, Y0 + y, cz + dz, cx + 0.49, Y0 + y + 0.02, cz + dz + 0.02);
  for (let i = 0; i < 10; i++) ball(b, i % 3 ? H.chairA : H.white, cx - 0.32 + (i % 4) * 0.21, Y0 + 0.13 + Math.floor(i / 4) * 0.2, cz - 0.15 + (i % 2) * 0.24, 0.115, 10);
  // loose balls that rolled to the walls, a stack of cones, a skipping rope
  for (const [x, z, k] of [[-44.9, 33.4, 0], [-19.2, 26.1, 1], [-27.7, 44.1, 2]]) ball(b, k === 1 ? H.white : H.chairA, x, Y0, z, 0.12, 10);
  for (let i = 0; i < 6; i++) drum(b, H.chairA, -44.9, Y0 + i * 0.05, 40.2, 0.025, 0.13, 0.3, 10, true);
  for (let i = 0; i < 4; i++) drum(b, H.chairB, -44.9, Y0 + i * 0.05, 39.7, 0.025, 0.13, 0.3, 10, true);
  sheet(b, H.chairB, -21.5, Y0 + 0.004, 43.8, 0.9, 0.02, 0.4);
  gymLines(b, H);
}

// The rest of the hall's court markings over the boundary and centre line src/school_furniture.js paints: the
// centre circle, the keys with their free-throw circles and the three-point arcs; two badminton courts in white.
function gymLines(b, H) {
  const y = Y0 + 0.005, w = 0.05, cz = 34, ends = [[-44.1, 1], [-19.9, -1]];
  const ring = (m, x, z, r, t0 = 0, tl = Math.PI * 2, seg = 40) => b.add(m, new THREE.RingGeometry(r - w / 2, r + w / 2, seg, 1, t0, tl).rotateX(-Math.PI / 2).translate(x, y, z));
  const strip = (m, x0, x1, z0, z1) => sheet(b, m, (x0 + x1) / 2, y, (z0 + z1) / 2, Math.max(w, x1 - x0), Math.max(w, z1 - z0));
  ring(H.chairA, -32, cz, 1.8);
  for (const [xe, d] of ends) {
    const xf = xe + d * 5.8, hoop = xe + d * 1.575;
    strip(H.chairA, Math.min(xe, xf), Math.max(xe, xf), cz - 2.45, cz - 2.45);
    strip(H.chairA, Math.min(xe, xf), Math.max(xe, xf), cz + 2.45, cz + 2.45);
    strip(H.chairA, xf, xf, cz - 2.45, cz + 2.45);
    ring(H.chairA, xf, cz, 1.8, d > 0 ? -Math.PI / 2 : Math.PI / 2, Math.PI, 20);
    const a = Math.asin(Math.min(1, 6.6 / 6.75));   // the arc meets the straight parts 0.9 m inside the side lines
    ring(H.chairA, hoop, cz, 6.75, (d > 0 ? 0 : Math.PI) - a, 2 * a, 48);
  }
  for (const cx of [-38.5, -25.5]) {
    const x0 = cx - 3.05, x1 = cx + 3.05, z0 = cz - 6.7, z1 = cz + 6.7;
    for (const x of [x0, x0 + 0.46, x1 - 0.46, x1]) strip(H.white, x, x, z0, z1);
    for (const z of [z0, z0 + 0.76, cz - 1.98, cz + 1.98, z1 - 0.76, z1]) strip(H.white, x0, x1, z, z);
    strip(H.white, cx, cx, z0, cz - 1.98); strip(H.white, cx, cx, cz + 1.98, z1);
  }
}

function poolHall(b, H) {
  // kickboards stacked on the deck by the north wall, pool noodles beside them, a lifebuoy on the east wall
  pile(b, [H.chairB, H.chairA, H.chairB, H.white], 35.0, 0, 23.75, 0.45, 0.3, 0.03, 12, 4);
  pile(b, [H.chairA, H.chairB], 35.6, 0, 23.8, 0.45, 0.3, 0.03, 7, 9);
  [H.chairA, H.chairB, H.chairA, H.white].forEach((m, i) => lying(b, m, 'x', 40.2, 0.035 + Math.floor(i / 2) * 0.065, 23.8 + (i % 2) * 0.075 + (i >> 1) * 0.035, 0.035, 1.5, 8));
  const ex = 45.6;
  b.add(H.chairA, torus(0.3, 0.06).translate(ex - 0.07, 1.4, 32.4));
  shell(b, H.metalDark, ex - 0.06, 1.7, 32.36, ex, 1.77, 32.44);
}

const torus = (r, t) => new THREE.TorusGeometry(r, t, 6, 16).rotateY(Math.PI / 2);

export function geoRooms(b, H) {
  classroom(b, H, [-37.95, -30.45, -26.6, -20.3], { k: 1, desk: [-36.4, -25.75], bins: [-37.55, -20.7], corner: [-37.6, -24.0], clock: [-31.9, -26.6], clockN: [0, 1], proj: [-35.2, -22.6], ball: [-32.0, -22.7], bag: [-30.7, -25.6] });
  classroom(b, H, [-45.6, -38.25, -15.7, -9.4], { k: 2, desk: [-44.1, -14.85], bins: [-39.4, -15.25], corner: [-45.2, -10.4], clock: [-40.3, -15.7], clockN: [0, 1], proj: [-41.9, -14.0], ball: [-39.8, -10.9], bag: [-38.5, -12.4] });
  // the labs (mirror image of the classrooms' wing): bins, boxes, clock, projector
  for (const o of [{ k: 3, bins: [30.8, -21.0], corner: [30.85, -25.9], clock: [36.0, -26.6], clockN: [0, 1], proj: [34.4, -23.2] },
    { k: 4, bins: [44.6, -9.85], corner: [38.65, -10.2], clock: [40.15, -15.7], clockN: [0, 1], proj: [41.9, -14.2] }]) {
    bins(b, H, o.bins[0], Y2, o.bins[1]);
    carton(b, H, o.corner[0], Y2, o.corner[1], 0.5, 0.36, 0.42, 0.2);
    carton(b, H, o.corner[0] + 0.03, Y2 + 0.36, o.corner[1] + 0.03, 0.4, 0.28, 0.36, -0.1);
    clock(b, H, o.clock[0], Y2 + 2.65, o.clock[1], o.clockN);
    projector(b, H, o.proj[0], o.proj[1], Y2 + 3.4);
  }
  both((s) => corridor(b, H, s));
  canteen(b, H);
  library(b, H);
  music(b, H);
  art(b, H);
  geoLabs(b, H);
  gym(b, H);
  poolHall(b, H);
}
