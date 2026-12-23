// Goods that stand about Old Town's market: open sacks with a rolled rim and a heaped fill, a pan balance
// hanging from a stall's transom, slatted fruit boxes with a paper label of plain shapes. Drawn only; each stands
// where a player cannot (between the stall's crates, on a tray, under the canopy edge).
import * as THREE from 'three';
import { rodGeo, place } from './geo.js';
import { turnProfile } from './town_shapes.js';
import { lightDecor } from './destruct_registry.js';

// A hessian sack, slumped: its outline is squashed and leaned by `lean`, the rim rolled back, the fill heaped.
export const sack = lightDecor('marketGoods', function sack(b, M, x, z, r, h, fill, lean = 0.1) {
  const cloth = M.surface('plaster', 0xb59c74);
  const g = turnProfile([[r * 0.72, 0], [r * 1.04, h * 0.1], [r * 1.1, h * 0.42], [r * 0.96, h * 0.8], [r * 0.9, h], [r * 1.02, h * 1.03], [r * 1.04, h * 0.94], [r * 0.84, h * 0.9]], 10);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), a = Math.atan2(p.getZ(i), p.getX(i));
    const k = 1 + 0.07 * Math.sin(a * 3 + y * 9) + 0.05 * Math.sin(a * 2 - 1);   // lumps and a flat side
    p.setXYZ(i, p.getX(i) * k + lean * y, y * (1 - 0.06 * Math.cos(a)), p.getZ(i) * k);
  }
  g.computeVertexNormals();
  b.add(cloth, place(g, x, 0, z));
  const heap = new THREE.SphereGeometry(r * 0.9, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.35, 1);
  b.add(fill, place(heap, x + lean * h * 0.9, h * 0.86, z));
});

// A pan balance: a hook, a beam on a pivot, two pans on three chains each, one pan lower with weights in it.
export function panBalance(b, M, x, y, z, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw), tilt = 0.09, arm = 0.26;
  b.add(M.iron, rodGeo(x, y, z, x, y - 0.3, z, 0.007, 4));
  b.add(M.bronze, rodGeo(x - c * arm, y - 0.3 + tilt, z - s * arm, x + c * arm, y - 0.3 - tilt, z + s * arm, 0.011, 5));
  b.add(M.bronze, rodGeo(x, y - 0.3, z, x, y - 0.21, z, 0.006, 4));
  for (const e of [-1, 1]) {
    const px = x + e * c * arm, pz = z + e * s * arm, top = y - 0.3 - e * tilt, pan = top - 0.34;
    for (let j = 0; j < 3; j++) { const a = j * 2.094 + 0.4; b.add(M.iron, rodGeo(px, top, pz, px + 0.11 * Math.cos(a), pan + 0.03, pz + 0.11 * Math.sin(a), 0.004, 3)); }
    b.add(M.bronze, place(turnProfile([[0.003, 0], [0.07, 0.008], [0.12, 0.034], [0.12, 0.04], [0.07, 0.016], [0.003, 0.008]], 12), px, pan, pz));
    if (e > 0) for (const [dx, hh, rr] of [[-0.03, 0.05, 0.022], [0.03, 0.035, 0.017], [0, 0.026, 0.012]])
      b.add(M.iron, place(new THREE.CylinderGeometry(rr * 0.8, rr, hh, 6), px + dx, pan + 0.016 + hh / 2, pz + dx * 0.6));
  }
}

// A paper label on a box end: an off-white sheet, a coloured disc and two bars. u, v, k in the `add` frame.
export function plainLabel(add, M, colour, u, v, k, side) {
  add(M.paint(0.86, 0.82, 0.7), new THREE.PlaneGeometry(0.2, 0.13).rotateY(side > 0 ? 0 : Math.PI), u, v, k + side * 0.001);
  add(M.paint(...colour), new THREE.CircleGeometry(0.036, 10).rotateY(side > 0 ? 0 : Math.PI), u - side * 0.05, v + 0.005, k + side * 0.002);
  for (const [dv, w] of [[0.022, 0.08], [-0.016, 0.06]])
    add(M.paint(0.2, 0.2, 0.19), new THREE.PlaneGeometry(w, 0.014).rotateY(side > 0 ? 0 : Math.PI), u + side * (0.045 - (0.08 - w) / 2), v + dv, k + side * 0.002);
}
