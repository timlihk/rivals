// PEAKREAL foliage: leaf textures for The Peak built from photo-scanned leaves (Poly Haven island_tree_02,
// CC0): each scanned leaf is cut out of the leaf sheet and stamped, turned and scaled, into the same layouts as
// the painted textures it replaces, so the cards, their UVs, wind and instancing stay as they are.
//   leaves_wood.ktx2   the woodland atlas (src/peak_foliage.js ATLAS: two crown sprays, a ragged edge spray,
//                      an opaque tile the trunks read their colour from)
//   leaves_broad.ktx2  the near trees' leaf card (src/namwai_flora.js leafTexture 'broad', fine set)
//   leaves_shrub.ktx2  the shrubs' leaf card (leafTexture 'shrub', fine set)
// Colours: each texture's mean leaf colour is brought to the painted one's (linear, per channel, hue kept in
// part), so a crown is no lighter or darker than before. The cut-out (alpha) uses each leaf a little fatter,
// as the painted set does, so a crown keeps its fullness when minified.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { download, pick } from './fetch.mjs';
import { basis } from './encode.mjs';
import { TIERS } from './sources.mjs';

const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const srgb = (v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

// The leaf sheet as linear RGBA floats at `size` px.
function loadSheet(diff, alpha, size, work) {
  const raw = path.join(work, 'sheet.rgba');
  execFileSync('magick', [diff, alpha, '-alpha', 'off', '-compose', 'CopyOpacity', '-composite', '-resize', `${size}x${size}!`, '-depth', '8', 'RGBA:' + raw]);
  const b = fs.readFileSync(raw);
  fs.rmSync(raw);
  return { w: size, h: size, px: b };
}

// Bounding boxes of the separate leaves (4-connected runs of alpha > 127) bigger than minArea px.
function cutLeaves(sheet, minArea) {
  const { w, h, px } = sheet, seen = new Uint8Array(w * h), out = [];
  for (let i = 0; i < w * h; i++) {
    if (seen[i] || px[i * 4 + 3] < 128) continue;
    const stack = [i];
    seen[i] = 1;
    let x0 = w, y0 = h, x1 = 0, y1 = 0, n = 0;
    while (stack.length) {
      const j = stack.pop(), x = j % w, y = (j / w) | 0;
      n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (const k of [j - 1, j + 1, j - w, j + w]) {
        if (k < 0 || k >= w * h || seen[k] || px[k * 4 + 3] < 128) continue;
        if (Math.abs((k % w) - x) > 1) continue;
        seen[k] = 1; stack.push(k);
      }
    }
    if (n >= minArea && y1 - y0 > x1 - x0) out.push({ x0, y0, x1, y1 });
  }
  return out;
}

// Mean linear colour of the opaque texels of the cut leaves.
function meanOf(sheet, leaves) {
  const m = [0, 0, 0];
  let n = 0;
  for (const L of leaves) for (let y = L.y0; y <= L.y1; y++) for (let x = L.x0; x <= L.x1; x++) {
    const i = (y * sheet.w + x) * 4;
    if (sheet.px[i + 3] < 200) continue;
    for (let c = 0; c < 3; c++) m[c] += lin(sheet.px[i + c]);
    n++;
  }
  return m.map((v) => v / Math.max(1, n));
}

// Bilinear RGBA sample of the sheet (alpha 0 outside the leaf's box).
function sample(sheet, L, u, v) {
  const x = L.x0 + u * (L.x1 - L.x0), y = L.y0 + v * (L.y1 - L.y0);
  if (x < L.x0 || x > L.x1 || y < L.y0 || y > L.y1) return null;
  const xi = Math.min(sheet.w - 2, Math.floor(x)), yi = Math.min(sheet.h - 2, Math.floor(y)), fx = x - xi, fy = y - yi, out = [0, 0, 0, 0];
  for (const [dx, dy, wt] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) {
    const i = ((yi + dy) * sheet.w + xi + dx) * 4;
    for (let c = 0; c < 4; c++) out[c] += sheet.px[i + c] * wt;
  }
  return out;
}

// A canvas: linear colour, coverage (what the colour shows) and the fatter cut-out.
const canvas = (n) => ({ n, col: new Float32Array(n * n * 3), cov: new Float32Array(n * n), cut: new Float32Array(n * n) });

// One leaf stamped with its tip along angle `ang`, `len` px long, tinted by `tint` (linear gains).
function stamp(cv, sheet, L, cx, cy, ang, len, tint, gain, clip) {
  const aspect = (L.x1 - L.x0) / (L.y1 - L.y0), wid = len * aspect, c = Math.cos(ang), s = Math.sin(ang);
  const R = Math.ceil(len * 0.6 + wid);
  for (let y = Math.floor(cy - R); y <= cy + R; y++) for (let x = Math.floor(cx - R); x <= cx + R; x++) {
    if (x < clip[0] || y < clip[1] || x >= clip[2] || y >= clip[3]) continue;
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
    const along = dx * c + dy * s, across = -dx * s + dy * c;
    const i = y * cv.n + x;
    for (const [scale, fat] of [[1, false], [1.12, true]]) {
      const u = across / (wid * scale) + 0.5, v = 0.5 - along / (len * scale);
      const p = sample(sheet, L, u, v);
      if (!p || p[3] < 8) continue;
      const a = p[3] / 255;
      if (fat) { cv.cut[i] = Math.max(cv.cut[i], a); continue; }
      for (let k = 0; k < 3; k++) cv.col[i * 3 + k] = cv.col[i * 3 + k] * (1 - a) + lin(p[k]) * gain[k] * tint[k] * a;
      cv.cov[i] = cv.cov[i] * (1 - a) + a;
    }
  }
}

// Writes the canvas as an sRGB PNG (colour where covered, the mean leaf colour bled under the cut-out edge).
function writePng(cv, file, bleed) {
  const { n } = cv, buf = Buffer.alloc(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const k = cv.cov[i];
    for (let c = 0; c < 3; c++) buf[i * 4 + c] = srgb(clamp(k > 0.02 ? cv.col[i * 3 + c] / k : bleed[c], 0, 1));
    buf[i * 4 + 3] = Math.round(255 * clamp(Math.max(cv.cut[i], cv.cov[i]), 0, 1));
  }
  const raw = file + '.rgba';
  fs.writeFileSync(raw, buf);
  execFileSync('magick', ['-size', `${n}x${n}`, '-depth', '8', 'RGBA:' + raw, '-flip', 'PNG32:' + file]);
  fs.rmSync(raw);
}

// A twig drawn as a thin dark line (colour and cut-out), from (x0, y0) to (x1, y1), `w` px wide.
function twigLine(cv, x0, y0, x1, y1, w, col, clip) {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2);
  for (let k = 0; k <= n; k++) {
    const t = k / n, cx = x0 + (x1 - x0) * t, cy = y0 + (y1 - y0) * t, r = Math.max(0.5, w * (1 - 0.6 * t));
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      if (x < clip[0] || y < clip[1] || x >= clip[2] || y >= clip[3]) continue;
      const a = clamp(r + 0.5 - Math.hypot(x + 0.5 - cx, y + 0.5 - cy), 0, 1), i = y * cv.n + x;
      if (a <= 0) continue;
      for (let c = 0; c < 3; c++) cv.col[i * 3 + c] = cv.col[i * 3 + c] * (1 - a) + col[c] * a;
      cv.cov[i] = cv.cov[i] * (1 - a) + a; cv.cut[i] = Math.max(cv.cut[i], a);
    }
  }
}

