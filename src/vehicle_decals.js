// One canvas atlas for everything on a vehicle that is printed rather than modelled: number plates,
// fleet-number stencils, hazard chevrons, reflective tape and warning labels. Drawn by the `plate`
// material (vehicle_paint.js, alpha-tested), so all of it costs one draw call per map.
// decalQuad(name, w, h) -> a w x h m plane (facing +z, centred) with the cell's uvs, ready to rotate
// and translate into place and push onto a parts list's `plate`.
import * as THREE from 'three';
import { texScaleNow, scaledSize } from './texture_tier.js';

const AW = 1024, AH = 512;
const REGS = ['KR 714 DT', 'BV 52 HNA', 'LT 288 OS', 'MD 07 XRP', 'PG 391 KE', 'ZA 64 WJT', 'HF 815 CU', 'RN 23 SYM'];
const NUMS = ['07', '12', '23', '31', '45', '58'];
// name -> [x, y, w, h] px in the atlas
export const DECALS = {};
REGS.forEach((t, i) => { DECALS['plate' + i] = [(i % 2) * 256, Math.floor(i / 2) * 64, 256, 64]; });
NUMS.forEach((t, i) => { DECALS['num' + t] = [512 + (i % 3) * 128, Math.floor(i / 3) * 96, 128, 96]; });   // white stencil
NUMS.forEach((t, i) => { DECALS['numk' + t] = [512 + (i % 3) * 128, 192 + Math.floor(i / 3) * 96, 128, 96]; }); // black stencil
Object.assign(DECALS, {
  chevron: [0, 256, 256, 64],      // yellow / black hazard diagonals (tiles along its length)
  chevronRed: [0, 320, 256, 64],   // red / white rear marker board
  tape: [0, 384, 256, 32],         // red / white reflective tape
  tapeY: [0, 416, 256, 32],        // yellow reflective tape
  warn: [256, 256, 96, 96],        // yellow warning triangle label
  label: [352, 256, 160, 96],      // white data / load label with dark text bars
  noStep: [256, 352, 160, 48],     // red-on-white "DANGER" strip
  arrows: [256, 400, 256, 48],     // white lifting-point arrows on transparent
  speed: [896, 0, 96, 96],         // round speed-limit style rear sticker
});

