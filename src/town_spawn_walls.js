// What a player sees on spawning in Old Town: the back of the depot wall, four metres off. Each of its four
// sections carries something built on that face: a wall fountain, the back of the yard gate, a doorway bricked up
// long ago, a wayside shrine, a stone bench with pot plants, and a climber that has come over the coping.
// Drawn only (desktop tiers): nothing here collides, and nothing stands further from the wall than a body's own
// radius (0.34 m), so a player walking along the wall never has any of it inside the camera.
import * as THREE from 'three';
import { makeRng } from './textures.js';
import { facade, archShape, archStones } from './town_shapes.js';
import { archedGate, recess, GATE_PAINT } from './town_gates.js';
import { climberLeaves } from './town_trees.js';
import { townPlant, townModel } from './town_models.js';

// Places along the wall (z of the m = 1 layout; the east wall is its point mirror) and sizes (m).
export const SPAWN_WALL = Object.freeze({
  face: 55.455,          // |x| of the wall's spawn-side face
  top: 2.8,              // top of the coping
  // between the wall's piers, which stand every 4.05 m (src/town_geo_walls.js)
  fountain: -33, gate: -7.5, door: 13.3, shrine: 33,
  benches: Object.freeze([17.7, 37]),
  plants: Object.freeze([[-34.15, 1], [-31.85, 2], [15.1, 3], [19.1, 4], [32.0, 5], [34.0, 6]]),
  // [z, width, longest strand, seed]
  climbers: Object.freeze([[-28.6, 3.0, 1.7, 11], [-13.2, 2.4, 1.3, 12], [18.6, 3.2, 1.8, 13], [37.2, 2.8, 1.5, 14], [-40.5, 2.6, 1.2, 15], [28.8, 2.4, 1.2, 16]]),
  gateClear: 1.8,        // no pier within this of the gate's centre line, on either face
  strands: 4.5,          // climber strands per metre of wall
  out: 0.33,             // the furthest anything stands from the face
});
const W = SPAWN_WALL;

// A wall fountain: a dressed slab, a round-headed niche with a boss and a bronze spout, a half bowl on a pedestal.
function wallFountain(F, M) {
  const dark = recess(M);
  F.box(M.dressed, 0, 1.3, 0.03, 1.12, 2.0, 0.06);
  F.box(M.dressed, 0, 2.34, 0.05, 1.26, 0.1, 0.12);
  // the niche: a shaded back, darker under the arch
  F.add(M.surface('plaster', 0x6f685a), new THREE.ShapeGeometry(archShape(0.3, 0.5), 10), 0, 1.12, 0.064);
  F.add(dark, new THREE.ShapeGeometry(archShape(0.3, 0.02), 10), 0, 1.6, 0.066);
  archStones(F, M, 0, 1.62, 0.06, 0.3, 0.13, 0.05, 7);
  for (const s of [-1, 1]) F.box(M.dressed, s * 0.365, 1.37, 0.085, 0.13, 0.5, 0.05);
  F.add(M.dressed, new THREE.SphereGeometry(0.1, 10, 7).scale(1, 1.1, 0.55), 0, 1.4, 0.075);
  F.rod(M.bronze, [0, 1.36, 0.1], [0, 1.31, 0.25], 0.017);
  // the bowl: half a turned profile, open side to the wall
  const bowl = new THREE.LatheGeometry([[0.05, 0], [0.2, 0.03], [0.3, 0.13], [W.out, 0.27], [0.3, 0.275], [0.27, 0.17], [0.02, 0.13]].map(([r, y]) => new THREE.Vector2(r, y)), 14, -Math.PI / 2, Math.PI);
  F.add(M.dressed, bowl, 0, 0.62, 0.06);
  F.add(dark, new THREE.CircleGeometry(0.285, 14, Math.PI, Math.PI).rotateX(-Math.PI / 2), 0, 0.845, 0.06);
  F.box(M.stone, 0, 0.32, 0.15, 0.3, 0.64, 0.2);
  F.box(M.dressed, 0, 0.05, 0.16, 0.52, 0.1, 0.3);
}

// A doorway bricked up long ago: brick in the opening, the old stone jambs and lintel, two hinge pins, a worn step.
function blockedDoor(F, M) {
  F.box(M.brick, 0, 1.0, 0.012, 1.0, 2.0, 0.03);
  for (const s of [-1, 1]) {
    F.box(M.dressed, s * 0.58, 1.02, 0.035, 0.17, 2.04, 0.07);
    F.box(M.dressed, s * 0.58, 0.2, 0.045, 0.21, 0.4, 0.09);
  }
  F.box(M.dressed, 0, 2.14, 0.045, 1.44, 0.21, 0.09);
  F.box(M.dressed, 0, 2.27, 0.06, 1.56, 0.05, 0.13);
  for (const y of [0.55, 1.6]) F.box(M.iron, -0.47, y, 0.05, 0.05, 0.09, 0.05);
  F.box(M.stone, 0, 0.06, 0.14, 1.24, 0.12, 0.28);
}

