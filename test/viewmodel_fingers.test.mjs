// The fingers' own movement (src/viewmodel_fingers.js) and what the working hand brings in a reload (viewmodel_load.js).
import test from 'node:test';
import assert from 'node:assert/strict';

const { createFingerLife, stepFingerLife } = await import('../src/viewmodel_fingers.js');
const { FP_LIFE, FP_WORK } = await import('../src/viewmodel_config.js');
const { heldShown } = await import('../src/viewmodel_load.js');

const idle = (o = {}) => ({ id: 'ar', away: 0, transit: { r: 0, l: 0 }, ...o });
const run = (L, inp, s, dt = 1 / 60) => { for (let t = 0; t < s; t += dt) stepFingerLife(L, inp, dt); return L; };
const all = (L) => ['r', 'l'].flatMap((s) => [...L[s].open, L[s].thumb]);

test('every share stays within 0..1 whatever happens, and a settled hand is exactly the fitted grip', () => {
  const L = createFingerLife();
  for (let i = 0; i < 2000; i++) {
    stepFingerLife(L, idle({ id: i % 300 < 150 ? 'ar' : 'revolver', away: (i % 97) / 96, transit: { r: (i % 13) / 12, l: (i % 31) / 30 } }), 1 / 60);
    for (const v of all(L)) assert.ok(v >= 0 && v <= 1 && Number.isFinite(v));
  }
  for (const v of all(run(createFingerLife(), idle(), 2))) assert.equal(v, 0);
});

test('a weapon going down eases the hands; coming up, the little finger closes before the index finger', () => {
  const L = run(createFingerLife(), idle({ away: 1 }), 0.3);
  assert.ok(L.l.open[1] >= FP_LIFE.away * 0.99 && L.r.open[0] < L.r.open[1]);
  run(L, idle(), FP_LIFE.settle.time * 0.5);
  assert.ok(L.l.open[3] < 0.2 && L.l.open[0] > 0.6, `${L.l.open}`);
  run(L, idle(), FP_LIFE.settle.time);
  assert.equal(L.l.open[0], 0);
});

test('a hand between two holds is open, and closed again at either end', () => {
  const L = run(createFingerLife(), idle(), 2);
  stepFingerLife(L, idle({ transit: { r: 0, l: 0.5 } }), 1 / 60);
  assert.ok(L.l.open[2] >= FP_LIFE.reach * 0.99 && L.r.open[2] === 0);
  stepFingerLife(L, idle({ transit: { r: 0, l: 1 } }), 1 / 60);
  assert.ok(L.l.open[2] < 1e-9);
});

test('what the working hand brings is drawn from the belt until it is in the gun', () => {
  for (const [id, c] of Object.entries(FP_WORK.weapons)) {
    assert.ok(c.held, id);
    assert.equal(heldShown(c, 0), false);
    assert.equal(heldShown(c, c.home - 0.05), true);
    assert.equal(heldShown(c, c.home), false);
    assert.equal(heldShown(c, -1), false);
  }
});

test('the revolver\'s speed loader exists only while a reload shows it, as two meshes', async () => {
  const THREE = await import('three');
  await import('./helpers/bot_sim.mjs');
  const { mountWorker, stepWorker } = await import('../src/viewmodel_load.js');
  const group = new THREE.Group(), cyl = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.04));
  group.add(cyl);
  const w = { holdId: 'revolver', hands: { l: [] }, parts: { cyl }, group, follow: {} };
  mountWorker(w, {});
  const meshes = () => { let n = 0; group.traverse((o) => { if (o.isMesh && o !== cyl) n++; }); return n; };
  stepWorker(w, -1);
  assert.equal(meshes(), 0);
  stepWorker(w, FP_WORK.weapons.revolver.home - 0.1);
  assert.equal(meshes(), 2);
  stepWorker(w, FP_WORK.weapons.revolver.home + 0.05);
  assert.equal(meshes(), 0);
  stepWorker(w, -1);
  assert.equal(meshes(), 0);
});
