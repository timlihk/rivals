// The working berths either side of the pier: box stacks, mast lights, quay furniture, rock armour on
// the breakwater, and the ironwork that holds the pier's own handrail to its deck. Scenery only: every
// piece goes in through add(), so nothing here has a collider. The launch (src/pier_launch.js) and the
// whitewashed parapet stand behind the two 60 m sightlines on purpose.
import * as THREE from 'three';
import { fixture } from './pier_fabrication.js';
import { cargoMass, QUAY_TOP } from './pier_cargo.js';
import { harbourLaunch } from './pier_launch.js';
import { fenceRun } from './pier_fence.js';

// A lattice-free tubular mast with a ring of floods, the kind that lights a whole berth.
function mast(b, M, x, z, h) {
  const f = fixture(b, x, QUAY_TOP, z), zinc = M.paint(.55, .58, .55);
  f.box(M.wall, 0, .3, 0, 1.5, .6, 1.5, .05);
  f.cylinder(zinc, 0, .6 + h / 2, 0, .13, .30, h, 10);
  f.cylinder(zinc, 0, h + .5, 0, .78, .78, .10, 12);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    f.box(M.lampOff, Math.cos(a) * .72, h + .34, Math.sin(a) * .72, .34, .22, .34, .03);
  }
  for (let y = 2; y < h; y += 3.2) f.cylinder(zinc, 0, y, 0, .25, .25, .06, 10);
}

function quayFurniture(b, M) {
  const iron = M.steel, yellow = M.rail;
  for (const [x, z0, z1, edge] of [[54, -41, 41, -1], [-66, -43, 51, 1]]) {
    const f = fixture(b, x, QUAY_TOP, 0), ex = edge * 7.9;
    f.box(yellow, ex, .012, (z0 + z1) / 2, .30, .024, z1 - z0 - 1);
    for (let z = z0 + 6; z < z1 - 3; z += 11) {
      f.cylinder(iron, ex - edge * .7, .34, z, .26, .32, .68, 12);
      f.cylinder(iron, ex - edge * .7, .72, z, .40, .30, .12, 12);
    }
    for (const z of [z0 + 9, z1 - 12]) mast(b, M, x - edge * 5.6, z, 17);
  }
  // Berth 07's whitewashed landing: a pale stretch of quay face and a low parapet above it. From the west
  // spawn's long diagonal this is what stands behind a figure at the far rail, against the light.
  const e = fixture(b, 54, 0, 14.5), lime = M.paint(.55, .56, .51);
  e.box(lime, -8.53, -.02, -3, .06, 1.12, 5.2);
  e.box(lime, -7.3, QUAY_TOP + .55, 0, .34, 1.1, 8.4, .04);
  e.box(M.wall, -7.3, QUAY_TOP + 1.14, 0, .46, .09, 8.5, .02);
}

// Dumped rock both sides of the breakwater wall and along the foot of the far quay.
function armour(b, M) {
  const pos = [], idx = [];
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rock = (x, y, z, r) => {
    const base = pos.length / 3, squash = .42 + .25 * rnd(), turn = rnd() * 6.28;
    for (const [px, py, pz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const k = r * (.86 + .26 * rnd()), c = Math.cos(turn), s = Math.sin(turn);
      pos.push(x + (px * c - pz * s) * k, y + py * k * squash, z + (px * s + pz * c) * k);
    }
    for (const [a, c, d] of [[0, 2, 4], [4, 2, 1], [1, 2, 5], [5, 2, 0], [4, 3, 0], [1, 3, 4], [5, 3, 1], [0, 3, 5]]) idx.push(base + a, base + c, base + d);
  };
  for (let x = -160; x <= 160; x += 2.6) for (const side of [-1, 1]) {
    rock(x + rnd() * 1.6, -1.55 + rnd() * .5, -150 + side * (3.6 + rnd() * 1.9), 1.5 + rnd() * 1.1);
    if (rnd() > .45) rock(x + rnd() * 2, -1.0 + rnd() * .5, -150 + side * (3.1 + rnd()), 1.1 + rnd() * .7);
  }
  for (let x = -128; x <= 168; x += 3.1) rock(x + rnd() * 2, -1.6 + rnd() * .5, 163.4 - rnd() * 1.8, 1.6 + rnd() * 1.2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(pos.length / 3 * 2).fill(0), 2));
  g.setIndex(idx);
  const flat = g.toNonIndexed(); flat.computeVertexNormals();
  b.add(M.wall, flat);
}

