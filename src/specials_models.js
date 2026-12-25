// Device dimensions and grip sockets are in gun space, with the muzzle along -Z.
import * as THREE from 'three';

import {add, box, compact, cyl, finish, rbox, sphere, side, lathe} from './weapon_geo.js';
import {FIN, R, hd} from './weapon_kit.js';
import {picatinny, triggerGroup} from './weapon_parts.js';
import {capScrew, hose, hoseRun, ringXY, spaced, ventRow, warnPlate} from './weapon_hardware.js';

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
function shell(g, m, x, y, z, w, h, d, r = .009) {
  return add(g, rbox(w, h, d, r, hd() ? 2 : 1), m, x, y, z);
}
function socket(g, x, y, z) {
  const p = new THREE.Group();
  p.position.set(x, y, z);
  g.add(p);
  return p;
}
const alongX = geo => geo.rotateY(Math.PI / 2);
const alongY = geo => geo.rotateX(-Math.PI / 2);

// Raked moulded grip: top front corner at (z0, y0), finger grooves down the front, a palm swell behind.
function handGrip(g, mat, z0, y0, len, rake) {
  const d = .054, f = t => [z0 + rake * t, y0 - len * t];
  const [a, b, c] = [f(.3), f(.55), f(.8)];
  const p = [[z0, y0], [a[0] - .003, a[1], .008], [b[0] + .001, b[1], .008], [c[0] - .003, c[1], .008],
    [z0 + rake + .002, y0 - len, .008], [z0 + rake + d * .96, y0 - len - .004, .01],
    [z0 + d + rake * .5 + .005, y0 - len * .5, .04], [z0 + d, y0]];
  add(g, finish(side(p, .034, .008, hd() ? 3 : 1), FIN.stipple, 'p'), mat);
  add(g, rbox(.03, .004, d * .9, .0015), mat, 0, y0 - len - .004, z0 + rake + d * .5, -.07);
}

