// ARC CASTER: a hand-held Tesla coil gun. Rear to front: polymer stock and pistol grip, a slate enamel
// receiver / capacitor-bank housing (top vents, finned heat sinks both sides, warning plate, charge LEDs),
// a round front bulkhead carrying the rotary spark gap (parts.spin), the copper-tube primary, the finely
// wound secondary on its former between three glazed insulator stacks, a spun-aluminium toroid top load
// and three breakout electrodes. HV cables with knurled couplings and rubber boots feed the primary.
import * as THREE from 'three';
import { add, box, compact, cyl, finish, lathe, normalize, rbox, repeat, side, sphere } from './weapon_geo.js';
import { FIN, R, hd } from './weapon_kit.js';
import { picatinny, pistolGrip, redDot, triggerGroup } from './weapon_parts.js';
import { addAlong, rb, cableGeo, capScrew, connectorGeo, energyMats, finBlock, helixGeo, rivet, seam } from './weapon_energy_kit.js';
import { fuseGlow, glowMat, stockAndGrip } from './weapon_energy_common.js';

const TAU = Math.PI * 2;
const W = 0.029; // housing half-width
const BULK_Z = -0.29, SEC_Z0 = -0.352, SEC_Z1 = -0.482, TOR_Z = -0.506;

// Receiver + capacitor-bank housing (enamel), lower receiver (anodised), rail, vents, seams, plates.
function housing(g, M, E) {
  add(g, side([[BULK_Z, 0.034, 0.004], [0.12, 0.034, 0.01], [0.15, 0.012, 0.006], [0.15, -0.006], [0.004, -0.006],
    [-0.006, -0.044, 0.004], [BULK_Z, -0.044, 0.005]], W * 2, 0.003, 2), E.navy);
  add(g, side([[0.0, -0.0062], [0.142, -0.0062], [0.142, -0.03, 0.004], [0.12, -0.05, 0.006], [0.004, -0.05, 0.004]], W * 2, 0.002), M.anod);
  for (const sx of [-1, 1]) {
    seam(g, M, sx * (W + 0.0001), -0.025, 0.004, 0.0012, 0.038, 0.0011);
    seam(g, M, sx * (W + 0.0001), -0.008, -0.098, 0.0012, 0.072, 0.0011);
    finBlock(g, M.park, sx, W, -0.272, -0.112, -0.034, 0.021, 0.0125, hd() ? 24 : 12);
    for (const [y, z] of [[-0.037, -0.276], [0.025, -0.276], [-0.037, -0.108], [0.025, -0.108]]) capScrew(g, M, sx * (W + 0.003), y, z, 'x', sx, 0.0017);
    for (const [y, z] of [[0.027, -0.006], [0.027, -0.09], [-0.04, -0.09]]) capScrew(g, M, sx * W, y, z, 'x', sx, 0.002);
    add(g, cyl(0.0032, 0.0032, W * 2 + 0.002, 12, 'x'), M.park, 0, -0.026, 0.02);
    add(g, cyl(0.0032, 0.0032, W * 2 + 0.002, 12, 'x'), M.park, 0, -0.018, 0.128);
    repeat(6, (i) => add(g, box(0.0055, 0.0009, 0.0026), M.black, sx * 0.0195, 0.0342, -0.088 + i * 0.0125));
  }
  warningPlate(g, M, E, W, -0.026, -0.058);
  picatinny(g, M, M.anod, 0.034, 0.12, -0.095);
  capBank(g, M, E);
}

