// Where dust and dirt settle: a top-down map of how close each spot of paving is to something standing on it
// (walls, steps, crates, stalls, cars), measured from the map's own collider boxes when the town is built.
// The paving program reads it for drifted dirt and the soft dark at the foot of things. One RGBA8 texture: red
// is this map; green and blue carry the ground's level and the sun's shade for the wet paving (src/town_wet.js).
import * as THREE from 'three';
import { groundFields } from './town_wet.js';

const SETTLE = { cell: 0.2, reach: 1.4, minTop: 0.3, maxFoot: 0.25, minSize: 0.2 };
export const settleU = { townSettle: { value: null }, townSettleBox: { value: new THREE.Vector4(0, 0, 1, 1) } };

// Two-pass chamfer distance (in cells) from the occupied cells, clamped at `far`.
function distances(solid, w, h, far) {
  const d = new Float32Array(w * h), D = Math.SQRT2;
  for (let i = 0; i < d.length; i++) d[i] = solid[i] ? 0 : far;
  const relax = (i, x, y, dx, dy, cost) => {
    const u = x + dx, v = y + dy;
    if (u < 0 || v < 0 || u >= w || v >= h) return;
    const c = d[v * w + u] + cost;
    if (c < d[i]) d[i] = c;
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    relax(i, x, y, -1, 0, 1); relax(i, x, y, 0, -1, 1); relax(i, x, y, -1, -1, D); relax(i, x, y, 1, -1, D);
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x;
    relax(i, x, y, 1, 0, 1); relax(i, x, y, 0, 1, 1); relax(i, x, y, 1, 1, D); relax(i, x, y, -1, 1, D);
  }
  return d;
}

// bounds: { minX, maxX, minZ, maxZ }. Returns the bytes (1 = touching, 0 = `reach` metres clear) and the grid size.
export function settleField(colliders, bounds) {
  const S = SETTLE, w = Math.ceil((bounds.maxX - bounds.minX) / S.cell), h = Math.ceil((bounds.maxZ - bounds.minZ) / S.cell);
  const solid = new Uint8Array(w * h);
  for (const c of colliders) {
    if (c.minY > S.maxFoot || c.maxY < S.minTop || c.minY < -1) continue;
    if (c.maxX - c.minX < S.minSize && c.maxZ - c.minZ < S.minSize) continue;
    const x0 = Math.max(0, Math.floor((c.minX - bounds.minX) / S.cell)), x1 = Math.min(w - 1, Math.floor((c.maxX - bounds.minX) / S.cell));
    const z0 = Math.max(0, Math.floor((c.minZ - bounds.minZ) / S.cell)), z1 = Math.min(h - 1, Math.floor((c.maxZ - bounds.minZ) / S.cell));
    for (let z = z0; z <= z1; z++) solid.fill(1, z * w + x0, z * w + x1 + 1);
  }
  const far = S.reach / S.cell, d = distances(solid, w, h, far), bytes = new Uint8Array(w * h);
  for (let i = 0; i < bytes.length; i++) bytes[i] = Math.round(255 * (1 - d[i] / far));
  return { bytes, w, h };
}

export function settleTexture(colliders, bounds) {
  const { bytes, w, h } = settleField(colliders, bounds);
  settleU.townSettle.value?.dispose();
  const { level, shade } = groundFields(colliders, bounds, w, h, SETTLE.cell), rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < bytes.length; i++) { rgba[i * 4] = bytes[i]; rgba[i * 4 + 1] = level[i]; rgba[i * 4 + 2] = shade[i]; rgba[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(rgba, w, h, THREE.RGBAFormat);
  t.name = 'Old Town settled dirt';
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  settleU.townSettle.value = t;
  settleU.townSettleBox.value.set(bounds.minX, bounds.minZ, 1 / (w * SETTLE.cell), 1 / (h * SETTLE.cell));
  return t;
}
