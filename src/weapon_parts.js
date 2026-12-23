// Shared weapon components: Picatinny rail, trigger groups, pistol grips, sling swivels (optics:
// weapon_reddot.js, weapon_scope.js; re-exported here). Each adds meshes to a group in gun space (bore along -Z).
import * as THREE from 'three';
import { add, box, cyl, finish, lathe, normalize, profile, rbox, section, side, sphere, repeat } from './weapon_geo.js';
import { FIN, R, hd } from './weapon_kit.js';
export { redDot } from './weapon_reddot.js';
export { rifleScope } from './weapon_scope.js';

// MIL-STD-1913 rail on top of a surface at height y from z0 (rear) to z1 (front, more negative).
// Returns the height of the rail top.
export function picatinny(g, M, mat, y, z0, z1) {
  const len = z0 - z1;
  // dovetail cross-section (21.2 mm wide), split into teeth on a 10 mm pitch
  const sec = [[-0.0075, 0], [0.0075, 0], [0.0075, 0.002], [0.0106, 0.0045], [0.0106, 0.0062], [0.0083, 0.0085], [-0.0083, 0.0085], [-0.0106, 0.0062], [-0.0106, 0.0045], [-0.0075, 0.002]];
  add(g, section(sec.map(([x, yy]) => [x * 0.86, Math.min(yy, 0.0035)]), z1, z0, 0.0004), mat, 0, y, 0);
  const n = Math.floor(len / 0.01);
  const tooth = section(sec, -0.0024, 0.0024, 0.0005);
  repeat(n, (i) => add(g, tooth, mat, 0, y, z0 - 0.005 - i * 0.01));
  return y + 0.0085;
}

// Trigger blade + guard for a pistol-gripped rifle. Trigger pivot at (zt, yt). The blade is curved with a
// pivot pin; the guard is an open loop (bow with a lightening hole) with a rounded front web and roll pins.
export function triggerGroup(g, M, mat, zt, yt, guardLen = 0.075) {
  const blade = new THREE.Shape();
  blade.moveTo(0.002, 0); blade.lineTo(-0.003, 0);
  blade.quadraticCurveTo(-0.0065, -0.012, -0.0025, -0.0215);
  blade.quadraticCurveTo(-0.0005, -0.0228, 0.0012, -0.0202);
  blade.quadraticCurveTo(-0.0018, -0.011, 0.002, 0);
  add(g, side(blade, 0.0052, 0.0009, 2), M.park, 0, yt, zt);
  add(g, cyl(0.0016, 0.0016, 0.0215, R(14), 'x'), M.park, 0, yt + 0.004, zt + 0.004);
  const y0 = yt - 0.028, z0 = zt - 0.02, z1 = zt + guardLen - 0.02;
  const sh = new THREE.Shape();
  sh.moveTo(z0, yt + 0.002); sh.lineTo(z0 + 0.0045, yt + 0.002);
  sh.quadraticCurveTo(z0 + 0.006, y0 + 0.012, z0 + 0.012, y0 + 0.0045);
  sh.lineTo(z1, y0 + 0.0045); sh.lineTo(z1, y0); sh.lineTo(z0 + 0.008, y0);
  sh.quadraticCurveTo(z0, y0 + 0.004, z0, yt + 0.002);
  add(g, side(sh, 0.0105, 0.0016, 3), mat);
  if (hd()) for (const z of [z0 + 0.003, z1 - 0.004]) add(g, cyl(0.0012, 0.0012, 0.0112, R(10), 'x'), M.park, 0, z === z1 - 0.004 ? y0 + 0.0022 : yt - 0.002, z);
}

// Sling swivel loop (small torus) at a point, axis along x.
export function swivel(g, M, x, y, z) {
  const t = new THREE.TorusGeometry(0.008, 0.0016, R(10), R(28));
  t.rotateY(Math.PI / 2);
  add(g, normalize(t, null, 0.5), M.park, x, y, z);
}

export function bead(g, M, y, z, r = 0.0022) {
  add(g, sphere(r, 10, 8), M.brass, 0, y, z);
}

export { profile };

// AR-style polymer pistol grip whose top front corner sits at (z, y): front finger bump, stippled sides,
// flat beavertail, bottom storage cap and grip screw.
export function pistolGrip(g, M, mat, z, y) {
  const p = [[0, 0], [0.006, -0.02, 0.008], [0.011, -0.034, 0.006], [0.007, -0.045, 0.008], [0.03, -0.095, 0.008], [0.07, -0.095, 0.006], [0.064, -0.047, 0.02], [0.05, -0.001, 0.006], [0.062, 0.003, 0.004], [0.058, 0.011]];
  add(g, finish(side(p.map(([pz, py, r]) => [z + pz, y + py, r]), 0.031, 0.0065, 3), FIN.stipple, 'p'), mat);
  if (!hd()) return;
  // storage cap (slightly proud, with a pry notch) and the grip screw head in the cap well
  add(g, side([[z + 0.031, y - 0.093], [z + 0.068, y - 0.093], [z + 0.069, y - 0.099, 0.002], [z + 0.03, y - 0.099, 0.002]], 0.028, 0.0015, 2), mat);
  add(g, box(0.006, 0.0016, 0.0024), M.black, 0, y - 0.0995, z + 0.066);
  add(g, cyl(0.0035, 0.0035, 0.0012, R(16), 'y'), M.park, 0, y - 0.0997, z + 0.048);
}
