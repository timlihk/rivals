// Who a soldier is, beyond his team: the kind of enemy (kit colours, soldier_look_config.js KIT) and the man
// himself (which face, how faded his cloth is, whether he wears goggles, his vest and gloves). Both travel as one
// small per-vertex attribute, `look` (bytes: x kind index, y face number, z 1 on the load-bearing vest, w 1 on the
// head island and a half on the goggles), so every soldier still draws with the one shared material in one call.
// A variant geometry shares every other attribute with the geometry it is made from.
import * as THREE from 'three';
import { GOGGLES, HEADS, KIT, VEST } from './soldier_look_config.js';
import { KIND_BITS, kitBits } from './soldier_kit.js';

// A face number is head + HEAD_COUNT * outfit: which man, and one of 32 outfits (bits 0-1 the cloth shade, bit 2
// no goggles, bit 3 the second vest colour, bit 4 the plain helmet cover).
export const HEAD_COUNT = HEADS.slots.length + 1;
export const FACE_SHADES = 4;
export const OUTFITS = 32;
export const FACE_COUNT = HEAD_COUNT * OUTFITS;
export const headOf = (face) => face % HEAD_COUNT;
export function outfitOf(face) {
  const o = Math.floor(face / HEAD_COUNT) % OUTFITS;
  return { shade: o & 3, goggles: !(o & 4), vest: (o >> 3) & 1, helmet: (o >> 4) & 1, gloves: o & 1 };
}
export const LOOK_ISLAND = 255, LOOK_GOGGLES = 128; // the w byte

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

// The man the start menu shows in front of a map's still: a different one from map to map.
const MENU_MIX = 33; // chosen so the maps of today spread over the heads
export function menuFace(mapKey) {
  let h = 0;
  for (const ch of String(mapKey)) h = (Math.imul(h, MENU_MIX) + ch.codePointAt(0)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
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

// The base `look` attribute of one source primitive: kind 0, face 0, the vest flag on the uniform's vest and, on
// the head's primitive, the head island (its sheet box is HEADS.tile) and the goggles (everything else up high;
// the model is Z up).
export function lookAttribute(g, materialName, sheetUV, headMaterial = 'sm002_head') {
  const pos = g.attributes.position, out = new Uint8Array(pos.count * 4);
  if (materialName === headMaterial && g.index && sheetUV) {
    const vMax = HEADS.tile[1] / HEADS.tile[0];
    // the mouth's small islands start just above the box's lower edge: an island wholly in its last tenth is not the head
    const island = islandsInside(g.index, sheetUV, [0, 0, 1, vMax]), low = islandsInside(g.index, sheetUV, [0, vMax - 0.1, 1, vMax]);
    for (let i = 0; i < island.length; i++) out[i * 4 + 3] = island[i] && !low[i] ? LOOK_ISLAND : pos.getZ(i) > GOGGLES.above ? LOOK_GOGGLES : 0;
  }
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
  // the x byte: the kind in its low bits, the man's kit bits above them (src/soldier_kit.js)
  const x = kind | (kitBits(face, kind) << KIND_BITS);
  if (!src || (!x && !face)) return base;
  let made = variants.get(base);
  if (!made) variants.set(base, made = new Map());
  const key = kind * FACE_COUNT + face;
  if (made.has(key)) return made.get(key);
  const g = new THREE.BufferGeometry(), look = new Uint8Array(src.array);
  for (let i = 0; i < look.length; i += 4) { look[i] = x; look[i + 1] = face; }
  for (const name of Object.keys(base.attributes)) if (name !== 'look') g.setAttribute(name, base.attributes[name]);
  g.setAttribute('look', new THREE.Uint8BufferAttribute(look, 4, true));
  g.setIndex(base.index);
  g.boundingBox = base.boundingBox; g.boundingSphere = base.boundingSphere;
  g.userData = { ...base.userData, lookBase: base.userData.lookBase || base };
  made.set(key, g);
  return g;
}
