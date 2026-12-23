import test from 'node:test';
import assert from 'node:assert/strict';
import { polar, lobedRadius, lobedOutline, camOutline, span, along } from '../src/weapon_hw_math.js';

const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;

test('polar spaces n points on the circle, first at the phase angle', () => {
  const p = polar(6, 0.05);
  assert.equal(p.length, 6);
  assert.ok(near(p[0][0], 0) && near(p[0][1], 0.05), 'first point straight up');
  for (const [x, y] of p) assert.ok(near(Math.hypot(x, y), 0.05));
  const q = polar(4, 1, Math.PI / 2);
  assert.ok(near(q[0][0], 1) && near(q[0][1], 0), 'phase turns towards +x');
});

test('lobedRadius reaches rc + rl over a chamber and dips between chambers', () => {
  const peak = lobedRadius(0, 6, 0.052, 0.027);
  assert.ok(near(peak, 0.079));
  const valley = lobedRadius(Math.PI / 6, 6, 0.052, 0.027);
  assert.ok(valley < peak && valley > 0.04, `valley ${valley}`);
  assert.ok(near(lobedRadius(Math.PI / 6, 6, 0.052, 0.027, 0.07), 0.07), 'central disc fills the valley');
  assert.equal(lobedRadius(1, 3, 1, 0.1, 0), 0, 'outside every lobe and no disc: zero');
});

test('lobedOutline is closed, sized and periodic', () => {
  const o = lobedOutline(6, 0.052, 0.027, 0.05, 72);
  assert.equal(o.length, 72);
  const r = o.map(([x, y]) => Math.hypot(x, y));
  assert.ok(near(r[0], 0.079) && near(r[12], 0.079), 'lobes every 60 degrees');
  assert.ok(Math.min(...r) >= 0.05 - 1e-12);
});

test('camOutline is offset by its eccentricity and carries the lobe', () => {
  const c = camOutline(0.025, 0.006, 0, 0, 64);
  const r = c.map(([x, y]) => Math.hypot(x, y));
  assert.ok(near(r[0], 0.031) && near(r[32], 0.019), 'far side r + ecc, near side r - ecc');
  const l = camOutline(0.025, 0, 0.004, Math.PI / 2, 64);
  const rl = l.map(([x, y]) => Math.hypot(x, y));
  assert.ok(near(rl[16], 0.029, 1e-6) && near(rl[48], 0.025, 1e-4), 'lobe at its angle only');
});

test('span and along', () => {
  const s = span([0, 0, 0], [3, 4, 0]);
  assert.ok(near(s.len, 5) && near(s.dir[0], 0.6) && near(s.dir[1], 0.8) && near(s.mid[0], 1.5));
  assert.deepEqual(span([1, 1, 1], [1, 1, 1]).dir, [0, 0, 0]);
  const a = along([0, 0, 0], [0, 0, 1], 3);
  assert.deepEqual(a, [[0, 0, 0], [0, 0, 0.5], [0, 0, 1]]);
  assert.deepEqual(along([0, 0, 0], [2, 0, 0], 1), [[1, 0, 0]]);
});

test('capsulePts hugs both circles and stays convex', async () => {
  const { capsulePts } = await import('../src/weapon_hw_math.js');
  const p = capsulePts(0.04, 0.02, 0.05, 12);
  assert.equal(p.length, 26);
  const top = Math.max(...p.map((q) => q[1])), bot = Math.min(...p.map((q) => q[1]));
  assert.ok(near(top, 0.04) && near(bot, -0.07));
  for (const [x, y] of p) {
    const d1 = Math.hypot(x, y), d2 = Math.hypot(x, y + 0.05);
    assert.ok(near(d1, 0.04, 1e-9) || near(d2, 0.02, 1e-9), 'every point on one of the circles');
  }
});
