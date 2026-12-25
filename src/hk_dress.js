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

function wallNorth(cols, x, from) {
  let z = -Infinity, maxY = 0;
  for (const c of cols) if (!c.bulletPass && x > c.minX && x < c.maxX && c.maxY > 9 && c.minY < 5.5 && c.maxZ < from + 0.3 && c.maxZ > z) { z = c.maxZ; maxY = c.maxY; }
  return { at: z, maxY };
}
function wallEast(cols, z, from) {
  let x = Infinity, maxY = 0;
  for (const c of cols) if (!c.bulletPass && z > c.minZ && z < c.maxZ && c.maxY > 9 && c.minY < 5.5 && c.minX > from - 0.3 && c.minX < x) { x = c.minX; maxY = c.maxY; }
  return { at: x, maxY };
}

// Round 4, the upper walls: what was a sheer plane above the shop line gets the things an older Central block
// carries. LEDGE: a cast concrete air-conditioner ledge per storey on some service runs (two units stand on it, a
// drip stain's worth of shadow under it); VENT: a louvred plant-room grille; step: metres between service runs.
export const HK_DRESS = Object.freeze({ ledge: { w: 2.3, t: 0.09, d: 0.62, share: 0.55 }, vent: { w: 1.5, h: 0.9, share: 0.4 }, storey: 3.3, first: 6.4, storeys: 5, run: 0.75 });

export function buildDressing(b, M) {
  const cols = b.colliders, mat = signMaterial(M), { cells } = tradeSheet();
  // colours no other part of the map uses, so these are meshes of their own that a tier can hide (hkExtra)
  const steel = M.paint(0.201, 0.211, 0.221), pipe = M.paint(0.461, 0.441, 0.401), unit = M.paint(0.721, 0.721, 0.691), cage = M.paint(0.301, 0.311, 0.321), ledge = M.paint(0.431, 0.426, 0.411);
  for (const m of [steel, pipe, unit, cage, ledge, mat]) m.userData.hkExtra = true;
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
    const D = HK_DRESS, ledged = hash(seed + 7.7) < D.ledge.share;
    for (let f = 0; f < D.storeys; f++) {
      if (hash(seed + f * 3.3) < (ledged ? 0.15 : 0.35)) continue;
      const y = D.first + f * D.storey;
      if (y + 0.4 > maxY) continue;
      const side = hash(seed + f) < 0.5 ? -1 : 1, ux = x + (alongX ? side * 0.75 : out * 0.26), uz = z + (alongX ? out * 0.26 : side * 0.75);
      condenser(b, unit, cage, alongX, out, ux, y, uz);
      if (!ledged) continue;
      // the ledge under the unit, a second unit beside it on most, and the bracket shadows the slab gives the wall
      const L = D.ledge, lx = x + (alongX ? side * 0.2 : out * L.d / 2), lz = z + (alongX ? out * L.d / 2 : side * 0.2), ly = y - 0.32 - L.t / 2;
      b.add(ledge, place(boxGeo(alongX ? L.w : L.d, L.t, alongX ? L.d : L.w, 0.012), lx, ly, lz));
      b.add(ledge, place(boxGeo(alongX ? L.w : 0.05, 0.16, alongX ? 0.05 : L.w), x + (alongX ? side * 0.2 : out * (L.d - 0.025)), ly + 0.12, z + (alongX ? out * (L.d - 0.025) : side * 0.2)));
      if (hash(seed + f * 5.1) < 0.7) condenser(b, unit, cage, alongX, out, ux - (alongX ? side * 1.05 : 0), y, uz - (alongX ? 0 : side * 1.05));
    }
  };
  // a louvred grille flat on the wall: a dark recess, its frame and seven blades
  const vent = (x, y, z, alongX, out, maxY) => {
    const V = HK_DRESS.vent;
    if (y + V.h / 2 > maxY - 0.3) return;
    const o = out * 0.035, cx = x + (alongX ? 0 : o), cz = z + (alongX ? o : 0);
    b.add(cage, place(boxGeo(alongX ? V.w : 0.07, V.h, alongX ? 0.07 : V.w), cx, y, cz));
    for (let i = 0; i < 7; i++) b.add(pipe, place(boxGeo(alongX ? V.w - 0.08 : 0.05, 0.035, alongX ? 0.05 : V.w - 0.08), cx + (alongX ? 0 : out * 0.04), y - V.h / 2 + (i + 0.5) * V.h / 7, cz + (alongX ? out * 0.04 : 0), 0, alongX ? out * 0.5 : 0, alongX ? 0 : -out * 0.5));
  };
  // a service run with no sign, between the signs: pipe, units, perhaps a grille
  const run = (x, z, alongX, out, seed, maxY) => {
    if (hash(seed + 2.2) > HK_DRESS.run) return;
    services(x, z, alongX, out, seed, maxY);
    if (hash(seed + 8.8) < HK_DRESS.vent.share) vent(x + (alongX ? 2.2 : 0), HK_DRESS.first + 0.3 + Math.floor(hash(seed + 9.9) * 3) * HK_DRESS.storey, z + (alongX ? 0 : 2.2), alongX, out, maxY);
  };
  // south side of Des Voeux Road Central
  for (let x = B.minX + 3; x < B.maxX - 2; x += 7.5) {
    const sx = x + (hash(x) - 0.5) * 3, w = wallSouth(cols, sx, S.dvrc.southKerb);
    if (!(w.at < S.dvrc.southKerb + 11)) continue;
    sign(sx, 7.9 + hash(x + 9) * 1.6, w.at, true, -1, x * 1.7);
    if (hash(x + 4) < 0.6) services(sx + 1.6, w.at, true, -1, x * 2.3, w.maxY);
    const hx = sx + 3.9, h2 = wallSouth(cols, hx, S.dvrc.southKerb);
    if (h2.at < S.dvrc.southKerb + 11) run(hx, h2.at, true, -1, x * 3.1 + 5, h2.maxY);
  }
  // north side of Des Voeux Road Central (service runs and grilles only: the signs hang on the south side)
  for (let x = B.minX + 5; x < B.maxX - 2; x += 6.5) {
    const sx = x + (hash(x + 21) - 0.5) * 3, w = wallNorth(cols, sx, S.dvrc.northKerb);
    if (w.at > S.dvrc.northKerb - 11) run(sx, w.at, true, 1, x * 2.7 + 11, w.maxY);
  }
  // east side of Ice House Street
  for (let z = B.minZ + 7; z < S.dvrc.northKerb - 4; z += 7) {
    const sz = z + (hash(z + 23) - 0.5) * 3, w = wallEast(cols, sz, S.iceHouse.eastKerb);
    if (w.at < S.iceHouse.eastKerb + 9) run(w.at, sz, false, -1, z * 3.3 + 13, w.maxY);
  }
  // west side of Ice House Street
  for (let z = B.minZ + 5; z < S.dvrc.northKerb - 4; z += 8.5) {
    const sz = z + (hash(z + 2) - 0.5) * 3, w = wallWest(cols, sz, S.iceHouse.westKerb);
    if (!(w.at > S.iceHouse.westKerb - 9)) continue;
    sign(w.at, 7.9 + hash(z + 7) * 1.6, sz, false, 1, z * 1.3);
    if (hash(z + 6) < 0.6) services(w.at, sz + 1.6, false, 1, z * 2.9, w.maxY);
    const hz = sz + 4.2, h2 = wallWest(cols, hz, S.iceHouse.westKerb);
    if (h2.at > S.iceHouse.westKerb - 9) run(h2.at, hz, false, 1, z * 3.7 + 3, h2.maxY);
  }
  return n;
}
