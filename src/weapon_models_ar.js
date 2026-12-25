// KR-7 CARBINE: an AR-15 / M4 pattern carbine at real dimensions (14.5" barrel, A2 flash hider, 10"
// free-float M-LOK handguard, flat-top upper with a micro red dot, polymer stock and PMAG).
import * as THREE from 'three';
import { add, box, compact, cyl, finish, lathe, profile, rbox, section, side, repeat } from './weapon_geo.js';
import { FIN, R, hd } from './weapon_kit.js';
import { ventJacket, socketHead } from './weapon_trim.js';
import { picatinny, redDot, triggerGroup } from './weapon_parts.js';

// Octagonal free-float handguard (flats at 45 deg) with M-LOK slot rows, gas block & gas tube.
function handguard(g, M, z0, z1) {
  const d = M.anod, rad = 0.0235, rf = rad * Math.cos(Math.PI / 8);
  ventJacket(g, d, z0, z1, rad);
  // low-profile gas block & stainless/parkerised gas tube visible through the open M-LOK slots
  add(g, rbox(0.0185, 0.025, 0.024, 0.0022), M.park, 0, 0.0045, -0.352);
  add(g, cyl(0.0118, 0.0118, 0.026, R(16), 'z'), M.park, 0, 0, -0.352);
  add(g, cyl(0.0021, 0.0021, 0.232, R(10), 'z'), M.park, 0, 0.0132, -0.238);
  if (hd()) for (const z of [-0.346, -0.358]) add(g, cyl(0.0018, 0.0018, 0.012, 8, 'x'), M.park, 0, -0.0065, z);
  // QD sling socket and the handguard clamp screws
  add(g, lathe([[.0031,0],[.0055,0],[.0055,.0034],[.0049,.004],[.0031,.004]],16)
    .rotateY(-Math.PI/2), d, -rf, 0, z0-.02);
  for (const z of [z0 - 0.012, z0 - 0.024]) add(g, cyl(0.0022, 0.0022, 0.002, 8, 'y'), M.park, 0.008, -rf - 0.0005, z);
}

function upperReceiver(g, M) {
  const d = M.anod;
  add(g, side([[0.096, -0.012], [0.096, 0.017, 0.003], [0.092, 0.021], [-0.135, 0.021], [-0.135, 0.004, 0.004], [-0.128, -0.012]], 0.0255, 0.0024, 2), d);
  // forged upper shoulder bevel strip & barrel nut ring
  add(g, side([[0.094, 0.009], [0.092, 0.0205], [-0.134, 0.0205], [-0.134, 0.009]], 0.0272, 0.0022, 2), d);
  add(g, lathe([[0.0168, -0.142], [0.0176, -0.1405], [0.0176, -0.1315], [0.0168, -0.13]], R(40)), d);
  // ejection port (open dust cover), angled faceted brass deflector, forward assist
  add(g, box(0.0012, 0.015, 0.05), M.black, 0.0123, 0.002, 0.023);
  add(g, side([[0.0, 0], [0.05, 0], [0.05, 0.0012], [0.0, 0.0012]], 0.012, 0.0004), d, 0.0185, -0.0065, -0.002, 0, 0, -1.25);
  add(g, side([[0.044, -0.003], [0.062, -0.003, 0.0015], [0.066, 0.011, 0.002], [0.051, 0.011, 0.002]], 0.0072, 0.0014, 2), d, 0.015, 0, 0);
  const fa = cyl(0.0058, 0.0058, 0.026, 14, 'z');
  add(g, fa, d, 0.0158, 0.006, 0.072, 0.08, 0, 0);
  add(g, cyl(0.0062, 0.0062, 0.006, 14, 'z'), M.park, 0.0158, 0.0058, 0.087, 0.08, 0, 0);
  if (hd()) receiverDetail(g, M);
  // sculpted charging handle (T-stem, flared pull wings, curved left latch lever)
  add(g, side([[0.088, 0.0145], [0.111, 0.0145], [0.111, 0.0202, 0.0015], [0.088, 0.0202]], 0.0125, 0.0014, 1), d);
  add(g, section([[-0.023, 0.0142, 0.002], [0.023, 0.0142, 0.002], [0.020, 0.0208, 0.002], [-0.020, 0.0208, 0.002]], 0.106, 0.117, 0.0016, 2), d);
  add(g, side([[0.101, 0.015], [0.117, 0.015, 0.001], [0.119, 0.0205, 0.0015], [0.103, 0.0205, 0.0015]], 0.0065, 0.0011, 1), d, -0.018, 0, 0);
}

