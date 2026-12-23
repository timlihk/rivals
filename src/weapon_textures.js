// Small procedural textures for the weapons and arms (generated once at start-up):
//  - detail map (tileable, linear): R fine grain, G scratches, B wear blotches, A stipple height
//  - light digital camo for the sleeves, a woven-fabric normal map and a glove base colour
import * as THREE from 'three';
import { Noise2D, makeRng } from './textures.js';

function dataTex(data, N, srgb, repeat = 1) {
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.repeat.set(repeat, repeat);
  t.needsUpdate = true;
  return t;
}

// Thin random scratches and short handling scuffs drawn into a float buffer (wrapping at the edges).
function scratches(N, count, seed) {
  const buf = new Float32Array(N * N), rnd = makeRng(seed);
  const put = (x, y, v) => {
    const xi = ((Math.round(x) % N) + N) % N, yi = ((Math.round(y) % N) + N) % N;
    const i = yi * N + xi; if (v > buf[i]) buf[i] = v;
  };
  for (let s = 0; s < count; s++) {
    let x = rnd() * N, y = rnd() * N;
    const a = rnd() * Math.PI, scuff = s % 5 === 0;
    const len = scuff ? 12 + rnd() * 26 : 10 + rnd() * rnd() * 88;
    const k = scuff ? 0.24 + rnd() * 0.30 : 0.42 + rnd() * 0.54;
    const dx = Math.cos(a), dy = Math.sin(a), px = -dy, py = dx;
    const wide = scuff ? 2 + (rnd() < 0.4 ? 1 : 0) : 1;
    for (let i = 0; i < len; i++) {
      const v = k * Math.sin((i / len) * Math.PI);
      put(x, y, v);
      if (wide > 1) {
        const f = wide > 2 ? 0.62 : 0.72;
        put(x + px, y + py, v * f); put(x - px, y - py, v * f);
      }
      x += dx; y += dy;
    }
  }
  return buf;
}

export function makeDetailTexture() {
  const N = 256;
  const nA = new Noise2D(7101), nB = new Noise2D(7102), nC = new Noise2D(7103);
  const scr = scratches(N, 14, 7104);
  const rnd = makeRng(7105);
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N, i = (y * N + x) * 4;
      const grit = nA.fbm(u * 40, v * 40, 40, 3) * 0.52 + rnd() * 0.48;
      const grain = Math.min(1, Math.max(0, 0.5 + (grit - 0.5) * 1.45));
      const rawBlot = nB.fbm(u * 8, v * 8, 8, 5, 0.58);
      const blot = Math.min(1, Math.max(0, (rawBlot - 0.28) * 2.25));
      // stipple: crisp small round domes on a jittered cell grid
      const sc = 56, cx = u * sc, cy = v * sc, fx = cx - Math.floor(cx) - 0.5, fy = cy - Math.floor(cy) - 0.5;
      const j = nC.get(Math.floor(cx) * 3.1, Math.floor(cy) * 3.1, 256) - 0.5;
      const st = Math.max(0, 1 - Math.hypot(fx + j * 0.34, fy - j * 0.34) * 2.55);
      data[i] = grain * 255;
      data[i + 1] = scr[y * N + x] * 255;
      data[i + 2] = blot * 255;
      data[i + 3] = st * st * 255;
    }
  }
  return dataTex(data, N, false);
}

