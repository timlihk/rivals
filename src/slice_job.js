// Time-sliced jobs: long work written as a generator that yields often is run a few milliseconds at a time
// (one slice per frame or idle slot), so it never holds up a frame. Pure; the clock is injectable for tests.
// A job that hands its work to a background thread (geo_worker_host.js) yields WAIT while it waits: a slice
// ends there at once (no spinning on a result that can only arrive between tasks), and drain answers DRAIN, on
// which the job finishes the work itself on this thread.
export const WAIT = Symbol('slice-wait');
export const DRAIN = Symbol('slice-drain');

// Run job (a generator object) until it finishes, waits or budgetMs has passed. Returns { done, value, ms,
// waiting }: value is the generator's return value once done; ms is the time this slice took.
export function runSlice(job, budgetMs, now = () => performance.now()) {
  const t0 = now();
  let r = job.next();
  while (!r.done && r.value !== WAIT && now() - t0 < budgetMs) r = job.next();
  return { done: !!r.done, value: r.done ? r.value : undefined, ms: now() - t0, waiting: !r.done && r.value === WAIT };
}

// Run a generator to the end at once (the blocking form of the same work); returns its return value.
export function drain(job) {
  let r = job.next();
  while (!r.done) r = job.next(r.value === WAIT ? DRAIN : undefined);
  return r.value;
}

// Bookkeeping for a sliced job: add(ms) per slice; stats() -> { ms (total), slices, maxSlice }.
export function sliceMeter() {
  let ms = 0, slices = 0, maxSlice = 0;
  return {
    add(t) { ms += t; slices++; if (t > maxSlice) maxSlice = t; },
    stats: () => ({ ms, slices, maxSlice }),
  };
}
