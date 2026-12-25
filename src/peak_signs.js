// Procedural bilingual Hong Kong road, shopfront and landmark signs for The Peak (1024x1024 canvas atlas).
// Real Hong Kong road/place names and generic labels only; zero corporate/shop brand names.
import { signFittings } from './sign_fittings.js';
import * as THREE from 'three';
import { withAO } from './materials.js';
import { boxGeo, cylGeo, place } from './geo.js';
import { PEAK_SIGNS } from './peak_config.js';
import { signFaceGeo } from './sign_geo.js';
import { canvasTexture, leanCanvas } from './peak_canvas.js';
import { lightProp } from './destruct_registry.js';

const AW = 1024, AH = 1024, CW = 256, CH = 128, COLS = 4, PLATE_T = 0.026; // 32 cells
const FONT = '"PingFang HK","PingFang SC","Hiragino Sans GB","Microsoft JhengHei","Noto Sans CJK TC",sans-serif';
const cache = new WeakMap();

function fitText(ctx, text, x, y, maxW, px, weight) {
  let s = px;
  for (let i = 0; i < 6; i++) {
    ctx.font = `${weight} ${s}px ${FONT}`;
    const w = (ctx.measureText(text) || {}).width || text.length * s * 0.6;
    if (w <= maxW) break;
    s = Math.floor((s * maxW) / w);
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

function atlas(M) {
  let byLean = cache.get(M);
  if (!byLean) cache.set(M, byLean = new Map());
  const lean = leanCanvas();
  if (byLean.has(lean)) return byLean.get(lean);
  const canvas = document.createElement('canvas');
  canvas.width = AW; canvas.height = AH;
  const ctx = canvas.getContext('2d'), cells = new Map();
  PEAK_SIGNS.forEach(([key, zh, en, bg, fg], idx) => {
    const cx = (idx % COLS) * CW, cy = Math.floor(idx / COLS) * CH;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath(); ctx.rect(0, 0, CW, CH); ctx.clip();
    ctx.fillStyle = bg; ctx.fillRect(0, 0, CW, CH);
    ctx.strokeStyle = fg; ctx.lineWidth = 4; ctx.strokeRect(5, 5, CW - 10, CH - 10);
    ctx.fillStyle = fg;
    fitText(ctx, zh, CW / 2, CH * 0.36, CW - 28, Math.floor(CH * 0.34), '700');
    fitText(ctx, en, CW / 2, CH * 0.74, CW - 28, Math.floor(CH * 0.19), '600');
    ctx.restore();
    cells.set(key, [cx / AW, 1 - (cy + CH) / AH, (cx + CW) / AW, 1 - cy / AH]);
  });
  const tex = canvasTexture(canvas, lean);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = withAO(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.58, metalness: 0.05, alphaTest: 0.35 }), 'simple');
  const out = { cells, mat };
  byLean.set(lean, out);
  return out;
}

// The lettering material (the interiors add their lamp light to it, src/peak_look.js).
export const signMaterial = (M) => atlas(M).mat;

export function signFace(b, M, key, x, y, z, w, h, ry = 0) {
  const A = atlas(M), g = signFaceGeo(A.cells.get(key), w, h, ry, PLATE_T);
  if (!g) return;
  g.translate(x, y, z);
  b.add(A.mat, g);
}

export const streetSignPost = lightProp('sign', function streetSignPost(b, M, P, key, x, y, z, ry = 0, w = 1.15, h = 0.52, postH = 2.6) {
  b.add(P.galv, place(cylGeo(0.045, 0.05, postH, 8), x, y + postH / 2, z));
  b.add(P.dark, place(boxGeo(w + 0.06, h + 0.06, 0.05), x, y + postH - h / 2 - 0.06, z, ry));
  signFace(b, M, key, x, y + postH - h / 2 - 0.06, z, w, h, ry);
  signFittings(b, P.galv, x, y, z, y + postH, 0.05);
  b.collider(x - 0.12, y, z - 0.12, x + 0.12, y + postH, z + 0.12, { surface: 'metal' });
});
