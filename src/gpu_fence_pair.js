// Paired-fence GPU frame cost (desktop dynamic resolution). A fence goes in before the frame's
// commands and one after; the time between the two signals, polled without blocking, is what the GPU spent on the
// frame. On an Apple GPU under Chrome (ANGLE on Metal) this tracks the synced frame cost (85% of it at pier, dpr 2),
// where the timer query read 2.5x and a single fence timed from the CPU 4x [M, tools/dynres-probe-check.mjs,
// a measured probe]. Same interface as src/render_probe.js createGpuProbe.

// gapMs: a poll that comes this long after the previous one (the main thread was busy) only bounds the signal
// midMs: up to this gap the signal is taken at the middle of the gap (rAF work between polls, GPU-limited play);
// past it the reading is the lower bound. A reading that does not come in maxWaitMs is dropped (a deep queue).
export const FENCE_PAIR = { maxWaitMs: 400, pollMs: 1, gapMs: 4, midMs: 12 };

export const fencePairUsable = (gl) => !!(gl && typeof gl.fenceSync === 'function' && typeof gl.clientWaitSync === 'function' &&
  typeof gl.deleteSync === 'function' && gl.SYNC_GPU_COMMANDS_COMPLETE !== undefined);

export function createFencePairProbe(gl, opts = {}) {
  const cfg = { ...FENCE_PAIR, ...opts };
  const now = opts.now || (() => performance.now());
  const schedule = opts.schedule || ((fn, ms) => setTimeout(fn, ms));
  const cancel = opts.cancel || ((id) => clearTimeout(id));
  let s0 = null, s1 = null, t0 = NaN, started = 0, active = false, pending = false, timer = null, result = null;
  let dead = false, miss = NaN, lastPoll = NaN;

  const fence = () => { const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush?.(); return s; };
  const signalled = (s) => { const st = gl.clientWaitSync(s, 0, 0); if (st === gl.WAIT_FAILED) throw new Error('wait failed'); return st === gl.ALREADY_SIGNALED || st === gl.CONDITION_SATISFIED; };
  const drop = () => {
    for (const s of [s0, s1]) if (s) { try { gl.deleteSync(s); } catch { /* context lost */ } }
    s0 = s1 = null;
    if (timer !== null) { cancel(timer); timer = null; }
  };
  const stop = () => { drop(); pending = false; active = false; };

  function poll() {
    if (!pending) return result;
    // A busy main thread delays the polls, and a late poll would add that CPU time to the reading (a CPU-limited
    // frame would look GPU-limited, measured under CPU throttling). So the second signal counts from the last
    // poll that missed it when the successful poll came late: a lower bound, 0 when it was done at first look.
    try {
      const at = now(), gap = at - lastPoll;
      lastPoll = at;
      if (s0 && signalled(s0)) { t0 = at; gl.deleteSync(s0); s0 = null; }
      if (!s0 && s1 && signalled(s1)) {
        const ms = gap <= cfg.gapMs ? at - t0 : !Number.isFinite(miss) ? 0 : gap <= cfg.midMs ? (miss + at) / 2 - t0 : miss - t0;
        stop();
        result = ms > 0 ? ms : 0.01;
        return result;
      }
      if (!s0) miss = at;
    } catch { stop(); dead = true; return null; }
    if (now() - started > cfg.maxWaitMs) { stop(); return null; }
    timer = schedule(() => { timer = null; poll(); }, cfg.pollMs);
    return null;
  }

  return {
    get mode() { return dead ? 'intervals' : 'fence_pair'; },
    get active() { return active; },
    get pending() { return pending; },
    begin() {
      if (dead || active || pending) return false;
      try { s0 = fence(); } catch { dead = true; return false; }
      if (!s0) { dead = true; return false; }
      active = true; started = now(); t0 = NaN; miss = NaN; lastPoll = NaN;
      return true;
    },
    end() {
      if (!active) return false;
      active = false;
      try { s1 = fence(); } catch { stop(); dead = true; return false; }
      if (!s1) { stop(); return false; }
      pending = true;
      poll(); // the first signal is read from here on (the frame's own CPU work cannot be interrupted to read it)
      return true;
    },
    poll,
    take() { if (pending) poll(); const r = result; result = null; return r; },
    reset() { stop(); result = null; },
    dispose() { stop(); result = null; dead = true; },
  };
}
