// The edges of the Hong Kong Central play area: an invisible wall all round (bullets pass) and, wherever a
// street or plaza runs on past the edge, a plausible reason it is closed: roadworks barriers and site
// hoardings, a stopped tram on the tracks, buses on Chater Road, crowd barriers in the bank plaza.
import { boundary } from './prefabs.js';
import { HK_BOUNDS as B, HK_STREET as S, HK_GAME } from './hk_config.js';
import { propMaterials, guardrail, waterBarriers, hoarding } from './hk_props.js';
import { vehicleMaterials, tram, bus } from './hk_vehicles.js';
import { railFixings } from './hk_signals.js';

// Open stretches of an edge: [a0, a1] where a point `inset` m inside the edge is not inside a collider at y.
export function openRuns(colliders, axis, at, a0, a1, inset, step = 0.5, y = 1.0) {
  const out = [];
  let start = null;
  for (let a = a0; a <= a1 + 1e-6; a += step) {
    const x = axis === 'x' ? a : at + inset, z = axis === 'x' ? at + inset : a;
    const solid = colliders.some((c) => !c.bulletPass && x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ && y > c.minY && y < c.maxY);
    if (!solid && start === null) start = a;
    if (solid && start !== null) { out.push([start, a]); start = null; }
  }
  if (start !== null) out.push([start, a1]);
  return out.filter(([p, q]) => q - p > 0.6);
}

export function buildEdges(b, M) {
  const R = propMaterials(M), V = vehicleMaterials(M);
  // vehicles first, so the open-run search sees them as closed
  tram(b, M, V, B.minX - 1.5, S.dvrc.tramZ[0], 0, 1);          // west: a tram held at the edge
  tram(b, M, V, B.maxX + 2.5, S.dvrc.tramZ[1], Math.PI, 2);    // east
  bus(b, M, V, -38, S.chater.southKerb - 4.2, 0, 0);           // Chater Road (outside, seen over the railing)
  bus(b, M, V, -16, S.chater.southKerb - 4.2, 0, 1);                // none behind the square: looking into the low sun a figure there needs the bright road behind it, not a dark bus side
  bus(b, M, V, 70, S.chater.southKerb - 4.2, 0, 2);         // their collider boxes stand with them (outside the bounds, z < -56)
  const cols = b.colliders;
  // north: railing on the Chater Road kerb, roadworks across Ice House Street
  for (const [a0, a1] of openRuns(cols, 'x', B.minZ, B.minX, B.maxX, 0.6)) {
    if (a1 <= S.iceHouse.eastKerb + 0.3) waterBarriers(b, R, 'x', B.minZ + 0.35, a0, a1);
    else { guardrail(b, R, 'x', B.minZ + 0.1, Math.max(a0, S.iceHouse.eastKerb), a1); if (M.hkCentral) railFixings(b, M, 'x', B.minZ + 0.1, Math.max(a0, S.iceHouse.eastKerb), a1); }
  }
  // west / east: barriers across the carriageway, hoardings on the pavements
  for (const [axisAt, sgn] of [[B.minX, 1], [B.maxX, -1]]) {
    for (const [a0, a1] of openRuns(cols, 'z', axisAt, B.minZ, B.maxZ, 0.6 * sgn)) {
      const road = (a0 + a1) / 2 > S.dvrc.northKerb - 1 && (a0 + a1) / 2 < S.dvrc.southKerb + 1;
      if (road) waterBarriers(b, R, 'z', axisAt + 0.35 * sgn, a0, a1);
      else hoarding(b, R, 'z', axisAt + 0.1 * sgn, a0, a1, { blue: sgn < 0 });
    }
  }
  // south: crowd barriers under the bank tower, hoardings across lanes
  for (const [a0, a1] of openRuns(cols, 'x', B.maxZ, B.minX, B.maxX, -0.6)) {
    if (a1 - a0 > 20) guardrail(b, R, 'x', B.maxZ - 0.2, a0, a1, { h: 1.15 });
    else hoarding(b, R, 'x', B.maxZ - 0.1, a0, a1);
  }
  boundary(b, B.minX, B.minZ, B.maxX, B.maxZ, HK_GAME.wallH);
}
