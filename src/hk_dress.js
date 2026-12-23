// Street dressing of Central that plays no part in the game: projecting lightbox signs with invented
// trade names (generic words only: tea house, pharmacy, watches ...), their brackets, and the service
// runs of older blocks (down pipes, condenser units on brackets). Nothing here has a collider, and
// everything hangs above the first-floor walkway or lies flat on a wall, so no sight line changes.
import * as THREE from 'three';
import { withAO } from './materials.js';
import { boxGeo, cylGeo, place } from './geo.js';
import { signFaceGeo } from './sign_geo.js';
import { HK_BOUNDS as B, HK_STREET as S } from './hk_config.js';
import { lightDecor } from './destruct_registry.js';

// a condenser on its angle bracket: a blast knocks it off the wall (src/destruct.js, DESTRUCT.acUnit)
const condenser = lightDecor('acUnit', function condenser(b, unit, cage, alongX, out, ux, y, uz) {
  b.add(unit, place(boxGeo(alongX ? 0.82 : 0.44, 0.56, alongX ? 0.44 : 0.82, 0.02), ux, y, uz));
  b.add(cage, place(boxGeo(alongX ? 0.5 : 0.02, 0.44, alongX ? 0.02 : 0.5), ux + (alongX ? 0 : out * 0.225), y, uz + (alongX ? out * 0.225 : 0)));
  b.add(cage, place(boxGeo(alongX ? 0.9 : 0.5, 0.04, alongX ? 0.5 : 0.9), ux, y - 0.3, uz));
});

const FONT = '"PingFang HK","PingFang SC","Hiragino Sans GB","Microsoft JhengHei","Noto Sans CJK TC","Heiti TC",sans-serif';
// [Chinese, English, ground, lettering]: trades, not businesses.
const TRADES = [
  ['茶餐廳', 'CAFE', '#b3261e', '#fff4d6'], ['藥房', 'PHARMACY', '#0f6b4f', '#f2fff4'], ['鐘錶', 'WATCHES', '#16233f', '#f6e7b0'],
  ['珠寶', 'JEWELLERY', '#f3e9cf', '#8c1d18'], ['麵家', 'NOODLES', '#d9a514', '#231a0c'], ['書局', 'BOOKS', '#f4f1e8', '#1d3f6e'],
  ['涼茶', 'HERBAL TEA', '#3a2618', '#f0d9a0'], ['酒家', 'RESTAURANT', '#8f1420', '#ffd98a'], ['洋服', 'TAILOR', '#1f2a2e', '#e8edf0'],
  ['眼鏡', 'OPTICAL', '#e8f1f4', '#14506a'], ['花店', 'FLORIST', '#c9477a', '#fff3f7'], ['餅店', 'BAKERY', '#f1dcb4', '#6b3414'],
];
const CW = 84, CH = 384, AW = 1024;
let sheet = null;
function tradeSheet() {
  if (sheet) return sheet;
  const canvas = document.createElement('canvas');
  canvas.width = AW; canvas.height = CH;
  const ctx = canvas.getContext('2d'), cells = [];
  TRADES.forEach(([zh, en, bg, fg], i) => {
    const x = i * (CW + 1);
    ctx.fillStyle = bg; ctx.fillRect(x, 0, CW, CH);
    ctx.strokeStyle = fg; ctx.lineWidth = 3; ctx.strokeRect(x + 5, 5, CW - 10, CH - 10);
    ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const step = Math.min(96, 300 / zh.length);
    ctx.font = '700 ' + Math.floor(Math.min(64, step * 0.82)) + 'px ' + FONT;
    [...zh].forEach((ch, k) => ctx.fillText(ch, x + CW / 2, 30 + step * (k + 0.5)));
    ctx.font = '600 ' + (en.length > 8 ? 11 : 14) + 'px ' + FONT;
    ctx.fillText(en, x + CW / 2, CH - 28);
    cells.push([x / AW, 0, (x + CW) / AW, 1]);
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  sheet = { tex, cells };
  return sheet;
}

const mats = new WeakMap();
function signMaterial(M) {
  if (!mats.has(M)) {
    const { tex } = tradeSheet();
    // an acrylic lightbox: the print is both the surface colour and what glows
    const m = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color(1, 1, 1), emissiveIntensity: 0.85, roughness: 0.3, metalness: 0 });
    mats.set(M, withAO(m, 'simple-hk-sign', M.airHook));
  }
  return mats.get(M);
}

