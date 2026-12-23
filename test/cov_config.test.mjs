// config.js helpers that nothing else calls directly: gauss, the angle wrap, and the edges of clamp / lerp / damp.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gauss, angleDiff, clamp, lerp, damp, rand, randInt } from '../src/config.js';

function withRandom(seq, fn) {
  const orig = Math.random;
  let i = 0;
  Math.random = () => seq[i++];
  try { return fn(() => i); } finally { Math.random = orig; }
}

test('gauss draws two non-zero uniforms and returns a finite sample', () => {
  withRandom([0, 0.4, 0, 0.8], (read) => {
    const g = gauss();
    assert.equal(read(), 4);
    assert.ok(Number.isFinite(g));
    const expect = Math.sqrt(-2 * Math.log(0.4)) * Math.cos(2 * Math.PI * 0.8);
    assert.ok(Math.abs(g - expect) < 1e-12);
  });
});

test('angleDiff wraps onto (-pi, pi] and is finite for finite angles', () => {
  assert.equal(angleDiff(0, Math.PI), Math.PI);
  assert.equal(angleDiff(0, -Math.PI), -Math.PI);
  assert.ok(Math.abs(angleDiff(0, Math.PI + 0.1) - (-Math.PI + 0.1)) < 1e-12);
  assert.ok(Math.abs(angleDiff(0, -Math.PI - 0.1) - (Math.PI - 0.1)) < 1e-12);
  assert.equal(angleDiff(1, 1), 0);
  assert.ok(Math.abs(angleDiff(0, Math.PI * 4)) < 1e-12);
  for (const [a, b] of [[0, 0.5], [3, -3], [-2, 2.5]]) {
    const d = angleDiff(a, b);
    assert.ok(Number.isFinite(d));
    assert.ok(d <= Math.PI && d >= -Math.PI);
  }
});

test('clamp, lerp and damp hold their boundaries', () => {
  assert.equal(clamp(-1, 0, 1), 0);
  assert.equal(clamp(2, 0, 1), 1);
  assert.equal(clamp(0.4, 0, 1), 0.4);
  assert.equal(lerp(0, 10, 0), 0);
  assert.equal(lerp(0, 10, 1), 10);
  assert.equal(lerp(0, 10, 0.5), 5);
  assert.equal(damp(0, 10, 0, 1), 0);
  assert.equal(damp(0, 10, 5, 0), 0);
  const mid = damp(0, 10, 1, 1);
  assert.ok(mid > 0 && mid < 10);
  assert.ok(Number.isFinite(mid));
});

test('rand and randInt follow a stubbed source and stay inside the range', () => {
  withRandom([0, 0.999], () => {
    assert.equal(rand(2, 5), 2);
    assert.ok(Math.abs(rand(2, 5) - (2 + 0.999 * 3)) < 1e-12);
  });
  withRandom([0, 0.999], () => {
    assert.equal(randInt(1, 3), 1);
    assert.equal(randInt(1, 3), 3);
  });
});
