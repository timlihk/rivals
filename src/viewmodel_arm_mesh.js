// The first-person arm mesh (assets/hands/arm_mesh.js, built by tools/handsreal/prep.py): gloved hand, cuff and
// sleeve in one skin. Unpacks the left arm once and mirrors it for the right.
import * as THREE from 'three';
import { gunzipSync } from 'three/addons/libs/fflate.module.js';
import { ARM_MESH } from '../assets/hands/arm_mesh.js';

// Bone order of the skin weights. Every digit: proximal, middle, distal, then one helper per joint that takes half
// of the joint's turn, so a closed knuckle keeps its volume.
export const ARM_BONES = Object.freeze({ root: 0, fore: 1, upper: 2, wrist: 3, elbow: 4, digits: 5, perDigit: 6, count: 35 });
export const ARM_RIG = ARM_MESH.rig;

const base64Bytes = (text) => (Uint8Array.fromBase64 ? Uint8Array.fromBase64(text) : Uint8Array.from(atob(text), (c) => c.charCodeAt(0)));

let columns = null;
function unpack() {
  if (columns) return columns;
  const { verts, tris, data } = ARM_MESH, raw = gunzipSync(base64Bytes(data));
  let at = 0;
  const take = (Type, count, width) => {
    const src = new Type(raw.buffer.slice(raw.byteOffset + at, raw.byteOffset + at + count * width * Type.BYTES_PER_ELEMENT));
    at += src.byteLength;
    const out = new Type(src.length);
    for (let c = 0; c < width; c++) for (let i = 0; i < count; i++) out[i * width + c] = src[c * count + i];
    return out;
  };
  columns = { pos: take(Int16Array, verts, 3), nrm: take(Int16Array, verts, 3), uv: take(Uint16Array, verts, 2), tri: take(Uint16Array, tris, 3),
    bone: take(Uint8Array, verts, 4), weight: take(Uint8Array, verts, 4), cloth: take(Uint8Array, verts, 1) };
  return columns;
}

// Middle lines (v) of the sleeve and the cuff in the maps, left and right of u = split. The right sleeve is laid out
// upside down about them, so the camouflage of the two arms does not mirror when they lie side by side.
const FLIP = { split: 0.83, sleeve: 0.7285, cuff: 0.8 };
function sleeveUv(c, n) {
  const uv = Uint16Array.from(c.uv);
  for (let i = 0; i < n; i++) {
    if (!c.cloth[i]) continue;
    const mid = uv[i * 2] < FLIP.split * 65535 ? FLIP.sleeve : FLIP.cuff;
    uv[i * 2 + 1] = Math.min(65535, Math.max(0, Math.round(2 * mid * 65535 - uv[i * 2 + 1])));
  }
  return uv;
}

const cache = {};
// Geometry in the canonical hand frame (viewmodel_hand.js), metres. ts: thumb side, +1 or -1.
export function armGeometry(ts) {
  if (cache[ts]) return cache[ts];
  const c = unpack(), n = ARM_MESH.verts, k = ARM_MESH.span / 32767;
  const pos = new Float32Array(n * 3), nrm = Int16Array.from(c.nrm), index = Uint16Array.from(c.tri);
  for (let i = 0; i < n * 3; i++) pos[i] = c.pos[i] * k * (i % 3 === 0 ? ts : 1);
  if (ts < 0) {
    for (let i = 0; i < n * 3; i += 3) nrm[i] = -nrm[i];
    for (let i = 0; i < index.length; i += 3) { index[i + 1] = c.tri[i + 2]; index[i + 2] = c.tri[i + 1]; }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3, true));
  geo.setAttribute('uv', new THREE.BufferAttribute(ts < 0 ? sleeveUv(c, n) : c.uv, 2, true));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(c.bone, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(c.weight, 4, true));
  geo.setAttribute('cloth', new THREE.BufferAttribute(c.cloth, 1, true));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  cache[ts] = geo;
  return geo;
}
