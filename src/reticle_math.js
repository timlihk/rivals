// Reticle projection maths (pure: no THREE, no DOM). Turns reticle geometry measured in mrad
// (src/aim_reticles.js) into device pixels for a given field of view and drawing-buffer size, and back.
// Shared by the GPU overlay (src/reticle_shader.js, src/scope_overlay.js), the DOM HUD (if a reticle ever
// has to be placed in the HUD) and the unit tests, so every consumer agrees on where the aiming point is.
//
// Conventions. Reticle angles: mrad with the aiming point at (0, 0), +x right and +y up. Pixels: device
// pixels of the drawing buffer, x right and y UP from the bottom-left corner (the gl_FragCoord frame);
// use toScreenY() for DOM / CSS coordinates, which run y down from the top.
//
// First focal plane (FFP) vs second (SFP). A reticle is data in mrad, so it is FFP by construction: the
// angular size of every stadia is fixed and its pixel size grows with magnification because pxPerMrad uses
// the *current* field of view. `plane: 'sfp'` freezes the pixel size at the optic's lowest magnification
// instead (the reticle stays small while the image zooms), which is what a second-focal-plane scope does.
import { OPTICS, fovForMagnification } from './aim_optics.js';
import { numerics } from './mathx.js';

/** Projection tuning. */
export const RETICLE_MATH = {
  minHalfPx: 0.85, // CSS px: thinnest a stadia is drawn (a 0.03 mrad etch at 1x is 0.06 px otherwise); 1.7 px
                   // wide holds through a tablet's upscale and a 720p frame
  aaPx: 1.0,      // width of the analytic edge ramp, device px
};

const DEG = Math.PI / 180;

const { finite, positive } = numerics('reticle_math');

function fovCheck(fov, name) {
  positive(fov, name);
  if (fov >= 179) throw new RangeError('reticle_math: ' + name + ' must be < 179');
  return fov;
}

/**
 * Device pixels per milliradian at the centre of a perspective view. A vertical field of view of `fovDeg`
 * over `heightPx` device pixels maps the tangent plane: pxPerMrad = height / (2 tan(fov / 2)) / 1000.
 * @param {number} fovDeg vertical field of view, deg (0 < fov < 179)
 * @param {number} heightPx drawing-buffer height, device px
 * @returns {number} device px per mrad at the centre of the view
 */
export function pxPerMrad(fovDeg, heightPx) {
  fovCheck(fovDeg, 'fovDeg');
  positive(heightPx, 'heightPx');
  return heightPx / (2 * Math.tan((fovDeg * DEG) / 2)) / 1000;
}

/**
 * The view a reticle is projected into.
 * @param {{ fovDeg?: number, mag?: number, baseFovDeg?: number, widthPx: number, heightPx: number,
 *   plane?: 'ffp'|'sfp', focusMag?: number }} input `fovDeg` wins over `mag`; `focusMag` is the
 *   magnification an SFP reticle is calibrated at (default 1, i.e. the optic's lowest power)
 * @returns {{ fovDeg: number, widthPx: number, heightPx: number, pxPerMrad: number, cx: number, cy: number,
 *   aspect: number, plane: 'ffp'|'sfp' }}
 */
export function reticleView(input) {
  if (!input) throw new TypeError('reticle_math: reticleView needs an input object');
  const widthPx = positive(input.widthPx, 'widthPx');
  const heightPx = positive(input.heightPx, 'heightPx');
  const base = input.baseFovDeg === undefined ? OPTICS.baseFovDeg : fovCheck(input.baseFovDeg, 'baseFovDeg');
  const plane = input.plane === 'sfp' ? 'sfp' : 'ffp';
  const fovDeg = input.fovDeg === undefined
    ? fovForMagnification(positive(input.mag === undefined ? 1 : input.mag, 'mag'), base)
    : fovCheck(input.fovDeg, 'fovDeg');
  // an SFP reticle is drawn at the pixel scale of the magnification it is calibrated at
  const scaleFov = plane === 'sfp'
    ? fovForMagnification(positive(input.focusMag === undefined ? 1 : input.focusMag, 'focusMag'), base)
    : fovDeg;
  return {
    fovDeg, widthPx, heightPx, pxPerMrad: pxPerMrad(scaleFov, heightPx),
    cx: widthPx / 2, cy: heightPx / 2, aspect: widthPx / heightPx, plane,
  };
}

