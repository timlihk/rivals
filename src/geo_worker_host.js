// Background threads for the weapons' pure geometry work: the glove-hand fits (vm_fit_plan.js)
// and the high-detail AO bake (weapon_ao.js) are plain number crunching over position arrays, about 0.7 s of the
// main thread per first match on a desktop GPU. A small pool of workers (code bundled by build.mjs as __GEO_WORKER__ from
// src/geo_worker.js) runs them while the page goes on building the arena; the page only copies the arrays in and
// applies the result. A job is posted to a worker at once (the worker keeps the queue and its order, so it never
// waits for a busy page to hand it the next job). Without workers (tests, a page that cannot start one) submitGeo
// returns null and the job runs on the page exactly as before; a worker that fails sends its jobs back the same way.
import { WAIT, DRAIN } from './slice_job.js';
import { GEO_WORKER } from './config_prep.js';

/* global __GEO_WORKER__ */
const CODE = typeof __GEO_WORKER__ === 'string' ? __GEO_WORKER__ : null;
// sent / done / failed jobs, ms of worker time, jobs that ran on the page instead, and the first jobs as
// [kind, prio, queued at, done at, worker ms, started in the worker at] in page ms (read by tools/deploy-probe.mjs)
export const GEO_STATS = { sent: 0, done: 0, failed: 0, workMs: 0, fallbacks: 0, log: [] };
globalThis.__geoWorker = GEO_STATS;
const LOG_MAX = 48;

let pool = null; // [{ w, tasks: Map(id -> task) }]
let seq = 0, turn = 0;

// Start the workers ahead of their first job (the page calls this when its menu is up): a worker's start needs
// turns of the page's main thread, which the first match's arena build does not give for most of a second.
export function startGeoWorkers() { return startPool().length; }

function startPool() {
  if (pool) return pool;
  pool = [];
  if (!CODE || typeof Worker !== 'function' || typeof Blob !== 'function' || typeof URL?.createObjectURL !== 'function') return pool;
  let url = null;
  try {
    url = URL.createObjectURL(new Blob([CODE], { type: 'text/javascript' }));
    const cores = globalThis.navigator?.hardwareConcurrency || 4;
    for (let i = 0; i < Math.max(1, Math.min(GEO_WORKER.workers, cores - GEO_WORKER.spareCores)); i++) {
      const slot = { w: new Worker(url), tasks: new Map() };
      slot.w.onmessage = ({ data }) => settle(slot, data);
      slot.w.onerror = (e) => { e?.preventDefault?.(); retire(slot); };
      pool.push(slot);
    }
  } catch {
    for (const s of pool) s.w.terminate();
    pool = [];
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
  return pool;
}

function finish(t, value, error, counted = true) {
  t.done = true; t.error = error; t.value = error ? null : value; t.slot = null; t.input = null;
  if (counted) GEO_STATS[error ? 'failed' : 'done']++;
}

function settle(slot, data) {
  const t = data && slot.tasks.get(data.id);
  if (!t) return;
  slot.tasks.delete(data.id);
  GEO_STATS.workMs += data.ms || 0;
  if (t.log) { t.log[3] = Math.round(performance.now()); t.log[4] = Math.round(data.ms || 0); t.log[5] = Math.round((data.at || 0) - performance.timeOrigin); }
  if (!t.done) finish(t, data.value, !!data.error);
}

// a worker that died: its jobs go back to the page
function retire(slot) {
  slot.w.terminate();
  pool = pool.filter((s) => s !== slot);
  for (const t of slot.tasks.values()) if (!t.done) finish(t, null, true);
  slot.tasks.clear();
}

// Queue a job (kind: 'fit' | 'ao', input: plain data, copied) for a worker. Returns the task, or null without
// workers. The jobs queued in one task are posted together at its end, the most urgent first (a weapon's
// high-detail jobs queued after the other weapons' fits still start first), spread over the workers.
export function submitGeo(kind, input, prio = GEO_WORKER.prio.later) {
  if (!startPool().length) return null;
  const t = { id: ++seq, kind, prio, done: false, error: false, value: null, input, slot: null, log: null };
  if (GEO_STATS.log.length < LOG_MAX) GEO_STATS.log.push(t.log = [kind, prio, Math.round(performance.now()), 0, 0, 0]);
  outbox.push(t);
  if (outbox.length === 1) queueMicrotask(post);
  return t;
}

const outbox = [];
function post() {
  const list = outbox.splice(0).filter((t) => !t.done).sort((a, b) => a.prio - b.prio || a.id - b.id);
  for (const t of list) {
    if (!pool.length) { finish(t, null, true); continue; }
    const slot = pool[turn++ % pool.length];
    try {
      slot.w.postMessage({ op: 'job', id: t.id, kind: t.kind, input: t.input, prio: t.prio });
      slot.tasks.set(t.id, t);
      t.slot = slot;
      GEO_STATS.sent++;
    } catch {
      finish(t, null, true);
    }
    t.input = null;
  }
}

// Move a task forward in its worker's queue (lower prio number first).
export function bumpGeo(t, prio) {
  if (!t || t.done || !(prio < t.prio)) return;
  t.prio = prio;
  t.slot?.w.postMessage({ op: 'prio', id: t.id, prio });
}

// Drop a task nobody needs any more: a queued one never runs, a running one's result is ignored.
export function cancelGeo(t) {
  if (!t || t.done) return;
  t.slot?.w.postMessage({ op: 'cancel', id: t.id });
  t.slot?.tasks.delete(t.id);
  finish(t, null, true, false);
}

// A sliced job's wait for task t: yields WAIT until it is done; with no task, a failed one, or when drained
// (DRAIN), the work runs here instead (fallback: a generator making the same result).
export function* awaitGeo(t, fallback) {
  if (t) {
    while (!t.done) {
      if ((yield WAIT) === DRAIN) { cancelGeo(t); break; }
    }
    if (!t.error) return t.value;
  }
  if (t) GEO_STATS.fallbacks++;
  return yield* fallback();
}
