// Site maps of the Nam Wai play area, baked once per map build from the layout: where the ground is,
// how high the wall above a point reaches, how bare the earth is and how near the next house stands.
// Every Nam Wai surface shader reads them (src/namwai_surface.js), so stains, splash zones, moss and
// reflections are placed in world space from the real geometry instead of being painted per face.
import * as THREE from 'three';
import { distToPolyline, pointInPoly, extent } from './namwai_geo.js';
import { NW_PROPS } from './namwai_props_tune.js';
import { NW_SUN } from './namwai_sky.js';

export const SITE_CELL = 0.5;
// nwSite: R ground height, G top of the wall standing here (-50: none), B bare earth 0..1, A distance
// to the nearest house / 4 m.
export const NW_SITE = {
  nwSite: { value: null }, nwSiteXf: { value: new THREE.Vector4(0, 0, 1, 1) },
};
const dummyField = new THREE.DataTexture(new Uint8Array([128, 128, 128, 0]), 1, 1, THREE.RGBAFormat);
dummyField.needsUpdate = true;
// nwField (baked once at load): R wetness dip scalar, G macro mottle, B medium breakup, A static house shade mask.
export const NW_FIELD = { nwField: { value: dummyField } };

const half = THREE.DataUtils.toHalfFloat;
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const fract = (x) => x - Math.floor(x);
const hash2 = (x, y) => {
  const qx = fract(x * 0.1031), qy = fract(y * 0.11369), qz = fract(x * 0.13787);
  const d = qx * (qy + 19.19) + qy * (qz + 19.19) + qz * (qx + 19.19);
  return fract((qx + d + qy + d) * (qz + d));
};
const vnoise = (x, z) => {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return (a + (b - a) * ux) + ((c + (d - c) * ux) - (a + (b - a) * ux)) * uz;
};
const fbm2 = (x, z) => 0.56 * vnoise(x, z) + 0.28 * vnoise(x * 2.1 + 8, z * 2.1 + 8) + 0.16 * vnoise(x * 4.23 - 13, z * 4.23 - 13);

