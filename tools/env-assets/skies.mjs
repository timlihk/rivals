// HDRI skies (Poly Haven pure-sky HDRIs, CC0) -> assets/sky/<key>.webp plus measured lighting data.
// The visible sky is stored as an 8-bit sRGB equirect of x / (1 + x) with x = k * radiance (an exactly
// invertible Reinhard curve, so highlights keep their range; sky.js decodes it), cropped to
// elevations ELMIN..90 deg and rolled so the sun sits at the azimuth the map layout was designed for.
// Direction convention (same as sky.js): u = atan2(z, x) / 2pi + 0.5, row 0 = zenith.
import path from 'node:path';
import { download, decodeHdr, polyFiles, polyInfo, writeWebp, toSrgb } from './io.mjs';

export const ELMIN = -4;
// azim: horizontal sun direction in the old sky.js convention (x = sin(azim), z = cos(azim)).
export const SKIES = [
  { key: 'freight', id: 'kloofendal_38d_partly_cloudy_puresky', azim: 128 },
  { key: 'pier', id: 'kloofendal_48d_partly_cloudy_puresky', azim: 140 },
  { key: 'bridge', id: 'table_mountain_1_puresky', azim: 100 },
];
const D2R = Math.PI / 180;
const KMED = 0.45;
const enc = (x) => toSrgb(x / (1 + x));

export function luminance(img) {
  const n = img.w * img.h, L = new Float32Array(n);
  for (let i = 0; i < n; i++) L[i] = 0.2126 * img.r[i] + 0.7152 * img.g[i] + 0.0722 * img.b[i];
  return L;
}
const dirOf = (x, y, w, h) => {
  const phi = ((x + 0.5) / w - 0.5) * 2 * Math.PI, el = (0.5 - (y + 0.5) / h) * Math.PI;
  return [Math.cos(el) * Math.cos(phi), Math.sin(el), Math.cos(el) * Math.sin(phi)];
};

// Sun centre (luminance-weighted centroid around the peak), in pixel coordinates.
export function findSun(img, L) {
  const { w, h } = img;
  let best = 0, bi = 0;
  for (let i = 0; i < w * (h >> 1); i++) if (L[i] > best) { best = L[i]; bi = i; }
  const px = bi % w, py = (bi / w) | 0;
  let sx = 0, sy = 0, sw = 0;
  for (let dy = -48; dy <= 48; dy++) for (let dx = -48; dx <= 48; dx++) {
    const y = py + dy, x = (px + dx + w) % w;
    if (y < 0 || y >= h) continue;
    const wt = Math.max(0, L[y * w + x] - 0.3 * best);
    sx += (px + dx) * wt; sy += y * wt; sw += wt;
  }
  return { x: sx / sw, y: sy / sw, peak: best };
}

// Integrates the sun disk above the local sky (annulus 2.5-4 deg) and flags its pixels.
export function measureSun(img, L, sun) {
  const { w, h } = img, sd = dirOf(sun.x - 0.5, sun.y - 0.5, w, h);
  const span = Math.ceil((4.5 / 180) * h), bg = [0, 0, 0];
  let bgN = 0;
  const inner = [];
  for (let dy = -span; dy <= span; dy++) for (let dx = -2 * span; dx <= 2 * span; dx++) {
    const y = Math.round(sun.y) + dy, x = (Math.round(sun.x) + dx + w) % w;
    if (y < 0 || y >= h) continue;
    const d = dirOf(x, y, w, h), ang = Math.acos(Math.min(1, d[0] * sd[0] + d[1] * sd[1] + d[2] * sd[2])) / D2R;
    const i = y * w + x;
    if (ang < 2.0) inner.push(i);
    else if (ang > 2.5 && ang < 4) { bg[0] += img.r[i]; bg[1] += img.g[i]; bg[2] += img.b[i]; bgN++; }
  }
  for (let c = 0; c < 3; c++) bg[c] /= bgN;
  const E = [0, 0, 0], dOm = (2 * Math.PI / w) * (Math.PI / h), mask = new Set();
  for (const i of inner) {
    const y = (i / w) | 0, cosEl = Math.cos((0.5 - (y + 0.5) / h) * Math.PI);
    E[0] += Math.max(0, img.r[i] - bg[0]) * dOm * cosEl;
    E[1] += Math.max(0, img.g[i] - bg[1]) * dOm * cosEl;
    E[2] += Math.max(0, img.b[i] - bg[2]) * dOm * cosEl;
    mask.add(i);
  }
  return { dir: sd, E, bg, mask };
}

