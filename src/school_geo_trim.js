// Edges and joins of the Hillside School rooms and stairs, for the high and ultra tiers (src/school_geo_kit.js):
// a skirting round the foot of every room wall, broken at the doors; at every room door a light switch and a
// socket with their conduit running up to the ceiling and, on the corridor side, an exit sign over the door;
// an aluminium nosing with a dark grip strip on the front of every tread. Drawn only, a few millimetres proud
// of the wall or the tread that already stops the player.
import { quadGeo, orient } from './school_geo.js';
import { shell } from './school_geo_kit.js';
import { SC_STAIRS, SC_STAIR, SC_ATRIUM } from './school_config.js';
import { SC_GEO } from './school_geo_config.js';

const G = SC_GEO.trim;
const quad = (b, mat, p, n) => b.add(mat, quadGeo(orient(p, n), n));

// The walls of a room box: { axis, at, n, lo, hi } with n the way the face looks into the room.
function wallsOf([x0, x1, , , z0, z1]) {
  return [
    { axis: 'x', at: z0, n: 1, lo: x0, hi: x1 }, { axis: 'x', at: z1, n: -1, lo: x0, hi: x1 },
    { axis: 'z', at: x0, n: 1, lo: z0, hi: z1 }, { axis: 'z', at: x1, n: -1, lo: z0, hi: z1 },
  ];
}
// The doors of a block that open in wall w of room box r, as [lo, hi] along the wall.
function doorsIn(w, r, doors) {
  const e = 0.03, out = [];
  for (const d of doors) {
    if (d[2] > r[2] + e) continue;                       // a door on another floor
    const [t0, t1, a0, a1] = w.axis === 'x' ? [d[4], d[5], d[0], d[1]] : [d[0], d[1], d[4], d[5]];
    if (Math.abs(t0 - w.at) > e && Math.abs(t1 - w.at) > e) continue;
    if (a1 < w.lo - e || a0 > w.hi + e) continue;
    out.push([Math.max(a0, w.lo), Math.min(a1, w.hi)]);
  }
  return out.sort((p, q) => p[0] - q[0]);
}
// [lo, hi] spans of a wall left between its doors.
function between(w, gaps) {
  const out = [];
  let a = w.lo;
  for (const [g0, g1] of gaps) { if (g0 - a > 0.05) out.push([a, g0]); a = Math.max(a, g1); }
  if (w.hi - a > 0.05) out.push([a, w.hi]);
  return out;
}
// A point on wall w: u along it, y up, d off its face into the room.
const on = (w, u, y, d) => (w.axis === 'x' ? [u, y, w.at + w.n * d] : [w.at + w.n * d, y, u]);

function skirting(b, H, w, a, c, y) {
  const { h, t } = G.skirt, n = w.axis === 'x' ? [0, 0, w.n] : [w.n, 0, 0];
  quad(b, H.leaf, [on(w, a, y, t), on(w, c, y, t), on(w, c, y + h, t), on(w, a, y + h, t)], n);
  quad(b, H.leaf, [on(w, a, y + h, 0), on(w, c, y + h, 0), on(w, c, y + h, t), on(w, a, y + h, t)], [0, 1, 0]);
}

// A box given along-wall (u0..u1), height (y0..y1) and off-wall (d0..d1) ranges on wall w.
function onWall(b, mat, w, u0, u1, y0, y1, d0, d1, top = true) {
  const p = on(w, u0, y0, d0), q = on(w, u1, y1, d1);
  shell(b, mat, Math.min(p[0], q[0]), y0, Math.min(p[2], q[2]), Math.max(p[0], q[0]), y1, Math.max(p[2], q[2]), top);
}

