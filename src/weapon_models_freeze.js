// FROSTBITE RAY: a cryo projector. Rear to front: polymer stock and grip, a white-enamel receiver with a
// faceted top, panel seams and a regulator manifold (pressure gauge, relief valve), the swappable LN2
// dewar below (parts.mag: vacuum-jacketed flask with rolled beads, bayonet collar, vent valve), an
// insulated handguard, a finned cooling jacket fed by a braided hose, the vortex chamber with its
// impeller (parts.spin) round the glowing core, and a nozzle with a vaned, perforated diffuser.
import * as THREE from 'three';
import { add, box, compact, cyl, finish, lathe, normalize, repeat, section, side, sphere } from './weapon_geo.js';
import { FIN, R, hd } from './weapon_kit.js';
import { picatinny, redDot, triggerGroup } from './weapon_parts.js';
import { addAlong, cableGeo, capScrew, connectorGeo, energyMats, gauge, mergeInto, rb, rivet, seam } from './weapon_energy_kit.js';
import { fuseGlow, glowMat, stockAndGrip } from './weapon_energy_common.js';

const TAU = Math.PI * 2;
const RW = 0.029, TOP = 0.04, JAK_Z0 = -0.255, JAK_Z1 = -0.34, NOZ_Z = -0.42, SPIN_Z = -0.38;

// Receiver: faceted white upper, anodised lower with the dewar socket, seams, screws, cryo plate.
function receiver(g, M, E) {
  const sec = [[-RW, -0.03], [RW, -0.03], [RW, 0.027, 0.004], [0.017, TOP, 0.004], [-0.017, TOP, 0.004], [-RW, 0.027, 0.004]];
  add(g, section(sec, -0.13, 0.1, 0.003, 2), E.white);
  add(g, side([[0.098, -0.03], [0.098, 0.034, 0.004], [0.112, 0.03, 0.008], [0.13, 0.012, 0.008], [0.13, -0.03]], RW * 2 - 0.004, 0.003), E.white);
  add(g, side([[-0.115, -0.0302], [0.128, -0.0302], [0.128, -0.04, 0.004], [0.1, -0.062, 0.006], [-0.02, -0.062, 0.004], [-0.03, -0.054], [-0.098, -0.054], [-0.108, -0.044, 0.004]], RW * 2, 0.002), M.anod);
  add(g, lathe([[0.022, -0.009], [0.0255, -0.008], [0.0255, 0.0], [0.022, 0.001]], R(32)), M.anod, 0, -0.054, -0.06, Math.PI / 2, 0, 0);
  // front bulkhead ring into the handguard
  add(g, lathe([[0.016, -0.142], [0.03, -0.141], [0.033, -0.137], [0.033, -0.13], [0.026, -0.128]], R(40)), M.stainless);
  for (const sx of [-1, 1]) {
    seam(g, M, sx * (RW + 0.0001), -0.004, -0.03, 0.0012, 0.052, 0.0011);
    seam(g, M, sx * (RW + 0.0001), 0.004, -0.08, 0.0012, 0.0011, 0.1);
    for (const [y, z] of [[0.012, -0.124], [-0.022, -0.124], [0.012, 0.09], [-0.022, 0.09]]) capScrew(g, M, sx * RW, y, z, 'x', sx, 0.002);
    add(g, cyl(0.0032, 0.0032, RW * 2 + 0.002, 12, 'x'), M.park, 0, -0.044, 0.03);
  }
  add(g, rb(0.0012, 0.016, 0.036, 0.0005), E.hazard, -RW - 0.0005, -0.012, -0.075);
  for (const dz of [-0.014, 0.014]) rivet(g, M, M.stainless, -RW - 0.0011, -0.012, -0.075 + dz, 'x', -1, 0.0011);
  picatinny(g, M, M.anod, TOP, 0.096, -0.1);
}