// Two film-capacitor cans lying on the housing top in strap clamps; copper terminals and bus strap at the
// front, where the feed drops into the bulkhead through a grommet.
function capBank(g, M, E) {
  const y = 0.0468, z0 = -0.272, z1 = -0.118, r = 0.0118;
  add(g, rb(0.05, 0.004, z1 - z0 + 0.016, 0.0015), M.park, 0, 0.0355, (z0 + z1) / 2);
  for (const sx of [-1, 1]) {
    const x = sx * 0.0128;
    add(g, lathe([[0, z0], [r - 0.0015, z0], [r, z0 + 0.0015], [r, z1 - 0.0015], [r - 0.0015, z1], [0, z1]], R(32)), M.stainless, x, y, 0);
    add(g, lathe([[r + 0.0003, z0 + 0.03], [r + 0.0003, z0 + 0.05]], R(32)), E.hazard, x, y, 0);
    add(g, lathe([[r + 0.0003, z1 - 0.03], [r + 0.0003, z1 - 0.024]], R(32)), M.black, x, y, 0);
    add(g, lathe([[0.004, z0 - 0.007], [0.0055, z0 - 0.006], [0.0055, z0 - 0.002], [0.0065, z0 - 0.0015], [0.0065, z0]], R(14)), E.ceramic, x, y, 0);
    add(g, cyl(0.0022, 0.0022, 0.012, 10, 'z'), M.copper, x, y, z0 - 0.009);
    if (hd()) add(g, cyl(0.0042, 0.0042, 0.003, 6, 'z'), M.stainless, x, y, z0 - 0.0085);
  }
  // strap clamps over both cans
  for (const z of hd() ? [z0 + 0.018, z1 - 0.012] : []) {
    add(g, side([[-0.005, -0.012], [0.005, -0.012], [0.005, 0.0], [-0.005, 0.0]], 0.0035, 0.0005), M.park, 0, y + 0.0132, z, 0, 0, 0);
    const strap = new THREE.Shape();
    strap.absarc(0, 0, r + 0.0018, 0, Math.PI, false);
    strap.absarc(0, 0, r + 0.0003, Math.PI, 0, true);
    for (const sx of [-1, 1]) add(g, side(strap, 0.008, 0.0004, 1), M.park, sx * 0.0128, y, z, 0, Math.PI / 2, 0);
    for (const sx of [-1, 1]) capScrew(g, M, sx * 0.0262, 0.0375, z, 'y', 1, 0.0016);
  }
  add(g, rb(0.034, 0.0022, 0.006, 0.0008), M.copper, 0, y, z0 - 0.012);
  add(g, cyl(0.0024, 0.0024, 0.006, 8, 'z'), M.copper, 0, y, z0 - 0.016);
  add(g, cableGeo([[0, y, z0 - 0.018], [0, y - 0.002, BULK_Z - 0.004], [0, 0.028, BULK_Z - 0.014], [0, 0.022, BULK_Z - 0.018]], 0.0035), M.rubber);
  add(g, lathe([[0.003, -0.004], [0.0065, -0.003], [0.0065, 0.003], [0.003, 0.004]], R(16)), M.rubber, 0, 0.022, BULK_Z - 0.018);
}

// Yellow high-voltage plate with black chevrons and four rivets on the right of the housing.
function warningPlate(g, M, E, x, y, z) {
  add(g, rbox(0.0012, 0.017, 0.042, 0.0005, 1), E.hazard, x + 0.0005, y, z);
  repeat(4, (i) => add(g, box(0.0004, 0.0022, 0.012), M.black, x + 0.0012, y, z - 0.015 + i * 0.01, 0.9, 0, 0));
  for (const [dy, dz] of [[-0.006, -0.018], [0.006, -0.018], [-0.006, 0.018], [0.006, 0.018]]) rivet(g, M, M.stainless, x + 0.0011, y + dy, z + dz, 'x', 1, 0.0011);
}

