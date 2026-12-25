// TEMPEST MINIGUN: M134 pattern six-barrel rotary gun cut down to a hand-held. Spinning group (parts.spin,
// origin on the rotation axis, turns about z): six barrels with breech collars and crowned muzzles, bolted
// front and mid clamps, the phosphated rotor with its bolt tracks and spindle. Static: ribbed gun housing with
// bolted bearing flange, access cover, rear cover plate and clearing knob; drive motor with cooling ribs, end
// bell and power cable with strain reliefs; feeder / delinker with sprocket window; spent-case chute;
// pistol grip and trigger frame, front grip, carry handle and red dot. parts.mag: belt box with lid and
// latches, a segmented flexible feed chute and the linked 7.62 mm belt running up into the delinker.
import * as THREE from 'three';
import { add, box, compact, cyl, finish, lathe, rbox, section, side } from './weapon_geo.js';
import { FIN, R, hd } from './weapon_kit.js';
import { picatinny, pistolGrip, redDot, triggerGroup } from './weapon_parts.js';
import { capScrew, hazardMat, hose, hoseRun, ringXY, spaced, warnPlate } from './weapon_hardware.js';

const CLUSTER_R = 0.03;

function barrels(spin, M) {
  const prof = [[0.0042, -0.665], [0.0068, -0.665], [0.0078, -0.662], [0.0078, -0.24], [0.0086, -0.232], [0.0086, -0.2], [0.0095, -0.194], [0.0095, -0.142], [0.0108, -0.138], [0.0108, -0.122]];
  const barrel = lathe(prof, R(16)), bore = lathe([[0.0042, -0.6], [0.0042, -0.6655]], R(10)); // dark by baked AO
  for (const [x, y] of ringXY(6, CLUSTER_R)) {
    add(spin, barrel, M.park, x, y, 0);
    add(spin, bore, M.park, x, y, 0);
  }
}

// Clamp plate at z (thickness t): hub disc plus a boss around every barrel, bolts between barrels.
function clamp(spin, M, z, t, r) {
  add(spin, lathe([[0.009, z - t / 2], [r - 0.002, z - t / 2], [r, z - t / 2 + 0.002], [r, z + t / 2 - 0.002], [r - 0.002, z + t / 2], [0.009, z + t / 2]], R(36)), M.anod);
  const boss = lathe([[0.0079, z - t / 2 - 0.003], [0.0118, z - t / 2 - 0.002], [0.0122, z - t / 2], [0.0122, z + t / 2], [0.0118, z + t / 2 + 0.002], [0.0079, z + t / 2 + 0.003]], R(18));
  if (!hd()) return;
  for (const [x, y] of ringXY(6, CLUSTER_R)) add(spin, boss, M.anod, x, y, 0);
  for (const [x, y] of ringXY(6, CLUSTER_R * 0.95, 1 / 12)) {
    add(spin, cyl(0.0024, 0.0024, 0.002, R(12), 'z'), M.stainless, x, y, z - t / 2 - 0.001);
  }
}

function barrelCluster(M) {
  const spin = new THREE.Group();
  barrels(spin, M);
  clamp(spin, M, -0.6, 0.012, 0.024);
  clamp(spin, M, -0.38, 0.016, 0.026);
  add(spin, lathe([[0, -0.61], [0.0065, -0.608], [0.0065, -0.13], [0, -0.13]], R(14)), M.stainless);
  // rotor: drum with the six bolt tracks (black grooves) and a front flange
  add(spin, lathe([[0.008, -0.148], [0.043, -0.148], [0.046, -0.145], [0.046, -0.09], [0.0435, -0.088], [0.008, -0.088]], R(40)), M.park);
  add(spin, lathe([[0.0108, -0.152], [0.04, -0.152], [0.04, -0.148]], R(40)), M.anod);
  add(spin, lathe([[0.046, -0.1], [0.0468, -0.099], [0.0468, -0.093], [0.046, -0.092]], R(40)), M.stainless);
  for (const [x, y, a] of ringXY(6, 0.0455, 1 / 12)) add(spin, box(0.006, 0.003, 0.04), M.anod, x, y, -0.124, 0, 0, a + Math.PI / 2);
  return compact(spin);
}

