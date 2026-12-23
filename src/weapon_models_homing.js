// HORNET POD: shoulder-fired four-tube seeker rocket pod. Olive composite housing round a 2 x 2 tube
// cluster (panel seams, clamp bands, bolted access panels), machined front bulkhead with the four tube
// mouths and rocket seeker noses, rear bulkhead with blow-out caps, IR seeker head with a glass dome and
// cooling fins, hooded lock display on an arm, rubber-gripped side handle, battery / coolant unit under
// the front, cable runs with connectors, grip frame and shoulder stock, reflex sight.
import * as THREE from 'three';
import { add, box, compact, cyl, finish, lathe, section, side } from './weapon_geo.js';
import { FIN, R, hd } from './weapon_kit.js';
import { picatinny, pistolGrip, redDot, triggerGroup } from './weapon_parts.js';
import { gadgetMats } from './weapon_models_ammo2.js';
import { glowMat } from './weapon_models_energy.js';
import { cable, circlePts, connector, filletShape, rbx, rrectPts, screw, shapeOf } from './weapon_hw.js';
import { buildPodRockets, display, bcu } from './weapon_models_homing2.js';

const TUBE_R = 0.028, TUBE_D = 0.033; // tube bore radius, tube centre offset from the axis (x and y)
const TUBE_Z0 = -0.46, TUBE_Z1 = -0.04;
const TUBES = [[-1, 1], [1, 1], [-1, -1], [1, -1]]; // top-left, top-right, bottom-left, bottom-right
const W = TUBE_D + TUBE_R + 0.008; // housing half width
const SCREEN = { x: -0.05, y: W + 0.032, z: -0.1, tilt: -0.55 };

const square = (half, r, holes = []) => shapeOf(rrectPts(0, 0, 2 * half, 2 * half, r, hd() ? 5 : 3), holes);
const tubeHoles = (r) => TUBES.map(([sx, sy]) => circlePts(sx * TUBE_D, sy * TUBE_D, r, R(28)));

// Housing: rounded-square shell, clamp bands, seams, side access panels, warning plate.
function housing(g, M, mm) {
  add(g, section(square(W, 0.016), TUBE_Z0 + 0.02, TUBE_Z1 - 0.018, 0.003, hd() ? 2 : 1), M.odGreen);
  for (const z of [-0.39, -0.25, -0.11]) add(g, section(square(W + 0.0025, 0.017), z - 0.009, z + 0.009, 0.0015), M.anod);
  // seams along the top and bottom centre line and the side mid lines
  for (const [x, y, w, h] of [[0, W + 0.0002, 0.0012, 0.001], [0, -W - 0.0002, 0.0012, 0.001], [W + 0.0002, 0, 0.001, 0.0012], [-W - 0.0002, 0, 0.001, 0.0012]]) {
    for (const [z0, z1] of [[-0.43, -0.4], [-0.38, -0.26], [-0.24, -0.12], [-0.1, -0.06]]) add(g, box(w, h, z1 - z0), M.black, x, y, (z0 + z1) / 2);
  }
  // right access panel with screws, warning plate under it
  add(g, rbx(0.003, 0.05, 0.1, 0.002), M.odGreen, W + 0.0012, 0.008, -0.18);
  if (hd()) for (const [y, z] of [[0.028, -0.224], [0.028, -0.136], [-0.012, -0.224], [-0.012, -0.136]]) screw(g, M, W + 0.0027, y, z, 'x', 0.0022);
  add(g, rbx(0.0016, 0.016, 0.07, 0.001), mm.hazard, W + 0.0008, -0.034, -0.32);
  if (hd()) for (let i = 0; i < 5; i++) add(g, box(0.0004, 0.004, 0.022), M.black, W + 0.0017, -0.034, -0.348 + i * 0.014, 0.75, 0, 0);
}