// Regulator manifold on the right: block, gauge tilted toward the shooter, relief valve with ring pull.
function manifold(g, M, E) {
  const x = 0.037;
  add(g, rb(0.016, 0.026, 0.056, 0.003), M.stainless, x, 0.008, -0.048);
  for (const z of [-0.07, -0.026]) capScrew(g, M, x + 0.008, 0.0, z, 'x', 1, 0.0018);
  const q = gauge(M, E, 0.0125);
  q.position.set(x, 0.026, -0.04);
  q.rotation.set(-0.75, 0, 0);
  mergeInto(g, q);
  add(g, cyl(0.006, 0.006, 0.008, 6, 'y'), M.stainless, x, 0.024, -0.068);
  add(g, cyl(0.0042, 0.0042, 0.012, R(14), 'y'), M.stainless, x, 0.034, -0.068);
  add(g, cyl(0.0052, 0.0048, 0.006, R(14), 'y'), E.hazard, x, 0.042, -0.068);
  if (hd()) {
    const ring = normalize(new THREE.TorusGeometry(0.0055, 0.0011, 6, 16), null, 0, false);
    add(g, ring, M.stainless, x, 0.0505, -0.068, 0, Math.PI / 2, 0);
  }
}

// Braided feed hose from the manifold to the jacket's rear flange, frosted where it gets cold, and the
// short frosted transfer elbow from the jacket front to the nozzle.
function feedLines(g, M, E) {
  const hose = [[0.037, 0.006, -0.086], [0.036, 0.014, -0.13], [0.032, 0.027, -0.19], [0.027, 0.031, -0.235], [0.024, 0.029, JAK_Z0 + 0.004]];
  add(g, finish(cableGeo(hose, 0.0042, 12), FIN.knurl, 'p'), M.stainless);
  const [nut, boot] = connectorGeo(0.0042, 0.0062, 0.016);
  addAlong(g, nut, M.stainless, [0.037, 0.006, -0.076], [0, 0, -1]);
  addAlong(g, boot, M.stainless, [0.024, 0.029, JAK_Z0 + 0.016], [0, 0, -1]);
  add(g, cableGeo([[0.027, 0.031, -0.232], [0.025, 0.0295, JAK_Z0 + 0.002]], 0.0058, 12), E.frost);
  const elbow = [[0.024, 0.024, JAK_Z1 - 0.004], [0.033, 0.033, SPIN_Z + 0.02], [0.034, 0.034, SPIN_Z - 0.02], [0.024, 0.024, NOZ_Z + 0.004]];
  add(g, cableGeo(elbow, 0.0055, 12), E.frost);
}

// Insulated handguard, finned cooling jacket, vortex chamber tie rods.
function barrel(g, M, E) {
  const sleeve = finish(lathe([[0.0225, -0.056], [0.024, -0.054], [0.024, 0.054], [0.0225, 0.056]], R(40)), FIN.ribs, 'z');
  add(g, sleeve, M.rubber, 0, 0, -0.197);
  if (hd()) repeat(4, (i) => add(g, lathe([[0.024, -0.003], [0.0254, -0.0015], [0.0254, 0.0015], [0.024, 0.003]], R(40)), M.rubber, 0, 0, -0.228 + i * 0.03));
  add(g, lathe([[0.016, JAK_Z0 + 0.003], [0.03, JAK_Z0 + 0.002], [0.032, JAK_Z0 + 0.006], [0.032, JAK_Z0 + 0.012], [0.026, JAK_Z0 + 0.014]], R(40)), M.stainless);
  // jacket: anodised core tube, aluminium fins, flanges with bolts
  add(g, lathe([[0.02, JAK_Z1], [0.02, JAK_Z0]], R(32)), M.park);
  // longitudinal fins (radial plates) between the flanges, with a clamp band round their middle
  const len = JAK_Z0 - JAK_Z1 - 0.008, fin = hd() ? rb(0.0014, 0.0255, len, 0.0006) : box(0.0014, 0.0255, len);
  const nf = hd() ? 18 : 12;
  repeat(nf, (i) => { const a = (i / nf) * TAU; add(g, fin, M.stainless, Math.cos(a) * 0.0328, Math.sin(a) * 0.0328, (JAK_Z0 + JAK_Z1) / 2, 0, 0, a - Math.PI / 2); });
  add(g, lathe([[0.0455, -0.004], [0.047, -0.003], [0.047, 0.003], [0.0455, 0.004]], R(48)), M.park, 0, 0, (JAK_Z0 + JAK_Z1) / 2);
  for (const z of [JAK_Z0, JAK_Z1]) {
    add(g, lathe([[0.014, z - 0.003], [0.046, z - 0.003], [0.0472, z - 0.002], [0.0472, z + 0.002], [0.046, z + 0.003], [0.014, z + 0.003]], R(48)), M.park);
    if (hd()) repeat(6, (i) => { const a = (i / 6) * TAU + 0.5; capScrew(g, M, Math.cos(a) * 0.042, Math.sin(a) * 0.042, z + (z === JAK_Z1 ? -0.003 : 0.003), 'z', z === JAK_Z1 ? -1 : 1, 0.0017); });
  }
  for (const a of [Math.PI / 2 + 0.6, Math.PI / 2 + 0.6 + TAU / 3, Math.PI / 2 + 0.6 - TAU / 3]) {
    add(g, cyl(0.0028, 0.0028, JAK_Z0 - NOZ_Z, R(12), 'z'), M.stainless, Math.cos(a) * 0.037, Math.sin(a) * 0.037, (JAK_Z0 + NOZ_Z) / 2 - 0.04);
  }
}