// Horizontal fore grip under the capacitor bank: rubber sleeve with ribs between anodised collars.
function foreGrip(g, M, E) {
  add(g, side([[-0.262, -0.043], [-0.14, -0.043], [-0.146, -0.056, 0.004], [-0.256, -0.056, 0.004]], 0.02, 0.002), E.navy);
  const y = -0.071, z0 = -0.268, z1 = -0.13;
  add(g, lathe([[0.012, z0], [0.0215, z0 + 0.001], [0.0225, z0 + 0.004], [0.0225, z0 + 0.012], [0.019, z0 + 0.014]], R(32)), M.anod, 0, y, 0);
  add(g, lathe([[0.012, z1 - 0.014], [0.0225, z1 - 0.012], [0.0225, z1 - 0.004], [0.0215, z1 - 0.001], [0.012, z1]], R(32)), M.anod, 0, y, 0);
  const sleeve = finish(lathe([[0.019, -0.055], [0.0205, -0.054], [0.0205, 0.054], [0.019, 0.055]], R(36)), FIN.ribs, 'z');
  add(g, sleeve, M.rubber, 0, y, -0.199);
  if (hd()) repeat(4, (i) => add(g, lathe([[0.0205, -0.003], [0.0218, -0.0015], [0.0218, 0.0015], [0.0205, 0.003]], R(36)), M.rubber, 0, y, -0.24 + i * 0.027));
}

// Front bulkhead flange with bolt circle, spark-gap electrode posts, and the primary coil.
function bulkhead(g, M, E) {
  add(g, lathe([[0.012, BULK_Z - 0.016], [0.043, BULK_Z - 0.016], [0.046, BULK_Z - 0.013], [0.046, BULK_Z - 0.004], [0.043, BULK_Z], [0.03, BULK_Z + 0.002]], R(48)), M.park);
  add(g, lathe([[0.008, BULK_Z - 0.03], [0.014, BULK_Z - 0.029], [0.015, BULK_Z - 0.016]], R(24)), M.park);
  if (hd()) repeat(8, (i) => { const a = (i / 8) * TAU + 0.2; capScrew(g, M, Math.cos(a) * 0.04, Math.sin(a) * 0.04, BULK_Z - 0.016, 'z', -1, 0.0019); });
  for (const sx of [-1, 1]) {
    // ceramic standoff with sheds, copper electrode arm reaching in to the rotor rim
    add(g, insulatorGeo(0.022, 0.0042, 0.0072, 3), E.ceramic, sx * 0.047, -0.004, BULK_Z - 0.016);
    add(g, cyl(0.0024, 0.0024, 0.014, 10, 'x'), M.copper, sx * 0.039, -0.004, BULK_Z - 0.04);
    add(g, sphere(0.0034, 10, 8), M.copper, sx * 0.032, -0.004, BULK_Z - 0.04);
  }
  add(g, helixGeo(0.041, 0.0034, -0.345, -0.373, 3.1, 12), M.copper);
  for (const [sx, z] of [[1, -0.346], [-1, -0.372]]) add(g, rb(0.006, 0.008, 0.005, 0.0012), M.copper, sx * 0.043, -0.006, z);
}

// Insulator stack along -z from its base (z 0) of length len: core rod with n sloped sheds.
export function insulatorGeo(len, core, shed, n) {
  const pts = [[0, 0], [core, 0]];
  const p = len / n;
  for (let i = 0; i < n; i++) {
    const z = -p * (i + 0.5), sr = i % 2 ? core + (shed - core) * 0.62 : shed;
    pts.push([core, z + p * 0.34], [sr, z + p * 0.12], [sr, z - p * 0.04], [core, z - p * 0.24]);
  }
  pts.push([core, -len], [0, -len]);
  return lathe(pts.reverse().map(([r, z]) => [r, z]), R(20));
}

