// The site map the shared surface shaders read on Hillside School (the texture of src/namwai_site.js, baked
// here from the finished collider list): the ground height under each half-metre cell, beside every wall
// the height of its top, and the distance to the nearest solid base (contact AO & corner grime). Also bakes
// NW_FIELD (schoolField) with low-frequency wetness, macro mottle, medium breakup, and a feathered roof/canopy
// cover mask so rain & puddles stay outside covered roofs without evaluating multi-octave noise per pixel.
import * as THREE from 'three';
import { NW_SITE, NW_FIELD, SITE_CELL } from './namwai_site.js';
import { SC_PLAY, SC_Y, SC_BAND, SC_WELLS, SC_WELL_Z, SC_STAIRS, SC_STAIR, SC_RAMPS, SC_WALK, SC_LOOP, SC_COURT, SC_BRIDGE, SC_HALL, SC_TEACH, SC_ATRIUM, SC_PAVILION } from './school_config.js';

const RING = 0.6, AO_RING = 2.0, NONE = -50;
let schoolField = null;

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
const fbm2 = (x, z) => 0.62 * vnoise(x, z) + 0.28 * vnoise(x * 2.1 + 8, z * 2.1 + 8) + 0.10 * vnoise(x * 4.23 - 13, z * 4.23 - 13);

// Footprints of every roofed outdoor canopy & block interior [x0, x1, z0, z1] that shelters ground from rain.
const COVER_RECTS = (() => {
  const H = SC_HALL, [hx0, hx1, hz0] = H.rect, hd = H.doors, pd = H.porch.depth;
  const A = SC_ATRIUM, T = SC_TEACH.rect, P = SC_PAVILION.rect;
  const mirrorX = (r) => [-r[1], -r[0], r[2], r[3]];
  const porches = [
    [hd.north[0] - 0.8, hd.north[1] + 0.8, hz0 - pd, hz0],
    [hx1, hx1 + pd, hd.inside[0] - 0.8, hd.inside[1] + 0.8],
    [hx0 - pd, hx0, hd.outer[0] - 0.8, hd.outer[1] + 0.8],
  ];
  return [
    [SC_WALK.x[0], SC_WALK.x[1], SC_WALK.z[0], SC_WALK.z[1] + 0.4],
    SC_LOOP.canopy,
    [-SC_COURT.wallX, SC_COURT.wallX, SC_COURT.wallZ[0], SC_COURT.wallZ[1]],
    [SC_WELLS[0][0], SC_WELLS[0][1], SC_BRIDGE.z[0], SC_BRIDGE.z[1]],
    [SC_WELLS[1][0], SC_WELLS[1][1], SC_BRIDGE.z[0], SC_BRIDGE.z[1]],
    [A.northDoor[0] - 1.2, A.northDoor[1] + 1.2, A.rect[2] - 2.4, A.rect[2]],
    ...porches, ...porches.map(mirrorX),
    [T[0], T[1], T[2], T[3]], mirrorX([T[0], T[1], T[2], T[3]]),
    [A.rect[0], A.rect[1], A.rect[2], A.rect[3]],
    [P[0], P[1], P[2], P[3]], mirrorX([P[0], P[1], P[2], P[3]]),
    [H.rect[0], H.rect[1], H.rect[2], H.rect[3]], mirrorX([H.rect[0], H.rect[1], H.rect[2], H.rect[3]]),
  ];
})();

// Walking surface at (x, z) outdoors: the terrace, a light well, a stair flight or a ramp.
export function scGroundY(x, z) {
  for (const [sx, sz, y0, y1, w] of SC_STAIRS) {
    const len = ((y1 - y0) / SC_STAIR.rise) * SC_STAIR.run;
    if (Math.abs(x - sx) < w / 2 && z < sz && z > sz - len) return y0 + ((sz - z) / len) * (y1 - y0);
  }
  for (const r of SC_RAMPS) {
    const t = ((x - r.x) * (r.dir === '+x' ? 1 : -1)) / r.len;
    if (Math.abs(z - r.z) < r.w / 2 && t > 0 && t < 1) return SC_Y.low + t * (SC_Y.court - SC_Y.low);
  }
  if (z < SC_BAND.N[1]) return SC_Y.top;
  if (z < SC_BAND.M[1]) return SC_WELLS.some(([a, c]) => Math.abs(x) > a && Math.abs(x) < c) && z > SC_WELL_Z[0] ? SC_Y.court : SC_Y.mid;
  return z < SC_BAND.S1[1] ? SC_Y.court : SC_Y.low;
}