// Gun housing: stepped casting with stiffening ribs, bolted front bearing flange, banded joints, access
// cover, rear cover plate and clearing knob.
function housing(g, M) {
  add(g, lathe([[0.03, -0.09], [0.049, -0.09], [0.0518, -0.087], [0.0518, -0.03], [0.0545, -0.027], [0.0545, 0.06], [0.0518, 0.063], [0.0518, 0.112], [0.0495, 0.118], [0.047, 0.124]], R(56)), M.anod);
  add(g, lathe([[0.0475, -0.1], [0.058, -0.098], [0.0596, -0.094], [0.0596, -0.082], [0.056, -0.078], [0.0518, -0.078]], R(56)), M.park);
  add(g, lathe([[0.047, 0.122], [0.0505, 0.124], [0.0505, 0.136], [0.046, 0.14], [0.02, 0.143], [0.0, 0.143]], R(48)), M.park);
  for (const z of [-0.03, 0.062]) add(g, lathe([[0.0545, z - 0.005], [0.0562, z - 0.004], [0.0562, z + 0.004], [0.0545, z + 0.005]], R(56)), M.park);
  // cam-path ribs along the centre section, lightening flutes front and rear
  const rib = rbox(0.007, 0.0035, 0.076, 0.0012), flute = box(0.009, 0.0012, 0.036);
  for (const [x, y, a] of ringXY(hd() ? 10 : 5, 0.0548, 0.05)) add(g, rib, M.anod, x, y, 0.016, 0, 0, a + Math.PI / 2);
  if (hd()) for (const [x, y, a] of ringXY(10, 0.0516, 0.05)) for (const z of [-0.057, 0.088]) add(g, flute, M.black, x, y, z, 0, 0, a + Math.PI / 2);
  for (const [x, y] of ringXY(12, 0.0556, 1 / 24)) capScrew(g, M, x, y, -0.0992, 'z', -1, 0.0021);
  // access cover on the left with screws, rear plate bolts, clearing knob
  add(g, side([[-0.02, 0.022, 0.004], [0.05, 0.022, 0.004], [0.05, -0.022, 0.004], [-0.02, -0.022, 0.004]], 0.006, 0.0015), M.park, -0.0535, 0, 0);
  add(g, lathe([[0.024, 0.142], [0.034, 0.1425], [0.035, 0.146], [0.033, 0.149], [0.024, 0.149]], R(40)), M.anod);
  for (const [x, y] of ringXY(6, 0.042, 1 / 12)) capScrew(g, M, x, y, 0.1405, 'z', 1, 0.0034);
  add(g, finish(cyl(0.0135, 0.0135, 0.014, R(32), 'z'), FIN.knurl, 'z'), M.park, 0, 0, 0.152);
  if (!hd()) return;
  for (const [z, y] of [[-0.016, 0.018], [0.046, 0.018], [-0.016, -0.018], [0.046, -0.018]]) capScrew(g, M, -0.0565, y, z, 'x', -1, 0.0018);
  add(g, rbox(0.006, 0.036, 0.006, 0.0015), M.anod, 0, 0, 0.161);
  add(g, box(0.022, 0.012, 0.0008), M.park, 0, -0.03, 0.1418);
}

// Drive motor upper left: painted can with ribs, end bell, gear case onto the housing, connector and the
// cable to the battery in the belt box.
function motor(g, M) {
  const x = -0.052, y = 0.032;
  add(g, lathe([[0, -0.078], [0.012, -0.077], [0.016, -0.072], [0.0175, -0.06], [0.0175, 0.05]], R(36)), M.odGreen, x, y, 0);
  add(g, lathe([[0.0175, 0.048], [0.0198, 0.052], [0.0198, 0.072], [0.016, 0.078], [0, 0.079]], R(36)), M.park, x, y, 0);
  for (const z of spaced(hd() ? 7 : 3, -0.052, 0.036)) add(g, lathe([[0.0175, z - 0.003], [0.0203, z - 0.0022], [0.0203, z + 0.0022], [0.0175, z + 0.003]], R(36)), M.odGreen, x, y, 0);
  add(g, side([[-0.06, 0.0], [0.06, 0.0], [0.05, -0.02, 0.004], [-0.05, -0.02, 0.004]], 0.012, 0.0015), M.anod, -0.044, y + 0.004, 0, 0, 0, -0.6);
  // gear case from the end bell down to the rear of the housing
  add(g, section([[-0.074, 0.05, 0.012], [-0.03, 0.058, 0.012], [-0.012, 0.03, 0.01], [-0.03, 0.004, 0.012], [-0.07, 0.012, 0.012]], 0.082, 0.1, 0.002), M.park);
  if (hd()) {
    for (const [dx, dy] of [[-0.067, 0.044], [-0.034, 0.05], [-0.022, 0.03], [-0.036, 0.011]]) capScrew(g, M, dx, dy, 0.1005, 'z', 1, 0.002);
    add(g, box(0.0006, 0.011, 0.026), M.park, x - 0.0176, y, 0.012);
  }
  add(g, cyl(0.0068, 0.0068, 0.012, R(20), 'z'), M.park, x, y, 0.106);
  hoseRun(g, M.polymer, M.anod, [[x, y, 0.112], [x - 0.008, y - 0.014, 0.132], [-0.074, -0.04, 0.118], [-0.052, -0.09, 0.074], [-0.036, -0.11, 0.05]], 0.0042, 24);
}