// Close-up details: receiver seam, open dust cover hanging under the port with its hinge rod, pin heads,
// the serrated forward-assist knob, magwell flare and the mag-release fence.
function receiverDetail(g, M) {
  const d = M.anod;
  for (const sx of [-1, 1]) add(g, box(0.0004, 0.0008, 0.226), M.black, sx * 0.01385, -0.0118, -0.016);
  add(g, side([[0.0, 0], [0.056, 0], [0.056, 0.0016], [0.0, 0.0016]], 0.0012, 0.0004), d, 0.0136, -0.0105, -0.005, -0.12, 0, 0);
  add(g, cyl(0.0011, 0.0011, 0.066, R(10), 'z'), M.park, 0.0132, -0.0095, 0.023);
  add(g, finish(cyl(0.0064, 0.0064, 0.007, R(28), 'z'), FIN.serrate, 'z'), M.park, 0.0158, 0.0058, 0.0905, 0.08, 0, 0);
  for (const [z, y] of [[-0.118, -0.006], [0.088, -0.006]]) for (const sx of [-1, 1]) add(g, lathe([[0, -0.001], [0.0046, -0.001], [0.0049, 0], [0.0046, 0.0012], [0, 0.0014]], R(24)), M.park, sx * 0.0145, y, z, 0, sx * Math.PI / 2, 0);
  add(g, side([[-0.12, -0.069], [-0.039, -0.069], [-0.037, -0.074, 0.002], [-0.122, -0.074, 0.002]], 0.031, 0.0014, 2), d);
  add(g, side([[-0.044, -0.024, 0.002], [-0.024, -0.024, 0.002], [-0.024, -0.036, 0.002], [-0.044, -0.036, 0.002]], 0.004, 0.0009), d, 0.0152, 0, 0);
}

function lowerReceiver(g, M) {
  const d = M.anod;
  add(g, side([
    [-0.128, -0.0115], [-0.128, -0.062, 0.002], [-0.134, -0.069, 0.002], [-0.04, -0.069, 0.002], [-0.039, -0.04, 0.004],
    [0.036, -0.036], [0.064, -0.036], [0.1, -0.026, 0.004], [0.106, -0.0115],
  ], 0.0275, 0.0018), d);
  // receiver extension tower, forged pin lugs, takedown pins, mag release, textured bolt catch, selector
  add(g, side([[0.092, -0.016], [0.112, -0.016, 0.004], [0.112, 0.017, 0.004], [0.096, 0.017]], 0.03, 0.002), d);
  for (const [z, y] of [[-0.118, -0.006], [0.088, -0.006]]) {
    add(g, rbox(0.0285, 0.009, 0.012, 0.002), d, 0, y, z);
    add(g, cyl(0.0038, 0.0038, 0.0305, 12, 'x'), M.park, 0, y, z);
  }
  if (hd()) for (let i = 0; i < 4; i++) add(g, rbox(0.024, 0.0022, 0.0035, 0.0008), d, 0, -0.032 - i * 0.007, -0.1285);
  add(g, cyl(0.0048, 0.0048, 0.004, 14, 'x'), M.park, 0.0155, -0.03, -0.034);
  add(g, finish(rbox(0.0035, 0.016, 0.0095, 0.0012), FIN.serrate, 'p'), d, -0.0155, -0.02, -0.036, 0.3, 0, 0);
  add(g, rbox(0.0034, 0.006, 0.02, 0.0015), d, -0.0155, -0.024, 0.046, -0.4, 0, 0);
  add(g, cyl(0.004, 0.004, 0.0035, 12, 'x'), M.park, -0.0152, -0.024, 0.046);
}

function pistolGrip(g, M) {
  add(g, side([
    [0.036, -0.033], [0.044, -0.06, 0.012], [0.066, -0.128, 0.008], [0.106, -0.128, 0.006], [0.1, -0.08, 0.02],
    [0.086, -0.034, 0.006], [0.098, -0.03, 0.004], [0.094, -0.022],
  ], 0.031, 0.0065, 3), M.polymer);
  g.children[g.children.length - 1].geometry = finish(g.children[g.children.length - 1].geometry, FIN.stipple, 'p');
  // finger-groove ridge and stipple panel edge
  add(g, rbox(0.032, 0.004, 0.006, 0.002), M.polymer, 0, -0.068, 0.051, 0, 0, 0);
}

