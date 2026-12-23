// Paired-fence GPU cost probe (src/gpu_fence_pair.js): time between the two signals, never blocking,
// timeouts give up after a few tries.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFencePairProbe, fencePairUsable } from '../src/gpu_fence_pair.js';

function rig() {
  let t = 0, id = 0;
  const tasks = new Map(), signalled = new Set(), calls = [];
  const gl = {
    SYNC_GPU_COMMANDS_COMPLETE: 1, ALREADY_SIGNALED: 2, TIMEOUT_EXPIRED: 3, CONDITION_SATISFIED: 4, WAIT_FAILED: 5,
    fenceSync: () => ({ n: ++id }),
    flush() {},
    deleteSync: (s) => calls.push(['delete', s.n]),
    clientWaitSync: (s, flags, timeout) => { calls.push(['wait', flags, timeout]); return signalled.has(s.n) ? 2 : 3; },
    readPixels() { throw new Error('never'); },
  };
  let k = 0;
  const p = createFencePairProbe(gl, { now: () => t, schedule: (fn) => { tasks.set(++k, fn); return k; }, cancel: (i) => tasks.delete(i) });
  const run = () => { const e = [...tasks.entries()]; tasks.clear(); for (const [, fn] of e) fn(); };
  return { gl, p, calls, signal: (n) => signalled.add(n), at: (v) => { t = v; }, run, tasks };
}

test('usable only with fence sync', () => {
  assert.equal(fencePairUsable(null), false);
  assert.equal(fencePairUsable(rig().gl), true);
});

test('reads the time between the two signals, polling with a zero timeout', () => {
  const r = rig();
  assert.equal(r.p.mode, 'fence_pair');
  assert.equal(r.p.begin(), true);
  r.at(2); r.p.end();
  assert.equal(r.p.pending, true);
  for (let ms = 3; ms <= 17; ms++) { r.at(ms); if (ms === 5) r.signal(1); if (ms === 17) r.signal(2); r.run(); } // polls every ms
  assert.equal(r.p.take(), 12);
  assert.equal(r.p.pending, false);
  assert.ok(r.calls.filter((c) => c[0] === 'wait').every((c) => c[1] === 0 && c[2] === 0));
  assert.equal(r.calls.filter((c) => c[0] === 'delete').length, 2);
});

test('a reading that never comes is dropped and the probe goes on', () => {
  const r = rig();
  for (let i = 0; i < 5; i++) {
    r.p.begin(); r.p.end();
    r.at((i + 1) * 1000); r.run();
    assert.equal(r.p.take(), null);
  }
  assert.equal(r.p.mode, 'fence_pair');
  assert.equal(r.p.begin(), true);
});

test('a moderately late poll takes the middle of the gap', () => {
  const r = rig();
  r.p.begin(); r.at(2); r.p.end();
  for (let ms = 3; ms <= 20; ms++) { r.at(ms); if (ms === 4) r.signal(1); r.run(); }
  r.at(28); r.signal(2); r.run(); // 8 ms after the last miss (20)
  assert.equal(r.p.take(), 20); // (20 + 28) / 2 - 4
});

test('reset drops a pending reading', () => {
  const r = rig();
  r.p.begin(); r.p.end(); r.p.reset();
  assert.equal(r.p.pending, false);
  assert.equal(r.tasks.size, 0);
});

test('a late poll (busy main thread) gives a lower bound, not the CPU time in between', () => {
  const r = rig();
  r.p.begin(); r.at(2); r.p.end();
  for (let ms = 3; ms <= 8; ms++) { r.at(ms); if (ms === 4) r.signal(1); r.run(); }
  r.at(40); r.signal(2); r.run(); // the next poll comes 32 ms later (past midMs)
  assert.equal(r.p.take(), 4); // last miss (8) - first signal (4)
  r.p.begin(); r.at(50); r.p.end();
  r.signal(3); r.signal(4); r.at(90); r.run(); // both done at the first, late, look
  assert.ok(r.p.take() < 0.1);
});