// Nozzle: rear flange, stepped stainless cone, bell with six vanes and a perforated diffuser, frost lip.
function nozzle(g, M, E) {
  const z = NOZ_Z;
  add(g, lathe([[0.012, z - 0.006], [0.04, z - 0.006], [0.042, z - 0.004], [0.042, z + 0.002], [0.04, z + 0.004], [0.012, z + 0.004]], R(48)), M.park);
  add(g, lathe([[0.012, z - 0.06], [0.03, z - 0.0602], [0.034, z - 0.072], [0.036, z - 0.075], [0.0352, z - 0.078], [0.0335, z - 0.074], [0.026, z - 0.056],
    [0.019, z - 0.036], [0.021, z - 0.03], [0.021, z - 0.022], [0.018, z - 0.018], [0.018, z - 0.008], [0.024, z - 0.006]], R(48)), M.stainless);
  add(g, cyl(0.031, 0.031, 0.0015, R(40), 'z'), M.park, 0, 0, z - 0.061);
  repeat(6, (i) => add(g, box(0.0016, 0.012, 0.012), M.stainless, 0, 0, z - 0.068, 0, 0, (i / 6) * TAU));
  if (hd()) {
    for (const [r, n] of [[0.0115, 8], [0.018, 12], [0.0245, 16]]) {
      repeat(n, (i) => { const a = (i / n) * TAU; add(g, cyl(0.0016, 0.0016, 0.0006, 8, 'z'), M.black, Math.cos(a) * r, Math.sin(a) * r, z - 0.0618); });
    }
    repeat(6, (i) => { const a = (i / 6) * TAU + 0.3; capScrew(g, M, Math.cos(a) * 0.035, Math.sin(a) * 0.035, z - 0.006, 'z', -1, 0.0017); });
  }
  // frost crust round the lip: lumpy ring
  const pts = [];
  for (let k = 0; k <= 7; k++) pts.push([0.0352 + 0.0009 * Math.sin(k * 2.3) + 0.0004, z - 0.0775 + k * 0.0026]);
  add(g, lathe(pts, R(40)), E.frost);
}

// Vortex impeller (parts.spin): hub ring, ten pitched blades, shroud ring. Origin on the bore axis.
function impeller(M) {
  const spin = new THREE.Group();
  add(spin, lathe([[0.0165, -0.007], [0.02, -0.006], [0.02, 0.006], [0.0165, 0.007]], R(40)), M.anod);
  add(spin, lathe([[0.0315, -0.006], [0.0345, -0.005], [0.0345, 0.005], [0.0315, 0.006]], R(48)), M.anod);
  repeat(10, (i) => {
    const a = (i / 10) * TAU;
    const b = add(spin, box(0.0016, 0.0125, 0.012), M.anod, Math.cos(a) * 0.026, Math.sin(a) * 0.026, 0);
    b.rotation.set(0, 0, a - Math.PI / 2);
    b.rotateY(0.55);
  });
  spin.position.set(0, 0, SPIN_Z);
  return compact(spin);
}

