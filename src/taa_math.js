// Pure parts of the temporal anti-aliasing (tests: test/taa_math.test.mjs). The GLSL in src/taa_shader.js
// mirrors toYCoCg / fromYCoCg / clipToBox / feedbackFor / reactiveFeedback line for line.
import { halton } from './render_math.js';
import { TAA } from './config_camera.js';

// Sub-pixel jitter of frame i: Halton(2,3), centred on 0, `amp` pixels wide (range -amp/2 .. amp/2).
export function jitterAt(i, samples = TAA.samples, amp = TAA.jitter) {
  const n = Math.max(1, Math.floor(samples));
  const [x, y] = halton(((i % n) + n) % n);
  return [x * amp, y * amp];
}

// A camera cut: a jump of more than cutMove metres or a turn past the cosine cutTurn between two frames.
// pos / dir: {x, y, z}; dir unit length. A missing previous frame counts as a cut.
export function isCut(prevPos, prevDir, pos, dir, cfg = TAA) {
  if (!prevPos || !prevDir) return true;
  const dx = pos.x - prevPos.x, dy = pos.y - prevPos.y, dz = pos.z - prevPos.z;
  if (dx * dx + dy * dy + dz * dz > cfg.cutMove * cfg.cutMove) return true;
  return prevDir.x * dir.x + prevDir.y * dir.y + prevDir.z * dir.z < cfg.cutTurn;
}

const clamp01 = (v) => Math.min(1, Math.max(0, v));

// History weight for a pixel whose reprojection moved `px` pixels.
export function feedbackFor(px, cfg = TAA) {
  return cfg.feedback + (cfg.feedbackMove - cfg.feedback) * clamp01(px / cfg.moveFull);
}

// Variance-clip width for a pixel whose reprojection moved `px` pixels.
export function gammaFor(px, cfg = TAA) {
  return cfg.gamma + (cfg.gammaMove - cfg.gamma) * clamp01(px / cfg.moveFull);
}

// Additive effects leave the scene alpha above 1 (src/taa_shader.js): their pixels keep little history.
export function reactiveFeedback(fb, alpha, cfg = TAA) {
  const r = clamp01((alpha - 1) * cfg.reactive);
  return fb * (1 - r * (1 - cfg.reactiveFloor));
}

export const toYCoCg = ([r, g, b]) => [0.25 * r + 0.5 * g + 0.25 * b, 0.5 * r - 0.5 * b, -0.25 * r + 0.5 * g - 0.25 * b];
export const fromYCoCg = ([y, co, cg]) => [y + co - cg, y + cg, y - co - cg];

// Mean and standard deviation per channel of a list of YCoCg samples.
export function moments(samples) {
  const n = samples.length, m1 = [0, 0, 0], m2 = [0, 0, 0];
  for (const s of samples) for (let k = 0; k < 3; k++) { m1[k] += s[k]; m2[k] += s[k] * s[k]; }
  const mean = m1.map((v) => v / n);
  const sd = m2.map((v, k) => Math.sqrt(Math.max(v / n - mean[k] * mean[k], 0)));
  return { mean, sd };
}

// Variance clip: pull the history (YCoCg) along the line to the neighbourhood mean until it lies inside the box
// of mean +- gamma * sd. A history already inside is returned unchanged.
export function clipToBox(h, mean, sd, gamma) {
  const v = h.map((x, k) => x - mean[k]);
  const a = v.map((x, k) => Math.abs(x / (gamma * sd[k] + 1e-4)));
  const m = Math.max(...a);
  return m > 1 ? mean.map((x, k) => x + v[k] / m) : h.slice();
}

// One resolve of a pixel in the TAA's own terms (used by the tests to check ghost rejection end to end):
// cur and hist linear RGB, neighbours linear RGB (including cur), px = reprojection length, alpha = scene alpha.
export function resolvePixel({ cur, hist, neighbours, px = 0, alpha = 1, keep = 1 }, cfg = TAA) {
  const { mean, sd } = moments(neighbours.map(toYCoCg));
  const h = fromYCoCg(clipToBox(toYCoCg(hist), mean, sd, gammaFor(px, cfg)));
  const fb = reactiveFeedback(feedbackFor(px, cfg), alpha, cfg) * keep;
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const wc = (1 - fb) / (1 + lum(cur)), wh = fb / (1 + lum(h));
  return cur.map((c, k) => (c * wc + h[k] * wh) / Math.max(wc + wh, 1e-5));
}

// Blend state for a normal-blended transparent effect that should stay out of the TAA history (rain, snow):
// colour blends as three's NormalBlending, alpha adds its coverage on top of the scene's 1, so the resolve sees
// alpha above 1 there and keeps little history (src/taa_shader.js). `three` is passed in (this module stays pure).
export function reactiveBlend(three) {
  return {
    blending: three.CustomBlending, blendEquation: three.AddEquation,
    blendSrc: three.SrcAlphaFactor, blendDst: three.OneMinusSrcAlphaFactor,
    blendSrcAlpha: three.OneFactor, blendDstAlpha: three.OneFactor,
  };
}
