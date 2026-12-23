// Old Town's leaves: the market trees, the cypresses and the climbers carry the shared vegetation's leaf cards
// (src/namwai_flora.js, the 'fine' set Hillside School draws), so the optional scanned leaf pack
// ('real-town-<tier>-leaves', src/real_maps.js) puts photographed sprays on them; without it the painted
// cut-outs stay on the same cards. One collector per map build: plant, then flushTownFlora(b).
import * as THREE from 'three';
import { createFlora } from './namwai_flora.js';
import { NW_U } from './namwai_mats.js';
import { TOWN_SUN } from './town_sun.js';

// Sizes and counts of the leaf clumps (m; cards per clump before the spray multiplier of src/flora_scan.js).
export const TOWN_LEAF = Object.freeze({
  tree: { r: 0.4, flat: 0.72, n: 3, card: 0.74, heart: 0.6 },   // one clump per twig end of a market tree
  climber: { r: 0.3, n: 3, card: 2.2, thin: 0.3 },               // a climber's clump at a stem joint, flat on the wall
  column: { r: 0.36, min: 0.16, tall: 1.5, n: 3, card: 1.5, near: 10, far: 2.4, most: 170, core: 0.55 }, // a cypress: clumps per metre of height
});

const SUN = new THREE.Vector3(...TOWN_SUN.dir);
const sets = new WeakMap();
export function townFlora(b) {
  let F = sets.get(b);
  if (!F) {
    NW_U.nwSun.value = SUN; // the shared leaf program lights and glints by this map's sun
    sets.set(b, F = createFlora({ fine: true }));
  }
  return F;
}

// A clump of leaves at a twig end of a market tree. centre: the crown's, which the shading normals radiate from.
export function treeClump(b, kind, x, y, z, size, centre, tone, rnd) {
  const T = TOWN_LEAF.tree, r = T.r * size;
  townFlora(b).puff(kind, x, y, z, r, r * T.flat, r, T.n, rnd, { centre, wind: 0.8, card: T.card, tone });
}

// A climber's leaves at one joint of its stem: p on the wall, (nx, nz) the wall's outward normal.
export function climberLeaves(b, p, nx, nz, rnd, tone = 0.95) {
  const C = TOWN_LEAF.climber, rx = nx ? C.r * C.thin : C.r, rz = nz ? C.r * C.thin : C.r;
  townFlora(b).puff('broad', p[0] + nx * 0.06, p[1], p[2] + nz * 0.06, rx, C.r, rz, C.n, rnd,
    { centre: [p[0] - nx * 0.8, p[1] - 0.3, p[2] - nz * 0.8], wind: 0.45, card: C.card, tone: tone * (0.8 + 0.4 * rnd()) });
}

// A cypress's foliage: sprays of small leaves standing on the column's surface and sweeping up it. at(t, a): the
// point of the column at height share t and angle a; r: its radius; n: clumps.
export function columnLeaves(b, at, axis, r, n, rnd, tone = 0.62) {
  const F = townFlora(b), C = TOWN_LEAF.column;
  for (let i = 0; i < n; i++) {
    const t = 0.03 + 0.95 * Math.pow(rnd(), 0.85), a = i * 2.399963 + rnd() * 0.6, p = at(t, a), c = axis(t), rr = C.r * r + C.min;
    // the shading normals radiate from a point on the axis below the clump: outwards and up, as the sprays grow
    F.puff('shrub', p[0], p[1], p[2], rr, rr * C.tall, rr, C.n, rnd, { centre: [c[0], p[1] - rr * 2, c[2]], wind: 0.4, card: C.card, tone: tone * (0.8 + 0.4 * rnd()) * (0.75 + 0.3 * t) });
  }
}

export function flushTownFlora(b) {
  const F = sets.get(b);
  if (!F) return;
  F.flush(b);
  sets.delete(b);
}
