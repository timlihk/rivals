// Load-path optimisation helpers: chunked arena program compilation (src/load_warm.js) and deferred hand
// fit slicing (src/viewmodel_fit_queue.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { compileChunks, prewarmChunks } from '../src/load_warm.js';
import { deferFit, finishFits, fitSlice, fitsPending, FIT_QUEUE } from '../src/viewmodel_fit_queue.js';

const mat = () => new THREE.MeshStandardMaterial();
function sceneWith(n, shape = 'grid') {
  const scene = new THREE.Scene();
  const mats = Array.from({ length: n }, mat);
  let i = 0;
  if (shape === 'deep') {
    let parent = scene;
    for (let g = 0; g < 4; g++) {
      const grp = new THREE.Group(); parent.add(grp); parent = grp;
      for (let k = 0; k < Math.ceil(n / 4); k++) { if (i < n) grp.add(new THREE.Mesh(new THREE.BoxGeometry(), mats[i++])); }
    }
  } else for (const m of mats) scene.add(new THREE.Mesh(new THREE.BoxGeometry(), m));
  return { scene, mats };
}

test('compileChunks covers every material in subtrees of at most mats each', () => {
  for (const shape of ['grid', 'deep']) {
    const { scene, mats } = sceneWith(23, shape);
    const chunks = compileChunks(scene, 6);
    assert.ok(chunks.length >= 4);
    const seen = new Set();
    for (const root of chunks) {
      const local = new Set();
      root.traverse((o) => {
        if (!o.isMesh) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m) local.add(m);
      });
      assert.ok(local.size > 0 && local.size <= 6, 'chunk material count ' + local.size);
      for (const m of local) seen.add(m);
    }
    assert.equal(seen.size, mats.length, 'all materials are compiled');
  }
});

test('prewarmChunks issues compileAsync in slices, sets the target, restores it and resolves when ready', async () => {
  const { scene } = sceneWith(14);
  const prev = { id: 'prev' }, target = { id: 'warm' };
  let active = prev, calls = 0, flushed = 0;
  const renderer = {
    getRenderTarget: () => active,
    setRenderTarget: (t) => { active = t; },
    getContext: () => ({ flush: () => { flushed++; } }),
    compileAsync: () => { calls++; return Promise.resolve(); },
  };
  const ok = await prewarmChunks(renderer, scene, {}, target, { sliceMs: 0, mats: 2, deadlineMs: 2000 });
  assert.equal(ok, true);
  assert.equal(calls, compileChunks(scene, 2).length);
  assert.ok(calls >= 6, 'split into chunks');
  assert.equal(active, prev);
  assert.equal(flushed, 1);
});

test('prewarmChunks falls back to compileAsyncCapped without compileAsync and respects a hanging link cap', async () => {
  const { scene } = sceneWith(4);
  let compiled = 0;
  const syncR = { getRenderTarget: () => null, setRenderTarget: () => {}, compile: () => { compiled++; }, getContext: () => ({ flush() {} }) };
  assert.equal(await prewarmChunks(syncR, scene, {}, undefined, { deadlineMs: 500 }), true);
  assert.equal(compiled, 1);
  const hangR = { ...syncR, compileAsync: () => new Promise(() => {}) };
  const t0 = Date.now();
  assert.equal(await prewarmChunks(hangR, scene, {}, undefined, { sliceMs: 0, mats: 2, deadlineMs: 60 }), false);
  assert.ok(Date.now() - t0 < 10000, 'cap resolves the promise');
});

test('finishFits slices deferred models with a small budget and still finishes every hand', async () => {
  const log = [], got = [], models = { a: {}, b: {}, c: {} };
  const job = (id) => (function* () { for (let i = 0; i < 6; i++) { log.push(id + i); yield; } return id; })();
  for (const [id, w] of Object.entries(models)) deferFit(w, () => job(id), (r) => got.push(r));
  assert.ok(FIT_QUEUE.finishSliceMs <= 20, 'slice stays under a 33 ms frame');
  await finishFits(models, ['a', 'b', 'c']);
  assert.deepEqual(got.sort(), ['a', 'b', 'c']);
  assert.equal(fitsPending(), 0);
  // fitSlice on an unknown model is a no-op; a finished fit returns true
  assert.equal(fitSlice({}), true);
});
