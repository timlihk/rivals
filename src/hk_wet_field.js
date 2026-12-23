// Baked static world-space wetness, macro variation and wheel-track field for Hong Kong Central.
// Evaluated once at map load into a 256x256 RGBA8 texture (~0.7 m/texel) so ground shaders replace
// multi-octave per-pixel FBM noise with a single bilinear texture lookup.
import * as THREE from 'three';
import { HK_BOUNDS as B, HK_STREET as S } from './hk_config.js';

const PAD = 16;
const X0 = B.minX - PAD, Z0 = B.minZ - PAD;
const W = (B.maxX - B.minX) + 2 * PAD, D = (B.maxZ - B.minZ) + 2 * PAD;
export const WET_RES = 256;
export const WET_XF = Object.freeze([X0, Z0, 1 / W, 1 / D]);
export const wetFieldU = { hkWetMap: { value: null } };

let cached = null;

function hash2(ix, iz) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise2(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm2(x, z, octaves = 3) {
  let sum = 0, amp = 0.5, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2(x, z);
    norm += amp;
    x = x * 2.03 + 11.7; z = z * 2.01 - 7.3;
    amp *= 0.5;
  }
  return sum / norm;
}

export function kerbDist(x, z) {
  const dn = S.dvrc.northKerb, ds = S.dvrc.southKerb;
  const iw = S.iceHouse.westKerb, ie = S.iceHouse.eastKerb;
  if (x < ie + 0.2 && z < dn) return Math.max(0, Math.min(x - iw, ie - x));
  if (z > dn - 0.2 && z < ds + 0.2) return Math.max(0, Math.min(z - dn, ds - z));
  return Math.min(4, Math.abs(z - S.chater.southKerb));
}

// Pure evaluation at world (x, z) -> [waterLevel, macro, tyreDry, grain] in [0, 1].
export function sampleWetFields(x, z) {
  const sag = 0.62 * fbm2(x * 0.082 + 1.7, z * 0.082 + 9.2, 3) + 0.38 * fbm2(x * 0.28 + 5.1, z * 0.28 - 3.4, 2);
  const kd = kerbDist(x, z);
  const gutter = Math.exp(-kd * 1.45);
  const dn = S.dvrc.northKerb, ds = S.dvrc.southKerb;
  const onDvrc = z >= dn && z <= ds ? 1 : 0;
  // Gentle road crown away from kerbs and tram flangeways
  const railDip = onDvrc * Math.exp(-Math.min(Math.abs(z - 31.9), Math.abs(z - 34.3)) * 1.4);
  const camber = onDvrc * (0.045 * Math.sin(Math.min(1, Math.max(0, (z - dn) / (ds - dn))) * Math.PI) - 0.14 * railDip);
  const waterLevel = Math.min(1, Math.max(0, 0.14 + 0.72 * sag - 0.24 * gutter + camber));

  const macro = fbm2(x * 0.052 + 3.1, z * 0.052 + 7.7, 3);

  // Traffic tyre paths along Des Voeux Rd and Ice House St
  const ns = x < S.iceHouse.eastKerb + 0.2 && z < dn;
  const laneCoord = ns ? x : z;
  const alongCoord = ns ? z : x;
  const cy = (laneCoord - 0.35) / 3.35;
  const tyD = Math.abs((Math.abs(cy - Math.floor(cy) - 0.5) * 3.35) - 0.84) + 0.1 * (noise2(alongCoord * 0.11, Math.floor(cy)) - 0.5);
  const t = Math.min(1, Math.max(0, (tyD - 0.1) / 0.2));
  const tyreDry = (1 - t * t * (3 - 2 * t)) * (0.55 + 0.45 * noise2(alongCoord * 0.35, laneCoord * 1.4));

  const grain = fbm2(x * 0.52 - 2.3, z * 0.52 + 4.9, 2);
  return [waterLevel, macro, tyreDry, grain];
}

