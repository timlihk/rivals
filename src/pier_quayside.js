// The edge of the quay: a cast kerb under the rails with worn hazard paint (src/pier_finish.js), the deck's
// concrete edge beam, rubber fender bars on the two ends, four steel ladders down to the water and the
// lines that hold the freighter and the south barge alongside. Scenery only: every piece is outboard of
// the rail line or lower than a boot sole inside it, and nothing here has a collider.
import { fixture } from './pier_fabrication.js';
import { rope } from './pier_fittings.js';
import { SHIP, BARGES } from './pier_cargo.js';

export const KERB = Object.freeze({ wide: .15, high: .13 });
const HALF = Object.freeze({ x: 32, z: 22 });

export function quayside(b, M) {
  const f = fixture(b, 0, 0, 0), conc = M.wall, rubber = M.rubber, iron = M.steel, yellow = M.rail;
  for (const s of [-1, 1]) {
    f.box(conc, 0, KERB.high / 2, s * (HALF.z - KERB.wide / 2), HALF.x * 2, KERB.high, KERB.wide);
    f.box(conc, s * (HALF.x - KERB.wide / 2), KERB.high / 2, 0, KERB.wide, KERB.high, HALF.z * 2 - KERB.wide * 2);
    // edge beam, proud of the old timber fascia
    f.box(conc, 0, -.52, s * (HALF.z + .06), HALF.x * 2 + .3, 1.0, .22);
    f.box(conc, s * (HALF.x + .06), -.52, 0, .22, 1.0, HALF.z * 2 + .3);
    // fender bars on the ends, where the lighters lie
    for (const z of [-16, -8, 0, 8, 16]) {
      f.box(rubber, s * (HALF.x + .29), -.5, z, .26, 1.5, .42);
      for (const y of [-.05, -.95]) f.box(iron, s * (HALF.x + .19), y, z, .06, .12, .52);
    }
  }
  // ladders: two on each long side, point-symmetric like everything else on the deck
  for (const [x, s] of [[-9.5, -1], [17.5, -1], [9.5, 1], [-17.5, 1]]) {
    const z = s * (HALF.z + .26), in1 = s * (HALF.z - .05);
    for (const dx of [-.22, .22]) {
      f.pipe(yellow, [x + dx, -1.75, z], [x + dx, 1.12, z], .024, 6);
      f.pipe(yellow, [x + dx, 1.12, z], [x + dx, 1.22, s * (HALF.z + .08)], .024, 6);
      f.pipe(yellow, [x + dx, 1.22, s * (HALF.z + .08)], [x + dx, 1.12, in1], .024, 6);
      f.pipe(yellow, [x + dx, 1.12, in1], [x + dx, KERB.high, in1], .024, 6);
    }
    for (let y = -1.6; y < .0; y += .3) f.pipe(iron, [x - .22, y, z], [x + .22, y, z], .016, 4);
    for (const y of [-1.2, -.2]) for (const dx of [-.22, .22]) f.pipe(iron, [x + dx, y, z], [x + dx, y, s * (HALF.z + .16)], .018, 5);
  }
  // head, stern and breast lines from the freighter's bulwark down to the edge beam, and two off the south barge
  const c = Math.cos(SHIP.yaw), sn = Math.sin(SHIP.yaw), rail = SHIP.deck + .15;
  const aboard = (lx) => [SHIP.x + lx * c + 4.95 * sn, rail, SHIP.z - lx * sn + 4.95 * c];
  for (const [lx, qx] of [[-22, -27.5], [-12, -5], [8, 2], [21, 26.5]]) {
    const a = aboard(lx), e = [qx, -.12, -(HALF.z + .2)], sag = .55 + .05 * Math.abs(a[0] - e[0]);
    rope(b, [a, [a[0] * .7 + e[0] * .3, a[1] * .7 + e[1] * .3 - sag * .7, a[2] * .7 + e[2] * .3], [a[0] * .3 + e[0] * .7, a[1] * .3 + e[1] * .7 - sag, a[2] * .3 + e[2] * .7], e], .032, 20);
    f.cylinder(iron, e[0], -.16, e[2] + .02, .07, .09, .16, 8);
  }
  const g = BARGES[0], near = g.z - 4.3;
  for (const [bx, qx] of [[g.x - g.len / 2 + 1.9, g.x - g.len / 2 - 1.5], [g.x + g.len / 2 - 1.9, g.x + g.len / 2 + .5]]) {
    const a = [bx, g.deck + .5, near + .55], e = [qx, -.12, HALF.z + .2];
    rope(b, [a, [(a[0] + e[0]) / 2, -.25, (a[2] + e[2]) / 2], e], .03, 14);
  }
}
