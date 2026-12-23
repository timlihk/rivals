// Thrown and fired objects in the world: frag grenade (M67 style), rocket (PG-7 style warhead with
// its motor and fins; nose towards -Z), the plasma bolt, the 40 mm grenade and the crossbow bolt.
import * as THREE from 'three';
import { add, box, compact, cyl, lathe, normalize, side, sphere } from './weapon_geo.js';

export function buildGrenade(M, armed = false) {
  const g = new THREE.Group();
  add(g, lathe([[0, -0.034], [0.016, -0.032], [0.028, -0.022], [0.032, -0.004], [0.031, 0.01], [0.026, 0.024], [0.016, 0.032], [0.012, 0.034]], 18), M.odGreen, 0, 0, 0, -Math.PI / 2);
  add(g, lathe([[0.0105, 0.033], [0.0105, 0.048], [0.008, 0.052], [0, 0.052]], 14), M.park, 0, 0, 0, -Math.PI / 2);
  if (armed) return compact(g);
  // safety lever (spoon) along the body, pull ring
  add(g, box(0.011, 0.003, 0.05), M.park, 0.0, 0.034, 0.022, -0.55, 0, 0);
  add(g, box(0.011, 0.04, 0.003), M.park, 0.0, 0.012, 0.035, 0.08, 0, 0);
  const ring = new THREE.TorusGeometry(0.0105, 0.0016, 6, 16);
  ring.rotateY(Math.PI / 2);
  add(g, normalize(ring, null, 0.5), M.park, -0.014, 0.046, 0);
  return compact(g);
}

export function buildRocket(M) {
  const g = new THREE.Group();
  add(g, lathe([[0, -0.3], [0.006, -0.296], [0.013, -0.27], [0.03, -0.21], [0.0425, -0.16], [0.0425, -0.11], [0.034, -0.08], [0.02, -0.05]], 18), M.odGreen);
  add(g, lathe([[0.02, -0.05], [0.02, 0.17], [0.016, 0.18]], 14), M.park);
  for (let i = 0; i < 4; i++) add(g, box(0.003, 0.06, 0.07), M.park, 0, 0, 0.15, 0, 0, (i / 4) * Math.PI * 2);
  add(g, cyl(0.012, 0.012, 0.012, 12, 'z'), M.black, 0, 0, 0.18);
  add(g, sphere(0.004, 8, 6), M.park, 0, 0, -0.3);
  return compact(g);
}

export function buildBolt(col, glowMap) {
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(col[0], col[1], col[2]), fog: false });
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6).scale(1, 1, 5), mat);
  g.add(core);
  if (glowMap) {
    const sm = new THREE.SpriteMaterial({ map: glowMap, color: new THREE.Color(col[0] * 0.6, col[1] * 0.6, col[2] * 0.6), blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const s = new THREE.Sprite(sm);
    s.scale.set(0.9, 0.9, 1);
    s.userData.noAO = true;
    g.add(s);
  }
  return g;
}

// 40x46 mm low-velocity grenade (M406 style): aluminium case with its rim, copper driving band, olive
// body and ogive with a yellow HE band, brass point-detonating fuze. Origin at its centre, nose at -Z.
export function buildGrenade40(M) {
  const g = new THREE.Group();
  add(g, lathe([[0, 0.05], [0.0222, 0.05], [0.0222, 0.046], [0.0202, 0.045], [0.0202, 0.008], [0.019, 0.004]], 22), M.stainless);
  add(g, lathe([[0.0198, -0.002], [0.0206, -0.001], [0.0206, 0.006], [0.0198, 0.007]], 22), M.copper);
  add(g, lathe([[0.006, -0.046], [0.011, -0.044], [0.0165, -0.034], [0.0192, -0.02], [0.0198, -0.004], [0.0195, 0.004]], 22), M.odGreen);
  add(g, lathe([[0.0193, -0.017], [0.0197, -0.016], [0.0199, -0.008], [0.0196, -0.007]], 22), m40(M).band);
  add(g, lathe([[0, -0.05], [0.003, -0.0497], [0.0058, -0.048], [0.0068, -0.045]], 12), M.brass);
  add(g, cyl(0.004, 0.004, 0.0012, 12, 'z'), M.park, 0, 0, 0.0503);
  return compact(g);
}

// Crossbow bolt (~0.5 m carbon shaft): 3-blade fixed broadhead, two lime vanes and an orange cock vane,
// lighted nock. Origin at the broadhead tip; the shaft runs back along +Z (nock end at z = +0.5).
export function buildArrow(M) {
  const mm = m40(M);
  const g = new THREE.Group();
  add(g, lathe([[0, 0], [0.0025, 0.006], [0.0048, 0.028], [0.0048, 0.038], [0.0042, 0.042]], 12), M.stainless);
  const blade = side([[0.004, 0], [0.036, 0], [0.034, 0.0105, 0.001]], 0.0008, 0.0002, 1);
  for (let i = 0; i < 3; i++) add(g, blade, M.stainless, 0, 0, 0, 0, 0, (i / 3) * Math.PI * 2);
  add(g, lathe([[0.0044, 0.04], [0.0044, 0.488]], 10), mm.carbon);
  add(g, lathe([[0.0046, 0.488], [0.0046, 0.494], [0.0038, 0.5]], 10), M.anod);
  add(g, lathe([[0, 0.494], [0.0034, 0.495], [0.0034, 0.506], [0.002, 0.508], [0, 0.508]], 10), mm.nock);
  const vane = side([[0.398, 0.0044], [0.474, 0.0044], [0.47, 0.0145, 0.004], [0.43, 0.0125, 0.01]], 0.0009, 0.0003, 1);
  for (let i = 0; i < 3; i++) add(g, vane, i === 0 ? mm.cock : mm.vane, 0, 0, 0, 0, 0, Math.PI + (i / 3) * Math.PI * 2);
  return compact(g);
}

// Bright projectile materials, shared per material set (bolts are spawned often).
const AMMO_MATS = new WeakMap();
function m40(M) {
  let m = AMMO_MATS.get(M);
  if (m) return m;
  const std = (c, o) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0, ...o });
  m = {
    band: std(0xd8b02a),
    carbon: std(0x141516, { roughness: 0.35, metalness: 0.2 }),
    vane: std(0x8cff2a, { emissive: new THREE.Color(0.18, 0.4, 0.03) }),
    cock: std(0xff7a1a, { emissive: new THREE.Color(0.45, 0.16, 0.02) }),
    nock: new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.5, 0.3), toneMapped: false }),
  };
  AMMO_MATS.set(M, m);
  return m;
}
