import test from 'node:test';
import assert from 'node:assert/strict';
import { pchip, resample, superRing, loftPositions } from '../src/weapon_loft.js';

test('pchip passes through the knots and does not overshoot', () => {
  const f = pchip([0, 1, 2, 3], [0, 0, 1, 1]);
  assert.equal(f(1), 0);
  assert.equal(f(2), 1);
  for (let x = 0; x <= 3; x += 0.05) { const y = f(x); assert.ok(y >= -1e-12 && y <= 1 + 1e-12, `y(${x}) = ${y}`); }
  assert.ok(f(1.5) > 0.2 && f(1.5) < 0.8);
});

test('resample keeps the original stations and adds rings at the step', () => {
  const st = [{ z: 0, top: 1, bot: -1, w: 1 }, { z: 1, top: 2, bot: -2, w: 2 }];
  const r = resample(st, 0.25);
  assert.equal(r.length, 5);
  assert.equal(r[0].z, 0);
  assert.equal(r[4].z, 1);
  assert.equal(r[4].w, 2);
  assert.equal(r[2].n, 2.5);
});

test('superRing spans the section box', () => {
  const p = superRing({ top: 2, bot: 0, w: 0.5, n: 2, nb: 4 }, 16);
  assert.equal(p.length, 16);
  assert.deepEqual(p[0].map((v) => +v.toFixed(9)), [0.5, 1]);
  assert.ok(Math.abs(p[4][1] - 2) < 1e-9);
  assert.ok(Math.abs(p[12][1] - 0) < 1e-9);
});

test('loft triangles face outwards, caps face along the axis', () => {
  const st = [{ z: 0, top: 1, bot: -1, w: 1, n: 2 }, { z: 2, top: 1, bot: -1, w: 1, n: 2 }];
  const seg = 12, pos = loftPositions(st, seg);
  assert.equal(pos.length, (seg * 6 + seg * 6) * 3);
  for (let t = 0; t < pos.length / 9; t++) {
    const o = t * 9, a = pos.slice(o, o + 3), b = pos.slice(o + 3, o + 6), c = pos.slice(o + 6, o + 9);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const m = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    const side = t < seg * 2;
    const out = side ? n[0] * m[0] + n[1] * m[1] : n[2] * (m[2] - 1);
    assert.ok(out > 0, `triangle ${t} faces inwards`);
  }
});
