import test from 'node:test';
import assert from 'node:assert/strict';
import { gridPositions, cylRadius, cylStations, ovalPoint, lerpTable } from '../src/weapon_side_math.js';

const P = { R: 0.0215, len: 0.042, n: 6, fluteW: 0.006, fluteD: 0.0026, fluteZ: [-0.009, 0.004], chamfer: 0.002, rearChamfer: 0.0005,
  notch: { z: [0.009, 0.0145], w: 0.07, d: 0.0011, lead: 0.25 } };

test('gridPositions: a closed ring of rows along +z faces outward', () => {
  const ring = (z) => Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return [Math.cos(a), Math.sin(a), z]; });
  const pos = gridPositions([ring(0), ring(1)], true);
  assert.equal(pos.length, 12 * 18);
  for (let t = 0; t < pos.length / 9; t++) {
    const o = t * 9, u = [pos[o + 3] - pos[o], pos[o + 4] - pos[o + 1], pos[o + 5] - pos[o + 2]];
    const v = [pos[o + 6] - pos[o], pos[o + 7] - pos[o + 1], pos[o + 8] - pos[o + 2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const cx = (pos[o] + pos[o + 3] + pos[o + 6]) / 3, cy = (pos[o + 1] + pos[o + 4] + pos[o + 7]) / 3;
    assert.ok(n[0] * cx + n[1] * cy > 0, `triangle ${t} faces inward`);
  }
  assert.equal(gridPositions([ring(0), ring(1)], false).length, 11 * 18);
});

test('cylRadius: full radius over the chambers, flutes between them stop short of the faces', () => {
  const top = Math.PI / 2, flute = Math.PI / 2 + Math.PI / 6;
  assert.equal(cylRadius(top, 0, P), P.R);
  assert.ok(Math.abs(cylRadius(flute, -0.002, P) - (P.R - P.fluteD)) < 1e-9);
  assert.equal(cylRadius(flute, 0.012, P) <= P.R, true);
  assert.equal(cylRadius(flute, -0.016, P), P.R, 'flute ends before the front chamfer');
  for (let k = 0; k < 6; k++) assert.ok(Math.abs(cylRadius(flute + (k * Math.PI) / 3, -0.002, P) - (P.R - P.fluteD)) < 1e-9, `flute ${k}`);
});

test('cylRadius: stop notch over each chamber, chamfer at the front', () => {
  assert.ok(Math.abs(cylRadius(Math.PI / 2, 0.012, P) - (P.R - 0.0011)) < 1e-12);
  assert.ok(cylRadius(Math.PI / 2 + 0.1, 0.012, P) > P.R - 0.0011 && cylRadius(Math.PI / 2 + 0.1, 0.012, P) < P.R);
  assert.equal(cylRadius(Math.PI / 2 - 0.1, 0.012, P), P.R, 'no ramp behind the notch');
  assert.ok(Math.abs(cylRadius(Math.PI / 2, -P.len / 2, P) - (P.R - P.chamfer)) < 1e-12);
});

test('cylStations: sorted, spans the cylinder, includes feature edges', () => {
  const s = cylStations(P, 0.002);
  assert.equal(s[0], -P.len / 2);
  assert.equal(s[s.length - 1], P.len / 2);
  for (let i = 1; i < s.length; i++) assert.ok(s[i] > s[i - 1]);
  assert.ok(s.includes(P.fluteZ[0]) && s.includes(P.fluteZ[1]));
});

test('ovalPoint and lerpTable', () => {
  assert.deepEqual(ovalPoint(0, 2, 3, 4).map((v) => +v.toFixed(9)), [2, 0]);
  assert.ok(Math.abs(ovalPoint(Math.PI / 2, 2, 3, 4)[1] - 3) < 1e-12);
  assert.ok(Math.abs(ovalPoint(-Math.PI / 2, 2, 3, 4)[1] + 4) < 1e-12);
  assert.equal(lerpTable([[0, 1], [1, 3]], 0.5), 2);
  assert.equal(lerpTable([[0, 1], [1, 3]], 2), 3);
  assert.equal(lerpTable([[0, 1], [1, 3]], -1), 1);
});
