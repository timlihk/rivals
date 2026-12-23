// Weighted, monotonic loading progress tracker for match preparation & peer synchronization.
// Pure JS (no DOM or THREE imports) so unit tests can exercise all invariants directly.

// Calibrated from tablet-tier baseline stage timings (Chrome ANGLE Metal + Playwright WebKit):
// cold packs (~4-5s @ 10Mbps + ~0.6-1.3s decode), arena build (~0.9-2.3s), pool/vehicles/weapons/shaders/warm/audio.
// Only the stages prepareMatch runs: waiting for the other players is the caller's share of the bar (START_BAR);
// a 'wait' stage here was never completed and parked the bar at 0.98 x 0.98 = 96 %.
export const STAGE_WEIGHTS = Object.freeze({
  cold: Object.freeze({
    packs: 0.40, build: 0.24, pool: 0.08, vehicles: 0.04, weapons: 0.06, shaders: 0.07, warm: 0.05, audio: 0.04,
  }),
  warm: Object.freeze({
    packs: 0.14, build: 0.42, pool: 0.12, vehicles: 0.04, weapons: 0.08, shaders: 0.08, warm: 0.06, audio: 0.04,
  }),
  rematch: Object.freeze({
    packs: 0.10, build: 0.20, pool: 0.15, vehicles: 0.05, weapons: 0.10, shaders: 0.12, warm: 0.10, audio: 0.08,
  }),
});

// One start, one bar (main.js startMatch / _duelWaiting, lobby_host.js, lobby_net.js): preparing the arena fills
// it to `prepared`, waiting for the other players (online) to `waited`, and drawing the arena's first frames behind
// the overlay (start_present.js) the rest short of 100 %. 100 % is set only as the overlay goes.
export const START_BAR = Object.freeze({ prepared: 0.94, waitFrom: 0.95, waited: 0.98 });

// prepareMatch's own progress (0..1) as a share of the start bar
export const prepShare = (f) => Math.max(0, Math.min(1, Number.isFinite(f) ? f : 0)) * START_BAR.prepared;

// `done` of `total` players ready: from waitFrom to waited (nobody to wait for: waited)
export function waitShare(done, total) {
  const k = total > 0 ? Math.max(0, Math.min(1, done / total)) : 1;
  return START_BAR.waitFrom + (START_BAR.waited - START_BAR.waitFrom) * k;
}

// the i-th of n first frames drawn behind the overlay, from the bar's current value `from`: never 100 %
export function presentShare(i, n, from) {
  const f = Math.max(0, Math.min(1, Number.isFinite(from) ? from : 0));
  return f + (1 - f) * Math.max(0, Math.min(n, i)) / (Math.max(1, n) + 1);
}

export function createLoadProgress({
  stages = null,
  preset = 'cold',
  maxBeforePlayable = 0.98,
  stallMs = 1800,
  nowFn = () => Date.now(),
  onUpdate = null,
} = {}) {
  const weights = STAGE_WEIGHTS[preset] || STAGE_WEIGHTS.cold;
  const list = (stages || Object.keys(weights).map((id) => ({ id, weight: weights[id], active: true })))
    .map((s) => ({
      id: s.id,
      weight: Math.max(0, Number(s.weight) || 0),
      active: s.active !== false,
      frac: 0,
    }));
  const byId = new Map(list.map((s) => [s.id, s]));

  let pct = 0;
  let label = 'Preparing arena';
  let completed = false;
  let lastEmitPctInt = -1;
  let lastEmitAt = nowFn();
  let lastLabel = '';

  const totalWeight = () => {
    let sum = 0;
    for (const s of list) if (s.active) sum += s.weight;
    return sum > 0 ? sum : 1;
  };

  const emit = (force = false) => {
    const pctInt = Math.round(pct * 100);
    const now = nowFn();
    const stalled = pctInt === lastEmitPctInt && now - lastEmitAt >= stallMs;
    if (!force && pctInt === lastEmitPctInt && label === lastLabel && !stalled) return;
    lastEmitPctInt = pctInt;
    lastLabel = label;
    lastEmitAt = now;
    try { onUpdate?.(pct, label); } catch { /* listener guard */ }
  };

  const recompute = () => {
    const tot = totalWeight();
    let acc = 0;
    for (const s of list) if (s.active) acc += s.weight * s.frac;
    const raw = (acc / tot) * maxBeforePlayable;
    pct = Math.max(pct, Math.min(maxBeforePlayable, Number.isFinite(raw) ? raw : 0));
  };

  return {
    setActive(id, active) {
      const s = byId.get(id);
      if (!s || completed) return;
      s.active = !!active;
      recompute();
    },
    setStage(id, frac, nextLabel) {
      if (completed) return pct;
      const s = byId.get(id);
      if (s) {
        const clamped = Math.max(0, Math.min(1, Number.isFinite(frac) ? frac : 0));
        if (!s.active) s.active = true;
        s.frac = Math.max(s.frac, clamped);
      }
      if (nextLabel) label = nextLabel;
      recompute();
      emit(false);
      return pct;
    },
    complete(finalLabel = 'Starting match') {
      completed = true;
      for (const s of list) if (s.active) s.frac = 1;
      pct = 1;
      if (finalLabel) label = finalLabel;
      emit(true);
      return pct;
    },
    state() {
      return { pct, label, completed };
    },
  };
}