// Switch and socket beside a door at along-wall u (side s: +1 / -1 from the door), conduit up to the ceiling.
function switches(b, H, w, u, y, ceil) {
  const S = G.switch;
  onWall(b, H.white, w, u - S.w / 2, u + S.w / 2, y + S.y, y + S.y + S.w, 0, S.t);
  onWall(b, H.white, w, u - S.w / 2, u + S.w / 2, y + S.sock, y + S.sock + S.w, 0, S.t);
  onWall(b, H.white, w, u - S.c / 2, u + S.c / 2, y + S.y + S.w, ceil, 0, S.c, false);
  onWall(b, H.white, w, u - S.c / 2, u + S.c / 2, y + S.sock + S.w, y + S.y, 0, S.c, false);
}

function exitSign(b, H, w, u, y) {
  const E = G.exit;   // on the far side of the wall from the room (the corridor face), E.wall thick
  onWall(b, H.white, w, u - E.w / 2, u + E.w / 2, y, y + E.h, -E.wall - E.t, -E.wall);
  onWall(b, H.light, w, u - E.w / 2 + 0.02, u + E.w / 2 - 0.02, y + 0.02, y + E.h - 0.02, -E.wall - E.t - 0.004, -E.wall - E.t);
}

// rooms: [{ box, doors, exits }]: exits = true when the room's doors lead out to a corridor drawn elsewhere.
export function roomTrim(b, H, rooms) {
  for (const { box, doors, corridor } of rooms) {
    const y = box[2], ceil = box[3];
    for (const w of wallsOf(box)) {
      const gaps = doorsIn(w, box, doors);
      for (const [a, c] of between(w, gaps)) skirting(b, H, w, a, c, y);
      for (const [g0, g1] of gaps) {
        if (g1 - g0 > G.wideDoor) continue;               // hall and atrium openings: no switch on the reveal
        const u = g1 + G.switch.off <= w.hi - 0.2 ? g1 + G.switch.off : g0 - G.switch.off;
        switches(b, H, w, u, y, ceil);
        if (corridor) exitSign(b, H, w, (g0 + g1) / 2, y + G.exit.y);
      }
    }
  }
}

// Nosings on every tread of the map's solid stairs (src/school_config.js SC_STAIRS and the atrium's two).
export function nosings(b, H) {
  const A = SC_ATRIUM, flights = [...SC_STAIRS, [-A.stairX, A.stairZ, A.y0, A.gallery.y, A.stairW], [A.stairX, A.stairZ, A.y0, A.gallery.y, A.stairW]];
  const { grip, lip, inset } = G.nosing;
  for (const [x, z, y0, y1, w] of flights) {
    const n = Math.max(1, Math.round((y1 - y0) / SC_STAIR.rise)), rise = (y1 - y0) / n, a = x - w / 2 + inset, c = x + w / 2 - inset;
    for (let i = 0; i < n; i++) {
      const zf = z - i * SC_STAIR.run, top = y0 + (i + 1) * rise;
      quad(b, H.metalDark, [[a, top + 0.003, zf - grip], [c, top + 0.003, zf - grip], [c, top + 0.003, zf], [a, top + 0.003, zf]], [0, 1, 0]);
      quad(b, H.rail, [[a, top - lip, zf + 0.003], [c, top - lip, zf + 0.003], [c, top + 0.003, zf + 0.003], [a, top + 0.003, zf + 0.003]], [0, 0, 1]);
    }
  }
}

// Yellow tactile warning strips across the head and the foot of every outdoor flight, set back from the edge.
export function tactile(b, H) {
  const { back, deep, t } = G.tactile;
  for (const [x, z, y0, y1, w] of SC_STAIRS) {
    const n = Math.max(1, Math.round((y1 - y0) / SC_STAIR.rise)), ze = z - n * SC_STAIR.run, a = x - w / 2 + 0.1, c = x + w / 2 - 0.1;
    shell(b, H.tactile, a, y0, z + back, c, y0 + t, z + back + deep);
    shell(b, H.tactile, a, y1, ze - back - deep, c, y1 + t, ze - back);
  }
}
