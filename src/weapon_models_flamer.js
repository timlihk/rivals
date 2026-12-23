// SCORCHER FLAMETHROWER: hand-held flame gun. Static: OD receiver with panel seams and screws, pistol grip,
// trigger (opens the fuel valve), stock, fuel wand with a slotted heat shield, front grip on a wand clamp,
// brass nozzle inside a flared stainless shroud, the igniter block under it (electrode, insulator, pilot
// fuel line with crimped fittings back to the valve body) and the pilot flame (parts.pilot, own material).
// The valve body under the wand carries the red hand wheel and the tank coupler. parts.mag: under-slung
// fuel tank with straps and fill cap, a nitrogen bottle with regulator and pressure gauge, and the fuel
// and propellant hoses with crimped ferrules (the tank and its hoses come off together on a reload).
import * as THREE from 'three';
import { add, box, compact, cyl, finish, lathe, rbox, section, side, sphere } from './weapon_geo.js';
import { FIN, R, hd } from './weapon_kit.js';
import { pistolGrip, triggerGroup } from './weapon_parts.js';
import { capScrew, hoseRun, ringXY, seam, spaced, ventRow } from './weapon_hardware.js';

const SIGHT_Y = 0.06;
const TANK = [0, -0.1, -0.13]; // tank group position (gun space)

function wand(g, M) {
  add(g, lathe([[0.0105, -0.556], [0.012, -0.554], [0.012, -0.1]], R(24)), M.park);
  // slotted heat shield with rolled ends and two clamp collars
  add(g, lathe([[0.012, -0.505], [0.0205, -0.502], [0.0222, -0.497], [0.0222, -0.333], [0.0205, -0.328], [0.012, -0.325]], R(40)), M.park);
  for (const z of [-0.494, -0.336]) add(g, lathe([[0.0222, z - 0.006], [0.0236, z - 0.005], [0.0236, z + 0.005], [0.0222, z + 0.006]], R(40)), M.odGreen);
  const slot = rbox(0.0062, 0.0014, 0.03, 0.0006, 1);
  for (const [x, y, a] of ringXY(hd() ? 8 : 6, 0.0219, 1 / 16)) {
    if (y < -0.012) continue;
    for (const z of spaced(4, -0.47, -0.36)) add(g, slot, M.black, x, y, z, 0, 0, a + Math.PI / 2);
  }
  // nozzle: brass tip inside a flared shroud (open front, inside visible)
  add(g, lathe([[0.0045, -0.6], [0.0072, -0.6], [0.0085, -0.596], [0.0085, -0.58], [0.0112, -0.574], [0.0112, -0.56], [0.0122, -0.556]], R(28)), M.brass);
  add(g, lathe([[0.0045, -0.5985], [0.0045, -0.6005]], R(16)), M.black);
  add(g, lathe([[0.0122, -0.548], [0.0142, -0.556], [0.0168, -0.59], [0.0198, -0.611], [0.0186, -0.6125], [0.0157, -0.592], [0.0132, -0.565], [0.0122, -0.562]], R(40)), M.stainless);
  if (hd()) for (const [x, y] of ringXY(4, 0.0152, 1 / 8)) add(g, cyl(0.0012, 0.0012, 0.004, 8, 'z'), M.black, x, y, -0.585);
}

// Igniter block under the nozzle: body, electrode with insulator, gas jet; returns the pilot-flame point.
function igniter(g, M) {
  add(g, rbox(0.016, 0.014, 0.038, 0.003), M.stainless, 0, -0.029, -0.566);
  add(g, side([[-0.556, -0.012], [-0.548, -0.012], [-0.548, -0.024], [-0.556, -0.024]], 0.012, 0.001), M.stainless);
  add(g, cyl(0.0034, 0.0034, 0.014, R(14), 'z'), M.polymer, 0.004, -0.031, -0.59);
  add(g, cyl(0.0009, 0.0009, 0.012, 8, 'z'), M.stainless, 0.004, -0.031, -0.601);
  add(g, lathe([[0.0026, -0.6], [0.0026, -0.586]], R(12)).translate(-0.004, -0.026, 0), M.brass);
  if (hd()) for (const z of [-0.578, -0.556]) capScrew(g, M, 0.008, -0.029, z, 'x', 1, 0.0016);
  return [-0.004, -0.026, -0.606];
}

