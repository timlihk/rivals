// Merged scenery cells (src/render_cells.js): with WEBGL_multi_draw the visible cells are drawn as runs of
// the index as built, in the order the copied index had them, and nothing is uploaded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { bindCells } from '../src/render_cells.js';
import { makeRng } from '../src/textures.js';

function cellsWorld(seed, n) {
  const rnd = makeRng(seed), mat = new THREE.MeshStandardMaterial(), objects = [];
  for (let i = 0; i < n; i++) {
    const g = new THREE.BoxGeometry(2 + rnd() * 6, 2 + rnd() * 6, 2 + rnd() * 6, 1 + (i % 3), 1, 1);
    g.translate((rnd() - 0.5) * 240, rnd() * 8, (rnd() - 0.5) * 240);
    g.computeBoundingSphere();
    objects.push(new THREE.Mesh(g, mat));
  }
  return objects;
}
function fakeRenderer() {
  const calls = [], counted = [];
  const ext = { multiDrawElementsWEBGL: (mode, counts, co, type, offsets, oo, n) => calls.push({ mode, type, co, oo, counts: Array.from(counts.subarray(0, n)), offsets: Array.from(offsets.subarray(0, n)) }) };
  return { calls, counted, extensions: { has: (k) => k === 'WEBGL_multi_draw', get: () => ext }, getContext: () => ({}), info: { update: (count, mode, inst) => counted.push([count, mode, inst]) } };
}
const camAt = (rnd) => {
  const c = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 400);
  c.position.set((rnd() - 0.5) * 200, 2 + rnd() * 6, (rnd() - 0.5) * 200);
  c.lookAt((rnd() - 0.5) * 200, 3, (rnd() - 0.5) * 200);
  c.updateMatrixWorld(); c.updateProjectionMatrix();
  return c;
};

test('the runs draw the indices the copied index held, in its order, and the index is never touched', () => {
  const objects = cellsWorld(5, 120);
  const a = new THREE.Mesh(), b = new THREE.Mesh();
  bindCells(a, objects, objects.map((o) => o.geometry));
  bindCells(b, objects, objects.map((o) => o.geometry));
  const r = fakeRenderer(), rnd = makeRng(77);
  const built = Array.from(b.geometry.index.array), version = b.geometry.index.version;
  let multi = 0, merged = 0;
  for (let v = 0; v < 200; v++) {
    const cam = camAt(rnd);
    a.onBeforeRender(null, null, cam); // no renderer: the copying path
    const A = a.geometry, want = Array.from(A.index.array.subarray(A.drawRange.start, A.drawRange.start + A.drawRange.count));
    b.onBeforeRender(r, null, cam);
    const B = b.geometry, got = Array.from(B.index.array.subarray(B.drawRange.start, B.drawRange.start + B.drawRange.count));
    r.calls.length = 0; r.counted.length = 0;
    const pending = b.userData.cellRuns().runs;
    b.onAfterRender(r, null, cam);
    assert.equal(r.calls.length, pending ? 1 : 0);
    if (pending) {
      const c = r.calls[0];
      multi++;
      assert.equal(c.mode, 4); assert.equal(c.type, B.index.array.BYTES_PER_ELEMENT === 2 ? 5123 : 5125);
      assert.equal(c.counts.length, pending);
      let extra = 0;
      for (let k = 0; k < c.counts.length; k++) {
        const start = c.offsets[k] / B.index.array.BYTES_PER_ELEMENT;
        for (let i = 0; i < c.counts[k]; i++) got.push(B.index.array[start + i]);
        extra += c.counts[k];
      }
      assert.deepEqual(r.counted[0], [extra, 4, 1], 'the triangles are counted');
      if (c.counts.length + 1 < want.length / 36) merged++;
    }
    assert.deepEqual(got, want, `view ${v}: the same indices in the same order`);
    b.onAfterRender(r, null, cam);
    assert.equal(r.calls.length, pending ? 1 : 0, 'runs are sent once');
  }
  assert.ok(multi > 100, `${multi} views needed more than one run`);
  assert.deepEqual(Array.from(b.geometry.index.array), built, 'the index stays as built');
  assert.equal(b.geometry.index.version, version, 'and is never uploaded again');
});

test('an index the copying path packed goes back to build order once when multi-draw takes over', () => {
  const objects = cellsWorld(9, 30), m = new THREE.Mesh();
  bindCells(m, objects, objects.map((o) => o.geometry));
  const g = m.geometry, built = Array.from(g.index.array), rnd = makeRng(3), r = fakeRenderer();
  let cam = camAt(rnd);
  for (let i = 0; i < 20 && !g.drawRange.count; i++) { cam = camAt(rnd); m.onBeforeRender(null, null, cam); }
  assert.ok(g.drawRange.count > 0);
  const v = g.index.version;
  m.onBeforeRender(r, null, cam);
  assert.deepEqual(Array.from(g.index.array), built);
  assert.equal(g.index.version, v + 1);
  m.onBeforeRender(r, null, camAt(rnd));
  assert.equal(g.index.version, v + 1);
});

test('nothing in view: nothing drawn; a renderer without the extension copies as before', () => {
  const objects = cellsWorld(2, 20), m = new THREE.Mesh();
  bindCells(m, objects, objects.map((o) => o.geometry), () => false);
  const r = fakeRenderer();
  m.onBeforeRender(r, null, camAt(makeRng(1)));
  assert.equal(m.geometry.drawRange.count, 0);
  m.onAfterRender(r);
  assert.equal(r.calls.length, 0);
  const plain = { extensions: { has: () => false, get: () => { throw new Error('not asked'); } }, getContext: () => ({}) };
  const m2 = new THREE.Mesh();
  bindCells(m2, objects, objects.map((o) => o.geometry));
  const rnd = makeRng(4);
  let seen = 0;
  for (let i = 0; i < 30; i++) { m2.onBeforeRender(plain, null, camAt(rnd)); if (m2.geometry.drawRange.count) { seen++; assert.equal(m2.geometry.drawRange.start, 0); } m2.onAfterRender(plain); }
  assert.ok(seen > 5);
  assert.equal(m2.userData.cellRuns().runs, 0);
});
