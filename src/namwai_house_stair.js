// The open car port and the roof stair of a Nam Wai house (drawing; their colliders are in namwai_house_cover.js).
import { HOUSE } from './namwai_house_tune.js';
import { distToPolyline, distToPolygon } from './namwai_geo.js';
import { P, fbox, bar, flat, clamp, groundY, aabbOfFrame } from './namwai_frames.js';
import { dressGarage } from './namwai_rooms.js';

// ------------------------------------------------------------------ garage
// The open ground floor: a column at every corner, a ceiling at the first floor, and a floor wherever the
// ground is below the door threshold. The two closed sides are drawn as walls by buildHouse.
export function buildGarage(c, h, p) {
  const { frames, ceil, yBot, floors, ground } = p, col = HOUSE.garage.column, conc = c.q('concrete');
  for (const F of frames) {
    fbox(conc, F, -0.02, col, -col, 0.02, yBot, ceil, 'toilr');
    // the closed sides seen from inside the car port: the outer walls are single faces, and were see-through from here
    if (!p.open.includes(F)) fbox(conc, F, 0, F.len, -HOUSE.wallT, 0, yBot, ceil, 'i');
  }
  flat(conc, h.pts, ceil, false);
  if (ground[0] < floors[0] - 0.01) flat(conc, h.pts, floors[0] + 0.02, true);
  dressGarage(c, h, p, HOUSE.wallT, (x, z) => Math.max(groundY(c.L, x, z), ground[0] < floors[0] - 0.01 ? floors[0] + 0.02 : -99));
}

// ------------------------------------------------------------------ stair
// Where the stair of a roof house goes: along an edge that is not the door side, clear of every lane,
// the ground flights and the other houses, with its top at a corner so that the parapet gap is at the
// end of a wall. -> { F, dir, n, uTop, uFoot, footY, gap: [[a, b], ...] } or null.
export function placeStair(c, h, frames, roofTop, front) {
  const S = HOUSE.stair, B = c.bounds, others = c.L.houses.filter((o) => o !== h), lanes = c.lanesNear(h), flights = c.flights;
  const clear = (x, z) => {
    if (x < B.minX + 0.5 || x > B.maxX - 0.5 || z < B.minZ + 0.5 || z > B.maxZ - 0.5) return -1;
    let best = Infinity;
    for (const cor of lanes) best = Math.min(best, distToPolyline(cor.pts, x, z) - cor.width / 2);
    for (const o of others) best = Math.min(best, distToPolygon(o.pts, x, z));
    for (const f of flights) best = Math.min(best, Math.max(f.x0 - x, x - f.x1, f.z0 - z, z - f.z1, 0));
    return best;
  };
  let best = null;
  for (const F of frames) {
    if (F === front || F.len < 2.2) continue;
    const N = Math.ceil((F.len + 6) / 0.5) + 1, clr = new Float32Array(N), gnd = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const u = -3 + i * 0.5;
      let cl = Infinity, g = -Infinity;
      for (const v of [0.15, 0.55, 1.0]) {
        const p = P(F, u, v, 0);
        cl = Math.min(cl, clear(p[0], p[2]));
        g = Math.max(g, groundY(c.L, p[0], p[2]));
      }
      clr[i] = cl; gnd[i] = g;
    }
    const at = (arr, u) => arr[clamp(Math.round((u + 3) / 0.5), 0, N - 1)];
    for (const dir of [1, -1]) {
      const uTop = dir > 0 ? F.len : 0;
      for (let n = 20; n <= 40; n++) {
        const uFoot = uTop - dir * n * S.tread, lo = Math.min(uFoot, uTop), hi = Math.max(uFoot, uTop);
        let minCl = Infinity, ok = true;
        for (let u = lo; u <= hi + 1e-6; u += 0.5) { const cl = at(clr, u); if (cl < HOUSE.laneClear) { ok = false; break; } minCl = Math.min(minCl, cl); }
        if (!ok) continue;
        const footY = Math.max(at(gnd, uFoot), at(gnd, uFoot - dir * 0.5), at(gnd, uFoot + dir * 0.25));
        if (Math.ceil((roofTop - footY) / S.rise - 1e-6) !== n) continue;
        const score = -n + Math.min(minCl, 1.5) * 0.4;
        if (!best || score > best.score) best = { F, dir, n, uTop, uFoot, footY, score };
      }
    }
  }
  if (!best) return null;
  const g0 = best.dir > 0 ? best.uTop - S.gap : best.uTop, g1 = best.dir > 0 ? best.uTop : best.uTop + S.gap;
  best.gap = [[0, Math.max(0, g0)], [Math.min(best.F.len, g1), best.F.len]];
  return best;
}

export function buildStair(c, s, roofTop, yBot) {
  const S = HOUSE.stair, F = s.F, conc = c.q('concrete'), rail = c.q('frame_alu');
  for (let i = 0; i < s.n; i++) {
    const ua = s.uTop - s.dir * (s.n - i) * S.tread, ub = s.uTop - s.dir * (s.n - i - 1) * S.tread;
    const top = i === s.n - 1 ? roofTop : s.footY + (i + 1) * S.rise, lo = Math.min(ua, ub), hi = Math.max(ua, ub);
    fbox(conc, F, lo, hi, 0, S.width, yBot, top, 'to' + (s.dir > 0 ? 'l' : 'r'));
    if (i % 5 === 0 || i === s.n - 1) fbox(rail, F, lo + 0.02, lo + 0.07, S.width - 0.05, S.width, top, top + S.rail, 'oilr');
  }
  bar(rail, F, s.uFoot, s.footY + S.rise, s.uTop, roofTop, S.width - 0.06, S.width, 0.05);
  bar(rail, F, s.uFoot, s.footY + S.rise + S.rail * 0.5, s.uTop, roofTop + S.rail * 0.5, S.width - 0.04, S.width, 0.04);
}


// The keep-out region of a roof stair: the flight and the patch of ground in front of its foot.
export function stairGuard(s) {
  const S = HOUSE.stair, u0 = Math.min(s.uTop, s.uFoot - s.dir * S.foot), u1 = Math.max(s.uTop, s.uFoot - s.dir * S.foot);
  return { F: s.F, u0, u1, v0: 0, v1: S.width, box: aabbOfFrame(s.F, u0, u1, 0, S.width), hard: true };
}

// The treads of a stair as [x0, z0, x1, z1, top] boxes, foot first (for the build report and the checks).
export function stairTreads(s, roofTop) {
  const S = HOUSE.stair, out = [];
  for (let i = 0; i < s.n; i++) {
    const ua = s.uTop - s.dir * (s.n - i) * S.tread, ub = s.uTop - s.dir * (s.n - i - 1) * S.tread;
    const r = aabbOfFrame(s.F, Math.min(ua, ub), Math.max(ua, ub), i === s.n - 1 ? -S.land : 0, S.width);
    out.push([r[0], r[1], r[2], r[3], i === s.n - 1 ? roofTop : s.footY + (i + 1) * S.rise]);
  }
  return out;
}

// The edges whose parapet shares one collider: two short neighbours that bound a notch (their common box