function receiver(g, M) {
  add(g, side([[-0.1, 0.03, 0.006], [0.11, 0.035, 0.006], [0.135, 0.02], [0.135, -0.042, 0.006], [0.0, -0.046], [-0.1, -0.03, 0.01]], 0.05, 0.004), M.odGreen);
  add(g, side([[-0.11, 0.016, 0.004], [-0.1, 0.016], [-0.1, -0.02], [-0.11, -0.02, 0.004]], 0.036, 0.002), M.park);
  // top cover with chamfered edges and a raised sight rib
  add(g, section([[-0.026, 0], [0.026, 0], [0.026, 0.004], [0.018, 0.011], [-0.018, 0.011], [-0.026, 0.004]], -0.095, 0.105, 0.0015), M.odGreen, 0, 0.026, 0);
  add(g, section([[-0.006, 0], [0.006, 0], [0.005, 0.004], [-0.005, 0.004]], -0.09, 0.09, 0.0008), M.park, 0, 0.0365, 0);
  for (const sx of [-1, 1]) {
    seam(g, M, sx * 0.0252, 0.004, 0.015, 0.2);
    ventRow(g, M, sx * 0.025, -0.016, -0.09, -0.04, hd() ? 6 : 3, 0.014, 0.0035, 'x');
    for (const [z, y] of [[-0.085, 0.018], [-0.085, -0.024], [0.11, 0.022], [0.11, -0.03]]) capScrew(g, M, sx * 0.025, y, z, 'x', sx, 0.0019);
  }
  pistolGrip(g, M, M.polymer, 0.04, -0.044);
  triggerGroup(g, M, M.park, 0.03, -0.046, 0.074);
  add(g, side([[0.135, 0.02], [0.31, 0.026, 0.01], [0.32, 0.026], [0.32, -0.088, 0.006], [0.3, -0.09, 0.006], [0.23, -0.042, 0.02], [0.135, -0.038]], 0.04, 0.007, hd() ? 3 : 1), M.polymer);
  add(g, finish(side([[0.319, 0.025, 0.004], [0.333, 0.025, 0.004], [0.333, -0.089, 0.004], [0.319, -0.089, 0.004]], 0.042, 0.003), FIN.ribs, 'p'), M.polymer);
  // front grip on a wand clamp
  add(g, lathe([[0.012, -0.305], [0.019, -0.302], [0.019, -0.258], [0.012, -0.255]], R(28)), M.odGreen);
  add(g, side([[-0.3, -0.012], [-0.262, -0.012], [-0.264, -0.024, 0.003], [-0.298, -0.024, 0.003]], 0.02, 0.0015), M.odGreen);
  const p = [[-0.302, -0.024], [-0.258, -0.024], [-0.256, -0.05, 0.01], [-0.26, -0.065, 0.008], [-0.256, -0.08, 0.008], [-0.26, -0.095, 0.008], [-0.259, -0.118, 0.008], [-0.299, -0.12, 0.01], [-0.304, -0.06, 0.012]];
  add(g, finish(side(p, 0.032, 0.006, hd() ? 3 : 1), FIN.stipple, 'p'), M.polymer);
  // tank cradle (stays when the tank comes off)
  for (const z of [-0.13, -0.05]) add(g, side([[z - 0.008, -0.03], [z + 0.008, -0.03], [z + 0.008, -0.058], [z - 0.008, -0.058]], 0.03, 0.0015), M.park);
}

