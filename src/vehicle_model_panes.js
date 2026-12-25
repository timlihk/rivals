// The window glass of the modelled vehicles (src/vehicle_models.js). The models travel in packs and load late,
// but a pane that can break has to be in the world when it is built, the same for both players of a match: so
// the glass is not in the models. It is listed here (src/vpanes_*.js, written with each model by
// tools/f4-vehicle-prep.mjs), embedded in every page, and added to the map as ordinary breakable glass
// (src/destruct_glass_scan.js finds each pane as a piece of the geometry).
import * as THREE from 'three';
import bus from './vpanes_f4_bus.js';
import taxi from './vpanes_f4_taxi.js';
import minibus from './vpanes_f4_minibus.js';
import coach from './vpanes_f4_coach.js';
import hatch from './vpanes_f4_hatch.js';

export const MODEL_PANES = Object.freeze({ f4_bus: bus, f4_taxi: taxi, f4_minibus: minibus, f4_coach: coach, f4_hatch: hatch, f4_hatch_b: hatch, f4_hatch_c: hatch });

// size [x, y, z] and centre of a model's box in metres
export function modelBox(key) {
  const b = MODEL_PANES[key]?.box;
  if (!b) return null;
  return { size: [(b[3] - b[0]) / 1000, (b[4] - b[1]) / 1000, (b[5] - b[2]) / 1000], mid: [(b[0] + b[3]) / 2000, b[1] / 1000, (b[2] + b[5]) / 2000] };
}

// All panes of `key` as one geometry (position, normal, uv), for the model's origin (the middle of its body, on the
// ground) at (x, y, z), turned by ry about the vertical, scaled by scale [x, y, z]. Each pane stays a separate
// piece: no two panes share a corner.
export function modelPaneGeometry(key, x, y, z, ry = 0, scale = [1, 1, 1]) {
  const data = MODEL_PANES[key];
  if (!data) return null;
  const n = data.panes.reduce((s, p) => s + p.length / 3, 0), P = new Float32Array(n * 3), N = new Float32Array(n * 3);
  const cs = Math.cos(ry), sn = Math.sin(ry);
  let o = 0;
  for (const pane of data.panes) {
    for (let i = 0; i < pane.length; i += 9) {
      const at = o;
      for (let k = 0; k < 9; k += 3) {
        const px = pane[i + k] / 1000 * scale[0], py = pane[i + k + 1] / 1000 * scale[1], pz = pane[i + k + 2] / 1000 * scale[2];
        P[o] = x + px * cs + pz * sn; P[o + 1] = y + py; P[o + 2] = z - px * sn + pz * cs; o += 3;
      }
      // the face normal, turned to point away from the middle of the vehicle
      const ux = P[at + 3] - P[at], uy = P[at + 4] - P[at + 1], uz = P[at + 5] - P[at + 2], vx = P[at + 6] - P[at], vy = P[at + 7] - P[at + 1], vz = P[at + 8] - P[at + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1, out = nx * (P[at] - x) + nz * (P[at + 2] - z) < 0 ? -1 : 1;
      nx *= out / l; ny *= out / l; nz *= out / l;
      for (let k = 0; k < 9; k += 3) { N[at + k] = nx; N[at + k + 1] = ny; N[at + k + 2] = nz; }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return g;
}
