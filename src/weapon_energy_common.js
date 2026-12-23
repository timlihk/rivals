// Shared by the energy weapon builders: legacy accent materials (also used by weapon_models_gadget.js),
// the owned emissive glow material, glow-piece fusing, and the polymer skeleton stock + pistol grip.
import * as THREE from 'three';
import { add, compact, finish, profile, rbox, side } from './weapon_geo.js';
import { FIN, hd } from './weapon_kit.js';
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

// Skeleton stock (moulded polymer with a lightening window, cheek rest, sling slot, rubber butt pad)
// from z0 back, and the AR-style pistol grip whose top front corner is at (gz, gy).
export function stockAndGrip(g, M, gz, gy, z0) {
  pistolGrip(g, M, M.polymer, gz, gy);
  const last = g.children[g.children.length - 1];
  last.geometry = finish(last.geometry, FIN.stipple, 'p');
  const s = profile([[z0, 0.02, 0.004], [z0 + 0.04, 0.026, 0.02], [z0 + 0.19, 0.027, 0.008], [z0 + 0.19, -0.088, 0.006],
    [z0 + 0.168, -0.09, 0.008], [z0 + 0.09, -0.046, 0.025], [z0, -0.038, 0.004]]);
  s.holes.push(profile([[z0 + 0.06, 0.012, 0.008], [z0 + 0.165, 0.012, 0.008], [z0 + 0.165, -0.058, 0.01], [z0 + 0.12, -0.03, 0.012], [z0 + 0.06, -0.022, 0.008]]));
  add(g, side(s, 0.04, 0.006, 3), M.polymer);
  add(g, side([[z0 + 0.189, 0.026, 0.004], [z0 + 0.204, 0.026, 0.004], [z0 + 0.204, -0.089, 0.004], [z0 + 0.189, -0.089, 0.004]], 0.043, 0.003), M.rubber);
  add(g, rbox(0.044, 0.006, 0.05, 0.002), M.polymer, 0, 0.026, z0 + 0.12);
  // stock mounting plate against the receiver back, with its screws
  add(g, rbox(0.05, 0.04, 0.006, 0.002), M.anod, 0, -0.008, z0 + 0.002);
  if (hd()) for (const y of [0.004, -0.02]) for (const sx of [-1, 1]) capScrew(g, M, sx * 0.016, y, z0 + 0.005, 'z', 1, 0.0018);
}
