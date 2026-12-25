// Where surfaces meet on the Headland Park terraces (round 4 props pass): a lawn no longer runs straight under a
// stair, up to a retaining wall or under the entrance pavilion. Stairs that land on grass get a paved landing with
// a stone border at the foot and the head; a retaining wall that stands on a lawn gets a mowing strip along its
// foot; the pavilion stands on a paved floor with a kerb. All of it is drawn only, 2 to 6 cm high: collision,
// cover and the navigation raster are what they were.
import { OP_GROUND as G } from './oceanpark_config.js';

export const OP_EDGING = Object.freeze({
  landing: { run: 1.5, side: 0.3, h: 0.035 },   // paved landing: length beyond the flight, overhang each side, height
  border: { w: 0.12, h: 0.06 },                 // its stone border
  strip: { w: 0.34, h: 0.05 },                  // mowing strip along a wall foot
  floor: { h: 0.02, out: 1.3 },                 // pavilion floor: height over the lawn, reach beyond the colonnade
});

const NO = { collide: false };

// A paved landing on a lawn: a slab [a0..a1] along the stair's axis by [c - hw .. c + hw] across, at height y, with
// a border on the three sides away from the stair (the stair is at the a0 end when open < 0, at a1 when open > 0).
function landing(b, P, alongX, a0, a1, c, hw, y, open) {
  const K = OP_EDGING, mid = (a0 + a1) / 2, len = a1 - a0, h = K.landing.h, bw = K.border.w, bh = K.border.h;
  const box = (mat, a, cc, la, lc, hh) => (alongX ? b.box(mat, a, y + hh / 2, cc, la, hh, lc, NO) : b.box(mat, cc, y + hh / 2, a, lc, hh, la, NO));
  box(P.slab, mid, c, len, hw * 2, h);
  for (const s of [-1, 1]) box(P.kerb, mid, c + s * (hw + bw / 2), len + bw, bw, bh);
  box(P.kerb, open < 0 ? a1 + bw / 2 : a0 - bw / 2, c, bw, hw * 2 + bw * 2, bh);
}

// g: oceanparkGround(); kinds: surface kind per cell (1 lawn, 2 water). Landings for every stair of the raster.
export function stairLandings(b, P, g, kinds) {
  const K = OP_EDGING.landing;
  const lawn = (x, z) => { const q = g.cellOf(x, z); return q >= 0 && kinds[q] === 1 && !g.closed[q]; };
  for (const s of g.stairs) {
    const foot = s.edge - s.dir * s.run, hw = s.w / 2 + K.side;
    for (const [at, y, away] of [[foot, s.yLo, -s.dir], [s.edge, s.yLo + G.step, s.dir]]) {
      const far = at + away * K.run, mid = (at + far) / 2;
      if (!(s.alongX ? lawn(mid, s.c) : lawn(s.c, mid))) continue;
      landing(b, P, s.alongX, Math.min(at, far), Math.max(at, far), s.c, hw, y, away > 0 ? -1 : 1);
    }
  }
}

// A mowing strip on the lawn along the foot of a retaining wall: axis 'x' runs along x at z = at (+ out, the side
// the lawn is on), from s0 to s1, on the lower terrace's height y.
export function wallFootStrip(b, P, axis, at, out, s0, s1, y) {
  const K = OP_EDGING.strip, c = at + out * K.w / 2;
  if (s1 - s0 < 0.6) return;
  if (axis === 'x') b.box(P.kerb, (s0 + s1) / 2, y + K.h / 2, c, s1 - s0, K.h, K.w, NO);
  else b.box(P.kerb, c, y + K.h / 2, (s0 + s1) / 2, K.w, K.h, s1 - s0, NO);
}

// The entrance pavilion's floor: a concrete slab over the lawn under the roof and a step beyond the open sides, edged in stone.
export function pavilionFloor(b, P, A, y) {
  const K = OP_EDGING, x1 = A.x1 + K.floor.out, z0 = A.z0 - K.floor.out, bw = K.border.w, bh = K.border.h, h = K.floor.h;
  b.box(P.slab, (A.x0 + x1) / 2, y + h / 2, (z0 + A.z1) / 2, x1 - A.x0, h, A.z1 - z0, NO);
  b.box(P.kerb, x1 + bw / 2, y + bh / 2, (z0 + A.z1) / 2, bw, bh, A.z1 - z0 + bw, NO);
  b.box(P.kerb, (A.x0 + x1) / 2, y + bh / 2, z0 - bw / 2, x1 - A.x0, bh, bw, NO);
}
