// Direction signs and generic kiosk menu boards of the Headland Park map: bilingual plates ('Cable Car',
// 'Exit', 'Toilets', 'Aquarium', plus generic closed-park stall fascias 'Snacks', 'Drinks', 'Souvenirs',
// 'Visitor Info') drawn into one compact 512x512 canvas atlas when the map loads (no downloaded images,
// no real brand, park, or ride names).
import { signFittings } from './sign_fittings.js';
import * as THREE from 'three';
import { withAO } from './materials.js';
import { boxGeo, cylGeo, place } from './geo.js';
import { OP_SIGNS, OP_KIOSK_SIGNS } from './oceanpark_config.js';
import { signFaceGeo } from './sign_geo.js';
import { lightProp } from './destruct_registry.js';

const PLATE_T = 0.026; // half-thickness of a sign plate (m)

const AW = 512, AH = 512, CW = 256, CH = 128;
const FONT = '"PingFang HK","PingFang SC","Hiragino Sans GB","Microsoft JhengHei","Noto Sans CJK TC","Heiti TC",sans-serif';
const cache = new WeakMap();

function atlas(M) {
  if (cache.has(M)) return cache.get(M);
  const canvas = document.createElement('canvas'), cells = new Map();
  canvas.width = AW; canvas.height = AH;
  const ctx = canvas.getContext('2d');
  const text = (s, x, y, maxW, size, weight) => {
    let px = size;
    for (let i = 0; i < 6; i++) {
      ctx.font = weight + ' ' + px + 'px ' + FONT;
      const w = (ctx.measureText(s) || {}).width || s.length * px * 0.6;
      if (w <= maxW) break;
      px = Math.floor(px * maxW / w);
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(s, x, y);
  };
  // Top two rows (cells 0..3): green park direction signs
  OP_SIGNS.forEach(([key, zh, en], i) => {
    const cx = (i % 2) * CW, cy = Math.floor(i / 2) * CH;
    ctx.save(); ctx.translate(cx, cy); ctx.beginPath(); ctx.rect(0, 0, CW, CH); ctx.clip();
    ctx.fillStyle = '#14503c'; ctx.fillRect(0, 0, CW, CH);
    ctx.strokeStyle = '#f2efe4'; ctx.lineWidth = 3; ctx.strokeRect(5, 5, CW - 10, CH - 10);
    ctx.fillStyle = '#f2efe4';
    text(zh, CW / 2, CH * 0.36, CW - 28, Math.floor(CH * 0.36), '600');
    text(en, CW / 2, CH * 0.75, CW - 28, Math.floor(CH * 0.2), '500');
    ctx.restore();
    cells.set(key, [cx / AW, 1 - (cy + CH) / AH, (cx + CW) / AW, 1 - cy / AH]);
  });
  // Bottom two rows (cells 4..7): generic kiosk menu / fascia boards
  OP_KIOSK_SIGNS.forEach(([key, title, sub, bg, accent], j) => {
    const i = j + 4, cx = (i % 2) * CW, cy = Math.floor(i / 2) * CH;
    ctx.save(); ctx.translate(cx, cy); ctx.beginPath(); ctx.rect(0, 0, CW, CH); ctx.clip();
    ctx.fillStyle = bg; ctx.fillRect(0, 0, CW, CH);
    ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(0, CH * 0.56, CW, CH * 0.44);
    ctx.strokeStyle = accent; ctx.lineWidth = 3; ctx.strokeRect(4, 4, CW - 8, CH - 8);
    ctx.fillStyle = '#faf6ea';
    text(title, CW / 2, CH * 0.30, CW - 20, Math.floor(CH * 0.26), '700');
    ctx.fillStyle = accent;
    text(sub, CW / 2, CH * 0.77, CW - 20, Math.floor(CH * 0.145), '600');
    ctx.restore();
    cells.set(key, [cx / AW, 1 - (cy + CH) / AH, (cx + CW) / AW, 1 - cy / AH]);
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mat = withAO(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0.04, alphaTest: 0.35 }), 'simple');
  const out = { cells, mat };
  cache.set(M, out);
  return out;
}

// Two-sided sign face (front and back both read correctly) of the atlas cell `key`, w x h metres, centred
// at (x, y, z) and turned by ry about the vertical.
export function signFace(b, M, key, x, y, z, w, h, ry = 0) {
  const A = atlas(M), g = signFaceGeo(A.cells.get(key), w, h, ry, PLATE_T);
  if (g) b.add(A.mat, place(g, x, y, z));
}

// Sign plate on a pole standing on ground at height y: pole ends cleanly under the bottom frame of the
// plate so it never pierces through the text.
export const signPost = lightProp('sign', function signPost(b, M, key, x, y, z, ry, w = 1.35, h = 0.68, poleH = 2.35) {
  const stemH = Math.max(0.4, poleH - h / 2 + 0.02);
  const poleMat = M.paint(0.28, 0.30, 0.32), frameMat = M.paint(0.18, 0.20, 0.22);
  b.add(poleMat, place(cylGeo(0.038, 0.046, stemH, 8), x, y + stemH / 2, z));
  b.add(frameMat, place(boxGeo(0.14, 0.08, 0.14, 0.01), x, y + stemH, z, ry)); // base collar under plate
  b.add(frameMat, place(boxGeo(w + 0.06, h + 0.06, 0.044, 0.006), x, y + poleH, z, ry));
  signFace(b, M, key, x, y + poleH, z, w, h, ry);
  signFittings(b, poleMat, x, y, z, y + stemH, 0.046, null);
  b.collider(x - 0.06, y, z - 0.06, x + 0.06, y + poleH + h / 2, z + 0.06, { surface: 'metal' });
});

export const signKeys = (M) => [...atlas(M).cells.keys()];