// LINE THROWER: gas-driven grapnel launcher. Machined receiver with painted side covers, launch tube with a
// knurled muzzle collar, gas bottle and regulator in a ribbed forend, winch drum on the left with its
// fairlead tube to the muzzle, pressure gauge on the back plate, folding three-fluke grapnel.
export function buildGrapple(M) {
  const g = new THREE.Group(), AY = .024;
  handGrip(g, M.polymer, .004, -.038, .092, .028);
  triggerGroup(g, M, M.anod, -.028, -.042, .07);
  add(g, side([[-.15, .05, .006], [.05, .05, .01], [.07, .022, .006], [.07, -.03, .008], [.045, -.044, .004], [-.13, -.044, .006], [-.15, -.03, .006]], .054, .004, 2), M.anod);
  for (const sx of [-1, 1]) {
    add(g, side([[-.136, .038, .005], [.04, .038, .008], [.056, .018, .005], [.056, -.022, .006], [.036, -.034, .004], [-.12, -.034, .005], [-.136, -.022, .005]], .003, .001, 1), M.fde, sx * .0275, 0, 0);
    for (const [z, y] of [[-.124, .028], [.03, .028], [.044, -.016], [-.118, -.026], [-.04, -.028]]) capScrew(g, M, sx * .029, y, z, 'x', sx, .002);
  }
  warnPlate(g, M, .0292, .014, -.07, .04, .012, 1);
  picatinny(g, M, M.anod, .05, -.13, .03);
  // launch tube, breech ring, muzzle collar, bore
  add(g, lathe([[.03, -.262], [.037, -.262], [.039, -.259], [.039, -.244], [.0355, -.24], [.034, -.168], [.0395, -.164], [.0395, -.15], [.042, -.146], [.042, -.14]], R(44)), M.park, 0, AY, 0);
  add(g, finish(lathe([[.039, -.258], [.0408, -.257], [.0408, -.246], [.039, -.245]], R(44)), FIN.knurl, 'z'), M.stainless, 0, AY, 0);
  add(g, lathe([[.03, -.262], [.03, -.19], [0, -.19]], R(28)), M.black, 0, AY, 0);
  add(g, side([[-.15, .07, .006], [-.136, .07, .006], [-.136, -.03], [-.15, -.03]], .07, .004, 2), M.anod);
  // ribbed forend with the gas bottle, regulator and its hard line to the breech
  add(g, finish(side([[-.2, -.016, .004], [-.086, -.016, .004], [-.086, -.05, .01], [-.2, -.054, .01]], .044, .008, hd() ? 3 : 1), FIN.ribs, 'p'), M.polymer);
  add(g, lathe([[0, -.262], [.012, -.261], [.0175, -.254], [.0185, -.246], [.0185, -.2]], R(28)), M.stainless, 0, -.034, 0);
  add(g, lathe([[.0186, -.236], [.0192, -.235], [.0192, -.222], [.0186, -.221]], R(28)), M.fde, 0, -.034, 0);
  add(g, lathe([[.006, -.086], [.011, -.084], [.011, -.07], [.006, -.068]], R(16)), M.brass, 0, -.04, 0);
  hoseRun(g, M.stainless, M.brass, [[.012, -.04, -.076], [.03, -.03, -.08], [.034, .0, -.1], [.03, .02, -.136]], .0026, 14);
  // back plate with a pressure gauge and a bleed screw
  shell(g, M.park, 0, .01, .072, .05, .07, .008, .003);
  add(g, lathe([[0, .076], [.015, .076], [.017, .078], [.017, .084], [.015, .085], [.0145, .0815], [0, .0815]], R(28)), M.stainless, 0, .022, 0);
  add(g, box(.001, .011, .0006), M.black, .002, .026, .0818, 0, 0, -.5);
  capScrew(g, M, 0, -.012, .0762, 'z', 1, .003);
  // fairlead tube from the drum round to the muzzle, with its eye
  add(g, hose([[-.05, .046, -.03], [-.046, .058, -.1], [-.044, .056, -.2], [-.038, .05, -.262]], .0042, 16, 8).geo, M.stainless);
  add(g, alongY(lathe([[.004, -.004], [.0075, -.003], [.0075, .003], [.004, .004]], R(14))), M.park, -.046, .058, -.1);
  // winch drum (turns about x): flanges with a rolled lip, wound line, hub nut, crank knob
  const spool = socket(g, -.055, -.005, -.023);
  for (const sx of [-1, 1]) add(spool, alongX(lathe([[.012, -.0025], [.05, -.0025], [.052, -.001], [.052, .001], [.05, .0025], [.012, .0025]], R(40))), M.anod, sx * .0215);
  add(spool, finish(alongX(lathe([[.03, -.019], [.043, -.019], [.0445, 0], [.043, .019], [.03, .019]], R(36))), FIN.ribs, 'x'), M.fde);
  add(spool, alongX(lathe([[0, -.03], [.008, -.03], [.011, -.027], [.011, -.024], [.016, -.024], [.016, .024], [0, .024]], hd() ? 6 : 6)), M.stainless);
  add(spool, cyl(.0045, .0055, .014, R(12), 'x'), M.polymer, -.03, .036, 0);
  if (hd()) for (const [y, z] of ringXY(5, .034, .1)) add(spool, cyl(.006, .006, .0056, 12, 'x'), M.black, -.0215, y, z);
  compact(spool);
  // grapnel: shank, sliding collar, three sprung flukes
  const hook = socket(g, 0, AY, -.271);
  add(hook, lathe([[0, -.064], [.004, -.063], [.0075, -.056], [.0075, -.03], [.0105, -.028], [.0105, -.018], [.0075, -.016], [.0075, .03], [0, .03]], R(18)), M.stainless);
  const fluke = side([[-.056, .004], [-.064, .03, .02], [-.046, .058, .014], [-.014, .05, .002], [-.034, .046, .01], [-.05, .028, .012], [-.042, .004]], .007, .002, 1);
  for (let i = 0; i < 3; i++) {
    const jaw = socket(hook, 0, 0, 0);
    jaw.rotation.z = i * Math.PI * 2 / 3;
    add(jaw, fluke, M.park);
    add(jaw, cyl(.0025, .0025, .012, 8, 'x'), M.stainless, 0, .012, -.046);
  }
  const w = device(
      g, [0, .024, -.274], {hook, spool}, {r: grip(.018, -.052, .051, 1), l: grip(-.027, -.052, -.125, -1)},
      [.163, -.108, -.48]);
  w.hipRot = [.13, .44, -.13];
  return w;
}