// A mass of leafy twigs filling a tile (PHOTO-peak): leaves `len` px long sit in pairs along short twigs,
// as they grow, and the twigs are laid in three depths, the deep ones first and darkest, so a card carries
// the look of a real spray seen from outside the crown: small leaves, shaded gaps, a ragged outline with
// holes. o: { ox, oy, size, len, twigs, reach (share of the tile the mass fills), ragged (0 full .. 1 open) }.
function branches(cv, sheet, leaves, r, gain, o) {
  const { ox, oy, size, len, twigs, reach, ragged } = o, clip = [ox + 2, oy + 2, ox + size - 2, oy + size - 2];
  const cx = ox + size / 2, cy = oy + size / 2, R = reach * size;
  // the outline of the mass: a radius that wanders with the bearing, with a few deep bays
  const lob = Array.from({ length: 7 }, () => [r() * 6.283, 0.5 + r()]);
  const edge = (a) => { let k = 1; for (let i = 0; i < lob.length; i++) k += (0.05 + 0.03 * i * ragged) * Math.sin(a * (i + 2) + lob[i][0]) * lob[i][1]; return R * clamp(k, 0.45, 1.12); };
  const bark = [0.02, 0.016, 0.011];
  // the mass is made of clumps (the ends of boughs), each lit from above and dark underneath: a card then reads
  // as a piece of a crown about a metre across in its detail, not as one flat cut-out. Up is the top of the tile.
  const clumps = Array.from({ length: o.clumps || 9 }, () => { const a = r() * 6.283, d = Math.sqrt(r()) * R * 0.85; return [cx + Math.cos(a) * d, cy + Math.sin(a) * d, R * (0.28 + 0.2 * r())]; });
  const clumpLight = (x, y) => {
    let best = 1e9, k = 1;
    for (const [qx, qy, qr] of clumps) { const d = Math.hypot(x - qx, y - qy) / qr; if (d < best) { best = d; k = clamp(0.5 - (y - qy) / qr * 0.5, 0, 1); } }
    return 0.32 + 1.0 * k;
  };
  for (const [share, tone] of [[0.34, 0.34], [0.36, 0.62], [0.30, 1.0]]) {
    for (let t = 0, n = Math.round(twigs * share); t < n; t++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * edge(a) * (1 - 0.12 * ragged);
      if (ragged > 0 && r() < 0.35 * ragged * (1 - d / R)) continue;   // the open tiles are hollow in the middle
      let x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
      // a twig grows outward and a little up the tile, bending as it goes
      let dir = a + (r() - 0.5) * 1.9, bend = (r() - 0.5) * 0.22;
      const steps = 3 + Math.floor(r() * 4), gap = len * (0.42 + 0.16 * r()), tw = tone * (0.85 + 0.3 * r()) * clumpLight(x, y), warm = (r() - 0.45) * 0.16;
      const old = r() < 0.035;
      for (let s = 0; s <= steps; s++) {
        const nx = x + Math.cos(dir) * gap, ny = y + Math.sin(dir) * gap;
        if (s < steps) twigLine(cv, x, y, nx, ny, Math.max(0.6, len * 0.035), bark.map((v) => v * (0.6 + tone)), clip);
        const tip = s === steps;
        for (const side of tip ? [0] : [-1, 1]) {
          if (!tip && r() < 0.12) continue;
          const la = dir + side * (0.75 + 0.5 * r()) + (r() - 0.5) * 0.3, L = len * (0.72 + 0.5 * r()) * (tip ? 1.05 : 1);
          const k = tw * (0.86 + 0.28 * r());
          const tint = old ? [k * 1.5, k * 1.05, k * 0.55] : [k * (1 + warm), k, k * (1 - warm)];
          stamp(cv, sheet, leaves[(r() * leaves.length) | 0], x + Math.cos(la) * L * 0.5, y + Math.sin(la) * L * 0.5, la, L, tint, gain, clip);
        }
        x = nx; y = ny; dir += bend + (r() - 0.5) * 0.3;
      }
    }
  }
}

