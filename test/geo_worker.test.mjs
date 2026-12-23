// The weapons' geometry jobs off the main thread: slices that wait (src/slice_job.js), the worker
// pool (src/geo_worker_host.js, with a fake Worker that runs src/geo_jobs.js), and the same fits and AO whichever
// way a job runs (src/vm_fit_plan.js, src/vm_fit_job.js, src/weapon_ao_job.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const { runSlice, drain, WAIT, DRAIN } = await import('../src/slice_job.js');
const { runGeoJob } = await import('../src/geo_jobs.js');

// A fake Worker with the real worker's queue rules: jobs wait in a queue, the lowest prio (then the oldest) runs on a
// later turn through the real job code. fail: ids whose job throws; crash: the next job kills the worker.
const fake = { made: 0, fail: new Set(), crash: false, ran: [] };
globalThis.__GEO_WORKER__ = 'fake worker code';
globalThis.Worker = class {
  constructor() { fake.made++; this.q = new Map(); this.due = false; }
  postMessage(msg) {
    if (msg.op === 'job') this.q.set(msg.id, structuredClone(msg));
    else if (msg.op === 'prio' && this.q.has(msg.id)) this.q.get(msg.id).prio = msg.prio;
    else if (msg.op === 'cancel') this.q.delete(msg.id);
    this.schedule();
  }
  schedule() { if (!this.due && this.q.size) { this.due = true; setTimeout(() => this.run(), 0); } }
  run() {
    this.due = false;
    let best = null;
    for (const j of this.q.values()) if (!best || j.prio < best.prio || (j.prio === best.prio && j.id < best.id)) best = j;
    if (!best) return;
    this.q.delete(best.id);
    if (fake.crash) { this.onerror?.({ preventDefault() {} }); return; }
    fake.ran.push(best.id);
    try {
      if (fake.fail.has(best.id)) throw new Error('boom');
      this.onmessage?.({ data: { id: best.id, value: runGeoJob(best.kind, best.input).value, ms: 1 } });
    } catch { this.onmessage?.({ data: { id: best.id, error: true } }); }
    this.schedule();
  }
  terminate() { this.q.clear(); }
};
const host = await import('../src/geo_worker_host.js');
const { fitPlanSteps, planToData, planFromData } = await import('../src/vm_fit_plan.js');
const { startFitJob, fitJobSteps } = await import('../src/vm_fit_job.js');
const { fitHandSteps, gunMeshes } = await import('../src/viewmodel_grip_fit.js');
const { startAOJob, finishAOSteps } = await import('../src/weapon_ao_job.js');
const { GEO_WORKER } = await import('../src/config_prep.js');

const turn = () => new Promise((r) => setTimeout(r, 2));
async function finish(job) { // run a sliced job the way the game does: slices, a timer turn between them
  for (;;) { const r = runSlice(job, 5); if (r.done) return r.value; await turn(); }
}

function gun() {
  const g = new THREE.Group(), mat = new THREE.MeshStandardMaterial();
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.11, 0.03, 4, 8, 3), mat);
  grip.position.set(0, -0.05, 0.02);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.4, 40, 12), mat);
  body.rotation.x = Math.PI / 2; body.position.set(0, 0.02, -0.2);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.02), new THREE.MeshStandardMaterial({ transparent: true }));
  g.add(body, grip, glass);
  g.position.set(0.1, -0.2, 0.3); g.rotation.y = 0.3;
  g.updateMatrixWorld(true);
  return g;
}
const plan = () => [
  { s: 'r', pos: new THREE.Vector3(0, -0.04, 0.02), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.2, 0, 0)), ts: -1, style: 'pistol', tweak: null, trig: true, follow: null },
  { s: 'l', pos: new THREE.Vector3(0, 0.0, -0.15), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.1, 1.2)), ts: 1, style: 'fore', tweak: { need: 5 },
    trig: false, follow: { pos: new THREE.Vector3(0, -0.01, -0.1), q: new THREE.Quaternion(), grip: 'fore', tweak: null } },
];
// non-indexed copy with a gun-data attribute, as weapon_kit.js builds them, so the AO bake shades it
function aoGun() {
  const g = new THREE.Group();
  for (const [geo, x] of [[new THREE.BoxGeometry(0.05, 0.03, 0.2, 6, 4, 12), 0], [new THREE.CylinderGeometry(0.01, 0.01, 0.1, 12, 4), 0.02]]) {
    const ni = geo.toNonIndexed();
    ni.setAttribute('gd', new THREE.BufferAttribute(new Float32Array(ni.attributes.position.count * 3).fill(1), 3));
    const m = new THREE.Mesh(ni, new THREE.MeshStandardMaterial());
    m.position.x = x;
    g.add(m);
  }
  return g;
}

