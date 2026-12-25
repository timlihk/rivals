// Round 4 look changes on Hillside School, The Peak and Headland Park that have logic to pin:
// the clipped hedge is leaves round a smaller dark box and leaves the planter's collision alone, the School's
// mosaic band fades to its mean tone with distance, Headland's leaves keep a small share of their specular,
// and the Peak's cut slope is drawn from the concrete scan.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/map_harness.mjs';

const { scPlanter } = await import('../src/school_props.js');
const { scFlora } = await import('../src/school_flora.js');
const { patchCladding } = await import('../src/school_glass.js');
const { LEAF_ROUGH, LEAF_SPEC } = await import('../src/oceanpark_planting_mat.js');
const { IMPOSTOR, impostorPlanes, impostorMap } = await import('../src/tree_impostor.js');
const { PeakWoodland } = await import('../src/peak_foliage.js');
const fs = await import('node:fs');

// a builder that records its boxes and a foliage that records what the planter asks of it
function record() {
  const boxes = [], calls = [];
  const b = { box: (mat, x, y, z, w, h, d, o = {}) => boxes.push({ mat, x, y, z, w, h, d, o }), collider: () => calls.push(['collider']) };
  const foliage = { turf: { lawn: () => {} }, hedge: (...a) => calls.push(['hedge', ...a]), shoots: (...a) => calls.push(['shoots', ...a]), add: () => {} };
  return { b, foliage, boxes, calls };
}
const P = { planter: 'planter', mulch: 'mulch', hedge: 'hedge', hedgePale: 'hedgePale' };

test('school hedge: leaves over a smaller visual box, the planter collider unchanged', () => {
  const { b, foliage, boxes, calls } = record();
  scPlanter(b, P, foliage, 10, 2, -20, 3, 1.6, 0.8, 'shrub');
  const solid = boxes.filter((q) => q.o.collide !== false);
  assert.equal(solid.length, 1, 'one solid box: the planter');
  assert.deepEqual([solid[0].x, solid[0].y, solid[0].z, solid[0].w, solid[0].h, solid[0].d], [10, 2.4, -20, 3, 0.8, 1.6]);
  const [, x0, x1, z0, z1, y0, y1] = calls.find((c) => c[0] === 'hedge');
  assert.ok(Math.abs(x0 - 8.8) < 1e-9 && Math.abs(x1 - 11.2) < 1e-9 && Math.abs(z0 + 20.5) < 1e-9 && Math.abs(z1 + 19.5) < 1e-9, 'hedge 0.3 m in from the planter edge');
  assert.ok(Math.abs(y0 - 2.8) < 1e-9 && Math.abs(y1 - 3.42) < 1e-9);
  const heart = boxes.find((q) => q.mat === 'hedge');
  assert.ok(heart && heart.o.collide === false, 'the hedge box is visual only');
  assert.ok(heart.w < x1 - x0 && heart.d < z1 - z0 && heart.y + heart.h / 2 < y1, 'the box sits inside the leaves');
  assert.ok(!calls.some((c) => c[0] === 'shoots'));
});

test('school hedge: a foliage without hedge() still gets the old shoots', () => {
  const { b, foliage, calls } = record();
  delete foliage.hedge;
  scPlanter(b, P, foliage, 0, 0, 0, 3, 1.6, 0.8, 'shrub');
  assert.ok(calls.some((c) => c[0] === 'shoots'));
});

test('school hedge: the shared flora offers hedge()', () => {
  assert.equal(typeof scFlora().hedge, 'function');
});

test('school mosaic band: single tiles only close up', () => {
  const src = fs.readFileSync(new URL('../src/hk_cladding.js', import.meta.url), 'utf8');
  const body = src.slice(src.indexOf('const surface = `'), src.indexOf('const compose = `'));
  const { fs: out, missed } = patchCladding('void main() {\n' + body);
  assert.deepEqual(missed, []);
  assert.ok(/float tk=1\.-smoothstep\(\.12,\.45,aa\/tw\);/.test(out), 'tile contrast fades with the pixel footprint');
  assert.ok(out.includes('noiseCell(floor(tc)+seed),tk)'));
});

test('headland leaves: waxy, not mirrors', () => {
  assert.ok(LEAF_ROUGH >= 0.55 && LEAF_ROUGH <= 0.8);
  assert.ok(LEAF_SPEC > 0 && LEAF_SPEC <= 0.25);
});

test('peak cut slope: sprayed concrete from the scan, no drawn netting grid', () => {
  const src = fs.readFileSync(new URL('../src/peak_materials.js', import.meta.url), 'utf8');
  const at = src.indexOf('export function slopeNettingMaterial'), fn = src.slice(at, src.indexOf('\nexport ', at + 10));
  assert.ok(at > 0 && fn.includes("real: ['concrete']") && fn.includes('pkconcretePx'));
});

test('scanned tree planes: one upright plane a frame, each on its own part of the strip', () => {
  const p = impostorPlanes(8, -0.5), per = (IMPOSTOR.rows + 1) * 3, n = p.lift.length;
  assert.equal(n, IMPOSTOR.frames * per);
  assert.equal(p.index.length, IMPOSTOR.frames * IMPOSTOR.rows * 2 * 6);
  assert.ok(Math.max(...p.index) < n);
  for (let f = 0; f < IMPOSTOR.frames; f++) {
    const us = [], ys = [];
    for (let i = f * per; i < (f + 1) * per; i++) {
      us.push(p.uv[i * 2]); ys.push(p.position[i * 3 + 1]);
      // every vertex lies in its plane (through the trunk's axis) and its picture stands the right way up
      assert.ok(Math.abs(p.position[i * 3] * p.plane[i * 3] + p.position[i * 3 + 2] * p.plane[i * 3 + 2]) < 1e-9);
      assert.ok(Math.abs(p.uv[i * 2 + 1] - (1 - p.lift[i])) < 1e-9, 'v = 1 at the foot');
      assert.ok(Math.abs(Math.hypot(p.normal[i * 3], p.normal[i * 3 + 1], p.normal[i * 3 + 2]) - 1) < 1e-9);
      assert.ok(p.normal[i * 3 + 1] > 0.2, 'every normal leans up: none passes through zero on the trunk line');
    }
    assert.ok(Math.abs(Math.min(...us) - f / IMPOSTOR.frames) < 1e-9 && Math.abs(Math.max(...us) - (f + 1) / IMPOSTOR.frames) < 1e-9);
    assert.ok(Math.abs(Math.min(...ys) + 0.5) < 1e-9 && Math.abs(Math.max(...ys) - 7.5) < 1e-9);
  }
  const wide = Math.max(...p.position.filter((_, i) => i % 3 === 0)) * 2;
  assert.ok(Math.abs(wide - 8 * IMPOSTOR.aspect) < 1e-6, 'as wide as the frame');
});

test('scanned tree planes: without the pack the woodland keeps its leaf-card crowns', () => {
  assert.equal(impostorMap(), null);
  const w = new PeakWoodland();
  w.add(10, 0, 10); w.add(-40, 0, 12, 1, 0, [1, 1, 1], false, true);
  globalThis.__game = { qualityLevel: 'high' };
  const meshes = [];
  w.flush({ group: { add: (m) => meshes.push(m) } });
  delete globalThis.__game;
  assert.equal(meshes.length, 2);
  for (const m of meshes) assert.equal(m.material.name, 'Peak Woodland');
});