function draw(g) {
  g.clearRect(0, 0, AW, AH);
  REGS.forEach((t, i) => {
    const [x, y] = DECALS['plate' + i];
    g.fillStyle = '#1a1a1a'; g.fillRect(x, y, 256, 64);
    g.fillStyle = i % 3 === 2 ? '#e9c938' : '#e6e4da'; g.fillRect(x + 3, y + 3, 250, 58);
    g.fillStyle = '#1d4fa8'; g.fillRect(x + 3, y + 3, 24, 58);
    g.fillStyle = '#141414'; g.font = 'bold 38px Arial, Helvetica, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(t, x + 142, y + 34);
  });
  for (const [pre, col] of [['num', '#eceadf'], ['numk', '#141414']]) NUMS.forEach((t) => {
    const [x, y, w, h] = DECALS[pre + t];
    g.fillStyle = col; g.font = 'bold 92px Impact, "Arial Narrow", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(t, x + w / 2, y + h / 2 + 4);
    g.clearRect(x, y + h / 2 - 3, w, 5); // stencil bridge
  });
  const stripes = (name, a, b2, step) => {
    const [x, y, w, h] = DECALS[name];
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.fillStyle = a; g.fillRect(x, y, w, h); g.fillStyle = b2;
    for (let k = -h; k < w + h; k += step * 2) { g.beginPath(); g.moveTo(x + k, y + h); g.lineTo(x + k + h, y); g.lineTo(x + k + h + step, y); g.lineTo(x + k + step, y + h); g.fill(); }
    g.restore();
  };
  stripes('chevron', '#e2b21c', '#141414', 32); stripes('chevronRed', '#d8d6cc', '#b3241b', 32);
  const bands = (name, a, b2) => { const [x, y, w, h] = DECALS[name]; for (let k = 0; k < 4; k++) { g.fillStyle = k % 2 ? a : b2; g.fillRect(x + k * w / 4, y, w / 4, h); } };
  bands('tape', '#d9d7cf', '#b3241b'); bands('tapeY', '#e6c21f', '#d9a80f');
  { const [x, y, w, h] = DECALS.warn;
    g.fillStyle = '#141414'; g.beginPath(); g.moveTo(x + w / 2, y + 4); g.lineTo(x + w - 4, y + h - 6); g.lineTo(x + 4, y + h - 6); g.fill();
    g.fillStyle = '#e6c21f'; g.beginPath(); g.moveTo(x + w / 2, y + 18); g.lineTo(x + w - 16, y + h - 13); g.lineTo(x + 16, y + h - 13); g.fill();
    g.fillStyle = '#141414'; g.fillRect(x + w / 2 - 4, y + 38, 8, 26); g.fillRect(x + w / 2 - 4, y + 69, 8, 8); }
  { const [x, y, w, h] = DECALS.label;
    g.fillStyle = '#dcdad2'; g.fillRect(x, y, w, h); g.fillStyle = '#b3241b'; g.fillRect(x, y, w, 18); g.fillStyle = '#2a2a2a';
    for (let k = 0; k < 6; k++) g.fillRect(x + 8, y + 26 + k * 11, w - 16 - ((k * 37) % 50), 5); }
  { const [x, y, w, h] = DECALS.noStep;
    g.fillStyle = '#dcdad2'; g.fillRect(x, y, w, h); g.fillStyle = '#b3241b'; g.fillRect(x + 3, y + 3, w - 6, h - 6);
    g.fillStyle = '#eceadf'; g.font = 'bold 30px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('DANGER', x + w / 2, y + h / 2 + 2); }
  { const [x, y, w, h] = DECALS.arrows; g.fillStyle = '#eceadf';
    for (let k = 0; k < 4; k++) { const cx = x + 32 + k * 64; g.beginPath(); g.moveTo(cx, y + h - 4); g.lineTo(cx - 16, y + 20); g.lineTo(cx - 6, y + 20); g.lineTo(cx - 6, y + 4); g.lineTo(cx + 6, y + 4); g.lineTo(cx + 6, y + 20); g.lineTo(cx + 16, y + 20); g.fill(); } }
  { const [x, y, w] = DECALS.speed;
    g.fillStyle = '#b3241b'; g.beginPath(); g.arc(x + w / 2, y + w / 2, w / 2 - 2, 0, 7); g.fill();
    g.fillStyle = '#e6e4da'; g.beginPath(); g.arc(x + w / 2, y + w / 2, w / 2 - 13, 0, 7); g.fill();
    g.fillStyle = '#141414'; g.font = 'bold 44px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('80', x + w / 2, y + w / 2 + 3); }
}

export function decalTexture() {
  if (typeof document === 'undefined') return null;
  // Drawn in atlas pixels and scaled by the texture preset (texture_tier.js 'decals'); the uvs are relative.
  const c = document.createElement('canvas');
  [c.width, c.height] = scaledSize(AW, AH, texScaleNow('decals'));
  const g = c.getContext('2d');
  if (!g || !g.fillRect || !g.clearRect) return null;
  g.scale?.(c.width / AW, c.height / AH);
  draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// uv rectangle [u0, v0, u1, v1] of a cell, inset half a texel; `rep` repeats are not possible in an
// atlas, so long stripes are laid as several quads (decalStrip).
export function decalUv(name) {
  const c = DECALS[name];
  if (!c) throw new Error('unknown decal ' + name);
  return [(c[0] + 0.5) / AW, 1 - (c[1] + c[3] - 0.5) / AH, (c[0] + c[2] - 0.5) / AW, 1 - (c[1] + 0.5) / AH];
}
export function decalQuad(name, w, h) {
  const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv, [u0, v0, u1, v1] = decalUv(name);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  return g;
}
// A strip `len` long made of whole cells laid end to end (each `h * aspect` long), facing +z.
export function decalStrip(name, len, h) {
  const c = DECALS[name], cell = h * c[2] / c[3], n = Math.max(1, Math.round(len / cell)), out = [];
  for (let k = 0; k < n; k++) { const q = decalQuad(name, len / n, h); q.translate(-len / 2 + (k + 0.5) * len / n, 0, 0); out.push(q); }
  return out;
}
