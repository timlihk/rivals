// Colour families for Harbour Pier: finishes that differ only in colour share one vertex-coloured batch.
// Uses float32 vertex colours so the merged material's colour is bit-identical to the per-colour material.
import * as THREE from 'three';

const VARIANT = new WeakMap();
const BASES = new WeakSet();

export function pierTintOf(base, variant) {
  BASES.add(base);
  const c = variant.color;
  VARIANT.set(variant, { base, rgb: [c.r, c.g, c.b] });
  return variant;
}

function paintGeometry(geo, rgb) {
  const n = geo.attributes.position.count, old = geo.attributes.color, a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) {
    a[i * 4 + k] = k === 3 ? 1 : rgb[k] * (old ? old.getComponent(i, k) : 1);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 4));
  return geo;
}

const WHITE = [1, 1, 1];
export function pierTintFamilies(b) {
  if (b.pierTintFamilies) return b;
  const add = b.add;
  b.add = function (mat, geo) {
    const v = VARIANT.get(mat);
    if (v) return add.call(this, v.base, paintGeometry(geo, v.rgb));
    if (BASES.has(mat)) paintGeometry(geo, WHITE);
    return add.call(this, mat, geo);
  };
  b.pierTintFamilies = true;
  return b;
}
