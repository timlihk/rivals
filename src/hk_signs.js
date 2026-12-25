// Signs of the Hong Kong Central map: bilingual street name plates with the mapped street names, bus and
// tram stop flags, a generic station sign and the painted LOOK RIGHT / LOOK LEFT road text. Everything is
// drawn into one canvas atlas when the map loads (no downloaded images, no brand names or logos).
import { signFittings } from './sign_fittings.js';
import * as THREE from 'three';
import { withAO } from './materials.js';
import { splitName } from './hk_data.js';
import { boxGeo, cylGeo, place } from './geo.js';
import { HK_SIGNS } from './hk_config.js';
import { groundLayer } from './hk_geo.js';
import { signFaceGeo } from './sign_geo.js';
import { lightProp } from './destruct_registry.js';

const PLATE_T = 0.022; // half-thickness of a sign plate (m)

const AW = 1024, AH = 512;
const FONT = '"PingFang HK","PingFang SC","Hiragino Sans GB","Microsoft JhengHei","Noto Sans CJK TC","Heiti TC",sans-serif';
const cache = new WeakMap();
let sharedAtlas = null;

// Draws the sign canvas atlas once per page lifetime (independent of material library M) so it can
// be prewarmed during idle frames before switching to Central.
export function warmSigns() {
  if (sharedAtlas) return sharedAtlas;
  const canvas = document.createElement('canvas');
  canvas.width = AW; canvas.height = AH;
  const ctx = canvas.getContext('2d'), cells = new Map();
  let cx = 0, cy = 0, rowH = 0;
  const text = (s, x, y, maxW, size, weight, colour) => { // shrinks the type until the string fits maxW
    let px = size;
    for (let i = 0; i < 6; i++) {
      ctx.font = weight + ' ' + px + 'px ' + FONT;
      const w = (ctx.measureText(s) || {}).width || s.length * px * 0.6;
      if (w <= maxW) break;
      px = Math.floor(px * maxW / w);
    }
    ctx.fillStyle = colour; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(s, x, y);
  };
  const cell = (key, w, h, draw) => {
    if (cx + w > AW) { cx = 0; cy += rowH + 2; rowH = 0; }
    ctx.save(); ctx.translate(cx, cy); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
    draw(w, h);
    ctx.restore();
    cells.set(key, [cx / AW, 1 - (cy + h) / AH, (cx + w) / AW, 1 - cy / AH]);
    cx += w + 2; rowH = Math.max(rowH, h);
  };
  const plate = (key, zh, en, w, h, bg, fg) => cell(key, w, h, (cw, ch) => {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, cw, ch);
    ctx.strokeStyle = fg; ctx.lineWidth = 3; ctx.strokeRect(3, 3, cw - 6, ch - 6);
    text(zh, cw / 2, ch * 0.34, cw - 18, Math.floor(ch * 0.4), '600', fg);
    text(en, cw / 2, ch * 0.74, cw - 18, Math.floor(ch * 0.24), '500', fg);
  });
  for (const name of HK_SIGNS.streets) {
    const n = splitName(name);
    plate('street:' + n.en, n.zh, n.en.toUpperCase(), 320, 112, '#f4f4f0', '#16181a');
  }
  plate('bus', '巴士站', 'BUS STOP', 192, 112, '#1f5c3a', '#f4f4f0');
  plate('tram', '電車站', 'TRAM STOP', 192, 112, '#1c3f6e', '#f4f4f0');
  plate('station', '車站', 'STATION', 320, 112, '#16181a', '#f4f4f0');
  for (const [key, zh, en] of [['lookRight', '望右', 'LOOK RIGHT'], ['lookLeft', '望左', 'LOOK LEFT']]) {
    cell(key, 320, 96, (cw, ch) => { text(zh + ' ' + en, cw / 2, ch / 2, cw - 8, 44, '700', '#e8c21a'); });
  }
  plate('news', '報刊', 'NEWS', 144, 64, '#324d47', '#f5e4c4');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  sharedAtlas = { cells, tex };
  return sharedAtlas;
}

function atlas(M) {
  if (cache.has(M)) return cache.get(M);
  const { cells, tex } = warmSigns();
  const mat = withAO(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65, metalness: 0, alphaTest: 0.35 }), 'simple');
  const out = { cells, mat };
  cache.set(M, out);
  return out;
}

// Two-sided sign face (front and back both read correctly) of the atlas cell `key`, w x h metres, at
// (x, y, z) turned by ry about the vertical.
export function signFace(b, M, key, x, y, z, w, h, ry = 0) {
  const A = atlas(M), g = signFaceGeo(A.cells.get(key), w, h, ry, PLATE_T);
  if (g) b.add(A.mat, place(g, x, y, z));
}

// Sign plate on a pole: plate body, both faces, pole and its collider.
export const signPost = lightProp('sign', function signPost(b, M, key, x, z, ry, w = 1.2, h = 0.42, y = 2.55) {
  const steel = M.paint(0.3, 0.32, 0.33);
  b.add(steel, place(cylGeo(0.04, 0.045, y + h / 2, 8), x, (y + h / 2) / 2, z));
  b.add(M.paint(0.2, 0.21, 0.22), place(boxGeo(w + 0.04, h + 0.04, 0.035, 0.005), x, y, z, ry));
  signFace(b, M, key, x, y, z, w, h, ry);
  signFittings(b, steel, x, 0, z, y + h / 2, 0.045); // the plate is read from both sides: no rails on it
  b.collider(x - 0.06, 0, z - 0.06, x + 0.06, y + h / 2, z + 0.06, { surface: 'metal' });
});

// Painted road text (LOOK RIGHT / LOOK LEFT) lying on the carriageway: w along the reading direction.
export function roadText(b, M, key, x, z, w, d, ry = 0) {
  const A = atlas(M), c = A.cells.get(key);
  if (!c) return;
  const g = new THREE.BufferGeometry(), cs = Math.cos(ry), sn = Math.sin(ry), pos = [], nor = [], uv = [], idx = [];
  for (const [lx, lz, u, v] of [[-w / 2, d / 2, c[0], c[1]], [w / 2, d / 2, c[2], c[1]], [w / 2, -d / 2, c[2], c[3]], [-w / 2, -d / 2, c[0], c[3]]]) {
    pos.push(x + lx * cs + lz * sn, 0.012, z - lx * sn + lz * cs); nor.push(0, 1, 0); uv.push(u, v);
  }
  idx.push(0, 1, 2, 0, 2, 3);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  b.add(groundLayer(A.mat, 3), g); // the atlas material is shared with the upright plates, which a few depth steps do not move
}

export const signKeys = (M) => [...atlas(M).cells.keys()];
