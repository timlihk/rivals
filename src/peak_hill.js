// The hillside of The Peak as one continuous heightfield (far builder: drawn only, no shadows): the ridge
// the play area sits on, the steep wooded north face with spurs and gullies falling to Central's waterfront,
// the summit massif behind the south-west, the south face to the sea and the ends of the island.
// peakHillY(x, z) is the single height source for the mesh, the woodland and the buildings standing on it.
import * as THREE from 'three';
import { fbm, ridged, smooth } from './peak_noise.js';
import { PEAK_HILL as H } from './peak_hill_config.js';

const lerp = (a, b, t) => a + (b - a) * t;

// Level of the terrace at the play edge nearest (x, z) (x, z clamped into the play rectangle).
function edgeLevel(x, z) {
  if (z <= -55) {
    if (x > -56 && x < -16) return -14; // the valley under the viaduct
    if (x > 47 && x < 63) return 10;    // the tram gorge
    return 15.2;
  }
  if (z >= 52) return -0.6;
  if (z >= 36) return x < -76 ? 3.4 : 7.4;
  if (z >= 26) return 7.4;
  if (z >= 10) return 11.4;
  return 15.2;
}

export function shoreZ(x) {
  return H.shoreZ + 55 * Math.sin(x * 0.0023 + 0.4) + 30 * Math.sin(x * 0.0061 + 1.3) + 14 * Math.sin(x * 0.017);
}

// The far field without the play area: ridge, summit, north and south faces, island ends.
function farField(x, z) {
  const ax = Math.abs(x);
  let y = H.ridgeY
    + 40 * Math.exp(-(((x + 150) / 230) ** 2 + ((z - 175) / 115) ** 2))   // summit behind the south-west
    + 72 * Math.exp(-(((x + 760) / 280) ** 2 + ((z - 30) / 210) ** 2))    // high west hill
    + 20 * Math.exp(-(((x - 420) / 230) ** 2 + ((z - 70) / 160) ** 2))    // east hill
    - 120 * smooth(500, 2300, ax);                                          // the ridge falls toward the island ends
  const dN = Math.max(0, -60 - z);
  if (dN > 0) {
    const t = Math.min(1, dN / H.northRun);
    const fall = 1 - Math.pow(1 - t, H.northPow);
    const spurAmp = H.spur * smooth(25, 230, dN) * (1 - smooth(700, H.northRun, dN));
    const spur = (fbm(x / 230 + 3.1, z / 430, 4) - 0.5) * 2;
    const gully = ridged(x / 120, z / 300, 3);
    y = lerp(y, H.landY, fall) + spurAmp * spur - spurAmp * 0.35 * gully;
  }
  const dS = z - (74 + H.southFrom);
  if (dS > 0) y = lerp(y, H.seaFloorY, Math.pow(Math.min(1, dS / H.southRun), 1.25));
  y = lerp(y, H.seaFloorY, smooth(H.islandHalfW - 500, H.islandHalfW + 150, ax));
  const land = z < -60 - H.northRun + 40 ? 0 : 1;
  const away = Math.max(dN, Math.abs(z - 20) - 60, ax - 110);
  y += land * H.rough * (ridged(x / 75, z / 75, 3) - 0.45) * smooth(30, 160, away) * (1 - 0.7 * smooth(350, 900, away));
  if (z < shoreZ(x)) y = Math.min(y, H.seaFloorY);
  // (round 7) on the island side of the shore no gully cuts below the waterfront land: the sea showed through as a
  // blue stream among Central's streets, seen from the tram overpass
  else if (z < -60 && ax < H.islandHalfW - 500) y = Math.max(y, H.landY);
  return y;
}

export function peakHillY(x, z) {
  const minX = -104, maxX = 104, maxZ = 74;
  const minZ = x >= -17 && x <= 17 ? -72 : -60;
  const cx = Math.max(minX, Math.min(maxX, x)), cz = Math.max(minZ, Math.min(maxZ, z));
  const edge = edgeLevel(cx, cz) - H.edgeSink;
  const dOut = Math.hypot(x - cx, z - cz);
  if (dOut < 1e-3) {
    if (x > -55 && x < -17 && z < -54 && z > -64) return -16;
    return edge;
  }
  return tramCut(x, z, lerp(edge, farField(x, z), smooth(0, H.blend, dOut)));
}

