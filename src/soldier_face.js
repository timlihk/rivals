// Face, eyes and goggles, baked once into the soldier atlas (soldier_atlas.js buildAtlasCanvases): the scanned
// head sheet is a soft 512 px JPEG with one roughness for everything on it. Here the skin is sharpened and given
// pores, its relief goes into the normal sheet, the eyeballs are painted in a patch of their own (white of the
// eye, iris, pupil, a small glint) and the goggle lens becomes dark glass. The roughness sheet's two spare
// channels carry the masks the shader needs: red = glass (eye, lens), blue = skin. No fragment cost on any tier.
import { EYE, LENS, SKIN } from './soldier_look_config.js';

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

function lattice(ix, iy) {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = lattice(ix, iy), b = lattice(ix + 1, iy), c = lattice(ix, iy + 1), d = lattice(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

// Colour (sRGB, 0..1) of the eyeball dx, dy source pixels from the centre of the iris.
export function eyeTexel(dx, dy) {
  const E = EYE, d = Math.hypot(dx, dy), len = d || 1;
  const lid = mix(E.lid, 1, smooth(-E.iris * 2.2, -E.iris * 0.6, dy));
  let c = mix3(E.sclera, E.rim, smooth(E.iris + 5, E.radius - 6, d)).map((v) => v * lid);
  // radial fibres: noise of the direction only, so it has no seam
  const fibre = 0.72 + 0.56 * vnoise(dx / len * 5.5 + 9.1, dy / len * 5.5 + 4.3);
  const iris = mix3(E.irisInner, E.irisOuter, smooth(E.pupil, E.iris * 0.92, d)).map((v) => v * fibre);
  const ring = smooth(E.iris - 2 * E.limbal, E.iris, d);
  c = mix3(c, mix3(iris, E.ring, ring * 0.85), 1 - smooth(E.iris - 0.3, E.iris + 0.9, d));
  c = mix3(c, [0.012, 0.012, 0.014], 1 - smooth(E.pupil - 0.4, E.pupil + 0.5, d));
  const G = E.glint, g = 1 - smooth(G.r * 0.45, G.r, Math.hypot(dx - G.at[0], dy - G.at[1]));
  return mix3(c, [1, 1, 1], g * G.k);
}

// Share of goggle lens at a head-sheet pixel (0..1, soft edge).
export function lensMask(x, y) {
  const [x0, y0, x1, y1] = LENS.box, r = LENS.corner, N = LENS.notch;
  if (x < x0 - 2 || x > x1 + 2 || y < y0 - 2 || y > y1 + 2) return 0;
  const qx = Math.abs(x - (x0 + x1) / 2) - (x1 - x0) / 2 + r, qy = Math.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2 + r;
  const sd = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  let m = 1 - smooth(-1, 1, sd);
  if (m > 0 && y > N.y) { const w = N.half + (y - N.y) * N.slope; m *= smooth(w - 1, w + 1, Math.abs(x - N.x)); }
  return m;
}

// Share of skin (0..1) at a head-sheet pixel, from the scan's own colour (u, v: 0..1 over the sheet). Hair,
// brows and stubble are warm too, but darker: they fade out, so a paler skin tone keeps its dark hair.
export function skinShare(r, g, b, u, v) {
  const I = SKIN.island;
  if (v > I.vMax || (u < I.mouth[0] && v > I.mouth[1])) return 0;
  const lum = r * 0.299 + g * 0.587 + b * 0.114;
  return r > g * 1.06 && g >= b * 0.9 && lum < 0.85 ? smooth(I.dark[0], I.dark[1], lum) : 0;
}

// 3 x 3 box blur of a w x h float field (edges clamped).
function blur(src, w, h) {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const xx = x + i < 0 ? 0 : x + i >= w ? w - 1 : x + i, yy = y + j < 0 ? 0 : y + j >= h ? h - 1 : y + j;
      s += src[yy * w + xx];
    }
    out[y * w + x] = s / 9;
  }
  return out;
}

