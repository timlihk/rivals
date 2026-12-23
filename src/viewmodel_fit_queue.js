// Hand fits of the first-person weapons that are not needed at once. At start-up every procedural weapon is
// built and its glove hands fitted (viewmodel_grip_fit.js: a voxel test of the gun around each hand, by far
// the largest part of building the view models). The weapons of the saved loadout are fitted at once; the
// others are fitted here in small time slices on timers, one weapon after another, after the loading task has
// ended. A weapon that is shown before its turn came is finished on the spot (ensureFit), so no weapon is ever
// drawn without its fit and the result is the same as fitting at start-up: the fit only reads the weapon at
// rest, which nothing changes before it is first shown.
// A fit started on a background thread (vm_fit_job.js) only waits here for its result (a slice that waits ends at
// once), so the queue's slices then cost next to nothing.
// The queue owns its occupancy grid, so its slices can interleave with the high-detail upgrade's own sliced
// fits (viewmodel_hd.js, on the shared grid) without either seeing the other's voxels.
import { runSlice, drain } from './slice_job.js';
import { newFitGrid } from './viewmodel_grip_fit.js';
import { bumpGeo, cancelGeo } from './geo_worker_host.js';
import { GEO_WORKER } from './config_prep.js';

// sliceMs: work per slice; gapMs: time between two slices (a frame at 60 Hz)
export const FIT_QUEUE = { sliceMs: 2, gapMs: 16, finishSliceMs: 12 };

const pending = new Map(); // view model -> { make(grid) -> generator, apply(fits), job }
let active = null, grid = null, timer = null;
let priority = [];
const stats = { deferred: 0, sliced: 0, forced: 0, ms: 0, maxSlice: 0, doneAt: 0 };
globalThis.__vmFitQueue = stats; // read by tools/loadhitch.mjs

const ownGrid = () => (grid ||= newFitGrid());

function release() {
  if (active || nextTodo()) return;
  grid = null; // 1.2 MB of voxels, only needed while fits are outstanding
  stats.doneAt = Math.round(performance.now());
}

function settle(w, p, fits) {
  pending.delete(w);
  if (active === p) active = null;
  p.apply(fits);
}

function nextTodo() {
  for (const w of priority) {
    const p = pending.get(w);
    if (p && !p.failed) return p;
  }
  priority.length = 0;
  for (const p of pending.values()) if (!p.failed) return p;
  return null;
}

// Keep the active grid intact. During the pack download, spend the existing timer
// slices on models that can be switched to immediately, ahead of uncarried ones.
export function prioritizeFits(models, ids) {
  priority = ids.map(id => models?.[id]).filter(w => pending.has(w));
  for (const w of priority) bumpGeo(pending.get(w).task, GEO_WORKER.prio.now);
}

// One bounded slice of a model's fit (the same job ensureFit drains); returns true once it is applied.
export function fitSlice(w, budgetMs = FIT_QUEUE.finishSliceMs) {
  const p = w && pending.get(w);
  if (!p) return true;
  if (!active) { p.job = p.make(ownGrid()); active = p; }
  const a = active;
  try {
    const r = runSlice(a.job, budgetMs);
    stats.ms += r.ms; stats.sliced++;
    if (r.ms > stats.maxSlice) stats.maxSlice = r.ms;
    if (r.done) settle(a.w, a, r.value);
  } catch (e) {
    if (active === a) active = null;
    a.job = null; a.failed = true;
  }
  if (!pending.has(w)) { release(); return true; }
  return false;
}

// At the load barrier finish only those models, a slice at a time with a timer yield between slices so
// the loading screen keeps painting and the background arena compile timers can run. An HD swap can have
// replaced a queued fit during the download.
export async function finishFits(models, ids, progress) {
  const order = [];
  for (const id of new Set(ids || [])) { const w = models?.[id]; if (w && pending.has(w)) order.push(w); }
  if (!order.length) return;
  let slices = 0;
  progress?.(0);
  while (order.some(w => pending.has(w) && !pending.get(w).failed)) {
    const w = order.find(x => pending.has(x) && !pending.get(x).failed) || [...pending.keys()].find(x => !pending.get(x).failed);
    if (!w) break;
    fitSlice(w, FIT_QUEUE.finishSliceMs);
    if (++slices % 4 === 0) progress?.(Math.min(1, slices / Math.max(4, order.length * 4)));
    await new Promise(resolve => setTimeout(resolve, 0));
  }
}

function tick() {
  timer = null;
  // Behind the loading overlay finishFits slices the needed models itself; keep the background queue out
  // of the way until the match is prepared (then it resumes in the countdown / menu).
  if (globalThis.__game?.deploying) { timer = setTimeout(tick, FIT_QUEUE.gapMs); return; }
  if (!active) {
    const p = nextTodo();
    if (!p) { release(); return; }
    p.job = p.make(ownGrid());
    active = p;
  }
  const a = active;
  try {
    const r = runSlice(a.job, FIT_QUEUE.sliceMs);
    stats.ms += r.ms; stats.sliced++;
    if (r.ms > stats.maxSlice) stats.maxSlice = r.ms;
    if (r.done) settle(a.w, a, r.value);
  } catch (e) {
    // left for ensureFit, which makes it again in one piece when the weapon is shown
    if (active === a) active = null;
    a.job = null; a.failed = true;
  }
  schedule();
}

function schedule() {
  if (timer !== null || typeof setTimeout !== 'function') return;
  if (!active && !nextTodo()) { release(); return; }
  timer = setTimeout(tick, FIT_QUEUE.gapMs);
}

// Fit view model w later. make(grid): the fit job (a generator over that grid); apply(fits): takes its result.
// task: its background-thread task when it was started there (vm_fit_job.js), so it can be moved up or dropped.
export function deferFit(w, make, apply, task = null) {
  pending.set(w, { make, apply, job: null, w, task });
  stats.deferred++;
  schedule();
}

// w is about to be shown: finish its fit now if it is still outstanding.
export function ensureFit(w) {
  const p = w && pending.get(w);
  if (!p) return;
  const t0 = performance.now();
  // the queue's grid is held by its active job: finish that one first, then fit w on the same grid
  if (active && active !== p) { const a = active; settle(a.w, a, drain(a.job)); }
  const job = p.job && active === p ? p.job : p.make(ownGrid());
  settle(w, p, drain(job));
  stats.forced++;
  stats.ms += performance.now() - t0;
  release();
}

// w got its fits some other way (the high-detail swap): drop the outstanding one.
export function cancelFit(w) {
  const p = pending.get(w);
  if (!p) return;
  pending.delete(w);
  cancelGeo(p.task);
  if (active === p) active = null;
  release();
}

export const fitsPending = () => pending.size;