// Feeder / delinker on the right of the housing: cast body, sprocket drum with bolted end caps, hinged top
// cover with its latch, feed mouth for the chute, quick-release pin; spent-case chute under the left side.
function feeder(g, M) {
  const x = 0.064;
  add(g, side([[-0.047, 0.014, 0.005], [0.066, 0.014, 0.005], [0.07, -0.03, 0.008], [0.046, -0.054, 0.008], [-0.032, -0.054, 0.008], [-0.051, -0.03, 0.008]], 0.032, 0.0028), M.park, x, 0, 0);
  add(g, lathe([[0, -0.052], [0.0185, -0.052], [0.021, -0.049], [0.021, 0.026], [0.0185, 0.029], [0, 0.029]], R(30)), M.anod, x + 0.009, -0.016, 0);
  add(g, lathe([[0, -0.056], [0.0075, -0.056], [0.0085, -0.054], [0.0085, -0.052]], R(16)), M.park, x + 0.009, -0.016, 0);
  for (const [dx, dy] of ringXY(6, 0.015)) capScrew(g, M, x + 0.009 + dx, -0.016 + dy, -0.0525, 'z', -1, 0.0019);
  add(g, rbox(0.036, 0.0045, 0.116, 0.0016), M.anod, x, 0.0165, 0.01);
  add(g, cyl(0.003, 0.003, 0.118, R(12), 'z'), M.park, x - 0.018, 0.0175, 0.01);
  add(g, rbox(0.012, 0.007, 0.02, 0.002), M.park, x + 0.014, 0.0185, 0.03);
  add(g, rbox(0.03, 0.012, 0.094, 0.003), M.anod, x, -0.057, 0.038);
  warnPlate(g, M, x + 0.0166, -0.012, 0.049, 0.026, 0.016, 1);
  if (hd()) {
    add(g, cyl(0.0024, 0.0024, 0.044, 10, 'x'), M.park, x, -0.04, 0.056);
    add(g, lathe([[0.0052, -0.0008], [0.0068, 0], [0.0052, 0.0008]], 16), M.park, x + 0.024, -0.04, 0.056);
    for (const z of [-0.035, 0.058]) capScrew(g, M, x, 0.0188, z, 'y', 1, 0.002);
  }
  add(g, side([[-0.01, -0.036], [0.05, -0.036], [0.058, -0.059, 0.004], [0.0, -0.059, 0.004]], 0.028, 0.002), M.park, -0.034, 0, 0);
  add(g, rbox(0.02, 0.002, 0.04, 0.0008), M.black, -0.034, -0.0595, 0.03);
}

function gripsAndTop(g, M) {
  add(g, side([[0.04, -0.044], [0.17, -0.044], [0.165, -0.066, 0.004], [0.048, -0.066, 0.004]], 0.028, 0.002), M.anod);
  pistolGrip(g, M, M.polymer, 0.1, -0.064);
  triggerGroup(g, M, M.anod, 0.088, -0.066, 0.072);
  add(g, rbox(0.034, 0.016, 0.05, 0.003), M.anod, 0, -0.058, -0.062);
  const p = [[-0.088, -0.064], [-0.038, -0.064], [-0.04, -0.09, 0.01], [-0.044, -0.104, 0.008], [-0.04, -0.12, 0.008], [-0.042, -0.152, 0.008], [-0.086, -0.156, 0.01], [-0.09, -0.1, 0.01]];
  add(g, finish(side(p, 0.032, 0.006, hd() ? 3 : 1), FIN.stipple, 'p'), M.polymer);
  // carry handle on two posts, rail and red dot
  for (const z of [-0.09, -0.005]) add(g, side([[z - 0.01, 0.05], [z + 0.01, 0.05], [z + 0.007, 0.07, 0.003], [z - 0.007, 0.07, 0.003]], 0.016, 0.002), M.anod);
  add(g, cyl(0.0068, 0.0068, 0.124, R(16), 'z'), M.park, 0, 0.076, -0.0475);
  add(g, finish(lathe([[0.0075, -0.046], [0.0098, -0.043], [0.0098, 0.043], [0.0075, 0.046]], R(20)), FIN.ribs, 'z'), M.polymer, 0, 0.076, -0.0475);
  const railTop = picatinny(g, M, M.anod, 0.052, 0.15, 0.03);
  return redDot(g, M, railTop, 0.104, 0.095);
}

// 7.62x51 cartridge along z (bullet towards -z), base at z = 0.
function cartridge() {
  return {
    brass: lathe([[0, 0], [0.0059, 0], [0.006, 0.0012], [0.0051, 0.002], [0.0051, 0.0032], [0.006, 0.004], [0.0058, 0.039], [0.0045, 0.0435], [0.0044, 0.051], [0.0039, 0.0512]].map(([r, z]) => [r, -z]).reverse(), R(12)),
    bullet: lathe([[0.0039, -0.0512], [0.0039, -0.058], [0.0032, -0.064], [0.0015, -0.0695], [0, -0.0705]].reverse(), R(12)),
  };
}

