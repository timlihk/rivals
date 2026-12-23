// BREACHER 12: pump-action 12 gauge (870 pattern). Receiver built from its real parts: two side walls
// (ejection port cut through the right wall, the bolt visible inside), rounded top, front plate, open
// loading port with the shell carrier, trigger plate held by cross pins; matte barrel with a ramped,
// protected front blade, magazine tube with a ribbed cap and a clamp ring; ribbed walnut pump on twin
// action bars that also carries the bolt; lofted walnut stock with checkering, recoil pad on a spacer;
// protected ghost-ring rear sight.
import * as THREE from 'three';
import { add, box, compact, cyl, finish, lathe, profile, section, side } from './weapon_geo.js';
import { FIN, hd } from './weapon_kit.js';
import { triggerGroup } from './weapon_parts.js';
import { RS, capScrew, crossPin, orient, rbx, ribbed, slingLoop } from './weapon_long_parts.js';
import { finishWhere, loft } from './weapon_loft.js';

const W = 0.0155, WALL = 0.0035, TOP = 0.016;
const PUMP_Z = -0.29, TUBE_Y = -0.026;

function receiver(g, M) {
  const b = M.blued;
  const wall = [[-0.106, -0.046, 0.002], [-0.106, TOP], [0.124, TOP - 0.003, 0.004], [0.124, -0.026, 0.004], [0.108, -0.046, 0.003]];
  add(g, side(wall, WALL, 0.0018, 2), b, -(W - WALL / 2), 0, 0);
  const right = profile(wall);
  right.holes.push(profile([[-0.032, -0.0045, 0.002], [0.036, -0.0045, 0.002], [0.036, 0.0125, 0.002], [-0.032, 0.0125, 0.002]]));
  add(g, side(right, WALL, 0.0018, 2), b, W - WALL / 2, 0, 0);
  // machined flank bevel rails & anti-glare serrated top rib break up flat receiver walls
  add(g, side([[-0.102, 0.0135], [0.118, 0.013], [0.118, 0.017], [-0.102, 0.017]], 2 * W + 0.0012, 0.0012, 2), b);
  add(g, side([[-0.102, -0.044, 0.001], [0.106, -0.044, 0.001], [0.112, -0.022, 0.002], [-0.102, -0.022]], 2 * W + 0.001, 0.0012, 2), b);
  add(g, section([[-W, TOP - 0.001], [W, TOP - 0.001], [W, 0.026, 0.0095], [-W, 0.026, 0.0095]], -0.106, 0.124, 0.002, 2), b);
  add(g, finish(rbx(0.0135, 0.0018, 0.168, 0.0007), FIN.serrate, 'p'), b, 0, 0.0262, -0.016);
  add(g, side([[-0.106, -0.042], [-0.1, -0.042], [-0.1, TOP], [-0.106, TOP]], 2 * W - 0.001, 0.0012, 1), b);
  // dark interior behind the bolt, shell carrier in the loading port
  add(g, box(0.001, 0.058, 0.226), M.black, -0.002, -0.014, 0.008);
  add(g, box(0.024, 0.001, 0.226), M.black, 0, -0.012, 0.008);
  add(g, side([[-0.098, -0.041], [-0.02, -0.041], [-0.014, -0.036, 0.003], [-0.096, -0.037]], 0.02, 0.0006), M.park);
  // trigger plate with its cross pins, guard, knurled cross-bolt safety, action release
  add(g, side([[-0.012, -0.04], [0.11, -0.04], [0.104, -0.054, 0.004], [-0.008, -0.054, 0.004]], 2 * (W - WALL) + 0.0004, 0.0014, 2), b);
  triggerGroup(g, M, b, 0.048, -0.05, 0.08);
  for (const z of [0.0, 0.092]) crossPin(g, M.park, -0.036, z, W, 0.0021);
  add(g, finish(lathe([[0.0036, -0.0175], [0.0036, 0.0175]], RS(16)), FIN.knurl, 'z').rotateY(Math.PI / 2), M.park, 0, -0.046, 0.097);
  add(g, side([[0.022, -0.05], [0.038, -0.05], [0.036, -0.056, 0.002], [0.024, -0.057, 0.002]], 0.004, 0.0008), b, -0.0105, 0, 0);
  if (hd()) for (const z of [-0.07, 0.07]) capScrew(g, M, b, '-x', -W - 0.0007, -0.016, z, 0.0018);
}

