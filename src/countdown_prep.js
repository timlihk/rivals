// Pure scheduling and state machine for deferring non-frame-1 weapon preparation into the
// pre-round countdown (duel 3 s, team 5 s). No DOM or THREE imports so unit tests exercise
// every rule directly.
import { FAST_DEPLOY } from './config_prep.js';

const defaultNow = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function shouldDeferWeaponPrep(ctx = {}, cfg = FAST_DEPLOY) {
  if (!ctx || ctx.manual || ctx.forceVeil) return false;
  if (!cfg.deferWeapons && !ctx.fast) return false; // off by default (src/config_prep.js); ctx.fast: ?fastdeploy
  const cd = Number(ctx.countdownMs);
  return Number.isFinite(cd) && cd >= cfg.minCountdownMs;
}

// Remaining start countdown (ms) for an incoming team 'start' message.
// Late joiners (d.sc), practice matches, and already-live timestamps return 0.
export function remainingTeamCountdownMs(startMsg, nowMs) {
  if (!startMsg || startMsg.sc || startMsg.rules?.practice) return 0;
  if (!Number.isFinite(startMsg.t0) || !Number.isFinite(nowMs)) return 0;
  return Math.max(0, startMsg.t0 - nowMs);
}

// True while the match is in its pre-round / pre-match countdown (duel or team).
export function isCountdownActive(game) {
  if (!game) return false;
  if (game.state === 'countdown') return !game._waitRound;
  if (game.state === 'live' && game.tdm?.counting) return true;
  return false;
}

// True once combat is live (players can shoot/switch; not in duel or team countdown).
export function isCombatLive(game) {
  if (!game || game.deploying) return false;
  return game.state === 'live' && !game.tdm?.counting;
}

// Remaining countdown duration (ms) until the match goes live.
// Returns Infinity while waiting for the host's first round behind the veil.
export function remainingCountdownMs(game, nowMs = defaultNow(), cfg = FAST_DEPLOY) {
  if (!game) return 0;
  if (game.state === 'countdown') {
    if (game._waitRound) return Infinity;
    if (game.mp && !game.manual && Number.isFinite(game.countdownEndsAt)) {
      return Math.max(0, game.countdownEndsAt - cfg.duelLiveOffsetMs - nowMs);
    }
    return Math.max(0, (Number(game.countT) || 0) * 1000 - cfg.duelLiveOffsetMs);
  }
  if (game.state === 'live' && game.tdm?.counting) {
    const cur = game.tdm.online ? game.net?.serverNow?.() : (Number(game.time) || 0) * 1000;
    if (!Number.isFinite(game.tdm.t0) || !Number.isFinite(cur)) return 0;
    return Math.max(0, game.tdm.t0 - cur);
  }
  return 0;
}

export function chooseSliceBudgetMs(remainingMs, cfg = FAST_DEPLOY) {
  if (!Number.isFinite(remainingMs)) return cfg.sliceMs;
  if (remainingMs <= cfg.drainBeforeLiveMs) return Infinity;
  if (remainingMs <= cfg.rushBelowMs) return cfg.rushSliceMs;
  return cfg.sliceMs;
}

const dedupe = (list) => [...new Set((list || []).filter(Boolean))];

// Split weapon prep into what must finish behind the veil for frame 1 (active weapon in hand,
// seated hands, zero pop) vs what runs time-sliced during the countdown (hidden off-hand slots,
// specials if enabled, deferred shader/texture warm-up, optic warm-up).
export function planWeaponPrep({ slots = [], specials = [], allowSpecial = false, wantHD = true, proceduralIds = new Set() } = {}) {
  const cleanSlots = dedupe(slots);
  const active = cleanSlots[0] || null;
  const offhand = cleanSlots.slice(1);
  const activeProc = !!(active && proceduralIds.has(active));

  const veilHd = wantHD && activeProc ? [active] : [];
  // When active upgrades to HD behind the veil, its lite fit is skipped (HD fits & cancels lite).
  const veilFits = active && !veilHd.length ? [active] : [];
  const veilWarm = active ? [active] : [];

  const defHd = wantHD ? offhand.filter((id) => proceduralIds.has(id)) : [];
  const defHdSet = new Set(defHd);
  const defFitCandidates = allowSpecial ? [...offhand, ...specials] : offhand;
  const defFits = dedupe(defFitCandidates).filter((id) => !defHdSet.has(id));
  const defWarm = dedupe([...offhand, ...(allowSpecial ? specials : [])]).filter((id) => id !== active);

  return {
    veil: { hd: veilHd, fits: veilFits, warm: veilWarm },
    deferred: { hd: defHd, fits: defFits, warm: defWarm, optic: true },
  };
}