// LN2 dewar (parts.mag), origin at its socket: bayonet collar, frosted neck, vacuum-jacketed flask with
// rolled beads, a foam grip band, vent valve on the shoulder and a protective base ring.
function dewar(M, E) {
  const mag = new THREE.Group();
  const flip = Math.PI / 2, L = (pts, mat) => add(mag, lathe(pts, R(40)), mat, 0, 0, 0, flip, 0, 0);
  L([[0.012, 0], [0.0215, 0.001], [0.0215, 0.011], [0.016, 0.013]], M.anod);
  repeat(3, (i) => { const a = (i / 3) * TAU; add(mag, rb(0.006, 0.004, 0.006, 0.001), M.anod, Math.cos(a) * 0.022, -0.004, Math.sin(a) * 0.022); });
  const neck = [];
  for (let k = 0; k <= 6; k++) neck.push([0.0165 + 0.0012 * Math.abs(Math.sin(k * 1.9)), 0.012 + k * 0.0035]);
  L(neck, E.frost);
  L([[0.014, 0.033], [0.022, 0.036], [0.029, 0.042], [0.0315, 0.05], [0.0315, 0.058], [0.0328, 0.06], [0.0315, 0.062], [0.0315, 0.13], [0.0328, 0.132],
    [0.0315, 0.134], [0.0315, 0.142], [0.029, 0.151], [0.02, 0.157], [0.008, 0.16], [0, 0.1605]], M.stainless);
  L([[0.0318, 0.072], [0.0335, 0.0735], [0.0335, 0.1185], [0.0318, 0.12]], M.anod);
  if (hd()) repeat(6, (i) => L([[0.0335, 0.077 + i * 0.0075], [0.0342, 0.078 + i * 0.0075], [0.0342, 0.0805 + i * 0.0075], [0.0335, 0.0815 + i * 0.0075]], M.anod));
  L([[0.03, 0.142], [0.0328, 0.144], [0.0328, 0.152], [0.027, 0.157], [0.022, 0.158]], M.anod);
  // vent / relief valve on the shoulder: body, spring housing, cap
  const v = add(mag, cyl(0.0034, 0.0034, 0.014, R(12), 'y'), M.stainless, 0.02, -0.04, -0.012);
  v.rotation.set(-0.45, 0, -0.75);
  add(mag, cyl(0.0048, 0.0048, 0.006, 6, 'y'), M.anod, 0.0255, -0.0355, -0.0148, -0.45, 0, -0.75);
  add(mag, sphere(0.0016, 8, 6), M.stainless, 0.028, -0.0335, -0.016);
  mag.position.set(0, -0.063, -0.06);
  return compact(mag);
}

export function buildFreeze(M) {
  const E = energyMats(M);
  const g = new THREE.Group();
  receiver(g, M, E);
  manifold(g, M, E);
  feedLines(g, M, E);
  barrel(g, M, E);
  nozzle(g, M, E);
  stockAndGrip(g, M, 0.08, -0.058, 0.13);
  triggerGroup(g, M, M.anod, 0.05, -0.06, 0.074);
  const sightY = redDot(g, M, TOP + 0.0085, 0.08, 0.01);
  const spin = impeller(M);
  g.add(spin);
  const mag = dewar(M, E);
  g.add(mag);
  compact(g);
  const glow = fuseGlow(g, [[lathe([[0, -0.012], [0.008, -0.011], [0.0135, 0.0], [0.0135, 0.07], [0.011, 0.08], [0, 0.081]], R(24)), 0, 0, NOZ_Z - 0.01],
    [sphere(0.009, R(14), R(10)), 0, 0, NOZ_Z - 0.058], [box(0.0035, 0.0012, 0.016), 0.012, TOP + 0.0006, 0.07]], glowMat(0.3, 0.9, 1.0, 1.2));
  return {
    group: g, muzzle: new THREE.Vector3(0, 0, -0.5), sightY, parts: { glow, spin, mag },
    grip: { r: 'pistol', l: 'fore' },
    hands: { r: [0, -0.074, 0.118, 0.17, -0.34, 0.44, 0, -0.95, 0.3, 1, 0, 0.3], l: [0, 0.0, -0.19, -0.32, -0.34, 0.02, 0, 0, 1, -0.25, -1, 0] },
    follow: { l: { part: 'mag', pose: [-0.006, -0.06, 0.0, -0.24, -0.34, 0.12, 0, -1, 0.1, -1, 0, 0.15] } },
    hip: [0.11, -0.132, -0.21], hipRot: [0, 0.06, 0], adsZ: -0.24, kick: 0.012, magDrop: [0, -0.3, 0.04],
    reloadPose: [-0.07, 0.03, -0.06, 0.5, 0.15], flashCol: [1.0, 2.4, 3.2],
  };
}