// Valve body under the wand: block, red hand wheel (right), coupler socket, pilot line to the igniter.
function valve(g, M, pilotAt) {
  add(g, rbox(0.03, 0.026, 0.05, 0.004), M.stainless, 0, -0.022, -0.145);
  add(g, cyl(0.004, 0.004, 0.014, R(12), 'x'), M.stainless, 0.021, -0.022, -0.15);
  add(g, finish(cyl(0.013, 0.013, 0.004, R(28), 'x'), FIN.knurl, 'x'), M.redShell, 0.03, -0.022, -0.15);
  if (hd()) for (const [y, z] of ringXY(5, 0.008).map((q) => [q[0] - 0.022, q[1] - 0.15])) add(g, cyl(0.0014, 0.0014, 0.006, 8, 'x'), M.redShell, 0.03, y, z);
  add(g, cyl(0.009, 0.009, 0.012, R(18), 'z'), M.brass, 0, -0.026, -0.176);
  add(g, cyl(0.0035, 0.0035, 0.01, R(12), 'z'), M.brass, -0.009, -0.014, -0.174);
  hoseRun(g, M.polymer, M.brass, [[-0.009, -0.014, -0.186], [-0.012, -0.016, -0.26], [-0.01, -0.017, -0.4], [-0.006, -0.021, -0.535], [pilotAt[0], pilotAt[1], -0.556]], 0.0022, 30);
}

function sights(g, M, y) {
  add(g, side([[0.09, 0.034], [0.114, 0.035], [0.11, y - 0.007, 0.002], [0.096, y - 0.007, 0.002]], 0.018, 0.0012), M.park);
  for (const sx of [-1, 1]) add(g, rbox(0.004, 0.011, 0.008, 0.0012), M.park, sx * 0.0062, y - 0.0015, 0.103);
  add(g, side([[-0.488, 0.02], [-0.452, 0.02], [-0.46, y - 0.008, 0.003], [-0.48, y - 0.008, 0.003]], 0.012, 0.0012), M.park);
  add(g, box(0.0028, 0.01, 0.003), M.park, 0, y - 0.005, -0.47);
  add(g, box(0.0032, 0.003, 0.0014), M.post, 0, y - 0.0015, -0.4715);
  if (hd()) for (const sx of [-1, 1]) add(g, side([[-0.484, y - 0.009], [-0.456, y - 0.009], [-0.462, y + 0.004, 0.002], [-0.478, y + 0.004, 0.002]], 0.0025, 0.0006), M.park, sx * 0.008, 0, 0);
}

const MATS = new WeakMap();
function flamerMats(M) {
  let m = MATS.get(M);
  if (!m) { m = { face: new THREE.MeshStandardMaterial({ color: 0xd8d4c8, roughness: 0.45, metalness: 0 }) }; MATS.set(M, m); }
  return m;
}

// Pressure gauge facing +x at (x, y, z) in group g: bezel, face, needle, red sector mark.
function gauge(g, M, x, y, z) {
  add(g, lathe([[0, -0.007], [0.0155, -0.007], [0.0165, -0.005], [0.0165, 0.004], [0.0142, 0.0055], [0.0, 0.0055]], R(28)).rotateY(Math.PI / 2), M.stainless, x, y, z);
  add(g, cyl(0.0138, 0.0138, 0.001, R(28), 'x'), flamerMats(M).face, x + 0.0052, y, z);
  add(g, box(0.0008, 0.0016, 0.011), M.black, x + 0.0062, y + 0.002, z - 0.002, 0.7, 0, 0);
  if (hd()) add(g, box(0.0006, 0.003, 0.006), M.redShell, x + 0.006, y + 0.008, z + 0.006, -0.6, 0, 0);
}

