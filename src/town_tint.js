// Finishes that differ only in colour share one batch in Old Town. A variant is a complete material (it draws
// as itself on the look-development stages); when the town is built its geometry goes to the family's base
// material and carries the colour per vertex, so twenty shades of plaster, paint or timber cost one draw per
// map cell and one program instead of twenty. Breakable finishes (the crate timber and its twin) stay out.
import * as THREE from 'three';

const VARIANT = new WeakMap(); // variant material -> { base, rgb }
const BASES = new WeakSet();
const FULL = 65535;

// Declares `variant` a colour of `base` (a white material with vertexColors). Returns the variant.
export function tintOf(base, variant) {
  BASES.add(base);
  const c = variant.color;
  VARIANT.set(variant, { base, rgb: [c.r, c.g, c.b] });
  return variant;
}
export const tintBase = (mat) => VARIANT.get(mat)?.base || null;

// Writes the colour into the geometry (multiplying any colours it already carries).
export function paintGeometry(geo, rgb) {
  const n = geo.attributes.position.count, old = geo.attributes.color, a = new Uint16Array(n * 4);
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) {
    const v = k === 3 ? 1 : rgb[k] * (old ? old.getComponent(i, k) : 1);
    a[i * 4 + k] = Math.round(Math.min(1, Math.max(0, v)) * FULL);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 4, true));
  return geo;
}

const WHITE = [1, 1, 1];
// Routes every variant added to builder `b` into its family batch.
export function tintFamilies(b) {
  if (b.tintFamilies) return b;
  const add = b.add;
  b.add = function (mat, geo) {
    const v = VARIANT.get(mat);
    if (v) return add.call(this, v.base, paintGeometry(geo, v.rgb));
    if (BASES.has(mat)) paintGeometry(geo, WHITE);
    return add.call(this, mat, geo);
  };
  b.tintFamilies = true;
  return b;
}