// Secondary on its former, the three insulator stacks and the spider that holds the top load.
function coilAssembly(g, M, E) {
  add(g, lathe([[0.012, SEC_Z1 - 0.008], [0.03, SEC_Z1 - 0.007], [0.03, SEC_Z1 - 0.001], [0.0238, SEC_Z1], [0.0238, SEC_Z0], [0.03, SEC_Z0 + 0.001], [0.03, SEC_Z0 + 0.006], [0.012, SEC_Z0 + 0.007]], R(40)), M.park);
  if (hd()) add(g, helixGeo(0.0249, 0.00105, SEC_Z0 - 0.001, SEC_Z1 + 0.001, 52, 6), M.copper);
  else add(g, finish(lathe([[0.025, SEC_Z1], [0.025, SEC_Z0]], R(32)), FIN.ribs, 'z'), M.copper);
  const ins = insulatorGeo(0.17, 0.0058, 0.0104, hd() ? 17 : 3);
  for (const a of [Math.PI / 6, (5 * Math.PI) / 6, -Math.PI / 2]) {
    const x = Math.cos(a) * 0.05, y = Math.sin(a) * 0.05;
    add(g, ins, E.ceramic, x, y, BULK_Z - 0.018);
    add(g, lathe([[0.004, 0], [0.008, 0.001], [0.008, 0.01], [0.006, 0.012]], R(16)), M.park, x, y, BULK_Z - 0.03);
    add(g, lathe([[0.006, -0.012], [0.008, -0.01], [0.008, -0.001], [0.004, 0]], R(16)), M.park, x, y, BULK_Z - 0.188);
    // spider arm from the stack's end fitting to the former's front cap
    const arm = add(g, rb(0.008, 0.026, 0.006, 0.0015), M.park, Math.cos(a) * 0.039, Math.sin(a) * 0.039, BULK_Z - 0.196);
    arm.rotation.z = a - Math.PI / 2;
  }
  add(g, lathe([[0.01, BULK_Z - 0.199], [0.03, BULK_Z - 0.199], [0.033, BULK_Z - 0.196], [0.033, BULK_Z - 0.191], [0.01, BULK_Z - 0.19]], R(40)), M.park);
}

// Spun-aluminium toroid on its terminal post and the three breakout electrodes. Returns glow tips.
function topLoad(g, M) {
  const t = normalize(new THREE.TorusGeometry(0.034, 0.0125, R(20), R(56)), null, 0, false);
  add(g, t, M.stainless, 0, 0, TOR_Z);
  add(g, lathe([[0.006, TOR_Z - 0.006], [0.024, TOR_Z - 0.004], [0.026, TOR_Z], [0.024, TOR_Z + 0.004], [0.006, TOR_Z + 0.022]], R(32)), M.stainless);
  const tips = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + Math.PI / 2, c = Math.cos(a), s = Math.sin(a);
    const p0 = [c * 0.03, s * 0.03, TOR_Z - 0.01], p1 = [c * 0.024, s * 0.024, -0.596];
    const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], len = Math.hypot(...d);
    addAlong(g, lathe([[0.0045, 0], [0.0045, 0.004], [0.0032, 0.006], [0.0026, len]], R(12)), M.stainless, p0, d.map((v) => v / len));
    add(g, sphere(0.0062, R(14), R(10)), M.copper, p1[0], p1[1], p1[2]);
    tips.push([p1[0] * 0.85, p1[1] * 0.85, p1[2] - 0.004]);
  }
  return tips;
}

// HV feed: long cable from the receiver's right-side coupling along the housing to the primary's right
// terminal, short cable on the left from the bulkhead to the other terminal; boots, couplings, clips.
function cables(g, M) {
  const cr = 0.0042;
  const right = [[0.033, -0.04, -0.004], [0.036, -0.046, -0.06], [0.037, -0.05, -0.2], [0.05, -0.044, -0.32], [0.05, -0.024, -0.345], [0.045, -0.009, -0.348]];
  const left = [[-0.03, -0.036, BULK_Z - 0.018], [-0.038, -0.04, -0.33], [-0.047, -0.022, -0.366], [-0.045, -0.009, -0.371]];
  add(g, cableGeo(right, cr), M.rubber);
  add(g, cableGeo(left, cr), M.rubber);
  const [nut, boot] = connectorGeo(cr, 0.0068, 0.026);
  if (hd()) for (const [p, d] of [[[0.033, -0.04, 0.02], [0, 0, -1]], [[-0.03, -0.036, BULK_Z - 0.002], [0, 0, -1]]]) {
    addAlong(g, nut, M.stainless, p, d);
    addAlong(g, boot, M.rubber, [p[0], p[1], p[2] - 0.009], d);
  }
  add(g, rb(0.012, 0.012, 0.012, 0.002), M.park, 0.031, -0.04, 0.026);
  // P-clips holding the long run under the fin block
  for (const z of [-0.12, -0.23]) add(g, rb(0.004, 0.013, 0.008, 0.0015), M.park, 0.036, -0.044, z, 0.6, 0, 0);
}