// The tram line runs in a cut: near it the hillside is pulled to a few metres above the track.
const TRACK = { z0: -26, z1: -240, y0: 15.9, slope: Math.tan((24 * Math.PI) / 180), depth: 6 };
function tramCut(x, z, y) {
  if (z > -56 || z < TRACK.z1 - 40) return y;
  const ty = TRACK.y0 - (TRACK.z0 - Math.max(z, TRACK.z1)) * TRACK.slope + TRACK.depth;
  const w = smooth(36, 10, Math.abs(x - H.gorgeX)) * smooth(TRACK.z1 - 40, TRACK.z1, z) * smooth(-56, -66, z);
  return lerp(y, ty, w);
}

// Share of urban waterfront land at (x, z): 1 on the flat reclaimed ground of Central.
export function urbanAt(x, z, y) {
  return (1 - smooth(H.landY + 2, H.landY + 9, y)) * (y > H.harbourY - 2 ? 1 : 0) * (z < -800 ? 1 : 0);
}

function lines(lo, hi, a, b) {
  const G = H.grid, out = [];
  const span = (p0, p1, step) => { if (p1 <= p0) return; const n = Math.max(1, Math.round((p1 - p0) / step)); for (let k = 0; k < n; k++) out.push(p0 + ((p1 - p0) * k) / n); };
  span(lo, a - G.midReach, G.far);
  span(a - G.midReach, a - G.nearReach, G.mid);
  span(a - G.nearReach, b + G.nearReach, G.near);
  span(b + G.nearReach, b + G.midReach, G.mid);
  span(b + G.midReach, hi, G.far);
  out.push(hi);
  return out;
}

function zLines() {
  const E = H.extent, G = H.grid, zs = lines(-900, E.z1, -80, 80).filter((z) => z >= -900);
  const head = [];
  for (let z = E.z0; z < -1000; z += G.coast) head.push(z);
  for (let z = -1000; z < -900; z += G.mid) head.push(z);
  return head.concat(zs);
}

function insidePlay(x, z) {
  return x > -102 && x < 102 && z > -55 && z < 72 && !(x > -55 && x < -17 && z < -54);
}
const inGorge = (x, z) => Math.abs(x - H.gorgeX) < H.gorgeHalf && z < -56 && z > -260;

function tint(x, z, y) {
  const patch = fbm(x / 160 + 7, z / 160 - 3, 3), fine = fbm(x / 38, z / 38, 2);
  const dry = smooth(0.55, 0.8, patch);
  const r = lerp(0.055, 0.115, dry) * (0.8 + 0.4 * fine);
  const g = lerp(0.095, 0.145, dry) * (0.8 + 0.4 * fine);
  const b = lerp(0.03, 0.045, dry) * (0.8 + 0.4 * fine);
  const low = smooth(-200, -360, y) * 0.15;
  return [r * (1 - low), g * (1 - low * 0.5), b];
}

export function hillGeometry() {
  const E = H.extent;
  const xs = lines(E.x0, E.x1, -112, 112), zs = zLines();
  const nx = xs.length, nz = zs.length;
  const pos = new Float32Array(nx * nz * 3), nor = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3);
  const land = new Float32Array(nx * nz);
  const ys = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = xs[i], z = zs[j], y = peakHillY(x, z);
    const e = Math.max(3, (xs[Math.min(i + 1, nx - 1)] - xs[Math.max(i - 1, 0)]) / 2);
    const dx = peakHillY(x + e, z) - peakHillY(x - e, z), dz = peakHillY(x, z + e) - peakHillY(x, z - e);
    const L = Math.hypot(dx, 2 * e, dz);
    pos.set([x, y, z], k * 3); nor.set([-dx / L, (2 * e) / L, -dz / L], k * 3);
    col.set(tint(x, z, y), k * 3); land[k] = urbanAt(x, z, y); ys[k] = y;
  }
  const idx = [];
  for (let j = 0; j + 1 < nz; j++) for (let i = 0; i + 1 < nx; i++) {
    const mx = (xs[i] + xs[i + 1]) / 2, mz = (zs[j] + zs[j + 1]) / 2;
    if (insidePlay(mx, mz) || inGorge(mx, mz)) continue;
    const a = j * nx + i, b = a + 1, c = a + nx + 1, d = a + nx;
    if (Math.max(ys[a], ys[b], ys[c], ys[d]) < H.seaFloorY + 0.5) continue;
    idx.push(a, c, b, a, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aLand', new THREE.BufferAttribute(land, 1));
  geo.setIndex(idx);
  return geo;
}