// A wayside shrine: a plastered surround under a tile cap, a blue-painted niche, a shelf with a pot.
function shrine(F, M, seed) {
  const b = F.base;
  F.box(M.whitewash, 0, 1.78, 0.045, 0.74, 1.0, 0.09);
  F.add(recess(M), new THREE.ShapeGeometry(archShape(0.21, 0.36), 10), 0, 1.47, 0.094);
  F.add(M.paint(0.2, 0.3, 0.46), new THREE.ShapeGeometry(archShape(0.17, 0.33), 10), 0, 1.49, 0.097);
  F.box(M.bronze, 0, 1.72, 0.1, 0.035, 0.26, 0.006); F.box(M.bronze, 0, 1.77, 0.1, 0.15, 0.035, 0.006);
  for (const s of [-1, 1]) {
    const g = new THREE.BoxGeometry(0.5, 0.045, 0.3).rotateZ(-s * 0.42);
    F.add(M.roof, g, s * 0.21, 2.39, 0.15);
  }
  F.box(M.dressed, 0, 1.38, 0.13, 0.66, 0.05, 0.22);
  for (const s of [-1, 1]) F.box(M.dressed, s * 0.24, 1.3, 0.09, 0.06, 0.12, 0.14);
  const [x, , z] = F.point(0.2, 0, 0.14);
  townModel(b, 'town_claypot', x, 1.405, z, { s: 0.55, ry: seed });
}

function bench(F, M, u) {
  F.box(M.dressed, u, 0.45, 0.17, 1.5, 0.09, 0.3);
  for (const s of [-1, 1]) F.box(M.stone, u + s * 0.55, 0.2, 0.17, 0.2, 0.4, 0.26);
}

// A climber rooted in the yard behind has come over the coping: a mat on top and strands hanging down the face,
// longest in the middle of the clump.
export function hangingClimber(b, M, F, u0, width, reach, seed, top = W.top) {
  const rnd = makeRng(seed), o = F.point(0, 0, 0), q = F.point(0, 0, 1), nx = q[0] - o[0], nz = q[2] - o[2];
  const n = Math.max(3, Math.round(width * W.strands));
  for (let i = 0; i < n; i++) {
    const f = (i + 0.5) / n - 0.5;
    let u = u0 + f * width + (rnd() - 0.5) * 0.2, y = top + 0.03, k = 0.12;
    const len = reach * (1 - 1.5 * f * f) * (0.45 + 0.55 * rnd());
    F.rod(M.darkWood, [u + (rnd() - 0.5) * 0.3, top + 0.02, -0.5], [u, y, k], 0.011);
    for (const fk of [-0.3, 0.02]) climberLeaves(b, F.point(u + (rnd() - 0.5) * 0.25, top + 0.1, fk), 0, 0, rnd, 1.05);
    for (let d = 0; d < len; d += 0.2) {
      const un = u + (rnd() - 0.5) * 0.14, yn = y - 0.2, kn = d < 0.15 ? 0.11 : 0.035;
      F.rod(M.darkWood, [u, y, k], [un, yn, kn], 0.007);
      if (rnd() > 0.12) climberLeaves(b, F.point(un, yn, kn), nx, nz, rnd, 0.92 - 0.1 * (d / Math.max(len, 0.2)));
      u = un; y = yn; k = kn;
    }
  }
}

// Whether a wall pier may stand at (x, z): not across the yard gate.
export const pierAllowed = (x, z) => !(Math.abs(Math.abs(x) - 55) < 0.7 && Math.abs(z * (x < 0 ? 1 : -1) - W.gate) < W.gateClear);

// m: +1 the west depot, -1 the east. rich: the desktop tiers; the others keep the bare wall.
export function spawnWalls(b, M, m, rich) {
  if (!rich) return 0;
  const at = (z) => facade(b, -W.face * m, z * m, (-m * Math.PI) / 2);
  wallFountain(at(W.fountain), M);
  archedGate(at(W.gate), M, 1.3, 1.12, GATE_PAINT.oxblood);
  blockedDoor(at(W.door), M);
  shrine(at(W.shrine), M, m > 0 ? 1 : 4);
  for (const z of W.benches) bench(at(z), M, 0);
  for (const [z, seed] of W.plants) { const [x, , pz] = at(z).point(0, 0, 0.27); townPlant(b, M, x, 0, pz, seed * 7 + (m > 0 ? 0 : 3), 0.9); }
  for (const [z, w, reach, seed] of W.climbers) hangingClimber(b, M, at(z), 0, w, reach, seed + (m > 0 ? 0 : 40));
  return W.climbers.length;
}