// One thumb stick: bezel ring, boot, stem and a concave rubber cap.
function thumbStick(g, M, x, y, z) {
  add(g, alongY(lathe([[.009, 0], [.0165, 0], [.0175, .002], [.0145, .0042], [.0105, .0042], [.009, .002]], R(24))), M.park, x, y, z);
  add(g, alongY(lathe([[0, .001], [.009, .001], [.006, .006], [.0035, .008], [.0035, .014], [.0095, .0155], [.0105, .0185], [.0085, .0195], [.004, .0178], [0, .0175]], R(20))), M.rubber, x, y, z);
}

// One arm of the quadcopter: boom, motor can and bell, two-blade propeller, position light.
function rotorArm(dock, M, sx, sz) {
  const x = sx * .062, z = sz * .05;
  add(dock, rbox(.011, .008, .078, .003, 1), M.polymer, sx * .033, .004, sz * .027, 0, sx * sz * .88);
  add(dock, alongY(lathe([[0, 0], [.0098, 0], [.0105, .002], [.0105, .011], [.0085, .013], [0, .013]], R(18))), M.anod, x, .003, z);
  add(dock, alongY(lathe([[0, .013], [.0095, .0135], [.0095, .018], [.0035, .0205], [.0035, .0245], [0, .025]], R(18))), M.stainless, x, .003, z);
  add(dock, side([[-.036, .0], [-.012, .0016], [.012, .0016], [.036, .0], [.012, -.0012], [-.012, -.0012]], .011, .0004, 1), M.polymer, x, .0255, z, 0, sx * sz * .64 + Math.PI / 2, 0);
  add(dock, cyl(.0032, .0032, .003, 8), M.glowTeal, sx * .046, .0095, sz * .038);
}

