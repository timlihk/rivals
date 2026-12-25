// THUMPER 40: six-shot 40 mm revolver launcher (MGL pattern). Rifled barrel in a railed octagonal forend
// with a vertical grip; a front yoke and a rear recoil shield joined by the top strap and the axis pin;
// a spring-driven six-chamber drum below the bore (open chamber tubes between lobed end plates, a grenade
// seated in every mouth); receiver halves with a pistol grip; side-folding skeleton stock; reflex sight.
import * as THREE from 'three';
import { add, box, compact, cyl, finish, lathe, section, side, repeat } from './weapon_geo.js';
import { FIN, R, hd } from './weapon_kit.js';
import { picatinny, pistolGrip, redDot, triggerGroup } from './weapon_parts.js';
import { lobedOutline, polar, capsulePts } from './weapon_hw_math.js';
import { circlePts, rbx, screw, shapeOf, hexBolt } from './weapon_hw.js';
import { warnPlate } from './weapon_hardware.js';

const DRUM_Y = -0.052, DRUM_Z = -0.1; // drum axis: the top chamber lines up with the bore (y = 0)
const RC = 0.052, TUBE = 0.0255, MOUTH = 0.0205; // chamber circle, chamber tube outer / bore radius
const Z_YOKE = [-0.19, -0.172], Z_SHIELD = [-0.03, -0.012];

// Lobed drum end plate (z0..z1, local), open over every chamber mouth when open = true.
function drumPlate(z0, z1, open) {
  const holes = open ? polar(6, RC).map(([x, y]) => circlePts(x, y, MOUTH, hd() ? 20 : 10)) : [];
  return section(shapeOf(lobedOutline(6, RC, TUBE + 0.003, 0.042, R(72)), holes), z0, z1, 0.0012, 1);
}

// One loaded 40 mm round seen from the front: olive ogive, gold band, aluminium point fuze.
function round(d, M, x, y) {
  add(d, lathe([[0.0062, -0.0655], [0.009, -0.065], [0.0145, -0.0625], [0.0185, -0.059], [0.0198, -0.054], [0.0198, -0.04]], R(16)), M.odGreen, x, y, 0);
  if (hd()) add(d, lathe([[0.0199, -0.05], [0.0201, -0.049], [0.0201, -0.044], [0.0199, -0.043]], 20), M.brass, x, y, 0);
  add(d, lathe([[0, -0.0676], [0.0022, -0.0674], [0.0042, -0.0664], [0.005, -0.0652], [0.005, -0.064]], R(12)), M.stainless, x, y, 0);
}

// Six-chamber drum, origin on its axis (rotates about z).
function drum(M) {
  const d = new THREE.Group();
  add(d, drumPlate(-0.07, -0.058, true), M.park);
  add(d, drumPlate(0.058, 0.07, false), M.park);
  add(d, lathe([[0.0095, -0.06], [0.031, -0.06], [0.031, 0.06], [0.0095, 0.06]], R(28)), M.park);
  const tube = hd() ? lathe([[MOUTH, -0.0585], [TUBE, -0.0585], [TUBE, -0.052], [TUBE - 0.0008, -0.0505], [TUBE - 0.0008, 0.0505], [TUBE, 0.052], [TUBE, 0.0585], [MOUTH, 0.0585]], 32)
    : lathe([[TUBE, -0.0585], [TUBE, 0.0585]], R(32));
  const bore = lathe([[MOUTH, -0.07], [MOUTH, -0.035], [0, -0.035]], R(24));
  for (const [x, y] of polar(6, RC)) {
    add(d, tube, M.park, x, y, 0);
    add(d, bore, M.black, x, y, 0);
    round(d, M, x, y);
  }
  // front spring housing boss with its knurled winding ring, rear indexing ratchet
  add(d, lathe([[0.0095, -0.082], [0.014, -0.082], [0.0155, -0.08], [0.0155, -0.074], [0.0175, -0.0725], [0.0175, -0.07]], R(28)), M.park);
  if (hd()) {
    add(d, finish(lathe([[0.0176, -0.0715], [0.0186, -0.0712], [0.0186, -0.0702], [0.0176, -0.07]], 32), FIN.knurl, 'z'), M.park);
    for (const [x, y] of polar(6, 0.024, Math.PI / 6)) screw(d, M, x, y, -0.07, '-z', 0.0022);
    for (const [x, y] of polar(6, 0.0235, Math.PI / 6)) add(d, box(0.0016, 0.0012, 0.12), M.black, x, y, 0);
  }
  add(d, lathe([[0.0095, 0.07], [0.022, 0.07], [0.022, 0.076], [0.0095, 0.076]], 6), M.stainless);
  const band = lathe([[TUBE - 0.0006, 0.03], [TUBE + 0.0004, 0.031], [TUBE + 0.0004, 0.037], [TUBE - 0.0006, 0.038]], R(32));
  for (const [x, y] of polar(6, RC)) add(d, band, M.stainless, x, y, 0);
  d.position.set(0, DRUM_Y, DRUM_Z);
  return compact(d);
}