test('a slice ends at WAIT at once, and drain answers DRAIN so the job finishes the work itself', () => {
  function* job() { let n = 0; for (;;) { const cmd = yield WAIT; n++; if (cmd === DRAIN) return 'drained after ' + n; } }
  const j = job();
  const r = runSlice(j, 1000);
  assert.equal(r.done, false);
  assert.equal(r.waiting, true);
  assert.ok(r.ms < 50);
  assert.equal(drain(job()), 'drained after 1');
  function* plain() { yield; yield; return 7; }
  assert.deepEqual([runSlice(plain(), 1000).value, runSlice(plain(), 1000).waiting], [7, false]);
});

test('fits from gunMeshes match the fits from the group, and the plan survives postMessage', () => {
  const g = gun(), p = plan();
  const ref = drain(fitHandSteps(g, p[0].pos, p[0].q, -1, 'pistol', null, true, null));
  assert.deepEqual(drain(fitHandSteps(gunMeshes(g), p[0].pos, p[0].q, -1, 'pistol', null, true, null)), ref);
  const back = planFromData(structuredClone(planToData(p)));
  assert.deepEqual(back.map((h) => [h.pos.toArray(), h.q.toArray(), h.follow && h.follow.pos.toArray()]), p.map((h) => [h.pos.toArray(), h.q.toArray(), h.follow && h.follow.pos.toArray()]));
  const meshes = gunMeshes(g);
  assert.equal(meshes.length, 2, 'the transparent part is not gripped');
  const here = drain(fitPlanSteps(meshes, p));
  assert.deepEqual(runGeoJob('fit', structuredClone({ meshes, plan: planToData(p) })).value, here);
  assert.ok(here.r.fit0 && here.l.fit0 && here.l.fit1 && here.r.fit1 === null);
});

test('a fit job on the worker gives what it gives on the page, and a drained one solves on the page', async () => {
  const g = gun(), p = plan(), ref = drain(fitPlanSteps(gunMeshes(g), p));
  const job = startFitJob(g, p, GEO_WORKER.prio.now);
  assert.ok(job.task, 'a worker took it');
  assert.deepEqual(await finish(fitJobSteps(job)), ref);
  const before = host.GEO_STATS.fallbacks;
  const job2 = startFitJob(g, p, GEO_WORKER.prio.now);
  assert.deepEqual(drain(fitJobSteps(job2)), ref);
  assert.equal(host.GEO_STATS.fallbacks, before + 1);
  assert.equal(job2.task.done, true);
});

test('the AO bake: the same gun data on the worker as on the page', async () => {
  const a = aoGun(), b = aoGun();
  const hands = { r: [0, -0.02, 0.05] };
  await finish(finishAOSteps(startAOJob(a, GEO_WORKER.prio.hd), hands));
  const jb = startAOJob(b);
  host.cancelGeo(jb.task);
  drain(finishAOSteps({ ...jb, task: null }, hands));
  const gd = (g) => g.children.map((m) => Array.from(m.geometry.attributes.gd.array));
  assert.deepEqual(gd(a), gd(b));
  assert.ok(gd(a)[0].some((v, i) => i % 3 === 2 && v < 1), 'some corner is occluded');
});

test('queued jobs go by priority; a cancelled one never runs; a failed one runs on the page', async () => {
  const g = gun(), p = plan(), ref = drain(fitPlanSteps(gunMeshes(g), p));
  fake.ran.length = 0;
  const jobs = [0, 1, 2, 3, 4, 5].map(() => startFitJob(g, p, GEO_WORKER.prio.later));
  const hi = [startFitJob(g, p, GEO_WORKER.prio.later), startFitJob(g, p, GEO_WORKER.prio.later)];
  for (const h of hi) host.bumpGeo(h.task, GEO_WORKER.prio.hd);
  host.cancelGeo(jobs[5].task);
  for (const j of [...jobs.slice(0, 5), ...hi]) assert.deepEqual(await finish(fitJobSteps(j)), ref);
  assert.equal(fake.ran.includes(jobs[5].task.id), false, 'the cancelled job never ran');
  assert.deepEqual(fake.ran.slice(0, 2).sort(), hi.map((h) => h.task.id).sort(), 'the moved-up jobs ran first, one on each worker');
  const bad = startFitJob(g, p, GEO_WORKER.prio.now);
  fake.fail.add(bad.task.id);
  const before = host.GEO_STATS.fallbacks;
  assert.deepEqual(await finish(fitJobSteps(bad)), ref);
  assert.equal(host.GEO_STATS.fallbacks, before + 1);
});

test('when the workers die, their jobs and the queued ones come back to the page', async () => {
  const g = gun(), p = plan(), ref = drain(fitPlanSteps(gunMeshes(g), p));
  fake.crash = true;
  const jobs = [0, 1, 2, 3, 4, 5, 6, 7].map(() => startFitJob(g, p, GEO_WORKER.prio.later)); // more jobs than workers: every worker dies
  for (const j of jobs) assert.deepEqual(await finish(fitJobSteps(j)), ref);
  fake.crash = false;
  assert.equal(host.submitGeo('fit', {}, 0), null, 'no worker left: jobs run on the page');
});
