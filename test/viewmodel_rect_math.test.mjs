// The weapon pass's screen rectangle maths (src/viewmodel_rect_math.js): conservative for every visible point of a
// box, cut at the near plane and clipped to the screen, padded and clamped to the target.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cornersToNdc, hull2d, clipToScreen, ndcToPixels, unionRect } from '../src/viewmodel_rect_math.js';

// three.js perspective projection elements (column-major) for a vertical fov, aspect, near/far
function perspective(fovDeg, aspect, near, far) {
  const f = 1 / Math.tan((fovDeg * Math.PI) / 360), e = new Array(16).fill(0);
  e[0] = f / aspect; e[5] = f; e[10] = -(far + near) / (far - near); e[11] = -1; e[14] = (-2 * far * near) / (far - near);
  return e;
}
const project = (e, x, y, z) => [(e[0] * x + e[8] * z) / -z, (e[5] * y + e[9] * z) / -z];

// 8 view-space corners of a box: centre c, three orthogonal half-axes (rotated by angles a, b), half-sizes h
function boxCorners(c, a, b, h) {
  const ax = [[Math.cos(a), Math.sin(a), 0], [-Math.sin(a) * Math.cos(b), Math.cos(a) * Math.cos(b), Math.sin(b)]];
  ax.push([ax[0][1] * ax[1][2] - ax[0][2] * ax[1][1], ax[0][2] * ax[1][0] - ax[0][0] * ax[1][2], ax[0][0] * ax[1][1] - ax[0][1] * ax[1][0]]);
  const out = [], pt = (u, v, w) => [0, 1, 2].map((k) => c[k] + u * h[0] * ax[0][k] + v * h[1] * ax[1][k] + w * h[2] * ax[2][k]);
  for (let i = 0; i < 8; i++) out.push(...pt(i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1));
  return { out, pt };
}

test('every visible point of a box, cut at the near plane, projects inside its rectangle', () => {
  const e = perspective(50, 16 / 9, 0.01, 100);
  let seed = 7, inside = 0;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let k = 0; k < 400; k++) {
    const { out, pt } = boxCorners([rnd() - 0.5, rnd() - 0.6, 0.1 - rnd() * 0.8], rnd() * 6, rnd() * 6, [0.02 + rnd() * 0.2, 0.02 + rnd() * 0.1, 0.02 + rnd() * 0.1]);
    const ndc = cornersToNdc(out, e, 0.01);
    for (let i = 0; i < 60; i++) {
      const [x, y, z] = pt(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1);
      if (-z < 0.01) continue; // behind the near plane: clipped by the GPU
      const [px, py] = project(e, x, y, z);
      if (Math.abs(px) > 1 || Math.abs(py) > 1) continue; // off screen
      inside++;
      assert.ok(ndc && px >= ndc[0] - 1e-9 && px <= ndc[2] + 1e-9 && py >= ndc[1] - 1e-9 && py <= ndc[3] + 1e-9, 'visible point outside');
    }
  }
  assert.ok(inside > 1000, 'the test saw visible points');
});

test('a box reaching past the camera keeps only its on-screen part', () => {
  const e = perspective(50, 1, 0.01, 100);
  // an "upper arm" from beside the camera (behind it) down to low on the screen
  const c = [], A = [-0.2, -0.3, 0.05], B = [-0.05, -0.12, -0.3];
  for (let i = 0; i < 8; i++) { const p = i & 4 ? B : A; c.push(p[0] + (i & 1 ? 0.03 : -0.03), p[1] + (i & 2 ? 0.03 : -0.03), p[2]); }
  const ndc = cornersToNdc(c, e, 0.01);
  assert.ok(ndc[1] === -1 && ndc[0] > -1 && ndc[3] < 0, JSON.stringify(ndc));
});

test('an off-axis projection (view offset) shifts the rectangle with it', () => {
  const e = perspective(50, 1, 0.1, 100);
  e[8] = 0.2; e[9] = -0.1;
  const ndc = cornersToNdc(new Array(8).fill([0, 0, -2]).flat(), e, 0.1);
  assert.ok(Math.abs(ndc[0] + 0.2) < 1e-12 && Math.abs(ndc[1] - 0.1) < 1e-12);
});

test('a box behind the near plane or off screen has no rectangle', () => {
  const e = perspective(50, 1, 0.1, 100);
  assert.equal(cornersToNdc(boxCorners([0, 0, 1], 0, 0, [0.5, 0.5, 0.5]).out, e, 0.1), null);
  assert.equal(cornersToNdc(boxCorners([30, 0, -2], 0, 0, [0.5, 0.5, 0.5]).out, e, 0.1), null);
});