// The head sheet's pixels in place: col / nor = RGBA bytes of the colour and normal sheets (w x h, same size).
// Returns { lum, skin, glass } float fields for the roughness pass.
export function bakeHeadPixels(col, nor, w, h) {
  const n = w * h, s = w / 512, lum = new Float32Array(n), skin = new Float32Array(n), glass = new Float32Array(n);
  for (let p = 0; p < n; p++) {
    const r = col[p * 4] / 255, g = col[p * 4 + 1] / 255, b = col[p * 4 + 2] / 255;
    lum[p] = r * 0.299 + g * 0.587 + b * 0.114;
    skin[p] = skinShare(r, g, b, (p % w) / w, Math.floor(p / w) / h);
  }
  const soft = blur(lum, w, h), mask = blur(skin, w, h), fine = s >= 0.75;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x, q = p * 4, m = mask[p];
    const L = lensMask((x + 0.5) / s, (y + 0.5) / s) * (lum[p] > LENS.gasket ? 1 : 0);
    glass[p] = L;
    if (L > 0) for (let c = 0; c < 3; c++) col[q + c] = Math.round(mix(col[q + c], LENS.tint[c] * 255 + col[q + c] * LENS.keep, L));
    if (m <= 0) continue;
    // sharper, with pores (one texel is about 0.8 mm of face) and a slow change of colour under the skin
    let f = 1 + SKIN.sharpen * (lum[p] - soft[p]) / Math.max(lum[p], 0.05);
    if (fine) f *= 1 + SKIN.pores * (lattice(x, y) - 0.5);
    f = mix(1, Math.min(1.5, Math.max(0.6, f)), m);
    const warm = SKIN.mottle * (vnoise(x / s / 13 + 3.1, y / s / 13 + 7.7) - 0.5) * 2 * m;
    col[q] = Math.min(255, Math.round(col[q] * f * (1 + warm)));
    col[q + 1] = Math.min(255, Math.round(col[q + 1] * f));
    col[q + 2] = Math.min(255, Math.round(col[q + 2] * f * (1 - warm)));
    // relief: darker is deeper (pores, creases, stubble); red falls and green rises towards the slope
    const xl = x > 0 ? p - 1 : p, xr = x < w - 1 ? p + 1 : p, yu = y > 0 ? p - w : p, yd = y < h - 1 ? p + w : p;
    const k = SKIN.relief * m * 255 * Math.max(1, s);
    nor[q] = Math.max(0, Math.min(255, Math.round(nor[q] - (soft[xr] - soft[xl]) * k)));
    nor[q + 1] = Math.max(0, Math.min(255, Math.round(nor[q + 1] + (soft[yd] - soft[yu]) * k)));
  }
  return { lum, skin: mask, glass };
}

// Roughness-sheet pixels of the head (rw x rh RGBA bytes, the colour sheet is div times larger): green keeps the
// roughness, red becomes the glass mask and blue the skin mask.
export function bakeHeadRoughness(rough, rw, rh, fields, w, div) {
  for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) {
    const p = Math.min(w - 1, Math.floor((x + 0.5) * div)) + Math.min(fields.lum.length / w - 1, Math.floor((y + 0.5) * div)) * w;
    const q = (y * rw + x) * 4, sk = fields.skin[p], gl = fields.glass[p];
    let g = rough[q + 1] / 255;
    if (sk > 0) {
      const n = vnoise(x / rw * 23 + 2.3, y / rh * 23 + 4.1);
      g = mix(g, SKIN.rough + (n - 0.5) * SKIN.roughNoise - SKIN.oil * smooth(0.2, 0.31, fields.lum[p]), sk);
    }
    g = mix(g, LENS.rough, gl);
    rough[q] = Math.round(gl * 255);
    rough[q + 1] = Math.round(clamp01(g) * 255);
    rough[q + 2] = Math.round(sk * 255);
  }
}

// Paints the eye patch: colour bytes (size x size RGBA) and, in the roughness sheet, wet glass everywhere on it.
export function paintEye(col, size) {
  const k = size / (2 * EYE.radius); // patch pixels per source pixel
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const c = eyeTexel((x + 0.5 - size / 2) / k, (y + 0.5 - size / 2) / k), q = (y * size + x) * 4;
    col[q] = Math.round(c[0] * 255); col[q + 1] = Math.round(c[1] * 255); col[q + 2] = Math.round(c[2] * 255); col[q + 3] = 255;
  }
}

// Atlas pass. cc / nc / rc: 2D contexts of the colour, normal and roughness canvases; head / eye: their
// rectangles in full-size atlas pixels; k: atlas scale; div: colour pixels per roughness pixel.
export function bakeFace(cc, nc, rc, head, eye, k, div) {
  const px = (r, d) => [Math.round(r[0] * d), Math.round(r[1] * d), Math.max(1, Math.round(r[2] * d)), Math.max(1, Math.round(r[3] * d))];
  const [x, y, w, h] = px(head, k), [rx, ry, rw, rh] = px(head, k / div);
  const col = cc.getImageData(x, y, w, h), nor = nc.getImageData(x, y, w, h), rough = rc.getImageData(rx, ry, rw, rh);
  const fields = bakeHeadPixels(col.data, nor.data, w, h);
  bakeHeadRoughness(rough.data, rw, rh, fields, w, w / rw);
  cc.putImageData(col, x, y); nc.putImageData(nor, x, y); rc.putImageData(rough, rx, ry);
  if (!eye) return; // another man's head island: the eyeballs keep the one painted patch
  const [ex, ey, es] = px(eye, k), [qx, qy, qs] = px(eye, k / div);
  const patch = cc.createImageData(es, es);
  paintEye(patch.data, es);
  cc.putImageData(patch, ex, ey);
  rc.fillStyle = `rgb(${Math.round(EYE.glass * 255)},${Math.round(EYE.rough * 255)},0)`;
  rc.fillRect(qx, qy, qs, qs);
}