// Barrel assembly (static sub-group): stepped heavy barrel with crown, ramped front blade with wings,
// magazine tube with collar, deeply ribbed cap with sling loop, contoured clamp ring with its screw.
function barrel(M) {
  const g = new THREE.Group(), m = M.anod, seg = RS(48);
  add(g, lathe([
    [0.0092, -0.573], [0.0108, -0.573], [0.0114, -0.5715], [0.0116, -0.525], [0.0109, -0.522],
    [0.0112, -0.3], [0.0124, -0.142], [0.0138, -0.136], [0.0138, -0.106],
  ], seg), m);
  add(g, lathe([[0.0092, -0.5], [0.0092, -0.573]], RS(16)), M.black);
  add(g, lathe([[0, -0.5], [0.0092, -0.5]], RS(16)), M.black);
  add(g, side([[-0.566, 0.0104], [-0.522, 0.0104], [-0.531, 0.016, 0.004], [-0.556, 0.0184, 0.002], [-0.566, 0.0162]], 0.0095, 0.0012), m);
  add(g, side([[-0.556, 0.017], [-0.548, 0.017], [-0.549, 0.0365, 0.001], [-0.555, 0.0365, 0.001]], 0.0032, 0.0006), m);
  add(g, box(0.0034, 0.003, 0.0012), M.post, 0, 0.0345, -0.5562);
  for (const sx of [-1, 1]) add(g, side([[-0.563, 0.0155], [-0.538, 0.0155], [-0.545, 0.0372, 0.003], [-0.557, 0.0372, 0.002]], 0.0022, 0.0008), m, sx * 0.0063, 0, 0);
  // magazine tube, receiver collar, deeply ribbed cap, figure-8 clamp ring
  add(g, lathe([[0.0118, -0.492], [0.0118, -0.114], [0.0132, -0.113], [0.0132, -0.106]], seg), m, 0, TUBE_Y, 0);
  add(g, hd() ? ribbed(0.0132, 0.0009, 28, 0.02, 0.0005) : lathe([[0.013, 0], [0.013, 0.02]], seg), m, 0, TUBE_Y, -0.513);
  add(g, lathe([[0.004, -0.5185], [0.0105, -0.518], [0.0128, -0.5155], [0.0128, -0.513]], seg), m, 0, TUBE_Y, 0);
  add(g, lathe([[0.0128, -0.493], [0.0124, -0.4915], [0.0118, -0.4912]], seg), m, 0, TUBE_Y, 0);
  slingLoop(g, m, 0, TUBE_Y - 0.0205, -0.507);
  add(g, section([[-0.0143, -0.0405, 0.012], [0.0143, -0.0405, 0.012], [0.0143, 0.0128, 0.0115], [-0.0143, 0.0128, 0.0115]], -0.501, -0.481, 0.0018, 2), m);
  if (hd()) capScrew(g, M, m, 'x', 0.0145, -0.013, -0.491, 0.0026);
  return compact(g);
}

// Protected ghost-ring rear sight on the receiver top at z, aperture centre at height y.
function ghostRing(g, M, y, z) {
  const b = M.blued;
  add(g, side([[z - 0.022, 0.0252], [z + 0.022, 0.0252], [z + 0.015, y - 0.0048, 0.003], [z - 0.01, y - 0.0048, 0.003]], 0.02, 0.0016, 2), b);
  for (const sx of [-1, 1]) add(g, side([[z - 0.007, y - 0.006], [z + 0.0085, y - 0.006], [z + 0.006, y + 0.0085, 0.0025], [z - 0.0045, y + 0.0085, 0.0025]], 0.0028, 0.0008, 2), b, sx * 0.0094, 0, 0);
  const ring = new THREE.Shape();
  ring.absarc(0, 0, 0.006, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, 0.0034, 0, Math.PI * 2, true);
  ring.holes.push(hole);
  add(g, section(ring, z - 0.0016, z + 0.0016, 0.0006), b, 0, y, 0);
  add(g, finish(cyl(0.0032, 0.0032, 0.004, RS(14), 'x'), FIN.knurl, 'x'), b, 0.0112, y - 0.002, z + 0.002);
  if (!hd()) return;
  capScrew(g, M, b, 'x', 0.0115, y - 0.0085, z + 0.006, 0.0018);
  for (const dz of [-0.013, 0.015]) capScrew(g, M, b, 'y', 0, 0.0282, z + dz, 0.0019);
}

const STOCK = [
  [0.1225, 0.0215, -0.044, 0.0152, 2.8, 2.6], [0.136, 0.0195, -0.049, 0.0158, 2.8, 2.6], [0.162, 0.0125, -0.064, 0.0165, 2.6, 2.4],
  [0.19, 0.0065, -0.077, 0.017, 2.6, 2.3], [0.215, 0.0015, -0.0835, 0.0175, 2.6, 2.3], [0.24, -0.0025, -0.0845, 0.018, 2.7, 2.5],
  [0.27, -0.0055, -0.0885, 0.0186, 2.8, 2.7], [0.35, -0.0095, -0.106, 0.0196, 3, 3], [0.44, -0.0138, -0.1268, 0.0205, 3.2, 3.2],
  [0.465, -0.0145, -0.1332, 0.0207, 3.2, 3.2], [0.471, -0.0151, -0.1338, 0.0203, 3.2, 3.2], [0.477, -0.0158, -0.1332, 0.0193, 3.2, 3.2],
].map(([z, top, bot, w, n, nb]) => ({ z, top, bot, w, n, nb }));

