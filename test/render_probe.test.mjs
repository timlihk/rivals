// Non-blocking GPU probe (src/render_probe.js): fallback order, disjoint handling,
// non-blocking fenceSync polling, timeout degradation, and zero gl.readPixels calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGpuProbe } from '../src/render_probe.js';

function fakeTimers() {
  let id = 1;
  const tasks = new Map();
  return {
    tasks,
    schedule: (fn) => { const k = id++; tasks.set(k, fn); return k; },
    cancel: (k) => { tasks.delete(k); },
    flushOne() {
      const first = tasks.entries().next().value;
      if (!first) return false;
      tasks.delete(first[0]);
      first[1]();
      return true;
    },
  };
}

function makeGl({ timer = false, fence = false } = {}) {
  const calls = [];
  let disjoint = false;
  let queryReady = false;
  let queryNs = 4_200_000;
  let syncStatus = 0x911B; // TIMEOUT_EXPIRED
  const ext = { TIME_ELAPSED_EXT: 0x88BF, GPU_DISJOINT_EXT: 0x8FBB };
  const gl = {
    QUERY_RESULT_AVAILABLE: 0x8867,
    QUERY_RESULT: 0x8866,
    SYNC_GPU_COMMANDS_COMPLETE: 0x9117,
    ALREADY_SIGNALED: 0x911A,
    TIMEOUT_EXPIRED: 0x911B,
    CONDITION_SATISFIED: 0x911C,
    WAIT_FAILED: 0x911D,
    getExtension(name) {
      calls.push(['getExtension', name]);
      return timer && name === 'EXT_disjoint_timer_query_webgl2' ? ext : null;
    },
    getParameter(p) {
      if (p === ext.GPU_DISJOINT_EXT) { const d = disjoint; disjoint = false; return d; }
      return 0;
    },
    readPixels() { calls.push(['readPixels']); throw new Error('readPixels must never be called'); },
    flush() { calls.push(['flush']); },
  };
  if (timer) {
    Object.assign(gl, {
      createQuery: () => ({ q: 1 }),
      deleteQuery: (q) => calls.push(['deleteQuery', q]),
      beginQuery: (t, q) => calls.push(['beginQuery', t, q]),
      endQuery: (t) => calls.push(['endQuery', t]),
      getQueryParameter: (q, p) => (p === gl.QUERY_RESULT_AVAILABLE ? queryReady : queryNs),
    });
  }
  if (fence) {
    Object.assign(gl, {
      fenceSync: (cond, flags) => { calls.push(['fenceSync', cond, flags]); return { s: 1 }; },
      deleteSync: (s) => calls.push(['deleteSync', s]),
      clientWaitSync: (s, flags, timeout) => {
        calls.push(['clientWaitSync', flags, timeout]);
        return syncStatus;
      },
    });
  }
  return {
    gl, calls, ext,
    setDisjoint: (v) => { disjoint = v; },
    setQueryReady: (v, ns = queryNs) => { queryReady = v; queryNs = ns; },
    setSyncStatus: (v) => { syncStatus = v; },
  };
}

test('prefers EXT_disjoint_timer_query_webgl2 and discards disjoint results', () => {
  const m = makeGl({ timer: true, fence: true });
  const probe = createGpuProbe(m.gl);
  assert.equal(probe.mode, 'timer_query');
  assert.equal(probe.begin(), true);
  assert.equal(probe.end(100, 16.7), true);
  assert.equal(probe.pending, true);
  assert.equal(probe.take(), null); // not ready yet

  m.setQueryReady(true, 6_500_000);
  assert.equal(probe.take(), 6.5);
  assert.equal(probe.pending, false);
  assert.equal(probe.take(), null);

  // Disjoint sample is discarded cleanly
  assert.equal(probe.begin(), true);
  assert.equal(probe.end(200, 16.7), true);
  m.setDisjoint(true);
  m.setQueryReady(true, 99_000_000);
  assert.equal(probe.take(), null);
  assert.equal(probe.pending, false);
  assert.ok(!m.calls.some((c) => c[0] === 'readPixels'));
  probe.dispose();
  assert.ok(m.calls.some((c) => c[0] === 'deleteQuery'));
});

test('falls back to fenceSync with zero-timeout non-blocking polling', () => {
  let t = 100;
  const tm = fakeTimers();
  const m = makeGl({ timer: false, fence: true });
  const probe = createGpuProbe(m.gl, { now: () => t, schedule: tm.schedule, cancel: tm.cancel });
  assert.equal(probe.mode, 'fence_sync');

  assert.equal(probe.begin(), true);
  t = 103;
  assert.equal(probe.end(100, 16.7), true);
  assert.equal(probe.pending, true);
  assert.equal(tm.tasks.size, 1);

  // First poll: still pending, must pass flags=0 and timeout=0
  t = 104;
  assert.equal(tm.flushOne(), true);
  assert.equal(probe.pending, true);
  const waitCall = m.calls.find((c) => c[0] === 'clientWaitSync');
  assert.deepEqual(waitCall, ['clientWaitSync', 0, 0]);

  // Second poll: signaled
  m.setSyncStatus(m.gl.CONDITION_SATISFIED);
  t = 105.5;
  assert.equal(tm.flushOne(), true);
  assert.equal(probe.pending, false);
  assert.equal(probe.take(), 5.5);
  assert.ok(m.calls.some((c) => c[0] === 'deleteSync'));
  assert.ok(!m.calls.some((c) => c[0] === 'readPixels'));
});

test('degrades from fenceSync to intervals after repeated timeouts or WAIT_FAILED', () => {
  let t = 0;
  const tm = fakeTimers();
  const m = makeGl({ timer: false, fence: true });
  const probe = createGpuProbe(m.gl, { now: () => t, schedule: tm.schedule, cancel: tm.cancel, maxWaitMs: 20, maxTimeouts: 2 });
  assert.equal(probe.mode, 'fence_sync');

  // Timeout #1
  probe.begin();
  probe.end(0, 16.7);
  t = 25;
  tm.flushOne();
  assert.equal(probe.pending, false);
  assert.equal(probe.mode, 'fence_sync');

  // Timeout #2 -> degrades to intervals
  t = 30;
  probe.begin();
  probe.end(30, 16.7);
  t = 55;
  tm.flushOne();
  assert.equal(probe.mode, 'intervals');

  // WAIT_FAILED also degrades cleanly
  const m2 = makeGl({ timer: false, fence: true });
  m2.setSyncStatus(m2.gl.WAIT_FAILED);
  const p2 = createGpuProbe(m2.gl, { now: () => 10, schedule: tm.schedule, cancel: tm.cancel });
  p2.begin();
  p2.end(5, 16.7);
  assert.equal(p2.take(), null);
  assert.equal(p2.mode, 'intervals');
});

test('falls back to frame intervals when neither timer query nor fenceSync exists', () => {
  let t = 10;
  const m = makeGl({ timer: false, fence: false });
  const probe = createGpuProbe(m.gl, { now: () => t, budgetMs: 16.67 });
  assert.equal(probe.mode, 'intervals');
  probe.begin();
  t = 13.5;
  probe.end(10, 16.7);
  assert.equal(probe.take(), 3.5);

  // Over-budget interval reports at least the frame interval
  probe.begin();
  t = 14;
  probe.end(10, 33.4);
  assert.equal(probe.take(), 33.4);
  assert.ok(!m.calls.some((c) => c[0] === 'readPixels'));
});
