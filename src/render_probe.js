// Non-blocking GPU frame-time probe for dynamic resolution (src/main.js _dynRes).
// Fallback order:
//   1. EXT_disjoint_timer_query_webgl2 (TIME_ELAPSED_EXT, polled via QUERY_RESULT_AVAILABLE)
//   2. fenceSync + zero-timeout clientWaitSync(sync, 0, 0) polled across ticks/frames
//   3. Frame-interval / CPU render estimate (when neither WebGL2 extension/sync is usable)
// Never calls gl.readPixels.

const DEFAULT_CFG = {
  maxWaitMs: 60,
  maxPolls: 24,
  pollMs: 1,
  maxTimeouts: 3,
  budgetMs: 1000 / 60,
};

function hasTimerQuery(gl) {
  if (!gl || typeof gl.getExtension !== 'function') return null;
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if (!ext || ext.TIME_ELAPSED_EXT === undefined || ext.GPU_DISJOINT_EXT === undefined) return null;
  if (typeof gl.createQuery !== 'function' || typeof gl.beginQuery !== 'function' ||
      typeof gl.endQuery !== 'function' || typeof gl.getQueryParameter !== 'function') return null;
  return ext;
}

function hasFenceSync(gl) {
  return !!(gl && typeof gl.fenceSync === 'function' && typeof gl.clientWaitSync === 'function' &&
    typeof gl.deleteSync === 'function' && gl.SYNC_GPU_COMMANDS_COMPLETE !== undefined);
}

export function createGpuProbe(gl, opts = {}) {
  const cfg = { ...DEFAULT_CFG, ...opts };
  const now = opts.now || (() => performance.now());
  const schedule = opts.schedule || ((fn, ms) => setTimeout(fn, ms));
  const cancel = opts.cancel || ((id) => clearTimeout(id));

  let ext = hasTimerQuery(gl);
  let mode = ext ? 'timer_query' : hasFenceSync(gl) ? 'fence_sync' : 'intervals';
  let query = null;
  let sync = null;
  let active = false;
  let pending = false;
  let startTs = 0;
  let polls = 0;
  let timeouts = 0;
  let timer = null;
  let result = null;

  const clearTimer = () => {
    if (timer !== null) { cancel(timer); timer = null; }
  };

  const dropSync = () => {
    if (sync && gl && typeof gl.deleteSync === 'function') {
      try { gl.deleteSync(sync); } catch { /* context lost */ }
    }
    sync = null;
  };

  const dropQuery = () => {
    if (query && gl && typeof gl.deleteQuery === 'function') {
      try { gl.deleteQuery(query); } catch { /* context lost */ }
    }
    query = null;
  };

  const degrade = (toMode = 'intervals') => {
    clearTimer();
    dropSync();
    active = false;
    pending = false;
    mode = toMode;
  };

  const schedulePoll = () => {
    clearTimer();
    if (!pending) return;
    timer = schedule(() => {
      timer = null;
      poll();
    }, cfg.pollMs);
  };

  function begin() {
    if (pending || active) return false;
    if (mode === 'timer_query') {
      try {
        if (!query) query = gl.createQuery();
        if (!query) { mode = hasFenceSync(gl) ? 'fence_sync' : 'intervals'; return begin(); }
        gl.getParameter(ext.GPU_DISJOINT_EXT); // clear any prior disjoint flag
        gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
        active = true;
        return true;
      } catch {
        dropQuery();
        mode = hasFenceSync(gl) ? 'fence_sync' : 'intervals';
        return begin();
      }
    }
    if (mode === 'fence_sync') {
      active = true;
      startTs = now();
      return true;
    }
    active = true;
    startTs = now();
    return true;
  }

  function end(t0, frameIntervalMs) {
    if (!active) return false;
    active = false;
    const cpuStart = Number.isFinite(t0) ? t0 : startTs;
    if (mode === 'timer_query') {
      try {
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        pending = true;
        polls = 0;
        startTs = now();
        return true;
      } catch {
        dropQuery();
        degrade(hasFenceSync(gl) ? 'fence_sync' : 'intervals');
        return false;
      }
    }
    if (mode === 'fence_sync') {
      try {
        startTs = cpuStart;
        sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (!sync) {
          degrade('intervals');
          result = intervalEstimate(now() - cpuStart, frameIntervalMs, cfg.budgetMs);
          return false;
        }
        if (typeof gl.flush === 'function') gl.flush();
        pending = true;
        polls = 0;
        schedulePoll();
        return true;
      } catch {
        degrade('intervals');
        result = intervalEstimate(now() - cpuStart, frameIntervalMs, cfg.budgetMs);
        return false;
      }
    }
    result = intervalEstimate(now() - cpuStart, frameIntervalMs, cfg.budgetMs);
    return true;
  }

  function poll() {
    if (!pending) return result;
    if (mode === 'timer_query') {
      try {
        if (!query || !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
          if (++polls >= cfg.maxPolls) {
            pending = false;
            if (++timeouts >= cfg.maxTimeouts) degrade(hasFenceSync(gl) ? 'fence_sync' : 'intervals');
          }
          return null;
        }
        const disjoint = !!gl.getParameter(ext.GPU_DISJOINT_EXT);
        const ns = gl.getQueryParameter(query, gl.QUERY_RESULT);
        pending = false;
        timeouts = 0;
        if (!disjoint && Number.isFinite(ns) && ns > 0) {
          result = ns / 1e6;
          return result;
        }
        return null;
      } catch {
        dropQuery();
        degrade(hasFenceSync(gl) ? 'fence_sync' : 'intervals');
        return null;
      }
    }
    if (mode === 'fence_sync') {
      if (!sync) { pending = false; return null; }
      try {
        // Strictly non-blocking: flags=0, timeout=0.
        const st = gl.clientWaitSync(sync, 0, 0);
        if (st === gl.ALREADY_SIGNALED || st === gl.CONDITION_SATISFIED) {
          dropSync();
          clearTimer();
          pending = false;
          timeouts = 0;
          result = Math.max(0.01, now() - startTs);
          return result;
        }
        if (st === gl.WAIT_FAILED) {
          degrade('intervals');
          return null;
        }
        polls++;
        if (now() - startTs >= cfg.maxWaitMs || polls >= cfg.maxPolls) {
          dropSync();
          clearTimer();
          pending = false;
          if (++timeouts >= cfg.maxTimeouts) degrade('intervals');
          return null;
        }
        schedulePoll();
        return null;
      } catch {
        degrade('intervals');
        return null;
      }
    }
    pending = false;
    return result;
  }

  function take() {
    if (pending) poll();
    const out = result;
    result = null;
    return out;
  }

  function reset() {
    clearTimer();
    dropSync();
    active = false;
    pending = false;
    result = null;
    polls = 0;
  }

  function dispose() {
    reset();
    dropQuery();
    ext = null;
  }

  return {
    get mode() { return mode; },
    get active() { return active; },
    get pending() { return pending; },
    begin,
    end,
    poll,
    take,
    reset,
    dispose,
  };
}

function intervalEstimate(cpuMs, frameIntervalMs, budgetMs) {
  const cpu = Number.isFinite(cpuMs) && cpuMs > 0 ? cpuMs : 0.1;
  const iv = Number.isFinite(frameIntervalMs) && frameIntervalMs > 0 ? frameIntervalMs : budgetMs;
  return iv > budgetMs * 1.08 ? Math.max(cpu, iv) : cpu;
}
