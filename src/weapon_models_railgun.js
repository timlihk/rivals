// KESTREL RAILGUN: coherent industrial hardware. OD-enamelled receiver with flat flanks (the engraved
// markings land there), finned heat sinks, cap screws and seams; a capacitor bank on both flanks (anodised
// cans with steel clamp plates, stainless end caps, terminals and copper bus bars into the rail feed);
// exposed copper rail pair with G10 insulator blocks, steel containment clamps with through-bolts, the
// glowing bore gap; ventilated handguard; coolant pump under the receiver with hoses, crimped fittings and
// stainless hard lines to the muzzle manifold; muzzle block; warning plate; skeleton stock; rifle scope.
// parts.mag: power cell with charge window. Muzzle at z = -0.8.
import * as THREE from 'three';
import { add, box, compact, cyl, finish, lathe, section, side } from './weapon_geo.js';
import { FIN, R, hd } from './weapon_kit.js';
import { picatinny, pistolGrip, rifleScope, triggerGroup } from './weapon_parts.js';
import { capScrew, cbox, finBank, hoseRun, rb, seam, spaced, ventRow, warnPlate } from './weapon_hardware.js';

const RAIL_Z0 = -0.76, RAIL_Z1 = -0.25; // exposed rail section (front, rear)

function receiver(g, M) {
  add(g, side([[-0.25, 0.028, 0.004], [0.12, 0.034, 0.006], [0.15, 0.02], [0.15, -0.045, 0.006], [0.0, -0.05], [-0.07, -0.05], [-0.1, -0.036], [-0.25, -0.032, 0.006]], 0.052, 0.003), M.odGreen);
  add(g, side([[-0.15, 0.045], [0.1, 0.045], [0.1, 0.034], [-0.15, 0.034]], 0.03, 0.0015), M.anod);
  for (const sx of [-1, 1]) {
    finBank(g, M.anod, sx * 0.031, 0.022, 0.035, 0.125, hd() ? 12 : 7, 0.011, 0.02);
    seam(g, M, sx * 0.0262, -0.024, -0.03, 0.2);
    for (const [z, y] of [[-0.235, 0.018], [-0.235, -0.022], [-0.09, 0.022], [0.14, -0.035], [0.14, 0.012]]) capScrew(g, M, sx * 0.026, y, z, 'x', sx, 0.002);
  }
  ventRow(g, M, 0, 0.0285, -0.235, -0.165, hd() ? 7 : 4, 0.036, 0.004);
  warnPlate(g, M, 0.0262, -0.03, 0.075, 0.036, 0.012, 1);
  add(g, box(0.003, 0.004, 0.012), M.glowBlue, 0.0262, 0.026, -0.1);
}

// Capacitor bank on both flanks: two cans per side, clamp plates, end caps, terminals, bus bars.
function capacitors(g, M) {
  const can = lathe([[0, -0.118], [0.0098, -0.118], [0.0112, -0.115], [0.0112, 0.054], [0.0098, 0.058], [0, 0.058]], R(32));
  const end = lathe([[0, -0.127], [0.007, -0.127], [0.0104, -0.124], [0.0108, -0.118]], R(32));
  for (const sx of [-1, 1]) for (const [y, yb] of [[0.0095, 0.0095], [-0.0145, -0.0115]]) {
    add(g, can, M.anod, sx * 0.038, y, -0.155);
    add(g, end, M.stainless, sx * 0.038, y, -0.155);
    add(g, cyl(0.0024, 0.0024, 0.008, R(12), 'z'), M.copper, sx * 0.038, y, -0.285);
    add(g, cbox(0.034, 0.0042, 0.006, 0.001), M.copper, sx * 0.0235, yb, -0.287);
    if (hd()) add(g, cyl(0.0016, 0.0016, 0.002, 8, 'z'), M.glowBlue, sx * 0.0445, y, -0.2825);
  }
  for (const sx of [-1, 1]) {
    add(g, rb(0.014, 0.008, 0.03, 0.002), M.stainless, sx * 0.038, -0.03, -0.2);
    if (hd()) capScrew(g, M, sx * 0.045, -0.03, -0.2, 'x', sx, 0.0016);
  }
  for (const sx of [-1, 1]) for (const z of [-0.255, -0.16]) {
    add(g, cbox(0.0262, 0.05, 0.007, 0.0012), M.park, sx * 0.0378, -0.004, z);
    if (hd()) for (const y of [0.022, -0.03]) capScrew(g, M, sx * 0.0378, y, z, 'z', -1, 0.0016);
  }
  warnPlate(g, M, -0.0262, 0.024, -0.05, 0.04, 0.012, -1);
}