// Horizontal sky irradiance (sun removed), horizon and zenith radiance, encode scale k.
export function skyStats(img, L, sunM) {
  const { w, h } = img, dOm = (2 * Math.PI / w) * (Math.PI / h);
  const E = [0, 0, 0], hor = [0, 0, 0], zen = [0, 0, 0], vals = [];
  let horN = 0, zenN = 0;
  for (let y = 0; y < h >> 1; y++) {
    const el = (0.5 - (y + 0.5) / h) * Math.PI, cz = Math.sin(el), ce = Math.cos(el);
    for (let x = 0; x < w; x++) {
      const i = y * w + x, sunPx = sunM.mask.has(i);
      const r = sunPx ? sunM.bg[0] : img.r[i], g = sunPx ? sunM.bg[1] : img.g[i], b = sunPx ? sunM.bg[2] : img.b[i];
      E[0] += r * cz * ce * dOm; E[1] += g * cz * ce * dOm; E[2] += b * cz * ce * dOm;
      if (el > 0.5 * D2R && el < 3 * D2R) { hor[0] += r; hor[1] += g; hor[2] += b; horN++; }
      if (el > 80 * D2R) { zen[0] += r; zen[1] += g; zen[2] += b; zenN++; }
      if (!sunPx && (x + y) % 7 === 0) vals.push(L[i]);
    }
  }
  vals.sort((a, b) => a - b);
  const median = vals[vals.length >> 1];
  // the median sky radiance encodes to x/(1+x) ~ 0.3 (about 150/255 after sRGB)
  return { E, horizon: hor.map((v) => v / horN), zenith: zen.map((v) => v / zenN), k: KMED / median, median };
}

// Roll so the sun lands on the target azimuth, crop to ELMIN..90, downsample by `div`, encode.
function encodeSky(img, sunM, k, azim, div, out, quality) {
  const { w, h } = img;
  const want = Math.atan2(Math.cos(azim * D2R), Math.sin(azim * D2R));
  const have = Math.atan2(sunM.dir[2], sunM.dir[0]);
  const shift = Math.round(((want - have) / (2 * Math.PI)) * w);
  const rows = Math.round(((90 - ELMIN) / 180) * h);
  const ow = w / div, oh = Math.floor(rows / div), px = new Uint8Array(ow * oh * 4);
  let seed = 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
    let r = 0, g = 0, b = 0;
    for (let sy = 0; sy < div; sy++) for (let sx = 0; sx < div; sx++) {
      const srcX = (((x * div + sx - shift) % w) + w) % w, i = (y * div + sy) * w + srcX;
      r += img.r[i]; g += img.g[i]; b += img.b[i];
    }
    const s = k / (div * div), o = (y * ow + x) * 4, dither = rnd() - rnd();
    px[o] = Math.max(0, Math.min(255, Math.round(enc(r * s) * 255 + dither)));
    px[o + 1] = Math.max(0, Math.min(255, Math.round(enc(g * s) * 255 + dither)));
    px[o + 2] = Math.max(0, Math.min(255, Math.round(enc(b * s) * 255 + dither)));
    px[o + 3] = 255;
  }
  const size = writeWebp(px, ow, oh, out, ['-q', String(quality), '-sharp_yuv', '-noalpha']);
  const rot = (2 * Math.PI * shift) / w, c = Math.cos(rot), s = Math.sin(rot), d = sunM.dir;
  // rolling the image by +shift columns rotates directions by +rot around +y in (x, z) -> phi + rot
  const dir = [d[0] * c - d[2] * s, d[1], d[0] * s + d[2] * c];
  return { size, width: ow, height: oh, dir };
}

const r4 = (v) => Math.round(v * 1e4) / 1e4;

export async function processSky(s, outDir, { res = '8k', div = 1, quality = 86 } = {}) {
  const files = await polyFiles(s.id), info = await polyInfo(s.id);
  const file = await download(files.hdri[res].hdr.url);
  const img = decodeHdr(file), L = luminance(img);
  const sun = findSun(img, L), sunM = measureSun(img, L, sun), st = skyStats(img, L, sunM);
  const enc = encodeSky(img, sunM, st.k, s.azim, div, path.join(outDir, `${s.key}.webp`), quality);
  const elev = Math.asin(enc.dir[1]) / D2R;
  return {
    key: s.key, id: s.id, name: info.name, authors: Object.keys(info.authors || {}), file: `sky/${s.key}.webp`, bytes: enc.size,
    width: enc.width, height: enc.height, elMin: ELMIN, k: r4(st.k),
    sunDir: enc.dir.map(r4), sunElevationDeg: r4(elev), sunPeak: r4(sun.peak),
    sunE: sunM.E.map(r4), skyE: st.E.map(r4), horizon: st.horizon.map(r4), zenith: st.zenith.map(r4), skyMedian: r4(st.median),
  };
}