function stock(g, M) {
  // receiver extension (buffer tube) with castle nut and end plate
  add(g, lathe([[0, 0.1], [0.0146, 0.1], [0.0146, 0.308], [0.0138, 0.311], [0.012, 0.312], [0, 0.312]], R(44)), M.anod);
  add(g, finish(lathe([[0.0162, 0.111], [0.0175, 0.1125], [0.0175, 0.1215], [0.0162, 0.123]], R(36)), FIN.serrate, 'z'), M.park);
  // MOE style carbine stock: sculpted cheek-weld saddle, sling slot, ribbed rubber butt pad, adjustment lever
  const cheek = profile([
    [0.17, 0.006, 0.006], [0.2, 0.021, 0.02], [0.312, 0.024, 0.006], [0.322, 0.024, 0.004], [0.322, -0.086, 0.004],
    [0.306, -0.088, 0.01], [0.235, -0.04, 0.02], [0.19, -0.022, 0.01], [0.17, -0.018, 0.006],
  ]);
  cheek.holes.push(profile([[.249,-.024,.0015],[.283,-.042,.002],[.285,-.034,.0015],[.252,-.017,.0015]]));
  add(g, side(cheek, .042, .007, hd() ? 4 : 2), M.polymer); // 7 mm rounded edges: a moulded stock, not a cut slab
  add(g, side([[0.198, 0.013, 0.003], [0.316, 0.015, 0.003], [0.318, 0.0235, 0.003], [0.204, 0.0215, 0.004]], 0.046, 0.004, 2), M.polymer);
  add(g, finish(side([[0.322, 0.023, 0.004], [0.334, 0.022, 0.003], [0.334, -0.085, 0.003], [0.322, -0.086, 0.004]], 0.043, 0.004), FIN.ribs, 'p'), M.rubber);
  for (const sx of [-1,1]) add(g,socketHead(.003,.001).rotateY(sx*Math.PI/2),M.park,sx*.021,-.057,.305);
  add(g, rbox(0.012, 0.008, 0.05, 0.003), M.polymer, 0, -0.022, 0.2);
}

function barrel(g, M) {
  // stepped M4 carbine contour: chamber collar -> gas journal -> forward step -> crush washer
  add(g, lathe([
    [0.0095, -0.455], [0.0095, -0.449], [0.0112, -0.448], [0.0112, -0.4455], [0.0094, -0.445],
    [0.0094, -0.370], [0.0102, -0.368], [0.0102, -0.338], [0.0092, -0.335], [0.0092, -0.255],
    [0.0104, -0.251], [0.0104, -0.145], [0.0124, -0.140], [0.0124, -0.110],
  ], R(36)), M.park);
  // A2 birdcage flash hider: wrench-flat rear collar, five slots on top half, crowned muzzle at -0.506
  add(g, lathe([
    [0.0042, -0.506], [0.0084, -0.506], [0.0106, -0.5035], [0.011, -0.499],
    [0.011, -0.466], [0.0101, -0.462], [0.0111, -0.460], [0.0111, -0.456], [0.0096, -0.455],
  ], R(40)), M.park);
  add(g, lathe([[0.0042, -0.53], [0.0042, -0.501]], 10), M.black);
  for (const a of [-Math.PI / 2, -Math.PI / 4, 0, Math.PI / 4, Math.PI / 2]) {
    add(g, box(0.0032, 0.0012, 0.024), M.black, Math.sin(a) * 0.0106, Math.cos(a) * 0.0106, -0.484, 0, 0, -a);
  }
}

