// Special-weapon projectiles: the limpet charge (thrown, sticks to surfaces; also held in first person by
// weapon_models_sticky.js), the ricochet disc and the homing rocket. Bright materials are cached per
// material set (these spawn often). Round-part detail follows weapon_kit R() / hd().
import * as THREE from 'three';
import { add, box, compact, cyl, lathe, sphere } from './weapon_geo.js';
import { R, hd } from './weapon_kit.js';
import { flat, rbx, rrectPts, screw } from './weapon_hw.js';
import { polar } from './weapon_hw_math.js';

const MATS = new WeakMap();
// Shared bright / painted materials for the special projectiles and gadgets (also used by the limpet
// detonator and the seeker pod).
export function gadgetMats(M) {
  let m = MATS.get(M);
  if (m) return m;
  const std = (c, o) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.1, ...o });
  m = {
    hazard: std(0xd8b02a, { roughness: 0.6 }),
    disc: std(0x2a2d33, { roughness: 0.35, metalness: 0.7 }),
    rim: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.9, 2.6), toneMapped: false }),
    rocket: std(0xe6e6e0, { roughness: 0.45 }),
    stripe: std(0xff8a1a, { emissive: new THREE.Color(0.3, 0.1, 0.0) }),
    exhaust: new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 1.6, 0.4), toneMapped: false }),
  };
  MATS.set(M, m);
  return m;
}

// Red blinker: its own material per charge so each one can blink on its own.
export function makeChargeLight() {
  return new THREE.MeshStandardMaterial({ color: 0x220000, emissive: new THREE.Color(1, 0.08, 0.04), emissiveIntensity: 3 });
}

// Square plate outline ([x, z] corners with fillets) for flat().
const sq = (w, r) => rrectPts(0, 0, w, w, r, hd() ? 4 : 2).map(([x, z]) => [x, z]);

// Limpet charge shared by the thrown charge and the one held in first person. Origin at the centre of
// its flat base; the base faces -Y, the lid and blinker +Y. ~0.13 m square. Moulded olive case with a
// stepped lid and seam, adhesive pad and four magnet pods underneath, arming switch with a flip guard,
// LED in a bezel, label plate, lid screws, detonator port with cap, strap lugs. Returns the light mesh.
export function limpetBody(M, g, lightMat) {
  const mm = gadgetMats(M);
  add(g, flat(sq(0.128, 0.022), 0.006, 0.03, 0.003, hd() ? 2 : 1), M.odGreen);
  add(g, flat(sq(0.118, 0.018), 0.031, 0.045, 0.004, hd() ? 2 : 1), M.odGreen);
  add(g, flat(sq(0.12, 0.019), 0.0296, 0.0316, 0.0003), M.black);
  // adhesive pad and magnet pods (steel faces in rubber cups) under the base
  add(g, flat(sq(0.112, 0.016), 0.001, 0.0062, 0.0008), M.rubber);
  for (const [x, z] of polar(4, 0.05, Math.PI / 4)) {
    add(g, cyl(0.0145, 0.0145, 0.006, R(18), 'y'), M.rubber, x, 0.003, z);
    add(g, cyl(0.011, 0.011, 0.0012, R(18), 'y'), M.park, x, -0.0004, z);
  }
  // arming switch: raised boss, rotary knob with pointer, hinged flip guard (hazard yellow) raised open
  add(g, cyl(0.02, 0.022, 0.006, R(28), 'y'), M.polymer, -0.02, 0.048, 0.018);
  add(g, cyl(0.011, 0.012, 0.01, R(18), 'y'), M.polymer, -0.02, 0.055, 0.018);
  add(g, box(0.004, 0.003, 0.018), M.stainless, -0.02, 0.0605, 0.016);
  add(g, rbx(0.034, 0.003, 0.03, 0.0012), mm.hazard, -0.02, 0.066, 0.042, -1.1, 0, 0);
  add(g, cyl(0.002, 0.002, 0.036, R(8), 'x'), M.stainless, -0.02, 0.052, 0.036);
  // LED bezel with the blinker, detonator port with its cap on a short tether
  add(g, lathe([[0.0045, 0.045], [0.008, 0.045], [0.008, 0.049], [0.0062, 0.051], [0.0045, 0.051]], R(16)).rotateX(-Math.PI / 2), M.park, 0.028, 0, 0.026);
  const light = add(g, sphere(0.0048, R(12), R(8)), lightMat, 0.028, 0.0505, 0.026);
  light.name = 'light';
  light.userData.keep = true;
  add(g, cyl(0.011, 0.011, 0.012, R(18), 'z'), M.polymer, 0.03, 0.02, -0.068);
  add(g, cyl(0.0085, 0.0085, 0.006, R(16), 'z'), M.park, 0.03, 0.02, -0.077);
  // label plate with rivets, lid screws, strap lugs on the sides
  add(g, rbx(0.05, 0.0012, 0.026, 0.001), M.stainless, 0.012, 0.0456, -0.026);
  add(g, rbx(0.046, 0.0014, 0.006, 0.0005), mm.hazard, 0.012, 0.0462, -0.034);
  if (hd()) {
    for (const [x, z] of [[-0.011, -0.036], [0.035, -0.036], [-0.011, -0.016], [0.035, -0.016]]) add(g, cyl(0.0012, 0.0012, 0.0012, 8, 'y'), M.stainless, x, 0.0462, z);
    repeat3((i) => add(g, box(0.03 - i * 0.008, 0.0004, 0.0016), M.black, 0.006, 0.0463, -0.028 + i * 0.005));
  }
  for (const [x, z] of polar(4, 0.064, Math.PI / 4)) screw(g, M, x * 0.78, 0.045, z * 0.78, 'y', 0.0028, M.stainless);
  for (const sx of [-1, 1]) add(g, rbx(0.008, 0.014, 0.034, 0.003), M.polymer, sx * 0.066, 0.018, 0);
  return light;
}