// One link of the flexible feed chute around the belt at p (belt direction angle a in the xy plane).
function chuteFrame(mag, M, bar, plate, p, a) {
  const nx = -Math.sin(a), ny = Math.cos(a);
  for (const s of [-1, 1]) add(mag, bar, M.park, p.x + nx * s * 0.0105, p.y + ny * s * 0.0105, p.z, 0, 0, a);
  for (const s of [-1, 1]) add(mag, plate, M.park, p.x, p.y, p.z + s * 0.042, 0, 0, a);
}

// Belt box with lid, latches, segmented feed chute and the linked belt up to the delinker.
function beltBox(M) {
  const mag = new THREE.Group();
  add(mag, rbox(0.084, 0.104, 0.1, 0.006), M.odGreen, 0, -0.054, 0);
  add(mag, rbox(0.088, 0.01, 0.104, 0.003), M.odGreen, 0, -0.002, 0);
  for (const sx of [-1, 1]) add(mag, rbox(0.004, 0.022, 0.014, 0.0015), M.park, sx * 0.043, -0.016, 0.0);
  for (const y of [-0.03, -0.055, -0.08]) add(mag, rbox(0.0865, 0.004, 0.1025, 0.0015), M.odGreen, 0, y, 0);
  add(mag, box(0.0846, 0.012, 0.1006), hazardMat(M), 0, -0.0925, 0);
  add(mag, cyl(0.0028, 0.0028, 0.1, R(10), 'z'), M.park, -0.044, -0.004, 0);
  if (hd()) add(mag, hose([[0, -0.03, -0.051], [0, -0.03, -0.062], [0, -0.07, -0.062], [0, -0.07, -0.051]], 0.0022, 12, 8).geo, M.park);
  // belt path (box space): out of the feed mouth on the right wall, up into the delinker
  const path = new THREE.CatmullRomCurve3([[0.03, -0.024, 0.03], [0.05, -0.014, 0.03], [0.063, 0.006, 0.03], [0.067, 0.028, 0.03], [0.062, 0.046, 0.03]].map((p) => new THREE.Vector3(...p)));
  add(mag, rbox(0.012, 0.034, 0.092, 0.003), M.odGreen, 0.044, -0.026, 0.03);
  const c = cartridge(), n = hd() ? 10 : 5, bar = rbox(0.0045, 0.003, 0.084, 0.001), plate = rbox(0.0045, 0.024, 0.003, 0.001);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), p = path.getPointAt(t), d = path.getTangentAt(t), a = Math.atan2(d.y, d.x);
    add(mag, c.brass, M.brass, p.x, p.y, p.z + 0.035, 0, 0, a);
    add(mag, c.bullet, M.copper, p.x, p.y, p.z + 0.035, 0, 0, a);
    if (hd()) for (const dz of [-0.026, 0.004]) add(mag, box(0.0025, 0.0135, 0.008), M.park, p.x, p.y, p.z + 0.035 + dz - 0.0, 0, 0, a);
    if (i % 2 === 1 && t > 0.15) chuteFrame(mag, M, bar, plate, p, a);
  }
  mag.position.set(0, -0.066, 0.008);
  return compact(mag);
}

export function buildMinigun(M) {
  const g = new THREE.Group();
  housing(g, M);
  motor(g, M);
  feeder(g, M);
  const sightY = gripsAndTop(g, M);
  const spin = barrelCluster(M);
  g.add(spin);
  const mag = beltBox(M);
  g.add(mag);
  compact(g);
  return {
    group: g, muzzle: new THREE.Vector3(0, 0, -0.666), sightY, parts: { spin, mag },
    grip: { r: 'pistol', l: 'vgrip' },
    hands: { r: [0, -0.08, 0.138, 0.17, -0.36, 0.44, 0, -0.95, 0.3, 1, 0, 0.3], l: [0, -0.108, -0.064, -0.3, -0.36, 0.08, 0, -1, 0.1, -1, 0, 0.2] },
    // reloading: the left hand takes the belt box by its left side (pose in belt-box space)
    follow: { l: { part: 'mag', pose: [-0.026, -0.055, 0.0, -0.26, -0.24, 0.12, 0, -1, 0.1, -1, 0, 0.15] } },
    // hip: carried high and well forward so both hands show at the bottom of the view
    hip: [0.16, -0.11, -0.55], hipRot: [0, 0.2, 0], adsZ: -0.42, kick: 0.012, magDrop: [0, -0.3, 0.04],
    reloadPose: [-0.1, 0.09, 0.04, -0.35, 0.3], flashCol: [3.0, 2.1, 1.0],
  };
}
