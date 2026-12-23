// A page that cannot run the geometry workers: a content security policy without blob: workers, a
// browser that refuses the worker or loses it before its first job. Every job must give the page path's result,
// with no exception reaching the game. Each case gets a fresh host module (import with a query).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const { runSlice, drain } = await import('../src/slice_job.js');
const { fitPlanSteps } = await import('../src/vm_fit_plan.js');
const { gunMeshes } = await import('../src/viewmodel_grip_fit.js');
const { GEO_WORKER } = await import('../src/config_prep.js');
globalThis.__GEO_WORKER__ = 'fake worker code';

function gun() {
  const g = new THREE.Group();
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.11, 0.03, 4, 8, 3), new THREE.MeshStandardMaterial());
  grip.position.set(0, -0.05, 0.02);
  g.add(grip);
  g.updateMatrixWorld(true);
  return g;
}
const plan = () => [{ s: 'r', pos: new THREE.Vector3(0, -0.04, 0.02), q: new THREE.Quaternion(), ts: -1, style: 'pistol', tweak: null, trig: true, follow: null }];
const turn = () => new Promise((r) => setTimeout(r, 2));
async function finish(job) { for (;;) { const r = runSlice(job, 5); if (r.done) return r.value; await turn(); } }

// a fit job through a fresh host (the real vm_fit_job.js wiring, with the host imported under a new URL)
async function fitThroughFreshHost(tag) {
  const host = await import(`../src/geo_worker_host.js?${tag}`);
  const meshes = gunMeshes(gun()), p = plan();
  const task = host.submitGeo('fit', { meshes, plan: [] }, GEO_WORKER.prio.now);
  const value = await finish(host.awaitGeo(task, () => fitPlanSteps(meshes, p)));
  return { host, task, value, ref: drain(fitPlanSteps(meshes, p)) };
}

test('the Worker constructor throws (blocked by policy): no pool, the job runs on the page', async () => {
  globalThis.Worker = class { constructor() { throw new DOMException('blocked', 'SecurityError'); } };
  const { task, value, ref } = await fitThroughFreshHost('throws');
  assert.equal(task, null);
  assert.deepEqual(value, ref);
});

test('the worker fails to load after it was made (an asynchronous error event): the job falls back', async () => {
  globalThis.Worker = class {
    constructor() { setTimeout(() => this.onerror?.({ preventDefault() {} }), 1); }
    postMessage() {}
    terminate() {}
  };
  const { host, task, value, ref } = await fitThroughFreshHost('loadfail');
  assert.ok(task && task.error, 'the task failed with the worker');
  assert.deepEqual(value, ref);
  assert.equal(host.GEO_STATS.fallbacks, 1);
  assert.equal(host.submitGeo('fit', {}, 0), null, 'no worker left afterwards');
});

test('postMessage throws (data the browser cannot clone): the job falls back', async () => {
  globalThis.Worker = class { postMessage() { throw new DOMException('no clone', 'DataCloneError'); } terminate() {} };
  const { task, value, ref } = await fitThroughFreshHost('noclone');
  assert.ok(task && task.error);
  assert.deepEqual(value, ref);
});

test('no Worker at all: the job runs on the page', async () => {
  delete globalThis.Worker;
  const { task, value, ref } = await fitThroughFreshHost('none');
  assert.equal(task, null);
  assert.deepEqual(value, ref);
});