function glBarrel(g, M) {
  add(g, lathe([[MOUTH, -0.452], [0.0262, -0.452], [0.0276, -0.4505], [0.0276, -0.436], [0.0262, -0.434], [0.0262, -0.43],
    [0.0252, -0.428], [0.0252, -0.2], [0.0275, -0.198], [0.0275, -0.19], [0.031, -0.188], [0.031, -0.172]], R(40)), M.park);
  add(g, lathe([[MOUTH, -0.452], [MOUTH, -0.41], [0, -0.41]], R(28)), M.black);
  // octagonal forend: side rails at 3 / 9 o'clock, bottom rail, vent slots
  const oct = [];
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * Math.PI * 2; oct.push([Math.cos(a) * 0.037, Math.sin(a) * 0.037]); }
  add(g, section(shapeOf(oct, [circlePts(0, 0, 0.0262, R(24))]), -0.398, -0.206, 0.0025, 2), M.anod);
  for (const z of [-0.401, -0.203]) add(g, lathe([[0.0256, z - 0.004], [0.036, z - 0.004], [0.0365, z - 0.0035], [0.0365, z + 0.0035], [0.036, z + 0.004], [0.0256, z + 0.004]], 8, Math.PI / 8), M.anod);
  railStrip(g, M, 0.034, 0, Math.PI / 2, -0.39, -0.214);
  railStrip(g, M, -0.034, 0, -Math.PI / 2, -0.39, -0.214);
  railStrip(g, M, 0, -0.034, Math.PI, -0.32, -0.214);
  if (hd()) {
    for (const a of [Math.PI / 4, 3 * Math.PI / 4, -Math.PI / 4, -3 * Math.PI / 4]) {
      repeat(5, (i) => add(g, rbx(0.0012, 0.006, 0.022, 0.0005), M.black, Math.cos(a) * 0.0335, Math.sin(a) * 0.0335, -0.37 + i * 0.034, 0, 0, a));
    }
  }
  foregrip(g, M);
}

// Short Picatinny strip on the forend at (x, y), its top facing outward (rotation rz about the bore).
function railStrip(g, M, x, y, rz, z0, z1) {
  const s = new THREE.Group();
  add(s, hd() ? rbx(0.016, 0.004, z1 - z0, 0.001) : box(0.016, 0.004, z1 - z0), M.anod, 0, 0.002, (z0 + z1) / 2);
  const n = Math.floor((z1 - z0) / 0.01);
  const tooth = section([[-0.0106, 0], [0.0106, 0], [0.0106, 0.0018], [0.0084, 0.0036], [-0.0084, 0.0036], [-0.0106, 0.0018]], -0.0026, 0.0026, 0.0004);
  if (hd()) repeat(n, (i) => add(s, tooth, M.anod, 0, 0.004, z0 + 0.005 + i * 0.01));
  else add(s, box(0.0212, 0.0036, z1 - z0), M.anod, 0, 0.0058, (z0 + z1) / 2);
  s.position.set(x, y, 0);
  s.rotation.z = -rz;
  s.updateMatrixWorld(true);
  for (const c of [...s.children]) { c.applyMatrix4(s.matrix); g.add(c); }
}

// Vertical foregrip on the bottom rail: rail clamp with a cross bolt, ribbed tapered grip, end cap.
function foregrip(g, M) {
  add(g, side([[-0.282, -0.0355], [-0.226, -0.0355], [-0.23, -0.05, 0.004], [-0.278, -0.05, 0.004]], 0.03, 0.002), M.polymer);
  hexBolt(g, M, 0.015, -0.043, -0.238, 'x', 0.0035);
  const grip = lathe([[0, 0.012], [0.0155, 0.012], [0.0162, 0.02], [0.0158, 0.04], [0.0166, 0.06], [0.0172, 0.084], [0.0168, 0.094], [0.0145, 0.098], [0, 0.098]], R(32));
  finish(grip, FIN.ribs, 'z');
  add(g, grip, M.fde, 0, -0.04, -0.254, Math.PI / 2 - 0.1, 0, 0);
  add(g, lathe([[0, 0.096], [0.0172, 0.096], [0.0176, 0.1], [0.016, 0.104], [0, 0.105]], R(28)), M.rubber, 0, -0.04, -0.254, Math.PI / 2 - 0.1, 0, 0);
}