// Fuel tank, nitrogen bottle with regulator and gauge, fuel / propellant hoses (tank space).
function fuelTank(M) {
  const mag = new THREE.Group(), T = TANK;
  add(mag, lathe([[0, -0.104], [0.02, -0.101], [0.034, -0.091], [0.042, -0.072], [0.042, 0.072], [0.034, 0.091], [0.02, 0.101], [0, 0.104]], R(40)), M.redShell);
  for (const z of [-0.05, 0.05]) add(mag, lathe([[0.0422, z - 0.008], [0.0438, z - 0.007], [0.0438, z + 0.007], [0.0422, z + 0.008]], R(40)), M.park);
  add(mag, cyl(0.011, 0.011, 0.008, R(20), 'y'), M.brass, 0, 0.044, 0.03);
  add(mag, cyl(0.005, 0.005, 0.008, R(14), 'y'), M.brass, 0.014, 0.043, -0.06);
  add(mag, cyl(0.0085, 0.0085, 0.012, R(20), 'z'), M.brass, 0, 0, -0.108);
  // nitrogen bottle on the right with its regulator and gauge
  add(mag, lathe([[0, -0.07], [0.01, -0.068], [0.015, -0.06], [0.015, 0.05], [0.012, 0.058], [0, 0.06]], R(28)), M.stainless, 0.054, 0.012, 0.0);
  for (const z of [-0.035, 0.03]) add(mag, side([[z - 0.005, 0.03], [z + 0.005, 0.03], [z + 0.005, -0.006], [z - 0.005, -0.006]], 0.016, 0.001), M.park, 0.044, 0, 0);
  add(mag, rbox(0.018, 0.018, 0.022, 0.003), M.brass, 0.054, 0.012, -0.08);
  gauge(mag, M, 0.063, 0.02, -0.082);
  hoseRun(mag, M.rubber, M.brass, [[0.054, 0.012, -0.097], [0.054, 0.024, -0.112], [0.034, 0.05, -0.1], [0.02, 0.058, -0.075], [0.014, 0.054, -0.062], [0.014, 0.05, -0.06]], 0.0034, 20);
  // fuel hose: front outlet, U-bend forward and up into the valve-body coupler (gun z -0.182)
  hoseRun(mag, M.rubber, M.brass, [[0, 0, -0.118], [0, -0.004, -0.145], [0, 0.03, -0.165], [0, 0.066, -0.14], [0, 0.074, -0.075], [0, 0.074, -0.054]], 0.0048, 28);
  mag.position.set(T[0], T[1], T[2]);
  return compact(mag);
}

function pilotMaterial() {
  return new THREE.MeshStandardMaterial({ color: 0x1a0800, emissive: new THREE.Color(1.0, 0.45, 0.1), emissiveIntensity: 4 });
}

export function buildFlamer(M) {
  const g = new THREE.Group();
  wand(g, M);
  const at = igniter(g, M);
  receiver(g, M);
  valve(g, M, at);
  sights(g, M, SIGHT_Y);
  const pilot = add(g, sphere(0.0038, 10, 8).scale(1, 1.2, 1.7), pilotMaterial(), at[0], at[1], at[2]);
  pilot.userData.keep = true;
  const mag = fuelTank(M);
  g.add(mag);
  compact(g);
  return {
    group: g, muzzle: new THREE.Vector3(0, 0, -0.605), sightY: SIGHT_Y, parts: { mag, pilot },
    grip: { r: 'pistol', l: 'vgrip' },
    hands: { r: [0, -0.06, 0.078, 0.17, -0.34, 0.4, 0, -0.95, 0.3, 1, 0, 0.3], l: [0, -0.072, -0.28, -0.3, -0.34, -0.02, 0, -1, 0.1, -1, 0, 0.2] },
    // reloading: the left hand cups the fuel tank from below-left (pose in tank space)
    follow: { l: { part: 'mag', pose: [-0.016, -0.026, 0.01, -0.24, -0.2, 0.14, 0, 0, 1, -0.6, -1, 0] } },
    hip: [0.11, -0.12, -0.28], hipRot: [0, 0.03, 0], adsZ: -0.34, kick: 0.004, magDrop: [0, -0.3, 0.05],
    reloadPose: [-0.08, 0.08, 0.0, -0.3, 0.3], flashCol: [3.0, 1.4, 0.4],
  };
}