test('hull and screen clip', () => {
  assert.deepEqual(hull2d([[0, 0], [1, 0], [1, 1], [0, 1], [0.5, 0.5]]), [[0, 0], [1, 0], [1, 1], [0, 1]]);
  const c = clipToScreen([[0, 0], [3, 0], [0, 3]]);
  for (const [x, y] of c) assert.ok(x <= 1 + 1e-12 && y <= 1 + 1e-12);
  assert.equal(clipToScreen([[2, 2], [3, 2], [2, 3]]).length, 0);
});

test('pixels are padded, whole and clamped to the target', () => {
  assert.deepEqual(ndcToPixels([-0.5, -0.5, 0.5, 0.5], 200, 100, 2), [48, 23, 104, 54]);
  assert.deepEqual(ndcToPixels([-3, -3, 3, 3], 200, 100, 2), [0, 0, 200, 100]);
  assert.equal(ndcToPixels([1.5, 0, 2, 0.5], 200, 100, 2), null);
  assert.equal(ndcToPixels(null, 200, 100, 2), null);
});

test('union of rectangles', () => {
  assert.deepEqual(unionRect([0, 0, 10, 10], [5, 5, 10, 2]), [0, 0, 15, 10]);
  assert.deepEqual(unionRect(null, [1, 2, 3, 4]), [1, 2, 3, 4]);
  assert.equal(unionRect(null, null), null);
});

test('the scratch-buffer rectangle equals the reference built from hull2d and clipToScreen', async () => {
  const { boxNdc, growPixelBox } = await import('../src/viewmodel_rect_math.js');
  const reference = (c, e, near) => {
    const pts = [], proj = (x, y, d) => pts.push([e[0] * x / d - e[8], e[5] * y / d - e[9]]);
    for (let i = 0; i < 8; i++) if (-c[i * 3 + 2] >= near) proj(c[i * 3], c[i * 3 + 1], -c[i * 3 + 2]);
    for (let i = 0; i < 8; i++) for (const bit of [1, 2, 4]) {
      if (i & bit) continue;
      const j = i | bit, da = -c[i * 3 + 2], db = -c[j * 3 + 2];
      if ((da - near) * (db - near) >= 0) continue;
      const t = (near - da) / (db - da);
      proj(c[i * 3] + t * (c[j * 3] - c[i * 3]), c[i * 3 + 1] + t * (c[j * 3 + 1] - c[i * 3 + 1]), near);
    }
    if (!pts.length) return null;
    const vis = clipToScreen(hull2d(pts));
    if (!vis.length) return null;
    return [Math.min(...vis.map((p) => p[0])), Math.min(...vis.map((p) => p[1])), Math.max(...vis.map((p) => p[0])), Math.max(...vis.map((p) => p[1]))];
  };
  const e = perspective(50, 16 / 9, 0.01, 100);
  e[8] = 0.03; e[9] = -0.02;
  let seed = 11, some = 0, none = 0;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const out = new Float64Array(4), acc = new Float64Array([Infinity, Infinity, -Infinity, -Infinity]);
  let want = null;
  for (let k = 0; k < 3000; k++) {
    const { out: c } = boxCorners([(rnd() - 0.5) * 2, (rnd() - 0.5) * 2, 0.3 - rnd() * 1.2], rnd() * 6, rnd() * 6, [0.02 + rnd() * 0.4, 0.02 + rnd() * 0.2, 0.02 + rnd() * 0.2]);
    const ref = reference(c, e, 0.01), ok = boxNdc(c, e, 0.01, out);
    assert.equal(ok, ref !== null);
    if (ref) { some++; assert.deepEqual([...out], ref); } else none++;
    assert.deepEqual(cornersToNdc(c, e, 0.01), ref);
    const px = ndcToPixels(ref, 1920, 1080, 4);
    assert.equal(growPixelBox(acc, c, e, 0.01, 1920, 1080, 4), px !== null);
    want = unionRect(want, px);
  }
  assert.ok(some > 500 && none > 100, `both cases seen (${some}, ${none})`);
  assert.deepEqual([acc[0], acc[1], acc[2] - acc[0], acc[3] - acc[1]], want);
  // a single point and a line still give what the reference gives
  const dot = new Array(8).fill([0.1, 0.05, -2]).flat();
  assert.deepEqual(cornersToNdc(dot, e, 0.01), reference(dot, e, 0.01));
});