// Front yoke and rear recoil shield (plates round the barrel / drum), top strap, axis pin and its nut.
function glYokes(g, M) {
  add(g, section(shapeOf(capsulePts(0.039, 0.021, -DRUM_Y, R(14))), Z_YOKE[0], Z_YOKE[1], 0.002, 2), M.anod);
  add(g, section(shapeOf(capsulePts(0.026, 0.083, 0.068, R(18)).map(([x, y]) => [x, y + 0.016])), Z_SHIELD[0], Z_SHIELD[1], 0.002, 2), M.anod);
  // top strap with lightening slots, joining yoke and shield
  add(g, section([[-0.016, 0, 0.002], [0.016, 0, 0.002], [0.0145, 0.013, 0.003], [-0.0145, 0.013, 0.003]], -0.19, -0.012, 0.0012), M.anod, 0, 0.028, 0);
  for (const sx of [-1, 1]) repeat(3, (i) => add(g, box(0.002, 0.006, 0.034), M.black, sx * 0.0148, 0.034, -0.157 + i * 0.048));
  // axis pin, front take-down nut with knurl, hinge lug and pin under the yoke
  add(g, cyl(0.0085, 0.0085, 0.16, R(16), 'z'), M.stainless, 0, DRUM_Y, -0.1);
  add(g, lathe([[0, -0.204], [0.009, -0.204], [0.0125, -0.2], [0.0125, -0.19]], R(24)), M.park, 0, DRUM_Y, 0);
  if (hd()) add(g, finish(lathe([[0.0126, -0.2], [0.0132, -0.1995], [0.0132, -0.1925], [0.0126, -0.192]], 36), FIN.knurl, 'z'), M.park, 0, DRUM_Y, 0);
  add(g, side([[-0.192, -0.066], [-0.17, -0.066], [-0.17, -0.088, 0.008], [-0.192, -0.088, 0.008]], 0.026, 0.002), M.anod);
  add(g, cyl(0.0055, 0.0055, 0.032, R(14), 'x'), M.park, 0, -0.08, -0.181);
  if (hd()) for (const [x, y] of [[-0.024, 0.016], [0.024, 0.016], [-0.013, -0.03], [0.013, -0.03]]) screw(g, M, x, y, Z_YOKE[0], '-z', 0.0024);
}

// Receiver halves (seam, screws), cylinder release, safety, grip and trigger.
function glReceiver(g, M) {
  const prof = [[-0.012, 0.041, 0.004], [0.09, 0.041, 0.006], [0.106, 0.018], [0.106, -0.046, 0.006], [0.05, -0.058], [-0.012, -0.112, 0.012]];
  add(g, side(prof, 0.046, 0.0035, 2), M.anod);
  add(g, side([[0.004, 0.028], [0.084, 0.028], [0.094, 0.012], [0.094, -0.036], [0.004, -0.036]], 0.0484, 0.0012, 1), M.anod);
  add(g, box(0.05, 0.0012, 0.1), M.black, 0, 0.034, 0.045);
  if (hd()) for (const sx of [-1, 1]) for (const [y, z] of [[0.02, 0.012], [0.02, 0.082], [-0.028, 0.012], [-0.028, 0.082]]) screw(g, M, sx * 0.0242, y, z, sx > 0 ? 'x' : '-x', 0.0022);
  // cylinder release lever (left), ambidextrous safety lever
  add(g, side([[-0.004, -0.004], [0.026, -0.004, 0.003], [0.03, -0.014, 0.003], [-0.004, -0.016, 0.003]], 0.005, 0.001), M.park, -0.0265, 0, 0);
  for (const sx of [-1, 1]) {
    add(g, cyl(0.005, 0.005, 0.003, R(14), 'x'), M.park, sx * 0.0255, -0.012, 0.07);
    add(g, side([[0.07, -0.009], [0.088, -0.006, 0.002], [0.09, -0.012, 0.002], [0.07, -0.015]], 0.002, 0.0006), M.park, sx * 0.0272, 0, 0);
  }
  // trunnion block behind the recoil shield, data plate, loading warning plates, drum latch housing
  add(g, side([[-0.012, 0.046, 0.003], [0.02, 0.046, 0.003], [0.024, 0.03], [0.024, -0.03], [0.012, -0.05, 0.004], [-0.012, -0.05, 0.004]], 0.056, 0.0025), M.park);
  for (const sx of [-1, 1]) warnPlate(g, M, sx * 0.0248, 0.014, 0.058, 0.03, 0.012, sx);
  add(g, box(0.0006, 0.008, 0.026), M.stainless, 0.0246, -0.012, 0.05);
  if (hd()) {
    for (const sx of [-1, 1]) for (const y of [0.034, -0.036]) screw(g, M, sx * 0.0282, y, 0.006, sx > 0 ? 'x' : '-x', 0.0026);
    add(g, side([[0.03, -0.044], [0.07, -0.05], [0.07, -0.054], [0.03, -0.05]], 0.05, 0.001), M.park);
  }
  pistolGrip(g, M, M.fde, 0.046, -0.056);
  triggerGroup(g, M, M.anod, 0.036, -0.058, 0.072);
}