// Surface-life map (tileable, linear, sampled at 4 tiles per metre): R oily smears and wipe marks, G dust
// speckle, B brushed-metal streaks (rows: stretched along the bore by the shader), A bead-blast speckle.
export function makeSmudgeTexture() {
  const N = 256;
  const nA = new Noise2D(7301), nB = new Noise2D(7302), nC = new Noise2D(7303);
  const rnd = makeRng(7304);
  const data = new Uint8Array(N * N * 4);
  const row = new Float32Array(N);
  for (let y = 0; y < N; y++) row[y] = rnd();
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N, i = (y * N + x) * 4;
      const smear = nA.fbm(u * 5, v * 5, 5, 4, 0.55) * 0.78 + nB.fbm(u * 3 + v * 9, v * 3, 3, 2) * 0.38;
      const dust = Math.pow(rnd(), 7) * 0.85 + nC.fbm(u * 20, v * 20, 20, 3) * 0.5;
      const streak = row[y] * 0.62 + row[(y + 1) % N] * 0.22 + nB.get(u * 4, v * 128, 4) * 0.36;
      const blast = Math.min(1, Math.max(0, 0.5 + (rnd() * 0.62 + nA.get(u * 64, v * 64, 64) * 0.38 - 0.5) * 1.4));
      data[i] = Math.min(255, Math.max(0, (smear - 0.14) * 255));
      data[i + 1] = Math.min(255, dust * 255);
      data[i + 2] = Math.min(255, streak * 238);
      data[i + 3] = blast * 255;
    }
  }
  return dataTex(data, N, false);
}

// Light digital camo matching the opponent's UCP-style uniform (palette sampled from its texture).
const CAMO = [[0.62, 0.62, 0.58], [0.51, 0.51, 0.47], [0.42, 0.45, 0.4], [0.29, 0.31, 0.28]];

function camoIndex(nA, nB, bx, by, P) {
  const a = nA.fbm(bx / 8, by / 8, P / 8, 3), b = nB.fbm(bx / 4 + 7, by / 4 + 3, P / 4, 2);
  if (a > 0.62) return 3;
  if (b > 0.6) return 2;
  if (a < 0.4) return 1;
  return 0;
}

export function makeCamoTextures() {
  const N = 256, B = 4, P = N / B; // 4 px blocks; the texture spans ~0.18 m of fabric
  const nA = new Noise2D(7201), nB = new Noise2D(7202), nC = new Noise2D(7203);
  const col = new Uint8Array(N * N * 4), nor = new Uint8Array(N * N * 4), glove = new Uint8Array(N * N * 4);
  const H = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const weave = Math.sin(x * Math.PI * 0.5) * Math.sin(y * Math.PI * 0.5);
      const wrinkle = nC.fbm(x / 32, y / 32, N / 32, 3);
      H[i] = weave * 0.35 + wrinkle * 2.2;
      const c = CAMO[camoIndex(nA, nB, Math.floor(x / B), Math.floor(y / B), P)];
      const t = 0.93 + 0.07 * weave + (nC.get(x / 4, y / 4, N / 4) - 0.5) * 0.08;
      col[i * 4] = Math.min(255, c[0] * t * 255); col[i * 4 + 1] = Math.min(255, c[1] * t * 255); col[i * 4 + 2] = Math.min(255, c[2] * t * 255); col[i * 4 + 3] = 255;
      const g = 0.86 + 0.14 * weave + (nA.get(x / 2, y / 2, N / 2) - 0.5) * 0.1;
      const gv = Math.min(255, g * 255);
      glove[i * 4] = gv; glove[i * 4 + 1] = gv; glove[i * 4 + 2] = gv; glove[i * 4 + 3] = 255;
    }
  }
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const xm = (x - 1 + N) % N, xp = (x + 1) % N, ym = (y - 1 + N) % N, yp = (y + 1) % N;
      const nx = -(H[y * N + xp] - H[y * N + xm]) * 0.9, ny = -(H[yp * N + x] - H[ym * N + x]) * 0.9;
      const il = 1 / Math.sqrt(nx * nx + ny * ny + 1), i = (y * N + x) * 4;
      nor[i] = (nx * il * 0.5 + 0.5) * 255; nor[i + 1] = (ny * il * 0.5 + 0.5) * 255; nor[i + 2] = (il * 0.5 + 0.5) * 255; nor[i + 3] = 255;
    }
  }
  return { map: dataTex(col, N, true), normalMap: dataTex(nor, N, false), glove: dataTex(glove, N, true) };
}
