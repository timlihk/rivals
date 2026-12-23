// Kit of the two halls of Hillside School, drawn only (no solids: the collider set is pinned). Everything
// stands within 0.3 m of a wall, which a player's body (radius 0.34 m) cannot enter, or is lower than a knee:
// kit lockers with vents and handles, wall benches on brackets with a row of coat hooks, and the starting
// blocks at the head of the learner pool's lanes.
import { boxAt } from './school_geo.js';
import { SC_HALL, SC_SHELL } from './school_config.js';

const D = 0.3;

// Lockers on a wall: axis the wall runs along, w the wall face, n = +1 / -1 the side the room is on.
export function kitLockers(b, P, axis, w, n, a0, a1, y) {
  const box = (mat, p0, p1, y0, y1, d0, d1) => {
    const lo = w + n * Math.min(d0, d1), hi = w + n * Math.max(d0, d1), c0 = Math.min(lo, hi), c1 = Math.max(lo, hi);
    if (axis === 'x') boxAt(b, mat, p0, y + y0, c0, p1, y + y1, c1); else boxAt(b, mat, c0, y + y0, p0, c1, y + y1, p1);
  };
  const cnt = Math.max(1, Math.round((a1 - a0) / 0.38)), step = (a1 - a0) / cnt;
  box(P.metalDark, a0, a1, 0, 0.1, 0, D - 0.03);
  box(P.locker, a0, a1, 0.1, 1.9, 0, D - 0.012);
  for (let i = 0; i < cnt; i++) {
    const p = a0 + i * step;
    for (const [y0, y1] of [[0.12, 0.99], [1.01, 1.88]]) {
      box(P.locker, p + 0.012, p + step - 0.012, y0, y1, D - 0.012, D);
      for (let k = 0; k < 3; k++) box(P.metalDark, p + 0.09, p + step - 0.09, y1 - 0.09 - k * 0.035, y1 - 0.075 - k * 0.035, D, D + 0.002);
      box(P.rail, p + step - 0.07, p + step - 0.045, y0 + 0.36, y0 + 0.5, D, D + 0.018);
    }
  }
}

// Bench on a wall: a slatted seat on steel brackets, a rail of hooks above it.
export function kitBench(b, P, axis, w, n, a0, a1, y) {
  const box = (mat, p0, p1, y0, y1, d0, d1) => {
    const lo = w + n * Math.min(d0, d1), hi = w + n * Math.max(d0, d1), c0 = Math.min(lo, hi), c1 = Math.max(lo, hi);
    if (axis === 'x') boxAt(b, mat, p0, y + y0, c0, p1, y + y1, c1); else boxAt(b, mat, c0, y + y0, p0, c1, y + y1, p1);
  };
  for (let k = 0; k < 3; k++) box(P.timber, a0, a1, 0.43, 0.465, 0.02 + k * 0.095, 0.1 + k * 0.095);
  for (let p = a0 + 0.25; p < a1 - 0.1; p += 1.1) { box(P.metalDark, p, p + 0.04, 0.39, 0.43, 0, D); box(P.metalDark, p, p + 0.04, 0, 0.43, 0, 0.04); }
  box(P.timber, a0, a1, 1.62, 1.72, 0, 0.022);
  for (let p = a0 + 0.2; p < a1 - 0.1; p += 0.3) { box(P.rail, p, p + 0.015, 1.64, 1.66, 0.022, 0.09); box(P.rail, p, p + 0.015, 1.64, 1.7, 0.08, 0.095); }
}

// Starting block on the deck at the pool's edge: a steel pedestal, a raked top with a grip surface.
function startBlock(b, P, x, y, z, k) {
  boxAt(b, P.rail, x - 0.16, y, z - 0.16, x + 0.16, y + 0.3, z + 0.16);
  boxAt(b, P.line, x - 0.28, y + 0.3, z - 0.26, x + 0.3, y + 0.36, z + 0.26);
  boxAt(b, k % 2 ? P.chairB : P.mat, x - 0.26, y + 0.36, z - 0.24, x + 0.28, y + 0.375, z + 0.24);
  boxAt(b, P.rail, x + 0.3, y + 0.05, z - 0.2, x + 0.33, y + 0.09, z + 0.2); // back-stroke grip over the water
}

export function buildHallKit(b, P) {
  const H = SC_HALL, T = SC_SHELL.wall, z0 = H.rect[2] + T, z1 = H.rect[3] - T;
  // sports hall (west): lockers on the inner wall north of its door, benches under the windows of the south wall
  kitLockers(b, P, 'z', H.rect[1] - T, -1, 24.7, 30.4, H.y0);
  kitBench(b, P, 'x', z1, -1, -37.6, -31.2, H.y0);
  kitBench(b, P, 'x', z1, -1, -29.4, -22.6, H.y0);
  // pool hall (east): lockers and a bench on the north wall either side of its door, blocks at the lane heads
  kitLockers(b, P, 'x', z0, 1, 19.2, 27.6, H.y0);
  kitBench(b, P, 'x', z0, 1, 36.4, 44.6, H.y0);
  const p = H.pool, [px0, , pz0, pz1] = p.rect;
  for (let i = 0; i < p.lanes; i++) startBlock(b, P, px0 - 0.36, p.deck, pz0 + ((pz1 - pz0) * (i + 0.5)) / p.lanes, i);
}
