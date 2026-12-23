// Sparse ground detail: oil stains, tyre marks, drain grates and painted bay numbers.
// Canvas textures and materials are made once and shared by every map build.
import * as THREE from 'three';
import { makeRng } from './textures.js';
import { withAO } from './materials.js';

const cache = {};
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}

function stainTexture() {
  const c = canvas(256, 256), g = c.getContext('2d'), rnd = makeRng(41);
  for (let i = 0; i < 26; i++) {
    const x = 128 + (rnd() - 0.5) * 120, y = 128 + (rnd() - 0.5) * 120, r = 14 + rnd() * 46;
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    const a = 0.16 + rnd() * 0.22;
    rg.addColorStop(0, `rgba(255,255,255,${a})`); rg.addColorStop(0.7, `rgba(255,255,255,${a * 0.6})`); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 256, 256);
  }
  return tex(c);
}

function tyreTexture() {
  const c = canvas(512, 64), g = c.getContext('2d'), rnd = makeRng(42);
  for (let x = 0; x < 512; x += 2) {
    const fade = Math.min(1, x / 90, (512 - x) / 90) * (0.55 + 0.45 * Math.sin(x * 0.013 + 1.3) ** 2);
    for (let y = 6; y < 58; y += 2) {
      const tread = (Math.floor((x + (y > 32 ? 7 : 0)) / 9) % 2) ? 1 : 0.55;
      g.fillStyle = `rgba(255,255,255,${(fade * tread * (0.35 + rnd() * 0.5)).toFixed(3)})`;
      g.fillRect(x, y, 2, 2);
    }
  }
  return tex(c);
}

function grateTexture() {
  const c = canvas(128, 128), g = c.getContext('2d');
  g.fillStyle = '#6b6a66'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#4a4946'; g.fillRect(6, 6, 116, 116);
  g.fillStyle = '#0b0a09';
  for (let x = 14; x < 114; x += 12) g.fillRect(x, 14, 6, 100);
  return tex(c);
}

// 4 x 2 atlas of stencilled bay numbers 01..08
function numberTexture() {
  const c = canvas(512, 256), g = c.getContext('2d'), rnd = makeRng(43);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'bold 96px Arial, Helvetica, sans-serif';
  for (let i = 0; i < 8; i++) g.fillText('0' + (i + 1), (i % 4) * 128 + 64, Math.floor(i / 4) * 128 + 68);
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 1400; i++) { g.globalAlpha = 0.2 + rnd() * 0.7; const s = 1 + rnd() * 4; g.fillRect(rnd() * 512, rnd() * 256, s * 2, s); }
  return tex(c);
}

function decalMat(map, color, o = {}) {
  const m = new THREE.MeshStandardMaterial({ map, color, transparent: true, depthWrite: false, roughness: 0.8, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, ...o });
  m.userData.noAO = true; m.userData.noShadow = true;
  return m;
}

export function decalMaterials() {
  if (cache.mats) return cache.mats;
  const srgb = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
  cache.mats = {
    stain: decalMat(stainTexture(), srgb(0.03, 0.028, 0.025), { roughness: 0.3 }),
    tyre: decalMat(tyreTexture(), srgb(0.04, 0.04, 0.04), { roughness: 0.75 }),
    number: decalMat(numberTexture(), srgb(0.86, 0.66, 0.1)),
    grate: withAO(new THREE.MeshStandardMaterial({ map: grateTexture(), roughness: 0.55, metalness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 'simple'),
  };
  cache.mats.grate.userData.noShadow = true;
  return cache.mats;
}

// Worn road paint using the shared line texture (D.line), white or yellow.
export function paintMaterial(D, color) {
  const key = 'paint-' + color;
  if (!cache[key]) {
    const c = color === 'yellow' ? [0.85, 0.62, 0.08] : [0.84, 0.84, 0.82];
    cache[key] = decalMat(D.line, new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace), { roughness: 0.7 });
  }
  return cache[key];
}

// Flat quad on the ground (centre x,z, size w x d, turned by ry) showing the uv rectangle u0..u1, v0..v1.
function quad(w, d, ry, x, y, z, uvr = [0, 0, 1, 1]) {
  const hw = w / 2, hd = d / 2, [u0, v0, u1, v1] = uvr;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-hw, 0, -hd, -hw, 0, hd, hw, 0, hd, hw, 0, -hd], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v1, u0, v0, u1, v0, u1, v1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return g;
}

export function stain(b, x, z, s = 1.6, ry = 0, y = 0.008) { b.add(decalMaterials().stain, quad(s, s, ry, x, y, z)); }
export function tyreMarks(b, x, z, len, ry = 0, gauge = 1.6, y = 0.009) {
  const mats = decalMaterials(), dx = Math.sin(ry) * gauge / 2, dz = Math.cos(ry) * gauge / 2;
  for (const s of [-1, 1]) b.add(mats.tyre, quad(len, 0.24, ry, x + s * dx, y, z + s * dz));
}
export function grate(b, x, z, w = 0.6, d = 0.6, ry = 0, y = 0.004) { b.add(decalMaterials().grate, quad(w, d, ry, x, y, z)); }
export function bayNumber(b, n, x, z, ry = 0, s = 1.1, y = 0.007) {
  const i = (n - 1) % 8, u = (i % 4) / 4, v = 1 - (Math.floor(i / 4) + 1) / 2;
  b.add(decalMaterials().number, quad(s, s, ry, x, y, z, [u, v, u + 0.25, v + 0.5]));
}