// Per-match countdown preparation runner. Driven once per frame during countdown via step(),
// or drained behind the veil via flushAsync() if the countdown is skipped or shortened.
export function createCountdownPrep(game, plan, deps, cfg = FAST_DEPLOY) {
  const now = deps.now || defaultNow;
  let opticDone = !plan?.optic;
  let hdDone = !(plan?.hd && plan.hd.length);
  let fitsDone = !(plan?.fits && plan.fits.length);
  let warmDone = !(plan?.warm && plan.warm.length);
  let done = opticDone && hdDone && fitsDone && warmDone;
  let flushing = null;

  const stats = {
    startedAt: Math.round(now()),
    doneAt: done ? Math.round(now()) : 0,
    slices: 0,
    workMs: 0,
    maxSliceMs: 0,
    drained: false,
    flushedBehindVeil: false,
    completedBeforeLive: done,
    plan: {
      hd: [...(plan?.hd || [])],
      fits: [...(plan?.fits || [])],
      warm: [...(plan?.warm || [])],
      optic: !!plan?.optic,
    },
  };

  const markDone = (beforeLive) => {
    done = true;
    stats.doneAt = Math.round(now());
    stats.completedBeforeLive = !!beforeLive;
  };

  return {
    get done() { return done; },
    get stats() { return stats; },
    step() {
      if (done) return true;
      const t0 = now();
      const rem = remainingCountdownMs(game, t0, cfg);
      const budget = chooseSliceBudgetMs(rem, cfg);
      if (budget === Infinity) {
        deps.drainAll();
        const ms = now() - t0;
        stats.slices++;
        stats.workMs = +(stats.workMs + ms).toFixed(2);
        if (ms > stats.maxSliceMs) stats.maxSliceMs = +ms.toFixed(2);
        stats.drained = true;
        markDone(!isCombatLive(game));
        return true;
      }

      const stopAt = t0 + budget;
      if (!opticDone) {
        const res = deps.stepOptic(Math.max(cfg.minSliceMs, stopAt - now()));
        if (res?.done) opticDone = true;
      }
      if (!hdDone && now() < stopAt) {
        if (deps.stepHD(plan.hd, Math.max(cfg.minSliceMs, stopAt - now()))) hdDone = true;
      }
      if (hdDone && !fitsDone && now() < stopAt) {
        if (deps.stepFits(plan.fits, Math.max(cfg.minSliceMs, stopAt - now()))) fitsDone = true;
      }
      if (hdDone && fitsDone && !warmDone && now() < stopAt) {
        const res = deps.stepWarm(plan.warm, Math.min(cfg.warmSliceMs, Math.max(cfg.minSliceMs, stopAt - now())));
        if (res?.done) warmDone = true;
      }

      const ms = now() - t0;
      stats.slices++;
      stats.workMs = +(stats.workMs + ms).toFixed(2);
      if (ms > stats.maxSliceMs) stats.maxSliceMs = +ms.toFixed(2);
      if (opticDone && hdDone && fitsDone && warmDone) markDone(!isCombatLive(game));
      return done;
    },
    async flushAsync(capMs = cfg.drainCapMs) {
      if (done) return true;
      if (!flushing) {
        flushing = (async () => {
          const t0 = now();
          await deps.flushAsync(capMs);
          const ms = now() - t0;
          stats.workMs = +(stats.workMs + ms).toFixed(2);
          stats.flushedBehindVeil = true;
          opticDone = hdDone = fitsDone = warmDone = true;
          markDone(true);
          return true;
        })().finally(() => { flushing = null; });
      }
      return flushing;
    },
  };
}

// Drain any deferred countdown weapon prep behind the loading veil (used when a countdown
// is skipped or shortened after prepareMatch returned, e.g. rejoin, late joiner, practice).
export async function flushDeferredPrep(game, capMs = FAST_DEPLOY.drainCapMs) {
  if (!game?._countdownPrep || game._countdownPrep.done) return true;
  return game._countdownPrep.flushAsync(capMs);
}