/**
 * Device px of a reticle point. The aiming point (0, 0) lands exactly on the optical centre
 * (width / 2, height / 2) - no rounding, so a reticle can be pixel-centred at any resolution and DPR.
 * @param {number} xMrad + right
 * @param {number} yMrad + up
 * @param {ReturnType<typeof reticleView>} view
 * @returns {{ x: number, y: number }} device px, y up from the bottom
 */
export function projectPoint(xMrad, yMrad, view) {
  finite(xMrad, 'xMrad');
  finite(yMrad, 'yMrad');
  return { x: view.cx + xMrad * view.pxPerMrad, y: view.cy + yMrad * view.pxPerMrad };
}

/**
 * Stroke half-width in device px, floored so that fine etched stadia stay visible at low magnification.
 * @param {number} halfMrad half-width in mrad, >= 0
 * @param {ReturnType<typeof reticleView>} view
 * @param {number} [minPx] floor, device px (default RETICLE_MATH.minHalfPx)
 * @returns {number} half-width, device px
 */
export function halfWidthPx(halfMrad, view, minPx = RETICLE_MATH.minHalfPx) {
  finite(halfMrad, 'halfMrad');
  positive(minPx, 'minPx');
  if (halfMrad < 0) throw new RangeError('reticle_math: halfMrad must be >= 0');
  return Math.max(halfMrad * view.pxPerMrad, minPx);
}

/**
 * Flatten a reticle spec (src/reticle_spec.js) into device-pixel capsules, the same list the GPU layer
 * draws. Allocates (tests, HUD placement), so the renderer builds its buffers from `spec.primitives` once
 * instead. `out` may be passed to reuse an array.
 * @param {{ primitives: Array<{ a: number[], b: number[], w: number, illum?: number, alpha?: number }> }} spec
 * @param {ReturnType<typeof reticleView>} view
 * @param {Array<object>} [out]
 * @returns {Array<{ x0: number, y0: number, x1: number, y1: number, hw: number, illum: number, alpha: number }>}
 */
export function projectReticle(spec, view, out = []) {
  if (!spec || !Array.isArray(spec.primitives)) throw new TypeError('reticle_math: spec.primitives is missing');
  out.length = 0;
  for (const p of spec.primitives) {
    const a = projectPoint(p.a[0], p.a[1], view);
    const b = projectPoint(p.b[0], p.b[1], view);
    out.push({
      x0: a.x, y0: a.y, x1: b.x, y1: b.y, hw: halfWidthPx(p.w, view),
      illum: p.illum ? 1 : 0, alpha: p.alpha === undefined ? 1 : p.alpha,
    });
  }
  return out;
}

/**
 * Bounding radius of a reticle in mrad (0 for an empty spec): how much of the view it covers, used to size
 * the reticle's raster bounds and to check that stadia fit inside the lens.
 * @param {{ primitives: Array<{ a: number[], b: number[], w: number }> }} spec
 * @returns {number} mrad
 */
export function reticleRadiusMrad(spec) {
  if (!spec || !Array.isArray(spec.primitives)) throw new TypeError('reticle_math: spec.primitives is missing');
  let r = 0;
  for (const p of spec.primitives) {
    const w = p.w || 0;
    r = Math.max(r, Math.hypot(p.a[0], p.a[1]) + w, Math.hypot(p.b[0], p.b[1]) + w);
  }
  return r;
}