// Rail pair, glowing bore gap, G10 insulator blocks, steel clamps with through-bolts.
function railStack(g, M) {
  const len = RAIL_Z1 - RAIL_Z0, zc = (RAIL_Z0 + RAIL_Z1) / 2;
  for (const sy of [1, -1]) add(g, cbox(0.012, 0.0062, len, 0.0012), M.copper, 0, sy * 0.0095, zc);
  add(g, box(0.003, 0.0126, len - 0.004), M.glowBlue, 0, 0, zc);
  const ins = cbox(0.005, 0.034, 0.018, 0.001), plate = cbox(0.031, 0.004, 0.014, 0.0012), cheek = cbox(0.004, 0.034, 0.014, 0.001);
  for (const z of spaced(6, RAIL_Z0 + 0.03, -0.43)) {
    for (const sx of [-1, 1]) add(g, ins, M.fde, sx * 0.0085, 0, z);
    for (const sy of [-1, 1]) add(g, plate, M.park, 0, sy * 0.0185, z);
    for (const sx of [-1, 1]) add(g, cheek, M.park, sx * 0.0135, 0, z);
    if (hd()) for (const sx of [-1, 1]) {
      add(g, cyl(0.0019, 0.0019, 0.0026, 6, 'y'), M.park, sx * 0.0095, 0.0218, z);
      add(g, cyl(0.0021, 0.0021, 0.0024, 6, 'y'), M.park, sx * 0.0095, -0.0218, z);
    }
  }
  // stainless coolant hard lines along the stack
  for (const sx of [-1, 1]) {
    add(g, cyl(0.0026, 0.0026, -0.4 - RAIL_Z0 + 0.02, R(12), 'z'), M.stainless, sx * 0.0185, 0.0105, (RAIL_Z0 - 0.4) / 2);
  }
}

function muzzleAndGuard(g, M) {
  add(g, side([[-0.8, 0.024, 0.005], [-0.762, 0.026, 0.003], [-0.762, -0.026, 0.003], [-0.8, -0.024, 0.005]], 0.046, 0.003), M.anod);
  add(g, rb(0.006, 0.026, 0.004, 0.001), M.black, 0, 0, -0.801);
  for (const sx of [-1, 1]) {
    add(g, rb(0.01, 0.014, 0.02, 0.002), M.stainless, sx * 0.0215, 0.0105, -0.755);
    if (hd()) for (const sy of [-1, 1]) capScrew(g, M, sx * 0.015, sy * 0.018, -0.8, 'z', -1, 0.0022);
  }
  ventRow(g, M, 0.023, 0.0, -0.792, -0.77, 3, 0.03, 0.003, 'x');
  ventRow(g, M, -0.023, 0.0, -0.792, -0.77, 3, 0.03, 0.003, 'x');
  // ventilated handguard (left hand), rounded section
  const s = [[-0.025, -0.03, 0.008], [0.025, -0.03, 0.008], [0.025, 0.03, 0.01], [-0.025, 0.03, 0.01]];
  add(g, section(s, -0.405, -0.29, 0.002), M.anod);
  for (const sx of [-1, 1]) ventRow(g, M, sx * 0.025, 0.016, -0.39, -0.305, hd() ? 6 : 3, 0.012, 0.005, 'x');
  if (hd()) add(g, finish(rb(0.04, 0.003, 0.09, 0.001), FIN.ribs, 'p'), M.anod, 0, -0.0305, -0.3475);
}

