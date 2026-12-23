// Photo-scanned PBR texture sets (Poly Haven, CC0) -> assets/tex/<key>_{col,nor,arm}.webp at 1K
// (or `size` px for hero sets seen up close at eye level; `src` picks the download resolution).
// col: sRGB albedo. nor: OpenGL-convention tangent normal. arm: R=AO G=roughness B=metalness.
// Sets marked `tint` get a neutral grey paint layer (tinted per material in the game) and keep the
// photographed rust/chips in colour, with a rust mask in alpha.
import path from 'node:path';
import { download, decodeRGBA, polyFiles, polyInfo, writeWebp, LIN, toSrgb } from './io.mjs';

const N = 1024;
// `q` = WebP quality [col, nor, arm] (default 84, 92, 88). `gain` scales the linear albedo (sets that are tinted per material need a light, neutral base).
export const TEXTURES = [
  { key: 'floor', id: 'asphalt_04' }, // grey cast concrete slab (despite the name)
  { key: 'wall', id: 'concrete_wall_007', sat: 0.5 },
  { key: 'corr', id: 'rusty_painted_metal', tint: { neutral: 0.62, chroma: [0.05, 0.12], dark: [0.62, 0.32] } },
  { key: 'wood', id: 'wood_planks' },
  { key: 'planks', id: 'weathered_brown_planks', sat: 0.8 },
  { key: 'sand', id: 'dense_sand' },
  { key: 'stone', id: 'sandstone_blocks_08' },
  { key: 'asphalt', id: 'asphalt_pit_lane' },
  { key: 'tread', id: 'metal_plate', sat: 0.55 },
  { key: 'paint', id: 'green_metal_rust', tint: { neutral: 0.66, chroma: [0.035, 0.09], dark: [0.55, 0.3], rust: [0.16, 0.055, 0.018] } },
  // world-detail pass (gravel, town plaster / roof tiles / brick / cobbles)
  { key: 'gravel', id: 'rocky_trail', q: [82, 76, 80] },
  { key: 'plaster', id: 'red_plaster_weathered', sat: 0.22, gain: 1.9, q: [82, 80, 82] },
  { key: 'roof', id: 'clay_roof_tiles_02', q: [82, 78, 80] },
  { key: 'brick', id: 'red_brick_03', q: [82, 78, 80] },
  { key: 'cobble', id: 'cobblestone_floor_08', q: [82, 78, 80] },
];

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Per-channel median of the linear colour (the dominant paint colour).
function medianColour(px) {
  const med = [];
  for (let c = 0; c < 3; c++) {
    const hist = new Uint32Array(256);
    for (let i = c; i < px.length; i += 4) hist[px[i]]++;
    let acc = 0, v = 0;
    while (acc + hist[v] < px.length / 8) acc += hist[v++];
    med.push(LIN[v]);
  }
  return med;
}

function blurMask(m, w, h) { // tileable 3x3 box blur
  const out = new Float32Array(m.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += m[((y + dy + h) % h) * w + ((x + dx + w) % w)];
    out[y * w + x] = s / 9;
  }
  return out;
}

// Paint -> neutral grey (keeps its photographed shading), rust/chips -> original colour, mask -> alpha.
function neutralize(px, opt) {
  const P = medianColour(px);
  const sumP = P[0] + P[1] + P[2], lumP = 0.2126 * P[0] + 0.7152 * P[1] + 0.0722 * P[2];
  const n = px.length / 4, mask = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = LIN[px[i * 4]], g = LIN[px[i * 4 + 1]], b = LIN[px[i * 4 + 2]];
    const s = r + g + b + 1e-6, lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const dc = Math.abs(r / s - P[0] / sumP) + Math.abs(g / s - P[1] / sumP) + Math.abs(b / s - P[2] / sumP);
    // lighter-than-paint deviations are touch-ups or dust, not rust: they stay in the paint layer
    const chroma = smooth(opt.chroma[0], opt.chroma[1], dc) * smooth(1.25, 0.95, lum / lumP);
    mask[i] = Math.max(chroma, smooth(opt.dark[0], opt.dark[1], lum / lumP));
  }
  const side = Math.round(Math.sqrt(n));
  const m = blurMask(mask, side, side);
  const out = new Uint8Array(px.length);
  for (let i = 0; i < n; i++) {
    const k = m[i];
    const lum = 0.2126 * LIN[px[i * 4]] + 0.7152 * LIN[px[i * 4 + 1]] + 0.0722 * LIN[px[i * 4 + 2]];
    const grey = Math.min(1, (lum / lumP) * opt.neutral);
    for (let c = 0; c < 3; c++) {
      // optional recolour of the exposed metal to a rust tone that keeps the photo's shading
      const src = opt.rust ? Math.min(1, opt.rust[c] * (lum / lumP) * 1.6) : LIN[px[i * 4 + c]];
      out[i * 4 + c] = Math.round(toSrgb(grey + (src - grey) * k) * 255);
    }
    out[i * 4 + 3] = Math.round(k * 255);
  }
  return { out, paint: P };
}

function desaturate(px, amount) {
  for (let i = 0; i < px.length; i += 4) {
    const l = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    for (let c = 0; c < 3; c++) px[i + c] = Math.round(l + (px[i + c] - l) * amount);
  }
  return px;
}

function gainLinear(px, k) {
  for (let i = 0; i < px.length; i += 4) for (let c = 0; c < 3; c++) px[i + c] = Math.round(toSrgb(Math.min(1, LIN[px[i + c]] * k)) * 255);
  return px;
}

function pick(files, map, res = '1k') {
  const f = files[map]?.[res];
  const src = f?.png || f?.jpg;
  if (!src) throw new Error(`no ${res} ${map}`);
  return src.url;
}

export async function processTexture(t, outDir) {
  const files = await polyFiles(t.id);
  const info = await polyInfo(t.id);
  const S = t.size || N, q = t.q || [84, 92, 88];
  const [colF, norF, armF] = await Promise.all(['Diffuse', 'nor_gl', 'arm'].map((m) => download(pick(files, m, t.src))));
  let col = decodeRGBA(colF, S, S);
  let meta = {};
  if (t.tint) { const r = neutralize(col, t.tint); col = r.out; meta.paint = r.paint; }
  if (t.sat !== undefined) col = desaturate(col, t.sat);
  if (t.gain) col = gainLinear(col, t.gain);
  const name = (s) => path.join(outDir, `${t.key}_${s}.webp`);
  const sizes = {
    col: writeWebp(col, S, S, name('col'), t.tint ? ['-q', String(q[0]), '-alpha_q', '90', '-exact'] : ['-q', String(q[0]), '-noalpha']),
    nor: writeWebp(decodeRGBA(norF, S, S), S, S, name('nor'), ['-q', String(q[1]), '-sharp_yuv', '-noalpha']),
    arm: writeWebp(decodeRGBA(armF, S, S), S, S, name('arm'), ['-q', String(q[2]), '-noalpha']),
  };
  return {
    key: t.key, id: t.id, name: info.name, authors: Object.keys(info.authors || {}),
    dimensions_mm: info.dimensions, files: Object.keys(sizes).map((s) => `tex/${t.key}_${s}.webp`), sizes, ...meta,
  };
}