// Front bulkhead with the tube mouths, liners, mouth rings; rear bulkhead with blow-out caps; ready lamp.
function bulkheads(g, M) {
  add(g, section(square(W + 0.006, 0.018, tubeHoles(TUBE_R + 0.0015)), TUBE_Z0 - 0.004, TUBE_Z0 + 0.022, 0.003, hd() ? 2 : 1), M.anod);
  const liner = lathe([[TUBE_R + 0.0016, TUBE_Z0 - 0.004], [TUBE_R, TUBE_Z0 - 0.002], [TUBE_R, TUBE_Z0 + 0.09], [0, TUBE_Z0 + 0.09]], R(28));
  const ring = lathe([[TUBE_R + 0.0016, TUBE_Z0 - 0.0062], [TUBE_R + 0.0052, TUBE_Z0 - 0.0062], [TUBE_R + 0.0062, TUBE_Z0 - 0.005], [TUBE_R + 0.0062, TUBE_Z0 - 0.003], [TUBE_R + 0.0016, TUBE_Z0 - 0.003]], R(28));
  for (const [sx, sy] of TUBES) {
    add(g, liner, M.black, sx * TUBE_D, sy * TUBE_D, 0);
    add(g, ring, M.park, sx * TUBE_D, sy * TUBE_D, 0);
  }
  if (hd()) for (const [x, y] of [[0, W - 0.004], [0, -W + 0.004], [W - 0.004, 0], [-W + 0.004, 0], [0, 0]]) screw(g, M, x, y, TUBE_Z0 - 0.004, '-z', 0.0026);
  add(g, section(square(W + 0.004, 0.018), TUBE_Z1 - 0.02, TUBE_Z1 + 0.004, 0.004, hd() ? 2 : 1), M.anod);
  for (const [sx, sy] of TUBES) {
    add(g, cyl(TUBE_R - 0.002, TUBE_R - 0.002, 0.003, R(24), 'z'), M.polymer, sx * TUBE_D, sy * TUBE_D, TUBE_Z1 + 0.005);
    if (hd()) for (const a of [0, Math.PI / 2]) add(g, box(0.04, 0.0012, 0.001), M.black, sx * TUBE_D, sy * TUBE_D, TUBE_Z1 + 0.0068, 0, 0, a + Math.PI / 4);
  }
}

// IR seeker head over the front: tube with cooling fins, bezel and glass dome; cable to the housing.
function seeker(g, M) {
  const y = W + 0.024;
  add(g, side([[-0.44, W - 0.002], [-0.34, W - 0.002], [-0.35, y - 0.008, 0.004], [-0.43, y - 0.008, 0.004]], 0.024, 0.002), M.anod);
  add(g, lathe([[0.012, -0.452], [0.0175, -0.452], [0.02, -0.448], [0.02, -0.395], [0.0175, -0.392], [0.0175, -0.336], [0.012, -0.334]], R(32)), M.odGreen, 0, y, 0);
  for (let i = 0; i < 6; i += hd() ? 1 : 2) add(g, lathe([[0.0174, -0.388 + i * 0.008], [0.0225, -0.387 + i * 0.008], [0.0225, -0.384 + i * 0.008], [0.0174, -0.383 + i * 0.008]], R(28)), M.anod, 0, y, 0);
  add(g, lathe([[0, -0.4535], [0.012, -0.4535], [0.0145, -0.452]], R(24)), M.park, 0, y, 0);
  const dome = add(g, lathe([[0, -0.462], [0.006, -0.4605], [0.0105, -0.4565], [0.0125, -0.4525]], R(24)), M.scopeLens, 0, y, 0);
  dome.userData.keep = true;
  connector(g, M, [0.015, y, -0.338], [0.6, 0, 1], 0.0045);
  cable(g, M.rubber, [[0.022, y, -0.331], [0.04, y - 0.006, -0.318], [W + 0.014, 0.05, -0.29], [W + 0.017, 0.032, -0.272]], 0.0032, 20);
  connector(g, M, [W + 0.001, 0.03, -0.27], [1, 0, 0], 0.0045);
}

// Side carry handle for the left hand: two standoffs with bolts, rubber-gripped tube with end caps.
function handle(g, M) {
  const x = -W - 0.03;
  for (const z of [-0.315, -0.165]) {
    add(g, rbx(0.03, 0.016, 0.016, 0.004), M.anod, -W - 0.014, 0, z);
    screw(g, M, -W - 0.022, 0.008, z, 'y', 0.0026);
  }
  add(g, cyl(0.0095, 0.0095, 0.17, R(20), 'z'), M.anod, x, 0, -0.24);
  const grip = lathe([[0.0118, -0.3], [0.0128, -0.297], [0.0128, -0.183], [0.0118, -0.18]], R(28));
  add(g, hd() ? finish(grip, FIN.ribs, 'z') : grip, M.rubber, x, 0, 0);
  for (const z of [-0.326, -0.154]) add(g, cyl(0.0105, 0.0105, 0.004, R(20), 'z'), M.park, x, 0, z);
}