// Gains that bring the scanned mean to `target` (linear) with `hue` of the scan's own hue kept.
function gainTo(mean, target, hue) {
  const l = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return [0, 1, 2].map((c) => (target[c] / mean[c]) * (1 - hue) + (l(target) / l(mean)) * hue);
}

// Target mean leaf colours (linear) of the three textures (PHOTO-peak): the scan's own green, darkened to what
// a subtropical evergreen crown reflects (the lit side of a leaf about 0.06 in green); `hue` of gainTo keeps
// most of the scan's own hue. The shaders (src/peak_foliage.js) no longer brighten these.
const PAINTED = {
  wood: [0.026, 0.052, 0.015],
  broad: [0.030, 0.056, 0.014],
  shrub: [0.034, 0.064, 0.016],
};
// Atlas edge in px on the full tier (tablet: half) and the leaf length as a share of a card (tile) edge.
const LEAF_TEX = Object.freeze({ wood: 1024, broad: 512, shrub: 512 });

export async function processFoliage(a, d, outRoot, work) {
  const diff = await download(a.id, pick(d.files, 'leaves_diff', '2k', ['jpg', 'png']));
  const alpha = await download(a.id, pick(d.files, 'leaves_alpha', '2k', ['jpg', 'png']));
  const sheet = loadSheet(diff, alpha, 1024, work);
  const leaves = cutLeaves(sheet, 2000);
  if (leaves.length < 4) throw new Error('foliage: found ' + leaves.length + ' leaves in ' + a.id);
  const mean = meanOf(sheet, leaves), tiers = [];
  for (const [tier, f] of Object.entries(TIERS)) {
    const files = {};
    const build = (key, n, draw) => {
      const cv = canvas(n), r = rng(key.length * 977 + 512), gain = gainTo(mean, PAINTED[key], 0.35);
      draw(cv, r, gain, n);
      const png = path.join(work, `leaves_${key}_${tier}.png`), bleed = PAINTED[key];
      writePng(cv, png, bleed);
      files[key] = basis(png, path.join(outRoot, tier, `leaves_${key}.ktx2`), 'colAlpha', { srgb: true });
      if (!process.env.PEAKREAL_KEEP_PNG) fs.rmSync(png); // PEAKREAL_KEEP_PNG=1 leaves the textures in the work folder to look at
    };
    const px = (key) => Math.round(LEAF_TEX[key] * f);
    build('wood', px('wood'), (cv, r, gain, n) => {
      const h = n / 2;
      for (const ox of [0, h]) branches(cv, sheet, leaves, r, gain, { ox, oy: 0, size: h, len: h / 22, twigs: 250, reach: 0.4, ragged: 0.6 });
      branches(cv, sheet, leaves, r, gain, { ox: 0, oy: h, size: h, len: h / 22, twigs: 120, reach: 0.40, ragged: 1 });
      // the opaque tile the trunks read their colour from: plain bark brown
      for (let y = h; y < n; y++) for (let x = h; x < n; x++) {
        const i = y * n + x;
        cv.col[i * 3] = 0.105; cv.col[i * 3 + 1] = 0.082; cv.col[i * 3 + 2] = 0.058; cv.cov[i] = 1; cv.cut[i] = 1;
      }
    });
    build('broad', px('broad'), (cv, r, gain, n) => branches(cv, sheet, leaves, r, gain, { ox: 0, oy: 0, size: n, len: n / 20, twigs: 210, reach: 0.42, ragged: 0.35 }));
    build('shrub', px('shrub'), (cv, r, gain, n) => branches(cv, sheet, leaves, r, gain, { ox: 0, oy: 0, size: n, len: n / 24, twigs: 280, reach: 0.43, ragged: 0.2 }));
    const W = px('wood');
    tiers.push({ tier, size: W, bytes: files });
  }
  return { id: a.id, leaves: leaves.length, meanCol: mean.map((v) => +v.toFixed(4)), tiers };
}