// Each handrail post stands in a galvanised shoe bolted through the edge beam, with a knee brace
// outboard over the water where nobody can stand.
function railIron(b, M) {
  const iron = M.as('fine').steel, f = fixture(b, 0, 0, 0);
  const post = (x, z, ox, oz) => {
    f.box(iron, x, .11, z, .19, .22, .19);
    f.beam(iron, [x + ox * .05, .62, z + oz * .05], [x + ox * .42, -.04, z + oz * .42], .035, .05);
  };
  for (const [len, fixed, along] of [[64, 22, 'x'], [44, 32, 'z']]) {
    const n = Math.max(1, Math.round(len / 1.7));
    for (let i = 0; i <= n; i++) for (const s of [-1, 1]) {
      const a = (i / n - .5) * len;
      if (along === 'x') post(a, s * fixed, 0, s); else post(s * fixed, a, s, 0);
    }
  }
}

// Fencing: outboard of the handrail where a barge lies alongside, and along both quay edges. Two stretches
// carry black sheet-steel hoarding: a far figure draws pale, and these stand behind the two longest
// sightlines that would otherwise end in haze (west spawn to the east rail, north-east corner to the west rail).
function fences(b, M) {
  const f = fixture(b, 0, 0, 0), sheet = M.paint(.045, .055, .058);
  fenceRun(b, M, [32.58, -21], [32.58, -3], 0, { fixture: f, bracket: .58, side: 1 });
  fenceRun(b, M, [-32.58, 3], [-32.58, 21], 0, { fixture: f, bracket: .58, side: 1 });
  fenceRun(b, M, [32.58, 6.4], [32.58, 14.6], 0, { fixture: f, bracket: .58, side: 1 });
  fenceRun(b, M, [-32.58, -21.4], [-32.58, -16.4], 0, { fixture: f, bracket: .58, side: 1 });
  for (const [x, z0, z1] of [[32.62, 6.5, 14.5], [-32.62, -21.3, -16.5]]) for (let z = z0; z < z1 - .1; z += 1.0) {
    f.box(sheet, x, 1.13 + ((z * 7) % 3) * .012, z + .49, .025, 2.1, .97);
  }
  fenceRun(b, M, [46.1, -40], [46.1, 8.6], QUAY_TOP, { fixture: f });
  fenceRun(b, M, [46.1, 20], [46.1, 40], QUAY_TOP, { fixture: f });
  fenceRun(b, M, [-58.0, -42], [-58.0, 12], QUAY_TOP, { fixture: f });
}

// Loose gear on the barge decks, where it can be seen from the rail and not reached: cones, pallet stacks.
function clutter(b, M) {
  const f = fixture(b, 0, 0, 0), trim = M.as('trim'), red = trim.paint(.54, .19, .08), white = trim.paint(.62, .59, .50);
  for (const [x, z] of [[37.3, 2.3], [40.8, 2.1], [34.9, -20.6], [-37.4, -2.3], [-41, -2.0], [30.2, 26.6], [-5.6, 27.3], [47, 9.4], [47.1, 19.2]]) {
    const y = Math.abs(x) > 45 ? QUAY_TOP : .42;
    f.box(red, x, y + .018, z, .36, .036, .36, .01);
    f.cylinder(red, x, y + .30, z, .036, .15, .53, 10);
    f.cylinder(white, x, y + .33, z, .083, .104, .11, 10);
  }
  for (const [x, z, n, turn] of [[39.4, -20.3, 6, .1], [-39.6, 20.2, 4, -.2], [30.4, 31.2, 5, .3], [-30.2, 31.6, 7, 0]]) {
    const p = fixture(b, x, .42, z, turn);
    for (let i = 0; i < n; i++) {
      const y = i * .145, slip = ((i * 5) % 3 - 1) * .025;
      for (const dz of [-.46, 0, .46]) p.box(M.wood, slip, y + .05, dz, 1.2, .09, .09);
      for (let k = 0; k < 5; k++) p.box(M.wood, slip - .52 + k * .26, y + .118, 0, .12, .022, 1.0);
    }
  }
  // lashing rods crossed over the foot of the stacks on the two barges that lie along the end rails (full tier)
  const rod = M.as('fine').steel;
  for (const s of [1, -1]) for (let i = 0; i < 7; i++) {
    const x = s * 35.42, z = s * (0.6 - i * 2.9);
    f.pipe(rod, [x, .44, z], [x, 3.0, z - s * 1.2], .013, 4);
    f.pipe(rod, [x, .44, z - s * 1.2], [x, 3.0, z], .013, 4);
    f.box(rod, x, .5, z - s * .6, .09, .12, 1.5, .01);
  }
}

export function harbourYard(b, M) {
  fences(b, M);
  clutter(b, M);
  cargoMass(b, M);
  quayFurniture(b, M);
  armour(b, M);
  railIron(b, M);
  harbourLaunch(b, M, -34.6, -10.9, Math.PI / 2 + .03);
}