// Grip frame under the rear, pistol grip and trigger, stock spine to a shoulder pad, sling points.
function rear(g, M) {
  add(g, side([[-0.13, -W], [0.13, -W], [0.13, -W - 0.026, 0.004], [-0.13, -W - 0.026, 0.004]], 0.036, 0.003), M.anod);
  if (hd()) for (const sx of [-1, 1]) for (const z of [-0.1, 0.0, 0.1]) screw(g, M, sx * 0.0182, -W - 0.013, z, sx > 0 ? 'x' : '-x', 0.0022);
  pistolGrip(g, M, M.polymer, 0.06, -W - 0.024);
  triggerGroup(g, M, M.anod, 0.03, -W - 0.026, 0.074);
  add(g, rbx(0.008, 0.01, 0.018, 0.003), M.redShell, 0.0, -W - 0.018, 0.012);
  const spine = [[-0.03, 0.03, 0.01], [0.24, 0.03, 0.01], [0.25, 0.03], [0.25, -0.09, 0.006], [0.23, -0.092, 0.006], [0.15, -0.06, 0.02], [0.05, -W, 0.01], [-0.03, -W]];
  const cut = [[0.07, 0.016, 0.008], [0.2, 0.016, 0.008], [0.2, -0.05, 0.012], [0.15, -0.042, 0.016], [0.07, -0.012, 0.008]];
  add(g, side(filletShape(spine, [cut]), 0.044, 0.007, hd() ? 3 : 2), M.polymer);
  add(g, side([[0.02, 0.03, 0.008], [0.24, 0.03, 0.008], [0.24, 0.022], [0.02, 0.022]], 0.05, 0.003, 2), M.rubber);
  add(g, side([[0.249, 0.029, 0.004], [0.263, 0.029, 0.004], [0.263, -0.091, 0.004], [0.249, -0.091, 0.004]], 0.046, 0.003), M.rubber);
  if (hd()) for (let i = 0; i < 7; i++) add(g, box(0.0465, 0.0016, 0.003), M.black, 0, 0.02 - i * 0.016, 0.2625);
  add(g, cyl(0.0035, 0.0035, 0.05, R(10), 'x'), M.park, 0, -0.07, 0.226);
}

export function buildHoming(M) {
  const mm = gadgetMats(M);
  const g = new THREE.Group();
  housing(g, M, mm);
  bulkheads(g, M);
  seeker(g, M);
  handle(g, M);
  rear(g, M);
  bcu(g, M, W);
  const railTop = picatinny(g, M, M.anod, W + 0.0025, -0.06, -0.3);
  const sightY = redDot(g, M, railTop, W + 0.064, -0.17);
  const screen = display(g, M, SCREEN, glowMat(0.1, 0.9, 0.3, 1));
  compact(g);
  // ready lamp on the rear bulkhead (its own material: the game pulses parts.glow)
  const glow = add(g, rbx(0.014, 0.006, 0.004, 0.0015), glowMat(1.0, 0.45, 0.08, 1), 0.045, W - 0.01, TUBE_Z1 + 0.006);
  glow.userData.keep = true;
  const rockets = buildPodRockets(g, M, TUBES.map(([sx, sy]) => [sx * TUBE_D, sy * TUBE_D, TUBE_Z0 + 0.036]));
  return {
    group: g, muzzle: new THREE.Vector3(0, 0, TUBE_Z0 - 0.006), sightY, parts: { rockets, screen, glow },
    grip: { r: 'pistol', l: 'vgrip' },
    // left hand over the side carry handle, back of the hand up and out
    hands: { r: [0, -W - 0.04, 0.098, 0.17, -0.36, 0.42, 0, -0.95, 0.3, 1, 0, 0.3], l: [-W - 0.03, 0.0, -0.24, -0.34, -0.3, -0.02, 0, 0, 1, -0.6, 1, 0] },
    hip: [0.17, -0.155, -0.44], hipRot: [0, 0.14, 0], adsZ: -0.42, kick: 0.05,
    reloadPose: [-0.04, 0.04, -0.04, 0.25, 0.32], flashCol: [3.0, 1.8, 0.8],
  };
}