const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
// Nearest wall beyond `from` on a line: the smallest minZ (south) or largest maxX (west) of the tall colliders.
function wallSouth(cols, x, from) {
  let z = Infinity, maxY = 0;
  for (const c of cols) if (!c.bulletPass && x > c.minX && x < c.maxX && c.maxY > 9 && c.minY < 5.5 && c.minZ > from - 0.3 && c.minZ < z) { z = c.minZ; maxY = c.maxY; }
  return { at: z, maxY };
}
function wallWest(cols, z, from) {
  let x = -Infinity, maxY = 0;
  for (const c of cols) if (!c.bulletPass && z > c.minZ && z < c.maxZ && c.maxY > 9 && c.minY < 5.5 && c.maxX < from + 0.3 && c.maxX > x) { x = c.maxX; maxY = c.maxY; }
  return { at: x, maxY };
}

export function buildDressing(b, M) {
  const cols = b.colliders, mat = signMaterial(M), { cells } = tradeSheet();
  // colours no other part of the map uses, so these are meshes of their own that a tier can hide (hkExtra)
  const steel = M.paint(0.201, 0.211, 0.221), pipe = M.paint(0.461, 0.441, 0.401), unit = M.paint(0.721, 0.721, 0.691), cage = M.paint(0.301, 0.311, 0.321);
  for (const m of [steel, pipe, unit, cage, mat]) m.userData.hkExtra = true;
  let n = 0;
  // one sign: a 0.24 m box whose two faces read along the street, on two arms from the wall
  const sign = (x, y, z, alongX, out, seed) => {
    const h = 2.5 + Math.floor(hash(seed + 5) * 3) * 0.45, w = h * CW / CH * 1.02, k = Math.floor(hash(seed) * cells.length) % cells.length;
    const cx = alongX ? x : x + out * (0.35 + w / 2), cz = alongX ? z + out * (0.35 + w / 2) : z;
    b.add(steel, place(boxGeo(alongX ? 0.24 : w + 0.06, h + 0.06, alongX ? w + 0.06 : 0.24, 0.015), cx, y, cz));
    const g = signFaceGeo(cells[k], w, h, alongX ? Math.PI / 2 : 0, 0.125);
    b.add(mat, place(g, cx, y, cz));
    for (const dy of [-h * 0.36, h * 0.36]) {
      b.add(steel, alongX ? place(boxGeo(0.05, 0.05, 0.4), cx, y + dy, z + out * 0.19) : place(boxGeo(0.4, 0.05, 0.05), x + out * 0.19, y + dy, cz));
    }
    n++;
  };
  // the service run beside it: a cast-iron down pipe and condensers on angle brackets (capped at wall height)
  const services = (x, z, alongX, out, seed, maxY) => {
    const top = Math.min(17 + hash(seed + 1) * 4, maxY - 0.3);
    if (top < 5.5) return;
    b.add(pipe, place(cylGeo(0.055, 0.055, top - 4.9, 7), x + (alongX ? 0 : out * 0.09), 4.9 + (top - 4.9) / 2, z + (alongX ? out * 0.09 : 0)));
    for (let f = 0; f < 4; f++) {
      if (hash(seed + f * 3.3) < 0.35) continue;
      const y = 6.4 + f * 3.3;
      if (y + 0.4 > maxY) continue;
      const side = hash(seed + f) < 0.5 ? -1 : 1, ux = x + (alongX ? side * 0.75 : out * 0.26), uz = z + (alongX ? out * 0.26 : side * 0.75);
      condenser(b, unit, cage, alongX, out, ux, y, uz);
    }
  };
  // south side of Des Voeux Road Central
  for (let x = B.minX + 3; x < B.maxX - 2; x += 7.5) {
    const sx = x + (hash(x) - 0.5) * 3, w = wallSouth(cols, sx, S.dvrc.southKerb);
    if (!(w.at < S.dvrc.southKerb + 11)) continue;
    sign(sx, 7.9 + hash(x + 9) * 1.6, w.at, true, -1, x * 1.7);
    if (hash(x + 4) < 0.6) services(sx + 1.6, w.at, true, -1, x * 2.3, w.maxY);
  }
  // west side of Ice House Street
  for (let z = B.minZ + 5; z < S.dvrc.northKerb - 4; z += 8.5) {
    const sz = z + (hash(z + 2) - 0.5) * 3, w = wallWest(cols, sz, S.iceHouse.westKerb);
    if (!(w.at > S.iceHouse.westKerb - 9)) continue;
    sign(w.at, 7.9 + hash(z + 7) * 1.6, sz, false, 1, z * 1.3);
    if (hash(z + 6) < 0.6) services(w.at, sz + 1.6, false, 1, z * 2.9, w.maxY);
  }
  return n;
}