function stock(g, M) {
  const geo = loft(STOCK, RS(44), hd() ? 0.005 : 0.03);
  finishWhere(geo, FIN.checker, (x, y, z) => Math.abs(x) > 0.008 && z > 0.142 && z < 0.212 && y < -0.004 - (z - 0.142) * 0.2 && y > -0.066 - (z - 0.142) * 0.2);
  add(g, geo, M.wood);
  const end = STOCK[STOCK.length - 1];
  const at = (z, k = 1) => ({ ...end, z, w: end.w * k, top: end.top - (1 - k) * 0.02, bot: end.bot + (1 - k) * 0.02 });
  add(g, loft([at(0.4768), at(0.4802)], RS(44), 0.01), M.black);
  add(g, finish(loft([at(0.48), at(0.497, 1.01), at(0.5015, 0.95), at(0.503, 0.86)], RS(44), 0.01), FIN.ribs, 'p'), M.rubber);
  add(g, lathe([[0.0042, 0], [0.0036, 0.0065]], RS(14)).rotateX(Math.PI / 2), M.anod, 0, -0.1135, 0.41);
  slingLoop(g, M.anod, 0, -0.1245, 0.41);
}

// Pump (parts.pump): deeply ribbed walnut forend with steel end collars, twin action bars, and breech bolt.
function pump(M) {
  const p = new THREE.Group(), prof = [[0.0122, -0.097], [0.0178, -0.0965], [0.0215, -0.093], [0.023, -0.086]];
  const n = 9, gs = hd() ? 5 : 2;
  for (let i = 0; i < n; i++) {
    const z = -0.075 + i * 0.0172;
    prof.push([0.0235, z - 0.0055]);
    for (let k = 1; k < gs; k++) { const t = k / gs; prof.push([0.0235 - 0.0028 * Math.sin(Math.PI * t), z - 0.0035 + 0.007 * t]); }
    prof.push([0.0235, z + 0.0055]);
  }
  prof.push([0.0242, 0.084], [0.0252, 0.09], [0.0246, 0.095], [0.0195, 0.0975], [0.0122, 0.0975]);
  add(p, lathe(prof, RS(44)).scale(0.95, 1, 1), M.wood);
  add(p, lathe([[0.0122, -0.0985], [0.0168, -0.0985], [0.0172, -0.0955], [0.0122, -0.0955]], RS(28)).scale(0.95, 1, 1), M.blued);
  add(p, lathe([[0.0122, 0.0955], [0.0185, 0.0955], [0.018, 0.0985], [0.0122, 0.0985]], RS(28)).scale(0.95, 1, 1), M.blued);
  for (const sx of [-1, 1]) add(p, rbx(0.0016, 0.0052, 0.25, 0.0005), M.park, sx * 0.0128, 0.004, 0.2);
  add(p, rbx(0.019, 0.0145, 0.074, 0.0022), M.blued, 0.0015, 0.0045 - TUBE_Y, -PUMP_Z);
  add(p, rbx(0.0022, 0.006, 0.024, 0.0006), M.park, 0.0108, 0.0055 - TUBE_Y, -PUMP_Z + 0.006);
  if (hd()) add(p, box(0.0012, 0.004, 0.012), M.park, 0.0112, 0.007 - TUBE_Y, -PUMP_Z - 0.028);
  p.position.set(0, TUBE_Y, PUMP_Z);
  return compact(p);
}

export function buildShotgun(M) {
  const g = new THREE.Group();
  receiver(g, M);
  stock(g, M);
  const sightY = 0.0345;
  ghostRing(g, M, sightY, 0.09);
  const bar = barrel(M);
  g.add(bar);
  const pu = pump(M);
  g.add(pu);
  compact(g);
  return {
    group: g, muzzle: new THREE.Vector3(0, 0, -0.574), sightY, parts: { pump: pu, barrel: bar }, port: new THREE.Vector3(0.016, 0.004, 0.002),
    grip: { r: 'pistol', l: 'fore' },
    hands: { r: [0.004, -0.056, 0.155, 0.22, -0.5, 0.32, 0, -0.95, 0.3, 1, 0, 0.3], l: [0, TUBE_Y, PUMP_Z, -0.32, -0.34, -0.02, 0, 0, 1, -0.25, -1, 0] },
    hip: [0.11, -0.112, -0.26], hipRot: [0, 0.03, 0], adsZ: -0.34, kick: 0.07, pumpTravel: 0.085,
  };
}
