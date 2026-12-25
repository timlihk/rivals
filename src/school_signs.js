// Signs of the Hillside School map, drawn into one 1024 x 1024 canvas atlas when the map loads (no image
// files): generic room plates in Traditional Chinese and English, level numbers, the SUMMER BREAK banner
// and four notice boards of plain paper sheets. No names, crests or logos.
import * as THREE from 'three';
import { withAO } from './materials.js';
import { place } from './geo.js';
import { signFaceGeo } from './sign_geo.js';
import { scSplit } from './school_tier.js';

const AW = 1024, AH = 1024, CW = 256, CH = 64, SW = 512, NH = 243;
const FONT = '"PingFang HK","PingFang TC","Hiragino Sans CNS","Microsoft JhengHei","Noto Sans CJK TC",sans-serif';
// [key, Chinese, English, background, text]
export const SC_SIGNS = [
  ['library', '圖書館', 'LIBRARY', '#1d4f6e', '#f4f1e6'], ['gym', '體育館', 'GYM', '#1d4f6e', '#f4f1e6'],
  ['pool', '泳池', 'POOL', '#1d4f6e', '#f4f1e6'], ['lab1', '實驗室一', 'LAB 1', '#1d4f6e', '#f4f1e6'],
  ['lab2', '實驗室二', 'LAB 2', '#1d4f6e', '#f4f1e6'], ['art', '美術室', 'ART', '#1d4f6e', '#f4f1e6'],
  ['music', '音樂室', 'MUSIC', '#1d4f6e', '#f4f1e6'], ['canteen', '食堂', 'CANTEEN', '#1d4f6e', '#f4f1e6'],
  ['level1', '一樓', 'LEVEL 1', '#e8e4d8', '#22313a'], ['level2', '二樓', 'LEVEL 2', '#e8e4d8', '#22313a'],
  ['level3', '三樓', 'LEVEL 3', '#e8e4d8', '#22313a'], ['level4', '四樓', 'LEVEL 4', '#e8e4d8', '#22313a'],
];
// Room plates beside the teaching level's doors: [key, number, Chinese, English], and the floor directory.
export const SC_PLATES = [['r301', '301', '課室', 'CLASSROOM'], ['r302', '302', '課室', 'CLASSROOM'], ['r303', '303', '實驗室一', 'LAB 1'], ['r304', '304', '實驗室二', 'LAB 2']];
export const SC_DIRECTORY = [['4', '正門 · 巴士站', 'MAIN ENTRANCE · BUS'], ['3', '課室 301-302 · 實驗室 303-304 · 食堂', 'CLASSROOMS · LABS · CANTEEN'],
  ['2', '圖書館 · 美術室 · 音樂室 · 球場', 'LIBRARY · ART · MUSIC · COURT'], ['1', '體育館 · 泳池', 'GYM · POOL']];
export const SC_NOTICES = ['notice1', 'notice2', 'notice3', 'notice4'];
const cache = new WeakMap();

function text(ctx, s, x, y, maxW, size, weight) {
  let px = size;
  for (let i = 0; i < 6; i++) {
    ctx.font = weight + ' ' + px + 'px ' + FONT;
    const w = (ctx.measureText(s) || {}).width || s.length * px * 0.6;
    if (w <= maxW) break;
    px = Math.floor((px * maxW) / w);
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y);
}

