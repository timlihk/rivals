// Who a soldier is, beyond his team: the kind of enemy (kit colours, soldier_look_config.js KIT) and the man
// himself (skin tone, how faded his cloth is). Both travel as one small per-vertex attribute, `look`
// (x kind index, y face number, z 1 on the load-bearing vest; bytes), so every soldier still draws with the one
// shared material in one call. A variant geometry shares every other attribute with the geometry it is made from.
import * as THREE from 'three';
import { KIT, SKIN, VEST } from './soldier_look_config.js';

export const FACE_SHADES = 4;
export const FACE_COUNT = SKIN.tones.length * FACE_SHADES;

// Index of an enemy kind in KIT.kinds (0, the ordinary soldier, for anything unknown).
export function kindIndex(kind) {
  const i = KIT.kinds.indexOf(kind);
  return i < 0 ? 0 : i;
}

// A face number (0 .. FACE_COUNT - 1) from a combatant id: the same man on every page of a match.
export function faceOf(id) {
  let h = Math.imul((id | 0) ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35);
  return ((h ^ (h >>> 13)) >>> 0) % FACE_COUNT;
}

// Vertices of the islands (connected parts) of an indexed geometry whose sheet UVs lie inside box
// [u0, v0, u1, v1]: 1 per such vertex.
export function islandsInside(index, uv, box) {
  const n = uv.count, parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  for (let i = 0; i < index.count; i += 3) {
    const a = find(index.getX(i));
    parent[find(index.getX(i + 1))] = a; parent[find(index.getX(i + 2))] = a;
  }
  const outside = new Uint8Array(n), out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    if (u < box[0] || v < box[1] || u > box[2] || v > box[3]) outside[find(i)] = 1;
  }
  for (let i = 0; i < n; i++) out[i] = outside[find(i)] ? 0 : 1;
  return out;
}

// The base `look` attribute of one source primitive: kind 0, face 0, and the vest flag on the uniform's vest.
export function lookAttribute(g, materialName, sheetUV) {
  const out = new Uint8Array(g.attributes.position.count * 4);
  if (materialName === VEST.material && g.index && sheetUV) {
    const vest = islandsInside(g.index, sheetUV, VEST.box);
    for (let i = 0; i < vest.length; i++) out[i * 4 + 2] = vest[i] * 255;
  }
  return new THREE.Uint8BufferAttribute(out, 4, true);
}

const variants = new WeakMap(); // geometry -> Map(kind * FACE_COUNT + face -> variant)

// base with the given kind and face written into `look`; base itself for kind 0, face 0.
export function lookGeometry(base, kind = 0, face = 0) {
  const src = base.attributes.look;
  if (!src || (!kind && !face)) return base;
  let made = variants.get(base);
  if (!made) variants.set(base, made = new Map());
  const key = kind * FACE_COUNT + face;
  if (made.has(key)) return made.get(key);
  const g = new THREE.BufferGeometry(), look = new Uint8Array(src.array);
  for (let i = 0; i < look.length; i += 4) { look[i] = kind; look[i + 1] = face; }
  for (const name of Object.keys(base.attributes)) if (name !== 'look') g.setAttribute(name, base.attributes[name]);
  g.setAttribute('look', new THREE.Uint8BufferAttribute(look, 4, true));
  g.setIndex(base.index);
  g.boundingBox = base.boundingBox; g.boundingSphere = base.boundingSphere;
  g.userData = { ...base.userData, lookBase: base.userData.lookBase || base };
  made.set(key, g);
  return g;
}
