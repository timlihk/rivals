// Deferred hand fits (src/viewmodel_fit_queue.js): fits left for later finish in slices on timers, a weapon
// shown early is finished on the spot with the same result, the queue's grid is handed to each job, and a fit
// replaced by another (the high-detail swap) is dropped.
import test from 'node:test';
import assert from 'node:assert/strict';
import { deferFit, ensureFit, cancelFit, fitsPending, FIT_QUEUE } from '../src/viewmodel_fit_queue.js';

// a fit job of n steps whose result names the model and counts its steps
function* job(name, n, log, grid) {
  for (let i = 0; i < n; i++) { log.push(name + i); yield; }
  return { name, steps: n, grid };
}
const until = async (cond, ms = 3000) => { const t0 = Date.now(); while (!cond() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 5)); };

test('deferred fits complete in the background, in order, each with the queue grid', async () => {
  const got = new Map(), log = [], a = {}, b = {};
  deferFit(a, (grid) => job('a', 5, log, grid), (r) => got.set(a, r));
  deferFit(b, (grid) => job('b', 5, log, grid), (r) => got.set(b, r));
  await until(() => got.size === 2);
  assert.equal(fitsPending(), 0);
  assert.equal(got.get(a).name, 'a');
  assert.equal(got.get(b).steps, 5);
  assert.ok(got.get(a).grid && got.get(a).grid.grid instanceof Uint8Array, 'the job gets an occupancy grid');
  assert.equal(got.get(a).grid, got.get(b).grid, 'one grid for the queue, jobs run one after another');
  assert.deepEqual(log.slice(0, 5), ['a0', 'a1', 'a2', 'a3', 'a4'], 'no interleaving between queued fits');
});

test('ensureFit finishes a fit at once; the result is the one the queue would have produced', async () => {
  const got = new Map(), log = [], a = {}, b = {};
  deferFit(a, (grid) => job('a', 50, log, grid), (r) => got.set(a, r));
  deferFit(b, (grid) => job('b', 50, log, grid), (r) => got.set(b, r));
  ensureFit(b);
  assert.equal(got.get(b).steps, 50, 'b is fitted synchronously');
  assert.ok(got.has(a) || fitsPending() === 1, 'a is either finished first (it held the grid) or still queued');
  ensureFit(b); // a second call is a no-op
  await until(() => got.size === 2);
  assert.equal(got.get(a).steps, 50);
});

test('cancelFit drops an outstanding fit; ensureFit on an unknown model does nothing', async () => {
  const got = new Map(), a = {};
  deferFit(a, (grid) => job('a', 20, [], grid), (r) => got.set(a, r));
  cancelFit(a);
  ensureFit(a);
  ensureFit({});
  ensureFit(null);
  await new Promise((r) => setTimeout(r, FIT_QUEUE.gapMs * 4));
  assert.equal(got.size, 0);
  assert.equal(fitsPending(), 0);
});

test('a fit that throws in the background is made again in one piece when the weapon is shown', async () => {
  let calls = 0;
  const got = [], a = {};
  deferFit(a, () => (function* () { calls++; if (calls === 1) throw new Error('first time'); yield; return 'ok'; })(), (r) => got.push(r));
  await until(() => calls >= 1);
  await new Promise((r) => setTimeout(r, FIT_QUEUE.gapMs * 3));
  assert.equal(got.length, 0, 'not retried by the queue');
  ensureFit(a);
  assert.deepEqual(got, ['ok']);
});

test('loading gives immediate models priority and a completed pose before play', async () => {
  const { prioritizeFits, finishFits } = await import('../src/viewmodel_fit_queue.js');
  const log = [], got = [], models = { late: {}, immediate: {}, carried: {} };
  for (const [id, w] of Object.entries(models)) {
    deferFit(w, grid => job(id, 1, log, grid), r => got.push(r.name));
  }
  prioritizeFits(models, ['unknown', 'immediate']);
  await until(() => got.length > 0);
  assert.equal(got[0], 'immediate');
  await finishFits(models, ['unknown', 'carried', 'carried']);
  assert.equal(got.filter(id => id === 'carried').length, 1);
  await until(() => fitsPending() === 0);
});