// Deterministic notice board, 2.0 x 0.95 m at 256 px to the metre: a felt field (green, grey-blue or cork by
// the seed) in a thin aluminium frame; A4 and A5 sheets in two loose rows, each a little turned, with a
// shadow under its free edge, a pin, a grey heading and rules that stand for text (some a plain block or a
// ruled grid); gaps where a sheet has gone, leaving its pin and a less faded patch. No words.
function notice(ctx, x0, y0, w, h, seed) {
  let r = seed;
  const rnd = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
  const felt = [['#2e4a3c', 12], ['#34475a', 10], ['#7d6a4c', 18], ['#3d4f4c', 10]][seed % 4];
  ctx.fillStyle = felt[0]; ctx.fillRect(x0, y0, w, h);
  for (let i = 0; i < 2600; i++) { ctx.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.06)'; ctx.fillRect(x0 + rnd() * w, y0 + rnd() * h, 1 + rnd(), 1 + rnd()); }
  const cols = ['#e4e3dc', '#e8e6dd', '#dfded6', '#e6e0c8', '#d3dde0', '#e2d2ce', '#d6dfcf'], pins = ['#a8362b', '#2f5d8a', '#c9aa35', '#3d7a4a', '#d8d8d4'];
  const cw = 60, n = Math.floor((w - 24) / cw);
  for (let row = 0; row < 2; row++) for (let i = 0; i < n; i++) {
    const a5 = rnd() < 0.2, land = rnd() < 0.15, sw = (a5 ? 38 : 54) * (land ? 1.41 : 1), sh = (a5 ? 54 : 76) / (land ? 1.41 : 1);
    const sx = x0 + 14 + i * cw + (rnd() - 0.5) * 10, sy = y0 + 16 + row * (h / 2 - 8) + rnd() * 18, gone = rnd();
    if (land) i++;
    ctx.save(); ctx.translate(sx + sw / 2, sy + sh / 2); ctx.rotate((rnd() - 0.5) * 0.1);
    if (gone < 0.3) { // an empty place: the unfaded felt and the pin left behind
      if (gone < 0.2) { ctx.fillStyle = 'rgba(0,0,0,0.10)'; ctx.fillRect(-sw / 2, -sh / 2, sw, sh); }
      if (gone > 0.08) { ctx.fillStyle = pins[Math.floor(rnd() * 5)]; ctx.beginPath(); ctx.arc(0, -sh / 2 + 4, 2, 0, 6.2832); ctx.fill(); }
      ctx.restore(); continue;
    }
    ctx.fillStyle = 'rgba(0,0,0,0.38)'; ctx.fillRect(-sw / 2 + 1.5, -sh / 2 + 2.5, sw, sh);
    ctx.fillStyle = cols[rnd() < 0.7 ? Math.floor(rnd() * 3) : 3 + Math.floor(rnd() * 4)]; ctx.fillRect(-sw / 2, -sh / 2, sw, sh);
    const g = ctx.createLinearGradient(0, sh / 2 - 12, 0, sh / 2); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.10)');
    ctx.fillStyle = g; ctx.fillRect(-sw / 2, sh / 2 - 12, sw, 12);     // the free edge curls away from the light
    ctx.fillStyle = 'rgba(40,46,54,0.7)'; ctx.fillRect(-sw * 0.38, -sh * 0.36, sw * (0.35 + 0.35 * rnd()), 2.5);
    const kind = rnd();
    let ly = -sh * 0.25;
    if (kind < 0.18) { // a ruled grid (a rota, a plan of the week)
      ctx.strokeStyle = 'rgba(50,55,60,0.5)'; ctx.lineWidth = 0.6;
      for (let gx = 0; gx <= 5; gx++) { ctx.beginPath(); ctx.moveTo(-sw * 0.38 + gx * sw * 0.152, ly); ctx.lineTo(-sw * 0.38 + gx * sw * 0.152, sh * 0.38); ctx.stroke(); }
      for (let gy = ly; gy <= sh * 0.385; gy += (sh * 0.38 - ly) / 6) { ctx.beginPath(); ctx.moveTo(-sw * 0.38, gy); ctx.lineTo(sw * 0.38, gy); ctx.stroke(); }
    } else {
      if (kind < 0.4) { ctx.fillStyle = ['rgba(70,95,120,0.45)', 'rgba(140,85,65,0.4)', 'rgba(85,110,75,0.4)'][i % 3]; ctx.fillRect(-sw * 0.38, ly, sw * 0.76, sh * 0.26); ly += sh * 0.32; }
      ctx.fillStyle = 'rgba(50,50,55,0.45)';
      for (; ly < sh * 0.4; ly += 3.2) ctx.fillRect(-sw * 0.38, ly, sw * (0.4 + 0.36 * rnd()), 0.9);
    }
    ctx.fillStyle = pins[Math.floor(rnd() * 5)]; ctx.beginPath(); ctx.arc(0, -sh / 2 + 4, 2.2, 0, 6.2832); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(-0.9, -sh / 2 + 2.7, 1, 1);
    ctx.restore();
  }
  ctx.strokeStyle = '#8d9093'; ctx.lineWidth = 6; ctx.strokeRect(x0 + 3, y0 + 3, w - 6, h - 6);
  ctx.strokeStyle = 'rgba(20,22,24,0.55)'; ctx.lineWidth = 1; ctx.strokeRect(x0 + 6.5, y0 + 6.5, w - 13, h - 13);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1; ctx.strokeRect(x0 + 1, y0 + 1, w - 2, h - 2);
}

