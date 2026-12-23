// Stair mouths through the east retaining wall of Headland Park, plus solid cover on the plaza they open.
// The wall is one terrace (OP_GROUND.step). Without a mouth, the east promenade's only link onto the upper
// plaza is the north rim, a walk of about 250 m. Each mouth reuses the park stair (14 risers of 0.25 m,
// tread 0.45 m, rising toward -x) so the top tread lands on the lip. Side rails are see-through. The piers
// are solid concrete, tall enough to break an eye line, staggered so the lane is not a gallery.
import { oceanparkGround } from './oceanpark_ground.js';
import { rodGeo } from './geo.js';
import { OP_LIPS as L, OP_GROUND as G } from './oceanpark_config.js';

const LIP_COL = 13; // east edge of terrace column 12

export function lipXOf(g = oceanparkGround()) {
  return g.x0 + LIP_COL * g.cx;
}

// Railing gaps for the terrain builder: the lip rail is on the high cell, neighbour to the east.
export function lipGaps() {
  const g = oceanparkGround(), lipX = lipXOf(g);
  return L.stairs.map((s) => {
    const q = g.cellOf(lipX - 0.4, s.z), i = q % g.nx, j = (q / g.nx) | 0;
    return { key: `${i},${j},1,0`, cut: [s.z - s.w / 2 - 0.6, s.z + s.w / 2 + 0.6] };
  });
}

// Foot at the east (a0), rising toward -x. Same tread overlap as oceanpark_cover.js so a nav cell on a
// tread edge belongs to one tread. Returns the western end of the top tread.
function stairWest(b, P, a0, z, w, yLo) {
  const n = Math.round(G.step / G.riser);
  for (let t = 0; t < n; t++) {
    const s0 = a0 - t * G.tread, s1 = a0 - ((t + 1) * G.tread + G.treadOverlap);
    const lo = Math.min(s0, s1), hi = Math.max(s0, s1), top = yLo + (t + 1) * G.riser;
    b.box(P.slab, (lo + hi) / 2, (yLo - 0.2 + top) / 2, z, hi - lo, top - yLo + 0.2, w, { surface: 'concrete', c: 0.01 });
  }
  return a0 - n * G.tread;
}

const RAIL_INSET = 0.08, RAIL_H = 0.96, RAIL_R = 0.034;

function sideRails(b, P, xFoot, xHead, z, w, yLo, yHi) {
  for (const side of [-1, 1]) {
    const zAt = z + side * (w / 2 - RAIL_INSET);
    const x0 = Math.min(xFoot, xHead), x1 = Math.max(xFoot, xHead);
    b.collider(x0, yLo, zAt - 0.07, x1, yHi + RAIL_H, zAt + 0.07, { bulletPass: true, surface: 'metal' });
    b.add(P.galv, rodGeo(xFoot, yLo + RAIL_H, zAt, xHead, yHi + RAIL_H, zAt, RAIL_R, 6));
    for (const t of [0, 0.5, 1]) {
      const x = xFoot + (xHead - xFoot) * t, y = yLo + (yHi - yLo) * t;
      b.box(P.galv, x, y + RAIL_H / 2, zAt, 0.05, RAIL_H, 0.05, { collide: false });
    }
  }
}

function climb(b, P, lipX, s) {
  const g = oceanparkGround();
  const yHi = g.groundY(lipX - 0.6, s.z), yLo = g.groundY(lipX + 1.5, s.z);
  if (Math.abs(yHi - yLo - G.step) > 0.05) {
    throw new Error(`Headland lip stair at z ${s.z} drops ${(yHi - yLo).toFixed(2)} m, not one terrace`);
  }
  const n = Math.round(G.step / G.riser);
  const xFoot = lipX + n * G.tread;
  const xHead = stairWest(b, P, xFoot, s.z, s.w, yLo);
  sideRails(b, P, xFoot, xHead, s.z, s.w, yLo, yHi);
}

function piers(b, P) {
  const g = oceanparkGround();
  for (const [x, z, sx, sz] of L.piers) {
    if (g.solid[g.cellOf(x, z)]) continue;
    const y = g.groundY(x, z);
    b.box(P.hall, x, y + 1.1, z, sx, 2.2, sz, { surface: 'concrete' });
    b.box(P.kerb, x, y + 2.28, z, sx + 0.08, 0.12, sz + 0.08, { collide: false });
  }
}

export function buildLips(b, P) {
  const lipX = lipXOf();
  for (const s of L.stairs) climb(b, P, lipX, s);
  piers(b, P);
}