// Coolant pump under the receiver front with hoses to the capacitor cold plates.
function coolant(g, M) {
  add(g, lathe([[0, -0.235], [0.011, -0.233], [0.0125, -0.228], [0.0125, -0.145], [0.011, -0.14], [0, -0.139]], R(32)), M.anod, 0, -0.044, 0);
  for (const z of spaced(5, -0.22, -0.16)) add(g, lathe([[0.0125, z - 0.002], [0.0145, z - 0.0015], [0.0145, z + 0.0015], [0.0125, z + 0.002]], R(32)), M.anod, 0, -0.044, 0);
  add(g, rb(0.02, 0.012, 0.016, 0.002), M.stainless, 0, -0.044, -0.243);
  for (const sx of [-1, 1]) hoseRun(g, M.rubber, M.stainless, [[sx * 0.008, -0.048, -0.252], [sx * 0.018, -0.054, -0.262], [sx * 0.034, -0.046, -0.256], [sx * 0.038, -0.034, -0.24], [sx * 0.038, -0.031, -0.216]], 0.003, 24);
}

function stockAndGrip(g, M) {
  pistolGrip(g, M, M.polymer, 0.06, -0.045);
  triggerGroup(g, M, M.anod, 0.03, -0.047, 0.074);
  add(g, side([[0.15, 0.02], [0.4, 0.03, 0.01], [0.41, 0.03], [0.41, -0.09, 0.006], [0.39, -0.092, 0.006], [0.3, -0.04, 0.02], [0.15, -0.035]], 0.032, 0.005, hd() ? 3 : 1), M.anod);
  add(g, side([[0.22, 0.01, 0.01], [0.37, 0.018, 0.01], [0.33, -0.03, 0.012], [0.25, -0.022, 0.01]], 0.036, 0.004), M.black);
  add(g, finish(side([[0.41, 0.03, 0.004], [0.424, 0.03, 0.004], [0.424, -0.09, 0.004], [0.41, -0.09, 0.004]], 0.036, 0.003), FIN.ribs, 'p'), M.rubber);
}

function powerCell(M) {
  const mag = new THREE.Group();
  add(mag, side([[-0.04, 0.0], [0.04, 0.0], [0.035, -0.08, 0.006], [-0.035, -0.08, 0.006]], 0.034, 0.003), M.polymer);
  for (const sx of [-1, 1]) add(mag, box(0.002, 0.034, 0.008), M.glowBlue, sx * 0.0171, -0.045, 0.0);
  add(mag, rb(0.03, 0.006, 0.05, 0.002), M.park, 0, -0.081, 0);
  if (hd()) for (const z of [-0.025, -0.012, 0.012, 0.025]) add(mag, box(0.004, 0.003, 0.006), M.park, 0, 0.0005, z);
  mag.position.set(0, -0.048, -0.05);
  return compact(mag);
}

export function buildRailgun(M) {
  const g = new THREE.Group();
  receiver(g, M);
  capacitors(g, M);
  railStack(g, M);
  muzzleAndGuard(g, M);
  coolant(g, M);
  stockAndGrip(g, M);
  const railTop = picatinny(g, M, M.anod, 0.045, 0.09, -0.14);
  const scope = rifleScope(g, M, railTop, 0.088, -0.185, 0.115, [-0.07, 0.04]);
  const mag = powerCell(M);
  g.add(mag);
  compact(g);
  return {
    group: g, muzzle: new THREE.Vector3(0, 0, -0.8), sightY: scope.axisY, parts: { mag, ocular: scope.ocular },
    grip: { r: 'pistol', l: 'fore' },
    hands: { r: [0, -0.06, 0.098, 0.17, -0.34, 0.42, 0, -0.95, 0.3, 1, 0, 0.3], l: [0, -0.004, -0.347, -0.32, -0.34, -0.06, 0, 0, 1, -0.25, -1, 0] },
    follow: { l: { part: 'mag', pose: [-0.003, -0.05, 0.0, -0.22, -0.32, 0.1, 0, -1, 0.1, -1, 0, 0.15] } },
    hip: [0.11, -0.12, -0.25], hipRot: [0, 0.03, 0], adsZ: -0.172, kick: 0.09, flashCol: [1.2, 1.9, 3.2],
  };
}
