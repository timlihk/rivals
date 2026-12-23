// What a paved hilltop has underfoot besides paving, drawn flush (1 cm, no colliders): slot drains along the
// plaza edges and in front of the shop canopies, cast-iron covers on the service runs, gully grates at the
// road kerbs, and the dark run-off stains they sit in.
import * as THREE from 'three';
import { noCast } from './peak_far.js';
import { settPaving, PLAZA_WEAR } from './peak_setts.js';
import { PEAK_LEVELS as L } from './peak_config.js';

const NO = { collide: false };
const flat = (b, mat, x0, z0, x1, z1, y) => b.box(noCast(mat), (x0 + x1) / 2, y + 0.006, (z0 + z1) / 2, x1 - x0, 0.012, z1 - z0, NO);

function cover(b, P, x, z, y, s = 0.7) {
  flat(b, P.dark, x - s / 2 - 0.04, z - s / 2 - 0.04, x + s / 2 + 0.04, z + s / 2 + 0.04, y - 0.002);
  flat(b, P.ironCover, x - s / 2, z - s / 2, x + s / 2, z + s / 2, y);
}

// A flush ring of dark granite setts (radius r0..r1) round a centre: the plaza's paving design.
function ring(b, mat, x, z, y, r0, r1) {
  const g = new THREE.RingGeometry(r0, r1, 64, 1);
  g.rotateX(-Math.PI / 2); g.translate(x, y + 0.012, z);
  b.add(noCast(mat), g);
}

export function buildGroundDetail(b, P) {
  const y = L.plazaY;
  // the plaza floor is designed, not just laid: sett rings round the orientation dial and the centre of the
  // square, a bronze stud line on the cardinal axes, and the yellow tactile guide path found on every
  // Hong Kong pavement, from the head of the Findlay ramp to both buildings
  // three pavings: the big flags of the square, small dark setts inside the inner ring, and a band of
  // honed slabs under the canopies along both buildings
  const disc = new THREE.CircleGeometry(4.0, 48);
  disc.rotateX(-Math.PI / 2); disc.translate(0, y + 0.01, -7);
  b.add(noCast(settPaving(P.setts, 'setts-plaza', PLAZA_WEAR)), disc);
  for (const sx of [-1, 1]) {
    flat(b, P.platform, sx * 24.05 - 1.85, -25, sx * 24.05 + 1.85, -5.2, y - 0.001);
    for (const ez of [-25.1, -5.1]) flat(b, P.paveBand, sx * 24.05 - 1.95, ez - 0.1, sx * 24.05 + 1.95, ez + 0.1, y + 0.001);
  }
  ring(b, P.brass, 0, -7, y + 0.002, 3.97, 4.01);
  ring(b, P.paveBand, 0, 1.2, y, 2.6, 3.1); ring(b, P.paveBand, 0, -7, y, 8.6, 9.3); ring(b, P.paveBand, 0, -7, y, 4.0, 4.35);
  for (let a = 0; a < 16; a++) { const c = Math.cos(a * Math.PI / 8), s = Math.sin(a * Math.PI / 8); flat(b, P.brass, c * 6.5 - 0.09, -7 + s * 6.5 - 0.09, c * 6.5 + 0.09, -7 + s * 6.5 + 0.09, y + 0.004); }
  flat(b, P.tactile, -0.2, 3.6, 0.2, 11.6, y + 0.002); flat(b, P.tactile, -25.6, 5.4, 25.6, 5.8, y + 0.002);
  flat(b, P.tactile, -0.4, 5.2, 0.4, 6.0, y + 0.004);
  // plaza: slot drains at the foot of the rock cuts, along the south parapet and in front of both shop fronts
  flat(b, P.ironGrate, -24.5, -25.9, -9.4, -25.7, y); flat(b, P.ironGrate, 9.4, -25.9, 24.5, -25.7, y);
  flat(b, P.ironGrate, -19.2, 11.2, -6.6, 11.4, y); flat(b, P.ironGrate, 6.6, 11.2, 19.2, 11.4, y);
  for (const sx of [-1, 1]) { flat(b, P.ironGrate, sx * 22.1 - 0.1, -25, sx * 22.1 + 0.1, -4.6, y); }
  for (const [x, z, s] of [[9.2, -3.6, 0.7], [-11.4, -12.6, 0.6], [4.4, -21.0, 0.7], [-20.6, 8.2, 0.5], [17.2, 6.0, 0.9],
    [-62, -30, 0.7], [-78, 2, 0.6], [70, -24, 0.7], [86, 4, 0.6], [-70, -58, 0.6], [-30, -58, 0.5], [38, -58, 0.6], [74, -58, 0.6]]) cover(b, P, x, z, y, s);
  // the terminus: a drain across each doorway of the shed
  flat(b, P.ironGrate, 52.2, 12.3, 57.8, 12.5, y); flat(b, P.ironGrate, 64.3, -18.5, 64.5, -13.5, y); flat(b, P.ironGrate, 64.3, -0.7, 64.5, 4.7, y);
  // Findlay terrace and the two roads: gullies against the kerbs, covers in the carriageway
  for (const x of [-40, -12, 14, 44, 70]) flat(b, P.ironGrate, x - 0.3, 25.2, x + 0.3, 25.55, L.midTerraceY);
  // (the gullies of both roads sit in the sett channel along the kerb, so they are laid a little higher)
  for (const x of [-50, -20, 12, 40, 66, 92]) flat(b, P.ironGrate, x - 0.35, 35.02, x + 0.35, 35.34, L.upperRoadY + 0.01);
  for (const [x, z] of [[-30, 38], [8, 40.5], [46, 37], [82, 41]]) cover(b, P, x, z, L.upperRoadY, 0.8);
  for (const x of [-80, -44, -6, 30, 60]) flat(b, P.ironGrate, x - 0.35, 61.02, x + 0.35, 61.34, L.lowRoadY + 0.01);
  for (const [x, z] of [[-60, 66], [-14, 64.5], [22, 67], [50, 65]]) cover(b, P, x, z, L.lowRoadY, 0.8);
}