// GROUND CONTROL UNIT with its quadcopter docked on top: cast tray with rubber over-moulded grips, sunk
// display under a bezel, two thumb sticks, guarded arming switch, shoulder keys, two whip antennas, vents and
// strap lugs. parts.dock (the aircraft) lifts off the unit when it is launched.
export function buildDrone(M) {
  const g = new THREE.Group();
  shell(g, M.anod, 0, 0, -.02, .262, .026, .154, .01);
  shell(g, M.park, 0, -.0135, -.02, .236, .004, .13, .002);
  for (const sx of [-1, 1]) {
    const p = [[-.068, .013, .012], [.064, .013, .016], [.07, -.02, .02], [.03, -.036, .02], [-.05, -.03, .02], [-.07, -.008, .014]];
    add(g, finish(side(p, .044, .012, hd() ? 3 : 1), FIN.stipple, 'p'), M.rubber, sx * .131, 0, 0);
    thumbStick(g, M, sx * .1, .013, .033);
    add(g, rbox(.03, .007, .014, .003, 1), M.polymer, sx * .108, .006, -.098);
    add(g, alongY(lathe([[0, 0], [.0042, 0], [.0042, .003], [0, .0036]], 10)), sx > 0 ? M.redShell : M.polymer, sx * .068, .013, -.07);
    // whip antenna on a knurled base at the far corners
    add(g, finish(cyl(.0062, .0062, .009, R(14), 'y'), FIN.knurl, 'y'), M.stainless, sx * .118, .017, -.088);
    add(g, cyl(.0034, .0018, .075, R(10), 'y'), M.rubber, sx * .118, .059, -.088);
    add(g, alongX(lathe([[.004, -.0015], [.0062, 0], [.004, .0015]], 12)), M.stainless, sx * .154, .004, -.06);
    for (const z of [-.085, .045]) capScrew(g, M, sx * .084, .0135, z, 'y', 1, .002);
    for (const z of [-.085, .045]) capScrew(g, M, sx * .03, .0135, z + (z > 0 ? .004 : 0), 'y', 1, .002);
  }
  // display: bezel, glass, telemetry bars; arming switch under a guard; vents on the far edge
  shell(g, M.polymer, 0, .0125, .027, .15, .004, .054, .0015);
  const glass = shell(g, M.scopeLens, 0, .0148, .027, .138, .001, .043, .0004);
  glass.userData.keep = true;
  for (let i = 0; i < 5; i++) add(g, box(.013, .0008, .008 + i * .003), M.glowTeal, -.049 + i * .019, .0158, .031);
  add(g, box(.04, .0008, .002), M.glowTeal, .038, .0158, .014);
  add(g, rbox(.022, .006, .016, .002, 1), M.redShell, 0, .016, -.004);
  add(g, cyl(.0022, .0022, .026, 8, 'x'), M.stainless, 0, .018, -.013);
  ventRow(g, M, 0, .0132, -.09, -.08, 1, .05, .004);
  // the aircraft: fuselage, battery, camera gimbal, four arms, skids
  const dock = socket(g, 0, .039, -.062);
  add(dock, side([[-.05, .012, .008], [.036, .014, .01], [.044, .002, .008], [.036, -.012, .006], [-.04, -.012, .008], [-.052, .0, .006]], .05, .008, hd() ? 2 : 1), M.fde);
  add(dock, rbox(.036, .008, .05, .003, 1), M.polymer, 0, .017, .0);
  add(dock, sphere(.0125, R(16), R(10)), M.anod, 0, -.004, -.05);
  add(dock, cyl(.0075, .0075, .004, R(14), 'z'), M.glowBlue, 0, -.004, -.0615);
  add(dock, rbox(.03, .012, .006, .002, 1), M.park, 0, .004, -.044);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) rotorArm(dock, M, sx, sz);
    add(dock, cyl(.0022, .0022, .07, 8, 'z'), M.park, sx * .02, -.02, 0);
    for (const z of [-.022, .022]) add(dock, cyl(.002, .002, .012, 6, 'y'), M.park, sx * .02, -.015, z);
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