export function bakeSchoolSite(colliders) {
  const c = SITE_CELL, x0 = SC_PLAY.minX - 4, z0 = SC_PLAY.minZ - 4, W = Math.round((SC_PLAY.maxX - x0 + 4) / c), H = Math.round((SC_PLAY.maxZ - z0 + 4) / c);
  const top = new Float32Array(W * H).fill(NONE), dist = new Float32Array(W * H).fill(AO_RING);
  const gndY = new Float32Array(W * H), half = THREE.DataUtils.toHalfFloat;
  const data = new Uint16Array(W * H * 4), fdata = new Uint8Array(W * H * 4);
  const cell = (v, o, n) => Math.max(0, Math.min(n - 1, Math.floor((v - o) / c)));
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) gndY[j * W + i] = scGroundY(x0 + (i + 0.5) * c, z0 + (j + 0.5) * c);
  for (let pass = 0; pass < 2; pass++) for (const k of colliders) { // twice: a parapet stands on the wall below it
    if (k.bulletPass || k.maxY - k.minY < 0.35) continue;
    const j0 = cell(k.minZ - AO_RING, z0, H), j1 = cell(k.maxZ + AO_RING, z0, H);
    const i0 = cell(k.minX - AO_RING, x0, W), i1 = cell(k.maxX + AO_RING, x0, W);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = x0 + (i + 0.5) * c, z = z0 + (j + 0.5) * c, q = j * W + i, gy = gndY[q];
      if (x > k.minX && x < k.maxX && z > k.minZ && z < k.maxZ) continue;
      const dx = Math.max(k.minX - x, 0, x - k.maxX), dz = Math.max(k.minZ - z, 0, z - k.maxZ), d = Math.hypot(dx, dz);
      if (d <= RING && k.maxY > top[q] && (k.minY < gy + 1 || k.minY < top[q] + 0.1)) top[q] = k.maxY;
      if (d < dist[q] && k.maxY > gy + 0.15 && k.minY < gy + 1.2) dist[q] = d;
    }
  }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const q = j * W + i, wx = x0 + (i + 0.5) * c, wz = z0 + (j + 0.5) * c;
    data[q * 4] = half(gndY[q]); data[q * 4 + 1] = half(top[q]); data[q * 4 + 3] = half(Math.min(1, dist[q] / AO_RING));
    const low = 0.62 * vnoise(wx * 0.13 + 3.1, wz * 0.13 + 7.4) + 0.28 * vnoise(wx * 0.37 + 1.7, wz * 0.37 - 2.3) + 0.10 * vnoise(wx * 0.95, wz * 0.95);
    const mac = fbm2(wx * 0.42 + 4.3, wz * 0.42 + 1.9), med = fbm2(wx * 1.15 - 2.1, wz * 1.15 + 5.3);
    let cov = 0;
    for (const r of COVER_RECTS) {
      const inD = Math.min(wx - r[0], r[1] - wx, wz - r[2], r[3] - wz);
      if (inD > 0) cov = Math.max(cov, smooth(0, 1.5, inD));
    }
    fdata[q * 4] = Math.round(Math.min(1, Math.max(0, low)) * 255);
    fdata[q * 4 + 1] = Math.round(Math.min(1, Math.max(0, mac)) * 255);
    fdata[q * 4 + 2] = Math.round(Math.min(1, Math.max(0, med)) * 255);
    fdata[q * 4 + 3] = Math.round(cov * 255);
  }
  const site = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  site.magFilter = site.minFilter = THREE.LinearFilter; site.needsUpdate = true;
  NW_SITE.nwSite.value?.dispose();
  NW_SITE.nwSite.value = site;
  NW_SITE.nwSiteXf.value.set(x0, z0, 1 / (W * c), 1 / (H * c));
  const fieldTex = new THREE.DataTexture(fdata, W, H, THREE.RGBAFormat);
  fieldTex.magFilter = fieldTex.minFilter = THREE.LinearFilter; fieldTex.needsUpdate = true;
  schoolField?.dispose();
  schoolField = fieldTex;
  NW_FIELD.nwField.value = fieldTex;
}