// Rotary spark gap rotor (parts.spin): disc with eight tungsten electrode studs; origin on the bore axis.
function sparkRotor(M) {
  const spin = new THREE.Group();
  add(spin, lathe([[0.008, -0.003], [0.033, -0.0025], [0.0345, 0], [0.033, 0.0025], [0.008, 0.003]], R(48)), M.stainless);
  add(spin, lathe([[0.006, -0.007], [0.012, -0.006], [0.012, 0.006], [0.006, 0.007]], R(24)), M.stainless);
  repeat(8, (i) => {
    const a = (i / 8) * TAU;
    add(spin, cyl(0.0024, 0.0024, 0.011, 10, 'z'), M.stainless, Math.cos(a) * 0.029, Math.sin(a) * 0.029, 0);
    if (hd()) add(spin, box(0.004, 0.0012, 0.0062), M.stainless, Math.cos(a + 0.39) * 0.02, Math.sin(a + 0.39) * 0.02, 0, 0, 0, a + 0.39);
  });
  spin.position.set(0, 0, BULK_Z - 0.04);
  return compact(spin);
}

export function buildTesla(M) {
  const E = energyMats(M);
  const g = new THREE.Group();
  housing(g, M, E);
  foreGrip(g, M, E);
  bulkhead(g, M, E);
  coilAssembly(g, M, E);
  const tips = topLoad(g, M);
  cables(g, M);
  stockAndGrip(g, M, 0.06, -0.046, 0.15);
  triggerGroup(g, M, M.anod, 0.03, -0.048, 0.074);
  const sightY = redDot(g, M, 0.0425, 0.074, -0.05);
  const spin = sparkRotor(M);
  g.add(spin);
  compact(g);
  const glow = fuseGlow(g, [[sphere(0.0105, R(16), R(12)), 0, 0, TOR_Z - 0.03], [cyl(0.006, 0.006, 0.03, R(12), 'z'), 0, 0, TOR_Z - 0.014],
    ...tips.map((t) => [sphere(0.0036, 8, 6), t[0], t[1], t[2]]),
    ...[-1, 1].map((sx) => [sphere(0.0022, 8, 6), sx * 0.0335, -0.004, BULK_Z - 0.04]),
    ...[0, 1, 2].map((i) => [box(0.0035, 0.0012, 0.009), 0.0215, 0.0343, 0.034 + i * 0.013])], glowMat(0.6, 0.8, 1.0, 1));
  return {
    group: g, muzzle: new THREE.Vector3(0, 0, -0.61), sightY, parts: { glow, spin },
    grip: { r: 'pistol', l: 'fore' },
    hands: { r: [0, -0.062, 0.098, 0.17, -0.34, 0.42, 0, -0.95, 0.3, 1, 0, 0.3], l: [0, -0.071, -0.2, -0.32, -0.38, 0.04, 0, 0, 1, -0.25, -1, 0] },
    hip: [0.11, -0.115, -0.27], hipRot: [0, 0.03, 0], adsZ: -0.2, kick: 0.006,
    reloadPose: [-0.06, 0.03, -0.05, 0.4, 0.15], flashCol: [1.4, 1.9, 3.2],
  };
}
