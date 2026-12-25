// Iron Bridge road signs and lane arrows. The signs hang on the two portal plates over the carriageway (above a
// lorry, no colliders, desktop tiers only: src/bridge_tier.js): a height limit, a weight limit and a speed limit
// roundel, and a cast name plate. All generic: no place, operator or route number. One 512 x 256 canvas atlas,
// drawn when the map loads. The arrows are worn paint on the deck, in the lane lines' own material (every tier).
import * as THREE from 'three';
import { withAO } from './materials.js';
import { place } from './geo.js';
import { signFaceGeo } from './sign_geo.js';
import { bridgeFull } from './bridge_tier.js';

export const BRIDGE_SIGNS = Object.freeze({
  roundel: 0.72, plate: [2.6, 0.5], drop: 0.52,     // m: roundel diameter, name plate, how far the signs hang below the portal plate's foot
  lanes: [-7.3, -2.2, 2.2, 7.3],                   // lane centres (z)
  arrowX: [-27, -10.5, 10.5, 27], arrow: [2.6, 0.16, 0.62, 1.1], // arrows: x of each, [length, stem width, head width, head length]
});
const S = BRIDGE_SIGNS, AW = 512, AH = 256;
let made = null;

function roundel(ctx, cx, cy, r, top, bottom) {
  ctx.fillStyle = '#b9bbb8'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.2832); ctx.fill();       // the plate's bare edge
  ctx.fillStyle = '#a8231c'; ctx.beginPath(); ctx.arc(cx, cy, r * 0.96, 0, 6.2832); ctx.fill();
  ctx.fillStyle = '#e9e7df'; ctx.beginPath(); ctx.arc(cx, cy, r * 0.74, 0, 6.2832); ctx.fill();
  ctx.fillStyle = '#15171a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '800 ' + Math.round(r * (bottom ? 0.62 : 0.8)) + 'px "Helvetica Neue",Arial,sans-serif';
  ctx.fillText(top, cx, cy - (bottom ? r * 0.14 : 0));
  if (bottom) { ctx.font = '700 ' + Math.round(r * 0.36) + 'px "Helvetica Neue",Arial,sans-serif'; ctx.fillText(bottom, cx, cy + r * 0.36); }
}
// sun fade, rain streaks and a few knocks over everything, so no plate is a clean print
function weather(ctx) {
  let r = 7;
  const rnd = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
  for (let i = 0; i < 90; i++) {
    const x = rnd() * AW, y = rnd() * AH, len = 14 + rnd() * 60;
    const g = ctx.createLinearGradient(0, y, 0, y + len);
    g.addColorStop(0, 'rgba(60,44,30,0.22)'); g.addColorStop(1, 'rgba(60,44,30,0)');
    ctx.fillStyle = g; ctx.fillRect(x, y, 1 + rnd() * 2.5, len);
  }
  for (let i = 0; i < 500; i++) { ctx.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.08)'; ctx.fillRect(rnd() * AW, rnd() * AH, 1 + rnd() * 2, 1 + rnd() * 2); }
  ctx.fillStyle = 'rgba(190,180,160,0.10)'; ctx.fillRect(0, 0, AW, AH);
}

function atlas() {
  if (made) return made;
  if (typeof document === 'undefined') return null; // node (tests): no canvas, no signs
  const canvas = document.createElement('canvas'), cells = new Map();
  canvas.width = AW; canvas.height = AH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const cell = (key, x, y, w, h) => cells.set(key, [x / AW, 1 - (y + h) / AH, (x + w) / AW, 1 - y / AH]);
  ctx.fillStyle = '#6d6f6c'; ctx.fillRect(0, 0, AW, AH);
  [['height', '4.4', 'm'], ['weight', '30', 't'], ['speed', '50', '']].forEach(([key, top, bottom], i) => {
    roundel(ctx, 64 + i * 128, 64, 62, top, bottom); cell(key, i * 128, 0, 128, 128);
  });
  // cast name plate: raised letters and a rim, picked out in worn cream on black
  ctx.fillStyle = '#17191b'; ctx.fillRect(0, 144, 512, 96);
  ctx.strokeStyle = '#b8ae8e'; ctx.lineWidth = 5; ctx.strokeRect(8, 152, 496, 80);
  ctx.fillStyle = '#c4b998'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '800 50px Georgia,"Times New Roman",serif';
  ctx.fillText('IRON BRIDGE', 256, 194);
  for (const bx of [26, 486]) for (const by of [166, 218]) { ctx.beginPath(); ctx.arc(bx, by, 5, 0, 6.2832); ctx.fill(); }
  cell('name', 0, 144, 512, 96);
  weather(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mat = withAO(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0.05 }), 'simple');
  mat.name = 'Bridge signs';
  made = { cells, mat: bridgeFull(mat, false) };
  return made;
}

// Signs under the portal plate at (x, footY = the plate's lower edge). `out` is the side traffic comes from
// (-1 or 1 along x): the roundels read from there and from behind, the name plate faces the middle of the bridge.
export function portalSigns(b, x, footY, out) {
  const A = atlas();
  if (!A) return false;
  const y = footY - S.drop, ry = Math.PI / 2;
  const keys = out < 0 ? ['speed', 'height', 'weight', 'speed'] : ['speed', 'weight', 'height', 'speed'];
  S.lanes.forEach((z, i) => {
    b.add(A.mat, place(signFaceGeo(A.cells.get(keys[i]), S.roundel, S.roundel, ry, 0.012), x + out * 0.05, y + 0.1, z));
  });
  b.add(A.mat, place(signFaceGeo(A.cells.get('name'), S.plate[0], S.plate[1], ry, 0.012), x - out * 0.06, footY + 0.36, 0));
  return true;
}

// A straight-ahead arrow painted on the deck at (x, z), pointing along dir (+1 / -1 on x).
export function laneArrow(b, mat, x, z, dir, y = 0.0075) {
  const [len, stem, head, headLen] = S.arrow, x0 = -len / 2, x1 = len / 2 - headLen, x2 = len / 2;
  const pos = [x0, 0, -stem / 2, x0, 0, stem / 2, x1, 0, stem / 2, x1, 0, -stem / 2, x1, 0, -head / 2, x1, 0, head / 2, x2, 0, 0];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos.map((v, i) => (i % 3 === 0 ? v * dir : v)), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(7).fill([0, 1, 0]).flat(), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0.5, 0, 0.5, 0.6, 0.5, 0.6, 0.5, 0.6, 0.2, 0.6, 0.8, 1, 0.5], 2));
  g.setIndex(dir > 0 ? [0, 1, 2, 0, 2, 3, 4, 5, 6] : [0, 2, 1, 0, 3, 2, 4, 6, 5]);
  b.add(mat, place(g, x, y, z));
}

// Arrows in every lane: traffic keeps to the side z > 0 going +x (the stalled convoy stands the same way).
export function laneArrows(b, mat) {
  for (const x of S.arrowX) for (const z of S.lanes) laneArrow(b, mat, x, z, z > 0 ? 1 : -1);
}
