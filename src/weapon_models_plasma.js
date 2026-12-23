// PL-9 PLASMA RIFLE: FDE composite body with flat flanks (markings), panel seams, cap screws, vents,
// coolant sight windows and warning plates; anodised capacitor pods on both flanks with stainless end
// caps and copper bus straps; the emitter: core tube with a finned radiator split by the ribbed handguard,
// tie rods, coolant hoses with crimped fittings over the top to the coil manifold, copper containment coils
// between steel collars and the emitter nozzle with its teal core. Red dot on a top rail, skeleton
// stock. parts.mag: plasma cell with a charge window. Muzzle at (0, 0.004, -0.566).
import * as THREE from 'three';
import { add, box, compact, cyl, finish, lathe, side } from './weapon_geo.js';
import { FIN, R, hd } from './weapon_kit.js';
import { picatinny, pistolGrip, redDot, triggerGroup } from './weapon_parts.js';
import { capScrew, cbox, hoseRun, ringXY, seam, spaced, ventRow, warnPlate } from './weapon_hardware.js';

const AY = 0.004; // emitter axis height

function body(g, M) {
  add(g, side([[-0.24, 0.026, 0.008], [-0.2, 0.03, 0.01], [0.12, 0.03, 0.008], [0.15, 0.012], [0.15, -0.04, 0.006], [-0.02, -0.044], [-0.21, -0.03, 0.01], [-0.24, -0.018, 0.008]], 0.05, 0.0045, hd() ? 3 : 2), M.fde);
  add(g, side([[0.15, 0.02], [0.33, 0.026, 0.01], [0.34, 0.026], [0.34, -0.086, 0.006], [0.32, -0.088, 0.006], [0.25, -0.04, 0.02], [0.15, -0.036]], 0.04, 0.007, hd() ? 3 : 1), M.fde);
  add(g, side([[0.2, 0.008, 0.01], [0.31, 0.012, 0.01], [0.3, -0.03, 0.012], [0.24, -0.024, 0.01]], 0.042, 0.004), M.black);
  add(g, finish(side([[0.339, 0.025, 0.004], [0.352, 0.025, 0.004], [0.352, -0.087, 0.004], [0.339, -0.087, 0.004]], 0.042, 0.003), FIN.ribs, 'p'), M.rubber);
  for (const sx of [-1, 1]) {
    seam(g, M, sx * 0.0252, 0.012, -0.05, 0.36);
    seam(g, M, sx * 0.0252, -0.01, -0.16, 0.042, 'x', true);
    for (const [z, y] of [[-0.225, 0.016], [-0.225, -0.018], [-0.07, 0.02], [0.135, 0.02], [0.135, -0.03]]) capScrew(g, M, sx * 0.025, y, z, 'x', sx, 0.0019);
    add(g, box(0.002, 0.006, 0.07), M.glowTeal, sx * 0.0252, 0.0, -0.125);
    warnPlate(g, M, sx * 0.0254, 0.021, -0.01, 0.036, 0.01, sx);
    ventRow(g, M, sx * 0.025, -0.022, -0.2, -0.17, 3, 0.012, 0.004, 'x');
  }
  ventRow(g, M, 0, 0.0305, -0.225, -0.135, hd() ? 9 : 5, 0.03, 0.004);
  add(g, box(0.012, 0.002, 0.03), M.glowTeal, 0, 0.0305, 0.085);
}

// Capacitor pods on both flanks with end caps, mounting saddles and bus straps.
function pods(g, M) {
  const pod = lathe([[0, -0.075], [0.0085, -0.075], [0.011, -0.071], [0.011, 0.071], [0.0085, 0.075], [0, 0.075]], R(32));
  for (const sx of [-1, 1]) {
    add(g, pod, M.anod, sx * 0.0357, -0.024, -0.145);
    // park end caps reach x = +-0.0455 (keeps the park mesh out of the markings' receiver choice)
    for (const z of [-0.222, -0.068]) add(g, lathe([[0, -0.003], [0.0098, -0.003], [0.0098, 0.003], [0, 0.003]], R(28)), M.park, sx * 0.0357, -0.024, z);
    for (const z of spaced(hd() ? 7 : 4, -0.2, -0.09)) add(g, lathe([[0.011, z - 0.002], [0.0128, z - 0.0015], [0.0128, z + 0.0015], [0.011, z + 0.002]], R(32)), M.anod, sx * 0.0357, -0.024, 0);
    for (const z of [-0.19, -0.1]) add(g, cbox(0.014, 0.012, 0.012, 0.001), M.anod, sx * 0.028, -0.024, z);
    add(g, cbox(0.004, 0.026, 0.006, 0.001), M.copper, sx * 0.031, -0.012, -0.226, 0, 0, sx * 0.5);
    if (hd()) capScrew(g, M, sx * 0.035, -0.024, -0.225, 'z', -1, 0.0018);
  }
}

