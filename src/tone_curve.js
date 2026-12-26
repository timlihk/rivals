// The display transform of the camera layer (tunables: src/config_camera.js TONE). Scene-linear Rec.709 in,
// display-linear Rec.709 out (the sRGB transfer follows in the pass). Steps:
//   1. Rec.709 -> Rec.2020 -> AgX inset (compresses saturated colours so they can go to white)
//   2. log2 encoding over [minEv, maxEv]; contrast scales the stops round mid-grey (mid-grey keeps its value) and,
//      past TONE.toe.from stops under it, eases back toward TONE.toe.slope (shadowStops below): the mid-tones and
//      the highlights keep the map's contrast, open shade is not stretched down into the sigmoid's flat foot
//   3. AgX sigmoid (6th-order fit), look saturation in the encoded domain
//   4. AgX outset, linearise (2.2), back to Rec.709
//   5. hue kept: the output's chroma is turned back to the input's hue (an opponent plane), so a saturated light or
//      a muzzle flash keeps its colour while it rolls off toward white instead of drifting to yellow
// JS mirror (for the tests: monotonic, mid-grey anchored, hue held) and the GLSL used by the display passes.
import { TONE } from './config_camera.js';

const SRGB_TO_2020 = [[0.6274, 0.3293, 0.0433], [0.0691, 0.9195, 0.0113], [0.0164, 0.0880, 0.8956]];
const R2020_TO_SRGB = [[1.6605, -0.5876, -0.0728], [-0.1246, 1.1329, -0.0083], [-0.0182, -0.1006, 1.1187]];
const INSET = [[0.856627153315983, 0.0951212405381588, 0.0482516061458583], [0.137318972929847, 0.761241990602591, 0.101439036467562], [0.11189821299995, 0.0767994186031903, 0.811302368396859]];
const OUTSET = [[1.1271005818144368, -0.11060664309660323, -0.016493938717834573], [-0.1413297634984383, 1.157823702216272, -0.016493938717834257], [-0.14132976349843826, -0.11060664309660294, 1.2519364065950405]];
const mul = (M, v) => M.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
const clamp01 = (v) => Math.min(1, Math.max(0, v));
export const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export function sigmoid(x) {
  const x2 = x * x, x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}

// Opponent plane of linear RGB: a = r - (g + b) / 2, b = sqrt(3) / 2 (g - b); hue = atan2(b, a).
export const opponent = (c) => [c[0] - 0.5 * (c[1] + c[2]), 0.8660254 * (c[1] - c[2])];
export const hueDeg = (c) => { const [a, b] = opponent(c); return (Math.atan2(b, a) * 180) / Math.PI; };

export function keepHue(src, dst, k) {
  const a = opponent(src), b = opponent(dst), la = Math.hypot(...a), lb = Math.hypot(...b);
  if (la < 1e-6 || lb < 1e-6 || k <= 0) return dst;
  let x = b[0] / lb + (a[0] / la - b[0] / lb) * k, y = b[1] / lb + (a[1] / la - b[1] / lb) * k;
  const n = Math.hypot(x, y) || 1;
  x = (x / n) * lb; y = (y / n) * lb;
  const m = (dst[0] + dst[1] + dst[2]) / 3;
  return [m + (x * 2) / 3, m - x / 3 + y / 1.7320508, m - x / 3 - y / 1.7320508];
}

// Stops under mid-grey after the contrast, for a value d stops under it (d < 0: above mid-grey, plain contrast).
// Down to toe.from the contrast is whole; below, each further stop counts as toe.slope + (contrast - toe.slope) /
// (1 + e / toe.width) stops, e being the stops past toe.from. Monotonic; a contrast at or under toe.slope is left alone.
export function shadowStops(d, contrast, toe = TONE.toe) {
  const e = Math.max(d - toe.from, 0), ks = Math.max(contrast - toe.slope, 0);
  return d * contrast - e * ks * (1 - 1 / (1 + e / toe.width));
}

// p: { contrast, saturation, hueKeep, toe } override TONE. rgb: scene-linear, already exposed.
export function filmic(rgb, p = {}) {
  const t = { ...TONE, ...p }, span = t.maxEv - t.minEv, piv = (Math.log2(t.pivot) - t.minEv) / span;
  let c = mul(INSET, mul(SRGB_TO_2020, rgb.map((v) => Math.max(v, 0))));
  c = c.map((v) => sigmoid(clamp01(piv - shadowStops((piv - (Math.log2(Math.max(v, 1e-10)) - t.minEv) / span) * span, t.contrast, t.toe) / span)));
  const y = lum(c);
  c = c.map((v) => y + (v - y) * t.saturation);
  c = mul(R2020_TO_SRGB, mul(OUTSET, c).map((v) => Math.pow(Math.max(0, v), 2.2)));
  return keepHue(rgb, c, t.hueKeep).map(clamp01);
}

// GLSL: `vec3 filmicCurve(vec3 c, float contrast, float sat, float hueK)`. Uniform-free so it can go into any pass.
const f = (v) => Number(v).toFixed(7);
const m3 = (M) => `mat3(${[0, 1, 2].map((col) => M.map((r) => f(r[col])).join(', ')).join(', ')})`;
export const FILMIC_GLSL = `
vec3 camOpp(vec3 c) { return vec3(c.r - 0.5 * (c.g + c.b), 0.8660254 * (c.g - c.b), (c.r + c.g + c.b) / 3.0); }
vec3 filmicCurve(vec3 src, float contrast, float sat, float hueK) {
  const float lo = ${f(TONE.minEv)}, span = ${f(TONE.maxEv - TONE.minEv)}, piv = ${f((Math.log2(TONE.pivot) - TONE.minEv) / (TONE.maxEv - TONE.minEv))};
  vec3 c = ${m3(INSET)} * (${m3(SRGB_TO_2020)} * max(src, 0.0));
  vec3 d = (piv - (log2(max(c, 1e-10)) - lo) / span) * span, e = max(d - ${f(TONE.toe.from)}, 0.0); // stops under mid-grey, and past the toe's start
  d = d * contrast - e * max(contrast - ${f(TONE.toe.slope)}, 0.0) * (1.0 - 1.0 / (1.0 + e / ${f(TONE.toe.width)}));
  c = clamp(piv - d / span, 0.0, 1.0);
  vec3 x2 = c * c, x4 = x2 * x2;
  c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + 0.4298 * x2 + 0.1191 * c - 0.00232;
  float y = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = y + (c - y) * sat;
  c = ${m3(R2020_TO_SRGB)} * pow(max(${m3(OUTSET)} * c, 0.0), vec3(2.2));
  vec3 a = camOpp(src), b = camOpp(c);
  float la = length(a.xy), lb = length(b.xy);
  if (hueK > 0.0 && la > 1e-6 && lb > 1e-6) {
    vec2 h = normalize(mix(b.xy / lb, a.xy / la, hueK) + 1e-7) * lb;
    c = vec3(b.z + h.x * 2.0 / 3.0, b.z - h.x / 3.0 + h.y / 1.7320508, b.z - h.x / 3.0 - h.y / 1.7320508);
  }
  return clamp(c, 0.0, 1.0);
}
`;

// Contrast of a map's look: its film.curve above / below the reference raises / lowers the transform's contrast.
export const mapContrast = (curve, t = TONE) => Math.max(0.8, t.contrast * (1 + t.curveK * ((curve ?? t.curveRef) - t.curveRef)));
