// Device dimensions and grip sockets are in gun space, with the muzzle along -Z.
import * as THREE from 'three';

import {socketHead} from './weapon_trim.js';
import {add, box, compact, cyl, rbox, sphere, profile, side, lathe} from './weapon_geo.js';

const grip =
    (x, y, z,
     side) => [x, y, z, side * .25, -.35, .30, ...(side > 0 ? [0, -.95, .3, 1, 0, .3] : [0, 0, 1, -.25, -1, 0])];
function device(group, muzzle, parts, hands, hip) {
  compact(group);
  return {
    group,
    muzzle: new THREE.Vector3(...muzzle),
    parts,
    hands,
    grip: {r: 'pistol', l: 'fore'},
    hip,
    hipRot: [-.03, .17, -.08],
    sightY: .07,
    adsZ: -.26
  };
}
function shell(g, m, x, y, z, w, h, d) {
  return add(g, rbox(w, h, d, .009, 1), m, x, y, z);
}
// Stepped clamshells with the shell joint below the crown. The thinner side
// panels stand off the chassis so the vents have a visible inner wall.
function casing(g, M, mat, y, z, w, h, d) {
  const hw = w/2, hh = h/2, hl = d/2;
  const outline = [[-hl,hh*.54],[-hl*.72,hh],[hl*.78,hh],[hl,hh*.58],
    [hl,-hh*.72],[hl*.76,-hh],[-hl*.80,-hh],[-hl,-hh*.70]];
  add(g,side(outline,w*.92,.003,2),M.park,0,y,z);
  for (const sx of [-1,1]) {
    const panel = profile(outline);
    for (const k of [-.48,-.12,.24]) {
      const mid=k*hl;
      panel.holes.push(profile([[mid-.009,hh*.28],[mid+.002,hh*.28],[mid+.011,-hh*.24],[mid,-hh*.24]]));
    }
    add(g,side(panel,w*.04,.00065,1),mat,sx*(hw-w*.02),y,z);
    for (const k of [-.66,.65]) {
      add(g,socketHead(.0026,.0014).rotateY(sx*Math.PI/2),M.park,sx*(hw-.0002),y-hh*.55,z+k*hl);
    }
  }
  add(g,side(outline,w*.83,.002,1),mat,0,y+.0009,z);
}
function socket(g, x, y, z) {
  const p = new THREE.Group();
  p.position.set(x, y, z);
  g.add(p);
  return p;
}

export function buildGrapple(M) {
  const g = new THREE.Group();
  shell(g, M.polymer, 0, -.068, .045, .046, .13, .065).rotation.x = -.22;
  casing(g, M, M.fde, .005, -.045, .092, .094, .22);
  add(g, cyl(.041, .048, .15, 16, 'z'), M.park, 0, .015, -.19);
  add(g, cyl(.047, .047, .022, 16, 'z'), M.brass, 0, .015, -.257);
  shell(g, M.anod, 0, .059, -.035, .069, .019, .119);
  for (let i = 0; i < 4; i++) add(g, box(.052, .006, .008), M.fde, 0, .069, -.072 + i * .024);
  shell(g, M.park, 0, -.002, .066, .082, .073, .014);
  for (const x of [-.03, .03]) add(g, cyl(.005, .005, .006, 8, 'z'), M.stainless, x, .021, .074);
  const spool = socket(g, -.055, -.005, -.023);
  for (const x of [-.032, .032]) add(spool, cyl(.062, .062, .01, 20, 'x'), M.anod, x);
  for (let i = -3; i <= 3; i++) add(spool, cyl(.054, .05, .0085, 18, 'x'), M.copper, i * .008);
  add(spool, cyl(.019, .019, .084, 10, 'x'), M.brass);
  add(spool, box(.008, .012, .085), M.fde, -.039);
  compact(spool);
  const hook = socket(g, 0, .024, -.271);
  add(hook, cyl(.012, .017, .055, 10, 'z'), M.stainless, 0, 0, -.021);
  for (let i = 0; i < 3; i++) {
    const jaw = socket(hook, 0, 0, -.04);
    jaw.rotation.z = i * Math.PI * 2 / 3;
    add(jaw, box(.015, .069, .017), M.brass, 0, .032, 0, -.45);
    add(jaw, box(.015, .012, .035), M.stainless, 0, .060, .003, -.3);
  }
  const w = device(
      g, [0, .024, -.274], {hook, spool}, {r: grip(.018, -.052, .051, 1), l: grip(-.027, -.052, -.125, -1)},
      [.163, -.108, -.48]);
  w.hipRot = [.13, .44, -.13];
  return w;
}