function magazine(M) {
  const mag = new THREE.Group();
  // curved 30-round PMAG: front / rear walls follow a 0.26 m radius below the magwell
  const curve = (y) => (y < 0 ? 0.26 - Math.sqrt(0.26 * 0.26 - y * y) : 0);
  const pts = [];
  for (let y = 0.048; y >= -0.124; y -= 0.0215) pts.push([-0.0305 - curve(y), y]);
  pts.push([-0.0335 - curve(-0.126), -0.126, 0.004]);
  pts.push([0.026 - curve(-0.126), -0.126, 0.004]);
  for (let y = -0.124; y <= 0.048; y += 0.0215) pts.push([0.0305 - curve(y) * 0.86, y]);
  add(mag, side(pts, 0.0225, 0.0022, 2), M.fde);
  // floor plate with toe lip, curved grip ribs, dot-matrix panel
  add(mag, side([[-0.040 - curve(-0.13), -0.122, 0.003], [0.03 - curve(-0.13), -0.122, 0.003], [0.03 - curve(-0.13), -0.136, 0.004], [-0.041 - curve(-0.13), -0.136, 0.004]], 0.0265, 0.0022), M.fde);
  repeat(4, (i) => {
    const y = -0.07 - i * 0.012;
    const tilt = Math.atan(-y / Math.sqrt(0.26 * 0.26 - y * y));
    add(mag, rbox(0.0245, 0.0036, 0.056, 0.0012), M.fde, 0, y, -curve(y) * 0.93 - 0.002, tilt, 0, 0);
  });
  const panel = profile([[-.024,-.027],[-.022,-.013],[.022,-.014],[.024,-.042],[.017,-.055],[-.023,-.052]]);
  for (const z of [-.012,.004]) panel.holes.push(profile([[z,-.021],[z+.008,-.021],[z+.006,-.044],[z-.002,-.044]]));
  for (const sx of [-1,1]) add(mag,side(panel,.0018,.00035,1),M.fde,sx*.0119,0,0);
  // top round visible in the feed lips (case + copper bullet), the dot-matrix panel and floor-plate tab
  add(mag, cyl(0.0029, 0.0029, 0.024, R(16), 'z'), M.brass, 0, 0.05, -0.002);
  add(mag, lathe([[0, -0.03], [0.0012, -0.0285], [0.0028, -0.022], [0.0029, -0.0145]], R(16)), M.copper, 0, 0.05, 0.0);
  if (hd()) {
    add(mag, finish(rbox(0.0242, 0.016, 0.022, 0.0015), FIN.stipple, 'p'), M.fde, 0, -0.03, 0.006);
    add(mag, rbox(0.012, 0.004, 0.008, 0.0015), M.fde, 0, -0.139, -0.038);
  }
  mag.position.set(0, -0.069, -0.086);
  return compact(mag);
}

export function buildAR(M) {
  const g = new THREE.Group();
  upperReceiver(g, M);
  lowerReceiver(g, M);
  pistolGrip(g, M);
  stock(g, M);
  handguard(g, M, -0.138, -0.39);
  barrel(g, M);
  const railTop = picatinny(g, M, M.anod, 0.0205, 0.094, -0.134);
  picatinny(g, M, M.anod, 0.0205, -0.139, -0.389);
  triggerGroup(g, M, M.anod, 0.003, -0.036, 0.074);
  // folded flip-up back-up sights (clamp base + hinge knuckle + folded aperture arm, low below red-dot window)
  for (const [zB, len] of [[0.078, 0.024], [-0.372, 0.020]]) {
    add(g, rbox(0.021, 0.0045, len, 0.0012), M.anod, 0, railTop + 0.0022, zB);
    add(g, cyl(0.0028, 0.0028, 0.022, R(12), 'x'), M.park, 0, railTop + 0.0055, zB + len * 0.28);
    add(g, rbox(0.016, 0.004, len * 0.72, 0.0012), M.anod, 0, railTop + 0.0062, zB - len * 0.1);
  }
  const sightY = redDot(g, M, railTop, 0.062, -0.035);
  const carrier = new THREE.Group();
  add(carrier, box(0.002, 0.012, 0.046), M.park, 0.0117, 0.002, 0.023);
  for (const dz of [0.015, 0.019, 0.023]) add(carrier, rbox(0.0014, 0.0085, 0.0018, 0.0004), M.park, 0.0126, 0.002, dz);
  add(carrier, cyl(0.004, 0.004, 0.002, 10, 'x'), M.park, 0.0129, 0.002, 0.03);
  g.add(compact(carrier));
  const mag = magazine(M);
  mag.rotation.x = -0.1;
  g.add(mag);
  compact(g);
  return {
    group: g, muzzle: new THREE.Vector3(0, 0, -0.506), sightY, parts: { mag, carrier },
    grip: { r: 'pistol', l: 'fore' },
    hands: { r: [0, -0.05, 0.078, 0.17, -0.34, 0.36, 0, -0.95, 0.3, 1, 0, 0.3], l: [0, -0.002, -0.27, -0.32, -0.34, 0.0, 0, 0, 1, -0.25, -1, 0] },
    follow: { l: { part: 'mag', pose: [-0.003, -0.075, -0.012, -0.22, -0.32, 0.1, 0, -1, 0.1, -1, 0, 0.15] } },
    hip: [0.11, -0.118, -0.25], hipRot: [0, 0.03, 0], adsZ: -0.19, kick: 0.035, magDrop: [0, -0.3, 0.05], brass: 'rifle',
  };
}