// L: village layout; tops: Map(house -> y of the top of its walls).
export function bakeSite(L, tops) {
  const g = L.ground, c = SITE_CELL, x0 = g.x0, z0 = g.z0, W = Math.round(g.nx * g.cell / c), H = Math.round(g.nz * g.cell / c);
  const top = new Float32Array(W * H).fill(-50), dist = new Float32Array(W * H).fill(4), bare = new Float32Array(W * H);
  const cellOf = (v, o, n) => Math.max(0, Math.min(n - 1, Math.floor((v - o) / c)));
  for (const h of L.houses) {
    const e = extent(h.pts), loop = [...h.pts, h.pts[0]], t = tops.get(h) ?? -50;
    const i0 = cellOf(e.x0 - 4.5, x0, W), i1 = cellOf(e.x1 + 4.5, x0, W), j0 = cellOf(e.z0 - 4.5, z0, H), j1 = cellOf(e.z1 + 4.5, z0, H);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = x0 + (i + 0.5) * c, z = z0 + (j + 0.5) * c, q = j * W + i;
      const inside = pointInPoly(h.pts, x, z), d = inside ? 0 : distToPolyline(loop, x, z);
      if (d < dist[q]) dist[q] = d;
      if (d < 1.1 && t > top[q]) top[q] = t;
    }
  }
  // plot walls count as "near a house" too (not as a wall top): worn earth, weeds and grime gather at their feet
  for (const w of NW_PROPS.wall) {
    const ax = w.ax === 'x', seg = ax ? [[w.a0, w.at], [w.a1, w.at]] : [[w.at, w.a0], [w.at, w.a1]];
    const i0 = cellOf(seg[0][0] - 4.5, x0, W), i1 = cellOf(seg[1][0] + 4.5, x0, W), j0 = cellOf(seg[0][1] - 4.5, z0, H), j1 = cellOf(seg[1][1] + 4.5, z0, H);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const q = j * W + i, d = Math.max(0, distToPolyline(seg, x0 + (i + 0.5) * c, z0 + (j + 0.5) * c) - 0.12);
      if (d < dist[q]) dist[q] = d;
    }
  }
  const way = new Float32Array(W * H).fill(9);
  for (const r of L.routes) {
    const e = extent(r.pts), pad = r.width / 2 + 4;
    const i0 = cellOf(e.x0 - pad, x0, W), i1 = cellOf(e.x1 + pad, x0, W), j0 = cellOf(e.z0 - pad, z0, H), j1 = cellOf(e.z1 + pad, z0, H);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const q = j * W + i, d = distToPolyline(r.pts, x0 + (i + 0.5) * c, z0 + (j + 0.5) * c) - r.width / 2;
      if (d < way[q]) way[q] = d;
    }
  }
  for (let q = 0; q < W * H; q++) bare[q] = Math.max(1 - smooth(0.2, 2.6, way[q]), 1 - smooth(0.4, 2.2, dist[q]));
  const data = new Uint16Array(W * H * 4);
  const fdata = new Uint8Array(W * H * 4);
  const shHor = Math.hypot(NW_SUN.x, NW_SUN.z) || 1;
  const sunUx = NW_SUN.x / shHor, sunUz = NW_SUN.z / shHor, sunSlope = NW_SUN.y / shHor;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const q = j * W + i, wx = x0 + (i + 0.5) * c, wz = z0 + (j + 0.5) * c, gy = g.heightAt(wx, wz);
    data[q * 4] = half(gy);
    data[q * 4 + 1] = half(top[q]); data[q * 4 + 2] = half(bare[q]); data[q * 4 + 3] = half(dist[q] / 4);
    const dip = 0.60 * vnoise(wx * 0.085 + 3.1, wz * 0.085 + 7.4) + 0.28 * vnoise(wx * 0.27 + 1.7, wz * 0.27 - 2.3) + 0.12 * vnoise(wx * 0.85, wz * 0.85);
    const mac = fbm2(wx * 0.35 + 4.3, wz * 0.35 + 1.9);
    const med = fbm2(wx * 1.15 - 2.1, wz * 1.15 + 5.3);
    let hits = 0;
    for (let s = 1; s <= 8; s++) {
      const sd = s * 2.8, si = cellOf(wx + sunUx * sd, x0, W), sj = cellOf(wz + sunUz * sd, z0, H);
      if (top[sj * W + si] > gy + sd * sunSlope) hits++;
    }
    const shade = Math.min(1, hits * 0.45);
    fdata[q * 4] = Math.round(Math.min(1, Math.max(0, dip)) * 255);
    fdata[q * 4 + 1] = Math.round(Math.min(1, Math.max(0, mac)) * 255);
    fdata[q * 4 + 2] = Math.round(Math.min(1, Math.max(0, med)) * 255);
    fdata[q * 4 + 3] = Math.round(shade * 255);
  }
  const site = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  site.magFilter = site.minFilter = THREE.LinearFilter; site.needsUpdate = true;
  NW_SITE.nwSite.value?.dispose();
  NW_SITE.nwSite.value = site;
  NW_SITE.nwSiteXf.value.set(x0, z0, 1 / (W * c), 1 / (H * c));
  const fieldTex = new THREE.DataTexture(fdata, W, H, THREE.RGBAFormat);
  fieldTex.magFilter = fieldTex.minFilter = THREE.LinearFilter; fieldTex.needsUpdate = true;
  if (NW_FIELD.nwField.value && NW_FIELD.nwField.value !== dummyField) NW_FIELD.nwField.value.dispose();
  NW_FIELD.nwField.value = fieldTex;
  const at = (arr) => (x, z) => arr[cellOf(z, z0, H) * W + cellOf(x, x0, W)];
  return { W, H, bareAt: at(bare), distAt: at(dist), wayAt: at(way) };
}
