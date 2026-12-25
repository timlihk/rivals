// Shared by the energy weapon builders: legacy accent materials (also used by weapon_models_gadget.js),
// the owned emissive glow material, glow-piece fusing, and the polymer skeleton stock + pistol grip.
import * as THREE from 'three';
import { add, box, compact, cyl, finish, lathe, profile, rbox, side } from './weapon_geo.js';
import { FIN, R, hd } from './weapon_kit.js';
import { pistolGrip } from './weapon_parts.js';
import { capScrew } from './weapon_energy_kit.js';

// Accent materials shared per material set (ceramic insulators, frost paint, hazard paint) - legacy plain
// PBR set kept for the gadget weapons.
const ACCENTS = new WeakMap();
export function accents(M) {
  let a = ACCENTS.get(M);
  if (a) return a;
  const std = (c, r, m) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
  a = {
    ceramic: std(0xe8e4da, 0.35, 0), frost: std(0x8fa6bb, 0.45, 0.2), navy: std(0x1d2a44, 0.5, 0.3),
    hazard: std(0xe0b028, 0.55, 0.1),
  };
  ACCENTS.set(M, a);
  return a;
}

// Emissive material owned by one model (the game drives emissiveIntensity / colour per weapon).
export function glowMat(r, g, b, k = 1) {
  return new THREE.MeshStandardMaterial({ color: 0x05080c, emissive: new THREE.Color(r, g, b), emissiveIntensity: k, roughness: 0.4 });
}

// Several [geometry, x, y, z, rx, ry, rz] pieces merged into ONE mesh with one material (kept out of
// later compact() calls).
export function fuseGlow(parent, pieces, mat) {
  const tmp = new THREE.Group();
  for (const p of pieces) add(tmp, p[0], mat, p[1] || 0, p[2] || 0, p[3] || 0, p[4] || 0, p[5] || 0, p[6] || 0);
  compact(tmp);
  const mesh = tmp.children[0];
  mesh.userData.keep = true;
  parent.add(mesh);
  return mesh;
}

// Buttstock from z0 back (204 mm): receiver end plate with a castle nut, an anodised receiver extension tube,
// a moulded polymer stock body riding on it (rounded comb, triangular lightening window, toe strut, length
// latch, sling socket) and a ribbed rubber butt pad; plus the AR-style pistol grip whose top front corner is
// at (gz, gy).
export function stockAndGrip(g, M, gz, gy, z0) {
  pistolGrip(g, M, M.polymer, gz, gy);
  const last = g.children[g.children.length - 1];
  last.geometry = finish(last.geometry, FIN.stipple, 'p');
  buttstock(g, M, z0);
}

export function buttstock(g, M, z0, frame = M.anod, pad = M.rubber) {
  const ty = 0.004; // extension tube axis
  add(g, rbox(0.046, 0.05, 0.008, 0.003), frame, 0, -0.006, z0 + 0.003);
  add(g, lathe([[0.0125, z0 + 0.006], [0.0168, z0 + 0.007], [0.0168, z0 + 0.014], [0.0146, z0 + 0.016], [0.0146, z0 + 0.172], [0.013, z0 + 0.174], [0, z0 + 0.174]], R(24)), frame, 0, ty, 0);
  const s = profile([[z0 + 0.03, 0.022, 0.006], [z0 + 0.06, 0.029, 0.012], [z0 + 0.19, 0.029, 0.01], [z0 + 0.192, -0.086, 0.008],
    [z0 + 0.166, -0.09, 0.008], [z0 + 0.082, -0.03, 0.014], [z0 + 0.03, -0.016, 0.006]]);
  s.holes.push(profile([[z0 + 0.1, -0.016, 0.007], [z0 + 0.168, -0.016, 0.007], [z0 + 0.168, -0.064, 0.009]]));
  add(g, side(s, 0.036, 0.008, hd() ? 3 : 1), M.polymer);
  // raised comb, length latch under the tube, butt pad
  add(g, side([[z0 + 0.07, 0.027, 0.004], [z0 + 0.176, 0.027, 0.004], [z0 + 0.176, 0.034, 0.006], [z0 + 0.078, 0.034, 0.006]], 0.03, 0.005, 2), M.polymer);
  add(g, side([[z0 + 0.04, -0.016], [z0 + 0.07, -0.024, 0.003], [z0 + 0.066, -0.031, 0.003], [z0 + 0.036, -0.023, 0.003]], 0.014, 0.002), M.park);
  add(g, finish(side([[z0 + 0.19, 0.03, 0.006], [z0 + 0.204, 0.027, 0.006], [z0 + 0.204, -0.087, 0.006], [z0 + 0.19, -0.089, 0.006]], 0.038, 0.005, 2), FIN.ribs, 'p'), pad);
  add(g, cyl(0.0062, 0.0062, 0.039, R(14), 'x'), M.park, 0, -0.07, z0 + 0.176);
  if (!hd()) return;
  add(g, cyl(0.0042, 0.0042, 0.04, 10, 'x'), M.black, 0, -0.07, z0 + 0.176);
  for (const y of [0.012, -0.024]) for (const sx of [-1, 1]) capScrew(g, M, sx * 0.017, y, z0 + 0.0068, 'z', 1, 0.0018);
  for (const z of spacedNotches(z0)) add(g, box(0.006, 0.0012, 0.004), M.black, 0, ty - 0.0143, z);
}

function spacedNotches(z0) { return [0.09, 0.106, 0.122, 0.138].map((d) => z0 + d); }