// Emitter: core tube, radiator fins, handguard, tie rods, coils between collars, nozzle, teal core.
function emitter(g, M) {
  add(g, lathe([[0.0125, -0.475], [0.016, -0.472], [0.016, -0.24]], R(36)), M.anod, 0, AY, 0);
  const fin = lathe([[0.016, -0.0011], [0.0262, -0.0008], [0.027, 0], [0.0262, 0.0008], [0.016, 0.0011]], R(40));
  for (const z of [...spaced(hd() ? 9 : 6, -0.465, -0.388), ...spaced(3, -0.29, -0.252)]) add(g, fin, M.anod, 0, AY, z);
  add(g, finish(lathe([[0.016, -0.378], [0.0222, -0.376], [0.0235, -0.37], [0.0235, -0.302], [0.0222, -0.298], [0.016, -0.296]], R(40)), FIN.ribs, 'z'), M.rubber, 0, AY, 0);
  for (const [x, y] of ringXY(3, 0.0218, 0.25)) add(g, cyl(0.0016, 0.0016, 0.225, R(10), 'z'), M.park, x, AY + y, -0.36);
  // coils between steel collars
  for (const z of [-0.478, -0.508, -0.538]) add(g, lathe([[0.0125, z - 0.004], [0.0205, z - 0.0035], [0.0212, z], [0.0205, z + 0.0035], [0.0125, z + 0.004]], R(36)), M.park, 0, AY, 0);
  for (const z of spaced(hd() ? 8 : 4, -0.531, -0.485)) add(g, lathe([[0.0125, z - 0.0028], [0.017, z - 0.0026], [0.0178, z], [0.017, z + 0.0026], [0.0125, z + 0.0028]], R(28)), M.copper, 0, AY, 0);
  add(g, lathe([[0.0125, -0.545], [0.0165, -0.544], [0.0172, -0.552], [0.0158, -0.566], [0.0115, -0.566], [0.0085, -0.556], [0.006, -0.548]], R(36)), M.park, 0, AY, 0);
  add(g, lathe([[0.006, -0.548], [0.0062, -0.555], [0, -0.556]], R(20)), M.glowTeal, 0, AY, 0);
  // coolant hoses over the top to the coil manifold
  add(g, cbox(0.026, 0.008, 0.016, 0.0015), M.park, 0, AY + 0.025, -0.478);
  for (const sx of [-1, 1]) hoseRun(g, M.rubber, M.park, [[sx * 0.009, 0.034, -0.244], [sx * 0.01, 0.036, -0.27], [sx * 0.011, 0.037, -0.4], [sx * 0.009, 0.034, -0.464]], 0.0028, 24);
}

function cell(M) {
  const mag = new THREE.Group();
  add(mag, side([[-0.036, 0.01], [0.036, 0.01], [0.032, -0.07, 0.006], [-0.032, -0.07, 0.006]], 0.034, 0.003), M.polymer);
  for (const sx of [-1, 1]) add(mag, box(0.002, 0.03, 0.03), M.glowTeal, sx * 0.0171, -0.035, 0);
  add(mag, cbox(0.03, 0.006, 0.05, 0.0015), M.park, 0, -0.071, 0);
  if (hd()) for (const z of [-0.02, 0.0, 0.02]) add(mag, box(0.005, 0.003, 0.007), M.park, 0, 0.0115, z);
  mag.position.set(0, -0.042, -0.1);
  return compact(mag);
}

export function buildPlasma(M) {
  const g = new THREE.Group();
  body(g, M);
  pods(g, M);
  emitter(g, M);
  pistolGrip(g, M, M.polymer, 0.04, -0.04);
  triggerGroup(g, M, M.anod, 0.01, -0.042, 0.074);
  const railTop = picatinny(g, M, M.anod, 0.03, 0.11, -0.1);
  const sightY = redDot(g, M, railTop, 0.07, -0.06);
  const mag = cell(M);
  g.add(mag);
  compact(g);
  return {
    group: g, muzzle: new THREE.Vector3(0, AY, -0.566), sightY, parts: { mag },
    grip: { r: 'pistol', l: 'fore' },
    hands: { r: [0, -0.055, 0.078, 0.17, -0.34, 0.4, 0, -0.95, 0.3, 1, 0, 0.3], l: [0, AY, -0.337, -0.32, -0.34, -0.08, 0, 0, 1, -0.25, -1, 0] },
    follow: { l: { part: 'mag', pose: [-0.003, -0.045, 0.0, -0.22, -0.32, 0.1, 0, -1, 0.1, -1, 0, 0.15] } },
    hip: [0.11, -0.115, -0.25], hipRot: [0, 0.03, 0], adsZ: -0.19, kick: 0.03, flashCol: [0.8, 2.8, 2.1],
  };
}
