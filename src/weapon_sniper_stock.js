// LONGBOW .338 furniture: lofted walnut sporter stock (beavertail forend, pistol grip, raised comb),
// checkered grip and forend panels, recoil pad on a black spacer, sling studs, bottom metal with the
// trigger guard and magazine release, and the detachable box magazine (parts.mag).
import * as THREE from 'three';
import { add, compact, cyl, finish, lathe, side } from './weapon_geo.js';
import { FIN, hd } from './weapon_kit.js';
import { triggerGroup } from './weapon_parts.js';
import { RS, capScrew, rbx, slingLoop } from './weapon_long_parts.js';
import { finishWhere, loft } from './weapon_loft.js';

// [z, top, bottom, half width, exponent (top), exponent (bottom)]
const STOCK = [
  [-0.442, -0.004, -0.03, 0.011, 2.1, 2.2], [-0.436, 0.0, -0.037, 0.0165, 2.25, 2.3], [-0.41, 0.001, -0.041, 0.0188, 2.35, 2.4],
  [-0.3, 0.001, -0.046, 0.0205, 2.35, 2.4], [-0.15, 0.001, -0.052, 0.0214, 2.4, 2.5], [-0.09, 0.001, -0.059, 0.0222, 2.45, 2.6],
  [-0.06, 0.0, -0.063, 0.0225, 2.45, 2.8], [0.08, -0.001, -0.064, 0.0225, 2.45, 2.8], [0.118, 0.002, -0.064, 0.0212, 2.7, 2.6],
  [0.135, 0.004, -0.066, 0.0186, 2.7, 2.4], [0.152, 0.006, -0.097, 0.0168, 2.6, 2.2], [0.168, 0.009, -0.128, 0.0165, 2.6, 2.2],
  [0.184, 0.012, -0.133, 0.0166, 2.6, 2.2], [0.198, 0.0145, -0.129, 0.0169, 2.6, 2.3], [0.209, 0.017, -0.106, 0.0173, 2.6, 2.5],
  [0.224, 0.0215, -0.092, 0.018, 2.6, 2.6], [0.245, 0.0258, -0.087, 0.0192, 2.7, 2.7], [0.28, 0.0278, -0.09, 0.0202, 2.8, 2.8],
  [0.38, 0.0288, -0.107, 0.021, 2.9, 3], [0.462, 0.0292, -0.1235, 0.0214, 3.1, 3.2], [0.471, 0.0285, -0.1238, 0.021, 3.1, 3.2],
  [0.477, 0.0272, -0.1228, 0.0196, 3.1, 3.2],
].map(([z, top, bot, w, n, nb]) => ({ z, top, bot, w, n, nb }));

const END = STOCK[STOCK.length - 1];
const gripFront = (y) => 0.135 + Math.max(0, -0.066 - y) * 0.5;

function stock(g, M) {
  const geo = loft(STOCK, RS(44), hd() ? 0.005 : 0.032);
  // checkering: both sides of the grip, sides and belly of the forend
  finishWhere(geo, FIN.checker, (x, y, z) => Math.abs(x) > 0.007 && y < -0.03 && y > -0.122 && z > gripFront(y) + 0.008 && z < gripFront(y) + 0.04);
  finishWhere(geo, FIN.checker, (x, y, z) => z > -0.33 && z < -0.15 && y < -0.012 && y > -0.052);
  add(g, geo, M.wood);
  // recessed free-float barrel channel along forend top
  add(g, rbx(0.014, 0.003, 0.325, 0.001), M.black, 0, -0.0002, -0.272);
  // black spacer and the ribbed recoil pad, matching the butt section
  const at = (z, k = 1) => ({ ...END, z, w: END.w * k, top: END.top - (1 - k) * 0.02, bot: END.bot + (1 - k) * 0.02 });
  add(g, loft([at(0.4768), at(0.4802)], RS(44), 0.01), M.black);
  add(g, finish(loft([at(0.48), at(0.497, 1.01), at(0.5015, 0.95), at(0.503, 0.86)], RS(44), 0.01), FIN.ribs, 'p'), M.rubber);
  // grip cap, sling studs with swivels
  add(g, rbx(0.03, 0.004, 0.028, 0.0018), M.black, 0, -0.1318, 0.184);
  for (const [y, z] of [[-0.0445, -0.37], [-0.1162, 0.41]]) add(g, cyl(0.0042, 0.0036, 0.0065, RS(14), 'y'), M.anod, 0, y, z);
  slingLoop(g, M.anod, 0, -0.0545, -0.37);
  slingLoop(g, M.anod, 0, -0.1265, 0.41);
}

// Bottom metal: floor plate around the magazine well, guard, release paddle, action screws.
function bottomMetal(g, M) {
  const m = M.anod;
  add(g, side([[-0.072, -0.0605], [-0.054, -0.0605], [-0.054, -0.0672, 0.001], [-0.07, -0.0672, 0.002]], 0.03, 0.0012), m);
  add(g, side([[0.032, -0.0615], [0.088, -0.0615], [0.088, -0.0672, 0.002], [0.032, -0.0672, 0.001]], 0.03, 0.0012), m);
  for (const sx of [-1, 1]) add(g, side([[-0.056, -0.059], [0.034, -0.059], [0.034, -0.0655], [-0.056, -0.0655]], 0.0022, 0.0006), m, sx * 0.0148, 0, 0);
  triggerGroup(g, M, m, 0.104, -0.064, 0.08);
  add(g, side([[0.034, -0.066], [0.043, -0.066], [0.046, -0.078, 0.002], [0.04, -0.079, 0.002]], 0.012, 0.0012), m);
  if (hd()) for (const z of [-0.063, 0.074]) capScrew(g, M, m, '-y', 0, -0.0676, z, 0.0034);
}

// Detachable box magazine (parts.mag): steel body with pressed ribs, polymer floor plate, feed lips and
// the top round (brass case, copper bullet). Origin where the mag seats; magDrop moves it straight down.
function magazine(M) {
  const mag = new THREE.Group(), st = M.park;
  add(mag, side([[-0.0425, 0.022], [0.0405, 0.022], [0.0425, -0.027, 0.003], [-0.0405, -0.027, 0.003]], 0.0265, 0.0018), st);
  add(mag, rbx(0.031, 0.0075, 0.093, 0.0026), st, 0, -0.0305, 0.0005);
  add(mag, rbx(0.032, 0.0038, 0.096, 0.0014), st, 0, -0.0332, 0.0005);
  if (hd()) {
    for (const sx of [-1, 1]) for (const y of [-0.004, -0.016]) add(mag, rbx(0.0014, 0.0032, 0.064, 0.0005), st, sx * 0.0135, y, 0.001);
    for (const sx of [-1, 1]) add(mag, rbx(0.004, 0.003, 0.05, 0.0008), st, sx * 0.0105, 0.0225, 0.004);
  }
  const caseG = lathe([[0.0044, -0.019], [0.0044, -0.009], [0.0066, -0.003], [0.0072, 0.033], [0.0067, 0.034], [0.0067, 0.0355], [0.0074, 0.036], [0.0074, 0.0385], [0.0062, 0.039], [0, 0.039]], RS(20));
  add(mag, caseG, M.brass, 0.0035, 0.0258, 0);
  add(mag, lathe([[0.0001, -0.0415], [0.0024, -0.036], [0.0042, -0.026], [0.0044, -0.019]], RS(20)), M.copper, 0.0035, 0.0258, 0);
  mag.position.set(0, -0.06, -0.012);
  return compact(mag);
}

export { stock as sniperStock, bottomMetal as sniperBottomMetal, magazine as sniperMag };
