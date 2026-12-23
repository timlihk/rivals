// Reticle projection (src/reticle_math.js): mrad -> device pixels. The stadia table below is the contract
// between the reticle data, the GPU overlay and the HUD: a mark at N mrad must land N * pxPerMrad pixels
// from the optical centre, which must itself be exactly the centre of the drawing buffer.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RETICLE_MATH, halfWidthPx, projectPoint, projectReticle, pxPerMrad,
  reticleRadiusMrad, reticleView,
} from '../src/reticle_math.js';
import { RETICLE_CFG, holoSpec, milDotSpec, milHashSpec, chevronSpec, redDotSpec } from '../src/reticle_spec.js';
import { fovForMagnification } from '../src/aim_optics.js';

// reticle builders by id, so the tables below read like the game's optic ids
const RETICLES_SPEC = { dot: redDotSpec, holo: holoSpec, bdc: chevronSpec, mildot: milDotSpec, mildot_hash: milHashSpec };

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b} (eps ${eps})`);
const DEG = Math.PI / 180;

test('pxPerMrad is the tangent projection and inverts', () => {
  for (const fov of [8, 23.7, 60, 80, 103]) {
    for (const h of [720, 900, 1080, 1640]) {
      const s = pxPerMrad(fov, h);
      close(s, h / (2 * Math.tan((fov * DEG) / 2)) / 1000, 1e-12);
    }
  }
  // 1 mrad at 80 deg over 900 px is 0.536 px: a 2 MOA dot is sub-pixel at 1x, which is why the layer floors
  // its stroke width (RETICLE_MATH.minHalfPx) instead of scaling the angular size.
  close(pxPerMrad(80, 900), 900 / (2 * Math.tan(40 * DEG)) / 1000, 1e-12);
  assert.throws(() => pxPerMrad(0, 900), RangeError);
  assert.throws(() => pxPerMrad(NaN, 900), TypeError);
  assert.throws(() => pxPerMrad(180, 900), RangeError);
  assert.throws(() => pxPerMrad(80, -1), RangeError);
});

test('the view is centred exactly on the optical centre at any resolution and DPR', () => {
  for (const [w, h] of [[1600, 900], [1601, 901], [1180, 820], [2360, 1640], [2560, 1440], [3840, 2160]]) {
    const v = reticleView({ fovDeg: 40, widthPx: w, heightPx: h });
    const c = projectPoint(0, 0, v);
    assert.equal(c.x, w / 2, 'centre x must be exactly half the width');
    assert.equal(c.y, h / 2, 'centre y must be exactly half the height');
    // a symmetric pair of marks is symmetric about the centre, with no half-pixel bias
    const a = projectPoint(-6, -4, v), b = projectPoint(6, 4, v);
    close(a.x + b.x, w, 1e-9);
    close(a.y + b.y, h, 1e-9);
    close(a.x - c.x, c.x - b.x, 0);
    close(v.aspect, w / h, 1e-12);
  }
});

test('first focal plane: a stadia keeps its mrad and grows with magnification', () => {
  const W = 1600, H = 900;
  let prev = 0;
  for (const mag of [1, 1.25, 4, 6, 8, 12]) {
    const view = reticleView({ mag, widthPx: W, heightPx: H });
    close(view.fovDeg, fovForMagnification(mag), 1e-12);
    const s = view.pxPerMrad;
    assert.ok(s > prev, 'pxPerMrad grows with magnification');
    prev = s;
    // 5 mrad right of the aim point on the horizontal wire of the BDC ladder
    const p = projectPoint(5, 0, view);
    close(p.x, W / 2 + 5 * s, 1e-9);
    close(p.y, H / 2, 0);
    // and the ratio between two magnifications is the tangent ratio
    const mag4 = pxPerMrad(fovForMagnification(4, 80), H);
    close(mag4 / pxPerMrad(fovForMagnification(12, 80), H), Math.tan((fovForMagnification(12, 80) * DEG) / 2) / Math.tan((fovForMagnification(4, 80) * DEG) / 2), 1e-9);
  }
});

test('second focal plane freezes the pixel size at the calibrated magnification', () => {
  const W = 1600, H = 900;
  const base = reticleView({ mag: 4, widthPx: W, heightPx: H });
  for (const mag of [4, 8, 12]) {
    const sfp = reticleView({ mag, widthPx: W, heightPx: H, plane: 'sfp', focusMag: 4 });
    close(sfp.pxPerMrad, base.pxPerMrad, 1e-12);
    close(sfp.fovDeg, fovForMagnification(mag), 1e-12); // the image still zooms
  }
  const ffp = reticleView({ mag: 12, widthPx: W, heightPx: H, plane: 'ffp' });
  assert.ok(ffp.pxPerMrad > base.pxPerMrad * 2.9);
});

test('stadia pixel table: 4x chevron BDC, 6x hash and 12x mil-dot', () => {
  // [reticle, mag, mrad point, viewport] -> offset from the centre in device px
  const cases = [
    ['bdc', 4, { x: 0, y: -2 }, 1600, 900],
    ['bdc', 4, { x: -1.4, y: -2 }, 1180, 820],
    ['mildot_hash', 6, { x: 3, y: 0 }, 1600, 900],
    ['mildot', 12, { x: 0, y: -9 }, 1600, 900],
    ['mildot', 12, { x: 8, y: 0 }, 2360, 1640],
    ['dot', 1, { x: 0, y: 0 }, 1600, 900],
  ];
  for (const [id, mag, pt, w, h] of cases) {
    const view = reticleView({ mag, widthPx: w, heightPx: h });
    const spec = RETICLES_SPEC[id]();
    const px = projectReticle(spec, view);
    // every primitive must be projected with the same scale: check the first primitive's endpoints
    const p = spec.primitives[0];
    close(px[0].x0, w / 2 + p.a[0] * view.pxPerMrad, 1e-9);
    close(px[0].y0, h / 2 + p.a[1] * view.pxPerMrad, 1e-9);
    const probe = projectPoint(pt.x, pt.y, view);
    close(probe.x - w / 2, pt.x * view.pxPerMrad, 1e-9);
    close(probe.y - h / 2, pt.y * view.pxPerMrad, 1e-9);
    // the reticle fits the half height at 12x and is small at 1x (a sanity check on the units)
    const r = reticleRadiusMrad(spec) * view.pxPerMrad;
    assert.ok(r > 0.1 && r < h, id + ' extent ' + r.toFixed(1) + ' px out of ' + h);
  }
});

test('projectReticle floors the stroke width and reuses its output array', () => {
  const view = reticleView({ fovDeg: 80, widthPx: 1600, heightPx: 900 });
  const spec = RETICLES_SPEC.dot();
  const out = [];
  projectReticle(spec, view, out);
  for (const p of out) close(p.hw, RETICLE_MATH.minHalfPx, 0); // 2 MOA at 1x at 80 deg is 0.16 px: floored
  close(halfWidthPx(1, view), RETICLE_MATH.minHalfPx, 0);
  close(halfWidthPx(0.5, reticleView({ fovDeg: 1, widthPx: 1600, heightPx: 900 })), 0.5 * pxPerMrad(1, 900), 1e-9);
  assert.ok(out.length > 0);
  const before = out.length;
  projectReticle(RETICLES_SPEC.holo(), view, out);
  assert.notEqual(out.length, before);
  assert.equal(out.length, RETICLES_SPEC.holo().primitives.length);
  assert.throws(() => projectReticle({}, view), TypeError);
});

test('reticleRadiusMrad measures the drawn extent', () => {
  close(reticleRadiusMrad({ primitives: [{ a: [3, 4], b: [0, 0], w: 1 }] }), 6, 1e-12);
  close(reticleRadiusMrad(RETICLES_SPEC.dot()), RETICLE_CFG.moaMrad, 1e-12);
  assert.throws(() => reticleRadiusMrad(null), TypeError);
});