// Zero-allocation point query for footstep puddle detection: writes { level, tyre, grain }.
export function hkWetPoint(x, z, out) {
  if (cached && cached.image && cached.image.data) {
    const data = cached.image.data;
    const u = Math.max(0, Math.min(WET_RES - 1, (x - X0) / W * WET_RES - 0.5));
    const v = Math.max(0, Math.min(WET_RES - 1, (z - Z0) / D * WET_RES - 0.5));
    const i0 = Math.floor(u), j0 = Math.floor(v);
    const i1 = Math.min(WET_RES - 1, i0 + 1), j1 = Math.min(WET_RES - 1, j0 + 1);
    const tx = u - i0, tz = v - j0;
    const o00 = (j0 * WET_RES + i0) * 4, o10 = (j0 * WET_RES + i1) * 4;
    const o01 = (j1 * WET_RES + i0) * 4, o11 = (j1 * WET_RES + i1) * 4;
    const bilerp = (ch) => {
      const a = data[o00 + ch] + (data[o10 + ch] - data[o00 + ch]) * tx;
      const b = data[o01 + ch] + (data[o11 + ch] - data[o01 + ch]) * tx;
      return (a + (b - a) * tz) / 255;
    };
    out.level = bilerp(0);
    out.tyre = bilerp(2);
    out.grain = bilerp(3);
    return out;
  }
  const sag = 0.62 * fbm2(x * 0.082 + 1.7, z * 0.082 + 9.2, 3) + 0.38 * fbm2(x * 0.28 + 5.1, z * 0.28 - 3.4, 2);
  const kd = kerbDist(x, z);
  const gutter = Math.exp(-kd * 1.45);
  const dn = S.dvrc.northKerb, ds = S.dvrc.southKerb;
  const onDvrc = z >= dn && z <= ds ? 1 : 0;
  const railDip = onDvrc * Math.exp(-Math.min(Math.abs(z - 31.9), Math.abs(z - 34.3)) * 1.4);
  const camber = onDvrc * (0.045 * Math.sin(Math.min(1, Math.max(0, (z - dn) / (ds - dn))) * Math.PI) - 0.14 * railDip);
  out.level = Math.min(1, Math.max(0, 0.14 + 0.72 * sag - 0.24 * gutter + camber));
  const ns = x < S.iceHouse.eastKerb + 0.2 && z < dn;
  const laneCoord = ns ? x : z, alongCoord = ns ? z : x;
  const cy = (laneCoord - 0.35) / 3.35;
  const tyD = Math.abs((Math.abs(cy - Math.floor(cy) - 0.5) * 3.35) - 0.84) + 0.1 * (noise2(alongCoord * 0.11, Math.floor(cy)) - 0.5);
  const t = Math.min(1, Math.max(0, (tyD - 0.1) / 0.2));
  out.tyre = (1 - t * t * (3 - 2 * t)) * (0.55 + 0.45 * noise2(alongCoord * 0.35, laneCoord * 1.4));
  out.grain = fbm2(x * 0.52 - 2.3, z * 0.52 + 4.9, 2);
  return out;
}

export function wetFieldTexture() {
  if (cached) { wetFieldU.hkWetMap.value = cached; return cached; }
  const data = new Uint8Array(WET_RES * WET_RES * 4);
  for (let k = 0; k < WET_RES; k++) {
    const z = Z0 + ((k + 0.5) / WET_RES) * D;
    for (let i = 0; i < WET_RES; i++) {
      const x = X0 + ((i + 0.5) / WET_RES) * W;
      const [r, g, b, a] = sampleWetFields(x, z);
      const o = (k * WET_RES + i) * 4;
      data[o] = Math.round(r * 255);
      data[o + 1] = Math.round(g * 255);
      data[o + 2] = Math.round(b * 255);
      data[o + 3] = Math.round(a * 255);
    }
  }
  const tex = new THREE.DataTexture(data, WET_RES, WET_RES, THREE.RGBAFormat);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  cached = tex;
  wetFieldU.hkWetMap.value = tex;
  return tex;
}