function atlas(M) {
  if (cache.has(M)) return cache.get(M);
  const canvas = document.createElement('canvas'), cells = new Map();
  canvas.width = AW; canvas.height = AH;
  const ctx = canvas.getContext('2d');
  const cell = (key, cx, cy, w, h) => cells.set(key, [cx / AW, 1 - (cy + h) / AH, (cx + w) / AW, 1 - cy / AH]);
  SC_SIGNS.forEach(([key, zh, en, bg, fg], i) => {
    const cx = (i % 2) * CW, cy = Math.floor(i / 2) * CH;
    ctx.fillStyle = bg; ctx.fillRect(cx, cy, CW, CH);
    ctx.strokeStyle = fg; ctx.lineWidth = 2; ctx.strokeRect(cx + 4, cy + 4, CW - 8, CH - 8);
    ctx.fillStyle = fg;
    text(ctx, zh, cx + CW * 0.3, cy + CH / 2, CW * 0.46, 34, '600');
    text(ctx, en, cx + CW * 0.73, cy + CH / 2, CW * 0.42, 24, '700');
    cell(key, cx, cy, CW, CH);
  });
  const by = 6 * CH; // banner row: vinyl fabric weave, slight crease shading, corner grommets
  ctx.fillStyle = '#f2ede0'; ctx.fillRect(0, by, SW, CH);
  for (let gx = 0; gx < SW; gx += 4) { ctx.fillStyle = gx % 8 ? 'rgba(0,0,0,0.025)' : 'rgba(255,255,255,0.03)'; ctx.fillRect(gx, by, 2, CH); }
  for (const fx of [95, 220, 345, 430]) {
    const fg = ctx.createLinearGradient(fx - 18, by, fx + 18, by + CH);
    fg.addColorStop(0, 'rgba(0,0,0,0)'); fg.addColorStop(0.5, 'rgba(30,28,22,0.06)'); fg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fg; ctx.fillRect(fx - 18, by, 36, CH);
  }
  ctx.fillStyle = '#cf5230'; ctx.fillRect(0, by, SW, 8); ctx.fillRect(0, by + CH - 8, SW, 8);
  ctx.fillStyle = '#1f3d52';
  text(ctx, '暑假  SUMMER BREAK', SW / 2, by + CH / 2, SW - 40, 38, '800');
  for (const gx of [12, SW / 2, SW - 12]) for (const gy of [by + 4, by + CH - 4]) {
    ctx.fillStyle = '#55492e'; ctx.beginPath(); ctx.arc(gx, gy, 3.2, 0, 6.2832); ctx.fill();
    ctx.fillStyle = '#b89f64'; ctx.beginPath(); ctx.arc(gx, gy, 2.2, 0, 6.2832); ctx.fill();
    ctx.fillStyle = '#242628'; ctx.beginPath(); ctx.arc(gx, gy, 1.1, 0, 6.2832); ctx.fill();
  }
  cell('banner', 0, by, SW, CH);
  ctx.fillStyle = '#22313a'; ctx.fillRect(0, 8 * CH, SW, CH); // name board: generic words
  ctx.fillStyle = '#e8e4d8';
  text(ctx, '教學大樓  MAIN BUILDING', SW / 2, 8 * CH + CH / 2, SW - 48, 36, '700');
  cell('name', 0, 8 * CH, SW, CH);
  SC_PLATES.forEach(([key, no, zh, en], i) => {   // room plates: the number large, the room's name in both languages under a rule
    const px = (i % 4) * 128, py = 9 * CH;
    ctx.fillStyle = '#1d4f6e'; ctx.fillRect(px, py, 128, CH);
    ctx.fillStyle = '#f4f1e6'; text(ctx, no, px + 34, py + CH / 2, 56, 30, '800');
    ctx.fillRect(px + 64, py + 10, 1.5, CH - 20);
    text(ctx, zh, px + 96, py + 22, 56, 17, '600'); text(ctx, en, px + 96, py + 45, 56, 10, '700');
    cell(key, px, py, 128, CH);
  });
  { const dy = 10 * CH, dh = 256;                  // the directory: a head and a row a level, top level first
    ctx.fillStyle = '#e8e4d8'; ctx.fillRect(0, dy, SW, dh);
    ctx.fillStyle = '#1d4f6e'; ctx.fillRect(0, dy, SW, 46);
    ctx.fillStyle = '#f4f1e6'; text(ctx, '樓層指南  DIRECTORY', SW / 2, dy + 24, SW - 60, 26, '700');
    SC_DIRECTORY.forEach(([lv, zh, en], i) => {
      const ry = dy + 46 + i * 52;
      if (i % 2) { ctx.fillStyle = 'rgba(29,79,110,0.07)'; ctx.fillRect(0, ry, SW, 52); }
      ctx.fillStyle = '#1d4f6e'; ctx.fillRect(14, ry + 8, 40, 36);
      ctx.fillStyle = '#f4f1e6'; text(ctx, lv, 34, ry + 27, 30, 26, '800');
      ctx.fillStyle = '#22313a'; text(ctx, zh, 68 + 215, ry + 18, 430, 19, '600'); text(ctx, en, 68 + 215, ry + 39, 430, 12, '700');
    });
    cell('directory', 0, dy, SW, dh); }
  SC_NOTICES.forEach((key, i) => { const ny = i * NH; notice(ctx, SW, ny, SW, NH, 17 + i * 37); cell(key, SW, ny, SW, NH); });   // the right half of the atlas
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mat = withAO(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, metalness: 0.02, emissiveMap: tex, emissive: new THREE.Color(SC_SIGN_LAMP, SC_SIGN_LAMP * 0.93, SC_SIGN_LAMP * 0.8) }), 'simple');
  const out = { cells, mat };
  cache.set(M, out);
  return out;
}

