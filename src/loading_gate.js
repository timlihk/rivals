// Pure-JS loading gate, timeout cap helpers, and warm-up cache keys (no DOM or asset imports,
// directly runnable under node --test).
import { RENDER } from './config_render.js';

export const PREP_CAPS = {
  packsMs: 25000,
  vehiclesMs: 4000,
  hdMs: 3000,
  warmMs: 5000,
  audioMs: 4000,
  totalMs: 30000,
  gateMs: 25000,
  paintMs: 150,
  // the arena's first frames, drawn behind the overlay at the end of every start (start_present.js): at most this
  // many, until one draws inside the frame budget, and for at most presentMs in all
  presentFrames: 4,
  presentMs: 3000,
};

// Finish the expensive loading task and paint the ready veil before starting
// the roster, so a queued menu RAF doesn't also have to present the first
// live frame. No extra menu simulation or render behind the veil here (the
// match's own first frames are drawn by start_present.js once it is set up).
// A hidden tab may stop delivering RAFs.
export async function paintTeamReady(game) {
  if (game.manual || !game.deploying || game.state !== 'menu' || !game._paintFrame) return;
  game._paintingReady = true;
  async function ready() {
    const ts = await game._paintFrame();
    // When preparation blocked an entire refresh, even the next RAF can
    // already be queued. Drain that one too, under the same timeout.
    if (game._paintingReady && performance.now() - ts >= RENDER.scale.budgetMs) {
      await game._paintFrame();
    }
  }
  try { await runWithCap(ready(), PREP_CAPS.paintMs); }
  finally { game._paintingReady = false; }
}

export function warmupKey(game, map, weatherKey, opts = {}) {
  const q = game?.qualityLevel || 'high';
  const equipped = game?.arsenal?.slots || [];
  const slots = opts.primary ? [opts.primary, ...equipped.slice(1)].join(',') : equipped.join(',');
  const wx = weatherKey || game?.weather?.key || game?.settings?.weather || 'clear';
  const sp = (opts.specials ?? game?.rules?.specials ?? game?.matchRules?.specials ?? game?.lobby?.rules?.specials) ? 1 : 0;
  const tm = (opts.team || opts.poolCount > 0 || game?.mode === 'tdm' || game?.mode === 'hold' || game?.mode === 'ctf' || game?.mode === 'coop') ? 1 : 0;
  return `${map || ''}|${q}|${wx}|${slots}|${sp}|${tm}`;
}

export function runWithCap(promise, ms) {
  const target = Promise.resolve(promise);
  if (!(ms > 0)) return target.then(value => ({ ok: true, timedOut: false, value }), () => ({ ok: false, timedOut: false, value: null }));
  let timer;
  return Promise.race([
    target.then(value => ({ ok: true, timedOut: false, value }), () => ({ ok: false, timedOut: false, value: null })),
    new Promise(resolve => { timer = setTimeout(() => resolve({ ok: false, timedOut: true, value: null }), ms); }),
  ]).finally(() => { if (timer !== undefined) clearTimeout(timer); });
}

// Synchronizes remote peers behind the loading overlay before countdown begins.
// Completes cleanly on all ready, peer disconnect, timeout cap, or explicit abort().
export function createLoadingGate({ expectedIds = [], capMs = PREP_CAPS.gateMs, onProgress, onDone } = {}) {
  const expected = new Set((expectedIds || []).filter(id => Number.isInteger(id) || (typeof id === 'string' && id.length > 0)));
  const ready = new Set();
  let settled = false, timer = null, resolveFn;
  const promise = new Promise(resolve => { resolveFn = resolve; });

  const emitProgress = () => {
    try { onProgress?.(ready.size, expected.size, [...ready]); } catch { /* listener guard */ }
  };

  const finish = (reason) => {
    if (settled) return;
    settled = true;
    if (timer !== null) { clearTimeout(timer); timer = null; }
    const result = { reason, ready: [...ready], missing: [...expected].filter(id => !ready.has(id)) };
    try { onDone?.(result); } catch { /* listener guard */ }
    resolveFn(result);
  };

  const check = (reason = 'ready') => {
    if (settled) return;
    for (const id of expected) if (!ready.has(id)) return;
    finish(reason);
  };

  if (expected.size === 0) finish('ready');
  else if (capMs > 0) timer = setTimeout(() => finish('timeout'), capMs);

  return {
    promise,
    get done() { return settled; },
    get readyCount() { return ready.size; },
    get expectedCount() { return expected.size; },
    markReady(id) {
      if (settled || !expected.has(id) || ready.has(id)) return false;
      ready.add(id);
      emitProgress();
      check('ready');
      return true;
    },
    removePeer(id) {
      if (settled || !expected.has(id)) return false;
      expected.delete(id);
      ready.delete(id);
      emitProgress();
      check('ready');
      return true;
    },
    abort(reason = 'abort') { finish(reason); },
  };
}