// COMPRESSION PROJECTOR: machined chassis under a signal-red shroud, capacitor cans on both flanks, a
// resonator (glass core in copper windings between two flanges, turning while it fires) inside a tie-rod
// cage, and a stainless emitter horn with cooling rings round the lens.
export function buildShrink(M) {
  const g = new THREE.Group(), AY = .013;
  handGrip(g, M.polymer, .006, -.036, .09, .03);
  triggerGroup(g, M, M.anod, -.026, -.04, .07);
  add(g, side([[-.125, .04, .006], [.04, .04, .008], [.062, .018, .006], [.062, -.03, .008], [.04, -.042, .004], [-.105, -.042, .006], [-.125, -.026, .006]], .054, .004, 2), M.anod);
  add(g, side([[-.118, .036], [.03, .036], [.048, .044, .004], [.03, .057, .006], [-.1, .057, .006], [-.118, .048, .004]], .058, .003, 2), M.redShell);
  ventRow(g, M, 0, .0575, -.09, -.02, hd() ? 6 : 3, .03, .004);
  add(g, box(.03, .0012, .012), M.glowTeal, 0, .0575, .012);
  const can = lathe([[0, -.058], [.0095, -.058], [.012, -.054], [.012, .054], [.0095, .058], [0, .058]], R(24));
  for (const sx of [-1, 1]) {
    add(g, can, M.park, sx * .037, -.014, -.04);
    for (const z of [-.085, .005]) add(g, rbox(.012, .02, .01, .002, 1), M.anod, sx * .03, -.014, z);
    add(g, rbox(.004, .03, .006, .001, 1), M.copper, sx * .034, .0, -.1, 0, 0, sx * .5);
    warnPlate(g, M, sx * .0275, .022, -.05, .04, .012, sx);
    add(g, box(.0012, .005, .04), M.glowTeal, sx * .0274, .02, .02);
    for (const [z, y] of [[-.112, .028], [.03, .028], [.05, -.02], [-.1, -.034]]) capScrew(g, M, sx * .0272, y, z, 'x', sx, .002);
  }
  // back plate and the knurled frequency dial with its index mark
  shell(g, M.park, 0, .004, .064, .048, .062, .01, .003);
  add(g, finish(cyl(.014, .014, .012, R(28), 'z'), FIN.knurl, 'z'), M.stainless, 0, .012, .075);
  add(g, box(.002, .008, .0008), M.redShell, 0, .019, .0812);
  // resonator cage: flanges, three tie rods, feed cable
  for (const z of [-.126, -.234]) add(g, lathe([[.021, z - .006], [.049, z - .006], [.051, z - .004], [.051, z + .004], [.049, z + .006], [.021, z + .006]], R(44)), M.anod, 0, AY, 0);
  for (const [x, y] of ringXY(3, .0445, .25)) {
    add(g, cyl(.003, .003, .118, R(10), 'z'), M.stainless, x, AY + y, -.18);
    for (const z of [-.2415, -.1185]) add(g, cyl(.0052, .0052, .004, 6, 'z'), M.park, x, AY + y, z);
  }
  hoseRun(g, M.rubber, M.park, [[.016, .052, -.1], [.03, .06, -.14], [.036, .054, -.2], [.032, .042, -.232]], .0034, 16);
  // resonator (turns about z while firing): glass core, copper windings between steel collars
  const cell = socket(g, 0, AY, -.18);
  add(cell, lathe([[0, -.05], [.019, -.05], [.019, .05], [0, .05]], R(28)), M.glowTeal);
  for (const z of spaced(4, -.036, .036)) add(cell, finish(lathe([[.0192, z - .009], [.031, z - .008], [.033, z], [.031, z + .008], [.0192, z + .009]], R(32)), FIN.ribs, 'z'), M.copper);
  for (const z of [-.048, -.012, .012, .048]) add(cell, lathe([[.0192, z - .0025], [.0255, z - .002], [.0255, z + .002], [.0192, z + .0025]], R(28)), M.park);
  add(cell, box(.005, .004, .09), M.park, 0, .034, 0);
  compact(cell);
  // emitter horn with cooling rings; the lens swells while the beam is on
  add(g, lathe([[.03, -.24], [.037, -.244], [.041, -.262], [.057, -.286], [.061, -.288], [.061, -.297], [.057, -.299], [.05, -.298], [.046, -.291], [.034, -.266], [.028, -.25]], R(48)), M.stainless, 0, AY, 0);
  for (const [z, r] of [[-.25, .0385], [-.258, .0405], [-.266, .0435]]) add(g, lathe([[r, z - .0012], [r + .006, z - .0008], [r + .006, z + .0008], [r, z + .0012]], R(40)), M.park, 0, AY, 0);
  const lens = socket(g, 0, AY, -.29);
  add(lens, sphere(.047, R(24), R(12)), M.glowTeal).scale.z = .36;
  return device(
      g, [0, .013, -.311], {cell, lens}, {r: grip(.022, -.052, .046, 1), l: grip(-.025, -.046, -.108, -1)},
      [.146, -.107, -.46]);
}
