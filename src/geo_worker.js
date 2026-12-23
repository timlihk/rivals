// Entry of the geometry worker (bundled on its own by build.mjs into __GEO_WORKER__, started by geo_worker_host.js).
// Jobs are queued here, not on the page: the page may be busy for a second at a time while it builds the arena, and
// the worker goes on from job to job without it. Messages: { op: 'job', id, kind, input, prio } | { op: 'prio', id,
// prio } | { op: 'cancel', id }. The lowest prio runs first (then the oldest); between two jobs the worker takes its
// messages, so a moved-up or cancelled job counts at once.
import { runGeoJob } from './geo_jobs.js';

const queue = new Map(); // id -> { kind, input, prio }
let due = false;

function next() {
  let best = null;
  for (const [id, j] of queue) if (!best || j.prio < best[1].prio || (j.prio === best[1].prio && id < best[0])) best = [id, j];
  return best;
}

function run() {
  due = false;
  const best = next();
  if (!best) return;
  const [id, job] = best;
  queue.delete(id);
  const t0 = performance.now();
  try {
    const { value, transfer } = runGeoJob(job.kind, job.input);
    self.postMessage({ id, value, ms: performance.now() - t0, at: performance.timeOrigin + t0 }, transfer);
  } catch {
    self.postMessage({ id, error: true, ms: performance.now() - t0 });
  }
  schedule();
}

function schedule() {
  if (!due && queue.size) { due = true; setTimeout(run, 0); }
}

self.onmessage = ({ data }) => {
  if (data.op === 'job') queue.set(data.id, { kind: data.kind, input: data.input, prio: data.prio });
  else if (data.op === 'prio' && queue.has(data.id)) queue.get(data.id).prio = data.prio;
  else if (data.op === 'cancel') queue.delete(data.id);
  schedule();
};
