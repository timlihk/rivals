// Cargo mass around the pier: walls of boxes on both quays, on two barges under the south rail, on the
// freighter's hatches and on the far shore. One mesh, ten triangles a box (five faces; the paint is in
// src/pier_boxpaint.js). Scenery only: nothing here has a collider and nothing stands on the playing deck.
import * as THREE from 'three';
import { CONT, CONT_COLORS } from './props_container.js';

const PALETTE = ['red', 'blue', 'grey', 'ochre', 'green', 'blue', 'teal', 'grey', 'blue', 'orange', 'red', 'white'];
const STACK_COLORS = {
  red: [0.39, 0.15, 0.12], blue: [0.13, 0.22, 0.34], green: [0.15, 0.27, 0.21], ochre: [0.48, 0.35, 0.15],
  grey: [0.43, 0.44, 0.43], orange: [0.46, 0.23, 0.12], teal: [0.11, 0.26, 0.28], white: [0.50, 0.50, 0.47],
};
const linear = (name) => {
  const [r, g, b] = STACK_COLORS[name] || CONT_COLORS[name];
  return new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace).lerp(new THREE.Color(.11, .12, .115), .22).toArray();
};
const TONES = Object.fromEntries(Object.keys(CONT_COLORS).map((k) => [k, linear(k)]));

export function boxSheet() {
  const pos = [], nor = [], uv = [], col = [], tag = [], idx = [];
  let count = 0;
  const face = (o, right, up, n, w, h, tone, kind, len, id, grounded) => {
    const k = pos.length / 3;
    for (const [u, v] of [[0, 0], [w, 0], [w, h], [0, h]]) {
      pos.push(o[0] + right[0] * u + up[0] * v, o[1] + right[1] * u + up[1] * v, o[2] + right[2] * u + up[2] * v);
      nor.push(...n); uv.push(u, v); col.push(...tone); tag.push(len, kind, id, grounded);
    }
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  };
  // x, z: centre; y: underside; yaw: heading of the long axis from +x; o: { colour, door: +1 / -1, roof, under, grounded }
  const box = (x, y, z, len, yaw, o = {}) => {
    const id = (count++ * 7.31 + (o.seed || 0)) % 97, tone = TONES[o.colour || PALETTE[count % PALETTE.length]];
    const c = Math.cos(yaw), s = Math.sin(yaw), L = [c, 0, -s], T = [s, 0, c], up = [0, 1, 0], W = CONT.W, H = CONT.H;
    const at = (a, t, h = 0) => [x + L[0] * a + T[0] * t, y + h, z + L[2] * a + T[2] * t];
    const neg = (v) => v.map((n) => -n), g = o.grounded ? 1 : 0, door = o.door || (count % 2 ? 1 : -1);
    face(at(-len / 2, W / 2), L, up, T, len, H, tone, 0, len, id, g);
    face(at(len / 2, -W / 2), neg(L), up, neg(T), len, H, tone, 0, len, id + .37, g);
    face(at(len / 2, W / 2), neg(T), up, L, W, H, tone, door > 0 ? 1 : 2, len, id, g);
    face(at(-len / 2, -W / 2), T, up, neg(L), W, H, tone, door > 0 ? 2 : 1, len, id, g);
    if (o.roof !== false) face(at(-len / 2, W / 2, H), L, neg(T), up, len, W, tone, 3, len, id, 0);
    if (o.under) face(at(-len / 2, -W / 2, 0), L, T, neg(up), len, W, tone.map((v) => v * .5), 3, len, id, 0);
  };
  // A block of stacks. x, z: centre of the first stack; along: heading of the box length; rows run along the
  // length, files across it; tiers(row, file) gives the height of each stack.
  const block = (x, y, z, size, along, rows, files, tiers, o = {}) => {
    const len = CONT[size], c = Math.cos(along), s = Math.sin(along);
    for (let r = 0; r < rows; r++) for (let f = 0; f < files; f++) {
      const n = typeof tiers === 'function' ? tiers(r, f) : tiers;
      for (let t = 0; t < n; t++) {
        const slip = ((count * 7) % 5 - 2) * .03, a = r * (len + .34) + slip * 2, across = f * (CONT.W + (o.aisle || .16)) + slip;
        box(x + c * a + s * across, y + t * CONT.H, z - s * a + c * across, len, along + slip * .012, { roof: t === n - 1, grounded: t === 0, seed: o.seed });
      }
    }
  };
  const geometry = () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('crate', new THREE.Float32BufferAttribute(tag, 4));
    g.setIndex(idx);
    return g;
  };
  return { box, block, geometry, get count() { return count; } };
}