function repeat3(fn) { for (let i = 0; i < 3; i++) fn(i); }

export function buildCharge(M) {
  const g = new THREE.Group();
  limpetBody(M, g, makeChargeLight());
  return compact(g);
}

// Ricochet disc: ~0.28 m, flat in the local XZ plane, glowing magenta rim. Machined body with a stepped
// hub, bolt circle and four balance pockets between the spokes.
export function buildDisc(M) {
  const mm = gadgetMats(M);
  const g = new THREE.Group();
  add(g, lathe([[0, -0.012], [0.098, -0.012], [0.104, -0.0095], [0.11, -0.0095], [0.128, -0.006], [0.128, 0.006], [0.11, 0.0095], [0.104, 0.0095], [0.098, 0.012], [0, 0.012]], R(48)), mm.disc, 0, 0, 0, Math.PI / 2);
  add(g, lathe([[0.126, -0.007], [0.141, -0.004], [0.141, 0.004], [0.126, 0.007]], R(48)), mm.rim, 0, 0, 0, Math.PI / 2);
  add(g, lathe([[0, -0.0135], [0.04, -0.0135], [0.04, 0.0135], [0, 0.0135]], R(24)), mm.rim, 0, 0, 0, Math.PI / 2);
  add(g, lathe([[0.04, -0.0142], [0.05, -0.0142], [0.053, -0.0125], [0.053, 0.0125], [0.05, 0.0142], [0.04, 0.0142]], R(32)), M.anod, 0, 0, 0, Math.PI / 2);
  for (let i = 0; i < 4; i++) add(g, box(0.012, 0.026, 0.05), M.anod, Math.cos(i * Math.PI / 2) * 0.08, 0, Math.sin(i * Math.PI / 2) * 0.08, 0, -i * Math.PI / 2, 0);
  if (hd()) for (const [x, z] of polar(8, 0.0465, Math.PI / 8)) for (const s of [-1, 1]) add(g, cyl(0.002, 0.002, 0.0014, 8, 'y'), mm.disc, x, s * 0.0146, z);
  return compact(g);
}

// Homing mini rocket: ~0.5 m, nose towards -Z, glowing exhaust at the tail (+Z). Seeker dome, canards,
// body joints, tail fins on a boat-tail with the nozzle.
export function buildHomingRocket(M) {
  const mm = gadgetMats(M);
  const g = new THREE.Group();
  add(g, lathe([[0, -0.25], [0.012, -0.235], [0.024, -0.19], [0.03, -0.15], [0.03, 0.2], [0.027, 0.22], [0.022, 0.232]], R(24)), mm.rocket);
  add(g, lathe([[0.0305, -0.15], [0.0305, -0.12]], R(24)), mm.stripe);
  add(g, lathe([[0.0305, 0.12], [0.0305, 0.14]], R(24)), mm.stripe);
  add(g, lathe([[0, -0.258], [0.006, -0.256], [0.01, -0.249], [0.012, -0.24]], R(16)), M.black);
  add(g, cyl(0.02, 0.024, 0.03, R(16), 'z'), M.park, 0, 0, 0.24);
  for (let i = 0; i < 4; i++) add(g, box(0.003, 0.05, 0.06), M.polymer, 0, 0, 0.19, 0, 0, Math.PI / 4 + (i / 4) * Math.PI * 2);
  for (let i = 0; i < 4; i++) add(g, box(0.002, 0.026, 0.04), M.polymer, 0, 0, -0.1, 0, 0, Math.PI / 4 + (i / 4) * Math.PI * 2);
  add(g, cyl(0.017, 0.006, 0.04, R(12), 'z'), mm.exhaust, 0, 0, 0.27);
  return compact(g);
}