// The atlas on two materials, for a plate that sits at one depth on the high tier and another below it.
export function signSplit(M) { return scSplit(atlas(M).mat); }

// Two-sided plate of atlas cell `key`, w x h m, centred at (x, y, z), turned by ry; its two faces sit
// t m either side of the centre (t = half the thickness of what it is mounted on). mat: another material
// carrying the same atlas (a tier copy, src/school_tier.js).
export function signFace(b, M, key, x, y, z, w, h, ry = 0, t = 0.02, mat = null) {
  const A = atlas(M), g = signFaceGeo(A.cells.get(key), w, h, ry, t);
  if (g) b.add(mat || A.mat, place(g, x, y, z));
}

// One-sided plate on a wall: (x, z) on the wall surface, n = outward normal [nx, nz].
// With P (the school's materials) the plate is the face of a folded steel tray SC_SIGN.d deep whose rim shows
// SC_SIGN.rim round the print, hung SC_SIGN.gap off the wall on two rails (drawn only).
// Signs carry a share of their print as lamp light, as the room finishes do (school_look.js LAMP): without it the
// indoor ones are black on the low tier, which has no light indoors to show them by.
export const SC_SIGN_LAMP = 0.24;
export const SC_SIGN = { d: 0.03, rim: 0.022, gap: 0.012 };
export function wallSign(b, M, key, x, y, z, w, h, n, P = null) {
  const ry = Math.atan2(n[0], n[1]);
  if (P) {
    const S = SC_SIGN, ax = Math.abs(n[0]) > 0.5, hw = w / 2 + S.rim, hh = h / 2 + S.rim;
    const box = (mat, u0, u1, y0, y1, d0, d1) => { const c = (u0 + u1) / 2, dm = (d0 + d1) / 2, sx = ax ? d1 - d0 : u1 - u0, sz = ax ? u1 - u0 : d1 - d0;
      b.box(mat, x + (ax ? n[0] * dm : c), (y0 + y1) / 2, z + (ax ? c : n[1] * dm), sx, y1 - y0, sz, { collide: false }); };
    box(P.rail, -hw, hw, y - hh, y + hh, S.gap, S.d - 0.001);
    for (const u of [-w * 0.3, w * 0.3]) box(P.metalDark, u - 0.02, u + 0.02, y - hh + 0.03, y + hh - 0.03, 0, S.gap);
  }
  signFace(b, M, key, x + n[0] * 0.03, y, z + n[1] * 0.03, w, h, ry, 0.01);
}