// Side-folding skeleton stock: hinge block and knuckle, upper tube with cheek riser, lower strut, butt.
function glStock(g, M) {
  add(g, side([[0.104, 0.03, 0.004], [0.13, 0.03, 0.004], [0.13, -0.05, 0.004], [0.104, -0.05, 0.004]], 0.04, 0.003), M.anod);
  add(g, cyl(0.009, 0.009, 0.082, R(18), 'y'), M.park, 0.02, -0.01, 0.13);
  for (const y of [0.026, -0.046]) add(g, cyl(0.0035, 0.0035, 0.004, R(10), 'y'), M.stainless, 0.02, y + Math.sign(y) * 0.006, 0.13);
  add(g, lathe([[0.0115, 0.13], [0.0125, 0.132], [0.0125, 0.3], [0.0115, 0.302]], R(24)), M.anod, 0, 0.004, 0);
  add(g, lathe([[0.008, 0.13], [0.009, 0.132], [0.009, 0.3], [0.008, 0.302]], R(18)), M.anod, 0, -0.058, 0, -0.17, 0, 0);
  add(g, side([[0.17, 0.016, 0.006], [0.27, 0.022, 0.01], [0.27, 0.003, 0.004], [0.17, 0.003, 0.004]], 0.03, 0.006, 3), M.fde);
  add(g, side([[0.29, 0.032, 0.008], [0.334, 0.032, 0.004], [0.334, -0.104, 0.004], [0.318, -0.106, 0.01], [0.29, -0.07, 0.008]], 0.044, 0.005, 3), M.fde);
  add(g, side([[0.333, 0.03, 0.004], [0.347, 0.03, 0.004], [0.347, -0.104, 0.004], [0.333, -0.104, 0.004]], 0.046, 0.003), M.rubber);
  if (hd()) {
    repeat(9, (i) => add(g, box(0.0465, 0.0018, 0.004), M.black, 0, 0.022 - i * 0.0145, 0.3455));
    screw(g, M, 0.0222, -0.035, 0.314, 'x', 0.0026);
    add(g, cyl(0.0042, 0.0042, 0.05, R(12), 'x'), M.park, 0, -0.03, 0.312);
  }
}

export function buildGrenadeLauncher(M) {
  const g = new THREE.Group();
  glBarrel(g, M);
  glYokes(g, M);
  glReceiver(g, M);
  glStock(g, M);
  const railTop = picatinny(g, M, M.anod, 0.041, -0.004, -0.17);
  const sightY = redDot(g, M, railTop, 0.08, -0.09);
  const dr = drum(M);
  g.add(dr);
  compact(g);
  return {
    group: g, muzzle: new THREE.Vector3(0, 0, -0.453), sightY, parts: { drum: dr },
    grip: { r: 'pistol', l: 'vgrip' },
    hands: { r: [0, -0.072, 0.084, 0.17, -0.34, 0.4, 0, -0.95, 0.3, 1, 0, 0.3], l: [0, -0.095, -0.2495, -0.3, -0.34, -0.02, 0, -0.995, 0.1, -1, 0, 0.2] },
    hip: [0.13, -0.137, -0.23], hipRot: [0, 0.06, 0], adsZ: -0.15, kick: 0.07,
    reloadPose: [-0.06, 0.03, -0.06, 0.6, 0.15], flashCol: [3.0, 2.0, 1.0],
  };
}