export function buildDrone(M) {
  const g = new THREE.Group();
  shell(g, M.anod, 0, 0, -.02, .265, .028, .157);
  for (const side of [-1, 1]) {
    shell(g, M.rubber, side * .131, -.007, 0, .043, .051, .138);
    add(g, cyl(.014, .017, .014), M.park, side * .10, .022, .033);
    add(g, cyl(.012, .012, .02, 12, 'z'), M.brass, side * .108, .002, -.114);
  }
  // Concave contact dishes and fluted bezels round the two thumb controls.
  for (const sx of [-1,1]) {
    const bezel=lathe([[.008,0],[.016,0],[.017,.002],[.014,.004],[.010,.004],[.008,.002]],20).rotateX(-Math.PI/2);
    add(g,bezel,M.anod,sx*.1,.029,.033);
    add(g,lathe([[0,0],[.006,.001],[.009,.003],[.010,.002]],20).rotateX(-Math.PI/2),M.rubber,sx*.1,.032,.033);
    for (const z of [-.052,.052]) add(g,socketHead(.0025,.001).rotateX(-Math.PI/2),M.park,sx*.12,.014,z);
  }
  // Inset telemetry screen, charge bars and joystick wells on the near edge.
  shell(g, M.scopeLens, 0, .015, .029, .139, .006, .042);
  for (let i = 0; i < 5; i++) add(g, box(.013, .002, .008 + i * .003), M.glowTeal, -.049 + i * .019, .02, .031);
  const dock = socket(g, 0, .039, -.062);
  shell(dock, M.fde, 0, .003, 0, .062, .031, .085);
  add(dock, cyl(.014, .018, .026, 12, 'z'), M.anod, 0, .002, -.048);
  add(dock, cyl(.009, .009, .003, 12, 'z'), M.glowBlue, 0, .002, -.062);
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      add(dock, box(.012, .011, .078), M.park, x * .033, .004, z * .027, 0, x * z * .88);
      add(dock, cyl(.012, .009, .023), M.brass, x * .062, .012, z * .05);
      add(dock, rbox(.071, .005, .014, .002, 1), M.polymer, x * .062, .025, z * .05, 0, x * z * .64);
      add(dock, cyl(.004, .004, .005), M.glowTeal, x * .062, .029, z * .05);
    }
  compact(dock);
  const w = device(
      g, [0, .06, -.11], {dock}, {r: grip(.128, -.014, .014, 1), l: grip(-.128, -.014, .014, -1)},
      [.042, -.105, -.426]);
  w.hands.r = grip(.131, -.017, .014, 1);
  w.hands.l = [-.131, -.017, .014, -.28, -.34, .22, 0, -.95, .3, -1, -.1, .25];
  w.hipRot = [.25, .08, -.035];
  return w;
}

export function buildShrink(M) {
  const g = new THREE.Group();
  shell(g, M.polymer, 0, -.061, .044, .048, .128, .061).rotation.x = -.25;
  casing(g, M, M.redShell, .006, -.038, .099, .094, .165);
  shell(g, M.anod, 0, .052, -.04, .056, .015, .107);
  shell(g, M.park, 0, .002, .047, .088, .071, .015);
  for (let i = 0; i < 3; i++) {
    add(g, box(.041, .003, .005), i === 2 ? M.glowTeal : M.park, 0, .061, -.012 - i * .018);
    add(g, box(.003, .03, .009), M.park, -.05, .014, -.07 + i * .023, .25);
  }
  const cell = socket(g, 0, .013, -.18);
  add(cell, cyl(.031, .032, .125, 20, 'z'), M.glowTeal);
  for (let i = 0; i < 4; i++) add(cell, cyl(.048, .049, .011, 18, 'z'), M.copper, 0, 0, -.045 + i * .03);
  for (const x of [-1, 1]) add(cell, box(.009, .012, .137), M.park, x * .043, 0, 0);
  compact(cell);
  add(g, cyl(.063, .042, .043, 20, 'z'), M.stainless, 0, .013, -.266);
  const lens = socket(g, 0, .013, -.29);
  add(lens, sphere(.059, 20, 12), M.glowTeal).scale.z = .42;
  add(g, cyl(.052, .052, .009, 20, 'z'), M.glowTeal, 0, .013, -.243);
  return device(
      g, [0, .013, -.311], {cell, lens}, {r: grip(.022, -.052, .046, 1), l: grip(-.025, -.046, -.108, -1)},
      [.146, -.107, -.46]);
}
