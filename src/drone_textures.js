// The drone's textures, made in code the first time a drone is built (at the match's preparation, never in play):
// the atlas of src/drone_atlas_art.js with paint texture, blotches, scratches and dust worked in (colour), the
// relief turned into a normal map, and roughness (green) with metalness (blue); plus the blurred rotor disc.
import * as THREE from 'three';
import { ATLAS, ROTOR } from './config_drone_look.js';
import { PAINTERS } from './drone_atlas_art.js';
import { Noise2D, makeRng } from './textures.js';

const TILE = 256;

// One tile of surface noise: fine grain, soft blotches, thin scratches (each 0..1).
function noiseTiles() {
  const a = new Noise2D(8101), b = new Noise2D(8102), rnd = makeRng(8103), n = TILE * TILE;
  const grain = new Float32Array(n), blot = new Float32Array(n), scratch = new Float32Array(n);
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const i = y * TILE + x;
    grain[i] = a.get(x / 2, y / 2, TILE / 2) * .55 + rnd() * .45;
    blot[i] = Math.min(1, Math.max(0, (b.fbm(x / 32, y / 32, TILE / 32, 4) - .28) * 2.2));
  }
  for (let s = 0; s < 46; s++) {
    let x = rnd() * TILE, y = rnd() * TILE;
    const turn = rnd() * Math.PI * 2, len = 8 + rnd() * rnd() * 90, k = .25 + rnd() * .7;
    for (let i = 0; i < len; i++) {
      const id = (Math.round(y) & 255) * TILE + (Math.round(x) & 255);
      scratch[id] = Math.max(scratch[id], k * Math.sin(i / len * Math.PI));
      x += Math.cos(turn); y += Math.sin(turn);
    }
  }
  return { grain, blot, scratch };
}

// The painters' three drawings of the whole atlas, read back as pixels.
function draw() {
  const N = ATLAS.N, layer = (ground) => {
    const c = document.createElement('canvas'); c.width = c.height = N;
    const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = ground; x.fillRect(0, 0, N, N);
    return x;
  };
  const b = { col: layer('#808080'), hgt: layer('#808080'), mix: layer('#000000') };
  for (const [name, cell] of Object.entries(ATLAS.cells)) {
    const [x, y, w, h] = cell.rect;
    for (const c of Object.values(b)) { c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y); }
    if (cell.rough !== undefined) fillFinish(b.mix, cell, w, h);
    PAINTERS[name](b);
    for (const c of Object.values(b)) c.restore();
  }
  return Object.fromEntries(Object.entries(b).map(([k, c]) => [k, c.getImageData(0, 0, N, N).data]));
}
const fillFinish = (ctx, cell, w, h) => { ctx.fillStyle = `rgb(${Math.round(cell.rough * 255)},0,${Math.round(cell.metal * 255)})`; ctx.fillRect(0, 0, w, h); };

const byte = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
const RELIEF = 5; // px a full-scale cut is deep

function compose({ col, hgt, mix }) {
  const N = ATLAS.N, noise = noiseTiles(), map = new Uint8Array(N * N * 4), orm = new Uint8Array(N * N * 4), nor = new Uint8Array(N * N * 4), H = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) { nor[i * 4] = nor[i * 4 + 1] = 128; nor[i * 4 + 2] = nor[i * 4 + 3] = map[i * 4 + 3] = orm[i * 4 + 3] = 255; }
  for (const { rect: [x0, y0, w, h], grain, mott, wear } of Object.values(ATLAS.cells)) {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
      const i = y * N + x, o = i * 4, t = (y & 255) * TILE + (x & 255), t2 = ((y * 3 + 91) & 255) * TILE + ((x * 3 + 37) & 255);
      const g = noise.grain[t] - .5, m = noise.blot[t] - .5, fine = noise.blot[t2] - .5, s = noise.scratch[t] * wear;
      const tone = 1 + m * mott * .8 + fine * mott * .5 + g * grain * .22, dust = Math.max(0, m) * mott * 22;
      map[o] = byte(col[o] * tone * (1 - s * .35) + s * 62 + dust); map[o + 1] = byte(col[o + 1] * tone * (1 - s * .35) + s * 61 + dust * .94); map[o + 2] = byte(col[o + 2] * tone * (1 - s * .35) + s * 58 + dust * .8);
      orm[o + 1] = byte(mix[o] + (m * .5 + fine * .5) * mott * 170 + g * grain * 40 - s * 50);
      orm[o + 2] = byte(mix[o + 2] - Math.max(0, m) * mott * 120);
      H[i] = (hgt[o] / 255 - .5) * 2 * RELIEF + g * grain * .7 - s * .5;
    }
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
      const xa = Math.max(x0, x - 1), xb = Math.min(x0 + w - 1, x + 1), ya = Math.max(y0, y - 1), yb = Math.min(y0 + h - 1, y + 1), o = (y * N + x) * 4;
      const nx = (H[y * N + xa] - H[y * N + xb]) * .5, ny = (H[ya * N + x] - H[yb * N + x]) * .5, l = 127.5 / Math.sqrt(nx * nx + ny * ny + 1);
      nor[o] = nx * l + 127.5; nor[o + 1] = ny * l + 127.5; nor[o + 2] = l + 127.5;
    }
  }
  return { map, orm, nor };
}

function texture(data, N, colour) {
  const t = new THREE.DataTexture(data, N, N);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = 4; t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true;
  return t;
}

/** {map, normalMap, roughnessMap, metalnessMap}, or null where there is no canvas (tests). */
export function droneTextures() {
  if (typeof document === 'undefined' || !document.createElement) return null;
  const { map, orm, nor } = compose(draw()), finish = texture(orm, ATLAS.N, false);
  return { map: texture(map, ATLAS.N, true), normalMap: texture(nor, ATLAS.N, false), roughnessMap: finish, metalnessMap: finish };
}

// How much of the time a blade covers a spot of the disc while the shutter is open: more near the hub, where the
// blades sweep slowly, less at the tips, and two smears where they stand as it opens.
export function rotorCover(r, angle) {
  if (r > 1 || r < .1) return 0;
  const { root, tip, smear, smearWidth } = ROTOR, base = root + (tip - root) * Math.sqrt((r - .1) / .9);
  const off = Math.abs(Math.atan2(Math.sin(angle * 2), Math.cos(angle * 2))) / 2, ghost = Math.max(0, 1 - off / smearWidth);
  return Math.min(1, base + smear * ghost * ghost * (1 - .55 * r)) * Math.min(1, (1 - r) / .05);
}
export function rotorTexture() {
  const N = ROTOR.N, data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x + .5) / N * 2 - 1, v = (y + .5) / N * 2 - 1, a = Math.round(rotorCover(Math.hypot(u, v), Math.atan2(v, u)) * 255);
    data.set([a, a, a, 255], (y * N + x) * 4); // an alphaMap is read from its green channel
  }
  return texture(data, N, false);
}
