// Weapon modelling kit (src/weapon_kit.js) and voxel AO (src/weapon_ao.js): pure maths.
import test from 'node:test';
import assert from 'node:assert/strict';
import { weightedNormals, groupByPosition, patternUV, R, setDetail, hd } from '../src/weapon_kit.js';
import { voxelize, aoAt, sphereDirs, bakeSoup } from '../src/weapon_ao.js';

// two triangles of a unit quad in the z = 0 plane plus a thin bevel strip folded 45 deg along its edge
function quadWithBevel() {
  const q = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0];
  const b = [1, 0, 0, 1.01, 0, -0.01, 1.01, 1, -0.01, 1, 0, 0, 1.01, 1, -0.01, 1, 1, 0];
  return new Float32Array([...q, ...b]);
}

test('weightedNormals keeps a large flat face flat next to a narrow bevel', () => {
  const n = weightedNormals(quadWithBevel(), (60 * Math.PI) / 180);
  for (let v = 0; v < 6; v++) assert.ok(n[v * 3 + 2] > 0.995, `flat vertex ${v} normal z ${n[v * 3 + 2]}`);
  // the bevel vertices on the shared edge lean toward the big face (area weighting)
  assert.ok(n[6 * 3 + 2] > 0.9);
});

test('weightedNormals splits hard edges beyond the crease angle', () => {
  const n = weightedNormals(quadWithBevel(), (30 * Math.PI) / 180);
  assert.ok(Math.abs(n[6 * 3 + 2] - Math.SQRT1_2) < 0.02, 'bevel keeps its own 45 deg normal');
  assert.ok(n[1 * 3 + 2] > 0.999, 'flat keeps its own normal');
});

test('weightedNormals survives degenerate triangles', () => {
  const n = weightedNormals(new Float32Array([0, 0, 0, 0, 0, 0, 0, 0, 0]), 1);
  for (let v = 0; v < 3; v++) assert.ok(Number.isFinite(n[v * 3]) && Math.hypot(n[v * 3], n[v * 3 + 1], n[v * 3 + 2]) > 0.99);
});

test('groupByPosition merges coincident vertices only', () => {
  const p = new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 1e-7, 2, 0, 0]);
  const g = groupByPosition(p);
  assert.equal(g.groups, 3);
  assert.equal(g.list.grp[0], g.list.grp[2]);
  assert.equal(g.list.grp[1], g.list.grp[3]);
  assert.notEqual(g.list.grp[0], g.list.grp[4]);
});

test('patternUV: cylindrical u is arc length, v runs along the axis', () => {
  const r = 0.01, p = new Float32Array([r, 0, 0, 0, 0, r, r, 0.02, 0]); // around y
  const uv = patternUV(p, 'y');
  assert.ok(Math.abs(Math.abs(uv[2] - uv[0]) - (r * Math.PI) / 2) < 1e-6);
  assert.ok(Math.abs(uv[5] - 0.02) < 1e-9);
  const pl = patternUV(new Float32Array([0, 0, 0, 0, 1, 0, 0, 0, 1]), 'p'); // normal along x -> (z, y)
  assert.deepEqual([...pl.slice(2, 6)], [0, 1, 1, 0]);
});

test('R scales round segments by detail', () => {
  const old = setDetail('hd');
  assert.equal(R(40), 40); assert.ok(hd());
  setDetail('lite');
  assert.ok(R(40) < 40 && R(40) >= 8 && R(40) % 2 === 0); assert.ok(!hd());
  setDetail(old);
});

test('voxel AO: open surface is bright, the floor of a narrow slot is dark', () => {
  // floor plane plus two walls 6 mm apart, 20 mm tall
  const tri = (a, b, c) => [...a, ...b, ...c];
  const quad = (a, b, c, d) => [...tri(a, b, c), ...tri(a, c, d)];
  const floor = quad([-0.05, 0, -0.05], [0.05, 0, -0.05], [0.05, 0, 0.05], [-0.05, 0, 0.05]);
  const wallA = quad([-0.003, 0, -0.05], [-0.003, 0.02, -0.05], [-0.003, 0.02, 0.05], [-0.003, 0, 0.05]);
  const wallB = quad([0.003, 0, -0.05], [0.003, 0.02, -0.05], [0.003, 0.02, 0.05], [0.003, 0, 0.05]);
  const V = voxelize([new Float32Array([...floor, ...wallA, ...wallB])], 0.0015);
  const dirs = sphereDirs(32);
  const open = aoAt(V, dirs, 0.04, 0, 0, 0, 1, 0);
  const slot = aoAt(V, dirs, 0, 0, 0, 0, 1, 0);
  assert.ok(open > 0.9, `open ${open}`);
  assert.ok(slot < 0.6, `slot ${slot}`);
  const soup = new Float32Array([0, 0, 0, 0.001, 0, 0, 0, 0, 0.001]);
  const ao = bakeSoup(V, soup, new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), dirs);
  assert.ok(ao[0] === ao[1] || Math.abs(ao[0] - ao[1]) < 0.2);
});
