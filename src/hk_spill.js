// Light that Central's trading shops throw onto the pavement in front of them: a small map of warm pools,
// one per lit window (src/hk_shops.js adds them as it walks the bays), read by the ground materials
// (src/hk_materials.js). Keyed by position, so building the map twice adds nothing twice.
import * as THREE from 'three';
import { HK_BOUNDS as B } from './hk_config.js';

const PAD = 5, STEP = 0.5, X0 = B.minX - PAD, Z0 = B.minZ - PAD, NX = Math.ceil((B.maxX - B.minX + 2 * PAD) / STEP), NZ = Math.ceil((B.maxZ - B.minZ + 2 * PAD) / STEP);
export const SPILL_XF = [X0, Z0, 1 / (NX * STEP), 1 / (NZ * STEP)];
const pools = new Map();
let tex = null, dirty = false;
export const spillU = { hkSpill: { value: null } };

// A window at (x, z) on a wall whose outward normal is (nx, nz), `half` metres to each side, glowing rgb.
export function addSpill(x, z, nx, nz, half, rgb) {
  const key = Math.round(x * 4) + ',' + Math.round(z * 4);
  if (pools.has(key)) return;
  pools.set(key, [x, z, nx, nz, half, rgb]); dirty = true;
}
// A doorway at (x, z) in a wall facing (nx, nz): the dark patch feet leave in front of it (the map's alpha).
const wear = new Map();
export function addWear(x, z, nx, nz) {
  const key = Math.round(x * 4) + ',' + Math.round(z * 4);
  if (!wear.has(key)) { wear.set(key, [x, z, nx, nz]); dirty = true; }
}
export function wearData() {
  const d = new Float32Array(NX * NZ);
  for (const [x, z, nx, nz] of wear.values()) for (let k = -5; k <= 5; k++) for (let i = -5; i <= 5; i++) {
    const ci = Math.floor((x - X0) / STEP) + i, ck = Math.floor((z - Z0) / STEP) + k;
    if (ci < 0 || ck < 0 || ci >= NX || ck >= NZ) continue;
    const px = X0 + (ci + 0.5) * STEP - x, pz = Z0 + (ck + 0.5) * STEP - z, out = px * nx + pz * nz, along = Math.abs(px * nz - pz * nx);
    if (out < -0.3) continue;
    d[ck * NX + ci] = Math.max(d[ck * NX + ci], Math.max(0, 1 - along / 1.3) * Math.max(0, 1 - Math.max(out, 0) / 1.6));
  }
  return d;
}
const edges = new Map(), discs = new Map();
export function addContactEdge(x0, z0, x1, z1, width = 0.85, strength = 0.5) {
  const key = Math.round(x0 * 2) + ',' + Math.round(z0 * 2) + ':' + Math.round(x1 * 2) + ',' + Math.round(z1 * 2);
  if (!edges.has(key)) { edges.set(key, [x0, z0, x1, z1, width, strength]); dirty = true; }
}
export function addContactDisc(x, z, radius = 0.75, strength = 0.55) {
  const key = Math.round(x * 4) + ',' + Math.round(z * 4);
  if (!discs.has(key)) { discs.set(key, [x, z, radius, strength]); dirty = true; }
}
export function contactData() {
  const d = new Float32Array(NX * NZ);
  for (const [x0, z0, x1, z1, w, str] of edges.values()) {
    const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz;
    if (l2 < 1e-4) continue;
    const i0 = Math.max(0, Math.floor((Math.min(x0, x1) - w - X0) / STEP)), i1 = Math.min(NX - 1, Math.ceil((Math.max(x0, x1) + w - X0) / STEP));
    const k0 = Math.max(0, Math.floor((Math.min(z0, z1) - w - Z0) / STEP)), k1 = Math.min(NZ - 1, Math.ceil((Math.max(z0, z1) + w - Z0) / STEP));
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
      const px = X0 + (i + 0.5) * STEP, pz = Z0 + (k + 0.5) * STEP;
      const t = Math.max(0, Math.min(1, ((px - x0) * dx + (pz - z0) * dz) / l2));
      const dist = Math.hypot(px - (x0 + dx * t), pz - (z0 + dz * t));
      if (dist < w) d[k * NX + i] = Math.max(d[k * NX + i], str * (1 - dist / w) ** 1.6);
    }
  }
  for (const [x, z, r, str] of discs.values()) {
    const i0 = Math.max(0, Math.floor((x - r - X0) / STEP)), i1 = Math.min(NX - 1, Math.ceil((x + r - X0) / STEP));
    const k0 = Math.max(0, Math.floor((z - r - Z0) / STEP)), k1 = Math.min(NZ - 1, Math.ceil((z + r - Z0) / STEP));
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
      const dist = Math.hypot(X0 + (i + 0.5) * STEP - x, Z0 + (k + 0.5) * STEP - z);
      if (dist < r) d[k * NX + i] = Math.max(d[k * NX + i], str * (1 - dist / r) ** 1.6);
    }
  }
  return d;
}
export function spillData() {
  const d = new Float32Array(NX * NZ * 3);
  for (const [x, z, nx, nz, half, rgb] of pools.values()) {
    const i0 = Math.max(0, Math.floor((x - X0 - 7) / STEP)), i1 = Math.min(NX - 1, Math.ceil((x - X0 + 7) / STEP)), k0 = Math.max(0, Math.floor((z - Z0 - 7) / STEP)), k1 = Math.min(NZ - 1, Math.ceil((z - Z0 + 7) / STEP));
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
      const px = X0 + (i + 0.5) * STEP - x, pz = Z0 + (k + 0.5) * STEP - z, out = px * nx + pz * nz, along = Math.abs(px * nz - pz * nx);
      if (out < -0.3 || out > 6.5 || along > half + 3) continue;
      const side = along < half ? 1 : Math.max(0, 1 - (along - half) / 3), w = side * side * Math.exp(-Math.max(out, 0) / 1.9) * Math.min(1, (out + 0.3) / 0.6);
      const o = (k * NX + i) * 3;
      d[o] += rgb[0] * w; d[o + 1] += rgb[1] * w; d[o + 2] += rgb[2] * w;
    }
  }
  return d;
}
export function spillTexture() {
  if (tex && !dirty) return tex;
  const f = spillData(), w = wearData(), c = contactData(), d = new Uint8Array(NX * NZ * 4);
  for (let i = 0; i < NX * NZ; i++) for (let j = 0; j < 3; j++) d[i * 4 + j] = Math.min(255, Math.round(f[i * 3 + j] * 255));
  for (let i = 0; i < NX * NZ; i++) d[i * 4 + 3] = Math.round(Math.max(w[i], c[i]) * 255);
  if (tex) tex.dispose();
  tex = new THREE.DataTexture(d, NX, NZ, THREE.RGBAFormat);
  tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
  dirty = false; spillU.hkSpill.value = tex;
  return tex;
}
