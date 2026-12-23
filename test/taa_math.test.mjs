import test from 'node:test';
import assert from 'node:assert/strict';
import { jitterAt, isCut, feedbackFor, gammaFor, reactiveFeedback, toYCoCg, fromYCoCg, clipToBox, moments, resolvePixel } from '../src/taa_math.js';
import { TAA } from '../src/config_camera.js';

test('taa: jitter is Halton(2,3), centred, within half a pixel, and repeats every `samples` frames', () => {
  const seq = Array.from({ length: TAA.samples }, (_, i) => jitterAt(i));
  for (const [x, y] of seq) { assert.ok(Math.abs(x) <= 0.5 && Math.abs(y) <= 0.5); }
  assert.deepEqual(jitterAt(0), [0, 1 / 3 - 0.5]);
  assert.deepEqual(jitterAt(1), [-0.25, 2 / 3 - 0.5]);
  assert.deepEqual(jitterAt(TAA.samples + 3), jitterAt(3));
  assert.deepEqual(jitterAt(-1), jitterAt(TAA.samples - 1));
  const mx = seq.reduce((s, j) => s + j[0], 0) / seq.length, my = seq.reduce((s, j) => s + j[1], 0) / seq.length;
  assert.ok(Math.abs(mx) < 0.07 && Math.abs(my) < 0.07, 'the sequence averages near the pixel centre');
  assert.equal(new Set(seq.map((j) => j.join())).size, TAA.samples, 'no repeated offset');
  assert.deepEqual(jitterAt(2, 8, 0.5), jitterAt(2).map((v) => v * 0.5));
});

test('taa: a jump or a sharp turn is a cut, walking and a 180 deg/s turn are not', () => {
  const p = { x: 0, y: 1.6, z: 0 }, d = { x: 0, y: 0, z: -1 };
  assert.equal(isCut(null, null, p, d), true);
  assert.equal(isCut(p, d, { x: 0.1, y: 1.6, z: 0 }, d), false);
  assert.equal(isCut(p, d, { x: 30, y: 1.6, z: 4 }, d), true, 'respawn');
  const a = 3 * Math.PI / 180; // one frame of a 180 deg/s turn at 60 fps
  assert.equal(isCut(p, d, p, { x: Math.sin(a), y: 0, z: -Math.cos(a) }), false);
  assert.equal(isCut(p, d, p, { x: 0, y: 0, z: 1 }), true, 'spectate switch facing the other way');
});

test('taa: feedback and clip width fall with motion and are bounded', () => {
  assert.equal(feedbackFor(0), TAA.feedback);
  assert.equal(feedbackFor(1e3), TAA.feedbackMove);
  assert.ok(feedbackFor(5) < TAA.feedback && feedbackFor(5) > TAA.feedbackMove);
  assert.equal(gammaFor(0), TAA.gamma);
  assert.equal(gammaFor(1e3), TAA.gammaMove);
  assert.equal(reactiveFeedback(0.9, 1), 0.9, 'an opaque pixel keeps its feedback');
  assert.ok(Math.abs(reactiveFeedback(0.9, 3) - 0.9 * TAA.reactiveFloor) < 1e-12, 'a fully additive pixel keeps the floor share');
  assert.ok(reactiveFeedback(0.9, 1.1) < 0.9);
});

test('taa: YCoCg round trip and the variance clip', () => {
  const c = [0.7, 0.2, 0.05];
  fromYCoCg(toYCoCg(c)).forEach((v, k) => assert.ok(Math.abs(v - c[k]) < 1e-12));
  const nb = [[0.2, 0.2, 0.2], [0.22, 0.21, 0.2], [0.18, 0.19, 0.2], [0.2, 0.2, 0.21]].map(toYCoCg);
  const { mean, sd } = moments(nb);
  const inside = toYCoCg([0.205, 0.2, 0.2]);
  assert.deepEqual(clipToBox(inside, mean, sd, 1), inside, 'history inside the box is kept');
  const ghost = toYCoCg([0.9, 0.1, 0.1]); // a red soldier that has moved on
  const clipped = clipToBox(ghost, mean, sd, 1);
  for (let k = 0; k < 3; k++) assert.ok(Math.abs(clipped[k] - mean[k]) <= sd[k] + 1e-3 + 1e-9);
});

test('taa: a moved soldier leaves no ghost; a rejected or reactive pixel is the current frame', () => {
  const bg = [0.3, 0.32, 0.35], soldier = [0.05, 0.05, 0.04];
  const out = resolvePixel({ cur: bg, hist: soldier, neighbours: Array(9).fill(bg) });
  out.forEach((v, k) => assert.ok(Math.abs(v - bg[k]) < 1e-3, 'history outside a flat neighbourhood clips to it'));
  assert.deepEqual(resolvePixel({ cur: bg, hist: soldier, neighbours: [bg, soldier], keep: 0 }), bg);
  const tracer = [6, 4, 2];
  const r = resolvePixel({ cur: tracer, hist: bg, neighbours: [tracer, bg, bg, bg, bg], alpha: 2 });
  assert.ok(r[0] > 0.5 * tracer[0], 'a tracer is not dimmed by the history');
});
